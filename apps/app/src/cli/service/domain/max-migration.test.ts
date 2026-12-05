import { describe, expect, it } from "vitest";
import { maxMigrationInDir } from "./max-migration.ts";

describe("maxMigrationInDir", () => {
  it("lấy số lớn nhất, bỏ file không phải .sql", () => {
    expect(maxMigrationInDir(["0002-b.sql", "0001-a.sql", "README.md"])).toBe(2);
  });
  it("rỗng, sai mẫu hoặc không liên tục -> null", () => {
    expect(maxMigrationInDir([])).toBeNull();
    expect(maxMigrationInDir(["x.sql"])).toBeNull();
    expect(maxMigrationInDir(["0001-a.sql", "0003-c.sql"])).toBeNull();
  });
});
