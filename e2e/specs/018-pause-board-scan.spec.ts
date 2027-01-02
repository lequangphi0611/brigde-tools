// @story: 018
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { Browser, Locator, Page } from "@playwright/test";

/**
 * Tạm dừng quét một board, phần f (AC-13 – AC-15) và các mục UI gắn với chúng.
 *
 * Quy ước: sau `reset` có admin `fake-user` (phiên sẵn) và board `org:fake/1` (`seq` 1, "Fake Project", nguồn `config`).
 * P2 = `org:fake/2` "Portal cũ" (`seq` 2, admin thêm trong app nên gỡ được). I_ONLY và I_HELD chỉ trên P2, I_BOTH trên P1 và P2.
 * "mem" = member `dong-nghiep`, translator, được xem P1 và P2. Given "đang tạm dừng" dựng bằng `PUT /api/projects/:seq/scan`
 * (spec, "Để phần f lưu ý"); app fake không tự quét khi bấm Quét lại nên test gọi `harness.runPoll()`.
 * `page.route` chỉ dùng cho lỗi mạng, giữ request đang gửi, và `pausedBy: null` (không dựng được).
 */
test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

const T10 = { timeout: 10_000 };
const T30 = { timeout: 30_000 };

/** Lúc app bắt đầu đếm việc mở board (228): 01/08, đủ lâu để P2 thành board không ai mở. */
const COUNT_FROM = "2026-08-01T03:00:00Z";
/** Lúc dựng dữ liệu cho các màn đọc. */
const SETUP = "2026-09-10T03:00:00Z";
/** Bấm Tạm dừng: 14:20 ngày 12/09 giờ VN. */
const PAUSED_AT = "2026-09-12T07:20:00Z";
/** Lúc người dùng xem: 17:20 ngày 20/09 giờ VN. */
const NOW = "2026-09-20T10:20:00Z";

const ADMIN = "fake-user";
const MEMBER = "dong-nghiep";
const PASSWORD = "mat-khau-dong-nghiep-1";
const TITLE_1 = "Fake Project";
const TITLE_2 = "Portal cũ";
const P2 = { owner: "fake", number: 2 };
const URL_P2 = "https://ghes.example/orgs/fake/projects/2";
const STATUS_OPTIONS = ["未着手", "対応中", "完了"];

// ---- Copy (mục UI của spec) ----

const PAUSE_TITLE = (name: string) => `Tạm dừng quét board ${name}?`;
const PAUSE_LINES = [
  "App thôi lấy nội dung mới từ GitHub và thôi tự dịch board này.",
  "Ai đang có quyền vẫn đọc được, nhưng nội dung dừng ở lúc này.",
  "Bản dịch đang chờ được giữ lại, chưa dịch.",
  "Quét lại lúc nào cũng được.",
];
const RESUME_TITLE = (name: string) => `Quét lại board ${name}?`;
const RESUME_LINES = [
  "App lấy mọi thay đổi từ 14:20 ngày 12/09 tới giờ và dịch bù các issue đang mở.",
  "Dừng càng lâu thì càng nhiều lượt dịch. App không biết trước là bao nhiêu.",
  "Phần dịch bù không gửi thông báo cho ai. Thay đổi sau đó lại báo như thường.",
];
const PAUSE_ERROR = "Không tạm dừng được, app vẫn đang quét board này. Hãy thử lại.";
const RESUME_ERROR = "Không bật quét lại được, board vẫn đang tạm dừng. Hãy thử lại.";
const NOT_FOUND_ERROR = "Board này không còn trong app. Hãy tải lại trang.";
const PAUSED_DONE = (name: string) => `Đã tạm dừng quét board ${name}.`;
const RESUMED_DONE = (name: string) => `Đã bật quét lại board ${name}. App đang chờ lượt quét tới.`;
const CAUGHT_UP = (name: string) => `App đã quét lại board ${name}. Bản dịch bù sẽ về dần.`;

const PAUSED_HEADING = "Board đang tạm dừng quét";
const IDLE_HEADING = "Board không ai mở";
const PAUSED_LEAD = "App không lấy nội dung mới và không tự dịch. Người có quyền vẫn đọc được nội dung tới lúc tạm dừng.";
const DATA_CATCHING_UP = "Thường mất vài phút. Lâu hơn thì xem trang Tình trạng: có thể GitHub đang lỗi.";
const PROJECT_CATCHING_UP = "Lâu quá vài phút thì xem trang Tình trạng.";

const LIST_PAUSED =
  "Board này tạm dừng quét từ 12/09 14:20. Nội dung trong danh sách dừng ở lúc đó. Cần issue nào thì mở ra, bấm “Tải nội dung mới”.";
const LIST_MEMBER_TAIL = "Cần cả board mới lại thì nhờ admin.";
const LIST_ADMIN_LINK = "Mở trang Project để quét lại";
const LIST_CATCHING_UP = "Board này sắp được quét lại. Tới lúc đó, nội dung vẫn là của 12/09 14:20.";

const STALE_TITLE = "Nội dung có thể đã cũ";
const STALE_BODY = "Board của issue này tạm dừng quét từ 12/09 14:20. Nội dung và trạng thái đóng, mở là của lúc đó.";
const LOAD_NEW = "Tải nội dung mới";
const LOADING_NEW = "Đang tải…";
const LOADED_TITLE = "Đã tải nội dung mới nhất từ GitHub lúc 17:20";
const LOADED_BODY = "Board của issue này vẫn tạm dừng quét, nên thay đổi sau lúc này không tự về.";
const LOAD_ERROR = "Không tải được từ GitHub, nội dung bên dưới vẫn là bản cũ. Hãy thử lại sau ít phút.";

const HELD_LINE = (n: number) =>
  `Ngoài ra có ${n} bản dịch đang giữ vì board tạm dừng quét. App dịch khi board được quét lại, hoặc khi có người bấm Dịch ngay.`;
const CATCH_UP_LABEL = "Dịch bù";

// ---- Dữ liệu GitHub giả ----

function issue(nodeId: string, number: number, title: string, over: Partial<SeedIssue> = {}): SeedIssue {
  return {
    nodeId,
    repo: "acme/portal",
    number,
    url: `https://ghes.example/acme/portal/issues/${number}`,
    title,
    body: `${title}の詳細です。`,
    assignees: [],
    updatedAt: "2026-09-10T01:00:00Z",
    comments: [],
    ...over,
  };
}
const iOnly = (over: Partial<SeedIssue> = {}) => issue("I_ONLY", 21, "ログイン画面の表示崩れ", over);
const iBoth = () => issue("I_BOTH", 22, "請求書の出力形式を変更したい");
const iHeld = () => issue("I_HELD", 23, "検索結果の並び順がおかしい");
const iNew = () => issue("I_NEW", 24, "パスワード再設定メールが届かない", { updatedAt: "2026-09-15T01:00:00Z" });
/** I_ONLY sửa trên GitHub sau khi board đã tạm dừng. */
const NEW_BODY = "追記：Safariでも同じ現象を確認しました。";
const iOnlyEdited = () => iOnly({ body: NEW_BODY, updatedAt: "2026-09-15T02:00:00Z" });

const seedP2 = (harness: Harness, issues: SeedIssue[]) =>
  harness.seedBoard({ project: P2, title: TITLE_2, issues, statusOptions: STATUS_OPTIONS });

// ---- Dựng Given qua API như trình duyệt của admin ----

async function addP2(page: Page) {
  const res = await page.request.post("/api/projects", { data: { url: URL_P2, statusField: null, closedStatuses: [] } });
  expect(res.ok(), `POST /api/projects: ${await res.text()}`).toBe(true);
}
async function putScan(page: Page, seq: number, paused: boolean) {
  const res = await page.request.put(`/api/projects/${seq}/scan`, { data: { paused } });
  expect(res.ok(), `PUT /api/projects/${seq}/scan: ${await res.text()}`).toBe(true);
}
async function scanStateOf(page: Page, seq: number): Promise<string | null> {
  const res = await page.request.get("/api/projects/manage");
  expect(res.ok(), await res.text()).toBe(true);
  const { projects } = (await res.json()) as { projects: Array<{ seq: number; scan: { state: string } }> };
  return projects.find((p) => p.seq === seq)?.scan.state ?? null;
}
async function markOpened(page: Page, seq: number) {
  const res = await page.request.post("/api/usage", { data: { tool: "translator", board: seq } });
  expect(res.ok(), `POST /api/usage: ${await res.text()}`).toBe(true);
}
async function createMember(harness: Harness, projects: string[]) {
  await harness.createAccount({ username: MEMBER, password: PASSWORD, role: "member" });
  await harness.setAccess(MEMBER, [{ tool: "translator", projects }]);
}
async function asMember(harness: Harness, browser: Browser, baseURL: string | undefined, body: (m: Page) => Promise<void>) {
  const session = await harness.createSession(MEMBER);
  const ctx = await browser.newContext({ baseURL: baseURL!, timezoneId: "Asia/Ho_Chi_Minh" });
  await ctx.addCookies([{ name: session.cookieName, value: session.token, url: baseURL! }]);
  try {
    await body(await ctx.newPage());
  } finally {
    await ctx.close();
  }
}

/** P2 là board không ai mở (từ 01/08); P1 vừa được mở. Đồng hồ dừng ở 14:20 ngày 12/09. */
async function idleBoard(harness: Harness, page: Page) {
  await harness.setClock(COUNT_FROM);
  await seedP2(harness, [iOnly()]);
  await addP2(page);
  await harness.runPoll();
  await markOpened(page, 2);
  await harness.setClock(PAUSED_AT);
  await markOpened(page, 1);
  const res = await page.request.get("/api/admin/data");
  const data = (await res.json()) as { boards: { idle: Array<{ seq: number }> } };
  expect(data.boards.idle.map((b) => b.seq), "Given: chỉ P2 không ai mở").toEqual([2]);
}

/**
 * P1: I_BOTH. P2: I_ONLY, I_BOTH (đã dịch) và I_HELD (còn chờ dịch khi tạm dừng, nên bị giữ). mem được xem cả hai.
 * P2 tạm dừng lúc 14:20 ngày 12/09; đồng hồ để ở 17:20 ngày 20/09.
 */
async function pausedBoardWithIssues(harness: Harness, page: Page) {
  await harness.setClock(SETUP);
  await seedP2(harness, []);
  await addP2(page);
  await createMember(harness, ["org:fake/1", "org:fake/2"]);
  await harness.runPoll(); // lấy mốc cả hai board
  await harness.seedIssues([iBoth()]);
  await seedP2(harness, [iOnly(), iBoth()]);
  await harness.runPoll();
  await harness.runTranslation();
  await seedP2(harness, [iOnly(), iBoth(), iHeld()]);
  await harness.runPoll();
  await harness.setClock(PAUSED_AT);
  await putScan(page, 2, true);
  await harness.setClock(NOW);
  const queue = (await (await page.request.get("/api/queue")).json()) as { held: number };
  expect(queue.held, "Given: bản dịch của I_HELD đang được giữ").toBeGreaterThan(0);
}

// ---- Tương tác như người dùng ----

async function open(page: Page, path: string, now = NOW) {
  await page.clock.setFixedTime(now);
  await page.goto(path);
}
const idleRow = (page: Page, seq: number): Locator => page.locator(`[data-testid="data-idle-board"][data-seq="${seq}"]`);
const pausedRow = (page: Page, seq: number): Locator => page.locator(`[data-testid="data-paused-board"][data-seq="${seq}"]`);
const projectRow = (page: Page, seq: number): Locator => page.locator(`[data-testid="admin-project-row"][data-seq="${seq}"]`);
const pauseBox = (page: Page) => page.getByTestId("board-pause-confirm");
const resumeBox = (page: Page) => page.getByTestId("board-resume-confirm");
const sectionHeading = (page: Page, name: string) => page.getByRole("heading", { level: 2, name });

async function openData(page: Page, now = PAUSED_AT) {
  await open(page, "/admin/data", now);
  await expect(page.getByTestId("data-page")).toBeVisible(T10);
}
async function openProjects(page: Page, now = PAUSED_AT) {
  await open(page, "/admin/projects", now);
  await expect(page.getByTestId("admin-projects-list")).toHaveAttribute("data-state", "ok", T10);
}
async function expectPauseBox(page: Page, name: string) {
  const box = pauseBox(page);
  await expect(box).toContainText(PAUSE_TITLE(name));
  for (const line of PAUSE_LINES) await expect(box).toContainText(line);
  await expect(page.getByTestId("board-pause-submit")).toHaveText("Tạm dừng quét");
  await expect(page.getByTestId("board-pause-cancel")).toHaveText("Huỷ");
  await expect(page.getByTestId("board-pause-cancel")).toBeFocused();
}
async function expectResumeBox(page: Page, name: string) {
  const box = resumeBox(page);
  await expect(box).toContainText(RESUME_TITLE(name));
  for (const line of RESUME_LINES) await expect(box).toContainText(line);
  await expect(box).not.toContainText("Quét lại lúc nào cũng được.");
  await expect(page.getByTestId("board-resume-submit")).toHaveText("Quét lại");
  await expect(page.getByTestId("board-resume-cancel")).toBeFocused();
}
/** Đánh dấu tài liệu hiện tại; còn dấu = trang chưa bị tải lại. */
const markDocument = (page: Page) => page.evaluate(() => void ((window as unknown as { sameDocument: boolean }).sameDocument = true));
const isSameDocument = (page: Page) => page.evaluate(() => (window as unknown as { sameDocument?: boolean }).sameDocument === true);

// ---- AC-13: trang Dữ liệu ----

test("AC-13 Tạm dừng và quét lại từ trang Dữ liệu", async ({ page, harness }) => {
  test.setTimeout(90_000);
  await idleBoard(harness, page);
  await createMember(harness, ["org:fake/2"]);
  await openData(page);
  await expect(page.getByTestId("data-paused")).toHaveCount(0);
  await expect(sectionHeading(page, PAUSED_HEADING)).toHaveCount(0);

  await idleRow(page, 2).getByTestId("data-idle-pause").click();
  await expectPauseBox(page, TITLE_2);
  await page.getByTestId("board-pause-submit").click();

  await expect(pauseBox(page)).toHaveCount(0, T10);
  await expect(idleRow(page, 2)).toHaveCount(0, T10);
  await expect(sectionHeading(page, PAUSED_HEADING)).toBeFocused();
  const result = page.getByTestId("data-scan-result");
  await expect(result).toHaveText(PAUSED_DONE(TITLE_2));
  await expect(result).toHaveAttribute("role", "status");
  await expect(page.getByTestId("data-page")).toContainText(PAUSED_LEAD);
  const row = pausedRow(page, 2);
  await expect(page.getByTestId("data-paused")).toBeVisible();
  await expect(row).toHaveAttribute("data-state", "paused");
  await expect(row).toContainText(TITLE_2);
  await expect(row).toContainText("Tạm dừng quét");
  await expect(row).toContainText(`từ 14:20 ngày 12/09, ${ADMIN} bấm`);
  await expect(row).toContainText("1 issue");
  await expect(row).toContainText(MEMBER);
  await expect(row.getByTestId("data-paused-remove")).toBeVisible();

  const resume = row.getByTestId("data-paused-resume");
  await expect(resume).toHaveText("Quét lại");
  await resume.click();
  await expectResumeBox(page, TITLE_2);
  await markDocument(page);
  await page.getByTestId("board-resume-submit").click();

  await expect(resumeBox(page)).toHaveCount(0, T10);
  await expect(row).toHaveAttribute("data-state", "catching_up", T10);
  await expect(row).toContainText("Chờ quét lại");
  await expect(row).toContainText(DATA_CATCHING_UP);
  await expect(row.getByRole("link", { name: /Tình trạng/ })).toHaveAttribute("href", "/status");
  await expect(row.getByTestId("data-paused-pause")).toHaveText("Tạm dừng quét");
  await expect(row.getByTestId("data-paused-pause")).toBeFocused();
  await expect(result).toHaveText(RESUMED_DONE(TITLE_2));

  // Quét bù xong: board rời khối mà không phải tải lại trang.
  await harness.runPoll();
  await expect(row).toHaveCount(0, T30);
  await expect(result).toHaveText(CAUGHT_UP(TITLE_2), T10);
  await expect(page.getByTestId("data-paused")).toHaveCount(0);
  await expect(sectionHeading(page, PAUSED_HEADING)).toHaveCount(0);
  await expect(sectionHeading(page, IDLE_HEADING)).toBeFocused();
  await expect(idleRow(page, 2)).toHaveCount(0);
  expect(await isSameDocument(page)).toBe(true);
});

test("AC-13 Huỷ hộp tạm dừng thì không đổi gì, focus về nút đã mở", async ({ page, harness }) => {
  await idleBoard(harness, page);
  const writes: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "PUT" && new URL(r.url()).pathname.endsWith("/scan")) writes.push(r.url());
  });
  await openData(page);
  const button = idleRow(page, 2).getByTestId("data-idle-pause");

  await button.click();
  await expectPauseBox(page, TITLE_2);
  await page.keyboard.press("Escape");
  await expect(pauseBox(page)).toHaveCount(0);
  await expect(button).toBeFocused();

  await button.click();
  await page.getByTestId("board-pause-cancel").click();
  await expect(pauseBox(page)).toHaveCount(0);
  await expect(button).toBeFocused();
  expect(writes).toEqual([]);
  expect(await scanStateOf(page, 2)).toBe("on");
});

test("AC-13 Tạm dừng không được thì hộp vẫn mở và nói lỗi", async ({ page, harness }) => {
  await idleBoard(harness, page);
  await openData(page);
  await idleRow(page, 2).getByTestId("data-idle-pause").click();
  await expect(pauseBox(page)).toBeVisible(T10);

  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route("**/api/projects/2/scan", async (route) => {
    await gate;
    await route.fulfill({ status: 500, contentType: "application/json", body: '{"error":"internal"}' });
  });
  const submit = page.getByTestId("board-pause-submit");
  await submit.click();
  await expect(submit).toHaveText("Đang tạm dừng…");
  await expect(submit).toBeDisabled();
  await expect(page.getByTestId("board-pause-cancel")).toBeDisabled();
  release();

  const error = page.getByTestId("board-pause-error");
  await expect(error).toHaveText(PAUSE_ERROR, T10);
  await expect(error).toHaveAttribute("role", "alert");
  await expect(pauseBox(page)).toBeVisible();
  expect(await scanStateOf(page, 2)).toBe("on");

  // Board vừa bị gỡ ở nơi khác: 404 thật.
  await page.unroute("**/api/projects/2/scan");
  const removed = await page.request.delete("/api/projects/2");
  expect(removed.ok(), await removed.text()).toBe(true);
  await submit.click();
  await expect(error).toHaveText(NOT_FOUND_ERROR, T10);
  await expect(pauseBox(page)).toBeVisible();
});

test("AC-13 Quét bù một board trong khi board khác vẫn tạm dừng", async ({ page, harness }) => {
  test.setTimeout(90_000);
  await idleBoard(harness, page);
  await putScan(page, 2, true);
  await harness.setClock(NOW);
  await putScan(page, 1, true);
  await openData(page, NOW);

  // Tạm dừng lâu nhất đứng trước.
  await expect
    .poll(() => page.getByTestId("data-paused-board").evaluateAll((els) => els.map((e) => e.getAttribute("data-seq"))), T10)
    .toEqual(["2", "1"]);
  await expect(pausedRow(page, 1)).toContainText("Gỡ trong file cấu hình");
  await expect(pausedRow(page, 1).getByTestId("data-paused-remove")).toHaveCount(0);

  await pausedRow(page, 2).getByTestId("data-paused-resume").click();
  await page.getByTestId("board-resume-submit").click();
  await expect(pausedRow(page, 2)).toHaveAttribute("data-state", "catching_up", T10);

  const other = pausedRow(page, 1).getByTestId("data-paused-resume");
  await other.focus();
  await markDocument(page);
  await harness.runPoll();
  await expect(pausedRow(page, 2)).toHaveCount(0, T30);
  await expect(page.getByTestId("data-scan-result")).toHaveText(CAUGHT_UP(TITLE_2), T10);
  await expect(pausedRow(page, 1)).toHaveAttribute("data-state", "paused");
  await expect(other).toBeFocused();
  expect(await isSameDocument(page)).toBe(true);
});

test("AC-13 Board đang chờ quét lại vẫn tạm dừng lại được, quét lại lỗi thì nói lỗi", async ({ page, harness }) => {
  await idleBoard(harness, page);
  await putScan(page, 2, true);
  await openData(page);

  await page.route("**/api/projects/2/scan", (route) => route.abort("failed"));
  await pausedRow(page, 2).getByTestId("data-paused-resume").click();
  await page.getByTestId("board-resume-submit").click();
  await expect(page.getByTestId("board-resume-error")).toHaveText(RESUME_ERROR, T10);
  await expect(resumeBox(page)).toBeVisible();
  await page.getByTestId("board-resume-cancel").click();
  await expect(pausedRow(page, 2).getByTestId("data-paused-resume")).toBeFocused();
  await page.unroute("**/api/projects/2/scan");

  await pausedRow(page, 2).getByTestId("data-paused-resume").click();
  await page.getByTestId("board-resume-submit").click();
  await expect(pausedRow(page, 2)).toHaveAttribute("data-state", "catching_up", T10);

  await pausedRow(page, 2).getByTestId("data-paused-pause").click();
  await expectPauseBox(page, TITLE_2);
  await page.route("**/api/projects/2/scan", (route) => route.abort("failed"));
  await page.getByTestId("board-pause-submit").click();
  const error = page.getByTestId("board-pause-error");
  await expect(error).toContainText("Không tạm dừng được", T10);
  await expect(error).toContainText("Hãy thử lại.");
  await expect(error).not.toContainText("app vẫn đang quét board này");
  await page.unroute("**/api/projects/2/scan");
  await page.getByTestId("board-pause-submit").click();
  await expect(pausedRow(page, 2)).toHaveAttribute("data-state", "paused", T10);
});

test("AC-13 Gỡ board đang tạm dừng ngay ở khối", async ({ page, harness }) => {
  await idleBoard(harness, page);
  await putScan(page, 2, true);
  await openData(page);

  await pausedRow(page, 2).getByTestId("data-paused-remove").click();
  await expect(page.getByTestId("project-remove-confirm")).toHaveAttribute("data-state", "ready", T10);
  await page.getByTestId("project-remove-submit").click();
  await expect(page.getByTestId("project-remove-confirm")).toHaveCount(0, T10);
  await expect(pausedRow(page, 2)).toHaveCount(0, T10);
  await expect(page.getByTestId("data-paused")).toHaveCount(0);
  const removed = page.getByTestId("data-removed");
  await expect(removed).toContainText(`Đã gỡ board ${TITLE_2}: xoá 1 issue`);
  await expect(removed).toHaveAttribute("role", "status");
  await expect(sectionHeading(page, IDLE_HEADING)).toBeFocused();
  expect(await scanStateOf(page, 2)).toBeNull();
});

test("AC-13 Tài khoản người tạm dừng không còn thì chỉ nói ngày", async ({ page, harness }) => {
  await idleBoard(harness, page);
  await putScan(page, 2, true);
  await page.route("**/api/admin/data", async (route) => {
    const response = await route.fetch();
    const json = (await response.json()) as { boards: { paused: Array<{ scan: { pausedBy: string | null } }> } };
    for (const board of json.boards.paused) board.scan.pausedBy = null;
    await route.fulfill({ response, json });
  });
  await openData(page);
  await expect(pausedRow(page, 2)).toContainText("từ 14:20 ngày 12/09", T10);
  await expect(pausedRow(page, 2)).not.toContainText("bấm");
});

test("AC-13 Hàng đợi nói số bản dịch đang giữ và ghi Dịch bù", async ({ page, harness }) => {
  await pausedBoardWithIssues(harness, page);
  const { held } = (await (await page.request.get("/api/queue")).json()) as { held: number };
  await open(page, "/queue");
  const line = page.getByTestId("queue-held");
  await expect(line).toHaveText(HELD_LINE(held), T10);
  await expect(line.getByRole("link")).toHaveCount(0);
  await expect(page.locator('[data-testid="queue-row"][data-issue-id="I_HELD"]')).toHaveCount(0);

  await seedP2(harness, [iOnly(), iBoth(), iHeld(), iNew()]);
  await putScan(page, 2, false);
  await harness.runPoll();

  const row = page.locator('[data-testid="queue-row"][data-issue-id="I_NEW"]');
  await expect(row).toContainText(CATCH_UP_LABEL, T10);
  await expect(line).toHaveCount(0);
});

// ---- AC-14: trang Project ----

test("AC-14 Trang Project", async ({ page, harness }) => {
  test.setTimeout(60_000);
  await harness.setClock(PAUSED_AT);
  await seedP2(harness, []);
  await addP2(page);
  await harness.runPoll();
  await openProjects(page);
  const rowSeqs = () => page.getByTestId("admin-project-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-seq")));
  await expect(page.getByTestId("admin-projects-list")).toContainText("Tạm dừng quét thì giữ dữ liệu, chỉ thôi lấy nội dung mới.");
  await expect(page.getByTestId("admin-project-scan")).toHaveCount(0);

  // Nút đứng giữa công tắc Hạn chế và Gỡ board, sau "Quy tắc đóng".
  await expect
    .poll(() =>
      projectRow(page, 2)
        .locator(
          '[data-testid="admin-project-restricted"], [data-testid="admin-project-close-rule"], [data-testid="admin-project-pause"], [data-testid="admin-project-remove"]',
        )
        .evaluateAll((els) => els.map((e) => e.getAttribute("data-testid"))),
    )
    .toEqual(["admin-project-restricted", "admin-project-close-rule", "admin-project-pause", "admin-project-remove"]);

  // Board khai trong file cấu hình cũng tạm dừng được tại chỗ.
  const row = projectRow(page, 1);
  const pause = row.getByTestId("admin-project-pause");
  await expect(pause).toContainText("Tạm dừng quét");
  await pause.click();
  await expectPauseBox(page, TITLE_1);
  await page.keyboard.press("Escape");
  await expect(pause).toBeFocused();
  await pause.click();
  await page.getByTestId("board-pause-submit").click();

  await expect(pauseBox(page)).toHaveCount(0, T10);
  const scan = row.getByTestId("admin-project-scan");
  await expect(scan).toHaveAttribute("data-state", "paused", T10);
  await expect(scan).toContainText("Tạm dừng quét");
  await expect(scan).toContainText(`từ 12/09 14:20, ${ADMIN} bấm`);
  const resume = row.getByTestId("admin-project-resume");
  await expect(resume).toContainText("Quét lại");
  await expect(resume).toBeFocused();
  await expect(row.getByTestId("admin-project-pause")).toHaveCount(0);
  const result = page.getByTestId("admin-projects-scan-result");
  await expect(result).toHaveText(PAUSED_DONE(TITLE_1));
  await expect(projectRow(page, 2).getByTestId("admin-project-scan")).toHaveCount(0);
  expect(await rowSeqs()).toEqual(["1", "2"]);

  await resume.click();
  await expectResumeBox(page, TITLE_1);
  await markDocument(page);
  await page.getByTestId("board-resume-submit").click();
  await expect(scan).toHaveAttribute("data-state", "catching_up", T10);
  await expect(scan).toContainText("Chờ quét lại");
  await expect(scan).toContainText(PROJECT_CATCHING_UP);
  await expect(row.getByTestId("admin-project-pause")).toBeFocused();
  await expect(result).toHaveText(RESUMED_DONE(TITLE_1));

  await harness.runPoll();
  await expect(row.getByTestId("admin-project-scan")).toHaveCount(0, T30);
  await expect(result).toHaveText(CAUGHT_UP(TITLE_1));
  await expect(row.getByTestId("admin-project-pause")).toBeVisible();
  expect(await isSameDocument(page)).toBe(true);
});

test("AC-14 Trang Project nói ai tạm dừng chỉ khi tài khoản còn", async ({ page, harness }) => {
  await harness.setClock(PAUSED_AT);
  await putScan(page, 1, true);
  await page.route("**/api/projects/manage", async (route) => {
    const response = await route.fetch();
    const json = (await response.json()) as { projects: Array<{ scan: { pausedBy: string | null } }> };
    for (const project of json.projects) project.scan.pausedBy = null;
    await route.fulfill({ response, json });
  });
  await openProjects(page);
  const scan = projectRow(page, 1).getByTestId("admin-project-scan");
  await expect(scan).toContainText("từ 12/09 14:20", T10);
  await expect(scan).not.toContainText("bấm");
});

test("AC-14 Trang Tình trạng ghi board đang tạm dừng", async ({ page, harness }) => {
  await harness.setClock(SETUP);
  await seedP2(harness, []);
  await addP2(page);
  await harness.runPoll();
  await harness.setClock(PAUSED_AT);
  await putScan(page, 2, true);
  await open(page, "/status");

  const project = (seq: number) => page.locator(`[data-testid="status-poll-project"][data-seq="${seq}"]`);
  await expect(project(1).getByTestId("status-poll-project-result")).toBeVisible(T10);
  await expect(project(2)).toContainText("Tạm dừng quét từ 12/09 14:20");
  await expect(project(2)).toHaveAttribute("data-scan", "paused");
  await expect(project(2).getByTestId("status-poll-project-result")).toHaveCount(0);
  await expect(project(1)).not.toContainText("Tạm dừng quét");
});

// ---- AC-15: người xem biết nội dung cũ ----

const LISTS = [
  { name: "Inbox", path: (seq: number) => `/?project=${seq}`, testId: "inbox-board-paused" },
  { name: "Backlog", path: (seq: number) => `/backlog?project=${seq}`, testId: "backlog-board-paused" },
];

test("AC-15 Người xem biết nội dung cũ", async ({ page, browser, baseURL, harness }) => {
  test.setTimeout(60_000);
  await pausedBoardWithIssues(harness, page);

  await asMember(harness, browser, baseURL, async (m) => {
    for (const list of LISTS) {
      await open(m, list.path(2));
      const line = m.getByTestId(list.testId);
      await expect(line, list.name).toBeVisible(T10);
      await expect(line).toHaveAttribute("data-state", "paused");
      await expect(line).toContainText("Tạm dừng quét");
      await expect(line).toContainText(LIST_PAUSED);
      await expect(line).toContainText(LIST_MEMBER_TAIL);
      await expect(line).not.toContainText(ADMIN);
      await expect(m.getByTestId(`${list.testId}-link`)).toHaveCount(0);
      await expect(m.getByRole("button", { name: /Quét lại/ })).toHaveCount(0);
    }
    await open(m, "/issues/I_ONLY");
    await expect(m.getByTestId("issue-not-scanned")).toContainText(STALE_BODY, T10);
    await expect(m.getByTestId("issue-not-scanned")).not.toContainText(ADMIN);
    await expect(m.getByRole("button", { name: /Quét lại/ })).toHaveCount(0);
  });

  for (const list of LISTS) {
    await open(page, list.path(2));
    const line = page.getByTestId(list.testId);
    await expect(line, list.name).toContainText(LIST_PAUSED, T10);
    await expect(line).not.toContainText(LIST_MEMBER_TAIL);
    await expect(line).not.toContainText(ADMIN);
    const link = page.getByTestId(`${list.testId}-link`);
    await expect(link).toHaveText(LIST_ADMIN_LINK);
    await expect(link).toHaveAttribute("href", "/admin/projects");
  }
});

test("AC-15 Danh sách rỗng vẫn có dòng board tạm dừng", async ({ page, harness }) => {
  await pausedBoardWithIssues(harness, page);
  await open(page, "/?project=2&view=all&q=zzzz");
  await expect(page.getByTestId("inbox-board-paused")).toContainText(LIST_PAUSED, T10);
  await expect(page.getByTestId("issue-row")).toHaveCount(0);
});

test("AC-15 Board đang chờ quét lại thì nói sắp được quét lại", async ({ page, harness }) => {
  test.setTimeout(60_000);
  await pausedBoardWithIssues(harness, page);
  await putScan(page, 2, false);
  for (const list of LISTS) {
    await open(page, list.path(2));
    const line = page.getByTestId(list.testId);
    await expect(line, list.name).toHaveAttribute("data-state", "catching_up", T10);
    await expect(line).toContainText("Chờ quét lại");
    await expect(line).toContainText(LIST_CATCHING_UP);
  }
  // Quét bù xong: dòng báo tự mất trên trang đang mở.
  await harness.runPoll();
  await expect(page.getByTestId("backlog-board-paused")).toHaveCount(0, T30);
});

test("AC-15 Trang issue và khung đọc nói nội dung có thể đã cũ", async ({ page, harness }) => {
  await pausedBoardWithIssues(harness, page);

  await open(page, "/?project=2&view=all");
  await page.locator('[data-testid="issue-row"][data-issue-id="I_ONLY"]').getByRole("link").first().click();
  const panel = page.getByTestId("issue-panel");
  await expect(panel.getByTestId("issue-not-scanned")).toContainText(STALE_TITLE, T10);
  await expect(panel.getByTestId("issue-not-scanned")).toContainText(STALE_BODY);
  await expect(panel.getByTestId("issue-load-new")).toHaveText(LOAD_NEW);

  // Bản dịch đang giữ: "Chưa dịch", không "Đang chờ dịch"; Dịch ngay vẫn có.
  await open(page, "/issues/I_HELD");
  const view = page.getByTestId("issue-page");
  await expect(view.getByTestId("issue-not-scanned")).toContainText(STALE_BODY, T10);
  await expect(view.getByTestId("content-status").first()).toHaveText("Chưa dịch");
  await expect(view).not.toContainText("Đang chờ dịch");
  await expect(view.getByTestId("translate-now")).toBeVisible();
});

test("AC-15 Tải nội dung mới của một issue", async ({ page, harness }) => {
  await pausedBoardWithIssues(harness, page);
  await seedP2(harness, [iOnlyEdited(), iBoth(), iHeld()]);
  await open(page, "/issues/I_ONLY");
  const view = page.getByTestId("issue-page");
  const button = view.getByTestId("issue-load-new");
  await expect(button).toHaveText(LOAD_NEW, T10);
  await expect(view).not.toContainText(NEW_BODY);

  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route("**/api/issues/I_ONLY/load", async (route) => {
    await gate;
    await route.continue();
  });
  await button.click();
  await expect(button).toHaveText(LOADING_NEW);
  await expect(button).toBeDisabled();
  release();

  const done = view.getByTestId("issue-load-new-done");
  await expect(done).toContainText(LOADED_TITLE, T10);
  await expect(done).toContainText(LOADED_BODY);
  await expect(done).toHaveAttribute("role", "status");
  await expect(view).toContainText(NEW_BODY);
  await expect(button).toBeFocused();

  // Mở lại trang thì chỉ còn câu "có thể đã cũ".
  await page.reload();
  await expect(view.getByTestId("issue-not-scanned")).toContainText(STALE_TITLE, T10);
  await expect(view.getByTestId("issue-load-new-done")).toHaveCount(0);
});

test("AC-15 Tải nội dung mới bị lỗi thì giữ bản cũ", async ({ page, harness }) => {
  await pausedBoardWithIssues(harness, page);
  await seedP2(harness, [iOnlyEdited(), iBoth(), iHeld()]);
  await open(page, "/issues/I_ONLY");
  const view = page.getByTestId("issue-page");
  await expect(view.getByTestId("issue-load-new")).toBeVisible(T10);
  await harness.failGitHub(1, "network");
  await view.getByTestId("issue-load-new").click();

  const error = view.getByTestId("issue-load-new-error");
  await expect(error).toContainText(LOAD_ERROR, T10);
  await expect(error).toHaveAttribute("role", "alert");
  await expect(view).not.toContainText(NEW_BODY);
  await expect(view).toContainText(iOnly().body);
  await expect(view.getByTestId("issue-load-new")).toBeEnabled();
});

test("AC-15 Issue còn board khác đang quét thì không có dòng nào", async ({ page, harness }) => {
  await pausedBoardWithIssues(harness, page);

  await open(page, "/issues/I_ONLY");
  await expect(page.getByTestId("issue-not-scanned")).toBeVisible(T10);
  await open(page, "/issues/I_BOTH");
  await expect(page.getByTestId("issue-title-vi")).toBeVisible(T10);
  await expect(page.getByTestId("issue-not-scanned")).toHaveCount(0);
  await expect(page.getByTestId("issue-load-new")).toHaveCount(0);

  await open(page, "/?project=2&view=all");
  await expect(page.getByTestId("inbox-board-paused")).toBeVisible(T10);
  await open(page, "/?project=1&view=all");
  await expect(page.locator('[data-testid="issue-row"][data-issue-id="I_BOTH"]')).toBeVisible(T10);
  await expect(page.getByTestId("inbox-board-paused")).toHaveCount(0);
  await open(page, "/backlog?project=1");
  await expect(page.getByTestId("backlog-project-title")).toHaveText(TITLE_1, T10);
  await expect(page.getByTestId("backlog-board-paused")).toHaveCount(0);
});
