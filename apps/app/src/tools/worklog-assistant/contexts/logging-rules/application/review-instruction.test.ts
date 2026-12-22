import { describe, expect, it } from "vitest";
import { INSTRUCTION_REVIEW_OUTPUT_SCHEMA, INSTRUCTION_REVIEW_SYSTEM_PROMPT } from "../domain/instruction-review.ts";
import type { ProjectMappingInput } from "../domain/project-mapping.ts";
import type { InstructionReviewAi, InstructionReviewAiCall, InstructionReviewAiRequest } from "./instruction-review-ai.port.ts";
import { ReviewInstruction } from "./review-instruction.ts";

// 098 AC-9: use case với port AI giả viết trong test (không @app/ai-core), không repository.

const MAI = 2;
const RULES_INPUT: ProjectMappingInput[] = [
  {
    project: "  Sao Mai  ",
    kind: "B",
    defaultLogTicket: "smlog-1",
    workTypeTickets: [{ workType: "họp", ticket: "smlog-2" }],
    signals: { jiraPrefixes: ["sm"], repos: ["sao-mai/web"], keywords: ["sao mai", "", "sao mai"] },
    referencePatterns: ["https://ghes.e2e.test/sao-mai/{ten}/issues/{so}", "sao-mai/{tên}#{số}"],
  },
  { project: "Core API", kind: "A", defaultLogTicket: "", workTypeTickets: [], signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] }, referencePatterns: ["CORE-{số}"] },
];
const INSTR_INPUT = "  Comment: [{ticket}] mô tả ngắn\n\nHọp: log vào ticket họp, làm tròn 15 phút  \n";
const INSTR_V = "Comment: [{ticket}] mô tả ngắn\n\nHọp: log vào ticket họp, làm tròn 15 phút";
const REWRITE_V = "Comment: [{ticket}] mô tả ngắn\n\nHọp: log vào ticket họp của dự án; làm tròn lên bội số 15 phút.";
const REVIEW_OK = {
  findings: [
    { kind: "vague", text: "\"làm tròn 15 phút\" chưa rõ.", project: null },
    { kind: "table_gap", text: "Dự án này chưa có ticket họp.", project: "core api" },
  ],
  rewrite: `  ${REWRITE_V}\n`,
};

class ScriptedAi implements InstructionReviewAi {
  readonly calls: Array<{ userId: number; request: InstructionReviewAiRequest; signal: AbortSignal | undefined }> = [];
  constructor(private readonly answer: (signal: AbortSignal | undefined) => InstructionReviewAiCall | Promise<InstructionReviewAiCall>) {}
  async review(userId: number, request: InstructionReviewAiRequest, options: { readonly signal?: AbortSignal }): Promise<InstructionReviewAiCall> {
    this.calls.push({ userId, request, signal: options.signal });
    return this.answer(options.signal);
  }
}

function setup(answer: (signal: AbortSignal | undefined) => InstructionReviewAiCall | Promise<InstructionReviewAiCall>) {
  const ai = new ScriptedAi(answer);
  const lines: string[] = [];
  let t = 1000;
  const useCase = new ReviewInstruction({ ai, log: (l) => void lines.push(l), elapsedMs: () => (t += 21) });
  return { ai, lines, useCase };
}

describe("098 AC-9 ReviewInstruction: chặn trước khi gọi AI", () => {
  it.each([[""], ["   \n\t  "], ["\r\n"]])("instruction rỗng sau chuẩn hoá (%j) → instruction_empty; không gọi AI, không log", async (instruction) => {
    const { ai, lines, useCase } = setup(() => ({ ok: true, output: REVIEW_OK, model: "m", keySource: "user" }));
    expect(await useCase.review(MAI, { instruction, rows: RULES_INPUT })).toEqual({ ok: false, error: "instruction_empty" });
    expect(ai.calls).toHaveLength(0);
    expect(lines).toEqual([]);
  });

  it("instruction rỗng được báo trước cả khi bảng sai", async () => {
    const { useCase } = setup(() => ({ ok: true, output: REVIEW_OK, model: "m", keySource: "user" }));
    expect(await useCase.review(MAI, { instruction: "  ", rows: [{ ...RULES_INPUT[0]!, project: "" }] })).toEqual({ ok: false, error: "instruction_empty" });
  });

  it("bảng / instruction sai → invalid_rule_set, issues cùng thứ tự SaveRuleSet (instruction trước rows…); không gọi AI, không log", async () => {
    const { ai, lines, useCase } = setup(() => ({ ok: true, output: REVIEW_OK, model: "m", keySource: "user" }));
    const rows = [{ ...RULES_INPUT[0]!, project: "" }, { ...RULES_INPUT[1]!, defaultLogTicket: "x y" }];
    expect(await useCase.review(MAI, { instruction: "x".repeat(4001), rows })).toEqual({
      ok: false,
      error: "invalid_rule_set",
      issues: [
        { path: "instruction", code: "too_long" },
        { path: "rows.0.project", code: "required" },
        { path: "rows.1.defaultLogTicket", code: "invalid_ticket" },
      ],
    });
    expect(await useCase.review(MAI, { instruction: "a\u0007b", rows: [] })).toEqual({ ok: false, error: "invalid_rule_set", issues: [{ path: "instruction", code: "invalid_text" }] });
    expect(ai.calls).toHaveLength(0);
    expect(lines).toEqual([]);
  });
});

describe("098 AC-9 ReviewInstruction: gọi AI", () => {
  it("một lần gọi với prompt, schema, signal; kết quả = instruction chuẩn hoá + vấn đề + bản viết lại; dòng log chỉ mã/số", async () => {
    const { ai, lines, useCase } = setup(() => ({ ok: true, output: REVIEW_OK, model: "claude-mai", keySource: "user" }));
    const ctl = new AbortController();
    const r = await useCase.review(MAI, { instruction: INSTR_INPUT, rows: RULES_INPUT }, { signal: ctl.signal });
    expect(r).toEqual({
      ok: true,
      instruction: INSTR_V,
      findings: [
        { kind: "vague", text: "\"làm tròn 15 phút\" chưa rõ.", project: null },
        { kind: "table_gap", text: "Dự án này chưa có ticket họp.", project: "Core API" },
      ],
      rewrite: REWRITE_V,
    });
    expect(ai.calls).toHaveLength(1);
    const call = ai.calls[0]!;
    expect(call.userId).toBe(MAI);
    expect(call.signal).toBe(ctl.signal);
    expect(call.request.systemPrompt).toBe(INSTRUCTION_REVIEW_SYSTEM_PROMPT);
    expect(call.request.outputSchema).toBe(INSTRUCTION_REVIEW_OUTPUT_SCHEMA);
    expect(JSON.parse(call.request.content)).toMatchObject({ instruction: INSTR_V, rows: [{ project: "Sao Mai" }, { project: "Core API" }] });
    expect(lines).toEqual([`[worklog-ai] REVIEW user=${MAI} findings=2 rewrite=1 ms=21 key=user`]);
  });

  it("không bản viết lại → rewrite=0 trong dòng log", async () => {
    const { lines, useCase } = setup(() => ({ ok: true, output: { findings: [], rewrite: `  ${INSTR_V}` }, model: null, keySource: "user" }));
    expect(await useCase.review(MAI, { instruction: INSTR_INPUT, rows: [] })).toEqual({ ok: true, instruction: INSTR_V, findings: [], rewrite: null });
    expect(lines).toEqual([`[worklog-ai] REVIEW user=${MAI} findings=0 rewrite=0 ms=21 key=user`]);
  });

  it.each(["key_not_set", "key_needs_reentry", "base_url_not_set", "base_url_needs_reentry", "shared_key_off"] as const)("%s → ai_unavailable (115: kể cả shared_key_off)", async (reason) => {
    const { lines, useCase } = setup(() => ({ ok: false, reason }));
    expect(await useCase.review(MAI, { instruction: INSTR_INPUT, rows: RULES_INPUT })).toEqual({ ok: false, error: "ai_unavailable", reason });
    expect(lines).toEqual([`[worklog-ai] REVIEW user=${MAI} failed=${reason} ms=21`]);
  });

  it.each(["timeout", "key_rejected", "access_denied", "rate_limited", "unreachable", "bad_output", "failed", "aborted"] as const)("%s → ai_failed", async (reason) => {
    const { lines, useCase } = setup(() => ({ ok: false, reason }));
    expect(await useCase.review(MAI, { instruction: INSTR_INPUT, rows: RULES_INPUT })).toEqual({ ok: false, error: "ai_failed", reason });
    expect(lines).toEqual([`[worklog-ai] REVIEW user=${MAI} failed=${reason} ms=21`]);
  });

  it("114 AC-12: dòng REVIEW nối key=<nguồn key> khi lần gọi đã tới provider (thành công hoặc lỗi gọi)", async () => {
    const ok = setup(() => ({ ok: true, output: REVIEW_OK, model: "app-m", keySource: "app" }));
    await ok.useCase.review(MAI, { instruction: INSTR_INPUT, rows: RULES_INPUT });
    expect(ok.lines).toEqual([`[worklog-ai] REVIEW user=${MAI} findings=2 rewrite=1 ms=21 key=app`]);
    const failed = setup(() => ({ ok: false, reason: "failed", keySource: "app" }));
    expect(await failed.useCase.review(MAI, { instruction: INSTR_INPUT, rows: RULES_INPUT })).toEqual({ ok: false, error: "ai_failed", reason: "failed" });
    expect(failed.lines).toEqual([`[worklog-ai] REVIEW user=${MAI} failed=failed ms=21 key=app`]);
    const rejected = setup(() => ({ ok: false, reason: "key_rejected", keySource: "user" }));
    await rejected.useCase.review(MAI, { instruction: INSTR_INPUT, rows: RULES_INPUT });
    expect(rejected.lines).toEqual([`[worklog-ai] REVIEW user=${MAI} failed=key_rejected ms=21 key=user`]);
    expect([...ok.lines, ...failed.lines].join("\n")).not.toMatch(/app-m/);
  });

  it("đầu ra sai (hình dạng, bản viết lại 4001 ký tự) → ai_failed bad_output", async () => {
    for (const output of [{ findings: "x" }, { findings: [], rewrite: "x".repeat(4001) }]) {
      const { lines, useCase } = setup(() => ({ ok: true, output, model: "m", keySource: "user" }));
      expect(await useCase.review(MAI, { instruction: INSTR_INPUT, rows: RULES_INPUT })).toEqual({ ok: false, error: "ai_failed", reason: "bad_output" });
      expect(lines).toEqual([`[worklog-ai] REVIEW user=${MAI} failed=bad_output ms=21 key=user`]);
    }
  });

  it("signal huỷ → aborted (port trả aborted khi signal đã huỷ)", async () => {
    const { useCase } = setup((signal) => (signal?.aborted === true ? { ok: false, reason: "aborted" } : { ok: true, output: REVIEW_OK, model: "m", keySource: "user" }));
    const ctl = new AbortController();
    ctl.abort();
    expect(await useCase.review(MAI, { instruction: INSTR_INPUT, rows: RULES_INPUT }, { signal: ctl.signal })).toEqual({ ok: false, error: "ai_failed", reason: "aborted" });
  });

  it("port ném (ngoài dự kiến) → dòng log failed=error rồi ném tiếp", async () => {
    const { lines, useCase } = setup(() => Promise.reject(new Error("boom")));
    await expect(useCase.review(MAI, { instruction: INSTR_INPUT, rows: RULES_INPUT })).rejects.toThrow("boom");
    expect(lines).toEqual([`[worklog-ai] REVIEW user=${MAI} failed=error ms=21`]);
  });

  it("dòng log không chứa instruction, tên dự án, ticket, model", async () => {
    const { lines, useCase } = setup(() => ({ ok: true, output: REVIEW_OK, model: "claude-mai-secret-model", keySource: "user" }));
    await useCase.review(MAI, { instruction: INSTR_INPUT, rows: RULES_INPUT });
    const all = lines.join("\n");
    expect(all).not.toMatch(/Comment|Họp|Sao Mai|Core API|SMLOG|CORE|claude-mai/);
  });
});
