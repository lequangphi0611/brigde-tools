// @story: 234
import { test, expect, type Harness, type SeedAbout, type SeedError, type SeedMachineReading, type SeedTiming } from "../support/harness";
import type { BrowserContext, Locator, Page } from "@playwright/test";

/**
 * Biết đã báo ai, lúc nào, phần màn hình (AC-11 – AC-14). Given (tài khoản, sổ lỗi, số đo, giờ, tin do người khác gửi) dựng bằng harness qua
 * API thật; hành vi cần khoá chỉ đi qua giao diện. Không chặn hay giả response nào.
 *
 * Giờ: "hôm nay" là thứ Tư 30/12/2026 giờ VN; mọi giờ trong file là giờ VN. 1 GB = 1024^3 byte.
 */
test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

const T10 = { timeout: 10_000 };
const ADMIN = "fake-user";
const BOSS = "sep-hai";
const PASSWORD = "mat-khau-thanh-vien-234";
const AN = "an-pham";
const BINH = "binh-do";
const CHI = "chi-vu";
const HOA = "hoa-le";
const KHOA = "da-khoa";

const WORKLOG = "worklog-assistant";
const TODO = "todo";
const TOKEN_CODE = "jira_check_failed:unauthorized";
const TOKEN = "Jira không nhận token";
const TICKET = "Jira không tìm thấy ticket";

const JIRA_MESSAGE = "Chào bạn, Jira đang lỗi từ 16:20 ngày 30/12 nên Worklog Assistant có thể báo lỗi. Đây không phải lỗi của bạn, chưa cần đổi token hay làm gì thêm. Lát nữa bạn thử lại nhé.";
const TICKET_MESSAGE = 'Chào hoa-le, mình thấy ngày 30/12 bạn gặp lỗi "Jira không tìm thấy ticket" 3 lần ở Worklog Assistant. Bạn có đang vướng không? Nhắn mình qua chat nếu cần giúp nhé.';

const OUTAGE_HINT = "Trang Cần xử lý, Lỗi và Tốc độ sẽ thôi nhắc báo những người nhận. Viết chuyện khác thì bỏ chọn.";
const ASK_HINT = "Trang Cần xử lý và Lỗi sẽ thôi nhắc hỏi những người nhận. Viết chuyện khác thì bỏ chọn.";
const ABOUT_JIRA = "Ghi là đã báo lần Jira lỗi từ 16:20 ngày 30/12";
const aboutAsk = (label: string) => `Ghi là đã hỏi về lỗi “${label}” ở Worklog Assistant`;

// ---------------------------------------------------------------------------
// Given
// ---------------------------------------------------------------------------

/** `time` giờ VN hôm nay. */
const at = (time: string) => new Date(`2026-12-30T${time}:00+07:00`).toISOString();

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

const jiraError = (username: string | null, time: string): SeedError => ({ username, tool: WORKLOG, kind: "external", code: "jira_failed:timeout", source: "GET /api/worklog-assistant/day", at: at(time) });
const badToken = (username: string, time: string, count: number): SeedError => ({ username, tool: WORKLOG, kind: "input", code: TOKEN_CODE, source: "POST /api/worklog-assistant/check", at: at(time), count });
const noTicket = (username: string, time: string, count: number): SeedError => ({ username, tool: WORKLOG, kind: "input", code: "worklog_refused:not_found", source: "POST /api/worklog-assistant/log", at: at(time), count });

/** Jira: 6 trong 10 lần gọi hỏng lúc `time`. */
const failingJira = (time: string): SeedTiming[] => [
  { at: at(time), tool: WORKLOG, kind: "external", name: "jira", ms: 300, times: 4, outcome: "ok" },
  { at: at(time), tool: WORKLOG, kind: "external", name: "jira", ms: 300, times: 6, outcome: "failed" },
];

/** Lúc 17:20, Jira đang lỗi từ 16:20: an, binh, chính admin và một tài khoản khoá bị. chi chưa bị. Người cần báo: an, binh. */
async function givenJiraOutage(harness: Harness, context: BrowserContext, baseURL: string) {
  await createMembers(harness, AN, BINH, CHI, KHOA);
  await nowIs(harness, context, baseURL, "17:20");
  await harness.lockAccount(KHOA);
  await harness.seedSpeed({ timings: failingJira("16:30") });
  await harness.seedErrors([jiraError(AN, "16:20"), jiraError(BINH, "16:50"), jiraError(ADMIN, "16:55"), jiraError(KHOA, "17:00"), jiraError(AN, "17:11")]);
}

const ONGOING: SeedAbout = { kind: "outage", service: "jira", from: at("16:20"), to: null };
const report = (harness: Harness, usernames: string[], from = ADMIN, about: SeedAbout = ONGOING) =>
  harness.sendMessage({ to: { kind: "people", usernames }, level: "important", body: JIRA_MESSAGE, about }, from);

// ---------------------------------------------------------------------------
// Màn hình
// ---------------------------------------------------------------------------

const toSelect = (page: Page) => page.getByRole("combobox", { name: "Gửi tới", exact: true });
const bodyBox = (page: Page) => page.getByRole("textbox", { name: "Nội dung", exact: true });
const personBox = (page: Page, username: string) => page.getByTestId("message-people").getByRole("checkbox", { name: new RegExp(username) });
const aboutBox = (page: Page) => page.getByRole("checkbox", { name: /^Ghi là đã / });

/** Hộp soạn tin đã điền sẵn đúng người và nội dung. */
async function expectPrefilled(page: Page, chosen: string[], notChosen: string[], body: string) {
  await expect(page).toHaveURL(/\/admin\/messages$/, T10);
  await expect(toSelect(page).locator("option:checked")).toHaveText("Chọn từng người…", T10);
  for (const name of chosen) await expect(personBox(page, name)).toBeChecked();
  for (const name of notChosen) await expect(personBox(page, name)).not.toBeChecked();
  await expect(page.getByTestId("message-people-count")).toContainText(`Đã chọn ${chosen.length} người`);
  await expect(bodyBox(page)).toHaveValue(body);
}
/** Ô "Ghi là đã …": có, tick sẵn, đúng nhãn và gợi ý. */
async function expectAboutBox(page: Page, label: string, hint: string) {
  const box = page.getByRole("checkbox", { name: label, exact: true });
  await expect(box).toBeChecked(T10);
  await expect(box).toHaveAccessibleDescription(hint);
  await expect(page.getByTestId("message-about")).toBeVisible();
}
async function send(page: Page, recipients: number) {
  await page.getByRole("button", { name: "Gửi tin", exact: true }).click();
  await expect(page.getByTestId("message-sent")).toContainText(`Đã gửi cho ${recipients} người`, T10);
}

const attentionItem = (page: Page, id: string) => page.locator(`[data-testid="attention-item"][data-id="${id}"]`);
const stuckId = (code: string) => `stuck:${WORKLOG}:${code}`;
const jiraSource = (page: Page) => page.locator('[data-testid="errors-source"][data-source="jira"]');
const repeatedRow = (page: Page, username: string, code: string) => page.locator(`[data-testid="errors-repeated-row"][data-code="${code}"]`).filter({ hasText: username });
const personPage = (page: Page) => page.getByTestId("person-errors-page");
const personAdvice = (page: Page) => page.getByTestId("person-errors-advice");

async function openAttention(page: Page) {
  await page.goto("/admin/attention");
  await expect(page.getByTestId("attention-summary")).toBeVisible(T10);
}
async function openErrors(page: Page) {
  await page.goto("/admin/errors");
  await expect(page.getByTestId("errors-summary")).toBeVisible(T10);
}
async function openPerson(page: Page, harness: Harness, username: string) {
  await page.goto(`/admin/errors/${await harness.userIdOf(username)}`);
  await expect(page.getByTestId("person-errors-summary")).toBeVisible(T10);
}

/** Ba trang nói về sự cố Jira: chỗ của dòng "đã báo", nút báo và câu giục. */
interface Surface {
  readonly name: string;
  readonly path: string;
  readonly nav: string;
  /** Khối của Jira: có khi trang đã tải xong. */
  readonly jira: (page: Page) => Locator;
  readonly told: (page: Page) => Locator;
  readonly button: (page: Page) => Locator;
  /** Chưa báo ai: câu giục còn nguyên, `count` người. */
  readonly urging: (page: Page, count: number) => Promise<void>;
  readonly partial: (page: Page, count: number) => Promise<void>;
  /** Báo hết: không còn câu giục. */
  readonly done: (page: Page) => Promise<void>;
}

const attentionTodo = (page: Page) => attentionItem(page, "service:jira").getByTestId("attention-item-todo");
const ATTENTION: Surface = {
  name: "Cần xử lý",
  path: "/admin/attention",
  nav: "nav-attention",
  jira: (page) => attentionItem(page, "service:jira"),
  told: (page) => attentionItem(page, "service:jira").getByTestId("attention-told"),
  button: (page) => page.locator('[data-testid="attention-message"][data-service="jira"]'),
  urging: async (page, count) => expect(attentionTodo(page)).toHaveText(`Chưa báo thì nên báo ${count} người bị ảnh hưởng, để họ biết không phải lỗi của mình.`, T10),
  partial: async (page, count) => expect(attentionTodo(page)).toHaveText(`Còn ${count} người chưa được báo, nên báo nốt để họ biết không phải lỗi của mình.`, T10),
  done: async (page) => {
    await expect(attentionTodo(page)).toHaveText("Thử mở Jira trên máy chạy app. Không vào được thì do Jira hoặc do mạng.", T10);
    await expect(attentionItem(page, "service:jira")).not.toContainText("Không có ai khác để báo.");
  },
};
const ERRORS: Surface = {
  name: "Lỗi",
  path: "/admin/errors",
  nav: "nav-errors",
  jira: jiraSource,
  told: (page) => jiraSource(page).getByTestId("errors-told"),
  button: (page) => page.locator('[data-testid="errors-message"][data-source="jira"]'),
  urging: async (page, count) => expect(page.getByTestId("errors-advice")).toHaveText(`Nên báo ${count} người đang bị Jira ảnh hưởng.`, T10),
  partial: async (page, count) => expect(page.getByTestId("errors-advice")).toHaveText(`Còn ${count} người bị Jira ảnh hưởng chưa được báo.`, T10),
  done: async (page) => expect(page.getByTestId("errors-advice")).toHaveText("Không còn ai cần nhắn ngay.", T10),
};
const speedPlace = (page: Page) => page.locator('[data-testid="speed-place"][data-place="jira"]');
const SPEED: Surface = {
  name: "Tốc độ",
  path: "/admin/speed",
  nav: "nav-speed",
  jira: speedPlace,
  told: (page) => speedPlace(page).getByTestId("speed-told"),
  button: (page) => page.locator('[data-testid="speed-message"][data-service="jira"]'),
  urging: async (page, count) => expect(page.getByTestId("speed-advice")).toHaveText(`Nên báo ${count} người đang bị Jira ảnh hưởng.`, T10),
  partial: async (page, count) => expect(page.getByTestId("speed-advice")).toHaveText(`Còn ${count} người bị Jira ảnh hưởng chưa được báo.`, T10),
  done: async (page) => expect(page.getByTestId("speed-advice")).toHaveCount(0),
};
const SURFACES: readonly Surface[] = [ATTENTION, ERRORS, SPEED];

async function open(page: Page, surface: Surface) {
  await page.goto(surface.path);
  await expect(surface.jira(page)).toBeVisible(T10);
}
/** Quay lại như người dùng: bấm mục menu, không tải lại trang. */
async function backByMenu(page: Page, surface: Surface) {
  await page.getByTestId(surface.nav).click();
  await expect(page).toHaveURL(new RegExp(`${surface.path}$`), T10);
  await expect(surface.jira(page)).toBeVisible(T10);
}
async function expectNotTold(page: Page, surface: Surface, count: number) {
  await expect(surface.button(page)).toHaveText(`Báo ${count} người`, T10);
  await surface.urging(page, count);
  await expect(surface.told(page)).toHaveCount(0);
}
async function expectAllTold(page: Page, surface: Surface, line: string) {
  await expect(surface.told(page)).toHaveText(line, T10);
  await surface.done(page);
  await expect(surface.button(page)).toHaveCount(0);
}

// ---------------------------------------------------------------------------
// AC-11: Báo xong quay lại
// ---------------------------------------------------------------------------

for (const surface of SURFACES) {
  test(`AC-11 Báo xong quay lại, trang ${surface.name}: đã báo ai lúc nào; có thêm người thì nút chỉ điền người còn lại`, async ({ page, context, harness, baseURL }) => {
    await givenJiraOutage(harness, context, baseURL!);
    await open(page, surface);
    await expectNotTold(page, surface, 2);

    await surface.button(page).click();
    await expectPrefilled(page, [AN, BINH], [CHI], JIRA_MESSAGE);
    await expectAboutBox(page, ABOUT_JIRA, OUTAGE_HINT);
    await send(page, 2);
    await expect(aboutBox(page)).toHaveCount(0);

    await backByMenu(page, surface);
    // Admin cũng bị ảnh hưởng và là người gửi: không tính vào số đã báo.
    await expectAllTold(page, surface, "Bạn đã báo 2 người lúc 17:20.");

    await harness.setClock(at("17:30"));
    await harness.seedErrors([jiraError(CHI, "17:25")]);
    await open(page, surface);
    await expect(surface.told(page)).toHaveText("Bạn đã báo 2 người lúc 17:20.", T10);
    await surface.partial(page, 1);
    await expect(surface.button(page)).toHaveText("Báo 1 người còn lại");
    await expect(surface.button(page)).toHaveAccessibleName("Báo 1 người còn lại bị Jira ảnh hưởng");

    await surface.button(page).click();
    await expectPrefilled(page, [CHI], [AN, BINH], JIRA_MESSAGE);
    await expectAboutBox(page, ABOUT_JIRA, OUTAGE_HINT);
    await send(page, 1);

    await backByMenu(page, surface);
    await expectAllTold(page, surface, "Đã báo 3 người, lần cuối do bạn gửi lúc 17:30.");
  });
}

test("AC-11 Báo xong quay lại: admin khác thấy ai đã gửi, người gửi không nằm trong số cần báo, báo nhiều lần thì nêu lần cuối", async ({ page, context, harness, baseURL }) => {
  await givenJiraOutage(harness, context, baseURL!);
  await harness.createAccount({ username: BOSS, password: PASSWORD, role: "admin" });
  await report(harness, [AN, BINH]);
  await actAs(harness, context, baseURL!, BOSS);

  for (const surface of SURFACES) {
    await open(page, surface);
    await expectAllTold(page, surface, `${ADMIN} đã báo 2 người lúc 17:20.`);
  }

  await harness.setClock(at("17:30"));
  await harness.seedErrors([jiraError(CHI, "17:25")]);
  await report(harness, [CHI]);
  for (const surface of SURFACES) {
    await open(page, surface);
    await expectAllTold(page, surface, `Đã báo 3 người, lần cuối do ${ADMIN} gửi lúc 17:30.`);
  }
});

test("AC-11 Báo xong quay lại: báo một phần thì danh sách tên ở trang Lỗi ghi ai chưa được báo", async ({ page, context, harness, baseURL }) => {
  await givenJiraOutage(harness, context, baseURL!);
  await report(harness, [AN]);
  await openErrors(page);

  await expect(ERRORS.told(page)).toHaveText("Bạn đã báo 1 người lúc 17:20.", T10);
  await ERRORS.partial(page, 1);
  await expect(ERRORS.button(page)).toHaveText("Báo 1 người còn lại");
  await jiraSource(page).getByText("Xem tên 4 người", { exact: true }).click();
  const people = jiraSource(page).getByTestId("errors-people").getByRole("listitem");
  await expect(people.filter({ hasText: BINH })).toContainText("(chưa báo)");
  await expect(people.filter({ hasText: AN })).not.toContainText("(chưa báo)");
  await expect(people.filter({ hasText: ADMIN })).not.toContainText("(chưa báo)");
});

test("AC-11 Báo xong quay lại: thu hồi tin thì cả ba trang về chưa báo", async ({ page, context, harness, baseURL }) => {
  await givenJiraOutage(harness, context, baseURL!);
  const id = await report(harness, [AN, BINH]);
  for (const surface of SURFACES) {
    await open(page, surface);
    await expectAllTold(page, surface, "Bạn đã báo 2 người lúc 17:20.");
  }

  await page.goto("/admin/messages");
  await page.locator(`[data-testid="sent-row"][data-message-id="${id}"]`).getByRole("button", { name: "Thu hồi", exact: true }).click();
  await page.getByTestId("recall-dialog").getByRole("button", { name: "Thu hồi tin", exact: true }).click();
  await expect(page.getByTestId("sent-recalled")).toBeVisible(T10);

  for (const surface of SURFACES) {
    await open(page, surface);
    await expectNotTold(page, surface, 2);
  }
});

test("AC-11 Báo xong quay lại: Jira hỏng một đợt mới thì phải báo lại", async ({ page, context, harness, baseURL }) => {
  await givenJiraOutage(harness, context, baseURL!);
  await report(harness, [AN, BINH]);
  for (const surface of SURFACES) {
    await open(page, surface);
    await expectAllTold(page, surface, "Bạn đã báo 2 người lúc 17:20.");
  }

  await nowIs(harness, context, baseURL!, "20:00");
  await harness.seedSpeed({ timings: failingJira("19:40") });
  await harness.seedErrors([jiraError(AN, "19:35"), jiraError(BINH, "19:50")]);
  for (const surface of SURFACES) {
    await open(page, surface);
    await expectNotTold(page, surface, 2);
  }
});

test("AC-11 Báo xong quay lại: trang lỗi của một người nói người đó đã được báo chưa", async ({ page, context, harness, baseURL }) => {
  await givenJiraOutage(harness, context, baseURL!);
  await harness.createAccount({ username: BOSS, password: PASSWORD, role: "admin" });
  const band = page.locator('[data-testid="person-errors-group"][data-service="jira"]');

  await report(harness, [BINH]);
  await openPerson(page, harness, AN);
  await expect(personAdvice(page)).toContainText(`${AN} nằm trong 4 người bị Jira ảnh hưởng, nhưng chưa được báo.`, T10);
  await expect(personAdvice(page)).not.toContainText("Đã báo cả nhóm thì không cần nhắn riêng.");

  await report(harness, [AN]);
  await openPerson(page, harness, AN);
  await expect(personAdvice(page)).toContainText(`Đã báo ${AN} về lần Jira lỗi này, không cần nhắn riêng.`, T10);
  await expect(personAdvice(page)).not.toContainText("chưa được báo");
  await expect(band).toContainText(`4 người bị ảnh hưởng. Đã báo ${AN} lúc 17:20.`);

  // Người gửi: không có câu nào về việc đã báo hay cần nhắn riêng.
  await actAs(harness, context, baseURL!, BOSS);
  // Danh sách người nhận không có chính người hỏi: tra id của fake-user bằng admin khác.
  await page.goto(`/admin/errors/${await harness.userIdOf(ADMIN, BOSS)}`);
  await expect(page.getByTestId("person-errors-summary")).toBeVisible(T10);
  await expect(band).toContainText("4 người bị ảnh hưởng");
  await expect(personAdvice(page)).not.toContainText("nhắn riêng");
  await expect(personAdvice(page)).not.toContainText("được báo");
});

test("AC-11 Báo xong quay lại: ô Ghi là đã báo tick sẵn; bỏ chọn rồi gửi thì vẫn là chưa báo", async ({ page, context, harness, baseURL }) => {
  await givenJiraOutage(harness, context, baseURL!);
  await open(page, ATTENTION);
  await ATTENTION.button(page).click();
  await expectAboutBox(page, ABOUT_JIRA, OUTAGE_HINT);

  // Sửa chữ, đổi người thì ô vẫn còn; bỏ chọn rồi tick lại được.
  await bodyBox(page).fill(`${JIRA_MESSAGE}\n本日中にもう一度お試しください。`);
  await personBox(page, CHI).check();
  await expectAboutBox(page, ABOUT_JIRA, OUTAGE_HINT);
  await aboutBox(page).uncheck();
  await aboutBox(page).check();
  await aboutBox(page).uncheck();
  await send(page, 3);
  await expect(aboutBox(page)).toHaveCount(0);
  await expect.poll(async () => (await harness.sentMessages()).map((m) => m.about)).toEqual([null]);

  for (const surface of SURFACES) {
    await open(page, surface);
    await expectNotTold(page, surface, 2);
  }
});

test("AC-14 Viết chuyện khác từ nháp soạn sẵn: xoá hết chữ thì ô tự bỏ tick; tick lại rồi viết tiếp thì giữ", async ({ page, context, harness, baseURL }) => {
  await givenJiraOutage(harness, context, baseURL!);
  await open(page, ATTENTION);
  await ATTENTION.button(page).click();
  await expectPrefilled(page, [AN, BINH], [CHI], JIRA_MESSAGE);
  await expectAboutBox(page, ABOUT_JIRA, OUTAGE_HINT);

  await bodyBox(page).press("ControlOrMeta+a");
  await bodyBox(page).press("Delete");
  await expect(bodyBox(page)).toHaveValue("");
  await expect(aboutBox(page)).not.toBeChecked();

  await aboutBox(page).check();
  await bodyBox(page).pressSequentially("J");
  await bodyBox(page).press("Backspace");
  await bodyBox(page).pressSequentially("Jira hỏng, lát nữa thử lại nhé.");
  await expect(aboutBox(page)).toBeChecked();
  await send(page, 2);
  await open(page, ATTENTION);
  await expectAllTold(page, ATTENTION, "Bạn đã báo 2 người lúc 17:20.");
});

test("AC-14 Viết chuyện khác từ nháp soạn sẵn: chọn hết rồi gõ đè thì ô tự bỏ tick, gửi xong vẫn là chưa báo", async ({ page, context, harness, baseURL }) => {
  await givenJiraOutage(harness, context, baseURL!);
  await open(page, ATTENTION);
  await ATTENTION.button(page).click();
  await expectPrefilled(page, [AN, BINH], [CHI], JIRA_MESSAGE);
  await expectAboutBox(page, ABOUT_JIRA, OUTAGE_HINT);

  // Thêm chữ thì ô vẫn tick.
  await bodyBox(page).press("ControlOrMeta+End");
  await bodyBox(page).pressSequentially(" Cảm ơn bạn.");
  await expect(bodyBox(page)).toHaveValue(`${JIRA_MESSAGE} Cảm ơn bạn.`);
  await expect(aboutBox(page)).toBeChecked();

  await bodyBox(page).press("ControlOrMeta+a");
  await bodyBox(page).pressSequentially("Mai họp lúc 9 giờ nhé");
  await expect(bodyBox(page)).toHaveValue("Mai họp lúc 9 giờ nhé");
  await expect(aboutBox(page)).not.toBeChecked();
  await send(page, 2);
  await expect.poll(async () => (await harness.sentMessages()).map((m) => m.about)).toEqual([null]);
  await open(page, ATTENTION);
  await expectNotTold(page, ATTENTION, 2);
});

test("AC-11 Báo xong quay lại: tin gõ tay không có ô và không tính là đã báo; tin từ nút Báo thì có", async ({ page, context, harness, baseURL }) => {
  await givenJiraOutage(harness, context, baseURL!);
  await page.goto("/admin/messages");
  await toSelect(page).selectOption("people");
  await personBox(page, AN).check();
  await personBox(page, BINH).check();
  await page.getByRole("radio", { name: /^Quan trọng/ }).check();
  await bodyBox(page).fill(JIRA_MESSAGE);
  await expect(aboutBox(page)).toHaveCount(0);
  await expect(page.getByTestId("message-about")).toHaveCount(0);
  await send(page, 2);

  await open(page, ATTENTION);
  await expectNotTold(page, ATTENTION, 2);
  await ATTENTION.button(page).click();
  await expectAboutBox(page, ABOUT_JIRA, OUTAGE_HINT);
});

test("AC-11 Báo xong quay lại: sự cố đã qua thì ô ghi cả khoảng giờ, gửi xong là đã báo", async ({ page, context, harness, baseURL }) => {
  await createMembers(harness, AN, BINH);
  await nowIs(harness, context, baseURL!, "18:00");
  await harness.seedErrors([jiraError(AN, "16:20"), jiraError(BINH, "16:45"), jiraError(AN, "17:11")]);
  await open(page, ERRORS);
  await ERRORS.button(page).click();
  await expectAboutBox(page, "Ghi là đã báo lần Jira lỗi từ 16:20 tới 17:11 ngày 30/12", OUTAGE_HINT);
  await send(page, 2);

  await open(page, ERRORS);
  await expect(ERRORS.told(page)).toHaveText("Bạn đã báo 2 người lúc 18:00.", T10);
  await expect(ERRORS.button(page)).toHaveCount(0);
});

test("AC-11 Báo xong quay lại: tin đính chính sau thu hồi mang việc cũ, không làm đợt hỏng mới thành đã báo", async ({ page, context, harness, baseURL }) => {
  await givenJiraOutage(harness, context, baseURL!);
  const id = await report(harness, [AN, BINH]);
  await harness.ackMessage(AN, id);
  // Một tin thường cũng đã đọc: đính chính nó thì không có ô.
  const plain = await harness.sendMessage({ to: { kind: "people", usernames: [AN] }, level: "important", body: "Nhớ log work trước 17:00 hôm nay." });
  await harness.ackMessage(AN, plain);

  await nowIs(harness, context, baseURL!, "20:00");
  await harness.seedSpeed({ timings: failingJira("19:40") });
  await harness.seedErrors([jiraError(AN, "19:35"), jiraError(BINH, "19:50")]);

  const correct = async (messageId: number) => {
    await page.locator(`[data-testid="sent-row"][data-message-id="${messageId}"]`).getByRole("button", { name: "Thu hồi", exact: true }).click();
    await page.getByTestId("recall-dialog").getByRole("button", { name: "Thu hồi tin", exact: true }).click();
    await page.getByTestId("recall-done-dialog").getByRole("button", { name: "Soạn tin đính chính" }).click();
    await expect(personBox(page, AN)).toBeChecked(T10);
  };
  await page.goto("/admin/messages");
  await correct(id);
  await expectAboutBox(page, "Ghi là đã báo lần Jira lỗi từ 16:20 tới 17:20 ngày 30/12", OUTAGE_HINT);
  await page.getByRole("radio", { name: /^Quan trọng/ }).check();
  await bodyBox(page).fill("Đính chính: chiều nay Jira lỗi, bạn không cần đổi token.");
  await send(page, 1);

  await correct(plain);
  await expect(aboutBox(page)).toHaveCount(0);
  await expect(page.getByTestId("message-about")).toHaveCount(0);

  for (const surface of SURFACES) {
    await open(page, surface);
    await expectNotTold(page, surface, 2);
  }
});

// ---------------------------------------------------------------------------
// AC-12: Đã hỏi thăm
// ---------------------------------------------------------------------------

/** Lúc 10:05, hoa-le 5 lần bị Jira từ chối token. */
async function givenStuck(harness: Harness, context: BrowserContext, baseURL: string, extra: SeedError[] = []) {
  await createMembers(harness, HOA, AN);
  await nowIs(harness, context, baseURL, "10:05");
  await harness.seedErrors([badToken(HOA, "09:10", 5), ...extra]);
}
async function askFromPersonPage(page: Page, harness: Harness, label: string) {
  await openPerson(page, harness, HOA);
  await page.getByTestId("person-errors-message").click();
  await expect(personBox(page, HOA)).toBeChecked(T10);
  await expectAboutBox(page, aboutAsk(label), ASK_HINT);
  await send(page, 1);
  await expect(aboutBox(page)).toHaveCount(0);
}

test("AC-12 Đã hỏi thăm: soạn tin từ trang lỗi của một người rồi gửi, cả ba chỗ ghi đã hỏi lúc nào", async ({ page, context, harness, baseURL }) => {
  await givenStuck(harness, context, baseURL!);
  const stuck = attentionItem(page, stuckId(TOKEN_CODE));
  const row = repeatedRow(page, HOA, TOKEN_CODE);

  await openAttention(page);
  await expect(stuck.getByTestId("attention-item-todo")).toHaveText("Nên hỏi hoa-le đang vướng gì ở Worklog Assistant.", T10);
  await openErrors(page);
  await expect(page.getByTestId("errors-advice")).toHaveText("Nên hỏi thăm hoa-le.");
  await expect(row).toBeVisible();
  await expect(row.getByTestId("errors-repeated-told")).toHaveCount(0);

  await askFromPersonPage(page, harness, TOKEN);

  await openPerson(page, harness, HOA);
  await expect(personPage(page)).toContainText(`Bạn đã hỏi hoa-le lúc 10:05 về lỗi “${TOKEN}”.`, T10);
  await expect(personPage(page)).not.toContainText("Sau đó vẫn gặp");
  await expect(personPage(page)).not.toContainText("Nên hỏi");
  await expect(page.getByTestId("person-errors-message")).toHaveText("Soạn tin cho hoa-le");

  await openErrors(page);
  await expect(row.getByTestId("errors-repeated-told")).toHaveText("Đã hỏi lúc 10:05.", T10);
  await expect(page.getByTestId("errors-advice")).toHaveText("Không còn ai cần nhắn ngay.");
  await expect(page.getByTestId("errors-sources")).not.toContainText("Người cần hỏi thăm có ở danh sách trên.");

  await openAttention(page);
  await expect(stuck).toContainText("Đã hỏi hoa-le lúc 10:05. Chưa thấy trả lời thì nhắn qua chat.", T10);
  await expect(stuck).not.toContainText("Nên hỏi");
});

test("AC-12 Đã hỏi thăm: admin khác thấy ai đã hỏi; hỏi rồi mà sau đó vẫn gặp thì nói cả hai giờ", async ({ page, context, harness, baseURL }) => {
  await givenStuck(harness, context, baseURL!);
  await harness.createAccount({ username: BOSS, password: PASSWORD, role: "admin" });
  await harness.sendMessage({ to: { kind: "people", usernames: [HOA] }, level: "info", body: "Bạn đang vướng token Jira à?", about: { kind: "error", tool: WORKLOG, code: TOKEN_CODE } });
  await harness.setClock(at("14:00"));
  await harness.seedErrors([badToken(HOA, "11:00", 1)]);
  await actAs(harness, context, baseURL!, BOSS);

  await openPerson(page, harness, HOA);
  await expect(personPage(page)).toContainText(`${ADMIN} đã hỏi hoa-le lúc 10:05 về lỗi “${TOKEN}”. Sau đó vẫn gặp, lần cuối lúc 11:00.`, T10);
  await expect(personPage(page)).not.toContainText("Nên hỏi");

  await openErrors(page);
  await expect(repeatedRow(page, HOA, TOKEN_CODE).getByTestId("errors-repeated-told")).toHaveText("Đã hỏi lúc 10:05, sau đó vẫn gặp.", T10);
  await expect(page.getByTestId("errors-advice")).toHaveText("Không còn ai cần nhắn ngay.");

  await openAttention(page);
  const stuck = attentionItem(page, stuckId(TOKEN_CODE));
  await expect(stuck).toContainText("Đã hỏi hoa-le lúc 10:05, sau đó vẫn gặp. Chưa thấy trả lời thì nhắn qua chat.", T10);
  await expect(stuck).not.toContainText("Nên hỏi");
});

test("AC-12 Đã hỏi thăm: bị kẹt hai mã thì hỏi xong mã đầu, gợi ý và nháp chuyển sang mã chưa hỏi", async ({ page, context, harness, baseURL }) => {
  await givenStuck(harness, context, baseURL!, [noTicket(HOA, "09:30", 3)]);
  await askFromPersonPage(page, harness, TOKEN);

  await openPerson(page, harness, HOA);
  await expect(personPage(page)).toContainText(`Bạn đã hỏi hoa-le lúc 10:05 về lỗi “${TOKEN}”.`, T10);
  await expect(personAdvice(page)).toContainText(`Nên hỏi thêm về lỗi “${TICKET}”.`);
  await expect(personAdvice(page)).not.toContainText("đang vướng gì");

  await openAttention(page);
  await expect(attentionItem(page, stuckId(TOKEN_CODE))).toContainText("Đã hỏi hoa-le lúc 10:05.", T10);
  await expect(attentionItem(page, stuckId("worklog_refused:not_found")).getByTestId("attention-item-todo")).toHaveText("Nên hỏi hoa-le đang vướng gì ở Worklog Assistant.");

  await openPerson(page, harness, HOA);
  await page.getByTestId("person-errors-message").click();
  await expectPrefilled(page, [HOA], [AN], TICKET_MESSAGE);
  await expectAboutBox(page, aboutAsk(TICKET), ASK_HINT);
  await send(page, 1);

  await openPerson(page, harness, HOA);
  await expect(personPage(page)).toContainText(`Bạn đã hỏi hoa-le lúc 10:05 về lỗi “${TICKET}”.`, T10);
  await expect(personPage(page)).not.toContainText("Nên hỏi");
  await openErrors(page);
  await expect(page.getByTestId("errors-repeated-told")).toHaveCount(2, T10);
  await expect(page.getByTestId("errors-advice")).toHaveText("Không còn ai cần nhắn ngay.");
});

test("AC-12 Đã hỏi thăm: nhiều người cùng kẹt thì dòng phụ ghi ai đã được hỏi", async ({ page, context, harness, baseURL }) => {
  await givenStuck(harness, context, baseURL!, [badToken(AN, "09:20", 3)]);
  await harness.sendMessage({ to: { kind: "people", usernames: [HOA] }, level: "info", body: "Bạn đang vướng token Jira à?", about: { kind: "error", tool: WORKLOG, code: TOKEN_CODE } });

  await openAttention(page);
  const why = attentionItem(page, stuckId(TOKEN_CODE)).getByTestId("attention-item-why");
  await expect(why).toContainText("hoa-le 5 lần, lần cuối lúc 09:10, đã hỏi lúc 10:05", T10);
  await expect(why).toContainText("an-pham 3 lần, lần cuối lúc 09:20");
  await expect(why).not.toContainText("lần cuối lúc 09:20, đã hỏi");
});

// ---------------------------------------------------------------------------
// AC-13: Dấu ở đầu menu
// ---------------------------------------------------------------------------

const severe = (page: Page) => page.getByTestId("nav-severe");
const disk = (free: number, time: string): SeedMachineReading => ({
  at: at(time), cpuPercent: 20, ramUsedBytes: 6 * 1024 ** 3, ramTotalBytes: 16 * 1024 ** 3, appRamBytes: 300 * 1024 ** 2, diskFreeBytes: free * 1024 ** 3, diskTotalBytes: 256 * 1024 ** 3,
});
/** Mở một trang khác trang Cần xử lý và chờ số ở menu được trả về. */
async function openElsewhere(page: Page) {
  const answered = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/admin/attention/count", T10);
  await page.goto("/admin/members");
  await answered;
  // Menu thu gọn không có sẵn các mục trong DOM (192), nên chờ khung menu.
  await expect(page.getByTestId("app-sidebar")).toBeVisible(T10);
}

test("AC-13 Dấu ở đầu menu: chỉ khi có việc nên làm ngay, không có khi không có việc hay chỉ có việc cần xem", async ({ page, context, harness, baseURL }) => {
  await nowIs(harness, context, baseURL!, "17:20");
  await openAttention(page);
  await expect(page.getByTestId("attention-summary")).toHaveText("Không có việc nào cần xử lý", T10);
  await expect(severe(page)).toHaveCount(0);

  await harness.seedSpeed({ machine: [disk(4, "16:00")] });
  await openElsewhere(page);
  await expect(page.getByTestId("nav-attention-alert")).toHaveText("1", T10);
  await expect(severe(page)).toHaveCount(0);

  await harness.seedSpeed({ machine: [disk(1, "16:30")] });
  await openElsewhere(page);
  await expect(severe(page)).toHaveText("1 việc nên làm ngay", T10);
  await expect(severe(page)).toHaveAccessibleName("1 việc nên làm ngay");
  await expect(severe(page)).toHaveAttribute("href", "/admin/attention");

  // Hai việc nên làm ngay; việc cần xem không tính.
  await harness.setBackupStatus({ reason: "corrupt", lastGoodAt: at("09:00"), folder: null });
  await openElsewhere(page);
  await expect(severe(page)).toHaveText("2 việc nên làm ngay", T10);
});

test("AC-13 Dấu ở đầu menu: thấy được khi cửa sổ cao 600px, bấm thì tới trang Cần xử lý; menu thu gọn vẫn còn", async ({ page, context, harness, baseURL }) => {
  await nowIs(harness, context, baseURL!, "17:20");
  await harness.seedSpeed({ machine: [disk(1, "16:30")] });
  await page.setViewportSize({ width: 1280, height: 600 });
  await openElsewhere(page);
  await expect(severe(page)).toBeInViewport(T10);
  await expect(severe(page)).not.toHaveAttribute("aria-current", "page");

  await severe(page).click();
  await expect(page).toHaveURL(/\/admin\/attention$/, T10);
  await expect(page.getByTestId("attention-summary")).toHaveText("1 việc nên làm ngay", T10);
  await expect(severe(page)).toHaveAttribute("aria-current", "page");
  await expect(severe(page)).toBeInViewport();

  await page.getByTestId("nav-toggle").click();
  await expect(page.getByTestId("app-sidebar")).toHaveAttribute("data-rail", "true");
  await expect(severe(page)).toBeInViewport();
  await expect(severe(page)).toHaveAccessibleName("1 việc nên làm ngay");
  await expect.poll(async () => (await severe(page).boundingBox())?.width).toBeCloseTo(36, 0);
  await expect.poll(async () => (await severe(page).boundingBox())?.height).toBeCloseTo(36, 0);
  await openElsewhere(page);
  await severe(page).click();
  await expect(page).toHaveURL(/\/admin\/attention$/, T10);
});

test("AC-13 Dấu ở đầu menu: màn hẹp giữ chấm ở nút menu và có hàng ở đầu ngăn kéo", async ({ page, context, harness, baseURL }) => {
  await nowIs(harness, context, baseURL!, "17:20");
  await harness.seedSpeed({ machine: [disk(1, "16:30")] });
  await page.setViewportSize({ width: 480, height: 600 });
  await openElsewhere(page);
  await expect(page.getByTestId("nav-open")).toHaveAccessibleDescription(/1 việc nên làm ngay/, T10);

  await page.getByTestId("nav-open").click();
  const row = page.getByTestId("nav-drawer").getByTestId("nav-severe");
  await expect(row).toHaveText("1 việc nên làm ngay", T10);
  await expect(row).toBeInViewport();
  await expect.poll(async () => (await row.boundingBox())?.height).toBeCloseTo(44, 0);
  await row.click();
  await expect(page).toHaveURL(/\/admin\/attention$/, T10);
  await expect(page.getByTestId("nav-drawer")).toBeHidden();
});

test("AC-13 Dấu ở đầu menu: member không bao giờ thấy", async ({ page, context, harness, baseURL }) => {
  await createMembers(harness, AN);
  await harness.setAccess(AN, [{ tool: TODO }]);
  await nowIs(harness, context, baseURL!, "17:20");
  await harness.seedSpeed({ machine: [disk(1, "16:30")] });
  // Đối chứng: admin thấy.
  await openElsewhere(page);
  await expect(severe(page)).toBeVisible(T10);

  await actAs(harness, context, baseURL!, AN);
  await page.goto("/todo");
  await expect(page.getByTestId("nav-todo-board")).toBeVisible(T10);
  await expect(severe(page)).toHaveCount(0);
  await page.setViewportSize({ width: 480, height: 600 });
  await page.getByTestId("nav-open").click();
  await expect(page.getByTestId("nav-drawer").getByTestId("nav-todo-board")).toBeVisible(T10);
  await expect(severe(page)).toHaveCount(0);
});
