import { describe, expect, it } from "vitest";
import { formatLocalTime } from "./format-local-time.ts";

describe("formatLocalTime", () => {
  it("cộng độ lệch múi giờ, qua ngày", () => {
    expect(formatLocalTime("2026-12-04T04:00:00Z", 420)).toBe("2026-12-04 11:00");
    expect(formatLocalTime("2026-12-04T20:30:00Z", 420)).toBe("2026-12-05 03:30");
    expect(formatLocalTime("2026-12-04T01:05:09Z", 0)).toBe("2026-12-04 01:05");
    expect(formatLocalTime("2026-12-04T01:00:00Z", -300)).toBe("2026-12-03 20:00");
  });
});
