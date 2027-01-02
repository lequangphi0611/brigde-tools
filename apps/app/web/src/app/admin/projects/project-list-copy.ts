import { commonCopy } from "../../ai-connection/ai-connection-copy.ts";

/** Copy khối "Board đang theo dõi" và huy hiệu mục nav "Project" (120a UI-2, UI-5), nguyên văn spec. */
export const listCopy = {
  heading: "Board đang theo dõi",
  intro:
    "Mọi board app đang theo dõi, theo thứ tự thêm. Gỡ board là xoá hẳn khỏi app dữ liệu của các issue chỉ có trên board đó. Tạm dừng quét thì giữ dữ liệu, chỉ thôi lấy nội dung mới. Board nguồn Cấu hình khai báo trong config.json: muốn gỡ, bỏ board khỏi file (app thôi theo dõi từ lần khởi động sau, không xoá dữ liệu đã tải).",
  loading: "Đang tải danh sách board…",
  loadErrorTitle: "Không tải được danh sách board",
  loadErrorBody: commonCopy.loadErrorBody,
  retry: commonCopy.retry,
  empty: "Chưa có board nào đang theo dõi. Thêm board bằng nút Thêm project ở Backlog của Issue Translator.",
  removed: (name: string, purged: number, kept: number): string =>
    `Đã gỡ board ${name}: xoá ${purged} issue, giữ ${kept} issue còn trên board khác.`,
  caption: "Board đang theo dõi",
  colBoard: "Board",
  colAddedBy: "Thêm bởi",
  colMembers: "Member được xem",
  colActions: "Thao tác",
  sourceConfig: "Cấu hình",
  sourceApp: "Thêm trong app",
  newChip: "Mới",
  noAdder: "Không ghi người thêm",
  accountGone: "Tài khoản không còn",
  remove: "Gỡ board",
  removeLabel: (name: string): string => `Gỡ board ${name}`,
  configNote: "Gỡ trong config.json",
  badgeDescription: (n: number): string => `${n} board mới do người khác thêm`,
  // 119 UI-6: câu trình đọc màn hình khi có lượt tự cấp mới (chỉ board mới thì giữ đúng `badgeDescription` của 120a).
  badgeSelfGrants: (m: number): string => `${m} lượt tự cấp quyền xem mới`,
  // 119 UI-4: đoạn giải thích công tắc (phần chung; câu cuối là `restrictedDefault`) và danh sách lượt tự cấp trong ô Board.
  restrictedHelp:
    "Công tắc Hạn chế chặn member tự cấp quyền xem board đó khi dán URL ở Thêm project. Board không hạn chế thì member có quyền Issue Translator tự cấp được nếu owner của board có trong danh sách owner ở khối dưới; mỗi lượt tự cấp hiện dưới tên board. Bật hạn chế không thu hồi quyền đã có: gỡ quyền ở trang Thành viên.",
  selfGrantsLabel: "Tự cấp quyền xem",
  selfGrantsMore: (n: number): string => `Và ${n} lượt khác`,
  // 119 UI-5: công tắc Hạn chế (tên truy cập, nhãn, dòng trạng thái, lỗi lưu).
  restrictedHelpSummary: "Công tắc Hạn chế làm gì?",
  restrictedLabel: "Hạn chế",
  restrictedName: (name: string): string => `Hạn chế board ${name}`,
  restrictedOn: "Member không tự cấp được",
  restrictedOff: "Member tự cấp được",
  restrictedSaving: "Đang lưu…",
  restrictedNotFound: "Không lưu được: board không còn được theo dõi.",
  restrictedUnknown: "Không lưu được, hãy thử lại.",
} as const;

/**
 * (119 UI-4, GATE 2 điểm 4) Câu cuối của `admin-projects-restricted-help`: mặc định của cờ theo câu 1 = "Mở sẵn" (khớp `defaultRestricted`
 * phía server: board member thêm hạn chế; board admin thêm, board Cấu hình và board có sẵn không). Chỉ biến thể này.
 */
export const restrictedDefault = "Board member thêm hạn chế sẵn để chỉ người thêm và admin xem; các board khác không hạn chế sẵn.";
