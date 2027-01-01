import { describe, expect, it } from "vitest";
import { checkBody, MAX_BODY_CHARS } from "./message.ts";

describe("checkBody (223 AC-5)", () => {
  it("cắt hai đầu, giữ xuống dòng, đổi mọi kiểu xuống dòng thành \\n, bỏ ký tự điều khiển", () => {
    expect(checkBody("  Jira đang lỗi.\r\n\r\nLát nữa log lại\rnhé \u0000\u0007 ")).toEqual({ ok: true, body: "Jira đang lỗi.\n\nLát nữa log lại\nnhé" });
  });

  it("bỏ nửa ký tự lẻ, giữ emoji đủ hai nửa", () => {
    expect(checkBody("a\ud800b 😀")).toEqual({ ok: true, body: "ab 😀" });
  });

  it("trống, chỉ khoảng trắng, hoặc chỉ ký tự không nhìn thấy → body_required", () => {
    for (const raw of ["", "  \n\t ", "\u200b\u2060", "\u00a0\u3000", "\u0000"]) expect(checkBody(raw)).toEqual({ ok: false, error: "body_required" });
  });

  it("trần đếm theo code point sau khi cắt: 1.000 emoji vẫn được, thêm một ký tự thì không", () => {
    expect(checkBody(` ${"😀".repeat(MAX_BODY_CHARS)} `)).toMatchObject({ ok: true });
    expect(checkBody("a".repeat(MAX_BODY_CHARS + 1))).toEqual({ ok: false, error: "body_too_long" });
  });
});
