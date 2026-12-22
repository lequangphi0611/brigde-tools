import { describe, expect, it } from "vitest";
import { aiUnavailableNotice, isAiUnavailableReason, isDoneVisible, keyProblemNotice, showTranslateNow, translateNowDoneText, translateNowLabel, translateNowNotices } from "./translate-now.ts";

describe("translate-now (011)", () => {
  it("nhãn nút kèm số nội dung", () => {
    expect(translateNowLabel(3)).toBe("Dịch ngay (3)");
  });
  it("nút chỉ hiện khi count > 0", () => {
    expect(showTranslateNow(0)).toBe(false);
    expect(showTranslateNow(1)).toBe(true);
  });
  it("câu đã gửi theo queued", () => {
    expect(translateNowDoneText(3)).toBe("Đã đưa 3 nội dung vào hàng đợi dịch.");
    expect(translateNowDoneText(0)).toBe("Không còn nội dung nào cần dịch.");
  });
  it("câu đã gửi hiện tới khi count đổi khỏi mức sau khi tải lại", () => {
    expect(isDoneVisible(null, 0)).toBe(false);
    expect(isDoneVisible({ queued: 3, baselineCount: 0 }, 0)).toBe(true);
    expect(isDoneVisible({ queued: 3, baselineCount: 0 }, 3)).toBe(false);
  });
});

describe("116 UI-1 Notice của Dịch ngay", () => {
  it("aiUnavailableNotice: copy chính xác theo lý do; link Key AI ở 3 lý do đầu, base_url_* không link", () => {
    expect(aiUnavailableNotice("key_not_set")).toEqual({
      reason: "key_not_set",
      title: "Chưa có key AI của bạn",
      body: "Bạn chưa lưu key AI riêng và app chưa có key chung dùng được nên chưa dịch được. Lưu key ở trang Key AI rồi bấm Dịch ngay lại, hoặc báo admin.",
      keyLink: true,
    });
    expect(aiUnavailableNotice("key_needs_reentry")).toEqual({
      reason: "key_needs_reentry",
      title: "Cần nhập lại key AI",
      body: "Key AI đã lưu của bạn không dùng được nữa. Nhập lại key ở trang Key AI rồi bấm Dịch ngay lại.",
      keyLink: true,
    });
    expect(aiUnavailableNotice("shared_key_off")).toEqual({
      reason: "shared_key_off",
      title: "Key chung không dùng cho Dịch ngay",
      body: "Admin đã tắt key chung của app cho Dịch ngay của thành viên, và bạn chưa lưu key AI riêng. Lưu key ở trang Key AI rồi bấm Dịch ngay lại, hoặc báo admin.",
      keyLink: true,
    });
    expect(aiUnavailableNotice("base_url_not_set")).toEqual({
      reason: "base_url_not_set",
      title: "AI chưa được cài cho app",
      body: "Admin chưa đặt địa chỉ LiteLLM của app nên chưa dịch được. Báo admin.",
      keyLink: false,
    });
    expect(aiUnavailableNotice("base_url_needs_reentry")).toEqual({
      reason: "base_url_needs_reentry",
      title: "Cài đặt AI của app cần làm lại",
      body: "Admin cần nhập lại địa chỉ LiteLLM của app nên chưa dịch được. Báo admin.",
      keyLink: false,
    });
  });
  it("keyProblemNotice: copy chính xác theo mã; link trừ rate_limited; mã lạ → null", () => {
    expect(keyProblemNotice("key_rejected")).toEqual({
      reason: "key_rejected",
      title: "AI từ chối key của bạn",
      body: "Lần dịch issue này bằng key AI riêng của bạn bị từ chối: key có thể đã hết hạn, bị thu hồi hoặc không có quyền gọi model. Kiểm tra hoặc thay key ở trang Key AI rồi bấm Dịch ngay lại.",
      keyLink: true,
    });
    expect(keyProblemNotice("rate_limited")).toEqual({
      reason: "rate_limited",
      title: "Key AI của bạn đang bị giới hạn",
      body: "Lần dịch issue này bằng key AI riêng của bạn không chạy được vì key đang bị giới hạn số yêu cầu hoặc đã hết hạn mức. Đợi ít phút rồi bấm Dịch ngay lại; nếu vẫn lỗi, báo admin.",
      keyLink: false,
    });
    expect(keyProblemNotice("key_unavailable")).toEqual({
      reason: "key_unavailable",
      title: "Không có key AI để dịch",
      body: "Lúc dịch, bạn không còn key AI riêng dùng được và key chung của app không dùng được cho Dịch ngay của bạn. Lưu key ở trang Key AI rồi bấm Dịch ngay lại, hoặc báo admin.",
      keyLink: true,
    });
    expect(keyProblemNotice("toString")).toBeNull();
    expect(keyProblemNotice("process_failed")).toBeNull();
  });
  it("isAiUnavailableReason: chỉ 5 lý do của 409 ai_unavailable", () => {
    expect(["key_not_set", "key_needs_reentry", "shared_key_off", "base_url_not_set", "base_url_needs_reentry"].every(isAiUnavailableReason)).toBe(true);
    expect(isAiUnavailableReason("cli_mode")).toBe(false);
    expect(isAiUnavailableReason("constructor")).toBe(false);
  });

  const base = { count: 3, pending: false, failed: false, aiReason: null, keyProblem: null } as const;
  it("translateNowNotices: lỗi mạng → error; 409 → ai-notice (không error); hai thứ loại trừ nhau", () => {
    expect(translateNowNotices({ ...base, failed: true })).toEqual({ error: true, ai: null, keyProblem: null });
    expect(translateNowNotices({ ...base, aiReason: "shared_key_off" })).toMatchObject({ error: false, ai: { reason: "shared_key_off" }, keyProblem: null });
  });
  it("translateNowNotices: key-problem hiện khi không có ai-notice; ai-notice hiện thì ẩn key-problem", () => {
    expect(translateNowNotices({ ...base, keyProblem: { reason: "key_rejected" } })).toMatchObject({ error: false, ai: null, keyProblem: { reason: "key_rejected" } });
    expect(translateNowNotices({ ...base, aiReason: "key_not_set", keyProblem: { reason: "key_rejected" } })).toMatchObject({ ai: { reason: "key_not_set" }, keyProblem: null });
    // translate-now-error đi cùng key-problem (ưu tiên: error/ai-notice rồi key-problem).
    expect(translateNowNotices({ ...base, failed: true, keyProblem: { reason: "rate_limited" } })).toMatchObject({ error: true, keyProblem: { reason: "rate_limited" } });
  });
  it("translateNowNotices: đang gửi → không error, không ai-notice; count = 0 → không ai-notice, không key-problem; mã lạ → không key-problem", () => {
    expect(translateNowNotices({ ...base, pending: true, failed: true, aiReason: "key_not_set", keyProblem: { reason: "key_rejected" } })).toMatchObject({
      error: false,
      ai: null,
      keyProblem: { reason: "key_rejected" },
    });
    expect(translateNowNotices({ ...base, count: 0, aiReason: "key_not_set", keyProblem: { reason: "key_rejected" } })).toEqual({ error: false, ai: null, keyProblem: null });
    expect(translateNowNotices({ ...base, keyProblem: { reason: "boom" } }).keyProblem).toBeNull();
  });
});
