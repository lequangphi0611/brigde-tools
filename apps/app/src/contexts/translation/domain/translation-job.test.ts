import { describe, expect, it } from "vitest";
import { applyChange, jobPriority, mergeFailed, mergeJobItems, mergeRetried, type TranslationJob } from "./translation-job.ts";

const job = (over: Partial<TranslationJob> = {}): TranslationJob => ({
  id: 1, projectId: "p", issueId: "A", status: "queued", priority: 1, attempts: 0, nextAttemptAt: null, lastError: null,
  createdAt: "2026-11-20T10:00:00.000Z", updatedAt: "2026-11-20T10:00:00.000Z", startedAt: null,
  items: [{ contentId: "comment:c1", reason: "new_comment" }], ...over,
});

describe("mergeJobItems (AC-2)", () => {
  it("giữ thứ tự xuất hiện, thêm mục mới", () => {
    const merged = mergeJobItems([{ contentId: "comment:c1", reason: "new_comment" }], [
      { contentId: "comment:c2", reason: "new_comment" },
      { contentId: "body:A", reason: "edited" },
    ]);
    expect(merged.map((i) => i.contentId)).toEqual(["comment:c1", "comment:c2", "body:A"]);
  });
  it("trùng thì giữ reason mạnh hơn: new_issue > new_comment > edited", () => {
    expect(mergeJobItems([{ contentId: "x", reason: "new_comment" }], [{ contentId: "x", reason: "edited" }])).toEqual([{ contentId: "x", reason: "new_comment" }]);
    expect(mergeJobItems([{ contentId: "x", reason: "edited" }], [{ contentId: "x", reason: "new_comment" }])).toEqual([{ contentId: "x", reason: "new_comment" }]);
    expect(mergeJobItems([{ contentId: "x", reason: "new_comment" }], [{ contentId: "x", reason: "new_issue" }])).toEqual([{ contentId: "x", reason: "new_issue" }]);
    expect(mergeJobItems([{ contentId: "x", reason: "new_issue" }], [{ contentId: "x", reason: "new_comment" }])).toEqual([{ contentId: "x", reason: "new_issue" }]);
  });
});

describe("jobPriority (AC-3)", () => {
  it("1 nếu có nội dung mới, 0 nếu chỉ edited", () => {
    expect(jobPriority([{ contentId: "a", reason: "edited" }])).toBe(0);
    expect(jobPriority([{ contentId: "a", reason: "edited" }, { contentId: "b", reason: "new_comment" }])).toBe(1);
    expect(jobPriority([{ contentId: "a", reason: "new_issue" }])).toBe(1);
  });
});

describe("applyChange", () => {
  it("gộp vào job queued: tính lại priority, createdAt giữ nguyên, updatedAt = occurredAt", () => {
    const edited = job({ priority: 0, items: [{ contentId: "body:A", reason: "edited" }] });
    const next = applyChange(edited, [{ contentId: "comment:c2", reason: "new_comment" }], "2026-11-20T10:05:00.000Z");
    expect(next).toMatchObject({ status: "queued", priority: 1, createdAt: edited.createdAt, updatedAt: "2026-11-20T10:05:00.000Z" });
    expect(next.items).toHaveLength(2);
  });
  it("AC-16: mở lại job failed, attempts 0, giữ last_error và mục cũ", () => {
    const failed = job({ status: "failed", attempts: 3, lastError: "bad_output", nextAttemptAt: "2026-11-20T11:00:00.000Z", items: [{ contentId: "body:A", reason: "edited" }], priority: 0 });
    const next = applyChange(failed, [{ contentId: "comment:c5", reason: "new_comment" }], "2026-11-20T12:00:00.000Z");
    expect(next).toMatchObject({ status: "queued", attempts: 0, nextAttemptAt: null, lastError: "bad_output", priority: 1 });
    expect(next.items.map((i) => i.contentId)).toEqual(["body:A", "comment:c5"]);
  });
  it("job failed input_too_large: mục cũ không đi theo, chỉ có mục mới, last_error xoá", () => {
    const failed = job({ status: "failed", attempts: 1, lastError: "input_too_large", items: [{ contentId: "body:A", reason: "edited" }], priority: 0 });
    const next = applyChange(failed, [{ contentId: "comment:c5", reason: "new_comment" }], "2026-11-20T12:00:00.000Z");
    expect(next).toMatchObject({ status: "queued", attempts: 0, nextAttemptAt: null, lastError: null, priority: 1 });
    expect(next.items).toEqual([{ contentId: "comment:c5", reason: "new_comment" }]);
  });
  it("không sửa job running", () => {
    expect(() => applyChange(job({ status: "running" }), [], "t")).toThrow();
  });
});

describe("AC-17 mergeRetried / mergeFailed", () => {
  const queued = job({ id: 2, items: [{ contentId: "comment:c2", reason: "new_comment" }], attempts: 0, nextAttemptAt: null });
  it("mergeRetried: hợp mục, attempts lớn hơn, next muộn hơn", () => {
    const retried = job({ id: 1, attempts: 1, nextAttemptAt: "2026-11-20T10:01:00.000Z", lastError: "timeout" });
    const merged = mergeRetried(queued, retried, "2026-11-20T10:00:30.000Z");
    expect(merged).toMatchObject({ id: 2, attempts: 1, nextAttemptAt: "2026-11-20T10:01:00.000Z", lastError: "timeout", status: "queued" });
    expect(merged.items.map((i) => i.contentId)).toEqual(["comment:c2", "comment:c1"]);
  });
  it("mergeRetried: nextAttemptAt null ở cả hai thì vẫn null; chọn giá trị muộn hơn", () => {
    expect(mergeRetried(queued, job({ id: 1, attempts: 1 }), "t").nextAttemptAt).toBeNull();
    const late = mergeRetried(job({ id: 2, nextAttemptAt: "2026-11-20T10:09:00.000Z" }), job({ id: 1, nextAttemptAt: "2026-11-20T10:01:00.000Z" }), "t");
    expect(late.nextAttemptAt).toBe("2026-11-20T10:09:00.000Z");
  });
  it("mergeFailed: mục lỗi vào job queued, giữ attempts của job queued, ghi last_error", () => {
    const failed = job({ id: 1, status: "failed", attempts: 3, lastError: "bad_output" });
    const merged = mergeFailed(queued, failed, "t");
    expect(merged).toMatchObject({ id: 2, status: "queued", attempts: 0, nextAttemptAt: null, lastError: "bad_output" });
    expect(merged.items.map((i) => i.contentId)).toEqual(["comment:c2", "comment:c1"]);
  });
});
