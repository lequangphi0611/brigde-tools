/** Chữ của bảng việc, nguyên văn mục UI của spec 145. */
export const COLOR_NAMES = ["Vàng chanh", "Xanh trời", "Hồng", "Xanh ngọc", "Tím", "Nâu cát"] as const;

export const colorName = (color: number): string => COLOR_NAMES[color - 1] ?? "";

export const todoCopy = {
  pageTitle: "Bảng việc",
  introTitle: "Mỗi sticky là một chủ đề",
  introBody: "Đặt tên một chủ đề, ví dụ “Việc chung”, rồi ghi các việc của chủ đề đó vào trong. Trong Bridge Tools, chỉ mình bạn thấy bảng này.",
  addSticky: "Thêm sticky",
  createSticky: "Tạo sticky",
  creating: "Đang tạo…",
  cancel: "Huỷ",
  nameLabel: "Tên sticky",
  namePlaceholder: "Ví dụ: Việc chung",
  colorLabel: (color: number): string => `Màu: ${colorName(color)}`,
  formNote: "Hiện chưa sửa hay xoá được sticky, hãy xem lại tên trước khi tạo.",
  nameEmpty: "Hãy đặt tên cho sticky.",
  nameTooLong: (n: number): string => `Tên sticky tối đa 40 ký tự, đang có ${n}.`,
  nameTaken: (name: string): string => `Đã có sticky “${name}”. Hãy đặt tên khác.`,
  stickyFailed: "Chưa tạo được sticky. Hãy bấm Tạo sticky lần nữa.",
  stickyLimit: "Đã đủ 20 sticky, không thêm được nữa.",
  quickAddPlaceholder: "Ghi việc rồi nhấn Enter",
  quickAddLabel: (sticky: string): string => `Ghi việc vào ${sticky}`,
  openCount: (n: number): string => `${n} chưa xong`,
  unsavedCount: (n: number): string => `${n} chưa lưu`,
  noTasks: "Chưa có việc nào.",
  doneHeading: (n: number): string => `Đã xong (${n})`,
  saving: "Đang lưu",
  unsaved: "Chưa lưu",
  retry: "Thử lại",
  discard: "Bỏ",
  titleTooLong: (n: number): string => `Tên việc tối đa 200 ký tự, đang có ${n}.`,
  taskLimit: "Sticky đã đủ 200 việc chưa xong. Tick xong bớt rồi ghi tiếp.",
  tickFailed: (title: string): string => `Chưa cập nhật được “${title}”. Hãy tick lại.`,
  taskGone: "Việc này không còn trên bảng.",
  close: "Đóng",
  orphanTitle: "Việc chưa lưu của sticky đã bị xoá",
  orphanBody: "Sticky chứa các việc này không còn trên bảng. Hãy chép lại chữ bạn cần rồi bấm Bỏ.",
  loading: "Đang tải bảng việc…",
  loadFailedTitle: "Không tải được bảng việc",
  loadFailedBody: "Có thể do mất mạng hoặc Bridge Tools đang tắt. Hãy thử lại sau ít phút.",
  refreshFailed: "Chưa cập nhật được bảng, sẽ tự thử lại.",
} as const;

/** Lý do ở dòng "Chưa lưu". */
export const UNSAVED_REASONS = {
  offline: "Mất kết nối khi lưu.",
  maybe_saved: "Mất kết nối, có thể việc này đã được lưu.",
  server: "Bridge Tools gặp lỗi khi lưu.",
  session: "Phiên đăng nhập hết hạn khi đang lưu.",
  forbidden: "Bạn không còn được cấp quyền dùng Todo.",
  not_found: "Không tìm thấy sticky này trên bảng của bạn.",
  task_limit: "Sticky đã đủ 200 việc chưa xong.",
  task_deleted: "Việc này đã được lưu rồi bị xoá.",
} as const;
