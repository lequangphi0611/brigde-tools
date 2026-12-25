import type { VnDate } from "../../../../../shared/vn-date.ts";
import { findChannel, type CatchupChannel } from "./channel-list.ts";
import { MAX_SELECTED_CHANNELS } from "./channel-selection.ts";
import { vnDateWindow } from "./vn-date-window.ts";

/** Lựa chọn để tạo memo (175): 1–5 channel và khoảng ngày theo giờ Việt Nam. Thuần. */
export interface ChannelRef {
  readonly workspaceId: number;
  readonly channelId: string;
}

export interface MemoSelectionInput {
  readonly channels: readonly ChannelRef[];
  readonly from: string;
  readonly to: string;
}

/** Lựa chọn đã kiểm: channel có thật trong danh sách của người chọn. */
export interface MemoSelection {
  readonly channels: readonly CatchupChannel[];
  readonly from: string;
  readonly to: string;
}

/** Sai thấy được mà không cần hỏi Slack. */
export type SelectionInputProblem = { readonly reason: "no_channel" | "too_many_channels" | "bad_date" | "from_after_to" | "range_too_long" | "date_in_future" };
/** Sai so với danh sách channel thật. */
export type SelectionChannelProblem = { readonly reason: "channel_not_member" | "channel_external" | "channel_sharing_unknown" | "channel_duplicate" } & ChannelRef;

/** Số channel và khoảng ngày; `today` là ngày VN hiện tại, được chọn. `null` = đạt. */
export function selectionInputProblem(input: MemoSelectionInput, today: VnDate): SelectionInputProblem | null {
  if (input.channels.length === 0) return { reason: "no_channel" };
  if (input.channels.length > MAX_SELECTED_CHANNELS) return { reason: "too_many_channels" };
  // Số ngày đọc lùi không ảnh hưởng tới việc khoảng ngày có hợp lệ không; 176 tự chọn khi đọc.
  const window = vnDateWindow(input.from, input.to, 0);
  if (!window.ok) return { reason: window.reason === "bad_lookback" ? "bad_date" : window.reason };
  // Cả hai đã đúng dạng YYYY-MM-DD nên so chuỗi là so ngày.
  return input.to > today ? { reason: "date_in_future" } : null;
}

/**
 * Đối chiếu với danh sách đã gộp: mỗi channel phải có thật và chỉ chọn một lần, kể cả khi được chỉ ra qua hai workspace. Channel chung với
 * tổ chức khác bị chặn (user chốt 2026-12-24, tạm thời): tin của người ngoài công ty không được gửi tới gateway AI. Slack không nói rõ thì cũng chặn.
 */
export function resolveSelection(input: MemoSelectionInput, available: readonly CatchupChannel[]): { readonly ok: true; readonly selection: MemoSelection } | { readonly ok: false; readonly problem: SelectionChannelProblem } {
  const chosen: CatchupChannel[] = [];
  for (const { workspaceId, channelId } of input.channels) {
    const channel = findChannel(available, { workspaceId, channelId });
    if (channel === null) return { ok: false, problem: { reason: "channel_not_member", workspaceId, channelId } };
    if (channel.isExternal !== false) return { ok: false, problem: { reason: channel.isExternal === null ? "channel_sharing_unknown" : "channel_external", workspaceId, channelId } };
    if (chosen.includes(channel)) return { ok: false, problem: { reason: "channel_duplicate", workspaceId, channelId } };
    chosen.push(channel);
  }
  return { ok: true, selection: { channels: chosen, from: input.from, to: input.to } };
}
