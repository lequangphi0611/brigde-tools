import { githubReasonHint, githubReasonHintMember, MEMBER_UNKNOWN_HINT, type CopyRole } from "../../shared/github-hint.ts";
import { ownersText } from "../../shared/member-owners.ts";
import type { WizardError } from "./api.ts";

/**
 * Copy lỗi của wizard (chốt ở GATE 2, spec 013b; 118 UI-5, UI-6 thêm hai mã mới và biến thể member). `hint` có thể chứa `mã` giữa hai
 * backtick (render bằng `RichText`); copy member không có dấu huyền, lệnh vận hành, biến môi trường hay "xem log của app".
 */
export interface ErrorCopy {
  readonly title: string;
  readonly hint: string;
  /** Có thì hiện link "Mở Backlog của project này" tới `/backlog?project=<seq>`. */
  readonly backlogSeq: number | null;
}

export interface ErrorContext {
  /** `environment.ghHost`, hoặc host đọc từ URL người dùng nhập, hoặc "GH_HOST". */
  readonly host: string;
  /** Tài khoản `gh` đang dùng (từ lần kiểm môi trường); null = chưa biết. */
  readonly login: string | null;
  /** (118) Danh sách owner admin cho phép member thêm board; null = chưa tải hoặc lỗi tải. */
  readonly owners: readonly string[] | null;
}

const UNKNOWN_HINT = "Lỗi không rõ. Thử lại; nếu vẫn lỗi, xem log của app.";
const PROJECTS_V2_UNSUPPORTED = "Máy chủ GitHub không hỗ trợ Projects v2. Hỏi quản trị viên GHES về phiên bản máy chủ.";
const PROJECTS_V2_UNSUPPORTED_MEMBER = "Máy chủ GitHub của app không hỗ trợ Projects v2. Báo admin.";

const trackedTitle = (seq: number | undefined): string => (seq === undefined ? "Project này đã được theo dõi." : `Project này đã được theo dõi (#${seq}).`);

/** (118 UI-5) `owner_not_allowed` ở bước Project: một bộ copy cho mọi vai trò, gợi ý theo danh sách owner đã tải. */
function ownerNotAllowedHint(owners: readonly string[] | null): string {
  if (owners === null) return "Nhờ admin thêm owner của board này vào danh sách cho phép.";
  if (owners.length === 0) return "Admin chưa cho phép member thêm board nào. Nhờ admin nếu cần thêm board này.";
  return `Bạn chỉ thêm được board của: ${ownersText(owners)}. Muốn thêm board của owner khác, nhờ admin thêm owner đó vào danh sách cho phép.`;
}

/** Lỗi ở bước Project (`wizard-project-error`). `role` chọn biến thể (118): admin giữ đúng copy 013b. */
export function inspectErrorCopy(error: WizardError, ctx: ErrorContext, role: CopyRole): ErrorCopy {
  const { host } = ctx;
  const member = role === "member";
  switch (error.code) {
    case "invalid_url":
      return member
        ? { title: "Không đọc được URL.", hint: "Dán URL đầy đủ của project, dạng https://<máy chủ GitHub>/orgs/<org>/projects/<số>.", backlogSeq: null }
        : { title: "Không đọc được URL.", hint: `Dán URL đầy đủ của project, dạng \`https://${host}/orgs/<org>/projects/<số>\`.`, backlogSeq: null };
    case "wrong_host":
      return member
        ? {
            title: "URL không thuộc máy chủ GitHub app đang theo dõi.",
            hint: "App chỉ theo dõi board trên máy chủ GitHub đã cấu hình cho app. Kiểm tra lại tên máy chủ trong URL.",
            backlogSeq: null,
          }
        : {
            title: `URL không thuộc máy chủ GitHub app đang dùng (${host}).`,
            hint: "Máy chủ đặt bằng biến môi trường `GH_HOST` khi chạy app. Kiểm tra lại tên máy chủ trong URL.",
            backlogSeq: null,
          };
    case "not_project_url":
      return {
        title: "Đây không phải URL của một project.",
        hint: "URL project có dạng `…/orgs/<org>/projects/<số>` hoặc `…/users/<user>/projects/<số>`. URL issue, repo hay project cấp repo không dùng được.",
        backlogSeq: null,
      };
    case "already_tracked":
      return {
        title: trackedTitle(error.seq),
        hint:
          error.source === "config"
            ? member
              ? "Project do admin khai báo trong cấu hình của app."
              : "Project được khai báo trong `config.json`."
            : "Project đã được thêm trong app.",
        backlogSeq: error.seq ?? null,
      };
    case "project_not_found":
      return member
        ? {
            title: "Không tìm thấy project.",
            hint: "Project không tồn tại, hoặc tài khoản GitHub của app không có quyền xem project này. Kiểm tra số project trong URL; nếu đúng, báo admin.",
            backlogSeq: null,
          }
        : {
            title: "Không tìm thấy project.",
            hint: `Project không tồn tại, hoặc tài khoản \`gh\` ${ctx.login !== null ? `(${ctx.login})` : "đang dùng"} không có quyền xem project này. Kiểm tra số project trong URL.`,
            backlogSeq: null,
          };
    case "github_failed":
      return member
        ? {
            title: "App không đọc được project từ GitHub.",
            hint: error.reason === "projects_v2_unsupported" ? PROJECTS_V2_UNSUPPORTED_MEMBER : githubReasonHintMember(error.reason),
            backlogSeq: null,
          }
        : {
            title: "Không đọc được project từ GitHub.",
            hint: error.reason === "projects_v2_unsupported" ? PROJECTS_V2_UNSUPPORTED : githubReasonHint(error.reason, host),
            backlogSeq: null,
          };
    case "owner_not_allowed":
      return { title: "Board này không thuộc owner admin cho phép.", hint: ownerNotAllowedHint(ctx.owners), backlogSeq: null };
    case "tracked_not_granted":
      return { title: "Board này đã được theo dõi trong app.", hint: "Bạn chưa được cấp quyền xem board này. Nhờ admin cấp quyền xem cho bạn.", backlogSeq: null };
    default:
      return { title: "Không kiểm được project.", hint: member ? MEMBER_UNKNOWN_HINT : UNKNOWN_HINT, backlogSeq: null };
  }
}

/** Lỗi ở bước Xác nhận (`wizard-add-error`). `role` chỉ đổi câu lỗi không rõ (118 UI-6); các mã của 118, 119 một bộ copy cho mọi vai trò. */
export function addErrorCopy(error: WizardError, role: CopyRole): ErrorCopy {
  const title = "Không thêm được project.";
  switch (error.code) {
    case "already_tracked":
      return { title: trackedTitle(error.seq), hint: "Có thể project vừa được thêm ở tab khác.", backlogSeq: error.seq ?? null };
    case "invalid_url":
    case "wrong_host":
    case "not_project_url":
      return { title, hint: "URL không còn hợp lệ. Quay lại bước Project và kiểm tra lại.", backlogSeq: null };
    case "closed_without_field":
      return { title, hint: "Đã chọn cột đóng nhưng chưa chọn field. Quay lại bước Cột đã đóng.", backlogSeq: null };
    case "owner_not_allowed":
      return {
        title,
        hint: "Owner của board không còn trong danh sách admin cho phép (danh sách vừa đổi sau lúc kiểm). Nhờ admin thêm lại owner nếu cần.",
        backlogSeq: null,
      };
    case "tracked_not_granted":
      return {
        title,
        hint: "Board vừa được người khác thêm vào app và bạn chưa được cấp quyền xem. Nhờ admin cấp quyền xem board này cho bạn.",
        backlogSeq: null,
      };
    case "self_grantable":
      // (119 UI-2) Đua: board vừa được người khác thêm, không hạn chế; nút tự cấp nằm ở `actions` của hộp (ConfirmStep).
      return {
        title,
        hint: "Board vừa được người khác thêm vào app nên không cần thêm nữa. Bạn tự mở được quyền xem board này mà không cần nhờ admin.",
        backlogSeq: null,
      };
    default:
      return { title, hint: role === "member" ? MEMBER_UNKNOWN_HINT : UNKNOWN_HINT, backlogSeq: null };
  }
}
