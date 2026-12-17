import { describe, expect, it } from "vitest";
import { errorHint, hintSegments } from "./error-hint.ts";

describe("errorHint (121)", () => {
  it("chỉ output_too_large và timeout có câu hướng dẫn", () => {
    expect(errorHint("output_too_large")).toContain("translator.maxOutputTokens");
    expect(errorHint("output_too_large")).toContain("config.json");
    expect(errorHint("timeout")).toContain("translator.timeoutSeconds");
    expect(errorHint("timeout")?.replaceAll("`", "")).toContain("timeoutSeconds trong file cấu hình Claude CLI");
    for (const c of ["input_too_large", "process_failed", "bad_output", "not_configured", "internal", "constructor", null]) expect(errorHint(c)).toBeNull();
  });
  it("hintSegments tách mã trong backtick", () => {
    expect(hintSegments("Tăng `a.b` ở `c`.")).toEqual([
      { text: "Tăng ", code: false }, { text: "a.b", code: true }, { text: " ở ", code: false }, { text: "c", code: true }, { text: ".", code: false },
    ]);
    expect(hintSegments("lẻ ` backtick")).toEqual([{ text: "lẻ ` backtick", code: false }]);
  });
});
