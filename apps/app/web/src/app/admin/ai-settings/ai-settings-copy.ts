import { checkSharedCopy, commonCopy, keyErrorsCopy, keyFieldsCopy, modelsSharedCopy } from "../../ai-connection/ai-connection-copy.ts";

/**
 * Copy của trang Cài đặt AI (068, mục UI của spec): nguyên văn, không sửa ở component. Chuỗi dùng chung với Key AI của bạn (073)
 * đọc từ `ai-connection/ai-connection-copy.ts` (một hằng cho cả hai nơi).
 */
export const copy = {
  title: "Cài đặt AI",
  intro: "Cách app gọi AI. Dịch issue chạy bằng Claude CLI hoặc qua LiteLLM, chọn ở khối “Cách gọi model khi dịch”. Địa chỉ và key LiteLLM còn dùng cho các tool AI khác.",
  advanced: "Bảo mật và kiểm tra nâng cao",
  limitationTitle: commonCopy.limitationTitle,
  limitationBody:
    "Key và base URL được mã hoá khi lưu và chỉ hiện lại ở dạng che. Nhưng server phải giải mã được key để gọi LiteLLM, nên người kiểm soát máy chủ (admin máy chủ, tiến trình chạy cùng user Windows) vẫn lấy được key. Mã hoá khi lưu cũng không bảo vệ key lúc gửi qua HTTP trong mạng LAN.",
  reentryTitleBoth: "Cần nhập lại base URL và key",
  reentryTitleBaseUrl: "Cần nhập lại base URL",
  reentryTitleKey: commonCopy.reentryTitleKey,
  reentryBody: "App không giải mã được giá trị đã lưu vì khoá chủ đã mất hoặc không khớp. Nhập lại ở các khối bên dưới; kiểm thử và gọi model chỉ chạy lại sau khi nhập lại.",
  loading: "Đang tải cài đặt AI…",
  errorTitle: "Không tải được cài đặt AI",
  errorBody: commonCopy.loadErrorBody,
  retry: commonCopy.retry,

  baseUrl: {
    change: "Đổi base URL",
    title: "Base URL của LiteLLM",
    states: { not_set: "Chưa đặt", set: "Đã đặt", needs_reentry: "Cần nhập lại" },
    address: "Địa chỉ",
    fingerprint: "Dấu vân",
    fingerprintNote: " · so với dòng env hash= của litellm-check",
    updated: "Cập nhật",
    unreadable: "Không đọc được, cần nhập lại",
    inputLabels: { not_set: "Base URL", set: "Base URL mới", needs_reentry: "Nhập lại base URL" },
    placeholder: "https://litellm.example",
    hint: "Địa chỉ gốc https của LiteLLM, không có /v1 ở cuối (app tự thêm). Vì bảo mật, ô không điền sẵn địa chỉ đã lưu.",
    save: "Lưu base URL",
    saving: "Đang lưu…",
    errors: {
      empty: "Nhập base URL.",
      too_long: "Base URL dài quá 2048 ký tự.",
      has_query: "Base URL không được có phần ?… (query).",
      has_fragment: "Base URL không được có phần #…",
      not_absolute: "Base URL phải là địa chỉ đầy đủ, vd. https://litellm.example.",
      not_https: "Base URL phải dùng https://.",
      has_credentials: "Base URL không được chứa tên đăng nhập hay mật khẩu (dạng https://user:pass@…).",
      v1_suffix: "Bỏ /v1 ở cuối: app tự thêm /v1/… khi gọi LiteLLM.",
    } as Readonly<Record<string, string>>,
    failed: "Không lưu được base URL, hãy thử lại.",
  },

  secretStoreUnavailable: "Không ghi được kho bí mật (đĩa hoặc quyền thư mục). Xem log [ai-secrets] rồi thử lại.",

  key: {
    ...keyFieldsCopy,
    title: "Key của app",
    /** 192: lưu không kiểm key với gateway. */
    saved: "Đã lưu key. Bấm Kiểm thử để chắc key dùng được.",
    description: "Virtual key LiteLLM mà app dùng khi gọi model, kèm model của key.",
    /** 114: luôn hiện, sau câu mô tả, trước câu chặn xoá (`ai-key-shared-note`). */
    sharedNote: "Key này cũng là key chung: người dùng chưa lưu key AI riêng dùng nó cho các tool AI của app, và LiteLLM tính chi tiêu của họ vào key này.",
    errors: {
      invalid_token: keyErrorsCopy.invalid_token,
      invalid_model: "Chọn hoặc gõ tên model (1–200 ký tự).",
      token_required_new: keyErrorsCopy.token_required_new,
      token_required_reentry: keyErrorsCopy.token_required_reentry,
      provider_in_use: "Không xoá được: app đang dùng API (LiteLLM) để dịch. Chọn Claude CLI ở khối “Cách gọi model khi dịch” trước, rồi xoá.",
    },
    deleteBlocked: "Không xoá được key khi đang dùng API (LiteLLM) để dịch. Chọn Claude CLI ở khối “Cách gọi model khi dịch” trước, rồi xoá.",
    failed: keyErrorsCopy.failed,
  },

  models: {
    ok: modelsSharedCopy.ok,
    truncated: modelsSharedCopy.truncated,
    empty: modelsSharedCopy.empty,
    blocked: {
      base_url_not_set: "Cần đặt base URL trước khi lấy danh sách model.",
      base_url_needs_reentry: "Base URL cần nhập lại trước khi lấy danh sách model.",
      key_not_set: modelsSharedCopy.key_not_set,
      key_needs_reentry: modelsSharedCopy.key_needs_reentry,
    },
    failedPrefix: modelsSharedCopy.failedPrefix,
    appError: modelsSharedCopy.appError,
    invalidToken: keyErrorsCopy.invalid_token,
  },

  provider: {
    title: "Cách gọi model khi dịch",
    badges: { "claude-cli": "Đang dùng Claude CLI", "anthropic-api": "Đang dùng API (LiteLLM)" },
    /** 191 A7: dưới thẻ Claude CLI (`ai-provider-cli-note`). */
    cliNote: "Dùng đăng nhập hoặc key đã cấu hình cho Claude CLI trên máy cài app. Không dùng key của app.",
    lead: "Áp cho job bắt đầu chạy sau khi đổi, kể cả lần thử lại; job đang chạy chạy nốt bằng cách cũ. Không cần khởi động lại app, bản dịch đã có giữ nguyên.",
    names: { "claude-cli": "Claude CLI", "anthropic-api": "API (LiteLLM)" },
    /** Mô tả: phần trước, phần chữ đơn cách (lệnh), phần sau; nối lại đúng nguyên văn mục UI. */
    descriptions: {
      "claude-cli": { before: "Dịch bằng ", code: "claude -p", after: " trên máy chạy app. Mặc định." },
      "anthropic-api": { before: "Dịch qua LiteLLM bằng base URL và key của app ở các khối bên dưới. Tính tiền theo token vào key đó.", code: "", after: "" },
    },
    parityHint: { before: "Trước khi chọn API: bấm Kiểm thử ở cuối trang và chạy ", code: "pnpm -s translate-parity", after: " trên máy chạy app để so bản dịch của hai cách." },
    unavailable: {
      base_url_not_set: "Chưa chọn được: cần đặt base URL ở khối “Base URL của LiteLLM” bên dưới.",
      base_url_needs_reentry: "Chưa chọn được: base URL cần nhập lại ở khối “Base URL của LiteLLM” bên dưới.",
      key_not_set: "Chưa chọn được: cần lưu key ở khối “Key của app” bên dưới.",
      key_needs_reentry: "Chưa chọn được: key cần nhập lại ở khối “Key của app” bên dưới.",
    },
    warningTitle: "Job dịch đang chờ: API (LiteLLM) chưa dùng được",
    warningFirst: {
      base_url_not_set: "Base URL của LiteLLM chưa được đặt.",
      base_url_needs_reentry: "Base URL đã lưu không giải mã được, cần nhập lại.",
      key_not_set: "Key của app chưa được lưu.",
      key_needs_reentry: "Key đã lưu không giải mã được, cần nhập lại.",
    },
    warningCommon:
      "App không tự chuyển sang Claude CLI: job dịch chờ rồi tự thử lại sau, không tính vào số lần thử. Sửa ở khối bên dưới, hoặc chọn Claude CLI để lần chạy kế tiếp của job dùng Claude CLI.",
    pending: "Đang đổi cách gọi model…",
    errorUnavailablePrefix: "Không chọn được API (LiteLLM): ",
    errorUnavailable: {
      base_url_not_set: "base URL chưa được đặt.",
      base_url_needs_reentry: "base URL cần nhập lại.",
      key_not_set: "key của app chưa được lưu.",
      key_needs_reentry: "key cần nhập lại.",
    },
    errorGeneric: "Không đổi được cách gọi model, hãy thử lại.",
  },

  deleteDialog: {
    title: "Xoá key của app?",
    body: "Sau khi xoá, app không gọi được LiteLLM bằng key này nữa cho tới khi lưu key mới. Base URL vẫn giữ. Không hoàn tác được: muốn dùng lại phải dán lại key.",
    /** 114: câu thêm về người dùng dựa vào key chung (`ai-key-delete-shared`). */
    shared: "Người dùng chưa lưu key AI riêng sẽ không dùng được các tool AI của app cho tới khi app có key mới hoặc họ lưu key riêng.",
    confirm: commonCopy.deleteConfirm,
    cancel: commonCopy.deleteCancel,
  },

  check: {
    ...checkSharedCopy,
    title: "Kiểm thử kết nối",
    description: "Gọi danh sách model của LiteLLM (GET /v1/models) bằng base URL và key đã lưu. Không tốn token, không lưu kết quả.",
    notListed: (count: string, model: string) =>
      `LiteLLM trả về ${count} model, không có ${model}. Lần gọi model có thể bị từ chối (403): kiểm tra tên model ở khối Key của app.`,
    failures: {
      key_rejected: { title: checkSharedCopy.failureTitles.key_rejected, body: "LiteLLM không nhận key này. Kiểm tra key còn hạn và đúng, rồi lưu lại ở khối Key của app." },
      access_denied: { title: checkSharedCopy.failureTitles.access_denied, body: checkSharedCopy.accessDeniedBody },
      not_found: { title: checkSharedCopy.failureTitles.not_found, body: "Base URL có thể sai đường dẫn hoặc không phải LiteLLM. Kiểm tra lại địa chỉ gốc." },
      rate_limited: { title: checkSharedCopy.failureTitles.rate_limited, body: checkSharedCopy.rateLimitedBody },
      gateway_error: { title: checkSharedCopy.failureTitles.gateway_error, body: checkSharedCopy.gatewayErrorBody },
    },
    badResponseBody: "Có phản hồi nhưng sai dạng, có thể bị chuyển hướng sang trang đăng nhập hoặc proxy. Kiểm tra lại base URL.",
    unreachable: {
      tls_untrusted:
        "Chứng chỉ TLS không được tin cậy (thường do CA nội bộ của công ty). Cấu hình CA cho app bằng NODE_EXTRA_CA_CERTS hoặc kho chứng chỉ hệ thống, khởi động lại app rồi thử lại.",
      tls_hostname: "Tên máy trong chứng chỉ TLS không khớp với base URL. Kiểm tra lại base URL.",
      tls_expired: "Chứng chỉ TLS của LiteLLM đã hết hạn hoặc chưa có hiệu lực. Báo người quản lý LiteLLM.",
      dns: "Không tìm thấy tên máy trong base URL. Kiểm tra VPN và base URL.",
      refused: "Máy chủ từ chối kết nối. Kiểm tra cổng trong base URL và LiteLLM còn chạy.",
      reset: "Kết nối bị ngắt giữa chừng, thường do proxy hoặc tường lửa. Kiểm tra cấu hình proxy (HTTPS_PROXY) rồi thử lại.",
      timeout: "Quá 15 giây không có phản hồi. Kiểm tra VPN và proxy (HTTPS_PROXY, NO_PROXY) rồi thử lại.",
      network: "Lỗi mạng không rõ loại. Kiểm tra VPN và proxy rồi thử lại.",
    },
    unreachableDetail: "Chi tiết: chạy pnpm -s litellm-check trên máy chạy app.",
    blocked: {
      base_url_not_set: "Cần đặt base URL trước khi kiểm thử.",
      base_url_needs_reentry: "Base URL cần nhập lại trước khi kiểm thử.",
      key_not_set: "Cần lưu key của app trước khi kiểm thử.",
      key_needs_reentry: "Key cần nhập lại trước khi kiểm thử.",
    },
  },
  /** 115 UI-1: khối "Phạm vi key chung" (sau khối Key của app, trước Kiểm thử kết nối). Nhãn tính năng theo mã ở `ai-connection/shared-key-features.ts`. */
  sharedScope: {
    title: "Phạm vi key chung",
    /** 191 A7: đầu khối khi đang dịch bằng Claude CLI (`ai-shared-scope-cli-note`). */
    cliNote: "Đang dịch bằng Claude CLI: job tự dịch và Dịch ngay của mọi người không dùng key của app.",
    lead1: "Chọn tính năng AI nào được dùng key chung của app cho người dùng chưa lưu key AI riêng. Đổi là lưu ngay, áp cho lần gọi AI kế tiếp.",
    lead2:
      "Tắt một tính năng thì người dùng chưa có key riêng (kể cả admin) không dùng được tính năng đó bằng key chung và được hướng dẫn tới trang Key AI. Người đã có key riêng không bị ảnh hưởng. Job dịch issue của app không thuộc phạm vi này.",
    /** Mô tả theo mã; mã không có ở đây thì không mô tả. */
    descriptions: {
      worklog: "Soạn log bằng chat, câu hỏi của AI, học từ lần sửa, Cải thiện instruction.",
      // 116 UI-3
      "member-translate": "Dịch ngay của thành viên trên board được xem, cả dịch lại nội dung dịch lỗi. Dịch ngay của admin và job tự dịch vẫn dùng key của app.",
    } as Readonly<Record<string, string>>,
    on: "Dùng key chung",
    off: "Không dùng key chung",
    saving: "Đang lưu phạm vi key chung…",
    saveFailed: (label: string) => `Không lưu được thay đổi cho ${label}, hãy thử lại.`,
    unknownFeature: (label: string) => `App không còn tính năng ${label} trong danh mục. Tải lại trang.`,
    loading: "Đang tải phạm vi key chung…",
    loadErrorTitle: "Không tải được phạm vi key chung",
    loadErrorBody: "Các khối khác của trang vẫn dùng được. Kiểm tra app còn chạy rồi thử lại.",
    retry: commonCopy.retry,
    noAppKey: "Key của app chưa dùng được (chưa lưu hoặc cần nhập lại) nên hiện chưa ai dùng key chung. Phạm vi đã chọn vẫn được giữ.",
  },
} as const;
