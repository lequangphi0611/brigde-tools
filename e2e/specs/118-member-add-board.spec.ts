// @story: 118
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { APIRequestContext, APIResponse, Browser, BrowserContext, Locator, Page } from "@playwright/test";

/**
 * Member thêm board mới (118): member có translator tự thêm board Projects v2 bằng wizard luồng `add` (3 bước, không bước môi trường)
 * khi owner của board nằm trong danh sách owner admin cho phép (`GET|PUT /api/projects/member-owners`, trang `/admin/projects`).
 * Danh sách rỗng (mặc định sau `reset`) = tính năng tắt: member không có lối vào, `/projects/new` là trang chỉ admin, server trả
 * `409 owner_not_allowed`. Board member thêm chỉ người thêm và admin xem được. Board đang theo dõi ngoài phạm vi → `409 tracked_not_granted` (board hạn chế, 119)
 * (không `seq`, không `source`). Admin (phạm vi `all`) không đổi: bỏ qua danh sách owner, copy 013b giữ nguyên.
 *
 * Quy ước (spec 118): sau `reset` có admin mặc định `fake-user` (phiên sẵn trong context mặc định), `org:fake/1` (`seq` 1, "Fake Project")
 * đang theo dõi, danh sách owner rỗng. P2 = `org:fake/2` "Bảng thứ hai" nạp bằng `seedBoard` (chưa theo dõi). URL_OTHER = board của owner
 * `other`. "mem1" = member `dong-nghiep`, translator, chưa có board; "mem2" = member `dong-nghiep-hai`, translator, chỉ `org:fake/1`; mỗi
 * member một context riêng. "Đặt owner" = admin gọi `PUT /api/projects/member-owners` bằng `page.request` (như người dùng admin lưu ở trang
 * Quản trị; AC-5 khoá chính trang đó). Copy lấy đúng mục UI của spec (UI-2…UI-7). Không cần harness mới.
 */
test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

const T10 = { timeout: 10_000 };
const NOW = "2026-12-01T03:00:00Z";

const P2 = { owner: "fake", number: 2 };
const TITLE_1 = "Fake Project";
const TITLE_2 = "Bảng thứ hai";
const URL_P1 = "https://ghes.example/orgs/fake/projects/1";
const URL_P2 = "https://ghes.example/orgs/fake/projects/2";
const URL_P9 = "https://ghes.example/orgs/fake/projects/9";
const URL_OTHER = "https://ghes.example/orgs/other/projects/3";
const OTHER = { owner: "other", number: 3 };
const TITLE_OTHER = "他チームのボード";
const STATUS_OPTIONS = ["未着手", "対応中", "完了"];

const MEMBER = "dong-nghiep";
const MEMBER2 = "dong-nghiep-hai";
const PASSWORD = "mat-khau-dong-nghiep-1";
const NO_BOARD = [{ tool: "translator", projects: [] as string[] }];
const ONLY_P1 = [{ tool: "translator", projects: ["org:fake/1"] }];

const OWNERS_PATH = "/api/projects/member-owners";
const INSPECT_PATH = "/api/projects/inspect";
const ADD_PATH = "/api/projects";
/** Route admin mà trang của member không được gọi (AC-1, UI-3). */
const ADMIN_ENV_PATHS = ["/api/status", "/api/status/checks", "/api/onboarding"];

// ---- Copy đã chốt (mục UI của spec 118) ----

/** UI-2: câu 031 AC-16 giữ từng chữ trong `translator-no-board`. */
const NO_BOARD_TEXT = "Tài khoản của bạn chưa được cấp board nào trong Issue Translator. Liên hệ admin để được cấp quyền xem.";
/** UI-2: câu mới trong `translator-no-board` khi danh sách owner ≥ 1 (ownersText = "fake"). */
const NO_BOARD_ADD_TEXT = "Hoặc tự thêm board của fake: admin đã cho phép member thêm board của các owner này. Board bạn thêm chỉ bạn và admin xem được.";
/** UI-4: câu dẫn trang wizard. */
const ADMIN_LEAD = "Dán URL project Projects v2 để theo dõi thêm một board. Lần quét đầu chỉ lấy mốc, không báo hay dịch issue cũ.";
const MEMBER_LEAD_EXTRA = "Board bạn thêm chỉ bạn và admin xem được.";
const MEMBER_PLACEHOLDER = "https://<máy chủ GitHub>/orgs/<org>/projects/<số>";
/** UI-4: `wizard-member-owners` `data-state="ok"` với owners ["fake"]. */
const MEMBER_OWNERS_OK = "Admin cho phép member thêm board của: fake. Board bạn thêm chỉ bạn và admin xem được.";
/** UI-4: bước Xác nhận của member. */
const VISIBILITY_NOTE = "Board mới chỉ bạn và admin xem được; admin cấp cho người khác nếu cần.";
const MEMBER_CONFIRM_META = "Muốn đổi cột đã đóng sau này: bấm Quy tắc đóng ở đầu Backlog khi chỉ bạn và admin xem board; board đã cấp cho người khác thì nhờ admin.";
/** UI-5: hai mã mới của `wizard-project-error`. */
const OWNER_NOT_ALLOWED_TITLE = "Board này không thuộc owner admin cho phép.";
const OWNER_NOT_ALLOWED_HINT = "Bạn chỉ thêm được board của: fake. Muốn thêm board của owner khác, nhờ admin thêm owner đó vào danh sách cho phép.";
const NOT_GRANTED_TITLE = "Board này đã được theo dõi trong app.";
const NOT_GRANTED_HINT = "Bạn chưa được cấp quyền xem board này. Nhờ admin cấp quyền xem cho bạn.";
/** UI-5: biến thể member của mã cũ. */
const TRACKED_CONFIG_HINT_MEMBER = "Project do admin khai báo trong cấu hình của app.";
const GH_FAILED_TITLE_MEMBER = "App không đọc được project từ GitHub.";
const NOT_AUTHENTICATED_MEMBER = "GitHub CLI trên máy chạy app chưa đăng nhập. Báo admin.";
const NOT_FOUND_TITLE = "Không tìm thấy project.";
const NOT_FOUND_HINT_MEMBER =
  "Project không tồn tại, hoặc tài khoản GitHub của app không có quyền xem project này. Kiểm tra số project trong URL; nếu đúng, báo admin.";
/** UI-6: `wizard-add-error` `owner_not_allowed`. */
const ADD_FAILED_TITLE = "Không thêm được project.";
const ADD_OWNER_NOT_ALLOWED_HINT =
  "Owner của board không còn trong danh sách admin cho phép (danh sách vừa đổi sau lúc kiểm). Nhờ admin thêm lại owner nếu cần.";
/** UI-7: trang `/admin/projects`. */
const ADMIN_PROJECTS_LEAD = "Board Projects v2 mà Issue Translator theo dõi: ai đã thêm từng board, gỡ board không cần nữa và cài đặt cho phép member tự thêm board.";
const OWNERS_HEADING = "Owner member được thêm board";
const OWNERS_RISK_TITLE = "Member thêm được mọi board của owner trong danh sách";
const OWNERS_EMPTY = "Danh sách đang trống: member chưa tự thêm được board nào, chỉ admin thêm board.";
const OWNERS_LABEL = "Owner được phép, mỗi dòng một owner";
const invalidOwnerText = (index: number, line: string) =>
  `Dòng ${index + 1} (“${line}”) không phải login GitHub hợp lệ: chỉ gồm chữ, số, dấu chấm, gạch ngang, gạch dưới, bắt đầu bằng chữ hoặc số, tối đa 100 ký tự.`;
const SAVED_TWO = "Đã lưu. Member tự thêm được board của 2 owner.";

/** "báo admin" so khớp không phân biệt hoa thường (AC-6). */
const BAO_ADMIN = /báo admin/i;
/** Copy member không có lệnh vận hành, biến môi trường (UI, "Quy tắc chọn biến thể"). */
const OPS_WORDS = ["gh auth login", "pnpm", "GH_HOST", "config.json", "xem log của app"];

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
const iOld = () => issue("I_OLD", 30, "古い課題");

async function seedP2(harness: Harness) {
  await harness.setClock(NOW);
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [iOld()], statusOptions: STATUS_OPTIONS });
}
async function seedOther(harness: Harness) {
  await harness.seedBoard({ project: OTHER, title: TITLE_OTHER, issues: [issue("I_OTHER", 40, "別チームの課題")], statusOptions: STATUS_OPTIONS });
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
/** "Đặt owner" của spec: admin lưu danh sách owner (phiên admin của `page`). */
async function setOwners(admin: APIRequestContext, owners: string[]) {
  const res = await send(admin, "PUT", OWNERS_PATH, { owners });
  expectStatus(res, 200, `PUT ${OWNERS_PATH} ${JSON.stringify(owners)}`);
}
async function getOwners(api: APIRequestContext): Promise<Body> {
  return send(api, "GET", OWNERS_PATH);
}
const inspectApi = (api: APIRequestContext, url: string) => send(api, "POST", INSPECT_PATH, { url });
const addApi = (api: APIRequestContext, url: string) => send(api, "POST", ADD_PATH, { url, statusField: null, closedStatuses: [] });

interface ViewingProjectDto {
  seq: number;
  title: string | null;
  owner: string;
  number: number;
}
async function viewingProjects(api: APIRequestContext, label: string): Promise<ViewingProjectDto[]> {
  const res = await send(api, "GET", "/api/viewing-project");
  expectStatus(res, 200, `GET /api/viewing-project (${label})`);
  return (res.json as { projects: ViewingProjectDto[] }).projects;
}
const refOf = (p: ViewingProjectDto) => `${p.owner}/${p.number}`;

// ---- Tương tác như người dùng ----

const pathIs = async (page: Page, path: string) => expect.poll(() => new URL(page.url()).pathname, T10).toBe(path);

/** Mở `path` và chờ trang đọc xong danh sách owner (để khẳng định "không có lối vào" không đúng chỉ vì chưa tải). */
async function gotoAfterOwners(page: Page, path: string) {
  const owners = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === OWNERS_PATH, T10);
  await page.clock.setFixedTime(NOW);
  await page.goto(path);
  await owners;
}

async function inspect(page: Page, url: string) {
  await page.getByTestId("wizard-project-url").fill(url);
  await page.getByTestId("wizard-project-inspect").click();
}
const projectError = (page: Page): Locator => page.getByTestId("wizard-project-error");

/** Kiểm P2 rồi đi tới bước Xác nhận (bỏ field Status). */
async function inspectP2ToConfirm(page: Page) {
  await inspect(page, URL_P2);
  const summary = page.getByTestId("wizard-project-summary");
  await expect(summary).toBeVisible(T10);
  await expect(summary).toContainText(TITLE_2);
  await expect(summary).toContainText("fake/2");
  await expect(summary).toContainText("acme/web");
  await page.getByTestId("wizard-next").click();
  await expect(page.getByTestId("wizard-step-rules")).toBeVisible(T10);
  await page.getByTestId("wizard-rules-field-none").check();
  await page.getByTestId("wizard-next").click();
  await expect(page.getByTestId("wizard-step-confirm")).toBeVisible(T10);
}

/** Copy biến thể member: không lệnh vận hành, không đoạn `code`. */
async function expectNoOpsHint(box: Locator, label: string) {
  for (const w of OPS_WORDS) await expect(box, `${label} chứa "${w}"`).not.toContainText(w);
  await expect(box.locator("code"), `${label} có đoạn code`).toHaveCount(0);
}

// ---------------------------------------------------------------------------

test("AC-1 Member thêm board mới từ màn chưa có board", async ({ page, browser, baseURL, harness }) => {
  await seedP2(harness);
  await setOwners(page.request, ["fake"]);
  await createMember(harness, MEMBER, NO_BOARD);

  await asMember(harness, browser, baseURL, MEMBER, async (m, ctx) => {
    const adminEnvCalls: string[] = [];
    const forbidden: string[] = [];
    ctx.on("request", (req) => {
      const p = new URL(req.url()).pathname;
      if (ADMIN_ENV_PATHS.includes(p)) adminEnvCalls.push(p);
    });
    ctx.on("response", (res) => {
      if (res.status() === 403) forbidden.push(new URL(res.url()).pathname);
    });

    await m.clock.setFixedTime(NOW);
    await m.goto("/");
    const empty = m.getByTestId("translator-no-board");
    await expect(empty).toBeVisible(T10);
    await expect(empty).toContainText("Chưa có board nào");
    await expect(empty).toContainText(NO_BOARD_TEXT);
    const add = m.getByTestId("translator-no-board-add");
    await expect(add).toBeVisible(T10);
    await expect(empty).toContainText(NO_BOARD_ADD_TEXT);
    await expect(add).toHaveText(/Thêm project/);

    await add.click();
    await pathIs(m, "/projects/new");
    const wizard = m.getByTestId("wizard");
    await expect(wizard).toBeVisible(T10);
    await expect(wizard).toHaveAttribute("data-flow", "add");
    await expect(m.getByTestId("wizard-step-project")).toBeVisible();
    await expect(m.getByTestId("wizard-step-env")).toHaveCount(0);
    await expect(m.getByTestId("add-project-page")).toContainText(ADMIN_LEAD);
    await expect(m.getByTestId("add-project-page")).toContainText(MEMBER_LEAD_EXTRA);
    await expect(m.getByTestId("wizard-project-url")).toHaveAttribute("placeholder", MEMBER_PLACEHOLDER);

    const owners = m.getByTestId("wizard-member-owners");
    await expect(owners).toHaveAttribute("data-state", "ok", T10);
    await expect(owners).toContainText("fake");
    await expect(owners).toHaveText(MEMBER_OWNERS_OK);

    await inspectP2ToConfirm(m);
    await expect(m.getByTestId("wizard-confirm-baseline-note")).toBeVisible();
    await expect(m.getByTestId("wizard-confirm-visibility-note")).toHaveText(VISIBILITY_NOTE);
    await expect(m.getByTestId("wizard-step-confirm")).toContainText(MEMBER_CONFIRM_META);
    await expectNoOpsHint(m.getByTestId("wizard-step-confirm"), "bước Xác nhận (member)");

    await m.getByTestId("wizard-add").click();
    await expect(m).toHaveURL(/\/backlog$/, T10);
    await expect(m.getByTestId("backlog-not-scanned")).toBeVisible(T10);

    await harness.runPoll();
    await m.reload();
    await expect(m.getByTestId("backlog-project-title")).toContainText(TITLE_2, T10);
    const row = m.locator('[data-testid="backlog-row"][data-issue-id="I_OLD"]');
    await expect(row).toBeVisible(T10);
    await expect(row).toHaveAttribute("data-loaded", "false");
    await expect(m.getByTestId("sidebar-project-name")).toHaveText(TITLE_2, T10);

    expect(adminEnvCalls, "trang member gọi route môi trường của admin").toEqual([]);
    expect(forbidden, "trang member nhận 403").toEqual([]);
  });
});

test("AC-2 Board member thêm chỉ người thêm và admin xem được", async ({ page, browser, baseURL, harness }) => {
  await seedP2(harness);
  await setOwners(page.request, ["fake"]);
  await createMember(harness, MEMBER, NO_BOARD);
  await createMember(harness, MEMBER2, ONLY_P1);

  await asMember(harness, browser, baseURL, MEMBER, async (m) => {
    await m.clock.setFixedTime(NOW);
    await m.goto("/projects/new");
    await inspectP2ToConfirm(m);
    await m.getByTestId("wizard-add").click();
    await expect(m).toHaveURL(/\/backlog$/, T10);
  });
  await harness.runPoll();

  await asMember(harness, browser, baseURL, MEMBER2, async (m2) => {
    const seen = await viewingProjects(m2.request, "mem2");
    expect(seen.map((p) => p.title), "mem2 thấy tên P2").not.toContain(TITLE_2);
    expect(seen.map(refOf), "mem2 thấy fake/2").not.toContain("fake/2");
    expect(seen.map(refOf)).toEqual(["fake/1"]);

    await m2.clock.setFixedTime(NOW);
    await m2.goto("/backlog?project=2");
    await expect(m2.getByTestId("backlog-project-not-found")).toBeVisible(T10);
    await expect(m2.getByText(TITLE_2)).toHaveCount(0);
  });

  await asMember(harness, browser, baseURL, MEMBER, async (m) => {
    const seen = await viewingProjects(m.request, "mem1");
    expect(seen.map(refOf)).toEqual(["fake/2"]);
    expect(seen.map((p) => p.title)).toEqual([TITLE_2]);

    await m.clock.setFixedTime(NOW);
    await m.goto("/projects");
    const options = m.getByTestId("project-switch-page").getByTestId("viewing-project-option");
    await expect(options).toHaveCount(1, T10);
    await expect(options.first()).toContainText(TITLE_2);
  });

  const adminSeen = await viewingProjects(page.request, "admin");
  expect(adminSeen.map((p) => p.title)).toEqual([TITLE_1, TITLE_2]);

  await page.clock.setFixedTime(NOW);
  await page.goto("/projects");
  const cards = page.getByTestId("project-switch-page").getByTestId("viewing-project-option");
  await expect(cards).toHaveCount(2, T10);
  await expect(cards.filter({ hasText: TITLE_1 })).toHaveCount(1);
  await expect(cards.filter({ hasText: TITLE_2 })).toHaveCount(1);
});

test("AC-3 Owner không được phép, board đã theo dõi chưa được cấp, board đã theo dõi đã được cấp", async ({ page, browser, baseURL, harness }) => {
  await seedP2(harness);
  await seedOther(harness);
  await setOwners(page.request, ["fake"]);
  await createMember(harness, MEMBER, NO_BOARD);

  await asMember(harness, browser, baseURL, MEMBER, async (m) => {
    await m.clock.setFixedTime(NOW);
    await m.goto("/projects/new");
    await expect(m.getByTestId("wizard-step-project")).toBeVisible(T10);
    const err = projectError(m);

    await inspect(m, URL_OTHER);
    await expect(err).toHaveAttribute("data-error-code", "owner_not_allowed", T10);
    await expect(err).toHaveAttribute("role", "alert");
    await expect(err).toContainText("fake");
    await expect(err).toContainText(OWNER_NOT_ALLOWED_TITLE);
    await expect(err).toContainText(OWNER_NOT_ALLOWED_HINT);
    await expect(m.getByTestId("wizard-next")).toHaveCount(0);
    await expect(m.getByTestId("wizard-project-summary")).toHaveCount(0);

    // 119 (câu 1 = Mở sẵn): board `config` mặc định không hạn chế (tự cấp được); `tracked_not_granted` chỉ còn ở board hạn chế.
    const restricted = await send(page.request, "PUT", "/api/projects/1/restricted", { restricted: true });
    expectStatus(restricted, 200, "PUT /api/projects/1/restricted (admin)");
    await inspect(m, URL_P1);
    await expect(err).toHaveAttribute("data-error-code", "tracked_not_granted", T10);
    await expect(err).toContainText(NOT_GRANTED_TITLE);
    await expect(err).toContainText(NOT_GRANTED_HINT);
    await expect(err).not.toContainText("#1");
    await expect(err).not.toContainText(TITLE_1);
    await expect(m.getByTestId("wizard-project-error-link")).toHaveCount(0);
    await expect(m.getByTestId("wizard-next")).toHaveCount(0);

    // Thân 409 chỉ có mã lỗi: không `seq`, không `source` (D-5).
    const notGranted = await inspectApi(m.request, URL_P1);
    expectStatus(notGranted, 409, "inspect fake/1 (mem1, chưa cấp)");
    expect(notGranted.json).toEqual({ error: "tracked_not_granted" });

    await harness.setAccess(MEMBER, ONLY_P1);
    await inspect(m, URL_P1);
    await expect(err).toHaveAttribute("data-error-code", "already_tracked", T10);
    await expect(err).toContainText("Project này đã được theo dõi (#1).");
    await expect(err).toContainText(TRACKED_CONFIG_HINT_MEMBER);
    await expect(err).not.toContainText("config.json");
    const link = m.getByTestId("wizard-project-error-link");
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", "/backlog?project=1");

    const inspected = await inspectApi(m.request, URL_OTHER);
    expectStatus(inspected, 409, "inspect URL_OTHER (mem1)");
    expect(inspected.json).toEqual({ error: "owner_not_allowed" });
    const added = await addApi(m.request, URL_OTHER);
    expectStatus(added, 409, "add URL_OTHER (mem1)");
    expect(added.json).toEqual({ error: "owner_not_allowed" });
  });

  const adminSeen = await viewingProjects(page.request, "admin");
  expect(adminSeen.map(refOf)).toEqual(["fake/1"]);
});

test("AC-4 Danh sách owner rỗng: member không có lối vào, server từ chối", async ({ page, browser, baseURL, harness }) => {
  await seedP2(harness);
  await createMember(harness, MEMBER2, ONLY_P1);
  await createMember(harness, MEMBER, NO_BOARD);
  const ownersNow = await getOwners(page.request);
  expectStatus(ownersNow, 200, "GET member-owners (admin, sau reset)");
  expect(ownersNow.json).toEqual({ owners: [] });

  await asMember(harness, browser, baseURL, MEMBER2, async (m2) => {
    await gotoAfterOwners(m2, "/backlog");
    await expect(m2.getByTestId("backlog-project-title")).toHaveText(TITLE_1, T10);
    await expect(m2.getByTestId("backlog-add-project")).toHaveCount(0);

    await gotoAfterOwners(m2, "/projects");
    await expect(m2.getByTestId("project-switch-page").getByTestId("viewing-project-option")).toHaveCount(1, T10);
    await expect(m2.getByTestId("project-switch-add")).toHaveCount(0);

    await m2.goto("/projects/new");
    const noAccess = m2.getByTestId("no-access-page");
    await expect(noAccess).toBeVisible(T10);
    await expect(noAccess).toHaveAttribute("data-reason", "admin");
    await pathIs(m2, "/projects/new");
    await expect(m2.getByTestId("wizard")).toHaveCount(0);

    const denied = await addApi(m2.request, URL_P2);
    expectStatus(denied, 409, "add P2 (mem2, danh sách rỗng)");
    expect(denied.json).toEqual({ error: "owner_not_allowed" });

    await setOwners(page.request, ["fake"]);
    await m2.clock.setFixedTime(NOW);
    await m2.goto("/backlog");
    const backlogAdd = m2.getByTestId("backlog-add-project");
    await expect(backlogAdd).toBeVisible(T10);
    await expect(backlogAdd).toHaveAttribute("href", "/projects/new");
    await m2.goto("/projects");
    const switchAdd = m2.getByTestId("project-switch-add");
    await expect(switchAdd).toBeVisible(T10);
  });

  await asMember(harness, browser, baseURL, MEMBER, async (m) => {
    await m.clock.setFixedTime(NOW);
    await m.goto("/projects/new");
    await inspectP2ToConfirm(m);

    await setOwners(page.request, []);
    await m.getByTestId("wizard-add").click();
    const addErr = m.getByTestId("wizard-add-error");
    await expect(addErr).toHaveAttribute("data-error-code", "owner_not_allowed", T10);
    await expect(addErr).toHaveAttribute("role", "alert");
    await expect(addErr).toContainText(ADD_FAILED_TITLE);
    await expect(addErr).toContainText(ADD_OWNER_NOT_ALLOWED_HINT);
    await pathIs(m, "/projects/new");
  });

  const adminSeen = await viewingProjects(page.request, "admin");
  expect(adminSeen.map(refOf)).toEqual(["fake/1"]);
});

test("AC-5 Admin quản lý danh sách owner", async ({ page, browser, baseURL, harness }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto("/");
  const nav = page.getByTestId("app-sidebar").getByTestId("nav-admin-projects");
  await expect(nav).toBeVisible(T10);
  await expect(nav).toHaveText(/Project/);
  await nav.click();
  await pathIs(page, "/admin/projects");
  const adminPage = page.getByTestId("admin-projects-page");
  await expect(adminPage).toBeVisible(T10);
  await expect(page.getByTestId("nav-admin-projects")).toHaveAttribute("aria-current", "page");
  await expect(adminPage).toContainText(ADMIN_PROJECTS_LEAD);

  const block = page.getByTestId("member-owners");
  await expect(block).toHaveAttribute("data-state", "empty", T10);
  await expect(block.getByRole("heading", { level: 2, name: OWNERS_HEADING })).toBeVisible();
  await expect(page.getByTestId("member-owners-empty")).toHaveText(OWNERS_EMPTY);
  await expect(page.getByTestId("member-owners-risk")).toContainText(OWNERS_RISK_TITLE);
  const input = page.getByTestId("member-owners-input");
  await expect(input).toHaveValue("");
  await expect(page.getByLabel(OWNERS_LABEL)).toBeVisible();
  const save = page.getByTestId("member-owners-save");
  const error = page.getByTestId("member-owners-error");

  await input.fill("fake\nbad owner");
  await save.click();
  await expect(error).toHaveAttribute("data-error-code", "invalid_owner", T10);
  await expect(error).toHaveAttribute("data-index", "1");
  await expect(error).toHaveAttribute("role", "alert");
  await expect(error).toHaveText(invalidOwnerText(1, "bad owner"));
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await expect(input).toHaveValue("fake\nbad owner");
  const stillEmpty = await getOwners(page.request);
  expectStatus(stillEmpty, 200, "GET member-owners (admin, sau lỗi)");
  expect(stillEmpty.json).toEqual({ owners: [] });

  // GATE 2 điểm 3: chỉ số tính cả dòng trống (web gửi mọi dòng như đã gõ).
  await input.fill("fake\n\nbad owner");
  await save.click();
  await expect(error).toHaveAttribute("data-index", "2", T10);
  await expect(error).toHaveText(invalidOwnerText(2, "bad owner"));

  await input.fill("Fake\nacme\nfake ");
  await save.click();
  await expect(page.getByTestId("member-owners-saved")).toHaveText(SAVED_TWO, T10);
  await expect(error).toHaveCount(0);
  await expect(input).toHaveValue("Fake\nacme");
  await expect(block).toHaveAttribute("data-state", "set");
  await expect(page.getByTestId("member-owners-empty")).toHaveCount(0);
  const saved = await getOwners(page.request);
  expectStatus(saved, 200, "GET member-owners (admin)");
  expect(saved.json).toEqual({ owners: ["Fake", "acme"] });

  await page.reload();
  await expect(block).toHaveAttribute("data-state", "set", T10);
  await expect(page.getByTestId("member-owners-input")).toHaveValue("Fake\nacme");

  await createMember(harness, MEMBER, NO_BOARD);
  await asMember(harness, browser, baseURL, MEMBER, async (m) => {
    const put = await send(m.request, "PUT", OWNERS_PATH, { owners: ["evil"] });
    expectStatus(put, 403, "PUT member-owners (member)");
    expect(put.json).toEqual({ error: "forbidden" });
    const get = await getOwners(m.request);
    expectStatus(get, 200, "GET member-owners (member có translator)");
    expect(get.json).toEqual({ owners: ["Fake", "acme"] });

    await m.goto("/admin/projects");
    await expect(m.getByTestId("no-access-page")).toBeVisible(T10);
    await expect(m.getByTestId("member-owners")).toHaveCount(0);
  });

  const after = await getOwners(page.request);
  expect(after.json).toEqual({ owners: ["Fake", "acme"] });
});

test("AC-6 Lỗi GitHub và project không tìm thấy với member: không lệnh vận hành", async ({ page, browser, baseURL, harness }) => {
  await seedP2(harness);
  await setOwners(page.request, ["fake"]);
  await createMember(harness, MEMBER, NO_BOARD);

  await asMember(harness, browser, baseURL, MEMBER, async (m) => {
    await m.clock.setFixedTime(NOW);
    await m.goto("/projects/new");
    await expect(m.getByTestId("wizard-member-owners")).toHaveAttribute("data-state", "ok", T10);
    const err = projectError(m);

    await harness.failGitHub(1, "not_authenticated");
    await inspect(m, URL_P2);
    await expect(err).toHaveAttribute("data-error-code", "github_failed", T10);
    await expect(err).toHaveAttribute("data-reason", "not_authenticated");
    await expect(err).toContainText(GH_FAILED_TITLE_MEMBER);
    await expect(err).toContainText(NOT_AUTHENTICATED_MEMBER);
    await expect(err).toContainText(BAO_ADMIN);
    await expectNoOpsHint(err, "github_failed (member)");

    await inspect(m, URL_P9);
    await expect(err).toHaveAttribute("data-error-code", "project_not_found", T10);
    await expect(err).toContainText(NOT_FOUND_TITLE);
    await expect(err).toContainText(NOT_FOUND_HINT_MEMBER);
    await expect(err).not.toContainText("`gh`");
    await expect(err).not.toContainText("tài khoản gh");
    await expectNoOpsHint(err, "project_not_found (member)");
  });
});

test("AC-7 Admin thêm board của owner không có trong danh sách (danh sách rỗng) như 013b", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await seedOther(harness);
  const owners = await getOwners(page.request);
  expectStatus(owners, 200, "GET member-owners (admin)");
  expect(owners.json).toEqual({ owners: [] });

  await page.clock.setFixedTime(NOW);
  await page.goto("/backlog");
  await page.getByTestId("backlog-add-project").click();
  await expect(page).toHaveURL(/\/projects\/new/, T10);
  await expect(page.getByTestId("add-project-page")).toContainText(ADMIN_LEAD);
  await expect(page.getByTestId("add-project-page")).not.toContainText(MEMBER_LEAD_EXTRA);
  await expect(page.getByTestId("wizard-step-project")).toBeVisible();
  await expect(page.getByTestId("wizard-member-owners")).toHaveCount(0);

  // Phạm vi `all`: board đang theo dõi vẫn là `already_tracked` có `#seq` (không bao giờ `tracked_not_granted`).
  await inspect(page, URL_P1);
  await expect(projectError(page)).toHaveAttribute("data-error-code", "already_tracked", T10);
  await expect(projectError(page)).toContainText("#1");

  await inspect(page, URL_OTHER);
  const summary = page.getByTestId("wizard-project-summary");
  await expect(summary).toBeVisible(T10);
  await expect(summary).toContainText(TITLE_OTHER);
  await expect(summary).toContainText("other/3");
  await page.getByTestId("wizard-next").click();
  await expect(page.getByTestId("wizard-step-rules")).toBeVisible();
  await page.getByTestId("wizard-rules-field-none").check();
  await page.getByTestId("wizard-next").click();
  await expect(page.getByTestId("wizard-step-confirm")).toBeVisible();
  await expect(page.getByTestId("wizard-confirm-visibility-note")).toHaveCount(0);
  await expect(page.getByTestId("wizard-step-confirm")).toContainText("config.json");
  await page.getByTestId("wizard-add").click();

  await expect(page).toHaveURL(/\/backlog$/, T10);
  await expect(page.getByTestId("backlog-not-scanned")).toBeVisible(T10);
  const adminSeen = await viewingProjects(page.request, "admin");
  expect(adminSeen.map(refOf)).toEqual(["fake/1", "other/3"]);

  await harness.runPoll();
  await page.reload();
  await expect(page.getByTestId("backlog-project-title")).toContainText(TITLE_OTHER, T10);
});
