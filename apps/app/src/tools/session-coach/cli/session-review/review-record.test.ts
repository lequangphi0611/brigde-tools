import { describe, expect, it } from "vitest";
import { readState, sentText } from "./review-record.ts";

const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);
const ORIGINAL = "# Hồ sơ\n\nd1 | phút 0 | User: «sửa giúp trang đặt hàng của Hoa Mai»\nd2 | phút 3 | Claude: «vâng, mình sửa»\n";
const sent = (s: string) => sentText(bytes(s), ORIGINAL);

describe("gửi đúng thứ admin đã xem (203 AC-3)", () => {
  it("không sửa gì: đúng từng ký tự, kể cả khi Notepad đổi xuống dòng và thêm BOM", () => {
    const same = { ok: true, text: ORIGINAL, removed: 0 };
    expect(sent(ORIGINAL)).toEqual(same);
    expect(sent(`\uFEFF${ORIGINAL.replaceAll("\n", "\r\n")}`)).toEqual(same);
    expect(sent(ORIGINAL.trimEnd())).toEqual(same);
  });

  it("xoá bớt chữ, xoá một phần của từ, xoá cả dòng: gửi bản đã xoá", () => {
    expect(sent(ORIGINAL.replace(" của Hoa Mai", ""))).toEqual({ ok: true, text: ORIGINAL.replace(" của Hoa Mai", ""), removed: 12 });
    expect(sent(ORIGINAL.replace("Hoa Mai»", "»")).ok).toBe(true);
    expect(sent(ORIGINAL.replace(" trang đặt hàng của ", "")).ok).toBe(true);
    expect(sent(ORIGINAL.replace(/^d2.*\n/m, "")).ok).toBe(true);
  });

  it.each([
    ["thêm ghi chú", ORIGINAL.replace("vâng,", "vâng, (dự án X)")],
    ["thay chữ", ORIGINAL.replace("Hoa Mai", "khách")],
    ["chữ mới dính vào chữ cũ", ORIGINAL.replace("Mai»", "Maicongty»")],
    ["thêm dòng", `${ORIGINAL}ghi chú của tôi\n`],
    ["đổi thứ tự dòng", ORIGINAL.split("\n").reverse().join("\n")],
  ])("%s: không gửi", (_n, text) => expect(sent(text)).toEqual({ ok: false, reason: "added" }));

  it("xoá một khúc bất kỳ, kể cả từ giữa dòng này tới giữa dòng kia: luôn gửi được", () => {
    const text = "d1 | phút 0 | User: «sửa giúp trang đặt hàng của anh Hoa Mai, thêm nút lưu (không gấp) ở trang chủ»\nd2 | phút 3 | Claude: «vâng, mình sửa ngay ở trang này»\n";
    const cuts = [0, ...[...text.matchAll(/\s+|(?=[^\s\p{L}\p{N}])|(?<=[^\s\p{L}\p{N}])/gu)].map((m) => m.index), text.length];
    const refused = cuts.flatMap((i) => cuts.flatMap((j) => (j > i && (text.slice(0, i) + text.slice(j)).trim() !== "" && !sentText(bytes(text.slice(0, i) + text.slice(j)), text).ok ? [text.slice(i, j)] : [])));
    expect(refused).toEqual([]);
  });

  it("một dòng chép lại hai lần, hay chữ lấy từ giữa một từ, là chữ mới", () => {
    const [, , first = ""] = ORIGINAL.split("\n");
    expect(sent(ORIGINAL.replace(first, `${first}\n${first}`)).ok).toBe(false);
    expect(sent(ORIGINAL.replace("Claude", "laud")).ok).toBe(false);
  });

  it("trống hoặc sai bảng mã thì không gửi", () => {
    expect(sent(" \n")).toEqual({ ok: false, reason: "empty" });
    expect(sentText(new Uint8Array([0x63, 0xe9, 0x20, 0xff]), ORIGINAL)).toEqual({ ok: false, reason: "encoding" });
  });

  it("sổ ghi: chưa có thì trống, hỏng thì null chứ không coi như đã đồng ý", () => {
    expect(readState(null)).toEqual({ recipient: null, parts: null, sends: [] });
    expect(readState(bytes("{"))).toBeNull();
    expect(readState(bytes('{"recipient":3}'))).toBeNull();
  });
});
