import { describe, expect, it } from "vitest";
import { hookResultOf, refusalOf, type HookOutcome, type HookRunRule } from "./tool-refusal.ts";

const hookOutcomeOf = (text: string, rules: readonly HookRunRule[]): HookOutcome => hookResultOf(text, rules).outcome;

const reason = (t: string): string => {
  const r = refusalOf(t);
  return r.detail === null ? r.reason : `${r.reason}:${r.detail}`;
};

describe("refusalOf (201 AC-13)", () => {
  it.each([
    ["PreToolUse:Bash hook error: [/w/hooks/guard.sh]: Không push thẳng lên main", "hook"],
    ["PreToolUse:PowerShell hook error: Không push thẳng lên main", "hook"],
    ["Error: PreToolUse:Bash hook error: [node x.mjs]: requires approval", "hook"],
    ["Hook PreToolUse:Bash denied this tool", "hook"],
    ["Command blocked by the team's hook", "hook"],
    ["<tool_use_error>InputValidationError: Bash failed due to the following issue:\nThe required parameter `command` is missing</tool_use_error>", "invalid_input:missing"],
    ["<tool_use_error>InputValidationError: Bash failed due to the following issue:\nAn unexpected parameter `cmd` was provided</tool_use_error>", "invalid_input:unexpected"],
    ["<tool_use_error>InputValidationError: Bash failed due to the following issue:\nThe parameter `timeout` type is expected as `number` but provided as `string`</tool_use_error>", "invalid_input:wrong_type"],
    ["<tool_use_error>Blocked: sleep 60 followed by something</tool_use_error>", "invalid_input:rejected"],
    ["<tool_use_error>Cancelled: parallel tool call Bash(x) errored</tool_use_error>", "cancelled"],
    ["This command requires approval", "permission"],
    ["Claude requested permissions to use Bash, but you haven't granted it yet.", "permission"],
    ["Permission to use Bash with command x has been denied.", "permission"],
    ["Permission for this action was denied by the Claude Code auto mode classifier. Reason: x", "permission"],
    ["The user doesn't want to proceed with this tool use. The tool use was rejected (eg. …)", "user_refused"],
    ["Something new", "other"],
    ["", "other"],
    // Chỉ dòng đầu là câu của Claude Code; phần sau có thể chép lại lệnh.
    ["Something new\necho 'requires approval'", "other"],
  ])("%s → %s", (text, expected) => expect(reason(text)).toBe(expected));

  it("bỏ phần mở đầu và lệnh của hook, kể cả lệnh có ngoặc vuông; giữ ngoặc của chính câu hook", () => {
    expect(refusalOf("PreToolUse:Bash hook error: [/w/a [cũ]/h.sh]: [đã chạy hộ] make x: đạt").text).toBe("[đã chạy hộ] make x: đạt");
    expect(refusalOf("PreToolUse:Bash hook error: [đã chạy hộ] make x: đạt").text).toBe("[đã chạy hộ] make x: đạt");
  });

  it("câu trả về không bị cắt; lệnh của hook có ngoặc lồng hai tầng cũng bỏ được", () => {
    const long = `[đã chạy hộ] make x: hỏng\n${"dòng\n".repeat(5_000)}cuối`;
    expect(refusalOf(`PreToolUse:Bash hook error: [/w/h.sh]: ${long}`).text).toBe(long);
    expect(refusalOf("PreToolUse:Bash hook error: [if [[ -f a ]]; then b; fi]: xong").text).toBe("xong");
  });

  it("output rất dài không làm chậm", () => {
    const started = performance.now();
    for (const t of ["[", "[]", "PreToolUse:Bash hook error: [", " ", "a ", "hook "]) {
      refusalOf(t.repeat(200_000));
      refusalOf(`PreToolUse:Bash hook error: [${t.repeat(200_000)}`);
    }
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});

describe("hookResultOf (201 AC-13)", () => {
  const RULE: HookRunRule = { marker: "[Đã chạy hộ]", passed: ["đạt"], failed: ["hỏng", "không đạt"] };

  it.each([
    ["[đã chạy hộ] make x: đạt\noutput nói hỏng", "passed"],
    ["[đã chạy hộ] make x: hỏng (mã 2)\nđạt", "failed"],
    ["［Đã  chạy hộ］ make x： ĐẠT", "passed"],
    ["\n\n  cảnh báo\n[đã chạy hộ] make x: hỏng", "failed"],
    ["[đã chạy hộ] make x: không đạt", "failed"],
    ["[đã chạy hộ] make x\nđạt", "unclear"],
    ["Thư mục tạm đang khoá, thử lại sau", "blocked"],
    ["1\n2\n3\n[đã chạy hộ] make x: đạt", "blocked"],
  ])("%j → %s", (text, expected) => expect(hookOutcomeOf(text, [RULE])).toBe(expected));

  it("từ Latinh phải đứng riêng, vì tên lệnh nằm giữa câu đánh dấu và kết quả", () => {
    const rule: HookRunRule = { marker: "[ran]", passed: ["ok", "pass", "success", "(+)"], failed: ["failed", "ng"] };
    const of = (t: string) => hookOutcomeOf(t, [rule]);
    expect(["[ran] make token-check: failed", "[ran] make check-passwords: failed", "[ran] make staging: success", "[ran] make ok-target: failed", "[ran] make x: OK", "[ran] make x (+)", "[ran] make x: passed", "[ran] x \u001b[31mfailed\u001b[0m", "[ran] x ---ok---"].map(of)).toEqual(["failed", "failed", "passed", "failed", "passed", "passed", "unclear", "failed", "passed"]);
  });

  it("trả đúng dòng có câu đánh dấu và phần sau nó", () => {
    expect(hookResultOf("chờ lượt\n[đã chạy hộ] x: hỏng\n\nlỗi thật\n", [RULE])).toEqual({ outcome: "failed", line: "[đã chạy hộ] x: hỏng", rest: "\n\nlỗi thật\n" });
    expect(hookResultOf("\nmột\nhai", [])).toEqual({ outcome: "unsorted", line: "một", rest: "\nhai" });
    expect(hookResultOf("", [RULE])).toEqual({ outcome: "blocked", line: "", rest: "" });
  });

  it("chưa khai câu đánh dấu thì không bao giờ gọi là bị chặn", () => expect(hookOutcomeOf("Không push thẳng", [])).toBe("unsorted"));

  it("nhiều hook: hook nào nhận ra câu của mình thì quyết", () => {
    expect(hookOutcomeOf("(auto) lint ok", [RULE, { marker: "(auto)", passed: ["ok"], failed: ["ng"] }])).toBe("passed");
  });
});
