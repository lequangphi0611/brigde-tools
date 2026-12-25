import { describe, expect, it } from "vitest";
import type { SlackChannel } from "../../../shared/ports/slack-gateway.port.ts";
import { findChannel, mergeChannels } from "./channel-list.ts";

const ch = (id: string, name: string, over: Partial<SlackChannel> = {}): SlackChannel => ({ id, name, isPrivate: false, isOrgShared: false, isExtShared: false, ...over });
const row = (workspaceId: number, channelId: string, name: string, over: object = {}) => ({ workspaceId, channelId, name, isPrivate: false, isExternal: false, alsoInWorkspaceIds: [], ...over });

describe("175 AC-2 gộp danh sách channel", () => {
  it("một danh sách xếp theo tên; trùng tên khác mã thì giữ cả hai, theo thứ tự workspace", () => {
    expect(
      mergeChannels([
        { workspaceId: 2, channels: [ch("C2", "general"), ch("C3", "zeta")] },
        { workspaceId: 1, channels: [ch("C1", "general"), ch("G1", "alpha", { isPrivate: true })] },
      ]),
    ).toEqual([row(1, "G1", "alpha", { isPrivate: true }), row(2, "C2", "general"), row(1, "C1", "general"), row(2, "C3", "zeta")]);
    expect(mergeChannels([])).toEqual([]);
  });
});

describe("175 AC-3 bỏ trùng channel dùng chung", () => {
  it("cùng mã và cả hai bên đánh dấu dùng chung: một dòng, tên của workspace đứng trước; riêng tư hay ngoài tổ chức ở một bên là đủ", () => {
    const merged = mergeChannels([
      { workspaceId: 1, channels: [ch("C9", "chung", { isOrgShared: true })] },
      { workspaceId: 2, channels: [ch("C9", "ten-khac", { isExtShared: true, isPrivate: true })] },
      { workspaceId: 3, channels: [ch("C9", "chung", { isOrgShared: true })] },
    ]);
    expect(merged).toEqual([row(1, "C9", "chung", { isPrivate: true, isExternal: true, alsoInWorkspaceIds: [2, 3] })]);
    for (const workspaceId of [1, 2, 3]) expect(findChannel(merged, { workspaceId, channelId: "C9" })).toBe(merged[0]);
    expect(findChannel(merged, { workspaceId: 4, channelId: "C9" })).toBeNull();
    expect(findChannel(merged, { workspaceId: 1, channelId: "C8" })).toBeNull();
  });

  it("176 AC-3 một bên không nói rõ có chung với tổ chức khác không: dòng gộp là chưa rõ, trừ khi bên kia nói có", () => {
    const merged = (...flags: Array<boolean | null>) => mergeChannels(flags.map((isExtShared, i) => ({ workspaceId: i + 1, channels: [ch("C9", "chung", { isOrgShared: true, isExtShared })] })));
    expect([merged(false, null), merged(null, false), merged(null, true, false), merged(false, false)].map((rows) => rows.map((c) => c.isExternal))).toEqual([[null], [null], [true], [false]]);
    expect(mergeChannels([{ workspaceId: 1, channels: [ch("C8", "x", { isExtShared: null })] }])).toEqual([row(1, "C8", "x", { isExternal: null })]);
  });

  it("cùng mã nhưng một bên không đánh dấu dùng chung: giữ cả hai dòng", () => {
    const merged = mergeChannels([
      { workspaceId: 1, channels: [ch("C9", "a", { isOrgShared: true })] },
      { workspaceId: 2, channels: [ch("C9", "b")] },
    ]);
    expect(merged.map((c) => [c.workspaceId, c.alsoInWorkspaceIds])).toEqual([[1, []], [2, []]]);
  });

  it("Slack trả lại một channel ở hai trang của cùng workspace: một dòng", () => {
    const c = ch("C9", "a", { isOrgShared: true });
    expect(mergeChannels([{ workspaceId: 1, channels: [c, ch("C8", "b"), c, ch("C8", "b")] }])).toEqual([row(1, "C9", "a"), row(1, "C8", "b")]);
  });
});
