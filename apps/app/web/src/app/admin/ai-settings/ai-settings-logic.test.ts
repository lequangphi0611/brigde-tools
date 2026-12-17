import { describe, expect, it } from "vitest";
import {
  appKeyBody,
  baseUrlErrorMessage,
  baseUrlErrorReason,
  checkBlockedReason,
  checkResultView,
  fetchModelsBody,
  keyErrorMessage,
  keyFormDefaults,
  keySignature,
  lowerFirst,
  modelsMessageView,
  reentryTitle,
  savedSignature,
  stateTone,
  suggestionsOf,
} from "./ai-settings-logic.ts";
import { copy } from "./ai-settings-copy.ts";
import type { AiConnectionCheck, AiSettingsView } from "./api.ts";

const AT = new Date(2026, 11, 10, 8, 23);
const SET_URL = { state: "set", masked: "https://li…al", fingerprint: "0a1b2c3d", updatedAt: "2026-12-10T01:23:00.000Z" } as const;
const SET_KEY = { state: "set", masked: "sk-…WXYZ", model: "m1", authHeader: "bearer", updatedAt: "2026-12-10T01:23:00.000Z" } as const;
const view = (baseUrl: AiSettingsView["baseUrl"], appKey: AiSettingsView["appKey"]): AiSettingsView => ({ baseUrl, appKey });

describe("068 AC-3 copy lỗi base URL (đủ 8 lý do)", () => {
  it("mỗi lý do một câu khác nhau, nguyên văn mục UI", () => {
    const table: Record<string, string> = {
      empty: "Nhập base URL.",
      too_long: "Base URL dài quá 2048 ký tự.",
      has_query: "Base URL không được có phần ?… (query).",
      has_fragment: "Base URL không được có phần #…",
      not_absolute: "Base URL phải là địa chỉ đầy đủ, vd. https://litellm.example.",
      not_https: "Base URL phải dùng https://.",
      has_credentials: "Base URL không được chứa tên đăng nhập hay mật khẩu (dạng https://user:pass@…).",
      v1_suffix: "Bỏ /v1 ở cuối: app tự thêm /v1/… khi gọi LiteLLM.",
    };
    for (const [reason, message] of Object.entries(table)) {
      expect(baseUrlErrorMessage("invalid_base_url", reason)).toBe(message);
      expect(baseUrlErrorReason("invalid_base_url", reason)).toBe(reason);
    }
    expect(new Set(Object.values(table)).size).toBe(8);
  });

  it("kho bí mật, lý do lạ, lỗi mạng", () => {
    expect(baseUrlErrorMessage("secret_store_unavailable")).toBe("Không ghi được kho bí mật (đĩa hoặc quyền thư mục). Xem log [ai-secrets] rồi thử lại.");
    expect(baseUrlErrorMessage("invalid_base_url", "toString")).toBe("Không lưu được base URL, hãy thử lại.");
    expect(baseUrlErrorMessage("network")).toBe("Không lưu được base URL, hãy thử lại.");
    expect(baseUrlErrorReason("network")).toBe("network");
  });
});

describe("068 AC-5 copy lỗi lưu key", () => {
  it("invalid_token, invalid_model, token_required theo trạng thái, kho bí mật, khác", () => {
    expect(keyErrorMessage("invalid_token", "not_set")).toBe("Key không hợp lệ: cần 8–512 ký tự ASCII in được, không có khoảng trắng.");
    expect(keyErrorMessage("invalid_model", "set")).toBe("Nhập model (1–200 ký tự, không có ký tự điều khiển).");
    expect(keyErrorMessage("token_required", "not_set")).toBe("Nhập key để lưu.");
    expect(keyErrorMessage("token_required", "needs_reentry")).toBe("Key cần nhập lại: dán key rồi lưu.");
    expect(keyErrorMessage("secret_store_unavailable", "set")).toBe("Không ghi được kho bí mật (đĩa hoặc quyền thư mục). Xem log [ai-secrets] rồi thử lại.");
    expect(keyErrorMessage("network", "set")).toBe("Không lưu được key, hãy thử lại.");
  });
});

describe("068 form key và request", () => {
  it("ô model điền sẵn model đang lưu; kiểu header đang lưu, mặc định Bearer", () => {
    expect(keyFormDefaults({ state: "not_set" })).toEqual({ model: "", authHeader: "bearer" });
    expect(keyFormDefaults({ ...SET_KEY, authHeader: "x-api-key" })).toEqual({ model: "m1", authHeader: "x-api-key" });
    expect(keyFormDefaults({ ...SET_KEY, state: "needs_reentry" })).toEqual({ model: "m1", authHeader: "bearer" });
  });

  it("ô token trống → bỏ trường token (không gửi chuỗi rỗng)", () => {
    expect(appKeyBody({ token: "", model: "m2", authHeader: "x-api-key" })).toEqual({ model: "m2", authHeader: "x-api-key" });
    expect(appKeyBody({ token: "sk-x", model: "", authHeader: "bearer" })).toEqual({ token: "sk-x", model: "", authHeader: "bearer" });
    expect(fetchModelsBody("", "x-api-key")).toEqual({});
    expect(fetchModelsBody("sk-x", "bearer")).toEqual({ token: "sk-x", authHeader: "bearer" });
  });

  it("chữ ký đổi khi giá trị đã lưu đổi", () => {
    expect(keySignature({ state: "not_set" })).toBe("none");
    expect(keySignature(SET_KEY)).not.toBe(keySignature({ ...SET_KEY, model: "m2" }));
    expect(savedSignature(view(SET_URL, SET_KEY))).not.toBe(savedSignature(view({ ...SET_URL, fingerprint: "ffffffff" }, SET_KEY)));
  });
});

describe("068 AC-11 / AC-14 trạng thái trang", () => {
  it("nút Kiểm thử bị chặn: base URL trước, key sau", () => {
    expect(checkBlockedReason(view({ state: "not_set" }, { state: "not_set" }))).toBe("base_url_not_set");
    expect(checkBlockedReason(view({ state: "not_set" }, SET_KEY))).toBe("base_url_not_set");
    expect(checkBlockedReason(view({ state: "needs_reentry", updatedAt: "x" }, { ...SET_KEY, state: "needs_reentry" }))).toBe("base_url_needs_reentry");
    expect(checkBlockedReason(view(SET_URL, { state: "not_set" }))).toBe("key_not_set");
    expect(checkBlockedReason(view(SET_URL, { ...SET_KEY, state: "needs_reentry" }))).toBe("key_needs_reentry");
    expect(checkBlockedReason(view(SET_URL, SET_KEY))).toBeNull();
  });

  it("câu chặn nguyên văn, tone default", () => {
    const cases: Array<[AiConnectionCheck, string]> = [
      [{ result: "base_url_not_set" }, "Cần đặt base URL trước khi kiểm thử."],
      [{ result: "base_url_needs_reentry" }, "Base URL cần nhập lại trước khi kiểm thử."],
      [{ result: "key_not_set" }, "Cần lưu key của app trước khi kiểm thử."],
      [{ result: "key_needs_reentry" }, "Key cần nhập lại trước khi kiểm thử."],
    ];
    for (const [check, text] of cases) expect(checkResultView(check, null, AT)).toEqual({ tone: "default", body: [text], attrs: { "data-result": check.result } });
  });

  it("tiêu đề Notice cần nhập lại, tone badge", () => {
    const reentry = { state: "needs_reentry", updatedAt: "x" } as const;
    expect(reentryTitle(view(reentry, { ...SET_KEY, state: "needs_reentry" }))).toBe("Cần nhập lại base URL và key");
    expect(reentryTitle(view(reentry, SET_KEY))).toBe("Cần nhập lại base URL");
    expect(reentryTitle(view(SET_URL, { ...SET_KEY, state: "needs_reentry" }))).toBe("Cần nhập lại key");
    expect(reentryTitle(view(SET_URL, SET_KEY))).toBeNull();
    expect([stateTone("not_set"), stateTone("set"), stateTone("needs_reentry")]).toEqual(["neutral", "ok", "warning"]);
  });
});

describe("068 AC-8 / AC-9 / AC-10 kết quả Kiểm thử (đủ bảng)", () => {
  it("ok có model của key; bị cắt nói 'hơn 500'", () => {
    expect(checkResultView({ result: "ok", source: "saved", models: ["a", "m1"], truncated: false, modelListed: true }, "m1", AT)).toEqual({
      tone: "success",
      title: "Kết nối được",
      body: ["LiteLLM trả về 2 model, có model của key (m1).", "Kiểm thử lúc 08:23."],
      attrs: { "data-result": "ok", "data-model-listed": "true" },
    });
    expect(checkResultView({ result: "ok", source: "saved", models: Array(500).fill("x"), truncated: true, modelListed: true }, "m1", AT).body[0]).toBe("LiteLLM trả về hơn 500 model, có model của key (m1).");
  });

  it("ok không có model của key: cảnh báo; 0 model câu riêng", () => {
    expect(checkResultView({ result: "ok", source: "saved", models: ["a"], truncated: false, modelListed: false }, "m-khong-co", AT)).toEqual({
      tone: "warning",
      title: "Kết nối được, nhưng model của key không có trong danh sách",
      body: ["LiteLLM trả về 1 model, không có m-khong-co. Lần gọi model có thể bị từ chối (403): kiểm tra tên model ở khối Key của app.", "Kiểm thử lúc 08:23."],
      attrs: { "data-result": "ok", "data-model-listed": "false" },
    });
    expect(checkResultView({ result: "ok", source: "saved", models: [], truncated: false, modelListed: false }, "m", AT).body[0]).toBe(
      "LiteLLM không trả về model nào cho key này. Lần gọi model có thể bị từ chối (403): kiểm tra quyền của key với người quản lý LiteLLM.",
    );
  });

  it("thất bại HTTP: tiêu đề + nội dung + data-status", () => {
    const table: Array<[AiConnectionCheck, string, string]> = [
      [{ result: "key_rejected", status: 401 }, "Key bị từ chối (401)", "LiteLLM không nhận key này. Kiểm tra key còn hạn và đúng, rồi lưu lại ở khối Key của app."],
      [{ result: "access_denied", status: 403 }, "Không có quyền (403)", "LiteLLM nhận key nhưng không cho xem danh sách model. Hỏi người quản lý LiteLLM về quyền của key."],
      [{ result: "not_found", status: 405 }, "Không tìm thấy API của LiteLLM (405)", "Base URL có thể sai đường dẫn hoặc không phải LiteLLM. Kiểm tra lại địa chỉ gốc."],
      [{ result: "rate_limited", status: 429 }, "LiteLLM đang giới hạn tần suất (429)", "Đợi một lúc rồi kiểm thử lại."],
      [{ result: "gateway_error", status: 503 }, "LiteLLM trả lỗi (HTTP 503)", "Lỗi phía LiteLLM hoặc proxy. Thử lại sau; nếu vẫn lỗi, báo người quản lý LiteLLM."],
    ];
    for (const [check, title, body] of table) {
      const v = checkResultView(check, "m1", AT);
      expect(v).toEqual({ tone: "error", title, body: [body, "Kiểm thử lúc 08:23."], attrs: { "data-result": check.result, "data-status": String((check as { status: number }).status) } });
    }
  });

  it("bad_response và unreachable theo mọi reason", () => {
    expect(checkResultView({ result: "bad_response" }, "m1", AT)).toEqual({
      tone: "error",
      title: "Địa chỉ không trả về danh sách model của LiteLLM",
      body: ["Có phản hồi nhưng sai dạng, có thể bị chuyển hướng sang trang đăng nhập hoặc proxy. Kiểm tra lại base URL.", "Kiểm thử lúc 08:23."],
      attrs: { "data-result": "bad_response" },
    });
    const reasons = {
      tls_untrusted: "Chứng chỉ TLS không được tin cậy (thường do CA nội bộ của công ty). Cấu hình CA cho app bằng NODE_EXTRA_CA_CERTS hoặc kho chứng chỉ hệ thống, khởi động lại app rồi thử lại.",
      tls_hostname: "Tên máy trong chứng chỉ TLS không khớp với base URL. Kiểm tra lại base URL.",
      tls_expired: "Chứng chỉ TLS của LiteLLM đã hết hạn hoặc chưa có hiệu lực. Báo người quản lý LiteLLM.",
      dns: "Không tìm thấy tên máy trong base URL. Kiểm tra VPN và base URL.",
      refused: "Máy chủ từ chối kết nối. Kiểm tra cổng trong base URL và LiteLLM còn chạy.",
      reset: "Kết nối bị ngắt giữa chừng, thường do proxy hoặc tường lửa. Kiểm tra cấu hình proxy (HTTPS_PROXY) rồi thử lại.",
      timeout: "Quá 15 giây không có phản hồi. Kiểm tra VPN và proxy (HTTPS_PROXY, NO_PROXY) rồi thử lại.",
      network: "Lỗi mạng không rõ loại. Kiểm tra VPN và proxy rồi thử lại.",
    } as const;
    for (const [reason, text] of Object.entries(reasons) as Array<[keyof typeof reasons, string]>) {
      expect(checkResultView({ result: "unreachable", reason }, "m1", AT)).toEqual({
        tone: "error",
        title: "Không kết nối được tới LiteLLM",
        body: [text, "Chi tiết: chạy pnpm -s litellm-check trên máy chạy app.", "Kiểm thử lúc 08:23."],
        attrs: { "data-result": "unreachable", "data-reason": reason },
      });
    }
  });

  it("app không phản hồi", () => {
    expect(checkResultView({ result: "app_error" }, "m1", AT)).toEqual({
      tone: "error",
      title: "Không kiểm thử được",
      body: ["App không phản hồi. Kiểm tra app còn chạy rồi thử lại."],
      attrs: { "data-result": "app_error" },
    });
  });
});

describe("068 AC-6 / AC-7 thông báo gợi ý model", () => {
  it("ok: số model, bị cắt, 0 model", () => {
    expect(modelsMessageView({ result: "ok", source: "form", models: ["a", "b", "c"], truncated: false })).toEqual({ result: "ok", text: "LiteLLM trả về 3 model. Chọn một model hoặc gõ tên khác." });
    expect(modelsMessageView({ result: "ok", source: "form", models: ["a"], truncated: true }).text).toBe(
      "LiteLLM trả về hơn 500 model; chỉ hiện 500 model đầu theo thứ tự chữ. Gõ tên nếu không thấy model cần dùng.",
    );
    expect(modelsMessageView({ result: "ok", source: "form", models: [], truncated: false })).toEqual({ result: "ok", tone: "warning", text: "LiteLLM không trả model nào cho key này. Gõ tên model rồi lưu." });
  });

  it("tiền kiểm", () => {
    expect(modelsMessageView({ result: "base_url_not_set" }).text).toBe("Cần đặt base URL trước khi lấy danh sách model.");
    expect(modelsMessageView({ result: "base_url_needs_reentry" }).text).toBe("Base URL cần nhập lại trước khi lấy danh sách model.");
    expect(modelsMessageView({ result: "key_not_set" }).text).toBe("Nhập key ở ô trên để lấy danh sách model.");
    expect(modelsMessageView({ result: "key_needs_reentry" }).text).toBe("Key đã lưu cần nhập lại: dán key ở ô trên để lấy danh sách model.");
  });

  it("thất bại: câu đậm viết thường đầu câu (giữ LiteLLM) rồi nội dung", () => {
    expect(modelsMessageView({ result: "key_rejected", status: 401 })).toEqual({
      result: "key_rejected",
      tone: "error",
      strong: "Không lấy được danh sách model: key bị từ chối (401).",
      text: "LiteLLM không nhận key này. Kiểm tra key còn hạn và đúng, rồi lưu lại ở khối Key của app.",
    });
    expect(modelsMessageView({ result: "gateway_error", status: 500 }).strong).toBe("Không lấy được danh sách model: LiteLLM trả lỗi (HTTP 500).");
    expect(modelsMessageView({ result: "unreachable", reason: "dns" }).strong).toBe("Không lấy được danh sách model: không kết nối được tới LiteLLM.");
    expect(modelsMessageView({ result: "invalid_token" })).toEqual({ result: "invalid_token", tone: "error", text: "Key không hợp lệ: cần 8–512 ký tự ASCII in được, không có khoảng trắng." });
    expect(modelsMessageView({ result: "app_error" })).toEqual({ result: "app_error", tone: "error", text: "Không lấy được danh sách model: app không phản hồi. Thử lại." });
    expect(lowerFirst("Địa chỉ không trả")).toBe("địa chỉ không trả");
  });

  it("gợi ý chỉ từ lần lấy thành công", () => {
    expect(suggestionsOf(null)).toEqual([]);
    expect(suggestionsOf({ result: "key_rejected", status: 401 })).toEqual([]);
    expect(suggestionsOf({ result: "ok", source: "form", models: ["a"], truncated: false })).toEqual(["a"]);
  });
});

describe("114 key của app là key chung", () => {
  it("câu key chung của khối và câu thêm của hộp xoá (câu 068 giữ nguyên)", () => {
    expect(copy.key.sharedNote).toBe(
      "Key này cũng là key chung: người dùng chưa lưu key AI riêng dùng nó cho các tool AI của app, và LiteLLM tính chi tiêu của họ vào key này.",
    );
    expect(copy.deleteDialog.body).toBe(
      "Sau khi xoá, app không gọi được LiteLLM bằng key này nữa cho tới khi lưu key mới. Base URL vẫn giữ. Không hoàn tác được: muốn dùng lại phải dán lại key.",
    );
    expect(copy.deleteDialog.shared).toBe("Người dùng chưa lưu key AI riêng sẽ không dùng được các tool AI của app cho tới khi app có key mới hoặc họ lưu key riêng.");
  });
});
