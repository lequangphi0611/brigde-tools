import type { Direction } from "../domain/language.ts";

export interface TranslationContext {
  /** Thuật ngữ đã gộp (chung + project; project thắng khi trùng). */
  readonly glossary: ReadonlyArray<{ ja: string; vi: string }>;
  /** Ngữ cảnh tự do: tên project, title issue... Chỉ là ngữ cảnh, không được dịch. */
  readonly hint?: string;
}

/** Một đoạn cần dịch. `id` do bên gọi đặt và là chuỗi mờ với core-translate (vd "title", "comment:<nodeId>"). */
export interface TranslationSegment {
  readonly id: string;
  readonly text: string;
}

export interface TranslationRequest {
  readonly direction: Direction;
  readonly segments: ReadonlyArray<TranslationSegment>;
  readonly context: TranslationContext;
}

export interface TranslationResult {
  /** Cùng tập id, cùng thứ tự với request. */
  readonly segments: ReadonlyArray<TranslationSegment>;
  /** Model đã dịch; null nếu không phải gọi engine nào. */
  readonly model: string | null;
  /** 121: số token output lớn nhất trong các lần gọi con; vắng khi không có lần nào báo (hoặc không gọi engine). */
  readonly outputTokens?: number;
}

/**
 * Port: engine dịch theo lô (ADR-0006). Adapter thật gọi `claude -p`; adapter fake dùng trong test/e2e.
 * Lỗi vận hành ném `TranslationFailure`; request sai (id rỗng/trùng) là lỗi lập trình, ném Error thường.
 * Không có kết quả một phần.
 */
export interface TranslateOptions {
  /** Huỷ lần dịch (006b, ADR-0020). Bị abort → reject với `Error` có `name === "AbortError"`. Tuỳ chọn: tool dịch chat không dùng. */
  readonly signal?: AbortSignal;
}

export interface Translator {
  translate(request: TranslationRequest, options?: TranslateOptions): Promise<TranslationResult>;
}
