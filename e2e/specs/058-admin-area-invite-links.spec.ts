// @story: 058
import { test, expect, type Harness } from "../support/harness";
import type { BrowserContext, Page } from "@playwright/test";

const T0 = "2026-12-10T01:00:00Z";
const T10 = { timeout: 10_000 };
const P1 = { owner: "fake", number: 1 };
const P2 = { owner: "fake", number: 2 };
const TITLE_1 = "Fake Project";
const TITLE_2 = "Bảng thứ hai";
const URL_RE = /^http:\/\/localhost:4317\/invite\/[A-Za-z0-9_-]{43}$/;

const MEMBER = "dong-nghiep";
const MEMBER_PASSWORD = "mat-khau-dong-nghiep-1";
const OTHER = "dong-nghiep-2";

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

async function twoProjects(harness: Harness) {
  await harness.setClock(T0);
  await harness.setProjects([P1, P2]);
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: [] });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [] });
  await harness.runPoll();
}

/** Tạo link qua API bằng cookie admin của page. */
async function createInviteViaApi(page: Page, expiresInDays: number | null, projects = ["org:fake/1"]) {
  const res = await page.request.post("/api/admin/invites", {
    data: { tools: [{ tool: "translator", projects }], expiresInDays },
  });
  expect(res.status()).toBe(201);
  return (await res.json()).invite as { id: number; url: string };
}

async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}

test("AC-15 E2E: admin thấy khu Quản trị, danh sách trống", async ({ page }) => {
  await page.goto("/");
  const sidebar = page.getByTestId("app-sidebar");
  const nav = sidebar.getByTestId("nav-admin-invites");
  await expect(nav).toBeVisible(T10);
  await expect(nav).toHaveText(/Link mời/);
  await expect(sidebar.locator('[data-nav-group="admin"]')).toContainText("Quản trị");

  await nav.click();
  await expect(page).toHaveURL(/\/admin\/invites$/, T10);
  await expect(page.getByTestId("admin-invites-page")).toBeVisible(T10);
  await expect(page.getByTestId("nav-admin-invites")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("invite-list-empty")).toBeVisible(T10);

  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/invites$/, T10);
});

test("AC-16 E2E: tạo link mặc định 7 ngày và sao chép", async ({ page, context, harness }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await twoProjects(harness);
  await page.clock.setFixedTime(T0);

  await page.goto("/admin/invites");
  await expect(page.getByTestId("invite-expiry")).toHaveValue("7", T10);
  await expect(page.getByTestId("invite-create")).toBeDisabled();

  await page.getByTestId("invite-project-option").filter({ hasText: TITLE_2 }).getByRole("checkbox").check();
  await page.getByTestId("invite-create").click();

  await expect(page.getByTestId("invite-created")).toBeVisible(T10);
  await expect(page.getByTestId("invite-created-url")).toHaveValue(URL_RE);

  await page.getByTestId("invite-created-copy").click();
  await expect(page.getByTestId("invite-copied")).toBeVisible(T10);

  const row = page.getByTestId("invite-row").first();
  await expect(row).toHaveAttribute("data-status", "active", T10);
  await expect(row).toContainText("Đang mời");
  await expect(row).toContainText(TITLE_2);
  await expect(row).not.toContainText(TITLE_1);
  await expect(row).toContainText(/17\/12/);
});

test("AC-17 E2E: tạo link không hạn", async ({ page, harness }) => {
  await harness.setClock(T0);
  await page.goto("/admin/invites");
  await page.getByTestId("invite-expiry").selectOption("none");
  await page.getByTestId("invite-project-option").filter({ hasText: TITLE_1 }).getByRole("checkbox").check();
  await page.getByTestId("invite-create").click();

  const row = page.getByTestId("invite-row").first();
  await expect(row).toHaveAttribute("data-status", "active", T10);
  await expect(row).toContainText("Không hạn");
});

test("AC-18 E2E: chưa có project nào đang theo dõi", async ({ page, harness }) => {
  await harness.setProjects([]);
  await page.goto("/admin/invites");
  await expect(page.getByTestId("invite-no-projects")).toBeVisible(T10);
  await expect(page.getByTestId("invite-create")).toBeDisabled();
});

test("AC-19 E2E: sao chép lại và dừng mời", async ({ page, harness }) => {
  await harness.setClock(T0);
  await page.goto("/");
  const invite = await createInviteViaApi(page, 7);
  const token = invite.url.split("/invite/")[1]!;

  await page.goto("/admin/invites");
  const row = page.locator(`[data-testid="invite-row"][data-invite-id="${invite.id}"]`);
  await expect(row).toBeVisible(T10);
  await expect(row.getByTestId("invite-row-copy")).toBeVisible();
  await expect(row.getByTestId("invite-row-stop")).toBeVisible();
  // Không sửa được: không có ô nhập nào trong hàng.
  await expect(row.locator("input, select, textarea")).toHaveCount(0);

  await row.getByTestId("invite-row-stop").click();
  await row.getByTestId("invite-stop-confirm").click();

  await expect(row).toHaveAttribute("data-status", "stopped", T10);
  await expect(row).toContainText("Đã dừng");
  await expect(row.getByTestId("invite-row-copy")).toHaveCount(0);
  await expect(row.getByTestId("invite-row-stop")).toHaveCount(0);
  await expect(row).not.toContainText(token);

  await page.reload();
  await expect(row).toHaveAttribute("data-status", "stopped", T10);

  const res = await page.request.get("/api/admin/invites");
  const found = ((await res.json()).invites as Array<{ id: number; url: string | null }>).find((i) => i.id === invite.id);
  expect(found?.url).toBeNull();
});

test("AC-20 E2E: link hết hạn", async ({ page, harness }) => {
  await harness.setClock(T0);
  await page.goto("/");
  const invite = await createInviteViaApi(page, 1);

  await harness.setClock("2026-12-11T01:00:00Z");
  await page.goto("/admin/invites");
  const row = page.locator(`[data-testid="invite-row"][data-invite-id="${invite.id}"]`);
  await expect(row).toHaveAttribute("data-status", "expired", T10);
  await expect(row).toContainText("Hết hạn");
  await expect(row.getByTestId("invite-row-copy")).toHaveCount(0);
  await expect(row.getByTestId("invite-row-stop")).toHaveCount(0);
});

test("AC-21 E2E: member không thấy và không vào được khu Quản trị", async ({ page, context, baseURL, harness }) => {
  await harness.createAccount({ username: MEMBER, password: MEMBER_PASSWORD, role: "member" });
  await harness.setAccess(MEMBER, [{ tool: "translator", projects: ["org:fake/1"] }]);
  await harness.createAccount({ username: OTHER, password: MEMBER_PASSWORD, role: "member" });
  await harness.setAccess(OTHER, []);

  await actAs(harness, context, baseURL!, MEMBER);
  await page.goto("/");
  await expect(page.getByTestId("app-sidebar")).toBeVisible(T10);
  await expect(page.getByTestId("nav-admin-invites")).toHaveCount(0);
  await expect(page.getByTestId("app-sidebar")).not.toContainText("Quản trị");

  await page.goto("/admin/invites");
  const noAccess = page.getByTestId("no-access-page");
  await expect(noAccess).toBeVisible(T10);
  await expect(noAccess).toHaveAttribute("data-reason", "tool");
  await expect(noAccess).toHaveAttribute("data-tool", "admin");
  await expect(page).toHaveURL(/\/admin\/invites$/);

  const get = await page.request.get("/api/admin/invites");
  expect(get.status()).toBe(403);
  expect(await get.json()).toEqual({ error: "forbidden" });
  const post = await page.request.post("/api/admin/invites", {
    data: { tools: [{ tool: "translator", projects: ["org:fake/1"] }], expiresInDays: 7 },
  });
  expect(post.status()).toBe(403);
  expect(await post.json()).toEqual({ error: "forbidden" });

  await actAs(harness, context, baseURL!, OTHER);
  await page.goto("/admin/invites");
  await expect(page.getByTestId("no-access-page")).toHaveAttribute("data-reason", "no-tools", T10);
});

test("AC-22 E2E: cửa sổ hẹp", async ({ page, harness }) => {
  await harness.setClock(T0);
  await page.setViewportSize({ width: 720, height: 900 });
  await page.goto("/admin/invites");
  const box = await page.getByTestId("app-sidebar").boundingBox();
  expect(box!.height).toBeLessThan(450);
  await page.getByRole("button", { name: "Mở menu" }).click();
  await expect(page.getByTestId("nav-admin-invites")).toBeVisible(T10);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("nav-drawer")).toBeHidden();

  await expect(page.getByTestId("invite-form")).toBeVisible(T10);
  await page.getByTestId("invite-project-option").first().getByRole("checkbox").check();
  await page.getByTestId("invite-create").click();
  await expect(page.getByTestId("invite-row").first()).toBeVisible(T10);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow).toBe(false);
});
