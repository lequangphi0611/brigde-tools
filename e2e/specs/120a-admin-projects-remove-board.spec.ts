// @story: 120a
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { APIRequestContext, APIResponse, Browser, BrowserContext, Locator, Page } from "@playwright/test";

/**
 * Màn project của admin + gỡ board (120a, gộp 016). `/admin/projects` có khối "Board đang theo dõi" (`admin-projects-list`) trên khối
 * owner của 118: mỗi board một hàng `admin-project-row` (`data-seq`, `data-source`) với "Thêm bởi", số member được xem, chip "Mới"
 * và nút "Gỡ board" (chỉ board `app`). Mục nav "Project" có huy hiệu `admin-projects-new-badge` (tông `info`, chỉ số) đếm board do
 * người **khác** thêm sau mốc đã xem; mở trang thì lưu mốc (`PUT /api/projects/manage/seen`, chỉ khi có mục mới). Gỡ board = thôi theo
 * dõi + xoá dữ liệu issue chỉ thuộc board (bản dịch, job, toast) + thu hồi quyền board + bỏ board khỏi quyền mẫu link mời; issue còn
 * trên board khác được giữ. Member là người thêm gỡ được ở đầu Backlog khi không member khác/link mời còn hiệu lực có board.
 *
 * Quy ước (spec 120a, như 118): sau `reset` có admin mặc định `fake-user` (phiên sẵn trong context mặc định), `org:fake/1` (`seq` 1,
 * "Fake Project", nguồn `config`), danh sách owner rỗng. P2 = `org:fake/2` "Bảng thứ hai" nạp bằng `seedBoard`; I_ONLY chỉ trên P2,
 * I_BOTH trên P1 và P2. "mem1" = member `dong-nghiep`, translator, chưa có board; "mem2" = member `dong-nghiep-hai`, translator, chỉ
 * `org:fake/1`; mỗi member một context riêng. "Đặt owner" = admin gọi `PUT /api/projects/member-owners`; "mem1 thêm P2" =
 * `POST /api/projects` bằng phiên mem1 (wizard đã khoá ở 118). Lời gọi HTTP thô (`page.request`) chỉ ở chỗ AC ghi rõ route.
 * Copy lấy đúng mục UI-1…UI-6 của spec. Không cần harness mới.
 */
test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

const T10 = { timeout: 10_000 };
const NOW = "2026-12-01T03:00:00Z";
/** AC-1: mem1 thêm P2 lúc T1 (hôm trước theo giờ VN: 30/11 09:15). */
const T1 = "2026-11-30T02:15:00Z";
const T1_SHOWN = "30/11 09:15";
const T1_FULL = "30/11/2026 09:15";
/** Lần cập nhật I_ONLY sau khi đã dịch, để có một job chờ của I_ONLY (AC-3). */
const LATER = "2026-12-01T02:30:00Z";

const P2 = { owner: "fake", number: 2 };
const P3 = { owner: "fake", number: 3 };
const TITLE_1 = "Fake Project";
const TITLE_2 = "Bảng thứ hai";
const TITLE_3 = "三枚目のボード";
const URL_P2 = "https://ghes.example/orgs/fake/projects/2";
const URL_P3 = "https://ghes.example/orgs/fake/projects/3";
const STATUS_OPTIONS = ["未着手", "対応中", "完了"];

const ADMIN = "fake-user";
const MEMBER = "dong-nghiep";
const MEMBER2 = "dong-nghiep-hai";
const PASSWORD = "mat-khau-dong-nghiep-1";
const NO_BOARD = [{ tool: "translator", projects: [] as string[] }];
const ONLY_P1 = [{ tool: "translator", projects: ["org:fake/1"] }];
const P1_P2 = [{ tool: "translator", projects: ["org:fake/1", "org:fake/2"] }];

const OWNERS_PATH = "/api/projects/member-owners";
const ADD_PATH = "/api/projects";
const MANAGE_PATH = "/api/projects/manage";
const SEEN_PATH = "/api/projects/manage/seen";
const removalPath = (seq: number) => `/api/projects/${seq}/removal`;
const projectPath = (seq: number) => `/api/projects/${seq}`;

// ---- Copy đã chốt (mục UI của spec 120a) ----

/** UI-1: câu dẫn mới của `/admin/projects` (GATE 2 điểm 1, re-lock 118:78). */
const ADMIN_PROJECTS_LEAD =
  "Board Projects v2 mà Issue Translator theo dõi: ai đã thêm từng board, gỡ board không cần nữa và cài đặt cho phép member tự thêm board.";
const OLD_LEAD_TAIL = "Hiện trang này chỉ có cài đặt cho phép member tự thêm board.";
/** UI-2. */
const LIST_HEADING = "Board đang theo dõi";
const LIST_LEAD =
  "Mọi board app đang theo dõi, theo thứ tự thêm. Gỡ board là xoá hẳn khỏi app dữ liệu của các issue chỉ có trên board đó. Tạm dừng quét thì giữ dữ liệu, chỉ thôi lấy nội dung mới. Board nguồn Cấu hình khai báo trong config.json: muốn gỡ, bỏ board khỏi file (app thôi theo dõi từ lần khởi động sau, không xoá dữ liệu đã tải).";
const SOURCE_CONFIG = "· Cấu hình";
const SOURCE_APP = "· Thêm trong app";
const NO_ADDER_SR = "Không ghi người thêm";
const CONFIG_NOTE = "Gỡ trong config.json";
const removedText = (name: string, purged: number, kept: number) =>
  `Đã gỡ board ${name}: xoá ${purged} issue, giữ ${kept} issue còn trên board khác.`;
/** UI-3. */
const confirmTitle = (name: string) => `Gỡ board ${name}?`;
const deniedTitle = (name: string) => `Không gỡ được board ${name}`;
const READY_BODY_ADMIN =
  "App thôi theo dõi board và xoá dữ liệu của các issue chỉ có trên board này. Member được cấp board mất quyền xem; link mời có board này không cấp board này nữa.";
const READY_BODY_MEMBER = "App thôi theo dõi board và xoá dữ liệu của các issue chỉ có trên board này.";
const purgeText = (n: number) =>
  `Xoá ${n} issue chỉ có trên board này, cùng bản dịch, trạng thái đã đọc, Quan tâm, Ghim; job dịch của các issue này bị huỷ.`;
const keepText = (n: number) => `Giữ ${n} issue còn trên board khác, chỉ bỏ khỏi board này.`;
const membersText = (n: number) => `${n} member mất quyền xem board này.`;
const IRREVERSIBLE_TITLE = "Không hoàn tác được";
const IRREVERSIBLE_BODY =
  "Dữ liệu đã xoá không lấy lại được. Thêm lại board sau này thì app lấy mốc như board mới: issue cũ không được báo hay tự dịch lại.";
const SHARED_BODY_MEMBER =
  "Board này đã được cấp cho người khác hoặc có trong link mời còn hiệu lực, nên chỉ admin gỡ được. Nhờ admin gỡ nếu không cần board nữa.";
/** UI-5. */
const badgeDescription = (n: number) => `${n} board mới do người khác thêm`;
/** Copy member không có lệnh vận hành, số member, link mời (UI "Quy tắc chọn biến thể"). */
const MEMBER_FORBIDDEN_WORDS = ["config.json", "GH_HOST", "member mất quyền", "link mời có board"];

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
    updatedAt: "2026-12-01T01:00:00Z",
    comments: [],
    ...over,
  };
}
const iOnly = (over: Partial<SeedIssue> = {}) => issue("I_ONLY", 21, "二枚目だけの課題", over);
const iBoth = () => issue("I_BOTH", 22, "両方の板にある課題");
/** I_ONLY đổi nội dung sau khi đã dịch → một job chờ mới. */
const iOnlyEdited = () => iOnly({ body: "二枚目だけの課題の詳細です。追記があります。", updatedAt: LATER });

async function seedP2(harness: Harness, issues: SeedIssue[]) {
  await harness.seedBoard({ project: P2, title: TITLE_2, issues, statusOptions: STATUS_OPTIONS });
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
async function setOwners(admin: APIRequestContext, owners: string[]) {
  expectStatus(await send(admin, "PUT", OWNERS_PATH, { owners }), 200, `PUT ${OWNERS_PATH}`);
}
/** "mem1 thêm P2" của spec (luồng wizard đã khoá ở 118). */
async function addP2As(harness: Harness, browser: Browser, baseURL: string | undefined, username: string) {
  await asMember(harness, browser, baseURL, username, async (m) => {
    const res = await send(m.request, "POST", ADD_PATH, { url: URL_P2, statusField: null, closedStatuses: [] });
    expect(res.status, `POST ${ADD_PATH} P2 (${username}): ${res.text}`).toBeGreaterThanOrEqual(200);
    expect(res.status, `POST ${ADD_PATH} P2 (${username}): ${res.text}`).toBeLessThan(300);
  });
}
const deleteProject = (api: APIRequestContext, seq: number) => send(api, "DELETE", projectPath(seq));

interface ViewingProjectDto {
  seq: number;
  title: string | null;
  owner: string;
  number: number;
}
async function viewingRefs(api: APIRequestContext, label: string): Promise<string[]> {
  const res = await send(api, "GET", "/api/viewing-project");
  expectStatus(res, 200, `GET /api/viewing-project (${label})`);
  return (res.json as { projects: ViewingProjectDto[] }).projects.map((p) => `${p.owner}/${p.number}`);
}

/** Link mời có translator + `projects` (tạo bằng phiên admin, như 058); trả token của link. */
async function createInvite(admin: APIRequestContext, projects: string[]): Promise<string> {
  const res = await admin.post("/api/admin/invites", { data: { tools: [{ tool: "translator", projects }], expiresInDays: 7 } });
  expect(res.status(), `POST /api/admin/invites: ${await res.text()}`).toBe(201);
  const url = ((await res.json()) as { invite: { url: string } }).invite.url;
  return url.split("/invite/")[1]!;
}
/** Xem trước công khai của link mời (059): ref các board của translator. */
async function inviteRefs(api: APIRequestContext, token: string): Promise<string[]> {
  const res = await send(api, "GET", `/api/invites/${token}`);
  expectStatus(res, 200, "GET /api/invites/<token>");
  const tools = (res.json as { tools: Array<{ tool: string; projects?: Array<{ ref: string }> }> }).tools;
  return (tools.find((t) => t.tool === "translator")?.projects ?? []).map((p) => p.ref);
}

// ---- Tương tác như người dùng ----

const pathIs = async (page: Page, path: string) => expect.poll(() => new URL(page.url()).pathname, T10).toBe(path);
async function open(page: Page, path: string) {
  await page.clock.setFixedTime(NOW);
  await page.goto(path);
}

const list = (page: Page): Locator => page.getByTestId("admin-projects-list");
const projectRow = (page: Page, seq: number): Locator => page.locator(`[data-testid="admin-project-row"][data-seq="${seq}"]`);
const rowSeqs = (page: Page) => page.getByTestId("admin-project-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-seq")));
const confirmBox = (page: Page): Locator => page.getByTestId("project-remove-confirm");
const inboxRow = (page: Page, id: string): Locator => page.locator(`[data-testid="issue-row"][data-issue-id="${id}"]`);
const backlogRow = (page: Page, id: string): Locator => page.locator(`[data-testid="backlog-row"][data-issue-id="${id}"]`);
const queueRow = (page: Page, id: string): Locator => page.locator(`[data-testid="queue-row"][data-issue-id="${id}"]`);
const navProjects = (page: Page): Locator => page.getByTestId("app-sidebar").getByTestId("nav-admin-projects");
const newBadge = (page: Page): Locator => navProjects(page).getByTestId("admin-projects-new-badge");
const isManageGet = (url: string, method: string) => method === "GET" && new URL(url).pathname === MANAGE_PATH;

/** Mở `/admin/projects` và chờ danh sách board tải xong. */
async function openAdminProjects(page: Page) {
  await open(page, "/admin/projects");
  await expect(page.getByTestId("admin-projects-page")).toBeVisible(T10);
  await expect(list(page)).toHaveAttribute("data-state", "ok", T10);
}

/** Mở Backlog của `seq` và chờ header (nơi có nút "Gỡ board") hiện. */
async function openBacklog(page: Page, seq: number, title: string) {
  await open(page, `/backlog?project=${seq}`);
  await expect(page.getByTestId("backlog-project-title")).toHaveText(title, T10);
}

/** Admin gỡ board `seq` trên `/admin/projects` (mở hộp, chờ số liệu, bấm gỡ, chờ hàng biến mất). */
async function adminRemove(page: Page, seq: number) {
  await openAdminProjects(page);
  await projectRow(page, seq).getByTestId("admin-project-remove").click();
  await expect(confirmBox(page)).toHaveAttribute("data-state", "ready", T10);
  await page.getByTestId("project-remove-submit").click();
  await expect(confirmBox(page)).toHaveCount(0, T10);
  await expect(projectRow(page, seq)).toHaveCount(0, T10);
}

/** Admin thêm board bằng wizard (luồng `add` của 013b/118: Project → Quy tắc đóng (bỏ Status) → Xác nhận). */
async function adminAddViaWizard(page: Page, url: string, title: string, ref: string) {
  await open(page, "/projects/new");
  await page.getByTestId("wizard-project-url").fill(url);
  await page.getByTestId("wizard-project-inspect").click();
  const summary = page.getByTestId("wizard-project-summary");
  await expect(summary).toBeVisible(T10);
  await expect(summary).toContainText(title);
  await expect(summary).toContainText(ref);
  await page.getByTestId("wizard-next").click();
  await expect(page.getByTestId("wizard-step-rules")).toBeVisible(T10);
  await page.getByTestId("wizard-rules-field-none").check();
  await page.getByTestId("wizard-next").click();
  await expect(page.getByTestId("wizard-step-confirm")).toBeVisible(T10);
  await page.getByTestId("wizard-add").click();
  await expect(page).toHaveURL(/\/backlog$/, T10);
}

/**
 * Dữ liệu chung của AC-3: mem1 thêm P2 (rỗng), BASELINE cả hai board, rồi I_BOTH lên P1 + P2, I_ONLY lên P2 (issue mới: có nội
 * dung, đã dịch, đã báo); admin cấp P2 cho mem2; I_ONLY đổi nội dung → một job chờ của I_ONLY (không ai chạy hàng đợi).
 */
async function sharedBoardWithData(harness: Harness, browser: Browser, baseURL: string | undefined, page: Page) {
  await harness.setClock(NOW);
  await seedP2(harness, []);
  await setOwners(page.request, ["fake"]);
  await createMember(harness, MEMBER, NO_BOARD);
  await createMember(harness, MEMBER2, ONLY_P1);
  await addP2As(harness, browser, baseURL, MEMBER);
  await harness.runPoll(); // BASELINE P1, P2
  await harness.seedIssues([iBoth()]);
  await seedP2(harness, [iOnly(), iBoth()]);
  await harness.runPoll();
  await harness.runTranslation();
  await harness.setAccess(MEMBER2, P1_P2);
  await seedP2(harness, [iOnlyEdited(), iBoth()]);
  await harness.runPoll();
}

// ---------------------------------------------------------------------------

test("AC-1 Admin xem danh sách board trên /admin/projects", async ({ page, browser, baseURL, harness }) => {
  await harness.setClock(T1);
  await seedP2(harness, [issue("I_OLD", 30, "古い課題")]);
  await setOwners(page.request, ["fake"]);
  await createMember(harness, MEMBER, NO_BOARD);
  await addP2As(harness, browser, baseURL, MEMBER);
  await harness.setClock(NOW);
  await harness.runPoll();

  await openAdminProjects(page);
  const adminPage = page.getByTestId("admin-projects-page");
  await expect(adminPage).toContainText(ADMIN_PROJECTS_LEAD);
  await expect(adminPage).not.toContainText(OLD_LEAD_TAIL);
  // Khối board đứng trên khối owner (UI-1).
  expect(
    await page
      .locator('[data-testid="admin-projects-list"], [data-testid="member-owners"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute("data-testid"))),
  ).toEqual(["admin-projects-list", "member-owners"]);

  const block = list(page);
  await expect(block.getByRole("heading", { level: 2, name: LIST_HEADING })).toBeVisible();
  await expect(block).toContainText(LIST_LEAD);
  await expect(page.getByTestId("admin-projects-table")).toBeVisible();
  await expect.poll(() => rowSeqs(page), T10).toEqual(["1", "2"]);

  const row1 = projectRow(page, 1);
  await expect(row1).toHaveAttribute("data-source", "config");
  await expect(row1).toContainText(TITLE_1);
  await expect(row1).toContainText("fake/1");
  await expect(row1).toContainText(SOURCE_CONFIG);
  await expect(row1.getByTestId("admin-project-added-by")).toContainText("—");
  await expect(row1.getByTestId("admin-project-added-by")).toContainText(NO_ADDER_SR);
  await expect(row1.getByTestId("admin-project-members")).toHaveAttribute("data-count", "0");
  await expect(row1.getByTestId("admin-project-remove")).toHaveCount(0);
  await expect(row1.getByTestId("admin-project-config-note")).toHaveText(CONFIG_NOTE);

  const row2 = projectRow(page, 2);
  await expect(row2).toHaveAttribute("data-source", "app");
  await expect(row2).toContainText(TITLE_2);
  await expect(row2).toContainText("fake/2");
  await expect(row2).toContainText(SOURCE_APP);
  const addedBy = row2.getByTestId("admin-project-added-by");
  await expect(addedBy).toContainText(MEMBER);
  await expect(addedBy).toContainText(T1_SHOWN);
  await expect(addedBy.locator("time")).toHaveAttribute("title", T1_FULL);
  const members = row2.getByTestId("admin-project-members");
  await expect(members).toHaveAttribute("data-count", "1");
  await expect(members).toHaveText("1");
  const remove = row2.getByTestId("admin-project-remove");
  await expect(remove).toBeVisible();
  await expect(remove).toHaveText(/Gỡ board/);
  await expect(remove).toHaveAccessibleName(`Gỡ board ${TITLE_2}`);
  await expect(row2.getByTestId("admin-project-config-note")).toHaveCount(0);

  // Khối owner của 118 vẫn như cũ.
  const owners = page.getByTestId("member-owners");
  await expect(owners).toHaveAttribute("data-state", "set", T10);
  await expect(page.getByTestId("member-owners-input")).toHaveValue("fake");

  await asMember(harness, browser, baseURL, MEMBER, async (m) => {
    const res = await send(m.request, "GET", MANAGE_PATH);
    expectStatus(res, 403, `GET ${MANAGE_PATH} (mem1)`);
    expect(res.json).toEqual({ error: "forbidden" });
  });
});

test("AC-2 Huy hiệu số board mới trên mục Project của khu Quản trị", async ({ page, browser, baseURL, harness }) => {
  await harness.setClock(NOW);
  await seedP2(harness, []);
  await harness.seedBoard({ project: P3, title: TITLE_3, issues: [], statusOptions: STATUS_OPTIONS });
  await createMember(harness, MEMBER, NO_BOARD);
  const seenPuts: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "PUT" && new URL(req.url()).pathname === SEEN_PATH) seenPuts.push(req.url());
  });

  const firstManage = page.waitForResponse((r) => isManageGet(r.url(), r.request().method()), T10);
  await page.goto("/");
  await firstManage;
  await expect(navProjects(page)).toBeVisible(T10);
  await expect(newBadge(page)).toHaveCount(0);

  await setOwners(page.request, ["fake"]);
  await addP2As(harness, browser, baseURL, MEMBER);

  // Trang admin đang mở, không tải lại: huy hiệu tới theo tín hiệu đẩy.
  await expect(newBadge(page)).toHaveText("1", T10);
  await expect(newBadge(page).locator("svg")).toHaveCount(0);
  await expect(navProjects(page)).toHaveAccessibleDescription(badgeDescription(1));
  await expect(navProjects(page)).toHaveText(/Project/);
  // Mảng testid của nhóm Quản trị như 068 AC-1 (huy hiệu không mang tiền tố `nav-admin-`).
  await expect
    .poll(
      () =>
        page
          .getByTestId("app-sidebar")
          .locator('[data-nav-group="admin"] [data-testid^="nav-admin-"]')
          .evaluateAll((els) => els.map((e) => e.getAttribute("data-testid"))),
      T10,
    )
    .toEqual(["nav-admin-invites", "nav-admin-members", "nav-admin-ai-settings", "nav-admin-projects"]);

  await navProjects(page).click();
  await pathIs(page, "/admin/projects");
  await expect(list(page)).toHaveAttribute("data-state", "ok", T10);
  await expect(projectRow(page, 2).getByTestId("admin-project-new")).toHaveText("Mới", T10);
  await expect(projectRow(page, 1).getByTestId("admin-project-new")).toHaveCount(0);
  await expect(newBadge(page)).toHaveCount(0, T10);
  // Chip "Mới" giữ suốt lần xem dù mốc đã lưu (UI-4).
  await expect(projectRow(page, 2).getByTestId("admin-project-new")).toBeVisible();
  await expect.poll(() => seenPuts.length, T10).toBeGreaterThan(0);
  const putsOnFirstVisit = seenPuts.length;

  await page.reload();
  await expect(list(page)).toHaveAttribute("data-state", "ok", T10);
  await expect(projectRow(page, 2)).toBeVisible(T10);
  await expect(page.getByTestId("admin-project-new")).toHaveCount(0);
  await expect(newBadge(page)).toHaveCount(0);

  // Board chính admin thêm không phải mục mới.
  await adminAddViaWizard(page, URL_P3, TITLE_3, "fake/3");
  const afterAdd = page.waitForResponse((r) => isManageGet(r.url(), r.request().method()), T10);
  await open(page, "/");
  await afterAdd;
  await expect(navProjects(page)).toBeVisible(T10);
  await expect(newBadge(page)).toHaveCount(0);
  await openAdminProjects(page);
  await expect(projectRow(page, 3)).toBeVisible(T10);
  await expect(projectRow(page, 3).getByTestId("admin-project-added-by")).toContainText(ADMIN);
  await expect(page.getByTestId("admin-project-new")).toHaveCount(0);
  await expect(newBadge(page)).toHaveCount(0);
  // Mốc đã xem chỉ gửi khi có mục mới (UI-4, GATE 2 điểm 3).
  expect(seenPuts, "PUT mốc đã xem khi không có mục mới").toHaveLength(putsOnFirstVisit);
});

test("AC-3 Admin gỡ board: xoá issue chỉ thuộc board, giữ issue còn trên board khác, thu hồi quyền", async ({ page, browser, baseURL, harness }) => {
  await sharedBoardWithData(harness, browser, baseURL, page);

  // Trước khi gỡ: admin đang xem P2 thấy cả hai issue; có job chờ của I_ONLY.
  await open(page, "/?project=2");
  await expect(inboxRow(page, "I_ONLY")).toBeVisible(T10);
  await expect(inboxRow(page, "I_BOTH")).toBeVisible();
  await open(page, "/queue");
  await expect(queueRow(page, "I_ONLY")).toBeVisible(T10);

  await openAdminProjects(page);
  await projectRow(page, 2).getByTestId("admin-project-remove").click();
  const box = confirmBox(page);
  await expect(box).toBeVisible(T10);
  await expect(box).toHaveAttribute("data-seq", "2");
  await expect(box).toHaveAttribute("data-state", "ready", T10);
  await expect(box.getByRole("heading", { name: confirmTitle(TITLE_2) })).toBeVisible();
  await expect(box).toContainText(READY_BODY_ADMIN);
  const purge = page.getByTestId("project-remove-purge");
  await expect(purge).toHaveAttribute("data-count", "1");
  await expect(purge).toHaveText(purgeText(1));
  const keep = page.getByTestId("project-remove-keep");
  await expect(keep).toHaveAttribute("data-count", "1");
  await expect(keep).toHaveText(keepText(1));
  const members = page.getByTestId("project-remove-members");
  await expect(members).toHaveAttribute("data-count", "2");
  await expect(members).toHaveText(membersText(2));
  const irreversible = page.getByTestId("project-remove-irreversible");
  await expect(irreversible).toContainText(IRREVERSIBLE_TITLE);
  await expect(irreversible).toContainText(IRREVERSIBLE_BODY);
  await expect(page.getByTestId("project-remove-cancel")).toBeFocused();
  await expect(page.getByTestId("project-remove-cancel")).toHaveText("Huỷ");

  await page.getByTestId("project-remove-submit").click();
  await expect(box).toHaveCount(0, T10);
  await expect(projectRow(page, 2)).toHaveCount(0, T10);
  await expect.poll(() => rowSeqs(page), T10).toEqual(["1"]);
  await expect(page.getByTestId("admin-projects-removed")).toHaveText(removedText(TITLE_2, 1, 1));
  await expect(list(page).getByRole("heading", { level: 2, name: LIST_HEADING })).toBeFocused();

  // Inbox: project đang xem (P2) rơi về P1; I_ONLY không còn ở đâu, I_BOTH còn.
  await open(page, "/");
  await expect(page.getByTestId("sidebar-project-name")).toHaveText(TITLE_1, T10);
  await expect(inboxRow(page, "I_BOTH")).toBeVisible(T10);
  await expect(inboxRow(page, "I_ONLY")).toHaveCount(0);
  await open(page, "/issues/I_ONLY");
  await expect(page.getByTestId("issue-not-found")).toBeVisible(T10);
  await open(page, "/queue");
  await expect(page.getByTestId("queue-empty")).toBeVisible(T10);
  await expect(queueRow(page, "I_ONLY")).toHaveCount(0);

  await asMember(harness, browser, baseURL, MEMBER, async (m) => {
    expect(await viewingRefs(m.request, "mem1")).toEqual([]);
  });
  await asMember(harness, browser, baseURL, MEMBER2, async (m2) => {
    expect(await viewingRefs(m2.request, "mem2")).toEqual(["fake/1"]);
    await open(m2, "/backlog?project=2");
    await expect(m2.getByTestId("backlog-project-not-found")).toBeVisible(T10);
  });

  await openBacklog(page, 1, TITLE_1);
  await expect(backlogRow(page, "I_BOTH")).toBeVisible(T10);

  const again = await deleteProject(page.request, 2);
  expectStatus(again, 404, "DELETE /api/projects/2 lần hai (admin)");
  expect(again.json).toEqual({ error: "project_not_found" });
});

test("AC-4 Board nguồn cấu hình không gỡ được từ UI", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll(); // BASELINE P1
  await harness.seedIssues([issue("I_A", 12, "ログイン画面が崩れる")]);
  await harness.runPoll();

  await openAdminProjects(page);
  const row1 = projectRow(page, 1);
  await expect(row1).toBeVisible(T10);
  await expect(row1).toHaveAttribute("data-source", "config");
  await expect(row1.getByTestId("admin-project-remove")).toHaveCount(0);
  await expect(row1.getByTestId("admin-project-config-note")).toHaveText(CONFIG_NOTE);
  await expect(list(page)).toContainText(LIST_LEAD);

  const del = await deleteProject(page.request, 1);
  expectStatus(del, 409, "DELETE /api/projects/1 (admin)");
  expect(del.json).toEqual({ error: "config_project" });
  const preview = await send(page.request, "GET", removalPath(1));
  expectStatus(preview, 200, `GET ${removalPath(1)} (admin)`);
  expect(preview.json).toMatchObject({ seq: 1, removable: false, reason: "config_project" });

  await open(page, "/");
  await expect(inboxRow(page, "I_A")).toBeVisible(T10);
  await openBacklog(page, 1, TITLE_1);
  await expect(backlogRow(page, "I_A")).toHaveAttribute("data-loaded", "true", T10);
  await openAdminProjects(page);
  await expect.poll(() => rowSeqs(page), T10).toEqual(["1"]);
});

test("AC-5 Member gỡ board mình thêm khi chỉ mình xem", async ({ page, browser, baseURL, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([iBoth()]);
  await seedP2(harness, [issue("I_OLD", 30, "古い課題"), iBoth()]);
  await setOwners(page.request, ["fake"]);
  await createMember(harness, MEMBER, NO_BOARD);
  await createMember(harness, MEMBER2, ONLY_P1);
  await addP2As(harness, browser, baseURL, MEMBER);
  await harness.runPoll();

  await asMember(harness, browser, baseURL, MEMBER, async (m) => {
    await openBacklog(m, 2, TITLE_2);
    const button = m.getByTestId("backlog-remove-project");
    await expect(button).toBeVisible(T10);
    await expect(button).toHaveText(/Gỡ board/);
    await expect(m.getByTestId("backlog-add-project")).toBeVisible();

    await button.click();
    const box = confirmBox(m);
    await expect(box).toHaveAttribute("data-state", "ready", T10);
    await expect(box.getByRole("heading", { name: confirmTitle(TITLE_2) })).toBeVisible();
    await expect(box).toContainText(READY_BODY_MEMBER);
    await expect(m.getByTestId("project-remove-purge")).toHaveAttribute("data-count", "1");
    await expect(m.getByTestId("project-remove-purge")).toHaveText(purgeText(1));
    await expect(m.getByTestId("project-remove-keep")).toHaveAttribute("data-count", "1");
    await expect(m.getByTestId("project-remove-keep")).toHaveText(keepText(1));
    await expect(m.getByTestId("project-remove-members")).toHaveCount(0);
    await expect(m.getByTestId("project-remove-irreversible")).toContainText(IRREVERSIBLE_TITLE);
    for (const w of MEMBER_FORBIDDEN_WORDS) await expect(box, `hộp gỡ (member) chứa "${w}"`).not.toContainText(w);

    await m.getByTestId("project-remove-submit").click();
    await pathIs(m, "/");
    await expect(m.getByTestId("translator-no-board")).toBeVisible(T10);
  });

  expect(await viewingRefs(page.request, "admin")).toEqual(["fake/1"]);
  await openAdminProjects(page);
  await expect.poll(() => rowSeqs(page), T10).toEqual(["1"]);
  await expect(projectRow(page, 2)).toHaveCount(0);

  await asMember(harness, browser, baseURL, MEMBER2, async (m2) => {
    await openBacklog(m2, 1, TITLE_1);
    await expect(m2.getByTestId("backlog-row").first()).toBeVisible(T10);
    await expect(m2.getByTestId("backlog-remove-project")).toHaveCount(0);
  });
  await openBacklog(page, 1, TITLE_1);
  await expect(page.getByTestId("backlog-add-project")).toBeVisible(T10);
  await expect(page.getByTestId("backlog-remove-project")).toHaveCount(0);
});

test("AC-6 Member bị từ chối gỡ", async ({ page, browser, baseURL, harness }) => {
  await harness.setClock(NOW);
  await seedP2(harness, [issue("I_OLD", 30, "古い課題")]);
  await setOwners(page.request, ["fake"]);
  await createMember(harness, MEMBER, NO_BOARD);
  await createMember(harness, MEMBER2, ONLY_P1);
  await addP2As(harness, browser, baseURL, MEMBER);
  await harness.runPoll();
  await harness.setAccess(MEMBER2, P1_P2);

  await asMember(harness, browser, baseURL, MEMBER, async (m) => {
    await openBacklog(m, 2, TITLE_2);
    await m.getByTestId("backlog-remove-project").click();
    const box = confirmBox(m);
    await expect(box).toHaveAttribute("data-state", "denied", T10);
    await expect(box).toHaveAttribute("data-reason", "shared_with_others");
    await expect(box.getByRole("heading", { name: deniedTitle(TITLE_2) })).toBeVisible();
    await expect(box).toContainText(SHARED_BODY_MEMBER);
    await expect(m.getByTestId("project-remove-submit")).toHaveCount(0);
    await expect(m.getByTestId("project-remove-cancel")).toHaveText("Đóng");
    for (const w of MEMBER_FORBIDDEN_WORDS) await expect(box, `hộp gỡ (member) chứa "${w}"`).not.toContainText(w);
    await m.getByTestId("project-remove-cancel").click();
    await expect(box).toHaveCount(0, T10);
    await expect(m.getByTestId("backlog-remove-project")).toBeFocused();

    const denied = await deleteProject(m.request, 2);
    expectStatus(denied, 409, "DELETE /api/projects/2 (mem1, đã cấp mem2)");
    expect(denied.json).toEqual({ error: "shared_with_others" });

    const outOfScope = await deleteProject(m.request, 1);
    expectStatus(outOfScope, 404, "DELETE /api/projects/1 (mem1, ngoài phạm vi)");
    expect(outOfScope.json).toEqual({ error: "project_not_found" });
    const missing = await deleteProject(m.request, 99);
    expectStatus(missing, 404, "DELETE /api/projects/99 (mem1)");
    expect(missing.json).toEqual({ error: "project_not_found" });
  });

  await asMember(harness, browser, baseURL, MEMBER2, async (m2) => {
    expect(await viewingRefs(m2.request, "mem2")).toEqual(["fake/1", "fake/2"]);
    await openBacklog(m2, 2, TITLE_2);
    await expect(backlogRow(m2, "I_OLD")).toBeVisible(T10);
    await expect(m2.getByTestId("backlog-remove-project")).toHaveCount(0);
    const notAdder = await deleteProject(m2.request, 2);
    expectStatus(notAdder, 409, "DELETE /api/projects/2 (mem2)");
    expect(notAdder.json).toEqual({ error: "not_adder" });
  });

  // Không còn member khác, nhưng có link mời còn hiệu lực chứa P2.
  await harness.setAccess(MEMBER2, ONLY_P1);
  await createInvite(page.request, ["org:fake/2"]);
  await asMember(harness, browser, baseURL, MEMBER, async (m) => {
    const denied = await deleteProject(m.request, 2);
    expectStatus(denied, 409, "DELETE /api/projects/2 (mem1, có link mời)");
    expect(denied.json).toEqual({ error: "shared_with_others" });
    expect(await viewingRefs(m.request, "mem1")).toEqual(["fake/2"]);
  });
  await openAdminProjects(page);
  await expect.poll(() => rowSeqs(page), T10).toEqual(["1", "2"]);
});

test("AC-7 Thêm lại board đã gỡ là theo dõi lại sạch", async ({ page, browser, baseURL, harness }) => {
  await harness.setClock(NOW);
  await seedP2(harness, []);
  await setOwners(page.request, ["fake"]);
  await createMember(harness, MEMBER, NO_BOARD);
  await createMember(harness, MEMBER2, ONLY_P1);
  await addP2As(harness, browser, baseURL, MEMBER);
  await harness.setAccess(MEMBER2, P1_P2);
  const token = await createInvite(page.request, ["org:fake/1", "org:fake/2"]);
  await harness.runPoll(); // BASELINE P1, P2
  await seedP2(harness, [iOnly()]);
  await harness.runPoll(); // I_ONLY mới: có nội dung, job dịch
  await harness.runTranslation();
  const toastsBefore = (await harness.toasts()).length;
  expect(toastsBefore, "I_ONLY đã được báo trước khi gỡ").toBeGreaterThan(0);
  expect(await inviteRefs(page.request, token)).toEqual(["fake/1", "fake/2"]);

  await adminRemove(page, 2);

  await adminAddViaWizard(page, URL_P2, TITLE_2, "fake/2");
  await expect(page.getByTestId("backlog-not-scanned")).toBeVisible(T10);
  await harness.runPoll();
  const report = await harness.runTranslation();
  expect(report.ok, "không job dịch nào sau khi thêm lại").toBe(0);
  expect(await harness.toasts(), "không toast mới").toHaveLength(toastsBefore);

  await openBacklog(page, 2, TITLE_2);
  await expect(backlogRow(page, "I_ONLY")).toHaveAttribute("data-loaded", "false", T10);
  await open(page, "/queue");
  await expect(page.getByTestId("queue-empty")).toBeVisible(T10);
  await expect(queueRow(page, "I_ONLY")).toHaveCount(0);

  await asMember(harness, browser, baseURL, MEMBER2, async (m2) => {
    expect(await viewingRefs(m2.request, "mem2")).toEqual(["fake/1"]);
  });
  expect(await inviteRefs(page.request, token)).toEqual(["fake/1"]);

  await openAdminProjects(page);
  const addedBy = projectRow(page, 2).getByTestId("admin-project-added-by");
  await expect(addedBy).toContainText(ADMIN, T10);
  await expect(addedBy).not.toContainText(MEMBER);
  await expect(projectRow(page, 2).getByTestId("admin-project-members")).toHaveAttribute("data-count", "0");
});
