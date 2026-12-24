import { describe, expect, it } from "vitest";
import { parseVnDate } from "../../../../../shared/vn-date.ts";
import type { CatchupChannel } from "./channel-list.ts";
import { resolveSelection, selectionInputProblem, type ChannelRef } from "./memo-selection.ts";

const TODAY = parseVnDate("2026-12-24")!;
const ref = (workspaceId: number, channelId: string): ChannelRef => ({ workspaceId, channelId });
const refs = (n: number) => Array.from({ length: n }, (_, i) => ref(1, `C${i}`));
const problem = (from: string, to: string, channels = refs(1)) => selectionInputProblem({ channels, from, to }, TODAY)?.reason ?? null;

describe("175 AC-5 số channel và khoảng ngày", () => {
  it("1–5 channel", () => {
    expect([0, 1, 5, 6].map((n) => problem("2026-12-01", "2026-12-07", refs(n)))).toEqual(["no_channel", null, null, "too_many_channels"]);
  });

  it("ngày có thật, đúng thứ tự, tối đa 60 ngày, không ở tương lai; hôm nay được chọn", () => {
    expect(problem("2026-12-24", "2026-12-24")).toBeNull();
    expect(problem("2026-10-26", "2026-12-24")).toBeNull(); // đúng 60 ngày
    expect(problem("2026-10-25", "2026-12-24")).toBe("range_too_long");
    expect(problem("2026-12-24", "2026-12-25")).toBe("date_in_future");
    expect(problem("2026-12-08", "2026-12-07")).toBe("from_after_to");
    for (const bad of ["2026-02-30", "2026-1-1", "24/12/2026", "", "2026-12-01T00:00"]) expect([bad, problem(bad, "2026-12-07")]).toEqual([bad, "bad_date"]);
  });
});

describe("175 AC-6 đối chiếu channel", () => {
  const shared: CatchupChannel = { workspaceId: 1, channelId: "C9", name: "chung", isPrivate: false, isExternal: false, alsoInWorkspaceIds: [2] };
  const own: CatchupChannel = { ...shared, workspaceId: 2, channelId: "C2", name: "rieng", alsoInWorkspaceIds: [] };
  const resolve = (...channels: ChannelRef[]) => resolveSelection({ channels, from: "2026-12-01", to: "2026-12-07" }, [shared, own]);

  it("đạt: giữ thứ tự người chọn; chỉ ra qua workspace đã gộp cũng được", () => {
    expect(resolve(ref(2, "C2"), ref(2, "C9"))).toEqual({ ok: true, selection: { channels: [own, shared], from: "2026-12-01", to: "2026-12-07" } });
  });

  it("không có trong danh sách, đúng mã nhưng sai workspace, chọn hai lần kể cả qua hai workspace", () => {
    expect(resolve(ref(2, "C2"), ref(1, "C7"))).toEqual({ ok: false, problem: { reason: "channel_not_member", workspaceId: 1, channelId: "C7" } });
    expect(resolve(ref(1, "C2"))).toEqual({ ok: false, problem: { reason: "channel_not_member", workspaceId: 1, channelId: "C2" } });
    expect(resolve(ref(1, "C9"), ref(2, "C9"))).toEqual({ ok: false, problem: { reason: "channel_duplicate", workspaceId: 2, channelId: "C9" } });
  });

  it("176 AC-3 channel chung với tổ chức khác: chặn, kể cả khi chọn cùng channel hợp lệ hay chỉ ra qua workspace đã gộp", () => {
    const external: CatchupChannel = { ...shared, channelId: "C8", isExternal: true };
    const pick = (...channels: ChannelRef[]) => resolveSelection({ channels, from: "2026-12-01", to: "2026-12-07" }, [own, external]);
    for (const workspaceId of [1, 2]) expect(pick(ref(2, "C2"), ref(workspaceId, "C8"))).toEqual({ ok: false, problem: { reason: "channel_external", workspaceId, channelId: "C8" } });
  });

  it("176 AC-3 Slack không nói rõ channel có chung với tổ chức khác không: chặn, lý do riêng", () => {
    const unknown: CatchupChannel = { ...own, isExternal: null };
    expect(resolveSelection({ channels: [ref(2, "C2")], from: "2026-12-01", to: "2026-12-07" }, [unknown])).toEqual({ ok: false, problem: { reason: "channel_sharing_unknown", workspaceId: 2, channelId: "C2" } });
  });
});
