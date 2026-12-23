// @story: 156
import { test, expect, type Harness } from "../support/harness";
import type { Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
const LAST_GOOD = "2026-11-30T02:03:00Z"; // 30/11 09:03 giờ VN
const FOLDER = "C:\\BridgeTools\\data\\backups";
const FOLDER_LEAD = "Thư mục cần chép, trên máy chạy app:";
const T10 = { timeout: 10_000 };

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

const tid = (page: Page, id: string) => page.getByTestId(id);
const problem = (page: Page) => tid(page, "status-backup-problem");
const hint = (page: Page) => tid(page, "status-backup-hint");
const last = (page: Page) => tid(page, "status-backup-last");
const alertBadge = (page: Page) => tid(page, "nav-status-alert");

async function openStatus(page: Page) {
  await page.clock.setFixedTime(NOW);
  await page.goto("/status");
}

/** Báo trang đang mở tải lại, sau khi trang đã nối luồng đẩy. */
async function pushRefresh(harness: Harness) {
  await expect.poll(async () => (await harness.pushConnections()).length, T10).toBeGreaterThan(0);
  await harness.signalChange("all");
}

test("AC-11 Sao lưu lỗi: ba câu theo lý do, kèm việc cần làm; đường dẫn backups chỉ ở ca dữ liệu hỏng", async ({ page, harness }) => {
  await harness.setClock(NOW);

  // Ổ gần đầy.
  await harness.setBackupStatus({ reason: "low_disk", lastGoodAt: LAST_GOOD, folder: FOLDER });
  await openStatus(page);
  await expect(problem(page)).toHaveText("Không sao lưu được dữ liệu: ổ đĩa gần đầy", T10);
  await expect(problem(page)).toHaveAttribute("data-reason", "low_disk");
  await expect(hint(page)).toContainText("Xoá bớt file không cần trên ổ chứa dữ liệu của app (là ổ ghi ở dòng “File log” cuối trang) cho tới khi trống ít nhất 2 GB.");
  await expect(hint(page)).toContainText("Đừng xoá gì trong thư mục dữ liệu của app. App tự thử lại mỗi giờ; sao lưu được thì hộp này tự mất.");
  await expect(page.getByText(FOLDER)).toHaveCount(0);
  await expect(page.getByText(FOLDER_LEAD)).toHaveCount(0);
  // Ba phần tử ngang hàng.
  await expect(problem(page).getByTestId("status-backup-hint")).toHaveCount(0);
  await expect(hint(page).getByTestId("status-backup-last")).toHaveCount(0);
  await expect(problem(page).getByTestId("status-backup-last")).toHaveCount(0);
  await expect(tid(page, "status-page").getByRole("alert")).toHaveCount(0);
  // Hộp nằm trên dòng "Cách gọi model khi dịch".
  const lastBox = await last(page).boundingBox();
  const providerBox = await tid(page, "status-ai-provider").boundingBox();
  expect(lastBox!.y + lastBox!.height).toBeLessThanOrEqual(providerBox!.y);

  // Dữ liệu hỏng.
  await harness.setBackupStatus({ reason: "corrupt", lastGoodAt: LAST_GOOD, folder: FOLDER });
  await openStatus(page);
  await expect(problem(page)).toHaveText("Không sao lưu được: dữ liệu của app bị hỏng", T10);
  await expect(problem(page)).toHaveAttribute("data-reason", "corrupt");
  await expect(hint(page)).toContainText("Chưa khởi động lại app hay máy, chưa deploy: app có thể không mở lại được.");
  await expect(hint(page)).toContainText("Chép thư mục backups ra chỗ khác trước, rồi làm theo mục “Khôi phục từ bản sao” trong docs\\operations\\README.md ở thư mục bản cài.");
  await expect(page.getByText(FOLDER_LEAD)).toBeVisible();
  await expect(page.getByText(FOLDER, { exact: true })).toBeVisible();

  // Dữ liệu hỏng nhưng không biết thư mục: bỏ cả câu dẫn lẫn đường dẫn.
  await harness.setBackupStatus({ reason: "corrupt", lastGoodAt: LAST_GOOD, folder: null });
  await openStatus(page);
  await expect(problem(page)).toHaveAttribute("data-reason", "corrupt", T10);
  await expect(page.getByText(FOLDER_LEAD)).toHaveCount(0);

  // Mọi lý do còn lại, kể cả lý do lạ: một câu chung, hiện mã lỗi.
  for (const reason of ["open_failed", "ly_do_la"]) {
    await harness.setBackupStatus({ reason, lastGoodAt: LAST_GOOD, folder: FOLDER });
    await openStatus(page);
    await expect(problem(page)).toHaveAttribute("data-reason", reason, T10);
    await expect(problem(page)).toHaveText("Lần sao lưu dữ liệu gần nhất bị lỗi");
    await expect(hint(page)).toContainText(`Mã lỗi ${reason}. App tự thử lại mỗi giờ.`);
    await expect(hint(page)).toContainText("Nếu vài giờ nữa hộp này vẫn còn, mở file log (đường dẫn ở cuối trang), tìm dòng [backup] và tra mã lỗi trong docs\\operations\\README.md ở thư mục bản cài.");
    await expect(page.getByText(FOLDER)).toHaveCount(0);
    await expect(page.getByText(FOLDER_LEAD)).toHaveCount(0);
  }
});

test("AC-11 Sao lưu lỗi: hộp ghi giờ bản sao tốt gần nhất, hoặc nói chưa có bản sao định kỳ nào", async ({ page, harness }) => {
  await harness.setClock(NOW);

  await harness.setBackupStatus({ reason: "write_failed", lastGoodAt: LAST_GOOD, folder: FOLDER });
  await openStatus(page);
  await expect(last(page)).toHaveText("Bản sao tốt gần nhất: 30/11 09:03", T10);
  await expect(last(page).locator("time")).toHaveAttribute("datetime", LAST_GOOD);

  await harness.setBackupStatus({ reason: "write_failed", lastGoodAt: null, folder: FOLDER });
  await openStatus(page);
  await expect(last(page)).toHaveText("Chưa có bản sao định kỳ nào.", T10);
  await expect(last(page).locator("time")).toHaveCount(0);

  await harness.setBackupStatus({ reason: "corrupt", lastGoodAt: null, folder: FOLDER });
  await openStatus(page);
  await expect(last(page)).toHaveText("Chưa có bản sao định kỳ nào; thư mục trên có thể còn bản sao lúc deploy.", T10);
});

test("AC-11 Sao lưu lỗi: huy hiệu cộng một khi đang ở trang khác; hết lỗi thì hộp và huy hiệu mất, /status không nhắc gì", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.setBackupStatus({ reason: "low_disk", lastGoodAt: LAST_GOOD, folder: FOLDER });

  await page.clock.setFixedTime(NOW);
  await page.goto("/");
  await expect(alertBadge(page)).toHaveText("1", T10);
  await expect(tid(page, "nav-status")).toHaveAccessibleDescription("1 vấn đề cần xem");

  // Thêm một vấn đề khác (poll lỗi): sao lưu được tính riêng.
  await harness.failGitHub(1, "network");
  expect((await harness.runPoll()).status).toBe("FAIL");
  await expect(alertBadge(page)).toHaveText("2", T10);
  await harness.runPoll(); // poll được lại
  await expect(alertBadge(page)).toHaveText("1", T10);

  await tid(page, "nav-status").click();
  await expect(problem(page)).toBeVisible(T10);
  await expect(hint(page)).toBeVisible();
  await expect(last(page)).toBeVisible();

  // Lượt sau thành công.
  await harness.setBackupStatus(null);
  await pushRefresh(harness);
  await expect(problem(page)).toHaveCount(0, T10);
  await expect(hint(page)).toHaveCount(0);
  await expect(last(page)).toHaveCount(0);
  await expect(alertBadge(page)).toHaveCount(0, T10);
  await expect(tid(page, "status-github")).toBeVisible();
  await expect(tid(page, "status-page")).not.toContainText(/sao lưu|bản sao|backup/i);
});
