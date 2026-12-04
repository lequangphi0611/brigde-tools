import { describe, expect, it } from "vitest";
import { backupsToPrune, releasesToPrune } from "./retention.ts";

describe("releasesToPrune", () => {
  it("AC-15: xoá bản cũ nhất, giữ 3 mới nhất, không đụng tên lạ", () => {
    const names = ["20261201-000000", "20261202-000000", "20261203-101500", "20261204-030000", "tmp-x"];
    expect(releasesToPrune(names, "20261204-030000", "20261203-101500")).toEqual(["20261201-000000"]);
  });
  it("không bao giờ xoá current/previous dù không nằm trong 3 mới nhất", () => {
    const names = ["20261101-000000", "20261102-000000", "20261201-000000", "20261202-000000", "20261203-000000", "20261204-000000"];
    expect(releasesToPrune(names, "20261101-000000", "20261102-000000")).toEqual(["20261201-000000"]);
  });
  it("ít hơn 3: không xoá gì", () => {
    expect(releasesToPrune(["20261203-101500"], "20261203-101500", null)).toEqual([]);
  });
});

describe("backupsToPrune", () => {
  it("giữ 3 mới nhất + file được tham chiếu, bỏ qua file khác", () => {
    const names = ["app-20261201-000000.db", "app-20261202-000000.db", "app-20261203-000000.db", "app-20261204-000000.db", "app-20261205-000000.db", "notes.txt", "app.db"];
    expect(backupsToPrune(names, "app-20261201-000000.db")).toEqual(["app-20261202-000000.db"]);
    expect(backupsToPrune(names, null).sort()).toEqual(["app-20261201-000000.db", "app-20261202-000000.db"]);
  });
});
