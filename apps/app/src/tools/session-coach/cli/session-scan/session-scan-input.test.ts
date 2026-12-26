import { describe, expect, it } from "vitest";
import { parseSessionScanArgv } from "./session-scan-input.ts";

describe("tham số session-scan (200)", () => {
  it("mặc định 30 ngày, 15 phút; nhiều --path giữ thứ tự gõ", () => {
    expect(parseSessionScanArgv(["--", "--path", "b", "--path", "a"])).toEqual({ kind: "run", checkOnly: false, samples: false, signals: false, paths: ["b", "a"], days: 30, maxMinutes: 15 });
    expect(parseSessionScanArgv(["--check-path", "--path", "a", "--days", "7", "--max-minutes", "120"])).toEqual({ kind: "run", checkOnly: true, samples: false, signals: false, paths: ["a"], days: 7, maxMinutes: 120 });
    expect(parseSessionScanArgv(["--help"])).toEqual({ kind: "help" });
    expect(parseSessionScanArgv(["--signals", "--path", "a", "--samples"])).toMatchObject({ samples: true, signals: true, paths: ["a"] });
    expect(parseSessionScanArgv(["--delete-samples"])).toEqual({ kind: "delete" });
  });

  it.each([
    [[]],
    [["--path"]],
    [["--path", "--days"]],
    [["a"]],
    [["--path", "a", "--path", "a"]],
    [["--path", "1", "--path", "2", "--path", "3", "--path", "4", "--path", "5", "--path", "6"]],
    [["--path", "a", "--days", "0"]],
    [["--path", "a", "--days", "3651"]],
    [["--path", "a", "--days", "7", "--days", "8"]],
    [["--path", "a", "--max-minutes", "121"]],
    [["--path", "a", "--max-minutes", "1.5"]],
    [["--path", "a", "--la", "1"]],
    [["--check-path", "--check-path", "--path", "a"]],
    [["--samples"]],
    [["--samples", "--samples", "--path", "a"]],
    [["--check-path", "--samples", "--path", "a"]],
    [["--delete-samples", "--path", "a"]],
  ])("sai cách dùng %j", (argv) => expect(parseSessionScanArgv(argv)).toEqual({ kind: "usage" }));
});
