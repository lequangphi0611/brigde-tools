// @story: 107
import { test, expect, type Harness, type SeedComment, type SeedIssue } from "../support/harness";
import type { Browser, BrowserContext, Locator, Page } from "@playwright/test";

/**
 * Giờ: đồng hồ harness (server) đặt NOW; đồng hồ trang (`page.clock.setFixedTime`) quyết định "Hôm nay" của nhóm ngày (108),
 * theo múi giờ của ngữ cảnh trình duyệt (`Asia/Ho_Chi_Minh`). NOW = 10:00 ngày 01/12/2026 giờ VN.
 */
const NOW = "2026-12-01T03:00:00Z";
const NOW_1 = "2026-12-01T03:01:00Z";
const NOW_2 = "2026-12-01T03:02:00Z";
const T10 = { timeout: 10_000 };
const VN = "Asia/Ho_Chi_Minh";

const ADMIN = "fake-user";
const MEMBER = "dong-nghiep";
const MEMBER_PASSWORD = "mat-khau-dong-nghiep-1";
const MEMBER_LOGIN = "dn-github";
const ONLY_P1 = [{ tool: "translator", projects: ["org:fake/1"] }];

/** Chữ khoá (mục UI). */
const TAB_RELEVANT = "Liên quan tới tôi";
const TAB_ALL = "Tất cả";
const TABLIST_NAME = "Phạm vi Inbox";
const TODAY = "2026-12-01";
const YESTERDAY = "2026-11-30";

test.use({ timezoneId: VN });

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
 * Board R (dữ liệu chung của spec 107). Liên quan tới fake-user: I_A (assign "Fake-User"), I_C (@fake-user của người khác),
 * I_D (comment của fake-user), I_G (assign, đóng). Không liên quan: I_B (không gì, duy nhất ngày "Hôm qua"), I_E (mention trong inline code).
 * Comment "@fake-user" của I_C lúc 02:40Z, trước NOW (Bỏ quan tâm lúc NOW mới hơn mention, như 106).
 */
const TITLE_A = "ログイン画面が崩れる";
const TITLE_B = "新しい課題B";
const TITLE_C = "課題C";
const G_OPEN_AT = "2026-12-01T02:00:00Z";
const G_CLOSED_AT = "2026-12-01T02:10:00Z";
const issueA = (assignees: string[] = ["Fake-User"]) => issue("I_A", 12, TITLE_A, "2026-12-01T02:50:00Z", { assignees });
const issueB = (assignees: string[] = []) => issue("I_B", 13, TITLE_B, "2026-11-30T05:00:00Z", { assignees });
const issueC = () =>
  issue("I_C", 14, TITLE_C, "2026-12-01T02:40:00Z", {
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
/** Board R; `assigneesA`/`assigneesB` đổi assignee mà giữ nguyên `updatedAt` (mô phỏng assign/bỏ assign không đẩy `updatedAt`, 105). */
const boardR = (o: { assigneesA?: string[]; assigneesB?: string[]; gClosed?: boolean } = {}) => [
  issueA(o.assigneesA),
  issueB(o.assigneesB),
  issueC(),
  issueD(),
  issueE(),
  issueG(o.gClosed ?? true),
];

/** "Một board": BASELINE rỗng rồi phát hiện `issues` và dịch, tại giờ hiện tại của đồng hồ harness (như 105/106/109). */
async function oneBoard(harness: Harness, issues: SeedIssue[]) {
  await harness.seedIssues([]);
  await harness.runPoll(); // BASELINE
  await harness.seedIssues(issues);
  await harness.runPoll();
  await harness.runTranslation();
}
/** Board R: I_G mở lúc phát hiện rồi đóng ở vòng poll sau (như 010 / 108 AC-8). */
async function oneBoardR(harness: Harness) {
  await oneBoard(harness, boardR({ gClosed: false }));
  await harness.seedIssues(boardR());
  await harness.runPoll();
  await harness.runTranslation();
}

/** Browser context riêng đã đăng nhập bằng phiên của `username` (như 105/106/109). */
async function contextAs(harness: Harness, browser: Browser, baseURL: string, username: string): Promise<BrowserContext> {
  const session = await harness.createSession(username);
  const ctx = await browser.newContext({ baseURL, timezoneId: VN });
  await ctx.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
  return ctx;
}

async function open(page: Page, path = "/") {
  await page.clock.setFixedTime(NOW);
  await page.goto(path);
}

const tabs = (page: Page): Locator => page.getByTestId("inbox-view-tabs");
const tabRelevant = (page: Page): Locator => page.getByTestId("inbox-view-relevant");
const tabAll = (page: Page): Locator => page.getByTestId("inbox-view-all");
const viewPanel = (page: Page): Locator => page.getByTestId("inbox-view-panel");
const relevantEmpty = (page: Page): Locator => page.getByTestId("inbox-relevant-empty");
const rows = (page: Page): Locator => page.getByTestId("issue-row");
const rowOf = (page: Page, id: string): Locator => page.locator(`[data-testid="issue-row"][data-issue-id="${id}"]`);
const rowIds = (page: Page) => rows(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-issue-id")));
const groupOf = (page: Page, dayKey: string): Locator => page.locator(`[data-testid="inbox-group"][data-day="${dayKey}"]`);
const countOpen = (page: Page): Locator => page.getByTestId("inbox-count-open");
const countClosed = (page: Page): Locator => page.getByTestId("inbox-count-closed");
const searchInput = (page: Page): Locator => page.getByTestId("inbox-search-input");
const panel = (page: Page): Locator => page.getByTestId("issue-panel");
/** Dòng báo đã tự chuyển sang tab Tất cả sau khi tìm (107b). */
const autoSwitched = (page: Page): Locator => page.getByTestId("inbox-auto-switched");
const AUTO_SWITCHED_TEXT = "Không có kết quả trong Liên quan tới tôi, đang hiện tab Tất cả.";
/** Tham số `q` trên URL (đã giải mã). */
const qParam = (page: Page): string | null => new URL(page.url()).searchParams.get("q");

interface GroupView {
  kind: string | null;
  day: string | null;
  label: string | null;
  rows: string[];
  partial: boolean;
}
/** Các nhóm của Inbox theo thứ tự tài liệu (như 108). */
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
const day = (dayKey: string, label: string, ids: string[], partial = false): GroupView => ({ kind: "day", day: dayKey, label, rows: ids, partial });

/** Tab đang chọn (`aria-selected` theo URL, mục UI); tab kia không chọn. */
async function expectTab(page: Page, view: "relevant" | "all") {
  const [on, off] = view === "relevant" ? [tabRelevant(page), tabAll(page)] : [tabAll(page), tabRelevant(page)];
  await expect(on).toHaveAttribute("aria-selected", "true", T10);
  await expect(off).toHaveAttribute("aria-selected", "false", T10);
}
/** URL Inbox không có tham số `view`. */
function expectNoViewParam(page: Page) {
  expect(new URL(page.url()).searchParams.has("view")).toBe(false);
}

/** Khớp fake-user, dựng board R lúc NOW rồi mở "/" (lần tra lười ghi `matched`), chờ tab Liên quan với I_A, I_C, I_D. */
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

/** Đặt dấu trong `window`; còn dấu nghĩa là trang chưa tải lại (như 105/106/109). */
async function markNoReload(page: Page) {
  await page.evaluate(() => {
    (window as unknown as { __noReload107?: boolean }).__noReload107 = true;
  });
}
async function expectNoReload(page: Page) {
  expect(await page.evaluate(() => (window as unknown as { __noReload107?: boolean }).__noReload107 === true)).toBe(true);
}

/** Mở panel từ dòng Inbox và chờ nội dung issue hiện (tránh race trước j/k, như 027 AC-19). */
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
/** Bấm nút Quan tâm trong panel và chờ trạng thái mới từ server (106). */
async function toggleInterestInPanel(page: Page, from: "on" | "off", to: "on" | "off") {
  const btn = panel(page).getByTestId("issue-interest");
  await expect(btn).toHaveAttribute("data-state", from, T10);
  await btn.click();
  await expect(btn).toHaveAttribute("data-state", to, T10);
}

/** Hai project của AC-14 (như 048). */
const P1 = { owner: "fake", number: 1 };
const P2 = { owner: "fake", number: 2 };
const TITLE_1 = "Fake Project";
const TITLE_2 = "Bảng thứ hai";
const sidebarName = (page: Page): Locator => page.getByTestId("sidebar-project-name");
/** Bấm ô project trên sidebar, chọn card theo tên trên /projects, chờ rời /projects và tên sidebar đổi (như 048). */
async function pickProject(page: Page, label: string) {
  await page.getByTestId("sidebar-project").click();
  await expect(page).toHaveURL(/\/projects$/, T10);
  await expect(page.getByTestId("project-switch-page")).toBeVisible(T10);
  await page.getByTestId("project-switch-page").getByTestId("viewing-project-option").filter({ hasText: label }).click();
  await expect(page).not.toHaveURL(/\/projects$/, T10);
  await expect(sidebarName(page)).toContainText(label, T10);
}

test("AC-5 Người đã khớp mở Inbox ở tab Liên quan tới tôi", async ({ page, harness }) => {
  await matchedBoardR(page, harness);

  await expect(tabRelevant(page)).toHaveText(TAB_RELEVANT);
  await expect(tabAll(page)).toHaveText(TAB_ALL);
  await expectTab(page, "relevant");

  expect(await rowIds(page)).toEqual(["I_A", "I_C", "I_D"]);
  for (const id of ["I_B", "I_E", "I_G"]) await expect(rowOf(page, id)).toHaveCount(0);
  await expect(countOpen(page)).toHaveText("3", T10);
  await expect(countClosed(page)).toHaveText("1", T10);

  await expect.poll(() => groups(page), T10).toEqual([day(TODAY, "Hôm nay", ["I_A", "I_C", "I_D"])]);
  await expect(groupOf(page, YESTERDAY)).toHaveCount(0);

  await expect(page).toHaveURL(/\/$/);
  expect(new URL(page.url()).search).toBe("");
});

test("AC-6 Chuyển tab Tất cả, URL, Back, F5, giữ lọc và tìm", async ({ page, harness }) => {
  await matchedBoardR(page, harness);

  await tabAll(page).click();
  await expectTab(page, "all");
  await expect(page).toHaveURL(/[?&]view=all/, T10);
  await expect
    .poll(() => groups(page), T10)
    .toEqual([day(TODAY, "Hôm nay", ["I_A", "I_C", "I_D", "I_E"]), day(YESTERDAY, "Hôm qua", ["I_B"])]);
  expect(await rowIds(page)).toEqual(["I_A", "I_C", "I_D", "I_E", "I_B"]);
  await expect(countOpen(page)).toHaveText("5", T10);
  await expect(countClosed(page)).toHaveText("1", T10);

  await page.clock.setFixedTime(NOW);
  await page.reload();
  await expectTab(page, "all");
  await expect(rows(page)).toHaveCount(5, T10);
  await expect(page).toHaveURL(/[?&]view=all/);

  await page.getByTestId("inbox-state-closed").click();
  await expect(page).toHaveURL(/[?&]state=closed/, T10);
  await expect(page).toHaveURL(/[?&]view=all/);
  await expect.poll(() => rowIds(page), T10).toEqual(["I_G"]);

  await tabRelevant(page).click();
  await expect(page).toHaveURL(/\/\?state=closed$/, T10);
  expectNoViewParam(page);
  await expectTab(page, "relevant");
  await expect(page.getByTestId("inbox-state-closed")).toHaveAttribute("aria-pressed", "true", T10);
  await expect.poll(() => rowIds(page), T10).toEqual(["I_G"]);

  await page.goBack();
  await expect(page).toHaveURL(/[?&]view=all/, T10);
  await expect(page).toHaveURL(/[?&]state=closed/);
  await expectTab(page, "all");
  await expect(page.getByTestId("inbox-state-closed")).toHaveAttribute("aria-pressed", "true", T10);
  await expect.poll(() => rowIds(page), T10).toEqual(["I_G"]);
});

test("AC-7 Tìm trong tab Liên quan, đổi tab giữ từ khoá", async ({ page, harness }) => {
  await matchedBoardR(page, harness);

  await searchInput(page).fill("課題");
  await expect(page).toHaveURL(/q=/, T10);
  await expect.poll(() => rowIds(page), T10).toEqual(["I_C", "I_D"]);
  await expect(page.getByTestId("inbox-result-status")).toContainText("2", T10);

  await tabAll(page).click();
  await expectTab(page, "all");
  await expect(searchInput(page)).toHaveValue("課題");
  await expect.poll(() => rowIds(page), T10).toEqual(["I_C", "I_D", "I_E", "I_B"]);

  await tabRelevant(page).click();
  await expectTab(page, "relevant");
  await expect.poll(() => rowIds(page), T10).toEqual(["I_C", "I_D"]);
  await searchInput(page).fill("12");
  await expect(page).toHaveURL(/q=(%22)?12(%22)?(&|$)/, T10);
  const numberMatch = page.locator('[data-testid="inbox-group"][data-kind="number_match"]');
  await expect(numberMatch).toHaveCount(1, T10);
  await expect
    .poll(() => numberMatch.getByTestId("issue-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-issue-id"))), T10)
    .toEqual(["I_A"]);

  // 107b: tab Liên quan không có kết quả, tab Tất cả có I_B → tự chuyển sang Tất cả, giữ từ khoá.
  await searchInput(page).fill("課題B");
  await expectTab(page, "all");
  await expect(autoSwitched(page)).toBeVisible(T10);
  await expect(page).toHaveURL(/[?&]view=all/, T10);
  expect(qParam(page)).toBe("課題B");
  await expect.poll(() => rowIds(page), T10).toEqual(["I_B"]);
  await expect(searchInput(page)).toHaveValue("課題B");
  await expect(page.getByTestId("inbox-no-results")).toHaveCount(0);
});

test("AC-8 Lọc trước trần 100", async ({ page, harness }) => {
  test.setTimeout(90_000);
  // 101 issue mở assign fake-user, ngày 30/11 giờ VN (08:01 … 09:41, khác nhau); 3 issue không liên quan mới hơn, ngày 01/12 giờ VN.
  const start30 = Date.parse("2026-11-30T01:00:00Z");
  const relevant: SeedIssue[] = [];
  for (let i = 1; i <= 101; i++) {
    const at = new Date(start30 + i * 60_000).toISOString().replace(".000Z", "Z");
    relevant.push({ ...issue(`I_R${i}`, 100 + i, `担当の課題 ${i}`, at, { assignees: [ADMIN] }), repo: "acme/bulk", url: `https://ghes.example/acme/bulk/issues/${100 + i}` });
  }
  const others = ["I_X1", "I_X2", "I_X3"].map((id, i) => issue(id, 301 + i, `他人の課題 ${i + 1}`, `2026-12-01T01:0${3 - i}:00Z`));
  const othersIds = others.map((o) => o.nodeId);

  await harness.setClock(NOW);
  await harness.setGitHubUsers([ADMIN]);
  await harness.seedIssues([]);
  await harness.runPoll(); // BASELINE
  await harness.seedIssues([...relevant, ...others]);
  await harness.runPoll();

  await open(page);
  await expect(tabs(page)).toBeVisible(T10);
  await expectTab(page, "relevant");
  await expect(rows(page)).toHaveCount(100, T10);
  for (const id of othersIds) await expect(rowOf(page, id)).toHaveCount(0);
  await expect(page.getByTestId("inbox-truncated")).toContainText("100");
  await expect(page.getByTestId("inbox-truncated")).toContainText("101");
  await expect
    .poll(async () => (await groups(page)).map((g) => ({ ...g, rows: g.rows.length })), T10)
    .toEqual([{ kind: "day", day: YESTERDAY, label: "Hôm qua", rows: 100, partial: true }]);
  await expect(groupOf(page, YESTERDAY).getByTestId("inbox-group-partial")).toHaveCount(1);

  await tabAll(page).click();
  await expectTab(page, "all");
  await expect(page.getByTestId("inbox-truncated")).toContainText("104", T10);
  await expect(page.getByTestId("inbox-truncated")).toContainText("100");
  await expect(rows(page)).toHaveCount(100, T10);
  expect((await rowIds(page)).slice(0, 3)).toEqual(othersIds);
  await expect
    .poll(async () => (await groups(page)).map((g) => ({ ...g, rows: g.rows.length })), T10)
    .toEqual([
      { kind: "day", day: TODAY, label: "Hôm nay", rows: 3, partial: false },
      { kind: "day", day: YESTERDAY, label: "Hôm qua", rows: 97, partial: true },
    ]);
});

test("AC-9 Tab Liên quan rỗng", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.setGitHubUsers([ADMIN]);
  await oneBoard(harness, [issueB(), issueE()]);

  await open(page);
  await expect(relevantEmpty(page)).toBeVisible(T10);
  await expect(tabs(page)).toBeVisible();
  await expectTab(page, "relevant");
  await expect(page.getByTestId("inbox-empty")).toHaveCount(0);
  await expect(rows(page)).toHaveCount(0);
  await expect(searchInput(page)).toHaveCount(0);

  await page.getByTestId("inbox-relevant-empty-all").click();
  await expectTab(page, "all");
  await expect(page).toHaveURL(/[?&]view=all/, T10);
  await expect.poll(() => rowIds(page), T10).toEqual(["I_E", "I_B"]);
  await expect(relevantEmpty(page)).toHaveCount(0);
});

test("AC-9 Tab Liên quan rỗng khi project chưa có issue nào, tab Tất cả là Inbox rỗng", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.setGitHubUsers([ADMIN]);

  await open(page);
  await expect(relevantEmpty(page)).toBeVisible(T10);
  await expectTab(page, "relevant");
  await expect(page.getByTestId("inbox-empty")).toHaveCount(0);

  await tabAll(page).click();
  await expectTab(page, "all");
  await expect(page.getByTestId("inbox-empty")).toBeVisible(T10);
  await expect(relevantEmpty(page)).toHaveCount(0);
  await expect(tabs(page)).toBeVisible();
});

test("AC-10 Người chưa khớp không có thanh tab, như trước 107", async ({ page, browser, baseURL, harness }) => {
  // Không setGitHubUsers: GitHub giả không biết "fake-user" lẫn "dong-nghiep".
  await harness.setClock(NOW);
  await createMember(harness);
  await oneBoardR(harness);

  for (const path of ["/", "/?view=relevant", "/?view=all"]) {
    await open(page, path);
    await expect.poll(() => rowIds(page), T10).toEqual(["I_A", "I_C", "I_D", "I_E", "I_B"]);
    await expect(countOpen(page)).toHaveText("5", T10);
    await expect(tabs(page)).toHaveCount(0);
    await expect(viewPanel(page)).toHaveCount(0);
    await expect(relevantEmpty(page)).toHaveCount(0);
  }

  const ctx = await contextAs(harness, browser, baseURL!, MEMBER);
  try {
    const m = await ctx.newPage();
    await open(m);
    await expect.poll(() => rowIds(m), T10).toEqual(["I_A", "I_C", "I_D", "I_E", "I_B"]);
    await expect(tabs(m)).toHaveCount(0);
    await expect(viewPanel(m)).toHaveCount(0);
  } finally {
    await ctx.close();
  }
});

test("AC-11 Member đã khớp có tab của riêng mình", async ({ page, browser, baseURL, harness }) => {
  await harness.setClock(NOW);
  await createMember(harness);
  await harness.setGitHubUsers([MEMBER_LOGIN]);

  const ctx = await contextAs(harness, browser, baseURL!, MEMBER);
  try {
    const m = await ctx.newPage();
    // DN đặt GitHub login trên /account (104).
    await m.goto("/account");
    await expect(m.getByTestId("account-page")).toBeVisible(T10);
    await expect(m.getByTestId("account-github-status")).toBeVisible(T10);
    await m.getByTestId("account-github-input").fill(MEMBER_LOGIN);
    await m.getByTestId("account-github-save").click();
    await expect(m.getByTestId("account-github-status")).toHaveAttribute("data-state", "matched", T10);

    await harness.setClock(NOW_1);
    await oneBoard(harness, [issueA([MEMBER_LOGIN]), issueB()]);

    await open(m);
    await expect(tabs(m)).toBeVisible(T10);
    await expectTab(m, "relevant");
    await expect.poll(() => rowIds(m), T10).toEqual(["I_A"]);
    await tabAll(m).click();
    await expectTab(m, "all");
    await expect.poll(() => rowIds(m), T10).toEqual(["I_A", "I_B"]);

    // fake-user (chưa khớp), cùng lúc: không có thanh tab, thấy đủ.
    await open(page);
    await expect.poll(() => rowIds(page), T10).toEqual(["I_A", "I_B"]);
    await expect(tabs(page)).toHaveCount(0);
  } finally {
    await ctx.close();
  }
});

test("AC-12 Issue vào và rời tab Liên quan không cần tải lại", async ({ page, harness }) => {
  await matchedBoardR(page, harness);
  await expect.poll(async () => (await harness.pushConnections()).length, T10).toBeGreaterThan(0);
  await markNoReload(page);

  // I_B được assign cho fake-user, `updatedAt` giữ nguyên.
  await harness.setClock(NOW_1);
  await harness.seedIssues(boardR({ assigneesB: [ADMIN] }));
  await harness.runPoll();
  await expect(rowOf(page, "I_B")).toBeVisible(T10);
  await expect(groupOf(page, YESTERDAY).locator('[data-testid="issue-row"][data-issue-id="I_B"]')).toHaveCount(1);

  // I_A bỏ assign, `updatedAt` giữ nguyên.
  await harness.setClock(NOW_2);
  await harness.seedIssues(boardR({ assigneesA: [], assigneesB: [ADMIN] }));
  await harness.runPoll();
  await expect(rowOf(page, "I_A")).toHaveCount(0, T10);
  await expect(countOpen(page)).toHaveText("3", T10);
  await expect.poll(() => rowIds(page), T10).toEqual(["I_C", "I_D", "I_B"]);
  await expectNoReload(page);
});

test("AC-13 Quan tâm trong panel đổi tab; j/k theo dòng của tab", async ({ page, harness }) => {
  await matchedBoardR(page, harness);

  await openPanel(page, "I_A", TITLE_A);
  await page.keyboard.press("j");
  await expect(page).toHaveURL(/\/issues\/I_C$/, T10);
  await expect(panel(page).getByTestId("issue-title-ja")).toHaveText(TITLE_C, T10);
  await page.keyboard.press("k");
  await expect(page).toHaveURL(/\/issues\/I_A$/, T10);
  await expect(panel(page).getByTestId("issue-title-ja")).toHaveText(TITLE_A, T10);

  await page.keyboard.press("j");
  await expect(page).toHaveURL(/\/issues\/I_C$/, T10);
  await expect(panel(page).getByTestId("issue-title-ja")).toHaveText(TITLE_C, T10);
  await toggleInterestInPanel(page, "on", "off");

  await expect(rowOf(page, "I_C")).toHaveCount(0, T10);
  await expect(panel(page)).toBeVisible();
  await expect(page).toHaveURL(/\/issues\/I_C$/);
  await expect(panel(page).getByTestId("issue-title-ja")).toHaveText(TITLE_C);

  // 027 AC-21: issue đang xem không còn trong danh sách → j không làm gì.
  await page.keyboard.press("j");
  await expect(page).toHaveURL(/\/issues\/I_C$/);
  await expect(panel(page)).toBeVisible();

  await closePanel(page);
  await tabAll(page).click();
  await expectTab(page, "all");
  await expect(rowOf(page, "I_B")).toBeVisible(T10);
  await openPanel(page, "I_B", TITLE_B);
  await toggleInterestInPanel(page, "off", "on");
  await closePanel(page);
  await tabRelevant(page).click();
  await expectTab(page, "relevant");

  await expect
    .poll(() => groups(page), T10)
    .toEqual([day(TODAY, "Hôm nay", ["I_A", "I_D"]), day(YESTERDAY, "Hôm qua", ["I_B"])]);
  await expect(rowOf(page, "I_C")).toHaveCount(0);
});

test("AC-14 Project đang xem (048)", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.setGitHubUsers([ADMIN]);
  await harness.setProjects([P1, P2]);
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: [] });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [] });
  await harness.runPoll(); // BASELINE
  await harness.seedBoard({
    project: P1,
    title: TITLE_1,
    issues: [issue("I_A", 12, TITLE_A, "2026-12-01T02:50:00Z", { assignees: [ADMIN] }), issue("I_B", 13, TITLE_B, "2026-12-01T02:40:00Z")],
  });
  await harness.seedBoard({
    project: P2,
    title: TITLE_2,
    issues: [issue("I_X", 20, "二枚目の課題X", "2026-12-01T02:30:00Z", { assignees: [ADMIN] }), issue("I_Y", 21, "二枚目の課題Y", "2026-12-01T02:20:00Z")],
  });
  await harness.runPoll();

  await open(page);
  await expect(sidebarName(page)).toContainText(TITLE_1, T10);
  await expect(tabs(page)).toBeVisible(T10);
  await expectTab(page, "relevant");
  await expect.poll(() => rowIds(page), T10).toEqual(["I_A"]);

  await pickProject(page, TITLE_2);
  await expectTab(page, "relevant");
  await expect.poll(() => rowIds(page), T10).toEqual(["I_X"]);
  expectNoViewParam(page);

  await tabAll(page).click();
  await expectTab(page, "all");
  await expect.poll(() => rowIds(page), T10).toEqual(["I_X", "I_Y"]);
  await pickProject(page, TITLE_1);
  await expectTab(page, "all");
  await expect.poll(() => rowIds(page), T10).toEqual(["I_A", "I_B"]);
  await expect(page).toHaveURL(/[?&]view=all/);
});

test("AC-15 Truy cập của thanh tab", async ({ page, harness }) => {
  await matchedBoardR(page, harness);

  const tablist = page.getByRole("tablist", { name: TABLIST_NAME, exact: true });
  await expect(tablist).toHaveCount(1);
  await expect(tablist).toHaveAttribute("data-testid", "inbox-view-tabs");
  await expect(tablist.getByRole("tab")).toHaveCount(2);
  const relevant = tablist.getByRole("tab", { name: TAB_RELEVANT, exact: true });
  const all = tablist.getByRole("tab", { name: TAB_ALL, exact: true });
  await expect(relevant).toHaveAttribute("aria-selected", "true");
  await expect(all).toHaveAttribute("aria-selected", "false");
  // Roving tabindex: chỉ tab đang chọn nằm trong thứ tự Tab.
  await expect(relevant).toHaveAttribute("tabindex", "0");
  await expect(all).toHaveAttribute("tabindex", "-1");
  for (const t of [relevant, all]) await expect(t).toHaveAttribute("aria-controls", "inbox-view-panel");
  const tabpanel = page.getByRole("tabpanel");
  await expect(tabpanel).toHaveAttribute("data-testid", "inbox-view-panel");
  await expect(tabpanel).toHaveAttribute("aria-labelledby", "inbox-view-relevant");
  await expect(tabpanel.getByTestId("issue-row")).toHaveCount(3);

  // Không có heading mới: trong danh sách, heading chỉ là nhãn nhóm ngày (108); heading "Inbox" vẫn một.
  const list = page.getByRole("region", { name: "Danh sách issue", exact: true });
  await expect(list.getByRole("heading")).toHaveText(["Hôm nay"]);
  await expect(page.getByRole("heading", { name: "Inbox" })).toHaveCount(1);

  // ←/→ chuyển vòng và kích hoạt ngay; Home/End về đầu/cuối.
  await relevant.focus();
  await page.keyboard.press("ArrowRight");
  await expect(all).toBeFocused();
  await expect(all).toHaveAttribute("aria-selected", "true", T10);
  await expect(relevant).toHaveAttribute("aria-selected", "false");
  await expect(all).toHaveAttribute("tabindex", "0");
  await expect(relevant).toHaveAttribute("tabindex", "-1");
  await expect(page).toHaveURL(/[?&]view=all/, T10);
  await expect(rows(page)).toHaveCount(5, T10);
  await expect(tabpanel).toHaveAttribute("aria-labelledby", "inbox-view-all");

  await page.keyboard.press("ArrowRight");
  await expect(relevant).toBeFocused();
  await expect(relevant).toHaveAttribute("aria-selected", "true", T10);
  await expect(page).toHaveURL(/\/$/, T10);
  await expect(rows(page)).toHaveCount(3, T10);

  await page.keyboard.press("End");
  await expect(all).toBeFocused();
  await expect(all).toHaveAttribute("aria-selected", "true", T10);
  await expect(page).toHaveURL(/[?&]view=all/, T10);

  await page.keyboard.press("Home");
  await expect(relevant).toBeFocused();
  await expect(relevant).toHaveAttribute("aria-selected", "true", T10);
  await expect(page).toHaveURL(/\/$/, T10);

  await page.keyboard.press("ArrowLeft");
  await expect(all).toBeFocused();
  await expect(all).toHaveAttribute("aria-selected", "true", T10);
  await expect(page).toHaveURL(/[?&]view=all/, T10);
  await expect(rows(page)).toHaveCount(5, T10);

  // Chữ "Tất cả" trùng với nút lọc trạng thái (Phản biện 7): role khác nhau.
  const stateAll = page.getByRole("button", { name: TAB_ALL, exact: true });
  await expect(stateAll).toHaveCount(1);
  await expect(stateAll).toHaveAttribute("data-testid", "inbox-state-all");
});

test("AC-18 Tìm không có kết quả ở tab Liên quan thì tự chuyển sang tab Tất cả (107b)", async ({ page, harness }) => {
  await matchedBoardR(page, harness);

  // Lọc trạng thái tạo một mục lịch sử (push) để kiểm Back sau lần tự chuyển.
  await page.getByTestId("inbox-state-all").click();
  await expect(page).toHaveURL(/[?&]state=all/, T10);
  await expect.poll(() => rowIds(page), T10).toEqual(["I_A", "I_C", "I_D", "I_G"]);

  // Tìm có kết quả trong tab Liên quan: ở lại.
  await searchInput(page).fill("課題");
  await expect.poll(() => qParam(page), T10).toBe("課題");
  await expect.poll(() => rowIds(page), T10).toEqual(["I_C", "I_D", "I_G"]);
  await expectTab(page, "relevant");
  expectNoViewParam(page);
  await expect(autoSwitched(page)).toHaveCount(0);

  // Không tab nào có kết quả: ở lại tab Liên quan với trạng thái không kết quả.
  await searchInput(page).fill("存在しない課題");
  await expect(page.getByTestId("inbox-no-results")).toBeVisible(T10);
  await expect(page.getByTestId("inbox-no-results")).toHaveAttribute("data-reason", "search");
  await expectTab(page, "relevant");
  expect(qParam(page)).toBe("存在しない課題");
  expectNoViewParam(page);
  await expect(autoSwitched(page)).toHaveCount(0);

  // Chỉ tab Tất cả có kết quả: tự chuyển, giữ q và state.
  await searchInput(page).fill("課題B");
  await expectTab(page, "all");
  await expect(autoSwitched(page)).toHaveText(AUTO_SWITCHED_TEXT, T10);
  await expect(autoSwitched(page)).toHaveAttribute("role", "status");
  await expect(page).toHaveURL(/[?&]view=all/, T10);
  await expect(page).toHaveURL(/[?&]state=all/);
  expect(qParam(page)).toBe("課題B");
  await expect.poll(() => rowIds(page), T10).toEqual(["I_B"]);

  // Bấm về tab Liên quan: hiện không kết quả, không chuyển lại; dòng báo biến mất.
  await tabRelevant(page).click();
  await expectTab(page, "relevant");
  await expect(page.getByTestId("inbox-no-results")).toBeVisible(T10);
  await expect(page.getByTestId("inbox-no-results")).toHaveAttribute("data-reason", "search");
  await expect(autoSwitched(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(0);
  expectNoViewParam(page);
  expect(qParam(page)).toBe("課題B");
  await expectTab(page, "relevant");

  // Back: về mục đã tự chuyển (tab Tất cả, I_B); Back lần nữa về "/" vì lần tự chuyển thay mục lịch sử (replace),
  // không có mục "tab Liên quan + 課題B không kết quả".
  await page.goBack();
  await expect(page).toHaveURL(/[?&]view=all/, T10);
  await expectTab(page, "all");
  await expect.poll(() => rowIds(page), T10).toEqual(["I_B"]);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/, T10);
  expect(new URL(page.url()).search).toBe("");
  await expectTab(page, "relevant");
  await expect.poll(() => rowIds(page), T10).toEqual(["I_A", "I_C", "I_D"]);
  await expect(page.getByTestId("inbox-no-results")).toHaveCount(0);
  await expect(autoSwitched(page)).toHaveCount(0);

  // Mở URL có từ khoá ở tab Liên quan: không kết quả, không tự chuyển (chỉ khi người dùng đổi tìm).
  await open(page, `/?q=${encodeURIComponent("課題B")}`);
  await expect(tabs(page)).toBeVisible(T10);
  await expect(page.getByTestId("inbox-no-results")).toBeVisible(T10);
  await expectTab(page, "relevant");
  // Đổi lọc trạng thái cũng không tự chuyển (tab Tất cả với Tất cả trạng thái có I_B).
  await page.getByTestId("inbox-state-all").click();
  await expect(page).toHaveURL(/[?&]state=all/, T10);
  await expect(page.getByTestId("inbox-state-all")).toHaveAttribute("aria-pressed", "true", T10);
  await expect(page.getByTestId("inbox-no-results")).toBeVisible(T10);
  await expectTab(page, "relevant");
  expectNoViewParam(page);
  expect(qParam(page)).toBe("課題B");
  await expect(autoSwitched(page)).toHaveCount(0);
});
