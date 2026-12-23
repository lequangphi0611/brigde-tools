import { describe, expect, it } from "vitest";
import {
  filesToDelete, isBackupDue, isLeftoverTempFile, newestBackupAt, periodicBackupFileName, requiredFreeBytes,
} from "./periodic-backup-rules.ts";

const DAY = 86_400_000;
const at = (iso: string) => periodicBackupFileName(iso);
/** `count` ngày liên tiếp kể từ `from`, mỗi ngày một bản lúc 03:00 UTC. */
const daily = (from: string, count: number) => Array.from({ length: count }, (_, i) => at(new Date(Date.parse(`${from}T03:00:00Z`) + i * DAY).toISOString()));
const kept = (names: string[], justCreated: string) => {
  const gone = new Set(filesToDelete(names, justCreated));
  return names.filter((n) => !gone.has(n)).sort();
};

describe("tên file và đến hạn (156 AC-1, AC-2)", () => {
  it("tên `auto-<YYYYMMDD-HHmmss>.db` theo giờ UTC", () => {
    expect(at("2026-12-04T23:05:09.987Z")).toBe("auto-20261204-230509.db");
    expect(at("2026-12-05T06:05:09+07:00")).toBe("auto-20261204-230509.db");
  });
  it("đến hạn khi chưa có bản định kỳ nào mang ngày UTC hôm nay", () => {
    expect(isBackupDue([], "2026-12-04T00:00:00Z")).toBe(true);
    expect(isBackupDue([at("2026-12-04T00:00:00Z")], "2026-12-04T23:59:59Z")).toBe(false);
    expect(isBackupDue([at("2026-12-04T23:59:59Z")], "2026-12-05T00:00:00Z")).toBe(true);
    expect(isBackupDue([at("2026-10-05T03:00:00Z")], "2026-12-04T03:00:00Z")).toBe(true);
  });
  it("bản lúc deploy, file tạm và file lạ không tính là bản của ngày (AC-9)", () => {
    const names = ["app-20261204-030000.db", "auto-20261204-030000.db.tmp", "auto-20261204-030000.db.tmp-journal", "ghi-chu.txt"];
    expect(isBackupDue(names, "2026-12-04T04:00:00Z")).toBe(true);
  });
  it("giờ bản sao tốt gần nhất suy từ tên; chưa có thì null", () => {
    expect(newestBackupAt(["app-20261209-000000.db", at("2026-12-02T03:04:05Z"), at("2026-12-01T03:00:00Z")])).toBe("2026-12-02T03:04:05.000Z");
    expect(newestBackupAt(["app-20261209-000000.db"])).toBeNull();
  });
  it("file tạm sót lại (AC-9)", () => {
    expect(isLeftoverTempFile("auto-20261204-030000.db.tmp")).toBe(true);
    expect(isLeftoverTempFile("auto-20261204-030000.db.tmp-journal")).toBe(true);
    for (const n of ["auto-20261204-030000.db", "app-20261204-030000.db", "app.db.restore-tmp", "ghi-chu.tmp"]) expect(isLeftoverTempFile(n)).toBe(false);
  });
});

describe("giữ bản (156 AC-4, AC-5)", () => {
  it("60 ngày: 7 bản mới nhất + bản mới nhất của mỗi tuần trong 4 tuần gần nhất có bản", () => {
    const names = daily("2026-10-06", 60); // thứ Ba 06/10 .. thứ Sáu 04/12
    const newest = names.at(-1)!;
    expect(kept(names, newest)).toEqual([
      "auto-20261115-030000.db", // CN tuần 09-15/11
      "auto-20261122-030000.db", // CN tuần 16-22/11
      ...daily("2026-11-28", 7), // 28/11..04/12, gồm CN 29/11
    ]);
  });
  it("chạy dọn sau mỗi ngày: không bao giờ quá 10 file, bản cũ nhất 15 đến 21 ngày tuổi", () => {
    let files: string[] = [];
    daily("2026-05-01", 200).forEach((name, i) => {
      files = kept([...files, name], name);
      expect(files.length).toBeLessThanOrEqual(10);
      if (i < 28) return;
      const age = (Date.parse(newestBackupAt([name])!) - Date.parse(newestBackupAt([files[0]!])!)) / DAY;
      expect(age).toBeGreaterThanOrEqual(15);
      expect(age).toBeLessThanOrEqual(21);
    });
  });
  it("app tắt 60 ngày rồi chạy lại: tuần cũ có bản vẫn được tính, không xoá vì tuổi (AC-2)", () => {
    const old = daily("2026-09-28", 6);
    const fresh = at("2026-12-04T03:00:00Z");
    expect(kept([...old, fresh], fresh)).toEqual([...old, fresh]);
  });
  it("bản vừa tạo không bị xoá dù có 7 bản mang ngày tương lai", () => {
    const future = daily("2027-03-01", 30);
    const fresh = at("2026-12-04T03:00:00Z");
    expect(kept([...future, fresh], fresh)).toContain(fresh);
  });
});

describe("chỗ trống cần có (156 D-6)", () => {
  it("cỡ app.db + app.db-wal + 500 MiB", () => {
    expect(requiredFreeBytes(1000, 24)).toBe(1024 + 500 * 1024 * 1024);
  });
});
