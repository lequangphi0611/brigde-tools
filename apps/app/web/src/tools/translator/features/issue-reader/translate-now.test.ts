import { describe, expect, it } from "vitest";
import { isDoneVisible, showTranslateNow, translateNowDoneText, translateNowLabel } from "./translate-now.ts";

describe("translate-now (011)", () => {
  it("nhãn nút kèm số nội dung", () => {
    expect(translateNowLabel(3)).toBe("Dịch ngay (3)");
  });
  it("nút chỉ hiện khi count > 0", () => {
    expect(showTranslateNow(0)).toBe(false);
    expect(showTranslateNow(1)).toBe(true);
  });
  it("câu đã gửi theo queued", () => {
    expect(translateNowDoneText(3)).toBe("Đã đưa 3 nội dung vào hàng đợi dịch.");
    expect(translateNowDoneText(0)).toBe("Không còn nội dung nào cần dịch.");
  });
  it("câu đã gửi hiện tới khi count đổi khỏi mức sau khi tải lại", () => {
    expect(isDoneVisible(null, 0)).toBe(false);
    expect(isDoneVisible({ queued: 3, baselineCount: 0 }, 0)).toBe(true);
    expect(isDoneVisible({ queued: 3, baselineCount: 0 }, 3)).toBe(false);
  });
});
