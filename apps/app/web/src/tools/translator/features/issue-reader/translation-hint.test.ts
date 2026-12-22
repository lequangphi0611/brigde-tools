import { describe, expect, it } from "vitest";
import { translationHintCode } from "./translation-hint.ts";

const job = (state: "queued" | "running" | "retrying" | "failed", lastError: string | null) => ({ job: { state, lastError, nextAttemptAt: null } });

describe("translationHintCode (121)", () => {
  it("chỉ admin, chỉ failed/retrying, chỉ hai mã có hướng dẫn", () => {
    expect(translationHintCode(true, [job("failed", "output_too_large")])).toBe("output_too_large");
    expect(translationHintCode(true, [job("retrying", "timeout")])).toBe("timeout");
    expect(translationHintCode(false, [job("failed", "output_too_large")])).toBeNull();
    expect(translationHintCode(true, [job("running", "timeout"), { job: null }])).toBeNull();
    expect(translationHintCode(true, [job("queued", "timeout")])).toBeNull();
    expect(translationHintCode(true, [job("failed", "input_too_large")])).toBeNull();
    expect(translationHintCode(true, [job("failed", "bad_output")])).toBeNull();
    expect(translationHintCode(true, [])).toBeNull();
  });
  it("lấy khối đầu tiên có job lỗi", () => {
    expect(translationHintCode(true, [{ job: null }, job("failed", "timeout"), job("failed", "output_too_large")])).toBe("timeout");
  });
});
