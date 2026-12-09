// @story: 032
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { APIRequestContext, PlaywrightWorkerArgs } from "@playwright/test";

const T0 = "2026-12-10T01:00:00Z";
const T10 = { timeout: 10_000 };
const P1 = { owner: "fake", number: 1 };
const P2 = { owner: "fake", number: 2 };
const TITLE_1 = "Fake Project";
const TITLE_2 = "Bảng thứ hai";
const LAN_CLIENT = "192.168.1.50";
const MEMBER = "dong-nghiep";
const PASSWORD = "mat-khau-dong-nghiep-1";
const TITLE_I1 = "ログイン画面が崩れる";
const TITLE_I2 = "二枚目の課題";

type Playwright = PlaywrightWorkerArgs["playwright"];

// Thử ánh xạ tên host LAN về loopback trong Chromium để AC-13 chạy qua giao diện.
test.use({ launchOptions: { args: ["--host-resolver-rules=MAP bridge-pc 127.0.0.1"] } });

/** Request context giả "host LAN" bằng header Host (052 AC-7 đã chứng minh cách này chạy). */
async function asHost(playwright: Playwright, baseURL: string, host: string, extra: Record<string, string> = {}): Promise<APIRequestContext> {
  return playwright.request.newContext({ baseURL, extraHTTPHeaders: { host, origin: `http://${host}`, ...extra } });
}

function issue(nodeId: string, number: number, title: string): SeedIssue {
  return {
    nodeId,
    repo: "acme/web",
    number,
    url: `https://ghes.example/acme/web/issues/${number}`,
    title,
    body: `${title}の詳細です。`,
    assignees: [],
    updatedAt: T0,
    comments: [],
  };
}

test("AC-8 Chế độ mặc định từ chối host LAN", async ({ playwright, baseURL, harness }) => {
  const lan = await asHost(playwright, baseURL!, "bridge-pc:4317");
  try {
    const paths = ["/", "/login", "/invite/abc", "/api/health", "/api/session", "/api/invites/abc", "/api/events"];
    for (const p of paths) {
      const res = await lan.get(p);
      expect(res.status(), p).toBe(403);
      expect(await res.json(), p).toEqual({ error: "forbidden_host" });
    }
    // Bật rồi tắt lại: chế độ loopback phải từ chối trở lại (đòi harness có route chế độ mạng).
    await harness.setNetwork(["bridge-pc"]);
    expect((await lan.get("/api/health")).status()).toBe(200);
    await harness.setNetwork(null);
    for (const p of paths) {
      const res = await lan.get(p);
      expect(res.status(), `${p} sau khi tắt`).toBe(403);
      expect(await res.json(), p).toEqual({ error: "forbidden_host" });
    }
  } finally {
    await lan.dispose();
  }
});

test("AC-9 Bật LAN nhận host đã khai, vẫn chặn host lạ", async ({ playwright, baseURL, harness }) => {
  await harness.setNetwork(["bridge-pc", "192.168.1.20"]);
  for (const host of ["bridge-pc:4317", "BRIDGE-PC:4317", "192.168.1.20:4317"]) {
    const ctx = await asHost(playwright, baseURL!, host);
    try {
      const res = await ctx.get("/api/health");
      expect(res.status(), host).toBe(200);
      expect((await res.json()).app, host).toBe("bridge-tools");
    } finally {
      await ctx.dispose();
    }
  }
  const lan = await asHost(playwright, baseURL!, "bridge-pc:4317");
  try {
    for (const p of ["/login", "/invite/abc"]) {
      const res = await lan.get(p);
      expect(res.status(), p).toBe(200);
      expect(res.headers()["content-type"] ?? "").toContain("text/html");
      expect(res.headers()["content-security-policy"], p).toBeTruthy();
    }
  } finally {
    await lan.dispose();
  }
  for (const host of ["evil.example", "bridge-pc.evil.example"]) {
    const ctx = await asHost(playwright, baseURL!, host);
    try {
      const res = await ctx.get("/api/health");
      expect(res.status(), host).toBe(403);
      expect(await res.json(), host).toEqual({ error: "forbidden_host" });
    } finally {
      await ctx.dispose();
    }
  }
  await harness.reset();
  const after = await asHost(playwright, baseURL!, "bridge-pc:4317");
  try {
    const res = await after.get("/api/health");
    expect(res.status()).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden_host" });
  } finally {
    await after.dispose();
  }
});

test("AC-10 Host LAN không mở đường vào nào ngoài cổng phiên", async ({ playwright, baseURL, harness }) => {
  await harness.setNetwork(["bridge-pc"]);
  await harness.setClientAddress(LAN_CLIENT);
  const lan = await asHost(playwright, baseURL!, "bridge-pc:4317");
  try {
    for (const p of ["/api/issues", "/api/admin/invites", "/api/admin/members", "/api/events", "/api/status/summary", "/api/status", "/api/queue"]) {
      const res = await lan.get(p);
      expect(res.status(), p).toBe(401);
      expect(await res.json(), p).toEqual({ error: "unauthenticated" });
    }
    const session = await lan.get("/api/session");
    expect(session.status()).toBe(200);
    expect(await session.json()).toEqual({ state: "anonymous" });
    expect((await lan.get("/api/health")).status()).toBe(200);
  } finally {
    await lan.dispose();
  }
});

test("AC-11 Không tạo được admin đầu tiên từ máy khác qua LAN", async ({ playwright, baseURL, harness }) => {
  await harness.clearAccounts();
  await harness.setNetwork(["bridge-pc"]);
  await harness.setClientAddress(LAN_CLIENT);
  const lan = await asHost(playwright, baseURL!, "bridge-pc:4317");
  const local = await asHost(playwright, baseURL!, "localhost:4317");
  try {
    const session = await lan.get("/api/session");
    expect(session.status()).toBe(200);
    expect(await session.json()).toEqual({ state: "setup_required", setupAllowedHere: false });

    const setup = await lan.post("/api/setup", { data: { username: "admin-lan", password: "mat-khau-admin-lan-1" } });
    expect(setup.status()).toBe(403);
    expect(await setup.json()).toEqual({ error: "setup_local_only" });
    expect((await lan.get("/api/session")).ok()).toBe(true);
    expect((await (await lan.get("/api/session")).json()).state).toBe("setup_required");

    await harness.setClientAddress(null);
    const ok = await local.post("/api/setup", { data: { username: "admin-local", password: "mat-khau-admin-local-1" } });
    expect(ok.ok()).toBe(true);
    expect((await (await local.get("/api/session")).json()).state).toBe("authenticated");
  } finally {
    await lan.dispose();
    await local.dispose();
  }
});

test("AC-12 Link mời hiện bằng địa chỉ LAN", async ({ page, harness }) => {
  await harness.setClock(T0);
  await harness.setNetwork(["bridge-pc", "192.168.1.20"]);

  await page.goto("/admin/invites");
  await page.getByTestId("invite-project-option").filter({ hasText: TITLE_1 }).getByRole("checkbox").check();
  await page.getByTestId("invite-create").click();
  await expect(page.getByTestId("invite-created")).toBeVisible(T10);
  const urlBox = page.getByTestId("invite-created-url");
  await expect(urlBox).toHaveValue(/^http:\/\/bridge-pc:4317\/invite\/[A-Za-z0-9_-]{43}$/, T10);
  const shown = await urlBox.inputValue();
  const token = shown.split("/invite/")[1]!;

  const lanList = await page.request.get("/api/admin/invites");
  const lanUrls = ((await lanList.json()).invites as Array<{ url: string | null }>).map((i) => i.url);
  expect(lanUrls).toContain(shown);

  await harness.setNetwork(null);
  const localList = await page.request.get("/api/admin/invites");
  const localUrls = ((await localList.json()).invites as Array<{ url: string | null }>).map((i) => i.url);
  expect(localUrls).toContain(`http://localhost:4317/invite/${token}`);
});

test("AC-13 Member vào và dùng app qua host LAN", async ({ page, context, harness, playwright, baseURL }) => {
  await harness.setClock(T0);
  await harness.setProjects([P1, P2]);
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: [] });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [] });
  await harness.runPoll();
  const i1 = issue("I_P1", 11, TITLE_I1);
  const i2 = issue("I_P2", 21, TITLE_I2);
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: [i1] });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [i2] });
  await harness.runPoll();
  await harness.runTranslation();
  await harness.setNetwork(["bridge-pc"]);

  const created = await page.request.post("/api/admin/invites", {
    data: { tools: [{ tool: "translator", projects: ["org:fake/2"] }], expiresInDays: 7 },
  });
  expect(created.status()).toBe(201);
  const url = (await created.json()).invite.url as string;
  expect(url).toMatch(/^http:\/\/bridge-pc:4317\/invite\/[A-Za-z0-9_-]{43}$/);

  await context.clearCookies();
  await harness.setClientAddress(LAN_CLIENT);

  await page.goto(url);
  await expect(page.getByTestId("invite-page")).toBeVisible(T10);
  await page.getByTestId("invite-username").fill(MEMBER);
  await page.getByTestId("invite-password").fill(PASSWORD);
  await page.getByTestId("invite-password-confirm").fill(PASSWORD);
  await page.getByTestId("invite-submit").click();
  await expect(page.getByTestId("sidebar-user")).toContainText(MEMBER, T10);
  expect(new URL(page.url()).host).toBe("bridge-pc:4317");

  const cookie = (await context.cookies()).find((c) => c.name === "bt_session_4317");
  expect(cookie, "cookie phiên bt_session_4317").toBeTruthy();

  const member = await asHost(playwright, baseURL!, "bridge-pc:4317", { cookie: `bt_session_4317=${cookie!.value}` });
  try {
    const issues = JSON.stringify(await (await member.get("/api/issues")).json());
    expect(issues).toContain(TITLE_I2);
    expect(issues).not.toContain(TITLE_I1);

    const translate = await member.post(`/api/issues/${encodeURIComponent(i2.nodeId)}/translate-now`, { data: {} });
    expect(translate.status()).toBe(403);
    expect(await translate.json()).toEqual({ error: "forbidden" });
    const queue = await member.get("/api/queue");
    expect(queue.status()).toBe(403);
    expect(await queue.json()).toEqual({ error: "forbidden" });
  } finally {
    await member.dispose();
  }

  // Luồng đẩy chạy trong trang (origin bridge-pc:4317, đúng cookie); dừng ngay sau khi có header.
  const events = await page.evaluate(async () => {
    const ctl = new AbortController();
    const res = await fetch("/api/events", { signal: ctl.signal });
    const out = { status: res.status, type: res.headers.get("content-type") ?? "" };
    ctl.abort();
    return out;
  });
  expect(events.status).toBe(200);
  expect(events.type).toContain("text/event-stream");
  // Dòng log "[auth] INVITE_SIGNUP … from=192.168.1.50" không đọc được qua harness: khoá ở unit test của invite-signup-api.
});

test("AC-14 Toast vẫn mở địa chỉ trên máy server khi bật LAN", async ({ harness }) => {
  await harness.setNetwork(["bridge-pc"]);
  await harness.setClock(T0);
  await harness.seedIssues([]);
  await harness.runPoll(); // BASELINE
  await harness.seedIssues([issue("I_T", 31, TITLE_I1)]);
  await harness.runPoll();
  await harness.runTranslation();

  const toasts = await harness.toasts();
  expect(toasts).toHaveLength(1);
  expect(toasts[0]?.openUrl.startsWith("http://localhost:4317/issues/")).toBe(true);
});

test("AC-15 Dòng nhắc trên màn Link mời theo chế độ mạng", async ({ page, harness }) => {
  await page.goto("/admin/invites");
  await expect(page.getByTestId("invite-lan-hint")).toBeVisible(T10);
  await expect(page.getByTestId("invite-lan-hint")).toContainText("Mở truy cập LAN");
  expect((await (await page.request.get("/api/admin/invites")).json()).network).toBe("loopback");

  await harness.setNetwork(["bridge-pc"]);
  await page.reload();
  await expect(page.getByTestId("admin-invites-page")).toBeVisible(T10);
  await expect(page.getByTestId("invite-form")).toBeVisible(T10);
  await expect(page.getByTestId("invite-lan-hint")).toHaveCount(0);
  expect((await (await page.request.get("/api/admin/invites")).json()).network).toBe("lan");
});
