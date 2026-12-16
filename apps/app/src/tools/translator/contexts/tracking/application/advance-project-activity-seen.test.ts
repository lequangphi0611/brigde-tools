import { describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import { SqliteProjectActivitySeen } from "../infrastructure/sqlite-project-activity-seen.ts";
import { AdvanceProjectActivitySeen } from "./advance-project-activity-seen.ts";

// 120a D-7/D-8: mốc đã xem màn project chỉ tiến, không nhận thời điểm tương lai.

describe("120a AdvanceProjectActivitySeen", () => {
  const build = () => {
    const clock = new ControllableClock();
    clock.set("2026-12-16T05:00:00Z");
    const seen = new SqliteProjectActivitySeen(openAppStorage({ path: ":memory:" }));
    return { seen, run: new AdvanceProjectActivitySeen({ seen, clock }) };
  };

  it("lưu mốc chuẩn hoá ISO UTC; upTo = now được nhận; giá trị nhỏ hơn giữ mốc cũ", () => {
    const { seen, run } = build();
    expect(run.run("user:1", "2026-12-16T12:00:00+07:00")).toEqual({ kind: "ok", seenUpTo: "2026-12-16T05:00:00.000Z" });
    expect(run.run("user:1", "2026-12-15T00:00:00Z")).toEqual({ kind: "ok", seenUpTo: "2026-12-16T05:00:00.000Z" });
    expect(seen.get("user:1")).toBe("2026-12-16T05:00:00.000Z");
    expect(seen.get("user:3")).toBeNull();
  });

  it("upTo sau now → in_future, không ghi", () => {
    const { seen, run } = build();
    expect(run.run("user:1", "2026-12-16T05:00:00.001Z")).toEqual({ kind: "in_future" });
    expect(seen.get("user:1")).toBeNull();
  });
});
