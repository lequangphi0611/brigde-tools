import { describe, expect, it } from "vitest";
import { notScannedText } from "./not-scanned.ts";

describe("hộp nội dung có thể đã cũ", () => {
  const since = new Date(2026, 8, 12, 14, 20).toISOString();
  const now = new Date(2026, 8, 20, 17, 20);

  it("chưa tải: nói từ lúc nào board tạm dừng", () => {
    expect(notScannedText(since, null, now)).toEqual({
      title: "Nội dung có thể đã cũ",
      body: "Board của issue này tạm dừng quét từ 12/09 14:20. Nội dung và trạng thái đóng, mở là của lúc đó.",
    });
  });

  it("đã tải: nói giờ tải và rằng board vẫn tạm dừng", () => {
    expect(notScannedText(since, now.toISOString(), now)).toEqual({
      title: "Đã tải nội dung mới nhất từ GitHub lúc 17:20",
      body: "Board của issue này vẫn tạm dừng quét, nên thay đổi sau lúc này không tự về.",
    });
  });
});
