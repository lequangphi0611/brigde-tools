import type { SlackChannel } from "../../../shared/ports/slack-gateway.port.ts";

/** Danh sách channel gộp các workspace (175). Thuần. */

/** Channel của một workspace, theo thứ tự workspace trong danh sách của admin. */
export interface WorkspaceChannels {
  readonly workspaceId: number;
  readonly channels: readonly SlackChannel[];
}

/** Một dòng để chọn. `workspaceId` là workspace mà tool sẽ đọc channel qua đó. */
export interface CatchupChannel {
  readonly workspaceId: number;
  readonly channelId: string;
  readonly name: string;
  /** Riêng tư ở ít nhất một workspace đã gộp (Slack cho phép mỗi bên đặt khác nhau). */
  readonly isPrivate: boolean;
  /** Chung với tổ chức khác (Slack Connect): có tin của người ngoài công ty. `null` = Slack không nói rõ. Chỉ `false` mới chọn được. */
  readonly isExternal: boolean | null;
  /** Các workspace khác cũng có channel này; dòng của chúng đã được gộp vào đây. */
  readonly alsoInWorkspaceIds: readonly number[];
}

const isShared = (c: SlackChannel): boolean => c.isOrgShared || c.isExtShared === true;
/** Một bên nói có là có; không bên nào nói có mà còn bên không nói rõ thì vẫn là chưa rõ. */
const eitherExternal = (a: boolean | null, b: boolean | null): boolean | null => (a === true || b === true ? true : a === null || b === null ? null : false);

/**
 * Gộp và bỏ trùng channel dùng chung: cùng mã channel **và** cả hai bên đều được Slack đánh dấu dùng chung thì là một, thuộc workspace đứng
 * trước. Cùng mã mà không đánh dấu thì giữ cả hai dòng: thà thừa một dòng còn hơn giấu một channel. Xếp theo tên rồi tới thứ tự workspace.
 */
export function mergeChannels(lists: readonly WorkspaceChannels[]): readonly CatchupChannel[] {
  const merged: CatchupChannel[] = [];
  const sharedAt = new Map<string, number>();
  for (const { workspaceId, channels } of lists) {
    const seen = new Set<string>();
    for (const c of channels) {
      // Slack có thể trả lại một channel ở hai trang khi danh sách đổi giữa chừng.
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      const at = isShared(c) ? sharedAt.get(c.id) : undefined;
      const first = at === undefined ? undefined : merged[at];
      if (at !== undefined && first !== undefined) {
        merged[at] = {
          ...first,
          isPrivate: first.isPrivate || c.isPrivate,
          isExternal: eitherExternal(first.isExternal, c.isExtShared),
          alsoInWorkspaceIds: [...first.alsoInWorkspaceIds, workspaceId],
        };
        continue;
      }
      if (isShared(c)) sharedAt.set(c.id, merged.length);
      merged.push({ workspaceId, channelId: c.id, name: c.name, isPrivate: c.isPrivate, isExternal: c.isExtShared, alsoInWorkspaceIds: [] });
    }
  }
  // `sort` ổn định nên channel trùng tên giữ thứ tự workspace.
  return merged.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

/** Dòng ứng với một channel người dùng chỉ ra qua workspace nào cũng được (kể cả workspace đã bị gộp). */
export function findChannel(channels: readonly CatchupChannel[], ref: { readonly workspaceId: number; readonly channelId: string }): CatchupChannel | null {
  return channels.find((c) => c.channelId === ref.channelId && (c.workspaceId === ref.workspaceId || c.alsoInWorkspaceIds.includes(ref.workspaceId))) ?? null;
}
