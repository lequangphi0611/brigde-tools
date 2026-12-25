// @story: 093
import { test, expect, type Harness } from "../support/harness";
import type { APIRequestContext, APIResponse, Browser, BrowserContext, Locator, Page, Request, Response } from "@playwright/test";

/**
 * Bộ rule log work (093): trang `/worklog-assistant/rules`, API `GET`/`PUT /api/worklog-assistant/rules`.
 *
 * Mọi trình duyệt của file này ở múi giờ America/Los_Angeles (như 090–092): lúc 2026-12-11T03:00:00Z trình duyệt đang ở 19:00
 * ngày 10/12. Nhãn "Lưu lúc" theo UTC+7 cố định trên chuỗi ISO (D-7): trang nào dùng múi giờ trình duyệt sẽ lệch.
 *
 * Không có route harness mới (D-9): bộ rule đặt qua UI hoặc API thật `PUT /api/worklog-assistant/rules` bằng phiên của người
 * dùng; `POST /__test__/reset` làm rỗng hai bảng mới. "Không gọi Jira" kiểm bằng `calls`, `myselfCalls`, `worklogReads` của
 * `GET /__test__/worklog-assistant/jira`.
 *
 * Trang có nhiều thẻ dự án lặp lại (cùng nhãn, cùng role): mọi locator trong thẻ đi qua testid `worklog-rules-row` +
 * `data-index`, không dùng `getByRole`/`getByLabel` ở mức trang cho các ô lặp lại (strict mode).
 */
const BROWSER_TZ = "America/Los_Angeles";
test.use({ timezoneId: BROWSER_TZ });

const T10 = { timeout: 10_000 };
const TOOL = "worklog-assistant";
const HOME_URL = "/worklog-assistant";
const RULES_URL = "/worklog-assistant/rules";
const API = "/api/worklog-assistant";
const RULES_API = `${API}/rules`;

// ---- Dữ liệu giả của spec (đầu mục Acceptance criteria) ----

const JIRA_URL = "https://jira.e2e.test";
/** Đồng hồ server mặc định: 10:00 thứ Sáu 11/12/2026 giờ VN. */
const NOW = "2026-12-11T03:00:00Z";
const NOW_ISO = "2026-12-11T03:00:00.000Z";
/** AC-3: lần lưu thứ hai lúc 11:30 giờ VN. */
const LATER = "2026-12-11T04:30:00Z";
const LATER_ISO = "2026-12-11T04:30:00.000Z";

const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const J_MAI = { key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };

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
interface RuleSetDto {
  id: number;
  version: number;
  savedAt: string;
  rows: ProjectMapping[];
}

function mapping(p: {
  project: string;
  kind?: "A" | "B";
  defaultLogTicket?: string | null;
  workTypeTickets?: WorkTypeTicket[];
  jiraPrefixes?: string[];
  repos?: string[];
  keywords?: string[];
  referencePatterns: string[];
}): ProjectMapping {
  return {
    project: p.project,
    kind: p.kind ?? "A",
    defaultLogTicket: p.defaultLogTicket ?? null,
    workTypeTickets: p.workTypeTickets ?? [],
    signals: { jiraPrefixes: p.jiraPrefixes ?? [], repos: p.repos ?? [], keywords: p.keywords ?? [] },
    referencePatterns: p.referencePatterns,
  };
}

const GHES_PATTERN_ALIAS = "https://ghes.e2e.test/sao-mai/{ten}/issues/{so}";
const GHES_PATTERN = "https://ghes.e2e.test/sao-mai/{tên}/issues/{số}";
const ORG_PATTERN = "sao-mai/{tên}#{số}";

/** RULES_INPUT (chưa chuẩn hoá): gửi qua UI hoặc API. */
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
/** Dạng chuẩn của RULES_INPUT. */
const RULES_V1: ProjectMapping[] = [
  mapping({
    project: "Sao Mai",
    kind: "B",
    defaultLogTicket: "SMLOG-1",
    workTypeTickets: [{ workType: "họp", ticket: "SMLOG-2" }],
    jiraPrefixes: ["SM"],
    repos: ["sao-mai/web"],
    keywords: ["sao mai"],
    referencePatterns: [GHES_PATTERN, ORG_PATTERN],
  }),
  mapping({ project: "Core API", kind: "A", defaultLogTicket: null, jiraPrefixes: ["CORE"], referencePatterns: ["CORE-{số}"] }),
];
/** AC-3: thêm mẫu "SM-{số}" cho Sao Mai. */
const SM_PATTERN = "SM-{số}";
function withSaoMaiPatterns(rows: ProjectMapping[], extra: string): ProjectMapping[] {
  return rows.map((r, i) => (i === 0 ? { ...r, referencePatterns: [...r.referencePatterns, extra] } : r));
}
const RULES_V2_AC3 = withSaoMaiPatterns(RULES_V1, SM_PATTERN);

// ---- Copy chính xác (mục UI của spec, GATE 2) ----

const TITLE = "Bộ rule log work";
const HOME_LINK = "Bộ rule log work";
const HOME_LINK_DESC =
  "Khai báo một lần các dự án bạn làm: log kiểu A hay B, ticket log, dấu hiệu nhận diện và mẫu tham chiếu. Không cần kết nối Jira.";
const NEVER_SAVED = "Chưa lưu lần nào";
const HEADER = (v: number, at: string) => `Phiên bản ${v} · Lưu lúc ${at} (giờ VN)`;
const EMPTY = "Chưa có dự án nào. Thêm dự án đầu tiên để khai báo cách log work của bạn.";
const ADD_ROW = "Thêm dự án";
const DIRTY = "Có thay đổi chưa lưu";
const SAVED = (v: number) => `Đã lưu phiên bản ${v}.`;
const UNCHANGED = (v: number) => `Không có thay đổi, vẫn là phiên bản ${v}.`;
const ISSUES = (n: number) => `Có ${n} lỗi, chưa lưu.`;
const CONFLICT_TITLE = "Bộ rule vừa được lưu ở nơi khác";
const CONFLICT_BODY = (v: number, at: string) =>
  `Bản trên app là phiên bản ${v}, lưu lúc ${at} (giờ VN). Thay đổi ở trang này chưa được lưu. Tải bản mới nhất sẽ bỏ các thay đổi đó.`;
const RELOAD = "Tải bản mới nhất";
const ROW_TITLE = (i: number, name: string) => (name ? `Dự án ${i + 1} · ${name}` : `Dự án ${i + 1}`);
const LINE = (k: number, text: string) => `Dòng ${k}: ${text}`;
const ERR = {
  log_ticket_required: "Dự án kiểu B cần ticket log mặc định.",
  invalid_ticket: "Ticket không đúng dạng khoá Jira, vd ABC-123.",
  duplicate_work_type: "Trùng với một loại việc phía trên của dự án này.",
  duplicate_project: "Trùng tên với một dự án phía trên.",
  patterns_required: "Cần ít nhất một mẫu tham chiếu.",
  pattern_whitespace: "Mẫu không được có khoảng trắng.",
  pattern_unknown_placeholder: "Chỉ dùng chỗ trống {số} hoặc {tên}, dấu { } phải đủ cặp.",
  pattern_no_placeholder: "Mẫu cần ít nhất một chỗ trống {số} hoặc {tên}.",
  pattern_adjacent_placeholders: "Hai chỗ trống không được đứng liền nhau.",
  pattern_no_literal: "Mẫu cần có ký tự cố định ngoài chỗ trống, vd ABC-{số}.",
} as const;

// ---- Dựng trạng thái "Given" (như 090–092) ----

async function createMember(harness: Harness, username: string, tools: Array<{ tool: string; projects?: string[] }>) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  await harness.setAccess(username, tools);
}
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
async function seedJiraUrl(adminApi: APIRequestContext) {
  const res = await adminApi.fetch(`${API}/admin/jira`, { method: "PUT", headers: { "content-type": "application/json" }, data: { baseUrl: JIRA_URL } });
  expect(res.status(), "seed địa chỉ Jira").toBe(200);
}
async function connectViaApi(api: APIRequestContext, token: string) {
  const res = await api.fetch(`${API}/connection`, { method: "PUT", headers: { "content-type": "application/json" }, data: { token } });
  expect(res.status(), `seed kết nối: ${await res.text()}`).toBe(200);
}
/** Given chung: đồng hồ server NOW, member mai (chỉ Worklog Assistant). Không đặt địa chỉ Jira, không kết nối. */
async function standard(harness: Harness) {
  await harness.setClock(NOW);
  await createMember(harness, MAI, WORKLOG_ONLY);
}

// ---- API và response ----

interface Body {
  status: number;
  text: string;
  json: unknown;
}
async function bodyOf(res: Pick<APIResponse, "status" | "text"> | Response): Promise<Body> {
  const text = await res.text();
  let json: unknown = undefined;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: res.status(), text, json };
}
const pathOf = (url: string) => new URL(url).pathname;
const isRulesPut = (r: Response) => r.request().method() === "PUT" && pathOf(r.url()) === RULES_API;
const isRulesWriteReq = (r: Request) => r.method() !== "GET" && pathOf(r.url()) === RULES_API;

async function getRules(api: APIRequestContext, query = ""): Promise<Body> {
  return bodyOf(await api.get(`${RULES_API}${query}`));
}
async function putRules(api: APIRequestContext, data: unknown): Promise<Body> {
  return bodyOf(await api.fetch(RULES_API, { method: "PUT", headers: { "content-type": "application/json" }, data }));
}
/** `GET /rules` 200 `{ ruleSet }` (chỉ khoá `ruleSet`). */
async function ruleSetOf(api: APIRequestContext): Promise<RuleSetDto | null> {
  const body = await getRules(api);
  expect(body.status, body.text).toBe(200);
  expect(Object.keys(body.json as object), "GET /rules: chỉ khoá ruleSet").toEqual(["ruleSet"]);
  return (body.json as { ruleSet: RuleSetDto | null }).ruleSet;
}
/** Bộ rule hiện hành đúng phiên bản / giờ lưu / dòng (thứ tự dòng giữ nguyên). */
async function expectRuleSet(api: APIRequestContext, version: number, savedAt: string, rows: ProjectMapping[]): Promise<RuleSetDto> {
  const rs = await ruleSetOf(api);
  expect(rs).toEqual({ id: expect.any(Number), version, savedAt, rows });
  return rs!;
}
/** Seed bộ rule qua API thật bằng phiên của người dùng. */
async function seedRules(api: APIRequestContext, baseVersion: number | null, rows: ProjectMapping[]): Promise<RuleSetDto> {
  const body = await putRules(api, { baseVersion, rows });
  expect(body.status, `seed bộ rule: ${body.text}`).toBe(200);
  return (body.json as { ruleSet: RuleSetDto }).ruleSet;
}

/** `[calls, myselfCalls, worklogReads]` của Jira giả. */
async function jiraCounters(harness: Harness): Promise<[number, number, number]> {
  return [await harness.jiraCalls(), await harness.jiraMyselfCalls(), await harness.jiraWorklogReads()];
}
/** Một request đi sau mọi request mà thao tác trước có thể đã gây ra: chờ nó xong rồi mới đếm. */
async function settle(page: Page) {
  await page.evaluate(async () => {
    await fetch("/api/health");
  });
}
/** Ghi mọi request ghi (không phải GET) tới `/api/worklog-assistant/rules` của các trang trong ngữ cảnh. */
function recordRuleWrites(context: BrowserContext): Request[] {
  const seen: Request[] = [];
  context.on("request", (r) => {
    if (isRulesWriteReq(r)) seen.push(r);
  });
  return seen;
}
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ---- Tương tác như người dùng ----

const rulesMain = (page: Page) => page.getByTestId("worklog-rules");
const rowOf = (page: Page, i: number) => page.locator(`[data-testid="worklog-rules-row"][data-index="${i}"]`);
const wtRowOf = (row: Locator, j: number) => row.locator(`[data-testid="worklog-rules-work-type-row"][data-index="${j}"]`);
const errorAt = (scope: Locator | Page, path: string) => scope.locator(`[data-testid="worklog-rules-field-error"][data-path="${path}"]`);

async function navIds(page: Page): Promise<Array<string | null>> {
  return page
    .getByTestId("app-sidebar")
    .locator('[data-testid^="nav-worklog-"]')
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
}
async function openRules(page: Page) {
  await page.goto(RULES_URL);
  await expect(rulesMain(page)).toHaveAttribute("data-state", "ready", T10);
}
async function expectHomeLink(page: Page) {
  const block = page.getByTestId("worklog-home-rules");
  await expect(block).toBeVisible(T10);
  const link = page.getByTestId("worklog-home-rules-link");
  await expect(link).toHaveCount(1);
  await expect(link).toHaveAccessibleName(HOME_LINK);
  await expect(link).toHaveAttribute("href", RULES_URL);
  await expect(block).toContainText(HOME_LINK_DESC);
}
/** Trang rule ở `ready`, chưa có bộ (hoặc form không dự án): câu trống, nút "Thêm dự án", "Chưa lưu lần nào". */
async function expectEmptyPage(page: Page) {
  const main = rulesMain(page);
  await expect(main).toHaveAttribute("data-state", "ready", T10);
  await expect(main).not.toHaveAttribute("data-version");
  await expect(main).toHaveAttribute("data-dirty", "false");
  await expect(page.getByRole("heading", { level: 1, name: TITLE, exact: true })).toBeVisible();
  await expect(page.getByTestId("worklog-rules-version")).toHaveText(NEVER_SAVED);
  await expect(page.getByTestId("worklog-rules-empty")).toHaveText(EMPTY);
  const add = page.getByTestId("worklog-rules-add-row");
  await expect(add).toHaveCount(1);
  await expect(add).toHaveText(ADD_ROW);
  await expect(add).toBeEnabled();
  await expect(page.getByTestId("worklog-rules-row")).toHaveCount(0);
  await expect(page.getByTestId("worklog-rules-dirty")).toHaveCount(0);
}
async function expectHeader(page: Page, version: number, at: string) {
  await expect(page.getByTestId("worklog-rules-version")).toHaveText(HEADER(version, at), T10);
  await expect(rulesMain(page)).toHaveAttribute("data-version", String(version));
}
async function expectDirty(page: Page) {
  await expect(page.getByTestId("worklog-rules-dirty")).toHaveText(DIRTY, T10);
  await expect(rulesMain(page)).toHaveAttribute("data-dirty", "true");
}
async function expectClean(page: Page) {
  await expect(page.getByTestId("worklog-rules-dirty")).toHaveCount(0, T10);
  await expect(rulesMain(page)).toHaveAttribute("data-dirty", "false");
}
/** Câu sau lưu 200 (`role="status"`), phiên bản form làm gốc, form sạch. */
async function expectSaved(page: Page, version: number, changed: boolean) {
  const saved = page.getByTestId("worklog-rules-saved");
  await expect(saved).toHaveText(changed ? SAVED(version) : UNCHANGED(version), T10);
  await expect(saved).toHaveAttribute("data-version", String(version));
  await expect(saved).toHaveAttribute("data-changed", String(changed));
  await expect(rulesMain(page)).toHaveAttribute("data-version", String(version));
  await expectClean(page);
  await expect(page.getByTestId("worklog-rules-field-error")).toHaveCount(0);
}
/** Bấm "Lưu"; trả response `PUT /rules` mà trang gửi (và request đi kèm). */
async function clickSave(page: Page): Promise<{ body: Body; sent: unknown }> {
  const resP = page.waitForResponse(isRulesPut, T10);
  await page.getByTestId("worklog-rules-save").click();
  const res = await resP;
  return { body: await bodyOf(res), sent: res.request().postDataJSON() as unknown };
}
/** Thêm một thẻ dự án (cuối danh sách) và điền theo `m` (danh sách chuỗi = mỗi dòng một mục, giữ nguyên dòng trống). */
async function addRow(page: Page, index: number, m: ProjectMapping) {
  await page.getByTestId("worklog-rules-add-row").click();
  const r = rowOf(page, index);
  await expect(r).toBeVisible(T10);
  await r.getByTestId("worklog-rules-project").fill(m.project);
  await r.getByTestId(m.kind === "A" ? "worklog-rules-kind-a" : "worklog-rules-kind-b").check();
  await r.getByTestId("worklog-rules-default-ticket").fill(m.defaultLogTicket ?? "");
  for (const [j, wt] of m.workTypeTickets.entries()) {
    await r.getByTestId("worklog-rules-add-work-type").click();
    const w = wtRowOf(r, j);
    await expect(w).toBeVisible(T10);
    await w.getByTestId("worklog-rules-work-type").fill(wt.workType);
    await w.getByTestId("worklog-rules-work-type-ticket").fill(wt.ticket);
  }
  await r.getByTestId("worklog-rules-prefixes").fill(m.signals.jiraPrefixes.join("\n"));
  await r.getByTestId("worklog-rules-repos").fill(m.signals.repos.join("\n"));
  await r.getByTestId("worklog-rules-keywords").fill(m.signals.keywords.join("\n"));
  await r.getByTestId("worklog-rules-patterns").fill(m.referencePatterns.join("\n"));
}
/** Thẻ dự án `i` hiện đúng `m` (dạng chuẩn). */
async function expectRow(page: Page, i: number, m: ProjectMapping) {
  const r = rowOf(page, i);
  await expect(r.getByRole("heading", { level: 2 })).toHaveText(ROW_TITLE(i, m.project), T10);
  await expect(r.getByTestId("worklog-rules-project")).toHaveValue(m.project);
  await expect(r.getByTestId("worklog-rules-kind-a")).toBeChecked({ checked: m.kind === "A" });
  await expect(r.getByTestId("worklog-rules-kind-b")).toBeChecked({ checked: m.kind === "B" });
  await expect(r.getByTestId("worklog-rules-default-ticket")).toHaveValue(m.defaultLogTicket ?? "");
  await expect(r.getByTestId("worklog-rules-work-type-row")).toHaveCount(m.workTypeTickets.length);
  for (const [j, wt] of m.workTypeTickets.entries()) {
    const w = wtRowOf(r, j);
    await expect(w.getByTestId("worklog-rules-work-type")).toHaveValue(wt.workType);
    await expect(w.getByTestId("worklog-rules-work-type-ticket")).toHaveValue(wt.ticket);
  }
  await expect(r.getByTestId("worklog-rules-prefixes")).toHaveValue(m.signals.jiraPrefixes.join("\n"));
  await expect(r.getByTestId("worklog-rules-repos")).toHaveValue(m.signals.repos.join("\n"));
  await expect(r.getByTestId("worklog-rules-keywords")).toHaveValue(m.signals.keywords.join("\n"));
  await expect(r.getByTestId("worklog-rules-patterns")).toHaveValue(m.referencePatterns.join("\n"));
}
async function expectRows(page: Page, rows: ProjectMapping[]) {
  await expect(page.getByTestId("worklog-rules-row")).toHaveCount(rows.length, T10);
  for (const [i, m] of rows.entries()) await expectRow(page, i, m);
}
/** Lỗi `{ path, code }` gắn dưới ô trong `scope`, câu đúng copy; ô có `aria-invalid` và mô tả chứa câu lỗi. */
async function expectFieldError(scope: Locator, path: string, code: string, text: string, control: Locator) {
  const e = errorAt(scope, path);
  await expect(e).toHaveCount(1, T10);
  await expect(e).toHaveAttribute("data-code", code);
  await expect(e).toHaveText(text);
  await expect(control).toHaveAttribute("aria-invalid", "true");
  await expect(control).toHaveAccessibleDescription(new RegExp(escapeRe(text)));
}
/** Mọi lỗi theo ô trong `scope`, theo thứ tự DOM: `{ path, code, text }`. */
async function fieldErrors(scope: Locator | Page): Promise<Array<{ path: string | null; code: string | null; text: string }>> {
  return scope
    .getByTestId("worklog-rules-field-error")
    .evaluateAll((els) => els.map((e) => ({ path: e.getAttribute("data-path"), code: e.getAttribute("data-code"), text: (e.textContent ?? "").trim() })));
}
async function expectIssues(page: Page, n: number) {
  const issues = page.getByTestId("worklog-rules-issues");
  await expect(issues).toHaveText(ISSUES(n), T10);
  await expect(issues).toHaveAttribute("data-count", String(n));
}
/** Giả lập người dùng rời tab rồi quay lại (focus): sự kiện mà tải lại nền của TanStack Query nghe. */
async function refocus(page: Page) {
  for (const hidden of [true, false]) {
    await page.evaluate((h) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
      Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
      document.dispatchEvent(new Event("visibilitychange"));
      if (!h) window.dispatchEvent(new Event("focus"));
    }, hidden);
  }
}

// ---------------------------------------------------------------------------

test("AC-1 Lối vào và trạng thái trống, không cần Jira", async ({ page, baseURL, browser, harness }) => {
  await standard(harness);
  const mai = await pageAs(browser, harness, baseURL!, MAI);

  // Địa chỉ Jira chưa đặt: trang Kết nối Jira ở `unset`, vẫn có link.
  await mai.page.goto(HOME_URL);
  await expect(mai.page.getByTestId("worklog-home")).toHaveAttribute("data-state", "unset", T10);
  await expectHomeLink(mai.page);
  await settle(mai.page);
  const before = await jiraCounters(harness);

  await mai.page.getByTestId("worklog-home-rules-link").click();
  await expect(mai.page).toHaveURL(/\/worklog-assistant\/rules$/, T10);
  await expectEmptyPage(mai.page);
  // (192) Bộ rule có mục riêng, sáng ở trang rule.
  await expect(mai.page.getByTestId("nav-worklog-rules")).toHaveAttribute("aria-current", "page");
  await expect(mai.page.getByTestId("nav-worklog-day")).not.toHaveAttribute("aria-current", "page");
  await expect.poll(() => navIds(mai.page), T10).toEqual(["nav-worklog-day", "nav-worklog-calendar", "nav-worklog-home", "nav-worklog-rules"]);

  const res = await mai.page.request.get(RULES_API);
  expect(res.status()).toBe(200);
  expect(res.headers()["cache-control"] ?? "").toContain("no-store");
  expect(await res.json()).toEqual({ ruleSet: null });

  await settle(mai.page);
  expect(await jiraCounters(harness), "trang rule không gọi Jira").toEqual(before);

  // Địa chỉ Jira đã đặt và mai đã kết nối: trang Kết nối Jira ở `ready`, vẫn vào được trang rule.
  await seedJiraUrl(page.request);
  await harness.setJiraMyself({ token: T_MAI, user: J_MAI });
  await connectViaApi(mai.page.request, T_MAI);
  await mai.page.goto(HOME_URL);
  await expect(mai.page.getByTestId("worklog-home")).toHaveAttribute("data-state", "ready", T10);
  await expect(mai.page.getByTestId("worklog-jira-connection")).toHaveAttribute("data-state", "connected", T10);
  // (192) Đã kết nối thì lối vào là mục menu, không còn khối link trên trang.
  await expect(mai.page.getByTestId("worklog-home-rules")).toHaveCount(0);
  await expect(mai.page.getByTestId("nav-worklog-rules")).toHaveAttribute("href", RULES_URL);
  await settle(mai.page);
  const connected = await jiraCounters(harness);

  await mai.page.getByTestId("nav-worklog-rules").click();
  await expect(mai.page).toHaveURL(/\/worklog-assistant\/rules$/, T10);
  await expectEmptyPage(mai.page);
  await expect(mai.page.getByTestId("nav-worklog-rules")).toHaveAttribute("aria-current", "page");
  expect(await ruleSetOf(mai.page.request)).toBeNull();
  await settle(mai.page);
  expect(await jiraCounters(harness), "trang rule không gọi Jira (đã kết nối)").toEqual(connected);
  await mai.ctx.close();
});

test("AC-2 Lưu bộ rule đầu tiên thành phiên bản 1, đã chuẩn hoá", async ({ page, context, baseURL, harness }) => {
  await standard(harness);
  await actAs(harness, context, baseURL!, MAI);
  await openRules(page);
  await expectEmptyPage(page);

  await addRow(page, 0, RULES_INPUT[0]!);
  await addRow(page, 1, RULES_INPUT[1]!);
  await expectDirty(page);

  const { body, sent } = await clickSave(page);
  expect(body.status, body.text).toBe(200);
  expect(body.json).toEqual({ changed: true, ruleSet: { id: expect.any(Number), version: 1, savedAt: NOW_ISO, rows: RULES_V1 } });
  // Client gửi nguyên các dòng (kể cả dòng trống); ticket mặc định trống gửi null; baseVersion null khi chưa có bộ.
  const s = sent as { baseVersion: unknown; rows: Array<{ defaultLogTicket: unknown; signals: { keywords: unknown } }> };
  expect(s.baseVersion).toBeNull();
  expect(s.rows).toHaveLength(2);
  expect(s.rows[0]!.signals.keywords).toEqual(["sao mai", "", "sao mai"]);
  expect(s.rows[1]!.defaultLogTicket).toBeNull();

  await expectSaved(page, 1, true);
  await expectHeader(page, 1, "10:00 11/12/2026");
  await expectRows(page, RULES_V1);

  await page.reload();
  await expect(rulesMain(page)).toHaveAttribute("data-state", "ready", T10);
  await expectHeader(page, 1, "10:00 11/12/2026");
  await expectRows(page, RULES_V1);
  await expectClean(page);

  await expectRuleSet(page.request, 1, NOW_ISO, RULES_V1);
  await settle(page);
  expect(await jiraCounters(harness), "lưu bộ rule không gọi Jira").toEqual([0, 0, 0]);
});

test("AC-3 Mỗi lần lưu có thay đổi là một phiên bản; không đổi thì giữ phiên bản; Huỷ thay đổi", async ({ page, context, baseURL, harness }) => {
  await standard(harness);
  await actAs(harness, context, baseURL!, MAI);
  await seedRules(page.request, null, RULES_INPUT);
  await openRules(page);
  await expectHeader(page, 1, "10:00 11/12/2026");
  await expectRows(page, RULES_V1);

  // Thêm mẫu "SM-{số}" cho Sao Mai, lưu lúc 11:30 giờ VN.
  await harness.setClock(LATER);
  await rowOf(page, 0).getByTestId("worklog-rules-patterns").fill(RULES_V2_AC3[0]!.referencePatterns.join("\n"));
  await expectDirty(page);
  const first = await clickSave(page);
  expect(first.body.status, first.body.text).toBe(200);
  expect((first.sent as { baseVersion: unknown }).baseVersion).toBe(1);
  expect(first.body.json).toEqual({ changed: true, ruleSet: { id: expect.any(Number), version: 2, savedAt: LATER_ISO, rows: RULES_V2_AC3 } });
  await expectSaved(page, 2, true);
  await expectHeader(page, 2, "11:30 11/12/2026");

  // Lưu lần nữa không sửa gì: không tạo phiên bản.
  const again = await clickSave(page);
  expect(again.body.status, again.body.text).toBe(200);
  expect((again.sent as { baseVersion: unknown }).baseVersion).toBe(2);
  expect(again.body.json).toEqual({ changed: false, ruleSet: { id: expect.any(Number), version: 2, savedAt: LATER_ISO, rows: RULES_V2_AC3 } });
  await expectSaved(page, 2, false);
  await expectHeader(page, 2, "11:30 11/12/2026");
  await expectRuleSet(page.request, 2, LATER_ISO, RULES_V2_AC3);

  // Khác dạng gõ nhưng cùng dạng chuẩn: changed false.
  const raw = await putRules(page.request, { baseVersion: 2, rows: withSaoMaiPatterns(RULES_INPUT, SM_PATTERN) });
  expect(raw.status, raw.text).toBe(200);
  expect(raw.json).toEqual({ changed: false, ruleSet: { id: expect.any(Number), version: 2, savedAt: LATER_ISO, rows: RULES_V2_AC3 } });

  // Huỷ thay đổi: form về phiên bản 2, không request ghi nào.
  const writes = recordRuleWrites(context);
  await rowOf(page, 1).getByTestId("worklog-rules-project").fill("Core");
  await expectDirty(page);
  await expect(page.getByTestId("worklog-rules-discard")).toBeEnabled();
  await page.getByTestId("worklog-rules-discard").click();
  await expectClean(page);
  await expect(page.getByTestId("worklog-rules-discard")).toBeDisabled();
  await expectRows(page, RULES_V2_AC3);
  await expectHeader(page, 2, "11:30 11/12/2026");
  await settle(page);
  expect(writes, "Huỷ thay đổi không gửi request ghi").toHaveLength(0);
  await expectRuleSet(page.request, 2, LATER_ISO, RULES_V2_AC3);
});

test("AC-4 Lỗi kiểm dòng ánh xạ hiện đúng ô, không lưu gì", async ({ page, context, baseURL, harness }) => {
  await standard(harness);
  await actAs(harness, context, baseURL!, MAI);
  await seedRules(page.request, null, RULES_INPUT);
  await openRules(page);
  await expectRows(page, RULES_V1);

  const sm = rowOf(page, 0);
  // Xoá ticket log mặc định của Sao Mai (kiểu B); ticket loại việc "họp" thành "SM 2"; thêm loại việc "Họp" thứ hai.
  await sm.getByTestId("worklog-rules-default-ticket").fill("");
  await wtRowOf(sm, 0).getByTestId("worklog-rules-work-type-ticket").fill("SM 2");
  await sm.getByTestId("worklog-rules-add-work-type").click();
  await expect(wtRowOf(sm, 1)).toBeVisible(T10);
  await wtRowOf(sm, 1).getByTestId("worklog-rules-work-type").fill("Họp");
  await wtRowOf(sm, 1).getByTestId("worklog-rules-work-type-ticket").fill("SMLOG-3");
  // Thêm dự án thứ ba kiểu A tên "sao mai" (trùng, khác hoa thường) với mẫu "X-{số}".
  await addRow(page, 2, mapping({ project: "sao mai", kind: "A", referencePatterns: ["X-{số}"] }));

  const { body } = await clickSave(page);
  expect(body.status, body.text).toBe(400);
  expect(body.json).toEqual({
    error: "invalid_rule_set",
    issues: [
      { path: "rows.0.defaultLogTicket", code: "log_ticket_required" },
      { path: "rows.0.workTypeTickets.0.ticket", code: "invalid_ticket" },
      { path: "rows.0.workTypeTickets.1.workType", code: "duplicate_work_type" },
      { path: "rows.2.project", code: "duplicate_project" },
    ],
  });

  await expectIssues(page, 4);
  await expect(page.getByTestId("worklog-rules-field-error")).toHaveCount(4);
  await expectFieldError(sm, "rows.0.defaultLogTicket", "log_ticket_required", ERR.log_ticket_required, sm.getByTestId("worklog-rules-default-ticket"));
  await expectFieldError(
    sm,
    "rows.0.workTypeTickets.0.ticket",
    "invalid_ticket",
    ERR.invalid_ticket,
    wtRowOf(sm, 0).getByTestId("worklog-rules-work-type-ticket"),
  );
  await expectFieldError(
    sm,
    "rows.0.workTypeTickets.1.workType",
    "duplicate_work_type",
    ERR.duplicate_work_type,
    wtRowOf(sm, 1).getByTestId("worklog-rules-work-type"),
  );
  const third = rowOf(page, 2);
  await expectFieldError(third, "rows.2.project", "duplicate_project", ERR.duplicate_project, third.getByTestId("worklog-rules-project"));
  // Ô không lỗi không bị đánh dấu.
  await expect(sm.getByTestId("worklog-rules-project")).not.toHaveAttribute("aria-invalid", "true");
  await expect(wtRowOf(sm, 0).getByTestId("worklog-rules-work-type")).not.toHaveAttribute("aria-invalid", "true");

  // Không lưu gì; form giữ nguyên những gì mai gõ.
  await expectHeader(page, 1, "10:00 11/12/2026");
  await expectDirty(page);
  await expect(page.getByTestId("worklog-rules-saved")).not.toBeVisible();
  await expectRuleSet(page.request, 1, NOW_ISO, RULES_V1);
  await expect(sm.getByTestId("worklog-rules-default-ticket")).toHaveValue("");
  await expect(wtRowOf(sm, 0).getByTestId("worklog-rules-work-type-ticket")).toHaveValue("SM 2");
  await expect(wtRowOf(sm, 1).getByTestId("worklog-rules-work-type")).toHaveValue("Họp");
  await expect(wtRowOf(sm, 1).getByTestId("worklog-rules-work-type-ticket")).toHaveValue("SMLOG-3");
  await expect(third.getByTestId("worklog-rules-project")).toHaveValue("sao mai");
  await expect(third.getByTestId("worklog-rules-kind-a")).toBeChecked();
  await expect(third.getByTestId("worklog-rules-patterns")).toHaveValue("X-{số}");

  // Sửa một ô: lỗi của ô đó mất, tóm tắt đếm lỗi còn lại.
  await sm.getByTestId("worklog-rules-default-ticket").fill("SMLOG-1");
  await expect(errorAt(sm, "rows.0.defaultLogTicket")).toHaveCount(0, T10);
  await expect(sm.getByTestId("worklog-rules-default-ticket")).not.toHaveAttribute("aria-invalid", "true");
  await expectIssues(page, 3);

  // Sửa hết rồi lưu.
  await wtRowOf(sm, 0).getByTestId("worklog-rules-work-type-ticket").fill("SMLOG-2");
  await wtRowOf(sm, 1).getByTestId("worklog-rules-work-type").fill("review");
  await third.getByTestId("worklog-rules-project").fill("Sao Mai 2");
  await expect(page.getByTestId("worklog-rules-field-error")).toHaveCount(0, T10);
  await expect(page.getByTestId("worklog-rules-issues")).not.toBeVisible();
  const fixed = await clickSave(page);
  expect(fixed.body.status, fixed.body.text).toBe(200);
  await expectSaved(page, 2, true);
  await expect(page.getByTestId("worklog-rules-issues")).not.toBeVisible();
  const v2: ProjectMapping[] = [
    { ...RULES_V1[0]!, workTypeTickets: [{ workType: "họp", ticket: "SMLOG-2" }, { workType: "review", ticket: "SMLOG-3" }] },
    RULES_V1[1]!,
    mapping({ project: "Sao Mai 2", kind: "A", referencePatterns: ["X-{số}"] }),
  ];
  await expectRuleSet(page.request, 2, NOW_ISO, v2);
  await expectRows(page, v2);

  // Kiểu A không bắt buộc ticket mặc định.
  await sm.getByTestId("worklog-rules-kind-a").check();
  await sm.getByTestId("worklog-rules-default-ticket").fill("");
  const kindA = await clickSave(page);
  expect(kindA.body.status, kindA.body.text).toBe(200);
  await expectSaved(page, 3, true);
  const v3: ProjectMapping[] = [{ ...v2[0]!, kind: "A", defaultLogTicket: null }, v2[1]!, v2[2]!];
  await expectRuleSet(page.request, 3, NOW_ISO, v3);
  await expectRow(page, 0, v3[0]!);
});

test("AC-5 Mẫu tham chiếu: cú pháp hợp lệ và các lỗi", async ({ page, context, baseURL, harness }) => {
  await standard(harness);
  await actAs(harness, context, baseURL!, MAI);
  await openRules(page);
  await expectEmptyPage(page);
  await addRow(page, 0, mapping({ project: "Core API", kind: "A", referencePatterns: [] }));
  const row = rowOf(page, 0);
  const patterns = row.getByTestId("worklog-rules-patterns");

  // Mỗi dòng của ô mẫu một ca sai; "Dòng k" = dòng thứ k của ô.
  const bad: Array<[string, keyof typeof ERR]> = [
    ["CORE-123", "pattern_no_placeholder"],
    ["CORE-{số} x", "pattern_whitespace"],
    ["CORE-{id}", "pattern_unknown_placeholder"],
    ["CORE-{số", "pattern_unknown_placeholder"],
    ["{tên}{số}", "pattern_adjacent_placeholders"],
    ["{số}", "pattern_no_literal"],
  ];
  await patterns.fill(bad.map(([p]) => p).join("\n"));
  const first = await clickSave(page);
  expect(first.body.status, first.body.text).toBe(400);
  expect(first.body.json).toEqual({
    error: "invalid_rule_set",
    issues: bad.map(([, code], k) => ({ path: `rows.0.referencePatterns.${k}`, code })),
  });
  await expectIssues(page, bad.length);
  await expect.poll(() => fieldErrors(row), T10).toEqual(
    bad.map(([, code], k) => ({ path: `rows.0.referencePatterns.${k}`, code, text: LINE(k + 1, ERR[code]) })),
  );
  await expect(patterns).toHaveAttribute("aria-invalid", "true");
  await expect(patterns).toHaveAccessibleDescription(new RegExp(escapeRe(LINE(1, ERR.pattern_no_placeholder))));
  await expect(page.getByTestId("worklog-rules-version")).toHaveText(NEVER_SAVED);
  expect(await ruleSetOf(page.request), "không phiên bản nào được tạo").toBeNull();

  // Ô mẫu trống: lỗi cả ô (không có "Dòng k").
  await patterns.fill("");
  const empty = await clickSave(page);
  expect(empty.body.status, empty.body.text).toBe(400);
  expect(empty.body.json).toEqual({ error: "invalid_rule_set", issues: [{ path: "rows.0.referencePatterns", code: "patterns_required" }] });
  await expectIssues(page, 1);
  await expect.poll(() => fieldErrors(row), T10).toEqual([{ path: "rows.0.referencePatterns", code: "patterns_required", text: ERR.patterns_required }]);
  await expect(patterns).toHaveAttribute("aria-invalid", "true");
  expect(await ruleSetOf(page.request)).toBeNull();

  // Bí danh, ký tự regex là ký tự thường, mục trùng dạng chuẩn được gộp.
  const URL_PATTERN = "https://ghes.e2e.test/a.b/{tên}/issues/{số}?x=(1)*";
  await patterns.fill(["CORE-{so}", "org/{ten}#{so}", URL_PATTERN, "CORE-{số}"].join("\n"));
  const ok = await clickSave(page);
  expect(ok.body.status, ok.body.text).toBe(200);
  await expectSaved(page, 1, true);
  const want = mapping({ project: "Core API", kind: "A", referencePatterns: ["CORE-{số}", "org/{tên}#{số}", URL_PATTERN] });
  await expect(patterns).toHaveValue(want.referencePatterns.join("\n"));
  await expectRows(page, [want]);
  await expectRuleSet(page.request, 1, NOW_ISO, [want]);
});

test("AC-6 Giới hạn và thân request (API)", async ({ page, context, baseURL, harness }) => {
  await standard(harness);
  await actAs(harness, context, baseURL!, MAI);
  const api = page.request;
  const ok = (project: string, extra: Partial<Parameters<typeof mapping>[0]> = {}) => mapping({ project, referencePatterns: ["X-{số}"], ...extra });
  const range = <T>(n: number, f: (k: number) => T): T[] => Array.from({ length: n }, (_, k) => f(k));
  const expectRuleSetError = async (rows: unknown[], issues: Array<{ path: string; code: string }>) => {
    const body = await putRules(api, { baseVersion: null, rows });
    expect(body.status, body.text).toBe(400);
    expect(body.json, JSON.stringify(rows).slice(0, 200)).toEqual({ error: "invalid_rule_set", issues });
  };

  // 51 dự án hợp lệ.
  const tooMany = await putRules(api, { baseVersion: null, rows: range(51, (i) => ok(`Dự án ${i + 1}`)) });
  expect(tooMany.status, tooMany.text).toBe(400);
  expect((tooMany.json as { error: string }).error).toBe("invalid_rule_set");
  expect((tooMany.json as { issues: unknown[] }).issues).toContainEqual({ path: "rows", code: "too_many" });

  await expectRuleSetError([ok("Core API", { referencePatterns: range(11, (k) => `R${k + 1}-{số}`) })], [{ path: "rows.0.referencePatterns", code: "too_many" }]);
  await expectRuleSetError([ok("Core API", { jiraPrefixes: range(21, (k) => `P${k + 1}`) })], [{ path: "rows.0.signals.jiraPrefixes", code: "too_many" }]);
  await expectRuleSetError([ok("a".repeat(101))], [{ path: "rows.0.project", code: "too_long" }]);
  await expectRuleSetError([ok("Sao\u0007Mai")], [{ path: "rows.0.project", code: "invalid_text" }]);
  await expectRuleSetError([ok("Core API", { repos: ["a b"] })], [{ path: "rows.0.signals.repos.0", code: "has_whitespace" }]);
  await expectRuleSetError([ok("Core API", { jiraPrefixes: ["1AB"] })], [{ path: "rows.0.signals.jiraPrefixes.0", code: "invalid_prefix" }]);

  // Thân sai dạng: 400 invalid_input.
  const valid = [ok("Core API")];
  const invalidInputs: Array<[string, unknown]> = [
    ["thiếu baseVersion", { rows: valid }],
    ["khoá lạ userId", { baseVersion: null, rows: valid, userId: 2 }],
    ["kind C", { baseVersion: null, rows: [{ ...valid[0]!, kind: "C" }] }],
    ["rows không phải mảng", { baseVersion: null, rows: {} }],
    ["JSON hỏng", '{"baseVersion": null, "rows": ['],
  ];
  for (const [label, data] of invalidInputs) {
    const body = await putRules(api, data);
    expect(body.status, `${label}: ${body.text}`).toBe(400);
    expect(body.json, label).toEqual({ error: "invalid_input" });
  }
  const query = await getRules(api, "?x=1");
  expect(query.status, query.text).toBe(400);
  expect(query.json).toEqual({ error: "invalid_input" });

  expect(await ruleSetOf(api), "không request nào ở trên ghi gì").toBeNull();

  // Đủ mọi giới hạn trên: lưu được.
  const full = range(50, (i) =>
    mapping({
      project: `Dự án ${i + 1}`,
      kind: "B",
      defaultLogTicket: `LOG-${i + 1}`,
      workTypeTickets: range(20, (k) => ({ workType: `loại ${k + 1}`, ticket: `WT-${k + 1}` })),
      jiraPrefixes: range(20, (k) => `P${k + 1}`),
      repos: range(20, (k) => `org/repo-${k + 1}`),
      keywords: range(20, (k) => `từ khoá ${k + 1}`),
      referencePatterns: range(10, (k) => `R${k + 1}-{số}`),
    }),
  );
  const saved = await putRules(api, { baseVersion: null, rows: full });
  expect(saved.status, saved.text.slice(0, 500)).toBe(200);
  expect(saved.json).toEqual({ changed: true, ruleSet: { id: expect.any(Number), version: 1, savedAt: NOW_ISO, rows: full } });
  await expectRuleSet(api, 1, NOW_ISO, full);
});

test("AC-7 Hai tab: không ghi đè im lặng", async ({ page, context, baseURL, harness }) => {
  await standard(harness);
  await actAs(harness, context, baseURL!, MAI);
  await seedRules(page.request, null, RULES_INPUT);

  const tabA = page;
  const tabB = await context.newPage();
  await openRules(tabA);
  await openRules(tabB);
  await expectRows(tabA, RULES_V1);
  await expectRows(tabB, RULES_V1);

  // Tab A thêm "Ops" và lưu.
  const ops = mapping({ project: "Ops", kind: "A", referencePatterns: ["OPS-{số}"] });
  await addRow(tabA, 2, ops);
  const a = await clickSave(tabA);
  expect(a.body.status, a.body.text).toBe(200);
  await expectSaved(tabA, 2, true);
  const v2 = [...RULES_V1, ops];

  // Tab B (vẫn từ phiên bản 1) đổi tên "Core API" thành "Core"; focus lại tab không làm mất thay đổi, không đổi phiên bản gốc.
  await tabB.bringToFront();
  await rowOf(tabB, 1).getByTestId("worklog-rules-project").fill("Core");
  await expectDirty(tabB);
  await refocus(tabB);
  await settle(tabB);
  await expect(rowOf(tabB, 1).getByTestId("worklog-rules-project")).toHaveValue("Core");
  await expectDirty(tabB);
  await expect(rulesMain(tabB)).toHaveAttribute("data-version", "1");
  await expect(tabB.getByTestId("worklog-rules-row")).toHaveCount(2);

  // Tab B lưu: xung đột, không ghi đè.
  const b = await clickSave(tabB);
  expect((b.sent as { baseVersion: unknown }).baseVersion).toBe(1);
  expect(b.body.status, b.body.text).toBe(409);
  expect(b.body.json).toEqual({ error: "version_conflict", current: { version: 2, savedAt: NOW_ISO } });
  const conflict = tabB.getByTestId("worklog-rules-conflict");
  await expect(conflict).toBeVisible(T10);
  await expect(conflict).toHaveAttribute("data-current-version", "2");
  await expect(conflict).toContainText(CONFLICT_TITLE);
  await expect(conflict).toContainText(CONFLICT_BODY(2, "10:00 11/12/2026"));
  const reload = tabB.getByTestId("worklog-rules-reload");
  await expect(reload).toHaveText(RELOAD);
  await expect(tabB.getByTestId("worklog-rules-save")).toBeDisabled();
  await expect(rowOf(tabB, 1).getByTestId("worklog-rules-project")).toHaveValue("Core");
  await expectDirty(tabB);
  await expect(tabB.getByTestId("worklog-rules-saved")).not.toBeVisible();
  await expectRuleSet(tabB.request, 2, NOW_ISO, v2);

  // Tải bản mới nhất: bỏ thay đổi của B, form = phiên bản 2.
  await reload.click();
  await expect(conflict).toHaveCount(0, T10);
  await expectClean(tabB);
  await expectHeader(tabB, 2, "10:00 11/12/2026");
  await expectRows(tabB, v2);
  await expect(tabB.getByTestId("worklog-rules-save")).toBeEnabled();

  // baseVersion lệch qua API.
  const nullBase = await putRules(page.request, { baseVersion: null, rows: RULES_INPUT });
  expect(nullBase.status, nullBase.text).toBe(409);
  expect(nullBase.json).toEqual({ error: "version_conflict", current: { version: 2, savedAt: NOW_ISO } });
  const staleBase = await putRules(page.request, { baseVersion: 1, rows: RULES_INPUT });
  expect(staleBase.status, staleBase.text).toBe(409);
  expect(staleBase.json).toEqual({ error: "version_conflict", current: { version: 2, savedAt: NOW_ISO } });
  await expectRuleSet(page.request, 2, NOW_ISO, v2);
  await tabB.close();
});

test("AC-8 Bộ rule là của từng người; quyền", async ({ page, baseURL, browser, harness }) => {
  await standard(harness);
  await createMember(harness, AN, WORKLOG_ONLY);
  await createMember(harness, KHACH, TRANSLATOR_ONLY);

  const mai = await pageAs(browser, harness, baseURL!, MAI);
  const maiSet = await seedRules(mai.page.request, null, RULES_INPUT);
  expect(maiSet.version).toBe(1);

  // an: trang trống, API null, không thấy bộ của mai.
  const an = await pageAs(browser, harness, baseURL!, AN);
  await openRules(an.page);
  await expectEmptyPage(an.page);
  await expect(an.page.getByTestId("worklog-rules")).not.toContainText("Sao Mai");
  const anEmpty = await getRules(an.page.request);
  expect(anEmpty.status, anEmpty.text).toBe(200);
  expect(anEmpty.json).toEqual({ ruleSet: null });

  // an lưu bộ của mình qua UI: phiên bản của an bắt đầu từ 1; bộ của mai không đổi.
  const anRow = mapping({ project: "Dự án của An", kind: "A", referencePatterns: ["AN-{số}"] });
  await addRow(an.page, 0, anRow);
  const anSave = await clickSave(an.page);
  expect(anSave.body.status, anSave.body.text).toBe(200);
  await expectSaved(an.page, 1, true);
  const anSet = await expectRuleSet(an.page.request, 1, NOW_ISO, [anRow]);
  const maiAfter = await expectRuleSet(mai.page.request, 1, NOW_ISO, RULES_V1);
  expect(maiAfter.id).toBe(maiSet.id);
  expect(anSet.id).not.toBe(maiSet.id);
  const anRead = await getRules(an.page.request);
  for (const s of ["Sao Mai", "SMLOG", "sao-mai", "ghes.e2e.test"]) expect(anRead.text, `GET /rules của an chứa ${s}`).not.toContain(s);
  await an.ctx.close();
  await mai.ctx.close();

  // Admin thấy bộ của chính admin (trống).
  await openRules(page);
  await expectEmptyPage(page);
  await expect(page.getByTestId("worklog-rules")).not.toContainText("Sao Mai");
  await expect(page.getByTestId("nav-worklog-rules")).toHaveAttribute("aria-current", "page");
  await expect.poll(() => navIds(page), T10).toEqual(["nav-worklog-day", "nav-worklog-calendar", "nav-worklog-home", "nav-worklog-rules", "nav-worklog-jira-settings"]);
  const adminRead = await getRules(page.request);
  expect(adminRead.status, adminRead.text).toBe(200);
  expect(adminRead.json).toEqual({ ruleSet: null });

  // Người không được cấp tool.
  const khach = await pageAs(browser, harness, baseURL!, KHACH);
  for (const r of [await getRules(khach.page.request), await putRules(khach.page.request, { baseVersion: null, rows: [anRow] })]) {
    expect(r.status, r.text).toBe(403);
    expect(r.json).toEqual({ error: "forbidden" });
  }
  await khach.page.goto(RULES_URL);
  const noAccess = khach.page.getByTestId("no-access-page");
  await expect(noAccess).toBeVisible(T10);
  await expect(noAccess).toHaveAttribute("data-tool", TOOL);
  await expect(noAccess).toHaveAttribute("data-reason", "tool");
  await expect(khach.page).toHaveURL(/\/worklog-assistant\/rules$/);
  await expect(khach.page.getByTestId("worklog-rules")).toHaveCount(0);
  await khach.ctx.close();
  // khach không tạo được bộ nào; admin vẫn chưa có bộ.
  expect(await ruleSetOf(page.request)).toBeNull();
});
