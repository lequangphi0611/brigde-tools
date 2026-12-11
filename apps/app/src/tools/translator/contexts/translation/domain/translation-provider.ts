/**
 * Provider dịch của một lần chạy job (071, D-2; ADR-0042). Khai lại ở Translation phía app (context không import Kho bí mật AI
 * hay AI core); cùng giá trị với `AiProviderId` và `AiProvider.id`.
 */
export type TranslationProviderId = "claude-cli" | "anthropic-api";
