import { describe, expect, it } from "vitest";
import { tellingLine } from "./output-line.ts";
import { maskOutputLine } from "./secret-mask.ts";

const line = (t: string): string | undefined => tellingLine(t)?.line;
const masked = (t: string): string | null => {
  const l = tellingLine(t);
  return l === null ? null : maskOutputLine(l);
};

describe("tellingLine, maskOutputLine (201 AC-14)", () => {
  it("lấy dòng nói tới lỗi; không có thì dòng cuối có nghĩa; không in gì thì null", () => {
    expect(line("bắt đầu\nfatal: không mở được kho\nxong")).toBe("fatal: không mở được kho");
    expect(line("một\nhai\n-----\n    at x (y.js:1)")).toBe("hai");
    expect(line("\u001b[31merror\u001b[0m: hỏng")).toBe("error: hỏng");
    expect(line("^^^")).toBe("^^^");
    expect(line(" \n\t\n")).toBeUndefined();
  });

  it("chỉ giữ từ chung của câu lỗi và tên chương trình biết trước; chữ khác bị che, số thành N", () => {
    expect(masked("error: cannot load 'BIMAT ten khach' from /srv/BIMAT/a.json at https://bimat.vn/x")).toBe("error: cannot load […] from […] at […]");
    expect(masked("fatal: environment variable hoahongxanh is not set (482 913)")).toBe("fatal: environment variable […] is not set (N N)");
    expect(masked("docker: Error response from daemon: read-only file system.")).toBe("docker: Error response from daemon: read-only file system.");
    expect(masked("SyntaxError: Unexpected token '<', line 12")).toBe("SyntaxError: Unexpected token […] line N");
    expect(masked("エラー: 設定が読めません")).toBe("[…]");
    expect(masked("error: file2024 path_BIMAT Tr4u!Bo a1 (BIMAT")).toBe("error: […]");
  });

  it("từ khoá bí mật ở dòng bên cạnh thì cũng không giữ", () => {
    expect(masked("nhập mật khẩu:\nerror: hoahongxanh sai")).toBeNull();
    expect(masked("error: hoahongxanh sai\n(token của máy thử)")).toBeNull();
  });

  it("output rất dài không làm chậm", () => {
    const started = performance.now();
    for (const t of ["'", '"', "`", "a ", "error ", "\n", "\u001b[", "- "]) masked(t.repeat(500_000));
    expect(performance.now() - started).toBeLessThan(1_500);
  });
});
