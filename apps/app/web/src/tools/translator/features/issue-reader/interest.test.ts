import { describe, expect, it } from "vitest";
import { INTEREST_COPY, interestControlView } from "./interest.ts";

describe("106 AC-8 nút Quan tâm: logic thuần", () => {
  it("interest null hoặc vắng → không có nút", () => {
    expect(interestControlView(null)).toBeNull();
    expect(interestControlView(undefined)).toBeNull();
  });

  it("on → aria-pressed true, data-state on, bấm gửi { interested: false }; off → ngược lại", () => {
    expect(interestControlView({ on: true, reasons: ["mentioned"] })).toEqual({
      state: "on", pressed: true, tooltip: "Bỏ quan tâm", assignedNote: false, nextInterested: false,
    });
    expect(interestControlView({ on: false, reasons: [] })).toEqual({
      state: "off", pressed: false, tooltip: "Báo issue này trên chuông của bạn", assignedNote: false, nextInterested: true,
    });
  });

  it("reasons có assigned → có ghi chú (cả on và off); không có → không", () => {
    expect(interestControlView({ on: false, reasons: ["assigned"] })?.assignedNote).toBe(true);
    expect(interestControlView({ on: true, reasons: ["assigned", "interested"] })?.assignedNote).toBe(true);
    expect(interestControlView({ on: true, reasons: ["interested"] })?.assignedNote).toBe(false);
  });

  it("copy khoá ở e2e; không dùng chữ \"theo dõi\"", () => {
    expect(INTEREST_COPY.label).toBe("Quan tâm");
    expect(INTEREST_COPY.assignedNote).toBe("Issue đang assign cho bạn nên vẫn được báo trên chuông.");
    expect(INTEREST_COPY.error).toBe("Không đổi được Quan tâm, hãy thử lại.");
    for (const text of Object.values(INTEREST_COPY)) expect(text.toLowerCase()).not.toContain("theo dõi");
  });
});
