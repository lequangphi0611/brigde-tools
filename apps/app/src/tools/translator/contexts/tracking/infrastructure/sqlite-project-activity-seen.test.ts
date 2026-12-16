import { describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { clearAllTables } from "../../../../../shared/testing/clear-storage.ts";
import { SqliteProjectActivitySeen } from "./sqlite-project-activity-seen.ts";

const T1 = "2026-12-01T03:00:00.000Z";
const T2 = "2026-12-02T03:00:00.000Z";

describe("120a AC-13 SqliteProjectActivitySeen (mốc đã xem màn project)", () => {
  it("chưa xem → null; advance lưu và trả mốc; chỉ tiến; theo người xem", () => {
    const db = openAppStorage({ path: ":memory:" });
    const seen = new SqliteProjectActivitySeen(db);
    expect(seen.get("user:1")).toBeNull();
    expect(seen.advance("user:1", T1)).toBe(T1);
    expect(seen.get("user:1")).toBe(T1);
    expect(seen.advance("user:1", T2)).toBe(T2);
    expect(seen.advance("user:1", T1)).toBe(T2);
    expect(seen.get("user:1")).toBe(T2);
    expect(seen.get("user:3")).toBeNull();
    expect(db.raw.prepare("SELECT viewer_id, seen_up_to FROM project_activity_seen").all()).toEqual([{ viewer_id: "user:1", seen_up_to: T2 }]);
  });

  it("gọi được trong transaction; clearAllTables làm rỗng", () => {
    const db = openAppStorage({ path: ":memory:" });
    const seen = new SqliteProjectActivitySeen(db);
    expect(db.transaction(() => seen.advance("user:2", T1))).toBe(T1);
    clearAllTables(db);
    expect(seen.get("user:2")).toBeNull();
  });
});
