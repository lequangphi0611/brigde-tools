import { describe, expect, it } from "vitest";
import { readNavFrom } from "../../../../shared/router/nav-from.ts";
import { fullPageState, readKeptUnread } from "./reading-handoff.ts";

describe("192 AC-9: từ panel sang trang đầy đủ", () => {
  it("vừa bấm Đánh dấu chưa đọc ở panel → trang đầy đủ không tự đánh dấu đã đọc", () => {
    expect(readKeptUnread(fullPageState("/", true))).toBe(true);
    expect(readKeptUnread(fullPageState("/", false))).toBe(false);
  });

  it("mở bình thường (không state, state lạ) → tự đánh dấu như cũ", () => {
    expect(readKeptUnread(undefined)).toBe(false);
    expect(readKeptUnread(null)).toBe(false);
    expect(readKeptUnread({ keptUnread: "yes" })).toBe(false);
  });

  it("chỉ mở từ Backlog mới ghi danh sách nguồn (đường dẫn và menu ghi Backlog)", () => {
    expect(readNavFrom(fullPageState("/backlog", false))).toBe("/backlog");
    expect(readNavFrom(fullPageState("/", false))).toBeUndefined();
    expect(readNavFrom(fullPageState("/queue", false))).toBeUndefined();
  });
});
