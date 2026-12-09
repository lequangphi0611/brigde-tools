// @story: 033
import { test, expect, type Harness } from "../support/harness";
import type { APIRequestContext, Browser, BrowserContext, Locator, Page, PlaywrightWorkerArgs } from "@playwright/test";

const T0 = "2026-12-10T01:00:00Z";
const T0_PLUS_1H = "2026-12-10T02:00:00Z";
const T10 = { timeout: 10_000 };
const P1 = { owner: "fake", number: 1 };
const P2 = { owner: "fake", number: 2 };
const TITLE_1 = "Fake Project";
const TITLE_2 = "Bảng thứ hai";

const M_NAME = "Octo-Cat";
const M_PASSWORD = "member-pass-123";
const L_NAME = "link-user";
const L_PASSWORD = "link-pass-1234";

type Playwright = PlaywrightWorkerArgs["playwright"];

async function twoProjects(harness: Harness) {
  await harness.setClock(T0);
  await harness.setProjects([P1, P2]);
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: [] });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [] });
  await harness.runPoll();
}

async function seedMemberM(harness: Harness) {
  await harness.createAccount({ username: M_NAME, password: M_PASSWORD, role: "member" });
  await harness.setAccess(M_NAME, [{ tool: "translator", projects: ["org:fake/1"] }]);
}

async function seedMemberN(harness: Harness) {
  await harness.createAccount({ username: "other-user", password: "other-pass-1234", role: "member" });
  await harness.setAccess("other-user", [{ tool: "translator", projects: ["org:fake/1"] }]);
}

/** Request context riêng mang cookie phiên của một tài khoản (không đụng cookie của page). */
async function requestAs(playwright: Playwright, harness: Harness, baseURL: string, username: string): Promise<APIRequestContext> {
  const s = await harness.createSession(username);
  return playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { cookie: `${s.cookieName}=${s.token}`, origin: baseURL },
  });
}

/** Member "vào qua link": admin (page) tạo link, context riêng đăng ký tại T0. Trả id link. */
async function seedMemberL(page: Page, playwright: Playwright, baseURL: string): Promise<number> {
  const res = await page.request.post("/api/admin/invites", {
    data: { tools: [{ tool: "translator", projects: ["org:fake/1"] }], expiresInDays: 7 },
  });
  expect(res.status()).toBe(201);
  const invite = (await res.json()).invite as { id: number; url: string };
  const token = invite.url.split("/invite/")[1]!;
  const anon = await playwright.request.newContext({ baseURL });
  const signup = await anon.post(`/api/invites/${token}/signup`, { data: { username: L_NAME, password: L_PASSWORD } });
  expect(signup.ok()).toBe(true);
  await anon.dispose();
  return invite.id;
}

/** Trang riêng (browser context riêng) đã đăng nhập bằng phiên của `username`. */
async function pageAs(browser: Browser, harness: Harness, baseURL: string, username: string): Promise<{ ctx: BrowserContext; page: Page }> {
  const s = await harness.createSession(username);
  const ctx = await browser.newContext({ baseURL });
  await ctx.addCookies([{ name: s.cookieName, value: s.token, url: baseURL }]);
  return { ctx, page: await ctx.newPage() };
}

function row(page: Page, username: string): Locator {
  return page
    .getByTestId("member-row")
    .filter({ has: page.getByTestId("member-username").filter({ hasText: new RegExp(`^${username}$`) }) });
}

async function loginViaForm(page: Page, username: string, password: string) {
  await page.getByTestId("login-username").fill(username);
  await page.getByTestId("login-password").fill(password);
  await page.getByTestId("login-submit").click();
}

async function openActions(r: Locator) {
  await r.getByTestId("member-actions").click();
  await expect(r.getByTestId("member-actions-menu")).toBeVisible(T10);
}

async function editUsername(r: Locator, next: string) {
  await openActions(r);
  await r.getByTestId("member-edit-username").click();
  await r.getByTestId("member-username-input").fill(next);
  await r.getByTestId("member-username-save").click();
}

test("AC-15 E2E: danh sách thành viên", async ({ page, harness, playwright, baseURL }) => {
  await twoProjects(harness);
  await seedMemberM(harness);
  const linkId = await seedMemberL(page, playwright, baseURL!);
  await harness.setClock(T0_PLUS_1H);
  const anon = await playwright.request.newContext({ baseURL: baseURL! });
  const login = await anon.post("/api/session", { data: { username: L_NAME, password: L_PASSWORD } });
  expect(login.ok()).toBe(true);
  await anon.dispose();

  await page.goto("/");
  await page.getByTestId("nav-admin-members").click();
  await expect(page).toHaveURL(/\/admin\/members$/, T10);
  await expect(page.getByTestId("nav-admin-members")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("member-row")).toHaveCount(3, T10);

  const admin = row(page, "fake-user");
  await expect(admin.getByTestId("member-self")).toBeVisible();
  await expect(admin.getByTestId("member-role")).toContainText("Admin");
  await expect(admin.getByTestId("member-access")).toContainText("Mọi quyền");
  await openActions(admin);
  await expect(admin.getByTestId("member-lock")).toHaveCount(0);
  await expect(admin.getByTestId("member-reset-password")).toHaveCount(0);
  await expect(admin.getByTestId("member-edit-access")).toHaveCount(0);
  await expect(admin.getByTestId("member-edit-username")).toBeVisible();
  await page.keyboard.press("Escape");

  const m = row(page, M_NAME);
  await expect(m.getByTestId("member-last-login")).toContainText("Chưa đăng nhập");
  await expect(m.getByTestId("member-source")).toContainText("Không qua link mời");

  const l = row(page, L_NAME);
  await expect(l.getByTestId("member-source")).toContainText(`Link mời #${linkId}`);
  await expect(l.getByTestId("member-source")).toContainText("Đang mời");
  await expect(l.getByTestId("member-last-login")).not.toContainText("Chưa đăng nhập");
  await expect(l.getByTestId("member-last-login")).toContainText(/\d{2}:\d{2}/);
});

test("AC-16 E2E: chỉ có mình admin", async ({ page, harness: _harness }) => {
  await page.goto("/admin/members");
  await expect(page.getByTestId("member-row")).toHaveCount(1, T10);
  await expect(row(page, "fake-user")).toBeVisible();
  const only = page.getByTestId("member-list-only-self");
  await expect(only).toBeVisible();
  await only.locator('a[href="/admin/invites"]').click();
  await expect(page).toHaveURL(/\/admin\/invites$/, T10);
});

test("AC-17 E2E: sửa quyền member", async ({ page, harness, playwright, baseURL }) => {
  await twoProjects(harness);
  await seedMemberM(harness);
  const mApi = await requestAs(playwright, harness, baseURL!, M_NAME);

  await page.goto("/admin/members");
  const m = row(page, M_NAME);
  await openActions(m);
  await m.getByTestId("member-edit-access").click();
  const editor = m.getByTestId("member-access-editor");
  await expect(editor).toBeVisible(T10);
  const opt1 = editor.getByTestId("member-access-project-option").filter({ hasText: TITLE_1 });
  const opt2 = editor.getByTestId("member-access-project-option").filter({ hasText: TITLE_2 });
  await expect(opt1.getByRole("checkbox")).toBeChecked(T10);
  await opt1.getByRole("checkbox").uncheck();
  await opt2.getByRole("checkbox").check();
  await m.getByTestId("member-access-save").click();

  await expect(m.getByTestId("member-access")).toContainText(TITLE_2, T10);
  await expect(m.getByTestId("member-access")).not.toContainText(TITLE_1);
  const s1 = await mApi.get("/api/session");
  expect((await s1.json()).access.tools).toEqual([{ tool: "translator", projects: ["org:fake/2"] }]);

  await openActions(m);
  await m.getByTestId("member-edit-access").click();
  await editor.getByTestId("member-access-project-option").filter({ hasText: TITLE_2 }).getByRole("checkbox").uncheck();
  await m.getByTestId("member-access-save").click();
  await expect(m.getByTestId("member-access")).toContainText("Chưa được cấp tool nào", T10);
  const s2 = await mApi.get("/api/session");
  expect((await s2.json()).access.tools).toEqual([]);
  await mApi.dispose();
});

test("AC-18 E2E: khoá và mở khoá", async ({ page, harness, browser, baseURL }) => {
  await twoProjects(harness);
  await seedMemberM(harness);
  const member = await pageAs(browser, harness, baseURL!, M_NAME);
  await member.page.goto("/");
  await expect(member.page.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible(T10);

  await page.goto("/admin/members");
  const m = row(page, M_NAME);
  await openActions(m);
  await m.getByTestId("member-lock").click();
  await m.getByTestId("member-lock-confirm").click();
  await expect(m).toHaveAttribute("data-status", "locked", T10);
  await expect(m.getByTestId("member-status")).toContainText("Đã khoá");

  await member.page.reload();
  await expect(member.page).toHaveURL(/\/login/, T10);
  await loginViaForm(member.page, M_NAME, M_PASSWORD);
  await expect(member.page.getByTestId("login-error")).toContainText("Tài khoản đã bị khoá", T10);

  await openActions(m);
  await m.getByTestId("member-unlock").click();
  await expect(m).toHaveAttribute("data-status", "active", T10);
  await loginViaForm(member.page, M_NAME, M_PASSWORD);
  await expect(member.page.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible(T10);
  await member.ctx.close();
});

test("AC-19 E2E: khoá nhắc link nguồn còn đang mời", async ({ page, harness, playwright, baseURL }) => {
  await twoProjects(harness);
  await seedMemberM(harness);
  const linkId = await seedMemberL(page, playwright, baseURL!);

  await page.goto("/admin/members");
  const l = row(page, L_NAME);
  await openActions(l);
  await l.getByTestId("member-lock").click();
  const hint = l.getByTestId("member-lock-invite-hint");
  await expect(hint).toBeVisible(T10);
  await expect(hint).toContainText(`#${linkId}`);
  await expect(hint.locator('a[href="/admin/invites"]')).toBeVisible();
  await l.getByTestId("member-lock-cancel").click();

  const m = row(page, M_NAME);
  await openActions(m);
  await m.getByTestId("member-lock").click();
  await expect(m.getByTestId("member-lock-confirm")).toBeVisible(T10);
  await expect(m.getByTestId("member-lock-invite-hint")).toHaveCount(0);
});

test("AC-20 E2E: đặt lại mật khẩu", async ({ page, harness, browser, baseURL }) => {
  await twoProjects(harness);
  await seedMemberM(harness);
  const member = await pageAs(browser, harness, baseURL!, M_NAME);
  await member.page.goto("/");
  await expect(member.page.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible(T10);

  await page.goto("/admin/members");
  const m = row(page, M_NAME);
  await openActions(m);
  await m.getByTestId("member-reset-password").click();
  await m.getByTestId("member-reset-confirm").click();
  const temp = m.getByTestId("member-temp-password");
  await expect(temp).toHaveValue(/^\S{4}-\S{4}-\S{4}-\S{4}$/, T10);
  await expect(m).toHaveAttribute("data-status", "password_change_required", T10);
  const tempPassword = await temp.inputValue();

  await member.page.reload();
  await expect(member.page).toHaveURL(/\/login/, T10);
  await loginViaForm(member.page, M_NAME, tempPassword);
  await expect(member.page).toHaveURL(/\/change-password/, T10);
  await expect(member.page.getByTestId("password-change-page")).toBeVisible(T10);

  await m.getByTestId("member-temp-password-done").click();
  await page.goto("/admin/members");
  await expect(page.getByTestId("member-row")).toHaveCount(2, T10);
  await expect(page.getByTestId("member-temp-password")).toHaveCount(0);
  await member.ctx.close();
});

test("AC-21 E2E: sửa username", async ({ page, harness, playwright, baseURL }) => {
  await twoProjects(harness);
  await seedMemberM(harness);
  await seedMemberN(harness);

  await page.goto("/admin/members");
  await editUsername(row(page, M_NAME), "octo-dog");
  const dog = row(page, "octo-dog");
  await expect(dog.getByTestId("member-username")).toHaveText("octo-dog", T10);
  const anon = await playwright.request.newContext({ baseURL: baseURL! });
  const ok = await anon.post("/api/session", { data: { username: "octo-dog", password: M_PASSWORD } });
  expect(ok.status()).toBe(200);
  await anon.dispose();

  await editUsername(dog, "Other-User");
  await expect(dog.getByTestId("member-username-error")).toContainText("đã có người dùng", T10);
  await expect(dog.getByTestId("member-username-error")).toBeVisible();
  await expect(row(page, "octo-dog")).toBeVisible();
  await dog.getByTestId("member-username-cancel").click();

  await editUsername(row(page, "fake-user"), "fake-admin");
  const self = row(page, "fake-admin");
  await expect(self.getByTestId("member-self")).toBeVisible(T10);
  await expect(page.getByTestId("sidebar-user")).toContainText("fake-admin", T10);
});

test("AC-22 E2E: hai tab, thao tác trên dữ liệu cũ", async ({ page, context, harness }) => {
  await twoProjects(harness);
  await seedMemberM(harness);
  await seedMemberN(harness);

  const p1 = page;
  await p1.goto("/admin/members");
  await expect(p1.getByTestId("member-row")).toHaveCount(3, T10);
  const p2 = await context.newPage();
  await p2.goto("/admin/members");
  await expect(p2.getByTestId("member-row")).toHaveCount(3, T10);

  await editUsername(row(p2, "other-user"), "taken-name");
  await expect(row(p2, "taken-name")).toBeVisible(T10);

  const m = row(p1, M_NAME);
  await editUsername(m, "taken-name");
  await expect(m.getByTestId("member-username-error")).toBeVisible(T10);
  await expect(row(p1, "taken-name")).toHaveCount(1, T10);
});

test("AC-23 E2E: member không vào được màn Thành viên", async ({ harness, browser, baseURL }) => {
  await twoProjects(harness);
  await seedMemberM(harness);
  const member = await pageAs(browser, harness, baseURL!, M_NAME);
  const p = member.page;

  await p.goto("/");
  await expect(p.getByTestId("app-sidebar")).toBeVisible(T10);
  await expect(p.getByTestId("nav-admin-members")).toHaveCount(0);

  await p.goto("/admin/members");
  const noAccess = p.getByTestId("no-access-page");
  await expect(noAccess).toBeVisible(T10);
  await expect(noAccess).toHaveAttribute("data-tool", "admin");
  await expect(p).toHaveURL(/\/admin\/members$/);

  const list = await p.request.get("/api/admin/members");
  expect(list.status()).toBe(403);
  const lock = await p.request.post("/api/admin/members/1/lock", { data: {} });
  expect(lock.status()).toBe(403);
  await member.ctx.close();
});
