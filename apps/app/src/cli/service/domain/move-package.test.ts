import { describe, expect, it } from "vitest";
import { isPartName, logPartName, MOVE_KDF, parseManifest, parseOrigin, partTarget, serializeManifest, serializeOrigin, type MoveManifest } from "./move-package.ts";

const MANIFEST: MoveManifest = {
  name: "bridge-tools-move-20270102-030405",
  packageId: "0123456789abcdef0123456789abcdef",
  createdAt: "2027-01-02T03:04:05.000Z",
  appVersion: "20261224-101500",
  commit: "abc1234",
  salt: new Uint8Array(16).fill(7),
  parts: ["origin.json", "app.db", "config.json", "service.json"].map((name, i) => ({ name, size: i })),
};
const edited = (change: (raw: Record<string, any>) => void): string => {
  const raw = JSON.parse(serializeManifest(MANIFEST)) as Record<string, any>;
  change(raw);
  return JSON.stringify(raw);
};

describe("bản kê gói chuyển máy (180, AC-4, AC-5)", () => {
  it("ghi rồi đọc lại đúng như cũ, kể cả commit null", () => {
    expect(parseManifest(serializeManifest(MANIFEST))).toEqual(MANIFEST);
    expect(parseManifest(serializeManifest({ ...MANIFEST, commit: null }))).toEqual({ ...MANIFEST, commit: null });
  });

  it.each<[string, (raw: Record<string, any>) => void]>([
    ["phiên bản định dạng khác", (r) => (r["format"] = 2)],
    ["scrypt yếu hơn", (r) => (r["kdf"].N = 1024)],
    ["scrypt nặng hơn", (r) => (r["kdf"].N = MOVE_KDF.N * 64)],
    ["r khác", (r) => (r["kdf"].r = 1)],
    ["thuật toán suy khoá khác", (r) => (r["kdf"].name = "pbkdf2")],
    ["muối ngắn", (r) => (r["kdf"].salt = "AAAA")],
    ["thiếu kdf", (r) => delete r["kdf"]],
    ["tên gói có đường dẫn", (r) => (r["name"] = "../x")],
    ["mã gói sai dạng", (r) => (r["packageId"] = "x")],
    ["commit sai dạng", (r) => (r["commit"] = "--dir=/x")],
    ["giờ tạo sai", (r) => (r["createdAt"] = "hôm qua")],
    ["thiếu app.db", (r) => (r["parts"] = r["parts"].filter((p: { name: string }) => p.name !== "app.db"))],
    ["phần trùng", (r) => r["parts"].push({ name: "app.db", size: 1 })],
    ["phần lạ", (r) => r["parts"].push({ name: "../../.zshrc", size: 1 })],
    ["phần check trong danh sách", (r) => r["parts"].push({ name: "check", size: 32 })],
    ["cỡ âm", (r) => (r["parts"][0].size = -1)],
    ["cỡ không nguyên", (r) => (r["parts"][0].size = 1.5)],
    ["parts không phải mảng", (r) => (r["parts"] = {})],
  ])("%s: không nhận", (_n, change) => {
    expect(parseManifest(edited(change))).toBeNull();
  });

  it("không phải JSON: không nhận", () => {
    for (const text of ["", "{", "[]", "null"]) expect(parseManifest(text)).toBeNull();
  });
});

describe("tên phần và chỗ ghi (180, AC-3, AC-5)", () => {
  it("log đúng mẫu mới thành phần của gói", () => {
    expect(logPartName("app", "app.log")).toBe("app-log.app.log");
    expect(logPartName("app", "app.4.log")).toBe("app-log.app.4.log");
    expect(logPartName("service", "service.log.1")).toBe("service-log.service.log.1");
    expect(logPartName("service", "install.log")).toBe("service-log.install.log");
    for (const name of ["app.log.bak", "../app.log", "service.log", "app.log\n", "APP.LOG"]) expect(logPartName("app", name)).toBeNull();
  });

  it("chỗ ghi lấy từ bảng cố định, tên lạ thì không có chỗ ghi", () => {
    const name = MANIFEST.name;
    expect(partTarget("app.db", name)).toBe("app.db");
    expect(partTarget("ai-master.key", name)).toBe("secrets/ai-master.key");
    expect(partTarget("app-log.app.1.log", name)).toBe(`logs-old/${name}/app/app.1.log`);
    expect(partTarget("service-log.service.log", name)).toBe(`logs-old/${name}/service/service.log`);
    for (const part of ["config.json", "service.json", "claude-cli.json", "origin.json"]) expect(partTarget(part, name)).toBeNull();
    for (const part of ["app-log.../../x", "service-log./etc/passwd", "app-log.", "constructor"]) {
      expect(isPartName(part)).toBe(false);
      expect(partTarget(part, name)).toBeNull();
    }
  });
});

describe("origin.json", () => {
  it("ghi rồi đọc lại; tên biến ngoài danh sách hoặc mã khoá sai dạng thì không nhận", () => {
    for (const origin of [{ masterKeyId: "0a1b2c3d", networkEnv: ["HTTPS_PROXY"] }, { masterKeyId: null, networkEnv: [] }]) expect(parseOrigin(serializeOrigin(origin))).toEqual(origin);
    for (const bad of ['{"masterKeyId":null}', '{"masterKeyId":"x","networkEnv":[]}', '{"masterKeyId":null,"networkEnv":["GH_TOKEN"]}', "[]"]) expect(parseOrigin(bad)).toBeNull();
  });
});
