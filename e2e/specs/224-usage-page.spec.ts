// @story: 224
import { test, expect, type Harness } from "../support/harness";
import type { BrowserContext, Locator, Page } from "@playwright/test";

/**
 * Trang Mức sử dụng, phần màn hình (AC-11 – AC-15) và hai lỗi nhỏ của trang Nhắn tin sửa cùng story. Given (tài khoản, quyền,
 * số đếm lượt dùng) dựng bằng harness; hành vi cần khoá chỉ đi qua giao diện. Request của trang chỉ được quan sát, giữ hay
 * làm hỏng, test không tự gọi.
 *
 * Ngày: "hôm nay" là 01/12/2026 giờ VN. `dayAgo(n)` là ngày VN cách đó n ngày; ngày được cấp tool theo đồng hồ lúc cấp.
 */
test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

const T10 = { timeout: 10_000 };
const ADMIN = "fake-user";
const PASSWORD = "mat-khau-thanh-vien-224";
const AN = "an224";
const BINH = "binh224";
const CHI = "chi224";
const DUNG = "dung224";
const EM = "em224";
const GIANG = "giang224";
const HAI = "hai224";
const KHOA = "khoa224";

const TRANSLATOR = "translator";
const WORKLOG = "worklog-assistant";
const TODO = "todo";
const SLACK = "slack-catchup";

const HELLO_NOT_STARTED = "Chào bạn, bạn đã được cấp tool trong Bridge Tools nhưng chưa dùng lần nào. Bạn có vướng gì lúc bắt đầu không? Nhắn lại cho mình qua chat nhé.";
const HELLO_IDLE = "Chào bạn, lâu rồi bạn chưa dùng Bridge Tools. Bạn còn cần app không, hay đang vướng chỗ nào? Nhắn lại cho mình qua chat nhé.";

// ---------------------------------------------------------------------------
// Given
// ---------------------------------------------------------------------------

const dayAgo = (n: number) => new Date(Date.UTC(2026, 11, 1) - n * 86_400_000).toISOString().slice(0, 10);
const clockAt = (harness: Harness, n: number) => harness.setClock(`${dayAgo(n)}T03:00:00Z`);
const used = (username: string, tool: string, ...daysAgo: number[]) => daysAgo.map((n) => ({ username, tool, day: dayAgo(n), opens: 1 }));

async function createMember(harness: Harness, username: string) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
}
/** Thay toàn bộ quyền của `username`, ghi nhận là làm cách đây `n` ngày (tool đã có giữ ngày cấp cũ). */
async function grant(harness: Harness, n: number, username: string, ...tools: string[]) {
  await clockAt(harness, n);
  await harness.setAccess(username, tools.map((tool) => (tool === TRANSLATOR ? { tool, projects: [] } : { tool })));
}
async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}
/** Đưa đồng hồ về hôm nay và đăng nhập lại admin (phiên mặc định tạo trước khi chỉnh đồng hồ). */
async function todayAsAdmin(harness: Harness, context: BrowserContext, baseURL: string) {
  await clockAt(harness, 0);
  await actAs(harness, context, baseURL, ADMIN);
}

/**
 * Đủ mọi tình huống, đếm từ 60 ngày trước, mốc mặc định 7 và 30:
 * đang dùng an (bỏ Translator 45 ngày, chưa đụng Todo), khoa, hai (dùng Todo hôm qua rồi bị thu hồi);
 * lâu không dùng binh (40 ngày), giang (không có số nào, cấp từ trước khi đếm); chưa bắt đầu chi;
 * chưa xếp dung (mới cấp), em (không có tool), fake-user (admin chưa dùng).
 */
async function givenTeam(harness: Harness) {
  for (const name of [AN, BINH, CHI, DUNG, EM, GIANG, HAI, KHOA]) await createMember(harness, name);
  await grant(harness, 100, AN, TRANSLATOR, WORKLOG);
  await grant(harness, 100, BINH, TODO);
  await grant(harness, 100, GIANG, TODO);
  await grant(harness, 100, HAI, TODO);
  await grant(harness, 100, KHOA, TODO);
  await grant(harness, 20, AN, TRANSLATOR, WORKLOG, TODO);
  await grant(harness, 20, CHI, WORKLOG);
  await grant(harness, 20, HAI, TODO, WORKLOG);
  await grant(harness, 3, DUNG, TODO);
  await grant(harness, 0, HAI, WORKLOG);
  await harness.seedUsage([
    ...used(AN, WORKLOG, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11),
    ...used(AN, TRANSLATOR, 45),
    ...used(BINH, TODO, 40),
    ...used(HAI, TODO, 1),
    ...used(KHOA, TODO, 2, 3, 4, 5, 6, 7, 8, 9, 10, 60),
  ]);
}

// ---------------------------------------------------------------------------
// Màn hình
// ---------------------------------------------------------------------------

const usagePage = (page: Page) => page.getByTestId("usage-page");
const summary = (page: Page) => page.getByTestId("usage-summary");
const group = (page: Page, id: "not_started" | "idle" | "undecided" | "active") => page.locator(`[data-testid="usage-group"][data-group="${id}"]`);
const person = (scope: Locator, username: string) =>
  scope.getByTestId("usage-person").filter({ has: scope.page().getByTestId("usage-person-name").getByText(username, { exact: true }) });
const cell = (row: Locator, tool: string) => row.locator(`[data-testid="usage-cell"][data-tool="${tool}"]`);
const reason = (page: Page, id: "unknown" | "new" | "no_tool" | "admin") => page.locator(`[data-testid="usage-undecided-reason"][data-reason="${id}"]`);
const toolRow = (page: Page, tool: string) => page.getByTestId("usage-tools").locator(`[data-testid="usage-tool"][data-tool="${tool}"]`);
const messageButton = (scope: Locator) => scope.getByRole("button", { name: "Soạn tin hỏi thăm", exact: true });

async function openUsage(page: Page) {
  await page.goto("/admin/usage");
  await expect(page.getByRole("heading", { level: 1, name: "Mức sử dụng" })).toBeVisible(T10);
  await expect(summary(page)).toBeVisible(T10);
}
async function expectNames(scope: Locator, names: string[]) {
  await expect(scope.getByTestId("usage-person-name")).toHaveText(names, T10);
}
async function expectToolCounts(page: Page, tool: string, granted: number, active: number, regular: number) {
  const row = toolRow(page, tool);
  await expect(row.getByTestId("usage-tool-granted")).toHaveText(String(granted));
  await expect(row.getByTestId("usage-tool-active")).toHaveText(String(active));
  await expect(row.getByTestId("usage-tool-regular")).toHaveText(String(regular));
}
/** Đường dẫn các `PUT` đổi mốc trang gửi đi (kể cả lần bị làm hỏng). */
function trackSaves(page: Page): string[] {
  const puts: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "PUT" && new URL(r.url()).pathname === "/api/admin/usage/thresholds") puts.push(r.postData() ?? "");
  });
  return puts;
}

const toSelect = (page: Page) => page.getByRole("combobox", { name: "Gửi tới", exact: true });
const bodyBox = (page: Page) => page.getByRole("textbox", { name: "Nội dung", exact: true });
const sendButton = (page: Page) => page.getByRole("button", { name: "Gửi tin", exact: true });
const levelRadio = (page: Page, level: "Thông tin" | "Quan trọng") => page.getByRole("radio", { name: new RegExp(`^${level}`) });
const personBox = (page: Page, username: string) => page.getByTestId("message-people").getByRole("checkbox", { name: new RegExp(username) });

// ---------------------------------------------------------------------------
// AC-11
// ---------------------------------------------------------------------------

test("AC-11 Trang Mức sử dụng: câu đầu trang, bảng theo tool và các danh sách", async ({ page, context, harness, baseURL }) => {
  await givenTeam(harness);
  await todayAsAdmin(harness, context, baseURL!);
  await openUsage(page);

  await expect(summary(page)).toContainText("3 trong 9 người có dùng trong 30 ngày qua");
  await expect(usagePage(page)).toContainText("Mỗi lần mở màn hình hoặc thao tác trong một tool là một lượt. Tab để quên và khu Quản trị không tính.");
  await expect(page.getByTestId("usage-thresholds")).toContainText("Chưa bắt đầu: quá 7 ngày. Lâu không dùng: từ 30 ngày.");
  await expect(page.getByTestId("usage-not-enough")).toHaveCount(0);

  const tools = page.getByTestId("usage-tools");
  await expect(page.getByRole("heading", { name: "Số người theo tool" })).toBeVisible();
  await expect(usagePage(page)).toContainText("Đang dùng là có dùng trong 30 ngày qua. Dùng đều là đang dùng và có dùng từ 10 ngày trở lên trong 30 ngày qua.");
  for (const name of ["Tool", "Được cấp", "Đang dùng", "Dùng đều"]) await expect(tools.getByRole("columnheader", { name, exact: true })).toBeVisible();
  await expect.poll(() => tools.getByTestId("usage-tool").evaluateAll((els) => els.map((e) => e.getAttribute("data-tool")))).toEqual([TRANSLATOR, WORKLOG, TODO, SLACK]);
  await expect(toolRow(page, TRANSLATOR)).toContainText("Issue Translator");
  await expect(toolRow(page, SLACK)).toContainText("Chỉ admin");
  await expectToolCounts(page, TRANSLATOR, 2, 0, 0);
  await expectToolCounts(page, WORKLOG, 4, 1, 1);
  await expectToolCounts(page, TODO, 6, 1, 0);
  await expectToolCounts(page, SLACK, 1, 0, 0);

  // Thứ tự trên trang: Chưa bắt đầu, Lâu không dùng, Chưa xếp, Đang dùng.
  await expect
    .poll(() => page.getByTestId("usage-group").evaluateAll((els) => els.map((e) => e.getAttribute("data-group"))))
    .toEqual(["not_started", "idle", "undecided", "active"]);
  for (const name of ["Chưa bắt đầu, 1 người", "Lâu không dùng, 2 người", "Chưa xếp, 3 người", "Đang dùng, 3 người"]) {
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  }

  const notStarted = group(page, "not_started");
  await expect(notStarted).toContainText("Được cấp tool quá 7 ngày mà chưa dùng tool nào.");
  await expectNames(notStarted, [CHI]);
  await expect(notStarted.getByRole("columnheader", { name: "Người dùng", exact: true })).toBeVisible();
  const chiCell = cell(person(notStarted, CHI), WORKLOG);
  await expect(chiCell).toHaveAttribute("data-state", "not_started");
  await expect(chiCell).toContainText("Chưa bắt đầu");
  await expect(chiCell).toContainText("Được cấp 20 ngày trước");
  await expect(cell(person(notStarted, CHI), TODO)).toHaveAttribute("data-state", "none");
  await expect(cell(person(notStarted, CHI), TODO)).toContainText("Chưa cấp");

  const idle = group(page, "idle");
  await expect(idle).toContainText("Không dùng tool nào từ 30 ngày trở lên. Có thể họ đang nghỉ hoặc đã chuyển nhóm, nên hãy hỏi trước.");
  await expect(idle).toContainText("Ai không cần nữa thì khoá ở trang Thành viên, dữ liệu của họ vẫn giữ nguyên.");
  await expect(idle.getByTestId("usage-members-link")).toHaveAttribute("href", "/admin/members");
  await expectNames(idle, [BINH, GIANG]);
  await expect(cell(person(idle, BINH), TODO)).toHaveAttribute("data-state", "idle");
  await expect(cell(person(idle, BINH), TODO)).toContainText("40 ngày trước");
  await expect(cell(person(idle, GIANG), TODO)).toHaveAttribute("data-state", "idle");
  await expect(cell(person(idle, GIANG), TODO)).toContainText("Không dùng từ 02/10");
  // Không danh sách nào ở trên có admin thì không có cột của tool chỉ admin.
  await expect(notStarted.getByTestId("usage-people")).not.toContainText("Slack Catchup");
  await expect(idle.getByTestId("usage-people")).not.toContainText("Slack Catchup");

  const undecided = group(page, "undecided");
  await expect(undecided).toContainText("Chưa kết luận được gì về những người này, nên chưa cần hỏi thăm.");
  await expect(page.getByTestId("usage-undecided-reason")).toHaveCount(3);
  await expect(reason(page, "new")).toContainText("Mới được cấp");
  await expect(reason(page, "new")).toContainText(`${DUNG} (3 ngày trước)`);
  await expect(reason(page, "new")).toContainText("Được cấp chưa quá 7 ngày và chưa dùng.");
  await expect(reason(page, "no_tool")).toContainText("Chưa được cấp tool");
  await expect(reason(page, "no_tool")).toContainText(EM);
  await expect(reason(page, "no_tool")).toContainText("Cấp tool ở trang Thành viên.");
  await expect(reason(page, "admin")).toContainText("Admin chưa dùng");
  await expect(reason(page, "admin")).toContainText(ADMIN);
  await expect(reason(page, "admin")).toContainText("Admin có sẵn mọi tool nên không tính là chưa bắt đầu.");
});

test("AC-11 Trang Mức sử dụng: người bỏ một tool hay bị thu hồi tool vẫn ở Đang dùng", async ({ page, context, harness, baseURL }) => {
  await givenTeam(harness);
  await todayAsAdmin(harness, context, baseURL!);
  await openUsage(page);

  const active = group(page, "active");
  await expectNames(active, [AN, HAI, KHOA]);
  await expect(active).toContainText("Mỗi vạch là một ngày trong 30 ngày qua, hôm nay ở bên phải.");

  const an = person(active, AN);
  await expect(cell(an, WORKLOG)).toHaveAttribute("data-state", "active");
  await expect(cell(an, WORKLOG)).toContainText("Hôm nay, dùng 12 ngày");
  await expect(cell(an, WORKLOG).locator("svg")).toHaveCount(1);
  await expect(cell(an, TRANSLATOR)).toHaveAttribute("data-state", "idle");
  await expect(cell(an, TRANSLATOR)).toContainText("45 ngày trước");
  await expect(cell(an, TRANSLATOR)).not.toContainText("dùng 0 ngày");
  await expect(cell(an, TRANSLATOR).locator("svg")).toHaveCount(0);
  await expect(cell(an, TODO)).toHaveAttribute("data-state", "not_started");
  await expect(cell(an, TODO)).toContainText("Được cấp 20 ngày trước");
  await expect(an.getByTestId("usage-person-note")).toHaveCount(0);

  await expect(cell(person(active, KHOA), TODO)).toContainText("2 ngày trước, dùng 9 ngày");

  // Todo đã thu hồi: không còn ô Todo, và dòng dưới tên nói vì sao họ vẫn là đang dùng.
  const hai = person(active, HAI);
  await expect(hai.getByTestId("usage-person-note")).toHaveText("Dùng tool đã thu hồi, hôm qua");
  await expect(cell(hai, TODO)).toHaveAttribute("data-state", "none");
  await expect(cell(hai, WORKLOG)).toHaveAttribute("data-state", "not_started");
  await expect(group(page, "not_started").getByTestId("usage-person-name").getByText(HAI)).toHaveCount(0);
});

test("AC-11 Trang Mức sử dụng: danh sách trống thì nói rõ là không có ai", async ({ page, context, harness, baseURL }) => {
  await createMember(harness, AN);
  await grant(harness, 100, AN, TODO);
  await harness.seedUsage([...used(AN, TODO, 0, 60), ...used(ADMIN, TRANSLATOR, 0)]);
  await todayAsAdmin(harness, context, baseURL!);
  await openUsage(page);

  await expect(summary(page)).toContainText("2 trong 2 người có dùng trong 30 ngày qua");
  for (const [id, title, empty] of [
    ["not_started", "Chưa bắt đầu", "Không có ai được cấp tool quá 7 ngày mà chưa dùng."],
    ["idle", "Lâu không dùng", "Không có ai ngừng dùng từ 30 ngày trở lên."],
  ] as const) {
    const list = group(page, id);
    await expect(list.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await expect(list.getByTestId("usage-empty")).toHaveText(empty);
    await expect(list.getByTestId("usage-person")).toHaveCount(0);
    await expect(messageButton(list)).toHaveCount(0);
  }
  // Không ai chưa xếp thì ẩn cả mục.
  await expect(group(page, "active")).toBeVisible();
  await expect(group(page, "undecided")).toHaveCount(0);
  const active = group(page, "active");
  await expectNames(active, [AN, ADMIN]);
  await expect(person(active, ADMIN).getByTestId("usage-person-note")).toHaveText("Admin, là bạn");
  await expect(active.getByTestId("usage-people")).toContainText("Slack Catchup");
  await expect(active.getByTestId("usage-people")).toContainText("(chỉ admin)");
  await expect(cell(person(active, ADMIN), SLACK)).toHaveAttribute("data-state", "unused");
  await expect(cell(person(active, ADMIN), SLACK)).toContainText("Chưa dùng");
});

test("AC-11 Trang Mức sử dụng: đang tải, tải lỗi rồi Thử lại", async ({ page, context, harness, baseURL }) => {
  await createMember(harness, AN);
  await grant(harness, 100, AN, TODO);
  await harness.seedUsage(used(AN, TODO, 0, 60));
  await todayAsAdmin(harness, context, baseURL!);

  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  let broken = true;
  await page.route("**/api/admin/usage", async (route) => {
    if (!broken) return route.continue();
    await held;
    await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "internal" }) });
  });
  await page.goto("/admin/usage");
  await expect(page.getByTestId("usage-loading")).toHaveText("Đang tải số liệu…", T10);
  release();

  const error = page.getByTestId("usage-error");
  await expect(error).toContainText("Không tải được số liệu", T10);
  await expect(error).toContainText("Kiểm tra app còn chạy rồi thử lại.");
  await expect(summary(page)).toHaveCount(0);
  await expect(page.getByTestId("usage-group")).toHaveCount(0);

  broken = false;
  await error.getByRole("button", { name: "Thử lại" }).click();
  await expect(summary(page)).toContainText("1 trong 2 người", T10);
  await expect(error).toHaveCount(0);
});

test("AC-11 Trang Mức sử dụng: màn hẹp 480px không tràn ngang", async ({ page, context, harness, baseURL }) => {
  await givenTeam(harness);
  await todayAsAdmin(harness, context, baseURL!);
  await page.setViewportSize({ width: 480, height: 800 });
  await openUsage(page);

  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const binh = person(group(page, "idle"), BINH);
  await expect(cell(binh, TODO)).toBeVisible();
  // Màn hẹp: mỗi người một khối, ô chưa cấp được ẩn.
  await expect(cell(binh, WORKLOG)).toBeHidden();
  await expect(messageButton(group(page, "idle"))).toBeVisible();
  await expect(toolRow(page, TODO)).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);

  await page.getByRole("button", { name: "Đổi hai mốc" }).click();
  await expect(page.getByTestId("usage-thresholds-form")).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
});

// ---------------------------------------------------------------------------
// AC-12
// ---------------------------------------------------------------------------

test("AC-12 Chưa đủ số liệu: nói đếm từ ngày nào và khi nào mới biết được ai lâu không dùng", async ({ page, context, harness, baseURL }) => {
  for (const name of [AN, BINH, CHI]) await createMember(harness, name);
  await grant(harness, 100, AN, WORKLOG, TODO);
  await grant(harness, 100, BINH, TODO);
  await grant(harness, 8, CHI, TODO);
  await harness.seedUsage(used(AN, TODO, 0, 10));
  await todayAsAdmin(harness, context, baseURL!);
  await openUsage(page);

  await expect(summary(page)).toContainText("1 trong 4 người có dùng từ 21/11 tới nay");
  const notEnough = page.getByTestId("usage-not-enough");
  await expect(notEnough).toContainText("Chưa đủ số liệu");
  await expect(notEnough).toContainText(
    "App đếm lượt dùng từ 21/11/2026, tới nay được 10 ngày. Từ 21/12/2026 mới biết được ai lâu không dùng. Trong lúc chờ, người chưa có lượt dùng nào nằm ở mục Chưa xếp.",
  );
  const idle = group(page, "idle");
  await expect(idle.getByTestId("usage-empty")).toHaveText("Chưa biết được. Xem lại từ 21/12/2026.");
  await expect(messageButton(idle)).toHaveCount(0);
  await expectNames(group(page, "not_started"), [CHI]);
  await expect(reason(page, "unknown")).toContainText("Chưa đủ số liệu");
  await expect(reason(page, "unknown")).toContainText(BINH);
  await expect(reason(page, "unknown")).toContainText("Được cấp tool từ trước khi app bắt đầu đếm và chưa có lượt dùng nào từ đó tới nay.");
  const unknownCell = cell(person(group(page, "active"), AN), WORKLOG);
  await expect(unknownCell).toHaveAttribute("data-state", "unknown");
  await expect(unknownCell).toContainText("Chưa đủ số liệu");
  await expect(unknownCell).toContainText("Không dùng từ 21/11");
});

test("AC-12 Chưa đủ số liệu: chưa có số đếm nào của ai thì không kết luận về ai", async ({ page, context, harness, baseURL }) => {
  await createMember(harness, AN);
  await grant(harness, 100, AN, TODO);
  await todayAsAdmin(harness, context, baseURL!);
  await openUsage(page);

  await expect(summary(page)).toContainText("Chưa ai trong 2 người có lượt dùng");
  await expect(page.getByTestId("usage-not-enough")).toContainText(
    "App chưa đếm được lượt dùng nào. Số liệu bắt đầu từ lần tới có người mở một tool. Sau đó 30 ngày mới biết được ai lâu không dùng.",
  );
  for (const id of ["not_started", "idle"] as const) {
    await expect(group(page, id).getByTestId("usage-empty")).toHaveText("Chưa biết được, vì app chưa đếm được lượt dùng nào.");
    await expect(messageButton(group(page, id))).toHaveCount(0);
  }
  await expect(group(page, "active").getByTestId("usage-empty")).toHaveText("Chưa ai có lượt dùng.");
  await expect(reason(page, "unknown")).toContainText(AN);
  await expect(reason(page, "unknown")).toContainText("App chưa đếm được lượt dùng nào.");
});

// ---------------------------------------------------------------------------
// AC-13
// ---------------------------------------------------------------------------

/** Chưa bắt đầu: chi, khoa. Lâu không dùng: binh và chính admin. Đang dùng: an. */
async function givenToAsk(harness: Harness) {
  for (const name of [AN, BINH, CHI, KHOA]) await createMember(harness, name);
  await grant(harness, 100, AN, TODO);
  await grant(harness, 100, BINH, TODO);
  await grant(harness, 20, CHI, WORKLOG);
  await grant(harness, 15, KHOA, TODO);
  await harness.seedUsage([...used(AN, TODO, 0, 60), ...used(BINH, TODO, 40), ...used(ADMIN, TRANSLATOR, 40)]);
}
/** Hộp soạn tin của trang Nhắn tin đã điền sẵn đúng người, mức Thông tin và nội dung gợi ý. */
async function expectPrefilled(page: Page, chosen: string[], notChosen: string[], body: string) {
  await expect(page).toHaveURL(/\/admin\/messages$/, T10);
  await expect(page.getByRole("heading", { level: 1, name: "Nhắn tin" })).toBeVisible(T10);
  await expect(toSelect(page).locator("option:checked")).toHaveText("Chọn từng người…", T10);
  for (const name of chosen) await expect(personBox(page, name)).toBeChecked();
  for (const name of notChosen) await expect(personBox(page, name)).not.toBeChecked();
  await expect(page.getByTestId("message-people-count")).toContainText(`Đã chọn ${chosen.length} người`);
  await expect(page.getByTestId("message-dropped")).toHaveCount(0);
  await expect(levelRadio(page, "Thông tin")).toBeChecked();
  await expect(bodyBox(page)).toHaveValue(body);
}

test("AC-13 Soạn tin hỏi thăm: từ Chưa bắt đầu, sửa được nội dung, gửi đi và member nhận được", async ({ page, context, harness, baseURL }) => {
  await givenToAsk(harness);
  await todayAsAdmin(harness, context, baseURL!);
  await openUsage(page);
  await expectNames(group(page, "not_started"), [CHI, KHOA]);
  await messageButton(group(page, "not_started")).click();
  await expectPrefilled(page, [CHI, KHOA], [AN, BINH], HELLO_NOT_STARTED);

  const edited = `${HELLO_NOT_STARTED}\n本日中に返信してください。`;
  await bodyBox(page).fill(edited);
  await sendButton(page).click();
  await expect(page.getByTestId("message-sent")).toContainText("Đã gửi cho 2 người", T10);
  const [row] = await harness.sentMessages();
  expect(row).toMatchObject({ level: "info", body: edited, recipients: 2 });
  expect(await harness.messageReaders(row!.id)).toEqual({ read: [], unread: [CHI, KHOA] });

  await actAs(harness, context, baseURL!, CHI);
  await page.goto("/messages");
  await expect(page.getByTestId("message-text")).toContainText("本日中に返信してください。", T10);
});

test("AC-13 Soạn tin hỏi thăm: từ Lâu không dùng, loại chính admin đang xem", async ({ page, context, harness, baseURL }) => {
  await givenToAsk(harness);
  await todayAsAdmin(harness, context, baseURL!);
  await openUsage(page);
  const idle = group(page, "idle");
  await expectNames(idle, [BINH, ADMIN]);
  await expect(person(idle, ADMIN).getByTestId("usage-person-note")).toHaveText("Admin, là bạn");
  await messageButton(idle).click();
  await expectPrefilled(page, [BINH], [AN, CHI, KHOA], HELLO_IDLE);

  await sendButton(page).click();
  await expect(page.getByTestId("message-sent")).toContainText("Đã gửi cho 1 người", T10);
  await expect(page.getByTestId("message-sent")).not.toContainText("Bỏ qua");
  const [row] = await harness.sentMessages();
  expect(await harness.messageReaders(row!.id)).toEqual({ read: [], unread: [BINH] });

  await actAs(harness, context, baseURL!, BINH);
  await page.goto("/messages");
  await expect(page.getByTestId("message-text")).toContainText(HELLO_IDLE, T10);
});

test("AC-13 Soạn tin hỏi thăm: danh sách chỉ có chính admin thì không có nút", async ({ page, context, harness, baseURL }) => {
  await harness.seedUsage(used(ADMIN, TRANSLATOR, 40));
  await todayAsAdmin(harness, context, baseURL!);
  await openUsage(page);

  await expectNames(group(page, "idle"), [ADMIN]);
  await expect(messageButton(group(page, "idle"))).toHaveCount(0);
  await expect(group(page, "not_started").getByTestId("usage-empty")).toBeVisible();
  await expect(page.getByTestId("usage-message")).toHaveCount(0);
  await expect(group(page, "active").getByTestId("usage-empty")).toHaveText("Không có ai dùng trong 30 ngày qua.");
});

// ---------------------------------------------------------------------------
// AC-14
// ---------------------------------------------------------------------------

/** Với mốc 7 và 30: an, binh đang dùng (binh 20 ngày trước), chi chưa bắt đầu (cấp 10 ngày trước). */
async function givenThresholds(harness: Harness) {
  for (const name of [AN, BINH, CHI]) await createMember(harness, name);
  await grant(harness, 100, AN, TODO);
  await grant(harness, 100, BINH, TODO);
  await grant(harness, 10, CHI, TODO);
  await harness.seedUsage([...used(AN, TODO, 0, 60), ...used(BINH, TODO, 20)]);
}
const DEFAULT_LINE = "Chưa bắt đầu: quá 7 ngày. Lâu không dùng: từ 30 ngày.";
const thresholds = (page: Page) => page.getByTestId("usage-thresholds");
const editButton = (page: Page) => page.getByRole("button", { name: "Đổi hai mốc" });
const startInput = (page: Page) => page.getByTestId("usage-start-days");
const idleInput = (page: Page) => page.getByTestId("usage-idle-days");
const saveButton = (page: Page) => page.getByTestId("usage-thresholds-save");

test("AC-14 Chỉnh mốc trên trang: lưu rồi danh sách và câu chữ đổi theo, tải lại vẫn còn", async ({ page, context, harness, baseURL }) => {
  await givenThresholds(harness);
  await todayAsAdmin(harness, context, baseURL!);
  await openUsage(page);
  await expect(summary(page)).toContainText("2 trong 4 người có dùng trong 30 ngày qua");
  await expectNames(group(page, "not_started"), [CHI]);
  await expectNames(group(page, "active"), [AN, BINH]);

  await expect(editButton(page)).toHaveText("Đổi mốc");
  await expect(editButton(page)).toHaveAttribute("aria-expanded", "false");
  await editButton(page).click();
  const form = page.getByTestId("usage-thresholds-form");
  await expect(form).toBeVisible();
  await expect(startInput(page)).toBeFocused();
  await expect(startInput(page)).toHaveValue("7");
  await expect(idleInput(page)).toHaveValue("30");
  for (const input of [startInput(page), idleInput(page)]) {
    await expect(input).toHaveAttribute("type", "text");
    await expect(input).toHaveAttribute("inputmode", "numeric");
  }
  for (const text of ["Từ 1 đến 90 ngày.", "Từ 7 đến 180 ngày.", "Mọi admin dùng chung hai mốc này. Đổi xong, các danh sách bên dưới được xếp lại."]) await expect(form).toContainText(text);

  await startInput(page).fill("14");
  await idleInput(page).fill("14");
  await expect(saveButton(page)).toHaveText("Lưu mốc");
  await saveButton(page).click();

  const saved = page.getByTestId("usage-thresholds-saved");
  await expect(saved).toHaveText("Đã lưu mốc. Các danh sách đã xếp lại.", T10);
  await expect(saved).toHaveAttribute("role", "status");
  await expect(form).toHaveCount(0);
  await expect(editButton(page)).toBeFocused();

  const expectNewThresholds = async () => {
    await expect(thresholds(page)).toContainText("Chưa bắt đầu: quá 14 ngày. Lâu không dùng: từ 14 ngày.", T10);
    await expect(summary(page)).toContainText("1 trong 4 người có dùng trong 14 ngày qua");
    await expect(usagePage(page)).toContainText("Đang dùng là có dùng trong 14 ngày qua.");
    await expectNames(group(page, "idle"), [BINH]);
    await expect(group(page, "idle")).toContainText("Không dùng tool nào từ 14 ngày trở lên.");
    await expectNames(group(page, "active"), [AN]);
    await expect(group(page, "not_started").getByTestId("usage-empty")).toHaveText("Không có ai được cấp tool quá 14 ngày mà chưa dùng.");
    await expect(reason(page, "new")).toContainText(CHI);
    await expect(reason(page, "new")).toContainText("Được cấp chưa quá 14 ngày và chưa dùng.");
  };
  await expectNewThresholds();
  await page.reload();
  await expectNewThresholds();
  await expect(saved).toHaveCount(0);
});

test("AC-14 Chỉnh mốc trên trang: số ngoài khoảng thì không lưu và nói rõ khoảng cho phép", async ({ page, context, harness, baseURL }) => {
  await givenThresholds(harness);
  await todayAsAdmin(harness, context, baseURL!);
  const puts = trackSaves(page);
  await openUsage(page);
  await editButton(page).click();
  const startError = page.getByTestId("usage-start-error");
  const idleError = page.getByTestId("usage-idle-error");
  const START_RANGE = "Nhập số nguyên từ 1 đến 90.";
  const IDLE_RANGE = "Nhập số nguyên từ 7 đến 180.";

  await startInput(page).fill("91");
  await idleInput(page).fill("6");
  await saveButton(page).click();
  await expect(startError).toHaveText(START_RANGE);
  await expect(idleError).toHaveText(IDLE_RANGE);
  await expect(startError).toHaveAttribute("role", "alert");
  await expect(startInput(page)).toBeFocused();
  await expect(startInput(page)).toHaveAttribute("aria-invalid", "true");
  await expect(startInput(page)).toHaveAccessibleDescription(new RegExp(START_RANGE));
  await expect(idleInput(page)).toHaveAttribute("aria-invalid", "true");

  // Chỉ ô sai báo lỗi; chữ người dùng gõ còn nguyên để sửa.
  await startInput(page).fill("1,5");
  await idleInput(page).fill("30");
  await saveButton(page).click();
  await expect(startError).toHaveText(START_RANGE);
  await expect(idleError).toHaveCount(0);
  await expect(startInput(page)).toHaveValue("1,5");

  await startInput(page).fill("7");
  await idleInput(page).fill("abc");
  await saveButton(page).click();
  await expect(idleError).toHaveText(IDLE_RANGE);
  await expect(startError).toHaveCount(0);
  await expect(idleInput(page)).toBeFocused();
  await expect(idleInput(page)).toHaveValue("abc");

  await idleInput(page).fill("181");
  await startInput(page).fill("0");
  await saveButton(page).click();
  await expect(startError).toHaveText(START_RANGE);
  await expect(idleError).toHaveText(IDLE_RANGE);
  expect(puts, "số sai thì không gọi API").toEqual([]);

  await page.getByTestId("usage-thresholds-cancel").click();
  await expect(page.getByTestId("usage-thresholds-form")).toHaveCount(0);
  await expect(editButton(page)).toBeFocused();
  await expect(thresholds(page)).toContainText(DEFAULT_LINE);
  await editButton(page).click();
  await expect(startInput(page)).toHaveValue("7");
  await expect(idleInput(page)).toHaveValue("30");
});

test("AC-14 Chỉnh mốc trên trang: lỗi mạng thì giữ số đã nhập", async ({ page, context, harness, baseURL }) => {
  await givenThresholds(harness);
  await todayAsAdmin(harness, context, baseURL!);
  await openUsage(page);
  await editButton(page).click();
  await startInput(page).fill("14");
  await idleInput(page).fill("60");

  let fail!: () => void;
  const held = new Promise<void>((resolve) => (fail = resolve));
  await page.route("**/api/admin/usage/thresholds", async (route) => {
    await held;
    await route.abort("failed");
  });
  await saveButton(page).click();
  await expect(saveButton(page)).toHaveText("Đang lưu…");
  await expect(startInput(page)).toBeDisabled();
  await expect(idleInput(page)).toBeDisabled();
  fail();

  const error = page.getByTestId("usage-thresholds-error");
  await expect(error).toHaveText("Chưa lưu được mốc. Kiểm tra mạng rồi bấm lại.", T10);
  await expect(error).toHaveAttribute("role", "alert");
  await expect(startInput(page)).toHaveValue("14");
  await expect(idleInput(page)).toHaveValue("60");
  await expect(page.getByTestId("usage-thresholds-saved")).toHaveCount(0);

  await page.unroute("**/api/admin/usage/thresholds");
  await saveButton(page).click();
  await expect(page.getByTestId("usage-thresholds-saved")).toBeVisible(T10);
  await expect(thresholds(page)).toContainText("Chưa bắt đầu: quá 14 ngày. Lâu không dùng: từ 60 ngày.");
});

// ---------------------------------------------------------------------------
// AC-15
// ---------------------------------------------------------------------------

test("AC-15 Nhóm menu Vận hành: ngay trên Quản trị, gồm Mức sử dụng rồi Nhắn tin", async ({ page }) => {
  await page.goto("/admin/members");
  const sidebar = page.getByTestId("app-sidebar");
  await expect
    .poll(() => sidebar.locator("li[data-tool], li[data-nav-group]").evaluateAll((els) => els.map((e) => e.getAttribute("data-tool") ?? e.getAttribute("data-nav-group"))), T10)
    .toEqual([TRANSLATOR, WORKLOG, TODO, SLACK, "setup", "ops", "admin"]);
  const head = page.getByTestId("nav-group-ops");
  await expect(head).toContainText("Vận hành");
  await expect(head).toHaveAttribute("aria-expanded", "true");
  const ops = sidebar.locator('[data-nav-group="ops"]');
  await expect.poll(() => ops.locator("a").evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")))).toEqual(["nav-attention", "nav-usage", "nav-errors", "nav-speed", "nav-data", "nav-messages"]);
  await expect(sidebar.locator('[data-nav-group="admin"]').getByTestId("nav-messages")).toHaveCount(0);

  const usage = sidebar.getByTestId("nav-usage");
  await expect(usage).toHaveText(/Mức sử dụng/);
  await usage.click();
  await expect(page).toHaveURL(/\/admin\/usage$/, T10);
  await expect(page.getByRole("heading", { level: 1, name: "Mức sử dụng" })).toBeVisible(T10);
  await expect(usage).toHaveAttribute("aria-current", "page");

  await sidebar.getByTestId("nav-messages").click();
  await expect(page).toHaveURL(/\/admin\/messages$/);
  await expect(page.getByRole("heading", { level: 1, name: "Nhắn tin" })).toBeVisible(T10);
});

test("AC-15 Nhóm menu Vận hành: member không thấy, mở thẳng đường dẫn thì thấy trang chưa được cấp quyền", async ({ page, context, harness, baseURL }) => {
  await createMember(harness, AN);
  await harness.setAccess(AN, [{ tool: TODO }]);
  // Đối chứng: admin có nhóm này.
  await page.goto("/admin/members");
  await expect(page.getByTestId("nav-group-ops")).toBeVisible(T10);

  await actAs(harness, context, baseURL!, AN);
  await page.goto("/todo");
  await expect(page.getByTestId("nav-todo-board")).toBeVisible(T10);
  for (const id of ["nav-group-ops", "nav-usage", "nav-messages"]) await expect(page.getByTestId(id)).toHaveCount(0);

  await page.goto("/admin/usage");
  await expect(page.getByTestId("no-access-page")).toHaveAttribute("data-tool", "admin", T10);
  await expect(page).toHaveURL(/\/admin\/usage$/);
  await expect(usagePage(page)).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// Hai lỗi nhỏ của trang Nhắn tin (mục UI "Bốn nit trang Nhắn tin")
// ---------------------------------------------------------------------------

async function composeFor(page: Page, username: string, body: string) {
  await page.goto("/admin/messages");
  await expect(toSelect(page)).toBeVisible(T10);
  await toSelect(page).selectOption({ label: "Chọn từng người…" });
  await personBox(page, username).check();
  await levelRadio(page, "Thông tin").check();
  await bodyBox(page).fill(body);
}

test("Nhắn tin: chọn từng người mà không còn ai nhận được thì nói đúng lý do", async ({ page, harness }) => {
  await createMember(harness, AN);
  await createMember(harness, BINH);
  await composeFor(page, AN, "Nhớ log work trước 17:00 hôm nay.");
  // Khoá sau khi form đã chọn xong: server trả 409.
  await harness.lockAccount(AN);
  await sendButton(page).click();

  await expect(personBox(page, AN)).toHaveCount(0, T10);
  const toError = page.getByTestId("message-to-error");
  await expect(toError).toHaveText("Không còn ai nhận được tin này. Chọn người khác.");
  await expect(page.getByTestId("message-dropped")).toHaveCount(0);

  await personBox(page, BINH).check();
  await expect(toError).toHaveCount(0);
});

test("Nhắn tin: server từ chối bằng mã 4xx lạ thì không nói mất kết nối", async ({ page, harness }) => {
  await createMember(harness, AN);
  await composeFor(page, AN, "Máy chủ sẽ khởi động lại lúc 18:00.");

  for (const response of [
    { status: 422, contentType: "application/json", body: JSON.stringify({ error: "ma_moi" }) },
    { status: 413, contentType: "text/plain", body: "Payload Too Large" },
  ]) {
    await page.route("**/api/admin/messages", (route) => (route.request().method() === "POST" ? route.fulfill(response) : route.continue()));
    await sendButton(page).click();
    const rejected = page.getByTestId("message-send-rejected");
    await expect(rejected, String(response.status)).toContainText("Chưa gửi được tin", T10);
    await expect(rejected).toContainText("Chưa ai nhận được tin này. Nội dung vẫn còn nguyên, bấm Gửi tin để thử lại. Vẫn không được thì chép tin rồi gửi qua chat.");
    await expect(rejected).toHaveAttribute("role", "alert");
    await expect(page.getByTestId("message-send-unknown")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Xem mục Đã gửi" })).toHaveCount(0);
    await expect(bodyBox(page)).toHaveValue("Máy chủ sẽ khởi động lại lúc 18:00.");
    await page.unroute("**/api/admin/messages");
    // Gõ tiếp để câu lỗi cũ mất trước lượt sau.
    await bodyBox(page).fill("Máy chủ sẽ khởi động lại lúc 18:00. ");
    await expect(rejected).toHaveCount(0);
    await bodyBox(page).fill("Máy chủ sẽ khởi động lại lúc 18:00.");
  }

  await sendButton(page).click();
  await expect(page.getByTestId("message-sent")).toContainText("Đã gửi cho 1 người", T10);
});
