import { describe, expect, it } from "vitest";
import { filesToDelete, periodicBackupFileName } from "../../../shared/infrastructure/backup/periodic-backup-rules.ts";
import { parseDeployRecord } from "./deploy-record.ts";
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

describe("156 AC-5: bản sao định kỳ và bản lúc deploy không đụng nhau", () => {
  const auto = Array.from({ length: 10 }, (_, i) => periodicBackupFileName(new Date(Date.UTC(2026, 10, 25 + i, 3)).toISOString()));
  const app = ["app-20261201-000000.db", "app-20261202-000000.db", "app-20261203-000000.db", "app-20261204-000000.db"];
  const all = [...auto, ...app, "ghi-chu.txt"];

  it("app chỉ xoá file auto-, deploy chỉ xoá file app-, file khác còn nguyên", () => {
    const periodic = filesToDelete(all, auto.at(-1)!);
    expect(periodic.length).toBeGreaterThan(0);
    expect(periodic.every((n) => n.startsWith("auto-"))).toBe(true);
    expect(backupsToPrune(all, null)).toEqual(["app-20261201-000000.db"]);
  });

  it("deploy.json trỏ tới tên auto- là không hợp lệ", () => {
    const record = (file: string) =>
      JSON.stringify({ release: "20261204-000000", previous: "20261203-000000", deployedAt: "2026-12-04T00:00:00Z", backup: { file, takenAt: "2026-12-04T00:00:00Z", schemaVersion: 1 } });
    expect(parseDeployRecord(record(auto[0]!))).toBeNull();
    expect(parseDeployRecord(record(app[0]!))).not.toBeNull();
  });
});
