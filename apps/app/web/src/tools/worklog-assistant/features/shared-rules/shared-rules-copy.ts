/** Trang "Bộ rule được share" và hộp Copy (spec 100, mục UI, "Copy chính xác", nguyên văn). */
export const sharedCopy = {
  title: "Bộ rule được share",
  mineLink: "Bộ rule của tôi",
  ownNote: "Bộ bạn tự share không hiện ở đây; xem trạng thái share ở trang Bộ rule của bạn.",
  note: [
    "Đồng nghiệp share bộ rule ở đây cho mọi người dùng Worklog Assistant. Copy tạo một bộ mới của bạn từ đúng phiên bản đang share.",
    "Bản copy không đổi theo bộ gốc, và vẫn giữ nguyên khi người share tắt share hay xoá bộ. Ví dụ học, nháp và kết nối Jira của người share không đi theo.",
  ],
  listLabel: "Bộ rule được share",
  empty: "Chưa có bộ rule nào được share. Khi đồng nghiệp share một bộ ở trang Bộ rule log work của họ, bộ đó hiện ở đây.",
  loading: "Đang tải bộ rule được share…",
  loadingDetail: "Đang tải bộ rule…",
  loadError: { title: "Không tải được bộ rule được share", body: "Kiểm tra app còn chạy rồi thử lại.", retry: "Thử lại" },
  card: {
    owner: (name: string) => `của ${name}`,
    meta: (version: number, at: string, projects: number) => `Phiên bản ${version} · Share lúc ${at} · ${projects} dự án`,
    view: "Xem",
    viewLabel: (name: string, owner: string) => `Xem ${name} của ${owner}`,
    copy: "Copy về bộ của tôi…",
    copyLabel: (name: string, owner: string) => `Copy ${name} của ${owner} về bộ của tôi`,
  },
  detail: {
    back: "Tất cả bộ được share",
    owner: (name: string) => `Người share: ${name}`,
    meta: (version: number, at: string, projects: number) => `Phiên bản ${version} · Share lúc ${at} (giờ VN) · ${projects} dự án`,
  },
  gone: {
    title: "Bộ này không còn được share",
    body: "Người share đã tắt share hoặc xoá bộ. Bản bạn đã copy trước đó (nếu có) vẫn giữ nguyên.",
    link: "Xem các bộ được share",
  },
  dialog: {
    title: (name: string) => `Copy “${name}” về bộ của bạn`,
    desc: (version: number, owner: string) =>
      `Bộ mới là của riêng bạn, tạo từ phiên bản ${version} do ${owner} share. Bản copy không theo dõi bộ gốc: ${owner} sửa, tắt share hay xoá bộ thì bản của bạn vẫn giữ nguyên.`,
    activeNote: "Nếu bạn chưa có bộ rule nào, bộ mới thành bộ đang dùng; nếu đã có, bộ đang dùng không đổi.",
    confirm: "Copy",
    pending: "Đang copy…",
    cancel: "Huỷ",
    close: "Đóng",
  },
  copyError: {
    too_many_rule_sets: (max: number) => `Đã đủ ${max} bộ rule. Xoá bớt một bộ ở trang Bộ rule log work rồi copy lại.`,
    share_changed: "Người share vừa cập nhật bộ này. Xem lại bản mới trước khi copy.",
    shared_content_invalid: "Bộ này có nội dung không còn hợp lệ theo luật hiện tại nên không copy được. Báo người share lưu lại bộ rồi share lại.",
    app_error: "Không copy được bộ rule. App không phản hồi: kiểm tra app còn chạy rồi thử lại.",
  },
} as const;
