// @story: 063
import { test, expect, type Harness } from "../support/harness";
import type { Locator, Page, PlaywrightWorkerArgs } from "@playwright/test";

const T0 = "2026-12-10T01:00:00Z";
const T10 = { timeout: 10_000 };
const P1 = { owner: "fake", number: 1 };
const P2 = { owner: "fake", number: 2 };
const TITLE_1 = "Fake Project";

const M_NAME = "Octo-Cat";
const M_PASSWORD = "member-pass-123";
const L_NAME = "link-user";
const L_PASSWORD = "link-pass-1234";
const K_NAME = "Khoa-K";
const N_NAME = "other-user";

type Playwright = PlaywrightWorkerArgs["playwright"];

async function twoProjects(harness: Harness) {
  await harness.setClock(T0);
  await harness.setProjects([P1, P2]);
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: [] });
  await harness.seedBoard({ project: P2, title: "Bảng thứ hai", issues: [] });
  await harness.runPoll();
}

async function seedMemberM(harness: Harness) {
  await harness.createAccount({ username: M_NAME, password: M_PASSWORD, role: "member" });
  await harness.setAccess(M_NAME, [{ tool: "translator", projects: ["org:fake/1"] }]);
}

async function seedMemberN(harness: Harness) {
  await harness.createAccount({ username: N_NAME, password: "other-pass-1234", role: "member" });
  await harness.setAccess(N_NAME, [{ tool: "translator", projects: ["org:fake/1"] }]);
}

/** Member "vào qua link": admin (page) tạo link, context riêng đăng ký tại T0. */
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

/** Id member theo username qua API admin (dữ liệu dựng, không phải thao tác UI). */
async function memberId(page: Page, username: string): Promise<number> {
  const res = await page.request.get("/api/admin/members");
  const { members } = (await res.json()) as { members: Array<{ id: number; username: string }> };
  const found = members.find((m) => m.username === username);
  expect(found).toBeTruthy();
  return found!.id;
}

async function seedMemberK(harness: Harness, page: Page) {
  await harness.createAccount({ username: K_NAME, password: "khoa-pass-1234", role: "member" });
  await harness.setAccess(K_NAME, [{ tool: "translator", projects: ["org:fake/1"] }]);
  const id = await memberId(page, K_NAME);
  const res = await page.request.post(`/api/admin/members/${id}/lock`, { data: {} });
  expect(res.ok()).toBe(true);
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

test("AC-4 E2E: bảng một hàng mỗi người", async ({ page, harness, playwright, baseURL }) => {
  await twoProjects(harness);
  await seedMemberM(harness);
  await harness.createSession(M_NAME);
  await seedMemberL(page, playwright, baseURL!);
  await seedMemberK(harness, page);
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.goto("/admin/members");
  const list = page.getByTestId("member-list");
  await expect(page.getByTestId("member-row")).toHaveCount(4, T10);
  await expect(list).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(1);
  for (const name of ["Username", "Trạng thái", "Quyền", "Vào qua", "Đăng nhập cuối", "Thao tác"]) {
    await expect(page.getByRole("columnheader", { name })).toHaveCount(1);
  }
  await expect(page.getByTestId("member-username")).toHaveText(["fake-user", M_NAME, L_NAME, K_NAME]);

  const rows = page.getByTestId("member-row");
  for (let i = 0; i < 4; i++) {
    const r = rows.nth(i);
    const actions = r.getByTestId("member-actions");
    await expect(actions).toHaveCount(1);
    await expect(actions).toHaveAttribute("aria-haspopup", "menu");
    await expect(actions).toHaveAttribute("aria-expanded", "false");
    const username = (await r.getByTestId("member-username").innerText()).trim();
    await expect(actions).toHaveAccessibleName(new RegExp(username));
    await expect(r.getByRole("button")).toHaveCount(1);
    const box = await r.boundingBox();
    expect(box!.height).toBeLessThanOrEqual(64);
  }

  await expect(row(page, M_NAME).getByTestId("member-sessions")).toContainText("1 phiên đang mở");
  await expect(row(page, K_NAME).getByTestId("member-sessions")).toHaveCount(0);
  await expect(row(page, K_NAME).getByTestId("member-locked-at")).toContainText("Khoá lúc");
  await expect(row(page, L_NAME).getByTestId("member-source-detail")).toContainText("bởi fake-user");
});

test("AC-5 E2E: mục menu theo hàng", async ({ page, harness, playwright, baseURL }) => {
  await twoProjects(harness);
  await seedMemberM(harness);
  await seedMemberL(page, playwright, baseURL!);
  await seedMemberK(harness, page);

  await page.goto("/admin/members");
  await expect(page.getByTestId("member-row")).toHaveCount(4, T10);

  const admin = row(page, "fake-user");
  await openActions(admin);
  const adminMenu = admin.getByTestId("member-actions-menu");
  await expect(adminMenu).toHaveAttribute("role", "menu");
  expect(await itemTestIds(adminMenu)).toEqual(["member-edit-username", "member-self-account"]);
  await expect(admin.getByTestId("member-self-account")).toHaveAttribute("href", "/account");

  const m = row(page, M_NAME);
  await openActions(m);
  await expect(page.getByTestId("member-actions-menu")).toHaveCount(1);
  await expect(adminMenu).toBeHidden();
  expect(await itemTestIds(m.getByTestId("member-actions-menu"))).toEqual([
    "member-edit-access",
    "member-edit-username",
    "member-promote",
    "member-reset-password",
    "member-lock",
  ]);
  await expect(m.getByTestId("member-unlock")).toHaveCount(0);

  const k = row(page, K_NAME);
  await openActions(k);
  await expect(page.getByTestId("member-actions-menu")).toHaveCount(1);
  await expect(k.getByTestId("member-unlock")).toBeVisible();
  await expect(k.getByTestId("member-lock")).toHaveCount(0);
});

test("AC-6 E2E: menu bằng bàn phím", async ({ page, harness }) => {
  await twoProjects(harness);
  await seedMemberM(harness);
  await page.goto("/admin/members");
  const m = row(page, M_NAME);
  const actions = m.getByTestId("member-actions");
  const menu = m.getByTestId("member-actions-menu");
  await expect(actions).toBeVisible(T10);

  await actions.focus();
  await page.keyboard.press("Enter");
  await expect(menu).toBeVisible(T10);
  await expect(actions).toHaveAttribute("aria-expanded", "true");
  await expect(m.getByTestId("member-edit-access")).toBeFocused();

  await page.keyboard.press("ArrowDown");
  await expect(m.getByTestId("member-edit-username")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(m.getByTestId("member-edit-access")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(m.getByTestId("member-lock")).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(actions).toHaveAttribute("aria-expanded", "false");
  await expect(actions).toBeFocused();

  await page.keyboard.press("ArrowDown");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(menu).toBeHidden();

  await openActions(m);
  await page.getByRole("heading", { level: 1 }).click();
  await expect(menu).toBeHidden();
});

test("AC-7 E2E: hộp thoại mở từ menu, Escape và trả focus", async ({ page, harness }) => {
  await twoProjects(harness);
  await seedMemberM(harness);
  await page.goto("/admin/members");
  const m = row(page, M_NAME);
  const actions = m.getByTestId("member-actions");
  await expect(actions).toBeVisible(T10);

  await actions.focus();
  await page.keyboard.press("Enter");
  await expect(m.getByTestId("member-edit-access")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(m.getByTestId("member-edit-username")).toBeFocused();
  await page.keyboard.press("Enter");

  const dlg = m.getByTestId("member-username-editor");
  await expect(dlg).toBeVisible(T10);
  await expect(m.getByRole("dialog", { name: "Sửa username của Octo-Cat" })).toBeVisible();
  expect(await dlg.evaluate((el) => el.matches(":modal") || el.getAttribute("aria-modal") === "true")).toBe(true);
  await expect(m.getByTestId("member-username-input")).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dlg).toBeHidden();
  await expect(m.getByTestId("member-username")).toHaveText(M_NAME);
  await expect(actions).toBeFocused();

  await openActions(m);
  await m.getByTestId("member-lock").click();
  await expect(m.getByTestId("member-lock-cancel")).toBeFocused();
  await m.getByTestId("member-lock-cancel").click();
  await expect(m.getByTestId("member-lock-group")).toBeHidden();
  await expect(m).toHaveAttribute("data-status", "active");
  await expect(actions).toBeFocused();
});

test("AC-8 E2E: focus không thoát khỏi hộp thoại", async ({ page, harness }) => {
  await twoProjects(harness);
  await seedMemberM(harness);
  await seedMemberN(harness);
  await page.goto("/admin/members");
  const m = row(page, M_NAME);
  await openActions(m);
  await m.getByTestId("member-edit-access").click();
  const editor = m.getByTestId("member-access-editor");
  await expect(editor).toBeVisible(T10);

  const focusable = await editor.evaluate(
    (el) =>
      el.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
        .length,
  );
  expect(focusable).toBeGreaterThan(0);

  const insideOrBody = () =>
    page.evaluate(() => {
      const a = document.activeElement;
      return a === null || a === document.body || !!a.closest('[data-testid="member-access-editor"]');
    });
  for (const key of ["Tab", "Shift+Tab"]) {
    for (let i = 0; i < focusable + 2; i++) {
      await page.keyboard.press(key);
      expect(await insideOrBody()).toBe(true);
    }
  }

  const opt1 = editor.getByTestId("member-access-project-option").filter({ hasText: TITLE_1 }).getByRole("checkbox");
  await expect(opt1).toBeChecked();
  await opt1.uncheck();
  await page.mouse.click(2, 2);
  await expect(editor).toBeVisible();
  await expect(opt1).not.toBeChecked();
});

test("AC-9 E2E: mật khẩu tạm không mất cho tới khi Xong", async ({ page, harness }) => {
  await twoProjects(harness);
  await seedMemberM(harness);
  await page.goto("/admin/members");
  const m = row(page, M_NAME);
  await openActions(m);
  await m.getByTestId("member-reset-password").click();
  await m.getByTestId("member-reset-confirm").click();

  const result = m.getByTestId("member-temp-password-result");
  await expect(result).toBeVisible(T10);
  expect(await result.evaluate((el) => el.matches(":modal") || el.getAttribute("aria-modal") === "true")).toBe(true);
  const temp = m.getByTestId("member-temp-password");
  await expect(temp).toHaveValue(/^\S{4}-\S{4}-\S{4}-\S{4}$/);
  const value = await temp.inputValue();
  await expect(m.getByTestId("member-temp-password-copy")).toBeFocused();

  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(temp).toBeVisible();
  await expect(temp).toHaveValue(value);

  await m.getByTestId("member-temp-password-done").click();
  await expect(page.getByTestId("member-temp-password")).toHaveCount(0);
  await expect(m.getByTestId("member-actions")).toBeFocused();
});

test("AC-10 E2E: 720px chuyển thẻ", async ({ page, harness, playwright, baseURL }) => {
  await twoProjects(harness);
  await seedMemberM(harness);
  await seedMemberL(page, playwright, baseURL!);
  await page.setViewportSize({ width: 720, height: 900 });
  await page.goto("/admin/members");
  await expect(page.getByTestId("member-row")).toHaveCount(3, T10);

  await expect(page.getByRole("columnheader")).toHaveCount(0);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  const listBox = (await page.getByTestId("member-list").boundingBox())!;
  const rows = page.getByTestId("member-row");
  for (let i = 0; i < 3; i++) {
    const rb = (await rows.nth(i).boundingBox())!;
    expect(Math.abs(rb.width - listBox.width)).toBeLessThanOrEqual(2);
    const ab = (await rows.nth(i).getByTestId("member-actions").boundingBox())!;
    expect(ab.x).toBeGreaterThanOrEqual(0);
    expect(ab.x + ab.width).toBeLessThanOrEqual(720);
  }

  const m = row(page, M_NAME);
  for (const label of ["Trạng thái", "Quyền", "Vào qua", "Đăng nhập cuối"]) {
    await expect(m).toContainText(label);
  }
  await expect(m.getByTestId("member-status")).toBeVisible();
  await expect(m.getByTestId("member-access")).toBeVisible();
  await expect(m.getByTestId("member-source")).toContainText("Không qua link mời");
  await expect(m.getByTestId("member-last-login")).toContainText("Chưa đăng nhập");

  const last = rows.last();
  await openActions(last);
  const mb = (await last.getByTestId("member-actions-menu").boundingBox())!;
  expect(mb.x).toBeGreaterThanOrEqual(0);
  expect(mb.y).toBeGreaterThanOrEqual(0);
  expect(mb.x + mb.width).toBeLessThanOrEqual(720);
  expect(mb.y + mb.height).toBeLessThanOrEqual(900);

  await last.getByTestId("member-edit-access").click();
  const editor = last.getByTestId("member-access-editor");
  await expect(editor).toBeVisible(T10);
  const eb = (await editor.boundingBox())!;
  expect(eb.x).toBeGreaterThanOrEqual(0);
  expect(eb.x + eb.width).toBeLessThanOrEqual(720);
});

test("AC-11 E2E: tải lại danh sách không đóng hộp, không mất lựa chọn", async ({ page, harness }) => {
  await twoProjects(harness);
  await seedMemberM(harness);
  await seedMemberN(harness);
  await page.goto("/admin/members");
  const m = row(page, M_NAME);
  await openActions(m);
  await m.getByTestId("member-edit-access").click();
  const editor = m.getByTestId("member-access-editor");
  await expect(editor).toBeVisible(T10);
  const opt1 = editor.getByTestId("member-access-project-option").filter({ hasText: TITLE_1 }).getByRole("checkbox");
  await expect(opt1).toBeChecked(T10);
  await opt1.uncheck();

  const id = await memberId(page, N_NAME);
  const res = await page.request.put(`/api/admin/members/${id}/username`, { data: { username: "renamed-user" } });
  expect(res.ok()).toBe(true);
  await page.evaluate(() => {
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
  });

  await expect(row(page, "renamed-user")).toBeVisible(T10);
  await expect(editor).toBeVisible();
  await expect(opt1).not.toBeChecked();
});

test("AC-12 E2E: mở khoá từ menu", async ({ page, harness }) => {
  await twoProjects(harness);
  await seedMemberK(harness, page);
  await page.goto("/admin/members");
  const k = row(page, K_NAME);
  await expect(k).toHaveAttribute("data-status", "locked", T10);
  await openActions(k);
  await k.getByTestId("member-unlock").click();

  await expect(k).toHaveAttribute("data-status", "active", T10);
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await expect(k.getByTestId("member-actions")).toBeFocused();
  const status = page.getByTestId("member-actions-status").filter({ hasText: new RegExp(`Đã mở khoá tài khoản.*${K_NAME}`) });
  await expect(status).toHaveCount(1);
});
