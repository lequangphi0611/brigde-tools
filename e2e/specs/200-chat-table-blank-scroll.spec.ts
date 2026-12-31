// @story: 200
import { test, expect, type WorklogAiStep } from "../support/harness";
import type { APIRequestContext, Page } from "@playwright/test";

/**
 * Khoảng trắng khi cuộn (200): tin có bảng worklog đã log không được kéo dài cả trang; chỉ khung chat cuộn.
 * Dữ liệu dựng như e2e 101: Jira giả, key AI giả, AI giả chỉ phân loại câu hỏi.
 */
const API = "/api/worklog-assistant";
const TODAY = "2026-12-11";
/** PAT và key giả, không bao giờ là thật. */
const PAT = "e2e-pat-mai-0123456789abcdefWXYZ";
const ME = { key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const DAYS = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"];
const ISSUES = [
  {
    key: "SM-1",
    summary: "Log work Sao Mai",
    worklogs: DAYS.map((d, i) => ({ id: String(30001 + i), author: { key: ME.key, name: ME.name }, started: `${d}T09:00:00.000+0700`, timeSpentSeconds: 25_200 })),
  },
];
const ANSWER: WorklogAiStep = {
  output: { kind: "question", message: "", operations: [], question: { type: "worklogs", from: DAYS[0]!, to: TODAY, ticket: null, project: null } },
};
/** Đủ để khung chat đầy ở mọi cỡ màn, rồi hỏi thêm. */
const FILL = 3;
const MORE = 3;

async function put(api: APIRequestContext, url: string, data: unknown) {
  const res = await api.put(url, { data });
  expect(res.status(), `PUT ${url}`).toBe(200);
}
const messages = (page: Page) => page.getByTestId("worklog-chat-message");
async function ask(page: Page, text: string, count: number) {
  await page.getByTestId("worklog-chat-input").fill(text);
  await page.getByTestId("worklog-chat-send").click();
  await expect(messages(page)).toHaveCount(count, { timeout: 10_000 });
  await expect(page.getByTestId("worklog-chat-logged-table")).toHaveCount(count / 2);
}
const pageHeight = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight);

for (const width of [1280, 1000, 390]) {
  test(`AC-1, AC-2 rộng ${width}: chỉ khung chat cuộn, trang không dài thêm`, async ({ harness, page, context, baseURL }) => {
    await page.setViewportSize({ width, height: 800 });
    await harness.setClock("2026-12-11T03:00:00Z");
    await put(page.request, `${API}/admin/jira`, { baseUrl: "https://jira.e2e.test" });
    await put(page.request, "/api/admin/ai-settings/base-url", { baseUrl: "https://litellm.corp-test.local" });
    await harness.setJiraMyself({ token: PAT, user: ME });
    await harness.createAccount({ username: "mai", password: "mat-khau-thanh-vien-1", role: "member" });
    await harness.setAccess("mai", [{ tool: "worklog-assistant" }]);
    const session = await harness.createSession("mai");
    await context.clearCookies();
    await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL! }]);
    await put(page.request, "/api/account/ai-key", { token: "sk-mai-0123456789abcdefMAIK", model: "claude-mai-test" });
    await put(page.request, `${API}/connection`, { token: PAT });
    await harness.setJiraWorklogs({ token: PAT, issues: ISSUES });
    await harness.setWorklogAi(Array.from({ length: FILL + MORE }, () => ANSWER));

    await page.goto(`/worklog-assistant/chat?date=${TODAY}`);
    await expect(page.getByTestId("worklog-chat")).toHaveAttribute("data-state", "ready", { timeout: 10_000 });
    await expect(page.getByTestId("worklog-board-logged-empty")).toBeVisible({ timeout: 10_000 });

    for (let i = 1; i <= FILL; i++) await ask(page, `Câu ${i}: tuần này log gì`, i * 2);
    const before = await pageHeight(page);
    for (let i = FILL + 1; i <= FILL + MORE; i++) await ask(page, `Câu ${i}: tuần này log gì`, i * 2);

    expect(await pageHeight(page), "chiều cao trang sau khi hỏi thêm").toBe(before);

    // AC-2: tin mới nhất trong tầm nhìn của khung chat; cuộn lên thấy câu đầu.
    await expect(page.getByTestId("worklog-chat-logged-total").last()).toBeInViewport();
    await expect(messages(page).first()).not.toBeInViewport();
    await messages(page).first().scrollIntoViewIfNeeded();
    await expect(messages(page).first()).toBeInViewport();
  });
}
