// @story: 228
import { test, expect, type Harness, type SeedIssue, type SeedMachineReading } from "../support/harness";
import type { BrowserContext, Page } from "@playwright/test";

/**
 * Trang Dữ liệu và việc web báo board nào được mở (AC-11 – AC-14, phần f). Hai cách dựng Given:
 * - Dữ liệu thật: GitHub giả, số của máy và đồng hồ qua `/__test__/*`; dấu "có người mở" của các ngày trước bằng `POST /api/usage` với đồng hồ
 *   lùi lại (spec mục "Để phần f lưu ý"); thêm board từ app bằng `POST /api/projects`.
 * - Biến thể câu chữ khó dựng (cỡ hàng GB, từng loại, số to): chặn response `GET /api/admin/data` đúng dạng ở mục "Hợp đồng API".
 * AC-12 xem kết quả ở `boards.idle` của `GET /api/admin/data`: board có dấu hôm nay thì ra khỏi danh sách (không có route harness đọc dấu).
 *
 * Giờ: "hôm nay" là thứ Tư 30/12/2026, lúc 17:20 giờ VN. 1 MB = 1024^2 byte.
 */
test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

const T10 = { timeout: 10_000 };
const ADMIN = "fake-user";
const PASSWORD = "mat-khau-thanh-vien-228";
const AN = "an-pham";
const BINH = "binh-do";
const TODO = "todo";
const TRANSLATOR = "translator";
const MB = 1024 ** 2;
const GB = 1024 ** 3;

const P1 = { owner: "fake", number: 1 };
const P2 = { owner: "fake", number: 2 };
const P3 = { owner: "fake", number: 3 };
const MAIN = "Bảng chính";
const PORTAL = "Portal cũ";
const STOCK = "在庫管理システム 2024";

const LEAD =
  "Đã quá 30 ngày không ai mở, nhưng app vẫn quét và dịch. Tạm dừng quét thì giữ nguyên dữ liệu và quét lại được; gỡ board thì xoá hẳn. Bạn mở board ra xem cũng tính là có người mở: 30 ngày sau board mới được nêu lại.";
const COST_NOTE = "Chỉ tính issue không nằm trên board nào khác app đang theo dõi, vì đó là phần bớt được khi dừng hay gỡ.";
const LAG = "Số đo trễ tối đa 5 phút.";
const NO_GROWTH = "Chưa biết tăng bao nhiêu mỗi tháng: cần số đo của ít nhất 14 ngày.";
const EMPTY_NOT_STARTED = "App chưa ghi được lần mở board nào. Từ lúc có người mở board đầu tiên, cần 30 ngày để biết board nào không ai mở.";
const EMPTY_COUNTING = "Chưa biết: app mới đếm từ 20/12. Sớm nhất là 19/01 trang này mới nêu được board không ai mở.";
const EMPTY_NONE = "Không có board nào đang quét mà quá 30 ngày không ai mở.";
const REMOVE_PAUSE_HINT = "Chỉ muốn app thôi tốn lượt dịch thì dùng Tạm dừng quét.";
const IRREVERSIBLE_BODY =
  "Dữ liệu đã xoá không lấy lại được. Thêm lại board sau này thì app lấy mốc như board mới: issue cũ không được báo hay tự dịch lại.";

// ---------------------------------------------------------------------------
// Given: giờ, tài khoản, board, issue
// ---------------------------------------------------------------------------

/** `time` giờ VN, cách hôm nay (30/12/2026) `daysAgo` ngày. */
const at = (time: string, daysAgo = 0) => new Date(Date.parse(`2026-12-30T${time}:00+07:00`) - daysAgo * 86_400_000).toISOString();

async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}
/** Đặt đồng hồ app và đăng nhập lại admin (phiên tạo ở giờ khác có thể đã hết hạn). */
async function clockTo(harness: Harness, context: BrowserContext, baseURL: string, time: string, daysAgo = 0) {
  await harness.setClock(at(time, daysAgo));
  await actAs(harness, context, baseURL, ADMIN);
}

const titles: Record<string, string> = {
  A: "ログイン画面が崩れる",
  B: "請求書のPDFが出力できない",
  C: "検索結果の並び順がおかしい",
  D: "通知メールが二重に届く",
  E: "CSV取込で文字化けする",
  F: "権限設定が保存されない",
  G: "一覧の読み込みが遅い",
};
function issue(nodeId: string, number: number, title: string): SeedIssue {
  return { nodeId, repo: "acme/web", number, url: `https://ghes.example/acme/web/issues/${number}`, title, body: `${title}。再現手順を確認してください。`, assignees: [], updatedAt: at("09:00", 10), comments: [] };
}
const range = (prefix: string, from: number, count: number) => Array.from({ length: count }, (_, i) => issue(`${prefix}_${from + i}`, from + i, `${titles.A}（${from + i}）`));

/** Nạp cả ba board; vắng board nào thì board đó rỗng. */
async function seedBoards(harness: Harness, boards: { main?: SeedIssue[]; portal?: SeedIssue[]; stock?: SeedIssue[] }) {
  await harness.seedBoard({ project: P1, title: MAIN, issues: boards.main ?? [] });
  await harness.seedBoard({ project: P2, title: PORTAL, issues: boards.portal ?? [] });
  await harness.seedBoard({ project: P3, title: STOCK, issues: boards.stock ?? [] });
}

/** Admin thêm board từ app (gỡ được); wizard đã khoá ở 118, 120a. */
async function addBoard(page: Page, number: number) {
  const res = await page.request.post("/api/projects", { data: { url: `https://ghes.example/orgs/fake/projects/${number}`, statusField: null, closedStatuses: [] } });
  expect(res.ok(), `thêm board ${number}: ${res.status()} ${await res.text()}`).toBe(true);
}
/** Web của ngày đó báo có người mở board (`POST /api/usage` của 228); chỉ dùng để dựng quá khứ. */
async function openedOn(page: Page, harness: Harness, context: BrowserContext, baseURL: string, daysAgo: number, seq: number) {
  await clockTo(harness, context, baseURL, "10:00", daysAgo);
  const res = await page.request.post("/api/usage", { data: { tool: TRANSLATOR, board: seq } });
  expect(res.ok(), `báo mở board ${seq}: ${res.status()}`).toBe(true);
}

interface IdleDto {
  seq: number;
  issues: number;
  translations: number;
  lastOpenedOn: string | null;
  idleDays: number;
  members: string[];
  removable: boolean;
}
async function idleBoards(page: Page): Promise<IdleDto[]> {
  const res = await page.request.get("/api/admin/data");
  expect(res.status(), "GET /api/admin/data").toBe(200);
  return ((await res.json()) as { boards: { idle: IdleDto[] } }).boards.idle;
}
const idleSeqs = async (page: Page) => (await idleBoards(page)).map((b) => b.seq).sort();
const expectIdle = (page: Page, seqs: number[]) => expect.poll(() => idleSeqs(page), { message: "board không ai mở", ...T10 }).toEqual(seqs);

/** Mỗi issue một tiêu đề và nội dung riêng: trùng chữ thì lấy bản dịch lưu sẵn, không tính là mục AI đã dịch. */
const SHARED = [issue("I_SHARED_1", 41, titles.F!), issue("I_SHARED_2", 42, titles.G!)];
const PORTAL_ONLY = [issue("I_P_1", 21, titles.B!), issue("I_P_2", 22, titles.C!), issue("I_P_3", 23, titles.D!)];
const MAIN_ONLY = [issue("I_M_1", 11, titles.A!)];
const STOCK_ONLY = [issue("I_S_1", 31, titles.E!)];
const LOADED = { main: [...MAIN_ONLY, ...SHARED], portal: [...PORTAL_ONLY, ...SHARED], stock: STOCK_ONLY };

/**
 * App đếm từ 40 ngày trước. Bảng chính (seq 1, khai trong config) vừa mở hôm qua; Portal cũ (seq 2) mở lần cuối 38 ngày trước, 3 issue
 * riêng và 2 issue chung với Bảng chính, `an-pham` và `binh-do` xem được; 在庫管理システム (seq 3) quét lần đầu 35 ngày trước, chưa ai mở,
 * không member nào. Issue đã dịch 10 ngày trước. Kết thúc ở 17:20 hôm nay.
 */
async function givenIdle(page: Page, harness: Harness, context: BrowserContext, baseURL: string) {
  await clockTo(harness, context, baseURL, "10:00", 40);
  await seedBoards(harness, {});
  await addBoard(page, 2);
  await harness.runPoll();
  await openedOn(page, harness, context, baseURL, 40, 1);
  await openedOn(page, harness, context, baseURL, 38, 2);
  await clockTo(harness, context, baseURL, "10:00", 35);
  await addBoard(page, 3);
  await harness.runPoll();
  await clockTo(harness, context, baseURL, "10:00", 10);
  await seedBoards(harness, LOADED);
  await harness.runPoll();
  await harness.runTranslation();
  for (const username of [AN, BINH]) {
    await harness.createAccount({ username, password: PASSWORD, role: "member" });
    await harness.setAccess(username, [{ tool: TRANSLATOR, projects: ["org:fake/2"] }]);
  }
  await openedOn(page, harness, context, baseURL, 1, 1);
  await clockTo(harness, context, baseURL, "17:20");
}

/** Cả ba board đã quá 30 ngày không ai mở: dùng cho AC-12. */
async function givenAllIdle(page: Page, harness: Harness, context: BrowserContext, baseURL: string) {
  await clockTo(harness, context, baseURL, "10:00", 40);
  await seedBoards(harness, {});
  await addBoard(page, 2);
  await addBoard(page, 3);
  await harness.runPoll();
  await openedOn(page, harness, context, baseURL, 40, 1);
  await seedBoards(harness, { main: MAIN_ONLY, portal: PORTAL_ONLY, stock: STOCK_ONLY });
  await harness.runPoll();
  await harness.runTranslation();
  await clockTo(harness, context, baseURL, "17:20");
  await expectIdle(page, [1, 2, 3]);
}

const disk = (freeGb: number, daysAgo = 0, dbBytes?: number): SeedMachineReading => ({
  at: at("11:00", daysAgo), cpuPercent: 20, ramUsedBytes: 6 * GB, ramTotalBytes: 16 * GB, appRamBytes: 300 * MB, diskFreeBytes: Math.round(freeGb * GB), diskTotalBytes: 256 * GB,
  ...(dbBytes === undefined ? {} : { dbBytes }),
});
/** 30 ngày, mỗi ngày DB thêm `stepMb` MB. */
const growing = (freeGb: number, stepMb: number) => Array.from({ length: 30 }, (_, i) => disk(freeGb, 29 - i, (10 + i * stepMb) * MB));

// ---------------------------------------------------------------------------
// Given bằng response giả: đúng dạng ở "Hợp đồng API"
// ---------------------------------------------------------------------------

const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

const idleRow = (seq: number, title: string | null, over: Record<string, unknown> = {}) => ({
  seq, title, owner: "fake", number: seq, removable: true, lastOpenedOn: "2026-08-17", idleDays: 38,
  issues: 148, bytes: Math.round(3.4 * MB), translations: 96, members: [AN, BINH], ...over,
});
const KINDS = [
  ["issue_content", 30], ["translation_cache", 18], ["personal", 13], ["issue_translation", 10],
  ["other", 6], ["metrics", 3], ["issue_list", 2], ["free", 18],
].map(([kind, mb]) => ({ kind: kind as string, bytes: (mb as number) * MB }));

const overview = (over: Record<string, unknown> = {}) => ({
  today: "2026-09-24",
  totalBytes: 30 * MB,
  kinds: KINDS,
  growth: { from: "2026-08-27", to: "2026-09-23", bytes: Math.round(5.6 * MB), perMonthBytes: Math.round(6.23 * MB) },
  disk: { freeBytes: 212 * GB, totalBytes: 256 * GB },
  backups: { files: 11, bytes: 312 * MB },
  monthsLeft: 300,
  tight: false,
  boards: { countedSince: "2026-08-01", idleAfterDays: 30, idle: [] as unknown[], paused: [] as unknown[] },
  ...over,
});
const withIdle = (...idle: unknown[]) => ({ boards: { countedSince: "2026-08-01", idleAfterDays: 30, idle, paused: [] as unknown[] } });
const growthOfMb = (perMonthMb: number) => ({ from: "2026-08-27", to: "2026-09-23", bytes: Math.round(perMonthMb * 0.9 * MB), perMonthBytes: Math.round(perMonthMb * MB) });

// ---------------------------------------------------------------------------
// Màn hình
// ---------------------------------------------------------------------------

const dataPage = (page: Page) => page.getByTestId("data-page");
const summary = (page: Page) => page.getByTestId("data-summary");
const growth = (page: Page) => page.getByTestId("data-growth");
const note = (page: Page) => page.getByTestId("data-note");
const kinds = (page: Page) => page.getByTestId("data-kind");
const kind = (page: Page, id: string) => page.locator(`[data-testid="data-kind"][data-kind="${id}"]`);
const rows = (page: Page) => page.getByTestId("data-idle-board");
const row = (page: Page, seq: number) => page.locator(`[data-testid="data-idle-board"][data-seq="${seq}"]`);
const empty = (page: Page) => page.getByTestId("data-idle-empty");
const removed = (page: Page) => page.getByTestId("data-removed");
const idleHeading = (page: Page) => page.getByRole("heading", { level: 2, name: "Board không ai mở", exact: true });
const confirmBox = (page: Page) => page.getByTestId("project-remove-confirm");
const attributes = (page: Page, testid: string, attribute: string) => page.getByTestId(testid).evaluateAll((els, a) => els.map((e) => e.getAttribute(a)), attribute);
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function openData(page: Page) {
  await page.goto("/admin/data");
  await expect(dataPage(page)).toBeVisible(T10);
  await expect(summary(page)).toBeVisible(T10);
}
async function show(page: Page, data: unknown) {
  await page.unroute("**/api/admin/data");
  await page.route("**/api/admin/data", (route) => route.fulfill(json(data)));
  await openData(page);
}

/** Gắn trước lần tải trang đầu tiên: thân mọi `POST /api/usage` trang gửi, theo thứ tự. `page.request` không lọt vào đây. */
function trackSignals(page: Page): unknown[] {
  const sent: unknown[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname === "/api/usage") sent.push(r.postDataJSON());
  });
  return sent;
}
const expectSignals = (sent: unknown[], expected: unknown[]) => expect.poll(() => sent, { message: "POST /api/usage", ...T10 }).toEqual(expected);

// ---------------------------------------------------------------------------
// AC-11: menu, quyền, tải
// ---------------------------------------------------------------------------

test("AC-11 Trang Dữ liệu: mục menu nằm giữa Tốc độ và Nhắn tin; member không thấy, mở thẳng thì chưa được cấp quyền", async ({ page, context, harness, baseURL }) => {
  await harness.createAccount({ username: AN, password: PASSWORD, role: "member" });
  await harness.setAccess(AN, [{ tool: TODO }]);
  await page.goto("/admin/members");
  const sidebar = page.getByTestId("app-sidebar");
  const ops = sidebar.locator('[data-nav-group="ops"]');
  await expect.poll(() => ops.locator("a").evaluateAll((els) => els.map((e) => e.getAttribute("data-testid"))), T10).toEqual(["nav-attention", "nav-usage", "nav-errors", "nav-speed", "nav-data", "nav-messages"]);
  const nav = sidebar.getByTestId("nav-data");
  await expect(nav).toHaveText("Dữ liệu");
  await nav.click();
  await expect(page).toHaveURL(/\/admin\/data$/, T10);
  await expect(summary(page)).toBeVisible(T10);
  await expect(nav).toHaveAttribute("aria-current", "page");

  await actAs(harness, context, baseURL!, AN);
  await page.goto("/todo");
  await expect(page.getByTestId("nav-todo-board")).toBeVisible(T10);
  await expect(page.getByTestId("nav-data")).toHaveCount(0);
  await page.goto("/admin/data");
  await expect(page.getByTestId("no-access-page")).toHaveAttribute("data-tool", "admin", T10);
  await expect(dataPage(page)).toHaveCount(0);
});

test("AC-11 Trang Dữ liệu: đang tải, tải lỗi rồi Thử lại, quay lại tab không tự tải lại, tải lại hỏng thì giữ số cũ", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  let broken = true;
  let reads = 0;
  await page.route("**/api/admin/data", async (route) => {
    reads += 1;
    if (!broken) return route.fulfill(json(overview()));
    await held;
    await route.fulfill(json({ error: "internal" }, 500));
  });
  await page.goto("/admin/data");
  await expect(page.getByTestId("data-loading")).toHaveText("Đang đo dữ liệu…", T10);
  release();
  const error = page.getByTestId("data-error");
  await expect(error).toContainText("Không tải được số liệu", T10);
  await expect(error).toContainText("Kiểm tra app còn chạy trên máy admin rồi thử lại.");
  await expect(summary(page)).toHaveCount(0);

  broken = false;
  await expect(page.getByTestId("data-retry")).toHaveText("Thử lại");
  await page.getByTestId("data-retry").click();
  await expect(summary(page)).toHaveText("App đang lưu 30 MB, chưa cần lo về dung lượng", T10);
  await expect(error).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();

  const before = reads;
  await page.evaluate(async () => {
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
    window.dispatchEvent(new Event("focus"));
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  await page.getByTestId("nav-speed").click();
  await expect(page.getByTestId("speed-page")).toBeVisible(T10);
  expect(reads, "quay lại tab không đọc lại cả file dữ liệu").toBe(before);

  broken = true;
  await page.getByTestId("nav-data").click();
  const stale = page.getByTestId("data-refresh-error");
  await expect(stale).toContainText("Không tải lại được, đang hiện số cũ", T10);
  await expect(summary(page)).toHaveText("App đang lưu 30 MB, chưa cần lo về dung lượng");
  broken = false;
  await stale.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(stale).toHaveCount(0, T10);
});

// ---------------------------------------------------------------------------
// AC-11: câu đầu trang từ dữ liệu thật
// ---------------------------------------------------------------------------

test("AC-11 Câu đầu trang từ dữ liệu thật: không lo, nói tăng bao nhiêu mỗi tháng và sau một năm", async ({ page, context, harness, baseURL }) => {
  await clockTo(harness, context, baseURL!, "17:20");
  await harness.seedSpeed({ machine: growing(212, 1) });
  await openData(page);

  await expect(summary(page)).toHaveText(/^App đang lưu [\d,]+ (KB|MB), chưa cần lo về dung lượng$/);
  await expect(growth(page)).toHaveText(/^Tăng khoảng 30 MB mỗi tháng\. Giữ tốc độ này thì sau một năm khoảng [\d,]+ MB\.$/);
  await expect(note(page)).toHaveText(`Ổ đĩa của máy chạy app còn trống 212 GB, đủ dùng hơn 2 năm nữa. Chưa thấy bản sao lưu nào. ${LAG}`);
});

test("AC-11 Câu đầu trang từ dữ liệu thật: chưa đủ số đo thì nói chưa biết, chưa đọc được ổ đĩa thì không nói chưa cần lo", async ({ page, context, harness, baseURL }) => {
  await clockTo(harness, context, baseURL!, "17:20");
  await openData(page);

  await expect(summary(page)).toHaveText(/^App đang lưu [\d,]+ (KB|MB)$/);
  await expect(growth(page)).toHaveText(NO_GROWTH);
  await expect(note(page)).toContainText("Chưa đọc được ổ đĩa của máy chạy app, nên chưa biết còn đủ chỗ bao lâu.");
  await expect(note(page)).toContainText(LAG);
  await expect(dataPage(page)).not.toContainText("Gần như không đổi");
});

test("AC-11 Câu đầu trang từ dữ liệu thật: ổ đĩa chỉ còn đủ vài tháng thì cần lo", async ({ page, context, harness, baseURL }) => {
  await clockTo(harness, context, baseURL!, "17:20");
  await harness.seedSpeed({ machine: growing(25, 200) });
  await openData(page);

  await expect(summary(page)).toHaveText(/^App đang lưu [\d,]+ (KB|MB), ổ đĩa chỉ còn đủ khoảng 3 tháng$/);
  await expect(growth(page)).toHaveText(/^Tăng khoảng 5,9 GB mỗi tháng\./);
  await expect(note(page)).toContainText("Ổ đĩa của máy chạy app còn trống 25 GB. Số tháng tính tới lúc chỉ còn 5 GB, mốc app bắt đầu nhắc. Dọn ổ đĩa đó.");
  await expect(note(page)).not.toContainText("dừng quét board không ai mở");
});

test("AC-11 Câu đầu trang từ dữ liệu thật: ổ đĩa dưới 5 GB khi chưa biết tốc độ tăng", async ({ page, context, harness, baseURL }) => {
  await clockTo(harness, context, baseURL!, "17:20");
  await harness.seedSpeed({ machine: [disk(3.1)] });
  await openData(page);

  await expect(summary(page)).toHaveText("Ổ đĩa của máy chạy app chỉ còn trống 3,1 GB");
  await expect(growth(page)).toHaveText(/^App đang lưu [\d,]+ (KB|MB).*Nên dọn ổ đĩa đó trước: đầy thì app không lưu được gì nữa\.$/);
  await expect(note(page)).toContainText("Chưa biết app tăng bao nhiêu mỗi tháng: cần số đo của ít nhất 14 ngày.");
  await expect(note(page)).toContainText(LAG);
});

// ---------------------------------------------------------------------------
// AC-11: các biến thể câu chữ
// ---------------------------------------------------------------------------

test("AC-11 Câu đầu trang: đúng câu cho từng trường hợp", async ({ page }) => {
  const calm = "App đang lưu 30 MB, chưa cần lo về dung lượng";
  await show(page, overview());
  await expect(summary(page)).toHaveText(calm);
  await expect(growth(page)).toHaveText("Tăng khoảng 6,2 MB mỗi tháng. Giữ tốc độ này thì sau một năm khoảng 105 MB.");
  await expect(note(page)).toHaveText(`Ổ đĩa của máy chạy app còn trống 212 GB, đủ dùng hơn 2 năm nữa. Có 11 bản sao lưu chiếm 312 MB, mỗi bản to bằng dữ liệu app. ${LAG}`);

  await show(page, overview({ monthsLeft: 18 }));
  await expect(note(page)).toContainText("Ổ đĩa của máy chạy app còn trống 212 GB, đủ dùng khoảng 18 tháng nữa.");

  await show(page, overview({ monthsLeft: null, growth: growthOfMb(-2.3), backups: { files: 0, bytes: 0 } }));
  await expect(summary(page)).toHaveText(calm);
  await expect(growth(page)).toHaveText("Nhỏ đi khoảng 2,3 MB mỗi tháng.");
  await expect(note(page)).toHaveText(`Ổ đĩa của máy chạy app còn trống 212 GB. Chưa thấy bản sao lưu nào. ${LAG}`);

  await show(page, overview({ monthsLeft: null, growth: growthOfMb(0), backups: null }));
  await expect(summary(page)).toHaveText(calm);
  await expect(growth(page)).toHaveText("Gần như không đổi trong 30 ngày qua.");
  await expect(note(page)).toContainText("Chưa thấy bản sao lưu nào.");

  await show(page, overview({ monthsLeft: null, growth: null }));
  await expect(summary(page)).toHaveText(calm);
  await expect(growth(page)).toHaveText(NO_GROWTH);

  await show(page, overview({ disk: null, monthsLeft: null }));
  await expect(summary(page)).toHaveText("App đang lưu 30 MB");
  await expect(growth(page)).toHaveText("Tăng khoảng 6,2 MB mỗi tháng. Giữ tốc độ này thì sau một năm khoảng 105 MB.");
  await expect(note(page)).toContainText("Chưa đọc được ổ đĩa của máy chạy app, nên chưa biết còn đủ chỗ bao lâu.");

  const tight = { totalBytes: Math.round(4.2 * GB), growth: growthOfMb(410), disk: { freeBytes: 25 * GB, totalBytes: 256 * GB }, monthsLeft: 4, tight: true };
  await show(page, overview({ ...tight, ...withIdle(idleRow(2, PORTAL)) }));
  await expect(summary(page)).toHaveText("App đang lưu 4,2 GB, ổ đĩa chỉ còn đủ khoảng 4 tháng");
  await expect(growth(page)).toHaveText("Tăng khoảng 410 MB mỗi tháng. Tính cả 11 bản sao lưu, mỗi bản to bằng dữ liệu app, thì ổ đĩa vơi khoảng 4,8 GB mỗi tháng.");
  await expect(note(page)).toContainText("Ổ đĩa của máy chạy app còn trống 25 GB. Số tháng tính tới lúc chỉ còn 5 GB, mốc app bắt đầu nhắc. Dọn ổ đĩa đó, hoặc dừng quét board không ai mở để app tăng chậm lại.");
  await expect(note(page)).toContainText(LAG);

  await show(page, overview({ ...tight, monthsLeft: 0 }));
  await expect(summary(page)).toHaveText("App đang lưu 4,2 GB, ổ đĩa còn chưa đủ 1 tháng");

  await show(page, overview({ disk: { freeBytes: Math.round(3.1 * GB), totalBytes: 256 * GB }, monthsLeft: 0, tight: true }));
  await expect(summary(page)).toHaveText("Ổ đĩa của máy chạy app chỉ còn trống 3,1 GB");
  await expect(growth(page)).toHaveText("App đang lưu 30 MB, 11 bản sao lưu chiếm 312 MB. Nên dọn ổ đĩa đó trước: đầy thì app không lưu được gì nữa.");
  await expect(note(page)).toContainText("Tăng khoảng 6,2 MB mỗi tháng.");
});

// ---------------------------------------------------------------------------
// AC-11: loại dữ liệu
// ---------------------------------------------------------------------------

const KIND_COPY = [
  ["issue_content", "Nội dung issue", "Bản gốc của issue và bình luận"],
  ["issue_translation", "Bản dịch", "Bản tiếng Việt đang hiện"],
  ["translation_cache", "Bản dịch lưu sẵn", "Để không phải dịch lại nội dung giống nhau"],
  ["personal", "Dữ liệu cá nhân", "Todo, worklog, memo Slack của từng người"],
  ["other", "Khác", "Danh sách board và issue, tài khoản, cài đặt, tin nhắn, số đo của khu Vận hành"],
  ["free", "Chỗ trống trong file", "App dùng lại cho dữ liệu mới, không cần dọn. Xoá dữ liệu thì phần này tăng, file không nhỏ lại."],
] as const;

test("AC-11 Dữ liệu nào chiếm chỗ: đủ sáu hàng từ dữ liệu thật, chỗ trống ở cuối", async ({ page }) => {
  await openData(page);

  await expect(page.getByRole("heading", { level: 2, name: "Dữ liệu nào chiếm chỗ", exact: true })).toBeVisible();
  await expect(kinds(page)).toHaveCount(6);
  const ids = await attributes(page, "data-kind", "data-kind");
  expect([...ids].sort()).toEqual(KIND_COPY.map(([id]) => id).sort());
  expect(ids.at(-1)).toBe("free");
  for (const [id, name, description] of KIND_COPY) {
    await expect(kind(page, id)).toContainText(name);
    await expect(kind(page, id)).toContainText(description);
  }
  await expect(page.getByTestId("data-kinds-empty")).toHaveCount(0);
});

test("AC-11 Dữ liệu nào chiếm chỗ: gộp Khác, loại lớn trước, cỡ và phần trăm; không đo được từng loại thì nói rõ", async ({ page }) => {
  await show(page, overview({ totalBytes: 100 * MB }));
  await expect.poll(() => attributes(page, "data-kind", "data-kind"), T10).toEqual(["issue_content", "translation_cache", "personal", "other", "issue_translation", "free"]);
  for (const [id, mb] of [["issue_content", 30], ["translation_cache", 18], ["personal", 13], ["other", 11], ["issue_translation", 10], ["free", 18]] as const) {
    await expect(kind(page, id)).toContainText(`${mb} MB`);
    await expect(kind(page, id)).toContainText(`${mb}%`);
  }

  await show(page, overview({ kinds: null }));
  await expect(page.getByTestId("data-kinds-empty")).toHaveText("Chưa xem được từng loại: máy chạy app cần Node 22.16 trở lên. Tổng ở đầu trang vẫn đúng.");
  await expect(kinds(page)).toHaveCount(0);
  await expect(summary(page)).toHaveText("App đang lưu 30 MB, chưa cần lo về dung lượng");
});

// ---------------------------------------------------------------------------
// AC-11: bảng board không ai mở
// ---------------------------------------------------------------------------

test("AC-11 Board không ai mở: chưa ghi được lần mở nào thì nói rõ", async ({ page }) => {
  await openData(page);

  await expect(idleHeading(page)).toBeVisible();
  await expect(empty(page)).toHaveAttribute("data-reason", "not_started");
  await expect(empty(page)).toHaveText(EMPTY_NOT_STARTED);
  await expect(page.getByTestId("data-idle")).toHaveCount(0);
});

test("AC-11 Board không ai mở: đếm chưa đủ 30 ngày thì nói ngày sẽ đủ", async ({ page, context, harness, baseURL }) => {
  await openedOn(page, harness, context, baseURL!, 10, 1);
  await clockTo(harness, context, baseURL!, "17:20");
  await openData(page);

  await expect(empty(page)).toHaveAttribute("data-reason", "counting");
  await expect(empty(page)).toHaveText(EMPTY_COUNTING);
  await expect(rows(page)).toHaveCount(0);
});

test("AC-11 Board không ai mở: đã đếm đủ mà không có board nào", async ({ page, context, harness, baseURL }) => {
  await openedOn(page, harness, context, baseURL!, 40, 1);
  await openedOn(page, harness, context, baseURL!, 1, 1);
  await clockTo(harness, context, baseURL!, "17:20");
  await openData(page);

  await expect(empty(page)).toHaveAttribute("data-reason", "none");
  await expect(empty(page)).toHaveText(EMPTY_NONE);
  await expect(rows(page)).toHaveCount(0);
});

test("AC-11 Board không ai mở: bảng từ dữ liệu thật, board lâu không mở nhất trước", async ({ page, context, harness, baseURL }) => {
  await givenIdle(page, harness, context, baseURL!);
  await openData(page);

  await expect(idleHeading(page)).toBeVisible();
  await expect(dataPage(page)).toContainText(LEAD);
  for (const name of ["Board", "Lần mở cuối", "Đang giữ", "Đã dịch 30 ngày qua", "Ai đang xem được", "Thao tác"]) {
    await expect(page.getByTestId("data-idle").getByRole("columnheader", { name, exact: true })).toBeVisible();
  }
  await expect.poll(() => attributes(page, "data-idle-board", "data-seq"), T10).toEqual(["2", "3"]);

  const portal = row(page, 2);
  for (const text of [PORTAL, "22/11", "38 ngày trước", "3 issue", `${AN}, ${BINH}`]) await expect(portal).toContainText(text);
  await expect(portal).toContainText(/\d[\d,]* ?(B|KB|MB) chữ/);
  await expect(portal).toContainText("6 mục");
  await expect(portal.getByTestId("data-idle-remove")).toHaveAccessibleName(`Gỡ board ${PORTAL}`);

  const stock = row(page, 3);
  for (const text of ["Chưa ai mở từ 25/11", "35 ngày", "1 issue", "Chỉ admin"]) await expect(stock).toContainText(text);
  await expect(stock).not.toContainText("chưa từng");
  await expect(stock.locator('[lang="ja"]').filter({ hasText: STOCK }).first()).toBeVisible();

  await expect(page.getByTestId("data-idle-note")).toHaveText(COST_NOTE);
  await expect(empty(page)).toHaveCount(0);
});

test("AC-11 Board không ai mở: số lớn hiện đúng, board khai trong file cấu hình không có nút gỡ", async ({ page }) => {
  await show(page, overview(withIdle(
    idleRow(2, PORTAL),
    idleRow(3, STOCK, { removable: false, lastOpenedOn: null, idleDays: 35, members: [] }),
  )));

  for (const text of ["17/08", "38 ngày trước", "148 issue", "3,4 MB chữ", "96 mục", `${AN}, ${BINH}`]) await expect(row(page, 2)).toContainText(text);
  await expect(row(page, 2).getByTestId("data-idle-remove")).toHaveText("Gỡ board");
  await expect(row(page, 2).getByTestId("data-config-note")).toHaveCount(0);

  for (const text of ["Chưa ai mở từ 20/08", "35 ngày", "Chỉ admin"]) await expect(row(page, 3)).toContainText(text);
  await expect(row(page, 3).getByTestId("data-config-note")).toHaveText("Gỡ trong file cấu hình");
  await expect(row(page, 3).getByTestId("data-idle-remove")).toHaveCount(0);
});

test("AC-11 Trang Dữ liệu màn hẹp 480px: đọc được mọi khối, không tràn ngang", async ({ page, context, harness, baseURL }) => {
  await givenIdle(page, harness, context, baseURL!);
  await page.setViewportSize({ width: 480, height: 800 });
  await openData(page);

  await expect(kinds(page)).toHaveCount(6);
  await expect(row(page, 2)).toContainText("3 issue");
  await expect(row(page, 2).getByTestId("data-idle-remove")).toBeVisible();
  await expect.poll(() => overflow(page)).toBeLessThanOrEqual(0);
});

// ---------------------------------------------------------------------------
// AC-12: web báo board nào được mở
// ---------------------------------------------------------------------------

test("AC-12 Hàng đợi, Tình trạng, Project không phải là mở board; Inbox thì board đang xem có dấu", async ({ page, context, harness, baseURL }) => {
  await givenAllIdle(page, harness, context, baseURL!);
  const sent = trackSignals(page);
  const plain = { tool: TRANSLATOR };

  await page.goto("/queue");
  await expect(page.getByTestId("queue-page")).toBeVisible(T10);
  await expectSignals(sent, [plain]);
  await page.getByTestId("nav-status").click();
  await expect(page.getByTestId("status-page")).toBeVisible(T10);
  await expectSignals(sent, [plain, plain]);
  await page.goto("/projects");
  await expect(page.getByTestId("project-switch-page")).toBeVisible(T10);
  await expectSignals(sent, [plain, plain, plain]);
  await expectIdle(page, [1, 2, 3]);

  await page.goto("/");
  await expectIdle(page, [2, 3]);
  await expectSignals(sent, [plain, plain, plain, { tool: TRANSLATOR, board: "viewing" }]);
});

test("AC-12 Đổi board ở sidebar và mở Backlog của board khác thì board đó có dấu, không thêm request", async ({ page, context, harness, baseURL }) => {
  await givenAllIdle(page, harness, context, baseURL!);
  const sent = trackSignals(page);

  await page.goto("/");
  await expectIdle(page, [2, 3]);

  await page.getByTestId("sidebar-project").click();
  await expect(page.getByTestId("project-switch-page")).toBeVisible(T10);
  await page.locator('[data-testid="viewing-project-option"][data-seq="2"]').click();
  await expect(page.getByTestId("project-switch-page")).toHaveCount(0, T10);
  await expectIdle(page, [3]);
  await expect.poll(() => sent.length, T10).toBe(3);

  await page.goto("/backlog?project=3");
  await expect(page.getByTestId("backlog-page")).toBeVisible(T10);
  await expectIdle(page, []);
  await expect.poll(() => sent.length, T10).toBe(4);
});

test("AC-12 Mở một issue thì board của issue có dấu; ở màn Hàng đợi chỉ gửi issue", async ({ page, context, harness, baseURL }) => {
  await givenAllIdle(page, harness, context, baseURL!);
  const sent = trackSignals(page);

  await page.goto("/issues/I_S_1");
  await expectIdle(page, [1, 2]);
  await expectSignals(sent, [{ tool: TRANSLATOR, issue: "I_S_1" }]);

  await page.goto("/queue?issue=I_P_1");
  await expectIdle(page, [1]);
  await expectSignals(sent, [{ tool: TRANSLATOR, issue: "I_S_1" }, { tool: TRANSLATOR, issue: "I_P_1" }]);
});

test("AC-12 Inbox và Backlog đang mở khung đọc thì gửi cả board lẫn issue", async ({ page, context, harness, baseURL }) => {
  await givenAllIdle(page, harness, context, baseURL!);
  const sent = trackSignals(page);
  const inbox = { tool: TRANSLATOR, board: "viewing" };

  await page.goto("/");
  await expectIdle(page, [2, 3]);
  await page.getByTestId("inbox-search-input").fill("https://ghes.example/acme/web/issues/31");
  await page.getByTestId("open-issue-url-submit").click();
  await expect(page.getByTestId("issue-panel")).toBeVisible(T10);
  await expectIdle(page, [2]);
  await expectSignals(sent, [inbox, { ...inbox, issue: "I_S_1" }]);

  // Dấu của Bảng chính đã có từ Inbox; chuyển sang Backlog rồi mở một issue của nó vẫn gửi đủ hai trường.
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("issue-panel")).toHaveCount(0);
  await page.getByTestId("nav-backlog").click();
  await expect(page.getByTestId("backlog-page")).toBeVisible(T10);
  await page.locator('[data-testid="backlog-row"][data-issue-id="I_M_1"]').getByTestId("backlog-row-title").click();
  await expect(page.getByTestId("issue-panel")).toBeVisible(T10);
  await expect.poll(() => sent.length, T10).toBe(4);
  expect(sent[3]).toEqual({ ...inbox, issue: "I_M_1" });
});

test("AC-12 Issue có id dài hơn 150 ký tự thì bỏ trường issue, board vẫn được báo và lượt mở không mất", async ({ page, context, harness, baseURL }) => {
  await givenAllIdle(page, harness, context, baseURL!);
  const sent = trackSignals(page);

  await page.goto(`/?issue=${"I".repeat(160)}`);
  await expectIdle(page, [2, 3]);
  await expectSignals(sent, [{ tool: TRANSLATOR, board: "viewing" }]);
});

// ---------------------------------------------------------------------------
// AC-13: gỡ board từ trang
// ---------------------------------------------------------------------------

test("AC-13 Gỡ board từ trang: hộp nói số issue sẽ xoá và tên người mất quyền; gỡ xong board biến khỏi danh sách", async ({ page, context, harness, baseURL }) => {
  await givenIdle(page, harness, context, baseURL!);
  let reads = 0;
  page.on("request", (r) => {
    if (r.method() === "GET" && new URL(r.url()).pathname === "/api/admin/data") reads += 1;
  });
  await openData(page);
  const remove = row(page, 2).getByRole("button", { name: `Gỡ board ${PORTAL}`, exact: true });

  await remove.click();
  await expect(confirmBox(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(page.getByTestId("project-remove-cancel")).toBeFocused();
  await expect(page.getByTestId("project-remove-purge")).toHaveAttribute("data-count", "3");
  await expect(page.getByTestId("project-remove-keep")).toHaveAttribute("data-count", "2");
  await expect(page.getByTestId("project-remove-members")).toHaveText(`2 member mất quyền xem board này: ${AN}, ${BINH}.`);
  await expect(page.getByTestId("project-remove-irreversible")).toContainText(IRREVERSIBLE_BODY);
  await expect(confirmBox(page).getByText(REMOVE_PAUSE_HINT, { exact: true })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(confirmBox(page)).toHaveCount(0);
  await expect(remove).toBeFocused();

  await remove.click();
  await expect(confirmBox(page)).toHaveAttribute("data-state", "ready", T10);
  const before = reads;
  await page.getByTestId("project-remove-submit").click();
  await expect(confirmBox(page)).toHaveCount(0, T10);
  await expect(row(page, 2)).toHaveCount(0, T10);
  await expect(row(page, 3)).toBeVisible();
  await expect(removed(page)).toHaveText(`Đã gỡ board ${PORTAL}: xoá 3 issue, giữ 2 issue còn trên board khác.`);
  await expect(removed(page)).toHaveAttribute("role", "status");
  await expect(idleHeading(page)).toBeFocused();
  expect(reads - before, "tải lại trang một lần").toBe(1);
});

test("AC-13 Gỡ board từ trang: gỡ lỗi thì hộp vẫn mở và nói lỗi, board còn nguyên", async ({ page, context, harness, baseURL }) => {
  await givenIdle(page, harness, context, baseURL!);
  await openData(page);
  await page.route("**/api/projects/2", (route) => (route.request().method() === "DELETE" ? route.fulfill(json({ error: "internal" }, 500)) : route.continue()));

  await row(page, 2).getByTestId("data-idle-remove").click();
  await expect(confirmBox(page)).toHaveAttribute("data-state", "ready", T10);
  await page.getByTestId("project-remove-submit").click();
  const error = page.getByTestId("project-remove-error");
  await expect(error).toHaveText("Không gỡ được board, hãy thử lại.", T10);
  await expect(error).toHaveAttribute("role", "alert");
  await expect(confirmBox(page)).toBeVisible();
  await expect(page.getByTestId("project-remove-submit")).toBeFocused();

  await page.getByTestId("project-remove-cancel").click();
  await expect(row(page, 2)).toBeVisible();
  await expect(removed(page)).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// AC-14: trang Cần xử lý và trang Tốc độ
// ---------------------------------------------------------------------------

const attentionItem = (page: Page) => page.locator('[data-testid="attention-item"][data-kind="idle_board"]');

async function expectAttention(page: Page, row: { title: string; todo: string; why: string }) {
  const item = attentionItem(page);
  await expect(item.getByTestId("attention-item-title")).toHaveText(row.title, T10);
  await expect(item.getByTestId("attention-item-todo")).toHaveText(row.todo);
  await expect(item.getByTestId("attention-item-why")).toHaveText(row.why);
  await expect(item.getByTestId("attention-link")).toHaveText(["Mở trang Dữ liệu"]);
  await expect(item.getByTestId("attention-link")).toHaveAttribute("href", "/admin/data");
}

test("AC-14 Trang Cần xử lý có dòng để biết dẫn sang trang Dữ liệu, số ở menu không đổi", async ({ page, context, harness, baseURL }) => {
  await givenIdle(page, harness, context, baseURL!);
  await page.goto("/admin/attention");

  await expectAttention(page, {
    title: `2 board không ai mở quá 30 ngày: ${PORTAL}, ${STOCK}`,
    todo: "App vẫn quét và dịch các board này. Không cần nữa thì tạm dừng quét hoặc gỡ.",
    why: `Lần mở cuối: ${PORTAL} 38 ngày trước; ${STOCK} chưa ai mở trong 35 ngày qua.`,
  });
  await expect(page.locator('[data-testid="attention-group"][data-level="info"]').locator('[data-kind="idle_board"]')).toBeVisible();
  await expect(page.getByTestId("nav-attention-alert")).toHaveCount(0);

  await attentionItem(page).getByTestId("attention-link").click();
  await expect(page).toHaveURL(/\/admin\/data$/, T10);
  await expect(rows(page)).toHaveCount(2, T10);
});

test("AC-14 Trang Cần xử lý: một board, và quá ba board", async ({ page }) => {
  const board = (seq: number, title: string, idleDays: number, lastOpenedOn: string | null = "2026-11-22") => ({ seq, title, owner: "fake", number: seq, lastOpenedOn, idleDays });
  const givenBoardsInView = async (boards: unknown[]) => {
    const view = { today: "2026-12-30", checkedAt: at("17:20"), count: 0, severe: 0, items: [{ id: "idle_board", kind: "idle_board", level: "info", idleAfterDays: 30, boards }] };
    await page.unroute("**/api/admin/attention");
    await page.route("**/api/admin/attention", (route) => route.fulfill(json(view)));
    await page.goto("/admin/attention");
  };

  await givenBoardsInView([board(2, PORTAL, 38)]);
  await expectAttention(page, {
    title: `Board ${PORTAL} không ai mở quá 30 ngày`,
    todo: "App vẫn quét và dịch board này. Không cần nữa thì tạm dừng quét hoặc gỡ.",
    why: `Lần mở cuối: ${PORTAL} 38 ngày trước.`,
  });

  await givenBoardsInView([board(2, PORTAL, 38), board(3, STOCK, 37), board(4, "経費精算", 36), board(5, "Kho cũ", 35), board(6, "Demo", 34)]);
  await expect(attentionItem(page).getByTestId("attention-item-title")).toHaveText(`5 board không ai mở quá 30 ngày: ${PORTAL}, ${STOCK}, 経費精算 và 2 board khác`, T10);
});

test("AC-14 Trang Tốc độ nói bao nhiêu bản dịch đang chờ là của board không ai mở", async ({ page, context, harness, baseURL }) => {
  await givenIdle(page, harness, context, baseURL!);
  await clockTo(harness, context, baseURL!, "16:58");
  await seedBoards(harness, {
    main: [...LOADED.main, ...range("I_NM", 100, 3)],
    portal: [...LOADED.portal, ...range("I_NP", 200, 4)],
    stock: [...LOADED.stock, ...range("I_NS", 300, 2)],
  });
  await harness.runPoll();
  await clockTo(harness, context, baseURL!, "17:20");
  await page.goto("/admin/speed");

  await expect(page.getByTestId("speed-idle-boards")).toContainText(
    `6 trong 9 là của board không ai mở: ${PORTAL} (4), ${STOCK} (2). Tạm dừng quét các board đó thì hàng đợi ngắn lại.`,
    T10,
  );
  await expect(page.getByRole("link", { name: "Mở Hàng đợi dịch", exact: true })).toBeVisible();
  const link = page.getByTestId("speed-data-link");
  await expect(link).toHaveText("Mở trang Dữ liệu");
  await expect(link).toHaveAttribute("href", "/admin/data");

  // Chờ chưa quá ngưỡng thì không nhắc.
  await clockTo(harness, context, baseURL!, "17:00");
  await page.reload();
  await expect(page.getByTestId("speed-summary")).toBeVisible(T10);
  await expect(page.getByTestId("speed-idle-boards")).toHaveCount(0);
  await expect(page.getByTestId("speed-data-link")).toHaveCount(0);

  await clockTo(harness, context, baseURL!, "17:20");
  await page.reload();
  await page.getByTestId("speed-data-link").click();
  await expect(page).toHaveURL(/\/admin\/data$/, T10);
  await expect(rows(page)).toHaveCount(2, T10);
});
