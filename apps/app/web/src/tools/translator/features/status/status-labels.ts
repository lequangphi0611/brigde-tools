import type { ClaudeCliCheckDto, EnvironmentDto, GitHubCheckDto, PollProjectDto, PollStatusDto, StatusDto } from "./api.ts";

/** Nhãn, câu lỗi và gợi ý của trang tình trạng (copy chốt ở GATE 2, spec 009 mục UI). Chuỗi có thể chứa `mã` giữa hai dấu backtick. */

export type BlockState = "unknown" | "ok" | "fail";
export type BadgeTone = "neutral" | "ok" | "failed" | "warning";

export interface BlockBadge {
  readonly tone: BadgeTone;
  readonly label: string;
}

/** Gợi ý: một câu (tuỳ chọn) và một lệnh để chép (tuỳ chọn). */
export interface Hint {
  readonly text: string | null;
  readonly command: string | null;
}

export interface ProblemText {
  readonly sentence: string;
  readonly hint: Hint;
}

export interface CodeSegment {
  readonly text: string;
  readonly code: boolean;
}

const RECHECK = "bấm “Kiểm lại”";
const PROCESS_FAILED_HINT = "Bấm “Kiểm lại”; nếu vẫn lỗi, chạy `pnpm diagnose` để kiểm tra.";
const RUN_THEN_RECHECK = "Chạy lệnh này trong terminal rồi bấm “Kiểm lại”:";

/** Tách chuỗi theo cặp backtick thành đoạn thường / đoạn mã (thuần; backtick lẻ thì giữ nguyên là chữ thường). */
export function splitCode(s: string): CodeSegment[] {
  const parts = s.split("`");
  if (parts.length % 2 === 0) return [{ text: s, code: false }];
  return parts.flatMap((text, i): CodeSegment[] => (text === "" ? [] : [{ text, code: i % 2 === 1 }]));
}

// ── GitHub ───────────────────────────────────────────────────────────────────

export function githubProblem(reason: string, host: string): ProblemText {
  const login = `gh auth login --hostname ${host}`;
  switch (reason) {
    case "not_authenticated":
      return { sentence: "`gh` chưa đăng nhập vào `GH_HOST`", hint: { text: RUN_THEN_RECHECK, command: login } };
    case "scope_missing":
      return { sentence: "Token thiếu quyền `read:project`", hint: { text: RUN_THEN_RECHECK, command: `gh auth refresh -s read:project --hostname ${host}` } };
    case "gh_not_found":
      return {
        sentence: "Không tìm thấy lệnh `gh`",
        hint: { text: "Cài GitHub CLI (cli.github.com), đăng nhập bằng lệnh dưới, rồi khởi động lại app: app chỉ đọc PATH lúc khởi động.", command: login },
      };
    case "network":
      return { sentence: "Không kết nối được `GH_HOST`", hint: { text: `Kiểm tra mạng, VPN hoặc proxy tới \`${host}\` rồi ${RECHECK}.`, command: null } };
    case "timeout":
      return {
        sentence: "`gh` phản hồi quá lâu",
        hint: { text: "Máy chủ GitHub có thể đang chậm. Thử lại sau ít phút; nếu vẫn vậy, kiểm tra mạng hoặc VPN.", command: null },
      };
    case "projects_v2_unsupported":
      return {
        sentence: "Máy chủ GitHub không hỗ trợ Projects v2",
        hint: { text: "App cần GitHub Enterprise Server có Projects v2. Hỏi quản trị viên GHES về phiên bản máy chủ.", command: null },
      };
    case "project_not_found":
      return {
        sentence: "Không tìm thấy project trên `GH_HOST`",
        hint: { text: "Kiểm tra owner và số project trong cấu hình của app, và tài khoản `gh` có quyền xem project.", command: null },
      };
    case "bad_output":
      return { sentence: "Không đọc được kết quả từ `gh`", hint: { text: PROCESS_FAILED_HINT, command: null } };
    default:
      return { sentence: "Lệnh `gh` bị lỗi", hint: { text: PROCESS_FAILED_HINT, command: null } };
  }
}

export function githubState(env: EnvironmentDto): BlockState {
  return env.github === null ? "unknown" : env.github.status === "ok" ? "ok" : "fail";
}

export function githubBadge(env: EnvironmentDto): BlockBadge {
  const check: GitHubCheckDto | null = env.github;
  if (check === null) return { tone: "neutral", label: env.state === "checking" ? "Đang kiểm…" : "Chưa kiểm" };
  return check.status === "ok" ? { tone: "ok", label: "Đã đăng nhập" } : { tone: "failed", label: "Lỗi" };
}

export const GITHUB_UNKNOWN_HINT = "Bấm “Kiểm lại” để kiểm `gh` trên máy này.";

// ── Claude CLI ───────────────────────────────────────────────────────────────

const FIELD_RULES: Readonly<Record<string, string>> = {
  command: "`command` phải là chuỗi không rỗng.",
  args: "`args` phải là mảng chuỗi (tối đa 50 phần tử).",
  timeoutSeconds: "`timeoutSeconds` phải là số nguyên từ 10 đến 1800.",
  concurrency: "`concurrency` phải là số nguyên từ 1 đến 4.",
  maxInputChars: "`maxInputChars` phải là số nguyên từ 100 đến 200000.",
  env: "`env` phải là object: tên biến (chữ, số, _) → chuỗi.",
};
const FIXED = "Sửa xong bấm “Kiểm lại”.";
const VERSION_HINT = "Mở terminal, chạy `command` + `args` trong file cấu hình kèm `--version`";

export function claudeProblem(check: Exclude<ClaudeCliCheckDto, { status: "ok" }>): ProblemText {
  if (check.status === "not_runnable") {
    switch (check.reason) {
      case "not_found":
        return { sentence: "Không chạy được lệnh trong cấu hình", hint: { text: `Không tìm thấy chương trình ở \`command\`. Kiểm tra đường dẫn trong file cấu hình. ${FIXED}`, command: null } };
      case "timeout":
        return { sentence: "Lệnh trong cấu hình chạy quá thời gian (30 giây)", hint: { text: `${VERSION_HINT} để xem lệnh có bị treo hay chờ nhập gì không.`, command: null } };
      default:
        return { sentence: "Lệnh trong cấu hình thoát với lỗi", hint: { text: `${VERSION_HINT} để xem thông báo lỗi.`, command: null } };
    }
  }
  switch (check.code) {
    case "config_missing":
      return {
        sentence: "Chưa có file cấu hình Claude CLI",
        hint: { text: "Chép `config/claude-cli.example.json` thành file ở đường dẫn bên dưới, sửa `command` cho đúng máy, rồi bấm “Kiểm lại”.", command: null },
      };
    case "config_not_json":
      return {
        sentence: "File cấu hình Claude CLI không phải JSON hợp lệ",
        hint: { text: `Mở file ở đường dẫn bên dưới và sửa lỗi cú pháp JSON (dấu phẩy thừa, thiếu ngoặc kép…). ${FIXED}`, command: null },
      };
    case "config_invalid": {
      if (check.field === undefined) return { sentence: "File cấu hình Claude CLI sai định dạng", hint: { text: `File phải là một object JSON. ${FIXED}`, command: null } };
      const rule = Object.hasOwn(FIELD_RULES, check.field) ? `${FIELD_RULES[check.field]} ` : "";
      return { sentence: `File cấu hình Claude CLI sai ở trường \`${check.field}\``, hint: { text: `${rule}${FIXED}`, command: null } };
    }
    case "forbidden_flag":
      return {
        sentence: "`args` chứa cờ không được phép",
        hint: {
          text: `App tự đặt các cờ khi dịch và chặn cờ cho model dùng tool. Xoá các cờ như \`-p\`, \`--tools\`, \`--output-format\`, \`--dangerously-skip-permissions\` khỏi \`args\`. ${FIXED}`,
          command: null,
        },
      };
    case "command_cmd_bat":
      return {
        sentence: "`command` không được là file .cmd hoặc .bat",
        hint: {
          text: `App không chạy qua shell. Trỏ \`command\` tới \`claude.exe\`, hoặc tới \`node\` và đặt đường dẫn \`cli.js\` của Claude Code ở đầu \`args\`. ${FIXED}`,
          command: null,
        },
      };
    default:
      return { sentence: "File cấu hình Claude CLI có vấn đề", hint: { text: FIXED, command: null } };
  }
}

export function claudeState(env: EnvironmentDto): BlockState {
  return env.claudeCli === null ? "unknown" : env.claudeCli.status === "ok" ? "ok" : "fail";
}

export function claudeBadge(env: EnvironmentDto): BlockBadge {
  const check = env.claudeCli;
  if (check === null) return { tone: "neutral", label: env.state === "checking" ? "Đang kiểm…" : "Chưa kiểm" };
  return check.status === "ok" ? { tone: "ok", label: "Chạy được" } : { tone: "failed", label: "Lỗi" };
}

export const CLAUDE_UNKNOWN_HINT = "Bấm “Kiểm lại” để kiểm file cấu hình và chạy thử `--version` (không gọi model, không tốn lượt dùng).";
export const CLAUDE_OK_NOTE = "Chỉ kiểm cấu hình và `--version`. Claude hết đăng nhập sẽ hiện ở “Lần gọi Claude cuối”.";

// ── Poll ─────────────────────────────────────────────────────────────────────

export type PollState = "idle" | "unknown" | "ok" | "fail" | "overdue";

/** Chưa có project (022) thắng mọi nhánh; vừa FAIL vừa trễ → hiện theo FAIL. */
export function pollState(poll: StatusDto["poll"]): PollState {
  if (!poll.configured) return "idle";
  if (poll.last === null) return "unknown";
  if (poll.last.status === "FAIL") return "fail";
  return poll.overdue ? "overdue" : "ok";
}

const POLL_RESULT: Readonly<Record<PollStatusDto, string>> = { BASELINE: "Lấy mốc", OK: "Thành công", PARTIAL: "Một phần", FAIL: "Lỗi" };
export const pollResultLabel = (status: PollStatusDto): string => POLL_RESULT[status];

export function pollBadge(poll: StatusDto["poll"]): BlockBadge {
  const state = pollState(poll);
  if (state === "idle") return { tone: "neutral", label: "Chưa có project" };
  if (state === "unknown") return { tone: "neutral", label: "Chưa poll" };
  if (state === "fail") return { tone: "failed", label: "Lỗi" };
  if (state === "overdue") return { tone: "warning", label: "Poll đang trễ" };
  return { tone: "ok", label: pollResultLabel(poll.last?.status ?? "OK") };
}

export function pollNote(status: PollStatusDto): string | null {
  if (status === "BASELINE") return "Lần đầu chỉ ghi mốc thời gian, không báo issue cũ.";
  if (status === "PARTIAL") return "Một số issue chưa lấy được chi tiết; chu kỳ sau sẽ thử lại.";
  return null;
}

export function pollFailSentence(reason: string | undefined, host: string): string {
  if (reason === undefined) return "Chu kỳ cuối lỗi";
  if (reason.startsWith("github:")) return `Chu kỳ cuối lỗi: ${githubProblem(reason.slice("github:".length), host).sentence}`;
  if (reason === "storage") return "Chu kỳ cuối lỗi: Lỗi ghi cơ sở dữ liệu của app";
  if (reason === "internal") return "Chu kỳ cuối lỗi: Lỗi nội bộ của app";
  return "Chu kỳ cuối lỗi";
}

export function pollReasonLine(reason: string): string {
  const github = reason.startsWith("github:") ? "; xem gợi ý ở khối GitHub và bấm “Kiểm lại”" : "";
  return `Mã lỗi \`${reason}\`. App tự thử lại ở chu kỳ sau${github}.`;
}

export const pollIntervalLabel = (min: number): string => `${min} phút`;
export const overdueTitle = (intervalMin: number): string => `Không có chu kỳ mới trong hơn ${3 * intervalMin} phút`;
export const overdueBody = (intervalMin: number): string =>
  `Gấp 3 lần chu kỳ ${intervalMin} phút. App có thể bị treo, hoặc máy vừa thức dậy sau khi ngủ. Nếu không tự hết, khởi động lại app.`;

// ── Danh sách project trong khối Poll (013a) ───────────────────────────────

/** Chỉ liệt kê từng project khi có từ 2 project (một project: khối giữ nguyên như 009/022). */
export const showPollProjects = (poll: StatusDto["poll"]): boolean => poll.configured && poll.projects.length >= 2;

/** Tên hiển thị: `title` nguyên văn; chưa biết (null hoặc rỗng) → `owner/number`. */
export const projectDisplayName = (p: PollProjectDto): string => (p.title !== null && p.title.trim() !== "" ? p.title : projectRef(p));

export const projectRef = (p: Pick<PollProjectDto, "owner" | "number">): string => `${p.owner}/${p.number}`;

/** Số hiệu để tra với `[poll] … project=<seq>` trong log. */
export const projectSeqLabel = (seq: number): string => `#${seq}`;

export const PROJECT_NEVER_POLLED = "Chưa poll";
export const POLL_PROJECTS_LABEL = "Project";

// ── Hàng đợi + lần gọi Claude cuối ───────────────────────────────────────────

interface ReasonText {
  readonly label: string;
  readonly hint: string;
}

const QUEUE_REASONS: Readonly<Record<string, ReasonText>> = {
  not_configured: { label: "Claude CLI chưa được cấu hình", hint: "Xem khối Claude CLI." },
  input_too_large: { label: "Nội dung quá dài", hint: "Tăng `maxInputChars` trong file cấu hình Claude CLI nếu cần dịch issue dài." },
  timeout: { label: "Quá thời gian", hint: "Tăng `timeoutSeconds` trong file cấu hình Claude CLI nếu lặp lại." },
  process_failed: { label: "Claude CLI lỗi", hint: "Chạy thử `claude` trong terminal: có thể cần đăng nhập lại." },
  bad_output: { label: "Kết quả dịch không hợp lệ", hint: "Thường tự hết khi dịch lại." },
  internal: { label: "Lỗi nội bộ", hint: "Xem file log của app." },
};
const REASON_ORDER = Object.keys(QUEUE_REASONS);

export const queueReasonLabel = (code: string): string => (Object.hasOwn(QUEUE_REASONS, code) ? QUEUE_REASONS[code]!.label : "Lỗi không rõ");
export const queueReasonHint = (code: string): string => (Object.hasOwn(QUEUE_REASONS, code) ? QUEUE_REASONS[code]!.hint : "");

export interface QueueReasonRow {
  readonly code: string;
  readonly count: number;
}

/** Hàng "job lỗi theo nguyên nhân": mã đã biết theo thứ tự cố định, mã lạ xếp sau theo bảng chữ cái; bỏ mã có số ≤ 0. */
export function queueReasonRows(failedByReason: Readonly<Record<string, number>>): QueueReasonRow[] {
  const codes = Object.keys(failedByReason).filter((c) => (failedByReason[c] ?? 0) > 0);
  const known = REASON_ORDER.filter((c) => codes.includes(c));
  const unknown = codes.filter((c) => !REASON_ORDER.includes(c)).sort();
  return [...known, ...unknown].map((code) => ({ code, count: failedByReason[code] ?? 0 }));
}

export const QUEUE_FAILED_FOOTER = "Mở từng issue và bấm “Dịch lại” để thử lại.";

export type EngineState = "unknown" | "ok" | "fail";

/** `input_too_large` là lỗi của một issue, Claude CLI vẫn chạy: `ok` (huy hiệu trung tính). */
export function engineState(run: StatusDto["lastEngineRun"]): EngineState {
  if (run === null) return "unknown";
  return run.outcome === "ok" || run.outcome === "input_too_large" ? "ok" : "fail";
}

export function engineBadge(run: StatusDto["lastEngineRun"]): BlockBadge {
  if (run === null) return { tone: "neutral", label: "Chưa gọi" };
  if (run.outcome === "ok") return { tone: "ok", label: "Thành công" };
  if (run.outcome === "input_too_large") return { tone: "neutral", label: "Nội dung quá dài" };
  return { tone: "failed", label: "Lỗi" };
}

/** Câu mô tả lần gọi cuối (không gồm giờ: giờ render bằng `<time>`). */
export function engineLead(outcome: string): string {
  if (outcome === "ok") return "";
  return `${queueReasonLabel(outcome)} · mã \`${outcome}\``;
}

export function engineNote(outcome: string): string {
  if (outcome === "input_too_large") return "Lỗi của một issue, Claude CLI vẫn chạy bình thường.";
  return `Job tự thử lại theo lịch. ${queueReasonHint(outcome)}`.trim();
}
