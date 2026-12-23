import { describe, expect, it } from "vitest";
import { findReaderMentions, type MentionSource } from "./reader-mentions.ts";

const reader = { slackUserId: "U0READER", name: "Phi", callNames: ["anh Quang", "PQ"] };
const m = (code: string, text: string, extra: Partial<MentionSource> = {}): MentionSource => ({ code, userId: "U0PEER", text, beforePeriod: false, ...extra });

describe("tin nhắc tên người đọc do code lọc (172 AC-6)", () => {
  it("bắt tag <@mã> (kể cả dạng có tên sau |), tên và cách gọi đứng riêng thành từ, không phân biệt hoa thường", () => {
    const out = findReaderMentions(
      [
        m("m1", "nhờ <@U0READER> xem giúp"),
        m("m2", "<@U0READER|phi> ơi"),
        m("m3", "Anh quang check PR nhé"),
        m("m4", "phi: deploy chưa?"),
        m("m5", "pq, review giúp"),
        m("m6", "<@U0READER2> không phải người đọc"),
        m("m7", "Philip và PQA không phải cách gọi"),
        m("m8", "PHÍ ship tăng"),
      ],
      reader,
    );
    expect(out).toEqual([
      { code: "m1", kind: "tag" },
      { code: "m2", kind: "tag" },
      { code: "m3", kind: "name" },
      { code: "m4", kind: "name" },
      { code: "m5", kind: "name" },
    ]);
  });

  it("bỏ tin của chính người đọc và tin bối cảnh trước kỳ nghỉ", () => {
    expect(findReaderMentions([m("m1", "<@U0READER> tự nhắc", { userId: "U0READER" }), m("m2", "<@U0READER> cũ", { beforePeriod: true })], reader)).toEqual([]);
  });

  it("không có tên, không cách gọi: chỉ bắt tag; ký tự đặc biệt trong cách gọi không làm hỏng biểu thức", () => {
    expect(findReaderMentions([m("m1", "Phi ơi"), m("m2", "<@U0READER>")], { slackUserId: "U0READER", name: null, callNames: [] })).toEqual([{ code: "m2", kind: "tag" }]);
    expect(findReaderMentions([m("m1", "gọi a.b (c) nhé")], { slackUserId: "U0READER", name: null, callNames: ["a.b (c)"] })).toEqual([{ code: "m1", kind: "name" }]);
  });
});
