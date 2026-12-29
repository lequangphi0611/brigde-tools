/**
 * Hợp đồng tín hiệu đã che (201, ADR-0081): thứ duy nhất ra khỏi lõi đọc session. Không trường nào mang chữ thô của transcript.
 * Đổi nghĩa hay bỏ trường thì tăng `SIGNAL_VERSION`; bên nhận từ chối phiên bản lạ, nhưng phải chịu được mã lạ trong các union bên dưới.
 */
export const SIGNAL_VERSION = 2;

/** Trích đoạn prompt đã che và cắt ngắn. Chỉ `maskPrompt` tạo được; đọc lại từ file thì phải kiểm và che lại. */
export type MaskedText = string & { readonly __masked: "MaskedText" };
/** Mã băm của tên thư mục dự án: đủ để đếm dự án và theo dõi qua nhiều lần quét. Không gửi AI, không dùng để loại trừ dự án. */
export type ProjectCode = string & { readonly __project: "ProjectCode" };

export type ShellName = "bash" | "powershell";

export type ShellErrorKind =
  | "env_missing"
  | "shell_syntax"
  | "command_not_found"
  | "module_not_found"
  | "wrong_directory"
  | "port_in_use"
  | "network"
  | "timeout"
  | "permission_denied"
  | "path_not_found"
  /** Git từ chối vì trạng thái repo: không có gì để commit, xung đột, push bị từ chối. */
  | "git_state"
  /** Gõ sai cờ, tham số hay lệnh con. */
  | "bad_usage"
  /** Máy chủ trả mã 4xx, 5xx. */
  | "http_error"
  /** Script viết tại chỗ bị lỗi (Traceback, SyntaxError…). */
  | "script_error"
  | "unclassified";

/**
 * `shell_unset`: shell báo biến chưa đặt; `program_reported`: chương trình báo thiếu biến. `wrong_dialect`: cú pháp của shell khác;
 * `quoting`: nháy hay ngoặc không khớp; `heredoc`: khối nhập nhiều dòng không đóng.
 */
export type ShellErrorDetail = "shell_unset" | "program_reported" | "wrong_dialect" | "quoting" | "heredoc" | "other";

/** Một lần vướng. */
export interface FrictionSignal {
  readonly project: ProjectCode;
  /** Id session (uuid) hoặc mã băm khi không đúng dạng. Không gửi AI. */
  readonly session: string;
  /** ISO UTC; `null` khi dòng không ghi giờ. */
  readonly at: string | null;
}

export interface ShellErrorSignal extends FrictionSignal {
  /** Nhãn trong danh sách biết trước (vd `pnpm install`), `multi` khi nhiều lệnh nối nhau, ngoài ra `other`. */
  readonly command: string;
  /** `null`: hook chạy lệnh thay cho Claude nên không có dòng mã thoát. */
  readonly exitCode: number | null;
}

/** Lệnh không được chạy theo ý Claude. */
export interface RefusedCallSignal extends FrictionSignal {
  readonly command: string;
}

export interface PromptSignal extends FrictionSignal {
  /** `null`: còn nghi có bí mật nên giữ lại. */
  readonly excerpt: MaskedText | null;
}

interface PatternBase {
  /** Chỉ dùng trong một báo cáo. */
  readonly id: string;
  /** Số session khác nhau. */
  readonly sessions: number;
}

/** Chỗ vướng loại lỗi shell. Khoá bền qua nhiều lần quét: `(error, detail, subject, shell, command)`. */
export interface ShellErrorPattern extends PatternBase {
  readonly kind: "shell_error";
  readonly error: ShellErrorKind;
  readonly detail: ShellErrorDetail | null;
  /** Tên biến hoặc tên chương trình thiếu; `other` khi tên không được phép giữ; `null` khi loại này không có tên. */
  readonly subject: string | null;
  readonly shell: ShellName;
  /** `null` khi khoá không gồm lệnh. */
  readonly command: string | null;
  /** Đủ cụ thể để tính là một mẫu. */
  readonly countable: boolean;
  readonly signals: readonly ShellErrorSignal[];
}

/** Chỗ vướng loại prompt lặp. */
export interface RepeatedPromptPattern extends PatternBase {
  readonly kind: "repeated_prompt";
  /** Prompt do script gửi qua SDK hay `claude -p`, không phải người gõ. */
  readonly viaSdk: boolean;
  readonly signals: readonly PromptSignal[];
}

/** `hook`: hook chặn thật (đã tách khỏi hook chạy lệnh hộ); `permission`: cần duyệt hoặc bị từ chối quyền; `invalid_input`: tham số tool sai. */
export type RefusedBy = "hook" | "permission" | "invalid_input";
export type RefusedDetail = "missing" | "unexpected" | "wrong_type" | "rejected";

/**
 * Chỗ vướng loại lệnh bị từ chối: chỉ để **đếm** ở MVP, không tính vào G1; đề xuất về quyền và hook là giai đoạn sau. Nhóm của hook gom
 * theo câu hook trả về, mà câu đó không nằm ở đây, nên chưa có khoá bền (như nhóm prompt).
 */
export interface RefusedCallPattern extends PatternBase {
  readonly kind: "refused_call";
  readonly by: RefusedBy;
  /** Chỉ có ở `invalid_input`. */
  readonly detail: RefusedDetail | null;
  readonly shell: ShellName;
  /** `null` khi nhóm không theo lệnh. */
  readonly command: string | null;
  readonly countable: boolean;
  readonly signals: readonly RefusedCallSignal[];
}

export type FrictionPattern = ShellErrorPattern | RepeatedPromptPattern | RefusedCallPattern;

/** Số lệnh shell theo ngày, dự án, shell: mẫu số để so trước và sau. */
export interface ShellCommandCount {
  /** `YYYY-MM-DD` UTC; `null` khi dòng không ghi giờ. */
  readonly day: string | null;
  readonly project: ProjectCode;
  readonly shell: ShellName;
  readonly count: number;
}

export interface SignalReport {
  readonly version: typeof SIGNAL_VERSION;
  /** Phiên bản của bộ lọc. Hai báo cáo khác `rulesVersion` thì không so số với nhau. */
  readonly rulesVersion: number;
  readonly owner: "admin";
  readonly shellCommands: readonly ShellCommandCount[];
  readonly patterns: readonly FrictionPattern[];
}

/** Băm FNV-1a hai lượt, 16 ký tự hex. Để nhận ra "cùng một thứ", không phải để giữ bí mật: đoán được tên thì kiểm được. */
export function codeOf(text: string): string {
  const run = (seed: number): string => {
    let h = seed;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    return (h >>> 0).toString(16).padStart(8, "0");
  };
  return run(0x811c9dc5) + run(0x1b873593);
}

export const projectCode = (project: string): ProjectCode => codeOf(project) as ProjectCode;
