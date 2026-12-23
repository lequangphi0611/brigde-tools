import type { AiApiCheckDto, AiProviderDto, ClaudeCliCheckDto, EnvironmentDto, GitHubCheckDto, PollProjectDto, PollStatusDto, StatusDto } from "./api.ts";
import { errorHint } from "../../shared/error-hint.ts";

/** Nhãn, câu lỗi và gợi ý của trang tình trạng (copy chốt ở GATE 2, spec 009 mục UI). Chuỗi có thể chứa `mã` giữa hai dấu backtick. */

export type BlockState = "unknown" | "ok" | "fail";
export type BadgeTone = "neutral" | "ok" | "failed" | "warning";

export interface BlockBadge {
  readonly tone: BadgeTone;
  readonly label: string;
}

/**
 * Gợi ý: một câu (tuỳ chọn), một dòng link "Mở Cài đặt AI" (tuỳ chọn, 072), một câu dẫn lệnh (tuỳ chọn, 072) và một lệnh để
 * chép (tuỳ chọn). Thứ tự hiển thị đúng thứ tự trường.
 */
export interface Hint {
  readonly text: string | null;
  readonly settingsLink?: boolean;
  readonly commandLead?: string;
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

/**
 * Đang dịch qua API (072, GATE 2 mục 3): `claude` không chạy được chỉ là cảnh báo vàng "Không chạy được" (không là vấn đề);
 * cấu hình hỏng vẫn "Lỗi" (job API vẫn đọc file cấu hình).
 */
export function claudeBadge(env: EnvironmentDto): BlockBadge {
  const check = env.claudeCli;
  if (check === null) return { tone: "neutral", label: env.state === "checking" ? "Đang kiểm…" : "Chưa kiểm" };
  if (check.status === "ok") return { tone: "ok", label: "Chạy được" };
  if (check.status === "not_runnable" && claudeUnused(env)) return { tone: "warning", label: "Không chạy được" };
  return { tone: "failed", label: "Lỗi" };
}

/** Tông hộp lỗi của khối Claude CLI: vàng khi đang dịch qua API mà chỉ `not_runnable`. */
export function claudeProblemTone(env: EnvironmentDto): "failed" | "warning" {
  return env.claudeCli?.status === "not_runnable" && claudeUnused(env) ? "warning" : "failed";
}

/** Khối Claude CLI chỉ còn là phụ (ghi chú `status-claude-unused`) khi provider hiện tại là API. */
export const claudeUnused = (env: EnvironmentDto): boolean => env.aiProvider === "anthropic-api";

export const CLAUDE_UNKNOWN_HINT = "Bấm “Kiểm lại” để kiểm file cấu hình và chạy thử `--version` (không gọi model, không tốn lượt dùng).";
export const CLAUDE_OK_NOTE = "Chỉ kiểm cấu hình và `--version`. Claude hết đăng nhập sẽ hiện ở “Lần gọi model cuối”.";
export const CLAUDE_UNUSED_NOTE =
  "Không dùng để dịch lúc này: app đang dịch qua API (LiteLLM). Job API vẫn đọc `maxInputChars`, `timeoutSeconds`, `concurrency` trong file cấu hình này, nên chỉ lỗi file cấu hình mới ảnh hưởng việc dịch.";

// ── Cách gọi model + API (LiteLLM) (072) ─────────────────────────────────────

export const AI_PROVIDER_LINE_LABEL = "Cách gọi model khi dịch:";
const AI_PROVIDER_NAME: Readonly<Record<AiProviderDto, string>> = { "claude-cli": "Claude CLI", "anthropic-api": "API (LiteLLM)" };
export const aiProviderName = (p: AiProviderDto): string => AI_PROVIDER_NAME[p];
export const AI_SETTINGS_LINK = "Mở Cài đặt AI";
export const AI_API_TITLE = "API (LiteLLM)";

/** Có khối "API (LiteLLM)" khi provider hiện tại là API; lưới xếp lại theo đó (GATE 2 mục 2). */
export const showAiApi = (env: EnvironmentDto): boolean => env.aiProvider === "anthropic-api";

export type AiApiState = "never" | "checking" | "ok" | "fail";

/**
 * State khối API: có kết quả API của lần kiểm cuối (lần đó kiểm `anthropic-api`) thì theo kết quả, kể cả khi đang kiểm lại
 * (GATE 2 mục 4); chưa có kết quả mà đang kiểm → `checking`; còn lại `never`.
 */
export function aiApiState(env: EnvironmentDto): AiApiState {
  const api = aiApiResult(env);
  if (api !== null) return api.status === "ok" ? "ok" : "fail";
  return env.state === "checking" ? "checking" : "never";
}

/** Kết quả API dùng được cho provider hiện tại (null nếu lần kiểm cuối không kiểm API). */
export function aiApiResult(env: EnvironmentDto): AiApiCheckDto | null {
  return env.aiProvider === "anthropic-api" && env.aiCheckedProvider === "anthropic-api" ? env.aiApi : null;
}

export function aiApiBadge(state: AiApiState): BlockBadge {
  switch (state) {
    case "never":
      return { tone: "neutral", label: "Chưa kiểm" };
    case "checking":
      return { tone: "neutral", label: "Đang kiểm…" };
    case "ok":
      return { tone: "ok", label: "Kết nối được" };
    default:
      return { tone: "failed", label: "Lỗi" };
  }
}

/** Thuộc tính `data-*` của `section` khối API: `data-state` luôn có; các mã chỉ khi `fail` (spec 072, mục UI). */
export function aiApiData(env: EnvironmentDto): Readonly<Record<`data-${string}`, string>> {
  const state = aiApiState(env);
  const api = aiApiResult(env);
  if (state !== "fail" || api === null || api.status === "ok") return { "data-state": state };
  if (api.status === "not_configured") return { "data-state": state, "data-result": "not_configured", "data-reason": api.reason };
  if (api.result === "bad_response") return { "data-state": state, "data-result": api.result };
  if (api.result === "unreachable") return { "data-state": state, "data-result": api.result, "data-network": api.network };
  return { "data-state": state, "data-result": api.result, "data-http-status": String(api.httpStatus) };
}

export const AI_API_NEVER =
  "Chưa kiểm cho cách gọi này. Bấm “Kiểm lại” để gọi thử LiteLLM bằng base URL và key đã lưu (lấy danh sách model, không tốn token).";
export const AI_API_CHECKING = "Đang gọi thử LiteLLM bằng base URL và key đã lưu…";
export const AI_API_OK = "Lấy được danh sách model của LiteLLM bằng base URL và key đã lưu (không tốn token).";

export const AI_MODEL_WARNING: ProblemText = {
  sentence: "Model của key không có trong danh sách LiteLLM trả về",
  hint: {
    text: "Lần gọi model có thể bị từ chối (403). Kiểm tra tên model ở trang Cài đặt AI hoặc hỏi người quản lý LiteLLM về quyền của key. Alias có thể không có trong danh sách: nếu dịch vẫn chạy, “Lần gọi model cuối” sẽ báo Thành công.",
    settingsLink: true,
    command: null,
  },
};

const NOT_CONFIGURED_SENTENCE: Readonly<Record<string, string>> = {
  base_url_not_set: "Base URL của LiteLLM chưa được đặt",
  base_url_needs_reentry: "Base URL đã lưu không giải mã được, cần nhập lại",
  key_not_set: "Key của app chưa được lưu",
  key_needs_reentry: "Key đã lưu không giải mã được, cần nhập lại",
};

const NETWORK_FIRST: Readonly<Record<string, { readonly text: string; readonly env: boolean; readonly link: boolean }>> = {
  tls_untrusted: {
    text: "Chứng chỉ TLS không được tin cậy, thường do CA nội bộ của công ty. Đặt `NODE_EXTRA_CA_CERTS` trỏ tới file .pem của CA công ty, hoặc bật kho chứng chỉ hệ thống bằng `NODE_USE_SYSTEM_CA=1`.",
    env: true,
    link: false,
  },
  tls_hostname: { text: "Tên máy trong chứng chỉ TLS không khớp với base URL. Kiểm tra lại base URL ở trang Cài đặt AI.", env: false, link: true },
  tls_expired: { text: "Chứng chỉ TLS của LiteLLM đã hết hạn hoặc chưa có hiệu lực. Kiểm tra đồng hồ của máy, rồi báo người quản lý LiteLLM.", env: false, link: false },
  dns: { text: "Không tìm thấy tên máy trong base URL. Kiểm tra VPN và base URL.", env: false, link: false },
  refused: { text: "Máy chủ từ chối kết nối. Kiểm tra VPN, cổng trong base URL và LiteLLM còn chạy.", env: false, link: false },
  reset: { text: "Kết nối bị ngắt giữa chừng, thường do proxy hoặc tường lửa của công ty. Đặt `HTTPS_PROXY` và `NODE_USE_ENV_PROXY=1`.", env: true, link: false },
  timeout: {
    text: "LiteLLM không phản hồi kịp, thường do cần đi qua proxy. Đặt `HTTPS_PROXY` và `NODE_USE_ENV_PROXY=1`, hoặc thêm tên máy LiteLLM vào `NO_PROXY` nếu không cần proxy; kiểm tra cả VPN.",
    env: true,
    link: false,
  },
  network: {
    text: "Lỗi mạng không rõ loại. Kiểm tra VPN và các biến `NODE_EXTRA_CA_CERTS`, `NODE_USE_SYSTEM_CA`, `HTTPS_PROXY`, `NODE_USE_ENV_PROXY`, `NO_PROXY`.",
    env: true,
    link: false,
  },
};
const SETX = "Đặt biến ở mức user (`setx`), đăng xuất rồi đăng nhập lại, rồi khởi động lại app.";
const DIAGNOSE_LEAD =
  "Xem chi tiết, cả trong ngữ cảnh Task Scheduler mà app chạy nền: chạy lệnh dưới trong thư mục bản cài (dòng `ai-check` và `[sched] ai-check`).";
export const DIAGNOSE_SCHEDULER_COMMAND = "pnpm diagnose --scheduler --skip-claude";

/** Câu lỗi + gợi ý của khối API khi `fail` (copy chính xác, spec 072 mục UI). */
export function aiApiProblem(api: Exclude<AiApiCheckDto, { status: "ok" }>): ProblemText {
  if (api.status === "not_configured") {
    return {
      sentence: NOT_CONFIGURED_SENTENCE[api.reason] ?? "API (LiteLLM) chưa dùng được",
      hint: { text: "Job dịch đang chờ, không tính vào số lần thử. Sửa ở trang Cài đặt AI, hoặc chọn Claude CLI ở đó.", settingsLink: true, command: null },
    };
  }
  switch (api.result) {
    case "key_rejected":
      return {
        sentence: "Key bị từ chối (401)",
        hint: { text: "LiteLLM không nhận key này. Kiểm tra key còn hạn và đúng, rồi lưu lại ở trang Cài đặt AI.", settingsLink: true, command: null },
      };
    case "access_denied":
      return {
        sentence: "Không có quyền (403)",
        hint: {
          text: "LiteLLM nhận key nhưng không cho xem danh sách model. Hỏi người quản lý LiteLLM về quyền của key; key và model xem ở trang Cài đặt AI.",
          settingsLink: true,
          command: null,
        },
      };
    case "not_found":
      return {
        sentence: `Không tìm thấy API của LiteLLM (${api.httpStatus})`,
        hint: { text: "Base URL có thể sai đường dẫn hoặc không phải LiteLLM. Kiểm tra lại base URL ở trang Cài đặt AI.", settingsLink: true, command: null },
      };
    case "rate_limited":
      return {
        sentence: `LiteLLM đang giới hạn tần suất (${api.httpStatus})`,
        hint: { text: "Đợi một lúc rồi bấm “Kiểm lại”. Job dịch tự thử lại theo lịch.", command: null },
      };
    case "gateway_error":
      return {
        sentence: `LiteLLM trả lỗi (HTTP ${api.httpStatus})`,
        hint: { text: "Lỗi phía LiteLLM hoặc proxy. Bấm “Kiểm lại” sau ít phút; nếu vẫn lỗi, báo người quản lý LiteLLM.", command: null },
      };
    case "bad_response":
      return {
        sentence: "Địa chỉ không trả về danh sách model của LiteLLM",
        hint: {
          text: "Có phản hồi nhưng sai dạng, có thể bị chuyển hướng sang trang đăng nhập hoặc proxy. Kiểm tra lại base URL ở trang Cài đặt AI.",
          settingsLink: true,
          command: null,
        },
      };
    default: {
      const first = NETWORK_FIRST[api.network] ?? NETWORK_FIRST.network!;
      return {
        sentence: "Không kết nối được tới LiteLLM",
        hint: {
          text: first.env ? `${first.text} ${SETX}` : first.text,
          settingsLink: first.link,
          commandLead: DIAGNOSE_LEAD,
          command: DIAGNOSE_SCHEDULER_COMMAND,
        },
      };
    }
  }
}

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

// ── Hàng đợi + lần gọi model cuối ────────────────────────────────────────────

interface ReasonText {
  readonly label: string;
  readonly hint: string;
}

const QUEUE_REASONS: Readonly<Record<string, ReasonText>> = {
  not_configured: { label: "Claude CLI chưa được cấu hình", hint: "Xem khối Claude CLI." },
  input_too_large: { label: "Nội dung quá dài", hint: "Tăng `maxInputChars` trong file cấu hình Claude CLI nếu cần dịch issue dài." },
  output_too_large: { label: "Bản dịch vượt giới hạn độ dài", hint: errorHint("output_too_large") ?? "" },
  timeout: { label: "Quá thời gian", hint: errorHint("timeout") ?? "" },
  process_failed: { label: "Claude CLI lỗi", hint: "Chạy thử `claude` trong terminal: có thể cần đăng nhập lại." },
  bad_output: { label: "Kết quả dịch không hợp lệ", hint: "Thường tự hết khi dịch lại." },
  internal: { label: "Lỗi nội bộ", hint: "Xem file log của app." },
  // 116 UI-4: lỗi key của job (ADR-0054); job không tự thử lại (key của app lỗi thì job chờ, không vào nhóm lỗi).
  key_rejected: {
    label: "Key bị từ chối",
    hint: "Key AI riêng của người yêu cầu bị LiteLLM từ chối (hết hạn, bị thu hồi hoặc không có quyền gọi model). Job không tự thử lại: người đó thay key ở trang Key AI rồi bấm Dịch ngay.",
  },
  rate_limited: {
    label: "Key bị giới hạn hoặc hết hạn mức",
    hint: "Key AI riêng của người yêu cầu bị giới hạn số yêu cầu hoặc hết hạn mức trên LiteLLM. Job không tự thử lại: người đó bấm Dịch ngay lại sau.",
  },
  key_unavailable: {
    label: "Không có key AI dùng được",
    hint: "Lúc chạy, người yêu cầu không có key riêng dùng được và key chung không dùng được cho họ (chưa lưu, cần nhập lại, hoặc đã tắt ở khối Phạm vi key chung). Job không tự thử lại.",
  },
};
/** (116) Mã lỗi key của job: ghi chú "Lần gọi model cuối" không nói "Job tự thử lại theo lịch". */
const KEY_ERROR_OUTCOMES: ReadonlySet<string> = new Set(["key_rejected", "rate_limited", "key_unavailable"]);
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

/** Lỗi của một issue (`input_too_large`, `output_too_large`), engine vẫn chạy: `ok` (huy hiệu trung tính). */
const ISSUE_LEVEL_OUTCOMES: ReadonlySet<string> = new Set(["input_too_large", "output_too_large"]);

/** `ok` hoặc lỗi của một issue → `ok` (huy hiệu trung tính). */
export function engineState(run: StatusDto["lastEngineRun"]): EngineState {
  if (run === null) return "unknown";
  return run.outcome === "ok" || ISSUE_LEVEL_OUTCOMES.has(run.outcome) ? "ok" : "fail";
}

export function engineBadge(run: StatusDto["lastEngineRun"]): BlockBadge {
  if (run === null) return { tone: "neutral", label: "Chưa gọi" };
  if (run.outcome === "ok") return { tone: "ok", label: "Thành công" };
  if (run.outcome === "input_too_large") return { tone: "neutral", label: "Nội dung quá dài" };
  if (run.outcome === "output_too_large") return { tone: "neutral", label: "Bản dịch vượt giới hạn độ dài" };
  return { tone: "failed", label: "Lỗi" };
}

/** Câu mô tả lần gọi cuối (không gồm giờ: giờ render bằng `<time>`). */
export function engineLead(outcome: string): string {
  if (outcome === "ok") return "";
  return `${queueReasonLabel(outcome)} · mã \`${outcome}\``;
}

export function engineNote(outcome: string): string {
  if (ISSUE_LEVEL_OUTCOMES.has(outcome)) return "Lỗi của một issue, Claude CLI vẫn chạy bình thường.";
  if (KEY_ERROR_OUTCOMES.has(outcome)) return queueReasonHint(outcome);
  return `Job tự thử lại theo lịch. ${queueReasonHint(outcome)}`.trim();
}

export const ENGINE_TITLE = "Lần gọi model cuối";

/** "qua Claude CLI" / "qua API (LiteLLM)" ở cuối dòng `status-engine-outcome` (072); bản ghi cũ (provider null) không có. */
export const engineProviderLabel = (provider: AiProviderDto): string => `qua ${aiProviderName(provider)}`;

const API_ENGINE_LABELS: Readonly<Record<string, string>> = {
  process_failed: "LiteLLM trả lỗi",
  not_configured: "API (LiteLLM) chưa dùng được",
};
const API_ENGINE_NOTES: Readonly<Record<string, string>> = {
  process_failed:
    "Job tự thử lại theo lịch. Key bị từ chối, không có quyền với model, hết hạn mức hoặc lỗi mạng: bấm “Kiểm lại” để xem khối API (LiteLLM); mã chi tiết ở dòng `[translate]` trong file log.",
  not_configured:
    "Job dịch chờ rồi tự thử lại. Base URL hoặc key cần đặt hoặc nhập lại ở trang Cài đặt AI, hoặc file cấu hình Claude CLI hỏng (xem khối Claude CLI).",
  timeout: "Job tự thử lại theo lịch. Tăng `translator.timeoutSeconds` trong `config.json` nếu lặp lại.",
  input_too_large: "Lỗi của một issue, API (LiteLLM) vẫn chạy bình thường.",
  output_too_large: "Lỗi của một issue, API (LiteLLM) vẫn chạy bình thường.",
};

/** Câu mô tả lần gọi cuối theo provider của bản ghi (bản ghi cũ dùng bản Claude CLI của 009). */
export function engineLeadFor(provider: AiProviderDto | null, outcome: string): string {
  if (provider === "anthropic-api" && Object.hasOwn(API_ENGINE_LABELS, outcome)) return `${API_ENGINE_LABELS[outcome]} · mã \`${outcome}\``;
  return engineLead(outcome);
}

export function engineNoteFor(provider: AiProviderDto | null, outcome: string): string {
  if (provider === "anthropic-api" && Object.hasOwn(API_ENGINE_NOTES, outcome)) return API_ENGINE_NOTES[outcome]!;
  return engineNote(outcome);
}

/* Sao lưu định kỳ lỗi (156, copy chốt ở spec 156 mục UI). */
export const BACKUP_FOLDER_LEAD = "Thư mục cần chép, trên máy chạy app:";
export const BACKUP_LAST_PREFIX = "Bản sao tốt gần nhất:";

/** Câu lỗi và việc cần làm theo mã; `folder` chỉ dùng cho ca dữ liệu hỏng (null → bỏ câu dẫn và đường dẫn). */
export function backupProblem(reason: string, folder: string | null): ProblemText {
  if (reason === "low_disk") {
    return {
      sentence: "Không sao lưu được dữ liệu: ổ đĩa gần đầy",
      hint: {
        text: "Xoá bớt file không cần trên ổ chứa dữ liệu của app (là ổ ghi ở dòng “File log” cuối trang) cho tới khi trống ít nhất 2 GB. Đừng xoá gì trong thư mục dữ liệu của app. App tự thử lại mỗi giờ; sao lưu được thì hộp này tự mất.",
        command: null,
      },
    };
  }
  if (reason === "corrupt") {
    return {
      sentence: "Không sao lưu được: dữ liệu của app bị hỏng",
      hint: {
        text: "Chưa khởi động lại app hay máy, chưa deploy: app có thể không mở lại được. Chép thư mục `backups` ra chỗ khác trước, rồi làm theo mục “Khôi phục từ bản sao” trong `docs\\operations\\README.md` ở thư mục bản cài.",
        ...(folder !== null ? { commandLead: BACKUP_FOLDER_LEAD } : {}),
        command: folder,
      },
    };
  }
  return {
    sentence: "Lần sao lưu dữ liệu gần nhất bị lỗi",
    hint: {
      text: `Mã lỗi \`${reason}\`. App tự thử lại mỗi giờ. Nếu vài giờ nữa hộp này vẫn còn, mở file log (đường dẫn ở cuối trang), tìm dòng \`[backup]\` và tra mã lỗi trong \`docs\\operations\\README.md\` ở thư mục bản cài.`,
      command: null,
    },
  };
}

/** Dòng cuối của hộp khi chưa có bản sao định kỳ nào. */
export function backupLastMissing(reason: string): string {
  return reason === "corrupt" ? "Chưa có bản sao định kỳ nào; thư mục trên có thể còn bản sao lúc deploy." : "Chưa có bản sao định kỳ nào.";
}
