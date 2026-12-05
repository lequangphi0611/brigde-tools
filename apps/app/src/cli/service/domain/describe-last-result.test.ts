import { describe, expect, it } from "vitest";
import { describeLastResult } from "./describe-last-result.ts";

describe("describeLastResult", () => {
  it("mã của app và launcher", () => {
    expect(describeLastResult(0)).toBe("0x0:đã chạy xong");
    expect(describeLastResult(1)).toContain("0x1:app thoát mã 1");
    expect(describeLastResult(2)).toBe("0x2:lỗi cấu hình (xem service.log)");
    expect(describeLastResult(4)).toContain("0x4:không thấy node.exe, cài lại");
    expect(describeLastResult("3")).toBe("0x3:launcher không chạy được release (xem service.log)");
  });
  it("mã của Task Scheduler, kể cả dạng âm", () => {
    expect(describeLastResult(267009)).toBe("0x41301:vẫn đang chạy (quá hạn chờ)");
    expect(describeLastResult(0x41303)).toContain("0x41303:chưa chạy lần nào");
    expect(describeLastResult(-2147024894)).toBe("0x80070002:không tìm thấy file chạy (node.exe/script)");
    expect(describeLastResult("2147942402")).toContain("0x80070002:");
  });
  it("mã lạ và không đọc được", () => {
    expect(describeLastResult(77)).toBe("0x4d:mã lạ");
    expect(describeLastResult(null)).toBe("unknown:không đọc được");
    expect(describeLastResult("abc")).toBe("unknown:không đọc được");
  });

  it("đồng bộ với bảng của scripts/diagnose (trừ mã 1 cố ý khác, và 2/3 chỉ có ở đây)", async () => {
    const diagnose = "../../../../../../scripts/diagnose/checks.mjs";
    const { describeTaskResult } = (await import(/* @vite-ignore */ new URL(diagnose, import.meta.url).href)) as { describeTaskResult: (c: number) => string };
    for (const code of [0, 0x41301, 0x41303, 0x41306, 0x8007010b, 0x80070002, 0x80070005, 0x80070569]) {
      const theirs = describeTaskResult(code).split(": ").slice(1).join(": ");
      expect(describeLastResult(code).split(":").slice(1).join(":")).toBe(theirs);
    }
  });
});
