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
