import { normalizeInstruction, parseInstruction } from "../domain/instruction.ts";
import {
  INSTRUCTION_REVIEW_OUTPUT_SCHEMA,
  instructionReviewPromptOf,
  parseInstructionReviewOutput,
  type InstructionFinding,
} from "../domain/instruction-review.ts";
import { parseProjectMappings, RULE_SET_LIMITS, type ProjectMappingInput, type RuleSetIssue } from "../domain/project-mapping.ts";
import type { InstructionReviewAi, InstructionReviewAiFailure, InstructionReviewCredentialReason } from "./instruction-review-ai.port.ts";

export interface ReviewInstructionCommand {
  /** Instruction thô của form hiện tại (kể cả chưa lưu); use case chuẩn hoá. */
  readonly instruction: string;
  /** Bảng ánh xạ thô của form hiện tại; kiểm bằng đúng luật lưu (`parseProjectMappings`). */
  readonly rows: readonly ProjectMappingInput[];
}

export type ReviewInstructionResult =
  | { readonly ok: true; readonly instruction: string; readonly findings: readonly InstructionFinding[]; readonly rewrite: string | null }
  | { readonly ok: false; readonly error: "instruction_empty" }
  | { readonly ok: false; readonly error: "invalid_rule_set"; readonly issues: readonly RuleSetIssue[] }
  | { readonly ok: false; readonly error: "ai_unavailable"; readonly reason: InstructionReviewCredentialReason }
  | { readonly ok: false; readonly error: "ai_failed"; readonly reason: Exclude<InstructionReviewAiFailure, InstructionReviewCredentialReason> };

export interface ReviewInstructionDeps {
  readonly ai: InstructionReviewAi;
  readonly log: (line: string) => void;
  /** Đồng hồ đo thời lượng cho dòng log (mặc định `performance.now`); test cài để dòng log ổn định. */
  readonly elapsedMs?: () => number;
}

const CREDENTIAL_REASONS: ReadonlySet<InstructionReviewAiFailure> = new Set<InstructionReviewCredentialReason>([
  "key_not_set",
  "key_needs_reentry",
  "base_url_not_set",
  "base_url_needs_reentry",
  "shared_key_off",
]);
const isCredentialReason = (r: InstructionReviewAiFailure): r is InstructionReviewCredentialReason => CREDENTIAL_REASONS.has(r);

/**
 * Xem lại instruction bằng AI (098 D-5), không trạng thái: (1) instruction rỗng sau chuẩn hoá → `instruction_empty`; (2) kiểm instruction +
 * bảng bằng đúng luật lưu (lỗi chung một danh sách, `instruction` trước `rows…`, như `SaveRuleSet`) → `invalid_rule_set`; hai bước này không
 * gọi AI, không ghi log; (3) dựng prompt, một lần gọi AI với `signal` của request; lý do key/base URL → `ai_unavailable`, lỗi khác →
 * `ai_failed`; (4) kiểm đầu ra bằng code → `ai_failed bad_output` hoặc kết quả (instruction đã chuẩn hoá = bản "Hiện tại").
 * Không đọc, không ghi bộ rule, không tạo phiên bản. (5) Một dòng `[worklog-ai] REVIEW` mỗi lần đã tới bước gọi AI: chỉ mã và số đếm (dòng log
 * đầu tiên của Logging Rules; không nội dung, không tên dự án, không ticket, không model, không token); (114, D-5) nối ` key=user|app` khi
 * lần gọi đã tới provider.
 */
export class ReviewInstruction {
  constructor(private readonly deps: ReviewInstructionDeps) {}

  async review(userId: number, command: ReviewInstructionCommand, options: { readonly signal?: AbortSignal } = {}): Promise<ReviewInstructionResult> {
    if (normalizeInstruction(command.instruction) === "") return { ok: false, error: "instruction_empty" };
    const issues: RuleSetIssue[] = [];
    const instruction = parseInstruction(command.instruction);
    if (!instruction.ok) issues.push({ path: "instruction", code: instruction.code });
    const parsed = parseProjectMappings(command.rows);
    if (!parsed.ok) issues.push(...parsed.issues);
    if (!instruction.ok || !parsed.ok) return { ok: false, error: "invalid_rule_set", issues: issues.slice(0, RULE_SET_LIMITS.issues) };

    const elapsed = this.deps.elapsedMs ?? (() => performance.now());
    const started = elapsed();
    const ms = (): number => Math.round(elapsed() - started);
    const prompt = instructionReviewPromptOf({ instruction: instruction.value, rows: parsed.rows });
    let result: Extract<ReviewInstructionResult, { readonly ok: true } | { readonly reason: string }>;
    let key = "";
    try {
      const call = await this.deps.ai.review(
        userId,
        { systemPrompt: prompt.systemPrompt, content: prompt.content, outputSchema: INSTRUCTION_REVIEW_OUTPUT_SCHEMA },
        options.signal ? { signal: options.signal } : {},
      );
      // (114, D-5) Nguồn key cuối dòng khi lần gọi đã tới provider.
      key = call.keySource === undefined ? "" : ` key=${call.keySource}`;
      if (!call.ok) {
        result = isCredentialReason(call.reason) ? { ok: false, error: "ai_unavailable", reason: call.reason } : { ok: false, error: "ai_failed", reason: call.reason };
      } else {
        const checked = parseInstructionReviewOutput(call.output, { instruction: instruction.value, rows: parsed.rows });
        result = checked.ok
          ? { ok: true, instruction: instruction.value, findings: checked.review.findings, rewrite: checked.review.rewrite }
          : { ok: false, error: "ai_failed", reason: "bad_output" };
      }
    } catch (error) {
      this.deps.log(`[worklog-ai] REVIEW user=${userId} failed=error ms=${ms()}${key}`);
      throw error;
    }
    if (result.ok) this.deps.log(`[worklog-ai] REVIEW user=${userId} findings=${result.findings.length} rewrite=${result.rewrite === null ? 0 : 1} ms=${ms()}${key}`);
    else this.deps.log(`[worklog-ai] REVIEW user=${userId} failed=${result.reason} ms=${ms()}${key}`);
    return result;
  }
}
