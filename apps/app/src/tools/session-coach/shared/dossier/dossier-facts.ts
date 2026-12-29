/**
 * Số đo đi kèm một hồ sơ (203, ADR-0082): để code viết phần "thấy gì" của phát hiện và so với các session khác. **Không gửi AI.** Nhãn là nhãn
 * trong hồ sơ (bí danh), nên không có tên thật ở đây. "Session khác" là session đã xong, do người mở, đủ dài, cùng nguồn và cùng dự án.
 */
export interface CommandFact {
  readonly label: string;
  /** Session chính chờ lệnh này tổng cộng bao lâu. */
  readonly waitMs: number;
  /** Số lần session chính chạy, không kể lần bị chặn hay bị từ chối. */
  readonly runs: number;
  /** Số lần bị chặn hay bị từ chối; vẫn có thể đã làm Claude chờ. */
  readonly stopped: number;
  /** Số lần đỏ, chỉ của lệnh kiểm. */
  readonly reds: number;
  /** Vòng đỏ dài nhất của session chính: đỏ, sửa, chạy lại đúng phần đó. Ba file khác nhau mỗi file đỏ một lần thì là 1. */
  readonly longestLoop: number;
  /** Số session khác có chạy lệnh này. */
  readonly others: number;
  /** Trong đó, số session chờ nó từ `LONG_WAIT_MS`. */
  readonly othersSlow: number;
  /** Trong đó, số session có vòng đỏ từ `MANY_REDS` lần. */
  readonly othersRed: number;
}

export interface AgentFact {
  /** `null`: chờ nhiều agent một lúc nên không gán được cho agent nào. */
  readonly label: string | null;
  readonly waitMs: number;
  /** Số lần session chính gọi, không kể lần không chạy; `0` khi `label` là `null`. */
  readonly runs: number;
  /** Số session khác cùng dự án có gọi agent cùng tên. */
  readonly others: number;
  readonly othersSlow: number;
}

export interface DossierFacts {
  /** Thời gian làm việc của session, không kể lúc nghỉ. */
  readonly workMs: number;
  readonly commands: readonly CommandFact[];
  readonly agents: readonly AgentFact[];
  /** `n1` → các session có câu đó, đánh số trong hồ sơ này; hai lời nhắc cùng một session thì đếm một. */
  readonly noteSessions: Readonly<Record<string, readonly number[]>>;
}

export const LONG_WAIT_MS = 5 * 60_000;
export const LONG_AGENT_MS = 10 * 60_000;
export const MANY_REDS = 3;
