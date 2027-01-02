import { describe, expect, it } from "vitest";
import { formatSize, packListing, type PackInventory } from "./pack-listing.ts";
import { claudeSettingsFile, presentNetworkEnv } from "./restore-config.ts";

const FULL: PackInventory = {
  releaseId: "20261224-101500",
  sourceFiles: 1900,
  databaseBytes: 5 * 1024 * 1024,
  masterKey: "included",
  claudeConfig: "included",
  claudeSettings: "included",
  appLogs: { files: 3, bytes: 2048 },
  serviceLogs: { files: 1, bytes: 1 },
  networkEnv: ["NODE_EXTRA_CA_CERTS", "HTTPS_PROXY"],
};

describe("packListing (183, AC-2)", () => {
  it("đủ hai danh sách, có cỡ hoặc số file; biến CA/proxy chỉ nêu tên", () => {
    const text = packListing(FULL).join("\n");
    for (const part of ["Có trong gói", "20261224-101500", "1900 file", "5.0 MB", "3 file, 2 KB", "1 file, 1 KB", "Không có trong gói", "NODE_EXTRA_CA_CERTS, HTTPS_PROXY", "đăng nhập gh", "node_modules", "backups"]) expect(text).toContain(part);
    expect(text).not.toContain("không có trên máy này");
  });

  it("thứ máy cũ không có, hoặc có mà không mang theo được, thì nói rõ", () => {
    const none = { files: 0, bytes: 0 };
    const text = packListing({ ...FULL, masterKey: "absent", claudeConfig: "absent", claudeSettings: "none", appLogs: none, serviceLogs: none, networkEnv: [] });
    expect(text.filter((l) => l.endsWith("không có trên máy này"))).toHaveLength(5);
    expect(text.join("\n")).toContain("không đặt biến nào");
    const broken = packListing({ ...FULL, masterKey: "invalid", claudeSettings: "missing" }).join("\n");
    expect(broken).toContain("phải nhập lại trên máy mới");
    expect(broken).toContain("không thấy file mà cấu hình trỏ tới");
  });

  it("formatSize", () => expect([0, 1, 1024 * 1024 - 1, 1536 * 1024].map(formatSize)).toEqual(["0 KB", "1 KB", "1024 KB", "1.5 MB"]));
});

describe("claudeSettingsFile, presentNetworkEnv (183)", () => {
  it.each([
    [["--model", "sonnet", "--settings", "C:\\s.json"], "C:\\s.json"],
    [["--settings=C:\\a.json", "--settings", "C:\\b.json"], "C:\\b.json"],
    [["--settings", '{"env":{}}'], null],
    [["--settings"], null],
    [[], null],
  ])("%j → %s", (args, expected) => expect(claudeSettingsFile(JSON.stringify({ args }))).toBe(expected));
  it("cấu hình hỏng → null", () => expect(["", "[]", "{", '{"args":"x"}'].map(claudeSettingsFile)).toEqual([null, null, null, null]));
  it("tên biến không phân biệt hoa thường, biến rỗng không tính", () => {
    expect(presentNetworkEnv({ https_proxy: "http://u:p@proxy", NO_PROXY: "", Path: "x" })).toEqual(["HTTPS_PROXY"]);
  });
});
