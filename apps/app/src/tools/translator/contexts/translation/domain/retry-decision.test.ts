import { describe, expect, it } from "vitest";
import { classifyJobError, DEFAULT_RETRY_POLICY, retryDecision, retryDelaySec } from "./retry-decision.ts";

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

describe("116 AC-18 classifyJobError: lỗi key tách khỏi lỗi dịch", () => {
  const run = (requesterKeyMissing = false) => ({ requesterKeyMissing });
  it("process_failed + detail key_rejected | access_denied → key_rejected; rate_limited → rate_limited", () => {
    expect(classifyJobError({ reason: "process_failed", detail: "key_rejected" }, run())).toBe("key_rejected");
    expect(classifyJobError({ reason: "process_failed", detail: "access_denied" }, run())).toBe("key_rejected");
    expect(classifyJobError({ reason: "process_failed", detail: "rate_limited" }, run())).toBe("rate_limited");
  });
  it("detail khác hoặc không detail → giữ lý do cũ; detail key chỉ phân loại với process_failed", () => {
    expect(classifyJobError({ reason: "process_failed", detail: "network" }, run())).toBe("process_failed");
    expect(classifyJobError({ reason: "process_failed" }, run())).toBe("process_failed");
    expect(classifyJobError({ reason: "timeout", detail: "rate_limited" }, run())).toBe("timeout");
    expect(classifyJobError({ reason: "internal" }, run())).toBe("internal");
  });
  it("luật requester không cho key lúc chạy (not_configured, engine không được gọi) → key_unavailable; not_configured khác giữ (071)", () => {
    expect(classifyJobError({ reason: "not_configured", detail: "shared_key_off" }, run(true))).toBe("key_unavailable");
    expect(classifyJobError({ reason: "not_configured", detail: "key_not_set" }, run(false))).toBe("not_configured");
    expect(classifyJobError({ reason: "process_failed", detail: "key_rejected" }, run(true))).toBe("key_rejected");
  });
});

describe("116 AC-18 retryDecision với lỗi key: không cộng lượt thử", () => {
  it("key riêng (user) bị từ chối / hết hạn mức → failed ngay, attempts = trước lần chạy", () => {
    expect(retryDecision("key_rejected", 1, P, now, "user")).toEqual({ action: "fail", lastError: "key_rejected", attempts: 0 });
    expect(retryDecision("rate_limited", 2, P, now, "user")).toEqual({ action: "fail", lastError: "rate_limited", attempts: 1 });
  });
  it("key của app (job của app, hoặc key chung của job member) lỗi → chờ retryMaxDelaySec, attempts = trước lần chạy, không bao giờ failed", () => {
    expect(retryDecision("key_rejected", 1, P, now, "app")).toEqual({ action: "wait", attempts: 0, nextAttemptAt: "2026-11-20T10:30:00.000Z", lastError: "key_rejected", delaySec: 1800 });
    expect(retryDecision("rate_limited", 3, P, now, "app")).toMatchObject({ action: "wait", attempts: 2, lastError: "rate_limited" });
    expect(retryDecision("rate_limited", 99, P, now, "app").action).toBe("wait");
  });
  it("nguồn key không rõ (cli hoặc vắng) xử như key của app: chờ", () => {
    expect(retryDecision("key_rejected", 1, P, now, "cli").action).toBe("wait");
    expect(retryDecision("key_rejected", 1, P, now).action).toBe("wait");
  });
  it("key_unavailable → failed ngay, attempts = trước lần chạy, bất kể nguồn key", () => {
    expect(retryDecision("key_unavailable", 1, P, now)).toEqual({ action: "fail", lastError: "key_unavailable", attempts: 0 });
    expect(retryDecision("key_unavailable", 1, P, now, null)).toEqual({ action: "fail", lastError: "key_unavailable", attempts: 0 });
  });
  it("lỗi không phải key giữ hành vi cũ khi có nguồn key", () => {
    expect(retryDecision("timeout", 1, P, now, "user")).toMatchObject({ action: "retry", attempts: 1 });
    expect(retryDecision("not_configured", 1, P, now, "user")).toMatchObject({ action: "wait", attempts: 0, lastError: "not_configured" });
  });
});
