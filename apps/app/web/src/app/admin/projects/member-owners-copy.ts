import { commonCopy } from "../../ai-connection/ai-connection-copy.ts";

/** Copy trang `/admin/projects` (118 UI-7; câu dẫn 120a UI-1), nguyên văn spec. */
export const copy = {
  /** 191 A9: link ở thanh trên tới `/projects/new`. */
  add: "Thêm project",
  title: "Project",
  // 120a UI-1 (GATE 2 điểm 1, re-lock e2e 118:78): câu dẫn của cả trang.
  intro: "Board Projects v2 mà Issue Translator theo dõi: ai đã thêm từng board, gỡ board không cần nữa và cài đặt cho phép member tự thêm board.",
  heading: "Owner member được thêm board",
  blockIntro:
    "Member có quyền Issue Translator tự thêm được board Projects v2 của các owner (org hoặc user GitHub) trong danh sách này, không cần admin duyệt. Board member thêm chỉ người thêm và admin xem được; muốn cho người khác xem, cấp ở trang Thành viên.",
  riskTitle: "Member thêm được mọi board của owner trong danh sách",
  riskBody:
    "App không kiểm quyền của member trên GitHub: member thêm được cả board mà họ không có quyền xem trên GitHub. App đọc board và issue bằng tài khoản GitHub CLI (gh) của máy chạy app, và mỗi board thêm vào làm chu kỳ quét dài thêm. Chỉ thêm owner mà mọi member đều được phép đọc.",
  empty: "Danh sách đang trống: member chưa tự thêm được board nào, chỉ admin thêm board.",
  label: "Owner được phép, mỗi dòng một owner",
  hint: "Login GitHub của org hoặc user, là phần sau /orgs/ hoặc /users/ trong URL project. Không phân biệt hoa thường; dòng trống và dòng trùng được bỏ. Tối đa 50 owner. Xoá hết rồi lưu để tắt.",
  save: "Lưu danh sách",
  saving: "Đang lưu…",
  loading: "Đang tải danh sách owner…",
  loadErrorTitle: "Không tải được danh sách owner",
  loadErrorBody: commonCopy.loadErrorBody,
  retry: commonCopy.retry,
} as const;
