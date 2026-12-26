// @story: 130
import { test, expect, type Harness, type JiraIssueSeed } from "../support/harness";
import type { APIRequestContext, BrowserContext, Page, Request, Response } from "@playwright/test";

/**
 * 130: khối "Nháp chưa log" trên trang "Worklog theo ngày". Trình duyệt ở America/Los_Angeles như 090: trang nào lấy ngày theo múi giờ
 * trình duyệt thay vì của server sẽ đọc nháp của 10/12 thay vì 11/12.
 */
test.use({ timezoneId: "America/Los_Angeles" });

const T10 = { timeout: 10_000 };
const TOOL = "worklog-assistant";
const DAY_URL = "/worklog-assistant/day";
const CHAT_URL = "/worklog-assistant/chat";
const API = "/api/worklog-assistant";
const DRAFTS_API = `${API}/drafts`;

const JIRA_URL = "https://jira.e2e.test";
/** 10:00 thứ Sáu 11/12/2026 giờ VN. */
const NOW = "2026-12-11T03:00:00Z";
const TODAY = "2026-12-11";
const YESTERDAY = "2026-12-10";

const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const J_MAI = { key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const MAI = "mai";
const AN = "an";
const PASSWORD = "mat-khau-thanh-vien-1";

/** Jira của mai ngày 11/12: một worklog 2h. */
const DATA_MAI: JiraIssueSeed[] = [
  {
    key: "ABC-1",
    summary: "Sửa lỗi đăng nhập",
    worklogs: [{ id: "10001", author: { key: J_MAI.key, name: J_MAI.name }, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 7200 }],
  },
];

// ---- Copy chính xác (mục UI của spec) ----
const TITLE = "Nháp chưa log";
const OPEN_LINK = "Sửa nháp";
const NOTE = "chưa lên Jira.";
const MISSING = (n: number) => `${n} dòng thiếu giờ.`;
const TOTAL = (d: string) => d;

// ---- Nháp (thân PUT /drafts/:date của 095) ----
interface DraftLine {
  logTicket: string | null;
  workRef: string | null;
  durationMinutes: number | null;
  description: string;
}
const line = (logTicket: string | null, workRef: string | null, durationMinutes: number | null, description: string): DraftLine => ({
  logTicket,
  workRef,
  durationMinutes,
  description,
});

// ---- Dựng "Given" ----

async function createMember(harness: Harness, username: string) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  await harness.setAccess(username, [{ tool: TOOL }]);
}
/** Thay phiên trong context bằng phiên của `username`. */
async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}
async function put(api: APIRequestContext, url: string, data: unknown) {
  const res = await api.fetch(url, { method: "PUT", headers: { "content-type": "application/json" }, data });
  expect(res.status(), `PUT ${url}: ${await res.text()}`).toBe(200);
}
/** Đặt nháp một ngày bằng API thật của 095 (ngày chưa có nháp: `baseVersion` 0). */
async function seedDraft(api: APIRequestContext, date: string, lines: DraftLine[]) {
  await put(api, `${DRAFTS_API}/${date}`, { baseVersion: 0, entries: lines.map((l) => ({ id: null, ...l })) });
}

/** Đồng hồ, địa chỉ Jira (phiên admin của `page`), `myself` của T_MAI, member mai + an (chỉ Worklog Assistant), worklog Jira của mai. */
async function standard(harness: Harness, page: Page) {
  await harness.setClock(NOW);
  await put(page.request, `${API}/admin/jira`, { baseUrl: JIRA_URL });
  await harness.setJiraMyself({ token: T_MAI, user: J_MAI });
  await createMember(harness, MAI);
  await createMember(harness, AN);
  await harness.setJiraWorklogs({ token: T_MAI, issues: DATA_MAI });
}
/** `page` sang phiên mai, kết nối Jira bằng T_MAI. */
async function asConnectedMai(harness: Harness, page: Page, context: BrowserContext, baseURL: string) {
  await actAs(harness, context, baseURL, MAI);
  await put(page.request, `${API}/connection`, { token: T_MAI });
}

// ---- Trang ----

const dayPage = (page: Page) => page.getByTestId("worklog-day");
const block = (page: Page) => page.getByTestId("worklog-day-drafts");
const rows = (page: Page) => page.getByTestId("worklog-day-draft-row");

const isDraftsGet = (date: string) => (r: Response) => {
  const u = new URL(r.url());
  return r.request().method() === "GET" && u.pathname === DRAFTS_API && u.searchParams.get("date") === date;
};
/** Chạy `action` và chờ trang đọc nháp của `date` xong; trả mã HTTP. */
async function draftsReadBy(page: Page, date: string, action: () => Promise<unknown>): Promise<number> {
  const resP = page.waitForResponse(isDraftsGet(date), T10);
  await action();
  return (await resP).status();
}
async function expectState(page: Page, state: string) {
  await expect(dayPage(page)).toHaveAttribute("data-state", state, T10);
}
interface RowWant {
  ticket: string;
  ref: string;
  description: string;
  duration: string;
}
async function expectRows(page: Page, want: RowWant[]) {
  await expect(rows(page)).toHaveCount(want.length, T10);
  for (const [i, w] of want.entries()) {
    const row = rows(page).nth(i);
    await expect(row.getByTestId("worklog-day-draft-ticket")).toHaveText(w.ticket);
    await expect(row.getByTestId("worklog-day-draft-ref")).toHaveText(w.ref);
    await expect(row.getByTestId("worklog-day-draft-description")).toHaveText(w.description);
    await expect(row.getByTestId("worklog-day-draft-duration")).toHaveText(w.duration);
  }
}
async function expectBlockHead(page: Page, date: string) {
  await expect(block(page)).toBeVisible(T10);
  await expect(block(page).getByRole("heading", { name: TITLE })).toBeVisible();
  const link = page.getByTestId("worklog-day-drafts-link");
  await expect(link).toHaveText(OPEN_LINK);
  await expect(link).toHaveAttribute("href", `${CHAT_URL}?date=${date}`);
}

// ---- Test ----

test("AC-1 Ngày có nháp: khối \"Nháp chưa log\" với tổng riêng", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!);
  await seedDraft(page.request, TODAY, [line("SM-1", "sao-mai/web#12", 90, "Sửa form đăng nhập"), line("SM-2", null, 60, "Họp daily")]);
  const readsBefore = await harness.jiraWorklogReads();

  expect(await draftsReadBy(page, TODAY, () => page.goto(DAY_URL))).toBe(200);
  await expectState(page, "ready");
  await expectBlockHead(page, TODAY);
  await expect(block(page)).toHaveAttribute("data-date", TODAY);
  await expectRows(page, [
    { ticket: "SM-1", ref: "sao-mai/web#12", description: "Sửa form đăng nhập", duration: "1h 30m" },
    { ticket: "SM-2", ref: "—", description: "Họp daily", duration: "1h" },
  ]);
  await expect(page.getByTestId("worklog-day-drafts-total")).toHaveText(TOTAL("2h 30m"));
  await expect(page.getByTestId("worklog-day-drafts-note")).toHaveText(NOTE);
  await expect(page.getByTestId("worklog-day-drafts-missing")).toHaveCount(0);
  // Tổng của Jira (090) không cộng nháp.
  await expect(page.getByTestId("worklog-day-total")).toHaveText("2h đã log");
  // Đọc nháp không gọi Jira: chỉ một lần đọc worklog khi mở trang.
  expect(await harness.jiraWorklogReads()).toBe(readsBefore + 1);

  await page.getByTestId("worklog-day-drafts-link").click();
  await expect(page).toHaveURL(new RegExp(`${CHAT_URL}\\?date=${TODAY}$`), T10);
});

test("AC-2 Ngày không có nháp thì không có khối; đổi ngày đọc nháp của ngày mới", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!);
  await seedDraft(page.request, YESTERDAY, [line("SM-3", null, 120, "Review PR")]);

  expect(await draftsReadBy(page, TODAY, () => page.goto(`${DAY_URL}?date=${TODAY}`))).toBe(200);
  await expectState(page, "ready");
  await expect(block(page)).toHaveCount(0);

  expect(await draftsReadBy(page, YESTERDAY, () => page.getByTestId("worklog-day-prev").click())).toBe(200);
  await expect(page).toHaveURL(new RegExp(`${DAY_URL}\\?date=${YESTERDAY}$`), T10);
  await expectBlockHead(page, YESTERDAY);
  await expectRows(page, [{ ticket: "SM-3", ref: "—", description: "Review PR", duration: "2h" }]);
  await expect(page.getByTestId("worklog-day-drafts-total")).toHaveText(TOTAL("2h"));
});

test("AC-3 Dòng thiếu giờ", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!);
  await seedDraft(page.request, TODAY, [line("SM-1", null, 60, "Sửa form"), line(null, null, null, "Họp với khách")]);

  await draftsReadBy(page, TODAY, () => page.goto(`${DAY_URL}?date=${TODAY}`));
  await expectBlockHead(page, TODAY);
  await expectRows(page, [
    { ticket: "SM-1", ref: "—", description: "Sửa form", duration: "1h" },
    { ticket: "—", ref: "—", description: "Họp với khách", duration: "Thiếu giờ" },
  ]);
  await expect(page.getByTestId("worklog-day-drafts-total")).toHaveText(TOTAL("1h"));
  await expect(page.getByTestId("worklog-day-drafts-missing")).toHaveText(MISSING(1));
});

test("AC-4 Jira lỗi hoặc chưa kết nối vẫn hiện nháp", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!);
  await seedDraft(page.request, TODAY, [line("SM-1", null, 90, "Sửa form đăng nhập")]);
  await harness.setJiraWorklogs({ token: T_MAI, status: 503 });

  await page.goto(DAY_URL);
  await expectState(page, "error");
  await expect(page.getByTestId("worklog-day-error")).toBeVisible();
  await expectBlockHead(page, TODAY);
  await expect(page.getByTestId("worklog-day-drafts-total")).toHaveText(TOTAL("1h 30m"));
  await expectRows(page, [{ ticket: "SM-1", ref: "—", description: "Sửa form đăng nhập", duration: "1h 30m" }]);

  // an chưa kết nối Jira.
  await actAs(harness, context, baseURL!, AN);
  await seedDraft(page.request, TODAY, [line("OPS-7", null, 30, "Trực hệ thống")]);
  await page.goto(DAY_URL);
  await expectState(page, "not_connected");
  await expect(page.getByTestId("worklog-day-notice")).toBeVisible();
  await expectBlockHead(page, TODAY);
  await expect(page.getByTestId("worklog-day-drafts-total")).toHaveText(TOTAL("30m"));
  await expectRows(page, [{ ticket: "OPS-7", ref: "—", description: "Trực hệ thống", duration: "30m" }]);
});

test("AC-5 Chỉ xem, chỉ nháp của chính mình", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await actAs(harness, context, baseURL!, AN);
  await seedDraft(page.request, TODAY, [line("AN-1", null, 45, "Việc của an")]);
  await asConnectedMai(harness, page, context, baseURL!);
  await seedDraft(page.request, TODAY, [line("SM-1", null, 60, "Việc của mai")]);

  const writes: string[] = [];
  page.on("request", (r: Request) => {
    if (r.method() !== "GET" && new URL(r.url()).pathname.startsWith(DRAFTS_API)) writes.push(`${r.method()} ${r.url()}`);
  });
  await draftsReadBy(page, TODAY, () => page.goto(`${DAY_URL}?date=${TODAY}`));
  await expectState(page, "ready");
  await expectBlockHead(page, TODAY);
  await expectRows(page, [{ ticket: "SM-1", ref: "—", description: "Việc của mai", duration: "1h" }]);
  await expect(block(page)).not.toContainText("Việc của an");
  // 192 AC-25: nút duy nhất là "Log lên Jira" (mở hộp xác nhận); không có ô nào để sửa nháp tại chỗ.
  await expect(block(page).locator("input, textarea, select")).toHaveCount(0);
  await expect(block(page).getByRole("button")).toHaveText(["Log lên Jira"]);
  await expect(block(page).locator("a")).toHaveCount(1);
  expect(writes, "mở trang không ghi nháp").toEqual([]);
});

test("AC-6 Ngày không hợp lệ thì không có khối", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!);
  await seedDraft(page.request, TODAY, [line("SM-1", null, 60, "Sửa form")]);

  const status = await draftsReadBy(page, "2026-12-12", () => page.goto(`${DAY_URL}?date=2026-12-12`));
  expect(status).toBe(400);
  await expectState(page, "invalid_date");
  await expect(page.getByTestId("worklog-day-invalid")).toBeVisible();
  await expect(block(page)).toHaveCount(0);
});
