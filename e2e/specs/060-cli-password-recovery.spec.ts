// @story: 060
import { test, expect } from "../support/harness";
import type { Page } from "@playwright/test";

const T10 = { timeout: 10_000 };
const USER = "fake-user";
const OLD_PASSWORD = "fake-password-123";
const TEMP = "temp-pass-1234-abcd";
const NEW_PASSWORD = "brand-new-pass-77";

async function login(page: Page, username: string, password: string) {
  await page.getByTestId("login-username").fill(username);
  await page.getByTestId("login-password").fill(password);
  await page.getByTestId("login-submit").click();
}

async function fillChange(page: Page, current: string, next: string, confirm = next) {
  await page.getByTestId("password-change-current").fill(current);
  await page.getByTestId("password-change-new").fill(next);
  await page.getByTestId("password-change-confirm").fill(confirm);
  await page.getByTestId("password-change-submit").click();
}

/** Đặt lại mật khẩu fake-user, xoá cookie, đăng nhập bằng mật khẩu tạm từ /backlog → trang buộc đổi. */
async function arriveAtForcedChange(page: Page, context: import("@playwright/test").BrowserContext, harness: import("../support/harness").Harness) {
  await harness.resetPassword(USER, TEMP);
  await context.clearCookies();
  await page.goto("/backlog");
  await expect(page).toHaveURL(/\/login/, T10);
  await login(page, USER, TEMP);
  await expect(page).toHaveURL(/\/change-password\?redirect=%2Fbacklog$/, T10);
  await expect(page.getByTestId("password-change-page")).toBeVisible(T10);
}

test("AC-13 Đăng nhập bằng mật khẩu tạm → trang buộc đổi", async ({ page, context, harness }) => {
  await harness.resetPassword(USER, TEMP);
  await context.clearCookies();

  await page.goto("/backlog");
  await expect(page).toHaveURL(/\/login/, T10);
  await login(page, USER, TEMP);

  await expect(page).toHaveURL(/\/change-password\?redirect=%2Fbacklog$/, T10);
  await expect(page.getByTestId("password-change-page")).toBeVisible(T10);
  await expect(page.getByTestId("password-change-username")).toContainText(USER);
  await expect(page.getByTestId("app-sidebar")).toHaveCount(0);

  await page.goto("/");
  await expect(page).toHaveURL(/\/change-password\?redirect=%2F$/, T10);
  await expect(page.getByTestId("password-change-page")).toBeVisible(T10);
});

test("AC-14 Đổi mật khẩu xong dùng được app", async ({ page, context, harness }) => {
  await arriveAtForcedChange(page, context, harness);

  await fillChange(page, TEMP, NEW_PASSWORD);
  await expect(page).toHaveURL(/\/backlog$/, T10);
  await expect(page.getByRole("heading", { name: "Backlog", exact: true })).toBeVisible(T10);
  await expect(page.getByTestId("sidebar-user")).toContainText(USER, T10);

  await page.getByTestId("sidebar-logout").click();
  await expect(page).toHaveURL(/\/login/, T10);
  await login(page, USER, TEMP);
  await expect(page.getByTestId("login-error")).toBeVisible(T10);

  await login(page, USER, NEW_PASSWORD);
  await expect(page.getByTestId("sidebar-user")).toContainText(USER, T10);
  await expect(page).not.toHaveURL(/\/change-password/);
  await expect(page.getByTestId("password-change-page")).toHaveCount(0);
});

test("AC-15 Lỗi trên trang buộc đổi", async ({ page, context, harness }) => {
  await arriveAtForcedChange(page, context, harness);
  const error = page.getByTestId("password-change-error");

  // Mật khẩu hiện tại sai.
  await fillChange(page, "sai-mat-khau-hien-tai", NEW_PASSWORD);
  await expect(error).toBeVisible(T10);
  await expect(page).toHaveURL(/\/change-password/);

  // Mới trùng mật khẩu tạm.
  await fillChange(page, TEMP, TEMP);
  await expect(error).toBeVisible(T10);
  await expect(error).toContainText("khác");
  await expect(page).toHaveURL(/\/change-password/);

  // Mới quá ngắn.
  await fillChange(page, TEMP, "ngan");
  await expect(error).toBeVisible(T10);
  await expect(error).toContainText("10 ký tự");
  await expect(page).toHaveURL(/\/change-password/);

  // Nhắc lại không khớp: không gửi request.
  const puts: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "PUT" && new URL(req.url()).pathname === "/api/account/password") puts.push(req.url());
  });
  await fillChange(page, TEMP, NEW_PASSWORD, "brand-new-pass-78");
  await expect(error).toContainText("không khớp", T10);
  expect(puts).toHaveLength(0);
  await expect(page).toHaveURL(/\/change-password/);
});

test("AC-16 Đặt lại thu hồi phiên đang mở", async ({ page, harness }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible(T10);

  await harness.resetPassword(USER, TEMP);
  await page.reload();

  await expect(page).toHaveURL(/\/login\?redirect=%2F$/, T10);
});

test("AC-17 Mật khẩu cũ hết hiệu lực sau đặt lại", async ({ page, context, harness }) => {
  await harness.resetPassword(USER, TEMP);
  await context.clearCookies();

  await page.goto("/login");
  await login(page, USER, OLD_PASSWORD);

  await expect(page.getByTestId("login-error")).toBeVisible(T10);
  await expect(page).toHaveURL(/\/login/);
});

test("AC-18 Đăng xuất từ trang buộc đổi", async ({ page, context, harness }) => {
  await arriveAtForcedChange(page, context, harness);

  await page.getByTestId("password-change-logout").click();
  await expect(page).toHaveURL(/\/login/, T10);

  await page.goto("/");
  await expect(page).toHaveURL(/\/login/, T10);
  await expect(page.getByTestId("login-username")).toBeVisible(T10);
});

test("AC-19 API chặn khi buộc đổi", async ({ page, context, harness }) => {
  await arriveAtForcedChange(page, context, harness);

  const res = await page.request.get("/api/unread");
  expect(res.status()).toBe(403);
  expect(await res.json()).toEqual({ error: "password_change_required" });
});

test("AC-20 Dòng quên mật khẩu trỏ tới CLI", async ({ page, context }) => {
  await context.clearCookies();
  await page.goto("/login");

  await expect(page.getByTestId("login-forgot")).toContainText("user reset-password", T10);
});
