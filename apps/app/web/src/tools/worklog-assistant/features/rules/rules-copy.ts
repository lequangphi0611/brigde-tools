/** Copy trang "Bộ rule log work" và khối link trên trang Kết nối Jira (spec 093, mục UI, nguyên văn). */
export const copy = {
  title: "Bộ rule log work",
  home: {
    link: "Bộ rule log work",
    desc: "Khai báo một lần các dự án bạn làm: log kiểu A hay B, ticket log, dấu hiệu nhận diện và mẫu tham chiếu. Không cần kết nối Jira.",
  },
  neverSaved: "Chưa lưu lần nào",
  header: (version: number, at: string) => `Phiên bản ${version} · Lưu lúc ${at} (giờ VN)`,
  intro: {
    lead: "Khai báo các dự án bạn làm để Worklog Assistant biết log work vào đâu. Mỗi lần lưu có thay đổi là một phiên bản mới của bộ rule.",
    kindA: "Kiểu A",
    kindABody: "Log trên chính ticket Jira đang làm.",
    kindB: "Kiểu B",
    kindBBody: "Làm ở chỗ khác (vd issue GHES), log vào ticket Jira cố định của dự án.",
    patterns: "Mẫu tham chiếu",
    /** Thân "Mẫu tham chiếu" tách thành đoạn chữ và ví dụ (ví dụ chữ mono). */
    patternsBefore: "Cách dự án ghi tham chiếu công việc, với chỗ trống {số} và {tên}. Vd ",
    patternsExamples: ["ABC-{số}", "sao-mai/{tên}#{số}", "https://ghes.example/sao-mai/{tên}/issues/{số}"],
    patternsAfter: ". Không phải regex: dấu . ? * ( là ký tự thường. Khớp một mẫu là đủ.",
  },
  rowTitle: (k: number, name: string) => (name === "" ? `Dự án ${k}` : `Dự án ${k} · ${name}`),
  removeRow: "Xoá dự án",
  removeRowLabel: (k: number, name: string) => (name === "" ? `Xoá dự án ${k}` : `Xoá dự án ${k} (${name})`),
  label: {
    project: "Tên dự án",
    kind: "Kiểu log",
    defaultTicket: "Ticket log mặc định",
    workTypes: "Ticket theo loại việc",
    workTypeCol: "Loại việc",
    ticketCol: "Ticket",
    signals: "Dấu hiệu nhận diện",
    prefixes: "Tiền tố Jira",
    repos: "Repo",
    keywords: "Từ khoá",
    patterns: "Mẫu tham chiếu",
  },
  kindA: { strong: "A", rest: " — log trên chính ticket đang làm" },
  kindB: { strong: "B", rest: " — log vào ticket cố định của dự án" },
  workTypeLabel: (j: number) => `Loại việc ${j}`,
  workTypeTicketLabel: (j: number) => `Ticket của loại việc ${j}`,
  removeWorkTypeLabel: (j: number) => `Xoá loại việc ${j}`,
  hint: {
    defaultTicket: "Bắt buộc với kiểu B, tuỳ chọn với kiểu A. Vd SMLOG-1.",
    workTypes: "Loại việc (vd dev, họp) và ticket log riêng cho loại đó. Tối đa 20.",
    signals: "Giúp nhận ra công việc thuộc dự án này. Mỗi dòng một mục, tối đa 20 mục mỗi ô.",
    patterns: "Mỗi dòng một mẫu, ít nhất 1, tối đa 10. Chỗ trống: {số} là dãy chữ số, {tên} là tên gồm chữ, số, dấu . _ - (gõ {so}, {ten} cũng được).",
  },
  addWorkType: "Thêm loại việc",
  noWorkTypes: "Chưa có loại việc nào.",
  workTypesFull: "Đã đủ 20 loại việc.",
  addRow: "Thêm dự án",
  rowsFull: "Đã đủ 50 dự án.",
  empty: "Chưa có dự án nào. Thêm dự án đầu tiên để khai báo cách log work của bạn.",
  dirty: "Có thay đổi chưa lưu",
  discard: "Huỷ thay đổi",
  save: "Lưu",
  saving: "Đang lưu…",
  saved: (v: number) => `Đã lưu phiên bản ${v}.`,
  unchanged: (v: number) => `Không có thay đổi, vẫn là phiên bản ${v}.`,
  issues: (n: number) => `Có ${n} lỗi, chưa lưu.`,
  firstError: "Tới lỗi đầu tiên",
  conflict: {
    title: "Bộ rule vừa được lưu ở nơi khác",
    body: (v: number, at: string) =>
      `Bản trên app là phiên bản ${v}, lưu lúc ${at} (giờ VN). Thay đổi ở trang này chưa được lưu. Tải bản mới nhất sẽ bỏ các thay đổi đó.`,
    bodyNoVersion: "Bộ rule trên app hiện chưa có phiên bản nào. Thay đổi ở trang này chưa được lưu. Tải bản mới nhất sẽ bỏ các thay đổi đó.",
    reload: "Tải bản mới nhất",
  },
  saveError: {
    app_error: "Không lưu được bộ rule. App không phản hồi: kiểm tra app còn chạy rồi thử lại.",
    reload_failed: "Không tải được bản mới nhất. Kiểm tra app còn chạy rồi thử lại.",
  },
  loading: "Đang tải bộ rule…",
  loadErrorTitle: "Không tải được bộ rule",
  loadErrorBody: "Kiểm tra app còn chạy rồi thử lại.",
  retry: "Thử lại",
  linePrefix: (k: number) => `Dòng ${k}: `,
} as const;

/** Câu lỗi theo mã (mục "Copy chính xác"); `required`, `too_long`, `too_many` đổi theo ô ở `rules-logic.ts`. */
export const codeCopy: Readonly<Record<string, string>> = {
  invalid_text: "Có ký tự điều khiển không hợp lệ: xoá rồi gõ lại.",
  invalid_ticket: "Ticket không đúng dạng khoá Jira, vd ABC-123.",
  invalid_prefix: "Tiền tố bắt đầu bằng chữ cái, chỉ gồm chữ, số và _, tối đa 50 ký tự, vd ABC.",
  has_whitespace: "Repo không được có khoảng trắng.",
  duplicate_project: "Trùng tên với một dự án phía trên.",
  duplicate_work_type: "Trùng với một loại việc phía trên của dự án này.",
  log_ticket_required: "Dự án kiểu B cần ticket log mặc định.",
  patterns_required: "Cần ít nhất một mẫu tham chiếu.",
  pattern_whitespace: "Mẫu không được có khoảng trắng.",
  pattern_unknown_placeholder: "Chỉ dùng chỗ trống {số} hoặc {tên}, dấu { } phải đủ cặp.",
  pattern_no_placeholder: "Mẫu cần ít nhất một chỗ trống {số} hoặc {tên}.",
  pattern_adjacent_placeholders: "Hai chỗ trống không được đứng liền nhau.",
  pattern_no_literal: "Mẫu cần có ký tự cố định ngoài chỗ trống, vd ABC-{số}.",
};

export const unknownCodeCopy = "Giá trị không hợp lệ.";
export const requiredCopy = { project: "Nhập tên dự án.", workType: "Nhập loại việc.", ticket: "Nhập ticket cho loại việc này.", other: "Không được để trống." } as const;
export const tooLongCopy = (n: number) => `Dài quá ${n} ký tự.`;
export const tooManyCopy = { rows: "Tối đa 50 dự án.", workTypes: "Tối đa 20 loại việc.", signals: "Tối đa 20 dòng.", patterns: "Tối đa 10 mẫu." } as const;
