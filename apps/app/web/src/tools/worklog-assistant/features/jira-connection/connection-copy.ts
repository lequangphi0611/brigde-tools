/**
 * Copy khối "Kết nối Jira của bạn" (spec 089, mục UI, nguyên văn). Biến thể Jira Cloud ở mục `cloud` (spec 102, mục UI; chỗ không nêu
 * = dùng chung câu 089); câu dùng chung cho cả hai loại do 102 thêm: `reentry.flavor_changed`, `linkNote.relink`, `saveErrors.invalid_email`,
 * `saveErrors.flavor_mismatch`. Không câu nào chứa token, email, khoá/username/accountId Jira hay địa chỉ Jira.
 */
export const copy = {
  title: "Kết nối Jira của bạn",
  states: { not_connected: "Chưa kết nối", connected: "Đã kết nối", needs_reentry: "Cần nhập lại" },
  description: "Worklog Assistant gọi Jira bằng Personal Access Token (PAT) của chính bạn, nên chỉ làm được những gì tài khoản Jira của bạn được phép.",
  linkNote: {
    unlinked:
      "Lần lưu đầu tiên gắn tài khoản app của bạn với tài khoản Jira của token. Sau đó app chỉ nhận token của đúng tài khoản Jira đó; muốn đổi sang tài khoản Jira khác, nhờ admin gỡ liên kết.",
    linked:
      "Tài khoản app của bạn đã liên kết với tài khoản Jira trên. App chỉ nhận token của đúng tài khoản Jira đó; muốn đổi sang tài khoản Jira khác, nhờ admin gỡ liên kết.",
    /** 102: cả hai loại, khi `flavor_changed` (liên kết sắp được thay ở lần lưu tới). */
    relink:
      "Liên kết hiện có thuộc loại Jira trước. Lần lưu tới gắn tài khoản app của bạn với tài khoản Jira của thông tin mới (giữ ngày liên kết); sau đó app chỉ nhận thông tin đăng nhập của đúng tài khoản đó.",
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
  /** 205 AC-13. */
  autoLogNote: "Bật tự log thì app cũng dùng token này để ghi lên Jira khi bạn không ngồi máy.",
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
  nextLink: "Mở Worklog theo ngày",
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
    /** 102: cả hai loại. */
    flavor_changed: {
      title: "Loại Jira đã đổi",
      body: "Admin đã đổi loại Jira sau khi bạn lưu thông tin đăng nhập. App ngừng dùng thông tin cũ và không gửi nó tới loại Jira mới. Nhập thông tin đăng nhập cho loại mới ở ô bên dưới.",
    },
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
    /** 102: cả hai loại (chỉ form Cloud gặp). */
    invalid_email: "Email không hợp lệ: cần dạng ten@congty.vn, đúng một @, không có khoảng trắng hay dấu “:”.",
    /** 102: không có câu đóng. */
    flavor_mismatch: "Admin vừa đổi loại Jira. Form đã tải lại theo loại mới, hãy nhập lại.",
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
  /** Biến thể Jira Cloud (102 mục UI): email tài khoản Atlassian + API token. */
  cloud: {
    description:
      "Worklog Assistant gọi Jira Cloud bằng email tài khoản Atlassian và API token của chính bạn, nên chỉ làm được những gì tài khoản Jira của bạn được phép.",
    shortTtl:
      "Nên tạo API token riêng cho Worklog Assistant, có hạn ngắn (vd. 90 ngày). API token mang toàn quyền tài khoản Atlassian của bạn, đừng gửi cho ai. Khi token hết hạn, tạo token mới rồi nhập lại ở đây.",
    guide: {
      summary: "Cách tạo API token trên Atlassian",
      /** Bước 1: cụm `linkText` là link ra ngoài tới `linkHref`. */
      linkText: "id.atlassian.com/manage-profile/security/api-tokens",
      linkHref: "https://id.atlassian.com/manage-profile/security/api-tokens",
      steps: [
        "Mở trang API tokens của tài khoản Atlassian: id.atlassian.com/manage-profile/security/api-tokens (đăng nhập bằng tài khoản bạn dùng cho Jira).",
        "Bấm Create API token (loại không có scope).",
        "Đặt tên (vd. Worklog Assistant), chọn ngày hết hạn, bấm Create.",
        "Bấm Copy, dán token vào ô API token bên dưới. Ô Email là email của chính tài khoản Atlassian đó.",
      ],
    },
    linkNote: {
      unlinked:
        "Lần lưu đầu tiên gắn tài khoản app của bạn với tài khoản Jira của API token. Sau đó app chỉ nhận API token của đúng tài khoản Jira đó; muốn đổi sang tài khoản Jira khác, nhờ admin gỡ liên kết.",
      linked:
        "Tài khoản app của bạn đã liên kết với tài khoản Jira trên. App chỉ nhận API token của đúng tài khoản Jira đó; muốn đổi sang tài khoản Jira khác, nhờ admin gỡ liên kết.",
    },
    emailLabel: "Email tài khoản Atlassian",
    emailHint: "Email bạn dùng để đăng nhập Jira Cloud. Sau khi lưu, app không hiện lại email này.",
    labels: { new: "API token", replace: "API token mới", reentry: "Nhập lại API token" },
    hints: {
      new: "Khi lưu, app gọi Jira một lần để kiểm email và API token, rồi lấy tên tài khoản Jira. Sau khi lưu, hai ô được xoá trống.",
      replace: "Nhập email và API token mới của cùng tài khoản Jira khi token cũ sắp hết hạn. Thông tin đang lưu giữ nguyên nếu thông tin mới không qua kiểm tra.",
      reentry: "Khi lưu, app gọi Jira một lần để kiểm email và API token. Sau khi lưu, hai ô được xoá trống.",
    },
    commitment: "Email và API token được mã hoá khi lưu. Admin server cam kết không truy cập thông tin đăng nhập của bạn.",
    replaceTitle: "Thay API token",
    save: { new: "Kiểm tra và lưu", replace: "Kiểm tra và thay API token", reentry: "Kiểm tra và lưu" },
    saved: { first: "Đã kết nối Jira.", replaced: "Đã lưu thông tin đăng nhập mới." },
    checkDescription:
      "Kiểm tra gọi Jira bằng email và API token đã lưu để xác nhận chúng còn dùng được và vẫn thuộc tài khoản Jira đã liên kết. Không lưu kết quả.",
    checkOk: {
      title: "Jira nhận thông tin đã lưu",
      body: (displayName: string | null) =>
        displayName === null
          ? "API token còn dùng được và vẫn thuộc tài khoản Jira đã liên kết."
          : `API token còn dùng được và vẫn thuộc tài khoản ${displayName}.`,
    },
    checkKept: "Thông tin đăng nhập đã lưu vẫn giữ nguyên.",
    delete: "Xoá thông tin đăng nhập",
    deleteDialog: {
      title: "Xoá email và API token đã lưu?",
      body: "App sẽ không gọi Jira bằng thông tin này nữa cho tới khi bạn lưu lại. Liên kết với tài khoản Jira vẫn giữ: sau này app chỉ nhận API token của đúng tài khoản đó. API token trên Atlassian không bị thu hồi; muốn thu hồi, vào trang API tokens của tài khoản Atlassian.",
      confirm: "Xoá thông tin đăng nhập",
      cancel: "Huỷ",
      error: "Không xoá được thông tin đăng nhập, hãy thử lại.",
    },
    reentry: {
      jira_rejected: {
        title: "Jira từ chối API token đã lưu",
        body: "API token có thể đã hết hạn hoặc bị thu hồi, hoặc email không còn khớp. App ngừng dùng thông tin này cho tới khi bạn lưu lại: tạo API token mới trên Atlassian rồi nhập ở ô bên dưới.",
      },
      secret_unreadable: {
        title: "App không mở được thông tin đăng nhập đã lưu",
        body: "Dữ liệu mã hoá của app trên máy chủ bị mất hoặc không khớp, nên email và API token đã lưu không dùng được nữa. Nhập lại ở ô bên dưới; nếu không còn giữ API token cũ, tạo token mới trên Atlassian.",
      },
      url_changed: {
        title: "Địa chỉ Jira đã đổi",
        body: "Admin đã đổi địa chỉ Jira sau khi bạn lưu thông tin đăng nhập. Để API token không bị gửi tới địa chỉ mới, app ngừng dùng thông tin đã lưu. Nhập lại email và API token ở ô bên dưới để kết nối với địa chỉ mới.",
      },
      identity_changed: {
        title: "API token đã lưu thuộc tài khoản Jira khác",
        body: "Lần kiểm tra gần nhất, Jira cho biết thông tin đã lưu không thuộc tài khoản Jira đã liên kết. App ngừng dùng nó. Nhập email và API token của đúng tài khoản Jira đã liên kết; muốn đổi tài khoản, nhờ admin gỡ liên kết.",
      },
    },
    saveErrors: {
      invalid_token: "API token không hợp lệ: cần 8–512 ký tự ASCII in được, không có khoảng trắng.",
      identity_mismatch:
        "API token này thuộc tài khoản Jira khác với tài khoản đã liên kết. Dùng email và API token của đúng tài khoản Jira đã liên kết; muốn đổi tài khoản, nhờ admin gỡ liên kết.",
      secret_store_unavailable: "App không ghi được thông tin đăng nhập vào kho bí mật trên máy chủ. Thử lại sau; nếu vẫn lỗi, báo admin.",
    },
    closing: { notSaved: "Chưa lưu thông tin đăng nhập.", kept: "Chưa lưu thông tin mới, thông tin đang lưu vẫn giữ nguyên." },
    jira: {
      unauthorizedTitle: "Jira từ chối email hoặc API token (401)",
      unauthorizedBody:
        "Email không khớp với API token, hoặc token sai, đã hết hạn hay bị thu hồi. Kiểm tra email tài khoản Atlassian và API token, hoặc tạo token mới.",
      forbiddenTitle: "Jira từ chối quyền truy cập (403)",
      forbiddenBody:
        "Email và API token có thể vẫn đúng. Đăng nhập Jira Cloud trên trình duyệt để xem tài khoản có bị khoá hoặc chưa được cấp quyền dùng Jira không; nếu vẫn lỗi, báo admin.",
    },
  },
} as const;
