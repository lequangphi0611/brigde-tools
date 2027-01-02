/** Chữ của trang Dữ liệu (228, mục UI "Copy"), nguyên văn spec. */
export const dataCopy = {
  title: "Dữ liệu",
  loading: "Đang đo dữ liệu…",
  errorTitle: "Không tải được số liệu",
  errorBody: "Kiểm tra app còn chạy trên máy admin rồi thử lại.",
  retry: "Thử lại",
  refreshError: "Không tải lại được, đang hiện số cũ",

  summary: {
    plain: (total: string) => `App đang lưu ${total}`,
    calm: (total: string) => `App đang lưu ${total}, chưa cần lo về dung lượng`,
    months: (total: string, months: number) => `App đang lưu ${total}, ổ đĩa chỉ còn đủ khoảng ${months} tháng`,
    underMonth: (total: string) => `App đang lưu ${total}, ổ đĩa còn chưa đủ 1 tháng`,
    lowDisk: (free: string) => `Ổ đĩa của máy chạy app chỉ còn trống ${free}`,
  },
  growth: {
    unknown: "Chưa biết tăng bao nhiêu mỗi tháng: cần số đo của ít nhất 14 ngày.",
    unknownTight: "Chưa biết app tăng bao nhiêu mỗi tháng: cần số đo của ít nhất 14 ngày.",
    up: (perMonth: string) => `Tăng khoảng ${perMonth} mỗi tháng.`,
    year: (size: string) => `Giữ tốc độ này thì sau một năm khoảng ${size}.`,
    disk: (files: number, perMonth: string) => `Tính cả ${files} bản sao lưu, mỗi bản to bằng dữ liệu app, thì ổ đĩa vơi khoảng ${perMonth} mỗi tháng.`,
    down: (perMonth: string) => `Nhỏ đi khoảng ${perMonth} mỗi tháng.`,
    flat: "Gần như không đổi trong 30 ngày qua.",
    lowDisk: (total: string, backups: { readonly files: number; readonly size: string } | null) =>
      `App đang lưu ${total}${backups === null ? "" : `, ${backups.files} bản sao lưu chiếm ${backups.size}`}. Nên dọn ổ đĩa đó trước: đầy thì app không lưu được gì nữa.`,
  },
  note: {
    free: (free: string) => `Ổ đĩa của máy chạy app còn trống ${free}.`,
    freeYears: (free: string) => `Ổ đĩa của máy chạy app còn trống ${free}, đủ dùng hơn 2 năm nữa.`,
    freeMonths: (free: string, months: number) => `Ổ đĩa của máy chạy app còn trống ${free}, đủ dùng khoảng ${months} tháng nữa.`,
    backups: (files: number, size: string) => `Có ${files} bản sao lưu chiếm ${size}, mỗi bản to bằng dữ liệu app.`,
    noBackups: "Chưa thấy bản sao lưu nào.",
    tight: (free: string, idle: boolean) =>
      `Ổ đĩa của máy chạy app còn trống ${free}. Số tháng tính tới lúc chỉ còn 5 GB, mốc app bắt đầu nhắc. Dọn ổ đĩa đó${idle ? ", hoặc dừng quét board không ai mở để app tăng chậm lại" : ""}.`,
    noDisk: "Chưa đọc được ổ đĩa của máy chạy app, nên chưa biết còn đủ chỗ bao lâu.",
    lag: "Số đo trễ tối đa 5 phút.",
  },

  kinds: {
    title: "Dữ liệu nào chiếm chỗ",
    unmeasured: "Chưa xem được từng loại: máy chạy app cần Node 22.16 trở lên. Tổng ở đầu trang vẫn đúng.",
    names: {
      issue_content: ["Nội dung issue", "Bản gốc của issue và bình luận"],
      issue_translation: ["Bản dịch", "Bản tiếng Việt đang hiện"],
      translation_cache: ["Bản dịch lưu sẵn", "Để không phải dịch lại nội dung giống nhau"],
      personal: ["Dữ liệu cá nhân", "Todo, worklog, memo Slack của từng người"],
      other: ["Khác", "Danh sách board và issue, tài khoản, cài đặt, tin nhắn, số đo của khu Vận hành"],
      free: ["Chỗ trống trong file", "App dùng lại cho dữ liệu mới, không cần dọn. Xoá dữ liệu thì phần này tăng, file không nhỏ lại."],
    },
  },

  idle: {
    title: "Board không ai mở",
    lead: "Đã quá 30 ngày không ai mở, nhưng app vẫn quét và dịch. Tạm dừng quét thì giữ nguyên dữ liệu và quét lại được; gỡ board thì xoá hẳn. Bạn mở board ra xem cũng tính là có người mở: 30 ngày sau board mới được nêu lại.",
    columns: { board: "Board", opened: "Lần mở cuối", holding: "Đang giữ", translated: "Đã dịch 30 ngày qua", members: "Ai đang xem được", actions: "Thao tác" },
    daysAgo: (n: number) => `${n} ngày trước`,
    neverSince: (date: string) => `Chưa ai mở từ ${date}`,
    days: (n: number) => `${n} ngày`,
    issues: (n: number) => `${n} issue`,
    text: (size: string) => `${size} chữ`,
    translations: (n: number) => `${n} mục`,
    adminOnly: "Chỉ admin",
    remove: "Gỡ board",
    removeLabel: (name: string) => `Gỡ board ${name}`,
    configNote: "Gỡ trong file cấu hình",
    costNote: "Chỉ tính issue không nằm trên board nào khác app đang theo dõi, vì đó là phần bớt được khi dừng hay gỡ.",
    notStarted: "App chưa ghi được lần mở board nào. Từ lúc có người mở board đầu tiên, cần 30 ngày để biết board nào không ai mở.",
    counting: (since: string, earliest: string) => `Chưa biết: app mới đếm từ ${since}. Sớm nhất là ${earliest} trang này mới nêu được board không ai mở.`,
    none: "Không có board nào đang quét mà quá 30 ngày không ai mở.",
    removed: (name: string, purged: number, kept: number) => `Đã gỡ board ${name}: xoá ${purged} issue, giữ ${kept} issue còn trên board khác.`,
  },

  paused: {
    title: "Board đang tạm dừng quét",
    lead: "App không lấy nội dung mới và không tự dịch. Người có quyền vẫn đọc được nội dung tới lúc tạm dừng.",
    status: "Trạng thái",
    removeLabel: (name: string) => `Gỡ board ${name}`,
  },
} as const;
