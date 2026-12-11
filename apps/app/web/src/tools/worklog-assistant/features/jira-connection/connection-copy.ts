/** Copy khối "Kết nối Jira của bạn" (spec 089, mục UI, nguyên văn). Không câu nào chứa token, khoá/username Jira hay địa chỉ Jira. */
export const copy = {
  title: "Kết nối Jira của bạn",
  states: { not_connected: "Chưa kết nối", connected: "Đã kết nối", needs_reentry: "Cần nhập lại" },
  description: "Worklog Assistant gọi Jira bằng Personal Access Token (PAT) của chính bạn, nên chỉ làm được những gì tài khoản Jira của bạn được phép.",
  linkNote: {
    unlinked:
      "Lần lưu đầu tiên gắn tài khoản app của bạn với tài khoản Jira của token. Sau đó app chỉ nhận token của đúng tài khoản Jira đó; muốn đổi sang tài khoản Jira khác, nhờ admin gỡ liên kết.",
    linked:
      "Tài khoản app của bạn đã liên kết với tài khoản Jira trên. App chỉ nhận token của đúng tài khoản Jira đó; muốn đổi sang tài khoản Jira khác, nhờ admin gỡ liên kết.",
  },
  shortTtl: "Nên tạo token riêng cho Worklog Assistant, có hạn ngắn (vd. 90 ngày). Khi token hết hạn, tạo token mới rồi dán lại ở đây.",
  guide: {
    summary: "Cách tạo token trên Jira",
    steps: [
      "Mở Jira trên trình duyệt, bấm ảnh đại diện ở góc trên bên phải, chọn Profile.",
      "Chọn mục Personal Access Tokens, bấm Create token.",
      "Đặt tên (vd. Worklog Assistant), chọn ngày hết hạn, bấm Create.",
      "Chép token ngay và dán vào ô bên dưới.",
    ],
  },
  commitment: "Token được mã hoá khi lưu. Admin server cam kết không truy cập token của bạn.",
  facts: {
    account: "Tài khoản Jira",
    noDisplayName: "Đã liên kết (Jira không trả tên hiển thị)",
    token: "Token",
    tokenUnusable: "· không dùng được nữa",
    updated: "Lưu lúc",
    linkedAt: "Liên kết từ",
  },
  replaceTitle: "Thay token",
  labels: { new: "Personal Access Token", replace: "Token mới", reentry: "Nhập lại Personal Access Token" },
  hints: {
    new: "Khi lưu, app gọi Jira một lần để kiểm token và lấy tên tài khoản Jira của token. Sau khi lưu, ô được xoá trống.",
    replace: "Dán token mới của cùng tài khoản Jira khi token cũ sắp hết hạn. Token đang lưu giữ nguyên nếu token mới không qua kiểm tra.",
    reentry: "Khi lưu, app gọi Jira một lần để kiểm token. Sau khi lưu, ô được xoá trống.",
  },
  save: { new: "Kiểm tra và lưu", replace: "Kiểm tra và thay token", reentry: "Kiểm tra và lưu" },
  saving: "Đang kiểm tra với Jira…",
  maxWait: "Tối đa 10 giây.",
  saved: { first: "Đã kết nối Jira.", replaced: "Đã lưu token mới." },
  check: "Kiểm tra kết nối",
  checking: "Đang kiểm tra…",
  checkDescription:
    "Kiểm tra gọi Jira bằng token đã lưu để xác nhận token còn dùng được và vẫn thuộc tài khoản Jira đã liên kết. Không lưu kết quả.",
  delete: "Xoá token",
  loading: "Đang tải kết nối Jira của bạn…",
  errorTitle: "Không tải được kết nối Jira của bạn",
  errorBody: "Kiểm tra app còn chạy rồi thử lại.",
  retry: "Thử lại",
  reentry: {
    jira_rejected: {
      title: "Jira từ chối token đã lưu",
      body: "Token có thể đã hết hạn hoặc bị thu hồi trên Jira. App ngừng dùng token này cho tới khi bạn lưu token mới: tạo token mới trên Jira rồi dán ở ô bên dưới.",
    },
    secret_unreadable: {
      title: "App không mở được token đã lưu",
      body: "Dữ liệu mã hoá của app trên máy chủ bị mất hoặc không khớp, nên token đã lưu không dùng được nữa. Dán lại token ở ô bên dưới; nếu không còn giữ token cũ, tạo token mới trên Jira.",
    },
    url_changed: {
      title: "Địa chỉ Jira đã đổi",
      body: "Admin đã đổi địa chỉ Jira sau khi bạn lưu token. Để token không bị gửi tới địa chỉ mới, app ngừng dùng token đã lưu. Dán lại token ở ô bên dưới để kết nối với địa chỉ mới.",
    },
    identity_changed: {
      title: "Token đã lưu thuộc tài khoản Jira khác",
      body: "Lần kiểm tra gần nhất, Jira cho biết token đã lưu không thuộc tài khoản Jira đã liên kết. App ngừng dùng token này. Dán token của đúng tài khoản Jira đã liên kết; muốn đổi tài khoản, nhờ admin gỡ liên kết.",
    },
  },
  saveErrors: {
    invalid_token: "Token không hợp lệ: cần 8–512 ký tự ASCII in được, không có khoảng trắng.",
    identity_mismatch:
      "Token này thuộc tài khoản Jira khác với tài khoản đã liên kết. Dán token của đúng tài khoản Jira đã liên kết; muốn đổi tài khoản, nhờ admin gỡ liên kết.",
    identity_linked_elsewhere: "Tài khoản Jira này đã liên kết với một tài khoản app khác. Nhờ admin kiểm tra.",
    jira_url_not_set: "Địa chỉ Jira chưa được đặt. Tải lại trang để xem trạng thái mới.",
    secret_store_unavailable: "App không ghi được token vào kho bí mật trên máy chủ. Thử lại sau; nếu vẫn lỗi, báo admin.",
    app_error: "App không phản hồi. Kiểm tra app còn chạy rồi thử lại.",
  },
  closing: { notSaved: "Chưa lưu token.", kept: "Chưa lưu token mới, token đang lưu vẫn giữ nguyên." },
  /** Bảng kết quả Jira: dùng chung cho lỗi Lưu `jira_check_failed` và kết quả Kiểm tra. */
  jira: {
    unauthorizedTitle: "Jira từ chối token (401)",
    unauthorizedBody: "Token sai, đã hết hạn hoặc đã bị thu hồi. Kiểm tra lại token hoặc tạo token mới trên Jira.",
    forbiddenTitle: "Jira từ chối quyền truy cập (403)",
    forbiddenBody:
      "Token có thể vẫn đúng. Đăng nhập Jira trên trình duyệt để xem tài khoản có bị khoá hoặc đang yêu cầu CAPTCHA không; nếu vẫn lỗi, báo admin.",
    redirectTitle: "Jira chuyển hướng sang trang khác",
    redirectBody: "Địa chỉ Jira của app có thể chưa đúng. Báo admin kiểm tra ở Cài đặt Jira.",
    notFoundTitle: "Không tìm thấy API của Jira (404)",
    notFoundBody: "Địa chỉ Jira của app có thể chưa đúng. Báo admin kiểm tra ở Cài đặt Jira.",
    httpTitle: (status: number) => `Jira trả lỗi (HTTP ${status})`,
    httpBody: "Thử lại sau; nếu vẫn lỗi, báo admin.",
    notJiraTitle: "Phản hồi không phải của Jira",
    notJiraBody: "Có phản hồi nhưng không đúng dạng của Jira, có thể là proxy hoặc một trang khác. Báo admin kiểm tra địa chỉ Jira.",
    unreachableTitle: "Không kết nối được tới Jira",
    unreachable: {
      timeout: "Quá 10 giây không có phản hồi. Thử lại sau; nếu vẫn lỗi, báo admin.",
      dns: "Máy chạy app không tìm thấy tên máy của Jira. Báo admin.",
      refused: "Máy chủ Jira từ chối kết nối. Báo admin.",
      tls: "Chứng chỉ TLS của Jira không được tin cậy hoặc không khớp tên máy. Báo admin.",
      network: "Lỗi mạng không rõ loại. Thử lại sau; nếu vẫn lỗi, báo admin.",
    } as Readonly<Record<string, string>>,
    appErrorTitle: "App không phản hồi",
    appErrorBody: "Kiểm tra app còn chạy rồi thử lại.",
  },
  checkOk: {
    title: "Jira nhận token đã lưu",
    body: (displayName: string | null) =>
      displayName === null
        ? "Token còn dùng được và vẫn thuộc tài khoản Jira đã liên kết."
        : `Token còn dùng được và vẫn thuộc tài khoản ${displayName}.`,
  },
  checkKept: "Token đã lưu vẫn giữ nguyên.",
  checkedAt: (hm: string) => `Kiểm tra lúc ${hm}.`,
  deleteDialog: {
    title: "Xoá token Jira đã lưu?",
    body: "App sẽ không gọi Jira bằng token này nữa cho tới khi bạn lưu token mới. Liên kết với tài khoản Jira vẫn giữ: sau này app chỉ nhận token của đúng tài khoản đó. Token trên Jira không bị thu hồi; muốn thu hồi, vào Personal Access Tokens trên Jira.",
    confirm: "Xoá token",
    cancel: "Huỷ",
    error: "Không xoá được token, hãy thử lại.",
  },
} as const;
