import { describe, expect, it } from "vitest";
import { parseMigrationFileNames } from "./migration-file-names.ts";

describe("parseMigrationFileNames (thuần)", () => {
  it("sắp theo số, bỏ file không phải .sql", () => {
    expect(parseMigrationFileNames(["README.md", "0002-b.sql", "0001-a.sql"]).map((p) => p.number)).toEqual([1, 2]);
  });
  it("ném invalid_migrations khi sai mẫu hoặc không liên tục", () => {
    expect(() => parseMigrationFileNames(["0001-a.sql", "0003-c.sql"])).toThrow();
    expect(() => parseMigrationFileNames(["1-a.sql"])).toThrow();
  });
});
