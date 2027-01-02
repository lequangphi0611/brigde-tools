import { describe, expect, it } from "vitest";
import { machineView } from "./machine-logic.ts";
import { earlier, GB, overview, period, TODAY, unread } from "./test-data.ts";

const of = (recent = period(), before: ReturnType<typeof period> | null = earlier()) => machineView({ recent, before }, TODAY);

describe("bảng Máy chủ", () => {
  it("hai khoảng cạnh nhau, CPU kèm lúc đỉnh và mức thường gặp", () => {
    const view = of(period(), earlier({ users: 2, ramBytes: 6.8 * GB, cpuPeakAt: null, cpuUsualPercent: null }));
    expect(view.beforeHead).toEqual({ text: "7 ngày, từ 24/11 tới 30/11", sub: null });
    expect(view.recentHead.sub).toBeNull();
    expect(view.rows.map((r) => [r.metric, r.before?.value, r.recent.value, r.limit])).toEqual([
      ["users", "2", "20", null],
      ["together", "5", "5", null],
      ["cpu", "34%", "34%", "100%"],
      ["ram", "6,8 GB", "7,3 GB", "16 GB"],
      ["app-ram", "0,5 GB", "0,5 GB", null],
      ["disk", "120 GB", "120 GB", "256 GB"],
    ]);
    expect(view.rows[2]!.recent.detail).toBe("lúc 16:35 ngày 28/12. Thường ngày 21%");
    expect(view.rows[2]!.before?.detail).toBeNull();
    expect(view.notEnough).toBeNull();
    expect(view.notes).toEqual(["App không đoán được máy chịu được bao nhiêu người."]);
  });

  it("mọi trường của máy trống: dấu –, số người vẫn có", () => {
    const view = of(unread(), null);
    expect(view.rows.map((r) => [r.recent.value, r.recent.detail, r.limit])).toEqual([
      ["20", null, null],
      ["5", null, null],
      ["–", null, "100%"],
      ["–", null, "–"],
      ["–", null, null],
      ["–", null, "–"],
    ]);
    expect(view.recentHead.sub).toBe("chưa có số đo của máy");
  });

  it("chưa đủ 14 ngày; khoảng trước không có số đo thì bỏ cột", () => {
    const none = of(period(), null);
    expect(none.beforeHead).toBeNull();
    expect(none.rows[0]!.before).toBeNull();
    expect(none.notEnough).toEqual({ title: "Chưa đủ số đo để so", body: "Cần ít nhất 14 ngày số đo. Khi đủ, bảng có thêm cột của tuần trước đó." });
    const off = of(period(), unread({ from: "2026-11-24", to: "2026-11-30" }));
    expect(off.beforeHead).toBeNull();
    expect(off.notEnough).toEqual({ title: "Chưa có gì để so", body: "Từ 24/11 tới 30/11 app không có số đo ngày nào." });
    expect(off.notes).toHaveLength(1);
  });

  it("máy đã đổi và khoảng ít số đo", () => {
    const view = of(period({ measuredDays: 3, ramTotalBytes: 32 * GB }), earlier({ ramTotalBytes: 8 * GB }));
    expect(view.recentHead.sub).toBe("chỉ 3 ngày có số đo");
    expect(view.rows[3]!.limit).toBe("32 GB");
    expect(view.rows[3]!.limitBefore).toBe("trước đó 8 GB");
    expect(view.rows[5]!.limitBefore).toBeNull();
    expect(view.notes).toEqual([
      "Máy đã đổi hoặc nâng cấp giữa hai khoảng, nên chênh lệch không nói được máy nặng lên bao nhiêu.",
      "Có khoảng chỉ vài ngày số đo, nên so chưa chắc.",
      "App không đoán được máy chịu được bao nhiêu người.",
    ]);
    expect(of(period({ measuredDays: 4 }), earlier({ measuredDays: 4 })).notes).toHaveLength(1);
  });

  it("khoảng trước ít ngày đo cũng báo so chưa chắc", () => {
    const view = of(period(), earlier({ measuredDays: 2 }));
    expect(view.beforeHead?.sub).toBe("chỉ 2 ngày có số đo");
    expect(view.notes).toContain("Có khoảng chỉ vài ngày số đo, nên so chưa chắc.");
  });

  it("tuần này chưa đọc được giới hạn mà khoảng trước có: dấu –, không nói máy đã đổi", () => {
    const view = of(period({ ramTotalBytes: null, diskTotalBytes: null }), earlier());
    expect([view.rows[3]!.limit, view.rows[3]!.limitBefore, view.rows[5]!.limit, view.rows[5]!.limitBefore]).toEqual(["–", null, "–", null]);
    expect(view.notes).toHaveLength(1);
  });
});
