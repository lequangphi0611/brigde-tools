// @story: 119
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { APIRequestContext, APIResponse, Browser, BrowserContext, Locator, Page } from "@playwright/test";

/**
 * Member tự cấp quyền xem board đã theo dõi + board hạn chế (119). Member có translator dán URL một board đang theo dõi mà mình chưa được
 * cấp vào wizard "Thêm project": owner của board trong danh sách owner admin cho phép (118) và board **không hạn chế** → Kiểm tra trả
 * `409 { error: "self_grantable", title }`, bước Project hiện khối `wizard-self-grant` (không phải lỗi) với nút "Xem board này"
 * (`wizard-self-grant-submit`); bấm thì `POST /api/projects/self-grant { url }` cấp quyền xem board cho chính member và mở Backlog của board.
 * Board hạn chế giữ đúng mã, thân, copy `tracked_not_granted` của 118. Admin thấy từng lượt tự cấp trong hàng board ở `/admin/projects`
 * (`admin-project-self-grants`), chip "Mới" và huy hiệu `admin-projects-new-badge` (câu trình đọc màn hình theo loại mục); công tắc
 * "Hạn chế" (`admin-project-restricted`, `PUT /api/projects/:seq/restricted`, chỉ admin) trên mọi hàng. Câu 1 = "Mở sẵn": board `config`,
 * board có sẵn và board admin thêm không hạn chế; board member thêm hạn chế. Bật hạn chế không thu hồi quyền đã tự cấp.
 *
 * Quy ước (spec 119, như 118/120a): sau `reset` có admin mặc định `fake-user` (phiên sẵn trong context mặc định), `org:fake/1` (`seq` 1,
 * "Fake Project", nguồn `config`, không hạn chế), danh sách owner rỗng. P2 = `org:fake/2` "Bảng thứ hai" nạp bằng `seedBoard` với một issue
 * I_P2; "admin thêm P2" = admin gọi `POST /api/projects` (phiên admin, `statusField: null`) rồi `harness.runPoll()` (P2 `seq` 2, không hạn
 * chế). P3 = `org:fake/3` "三枚目のボード" do mem1 thêm (hạn chế). OTHER = `org:other/3` admin thêm trong app (không hạn chế, owner không
 * được phép). "mem1" = member `dong-nghiep`, translator, chưa có board; "mem2" = member `dong-nghiep-hai`, translator, chỉ `org:fake/1`;
 * mỗi member một context riêng. "Đặt owner" = admin `PUT /api/projects/member-owners { owners: ["fake"] }`. Lời gọi HTTP thô
 * (`page.request` / `m.request`) chỉ ở chỗ AC ghi rõ route; bước dựng dữ liệu "mem1 tự cấp P2" của AC-3 dùng route `self-grant` (D-8;
 * luồng wizard đã khoá ở AC-1). Mọi `POST` gửi thân JSON (router không cho `POST` thiếu thân, ADR-0044). Copy lấy đúng mục UI-1…UI-6.
 *
 * Không cần harness mới. Khẳng định "harness không ghi lần gọi GitHub nào cho bước Kiểm tra và Tự cấp" của AC-1 **không** có ở đây:
 * harness chỉ đếm `findUser` (104), không đếm lần gọi `GitHubGateway` theo board; spec cho phép bỏ (đã khoá bằng unit AC-8, AC-9).
 * Không khẳng định URL còn `?project=2` sau khi tự cấp: route Backlog áp link chuyển project rồi bỏ `project` khỏi URL (048); thay bằng
 * đường dẫn `/backlog` + tên board ở đầu Backlog + `GET /api/viewing-project`.
 */
test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

const T10 = { timeout: 10_000 };
/** Đồng hồ server sau `reset`. */
const NOW = "2026-12-01T03:00:00Z";
/** AC-2: admin thêm P2 lúc T1, mem1 tự cấp P2 lúc T2 (giờ VN 10:20, cùng ngày với đồng hồ trang `PAGE_NOW`). */
const T1 = "2026-12-01T03:10:00Z";
const T2 = "2026-12-01T03:20:00Z";
const T2_SHOWN = "10:20";
const T2_FULL = "01/12/2026 10:20";
/** Đồng hồ của trang (mọi `page.clock.setFixedTime`): sau mọi mốc server của test. */
const PAGE_NOW = "2026-12-01T04:00:00Z";

const P2 = { owner: "fake", number: 2 };
const P3 = { owner: "fake", number: 3 };
const OTHER = { owner: "other", number: 3 };
const TITLE_1 = "Fake Project";
const TITLE_2 = "Bảng thứ hai";
const TITLE_3 = "三枚目のボード";
const TITLE_OTHER = "他チームのボード";
const URL_P1 = "https://ghes.example/orgs/fake/projects/1";
const URL_P2 = "https://ghes.example/orgs/fake/projects/2";
const URL_P3 = "https://ghes.example/orgs/fake/projects/3";
const URL_P9 = "https://ghes.example/orgs/fake/projects/9";
const URL_OTHER = "https://ghes.example/orgs/other/projects/3";
const STATUS_OPTIONS = ["未着手", "対応中", "完了"];

const ADMIN = "fake-user";
const MEMBER = "dong-nghiep";
const MEMBER2 = "dong-nghiep-hai";
const PASSWORD = "mat-khau-dong-nghiep-1";
const NO_BOARD = [{ tool: "translator", projects: [] as string[] }];
const ONLY_P1 = [{ tool: "translator", projects: ["org:fake/1"] }];

const OWNERS_PATH = "/api/projects/member-owners";
const INSPECT_PATH = "/api/projects/inspect";
const ADD_PATH = "/api/projects";
const SELF_GRANT_PATH = "/api/projects/self-grant";
const MANAGE_PATH = "/api/projects/manage";
const restrictedPath = (seq: number) => `/api/projects/${seq}/restricted`;
const projectPath = (seq: number) => `/api/projects/${seq}`;
/** Route admin mà trang của member không được gọi (118 AC-1, giữ ở 119 AC-1). */
const ADMIN_ENV_PATHS = ["/api/status", "/api/status/checks", "/api/onboarding"];

// ---- Copy đã chốt (mục UI của spec 119; copy 118 giữ nguyên) ----

/** UI-1: tiêu đề khối `wizard-self-grant` (`{name}` = `title` của thân 409). */
const selfGrantTitle = (name: string) => `Board “${name}” đã được theo dõi trong app.`;
const SELF_GRANT_BODY_1 =
  "Bạn chưa được cấp quyền xem board này nhưng tự mở được, không cần nhờ admin: bấm Xem board này, board vào danh sách board của bạn và Backlog của board mở ngay.";
const SELF_GRANT_BODY_2 = "Admin thấy tên bạn và thời điểm bạn tự mở trên màn project.";
const SELF_GRANT_BUTTON = "Xem board này";
/** UI-3: `wizard-self-grant-error` ở bước Project. */
const SELF_GRANT_ERR_NOT_GRANTED =
  "Không mở được quyền xem: admin vừa đổi cài đặt của board này. Bạn chưa được cấp quyền xem board này. Nhờ admin cấp quyền xem cho bạn.";
const SELF_GRANT_ERR_NOT_TRACKED =
  "Không mở được quyền xem: board vừa bị gỡ khỏi app. Bấm Kiểm tra lại nếu muốn thêm board này như board mới.";
/** 118 UI-5: hai câu `tracked_not_granted` của `wizard-project-error` (giữ nguyên ở 119 cho board hạn chế). */
const NOT_GRANTED_TITLE = "Board này đã được theo dõi trong app.";
const NOT_GRANTED_HINT = "Bạn chưa được cấp quyền xem board này. Nhờ admin cấp quyền xem cho bạn.";
/** 118 UI-5: biến thể member của `already_tracked` (board `config`). */
const TRACKED_CONFIG_HINT_MEMBER = "Project do admin khai báo trong cấu hình của app.";
const OWNER_NOT_ALLOWED_TITLE = "Board này không thuộc owner admin cho phép.";
/** UI-4: nhãn danh sách lượt tự cấp; câu cuối của `admin-projects-restricted-help` (phương án D "Mở sẵn"). */
const SELF_GRANTS_LABEL = "Tự cấp quyền xem";
const RESTRICTED_DEFAULT = "Board member thêm hạn chế sẵn để chỉ người thêm và admin xem; các board khác không hạn chế sẵn.";
/** UI-5: tên truy cập và dòng trạng thái của công tắc. */
const restrictedName = (name: string) => `Hạn chế board ${name}`;
const RESTRICTED_ON_STATUS = "Member không tự cấp được";
const RESTRICTED_OFF_STATUS = "Member tự cấp được";
/** UI-6: câu trình đọc màn hình của huy hiệu khi chỉ có lượt tự cấp. */
const selfGrantBadgeDescription = (m: number) => `${m} lượt tự cấp quyền xem mới`;
/** Quy tắc copy member (UI, như 117/118): không lệnh vận hành, không chữ "hạn chế" (Câu 8). */
const MEMBER_FORBIDDEN_WORDS = ["gh ", "pnpm", "GH_HOST", "config.json", "xem log của app", "hạn chế"];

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
const iP2 = () => issue("I_P2", 31, "二枚目のボードの課題");

async function seedP2(harness: Harness) {
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [iP2()], statusOptions: STATUS_OPTIONS });
}
async function seedP3(harness: Harness) {
  await harness.seedBoard({ project: P3, title: TITLE_3, issues: [issue("I_P3", 32, "三枚目の課題")], statusOptions: STATUS_OPTIONS });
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
function expectBody(body: Body, status: number, json: unknown, label: string) {
  expectStatus(body, status, label);
  expect(body.json, label).toEqual(json);
}
function expect2xx(body: Body, label: string) {
  expect(body.status, `${label}: ${body.text}`).toBeGreaterThanOrEqual(200);
  expect(body.status, `${label}: ${body.text}`).toBeLessThan(300);
}
/** "Đặt owner" của spec: admin lưu danh sách owner (phiên admin của `page`). */
async function setOwners(admin: APIRequestContext, owners: string[]) {
  expectStatus(await send(admin, "PUT", OWNERS_PATH, { owners }), 200, `PUT ${OWNERS_PATH} ${JSON.stringify(owners)}`);
}
const inspectApi = (api: APIRequestContext, url: string) => send(api, "POST", INSPECT_PATH, { url });
const addApi = (api: APIRequestContext, url: string) => send(api, "POST", ADD_PATH, { url, statusField: null, closedStatuses: [] });
const selfGrantApi = (api: APIRequestContext, url: string) => send(api, "POST", SELF_GRANT_PATH, { url });
const setRestrictedApi = (api: APIRequestContext, seq: number, restricted: boolean) => send(api, "PUT", restrictedPath(seq), { restricted });

/** "Admin thêm <board>" (phiên admin của `page`): `POST /api/projects` với `statusField: null`; trả `seq` của board mới. */
async function adminAdds(admin: APIRequestContext, url: string): Promise<number> {
  const res = await addApi(admin, url);
  expect2xx(res, `POST ${ADD_PATH} ${url} (admin)`);
  return (res.json as { seq: number }).seq;
}
/** "mem1 thêm <board>" (luồng wizard đã khoá ở 118); trả `seq` của board mới. */
async function memberAdds(harness: Harness, browser: Browser, baseURL: string | undefined, username: string, url: string): Promise<number> {
  let seq = 0;
  await asMember(harness, browser, baseURL, username, async (m) => {
    const res = await addApi(m.request, url);
    expect2xx(res, `POST ${ADD_PATH} ${url} (${username})`);
    seq = (res.json as { seq: number }).seq;
  });
  return seq;
}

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

interface ActivityDto {
  kind: string;
  userId: number;
  username: string | null;
  at: string;
  isNew: boolean;
}
interface ManageRowDto {
  seq: number;
  restricted: boolean;
  activity: ActivityDto[];
}
async function manageRow(admin: APIRequestContext, seq: number): Promise<ManageRowDto> {
  const res = await send(admin, "GET", MANAGE_PATH);
  expectStatus(res, 200, `GET ${MANAGE_PATH} (admin)`);
  const row = (res.json as { projects: ManageRowDto[] }).projects.find((p) => p.seq === seq);
  expect(row, `GET ${MANAGE_PATH}: không có seq ${seq}`).toBeDefined();
  return row!;
}
const iso = (at: string) => new Date(at).toISOString();

// ---- Tương tác như người dùng ----

const pathIs = async (page: Page, path: string) => expect.poll(() => new URL(page.url()).pathname, T10).toBe(path);
async function open(page: Page, path: string) {
  await page.clock.setFixedTime(PAGE_NOW);
  await page.goto(path);
}

async function inspect(page: Page, url: string) {
  await page.getByTestId("wizard-project-url").fill(url);
  await page.getByTestId("wizard-project-inspect").click();
}
/** Mở wizard của member và chờ trang đọc xong danh sách owner. */
async function openWizard(page: Page) {
  await open(page, "/projects/new");
  await expect(page.getByTestId("wizard-step-project")).toBeVisible(T10);
  await expect(page.getByTestId("wizard-member-owners")).toHaveAttribute("data-state", "ok", T10);
}
const selfGrantBlock = (page: Page): Locator => page.getByTestId("wizard-self-grant");
const projectError = (page: Page): Locator => page.getByTestId("wizard-project-error");

/** Kiểm `url` và chờ khối tự cấp ở `ready` với tên `name`; không lỗi, không tóm tắt, không "Tiếp tục". */
async function expectSelfGrantReady(page: Page, url: string, name: string) {
  await inspect(page, url);
  const block = selfGrantBlock(page);
  await expect(block).toHaveAttribute("data-state", "ready", T10);
  await expect(block).toContainText(name);
  await expect(projectError(page)).toHaveCount(0);
  await expect(page.getByTestId("wizard-next")).toHaveCount(0);
  await expect(page.getByTestId("wizard-project-summary")).toHaveCount(0);
  await expect(page.getByTestId("wizard-self-grant-submit")).toBeVisible();
}
/** Bấm "Xem board này" và chờ Backlog của board `title` mở. */
async function selfGrantAndOpenBacklog(page: Page, title: string) {
  await page.getByTestId("wizard-self-grant-submit").click();
  await pathIs(page, "/backlog");
  await expect(page.getByTestId("backlog-project-title")).toHaveText(title, T10);
}
async function expectNoMemberOpsCopy(box: Locator, label: string) {
  for (const w of MEMBER_FORBIDDEN_WORDS) await expect(box, `${label} chứa "${w}"`).not.toContainText(w);
  await expect(box.locator("code"), `${label} có đoạn code`).toHaveCount(0);
}

const list = (page: Page): Locator => page.getByTestId("admin-projects-list");
const projectRow = (page: Page, seq: number): Locator => page.locator(`[data-testid="admin-project-row"][data-seq="${seq}"]`);
const restrictedSwitch = (page: Page, seq: number): Locator => projectRow(page, seq).getByTestId("admin-project-restricted");
const navProjects = (page: Page): Locator => page.getByTestId("app-sidebar").getByTestId("nav-admin-projects");
const newBadge = (page: Page): Locator => navProjects(page).getByTestId("admin-projects-new-badge");
const isManageGet = (url: string, method: string) => method === "GET" && new URL(url).pathname === MANAGE_PATH;

/** Mở `/admin/projects` và chờ danh sách board tải xong. */
async function openAdminProjects(page: Page) {
  await open(page, "/admin/projects");
  await expect(page.getByTestId("admin-projects-page")).toBeVisible(T10);
  await expect(list(page)).toHaveAttribute("data-state", "ok", T10);
}
/** Công tắc "Hạn chế" của hàng `seq` ở giá trị đã lưu `on` (thuộc tính server, trạng thái `checked`, dòng trạng thái có chữ). */
async function expectRestricted(page: Page, seq: number, on: boolean) {
  const sw = restrictedSwitch(page, seq);
  await expect(sw).toHaveAttribute("data-restricted", String(on), T10);
  if (on) await expect(sw).toBeChecked();
  else await expect(sw).not.toBeChecked();
  await expect(projectRow(page, seq)).toContainText(on ? RESTRICTED_ON_STATUS : RESTRICTED_OFF_STATUS);
}
/** Admin bấm công tắc của hàng `seq` (trang `/admin/projects` đã mở) và chờ giá trị đã lưu thành `on`. */
async function toggleRestricted(page: Page, seq: number, on: boolean) {
  await restrictedSwitch(page, seq).click();
  await expectRestricted(page, seq, on);
  await expect(projectRow(page, seq).getByTestId("admin-project-restricted-error")).toHaveCount(0);
}

/** "Đặt owner ["fake"]; admin thêm P2" (P2 `seq` 2, không hạn chế; poll lấy mốc) + mem1, mem2. */
async function ownersAndAdminAddsP2(harness: Harness, page: Page) {
  await seedP2(harness);
  await setOwners(page.request, ["fake"]);
  await createMember(harness, MEMBER, NO_BOARD);
  await createMember(harness, MEMBER2, ONLY_P1);
  expect(await adminAdds(page.request, URL_P2), "seq của P2").toBe(2);
  await harness.runPoll(); // BASELINE P1, P2
}

// ---------------------------------------------------------------------------

test("AC-1 Member tự cấp board đã theo dõi từ wizard", async ({ page, browser, baseURL, harness }) => {
  await ownersAndAdminAddsP2(harness, page);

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

    await open(m, "/");
    await expect(m.getByTestId("translator-no-board")).toBeVisible(T10);
    await m.getByTestId("translator-no-board-add").click();
    await pathIs(m, "/projects/new");
    await expect(m.getByTestId("wizard-step-project")).toBeVisible(T10);
    await expect(m.getByTestId("wizard-member-owners")).toHaveAttribute("data-state", "ok", T10);

    await expectSelfGrantReady(m, URL_P2, TITLE_2);
    const block = selfGrantBlock(m);
    await expect(block).toContainText(selfGrantTitle(TITLE_2));
    await expect(block).toContainText(SELF_GRANT_BODY_1);
    await expect(block).toContainText(SELF_GRANT_BODY_2);
    await expect(m.getByTestId("wizard-self-grant-submit")).toHaveText(SELF_GRANT_BUTTON);
    await expect(m.getByTestId("wizard-self-grant-error")).toHaveCount(0);
    await expectNoMemberOpsCopy(block, "wizard-self-grant (member)");

    // Kiểm tra không ghi: thân 409 có tên board, không `seq`, không `source` (D-8).
    expectBody(await inspectApi(m.request, URL_P2), 409, { error: "self_grantable", title: TITLE_2 }, "inspect P2 (mem1)");
    expect(await viewingRefs(m.request, "mem1, sau Kiểm tra")).toEqual([]);

    await selfGrantAndOpenBacklog(m, TITLE_2);
    await expect(m.locator('[data-testid="backlog-row"][data-issue-id="I_P2"]')).toBeVisible(T10);

    expect(await viewingRefs(m.request, "mem1, sau tự cấp")).toEqual(["fake/2"]);
    await open(m, "/projects");
    const options = m.getByTestId("project-switch-page").getByTestId("viewing-project-option");
    await expect(options).toHaveCount(1, T10);
    await expect(options.first()).toContainText(TITLE_2);

    expectBody(await selfGrantApi(m.request, URL_P2), 409, { error: "already_tracked", seq: 2, source: "app" }, "self-grant P2 lần hai (mem1)");

    expect(adminEnvCalls, "trang member gọi route môi trường của admin").toEqual([]);
    expect(forbidden, "trang member nhận 403").toEqual([]);
  });
});

test("AC-2 Admin thấy lượt tự cấp trên màn project và huy hiệu", async ({ page, browser, baseURL, harness }) => {
  await harness.setClock(T1);
  await ownersAndAdminAddsP2(harness, page);

  // Admin đang mở "/": P2 do chính admin thêm nên không có huy hiệu.
  const firstManage = page.waitForResponse((r) => isManageGet(r.url(), r.request().method()), T10);
  await open(page, "/");
  await firstManage;
  await expect(navProjects(page)).toBeVisible(T10);
  await expect(newBadge(page)).toHaveCount(0);

  await harness.setClock(T2);
  await asMember(harness, browser, baseURL, MEMBER, async (m) => {
    await openWizard(m);
    await expectSelfGrantReady(m, URL_P2, TITLE_2);
    await selfGrantAndOpenBacklog(m, TITLE_2);
  });

  // Trang admin đang mở, không tải lại: huy hiệu tới theo tín hiệu đẩy.
  await expect(newBadge(page)).toHaveText("1", T10);
  await expect(navProjects(page)).toHaveAccessibleDescription(selfGrantBadgeDescription(1));

  await navProjects(page).click();
  await pathIs(page, "/admin/projects");
  await expect(list(page)).toHaveAttribute("data-state", "ok", T10);
  const row2 = projectRow(page, 2);
  const grants = row2.getByTestId("admin-project-self-grants");
  await expect(grants).toBeVisible(T10);
  await expect(grants).toContainText(SELF_GRANTS_LABEL);
  const grant = row2.getByTestId("admin-project-self-grant");
  await expect(grant).toHaveCount(1);
  await expect(grant).toContainText(MEMBER);
  await expect(grant).toContainText(T2_SHOWN);
  await expect(grant.locator("time")).toHaveAttribute("title", T2_FULL);
  await expect(row2.getByTestId("admin-project-new")).toHaveText("Mới");
  await expect(row2.getByTestId("admin-project-added-by")).toContainText(ADMIN);
  await expect(row2.getByTestId("admin-project-added-by")).not.toContainText(MEMBER);
  await expect(row2.getByTestId("admin-project-members")).toHaveAttribute("data-count", "1");
  await expect(projectRow(page, 1).getByTestId("admin-project-self-grants")).toHaveCount(0);

  // Mở trang thì lưu mốc: huy hiệu mất; tải lại thì không còn chip "Mới".
  await expect(newBadge(page)).toHaveCount(0, T10);
  await page.reload();
  await expect(list(page)).toHaveAttribute("data-state", "ok", T10);
  await expect(projectRow(page, 2)).toBeVisible(T10);
  await expect(page.getByTestId("admin-project-new")).toHaveCount(0);
  await expect(newBadge(page)).toHaveCount(0);

  const row = await manageRow(page.request, 2);
  expect(row.activity.map((a) => ({ kind: a.kind, username: a.username, at: iso(a.at) }))).toEqual([
    { kind: "added", username: ADMIN, at: iso(T1) },
    { kind: "self_granted", username: MEMBER, at: iso(T2) },
  ]);
});

test("AC-3 Board hạn chế: không tự cấp; bật không thu hồi quyền đã tự cấp; tắt thì tự cấp được", async ({ page, browser, baseURL, harness }) => {
  await ownersAndAdminAddsP2(harness, page);
  await asMember(harness, browser, baseURL, MEMBER, async (m) => {
    expectBody(await selfGrantApi(m.request, URL_P2), 200, { seq: 2 }, "self-grant P2 (mem1)");
  });

  await openAdminProjects(page);
  await expectRestricted(page, 2, false);
  await toggleRestricted(page, 2, true);
  await page.reload();
  await expect(list(page)).toHaveAttribute("data-state", "ok", T10);
  await expectRestricted(page, 2, true);
  expect((await manageRow(page.request, 2)).restricted, "restricted của seq 2").toBe(true);

  await asMember(harness, browser, baseURL, MEMBER2, async (m2) => {
    await openWizard(m2);
    await inspect(m2, URL_P2);
    const err = projectError(m2);
    await expect(err).toHaveAttribute("data-error-code", "tracked_not_granted", T10);
    await expect(err).toContainText(NOT_GRANTED_TITLE);
    await expect(err).toContainText(NOT_GRANTED_HINT);
    await expect(err).not.toContainText(TITLE_2);
    await expect(selfGrantBlock(m2)).toHaveCount(0);
    await expect(m2.getByTestId("wizard-self-grant-submit")).toHaveCount(0);

    expectBody(await selfGrantApi(m2.request, URL_P2), 409, { error: "tracked_not_granted" }, "self-grant P2 (mem2, hạn chế)");
    expect(await viewingRefs(m2.request, "mem2, board hạn chế")).toEqual(["fake/1"]);
  });

  // Bật hạn chế không thu hồi quyền đã tự cấp.
  await asMember(harness, browser, baseURL, MEMBER, async (m) => {
    expect(await viewingRefs(m.request, "mem1, sau khi bật hạn chế")).toEqual(["fake/2"]);
  });

  await toggleRestricted(page, 2, false);
  expect((await manageRow(page.request, 2)).restricted, "restricted của seq 2 sau khi tắt").toBe(false);

  await asMember(harness, browser, baseURL, MEMBER2, async (m2) => {
    await openWizard(m2);
    await expectSelfGrantReady(m2, URL_P2, TITLE_2);
    await selfGrantAndOpenBacklog(m2, TITLE_2);
    expect(await viewingRefs(m2.request, "mem2, sau tự cấp")).toEqual(["fake/1", "fake/2"]);

    expectBody(await setRestrictedApi(m2.request, 2, true), 403, { error: "forbidden" }, "PUT /api/projects/2/restricted (member)");
  });
  expect((await manageRow(page.request, 2)).restricted, "member không đổi được cờ").toBe(false);
});

test("AC-4 Giá trị mặc định của cờ hạn chế (Mở sẵn) và thứ tự kiểm", async ({ page, browser, baseURL, harness }) => {
  await seedP2(harness);
  await seedP3(harness);
  await seedOther(harness);
  await setOwners(page.request, ["fake"]);
  await createMember(harness, MEMBER, NO_BOARD);
  await createMember(harness, MEMBER2, ONLY_P1);
  expect(await adminAdds(page.request, URL_P2), "seq của P2").toBe(2);
  const otherSeq = await adminAdds(page.request, URL_OTHER);
  const p3Seq = await memberAdds(harness, browser, baseURL, MEMBER, URL_P3);
  await harness.runPoll();

  await openAdminProjects(page);
  await expect(page.getByTestId("admin-projects-restricted-help")).toContainText(RESTRICTED_DEFAULT);
  await expect(projectRow(page, 1)).toHaveAttribute("data-source", "config");
  await expectRestricted(page, 1, false);
  await expectRestricted(page, 2, false);
  await expectRestricted(page, otherSeq, false);
  await expectRestricted(page, p3Seq, true);
  await expect(restrictedSwitch(page, 1)).toHaveAttribute("role", "switch");
  await expect(restrictedSwitch(page, 1)).toHaveAccessibleName(restrictedName(TITLE_1));
  await expect(restrictedSwitch(page, p3Seq)).toHaveAccessibleName(restrictedName(TITLE_3));

  // mem1 chỉ được cấp P3 (board mình thêm): board `config` mặc định không hạn chế → tự cấp được.
  await asMember(harness, browser, baseURL, MEMBER, async (m) => {
    expect(await viewingRefs(m.request, "mem1")).toEqual(["fake/3"]);
    await openWizard(m);
    await expectSelfGrantReady(m, URL_P1, TITLE_1);
    expectBody(await inspectApi(m.request, URL_P1), 409, { error: "self_grantable", title: TITLE_1 }, "inspect fake/1 (mem1)");
  });

  await asMember(harness, browser, baseURL, MEMBER2, async (m2) => {
    await openWizard(m2);
    const err = projectError(m2);

    await inspect(m2, URL_P1);
    await expect(err).toHaveAttribute("data-error-code", "already_tracked", T10);
    await expect(err).toContainText("Project này đã được theo dõi (#1).");
    await expect(err).toContainText(TRACKED_CONFIG_HINT_MEMBER);
    await expect(selfGrantBlock(m2)).toHaveCount(0);

    await inspect(m2, URL_P3);
    await expect(err).toHaveAttribute("data-error-code", "tracked_not_granted", T10);
    await expect(err).toContainText(NOT_GRANTED_TITLE);
    await expect(err).toContainText(NOT_GRANTED_HINT);
    await expect(selfGrantBlock(m2)).toHaveCount(0);

    await inspect(m2, URL_OTHER);
    await expect(err).toHaveAttribute("data-error-code", "owner_not_allowed", T10);
    await expect(err).toContainText(OWNER_NOT_ALLOWED_TITLE);
    await expect(selfGrantBlock(m2)).toHaveCount(0);

    expectBody(await selfGrantApi(m2.request, URL_OTHER), 409, { error: "owner_not_allowed" }, "self-grant OTHER (mem2)");
    expectBody(await selfGrantApi(m2.request, URL_P9), 409, { error: "not_tracked" }, "self-grant fake/9 (mem2)");
    expect(await viewingRefs(m2.request, "mem2")).toEqual(["fake/1"]);
  });
});

test("AC-5 Đua giữa Kiểm tra và bấm tự cấp", async ({ page, browser, baseURL, harness }) => {
  await ownersAndAdminAddsP2(harness, page);

  await asMember(harness, browser, baseURL, MEMBER, async (m) => {
    await openWizard(m);
    await expectSelfGrantReady(m, URL_P2, TITLE_2);

    // Admin bật hạn chế P2 giữa Kiểm tra và bấm.
    expectBody(await setRestrictedApi(page.request, 2, true), 200, { seq: 2, restricted: true }, "PUT /api/projects/2/restricted true (admin)");
    await m.getByTestId("wizard-self-grant-submit").click();
    const error = m.getByTestId("wizard-self-grant-error");
    await expect(error).toHaveAttribute("data-error-code", "tracked_not_granted", T10);
    await expect(error).toHaveAttribute("role", "alert");
    await expect(error).toHaveText(SELF_GRANT_ERR_NOT_GRANTED);
    await expect(selfGrantBlock(m)).toHaveAttribute("data-state", "error");
    await expect(m.getByTestId("wizard-self-grant-submit")).toHaveCount(0);
    await expectNoMemberOpsCopy(selfGrantBlock(m), "wizard-self-grant-error tracked_not_granted (member)");
    await pathIs(m, "/projects/new");
    expect(await viewingRefs(m.request, "mem1, sau khi bị chặn")).toEqual([]);

    // Admin tắt hạn chế; mem1 Kiểm tra lại rồi admin gỡ P2 trước khi mem1 bấm.
    expectBody(await setRestrictedApi(page.request, 2, false), 200, { seq: 2, restricted: false }, "PUT /api/projects/2/restricted false (admin)");
    await expectSelfGrantReady(m, URL_P2, TITLE_2);
    await expect(m.getByTestId("wizard-self-grant-error")).toHaveCount(0);
    expect2xx(await send(page.request, "DELETE", projectPath(2)), "DELETE /api/projects/2 (admin)");
    await m.getByTestId("wizard-self-grant-submit").click();
    await expect(error).toHaveAttribute("data-error-code", "not_tracked", T10);
    await expect(error).toHaveAttribute("role", "alert");
    await expect(error).toHaveText(SELF_GRANT_ERR_NOT_TRACKED);
    await expect(m.getByTestId("wizard-self-grant-submit")).toHaveCount(0);
    await pathIs(m, "/projects/new");
    expect(await viewingRefs(m.request, "mem1, sau khi board bị gỡ")).toEqual([]);
  });

  // Không có project mới, không quyền mới.
  expect(await viewingRefs(page.request, "admin")).toEqual(["fake/1"]);
});
