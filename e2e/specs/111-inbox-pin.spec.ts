// @story: 111
import { test, expect, type Harness, type SeedComment, type SeedIssue } from "../support/harness";
import type { Browser, BrowserContext, Locator, Page } from "@playwright/test";

/**
 * Giờ: đồng hồ harness (server) đặt NOW; đồng hồ trang (`page.clock.setFixedTime`) quyết định "Hôm nay" của nhóm ngày (108),
 * theo múi giờ của ngữ cảnh trình duyệt (`Asia/Ho_Chi_Minh`). NOW = 10:00 ngày 01/12/2026 giờ VN.
 * Cửa sổ 1280×800: panel 112 ở chế độ cạnh nhau (AC-13).
 */
const NOW = "2026-12-01T03:00:00Z";
const T10 = { timeout: 10_000 };
const VN = "Asia/Ho_Chi_Minh";
const SIDE = { width: 1280, height: 800 };

const ADMIN = "fake-user";
const MEMBER = "dong-nghiep";
const MEMBER_PASSWORD = "mat-khau-dong-nghiep-1";
const ONLY_P1 = [{ tool: "translator", projects: ["org:fake/1"] }];

/** Chữ khoá (D-7, mục UI). */
const PIN_NAME = "Ghim";
const PIN_TOOLTIP_OFF = "Ghim lên đầu Inbox";
const PIN_TOOLTIP_ON = "Bỏ ghim";
const PINNED_LABEL = "Đã ghim";
const PIN_ERROR = "Không ghim được, hãy thử lại.";
const TODAY = "2026-12-01";
const YESTERDAY = "2026-11-30";

test.use({ timezoneId: VN, viewport: SIDE });

function comment(nodeId: string, body: string, createdAt: string, author: string | null): SeedComment {
  return { nodeId, author, body, createdAt, updatedAt: createdAt };
}
function issue(nodeId: string, number: number, title: string, updatedAt: string, over: Partial<SeedIssue> = {}): SeedIssue {
  return {
    nodeId,
    repo: "acme/web",
    number,
    url: `https://ghes.example/acme/web/issues/${number}`,
    title,
    body: `${title}の詳細です。`,
    assignees: [],
    updatedAt,
    comments: [],
    ...over,
  };
}

/**
 * Board R (dữ liệu chung, như 107). Liên quan tới fake-user: I_A (assign "Fake-User"), I_C (@fake-user của người khác),
 * I_D (comment của fake-user), I_G (assign, đóng). Không liên quan: I_B (không gì, duy nhất ngày "Hôm qua"), I_E (mention trong inline code).
 * Lọc Mở, thứ tự hiển thị: I_A (02:50Z), I_C (02:40Z), I_D (02:30Z), I_E (02:20Z) hôm nay; I_B (30/11 05:00Z) hôm qua.
 */
const TITLE_A = "ログイン画面が崩れる";
const TITLE_B = "新しい課題B";
const G_OPEN_AT = "2026-12-01T02:00:00Z";
const G_CLOSED_AT = "2026-12-01T02:10:00Z";
const issueA = () => issue("I_A", 12, TITLE_A, "2026-12-01T02:50:00Z", { assignees: ["Fake-User"] });
const issueB = () => issue("I_B", 13, TITLE_B, "2026-11-30T05:00:00Z");
const issueC = () =>
  issue("I_C", 14, "課題C", "2026-12-01T02:40:00Z", {
    comments: [comment("C_C1", "@fake-user 確認お願いします", "2026-12-01T02:40:00Z", "dong-nghiep")],
  });
const issueD = () =>
  issue("I_D", 15, "課題D", "2026-12-01T02:30:00Z", {
    comments: [comment("C_D1", "対応します。", "2026-12-01T02:30:00Z", ADMIN)],
  });
const issueE = () =>
  issue("I_E", 16, "課題E", "2026-12-01T02:20:00Z", {
    comments: [comment("C_E1", "`@fake-user` を参照", "2026-12-01T02:20:00Z", "tanaka")],
  });
const issueG = (closed: boolean) =>
  issue("I_G", 17, "課題G", closed ? G_CLOSED_AT : G_OPEN_AT, { assignees: [ADMIN], state: closed ? "CLOSED" : "OPEN" });
const boardR = (gClosed = true) => [issueA(), issueB(), issueC(), issueD(), issueE(), issueG(gClosed)];

/** "Một board": BASELINE rỗng rồi phát hiện `issues` và dịch, tại giờ hiện tại của đồng hồ harness (như 105/106/107). */
async function oneBoard(harness: Harness, issues: SeedIssue[]) {
  await harness.seedIssues([]);
  await harness.runPoll(); // BASELINE
  await harness.seedIssues(issues);
  await harness.runPoll();
  await harness.runTranslation();
}
/** Board R: I_G mở lúc phát hiện rồi đóng ở vòng poll sau (như 107). */
async function oneBoardR(harness: Harness) {
  await oneBoard(harness, boardR(false));
  await harness.seedIssues(boardR());
  await harness.runPoll();
  await harness.runTranslation();
}

/** Browser context riêng đã đăng nhập bằng phiên của `username` (như 105/106/107). */
async function contextAs(harness: Harness, browser: Browser, baseURL: string, username: string): Promise<BrowserContext> {
  const session = await harness.createSession(username);
  const ctx = await browser.newContext({ baseURL, timezoneId: VN, viewport: SIDE });
  await ctx.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
  return ctx;
}

async function open(page: Page, path = "/") {
  await page.clock.setFixedTime(NOW);
  await page.goto(path);
}
async function reload(page: Page) {
  await page.clock.setFixedTime(NOW);
  await page.reload();
}

const rows = (page: Page): Locator => page.getByTestId("issue-row");
const rowOf = (page: Page, id: string): Locator => page.locator(`[data-testid="issue-row"][data-issue-id="${id}"]`);
const rowIds = (page: Page) => rows(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-issue-id")));
const pinOf = (page: Page, id: string): Locator => rowOf(page, id).getByTestId("issue-row-pin");
const pinnedGroup = (page: Page): Locator => page.locator('[data-testid="inbox-group"][data-kind="pinned"]');
const groupOf = (page: Page, dayKey: string): Locator => page.locator(`[data-testid="inbox-group"][data-day="${dayKey}"]`);
const countOpen = (page: Page): Locator => page.getByTestId("inbox-count-open");
const countClosed = (page: Page): Locator => page.getByTestId("inbox-count-closed");
const searchInput = (page: Page): Locator => page.getByTestId("inbox-search-input");
const tabs = (page: Page): Locator => page.getByTestId("inbox-view-tabs");
const tabRelevant = (page: Page): Locator => page.getByTestId("inbox-view-relevant");
const tabAll = (page: Page): Locator => page.getByTestId("inbox-view-all");
const panel = (page: Page): Locator => page.getByTestId("issue-panel");

interface GroupView {
  kind: string | null;
  day: string | null;
  label: string | null;
  rows: string[];
  partial: boolean;
}
/** Các mục của Inbox theo thứ tự tài liệu (như 107/108). */
const groups = (page: Page): Promise<GroupView[]> =>
  page.getByTestId("inbox-group").evaluateAll((els) =>
    els.map((g) => ({
      kind: g.getAttribute("data-kind"),
      day: g.getAttribute("data-day"),
      label: g.querySelector('[data-testid="inbox-group-label"]')?.textContent?.trim() ?? null,
      rows: Array.from(g.querySelectorAll('[data-testid="issue-row"]')).map((r) => r.getAttribute("data-issue-id") ?? ""),
      partial: g.querySelector('[data-testid="inbox-group-partial"]') !== null,
    })),
  );
const day = (dayKey: string, label: string, ids: string[]): GroupView => ({ kind: "day", day: dayKey, label, rows: ids, partial: false });
/** Khối "Đã ghim" (D-6): `data-kind="pinned"`, không có `data-day`, nhãn "Đã ghim". */
const pinned = (ids: string[]): GroupView => ({ kind: "pinned", day: null, label: PINNED_LABEL, rows: ids, partial: false });

/** Nút Ghim của dòng `id` ở trạng thái `state` (theo server): `aria-pressed` và `data-state` khớp nhau. */
async function expectPin(page: Page, id: string, state: "on" | "off") {
  await expect(pinOf(page, id)).toHaveAttribute("aria-pressed", state === "on" ? "true" : "false", T10);
  await expect(pinOf(page, id)).toHaveAttribute("data-state", state, T10);
}
/** "Ghim X" / "Bỏ ghim X": bấm `issue-row-pin` trong dòng X rồi chờ trạng thái mới từ server (dòng vẫn còn trong danh sách). */
async function togglePin(page: Page, id: string, to: "on" | "off") {
  await pinOf(page, id).click();
  await expectPin(page, id, to);
}

/** Tooltip của nút (mục UI: nút bọc `Tooltip`, chữ ở `data-tooltip` của phần bọc, hiện khi hover/focus). */
const tooltipOf = (button: Locator) =>
  button.evaluate((el) => {
    const wrap = el.closest("[data-tooltip]");
    if (!wrap) return null;
    return { text: wrap.getAttribute("data-tooltip"), visible: getComputedStyle(wrap, "::after").visibility === "visible" };
  });

/** Chưa khớp (mặc định harness): board R lúc NOW rồi mở "/", chờ đủ 5 dòng mở. */
async function unmatchedBoardR(page: Page, harness: Harness) {
  await harness.setClock(NOW);
  await oneBoardR(harness);
  await open(page);
  await expect.poll(() => rowIds(page), T10).toEqual(["I_A", "I_C", "I_D", "I_E", "I_B"]);
}
/** Khớp fake-user, board R lúc NOW rồi mở "/" (lần tra lười ghi `matched`), chờ tab Liên quan với I_A, I_C, I_D (như 107). */
async function matchedBoardR(page: Page, harness: Harness) {
  await harness.setClock(NOW);
  await harness.setGitHubUsers([ADMIN]);
  await oneBoardR(harness);
  await open(page);
  await expect(tabs(page)).toBeVisible(T10);
  await expect.poll(() => rowIds(page), T10).toEqual(["I_A", "I_C", "I_D"]);
}

/** Member DN chỉ project org:fake/1. */
async function createMember(harness: Harness) {
  await harness.createAccount({ username: MEMBER, password: MEMBER_PASSWORD, role: "member" });
  await harness.setAccess(MEMBER, ONLY_P1);
}

/** Đặt dấu trong `window`; còn dấu nghĩa là trang chưa tải lại (như 105/107). */
async function markNoReload(page: Page) {
  await page.evaluate(() => {
    (window as unknown as { __noReload111?: boolean }).__noReload111 = true;
  });
}
async function expectNoReload(page: Page) {
  expect(await page.evaluate(() => (window as unknown as { __noReload111?: boolean }).__noReload111 === true)).toBe(true);
}

/** Mở panel từ dòng Inbox và chờ nội dung issue hiện (như 107). */
async function openPanel(page: Page, id: string, titleJa: string) {
  await rowOf(page, id).locator("a").first().click();
  await expect(panel(page)).toBeVisible(T10);
  await expect(page).toHaveURL(new RegExp(`/issues/${id}$`), T10);
  await expect(panel(page).getByTestId("issue-title-ja")).toHaveText(titleJa, T10);
}
async function closePanel(page: Page) {
  await panel(page).getByTestId("issue-panel-close").click();
  await expect(panel(page)).toHaveCount(0, T10);
}

/** Chuông (như 106/109). */
const bell = (page: Page) => page.getByTestId("bell");
const bellPanel = (page: Page) => page.getByTestId("bell-panel");
const bellItem = (page: Page, id: string): Locator => page.locator(`[data-testid="bell-item"][data-issue-id="${id}"]`);
async function openBell(page: Page) {
  await expect(bell(page)).toBeVisible(T10);
  if (await bellPanel(page).isHidden()) await bell(page).click();
  await expect(bellPanel(page)).toBeVisible();
  await expect(page.getByTestId("bell-loading")).toHaveCount(0, T10);
}
async function closeBell(page: Page) {
  if (await bellPanel(page).isVisible()) await bell(page).press("Escape");
  await expect(bellPanel(page)).toBeHidden();
}

/** Hai project của AC-12 (như 048/107). */
const P1 = { owner: "fake", number: 1 };
const P2 = { owner: "fake", number: 2 };
const TITLE_1 = "Fake Project";
const TITLE_2 = "Bảng thứ hai";
const sidebarName = (page: Page): Locator => page.getByTestId("sidebar-project-name");
/** Bấm ô project trên sidebar, chọn card theo tên trên /projects, chờ rời /projects và tên sidebar đổi (như 048/107). */
async function pickProject(page: Page, label: string) {
  await page.getByTestId("sidebar-project").click();
  await expect(page).toHaveURL(/\/projects$/, T10);
  await expect(page.getByTestId("project-switch-page")).toBeVisible(T10);
  await page.getByTestId("project-switch-page").getByTestId("viewing-project-option").filter({ hasText: label }).click();
  await expect(page).not.toHaveURL(/\/projects$/, T10);
  await expect(sidebarName(page)).toContainText(label, T10);
}

test("AC-7 Ghim đưa issue lên khối Đã ghim, bỏ ghim trả về nhóm ngày", async ({ page, harness }) => {
  await unmatchedBoardR(page, harness);

  await expect(pinnedGroup(page)).toHaveCount(0);
  await expect(page.getByTestId("issue-row-pin")).toHaveCount(5, T10);
  expect(await page.getByTestId("issue-row-pin").evaluateAll((els) => els.map((e) => e.getAttribute("aria-pressed")))).toEqual(
    ["false", "false", "false", "false", "false"],
  );

  await togglePin(page, "I_E", "on");
  await expect
    .poll(() => groups(page), T10)
    .toEqual([pinned(["I_E"]), day(TODAY, "Hôm nay", ["I_A", "I_C", "I_D"]), day(YESTERDAY, "Hôm qua", ["I_B"])]);
  await expect(page.getByTestId("inbox-group").first()).toHaveAttribute("data-kind", "pinned");
  await expect(pinnedGroup(page).getByTestId("issue-row-pin")).toHaveAttribute("aria-pressed", "true");
  await expect(rowOf(page, "I_E")).toHaveCount(1);
  await expect(countOpen(page)).toHaveText("5", T10);

  await togglePin(page, "I_B", "on");
  await reload(page);
  await expect
    .poll(() => groups(page), T10)
    .toEqual([pinned(["I_E", "I_B"]), day(TODAY, "Hôm nay", ["I_A", "I_C", "I_D"])]);

  await togglePin(page, "I_E", "off");
  await togglePin(page, "I_B", "off");
  await expect(pinnedGroup(page)).toHaveCount(0, T10);
  await expect
    .poll(() => groups(page), T10)
    .toEqual([day(TODAY, "Hôm nay", ["I_A", "I_C", "I_D", "I_E"]), day(YESTERDAY, "Hôm qua", ["I_B"])]);
});

test("AC-8 Khối Đã ghim ở cả hai tab", async ({ page, harness }) => {
  await matchedBoardR(page, harness);

  await tabAll(page).click();
  await expect(tabAll(page)).toHaveAttribute("aria-selected", "true", T10);
  await expect(rowOf(page, "I_B")).toBeVisible(T10);
  await togglePin(page, "I_B", "on");
  await expect
    .poll(() => groups(page), T10)
    .toEqual([pinned(["I_B"]), day(TODAY, "Hôm nay", ["I_A", "I_C", "I_D", "I_E"])]);

  await tabRelevant(page).click();
  await expect(tabRelevant(page)).toHaveAttribute("aria-selected", "true", T10);
  await expect.poll(() => groups(page), T10).toEqual([pinned(["I_B"]), day(TODAY, "Hôm nay", ["I_A", "I_C", "I_D"])]);
  await expect(countOpen(page)).toHaveText("4", T10);

  // Bỏ quan tâm I_B (Quan tâm tự bật lúc ghim) trong panel: I_B không còn liên quan nhưng vẫn đang ghim.
  await openPanel(page, "I_B", TITLE_B);
  const interest = panel(page).getByTestId("issue-interest");
  await expect(interest).toHaveAttribute("data-state", "on", T10);
  await interest.click();
  await expect(interest).toHaveAttribute("data-state", "off", T10);
  await closePanel(page);
  await expect(tabRelevant(page)).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => groups(page), T10).toEqual([pinned(["I_B"]), day(TODAY, "Hôm nay", ["I_A", "I_C", "I_D"])]);

  await pinOf(page, "I_B").click();
  await expect(rowOf(page, "I_B")).toHaveCount(0, T10);
  await expect.poll(() => groups(page), T10).toEqual([day(TODAY, "Hôm nay", ["I_A", "I_C", "I_D"])]);

  await tabAll(page).click();
  await expect(tabAll(page)).toHaveAttribute("aria-selected", "true", T10);
  await expect(groupOf(page, YESTERDAY).locator('[data-testid="issue-row"][data-issue-id="I_B"]')).toHaveCount(1, T10);
  await expect(pinnedGroup(page)).toHaveCount(0);
});

test("AC-9 Ghim tự bật Quan tâm; bỏ ghim không gỡ", async ({ page, harness }) => {
  await matchedBoardR(page, harness);
  await tabAll(page).click();
  await expect(tabAll(page)).toHaveAttribute("aria-selected", "true", T10);
  await expect(rowOf(page, "I_B")).toBeVisible(T10);

  await openBell(page);
  await expect(bellItem(page, "I_B")).toHaveCount(0);
  await closeBell(page);

  await togglePin(page, "I_B", "on");
  await openBell(page);
  await expect(bellItem(page, "I_B")).toHaveCount(1, T10);
  await expect(bellItem(page, "I_B").getByTestId("bell-item-reason")).toHaveAttribute("data-reason", "interested", T10);
  await closeBell(page);

  await togglePin(page, "I_B", "off");
  await openBell(page);
  await expect(bellItem(page, "I_B")).toHaveCount(1, T10);
  await closeBell(page);

  await openPanel(page, "I_B", TITLE_B);
  await expect(panel(page).getByTestId("issue-interest")).toHaveAttribute("aria-pressed", "true", T10);
});

test("AC-10 Ghim riêng từng người; tab khác của cùng người tự cập nhật", async ({ page, browser, baseURL, harness }) => {
  await harness.setClock(NOW);
  await createMember(harness);
  await oneBoardR(harness);

  await open(page);
  await expect.poll(() => rowIds(page), T10).toEqual(["I_A", "I_C", "I_D", "I_E", "I_B"]);
  const page2 = await page.context().newPage();
  await open(page2);
  await expect.poll(() => rowIds(page2), T10).toEqual(["I_A", "I_C", "I_D", "I_E", "I_B"]);
  await expect.poll(async () => (await harness.pushConnections()).length, T10).toBeGreaterThan(0);
  await markNoReload(page2);

  await togglePin(page, "I_A", "on");
  await expect.poll(() => groups(page2), T10).toEqual([
    pinned(["I_A"]),
    day(TODAY, "Hôm nay", ["I_C", "I_D", "I_E"]),
    day(YESTERDAY, "Hôm qua", ["I_B"]),
  ]);
  await expectNoReload(page2);

  const ctx = await contextAs(harness, browser, baseURL!, MEMBER);
  try {
    const m = await ctx.newPage();
    const forbidden: string[] = [];
    m.on("response", (r) => {
      if (r.status() === 403) forbidden.push(`${r.request().method()} ${new URL(r.url()).pathname}`);
    });
    await open(m);
    await expect.poll(() => rowIds(m), T10).toEqual(["I_A", "I_C", "I_D", "I_E", "I_B"]);
    await expect(pinnedGroup(m)).toHaveCount(0);
    await expectPin(m, "I_A", "off");

    await togglePin(m, "I_D", "on");
    await expect.poll(() => groups(m), T10).toEqual([
      pinned(["I_D"]),
      day(TODAY, "Hôm nay", ["I_A", "I_C", "I_E"]),
      day(YESTERDAY, "Hôm qua", ["I_B"]),
    ]);
    expect(forbidden).toEqual([]);

    await reload(page);
    await expect.poll(() => groups(page), T10).toEqual([
      pinned(["I_A"]),
      day(TODAY, "Hôm nay", ["I_C", "I_D", "I_E"]),
      day(YESTERDAY, "Hôm qua", ["I_B"]),
    ]);
  } finally {
    await ctx.close();
  }
});

test("AC-11 Tìm: khối ẩn, dòng ghim ở trong kết quả", async ({ page, harness }) => {
  await unmatchedBoardR(page, harness);
  await togglePin(page, "I_E", "on");
  await expect(pinnedGroup(page)).toHaveCount(1, T10);

  await searchInput(page).fill("課題");
  await expect(page).toHaveURL(/q=/, T10);
  await expect.poll(() => rowIds(page), T10).toEqual(["I_C", "I_D", "I_E", "I_B"]);
  await expect(pinnedGroup(page)).toHaveCount(0);
  await expectPin(page, "I_E", "on");
  await expect(page.getByTestId("inbox-result-status")).toContainText("4", T10);

  await searchInput(page).fill("16");
  const numberMatch = page.locator('[data-testid="inbox-group"][data-kind="number_match"]');
  await expect(numberMatch).toHaveCount(1, T10);
  await expect
    .poll(() => numberMatch.getByTestId("issue-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-issue-id"))), T10)
    .toEqual(["I_E"]);
  await expect(pinnedGroup(page)).toHaveCount(0);

  await searchInput(page).fill("");
  await expect.poll(async () => (await groups(page))[0], T10).toEqual(pinned(["I_E"]));
});

test("AC-12 Lọc trạng thái và project đang xem", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.setProjects([P1, P2]);
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: [] });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [] });
  await harness.runPoll(); // BASELINE
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: boardR(false) });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [issue("I_X", 20, "二枚目の課題X", "2026-12-01T02:30:00Z")] });
  await harness.runPoll();
  await harness.runTranslation();
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: boardR() }); // I_G đóng
  await harness.runPoll();
  await harness.runTranslation();

  await open(page);
  await expect(sidebarName(page)).toContainText(TITLE_1, T10);
  await expect.poll(() => rowIds(page), T10).toEqual(["I_A", "I_C", "I_D", "I_E", "I_B"]);

  await page.getByTestId("inbox-state-closed").click();
  await expect.poll(() => rowIds(page), T10).toEqual(["I_G"]);
  await togglePin(page, "I_G", "on");
  await page.getByTestId("inbox-state-open").click();
  await expect(page.getByTestId("inbox-state-open")).toHaveAttribute("aria-pressed", "true", T10);
  await expect.poll(() => rowIds(page), T10).toEqual(["I_A", "I_C", "I_D", "I_E", "I_B"]);
  await expect(pinnedGroup(page)).toHaveCount(0);
  await expect(countClosed(page)).toHaveText("1", T10);

  await page.getByTestId("inbox-state-all").click();
  await expect(page.getByTestId("inbox-state-all")).toHaveAttribute("aria-pressed", "true", T10);
  await expect.poll(async () => (await groups(page))[0], T10).toEqual(pinned(["I_G"]));

  await togglePin(page, "I_A", "on");
  await expect.poll(async () => (await groups(page))[0], T10).toEqual(pinned(["I_A", "I_G"]));
  await pickProject(page, TITLE_2);
  await expect(rowOf(page, "I_X")).toBeVisible(T10);
  await expect(pinnedGroup(page)).toHaveCount(0);

  await pickProject(page, TITLE_1);
  await expect(page.getByTestId("inbox-state-all")).toHaveAttribute("aria-pressed", "true", T10);
  await expect.poll(async () => (await groups(page))[0], T10).toEqual(pinned(["I_A", "I_G"]));
});

test("AC-13 Panel, j/k và focus", async ({ page, harness }) => {
  await unmatchedBoardR(page, harness);
  await togglePin(page, "I_D", "on");
  await expect
    .poll(() => groups(page), T10)
    .toEqual([pinned(["I_D"]), day(TODAY, "Hôm nay", ["I_A", "I_C", "I_E"]), day(YESTERDAY, "Hôm qua", ["I_B"])]);

  await openPanel(page, "I_A", TITLE_A);
  await expect(page.locator("html")).toHaveAttribute("data-issue-panel", "side");
  await page.keyboard.press("k");
  await expect(page).toHaveURL(/\/issues\/I_D$/, T10);
  await expect(panel(page).getByTestId("issue-title-ja")).toHaveText("課題D", T10);
  await page.keyboard.press("j");
  await expect(page).toHaveURL(/\/issues\/I_A$/, T10);
  await expect(panel(page).getByTestId("issue-title-ja")).toHaveText(TITLE_A, T10);

  // Panel đang mở I_A: ghim I_C bằng nút trên dòng.
  await togglePin(page, "I_C", "on");
  await expect
    .poll(() => groups(page), T10)
    .toEqual([pinned(["I_C", "I_D"]), day(TODAY, "Hôm nay", ["I_A", "I_E"]), day(YESTERDAY, "Hôm qua", ["I_B"])]);
  await expect(panel(page)).toBeVisible();
  await expect(page).toHaveURL(/\/issues\/I_A$/);
  await expect(panel(page).getByTestId("issue-title-ja")).toHaveText(TITLE_A);
  await expect(pinOf(page, "I_C")).toBeFocused(T10);

  await closePanel(page);
  await pinOf(page, "I_C").focus();
  await page.keyboard.press("Enter");
  await expectPin(page, "I_C", "off");
  await expect
    .poll(() => groups(page), T10)
    .toEqual([pinned(["I_D"]), day(TODAY, "Hôm nay", ["I_A", "I_C", "I_E"]), day(YESTERDAY, "Hôm qua", ["I_B"])]);
  await expect(pinOf(page, "I_C")).toBeFocused(T10);
  await expect(pinOf(page, "I_C")).toHaveAttribute("aria-pressed", "false");
});

test("AC-14 Lỗi khi ghim", async ({ page, harness }) => {
  await unmatchedBoardR(page, harness);
  const pattern = "**/api/issues/*/inbox-pin";
  await page.route(pattern, (r) =>
    r.request().method() === "PUT" ? r.fulfill({ status: 500, json: { error: "internal" } }) : r.fallback(),
  );

  await pinOf(page, "I_A").click();
  const error = rowOf(page, "I_A").getByTestId("issue-row-pin-error");
  await expect(error).toBeVisible(T10);
  await expect(error).toHaveText(PIN_ERROR);
  await expect(error).toHaveAttribute("role", "status");
  await expectPin(page, "I_A", "off");
  await expect(pinnedGroup(page)).toHaveCount(0);

  await page.unroute(pattern);
  await togglePin(page, "I_A", "on");
  await expect(page.getByTestId("issue-row-pin-error")).toHaveCount(0, T10);
  await expect.poll(async () => (await groups(page))[0], T10).toEqual(pinned(["I_A"]));
});

test("AC-15 Truy cập", async ({ page, harness }) => {
  await unmatchedBoardR(page, harness);
  await togglePin(page, "I_E", "on");
  await expect(pinnedGroup(page)).toHaveCount(1, T10);

  const pinA = rowOf(page, "I_A").getByRole("button", { name: PIN_NAME, exact: true });
  const pinE = rowOf(page, "I_E").getByRole("button", { name: PIN_NAME, exact: true });
  await expect(pinA).toHaveCount(1);
  await expect(pinA).toHaveAttribute("aria-pressed", "false");
  await expect(pinE).toHaveCount(1);
  await expect(pinE).toHaveAttribute("aria-pressed", "true");

  await expect(page.getByRole("heading", { level: 2, name: PINNED_LABEL, exact: true })).toBeVisible();
  const pinnedList = page.getByRole("list", { name: PINNED_LABEL, exact: true });
  await expect(pinnedList).toHaveCount(1);
  await expect
    .poll(() => pinnedList.getByTestId("issue-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-issue-id"))))
    .toEqual(["I_E"]);
  await expect(page.getByRole("heading", { name: "Inbox" })).toHaveCount(1);

  // Tooltip theo trạng thái (D-7), hiện khi focus bàn phím.
  expect((await tooltipOf(pinE))?.text).toBe(PIN_TOOLTIP_ON);
  await pinA.focus();
  await expect(pinA).toBeFocused();
  await expect.poll(() => tooltipOf(pinA)).toEqual({ text: PIN_TOOLTIP_OFF, visible: true });

  await page.keyboard.press("Space");
  await expect.poll(async () => (await groups(page))[0], T10).toEqual(pinned(["I_A", "I_E"]));
  await expectPin(page, "I_A", "on");
});
