// @story: 097
import { test, expect, type Harness, type JiraIssueSeed, type JiraWriteRecord } from "../support/harness";
import type { APIRequestContext, APIResponse, BrowserContext, Page, Response } from "@playwright/test";

/**
 * Cảnh báo log trùng (097): hộp xác nhận 096 (`worklog-log-dialog`) đánh dấu dòng nháp trông như đã có worklog trên Jira
 * (cùng ticket, cùng ngày VN, giờ lệch ≤ 15 phút, hoặc cùng description chuẩn hoá với worklog do chính tool đã log).
 * Nhãn `worklog-log-warning[data-code=possible_duplicate]`, chi tiết `worklog-log-duplicate` (`data-worklog-id`, `data-source`,
 * `data-match`), câu đếm `worklog-log-duplicate-summary` (`data-count`) và câu `worklog-log-duplicate-unavailable` nằm trong
 * `worklog-log-summary`. Cảnh báo không chặn: nút "Log N dòng lên Jira" và `POST /log-batch` không đổi.
 *
 * Harness sẵn có (090/096), không thêm gì: `setJiraWorklogs` **thay** toàn bộ dữ liệu worklog của token (kể cả worklog tool vừa
 * ghi); dạng lỗi `{ token, status }` làm ticket "không tồn tại" với `readIssue` trừ khi đặt thêm `setJiraIssues`. Worklog do
 * `addWorklog` tạo (id `700001`… sau `/reset`) tự xuất hiện trong `listWorklogs` của token.
 *
 * Trình duyệt ở America/Los_Angeles (như 090–096): ngày và giờ theo giờ VN của server. Mọi locator trong hộp đi qua testid
 * (strict mode), so chữ trên phần tử đã khoanh.
 */
const BROWSER_TZ = "America/Los_Angeles";
test.use({ timezoneId: BROWSER_TZ });

const T10 = { timeout: 10_000 };
const TOOL = "worklog-assistant";
const HOME_URL = "/worklog-assistant";
const CHAT_URL = "/worklog-assistant/chat";
const API = "/api/worklog-assistant";
const DRAFTS_API = `${API}/drafts`;
const RULES_API = `${API}/rules`;
const CONNECTION_API = `${API}/connection`;
const PREVIEW_API = `${API}/log-batch/preview`;
const LOG_API = `${API}/log-batch`;
const chatUrl = (date: string) => `${CHAT_URL}?date=${date}`;

// ---- Dữ liệu giả (như 096) ----

const JIRA_URL = "https://jira.e2e.test";
const JIRA_HOST = "jira.e2e.test";
const browse = (key: string) => `${JIRA_URL}/browse/${key}`;
/** Đồng hồ server: 10:00 thứ Sáu 11/12/2026 giờ VN. */
const NOW = "2026-12-11T03:00:00Z";
const TODAY = "2026-12-11";

const AI_BASE_URL = "https://litellm.corp-test.local";
/** Key AI giả (không bao giờ là key thật). */
const MAI_AI = { token: "sk-mai-0123456789abcdefMAIK", model: "claude-mai-test" };
/** PAT giả, không bao giờ là PAT thật. */
const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const J_MAI = { key: "mai.k", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
/** Người Jira khác. */
const J_KHAC = { key: "khac.k", name: "khac.jira-zq" };
const MAI_AUTHOR = { key: J_MAI.key, name: J_MAI.name };
const KHAC_AUTHOR = { key: J_KHAC.key, name: J_KHAC.name };
/** Preview không được chứa: địa chỉ Jira, định danh Jira của bất kỳ ai, PAT. */
const PREVIEW_FORBIDDEN = [JIRA_HOST, J_MAI.key, J_MAI.name, J_MAI.displayName, J_KHAC.key, J_KHAC.name, T_MAI, "0123456789abcdef"];

const MAI = "mai";
const PASSWORD = "mat-khau-thanh-vien-1";
const WORKLOG_ONLY = [{ tool: TOOL }];

const started = (date: string, hhmm: string) => `${date}T${hhmm}:00.000+0700`;
/** Jira của mai như 096: SM-1 "Sao Mai dev", SM-2 "Sao Mai họp" (chưa có worklog), SM-7 một worklog 2h của mai ngày 11/12. */
const MAI_JIRA: JiraIssueSeed[] = [
  { key: "SM-1", summary: "Sao Mai dev", worklogs: [] },
  { key: "SM-2", summary: "Sao Mai họp", worklogs: [] },
  { key: "SM-7", summary: "Log work Sao Mai", worklogs: [{ id: "20001", author: MAI_AUTHOR, started: started(TODAY, "09:00"), timeSpentSeconds: 7200 }] },
];

/** Bộ rule của mai (phiên bản 1): "Sao Mai" kiểu B, ticket mặc định SM-1, "họp" → SM-2, mẫu `sao-mai/{tên}#{số}`. */
const SAO_MAI_RULES = [
  {
    project: "Sao Mai",
    kind: "B",
    defaultLogTicket: "SM-1",
    workTypeTickets: [{ workType: "họp", ticket: "SM-2" }],
    signals: { jiraPrefixes: ["SM"], repos: ["sao-mai/web"], keywords: ["sao mai"] },
  },
];

interface DraftLine {
  logTicket: string | null;
  durationMinutes: number | null;
  description: string;
}
const line = (logTicket: string | null, durationMinutes: number | null, description: string): DraftLine => ({ logTicket, durationMinutes, description });

// ---- Copy chính xác (UI-4 của spec, GATE 2; copy 096) ----

const BOARD_LOG = "Log ngày này lên Jira";
const SUMMARY = (n: number, dur: string) => `Sẽ log ${n} dòng · ${dur}`;
const SUMMARY_NONE_BLOCKED = "Không có dòng bị chặn.";
const CONFIRM = (n: number) => `Log ${n} dòng lên Jira`;
const STATUS = { logged: "Đã log", uncertain: "Không rõ đã ghi chưa" } as const;
const WARN_LABEL = { outside_rules: "Ngoài bộ rule", possible_duplicate: "Có thể trùng worklog đã có" } as const;
const DUP_DETAIL = (hhmm: string, dur: string, source: "tool" | "jira", sameDescription = false) =>
  `Đã có trên Jira: ${hhmm} · ${dur} · ${source === "tool" ? "tool đã log" : "log ngoài tool"}${sameDescription ? " · cùng description" : ""}`;
const DUP_SUMMARY = (k: number) => `${k} dòng có thể trùng worklog đã có trên Jira: xem lại trước khi log.`;
const DUP_UNAVAILABLE = 'Không kiểm được log trùng và chồng giờ lúc này: xem khối "Đã log trên Jira" của từng ngày trước khi log.';
const CONNECT_LINK = "Mở trang Kết nối Jira";

// ---- Dựng trạng thái "Given" (như 096) ----

async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}

interface Body {
  status: number;
  text: string;
  json: unknown;
}
async function bodyOf(res: Pick<APIResponse, "status" | "text"> | Response): Promise<Body> {
  // 204 không có thân; không đọc thân 204 qua trang.
  const text = res.status() === 204 ? "" : await res.text();
  let json: unknown = undefined;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: res.status(), text, json };
}
async function send(api: APIRequestContext, method: string, url: string, data?: unknown): Promise<Body> {
  if (data === undefined) return bodyOf(await api.fetch(url, { method }));
  return bodyOf(await api.fetch(url, { method, headers: { "content-type": "application/json" }, data }));
}
function expectStatus(body: Body, status: number, label: string) {
  expect(body.status, `${label}: ${body.text}`).toBe(status);
}

/** Đặt nháp một ngày bằng API thật (095); trả phiên bản mới. */
async function seedDraft(api: APIRequestContext, date: string, baseVersion: number, lines: DraftLine[]): Promise<number> {
  const body = await send(api, "PUT", `${DRAFTS_API}/${date}`, {
    baseVersion,
    entries: lines.map((l) => ({ id: null, logTicket: l.logTicket, workRef: null, durationMinutes: l.durationMinutes, description: l.description })),
  });
  expectStatus(body, 200, `seed nháp ${date}`);
  return (body.json as { version: number }).version;
}

/**
 * Given chung: đồng hồ NOW; admin (phiên của `page`) đặt địa chỉ Jira và base URL AI; `myself` của T_MAI; member mai (chỉ
 * Worklog Assistant). Sau đó `page` mang phiên mai: key AI, kết nối Jira (MAI_JIRA), bộ rule phiên bản 1, nháp 11/12 phiên bản 1.
 */
async function readyMai(harness: Harness, page: Page, context: BrowserContext, baseURL: string, draft: DraftLine[]) {
  await harness.setClock(NOW);
  expectStatus(await send(page.request, "PUT", `${API}/admin/jira`, { baseUrl: JIRA_URL }), 200, "seed địa chỉ Jira");
  expectStatus(await send(page.request, "PUT", "/api/admin/ai-settings/base-url", { baseUrl: AI_BASE_URL }), 200, "seed base URL AI");
  await harness.setJiraMyself({ token: T_MAI, user: J_MAI });
  await harness.createAccount({ username: MAI, password: PASSWORD, role: "member" });
  await harness.setAccess(MAI, WORKLOG_ONLY);
  await actAs(harness, context, baseURL, MAI);
  expectStatus(await send(page.request, "PUT", "/api/account/ai-key", MAI_AI), 200, "seed key AI cá nhân");
  expectStatus(await send(page.request, "PUT", CONNECTION_API, { token: T_MAI }), 200, "seed kết nối Jira");
  await harness.setJiraWorklogs({ token: T_MAI, issues: MAI_JIRA });
  expectStatus(await send(page.request, "PUT", RULES_API, { baseVersion: null, rows: SAO_MAI_RULES }), 200, "seed bộ rule");
  expect(await seedDraft(page.request, TODAY, 0, draft), "nháp 11/12 phiên bản 1").toBe(1);
}

/** Thân lần ghi mong đợi (096). */
const write = (issueKey: string, startedAt: string, minutes: number, comment: string): JiraWriteRecord => ({
  issueKey,
  body: { comment, started: startedAt, timeSpentSeconds: minutes * 60 },
  query: "",
  asKey: J_MAI.key,
});

// ---- Preview (hợp đồng D-4) ----

interface DuplicateDto {
  worklogId: string;
  startTime: string;
  timeSpentSeconds: number;
  source: "tool" | "jira";
  match: Array<"duration" | "description">;
}
interface PreviewDto {
  duplicateCheck: "checked" | "unavailable";
  lines: Array<{ entryId: number; warnings: string[]; duplicates: DuplicateDto[] }>;
}
function previewLine(body: Body, entryId: number) {
  const found = (body.json as PreviewDto).lines.find((l) => l.entryId === entryId);
  expect(found, `preview có dòng ${entryId}`).toBeDefined();
  return found!;
}
function expectPreviewClean(body: Body, label: string) {
  for (const s of PREVIEW_FORBIDDEN) expect(body.text, `${label} chứa ${s}`).not.toContain(s);
}

// ---- Tương tác như người dùng ----

const pathOf = (url: string) => new URL(url).pathname;
const isApi = (method: string, path: string) => (r: Response) => r.request().method() === method && pathOf(r.url()) === path;
async function waitFor(page: Page, method: string, path: string, action: () => Promise<unknown>): Promise<{ body: Body; sent: unknown }> {
  const resP = page.waitForResponse(isApi(method, path), T10);
  await action();
  const res = await resP;
  const raw = res.request().postData();
  return { body: await bodyOf(res), sent: raw ? JSON.parse(raw) : undefined };
}

const chatMain = (page: Page) => page.getByTestId("worklog-chat");
const board = (page: Page) => page.getByTestId("worklog-board");
const boardLog = (page: Page) => page.getByTestId("worklog-board-log");
const entries = (page: Page) => page.getByTestId("worklog-board-entry");
const dialog = (page: Page) => page.getByTestId("worklog-log-dialog");
const summaryOf = (page: Page) => dialog(page).getByTestId("worklog-log-summary");
const confirmBtn = (page: Page) => dialog(page).getByTestId("worklog-log-confirm");
const lineRow = (page: Page, entryId: number) => dialog(page).locator(`[data-testid="worklog-log-line"][data-entry-id="${entryId}"]`);
const resultRow = (page: Page, entryId: number) => dialog(page).locator(`[data-testid="worklog-log-result"][data-entry-id="${entryId}"]`);
const dupSummary = (page: Page) => summaryOf(page).getByTestId("worklog-log-duplicate-summary");
const dupUnavailable = (page: Page) => dialog(page).getByTestId("worklog-log-duplicate-unavailable");

async function openChat(page: Page, date: string = TODAY) {
  await page.goto(chatUrl(date));
  await expect(chatMain(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(board(page)).toHaveAttribute("data-date", date, T10);
  await expect(page.getByTestId("worklog-board-draft")).toBeVisible(T10);
  await expect(page.getByTestId("worklog-board-loading")).toHaveCount(0, T10);
}
/** Bấm "Log ngày này lên Jira"; trả response preview mà hộp gọi. */
async function openLogFromBoard(page: Page): Promise<Body> {
  await expect(boardLog(page)).toHaveText(BOARD_LOG);
  await expect(boardLog(page)).toBeEnabled(T10);
  const { body } = await waitFor(page, "GET", PREVIEW_API, () => boardLog(page).click());
  await expect(dialog(page)).toBeVisible(T10);
  return body;
}
async function expectDialogState(page: Page, state: "checking" | "ready" | "logging" | "done" | "error") {
  await expect(dialog(page)).toHaveAttribute("data-state", state, T10);
}
async function clickConfirm(page: Page) {
  await expect(confirmBtn(page)).toBeEnabled(T10);
  return waitFor(page, "POST", LOG_API, () => confirmBtn(page).click());
}
async function closeDialog(page: Page) {
  await dialog(page).getByTestId("worklog-log-close").click();
  await expect(dialog(page)).toHaveCount(0, T10);
}

interface DupWant {
  worklogId: string;
  source: "tool" | "jira";
  match: string;
  text: string;
}
/** Dòng của hộp: không mã chặn, đúng các cảnh báo (theo thứ tự) và đúng các chi tiết worklog đã có (theo thứ tự). */
async function expectLine(page: Page, entryId: number, want: { warnings: Array<keyof typeof WARN_LABEL>; duplicates: DupWant[] }) {
  const row = lineRow(page, entryId);
  await expect(row, `dòng ${entryId}`).toHaveCount(1);
  await expect(row).toHaveAttribute("data-blocked", "false");
  await expect(row.getByTestId("worklog-log-block")).toHaveCount(0);
  const warnings = row.getByTestId("worklog-log-warning");
  await expect(warnings, `cảnh báo dòng ${entryId}`).toHaveCount(want.warnings.length);
  for (const [i, code] of want.warnings.entries()) {
    await expect(warnings.nth(i)).toHaveAttribute("data-code", code);
    await expect(warnings.nth(i)).toHaveText(WARN_LABEL[code]);
  }
  const dups = row.getByTestId("worklog-log-duplicate");
  await expect(dups, `chi tiết trùng dòng ${entryId}`).toHaveCount(want.duplicates.length);
  for (const [i, d] of want.duplicates.entries()) {
    await expect(dups.nth(i)).toHaveAttribute("data-worklog-id", d.worklogId);
    await expect(dups.nth(i)).toHaveAttribute("data-source", d.source);
    await expect(dups.nth(i)).toHaveAttribute("data-match", d.match);
    await expect(dups.nth(i)).toHaveText(d.text);
  }
}
async function expectSummary(page: Page, want: { loggable: number; text: string }) {
  const s = summaryOf(page);
  await expect(s).toHaveAttribute("data-loggable", String(want.loggable), T10);
  await expect(s).toHaveAttribute("data-blocked", "0");
  await expect(s).toContainText(want.text);
  await expect(s).toContainText(SUMMARY_NONE_BLOCKED);
}
async function expectLogged(page: Page, entryId: number, ticket: string) {
  const row = resultRow(page, entryId);
  await expect(row, `kết quả dòng ${entryId}`).toHaveCount(1);
  await expect(row).toHaveAttribute("data-status", "logged");
  await expect(row.getByTestId("worklog-log-result-status")).toHaveText(STATUS.logged);
  await expect(row.getByTestId("worklog-log-result-link")).toHaveAttribute("href", browse(ticket));
}

// ---------------------------------------------------------------------------

test("AC-1 Trùng theo ticket + ngày + giờ gần bằng: cảnh báo, không chặn", async ({ page, context, baseURL, harness }) => {
  const AC1: DraftLine[] = [
    line("SM-1", 90, "Sửa form đăng nhập sao-mai/web#12"), // 1: lệch 0 phút với 30001
    line("SM-1", 60, "Review sao-mai/web#13"), // 2: lệch 30 phút
    line("SM-2", 60, "Họp daily"), // 3: worklog SM-2 ở ngày khác
    line("SM-1", 75, "Sửa CSS sao-mai/web#14"), // 4: lệch đúng 15 phút
  ];
  await readyMai(harness, page, context, baseURL!, AC1);
  await harness.setJiraWorklogs({
    token: T_MAI,
    issues: [
      {
        key: "SM-1",
        summary: "Sao Mai dev",
        worklogs: [
          { id: "30001", author: MAI_AUTHOR, started: started(TODAY, "09:00"), timeSpentSeconds: 5400 },
          { id: "30002", author: KHAC_AUTHOR, started: started(TODAY, "14:00"), timeSpentSeconds: 3600 },
        ],
      },
      { key: "SM-2", summary: "Sao Mai họp", worklogs: [{ id: "30003", author: MAI_AUTHOR, started: started("2026-12-10", "10:00"), timeSpentSeconds: 3600 }] },
    ],
  });

  await openChat(page, TODAY);
  const readsBefore = await harness.jiraWorklogReads();
  const preview = await openLogFromBoard(page);
  expectStatus(preview, 200, "GET /log-batch/preview");
  await expectDialogState(page, "ready");

  const dup30001: DupWant = { worklogId: "30001", source: "jira", match: "duration", text: DUP_DETAIL("09:00", "1h 30m", "jira") };
  await expect(dialog(page).getByTestId("worklog-log-line")).toHaveCount(4);
  await expectLine(page, 1, { warnings: ["possible_duplicate"], duplicates: [dup30001] });
  await expectLine(page, 2, { warnings: [], duplicates: [] });
  await expectLine(page, 3, { warnings: [], duplicates: [] });
  await expectLine(page, 4, { warnings: ["possible_duplicate"], duplicates: [dup30001] });

  await expectSummary(page, { loggable: 4, text: SUMMARY(4, "4h 45m") });
  await expect(dupSummary(page)).toHaveAttribute("data-count", "2");
  await expect(dupSummary(page)).toContainText(DUP_SUMMARY(2));
  await expect(dupUnavailable(page)).toHaveCount(0);
  await expect(confirmBtn(page)).toHaveText(CONFIRM(4));
  await expect(dialog(page).getByTestId("worklog-log-notice")).toHaveCount(0);

  // Preview: đúng một lần đọc worklog, kiểm được, không lộ địa chỉ Jira / tác giả / key Jira.
  expect(await harness.jiraWorklogReads()).toBe(readsBefore + 1);
  expect((preview.json as PreviewDto).duplicateCheck).toBe("checked");
  expectPreviewClean(preview, "GET /log-batch/preview");
  const want30001: DuplicateDto = { worklogId: "30001", startTime: "09:00", timeSpentSeconds: 5400, source: "jira", match: ["duration"] };
  expect(previewLine(preview, 1)).toMatchObject({ warnings: ["possible_duplicate"], duplicates: [want30001] });
  expect(previewLine(preview, 2)).toMatchObject({ warnings: [], duplicates: [] });
  expect(previewLine(preview, 3)).toMatchObject({ warnings: [], duplicates: [] });
  expect(previewLine(preview, 4)).toMatchObject({ warnings: ["possible_duplicate"], duplicates: [want30001] });
  expect(await harness.jiraWrites()).toEqual([]);

  // Cảnh báo không chặn: cả 4 dòng được ghi.
  const { body: res, sent } = await clickConfirm(page);
  expectStatus(res, 200, "POST /log-batch");
  expect(sent).toEqual({ days: [{ date: TODAY, version: 1 }], entryIds: [1, 2, 3, 4], starts: [{ entryId: 1, startTime: "10:30" }, { entryId: 2, startTime: "12:00" }, { entryId: 3, startTime: "13:00" }, { entryId: 4, startTime: "14:00" }] });
  await expectDialogState(page, "done");
  await expect(dialog(page).getByTestId("worklog-log-result")).toHaveCount(4);
  await expectLogged(page, 1, "SM-1");
  await expectLogged(page, 2, "SM-1");
  await expectLogged(page, 3, "SM-2");
  await expectLogged(page, 4, "SM-1");
  expect(await harness.jiraWrites()).toEqual([
    write("SM-1", started(TODAY, "10:30"), 90, AC1[0]!.description),
    write("SM-1", started(TODAY, "12:00"), 60, AC1[1]!.description),
    write("SM-2", started(TODAY, "13:00"), 60, AC1[2]!.description),
    write("SM-1", started(TODAY, "14:00"), 75, AC1[3]!.description),
  ]);
  expect(await harness.jiraWorklogWrites()).toBe(4);
});

test("AC-2 Trùng description với worklog do tool đã log, dù giờ khác", async ({ page, context, baseURL, harness }) => {
  const SENT_COMMENT = "Sửa form sao-mai/web#12";
  await readyMai(harness, page, context, baseURL!, [line("SM-1", 90, SENT_COMMENT)]);

  // mai log dòng này qua hộp: worklog 700001, SM-1 11/12 11:00 1h 30m.
  await openChat(page, TODAY);
  const first = await openLogFromBoard(page);
  expectStatus(first, 200, "GET /log-batch/preview (lần 1)");
  await expectDialogState(page, "ready");
  await expectLine(page, 1, { warnings: [], duplicates: [] });
  const { body: res } = await clickConfirm(page);
  expectStatus(res, 200, "POST /log-batch");
  await expectDialogState(page, "done");
  await expect(resultRow(page, 1).getByTestId("worklog-log-result-id")).toHaveText("Worklog #700001");
  expect(await harness.jiraWrites()).toEqual([write("SM-1", started(TODAY, "11:00"), 90, SENT_COMMENT)]);
  await closeDialog(page);

  // Nháp 11/12 mới (phiên bản 2 → 3): entryId 2, 3.
  expect(
    await seedDraft(page.request, TODAY, 2, [line("SM-1", 30, "  sửa FORM   Sao-Mai/web#12 "), line("SM-1", 30, "Viết test sao-mai/web#15")]),
    "nháp 11/12 phiên bản 3",
  ).toBe(3);
  await openChat(page, TODAY);
  await expect(entries(page)).toHaveCount(2, T10);
  const preview = await openLogFromBoard(page);
  expectStatus(preview, 200, "GET /log-batch/preview (lần 2)");
  await expectDialogState(page, "ready");

  await expectLine(page, 2, {
    warnings: ["possible_duplicate"],
    duplicates: [{ worklogId: "700001", source: "tool", match: "description", text: DUP_DETAIL("11:00", "1h 30m", "tool", true) }],
  });
  await expectLine(page, 3, { warnings: [], duplicates: [] });
  await expect(dupSummary(page)).toHaveAttribute("data-count", "1");
  await expect(dupSummary(page)).toContainText(DUP_SUMMARY(1));
  await expect(confirmBtn(page)).toHaveText(CONFIRM(2));

  expect((preview.json as PreviewDto).duplicateCheck).toBe("checked");
  expect(previewLine(preview, 2)).toMatchObject({
    warnings: ["possible_duplicate"],
    duplicates: [{ worklogId: "700001", startTime: "11:00", timeSpentSeconds: 5400, source: "tool", match: ["description"] }],
  });
  expect(previewLine(preview, 3)).toMatchObject({ warnings: [], duplicates: [] });
  // Comment đã gửi chỉ dùng để so, không ra HTTP.
  expect(preview.text, "preview chứa comment đã gửi").not.toContain(SENT_COMMENT);
  expectPreviewClean(preview, "GET /log-batch/preview (lần 2)");
  expect(await harness.jiraWorklogWrites()).toBe(1);
});

test("AC-3 Không đọc được worklog đã có: không chặn, nói rõ; 401 thì cần nhập lại", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!, [line("SM-1", 90, "Sửa form sao-mai/web#12")]);
  // SM-1 vẫn "tồn tại" với readIssue khi listWorklogs của mai lỗi.
  await harness.setJiraIssues({ token: T_MAI, issues: [{ key: "SM-1", summary: "Sao Mai dev" }] });

  // Bảng ngày tải với dữ liệu bình thường; listWorklogs trả 500 từ lúc mở hộp.
  await openChat(page, TODAY);
  await harness.setJiraWorklogs({ token: T_MAI, status: 500 });
  const preview = await openLogFromBoard(page);
  expectStatus(preview, 200, "GET /log-batch/preview (listWorklogs 500)");
  await expectDialogState(page, "ready");
  await expect(dialog(page).getByTestId("worklog-log-notice")).toHaveCount(0);
  await expect(dupUnavailable(page)).toContainText(DUP_UNAVAILABLE);
  await expect(dupSummary(page)).toHaveCount(0);
  await expect(dialog(page).locator('[data-testid="worklog-log-warning"][data-code="possible_duplicate"]')).toHaveCount(0);
  await expect(dialog(page).getByTestId("worklog-log-duplicate")).toHaveCount(0);
  await expectLine(page, 1, { warnings: [], duplicates: [] });
  await expectSummary(page, { loggable: 1, text: SUMMARY(1, "1h 30m") });
  await expect(confirmBtn(page)).toHaveText(CONFIRM(1));
  await expect(confirmBtn(page)).toBeEnabled();
  expect(preview.json).toMatchObject({ duplicateCheck: "unavailable" });
  expect(previewLine(preview, 1)).toMatchObject({ warnings: [], duplicates: [] });

  const { body: res } = await clickConfirm(page);
  expectStatus(res, 200, "POST /log-batch");
  await expectDialogState(page, "done");
  await expectLogged(page, 1, "SM-1");
  expect(await harness.jiraWorklogWrites()).toBe(1);
  await closeDialog(page);

  // 401: nháp mới (phiên bản 2 → 3, entryId 2); bảng tải với dữ liệu bình thường, listWorklogs trả 401 từ lúc mở hộp.
  await harness.setJiraWorklogs({ token: T_MAI, issues: MAI_JIRA });
  expect(await seedDraft(page.request, TODAY, 2, [line("SM-1", 30, "Viết test sao-mai/web#15")]), "nháp 11/12 phiên bản 3").toBe(3);
  await openChat(page, TODAY);
  await expect(entries(page)).toHaveCount(1, T10);
  await harness.setJiraWorklogs({ token: T_MAI, status: 401 });
  const rejected = await openLogFromBoard(page);
  expectStatus(rejected, 409, "GET /log-batch/preview (listWorklogs 401)");
  expect(rejected.json).toMatchObject({ error: "needs_reentry" });
  await expectDialogState(page, "error");
  const notice = dialog(page).getByTestId("worklog-log-notice");
  await expect(notice).toBeVisible(T10);
  await expect(notice).toHaveAttribute("data-error", "needs_reentry");
  const link = dialog(page).getByTestId("worklog-log-connect-link");
  await expect(link).toHaveText(CONNECT_LINK);
  await expect(link).toHaveAttribute("href", HOME_URL);
  await expect(confirmBtn(page)).toHaveCount(0);
  const conn = await send(page.request, "GET", CONNECTION_API);
  expectStatus(conn, 200, "GET /connection");
  expect(conn.json).toMatchObject({ state: "needs_reentry", reason: "jira_rejected" });
  expect(await harness.jiraWorklogWrites()).toBe(1);
});

test("AC-4 Sau lô \"không rõ đã ghi chưa\", mở lại hộp thấy cảnh báo trùng", async ({ page, context, baseURL, harness }) => {
  const AC4: DraftLine[] = [line("SM-1", 60, "a sao-mai/web#1"), line("SM-1", 30, "b sao-mai/web#2")];
  await readyMai(harness, page, context, baseURL!, AC4);
  await harness.setJiraWrites({ token: T_MAI, steps: [{ ok: true }, { unreachable: "timeout" }] });

  await openChat(page, TODAY);
  const first = await openLogFromBoard(page);
  expectStatus(first, 200, "GET /log-batch/preview (lần 1)");
  await expectDialogState(page, "ready");
  await expectLine(page, 1, { warnings: [], duplicates: [] });
  await expectLine(page, 2, { warnings: [], duplicates: [] });
  await expect(dupSummary(page)).toHaveCount(0);

  const { body: res } = await clickConfirm(page);
  expectStatus(res, 200, "POST /log-batch");
  await expectDialogState(page, "done");
  await expectLogged(page, 1, "SM-1");
  const r2 = resultRow(page, 2);
  await expect(r2).toHaveAttribute("data-status", "uncertain");
  await expect(r2.getByTestId("worklog-log-result-status")).toHaveText(STATUS.uncertain);
  expect(res.json).toMatchObject({ stopped: "uncertain", results: [{ entryId: 1, status: "logged" }, { entryId: 2, status: "uncertain" }] });
  expect((await harness.jiraWrites()).map((w) => w.issueKey)).toEqual(["SM-1", "SM-1"]);

  // Jira thật ra đã ghi dòng 2: worklog 40002 của mai, SM-1 11/12 10:00 30m (cùng 700001 của dòng 1).
  await harness.setJiraWorklogs({
    token: T_MAI,
    issues: [
      {
        key: "SM-1",
        summary: "Sao Mai dev",
        worklogs: [
          { id: "700001", author: MAI_AUTHOR, started: started(TODAY, "09:00"), timeSpentSeconds: 3600 },
          { id: "40002", author: MAI_AUTHOR, started: started(TODAY, "10:00"), timeSpentSeconds: 1800 },
        ],
      },
      MAI_JIRA[1]!,
      MAI_JIRA[2]!,
    ],
  });
  await closeDialog(page);
  await expect(entries(page)).toHaveCount(1, T10);

  const preview = await openLogFromBoard(page);
  expectStatus(preview, 200, "GET /log-batch/preview (mở lại)");
  await expectDialogState(page, "ready");
  await expect(dialog(page).getByTestId("worklog-log-line")).toHaveCount(1);
  await expectLine(page, 2, {
    warnings: ["possible_duplicate"],
    duplicates: [{ worklogId: "40002", source: "jira", match: "duration", text: DUP_DETAIL("10:00", "30m", "jira") }],
  });
  await expect(dupSummary(page)).toHaveAttribute("data-count", "1");
  await expect(dupSummary(page)).toContainText(DUP_SUMMARY(1));
  await expect(confirmBtn(page)).toHaveText(CONFIRM(1));
  await expect(confirmBtn(page)).toBeEnabled();
  expect(previewLine(preview, 2)).toMatchObject({
    warnings: ["possible_duplicate"],
    duplicates: [{ worklogId: "40002", startTime: "10:00", timeSpentSeconds: 1800, source: "jira", match: ["duration"] }],
  });
  expect(await harness.jiraWorklogWrites()).toBe(2);
});
