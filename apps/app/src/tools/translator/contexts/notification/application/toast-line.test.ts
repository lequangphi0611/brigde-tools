import { describe, expect, it } from "vitest";
import { formatToastFailLine, formatToastOkLine, formatToastStartLine, formatToastStorageLine } from "./toast-line.ts";

describe("AC-18 dòng [toast] chỉ mã và số", () => {
  it("đúng mẫu", () => {
    expect(formatToastStartLine({ pending: 1, interrupted: 2 })).toBe("[toast] START pending=1 interrupted=2");
    expect(formatToastOkLine({ kind: "new_issue", ms: 123.6 })).toBe("[toast] OK kind=new_issue ms=124");
    expect(formatToastFailLine({ kind: "new_issue", reason: "timeout" })).toBe("[toast] FAIL kind=new_issue reason=timeout");
    expect(formatToastFailLine({ kind: "new_issue", reason: "process_failed", exitCode: 1 })).toBe("[toast] FAIL kind=new_issue reason=process_failed code=1");
    expect(formatToastFailLine({ kind: "new_issue", reason: "content_missing", exitCode: 1 })).toBe("[toast] FAIL kind=new_issue reason=content_missing");
    expect(formatToastStorageLine({})).toBe("[toast] FAIL storage");
    expect(formatToastStorageLine({ sqliteCode: 5 })).toBe("[toast] FAIL storage sqlite=5");
  });
  it("mọi mã lỗi cho ra dòng khớp mẫu, không có ký tự lạ", () => {
    const pattern = /^\[toast\] FAIL kind=new_issue reason=(unsupported_platform|not_found|timeout|process_failed|bad_toast|content_missing|interrupted|internal)( code=\d+)?$/;
    for (const reason of ["unsupported_platform", "not_found", "timeout", "process_failed", "bad_toast", "content_missing", "interrupted", "internal"] as const) {
      expect(formatToastFailLine({ kind: "new_issue", reason, exitCode: 3 })).toMatch(pattern);
    }
  });
});
