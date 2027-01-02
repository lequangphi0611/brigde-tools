import { describe, expect, it } from "vitest";
import { isAutoLogLate, isAutoLogMissed, isDraftBusy, nextAutoLogRetryOf, writtenOutcomeOf, type AutoLogStop } from "./auto-log-run.ts";

const T = (hms: string) => `2026-12-30T${hms}Z`;
const at = (hms: string) => new Date(T(hms));

describe("206 luật của một lần tự log", () => {
  it("lỡ khi quá 24 giờ, muộn khi nhận ra trễ từ 10 phút", () => {
    expect(isAutoLogMissed("2026-12-29T03:00:00Z", at("03:00:00"))).toBe(false);
    expect(isAutoLogMissed("2026-12-29T03:00:00Z", at("03:00:01"))).toBe(true);
    expect([isAutoLogLate(T("03:00:00"), T("03:09:59")), isAutoLogLate(T("03:00:00"), T("03:10:00"))]).toEqual([false, true]);
  });

  it("nháp đổi trong 5 phút gần nhất là đang bận; mốc lưu ở tương lai thì bỏ qua", () => {
    expect([null, T("02:55:01"), T("02:55:00"), T("03:00:00"), T("09:00:00")].map((saved) => isDraftBusy(saved, at("03:00:00")))).toEqual([false, true, false, true, false]);
  });

  it("thử lại trên lưới 10 phút kể từ lần đầu, hết 1 giờ thì thôi; máy ngủ qua vài nhịp không thử dồn", () => {
    const next = (now: string) => nextAutoLogRetryOf(T("03:00:00"), at(now))?.toISOString().slice(11, 19) ?? null;
    expect([next("03:00:00"), next("03:00:40"), next("03:10:05"), next("03:35:00"), next("03:59:59"), next("04:00:00"), next("05:00:00")]).toEqual(["03:10:00", "03:10:00", "03:20:00", "03:40:00", "04:00:00", null, null]);
  });

  it.each([
    [3, 0, 0, null, "logged"],
    [2, 0, 1, null, "partial"],
    [0, 0, 2, null, "no_clean_line"],
    [2, 1, 0, "uncertain", "uncertain"],
    [0, 1, 0, "storage", "uncertain"],
    [0, 0, 2, "unauthorized", "connection"],
    [0, 0, 2, "unreachable", "jira_error"],
    [0, 0, 2, "deadline", "jira_error"],
    [0, 0, 2, "storage", null],
    [0, 0, 2, "interrupted", null],
    [1, 0, 1, "unauthorized", "partial"],
  ] as [number, number, number, AutoLogStop | null, string | null][])("log %i, chưa rõ %i, còn %i, dừng %s → %s", (logged, uncertain, left, stopped, want) => {
    expect(writtenOutcomeOf({ logged, uncertain, left, stopped })).toBe(want);
  });
});
