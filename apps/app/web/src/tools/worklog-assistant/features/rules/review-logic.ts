import type { InstructionFindingKind, InstructionReviewOutcome, ReviewErrorReason, ReviewNoticeReason } from "./api.ts";
import { normalizeInstruction } from "./instruction.ts";
import { reviewCopy } from "./rules-copy.ts";

/**
 * Logic thuần của hộp thoại "Cải thiện instruction bằng AI" (098 D-7, mục UI): nút bật khi nào, view theo response, giá trị "Dùng bản này".
 * Hộp chỉ đề xuất: không có gì được lưu; "Dùng bản này" chỉ đổi ô Instruction của form (`rulesReducer` action `use_proposal`).
 */

/** Nút cải thiện bật khi instruction (bản chép web của luật chuẩn hoá) khác rỗng. */
export const canImprove = (instruction: string): boolean => normalizeInstruction(instruction) !== "";

/** "Dùng bản này" bật khi đề xuất (sau chuẩn hoá) khác rỗng: tránh xoá trắng ô Instruction bằng một cú bấm. */
export const canUseProposal = (proposal: string): boolean => normalizeInstruction(proposal) !== "";

/** Giá trị ô Instruction sau "Dùng bản này". */
export const proposalValue = (proposal: string): string => normalizeInstruction(proposal);

/** Pha của hộp: đang chờ, hoặc đã có kết quả (trừ `invalid`: hộp đóng, lỗi đổ vào form). */
export type ReviewPhase = { readonly phase: "loading" } | { readonly phase: "done"; readonly outcome: Exclude<InstructionReviewOutcome, { readonly kind: "invalid" }> };

export interface FindingView {
  readonly kind: InstructionFindingKind;
  readonly label: string;
  readonly text: string;
  readonly project: string | null;
}

export type ReviewView =
  | { readonly state: "loading"; readonly description: string }
  | {
      readonly state: "result";
      readonly description: string;
      /** Danh sách vấn đề (rỗng khi không có). */
      readonly findings: readonly FindingView[];
      /** Có ít nhất một `table_gap`: câu gợi ý bảng dưới danh sách. */
      readonly tableHint: boolean;
      /** Không vấn đề nhưng có bản viết lại: câu thay danh sách. */
      readonly findingsEmpty: boolean;
      /** Không vấn đề và không bản viết lại: chỉ câu "không thấy vấn đề". */
      readonly noFindings: boolean;
      /** Không bản viết lại (có vấn đề): câu "không đề xuất bản khác". */
      readonly noRewrite: boolean;
      /** Khối "Hiện tại" (`null`: ẩn). */
      readonly current: string | null;
      /** Giá trị khởi tạo khối "Đề xuất" (`null`: không có khối, không có "Dùng bản này"). */
      readonly proposal: string | null;
      readonly discardLabel: string;
    }
  | { readonly state: "error"; readonly description: string; readonly reason: ReviewErrorReason; readonly text: string; readonly retry: boolean }
  | { readonly state: "ai-unavailable"; readonly description: string; readonly reason: ReviewNoticeReason; readonly title: string; readonly body: string; readonly keyLink: boolean };

/** View của hộp theo pha (098 mục UI "Ánh xạ response → trạng thái"). */
export function reviewViewOf(p: ReviewPhase): ReviewView {
  if (p.phase === "loading") return { state: "loading", description: reviewCopy.desc.loading };
  const o = p.outcome;
  switch (o.kind) {
    case "result": {
      const hasProposal = o.rewrite !== null;
      const none = o.findings.length === 0 && !hasProposal;
      return {
        state: "result",
        description: hasProposal ? reviewCopy.desc.withProposal : reviewCopy.desc.short,
        findings: o.findings.map((f) => ({ kind: f.kind, label: reviewCopy.kind[f.kind], text: f.text, project: f.project })),
        tableHint: o.findings.some((f) => f.kind === "table_gap"),
        findingsEmpty: o.findings.length === 0 && hasProposal,
        noFindings: none,
        noRewrite: !hasProposal && !none,
        current: none ? null : o.instruction,
        proposal: o.rewrite,
        discardLabel: hasProposal ? reviewCopy.discard : reviewCopy.close,
      };
    }
    case "error":
      return { state: "error", description: reviewCopy.desc.short, reason: o.reason, text: reviewCopy.error[o.reason], retry: o.reason !== "instruction_empty" };
    case "ai_unavailable": {
      const text = reviewCopy.notice[o.reason];
      return {
        state: "ai-unavailable",
        description: reviewCopy.desc.short,
        reason: o.reason,
        title: text.title,
        body: text.body,
        keyLink: o.reason !== "base_url_not_set" && o.reason !== "base_url_needs_reentry",
      };
    }
  }
}

/**
 * Kết quả cho thấy server đã kiểm bộ rule hợp lệ (098: kiểm trước khi gọi AI), nên lỗi theo ô của lần bị chặn trước đã cũ:
 * có kết quả, Notice AI, hoặc lỗi gọi AI. Không tính `instruction_empty` (kiểm trước bảng) và `app_error` (không biết server đã kiểm chưa).
 */
export const reviewPassed = (o: InstructionReviewOutcome): boolean =>
  o.kind === "result" || o.kind === "ai_unavailable" || (o.kind === "error" && o.reason !== "instruction_empty" && o.reason !== "app_error");
