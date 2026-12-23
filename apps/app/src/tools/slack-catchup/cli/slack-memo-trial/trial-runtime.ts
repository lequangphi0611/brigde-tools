import type { CatchupAi, CatchupCredentialReason, CatchupGatewayReason } from "../../contexts/catchup/application/catchup-ai.port.ts";
import type { SlackGateway } from "../../shared/ports/slack-gateway.port.ts";

/**
 * Hợp đồng giữa lệnh `slack-memo-trial` (147) và chỗ lắp adapter. Chỉ kiểu: composition root cài thật (`slackMemoTrialRuntime`), test cài
 * giả. Lệnh không biết Kho bí mật AI, SQLite hay provider; chỉ nhận port `CatchupAi` (khoá gateway nằm trong adapter).
 */

/** Lỗi mở `<dataDir>/app.db` chỉ đọc. */
export type TrialStorageReason = "db_missing" | "db_corrupt" | "schema_outdated" | "schema_too_new" | "open_failed";

export type TrialAiCheck = { readonly ok: true } | { readonly ok: false; readonly reason: CatchupCredentialReason | CatchupGatewayReason };

export interface SlackMemoTrialRuntime {
  /** Kiểm trước khi đọc Slack: credential của app dùng được và dấu vân base URL của nó khớp dấu vân người chạy đưa. Không gọi AI. */
  checkAi(confirmedGateway: string): TrialAiCheck;
  /** AI thật của tool (`buildRealCatchupAi`): mỗi lần gọi giải lại credential và kiểm lại khoá gateway. */
  buildAi(confirmedGateway: string): CatchupAi;
  close(): void;
}

export type TrialOpenResult = { readonly ok: true; readonly runtime: SlackMemoTrialRuntime } | { readonly ok: false; readonly reason: TrialStorageReason; readonly sqliteCode?: number };

export interface SlackMemoTrialRuntimeFactory {
  /** Mở `<dataDir>/app.db` có sẵn chỉ đọc, không migrate, khoá chủ chỉ đọc. Không ném cho ca dự kiến. */
  open(dataDir: string): TrialOpenResult;
  createGateway(): SlackGateway;
}
