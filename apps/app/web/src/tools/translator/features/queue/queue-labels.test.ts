import { describe, expect, it } from "vitest";
import type { QueueRowDto } from "./api.ts";
import { confirmCopy, confirmKindOf, groupHeading, heldLine, isQueueEmpty, isRetryWaiting, keySourceLine, pausedBadge, reasonLabel, requesterLine, retryAtText, rowErrorText, rowLabel, rowMeta } from "./queue-labels.ts";

const row = (over: Partial<QueueRowDto> = {}): QueueRowDto => ({
  jobId: 1, issueId: "I_A", repo: "acme/web", number: 12, projectTitle: "Board", titleSource: "t", titleTranslation: null, state: "waiting",
  itemCount: 3, reason: "new_comment", createdAt: "2026-12-01T03:00:00Z", startedAt: null, nextAttemptAt: null, attempts: 0, maxAttempts: 3, lastError: null, cancelling: false,
  requester: null, keySource: null,
  ...over,
});

describe("queue-labels", () => {
  it("nhãn lý do và meta", () => {
    expect(reasonLabel("requested")).toBe("Dịch ngay");
    expect(rowMeta(row())).toBe("acme/web#12 · Board · 3 nội dung · Bình luận mới");
    expect(rowMeta(row({ repo: null, projectTitle: null }))).toBe("Issue · 3 nội dung · Bình luận mới");
    expect(rowLabel(row({ number: null }))).toBe("Issue");
  });
  it("chờ thử lại chỉ khi waiting + có lỗi", () => {
    expect(isRetryWaiting(row({ lastError: "timeout" }))).toBe(true);
    expect(isRetryWaiting(row())).toBe(false);
    expect(isRetryWaiting(row({ state: "failed", lastError: "timeout" }))).toBe(false);
    expect(retryAtText(row(), new Date())).toBe("Thử lại khi tới lượt");
  });
  it("xác nhận: running là Dừng, còn lại là Huỷ", () => {
    expect(confirmKindOf(row({ state: "running" }))).toBe("stop");
    expect(confirmKindOf(row({ state: "failed" }))).toBe("cancel");
    expect(confirmCopy("stop", "acme/web#12")).toMatchObject({ title: "Dừng dịch acme/web#12?", yes: "Dừng dịch" });
    expect(confirmCopy("cancel", "acme/web#12")).toMatchObject({ title: "Huỷ dịch acme/web#12?", yes: "Huỷ dịch" });
    expect(rowErrorText("retry")).toBe("Không gửi được yêu cầu dịch lại, hãy thử lại.");
  });
  it("tiêu đề nhóm, rỗng, dấu tạm dừng", () => {
    expect(groupHeading("failed", 2)).toBe("Lỗi (2)");
    expect(isQueueEmpty({ running: [], waiting: [], failed: [] })).toBe(true);
    expect(isQueueEmpty({ running: [], waiting: [row()], failed: [] })).toBe(false);
    expect(pausedBadge(true)).toMatchObject({ testId: "nav-queue-paused", tone: "neutral" });
    expect(pausedBadge(false)).toBeNull();
    expect(pausedBadge(null)).toBeNull();
  });
});

describe("116 UI-2 người yêu cầu + nguồn key", () => {
  const mem = { userId: 7, name: "mem1", keyRule: "requester" } as const;
  const admin = { userId: 1, name: "fake-user", keyRule: "app" } as const;
  it("requesterLine: tên, tài khoản không còn, job của app", () => {
    expect(requesterLine(row({ requester: mem }))).toEqual({ rule: "requester", prefix: "Yêu cầu bởi ", name: "mem1" });
    expect(requesterLine(row({ requester: admin }))).toEqual({ rule: "app", prefix: "Yêu cầu bởi ", name: "fake-user" });
    expect(requesterLine(row({ requester: { userId: 9, name: null, keyRule: "requester" } }))).toEqual({ rule: "requester", prefix: "Yêu cầu bởi tài khoản không còn (#9)", name: null });
    expect(requesterLine(row({ requester: null }))).toEqual({ rule: "none", prefix: "Job của app (tự dịch)", name: null });
  });
  it("keySourceLine: phân biệt key chung của app (luật requester) với key của app (luật app / không người yêu cầu)", () => {
    expect(keySourceLine(row({ requester: mem, keySource: "user" }))).toEqual({ source: "user", text: "Key riêng của người yêu cầu" });
    expect(keySourceLine(row({ requester: mem, keySource: "app" }))).toEqual({ source: "app", text: "Key chung của app" });
    expect(keySourceLine(row({ requester: admin, keySource: "app" }))).toEqual({ source: "app", text: "Key của app" });
    expect(keySourceLine(row({ requester: null, keySource: "app" }))).toEqual({ source: "app", text: "Key của app" });
    expect(keySourceLine(row({ requester: mem, keySource: "cli" }))).toEqual({ source: "cli", text: "Claude CLI" });
    expect(keySourceLine(row({ requester: mem, keySource: null }))).toEqual({ source: "none", text: "Chưa chọn key" });
  });
});

describe("board tạm dừng quét (018)", () => {
  it("lý do catch_up là Dịch bù", () => {
    expect(reasonLabel("catch_up")).toBe("Dịch bù");
  });

  it("dòng số bản dịch đang giữ chỉ khi có", () => {
    expect(heldLine(12)).toBe("Ngoài ra có 12 bản dịch đang giữ vì board tạm dừng quét. App dịch khi board được quét lại, hoặc khi có người bấm Dịch ngay.");
    expect(heldLine(0)).toBeNull();
    expect(heldLine(undefined)).toBeNull();
  });
});
