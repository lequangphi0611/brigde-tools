// @story: 100
import { test, expect, type EditExampleSeed, type Harness } from "../support/harness";
import type { APIRequestContext, APIResponse, Browser, BrowserContext, Locator, Page, Request, Response } from "@playwright/test";

/**
 * Share và copy bộ rule (100). Khối "Share bộ rule" + hộp xem trước trên trang `/worklog-assistant/rules` (094), link "Bộ rule được
 * share" ở thanh trên trang đó (GATE 2, làm rõ 1: tìm bằng testid ở mức trang), trang mới `/worklog-assistant/shared-rules`
 * (danh sách, chi tiết `?set=`, hộp Copy). Route mới: `GET|PUT|DELETE /rule-sets/:id/share`, `GET /shared-rule-sets`,
 * `GET /shared-rule-sets/:id`, `POST /shared-rule-sets/:id/copy`.
 *
 * Không có route harness mới (spec, đầu mục AC): bộ rule đặt bằng `PUT /rules` / `POST /rule-sets` bằng phiên của chính người dùng
 * (như 094); ví dụ sửa của mai gieo bằng `harness.seedEditExamples` (099); dữ liệu riêng khác của mai (kết nối Jira Cloud có email
 * + API token, nháp, worklog trên Jira) đặt bằng route thật (102, 095) và Jira giả (`setJiraMyself`, `setJiraWorklogs`).
 *
 * Riêng tư (D-2): response `GET /shared-rule-sets`, `GET /shared-rule-sets/:id` và HTML của trang danh sách / chi tiết không bao giờ
 * chứa userId, email, API token, `accountId` Jira, ví dụ sửa, nháp hay worklog đã log của chủ. userId kiểm theo cấu trúc (mọi khoá,
 * mọi lá số), không theo chuỗi (userId là số nhỏ).
 *
 * GATE 2 đã nhận: copy `404` → hộp Copy đóng, trang hiện `worklog-shared-gone` "Bộ này không còn được share"; `409 share_changed`
 * → hộp giữ mở, "Copy" vô hiệu, "Huỷ" thành "Đóng"; web không tự chặn giới hạn 10 bộ (lỗi từ server).
 *
 * Response `204` (`DELETE …/share`) quan sát qua trang: chỉ đọc mã, không bao giờ đọc thân. Mọi locator lặp lại đi qua testid hoặc
 * khung chứa có testid (strict mode). Trình duyệt ở America/Los_Angeles (như 093–099): giờ share hiện theo giờ VN của server.
 */
const BROWSER_TZ = "America/Los_Angeles";
test.use({ timezoneId: BROWSER_TZ });

const T10 = { timeout: 10_000 };
const TOOL = "worklog-assistant";
const RULES_URL = "/worklog-assistant/rules";
const SHARED_URL = "/worklog-assistant/shared-rules";
const API = "/api/worklog-assistant";
const RULES_API = `${API}/rules`;
const SETS_API = `${API}/rule-sets`;
const ACTIVE_API = `${API}/active-rule-set`;
const SHARED_API = `${API}/shared-rule-sets`;
const DRAFTS_API = `${API}/drafts`;
const EXAMPLES_API = `${API}/edit-examples`;
const setUrl = (id: number) => `${RULES_URL}?set=${id}`;
const sharedUrl = (id: number) => `${SHARED_URL}?set=${id}`;
const setApi = (id: number) => `${SETS_API}/${id}`;
const shareApi = (id: number) => `${SETS_API}/${id}/share`;
const sharedApi = (id: number) => `${SHARED_API}/${id}`;
const copyApi = (id: number) => `${SHARED_API}/${id}/copy`;

// ---- Dữ liệu giả (đầu mục Acceptance criteria, như 094) ----

/** Đồng hồ server: 10:00 thứ Sáu 11/12/2026 giờ VN. */
const NOW = "2026-12-11T03:00:00Z";
const NOW_ISO = "2026-12-11T03:00:00.000Z";
const AT_10 = "10:00 11/12/2026";
/** AC-1 (share lại cùng phiên bản giữ giờ share), AC-4 (cập nhật bản share lúc 11:30 giờ VN). */
const LATER = "2026-12-11T04:30:00Z";
const LATER_ISO = "2026-12-11T04:30:00.000Z";
const AT_1130 = "11:30 11/12/2026";
const TODAY = "2026-12-11";

const MAI = "mai";
const AN = "an";
const KHACH = "khach";
const PASSWORD = "mat-khau-thanh-vien-1";
const WORKLOG_ONLY = [{ tool: TOOL }];
const TRANSLATOR_ONLY = [{ tool: "translator", projects: ["org:fake/1"] }];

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
interface RuleSetSummaryDto {
  id: number;
  name: string;
  active: boolean;
  version: number | null;
  savedAt: string | null;
}
interface RuleSetShareDto {
  version: number;
  name: string;
  sharedAt: string;
}
interface SharedRuleSetSummaryDto {
  id: number;
  name: string;
  ownerName: string;
  version: number;
  sharedAt: string;
  projectCount: number;
}
interface SharedRuleSetDto extends SharedRuleSetSummaryDto {
  rows: ProjectMapping[];
  instruction: string;
}

const GHES_PATTERN = "https://ghes.e2e.test/sao-mai/{tên}/issues/{số}";
const ORG_PATTERN = "sao-mai/{tên}#{số}";
/** RULES_V1 của spec 093/094 (dạng chuẩn), gửi nguyên văn. */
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
/** Bộ "Bộ phụ" của AC-6 sau khi lưu. */
const OPS: ProjectMapping[] = [
  {
    project: "Ops",
    kind: "A",
    defaultLogTicket: null,
    workTypeTickets: [],
    signals: { jiraPrefixes: [], repos: [], keywords: [] },
    referencePatterns: ["OPS-{số}"],
  },
];
/** INSTR_V của spec 094 (dạng chuẩn). */
const INSTR_V = "Comment: [{ticket}] mô tả ngắn\n\nHọp: log vào ticket họp, làm tròn 15 phút";
/** AC-4: instruction của phiên bản 3. */
const INSTR_V3 = "Comment: [{ticket}] mô tả ngắn, kèm link PR\n\nHọp: log vào ticket họp, làm tròn 30 phút";

const SET1 = "Bộ rule 1";
const SET1_COPY = "Bộ rule 1 (copy)";
const SET_SIDE = "Bộ phụ";
const SAO_MAI = "Sao Mai";

// ---- Dữ liệu riêng của mai (không bao giờ được share) ----

const CLOUD_URL = "https://e2e-cloud.example.test";
/** API token Cloud giả (không bao giờ là token thật). */
const T_MAI = "e2e-cloud-mai-0123456789abcdefWXYZ";
const TOKEN_MIDDLE = "0123456789abcdef";
const EMAIL_MAI = "mai@example.test";
const ACC_MAI = "712020:e2e-mai-0001";
const JIRA_NAME_MAI = "Mai Nguyễn (Jira Cloud)";
const WORKLOG_SUMMARY = "Ticket riêng của mai đã log 7731";
const DRAFT_TEXT = "Nháp riêng của mai 5521";
const EX_A: EditExampleSeed = {
  userText: "Câu chat riêng của mai 9911: sáng sửa form 1h",
  aiEntry: { logTicket: "SMLOG-1", workRef: null, durationMinutes: 60, description: "AI soạn riêng 9912" },
  logged: { date: "2026-12-10", logTicket: "SMLOG-1", workRef: "sao-mai/web#12", durationMinutes: 60, description: "Đã log riêng 9913" },
  createdAt: "2026-12-10T08:15:00.000Z",
};
const EX_B: EditExampleSeed = {
  userText: "Câu chat riêng của mai 9921: chiều họp 30p",
  aiEntry: { logTicket: "SMLOG-1", workRef: null, durationMinutes: 30, description: "AI soạn riêng 9922" },
  logged: { date: TODAY, logTicket: "SMLOG-2", workRef: null, durationMinutes: 30, description: "Đã log riêng 9923" },
  createdAt: "2026-12-11T02:30:00.000Z",
};
/** Chuỗi không bao giờ được thấy ở phía người nhận (và ở hộp xem trước). */
const PRIVATE = [
  T_MAI,
  TOKEN_MIDDLE,
  EMAIL_MAI,
  "712020:",
  ACC_MAI,
  JIRA_NAME_MAI,
  WORKLOG_SUMMARY,
  DRAFT_TEXT,
  EX_A.userText,
  EX_A.aiEntry.description,
  EX_A.logged.description,
  EX_B.userText,
  EX_B.aiEntry.description,
  EX_B.logged.description,
];
/** Khoá không bao giờ có trong DTO bộ được share (ở bất kỳ độ sâu nào). */
const FORBIDDEN_KEY = /user|email|token|account|savedAt|active|example|draft|chat|worklog|deleted|secret|key$/i;

// ---- Copy chính xác (mục UI của spec 100, GATE 2) ----

const SHARED_LINK = "Bộ rule được share";
const BLOCK_TITLE = "Share bộ rule";
const STATUS_NONE = "Chưa share. Chỉ bạn thấy bộ này.";
const STATUS_SHARED = (v: number, name: string, at: string) => `Đang share phiên bản ${v} (tên “${name}”) từ ${at} (giờ VN).`;
const OUTDATED_BOTH = (v: number, name: string) =>
  `Bạn đã lưu phiên bản mới hơn và đổi tên bộ; người khác vẫn thấy phiên bản ${v}, tên “${name}”.`;
const BTN_SHARE = "Share cho mọi member…";
const BTN_UPDATE = "Cập nhật bản share…";
const BTN_UNSHARE = "Tắt share";
const HINT_NO_VERSION = "Lưu bộ trước khi share.";
const HINT_DIRTY = "Chỉ phiên bản đã lưu được share. Lưu hoặc huỷ thay đổi trước.";
const NOTE_INTRO =
  "Mọi người được dùng Worklog Assistant sẽ thấy và copy được đúng phiên bản bạn xem trước. Ví dụ học, nháp và kết nối Jira của bạn không đi theo.";
const NOTE_FIXED = "Tắt share không thu hồi các bản người khác đã copy.";

const PREVIEW_TITLE = "Xem trước bản share";
const PREVIEW_TITLE_UPDATE = "Xem trước bản share mới";
const PREVIEW_DESC =
  "Mọi người được dùng Worklog Assistant sẽ thấy và copy được đúng nội dung dưới đây. Phiên bản bạn lưu sau khi share chỉ ra ngoài khi bạn cập nhật bản share.";
const EXCLUDED_TITLE = "Không share";
const EXCLUDED = [
  "Ví dụ học từ lần sửa của bộ này",
  "Nháp và lịch sử chat",
  "Worklog đã log lên Jira",
  "Kết nối Jira (token, email)",
  "Key AI của bạn",
  "Các bộ rule khác của bạn",
  "Tắt share sau này không thu hồi các bản người khác đã copy.",
];
const BTN_CONFIRM_SHARE = "Share";
const BTN_CANCEL = "Huỷ";
const BTN_CLOSE = "Đóng";

const OWNER = (name: string) => `Người share: ${name}`;
const VERSION = (v: number) => `Phiên bản ${v}`;
const PROJECTS = (n: number) => `Bảng dự án (${n} dự án)`;
const ROW_TITLE = (k: number, name: string) => `Dự án ${k} · ${name}`;
const KIND_LABEL = { A: "A — log trên chính ticket đang làm", B: "B — log vào ticket cố định của dự án" } as const;

const PAGE_TITLE = "Bộ rule được share";
const MINE_LINK = "Bộ rule của tôi";
const SHARED_NOTE_1 =
  "Đồng nghiệp share bộ rule ở đây cho mọi người dùng Worklog Assistant. Copy tạo một bộ mới của bạn từ đúng phiên bản đang share.";
const SHARED_NOTE_2 =
  "Bản copy không đổi theo bộ gốc, và vẫn giữ nguyên khi người share tắt share hay xoá bộ. Ví dụ học, nháp và kết nối Jira của người share không đi theo.";
const CARD_OWNER = (name: string) => `của ${name}`;
const CARD_META = (v: number, at: string, n: number) => `Phiên bản ${v} · Share lúc ${at} · ${n} dự án`;
const BTN_VIEW = "Xem";
const BTN_COPY = "Copy về bộ của tôi…";
const SHARED_EMPTY =
  "Chưa có bộ rule nào được share. Khi đồng nghiệp share một bộ ở trang Bộ rule log work của họ, bộ đó hiện ở đây.";
const DETAIL_META = (v: number, at: string, n: number) => `Phiên bản ${v} · Share lúc ${at} (giờ VN) · ${n} dự án`;
const GONE_TITLE = "Bộ này không còn được share";
const GONE_BODY = "Người share đã tắt share hoặc xoá bộ. Bản bạn đã copy trước đó (nếu có) vẫn giữ nguyên.";

const COPY_TITLE = (name: string) => `Copy “${name}” về bộ của bạn`;
const COPY_DESC = (v: number, owner: string) =>
  `Bộ mới là của riêng bạn, tạo từ phiên bản ${v} do ${owner} share. Bản copy không theo dõi bộ gốc: ${owner} sửa, tắt share hay xoá bộ thì bản của bạn vẫn giữ nguyên.`;
const COPY_ACTIVE_NOTE = "Nếu bạn chưa có bộ rule nào, bộ mới thành bộ đang dùng; nếu đã có, bộ đang dùng không đổi.";
const BTN_COPY_CONFIRM = "Copy";
const COPY_TOO_MANY = "Đã đủ 10 bộ rule. Xoá bớt một bộ ở trang Bộ rule log work rồi copy lại.";
const COPY_SHARE_CHANGED = "Người share vừa cập nhật bộ này. Xem lại bản mới trước khi copy.";

/** Copy của trang rule 093/094 dùng lại. */
const HEADER = (v: number, at: string) => `Phiên bản ${v} · Lưu lúc ${at} (giờ VN)`;
const SAVED = (v: number) => `Đã lưu phiên bản ${v}.`;

// ---- Dựng trạng thái "Given" (như 094) ----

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
/** Trang riêng (browser context riêng) đã đăng nhập bằng phiên của `username`. */
async function pageAs(browser: Browser, harness: Harness, baseURL: string, username: string): Promise<{ ctx: BrowserContext; page: Page }> {
  const s = await harness.createSession(username);
  const ctx = await browser.newContext({ baseURL, timezoneId: BROWSER_TZ });
  await ctx.addCookies([{ name: s.cookieName, value: s.token, url: baseURL }]);
  return { ctx, page: await ctx.newPage() };
}
/** Given chung: đồng hồ NOW; member mai và an (chỉ Worklog Assistant, chưa đặt địa chỉ Jira). */
async function standard(harness: Harness) {
  await harness.setClock(NOW);
  await createMember(harness, MAI, WORKLOG_ONLY);
  await createMember(harness, AN, WORKLOG_ONLY);
}

// ---- API và response ----

interface Body {
  status: number;
  text: string;
  json: unknown;
  cacheControl: string;
}
async function bodyOf(res: APIResponse | Response): Promise<Body> {
  // 204 không có thân; Chromium có lúc không trả được thân của response 204 quan sát qua trang: không bao giờ đọc.
  const text = res.status() === 204 ? "" : await res.text();
  let json: unknown = undefined;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: res.status(), text, json, cacheControl: res.headers()["cache-control"] ?? "" };
}
async function send(api: APIRequestContext, method: string, url: string, data?: unknown): Promise<Body> {
  if (data === undefined) return bodyOf(await api.fetch(url, { method }));
  return bodyOf(await api.fetch(url, { method, headers: { "content-type": "application/json" }, data }));
}
/** Thân JSON thô (chuỗi), không qua serialize của Playwright: để gửi thân quá trần byte. */
async function sendRaw(api: APIRequestContext, method: string, url: string, raw: string): Promise<Body> {
  return bodyOf(await api.fetch(url, { method, headers: { "content-type": "application/json" }, data: raw }));
}
function expectStatus(body: Body, status: number, label: string) {
  expect(body.status, `${label}: ${body.text}`).toBe(status);
}
function expectError(body: Body, status: number, json: unknown, label: string) {
  expectStatus(body, status, label);
  expect(body.json, label).toEqual(json);
}
function expectNoPrivate(text: string, label: string) {
  for (const s of PRIVATE) expect(text, `${label} chứa ${s}`).not.toContain(s);
}
/** Mọi khoá ở mọi độ sâu, và mọi lá số kèm khoá của nó. */
function walk(value: unknown, keys: string[] = [], numbers: Array<[string, number]> = [], at = ""): { keys: string[]; numbers: Array<[string, number]> } {
  if (Array.isArray(value)) {
    for (const v of value) walk(v, keys, numbers, at);
  } else if (value !== null && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      keys.push(k);
      walk(v, keys, numbers, k);
    }
  } else if (typeof value === "number") {
    numbers.push([at, value]);
  }
  return { keys, numbers };
}
/**
 * Kiểm cấu trúc một response phía người nhận: không khoá nào gợi tới dữ liệu riêng; lá số chỉ ở `id` (= id bộ), `version`,
 * `projectCount`; userId của chủ không nằm ở lá số `id` nào (trừ khi trùng đúng id bộ; `version`/`projectCount` là bộ đếm, có thể trùng
 * số với userId một cách tình cờ); không chuỗi riêng nào trong thân.
 */
function expectRecipientSafe(body: Body, label: string, ownerUserId: number, ruleSetIds: number[]) {
  const { keys, numbers } = walk(body.json);
  expect(keys.filter((k) => FORBIDDEN_KEY.test(k)), `${label}: khoá cấm`).toEqual([]);
  for (const [k, n] of numbers) {
    expect(["id", "version", "projectCount"], `${label}: lá số ở khoá "${k}"`).toContain(k);
    if (k === "id") expect(ruleSetIds, `${label}: id phải là id bộ`).toContain(n);
    if (k === "id" && n === ownerUserId && !ruleSetIds.includes(n)) throw new Error(`${label}: userId của chủ xuất hiện ở khoá "${k}"`);
  }
  expectNoPrivate(body.text, label);
  expect(body.cacheControl, `${label}: Cache-Control`).toContain("no-store");
}

const summary = (id: number, name: string, active: boolean, version: number | null, savedAt: string | null): RuleSetSummaryDto => ({
  id,
  name,
  active,
  version,
  savedAt,
});
const sharedSummary = (id: number, name: string, version: number, sharedAt: string, projectCount: number): SharedRuleSetSummaryDto => ({
  id,
  name,
  ownerName: MAI,
  version,
  sharedAt,
  projectCount,
});
const SHARED_SUMMARY_KEYS = ["id", "name", "ownerName", "version", "sharedAt", "projectCount"];
const SHARED_DETAIL_KEYS = [...SHARED_SUMMARY_KEYS, "rows", "instruction"];

/** `GET /rule-sets` 200 `{ ruleSets }` (đúng toàn bộ thân, hình dạng 094). */
async function expectSetsApi(api: APIRequestContext, sets: RuleSetSummaryDto[], label: string) {
  const body = await send(api, "GET", SETS_API);
  expectStatus(body, 200, `${label}: GET /rule-sets`);
  expect(body.json, label).toEqual({ ruleSets: sets });
}
/** `GET /rule-sets/:id` 200 `{ ruleSet }` (đúng toàn bộ thân, hình dạng 094). */
async function expectDetailApi(api: APIRequestContext, s: RuleSetSummaryDto & { rows: ProjectMapping[]; instruction: string }, label: string) {
  const body = await send(api, "GET", setApi(s.id));
  expectStatus(body, 200, `${label}: GET /rule-sets/${s.id}`);
  expect(body.json, label).toEqual({ ruleSet: s });
}
/** `GET /rule-sets/:id/share` 200 của chủ: đúng ba khoá. */
async function shareOf(api: APIRequestContext, id: number, label: string): Promise<{ share: RuleSetShareDto | null; outdated: boolean; preview: SharedRuleSetDto | null }> {
  const body = await send(api, "GET", shareApi(id));
  expectStatus(body, 200, `${label}: GET /rule-sets/${id}/share`);
  expect(Object.keys(body.json as object).sort(), label).toEqual(["outdated", "preview", "share"]);
  expect(body.cacheControl, `${label}: Cache-Control`).toContain("no-store");
  return body.json as { share: RuleSetShareDto | null; outdated: boolean; preview: SharedRuleSetDto | null };
}
/** `GET /shared-rule-sets` 200 của người nhận: đúng `{ sharedRuleSets }`, mỗi mục đúng sáu khoá. */
async function sharedListOf(api: APIRequestContext, label: string): Promise<{ body: Body; list: SharedRuleSetSummaryDto[] }> {
  const body = await send(api, "GET", SHARED_API);
  expectStatus(body, 200, `${label}: GET /shared-rule-sets`);
  expect(Object.keys(body.json as object), label).toEqual(["sharedRuleSets"]);
  const list = (body.json as { sharedRuleSets: SharedRuleSetSummaryDto[] }).sharedRuleSets;
  for (const item of list) expect(Object.keys(item).sort(), `${label}: khoá mục danh sách`).toEqual([...SHARED_SUMMARY_KEYS].sort());
  expect(body.cacheControl, `${label}: Cache-Control`).toContain("no-store");
  return { body, list };
}

/** Seed bộ đầu tiên "Bộ rule 1" (đang dùng) phiên bản 2 = RULES_V1 + INSTR_V qua `PUT /rules` (như 094); trả id. */
async function seedSet1(api: APIRequestContext): Promise<number> {
  const v1 = await send(api, "PUT", RULES_API, { baseVersion: null, rows: RULES_V1 });
  expectStatus(v1, 200, "seed Bộ rule 1 phiên bản 1");
  const id = (v1.json as { ruleSet: { id: number } }).ruleSet.id;
  const v2 = await send(api, "PUT", RULES_API, { baseVersion: 1, rows: RULES_V1, instruction: INSTR_V });
  expectStatus(v2, 200, "seed Bộ rule 1 phiên bản 2");
  expect(v2.json).toEqual({ changed: true, ruleSet: { id, version: 2, savedAt: NOW_ISO, rows: RULES_V1 } });
  await expectSetsApi(api, [summary(id, SET1, true, 2, NOW_ISO)], "seed Bộ rule 1");
  return id;
}
/** Tạo bộ trống qua `POST /rule-sets` (094); trả id. */
async function seedEmptySet(api: APIRequestContext, name: string): Promise<number> {
  const body = await send(api, "POST", SETS_API, { name });
  expectStatus(body, 201, `tạo bộ "${name}"`);
  return (body.json as { ruleSet: { id: number } }).ruleSet.id;
}
/** Given "mai đã share": `PUT /rule-sets/:id/share` bằng phiên của mai. */
async function seedShare(api: APIRequestContext, id: number, version: number) {
  const body = await send(api, "PUT", shareApi(id), { version });
  expectStatus(body, 200, `seed share phiên bản ${version}`);
  expect((body.json as { share: RuleSetShareDto }).share.version).toBe(version);
}
/** Given "an đã copy": `POST /shared-rule-sets/:id/copy` bằng phiên của an; trả id bộ mới. */
async function seedCopy(api: APIRequestContext, id: number, version: number, name: string): Promise<number> {
  const body = await send(api, "POST", copyApi(id), { version, name });
  expectStatus(body, 201, `seed copy "${name}"`);
  return (body.json as { ruleSet: { id: number } }).ruleSet.id;
}

/**
 * Dữ liệu riêng của mai (AC-2): Jira Cloud (admin đặt địa chỉ + loại bằng phiên của `adminApi`), kết nối bằng email + API token,
 * một worklog đã log trên Jira, một nháp hôm nay, hai ví dụ sửa của "Bộ rule 1". Trả userId của mai (đọc ở danh sách thành viên).
 */
async function seedMaiPrivate(harness: Harness, adminApi: APIRequestContext, maiApi: APIRequestContext, setId: number): Promise<number> {
  const members = await send(adminApi, "GET", "/api/admin/members");
  expectStatus(members, 200, "GET /api/admin/members");
  const maiUserId = (members.json as { members: Array<{ id: number; username: string }> }).members.find((m) => m.username === MAI)?.id;
  expect(typeof maiUserId, "userId của mai").toBe("number");

  expectStatus(await send(adminApi, "PUT", `${API}/admin/jira`, { baseUrl: CLOUD_URL, flavor: "cloud" }), 200, "seed Jira Cloud");
  await harness.setJiraMyself({ token: T_MAI, cloudUser: { accountId: ACC_MAI, email: EMAIL_MAI, displayName: JIRA_NAME_MAI } });
  expectStatus(await send(maiApi, "PUT", `${API}/connection`, { email: EMAIL_MAI, apiToken: T_MAI }), 200, "seed kết nối Jira của mai");
  await harness.setJiraWorklogs({
    token: T_MAI,
    issues: [
      {
        key: "SMLOG-7",
        summary: WORKLOG_SUMMARY,
        worklogs: [{ author: { accountId: ACC_MAI }, started: "2026-12-10T09:00:00.000+0700", timeSpentSeconds: 3600 }],
      },
    ],
  });
  const draft = await send(maiApi, "PUT", `${DRAFTS_API}/${TODAY}`, {
    baseVersion: 0,
    entries: [{ id: null, logTicket: null, workRef: null, durationMinutes: 30, description: DRAFT_TEXT }],
  });
  expectStatus(draft, 200, "seed nháp của mai");
  const ids = await harness.seedEditExamples(MAI, [
    { ...EX_A, ruleSetId: setId, ruleVersion: 2 },
    { ...EX_B, ruleSetId: setId, ruleVersion: 2 },
  ]);
  expect(ids).toHaveLength(2);
  return maiUserId!;
}

// ---- Tương tác như người dùng ----

const pathOf = (url: string) => new URL(url).pathname;
/** Request ghi (không phải GET) tới route share/copy: `/rule-sets/:id/share`, `/shared-rule-sets…`. */
const isShareWriteReq = (r: Request) => {
  const p = pathOf(r.url());
  return r.method() !== "GET" && ((p.startsWith(`${SETS_API}/`) && p.endsWith("/share")) || p === SHARED_API || p.startsWith(`${SHARED_API}/`));
};
function recordShareWrites(context: BrowserContext): Request[] {
  const seen: Request[] = [];
  context.on("request", (r) => {
    if (isShareWriteReq(r)) seen.push(r);
  });
  return seen;
}
/** Một request đi sau mọi request mà thao tác trước có thể đã gây ra: chờ nó xong rồi mới đếm. */
async function settle(page: Page) {
  await page.evaluate(async () => {
    await fetch("/api/health");
  });
}
/** Làm `action`, chờ response đầu tiên `method path` mà trang gửi; trả thân response (204: không đọc thân) và thân request. */
async function waitFor(page: Page, method: string, path: string, action: () => Promise<unknown>): Promise<{ body: Body; sent: unknown }> {
  const resP = page.waitForResponse((r) => r.request().method() === method && pathOf(r.url()) === path, T10);
  await action();
  const res = await resP;
  let sent: unknown = undefined;
  try {
    sent = res.request().postDataJSON() as unknown;
  } catch {
    sent = undefined;
  }
  return { body: await bodyOf(res), sent };
}
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const urlRe = (pathAndQuery: string) => new RegExp(`${escapeRe(pathAndQuery)}$`);
/** Chữ của một phần tử đúng như DOM (không chuẩn hoá khoảng trắng): instruction có dòng trống. */
const textOf = (loc: Locator) => loc.evaluate((el) => el.textContent ?? "");

// Trang bộ rule (094) + khối Share.
const rulesMain = (page: Page) => page.getByTestId("worklog-rules");
const rowOf = (page: Page, i: number) => page.locator(`[data-testid="worklog-rules-row"][data-index="${i}"]`);
const shareBlock = (page: Page) => page.getByTestId("worklog-rules-share");
const shareOpen = (page: Page) => page.getByTestId("worklog-rules-share-open");
const unshareBtn = (page: Page) => page.getByTestId("worklog-rules-unshare");
const shareDialog = (page: Page) => page.getByTestId("worklog-rules-share-dialog");
const preview = (page: Page) => page.getByTestId("worklog-share-preview");

async function openRules(page: Page, url: string) {
  await page.goto(url);
  await expect(rulesMain(page)).toHaveAttribute("data-state", "ready", T10);
}
async function expectHeader(page: Page, version: number, at: string) {
  await expect(page.getByTestId("worklog-rules-version")).toHaveText(HEADER(version, at), T10);
  await expect(rulesMain(page)).toHaveAttribute("data-version", String(version));
}
/** Các thẻ dự án của form hiện đúng tên dự án và mẫu tham chiếu (chi tiết từng ô đã khoá ở 093). */
async function expectFormRows(page: Page, rows: ProjectMapping[]) {
  await expect(page.getByTestId("worklog-rules-row")).toHaveCount(rows.length, T10);
  for (const [i, m] of rows.entries()) {
    await expect(rowOf(page, i).getByTestId("worklog-rules-project")).toHaveValue(m.project);
    await expect(rowOf(page, i).getByTestId("worklog-rules-patterns")).toHaveValue(m.referencePatterns.join("\n"));
  }
}
/** Khối Share ở trạng thái `state`; câu ghi chú (gồm câu cố định) có ở mọi trạng thái. */
async function expectBlock(page: Page, state: "none" | "shared" | "outdated", status: string) {
  const b = shareBlock(page);
  await expect(b).toHaveAttribute("data-state", state, T10);
  await expect(b.getByRole("heading", { level: 2, name: BLOCK_TITLE, exact: true })).toBeVisible();
  await expect(b.getByTestId("worklog-rules-share-status")).toHaveText(status);
  await expect(b.getByTestId("worklog-rules-share-note")).toHaveText(NOTE_FIXED);
  await expect(b).toContainText(NOTE_INTRO);
  await expect(b.getByTestId("worklog-rules-share-error")).toHaveCount(0);
}
/** Link "Bộ rule được share" ở thanh trên trang rule (GATE 2, làm rõ 1). */
async function expectSharedLink(page: Page) {
  const link = page.getByTestId("worklog-rules-shared-link");
  await expect(link).toHaveText(SHARED_LINK, T10);
  await expect(link).toHaveAttribute("href", SHARED_URL);
}

/**
 * Nội dung chỉ đọc (`SharedRuleSetView`) trong `scope`, testid tiền tố `prefix`: "Phiên bản N", instruction đúng từng ký tự,
 * "Bảng dự án (N dự án)", từng dự án với kiểu, ticket, loại việc, dấu hiệu, mẫu tham chiếu.
 */
async function expectView(scope: Locator, prefix: "worklog-share-preview" | "worklog-shared-detail", version: number, rows: ProjectMapping[], instruction: string) {
  await expect(scope).toContainText(VERSION(version), T10);
  await expect.poll(() => textOf(scope.getByTestId(`${prefix}-instruction`)), T10).toBe(instruction);
  await expect(scope).toContainText(PROJECTS(rows.length));
  await expect(scope.getByTestId(`${prefix}-row`)).toHaveCount(rows.length);
  for (const [i, m] of rows.entries()) {
    const row = scope.locator(`[data-testid="${prefix}-row"][data-index="${i}"]`);
    await expect(row.getByRole("heading", { name: ROW_TITLE(i + 1, m.project), exact: true })).toBeVisible();
    await expect(row).toContainText(KIND_LABEL[m.kind]);
    if (m.defaultLogTicket !== null) await expect(row).toContainText(m.defaultLogTicket);
    for (const w of m.workTypeTickets) await expect(row).toContainText(`${w.workType}: ${w.ticket}`);
    if (m.signals.jiraPrefixes.length > 0) await expect(row).toContainText(`Tiền tố Jira: ${m.signals.jiraPrefixes[0]}`);
    if (m.signals.repos.length > 0) await expect(row).toContainText(`Repo: ${m.signals.repos[0]}`);
    if (m.signals.keywords.length > 0) await expect(row).toContainText(`Từ khoá: ${m.signals.keywords[0]}`);
    for (const p of m.referencePatterns) await expect(row).toContainText(p);
  }
}
/** Hộp xem trước đã tải bản xem trước của bộ `name` phiên bản `version`. */
async function expectPreviewDialog(page: Page, title: string, name: string, version: number, rows: ProjectMapping[], instruction: string) {
  const d = shareDialog(page);
  await expect(d).toBeVisible(T10);
  await expect(d.getByRole("heading", { level: 2, name: title, exact: true })).toBeVisible();
  await expect(d).toContainText(PREVIEW_DESC);
  await expect(page.getByTestId("worklog-share-preview-loading")).toHaveCount(0, T10);
  await expect(preview(page)).toHaveAttribute("role", "region");
  await expect(preview(page)).toHaveAttribute("aria-label", "Nội dung sẽ share");
  await expect(preview(page).getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(page.getByTestId("worklog-share-preview-owner")).toHaveText(OWNER(MAI));
  await expectView(preview(page), "worklog-share-preview", version, rows, instruction);
  const excluded = page.getByTestId("worklog-share-excluded");
  await expect(excluded).toContainText(EXCLUDED_TITLE);
  for (const item of EXCLUDED) await expect(excluded).toContainText(item);
  await expect(page.getByTestId("worklog-rules-share-confirm")).toHaveText(BTN_CONFIRM_SHARE);
  await expect(page.getByTestId("worklog-rules-share-confirm")).toBeEnabled();
  await expect(page.getByTestId("worklog-rules-share-cancel")).toHaveText(BTN_CANCEL);
  await expect(page.getByTestId("worklog-rules-share-conflict")).toHaveCount(0);
}
/** Bấm nút mở hộp (luôn `refetch` `GET …/share`, GATE 2 làm rõ 5); trả thân response GET đó. */
async function openPreview(page: Page, id: number): Promise<Body> {
  const { body } = await waitFor(page, "GET", shareApi(id), () => shareOpen(page).click());
  expectStatus(body, 200, "GET /rule-sets/:id/share khi mở hộp");
  return body;
}

// Trang "Bộ rule được share".
const sharedMain = (page: Page) => page.getByTestId("worklog-shared-rules");
const cards = (page: Page) => page.getByTestId("worklog-shared-rule");
const cardOf = (page: Page, id: number) => page.locator(`[data-testid="worklog-shared-rule"][data-id="${id}"]`);
const detail = (page: Page) => page.getByTestId("worklog-shared-detail");
const copyDialog = (page: Page) => page.getByTestId("worklog-shared-copy-dialog");
const copyName = (page: Page) => page.getByTestId("worklog-shared-copy-name");
const copyConfirm = (page: Page) => page.getByTestId("worklog-shared-copy-confirm");
const copyError = (page: Page) => page.getByTestId("worklog-shared-copy-error");

async function openShared(page: Page, url: string) {
  await page.goto(url);
  await expect(sharedMain(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(page.getByRole("heading", { level: 1, name: PAGE_TITLE, exact: true })).toBeVisible();
  await expect(page.getByTestId("worklog-shared-mine-link")).toHaveText(MINE_LINK);
  await expect(page.getByTestId("worklog-shared-mine-link")).toHaveAttribute("href", RULES_URL);
}
/** Câu giới thiệu hai đoạn (có ở danh sách và chi tiết). */
async function expectSharedNote(page: Page) {
  const note = page.getByTestId("worklog-shared-note");
  await expect(note).toContainText(SHARED_NOTE_1);
  await expect(note).toContainText(SHARED_NOTE_2);
}
async function expectEmptyList(page: Page) {
  await expect(page.getByTestId("worklog-shared-empty")).toHaveText(SHARED_EMPTY, T10);
  await expect(cards(page)).toHaveCount(0);
  await expectSharedNote(page);
}
/** Thẻ của bộ `id` trên danh sách. */
async function expectCard(page: Page, id: number, name: string, version: number, at: string, projects: number) {
  const c = cardOf(page, id);
  await expect(c).toBeVisible(T10);
  await expect(c.getByRole("heading", { level: 2, name, exact: true })).toBeVisible();
  await expect(c.getByTestId("worklog-shared-rule-owner")).toHaveText(CARD_OWNER(MAI));
  await expect(c).toContainText(CARD_META(version, at, projects));
  await expect(c.getByTestId("worklog-shared-rule-view")).toHaveText(BTN_VIEW);
  await expect(c.getByTestId("worklog-shared-rule-view")).toHaveAttribute("aria-label", `Xem ${name} của ${MAI}`);
  await expect(c.getByTestId("worklog-shared-rule-copy")).toHaveText(BTN_COPY);
  await expect(c.getByTestId("worklog-shared-rule-copy")).toHaveAttribute("aria-label", `Copy ${name} của ${MAI} về bộ của tôi`);
}
/** Chi tiết `?set=<id>` hiện bộ `name` phiên bản `version`. */
async function expectDetail(page: Page, id: number, name: string, version: number, at: string, rows: ProjectMapping[], instruction: string) {
  const d = detail(page);
  await expect(d).toHaveAttribute("data-id", String(id), T10);
  await expect(d).toHaveAttribute("data-version", String(version), T10);
  await expect(d.getByRole("heading", { level: 2, name, exact: true })).toBeVisible();
  await expect(d.getByTestId("worklog-shared-detail-owner")).toHaveText(OWNER(MAI));
  await expect(d).toContainText(DETAIL_META(version, at, rows.length));
  await expect(d.getByTestId("worklog-shared-rule-copy")).toHaveText(BTN_COPY);
  await expectView(d, "worklog-shared-detail", version, rows, instruction);
  await expect(page.getByTestId("worklog-shared-gone")).toHaveCount(0);
}
async function expectGone(page: Page) {
  const g = page.getByTestId("worklog-shared-gone");
  await expect(g).toBeVisible(T10);
  await expect(g).toContainText(GONE_TITLE);
  await expect(g).toContainText(GONE_BODY);
  await expect(detail(page)).toHaveCount(0);
}
/** Hộp Copy mở với ô tên `name` (gợi ý), bộ `shareName` phiên bản `version`. */
async function expectCopyDialog(page: Page, shareName: string, version: number, name: string) {
  const d = copyDialog(page);
  await expect(d).toBeVisible(T10);
  await expect(d.getByRole("heading", { level: 2, name: COPY_TITLE(shareName), exact: true })).toBeVisible();
  await expect(d).toContainText(COPY_DESC(version, MAI));
  await expect(d).toContainText(COPY_ACTIVE_NOTE);
  await expect(copyName(page)).toHaveValue(name, T10);
  await expect(copyConfirm(page)).toHaveText(BTN_COPY_CONFIRM);
  await expect(copyConfirm(page)).toBeEnabled();
  await expect(page.getByTestId("worklog-shared-copy-cancel")).toHaveText(BTN_CANCEL);
  await expect(copyError(page)).toHaveCount(0);
  await expect(page.getByTestId("worklog-shared-copy-name-error")).toHaveCount(0);
}
const clickCopy = (page: Page, id: number) => waitFor(page, "POST", copyApi(id), () => copyConfirm(page).click());
/** HTML trang (cả thuộc tính), URL và storage không chứa dữ liệu riêng của chủ. */
async function expectPageNoPrivate(page: Page, label: string) {
  expectNoPrivate(await page.content(), `${label} (HTML)`);
  expectNoPrivate(page.url(), `${label} (URL)`);
  const storage = await page.evaluate(() => JSON.stringify({ l: Object.entries(window.localStorage), s: Object.entries(window.sessionStorage) }));
  expectNoPrivate(storage, `${label} (storage)`);
}

// ---------------------------------------------------------------------------

test("AC-1 Chủ xem trước rồi share đúng phiên bản đã lưu", async ({ page, context, baseURL, harness }) => {
  await standard(harness);
  await actAs(harness, context, baseURL!, MAI);
  const api = page.request;
  const id = await seedSet1(api);
  expect((await shareOf(api, id, "trước khi share")).share).toBeNull();

  const writes = recordShareWrites(context);
  await openRules(page, RULES_URL);
  await expectHeader(page, 2, AT_10);
  await expectSharedLink(page);
  await expectBlock(page, "none", STATUS_NONE);
  await expect(shareOpen(page)).toHaveText(BTN_SHARE);
  await expect(shareOpen(page)).toBeEnabled();
  await expect(shareOpen(page)).toHaveAttribute("aria-haspopup", "dialog");
  await expect(unshareBtn(page)).toHaveCount(0);
  await expect(page.getByTestId("worklog-rules-share-hint")).toHaveCount(0);
  await expect(page.getByTestId("worklog-rules-share-outdated")).toHaveCount(0);
  await settle(page);
  expect(writes, "tải trang rule không gửi request ghi nào tới route share").toHaveLength(0);

  // Mở hộp: bản xem trước là đúng `preview` của GET /rule-sets/{id}/share (DTO người khác sẽ thấy nếu share ngay).
  const got = await openPreview(page, id);
  const expectedPreview: SharedRuleSetDto = { ...sharedSummary(id, SET1, 2, NOW_ISO, 2), rows: RULES_V1, instruction: INSTR_V };
  expect(got.json).toEqual({ share: null, outdated: false, preview: expectedPreview });
  expect(Object.keys((got.json as { preview: object }).preview).sort()).toEqual([...SHARED_DETAIL_KEYS].sort());
  await expectPreviewDialog(page, PREVIEW_TITLE, SET1, 2, RULES_V1, INSTR_V);
  await expect(page.getByTestId("worklog-rules-share-cancel")).toBeFocused();

  // Huỷ: không gửi gì, focus về nút mở, chưa share.
  await page.getByTestId("worklog-rules-share-cancel").click();
  await expect(shareDialog(page)).toHaveCount(0, T10);
  await expect(shareOpen(page)).toBeFocused();
  await settle(page);
  expect(writes, "Huỷ không gửi request ghi").toHaveLength(0);
  expect((await shareOf(api, id, "sau Huỷ")).share).toBeNull();
  await expectBlock(page, "none", STATUS_NONE);

  // Mở lại và Share: PUT { version: 2 }.
  await openPreview(page, id);
  await expectPreviewDialog(page, PREVIEW_TITLE, SET1, 2, RULES_V1, INSTR_V);
  const put = await waitFor(page, "PUT", shareApi(id), () => page.getByTestId("worklog-rules-share-confirm").click());
  expect(put.sent).toEqual({ version: 2 });
  expectError(put.body, 200, { changed: true, share: { version: 2, name: SET1, sharedAt: NOW_ISO } }, "PUT /share");
  expect(writes.map((r) => `${r.method()} ${pathOf(r.url())}`), "đúng một request ghi").toEqual([`PUT ${shareApi(id)}`]);
  await expect(shareDialog(page)).toHaveCount(0, T10);
  await expectBlock(page, "shared", STATUS_SHARED(2, SET1, AT_10));
  await expect(unshareBtn(page)).toHaveText(BTN_UNSHARE);
  await expect(unshareBtn(page)).toBeEnabled();
  await expect(unshareBtn(page)).toBeFocused();
  await expect(shareOpen(page)).toHaveCount(0);
  await expect(page.getByTestId("worklog-rules-share-outdated")).toHaveCount(0);

  const after = await shareOf(api, id, "sau khi share");
  expect(after).toEqual({ share: { version: 2, name: SET1, sharedAt: NOW_ISO }, outdated: false, preview: expectedPreview });

  // DTO bộ của 094 giữ nguyên hình dạng (không khoá share).
  await expectSetsApi(api, [summary(id, SET1, true, 2, NOW_ISO)], "sau khi share");
  await expectDetailApi(api, { ...summary(id, SET1, true, 2, NOW_ISO), rows: RULES_V1, instruction: INSTR_V }, "sau khi share");
  const rulesBody = await send(api, "GET", RULES_API);
  expect(rulesBody.json).toEqual({ ruleSet: { id, version: 2, savedAt: NOW_ISO, rows: RULES_V1 } });

  // Share lại đúng phiên bản và tên: không ghi, giờ share giữ nguyên.
  await harness.setClock(LATER);
  expectError(await send(api, "PUT", shareApi(id), { version: 2 }), 200, { changed: false, share: { version: 2, name: SET1, sharedAt: NOW_ISO } }, "PUT /share lặp lại");

  // Thân sai: khoá lạ, phiên bản không phải số nguyên dương, quá trần byte, có query → 400 invalid_input; bản share không đổi.
  for (const [label, data] of [
    ["khoá lạ", { version: 2, name: "Khác" }],
    ["version 0", { version: 0 }],
    ["version chuỗi", { version: "2" }],
    ["version thập phân", { version: 2.5 }],
    ["thiếu version", {}],
  ] as const) {
    expectError(await send(api, "PUT", shareApi(id), data), 400, { error: "invalid_input" }, `PUT /share ${label}`);
  }
  const huge = `{"version":2,"pad":"${"x".repeat(64 * 1024)}"}`;
  expectError(await sendRaw(api, "PUT", shareApi(id), huge), 400, { error: "invalid_input" }, "PUT /share quá trần byte");
  expectError(await send(api, "GET", `${shareApi(id)}?x=1`), 400, { error: "invalid_input" }, "GET /share có query");
  expectError(await send(api, "GET", `${SETS_API}/abc/share`), 400, { error: "invalid_input" }, "GET /share id sai");
  expect((await shareOf(api, id, "sau thân sai")).share).toEqual({ version: 2, name: SET1, sharedAt: NOW_ISO });
});

test("AC-2 Member khác thấy danh sách và chi tiết, không thấy dữ liệu riêng của chủ", async ({ page, browser, baseURL, harness }) => {
  await standard(harness);
  await createMember(harness, KHACH, TRANSLATOR_ONLY);
  const mai = await pageAs(browser, harness, baseURL!, MAI);
  const id = await seedSet1(mai.page.request);
  // `page` mang phiên admin mặc định: đặt Jira Cloud, đọc userId của mai.
  const maiUserId = await seedMaiPrivate(harness, page.request, mai.page.request, id);
  await seedShare(mai.page.request, id, 2);

  const an = await pageAs(browser, harness, baseURL!, AN);
  const anApi = an.page.request;
  await expectSetsApi(anApi, [], "an chưa có bộ nào");

  // Danh sách: đúng một mục.
  await openShared(an.page, SHARED_URL);
  await expectSharedNote(an.page);
  await expect(cards(an.page)).toHaveCount(1, T10);
  await expectCard(an.page, id, SET1, 2, AT_10, 2);
  await expect(an.page.getByTestId("worklog-shared-empty")).toHaveCount(0);
  await expect(an.page.getByRole("list", { name: "Bộ rule được share", exact: true })).toBeVisible();
  const { body: listBody, list } = await sharedListOf(anApi, "an");
  expect(list).toEqual([sharedSummary(id, SET1, 2, NOW_ISO, 2)]);
  expectRecipientSafe(listBody, "GET /shared-rule-sets của an", maiUserId, [id]);
  await expectPageNoPrivate(an.page, "danh sách của an");

  // Xem: chi tiết `?set=<id>` đúng phiên bản 2.
  await cardOf(an.page, id).getByTestId("worklog-shared-rule-view").click();
  await expect(an.page).toHaveURL(urlRe(sharedUrl(id)), T10);
  await expect(sharedMain(an.page)).toHaveAttribute("data-state", "ready", T10);
  await expectDetail(an.page, id, SET1, 2, AT_10, RULES_V1, INSTR_V);
  await expectSharedNote(an.page);
  const detailBody = await send(anApi, "GET", sharedApi(id));
  expectStatus(detailBody, 200, "an GET /shared-rule-sets/:id");
  expect(detailBody.json).toEqual({ sharedRuleSet: { ...sharedSummary(id, SET1, 2, NOW_ISO, 2), rows: RULES_V1, instruction: INSTR_V } });
  expect(Object.keys(detailBody.json as object)).toEqual(["sharedRuleSet"]);
  expect(Object.keys((detailBody.json as { sharedRuleSet: object }).sharedRuleSet).sort()).toEqual([...SHARED_DETAIL_KEYS].sort());
  expectRecipientSafe(detailBody, "GET /shared-rule-sets/:id của an", maiUserId, [id]);
  await expectPageNoPrivate(an.page, "chi tiết của an");

  // Bản xem trước của chủ cũng không mang dữ liệu riêng.
  const ownerView = await send(mai.page.request, "GET", shareApi(id));
  expectStatus(ownerView, 200, "mai GET /share");
  expectNoPrivate(ownerView.text, "mai GET /share");

  // mai: danh sách trống (không có bộ của chính mình); chi tiết bộ của mình 404.
  await openShared(mai.page, SHARED_URL);
  await expectEmptyList(mai.page);
  const { list: maiList } = await sharedListOf(mai.page.request, "mai");
  expect(maiList).toEqual([]);
  expectError(await send(mai.page.request, "GET", sharedApi(id)), 404, { error: "not_found" }, "mai GET bộ share của chính mình");
  await mai.page.goto(sharedUrl(id));
  await expectGone(mai.page);

  // Bộ không share / danh sách có query.
  expectError(await send(anApi, "GET", sharedApi(id + 1000)), 404, { error: "not_found" }, "an GET bộ không có");
  expectError(await send(anApi, "GET", `${SHARED_API}?q=1`), 400, { error: "invalid_input" }, "an GET danh sách có query");

  // khach (không được cấp tool): 403 ở API, trang không vào được.
  const khach = await pageAs(browser, harness, baseURL!, KHACH);
  const kApi = khach.page.request;
  for (const [label, r] of [
    ["GET /shared-rule-sets", await send(kApi, "GET", SHARED_API)],
    ["GET /shared-rule-sets/:id", await send(kApi, "GET", sharedApi(id))],
    ["POST /shared-rule-sets/:id/copy", await send(kApi, "POST", copyApi(id), { version: 2, name: "Của khách" })],
  ] as const) {
    expectError(r, 403, { error: "forbidden" }, `khach ${label}`);
    expectNoPrivate(r.text, `khach ${label}`);
    expect(r.text, `khach ${label}`).not.toContain(SET1);
  }
  await khach.page.goto(SHARED_URL);
  const noAccess = khach.page.getByTestId("no-access-page");
  await expect(noAccess).toBeVisible(T10);
  await expect(noAccess).toHaveAttribute("data-tool", TOOL);
  await expect(noAccess).toHaveAttribute("data-reason", "tool");
  await expect(khach.page).toHaveURL(urlRe(SHARED_URL));
  await expect(sharedMain(khach.page)).toHaveCount(0);
  await expect(khach.page.getByTestId("worklog-shared-rule")).toHaveCount(0);

  await khach.ctx.close();
  await an.ctx.close();
  await mai.ctx.close();
});

test("AC-3 Copy tạo bộ mới độc lập của người copy", async ({ browser, baseURL, harness }) => {
  await standard(harness);
  const mai = await pageAs(browser, harness, baseURL!, MAI);
  const maiApi = mai.page.request;
  const id = await seedSet1(maiApi);
  await seedShare(maiApi, id, 2);
  const an = await pageAs(browser, harness, baseURL!, AN);
  const anApi = an.page.request;
  await expectSetsApi(anApi, [], "an chưa có bộ nào");

  // Chi tiết → "Copy về bộ của tôi…": ô tên gợi ý đúng tên bản share.
  await openShared(an.page, sharedUrl(id));
  await expectDetail(an.page, id, SET1, 2, AT_10, RULES_V1, INSTR_V);
  await detail(an.page).getByTestId("worklog-shared-rule-copy").click();
  await expectCopyDialog(an.page, SET1, 2, SET1);
  await expect(copyName(an.page)).toBeFocused();

  const first = await clickCopy(an.page, id);
  expect(first.sent).toEqual({ version: 2, name: SET1 });
  expectStatus(first.body, 201, "POST copy");
  const newId = (first.body.json as { ruleSet: { id: number } }).ruleSet.id;
  expect(newId).not.toBe(id);
  expect(first.body.json).toEqual({ ruleSet: summary(newId, SET1, true, 1, NOW_ISO) });

  // Trang rule của bộ mới: phiên bản 1, bảng RULES_V1, instruction INSTR_V; an không có ví dụ nào ở bộ mới.
  await expect(an.page).toHaveURL(urlRe(setUrl(newId)), T10);
  await expect(rulesMain(an.page)).toHaveAttribute("data-state", "ready", T10);
  await expect(rulesMain(an.page)).toHaveAttribute("data-set-id", String(newId));
  await expect(rulesMain(an.page)).toHaveAttribute("data-active", "true");
  await expectHeader(an.page, 1, AT_10);
  await expectFormRows(an.page, RULES_V1);
  await expect(an.page.getByTestId("worklog-rules-instruction")).toHaveValue(INSTR_V);
  await expectBlock(an.page, "none", STATUS_NONE);
  await expectDetailApi(anApi, { ...summary(newId, SET1, true, 1, NOW_ISO), rows: RULES_V1, instruction: INSTR_V }, "bộ copy của an");
  const examples = await send(anApi, "GET", `${EXAMPLES_API}?ruleSetId=${newId}`);
  expectStatus(examples, 200, "an GET /edit-examples bộ copy");
  expect((examples.json as { examples: unknown[] }).examples).toEqual([]);

  // an sửa tên một dự án rồi Lưu: bộ của an lên phiên bản 2; bộ và bản share của mai không đổi.
  const renamed = "Sao Mai của An";
  await rowOf(an.page, 0).getByTestId("worklog-rules-project").fill(renamed);
  const saved = await waitFor(an.page, "PUT", RULES_API, () => an.page.getByTestId("worklog-rules-save").click());
  expectStatus(saved.body, 200, "an PUT /rules");
  const anRows: ProjectMapping[] = [{ ...RULES_V1[0]!, project: renamed }, RULES_V1[1]!];
  expect(saved.body.json).toEqual({ changed: true, ruleSet: { id: newId, version: 2, savedAt: NOW_ISO, rows: anRows } });
  await expect(an.page.getByTestId("worklog-rules-saved")).toHaveText(SAVED(2), T10);
  await expectDetailApi(maiApi, { ...summary(id, SET1, true, 2, NOW_ISO), rows: RULES_V1, instruction: INSTR_V }, "bộ của mai sau khi an sửa");
  expect(await shareOf(maiApi, id, "bản share sau khi an sửa")).toMatchObject({ share: { version: 2, name: SET1, sharedAt: NOW_ISO }, outdated: false });
  const stillShared = await send(anApi, "GET", sharedApi(id));
  expect(stillShared.json).toEqual({ sharedRuleSet: { ...sharedSummary(id, SET1, 2, NOW_ISO, 2), rows: RULES_V1, instruction: INSTR_V } });

  // Copy lần nữa từ danh sách: tên gợi ý "Bộ rule 1 (copy)", thành bộ thứ hai, không phải bộ đang dùng.
  await openShared(an.page, SHARED_URL);
  await expectCard(an.page, id, SET1, 2, AT_10, 2);
  await cardOf(an.page, id).getByTestId("worklog-shared-rule-copy").click();
  await expectCopyDialog(an.page, SET1, 2, SET1_COPY);
  const second = await clickCopy(an.page, id);
  expect(second.sent).toEqual({ version: 2, name: SET1_COPY });
  expectStatus(second.body, 201, "POST copy lần 2");
  const secondId = (second.body.json as { ruleSet: { id: number } }).ruleSet.id;
  expect(second.body.json).toEqual({ ruleSet: summary(secondId, SET1_COPY, false, 1, NOW_ISO) });
  await expect(an.page).toHaveURL(urlRe(setUrl(secondId)), T10);
  await expect(rulesMain(an.page)).toHaveAttribute("data-active", "false", T10);
  await expectSetsApi(anApi, [summary(newId, SET1, true, 2, NOW_ISO), summary(secondId, SET1_COPY, false, 1, NOW_ISO)], "an có hai bộ");

  // Lỗi qua API: trùng tên (khác hoa thường), tên rỗng, khoá lạ, sai version, quá trần byte → không tạo bộ.
  expectError(await send(anApi, "POST", copyApi(id), { version: 2, name: "bộ rule 1" }), 409, { error: "duplicate_name" }, "copy trùng tên");
  expectError(await send(anApi, "POST", copyApi(id), { version: 2, name: "" }), 400, { error: "invalid_name", code: "required" }, "copy tên rỗng");
  for (const [label, data] of [
    ["khoá lạ", { version: 2, name: "Bộ khác", from: id }],
    ["thiếu name", { version: 2 }],
    ["thiếu version", { name: "Bộ khác" }],
    ["version 0", { version: 0, name: "Bộ khác" }],
    ["version chuỗi", { version: "2", name: "Bộ khác" }],
  ] as const) {
    expectError(await send(anApi, "POST", copyApi(id), data), 400, { error: "invalid_input" }, `copy ${label}`);
  }
  const huge = `{"version":2,"name":"Bộ khác","pad":"${"x".repeat(64 * 1024)}"}`;
  expectError(await sendRaw(anApi, "POST", copyApi(id), huge), 400, { error: "invalid_input" }, "copy quá trần byte");
  await expectSetsApi(anApi, [summary(newId, SET1, true, 2, NOW_ISO), summary(secondId, SET1_COPY, false, 1, NOW_ISO)], "lỗi không tạo bộ");
  // Bộ của mai vẫn đúng một bộ, không biết ai đã copy.
  await expectSetsApi(maiApi, [summary(id, SET1, true, 2, NOW_ISO)], "mai sau các lần copy");

  await an.ctx.close();
  await mai.ctx.close();
});

test("AC-4 Bản share ghim phiên bản; chủ cập nhật sau khi xem trước", async ({ page, context, browser, baseURL, harness }) => {
  await standard(harness);
  await actAs(harness, context, baseURL!, MAI);
  const maiApi = page.request;
  const id = await seedSet1(maiApi);
  await seedShare(maiApi, id, 2);
  const an = await pageAs(browser, harness, baseURL!, AN);
  const anApi = an.page.request;
  await openShared(an.page, sharedUrl(id));
  await expectDetail(an.page, id, SET1, 2, AT_10, RULES_V1, INSTR_V);

  // mai đổi instruction rồi Lưu (phiên bản 3), rồi đổi tên bộ thành "Sao Mai".
  await openRules(page, setUrl(id));
  await expectBlock(page, "shared", STATUS_SHARED(2, SET1, AT_10));
  await page.getByTestId("worklog-rules-instruction").fill(INSTR_V3);
  const save = await waitFor(page, "PUT", RULES_API, () => page.getByTestId("worklog-rules-save").click());
  expectStatus(save.body, 200, "mai lưu phiên bản 3");
  await expect(page.getByTestId("worklog-rules-saved")).toHaveText(SAVED(3), T10);
  await page.getByTestId("worklog-rules-set-rename").click();
  await page.getByTestId("worklog-rules-set-name-input").fill(SAO_MAI);
  const rename = await waitFor(page, "PATCH", setApi(id), () => page.getByTestId("worklog-rules-set-dialog-confirm").click());
  expectError(rename.body, 200, { ruleSet: summary(id, SAO_MAI, true, 3, NOW_ISO) }, "mai đổi tên");

  // Khối Share: bản share cũ (phiên bản và tên).
  await expectBlock(page, "outdated", STATUS_SHARED(2, SET1, AT_10));
  await expect(page.getByTestId("worklog-rules-share-outdated")).toHaveText(OUTDATED_BOTH(2, SET1));
  await expect(page.getByTestId("worklog-rules-share-outdated")).toContainText("người khác vẫn thấy phiên bản 2");
  await expect(shareOpen(page)).toHaveText(BTN_UPDATE);
  await expect(shareOpen(page)).toBeEnabled();
  await expect(unshareBtn(page)).toBeEnabled();
  expect(await shareOf(maiApi, id, "outdated")).toMatchObject({ share: { version: 2, name: SET1, sharedAt: NOW_ISO }, outdated: true });

  // an vẫn thấy tên "Bộ rule 1", phiên bản 2, instruction INSTR_V.
  const pinned = await send(anApi, "GET", sharedApi(id));
  expect(pinned.json).toEqual({ sharedRuleSet: { ...sharedSummary(id, SET1, 2, NOW_ISO, 2), rows: RULES_V1, instruction: INSTR_V } });
  expect(pinned.text).not.toContain(INSTR_V3);
  expect((await sharedListOf(anApi, "an khi outdated")).list).toEqual([sharedSummary(id, SET1, 2, NOW_ISO, 2)]);

  // "Cập nhật bản share…" lúc 11:30: hộp xem trước bản mới (Sao Mai, phiên bản 3), Share.
  await harness.setClock(LATER);
  const got = await openPreview(page, id);
  expect((got.json as { preview: SharedRuleSetDto }).preview).toMatchObject({ id, name: SAO_MAI, ownerName: MAI, version: 3, projectCount: 2, rows: RULES_V1, instruction: INSTR_V3 });
  await expectPreviewDialog(page, PREVIEW_TITLE_UPDATE, SAO_MAI, 3, RULES_V1, INSTR_V3);
  const put = await waitFor(page, "PUT", shareApi(id), () => page.getByTestId("worklog-rules-share-confirm").click());
  expect(put.sent).toEqual({ version: 3 });
  expectError(put.body, 200, { changed: true, share: { version: 3, name: SAO_MAI, sharedAt: LATER_ISO } }, "PUT /share phiên bản 3");
  await expect(shareDialog(page)).toHaveCount(0, T10);
  await expectBlock(page, "shared", STATUS_SHARED(3, SAO_MAI, AT_1130));
  await expect(page.getByTestId("worklog-rules-share-outdated")).toHaveCount(0);
  await expect(unshareBtn(page)).toBeFocused();

  // an (trang chi tiết cũ, phiên bản 2) bấm Copy: 409 share_changed, hộp giữ mở, chi tiết tải lại phiên bản 3, an không có bộ mới.
  await expect(detail(an.page)).toHaveAttribute("data-version", "2");
  await detail(an.page).getByTestId("worklog-shared-rule-copy").click();
  await expectCopyDialog(an.page, SET1, 2, SET1);
  const stale = await clickCopy(an.page, id);
  expect(stale.sent).toEqual({ version: 2, name: SET1 });
  expectError(stale.body, 409, { error: "share_changed", current: { version: 3, name: SAO_MAI, sharedAt: LATER_ISO } }, "copy bản cũ");
  await expect(copyError(an.page)).toHaveAttribute("data-error", "share_changed", T10);
  await expect(copyError(an.page)).toHaveText(COPY_SHARE_CHANGED);
  await expect(copyDialog(an.page)).toBeVisible();
  await expect(copyConfirm(an.page)).toBeDisabled();
  await expect(an.page.getByTestId("worklog-shared-copy-cancel")).toHaveText(BTN_CLOSE);
  await expect(detail(an.page)).toHaveAttribute("data-version", "3", T10);
  await expectSetsApi(anApi, [], "an không có bộ mới");

  // Đóng hộp: chi tiết hiện bản mới.
  await an.page.getByTestId("worklog-shared-copy-cancel").click();
  await expect(copyDialog(an.page)).toHaveCount(0, T10);
  await expectDetail(an.page, id, SAO_MAI, 3, AT_1130, RULES_V1, INSTR_V3);

  // Share lại phiên bản cũ: 409 version_conflict với phiên bản hiện hành 3.
  expectError(await send(maiApi, "PUT", shareApi(id), { version: 2 }), 409, { error: "version_conflict", current: { version: 3, savedAt: NOW_ISO } }, "PUT /share phiên bản cũ");
  expect((await shareOf(maiApi, id, "sau conflict")).share).toEqual({ version: 3, name: SAO_MAI, sharedAt: LATER_ISO });

  await an.ctx.close();
});

test("AC-5 Tắt share không thu hồi bản đã copy", async ({ page, context, browser, baseURL, harness }) => {
  await standard(harness);
  await actAs(harness, context, baseURL!, MAI);
  const maiApi = page.request;
  const id = await seedSet1(maiApi);
  await seedShare(maiApi, id, 2);
  const an = await pageAs(browser, harness, baseURL!, AN);
  const anApi = an.page.request;
  const copyId = await seedCopy(anApi, id, 2, SET1);
  const copyDetail = { ...summary(copyId, SET1, true, 1, NOW_ISO), rows: RULES_V1, instruction: INSTR_V };
  await expectDetailApi(anApi, copyDetail, "bộ copy của an");
  // an đang mở chi tiết bộ được share.
  await openShared(an.page, sharedUrl(id));
  await expectDetail(an.page, id, SET1, 2, AT_10, RULES_V1, INSTR_V);

  // mai bấm "Tắt share": không hộp xác nhận; DELETE 204 (chỉ đọc mã); khối về none, focus nút share.
  await openRules(page, setUrl(id));
  await expectBlock(page, "shared", STATUS_SHARED(2, SET1, AT_10));
  const resP = page.waitForResponse((r) => r.request().method() === "DELETE" && pathOf(r.url()) === shareApi(id), T10);
  await unshareBtn(page).click();
  const del = await resP;
  expect(del.status(), "DELETE /share").toBe(204);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expectBlock(page, "none", STATUS_NONE);
  await expect(shareOpen(page)).toHaveText(BTN_SHARE);
  await expect(shareOpen(page)).toBeFocused();
  await expect(unshareBtn(page)).toHaveCount(0);
  expect((await shareOf(maiApi, id, "sau tắt share")).share).toBeNull();
  // Gọi lại vẫn 204 (idempotent), không thân cũng như thân `{}`.
  expectStatus(await send(maiApi, "DELETE", shareApi(id)), 204, "DELETE /share lần 2");
  expectStatus(await send(maiApi, "DELETE", shareApi(id), {}), 204, "DELETE /share thân {}");

  // Phía an: danh sách trống, chi tiết và copy 404; bộ copy còn nguyên.
  expect((await sharedListOf(anApi, "an sau tắt share")).list).toEqual([]);
  expectError(await send(anApi, "GET", sharedApi(id)), 404, { error: "not_found" }, "an GET sau tắt share");
  expectError(await send(anApi, "POST", copyApi(id), { version: 2, name: "Bản nữa" }), 404, { error: "not_found" }, "an copy sau tắt share");
  await expectDetailApi(anApi, copyDetail, "bộ copy của an sau tắt share");
  await expectSetsApi(anApi, [summary(copyId, SET1, true, 1, NOW_ISO)], "an vẫn một bộ");

  // an (trang chi tiết cũ) bấm Copy: hộp đóng, trang báo "Bộ này không còn được share".
  await expect(detail(an.page)).toHaveAttribute("data-version", "2");
  await detail(an.page).getByTestId("worklog-shared-rule-copy").click();
  await expectCopyDialog(an.page, SET1, 2, SET1_COPY);
  const gone = await clickCopy(an.page, id);
  expectError(gone.body, 404, { error: "not_found" }, "copy qua trang sau tắt share");
  await expect(copyDialog(an.page)).toHaveCount(0, T10);
  await expectGone(an.page);
  await expectSetsApi(anApi, [summary(copyId, SET1, true, 1, NOW_ISO)], "an không có bộ mới");

  // Danh sách tải lại trống, câu giới thiệu nói bản copy vẫn giữ.
  await openShared(an.page, SHARED_URL);
  await expectEmptyList(an.page);
  await expect(an.page.getByTestId("worklog-shared-note")).toContainText("vẫn giữ nguyên khi người share tắt share hay xoá bộ");

  await an.ctx.close();
});

test("AC-6 Xoá bộ đã share, điều kiện share, quyền của chủ", async ({ page, context, browser, baseURL, harness }) => {
  await standard(harness);
  await actAs(harness, context, baseURL!, MAI);
  const maiApi = page.request;
  const id = await seedSet1(maiApi);
  await seedShare(maiApi, id, 2);
  const sideId = await seedEmptySet(maiApi, SET_SIDE);
  const an = await pageAs(browser, harness, baseURL!, AN);
  const anApi = an.page.request;
  const copyId = await seedCopy(anApi, id, 2, SET1);
  const copyDetail = { ...summary(copyId, SET1, true, 1, NOW_ISO), rows: RULES_V1, instruction: INSTR_V };

  // "Bộ phụ" chưa lưu lần nào: nút share vô hiệu + lý do; API 409 version_conflict current null.
  const writes = recordShareWrites(context);
  await openRules(page, setUrl(sideId));
  await expectBlock(page, "none", STATUS_NONE);
  await expect(shareOpen(page)).toHaveText(BTN_SHARE);
  await expect(shareOpen(page)).toBeDisabled();
  await expect(page.getByTestId("worklog-rules-share-hint")).toHaveText(HINT_NO_VERSION);
  expectError(await send(maiApi, "PUT", shareApi(sideId), { version: 1 }), 409, { error: "version_conflict", current: null }, "share bộ chưa lưu");
  expect(await shareOf(maiApi, sideId, "Bộ phụ")).toEqual({ share: null, outdated: false, preview: null });

  // "Bộ rule 1" với form bẩn: "Tắt share" bấm được; "Cập nhật bản share…" vô hiệu kèm lý do form bẩn.
  await openRules(page, setUrl(id));
  await expectBlock(page, "shared", STATUS_SHARED(2, SET1, AT_10));
  await expect(shareOpen(page)).toHaveCount(0);
  await rowOf(page, 1).getByTestId("worklog-rules-project").fill("Core API mới");
  await expect(rulesMain(page)).toHaveAttribute("data-dirty", "true", T10);
  await expect(shareBlock(page)).toHaveAttribute("data-state", "shared");
  await expect(unshareBtn(page)).toBeEnabled();
  await expect(shareOpen(page)).toHaveText(BTN_UPDATE, T10);
  await expect(shareOpen(page)).toBeDisabled();
  await expect(page.getByTestId("worklog-rules-share-hint")).toHaveText(HINT_DIRTY);
  await settle(page);
  expect(writes, "mở trang, sửa form: không request ghi nào tới route share").toHaveLength(0);

  // an không đọc, share hay tắt share bộ của mai.
  for (const [label, r] of [
    ["GET", await send(anApi, "GET", shareApi(id))],
    ["PUT", await send(anApi, "PUT", shareApi(id), { version: 2 })],
    ["DELETE", await send(anApi, "DELETE", shareApi(id))],
  ] as const) {
    expectError(r, 404, { error: "not_found" }, `an ${label} /rule-sets/{id của mai}/share`);
    expect(r.text, `an ${label}`).not.toContain(INSTR_V);
  }
  expect((await shareOf(maiApi, id, "sau thao tác của an")).share).toEqual({ version: 2, name: SET1, sharedAt: NOW_ISO });

  // mai lưu "Bộ phụ", đặt làm bộ đang dùng rồi xoá "Bộ rule 1" (bản share mất cùng lúc).
  expectStatus(await send(maiApi, "PUT", RULES_API, { ruleSetId: sideId, baseVersion: null, rows: OPS }), 200, "mai lưu Bộ phụ");
  expectStatus(await send(maiApi, "PUT", ACTIVE_API, { ruleSetId: sideId }), 200, "mai dùng Bộ phụ");
  expectStatus(await send(maiApi, "DELETE", setApi(id)), 204, "mai xoá Bộ rule 1");
  expectError(await send(maiApi, "GET", shareApi(id)), 404, { error: "not_found" }, "mai GET share bộ đã xoá");
  expectError(await send(maiApi, "PUT", shareApi(id), { version: 2 }), 404, { error: "not_found" }, "mai PUT share bộ đã xoá");
  expectError(await send(maiApi, "DELETE", shareApi(id)), 404, { error: "not_found" }, "mai DELETE share bộ đã xoá");

  // an: danh sách không còn bộ đó; bộ copy còn nguyên.
  expect((await sharedListOf(anApi, "an sau khi mai xoá")).list).toEqual([]);
  expectError(await send(anApi, "GET", sharedApi(id)), 404, { error: "not_found" }, "an GET bộ đã xoá");
  expectError(await send(anApi, "POST", copyApi(id), { version: 2, name: "Bản nữa" }), 404, { error: "not_found" }, "an copy bộ đã xoá");
  await expectDetailApi(anApi, copyDetail, "bộ copy của an sau khi mai xoá");
  await openShared(an.page, SHARED_URL);
  await expectEmptyList(an.page);

  await an.ctx.close();
});

test("AC-7 Copy khi đã đủ 10 bộ", async ({ browser, baseURL, harness }) => {
  await standard(harness);
  const mai = await pageAs(browser, harness, baseURL!, MAI);
  const id = await seedSet1(mai.page.request);
  await seedShare(mai.page.request, id, 2);
  const an = await pageAs(browser, harness, baseURL!, AN);
  const anApi = an.page.request;
  const anSets: number[] = [];
  for (let i = 1; i <= 10; i++) anSets.push(await seedEmptySet(anApi, `Bộ của An ${i}`));
  const tenSets = async (label: string) => {
    const body = await send(anApi, "GET", SETS_API);
    expectStatus(body, 200, label);
    expect((body.json as { ruleSets: RuleSetSummaryDto[] }).ruleSets.map((s) => s.id), label).toEqual(anSets);
  };
  await tenSets("an có 10 bộ");

  // Nút Copy luôn bấm được (web không tự chặn); lỗi từ server, hộp giữ mở.
  await openShared(an.page, SHARED_URL);
  await expectCard(an.page, id, SET1, 2, AT_10, 2);
  await cardOf(an.page, id).getByTestId("worklog-shared-rule-copy").click();
  await expectCopyDialog(an.page, SET1, 2, SET1);
  const full = await clickCopy(an.page, id);
  expect(full.sent).toEqual({ version: 2, name: SET1 });
  expectError(full.body, 409, { error: "too_many_rule_sets", max: 10 }, "copy khi đủ 10 bộ");
  await expect(copyError(an.page)).toHaveAttribute("data-error", "too_many_rule_sets", T10);
  await expect(copyError(an.page)).toHaveText(COPY_TOO_MANY);
  await expect(copyDialog(an.page)).toBeVisible();
  await expect(copyConfirm(an.page)).toBeEnabled();
  expect(pathAndQuery(an.page), "không điều hướng").toBe(SHARED_URL);
  await tenSets("an vẫn 10 bộ");

  await an.ctx.close();
  await mai.ctx.close();
});

/** Đường dẫn + query hiện tại của trang (không host). */
function pathAndQuery(page: Page): string {
  const u = new URL(page.url());
  return `${u.pathname}${u.search}`;
}
