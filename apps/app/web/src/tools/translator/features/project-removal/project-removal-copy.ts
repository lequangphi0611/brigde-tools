import type { CopyRole } from "../../shared/github-hint.ts";

/**
 * Copy hộp xác nhận gỡ board (120a UI-3, UI-6), nguyên văn spec. Biến thể theo vai trò (`copyRoleOf(useIsAdmin())`): copy member không
 * có `config.json`, lệnh vận hành, số member hay link mời có board.
 */
export const removalCopy = {
  title: (name: string): string => `Gỡ board ${name}?`,
  deniedTitle: (name: string): string => `Không gỡ được board ${name}`,
  goneTitle: "Board không còn được theo dõi",
  loading: "Đang tính số issue sẽ xoá…",
  loadErrorTitle: "Không tải được số liệu của board",
  loadErrorBody: "Kiểm tra app còn chạy rồi thử lại.",
  retry: "Thử lại",
  readyBody: {
    admin:
      "App thôi theo dõi board và xoá dữ liệu của các issue chỉ có trên board này. Member được cấp board mất quyền xem; link mời có board này không cấp board này nữa.",
    member: "App thôi theo dõi board và xoá dữ liệu của các issue chỉ có trên board này.",
  } satisfies Record<CopyRole, string>,
  purge: (n: number): string =>
    n > 0
      ? `Xoá ${n} issue chỉ có trên board này, cùng bản dịch, trạng thái đã đọc, Quan tâm, Ghim; job dịch của các issue này bị huỷ.`
      : "Không issue nào bị xoá.",
  keep: (n: number): string => (n > 0 ? `Giữ ${n} issue còn trên board khác, chỉ bỏ khỏi board này.` : "Không issue nào còn trên board khác."),
  /** `names` (228, mở từ trang Dữ liệu): chỉ nêu khi khớp đúng số của xem trước. */
  members: (n: number, names: readonly string[] = []): string =>
    n > 0 ? `${n} member mất quyền xem board này${names.length === n ? `: ${names.join(", ")}` : ""}.` : "Chưa member nào được cấp board này.",
  irreversibleTitle: "Không hoàn tác được",
  irreversibleBody:
    "Dữ liệu đã xoá không lấy lại được. Thêm lại board sau này thì app lấy mốc như board mới: issue cũ không được báo hay tự dịch lại.",
  /** Đoạn riêng trong khung "Không hoàn tác được", chỉ admin (018: member không tạm dừng được). */
  pauseHint: "Chỉ muốn app thôi tốn lượt dịch thì dùng Tạm dừng quét.",
  denied: {
    shared_with_others:
      "Board này đã được cấp cho người khác hoặc có trong link mời còn hiệu lực, nên chỉ admin gỡ được. Nhờ admin gỡ nếu không cần board nữa.",
    not_adder: "Bạn không phải người thêm board này nên không gỡ được. Nhờ admin gỡ nếu không cần board nữa.",
    config_project: {
      admin:
        "Board này khai báo trong file cấu hình của app (config.json) nên không gỡ ở đây được. Bỏ board khỏi file thì app thôi theo dõi từ lần khởi động sau; dữ liệu đã tải không bị xoá.",
      member: "Board này do admin khai báo trong cấu hình của app nên chỉ admin gỡ được.",
    } satisfies Record<CopyRole, string>,
  },
  gone: "Board này không còn trong danh sách đang theo dõi, có thể vừa được gỡ ở nơi khác.",
  submit: "Gỡ board",
  submitting: "Đang gỡ…",
  cancel: "Huỷ",
  close: "Đóng",
  errors: {
    shared_with_others: "Không gỡ được: board vừa được cấp cho người khác hoặc thêm vào link mời còn hiệu lực. Nhờ admin gỡ.",
    not_adder: "Không gỡ được: bạn không phải người thêm board này. Nhờ admin gỡ nếu không cần board nữa.",
    config_project: {
      admin: "Không gỡ được: board này khai báo trong config.json, chỉ gỡ được bằng cách bỏ khỏi file.",
      member: "Không gỡ được: board này do admin khai báo trong cấu hình của app.",
    } satisfies Record<CopyRole, string>,
    project_not_found: "Board không còn trong danh sách đang theo dõi, có thể vừa được gỡ ở nơi khác.",
    unknown: "Không gỡ được board, hãy thử lại.",
  },
  /** Nút ở đầu Backlog của member là người thêm (UI-6). */
  backlogButton: "Gỡ board",
} as const;
