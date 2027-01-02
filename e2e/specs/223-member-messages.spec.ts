// @story: 223
import { test, expect, type Harness } from "../support/harness";
import type { BrowserContext, Locator, Page } from "@playwright/test";

/**
 * Nhắn tin cho member, phần màn hình (AC-11 – AC-14). Given (tài khoản, quyền, tin đã gửi, đã đọc) dựng bằng harness qua API
 * thật; hành vi cần khoá chỉ đi qua giao diện. Request của trang chỉ được quan sát hoặc làm đứt, test không tự gọi.
 *
 * Giờ: đồng hồ server đặt 2026-12-01T03:00:00Z, trình duyệt ở giờ VN nên tin ghi "10:00" (kèm ngày hay không tuỳ hôm chạy).
 * Nút "Đã hiểu" khoá 600 ms khi thanh đổi tin: `click()` tự chờ nút bật lại.
 */
test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

const T10 = { timeout: 10_000 };
const PASSWORD = "mat-khau-thanh-vien-223";
const SENT_AT = "2026-12-01T03:00:00Z";
const AN = "an223";
const BINH = "binh223";
const CHI = "chi223";
const BAR_REGION = "Tin quan trọng từ admin";

const INCIDENT = "Jira đang lỗi, tạm ngừng log work.\n本日のログは明日入力してください。";
const OLDER = "Nhớ log work trước 17:00 hôm nay.";
const NEWER = "Máy chủ sẽ khởi động lại lúc 18:00.";
const MARKUP = [
  "<b>đậm</b> và **hai sao**",
  "# không phải tiêu đề",
  "[liên kết](http://example.invalid/x)",
  '<img src="x" onerror="window.__pwned=1">',
].join("\n");

type Tool = { tool: string; projects?: string[] };

async function createMember(harness: Harness, username: string, tools: Tool[] = []) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  if (tools.length > 0) await harness.setAccess(username, tools);
}
async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}
/** Chờ app của `username` mở luồng đẩy: tin gửi sau đó tới được mà không cần tải lại. */
async function waitForPush(harness: Harness, username: string) {
  await expect.poll(async () => (await harness.pushConnections()).map((c) => c.username), T10).toContain(username);
}
const bar = (page: Page) => page.getByTestId("message-bar");
const ackButton = (page: Page) => bar(page).getByRole("button", { name: "Đã hiểu", exact: true });
const badge = (page: Page) => page.getByTestId("sidebar-messages-badge");
const sendButton = (page: Page) => page.getByRole("button", { name: "Gửi tin", exact: true });
const bodyBox = (page: Page) => page.getByRole("textbox", { name: "Nội dung", exact: true });
const toSelect = (page: Page) => page.getByRole("combobox", { name: "Gửi tới", exact: true });
const levelRadio = (page: Page, level: "Thông tin" | "Quan trọng") => page.getByRole("radio", { name: new RegExp(`^${level}`) });
const personBox = (page: Page, username: string) => page.getByTestId("message-people").getByRole("checkbox", { name: new RegExp(username) });
const sentRow = (page: Page, id: number) => page.locator(`[data-testid="sent-row"][data-message-id="${id}"]`);
const clipboard = (page: Page) => page.evaluate(async () => (await navigator.clipboard.readText()).replace(/\r\n/g, "\n"));

async function openAdminMessages(page: Page) {
  await page.goto("/admin/messages");
  await expect(page.getByRole("heading", { level: 1, name: "Nhắn tin" })).toBeVisible(T10);
  await expect(toSelect(page)).toBeVisible(T10);
}
/** Mọi `POST /api/admin/messages` trang gửi đi (kể cả lần đứt mạng). */
function trackSends(page: Page): string[] {
  const posts: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname === "/api/admin/messages") posts.push(r.postData() ?? "");
  });
  return posts;
}
/** Tải trang và chờ web đã nhận số tin chưa đọc, để khẳng định "không có thanh" không chạy trước dữ liệu. */
async function loadWithUnread(page: Page, action: () => Promise<unknown>) {
  const unread = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/messages/unread", T10);
  await action();
  await unread;
}
/** Nội dung là chữ thường: giữ nguyên ký tự và xuống dòng, không sinh phần tử định dạng nào. */
async function expectPlainText(page: Page, body: Locator) {
  await expect.poll(async () => (await body.innerText()).trim()).toContain(MARKUP);
  await expect(body.locator("b, strong, em, a, img, h1, h2, h3")).toHaveCount(0);
  expect(await page.evaluate(() => "__pwned" in window), "HTML trong tin không được chạy").toBe(false);
}
async function expectNoOverlap(top: Locator, bottom: Locator) {
  await expect(top).toBeInViewport();
  await expect(bottom).toBeInViewport();
  await expect
    .poll(async () => {
      const a = await top.boundingBox();
      const b = await bottom.boundingBox();
      return a && b ? a.y + a.height - b.y : null;
    }, { message: "thanh tin phải nằm trọn phía trên banner Worklog" })
    .toBeLessThanOrEqual(0.5);
}

// ---------------------------------------------------------------------------
// AC-11
// ---------------------------------------------------------------------------

test("AC-11 Thanh ngang: hiện ở mọi trang có menu, kèm nội dung và giờ gửi, Đã hiểu thì không hiện lại", async ({ page, context, harness, baseURL }) => {
  await harness.setClock(SENT_AT);
  await createMember(harness, AN, [{ tool: "todo" }, { tool: "worklog-assistant" }]);
  const id = await harness.sendMessage({ to: { kind: "people", usernames: [AN] }, level: "important", body: INCIDENT });
  await actAs(harness, context, baseURL!, AN);

  for (const path of ["/todo", "/worklog-assistant", "/account", "/messages"]) {
    await page.goto(path);
    await expect(page.getByRole("region", { name: BAR_REGION }), path).toBeVisible(T10);
    await expect(bar(page), path).toContainText("Tin từ admin, ");
    await expect(bar(page), path).toContainText("10:00");
    await expect(page.getByTestId("message-bar-body"), path).toContainText("Jira đang lỗi, tạm ngừng log work.");
  }
  // Mở mục Tin nhắn chưa tính là đã đọc.
  await expect(page.getByTestId("message")).toHaveCount(1);
  expect(await harness.messageReaders(id)).toEqual({ read: [], unread: [AN] });

  await ackButton(page).click();
  await expect(bar(page)).toHaveCount(0);
  await expect.poll(async () => (await harness.messageReaders(id)).read).toEqual([AN]);

  await loadWithUnread(page, () => page.goto("/todo"));
  await expect(page.getByTestId("todo-page")).toBeVisible(T10);
  await expect(bar(page)).toHaveCount(0);
  await loadWithUnread(page, () => page.reload());
  await expect(page.getByTestId("todo-page")).toBeVisible(T10);
  await expect(bar(page)).toHaveCount(0);
});

test("AC-11 Thanh ngang: admin là người nhận cũng thấy ở trang quản trị", async ({ page, harness }) => {
  await harness.createAccount({ username: "sep223", password: PASSWORD, role: "admin" });
  await harness.sendMessage({ to: { kind: "everyone" }, level: "important", body: INCIDENT }, "sep223");
  for (const path of ["/admin/members", "/admin/messages", "/account"]) {
    await page.goto(path);
    await expect(bar(page), path).toContainText("Jira đang lỗi", T10);
  }
});

test("AC-11 Thanh ngang: tin tới khi trang đang mở sẵn, Đã hiểu thì mất ở mọi tab", async ({ page, context, harness, baseURL }) => {
  await createMember(harness, AN, [{ tool: "todo" }]);
  await actAs(harness, context, baseURL!, AN);
  await page.goto("/todo");
  await expect(page.getByTestId("todo-page")).toBeVisible(T10);
  const other = await context.newPage();
  await other.goto("/account");
  await expect(other.getByTestId("sidebar-account")).toBeVisible(T10);
  await waitForPush(harness, AN);
  await page.evaluate(() => Object.assign(window, { __chuaTaiLai: true }));
  await expect(bar(page)).toHaveCount(0);

  await harness.sendMessage({ to: { kind: "people", usernames: [AN] }, level: "important", body: INCIDENT });
  await expect(bar(page)).toContainText("Jira đang lỗi", T10);
  await expect(bar(other)).toContainText("Jira đang lỗi", T10);
  expect(await page.evaluate(() => "__chuaTaiLai" in window), "thanh hiện mà không tải lại trang").toBe(true);

  await ackButton(page).click();
  await expect(bar(page)).toHaveCount(0);
  await expect(bar(other)).toHaveCount(0, T10);
  for (const tab of [page, other]) {
    await loadWithUnread(tab, () => tab.reload());
    await expect(tab.getByTestId("sidebar-account")).toBeVisible(T10);
    await expect(bar(tab)).toHaveCount(0);
  }
});

test("AC-11 Thanh ngang: cùng banner nhắc log work thì cả hai đều đọc được, không đè nhau", async ({ page, context, harness, baseURL }) => {
  await harness.setClock(SENT_AT);
  await createMember(harness, AN, [{ tool: "worklog-assistant" }, { tool: "todo" }]);
  await harness.sendMessage({ to: { kind: "people", usernames: [AN] }, level: "important", body: INCIDENT });
  await actAs(harness, context, baseURL!, AN);
  // Given: member đặt giờ nhắc 09:00, đã qua vì đồng hồ server đang là 10:00 giờ VN.
  const times = await page.request.put("/api/worklog-assistant/reminder/times", { data: { times: ["09:00"] } });
  expect(times.status(), await times.text()).toBe(200);

  await page.goto("/todo");
  const banner = page.getByTestId("worklog-reminder-banner");
  await expect(banner).toContainText("Đến giờ log work (09:00).", T10);
  await expect(bar(page)).toContainText("Jira đang lỗi", T10);
  await expectNoOverlap(bar(page), banner);
  await page.setViewportSize({ width: 390, height: 800 });
  await expectNoOverlap(bar(page), banner);

  await ackButton(page).click();
  await expect(bar(page)).toHaveCount(0);
  await expect(banner).toBeVisible();
});

test("AC-11 Thanh ngang: nhiều tin quan trọng hiện lần lượt, mới nhất trước", async ({ page, context, harness, baseURL }) => {
  await createMember(harness, AN, [{ tool: "todo" }]);
  await harness.setClock(SENT_AT);
  const older = await harness.sendMessage({ to: { kind: "people", usernames: [AN] }, level: "important", body: OLDER });
  await harness.setClock("2026-12-01T03:05:00Z");
  const newer = await harness.sendMessage({ to: { kind: "people", usernames: [AN] }, level: "important", body: NEWER });
  await actAs(harness, context, baseURL!, AN);
  await page.goto("/todo");

  await expect(bar(page)).toHaveCount(1, T10);
  await expect(page.getByTestId("message-bar-body")).toHaveText(NEWER);
  await expect(bar(page).getByRole("link", { name: "Còn 1 tin khác" })).toHaveAttribute("href", "/messages");
  await ackButton(page).click();

  await expect(page.getByTestId("message-bar-body")).toHaveText(OLDER);
  await expect(bar(page).getByRole("link", { name: /tin khác/ })).toHaveCount(0);
  await expect.poll(async () => (await harness.messageReaders(newer)).read).toEqual([AN]);
  expect((await harness.messageReaders(older)).read).toEqual([]);
  await ackButton(page).click();
  await expect(bar(page)).toHaveCount(0);
  await expect.poll(async () => (await harness.messageReaders(older)).read).toEqual([AN]);
});

test("AC-11 Thanh ngang: nội dung là chữ thường, giữ xuống dòng, không định dạng", async ({ page, context, harness, baseURL }) => {
  await createMember(harness, AN);
  await harness.sendMessage({ to: { kind: "people", usernames: [AN] }, level: "important", body: MARKUP });
  await actAs(harness, context, baseURL!, AN);
  await page.goto("/messages");
  await expect(bar(page)).toBeVisible(T10);
  await expectPlainText(page, page.getByTestId("message-bar-body"));
  await expectPlainText(page, page.getByTestId("message-text"));
});

// ---------------------------------------------------------------------------
// AC-12
// ---------------------------------------------------------------------------

test("AC-12 Mục Tin nhắn: member chưa có tool nào thấy số 1, mở ra là đọc và số biến mất", async ({ page, context, harness, baseURL }) => {
  await harness.setClock(SENT_AT);
  await createMember(harness, AN);
  const id = await harness.sendMessage({ to: { kind: "people", usernames: [AN] }, level: "info", body: INCIDENT });
  await actAs(harness, context, baseURL!, AN);

  await page.goto("/account");
  await expect(page.getByTestId("app-sidebar")).toContainText("Không có tool", T10);
  await expect(page.getByTestId("sidebar-messages")).toContainText("Tin nhắn");
  await expect(badge(page)).toContainText("1", T10);
  await expect(bar(page)).toHaveCount(0);

  await page.getByRole("link", { name: /Tin nhắn/ }).click();
  await expect(page).toHaveURL(/\/messages$/);
  await expect(page.getByRole("heading", { level: 1, name: "Tin nhắn" })).toBeVisible(T10);
  const message = page.getByTestId("message");
  await expect(message).toHaveCount(1);
  await expect(message).toContainText("Từ admin, ");
  await expect(message).toContainText("10:00");
  await expect.poll(async () => (await message.getByTestId("message-text").innerText()).trim()).toBe(INCIDENT);
  await expect(badge(page)).toHaveCount(0, T10);
  await expect.poll(async () => (await harness.messageReaders(id)).read).toEqual([AN]);

  await loadWithUnread(page, () => page.reload());
  await expect(message).toContainText("Jira đang lỗi", T10);
  await expect(badge(page)).toHaveCount(0);
});

test("AC-12 Mục Tin nhắn: chưa có tin thì nói rõ; tin mới tới lúc đang mở thì hiện và được tính đã đọc", async ({ page, context, harness, baseURL }) => {
  await createMember(harness, AN);
  await actAs(harness, context, baseURL!, AN);
  await page.goto("/messages");
  await expect(page.getByTestId("messages-empty")).toContainText("Chưa có tin nào", T10);
  await expect(badge(page)).toHaveCount(0);
  await waitForPush(harness, AN);

  const id = await harness.sendMessage({ to: { kind: "people", usernames: [AN] }, level: "info", body: OLDER });
  await expect(page.getByTestId("message")).toContainText(OLDER, T10);
  await expect.poll(async () => (await harness.messageReaders(id)).read, T10).toEqual([AN]);
  await expect(badge(page)).toHaveCount(0, T10);
});

test("AC-12 Mục Tin nhắn: tin quan trọng đã bấm Đã hiểu vẫn xem lại được", async ({ page, context, harness, baseURL }) => {
  await createMember(harness, AN);
  await harness.sendMessage({ to: { kind: "people", usernames: [AN] }, level: "important", body: INCIDENT });
  await actAs(harness, context, baseURL!, AN);
  await page.goto("/account");
  await expect(badge(page)).toContainText("1", T10);
  await ackButton(page).click();
  await expect(bar(page)).toHaveCount(0);
  await expect(badge(page)).toHaveCount(0, T10);

  await page.getByRole("link", { name: /Tin nhắn/ }).click();
  const message = page.getByTestId("message");
  await expect(message).toContainText("Jira đang lỗi", T10);
  await expect(message).toContainText("Quan trọng");
  await expect(message.getByTestId("message-acked")).toContainText("Đã hiểu");
  await expect(message.getByRole("button", { name: "Đã hiểu" })).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// AC-13
// ---------------------------------------------------------------------------

test("AC-13 Trang Nhắn tin của admin: thiếu gì thì không gửi và form nói rõ thiếu gì", async ({ page, harness }) => {
  await createMember(harness, AN);
  const posts = trackSends(page);
  await page.goto("/admin/members");
  await page.getByTestId("nav-messages").click();
  await expect(page).toHaveURL(/\/admin\/messages$/, T10);
  await expect(page.getByRole("heading", { level: 1, name: "Nhắn tin" })).toBeVisible();
  const toError = page.getByTestId("message-to-error");
  const levelError = page.getByTestId("message-level-error");
  const bodyError = page.getByTestId("message-body-error");

  await sendButton(page).click();
  await expect(toError).toHaveText("Chọn người nhận.");
  await expect(levelError).toHaveText("Chọn mức.");
  await expect(bodyError).toHaveText("Nhập nội dung.");

  // Chỉ thiếu người nhận: chọn từng người mà không chọn ai.
  await toSelect(page).selectOption({ label: "Chọn từng người…" });
  await levelRadio(page, "Thông tin").check();
  await bodyBox(page).fill(OLDER);
  await sendButton(page).click();
  await expect(toError).toHaveText("Chọn ít nhất một người.");
  await expect(levelError).toHaveCount(0);
  await expect(bodyError).toHaveCount(0);

  // Chỉ thiếu nội dung: trống, chỉ khoảng trắng, quá dài.
  await personBox(page, AN).check();
  await bodyBox(page).fill("  \n  ");
  await sendButton(page).click();
  await expect(bodyError).toHaveText("Nhập nội dung.");
  await expect(toError).toHaveCount(0);
  await expect(bodyBox(page)).toBeFocused();
  await bodyBox(page).fill("あ".repeat(1001));
  await sendButton(page).click();
  await expect(bodyError).toContainText(/Dài quá [\d.]+ ký tự/);

  // Chỉ thiếu mức (tải lại để mức trở về chưa chọn).
  await openAdminMessages(page);
  await toSelect(page).selectOption({ label: "Tất cả (1)" });
  await bodyBox(page).fill(OLDER);
  await sendButton(page).click();
  await expect(levelError).toHaveText("Chọn mức.");
  await expect(toError).toHaveCount(0);
  await expect(bodyError).toHaveCount(0);

  await expect(page.getByTestId("sent-empty")).toBeVisible();
  expect(posts, "form thiếu thì không có POST nào").toEqual([]);
  expect(await harness.sentMessages()).toEqual([]);
});

test("AC-13 Trang Nhắn tin của admin: gửi xong nói số người nhận, tin vào Đã gửi và tới đúng người", async ({ page, harness }) => {
  await createMember(harness, AN, [{ tool: "worklog-assistant" }]);
  await createMember(harness, BINH);
  await openAdminMessages(page);

  await toSelect(page).selectOption({ label: "Mọi người dùng Worklog Assistant (1)" });
  await levelRadio(page, "Quan trọng").check();
  await bodyBox(page).fill(INCIDENT);
  await sendButton(page).click();

  const sent = page.getByTestId("message-sent");
  await expect(sent).toContainText("Đã gửi cho 1 người", T10);
  await expect(sent).not.toContainText("Bỏ qua");
  await expect(bodyBox(page)).toHaveValue("");
  const [row] = await harness.sentMessages();
  expect(row).toMatchObject({ level: "important", body: INCIDENT, recipients: 1 });
  await expect(sentRow(page, row!.id)).toContainText("Worklog Assistant, 1 người");
  await expect(sentRow(page, row!.id)).toContainText("0 trong 1");
  expect(await harness.messageReaders(row!.id)).toEqual({ read: [], unread: [AN] });
});

test("AC-13 Trang Nhắn tin của admin: người không gửi được thì bị bỏ qua và được nêu tên", async ({ page, harness }) => {
  await createMember(harness, AN);
  await createMember(harness, BINH);
  await openAdminMessages(page);
  await toSelect(page).selectOption({ label: "Chọn từng người…" });
  await personBox(page, AN).check();
  await personBox(page, BINH).check();
  await levelRadio(page, "Thông tin").check();
  await bodyBox(page).fill(OLDER);
  // Khoá sau khi form đã chọn xong: server mới là nơi bỏ qua.
  await harness.lockAccount(BINH);
  await sendButton(page).click();

  const sent = page.getByTestId("message-sent");
  await expect(sent).toContainText("Đã gửi cho 1 người", T10);
  await expect(sent).toContainText(`Bỏ qua 1 người: ${BINH} (đang khoá).`);
  const [row] = await harness.sentMessages();
  expect(await harness.messageReaders(row!.id)).toEqual({ read: [], unread: [AN] });
});

test("AC-13 Trang Nhắn tin của admin: nút Chép tin nhắn chép đúng nội dung", async ({ page, context, harness }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await createMember(harness, AN);
  await openAdminMessages(page);
  const copyButton = page.getByTestId("message-copy");
  await expect(copyButton).toBeDisabled();

  await bodyBox(page).fill(`  ${INCIDENT}\n\n`);
  await copyButton.click();
  await expect.poll(() => clipboard(page)).toBe(INCIDENT);

  await toSelect(page).selectOption({ label: "Tất cả (1)" });
  await levelRadio(page, "Thông tin").check();
  await sendButton(page).click();
  await expect(page.getByTestId("message-sent")).toContainText("Đã gửi cho 1 người", T10);
  await page.evaluate(() => navigator.clipboard.writeText("chữ khác"));
  await page.getByTestId("message-sent-copy").click();
  await expect.poll(() => clipboard(page)).toBe(INCIDENT);
});

test("AC-13 Trang Nhắn tin của admin: mất mạng lúc gửi thì giữ form, không tự gửi lại", async ({ page, context, harness }) => {
  await createMember(harness, AN);
  const posts = trackSends(page);
  await page.clock.install();
  await openAdminMessages(page);
  await toSelect(page).selectOption({ label: "Tất cả (1)" });
  await levelRadio(page, "Thông tin").check();
  await bodyBox(page).fill(OLDER);

  await context.setOffline(true);
  await sendButton(page).click();
  const unknown = page.getByTestId("message-send-unknown");
  await expect(unknown).toContainText("Chưa rõ tin đã gửi hay chưa", T10);
  await expect(bodyBox(page)).toHaveValue(OLDER);
  await expect(levelRadio(page, "Thông tin")).toBeChecked();

  // Có mạng lại và cho qua một phút trên đồng hồ trang: không có lần gửi nào tự phát.
  await context.setOffline(false);
  await page.clock.runFor(60_000);
  await page.getByRole("button", { name: "Xem mục Đã gửi" }).click();
  await expect(page.getByRole("heading", { name: "Đã gửi", exact: true })).toBeFocused();
  expect(posts.length).toBeLessThanOrEqual(1);
  expect(await harness.sentMessages()).toEqual([]);

  // Admin tự bấm lại thì gửi đúng một tin.
  await sendButton(page).click();
  await expect(page.getByTestId("message-sent")).toContainText("Đã gửi cho 1 người", T10);
  expect(await harness.sentMessages()).toHaveLength(1);
});

test("AC-13 Trang Nhắn tin của admin: rời trang lúc đang soạn thì hỏi lại", async ({ page, harness }) => {
  await createMember(harness, AN);
  await openAdminMessages(page);
  await bodyBox(page).fill(OLDER);
  const dialog = page.getByTestId("message-leave-dialog");

  await page.getByTestId("nav-admin-members").click();
  await expect(dialog).toContainText("Bỏ tin đang soạn?");
  await dialog.getByRole("button", { name: "Ở lại" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/admin\/messages$/);
  await expect(bodyBox(page)).toHaveValue(OLDER);

  await page.getByTestId("nav-admin-members").click();
  await dialog.getByRole("button", { name: "Rời trang, bỏ tin" }).click();
  await expect(page).toHaveURL(/\/admin\/members$/);
});

// ---------------------------------------------------------------------------
// AC-14
// ---------------------------------------------------------------------------

test("AC-14 Ai chưa đọc: thấy tên người chưa đọc và chép được các tên đó", async ({ page, context, harness }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  for (const name of [AN, BINH, CHI]) await createMember(harness, name);
  const id = await harness.sendMessage({ to: { kind: "people", usernames: [AN, BINH, CHI] }, level: "important", body: INCIDENT });
  await harness.ackMessage(AN, id);
  await openAdminMessages(page);

  const row = sentRow(page, id);
  await expect(row).toContainText("1 trong 3");
  await row.getByRole("button", { name: "Ai chưa đọc" }).click();
  const dialog = page.getByTestId("readers-dialog");
  await expect(dialog).toContainText("2 người chưa đọc", T10);
  const names = dialog.getByTestId("readers-unread-names");
  await expect(names).toContainText(BINH);
  await expect(names).toContainText(CHI);
  await expect(names).not.toContainText(AN);
  await expect(dialog).toContainText("1 người đã đọc");

  await dialog.getByRole("button", { name: "Chép tên" }).click();
  await expect.poll(async () => (await clipboard(page)).split(", ").sort()).toEqual([BINH, CHI]);
  await dialog.getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(dialog).toHaveCount(0);
});
