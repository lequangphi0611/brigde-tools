import { describe, expect, it } from "vitest";
import { trackingDecision, needsDetails } from "./tracking-decision.ts";

const closeRule = { statusField: "Status", closedStatuses: ["Done"] };
const stamp = (updatedAt: string, state: "OPEN" | "CLOSED" = "OPEN", status: string | null = null) => ({
  updatedAt,
  state,
  status: status === null ? null : { name: status, optionId: "o" },
});
const decide = (s: ReturnType<typeof stamp>, stored: string | undefined, baselined = true, listening?: boolean, otherBoards: readonly { closed: boolean }[] = []) =>
  trackingDecision({
    stamp: s,
    stored: stored === undefined ? undefined : { ghUpdatedAt: stored, ...(listening === undefined ? {} : { listening }) },
    closeRule,
    baselined,
    otherBoards,
  });

describe("trackingDecision", () => {
  it("AC-1: project chưa lấy mốc → baseline, closed theo quy tắc", () => {
    expect(decide(stamp("2026-11-20T10:00:00Z"), undefined, false)).toEqual({ kind: "baseline", closed: false, closedHere: false });
    expect(decide(stamp("2026-11-20T10:00:00Z", "CLOSED"), undefined, false)).toEqual({ kind: "baseline", closed: true, closedHere: true });
  });
  it("AC-20: đóng, chưa biết → store_closed (kể cả theo Status)", () => {
    expect(decide(stamp("2026-11-20T10:00:00Z", "CLOSED"), undefined).kind).toBe("store_closed");
    expect(decide(stamp("2026-11-20T10:00:00Z", "OPEN", "done"), undefined).kind).toBe("store_closed");
  });
  it("AC-18: đóng, đã biết → skip_closed", () => {
    expect(decide(stamp("2026-11-20T10:30:00Z", "CLOSED"), "2026-11-20T10:00:00Z").kind).toBe("skip_closed");
  });
  it("AC-3/4: mở, chưa biết → discover, kể cả updatedAt rất cũ", () => {
    expect(decide(stamp("2025-01-01T00:00:00Z"), undefined).kind).toBe("discover");
  });
  it("AC-6: mở, đã biết, updatedAt mới hơn → refresh", () => {
    expect(decide(stamp("2026-11-20T10:30:00Z"), "2026-11-20T10:00:00Z").kind).toBe("refresh");
  });
  it("AC-5: bằng hoặc lùi → unchanged", () => {
    expect(decide(stamp("2026-11-20T10:00:00Z"), "2026-11-20T10:00:00Z").kind).toBe("unchanged");
    expect(decide(stamp("2026-11-20T09:00:00Z"), "2026-11-20T10:00:00Z").kind).toBe("unchanged");
  });
  it("so bằng thời điểm, không so chuỗi (múi giờ/định dạng khác nhau)", () => {
    expect(decide(stamp("2026-11-20T19:00:00+09:00"), "2026-11-20T10:00:00Z").kind).toBe("unchanged");
    expect(decide(stamp("2026-11-20T19:00:01+09:00"), "2026-11-20T10:00:00Z").kind).toBe("refresh");
  });
  it("013a: issue chỉ có mốc, lưu đóng sau lần lấy mốc của project gốc, chưa có hàng của project này, mở hiệu lực → discover (tất định theo thứ tự seq)", () => {
    const decideAt = (onThisBoard: boolean, stored: { ghUpdatedAt: string; closed: boolean; contentsLoaded: boolean }, originBaselinedAt: string | null | undefined) =>
      trackingDecision({ stamp: stamp("2026-11-20T10:00:00Z"), stored, closeRule, baselined: true, otherBoards: [{ closed: true }], onThisBoard, originBaselinedAt });
    const marked = { ghUpdatedAt: "2026-11-20T10:00:00Z", closed: true, contentsLoaded: false };
    expect(decideAt(false, marked, "2026-11-20T09:00:00Z").kind).toBe("discover");
    // đã có hàng của project này (vd. issue lấy mốc lúc baseline) → giữ nhánh cũ
    expect(decideAt(true, marked, "2026-11-20T09:00:00Z").kind).toBe("unchanged");
    // đã tải nội dung, hoặc lưu là mở → không discover lại
    expect(decideAt(false, { ...marked, contentsLoaded: true }, "2026-11-20T09:00:00Z").kind).toBe("unchanged");
    expect(decideAt(false, { ...marked, closed: false }, "2026-11-20T09:00:00Z").kind).toBe("unchanged");
    // Q-5: mốc của issue không sau lần lấy mốc của project gốc (issue cũ nằm ở cột Done lúc lấy mốc) → không discover
    expect(decideAt(false, marked, "2026-11-20T10:00:00Z").kind).toBe("unchanged");
    expect(decideAt(false, marked, "2026-11-20T11:00:00Z").kind).toBe("unchanged");
    expect(decideAt(false, marked, null).kind).toBe("unchanged");
    expect(decideAt(false, marked, undefined).kind).toBe("unchanged");
  });
  it("chỉ discover, refresh và refresh_silent cần chi tiết", () => {
    const need = (["baseline", "store_closed", "skip_closed", "discover", "refresh", "refresh_silent", "unchanged"] as const).filter(needsDetails);
    expect(need).toEqual(["discover", "refresh", "refresh_silent"]);
  });
});

describe("trackingDecision: issue không theo dõi (006b AC-B14)", () => {
  it("mở, đã biết, unlisten, updatedAt mới hơn → refresh_silent (cần chi tiết)", () => {
    const d = decide(stamp("2026-11-20T10:30:00Z"), "2026-11-20T10:00:00Z", true, false);
    expect(d).toEqual({ kind: "refresh_silent", closed: false, closedHere: false });
    expect(needsDetails(d.kind)).toBe(true);
  });
  it("đóng + unlisten vẫn skip_closed", () => {
    expect(decide(stamp("2026-11-20T10:30:00Z", "CLOSED"), "2026-11-20T10:00:00Z", true, false).kind).toBe("skip_closed");
  });
  it("listening true/vắng → refresh như cũ; unlisten mà không mới hơn → unchanged", () => {
    expect(decide(stamp("2026-11-20T10:30:00Z"), "2026-11-20T10:00:00Z", true, true).kind).toBe("refresh");
    expect(decide(stamp("2026-11-20T10:30:00Z"), "2026-11-20T10:00:00Z").kind).toBe("refresh");
    expect(decide(stamp("2026-11-20T10:00:00Z"), "2026-11-20T10:00:00Z", true, false).kind).toBe("unchanged");
  });
});

describe("trackingDecision: nhiều board (013a AC-12)", () => {
  const closedStamp = stamp("2026-11-20T10:30:00Z", "OPEN", "Done");
  const T0 = "2026-11-20T10:00:00Z";
  it("đóng ở đây, board khác mở, stored mở, mốc mới hơn → refresh (closed hiệu lực false, closedHere true)", () => {
    expect(decide(closedStamp, T0, true, undefined, [{ closed: false }])).toEqual({ kind: "refresh", closed: false, closedHere: true });
  });
  it("đóng ở đây và mọi board khác → skip_closed / store_closed", () => {
    expect(decide(closedStamp, T0, true, undefined, [{ closed: true }]).kind).toBe("skip_closed");
    expect(decide(closedStamp, undefined, true, undefined, [{ closed: true }]).kind).toBe("store_closed");
  });
  it("mở ở đây, board khác đóng → như mở", () => {
    expect(decide(stamp("2026-11-20T10:30:00Z"), T0, true, undefined, [{ closed: true }])).toEqual({ kind: "refresh", closed: false, closedHere: false });
    expect(decide(stamp(T0), undefined, true, undefined, [{ closed: true }]).kind).toBe("discover");
  });
  it("đóng ở đây, board khác mở, chưa biết → discover", () => {
    expect(decide(closedStamp, undefined, true, undefined, [{ closed: false }]).kind).toBe("discover");
  });
});

describe("105 AC-3 trackingDecision với assigneesAdded", () => {
  const at = "2026-11-20T10:00:00Z";
  const decideAssigned = (s: ReturnType<typeof stamp>, stored: { ghUpdatedAt: string; contentsLoaded: boolean; listening?: boolean }, assigneesAdded = true) =>
    trackingDecision({ stamp: s, stored, closeRule, baselined: true, assigneesAdded }).kind;

  it("chỉ có mốc, mở, updatedAt bằng mốc, có login được thêm → refresh_silent", () => {
    expect(decideAssigned(stamp(at), { ghUpdatedAt: at, contentsLoaded: false })).toBe("refresh_silent");
    expect(decideAssigned(stamp(at), { ghUpdatedAt: at, contentsLoaded: false }, false)).toBe("unchanged");
  });
  it("đã tải nội dung → unchanged; chỉ có mốc nhưng đóng → skip_closed; updatedAt mới hơn → refresh / refresh_silent như cũ", () => {
    expect(decideAssigned(stamp(at), { ghUpdatedAt: at, contentsLoaded: true })).toBe("unchanged");
    expect(decideAssigned(stamp(at, "CLOSED"), { ghUpdatedAt: at, contentsLoaded: false })).toBe("skip_closed");
    expect(decideAssigned(stamp("2026-11-20T10:30:00Z"), { ghUpdatedAt: at, contentsLoaded: true })).toBe("refresh");
    expect(decideAssigned(stamp("2026-11-20T10:30:00Z"), { ghUpdatedAt: at, contentsLoaded: true, listening: false })).toBe("refresh_silent");
  });
});
