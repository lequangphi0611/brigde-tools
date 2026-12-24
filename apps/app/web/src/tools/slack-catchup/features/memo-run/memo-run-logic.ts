import { channelTitle, formatCount } from "../../shared/format.ts";
import { channelReadProblem, memoReason, partialFollowUp, WORKSPACE_REMOVED_REASON, type MemoStatus } from "../../shared/memo-labels.ts";
import { createCopy, memoCopy } from "./memo-run-copy.ts";

/** Logic thuần của memo (176f): đọc JSON của API, cách gọi, memo cũ → lựa chọn, memo → phần hiện trên khung. */

// ---- Hợp đồng API (khai báo lại, web không import server) ----

export interface MemoChannel {
  readonly workspaceId: number;
  readonly workspaceName: string;
  readonly channelId: string;
  readonly name: string;
  readonly isPrivate: boolean;
  /** `null` khi chưa có kết quả; mã lạ vẫn giữ để hiện câu mặc định. */
  readonly read: string | null;
  readonly workspaceRemoved: boolean;
}

export type ProgressStep = "reading" | "summarizing" | "merging";

export interface MemoProgress {
  readonly step: ProgressStep;
  readonly done: number;
  readonly total: number;
  readonly waiting: "slack" | "gateway" | null;
}

export interface Memo {
  readonly id: number;
  readonly status: MemoStatus;
  readonly reason: string | null;
  readonly from: string;
  readonly to: string;
  readonly callNames: readonly string[];
  readonly createdAt: string;
  readonly channels: readonly MemoChannel[];
  readonly progress: MemoProgress | null;
  readonly ai: { readonly calls: number; readonly inputTokens: number | null; readonly outputTokens: number | null };
}

export interface Latest {
  readonly memo: Memo | null;
  /** Đang chạy memo của người khác. */
  readonly busy: boolean;
  readonly aiUnavailable: string | null;
}

export type SlackCheck = { readonly reason: string; readonly retryAfterSec: number | null };

export type StartOutcome =
  | { readonly kind: "created"; readonly memo: Memo }
  | { readonly kind: "invalid_call_names" | "memo_running" | "failed" }
  | { readonly kind: "ai_unavailable"; readonly reason: string }
  /** `problem` còn thô: màn chọn channel đọc bằng cùng hàm của bước kiểm (175). */
  | { readonly kind: "selection_invalid"; readonly problem: unknown }
  | { readonly kind: "slack_check_failed"; readonly workspaceId: number; readonly check: SlackCheck };

/** Kết quả một lần gửi sau khi đã đọc lại. `own`: `memo_running` do một yêu cầu khác của chính mình. */
export type Settled =
  | Exclude<StartOutcome, { readonly kind: "created" }>
  | { readonly kind: "created" }
  | { readonly kind: "memo_running"; readonly own: true };

const STATUSES: readonly string[] = ["running", "done", "partial", "failed", "cancelled", "interrupted"];
const STEPS: readonly string[] = ["reading", "summarizing", "merging"];

const objectOf = (v: unknown): Record<string, unknown> | null => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : null);
const numberOrNull = (v: unknown): number | null => (typeof v === "number" ? v : null);
const stringOrNull = (v: unknown): string | null => (typeof v === "string" ? v : null);

function parseChannel(raw: unknown): MemoChannel | null {
  const o = objectOf(raw);
  if (o === null || typeof o.workspaceId !== "number" || typeof o.channelId !== "string" || typeof o.name !== "string") return null;
  if (typeof o.workspaceName !== "string") return null;
  return {
    workspaceId: o.workspaceId,
    workspaceName: o.workspaceName,
    channelId: o.channelId,
    name: o.name,
    isPrivate: o.isPrivate === true,
    read: stringOrNull(o.read),
    workspaceRemoved: o.workspaceRemoved === true,
  };
}

function parseProgress(raw: unknown): MemoProgress | null {
  const o = objectOf(raw);
  if (o === null || typeof o.step !== "string" || !STEPS.includes(o.step) || typeof o.done !== "number" || typeof o.total !== "number") return null;
  return { step: o.step as ProgressStep, done: o.done, total: o.total, waiting: o.waiting === "slack" || o.waiting === "gateway" ? o.waiting : null };
}

export function parseMemo(raw: unknown): Memo | null {
  const o = objectOf(raw);
  const ai = objectOf(o?.ai);
  if (o === null || ai === null || typeof o.id !== "number" || typeof o.status !== "string" || !STATUSES.includes(o.status)) return null;
  if (typeof o.from !== "string" || typeof o.to !== "string" || typeof o.createdAt !== "string" || !Array.isArray(o.callNames) || !Array.isArray(o.channels)) return null;
  const channels = o.channels.map(parseChannel);
  if (channels.some((c) => c === null) || typeof ai.calls !== "number") return null;
  return {
    id: o.id,
    status: o.status as MemoStatus,
    reason: stringOrNull(o.reason),
    from: o.from,
    to: o.to,
    callNames: o.callNames.filter((n): n is string => typeof n === "string"),
    createdAt: o.createdAt,
    channels: channels as MemoChannel[],
    progress: parseProgress(o.progress),
    ai: { calls: ai.calls, inputTokens: numberOrNull(ai.inputTokens), outputTokens: numberOrNull(ai.outputTokens) },
  };
}

/** Sai dạng → `null` (coi như không đọc được). */
export function parseLatest(json: unknown): Latest | null {
  const o = objectOf(json);
  if (o === null || typeof o.busy !== "boolean" || !("memo" in o)) return null;
  const memo = o.memo === null ? null : parseMemo(o.memo);
  if (o.memo !== null && memo === null) return null;
  return { memo, busy: o.busy, aiUnavailable: stringOrNull(o.aiUnavailable) };
}

/** Response của `POST …/memos`. Mọi thứ không nhận ra là `failed`. */
export function parseStart(status: number, json: unknown): StartOutcome {
  const o = objectOf(json);
  const failed: StartOutcome = { kind: "failed" };
  if (o === null) return failed;
  if (status === 202) {
    const memo = parseMemo(o.memo);
    return memo === null ? failed : { kind: "created", memo };
  }
  if (status === 400 && o.error === "invalid_call_names") return { kind: "invalid_call_names" };
  if (status === 409 && o.error === "memo_running") return { kind: "memo_running" };
  if (status === 409 && o.error === "ai_unavailable" && typeof o.reason === "string") return { kind: "ai_unavailable", reason: o.reason };
  if (status === 422 && o.error === "selection_invalid") return { kind: "selection_invalid", problem: o.problem };
  if (status === 422 && o.error === "slack_check_failed" && typeof o.workspaceId === "number") {
    const check = objectOf(o.check);
    if (check === null || typeof check.reason !== "string") return failed;
    return { kind: "slack_check_failed", workspaceId: o.workspaceId, check: { reason: check.reason, retryAfterSec: numberOrNull(check.retryAfterSec) } };
  }
  return failed;
}

/**
 * Ghép memo trong response của một lần ghi vào bản đang có. Response về muộn không được đè trạng thái mới hơn: memo mới hơn đã đọc được thì
 * giữ, memo đã kết thúc không quay lại "đang chạy".
 */
export function mergeWritten(current: Latest | undefined, written: Memo): Latest {
  const now = current?.memo ?? null;
  const stale = now !== null && (now.id > written.id || (now.id === written.id && now.status !== "running" && written.status === "running"));
  if (current !== undefined && stale) return current;
  return { memo: written, busy: false, aiUnavailable: current?.aiUnavailable ?? null };
}

/**
 * Lần gửi không trả về memo: xét lại theo bản vừa đọc (`null`: không đọc được). Mất câu trả lời, hoặc memo của chính mình chạy từ tab
 * khác: coi như đã tạo. Id mới lớn hơn bản đọc trước khi gửi là memo đã tạo (có thể đã xong), báo lỗi là xúi bấm tốn tiền lần nữa.
 * `memo_running` mà không ai khác đang chạy và khung không có memo chạy: yêu cầu kia là của chính mình, chưa thành memo.
 */
export function settleRejected(outcome: Exclude<StartOutcome, { readonly kind: "created" }>, read: Latest | null, before: Latest | undefined): Settled {
  if (read === null || (outcome.kind !== "failed" && outcome.kind !== "memo_running")) return outcome;
  const memo = read.memo;
  const isNew = outcome.kind === "failed" && before !== undefined && memo !== null && memo.id > (before.memo?.id ?? 0);
  if (memo?.status === "running" || isNew) return { kind: "created" };
  return outcome.kind === "memo_running" && !read.busy ? { kind: "memo_running", own: true } : outcome;
}

// ---- Cách người khác gọi tôi (AC-15) ----

export const MAX_CALL_NAMES = 5;
export const MAX_CALL_NAME = 40;

export type CallNamesError = "too_many" | "too_long" | "invalid_call_names";

export type CallNames = { readonly ok: true; readonly names: readonly string[] } | { readonly ok: false; readonly error: CallNamesError; readonly message: string };

/** Ô một dòng, tách theo dấu phẩy (cả phẩy của bộ gõ Nhật); bỏ khoảng trắng thừa, mục trống, mục trùng rồi mới đếm. */
export function parseCallNamesInput(text: string): CallNames {
  const names = [...new Set(text.split(/[,，、]/).map((n) => n.replace(/\s+/g, " ").trim()).filter((n) => n !== ""))];
  if (names.length > MAX_CALL_NAMES)
    return { ok: false, error: "too_many", message: `Bạn đang nhập ${names.length} cách. Chỉ dùng được tối đa ${MAX_CALL_NAMES}, bỏ bớt rồi thử lại.` };
  const long = names.find((n) => [...n].length > MAX_CALL_NAME);
  if (long !== undefined)
    return { ok: false, error: "too_long", message: `“${[...long].slice(0, 20).join("").trimEnd()}…” dài quá ${MAX_CALL_NAME} ký tự. Rút ngắn rồi thử lại.` };
  return { ok: true, names };
}

export const rejectedCallNames = "Có cách gọi không dùng được. Nhập tối đa 5 cách, mỗi cách không quá 40 ký tự.";

// ---- Hộp xác nhận (AC-16, AC-24) ----

export interface DraftChannel {
  readonly workspaceId: number;
  readonly channelId: string;
  readonly name: string;
  readonly workspaceName: string;
  readonly isPrivate: boolean;
}

/** Thứ sẽ gửi, chụp lúc mở hộp: hộp nói gì thì gửi đúng thế. */
export interface Draft {
  readonly mode: "new" | "rerun";
  readonly channels: readonly DraftChannel[];
  readonly from: string;
  readonly to: string;
  readonly callNames: readonly string[];
  /** Chạy lại mà lựa chọn đang có trên trang khác memo cũ. */
  readonly replaces: boolean;
  /** Channel của memo cũ bị bỏ ra vì workspace đã gỡ, dạng `#tên · workspace`. */
  readonly removed: readonly string[];
}

export interface CurrentSelection {
  readonly selected: readonly { readonly workspaceId: number; readonly channelId: string }[];
  readonly from: string;
  readonly to: string;
  /** `true` khi người dùng chưa đụng ô "Đến ngày". */
  readonly toUntouched: boolean;
  readonly callNames: string;
}

const keysOf = (channels: readonly { readonly workspaceId: number; readonly channelId: string }[]): string =>
  channels.map((c) => `${c.workspaceId}:${c.channelId}`).sort().join(" ");

function replacesSelection(current: CurrentSelection, next: Omit<Draft, "replaces">): boolean {
  if (current.selected.length === 0 && current.from === "" && current.toUntouched && current.callNames.trim() === "") return false;
  const typed = parseCallNamesInput(current.callNames);
  return (
    keysOf(current.selected) !== keysOf(next.channels) ||
    current.from !== next.from ||
    current.to !== next.to ||
    !typed.ok ||
    typed.names.join("\n") !== next.callNames.join("\n")
  );
}

/** Lựa chọn của memo cũ, bỏ channel của workspace đã gỡ. `null`: không còn channel nào, không chạy lại được. */
export function rerunDraft(memo: Memo, current: CurrentSelection): Draft | null {
  const channels = memo.channels.filter((c) => !c.workspaceRemoved);
  if (channels.length === 0) return null;
  const next = {
    mode: "rerun" as const,
    channels: channels.map(({ workspaceId, channelId, name, workspaceName, isPrivate }) => ({ workspaceId, channelId, name, workspaceName, isPrivate })),
    from: memo.from,
    to: memo.to,
    callNames: memo.callNames,
    removed: memo.channels.filter((c) => c.workspaceRemoved).map((c) => `${channelTitle(c)} · ${c.workspaceName}`),
  };
  return { ...next, replaces: replacesSelection(current, next) };
}

export const canRerun = (memo: Memo): boolean => memo.status !== "running" && memo.status !== "done";

export const startBody = (draft: Draft) => ({
  channels: draft.channels.map(({ workspaceId, channelId }) => ({ workspaceId, channelId })),
  from: draft.from,
  to: draft.to,
  callNames: draft.callNames,
});

// ---- Từ chối vì Slack (AC-18) ----

const TEMPORARY: readonly string[] = ["slack_unreachable", "slack_error", "slack_rate_limited"];
const CONNECTION = /^(token_rejected$|scope_|org_wide_token$|workspace_mismatch$|enterprise_)/;

export function slackCheckView(check: SlackCheck): { readonly kind: "connection" | "temporary"; readonly message: string } {
  if (!TEMPORARY.includes(check.reason) && CONNECTION.test(check.reason)) return { kind: "connection", message: createCopy.connection };
  if (check.reason === "slack_rate_limited") return { kind: "temporary", message: createCopy.rateLimited(check.retryAfterSec) };
  return { kind: "temporary", message: check.reason === "slack_unreachable" ? createCopy.unreachable : createCopy.slackError };
}

// ---- Kết quả trên khung memo (AC-22, AC-23) ----

export interface ResultLine {
  readonly message: string;
  readonly keyLink: boolean;
}

export interface ResultView {
  readonly variant: "plain" | "warning" | "error";
  readonly title: string | null;
  readonly lines: readonly ResultLine[];
  /** Câu một dòng của dạng thu gọn. */
  readonly summary: string;
}

const line = (message: string, keyLink = false): ResultLine => ({ message, keyLink });
const missingReads = (memo: Memo): number => memo.channels.filter((c) => c.read !== null && c.read !== "ok").length;

export function resultView(memo: Memo): ResultView | null {
  const total = memo.channels.length;
  const plain = (message: string, summary: string): ResultView => ({ variant: "plain", title: null, lines: [line(message)], summary });
  switch (memo.status) {
    case "running":
      return null;
    case "done":
      return memo.ai.calls === 0 ? plain(memoCopy.noMessages, memoCopy.noMessagesShort) : plain(memoCopy.done, memoCopy.done);
    case "partial": {
      const missing = missingReads(memo);
      const lines: ResultLine[] = [];
      if (missing > 0) lines.push(line(memoCopy.partialMissing(missing, total)));
      if (memo.reason !== null) {
        const reason = memoReason(memo.reason);
        lines.push(line(reason.message, reason.link === "ai_key"));
        const follow = partialFollowUp(memo.reason);
        if (follow !== null) lines.push(line(follow));
      }
      if (lines.length === 0) lines.push(line(memoCopy.partialParts));
      const summary =
        missing > 0 ? memoCopy.partialShortMissing(missing, total) : memo.reason === "too_large" ? memoCopy.partialShortTooLarge : memoCopy.partialShortParts;
      return { variant: "warning", title: memoCopy.partialTitle, lines, summary };
    }
    case "failed": {
      const reason = memoReason(memo.reason);
      return { variant: "error", title: memoCopy.failedTitle, lines: [line(reason.message, reason.link === "ai_key")], summary: memoCopy.failedShort };
    }
    case "cancelled":
      return memo.reason === WORKSPACE_REMOVED_REASON ? plain(memoCopy.removed, memoCopy.removedShort) : plain(memoCopy.cancelled, memoCopy.cancelledShort);
    case "interrupted": {
      const rerunnable = memo.channels.some((c) => !c.workspaceRemoved);
      return { variant: "warning", title: memoCopy.interruptedTitle, lines: [line(memoCopy.interrupted(rerunnable))], summary: memoCopy.interruptedShort };
    }
  }
}

/** Các câu "đã dùng AI bao nhiêu". Số gateway không báo thì nói không có, không hiện 0. */
export function usageLines(memo: Memo): readonly string[] {
  if (memo.status === "running") return [];
  const { calls, inputTokens: input, outputTokens: output } = memo.ai;
  // Hai ca app không ghi được số đo: không nói là 0.
  const unrecorded = memo.status === "interrupted" || (memo.status === "failed" && memo.reason === "internal");
  if (calls === 0) {
    if (unrecorded) return [memoCopy.usageUnrecorded];
    // `done` và `no_channel_read` đã nói "chưa gửi gì tới AI".
    return memo.status === "done" || memo.reason === "no_channel_read" ? [] : [memoCopy.usageNoCall];
  }
  const n = formatCount(calls);
  const count =
    input !== null && output !== null
      ? memoCopy.usageBoth(n, formatCount(input), formatCount(output))
      : input !== null
        ? memoCopy.usageNoOutput(n, formatCount(input))
        : output !== null
          ? memoCopy.usageNoInput(n, formatCount(output))
          : memoCopy.usageNone(n);
  const mayMiss = memo.status !== "done" && (input !== null || output !== null);
  return [count, ...(mayMiss ? [memoCopy.usageMayMiss] : []), ...(unrecorded ? [memoCopy.usageUnrecorded] : [])];
}

/** Một dòng channel của khung memo; `problem` chỉ có khi đọc không được. */
export const channelRead = (channel: MemoChannel): { readonly message: string; readonly connect: boolean } | null =>
  channel.read === null || channel.read === "ok" ? null : channelReadProblem(channel.read, channel.workspaceName);

// ---- AI chưa dùng được (AC-14) ----

export interface AiNoticeView {
  readonly title: string;
  readonly message: string;
  readonly link: "ai_key" | "ai_settings" | "slack_settings" | null;
}

export function aiNoticeView(reason: string, isAdmin: boolean): AiNoticeView {
  const adminOnly = (title: string, message: string, other: string, link: "ai_settings" | "slack_settings"): AiNoticeView =>
    isAdmin ? { title, message, link } : { title, message: other, link: null };
  switch (reason) {
    case "key_not_set":
      return {
        title: "Cần có key AI để tạo memo",
        message: "Bạn chưa có key AI, app cũng không có key chung dùng được. Thêm key của bạn, hoặc báo admin nếu bạn không có key.",
        link: "ai_key",
      };
    case "key_needs_reentry":
      return { title: "Cần nhập lại key AI", message: "Bridge Tools không còn đọc được key AI đã lưu của bạn. Dán lại key để tạo memo.", link: "ai_key" };
    case "shared_key_off":
      return {
        title: "Cần có key AI của riêng bạn",
        message: "Key chung của app không dùng được để tạo memo. Thêm key của bạn, hoặc báo admin nếu bạn không có key.",
        link: "ai_key",
      };
    case "base_url_not_set":
    case "base_url_needs_reentry":
      return adminOnly("App chưa có địa chỉ AI dùng được", "Cần đặt lại địa chỉ AI ở trang Cài đặt AI.", "Admin cần đặt lại địa chỉ AI. Hãy báo admin.", "ai_settings");
    case "gateway_not_confirmed":
      return adminOnly(
        "Địa chỉ AI chưa được xác nhận",
        "Cần admin xác nhận địa chỉ AI được nhận nội dung Slack. Xác nhận ở trang Cài đặt Slack.",
        "Admin cần xác nhận địa chỉ AI được nhận nội dung Slack. Hãy báo admin.",
        "slack_settings",
      );
    case "gateway_changed":
      return adminOnly(
        "Địa chỉ AI đã đổi, cần xác nhận lại",
        "Địa chỉ AI đã đổi sau lần admin xác nhận. Xác nhận lại ở trang Cài đặt Slack.",
        "Địa chỉ AI đã đổi sau lần admin xác nhận. Hãy báo admin xác nhận lại.",
        "slack_settings",
      );
    default:
      return { title: "AI chưa dùng được", message: "Hiện chưa tạo được memo. Hãy báo admin.", link: null };
  }
}
