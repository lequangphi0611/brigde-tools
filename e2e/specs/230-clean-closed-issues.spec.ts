// @story: 230
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { BrowserContext, Locator, Page } from "@playwright/test";

/**
 * Khối "Tự dọn dữ liệu cũ" ở trang Dữ liệu (AC-12) và trang issue đã dọn (AC-13), phần f; kèm phần thấy được của AC-2, AC-3, AC-8.
 * Hai cách dựng Given:
 * - Dữ liệu thật: GitHub giả, đồng hồ, dịch và một lượt dọn qua harness; bật, Ghim, Quan tâm qua đúng API thật (method của harness).
 * - Chỉ chặn response cho biến thể khó dựng (nghìn issue, đủ bảy lý do giữ, đang dọn, `includesCache: false`, lỗi mạng, request đang
 *   gửi), đúng dạng ở mục "Hợp đồng API". App fake không tự dọn.
 */
test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

const T10 = { timeout: 10_000 };
const ADMIN = "fake-user";
const MEMBER = "dong-nghiep";
const PASSWORD = "mat-khau-thanh-vien-230";
const KB = 1024;
const MB = 1024 ** 2;

const SEEDED_AT = "2026-06-01T03:00:00Z";
const CLOSED_OLD_AT = "2026-06-02T03:00:00Z";
const CLOSED_MID_AT = "2026-07-15T03:00:00Z";
const CLOSED_NEW_AT = "2026-08-21T03:00:00Z";
const COMMENTED_AT = "2026-09-01T03:00:00Z";
/** 09:14 ngày 10/09 giờ VN. */
const NOW = "2026-09-10T02:14:00Z";

// ---- Copy (mục UI của spec) ----

const OFF_STATE = "App giữ mọi nội dung, kể cả của issue đã đóng từ lâu.";
const OFF_EXPLAIN =
  "Bật thì app bỏ nội dung và bản dịch của issue đã đóng lâu mà không ai còn cần, cùng phần Bản dịch lưu sẵn đã cũ. Tiêu đề và link vẫn còn; cần lại thì tải từ GitHub.";
const RULE = (days: number) => `Dọn issue đã đóng đủ ${days} ngày và bản dịch lưu sẵn đã đủ ${days} ngày, mỗi ngày một lượt.`;
const HINT_OFF = "Từ 14 đến 365. Xem trước chưa xoá gì.";
const HINT_ON = "Từ 14 đến 365. Giảm thì phải xem trước, tăng thì đổi ngay.";
const BAD_DAYS = "Nhập số nguyên từ 14 đến 365.";
const SAVE_ERROR = "Chưa lưu được. Kiểm tra app còn chạy trên máy admin rồi thử lại.";
const CLEANED_LINE = (n: string) => `Hiện có ${n} issue chỉ còn tiêu đề và link; ai cần đọc lại thì mở issue, bấm Tải lại.`;
const DELETES = (days: number) => [
  `Mô tả gốc của issue đã đóng đủ ${days} ngày`,
  "Mọi bình luận của các issue đó",
  "Bản dịch của mô tả và bình luận",
  "Việc dịch cũ đang lỗi của các issue đó",
  `Bản dịch lưu sẵn đã đủ ${days} ngày: bản để dành cho khỏi dịch lại, không phải bản đang đọc`,
];
const KEEPS = [
  "Tiêu đề và bản dịch tiêu đề, link GitHub, label, người được giao, trạng thái của issue",
  "Dấu đã đọc, Ghim, Quan tâm của mọi người",
  "Todo, worklog, bộ rule, memo Slack",
];
const AFTER = [
  "App dọn ngay, rồi mỗi ngày một lượt cho tới khi bạn tắt.",
  "Cần đọc lại thì mở issue, bấm Tải lại. Bình luận đã bị xoá trên GitHub thì mất hẳn.",
  "Dịch lại thì tốn lượt AI: khi có người tải lại rồi bấm Dịch ngay (key của họ, không có thì key chung), hoặc khi issue được mở lại và app tự dịch (key chung). Đổi quy tắc đóng làm nhiều issue mở lại cùng lúc thì tốn nhất.",
  "File dữ liệu không nhỏ lại ngay, chỗ trống để dành cho dữ liệu mới. Các bản sao lưu đã có vẫn giữ nội dung cũ tới khi bị thay.",
];
const LIST_HELP = "Đóng lâu nhất ở trước. Muốn giữ issue nào thì mở nó ra, bấm Ghim rồi xem trước lại.";
const CLEANED_BODY = "Issue này đóng đã lâu nên app chỉ giữ tiêu đề và link. Bấm Tải lại để lấy mô tả và bình luận từ GitHub.";
const UNAVAILABLE_TITLE = "Không lấy lại được nội dung";
const UNAVAILABLE_BODY =
  "GitHub không cho đọc issue này nữa: có thể issue đã bị xoá, chuyển sang repo khác, hoặc app mất quyền đọc. App chỉ còn tiêu đề và link.";

// ---------------------------------------------------------------------------
// Given: dữ liệu thật
// ---------------------------------------------------------------------------

async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}
/** Đặt đồng hồ app và đăng nhập lại admin (phiên tạo ở giờ khác có thể đã hết hạn). */
async function clockTo(harness: Harness, context: BrowserContext, baseURL: string, iso: string) {
  await harness.setClock(iso);
  await actAs(harness, context, baseURL, ADMIN);
}

const TITLES = {
  I_OLD: "ログイン画面が崩れる",
  I_MID: "請求書のPDFが出力できない",
  I_NEW: "検索結果の並び順がおかしい",
  I_PIN: "通知メールが二重に届く",
  I_INT: "CSV取込で文字化けする",
  I_UPD: "権限設定が保存されない",
} as const;
type Id = keyof typeof TITLES;
const NUMBERS: Record<Id, number> = { I_OLD: 11, I_MID: 12, I_NEW: 13, I_PIN: 14, I_INT: 15, I_UPD: 16 };
const url = (id: Id) => `https://ghes.example/acme/web/issues/${NUMBERS[id]}`;
const bodyOf = (id: Id) => `${TITLES[id]}。再現手順を確認してください。`;
const commentOf = (id: Id) => `${TITLES[id]}の件、こちらでも再現しました。`;

function issue(id: Id, over: Partial<SeedIssue> = {}): SeedIssue {
  return {
    nodeId: id,
    repo: "acme/web",
    number: NUMBERS[id],
    url: url(id),
    title: TITLES[id],
    body: bodyOf(id),
    assignees: [],
    updatedAt: SEEDED_AT,
    comments: [{ nodeId: `C_${id}`, author: "tanaka", body: commentOf(id), createdAt: SEEDED_AT, updatedAt: SEEDED_AT }],
    ...over,
  };
}
const closedAt = (id: Id, at: string, over: Partial<SeedIssue> = {}) => issue(id, { state: "CLOSED", updatedAt: at, ...over });

/** Issue đang mở lúc 01/06, đã quét và dịch. */
async function seedTranslated(harness: Harness, context: BrowserContext, baseURL: string, ids: readonly Id[]) {
  await clockTo(harness, context, baseURL, SEEDED_AT);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues(ids.map((id) => issue(id)));
  await harness.runPoll();
  await harness.runTranslation();
}

/**
 * Lúc 10/09 09:14: I_OLD đóng từ 02/06, I_MID từ 15/07, I_NEW từ 21/08 (chưa đủ 30 ngày); I_PIN (Ghim), I_INT (Quan tâm),
 * I_UPD (GitHub đổi ngày 01/09) đóng từ 02/06 mà được giữ. Xem trước 30 ngày: I_OLD, I_MID.
 */
async function givenClosed(harness: Harness, context: BrowserContext, baseURL: string, atNow: { mid?: Partial<SeedIssue> } = {}) {
  await seedTranslated(harness, context, baseURL, ["I_OLD", "I_MID", "I_NEW", "I_PIN", "I_INT", "I_UPD"]);
  const oldOnes = [closedAt("I_OLD", CLOSED_OLD_AT), closedAt("I_PIN", CLOSED_OLD_AT), closedAt("I_INT", CLOSED_OLD_AT)];
  await clockTo(harness, context, baseURL, CLOSED_OLD_AT);
  await harness.seedIssues([...oldOnes, closedAt("I_UPD", CLOSED_OLD_AT), issue("I_MID"), issue("I_NEW")]);
  await harness.runPoll();
  await clockTo(harness, context, baseURL, CLOSED_MID_AT);
  await harness.seedIssues([...oldOnes, closedAt("I_UPD", CLOSED_OLD_AT), closedAt("I_MID", CLOSED_MID_AT), issue("I_NEW")]);
  await harness.runPoll();
  await clockTo(harness, context, baseURL, CLOSED_NEW_AT);
  await harness.seedIssues([...oldOnes, closedAt("I_UPD", CLOSED_OLD_AT), closedAt("I_MID", CLOSED_MID_AT), closedAt("I_NEW", CLOSED_NEW_AT)]);
  await harness.runPoll();
  await clockTo(harness, context, baseURL, NOW);
  await harness.seedIssues([...oldOnes, closedAt("I_UPD", COMMENTED_AT), closedAt("I_MID", CLOSED_MID_AT, atNow.mid), closedAt("I_NEW", CLOSED_NEW_AT)]);
  await harness.runPoll();
  await harness.pinIssue("I_PIN");
  await harness.markInterested("I_INT");
}

/** `givenClosed`, bật 30 ngày và chạy một lượt: I_OLD, I_MID đã dọn. */
async function givenCleaned(harness: Harness, context: BrowserContext, baseURL: string) {
  await givenClosed(harness, context, baseURL);
  await harness.enableIssueCleanup(30);
  const run = await harness.runIssueCleanup();
  expect(run?.cleaned, "Given: lượt dọn thật phải dọn I_OLD và I_MID").toBe(2);
}

// ---------------------------------------------------------------------------
// Given bằng response giả: đúng dạng ở "Hợp đồng API"
// ---------------------------------------------------------------------------

const VIEW_URL = /\/api\/issue-cleanup$/;
const PREVIEW_URL = /\/api\/issue-cleanup\/preview/;
const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

const rule = (over: Record<string, unknown> = {}) => ({ afterDays: 30, enabledAt: NOW, enabledBy: "quan-tri", includesCache: true, ...over });
const lastRun = (over: Record<string, unknown> = {}) => ({
  startedAt: "2026-09-24T02:02:00Z", finishedAt: "2026-09-24T02:03:00Z",
  cleaned: 12, bytes: 84 * KB, cacheEntries: 96, cacheBytes: 61 * KB, unconfirmed: 0, githubFailed: null, ...over,
});
const view = (over: Record<string, unknown> = {}) => ({
  rule: null as unknown, days: { min: 14, max: 365, suggested: 30 }, running: false, cleanedIssues: 0, lastRun: null as unknown, ...over,
});
const KEPT_NONE = { pinned: 0, interested: 0, unread: 0, involved: 0, updated: 0, used: 0, translating: 0 };
const previewIssue = (n: number) => ({
  id: `I_M_${n}`, repo: "acme/web", number: n, url: `https://ghes.example/acme/web/issues/${n}`,
  title: `ログイン画面が崩れる（${n}）`, titleTranslation: n % 2 === 0 ? null : `Màn hình đăng nhập bị vỡ (${n})`,
  closedSince: "2026-03-12T03:00:00Z", bytes: 2 * KB, askGitHub: false,
});
const preview = (over: Record<string, unknown> = {}) => ({
  afterDays: 30, previewId: "xem-1", issues: [previewIssue(1)], bytes: 2 * KB, cache: { entries: 0, bytes: 0 }, kept: KEPT_NONE, ...over,
});

/** Chặn `GET /api/issue-cleanup`; method khác đi tiếp. `body()` được gọi mỗi lần đọc. */
const mockView = (page: Page, body: () => unknown) =>
  page.route(VIEW_URL, (route) => (route.request().method() === "GET" ? route.fulfill(json(body())) : route.fallback()));
const mockPreview = (page: Page, body: unknown) => page.route(PREVIEW_URL, (route) => route.fulfill(json(body)));

function gate() {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  return { held, release };
}

// ---------------------------------------------------------------------------
// Màn hình
// ---------------------------------------------------------------------------

const block = (page: Page) => page.getByTestId("data-cleanup");
const state = (page: Page) => page.getByTestId("data-cleanup-state");
const run = (page: Page) => page.getByTestId("data-cleanup-last-run");
const days = (page: Page) => page.getByTestId("data-cleanup-days");
const daysError = (page: Page) => page.getByTestId("data-cleanup-days-error");
const submit = (page: Page) => page.getByTestId("data-cleanup-submit");
const off = (page: Page) => page.getByTestId("data-cleanup-off");
const result = (page: Page) => page.getByTestId("data-cleanup-result");
const blockHeading = (page: Page) => page.getByRole("heading", { level: 2, name: "Tự dọn dữ liệu cũ", exact: true });

const box = (page: Page) => page.getByTestId("cleanup-preview");
const part = (page: Page, name: string) => page.getByTestId(`cleanup-preview-${name}`);
const rows = (page: Page) => part(page, "issue");
const rowIds = (page: Page) => rows(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-id")));
const keptRows = (page: Page) => part(page, "kept-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-reason")));
const boxHeading = (page: Page, name: string) => box(page).getByRole("heading", { level: 2, name, exact: true });
const openList = (page: Page, count: string) => box(page).getByText(`Xem ${count} issue sẽ dọn`, { exact: true }).click();

const cleaned = (page: Page) => page.getByTestId("issue-cleaned");
const reload = (page: Page) => page.getByTestId("issue-reload");
const content = (page: Page, kind: string) => page.locator(`[data-testid="content"][data-kind="${kind}"]`);
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function openData(page: Page, now = NOW) {
  await page.clock.setFixedTime(now);
  await page.goto("/admin/data");
  await expect(page.getByTestId("data-summary")).toBeVisible(T10);
}
async function openBlock(page: Page, now = NOW) {
  await openData(page, now);
  await expect(state(page)).toBeVisible(T10);
}
async function openIssue(page: Page, id: string) {
  await page.clock.setFixedTime(NOW);
  await page.goto(`/issues/${id}`);
}

// ---------------------------------------------------------------------------
// AC-12: khối
// ---------------------------------------------------------------------------

test("AC-12 Khối Tự dọn đang tắt: nói app giữ mọi thứ, gợi ý 30 ngày, nằm sau các khối board", async ({ page, context, harness, baseURL }) => {
  await clockTo(harness, context, baseURL!, NOW);
  await openBlock(page);

  await expect(blockHeading(page)).toBeVisible();
  await expect(state(page)).toHaveAttribute("data-state", "off");
  await expect(state(page)).toContainText("Đang tắt");
  await expect(block(page)).toContainText(OFF_STATE);
  await expect(block(page)).toContainText(OFF_EXPLAIN);
  await expect(block(page).getByLabel("Số ngày")).toHaveValue("30");
  await expect(block(page)).toContainText(HINT_OFF);
  await expect(submit(page)).toHaveText("Xem trước");
  await expect(off(page)).toHaveCount(0);
  await expect(run(page)).toHaveCount(0);
  await expect(block(page)).not.toContainText("chỉ còn tiêu đề và link; ai cần");
  const afterIdle = await page
    .getByRole("heading", { level: 2, name: "Board không ai mở", exact: true })
    .evaluate((idle) => Boolean(idle.compareDocumentPosition(document.querySelector('[data-testid="data-cleanup"]')!) & Node.DOCUMENT_POSITION_FOLLOWING));
  expect(afterIdle, "khối Tự dọn đứng sau khối board").toBe(true);
});

test("AC-12 Khối Tự dọn: đang tải, tải lỗi rồi Thử lại", async ({ page }) => {
  const { held, release } = gate();
  let broken = true;
  await page.route(VIEW_URL, async (route) => {
    if (!broken) return route.fulfill(json(view()));
    await held;
    await route.fulfill(json({ error: "internal" }, 500));
  });
  await openData(page);
  await expect(page.getByTestId("data-cleanup-loading")).toHaveText("Đang tải cài đặt tự dọn…", T10);
  release();
  const error = page.getByTestId("data-cleanup-error");
  await expect(error).toContainText("Không tải được cài đặt tự dọn", T10);
  await expect(error).toContainText("Chưa biết tự dọn đang bật hay tắt. Kiểm tra app còn chạy trên máy admin rồi thử lại.");
  await expect(state(page)).toHaveCount(0);

  broken = false;
  await expect(page.getByTestId("data-cleanup-retry")).toHaveText("Thử lại");
  await page.getByTestId("data-cleanup-retry").click();
  await expect(state(page)).toHaveAttribute("data-state", "off", T10);
  await expect(error).toHaveCount(0);
});

test("AC-12 Bật từ khối rồi xem lượt gần nhất: ai bật, dọn được gì, còn bao nhiêu issue chỉ có tiêu đề", async ({ page, context, harness, baseURL }) => {
  await givenClosed(harness, context, baseURL!);
  await openBlock(page);
  await submit(page).click();
  await expect(box(page)).toHaveAttribute("data-kind", "enable", T10);
  await expect(part(page, "summary")).toContainText("2 issue");
  await part(page, "submit").click();

  await expect(box(page)).toHaveCount(0, T10);
  await expect(result(page)).toHaveText("Đã bật tự dọn với 30 ngày.");
  await expect(result(page)).toHaveRole("status");
  await expect(blockHeading(page)).toBeFocused();
  await expect(state(page)).toHaveAttribute("data-state", "on");
  await expect(state(page)).toContainText("Đang bật");
  await expect(block(page)).toContainText(RULE(30));
  await expect(page.getByTestId("data-cleanup-by")).toHaveText("fake-user đặt lúc 09:14 ngày 10/09.");
  await expect(run(page)).toHaveAttribute("data-result", "none");
  await expect(run(page)).toContainText("Chưa dọn lượt nào. Lượt đầu chạy trong khoảng một giờ tới.");
  await expect(block(page)).toContainText(HINT_ON);
  await expect(submit(page)).toHaveText("Đổi số ngày");
  await expect(off(page)).toHaveText("Tắt tự dọn");

  expect((await harness.runIssueCleanup())?.cleaned).toBe(2);
  await openBlock(page);
  await expect(run(page)).toHaveAttribute("data-result", "done", T10);
  await expect(run(page)).toContainText(/Lượt gần nhất lúc 09:14 ngày 10\/09: dọn 2 issue \([^()]+ chữ\) và \d+ đoạn trong Bản dịch lưu sẵn \([^()]+ chữ\)\./);
  await expect(page.getByTestId("data-cleanup-cleaned")).toHaveText(CLEANED_LINE("2"));
});

test("AC-12 Lượt gần nhất không có gì tới hạn", async ({ page, context, harness, baseURL }) => {
  await clockTo(harness, context, baseURL!, NOW);
  await harness.enableIssueCleanup(30);
  await harness.runIssueCleanup();
  await openBlock(page);

  await expect(run(page)).toHaveAttribute("data-result", "empty", T10);
  await expect(run(page)).toContainText("Lượt gần nhất lúc 09:14 ngày 10/09: không có gì tới hạn.");
});

test("AC-12 Lượt dở vì không hỏi được GitHub: nói đã dọn được gì và sẽ thử lại", async ({ page, context, harness, baseURL }) => {
  await givenClosed(harness, context, baseURL!, { mid: { onBoard: false } });
  await harness.enableIssueCleanup(30);
  await harness.failGitHub(1, "network");
  const done = await harness.runIssueCleanup();
  expect(done, "Given: lượt dở, đã dọn I_OLD").toMatchObject({ cleaned: 1, githubFailed: "network" });
  await openBlock(page);

  await expect(run(page)).toHaveAttribute("data-result", "partial", T10);
  await expect(block(page)).toContainText("Còn dở");
  await expect(run(page)).toContainText(
    /Lượt lúc 09:14 ngày 10\/09 chưa xong vì không hỏi được GitHub\. Đã dọn 1 issue \([^()]+ chữ\) và \d+ đoạn trong Bản dịch lưu sẵn \([^()]+ chữ\)\. Phần còn lại được giữ, khoảng một giờ sau app thử lại\. Lỗi mãi thì xem trang Tình trạng\./,
  );
  await expect(run(page).getByRole("link", { name: "trang Tình trạng" })).toHaveAttribute("href", "/status");
});

test("AC-12 Lượt gần nhất giữ lại issue vì GitHub báo đang mở", async ({ page, context, harness, baseURL }) => {
  await givenClosed(harness, context, baseURL!, { mid: { onBoard: false } });
  await harness.enableIssueCleanup(30);
  // Mở lại trên GitHub, app không còn quét nên chỉ biết khi hỏi.
  await harness.seedIssues([closedAt("I_OLD", CLOSED_OLD_AT), issue("I_MID", { onBoard: false, updatedAt: CLOSED_MID_AT })]);
  expect(await harness.runIssueCleanup(), "Given: GitHub nói I_MID đang mở").toMatchObject({ cleaned: 1, unconfirmed: 1 });
  await openBlock(page);

  await expect(run(page)).toHaveAttribute("data-result", "done", T10);
  await expect(run(page)).toContainText("Giữ lại 1 issue vì GitHub báo đang mở, vừa thay đổi, hoặc không đọc được.");
});

test("AC-12 Đang dọn: khối tự hỏi lại tới khi có kết quả, không tải lại số liệu cả trang", async ({ page }) => {
  let running = true;
  let dataReads = 0;
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/admin/data") dataReads += 1;
  });
  await mockView(page, () => view({ rule: rule(), running, lastRun: running ? null : lastRun(), cleanedIssues: running ? 0 : 1302 }));
  await openBlock(page, "2026-09-24T03:00:00Z");

  await expect(state(page)).toHaveAttribute("data-state", "running");
  await expect(state(page)).toContainText("Đang dọn");
  await expect(block(page)).toContainText(RULE(30));
  await expect(block(page)).toContainText("App đang dọn. Kết quả hiện ở đây khi xong.");
  await expect(run(page)).toHaveAttribute("data-result", "running");
  const before = dataReads;

  running = false;
  await expect(state(page)).toHaveAttribute("data-state", "on", T10);
  await expect(run(page)).toContainText("Lượt gần nhất lúc 09:02 ngày 24/09: dọn 12 issue (84 KB chữ) và 96 đoạn trong Bản dịch lưu sẵn (61 KB chữ).");
  await expect(page.getByTestId("data-cleanup-cleaned")).toHaveText(CLEANED_LINE("1.302"));
  await expect(page.getByTestId("data-cleanup-by")).toHaveText("quan-tri đặt lúc 09:14 ngày 10/09.");
  expect(dataReads, "không tải lại /api/admin/data").toBe(before);
});

test("AC-12 Người đặt không còn tài khoản, và vế bằng 0 thì bỏ", async ({ page }) => {
  await mockView(page, () => view({ rule: rule({ enabledBy: null }), lastRun: lastRun({ cacheEntries: 0, cacheBytes: 0 }) }));
  await openBlock(page, "2026-09-24T03:00:00Z");

  await expect(page.getByTestId("data-cleanup-by")).toHaveText("Đặt lúc 09:14 ngày 10/09.");
  await expect(run(page)).toContainText("Lượt gần nhất lúc 09:02 ngày 24/09: dọn 12 issue (84 KB chữ).");
  await expect(run(page)).not.toContainText("Bản dịch lưu sẵn");
});

// ---------------------------------------------------------------------------
// AC-12: hộp xem trước (AC-2, AC-3)
// ---------------------------------------------------------------------------

test("AC-12 Xem trước: nói sẽ mất gì, không đụng gì, vì sao giữ, mở được danh sách, chưa xoá gì", async ({ page, context, harness, baseURL }) => {
  await givenClosed(harness, context, baseURL!, { mid: { onBoard: false } });
  await openBlock(page);
  await submit(page).click();

  await expect(boxHeading(page, "Bật tự dọn với 30 ngày?")).toBeVisible(T10);
  await expect(part(page, "cancel")).toBeFocused();
  await expect(part(page, "summary")).toContainText(/Dọn ngay bây giờ: 2 issue \([^()]+ chữ\) và \d+ đoạn trong Bản dịch lưu sẵn \([^()]+ chữ\)\./);
  await expect(part(page, "ask-github")).toHaveText("Trong đó 1 issue app không còn quét: app hỏi lại GitHub trước khi dọn. Issue đã mở lại, vừa thay đổi hoặc không đọc được thì giữ.");
  for (const line of DELETES(30)) await expect(part(page, "deletes")).toContainText(line);
  for (const line of KEEPS) await expect(part(page, "keeps")).toContainText(line);
  for (const line of AFTER) await expect(part(page, "after")).toContainText(line);
  await expect(part(page, "kept")).toContainText("3 issue đã đóng đủ lâu nhưng được giữ");
  await expect.poll(() => keptRows(page).then((r) => [...r].sort()), T10).toEqual(["interested", "pinned", "updated"]);
  await expect(part(page, "submit")).toHaveText("Bật và dọn ngay");

  await expect(rows(page).first()).toBeHidden();
  await openList(page, "2");
  await expect(part(page, "list")).toContainText(LIST_HELP);
  await expect.poll(() => rowIds(page), T10).toEqual(["I_OLD", "I_MID"]);
  const first = rows(page).first();
  await expect(first).toContainText("acme/web#11");
  await expect(first).toContainText("Đóng 02/06/2026");
  await expect(first).not.toContainText("Hỏi lại GitHub");
  await expect(rows(page).nth(1)).toContainText("Hỏi lại GitHub");
  const link = first.getByRole("link", { name: `[vi] ${TITLES.I_OLD}` });
  await expect(link).toHaveAttribute("href", "/issues/I_OLD");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(part(page, "page")).toHaveCount(0);

  await page.keyboard.press("Escape");
  await expect(box(page)).toHaveCount(0);
  await expect(submit(page)).toBeFocused();
  await expect(state(page)).toHaveAttribute("data-state", "off");
  expect(await harness.issueCleanupRule(), "xem trước không bật gì").toBeNull();
  await openIssue(page, "I_OLD");
  await expect(content(page, "body")).toContainText(bodyOf("I_OLD"), T10);
  await expect(cleaned(page)).toHaveCount(0);
});

test("AC-12 Xem trước: đổi số ngày thì danh sách đổi theo", async ({ page, context, harness, baseURL }) => {
  await givenClosed(harness, context, baseURL!);
  await openBlock(page);

  for (const [value, ids] of [["14", ["I_OLD", "I_MID", "I_NEW"]], ["60", ["I_OLD"]]] as const) {
    await days(page).fill(value);
    await submit(page).click();
    await expect(boxHeading(page, `Bật tự dọn với ${value} ngày?`)).toBeVisible(T10);
    await openList(page, String(ids.length));
    await expect.poll(() => rowIds(page), T10).toEqual([...ids]);
    await part(page, "cancel").click();
    await expect(box(page)).toHaveCount(0);
    await expect(submit(page)).toBeFocused();
  }
});

test("AC-12 Xem trước: không có issue nào nhưng Bản dịch lưu sẵn đã có thứ để dọn, vẫn bật được", async ({ page, context, harness, baseURL }) => {
  await seedTranslated(harness, context, baseURL!, ["I_OLD", "I_MID"]);
  await clockTo(harness, context, baseURL!, NOW);
  await harness.runPoll();
  await openBlock(page);
  await submit(page).click();

  await expect(part(page, "summary")).toContainText(/Dọn ngay bây giờ: \d+ đoạn trong Bản dịch lưu sẵn \([^()]+ chữ\)\./, T10);
  await expect(part(page, "summary")).not.toContainText("chưa có gì để dọn");
  await expect(part(page, "no-issues")).toHaveText(
    "Chưa có issue nào cần dọn. App chỉ đếm ngày đóng từ lúc được cập nhật bản có tính năng này, nên trong 30 ngày đầu danh sách thường trống. Issue nào đủ ngày thì app tự dọn.",
  );
  await expect(part(page, "list")).toHaveCount(0);
  await expect(part(page, "kept")).toHaveCount(0);
  await part(page, "submit").click();
  await expect(state(page)).toHaveAttribute("data-state", "on", T10);
});

test("AC-12 Xem trước: chưa có gì để dọn", async ({ page, context, harness, baseURL }) => {
  await clockTo(harness, context, baseURL!, NOW);
  await openBlock(page);
  await submit(page).click();

  await expect(part(page, "summary")).toContainText("Bây giờ chưa có gì để dọn.", T10);
  await expect(part(page, "no-issues")).toContainText("Chưa có issue nào cần dọn.");
  await expect(part(page, "submit")).toBeEnabled();
});

test("AC-12 Xem trước: mọi issue đủ ngày đều đang được giữ", async ({ page, context, harness, baseURL }) => {
  await seedTranslated(harness, context, baseURL!, ["I_PIN"]);
  await clockTo(harness, context, baseURL!, CLOSED_OLD_AT);
  await harness.seedIssues([closedAt("I_PIN", CLOSED_OLD_AT)]);
  await harness.runPoll();
  await clockTo(harness, context, baseURL!, NOW);
  await harness.runPoll();
  await harness.pinIssue("I_PIN");
  await openBlock(page);
  await submit(page).click();

  await expect(part(page, "no-issues")).toHaveText("Không có issue nào bị dọn: 1 issue đã đóng đủ 30 ngày đều đang được giữ.", T10);
  await expect(part(page, "kept-row")).toContainText("Có người đang Ghim");
});

test("AC-12 Xem trước: bảy lý do giữ xếp giảm dần, lý do bằng 0 không hiện", async ({ page }) => {
  await mockView(page, () => view());
  await mockPreview(page, preview({ kept: { pinned: 7, interested: 21, unread: 2, involved: 40, updated: 18, used: 5, translating: 3 } }));
  await openBlock(page);
  await submit(page).click();

  await expect(part(page, "kept")).toContainText("96 issue đã đóng đủ lâu nhưng được giữ", T10);
  await expect.poll(() => keptRows(page), T10).toEqual(["involved", "interested", "updated", "pinned", "used", "translating", "unread"]);
  const row = (reason: string) => page.locator(`[data-testid="cleanup-preview-kept-row"][data-reason="${reason}"]`);
  const copy: Array<[string, string, number]> = [
    ["involved", "Có người được nhắc tên hoặc đã bình luận", 40],
    ["interested", "Có người bấm Quan tâm", 21],
    ["updated", "GitHub có thay đổi trong 30 ngày qua", 18],
    ["pinned", "Có người đang Ghim", 7],
    ["used", "Vừa được tải lại hoặc dịch trong 30 ngày qua", 5],
    ["translating", "Đang chờ dịch hoặc vừa dịch lỗi", 3],
    ["unread", "Có người đánh dấu chưa đọc", 2],
  ];
  for (const [reason, text, count] of copy) {
    await expect(row(reason)).toContainText(text);
    await expect(row(reason)).toContainText(String(count));
  }
  await expect(row("involved")).toContainText("Người đó bấm Bỏ quan tâm thì issue thôi được giữ.");

  await part(page, "cancel").click();
  await page.unroute(PREVIEW_URL);
  await mockPreview(page, preview({ kept: { ...KEPT_NONE, pinned: 1 } }));
  await days(page).fill("45");
  await submit(page).click();
  await expect.poll(() => keptRows(page), T10).toEqual(["pinned"]);
});

test("AC-12 Xem hết danh sách hàng nghìn issue qua nhiều trang", async ({ page }) => {
  await mockView(page, () => view());
  const issues = Array.from({ length: 1284 }, (_, i) => previewIssue(i + 1));
  await mockPreview(page, preview({ issues, bytes: Math.round(6.1 * MB), cache: { entries: 4180, bytes: Math.round(2.9 * MB) } }));
  await openBlock(page);
  await submit(page).click();

  await expect(part(page, "summary")).toContainText("Dọn ngay bây giờ: 1.284 issue (6,1 MB chữ) và 4.180 đoạn trong Bản dịch lưu sẵn (2,9 MB chữ).", T10);
  await openList(page, "1.284");
  await expect(rows(page)).toHaveCount(100);
  await expect(rows(page).first()).toHaveAttribute("data-id", "I_M_1");
  await expect(rows(page).first()).toContainText("Màn hình đăng nhập bị vỡ (1)");
  await expect(rows(page).nth(1).locator('[lang="ja"]')).toHaveText("ログイン画面が崩れる（2）");
  await expect(part(page, "list")).toContainText("trên 13");
  await expect(part(page, "prev")).toHaveAttribute("aria-disabled", "true");

  await part(page, "next").click();
  await expect(rows(page).first()).toHaveAttribute("data-id", "I_M_101");
  await expect(rows(page).first()).toBeInViewport();
  await expect(part(page, "next")).toBeFocused();
  await part(page, "prev").click();
  await expect(rows(page).first()).toHaveAttribute("data-id", "I_M_1");

  await part(page, "page").selectOption({ index: 12 });
  await expect(rows(page)).toHaveCount(84);
  await expect(rows(page).last()).toHaveAttribute("data-id", "I_M_1284");
  await expect(part(page, "next")).toHaveAttribute("aria-disabled", "true");
});

test("AC-12 Danh sách vừa đổi lúc xác nhận: hiện danh sách mới, không tự bật", async ({ page, context, harness, baseURL }) => {
  await givenClosed(harness, context, baseURL!);
  await openBlock(page);
  await submit(page).click();
  await openList(page, "2");
  await expect.poll(() => rowIds(page), T10).toEqual(["I_OLD", "I_MID"]);
  await harness.pinIssue("I_MID");

  await part(page, "submit").click();
  await expect(part(page, "changed")).toContainText("Danh sách vừa đổi, app chưa xoá gì", T10);
  await expect(part(page, "changed")).toContainText("Có issue hoặc bản dịch lưu sẵn đã khác so với lúc bạn xem. Dưới đây là danh sách mới; đúng ý thì bấm lại.");
  await expect(part(page, "summary")).toContainText("1 issue");
  await expect(boxHeading(page, "Bật tự dọn với 30 ngày?")).toBeFocused();
  await expect.poll(() => rows(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-id"))), T10).toEqual(["I_OLD"]);
  expect(await harness.issueCleanupRule(), "không tự bật").toBeNull();

  await part(page, "submit").click();
  await expect(box(page)).toHaveCount(0, T10);
  await expect(state(page)).toHaveAttribute("data-state", "on");
});

test("AC-12 Xem trước: đang tính thì Huỷ được, lỗi thì Thử lại", async ({ page }) => {
  await mockView(page, () => view());
  const { held, release } = gate();
  let broken = true;
  await page.route(PREVIEW_URL, async (route) => {
    if (!broken) return route.fulfill(json(preview()));
    await held;
    await route.fulfill(json({ error: "internal" }, 500));
  });
  await openBlock(page);
  await submit(page).click();

  await expect(part(page, "loading")).toHaveText("Đang tìm nội dung sẽ dọn… Chưa xoá gì.", T10);
  await expect(part(page, "cancel")).toBeFocused();
  release();
  await expect(part(page, "error")).toContainText("Không xem trước được", T10);
  await expect(part(page, "error")).toContainText("Chưa xoá gì. Kiểm tra app còn chạy trên máy admin rồi thử lại.");

  broken = false;
  await part(page, "retry").click();
  await expect(part(page, "summary")).toContainText("1 issue", T10);
  await expect(boxHeading(page, "Bật tự dọn với 30 ngày?")).toBeFocused();
});

test("AC-12 Xác nhận: đang lưu thì không đóng được, lưu lỗi thì báo trong hộp", async ({ page }) => {
  await mockView(page, () => view());
  await mockPreview(page, preview());
  const { held, release } = gate();
  const sent: unknown[] = [];
  await page.route(VIEW_URL, async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    sent.push(route.request().postDataJSON());
    await held;
    await route.fulfill(json({ error: "internal" }, 500));
  });
  await openBlock(page);
  await submit(page).click();
  await expect(part(page, "summary")).toBeVisible(T10);
  await part(page, "submit").click();

  await expect(part(page, "submit")).toHaveText("Đang lưu…");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(box(page)).toBeVisible();
  release();
  await expect(part(page, "submit-error")).toHaveText(SAVE_ERROR, T10);
  await expect(part(page, "submit-error")).toHaveRole("alert");
  await expect(part(page, "submit")).toBeFocused();
  expect(sent).toEqual([{ enabled: true, afterDays: 30, previewId: "xem-1" }]);
});

// ---------------------------------------------------------------------------
// AC-12: chỉnh số ngày và tắt (AC-3)
// ---------------------------------------------------------------------------

test("AC-12 Giảm số ngày phải xem trước, tăng thì đổi ngay", async ({ page, context, harness, baseURL }) => {
  await givenClosed(harness, context, baseURL!);
  await harness.enableIssueCleanup(60);
  await openBlock(page);
  await expect(days(page)).toHaveValue("60");

  await days(page).fill("30");
  await submit(page).click();
  await expect(box(page)).toHaveAttribute("data-kind", "lower", T10);
  await expect(boxHeading(page, "Đổi từ 60 xuống 30 ngày?")).toBeVisible();
  await expect(part(page, "submit")).toHaveText("Đổi và dọn ngay");
  await expect(part(page, "summary")).toContainText("2 issue");
  expect((await harness.issueCleanupRule())?.afterDays).toBe(60);
  await part(page, "submit").click();
  await expect(result(page)).toHaveText("Đã đổi sang 30 ngày.", T10);
  await expect(blockHeading(page)).toBeFocused();
  await expect(block(page)).toContainText(RULE(30));

  await days(page).fill("90");
  await submit(page).click();
  await expect(result(page)).toHaveText("Đã đổi sang 90 ngày.", T10);
  await expect(block(page)).toContainText(RULE(90));
  await expect(box(page)).toHaveCount(0);
  await expect(submit(page)).toBeFocused();
  expect((await harness.issueCleanupRule())?.afterDays).toBe(90);
});

test("AC-12 Tăng số ngày nhưng admin khác vừa tăng cao hơn: mở hộp xem trước", async ({ page, context, harness, baseURL }) => {
  await givenClosed(harness, context, baseURL!);
  await harness.enableIssueCleanup(30);
  await openBlock(page);
  await expect(days(page)).toHaveValue("30");
  await harness.enableIssueCleanup(90);

  await days(page).fill("60");
  await submit(page).click();
  await expect(box(page)).toHaveAttribute("data-kind", "lower", T10);
  await expect(part(page, "summary")).toBeVisible(T10);
  expect((await harness.issueCleanupRule())?.afterDays, "chưa đổi gì").toBe(90);
});

test("AC-12 Số ngày sai hoặc trùng số đang dùng", async ({ page, context, harness, baseURL }) => {
  await clockTo(harness, context, baseURL!, NOW);
  await harness.enableIssueCleanup(30);
  const writes: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "PUT" && new URL(r.url()).pathname === "/api/issue-cleanup") writes.push(r.postData() ?? "");
  });
  await openBlock(page);

  for (const value of ["13", "366", "30.5", "abc", ""]) {
    await days(page).fill(value);
    await submit(page).click();
    await expect(daysError(page), `giá trị "${value}"`).toHaveText(BAD_DAYS);
    await expect(days(page)).toBeFocused();
  }
  await days(page).fill("30");
  await submit(page).click();
  await expect(daysError(page)).toHaveText("Đang dùng 30 ngày. Nhập số khác để đổi.");
  await expect(days(page)).toBeFocused();
  await expect(box(page)).toHaveCount(0);
  expect(writes).toEqual([]);
});

test("AC-12 Tắt tự dọn: không hỏi lại, nội dung đã dọn không quay lại", async ({ page, context, harness, baseURL }) => {
  await givenCleaned(harness, context, baseURL!);
  await openBlock(page);
  await off(page).click();

  await expect(result(page)).toHaveText("Đã tắt tự dọn. Nội dung đã dọn không tự quay lại.", T10);
  await expect(blockHeading(page)).toBeFocused();
  await expect(state(page)).toHaveAttribute("data-state", "off");
  await expect(submit(page)).toHaveText("Xem trước");
  await expect(page.getByTestId("data-cleanup-cleaned")).toHaveText(CLEANED_LINE("2"));
  expect(await harness.issueCleanupRule()).toBeNull();
});

test("AC-12 Tắt: đang gửi, rồi lưu lỗi", async ({ page }) => {
  await mockView(page, () => view({ rule: rule() }));
  const { held, release } = gate();
  await page.route(VIEW_URL, async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    await held;
    await route.fulfill(json({ error: "internal" }, 500));
  });
  await openBlock(page);
  await off(page).click();

  await expect(off(page)).toHaveText("Đang tắt…");
  release();
  await expect(page.getByTestId("data-cleanup-save-error")).toHaveText(SAVE_ERROR, T10);
  await expect(state(page)).toHaveAttribute("data-state", "on");
});

test("AC-12 Bật từ trước khi dọn được Bản dịch lưu sẵn: xem trước lại rồi xác nhận", async ({ page }) => {
  let includesCache = false;
  const sent: unknown[] = [];
  await mockView(page, () => view({ rule: rule({ includesCache }) }));
  await page.route(VIEW_URL, async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    sent.push(route.request().postDataJSON());
    includesCache = true;
    await route.fulfill(json(view({ rule: rule() })));
  });
  await mockPreview(page, preview({ issues: [], bytes: 0, cache: { entries: 96, bytes: 61 * KB } }));
  await openBlock(page);

  const notice = page.getByTestId("data-cleanup-cache-notice");
  await expect(block(page)).toContainText("Dọn issue đã đóng đủ 30 ngày, mỗi ngày một lượt.");
  await expect(notice).toContainText("Bản dịch lưu sẵn chưa được dọn");
  await expect(notice).toContainText("Tự dọn được bật từ trước khi app dọn được phần này. Xem trước rồi xác nhận thì app dọn cả hai, vẫn với 30 ngày.");
  await page.getByTestId("data-cleanup-cache-preview").click();
  await expect(box(page)).toHaveAttribute("data-kind", "cache", T10);
  await expect(boxHeading(page, "Dọn cả Bản dịch lưu sẵn?")).toBeVisible();
  await expect(part(page, "summary")).toContainText("96 đoạn trong Bản dịch lưu sẵn (61 KB chữ)");
  await expect(part(page, "submit")).toHaveText("Xác nhận và dọn ngay");
  await part(page, "submit").click();

  await expect(result(page)).toHaveText("Đã gồm cả Bản dịch lưu sẵn.", T10);
  await expect(notice).toHaveCount(0);
  await expect(block(page)).toContainText(RULE(30));
  expect(sent).toEqual([{ enabled: true, afterDays: 30, previewId: "xem-1" }]);
});

test("AC-12 Màn hẹp 480: khối, hộp và danh sách không tràn ngang", async ({ page, context, harness, baseURL }) => {
  await page.setViewportSize({ width: 480, height: 900 });
  await givenClosed(harness, context, baseURL!, { mid: { onBoard: false } });
  await openBlock(page);
  await expect.poll(() => overflow(page), T10).toBeLessThanOrEqual(0);

  await submit(page).click();
  await openList(page, "2");
  await expect(rows(page)).toHaveCount(2);
  await expect.poll(() => box(page).evaluate((el) => el.scrollWidth - el.clientWidth), T10).toBeLessThanOrEqual(0);
  await expect.poll(() => overflow(page), T10).toBeLessThanOrEqual(0);
  await expect(part(page, "submit")).toBeInViewport();
});

test("AC-12 Trang Lỗi gọi tên lỗi không dọn được dữ liệu cũ", async ({ page, context, harness, baseURL }) => {
  await harness.createAccount({ username: MEMBER, password: PASSWORD, role: "member" });
  await clockTo(harness, context, baseURL!, NOW);
  await harness.seedErrors([{ username: MEMBER, tool: "translator", kind: "system", code: "cleanup_failed", source: "cleanup", at: NOW }]);
  await page.clock.setFixedTime(NOW);
  await page.goto(`/admin/errors/${await harness.userIdOf(MEMBER)}`);

  await expect(page.getByTestId("person-errors-page")).toContainText("App không dọn được dữ liệu cũ", T10);
});

// ---------------------------------------------------------------------------
// AC-13: trang issue đã dọn (AC-8)
// ---------------------------------------------------------------------------

async function expectCleaned(page: Page, scope: Page | Locator, id: Id) {
  await expect(cleaned(page)).toBeVisible(T10);
  await expect(cleaned(page)).toContainText("Đã đóng");
  await expect(cleaned(page)).toContainText("Nội dung đã được dọn ngày 10/09/2026");
  await expect(cleaned(page)).toContainText(CLEANED_BODY);
  await expect(reload(page)).toHaveText("Tải lại");
  await expect(scope.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLES[id]}`);
  await expect(scope.getByTestId("issue-title-ja")).toHaveText(TITLES[id]);
  await expect(scope.getByTestId("issue-github-link")).toHaveAttribute("href", url(id));
  await expect(page.getByTestId("issue-closed")).toHaveCount(0);
  await expect(page.getByTestId("translate-now")).toHaveCount(0);
  await expect(content(page, "body")).toHaveCount(0);
  await expect(content(page, "comment")).toHaveCount(0);
  await expect(page.getByText("Bản gốc tiếng Nhật")).toHaveCount(0);
}

test("AC-13 Issue đã dọn ở trang đầy đủ: Tải lại được bản gốc, rồi Dịch ngay, và không bị dọn lại", async ({ page, context, harness, baseURL }) => {
  await givenCleaned(harness, context, baseURL!);
  await openIssue(page, "I_OLD");
  await expectCleaned(page, page, "I_OLD");
  const toasts = await harness.toasts();

  await reload(page).click();
  const done = page.getByTestId("issue-reload-done");
  await expect(done).toContainText("Đã tải lại từ GitHub.", T10);
  await expect(done).toContainText("Bản dịch cũ không còn; cần tiếng Việt thì bấm Dịch ngay.");
  await expect(page.locator("h1#issue-panel-title")).toBeFocused();
  await expect(cleaned(page)).toHaveCount(0);
  await expect(page.getByTestId("issue-closed")).toBeVisible();
  await expect(content(page, "body")).toContainText(bodyOf("I_OLD"));
  await expect(content(page, "comment")).toContainText(commentOf("I_OLD"));
  await expect(page.getByTestId("translate-now")).toBeVisible();
  expect((await harness.runTranslation()).ok, "Tải lại không tự tạo việc dịch").toBe(0);
  expect(await harness.toasts()).toEqual(toasts);

  await page.getByTestId("translate-now").click();
  await expect(page.getByTestId("translate-now-done")).toBeVisible(T10);
  await harness.runTranslation();
  await expect(content(page, "body").getByTestId("content-vi")).toContainText(`[vi] ${bodyOf("I_OLD")}`, T10);

  expect((await harness.runIssueCleanup())?.cleaned, "vừa tải lại thì được giữ").toBe(0);
  await openIssue(page, "I_OLD");
  await expect(content(page, "body")).toContainText(bodyOf("I_OLD"), T10);
  await expect(cleaned(page)).toHaveCount(0);
});

test("AC-13 Issue đã dọn mở trong khung: thấy câu đã dọn và Tải lại tại chỗ", async ({ page, context, harness, baseURL }) => {
  await givenCleaned(harness, context, baseURL!);
  await page.clock.setFixedTime(NOW);
  await page.goto("/backlog?state=closed");
  await page.locator('[data-testid="backlog-row"][data-issue-id="I_OLD"]').getByTestId("backlog-row-title").click();
  const panel = page.getByTestId("issue-panel");
  await expect(panel).toBeVisible(T10);
  await expectCleaned(page, panel, "I_OLD");

  await reload(page).click();
  await expect(panel.getByTestId("issue-reload-done")).toContainText("Đã tải lại từ GitHub.", T10);
  await expect(panel.locator("h1#issue-panel-title")).toBeFocused();
  await expect(content(page, "body")).toContainText(bodyOf("I_OLD"));
  await expect(panel.getByTestId("translate-now")).toBeVisible();
});

test("AC-13 Tải lại lỗi tạm thì báo, bấm lại được", async ({ page, context, harness, baseURL }) => {
  await givenCleaned(harness, context, baseURL!);
  await openIssue(page, "I_OLD");
  await expect(cleaned(page)).toBeVisible(T10);
  await harness.failGitHub(1, "network");
  await reload(page).click();

  await expect(page.getByTestId("issue-reload-error")).toHaveText("Chưa tải được từ GitHub. Hãy thử lại sau ít phút.", T10);
  await expect(cleaned(page)).toBeVisible();
  await expect(reload(page)).toHaveText("Tải lại");

  const { held, release } = gate();
  await page.route("**/api/issues/I_OLD/load", async (route) => {
    await held;
    await route.continue();
  });
  await reload(page).click();
  await expect(reload(page)).toHaveText("Đang tải…");
  await expect(reload(page)).toHaveAttribute("aria-disabled", "true");
  release();
  await expect(content(page, "body")).toContainText(bodyOf("I_OLD"), T10);
  await expect(page.getByTestId("issue-reload-error")).toHaveCount(0);
});

test("AC-13 GitHub không đọc được issue nữa: nói không lấy lại được, vẫn còn link", async ({ page, context, harness, baseURL }) => {
  await givenCleaned(harness, context, baseURL!);
  await harness.seedIssues([]);
  await openIssue(page, "I_OLD");
  await expect(cleaned(page)).toBeVisible(T10);
  await reload(page).click();

  const unavailable = page.getByTestId("issue-reload-unavailable");
  await expect(unavailable).toContainText(UNAVAILABLE_TITLE, T10);
  await expect(unavailable).toContainText(UNAVAILABLE_BODY);
  await expect(reload(page)).toHaveText("Tải lại");
  const link = page.getByTestId("issue-cleaned-github-link");
  await expect(link).toHaveText(/Mở trên GitHub/);
  await expect(link).toHaveAttribute("href", url("I_OLD"));
  await expect(page.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLES.I_OLD}`);

  await openIssue(page, "I_OLD");
  await expect(cleaned(page)).toContainText("Nội dung đã được dọn ngày 10/09/2026", T10);
  await expect(unavailable).toHaveCount(0);
});

test("AC-13 Issue đã dọn của board tạm dừng: chưa cảnh báo có thể đã cũ trước khi tải lại", async ({ page, context, harness, baseURL }) => {
  await givenCleaned(harness, context, baseURL!);
  await harness.pauseBoardScan(1);
  await openIssue(page, "I_OLD");

  await expect(cleaned(page)).toBeVisible(T10);
  await expect(page.getByTestId("issue-not-scanned")).toHaveCount(0);
  await reload(page).click();
  await expect(content(page, "body")).toContainText(bodyOf("I_OLD"), T10);
  await expect(cleaned(page)).toHaveCount(0);
});

test("AC-13 Member không thấy khối Tự dọn nhưng tải lại được issue đã dọn", async ({ page, context, harness, baseURL }) => {
  await givenCleaned(harness, context, baseURL!);
  await harness.createAccount({ username: MEMBER, password: PASSWORD, role: "member" });
  await harness.setAccess(MEMBER, [{ tool: "translator", projects: ["org:fake/1"] }]);
  await actAs(harness, context, baseURL!, MEMBER);

  await page.clock.setFixedTime(NOW);
  await page.goto("/admin/data");
  await expect(page.getByTestId("no-access-page")).toBeVisible(T10);
  await expect(block(page)).toHaveCount(0);

  await openIssue(page, "I_OLD");
  await expect(cleaned(page)).toBeVisible(T10);
  await reload(page).click();
  await expect(page.getByTestId("issue-reload-done")).toContainText("Đã tải lại từ GitHub.", T10);
  await expect(content(page, "body")).toContainText(bodyOf("I_OLD"));
});

test("AC-13 Màn hẹp 480: trang issue đã dọn không tràn ngang", async ({ page, context, harness, baseURL }) => {
  await page.setViewportSize({ width: 480, height: 900 });
  await givenCleaned(harness, context, baseURL!);
  await openIssue(page, "I_OLD");

  await expect(cleaned(page)).toBeVisible(T10);
  await expect(reload(page)).toBeVisible();
  await expect.poll(() => overflow(page), T10).toBeLessThanOrEqual(0);
});
