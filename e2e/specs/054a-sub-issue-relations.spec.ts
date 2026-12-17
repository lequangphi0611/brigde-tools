// @story: 054a
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { APIRequestContext, APIResponse, Page } from "@playwright/test";

/**
 * Quan hệ cha/con sub-issue (054a): dữ liệu + read model, **không UI** (panel là 054b). Hợp đồng là JSON của
 * `GET /api/issues/:id/sub-issues` (route `read`, translator): 200 `IssueSubIssuesView` | 404 `{ error: "issue_not_found" }` (issue không
 * có hoặc ngoài phạm vi, cùng thân `GET /api/issues/:id`) | 403 với member không có translator. Quan hệ đọc ở lần quét board (Sub-issues
 * gốc), ghi khi khác, không báo, không job; gỡ board xoá quan hệ của issue bị xoá.
 *
 * Quy ước (spec 054a mục Acceptance criteria): sau `reset` có admin mặc định `fake-user` (phiên sẵn trong context mặc định, dùng
 * `page.request`). P1 = `org:fake/1` ("Fake Project", `seq` 1, nguồn `config`) với quy tắc đóng Status/["Done"] qua `setProjects`;
 * P2 = `org:fake/2` "Bảng thứ hai", admin thêm trong app (`POST /api/projects`, cùng quy tắc, `seq` 2). Board nạp bằng `seedBoard` với
 * Status Todo/Doing/Done. "Đã quét" = `harness.runPoll()` (lấy mốc cả hai board). mem1 = member có translator, chỉ `org:fake/1`.
 *
 * Harness (054a, implementer thêm theo D-3; spec này chỉ khai báo dữ liệu): mỗi issue nạp bằng `seedBoard` có thể mang
 * `subIssues: string[]` = node id con **theo thứ tự GitHub** (tương ứng `GitHubFixture.subIssues[nodeId của issue]`); node id không có trên
 * board nào / trong `extraIssues` nào = node không đọc được (`null`). `FakeGitHub` tra cha/con **qua mọi board đã nạp** (A trên P1 có con
 * Q trên P2; S trên P2 có con R trên P1). Nạp lại board thay danh sách con (AC-4). Issue `onBoard: false` giữ `state` (mặc định OPEN).
 */

const NOW = "2026-12-01T03:00:00Z";
/** AC-4: thay đổi trên GitHub sau mốc, vòng poll kế tiếp chạy sau đó. */
const CHANGED_AT = "2026-12-01T03:30:00Z";
const LATER = "2026-12-01T04:00:00Z";

const P1 = { owner: "fake", number: 1 };
const P2 = { owner: "fake", number: 2 };
const TITLE_1 = "Fake Project";
const TITLE_2 = "Bảng thứ hai";
const URL_P2 = "https://ghes.example/orgs/fake/projects/2";
const STATUS_OPTIONS = ["Todo", "Doing", "Done"];
const RULE_DONE = { statusField: "Status", closedStatuses: ["Done"] };

const MEMBER = "dong-nghiep";
const NO_TRANSLATOR = "dong-nghiep-jira";
const PASSWORD = "mat-khau-dong-nghiep-1";
const ONLY_P1 = [{ tool: "translator", projects: ["org:fake/1"] }];
const WORKLOG_ONLY = [{ tool: "worklog-assistant" }];

const ADD_PATH = "/api/projects";
const relPath = (id: string) => `/api/issues/${encodeURIComponent(id)}/sub-issues`;
const loadPath = (id: string) => `/api/issues/${encodeURIComponent(id)}/load`;
const translateNowPath = (id: string) => `/api/issues/${encodeURIComponent(id)}/translate-now`;

// ---- Dữ liệu GitHub giả ----

/** Node id. N không tồn tại ở đâu cả → con không đọc được. */
const A = "I_SUB_A";
const B = "I_SUB_B";
const C = "I_SUB_C";
const D = "I_SUB_D";
const R = "I_SUB_R";
const Z = "I_SUB_Z";
const X = "I_SUB_X";
const Y = "I_SUB_Y";
const Q = "I_SUB_Q";
const S = "I_SUB_S";
const N = "I_SUB_N_MISSING";

const TITLE_A = "ログイン機能の改修(親課題)";
const TITLE_B = "ログインフォームの入力チェックを追加する";
const TITLE_B_NEW = "ログインフォームの入力チェックとエラー表示を追加する";
const TITLE_C = "パスワード再設定メールの文言を修正";
const TITLE_D = "エラーメッセージの表示位置がずれる";
const TITLE_R = "通知設定画面の保存ボタンが反応しない";
const TITLE_Z = "ログイン試行回数の上限を設定する";
const TITLE_X = "ログイン履歴をCSVで出力したい";
const TITLE_Y = "共通認証ライブラリを最新版に更新";
const TITLE_Q = "モバイル版ログイン画面のレイアウト調整";
const TITLE_S = "通知まわりの整理(親課題)";
/** AC-5: bản dịch cố định của title B. */
const TITLE_B_VI = "Thêm kiểm tra đầu vào cho form đăng nhập";

/** `SeedIssue` + trường quan hệ của harness 054a (implementer thêm vào `SeedIssue`/`boardIssueSchema`). */
type RelSeedIssue = SeedIssue & { subIssues?: string[] };

const urlOf = (repo: string, number: number) => `https://ghes.example/${repo}/issues/${number}`;
function issue(nodeId: string, number: number, title: string, over: Partial<RelSeedIssue> = {}): RelSeedIssue {
  const repo = over.repo ?? "fake/repo";
  return {
    nodeId,
    repo,
    number,
    url: urlOf(repo, number),
    title,
    body: `${title}の詳細です。`,
    assignees: [],
    updatedAt: "2026-11-30T00:00:00Z",
    comments: [],
    status: "Todo",
    ...over,
  };
}

/** Board P1 lúc đầu: A (cha của C, B, X, Y, Q, N), B (con D), C (đóng), D, R; X, Y ngoài board. */
function p1Issues(): RelSeedIssue[] {
  return [
    issue(A, 1, TITLE_A, { subIssues: [C, B, X, Y, Q, N] }),
    issue(B, 2, TITLE_B, { status: "Doing", assignees: ["alice"], subIssues: [D] }),
    issue(C, 3, TITLE_C, { state: "CLOSED" }),
    issue(D, 4, TITLE_D),
    issue(R, 5, TITLE_R),
    issue(X, 10, TITLE_X, { onBoard: false }),
    issue(Y, 11, TITLE_Y, { repo: "fake/other", onBoard: false }),
  ];
}
/** Board P2: Q, S (cha của R). */
function p2Issues(): RelSeedIssue[] {
  return [issue(Q, 20, TITLE_Q), issue(S, 21, TITLE_S, { subIssues: [R] })];
}

async function seedP1(harness: Harness, issues: RelSeedIssue[]) {
  await harness.seedBoard({ project: P1, title: TITLE_1, issues, statusOptions: STATUS_OPTIONS });
}
async function seedP2(harness: Harness, issues: RelSeedIssue[]) {
  await harness.seedBoard({ project: P2, title: TITLE_2, issues, statusOptions: STATUS_OPTIONS });
}

// ---- HTTP ----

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

/** Một dòng con/cha của read model (D-6). Chỉ phần e2e đọc. */
interface RelatedView {
  kind: "in_app" | "off_board" | "hidden";
  id?: string;
  repo?: string;
  number?: number;
  closed?: boolean;
  status?: string | null;
  titleSource?: string;
  [k: string]: unknown;
}
interface SubIssuesView {
  issueId: string;
  parent: RelatedView | null;
  subIssues: { total: number; items: RelatedView[]; hidden: number; inaccessible: number } | null;
}

/** GET quan hệ của `id`, mong 200; trả thân đã parse và văn bản thô (để kiểm không lộ). */
async function getRel(api: APIRequestContext, id: string, who: string): Promise<{ view: SubIssuesView; text: string }> {
  const body = await send(api, "GET", relPath(id));
  expectStatus(body, 200, `GET ${relPath(id)} (${who})`);
  return { view: body.json as SubIssuesView, text: body.text };
}
async function expectRelNotFound(api: APIRequestContext, id: string, who: string) {
  const body = await send(api, "GET", relPath(id));
  expectStatus(body, 404, `GET ${relPath(id)} (${who})`);
  expect(body.json, `GET ${relPath(id)} (${who})`).toEqual({ error: "issue_not_found" });
}
const itemIds = (view: SubIssuesView) => (view.subIssues?.items ?? []).map((i) => (i.kind === "in_app" ? i.id : `off_board#${i.number}`));
const itemKinds = (view: SubIssuesView) => (view.subIssues?.items ?? []).map((i) => i.kind);
const itemOf = (view: SubIssuesView, index: number): RelatedView => {
  const item = view.subIssues?.items[index];
  if (!item) throw new Error(`không có dòng con thứ ${index}: ${JSON.stringify(view)}`);
  return item;
};

/** Job của issue trong Hàng đợi (admin), mọi trạng thái. */
async function queueJobsOf(admin: APIRequestContext, issueId: string): Promise<number> {
  const body = await send(admin, "GET", "/api/queue");
  expectStatus(body, 200, "GET /api/queue (admin)");
  const q = body.json as { running: Array<{ issueId: string }>; waiting: Array<{ issueId: string }>; failed: Array<{ issueId: string }> };
  return [...q.running, ...q.waiting, ...q.failed].filter((j) => j.issueId === issueId).length;
}
async function toastsOf(harness: Harness, issueId: string) {
  return (await harness.toasts()).filter((t) => t.openUrl.endsWith(`/issues/${issueId}`));
}

// ---- Member ----

async function createMember(harness: Harness, username: string, tools: Array<{ tool: string; projects?: string[] }>) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  await harness.setAccess(username, tools);
}
/** Context request riêng mang phiên của `username` (không đụng phiên admin của `page`). */
async function requestAs(
  playwright: { request: { newContext(o: { baseURL: string; extraHTTPHeaders: Record<string, string> }): Promise<APIRequestContext> } },
  harness: Harness,
  baseURL: string,
  username: string,
): Promise<APIRequestContext> {
  const s = await harness.createSession(username);
  return playwright.request.newContext({ baseURL, extraHTTPHeaders: { cookie: `${s.cookieName}=${s.token}`, origin: baseURL } });
}

// ---- Given chung ----

/** P1 (cấu hình, quy tắc Done) + P2 (admin thêm, `seq` 2), nạp board, lấy mốc. */
async function given(harness: Harness, page: Page) {
  await harness.setClock(NOW);
  await harness.setProjects([{ ...P1, ...RULE_DONE }]);
  await seedP1(harness, p1Issues());
  await seedP2(harness, p2Issues());
  const add = await send(page.request, "POST", ADD_PATH, { url: URL_P2, ...RULE_DONE });
  expect(add.status, `POST ${ADD_PATH} P2 (admin): ${add.text}`).toBeGreaterThanOrEqual(200);
  expect(add.status, `POST ${ADD_PATH} P2 (admin): ${add.text}`).toBeLessThan(300);
  expect((add.json as { seq: number }).seq, "seq của P2").toBe(2);
  const report = await harness.runPoll();
  expect(report.status, `lấy mốc: ${JSON.stringify(report)}`).toBe("BASELINE");
}

/** Hình đầy đủ của A sau lấy mốc (admin), như AC-1. */
function expectAdminViewOfA(view: SubIssuesView) {
  expect(view.issueId).toBe(A);
  expect(view.parent).toBeNull();
  expect(view.subIssues).not.toBeNull();
  expect(view.subIssues).toMatchObject({ total: 6, inaccessible: 1, hidden: 0 });
  expect(itemIds(view)).toEqual([C, B, "off_board#10", "off_board#11", Q]);
  expect(itemKinds(view)).toEqual(["in_app", "in_app", "off_board", "off_board", "in_app"]);
}

// ---------------------------------------------------------------------------

test("AC-1 Admin đọc danh sách con của issue cha: đúng thứ tự GitHub, đủ trường, issue chỉ có mốc dùng title Nhật", async ({ page, harness }) => {
  await given(harness, page);

  const { view } = await getRel(page.request, A, "admin");
  expectAdminViewOfA(view);

  expect(itemOf(view, 0)).toMatchObject({ kind: "in_app", id: C, number: 3, closed: true });
  expect(itemOf(view, 1)).toEqual({
    kind: "in_app",
    id: B,
    repo: "fake/repo",
    number: 2,
    url: urlOf("fake/repo", 2),
    titleSource: TITLE_B,
    titleTranslation: null,
    closed: false,
    status: "Doing",
    assignees: ["alice"],
    contentsLoaded: false,
    subIssueCount: 1,
  });
  // Thẻ ngoài board: không có status, assignees (054b chỉ thẻ title + link).
  expect(itemOf(view, 2)).toEqual({
    kind: "off_board",
    repo: "fake/repo",
    number: 10,
    url: urlOf("fake/repo", 10),
    title: TITLE_X,
    closed: false,
  });
  expect(itemOf(view, 3)).toMatchObject({ kind: "off_board", repo: "fake/other", number: 11, title: TITLE_Y, closed: false });
  // Admin phạm vi all: Q nằm trên P2 vẫn là dòng đủ.
  expect(itemOf(view, 4)).toMatchObject({ kind: "in_app", id: Q, repo: "fake/repo", number: 20, titleSource: TITLE_Q, closed: false });

  // Quan hệ không sinh báo nào.
  await harness.runTranslation();
  expect(await harness.toasts()).toEqual([]);
});

test("AC-2 Cây nhiều tầng: issue con biết cha và con của nó", async ({ page, harness }) => {
  await given(harness, page);

  const b = (await getRel(page.request, B, "admin")).view;
  expect(b.issueId).toBe(B);
  expect(b.parent).toMatchObject({ kind: "in_app", id: A, repo: "fake/repo", number: 1, titleSource: TITLE_A });
  expect(b.subIssues).toMatchObject({ total: 1, hidden: 0, inaccessible: 0 });
  expect(itemIds(b)).toEqual([D]);
  expect(itemKinds(b)).toEqual(["in_app"]);

  const d = (await getRel(page.request, D, "admin")).view;
  expect(d.parent).toMatchObject({ kind: "in_app", id: B, number: 2 });
  expect(d.subIssues).toEqual({ total: 0, items: [], hidden: 0, inaccessible: 0 });

  // X chỉ có trên GitHub (không có trong app) và một id không tồn tại: như không có.
  await expectRelNotFound(page.request, X, "admin");
  await expectRelNotFound(page.request, "I_KHONG_TON_TAI", "admin");
});

test("AC-3 Member: con và cha ngoài phạm vi chỉ được đếm, không lộ; issue ngoài phạm vi là không tồn tại", async ({ page, harness, playwright, baseURL }) => {
  await given(harness, page);
  await createMember(harness, MEMBER, ONLY_P1);
  await createMember(harness, NO_TRANSLATOR, WORKLOG_ONLY);
  const mem1 = await requestAs(playwright, harness, baseURL!, MEMBER);
  const other = await requestAs(playwright, harness, baseURL!, NO_TRANSLATOR);
  try {
    const a = await getRel(mem1, A, "mem1");
    expect(a.view.issueId).toBe(A);
    // X cùng repo với A → thẻ off_board (GATE 1 Câu 1 = C); Q (P2, ngoài phạm vi) và Y (khác repo) chỉ đếm.
    expect(itemIds(a.view)).toEqual([C, B, "off_board#10"]);
    expect(itemKinds(a.view)).toEqual(["in_app", "in_app", "off_board"]);
    expect(a.view.subIssues).toMatchObject({ total: 6, hidden: 2, inaccessible: 1 });
    for (const leak of [Q, Y, TITLE_Q, TITLE_Y, urlOf("fake/repo", 20), urlOf("fake/other", 11), "fake/other"]) {
      expect(a.text, `quan hệ của A (mem1) lộ "${leak}"`).not.toContain(leak);
    }
    expect(a.text, "quan hệ của A (mem1) lộ số #20").not.toMatch(/"number"\s*:\s*20\b/);
    expect(a.text, "quan hệ của A (mem1) lộ số #11").not.toMatch(/"number"\s*:\s*11\b/);

    const r = await getRel(mem1, R, "mem1");
    expect(r.view.parent).toEqual({ kind: "hidden" });
    for (const leak of [S, TITLE_S, urlOf("fake/repo", 21)]) {
      expect(r.text, `quan hệ của R (mem1) lộ "${leak}"`).not.toContain(leak);
    }
    expect(r.text, "quan hệ của R (mem1) lộ số #21").not.toMatch(/"number"\s*:\s*21\b/);

    const rAdmin = (await getRel(page.request, R, "admin")).view;
    expect(rAdmin.parent).toMatchObject({ kind: "in_app", id: S, number: 21 });

    await expectRelNotFound(mem1, Q, "mem1");

    const denied = await send(other, "GET", relPath(A));
    expectStatus(denied, 403, `GET ${relPath(A)} (member không có translator)`);
  } finally {
    await mem1.dispose();
    await other.dispose();
  }
});

test("AC-4 Quan hệ đổi trên GitHub được cập nhật ở lần quét kế tiếp, không trước; không báo, không job", async ({ page, harness }) => {
  await given(harness, page);
  const before = await getRel(page.request, A, "admin");
  expectAdminViewOfA(before.view);
  await harness.runTranslation();
  const toastsOfABefore = (await toastsOf(harness, A)).length;
  expect(await queueJobsOf(page.request, A), "job của A trước khi đổi").toBe(0);

  // Trên GitHub: con của A thành [B, C, Z]; C mở lại; title B đổi; Z là issue mới trên P1 (Todo). updatedAt của A không đổi.
  await seedP1(harness, [
    issue(A, 1, TITLE_A, { subIssues: [B, C, Z] }),
    issue(B, 2, TITLE_B_NEW, { status: "Doing", assignees: ["alice"], subIssues: [D], updatedAt: CHANGED_AT }),
    issue(C, 3, TITLE_C, { state: "OPEN", updatedAt: CHANGED_AT }),
    issue(D, 4, TITLE_D),
    issue(R, 5, TITLE_R),
    issue(Z, 6, TITLE_Z, { status: "Todo", updatedAt: CHANGED_AT }),
    issue(X, 10, TITLE_X, { onBoard: false }),
    issue(Y, 11, TITLE_Y, { repo: "fake/other", onBoard: false }),
  ]);

  // Chưa quét: không đổi.
  const unchanged = await getRel(page.request, A, "admin (chưa quét)");
  expect(unchanged.view).toEqual(before.view);

  await harness.setClock(LATER);
  const report = await harness.runPoll();
  expect(report.status, `poll sau khi đổi: ${JSON.stringify(report)}`).toBe("OK");

  const after = (await getRel(page.request, A, "admin (đã quét)")).view;
  expect(after.parent).toBeNull();
  expect(itemIds(after)).toEqual([B, C, Z]);
  expect(itemKinds(after)).toEqual(["in_app", "in_app", "in_app"]);
  expect(after.subIssues).toMatchObject({ total: 3, inaccessible: 0, hidden: 0 });
  expect(itemOf(after, 0)).toMatchObject({ id: B, titleSource: TITLE_B_NEW });
  expect(itemOf(after, 1)).toMatchObject({ id: C, closed: false });
  expect(itemOf(after, 2)).toMatchObject({ id: Z, number: 6, status: "Todo", closed: false });

  await expectRelNotFound(page.request, X, "admin");
  const q = (await getRel(page.request, Q, "admin")).view;
  expect(q.parent).toBeNull();

  expect(await queueJobsOf(page.request, A), "job của A sau khi quan hệ đổi").toBe(0);
  await harness.runTranslation();
  expect((await toastsOf(harness, A)).length, "toast của A sau khi quan hệ đổi").toBe(toastsOfABefore);
});

test("AC-5 Title Việt khi con đã được dịch", async ({ page, harness }) => {
  await given(harness, page);
  await harness.setTranslationOutputs({ [TITLE_B]: TITLE_B_VI });

  const load = await send(page.request, "POST", loadPath(B), {});
  expectStatus(load, 200, `POST ${loadPath(B)} (admin)`);
  const queued = await send(page.request, "POST", translateNowPath(B), {});
  expectStatus(queued, 200, `POST ${translateNowPath(B)} (admin)`);
  await harness.runTranslation();

  const { view } = await getRel(page.request, A, "admin");
  expect(itemIds(view)).toEqual([C, B, "off_board#10", "off_board#11", Q]);
  expect(itemOf(view, 1)).toMatchObject({
    kind: "in_app",
    id: B,
    contentsLoaded: true,
    titleSource: TITLE_B,
    titleTranslation: { text: TITLE_B_VI, stale: false },
  });
});

test("AC-6 Gỡ board xoá quan hệ của issue bị xoá; con trỏ tới issue đã xoá thành thẻ ngoài board", async ({ page, harness }) => {
  await given(harness, page);
  const before = (await getRel(page.request, A, "admin")).view;
  expectAdminViewOfA(before);

  // Luồng gỡ của 120a: Q và S chỉ thuộc P2 nên bị xoá.
  const removed = await send(page.request, "DELETE", "/api/projects/2");
  expectStatus(removed, 200, "DELETE /api/projects/2 (admin)");
  expect(removed.json).toEqual({ seq: 2, purgedIssues: 2, keptIssues: 0 });

  const a = (await getRel(page.request, A, "admin (sau gỡ)")).view;
  expect(a.parent).toBeNull();
  expect(a.subIssues).toMatchObject({ total: 6, inaccessible: 1, hidden: 0 });
  expect(itemKinds(a)).toEqual(["in_app", "in_app", "off_board", "off_board", "off_board"]);
  expect(itemOf(a, 4)).toEqual({
    kind: "off_board",
    repo: "fake/repo",
    number: 20,
    url: urlOf("fake/repo", 20),
    title: TITLE_Q,
    closed: false,
  });
  // Các dòng khác như AC-1.
  expect(a.subIssues?.items.slice(0, 4)).toEqual(before.subIssues?.items.slice(0, 4));

  const r = (await getRel(page.request, R, "admin (sau gỡ)")).view;
  expect(r.parent).toEqual({
    kind: "off_board",
    repo: "fake/repo",
    number: 21,
    url: urlOf("fake/repo", 21),
    title: TITLE_S,
    closed: false,
  });

  await expectRelNotFound(page.request, Q, "admin (sau gỡ)");

  // Vòng poll sau khi gỡ chạy bình thường (không lỗi khoá ngoại).
  const report = await harness.runPoll();
  expect(report.status, `poll sau gỡ: ${JSON.stringify(report)}`).toBe("OK");
});
