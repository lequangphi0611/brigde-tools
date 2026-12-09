/** Credential theo lần gọi (đặt trước cho 067/069). Provider không hỗ trợ thì từ chối `credential_unsupported`, không bỏ qua im lặng. */
export interface AiCredential {
  token: string;
  baseUrl?: string;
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
}

/** Port "một lần gọi AI có cấu trúc". Không streaming, không tool, không nhiều lượt. */
export interface AiProvider {
  readonly id: string;
  call(request: AiCallRequest, options?: AiCallOptions): Promise<AiCallResult>;
}
