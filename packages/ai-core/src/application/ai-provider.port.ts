/** Kiểu header xác thực khi gọi gateway (069): `bearer` (`Authorization: Bearer`, mặc định) hoặc `x-api-key`. */
export type AiAuthHeader = "bearer" | "x-api-key";

/**
 * Credential theo lần gọi (066; 069 nới `model?`, `authHeader?`). Provider không hỗ trợ thì từ chối `credential_unsupported`,
 * không bỏ qua im lặng. Trùng tên trường với `ResolvedAiCredential` của kho bí mật AI (067): ánh xạ là gán thẳng.
 */
export interface AiCredential {
  token: string;
  baseUrl?: string;
  /** Model của key (067). */
  model?: string;
  /** Vắng → `bearer`. */
  authHeader?: AiAuthHeader;
}

export interface AiCallRequest {
  systemPrompt: string;
  /** Dữ liệu không tin cậy: provider không bao giờ đặt vào argv, dòng lệnh, log hay thông báo lỗi. */
  content: string;
  /** JSON Schema của output. */
  outputSchema: object;
  /** Vắng → mặc định của provider (claude-cli: `timeoutSeconds` của cấu hình). */
  timeoutMs?: number;
  credential?: AiCredential;
}

export interface AiCallOptions {
  signal?: AbortSignal;
}

/** `output` là JSON đã parse, CHƯA kiểm theo schema: bên gọi validate. */
export interface AiCallResult {
  output: unknown;
  model: string | null;
  /** 121: số liệu dùng của lần gọi; vắng khi provider không báo. */
  usage?: AiUsage;
}

/** 121: `outputTokens` là số nguyên >= 0. 176: `inputTokens` gồm cả phần đọc và ghi cache; vắng khi provider không báo. */
export interface AiUsage {
  outputTokens: number;
  inputTokens?: number;
}

/** Port "một lần gọi AI có cấu trúc". Không streaming, không tool, không nhiều lượt. */
export interface AiProvider {
  readonly id: string;
  call(request: AiCallRequest, options?: AiCallOptions): Promise<AiCallResult>;
}
