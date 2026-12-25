/**
 * Gateway AI đang cấu hình của app (173, ADR-0071). Tool không import Kho bí mật AI (L19): composition root cài port này từ `GetAiSettings`,
 * nên tool chỉ thấy dấu vân và dạng che, không thấy base URL.
 */
export interface CurrentAiGateway {
  /** `null` khi chưa đặt base URL hoặc base URL cần nhập lại. Đọc lại mỗi lần gọi. */
  read(): { readonly fingerprint: string; readonly maskedBaseUrl: string } | null;
}
