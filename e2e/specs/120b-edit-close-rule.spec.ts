// @story: 120b
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { APIRequestContext, APIResponse, Browser, BrowserContext, Locator, Page } from "@playwright/test";

/**
 * Người thêm / admin sửa quy tắc đóng của board (120b). Board nguồn `app` có nút "Quy tắc đóng" trong ô Thao tác của hàng ở
 * `/admin/projects` (`admin-project-close-rule`, đứng trước nút gỡ; board `config` không có) và ở đầu Backlog cho member là người thêm
 * (`backlog-close-rule`, giữa `backlog-add-project` và `backlog-remove-project`; không phụ thuộc người xem khác). Cả hai mở hộp dùng chung
 * `close-rule-dialog` (`data-state="loading|error|ready|denied|gone|saved"`), mỗi lần mở gọi `POST /api/projects/:seq/close-rule/inspect`,
 * lưu bằng `PUT /api/projects/:seq/close-rule`. Quy tắc mới áp ở **vòng poll kế tiếp** (nhánh fake: `harness.runPoll()`); issue mở ra do
 * quy tắc mới không được báo hay tự dịch. Người thêm chỉ sửa được khi không còn ai khác ngoài admin được xem (cùng điều kiện gỡ của 120a:
 * member khác được cấp board, kể cả đang khoá, hoặc link mời còn hiệu lực có board → `409 shared_with_others`); admin sửa bất kể.
 *
 * Quy ước (spec 120b, như 118/120a): sau `reset` có admin mặc định `fake-user` (phiên sẵn trong context mặc định), `org:fake/1` (`seq` 1,
 * "Fake Project", nguồn `config`), danh sách owner rỗng. P2 = `org:fake/2` "Bảng thứ hai" nạp bằng `seedBoard` với Status
 * Todo/Doing/Done/Verified và ba issue mở trên GitHub: I_TODO (Todo), I_DONE (Done), I_VER (Verified). "mem1 thêm P2" = admin "Đặt owner"
 * `["fake"]`, mem1 gọi `POST /api/projects { url, statusField: "Status", closedStatuses: ["Done"] }` (P2 `seq` 2; wizard đã khoá ở 118) rồi
 * `harness.runPoll()` (lấy mốc: Backlog P2 mở 2, đóng 1). "mem1" = member `dong-nghiep`, translator, chưa có board; "mem2" = member
 * `dong-nghiep-hai`, translator, chỉ `org:fake/1`; mỗi member một context riêng. Lời gọi HTTP thô (`page.request`) chỉ ở chỗ AC ghi rõ
 * route. Copy lấy đúng mục UI-1…UI-3 của spec. Đổi cột trên GitHub = `seedBoard` lại (thay danh sách option và Status của issue).
 * Không cần harness mới.
 *
 * Không khẳng định thứ tự của nút so với công tắc "Hạn chế" của 119 (`admin-project-restricted*`, e2e 119 chưa khoá) và không khẳng định
 * câu bước Xác nhận của wizard (GATE 2 câu 1 chờ user).
 */
test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

const T10 = { timeout: 10_000 };
const NOW = "2026-12-01T03:00:00Z";
/** AC-3: I_NEW_DONE cập nhật sau mốc của P2, vòng poll thứ hai chạy sau đó. */
const AFTER_BASELINE = "2026-12-01T03:30:00Z";
const LATER = "2026-12-01T04:00:00Z";

const P2 = { owner: "fake", number: 2 };
const TITLE_1 = "Fake Project";
const TITLE_2 = "Bảng thứ hai";
const URL_P2 = "https://ghes.example/orgs/fake/projects/2";
const STATUS_OPTIONS = ["Todo", "Doing", "Done", "Verified"];
/** AC-6: cột "Done" đổi tên thành "完了" trên GitHub. */
const RENAMED_OPTIONS = ["Todo", "Doing", "完了", "Verified"];

const MEMBER = "dong-nghiep";
const MEMBER2 = "dong-nghiep-hai";
const PASSWORD = "mat-khau-dong-nghiep-1";
const NO_BOARD = [{ tool: "translator", projects: [] as string[] }];
const ONLY_P1 = [{ tool: "translator", projects: ["org:fake/1"] }];
const P1_P2 = [{ tool: "translator", projects: ["org:fake/1", "org:fake/2"] }];

const OWNERS_PATH = "/api/projects/member-owners";
const ADD_PATH = "/api/projects";
const rulePath = (seq: number | string) => `/api/projects/${seq}/close-rule`;
const inspectPath = (seq: number | string) => `/api/projects/${seq}/close-rule/inspect`;
const projectPath = (seq: number) => `/api/projects/${seq}`;
const RULE_DONE = { statusField: "Status", closedStatuses: ["Done"] };

// ---- Copy đã chốt (mục UI của spec 120b) ----

/** UI-1, UI-2: chữ nút ở cả hai nơi; `aria-label` của nút ở hàng admin. */
const BUTTON_TEXT = "Quy tắc đóng";
const adminButtonName = (name: string) => `Sửa quy tắc đóng của board ${name}`;
/** UI-3: tiêu đề. */
const dialogTitle = (name: string) => `Quy tắc đóng của board ${name}`;
const deniedTitle = (name: string) => `Không sửa được quy tắc đóng của board ${name}`;
/** UI-3 `ready`: câu thân (nguyên câu của wizard) + câu thứ hai chỉ admin có. */
const READY_BODY =
  "App coi issue là đã đóng khi issue bị đóng trên GitHub, hoặc khi nằm ở một cột bạn chọn dưới đây. Issue đã đóng không được dịch hay báo, kể cả comment mới.";
const READY_BODY_ADMIN_EXTRA = "Quy tắc dùng chung cho mọi người xem board này.";
const APPLY_NOTE =
  "Quy tắc mới áp dụng từ lần quét board kế tiếp (vài giây tới vài phút sau khi lưu), không phải ngay lúc bấm Lưu. Issue đã thấy trước đó mà mở ra theo quy tắc mới không được báo hay tự dịch lại; bấm Tải nội dung ở Backlog nếu cần đọc.";
const SAVE_TEXT = "Lưu quy tắc";
const CANCEL_TEXT = "Huỷ";
const CLOSE_TEXT = "Đóng";
/** `rulesSummary` khi không dùng field. */
const NO_FIELD_SUMMARY = "Không dùng field";
const NO_CLOSED_SUMMARY = "Chỉ dùng trạng thái đóng của issue";
/** UI-3 `saved`. */
const SAVED_CHANGED = "Đã lưu quy tắc đóng.";
const SAVED_APPLY =
  "Backlog, Inbox và việc dịch, báo đổi theo quy tắc mới sau lần quét board kế tiếp (vài giây tới vài phút).";
/** UI-3 `error` (502 `github_failed`, admin). */
const LOAD_ERROR_TITLE_ADMIN = "Không đọc được field của board từ GitHub";
const RETRY_TEXT = "Thử lại";
/** UI-3: cảnh báo tên lạ, `data-kind="options"`. */
const STALE_TITLE = "Quy tắc đang lưu có tên không còn trên board";
const staleOptionsBody = (list: string, field: string) =>
  `Cột ${list} không còn trong field “${field}” (có thể đã đổi tên hoặc bị xoá trên GitHub), nên đã bỏ chọn. Lưu thì quy tắc theo đúng những gì đang chọn dưới đây.`;
/** UI-3 lỗi khi lưu. */
const SAVE_ERROR_SHARED =
  "Không lưu được: board vừa được cấp cho người khác hoặc thêm vào link mời còn hiệu lực, nên chỉ admin sửa được quy tắc đóng. Nhờ admin sửa.";
const SAVE_ERROR_GONE = "Board không còn trong danh sách đang theo dõi, có thể vừa được gỡ ở nơi khác.";
/** UI-3 `denied` `shared_with_others` (member). */
const DENIED_SHARED_MEMBER =
  "Board này đã được cấp cho người khác hoặc có trong link mời còn hiệu lực, nên chỉ admin sửa được quy tắc đóng. Nhờ admin sửa nếu cần đổi cột đã đóng.";
/** 120a UI-2: tiêu đề khối, nơi focus về khi hàng của hộp không còn (UI-1). */
const LIST_HEADING = "Board đang theo dõi";
const CONFIG_NOTE = "Gỡ trong config.json";
/** Copy member không có lệnh vận hành, `config.json`, số member, link mời (UI "Quy tắc chọn biến thể"). */
const MEMBER_FORBIDDEN_WORDS = ["config.json", "GH_HOST", "pnpm", "gh auth", "xem log của app"];
const MEMBER_COUNT = /\d+\s*member/i;

// ---- Dữ liệu GitHub giả ----

function issue(nodeId: string, number: number, title: string, over: Partial<SeedIssue> = {}): SeedIssue {
  return {
    nodeId,
    repo: "acme/web",
    number,
    url: `https://ghes.example/acme/web/issues/${number}`,
    title,
    body: `${title}の詳細です。`,
    assignees: [],
    updatedAt: "2026-11-30T00:00:00Z",
    comments: [],
    ...over,
  };
}
const iTodo = () => issue("I_TODO", 41, "検索結果の並び順がおかしい", { status: "Todo" });
const iDone = (status = "Done") => issue("I_DONE", 42, "ログアウト後に戻るボタンで画面が見える", { status });
const iVer = () => issue("I_VER", 43, "通知メールの文字化けを修正", { status: "Verified" });
const I_NEW_DONE_TITLE = "CSV出力で日付がずれる";
const iNewDone = () => issue("I_NEW_DONE", 44, I_NEW_DONE_TITLE, { status: "Done", updatedAt: AFTER_BASELINE });

async function seedP2(harness: Harness, issues: SeedIssue[], statusOptions: string[] = STATUS_OPTIONS) {
  await harness.seedBoard({ project: P2, title: TITLE_2, issues, statusOptions });
}

// ---- Member (context riêng; context mặc định giữ phiên admin) ----

async function createMember(harness: Harness, username: string, tools: Array<{ tool: string; projects?: string[] }>) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  await harness.setAccess(username, tools);
}
async function memberContext(harness: Harness, browser: Browser, baseURL: string, username: string): Promise<BrowserContext> {
  const session = await harness.createSession(username);
  const ctx = await browser.newContext({ baseURL, timezoneId: "Asia/Ho_Chi_Minh" });
  await ctx.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
  return ctx;
}
/** Chạy `body` với một trang đã đăng nhập là `username` rồi đóng context. */
async function asMember(
  harness: Harness,
  browser: Browser,
  baseURL: string | undefined,
  username: string,
  body: (m: Page, ctx: BrowserContext) => Promise<void>,
) {
  const ctx = await memberContext(harness, browser, baseURL!, username);
  try {
    await body(await ctx.newPage(), ctx);
  } finally {
    await ctx.close();
  }
}

// ---- HTTP (như người dùng gửi từ trình duyệt của mình) ----

interface Body {
  status: number;
  text: string;
  json: unknown;
}
async function bodyOf(res: APIResponse): Promise<Body> {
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
async function expectError(body: Body, status: number, error: string, label: string) {
  expectStatus(body, status, label);
  expect(body.json, label).toEqual({ error });
}
/** Thân `{}` + JSON: router không cho `POST` thiếu thân (ADR-0044, chống CSRF). */
const inspect = (api: APIRequestContext, seq: number | string) => send(api, "POST", inspectPath(seq), {});
const putRule = (api: APIRequestContext, seq: number | string, rule: unknown) => send(api, "PUT", rulePath(seq), rule);

async function setOwners(admin: APIRequestContext, owners: string[]) {
  expectStatus(await send(admin, "PUT", OWNERS_PATH, { owners }), 200, `PUT ${OWNERS_PATH}`);
}
/** Link mời có translator + `projects` (tạo bằng phiên admin, như 058/120a AC-6). */
async function createInvite(admin: APIRequestContext, projects: string[]) {
  const res = await admin.post("/api/admin/invites", { data: { tools: [{ tool: "translator", projects }], expiresInDays: 7 } });
  expect(res.status(), `POST /api/admin/invites: ${await res.text()}`).toBe(201);
}

/**
 * "mem1 thêm P2" của spec: P2 có I_TODO, I_DONE, I_VER; admin đặt owner `["fake"]`; mem1 (và mem2 chỉ P1) được tạo; mem1 thêm P2 với
 * quy tắc Status/Done; một vòng poll lấy mốc P1, P2.
 */
async function mem1AddsP2(harness: Harness, browser: Browser, baseURL: string | undefined, page: Page) {
  await harness.setClock(NOW);
  await seedP2(harness, [iTodo(), iDone(), iVer()]);
  await setOwners(page.request, ["fake"]);
  await createMember(harness, MEMBER, NO_BOARD);
  await createMember(harness, MEMBER2, ONLY_P1);
  await asMember(harness, browser, baseURL, MEMBER, async (m) => {
    const res = await send(m.request, "POST", ADD_PATH, { url: URL_P2, ...RULE_DONE });
    expect(res.status, `POST ${ADD_PATH} P2 (mem1): ${res.text}`).toBeGreaterThanOrEqual(200);
    expect(res.status, `POST ${ADD_PATH} P2 (mem1): ${res.text}`).toBeLessThan(300);
    expect(res.json, `POST ${ADD_PATH} P2 (mem1)`).toMatchObject({ seq: 2 });
  });
  await harness.runPoll(); // BASELINE P1, P2
}

// ---- Tương tác như người dùng ----

async function open(page: Page, path: string) {
  await page.clock.setFixedTime(NOW);
  await page.goto(path);
}

const list = (page: Page): Locator => page.getByTestId("admin-projects-list");
const projectRow = (page: Page, seq: number): Locator => page.locator(`[data-testid="admin-project-row"][data-seq="${seq}"]`);
const rowSeqs = (page: Page) => page.getByTestId("admin-project-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-seq")));
const dialog = (page: Page): Locator => page.getByTestId("close-rule-dialog");
const option = (page: Page, name: string): Locator => page.locator(`[data-testid="close-rule-option"][data-option="${name}"]`);
const optionNames = (page: Page) => page.getByTestId("close-rule-option").evaluateAll((els) => els.map((e) => e.getAttribute("data-option")));
const backlogRow = (page: Page, id: string): Locator => page.locator(`[data-testid="backlog-row"][data-issue-id="${id}"]`);
const queueRow = (page: Page, id: string): Locator => page.locator(`[data-testid="queue-row"][data-issue-id="${id}"]`);
const testIdsIn = (scope: Locator, ids: string[]) =>
  scope.locator(ids.map((id) => `[data-testid="${id}"]`).join(", ")).evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
const isRulePut = (method: string, url: string, seq: number) => method === "PUT" && new URL(url).pathname === rulePath(seq);

/** Mở `/admin/projects` và chờ danh sách board tải xong. */
async function openAdminProjects(page: Page) {
  await open(page, "/admin/projects");
  await expect(page.getByTestId("admin-projects-page")).toBeVisible(T10);
  await expect(list(page)).toHaveAttribute("data-state", "ok", T10);
}
/** Mở Backlog của `seq` ở bộ lọc "Tất cả" (thấy cả dòng đã đóng) và chờ header (nơi có nút) hiện. */
async function openBacklog(page: Page, seq: number, title: string) {
  await open(page, `/backlog?project=${seq}&state=all`);
  await expect(page.getByTestId("backlog-project-title")).toHaveText(title, T10);
}
/** Số mở/đóng theo board ở bộ lọc của Backlog đang mở. */
async function expectCounts(page: Page, open: number, closed: number) {
  await expect(page.getByTestId("backlog-count-open")).toHaveText(String(open), T10);
  await expect(page.getByTestId("backlog-count-closed")).toHaveText(String(closed), T10);
}
/** Admin mở hộp sửa quy tắc của hàng `seq` (trang `/admin/projects` đã mở). */
async function openAdminDialog(page: Page, seq: number) {
  await projectRow(page, seq).getByTestId("admin-project-close-rule").click();
  await expect(dialog(page)).toHaveAttribute("data-seq", String(seq), T10);
}
/** Chờ hộp ở `ready`. */
async function expectReady(page: Page) {
  await expect(dialog(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(page.getByTestId("close-rule-save")).toBeVisible();
}
/** Bấm Lưu, trả thân phản hồi `PUT` mà trang nhận. */
async function saveAndCapture(page: Page, seq: number): Promise<{ status: number; json: unknown }> {
  const response = page.waitForResponse((r) => isRulePut(r.request().method(), r.url(), seq), T10);
  await page.getByTestId("close-rule-save").click();
  const res = await response;
  return { status: res.status(), json: await res.json().catch(() => undefined) };
}
/** Hộp ở `saved` với quy tắc tóm tắt `field` / `closed`, chỉ còn nút "Đóng". */
async function expectSaved(page: Page, field: string, closed: string) {
  const box = dialog(page);
  await expect(box).toHaveAttribute("data-state", "saved", T10);
  const saved = page.getByTestId("close-rule-saved");
  await expect(saved).toHaveAttribute("data-changed", "true");
  await expect(saved).toHaveAttribute("role", "status");
  await expect(saved).toContainText(SAVED_CHANGED);
  await expect(saved).toContainText(SAVED_APPLY);
  await expect(page.getByTestId("close-rule-saved-field")).toHaveText(field);
  await expect(page.getByTestId("close-rule-saved-closed")).toHaveText(closed);
  await expect(page.getByTestId("close-rule-save")).toHaveCount(0);
  await expect(page.getByTestId("close-rule-field")).toHaveCount(0);
  await expect(page.getByTestId("close-rule-apply-note")).toHaveCount(0);
  await expect(page.getByTestId("close-rule-cancel")).toHaveText(CLOSE_TEXT);
  await expect(page.getByTestId("close-rule-cancel")).toBeFocused();
}
async function expectNoMemberOpsCopy(box: Locator, label: string) {
  for (const w of MEMBER_FORBIDDEN_WORDS) await expect(box, `${label} chứa "${w}"`).not.toContainText(w);
  await expect(box, `${label} có số member`).not.toContainText(MEMBER_COUNT);
}

// ---------------------------------------------------------------------------

test("AC-1 Admin mở hộp sửa quy tắc đóng của board app; board cấu hình không có nút", async ({ page, browser, baseURL, harness }) => {
  await mem1AddsP2(harness, browser, baseURL, page);
  const rulePuts: string[] = [];
  page.on("request", (req) => {
    if (isRulePut(req.method(), req.url(), 2)) rulePuts.push(req.url());
  });

  await openAdminProjects(page);
  await expect.poll(() => rowSeqs(page), T10).toEqual(["1", "2"]);

  const row1 = projectRow(page, 1);
  await expect(row1).toHaveAttribute("data-source", "config");
  await expect(row1.getByTestId("admin-project-close-rule")).toHaveCount(0);
  await expect(row1.getByTestId("admin-project-config-note")).toHaveText(CONFIG_NOTE);

  const row2 = projectRow(page, 2);
  await expect(row2).toHaveAttribute("data-source", "app");
  const button = row2.getByTestId("admin-project-close-rule");
  await expect(button).toBeVisible();
  await expect(button).toHaveText(BUTTON_TEXT);
  await expect(button).toHaveAccessibleName(adminButtonName(TITLE_2));
  // Thứ tự DOM trong ô Thao tác: nút sửa quy tắc trước nút gỡ (không xét phần tử của 119).
  expect(await testIdsIn(row2, ["admin-project-close-rule", "admin-project-remove"])).toEqual([
    "admin-project-close-rule",
    "admin-project-remove",
  ]);

  await button.click();
  const box = dialog(page);
  await expect(box).toBeVisible(T10);
  await expect(box).toHaveAttribute("data-seq", "2");
  await expectReady(page);
  await expect(box.getByRole("heading", { name: dialogTitle(TITLE_2) })).toBeVisible();
  await expect(box).toContainText(READY_BODY);
  await expect(box).toContainText(READY_BODY_ADMIN_EXTRA);
  await expect(page.getByTestId("close-rule-current-field")).toHaveText("Status");
  await expect(page.getByTestId("close-rule-current-closed")).toHaveText("Done");

  await expect(page.getByTestId("close-rule-field")).toHaveAttribute("data-value", "Status");
  await expect(page.locator('[data-testid="close-rule-field-choice"][data-field="Status"]')).toBeChecked();
  await expect(page.getByTestId("close-rule-field-none")).not.toBeChecked();
  expect(await optionNames(page)).toEqual(STATUS_OPTIONS);
  await expect(option(page, "Todo")).not.toBeChecked();
  await expect(option(page, "Doing")).not.toBeChecked();
  await expect(option(page, "Done")).toBeChecked();
  await expect(option(page, "Verified")).not.toBeChecked();

  await expect(page.getByTestId("close-rule-stale")).toHaveCount(0);
  await expect(page.getByTestId("close-rule-apply-note")).toHaveText(APPLY_NOTE);
  await expect(page.getByTestId("close-rule-save")).toHaveText(SAVE_TEXT);
  const cancel = page.getByTestId("close-rule-cancel");
  await expect(cancel).toHaveText(CANCEL_TEXT);
  await expect(cancel).toBeFocused();

  await cancel.click();
  await expect(box).toHaveCount(0, T10);
  await expect(button).toBeFocused();
  expect(rulePuts, "PUT /api/projects/2/close-rule khi bấm Huỷ").toHaveLength(0);
});

test("AC-2 Admin lưu quy tắc mới: Backlog đổi sau lần quét kế tiếp, không trước", async ({ page, browser, baseURL, harness }) => {
  await mem1AddsP2(harness, browser, baseURL, page);
  await openBacklog(page, 2, TITLE_2);
  await expectCounts(page, 2, 1);
  await expect(backlogRow(page, "I_DONE")).toHaveAttribute("data-closed", "true");
  await expect(backlogRow(page, "I_VER")).toHaveAttribute("data-closed", "false");
  const toastsBefore = (await harness.toasts()).length;

  await openAdminProjects(page);
  await openAdminDialog(page, 2);
  await expectReady(page);
  await option(page, "Verified").check();
  await expect(option(page, "Done")).toBeChecked();
  const put = await saveAndCapture(page, 2);
  expect(put.status, "PUT /api/projects/2/close-rule").toBe(200);
  expect(put.json).toEqual({ seq: 2, rule: { statusField: "Status", closedStatuses: ["Done", "Verified"] }, changed: true });
  await expectSaved(page, "Status", "Done, Verified");

  // Chưa quét: Backlog chưa đổi.
  await openBacklog(page, 2, TITLE_2);
  await expectCounts(page, 2, 1);
  await expect(backlogRow(page, "I_VER")).toHaveAttribute("data-closed", "false");

  await harness.runPoll();
  await openBacklog(page, 2, TITLE_2);
  await expectCounts(page, 1, 2);
  await expect(backlogRow(page, "I_DONE")).toHaveAttribute("data-closed", "true");
  await expect(backlogRow(page, "I_VER")).toHaveAttribute("data-closed", "true");
  await expect(backlogRow(page, "I_TODO")).toHaveAttribute("data-closed", "false");

  const report = await harness.runTranslation();
  expect(report.ok, "không job dịch nào sau khi đổi quy tắc").toBe(0);
  expect(await harness.toasts(), "không toast mới").toHaveLength(toastsBefore);
});

test("AC-3 Bỏ field: chỉ issue đóng trên GitHub là đã đóng; issue mở ra không được báo hay tự dịch", async ({ page, browser, baseURL, harness }) => {
  await mem1AddsP2(harness, browser, baseURL, page);
  await seedP2(harness, [iTodo(), iDone(), iVer(), iNewDone()]);
  await harness.setClock(LATER);
  await harness.runPoll(); // I_NEW_DONE lưu chỉ có mốc vì đóng theo quy tắc
  await openBacklog(page, 2, TITLE_2);
  await expectCounts(page, 2, 2);
  await expect(backlogRow(page, "I_NEW_DONE")).toHaveAttribute("data-closed", "true");
  await expect(backlogRow(page, "I_NEW_DONE")).toHaveAttribute("data-loaded", "false");
  const toastsBefore = (await harness.toasts()).length;

  await openAdminProjects(page);
  await openAdminDialog(page, 2);
  await expectReady(page);
  await page.getByTestId("close-rule-field-none").check();
  await expect(page.getByTestId("close-rule-field")).toHaveAttribute("data-value", "");
  const put = await saveAndCapture(page, 2);
  expect(put.status, "PUT /api/projects/2/close-rule").toBe(200);
  expect(put.json).toEqual({ seq: 2, rule: { statusField: null, closedStatuses: [] }, changed: true });
  await expectSaved(page, NO_FIELD_SUMMARY, NO_CLOSED_SUMMARY);

  await harness.runPoll();
  await openBacklog(page, 2, TITLE_2);
  await expectCounts(page, 4, 0);
  await expect(backlogRow(page, "I_NEW_DONE")).toHaveAttribute("data-closed", "false");
  await expect(backlogRow(page, "I_NEW_DONE")).toHaveAttribute("data-loaded", "false");
  await expect(backlogRow(page, "I_DONE")).toHaveAttribute("data-closed", "false");

  await open(page, "/queue");
  await expect(page.getByTestId("queue-empty")).toBeVisible(T10);
  await expect(queueRow(page, "I_NEW_DONE")).toHaveCount(0);
  const report = await harness.runTranslation();
  expect(report.ok, "không job dịch nào cho issue mở ra").toBe(0);
  const toasts = await harness.toasts();
  expect(toasts, "không toast mới").toHaveLength(toastsBefore);
  expect(
    toasts.filter((t) => JSON.stringify(t).includes("I_NEW_DONE") || JSON.stringify(t).includes(I_NEW_DONE_TITLE)),
    "toast của I_NEW_DONE",
  ).toEqual([]);
});

test("AC-4 Người thêm sửa quy tắc khi chỉ mình (và admin) được xem; board đã chia sẻ thì chỉ admin sửa", async ({ page, browser, baseURL, harness }) => {
  await mem1AddsP2(harness, browser, baseURL, page);

  await asMember(harness, browser, baseURL, MEMBER, async (m) => {
    await openBacklog(m, 2, TITLE_2);
    const button = m.getByTestId("backlog-close-rule");
    await expect(button).toBeVisible(T10);
    await expect(button).toHaveText(BUTTON_TEXT);
    // Thứ tự trong nhóm hành động: thêm board → quy tắc đóng → gỡ board.
    expect(await testIdsIn(m.locator("body"), ["backlog-add-project", "backlog-close-rule", "backlog-remove-project"])).toEqual([
      "backlog-add-project",
      "backlog-close-rule",
      "backlog-remove-project",
    ]);

    await button.click();
    const box = dialog(m);
    await expect(box).toHaveAttribute("data-seq", "2", T10);
    await expectReady(m);
    await expect(box.getByRole("heading", { name: dialogTitle(TITLE_2) })).toBeVisible();
    await expect(box).toContainText(READY_BODY);
    await expect(box).not.toContainText(READY_BODY_ADMIN_EXTRA);
    await expectNoMemberOpsCopy(box, "hộp ready (member)");
    await option(m, "Verified").check();
    const put = await saveAndCapture(m, 2);
    expect(put.status, "PUT /api/projects/2/close-rule (mem1)").toBe(200);
    expect(put.json).toEqual({ seq: 2, rule: { statusField: "Status", closedStatuses: ["Done", "Verified"] }, changed: true });
    await expectSaved(m, "Status", "Done, Verified");
    await expectNoMemberOpsCopy(box, "hộp saved (member)");
    await m.getByTestId("close-rule-cancel").click();
    await expect(box).toHaveCount(0, T10);
    await expect(button).toBeFocused();

    await harness.runPoll();
    await openBacklog(m, 2, TITLE_2);
    await expectCounts(m, 1, 2);

    // Mở lại (ready), bỏ chọn Verified; trong lúc đó admin cấp P2 cho mem2 → lưu bị từ chối.
    await m.getByTestId("backlog-close-rule").click();
    await expectReady(m);
    await expect(option(m, "Verified")).toBeChecked();
    await option(m, "Verified").uncheck();
    await harness.setAccess(MEMBER2, P1_P2);
    const denied = await saveAndCapture(m, 2);
    expect(denied.status, "PUT /api/projects/2/close-rule (mem1, vừa cấp mem2)").toBe(409);
    expect(denied.json).toEqual({ error: "shared_with_others" });
    const error = m.getByTestId("close-rule-error");
    await expect(error).toHaveAttribute("data-error-code", "shared_with_others", T10);
    await expect(error).toHaveText(SAVE_ERROR_SHARED);
    await expect(error).toHaveAttribute("role", "alert");
    await expect(dialog(m)).toHaveAttribute("data-state", "ready");
    await expect(m.getByTestId("close-rule-save")).toHaveCount(0);
    await expect(m.getByTestId("close-rule-cancel")).toHaveText(CLOSE_TEXT);
    await expect(m.getByTestId("close-rule-cancel")).toBeFocused();
    await expect(option(m, "Verified")).toBeDisabled();
    await expectNoMemberOpsCopy(dialog(m), "hộp lỗi lưu (member)");

    // Tải lại: nút vẫn hiện (không phụ thuộc người xem khác), hộp ở denied.
    await openBacklog(m, 2, TITLE_2);
    await expect(m.getByTestId("backlog-close-rule")).toBeVisible(T10);
    await m.getByTestId("backlog-close-rule").click();
    const deniedBox = dialog(m);
    await expect(deniedBox).toHaveAttribute("data-state", "denied", T10);
    await expect(deniedBox).toHaveAttribute("data-reason", "shared_with_others");
    await expect(deniedBox.getByRole("heading", { name: deniedTitle(TITLE_2) })).toBeVisible();
    await expect(deniedBox).toContainText(DENIED_SHARED_MEMBER);
    await expect(m.getByTestId("close-rule-save")).toHaveCount(0);
    await expect(m.getByTestId("close-rule-field")).toHaveCount(0);
    await expect(m.getByTestId("close-rule-cancel")).toHaveText(CLOSE_TEXT);
    await expectNoMemberOpsCopy(deniedBox, "hộp denied (member)");
    await m.getByTestId("close-rule-cancel").click();
    await expect(deniedBox).toHaveCount(0, T10);
    await expect(m.getByTestId("backlog-close-rule")).toBeFocused();

    await expectError(await inspect(m.request, 2), 409, "shared_with_others", "POST inspect 2 (mem1, đã cấp mem2)");
    await expectError(await putRule(m.request, 2, RULE_DONE), 409, "shared_with_others", "PUT 2 (mem1, đã cấp mem2)");
  });

  await asMember(harness, browser, baseURL, MEMBER2, async (m2) => {
    await openBacklog(m2, 2, TITLE_2);
    await expect(backlogRow(m2, "I_TODO")).toBeVisible(T10);
    await expect(m2.getByTestId("backlog-close-rule")).toHaveCount(0);
    await expectError(await inspect(m2.request, 2), 409, "not_adder", "POST inspect 2 (mem2)");
    await expectError(await putRule(m2.request, 2, RULE_DONE), 409, "not_adder", "PUT 2 (mem2)");
    await expectError(await putRule(m2.request, 3, RULE_DONE), 404, "project_not_found", "PUT 3 (mem2, không tồn tại)");
  });

  await openBacklog(page, 2, TITLE_2);
  await expect(page.getByTestId("backlog-add-project")).toBeVisible(T10);
  await expect(page.getByTestId("backlog-close-rule")).toHaveCount(0);
  const adminPut = await putRule(page.request, 2, RULE_DONE);
  expectStatus(adminPut, 200, "PUT 2 (admin, board đã chia sẻ)");
  expect(adminPut.json).toEqual({ seq: 2, rule: RULE_DONE, changed: true });

  await asMember(harness, browser, baseURL, MEMBER, async (m) => {
    await expectError(await putRule(m.request, 1, RULE_DONE), 404, "project_not_found", "PUT 1 (mem1, ngoài phạm vi)");
  });

  // Không còn member khác, nhưng có link mời còn hiệu lực chứa P2.
  await harness.setAccess(MEMBER2, ONLY_P1);
  await createInvite(page.request, ["org:fake/2"]);
  await asMember(harness, browser, baseURL, MEMBER, async (m) => {
    await expectError(await inspect(m.request, 2), 409, "shared_with_others", "POST inspect 2 (mem1, có link mời)");
    await expectError(await putRule(m.request, 2, RULE_DONE), 409, "shared_with_others", "PUT 2 (mem1, có link mời)");
  });
});

test("AC-5 Board nguồn cấu hình không sửa được từ UI", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll(); // BASELINE P1
  await harness.seedIssues([
    issue("I_A", 12, "ログイン画面が崩れる", { updatedAt: AFTER_BASELINE }),
    issue("I_C", 14, "古いエラーログを削除", { updatedAt: AFTER_BASELINE, state: "CLOSED" }),
  ]);
  await harness.setClock(LATER);
  await harness.runPoll();
  await openBacklog(page, 1, TITLE_1);
  await expectCounts(page, 1, 1);
  await expect(backlogRow(page, "I_A")).toHaveAttribute("data-closed", "false");
  await expect(backlogRow(page, "I_C")).toHaveAttribute("data-closed", "true");

  await openAdminProjects(page);
  await expect(projectRow(page, 1)).toHaveAttribute("data-source", "config");
  await expect(projectRow(page, 1).getByTestId("admin-project-close-rule")).toHaveCount(0);

  await expectError(await putRule(page.request, 1, RULE_DONE), 409, "config_project", "PUT 1 (admin)");
  await expectError(await inspect(page.request, 1), 409, "config_project", "POST inspect 1 (admin)");

  await harness.runPoll();
  await openBacklog(page, 1, TITLE_1);
  await expectCounts(page, 1, 1);
  await expect(backlogRow(page, "I_A")).toHaveAttribute("data-closed", "false");
  await expect(backlogRow(page, "I_C")).toHaveAttribute("data-closed", "true");
});

test("AC-6 Hộp sửa: lỗi GitHub, giá trị đã lưu không còn trên board, board vừa gỡ", async ({ page, browser, baseURL, harness }) => {
  await mem1AddsP2(harness, browser, baseURL, page);
  await openAdminProjects(page);

  // GitHub lỗi khi đọc field: không cho lưu, Thử lại được.
  await harness.failGitHub(1, "network");
  await openAdminDialog(page, 2);
  const box = dialog(page);
  await expect(box).toHaveAttribute("data-state", "error", T10);
  const loadError = page.getByTestId("close-rule-load-error");
  await expect(loadError).toHaveAttribute("data-error-code", "github_failed");
  await expect(loadError).toHaveAttribute("data-reason", "network");
  await expect(loadError).toContainText(LOAD_ERROR_TITLE_ADMIN);
  await expect(box.getByRole("heading", { name: dialogTitle(TITLE_2) })).toBeVisible();
  await expect(page.getByTestId("close-rule-save")).toHaveCount(0);
  await expect(page.getByTestId("close-rule-field")).toHaveCount(0);
  await expect(page.getByTestId("close-rule-cancel")).toHaveText(CANCEL_TEXT);
  const retry = page.getByTestId("close-rule-retry");
  await expect(retry).toHaveText(RETRY_TEXT);
  await retry.click();
  await expectReady(page);
  await expect(page.getByTestId("close-rule-load-error")).toHaveCount(0);
  await expect(page.getByTestId("close-rule-cancel")).toBeFocused();
  await page.getByTestId("close-rule-cancel").click();
  await expect(box).toHaveCount(0, T10);

  // Cột "Done" đổi tên trên GitHub: hộp cảnh báo tên lạ, bỏ chọn.
  await seedP2(harness, [iTodo(), iDone("完了"), iVer()], RENAMED_OPTIONS);
  await openAdminDialog(page, 2);
  await expectReady(page);
  const stale = page.getByTestId("close-rule-stale");
  await expect(stale).toHaveAttribute("data-kind", "options");
  await expect(stale).toContainText(STALE_TITLE);
  await expect(stale).toContainText(staleOptionsBody("“Done”", "Status"));
  await expect(page.getByTestId("close-rule-current-field")).toHaveText("Status");
  await expect(page.getByTestId("close-rule-current-closed")).toHaveText("Done");
  await expect(page.getByTestId("close-rule-field")).toHaveAttribute("data-value", "Status");
  expect(await optionNames(page)).toEqual(RENAMED_OPTIONS);
  for (const name of RENAMED_OPTIONS) await expect(option(page, name), `cột ${name}`).not.toBeChecked();

  // mem1 gỡ P2 (chỉ mình xem) trong lúc hộp của admin còn mở.
  await asMember(harness, browser, baseURL, MEMBER, async (m) => {
    const del = await send(m.request, "DELETE", projectPath(2));
    expect(del.status, `DELETE ${projectPath(2)} (mem1): ${del.text}`).toBeGreaterThanOrEqual(200);
    expect(del.status, `DELETE ${projectPath(2)} (mem1): ${del.text}`).toBeLessThan(300);
  });
  await expect(box).toHaveAttribute("data-state", "ready");
  const put = await saveAndCapture(page, 2);
  expect(put.status, "PUT /api/projects/2/close-rule sau khi gỡ").toBe(404);
  expect(put.json).toEqual({ error: "project_not_found" });
  const error = page.getByTestId("close-rule-error");
  await expect(error).toHaveAttribute("data-error-code", "project_not_found", T10);
  await expect(error).toHaveText(SAVE_ERROR_GONE);
  await expect(page.getByTestId("close-rule-save")).toHaveCount(0);
  await expect(page.getByTestId("close-rule-cancel")).toHaveText(CLOSE_TEXT);
  await expect(page.getByTestId("close-rule-cancel")).toBeFocused();

  // Đóng: danh sách làm mới, hàng biến mất, focus về tiêu đề khối.
  await page.getByTestId("close-rule-cancel").click();
  await expect(box).toHaveCount(0, T10);
  await expect(projectRow(page, 2)).toHaveCount(0, T10);
  await expect(list(page).getByRole("heading", { level: 2, name: LIST_HEADING })).toBeFocused();

  await openAdminProjects(page);
  await expect.poll(() => rowSeqs(page), T10).toEqual(["1"]);
  await expect(projectRow(page, 2)).toHaveCount(0);
});
