import { describe, expect, it } from "vitest";
import { DEFAULT_RETRY_POLICY, retryDecision, retryDelaySec } from "./retry-decision.ts";

const now = new Date("2026-11-20T10:00:00.000Z");
const P = DEFAULT_RETRY_POLICY;

describe("retryDelaySec", () => {
  it("min(base × 2^(n−1), max): 60, 120, 240 ... trần 1800", () => {
    expect([1, 2, 3, 4, 5, 6].map((n) => retryDelaySec(n, P))).toEqual([60, 120, 240, 480, 960, 1800]);
  });
});

describe("retryDecision", () => {
  it("AC-11: lỗi tạm thời, còn lượt thì thử lại sau 60s rồi 120s", () => {
    expect(retryDecision("timeout", 1, P, now)).toEqual({ action: "retry", attempts: 1, nextAttemptAt: "2026-11-20T10:01:00.000Z", lastError: "timeout", delaySec: 60 });
    expect(retryDecision("process_failed", 2, P, now)).toMatchObject({ action: "retry", nextAttemptAt: "2026-11-20T10:02:00.000Z", delaySec: 120 });
  });
  it("AC-12: hết lượt thì failed", () => {
    expect(retryDecision("bad_output", 3, P, now)).toEqual({ action: "fail", lastError: "bad_output" });
  });
  it("AC-13: input_too_large failed ngay", () => {
    expect(retryDecision("input_too_large", 1, P, now)).toEqual({ action: "fail", lastError: "input_too_large" });
  });
  it("121 AC-7: output_too_large failed ngay", () => {
    expect(retryDecision("output_too_large", 1, P, now)).toEqual({ action: "fail", lastError: "output_too_large" });
  });
  it("AC-14: not_configured chờ retryMaxDelaySec, trừ lại lần thử, không bao giờ failed", () => {
    expect(retryDecision("not_configured", 1, P, now)).toEqual({ action: "wait", attempts: 0, nextAttemptAt: "2026-11-20T10:30:00.000Z", lastError: "not_configured", delaySec: 1800 });
    expect(retryDecision("not_configured", 3, P, now)).toMatchObject({ action: "wait", attempts: 2 });
    expect(retryDecision("not_configured", 99, P, now).action).toBe("wait");
  });
  it("AC-15: internal xử lý như lỗi tạm thời", () => {
    expect(retryDecision("internal", 1, P, now)).toMatchObject({ action: "retry", lastError: "internal" });
    expect(retryDecision("internal", 3, P, now).action).toBe("fail");
  });
  it("tôn trọng chính sách tuỳ chỉnh", () => {
    const policy = { maxAttempts: 1, retryBaseDelaySec: 10, retryMaxDelaySec: 60 };
    expect(retryDecision("timeout", 1, policy, now).action).toBe("fail");
  });
});
