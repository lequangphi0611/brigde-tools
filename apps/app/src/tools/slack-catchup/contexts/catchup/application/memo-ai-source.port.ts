import type { CatchupAi, CatchupCredentialReason, CatchupGatewayReason } from "./catchup-ai.port.ts";

/**
 * Nguồn AI để tạo memo theo người dùng (176). Composition root cài: credential của người đó theo luật key chung (ADR-0052), khoá gateway theo
 * xác nhận của admin (ADR-0071). Tool không thấy key hay base URL.
 */
export interface MemoAiSource {
  /** Kiểm trước khi đọc Slack: credential dùng được và gateway đã xác nhận. Không gọi AI. `null` = dùng được. */
  unavailableFor(userId: number): CatchupCredentialReason | CatchupGatewayReason | null;
  /** Mỗi lần gọi giải lại credential và kiểm lại khoá gateway. */
  forUser(userId: number): CatchupAi;
}
