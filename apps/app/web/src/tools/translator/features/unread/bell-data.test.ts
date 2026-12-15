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
