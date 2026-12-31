import { describe, expect, it } from "vitest";
import { attentionBadge } from "./nav-badge.ts";

describe("số ở mục Cần xử lý (227, AC-11)", () => {
  it("chưa tải được hoặc không có việc thì không có số", () => {
    expect(attentionBadge(undefined)).toBeNull();
    expect(attentionBadge({ count: 0, severe: 0 })).toBeNull();
  });
  it("đổi kiểu và câu mô tả khi có việc nên làm ngay", () => {
    expect(attentionBadge({ count: 3, severe: 0 })).toEqual({ count: 3, tone: "info", description: "3 việc cần xem" });
    expect(attentionBadge({ count: 1, severe: 1 })).toEqual({ count: 1, tone: "warning", description: "1 việc nên làm ngay", urgent: "1 việc nên làm ngay" });
    expect(attentionBadge({ count: 5, severe: 2 })).toEqual({ count: 5, tone: "warning", description: "5 việc cần xử lý, trong đó 2 việc nên làm ngay", urgent: "2 việc nên làm ngay" });
  });
});
