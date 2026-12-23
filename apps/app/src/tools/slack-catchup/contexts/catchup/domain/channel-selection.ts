/**
 * Chọn channel (170, ADR-0070): người chạy đưa 1–5 channel ID; code chỉ nhận ID nằm trong danh sách channel của chính token
 * (`users.conversations`). Mọi lần đọc tin chỉ mang channel đã qua bước này.
 */
export const MAX_SELECTED_CHANNELS = 5;

export function isSlackChannelId(id: string): boolean {
  return /^[CG][A-Z0-9]{8,20}$/.test(id);
}

export interface SelectableChannel {
  readonly id: string;
}

export type ChannelSelection<C extends SelectableChannel> =
  | { readonly ok: true; readonly channels: readonly C[] }
  | { readonly ok: false; readonly reason: "channel_not_member"; readonly index: number };

/** Giữ thứ tự người chạy đưa; `index` bắt đầu từ 1 (số thứ tự in ra màn hình, không in ID). */
export function selectChannels<C extends SelectableChannel>(requested: readonly string[], available: readonly C[]): ChannelSelection<C> {
  const byId = new Map(available.map((c) => [c.id, c]));
  const channels: C[] = [];
  for (const [i, id] of requested.entries()) {
    const c = byId.get(id);
    if (c === undefined) return { ok: false, reason: "channel_not_member", index: i + 1 };
    channels.push(c);
  }
  return { ok: true, channels };
}
