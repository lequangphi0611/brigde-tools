import type { MaskedText } from "../signals/friction-signal.ts";
import type { PullRequestMark, ReviewReasonCode, RunOutcome, TimeKind, TimeTotals, UnknownReason, WorkItem, WorkPhase } from "../timeline/session-timeline.ts";

/**
 * Hồ sơ của **một** session: thứ duy nhất AI của tool được đọc (212, ADR-0085). Chỉ có số, nhãn trong danh sách biết trước, bí danh, và trích
 * đoạn đã che. Không id session, dự án, ngày giờ thật, tên nhánh, địa chỉ PR, mã băm. Đổi nghĩa hay bỏ trường thì tăng `DOSSIER_VERSION`.
 */
export const DOSSIER_VERSION = 1;

/**
 * Vì sao một câu của user có vẻ là lời sửa hay lời nhắc: `wrong` nói Claude làm sai; `reminder` dặn một điều phải nhớ; `interrupted` gõ ngay sau
 * khi ngắt Claude; `refused_call` viết khi từ chối một lời gọi; `repeated` câu tương tự có ở từ 3 session. Là đề cử, **không** phải kết luận.
 */
export type CorrectionCue = "wrong" | "reminder" | "interrupted" | "refused_call" | "repeated";

/** `brief`: lời Claude giao việc cho agent. */
export type Speaker = "user" | "claude" | "brief";

/** `secret`: còn nghi có bí mật; `instruction`: câu ra lệnh cho AI đọc hồ sơ. */
export type Withheld = "secret" | "instruction";

interface EntryBase {
  /** `d1`, `d2`… theo thứ tự thời gian; phát hiện dẫn mã này làm bằng chứng. */
  readonly id: string;
  /** ms từ đầu session. */
  readonly at: number;
}

export interface TimeEntry extends EntryBase {
  readonly kind: "time";
  readonly ms: number;
  /** `claude` gồm cả các lệnh, agent, khoảng chờ dưới 1 phút được gộp vào. */
  readonly what: TimeKind;
  /** Lệnh, agent hay tool đang chờ. */
  readonly label: string | null;
  readonly outcome: RunOutcome | null;
  readonly why: UnknownReason | null;
  /** Số lệnh ngắn được gộp; chỉ có ở `claude`. */
  readonly shortRuns: number;
}

export interface SpokenEntry extends EntryBase {
  readonly kind: "spoken";
  readonly by: Speaker;
  /** `null` khi bị giữ lại. */
  readonly excerpt: MaskedText | null;
  readonly withheld: Withheld | null;
  /** Câu còn dài hơn trích đoạn. */
  readonly cut: boolean;
  /** Chỉ có ở câu của user. */
  readonly cues: readonly CorrectionCue[];
  /** Agent nhận việc, chỉ có ở `brief`. */
  readonly agent: string | null;
}

export type DossierEntry = TimeEntry | SpokenEntry;

/** Gợi ý xem ở đâu, từ số đo; không phải phát hiện. */
export interface DossierReason {
  readonly code: ReviewReasonCode;
  readonly label: string | null;
  readonly ms: number;
  readonly count: number | null;
  /** Mức giữa ở các session khác; `null` khi chưa đủ để so, hoặc loại này không đem so (`red_loop`, `agent_wait`). */
  readonly usualMs: number | null;
  readonly entries: readonly string[];
}

export interface AgentWork {
  readonly label: string;
  readonly at: number;
  readonly background: boolean;
  /** `null`: không nối được với file của agent. */
  readonly ms: number | null;
  /** `blocked`, `refused`: agent không chạy. */
  readonly outcome: RunOutcome;
}

/** Câu có vẻ là lời sửa hay lời nhắc ở session khác, cùng nguồn, cũng qua kiểm dự án được phép. */
export interface ElsewhereNote {
  /** `n1`, `n2`… */
  readonly id: string;
  readonly excerpt: MaskedText;
  readonly cut: boolean;
  /** Số session có câu này hoặc câu gần giống, không kể session đang soi. */
  readonly sessions: number;
  /** Câu gần giống trong session đang soi. */
  readonly like: string | null;
}

export interface SessionDossier {
  readonly version: typeof DOSSIER_VERSION;
  /** Cả session, ms. */
  readonly ms: number;
  readonly totals: TimeTotals;
  /** Phần đầu session cũ hơn khoảng ngày được đọc. */
  readonly startCut: boolean;
  readonly pullRequest: PullRequestMark["evidence"] | null;
  /** Việc chứa phần lớn session này; `sessions` là số session của việc đó. `null` khi không nối được. */
  readonly work: { readonly sessions: number; readonly phases: readonly WorkPhase[]; readonly phasesMissing: WorkItem["phasesMissing"]; readonly toPullRequestMs: number | null } | null;
  readonly reasons: readonly DossierReason[];
  readonly agents: readonly AgentWork[];
  readonly entries: readonly DossierEntry[];
  readonly elsewhere: readonly ElsewhereNote[];
  /** Session đã xong, do người mở và đủ dài nên đã được so với các session khác. `false` thì `reasons` trống không nói lên gì. */
  readonly assessed: boolean;
  /**
   * Vượt trần nên không có ở trên. `corrections`: trong số câu của user bị bỏ, bao nhiêu câu có dấu là lời sửa hay lời nhắc. `timeMs`: tổng thời gian
   * không có dòng riêng, gồm khoảng bị bỏ và khoảng quá ngắn; cộng với các dòng thời gian thì bằng cả session.
   */
  readonly omitted: Readonly<Record<Speaker | "corrections" | "time" | "timeMs" | "agents" | "reasons", number>>;
}
