// @story: 094
import { test, expect, type Harness } from "../support/harness";
import type { APIRequestContext, APIResponse, Browser, BrowserContext, Locator, Page, Request, Response } from "@playwright/test";

/**
 * Bộ rule: instruction văn xuôi, nhiều bộ, bộ đang dùng, xoá bộ (094). Mở rộng trang `/worklog-assistant/rules` của 093
 * (search param tuỳ chọn `set`), API `/api/worklog-assistant/rules` (hình dạng 093 đóng băng, nhắm bộ đang dùng; thân `PUT` nhận
 * thêm `ruleSetId?`, `instruction?`), route mới `/rule-sets`, `/rule-sets/:id`, `/active-rule-set`.
 *
 * Mọi trình duyệt của file này ở múi giờ America/Los_Angeles (như 093): nhãn "Lưu lúc" theo UTC+7 cố định trên chuỗi ISO.
 *
 * Không có route harness mới: bộ đầu tiên đặt bằng `PUT /rules` thân 093, bộ khác bằng `POST /rule-sets` rồi `PUT /rules` có
 * `ruleSetId`, luôn bằng phiên của chính người dùng. `POST /__test__/reset` làm rỗng hai bảng và đặt lại ID (093).
 * "Không gọi Jira" kiểm bằng `calls`, `myselfCalls`, `worklogReads` của `GET /__test__/worklog-assistant/jira`.
 *
 * Ô chọn bộ là `select` gốc, `option` `value` = id: chọn theo `value`. Mọi locator lặp lại đi qua testid (strict mode).
 */
const BROWSER_TZ = "America/Los_Angeles";
test.use({ timezoneId: BROWSER_TZ });

const T10 = { timeout: 10_000 };
const RULES_URL = "/worklog-assistant/rules";
const API = "/api/worklog-assistant";
const RULES_API = `${API}/rules`;
const SETS_API = `${API}/rule-sets`;
const ACTIVE_API = `${API}/active-rule-set`;
const setUrl = (id: number | string) => `${RULES_URL}?set=${id}`;
const setApi = (id: number | string) => `${SETS_API}/${id}`;

// ---- Dữ liệu giả của spec (đầu mục Acceptance criteria, như 093) ----

/** Đồng hồ server mặc định: 10:00 thứ Sáu 11/12/2026 giờ VN. */
const NOW = "2026-12-11T03:00:00Z";
const NOW_ISO = "2026-12-11T03:00:00.000Z";
/** AC-4: đổi tên lúc 11:30 giờ VN (giờ lưu của bộ không được đổi theo). */
const LATER = "2026-12-11T04:30:00Z";
const AT_10 = "10:00 11/12/2026";

const MAI = "mai";
const AN = "an";
const KHACH = "khach";
const PASSWORD = "mat-khau-thanh-vien-1";
const WORKLOG_ONLY = [{ tool: "worklog-assistant" }];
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
interface RuleSetSummaryDto {
  id: number;
  name: string;
  active: boolean;
  version: number | null;
  savedAt: string | null;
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
/** Dự án "Ops" của AC-2 (kiểu A, mẫu "OPS-{số}"), đã ở dạng chuẩn. */
const OPS = mapping({ project: "Ops", kind: "A", referencePatterns: ["OPS-{số}"] });

/** INSTR_INPUT (gõ / gửi nguyên văn) và dạng chuẩn INSTR_V. */
const INSTR_INPUT = "  Comment: [{ticket}] mô tả ngắn\n\nHọp: log vào ticket họp, làm tròn 15 phút  \n";
const INSTR_V = "Comment: [{ticket}] mô tả ngắn\n\nHọp: log vào ticket họp, làm tròn 15 phút";
const codePoints = (s: string) => [...s].length;

const SET1 = "Bộ rule 1";
const SET2 = "Dự án ngoài giờ";

// ---- Copy chính xác (mục UI của spec 093 + 094, GATE 2) ----

const TITLE = "Bộ rule log work";
const NEVER_SAVED = "Chưa lưu lần nào";
const HEADER = (v: number, at: string) => `Phiên bản ${v} · Lưu lúc ${at} (giờ VN)`;
const EMPTY = "Chưa có dự án nào. Thêm dự án đầu tiên để khai báo cách log work của bạn.";
const DIRTY = "Có thay đổi chưa lưu";
const SAVED = (v: number) => `Đã lưu phiên bản ${v}.`;
const UNCHANGED = (v: number) => `Không có thay đổi, vẫn là phiên bản ${v}.`;
const ISSUES = (n: number) => `Có ${n} lỗi, chưa lưu.`;

const ACTIVE_BADGE = "Đang dùng";
const ACTIVATE = "Dùng bộ này";
const OPT_ACTIVE = (name: string) => `${name} (đang dùng)`;
const OPT_DELETED = (name: string) => `${name} (đã xoá)`;
const VIEWING_ACTIVE = "Bộ đang dùng là bộ Worklog Assistant dùng để soạn nháp log work.";
const VIEWING_OTHER = (active: string) => `Bộ này chưa được dùng. Bộ đang dùng: ${active}.`;
const DELETE_HINT = "Không xoá được bộ đang dùng khi còn bộ khác: dùng bộ khác trước rồi xoá.";
const SETS_FULL = "Đã đủ 10 bộ rule.";
const COUNT = (n: number) => (n > 4000 ? `${n} / 4000 ký tự · quá ${n - 4000}` : `${n} / 4000 ký tự`);
const INSTR_TOO_LONG = "Dài quá 4000 ký tự.";
const NAME_DUPLICATE = "Đã có bộ rule tên này (không phân biệt chữ hoa, chữ thường).";
const DISCARD_TITLE = "Bỏ thay đổi chưa lưu?";
const DISCARD_BODY = (viewing: string, picked: string) =>
  `Bộ “${viewing}” có thay đổi chưa lưu. Mở bộ “${picked}” sẽ bỏ các thay đổi đó.`;
const DELETE_TITLE = (name: string) => `Xoá bộ “${name}”?`;
const DELETE_BODY = "Bộ này sẽ biến mất khỏi danh sách và không khôi phục được trên app.";
const DELETE_ONLY = "Đây là bộ duy nhất: xoá xong trang về trạng thái chưa có bộ rule.";
const OPEN_ACTIVE = "Mở bộ đang dùng";
const NOT_FOUND_TITLE = "Không tìm thấy bộ rule";
const NOT_FOUND_BODY = "Bộ rule này không có hoặc đã bị xoá.";
const GONE_TITLE = "Bộ rule này đã bị xoá ở nơi khác";
const GONE_BODY = "Thay đổi ở trang này chưa được lưu và vẫn còn đây để bạn chép lại. Mở bộ đang dùng sẽ bỏ các thay đổi đó.";

// ---- Dựng trạng thái "Given" (như 093) ----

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
/** Given chung: đồng hồ server NOW, member mai (chỉ Worklog Assistant, chưa đặt địa chỉ Jira). */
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
  // 204 không có thân; Chromium có lúc không trả được thân của response 204 quan sát qua trang ("No data found for resource").
  const text = res.status() === 204 ? "" : await res.text();
  let json: unknown = undefined;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: res.status(), text, json };
}
const pathOf = (url: string) => new URL(url).pathname;
/** Request ghi (không phải GET) tới API bộ rule: `/rules`, `/rule-sets…`, `/active-rule-set`. */
const isRuleWriteReq = (r: Request) => {
  const p = pathOf(r.url());
  return r.method() !== "GET" && (p === RULES_API || p === SETS_API || p.startsWith(`${SETS_API}/`) || p === ACTIVE_API);
};

async function send(api: APIRequestContext, method: string, url: string, data?: unknown): Promise<Body> {
  if (data === undefined) return bodyOf(await api.fetch(url, { method }));
  return bodyOf(await api.fetch(url, { method, headers: { "content-type": "application/json" }, data }));
}
const putRules = (api: APIRequestContext, data: unknown) => send(api, "PUT", RULES_API, data);
const postSet = (api: APIRequestContext, data: unknown) => send(api, "POST", SETS_API, data);
const patchSet = (api: APIRequestContext, id: number | string, data: unknown) => send(api, "PATCH", setApi(id), data);
const deleteSet = (api: APIRequestContext, id: number | string) => send(api, "DELETE", setApi(id));
const putActive = (api: APIRequestContext, data: unknown) => send(api, "PUT", ACTIVE_API, data);

/** `GET /rules` 200: chỉ khoá `ruleSet`, `ruleSet` đúng các khoá 093 (không instruction, không tên). */
async function ruleSetOf(api: APIRequestContext): Promise<RuleSetDto | null> {
  const body = await send(api, "GET", RULES_API);
  expect(body.status, body.text).toBe(200);
  expect(Object.keys(body.json as object), "GET /rules: chỉ khoá ruleSet").toEqual(["ruleSet"]);
  return (body.json as { ruleSet: RuleSetDto | null }).ruleSet;
}
async function expectRulesApi(api: APIRequestContext, id: number, version: number, savedAt: string, rows: ProjectMapping[]) {
  expect(await ruleSetOf(api)).toEqual({ id, version, savedAt, rows });
}
/** `GET /rule-sets` 200 `{ ruleSets }` (đúng toàn bộ thân). */
async function expectSetsApi(api: APIRequestContext, sets: RuleSetSummaryDto[]) {
  const body = await send(api, "GET", SETS_API);
  expect(body.status, body.text).toBe(200);
  expect(body.json).toEqual({ ruleSets: sets });
}
async function setsOf(api: APIRequestContext): Promise<RuleSetSummaryDto[]> {
  const body = await send(api, "GET", SETS_API);
  expect(body.status, body.text).toBe(200);
  return (body.json as { ruleSets: RuleSetSummaryDto[] }).ruleSets;
}
/** `GET /rule-sets/:id` 200 `{ ruleSet: RuleSetDetailDto }` (đúng toàn bộ thân). */
async function expectDetailApi(api: APIRequestContext, s: RuleSetSummaryDto & { rows: ProjectMapping[]; instruction: string }) {
  const body = await send(api, "GET", setApi(s.id));
  expect(body.status, body.text).toBe(200);
  expect(body.json).toEqual({ ruleSet: s });
}
function expectError(body: Body, status: number, json: unknown, label = "") {
  expect(body.status, `${label} ${body.text}`).toBe(status);
  expect(body.json, label).toEqual(json);
}
const summary = (id: number, name: string, active: boolean, version: number | null, savedAt: string | null): RuleSetSummaryDto => ({
  id,
  name,
  active,
  version,
  savedAt,
});

/** Seed bộ qua `PUT /rules` thật bằng phiên của người dùng; trả `ruleSet` của response. */
async function seedRules(api: APIRequestContext, data: Record<string, unknown>): Promise<RuleSetDto> {
  const body = await putRules(api, data);
  expect(body.status, `seed bộ rule: ${body.text}`).toBe(200);
  return (body.json as { ruleSet: RuleSetDto }).ruleSet;
}
/** Tạo bộ qua `POST /rule-sets`; trả id. */
async function seedSet(api: APIRequestContext, name: string): Promise<number> {
  const body = await postSet(api, { name });
  expect(body.status, `tạo bộ "${name}": ${body.text}`).toBe(201);
  return (body.json as { ruleSet: RuleSetSummaryDto }).ruleSet.id;
}
/**
 * Given của AC-2…AC-6: "Bộ rule 1" (đang dùng) phiên bản 2 = RULES_V1 + INSTR_V (phiên bản 1 qua thân 093, phiên bản 2 chỉ đổi
 * instruction); "Dự án ngoài giờ" phiên bản 1 = [Ops] (tạo bằng `POST /rule-sets`, lưu bằng `PUT /rules` có `ruleSetId`).
 */
async function seedTwoSets(api: APIRequestContext): Promise<{ id1: number; id2: number }> {
  const v1 = await seedRules(api, { baseVersion: null, rows: RULES_INPUT });
  const v2 = await seedRules(api, { baseVersion: 1, rows: RULES_INPUT, instruction: INSTR_INPUT });
  expect(v2).toEqual({ id: v1.id, version: 2, savedAt: NOW_ISO, rows: RULES_V1 });
  const id2 = await seedSet(api, SET2);
  const s2 = await seedRules(api, { ruleSetId: id2, baseVersion: null, rows: [OPS] });
  expect(s2).toEqual({ id: id2, version: 1, savedAt: NOW_ISO, rows: [OPS] });
  return { id1: v1.id, id2 };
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
/** Ghi mọi request ghi tới API bộ rule của các trang trong ngữ cảnh. */
function recordRuleWrites(context: BrowserContext): Request[] {
  const seen: Request[] = [];
  context.on("request", (r) => {
    if (isRuleWriteReq(r)) seen.push(r);
  });
  return seen;
}
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const urlRe = (path: string) => new RegExp(`${escapeRe(path)}$`);

// ---- Tương tác như người dùng ----

const rulesMain = (page: Page) => page.getByTestId("worklog-rules");
const rowOf = (page: Page, i: number) => page.locator(`[data-testid="worklog-rules-row"][data-index="${i}"]`);
const instruction = (page: Page) => page.getByTestId("worklog-rules-instruction");
const setSelect = (page: Page) => page.getByTestId("worklog-rules-set-select");
const dialog = (page: Page) => page.getByTestId("worklog-rules-set-dialog");

async function openPage(page: Page, url: string) {
  await page.goto(url);
  await expect(rulesMain(page)).toHaveAttribute("data-state", "ready", T10);
}
/** `{ value, text, disabled }` của mọi `option` trong ô chọn bộ, theo thứ tự. */
async function setOptions(page: Page): Promise<Array<{ value: string; text: string; disabled: boolean }>> {
  return setSelect(page)
    .locator("option")
    .evaluateAll((els) =>
      els.map((e) => ({ value: e.getAttribute("value") ?? "", text: (e.textContent ?? "").trim(), disabled: (e as HTMLOptionElement).disabled })),
    );
}
const opt = (id: number, text: string, disabled = false) => ({ value: String(id), text, disabled });
/**
 * Thanh chọn bộ khi đang xem bộ `viewing`: ô chọn đúng các mục, `value` = bộ đang xem; badge "Đang dùng" hoặc nút "Dùng bộ này";
 * câu dưới thanh; `worklog-rules` mang `data-set-id`, `data-active`.
 */
async function expectSetBar(
  page: Page,
  p: { viewing: number; active: boolean; activeName: string; options: Array<{ value: string; text: string; disabled: boolean }> },
) {
  await expect(page.getByTestId("worklog-rules-sets")).toBeVisible(T10);
  await expect.poll(() => setOptions(page), T10).toEqual(p.options);
  await expect(setSelect(page)).toHaveValue(String(p.viewing));
  await expect(rulesMain(page)).toHaveAttribute("data-set-id", String(p.viewing));
  await expect(rulesMain(page)).toHaveAttribute("data-active", String(p.active));
  if (p.active) {
    await expect(page.getByTestId("worklog-rules-set-active-badge")).toHaveText(ACTIVE_BADGE);
    await expect(page.getByTestId("worklog-rules-set-activate")).toHaveCount(0);
    await expect(page.getByTestId("worklog-rules-sets")).toContainText(VIEWING_ACTIVE);
  } else {
    await expect(page.getByTestId("worklog-rules-set-active-badge")).toHaveCount(0);
    await expect(page.getByTestId("worklog-rules-set-activate")).toHaveText(ACTIVATE);
    await expect(page.getByTestId("worklog-rules-set-activate")).toBeEnabled();
    await expect(page.getByTestId("worklog-rules-sets")).toContainText(VIEWING_OTHER(p.activeName));
  }
}
/** Trạng thái trống của 093 (chưa có bộ nào) + ô instruction trống, không thanh chọn bộ. */
async function expectNoSetPage(page: Page) {
  const main = rulesMain(page);
  await expect(main).toHaveAttribute("data-state", "ready", T10);
  await expect(main).not.toHaveAttribute("data-version");
  await expect(main).not.toHaveAttribute("data-set-id");
  await expect(main).not.toHaveAttribute("data-active");
  await expect(main).toHaveAttribute("data-dirty", "false");
  await expect(page.getByRole("heading", { level: 1, name: TITLE, exact: true })).toBeVisible();
  await expect(page.getByTestId("worklog-rules-version")).toHaveText(NEVER_SAVED);
  await expect(page.getByTestId("worklog-rules-empty")).toHaveText(EMPTY);
  await expect(page.getByTestId("worklog-rules-add-row")).toBeEnabled();
  await expect(page.getByTestId("worklog-rules-row")).toHaveCount(0);
  await expect(page.getByTestId("worklog-rules-sets")).toHaveCount(0);
  await expect(instruction(page)).toHaveValue("");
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
async function expectSaved(page: Page, version: number, changed: boolean) {
  const saved = page.getByTestId("worklog-rules-saved");
  await expect(saved).toHaveText(changed ? SAVED(version) : UNCHANGED(version), T10);
  await expect(saved).toHaveAttribute("data-version", String(version));
  await expect(saved).toHaveAttribute("data-changed", String(changed));
  await expect(rulesMain(page)).toHaveAttribute("data-version", String(version));
  await expectClean(page);
  await expect(page.getByTestId("worklog-rules-field-error")).toHaveCount(0);
}
async function expectCount(page: Page, n: number) {
  const c = page.getByTestId("worklog-rules-instruction-count");
  await expect(c).toHaveText(COUNT(n), T10);
  await expect(c).toHaveAttribute("data-count", String(n));
  await expect(c).toHaveAttribute("data-over", String(n > 4000));
}
/** Làm `action`, chờ response đầu tiên `method` tới đúng `path`; trả thân response và thân request. */
async function waitFor(page: Page, method: string, path: string, action: () => Promise<void>): Promise<{ body: Body; sent: unknown }> {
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
const clickSave = (page: Page) => waitFor(page, "PUT", RULES_API, () => page.getByTestId("worklog-rules-save").click());
const confirmDialog = (page: Page, method: string, path: string) =>
  waitFor(page, method, path, () => page.getByTestId("worklog-rules-set-dialog-confirm").click());
async function expectDialog(page: Page, kind: "new" | "rename" | "delete" | "discard") {
  await expect(dialog(page)).toBeVisible(T10);
  await expect(dialog(page)).toHaveAttribute("data-kind", kind);
}
async function cancelDialog(page: Page) {
  await page.getByTestId("worklog-rules-set-dialog-cancel").click();
  await expect(dialog(page)).toHaveCount(0, T10);
}
async function expectNameError(page: Page, code: string, text: string) {
  const e = page.getByTestId("worklog-rules-set-name-error");
  await expect(e).toHaveAttribute("data-code", code, T10);
  await expect(e).toHaveText(text);
  await expect(page.getByTestId("worklog-rules-set-name-input")).toHaveAttribute("aria-invalid", "true");
}
/** Thêm một thẻ dự án (cuối danh sách) và điền theo `m` (không loại việc). */
async function addRow(page: Page, index: number, m: ProjectMapping) {
  await page.getByTestId("worklog-rules-add-row").click();
  const r = rowOf(page, index);
  await expect(r).toBeVisible(T10);
  await r.getByTestId("worklog-rules-project").fill(m.project);
  await r.getByTestId(m.kind === "A" ? "worklog-rules-kind-a" : "worklog-rules-kind-b").check();
  await r.getByTestId("worklog-rules-default-ticket").fill(m.defaultLogTicket ?? "");
  await r.getByTestId("worklog-rules-prefixes").fill(m.signals.jiraPrefixes.join("\n"));
  await r.getByTestId("worklog-rules-repos").fill(m.signals.repos.join("\n"));
  await r.getByTestId("worklog-rules-keywords").fill(m.signals.keywords.join("\n"));
  await r.getByTestId("worklog-rules-patterns").fill(m.referencePatterns.join("\n"));
}
/** Các thẻ dự án hiện đúng tên dự án và mẫu tham chiếu (chi tiết từng ô đã khoá ở 093). */
async function expectRows(page: Page, rows: ProjectMapping[]) {
  await expect(page.getByTestId("worklog-rules-row")).toHaveCount(rows.length, T10);
  for (const [i, m] of rows.entries()) {
    await expect(rowOf(page, i).getByTestId("worklog-rules-project")).toHaveValue(m.project);
    await expect(rowOf(page, i).getByTestId("worklog-rules-patterns")).toHaveValue(m.referencePatterns.join("\n"));
  }
}

// ---------------------------------------------------------------------------

test("AC-1 Instruction thuộc phiên bản rule", async ({ page, context, baseURL, harness }) => {
  await standard(harness);
  await actAs(harness, context, baseURL!, MAI);
  const api = page.request;
  const v1 = await seedRules(api, { baseVersion: null, rows: RULES_INPUT });
  const id = v1.id;
  // Bộ tạo ngầm bằng thân 093: tên "Bộ rule 1", đang dùng, instruction rỗng.
  await expectSetsApi(api, [summary(id, SET1, true, 1, NOW_ISO)]);
  await expectDetailApi(api, { ...summary(id, SET1, true, 1, NOW_ISO), rows: RULES_V1, instruction: "" });

  await openPage(page, RULES_URL);
  await expectSetBar(page, { viewing: id, active: true, activeName: SET1, options: [opt(id, OPT_ACTIVE(SET1))] });
  await expectHeader(page, 1, AT_10);
  await expect(instruction(page)).toHaveValue("");
  await expectCount(page, 0);

  // Gõ INSTR_INPUT rồi lưu: phiên bản 2, ô hiện dạng chuẩn.
  await instruction(page).fill(INSTR_INPUT);
  await expectDirty(page);
  await expectCount(page, codePoints(INSTR_V));
  const first = await clickSave(page);
  expect(first.body.status, first.body.text).toBe(200);
  expect(first.body.json).toEqual({ changed: true, ruleSet: { id, version: 2, savedAt: NOW_ISO, rows: RULES_V1 } });
  const sent = first.sent as { ruleSetId?: unknown; baseVersion: unknown; instruction?: unknown; rows: unknown[] };
  expect(sent.ruleSetId).toBe(id);
  expect(sent.baseVersion).toBe(1);
  expect(sent.instruction, "trang gửi nguyên văn, server chuẩn hoá").toBe(INSTR_INPUT);
  expect(sent.rows).toHaveLength(2);
  await expectSaved(page, 2, true);
  await expectHeader(page, 2, AT_10);
  await expect(instruction(page)).toHaveValue(INSTR_V);
  await expectCount(page, codePoints(INSTR_V));

  await expectDetailApi(api, { ...summary(id, SET1, true, 2, NOW_ISO), rows: RULES_V1, instruction: INSTR_V });
  await expectRulesApi(api, id, 2, NOW_ISO, RULES_V1);

  // Lưu lần nữa không sửa gì: không tạo phiên bản.
  const again = await clickSave(page);
  expect(again.body.status, again.body.text).toBe(200);
  expect(again.body.json).toEqual({ changed: false, ruleSet: { id, version: 2, savedAt: NOW_ISO, rows: RULES_V1 } });
  expect((again.sent as { baseVersion: unknown }).baseVersion).toBe(2);
  await expectSaved(page, 2, false);

  // Sửa instruction rồi Huỷ thay đổi: về INSTR_V, không request ghi nào.
  const writes = recordRuleWrites(context);
  await instruction(page).fill("Comment: viết khác hẳn");
  await expectDirty(page);
  await page.getByTestId("worklog-rules-discard").click();
  await expectClean(page);
  await expect(instruction(page)).toHaveValue(INSTR_V);
  await settle(page);
  expect(writes, "Huỷ thay đổi không gửi request ghi").toHaveLength(0);

  // Client 093 (thân không instruction): không đổi gì, instruction không bị xoá.
  const old = await putRules(api, { baseVersion: 2, rows: RULES_INPUT });
  expectError(old, 200, { changed: false, ruleSet: { id, version: 2, savedAt: NOW_ISO, rows: RULES_V1 } }, "PUT /rules thân 093");
  await expectDetailApi(api, { ...summary(id, SET1, true, 2, NOW_ISO), rows: RULES_V1, instruction: INSTR_V });

  // Instruction 4001 ký tự: bộ đếm báo quá (không chặn), server trả too_long dưới ô instruction.
  const tooLong = "x".repeat(4001);
  await instruction(page).fill(tooLong);
  await expectCount(page, 4001);
  const bad = await clickSave(page);
  expectError(bad.body, 400, { error: "invalid_rule_set", issues: [{ path: "instruction", code: "too_long" }] }, "instruction 4001");
  const issues = page.getByTestId("worklog-rules-issues");
  await expect(issues).toHaveText(ISSUES(1), T10);
  await expect(issues).toHaveAttribute("data-count", "1");
  const err = page.locator('[data-testid="worklog-rules-field-error"][data-path="instruction"]');
  await expect(err).toHaveCount(1, T10);
  await expect(err).toHaveAttribute("data-code", "too_long");
  await expect(err).toHaveText(INSTR_TOO_LONG);
  await expect(instruction(page)).toHaveAttribute("aria-invalid", "true");
  await expect(instruction(page)).toHaveAccessibleDescription(new RegExp(escapeRe(INSTR_TOO_LONG)));
  await expect(page.getByTestId("worklog-rules-field-error")).toHaveCount(1);
  await expect(page.getByTestId("worklog-rules-saved")).not.toBeVisible();
  await expectHeader(page, 2, AT_10);
  await expectDirty(page);
  await expect(instruction(page)).toHaveValue(tooLong);
  await expectRulesApi(api, id, 2, NOW_ISO, RULES_V1);

  await page.reload();
  await expect(rulesMain(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(instruction(page)).toHaveValue(INSTR_V);
  await expectHeader(page, 2, AT_10);
  await expectClean(page);
});

test("AC-2 Nhiều bộ rule: tạo, xem, lưu độc lập", async ({ page, context, baseURL, harness }) => {
  await standard(harness);
  await actAs(harness, context, baseURL!, MAI);
  const api = page.request;
  const v1 = await seedRules(api, { baseVersion: null, rows: RULES_INPUT });
  const id1 = v1.id;
  await seedRules(api, { baseVersion: 1, rows: RULES_INPUT, instruction: INSTR_INPUT });
  await expectSetsApi(api, [summary(id1, SET1, true, 2, NOW_ISO)]);

  await openPage(page, RULES_URL);
  await expectSetBar(page, { viewing: id1, active: true, activeName: SET1, options: [opt(id1, OPT_ACTIVE(SET1))] });

  // "Bộ mới": tên gợi ý "Bộ rule 2"; tên trùng khác hoa thường → duplicate_name, không tạo gì.
  await page.getByTestId("worklog-rules-set-new").click();
  await expectDialog(page, "new");
  const nameInput = page.getByTestId("worklog-rules-set-name-input");
  await expect(nameInput).toHaveValue("Bộ rule 2");
  await nameInput.fill("bộ rule 1");
  const dup = await confirmDialog(page, "POST", SETS_API);
  expectError(dup.body, 409, { error: "duplicate_name" }, "POST trùng tên");
  expect(dup.sent).toEqual({ name: "bộ rule 1" });
  await expectNameError(page, "duplicate_name", NAME_DUPLICATE);
  await expectDialog(page, "new");
  await expectSetsApi(api, [summary(id1, SET1, true, 2, NOW_ISO)]);

  // Gõ lại: lỗi mất. Tạo "Dự án ngoài giờ": mở bộ mới, trống, không đang dùng.
  await nameInput.fill(SET2);
  await expect(page.getByTestId("worklog-rules-set-name-error")).toHaveCount(0, T10);
  const created = await confirmDialog(page, "POST", SETS_API);
  expect(created.body.status, created.body.text).toBe(201);
  const id2 = (created.body.json as { ruleSet: RuleSetSummaryDto }).ruleSet.id;
  expect(created.body.json).toEqual({ ruleSet: summary(id2, SET2, false, null, null) });
  expect(id2).not.toBe(id1);
  await expect(dialog(page)).toHaveCount(0, T10);
  await expect(page).toHaveURL(urlRe(setUrl(id2)), T10);
  await expect(rulesMain(page)).toHaveAttribute("data-state", "ready", T10);
  await expectSetBar(page, {
    viewing: id2,
    active: false,
    activeName: SET1,
    options: [opt(id1, OPT_ACTIVE(SET1)), opt(id2, SET2)],
  });
  await expect(page.getByTestId("worklog-rules-version")).toHaveText(NEVER_SAVED);
  await expect(rulesMain(page)).not.toHaveAttribute("data-version");
  await expect(page.getByTestId("worklog-rules-empty")).toHaveText(EMPTY);
  await expect(page.getByTestId("worklog-rules-row")).toHaveCount(0);
  await expect(instruction(page)).toHaveValue("");
  await expectClean(page);

  // Lưu bộ mới: phiên bản đếm riêng theo bộ; trang gửi ruleSetId của bộ mới, baseVersion null.
  await addRow(page, 0, OPS);
  const save = await clickSave(page);
  expect(save.body.status, save.body.text).toBe(200);
  expect(save.body.json).toEqual({ changed: true, ruleSet: { id: id2, version: 1, savedAt: NOW_ISO, rows: [OPS] } });
  const sent = save.sent as { ruleSetId?: unknown; baseVersion: unknown };
  expect(sent.ruleSetId).toBe(id2);
  expect(sent.baseVersion).toBeNull();
  await expectSaved(page, 1, true);
  await expectHeader(page, 1, AT_10);
  await expectSetsApi(api, [summary(id1, SET1, true, 2, NOW_ISO), summary(id2, SET2, false, 1, NOW_ISO)]);
  await expectDetailApi(api, { ...summary(id2, SET2, false, 1, NOW_ISO), rows: [OPS], instruction: "" });
  // Bộ đang dùng không đổi.
  await expectRulesApi(api, id1, 2, NOW_ISO, RULES_V1);

  // Đổi bộ khi form có thay đổi chưa lưu: hỏi trước; Huỷ thì ở lại với thay đổi.
  await rowOf(page, 0).getByTestId("worklog-rules-project").fill("Ops mới");
  await expectDirty(page);
  await setSelect(page).selectOption(String(id1));
  await expectDialog(page, "discard");
  await expect(dialog(page)).toContainText(DISCARD_TITLE);
  await expect(dialog(page)).toContainText(DISCARD_BODY(SET2, SET1));
  await cancelDialog(page);
  await expect(page).toHaveURL(urlRe(setUrl(id2)));
  await expect(setSelect(page)).toHaveValue(String(id2));
  await expect(rulesMain(page)).toHaveAttribute("data-set-id", String(id2));
  await expect(rowOf(page, 0).getByTestId("worklog-rules-project")).toHaveValue("Ops mới");
  await expectDirty(page);

  // Xác nhận bỏ thay đổi: mở "Bộ rule 1" (RULES_V1 + INSTR_V).
  await setSelect(page).selectOption(String(id1));
  await expectDialog(page, "discard");
  await page.getByTestId("worklog-rules-set-dialog-confirm").click();
  await expect(dialog(page)).toHaveCount(0, T10);
  await expect(page).toHaveURL(urlRe(setUrl(id1)), T10);
  await expect(rulesMain(page)).toHaveAttribute("data-state", "ready", T10);
  await expectSetBar(page, {
    viewing: id1,
    active: true,
    activeName: SET1,
    options: [opt(id1, OPT_ACTIVE(SET1)), opt(id2, SET2)],
  });
  await expectHeader(page, 2, AT_10);
  await expectRows(page, RULES_V1);
  await expect(instruction(page)).toHaveValue(INSTR_V);
  await expectClean(page);

  // Bộ mới đã có phiên bản 1: baseVersion null nữa là xung đột.
  const conflict = await putRules(api, { ruleSetId: id2, baseVersion: null, rows: [OPS] });
  expectError(conflict, 409, { error: "version_conflict", current: { version: 1, savedAt: NOW_ISO } }, "baseVersion null bộ mới");
  await expectSetsApi(api, [summary(id1, SET1, true, 2, NOW_ISO), summary(id2, SET2, false, 1, NOW_ISO)]);
});

test("AC-3 Chọn bộ đang dùng", async ({ page, context, baseURL, harness }) => {
  await standard(harness);
  await actAs(harness, context, baseURL!, MAI);
  const api = page.request;
  const { id1, id2 } = await seedTwoSets(api);

  await openPage(page, setUrl(id2));
  await expectSetBar(page, { viewing: id2, active: false, activeName: SET1, options: [opt(id1, OPT_ACTIVE(SET1)), opt(id2, SET2)] });
  await expectHeader(page, 1, AT_10);

  const writes = recordRuleWrites(context);
  const act = await waitFor(page, "PUT", ACTIVE_API, () => page.getByTestId("worklog-rules-set-activate").click());
  expect(act.sent).toEqual({ ruleSetId: id2 });
  expectError(act.body, 200, { ruleSets: [summary(id1, SET1, false, 2, NOW_ISO), summary(id2, SET2, true, 1, NOW_ISO)] }, "PUT /active-rule-set");
  await expectSetBar(page, { viewing: id2, active: true, activeName: SET2, options: [opt(id1, SET1), opt(id2, OPT_ACTIVE(SET2))] });
  // Không phiên bản nào được tạo; form không đổi.
  await expectHeader(page, 1, AT_10);
  await expectRows(page, [OPS]);
  await expectClean(page);
  await settle(page);
  expect(writes.map((r) => `${r.method()} ${pathOf(r.url())}`), "chỉ một request ghi: đặt bộ đang dùng").toEqual([`PUT ${ACTIVE_API}`]);

  await expectRulesApi(api, id2, 1, NOW_ISO, [OPS]);
  const sets = await setsOf(api);
  expect(sets).toEqual([summary(id1, SET1, false, 2, NOW_ISO), summary(id2, SET2, true, 1, NOW_ISO)]);
  expect(sets.filter((s) => s.active)).toHaveLength(1);

  // Mở trang không ?set: mở bộ đang dùng mới.
  await openPage(page, RULES_URL);
  await expectSetBar(page, { viewing: id2, active: true, activeName: SET2, options: [opt(id1, SET1), opt(id2, OPT_ACTIVE(SET2))] });
  await expectRows(page, [OPS]);
  await expect(instruction(page)).toHaveValue("");

  // Thân 093 không ruleSetId: lưu vào bộ đang dùng.
  const ops2 = mapping({ project: "Ops 2", kind: "A", referencePatterns: ["OPS2-{số}"] });
  const legacy = await putRules(api, { baseVersion: 1, rows: [OPS, ops2] });
  expectError(legacy, 200, { changed: true, ruleSet: { id: id2, version: 2, savedAt: NOW_ISO, rows: [OPS, ops2] } }, "PUT /rules thân 093");
  await expectSetsApi(api, [summary(id1, SET1, false, 2, NOW_ISO), summary(id2, SET2, true, 2, NOW_ISO)]);
  await expectDetailApi(api, { ...summary(id1, SET1, false, 2, NOW_ISO), rows: RULES_V1, instruction: INSTR_V });
  await expectRulesApi(api, id2, 2, NOW_ISO, [OPS, ops2]);
});

test("AC-4 Đổi tên bộ", async ({ page, context, baseURL, harness }) => {
  await standard(harness);
  await actAs(harness, context, baseURL!, MAI);
  const api = page.request;
  const { id1, id2 } = await seedTwoSets(api);

  await openPage(page, setUrl(id1));
  await expectSetBar(page, { viewing: id1, active: true, activeName: SET1, options: [opt(id1, OPT_ACTIVE(SET1)), opt(id2, SET2)] });
  // Đổi tên lúc 11:30 giờ VN: giờ lưu của bộ không đổi theo.
  await harness.setClock(LATER);

  await page.getByTestId("worklog-rules-set-rename").click();
  await expectDialog(page, "rename");
  const nameInput = page.getByTestId("worklog-rules-set-name-input");
  await expect(nameInput).toHaveValue(SET1);
  await nameInput.fill(SET2);
  const dup = await confirmDialog(page, "PATCH", setApi(id1));
  expectError(dup.body, 409, { error: "duplicate_name" }, "PATCH trùng tên");
  expect(dup.sent).toEqual({ name: SET2 });
  await expectNameError(page, "duplicate_name", NAME_DUPLICATE);
  await expectDialog(page, "rename");

  const NEW_NAME = "Sao Mai + Core";
  await nameInput.fill(NEW_NAME);
  const ok = await confirmDialog(page, "PATCH", setApi(id1));
  expectError(ok.body, 200, { ruleSet: summary(id1, NEW_NAME, true, 2, NOW_ISO) }, "PATCH đổi tên");
  await expect(dialog(page)).toHaveCount(0, T10);
  await expectSetBar(page, { viewing: id1, active: true, activeName: NEW_NAME, options: [opt(id1, OPT_ACTIVE(NEW_NAME)), opt(id2, SET2)] });
  await expectHeader(page, 2, AT_10);
  await expectRows(page, RULES_V1);
  await expect(instruction(page)).toHaveValue(INSTR_V);
  await expectClean(page);

  await expectSetsApi(api, [summary(id1, NEW_NAME, true, 2, NOW_ISO), summary(id2, SET2, false, 1, NOW_ISO)]);
  await expectRulesApi(api, id1, 2, NOW_ISO, RULES_V1);

  // Tên không hợp lệ qua API.
  const invalid: Array<[string, string]> = [
    ["", "required"],
    ["a".repeat(101), "too_long"],
    ["Sao\u0007Mai", "invalid_text"],
  ];
  for (const [name, code] of invalid) {
    expectError(await patchSet(api, id1, { name }), 400, { error: "invalid_name", code }, `PATCH tên ${code}`);
  }
  await expectSetsApi(api, [summary(id1, NEW_NAME, true, 2, NOW_ISO), summary(id2, SET2, false, 1, NOW_ISO)]);
});

test("AC-5 Xoá bộ", async ({ page, context, baseURL, harness }) => {
  await standard(harness);
  await actAs(harness, context, baseURL!, MAI);
  const api = page.request;
  const { id1, id2 } = await seedTwoSets(api);

  // Bộ đang dùng khi còn bộ khác: không xoá được.
  await openPage(page, setUrl(id1));
  await expectSetBar(page, { viewing: id1, active: true, activeName: SET1, options: [opt(id1, OPT_ACTIVE(SET1)), opt(id2, SET2)] });
  await expect(page.getByTestId("worklog-rules-set-delete")).toBeDisabled();
  await expect(page.getByTestId("worklog-rules-set-delete-hint")).toHaveText(DELETE_HINT);
  expectError(await deleteSet(api, id1), 409, { error: "rule_set_active" }, "DELETE bộ đang dùng");

  // Bộ không đang dùng: Huỷ thì bộ vẫn còn.
  await openPage(page, setUrl(id2));
  const del = page.getByTestId("worklog-rules-set-delete");
  await expect(del).toBeEnabled();
  const writes = recordRuleWrites(context);
  await del.click();
  await expectDialog(page, "delete");
  await expect(dialog(page)).toContainText(DELETE_TITLE(SET2));
  await expect(dialog(page)).toContainText(DELETE_BODY);
  await expect(dialog(page)).not.toContainText(DELETE_ONLY);
  await cancelDialog(page);
  await settle(page);
  expect(writes, "Huỷ xoá không gửi request ghi").toHaveLength(0);
  await expectSetsApi(api, [summary(id1, SET1, true, 2, NOW_ISO), summary(id2, SET2, false, 1, NOW_ISO)]);

  // Xác nhận: mở bộ đang dùng, thanh chọn chỉ còn "Bộ rule 1".
  await del.click();
  await expectDialog(page, "delete");
  const gone = await confirmDialog(page, "DELETE", setApi(id2));
  expect(gone.body.status, gone.body.text).toBe(204);
  await expect(dialog(page)).toHaveCount(0, T10);
  await expect(page).toHaveURL(urlRe(RULES_URL), T10);
  await expect(rulesMain(page)).toHaveAttribute("data-state", "ready", T10);
  await expectSetBar(page, { viewing: id1, active: true, activeName: SET1, options: [opt(id1, OPT_ACTIVE(SET1))] });
  await expectRows(page, RULES_V1);
  await expectSetsApi(api, [summary(id1, SET1, true, 2, NOW_ISO)]);

  // Bộ đã xoá: mọi route nhắm nó đều 404.
  expectError(await send(api, "GET", setApi(id2)), 404, { error: "not_found" }, "GET bộ đã xoá");
  expectError(await patchSet(api, id2, { name: "Hồi sinh" }), 404, { error: "not_found" }, "PATCH bộ đã xoá");
  expectError(await deleteSet(api, id2), 404, { error: "not_found" }, "DELETE bộ đã xoá");
  expectError(await putActive(api, { ruleSetId: id2 }), 404, { error: "not_found" }, "PUT /active-rule-set bộ đã xoá");
  expectError(await putRules(api, { ruleSetId: id2, baseVersion: 1, rows: [OPS] }), 404, { error: "rule_set_not_found" }, "PUT /rules bộ đã xoá");
  await expectSetsApi(api, [summary(id1, SET1, true, 2, NOW_ISO)]);

  // Xoá nốt bộ duy nhất: trang về trạng thái trống của 093.
  await expect(del).toBeEnabled();
  await expect(page.getByTestId("worklog-rules-set-delete-hint")).toHaveCount(0);
  await del.click();
  await expectDialog(page, "delete");
  await expect(dialog(page)).toContainText(DELETE_TITLE(SET1));
  await expect(dialog(page)).toContainText(DELETE_ONLY);
  const last = await confirmDialog(page, "DELETE", setApi(id1));
  expect(last.body.status, last.body.text).toBe(204);
  await expect(dialog(page)).toHaveCount(0, T10);
  await expect(page).toHaveURL(urlRe(RULES_URL), T10);
  await expectNoSetPage(page);
  expect(await ruleSetOf(api)).toBeNull();
  await expectSetsApi(api, []);

  // Lưu lại: bộ mới "Bộ rule 1", đang dùng, ID mới; trang gửi thân không ruleSetId.
  const fresh = mapping({ project: "Dự án mới", kind: "A", referencePatterns: ["NEW-{số}"] });
  await addRow(page, 0, fresh);
  const save = await clickSave(page);
  expect(save.body.status, save.body.text).toBe(200);
  const id3 = (save.body.json as { ruleSet: RuleSetDto }).ruleSet.id;
  expect(save.body.json).toEqual({ changed: true, ruleSet: { id: id3, version: 1, savedAt: NOW_ISO, rows: [fresh] } });
  const sent = save.sent as Record<string, unknown>;
  expect(sent.baseVersion).toBeNull();
  expect("ruleSetId" in sent, "chưa có bộ nào: thân không có ruleSetId").toBe(false);
  expect([id1, id2]).not.toContain(id3);
  await expectSaved(page, 1, true);
  await expectSetBar(page, { viewing: id3, active: true, activeName: SET1, options: [opt(id3, OPT_ACTIVE(SET1))] });
  await expectSetsApi(api, [summary(id3, SET1, true, 1, NOW_ISO)]);
  await expectRulesApi(api, id3, 1, NOW_ISO, [fresh]);
});

test("AC-6 Bộ của từng người, bộ bị xoá ở tab khác, quyền, giới hạn", async ({ baseURL, browser, harness }) => {
  await standard(harness);
  await createMember(harness, AN, WORKLOG_ONLY);
  await createMember(harness, KHACH, TRANSLATOR_ONLY);
  const mai = await pageAs(browser, harness, baseURL!, MAI);
  const maiApi = mai.page.request;
  const { id1, id2 } = await seedTwoSets(maiApi);
  const an = await pageAs(browser, harness, baseURL!, AN);
  const anApi = an.page.request;
  const anRow = mapping({ project: "Dự án của An", kind: "A", referencePatterns: ["AN-{số}"] });
  const anSet = await seedRules(anApi, { baseVersion: null, rows: [anRow] });
  const jiraBefore = await jiraCounters(harness);
  const maiSets = [summary(id1, SET1, true, 2, NOW_ISO), summary(id2, SET2, false, 1, NOW_ISO)];
  await expectSetsApi(maiApi, maiSets);

  // an không chạm được bộ của mai: mọi route đều 404.
  for (const id of [id1, id2]) {
    expectError(await send(anApi, "GET", setApi(id)), 404, { error: "not_found" }, `an GET ${id}`);
    expectError(await patchSet(anApi, id, { name: "Của An" }), 404, { error: "not_found" }, `an PATCH ${id}`);
    expectError(await deleteSet(anApi, id), 404, { error: "not_found" }, `an DELETE ${id}`);
    expectError(await putActive(anApi, { ruleSetId: id }), 404, { error: "not_found" }, `an PUT /active-rule-set ${id}`);
    expectError(await putRules(anApi, { ruleSetId: id, baseVersion: 1, rows: [anRow] }), 404, { error: "rule_set_not_found" }, `an PUT /rules ${id}`);
  }
  await expectSetsApi(anApi, [summary(anSet.id, SET1, true, 1, NOW_ISO)]);
  await expectSetsApi(maiApi, maiSets);
  await expectRulesApi(maiApi, id1, 2, NOW_ISO, RULES_V1);
  await expectDetailApi(maiApi, { ...maiSets[1]!, rows: [OPS], instruction: "" });
  await an.ctx.close();

  // Tab B sửa "Dự án ngoài giờ"; tab A xoá bộ đó; tab B lưu → bộ đã bị xoá ở nơi khác, form giữ thay đổi.
  const tabA = mai.page;
  const tabB = await mai.ctx.newPage();
  await openPage(tabB, setUrl(id2));
  await expectRows(tabB, [OPS]);
  await rowOf(tabB, 0).getByTestId("worklog-rules-project").fill("Ops sửa");
  await expectDirty(tabB);

  await openPage(tabA, setUrl(id2));
  await tabA.getByTestId("worklog-rules-set-delete").click();
  await expectDialog(tabA, "delete");
  const del = await confirmDialog(tabA, "DELETE", setApi(id2));
  expect(del.body.status, del.body.text).toBe(204);
  await expect(tabA).toHaveURL(urlRe(RULES_URL), T10);

  await tabB.bringToFront();
  const save = await clickSave(tabB);
  expect((save.sent as { ruleSetId?: unknown }).ruleSetId).toBe(id2);
  expectError(save.body, 404, { error: "rule_set_not_found" }, "tab B lưu bộ đã xoá");
  const goneNotice = tabB.getByTestId("worklog-rules-set-gone");
  await expect(goneNotice).toBeVisible(T10);
  await expect(goneNotice).toContainText(GONE_TITLE);
  await expect(goneNotice).toContainText(GONE_BODY);
  const goneLink = tabB.getByTestId("worklog-rules-open-active");
  await expect(goneLink).toHaveText(OPEN_ACTIVE);
  await expect(goneLink).toHaveAttribute("href", RULES_URL);
  await expect(rowOf(tabB, 0).getByTestId("worklog-rules-project")).toHaveValue("Ops sửa");
  await expectDirty(tabB);
  await expect(tabB.getByTestId("worklog-rules-save")).toBeDisabled();
  await expect(tabB.getByTestId("worklog-rules-saved")).not.toBeVisible();
  await expect.poll(() => setOptions(tabB), T10).toEqual([opt(id1, OPT_ACTIVE(SET1)), opt(id2, OPT_DELETED(SET2), true)]);
  await expect(setSelect(tabB)).toHaveValue(String(id2));
  await expect(tabB.getByTestId("worklog-rules-set-activate")).toHaveCount(0);
  await expect(tabB.getByTestId("worklog-rules-set-rename")).toBeDisabled();
  await expect(tabB.getByTestId("worklog-rules-set-delete")).toBeDisabled();
  await goneLink.click();
  await expect(tabB).toHaveURL(urlRe(RULES_URL), T10);
  await expect(rulesMain(tabB)).toHaveAttribute("data-state", "ready", T10);
  await expectSetBar(tabB, { viewing: id1, active: true, activeName: SET1, options: [opt(id1, OPT_ACTIVE(SET1))] });
  await expectRows(tabB, RULES_V1);
  await expectClean(tabB);
  await tabB.close();

  // ?set không phải số nguyên dương, hoặc bộ đã xoá: không tìm thấy bộ, có lối mở bộ đang dùng.
  for (const set of ["abc", String(id2)]) {
    await tabA.goto(setUrl(set));
    const main = rulesMain(tabA);
    await expect(main).toHaveAttribute("data-state", "not_found", T10);
    await expect(main).not.toHaveAttribute("data-set-id");
    await expect(main).not.toHaveAttribute("data-active");
    const nf = tabA.getByTestId("worklog-rules-not-found");
    await expect(nf).toBeVisible();
    await expect(nf).toContainText(NOT_FOUND_TITLE);
    await expect(nf).toContainText(NOT_FOUND_BODY);
    const link = tabA.getByTestId("worklog-rules-open-active");
    await expect(link).toHaveText(OPEN_ACTIVE);
    await expect(link).toHaveAttribute("href", RULES_URL);
    await expect(tabA.getByTestId("worklog-rules-sets")).toHaveCount(0);
    await expect(tabA.getByTestId("worklog-rules-save")).toHaveCount(0);
    await expect(tabA.getByTestId("worklog-rules-row")).toHaveCount(0);
  }
  await tabA.getByTestId("worklog-rules-open-active").click();
  await expect(tabA).toHaveURL(urlRe(RULES_URL), T10);
  await expect(rulesMain(tabA)).toHaveAttribute("data-state", "ready", T10);
  await expect(rulesMain(tabA)).toHaveAttribute("data-set-id", String(id1));

  // Tối đa 10 bộ còn sống (bộ đã xoá không tính).
  const extra: number[] = [];
  for (let k = 2; k <= 10; k++) extra.push(await seedSet(maiApi, `Bộ phụ ${k}`));
  expect((await setsOf(maiApi)).length).toBe(10);
  expectError(await postSet(maiApi, { name: "Bộ thứ 11" }), 409, { error: "too_many_rule_sets", max: 10 }, "bộ thứ 11");
  expect((await setsOf(maiApi)).length).toBe(10);
  await openPage(tabA, RULES_URL);
  await expect(tabA.getByTestId("worklog-rules-set-new")).toBeDisabled();
  await expect(tabA.getByTestId("worklog-rules-sets-full")).toHaveText(SETS_FULL);
  expect((await deleteSet(maiApi, extra[0]!)).status).toBe(204);
  const again = await postSet(maiApi, { name: "Bộ thứ 11" });
  expect(again.status, again.text).toBe(201);
  expect(again.json).toEqual({ ruleSet: summary((again.json as { ruleSet: RuleSetSummaryDto }).ruleSet.id, "Bộ thứ 11", false, null, null) });

  // Thân / query sai dạng: 400 invalid_input.
  expectError(await send(maiApi, "GET", `${SETS_API}?x=1`), 400, { error: "invalid_input" }, "GET /rule-sets?x=1");
  expectError(await send(maiApi, "GET", setApi(0)), 400, { error: "invalid_input" }, "GET /rule-sets/0");
  expectError(await postSet(maiApi, { name: "Bộ lạ", userId: 2 }), 400, { error: "invalid_input" }, "POST khoá lạ");
  expect((await setsOf(maiApi)).length).toBe(10);
  await settle(tabA);
  await mai.ctx.close();

  // Người không được cấp tool.
  const khach = await pageAs(browser, harness, baseURL!, KHACH);
  const kApi = khach.page.request;
  for (const [label, r] of [
    ["GET /rule-sets", await send(kApi, "GET", SETS_API)],
    ["POST /rule-sets", await postSet(kApi, { name: "Của khách" })],
    ["PUT /active-rule-set", await putActive(kApi, { ruleSetId: id1 })],
  ] as const) {
    expectError(r, 403, { error: "forbidden" }, `khach ${label}`);
  }
  expect(await jiraCounters(harness), "bộ rule không gọi Jira").toEqual(jiraBefore);
  await khach.ctx.close();
});
