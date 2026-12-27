// @story: 062
import { test, expect, type Harness } from "../support/harness";
import type { Browser, BrowserContext, Locator, Page } from "@playwright/test";

const T10 = { timeout: 10_000 };

const M_NAME = "Octo-Cat";
const M_PASSWORD = "member-pass-123";
const B_NAME = "boss-two";
const B_PASSWORD = "boss-pass-1234";

async function seedMemberM(harness: Harness) {
  await harness.createAccount({ username: M_NAME, password: M_PASSWORD, role: "member" });
  await harness.setAccess(M_NAME, [{ tool: "translator", projects: ["org:fake/1"] }]);
}

async function seedAdminB(harness: Harness) {
  await harness.createAccount({ username: B_NAME, password: B_PASSWORD, role: "admin" });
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

async function openActions(r: Locator) {
  await r.getByTestId("member-actions").click();
  await expect(r.getByTestId("member-actions-menu")).toBeVisible(T10);
}

async function itemTestIds(menu: Locator): Promise<(string | null)[]> {
  return menu.getByRole("menuitem").evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
}

async function memberId(page: Page, username: string): Promise<number> {
  const res = await page.request.get("/api/admin/members");
  const { members } = (await res.json()) as { members: Array<{ id: number; username: string }> };
  const found = members.find((m) => m.username === username);
  expect(found).toBeTruthy();
  return found!.id;
}

async function loginViaForm(page: Page, username: string, password: string) {
  await page.getByTestId("login-username").fill(username);
  await page.getByTestId("login-password").fill(password);
  await page.getByTestId("login-submit").click();
}

test("AC-13 E2E: mục menu cho hàng admin khác và hàng member", async ({ page, harness }) => {
  await seedAdminB(harness);
  await seedMemberM(harness);
  await page.goto("/admin/members");
  await expect(page.getByTestId("member-row")).toHaveCount(3, T10);

  await expect(row(page, B_NAME).getByTestId("member-role")).toContainText("Admin");
  const b = row(page, B_NAME);
  await openActions(b);
  expect(await itemTestIds(b.getByTestId("member-actions-menu"))).toEqual([
    "member-edit-username",
    "member-demote",
    "member-reset-password",
    "member-lock",
  ]);

  const m = row(page, M_NAME);
  await openActions(m);
  expect(await itemTestIds(m.getByTestId("member-actions-menu"))).toEqual([
    "member-edit-access",
    "member-edit-username",
    "member-promote",
    "member-reset-password",
    "member-lock",
  ]);

  const self = row(page, "fake-user");
  await openActions(self);
  expect(await itemTestIds(self.getByTestId("member-actions-menu"))).toEqual(["member-edit-username", "member-self-account"]);
});

test("AC-14 E2E: nâng member lên admin", async ({ page, harness, browser, baseURL }) => {
  await seedMemberM(harness);
  const member = await pageAs(browser, harness, baseURL!, M_NAME);
  await member.page.goto("/account");
  await expect(member.page.getByTestId("app-sidebar")).toBeVisible(T10);
  await expect(member.page.getByTestId("nav-admin-members")).toHaveCount(0);

  await page.goto("/admin/members");
  const m = row(page, M_NAME);
  await expect(m).toBeVisible(T10);
  await openActions(m);
  await m.getByTestId("member-promote").click();
  const group = page.getByTestId("member-promote-group");
  await expect(group).toBeVisible(T10);
  await expect(page.getByTestId("member-promote-cancel")).toBeFocused();
  await expect(group).toContainText(M_NAME);

  await page.getByTestId("member-promote-cancel").click();
  await expect(group).toBeHidden();
  await expect(m.getByTestId("member-role")).toContainText("Thành viên");

  await openActions(m);
  await m.getByTestId("member-promote").click();
  await expect(page.getByTestId("member-promote-group")).toBeVisible(T10);
  await page.getByTestId("member-promote-confirm").click();
  await expect(page.getByTestId("member-promote-group")).toBeHidden(T10);
  await expect(m.getByTestId("member-role")).toContainText("Admin", T10);
  await expect(m.getByTestId("member-access")).toContainText("Mọi quyền");
  await openActions(m);
  const menu = m.getByTestId("member-actions-menu");
  await expect(menu.getByTestId("member-demote")).toBeVisible();
  await expect(menu.getByTestId("member-edit-access")).toHaveCount(0);
  await expect(menu.getByTestId("member-promote")).toHaveCount(0);

  await member.page.reload();
  await expect(member.page).not.toHaveURL(/\/login/);
  await member.page.getByTestId("nav-group-admin").click();
  await expect(member.page.getByTestId("nav-admin-members")).toBeVisible(T10);
  await member.page.goto("/admin/members");
  await expect(member.page.getByTestId("admin-members-page")).toBeVisible(T10);
  await member.ctx.close();
});

test("AC-15 E2E: hạ admin khác, người bị hạ không bị đăng xuất", async ({ page, harness, browser, baseURL }) => {
  await seedAdminB(harness);
  const boss = await pageAs(browser, harness, baseURL!, B_NAME);
  await boss.page.goto("/admin/members");
  await expect(boss.page.getByTestId("admin-members-page")).toBeVisible(T10);

  await page.goto("/admin/members");
  const b = row(page, B_NAME);
  await expect(b).toBeVisible(T10);
  await openActions(b);
  await b.getByTestId("member-demote").click();
  await page.getByTestId("member-demote-confirm").click();
  await expect(b.getByTestId("member-role")).toContainText("Thành viên", T10);
  await expect(b.getByTestId("member-access")).toContainText("Chưa được cấp tool nào");
  await openActions(b);
  const menu = b.getByTestId("member-actions-menu");
  await expect(menu.getByTestId("member-edit-access")).toBeVisible();
  await expect(menu.getByTestId("member-promote")).toBeVisible();

  await boss.page.reload();
  const noAccess = boss.page.getByTestId("no-access-page");
  await expect(noAccess).toBeVisible(T10);
  await expect(noAccess).toHaveAttribute("data-tool", "admin");
  await expect(boss.page).not.toHaveURL(/\/login/);
  await expect(boss.page.getByTestId("nav-admin-members")).toHaveCount(0);
  const session = await boss.page.request.get("/api/session");
  expect(session.status()).toBe(200);
  const body = await session.json();
  expect(body.user.role).toBe("member");
  expect(body.access.tools).toEqual([]);
  await boss.ctx.close();
});

test("AC-16 E2E: khoá và mở khoá admin khác", async ({ page, harness, browser, baseURL }) => {
  await seedAdminB(harness);
  const boss = await pageAs(browser, harness, baseURL!, B_NAME);
  await boss.page.goto("/admin/members");
  await expect(boss.page.getByTestId("admin-members-page")).toBeVisible(T10);

  await page.goto("/admin/members");
  const b = row(page, B_NAME);
  await openActions(b);
  await b.getByTestId("member-lock").click();
  await b.getByTestId("member-lock-confirm").click();
  await expect(b).toHaveAttribute("data-status", "locked", T10);

  await boss.page.reload();
  await expect(boss.page).toHaveURL(/\/login/, T10);
  await loginViaForm(boss.page, B_NAME, B_PASSWORD);
  await expect(boss.page.getByTestId("login-error")).toContainText("Tài khoản đã bị khoá", T10);

  await openActions(b);
  await b.getByTestId("member-unlock").click();
  await expect(b).toHaveAttribute("data-status", "active", T10);
  await expect(b.getByTestId("member-role")).toContainText("Admin");
  await loginViaForm(boss.page, B_NAME, B_PASSWORD);
  await expect(boss.page.getByTestId("nav-admin-members")).toBeVisible(T10);
  await boss.ctx.close();
});

test("AC-17 E2E: đặt lại mật khẩu cho admin khác", async ({ page, harness, browser, baseURL }) => {
  await seedAdminB(harness);
  const boss = await pageAs(browser, harness, baseURL!, B_NAME);
  await boss.page.goto("/admin/members");
  await expect(boss.page.getByTestId("admin-members-page")).toBeVisible(T10);

  await page.goto("/admin/members");
  const b = row(page, B_NAME);
  await openActions(b);
  await b.getByTestId("member-reset-password").click();
  await b.getByTestId("member-reset-confirm").click();
  const temp = b.getByTestId("member-temp-password");
  await expect(temp).toHaveValue(/^\S{4}-\S{4}-\S{4}-\S{4}$/, T10);
  const tempPassword = await temp.inputValue();

  await boss.page.reload();
  await expect(boss.page).toHaveURL(/\/login/, T10);
  await loginViaForm(boss.page, B_NAME, tempPassword);
  await expect(boss.page).toHaveURL(/\/change-password/, T10);
  await boss.page.getByTestId("password-change-current").fill(tempPassword);
  await boss.page.getByTestId("password-change-new").fill("boss-new-pass-5678");
  await boss.page.getByTestId("password-change-confirm").fill("boss-new-pass-5678");
  await boss.page.getByTestId("password-change-submit").click();
  await expect(boss.page.getByTestId("nav-admin-members")).toBeVisible(T10);
  await boss.ctx.close();
});

test("AC-18 E2E: hai admin hạ nhau, admin bị hạ trước không hạ được người kia", async ({ page, harness, browser, baseURL }) => {
  await seedAdminB(harness);
  const boss = await pageAs(browser, harness, baseURL!, B_NAME);
  await boss.page.goto("/admin/members");
  await expect(boss.page.getByTestId("admin-members-page")).toBeVisible(T10);

  // Trang của fake-user phải còn cũ khi bấm: giữ kênh đẩy không trả lời, nếu không tin "bị hạ quyền" có thể tới trước cú bấm và app tự rời trang.
  // Kênh đẩy chạy trong SharedWorker thì `page.route` không thấy, nên cho trang này dùng kênh trong tab.
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, "SharedWorker");
  });
  await page.route("**/api/events", () => undefined);
  await page.goto("/admin/members");
  const b = row(page, B_NAME);
  await expect(b.getByTestId("member-role")).toContainText("Admin", T10);
  const adminId = await memberId(boss.page, "fake-user");

  const demoted = await boss.page.request.put(`/api/admin/members/${adminId}/role`, { data: { role: "member" } });
  expect(demoted.status()).toBe(200);

  await openActions(b);
  await b.getByTestId("member-demote").click();
  await page.getByTestId("member-demote-confirm").click();
  const noAccess = page.getByTestId("no-access-page");
  await expect(noAccess).toBeVisible(T10);
  await expect(noAccess).toHaveAttribute("data-tool", "admin");
  await expect(page).not.toHaveURL(/\/login/);

  const list = await boss.page.request.get("/api/admin/members");
  const { members } = (await list.json()) as { members: Array<{ username: string; role: string; locked?: boolean; status?: string }> };
  const bossRow = members.find((m) => m.username === B_NAME)!;
  const fakeRow = members.find((m) => m.username === "fake-user")!;
  expect(bossRow.role).toBe("admin");
  expect(fakeRow.role).toBe("member");
  await boss.ctx.close();
});

test("AC-19 E2E: member không đổi được vai trò, không khôi phục được admin", async ({ page, harness, browser, baseURL }) => {
  await seedAdminB(harness);
  await seedMemberM(harness);
  const member = await pageAs(browser, harness, baseURL!, M_NAME);
  await page.goto("/admin/members");
  const mId = await memberId(page, M_NAME);
  const bId = await memberId(page, B_NAME);
  const adminId = await memberId(page, "fake-user");

  const promote = await member.page.request.put(`/api/admin/members/${mId}/role`, { data: { role: "admin" } });
  expect(promote.status()).toBe(403);
  expect((await promote.json()).error).toBe("forbidden");
  const reset = await member.page.request.post(`/api/admin/members/${bId}/reset-password`, { data: {} });
  expect(reset.status()).toBe(403);
  expect((await reset.json()).error).toBe("forbidden");
  const demote = await member.page.request.put(`/api/admin/members/${bId}/role`, { data: { role: "member" } });
  expect(demote.status()).toBe(403);

  const list = await page.request.get("/api/admin/members");
  const { members } = (await list.json()) as { members: Array<{ username: string; role: string }> };
  expect(members.find((x) => x.username === M_NAME)!.role).toBe("member");

  const self = await page.request.put(`/api/admin/members/${adminId}/role`, { data: { role: "member" } });
  expect(self.status()).toBe(409);
  expect((await self.json()).error).toBe("cannot_target_self");
  await member.ctx.close();
});
