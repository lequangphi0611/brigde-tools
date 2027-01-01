// @story: 225
import { test, expect, type Harness, type SeedError } from "../support/harness";
import type { BrowserContext, Page } from "@playwright/test";

/**
 * Trang Lỗi và trang lỗi của một người (AC-10 – AC-14). Given (tài khoản, dòng lỗi, giờ) dựng bằng harness; hành vi cần khoá chỉ đi qua giao
 * diện. Request của trang chỉ được giữ hay làm hỏng, test không tự gọi.
 *
 * Giờ: "hôm nay" là thứ Tư 30/12/2026 giờ VN; mọi giờ trong file là giờ VN.
 */
test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

const T10 = { timeout: 10_000 };
const ADMIN = "fake-user";
const PASSWORD = "mat-khau-thanh-vien-225";
const HOA = "hoa-le";
const NAM = "nam-tran";
const BINH = "binh-do";
const AN = "an-pham";
const THAO = "thao-vy";
const CHI = "chi-vu";
const KHOA = "da-khoa";

const WORKLOG = "worklog-assistant";
const TODO = "todo";
const TRANSLATOR = "translator";

// ---------------------------------------------------------------------------
// Given
// ---------------------------------------------------------------------------

/** `time` giờ VN, cách hôm nay `daysAgo` ngày. */
const at = (time: string, daysAgo = 0) => new Date(`2026-12-${30 - daysAgo}T${time}:00+07:00`).toISOString();

type Extra = Partial<Pick<SeedError, "count" | "source" | "tool" | "code">> & { until?: string; daysAgo?: number };
function line(base: Pick<SeedError, "tool" | "kind" | "code" | "source">, username: string | null, time: string, { until, daysAgo = 0, ...extra }: Extra = {}): SeedError {
  return { ...base, ...extra, username, at: at(time, daysAgo), ...(until ? { until: at(until, daysAgo) } : {}) };
}
type Line = (username: string | null, time: string, extra?: Extra) => SeedError;
const kindOfLine =
  (base: Pick<SeedError, "tool" | "kind" | "code" | "source">): Line =>
  (username, time, extra) =>
    line(base, username, time, extra);

const jiraDown = kindOfLine({ tool: WORKLOG, kind: "external", code: "jira_failed:timeout", source: "GET /api/worklog-assistant/day" });
const badToken = kindOfLine({ tool: WORKLOG, kind: "input", code: "jira_check_failed:unauthorized", source: "POST /api/worklog-assistant/check" });
const noTicket = kindOfLine({ tool: WORKLOG, kind: "input", code: "worklog_refused:not_found", source: "POST /api/worklog-assistant/log" });
const forbidden = kindOfLine({ tool: WORKLOG, kind: "input", code: "worklog_refused:forbidden", source: "POST /api/worklog-assistant/log" });
const badInput = kindOfLine({ tool: TODO, kind: "input", code: "invalid_input", source: "POST /api/todo/stickies" });
const screenBroken = kindOfLine({ tool: TODO, kind: "web", code: "render_failed", source: "pages-C1a2B3d4.js:14:8812" });
const backupBusy = kindOfLine({ tool: "app", kind: "system", code: "backup_failed:busy", source: "backup" });
const aiKeyRejected = kindOfLine({ tool: TRANSLATOR, kind: "external", code: "ai_failed:key_rejected", source: "translate" });
const githubDown = kindOfLine({ tool: TRANSLATOR, kind: "external", code: "github_failed:network", source: "poll" });

async function createMembers(harness: Harness, ...usernames: string[]) {
  for (const username of usernames) await harness.createAccount({ username, password: PASSWORD, role: "member" });
}
async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}
/** Cố định đồng hồ app lúc `time` hôm nay và đăng nhập lại admin (phiên mặc định tạo trước khi chỉnh đồng hồ). */
async function nowIs(harness: Harness, context: BrowserContext, baseURL: string, time: string) {
  await harness.setClock(at(time));
  await actAs(harness, context, baseURL, ADMIN);
}

/**
 * Lúc 17:20, Jira đang lỗi từ 16:20, gần nhất 17:11; hoa-le bị báo sai token 5 lần trong lúc đó; nam-tran 3 lần Jira không tìm thấy ticket
 * buổi sáng; 2 lỗi trang web ở Todo; thêm 1 lỗi Jira hôm qua và 1 lỗi GitHub ngày 27/12.
 * Hôm nay 13 lỗi (Jira 8, thao tác 3, app 2), 7 ngày 15 lỗi.
 */
async function givenJiraOngoing(harness: Harness, context: BrowserContext, baseURL: string) {
  await createMembers(harness, HOA, NAM, BINH, AN, THAO);
  await nowIs(harness, context, baseURL, "17:20");
  await harness.seedErrors([
    jiraDown(AN, "16:20"),
    jiraDown(BINH, "16:50"),
    jiraDown(THAO, "17:11"),
    badToken(HOA, "16:25", { until: "16:31", count: 3 }),
    badToken(HOA, "16:58"),
    badToken(HOA, "17:12"),
    noTicket(NAM, "09:10"),
    noTicket(NAM, "10:00"),
    noTicket(NAM, "11:00"),
    screenBroken(THAO, "08:14"),
    screenBroken(AN, "10:20"),
    jiraDown(AN, "13:00", { daysAgo: 1 }),
    githubDown(null, "13:00", { daysAgo: 3 }),
  ]);
}

const jiraOngoingMessage = "Chào bạn, Jira đang lỗi từ 16:20 ngày 30/12 nên Worklog Assistant có thể báo lỗi. Đây không phải lỗi của bạn, chưa cần đổi token hay làm gì thêm. Lát nữa bạn thử lại nhé.";

// ---------------------------------------------------------------------------
// Màn hình
// ---------------------------------------------------------------------------

const errorsPage = (page: Page) => page.getByTestId("errors-page");
const summary = (page: Page) => page.getByTestId("errors-summary");
const advice = (page: Page) => page.getByTestId("errors-advice");
const repeatedRows = (page: Page) => page.getByTestId("errors-repeated-row");
const repeatedRow = (page: Page, username: string) => repeatedRows(page).filter({ hasText: username });
const sourceRow = (page: Page, source: string) => page.locator(`[data-testid="errors-source"][data-source="${source}"]`);
const reportButton = (page: Page, source: string) => page.locator(`[data-testid="errors-message"][data-source="${source}"]`);
const personLink = (page: Page, username: string) => page.getByRole("link", { name: `Xem từng lần lỗi của ${username}`, exact: true });
const errorsHeading = (page: Page) => page.getByRole("heading", { level: 1, name: "Lỗi", exact: true });

const personPage = (page: Page) => page.getByTestId("person-errors-page");
const personSummary = (page: Page) => page.getByTestId("person-errors-summary");
const personAdvice = (page: Page) => page.getByTestId("person-errors-advice");
const personMessage = (page: Page) => page.getByTestId("person-errors-message");
const personRows = (page: Page) => page.getByTestId("person-error");
const personHeading = (page: Page, username: string) => page.getByRole("heading", { level: 1, name: new RegExp(`Lỗi của ${username} hôm nay`) });
const PERSON_URL = /\/admin\/errors\/\d+$/;

async function openErrors(page: Page) {
  await page.goto("/admin/errors");
  await expect(errorsHeading(page)).toBeVisible(T10);
  await expect(summary(page)).toBeVisible(T10);
}
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** Người dùng rời tab rồi quay lại. */
const returnToTab = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));

const toSelect = (page: Page) => page.getByRole("combobox", { name: "Gửi tới", exact: true });
const bodyBox = (page: Page) => page.getByRole("textbox", { name: "Nội dung", exact: true });
const personBox = (page: Page, username: string) => page.getByTestId("message-people").getByRole("checkbox", { name: new RegExp(username) });

/** Hộp soạn tin của trang Nhắn tin đã điền sẵn đúng người, mức Quan trọng và nội dung gợi ý; chưa gửi gì. */
async function expectPrefilled(page: Page, harness: Harness, chosen: string[], notChosen: string[], body: string) {
  await expect(page).toHaveURL(/\/admin\/messages$/, T10);
  await expect(toSelect(page).locator("option:checked")).toHaveText("Chọn từng người…", T10);
  for (const name of chosen) await expect(personBox(page, name)).toBeChecked();
  for (const name of notChosen) await expect(personBox(page, name)).not.toBeChecked();
  await expect(page.getByTestId("message-people-count")).toContainText(`Đã chọn ${chosen.length} người`);
  await expect(page.getByRole("radio", { name: /^Quan trọng/ })).toBeChecked();
  await expect(bodyBox(page)).toHaveValue(body);
  await expect(toSelect(page)).toBeFocused();
  expect(await harness.sentMessages(), "chỉ điền sẵn, chưa gửi").toEqual([]);
}

// ---------------------------------------------------------------------------
// AC-10
// ---------------------------------------------------------------------------

test("AC-10 Trang Lỗi: hệ ngoài đang lỗi thì nói phần lớn vì đâu, nên nhắn ai và ai gặp đi gặp lại", async ({ page, context, harness, baseURL }) => {
  await givenJiraOngoing(harness, context, baseURL!);
  await openErrors(page);

  await expect(summary(page)).toHaveText("13 lỗi hôm nay, phần lớn vì Jira lỗi từ 16:20", T10);
  await expect(advice(page)).toHaveText("Nên báo 4 người đang bị Jira ảnh hưởng. Nên hỏi thăm nam-tran.");
  await expect(errorsPage(page)).toContainText("Chỉ ghi mã lỗi, không ghi nội dung.");
  await expect(page.getByTestId("errors-incomplete")).toHaveCount(0);

  const repeated = page.getByTestId("errors-repeated");
  await expect(page.getByRole("heading", { name: "Ai gặp đi gặp lại một lỗi hôm nay" })).toBeVisible();
  await expect(repeated).toContainText("Gặp cùng một lỗi từ 3 lần trong hôm nay. App chỉ biết lần cuối gặp lúc nào, không biết họ đã qua được chưa.");
  // Không do sự cố đứng trước, dù ít lần hơn.
  await expect(repeatedRows(page)).toHaveCount(2);
  await expect(repeatedRows(page).nth(0)).toHaveAttribute("data-code", "worklog_refused:not_found");
  await expect(repeatedRows(page).nth(1)).toHaveAttribute("data-code", "jira_check_failed:unauthorized");
  await expect(repeatedRows(page).nth(1)).toHaveAttribute("data-user-id", String(await harness.userIdOf(HOA)));

  const nam = repeatedRows(page).nth(0);
  for (const text of [NAM, "Worklog Assistant", "Jira không tìm thấy ticket", "3 lần, lần cuối lúc 11:00"]) await expect(nam).toContainText(text);
  await expect(nam.getByTestId("errors-repeated-reason")).toContainText("Vấn đề riêng");
  await expect(nam.getByTestId("errors-repeated-reason")).toContainText("Hôm nay chưa ai khác gặp.");

  const hoa = repeatedRows(page).nth(1);
  for (const text of [HOA, "Worklog Assistant", "Jira không nhận token", "5 lần, lần cuối lúc 17:12"]) await expect(hoa).toContainText(text);
  await expect(hoa.getByTestId("errors-repeated-reason")).toContainText("Jira lỗi cùng lúc");
  await expect(hoa.getByTestId("errors-repeated-reason")).toContainText("Trùng cả 5 lần.");
  await expect(personLink(page, HOA)).toHaveText("Xem từng lần");
});

test("AC-10 Trang Lỗi: bảng nguồn, số người mở ra được danh sách tên, biểu đồ theo giờ", async ({ page, context, harness, baseURL }) => {
  await givenJiraOngoing(harness, context, baseURL!);
  await openErrors(page);

  await expect(page.getByRole("heading", { name: "Lỗi hôm nay đến từ đâu" })).toBeVisible();
  await expect(page.getByTestId("errors-sources")).toContainText("Số lỗi là số lần. Một lần hệ ngoài hỏng có thể thành nhiều lần ở cùng một người, nên nhìn số người trước.");
  await expect.poll(() => page.getByTestId("errors-source").evaluateAll((els) => els.map((e) => e.getAttribute("data-source")))).toEqual(["jira", "input", "app", "github"]);
  for (const [source, name, people, today, week] of [
    ["jira", "Jira", "4", "8", "9"],
    ["input", "Thao tác bị từ chối", "1", "3", "3"],
    ["app", "Lỗi của app", "2", "2", "2"],
    ["github", "GitHub", "0", "0", "1"],
  ] as const) {
    const row = sourceRow(page, source);
    await expect(row).toContainText(name);
    await expect(row.getByTestId("errors-source-people")).toHaveText(people);
    await expect(row.getByTestId("errors-source-today")).toHaveText(today);
    await expect(row.getByTestId("errors-source-week")).toHaveText(week);
  }
  const jira = sourceRow(page, "jira");
  await expect(jira).toContainText("Gồm cả người chỉ mở Worklog Assistant: app tự đọc Jira để nhắc log giờ.");
  await expect(jira.getByTestId("errors-source-text")).toContainText("Đang lỗi từ 16:20, gần nhất lúc 17:11.");
  const input = sourceRow(page, "input").getByTestId("errors-source-text");
  await expect(input).toContainText("Nhập chưa đúng, dữ liệu vừa đổi, hoặc token của họ hết hạn.");
  await expect(input).toContainText("Người cần hỏi thăm có ở danh sách trên.");
  await expect(sourceRow(page, "app").getByTestId("errors-source-text")).toContainText("Cần người viết app sửa. Mở ra để chép rồi gửi họ.");
  await expect(sourceRow(page, "github").getByTestId("errors-source-text")).toContainText("Hôm nay không có.");
  await expect(reportButton(page, "jira")).toHaveText("Báo 4 người");
  await expect(reportButton(page, "jira")).toHaveAccessibleName("Báo 4 người bị Jira ảnh hưởng");
  await expect(page.getByTestId("errors-message")).toHaveCount(1);

  await expect(jira.getByTestId("errors-person-link").first()).toBeHidden();
  await jira.getByText("Xem tên 4 người", { exact: true }).press("Enter");
  await expect(jira.getByTestId("errors-person-link")).toHaveText([AN, BINH, HOA, THAO]);
  await jira.getByText("Xem 2 loại lỗi", { exact: true }).click();
  const token = jira.locator('[data-testid="errors-code"][data-code="jira_check_failed:unauthorized"]');
  for (const text of ["Jira không nhận token", "Worklog Assistant, 5 lần, 1 người, gần nhất lúc 17:12", "jira_check_failed:unauthorized", "POST /api/worklog-assistant/check"]) {
    await expect(token).toContainText(text);
  }
  const timeout = jira.locator('[data-testid="errors-code"][data-code="jira_failed:timeout"]');
  await expect(timeout).toContainText("Jira không trả lời kịp");
  await expect(timeout).toContainText("Worklog Assistant, 3 lần, 3 người, gần nhất lúc 17:11");
  await expect(jira.getByTestId("errors-code").first()).toHaveAttribute("data-code", "jira_check_failed:unauthorized");

  await expect(page.getByRole("heading", { name: "Lỗi hay xảy ra lúc nào" })).toBeVisible();
  await expect(page.getByTestId("errors-hours-summary")).toHaveText("15 lỗi trong 7 ngày. Nhiều nhất từ 16:00 tới trước 18:00: 8 lỗi.");
  await expect(page.getByTestId("errors-hours")).toBeVisible();
  await expect(errorsPage(page)).toContainText("Lỗi lặp lại tính vào giờ của lần đầu. Ô trống là không có lỗi, hoặc hôm đó app chưa bắt đầu ghi lỗi.");
  const hours = page.getByTestId("errors-hours-text");
  await expect(hours).toContainText("T4 30/12: 13 lỗi. 8 giờ 1 lỗi, 9 giờ 1 lỗi, 10 giờ 2 lỗi, 11 giờ 1 lỗi, 16 giờ 6 lỗi, 17 giờ 2 lỗi");
  await expect(hours).toContainText("T3 29/12: 1 lỗi. 13 giờ 1 lỗi");
  await expect(hours).toContainText("T2 28/12: không có lỗi.");

  await jira.getByTestId("errors-person-link").filter({ hasText: BINH }).click();
  await expect(page).toHaveURL(PERSON_URL, T10);
  await expect(personHeading(page, BINH)).toBeFocused(T10);
});

test("AC-10 Trang Lỗi: cột Có thể vì tách lỗi riêng, lỗi chung, lỗi trùng sự cố và lỗi của app", async ({ page, context, harness, baseURL }) => {
  await createMembers(harness, AN, BINH, "mot-phan", "chua-ro", "chung-loi", "cung-gap", "loi-app");
  await nowIs(harness, context, baseURL!, "17:20");
  await harness.seedErrors([
    jiraDown(AN, "16:20"),
    jiraDown(BINH, "16:50"),
    jiraDown(AN, "17:11"),
    badToken("mot-phan", "09:00"),
    badToken("mot-phan", "16:25", { until: "16:45", count: 4 }),
    forbidden("chua-ro", "09:00", { count: 3 }),
    forbidden("chua-ro", "16:30", { count: 2 }),
    badInput("chung-loi", "10:00", { count: 3 }),
    badInput("cung-gap", "10:30"),
    { username: "loi-app", tool: TRANSLATOR, kind: "system", code: "unhandled", source: "GET /api/translator/issues", at: at("11:00"), count: 3 },
  ]);
  await openErrors(page);

  await expect(repeatedRows(page)).toHaveCount(4);
  for (const [username, main, sub] of [
    ["mot-phan", "Jira lỗi cùng lúc", "Trùng 4 trong 5 lần."],
    ["chua-ro", "Chưa rõ", "Chỉ 2 trong 5 lần trùng lúc hệ ngoài lỗi."],
    ["chung-loi", "Nguyên nhân chung", "1 người khác cũng gặp hôm nay."],
    ["loi-app", "Lỗi của app", "Không phải do người này."],
  ] as const) {
    const reason = repeatedRow(page, username).getByTestId("errors-repeated-reason");
    await expect(reason, username).toContainText(main);
    await expect(reason, username).toContainText(sub);
  }
  // Không ai trong số này là vấn đề riêng nên không gợi ý hỏi thăm ai.
  await expect(advice(page)).not.toContainText("Nên hỏi thăm");
});

test("AC-10 Trang Lỗi: sự cố đã qua thì nói khoảng giờ, không khẳng định đã khắc phục, và soạn tin theo sự cố đã qua", async ({ page, context, harness, baseURL }) => {
  await createMembers(harness, AN, BINH);
  await nowIs(harness, context, baseURL!, "18:00");
  await harness.seedErrors([jiraDown(AN, "16:20"), jiraDown(BINH, "16:45"), jiraDown(AN, "17:11")]);
  await openErrors(page);

  await expect(summary(page)).toHaveText("3 lỗi hôm nay, đều vì Jira lỗi từ 16:20 tới 17:11", T10);
  await expect(advice(page)).toHaveText("Chưa có ai cần nhắn ngay.");
  await expect(sourceRow(page, "jira").getByTestId("errors-source-text")).toContainText(
    "Lỗi từ 16:20 tới 17:11. Từ đó chưa ai gặp lại, nhưng app không biết chắc Jira đã chạy lại chưa.",
  );
  await expect(errorsPage(page)).not.toContainText("đã khắc phục");

  await reportButton(page, "jira").click();
  await expectPrefilled(
    page,
    harness,
    [AN, BINH],
    [],
    "Chào bạn, từ 16:20 tới 17:11 ngày 30/12 Jira bị lỗi nên có thể bạn đã gặp lỗi ở Worklog Assistant. Đây không phải lỗi của bạn. Bạn thử lại giúp mình, vẫn lỗi thì nhắn mình qua chat nhé.",
  );
});

test("AC-10 Trang Lỗi: không nguồn nào quá nửa; hệ ngoài chỉ lẻ tẻ thì không có nút báo", async ({ page, context, harness, baseURL }) => {
  await createMembers(harness, AN, BINH, NAM, HOA, THAO);
  await nowIs(harness, context, baseURL!, "17:20");
  await harness.seedErrors([
    jiraDown(AN, "10:05", { count: 2 }),
    badInput(BINH, "11:00"),
    badInput(NAM, "14:00"),
    screenBroken(HOA, "08:14"),
    screenBroken(THAO, "16:00"),
  ]);
  await openErrors(page);

  await expect(summary(page)).toHaveText("6 lỗi hôm nay, không nguồn nào chiếm quá nửa", T10);
  await expect(advice(page)).toHaveText("Chưa có ai cần nhắn ngay.");
  await expect(page.getByTestId("errors-repeated-empty")).toHaveText("Hôm nay chưa ai gặp một lỗi từ 3 lần.");
  await expect(repeatedRows(page)).toHaveCount(0);
  await expect(sourceRow(page, "jira").getByTestId("errors-source-text")).toContainText("Lẻ tẻ, chưa thành sự cố. Chưa cần báo ai.");
  await expect(sourceRow(page, "input").getByTestId("errors-source-text")).toContainText("Chưa cần làm gì, chưa ai gặp một lỗi từ 3 lần.");
  await expect(page.getByTestId("errors-message")).toHaveCount(0);
  await expect(page.getByTestId("errors-hours-summary")).toHaveText("6 lỗi trong 7 ngày. Chưa thấy giờ nào nhiều hẳn.");
});

test("AC-10 Trang Lỗi: lỗi việc app tự chạy không lấn lỗi có người gặp; key AI chung bị từ chối thì chỉ chỗ thay key", async ({ page, context, harness, baseURL }) => {
  await createMembers(harness, AN, BINH, NAM);
  await nowIs(harness, context, baseURL!, "17:20");
  await harness.seedErrors([
    aiKeyRejected(AN, "09:05"),
    aiKeyRejected(BINH, "09:30"),
    aiKeyRejected(null, "10:00", { until: "10:05", count: 96 }),
    badInput(NAM, "11:00"),
  ]);
  await openErrors(page);

  await expect(summary(page)).toHaveText("99 lỗi hôm nay, lỗi có người gặp phần lớn vì AI lỗi từ 09:05 tới 10:05", T10);
  await expect(advice(page)).toHaveText("Cần kiểm tra key AI chung.");
  const ai = sourceRow(page, "ai");
  await expect(ai.getByTestId("errors-source-people")).toHaveText("2");
  await expect(ai.getByTestId("errors-source-today")).toHaveText("98");
  await expect(ai.getByTestId("errors-source-text")).toContainText("Key AI chung bị từ chối: thay key ở Cài đặt AI.");
  await expect(ai.getByTestId("errors-source-text")).toContainText("96 lần là việc app tự chạy, không biết ai bị ảnh hưởng.");
  await expect(reportButton(page, "ai")).toHaveText("Báo 2 người");

  const fix = ai.getByTestId("errors-fix-link");
  await expect(fix).toHaveText("Cài đặt AI");
  await fix.click();
  await expect(page).toHaveURL(/\/admin\/ai-settings$/, T10);
});

test("AC-10 Trang Lỗi: hôm nay chưa có lỗi nào thì nói rõ và chỉ còn số liệu 7 ngày", async ({ page, context, harness, baseURL }) => {
  await createMembers(harness, AN, HOA);
  await nowIs(harness, context, baseURL!, "09:00");
  await harness.seedErrors([screenBroken(HOA, "10:00", { daysAgo: 1 }), jiraDown(AN, "23:50", { daysAgo: 1 })]);
  await openErrors(page);

  await expect(summary(page)).toHaveText("Hôm nay chưa có lỗi nào", T10);
  await expect(page.getByTestId("errors-repeated")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Lỗi 7 ngày qua đến từ đâu" })).toBeVisible();
  for (const source of ["app", "jira"]) {
    const row = sourceRow(page, source);
    await expect(row.getByTestId("errors-source-today")).toHaveText("0");
    await expect(row.getByTestId("errors-source-week")).toHaveText("1");
    await expect(row.getByTestId("errors-source-text")).toContainText("Hôm nay không có.");
  }
  await expect(page.getByTestId("errors-message")).toHaveCount(0);
  await expect(page.getByTestId("errors-hours-summary")).toHaveText("2 lỗi trong 7 ngày. Chưa thấy giờ nào nhiều hẳn.");
});

test("AC-10 Trang Lỗi: 7 ngày qua không có lỗi nào thì gợi ý vì sao người báo lỗi mà ở đây không thấy", async ({ page, context, harness, baseURL }) => {
  await createMembers(harness, AN);
  await nowIs(harness, context, baseURL!, "09:00");
  // Ngày thứ tám trở về trước không tính.
  await harness.seedErrors([screenBroken(AN, "10:00", { daysAgo: 7 })]);
  await openErrors(page);

  await expect(summary(page)).toHaveText("7 ngày qua chưa có lỗi nào", T10);
  await expect(errorsPage(page)).toContainText(
    "Có người báo app lỗi mà ở đây không thấy: có thể họ chưa đăng nhập, hoặc máy họ không kết nối được tới app. Hai trường hợp đó app không ghi được.",
  );
  await expect(page.getByTestId("errors-repeated")).toHaveCount(0);
  await expect(page.getByTestId("errors-source")).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// AC-11
// ---------------------------------------------------------------------------

test("AC-11 Lỗi của app: mở ra thấy mã, tool, chỗ, giờ, số người và chép được để gửi người viết app, không có tên ai", async ({ page, context, harness, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await createMembers(harness, HOA, AN);
  await nowIs(harness, context, baseURL!, "12:00");
  await harness.seedErrors([screenBroken(HOA, "08:14"), screenBroken(AN, "10:20", { until: "10:31", count: 2 }), backupBusy(null, "03:00")]);
  await openErrors(page);

  const app = sourceRow(page, "app");
  await expect(app.getByTestId("errors-source-text")).toContainText("1 lần là việc app tự chạy, không của ai.");
  await app.getByText("Xem 2 loại lỗi", { exact: true }).click();
  const render = app.locator('[data-testid="errors-code"][data-code="render_failed"]');
  for (const text of ["Màn hình không hiện được", "Todo, 3 lần, 2 người, gần nhất lúc 10:31", "render_failed", "pages-C1a2B3d4.js:14:8812", "Bắt đầu lúc 08:14, 10:20"]) {
    await expect(render).toContainText(text);
  }
  const backup = app.locator('[data-testid="errors-code"][data-code="backup_failed:busy"]');
  for (const text of ["Sao lưu hỏng vì dữ liệu đang bận", "Toàn app, 1 lần, việc app tự chạy, lúc 03:00", "backup_failed:busy"]) await expect(backup).toContainText(text);

  const copy = app.getByTestId("errors-copy");
  await expect(copy).toHaveText("Chép để gửi người viết app");
  await copy.click();
  await expect(app.getByRole("status").filter({ hasText: "Đã sao chép" })).toBeVisible();
  await expect(copy).toBeFocused();
  await expect
    .poll(() => page.evaluate(async () => (await navigator.clipboard.readText()).replace(/\r\n/g, "\n").trimEnd()))
    .toBe(
      [
        "Lỗi của Bridge Tools, ngày 30/12/2026",
        "1. render_failed (Màn hình không hiện được)",
        "   Tool: Todo (todo)",
        "   Chỗ: pages-C1a2B3d4.js:14:8812",
        "   Số lần: 3, số người: 2",
        "   Lúc (giờ VN): 08:14, 10:20; lần cuối 10:31",
        "2. backup_failed:busy (Sao lưu hỏng vì dữ liệu đang bận)",
        "   Tool: Toàn app (app)",
        "   Chỗ: backup",
        "   Số lần: 1, việc app tự chạy",
        "   Lúc (giờ VN): 03:00",
      ].join("\n"),
    );
});

// ---------------------------------------------------------------------------
// AC-12
// ---------------------------------------------------------------------------

test("AC-12 Trang lỗi của một người: trùng hết sự cố thì chưa chắc người đó sai; quay về đúng chỗ; soạn tin cho riêng họ", async ({ page, context, harness, baseURL }) => {
  await givenJiraOngoing(harness, context, baseURL!);
  await openErrors(page);
  await personLink(page, HOA).click();

  await expect(page).toHaveURL(PERSON_URL, T10);
  await expect(personHeading(page, HOA)).toBeFocused(T10);
  await expect(personSummary(page)).toHaveText("Chưa chắc hoa-le làm sai: cả 5 lần lỗi hôm nay đều trùng lúc Jira lỗi");
  await expect(personAdvice(page)).toContainText("Trước 16:20 hoa-le không gặp lỗi nào hôm nay.");
  await expect(personAdvice(page)).toContainText("hoa-le nằm trong 4 người bị Jira ảnh hưởng. Đã báo cả nhóm thì không cần nhắn riêng.");
  await expect(personAdvice(page)).toContainText("Khi Jira chạy lại mà hoa-le vẫn gặp lỗi này thì mới là vấn đề riêng.");

  await expect(page.getByRole("heading", { name: "Từng lần lỗi, cạnh lúc hệ ngoài lỗi" })).toBeVisible();
  const outage = page.locator('[data-testid="person-errors-group"][data-service="jira"]');
  await expect(outage).toContainText("Jira đang lỗi từ 16:20, gần nhất lúc 17:11");
  await expect(outage).toContainText("4 người bị ảnh hưởng");
  await expect(personRows(page)).toHaveCount(3);
  await expect(personRows(page).nth(0)).toContainText("16:25 – 16:31");
  await expect(personRows(page).nth(0)).toContainText("3 lần");
  await expect(personRows(page).nth(1)).toContainText("16:58");
  await expect(personRows(page).nth(2)).toContainText("17:12");
  for (let i = 0; i < 3; i++) {
    const row = personRows(page).nth(i);
    await expect(row).toHaveAttribute("data-code", "jira_check_failed:unauthorized");
    await expect(row).toHaveAttribute("data-outage", "jira");
    for (const text of ["Worklog Assistant", "Jira không nhận token", "jira_check_failed:unauthorized"]) await expect(row).toContainText(text);
  }

  const back = page.getByTestId("errors-back");
  await expect(back).toHaveText("Lỗi");
  await back.click();
  await expect(page).toHaveURL(/\/admin\/errors$/);
  await expect(personLink(page, HOA)).toBeFocused(T10);

  await personLink(page, HOA).click();
  await expect(personMessage(page)).toHaveText("Soạn tin cho hoa-le", T10);
  await personMessage(page).click();
  await expectPrefilled(page, harness, [HOA], [NAM, AN, BINH, THAO], jiraOngoingMessage);
});

test("AC-12 Trang lỗi của một người: lẫn lộn thì tách lỗi riêng, khuyên hỏi thăm và soạn tin về lỗi riêng", async ({ page, context, harness, baseURL }) => {
  await createMembers(harness, NAM, AN, BINH);
  await nowIs(harness, context, baseURL!, "17:20");
  await harness.seedErrors([
    jiraDown(AN, "16:20"),
    jiraDown(BINH, "16:50"),
    noTicket(NAM, "09:10", { until: "09:17", count: 3 }),
    noTicket(NAM, "10:00"),
    noTicket(NAM, "11:00"),
    badToken(NAM, "16:30"),
    badToken(NAM, "16:40"),
  ]);
  await openErrors(page);
  await personLink(page, NAM).click();

  await expect(personSummary(page)).toHaveText("5 trong 7 lần lỗi hôm nay không trùng lúc hệ ngoài lỗi", T10);
  await expect(personAdvice(page)).toContainText("Nên hỏi nam-tran đang vướng gì ở Worklog Assistant.");
  await expect(page.getByTestId("person-errors")).toContainText("Không trùng lúc hệ ngoài nào lỗi");
  const outage = page.locator('[data-testid="person-errors-group"][data-service="jira"]');
  await expect(outage).toContainText("Jira đang lỗi từ 16:20, gần nhất lúc 16:50");
  await expect(outage).toContainText("3 người bị ảnh hưởng");
  await expect(personRows(page)).toHaveCount(5);
  await expect(personRows(page).nth(0)).toContainText("09:10 – 09:17");
  await expect(personRows(page).nth(0)).toContainText("Jira không tìm thấy ticket");
  await expect(page.locator('[data-testid="person-error"][data-outage="jira"]')).toHaveCount(2);

  await personMessage(page).click();
  await expectPrefilled(
    page,
    harness,
    [NAM],
    [AN, BINH],
    'Chào nam-tran, mình thấy ngày 30/12 bạn gặp lỗi "Jira không tìm thấy ticket" 5 lần ở Worklog Assistant. Bạn có đang vướng không? Nhắn mình qua chat nếu cần giúp nhé.',
  );
});

test("AC-12 Trang lỗi của một người: không có lỗi hôm nay thì gợi ý vì sao; đường dẫn sai thì báo không tìm thấy", async ({ page, context, harness, baseURL }) => {
  await createMembers(harness, CHI);
  await nowIs(harness, context, baseURL!, "09:00");
  await harness.seedErrors([badInput(CHI, "10:00", { daysAgo: 1 })]);

  await page.goto(`/admin/errors/${await harness.userIdOf(CHI)}`);
  await expect(personSummary(page)).toHaveText("Hôm nay chi-vu chưa gặp lỗi nào", T10);
  await expect(personAdvice(page)).toContainText(
    "chi-vu báo lỗi mà ở đây không thấy: có thể chi-vu chưa đăng nhập, hoặc máy của chi-vu không kết nối được tới app. Hai trường hợp đó app không ghi được.",
  );
  await expect(personRows(page)).toHaveCount(0);
  await expect(personMessage(page)).toHaveCount(0);

  await page.goto("/admin/errors/999999");
  const missing = page.getByTestId("person-errors-not-found");
  await expect(missing).toContainText("Không tìm thấy người này", T10);
  await expect(missing).toContainText("Đường dẫn có thể sai, hoặc tài khoản không còn.");
  await missing.getByRole("link", { name: "Về trang Lỗi" }).click();
  await expect(page).toHaveURL(/\/admin\/errors$/);
  await expect(summary(page)).toBeVisible(T10);
});

test("AC-12 Trang lỗi của một người: tài khoản đang khoá và chính admin thì không có nút soạn tin", async ({ page, context, harness, baseURL }) => {
  await createMembers(harness, KHOA);
  await nowIs(harness, context, baseURL!, "12:00");
  await harness.seedErrors([
    badInput(KHOA, "09:00", { count: 3 }),
    badInput(ADMIN, "10:00", { count: 3, code: "sticky_name_taken" }),
  ]);
  await harness.lockAccount(KHOA);
  await openErrors(page);

  // Tài khoản khoá không có trong danh sách lặp lại; không ai trong hai người này được gợi ý hỏi thăm.
  await expect(repeatedRows(page)).toHaveCount(1);
  await expect(repeatedRows(page)).toContainText(ADMIN);
  await expect(advice(page)).toHaveText("Chưa có ai cần nhắn ngay.");
  const input = sourceRow(page, "input");
  await input.getByText("Xem tên 2 người", { exact: true }).click();
  await expect(input.getByTestId("errors-people")).toContainText("(đã khoá)");
  await expect(input.getByTestId("errors-people")).toContainText("(bạn)");

  await input.getByTestId("errors-person-link").filter({ hasText: KHOA }).click();
  await expect(personSummary(page)).toHaveText("3 lần lỗi hôm nay, không lần nào trùng lúc hệ ngoài lỗi", T10);
  await expect(personAdvice(page)).toContainText("Tài khoản này đang khoá nên không nhận được tin.");
  await expect(page.getByRole("heading", { name: "Từng lần lỗi hôm nay" })).toBeVisible();
  await expect(personMessage(page)).toHaveCount(0);
  // Không có link "Xem từng lần" của người vừa xem thì focus về tiêu đề trang.
  await page.getByTestId("errors-back").click();
  await expect(errorsHeading(page)).toBeFocused(T10);

  await personLink(page, ADMIN).click();
  await expect(personAdvice(page)).toContainText("Đây là tài khoản của bạn.", T10);
  await expect(personMessage(page)).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// AC-13
// ---------------------------------------------------------------------------

test("AC-13 Soạn tin: Báo N người điền sẵn người bị ảnh hưởng, trừ chính admin và tài khoản khoá, sửa được rồi mới gửi", async ({ page, context, harness, baseURL }) => {
  await createMembers(harness, AN, BINH, CHI, KHOA);
  await nowIs(harness, context, baseURL!, "17:20");
  await harness.seedErrors([jiraDown(AN, "16:20"), jiraDown(BINH, "16:40"), jiraDown(KHOA, "16:55"), jiraDown(ADMIN, "17:11")]);
  await harness.lockAccount(KHOA);
  await openErrors(page);

  await expect(sourceRow(page, "jira").getByTestId("errors-source-people")).toHaveText("4");
  await expect(reportButton(page, "jira")).toHaveText("Báo 2 người");
  await reportButton(page, "jira").click();
  await expectPrefilled(page, harness, [AN, BINH], [CHI], jiraOngoingMessage);
  await expect(personBox(page, KHOA)).toHaveCount(0);

  const edited = `${jiraOngoingMessage}\n本日中にもう一度お試しください。`;
  await bodyBox(page).fill(edited);
  await page.getByRole("button", { name: "Gửi tin", exact: true }).click();
  await expect(page.getByTestId("message-sent")).toContainText("Đã gửi cho 2 người", T10);
  const [row] = await harness.sentMessages();
  expect(row).toMatchObject({ level: "important", body: edited, recipients: 2 });
  expect(await harness.messageReaders(row!.id)).toEqual({ read: [], unread: [AN, BINH] });
});

// ---------------------------------------------------------------------------
// AC-14
// ---------------------------------------------------------------------------

test("AC-14 Menu: mục Lỗi nằm giữa Mức sử dụng và Nhắn tin, sáng ở cả trang Lỗi lẫn trang lỗi của một người", async ({ page, context, harness, baseURL }) => {
  await createMembers(harness, HOA);
  await nowIs(harness, context, baseURL!, "12:00");
  await harness.seedErrors([badInput(HOA, "09:00", { count: 3 })]);
  await page.goto("/admin/members");

  const sidebar = page.getByTestId("app-sidebar");
  const ops = sidebar.locator('[data-nav-group="ops"]');
  await expect.poll(() => ops.locator("a").evaluateAll((els) => els.map((e) => e.getAttribute("data-testid"))), T10).toEqual(["nav-attention", "nav-usage", "nav-errors", "nav-speed", "nav-data", "nav-messages"]);
  const nav = sidebar.getByTestId("nav-errors");
  await expect(nav).toHaveText("Lỗi");
  await nav.click();
  await expect(page).toHaveURL(/\/admin\/errors$/, T10);
  await expect(errorsHeading(page)).toBeVisible(T10);
  await expect(nav).toHaveAttribute("aria-current", "page");

  await personLink(page, HOA).click();
  await expect(personHeading(page, HOA)).toBeVisible(T10);
  await expect(nav).toHaveAttribute("aria-current", "page");
});

test("AC-14 Menu: member không thấy mục Lỗi, mở thẳng đường dẫn thì thấy trang chưa được cấp quyền", async ({ page, context, harness, baseURL }) => {
  await createMembers(harness, AN);
  await harness.setAccess(AN, [{ tool: TODO }]);
  // Đối chứng: admin có mục này.
  await page.goto("/admin/members");
  await expect(page.getByTestId("nav-errors")).toBeVisible(T10);
  const id = await harness.userIdOf(AN);

  await actAs(harness, context, baseURL!, AN);
  await page.goto("/todo");
  await expect(page.getByTestId("nav-todo-board")).toBeVisible(T10);
  await expect(page.getByTestId("nav-errors")).toHaveCount(0);
  for (const path of ["/admin/errors", `/admin/errors/${id}`]) {
    await page.goto(path);
    await expect(page.getByTestId("no-access-page")).toHaveAttribute("data-tool", "admin", T10);
    await expect(errorsPage(page)).toHaveCount(0);
    await expect(personPage(page)).toHaveCount(0);
  }
});

// ---------------------------------------------------------------------------
// Các trạng thái tải và màn hẹp (mục UI)
// ---------------------------------------------------------------------------

/** Giữ rồi làm hỏng request khớp `url`; `heal()` cho các lần sau đi qua. */
async function breakRequests(page: Page, url: string) {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  let broken = true;
  await page.route(url, async (route) => {
    if (!broken) return route.continue();
    await held;
    await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "internal" }) });
  });
  return { release: () => release(), heal: () => void (broken = false), breakAgain: () => void (broken = true) };
}

test("Trang Lỗi: đang tải, tải lỗi rồi Thử lại, quay lại tab mà tải hỏng thì giữ số cũ", async ({ page, context, harness, baseURL }) => {
  await createMembers(harness, AN);
  await nowIs(harness, context, baseURL!, "12:00");
  await harness.seedErrors([badInput(AN, "09:00")]);

  const api = await breakRequests(page, "**/api/admin/errors");
  await page.goto("/admin/errors");
  await expect(page.getByTestId("errors-loading")).toHaveText("Đang tải số liệu…", T10);
  api.release();
  const error = page.getByTestId("errors-error");
  await expect(error).toContainText("Không tải được số liệu", T10);
  await expect(error).toContainText("Kiểm tra app còn chạy rồi thử lại.");
  await expect(summary(page)).toHaveCount(0);

  api.heal();
  await page.getByTestId("errors-retry").click();
  await expect(summary(page)).toContainText("1 lỗi hôm nay", T10);
  await expect(error).toHaveCount(0);
  await expect(errorsHeading(page)).toBeFocused();

  api.breakAgain();
  await returnToTab(page);
  await expect(page.getByTestId("errors-refresh-error")).toHaveText("Chưa cập nhật được. Đang hiện số liệu của lần tải trước.", T10);
  await expect(summary(page)).toContainText("1 lỗi hôm nay");

  // Tải được lại thì số mới hiện ra và câu báo mất.
  await harness.seedErrors([badInput(AN, "11:00")]);
  api.heal();
  await returnToTab(page);
  await expect(summary(page)).toContainText("2 lỗi hôm nay", T10);
  await expect(page.getByTestId("errors-refresh-error")).toHaveCount(0);
});

test("Trang lỗi của một người: đang tải, tải lỗi rồi Thử lại, quay lại tab mà tải hỏng thì giữ số cũ", async ({ page, context, harness, baseURL }) => {
  await createMembers(harness, AN);
  await nowIs(harness, context, baseURL!, "12:00");
  await harness.seedErrors([badInput(AN, "09:00")]);
  const id = await harness.userIdOf(AN);

  const api = await breakRequests(page, "**/api/admin/errors/people/*");
  await page.goto(`/admin/errors/${id}`);
  await expect(page.getByTestId("person-errors-loading")).toHaveText("Đang tải số liệu…", T10);
  api.release();
  const error = page.getByTestId("person-errors-error");
  await expect(error).toContainText("Không tải được số liệu", T10);
  await expect(error).toContainText("Kiểm tra app còn chạy rồi thử lại.");

  api.heal();
  await page.getByTestId("person-errors-retry").click();
  await expect(personRows(page)).toHaveCount(1, T10);
  await expect(personHeading(page, AN)).toBeFocused();

  api.breakAgain();
  await returnToTab(page);
  await expect(page.getByTestId("person-errors-refresh-error")).toHaveText("Chưa cập nhật được. Đang hiện số liệu của lần tải trước.", T10);
  await expect(personRows(page)).toHaveCount(1);
});

test("Trang Lỗi và trang của một người: màn hẹp 480px không tràn ngang", async ({ page, context, harness, baseURL }) => {
  await givenJiraOngoing(harness, context, baseURL!);
  await page.setViewportSize({ width: 480, height: 800 });
  await openErrors(page);

  await expect(repeatedRows(page)).toHaveCount(2);
  await expect(reportButton(page, "jira")).toBeVisible();
  await expect(page.getByTestId("errors-hours")).toBeVisible();
  const jira = sourceRow(page, "jira");
  await jira.getByText("Xem tên 4 người", { exact: true }).click();
  await jira.getByText("Xem 2 loại lỗi", { exact: true }).click();
  await expect(jira.getByTestId("errors-code").first()).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  await personLink(page, HOA).click();
  await expect(personRows(page)).toHaveCount(3, T10);
  await expect(personMessage(page)).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});
