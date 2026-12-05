// @story: 020a
import { test, expect } from "../support/harness";

test.describe("Phiên bản trên /status", () => {
  test("AC-3 /status hiện phiên bản đã cài", async ({ page, harness }) => {
    await harness.setBuildInfo({ version: "20261203-101500", commit: "abc1234def" });
    await page.goto("/status");
    await expect(page.getByTestId("status-build-version")).toContainText("20261203-101500");
    await expect(page.getByTestId("status-build-commit")).toContainText("abc1234");
    await expect(page.getByTestId("status-build-commit")).not.toContainText("abc1234d");
  });

  test("AC-4 /status khi chạy từ mã nguồn hoặc thông tin phiên bản hỏng", async ({ page, harness }) => {
    await harness.setBuildInfo(null);
    await page.goto("/status");
    await expect(page.getByTestId("status-build-version")).toContainText("Chạy từ mã nguồn");
    await expect(page.getByTestId("status-build-commit")).toHaveCount(0);

    await harness.setBuildInfo({ version: "unknown", commit: null });
    await page.reload();
    await expect(page.getByTestId("status-build-version")).toContainText("Không rõ phiên bản");
    await expect(page.getByTestId("status-build-commit")).toHaveCount(0);
  });
});
