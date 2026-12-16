import { describe, expect, it } from "vitest";
import type { AiConnectionCheck, GatewayUnreachable } from "../ai-connection/ai-connection-types.ts";
import { aiKeyCopy, accountNavCopy } from "./account-ai-key-copy.ts";
import {
  baseUrlNote,
  blockedCheckView,
  checkResultView,
  checkRunState,
  checkSignature,
  fetchModelsBlocked,
  excludedText,
  inUseDisplay,
  inUseView,
  invalidField,
  keyErrorMessage,
  modelsMessageView,
  type AccountAiKeyView,
} from "./account-ai-key-logic.ts";
import { copy as adminCopy } from "../admin/ai-settings/ai-settings-copy.ts";

const AT = new Date(2026, 11, 12, 14, 32);
const SET_KEY = { state: "set", masked: "sk-…WXYZ", model: "m-a", authHeader: "bearer", updatedAt: "2026-12-12T07:32:00.000Z" } as const;
const REENTRY_KEY = { ...SET_KEY, state: "needs_reentry" } as const;
const view = (key: AccountAiKeyView["key"], appBaseUrl: AccountAiKeyView["appBaseUrl"]): AccountAiKeyView => ({ key, appBaseUrl });

describe("073 khu Tài khoản và khối Key AI: copy nguyên văn mục UI", () => {
  it("thanh con, tiêu đề, câu phân biệt, Notice", () => {
    expect(accountNavCopy).toEqual({ label: "Mục tài khoản", info: "Thông tin", aiKey: "Key AI" });
    expect(aiKeyCopy.title).toBe("Key AI của bạn");
    expect(aiKeyCopy.introOwn).toBe("Đây là key của riêng bạn; LiteLLM tính chi tiêu vào key này. Không phải key của app.");
    expect(aiKeyCopy.introUse).toBe("Các tool AI của app dùng key này khi bạn gọi AI. Bản dịch của Issue Translator vẫn dùng key của app.");
    expect(aiKeyCopy.reentryTitle).toBe("Cần nhập lại key");
    expect(aiKeyCopy.limitationTitle).toBe("Giới hạn của việc mã hoá");
    expect(aiKeyCopy.limitationBody).not.toContain("base URL");
    expect(aiKeyCopy.deleteDialog.title).toBe("Xoá key của bạn?");
    expect(aiKeyCopy.deleteDialog.body).toContain("Key của app không bị ảnh hưởng.");
  });

  it("phần chung 068 đọc cùng hằng với Cài đặt AI (068 không đổi chữ nào)", () => {
    expect(aiKeyCopy.key.states).toEqual(adminCopy.key.states);
    expect(aiKeyCopy.key.tokenHints).toEqual(adminCopy.key.tokenHints);
    expect(aiKeyCopy.key.modelHint).toBe(adminCopy.key.modelHint);
    expect(aiKeyCopy.check.okTitle).toBe(adminCopy.check.okTitle);
    expect(aiKeyCopy.check.failures.access_denied.body).toBe(adminCopy.check.failures.access_denied.body);
    expect(aiKeyCopy.check.failures.rate_limited.body).toBe(adminCopy.check.failures.rate_limited.body);
    expect(aiKeyCopy.check.failures.gateway_error.body).toBe(adminCopy.check.failures.gateway_error.body);
    expect(aiKeyCopy.models.ok(3)).toBe(adminCopy.models.ok(3));
  });
});

describe("073 AC-9 / AC-12 trạng thái nút theo base URL của app và key", () => {
  it("base URL chưa dùng được: Notice là lý do chung, nút Kiểm thử và Lấy danh sách model vô hiệu, không kết quả chặn", () => {
    for (const s of ["not_set", "needs_reentry"] as const) {
      const v = view(SET_KEY, s);
      expect(baseUrlNote(v)).toBe(s);
      expect(checkRunState(v)).toEqual({ kind: "base_url" });
      expect(fetchModelsBlocked(v)).toBe(true);
    }
    expect(aiKeyCopy.baseUrlNote.not_set).toBe(
      "Admin chưa đặt địa chỉ LiteLLM của app; liên hệ admin. Bạn vẫn lưu được key, nhưng chưa kiểm thử hay lấy danh sách model được.",
    );
    expect(aiKeyCopy.baseUrlNote.needs_reentry).toBe(
      "Admin cần nhập lại địa chỉ LiteLLM của app; liên hệ admin. Bạn vẫn lưu được key, nhưng chưa kiểm thử hay lấy danh sách model được.",
    );
  });

  it("base URL đã đặt: key chưa có / cần nhập lại → kết quả chặn; đã lưu → bấm được; Lấy danh sách model luôn bấm được", () => {
    expect(baseUrlNote(view({ state: "not_set" }, "set"))).toBeNull();
    expect(checkRunState(view({ state: "not_set" }, "set"))).toEqual({ kind: "key", reason: "key_not_set" });
    expect(checkRunState(view(REENTRY_KEY, "set"))).toEqual({ kind: "key", reason: "key_needs_reentry" });
    expect(checkRunState(view(SET_KEY, "set"))).toEqual({ kind: "ready" });
    expect(fetchModelsBlocked(view({ state: "not_set" }, "set"))).toBe(false);
    expect(blockedCheckView("key_not_set")).toEqual({ tone: "default", body: ["Lưu key của bạn trước khi kiểm thử."], attrs: { "data-result": "key_not_set" } });
    expect(blockedCheckView("key_needs_reentry").body).toEqual(["Key cần nhập lại trước khi kiểm thử."]);
    expect(blockedCheckView("base_url_not_set").body).toEqual(["Admin chưa đặt địa chỉ LiteLLM của app; liên hệ admin."]);
    expect(blockedCheckView("base_url_needs_reentry").body).toEqual(["Admin cần nhập lại địa chỉ LiteLLM của app; liên hệ admin."]);
  });

  it("chữ ký phần Kiểm thử đổi khi key hoặc base URL của app đổi", () => {
    const a = checkSignature(view(SET_KEY, "set"));
    expect(checkSignature(view(SET_KEY, "needs_reentry"))).not.toBe(a);
    expect(checkSignature(view({ ...SET_KEY, model: "m-b" }, "set"))).not.toBe(a);
    expect(checkSignature(view(SET_KEY, "set"))).toBe(a);
  });
});

describe("073 AC-3 / AC-4 lỗi lưu key", () => {
  it("câu theo mã, token_required theo trạng thái, kho bí mật bản 073, khác → câu chung", () => {
    expect(keyErrorMessage("invalid_token", "not_set")).toBe("Key không hợp lệ: cần 8–512 ký tự ASCII in được, không có khoảng trắng.");
    expect(keyErrorMessage("invalid_model", "set")).toBe("Nhập model (1–200 ký tự, không có ký tự điều khiển).");
    expect(keyErrorMessage("token_required", "not_set")).toBe("Nhập key để lưu.");
    expect(keyErrorMessage("token_required", "needs_reentry")).toBe("Key cần nhập lại: dán key rồi lưu.");
    expect(keyErrorMessage("secret_store_unavailable", "set")).toBe("Không ghi được kho bí mật của app (đĩa hoặc quyền thư mục). Thử lại; nếu vẫn lỗi, báo admin.");
    for (const code of ["invalid_input", "network", "provider_in_use", "constructor"]) expect(keyErrorMessage(code, "set")).toBe("Không lưu được key, hãy thử lại.");
  });

  it("ô cần focus theo mã lỗi", () => {
    expect(invalidField("invalid_token")).toBe("token");
    expect(invalidField("token_required")).toBe("token");
    expect(invalidField("invalid_model")).toBe("model");
    expect(invalidField("network")).toBeNull();
    expect(invalidField(null)).toBeNull();
  });
});

describe("073 AC-7 / AC-8 kết quả Kiểm thử (bản 073: báo admin, không có dòng litellm-check)", () => {
  it("ok có model của key; không có model → câu ô Model bên trên", () => {
    const ok: AiConnectionCheck = { result: "ok", source: "saved", models: ["m-a"], truncated: false, modelListed: true };
    expect(checkResultView(ok, "m-a", AT)).toEqual({
      tone: "success",
      title: "Kết nối được",
      body: ["LiteLLM trả về 1 model, có model của key (m-a).", "Kiểm thử lúc 14:32."],
      attrs: { "data-result": "ok", "data-model-listed": "true" },
    });
    const missing: AiConnectionCheck = { result: "ok", source: "saved", models: ["m-z"], truncated: false, modelListed: false };
    const v = checkResultView(missing, "m-a", AT);
    expect(v.tone).toBe("warning");
    expect(v.title).toBe("Kết nối được, nhưng model của key không có trong danh sách");
    expect(v.body[0]).toBe("LiteLLM trả về 1 model, không có m-a. Lần gọi model có thể bị từ chối (403): kiểm tra tên model ở ô Model bên trên.");
    expect(v.attrs).toEqual({ "data-result": "ok", "data-model-listed": "false" });
  });

  it("thất bại HTTP: tiêu đề chung 068, thân bản 073 cho key_rejected và not_found", () => {
    const table: Array<[AiConnectionCheck, string, string]> = [
      [{ result: "key_rejected", status: 401 }, "Key bị từ chối (401)", "LiteLLM không nhận key này. Kiểm tra key còn hạn và đúng, rồi dán lại key và lưu."],
      [{ result: "access_denied", status: 403 }, "Không có quyền (403)", "LiteLLM nhận key nhưng không cho xem danh sách model. Hỏi người quản lý LiteLLM về quyền của key."],
      [{ result: "not_found", status: 404 }, "Không tìm thấy API của LiteLLM (404)", "Địa chỉ LiteLLM của app có thể sai đường dẫn. Báo admin."],
      [{ result: "rate_limited", status: 429 }, "LiteLLM đang giới hạn tần suất (429)", "Đợi một lúc rồi kiểm thử lại."],
      [{ result: "gateway_error", status: 502 }, "LiteLLM trả lỗi (HTTP 502)", "Lỗi phía LiteLLM hoặc proxy. Thử lại sau; nếu vẫn lỗi, báo người quản lý LiteLLM."],
    ];
    for (const [check, title, body] of table) {
      const v = checkResultView(check, "m-a", AT);
      expect(v.tone).toBe("error");
      expect(v.title).toBe(title);
      expect(v.body).toEqual([body, "Kiểm thử lúc 14:32."]);
      expect(v.attrs["data-status"]).toBe(String((check as { status: number }).status));
    }
  });

  it("bad_response và unreachable theo mọi reason: không có dòng 'Chi tiết: pnpm -s litellm-check'", () => {
    const bad = checkResultView({ result: "bad_response" }, null, AT);
    expect(bad.title).toBe("Địa chỉ không trả về danh sách model của LiteLLM");
    expect(bad.body[0]).toBe("Có phản hồi nhưng sai dạng, có thể bị chuyển hướng sang trang đăng nhập hoặc proxy. Báo admin kiểm tra địa chỉ LiteLLM của app.");
    const bodies: Record<GatewayUnreachable, string> = {
      tls_untrusted: "Máy chạy app không tin chứng chỉ TLS của LiteLLM (thường do CA nội bộ của công ty). Báo admin.",
      tls_hostname: "Tên máy trong chứng chỉ TLS không khớp với địa chỉ LiteLLM của app. Báo admin.",
      tls_expired: "Chứng chỉ TLS của LiteLLM đã hết hạn hoặc chưa có hiệu lực. Báo admin.",
      dns: "Máy chạy app không tìm thấy tên máy của LiteLLM. Báo admin.",
      refused: "LiteLLM từ chối kết nối từ máy chạy app. Báo admin.",
      reset: "Kết nối từ máy chạy app bị ngắt giữa chừng, thường do proxy hoặc tường lửa. Báo admin.",
      timeout: "Quá 15 giây không có phản hồi từ LiteLLM. Thử lại; nếu vẫn lỗi, báo admin.",
      network: "Lỗi mạng không rõ loại giữa máy chạy app và LiteLLM. Báo admin.",
    };
    for (const [reason, body] of Object.entries(bodies) as Array<[GatewayUnreachable, string]>) {
      const v = checkResultView({ result: "unreachable", reason }, null, AT);
      expect(v.title).toBe("Không kết nối được tới LiteLLM");
      expect(v.body).toEqual([body, "Kiểm thử lúc 14:32."]);
      expect(v.attrs).toEqual({ "data-result": "unreachable", "data-reason": reason });
      expect(v.body.join(" ")).not.toContain("litellm-check");
      expect(v.body.join(" ")).not.toContain("base URL");
    }
  });

  it("app không phản hồi; mã chặn do server trả giữa chừng", () => {
    expect(checkResultView({ result: "app_error" }, null, AT)).toEqual({
      tone: "error",
      title: "Không kiểm thử được",
      body: ["App không phản hồi. Kiểm tra app còn chạy rồi thử lại."],
      attrs: { "data-result": "app_error" },
    });
    expect(checkResultView({ result: "key_not_set" }, null, AT).body).toEqual(["Lưu key của bạn trước khi kiểm thử."]);
  });
});

describe("073 AC-6 dòng Lấy danh sách model", () => {
  it("ok, bị cắt, 0 model", () => {
    expect(modelsMessageView({ result: "ok", source: "form", models: ["m-a", "m-b"], truncated: false })).toEqual({
      result: "ok",
      text: "LiteLLM trả về 2 model. Chọn một model hoặc gõ tên khác.",
    });
    expect(modelsMessageView({ result: "ok", source: "form", models: ["x"], truncated: true }).text).toContain("hơn 500 model");
    expect(modelsMessageView({ result: "ok", source: "form", models: [], truncated: false })).toMatchObject({ tone: "warning" });
  });

  it("tiền kiểm: base URL bản 073, key chung 068", () => {
    expect(modelsMessageView({ result: "base_url_not_set" }).text).toBe("Admin chưa đặt địa chỉ LiteLLM của app; chưa lấy được danh sách model.");
    expect(modelsMessageView({ result: "base_url_needs_reentry" }).text).toBe("Admin cần nhập lại địa chỉ LiteLLM của app; chưa lấy được danh sách model.");
    expect(modelsMessageView({ result: "key_not_set" }).text).toBe("Nhập key ở ô trên để lấy danh sách model.");
    expect(modelsMessageView({ result: "key_needs_reentry" }).text).toBe("Key đã lưu cần nhập lại: dán key ở ô trên để lấy danh sách model.");
  });

  it("thất bại từ gateway: câu đậm + thân bản 073; invalid_token; app không phản hồi", () => {
    expect(modelsMessageView({ result: "unreachable", reason: "dns" })).toEqual({
      result: "unreachable",
      tone: "error",
      strong: "Không lấy được danh sách model: không kết nối được tới LiteLLM.",
      text: "Máy chạy app không tìm thấy tên máy của LiteLLM. Báo admin.",
    });
    expect(modelsMessageView({ result: "key_rejected", status: 401 }).strong).toBe("Không lấy được danh sách model: key bị từ chối (401).");
    expect(modelsMessageView({ result: "invalid_token" }).text).toBe("Key không hợp lệ: cần 8–512 ký tự ASCII in được, không có khoảng trắng.");
    expect(modelsMessageView({ result: "app_error" }).text).toBe("Không lấy được danh sách model: app không phản hồi. Thử lại.");
  });
});

describe("114 key đang dùng (account-ai-key-in-use): copy nguyên văn mục UI", () => {
  it("user / app: Notice mặc định, không data-reason", () => {
    expect(inUseView({ source: "user" })).toEqual({
      source: "user",
      reason: null,
      variant: "default",
      title: "Tool AI đang dùng key của bạn",
      body: "Các tool AI của app gọi LiteLLM bằng key bạn đã lưu bên dưới. Nếu bạn xoá key này, tool dùng key chung của app (nếu app có).",
      excluded: null,
    });
    expect(inUseView({ source: "app" })).toEqual({
      source: "app",
      reason: null,
      variant: "default",
      title: "Tool AI đang dùng key chung của app",
      body: "Bạn chưa lưu key riêng nên các tool AI của app dùng key chung của app; LiteLLM tính chi tiêu vào key của app. Lưu key riêng bên dưới thì tool chuyển sang key của bạn.",
      excluded: null,
    });
  });

  it("none: Notice warning, data-reason theo lý do, đủ 4 lý do", () => {
    const body = (reason: "key_not_set" | "key_needs_reentry" | "base_url_not_set" | "base_url_needs_reentry") => {
      const v = inUseView({ source: "none", reason });
      expect(v).toMatchObject({ source: "none", reason, variant: "warning", title: "Tool AI chưa dùng được" });
      return v.body;
    };
    expect(body("key_not_set")).toBe("Bạn chưa lưu key riêng và app chưa có key chung dùng được. Lưu key của bạn bên dưới, hoặc báo admin.");
    expect(body("key_needs_reentry")).toBe(
      "Key bạn đã lưu cần nhập lại, và app không dùng key chung thay cho key này. Nhập lại key bên dưới, hoặc xoá key của bạn để dùng key chung của app (nếu app có).",
    );
    expect(body("base_url_not_set")).toBe("Admin chưa đặt địa chỉ LiteLLM của app nên tool AI chưa gọi được. Báo admin.");
    expect(body("base_url_needs_reentry")).toBe("Admin cần nhập lại địa chỉ LiteLLM của app nên tool AI chưa gọi được. Báo admin.");
  });

  it("đang tải / lỗi tải; có dữ liệu thì giữ dù lần làm mới lỗi", () => {
    expect(inUseDisplay(undefined, false)).toEqual({ kind: "loading" });
    expect(inUseDisplay(undefined, true)).toEqual({ kind: "error" });
    expect(inUseDisplay({ source: "app" }, true)).toEqual({ kind: "ready", view: inUseView({ source: "app" }) });
    expect(aiKeyCopy.inUse.loading).toBe("Đang tải key đang dùng…");
    expect(aiKeyCopy.inUse.loadErrorTitle).toBe("Không tải được key đang dùng");
    expect(aiKeyCopy.inUse.loadErrorBody).toBe("Phần còn lại của trang vẫn dùng được. Kiểm tra app còn chạy rồi thử lại.");
    expect(aiKeyCopy.inUse.retry).toBe("Thử lại");
  });

  it("hộp xoá key cá nhân: câu 073 giữ nguyên, thêm câu key chung", () => {
    expect(aiKeyCopy.deleteDialog.body).toBe(
      "Sau khi xoá, các tool AI của app không gọi được LiteLLM bằng key của bạn nữa cho tới khi bạn lưu key mới. Key của app không bị ảnh hưởng. Không hoàn tác được: muốn dùng lại phải dán lại key.",
    );
    expect(aiKeyCopy.deleteDialog.shared).toBe("Trong lúc đó, các tool AI dùng key chung của app nếu app có key chung dùng được.");
    expect(aiKeyCopy.introOwn).toBe("Đây là key của riêng bạn; LiteLLM tính chi tiêu vào key này. Không phải key của app.");
  });
});

describe("115 tính năng không dùng key chung (account-ai-key-in-use-excluded, UI-3)", () => {
  it("app + excludedFeatures: đoạn thứ hai theo nhãn; không có trường / rỗng: như 114", () => {
    expect(inUseView({ source: "app", excludedFeatures: ["worklog"] })).toMatchObject({
      source: "app",
      reason: null,
      title: "Tool AI đang dùng key chung của app",
      excluded: "Key chung không dùng cho Worklog Assistant: admin đã tắt. Muốn dùng tính năng này, lưu key riêng bên dưới.",
    });
    expect(inUseView({ source: "app", excludedFeatures: [] }).excluded).toBeNull();
    expect(inUseView({ source: "app" }).excluded).toBeNull();
    expect(inUseView({ source: "user" }).excluded).toBeNull();
    expect(inUseView({ source: "none", reason: "key_not_set" }).excluded).toBeNull();
  });

  it("nhiều tính năng nối \", \"; mã lạ hiện chính mã", () => {
    expect(excludedText(["worklog", "x-moi"])).toBe(
      "Key chung không dùng cho Worklog Assistant, x-moi: admin đã tắt. Muốn dùng các tính năng này, lưu key riêng bên dưới.",
    );
    // 116: member-translate có nhãn.
    expect(excludedText(["worklog", "member-translate"])).toBe(
      "Key chung không dùng cho Worklog Assistant, Issue Translator (Dịch ngay của thành viên): admin đã tắt. Muốn dùng các tính năng này, lưu key riêng bên dưới.",
    );
    expect(excludedText(["x-moi"])).toBe("Key chung không dùng cho x-moi: admin đã tắt. Muốn dùng tính năng này, lưu key riêng bên dưới.");
  });
});
