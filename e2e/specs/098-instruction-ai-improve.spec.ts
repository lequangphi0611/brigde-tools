// @story: 098
import { test, expect, type Harness, type WorklogAiStep } from "../support/harness";
import type { APIRequestContext, APIResponse, Browser, BrowserContext, Page, Request, Response } from "@playwright/test";

/**
 * Cải thiện instruction bằng AI, chỉ đề xuất (098): nút icon cạnh ô Instruction trên trang `/worklog-assistant/rules` (094), hộp
 * thoại kết quả (vấn đề, Hiện tại / Đề xuất, Dùng bản này / Bỏ), route mới `POST /api/worklog-assistant/rules/instruction-review`.
 *
 * Mọi trình duyệt của file này ở múi giờ America/Los_Angeles (như 093/094).
 *
 * Không có route harness mới: AI giả là hàng đợi chung của 095 (`harness.setWorklogAi(steps)`, `harness.worklogAiCalls()`); mỗi test
 * chỉ gây lần gọi xem lại instruction nên FIFO là đủ. Key AI như e2e 073/095 (admin đặt base URL, người dùng lưu key của mình);
 * bộ rule như e2e 094 (`PUT /rules` thật bằng phiên của chính người dùng). Không đụng Jira.
 *
 * Không có API xoá base URL: ca `base_url_not_set` (AC-4) dựng trước khi admin đặt base URL.
 * Mọi locator lặp lại đi qua testid (strict mode). Nút "Bỏ"/"Đóng" của hộp bấm theo testid `worklog-rules-review-discard`.
 */
const BROWSER_TZ = "America/Los_Angeles";
test.use({ timezoneId: BROWSER_TZ });

const T10 = { timeout: 10_000 };
const RULES_URL = "/worklog-assistant/rules";
const AI_KEY_URL = "/account/ai-key";
const API = "/api/worklog-assistant";
const RULES_API = `${API}/rules`;
const REVIEW_API = `${API}/rules/instruction-review`;
const SETS_API = `${API}/rule-sets`;
const ACTIVE_API = `${API}/active-rule-set`;
const setApi = (id: number | string) => `${SETS_API}/${id}`;

// ---- Dữ liệu giả (đầu mục Acceptance criteria của 098, dựa trên 093/094) ----

/** Đồng hồ server: 10:00 thứ Sáu 11/12/2026 giờ VN. */
const NOW = "2026-12-11T03:00:00Z";
const NOW_ISO = "2026-12-11T03:00:00.000Z";

const MAI = "mai";
const AN = "an";
const KHACH = "khach";
/** Admin mặc định của harness (029). */
const ADMIN = "fake-user";
const PASSWORD = "mat-khau-thanh-vien-1";
const WORKLOG_ONLY = [{ tool: "worklog-assistant" }];
const TRANSLATOR_ONLY = [{ tool: "translator", projects: ["org:fake/1"] }];

const AI_BASE_URL = "https://litellm.corp-test.local";
/** Key AI giả (không bao giờ là key thật), như e2e 095. */
const MAI_AI = { token: "sk-mai-0123456789abcdefMAIK", model: "claude-mai-test" };

interface WorkTypeTicket {
  workType: string;
  ticket: string;
}
interface ProjectMapping {
  project: string;
  kind: "A" | "B";
  defaultLogTicket: string | null;
  workTypeTickets: WorkTypeTicket[];
  signals: { jiraPrefixes: string[]; repos: string[]; keywords: string[] };
  referencePatterns: string[];
}
interface RuleSetDto {
  id: number;
  version: number;
  savedAt: string;
  rows: ProjectMapping[];
}

const GHES_PATTERN_ALIAS = "https://ghes.e2e.test/sao-mai/{ten}/issues/{so}";
const GHES_PATTERN = "https://ghes.e2e.test/sao-mai/{tên}/issues/{số}";
const ORG_PATTERN = "sao-mai/{tên}#{số}";

/** RULES_INPUT của spec 093 (chưa chuẩn hoá). */
const RULES_INPUT: ProjectMapping[] = [
  {
    project: "  Sao Mai  ",
    kind: "B",
    defaultLogTicket: "smlog-1",
    workTypeTickets: [{ workType: "họp", ticket: "smlog-2" }],
    signals: { jiraPrefixes: ["sm"], repos: ["sao-mai/web"], keywords: ["sao mai", "", "sao mai"] },
    referencePatterns: [GHES_PATTERN_ALIAS, ORG_PATTERN],
  },
  {
    project: "Core API",
    kind: "A",
    defaultLogTicket: "",
    workTypeTickets: [],
    signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] },
    referencePatterns: ["CORE-{số}"],
  },
];
/** RULES_V1 của spec 093 (dạng chuẩn của RULES_INPUT). */
const RULES_V1: ProjectMapping[] = [
  {
    project: "Sao Mai",
    kind: "B",
    defaultLogTicket: "SMLOG-1",
    workTypeTickets: [{ workType: "họp", ticket: "SMLOG-2" }],
    signals: { jiraPrefixes: ["SM"], repos: ["sao-mai/web"], keywords: ["sao mai"] },
    referencePatterns: [GHES_PATTERN, ORG_PATTERN],
  },
  {
    project: "Core API",
    kind: "A",
    defaultLogTicket: null,
    workTypeTickets: [],
    signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] },
    referencePatterns: ["CORE-{số}"],
  },
];

/** INSTR_INPUT (gửi nguyên văn) và dạng chuẩn INSTR_V (spec 094). */
const INSTR_INPUT = "  Comment: [{ticket}] mô tả ngắn\n\nHọp: log vào ticket họp, làm tròn 15 phút  \n";
const INSTR_V = "Comment: [{ticket}] mô tả ngắn\n\nHọp: log vào ticket họp, làm tròn 15 phút";
const codePoints = (s: string) => [...s].length;

const SET1 = "Bộ rule 1";

/** Đầu ra AI giả của 098. */
const REWRITE_RAW = "  Comment: [{ticket}] mô tả ngắn\n\nHọp: log vào ticket họp của dự án; làm tròn lên bội số 15 phút.\n";
const REWRITE_V = "Comment: [{ticket}] mô tả ngắn\n\nHọp: log vào ticket họp của dự án; làm tròn lên bội số 15 phút.";
const VAGUE_TEXT = "\"làm tròn 15 phút\" chưa rõ làm tròn lên hay xuống.";
const GAP_TEXT = "Instruction nói log họp vào ticket họp nhưng dự án này chưa có ticket cho loại việc họp.";
const VAGUE = { kind: "vague", text: VAGUE_TEXT, project: null };
const REVIEW_OK = {
  findings: [VAGUE, { kind: "table_gap", text: GAP_TEXT, project: "core api" }],
  rewrite: REWRITE_RAW,
};
/** Response 200 mong đợi khi AI trả REVIEW_OK cho `instruction` (dạng chuẩn); dự án khớp theo bảng → tên như trong bảng. */
const reviewOkResponse = (instruction: string) => ({
  instruction,
  findings: [VAGUE, { kind: "table_gap", text: GAP_TEXT, project: "Core API" }],
  rewrite: REWRITE_V,
});

/** AC-2 */
const TYPED = "Họp log vào ticket họp";
const PROPOSAL_EDIT = "  Họp: log vào ticket họp.  ";
const PROPOSAL_EDIT_V = "Họp: log vào ticket họp.";

// ---- Copy chính xác (mục UI của spec 098, GATE 2; 093/094 cho trang rule) ----

const IMPROVE_LABEL = "Cải thiện instruction bằng AI";
const IMPROVE_HINT = "Viết instruction trước rồi nhờ AI xem lại.";
const REVIEW_TITLE = "Cải thiện instruction bằng AI";
const DESC_SHORT = "AI chỉ đề xuất, chưa có gì được lưu.";
const DESC_WITH_PROPOSAL =
  "AI chỉ đề xuất, chưa có gì được lưu. “Dùng bản này” đưa đề xuất vào ô Instruction; bấm “Lưu” trên trang mới tạo phiên bản mới.";
const FINDINGS_TITLE = (n: number) => `Vấn đề AI thấy (${n})`;
const KIND_LABEL = { missing: "Thiếu", contradiction: "Mâu thuẫn", vague: "Mơ hồ", table_gap: "Bảng ánh xạ" } as const;
const PROJECT_LABEL = (name: string) => `Dự án: ${name}`;
const TABLE_HINT = "Gợi ý về bảng ánh xạ để bạn tự sửa ở thẻ dự án trên trang; AI không đổi bảng.";
const NO_REWRITE = "AI không đề xuất bản viết lại khác.";
const NO_FINDINGS = "AI không thấy vấn đề nào.";
const PROPOSAL_COUNT = (n: number) => (n > 4000 ? `${n} / 4000 ký tự · quá ${n - 4000}` : `${n} / 4000 ký tự`);
const USE = "Dùng bản này";
const DISCARD = "Bỏ";
const CLOSE = "Đóng";
const RETRY = "Thử lại";
const ERROR_TEXT = {
  timeout: "AI chưa trả lời trong 90 giây nên chưa có đề xuất. Thử lại, hoặc rút gọn instruction.",
  bad_output: "AI trả kết quả không dùng được (sai dạng, hoặc bản viết lại dài quá 4000 ký tự). Thử lại.",
} as const;
const NOTICE = {
  key_not_set: {
    title: "Chưa có key AI của bạn",
    body: "Cải thiện instruction gọi AI bằng key AI của chính bạn (không dùng key của app). Lưu key ở trang Key AI rồi thử lại.",
  },
  key_rejected: {
    title: "AI từ chối key của bạn",
    body: "Key AI của bạn bị từ chối, có thể đã hết hạn hoặc bị thu hồi. Kiểm tra hoặc thay key ở trang Key AI rồi thử lại.",
  },
  base_url_not_set: {
    title: "AI chưa được cài cho app",
    body: "Admin chưa đặt địa chỉ LiteLLM của app nên chưa dùng được AI. Báo admin.",
  },
} as const;
const KEY_LINK = "Mở trang Key AI";
const DIRTY = "Có thay đổi chưa lưu";
const SAVED = (v: number) => `Đã lưu phiên bản ${v}.`;
const BLOCKED = (n: number) => `Có ${n} lỗi trong bộ rule nên AI chưa xem được. Sửa rồi bấm lại nút cải thiện.`;
const ERR_PROJECT_REQUIRED = "Nhập tên dự án.";

// ---- Dựng trạng thái "Given" (như 094/095) ----

async function createMember(harness: Harness, username: string, tools: Array<{ tool: string; projects?: string[] }>) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  await harness.setAccess(username, tools);
}
/** Thay phiên trong context (và `page.request`) bằng phiên của `username`. */
async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}
async function pageAs(browser: Browser, harness: Harness, baseURL: string, username: string): Promise<{ ctx: BrowserContext; page: Page }> {
  const s = await harness.createSession(username);
  const ctx = await browser.newContext({ baseURL, timezoneId: BROWSER_TZ });
  await ctx.addCookies([{ name: s.cookieName, value: s.token, url: baseURL }]);
  return { ctx, page: await ctx.newPage() };
}

interface Body {
  status: number;
  text: string;
  json: unknown;
}
async function bodyOf(res: Pick<APIResponse, "status" | "text"> | Response): Promise<Body> {
  // 204 không có thân; Chromium có lúc không trả được thân của response 204 quan sát qua trang.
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
function expectError(body: Body, status: number, json: unknown, label = "") {
  expect(body.status, `${label} ${body.text}`).toBe(status);
  expect(body.json, label).toEqual(json);
}

/** Admin đặt base URL AI của app (068/073). `api` mang phiên admin. */
async function seedAiBaseUrl(api: APIRequestContext) {
  const body = await send(api, "PUT", "/api/admin/ai-settings/base-url", { baseUrl: AI_BASE_URL });
  expect(body.status, `seed base URL AI: ${body.text}`).toBe(200);
}
/** Người dùng lưu key AI của chính mình (073). */
async function seedUserAiKey(api: APIRequestContext, key: { token: string; model: string }) {
  const body = await send(api, "PUT", "/api/account/ai-key", key);
  expect(body.status, `seed key AI cá nhân: ${body.text}`).toBe(200);
}
async function seedRules(api: APIRequestContext, data: Record<string, unknown>): Promise<RuleSetDto> {
  const body = await send(api, "PUT", RULES_API, data);
  expect(body.status, `seed bộ rule: ${body.text}`).toBe(200);
  return (body.json as { ruleSet: RuleSetDto }).ruleSet;
}
/** "Bộ rule 1" (đang dùng) phiên bản 2 = RULES_V1 + INSTR_V (094): phiên bản 1 thân 093, phiên bản 2 chỉ thêm instruction. */
async function seedRuleSetV2(api: APIRequestContext): Promise<number> {
  const v1 = await seedRules(api, { baseVersion: null, rows: RULES_INPUT });
  const v2 = await seedRules(api, { baseVersion: 1, rows: RULES_INPUT, instruction: INSTR_INPUT });
  expect(v2).toEqual({ id: v1.id, version: 2, savedAt: NOW_ISO, rows: RULES_V1 });
  return v1.id;
}
/** Given chung: đồng hồ NOW; (tuỳ chọn) admin đặt base URL AI bằng phiên của `page`; member mai, an, khach. `page` vẫn là admin. */
async function standard(harness: Harness, page: Page, opts: { aiBaseUrl?: boolean } = {}) {
  await harness.setClock(NOW);
  if (opts.aiBaseUrl !== false) await seedAiBaseUrl(page.request);
  await createMember(harness, MAI, WORKLOG_ONLY);
  await createMember(harness, AN, WORKLOG_ONLY);
  await createMember(harness, KHACH, TRANSLATOR_ONLY);
}
/** `page` chuyển sang mai; mai có key AI và "Bộ rule 1" phiên bản 2. Trả id bộ. */
async function asReadyMai(harness: Harness, page: Page, context: BrowserContext, baseURL: string): Promise<number> {
  await actAs(harness, context, baseURL, MAI);
  await seedUserAiKey(page.request, MAI_AI);
  return seedRuleSetV2(page.request);
}

/** `GET /rule-sets/:id` (094): phiên bản, instruction, bảng của bộ trên server. */
async function expectServerSet(api: APIRequestContext, id: number, version: number, instruction: string) {
  const body = await send(api, "GET", setApi(id));
  expect(body.status, body.text).toBe(200);
  expect(body.json).toEqual({ ruleSet: { id, name: SET1, active: true, version, savedAt: NOW_ISO, rows: RULES_V1, instruction } });
}

const pathOf = (url: string) => new URL(url).pathname;
/** Request ghi (không phải GET) tới API bộ rule: `PUT /rules`, `/rule-sets…`, `/active-rule-set` (không gồm route xem lại). */
const isRuleWriteReq = (r: Request) => {
  const p = pathOf(r.url());
  return r.method() !== "GET" && (p === RULES_API || p === SETS_API || p.startsWith(`${SETS_API}/`) || p === ACTIVE_API);
};
function recordRuleWrites(context: BrowserContext): Request[] {
  const seen: Request[] = [];
  context.on("request", (r) => {
    if (isRuleWriteReq(r)) seen.push(r);
  });
  return seen;
}
/** Một request đi sau mọi request mà thao tác trước có thể đã gây ra: chờ nó xong rồi mới đếm. */
async function settle(page: Page) {
  await page.evaluate(async () => {
    await fetch("/api/health");
  });
}
/** Làm `action`, chờ response đầu tiên `method path`; trả thân response và thân request. */
async function waitFor(page: Page, method: string, path: string, action: () => Promise<unknown>): Promise<{ body: Body; sent: unknown }> {
  const resP = page.waitForResponse((r) => r.request().method() === method && pathOf(r.url()) === path, T10);
  await action();
  const res = await resP;
  const raw = res.request().postData();
  return { body: await bodyOf(res), sent: raw ? (JSON.parse(raw) as unknown) : undefined };
}

// ---- Tương tác như người dùng ----

const rulesMain = (page: Page) => page.getByTestId("worklog-rules");
const rowOf = (page: Page, i: number) => page.locator(`[data-testid="worklog-rules-row"][data-index="${i}"]`);
const instruction = (page: Page) => page.getByTestId("worklog-rules-instruction");
const improveBtn = (page: Page) => page.getByTestId("worklog-rules-instruction-improve");
const reviewDialog = (page: Page) => page.getByTestId("worklog-rules-review");
const findings = (page: Page) => page.getByTestId("worklog-rules-review-finding");
const current = (page: Page) => page.getByTestId("worklog-rules-review-current");
const proposal = (page: Page) => page.getByTestId("worklog-rules-review-proposal");
const useBtn = (page: Page) => page.getByTestId("worklog-rules-review-use");
const discardBtn = (page: Page) => page.getByTestId("worklog-rules-review-discard");
const retryBtn = (page: Page) => page.getByTestId("worklog-rules-review-retry");

async function openPage(page: Page) {
  await page.goto(RULES_URL);
  await expect(rulesMain(page)).toHaveAttribute("data-state", "ready", T10);
}
/** Bấm nút cải thiện; trả response và thân của `POST /rules/instruction-review` mà trang gửi. */
async function clickImprove(page: Page) {
  await expect(improveBtn(page)).toBeEnabled(T10);
  return waitFor(page, "POST", REVIEW_API, () => improveBtn(page).click());
}
async function clickRetry(page: Page) {
  await expect(retryBtn(page)).toHaveText(RETRY, T10);
  return waitFor(page, "POST", REVIEW_API, () => retryBtn(page).click());
}
/** Thân request xem lại: đúng hai khoá `instruction` (nguyên văn ô) và `rows` (bảng của form). */
function expectReviewSent(sent: unknown, instr: string, rows: ProjectMapping[] = RULES_V1) {
  const s = sent as Record<string, unknown>;
  expect(Object.keys(s).sort(), "thân chỉ có instruction và rows (không ruleSetId, baseVersion)").toEqual(["instruction", "rows"]);
  expect(s.instruction, "instruction của form hiện tại").toBe(instr);
  expect(s.rows, "bảng của form hiện tại").toEqual(rows);
}
async function expectDialogState(page: Page, state: "loading" | "result" | "error" | "ai-unavailable") {
  await expect(reviewDialog(page)).toBeVisible(T10);
  await expect(reviewDialog(page)).toHaveAttribute("data-state", state, T10);
  await expect(reviewDialog(page).getByRole("heading", { name: REVIEW_TITLE, exact: true })).toBeVisible();
}
async function expectDialogClosed(page: Page) {
  await expect(reviewDialog(page)).toHaveCount(0, T10);
}
/** Kết quả REVIEW_OK trong hộp: 2 vấn đề theo thứ tự (Mơ hồ không dự án; Bảng ánh xạ "Core API"), Hiện tại, Đề xuất. */
async function expectReviewOk(page: Page, currentValue: string) {
  await expectDialogState(page, "result");
  await expect(reviewDialog(page)).toContainText(DESC_WITH_PROPOSAL);
  await expect(reviewDialog(page)).toContainText(FINDINGS_TITLE(2));
  await expect(findings(page)).toHaveCount(2);
  const vague = findings(page).nth(0);
  await expect(vague).toHaveAttribute("data-kind", "vague");
  await expect(vague).not.toHaveAttribute("data-project");
  await expect(vague).toContainText(KIND_LABEL.vague);
  await expect(vague).toContainText(VAGUE_TEXT);
  await expect(vague).not.toContainText("Dự án:");
  const gap = findings(page).nth(1);
  await expect(gap).toHaveAttribute("data-kind", "table_gap");
  await expect(gap).toHaveAttribute("data-project", "Core API");
  await expect(gap).toContainText(KIND_LABEL.table_gap);
  await expect(gap).toContainText(PROJECT_LABEL("Core API"));
  await expect(gap).toContainText(GAP_TEXT);
  // Vấn đề là chữ gợi ý: không có nút nào (không có đường áp vào bảng).
  await expect(findings(page).getByRole("button")).toHaveCount(0);
  await expect(page.getByTestId("worklog-rules-review-table-hint")).toHaveText(TABLE_HINT);
  await expect(current(page)).toHaveValue(currentValue);
  await expect(proposal(page)).toHaveValue(REWRITE_V);
  await expectProposalCount(page, codePoints(REWRITE_V));
  await expect(useBtn(page)).toHaveText(USE);
  await expect(useBtn(page)).toBeEnabled();
  await expect(discardBtn(page)).toHaveText(DISCARD);
  await expect(page.getByTestId("worklog-rules-review-no-rewrite")).toHaveCount(0);
  await expect(page.getByTestId("worklog-rules-review-no-findings")).toHaveCount(0);
}
async function expectProposalCount(page: Page, n: number) {
  const c = page.getByTestId("worklog-rules-review-proposal-count");
  await expect(c).toHaveText(PROPOSAL_COUNT(n), T10);
  await expect(c).toHaveAttribute("data-count", String(n));
  await expect(c).toHaveAttribute("data-over", String(n > 4000));
}
async function expectReviewError(page: Page, reason: keyof typeof ERROR_TEXT) {
  await expectDialogState(page, "error");
  const e = page.getByTestId("worklog-rules-review-error");
  await expect(e).toHaveAttribute("data-reason", reason, T10);
  await expect(e).toContainText(ERROR_TEXT[reason]);
  await expect(reviewDialog(page)).toContainText(DESC_SHORT);
  await expect(retryBtn(page)).toHaveText(RETRY);
  await expect(discardBtn(page)).toHaveText(CLOSE);
  await expect(findings(page)).toHaveCount(0);
  await expect(proposal(page)).toHaveCount(0);
  await expect(useBtn(page)).toHaveCount(0);
}
async function expectAiNotice(page: Page, reason: keyof typeof NOTICE, withKeyLink: boolean) {
  await expectDialogState(page, "ai-unavailable");
  const notice = page.getByTestId("worklog-rules-review-ai-notice");
  await expect(notice).toHaveAttribute("data-reason", reason, T10);
  await expect(notice).toContainText(NOTICE[reason].title);
  await expect(notice).toContainText(NOTICE[reason].body);
  const link = page.getByTestId("worklog-rules-review-ai-key-link");
  if (withKeyLink) {
    await expect(link).toHaveText(KEY_LINK);
    await expect(link).toHaveAttribute("href", AI_KEY_URL);
  } else {
    await expect(link).toHaveCount(0);
  }
  await expect(retryBtn(page)).toHaveCount(0);
  await expect(discardBtn(page)).toHaveText(CLOSE);
  await expect(page.getByTestId("worklog-rules-review-error")).toHaveCount(0);
  await expect(findings(page)).toHaveCount(0);
  await expect(proposal(page)).toHaveCount(0);
}
async function expectDirty(page: Page) {
  await expect(page.getByTestId("worklog-rules-dirty")).toHaveText(DIRTY, T10);
  await expect(rulesMain(page)).toHaveAttribute("data-dirty", "true");
}
async function expectClean(page: Page) {
  await expect(page.getByTestId("worklog-rules-dirty")).toHaveCount(0, T10);
  await expect(rulesMain(page)).toHaveAttribute("data-dirty", "false");
}

// ---------------------------------------------------------------------------

test("AC-1 Xem đề xuất, Dùng rồi Lưu thành phiên bản mới; không gì tự lưu", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  const id = await asReadyMai(harness, page, context, baseURL!);
  await harness.setWorklogAi([{ output: REVIEW_OK }]);
  const writes = recordRuleWrites(context);

  await openPage(page);
  await expect(instruction(page)).toHaveValue(INSTR_V);
  await expectClean(page);
  await expect(improveBtn(page)).toHaveAttribute("aria-label", IMPROVE_LABEL);
  await expect(improveBtn(page)).toHaveAccessibleName(IMPROVE_LABEL);
  await expect(page.getByTestId("worklog-rules-instruction-improve-hint")).toHaveCount(0);

  const review = await clickImprove(page);
  expectReviewSent(review.sent, INSTR_V);
  expect(review.body.status, review.body.text).toBe(200);
  expect(review.body.json).toEqual(reviewOkResponse(INSTR_V));
  await expectReviewOk(page, INSTR_V);
  expect(await harness.worklogAiCalls()).toEqual({ calls: 1, lastModel: MAI_AI.model });

  // Chưa có gì được lưu: không PUT /rules, server vẫn phiên bản 2, form sạch.
  await settle(page);
  expect(writes, "xem lại không gửi request ghi bộ rule").toHaveLength(0);
  await expectServerSet(page.request, id, 2, INSTR_V);
  await expectClean(page);

  // Dùng bản này: hộp đóng, ô Instruction = REWRITE_V, form bẩn; vẫn không request ghi.
  await useBtn(page).click();
  await expectDialogClosed(page);
  await expect(instruction(page)).toHaveValue(REWRITE_V);
  await expect(instruction(page)).toBeFocused();
  await expectDirty(page);
  await settle(page);
  expect(writes, "Dùng bản này không gửi request ghi").toHaveLength(0);
  await expectServerSet(page.request, id, 2, INSTR_V);

  // Lưu (094) mới tạo phiên bản 3; bảng không đổi.
  const save = await waitFor(page, "PUT", RULES_API, () => page.getByTestId("worklog-rules-save").click());
  expect(save.body.status, save.body.text).toBe(200);
  expect(save.body.json).toEqual({ changed: true, ruleSet: { id, version: 3, savedAt: NOW_ISO, rows: RULES_V1 } });
  const sent = save.sent as { ruleSetId?: unknown; baseVersion: unknown; instruction?: unknown; rows: unknown };
  expect(sent.ruleSetId).toBe(id);
  expect(sent.baseVersion).toBe(2);
  expect(sent.instruction).toBe(REWRITE_V);
  expect(sent.rows).toEqual(RULES_V1);
  const saved = page.getByTestId("worklog-rules-saved");
  await expect(saved).toHaveText(SAVED(3), T10);
  await expectClean(page);
  await expect(instruction(page)).toHaveValue(REWRITE_V);
  await expectServerSet(page.request, id, 3, REWRITE_V);
  expect(writes, "chỉ một request ghi: PUT /rules của nút Lưu").toHaveLength(1);
  expect((await harness.worklogAiCalls()).calls).toBe(1);
});

test("AC-2 AI xem nội dung form chưa lưu; sửa đề xuất trước khi dùng; Bỏ", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  const id = await asReadyMai(harness, page, context, baseURL!);
  await harness.setWorklogAi([{ output: REVIEW_OK }, { output: REVIEW_OK }]);
  const writes = recordRuleWrites(context);

  await openPage(page);
  await instruction(page).fill(TYPED);
  await expectDirty(page);

  const first = await clickImprove(page);
  expectReviewSent(first.sent, TYPED);
  expect(first.body.status, first.body.text).toBe(200);
  expect(first.body.json).toEqual(reviewOkResponse(TYPED));
  await expectReviewOk(page, TYPED);

  // Sửa khối Đề xuất (bộ đếm đếm như 094: theo dạng chuẩn) rồi dùng: ô Instruction = dạng chuẩn của đề xuất.
  await proposal(page).fill(PROPOSAL_EDIT);
  await expectProposalCount(page, codePoints(PROPOSAL_EDIT_V));
  await useBtn(page).click();
  await expectDialogClosed(page);
  await expect(instruction(page)).toHaveValue(PROPOSAL_EDIT_V);
  await expectDirty(page);

  // Xem lại lần nữa (gửi nội dung form mới) rồi Bỏ: form giữ nguyên.
  const second = await clickImprove(page);
  expectReviewSent(second.sent, PROPOSAL_EDIT_V);
  expect(second.body.status, second.body.text).toBe(200);
  expect(second.body.json).toEqual(reviewOkResponse(PROPOSAL_EDIT_V));
  await expectReviewOk(page, PROPOSAL_EDIT_V);
  await discardBtn(page).click();
  await expectDialogClosed(page);
  await expect(instruction(page)).toHaveValue(PROPOSAL_EDIT_V);
  await expectDirty(page);

  await settle(page);
  expect(writes, "không request ghi bộ rule nào trong cả scenario").toHaveLength(0);
  await expectServerSet(page.request, id, 2, INSTR_V);
  expect(await harness.worklogAiCalls()).toEqual({ calls: 2, lastModel: MAI_AI.model });
});

test("AC-3 Không có bản viết lại / không thấy vấn đề", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  const id = await asReadyMai(harness, page, context, baseURL!);
  const steps: WorklogAiStep[] = [
    { output: { findings: [VAGUE], rewrite: null } },
    { output: { findings: [], rewrite: `  ${INSTR_V} ` } },
  ];
  await harness.setWorklogAi(steps);
  const writes = recordRuleWrites(context);

  await openPage(page);
  const first = await clickImprove(page);
  expect(first.body.status, first.body.text).toBe(200);
  expect(first.body.json).toEqual({ instruction: INSTR_V, findings: [VAGUE], rewrite: null });
  await expectDialogState(page, "result");
  await expect(reviewDialog(page)).toContainText(DESC_SHORT);
  await expect(reviewDialog(page)).not.toContainText(DESC_WITH_PROPOSAL);
  await expect(findings(page)).toHaveCount(1);
  await expect(findings(page).nth(0)).toHaveAttribute("data-kind", "vague");
  await expect(findings(page).nth(0)).toContainText(VAGUE_TEXT);
  await expect(page.getByTestId("worklog-rules-review-no-rewrite")).toHaveText(NO_REWRITE);
  await expect(page.getByTestId("worklog-rules-review-no-findings")).toHaveCount(0);
  await expect(page.getByTestId("worklog-rules-review-table-hint")).toHaveCount(0);
  await expect(current(page)).toHaveValue(INSTR_V);
  await expect(proposal(page)).toHaveCount(0);
  await expect(page.getByTestId("worklog-rules-review-proposal-count")).toHaveCount(0);
  await expect(useBtn(page)).toHaveCount(0);
  await expect(discardBtn(page)).toHaveText(CLOSE);
  await discardBtn(page).click();
  await expectDialogClosed(page);
  await expect(instruction(page)).toHaveValue(INSTR_V);

  // Bản viết lại giống hệt bản gốc sau chuẩn hoá = không có bản viết lại; không vấn đề → chỉ câu "không thấy vấn đề".
  const second = await clickImprove(page);
  expect(second.body.status, second.body.text).toBe(200);
  expect(second.body.json).toEqual({ instruction: INSTR_V, findings: [], rewrite: null });
  await expectDialogState(page, "result");
  await expect(page.getByTestId("worklog-rules-review-no-findings")).toHaveText(NO_FINDINGS);
  await expect(page.getByTestId("worklog-rules-review-no-rewrite")).toHaveCount(0);
  await expect(findings(page)).toHaveCount(0);
  await expect(current(page)).toHaveCount(0);
  await expect(proposal(page)).toHaveCount(0);
  await expect(useBtn(page)).toHaveCount(0);
  await expect(discardBtn(page)).toHaveText(CLOSE);
  await discardBtn(page).click();
  await expectDialogClosed(page);
  await expect(instruction(page)).toHaveValue(INSTR_V);
  await expectClean(page);

  await settle(page);
  expect(writes).toHaveLength(0);
  await expectServerSet(page.request, id, 2, INSTR_V);
  expect(await harness.worklogAiCalls()).toEqual({ calls: 2, lastModel: MAI_AI.model });
});

test("AC-4 Thiếu key → Notice + nút tới trang Key AI; không gọi AI", async ({ page, context, baseURL, harness }) => {
  // Admin chưa đặt base URL; mai vẫn lưu được key (073).
  await standard(harness, page, { aiBaseUrl: false });
  const maiSet = await asReadyMai(harness, page, context, baseURL!);
  const writes = recordRuleWrites(context);

  // Chưa đặt base URL: Notice "báo admin", không link; không gọi AI.
  await openPage(page);
  const noBase = await clickImprove(page);
  expectError(noBase.body, 409, { error: "ai_unavailable", reason: "base_url_not_set" }, "base_url_not_set");
  await expectAiNotice(page, "base_url_not_set", false);
  await expect(reviewDialog(page)).toContainText(DESC_SHORT);
  expect((await harness.worklogAiCalls()).calls).toBe(0);
  await discardBtn(page).click();
  await expectDialogClosed(page);
  await expect(instruction(page)).toHaveValue(INSTR_V);

  // Admin đặt base URL; an không có key AI, có bộ rule với INSTR_V.
  await actAs(harness, context, baseURL!, ADMIN);
  await seedAiBaseUrl(page.request);
  await actAs(harness, context, baseURL!, AN);
  await seedRuleSetV2(page.request);
  await openPage(page);
  await expect(instruction(page)).toHaveValue(INSTR_V);
  const noKey = await clickImprove(page);
  expectReviewSent(noKey.sent, INSTR_V);
  expectError(noKey.body, 409, { error: "ai_unavailable", reason: "key_not_set" }, "key_not_set");
  await expectAiNotice(page, "key_not_set", true);
  expect((await harness.worklogAiCalls()).calls).toBe(0);
  await discardBtn(page).click();
  await expectDialogClosed(page);

  // mai có key, AI từ chối key: Notice như thiếu key (có link).
  await actAs(harness, context, baseURL!, MAI);
  await harness.setWorklogAi([{ fail: "key_rejected" }]);
  await openPage(page);
  const rejected = await clickImprove(page);
  expectError(rejected.body, 502, { error: "ai_failed", reason: "key_rejected" }, "key_rejected");
  await expectAiNotice(page, "key_rejected", true);
  expect(await harness.worklogAiCalls()).toEqual({ calls: 1, lastModel: MAI_AI.model });
  await discardBtn(page).click();
  await expectDialogClosed(page);
  await expect(instruction(page)).toHaveValue(INSTR_V);

  await settle(page);
  expect(writes).toHaveLength(0);
  await expectServerSet(page.request, maiSet, 2, INSTR_V);
});

test("AC-5 AI lỗi hoặc trả đầu ra không dùng được → báo lỗi, Thử lại, form không đổi", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  const id = await asReadyMai(harness, page, context, baseURL!);
  await harness.setWorklogAi([
    { fail: "timeout" },
    { output: { findings: "x" } },
    { output: { findings: [], rewrite: "x".repeat(4001) } },
    { output: REVIEW_OK },
  ]);
  const writes = recordRuleWrites(context);

  await openPage(page);
  const timeout = await clickImprove(page);
  expectReviewSent(timeout.sent, INSTR_V);
  expectError(timeout.body, 502, { error: "ai_failed", reason: "timeout" }, "timeout");
  await expectReviewError(page, "timeout");

  const badShape = await clickRetry(page);
  expectReviewSent(badShape.sent, INSTR_V);
  expectError(badShape.body, 502, { error: "ai_failed", reason: "bad_output" }, "bad_output (sai hình dạng)");
  await expectReviewError(page, "bad_output");

  const tooLong = await clickRetry(page);
  expectReviewSent(tooLong.sent, INSTR_V);
  expectError(tooLong.body, 502, { error: "ai_failed", reason: "bad_output" }, "bad_output (bản viết lại 4001 ký tự)");
  await expectReviewError(page, "bad_output");

  const ok = await clickRetry(page);
  expectReviewSent(ok.sent, INSTR_V);
  expect(ok.body.status, ok.body.text).toBe(200);
  expect(ok.body.json).toEqual(reviewOkResponse(INSTR_V));
  await expectReviewOk(page, INSTR_V);
  await expect(page.getByTestId("worklog-rules-review-error")).toHaveCount(0);
  await expect(retryBtn(page)).toHaveCount(0);

  await discardBtn(page).click();
  await expectDialogClosed(page);
  await expect(instruction(page)).toHaveValue(INSTR_V);
  await expectClean(page);
  await settle(page);
  expect(writes, "không request ghi bộ rule nào").toHaveLength(0);
  await expectServerSet(page.request, id, 2, INSTR_V);
  expect(await harness.worklogAiCalls()).toEqual({ calls: 4, lastModel: MAI_AI.model });
});

test("AC-6 Chặn trước khi gọi AI: instruction trống, bảng sai, thân sai, quyền", async ({ page, context, baseURL, harness, browser }) => {
  await standard(harness, page);
  const id = await asReadyMai(harness, page, context, baseURL!);
  const writes = recordRuleWrites(context);

  // Ô Instruction chỉ có khoảng trắng: nút vô hiệu, kèm câu lý do (aria-describedby).
  await openPage(page);
  await instruction(page).fill("   \n  ");
  await expect(improveBtn(page)).toBeDisabled(T10);
  const hint = page.getByTestId("worklog-rules-instruction-improve-hint");
  await expect(hint).toHaveText(IMPROVE_HINT);
  await expect(improveBtn(page)).toHaveAccessibleDescription(IMPROVE_HINT);

  // Bảng sai (tên dự án dòng 1 trống): hộp đóng, lỗi dưới ô như khi lưu, không gọi AI, không PUT.
  await instruction(page).fill(TYPED);
  await expect(improveBtn(page)).toBeEnabled(T10);
  await expect(hint).toHaveCount(0);
  const projectInput = rowOf(page, 0).getByTestId("worklog-rules-project");
  await projectInput.fill("");
  await improveBtn(page).click();
  const err = page.locator('[data-testid="worklog-rules-field-error"][data-path="rows.0.project"]');
  await expect(err).toHaveCount(1, T10);
  await expect(err).toHaveAttribute("data-code", "required");
  await expect(err).toHaveText(ERR_PROJECT_REQUIRED);
  await expect(projectInput).toHaveAttribute("aria-invalid", "true");
  await expectDialogClosed(page);
  const blocked = page.getByTestId("worklog-rules-review-blocked");
  await expect(blocked).toHaveText(BLOCKED(1), T10);
  await expect(blocked).toHaveAttribute("data-count", "1");
  await expect(page.getByTestId("worklog-rules-issues")).toHaveCount(0);
  await expect(page.getByTestId("worklog-rules-saved")).toHaveCount(0);
  await expect(instruction(page)).toHaveValue(TYPED);
  await expectDirty(page);
  await settle(page);
  expect(writes, "không PUT /rules").toHaveLength(0);
  expect((await harness.worklogAiCalls()).calls).toBe(0);
  await expectServerSet(page.request, id, 2, INSTR_V);

  // API: chặn trước khi gọi AI.
  const api = page.request;
  const tableBad = RULES_V1.map((r, i) => (i === 0 ? { ...r, project: "" } : r));
  expectError(
    await send(api, "POST", REVIEW_API, { instruction: TYPED, rows: tableBad }),
    400,
    { error: "invalid_rule_set", issues: [{ path: "rows.0.project", code: "required" }] },
    "bảng sai",
  );
  expectError(await send(api, "POST", REVIEW_API, { instruction: "  ", rows: [] }), 400, { error: "instruction_empty" }, "instruction trống");
  expectError(await send(api, "POST", REVIEW_API, { instruction: TYPED }), 400, { error: "invalid_input" }, "thiếu rows");
  expectError(
    await send(api, "POST", REVIEW_API, { instruction: TYPED, rows: [], ruleSetId: id }),
    400,
    { error: "invalid_input" },
    "khoá lạ",
  );
  expectError(await send(api, "POST", REVIEW_API, "{ hỏng"), 400, { error: "invalid_input" }, "JSON hỏng");
  expectError(
    await send(api, "POST", REVIEW_API, { instruction: "x".repeat(4001), rows: [] }),
    400,
    { error: "invalid_rule_set", issues: [{ path: "instruction", code: "too_long" }] },
    "instruction 4001 ký tự",
  );
  expect((await harness.worklogAiCalls()).calls).toBe(0);

  // Người không được cấp tool.
  const khach = await pageAs(browser, harness, baseURL!, KHACH);
  expectError(
    await send(khach.page.request, "POST", REVIEW_API, { instruction: TYPED, rows: RULES_V1 }),
    403,
    { error: "forbidden" },
    "khach",
  );
  await khach.ctx.close();
  expect((await harness.worklogAiCalls()).calls).toBe(0);
  await expectServerSet(api, id, 2, INSTR_V);
});
