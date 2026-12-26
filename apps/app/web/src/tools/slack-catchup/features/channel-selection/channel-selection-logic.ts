import { channelTitle, dayCount, formatDate } from "../../shared/format.ts";
import { copy } from "./channel-selection-copy.ts";

export { channelTitle, dayCount, formatDate };

/** Logic thuần của màn Chọn channel (175f): đọc JSON, mã → câu và chỗ hiện, tìm theo tên, ghép lựa chọn với danh sách. */

// ---- Hợp đồng API (khai báo lại, web không import server) ----

export type FailedReason = "slack_unreachable" | "slack_error" | "slack_rate_limited" | "timeout" | "too_many_channels" | "unknown";

export type UnavailableSource =
  | { readonly state: "not_connected" }
  | { readonly state: "needs_reentry" }
  | { readonly state: "failed"; readonly reason: FailedReason; readonly retryAfterSec: number | null };

export type ChannelSource = { readonly workspaceId: number; readonly name: string } & ({ readonly state: "ready" } | UnavailableSource);

export interface Channel {
  readonly workspaceId: number;
  readonly channelId: string;
  readonly name: string;
  readonly isPrivate: boolean;
  readonly isExternal: boolean | null;
  readonly alsoInWorkspaceIds: readonly number[];
}

export interface Limits {
  readonly maxChannels: number;
  readonly maxRangeDays: number;
  readonly today: string;
}

export interface ChannelList {
  readonly sources: readonly ChannelSource[];
  readonly channels: readonly Channel[];
  readonly limits: Limits;
}

export interface ChannelRef {
  readonly workspaceId: number;
  readonly channelId: string;
}

export interface Selection {
  readonly channels: readonly Channel[];
  readonly from: string;
  readonly to: string;
}

/** Channel đã chọn; tên và tên workspace là của lần thấy cuối, để còn gọi tên được khi channel biến mất. */
export interface SelectedChannel extends ChannelRef {
  readonly name: string;
  readonly workspaceName: string;
  readonly isPrivate: boolean;
}

export type ChannelProblemReason = "channel_not_member" | "channel_external" | "channel_sharing_unknown" | "channel_duplicate";
export type InputProblemReason = "no_channel" | "too_many_channels" | "bad_date" | "from_after_to" | "range_too_long" | "date_in_future";

export type SelectionProblem =
  | { readonly reason: InputProblemReason }
  | ({ readonly reason: ChannelProblemReason } & ChannelRef)
  | { readonly reason: "workspace_not_found"; readonly workspaceId: number }
  | { readonly reason: "workspace_unavailable"; readonly workspaceId: number; readonly source: UnavailableSource };

// ---- Đọc JSON ----

const FAILED_REASONS: readonly string[] = ["slack_unreachable", "slack_error", "slack_rate_limited", "timeout", "too_many_channels"];
const INPUT_REASONS: readonly string[] = ["no_channel", "too_many_channels", "bad_date", "from_after_to", "range_too_long", "date_in_future"];
const CHANNEL_REASONS: readonly string[] = ["channel_not_member", "channel_external", "channel_sharing_unknown", "channel_duplicate"];

const objectOf = (v: unknown): Record<string, unknown> | null => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : null);

function parseUnavailable(o: Record<string, unknown>): UnavailableSource | null {
  if (o.state === "not_connected") return { state: "not_connected" };
  if (o.state === "needs_reentry") return { state: "needs_reentry" };
  if (typeof o.state !== "string" || o.state === "ready") return null;
  // Trạng thái hay lý do lạ: vẫn là "chưa đọc được", không chặn cả trang.
  const reason = o.state === "failed" && typeof o.reason === "string" && FAILED_REASONS.includes(o.reason) ? (o.reason as FailedReason) : "unknown";
  return { state: "failed", reason, retryAfterSec: typeof o.retryAfterSec === "number" ? o.retryAfterSec : null };
}

function parseSource(raw: unknown): ChannelSource | null {
  const o = objectOf(raw);
  if (o === null || typeof o.workspaceId !== "number" || typeof o.name !== "string") return null;
  const base = { workspaceId: o.workspaceId, name: o.name };
  if (o.state === "ready") return { ...base, state: "ready" };
  const unavailable = parseUnavailable(o);
  return unavailable === null ? null : { ...base, ...unavailable };
}

function parseChannel(raw: unknown): Channel | null {
  const o = objectOf(raw);
  if (o === null || typeof o.workspaceId !== "number" || typeof o.channelId !== "string" || typeof o.name !== "string") return null;
  if (typeof o.isPrivate !== "boolean" || !Array.isArray(o.alsoInWorkspaceIds)) return null;
  return {
    workspaceId: o.workspaceId,
    channelId: o.channelId,
    name: o.name,
    isPrivate: o.isPrivate,
    // Chỉ `false` mới chọn được: giá trị lạ coi như Slack không nói rõ.
    isExternal: typeof o.isExternal === "boolean" ? o.isExternal : null,
    alsoInWorkspaceIds: o.alsoInWorkspaceIds.filter((id): id is number => typeof id === "number"),
  };
}

function parseAll<T>(raw: unknown, parse: (item: unknown) => T | null): readonly T[] | null {
  if (!Array.isArray(raw)) return null;
  const out: T[] = [];
  for (const item of raw) {
    const parsed = parse(item);
    if (parsed === null) return null;
    out.push(parsed);
  }
  return out;
}

/** Sai dạng → `null` (coi như lỗi tải, không vẽ danh sách đoán). */
export function parseChannelList(json: unknown): ChannelList | null {
  const o = objectOf(json);
  const limits = objectOf(o?.limits);
  const sources = parseAll(o?.sources, parseSource);
  const channels = parseAll(o?.channels, parseChannel);
  if (sources === null || channels === null || limits === null) return null;
  const { maxChannels, maxRangeDays, today } = limits;
  if (typeof maxChannels !== "number" || typeof maxRangeDays !== "number" || typeof today !== "string") return null;
  return { sources, channels, limits: { maxChannels, maxRangeDays, today } };
}

export function parseSelection(raw: unknown): Selection | null {
  const o = objectOf(raw);
  const channels = parseAll(o?.channels, parseChannel);
  if (o === null || channels === null || typeof o.from !== "string" || typeof o.to !== "string") return null;
  return { channels, from: o.from, to: o.to };
}

/** `problem` của `422 selection_invalid`; mã lạ hay thiếu trường → `null`. */
export function parseProblem(raw: unknown): SelectionProblem | null {
  const o = objectOf(raw);
  if (o === null || typeof o.reason !== "string") return null;
  if (INPUT_REASONS.includes(o.reason)) return { reason: o.reason as InputProblemReason };
  if (typeof o.workspaceId !== "number") return null;
  const { workspaceId } = o;
  if (o.reason === "workspace_not_found") return { reason: o.reason, workspaceId };
  if (o.reason === "workspace_unavailable") {
    const source = objectOf(o.source);
    const parsed = source === null ? null : parseUnavailable(source);
    return parsed === null ? null : { reason: o.reason, workspaceId, source: parsed };
  }
  return CHANNEL_REASONS.includes(o.reason) && typeof o.channelId === "string" ? { reason: o.reason as ChannelProblemReason, workspaceId, channelId: o.channelId } : null;
}

// ---- Workspace chưa đọc được → câu và lối đi ----

export interface SourceView {
  readonly label: string;
  readonly message: string;
  /** `reload`: nút "Tải lại" ở đầu cột; khối không có nút riêng. */
  readonly exit: "connect" | "reload" | "none";
}

export function sourceView(source: UnavailableSource): SourceView {
  if (source.state !== "failed") return { label: copy.sourceLabel[source.state], message: copy.source[source.state], exit: "connect" };
  const { reason } = source;
  return {
    label: copy.sourceLabel.failed,
    message: reason === "slack_rate_limited" ? copy.source.slack_rate_limited(source.retryAfterSec) : copy.source[reason],
    exit: reason === "too_many_channels" ? "none" : "reload",
  };
}

// ---- Dòng channel và tìm theo tên ----

export const channelKey = (ref: ChannelRef): string => `${ref.workspaceId}:${ref.channelId}`;

export type BlockReason = "channel_external" | "channel_sharing_unknown";

/** `null` = chọn được. Đừng rút thành `if (isExternal)`: `null` cũng bị chặn. */
export const blockReasonOf = (channel: Pick<Channel, "isExternal">): BlockReason | null =>
  channel.isExternal === false ? null : channel.isExternal === null ? "channel_sharing_unknown" : "channel_external";

/**
 * Bỏ dấu tiếng Việt và hoa thường; khoảng trắng và "-" coi như nhau. Chỉ bỏ dấu phụ chữ Latin (U+0300–U+036F) nên dấu âm đục tiếng Nhật
 * được giữ.
 */
const fold = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/đ/g, "d")
    .replace(/[\s-]+/g, "-");

export const searchKey = (query: string): string => fold(query.trim().replace(/^#+/, "").trim());

export function filterChannels(channels: readonly Channel[], query: string): readonly Channel[] {
  const key = searchKey(query);
  return key === "" ? channels : channels.filter((c) => fold(c.name).includes(key));
}

// ---- Ghép lựa chọn với danh sách ----

/** Cùng nghĩa `findChannel` của server: cùng mã, qua workspace của dòng hoặc workspace đã gộp vào dòng. */
export const findRow = (channels: readonly Channel[], ref: ChannelRef): Channel | null =>
  channels.find((c) => c.channelId === ref.channelId && (c.workspaceId === ref.workspaceId || c.alsoInWorkspaceIds.includes(ref.workspaceId))) ?? null;

/** Các mục đã chọn đang ứng với một dòng. */
export const selectedInRow = (selected: readonly SelectedChannel[], row: Channel): readonly SelectedChannel[] =>
  selected.filter((s) => s.channelId === row.channelId && (row.workspaceId === s.workspaceId || row.alsoInWorkspaceIds.includes(s.workspaceId)));

export interface SelectedProblem {
  readonly code: ChannelProblemReason | "source_unavailable" | "workspace_not_found";
  readonly tone: "failed" | "warning";
  readonly message: string;
}

export interface SelectedView {
  readonly entry: SelectedChannel;
  readonly title: string;
  readonly name: string;
  readonly isPrivate: boolean;
  readonly workspaceName: string;
  readonly problem: SelectedProblem | null;
}

export function channelProblem(reason: ChannelProblemReason, workspaceName: string): SelectedProblem {
  const message = reason === "channel_not_member" ? copy.problem.channel_not_member(workspaceName) : copy.problem[reason];
  return { code: reason, tone: "failed", message };
}

/** Mỗi mục đã chọn cùng tên hiện tại và điều đang sai theo danh sách mới nhất. App không tự bỏ channel (D-10). */
export function selectedViews(selected: readonly SelectedChannel[], list: Pick<ChannelList, "sources" | "channels">): readonly SelectedView[] {
  const taken = new Set<Channel>();
  return selected.map((entry) => {
    const source = list.sources.find((s) => s.workspaceId === entry.workspaceId);
    const row = findRow(list.channels, entry);
    const workspaceName = source?.name ?? entry.workspaceName;
    let problem: SelectedProblem | null = null;
    if (source === undefined) problem = { code: "workspace_not_found", tone: "failed", message: copy.problem.workspace_gone_channel(workspaceName) };
    else if (source.state !== "ready") problem = { code: "source_unavailable", tone: "warning", message: copy.problem.source_unavailable(workspaceName) };
    else if (row === null) problem = channelProblem("channel_not_member", workspaceName);
    else {
      const blocked = blockReasonOf(row);
      if (blocked !== null) problem = channelProblem(blocked, workspaceName);
      else if (taken.has(row)) problem = channelProblem("channel_duplicate", workspaceName);
      else taken.add(row);
    }
    const { name, isPrivate } = row ?? entry;
    return { entry, title: channelTitle(row ?? entry), name, isPrivate, workspaceName, problem };
  });
}

// ---- Ngày ----

export function rangeLine(from: string, to: string): string | null {
  const days = dayCount(from, to);
  return days === null ? null : copy.rangeSummary(formatDate(from), formatDate(to), days);
}

/** Dòng ngày của thanh thu gọn ở màn hẹp. */
export function collapsedRangeLine(from: string, to: string): string {
  if (from === "" && to === "") return copy.missingBoth;
  if (from === "") return copy.missingFrom;
  if (to === "") return copy.missingTo;
  return rangeLine(from, to) ?? copy.rangeSpan(formatDate(from), formatDate(to));
}

// ---- `SelectionProblem` → câu và chỗ hiện ----

export interface ProblemContext {
  readonly limits: Limits;
  /** Ngày đã gửi đi kiểm. */
  readonly from: string;
  readonly to: string;
  readonly selected: readonly SelectedChannel[];
  readonly sources: readonly ChannelSource[];
}

export type ProblemView =
  | { readonly place: "range"; readonly code: InputProblemReason; readonly message: string; readonly invalid: { readonly from: boolean; readonly to: boolean } }
  | { readonly place: "channel"; readonly key: string; readonly problem: SelectedProblem }
  | {
      readonly place: "workspace";
      readonly code: "workspace_unavailable";
      readonly workspaceId: number;
      readonly name: string;
      readonly source: UnavailableSource;
    }
  | { readonly place: "panel"; readonly code: "no_channel" | "too_many_channels" | "workspace_not_found" | "failed"; readonly message: string };

export const failedProblem: ProblemView = { place: "panel", code: "failed", message: copy.problem.failed };

export function problemView(problem: SelectionProblem, context: ProblemContext): ProblemView {
  const nameOf = (workspaceId: number): string =>
    context.sources.find((s) => s.workspaceId === workspaceId)?.name ?? context.selected.find((s) => s.workspaceId === workspaceId)?.workspaceName ?? "";
  const range = (code: InputProblemReason, message: string, from: boolean, to: boolean): ProblemView => ({ place: "range", code, message, invalid: { from, to } });
  switch (problem.reason) {
    case "no_channel":
      return { place: "panel", code: problem.reason, message: copy.problem.no_channel };
    case "too_many_channels":
      return { place: "panel", code: problem.reason, message: copy.problem.too_many_channels(context.limits.maxChannels) };
    case "bad_date": {
      const noFrom = context.from === "";
      const noTo = context.to === "";
      if (noFrom && noTo) return range(problem.reason, copy.problem.bad_date_both, true, true);
      if (noFrom) return range(problem.reason, copy.problem.bad_date_from, true, false);
      if (noTo) return range(problem.reason, copy.problem.bad_date_to, false, true);
      return range(problem.reason, copy.problem.bad_date, true, true);
    }
    case "from_after_to":
      return range(problem.reason, copy.problem.from_after_to, true, true);
    case "range_too_long":
      return range(problem.reason, copy.problem.range_too_long(context.limits.maxRangeDays), true, true);
    case "date_in_future":
      return range(problem.reason, copy.problem.date_in_future, false, true);
    case "workspace_not_found":
      return { place: "panel", code: problem.reason, message: copy.problem.workspace_not_found(nameOf(problem.workspaceId)) };
    case "workspace_unavailable":
      return { place: "workspace", code: problem.reason, workspaceId: problem.workspaceId, name: nameOf(problem.workspaceId), source: problem.source };
    default:
      return { place: "channel", key: channelKey(problem), problem: channelProblem(problem.reason, nameOf(problem.workspaceId)) };
  }
}

/**
 * Kiểm trước khi mở hộp xác nhận (176f AC-16), chỉ để khỏi mở hộp vô ích; server vẫn là nơi quyết. Một lỗi về channel và một lỗi về ngày,
 * theo thứ tự hiện.
 */
export function selectionInputProblems(input: { readonly count: number; readonly from: string; readonly to: string }, limits: Limits): readonly SelectionProblem[] {
  const { count, from, to } = input;
  const problems: SelectionProblem[] = [];
  if (count === 0) problems.push({ reason: "no_channel" });
  else if (count > limits.maxChannels) problems.push({ reason: "too_many_channels" });
  const days = dayCount(from, to);
  if (days === null) problems.push({ reason: from !== "" && to !== "" && from > to ? "from_after_to" : "bad_date" });
  else if (days > limits.maxRangeDays) problems.push({ reason: "range_too_long" });
  else if (to > limits.today) problems.push({ reason: "date_in_future" });
  return problems;
}

// ---- Focus sau khi kiểm và sau khi bỏ channel ----

/** `remove`: người dùng tự bấm bỏ một channel. Các loại còn lại là kết quả của lần kiểm, tới lúc người dùng có thể đã sang chỗ khác. */
export type FocusRequest =
  | { readonly kind: "from" | "to" | "check" | "create" | "call_names" }
  | { readonly kind: "problem" | "remove"; readonly key: string | null };

export function focusAfterCheck(view: ProblemView | null): FocusRequest {
  if (view?.place === "range") return { kind: view.invalid.from ? "from" : "to" };
  if (view?.place === "channel") return { kind: "problem", key: view.key };
  return { kind: "check" };
}

/** Chỉ thao tác của chính người dùng được chuyển focus vô điều kiện; kết quả server về thì phải hỏi `mayTakeFocus` (175f). */
export const movesFocusAlways = (request: FocusRequest): boolean => request.kind === "remove";

/** Từ ngày của khoảng `days` ngày kết thúc ở `to`, gồm cả hai đầu; `to` sai dạng → `null`. */
export function startOfRange(to: string, days: number): string | null {
  const at = /^\d{4}-\d{2}-\d{2}$/.test(to) ? Date.parse(`${to}T00:00:00Z`) : Number.NaN;
  return Number.isNaN(at) ? null : new Date(at - (days - 1) * 86_400_000).toISOString().slice(0, 10);
}
