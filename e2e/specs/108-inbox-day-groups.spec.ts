// @story: 108
import { test, expect, type Harness, type SeedComment, type SeedIssue } from "../support/harness";
import type { Browser, BrowserContext, Locator, Page } from "@playwright/test";

/**
 * Giờ trong spec này: đồng hồ trang (`page.clock`) quyết định "hôm nay" của Inbox, theo múi giờ của ngữ cảnh trình duyệt
 * (`timezoneId`), không theo đồng hồ harness (server). Mặc định mọi trang chạy ở `Asia/Ho_Chi_Minh` (UTC+7, không có giờ
 * mùa hè); AC-2 mở thêm một ngữ cảnh `UTC`. NOW = 10:00 ngày 01/12/2026 giờ VN.
 */
const NOW = "2026-12-01T03:00:00Z";
const T10 = { timeout: 10_000 };
const VN = "Asia/Ho_Chi_Minh";
const ADMIN = "fake-user";
const MEMBER = "dong-nghiep";
const MEMBER_PASSWORD = "mat-khau-dong-nghiep-1";
const ONLY_P1 = [{ tool: "translator", projects: ["org:fake/1"] }];

const LIST_INTRO = "Issue đã tải nội dung, mới cập nhật trước.";
const PARTIAL_NOTE = "Ngày này còn issue chưa hiện vì danh sách dừng ở 100 dòng. Dùng ô tìm để thu hẹp.";
const NUMBER_MATCH = "Khớp số issue";

test.use({ timezoneId: VN });

function comment(nodeId: string, body: string, createdAt: string): SeedComment {
  return { nodeId, author: "tanaka", body, createdAt, updatedAt: createdAt };
}
function issue(nodeId: string, repo: string, number: number, title: string, updatedAt: string, over: Partial<SeedIssue> = {}): SeedIssue {
  return {
    nodeId,
    repo,
    number,
    url: `https://ghes.example/${repo}/issues/${number}`,
    title,
    body: `${title}の詳細です。`,
    assignees: [],
    updatedAt,
    comments: [],
    ...over,
  };
}

// Dữ liệu AC-1 (giờ VN trong ngoặc).
const TITLE_B = "画面Bの不具合";
const issueA = () => issue("I_A", "acme/web", 31, "ログイン画面が崩れる", "2026-12-01T02:00:00Z"); // 09:00 01/12
const issueB = () => issue("I_B", "acme/web", 32, TITLE_B, "2026-11-30T17:30:00Z"); // 00:30 01/12 (UTC: 30/11)
const issueC = (over: Partial<SeedIssue> = {}) => issue("I_C", "acme/web", 33, "通知が届かない", "2026-11-30T05:00:00Z", over); // 12:00 30/11
const issueD = () => issue("I_D", "acme/web", 34, "別の課題D", "2026-11-29T05:00:00Z"); // 12:00 29/11
const issueE = () => issue("I_E", "acme/web", 35, "古い課題E", "2026-11-29T01:00:00Z"); // 08:00 29/11
const ac1Issues = () => [issueA(), issueB(), issueC(), issueD(), issueE()];

const row = (page: Page, id: string): Locator => page.locator(`[data-testid="issue-row"][data-issue-id="${id}"]`);
const rowIds = (page: Page) => page.getByTestId("issue-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-issue-id")));
const panel = (page: Page): Locator => page.getByTestId("issue-panel");

interface GroupView {
  kind: string | null;
  day: string | null;
  label: string | null;
  rows: string[];
  partial: boolean;
}
/** Các nhóm của Inbox theo thứ tự tài liệu: kind, ngày, nhãn, id các dòng, có ghi chú nhóm cuối thiếu hay không. */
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
const day = (dayKey: string, label: string, rows: string[], partial = false): GroupView => ({ kind: "day", day: dayKey, label, rows, partial });

/** "Issue mới": BASELINE rỗng rồi phát hiện các issue đã cho (đã tải nội dung, vào Inbox). */
async function seedNew(harness: Harness, issues: SeedIssue[]) {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues(issues);
  await harness.runPoll();
}

async function open(page: Page, path = "/") {
  await page.clock.setFixedTime(NOW);
  await page.goto(path);
}

/** Browser context riêng (một "trình duyệt" khác) đã đăng nhập bằng phiên của `username`, ở múi giờ `timezoneId`. */
async function contextAs(harness: Harness, browser: Browser, baseURL: string, username: string, timezoneId: string): Promise<BrowserContext> {
  const session = await harness.createSession(username);
  const ctx = await browser.newContext({ baseURL, timezoneId });
  await ctx.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
  return ctx;
}

/** Dãy `count` issue cùng ngày VN, cách nhau 1 phút từ `startIso` + 1 phút (số issue từ `firstNumber`). */
function bulk(prefix: string, firstNumber: number, count: number, startIso: string): SeedIssue[] {
  const start = Date.parse(startIso);
  const out: SeedIssue[] = [];
  for (let i = 1; i <= count; i++) {
    const n = firstNumber + i - 1;
    out.push(issue(`${prefix}${n}`, "acme/bulk", n, `一括の課題 ${n}`, new Date(start + i * 60_000).toISOString().replace(".000Z", "Z")));
  }
  return out;
}
// 30/11 giờ VN: từ 08:01 (01:01Z); 29/11 giờ VN: từ 08:01 (2026-11-29T01:01Z).
const DAY_30_START = "2026-11-30T01:00:00Z";
const DAY_29_START = "2026-11-29T01:00:00Z";

test("AC-1 Inbox nhóm theo ngày của Issue.updatedAt, nhãn Hôm nay / Hôm qua / dd/mm, giữ thứ tự", async ({ page, harness }) => {
  await seedNew(harness, ac1Issues());

  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(5, T10);
  await expect
    .poll(() => groups(page), T10)
    .toEqual([
      day("2026-12-01", "Hôm nay", ["I_A", "I_B"]),
      day("2026-11-30", "Hôm qua", ["I_C"]),
      day("2026-11-29", "29/11", ["I_D", "I_E"]),
    ]);
  expect(await rowIds(page)).toEqual(["I_A", "I_B", "I_C", "I_D", "I_E"]);
  await expect(page.getByText(LIST_INTRO, { exact: true })).toBeVisible();
  await expect(page.locator('[data-testid="inbox-group"][data-day="2026-11-28"]')).toHaveCount(0);
});

test("AC-2 Nhóm theo múi giờ của máy người xem, không theo server", async ({ page, browser, baseURL, harness }) => {
  await seedNew(harness, ac1Issues());
  await harness.setClock("2026-12-05T00:00:00Z");

  const ctx = await contextAs(harness, browser, baseURL!, ADMIN, "UTC");
  try {
    const utc = await ctx.newPage();
    await open(utc);
    await expect(utc.getByTestId("issue-row")).toHaveCount(5, T10);
    await expect
      .poll(() => groups(utc), T10)
      .toEqual([
        day("2026-12-01", "Hôm nay", ["I_A"]),
        day("2026-11-30", "Hôm qua", ["I_B", "I_C"]),
        day("2026-11-29", "29/11", ["I_D", "I_E"]),
      ]);
    expect(await rowIds(utc)).toEqual(["I_A", "I_B", "I_C", "I_D", "I_E"]);

    await open(page);
    await expect(page.getByTestId("issue-row")).toHaveCount(5, T10);
    await expect
      .poll(() => groups(page), T10)
      .toEqual([
        day("2026-12-01", "Hôm nay", ["I_A", "I_B"]),
        day("2026-11-30", "Hôm qua", ["I_C"]),
        day("2026-11-29", "29/11", ["I_D", "I_E"]),
      ]);
    for (const p of [utc, page]) {
      await expect(p.locator('[data-testid="inbox-group"][data-day="2026-12-05"]')).toHaveCount(0);
    }
  } finally {
    await ctx.close();
  }
});

test("AC-5 Qua nửa đêm khi Inbox đang mở thì nhãn tự đổi, không tải lại", async ({ page, harness }) => {
  await seedNew(harness, [issueA(), issueC()]);

  // 23:58 ngày 01/12 giờ VN; timer của trang là giả, chạy bằng runFor.
  await page.clock.install({ time: "2026-12-01T16:58:00Z" });
  await page.goto("/");
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await expect
    .poll(() => groups(page), T10)
    .toEqual([day("2026-12-01", "Hôm nay", ["I_A"]), day("2026-11-30", "Hôm qua", ["I_C"])]);

  await page.evaluate(() => {
    (window as unknown as { __e2e108?: string }).__e2e108 = "cung-document";
  });
  await page.clock.runFor("03:00");

  await expect
    .poll(() => groups(page), T10)
    .toEqual([day("2026-12-01", "Hôm qua", ["I_A"]), day("2026-11-30", "30/11", ["I_C"])]);
  await expect(page.getByTestId("inbox-group-label").filter({ hasText: "Hôm nay" })).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __e2e108?: string }).__e2e108), "trang không tải lại").toBe("cung-document");
});

test("AC-6 Trần 100: nhóm cuối thiếu thì ghi chú", async ({ page, harness }) => {
  test.setTimeout(90_000);
  await seedNew(harness, [...bulk("I_N", 1, 60, DAY_30_START), ...bulk("I_N", 61, 45, DAY_29_START)]);

  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(100, T10);
  await expect(page.getByTestId("inbox-truncated")).toContainText("100");
  await expect(page.getByTestId("inbox-truncated")).toContainText("105");
  await expect
    .poll(async () => (await groups(page)).map((g) => ({ ...g, rows: g.rows.length })), T10)
    .toEqual([
      { kind: "day", day: "2026-11-30", label: "Hôm qua", rows: 60, partial: false },
      { kind: "day", day: "2026-11-29", label: "29/11", rows: 40, partial: true },
    ]);
  const lastGroup = page.locator('[data-testid="inbox-group"][data-day="2026-11-29"]');
  await expect(lastGroup.getByTestId("inbox-group-partial")).toHaveText(PARTIAL_NOTE);
  await expect(page.getByTestId("inbox-group-partial")).toHaveCount(1);
  await expect(page.getByTestId("inbox-truncated").getByTestId("inbox-group-partial")).toHaveCount(0);
});

test("AC-6 Trần 100: cắt đúng ranh ngày thì không ghi chú nhóm cuối", async ({ page, harness }) => {
  test.setTimeout(90_000);
  await seedNew(harness, [...bulk("I_N", 1, 100, DAY_30_START), ...bulk("I_N", 101, 5, DAY_29_START)]);

  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(100, T10);
  await expect(page.getByTestId("inbox-truncated")).toContainText("100");
  await expect(page.getByTestId("inbox-truncated")).toContainText("105");
  await expect
    .poll(async () => (await groups(page)).map((g) => ({ ...g, rows: g.rows.length })), T10)
    .toEqual([{ kind: "day", day: "2026-11-30", label: "Hôm qua", rows: 100, partial: false }]);
  await expect(page.getByTestId("inbox-group-partial")).toHaveCount(0);
});

test("AC-7 Tìm \"số hoặc chữ\": dòng khớp số thành nhóm riêng đứng đầu", async ({ page, harness }) => {
  const a = issue("I_A", "acme/web", 12, "ログイン画面が崩れる", "2026-11-30T05:00:00Z"); // 12:00 30/11
  const k = issue("I_K", "acme/api", 12, "APIの認証エラー", "2026-11-30T04:00:00Z"); // 11:00 30/11
  const m = issue("I_M", "acme/web", 40, "12月の障害", "2026-12-01T02:00:00Z"); // 09:00 01/12
  await seedNew(harness, [a, k, m]);

  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(3, T10);
  const input = page.getByTestId("inbox-search-input");
  await input.fill("12");
  await expect(page).toHaveURL(/q=12/, T10);
  await expect
    .poll(() => groups(page), T10)
    .toEqual([
      { kind: "number_match", day: null, label: NUMBER_MATCH, rows: ["I_A", "I_K"], partial: false },
      day("2026-12-01", "Hôm nay", ["I_M"]),
    ]);
  expect(await rowIds(page)).toEqual(["I_A", "I_K", "I_M"]);
  await expect(row(page, "I_A").locator("time")).toHaveText("30/11 12:00");
  await expect(row(page, "I_K").locator("time")).toHaveText("30/11 11:00");
  await expect(row(page, "I_M").locator("time")).toHaveText("09:00");

  await input.fill("#12");
  await expect
    .poll(() => groups(page), T10)
    .toEqual([day("2026-11-30", "Hôm qua", ["I_A", "I_K"])]);
  await expect(page.locator('[data-testid="inbox-group"][data-kind="number_match"]')).toHaveCount(0);
  expect(await rowIds(page)).toEqual(["I_A", "I_K"]);
});

test("AC-8 Nhóm áp lên danh sách đang hiện theo lọc trạng thái và tìm chữ", async ({ page, harness }) => {
  // C mở khi phát hiện rồi đóng ở vòng poll sau (như 010), updatedAt mới là 2026-11-30T05:00Z.
  await seedNew(harness, [issueA(), issueC({ updatedAt: "2026-11-30T04:00:00Z" }), issueD()]);
  await harness.seedIssues([issueA(), issueC({ state: "CLOSED" }), issueD()]);
  await harness.runPoll();

  await open(page);
  await expect(page.getByTestId("inbox-state-open")).toHaveAttribute("aria-pressed", "true", T10);
  await expect
    .poll(() => groups(page), T10)
    .toEqual([day("2026-12-01", "Hôm nay", ["I_A"]), day("2026-11-29", "29/11", ["I_D"])]);
  await expect(page.getByTestId("inbox-group-label").filter({ hasText: "Hôm qua" })).toHaveCount(0);

  await page.getByTestId("inbox-state-closed").click();
  await expect(page).toHaveURL(/state=closed/, T10);
  await expect.poll(() => groups(page), T10).toEqual([day("2026-11-30", "Hôm qua", ["I_C"])]);

  await page.getByTestId("inbox-state-all").click();
  await expect(page).toHaveURL(/state=all/, T10);
  await page.getByTestId("inbox-search-input").fill("課題D");
  await expect(page).toHaveURL(/q=/, T10);
  await expect.poll(() => groups(page), T10).toEqual([day("2026-11-29", "29/11", ["I_D"])]);

  await page.getByTestId("inbox-search-input").fill("khong-khop-gi");
  await expect(page.getByTestId("inbox-no-results")).toBeVisible(T10);
  await expect(page.getByTestId("inbox-group")).toHaveCount(0);
});

test("AC-8 Không có issue nào thì hiện trạng thái rỗng, không có nhóm", async ({ page, harness }) => {
  await harness.setClock(NOW);

  await open(page);
  await expect(page.getByTestId("inbox-empty")).toBeVisible(T10);
  await expect(page.getByTestId("inbox-group")).toHaveCount(0);
});

test("AC-9 j/k trong panel đi qua ranh nhóm theo thứ tự hiển thị", async ({ page, harness }) => {
  await seedNew(harness, ac1Issues());
  await harness.runTranslation();

  await open(page);
  await expect
    .poll(() => groups(page), T10)
    .toEqual([
      day("2026-12-01", "Hôm nay", ["I_A", "I_B"]),
      day("2026-11-30", "Hôm qua", ["I_C"]),
      day("2026-11-29", "29/11", ["I_D", "I_E"]),
    ]);
  await row(page, "I_B").locator("a").first().click();
  await expect(panel(page)).toBeVisible(T10);
  await expect(page).toHaveURL(/\/issues\/I_B$/);
  // "Đã xem" = nội dung B đã hiện; chờ trước khi nhấn j để không race (như 027 AC-19).
  await expect(panel(page).getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE_B}`, T10);
  await expect(row(page, "I_B")).toHaveAttribute("data-panel-current", "true");

  await page.keyboard.press("j");
  await expect(page).toHaveURL(/\/issues\/I_C$/, T10);
  await expect(row(page, "I_C")).toHaveAttribute("data-panel-current", "true", T10);
  await expect(row(page, "I_B")).not.toHaveAttribute("data-panel-current", "true");

  await page.keyboard.press("k");
  await expect(page).toHaveURL(/\/issues\/I_B$/, T10);
  await expect(row(page, "I_B")).toHaveAttribute("data-panel-current", "true", T10);
  await expect(row(page, "I_C")).not.toHaveAttribute("data-panel-current", "true");
});

test("AC-10 Issue có hoạt động mới chuyển sang nhóm Hôm nay mà không tải lại", async ({ page, harness }) => {
  await seedNew(harness, [issueA(), issueC()]);

  await open(page);
  await expect
    .poll(() => groups(page), T10)
    .toEqual([day("2026-12-01", "Hôm nay", ["I_A"]), day("2026-11-30", "Hôm qua", ["I_C"])]);
  await expect.poll(async () => (await harness.pushConnections()).length, T10).toBeGreaterThan(0);
  await page.evaluate(() => {
    (window as unknown as { __e2e108?: string }).__e2e108 = "cung-document";
  });

  const NEW_AT = "2026-12-01T02:30:00Z";
  await harness.seedIssues([issueA(), issueC({ updatedAt: NEW_AT, comments: [comment("C_C1", "まだ届きません。", NEW_AT)] })]);
  await harness.runPoll();

  await expect.poll(() => groups(page), T10).toEqual([day("2026-12-01", "Hôm nay", ["I_C", "I_A"])]);
  await expect(page.getByTestId("inbox-group-label").filter({ hasText: "Hôm qua" })).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __e2e108?: string }).__e2e108), "trang không tải lại").toBe("cung-document");
});

test("AC-11 Dòng trong nhóm ngày chỉ hiện giờ", async ({ page, harness }) => {
  await seedNew(harness, ac1Issues());

  await open(page);
  const time = row(page, "I_D").locator("time");
  await expect(time).toHaveText("12:00", T10);
  await expect(time).toHaveAttribute("datetime", "2026-11-29T05:00:00Z");
  await expect(time).toHaveAttribute("title", "29/11/2026 12:00");
  await expect(row(page, "I_D")).not.toContainText("29/11");
  await expect(page.locator('[data-testid="inbox-group"][data-day="2026-11-29"]').locator('[data-testid="issue-row"][data-issue-id="I_D"]')).toHaveCount(1);
});

test("AC-12 Member thấy nhóm như admin", async ({ page, browser, baseURL, harness }) => {
  await seedNew(harness, [issueA(), issueC()]);
  await harness.createAccount({ username: MEMBER, password: MEMBER_PASSWORD, role: "member" });
  await harness.setAccess(MEMBER, ONLY_P1);
  const expected = [day("2026-12-01", "Hôm nay", ["I_A"]), day("2026-11-30", "Hôm qua", ["I_C"])];

  // Đối chứng: admin.
  await open(page);
  await expect.poll(() => groups(page), T10).toEqual(expected);

  const ctx = await contextAs(harness, browser, baseURL!, MEMBER, VN);
  try {
    const m = await ctx.newPage();
    await open(m);
    await expect(m.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible(T10);
    await expect(m.getByTestId("issue-row")).toHaveCount(2, T10);
    await expect.poll(() => groups(m), T10).toEqual(expected);
  } finally {
    await ctx.close();
  }
});

test("AC-14 Tiêu đề nhóm là heading, danh sách mang tên nhóm", async ({ page, harness }) => {
  await seedNew(harness, ac1Issues());

  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(5, T10);
  const labels = page.getByTestId("inbox-group-label");
  await expect(labels).toHaveText(["Hôm nay", "Hôm qua", "29/11"], T10);
  expect(await labels.evaluateAll((els) => els.map((e) => e.tagName))).toEqual(["H2", "H2", "H2"]);
  for (const name of ["Hôm nay", "Hôm qua", "29/11"]) {
    await expect(page.getByRole("heading", { level: 2, name, exact: true })).toBeVisible();
  }

  const listIds = (name: string) =>
    page.getByRole("list", { name, exact: true }).getByTestId("issue-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-issue-id")));
  await expect(page.getByRole("list", { name: "Hôm qua", exact: true })).toHaveCount(1);
  expect(await listIds("Hôm qua")).toEqual(["I_C"]);
  expect(await listIds("Hôm nay")).toEqual(["I_A", "I_B"]);
  expect(await listIds("29/11")).toEqual(["I_D", "I_E"]);

  for (const text of await labels.allTextContents()) expect(text).not.toContain("Inbox");
  await expect(page.getByRole("heading", { name: "Inbox" })).toHaveCount(1);
});
