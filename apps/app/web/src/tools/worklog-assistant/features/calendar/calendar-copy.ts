/** Copy trang "Lịch worklog" (spec 091, mục UI, nguyên văn). Không câu nào chứa token, định danh Jira hay địa chỉ Jira. */
export const copy = {
  title: "Lịch worklog",
  viewGroup: "Chế độ xem lịch",
  periodGroup: "Chọn kỳ xem lịch",
  viewMonth: "Tháng",
  viewWeek: "Tuần",
  month: { prev: "Tháng trước", next: "Tháng sau", current: "Tháng này" },
  week: { prev: "Tuần trước", next: "Tuần sau", current: "Tuần này" },
  stepAria: (button: string, target: string) => `${button}: ${target}`,
  /** Nhãn kỳ khi chưa biết kỳ (đang tải hoặc lỗi khi URL không có tham số và chưa biết hôm nay). */
  unknownPeriod: "Tháng này",
  monthLabel: (month: number, year: string) => `Tháng ${month}/${year}`,
  tzNote: "Ngày tính theo giờ Việt Nam (UTC+7).",
  total: (duration: string) => `Tổng: ${duration}`,
  shortCount: (n: number) => (n === 0 ? "Không có ngày thiếu" : `${n} ngày thiếu`),
  readAt: (hm: string) => `Cập nhật lúc ${hm}`,
  refresh: "Làm mới",
  refreshing: "Đang làm mới…",
  futureNote: "Kỳ này chưa tới nên app không đọc Jira. Bạn vẫn đánh dấu nghỉ trước được.",
  /** Đầu cột: chữ hiện (ẩn với trình đọc màn hình) và tên đầy đủ (chữ ẩn), Thứ Hai → Chủ Nhật. */
  columnsShort: ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] as readonly string[],
  columnsFull: ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ Nhật"] as readonly string[],
  weekTotal: "Tổng tuần",
  status: { short: "Thiếu", ok: "Đủ", day_off: "Nghỉ", today: "Hôm nay", weekend: "Cuối tuần" },
  dayOff: "Đánh dấu nghỉ",
  undoDayOff: "Bỏ nghỉ",
  saveError: {
    mark: (day: string) => `Không lưu được ngày nghỉ ${day}. Bấm lại; nếu vẫn lỗi, kiểm tra app còn chạy.`,
    unmark: (day: string) => `Không bỏ được ngày nghỉ ${day}. Bấm lại; nếu vẫn lỗi, kiểm tra app còn chạy.`,
  },
  legendRule:
    "Ngày thiếu: ngày làm việc (Thứ Hai đến Thứ Sáu) đã qua có tổng dưới 7 giờ. Không tính thứ Bảy, Chủ Nhật, ngày nghỉ, hôm nay và ngày chưa tới.",
  legendList: "Chú giải trạng thái ngày",
  legend: { short: "dưới 7 giờ", ok: "từ 7 giờ", day_off: "bạn đã đánh dấu", today: "chưa tính thiếu", weekend: "không tính" },
  weekNote: "Tổng tuần chỉ cộng các ngày trong tháng đang xem.",
  loading: "Đang đọc worklog từ Jira… Có thể mất tới 30 giây.",
  connectLink: "Mở trang Kết nối Jira",
  connection: {
    unset: { title: "Chưa đặt địa chỉ Jira", body: "Admin cần đặt địa chỉ Jira của công ty trước khi app đọc được worklog của bạn." },
    not_connected: { title: "Chưa kết nối Jira", body: "Kết nối Jira bằng Personal Access Token của chính bạn để xem lịch worklog." },
    /** 102: thân `not_connected` khi Loại Jira là Cloud. */
    notConnectedCloud: "Kết nối Jira bằng email và API token Atlassian của chính bạn để xem lịch worklog.",
    needs_reentry: {
      title: "Cần nhập lại token Jira",
      body: "Token Jira đã lưu của bạn không dùng được nữa: có thể đã hết hạn, bị thu hồi, hoặc địa chỉ Jira đã đổi. Nhập lại token ở trang Kết nối Jira để xem lịch worklog.",
    },
  },
  invalid: {
    title: "Kỳ không hợp lệ",
    body: (maxDate: string) =>
      `Tháng hoặc tuần trên địa chỉ trang sai dạng, không có thật hoặc nằm ngoài khoảng xem được: từ 01/01/2000 tới ${maxDate}.`,
    backCurrent: "Về tháng này",
  },
  /** Câu `too_many_issues` của lịch; các lỗi khác dùng nguyên bảng câu lỗi của 090. */
  tooManyIssues: {
    title: "Quá nhiều ticket để đọc",
    body: "Bạn có worklog trên hơn 50 ticket trong kỳ này (kể cả một ngày trước và sau), vượt giới hạn app đọc một lần. Báo admin.",
  },
  noCalendar: "Chưa có lịch của kỳ này: app chỉ tính tổng khi đọc đủ worklog từ Jira.",
  retry: "Thử lại",
  weekFallback: "Xem theo tuần",
} as const;
