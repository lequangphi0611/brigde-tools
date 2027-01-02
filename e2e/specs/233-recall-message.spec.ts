// @story: 233
import { test, expect, type Harness } from "../support/harness";
import type { BrowserContext, Page } from "@playwright/test";

/**
 * Thu hồi tin đã gửi, phần màn hình (AC-7 – AC-9). Given (tài khoản, tin đã gửi, đã đọc) dựng bằng harness qua API thật;
 * hành vi cần khoá chỉ đi qua giao diện. Đồng hồ server: gửi lúc 10:00, thu hồi lúc 12:30 giờ VN.
 */
test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

const T10 = { timeout: 10_000 };
const ADMIN = "fake-user";
const PASSWORD = "mat-khau-thanh-vien-233";
const SENT_AT = "2026-12-01T03:00:00Z";
const RECALL_AT = "2026-12-01T05:30:00Z";
const AN = "an233";
const BINH = "binh233";

const WRONG = "Jira ngừng từ 18:00.\n本日18時からJiraを停止します。";
const OLDER = "Nhớ log work trước 17:00 hôm nay.";
const NOTICE = "Lịch họp tuần đã đổi sang thứ Năm.";

async function createMember(harness: Harness, username: string, tools: Array<{ tool: string }> = []) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  if (tools.length > 0) await harness.setAccess(username, tools);
}
async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}
/** Hai member, một tin quan trọng gửi cho cả hai. */
async function givenSentToTwo(harness: Harness): Promise<number> {
  await harness.setClock(SENT_AT);
  await createMember(harness, AN);
  await createMember(harness, BINH);
  return harness.sendMessage({ to: { kind: "people", usernames: [AN, BINH] }, level: "important", body: WRONG });
}
const sentRow = (page: Page, id: number) => page.locator(`[data-testid="sent-row"][data-message-id="${id}"]`);
const recallButton = (page: Page, id: number) => sentRow(page, id).getByRole("button", { name: "Thu hồi", exact: true });
const recallDialog = (page: Page) => page.getByTestId("recall-dialog");
const doneDialog = (page: Page) => page.getByTestId("recall-done-dialog");
const bar = (page: Page) => page.getByTestId("message-bar");
const badge = (page: Page) => page.getByTestId("sidebar-messages-badge");
const bodyBox = (page: Page) => page.getByRole("textbox", { name: "Nội dung", exact: true });

async function openAdminMessages(page: Page) {
  await page.goto("/admin/messages");
  await expect(page.getByRole("heading", { level: 1, name: "Nhắn tin" })).toBeVisible(T10);
}
function trackPosts(page: Page): { sends: string[]; recalls: string[] } {
  const sends: string[] = [];
  const recalls: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "POST") return;
    const path = new URL(r.url()).pathname;
    if (path === "/api/admin/messages") sends.push(r.postData() ?? "");
    if (/^\/api\/admin\/messages\/\d+\/recall$/.test(path)) recalls.push(path);
  });
  return { sends, recalls };
}
async function confirmRecall(page: Page, id: number) {
  await recallButton(page, id).click();
  await recallDialog(page).getByRole("button", { name: "Thu hồi tin", exact: true }).click();
}
async function waitForPush(harness: Harness, username: string) {
  await expect.poll(async () => (await harness.pushConnections()).map((c) => c.username), T10).toContain(username);
}
/** Form đính chính: chọn từng người, đúng người đã đọc, mức chưa chọn, con trỏ ở nội dung. */
async function expectCorrectionForm(page: Page) {
  await expect(page.getByRole("combobox", { name: "Gửi tới", exact: true }).locator("option:checked")).toHaveText("Chọn từng người…");
  const people = page.getByTestId("message-people");
  await expect(people.getByRole("checkbox", { name: new RegExp(AN) })).toBeChecked();
  await expect(people.getByRole("checkbox", { name: new RegExp(BINH) })).not.toBeChecked();
  await expect(page.getByTestId("message-people-count")).toContainText("Đã chọn 1 người");
  await expect(page.getByRole("radio", { name: /^Thông tin/ })).not.toBeChecked();
  await expect(page.getByRole("radio", { name: /^Quan trọng/ })).not.toBeChecked();
  await expect(bodyBox(page)).toHaveValue("");
  await expect(bodyBox(page)).toBeFocused();
}

// ---------------------------------------------------------------------------
// AC-7
// ---------------------------------------------------------------------------

test("AC-7 Thu hồi trên trang Nhắn tin: hỏi lại, bỏ qua thì tin không đổi", async ({ page, harness }) => {
  const id = await givenSentToTwo(harness);
  await harness.ackMessage(AN, id);
  const posts = trackPosts(page);
  await openAdminMessages(page);

  await recallButton(page, id).click();
  const dialog = recallDialog(page);
  await expect(dialog).toContainText("Thu hồi tin này?");
  await expect(dialog).toContainText("Jira ngừng từ 18:00.");
  await expect(dialog).toContainText("Tin sẽ biến mất với cả 2 người nhận. 1 người đã đọc và không được báo gì.");
  await expect(dialog).toContainText("Không hoàn tác được. Muốn hiện lại thì phải gửi tin mới.");
  await dialog.getByRole("button", { name: "Để nguyên" }).click();
  await expect(dialog).toHaveCount(0);

  // Esc cũng là bỏ qua.
  await recallButton(page, id).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(recallButton(page, id)).toBeFocused();

  await expect(sentRow(page, id).getByTestId("sent-recalled")).toHaveCount(0);
  expect(posts.recalls).toEqual([]);
  expect((await harness.sentMessages())[0]!.recalled).toBeNull();
  expect(await harness.unreadMessageCount(BINH)).toBe(1);
});

test("AC-7 Thu hồi trên trang Nhắn tin: xác nhận thì ghi đã thu hồi, bởi ai, lúc nào, và vẫn xem được ai đã đọc", async ({ page, harness }) => {
  const id = await givenSentToTwo(harness);
  await harness.ackMessage(AN, id);
  const other = await harness.sendMessage({ to: { kind: "people", usernames: [BINH] }, level: "info", body: NOTICE });
  await harness.setClock(RECALL_AT);
  const posts = trackPosts(page);
  await openAdminMessages(page);

  await confirmRecall(page, id);
  await expect(doneDialog(page)).toContainText("Đã thu hồi tin", T10);
  await doneDialog(page).getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(doneDialog(page)).toHaveCount(0);

  const row = sentRow(page, id);
  const expectRecalledRow = async () => {
    await expect(row.getByTestId("sent-recalled")).toContainText("Đã thu hồi ", T10);
    await expect(row.getByTestId("sent-recalled")).toContainText(`12:30 bởi ${ADMIN}`);
    await expect(row).toContainText("Jira ngừng từ 18:00.");
    await expect(recallButton(page, id)).toHaveCount(0);
    await expect(recallButton(page, other)).toBeVisible();
    await expect(sentRow(page, other).getByTestId("sent-recalled")).toHaveCount(0);
  };
  await expectRecalledRow();
  await page.reload();
  await expectRecalledRow();

  await row.getByRole("button", { name: "Ai đã đọc" }).click();
  const readers = page.getByTestId("readers-dialog");
  await expect(readers).toContainText("1 người đã đọc trước khi thu hồi", T10);
  await expect(readers.getByTestId("readers-read-names")).toContainText(AN);
  await expect(readers).toContainText("1 người chưa đọc");
  expect(posts.recalls).toHaveLength(1);
});

// ---------------------------------------------------------------------------
// AC-8
// ---------------------------------------------------------------------------

test("AC-8 Thanh ngang biến mất: member đang mở app, tin mất khỏi thanh và mục Tin nhắn mà không tải lại", async ({ page, context, harness, baseURL }) => {
  await createMember(harness, AN, [{ tool: "todo" }]);
  const to = { kind: "people" as const, usernames: [AN] };
  await harness.setClock(SENT_AT);
  const older = await harness.sendMessage({ to, level: "important", body: OLDER });
  await harness.setClock("2026-12-01T03:05:00Z");
  const wrong = await harness.sendMessage({ to, level: "important", body: WRONG });
  await actAs(harness, context, baseURL!, AN);

  await page.goto("/todo");
  await expect(bar(page)).toContainText("Jira ngừng từ 18:00.", T10);
  await expect(badge(page)).toContainText("2");
  const list = await context.newPage();
  await list.goto("/messages");
  await expect(list.getByTestId("message")).toHaveCount(2, T10);
  await waitForPush(harness, AN);
  for (const tab of [page, list]) await tab.evaluate(() => Object.assign(window, { __chuaTaiLai: true }));

  await harness.recallMessage(wrong);
  // Còn tin quan trọng khác thì thanh hiện tin kế.
  await expect(page.getByTestId("message-bar-body")).toHaveText(OLDER, T10);
  await expect(badge(page)).toContainText("1");
  await expect(list.getByTestId("message")).toHaveCount(1, T10);
  await expect(list.getByTestId("message")).toContainText(OLDER);

  await harness.recallMessage(older);
  await expect(bar(page)).toHaveCount(0, T10);
  await expect(bar(list)).toHaveCount(0, T10);
  await expect(badge(page)).toHaveCount(0);
  await expect(list.getByTestId("messages-empty")).toBeVisible(T10);
  for (const tab of [page, list]) {
    expect(await tab.evaluate(() => "__chuaTaiLai" in window), "không tải lại trang").toBe(true);
    await expect(tab.getByText(/thu hồi/i)).toHaveCount(0);
  }
});

test("AC-8 Thanh ngang biến mất: admin thu hồi tin mình cũng nhận thì thanh của họ mất ngay", async ({ page, harness }) => {
  await harness.createAccount({ username: "sep233", password: PASSWORD, role: "admin" });
  const id = await harness.sendMessage({ to: { kind: "everyone" }, level: "important", body: WRONG }, "sep233");
  await openAdminMessages(page);
  await expect(bar(page)).toContainText("Jira ngừng từ 18:00.", T10);

  await confirmRecall(page, id);
  await expect(sentRow(page, id).getByTestId("sent-recalled")).toContainText(`bởi ${ADMIN}`, T10);
  await expect(bar(page)).toHaveCount(0, T10);
});

// ---------------------------------------------------------------------------
// AC-9
// ---------------------------------------------------------------------------

test("AC-9 Gửi đính chính cho người đã đọc: form chọn sẵn đúng người đã đọc, chưa gửi gì", async ({ page, harness }) => {
  const id = await givenSentToTwo(harness);
  const posts = trackPosts(page);
  await openAdminMessages(page);
  await expect(sentRow(page, id)).toContainText("0 trong 2");
  // Đọc sau khi trang đã tải: số trên màn đã cũ, sau khi thu hồi phải lấy số trong response.
  await harness.ackMessage(AN, id);

  await confirmRecall(page, id);
  await expect(doneDialog(page)).toContainText("1 người đã đọc trước đó và không được báo gì. Nếu tin sai, hãy gửi tin đính chính cho họ.", T10);
  await doneDialog(page).getByRole("button", { name: "Soạn tin đính chính" }).click();
  await expect(doneDialog(page)).toHaveCount(0);
  await expectCorrectionForm(page);
  expect(posts.sends).toEqual([]);
  expect(await harness.sentMessages()).toHaveLength(1);

  // Admin tự gửi thì chỉ người đã đọc nhận tin đính chính.
  await page.getByRole("radio", { name: /^Quan trọng/ }).check();
  await bodyBox(page).fill("Đính chính: Jira ngừng từ 19:00.");
  await page.getByRole("button", { name: "Gửi tin", exact: true }).click();
  await expect(page.getByTestId("message-sent")).toContainText("Đã gửi cho 1 người", T10);
  const [correction] = await harness.sentMessages();
  expect(await harness.messageReaders(correction!.id)).toEqual({ read: [], unread: [AN] });
});

test("AC-9 Gửi đính chính cho người đã đọc: cũng soạn được từ hộp Ai đã đọc của tin đã thu hồi", async ({ page, harness }) => {
  const id = await givenSentToTwo(harness);
  await harness.ackMessage(AN, id);
  await harness.recallMessage(id);
  const posts = trackPosts(page);
  await openAdminMessages(page);

  await sentRow(page, id).getByRole("button", { name: "Ai đã đọc" }).click();
  const readers = page.getByTestId("readers-dialog");
  await readers.getByRole("button", { name: "Soạn tin đính chính" }).click();
  await expect(readers).toHaveCount(0);
  await expectCorrectionForm(page);
  expect(posts.sends).toEqual([]);
});

test("AC-9 Gửi đính chính cho người đã đọc: chưa ai đọc thì không có gợi ý", async ({ page, harness }) => {
  const id = await givenSentToTwo(harness);
  await openAdminMessages(page);

  await recallButton(page, id).click();
  await expect(recallDialog(page)).toContainText("Tin sẽ biến mất với cả 2 người nhận. Chưa ai đọc.");
  await recallDialog(page).getByRole("button", { name: "Thu hồi tin", exact: true }).click();
  await expect(sentRow(page, id).getByTestId("sent-recalled")).toBeVisible(T10);
  await expect(recallDialog(page)).toHaveCount(0);
  await expect(doneDialog(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Soạn tin đính chính" })).toHaveCount(0);

  await sentRow(page, id).getByRole("button", { name: "Ai đã đọc" }).click();
  const readers = page.getByTestId("readers-dialog");
  await expect(readers).toContainText("Chưa ai đọc trước khi thu hồi", T10);
  await expect(readers.getByRole("button", { name: "Soạn tin đính chính" })).toHaveCount(0);
  await expect(readers.getByRole("button", { name: "Chép tên" })).toHaveCount(0);
});
