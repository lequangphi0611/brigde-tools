import { describe, expect, it } from "vitest";
import { describeLastResult } from "./describe-last-result.ts";
import { pnpmCommand } from "./pnpm-command.ts";

describe("pnpmCommand trên macOS (AC-6)", () => {
  it.each(["/x/pnpm.cjs", "/x/pnpm.mjs", "/x/pnpm.js"])("%s chạy bằng node", (p) => {
    expect(pnpmCommand(p, "darwin")).toEqual({ viaNode: true });
  });
  it("file chạy không đuôi (standalone) chạy thẳng, kể cả khi thư mục có dấu chấm", () => {
    expect(pnpmCommand("/Users/an/Library/pnpm/pnpm", "darwin")).toEqual({ viaNode: false });
    expect(pnpmCommand("/Users/an/.local/share/pnpm/.tools/9.0.0/pnpm", "darwin")).toEqual({ viaNode: false });
  });
  it("rỗng, tương đối, đuôi lạ -> null", () => {
    for (const v of [undefined, "", "pnpm", "/x/pnpm.cmd", "/x/pnpm.sh", "/x/"]) expect(pnpmCommand(v, "darwin")).toBeNull();
  });
  it("Windows (và mặc định) không nhận file không đuôi", () => {
    expect(pnpmCommand("C:\\x\\pnpm", "win32")).toBeNull();
    expect(pnpmCommand("/x/pnpm")).toBeNull();
  });
});

describe("describeLastResult trên macOS", () => {
  it("bảng riêng: 0x4e là launchd không chạy được node", () => {
    expect(describeLastResult(78, "darwin")).toBe("0x4e:launchd không chạy được node (đường dẫn node đã đổi): cài lại");
    expect(describeLastResult(2, "darwin")).toBe("0x2:lỗi cấu hình (xem service.log)");
    expect(describeLastResult(4, "darwin")).toBe("0x4:mã lạ");
    expect(describeLastResult(null, "darwin")).toBe("unknown:không đọc được");
  });
  it("bảng Windows không đổi", () => {
    expect(describeLastResult(78)).toBe("0x4e:mã lạ");
    expect(describeLastResult(4, "win32")).toContain("node.exe");
  });
});
