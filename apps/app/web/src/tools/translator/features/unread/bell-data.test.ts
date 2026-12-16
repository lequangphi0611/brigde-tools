import { describe, expect, it } from "vitest";
import { toBellData } from "./bell-data.ts";

const base = { id: "I_A", repo: "acme/web", number: 12, titleSource: "題", projectTitle: "Fake Project", at: "2026-12-01T03:00:00Z" };

describe("toBellData", () => {
  it("title Việt khi có bản dịch, Nhật khi chưa; nhãn repo#number; link theo id", () => {
    const data = toBellData({
      count: 3,
      asOf: "2026-12-01T03:01:00Z",
      items: [
        { ...base, titleTranslation: { text: "[vi] 題", stale: false } },
        { ...base, id: "I_B", repo: null, number: null, titleTranslation: null },
      ],
    });
    expect(data.count).toBe(3);
    expect(data.asOf).toBe("2026-12-01T03:01:00Z");
    expect(data.entries[0]).toMatchObject({ id: "I_A", to: "/issues/$id", params: { id: "I_A" }, title: "[vi] 題", titleLang: "vi", label: "acme/web#12" });
    expect(data.entries[1]).toMatchObject({ title: "題", titleLang: "ja", label: null });
  });
});

describe("104 AC-9 dòng trạng thái GitHub của chuông", () => {
  const dto = { count: 0, asOf: "2026-12-01T03:01:00Z", items: [] };

  it("unmatched → câu chưa khớp, không login, lối /account", () => {
    expect(toBellData({ ...dto, github: { state: "unmatched" } }).status).toEqual({
      state: "unmatched",
      text: "Chưa khớp GitHub, đang hiện tất cả",
      login: null,
      link: { to: "/account", label: "Sửa GitHub login" },
    });
  });

  it("matched → kèm login GitHub trả về; câu \"Đang lọc theo \" (105 D-7), link \"Đổi\"", () => {
    const data = toBellData({ ...dto, github: { state: "matched", login: "Fake-User" } });
    expect(data.status).toEqual({ state: "matched", text: "Đang lọc theo ", login: "Fake-User", link: { to: "/account", label: "Đổi" } });
    expect(data.emptyText).toBe("Không có issue liên quan chưa đọc.");
  });

  it("105 AC-13: unmatched hoặc vắng github → không có emptyText (shell giữ câu 006b)", () => {
    expect("emptyText" in toBellData({ ...dto, github: { state: "unmatched" } })).toBe(false);
    expect("emptyText" in toBellData(dto)).toBe(false);
  });

  it("server không trả github → không có dòng trạng thái", () => {
    expect("status" in toBellData(dto)).toBe(false);
  });
});

describe("109 AC-5 lý do trên mục chuông, câu phụ khi rỗng", () => {
  const dto = { count: 1, asOf: "2026-12-01T03:01:00Z" };
  const reasonFor = (reasons: readonly string[] | null | undefined) =>
    toBellData({ ...dto, items: [{ ...base, titleTranslation: null, ...(reasons !== undefined ? { reasons } : {}) }] }).entries[0]?.reason;

  it("lý do chính: mã đầu tiên có nhãn", () => {
    expect(reasonFor(["assigned", "mentioned"])).toEqual({ code: "assigned", text: "Được assign" });
    expect(reasonFor(["mentioned"])).toEqual({ code: "mentioned", text: "Mention bạn" });
    expect(reasonFor(["commented"])).toEqual({ code: "commented", text: "Bạn đã comment" });
    expect(reasonFor(["interested"])).toEqual({ code: "interested", text: "Bạn đang quan tâm" });
    expect(reasonFor(["pinned-chua-biet", "commented"])).toEqual({ code: "commented", text: "Bạn đã comment" });
  });

  it("mã lạ, rỗng, null, vắng → không có reason", () => {
    for (const reasons of [["chi-ma-la"], ["toString"], [], null, undefined]) {
      const entry = toBellData({ ...dto, items: [{ ...base, titleTranslation: null, ...(reasons !== undefined ? { reasons } : {}) }] }).entries[0];
      expect(entry && "reason" in entry, JSON.stringify(reasons)).toBe(false);
    }
  });

  it("matched → emptyHint của người đã khớp; unmatched hoặc vắng github → không có emptyHint", () => {
    const empty = { count: 0, asOf: dto.asOf, items: [] };
    expect(toBellData({ ...empty, github: { state: "matched", login: "fake-user" } }).emptyHint).toBe(
      "Issue assign cho bạn, có @bạn, có comment của bạn hoặc bạn đang quan tâm sẽ hiện ở đây.",
    );
    expect("emptyHint" in toBellData({ ...empty, github: { state: "unmatched" } })).toBe(false);
    expect("emptyHint" in toBellData(empty)).toBe(false);
  });
});
