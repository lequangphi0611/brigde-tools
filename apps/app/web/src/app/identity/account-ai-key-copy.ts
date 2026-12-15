import { checkSharedCopy, commonCopy, keyErrorsCopy, keyFieldsCopy, modelsSharedCopy, type CheckCopy, type KeyErrorCopy, type ModelsCopy } from "../ai-connection/ai-connection-copy.ts";

/**
 * Copy của khu Tài khoản và trang "Key AI của bạn" (073, mục UI của spec): nguyên văn, không sửa ở component.
 * Cột "chung 068" đọc từ `ai-connection/ai-connection-copy.ts`; phần "riêng 073" ở đây (người dùng không sửa được cấu hình app: "Báo admin").
 */
export const accountNavCopy = {
  label: "Mục tài khoản",
  info: "Thông tin",
  aiKey: "Key AI",
} as const;

const reportAdmin = "Báo admin.";

const check: CheckCopy & { readonly title: string; readonly description: string; readonly run: string; readonly running: string; readonly runningNote: string } = {
  ...checkSharedCopy,
  title: "Kiểm thử key",
  description: "Gọi danh sách model của LiteLLM (GET /v1/models) bằng key đã lưu của bạn. Không tốn token, không lưu kết quả.",
  notListed: (count: string, model: string) =>
    `LiteLLM trả về ${count} model, không có ${model}. Lần gọi model có thể bị từ chối (403): kiểm tra tên model ở ô Model bên trên.`,
  failures: {
    key_rejected: { title: checkSharedCopy.failureTitles.key_rejected, body: "LiteLLM không nhận key này. Kiểm tra key còn hạn và đúng, rồi dán lại key và lưu." },
    access_denied: { title: checkSharedCopy.failureTitles.access_denied, body: checkSharedCopy.accessDeniedBody },
    not_found: { title: checkSharedCopy.failureTitles.not_found, body: `Địa chỉ LiteLLM của app có thể sai đường dẫn. ${reportAdmin}` },
    rate_limited: { title: checkSharedCopy.failureTitles.rate_limited, body: checkSharedCopy.rateLimitedBody },
    gateway_error: { title: checkSharedCopy.failureTitles.gateway_error, body: checkSharedCopy.gatewayErrorBody },
  },
  badResponseBody: "Có phản hồi nhưng sai dạng, có thể bị chuyển hướng sang trang đăng nhập hoặc proxy. Báo admin kiểm tra địa chỉ LiteLLM của app.",
  unreachable: {
    tls_untrusted: `Máy chạy app không tin chứng chỉ TLS của LiteLLM (thường do CA nội bộ của công ty). ${reportAdmin}`,
    tls_hostname: `Tên máy trong chứng chỉ TLS không khớp với địa chỉ LiteLLM của app. ${reportAdmin}`,
    tls_expired: `Chứng chỉ TLS của LiteLLM đã hết hạn hoặc chưa có hiệu lực. ${reportAdmin}`,
    dns: `Máy chạy app không tìm thấy tên máy của LiteLLM. ${reportAdmin}`,
    refused: `LiteLLM từ chối kết nối từ máy chạy app. ${reportAdmin}`,
    reset: `Kết nối từ máy chạy app bị ngắt giữa chừng, thường do proxy hoặc tường lửa. ${reportAdmin}`,
    timeout: "Quá 15 giây không có phản hồi từ LiteLLM. Thử lại; nếu vẫn lỗi, báo admin.",
    network: `Lỗi mạng không rõ loại giữa máy chạy app và LiteLLM. ${reportAdmin}`,
  },
  blocked: {
    base_url_not_set: "Admin chưa đặt địa chỉ LiteLLM của app; liên hệ admin.",
    base_url_needs_reentry: "Admin cần nhập lại địa chỉ LiteLLM của app; liên hệ admin.",
    key_not_set: "Lưu key của bạn trước khi kiểm thử.",
    key_needs_reentry: "Key cần nhập lại trước khi kiểm thử.",
  },
};

const models: ModelsCopy = {
  ok: modelsSharedCopy.ok,
  truncated: modelsSharedCopy.truncated,
  empty: modelsSharedCopy.empty,
  blocked: {
    base_url_not_set: "Admin chưa đặt địa chỉ LiteLLM của app; chưa lấy được danh sách model.",
    base_url_needs_reentry: "Admin cần nhập lại địa chỉ LiteLLM của app; chưa lấy được danh sách model.",
    key_not_set: modelsSharedCopy.key_not_set,
    key_needs_reentry: modelsSharedCopy.key_needs_reentry,
  },
  failedPrefix: modelsSharedCopy.failedPrefix,
  appError: modelsSharedCopy.appError,
  invalidToken: keyErrorsCopy.invalid_token,
};

const errors: KeyErrorCopy = {
  ...keyErrorsCopy,
  secret_store_unavailable: "Không ghi được kho bí mật của app (đĩa hoặc quyền thư mục). Thử lại; nếu vẫn lỗi, báo admin.",
};

export const aiKeyCopy = {
  title: "Key AI của bạn",
  key: keyFieldsCopy,
  introOwn: "Đây là key của riêng bạn; LiteLLM tính chi tiêu vào key này. Không phải key của app.",
  introUse: "Các tool AI của app dùng key này khi bạn gọi AI. Bản dịch của Issue Translator vẫn dùng key của app.",
  reentryTitle: commonCopy.reentryTitleKey,
  reentryBody:
    "App không giải mã được key đã lưu vì khoá chủ đã mất hoặc không khớp. Dán lại key ở ô bên dưới rồi lưu; model và kiểu header giữ nguyên. Kiểm thử chỉ chạy lại sau khi nhập lại.",
  baseUrlNote: {
    not_set: "Admin chưa đặt địa chỉ LiteLLM của app; liên hệ admin. Bạn vẫn lưu được key, nhưng chưa kiểm thử hay lấy danh sách model được.",
    needs_reentry: "Admin cần nhập lại địa chỉ LiteLLM của app; liên hệ admin. Bạn vẫn lưu được key, nhưng chưa kiểm thử hay lấy danh sách model được.",
  },
  limitationTitle: commonCopy.limitationTitle,
  limitationBody:
    "Key được mã hoá khi lưu và chỉ hiện lại ở dạng che. Nhưng server phải giải mã được key để gọi LiteLLM, nên người kiểm soát máy chủ của app vẫn lấy được key. Mã hoá khi lưu cũng không bảo vệ key lúc gửi qua HTTP trong mạng LAN.",
  loading: "Đang tải key AI…",
  loadErrorTitle: "Không tải được key AI",
  loadErrorBody: commonCopy.loadErrorBody,
  retry: commonCopy.retry,
  errors,
  deleteDialog: {
    title: "Xoá key của bạn?",
    body: "Sau khi xoá, các tool AI của app không gọi được LiteLLM bằng key của bạn nữa cho tới khi bạn lưu key mới. Key của app không bị ảnh hưởng. Không hoàn tác được: muốn dùng lại phải dán lại key.",
    confirm: commonCopy.deleteConfirm,
    cancel: commonCopy.deleteCancel,
    failed: "Không xoá được key, hãy thử lại.",
  },
  models,
  check,
} as const;
