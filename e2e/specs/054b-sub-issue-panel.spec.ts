// @story: 054b
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { Browser, BrowserContext, Locator, Page, Route } from "@playwright/test";

/**
 * Panel cha ↔ con sub-issue (054b): dòng "Issue cha" ở đầu ruột `IssueReader` và khối "Sub-issue ({total})" (UI-1…UI-8), ở cả panel
 * và trang đầy đủ. Bấm link cha / dòng con trong panel là `push` lịch sử (Back về issue trước), Esc / nút Đóng đóng hẳn về danh sách
 * (GATE 1 Câu 1 = a). Dữ liệu là JSON `GET /api/issues/:id/sub-issues` của 054a; spec này không gọi API, chỉ dựng GitHub giả bằng
 * harness (`SeedIssue.subIssues` của 054a: node id con theo thứ tự GitHub; id không có ở đâu = con không đọc được).
 *
 * Quy ước (spec 054b mục Acceptance criteria): sau `reset` có admin mặc định `fake-user` (phiên sẵn). P1 = `org:fake/1`, P2 = `org:fake/2`,
 * cùng quy tắc đóng Status/["Done"] qua `setProjects`; board nạp bằng `seedBoard` (Status Todo/Doing/Done). Lấy mốc lúc NOW với các
 * issue "chỉ có mốc" (C, D, con của G; ngoài board X, Y; P2: Q, S), rồi lúc NOW_1 các issue "đã tải nội dung" (A, B, E, R, F, G) được
 * phát hiện như issue mới và dịch (title theo `setTranslationOutputs`), nên chúng có trên Inbox và chưa đọc với admin (như 112).
 * mem1 = member có translator, chỉ `org:fake/1`, tạo lúc NOW.
 */

const NOW = "2026-12-01T03:00:00Z";
/** Phát hiện + dịch sau mốc (chưa đọc với tài khoản tạo lúc NOW, như 112 AC-14). */
const NOW_1 = "2026-12-01T03:01:00Z";
/** AC-9: lần quét kế tiếp. */
const LATER = "2026-12-01T04:00:00Z";
const T10 = { timeout: 10_000 };

/** Cửa sổ 1280×800 (panel cạnh nhau) trừ khi ghi khác. */
const SIDE = { width: 1280, height: 800 };
const NARROW = { width: 390, height: 844 };
test.use({ timezoneId: "Asia/Ho_Chi_Minh", viewport: SIDE });

const P1 = { owner: "fake", number: 1 };
const P2 = { owner: "fake", number: 2 };
const RULE_DONE = { statusField: "Status", closedStatuses: ["Done"] };
const STATUS_OPTIONS = ["Todo", "Doing", "Done"];

const MEMBER = "dong-nghiep";
const MEMBER_PASSWORD = "mat-khau-dong-nghiep-1";
const ONLY_P1 = [{ tool: "translator", projects: ["org:fake/1"] }];

// ---- Node id ----
const A = "I_SUB_A";
const B = "I_SUB_B";
const C = "I_SUB_C";
const D = "I_SUB_D";
const E = "I_SUB_E";
const R = "I_SUB_R";
const F = "I_SUB_F";
const G = "I_SUB_G";
const Z = "I_SUB_Z";
const X = "I_SUB_X";
const Y = "I_SUB_Y";
const Q = "I_SUB_Q";
const S = "I_SUB_S";
/** Không có trên board nào, không ngoài board nào → con không đọc được. */
const N = "I_SUB_N_MISSING";
/** AC-14: 12 con của G (#31…#42), chỉ có mốc. */
const G_KIDS = Array.from({ length: 12 }, (_, i) => ({ id: `I_SUB_G${String(i + 1).padStart(2, "0")}`, number: 31 + i }));

// ---- Title (tiếng Nhật thật) và bản dịch ----
const TITLE_A = "ログイン機能の改修(親課題)";
const TITLE_B = "ログインフォームの入力チェックを追加する";
const TITLE_C = "パスワード再設定メールの文言を修正";
const TITLE_D = "エラーメッセージの表示位置がずれる";
const TITLE_E = "ログイン履歴の画面に日付フィルタを付ける";
const TITLE_R = "通知設定画面の保存ボタンが反応しない";
const TITLE_F = "トップページの読み込みが遅い";
const TITLE_G = "管理画面のリニューアル(親課題)";
const TITLE_Z = "ログイン試行回数の上限を設定する";
const TITLE_X = "ログイン履歴をCSVで出力したい";
const TITLE_Y = "共通認証ライブラリを最新版に更新";
const TITLE_Q = "モバイル版ログイン画面のレイアウト調整";
const TITLE_S = "通知まわりの整理(親課題)";
const gKidTitle = (n: number) => `管理画面の改修タスク その${n - 30}`;

const TITLE_A_VI = "Sửa lại chức năng đăng nhập (issue cha)";
const TITLE_B_VI = "Thêm kiểm tra đầu vào cho form đăng nhập";
const TITLE_E_VI = "Thêm bộ lọc ngày cho màn lịch sử đăng nhập";
const TITLE_R_VI = "Nút Lưu ở màn cài đặt thông báo không phản hồi";
const TITLE_F_VI = "Trang chủ tải chậm";
const TITLE_G_VI = "Làm mới màn quản trị (issue cha)";

const urlOf = (repo: string, number: number) => `https://ghes.example/${repo}/issues/${number}`;
function issue(nodeId: string, number: number, title: string, over: Partial<SeedIssue> = {}): SeedIssue {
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

/** Issue của P1 chỉ có mốc (có ở lần lấy mốc) + hai issue ngoài board. */
function p1MarkOnly(): SeedIssue[] {
  return [
    issue(C, 3, TITLE_C, { state: "CLOSED" }),
    issue(D, 4, TITLE_D),
    ...G_KIDS.map((k) => issue(k.id, k.number, gKidTitle(k.number))),
    issue(X, 10, TITLE_X, { onBoard: false, subIssues: [E] }),
    issue(Y, 11, TITLE_Y, { repo: "fake/other", onBoard: false }),
  ];
}
/** Issue của P1 đã tải nội dung (phát hiện sau mốc). */
function p1Loaded(aKids: string[] = [C, B, X, Y, Q, N]): SeedIssue[] {
  return [
    issue(A, 1, TITLE_A, { subIssues: aKids, updatedAt: NOW_1 }),
    issue(B, 2, TITLE_B, { status: "Doing", assignees: ["alice"], subIssues: [D], updatedAt: NOW_1 }),
    issue(E, 5, TITLE_E, { updatedAt: NOW_1 }),
    issue(R, 6, TITLE_R, { updatedAt: NOW_1 }),
    issue(F, 7, TITLE_F, { updatedAt: NOW_1 }),
    issue(G, 30, TITLE_G, { subIssues: G_KIDS.map((k) => k.id), updatedAt: NOW_1 }),
  ];
}
function p2Issues(): SeedIssue[] {
  return [issue(Q, 20, TITLE_Q), issue(S, 21, TITLE_S, { subIssues: [R] })];
}

async function seedP1(harness: Harness, issues: SeedIssue[]) {
  await harness.seedBoard({ project: P1, title: "Fake Project", issues, statusOptions: STATUS_OPTIONS });
}
async function seedP2(harness: Harness, issues: SeedIssue[]) {
  await harness.seedBoard({ project: P2, title: "Bảng thứ hai", issues, statusOptions: STATUS_OPTIONS });
}

/** Dữ liệu như quy ước: lấy mốc lúc NOW, phát hiện + dịch A, B, E, R, F, G lúc NOW_1. `withMember`: tạo mem1 lúc NOW. */
async function given(harness: Harness, opts: { withMember?: boolean } = {}) {
  await harness.setClock(NOW);
  if (opts.withMember) {
    await harness.createAccount({ username: MEMBER, password: MEMBER_PASSWORD, role: "member" });
    await harness.setAccess(MEMBER, ONLY_P1);
  }
  await harness.setProjects([
    { ...P1, ...RULE_DONE },
    { ...P2, ...RULE_DONE },
  ]);
  await seedP1(harness, p1MarkOnly());
  await seedP2(harness, p2Issues());
  const baseline = await harness.runPoll();
  expect(baseline.status, `lấy mốc: ${JSON.stringify(baseline)}`).toBe("BASELINE");

  await harness.setClock(NOW_1);
  await harness.setTranslationOutputs({
    [TITLE_A]: TITLE_A_VI,
    [TITLE_B]: TITLE_B_VI,
    [TITLE_E]: TITLE_E_VI,
    [TITLE_R]: TITLE_R_VI,
    [TITLE_F]: TITLE_F_VI,
    [TITLE_G]: TITLE_G_VI,
  });
  await seedP1(harness, [...p1Loaded(), ...p1MarkOnly()]);
  const found = await harness.runPoll();
  expect(found.status, `phát hiện: ${JSON.stringify(found)}`).toBe("OK");
  await harness.runTranslation();
}

async function open(page: Page, path = "/") {
  await page.clock.setFixedTime(NOW_1);
  await page.goto(path);
}

/** Browser context riêng đã đăng nhập bằng phiên của `username` (như 112). */
async function contextAs(harness: Harness, browser: Browser, baseURL: string, username: string): Promise<BrowserContext> {
  const session = await harness.createSession(username);
  const ctx = await browser.newContext({ baseURL, timezoneId: "Asia/Ho_Chi_Minh", viewport: SIDE });
  await ctx.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
  return ctx;
}

// ---- Locator ----
const panel = (page: Page): Locator => page.getByTestId("issue-panel");
const inboxRow = (page: Page, id: string): Locator => page.locator(`[data-testid="issue-row"][data-issue-id="${id}"]`);
const inboxLink = (page: Page, id: string): Locator => inboxRow(page, id).locator("a").first();
const unreadMark = (page: Page, id: string) => inboxRow(page, id).getByTestId("issue-row-unread");

const subRows = (scope: Locator): Locator => scope.getByTestId("sub-issue-row");
/** Dòng con `in_app` theo node id (`data-sub-issue-id`, không phải `data-issue-id`: D-7). */
const subRow = (scope: Locator, id: string): Locator => scope.locator(`[data-testid="sub-issue-row"][data-sub-issue-id="${id}"]`);
const subLink = (scope: Locator, id: string): Locator => subRow(scope, id).getByTestId("sub-issue-link");
/** Thẻ ngoài board theo nhãn số (`owner/repo#n`). */
const offBoardRow = (scope: Locator, ref: string): Locator =>
  scope
    .locator('[data-testid="sub-issue-row"][data-kind="off_board"]')
    .filter({ has: scope.page().getByTestId("sub-issue-ref").filter({ hasText: new RegExp(`^\\s*${ref.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`) }) });

/** Danh tính các dòng con theo thứ tự DOM: `in_app` → node id, `off_board` → `off:<nhãn số>`. */
const rowKeys = (scope: Locator) =>
  subRows(scope).evaluateAll((rows) =>
    rows.map((r) =>
      r.getAttribute("data-kind") === "off_board"
        ? `off:${r.querySelector('[data-testid="sub-issue-ref"]')?.textContent?.trim() ?? "?"}`
        : (r.getAttribute("data-sub-issue-id") ?? "?"),
    ),
  );
const rowKinds = (scope: Locator) => subRows(scope).evaluateAll((rows) => rows.map((r) => r.getAttribute("data-kind")));

/** Mở panel bằng cách bấm dòng Inbox rồi chờ panel hiện. */
async function openPanelFromInbox(page: Page, id: string) {
  await inboxLink(page, id).click();
  await expect(panel(page)).toBeVisible(T10);
}
const urlIs = (page: Page, id: string) => expect(page).toHaveURL(new RegExp(`/issues/${id}$`), T10);
const focusInPanel = (page: Page) => page.evaluate(() => document.activeElement?.closest('[data-testid="issue-panel"]') != null);
/** Focus nằm trong `main` của danh sách: không trên `body`, không trong panel (như 112). */
const focusInListMain = (page: Page) =>
  page.evaluate(() => {
    const a = document.activeElement;
    return a !== null && a !== document.body && a.closest('[data-testid="issue-panel"]') === null && a.closest("main") !== null;
  });

/** Chờ một cửa sổ quan sát trong trang (không dùng waitForTimeout; như 112). */
async function observe(page: Page, ms = 500) {
  await page.evaluate((n) => new Promise<void>((resolve) => setTimeout(resolve, n)), ms);
}
/** Chờ response 200 của route quan hệ cho `id` (chỉ quan sát, không gọi). */
const relationsLoaded = (page: Page, id: string) =>
  page.waitForResponse((r) => r.url().endsWith(`/api/issues/${id}/sub-issues`) && r.status() === 200, T10);

/** Không cuộn ngang: `scrollWidth ≤ clientWidth` của vùng cuộn thân panel (`issue-page` trong panel). */
const noHorizontalScroll = (el: Locator) => el.evaluate((node) => node.scrollWidth <= node.clientWidth);

// ---------------------------------------------------------------------------

test("AC-1 Panel của issue cha hiện danh sách sub-issue đúng thứ tự, đủ thông tin; thẻ ngoài board chỉ có link GitHub", async ({ page, harness }) => {
  await given(harness);
  await open(page, "/");
  await expect(inboxRow(page, A)).toBeVisible(T10);
  await openPanelFromInbox(page, A);
  await expect(panel(page).getByTestId("issue-title-vi")).toHaveText(TITLE_A_VI, T10);

  const block = panel(page).getByTestId("issue-sub-issues");
  await expect(block).toBeVisible(T10);
  await expect(block.getByTestId("issue-sub-issues-total")).toHaveText("6");
  await expect(block.getByTestId("issue-sub-issues-total")).toHaveAttribute("data-total", "6");
  await expect(block.getByRole("heading", { name: "Sub-issue (6)" })).toBeVisible();

  await expect(subRows(block)).toHaveCount(5);
  expect(await rowKeys(block)).toEqual([C, B, "off:fake/repo#10", "off:fake/other#11", Q]);
  expect(await rowKinds(block)).toEqual(["in_app", "in_app", "off_board", "off_board", "in_app"]);

  // C: đã đóng, chỉ có mốc.
  const rowC = subRow(block, C);
  await expect(rowC).toHaveAttribute("data-closed", "true");
  await expect(rowC).toHaveAttribute("data-loaded", "false");
  await expect(rowC.getByTestId("sub-issue-not-loaded")).toHaveText("Chưa tải nội dung");
  await expect(rowC.getByTestId("sub-issue-closed")).toHaveText("Đã đóng");

  // B: số, title Việt, Status, assignee, đang mở.
  const rowB = subRow(block, B);
  await expect(rowB.getByTestId("sub-issue-ref")).toHaveText("#2");
  await expect(rowB.getByTestId("sub-issue-title")).toHaveText(TITLE_B_VI);
  await expect(rowB.getByTestId("sub-issue-status")).toHaveText("Doing");
  await expect(rowB.getByTestId("sub-issue-assignees")).toContainText("alice");
  await expect(rowB).toHaveAttribute("data-closed", "false");
  await expect(rowB.getByTestId("sub-issue-closed")).toHaveCount(0);
  await expect(subLink(block, B)).toHaveAttribute("href", `/issues/${B}`);

  // Y khác repo của A: số kèm repo. X: số #10, title Nhật.
  const rowY = offBoardRow(block, "fake/other#11");
  await expect(rowY).toHaveCount(1);
  await expect(rowY.getByTestId("sub-issue-title")).toHaveText(TITLE_Y);
  const rowX = subRows(block).nth(2);
  await expect(rowX.getByTestId("sub-issue-ref")).toContainText("#10");
  await expect(rowX.getByTestId("sub-issue-title")).toHaveText(TITLE_X);
  await expect(rowX.getByTestId("sub-issue-off-board")).toHaveText("Ngoài board");

  // X: không link trong app, chỉ link GitHub mở tab mới; không nút nào.
  await expect(rowX.getByTestId("sub-issue-link")).toHaveCount(0);
  const ghX = rowX.getByTestId("sub-issue-github-link");
  await expect(ghX).toHaveAttribute("href", urlOf("fake/repo", 10));
  await expect(ghX).toHaveAttribute("target", "_blank");
  await expect(ghX).toHaveAttribute("rel", /noopener/);
  await expect(rowX.getByRole("button")).toHaveCount(0);
  await expect(rowX.getByText("Tải nội dung", { exact: true })).toHaveCount(0);
  await expect(rowX.getByText("Dịch ngay", { exact: true })).toHaveCount(0);

  // Dòng đếm: N không đọc được; admin không có con ngoài phạm vi.
  const inaccessible = block.getByTestId("issue-sub-issues-inaccessible");
  await expect(inaccessible).toHaveText("1 sub-issue app không đọc được trên GitHub");
  await expect(inaccessible).toHaveAttribute("data-count", "1");
  await expect(block.getByTestId("issue-sub-issues-hidden")).toHaveCount(0);

  // A không có cha.
  await expect(panel(page).getByTestId("issue-parent")).toHaveCount(0);
  // Không phần tử nào trong panel mang `data-issue-id` (D-7).
  await expect(panel(page).locator("[data-issue-id]")).toHaveCount(0);
});

test("AC-2 Bấm sub-issue thì panel đổi sang issue đó; link cha ở đầu; Back về cha rồi về danh sách", async ({ page, harness }) => {
  await given(harness);
  await open(page, "/status");
  await open(page, "/");
  await expect(inboxRow(page, A)).toBeVisible(T10);
  await expect(unreadMark(page, B)).toBeVisible(T10);
  await openPanelFromInbox(page, A);
  await expect(panel(page).getByTestId("issue-sub-issues")).toBeVisible(T10);

  await subLink(panel(page), B).click();

  await urlIs(page, B);
  await expect(panel(page)).toHaveCount(1);
  const titleVi = panel(page).getByTestId("issue-title-vi");
  await expect(titleVi).toHaveText(TITLE_B_VI, T10);
  const parent = panel(page).getByTestId("issue-parent");
  await expect(parent).toHaveAttribute("data-kind", "in_app", T10);
  const parentLink = panel(page).getByTestId("issue-parent-link");
  await expect(parentLink).toContainText("#1");
  await expect(parentLink).toContainText(TITLE_A_VI);
  await expect(parent).toContainText("Issue cha");
  const linkBox = await parentLink.boundingBox();
  const titleBox = await titleVi.boundingBox();
  expect(linkBox && titleBox, "link cha và title phải có hộp").toBeTruthy();
  expect((linkBox?.y ?? 0) + (linkBox?.height ?? 0), "link cha nằm trên title").toBeLessThanOrEqual((titleBox?.y ?? 0) + 1);

  const blockB = panel(page).getByTestId("issue-sub-issues");
  await expect(subRows(blockB)).toHaveCount(1, T10);
  expect(await rowKeys(blockB)).toEqual([D]);

  await expect.poll(() => focusInPanel(page), T10).toBe(true);
  await expect(inboxRow(page, B)).toHaveAttribute("data-panel-current", "true", T10);
  await expect(unreadMark(page, B)).toHaveCount(0, T10);

  await page.goBack();
  await urlIs(page, A);
  await expect(panel(page).getByTestId("issue-title-vi")).toHaveText(TITLE_A_VI, T10);
  await expect(inboxRow(page, A)).toHaveAttribute("data-panel-current", "true", T10);

  await page.goBack();
  await expect(panel(page)).toHaveCount(0, T10);
  await expect(page).toHaveURL(/\/$/);

  await page.goBack();
  await expect(page).toHaveURL(/\/status$/, T10);
  await expect(panel(page)).toHaveCount(0);
});

test("AC-3 Bấm link cha trong panel; Esc/Đóng sau khi đi sâu đóng hẳn về danh sách", async ({ page, harness }) => {
  await given(harness);
  await open(page, "/status");
  await open(page, "/");
  await expect(inboxRow(page, B)).toBeVisible(T10);
  await openPanelFromInbox(page, B);

  await panel(page).getByTestId("issue-parent-link").click();
  await urlIs(page, A);
  await expect(panel(page).getByTestId("issue-title-vi")).toHaveText(TITLE_A_VI, T10);

  await subLink(panel(page), C).click();
  await urlIs(page, C);
  await expect(panel(page).getByTestId("issue-not-loaded")).toBeVisible(T10);

  await expect.poll(() => focusInPanel(page), T10).toBe(true);
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0, T10);
  await expect(page).toHaveURL(/\/$/);
  // C không có dòng trên Inbox → focus vào `main`.
  await expect.poll(() => focusInListMain(page), T10).toBe(true);

  await page.goBack();
  await expect(page).toHaveURL(/\/status$/, T10);
  await expect(panel(page)).toHaveCount(0);

  // Nút Đóng ở độ sâu 1.
  await open(page, "/");
  await expect(inboxRow(page, B)).toBeVisible(T10);
  await openPanelFromInbox(page, B);
  await subLink(panel(page), D).click();
  await urlIs(page, D);
  await expect(panel(page).getByTestId("issue-not-loaded")).toBeVisible(T10);
  await panel(page).getByTestId("issue-panel-close").click();
  await expect(panel(page)).toHaveCount(0, T10);
  await expect(page).toHaveURL(/\/$/);

  // Đổi lọc sau khi đi sâu: đóng về danh sách với lọc mới.
  await open(page, "/");
  await expect(inboxRow(page, B)).toBeVisible(T10);
  await openPanelFromInbox(page, B);
  await panel(page).getByTestId("issue-parent-link").click();
  await urlIs(page, A);
  await expect(panel(page).getByTestId("issue-title-vi")).toHaveText(TITLE_A_VI, T10);
  await page.getByTestId("inbox-state-all").click();
  await expect(page.getByTestId("inbox-state-all")).toHaveAttribute("aria-pressed", "true", T10);
  await panel(page).getByTestId("issue-panel-close").click();
  await expect(panel(page)).toHaveCount(0, T10);
  await expect(page).toHaveURL(/\/\?state=all$/);
});

test("AC-4 Issue chưa tải nội dung vẫn có link cha và danh sách con", async ({ page, harness }) => {
  await given(harness);
  await open(page, "/");
  await expect(inboxRow(page, A)).toBeVisible(T10);
  await openPanelFromInbox(page, A);

  await subLink(panel(page), C).click();
  await urlIs(page, C);
  await expect(panel(page).getByTestId("issue-not-loaded")).toBeVisible(T10);
  const parent = panel(page).getByTestId("issue-parent");
  await expect(parent).toHaveAttribute("data-kind", "in_app", T10);
  await expect(panel(page).getByTestId("issue-parent-link")).toContainText("#1");

  await panel(page).getByTestId("issue-parent-link").click();
  await urlIs(page, A);
  await expect(panel(page).getByTestId("issue-title-vi")).toHaveText(TITLE_A_VI, T10);

  await open(page, `/issues/${D}`);
  await expect(panel(page)).toHaveCount(0);
  await expect(page.getByTestId("issue-not-loaded")).toBeVisible(T10);
  await expect(page.getByTestId("issue-parent-link")).toContainText("#2", T10);
});

test("AC-5 Trang đầy đủ: bấm là đổi, Back quay lại", async ({ page, harness }) => {
  await given(harness);
  await open(page, `/issues/${A}`);
  await expect(page.getByTestId("issue-title-vi")).toHaveText(TITLE_A_VI, T10);
  await expect(panel(page)).toHaveCount(0);

  await subLink(page.getByTestId("issue-sub-issues"), B).click();
  await urlIs(page, B);
  await expect(page.getByTestId("issue-page")).toBeVisible();
  await expect(page.getByTestId("issue-title-vi")).toHaveText(TITLE_B_VI, T10);
  await expect(panel(page)).toHaveCount(0);
  await expect(page.getByTestId("issue-parent-link")).toContainText("#1", T10);

  await page.getByTestId("issue-parent-link").click();
  await urlIs(page, A);
  await expect(page.getByTestId("issue-title-vi")).toHaveText(TITLE_A_VI, T10);

  await page.goBack();
  await urlIs(page, B);
  await expect(page.getByTestId("issue-page")).toBeVisible();
  await expect(page.getByTestId("issue-title-vi")).toHaveText(TITLE_B_VI, T10);

  await page.goBack();
  await urlIs(page, A);
  await expect(page.getByTestId("issue-title-vi")).toHaveText(TITLE_A_VI, T10);
});

test("AC-6 Cha ngoài board là link GitHub, không đổi panel", async ({ page, harness }) => {
  await given(harness);
  await open(page, "/");
  await expect(inboxRow(page, E)).toBeVisible(T10);
  await openPanelFromInbox(page, E);
  await expect(panel(page).getByTestId("issue-title-vi")).toHaveText(TITLE_E_VI, T10);

  const parent = panel(page).getByTestId("issue-parent");
  await expect(parent).toHaveAttribute("data-kind", "off_board", T10);
  await expect(parent).toContainText("Issue cha");
  await expect(parent).toContainText("Ngoài board");
  await expect(panel(page).getByTestId("issue-parent-link")).toHaveCount(0);
  const gh = panel(page).getByTestId("issue-parent-github-link");
  await expect(gh).toHaveAttribute("href", urlOf("fake/repo", 10));
  await expect(gh).toHaveAttribute("target", "_blank");
  await expect(gh).toHaveAttribute("rel", /noopener/);
  await expect(gh).toContainText("#10");
  await urlIs(page, E);
});

test("AC-7 Member: phần ngoài phạm vi chỉ là dòng đếm, không lộ", async ({ browser, baseURL, harness }) => {
  await given(harness, { withMember: true });
  const ctx = await contextAs(harness, browser, baseURL!, MEMBER);
  try {
    const m = await ctx.newPage();
    await open(m, "/");
    await expect(inboxRow(m, A)).toBeVisible(T10);
    await openPanelFromInbox(m, A);

    const block = panel(m).getByTestId("issue-sub-issues");
    await expect(block).toBeVisible(T10);
    await expect(subRows(block)).toHaveCount(3);
    expect(await rowKeys(block)).toEqual([C, B, "off:fake/repo#10"]);
    const hidden = block.getByTestId("issue-sub-issues-hidden");
    await expect(hidden).toHaveText("2 sub-issue ngoài phạm vi của bạn");
    await expect(hidden).toHaveAttribute("data-count", "2");
    await expect(block.getByTestId("issue-sub-issues-inaccessible")).toHaveAttribute("data-count", "1");
    await expect(block.getByTestId("issue-sub-issues-total")).toHaveText("6");

    const text = (await panel(m).innerText()) ?? "";
    for (const leak of ["#20", "#11", "fake/other", TITLE_Q, TITLE_Y]) {
      expect(text, `panel A (mem1) lộ "${leak}"`).not.toContain(leak);
    }

    await open(m, `/issues/${R}`);
    await expect(m.getByTestId("issue-title-vi")).toHaveText(TITLE_R_VI, T10);
    const parent = m.getByTestId("issue-parent");
    await expect(parent).toHaveAttribute("data-kind", "hidden", T10);
    await expect(parent).toContainText("Issue cha");
    await expect(parent).toContainText("nằm ngoài phạm vi của bạn");
    await expect(parent.locator("a")).toHaveCount(0);
    await expect(m.getByTestId("issue-parent-link")).toHaveCount(0);
    await expect(m.getByTestId("issue-parent-github-link")).toHaveCount(0);
    const pageText = (await m.getByTestId("issue-page").innerText()) ?? "";
    for (const leak of ["#21", TITLE_S]) {
      expect(pageText, `trang R (mem1) lộ "${leak}"`).not.toContain(leak);
    }
  } finally {
    await ctx.close();
  }
});

test("AC-8 Issue không có quan hệ trông như hôm nay", async ({ page, harness }) => {
  await given(harness);
  await open(page, "/");
  await expect(inboxRow(page, A)).toBeVisible(T10);
  // Đối chứng: khối quan hệ có hiện với issue có quan hệ.
  await openPanelFromInbox(page, A);
  await expect(panel(page).getByTestId("issue-sub-issues")).toBeVisible(T10);

  const fInPanel = relationsLoaded(page, F);
  await inboxLink(page, F).click();
  await urlIs(page, F);
  await expect(panel(page).getByTestId("issue-title-vi")).toHaveText(TITLE_F_VI, T10);
  await fInPanel;
  await observe(page);
  for (const id of ["issue-parent", "issue-sub-issues", "issue-relations-error"]) {
    await expect(panel(page).getByTestId(id), `panel F có ${id}`).toHaveCount(0);
  }

  const fPage = relationsLoaded(page, F);
  await open(page, `/issues/${F}`);
  await expect(page.getByTestId("issue-title-vi")).toHaveText(TITLE_F_VI, T10);
  await fPage;
  await observe(page);
  for (const id of ["issue-parent", "issue-sub-issues", "issue-relations-error"]) {
    await expect(page.getByTestId(id), `trang F có ${id}`).toHaveCount(0);
  }
});

test("AC-9 Danh sách cập nhật sau lần quét kế tiếp, không cần tải lại", async ({ page, harness }) => {
  await given(harness);
  await open(page, "/");
  await expect(inboxRow(page, A)).toBeVisible(T10);
  await openPanelFromInbox(page, A);
  const block = panel(page).getByTestId("issue-sub-issues");
  await expect(subRows(block)).toHaveCount(5, T10);
  await expect(block.getByTestId("issue-sub-issues-inaccessible")).toBeVisible();
  // Dấu để biết trang không tải lại.
  await page.evaluate(() => {
    (window as unknown as { __noReload054b?: boolean }).__noReload054b = true;
  });

  // Trên GitHub: con của A thành [B, C, Z]; Z là issue mới #8 trên P1 (Todo).
  await harness.setClock(LATER);
  await seedP1(harness, [...p1Loaded([B, C, Z]), issue(Z, 8, TITLE_Z, { status: "Todo", updatedAt: LATER }), ...p1MarkOnly()]);
  const report = await harness.runPoll();
  expect(report.status, `poll sau khi đổi: ${JSON.stringify(report)}`).toBe("OK");

  await expect.poll(() => rowKeys(block), T10).toEqual([B, C, Z]);
  await expect(block.getByTestId("issue-sub-issues-total")).toHaveText("3", T10);
  await expect(block.getByTestId("issue-sub-issues-inaccessible")).toHaveCount(0, T10);
  expect(await page.evaluate(() => (window as unknown as { __noReload054b?: boolean }).__noReload054b === true), "trang không tải lại").toBe(true);
});

test("AC-10 Lỗi tải danh sách không làm hỏng trang", async ({ page, harness }) => {
  await given(harness);
  // Chặn tới đúng lúc bấm "Thử lại": app tự tải lại theo tín hiệu đẩy, bỏ chặn sớm hơn thì dòng lỗi tự hết trước khi test kịp bấm.
  let failing = true;
  const held: Route[] = [];
  await page.route("**/api/issues/*/sub-issues", (route) => (failing ? route.abort() : void held.push(route)));
  await open(page, "/");
  await expect(inboxRow(page, A)).toBeVisible(T10);
  await openPanelFromInbox(page, A);

  await expect(panel(page).getByTestId("issue-title-vi")).toHaveText(TITLE_A_VI, T10);
  await expect(page.getByTestId("issue-load-error")).toHaveCount(0);
  const relError = panel(page).getByTestId("issue-relations-error");
  await expect(relError).toBeVisible(T10);
  await expect(relError).toContainText("Không tải được issue cha và sub-issue.");
  const retry = relError.getByRole("button", { name: "Thử lại" });
  await expect(retry).toBeVisible();

  await retry.click({ trial: true }); // chờ panel hiện hết (panelIn 180ms) khi mạng vẫn lỗi
  failing = false;
  await retry.click();
  await page.unroute("**/api/issues/*/sub-issues");
  // Lần tải nền đã bị thử lại thay thế thì route của nó không còn, bỏ qua.
  await Promise.all(held.map((route) => route.continue().catch(() => {})));

  const block = panel(page).getByTestId("issue-sub-issues");
  await expect(block).toBeVisible(T10);
  await expect(subRows(block)).toHaveCount(5);
  await expect(panel(page).getByTestId("issue-relations-error")).toHaveCount(0, T10);
  await expect(page.getByTestId("issue-load-error")).toHaveCount(0);
});

test("AC-11 Bố cục: không cuộn ngang trong panel ở 1280 và ở 390", async ({ page, harness }) => {
  await given(harness);
  await open(page, "/");
  await expect(inboxRow(page, A)).toBeVisible(T10);
  await openPanelFromInbox(page, A);
  const block = panel(page).getByTestId("issue-sub-issues");
  await expect(block).toBeVisible(T10);
  await expect(subRows(block)).toHaveCount(5);
  const body = panel(page).getByTestId("issue-page");
  expect(await noHorizontalScroll(body), "thân panel không cuộn ngang ở 1280").toBe(true);

  await page.setViewportSize(NARROW);
  await expect(panel(page)).toBeVisible();
  await expect(block).toBeVisible();
  await expect.poll(() => noHorizontalScroll(body), T10).toBe(true);
  const link = subLink(block, B);
  await expect(link).toBeAttached();
  const box = await link.boundingBox();
  expect(box, "link dòng B phải có hộp").toBeTruthy();
  expect(box?.x ?? -1, "mép trái dòng B trong khung nhìn").toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 0), "mép phải dòng B trong khung nhìn").toBeLessThanOrEqual(NARROW.width);
});

test("AC-14 Nhiều sub-issue: thu gọn 10 dòng, Hiện thêm, Thu gọn", async ({ page, harness }) => {
  await given(harness);
  await open(page, "/");
  await expect(inboxRow(page, G)).toBeVisible(T10);
  await openPanelFromInbox(page, G);
  await expect(panel(page).getByTestId("issue-title-vi")).toHaveText(TITLE_G_VI, T10);

  const block = panel(page).getByTestId("issue-sub-issues");
  await expect(block).toBeVisible(T10);
  await expect(block.getByTestId("issue-sub-issues-total")).toHaveText("12");
  await expect(subRows(block)).toHaveCount(10);
  await expect(block.getByTestId("sub-issue-ref")).toHaveText(G_KIDS.slice(0, 10).map((k) => `#${k.number}`));
  const more = block.getByTestId("issue-sub-issues-more");
  await expect(more).toHaveText("Hiện thêm 2 sub-issue");
  await expect(more).toHaveAttribute("aria-expanded", "false");

  await more.click();
  await expect(subRows(block)).toHaveCount(12, T10);
  await expect(block.getByTestId("sub-issue-ref")).toHaveText(G_KIDS.map((k) => `#${k.number}`));
  await expect(more).toHaveText("Thu gọn");
  await expect(more).toHaveAttribute("aria-expanded", "true");
  await expect(subLink(block, G_KIDS[10]!.id)).toBeFocused(T10);

  await more.click();
  await expect(subRows(block)).toHaveCount(10, T10);
  await expect(more).toHaveText("Hiện thêm 2 sub-issue");
  await expect(more).toBeFocused();
});
