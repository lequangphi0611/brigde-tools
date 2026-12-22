// @story: 031
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { Browser, BrowserContext, Locator, Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
const T10 = { timeout: 10_000 };
const OBSERVE_MS = 7_000;
const P1 = { owner: "fake", number: 1 };
const P2 = { owner: "fake", number: 2 };
const TITLE_1 = "Fake Project";
const TITLE_2 = "Bảng thứ hai";
const TITLE_A = "ログイン画面が崩れる";
const TITLE_Y = "二枚目の課題Y";

const MEMBER = "dong-nghiep";
const MEMBER_PASSWORD = "mat-khau-dong-nghiep-1";
const ONLY_P2 = [{ tool: "translator", projects: ["org:fake/2"] }];
const ONLY_P1 = [{ tool: "translator", projects: ["org:fake/1"] }];
const BOTH = [{ tool: "translator", projects: ["org:fake/1", "org:fake/2"] }];

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

function issue(nodeId: string, number: number, title: string, over: Partial<SeedIssue> = {}): SeedIssue {
  return {
    nodeId,
    repo: "acme/web",
    number,
    url: `https://ghes.example/acme/web/issues/${number}`,
    title,
    body: `${title}の詳細です。`,
    assignees: [],
    updatedAt: NOW,
    comments: [],
    ...over,
  };
}
const issueA = (over: Partial<SeedIssue> = {}) => issue("I_A", 12, TITLE_A, over);
const issueY = (over: Partial<SeedIssue> = {}) => issue("I_Y", 20, TITLE_Y, { updatedAt: "2026-12-01T02:30:00Z", ...over });
const issueZ = () => issue("I_Z", 21, "三枚目の課題Z", { updatedAt: "2026-12-01T02:00:00Z" });
const issueB = () => issue("I_B", 30, "両方の課題", { updatedAt: "2026-12-01T02:10:00Z" });

interface Boards {
  p1: SeedIssue[];
  p2: SeedIssue[];
  /** Issue có sẵn từ BASELINE (chỉ có mốc, chưa tải nội dung). */
  baselineP2?: SeedIssue[];
  translate?: boolean;
}

/** Hai board (P1 "Fake Project", P2 "Bảng thứ hai"): BASELINE rồi phát hiện; mặc định dịch xong. */
async function twoBoards(harness: Harness, b: Boards) {
  await harness.setClock(NOW);
  await harness.setProjects([P1, P2]);
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: [] });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: b.baselineP2 ?? [] });
  await harness.runPoll();
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: b.p1 });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [...(b.baselineP2 ?? []), ...b.p2] });
  await harness.runPoll();
  if (b.translate !== false) await harness.runTranslation();
}
const standard = (harness: Harness) => twoBoards(harness, { p1: [issueA()], p2: [issueY()] });

async function createMember(harness: Harness, tools: Array<{ tool: string; projects?: string[] }>) {
  await harness.createAccount({ username: MEMBER, password: MEMBER_PASSWORD, role: "member" });
  await harness.setAccess(MEMBER, tools);
}

/** Context riêng của member (context mặc định giữ phiên admin). */
async function memberContext(harness: Harness, browser: Browser, baseURL: string): Promise<BrowserContext> {
  const session = await harness.createSession(MEMBER);
  const ctx = await browser.newContext({ baseURL, timezoneId: "Asia/Ho_Chi_Minh" });
  await ctx.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
  return ctx;
}

/** Chạy `body` với một trang đã đăng nhập là member rồi đóng context. */
async function asMember(
  harness: Harness,
  browser: Browser,
  baseURL: string | undefined,
  body: (page: Page) => Promise<void>,
) {
  const ctx = await memberContext(harness, browser, baseURL!);
  try {
    await body(await ctx.newPage());
  } finally {
    await ctx.close();
  }
}

const inboxRow = (page: Page, id: string): Locator => page.locator(`[data-testid="issue-row"][data-issue-id="${id}"]`);
const backlogRow = (page: Page, id: string): Locator => page.locator(`[data-testid="backlog-row"][data-issue-id="${id}"]`);
const inboxRowIds = (page: Page) => page.getByTestId("issue-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-issue-id")));
const backlogRowIds = (page: Page) => page.getByTestId("backlog-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-issue-id")));
const panel = (page: Page) => page.getByTestId("issue-panel");
const inboxHeading = (page: Page) => page.getByRole("heading", { name: "Inbox", exact: true });

/** Chờ đủ cửa sổ quan sát trong trang (không dùng waitForTimeout). */
async function observe(page: Page) {
  await page.evaluate((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)), OBSERVE_MS);
}

test("AC-9 Inbox của member chỉ có board được cấp, không có thao tác ghi", async ({ page, browser, baseURL, harness }) => {
  await standard(harness);
  await createMember(harness, ONLY_P2);

  // Đối chứng: admin thấy chuông 2 và cả hai issue ở project của mình.
  await page.goto("/");
  await expect(page.getByTestId("bell-count")).toHaveText("2", T10);

  await asMember(harness, browser, baseURL, async (m) => {
    await m.goto("/");
    await expect(inboxHeading(m)).toBeVisible(T10);
    await expect(inboxRow(m, "I_Y")).toBeVisible(T10);
    await expect(inboxRow(m, "I_A")).toHaveCount(0);
    await expect(m.getByTestId("sidebar-project-name")).toHaveText(TITLE_2, T10);
    for (const id of ["issue-row-unread", "issue-row-mark-read"]) {
      await expect(m.getByTestId(id), id).toHaveCount(0);
    }

    const input = m.getByTestId("inbox-search-input");
    for (const q of ["#12", "ログイン"]) {
      await input.fill(q);
      await expect(m.getByTestId("inbox-no-results"), q).toBeVisible(T10);
      await expect(m.getByTestId("issue-row"), q).toHaveCount(0);
    }
  });
});

test("AC-10 Member mở issue không đổi trạng thái đọc của admin", async ({ page, browser, baseURL, harness }) => {
  await standard(harness);
  await createMember(harness, ONLY_P2);

  await asMember(harness, browser, baseURL, async (m) => {
    const seen: string[] = [];
    const forbidden: string[] = [];
    m.on("request", (req) => {
      const p = new URL(req.url()).pathname;
      if (p === "/api/issues/I_Y/read" || p === "/api/onboarding") seen.push(p);
    });
    m.on("response", (res) => {
      if (res.status() === 403) forbidden.push(new URL(res.url()).pathname);
    });

    await m.goto("/");
    await expect(inboxRow(m, "I_Y")).toBeVisible(T10);
    await inboxRow(m, "I_Y").locator("a").first().click();
    await expect(panel(m)).toBeVisible(T10);
    await expect(panel(m).getByTestId("issue-title-vi")).toBeVisible(T10);

    await m.goto("/issues/I_Y");
    await expect(m.getByTestId("issue-title-vi")).toBeVisible(T10);
    for (const id of ["issue-mark-read", "translate-now"]) {
      await expect(m.getByTestId(id), id).toHaveCount(0);
    }
    await observe(m);
    expect(seen).toEqual([]);
    expect(forbidden).toEqual([]);
  });

  await page.goto("/");
  await expect(page.getByTestId("bell-count")).toHaveText("2", T10);
});

test("AC-11 Issue và project ngoài phạm vi là không tồn tại", async ({ browser, baseURL, harness }) => {
  await standard(harness);
  await createMember(harness, ONLY_P2);

  await asMember(harness, browser, baseURL, async (m) => {
    await m.goto("/issues/I_A");
    await expect(m.getByTestId("issue-not-found")).toBeVisible(T10);
    await expect(m.getByText(TITLE_A)).toHaveCount(0);

    await m.goto("/");
    await expect(inboxRow(m, "I_Y")).toBeVisible(T10);
    await m.goto("/?issue=I_A");
    await expect(panel(m).getByTestId("issue-not-found")).toBeVisible(T10);
    await expect(m.getByText(TITLE_A)).toHaveCount(0);

    await m.goto("/?project=1");
    await expect(m.getByTestId("inbox-project-not-found")).toBeVisible(T10);
    await expect(m.getByTestId("sidebar-project-name")).toHaveText(TITLE_2);
    await m.goto("/backlog?project=1");
    await expect(m.getByTestId("backlog-project-not-found")).toBeVisible(T10);
    await expect(m.getByTestId("sidebar-project-name")).toHaveText(TITLE_2);

    await m.goto("/projects");
    const options = m.getByTestId("project-switch-page").getByTestId("viewing-project-option");
    await expect(options).toHaveCount(1, T10);
    await expect(options.first()).toContainText(TITLE_2);
    for (const id of ["project-switch-add", "viewing-project-unread"]) {
      await expect(m.getByTestId(id), id).toHaveCount(0);
    }
  });
});

test("AC-12 Issue nằm trên nhiều board", async ({ browser, baseURL, harness }) => {
  await twoBoards(harness, { p1: [issueB()], p2: [issueB()] });
  await createMember(harness, ONLY_P2);

  await asMember(harness, browser, baseURL, async (m) => {
    await m.goto("/");
    await expect(inboxRow(m, "I_B")).toBeVisible(T10);
    await m.goto("/issues/I_B");
    await expect(m.getByTestId("issue-title-vi")).toBeVisible(T10);
  });
});

test("AC-13 Backlog của member chỉ xem", async ({ browser, baseURL, harness }) => {
  await twoBoards(harness, { p1: [issueA()], p2: [issueY()], baselineP2: [issueZ()] });
  await createMember(harness, ONLY_P2);

  await asMember(harness, browser, baseURL, async (m) => {
    await m.goto("/backlog");
    await expect(m.getByTestId("backlog-project-title")).toHaveText(TITLE_2, T10);
    await expect.poll(async () => (await backlogRowIds(m)).sort(), T10).toEqual(["I_Y", "I_Z"]);
    await expect(backlogRow(m, "I_A")).toHaveCount(0);
    for (const id of ["backlog-add-project"]) {
      await expect(m.getByTestId(id), id).toHaveCount(0);
    }

    // 117 (Câu 3): dòng chỉ có mốc của member giống admin: title chữ không link, có nút "Tải nội dung".
    await expect(backlogRow(m, "I_Z").getByRole("link")).toHaveCount(0);
    await expect(backlogRow(m, "I_Z").getByTestId("backlog-load")).toBeVisible();
  });
});

test("AC-14 Trang issue chỉ xem với issue đã huỷ dịch và issue đã đóng", async ({ page, browser, baseURL, harness }) => {
  await standard(harness);
  // Phiên admin (context mặc định): huỷ dịch rồi đóng issue trên board.
  const cancel = await page.request.post("/api/issues/I_Y/cancel-translation", { data: {} });
  expect(cancel.ok()).toBe(true);
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [issueY({ state: "CLOSED", updatedAt: "2026-12-01T03:05:00Z" })] });
  await harness.runPoll();
  await createMember(harness, ONLY_P2);

  await asMember(harness, browser, baseURL, async (m) => {
    await m.goto("/issues/I_Y");
    const unlistened = m.getByTestId("issue-unlistened");
    await expect(unlistened).toBeVisible(T10);
    await expect(unlistened).toContainText("Issue này đang tạm ngừng dịch. Nội dung mới từ GitHub vẫn được tải nhưng không được dịch.");
    await expect(m.getByTestId("issue-relisten")).toHaveCount(0);
    await expect(m.getByTestId("issue-closed")).toBeVisible(T10);
    await expect(m.getByText("Nút “Dịch ngay” vẫn dịch được nội dung app đang lưu.")).toHaveCount(0);
  });
});

test("AC-15 Trang chỉ admin và guard onboarding", async ({ browser, baseURL, harness }) => {
  await standard(harness);
  await createMember(harness, ONLY_P2);

  await asMember(harness, browser, baseURL, async (m) => {
    const seen: string[] = [];
    m.on("request", (req) => {
      const p = new URL(req.url()).pathname;
      if (p === "/api/onboarding" || p === "/api/status") seen.push(p);
    });
    for (const path of ["/onboarding", "/projects/new"]) {
      await m.goto(path);
      const noAccess = m.getByTestId("no-access-page");
      await expect(noAccess, path).toBeVisible(T10);
      await expect(noAccess, path).toHaveAttribute("data-reason", "admin");
      await expect(noAccess, path).toHaveAttribute("data-tool", "translator");
      expect(new URL(m.url()).pathname, path).toBe(path);
      await expect(m.getByTestId("wizard"), path).toHaveCount(0);
    }
    expect(seen).toEqual([]);

    // Member không có tool translator: thứ tự guard 030 giữ nguyên.
    await harness.setAccess(MEMBER, []);
    await m.goto("/onboarding");
    const noTool = m.getByTestId("no-access-page");
    await expect(noTool).toBeVisible(T10);
    await expect(noTool).toHaveAttribute("data-reason", /^(no-tools|tool)$/);
  });
});

test("AC-16 Member chưa được cấp board nào", async ({ browser, baseURL, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues([issueA()]);
  await harness.runPoll();
  await createMember(harness, [{ tool: "translator", projects: [] }]);

  await asMember(harness, browser, baseURL, async (m) => {
    for (const path of ["/", "/backlog", "/projects"]) {
      await m.goto(path);
      const empty = m.getByTestId("translator-no-board");
      await expect(empty, path).toBeVisible(T10);
      await expect(empty, path).toContainText("Chưa có board nào");
      await expect(empty, path).toContainText("Tài khoản của bạn chưa được cấp board nào trong Issue Translator. Liên hệ admin để được cấp quyền xem.");
      expect(new URL(m.url()).pathname, path).toBe(path);
      for (const id of ["issue-row", "backlog-row", "sidebar-project"]) {
        await expect(m.getByTestId(id), `${path} ${id}`).toHaveCount(0);
      }
    }

    await m.goto("/");
    await expect(m.getByTestId("translator-no-board")).toBeVisible(T10);
    await harness.setAccess(MEMBER, ONLY_P1);
    await expect(inboxRow(m, "I_A")).toBeVisible(T10);
    await expect(m.getByTestId("translator-no-board")).toHaveCount(0);
  });
});

test("AC-17 Member khi app chưa có project nào", async ({ page, browser, baseURL, harness }) => {
  await harness.setProjects([]);
  await createMember(harness, ONLY_P1);

  await asMember(harness, browser, baseURL, async (m) => {
    await m.goto("/");
    await expect(m.getByTestId("translator-no-board")).toBeVisible(T10);
    expect(new URL(m.url()).pathname).toBe("/");
    await expect(m.getByTestId("onboarding-page")).toHaveCount(0);
  });

  // Admin (context mặc định) vẫn được chuyển tới /onboarding (022).
  await page.goto("/");
  await expect(page).toHaveURL(/\/onboarding/, T10);
  await expect(page.getByTestId("onboarding-page")).toBeVisible(T10);
});

test("AC-18 Board đang xem bị thu hồi", async ({ browser, baseURL, harness }) => {
  await standard(harness);
  await createMember(harness, BOTH);

  await asMember(harness, browser, baseURL, async (m) => {
    await m.goto("/projects");
    const options = m.getByTestId("project-switch-page").getByTestId("viewing-project-option");
    await expect(options).toHaveCount(2, T10);
    await options.filter({ hasText: TITLE_2 }).click();
    await expect(m).not.toHaveURL(/\/projects$/, T10);
    await expect(m.getByTestId("sidebar-project-name")).toHaveText(TITLE_2, T10);
    await expect(inboxRow(m, "I_Y")).toBeVisible(T10);

    await harness.setAccess(MEMBER, ONLY_P1);
    await expect(m.getByTestId("sidebar-project-name")).toHaveText(TITLE_1, T10);
    await expect(inboxRow(m, "I_A")).toBeVisible(T10);
    await expect(inboxRow(m, "I_Y")).toHaveCount(0);

    await harness.setAccess(MEMBER, BOTH);
    await expect(m.getByTestId("sidebar-project-name")).toHaveText(TITLE_2, T10);
    await expect(inboxRow(m, "I_Y")).toBeVisible(T10);
  });
});
