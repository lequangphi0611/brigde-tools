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
    // Mã thoát 0 không bị che thì tin mã thoát: chữ đỏ là của một test đang xanh in ra.
    ["pnpm test", "error TS2322 trong dữ liệu mẫu\nTests  3 passed (3)", false, "passed"],
    ["pnpm test", "Tests  0 failed | 3 passed", false, "passed"],
  ])("%s · %j · lỗi=%s → %s", (command, text, isError, outcome) => expect(judge(command, text, isError).outcome).toBe(outcome));

  // Vòng review 1: các câu output thật hay gặp làm tool tin nhầm.
  it.each([
    ["make verify 2>&1 | grep -E 'passed|failed'", "Tests  20 passed (20)", "unknown"],
    ["make verify 2>&1 | tail -30", " Test Files  3 passed (3)\nFound 3 errors.", "failed"],
    ["make verify 2>&1 | head -40", " Test Files  3 passed (3)", "unknown"],
    ["pytest -q | tail -3", "4 passed, 2 errors in 0.12s", "failed"],
    ["pnpm vitest run | tail", " Test Files  1 passed (1)\n Tests  3 passed (3)\n Errors  1 error", "failed"],
    ["pnpm vitest run | tail -4", " Tests  20 passed (20)", "unknown"],
    ["pnpm vitest run --coverage | tail", " Test Files  3 passed (3)\nERROR: Coverage for lines (70%) does not meet global threshold (80%)", "failed"],
    ["npx playwright test | tail", "  2 interrupted\n  3 did not run\n  5 passed (3s)", "failed"],
    ["npx playwright test | tail", "Running 5 tests using 2 workers\n\n  5 passed (3.2s)", "passed"],
    ["npx playwright test | tail -3", "    [chromium] › a.spec.ts:3:1 › đăng nhập\n  5 passed (3.2s)", "unknown"],
    ["go test ./... | tail", "ok  \texample.com/b\t0.01s", "unknown"],
    ["go test ./... | tail", "    --- FAIL: TestA (0.00s)", "failed"],
    ["cargo test | tail", "test result: ok. 4 passed; 0 failed\nerror: test failed, to rerun pass", "failed"],
    ["pnpm test; echo EXIT=$?", " Test Files  3 passed (3)\nEXIT=1", "failed"],
    ["pnpm test | tail -5; echo \"exit: $?\"", "xong\nexit: 0", "unknown"],
    ["pnpm test | tail", "✓ 2 failed login được chặn (1 ms)\n Test Files  3 passed (3)", "passed"],
    ["pnpm test | tail", "BUILD FAILED là chữ của một test\n Test Files  3 passed (3)", "unknown"],
    ["pnpm lint & pnpm test & wait", " Test Files  3 passed (3)", "unknown"],
    ["! pnpm test", "", "unknown"],
    ["git push 2>&1 | tail -3", "! [rejected]", "unknown"],
  ])("%s · %j → %s", (command, text, outcome) => expect(judge(command, text).outcome).toBe(outcome));

  it.each([
    ["pnpm test && git push", "Exit code 1\n Test Files  9 passed (9)\n ! [rejected]", "unknown"],
    ["pnpm install && pnpm test", "Exit code 1\nERR_PNPM_OUTDATED_LOCKFILE", "unknown"],
    ["pnpm install && pnpm test", "Exit code 1\n Tests  2 failed | 3 passed (5)", "failed"],
    ["pnpm test", "Exit code 143\nCommand timed out after 2m 0.0s", "unknown"],
    ["pnpm test", "Exit code 127\n/bin/bash: line 1: pnpm: command not found", "unknown"],
    ["cd nowhere && pnpm test", "Exit code 1\n/bin/bash: line 1: cd: nowhere: No such file or directory", "unknown"],
    ["pnpm test", "Exit code 137\n[Request interrupted by user for tool use]", "unknown"],
    ["pnpm typecheck", "Exit code 2\na.ts(1,1): error TS1", "failed"],
  ])("chuỗi đỏ chưa chắc lệnh kiểm đỏ: %s · %j → %s", (command, text, outcome) => expect(judge(command, text, true).outcome).toBe(outcome));

  // Vòng review 2.
  it.each([
    ["timeout 120 pnpm test", "Exit code 124\n RUN v3"],
    ["pnpm test", "Exit code 126\nx"],
    ["pnpm test", "Exit code 127\nx"],
    ["pnpm test", "Exit code 137\nKilled"],
    ["pnpm test", "Exit code 143\nCommand timed out after 2m 0.0s"],
    ["make verify", "Exit code 2\nmake: *** No rule to make target 'verify'.  Stop."],
    ["pnpm test", "Exit code 1\n ERR_PNPM_NO_SCRIPT  Missing script: test"],
    ["pnpm install && pnpm test", "Exit code 1\n ERR_PNPM_OUTDATED_LOCKFILE\n ELIFECYCLE  Command failed"],
    ["npm run lint", 'Exit code 1\nnpm error Missing script: "lint"'],
    ["pnpm test", 'Exit code 254\n ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL  Command "vitest" not found'],
    ["pnpm vitest run x.test.ts", "Exit code 1\nNo test files found, exiting with code 1"],
  ])("lệnh kiểm chưa chạy hay bị giết thì chưa rõ, và không phải một lần chạy: %s · %j", (command, text) => expect(judge(command, text, true)).toMatchObject({ outcome: "unknown", finished: false }));

  it.each([
    ["pnpm build && pnpm test && pnpm deploy:prod", "Exit code 1\n Test Files  3 passed (3)\n ELIFECYCLE  Command failed", true, "unknown"],
    ["make test && make deploy", "Exit code 2\nmake: *** [Makefile:9: deploy] Error 1", true, "unknown"],
    ["pnpm test && node deploy.js; echo exit: $?", " Test Files  3 passed (3)\nexit: 1", false, "unknown"],
    ["pnpm test && git push", "Exit code 1\n Test Files  3 passed (3)\nFound 2 errors in fixture\n ! [rejected]", true, "unknown"],
    ["pnpm lint && git push", "Exit code 1\n✖ 3 problems (3 errors, 0 warnings)", true, "failed"],
    ["make verify", "Exit code 2\nmake: *** [Makefile:5: verify] Error 2", true, "failed"],
    ["pnpm -r test", "Exit code 1\na: No test files found\n Tests  2 failed | 3 passed (5)", true, "failed"],
  ])("câu báo hỏng chung không đổ cho lệnh kiểm: %s · %j", (command, text, error, outcome) => expect(judge(command, text, error).outcome).toBe(outcome));

  it.each([
    ["pnpm test | tail", " Test Files  3 passed (3)\n ELIFECYCLE  Test failed.", "failed"],
    ["bun test | tail", 'error: script "test" exited with code 1', "failed"],
    ["yarn test | tail", " Test Files  3 passed (3)\nerror Command failed with exit code 1.", "failed"],
    ["npm test | tail", " Test Files  3 passed (3)", "unknown"],
    ["pytest -q | tail", "5 passed in 0.31s\nERROR: Coverage failure: total of 70 is less than fail-under=80", "failed"],
    ["npx vitest run --typecheck | tail", " Test Files  3 passed (3)\n Type Errors  2 errors", "failed"],
  ])("đỏ sau một dòng xanh: %s · %j → %s", (command, text, outcome) => expect(judge(command, text).outcome).toBe(outcome));

  it("hook chạy hộ: theo câu đánh dấu; chưa khai thì chưa rõ, không gọi là bị chặn", () => {
    expect(judge("make verify", hook("[đã chạy hộ] make verify: đạt"), true)).toEqual({ outcome: "passed", finished: true, byHook: true });
    expect(judge("make verify", hook("[đã chạy hộ] make verify: hỏng"), true)).toEqual({ outcome: "failed", finished: true, byHook: true });
    expect(judge("make verify", hook("không được chạy lệnh này"), true)).toEqual({ outcome: "blocked", finished: false, byHook: true });
    expect(judge("make verify", hook("không được chạy lệnh này"), true, [])).toEqual({ outcome: "unknown", finished: false, byHook: true });
  });

  it("thiếu quyền, sai tham số là bị chặn; user từ chối; bị ngắt là chưa rõ", () => {
    expect(judge("rm x", "Claude requested permissions to use Bash, but you haven't granted it yet.", true).outcome).toBe("blocked");
    expect(judge("rm x", "InputValidationError: x", true).outcome).toBe("blocked");
    expect(judge("rm x", "The user doesn't want to proceed with this tool use.", true).outcome).toBe("refused");
    expect(judge("rm x", "Cancelled: parallel tool call Bash errored", true).outcome).toBe("unknown");
  });
});
