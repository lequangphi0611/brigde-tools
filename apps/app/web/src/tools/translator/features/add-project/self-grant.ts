import type { SelfGrantErrorCode } from "./api.ts";

export type { SelfGrantErrorCode } from "./api.ts";

/**
 * Tự cấp quyền xem board đã theo dõi (119 UI-1…UI-3): copy và logic thuần của khối `wizard-self-grant` (bước Project) và nhánh đua ở
 * bước Xác nhận. Chỉ member gặp (admin không bao giờ nhận `self_grantable`, D-3) nên một bộ copy; không lệnh vận hành, không `config.json`,
 * không chữ "hạn chế" (Câu 8).
 */
export const selfGrantCopy = {
  title: (name: string | null): string => (name === null ? "Board này đã được theo dõi trong app." : `Board “${name}” đã được theo dõi trong app.`),
  body1:
    "Bạn chưa được cấp quyền xem board này nhưng tự mở được, không cần nhờ admin: bấm Xem board này, board vào danh sách board của bạn và Backlog của board mở ngay.",
  body2: "Admin thấy tên bạn và thời điểm bạn tự mở trên màn project.",
  button: "Xem board này",
  pending: "Đang mở…",
  backlogLink: "Mở Backlog của project này",
} as const;

const PROJECT_PATH = /^\/(?:orgs|users)\/([^/]+)\/projects\/(\d+)(?:\/|$)/;

/** Tên board trong khối: `title` của thân 409; rỗng/null → `owner/number` đọc từ URL đã kiểm; không đọc được → null. */
export function selfGrantName(title: string | null | undefined, url: string): string | null {
  if (typeof title === "string" && title.trim() !== "") return title;
  try {
    const m = PROJECT_PATH.exec(new URL(url.trim()).pathname);
    return m !== null ? `${decodeURIComponent(m[1]!)}/${m[2]}` : null;
  } catch {
    return null;
  }
}

/** Dòng `role="status"` của bước Project khi kết quả kiểm là `self_grantable`. */
export const selfGrantStatusLine = (granting: boolean): string => (granting ? "Đang mở quyền xem…" : "Board đã có trong app, bạn tự mở được quyền xem.");

export type SelfGrantBlockState = "ready" | "granting" | "error";

/** `data-state` của `wizard-self-grant`: đang gửi thắng lỗi cũ (lỗi mất khi bấm lại). */
export function selfGrantBlockState(pending: boolean, error: SelfGrantErrorCode | null): SelfGrantBlockState {
  if (pending) return "granting";
  return error !== null ? "error" : "ready";
}

export interface SelfGrantErrorCopy {
  readonly text: string;
  /** Còn nút "Xem board này" sau lỗi (chỉ `unknown`, GATE 2 điểm 7). */
  readonly keepButton: boolean;
  /** Có link "Mở Backlog của project này" (`wizard-self-grant-link`, chỉ `already_tracked`). */
  readonly backlogLink: boolean;
}

/** Câu của `wizard-self-grant-error` theo mã (UI-3); `step` chỉ đổi câu `not_tracked`. */
export function selfGrantErrorCopy(code: SelfGrantErrorCode, step: "project" | "confirm"): SelfGrantErrorCopy {
  const end = { keepButton: false, backlogLink: false };
  switch (code) {
    case "tracked_not_granted":
      return {
        text: "Không mở được quyền xem: admin vừa đổi cài đặt của board này. Bạn chưa được cấp quyền xem board này. Nhờ admin cấp quyền xem cho bạn.",
        ...end,
      };
    case "owner_not_allowed":
      return { text: "Không mở được quyền xem: owner của board vừa bị bỏ khỏi danh sách admin cho phép. Nhờ admin cấp quyền xem board này cho bạn.", ...end };
    case "not_tracked":
      return {
        text:
          step === "project"
            ? "Không mở được quyền xem: board vừa bị gỡ khỏi app. Bấm Kiểm tra lại nếu muốn thêm board này như board mới."
            : "Không mở được quyền xem: board vừa bị gỡ khỏi app. Bấm Thêm project nếu muốn thêm board này như board mới.",
        ...end,
      };
    case "already_tracked":
      return { text: "Bạn đã được cấp quyền xem board này.", keepButton: false, backlogLink: true };
    default:
      return { text: "Không mở được quyền xem. Lỗi không rõ. Thử lại; nếu vẫn lỗi, báo admin.", keepButton: true, backlogLink: false };
  }
}
