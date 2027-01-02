/** Chữ của khối "Tự dọn dữ liệu cũ" và hộp xem trước (230, mục UI "Copy"), nguyên văn spec. */
import type { KeptReason } from "./cleanup-api.ts";

/** Câu dọn được gì ghép từ hai vế; vế bằng 0 thì nơi dùng bỏ. */
const parts = {
  issues: (count: string, size: string) => `${count} issue (${size} chữ)`,
  cache: (count: string, size: string) => `${count} đoạn trong Bản dịch lưu sẵn (${size} chữ)`,
  join: " và ",
};

export const cleanupCopy = {
  title: "Tự dọn dữ liệu cũ",
  loading: "Đang tải cài đặt tự dọn…",
  errorTitle: "Không tải được cài đặt tự dọn",
  errorBody: "Chưa biết tự dọn đang bật hay tắt. Kiểm tra app còn chạy trên máy admin rồi thử lại.",
  retry: "Thử lại",
  parts,

  off: {
    badge: "Đang tắt",
    state: "App giữ mọi nội dung, kể cả của issue đã đóng từ lâu.",
    explain:
      "Bật thì app bỏ nội dung và bản dịch của issue đã đóng lâu mà không ai còn cần, cùng phần Bản dịch lưu sẵn đã cũ. Tiêu đề và link vẫn còn; cần lại thì tải từ GitHub.",
  },
  on: {
    badge: "Đang bật",
    runningBadge: "Đang dọn",
    partialBadge: "Còn dở",
    rule: (days: number) => `Dọn issue đã đóng đủ ${days} ngày và bản dịch lưu sẵn đã đủ ${days} ngày, mỗi ngày một lượt.`,
    ruleNoCache: (days: number) => `Dọn issue đã đóng đủ ${days} ngày, mỗi ngày một lượt.`,
  },
  run: {
    running: "App đang dọn. Kết quả hiện ở đây khi xong.",
    done: (at: string, what: string) => `Lượt gần nhất lúc ${at}: dọn ${what}.`,
    empty: (at: string) => `Lượt gần nhất lúc ${at}: không có gì tới hạn.`,
    nothingCleaned: (at: string) => `Lượt gần nhất lúc ${at}: không dọn gì.`,
    unconfirmed: (count: string) => `Giữ lại ${count} issue vì GitHub báo đang mở, vừa thay đổi, hoặc không đọc được.`,
    none: "Chưa dọn lượt nào. Lượt đầu chạy trong khoảng một giờ tới.",
    partialStart: (at: string) => `Lượt lúc ${at} chưa xong vì không hỏi được GitHub.`,
    partialDone: (what: string) => `Đã dọn ${what}.`,
    partialRest: "Phần còn lại được giữ, khoảng một giờ sau app thử lại. Lỗi mãi thì xem ",
    statusLink: "trang Tình trạng",
  },
  by: (name: string | null, at: string) => (name === null ? `Đặt lúc ${at}.` : `${name} đặt lúc ${at}.`),
  cleanedIssues: (count: string) => `Hiện có ${count} issue chỉ còn tiêu đề và link; ai cần đọc lại thì mở issue, bấm Tải lại.`,
  cacheNotice: {
    title: "Bản dịch lưu sẵn chưa được dọn",
    body: (days: number) => `Tự dọn được bật từ trước khi app dọn được phần này. Xem trước rồi xác nhận thì app dọn cả hai, vẫn với ${days} ngày.`,
    preview: "Xem trước",
  },

  days: { label: "Số ngày", before: "Dọn khi issue đã đóng đủ ", after: " ngày" },
  hintOff: (min: number, max: number) => `Từ ${min} đến ${max}. Xem trước chưa xoá gì.`,
  hintOn: (min: number, max: number) => `Từ ${min} đến ${max}. Giảm thì phải xem trước, tăng thì đổi ngay.`,
  badDays: (min: number, max: number) => `Nhập số nguyên từ ${min} đến ${max}.`,
  sameDays: (days: number) => `Đang dùng ${days} ngày. Nhập số khác để đổi.`,
  preview: "Xem trước",
  change: "Đổi số ngày",
  turnOff: "Tắt tự dọn",
  saving: "Đang lưu…",
  turningOff: "Đang tắt…",
  saveError: "Chưa lưu được. Kiểm tra app còn chạy trên máy admin rồi thử lại.",
  result: {
    enabled: (days: number) => `Đã bật tự dọn với ${days} ngày.`,
    changed: (days: number) => `Đã đổi sang ${days} ngày.`,
    cache: "Đã gồm cả Bản dịch lưu sẵn.",
    off: "Đã tắt tự dọn. Nội dung đã dọn không tự quay lại.",
  },

  box: {
    title: {
      enable: (days: number) => `Bật tự dọn với ${days} ngày?`,
      lower: (days: number, from: number) => `Đổi từ ${from} xuống ${days} ngày?`,
      cache: () => "Dọn cả Bản dịch lưu sẵn?",
    },
    submit: { enable: "Bật và dọn ngay", lower: "Đổi và dọn ngay", cache: "Xác nhận và dọn ngay" },
    cancel: "Huỷ",
    loading: "Đang tìm nội dung sẽ dọn… Chưa xoá gì.",
    errorTitle: "Không xem trước được",
    errorBody: "Chưa xoá gì. Kiểm tra app còn chạy trên máy admin rồi thử lại.",
    changedTitle: "Danh sách vừa đổi, app chưa xoá gì",
    changedBody: "Có issue hoặc bản dịch lưu sẵn đã khác so với lúc bạn xem. Dưới đây là danh sách mới; đúng ý thì bấm lại.",
    now: (what: string) => `Dọn ngay bây giờ: ${what}.`,
    nothing: "Bây giờ chưa có gì để dọn.",
    askGitHub: (count: string) =>
      `Trong đó ${count} issue app không còn quét: app hỏi lại GitHub trước khi dọn. Issue đã mở lại, vừa thay đổi hoặc không đọc được thì giữ.`,
    noIssues: (days: number) =>
      `Chưa có issue nào cần dọn. App chỉ đếm ngày đóng từ lúc được cập nhật bản có tính năng này, nên trong ${days} ngày đầu danh sách thường trống. Issue nào đủ ngày thì app tự dọn.`,
    allKept: (count: string, days: number) => `Không có issue nào bị dọn: ${count} issue đã đóng đủ ${days} ngày đều đang được giữ.`,
    deletesTitle: "Xoá khỏi app",
    deletes: (days: number) => [
      `Mô tả gốc của issue đã đóng đủ ${days} ngày`,
      "Mọi bình luận của các issue đó",
      "Bản dịch của mô tả và bình luận",
      "Việc dịch cũ đang lỗi của các issue đó",
      `Bản dịch lưu sẵn đã đủ ${days} ngày: bản để dành cho khỏi dịch lại, không phải bản đang đọc`,
    ],
    keepsTitle: "Không đụng tới",
    keeps: [
      "Tiêu đề và bản dịch tiêu đề, link GitHub, label, người được giao, trạng thái của issue",
      "Dấu đã đọc, Ghim, Quan tâm của mọi người",
      "Todo, worklog, bộ rule, memo Slack",
    ],
    afterTitle: "Cần biết trước",
    after: [
      "App dọn ngay, rồi mỗi ngày một lượt cho tới khi bạn tắt.",
      "Issue chưa ai đọc vẫn có thể bị dọn: chưa đọc không phải lý do để giữ, trừ khi có người tự bấm Đánh dấu chưa đọc.",
      "Cần đọc lại thì mở issue, bấm Tải lại. Bình luận đã bị xoá trên GitHub thì mất hẳn.",
      "Dịch lại thì tốn lượt AI: khi có người tải lại rồi bấm Dịch ngay (key của họ, không có thì key chung), hoặc khi issue được mở lại và app tự dịch (key chung). Đổi quy tắc đóng làm nhiều issue mở lại cùng lúc thì tốn nhất.",
      "File dữ liệu không nhỏ lại ngay, chỗ trống để dành cho dữ liệu mới. Các bản sao lưu đã có vẫn giữ nội dung cũ tới khi bị thay.",
    ],
    keptTitle: (count: string) => `${count} issue đã đóng đủ lâu nhưng được giữ`,
    reasons: (days: number): Readonly<Record<KeptReason, string>> => ({
      involved: "Có người được nhắc tên hoặc đã bình luận",
      interested: "Có người bấm Quan tâm",
      updated: `GitHub có thay đổi trong ${days} ngày qua`,
      pinned: "Có người đang Ghim",
      used: `Vừa được tải lại hoặc dịch trong ${days} ngày qua`,
      unread: "Có người đánh dấu chưa đọc",
      translating: "Đang chờ dịch hoặc vừa dịch lỗi",
    }),
    involvedNote: "Người đó bấm Bỏ quan tâm thì issue thôi được giữ.",
  },

  list: {
    summary: (count: string) => `Xem ${count} issue sẽ dọn`,
    help: "Đóng lâu nhất ở trước. Muốn giữ issue nào thì mở nó ra, bấm Ghim rồi xem trước lại.",
    prev: "Trang trước",
    next: "Trang sau",
    page: "Trang",
    of: (pages: number) => `trên ${pages}`,
    askGitHub: "Hỏi lại GitHub",
    closed: (date: string) => `Đóng ${date}`,
    size: (size: string) => `${size} chữ`,
  },
} as const;
