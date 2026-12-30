// @story: 204
import { test, expect, type Harness } from "../support/harness";
import type { APIRequestContext, BrowserContext, Page } from "@playwright/test";

/**
 * AC-13 (204): hộp log lên Jira (096) khi trình duyệt mất mạng thì báo lỗi ngay và không tự gửi lại khi có mạng.
 *
 * Trình duyệt ở America/Los_Angeles (như 090–097): lúc 2026-12-29T03:00:00Z trình duyệt còn ở ngày 28/12.
 */
test.use({ timezoneId: "America/Los_Angeles" });

const T10 = { timeout: 10_000 };
const TOOL = "worklog-assistant";
const DAY_PATH = "/worklog-assistant/day";
const API = "/api/worklog-assistant";
const LOG_API = `${API}/log-batch`;

// ---- Dữ liệu giả ----

const JIRA_URL = "https://jira.e2e.test";
/** Đồng hồ server: 10:00 thứ Ba 29/12/2026 giờ VN. */
const NOW = "2026-12-29T03:00:00Z";
const TODAY = "2026-12-29";

const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const J_MAI = { key: "mai.k", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const MAI = "mai";
const PASSWORD = "mat-khau-thanh-vien-1";

// ---- Given ----

async function api(request: APIRequestContext, method: string, url: string, data?: unknown): Promise<unknown> {
  const res = await request.fetch(url, data === undefined ? { method } : { method, headers: { "content-type": "application/json" }, data });
  const text = await res.text();
  expect(res.status(), `${method} ${url}: ${text}`).toBeLessThan(300);
  return text === "" ? undefined : JSON.parse(text);
}

/** 10:00 thứ Ba 29/12, địa chỉ Jira đã đặt, mai đã kết nối Jira, có ticket SM-1. `page` mang phiên mai. */
async function readyMai(harness: Harness, page: Page, context: BrowserContext, baseURL: string) {
  await harness.setClock(NOW);
  await api(page.request, "PUT", `${API}/admin/jira`, { baseUrl: JIRA_URL });
  await harness.setJiraMyself({ token: T_MAI, user: J_MAI });
  await harness.createAccount({ username: MAI, password: PASSWORD, role: "member" });
  await harness.setAccess(MAI, [{ tool: TOOL }]);
  const session = await harness.createSession(MAI);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
  await harness.setJiraWorklogs({ token: T_MAI, issues: [{ key: "SM-1", summary: "ログイン機能の改善", worklogs: [] }] });
  await api(page.request, "PUT", `${API}/connection`, { token: T_MAI });
}

async function openDay(page: Page) {
  await page.goto(DAY_PATH);
  await expect(page.getByTestId("worklog-day")).toHaveAttribute("data-state", "empty", T10);
  await expect(page.getByTestId("worklog-day")).toHaveAttribute("data-date", TODAY);
}

// ---- AC-13 (hộp log lên Jira, 096) ----

test("AC-13 Mất mạng lúc bấm log", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await api(page.request, "PUT", `${API}/rules`, {
    baseVersion: null,
    rows: [{ project: "Sao Mai", kind: "B", defaultLogTicket: "SM-1", workTypeTickets: [], signals: { jiraPrefixes: ["SM"], repos: [], keywords: [] } }],
  });
  await api(page.request, "PUT", `${API}/drafts/${TODAY}`, {
    baseVersion: 0,
    entries: [{ id: null, logTicket: "SM-1", workRef: null, durationMinutes: 45, description: "ログイン画面のレビュー" }],
  });
  const logDialog = page.getByTestId("worklog-log-dialog");
  const confirm = logDialog.getByTestId("worklog-log-confirm");
  const openLog = async () => {
    await openDay(page);
    await page.getByTestId("worklog-day-drafts-log").click();
    await expect(logDialog).toHaveAttribute("data-state", "ready", T10);
    await expect(confirm).toBeEnabled();
  };
  await openLog();

  await context.setOffline(true);
  await confirm.click();
  // Báo lỗi ngay, không treo ở "đang log".
  await expect(logDialog).toHaveAttribute("data-state", "error", { timeout: 5_000 });
  await expect(logDialog.getByTestId("worklog-log-notice")).toContainText("Không nhận được kết quả từ app");

  // Có mạng lại: lệnh bị giữ (nếu có) được gửi ngay ở sự kiện `online`, nên 3 giây không thấy request nào là đủ.
  const resent = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === LOG_API, { timeout: 3_000 }).then(
    () => true,
    () => false,
  );
  await context.setOffline(false);
  expect(await resent, "có mạng lại thì không tự gửi").toBe(false);
  expect(await harness.jiraWrites()).toEqual([]);

  // mai bấm lại thì mới ghi.
  await openLog();
  await confirm.click();
  await expect(logDialog).toHaveAttribute("data-state", "done", T10);
  expect(await harness.jiraWrites()).toHaveLength(1);
});
