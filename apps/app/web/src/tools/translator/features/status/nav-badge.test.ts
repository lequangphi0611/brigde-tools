import { describe, expect, it } from "vitest";
import { navBadge } from "./nav-badge.ts";

describe("navBadge", () => {
  it("không dữ liệu (lỗi tải summary) hoặc 0 vấn đề: không huy hiệu", () => {
    expect(navBadge(null)).toBeNull();
    expect(navBadge([])).toBeNull();
  });

  it("n vấn đề: số n và câu mô tả", () => {
    expect(navBadge(["github"])).toEqual({ count: 1, description: "1 vấn đề cần xem" });
    expect(navBadge(["github", "poll_failed", "engine_failed"])).toEqual({ count: 3, description: "3 vấn đề cần xem" });
  });
});
