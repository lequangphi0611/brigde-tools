/** Copy trang "Worklog theo ngày" (spec 090, mục UI, nguyên văn). Không câu nào chứa token, định danh Jira hay địa chỉ Jira. */
export const copy = {
  title: "Worklog của tôi",
  emptyHint: "Bấm Soạn log để kể việc cho AI hoặc tự nhập từng dòng.",
  listRegion: "Worklog trong ngày",
  draftsRegion: "Bảng nháp",
  today: "Hôm nay",
  weekdays: ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"] as readonly string[],
  prev: "Ngày trước",
  next: "Ngày sau",
  prevAria: (label: string) => `Ngày trước: ${label}`,
  nextAria: (label: string) => `Ngày sau: ${label}`,
  picker: "Chọn ngày",
  barGroup: "Chọn ngày xem worklog",
  tzNote: "Ngày tính theo giờ Việt Nam (UTC+7).",
  /** Link tới trang Lịch worklog (091 UI-2). */
  calendarLink: "Xem lịch",
  /** Link tới trang Soạn log bằng chat (095 UI-3). */
  chatLink: "Soạn log",
  total: (duration: string) => `${duration} đã log`,
  readAt: (hm: string) => `Cập nhật lúc ${hm}`,
  refresh: "Làm mới",
  refreshing: "Đang làm mới…",
  columns: { start: "Bắt đầu", ticket: "Ticket", duration: "Thời lượng" },
  newTab: "Mở Jira trong tab mới",
  empty: "Chưa có worklog nào trong ngày này trên Jira.",
  loading: "Đang đọc worklog từ Jira… Có thể mất tới 30 giây.",
  connectLink: "Mở trang Kết nối Jira",
  connection: {
    unset: { title: "Chưa đặt địa chỉ Jira", body: "Admin cần đặt địa chỉ Jira của công ty trước khi app đọc được worklog của bạn." },
    not_connected: { title: "Chưa kết nối Jira", body: "Kết nối Jira bằng Personal Access Token của chính bạn để xem worklog theo ngày." },
    /** 102: thân `not_connected` khi Loại Jira là Cloud. */
    notConnectedCloud: "Kết nối Jira bằng email và API token Atlassian của chính bạn để xem worklog theo ngày.",
    needs_reentry: {
      title: "Cần nhập lại token Jira",
      body: "Token Jira đã lưu của bạn không dùng được nữa: có thể đã hết hạn, bị thu hồi, hoặc địa chỉ Jira đã đổi. Nhập lại token ở trang Kết nối Jira để xem worklog.",
    },
  },
  invalid: {
    title: "Ngày không hợp lệ",
    body: "Ngày trên địa chỉ trang sai dạng, không có thật hoặc ở sau hôm nay. Chỉ xem được từ 01/01/2000 tới hôm nay.",
    backToday: "Về hôm nay",
  },
  /** Chọn dòng để chuyển ngày (204, mục UI). */
  move: {
    selectAll: "Chọn tất cả worklog",
    selected: (count: number, duration: string) => `Đã chọn ${count} worklog, ${duration}`,
    open: "Chuyển ngày…",
    moved: (count: number, duration: string) => `Đã chuyển ${count} worklog, ${duration}, sang `,
  },
  /** Khối "Nháp chưa log" (130, mục UI). */
  drafts: {
    title: "Nháp chưa log",
    openLink: "Sửa nháp",
    /** Mở hộp kiểm và xác nhận ngay ở trang ngày (192 AC-25). */
    log: "Log lên Jira",
    note: "chưa lên Jira.",
    missing: (n: number) => `${n} dòng thiếu giờ.`,
    columns: { ticket: "Ticket", description: "Mô tả", duration: "Giờ" },
    none: "—",
    missingDuration: "Thiếu giờ",
    error: "Không đọc được nháp của ngày này.",
  },
  /** 192 AC-32: còn nháp ở nhiều ngày (trang ngày và trang soạn). */
  pending: {
    region: "Nháp chưa log ở nhiều ngày",
    text: (days: number, duration: string) => `Còn nháp chưa log ở ${days} ngày, tổng ${duration}`,
    more: (n: number) => `và ${n} ngày khác`,
    log: (days: number) => `Log cả ${days} ngày…`,
  },
  noTotal: "Chưa có tổng giờ của ngày này: app chỉ tính tổng khi đọc đủ worklog từ Jira.",
  retry: "Thử lại",
  errors: {
    forbidden: {
      title: "Jira từ chối quyền truy cập (403)",
      body: "Token có thể vẫn đúng. Đăng nhập Jira trên trình duyệt để xem tài khoản có bị khoá hoặc đang yêu cầu CAPTCHA không; nếu vẫn lỗi, báo admin.",
    },
    redirect: { title: "Jira chuyển hướng sang trang khác", body: "Địa chỉ Jira của app có thể chưa đúng. Báo admin kiểm tra ở Cài đặt Jira." },
    http404: { title: "Không tìm thấy API của Jira (404)", body: "Địa chỉ Jira của app có thể chưa đúng. Báo admin kiểm tra ở Cài đặt Jira." },
    http400: { title: "Jira không chạy được truy vấn worklog (400)", body: "Jira này có thể không nhận cách app tìm worklog. Báo admin." },
    http429: { title: "Jira đang giới hạn số yêu cầu (429)", body: "Đợi ít phút rồi thử lại." },
    httpTitle: (status: number) => `Jira trả lỗi (HTTP ${status})`,
    httpBody: "Thử lại sau; nếu vẫn lỗi, báo admin.",
    not_jira: {
      title: "Phản hồi không phải của Jira",
      body: "Có phản hồi nhưng không đúng dạng của Jira, có thể là proxy hoặc một trang khác. Báo admin kiểm tra địa chỉ Jira.",
    },
    too_large: {
      title: "Dữ liệu worklog quá lớn để đọc",
      body: "Một ticket có quá nhiều worklog (thường là ticket log work chung của cả team), vượt giới hạn app đọc một lần. Báo admin.",
    },
    too_many_worklogs: { title: "Một ticket có quá nhiều worklog", body: "Một ticket có hơn 5000 worklog, vượt giới hạn app đọc một lần. Báo admin." },
    too_many_issues: {
      title: "Quá nhiều ticket để đọc",
      body: "Bạn có worklog trên hơn 50 ticket trong 3 ngày quanh ngày này, vượt giới hạn app đọc một lần. Báo admin.",
    },
    incomplete: { title: "Jira trả thiếu dữ liệu", body: "Jira không trả đủ worklog theo từng trang như app cần. Thử lại; nếu vẫn lỗi, báo admin." },
    unreachableTitle: "Không kết nối được tới Jira",
    unreachable: {
      timeout: "Jira phản hồi quá chậm, chưa đọc xong worklog trong 30 giây. Thử lại sau; nếu vẫn lỗi, báo admin.",
      dns: "Máy chạy app không tìm thấy tên máy của Jira. Báo admin.",
      refused: "Máy chủ Jira từ chối kết nối. Báo admin.",
      tls: "Chứng chỉ TLS của Jira không được tin cậy hoặc không khớp tên máy. Báo admin.",
      network: "Lỗi mạng không rõ loại. Thử lại sau; nếu vẫn lỗi, báo admin.",
    },
    app_error: { title: "App không phản hồi", body: "Kiểm tra app còn chạy rồi thử lại." },
  },
} as const;
