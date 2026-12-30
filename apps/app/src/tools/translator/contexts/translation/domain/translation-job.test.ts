import { describe, expect, it } from "vitest";
import { applyChange, applyRequest, isKeyErrorCode, jobPriority, mergeFailed, mergeJobItems, mergeRetried, type TranslationJob, type TranslationRequester } from "./translation-job.ts";

const ADMIN: TranslationRequester = { userId: 1, keyRule: "app" };
const MEM: TranslationRequester = { userId: 7, keyRule: "requester" };
const MEM2: TranslationRequester = { userId: 8, keyRule: "requester" };

const job = (over: Partial<TranslationJob> = {}): TranslationJob => ({
  id: 1, projectId: "p", issueId: "A", status: "queued", priority: 1, attempts: 0, nextAttemptAt: null, waitingSince: "2026-11-20T10:00:00.000Z", lastError: null,
  createdAt: "2026-11-20T10:00:00.000Z", updatedAt: "2026-11-20T10:00:00.000Z", startedAt: null, cancelRequestedAt: null,
  requester: null, lastKeySource: null, items: [{ contentId: "comment:c1", reason: "new_comment" }], ...over,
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

describe("011 AC-13 requested", () => {
  it("strongerReason: new_issue > new_comment > requested > edited", () => {
    expect(mergeJobItems([{ contentId: "x", reason: "requested" }], [{ contentId: "x", reason: "edited" }])).toEqual([{ contentId: "x", reason: "requested" }]);
    expect(mergeJobItems([{ contentId: "x", reason: "edited" }], [{ contentId: "x", reason: "requested" }])).toEqual([{ contentId: "x", reason: "requested" }]);
    expect(mergeJobItems([{ contentId: "x", reason: "requested" }], [{ contentId: "x", reason: "new_comment" }])).toEqual([{ contentId: "x", reason: "new_comment" }]);
    expect(mergeJobItems([{ contentId: "x", reason: "new_issue" }], [{ contentId: "x", reason: "requested" }])).toEqual([{ contentId: "x", reason: "new_issue" }]);
  });
  it("jobPriority: 2 khi có requested", () => {
    expect(jobPriority([{ contentId: "a", reason: "requested" }])).toBe(2);
    expect(jobPriority([{ contentId: "a", reason: "new_issue" }, { contentId: "b", reason: "requested" }])).toBe(2);
    expect(jobPriority([{ contentId: "a", reason: "new_issue" }])).toBe(1);
  });
  it("applyRequest trên job failed: mở lại, ghi đè reason, giữ mục không chọn", () => {
    const failed = job({ status: "failed", attempts: 3, lastError: "process_failed", nextAttemptAt: null, items: [
      { contentId: "a", reason: "new_issue" }, { contentId: "b", reason: "new_comment" },
    ] });
    const next = applyRequest(failed, ["a"], "2026-11-21T00:00:00.000Z", ADMIN);
    expect(next).toMatchObject({ status: "queued", attempts: 0, nextAttemptAt: null, lastError: null, priority: 2, createdAt: failed.createdAt, updatedAt: "2026-11-21T00:00:00.000Z" });
    expect(next.items).toEqual([{ contentId: "a", reason: "requested" }, { contentId: "b", reason: "requested" }]);
  });
  it("applyRequest trên job failed: mục không được chọn (body rỗng) cũng không còn new_issue; edited giữ nguyên", () => {
    const failed = job({ status: "failed", lastError: "process_failed", items: [
      { contentId: "title", reason: "new_issue" }, { contentId: "body", reason: "new_issue" }, { contentId: "c", reason: "edited" },
    ] });
    const next = applyRequest(failed, ["title"], "t", ADMIN);
    expect(next.items).toEqual([{ contentId: "title", reason: "requested" }, { contentId: "body", reason: "requested" }, { contentId: "c", reason: "edited" }]);
    expect(next.items.some((i) => i.reason === "new_issue" || i.reason === "new_comment")).toBe(false);
  });
  it("applyRequest trên job failed input_too_large: mục cũ không bị bỏ", () => {
    const failed = job({ status: "failed", lastError: "input_too_large", items: [{ contentId: "a", reason: "new_issue" }, { contentId: "b", reason: "new_issue" }] });
    const next = applyRequest(failed, ["a", "b", "c"], "t", ADMIN);
    expect(next.items).toEqual([{ contentId: "a", reason: "requested" }, { contentId: "b", reason: "requested" }, { contentId: "c", reason: "requested" }]);
    expect(next.status).toBe("queued");
  });
  it("applyRequest trên job queued: thêm mục mới, giữ mục cũ, không mở lại; không trùng", () => {
    const queued = job({ items: [{ contentId: "a", reason: "new_comment" }] });
    const next = applyRequest(queued, ["b", "b"], "t", ADMIN);
    expect(next.items).toEqual([{ contentId: "a", reason: "new_comment" }, { contentId: "b", reason: "requested" }]);
    expect(next.attempts).toBe(queued.attempts);
    expect(next.priority).toBe(2);
  });
  it("applyRequest không sửa job running", () => {
    expect(() => applyRequest(job({ status: "running" }), ["a"], "t", ADMIN)).toThrow();
  });
});

describe("116 AC-16 người yêu cầu trên job (bảng D-3)", () => {
  it("applyRequest ghi người bấm (ghi đè người cũ) cho job queued và job failed mở lại", () => {
    const queued = job({ requester: MEM2, items: [{ contentId: "a", reason: "new_comment" }] });
    expect(applyRequest(queued, ["b"], "t", MEM).requester).toEqual(MEM);
    const polled = job({ requester: null });
    expect(applyRequest(polled, ["b"], "t", MEM).requester).toEqual(MEM);
    const failed = job({ status: "failed", lastError: "timeout", requester: null });
    expect(applyRequest(failed, ["a"], "t", MEM)).toMatchObject({ status: "queued", requester: MEM });
    expect(applyRequest(failed, ["a"], "t", ADMIN).requester).toEqual(ADMIN);
  });
  it("applyRequest đổi người yêu cầu thì bỏ nguồn key của lần chạy trước; cùng người thì giữ", () => {
    const failed = job({ status: "failed", lastError: "key_rejected", requester: MEM, lastKeySource: "user" });
    expect(applyRequest(failed, ["a"], "t", ADMIN)).toMatchObject({ requester: ADMIN, lastKeySource: null });
    expect(applyRequest(failed, ["a"], "t", MEM)).toMatchObject({ requester: MEM, lastKeySource: "user" });
    expect(applyRequest(job({ requester: MEM, lastKeySource: "user" }), [], "t", ADMIN).lastKeySource).toBe("user");
  });
  it("applyRequest không có mục nào thì giữ người yêu cầu cũ", () => {
    expect(applyRequest(job({ requester: MEM2 }), [], "t", MEM).requester).toEqual(MEM2);
  });
  it("applyChange (poll) gộp vào job queued giữ người yêu cầu", () => {
    expect(applyChange(job({ requester: MEM }), [{ contentId: "c9", reason: "new_comment" }], "t").requester).toEqual(MEM);
    expect(applyChange(job({ requester: null }), [{ contentId: "c9", reason: "new_comment" }], "t").requester).toBeNull();
  });
  it("116 AC-10/AC-16: applyChange (poll) mở lại job failed lỗi key (key_rejected, rate_limited, key_unavailable) → bỏ người yêu cầu (job của app)", () => {
    for (const lastError of ["key_rejected", "rate_limited", "key_unavailable"] as const) {
      const failed = job({ status: "failed", lastError, requester: MEM, lastKeySource: "user" });
      expect(applyChange(failed, [{ contentId: "c9", reason: "new_comment" }], "t")).toMatchObject({ status: "queued", attempts: 0, requester: null, lastError });
    }
    // Job queued (chờ vì key của app lỗi) được poll gộp vào: không phải mở lại, giữ người yêu cầu.
    expect(applyChange(job({ lastError: "key_rejected", requester: MEM }), [{ contentId: "c9", reason: "new_comment" }], "t").requester).toEqual(MEM);
  });
  it("116 (A-2): bỏ người yêu cầu khi poll mở lại job lỗi key thì lastKeySource về null (Hàng đợi: \"Chưa chọn key\", không phải key riêng)", () => {
    const failed = job({ status: "failed", lastError: "key_rejected", requester: MEM, lastKeySource: "user" });
    expect(applyChange(failed, [{ contentId: "c9", reason: "new_comment" }], "t").lastKeySource).toBeNull();
    // Lỗi thường: giữ người yêu cầu và nguồn key.
    const timeout = job({ status: "failed", lastError: "timeout", requester: MEM, lastKeySource: "user" });
    expect(applyChange(timeout, [{ contentId: "c9", reason: "new_comment" }], "t").lastKeySource).toBe("user");
  });
  it("116 (A-1): mergeFailed job lỗi key của người yêu cầu vào job queued của poll → bỏ người yêu cầu (chạy bằng key app, không chạy lại bằng key hỏng)", () => {
    const polled = job({ id: 2, requester: null, lastKeySource: null, items: [{ contentId: "c9", reason: "new_comment" }] });
    for (const lastError of ["key_rejected", "rate_limited", "key_unavailable"] as const) {
      const failed = job({ id: 1, status: "failed", lastError, requester: MEM, lastKeySource: lastError === "key_unavailable" ? null : "user" });
      expect(mergeFailed(polled, failed, "t")).toMatchObject({ id: 2, status: "queued", requester: null, lastKeySource: null, lastError });
    }
  });
  it("116 (A-1): mergeFailed lỗi key mà job queued đã có người bấm (bấm lại trong lúc chạy) → giữ người bấm gần nhất", () => {
    const clicked = job({ id: 2, requester: MEM, items: [{ contentId: "a", reason: "requested" }] });
    const failed = job({ id: 1, status: "failed", lastError: "key_rejected", requester: MEM, lastKeySource: "user" });
    expect(mergeFailed(clicked, failed, "t").requester).toEqual(MEM);
    const other = job({ id: 2, requester: MEM2, items: [{ contentId: "a", reason: "requested" }] });
    expect(mergeFailed(other, failed, "t").requester).toEqual(MEM2);
  });
  it("116: isKeyErrorCode chỉ đúng với ba mã lỗi key", () => {
    expect((["key_rejected", "rate_limited", "key_unavailable"] as const).map(isKeyErrorCode)).toEqual([true, true, true]);
    expect((["not_configured", "process_failed", "timeout", "internal"] as const).map(isKeyErrorCode)).toEqual([false, false, false, false]);
  });
  it("applyChange (poll) mở lại job failed lỗi thường giữ người yêu cầu", () => {
    const failed = job({ status: "failed", lastError: "timeout", requester: MEM });
    expect(applyChange(failed, [{ contentId: "c9", reason: "new_comment" }], "t")).toMatchObject({ status: "queued", requester: MEM });
  });
  it("mergeRetried / mergeFailed: người yêu cầu của job đích nếu có, không thì của job trả về; lastKeySource của job đích", () => {
    const target = job({ id: 2, requester: MEM, lastKeySource: null });
    const back = job({ id: 1, requester: MEM2, lastKeySource: "user", attempts: 1 });
    expect(mergeRetried(target, back, "t")).toMatchObject({ requester: MEM, lastKeySource: null });
    expect(mergeFailed(target, { ...back, status: "failed" }, "t")).toMatchObject({ requester: MEM, lastKeySource: null });
    const anon = job({ id: 2, requester: null });
    expect(mergeRetried(anon, back, "t").requester).toEqual(MEM2);
    expect(mergeFailed(anon, { ...back, status: "failed" }, "t").requester).toEqual(MEM2);
  });
  it("lastKeySource giữ qua applyChange / applyRequest (cùng người yêu cầu)", () => {
    const ran = job({ status: "failed", lastError: "timeout", lastKeySource: "cli", requester: MEM });
    expect(applyChange(ran, [{ contentId: "c9", reason: "new_comment" }], "t").lastKeySource).toBe("cli");
    expect(applyRequest(ran, ["a"], "t", MEM).lastKeySource).toBe("cli");
  });
});

describe("waitingSince (222)", () => {
  const NOW = "2026-11-20T12:00:00.000Z";
  const CREATED = "2026-11-20T10:00:00.000Z";
  const items = [{ contentId: "comment:c2", reason: "edited" as const }];

  it("thay đổi gộp vào job đang chờ không làm job chờ lại từ đầu; job lỗi được mở lại thì chờ từ lúc mở", () => {
    expect(applyChange(job(), items, NOW).waitingSince).toBe(CREATED);
    expect(applyRequest(job(), ["comment:c1"], NOW, ADMIN).waitingSince).toBe(CREATED);
    expect(applyChange(job({ status: "failed" }), items, NOW).waitingSince).toBe(NOW);
    expect(applyRequest(job({ status: "failed" }), ["comment:c1"], NOW, ADMIN).waitingSince).toBe(NOW);
  });

  it("gộp job hẹn thử lại: theo giờ hẹn nếu muộn hơn, vì job gộp cũng phải đợi tới giờ đó", () => {
    expect(mergeRetried(job(), job({ id: 2, nextAttemptAt: NOW }), CREATED).waitingSince).toBe(NOW);
    expect(mergeRetried(job({ waitingSince: NOW }), job({ id: 2, nextAttemptAt: null }), CREATED).waitingSince).toBe(NOW);
  });
});
