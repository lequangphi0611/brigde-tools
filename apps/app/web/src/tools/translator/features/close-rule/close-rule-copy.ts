import type { CopyRole } from "../../shared/github-hint.ts";

/**
 * Copy hộp sửa quy tắc đóng và hai nút mở hộp (120b UI-1…UI-3), nguyên văn spec. Biến thể theo vai trò (`copyRoleOf(useIsAdmin())`):
 * copy member không có `config.json`, lệnh vận hành, `GH_HOST`, đoạn `code`, số member hay link mời cụ thể.
 */
export const closeRuleCopy = {
  /** Chữ nút ở `/admin/projects` và đầu Backlog. */
  button: "Quy tắc đóng",
  adminButtonLabel: (name: string): string => `Sửa quy tắc đóng của board ${name}`,
  title: (name: string): string => `Quy tắc đóng của board ${name}`,
  deniedTitle: (name: string): string => `Không sửa được quy tắc đóng của board ${name}`,
  goneTitle: "Board không còn được theo dõi",
  loading: "Đang đọc các field của board từ GitHub…",
  loadError: {
    githubTitle: { admin: "Không đọc được field của board từ GitHub", member: "App không đọc được field của board từ GitHub" } satisfies Record<CopyRole, string>,
    githubNotFound: {
      admin:
        "GitHub không thấy board này: board có thể đã bị xoá, đổi số, hoặc tài khoản `gh` của app không còn quyền xem board. Kiểm tra board trên GitHub rồi thử lại.",
      member: "GitHub không thấy board này: board có thể đã bị xoá hoặc app không còn quyền xem board. Báo admin.",
    } satisfies Record<CopyRole, string>,
    unknownTitle: "Không tải được quy tắc đóng của board",
  },
  retry: "Thử lại",
  readyBody:
    "App coi issue là đã đóng khi issue bị đóng trên GitHub, hoặc khi nằm ở một cột bạn chọn dưới đây. Issue đã đóng không được dịch hay báo, kể cả comment mới.",
  readyBodyAdminExtra: "Quy tắc dùng chung cho mọi người xem board này.",
  currentLabel: "Quy tắc đang lưu",
  fieldLabel: "Field trạng thái",
  closedLabel: "Cột đã đóng",
  staleTitle: "Quy tắc đang lưu có tên không còn trên board",
  staleField: (field: string): string =>
    `Field “${field}” không còn trên board (có thể đã đổi tên hoặc bị xoá trên GitHub), nên chưa field nào được chọn. Lưu thì quy tắc theo đúng những gì đang chọn dưới đây.`,
  staleOptions: (options: readonly string[], field: string): string =>
    `Cột ${options.map((o) => `“${o}”`).join(", ")} không còn trong field “${field}” (có thể đã đổi tên hoặc bị xoá trên GitHub), nên đã bỏ chọn. Lưu thì quy tắc theo đúng những gì đang chọn dưới đây.`,
  applyNote:
    "Quy tắc mới áp dụng từ lần quét board kế tiếp (vài giây tới vài phút sau khi lưu), không phải ngay lúc bấm Lưu. Issue đã thấy trước đó mà mở ra theo quy tắc mới không được báo hay tự dịch lại; bấm Tải nội dung ở Backlog nếu cần đọc.",
  save: "Lưu quy tắc",
  saving: "Đang lưu…",
  cancel: "Huỷ",
  close: "Đóng",
  errors: {
    shared_with_others:
      "Không lưu được: board vừa được cấp cho người khác hoặc thêm vào link mời còn hiệu lực, nên chỉ admin sửa được quy tắc đóng. Nhờ admin sửa.",
    not_adder: "Không lưu được: bạn không phải người thêm board này. Nhờ admin sửa quy tắc đóng nếu cần.",
    config_project: {
      admin: "Không lưu được: board này khai báo trong config.json, chỉ sửa được quy tắc đóng trong file.",
      member: "Không lưu được: board này do admin khai báo trong cấu hình của app.",
    } satisfies Record<CopyRole, string>,
    project_not_found: "Board không còn trong danh sách đang theo dõi, có thể vừa được gỡ ở nơi khác.",
    closed_without_field: "Không lưu được: chọn một field trạng thái trước khi chọn cột đã đóng.",
    unknown: "Không lưu được quy tắc, hãy thử lại.",
  },
  denied: {
    shared_with_others:
      "Board này đã được cấp cho người khác hoặc có trong link mời còn hiệu lực, nên chỉ admin sửa được quy tắc đóng. Nhờ admin sửa nếu cần đổi cột đã đóng.",
    not_adder: "Bạn không phải người thêm board này nên không sửa được quy tắc đóng. Nhờ admin sửa nếu cần đổi cột đã đóng.",
    config_project: {
      admin:
        "Board này khai báo trong file cấu hình của app (config.json) nên không sửa quy tắc đóng ở đây được. Sửa statusField, closedStatuses của board trong file rồi khởi động lại app; app đọc lại quy tắc khi khởi động.",
      member: "Board này do admin khai báo trong cấu hình của app nên chỉ admin sửa được quy tắc đóng.",
    } satisfies Record<CopyRole, string>,
  },
  gone: "Board này không còn trong danh sách đang theo dõi, có thể vừa được gỡ ở nơi khác.",
  savedChanged: "Đã lưu quy tắc đóng.",
  savedSame: "Quy tắc không đổi.",
  savedApply: "Backlog, Inbox và việc dịch, báo đổi theo quy tắc mới sau lần quét board kế tiếp (vài giây tới vài phút).",
} as const;
