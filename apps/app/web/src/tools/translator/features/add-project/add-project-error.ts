import { githubReasonHint } from "../../shared/github-hint.ts";
import type { WizardError } from "./api.ts";

/** Copy lỗi của wizard (chốt ở GATE 2, spec 013b). `hint` có thể chứa `mã` giữa hai backtick (render bằng `RichText`). */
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
}

const UNKNOWN_HINT = "Lỗi không rõ. Thử lại; nếu vẫn lỗi, xem log của app.";
const PROJECTS_V2_UNSUPPORTED = "Máy chủ GitHub không hỗ trợ Projects v2. Hỏi quản trị viên GHES về phiên bản máy chủ.";

const trackedTitle = (seq: number | undefined): string => (seq === undefined ? "Project này đã được theo dõi." : `Project này đã được theo dõi (#${seq}).`);

/** Lỗi ở bước Project (`wizard-project-error`). */
export function inspectErrorCopy(error: WizardError, ctx: ErrorContext): ErrorCopy {
  const { host } = ctx;
  switch (error.code) {
    case "invalid_url":
      return { title: "Không đọc được URL.", hint: `Dán URL đầy đủ của project, dạng \`https://${host}/orgs/<org>/projects/<số>\`.`, backlogSeq: null };
    case "wrong_host":
      return {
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
        hint: error.source === "config" ? "Project được khai báo trong `config.json`." : "Project đã được thêm trong app.",
        backlogSeq: error.seq ?? null,
      };
    case "project_not_found":
      return {
        title: "Không tìm thấy project.",
        hint: `Project không tồn tại, hoặc tài khoản \`gh\` ${ctx.login !== null ? `(${ctx.login})` : "đang dùng"} không có quyền xem project này. Kiểm tra số project trong URL.`,
        backlogSeq: null,
      };
    case "github_failed":
      return {
        title: "Không đọc được project từ GitHub.",
        hint: error.reason === "projects_v2_unsupported" ? PROJECTS_V2_UNSUPPORTED : githubReasonHint(error.reason, host),
        backlogSeq: null,
      };
    default:
      return { title: "Không kiểm được project.", hint: UNKNOWN_HINT, backlogSeq: null };
  }
}

/** Lỗi ở bước Xác nhận (`wizard-add-error`). */
export function addErrorCopy(error: WizardError): ErrorCopy {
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
    default:
      return { title, hint: UNKNOWN_HINT, backlogSeq: null };
  }
}
