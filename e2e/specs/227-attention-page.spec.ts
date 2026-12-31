// @story: 227
import { test, expect, type Harness, type SeedError, type SeedIssue, type SeedMachineReading, type SeedTiming } from "../support/harness";
import type { BrowserContext, Page } from "@playwright/test";

/**
 * Trang Cần xử lý, số ở menu và "Báo N người" (AC-10 – AC-12). Hai cách dựng Given:
 * - Dữ liệu thật qua `/__test__/*` (harness): đường đi đầy đủ từ số đo, sổ lỗi, hàng đợi, sao lưu và lượt dùng tới màn hình.
 * - Biến thể câu chữ khó dựng: chặn response `/api/admin/attention` bằng đúng dạng ở mục "Hợp đồng API" của spec.
 *
 * Giờ: "hôm nay" là thứ Tư 30/12/2026, lúc 17:20 giờ VN; mọi giờ trong file là giờ VN. 1 GB = 1024^3 byte.
 */
test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

const T10 = { timeout: 10_000 };
const ADMIN = "fake-user";
const PASSWORD = "mat-khau-thanh-vien-227";
const AN = "an-pham";
const BINH = "binh-do";
const CHI = "chi-vu";
const DUNG = "dung-le";
const HOA = "hoa-le";
const KHOA = "da-khoa";

const WORKLOG = "worklog-assistant";
const TODO = "todo";
const TRANSLATOR = "translator";

const EMPTY_ADVICE = "App tự xem GitHub, Jira, Slack, AI, ổ đĩa, sao lưu, lỗi, tốc độ và người dùng. Có việc thì trang này và số trên menu sẽ báo.";
const INFO_ONLY_ADVICE = "Bên dưới là vài điều nên biết, lúc nào rảnh thì xem.";
const NETWORK_ADVICE = "Nhiều hệ cùng hỏng một lúc thường do mạng của máy chạy app, nên kiểm tra mạng trước.";
const NOTE = "Tính lúc 17:20. Hết nguyên nhân thì dòng tự mất, không cần đánh dấu đã xong. Số đo trễ tối đa 5 phút.";
const EMPTY_NOTE = "Tính lúc 17:20. Số đo trễ tối đa 5 phút.";
const INFO_GROUP_LINE = "Không cần làm ngay, nên không tính vào số ở menu.";
const jiraMessage = "Chào bạn, Jira đang lỗi từ 16:20 ngày 30/12 nên Worklog Assistant có thể báo lỗi. Đây không phải lỗi của bạn, chưa cần đổi token hay làm gì thêm. Lát nữa bạn thử lại nhé.";

// ---------------------------------------------------------------------------
// Given thật: giờ, tài khoản, số đo, sổ lỗi, hàng đợi
// ---------------------------------------------------------------------------

/** `time` giờ VN, cách hôm nay (30/12/2026) `daysAgo` ngày. */
const at = (time: string, daysAgo = 0) => new Date(Date.parse(`2026-12-30T${time}:00+07:00`) - daysAgo * 86_400_000).toISOString();
const dayOf = (daysAgo: number) => new Date(Date.UTC(2026, 11, 30) - daysAgo * 86_400_000).toISOString().slice(0, 10);
const gb = (n: number) => Math.round(n * 1024 ** 3);

async function createMembers(harness: Harness, ...usernames: string[]) {
  for (const username of usernames) await harness.createAccount({ username, password: PASSWORD, role: "member" });
}
async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}
/** Cố định đồng hồ app lúc 17:20 hôm nay và đăng nhập lại admin (phiên mặc định tạo trước khi chỉnh đồng hồ). */
async function nowIs(harness: Harness, context: BrowserContext, baseURL: string) {
  await harness.setClock(at("17:20"));
  await actAs(harness, context, baseURL, ADMIN);
}

const jiraError = (username: string | null, time: string): SeedError => ({ username, tool: WORKLOG, kind: "external", code: "jira_failed:timeout", source: "GET /api/worklog-assistant/day", at: at(time) });

const timing = (kind: SeedTiming["kind"], tool: string, name: string, time: string, ms: number, times: number, outcome: NonNullable<SeedTiming["outcome"]> = "ok"): SeedTiming => ({ at: at(time), tool, kind, name, ms, times, outcome });
/** Jira từ 16:00: 6 trong 10 lần gọi hỏng. */
const failingJira: SeedTiming[] = [timing("external", WORKLOG, "jira", "16:30", 300, 4), timing("external", WORKLOG, "jira", "16:30", 300, 6, "failed")];
/** App hôm nay: 1.000 request, 60 chậm (6%); hai route vượt ngưỡng, route chậm nhiều nhất là của Worklog Assistant. */
const slowRequests: SeedTiming[] = [
  timing("request", WORKLOG, "GET /api/worklog/month/:month", "09:00", 700, 338),
  timing("request", WORKLOG, "GET /api/worklog/month/:month", "09:00", 7_000, 42),
  timing("request", TODO, "POST /api/todo/stickies", "09:00", 100, 82),
  timing("request", TODO, "POST /api/todo/stickies", "09:00", 3_000, 18),
  timing("request", TRANSLATOR, "GET /api/translator/issues", "09:00", 100, 520),
];

const disk = (free: number, time = "17:00"): SeedMachineReading => ({ at: at(time), cpuPercent: 20, ramUsedBytes: gb(6), ramTotalBytes: gb(16), appRamBytes: gb(0.3), diskFreeBytes: gb(free), diskTotalBytes: gb(256) });

const titles = ["ログイン画面が崩れる", "請求書のPDFが出力できない", "検索結果の並び順がおかしい", "通知メールが二重に届く", "CSV取込で文字化けする", "権限設定が保存されない", "一覧の読み込みが遅い", "締め日の計算が合わない", "添付ファイルが開けない"];
const issue = (n: number): SeedIssue => ({ nodeId: `I_${n}`, repo: "acme/web", number: n, url: `https://ghes.example/acme/web/issues/${n}`, title: titles[n - 1]!, body: "再現手順を確認してください。", assignees: [], updatedAt: at("16:58"), comments: [] });
/** `jobs` bản dịch vào hàng đợi lúc 16:58 (chưa chạy). */
async function givenQueued(harness: Harness, jobs: number) {
  await harness.setClock(at("16:58"));
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues(Array.from({ length: jobs }, (_, i) => issue(i + 1)));
  await harness.runPoll();
}

/**
 * Đủ 9 loại việc bằng dữ liệu thật, lúc 17:20: Jira lỗi từ 16:20 (4 người, gồm admin và một tài khoản khoá), ổ đĩa còn 1,58 GB, dữ liệu gốc hỏng,
 * hoa-le 5 lần bị Jira từ chối token buổi sáng, 9 bản dịch chờ 22 phút, app 6% request chậm, một lỗi trang Todo 3 lần, dung-le chưa bắt đầu,
 * chi-vu lâu không dùng. Đúng ra: 3 việc nên làm ngay, 4 việc cần xem, 2 việc để biết.
 */
async function givenEverything(harness: Harness, context: BrowserContext, baseURL: string) {
  await createMembers(harness, AN, BINH, CHI, DUNG, HOA, KHOA);
  await harness.setClock(at("17:00", 10));
  await harness.setAccess(CHI, [{ tool: TODO }]);
  await harness.setAccess(DUNG, [{ tool: TODO }]);
  await harness.seedUsage([{ username: CHI, tool: TODO, day: dayOf(45), opens: 1 }]);
  await givenQueued(harness, 9);
  await nowIs(harness, context, baseURL);
  await harness.lockAccount(KHOA);
  await harness.seedSpeed({ timings: [...slowRequests, ...failingJira], machine: [disk(1.58)] });
  const badToken: SeedError = { username: HOA, tool: WORKLOG, kind: "input", code: "jira_check_failed:unauthorized", source: "POST /api/worklog-assistant/check", at: at("09:10"), until: at("10:05"), count: 5 };
  const broken = (username: string, time: string): SeedError => ({ username, tool: TODO, kind: "web", code: "render_failed", source: "pages-C1a2B3d4.js:14:8812", at: at(time) });
  await harness.seedErrors([
    jiraError(AN, "16:20"),
    jiraError(BINH, "16:50"),
    jiraError(ADMIN, "16:55"),
    jiraError(KHOA, "17:00"),
    jiraError(AN, "17:11"),
    badToken,
    broken(AN, "10:00"),
    broken(BINH, "10:10"),
    broken(CHI, "10:20"),
  ]);
  await harness.setBackupStatus({ reason: "corrupt", lastGoodAt: at("09:00", 1), folder: null });
}

/** Jira lỗi từ 16:20 và đang diễn ra; chi-vu không bị. */
async function givenJiraOutage(harness: Harness, context: BrowserContext, baseURL: string) {
  await createMembers(harness, AN, BINH, CHI, KHOA);
  await nowIs(harness, context, baseURL);
  await harness.lockAccount(KHOA);
  await harness.seedSpeed({ timings: failingJira });
  await harness.seedErrors([jiraError(AN, "16:20"), jiraError(BINH, "16:50"), jiraError(ADMIN, "16:55"), jiraError(KHOA, "17:00"), jiraError(AN, "17:11")]);
}

// ---------------------------------------------------------------------------
// Given bằng response giả: đúng dạng ở "Hợp đồng API"
// ---------------------------------------------------------------------------

type Level = "now" | "look" | "info";
type Item = { id: string; kind: string; level: Level } & Record<string, unknown>;

const view = (items: Item[]) => ({
  today: "2026-12-30",
  checkedAt: at("17:20"),
  count: items.filter((i) => i.level !== "info").length,
  severe: items.filter((i) => i.level === "now").length,
  items,
});

const person = (username: string, locked = false) => ({ userId: [ADMIN, AN, BINH, CHI, DUNG, HOA, KHOA, "khanh-ho", "linh-ngo", "minh-vu"].indexOf(username) + 1, username, locked });
const people = (...usernames: string[]) => usernames.map((u) => person(u));

type Service = "github" | "jira" | "slack" | "ai";
interface OutageSpec {
  codes?: string[];
  people?: ReturnType<typeof person>[];
  directPeople?: number;
  unattributed?: number;
  from?: string;
  to?: string;
}
interface ServiceSpec {
  level?: Level;
  over?: boolean;
  from?: string;
  calls?: number;
  failed?: number;
  limited?: number;
  percent?: number | null;
  outage?: OutageSpec | null;
}
function service(name: Service, { level = "look", over = true, from = "16:00", calls = 100, failed = 60, limited = 0, percent = 60, outage = {} }: ServiceSpec = {}): Item {
  const hit = outage?.people ?? people(AN, BINH);
  return {
    id: `service:${name}`, kind: "service", level, service: name, over, failedPercent: 5,
    now: { from: at(from), calls, failed, limited, percent },
    outage: outage && {
      service: name,
      from: at(outage.from ?? "16:20"),
      to: at(outage.to ?? "17:10"),
      ongoing: true,
      failures: failed + limited,
      unattributed: outage.unattributed ?? 0,
      codes: (outage.codes ?? [`${name}_failed:timeout`]).map((code) => ({ code, count: 5 })),
      people: hit,
      directPeople: outage.directPeople ?? hit.length,
    },
  };
}

const diskItem = (free: number, level: Level, totalBytes: number | null = gb(256)): Item => ({ id: "disk", kind: "disk", level, freeBytes: gb(free), totalBytes, limitBytes: gb(5) });
const backupItem = (reason: string, level: Level, lastGoodAt: string | null): Item => ({ id: "backup", kind: "backup", level, reason, lastGoodAt });

const stuckItem = (code: string, rows: Array<[string, number, string, boolean?]>, others: string[] = []): Item => ({
  id: `stuck:${WORKLOG}:${code}`, kind: "stuck", level: "look", tool: WORKLOG, code,
  people: rows.map(([username, count, lastAt, locked]) => ({ person: person(username, locked), count, firstAt: at("08:00"), lastAt: at(lastAt) })),
  others: people(...others),
});

const queueItem = (over: Partial<{ over: boolean; paused: boolean; waiting: number; longestWaitMs: number | null; failed: number; later: number }>): Item => ({
  id: "queue", kind: "queue", level: "look", over: false, paused: false, waiting: 0, longestWaitMs: null, waitMinutes: 15, failed: 0, later: 0, ...over,
});

const slowRoute = (tool: string, route: string) => ({ tool, route, requests: 100, slow: 20, percent: 20, over: true, averageMs: 900, longestMs: 8_000 });
const appSlowItem = (over: boolean, percent: number | null, routes: ReturnType<typeof slowRoute>[]): Item => ({ id: "app_slow", kind: "app_slow", level: over ? "look" : "info", over, percent, slowMs: 2_000, slowPercent: 5, routes });

type AppErrorRow = [code: string, count: number, kind?: "system" | "web", tool?: string];
function appError(rows: AppErrorRow[], who: string[] = []): Item {
  return {
    id: "app_error", kind: "app_error", level: "look",
    count: rows.reduce((n, [, count]) => n + count, 0),
    people: people(...who),
    errors: rows.map(([code, count, kind = "system", tool = "app"]) => ({ tool, kind, code, source: "harness", count, lastAt: at("10:20") })),
  };
}

const notStartedItem = (...usernames: string[]): Item => ({ id: "not_started", kind: "not_started", level: "info", startDays: 7, people: people(...usernames) });
const idleItem = (rows: Array<[string, number | null]>): Item => ({ id: "idle", kind: "idle", level: "info", idleDays: 30, people: rows.map(([username, lastUsedDaysAgo]) => ({ person: person(username), lastUsedDaysAgo })) });

const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
/** Trang và số ở menu đều trả từ `items`. */
async function givenView(page: Page, items: Item[]) {
  const data = view(items);
  await page.unroute("**/api/admin/attention");
  await page.unroute("**/api/admin/attention/count");
  await page.route("**/api/admin/attention", (route) => route.fulfill(json(data)));
  await page.route("**/api/admin/attention/count", (route) => route.fulfill(json({ count: data.count, severe: data.severe })));
}

// ---------------------------------------------------------------------------
// Màn hình
// ---------------------------------------------------------------------------

const attentionPage = (page: Page) => page.getByTestId("attention-page");
const heading = (page: Page) => page.getByRole("heading", { level: 1, name: "Cần xử lý", exact: true });
const summary = (page: Page) => page.getByTestId("attention-summary");
const advice = (page: Page) => page.getByTestId("attention-advice");
const note = (page: Page) => page.getByTestId("attention-note");
const groups = (page: Page) => page.getByTestId("attention-group");
const group = (page: Page, level: Level) => page.locator(`[data-testid="attention-group"][data-level="${level}"]`);
const items = (page: Page) => page.getByTestId("attention-item");
const item = (page: Page, id: string) => page.locator(`[data-testid="attention-item"][data-id="${id}"]`);
const title = (page: Page, id: string) => item(page, id).getByTestId("attention-item-title");
const todo = (page: Page, id: string) => item(page, id).getByTestId("attention-item-todo");
const why = (page: Page, id: string) => item(page, id).getByTestId("attention-item-why");
const links = (page: Page, id: string) => item(page, id).getByTestId("attention-link");
const messageButtons = (page: Page) => page.getByTestId("attention-message");
const messageButton = (page: Page, name: Service) => page.locator(`[data-testid="attention-message"][data-service="${name}"]`);
const nav = (page: Page) => page.getByTestId("nav-attention");
const navCount = (page: Page) => page.getByTestId("nav-attention-alert");
const attributes = (page: Page, testid: string, attribute: string) => page.getByTestId(testid).evaluateAll((els, a) => els.map((e) => e.getAttribute(a)), attribute);
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function openAttention(page: Page) {
  await page.goto("/admin/attention");
  await expect(heading(page)).toBeVisible(T10);
  await expect(summary(page)).toBeVisible(T10);
}
async function show(page: Page, rows: Item[]) {
  await givenView(page, rows);
  await openAttention(page);
}

type LinkTo = readonly [name: string, href: string | RegExp];
const ERRORS_CAUSE: LinkTo = ["Xem nguyên nhân ở trang Lỗi", "/admin/errors"];
const ERRORS: LinkTo = ["Mở trang Lỗi", "/admin/errors"];
const SPEED: LinkTo = ["Mở trang Tốc độ", "/admin/speed"];
const AI_SETTINGS: LinkTo = ["Mở Cài đặt AI", "/admin/ai-settings"];
const STATUS: LinkTo = ["Mở Tình trạng", "/status"];
const QUEUE: LinkTo = ["Mở Hàng đợi dịch", "/queue"];
const USAGE: LinkTo = ["Mở trang Mức sử dụng", "/admin/usage"];

/** Một dòng: chuyện gì (h3), cần làm gì, vì sao, và các link đích. */
async function expectRow(page: Page, id: string, row: { title: string; todo: string; why?: string; links: readonly LinkTo[] }) {
  await expect(title(page, id), id).toHaveText(row.title, T10);
  await expect(item(page, id).getByRole("heading", { level: 3, name: row.title, exact: true })).toBeVisible();
  await expect(todo(page, id), id).toHaveText(row.todo);
  if (row.why !== undefined) await expect(why(page, id), id).toHaveText(row.why);
  await expect(links(page, id), id).toHaveText(row.links.map(([name]) => name));
  for (const [i, [, href]] of row.links.entries()) await expect(links(page, id).nth(i), id).toHaveAttribute("href", href);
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
// AC-10: trang, dữ liệu thật
// ---------------------------------------------------------------------------

test("AC-10 Trang Cần xử lý: câu đầu trang, ba nhóm đúng thứ tự và đủ chín loại việc từ dữ liệu thật", async ({ page, context, harness, baseURL }) => {
  await givenEverything(harness, context, baseURL!);
  await openAttention(page);

  await expect(summary(page)).toHaveText("7 việc cần xử lý, trong đó 3 việc nên làm ngay", T10);
  await expect(advice(page)).toHaveCount(0);
  await expect(note(page)).toHaveText(NOTE);
  await expect.poll(() => attributes(page, "attention-group", "data-level")).toEqual(["now", "look", "info"]);
  for (const [level, name] of [["now", "Nên làm ngay"], ["look", "Cần xem"], ["info", "Để biết"]] as const) {
    await expect(group(page, level).getByRole("heading", { level: 2, name, exact: true })).toBeVisible();
  }
  await expect(group(page, "info")).toContainText(INFO_GROUP_LINE);
  await expect.poll(() => attributes(page, "attention-item", "data-kind")).toEqual(["service", "disk", "backup", "stuck", "queue", "app_slow", "app_error", "not_started", "idle"]);
  await expect.poll(() => attributes(page, "attention-item", "data-level")).toEqual(["now", "now", "now", "look", "look", "look", "look", "info", "info"]);
  await expect(group(page, "now").getByTestId("attention-item")).toHaveCount(3);
  await expect(group(page, "info").getByTestId("attention-item")).toHaveCount(2);

  await expectRow(page, "service:jira", {
    title: "Jira lỗi từ 16:20, lần lỗi gần nhất lúc 17:11",
    todo: "Chưa báo thì nên báo 2 người bị ảnh hưởng, để họ biết không phải lỗi của mình.",
    why: "Hỏng 6 trong 10 lần gọi từ 16:00 tới giờ (60%, ngưỡng 5%). 4 người bị ảnh hưởng, tính cả bạn và 1 người đã khoá.",
    links: [ERRORS_CAUSE],
  });
  await expect(messageButton(page, "jira")).toHaveText("Báo 2 người");
  await expectRow(page, "disk", {
    title: "Ổ đĩa của máy chạy app chỉ còn 1,5 GB",
    todo: "Xoá bớt file không cần trên ổ chứa dữ liệu của app cho tới khi trống hơn 5 GB. Đừng xoá gì trong thư mục dữ liệu của app.",
    why: "Cả ổ 256 GB, app nhắc từ khi còn dưới 5 GB. Hết chỗ thì app không lưu và không sao lưu được dữ liệu. Dòng “File log” ở cuối trang Tình trạng cho biết đó là ổ nào.",
    links: [STATUS],
  });
  await expectRow(page, "backup", {
    title: "Dữ liệu của app có thể đã hỏng",
    todo: "Chưa khởi động lại app hay máy, chưa deploy, và đừng xoá các bản sao lưu cũ. Mở Tình trạng để xem cách khôi phục.",
    why: "Bản sao lưu tốt gần nhất: 09:00 hôm qua.",
    links: [STATUS],
  });
  const stuck = `stuck:${WORKLOG}:jira_check_failed:unauthorized`;
  await expectRow(page, stuck, {
    title: "hoa-le gặp lỗi “Jira không nhận token” 5 lần hôm nay",
    todo: "Nên hỏi hoa-le đang vướng gì ở Worklog Assistant.",
    links: [["Xem từng lần của hoa-le", /^\/admin\/errors\/\d+$/]],
  });
  await expect(why(page, stuck)).toContainText("Ở Worklog Assistant, lần cuối lúc 10:05.");
  await expect(why(page, stuck)).toContainText("App không biết sau đó đã được chưa. Dòng này tự mất lúc nửa đêm.");
  await expect(why(page, stuck)).not.toContainText("Cũng gặp");
  await expectRow(page, "queue", {
    title: "9 bản dịch đang chờ, lâu nhất 22 phút",
    todo: "Mở Hàng đợi dịch để xem đang kẹt ở bản nào.",
    why: "App nhắc khi có bản chờ quá 15 phút.",
    links: [QUEUE],
  });
  await expectRow(page, "app_slow", {
    title: "Hôm nay app chậm: 6% request lâu hơn 2 giây",
    todo: "Chép bảng Việc chậm nhiều nhất ở trang Tốc độ rồi gửi người viết app.",
    why: "App nhắc khi quá 5%. Không tính lúc app chờ GitHub, Jira, Slack và AI. Hay chậm nhất là ở Worklog Assistant.",
    links: [SPEED],
  });
  await expectRow(page, "app_error", {
    title: "Lỗi “Màn hình không hiện được” lặp lại 3 lần hôm nay",
    todo: "Cần người viết app sửa. Mở trang Lỗi, dòng Lỗi của app, để chép rồi gửi họ.",
    links: [ERRORS],
  });
  for (const text of ["Ở Todo.", "Lần cuối lúc 10:20.", "Người gặp:", AN, BINH, CHI, "Dòng này tự mất lúc nửa đêm, kể cả khi chưa sửa."]) {
    await expect(why(page, "app_error")).toContainText(text);
  }
  await expectRow(page, "not_started", {
    title: "dung-le được cấp tool quá 7 ngày mà chưa dùng",
    todo: "Có thể họ vướng lúc bắt đầu. Soạn tin hỏi thăm ở trang Mức sử dụng.",
    links: [USAGE],
  });
  await expect(item(page, "not_started")).not.toContainText("Gồm");
  await expectRow(page, "idle", {
    title: "chi-vu không dùng app từ 30 ngày trở lên",
    todo: "Có thể họ đang nghỉ hoặc đã chuyển nhóm. Soạn tin hỏi thăm ở trang Mức sử dụng trước khi khoá ai.",
    links: [USAGE],
  });
  await expect(why(page, "idle")).toContainText("Lần cuối dùng: chi-vu 45 ngày trước");
  await expect(messageButtons(page)).toHaveCount(1);
});

test("AC-10 Trang Cần xử lý: bấm link của từng dòng thì tới đúng chỗ xử lý", async ({ page, context, harness, baseURL }) => {
  await givenEverything(harness, context, baseURL!);
  for (const [id, url, h1] of [
    ["service:jira", /\/admin\/errors$/, "Lỗi"],
    ["app_slow", /\/admin\/speed$/, "Tốc độ"],
    ["not_started", /\/admin\/usage$/, "Mức sử dụng"],
    ["queue", /\/queue$/, null],
    ["disk", /\/status$/, null],
    [`stuck:${WORKLOG}:jira_check_failed:unauthorized`, /\/admin\/errors\/\d+$/, /Lỗi của hoa-le hôm nay/],
  ] as const) {
    await openAttention(page);
    await links(page, id).click();
    await expect(page).toHaveURL(url, T10);
    if (h1 !== null) await expect(page.getByRole("heading", { level: 1, name: h1, exact: typeof h1 === "string" })).toBeVisible(T10);
  }
});

test("AC-10 Trang Cần xử lý: không có việc nào thì nói rõ, không vẽ nhóm nào", async ({ page, context, harness, baseURL }) => {
  await nowIs(harness, context, baseURL!);
  await openAttention(page);

  await expect(summary(page)).toHaveText("Không có việc nào cần xử lý", T10);
  await expect(advice(page)).toHaveText(EMPTY_ADVICE);
  await expect(note(page)).toHaveText(EMPTY_NOTE);
  await expect(groups(page)).toHaveCount(0);
  await expect(items(page)).toHaveCount(0);
});

test("AC-10 Trang Cần xử lý: bấm thông báo việc nặng trên máy chạy app thì mở đúng trang này", async ({ page, context, harness, baseURL }) => {
  await nowIs(harness, context, baseURL!);
  await harness.seedSpeed({ machine: [disk(1.58)] });
  expect(await harness.checkAttention()).toBe(1);
  const toasts = await harness.toasts();
  expect(toasts).toHaveLength(1);
  const target = new URL(toasts[0]!.openUrl).pathname;

  await page.goto(target);
  await expect(heading(page)).toBeVisible(T10);
  await expect(summary(page)).toHaveText("1 việc nên làm ngay", T10);
  await expect(title(page, "disk")).toHaveText("Ổ đĩa của máy chạy app chỉ còn 1,5 GB");
});

// ---------------------------------------------------------------------------
// AC-10: câu đầu trang và câu khuyên
// ---------------------------------------------------------------------------

test("AC-10 Đầu trang: chỉ việc cần xem, chỉ việc nên làm ngay, chỉ việc để biết; nhóm trống thì ẩn", async ({ page }) => {
  for (const { rows, headline, tip, levels } of [
    { rows: [diskItem(4, "look"), queueItem({ failed: 2 })], headline: "2 việc cần xem, chưa việc nào phải làm ngay", tip: null, levels: ["look"] },
    { rows: [diskItem(1, "now"), backupItem("corrupt", "now", null)], headline: "2 việc nên làm ngay", tip: null, levels: ["now"] },
    { rows: [notStartedItem(DUNG), idleItem([[CHI, 45]])], headline: "Không có việc nào cần xử lý", tip: INFO_ONLY_ADVICE, levels: ["info"] },
  ]) {
    await show(page, rows);
    await expect(summary(page)).toHaveText(headline, T10);
    if (tip === null) await expect(advice(page)).toHaveCount(0);
    else await expect(advice(page)).toHaveText(tip);
    await expect(note(page)).toHaveText(NOTE);
    await expect.poll(() => attributes(page, "attention-group", "data-level")).toEqual(levels);
  }
});

test("AC-10 Đầu trang: hai hệ ngoài cùng nặng thì khuyên kiểm tra mạng, trừ hệ bị bảo chậm lại hay cần sửa cấu hình", async ({ page }) => {
  const jira = service("jira", { level: "now" });
  await show(page, [jira, service("slack", { level: "now" })]);
  await expect(advice(page)).toHaveText(NETWORK_ADVICE, T10);

  for (const [reason, other] of [
    ["AI bị bảo gọi chậm lại", service("ai", { level: "now", failed: 0, limited: 100, percent: 0, outage: { codes: ["ai_failed:rate_limited"] } })],
    ["phần lớn bị bảo chậm lại", service("slack", { level: "now", failed: 10, limited: 80, percent: 10 })],
    ["key AI bị từ chối", service("ai", { level: "now", outage: { codes: ["ai_failed:key_rejected"] } })],
    ["GitHub CLI chưa đăng nhập", service("github", { level: "now", outage: { codes: ["github_failed:not_authenticated"] } })],
    ["GitHub CLI chưa cài", service("github", { level: "now", outage: { codes: ["github_failed:gh_not_found"] } })],
    ["GitHub CLI thiếu quyền", service("github", { level: "now", outage: { codes: ["github_failed:scope_missing"] } })],
    ["hệ kia chỉ cần xem", service("slack", { level: "look" })],
  ] as const) {
    await show(page, [jira, other]);
    await expect(items(page), reason).toHaveCount(2, T10);
    await expect(advice(page), reason).toHaveCount(0);
  }
});

// ---------------------------------------------------------------------------
// AC-10: từng biến thể của từng loại việc
// ---------------------------------------------------------------------------

test("AC-10 Hệ ngoài bị bảo gọi chậm lại: key AI chung hết hạn mức dẫn sang Cài đặt AI, hệ khác dẫn sang trang Lỗi", async ({ page }) => {
  await show(page, [
    service("ai", { level: "now", failed: 0, limited: 26, calls: 26, percent: 0, outage: { codes: ["ai_failed:rate_limited"], from: "16:25", people: people(BINH, CHI) } }),
    service("jira", { over: false, calls: 40, failed: 3, limited: 30, percent: 7.5, outage: { codes: ["jira_failed:http_429"], people: people(AN, BINH) } }),
  ]);
  await expectRow(page, "service:ai", {
    title: "AI bảo app gọi chậm lại từ 16:25, lần gần nhất lúc 17:10",
    todo: "Thường là key AI chung hết hạn mức: kiểm tra hạn mức, hoặc thay key ở Cài đặt AI. Chưa báo thì nên báo 2 người bị ảnh hưởng, để họ biết không phải lỗi của mình.",
    why: "26 trong 26 lần gọi từ 16:00 tới giờ bị bảo chậm lại. 2 người bị ảnh hưởng.",
    links: [AI_SETTINGS],
  });
  await expectRow(page, "service:jira", {
    title: "Jira bảo app gọi chậm lại từ 16:20, lần gần nhất lúc 17:10",
    todo: "Jira đang giới hạn số lần app được gọi. Chưa báo thì nên báo 2 người bị ảnh hưởng, để họ biết không phải lỗi của mình.",
    why: "30 trong 40 lần gọi từ 16:00 tới giờ bị bảo chậm lại. 3 lần khác bị hỏng. 2 người bị ảnh hưởng.",
    links: [ERRORS_CAUSE],
  });
  await expect(messageButton(page, "ai")).toHaveText("Báo 2 người");
  await expect(messageButton(page, "ai")).toHaveAccessibleName("Báo 2 người bị AI ảnh hưởng");
});

test("AC-10 Hệ ngoài: key AI bị từ chối và ba lỗi GitHub CLI nói đúng nguyên nhân và dẫn đúng chỗ sửa", async ({ page }) => {
  for (const code of ["ai_failed:key_rejected", "ai_failed:access_denied"]) {
    await show(page, [service("ai", { level: "now", outage: { codes: [code], people: people(ADMIN) } })]);
    await expectRow(page, "service:ai", {
      title: "AI lỗi từ 16:20, lần lỗi gần nhất lúc 17:10",
      todo: "Key AI chung bị từ chối hoặc thiếu quyền: kiểm tra hay thay key ở Cài đặt AI.",
      why: "Hỏng 60 trong 100 lần gọi từ 16:00 tới giờ (60%, ngưỡng 5%). 1 người bị ảnh hưởng, tính cả bạn. Không có ai khác để báo.",
      links: [AI_SETTINGS],
    });
  }
  for (const [code, cause] of [
    ["github_failed:not_authenticated", "GitHub CLI trên máy chạy app chưa đăng nhập. Đăng nhập lại trên máy đó."],
    ["github_failed:scope_missing", "Token của GitHub CLI trên máy chạy app thiếu quyền. Cấp lại quyền trên máy đó."],
    ["github_failed:gh_not_found", "Máy chạy app chưa cài GitHub CLI. Cài, đăng nhập rồi khởi động lại app."],
  ] as const) {
    await show(page, [service("github", { level: "now", calls: 12, failed: 12, percent: 100, outage: { codes: [code], people: [], unattributed: 12 } })]);
    await expectRow(page, "service:github", {
      title: "GitHub lỗi từ 16:20, lần lỗi gần nhất lúc 17:10",
      todo: cause,
      why: "Hỏng 12 trong 12 lần gọi từ 16:00 tới giờ (100%, ngưỡng 5%). Chỉ việc app tự chạy bị ảnh hưởng, không có ai để báo.",
      links: [STATUS],
    });
    await expect(messageButtons(page)).toHaveCount(0);
  }
});

test("AC-10 Hệ ngoài: chỉ việc nền gặp, chỉ một người gặp, không còn ai để báo, và các câu về số lần gọi", async ({ page }) => {
  await show(page, [
    service("github", { calls: 9, failed: 9, percent: 100, outage: { codes: ["github_failed:network"], people: [], unattributed: 9 } }),
    service("jira", { over: false, calls: 10, failed: 2, limited: 1, percent: 20, outage: { people: [person(AN)], directPeople: 1 } }),
    service("slack", { calls: 0, failed: 0, over: false, percent: null, from: "17:00", outage: { people: [person(ADMIN), person(KHOA, true)] } }),
    service("ai", { over: false, calls: 8, failed: 0, percent: 0, outage: { codes: ["ai_failed:unreachable"], people: [person(ADMIN)] } }),
  ]);
  await expectRow(page, "service:github", {
    title: "GitHub lỗi từ 16:20, lần lỗi gần nhất lúc 17:10",
    todo: "Thử mở GitHub trên máy chạy app. Không vào được thì do GitHub hoặc do mạng.",
    why: "Hỏng 9 trong 9 lần gọi từ 16:00 tới giờ (100%, ngưỡng 5%). Chỉ việc app tự chạy bị ảnh hưởng, không có ai để báo.",
    links: [ERRORS_CAUSE],
  });
  await expectRow(page, "service:jira", {
    title: "Jira lỗi từ 16:20, lần lỗi gần nhất lúc 17:10",
    todo: "Mới một người gặp: xem nguyên nhân trước rồi hãy quyết có báo không.",
    why: "Hỏng 2 trong 10 lần gọi từ 16:00 tới giờ. 1 lần khác bị bảo gọi chậm lại. 1 người bị ảnh hưởng.",
    links: [ERRORS_CAUSE],
  });
  await expect(messageButton(page, "jira")).toHaveText("Báo 1 người");
  await expectRow(page, "service:slack", {
    title: "Slack lỗi từ 16:20, lần lỗi gần nhất lúc 17:10",
    todo: "Thử mở Slack trên máy chạy app. Không vào được thì do Slack hoặc do mạng.",
    why: "Chưa có lần gọi nào từ 17:00 tới giờ. 2 người bị ảnh hưởng, tính cả bạn và 1 người đã khoá. Không có ai khác để báo.",
    links: [ERRORS_CAUSE],
  });
  await expectRow(page, "service:ai", {
    title: "AI lỗi từ 16:20, lần lỗi gần nhất lúc 17:10",
    todo: "Xem nguyên nhân ở trang Lỗi.",
    why: "8 lần gọi từ 16:00 tới giờ đều được. 1 người bị ảnh hưởng, tính cả bạn. Không có ai khác để báo.",
    links: [ERRORS_CAUSE],
  });
  await expect(messageButtons(page)).toHaveCount(1);

  // Một người gặp trực tiếp nhưng việc app tự chạy cũng hỏng: không riêng ai, nên vẫn nên báo.
  await show(page, [service("jira", { level: "now", outage: { people: [person(AN)], directPeople: 1, unattributed: 4 } })]);
  await expect(todo(page, "service:jira")).toHaveText("Chưa báo thì nên báo 1 người bị ảnh hưởng, để họ biết không phải lỗi của mình.", T10);
  await expect(messageButton(page, "jira")).toHaveText("Báo 1 người");
});

test("AC-10 Hệ ngoài: tài khoản khoá được nói rõ; tỷ lệ làm tròn bằng ngưỡng thì ghi hơn 5%", async ({ page }) => {
  await show(page, [service("jira", { calls: 419, failed: 21, percent: 5, outage: { people: [person(AN), person(BINH), person(KHOA, true)] } })]);
  await expect(why(page, "service:jira")).toHaveText("Hỏng 21 trong 419 lần gọi từ 16:00 tới giờ (hơn 5%, ngưỡng 5%). 3 người bị ảnh hưởng, tính cả 1 người đã khoá.", T10);
  await expect(messageButton(page, "jira")).toHaveText("Báo 2 người");
});

test("AC-10 Hệ ngoài vượt ngưỡng nhưng chưa thành sự cố: chưa cần báo ai, dẫn sang trang Tốc độ", async ({ page }) => {
  await show(page, [service("slack", { calls: 40, failed: 6, limited: 2, percent: 15, outage: null })]);
  await expectRow(page, "service:slack", {
    title: "Slack hỏng 6 trong 40 lần gọi từ 16:00 tới giờ",
    todo: "Chưa thành sự cố nên chưa cần báo ai. Xem mấy ngày trước có bị không ở trang Tốc độ.",
    why: "Tỷ lệ hỏng 15%, ngưỡng 5%. 2 lần khác bị bảo gọi chậm lại.",
    links: [SPEED],
  });
  await expect(messageButtons(page)).toHaveCount(0);
});

test("AC-10 Ổ đĩa và sao lưu: mỗi lý do hỏng một câu, bản tốt đã cũ hay chưa có thì nói rõ", async ({ page }) => {
  await show(page, [diskItem(4.96, "look", null)]);
  await expectRow(page, "disk", {
    title: "Ổ đĩa của máy chạy app chỉ còn 4,9 GB",
    todo: "Xoá bớt file không cần trên ổ chứa dữ liệu của app cho tới khi trống hơn 5 GB. Đừng xoá gì trong thư mục dữ liệu của app.",
    why: "App nhắc từ khi còn dưới 5 GB. Hết chỗ thì app không lưu và không sao lưu được dữ liệu. Dòng “File log” ở cuối trang Tình trạng cho biết đó là ổ nào.",
    links: [STATUS],
  });

  const retry = "App tự thử lại mỗi giờ.";
  for (const row of [
    {
      item: backupItem("corrupt", "now", null),
      title: "Dữ liệu của app có thể đã hỏng",
      todo: "Chưa khởi động lại app hay máy, chưa deploy, và đừng xoá các bản sao lưu cũ. Mở Tình trạng để xem cách khôi phục.",
      why: "Chưa có bản sao lưu định kỳ nào. Có thể còn bản sao lưu lúc deploy.",
    },
    {
      item: backupItem("low_disk", "look", at("09:00")),
      title: "Không sao lưu được dữ liệu vì ổ đĩa gần đầy",
      todo: `Xoá bớt file không cần trên ổ chứa dữ liệu của app, đừng xoá gì trong thư mục dữ liệu của app. ${retry}`,
      why: "Bản sao lưu tốt gần nhất: 09:00.",
    },
    {
      item: backupItem("busy", "look", at("09:00", 1)),
      title: "Không sao lưu được vì chương trình khác đang giữ file dữ liệu của app",
      todo: `Đóng chương trình đang mở file đó trên máy chạy app, ví dụ phần mềm xem SQLite. ${retry}`,
      why: "Bản sao lưu tốt gần nhất: 09:00 hôm qua.",
    },
    {
      item: backupItem("io_error", "look", at("09:00", 1)),
      title: "Lần sao lưu dữ liệu gần nhất bị lỗi",
      todo: "Chưa cần làm gì: app tự thử lại mỗi giờ. Vài giờ nữa vẫn còn dòng này thì mở Tình trạng xem mã lỗi.",
      why: "Bản sao lưu tốt gần nhất: 09:00 hôm qua.",
    },
    {
      item: backupItem("io_error", "now", at("09:00", 3)),
      title: "Lần sao lưu dữ liệu gần nhất bị lỗi",
      todo: "Mở Tình trạng để xem mã lỗi và cách sửa. App vẫn tự thử lại mỗi giờ.",
      why: "Bản sao lưu tốt gần nhất: 09:00 ngày 27/12, đã hơn một ngày.",
    },
    { item: backupItem("io_error", "now", null), title: "Lần sao lưu dữ liệu gần nhất bị lỗi", todo: "Mở Tình trạng để xem mã lỗi và cách sửa. App vẫn tự thử lại mỗi giờ.", why: "Chưa có bản sao lưu định kỳ nào." },
  ]) {
    await show(page, [row.item]);
    await expectRow(page, "backup", { title: row.title, todo: row.todo, why: row.why, links: [STATUS] });
  }
});

test("AC-10 Người bị kẹt: nhiều người, có người khác cũng gặp, chính mình và tài khoản khoá", async ({ page }) => {
  const code = "jira_check_failed:unauthorized";
  const id = `stuck:${WORKLOG}:${code}`;
  const end = "App không biết sau đó đã được chưa. Dòng này tự mất lúc nửa đêm.";
  const commonCause = "Tìm nguyên nhân chung ở trang Lỗi trước khi hỏi từng người.";

  await show(page, [stuckItem(code, [[AN, 5, "17:12"], [BINH, 3, "10:00"]], [CHI, DUNG, HOA, "khanh-ho", "linh-ngo", "minh-vu"])]);
  await expectRow(page, id, {
    title: "an-pham và binh-do gặp đi gặp lại lỗi “Jira không nhận token” hôm nay",
    todo: `6 người khác cũng gặp hôm nay, nên có thể không phải lỗi riêng của ai. ${commonCause}`,
    links: [ERRORS],
  });
  for (const text of ["Ở Worklog Assistant: an-pham 5 lần, lần cuối lúc 17:12; binh-do 3 lần, lần cuối lúc 10:00", "Cũng gặp:", CHI, DUNG, HOA, "khanh-ho", "linh-ngo", "và 1 người khác.", end]) {
    await expect(why(page, id)).toContainText(text);
  }
  await expect(why(page, id)).not.toContainText("minh-vu");

  await show(page, [stuckItem(code, [[AN, 9, "17:00"], [BINH, 8, "16:00"], [CHI, 7, "15:00"], [DUNG, 3, "14:00"]])]);
  await expectRow(page, id, {
    title: "4 người gặp đi gặp lại lỗi “Jira không nhận token” hôm nay",
    todo: `Nhiều người cùng gặp nên có thể không phải lỗi riêng của ai. ${commonCause}`,
    links: [ERRORS],
  });
  await expect(why(page, id)).toContainText("Ở Worklog Assistant: an-pham 9 lần, lần cuối lúc 17:00; binh-do 8 lần, lần cuối lúc 16:00; chi-vu 7 lần, lần cuối lúc 15:00; và 1 người khác");
  await expect(why(page, id)).toContainText(end);
  await expect(why(page, id)).not.toContainText(DUNG);

  await show(page, [stuckItem(code, [[ADMIN, 4, "11:00"]])]);
  await expectRow(page, id, {
    title: "fake-user (bạn) gặp lỗi “Jira không nhận token” 4 lần hôm nay",
    todo: "Đây là tài khoản của bạn, không cần nhắn ai.",
    why: `Ở Worklog Assistant, lần cuối lúc 11:00. ${end}`,
    links: [["Xem từng lần của fake-user", "/admin/errors/1"]],
  });

  await show(page, [stuckItem(code, [[KHOA, 4, "11:00", true]])]);
  await expect(todo(page, id)).toHaveText("Tài khoản này đang khoá nên không nhận được tin.", T10);
  await expect(messageButtons(page)).toHaveCount(0);
});

test("AC-10 Hàng đợi dịch: chỉ có bản hỏng, đang tạm dừng, và đang chờ quá ngưỡng khi AI lỗi", async ({ page }) => {
  const failedWhy = "Có thể từ lâu, không chắc là hôm nay. App chỉ tự dịch lại khi issue trên GitHub đổi. Không tính bản hỏng vì key AI riêng của người yêu cầu.";
  await show(page, [queueItem({ failed: 4 })]);
  await expectRow(page, "queue", {
    title: "4 bản dịch hỏng hẳn",
    todo: "Bấm “Dịch lại” ở Hàng đợi dịch. Bản nào huỷ thì app cũng thôi tự dịch issue đó.",
    why: failedWhy,
    links: [QUEUE],
  });

  await show(page, [queueItem({ failed: 4, later: 7, paused: true })]);
  await expectRow(page, "queue", {
    title: "4 bản dịch hỏng hẳn",
    todo: "Bấm “Dịch lại” ở Hàng đợi dịch. Hàng đợi đang tạm dừng, nên phải bật lại thì app mới dịch.",
    why: `${failedWhy} 7 bản dịch chưa được, app đang hẹn giờ thử lại.`,
    links: [QUEUE],
  });

  await show(page, [service("ai", { level: "now" }), queueItem({ over: true, waiting: 9, longestWaitMs: 15 * 60_000 + 10_000, later: 2, failed: 3 })]);
  await expectRow(page, "queue", {
    title: "9 bản dịch đang chờ, lâu nhất hơn 15 phút",
    todo: "Có thể do AI đang lỗi, xem dòng AI ở trên. AI chạy lại thì app tự dịch tiếp.",
    why: "App nhắc khi có bản chờ quá 15 phút. 2 bản dịch chưa được, app đang hẹn giờ thử lại. Ngoài ra 3 bản đã hỏng hẳn, có thể từ lâu.",
    links: [QUEUE],
  });
});

test("AC-10 App chậm: chỉ có việc chậm trong 7 ngày thì để biết; vượt ngưỡng sát nút thì ghi hơn 5%", async ({ page }) => {
  const slowTodo = "App nói chung vẫn nhanh. Khi rảnh, chép bảng Việc chậm nhiều nhất ở trang Tốc độ gửi người viết app.";
  await show(page, [appSlowItem(false, 1, [slowRoute(WORKLOG, "GET /api/worklog/month/:month")])]);
  await expect(item(page, "app_slow")).toHaveAttribute("data-level", "info", T10);
  await expectRow(page, "app_slow", { title: "Một việc của Worklog Assistant hay chậm", todo: slowTodo, why: "Tính trong 7 ngày qua, nên sửa xong dòng này vẫn còn vài ngày.", links: [SPEED] });

  await show(page, [appSlowItem(false, 1, [slowRoute(WORKLOG, "GET /api/worklog/month/:month"), slowRoute(WORKLOG, "GET /api/worklog-assistant/day")])]);
  await expectRow(page, "app_slow", { title: "2 việc trong app hay chậm", todo: slowTodo, why: "Ở Worklog Assistant. Tính trong 7 ngày qua, nên sửa xong dòng này vẫn còn vài ngày.", links: [SPEED] });

  await show(page, [appSlowItem(true, 5, [])]);
  await expectRow(page, "app_slow", {
    title: "Hôm nay app chậm: hơn 5% request lâu hơn 2 giây",
    todo: "Chép bảng Việc chậm nhiều nhất ở trang Tốc độ rồi gửi người viết app.",
    why: "App nhắc khi quá 5%. Không tính lúc app chờ GitHub, Jira, Slack và AI.",
    links: [SPEED],
  });
});

test("AC-10 Lỗi của app: nhiều lỗi, chưa cấu hình AI, không hiện được thông báo và khi chúng đi cùng nhau", async ({ page }) => {
  const fix = "Cần người viết app sửa. Mở trang Lỗi, dòng Lỗi của app, để chép rồi gửi họ.";
  await show(page, [appError([["render_failed", 9, "web", TODO], ["poll_failed", 7], ["auto_log_failed", 5], ["unhandled", 3]])]);
  await expectRow(page, "app_error", { title: "4 lỗi của app lặp lại hôm nay, tổng cộng 24 lần", todo: fix, links: [ERRORS] });
  for (const text of ["“Màn hình không hiện được” 9 lần", "“App quét GitHub không trọn” 7 lần", "“App không tự log được theo lịch” 5 lần", "và 1 lỗi khác", "Lần cuối lúc 10:20.", "Không gắn với tài khoản nào.", "Dòng này tự mất lúc nửa đêm, kể cả khi chưa sửa."]) {
    await expect(why(page, "app_error")).toContainText(text);
  }
  await expect(why(page, "app_error")).not.toContainText("App gặp lỗi ngoài dự tính");

  await show(page, [appError([["translate_failed:not_configured", 6]])]);
  await expectRow(page, "app_error", {
    title: "Chưa cấu hình xong AI nên app chưa dịch được",
    todo: "Điền cho đủ ở Cài đặt AI. Nếu dịch bằng Claude CLI thì xem khối Claude CLI ở trang Tình trạng. Xong thì app tự dịch tiếp.",
    why: "App thử 6 lần hôm nay đều không được, lần cuối lúc 10:20. Cấu hình xong thì dòng này vẫn còn tới nửa đêm.",
    links: [AI_SETTINGS, STATUS],
  });
  await expect(item(page, "app_error")).not.toContainText("app lỗi");

  for (const code of ["notice_failed", "toast_failed"]) {
    await show(page, [appError([[code, 4]])]);
    await expectRow(page, "app_error", {
      title: "Máy chạy app không hiện được thông báo",
      todo: "Xem thông báo của Windows có đang tắt trên máy đó không. Khi chưa sửa, việc nên làm ngay chỉ hiện ở trang này và ở số trên menu.",
      why: "Hỏng 4 lần hôm nay, lần cuối lúc 10:20. Dòng này tự mất lúc nửa đêm, kể cả khi chưa sửa.",
      links: [ERRORS],
    });
  }

  await show(page, [appError([["render_failed", 3, "web", TODO], ["translate_failed:not_configured", 6], ["notice_failed", 4]])]);
  await expect(todo(page, "app_error")).toHaveText(`${fix} AI cũng chưa cấu hình xong nên app chưa dịch được. Máy chạy app cũng không hiện được thông báo.`, T10);
  await expect(title(page, "app_error")).toContainText("Lỗi “Màn hình không hiện được” lặp lại");
  await expect(links(page, "app_error")).toHaveText(["Mở trang Lỗi", "Mở Tình trạng"]);
  await expect(links(page, "app_error").nth(1)).toHaveAttribute("href", "/status");
  await links(page, "app_error").nth(1).click();
  await expect(page).toHaveURL(/\/status$/, T10);

  await show(page, [appError([["translate_failed:not_configured", 6], ["notice_failed", 4]])]);
  await expect(todo(page, "app_error")).toHaveText("Điền cho đủ ở Cài đặt AI. Nếu dịch bằng Claude CLI thì xem khối Claude CLI ở trang Tình trạng. Xong thì app tự dịch tiếp. Máy chạy app cũng không hiện được thông báo.", T10);
  await expect(links(page, "app_error")).toHaveText(["Mở Cài đặt AI", "Mở Tình trạng"]);
});

test("AC-10 Chưa bắt đầu và lâu không dùng: đông người thì gộp tên; chỉ có chính mình thì không cần nhắn ai", async ({ page }) => {
  await show(page, [
    notStartedItem(AN, BINH, CHI, DUNG, HOA, "khanh-ho", "linh-ngo"),
    idleItem([[AN, 90], [BINH, 60], [CHI, null], [DUNG, 40], [HOA, 35], ["khanh-ho", 31], ["linh-ngo", 30]]),
  ]);
  await expect(title(page, "not_started")).toHaveText("7 người được cấp tool quá 7 ngày mà chưa dùng", T10);
  for (const text of ["Gồm", AN, BINH, CHI, DUNG, HOA, "và 2 người khác."]) await expect(why(page, "not_started")).toContainText(text);
  await expect(why(page, "not_started")).not.toContainText("linh-ngo");
  await expect(title(page, "idle")).toHaveText("7 người không dùng app từ 30 ngày trở lên");
  for (const text of ["Lần cuối dùng: an-pham 90 ngày trước; binh-do 60 ngày trước; chi-vu chưa thấy dùng từ lúc app bắt đầu đếm", "hoa-le 35 ngày trước; và 2 người khác"]) {
    await expect(why(page, "idle")).toContainText(text);
  }
  await expect(why(page, "idle")).not.toContainText("khanh-ho");

  await show(page, [idleItem([[ADMIN, 45]])]);
  await expect(todo(page, "idle")).toHaveText("Chỉ có bạn, không cần nhắn ai.", T10);
  await expect(links(page, "idle")).toHaveText(["Mở trang Mức sử dụng"]);
});

// ---------------------------------------------------------------------------
// AC-10: tải, lỗi, tự tải lại, màn hẹp
// ---------------------------------------------------------------------------

test("AC-10 Trang Cần xử lý: đang tải, tải lỗi rồi bấm Thử lại", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  let broken = true;
  await page.route("**/api/admin/attention", async (route) => {
    if (!broken) return route.fulfill(json(view([diskItem(4, "look")])));
    await held;
    await route.fulfill(json({ error: "internal" }, 500));
  });
  await page.goto("/admin/attention");
  await expect(page.getByTestId("attention-loading")).toHaveText("Đang tải số liệu…", T10);
  release();
  const error = page.getByTestId("attention-error");
  await expect(error).toContainText("Không tải được số liệu", T10);
  await expect(error).toContainText("Kiểm tra app còn chạy rồi thử lại.");
  await expect(summary(page)).toHaveCount(0);

  broken = false;
  await expect(page.getByTestId("attention-retry")).toHaveText("Thử lại");
  await page.getByTestId("attention-retry").click();
  await expect(summary(page)).toHaveText("1 việc cần xem, chưa việc nào phải làm ngay", T10);
  await expect(error).toHaveCount(0);
});

test("AC-10 Trang Cần xử lý: tự tải lại sau 5 phút; tải hỏng thì giữ số cũ và nói rõ, hết nguyên nhân thì dòng tự mất", async ({ page }) => {
  let answer = json(view([diskItem(3.5, "look")]));
  let loads = 0;
  await page.route("**/api/admin/attention", (route) => {
    loads++;
    return route.fulfill(answer);
  });
  await page.clock.install();
  await openAttention(page);
  await expect(title(page, "disk")).toHaveText("Ổ đĩa của máy chạy app chỉ còn 3,5 GB", T10);
  const first = loads;

  answer = json({ error: "internal" }, 500);
  await page.clock.fastForward("04:00");
  expect(loads, "chưa tới 5 phút thì chưa tải lại").toBe(first);
  await page.clock.fastForward("01:05");
  await expect(page.getByTestId("attention-refresh-error")).toHaveText("Chưa cập nhật được. Đang hiện số liệu của lần tải trước.", T10);
  await expect(title(page, "disk")).toHaveText("Ổ đĩa của máy chạy app chỉ còn 3,5 GB");
  await expect(summary(page)).toHaveText("1 việc cần xem, chưa việc nào phải làm ngay");

  answer = json(view([]));
  await page.clock.fastForward("05:05");
  await expect(summary(page)).toHaveText("Không có việc nào cần xử lý", T10);
  await expect(items(page)).toHaveCount(0);
  await expect(page.getByTestId("attention-refresh-error")).toHaveCount(0);
});

test("AC-10 Trang Cần xử lý màn hẹp 480px: đọc được mọi dòng và nút, không tràn ngang", async ({ page, context, harness, baseURL }) => {
  await givenEverything(harness, context, baseURL!);
  await page.setViewportSize({ width: 480, height: 800 });
  await openAttention(page);

  await expect(items(page)).toHaveCount(9, T10);
  await expect(messageButton(page, "jira")).toBeVisible();
  for (const link of await page.getByTestId("attention-link").all()) await expect(link).toBeVisible();
  await expect.poll(() => overflow(page)).toBeLessThanOrEqual(0);
});

// ---------------------------------------------------------------------------
// AC-11: số ở menu
// ---------------------------------------------------------------------------

/** Mở một trang khác trang Cần xử lý và chờ số ở menu được trả về, để "không có viên số" là điều kiểm được. */
async function openElsewhere(page: Page) {
  const answered = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/admin/attention/count", T10);
  await page.goto("/admin/members");
  await answered;
  await expect(nav(page)).toBeVisible(T10);
}
async function expectMenuCount(page: Page, count: number, tone: "info" | "warning", description: string) {
  await expect(navCount(page)).toHaveText(String(count), T10);
  await expect(navCount(page)).toHaveAttribute("data-tone", tone);
  await expect(nav(page)).toHaveAccessibleName("Cần xử lý");
  await expect(nav(page)).toHaveAccessibleDescription(description);
}

test("AC-11 Menu: số việc đổi kiểu khi có việc nên làm ngay, không có số khi là 0, bấm vào thì mở trang", async ({ page, context, harness, baseURL }) => {
  await createMembers(harness, CHI);
  await harness.setClock(at("17:00", 10));
  await harness.setAccess(CHI, [{ tool: TODO }]);
  await harness.seedUsage([{ username: CHI, tool: TODO, day: dayOf(45), opens: 1 }]);
  await nowIs(harness, context, baseURL!);

  // Chỉ có việc để biết.
  await openElsewhere(page);
  const ops = page.getByTestId("app-sidebar").locator('[data-nav-group="ops"]');
  await expect(ops.locator("a").first()).toHaveAttribute("data-testid", "nav-attention");
  await expect(nav(page)).toHaveAccessibleName("Cần xử lý");
  await expect(navCount(page)).toHaveCount(0);

  await harness.seedSpeed({ machine: [disk(4, "16:00")] });
  await openElsewhere(page);
  await expectMenuCount(page, 1, "info", "1 việc cần xem");

  await harness.seedSpeed({ machine: [disk(1, "16:30")] });
  await openElsewhere(page);
  await expectMenuCount(page, 1, "warning", "1 việc nên làm ngay");

  await harness.setBackupStatus({ reason: "busy", lastGoodAt: at("09:00"), folder: null });
  await openElsewhere(page);
  await expectMenuCount(page, 2, "warning", "2 việc cần xử lý, trong đó 1 việc nên làm ngay");

  await nav(page).click();
  await expect(page).toHaveURL(/\/admin\/attention$/, T10);
  await expect(heading(page)).toBeVisible(T10);
  await expect(nav(page)).toHaveAttribute("aria-current", "page");
  await expect(summary(page)).toHaveText("2 việc cần xử lý, trong đó 1 việc nên làm ngay");
});

test("AC-11 Menu: mở trang xong thì số ở menu theo đúng trang vừa hiện", async ({ page }) => {
  await page.route("**/api/admin/attention/count", (route) => route.fulfill(json({ count: 9, severe: 4 })));
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/admin/attention", async (route) => {
    await held;
    await route.fulfill(json(view([diskItem(4, "look"), queueItem({ failed: 1 })])));
  });
  await page.goto("/admin/members");
  await expectMenuCount(page, 9, "warning", "9 việc cần xử lý, trong đó 4 việc nên làm ngay");
  await nav(page).click();
  await expect(page).toHaveURL(/\/admin\/attention$/, T10);
  release();
  await expectMenuCount(page, 2, "info", "2 việc cần xem");
});

test("AC-11 Menu: hỏi lại mỗi 5 phút chứ không theo nhịp vài giây; hỏi lỗi thì giữ số gần nhất", async ({ page }) => {
  let answer = json({ count: 3, severe: 0 });
  let asked = 0;
  await page.route("**/api/admin/attention/count", (route) => {
    asked++;
    return route.fulfill(answer);
  });
  await page.clock.install();
  await page.goto("/admin/members");
  await expectMenuCount(page, 3, "info", "3 việc cần xem");
  const first = asked;

  answer = json({ count: 5, severe: 2 });
  for (let i = 0; i < 8; i++) await page.clock.fastForward("00:30");
  expect(asked, "trong 4 phút không hỏi lại").toBe(first);
  await page.clock.fastForward("01:05");
  await expectMenuCount(page, 5, "warning", "5 việc cần xử lý, trong đó 2 việc nên làm ngay");

  const before = asked;
  answer = json({ error: "internal" }, 500);
  await page.clock.fastForward("05:05");
  await expect.poll(() => asked).toBeGreaterThan(before);
  await expectMenuCount(page, 5, "warning", "5 việc cần xử lý, trong đó 2 việc nên làm ngay");

  // Quay lại tab thì hỏi ngay, không đợi đủ 5 phút.
  answer = json({ count: 1, severe: 0 });
  await page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));
  await expectMenuCount(page, 1, "info", "1 việc cần xem");
});

test("AC-11 Menu màn hẹp: nút menu chỉ báo khi có việc nên làm ngay", async ({ page, context, harness, baseURL }) => {
  await nowIs(harness, context, baseURL!);
  await page.setViewportSize({ width: 480, height: 800 });
  await harness.seedSpeed({ machine: [disk(4, "16:00")] });
  const openMembers = async () => {
    const answered = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/admin/attention/count", T10);
    await page.goto("/admin/members");
    await answered;
  };
  await openMembers();
  await page.getByTestId("nav-open").click();
  await expect(navCount(page)).toHaveText("1", T10);
  await expect(page.getByTestId("nav-open")).not.toHaveAccessibleDescription(/việc cần xem|nên làm ngay/);

  await harness.seedSpeed({ machine: [disk(1, "16:30")] });
  await openMembers();
  await expect(page.getByTestId("nav-open")).toHaveAccessibleDescription(/1 việc nên làm ngay/, T10);
});

test("AC-11 Menu: member không thấy mục Cần xử lý, app không hỏi số, mở thẳng thì chưa được cấp quyền", async ({ page, context, harness, baseURL }) => {
  await createMembers(harness, AN);
  await harness.setAccess(AN, [{ tool: TODO }]);
  await page.goto("/admin/members");
  await expect(nav(page)).toBeVisible(T10);

  await actAs(harness, context, baseURL!, AN);
  const asked: string[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/api/admin/attention")) asked.push(path);
  });
  await page.goto("/todo");
  await expect(page.getByTestId("nav-todo-board")).toBeVisible(T10);
  await expect(nav(page)).toHaveCount(0);
  await page.goto("/admin/attention");
  await expect(page.getByTestId("no-access-page")).toHaveAttribute("data-tool", "admin", T10);
  await expect(attentionPage(page)).toHaveCount(0);
  expect(asked).toEqual([]);
});

// ---------------------------------------------------------------------------
// AC-12: báo người bị ảnh hưởng
// ---------------------------------------------------------------------------

test("AC-12 Báo N người: hộp soạn tin mở với đúng người bị ảnh hưởng, trừ chính admin và tài khoản khoá", async ({ page, context, harness, baseURL }) => {
  await givenJiraOutage(harness, context, baseURL!);
  await openAttention(page);

  const button = messageButton(page, "jira");
  await expect(button).toHaveText("Báo 2 người", T10);
  await expect(button).toHaveAccessibleName("Báo 2 người bị Jira ảnh hưởng");
  await expect(why(page, "service:jira")).toContainText("4 người bị ảnh hưởng, tính cả bạn và 1 người đã khoá.");
  await button.click();
  await expectPrefilled(page, harness, [AN, BINH], [CHI], jiraMessage);
});
