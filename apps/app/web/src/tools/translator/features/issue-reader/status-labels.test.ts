import { describe, expect, it } from "vitest";
import { errorReasonLabel, placeholderText, statusBadge } from "./status-labels.ts";

const now = new Date(2026, 11, 1, 10, 0);
const at = (h: number, m: number) => new Date(2026, 11, 1, h, m).toISOString();
const tr = (stale: boolean) => ({ text: "x", stale, translatedAt: at(9, 0) });

describe("errorReasonLabel", () => {
  it("map mã đã chốt, mã khác hoặc null là lỗi không rõ", () => {
    expect(errorReasonLabel("timeout")).toBe("quá thời gian");
    expect(errorReasonLabel("input_too_large")).toBe("nội dung quá dài");
    expect(errorReasonLabel("output_too_large")).toBe("bản dịch vượt giới hạn độ dài");
    expect(errorReasonLabel("whatever")).toBe("lỗi không rõ");
    expect(errorReasonLabel("toString")).toBe("lỗi không rõ");
    expect(errorReasonLabel(null)).toBe("lỗi không rõ");
  });
});

describe("116 UI-1 nhãn ba mã lỗi key", () => {
  it("errorReasonLabel và câu khối failed / retrying", () => {
    expect(errorReasonLabel("key_rejected")).toBe("key bị từ chối");
    expect(errorReasonLabel("rate_limited")).toBe("key bị giới hạn hoặc hết hạn mức");
    expect(errorReasonLabel("key_unavailable")).toBe("không có key AI dùng được");
    expect(statusBadge(null, { state: "failed", lastError: "key_rejected", nextAttemptAt: null }, now)).toMatchObject({ text: "Dịch lỗi (key bị từ chối)", errorCode: "key_rejected" });
    expect(statusBadge(null, { state: "retrying", lastError: "key_rejected", nextAttemptAt: at(10, 30) }, now)?.text).toBe("Dịch lỗi (key bị từ chối), thử lại lúc 10:30");
  });
});

describe("statusBadge", () => {
  it("bản dịch hiện hành, không job: không nhãn", () => expect(statusBadge(tr(false), null, now)).toBeNull());
  it("không bản dịch, không job: Chưa dịch", () => expect(statusBadge(null, null, now)?.status).toBe("untranslated"));
  it("queued / running", () => {
    expect(statusBadge(null, { state: "queued", lastError: null, nextAttemptAt: null }, now)?.text).toBe("Đang chờ dịch");
    expect(statusBadge(null, { state: "running", lastError: null, nextAttemptAt: null }, now)?.text).toBe("Đang dịch");
  });
  it("retrying có giờ, và thử lại sớm khi nextAttemptAt null", () => {
    const b = statusBadge(null, { state: "retrying", lastError: "timeout", nextAttemptAt: at(10, 1) }, now);
    expect(b).toMatchObject({ text: "Dịch lỗi (quá thời gian), thử lại lúc 10:01", errorCode: "timeout" });
    expect(statusBadge(null, { state: "retrying", lastError: "timeout", nextAttemptAt: null }, now)?.text).toBe("Dịch lỗi (quá thời gian), thử lại sớm");
  });
  it("failed không có giờ thử lại", () => {
    const b = statusBadge(null, { state: "failed", lastError: "input_too_large", nextAttemptAt: null }, now);
    expect(b).toMatchObject({ text: "Dịch lỗi (nội dung quá dài)", nextAttemptAt: null });
  });
  it("bản dịch cũ không job: không nhãn job (nhãn Bản dịch cũ do UI thêm)", () => expect(statusBadge(tr(true), null, now)).toBeNull());
});

describe("placeholderText", () => {
  it("theo bảng trạng thái", () => {
    expect(placeholderText(null, null)).toBe("Nội dung này chưa được dịch.");
    expect(placeholderText(null, { state: "queued", lastError: null, nextAttemptAt: null })).toBe("Bản dịch sẽ hiện ở đây khi dịch xong.");
    expect(placeholderText(null, { state: "failed", lastError: "x", nextAttemptAt: null })).toBe("Sẽ dịch lại khi nội dung trên GitHub thay đổi.");
    expect(placeholderText(tr(true), null)).toBe("Nội dung gốc đã sửa sau lần dịch này.");
    expect(placeholderText(tr(false), null)).toBeNull();
  });
});
