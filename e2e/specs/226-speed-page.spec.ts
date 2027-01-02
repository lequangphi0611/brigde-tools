// @story: 226
import { test, expect, type Harness, type SeedError, type SeedIssue, type SeedMachineReading, type SeedTiming } from "../support/harness";
import type { BrowserContext, Page } from "@playwright/test";

/**
 * Trang Tốc độ (AC-10 – AC-12). Given (số đo, số của máy, tài khoản, dòng lỗi, hàng đợi dịch) dựng bằng harness; hành vi cần khoá chỉ đi qua
 * giao diện. Request của trang chỉ được quan sát, giữ hay làm hỏng, test không tự gọi.
 *
 * Giờ: "hôm nay" là thứ Tư 30/12/2026, lúc 17:20 giờ VN; mọi giờ trong file là giờ VN. 1 GB = 1024^3 byte.
 */
test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

const T5 = { timeout: 5_000 };
const T10 = { timeout: 10_000 };
const ADMIN = "fake-user";
const PASSWORD = "mat-khau-thanh-vien-226";
const AN = "an-pham";
const BINH = "binh-do";
const CHI = "chi-vu";
const KHOA = "da-khoa";

const WORKLOG = "worklog-assistant";
const TODO = "todo";
const TRANSLATOR = "translator";

const DEFAULT_LINE = "Ngưỡng: app quá 5% request chậm hơn 2 giây, hệ ngoài quá 5% lần gọi hỏng, bản dịch chờ quá 15 phút.";
const HOW_TO_READ = "Trong biểu đồ, đường đứt là ngưỡng, cột cao kín khung là từ 3 lần ngưỡng trở lên, dấu – là ngày không có số đo.";
const LAG_LINE = "Số đo trễ tối đa 5 phút. Hàng đợi dịch là số ngay lúc này.";
const LAST_NOTE = "App không đoán được máy chịu được bao nhiêu người.";
const jiraMessage = "Chào bạn, Jira đang lỗi từ 16:20 ngày 30/12 nên Worklog Assistant có thể báo lỗi. Đây không phải lỗi của bạn, chưa cần đổi token hay làm gì thêm. Lát nữa bạn thử lại nhé.";
const aiMessage = "Chào bạn, AI đang lỗi từ 16:25 ngày 30/12 nên Bridge Tools có thể báo lỗi. Đây không phải lỗi của bạn. Lát nữa bạn thử lại nhé.";

// ---------------------------------------------------------------------------
// Given: giờ, tài khoản, lỗi
// ---------------------------------------------------------------------------

/** `time` giờ VN, cách hôm nay (30/12/2026) `daysAgo` ngày. */
const at = (time: string, daysAgo = 0) => new Date(Date.parse(`2026-12-30T${time}:00+07:00`) - daysAgo * 86_400_000).toISOString();
const dayOf = (daysAgo: number) => new Date(Date.UTC(2026, 11, 30) - daysAgo * 86_400_000).toISOString().slice(0, 10);

async function createMembers(harness: Harness, ...usernames: string[]) {
  for (const username of usernames) await harness.createAccount({ username, password: PASSWORD, role: "member" });
}
async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}
/** Cố định đồng hồ app lúc `time` hôm nay và đăng nhập lại admin (phiên mặc định tạo trước khi chỉnh đồng hồ). */
async function nowIs(harness: Harness, context: BrowserContext, baseURL: string, time = "17:20") {
  await harness.setClock(at(time));
  await actAs(harness, context, baseURL, ADMIN);
}

const jiraError = (username: string | null, time: string, extra: Partial<SeedError> = {}): SeedError => ({
  username, tool: WORKLOG, kind: "external", code: "jira_failed:timeout", source: "GET /api/worklog-assistant/day", at: at(time), ...extra,
});
const aiError = (username: string | null, time: string): SeedError => ({ username, tool: TRANSLATOR, kind: "external", code: "ai_failed:unreachable", source: "translate", at: at(time) });

// ---------------------------------------------------------------------------
// Given: số đo
// ---------------------------------------------------------------------------

type Outcome = NonNullable<SeedTiming["outcome"]>;
function timing(kind: SeedTiming["kind"], tool: string, name: string, time: string, daysAgo: number, ms: number, times: number, outcome: Outcome = "ok"): SeedTiming {
  return { at: at(time, daysAgo), tool, kind, name, ms, times, outcome };
}
const request = (tool: string, route: string, daysAgo: number, ms: number, times: number) => timing("request", tool, route, "09:00", daysAgo, ms, times);
const calls = (service: "github" | "jira" | "slack" | "ai", time: string, daysAgo: number, times: number, outcome: Outcome = "ok", ms = 300) =>
  timing("external", service === "jira" ? WORKLOG : service === "slack" ? "slack-catchup" : TRANSLATOR, service, time, daysAgo, ms, times, outcome);
const waited = (daysAgo: number, minutes: number) => timing("wait", TRANSLATOR, "translate", "10:00", daysAgo, minutes * 60_000, 1);
const stalls = (daysAgo: number, ms: number, times: number) => timing("wait", "app", "stall", "10:00", daysAgo, ms, times);

const MONTH = "GET /api/worklog/month/:month";
const STICKIES = "POST /api/todo/stickies";
const ISSUES = "GET /api/translator/issues";

/**
 * App: hôm nay 1.000 request, 60 chậm (6%); 26/12 có 120 request, 9 chậm (7,5%); 25/12 không có số; các ngày khác 1%.
 * Route 7 ngày: ISSUES 49 trong 4.640, MONTH 42 trong 380 (vượt), STICKIES 18 trong 100 (vượt).
 */
const busyRequests: SeedTiming[] = [
  request(WORKLOG, MONTH, 0, 700, 338),
  request(WORKLOG, MONTH, 0, 7_000, 40),
  request(WORKLOG, MONTH, 0, 8_200, 2),
  request(TODO, STICKIES, 0, 100, 82),
  request(TODO, STICKIES, 0, 3_000, 18),
  request(TRANSLATOR, ISSUES, 0, 100, 520),
  ...[1, 2, 3, 6].flatMap((d) => [request(TRANSLATOR, ISSUES, d, 100, 990), request(TRANSLATOR, ISSUES, d, 2_100, 10)]),
  request(TRANSLATOR, ISSUES, 4, 100, 111),
  request(TRANSLATOR, ISSUES, 4, 2_100, 9),
];

/** Jira: hôm nay 9/100 (9%); 29/12 giờ 9 hỏng 30/40; 28/12 hỏng 2; 27/12 tốt; 26/12 hỏng cả 24 lần, mỗi giờ một lần. */
const busyJira: SeedTiming[] = [
  calls("jira", "16:30", 0, 91),
  calls("jira", "16:30", 0, 9, "failed"),
  calls("jira", "09:10", 1, 30, "failed"),
  calls("jira", "09:10", 1, 10),
  calls("jira", "14:00", 1, 960),
  calls("jira", "15:00", 1, 1_000),
  calls("jira", "09:00", 2, 48),
  calls("jira", "09:00", 2, 2, "failed"),
  calls("jira", "09:00", 3, 20),
  ...Array.from({ length: 24 }, (_, h) => calls("jira", `${String(h).padStart(2, "0")}:30`, 4, 1, "failed")),
];
/** Slack trả lời chậm (6,2 giây so với 1,1 giây thường ngày); AI hỏng 2 trong 4 (chưa đủ 3); GitHub tốt. */
const slowSlack: SeedTiming[] = [...[1, 2, 3].map((d) => calls("slack", "10:00", d, 5, "ok", 1_100)), calls("slack", "16:30", 0, 10, "ok", 6_200)];
const otherServices: SeedTiming[] = [...slowSlack, calls("ai", "16:30", 0, 2), calls("ai", "16:30", 0, 2, "failed"), calls("github", "16:30", 0, 100)];
/** Hàng đợi các ngày trước (25/12 không đo); hôm nay lấy từ hàng đợi thật. */
const queueHistory: SeedTiming[] = [waited(1, 8), waited(2, 5), waited(3, 20), waited(4, 2), waited(6, 1)];

const NOW_ISSUES = "2026-12-30T16:58:00+07:00";
const titles = ["ログイン画面が崩れる", "請求書のPDFが出力できない", "検索結果の並び順がおかしい", "通知メールが二重に届く", "CSV取込で文字化けする", "権限設定が保存されない", "一覧の読み込みが遅い", "締め日の計算が合わない", "添付ファイルが開けない"];
function issue(n: number): SeedIssue {
  return { nodeId: `I_${n}`, repo: "acme/web", number: n, url: `https://ghes.example/acme/web/issues/${n}`, title: titles[(n - 1) % titles.length]!, body: "再現手順を確認してください。", assignees: [], updatedAt: new Date(NOW_ISSUES).toISOString(), comments: [] };
}
/** `jobs` bản dịch vào hàng đợi lúc 16:58 (chưa chạy). Mỗi issue mới là một job. */
async function givenQueued(harness: Harness, jobs: number) {
  await harness.setClock(new Date(NOW_ISSUES).toISOString());
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues(Array.from({ length: jobs }, (_, i) => issue(i + 1)));
  await harness.runPoll();
}

/** `givenFailed`: 4 bản dịch hỏng hẳn. `thenRetrying`: thêm 7 bản dịch lỗi tạm thời, đang hẹn giờ thử lại. Hàng chờ trống. */
async function givenFailed(harness: Harness) {
  await givenQueued(harness, 4);
  await harness.failTranslations(4, "input_too_large");
  await harness.runTranslation();
}
async function thenRetrying(harness: Harness) {
  await harness.seedIssues(Array.from({ length: 11 }, (_, i) => issue(i + 1)));
  await harness.runPoll();
  await harness.failTranslations(7, "timeout");
  await harness.runTranslation();
}

/**
 * Nghẽn nhiều chỗ: Jira đang lỗi từ 16:20 (2 người), 9 bản dịch chờ 22 phút, app 6% và đứng 4 lượt. Máy nhẹ, chưa đủ 14 ngày số đo.
 */
async function givenBusy(harness: Harness, context: BrowserContext, baseURL: string) {
  await createMembers(harness, AN, BINH);
  await givenQueued(harness, 9);
  await nowIs(harness, context, baseURL);
  await harness.seedSpeed({ timings: [...busyRequests, stalls(0, 6_200, 4), ...busyJira, ...otherServices, ...queueHistory], machine: recentMachine() });
  await harness.seedErrors([jiraError(AN, "16:20"), jiraError(BINH, "16:50"), jiraError(AN, "17:11")]);
}

/** Một ngày nhẹ: 1.000 request, 12 chậm (1,2%). */
const lightRequests: SeedTiming[] = [request(TRANSLATOR, ISSUES, 0, 100, 988), request(TRANSLATOR, ISSUES, 0, 2_500, 12)];

// ---------------------------------------------------------------------------
// Given: số của máy
// ---------------------------------------------------------------------------

const gb = (n: number) => Math.round(n * 1024 ** 3);
type Machine = { cpu: number; ram: number; app?: number; ramTotal?: number; disk?: number; time?: string };
function reading(daysAgo: number, { cpu, ram, app = 0.3, ramTotal = 16, disk = 140, time = "11:00" }: Machine): SeedMachineReading {
  return { at: at(time, daysAgo), cpuPercent: cpu, ramUsedBytes: gb(ram), ramTotalBytes: gb(ramTotal), appRamBytes: gb(app), diskFreeBytes: gb(disk), diskTotalBytes: gb(256) };
}
/** 7 ngày qua: CPU cao nhất 34% (16:35 ngày 28/12), thường ngày 21%; RAM 7,3 GB; app 0,5 GB; đĩa còn 120 GB. */
function recentMachine(): SeedMachineReading[] {
  return [
    reading(6, { cpu: 15, ram: 6 }),
    reading(5, { cpu: 18, ram: 6 }),
    reading(4, { cpu: 21, ram: 6.5 }),
    reading(3, { cpu: 21, ram: 7.3, app: 0.5 }),
    reading(2, { cpu: 34, ram: 7, time: "16:35" }),
    reading(1, { cpu: 25, ram: 6 }),
    reading(0, { cpu: 20, ram: 6, disk: 120 }),
  ];
}
/** 24/11 – 30/11: CPU cao nhất 19% (27/11), thường ngày 14%; RAM 6,8 GB. */
function beforeMachine(over: Partial<Machine> = {}): SeedMachineReading[] {
  return [10, 12, 12, 19, 14, 14, 16].map((cpu, i) => reading(36 - i, { cpu, ram: i === 2 ? 6.8 : 6, ...over }));
}
/** 30/12: ba người dùng; 28/11: hai người. */
async function givenUsers(harness: Harness) {
  await createMembers(harness, AN, BINH, CHI);
  await harness.seedUsage([
    ...[AN, BINH, CHI].map((username) => ({ username, tool: TODO, day: dayOf(1), opens: 1 })),
    ...[AN, BINH].map((username) => ({ username, tool: TODO, day: dayOf(32), opens: 1 })),
  ]);
}

// ---------------------------------------------------------------------------
// Màn hình
// ---------------------------------------------------------------------------

const speedPage = (page: Page) => page.getByTestId("speed-page");
const heading = (page: Page) => page.getByRole("heading", { level: 1, name: "Tốc độ", exact: true });
const summary = (page: Page) => page.getByTestId("speed-summary");
const advice = (page: Page) => page.getByTestId("speed-advice");
const capacity = (page: Page) => page.getByTestId("speed-capacity");
const places = (page: Page) => page.getByTestId("speed-place");
const place = (page: Page, id: "github" | "jira" | "slack" | "ai" | "queue" | "app") => page.locator(`[data-testid="speed-place"][data-place="${id}"]`);
const badge = (page: Page, id: Parameters<typeof place>[1]) => place(page, id).getByTestId("speed-place-state");
const chartText = (page: Page, id: Parameters<typeof place>[1]) => place(page, id).getByTestId("speed-chart-text");
const messageButton = (page: Page, service: string) => page.locator(`[data-testid="speed-message"][data-service="${service}"]`);
const thresholds = (page: Page) => page.getByTestId("speed-thresholds");
const editButton = (page: Page) => page.getByTestId("speed-thresholds-edit");
const saveButton = (page: Page) => page.getByTestId("speed-thresholds-save");
const slowMsSelect = (page: Page) => page.getByTestId("speed-slow-ms");
const slowPercentInput = (page: Page) => page.getByTestId("speed-slow-percent");
const failedPercentInput = (page: Page) => page.getByTestId("speed-failed-percent");
const waitInput = (page: Page) => page.getByTestId("speed-wait-minutes");
const machine = (page: Page) => page.getByTestId("speed-machine");
const metric = (page: Page, id: "users" | "together" | "cpu" | "ram" | "app-ram" | "disk") => page.locator(`[data-testid="speed-machine-row"][data-metric="${id}"]`);
const routes = (page: Page) => page.getByTestId("speed-routes");
const routeRow = (page: Page, route: string) => page.locator(`[data-testid="speed-route"][data-route="${route}"]`);

async function openSpeed(page: Page) {
  await page.goto("/admin/speed");
  await expect(heading(page)).toBeVisible(T5);
  await expect(summary(page)).toBeVisible(T10);
}
const placeOrder = (page: Page) => places(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-place")));
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** Người dùng rời tab rồi quay lại. */
const returnToTab = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));
/** Thân các `PUT` đổi ngưỡng trang gửi đi (kể cả lần bị làm hỏng). */
function trackSaves(page: Page): unknown[] {
  const puts: unknown[] = [];
  page.on("request", (r) => {
    if (r.method() === "PUT" && new URL(r.url()).pathname === "/api/admin/speed/thresholds") puts.push(r.postDataJSON());
  });
  return puts;
}

/** Hộp soạn tin của trang Nhắn tin đã điền sẵn đúng người, mức Quan trọng và nội dung gợi ý; chưa gửi gì. */
async function expectPrefilled(page: Page, harness: Harness, chosen: string[], notChosen: string[], body: string) {
  await expect(page).toHaveURL(/\/admin\/messages$/, T10);
  await expect(page.getByRole("combobox", { name: "Gửi tới", exact: true }).locator("option:checked")).toHaveText("Chọn từng người…", T10);
  const box = (name: string) => page.getByTestId("message-people").getByRole("checkbox", { name: new RegExp(name) });
  for (const name of chosen) await expect(box(name)).toBeChecked();
  for (const name of notChosen) await expect(box(name)).not.toBeChecked();
  await expect(page.getByTestId("message-people-count")).toContainText(`Đã chọn ${chosen.length} người`);
  await expect(page.getByRole("radio", { name: /^Quan trọng/ })).toBeChecked();
  await expect(page.getByRole("textbox", { name: "Nội dung", exact: true })).toHaveValue(body);
  await expect(page.getByRole("combobox", { name: "Gửi tới", exact: true })).toBeFocused();
  expect(await harness.sentMessages(), "chỉ điền sẵn, chưa gửi").toEqual([]);
}

// ---------------------------------------------------------------------------
// AC-10: đầu trang và từng chỗ
// ---------------------------------------------------------------------------

test("AC-10 Đầu trang khi nghẽn nhiều chỗ: nêu Jira, hàng đợi dịch và app, việc nên làm và chưa nên mời thêm người", async ({ page, context, harness, baseURL }) => {
  await givenBusy(harness, context, baseURL!);
  await openSpeed(page);

  await expect(summary(page)).toHaveText("Đang nghẽn ở Jira, hàng đợi dịch và app", T10);
  await expect(advice(page)).toHaveText("Nên báo 2 người đang bị Jira ảnh hưởng.");
  await expect(capacity(page)).toHaveText("Chưa nên mời thêm người khi app còn nghẽn.");
  await expect(speedPage(page)).toContainText(LAG_LINE);
  await expect(thresholds(page)).toContainText(DEFAULT_LINE);
  await expect(speedPage(page)).toContainText(HOW_TO_READ);
  for (const name of ["Từng chỗ trong 7 ngày qua", "Máy chủ khi có thêm người dùng", "Việc chậm nhiều nhất trong app"]) {
    await expect(page.getByRole("heading", { level: 2, name, exact: true })).toBeVisible();
  }
  // Huy hiệu đỏ trước, rồi cảnh báo, rồi phần còn lại; trong nhóm: hệ ngoài, hàng đợi, app.
  await expect.poll(() => placeOrder(page)).toEqual(["jira", "queue", "app", "slack", "ai", "github"]);
  for (const [id, name, state] of [
    ["jira", "Jira", "Vượt ngưỡng"],
    ["queue", "Hàng đợi dịch", "Vượt ngưỡng"],
    ["app", "App", "Vượt ngưỡng"],
    ["slack", "Slack", "Chậm hơn thường ngày"],
    ["ai", "AI", "Bình thường"],
    ["github", "GitHub", "Bình thường"],
  ] as const) {
    await expect(place(page, id).getByRole("heading", { level: 3, name, exact: true })).toBeVisible();
    await expect(badge(page, id), id).toHaveText(state);
  }
  await expect(place(page, "jira")).toHaveAttribute("data-attention", "true");
  await expect(place(page, "github")).toHaveAttribute("data-attention", "false");
});

test("AC-10 Từng hệ ngoài: chữ về lúc này, sự cố đang diễn ra và biểu đồ 7 ngày đọc được", async ({ page, context, harness, baseURL }) => {
  await givenBusy(harness, context, baseURL!);
  await openSpeed(page);

  const jira = place(page, "jira");
  await expect(jira).toContainText("9% lần gọi hỏng từ 16:00 tới giờ: 9 trong 100 lần.", T10);
  await expect(jira).toContainText("Đang lỗi từ 16:20, gần nhất lúc 17:11. 2 người bị ảnh hưởng.");
  await expect(jira).toContainText("Đã vượt 2 trong 4 ngày có số đo trước đó.");
  await expect(jira).toContainText("Tỷ lệ gọi hỏng ở giờ tệ nhất mỗi ngày, ngưỡng 5%.");
  await expect(jira).toContainText("Ngày hỏng dưới 3 lần thì ghi số lần.");
  await expect(jira.getByTestId("speed-chart")).toContainText("2 lần");
  for (const text of [
    "29/12: 75%, tệ nhất lúc 9 giờ, vượt ngưỡng.",
    "28/12: hỏng 2 lần, chưa đủ 3 lần để tính tỷ lệ.",
    "27/12: 0%.",
    "26/12: 100%, tính cả ngày, vượt ngưỡng.",
    "25/12: không có số đo.",
    "24/12: không có số đo.",
  ]) {
    await expect(chartText(page, "jira")).toContainText(text);
  }
  await expect(chartText(page, "jira").getByRole("listitem")).toHaveCount(7);
  await expect(messageButton(page, "jira")).toHaveText("Báo 2 người");
  await expect(messageButton(page, "jira")).toHaveAccessibleName("Báo 2 người bị Jira ảnh hưởng");

  await expect(place(page, "slack")).toContainText("10 lần gọi từ 16:00 tới giờ đều được.");
  await expect(place(page, "slack")).toContainText("Trả lời chậm hơn thường ngày: trung bình 6,2 giây, thường ngày 1,1 giây.");
  await expect(place(page, "ai")).toContainText("Hỏng 2 trong 4 lần gọi từ 16:00 tới giờ, chưa đủ 3 lần hỏng để tính là vượt.");
  await expect(place(page, "github")).toContainText("100 lần gọi từ 16:00 tới giờ đều được.");
  await expect(page.getByTestId("speed-message")).toHaveCount(1);

  const errors = jira.getByTestId("speed-errors-link");
  await expect(errors).toHaveText("Xem nguyên nhân ở trang Lỗi");
  await expect(errors).toHaveAccessibleName("Xem nguyên nhân Jira lỗi ở trang Lỗi");
  await errors.click();
  await expect(page).toHaveURL(/\/admin\/errors$/, T10);
});

test("AC-10 Hàng đợi dịch và app: số chờ, app đứng, mới vượt hay đã vượt, ngày ít request không tính là vượt", async ({ page, context, harness, baseURL }) => {
  await givenBusy(harness, context, baseURL!);
  await openSpeed(page);

  const queue = place(page, "queue");
  await expect(queue).toContainText("22 phút là lần chờ lâu nhất, 9 bản dịch đang chờ.", T10);
  await expect(queue).toContainText("Đã vượt 1 trong 5 ngày có số đo trước đó.");
  await expect(queue).toContainText("Số phút của lần chờ lâu nhất mỗi ngày, ngưỡng 15 phút.");
  await expect(chartText(page, "queue")).toContainText("Hôm nay: 22 phút, vượt ngưỡng.");
  await expect(chartText(page, "queue")).toContainText("25/12: không có số đo.");

  const app = place(page, "app");
  for (const text of [
    "6% request hôm nay chậm hơn 2 giây: 60 trong 1.000.",
    "App bị đứng ở 4 lượt đo 5 phút hôm nay, lâu nhất 6,2 giây. Lúc đó mọi người cùng phải chờ.",
    "2 việc chậm quá ngưỡng trong 7 ngày qua, xem bảng Việc chậm nhiều nhất.",
    "Mới vượt hôm nay, 5 ngày có số đo trước đó chưa vượt lần nào.",
    "Không tính lúc app chờ GitHub, Jira, Slack và AI.",
    "Tỷ lệ request chậm mỗi ngày, ngưỡng 5%.",
    "26/12 cao hơn đường nhưng chưa đủ 10 request chậm, nên không tính là vượt.",
  ]) {
    await expect(app).toContainText(text);
  }
  await expect(chartText(page, "app")).toContainText("Hôm nay: 6%, 60 request chậm, vượt ngưỡng.");
  await expect(chartText(page, "app")).toContainText("26/12: 7,5%, 9 request chậm, chưa đủ 10 request chậm nên không tính là vượt.");
  await expect(chartText(page, "app")).toContainText("25/12: không có số đo.");

  await queue.getByTestId("speed-queue-link").click();
  await expect(page).toHaveURL(/\/queue$/, T10);
});

test("AC-10 Việc chậm nhiều nhất: nhiều lần chậm trước, route vượt ngưỡng có huy hiệu", async ({ page, context, harness, baseURL }) => {
  await givenBusy(harness, context, baseURL!);
  await openSpeed(page);

  await expect(routes(page)).toContainText(
    "Trong 7 ngày qua, chậm là quá 2 giây. Mỗi dòng là một loại request, xét theo cùng ngưỡng 5% của app và cần từ 10 lần chậm.",
    T10,
  );
  for (const name of ["Việc", "Số lần chậm", "Tỷ lệ", "Trung bình", "Lâu nhất"]) await expect(routes(page).getByRole("columnheader", { name, exact: true })).toBeVisible();
  await expect.poll(() => page.getByTestId("speed-route").evaluateAll((els) => els.map((e) => e.getAttribute("data-route")))).toEqual([ISSUES, MONTH, STICKIES]);
  for (const [route, tool, slow, percent, average, longest, over] of [
    [ISSUES, "Issue Translator", "49 trong 4.640", "1,1%", "0,1 giây", "2,1 giây", 0],
    [MONTH, "Worklog Assistant", "42 trong 380", "11,1%", "1,4 giây", "8,2 giây", 1],
    [STICKIES, "Todo", "18 trong 100", "18%", "0,6 giây", "3 giây", 1],
  ] as const) {
    const row = routeRow(page, route);
    await expect(row).toContainText(route);
    await expect(row).toContainText(tool);
    await expect(row.getByTestId("speed-route-slow")).toContainText(slow);
    await expect(row.getByTestId("speed-route-percent")).toContainText(percent);
    await expect(row.getByTestId("speed-route-average")).toContainText(average);
    await expect(row.getByTestId("speed-route-longest")).toContainText(longest);
    await expect(row.getByTestId("speed-route-over")).toHaveCount(over);
    if (over) await expect(row.getByTestId("speed-route-over")).toHaveText("Vượt ngưỡng");
  }
  await expect(page.getByTestId("speed-routes-more")).toHaveCount(0);
  await expect(page.getByTestId("speed-routes-empty")).toHaveCount(0);
});

test("AC-10 Việc chậm: chỉ hiện 10 việc, nói còn mấy việc và chép được để gửi người viết app", async ({ page, context, harness, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await nowIs(harness, context, baseURL!);
  // 12 route, route i chậm 31-i lần trên tổng gấp 10: đều 10%, trung bình 1,4 giây, lâu nhất 5 giây.
  const route = (i: number) => `GET /api/worklog/report/${String(i).padStart(2, "0")}`;
  const slowOf = (i: number) => 31 - i;
  await harness.seedSpeed({
    timings: [
      ...Array.from({ length: 12 }, (_, i) => [request(WORKLOG, route(i), 0, 1_000, slowOf(i) * 9), request(WORKLOG, route(i), 0, 5_000, slowOf(i))]).flat(),
      stalls(0, 6_200, 4),
    ],
  });
  await openSpeed(page);

  await expect(page.getByTestId("speed-route")).toHaveCount(10, T10);
  await expect(page.getByTestId("speed-routes-more")).toHaveText("Còn 2 việc khác, ít lần chậm hơn, không hiện ở đây.");

  const copy = page.getByTestId("speed-routes-copy");
  await expect(copy).toHaveText("Chép để gửi người viết app");
  await copy.click();
  await expect(routes(page).getByRole("status").filter({ hasText: "Đã sao chép" })).toBeVisible();
  await expect(copy).toBeFocused();
  await expect
    .poll(() => page.evaluate(async () => (await navigator.clipboard.readText()).replace(/\r\n/g, "\n").trimEnd()))
    .toBe(
      [
        "Việc chậm của Bridge Tools, 7 ngày tới 30/12/2026, chậm là quá 2 giây",
        "App đứng hôm nay: 4 lượt đo 5 phút, lâu nhất 6,2 giây",
        ...Array.from({ length: 10 }, (_, i) => [
          `${i + 1}. ${route(i)}`,
          "   Tool: Worklog Assistant (worklog-assistant)",
          `   Chậm: ${slowOf(i)} trong ${slowOf(i) * 10} lần (10%), vượt ngưỡng`,
          "   Trung bình 1,4 giây, lâu nhất 5 giây",
        ]).flat(),
        "Còn 2 việc khác không có trong danh sách này.",
      ].join("\n"),
    );
});

// ---------------------------------------------------------------------------
// AC-10: mọi thứ nhẹ, máy, chưa có số đo
// ---------------------------------------------------------------------------

test("AC-10 Mọi thứ nhẹ: nói app và máy vẫn nhẹ, bảng Máy chủ đặt hai khoảng 7 ngày cạnh nhau", async ({ page, context, harness, baseURL }) => {
  await givenUsers(harness);
  await nowIs(harness, context, baseURL!);
  await harness.seedSpeed({ timings: [...lightRequests, calls("jira", "16:30", 0, 100), calls("github", "10:00", 1, 24)], machine: [...beforeMachine(), ...recentMachine()] });
  await openSpeed(page);

  await expect(summary(page)).toHaveText("Không chỗ nào nghẽn, app và máy vẫn nhẹ", T10);
  await expect(advice(page)).toHaveCount(0);
  await expect(capacity(page)).toHaveText(
    "Máy còn chỗ: ngày đông nhất tuần này có 3 người dùng, CPU cao nhất 34%, RAM 7,3 GB trên 16 GB. Có thể mời thêm từng nhóm nhỏ rồi xem lại bảng Máy chủ.",
  );
  await expect(place(page, "jira")).toContainText("100 lần gọi từ 16:00 tới giờ đều được.");
  await expect(place(page, "github")).toContainText("Chưa có lần gọi nào từ 16:00 tới giờ.");
  await expect(place(page, "queue")).toContainText("Không có bản dịch nào đang chờ.");
  await expect(place(page, "queue")).toContainText("7 ngày qua chưa có số đo.");
  await expect(place(page, "app")).toContainText("1,2% request hôm nay chậm hơn 2 giây: 12 trong 1.000.");
  for (const id of ["jira", "github", "queue", "app"] as const) await expect(badge(page, id), id).toHaveText("Bình thường");
  await expect(page.getByTestId("speed-message")).toHaveCount(0);

  await expect(machine(page)).toContainText("Số cao nhất trong một ngày của mỗi khoảng. Riêng ổ đĩa là lần đọc mới nhất.");
  for (const name of ["Chỉ số", "7 ngày, từ 24/11 tới 30/11", "7 ngày qua", "Giới hạn máy"]) await expect(machine(page).getByRole("columnheader", { name, exact: true })).toBeVisible();
  await expect.poll(() => page.getByTestId("speed-machine-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-metric")))).toEqual(["users", "together", "cpu", "ram", "app-ram", "disk"]);
  for (const [id, label, before, recent] of [
    ["users", "Số người dùng", "2", "3"],
    ["cpu", "CPU cả máy", "19%", "34%"],
    ["ram", "RAM cả máy", "6,8 GB", "7,3 GB"],
    ["app-ram", "RAM của app", "0,3 GB", "0,5 GB"],
    ["disk", "Ổ đĩa còn trống", "140 GB", "120 GB"],
  ] as const) {
    await expect(metric(page, id)).toContainText(label);
    await expect(metric(page, id).getByTestId("speed-machine-before"), id).toContainText(before);
    await expect(metric(page, id).getByTestId("speed-machine-recent"), id).toContainText(recent);
  }
  await expect(metric(page, "together")).toContainText("Cùng lúc");
  await expect(metric(page, "cpu").getByTestId("speed-machine-recent")).toContainText("lúc 16:35 ngày 28/12. Thường ngày 21%");
  for (const [id, limit] of [["cpu", "100%"], ["ram", "16 GB"], ["disk", "256 GB"]] as const) {
    await expect(metric(page, id).getByTestId("speed-machine-limit")).toContainText(limit);
  }
  await expect(page.getByTestId("speed-machine-not-enough")).toHaveCount(0);
  await expect(page.getByTestId("speed-machine-note")).toContainText(LAST_NOTE);
  await expect(page.getByTestId("speed-machine-note")).not.toContainText("Máy đã đổi");
  await expect(page.getByTestId("speed-routes-empty")).toHaveCount(0);
});

test("AC-10 Máy đang nặng: đầu trang và câu mời thêm người nói lý do; máy đã đổi và khoảng ít số đo thì nói so chưa chắc", async ({ page, context, harness, baseURL }) => {
  await nowIs(harness, context, baseURL!);
  await harness.seedSpeed({
    timings: lightRequests,
    machine: [
      ...beforeMachine({ ramTotal: 8 }),
      ...[2, 1, 0].map((d) => reading(d, { cpu: 88, ram: 30.1, ramTotal: 32, disk: 4.2 })),
    ],
  });
  await openSpeed(page);

  await expect(summary(page)).toHaveText("Không chỗ nào vượt ngưỡng, nhưng máy đang nặng: CPU thường lên 88%", T10);
  await expect(capacity(page)).toHaveText("Chưa nên mời thêm người: CPU thường lên 88%, RAM lên 30,1 GB trên 32 GB và ổ đĩa chỉ còn 4,2 GB.");
  await expect(machine(page)).toContainText("chỉ 3 ngày có số đo");
  await expect(metric(page, "ram").getByTestId("speed-machine-limit")).toContainText("32 GB");
  await expect(metric(page, "ram").getByTestId("speed-machine-limit")).toContainText("trước đó 8 GB");
  const note = page.getByTestId("speed-machine-note");
  await expect(note).toContainText("Máy đã đổi hoặc nâng cấp giữa hai khoảng, nên chênh lệch không nói được máy nặng lên bao nhiêu.");
  await expect(note).toContainText("Có khoảng chỉ vài ngày số đo, nên so chưa chắc.");
  await expect(note).toContainText(LAST_NOTE);
});

test("AC-10 Chưa đủ số đo để so máy: chưa đọc được máy, chưa đủ 14 ngày, khoảng trước không có số đo", async ({ page, context, harness, baseURL }) => {
  await nowIs(harness, context, baseURL!);
  await harness.seedSpeed({ timings: lightRequests });
  await openSpeed(page);
  await expect(summary(page)).toHaveText("Không chỗ nào nghẽn, app vẫn nhẹ", T10);
  await expect(capacity(page)).toHaveText("Chưa đọc được số của máy, nên chưa biết có mời thêm người được không.");

  await harness.seedSpeed({ machine: recentMachine() });
  await openSpeed(page);
  await expect(summary(page)).toHaveText("Không chỗ nào nghẽn, app và máy vẫn nhẹ", T10);
  await expect(capacity(page)).toHaveText("Máy còn chỗ: CPU cao nhất 34%, RAM 7,3 GB trên 16 GB. Chưa có gì để so nên chưa biết thêm người thì máy nặng lên bao nhiêu.");
  const notEnough = page.getByTestId("speed-machine-not-enough");
  await expect(notEnough).toContainText("Chưa đủ số đo để so");
  await expect(notEnough).toContainText("Cần ít nhất 14 ngày số đo. Khi đủ, bảng có thêm cột của tuần trước đó.");
  await expect(page.getByTestId("speed-machine-before")).toHaveCount(0);
  await expect(metric(page, "cpu").getByTestId("speed-machine-recent")).toContainText("34%");

  // Có số đo từ 50 ngày trước, nhưng suốt 24/11 – 30/11 app tắt.
  await harness.seedSpeed({ machine: [reading(50, { cpu: 10, ram: 6 })] });
  await openSpeed(page);
  await expect(notEnough).toContainText("Chưa có gì để so", T10);
  await expect(notEnough).toContainText("Từ 24/11 tới 30/11 app không có số đo ngày nào.");
  await expect(page.getByTestId("speed-machine-before")).toHaveCount(0);
});

test("AC-10 Chưa có số đo nào: nói rõ và hẹn mở lại sau", async ({ page, context, harness, baseURL }) => {
  await nowIs(harness, context, baseURL!);
  await openSpeed(page);

  await expect(summary(page)).toHaveText("Chưa có số đo tốc độ nào", T10);
  await expect(capacity(page)).toHaveText("App ghi số đo 5 phút một lần. Mở lại trang sau vài phút.");
  await expect(advice(page)).toHaveCount(0);
  await expect(speedPage(page)).not.toContainText("Số đo trễ tối đa 5 phút.");
  await expect(badge(page, "app")).toHaveText("Chưa có số đo");
  await expect(place(page, "app")).toContainText("Hôm nay chưa có request nào.");
  await expect(place(page, "app")).toContainText("7 ngày qua chưa có số đo.");
  await expect(page.getByTestId("speed-routes-empty")).toHaveText("7 ngày qua không có request nào chậm hơn 2 giây.");
  await expect(page.getByTestId("speed-routes-copy")).toHaveCount(0);
});

test("AC-10 Không chỗ nào vượt ngưỡng nhưng có việc hay chậm, app bị đứng hay hệ ngoài chậm: đầu trang nói đúng chuyện đó", async ({ page, context, harness, baseURL }) => {
  await nowIs(harness, context, baseURL!);
  // Hệ ngoài chậm hơn thường ngày.
  await harness.seedSpeed({ timings: [request(TRANSLATOR, ISSUES, 0, 100, 2_000), ...slowSlack], machine: recentMachine() });
  await openSpeed(page);
  await expect(summary(page)).toHaveText("Không chỗ nào vượt ngưỡng, nhưng Slack trả lời chậm hơn thường ngày", T10);
  await expect(badge(page, "slack")).toHaveText("Chậm hơn thường ngày");

  // App đứng từ 3 lượt: đứng trên câu hệ ngoài chậm.
  await harness.seedSpeed({ timings: [stalls(0, 6_200, 3)] });
  await openSpeed(page);
  await expect(summary(page)).toHaveText("Không chỗ nào vượt ngưỡng, nhưng hôm nay app có lúc đứng tới 6,2 giây", T10);
  await expect(capacity(page)).toHaveText("Chưa nên mời thêm người khi app còn bị đứng.");
  await expect(badge(page, "app")).toHaveText("Có lúc bị đứng");

  // Một route vượt ngưỡng dù cả app chưa: đứng trên câu app đứng.
  await harness.seedSpeed({ timings: [request(WORKLOG, MONTH, 0, 100, 100), request(WORKLOG, MONTH, 0, 2_500, 12)] });
  await openSpeed(page);
  await expect(summary(page)).toHaveText("Không chỗ nào vượt ngưỡng, nhưng một việc của Worklog Assistant hay chậm", T10);
  await expect(badge(page, "app")).toHaveText("Có việc chậm");
  await expect(place(page, "app")).toContainText("1 việc chậm quá ngưỡng trong 7 ngày qua, xem bảng Việc chậm nhiều nhất.");
});

test("AC-10 Hàng đợi trông trống nhưng còn bản dịch chưa được hay hỏng hẳn thì không nói là nhẹ", async ({ page, context, harness, baseURL }) => {
  await givenFailed(harness);
  await actAs(harness, context, baseURL!, ADMIN);
  await openSpeed(page);
  await expect(badge(page, "queue")).toHaveText("Có bản dịch hỏng", T10);
  await expect(advice(page)).toHaveText("Có 4 bản dịch hỏng hẳn, xem ở trang Hàng đợi dịch.");

  // Thêm bản dịch đang hẹn giờ thử lại.
  await thenRetrying(harness);
  await openSpeed(page);

  await expect(summary(page)).toHaveText("Không chỗ nào vượt ngưỡng, nhưng 7 bản dịch chưa chạy được", T10);
  await expect(advice(page)).toHaveCount(0);
  await expect(badge(page, "queue")).toHaveText("Đang thử lại");
  const queue = place(page, "queue");
  for (const text of ["Không có bản dịch nào đang chờ.", "7 bản dịch chưa được, app đang hẹn giờ thử lại.", "4 bản dịch hỏng hẳn, có thể từ lâu."]) {
    await expect(queue).toContainText(text);
  }
  await queue.getByTestId("speed-queue-link").click();
  await expect(page).toHaveURL(/\/queue$/, T10);
});

test("AC-10 Hàng đợi tạm dừng không tính là nghẽn dù bản dịch đã chờ lâu", async ({ page, context, harness, baseURL }) => {
  await givenQueued(harness, 9);
  await nowIs(harness, context, baseURL!);
  await page.goto("/queue");
  await page.getByTestId("queue-pause").click();
  await expect(page.getByTestId("queue-paused")).toBeVisible(T10);
  await openSpeed(page);

  await expect(summary(page)).toHaveText("Hàng đợi dịch đang tạm dừng, các chỗ khác không nghẽn", T10);
  await expect(badge(page, "queue")).toHaveText("Đang tạm dừng");
  await expect(place(page, "queue")).toContainText("Đang tạm dừng nên không tính là nghẽn. 9 bản dịch đang chờ bật lại.");
  await expect(place(page, "queue").getByTestId("speed-queue-link")).toHaveAttribute("href", "/queue");
});

// ---------------------------------------------------------------------------
// AC-11
// ---------------------------------------------------------------------------

test("AC-11 Báo N người: điền sẵn người bị ảnh hưởng, trừ chính admin và tài khoản khoá, rồi gửi được", async ({ page, context, harness, baseURL }) => {
  await createMembers(harness, AN, BINH, CHI, KHOA);
  await nowIs(harness, context, baseURL!);
  await harness.seedSpeed({ timings: busyJira });
  await harness.seedErrors([jiraError(AN, "16:20"), jiraError(BINH, "16:40"), jiraError(KHOA, "16:55"), jiraError(ADMIN, "17:11")]);
  await harness.lockAccount(KHOA);
  await openSpeed(page);

  await expect(summary(page)).toHaveText("Đang nghẽn ở Jira, app vẫn nhẹ", T10);
  await expect(advice(page)).toHaveText("Nên báo 2 người đang bị Jira ảnh hưởng.");
  await expect(place(page, "jira")).toContainText("4 người bị ảnh hưởng, tính cả bạn và 1 người đã khoá.");
  await expect(messageButton(page, "jira")).toHaveText("Báo 2 người");
  await messageButton(page, "jira").click();
  await expectPrefilled(page, harness, [AN, BINH], [CHI], jiraMessage);

  await page.getByRole("button", { name: "Gửi tin", exact: true }).click();
  await expect(page.getByTestId("message-sent")).toContainText("Đã gửi cho 2 người", T10);
  const [row] = await harness.sentMessages();
  expect(row).toMatchObject({ level: "important", body: jiraMessage, recipients: 2 });
  expect(await harness.messageReaders(row!.id)).toEqual({ read: [], unread: [AN, BINH] });
});

test("AC-11 Không có ai để báo thì không có nút: chưa thành sự cố, chỉ có bạn và người đã khoá, chỉ việc app tự chạy", async ({ page, context, harness, baseURL }) => {
  await createMembers(harness, AN, KHOA);
  await nowIs(harness, context, baseURL!);
  // Jira vượt ngưỡng nhưng chỉ một người gặp trong chốc lát.
  await harness.seedSpeed({ timings: [calls("jira", "16:30", 0, 91), calls("jira", "16:30", 0, 9, "failed")] });
  await harness.seedErrors([jiraError(AN, "16:30")]);
  // GitHub: chỉ việc nền. AI: chỉ chính admin và một người đã khoá; tỷ lệ chưa vượt nên chỉ "Đang có sự cố".
  await harness.seedSpeed({ timings: [calls("ai", "16:30", 0, 45), calls("ai", "16:30", 0, 1, "failed")] });
  await harness.seedErrors([
    { username: null, tool: TRANSLATOR, kind: "external", code: "github_failed:network", source: "poll", at: at("16:30"), until: at("17:10"), count: 5 },
    aiError(ADMIN, "16:25"),
    aiError(KHOA, "16:50"),
  ]);
  await harness.lockAccount(KHOA);
  await openSpeed(page);

  await expect(place(page, "jira")).toContainText("Chưa thành sự cố, không có ai để báo.", T10);
  await expect(place(page, "jira").getByTestId("speed-errors-link")).toHaveCount(0);
  await expect(badge(page, "ai")).toHaveText("Đang có sự cố");
  await expect(place(page, "ai")).toHaveAttribute("data-attention", "true");
  await expect(place(page, "ai")).toContainText("Hỏng 1 trong 46 lần gọi từ 16:00 tới giờ, chưa vượt ngưỡng.");
  await expect(place(page, "ai")).toContainText("2 người bị ảnh hưởng, tính cả bạn và 1 người đã khoá.");
  await expect(place(page, "ai")).toContainText("Không có ai khác để báo.");
  await expect(badge(page, "github")).toHaveText("Đang có sự cố");
  await expect(place(page, "github")).toContainText("Đang lỗi từ 16:30, gần nhất lúc 17:10.");
  await expect(place(page, "github")).toContainText("Chỉ việc app tự chạy bị ảnh hưởng, không có ai để báo.");
  await expect(page.getByTestId("speed-message")).toHaveCount(0);
  await expect(advice(page)).toHaveText("Nhiều hệ cùng hỏng một lúc thường do mạng của máy chạy app, nên kiểm tra mạng trước.");
});

test("AC-11 Hai hệ ngoài cùng lỗi: khuyên kiểm tra mạng trước, mỗi hệ một nút báo đúng người", async ({ page, context, harness, baseURL }) => {
  await createMembers(harness, AN, BINH, CHI);
  await nowIs(harness, context, baseURL!);
  await harness.seedSpeed({ timings: [calls("jira", "16:30", 0, 10, "limited"), calls("jira", "16:30", 0, 1, "failed"), calls("ai", "16:30", 0, 20), calls("ai", "16:30", 0, 6, "limited")] });
  await harness.seedErrors([jiraError(AN, "16:20"), jiraError(BINH, "16:50"), aiError(BINH, "16:25"), aiError(CHI, "16:55")]);
  await openSpeed(page);

  await expect(advice(page)).toHaveText("Nhiều hệ cùng hỏng một lúc thường do mạng của máy chạy app, nên kiểm tra mạng trước. Nên báo những người đang bị Jira và AI ảnh hưởng.", T10);
  await expect(place(page, "ai")).toContainText("Không hỏng lần nào trong 26 lần gọi từ 16:00 tới giờ.");
  await expect(place(page, "ai")).toContainText("6 lần AI bảo gọi chậm lại, không tính là hỏng.");
  await expect(messageButton(page, "jira")).toHaveText("Báo 2 người");
  await messageButton(page, "ai").click();
  await expectPrefilled(page, harness, [BINH, CHI], [AN], aiMessage);
});

// ---------------------------------------------------------------------------
// AC-12
// ---------------------------------------------------------------------------

test("AC-12 Đổi ngưỡng rồi lưu: tình trạng, câu chữ và đường ngưỡng tính lại, mở lại trang vẫn còn", async ({ page, context, harness, baseURL }) => {
  await givenBusy(harness, context, baseURL!);
  const puts = trackSaves(page);
  await openSpeed(page);

  await expect(editButton(page)).toHaveText("Đổi ngưỡng");
  await expect(editButton(page)).toHaveAccessibleName("Đổi bốn ngưỡng");
  await editButton(page).click();
  await expect(slowMsSelect(page)).toBeFocused();
  await expect(slowMsSelect(page).locator("option")).toHaveText(["1 giây", "2 giây", "3 giây", "5 giây", "10 giây"]);
  await expect(slowMsSelect(page).locator("option:checked")).toHaveText("2 giây");
  await expect(slowPercentInput(page)).toHaveValue("5");
  await expect(failedPercentInput(page)).toHaveValue("5");
  await expect(waitInput(page)).toHaveValue("15");
  const form = page.getByTestId("speed-thresholds-form");
  for (const text of ["Từ 1 đến 50. Và phải có từ 10 request chậm.", "Từ 1 đến 50. Và phải có từ 3 lần hỏng.", "Từ 5 đến 240.", "Mọi admin dùng chung bốn ngưỡng này. Đổi xong, 7 ngày trên biểu đồ cũng tính lại theo ngưỡng mới."]) {
    await expect(form).toContainText(text);
  }
  await expect(saveButton(page)).toHaveText("Lưu ngưỡng");

  await slowMsSelect(page).selectOption({ label: "10 giây" });
  await failedPercentInput(page).fill("10");
  await waitInput(page).fill("30");
  await waitInput(page).press("Enter");

  const saved = page.getByTestId("speed-thresholds-saved");
  await expect(saved).toHaveText("Đã lưu ngưỡng. Số liệu đã tính lại.", T10);
  await expect(saved).toHaveAttribute("role", "status");
  await expect.poll(() => puts).toEqual([{ slowMs: 10_000, slowPercent: 5, failedPercent: 10, waitMinutes: 30 }]);
  await expect(editButton(page)).toBeFocused();

  const newLine = "Ngưỡng: app quá 5% request chậm hơn 10 giây, hệ ngoài quá 10% lần gọi hỏng, bản dịch chờ quá 30 phút.";
  const expectRecalculated = async () => {
    await expect(thresholds(page)).toContainText(newLine);
    await expect(summary(page)).toHaveText("Đang nghẽn ở Jira, app vẫn nhẹ");
    await expect(badge(page, "jira")).toHaveText("Đang có sự cố");
    await expect(badge(page, "queue")).toHaveText("Bình thường");
    await expect(badge(page, "app")).toHaveText("Bình thường");
    await expect(place(page, "jira")).toContainText("Hỏng 9 trong 100 lần gọi từ 16:00 tới giờ, chưa vượt ngưỡng.");
    await expect(place(page, "jira")).toContainText("Tỷ lệ gọi hỏng ở giờ tệ nhất mỗi ngày, ngưỡng 10%.");
    await expect(place(page, "queue")).toContainText("9 bản dịch đang chờ, lâu nhất 22 phút.");
    await expect(place(page, "queue")).toContainText("Số phút của lần chờ lâu nhất mỗi ngày, ngưỡng 30 phút.");
    await expect(chartText(page, "queue")).not.toContainText("vượt ngưỡng");
    await expect(chartText(page, "app")).not.toContainText("vượt ngưỡng");
    await expect(page.getByTestId("speed-routes-empty")).toHaveText("7 ngày qua không có request nào chậm hơn 10 giây.");
  };
  await expectRecalculated();

  await openSpeed(page);
  await expect(thresholds(page)).toContainText(newLine, T10);
  await expectRecalculated();
  await editButton(page).click();
  await expect(slowMsSelect(page).locator("option:checked")).toHaveText("10 giây");
  await expect(failedPercentInput(page)).toHaveValue("10");
  await expect(waitInput(page)).toHaveValue("30");
  await expect(page.getByTestId("speed-thresholds-saved")).toHaveCount(0);
});

test("AC-12 Nhập ngoài khoảng thì không lưu và nói rõ khoảng cho phép; Huỷ thì giữ ngưỡng cũ", async ({ page, context, harness, baseURL }) => {
  await nowIs(harness, context, baseURL!);
  await harness.seedSpeed({ timings: lightRequests });
  const puts = trackSaves(page);
  await openSpeed(page);
  await editButton(page).click();

  for (const [input, testid, bad, message] of [
    [slowPercentInput(page), "speed-slow-percent-error", "51", "Nhập số nguyên từ 1 đến 50."],
    [failedPercentInput(page), "speed-failed-percent-error", "0", "Nhập số nguyên từ 1 đến 50."],
    [waitInput(page), "speed-wait-minutes-error", "4", "Nhập số nguyên từ 5 đến 240."],
    [waitInput(page), "speed-wait-minutes-error", "241", "Nhập số nguyên từ 5 đến 240."],
    [slowPercentInput(page), "speed-slow-percent-error", "2.5", "Nhập số nguyên từ 1 đến 50."],
    [failedPercentInput(page), "speed-failed-percent-error", "", "Nhập số nguyên từ 1 đến 50."],
  ] as const) {
    const good = await input.inputValue();
    await input.fill(bad);
    await saveButton(page).click();
    const error = page.getByTestId(testid);
    await expect(error, bad).toHaveText(message);
    await expect(error).toHaveAttribute("role", "alert");
    await expect(input).toHaveAttribute("aria-invalid", "true");
    await expect(input).toHaveAccessibleDescription(message);
    await expect(input).toBeFocused();
    await input.fill(good);
  }
  await expect.poll(() => puts).toEqual([]);

  await slowPercentInput(page).fill("20");
  await page.getByTestId("speed-thresholds-cancel").click();
  await expect(page.getByTestId("speed-thresholds-form")).toHaveCount(0);
  await expect(editButton(page)).toBeFocused();
  await expect(thresholds(page)).toContainText(DEFAULT_LINE);
  await editButton(page).click();
  await expect(slowPercentInput(page)).toHaveValue("5");
  await expect.poll(() => puts).toEqual([]);
});

test("AC-12 Lưu hỏng thì giữ số đã nhập; lưu được mà tải lại hỏng thì nói số liệu chưa tính lại", async ({ page, context, harness, baseURL }) => {
  await nowIs(harness, context, baseURL!);
  await harness.seedSpeed({ timings: lightRequests });
  await openSpeed(page);
  await editButton(page).click();
  await slowPercentInput(page).fill("1");
  await waitInput(page).fill("60");

  let fail!: () => void;
  const held = new Promise<void>((resolve) => (fail = resolve));
  await page.route("**/api/admin/speed/thresholds", async (route) => {
    await held;
    await route.abort("failed");
  });
  await saveButton(page).click();
  await expect(saveButton(page)).toHaveText("Đang lưu…");
  await expect(slowPercentInput(page)).toBeDisabled();
  await expect(slowMsSelect(page)).toBeDisabled();
  fail();

  const error = page.getByTestId("speed-thresholds-error");
  await expect(error).toHaveText("Chưa lưu được ngưỡng. Kiểm tra mạng rồi bấm lại.", T10);
  await expect(error).toHaveAttribute("role", "alert");
  await expect(slowPercentInput(page)).toHaveValue("1");
  await expect(waitInput(page)).toHaveValue("60");
  await expect(page.getByTestId("speed-thresholds-saved")).toHaveCount(0);

  await page.unroute("**/api/admin/speed/thresholds");
  await page.route("**/api/admin/speed", (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "internal" }) }));
  await saveButton(page).click();
  await expect(page.getByTestId("speed-thresholds-saved-stale")).toHaveText("Đã lưu ngưỡng mới. Số liệu chưa tính lại được, mở lại trang để xem.", T10);
  await expect(thresholds(page)).toContainText("Ngưỡng: app quá 1% request chậm hơn 2 giây, hệ ngoài quá 5% lần gọi hỏng, bản dịch chờ quá 60 phút.");

  await page.unroute("**/api/admin/speed");
  await openSpeed(page);
  // 1,2% nay đã quá 1%.
  await expect(badge(page, "app")).toHaveText("Vượt ngưỡng", T10);
});

// ---------------------------------------------------------------------------
// Menu, quyền, tải, màn hẹp (mục UI)
// ---------------------------------------------------------------------------

test("AC-10 Menu: mục Tốc độ nằm giữa Lỗi và Nhắn tin; member không thấy, mở thẳng thì chưa được cấp quyền", async ({ page, context, harness, baseURL }) => {
  await createMembers(harness, AN);
  await harness.setAccess(AN, [{ tool: TODO }]);
  await page.goto("/admin/members");
  const sidebar = page.getByTestId("app-sidebar");
  const ops = sidebar.locator('[data-nav-group="ops"]');
  await expect.poll(() => ops.locator("a").evaluateAll((els) => els.map((e) => e.getAttribute("data-testid"))), T5).toEqual(["nav-attention", "nav-usage", "nav-errors", "nav-speed", "nav-data", "nav-messages"]);
  const nav = sidebar.getByTestId("nav-speed");
  await expect(nav).toHaveText("Tốc độ");
  await nav.click();
  await expect(page).toHaveURL(/\/admin\/speed$/, T10);
  await expect(heading(page)).toBeVisible(T10);
  await expect(nav).toHaveAttribute("aria-current", "page");

  await actAs(harness, context, baseURL!, AN);
  await page.goto("/todo");
  await expect(page.getByTestId("nav-todo-board")).toBeVisible(T10);
  await expect(page.getByTestId("nav-speed")).toHaveCount(0);
  await page.goto("/admin/speed");
  await expect(page.getByTestId("no-access-page")).toHaveAttribute("data-tool", "admin", T10);
  await expect(speedPage(page)).toHaveCount(0);
});

test("AC-10 Trang Tốc độ: đang tải, tải lỗi rồi Thử lại, quay lại tab thì tải lại, tải hỏng thì giữ số cũ", async ({ page, context, harness, baseURL }) => {
  await nowIs(harness, context, baseURL!);
  await harness.seedSpeed({ timings: lightRequests });

  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  let broken = true;
  await page.route("**/api/admin/speed", async (route) => {
    if (!broken) return route.continue();
    await held;
    await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "internal" }) });
  });
  await page.goto("/admin/speed");
  await expect(page.getByTestId("speed-loading")).toHaveText("Đang tải số liệu…", T5);
  release();
  const error = page.getByTestId("speed-error");
  await expect(error).toContainText("Không tải được số liệu", T10);
  await expect(error).toContainText("Kiểm tra app còn chạy rồi thử lại.");
  await expect(summary(page)).toHaveCount(0);

  broken = false;
  await page.getByTestId("speed-retry").click();
  await expect(place(page, "app")).toContainText("12 trong 1.000.", T10);
  await expect(error).toHaveCount(0);
  await expect(heading(page)).toBeFocused();

  broken = true;
  await returnToTab(page);
  await expect(page.getByTestId("speed-refresh-error")).toHaveText("Chưa cập nhật được. Đang hiện số liệu của lần tải trước.", T10);
  await expect(place(page, "app")).toContainText("12 trong 1.000.");

  await harness.seedSpeed({ timings: [request(TRANSLATOR, ISSUES, 0, 100, 1_000)] });
  broken = false;
  await returnToTab(page);
  await expect(place(page, "app")).toContainText("12 trong 2.000.", T10);
  await expect(page.getByTestId("speed-refresh-error")).toHaveCount(0);
});

test("AC-10 Trang Tốc độ màn hẹp 480px: đọc được mọi khối, không tràn ngang", async ({ page, context, harness, baseURL }) => {
  await givenBusy(harness, context, baseURL!);
  await harness.seedSpeed({ machine: beforeMachine() });
  await page.setViewportSize({ width: 480, height: 800 });
  await openSpeed(page);

  await expect(places(page)).toHaveCount(6, T10);
  await expect(messageButton(page, "jira")).toBeVisible();
  for (const label of ["Trước đó", "7 ngày qua", "Giới hạn"]) await expect(metric(page, "cpu").getByText(label, { exact: true })).toBeVisible();
  await expect(routeRow(page, MONTH)).toBeVisible();
  await expect(page.getByTestId("speed-routes-copy")).toBeVisible();
  await expect.poll(() => overflow(page)).toBeLessThanOrEqual(0);
  await editButton(page).click();
  await expect(saveButton(page)).toBeVisible();
  await expect.poll(() => overflow(page)).toBeLessThanOrEqual(0);
});
