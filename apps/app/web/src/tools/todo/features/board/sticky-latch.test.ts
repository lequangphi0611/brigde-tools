import { describe, expect, it } from "vitest";
import { latchOf, releases } from "./sticky-latch.ts";

describe("giữ rồi thì chờ con trỏ rời thẻ (158 AC-6)", () => {
  it("chốt khi sticky đã đóng mà đang giữ; giữ chốt cả khi hết giữ; hết đóng thì bỏ chốt", () => {
    expect(latchOf(false, false, true)).toBe(false);
    expect(latchOf(false, true, true)).toBe(true);
    expect(latchOf(true, true, false)).toBe(true);
    expect(latchOf(false, true, false)).toBe(false);
    expect(latchOf(true, false, false)).toBe(false);
  });

  // Sticky phía trên được giữ lây: `holds` của nó gồm cả thứ đang giữ ở bên dưới.
  it("sticky phía trên đang giữ lây mà focus ở trong nó: bên dưới hết giữ vẫn chờ focus rời", () => {
    const latched = latchOf(false, true, true);
    expect(releases(latched, false, true)).toBe(false);
    expect(releases(latched, false, false)).toBe(true);
    expect(releases(latched, true, false)).toBe(false);
  });
});
