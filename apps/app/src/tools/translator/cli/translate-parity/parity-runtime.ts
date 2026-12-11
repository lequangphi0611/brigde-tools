/**
 * Hợp đồng giữa runner `translate-parity` và chỗ lắp adapter (070, D-4, D-5). Chỉ kiểu: composition root cài thật
 * (`openTranslateParityRuntime`, `buildParityTranslators`), test cài giả. Runner không biết kho bí mật, SQLite hay SDK.
 */

import type { AiAuthHeader, AiCredential, AiProvider, CliConfig } from "@app/ai-core";
import type { Translator } from "@app/core-translate";
import type { FetchLike } from "./parity-measure.ts";
import type { Side } from "./parity-report.ts";

/** Lỗi mở `app.db` chỉ đọc (D-4): không có file, hỏng, schema cũ/mới hơn code, hoặc SQLite không mở được. */
export type ParityStorageReason = "db_missing" | "db_corrupt" | "schema_outdated" | "schema_too_new" | "open_failed";

/** Credential của chủ key `app` (bản rõ, chỉ trong bộ nhớ). `reason` là lý do của Kho bí mật AI (067). */
export type ParityCredentialResult =
  | { readonly ok: true; readonly credential: { readonly token: string; readonly baseUrl: string; readonly model: string; readonly authHeader: AiAuthHeader } }
  | { readonly ok: false; readonly reason: string };

export interface ParityRuntime {
  /** Đọc + mở credential mỗi lần gọi (không cache, không log, không tạo khoá chủ). */
  resolveAppCredential(): ParityCredentialResult;
  close(): void;
}

export type ParityOpenResult =
  | { readonly ok: true; readonly runtime: ParityRuntime }
  | { readonly ok: false; readonly reason: ParityStorageReason; readonly sqliteCode?: number };

export interface ParityTranslatorsInput {
  /** Cấu hình Claude CLI đã đọc một lần: `maxInputChars`, `timeoutSeconds` dùng cho cả hai phía. */
  readonly config: CliConfig;
  /** Credential phía API (đã thay `model` bằng `--model` nếu có). */
  readonly credential: AiCredential;
  /** `--max-tokens`; vắng → mặc định của provider. */
  readonly maxOutputTokens?: number;
  /** `fetch` đếm của lệnh, truyền nguyên cho provider phía API. */
  readonly fetch: FetchLike;
  /** Lớp đo của lệnh, bọc provider của mỗi phía. */
  readonly measure: (side: Side, provider: AiProvider) => AiProvider;
}

export interface ParityTranslators {
  /** Hai translator không cache, cùng prompt/chia lô/kiểm tra chặt (`AiTranslator`). */
  readonly translators: Readonly<Record<Side, Translator>>;
  /** `maxOutputTokens` thật của provider phía API (đã áp mặc định). */
  readonly apiMaxOutputTokens: number;
}

export interface ParityRuntimeFactory {
  /** Mở `<dataDir>/app.db` có sẵn chỉ đọc, không migrate (D-4). Không ném cho ca dự kiến. */
  open(dataDir: string): ParityOpenResult;
  buildTranslators(input: ParityTranslatorsInput): ParityTranslators;
}
