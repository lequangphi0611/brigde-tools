import type { ProjectCode } from "../signals/friction-signal.ts";

/**
 * Hợp đồng dòng thời gian (211, ADR-0084): số và nhãn, không chữ nào của transcript. Tên riêng (target make, script, agent) là mã
 * `loại#băm`; mã dùng để so giữa các lần quét, **không gửi AI** (212 đổi thành bí danh). Đổi nghĩa hay bỏ trường thì tăng `TIMELINE_VERSION`.
 */
export const TIMELINE_VERSION = 1;

/**
 * Mỗi lúc thuộc đúng một loại. `claude`: Claude nghĩ, viết, đọc và sửa file. `command`, `agent`, `tool`: chờ lệnh, chờ agent, chờ tool khác
 * (web, MCP). `user`: chờ người dùng. `idle`: quá 30 phút không có gì xảy ra. `unknown`: log không đủ để biết.
 */
export type TimeKind = "claude" | "command" | "agent" | "tool" | "user" | "idle" | "unknown";

/**
 * `background`: Claude đã dừng và chờ một việc nền không rõ là gì, hoặc chờ quá 30 phút; `over_limit`: phần lời gọi dài hơn hạn giờ, có thể là
 * chờ duyệt quyền, máy ngủ, hoặc chạy lâu thật; `agent_silent`: đang chờ agent mà file của agent không có hoạt động; `slow_file_tool`: đọc hay
 * sửa file mà lâu bất thường, có thể là chờ duyệt; `no_result`: lời gọi không có kết quả.
 */
export type UnknownReason = "background" | "over_limit" | "agent_silent" | "slow_file_tool" | "no_result";

export type TimeTotals = Readonly<Record<TimeKind, number>>;

/** Mọi mốc là ms tính từ `startedAt` của session. */
export interface TimeSegment {
  readonly kind: TimeKind;
  readonly start: number;
  readonly ms: number;
  /** Lệnh hay agent đang chờ. */
  readonly label: string | null;
  /** Chỉ có khi `kind` là `unknown`. */
  readonly why: UnknownReason | null;
}

/** `blocked`: không được chạy (hook chặn, thiếu quyền, sai tham số); `refused`: người dùng từ chối. */
export type RunOutcome = "passed" | "failed" | "blocked" | "refused" | "unknown";

export interface CommandRun {
  readonly start: number;
  /**
   * `null` khi không đo được: chạy nền, không có kết quả, hoặc chạy chồng với lời gọi khác mà xong sau nó (không biết là chạy lâu hay phải đợi
   * lượt). Gồm cả lúc chờ duyệt quyền, vì log không tách.
   */
  readonly ms: number | null;
  readonly label: string;
  /** Test, lint, typecheck, build… */
  readonly check: boolean;
  readonly outcome: RunOutcome;
  /** Lệnh đã chạy tới hết, dù xanh, đỏ hay chưa rõ. `false`: bị chặn, quá giờ, bị ngắt, chưa chạy được, chạy nền; `ms` khi đó không phải một lần chạy. */
  readonly finished: boolean;
  readonly background: boolean;
  /** Dài hơn hạn giờ của lệnh: `ms` có thể gồm chờ duyệt. */
  readonly overLimit: boolean;
  /** Hook chạy thay hoặc chặn. */
  readonly byHook: boolean;
  /** Vị trí trong `agents` khi agent gọi; `null`: session chính, hoặc agent không nối được. */
  readonly agent: number | null;
  readonly inAgent: boolean;
}

export interface AgentRun {
  readonly start: number;
  readonly label: string;
  /** Do một agent khác gọi, không phải session chính. */
  readonly inAgent: boolean;
  readonly background: boolean;
  /** Thời gian làm việc theo file riêng của agent, không kể phần chưa rõ; `null` khi không nối được file. */
  readonly ms: number | null;
  /** Agent làm gì trong thời gian đó; `null` khi không nối được file. */
  readonly totals: TimeTotals | null;
  readonly outcome: RunOutcome;
}

/** Một lệnh kiểm đỏ rồi chạy lại. */
export interface RedLoop {
  readonly label: string;
  readonly start: number;
  readonly end: number;
  /** Thời gian của session chính từ lần đỏ đầu tới lúc xanh (hoặc lần chạy cuối), trừ lúc nghỉ. */
  readonly ms: number;
  readonly reds: number;
  /** Phần trong `reds` là lần chạy đúng `label`; phần còn lại là lúc chạy riêng một vài file để sửa. */
  readonly ownReds: number;
  /** Vòng của một agent, không phải của session chính. */
  readonly inAgent: boolean;
  /** Đã thấy **chính lệnh này**, trên phần đó hoặc cả bộ, xanh lại. `false` không có nghĩa là bỏ dở: có thể một lệnh khác (`make verify`) đã xanh. */
  readonly closed: boolean;
  /** Số lần chạy lại đúng thứ vừa chạy mà không thấy sửa gì ở giữa. */
  readonly withoutEdit: number;
}

/** `created`: thấy lệnh hay tool tạo PR chạy xong; `linked`: Claude Code ghi session gắn với PR, không thấy lúc tạo. */
export interface PullRequestMark {
  readonly code: string | null;
  /** `null`: biết có PR mà không biết lúc nào. */
  readonly at: number | null;
  /** Lúc bắt đầu gọi lệnh tạo: PR thuộc nhánh đang đứng lúc đó. Bằng `at` khi là `linked`. */
  readonly from: number | null;
  readonly evidence: "created" | "linked";
}

export interface SessionTimeline {
  readonly version: typeof TIMELINE_VERSION;
  readonly session: string;
  /** Mã của thư mục dự án, worktree do Claude Code tạo tính vào dự án gốc. */
  readonly project: ProjectCode;
  /** ISO UTC. */
  readonly startedAt: string;
  readonly endedAt: string;
  /** Phần đầu session cũ hơn khoảng ngày được đọc, nên không thấy lúc nhận task. */
  readonly startCut: boolean;
  /** Session do script mở qua SDK hay `claude -p`. */
  readonly viaSdk: boolean;
  readonly totals: TimeTotals;
  readonly segments: readonly TimeSegment[];
  readonly commands: readonly CommandRun[];
  readonly agents: readonly AgentRun[];
  /** File agent không thấy lời gọi nào. */
  readonly unlinkedAgents: number;
  readonly loops: readonly RedLoop[];
  readonly prompts: readonly number[];
  readonly edits: readonly number[];
  readonly pullRequests: readonly PullRequestMark[];
}

export type WorkPhaseName = "understand" | "change" | "check" | "after_pr";

export interface WorkPhase {
  readonly phase: WorkPhaseName;
  readonly totals: TimeTotals;
}

/**
 * Một việc: các đoạn session trên cùng một nhánh git. `joinedBy`: `branch` nối theo nhánh, `pull_request` nối thêm nhờ cùng PR, `session` là
 * không biết nhánh nên chỉ gồm một session.
 */
export interface WorkItem {
  readonly id: string;
  readonly project: ProjectCode;
  readonly joinedBy: "branch" | "pull_request" | "session";
  readonly parts: ReadonlyArray<{ readonly session: string; readonly from: number; readonly to: number }>;
  readonly pullRequest: PullRequestMark["evidence"] | null;
  /**
   * Trống khi `phasesMissing` khác `null`. `start_unclear`: session chuyển thẳng từ việc trước sang mà không rõ câu nào giao việc này.
   * Ở nhánh chung thì tính từ câu đầu tiên user gõ, kể cả khi mấy câu đầu là chuyện khác. Không có PR thì `check` kéo tới hết và không có `after_pr`. */
  readonly phases: readonly WorkPhase[];
  readonly phasesMissing: "no_edit" | "pull_request_time_unknown" | "start_not_read" | "start_unclear" | null;
  /** Thời gian làm việc tới lúc tạo PR **đầu tiên** của việc. `null` khi không thấy lúc tạo (`linked` không tính), hoặc quá một phần ba là chưa rõ. */
  readonly toPullRequestMs: number | null;
}

export interface Spread {
  readonly n: number;
  readonly median: number;
  /** 90% giá trị không vượt mốc này. */
  readonly high: number;
}

export interface CommandBaseline {
  readonly project: ProjectCode;
  readonly label: string;
  readonly runs: number;
  readonly sessions: number;
  readonly failed: number;
  readonly unclear: number;
  /** Không được chạy; không tính vào `runMs`. */
  readonly blocked: number;
  /** Một lần chạy tới hết và đo được, không kể lần quá hạn giờ; `null` khi không có lần nào. */
  readonly runMs: Spread | null;
  /** Session chính chờ lệnh này bao lâu, trong các session có chạy nó. */
  readonly waitMs: Spread | null;
}

export interface AgentBaseline {
  readonly label: string;
  readonly runs: number;
  readonly sessions: number;
  readonly runMs: Spread | null;
}

/** Mức thường gặp của một nguồn. Hai nguồn không bao giờ gộp. */
export interface WorkBaseline {
  /** Session đã kết thúc, do người mở, đủ dài. */
  readonly sessions: number;
  /** Ít hơn 5 session thì chưa có gì để so. */
  readonly enough: boolean;
  /** Thời gian làm việc biết rõ, không kể nghỉ và chưa rõ. */
  readonly activeMs: Spread | null;
  readonly shares: Readonly<Record<Exclude<TimeKind, "idle">, Spread | null>>;
  readonly commands: readonly CommandBaseline[];
  readonly agents: readonly AgentBaseline[];
  readonly toPullRequestMs: Spread | null;
  readonly phases: Readonly<Record<WorkPhaseName, Spread | null>>;
}

export type ReviewReasonCode = "command_wait" | "agent_wait" | "red_loop" | "slow_to_pull_request";

export interface ReviewReason {
  readonly code: ReviewReasonCode;
  readonly label: string | null;
  readonly ms: number;
  /** Số lần chạy hoặc số lần đỏ; `null` khi không áp dụng. */
  readonly count: number | null;
  /** Mức giữa ở **các session khác**; `null` khi có dưới 3 session khác để so. */
  readonly usualMs: number | null;
}

/** Session đáng cho AI soi. Đây là lời gợi ý xem ở đâu, **không** phải phát hiện. */
export interface ReviewCandidate {
  readonly session: string;
  readonly reasons: readonly ReviewReason[];
  /** Phần thời gian của các lý do, không cộng trùng. */
  readonly ms: number;
  /** Quá một phần ba thời gian là `unknown`: xếp sau, vì kết luận dễ sai. */
  readonly mostlyUnknown: boolean;
}
