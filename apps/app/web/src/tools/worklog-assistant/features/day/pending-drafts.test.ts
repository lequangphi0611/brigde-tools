import { describe, expect, it } from "vitest";
import { parsePendingDrafts, pendingDraftsView } from "./pending-drafts.ts";

const days = (...dates: string[]) => dates.map((date) => ({ date, lines: 1, minutes: 90 }));

describe("nháp ở nhiều ngày (192 AC-32)", () => {
  it("dưới hai ngày thì không hiện; từ hai ngày: tổng giờ, link mới nhất trước, ngày đang xem không phải link", () => {
    expect(pendingDraftsView(undefined, null)).toBeNull();
    expect(pendingDraftsView({ today: "2026-12-11", days: days("2026-12-11") }, null)).toBeNull();
    const v = pendingDraftsView({ today: "2026-12-11", days: days("2026-12-11", "2026-12-09") }, "2026-12-11");
    expect(v).toMatchObject({ text: "Còn nháp chưa log ở 2 ngày, tổng 3h", more: null, logLabel: "Log cả 2 ngày…", dates: ["2026-12-09", "2026-12-11"] });
    expect(v?.links.map((l) => [l.label, l.current])).toEqual([["11/12", true], ["09/12", false]]);
  });
  it("quá bốn ngày thì gộp phần còn lại, nút vẫn log mọi ngày", () => {
    const v = pendingDraftsView({ today: "2026-12-11", days: days("2026-12-11", "2026-12-10", "2026-12-09", "2026-12-08", "2026-12-07", "2026-12-04") }, null);
    expect([v?.links.length, v?.more, v?.dates.length]).toEqual([4, "và 2 ngày khác", 6]);
  });
  it("JSON sai dạng → null", () => {
    expect(parsePendingDrafts({ today: "2026-12-11", days: [{ date: "2026-12-10", lines: 1, minutes: 0 }] })).not.toBeNull();
    for (const bad of [null, {}, { today: "x", days: [] }, { today: "2026-12-11", days: [{ date: "2026-12-10", lines: -1, minutes: 0 }] }]) expect(parsePendingDrafts(bad)).toBeNull();
  });
});
