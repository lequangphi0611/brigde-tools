import { describe, expect, it } from "vitest";
import { pickLatestZip, type DownloadEntry } from "./pick-latest-zip.ts";

const t = (iso: string) => Date.parse(iso);
const f = (name: string, iso: string, isFile = true): DownloadEntry => ({ name, isFile, mtimeMs: t(iso) });

describe("pickLatestZip", () => {
  it("AC-1: chọn zip khớp mới nhất, bỏ tạm/khác/thư mục", () => {
    const entries = [
      f("brigde-tools-main.zip", "2026-12-03T01:00:00Z"),
      f("brigde-tools-main (1).zip", "2026-12-04T02:00:00Z"),
      f("Brigde-Tools-abc1234.ZIP", "2026-12-04T01:00:00Z"),
      f("brigde-tools-main (2).zip.crdownload", "2026-12-04T03:00:00Z"),
      f("brigde-tools-main.zip.part", "2026-12-04T03:00:00Z"),
      f("other.zip", "2026-12-04T04:00:00Z"),
      f("brigde-tools-dir.zip", "2026-12-04T05:00:00Z", false),
    ];
    expect(pickLatestZip(entries)).toBe("brigde-tools-main (1).zip");
  });
  it("không có file khớp: null", () => {
    expect(pickLatestZip([f("other.zip", "2026-12-04T04:00:00Z")])).toBeNull();
    expect(pickLatestZip([])).toBeNull();
  });
});
