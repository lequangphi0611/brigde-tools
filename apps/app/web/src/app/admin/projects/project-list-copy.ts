import { commonCopy } from "../../ai-connection/ai-connection-copy.ts";

/** Copy khối "Board đang theo dõi" và huy hiệu mục nav "Project" (120a UI-2, UI-5), nguyên văn spec. */
export const listCopy = {
  heading: "Board đang theo dõi",
  intro:
    "Mọi board app đang quét, theo thứ tự thêm. Gỡ board là xoá hẳn khỏi app dữ liệu của các issue chỉ có trên board đó. Board nguồn Cấu hình khai báo trong config.json: muốn gỡ, bỏ board khỏi file (app thôi theo dõi từ lần khởi động sau, không xoá dữ liệu đã tải).",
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
} as const;
