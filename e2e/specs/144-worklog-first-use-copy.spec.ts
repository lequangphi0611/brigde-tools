// @story: 144
import { test, expect, type Harness } from "../support/harness";
import type { APIRequestContext, BrowserContext, Page } from "@playwright/test";

/**
 * Lần đầu log work (144, bugfix): nút "Log ngày này lên Jira" nói lý do khi nháp chưa lưu dòng nào; câu "Chưa có bộ rule" ở khung chat
 * khớp nhãn trong hộp log; tên tab. Người dùng mai đã có token Jira và key AI, chưa có bộ rule, chưa có nháp.
 */
const T10 = { timeout: 10_000 };
const API = "/api/worklog-assistant";
/** Đồng hồ server: 10:00 thứ Sáu 11/12/2026 giờ VN. */
const NOW = "2026-12-11T03:00:00Z";
const TODAY = "2026-12-11";
const MAI = "mai";
/** Token và key giả. */
const T_MAI = "pat-mai-0123456789abcdefQWER";
const MAI_AI = { token: "sk-mai-0123456789abcdefMAIK", model: "claude-mai-test" };

const HINT_DIRTY = "Lưu hoặc huỷ thay đổi nháp trước khi log.";
const NO_RULES_BODY =
  "AI vẫn soạn được nháp nhưng chưa biết dự án nào log vào ticket nào, nên khi log, dòng nào cũng có nhãn Ngoài bộ rule. Bạn vẫn log được.";
const APP_TITLE = "Bridge Tools";

const boardLog = (page: Page) => page.getByTestId("worklog-board-log");
const logHint = (page: Page) => page.getByTestId("worklog-board-log-hint");
const entry = (page: Page) => page.getByTestId("worklog-board-entry");

async function put(api: APIRequestContext, url: string, data: unknown) {
  const res = await api.put(url, { data });
  expect(res.ok(), `PUT ${url}: ${res.status()}`).toBe(true);
}

async function asNewMai(harness: Harness, page: Page, context: BrowserContext, baseURL: string) {
  await harness.setClock(NOW);
  await put(page.request, `${API}/admin/jira`, { baseUrl: "https://jira.e2e.test" });
  await put(page.request, "/api/admin/ai-settings/base-url", { baseUrl: "https://litellm.corp-test.local" });
  await harness.setJiraMyself({ token: T_MAI, user: { key: "JIRAUSER1", name: "mai", displayName: "Mai" } });
  await harness.setJiraWorklogs({ token: T_MAI, issues: [{ key: "AB-1", summary: "Việc A", worklogs: [] }] });
  await harness.createAccount({ username: MAI, password: "mat-khau-thanh-vien-1", role: "member" });
  await harness.setAccess(MAI, [{ tool: "worklog-assistant" }]);
  const session = await harness.createSession(MAI);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
  await put(page.request, "/api/account/ai-key", MAI_AI);
  await put(page.request, `${API}/connection`, { token: T_MAI });
}

async function openChat(page: Page) {
  await page.goto(`/worklog-assistant/chat?date=${TODAY}`);
  await expect(page.getByTestId("worklog-chat")).toHaveAttribute("data-state", "ready", T10);
  await expect(page.getByTestId("worklog-board-draft")).toBeVisible(T10);
  await expect(page.getByTestId("worklog-board-loading")).toHaveCount(0, T10);
}

async function addLine(page: Page) {
  await page.getByTestId("worklog-board-add").click();
  await entry(page).getByTestId("worklog-board-entry-ticket").fill("AB-1");
  await entry(page).getByTestId("worklog-board-entry-duration").fill("1h");
  await entry(page).getByTestId("worklog-board-entry-description").fill("Việc A");
}

test("AC-1 Nháp chưa lưu dòng nào: nút log nói lý do, lưu xong thì bấm được", async ({ page, context, baseURL, harness }) => {
  await asNewMai(harness, page, context, baseURL!);
  await openChat(page);
  await addLine(page);

  await expect(boardLog(page)).toBeDisabled();
  await expect(logHint(page)).toHaveText(HINT_DIRTY);
  await expect(logHint(page)).toHaveAttribute("data-reason", "draft_dirty");
  await expect(boardLog(page)).toHaveAccessibleDescription(HINT_DIRTY);

  await page.getByTestId("worklog-board-save").click();
  await expect(boardLog(page)).toBeEnabled(T10);
  await expect(logHint(page)).toHaveCount(0);
});

test("AC-2 Nháp trống hẳn: nút vô hiệu, không câu nhắc", async ({ page, context, baseURL, harness }) => {
  await asNewMai(harness, page, context, baseURL!);
  await openChat(page);
  await expect(page.getByTestId("worklog-board-draft-empty")).toBeVisible();
  await expect(boardLog(page)).toBeDisabled();
  await expect(logHint(page)).toHaveCount(0);
});

test("AC-3 Chưa có bộ rule: câu ở khung chat khớp nhãn trong hộp log, vẫn log được", async ({ page, context, baseURL, harness }) => {
  await asNewMai(harness, page, context, baseURL!);
  await openChat(page);
  await expect(page.getByTestId("worklog-chat-no-rules")).toContainText(NO_RULES_BODY);

  // Ticket do chính người dùng gõ vẫn có nhãn, và nút xác nhận vẫn bấm được.
  await addLine(page);
  await page.getByTestId("worklog-board-save").click();
  await expect(boardLog(page)).toBeEnabled(T10);
  await boardLog(page).click();
  const dialog = page.getByTestId("worklog-log-dialog");
  await expect(dialog).toHaveAttribute("data-state", "ready", T10);
  await expect(dialog.getByTestId("worklog-log-line")).toHaveCount(1);
  await expect(dialog.getByTestId("worklog-log-line")).toContainText("Ngoài bộ rule");
  await expect(dialog.getByTestId("worklog-log-confirm")).toBeEnabled();
});

test("AC-4 Tên tab là tên app, không phải tên một tool", async ({ page, context, baseURL, harness }) => {
  await context.clearCookies();
  await page.goto("/login");
  await expect(page).toHaveTitle(APP_TITLE);
  // Trang trong tool khác translator; "(N) " là số ngày thiếu (092).
  await harness.setClock(NOW);
  await harness.createAccount({ username: MAI, password: "mat-khau-thanh-vien-1", role: "member" });
  await harness.setAccess(MAI, [{ tool: "worklog-assistant" }]);
  const session = await harness.createSession(MAI);
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL! }]);
  await page.goto("/worklog-assistant");
  await expect(page.getByTestId("nav-worklog-day")).toBeVisible(T10);
  await expect(page).toHaveTitle(/^(\(\d+\) )?Bridge Tools$/);
});
