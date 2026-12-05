import { describe, expect, it } from "vitest";
import { rollbackDbPlan } from "./rollback-db-plan.ts";

describe("rollbackDbPlan", () => {
  const backup = { schemaVersion: 11 };
  it("keep khi bản đích mở được DB hiện tại hoặc không có DB", () => {
    expect(rollbackDbPlan(11, 11, backup)).toBe("keep");
    expect(rollbackDbPlan(10, 11, null)).toBe("keep");
    expect(rollbackDbPlan(null, 11, backup)).toBe("keep");
  });
  it("restore khi DB mới hơn bản đích và có bản sao dùng được", () => {
    expect(rollbackDbPlan(12, 11, backup)).toBe("restore");
  });
  it("backup_missing khi không có bản sao hoặc bản sao cũng quá mới", () => {
    expect(rollbackDbPlan(12, 11, null)).toBe("backup_missing");
    expect(rollbackDbPlan(13, 11, { schemaVersion: 12 })).toBe("backup_missing");
  });
});
