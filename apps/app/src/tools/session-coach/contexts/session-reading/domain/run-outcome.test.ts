import { describe, expect, it } from "vitest";
import { judgeRun } from "./run-outcome.ts";
import { PrivateNames, workCommandOf } from "./work-command.ts";

const RULES = [{ marker: "[đã chạy hộ]", passed: ["đạt"], failed: ["hỏng"] }];
const judge = (command: string, text: string, isError = false, rules = RULES) => judgeRun({ isError, text }, "bash", workCommandOf(command, "bash", new PrivateNames()), rules);
const hook = (text: string): string => `PreToolUse:Bash hook error: [x]: ${text}`;

describe("judgeRun (211 AC-3)", () => {
  it.each([
    ["pnpm test", "Tests  12 passed (12)", false, "passed"],
    ["pnpm lint", "", false, "passed"],
    ["pnpm test", "Exit code 1\nTests  1 failed", true, "failed"],
    ["git push", "Exit code 1\nrejected", true, "failed"],
    // Mã thoát bị che.
    ["pnpm test 2>&1 | tail -5", " Tests  2 failed | 10 passed (12)", false, "failed"],
    ["pnpm test 2>&1 | tail -5", " Test Files  3 passed (3)\n      Tests  10 passed (10)", false, "passed"],
    ["pnpm test 2>&1 | tail -5", "  \u001b[31m2 failed\u001b[0m\n  10 passed (3s)", false, "failed"],
    ["pnpm typecheck | tail -5", "a.ts(1,2): error TS2322: x", false, "failed"],
    ["pnpm typecheck | tail -5", "xong", false, "unknown"],
    ["pytest -q | tail -3", "===== 3 passed, 1 warning in 0.2s =====", false, "passed"],
    ["./gradlew test | tail", "BUILD FAILED in 3s", false, "failed"],
    ["pnpm test | grep FAIL", "Exit code 1", true, "unknown"],
    ["pnpm lint; pnpm test", "Tests  3 passed (3)", false, "unknown"],
    // Nói đỏ mà mã thoát 0 không bị che: hai nguồn tin trái nhau.
    ["pnpm test", "Tests  1 failed", false, "unknown"],
    ["pnpm test", "Tests  0 failed | 3 passed", false, "passed"],
  ])("%s · %j · lỗi=%s → %s", (command, text, isError, outcome) => expect(judge(command, text, isError).outcome).toBe(outcome));

  it("hook chạy hộ: theo câu đánh dấu; chưa khai thì chưa rõ, không gọi là bị chặn", () => {
    expect(judge("make verify", hook("[đã chạy hộ] make verify: đạt"), true)).toEqual({ outcome: "passed", byHook: true });
    expect(judge("make verify", hook("[đã chạy hộ] make verify: hỏng"), true)).toEqual({ outcome: "failed", byHook: true });
    expect(judge("make verify", hook("không được chạy lệnh này"), true)).toEqual({ outcome: "blocked", byHook: true });
    expect(judge("make verify", hook("không được chạy lệnh này"), true, [])).toEqual({ outcome: "unknown", byHook: true });
  });

  it("thiếu quyền, sai tham số là bị chặn; user từ chối; bị ngắt là chưa rõ", () => {
    expect(judge("rm x", "Claude requested permissions to use Bash, but you haven't granted it yet.", true).outcome).toBe("blocked");
    expect(judge("rm x", "InputValidationError: x", true).outcome).toBe("blocked");
    expect(judge("rm x", "The user doesn't want to proceed with this tool use.", true).outcome).toBe("refused");
    expect(judge("rm x", "Cancelled: parallel tool call Bash errored", true).outcome).toBe("unknown");
  });
});
