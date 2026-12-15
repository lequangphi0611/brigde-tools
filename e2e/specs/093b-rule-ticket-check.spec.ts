// @story: 093b
import { test, expect, type Harness } from "../support/harness";
import type { APIRequestContext, APIResponse, Browser, BrowserContext, Locator, Page, Response } from "@playwright/test";

/**
 * Kiểm ticket bộ rule qua Jira sau khi lưu (093b): khối "Kiểm ticket trên Jira" (`worklog-rules-ticket-check`) trên trang
 * `/worklog-assistant/rules`, ngay sau form, chỉ khi đang xem một bộ của chính mình. Tự chạy sau `PUT /rules` 200 `changed: true`
 * cho đúng `(ruleSet.id, ruleSet.version)` vừa trả; nút `worklog-rules-ticket-check-run` kiểm lại phiên bản đã lưu. Route mới chỉ
 * đọc `GET /api/worklog-assistant/rule-sets/:id/ticket-check?version=<n>`. `PUT /rules` không đổi (`{ changed, ruleSet }`).
 *
 * Không có route harness mới: Jira giả của 096/102 (`setJiraIssues` cho tập ticket "tồn tại" và kịch bản đọc từng khoá,
 * `jiraIssueReads()` = số lần app gọi `readIssue`). Bộ rule đặt qua UI (bộ trống "Bộ rule 1" tạo bằng `POST /rule-sets`, rồi người
 * dùng gõ bảng và bấm "Lưu") hoặc qua `PUT /rules` thật bằng phiên của chính người dùng (Given có sẵn phiên bản).
 *
 * Trang rule đã có `role="status"` và `role="alert"` trong thanh lưu: khối mới chỉ được tìm qua testid, không bao giờ qua role.
 * Mọi phần tử lặp lại (item theo ticket) đi qua testid + `data-key` (strict mode). Lần kiểm tự chạy được quan sát bằng response
 * `GET …/ticket-check` mà trang gửi (chỉ đọc, không gọi API nội bộ để kích).
 */

const T10 = { timeout: 10_000 };
const TOOL = "worklog-assistant";
const HOME_URL = "/worklog-assistant";
const RULES_URL = "/worklog-assistant/rules";
const SHARED_URL = "/worklog-assistant/shared-rules";
const API = "/api/worklog-assistant";
const RULES_API = `${API}/rules`;
const SETS_API = `${API}/rule-sets`;
const CONNECTION_API = `${API}/connection`;
const ADMIN_JIRA_API = `${API}/admin/jira`;
const shareApi = (id: number) => `${SETS_API}/${id}/share`;
const checkPath = (id: number) => `${SETS_API}/${id}/ticket-check`;
const checkApi = (id: number, version: number) => `${checkPath(id)}?version=${version}`;
const sharedUrl = (id: number) => `${SHARED_URL}?set=${id}`;

// ---- Dữ liệu giả (đầu mục Acceptance criteria) ----

/** Đồng hồ server: 10:00 thứ Sáu 11/12/2026 giờ VN. */
const NOW = "2026-12-11T03:00:00Z";
const NOW_ISO = "2026-12-11T03:00:00.000Z";

const JIRA_URL = "https://jira.e2e.test";
/** AC-5 needs_reentry: admin đổi địa chỉ Jira sau khi mai đã kết nối (089: kết nối thành "cần nhập lại", lý do url_changed). */
const JIRA_URL_B = "https://jira-b.e2e.test";
const CLOUD_URL = "https://e2e-cloud.example.test";

/** PAT giả (Server), không bao giờ là PAT thật. */
const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const T_AN = "e2e-pat-an-0123456789abcdefANJR";
const J_MAI = { key: "mai.k", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const J_AN = { key: "an.k", name: "an.jira-zq", displayName: "An Tran (Jira)" };
/** Jira Cloud (102): API token giả + email + accountId giả của mai. */
const T_MAI_CLOUD = "e2e-cloud-mai-0123456789abcdefWXYZ";
const CLOUD_MAI = { accountId: "712020:e2e-mai-0001", email: "mai@example.test", displayName: "Mai Nguyễn" };

const MAI = "mai";
const AN = "an";
const PASSWORD = "mat-khau-thanh-vien-1";
const WORKLOG_ONLY = [{ tool: TOOL }];
const SET1 = "Bộ rule 1";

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
function mapping(p: {
  project: string;
  kind: "A" | "B";
  defaultLogTicket?: string | null;
  workTypeTickets?: WorkTypeTicket[];
  jiraPrefixes?: string[];
  keywords?: string[];
  referencePatterns: string[];
}): ProjectMapping {
  return {
    project: p.project,
    kind: p.kind,
    defaultLogTicket: p.defaultLogTicket ?? null,
    workTypeTickets: p.workTypeTickets ?? [],
    signals: { jiraPrefixes: p.jiraPrefixes ?? [], repos: [], keywords: p.keywords ?? [] },
    referencePatterns: p.referencePatterns,
  };
}

/** RULES_T (dạng chuẩn; gõ nguyên văn qua UI). Khoá khác nhau theo thứ tự: SMLOG-1, SMLOG-2, ADM-7. */
const RULES_T: ProjectMapping[] = [
  mapping({
    project: "Sao Mai",
    kind: "B",
    defaultLogTicket: "SMLOG-1",
    workTypeTickets: [
      { workType: "họp", ticket: "SMLOG-2" },
      { workType: "review", ticket: "SMLOG-1" },
    ],
    jiraPrefixes: ["SM"],
    referencePatterns: ["sao-mai/{tên}#{số}"],
  }),
  mapping({ project: "Core API", kind: "A", workTypeTickets: [{ workType: "họp", ticket: "SMLOG-2" }], jiraPrefixes: ["CORE"], referencePatterns: ["CORE-{số}"] }),
  mapping({ project: "Nội bộ", kind: "B", defaultLogTicket: "ADM-7", referencePatterns: ["ADM-{số}"] }),
];
/** AC-4: bộ không có ticket log nào (mẫu dạng khoá Jira và tiền tố không phải ticket). */
const RULES_NO_TICKET: ProjectMapping[] = [mapping({ project: "Core API", kind: "A", jiraPrefixes: ["CORE"], referencePatterns: ["CORE-{số}"] })];

/**
 * AC-9: ba dòng kiểu B, tổng 53 khoá khác nhau T-1 … T-53 theo thứ tự bảng: dòng 1 = T-1 (mặc định) + T-2…T-21 (20 loại việc),
 * dòng 2 = T-22 + T-23…T-42, dòng 3 = T-43 + T-44…T-53 (10 loại việc). `BIG_BASE` thiếu loại việc cuối của dòng 3 (T-53): người
 * dùng thêm nó trên trang rồi lưu (gõ 41 cặp loại việc qua UI chỉ làm test chậm mà không kiểm thêm gì).
 */
const T = (n: number) => `T-${n}`;
function bigRow(project: string, first: number, workTypes: number): ProjectMapping {
  return mapping({
    project,
    kind: "B",
    defaultLogTicket: T(first),
    workTypeTickets: Array.from({ length: workTypes }, (_, j) => ({ workType: `việc ${j + 1}`, ticket: T(first + 1 + j) })),
    referencePatterns: [`${project.replace(/\s/g, "-").toLowerCase()}#{số}`],
  });
}
const BIG_FULL: ProjectMapping[] = [bigRow("Dự án A", 1, 20), bigRow("Dự án B", 22, 20), bigRow("Dự án C", 43, 10)];
const BIG_BASE: ProjectMapping[] = [BIG_FULL[0]!, BIG_FULL[1]!, bigRow("Dự án C", 43, 9)];
const BIG_KEYS = Array.from({ length: 53 }, (_, i) => T(i + 1));

// ---- Copy chính xác (mục UI của spec, GATE 2) ----

const SAVED = (v: number) => `Đã lưu phiên bản ${v}.`;
const UNCHANGED = (v: number) => `Không có thay đổi, vẫn là phiên bản ${v}.`;

const BTN_RUN = "Kiểm ticket trên Jira";
const BTN_RERUN = "Kiểm lại";
const NOTE = "Xem được chưa chắc log được: quyền log do dự án trên Jira quyết định.";
const IDLE = (v: number) => `Chưa kiểm phiên bản ${v}.`;
const IDLE_NO_VERSION = "Bộ rule này chưa có phiên bản nào.";
const HINT = "Lưu trước rồi kiểm.";
const OK_COUNT = (n: number) => `${n} ticket xem được trên Jira.`;
const WARN_COUNT = (n: number) => `${n} ticket cần xem lại.`;
const UNCHECKED_COUNT = (n: number) => `${n} ticket chưa kiểm.`;
const STOPPED = (why: string) => `Đã dừng kiểm giữa chừng. ${why}`;
const EMPTY = "Bộ rule này chưa có ticket nào để kiểm.";
const STALE = (v: number) => `Kết quả của phiên bản ${v} đã lưu.`;
const ITEM_TEXT = {
  not_found: "Không tìm thấy trên Jira hoặc bạn không có quyền xem.",
  forbidden: "Jira từ chối cho bạn xem ticket này.",
  unchecked: "Chưa kiểm được.",
  skipped: "Chưa kiểm: mỗi lần kiểm tối đa 50 ticket.",
} as const;
type ItemStatus = keyof typeof ITEM_TEXT;
const NOT_CHECKED = {
  jira_url_not_set: "Chưa kiểm ticket: admin chưa đặt địa chỉ Jira. Bộ rule vẫn đã lưu.",
  not_connected_server: "Chưa kiểm ticket: bạn chưa kết nối Jira (Personal Access Token). Bộ rule vẫn đã lưu.",
  not_connected_cloud: "Chưa kiểm ticket: bạn chưa kết nối Jira (email và API token). Bộ rule vẫn đã lưu.",
  needs_reentry: "Chưa kiểm ticket: cần nhập lại thông tin đăng nhập Jira. Bộ rule vẫn đã lưu.",
} as const;
const CONNECT_LINK = "Mở trang Kết nối Jira";
/** Nơi xuất hiện: "Dùng ở: {dự án} ({phần}, {phần}); {dự án} ({phần})." */
const DEFAULT_PART = "ticket log mặc định";
const WT_PART = (name: string) => `loại việc “${name}”`;
const WHERE = (...places: Array<[string, string[]]>) => `Dùng ở: ${places.map(([p, parts]) => `${p} (${parts.join(", ")})`).join("; ")}.`;

// ---- Dựng trạng thái "Given" (như 093–102) ----

async function createMember(harness: Harness, username: string) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  await harness.setAccess(username, WORKLOG_ONLY);
}
/** Trang riêng (browser context riêng) đã đăng nhập bằng phiên của `username`; `page` của fixture giữ phiên admin. */
async function pageAs(browser: Browser, harness: Harness, baseURL: string, username: string): Promise<{ ctx: BrowserContext; page: Page }> {
  const s = await harness.createSession(username);
  const ctx = await browser.newContext({ baseURL });
  await ctx.addCookies([{ name: s.cookieName, value: s.token, url: baseURL }]);
  return { ctx, page: await ctx.newPage() };
}
/** Given chung: đồng hồ NOW, member mai và an (chỉ Worklog Assistant). Địa chỉ Jira và kết nối do từng test đặt. */
async function standard(harness: Harness) {
  await harness.setClock(NOW);
  await createMember(harness, MAI);
  await createMember(harness, AN);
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
function expectStatus(body: Body, status: number, label: string) {
  expect(body.status, `${label}: ${body.text}`).toBe(status);
}

/** Admin đặt địa chỉ Jira (088; 102: kèm loại). */
async function seedJiraUrl(adminApi: APIRequestContext, baseUrl: string, flavor?: "server" | "cloud") {
  expectStatus(await send(adminApi, "PUT", ADMIN_JIRA_API, flavor ? { baseUrl, flavor } : { baseUrl }), 200, "seed địa chỉ Jira");
}
/** Người dùng kết nối Jira (089: PAT; 102: email + API token) bằng phiên của chính họ. */
async function connectJira(api: APIRequestContext, data: { token: string } | { email: string; apiToken: string }) {
  expectStatus(await send(api, "PUT", CONNECTION_API, data), 200, "seed kết nối Jira");
}
/** Given "Bộ rule 1 chưa có phiên bản" (094: bộ đầu tiên là bộ đang dùng); trả id. */
async function seedEmptySet(api: APIRequestContext): Promise<number> {
  const body = await send(api, "POST", SETS_API, { name: SET1 });
  expectStatus(body, 201, `tạo "${SET1}"`);
  return (body.json as { ruleSet: { id: number } }).ruleSet.id;
}
/** Given "bộ có phiên bản": `PUT /rules` thật (bộ đang dùng); trả `ruleSet` của response. */
async function seedRules(api: APIRequestContext, baseVersion: number | null, rows: ProjectMapping[]): Promise<{ id: number; version: number }> {
  const body = await send(api, "PUT", RULES_API, { baseVersion, rows });
  expectStatus(body, 200, "seed bộ rule");
  return (body.json as { ruleSet: { id: number; version: number } }).ruleSet;
}
/** Server Jira + mai kết nối bằng PAT; SMLOG-1, SMLOG-2 tồn tại với token của mai, ADM-7 không (mặc định của AC). */
async function connectedMai(harness: Harness, adminApi: APIRequestContext, maiApi: APIRequestContext, existing = ["SMLOG-1", "SMLOG-2"]) {
  await seedJiraUrl(adminApi, JIRA_URL);
  await harness.setJiraMyself({ token: T_MAI, user: J_MAI });
  await connectJira(maiApi, { token: T_MAI });
  await harness.setJiraIssues({ token: T_MAI, issues: existing.map((key) => ({ key })) });
}
/** `GET /connection` của người dùng. */
async function connectionOf(api: APIRequestContext): Promise<unknown> {
  const body = await send(api, "GET", CONNECTION_API);
  expectStatus(body, 200, "GET /connection");
  return body.json;
}
/** `GET /rules` 200 `{ ruleSet }` (chỉ khoá `ruleSet`, hình dạng 093). */
async function expectRulesApi(api: APIRequestContext, id: number, version: number, rows: ProjectMapping[]) {
  const body = await send(api, "GET", RULES_API);
  expectStatus(body, 200, "GET /rules");
  expect(body.json).toEqual({ ruleSet: { id, version, savedAt: NOW_ISO, rows } });
}
/** Một request đi sau mọi request mà thao tác trước có thể đã gây ra: chờ nó xong rồi mới đếm. */
async function settle(page: Page) {
  await page.evaluate(async () => {
    await fetch("/api/health");
  });
}

// ---- Tương tác như người dùng ----

const pathOf = (url: string) => new URL(url).pathname;
const isRulesPut = (r: Response) => r.request().method() === "PUT" && pathOf(r.url()) === RULES_API;
const isCheckGet = (r: Response) => r.request().method() === "GET" && /^\/api\/worklog-assistant\/rule-sets\/\d+\/ticket-check$/.test(pathOf(r.url()));

const rulesMain = (page: Page) => page.getByTestId("worklog-rules");
const rowOf = (page: Page, i: number) => page.locator(`[data-testid="worklog-rules-row"][data-index="${i}"]`);
const wtRowOf = (row: Locator, j: number) => row.locator(`[data-testid="worklog-rules-work-type-row"][data-index="${j}"]`);

const block = (page: Page) => page.getByTestId("worklog-rules-ticket-check");
const runBtn = (page: Page) => page.getByTestId("worklog-rules-ticket-check-run");
const inBlock = (page: Page, id: string) => block(page).getByTestId(`worklog-rules-ticket-check-${id}`);
const items = (page: Page) => inBlock(page, "item");
const itemOf = (page: Page, key: string) => block(page).locator(`[data-testid="worklog-rules-ticket-check-item"][data-key="${key}"]`);

async function openRules(page: Page) {
  await page.goto(RULES_URL);
  await expect(rulesMain(page)).toHaveAttribute("data-state", "ready", T10);
}
/** Thêm một thẻ dự án (cuối danh sách) và điền theo `m` (như 093). */
async function addRow(page: Page, index: number, m: ProjectMapping) {
  await page.getByTestId("worklog-rules-add-row").click();
  const r = rowOf(page, index);
  await expect(r).toBeVisible(T10);
  await r.getByTestId("worklog-rules-project").fill(m.project);
  await r.getByTestId(m.kind === "A" ? "worklog-rules-kind-a" : "worklog-rules-kind-b").check();
  await r.getByTestId("worklog-rules-default-ticket").fill(m.defaultLogTicket ?? "");
  for (const [j, wt] of m.workTypeTickets.entries()) await addWorkType(r, j, wt);
  await r.getByTestId("worklog-rules-prefixes").fill(m.signals.jiraPrefixes.join("\n"));
  await r.getByTestId("worklog-rules-repos").fill(m.signals.repos.join("\n"));
  await r.getByTestId("worklog-rules-keywords").fill(m.signals.keywords.join("\n"));
  await r.getByTestId("worklog-rules-patterns").fill(m.referencePatterns.join("\n"));
}
async function addWorkType(row: Locator, j: number, wt: WorkTypeTicket) {
  await row.getByTestId("worklog-rules-add-work-type").click();
  const w = wtRowOf(row, j);
  await expect(w).toBeVisible(T10);
  await w.getByTestId("worklog-rules-work-type").fill(wt.workType);
  await w.getByTestId("worklog-rules-work-type-ticket").fill(wt.ticket);
}
async function enterRows(page: Page, rows: ProjectMapping[]) {
  for (const [i, m] of rows.entries()) await addRow(page, i, m);
  await expect(rulesMain(page)).toHaveAttribute("data-dirty", "true", T10);
}
/** Câu sau lưu 200 của thanh lưu 093 (không đổi), form sạch. */
async function expectSaved(page: Page, version: number, changed: boolean) {
  const saved = page.getByTestId("worklog-rules-saved");
  await expect(saved).toHaveText(changed ? SAVED(version) : UNCHANGED(version), T10);
  await expect(saved).toHaveAttribute("data-version", String(version));
  await expect(saved).toHaveAttribute("data-changed", String(changed));
  await expect(rulesMain(page)).toHaveAttribute("data-version", String(version));
  await expect(rulesMain(page)).toHaveAttribute("data-dirty", "false");
}
/**
 * Bấm "Lưu" của bộ đang xem (lưu có thay đổi): chờ response `PUT /rules` rồi response `GET …/ticket-check` mà trang tự gửi.
 * `PUT /rules` giữ đúng hình dạng 093/094 `{ changed: true, ruleSet: { id, version, savedAt, rows } }`; lần kiểm nhắm đúng
 * `(ruleSet.id, ruleSet.version)` vừa trả.
 */
async function saveAndAutoCheck(page: Page, rows: ProjectMapping[]): Promise<{ id: number; version: number; check: Body }> {
  const putP = page.waitForResponse(isRulesPut, T10);
  const checkP = page.waitForResponse(isCheckGet, { timeout: 40_000 });
  await page.getByTestId("worklog-rules-save").click();
  const put = await bodyOf(await putP);
  expectStatus(put, 200, "PUT /rules");
  expect(put.json).toEqual({ changed: true, ruleSet: { id: expect.any(Number), version: expect.any(Number), savedAt: NOW_ISO, rows } });
  const { id, version } = (put.json as { ruleSet: { id: number; version: number } }).ruleSet;
  const checkRes = await checkP;
  expect(pathOf(checkRes.url()), "lần kiểm nhắm bộ vừa lưu").toBe(checkPath(id));
  expect(new URL(checkRes.url()).searchParams.get("version"), "lần kiểm nhắm phiên bản vừa lưu").toBe(String(version));
  return { id, version, check: await bodyOf(checkRes) };
}
/** Bấm nút kiểm; trả response `GET …/ticket-check`. */
async function clickRun(page: Page): Promise<Body> {
  const checkP = page.waitForResponse(isCheckGet, { timeout: 40_000 });
  await runBtn(page).click();
  return bodyOf(await checkP);
}
async function expectBlockState(page: Page, state: "idle" | "checking" | "done" | "not_checked" | "error", version?: number) {
  await expect(block(page)).toHaveAttribute("data-state", state, { timeout: 40_000 });
  if (version !== undefined) await expect(block(page)).toHaveAttribute("data-version", String(version));
}
/** `[data-key, data-status]` của mọi item theo thứ tự DOM (thứ tự server trả). */
async function itemList(page: Page): Promise<Array<[string | null, string | null]>> {
  return items(page).evaluateAll((els) => els.map((e) => [e.getAttribute("data-key"), e.getAttribute("data-status")] as [string | null, string | null]));
}
async function expectItems(page: Page, expected: Array<[string, ItemStatus]>) {
  await expect.poll(() => itemList(page), T10).toEqual(expected);
  for (const [key, status] of expected) await expect(itemOf(page, key)).toContainText(ITEM_TEXT[status]);
}
async function expectWhere(page: Page, key: string, where: string) {
  await expect(itemOf(page, key).getByTestId("worklog-rules-ticket-check-where")).toHaveText(where);
}
async function expectOkCount(page: Page, n: number) {
  const c = inBlock(page, "ok-count");
  if (n === 0) {
    await expect(c).toHaveCount(0);
    return;
  }
  await expect(c).toHaveAttribute("data-count", String(n), T10);
  await expect(c).toHaveText(OK_COUNT(n));
}
/** Dòng đếm cần xem lại / chưa kiểm (chỉ kiểm khi > 0: spec không nói dòng có hiện khi bằng 0 hay không). */
async function expectCountLine(page: Page, id: "warn-count" | "unchecked-count", n: number) {
  const c = inBlock(page, id);
  await expect(c).toHaveAttribute("data-count", String(n), T10);
  await expect(c).toHaveText(id === "warn-count" ? WARN_COUNT(n) : UNCHECKED_COUNT(n));
}
async function expectReason(page: Page, reason: string, text: string) {
  const r = inBlock(page, "reason");
  await expect(r).toHaveAttribute("data-reason", reason, T10);
  await expect(r).toHaveText(text);
}
async function expectConnectLink(page: Page, present: boolean) {
  const link = inBlock(page, "connect-link");
  if (!present) {
    await expect(link).toHaveCount(0);
    return;
  }
  await expect(link).toHaveText(CONNECT_LINK);
  await expect(link).toHaveAttribute("href", HOME_URL);
}
/** Ghi chú cố định (mọi state) và không có vùng `role="alert"` nào trong khối. */
async function expectNoteAndNoAlert(page: Page) {
  await expect(inBlock(page, "note")).toHaveText(NOTE);
  await expect(block(page).locator('[role="alert"]')).toHaveCount(0);
}

const checkBody = (id: number, version: number, tickets: Array<[string, string]>, stopped: unknown = null) => ({
  ruleSetId: id,
  version,
  tickets: tickets.map(([key, status]) => ({ key, status })),
  stopped,
});

// ---------------------------------------------------------------------------

test("AC-1 Lưu có thay đổi → tự kiểm, mọi ticket xem được", async ({ page, browser, baseURL, harness }) => {
  await standard(harness);
  const mai = await pageAs(browser, harness, baseURL!, MAI);
  await connectedMai(harness, page.request, mai.page.request, ["SMLOG-1", "SMLOG-2", "ADM-7"]);
  const setId = await seedEmptySet(mai.page.request);

  await openRules(mai.page);
  await expect(rulesMain(mai.page)).toHaveAttribute("data-set-id", String(setId), T10);
  // Bộ chưa có phiên bản: khối idle, không data-version, nút vô hiệu kèm gợi ý.
  await expectBlockState(mai.page, "idle");
  await expect(block(mai.page)).not.toHaveAttribute("data-version");
  await expect(inBlock(mai.page, "idle")).toHaveText(IDLE_NO_VERSION);
  await expect(runBtn(mai.page)).toHaveText(BTN_RUN);
  await expect(runBtn(mai.page)).toBeDisabled();
  await expect(inBlock(mai.page, "hint")).toHaveText(HINT);
  await expectNoteAndNoAlert(mai.page);
  await settle(mai.page);
  const before = await harness.jiraIssueReads();

  await enterRows(mai.page, RULES_T);
  const { id, version, check } = await saveAndAutoCheck(mai.page, RULES_T);
  expect([id, version]).toEqual([setId, 1]);
  // Thanh lưu không đổi (093).
  await expectSaved(mai.page, 1, true);

  expectStatus(check, 200, "GET ticket-check");
  expect(check.json).toEqual(checkBody(setId, 1, [["SMLOG-1", "ok"], ["SMLOG-2", "ok"], ["ADM-7", "ok"]]));
  await expectBlockState(mai.page, "done", 1);
  await expectOkCount(mai.page, 3);
  await expect(items(mai.page)).toHaveCount(0);
  await expectNoteAndNoAlert(mai.page);
  await expect(runBtn(mai.page)).toHaveText(BTN_RERUN);
  await expect(runBtn(mai.page)).toBeEnabled();

  await settle(mai.page);
  expect(await harness.jiraIssueReads(), "mỗi khoá khác nhau đọc một lần").toBe(before + 3);
  await mai.ctx.close();
});

test("AC-2 Ticket 404 → một câu cảnh báo, lưu vẫn thành công", async ({ page, browser, baseURL, harness }) => {
  await standard(harness);
  const mai = await pageAs(browser, harness, baseURL!, MAI);
  await connectedMai(harness, page.request, mai.page.request);
  const setId = await seedEmptySet(mai.page.request);
  await openRules(mai.page);
  await expectBlockState(mai.page, "idle");
  await settle(mai.page);
  const before = await harness.jiraIssueReads();

  await enterRows(mai.page, RULES_T);
  const { check } = await saveAndAutoCheck(mai.page, RULES_T);
  await expectSaved(mai.page, 1, true);
  await expectRulesApi(mai.page.request, setId, 1, RULES_T);

  expect(check.json).toEqual(checkBody(setId, 1, [["SMLOG-1", "ok"], ["SMLOG-2", "ok"], ["ADM-7", "not_found"]]));
  await expectBlockState(mai.page, "done", 1);
  await expectItems(mai.page, [["ADM-7", "not_found"]]);
  await expectWhere(mai.page, "ADM-7", WHERE(["Nội bộ", [DEFAULT_PART]]));
  await expect(itemOf(mai.page, "ADM-7")).not.toContainText("không tồn tại");
  await expect(block(mai.page)).not.toContainText("không tồn tại");
  await expectOkCount(mai.page, 2);
  await expectCountLine(mai.page, "warn-count", 1);

  await settle(mai.page);
  expect(await harness.jiraIssueReads()).toBe(before + 3);
  await mai.ctx.close();
});

test("AC-3 Ticket trùng chỉ đọc một lần, cảnh báo nêu mọi nơi xuất hiện", async ({ page, browser, baseURL, harness }) => {
  await standard(harness);
  const mai = await pageAs(browser, harness, baseURL!, MAI);
  await connectedMai(harness, page.request, mai.page.request, ["SMLOG-1", "ADM-7"]);
  const setId = await seedEmptySet(mai.page.request);
  await openRules(mai.page);
  await expectBlockState(mai.page, "idle");
  await settle(mai.page);
  const before = await harness.jiraIssueReads();

  await enterRows(mai.page, RULES_T);
  const { check } = await saveAndAutoCheck(mai.page, RULES_T);
  expect(check.json).toEqual(checkBody(setId, 1, [["SMLOG-1", "ok"], ["SMLOG-2", "not_found"], ["ADM-7", "ok"]]));
  await expectBlockState(mai.page, "done", 1);
  await expectItems(mai.page, [["SMLOG-2", "not_found"]]);
  await expectWhere(mai.page, "SMLOG-2", WHERE(["Sao Mai", [WT_PART("họp")]], ["Core API", [WT_PART("họp")]]));
  await expectOkCount(mai.page, 2);

  await settle(mai.page);
  expect(await harness.jiraIssueReads(), "SMLOG-1 (hai trường) và SMLOG-2 (hai dòng) mỗi khoá đọc một lần").toBe(before + 3);
  await mai.ctx.close();
});

test("AC-4 Mẫu tham chiếu, tiền tố không bị đọc; bộ không có ticket thì không cần Jira", async ({ page, browser, baseURL, harness }) => {
  await standard(harness);
  const mai = await pageAs(browser, harness, baseURL!, MAI);
  // Địa chỉ Jira đã đặt nhưng mai chưa kết nối: nếu app đọc credentials, kết quả sẽ là "chưa kết nối".
  await seedJiraUrl(page.request, JIRA_URL);
  const setId = await seedEmptySet(mai.page.request);
  await openRules(mai.page);
  await expectBlockState(mai.page, "idle");
  await settle(mai.page);
  const reads = await harness.jiraIssueReads();
  const myself = await harness.jiraMyselfCalls();

  await enterRows(mai.page, RULES_NO_TICKET);
  const { check } = await saveAndAutoCheck(mai.page, RULES_NO_TICKET);
  await expectSaved(mai.page, 1, true);
  expect(check.json).toEqual(checkBody(setId, 1, []));

  await expectBlockState(mai.page, "done", 1);
  await expect(inBlock(mai.page, "empty")).toHaveText(EMPTY);
  await expect(items(mai.page)).toHaveCount(0);
  await expectOkCount(mai.page, 0);
  await expect(block(mai.page)).not.toContainText("chưa kết nối");
  await expectConnectLink(mai.page, false);

  const direct = await send(mai.page.request, "GET", checkApi(setId, 1));
  expectStatus(direct, 200, "GET ticket-check");
  expect(direct.json).toEqual({ ruleSetId: setId, version: 1, tickets: [], stopped: null });

  await settle(mai.page);
  expect(await harness.jiraIssueReads(), "không đọc ticket nào").toBe(reads);
  expect(await harness.jiraMyselfCalls(), "không gọi Jira").toBe(myself);
  await mai.ctx.close();
});

type Ac5Case = { name: string; reason: "jira_url_not_set" | "not_connected" | "needs_reentry"; text: string; link: boolean };
const AC5_CASES: Array<Ac5Case & { given: (harness: Harness, adminApi: APIRequestContext, maiApi: APIRequestContext) => Promise<void> }> = [
  {
    name: "admin chưa đặt địa chỉ Jira",
    reason: "jira_url_not_set",
    text: NOT_CHECKED.jira_url_not_set,
    link: false,
    given: async () => {},
  },
  {
    name: "địa chỉ đã đặt (Server), mai chưa kết nối",
    reason: "not_connected",
    text: NOT_CHECKED.not_connected_server,
    link: true,
    given: async (_h, adminApi) => seedJiraUrl(adminApi, JIRA_URL),
  },
  {
    name: "loại Jira Cloud, mai chưa kết nối",
    reason: "not_connected",
    text: NOT_CHECKED.not_connected_cloud,
    link: true,
    given: async (_h, adminApi) => seedJiraUrl(adminApi, CLOUD_URL, "cloud"),
  },
  {
    name: "mai đã kết nối nhưng admin đổi địa chỉ Jira",
    reason: "needs_reentry",
    text: NOT_CHECKED.needs_reentry,
    link: true,
    given: async (harness, adminApi, maiApi) => {
      await connectedMai(harness, adminApi, maiApi, ["SMLOG-1", "SMLOG-2", "ADM-7"]);
      await seedJiraUrl(adminApi, JIRA_URL_B);
      expect(await connectionOf(maiApi)).toMatchObject({ state: "needs_reentry" });
    },
  },
];
for (const c of AC5_CASES) {
  test(`AC-5 Chưa kiểm được vì kết nối Jira → lưu vẫn thành công, có lối sửa (${c.name})`, async ({ page, browser, baseURL, harness }) => {
    await standard(harness);
    const mai = await pageAs(browser, harness, baseURL!, MAI);
    await c.given(harness, page.request, mai.page.request);
    const setId = await seedEmptySet(mai.page.request);
    await openRules(mai.page);
    await expectBlockState(mai.page, "idle");
    await settle(mai.page);
    const before = await harness.jiraIssueReads();

    await enterRows(mai.page, RULES_T);
    const { check } = await saveAndAutoCheck(mai.page, RULES_T);
    expectStatus(check, 409, "GET ticket-check");
    expect(check.json).toEqual({ error: c.reason });
    // Lưu không phụ thuộc Jira: phiên bản 1 đã tạo, câu của thanh lưu như 093.
    await expectSaved(mai.page, 1, true);
    await expectRulesApi(mai.page.request, setId, 1, RULES_T);

    await expectBlockState(mai.page, "not_checked");
    await expectReason(mai.page, c.reason, c.text);
    await expectConnectLink(mai.page, c.link);
    await expect(inBlock(mai.page, "settings-link"), "member không có link Cài đặt Jira").toHaveCount(0);
    await expect(items(mai.page)).toHaveCount(0);
    await expectNoteAndNoAlert(mai.page);

    await settle(mai.page);
    expect(await harness.jiraIssueReads(), "không đọc ticket nào").toBe(before);
    if (c.link) {
      await inBlock(mai.page, "connect-link").click();
      await expect(mai.page).toHaveURL(new RegExp(`${HOME_URL}$`), T10);
    }
    await mai.ctx.close();
  });
}

test("AC-6 401 lúc kiểm → kết nối thành \"cần nhập lại\", không ticket nào bị báo không tìm thấy", async ({ page, browser, baseURL, harness }) => {
  await standard(harness);
  const mai = await pageAs(browser, harness, baseURL!, MAI);
  await connectedMai(harness, page.request, mai.page.request);
  await harness.setJiraIssues({ token: T_MAI, script: { key: "SMLOG-1", status: 401 } });
  await seedEmptySet(mai.page.request);
  await openRules(mai.page);
  await expectBlockState(mai.page, "idle");
  await settle(mai.page);
  const before = await harness.jiraIssueReads();

  await enterRows(mai.page, RULES_T);
  const { check } = await saveAndAutoCheck(mai.page, RULES_T);
  expectStatus(check, 409, "GET ticket-check");
  expect(check.json).toEqual({ error: "needs_reentry" });
  await expectSaved(mai.page, 1, true);

  await expectBlockState(mai.page, "not_checked");
  await expectReason(mai.page, "needs_reentry", NOT_CHECKED.needs_reentry);
  await expectConnectLink(mai.page, true);
  await expect(items(mai.page)).toHaveCount(0);
  await expect(block(mai.page).locator('[data-testid="worklog-rules-ticket-check-item"][data-status="not_found"]')).toHaveCount(0);
  expect(await connectionOf(mai.page.request)).toMatchObject({ state: "needs_reentry", reason: "jira_rejected" });

  await settle(mai.page);
  expect(await harness.jiraIssueReads(), "dừng ở lần đọc đầu").toBe(before + 1);
  await mai.ctx.close();
});

test("AC-7 403 của một ticket là trạng thái riêng, không đòi nhập lại", async ({ page, browser, baseURL, harness }) => {
  await standard(harness);
  const mai = await pageAs(browser, harness, baseURL!, MAI);
  await connectedMai(harness, page.request, mai.page.request);
  await harness.setJiraIssues({ token: T_MAI, script: { key: "SMLOG-2", status: 403 } });
  const setId = await seedEmptySet(mai.page.request);
  await openRules(mai.page);
  await expectBlockState(mai.page, "idle");
  await settle(mai.page);
  const before = await harness.jiraIssueReads();

  await enterRows(mai.page, RULES_T);
  const { check } = await saveAndAutoCheck(mai.page, RULES_T);
  expect(check.json).toEqual(checkBody(setId, 1, [["SMLOG-1", "ok"], ["SMLOG-2", "forbidden"], ["ADM-7", "not_found"]]));
  await expectBlockState(mai.page, "done", 1);
  await expectItems(mai.page, [
    ["SMLOG-2", "forbidden"],
    ["ADM-7", "not_found"],
  ]);
  await expectOkCount(mai.page, 1);
  await expectCountLine(mai.page, "warn-count", 2);
  await expectConnectLink(mai.page, false);
  expect(await connectionOf(mai.page.request)).toMatchObject({ state: "connected" });

  await settle(mai.page);
  expect(await harness.jiraIssueReads(), "vẫn đọc tiếp sau 403").toBe(before + 3);
  await mai.ctx.close();
});

type Ac8Case = { name: string; script: { unreachable: "timeout" | "refused" } | { status: number } | { redirect: number } | { notJira: true }; stopped: unknown; reason: string; text: string };
const AC8_CASES: Ac8Case[] = [
  { name: "unreachable timeout", script: { unreachable: "timeout" }, stopped: { kind: "unreachable", reason: "timeout" }, reason: "unreachable", text: "Jira không trả lời kịp." },
  { name: "unreachable refused", script: { unreachable: "refused" }, stopped: { kind: "unreachable", reason: "refused" }, reason: "unreachable", text: "Không kết nối được tới Jira." },
  { name: "status 502", script: { status: 502 }, stopped: { kind: "http", status: 502 }, reason: "http", text: "Jira trả lỗi 502." },
  { name: "redirect 302", script: { redirect: 302 }, stopped: { kind: "redirect" }, reason: "redirect", text: "Địa chỉ Jira không trả lời như Jira." },
  { name: "notJira", script: { notJira: true }, stopped: { kind: "not_jira" }, reason: "not_jira", text: "Địa chỉ Jira không trả lời như Jira." },
];
for (const c of AC8_CASES) {
  test(`AC-8 Lỗi chung ở ticket thứ hai → dừng, phần còn lại "chưa kiểm được" (${c.name})`, async ({ page, browser, baseURL, harness }) => {
    await standard(harness);
    const mai = await pageAs(browser, harness, baseURL!, MAI);
    await connectedMai(harness, page.request, mai.page.request);
    await harness.setJiraIssues({ token: T_MAI, script: { key: "SMLOG-2", ...c.script } });
    const setId = await seedEmptySet(mai.page.request);
    await openRules(mai.page);
    await expectBlockState(mai.page, "idle");
    await settle(mai.page);
    const before = await harness.jiraIssueReads();

    await enterRows(mai.page, RULES_T);
    const { check } = await saveAndAutoCheck(mai.page, RULES_T);
    expect(check.json).toEqual(checkBody(setId, 1, [["SMLOG-1", "ok"], ["SMLOG-2", "unchecked"], ["ADM-7", "unchecked"]], c.stopped));
    await expectSaved(mai.page, 1, true);

    await expectBlockState(mai.page, "done", 1);
    await expectReason(mai.page, c.reason, STOPPED(c.text));
    await expectItems(mai.page, [
      ["SMLOG-2", "unchecked"],
      ["ADM-7", "unchecked"],
    ]);
    await expectOkCount(mai.page, 1);
    await expectCountLine(mai.page, "unchecked-count", 2);
    await expect(block(mai.page).locator('[data-testid="worklog-rules-ticket-check-item"][data-status="not_found"]')).toHaveCount(0);
    await expect(block(mai.page)).not.toContainText(ITEM_TEXT.not_found);

    await settle(mai.page);
    expect(await harness.jiraIssueReads(), "dừng sau lần đọc lỗi").toBe(before + 2);
    await mai.ctx.close();
  });
}

test("AC-9 Trần 50 ticket mỗi lần", async ({ page, browser, baseURL, harness }) => {
  await standard(harness);
  const mai = await pageAs(browser, harness, baseURL!, MAI);
  await connectedMai(harness, page.request, mai.page.request, BIG_KEYS);
  const v1 = await seedRules(mai.page.request, null, BIG_BASE);
  await openRules(mai.page);
  await expectBlockState(mai.page, "idle", 1);
  await settle(mai.page);
  const before = await harness.jiraIssueReads();

  // Mai thêm loại việc cuối của "Dự án C" (T-53) rồi lưu: bảng đủ 53 khoá khác nhau.
  await addWorkType(rowOf(mai.page, 2), 9, BIG_FULL[2]!.workTypeTickets[9]!);
  const { id, version, check } = await saveAndAutoCheck(mai.page, BIG_FULL);
  expect([id, version]).toEqual([v1.id, 2]);
  expect(check.json).toEqual(
    checkBody(
      v1.id,
      2,
      BIG_KEYS.map((k, i) => [k, i < 50 ? "ok" : "skipped"]),
    ),
  );

  await expectBlockState(mai.page, "done", 2);
  await expectOkCount(mai.page, 50);
  await expectItems(mai.page, [
    ["T-51", "skipped"],
    ["T-52", "skipped"],
    ["T-53", "skipped"],
  ]);
  await expectCountLine(mai.page, "unchecked-count", 3);
  await expectWhere(mai.page, "T-53", WHERE(["Dự án C", [WT_PART("việc 10")]]));

  await settle(mai.page);
  expect(await harness.jiraIssueReads(), "chỉ đọc T-1 … T-50").toBe(before + 50);
  await mai.ctx.close();
});

test("AC-11 Không tự kiểm khi không có thay đổi; kiểm lại bằng nút; kết quả không lưu", async ({ page, browser, baseURL, harness }) => {
  await standard(harness);
  const mai = await pageAs(browser, harness, baseURL!, MAI);
  await connectedMai(harness, page.request, mai.page.request);
  const v1 = await seedRules(mai.page.request, null, RULES_T);
  expect(v1.version).toBe(1);
  const checks: string[] = [];
  mai.page.on("request", (r) => {
    if (r.method() === "GET" && /\/ticket-check$/.test(pathOf(r.url()))) checks.push(r.url());
  });

  // Mở trang: không tự kiểm.
  await openRules(mai.page);
  await expectBlockState(mai.page, "idle", 1);
  await expect(inBlock(mai.page, "idle")).toHaveText(IDLE(1));
  await expect(runBtn(mai.page)).toHaveText(BTN_RUN);
  await expect(runBtn(mai.page)).toBeEnabled();
  await settle(mai.page);
  const before = await harness.jiraIssueReads();
  expect(checks, "mở trang không gọi route kiểm").toHaveLength(0);

  // Lưu không sửa gì (changed false): không tự kiểm.
  const putP = mai.page.waitForResponse(isRulesPut, T10);
  await mai.page.getByTestId("worklog-rules-save").click();
  const put = await bodyOf(await putP);
  expectStatus(put, 200, "PUT /rules");
  expect(put.json).toEqual({ changed: false, ruleSet: { id: v1.id, version: 1, savedAt: NOW_ISO, rows: RULES_T } });
  await expectSaved(mai.page, 1, false);
  await settle(mai.page);
  await expectBlockState(mai.page, "idle", 1);
  expect(checks, "lưu không đổi không gọi route kiểm").toHaveLength(0);
  expect(await harness.jiraIssueReads()).toBe(before);

  // Bấm nút: kiểm phiên bản đã lưu.
  const run = await clickRun(mai.page);
  expect(run.json).toEqual(checkBody(v1.id, 1, [["SMLOG-1", "ok"], ["SMLOG-2", "ok"], ["ADM-7", "not_found"]]));
  await expectBlockState(mai.page, "done", 1);
  await expectItems(mai.page, [["ADM-7", "not_found"]]);
  await expectOkCount(mai.page, 2);
  await expect(runBtn(mai.page)).toHaveText(BTN_RERUN);
  await settle(mai.page);
  expect(await harness.jiraIssueReads()).toBe(before + 3);

  // Sửa một ô: nút vô hiệu, kết quả vẫn hiện, ghi rõ là của phiên bản 1 đã lưu.
  await rowOf(mai.page, 0).getByTestId("worklog-rules-keywords").fill("sao mai");
  await expect(rulesMain(mai.page)).toHaveAttribute("data-dirty", "true", T10);
  await expect(runBtn(mai.page)).toBeDisabled();
  await expect(inBlock(mai.page, "hint")).toHaveText(HINT);
  await expect(inBlock(mai.page, "stale")).toHaveText(STALE(1));
  await expectBlockState(mai.page, "done", 1);
  await expectItems(mai.page, [["ADM-7", "not_found"]]);
  await expectOkCount(mai.page, 2);

  // Tải lại: kết quả không được lưu ở đâu.
  await mai.page.reload();
  await expect(rulesMain(mai.page)).toHaveAttribute("data-state", "ready", T10);
  await expectBlockState(mai.page, "idle", 1);
  await expect(inBlock(mai.page, "idle")).toHaveText(IDLE(1));
  await expect(items(mai.page)).toHaveCount(0);
  await expectOkCount(mai.page, 0);
  await settle(mai.page);
  expect(await harness.jiraIssueReads(), "tải lại không kiểm").toBe(before + 3);
  expect(checks, "chỉ đúng một lần kiểm (nút)").toHaveLength(1);
  await mai.ctx.close();
});

test("AC-12 Chỉ chủ kiểm được; bộ được share không bị kiểm", async ({ page, browser, baseURL, harness }) => {
  await standard(harness);
  const mai = await pageAs(browser, harness, baseURL!, MAI);
  const an = await pageAs(browser, harness, baseURL!, AN);
  await connectedMai(harness, page.request, mai.page.request);
  await harness.setJiraMyself({ token: T_AN, user: J_AN });
  await connectJira(an.page.request, { token: T_AN });
  await harness.setJiraIssues({ token: T_AN, issues: [{ key: "SMLOG-1" }, { key: "SMLOG-2" }, { key: "ADM-7" }] });
  const v1 = await seedRules(mai.page.request, null, RULES_T);
  const id = v1.id;

  // Mai xem trước bản share của chính mình: hộp xem trước không có khối kiểm; mai share phiên bản 1 từ hộp.
  await openRules(mai.page);
  await expectBlockState(mai.page, "idle", 1);
  await settle(mai.page);
  const before = await harness.jiraIssueReads();
  const getShare = mai.page.waitForResponse((r) => r.request().method() === "GET" && pathOf(r.url()) === shareApi(id), T10);
  await mai.page.getByTestId("worklog-rules-share-open").click();
  expectStatus(await bodyOf(await getShare), 200, "GET share khi mở hộp");
  const dialog = mai.page.getByTestId("worklog-rules-share-dialog");
  await expect(dialog).toBeVisible(T10);
  await expect(dialog.getByTestId("worklog-share-preview")).toBeVisible(T10);
  await expect(dialog.getByTestId("worklog-rules-ticket-check")).toHaveCount(0);
  await expect(dialog.getByTestId("worklog-rules-ticket-check-run")).toHaveCount(0);
  const putShare = mai.page.waitForResponse((r) => r.request().method() === "PUT" && pathOf(r.url()) === shareApi(id), T10);
  await mai.page.getByTestId("worklog-rules-share-confirm").click();
  expectStatus(await bodyOf(await putShare), 200, "PUT share");
  await expect(dialog).toHaveCount(0, T10);
  await settle(mai.page);
  expect(await harness.jiraIssueReads(), "xem trước và share không kiểm").toBe(before);

  // An gọi route kiểm cho bộ của mai: 404, không đọc Jira.
  const res = await send(an.page.request, "GET", checkApi(id, 1));
  expectStatus(res, 404, "an: GET ticket-check bộ của mai");
  expect(res.json).toEqual({ error: "not_found" });

  // An xem chi tiết bộ được share: không có khối kiểm.
  await an.page.goto(sharedUrl(id));
  await expect(an.page.getByTestId("worklog-shared-rules")).toHaveAttribute("data-state", "ready", T10);
  await expect(an.page.getByTestId("worklog-shared-detail")).toHaveAttribute("data-id", String(id), T10);
  await expect(an.page.getByTestId("worklog-shared-detail")).toHaveAttribute("data-version", "1", T10);
  await expect(an.page.getByTestId("worklog-rules-ticket-check")).toHaveCount(0);
  await expect(an.page.getByTestId("worklog-rules-ticket-check-run")).toHaveCount(0);
  await settle(an.page);
  expect(await harness.jiraIssueReads(), "an không làm app đọc ticket nào").toBe(before);
  await an.ctx.close();
  await mai.ctx.close();
});

test("AC-14 Jira Cloud: cùng hành vi, không code theo loại", async ({ page, browser, baseURL, harness }) => {
  await standard(harness);
  const mai = await pageAs(browser, harness, baseURL!, MAI);
  await seedJiraUrl(page.request, CLOUD_URL, "cloud");
  await harness.setJiraMyself({ token: T_MAI_CLOUD, cloudUser: CLOUD_MAI });
  await connectJira(mai.page.request, { email: CLOUD_MAI.email, apiToken: T_MAI_CLOUD });
  await harness.setJiraIssues({ token: T_MAI_CLOUD, issues: [{ key: "SMLOG-1" }, { key: "SMLOG-2" }] });
  const setId = await seedEmptySet(mai.page.request);
  await openRules(mai.page);
  await expectBlockState(mai.page, "idle");
  await settle(mai.page);
  const before = await harness.jiraIssueReads();

  await enterRows(mai.page, RULES_T);
  const { check } = await saveAndAutoCheck(mai.page, RULES_T);
  await expectSaved(mai.page, 1, true);
  expect(check.json).toEqual(checkBody(setId, 1, [["SMLOG-1", "ok"], ["SMLOG-2", "ok"], ["ADM-7", "not_found"]]));
  for (const secret of [T_MAI_CLOUD, CLOUD_MAI.email, CLOUD_MAI.accountId, "712020:"]) expect(check.text).not.toContain(secret);

  await expectBlockState(mai.page, "done", 1);
  await expectItems(mai.page, [["ADM-7", "not_found"]]);
  await expectWhere(mai.page, "ADM-7", WHERE(["Nội bộ", [DEFAULT_PART]]));
  await expectOkCount(mai.page, 2);

  await settle(mai.page);
  expect(await harness.jiraIssueReads()).toBe(before + 3);
  await mai.ctx.close();
});
