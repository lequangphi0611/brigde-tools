import type { AiConnectionHttpFailure, CredentialUnavailable, GatewayUnreachable } from "./ai-connection-types.ts";

/**
 * Copy dùng chung của key AI và kết quả kiểm thử kết nối (068, mục UI; 073 mục UI cột "chung 068"): một hằng cho cả Cài đặt AI
 * (`admin/ai-settings/ai-settings-copy.ts`) và Key AI của bạn (`identity/account-ai-key-copy.ts`). Nguyên văn, không sửa ở component.
 * Phần khác nhau theo nơi dùng (câu hành động, câu chặn) nằm ở copy của từng nơi; logic nhận bộ copy qua tham số (`ai-connection-logic.ts`).
 */

/** Nhãn, gợi ý, nút của khối key (trạng thái, facts, form). */
export const keyFieldsCopy = {
  states: { not_set: "Chưa có", set: "Đã lưu", needs_reentry: "Cần nhập lại" },
  key: "Key",
  keyUnreadable: " · không giải mã được, cần nhập lại",
  model: "Model",
  authHeader: "Kiểu header",
  authHeaderValues: { bearer: "Bearer", "x-api-key": "x-api-key" },
  updated: "Cập nhật",
  tokenLabels: { not_set: "Key", set: "Key mới", needs_reentry: "Nhập lại key" },
  tokenHints: {
    not_set: "Dán key LiteLLM (thường bắt đầu bằng sk-). Sau khi lưu, ô được xoá trống.",
    set: "Để trống để giữ key đang lưu, chỉ đổi model hoặc kiểu header.",
    needs_reentry: "Key đã lưu không giải mã được nữa, cần dán lại key.",
  },
  modelLabel: "Model",
  modelPlaceholder: "vd. claude-sonnet-4-5",
  modelHint: "Gõ tên model hoặc alias của key. “Lấy danh sách model” dùng key đang nhập ở trên, nếu trống thì dùng key đã lưu.",
  fetchModels: "Lấy danh sách model",
  fetchingModels: "Đang lấy…",
  suggestionsLabel: "Model LiteLLM trả về",
  authHeaderLegend: "Kiểu header xác thực",
  authHeaderOptions: { bearer: "Bearer (Authorization)", "x-api-key": "x-api-key" },
  authHeaderHint: "Mặc định Bearer. Chỉ đổi khi LiteLLM của bạn yêu cầu x-api-key.",
  save: "Lưu key",
  /** 191 A5/A6: cạnh nút Lưu sau khi lưu xong. */
  saved: "Đã lưu key.",
  /** 191 A6: đầu dòng gợi ý của ô Model. */
  modelRequired: "Bắt buộc.",
  saving: "Đang lưu…",
  delete: "Xoá key",
} as const;

/** Lỗi khi lưu key (chung); `secret_store_unavailable` khác theo nơi dùng. */
export const keyErrorsCopy = {
  invalid_token: "Key không hợp lệ: cần 8–512 ký tự ASCII in được, không có khoảng trắng.",
  invalid_model: "Nhập model (1–200 ký tự, không có ký tự điều khiển).",
  token_required_new: "Nhập key để lưu.",
  token_required_reentry: "Key cần nhập lại: dán key rồi lưu.",
  failed: "Không lưu được key, hãy thử lại.",
} as const;

export const commonCopy = {
  limitationTitle: "Giới hạn của việc mã hoá",
  reentryTitleKey: "Cần nhập lại key",
  loadErrorBody: "Kiểm tra app còn chạy rồi thử lại.",
  retry: "Thử lại",
  deleteConfirm: "Xoá key",
  deleteCancel: "Huỷ",
} as const;

/** Dòng dưới ô model sau "Lấy danh sách model" (phần chung; câu chặn base URL theo nơi dùng). */
export const modelsSharedCopy = {
  ok: (n: number) => `LiteLLM trả về ${n} model. Chọn một model hoặc gõ tên khác.`,
  truncated: "LiteLLM trả về hơn 500 model; chỉ hiện 500 model đầu theo thứ tự chữ. Gõ tên nếu không thấy model cần dùng.",
  empty: "LiteLLM không trả model nào cho key này. Gõ tên model rồi lưu.",
  key_not_set: "Nhập key ở ô trên để lấy danh sách model.",
  key_needs_reentry: "Key đã lưu cần nhập lại: dán key ở ô trên để lấy danh sách model.",
  failedPrefix: (title: string) => `Không lấy được danh sách model: ${title}.`,
  appError: "Không lấy được danh sách model: app không phản hồi. Thử lại.",
} as const;

/** Kết quả nút "Kiểm thử" (phần chung: tiêu đề, câu lỗi phía LiteLLM). */
export const checkSharedCopy = {
  run: "Kiểm thử",
  running: "Đang kiểm thử…",
  runningNote: "Tối đa 15 giây.",
  at: (hm: string) => `Kiểm thử lúc ${hm}.`,
  okTitle: "Kết nối được",
  okListed: (count: string, model: string) => `LiteLLM trả về ${count} model, có model của key (${model}).`,
  okCount: (count: string) => `LiteLLM trả về ${count} model.`,
  notListedTitle: "Kết nối được, nhưng model của key không có trong danh sách",
  notListedEmpty: "LiteLLM không trả về model nào cho key này. Lần gọi model có thể bị từ chối (403): kiểm tra quyền của key với người quản lý LiteLLM.",
  moreThan500: "hơn 500",
  failureTitles: {
    key_rejected: () => "Key bị từ chối (401)",
    access_denied: () => "Không có quyền (403)",
    not_found: (status: number) => `Không tìm thấy API của LiteLLM (${status})`,
    rate_limited: () => "LiteLLM đang giới hạn tần suất (429)",
    gateway_error: (status: number) => `LiteLLM trả lỗi (HTTP ${status})`,
  },
  accessDeniedBody: "LiteLLM nhận key nhưng không cho xem danh sách model. Hỏi người quản lý LiteLLM về quyền của key.",
  rateLimitedBody: "Đợi một lúc rồi kiểm thử lại.",
  gatewayErrorBody: "Lỗi phía LiteLLM hoặc proxy. Thử lại sau; nếu vẫn lỗi, báo người quản lý LiteLLM.",
  badResponseTitle: "Địa chỉ không trả về danh sách model của LiteLLM",
  unreachableTitle: "Không kết nối được tới LiteLLM",
  appErrorTitle: "Không kiểm thử được",
  appErrorBody: "App không phản hồi. Kiểm tra app còn chạy rồi thử lại.",
} as const;

// ---- Bộ copy mà logic nhận theo nơi dùng ----

export interface FailureEntry {
  readonly title: (status: number) => string;
  readonly body: string;
}

/** Copy kết quả "Kiểm thử" mà `checkResultView` cần. `unreachableDetail` vắng = không có dòng chi tiết (073). */
export interface CheckCopy {
  readonly at: (hm: string) => string;
  readonly okTitle: string;
  readonly okListed: (count: string, model: string) => string;
  readonly okCount: (count: string) => string;
  readonly notListedTitle: string;
  readonly notListed: (count: string, model: string) => string;
  readonly notListedEmpty: string;
  readonly moreThan500: string;
  readonly failures: { readonly [K in AiConnectionHttpFailure]: FailureEntry };
  readonly badResponseTitle: string;
  readonly badResponseBody: string;
  readonly unreachableTitle: string;
  readonly unreachable: { readonly [K in GatewayUnreachable]: string };
  readonly unreachableDetail?: string;
  readonly appErrorTitle: string;
  readonly appErrorBody: string;
  readonly blocked: { readonly [K in CredentialUnavailable]: string };
}

/** Copy dòng "Lấy danh sách model" mà `modelsMessageView` cần. */
export interface ModelsCopy {
  readonly ok: (n: number) => string;
  readonly truncated: string;
  readonly empty: string;
  readonly blocked: { readonly [K in CredentialUnavailable]: string };
  readonly failedPrefix: (title: string) => string;
  readonly appError: string;
  readonly invalidToken: string;
}

/** Copy lỗi lưu/xoá key mà `keyErrorMessage` cần; `extra` cho mã riêng của nơi dùng (vd. `provider_in_use` của key app, 071). */
export interface KeyErrorCopy {
  readonly invalid_token: string;
  readonly invalid_model: string;
  readonly token_required_new: string;
  readonly token_required_reentry: string;
  readonly secret_store_unavailable: string;
  readonly failed: string;
  readonly extra?: Readonly<Record<string, string>>;
}
