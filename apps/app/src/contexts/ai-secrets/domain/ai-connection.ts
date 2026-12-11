import { parseAiKeyModel } from "./ai-key.ts";

/**
 * Kiểm thử kết nối AI (068, D-3/D-4): phân loại kết quả gọi danh sách model của gateway LiteLLM và dựng gợi ý model.
 * Hàm thuần, không I/O.
 */

/** Lý do không có HTTP response; cùng giá trị `NetworkFailureKind` của `@app/ai-core/anthropic-api` (khai lại phía app). */
export type GatewayUnreachable = "tls_untrusted" | "tls_hostname" | "tls_expired" | "dns" | "refused" | "reset" | "timeout" | "network";

export const GATEWAY_UNREACHABLE: readonly GatewayUnreachable[] = ["tls_untrusted", "tls_hostname", "tls_expired", "dns", "refused", "reset", "timeout", "network"];

export const isGatewayUnreachable = (v: unknown): v is GatewayUnreachable => typeof v === "string" && (GATEWAY_UNREACHABLE as readonly string[]).includes(v);

/** Kết quả một lần gọi `GET /v1/models` (port `AiGatewayModels`). Không mang `message` lỗi. */
export type GatewayModelsOutcome =
  | { readonly kind: "ok"; readonly ids: readonly string[] }
  | { readonly kind: "http"; readonly status: number }
  | { readonly kind: "bad_response" }
  | {
      readonly kind: "unreachable";
      readonly reason: GatewayUnreachable;
      /**
       * (072, D-7) Mã Node an toàn (`ENOTFOUND`, `SELF_SIGNED_CERT_IN_CHAIN`…) từ `classifyNetworkError`, `other`, hoặc `null`
       * (không có mã: fake, timeout theo lớp lỗi, SDK không nạp được). Chỉ cho dòng log/lệnh chẩn đoán, không lên UI/HTTP.
       */
      readonly cause: string | null;
    };

export type AiConnectionHttpFailure = "key_rejected" | "access_denied" | "not_found" | "rate_limited" | "gateway_error";

/** Phân loại kết quả gateway (D-3). `ok` giữ ids gốc để so `modelListed` và dựng gợi ý. */
export type AiConnectionResult =
  | { readonly result: "ok"; readonly ids: readonly string[] }
  | { readonly result: AiConnectionHttpFailure; readonly status: number }
  | { readonly result: "bad_response" }
  | { readonly result: "unreachable"; readonly reason: GatewayUnreachable };

function httpFailureOf(status: number): AiConnectionHttpFailure | "bad_response" {
  if (status >= 200 && status < 400) return "bad_response"; // 2xx sai dạng; mọi 3xx (không theo redirect)
  if (status === 401) return "key_rejected";
  if (status === 403) return "access_denied";
  if (status === 404 || status === 405) return "not_found";
  if (status === 429) return "rate_limited";
  return "gateway_error";
}

export function aiConnectionResultOf(outcome: GatewayModelsOutcome): AiConnectionResult {
  switch (outcome.kind) {
    case "ok":
      return { result: "ok", ids: outcome.ids };
    case "bad_response":
      return { result: "bad_response" };
    case "unreachable":
      return { result: "unreachable", reason: outcome.reason };
    case "http": {
      const result = httpFailureOf(outcome.status);
      return result === "bad_response" ? { result } : { result, status: outcome.status };
    }
  }
}

export const MAX_MODEL_SUGGESTIONS = 500;

export interface ModelSuggestions {
  /** Id hợp lệ, đã gộp trùng, sắp theo code point, tối đa `MAX_MODEL_SUGGESTIONS`. */
  readonly models: string[];
  readonly truncated: boolean;
  /** Số id hợp lệ khác nhau (trước khi cắt); chỉ dùng cho dòng log. */
  readonly total: number;
}

/** So theo code point (không phụ thuộc locale; khác thứ tự UTF-16 với ký tự ngoài BMP). */
function compareCodePoints(a: string, b: string): number {
  const ai = a[Symbol.iterator]();
  const bi = b[Symbol.iterator]();
  for (;;) {
    const x = ai.next();
    const y = bi.next();
    if (x.done || y.done) return x.done === y.done ? 0 : x.done ? -1 : 1;
    const d = (x.value.codePointAt(0) ?? 0) - (y.value.codePointAt(0) ?? 0);
    if (d !== 0) return d;
  }
}

/** Id gợi ý được thì lưu được: chuỗi, không đổi khi trim, qua `parseAiKeyModel`. Phần còn lại bỏ im lặng. */
export function gatewayModelSuggestions(ids: readonly unknown[]): ModelSuggestions {
  const valid = new Set<string>();
  for (const id of ids) {
    if (typeof id === "string" && id === id.trim() && parseAiKeyModel(id).ok) valid.add(id);
  }
  const sorted = [...valid].sort(compareCodePoints);
  return { models: sorted.slice(0, MAX_MODEL_SUGGESTIONS), truncated: sorted.length > MAX_MODEL_SUGGESTIONS, total: sorted.length };
}

/** Model của key có đúng nguyên văn (phân biệt hoa thường) trong ids gốc của gateway. */
export const isModelListed = (model: string, ids: readonly string[]): boolean => ids.includes(model);
