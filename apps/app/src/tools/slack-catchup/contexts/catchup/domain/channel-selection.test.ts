import { describe, expect, it } from "vitest";
import { isSlackChannelId, selectChannels } from "./channel-selection.ts";

describe("chọn channel (145 AC-8)", () => {
  const available = [{ id: "C01AAAAAAA" }, { id: "G01BBBBBBB" }, { id: "C01CCCCCCC" }];

  it("giữ thứ tự người chạy đưa", () => {
    expect(selectChannels(["C01CCCCCCC", "G01BBBBBBB"], available)).toEqual({ ok: true, channels: [{ id: "C01CCCCCCC" }, { id: "G01BBBBBBB" }] });
  });

  it("ID không có trong danh sách của token: báo số thứ tự", () => {
    expect(selectChannels(["C01AAAAAAA", "C09ZZZZZZZ"], available)).toEqual({ ok: false, reason: "channel_not_member", index: 2 });
  });

  it("dạng channel ID", () => {
    expect(isSlackChannelId("C01AAAAAAA")).toBe(true);
    expect(isSlackChannelId("G0123ABCDE")).toBe(true);
    for (const id of ["D01AAAAAAA", "c01aaaaaaa", "C01", "C01AAAAAAA ", "#general", "U01AAAAAAA"]) expect(isSlackChannelId(id)).toBe(false);
  });
});
