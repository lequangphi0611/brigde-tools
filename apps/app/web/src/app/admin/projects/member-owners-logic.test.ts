import { describe, expect, it } from "vitest";
import { draftOf, editDraft, linesOf, ownersBlockState, savedText, saveErrorText, saveResultOf, syncDraft } from "./member-owners-logic.ts";

describe("118 UI-7 saveResultOf", () => {
  const lines = linesOf("fake\n\nbad owner ");
  it("gửi mọi dòng như đã gõ, kể cả dòng trống", () => {
    expect(lines).toEqual(["fake", "", "bad owner "]);
    expect(linesOf("a\r\nb")).toEqual(["a", "b"]);
    expect(linesOf("")).toEqual([""]);
  });
  it("200 → owners đã chuẩn hoá", () => {
    expect(saveResultOf(200, { owners: ["Fake", "acme"] }, lines)).toEqual({ kind: "ok", owners: ["Fake", "acme"] });
    expect(saveResultOf(200, { owners: [1] }, lines)).toEqual({ kind: "error", error: { code: "unknown" } });
  });
  it("400 invalid_owner: index tính cả dòng trống, trích dòng đã trim", () => {
    expect(saveResultOf(400, { error: "invalid_owner", index: 2 }, lines)).toEqual({ kind: "error", error: { code: "invalid_owner", index: 2, line: "bad owner" } });
    expect(saveResultOf(400, { error: "invalid_owner", index: 9 }, lines)).toEqual({ kind: "error", error: { code: "unknown" } });
  });
  it("too_many, invalid_input, 5xx, mạng → mã tương ứng", () => {
    expect(saveResultOf(400, { error: "too_many" }, lines)).toEqual({ kind: "error", error: { code: "too_many" } });
    expect(saveResultOf(400, { error: "invalid_input" }, lines)).toEqual({ kind: "error", error: { code: "unknown" } });
    expect(saveResultOf(500, undefined, lines)).toEqual({ kind: "error", error: { code: "unknown" } });
    expect(saveResultOf(null, undefined, lines)).toEqual({ kind: "error", error: { code: "unknown" } });
  });
});

describe("118 UI-7 copy", () => {
  it("câu lỗi theo mã", () => {
    expect(saveErrorText({ code: "invalid_owner", index: 1, line: "bad owner" })).toBe(
      "Dòng 2 (“bad owner”) không phải login GitHub hợp lệ: chỉ gồm chữ, số, dấu chấm, gạch ngang, gạch dưới, bắt đầu bằng chữ hoặc số, tối đa 100 ký tự.",
    );
    expect(saveErrorText({ code: "too_many" })).toBe("Danh sách quá 50 owner. Bớt owner rồi lưu lại.");
    expect(saveErrorText({ code: "unknown" })).toBe("Không lưu được danh sách owner, hãy thử lại.");
  });
  it("câu đã lưu", () => {
    expect(savedText(2)).toBe("Đã lưu. Member tự thêm được board của 2 owner.");
    expect(savedText(0)).toBe("Đã lưu. Member không tự thêm được board nào.");
  });
  it("trạng thái khối theo danh sách đã lưu", () => {
    expect(ownersBlockState("loading", null)).toBe("loading");
    expect(ownersBlockState("error", null)).toBe("error");
    expect(ownersBlockState("ok", [])).toBe("empty");
    expect(ownersBlockState("ok", ["fake"])).toBe("set");
  });
});

describe("118 UI-7 ô nhập", () => {
  it("điền sẵn danh sách đã lưu; server đổi khi ô chưa sửa → theo server; đã sửa → giữ chữ", () => {
    const d = draftOf(["Fake", "acme"]);
    expect(d.text).toBe("Fake\nacme");
    expect(syncDraft(d, ["Fake", "acme"])).toBe(d);
    expect(syncDraft(d, ["x"]).text).toBe("x");
    const edited = editDraft(d, "Fake\nnew");
    expect(syncDraft(edited, ["x"])).toBe(edited);
  });
});
