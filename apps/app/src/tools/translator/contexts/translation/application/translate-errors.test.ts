import { describe, expect, it } from "vitest";
import type { JobErrorCode, JobKeySource } from "../domain/translation-job.ts";
import { translateErrorOf } from "./translate-errors.ts";

const fail = (reason: JobErrorCode, requester: number | null = null, keySource?: JobKeySource) =>
  translateErrorOf({ kind: "fail", jobId: 1, reason, attempt: 3, maxAttempts: 3, ms: 1, requester, ...(keySource ? { keySource } : {}) });
const base = { tool: "translator", source: "translate" };

describe("translateErrorOf (221)", () => {
  it("AI hỏng: gắn với người yêu cầu, job của app thì không của ai", () => {
    expect(fail("timeout", 7, "user")).toEqual({ ...base, kind: "external", code: "ai_failed", detail: "timeout", userId: 7 });
    expect(fail("bad_output")).toEqual({ ...base, kind: "external", code: "ai_failed", detail: "bad_output", userId: null });
  });

  it("key: key riêng hoặc thiếu key là việc của người yêu cầu, key chung là AI hỏng", () => {
    expect(fail("key_rejected", 7, "user")).toMatchObject({ kind: "input", code: "translate_failed", detail: "key_rejected", userId: 7 });
    expect(fail("key_unavailable", 7)).toMatchObject({ kind: "input", detail: "key_unavailable" });
    expect(fail("rate_limited", 7, "app")).toMatchObject({ kind: "external", code: "ai_failed", detail: "rate_limited" });
    expect(fail("key_rejected", null, "app")).toMatchObject({ kind: "external", code: "ai_failed", detail: "key_rejected" });
  });

  it("giới hạn, cấu hình, lỗi của app là lỗi hệ thống", () => {
    for (const reason of ["input_too_large", "output_too_large", "not_configured", "internal"] as const) expect(fail(reason)).toMatchObject({ kind: "system", code: "translate_failed", detail: reason });
    expect(translateErrorOf({ kind: "storage", sqliteCode: 5 })).toEqual({ ...base, kind: "system", code: "translate_failed", detail: "storage", userId: null });
  });

  it("chờ key thì báo ngay; hẹn thử lại, xong, bỏ, huỷ thì không", () => {
    expect(translateErrorOf({ kind: "wait", jobId: 1, reason: "rate_limited", nextSec: 60, requester: null, keySource: "app" })).toMatchObject({ kind: "external", code: "ai_failed" });
    expect(translateErrorOf({ kind: "retry", jobId: 1, reason: "timeout", attempt: 1, maxAttempts: 3, nextSec: 60, ms: 1 })).toBeNull();
    expect(translateErrorOf({ kind: "skip", jobId: 1, reason: "closed" })).toBeNull();
    expect(translateErrorOf({ kind: "cancel", jobId: 1, ms: 1, provider: "claude-cli" })).toBeNull();
  });
});
