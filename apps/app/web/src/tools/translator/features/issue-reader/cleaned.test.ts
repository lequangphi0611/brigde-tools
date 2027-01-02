import { describe, expect, it } from "vitest";
import { cleanedTitle, reloadedText } from "./cleaned.ts";

describe("issue đã dọn (230)", () => {
  it("nói ngày dọn", () => {
    expect(cleanedTitle("2026-09-10T05:00:00Z")).toBe("Nội dung đã được dọn ngày 10/09/2026");
  });
  it("câu sau khi tải lại", () => {
    expect(reloadedText(true, 2)).toBe("Đã tải lại từ GitHub. Bản dịch cũ không còn; cần tiếng Việt thì bấm Dịch ngay.");
    expect(reloadedText(true, 0)).toBe("Đã tải lại từ GitHub.");
    expect(reloadedText(false, 2)).toBe("Đã tải lại từ GitHub.");
  });
});
