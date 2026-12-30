import { describe, expect, it } from "vitest";
import { contentTranslationStatus } from "./content-translation-status.ts";
import type { ContentTranslation, TranslationJob } from "./translation-job.ts";

const T = "2026-11-20T10:00:00.000Z";
const content = { contentId: "c1", hash: "h2" };
const tr = (sourceHash: string): ContentTranslation => ({ contentId: "c1", issueId: "A", sourceHash, text: "[vi]", model: null, translatedAt: T });
const job = (over: Partial<TranslationJob> & { ids?: string[] }): TranslationJob => ({
  id: 1, projectId: "p", issueId: "A", status: "queued", priority: 0, attempts: 0, nextAttemptAt: null, waitingSince: T, lastError: null,
  createdAt: T, updatedAt: T, startedAt: null, cancelRequestedAt: null, requester: null, lastKeySource: null, items: (over.ids ?? ["c1"]).map((contentId) => ({ contentId, reason: "edited" as const })), ...over,
});

describe("contentTranslationStatus (AC-22)", () => {
  it("stale theo hash; không có bản dịch thì null", () => {
    expect(contentTranslationStatus(content, undefined, []).translation).toBeNull();
    expect(contentTranslationStatus(content, tr("h2"), []).translation).toEqual({ text: "[vi]", stale: false, translatedAt: T });
    expect(contentTranslationStatus(content, tr("h1"), []).translation?.stale).toBe(true);
  });

  it("không job nào chứa contentId thì job null", () => {
    expect(contentTranslationStatus(content, undefined, [job({ ids: ["x"] }), job({ id: 2, status: "running", ids: ["y"] })]).job).toBeNull();
  });

  it("queued không lỗi -> queued", () => {
    expect(contentTranslationStatus(content, undefined, [job({})]).job).toEqual({ state: "queued", lastError: null, nextAttemptAt: null });
  });

  it("queued có lastError -> retrying kèm nextAttemptAt; nextAttemptAt null sau recover", () => {
    const next = "2026-11-20T10:01:00.000Z";
    expect(contentTranslationStatus(content, undefined, [job({ lastError: "timeout", nextAttemptAt: next })]).job).toEqual({ state: "retrying", lastError: "timeout", nextAttemptAt: next });
    expect(contentTranslationStatus(content, undefined, [job({ lastError: "timeout" })]).job).toEqual({ state: "retrying", lastError: "timeout", nextAttemptAt: null });
  });

  it("failed", () => {
    expect(contentTranslationStatus(content, undefined, [job({ status: "failed", lastError: "input_too_large" })]).job).toEqual({
      state: "failed", lastError: "input_too_large", nextAttemptAt: null,
    });
  });

  it("ưu tiên running > retrying > queued > failed", () => {
    const running = job({ id: 1, status: "running", attempts: 1 });
    const retrying = job({ id: 2, lastError: "timeout", nextAttemptAt: T });
    const failed = job({ id: 3, status: "failed", lastError: "bad_output" });
    expect(contentTranslationStatus(content, undefined, [failed, retrying, running]).job?.state).toBe("running");
    expect(contentTranslationStatus(content, undefined, [failed, retrying]).job?.state).toBe("retrying");
    expect(contentTranslationStatus(content, undefined, [failed, job({ id: 4 })]).job?.state).toBe("queued");
    expect(contentTranslationStatus(content, undefined, [failed]).job?.state).toBe("failed");
  });
});
