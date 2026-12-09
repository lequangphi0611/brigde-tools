// @story: 059
import { test, expect, type Harness } from "../support/harness";
import type { APIRequestContext, BrowserContext, Page, PlaywrightWorkerArgs } from "@playwright/test";

const T0 = "2026-12-10T01:00:00Z";
const T10 = { timeout: 10_000 };
const P1 = { owner: "fake", number: 1 };
const P2 = { owner: "fake", number: 2 };
const TITLE_1 = "Fake Project";
const TITLE_2 = "Bảng thứ hai";

const MEMBER = "dong-nghiep";
const PASSWORD = "mat-khau-dong-nghiep-1";

type Playwright = PlaywrightWorkerArgs["playwright"];

async function twoProjects(harness: Harness) {
  await harness.setClock(T0);
  await harness.setProjects([P1, P2]);
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: [] });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [] });
  await harness.runPoll();
}

/** Tạo link bằng cookie admin của context, rồi biến context thành "người nhận" (xoá cookie). */
async function createInvite(page: Page, context: BrowserContext, expiresInDays: number | null, projects = ["org:fake/1"]) {
  const res = await page.request.post("/api/admin/invites", {
    data: { tools: [{ tool: "translator", projects }], expiresInDays },
  });
  expect(res.status()).toBe(201);
  const invite = (await res.json()).invite as { id: number; url: string };
  const token = invite.url.split("/invite/")[1]!;
  return { id: invite.id, token, path: `/invite/${token}` };
}

/** Request context riêng mang cookie phiên admin `fake-user` (trình duyệt đang là người nhận). */
async function adminRequest(playwright: Playwright, harness: Harness, baseURL: string): Promise<APIRequestContext> {
  const s = await harness.createSession("fake-user");
  return playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { cookie: `${s.cookieName}=${s.token}`, origin: baseURL },
  });
}

async function stopInvite(admin: APIRequestContext, id: number) {
  const res = await admin.post(`/api/admin/invites/${id}/stop`, { data: {} });
  expect(res.ok()).toBe(true);
}

async function fillAndSubmit(page: Page, username: string, password: string, confirm = password) {
  await page.getByTestId("invite-username").fill(username);
  await page.getByTestId("invite-password").fill(password);
  await page.getByTestId("invite-password-confirm").fill(confirm);
  await page.getByTestId("invite-submit").click();
}

async function loginViaForm(page: Page, username: string, password: string) {
  await page.goto("/login");
  await page.getByTestId("login-username").fill(username);
  await page.getByTestId("login-password").fill(password);
  await page.getByTestId("login-submit").click();
}

test("AC-15 E2E: tạo tài khoản qua link, vào thẳng app", async ({ page, context, harness }) => {
  await twoProjects(harness);
  const link = await createInvite(page, context, 7, ["org:fake/2"]);
  await context.clearCookies();

  await page.goto(link.path);
  await expect(page.getByTestId("invite-page")).toBeVisible(T10);
  await expect(page).toHaveURL(new RegExp(`${link.path}$`));
  await expect(page.getByTestId("app-sidebar")).toHaveCount(0);
  await expect(page.getByTestId("invite-grants")).toContainText("Issue Translator", T10);
  await expect(page.getByTestId("invite-grants")).toContainText(TITLE_2);
  await expect(page.getByTestId("invite-grants")).not.toContainText(TITLE_1);
  await expect(page.getByTestId("invite-password-warning")).toBeVisible();
  await expect(page.getByTestId("invite-password-warning")).toContainText("Không dùng lại mật khẩu công ty");

  await fillAndSubmit(page, MEMBER, PASSWORD);
  await expect(page).toHaveURL(/\/$/, T10);
  await expect(page.getByTestId("sidebar-user")).toContainText(MEMBER, T10);
  await expect(page.getByTestId("nav-admin-invites")).toHaveCount(0);

  await page.reload();
  await expect(page.getByTestId("sidebar-user")).toContainText(MEMBER, T10);

  await page.getByTestId("sidebar-logout").click();
  await loginViaForm(page, "Dong-Nghiep", PASSWORD);
  await expect(page.getByTestId("sidebar-user")).toContainText(MEMBER, T10);
});

test("AC-16 E2E: link không còn hiệu lực", async ({ page, context, harness }) => {
  await twoProjects(harness);
  const l1 = await createInvite(page, context, 7);
  const l2 = await createInvite(page, context, 1);
  const stop = await page.request.post(`/api/admin/invites/${l1.id}/stop`, { data: {} });
  expect(stop.ok()).toBe(true);
  await harness.setClock("2026-12-11T01:00:00Z");
  await context.clearCookies();

  await page.goto(l1.path);
  await expect(page.getByTestId("invite-unavailable")).toBeVisible(T10);
  await expect(page.getByTestId("invite-unavailable")).toContainText("Link mời không còn hiệu lực");
  await expect(page.getByTestId("invite-form")).toHaveCount(0);
  await expect(page.getByTestId("invite-username")).toHaveCount(0);

  await page.goto(l2.path);
  await expect(page.getByTestId("invite-unavailable")).toBeVisible(T10);
  await expect(page.getByTestId("invite-form")).toHaveCount(0);

  await page.goto("/invite/khong-co-link-nay");
  await expect(page.getByTestId("invite-unavailable")).toBeVisible(T10);
  await expect(page.getByTestId("invite-form")).toHaveCount(0);

  await page.getByTestId("invite-go-login").click();
  await expect(page).toHaveURL(/\/login$/, T10);
});

test("AC-17 E2E: link bị dừng trong lúc đang điền form", async ({ page, context, harness, playwright, baseURL }) => {
  await twoProjects(harness);
  const link = await createInvite(page, context, 7);
  await context.clearCookies();

  await page.goto(link.path);
  await expect(page.getByTestId("invite-form")).toBeVisible(T10);

  const admin = await adminRequest(playwright, harness, baseURL!);
  await stopInvite(admin, link.id);
  await admin.dispose();

  await fillAndSubmit(page, MEMBER, PASSWORD);
  await expect(page.getByTestId("invite-unavailable")).toBeVisible(T10);
  await expect(page.getByTestId("invite-form")).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`${link.path}$`));

  await loginViaForm(page, MEMBER, PASSWORD);
  await expect(page.getByTestId("login-error")).toBeVisible(T10);
});

test("AC-18 E2E: username đã có tài khoản (không phân biệt hoa thường)", async ({ page, context, harness }) => {
  await twoProjects(harness);
  const link = await createInvite(page, context, 7);
  await context.clearCookies();

  await page.goto(link.path);
  await fillAndSubmit(page, "FAKE-USER", PASSWORD);
  await expect(page.getByTestId("invite-error")).toContainText("Username này đã có tài khoản", T10);
  await expect(page.getByTestId("invite-username")).toBeFocused();
  await expect(page).toHaveURL(new RegExp(`${link.path}$`));

  await page.getByTestId("invite-username").fill(MEMBER);
  await page.getByTestId("invite-submit").click();
  await expect(page).toHaveURL(/\/$/, T10);
  await expect(page.getByTestId("sidebar-user")).toContainText(MEMBER, T10);
});

test("AC-19 E2E: kiểm ở web trước khi gửi", async ({ page, context, harness, playwright, baseURL }) => {
  await twoProjects(harness);
  const link = await createInvite(page, context, 7);
  await context.clearCookies();

  await page.goto(link.path);
  await fillAndSubmit(page, MEMBER, "ngan");
  await expect(page.getByTestId("invite-error")).toContainText("ít nhất 10 ký tự", T10);
  await expect(page.getByTestId("invite-password")).toBeFocused();

  await fillAndSubmit(page, MEMBER, PASSWORD, "mat-khau-khac-nhau-2");
  await expect(page.getByTestId("invite-error")).toContainText("không khớp", T10);
  await expect(page.getByTestId("invite-password-confirm")).toBeFocused();

  const anon = await playwright.request.newContext({ baseURL: baseURL! });
  const res = await anon.post("/api/session", { data: { username: MEMBER, password: PASSWORD } });
  expect(res.status()).toBe(401);
  await anon.dispose();
});

test("AC-20 E2E: người đang đăng nhập mở link mời", async ({ page, context, harness }) => {
  await twoProjects(harness);
  const link = await createInvite(page, context, 7);

  await page.goto(link.path);
  await expect(page.getByTestId("invite-signed-in")).toBeVisible(T10);
  await expect(page.getByTestId("invite-signed-in")).toContainText("fake-user");
  await expect(page.getByTestId("invite-form")).toHaveCount(0);
  await expect(page.getByTestId("app-sidebar")).toHaveCount(0);

  await page.getByTestId("invite-go-home").click();
  await expect(page).toHaveURL(/\/$/, T10);

  await page.goto(link.path);
  await page.getByTestId("invite-sign-out").click();
  await expect(page.getByTestId("invite-form")).toBeVisible(T10);
  await expect(page).toHaveURL(new RegExp(`${link.path}$`));
  const session = await page.request.get("/api/session");
  expect((await session.json()).state).toBe("anonymous");
});

test("AC-21 E2E: quyền là mẫu, admin thấy số người đã vào", async ({ page, context, harness, playwright, baseURL }) => {
  await twoProjects(harness);
  const link = await createInvite(page, context, 7);
  await context.clearCookies();

  await page.goto(link.path);
  await fillAndSubmit(page, MEMBER, PASSWORD);
  await expect(page.getByTestId("sidebar-user")).toContainText(MEMBER, T10);
  await page.getByTestId("sidebar-logout").click();

  const admin = await adminRequest(playwright, harness, baseURL!);
  await stopInvite(admin, link.id);
  await admin.dispose();

  await loginViaForm(page, MEMBER, PASSWORD);
  await expect(page).toHaveURL(/\/$/, T10);
  await expect(page.getByTestId("app-sidebar")).toContainText("Issue Translator", T10);

  // Admin mở màn Link mời (cookie admin trong browser context).
  await page.getByTestId("sidebar-logout").click();
  const s = await harness.createSession("fake-user");
  await context.clearCookies();
  await context.addCookies([{ name: s.cookieName, value: s.token, url: baseURL! }]);
  const fresh = await page.request.post("/api/admin/invites", {
    data: { tools: [{ tool: "translator", projects: ["org:fake/1"] }], expiresInDays: 7 },
  });
  expect(fresh.status()).toBe(201);
  const freshId = (await fresh.json()).invite.id as number;

  await page.goto("/admin/invites");
  const row = page.locator(`[data-testid="invite-row"][data-invite-id="${link.id}"]`);
  await expect(row).toHaveAttribute("data-status", "stopped", T10);
  await expect(row.getByTestId("invite-row-joined")).toHaveAttribute("data-count", "1");
  await expect(row.getByTestId("invite-row-joined")).toContainText("1 người đã vào");
  const freshRow = page.locator(`[data-testid="invite-row"][data-invite-id="${freshId}"]`);
  await expect(freshRow.getByTestId("invite-row-joined")).toContainText("Chưa ai vào");
});
