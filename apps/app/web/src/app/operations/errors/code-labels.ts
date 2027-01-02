/** Câu chữ cho mã lỗi (225, mục UI): tra mã đầy đủ, rồi phần trước dấu `:`; không có thì nơi dùng hiện nguyên mã. */
import type { ErrorKind } from "./api.ts";

const JIRA_UNREACHABLE = "Không kết nối được tới Jira";
const JIRA_WRONG_PAGE = "Địa chỉ Jira trả về trang khác, không phải Jira";
const JIRA_TOKEN = "Jira không nhận token";
const JIRA_FORBIDDEN = "Jira báo không có quyền";
const JIRA_TOO_MUCH = "Jira trả nhiều dữ liệu hơn giới hạn của app";
const JIRA_MISMATCH = "Tài khoản Jira không khớp";
const NO_JIRA = "Chưa kết nối Jira";
const STALE = "Dữ liệu vừa đổi ở tab khác";
const UNFINISHED = "Lần bấm trước chưa xong";
const AI_KEY_UNUSABLE = "Key AI chưa dùng được";
const SLACK_TOKEN = "Slack không nhận token";
const POLL = "App quét GitHub không trọn";
const UNEXPECTED = "App gặp lỗi ngoài dự tính";

const tooMuch = (base: string) => Object.fromEntries(["too_large", "too_many_issues", "too_many_worklogs"].map((r) => [`${base}:${r}`, JIRA_TOO_MUCH]));

const LABELS: Readonly<Record<string, string>> = {
  "jira_failed:timeout": "Jira không trả lời kịp",
  "jira_failed:network": JIRA_UNREACHABLE,
  "jira_failed:dns": JIRA_UNREACHABLE,
  "jira_failed:refused": JIRA_UNREACHABLE,
  "jira_failed:tls": JIRA_UNREACHABLE,
  "jira_failed:http_429": "Jira bảo gọi chậm lại",
  "jira_failed:redirect": JIRA_WRONG_PAGE,
  "jira_failed:not_jira": JIRA_WRONG_PAGE,
  "jira_failed:incomplete": "Jira trả thiếu dữ liệu",
  jira_failed: "Gọi Jira không được",
  "github_failed:timeout": "GitHub không trả lời kịp",
  "github_failed:network": "Không kết nối được tới GitHub",
  "github_failed:gh_not_found": "Máy chạy app thiếu công cụ gh",
  "github_failed:not_authenticated": "Tài khoản GitHub chung mất đăng nhập",
  "github_failed:scope_missing": "Tài khoản GitHub chung thiếu quyền",
  "github_failed:project_not_found": "Không còn thấy board trên GitHub",
  github_failed: "Gọi GitHub không được",
  "slack_failed:timeout": "Slack không trả lời kịp",
  "slack_failed:slack_unreachable": "Không kết nối được tới Slack",
  "slack_failed:slack_rate_limited": "Slack bảo gọi chậm lại",
  slack_failed: "Gọi Slack không được",
  "ai_failed:timeout": "AI trả lời quá lâu",
  "ai_failed:unreachable": "Không kết nối được tới AI",
  "ai_failed:bad_output": "AI trả về kết quả không dùng được",
  needs_reentry: "Token Jira đã lưu không dùng được nữa",
  "jira_check_failed:unauthorized": JIRA_TOKEN,
  "identity_check_failed:unauthorized": JIRA_TOKEN,
  "worklog_refused:unauthorized": JIRA_TOKEN,
  "jira_check_failed:forbidden": JIRA_FORBIDDEN,
  "identity_check_failed:forbidden": JIRA_FORBIDDEN,
  "worklog_refused:forbidden": JIRA_FORBIDDEN,
  "worklog_refused:not_found": "Jira không tìm thấy ticket",
  "worklog_refused:rejected": "Jira không nhận dòng log",
  ...tooMuch("jira_read_failed"),
  ...tooMuch("jira_check_failed"),
  not_connected: NO_JIRA,
  jira_url_not_set: NO_JIRA,
  identity_mismatch: JIRA_MISMATCH,
  identity_linked_elsewhere: JIRA_MISMATCH,
  lines_blocked: "Dòng log chưa đủ điều kiện để gửi",
  draft_changed: STALE,
  place_changed: STALE,
  batch_in_progress: UNFINISHED,
  turn_in_progress: UNFINISHED,
  move_in_progress: UNFINISHED,
  worklog_changed: "Dòng log trên Jira đã đổi ngày",
  worklog_not_found: "Không còn thấy dòng log trên Jira",
  undo_expired: "Hoàn tác tự log khi đã quá hạn",
  nothing_to_undo: "Không còn dòng nào để hoàn tác",
  result_not_found: "Không còn thấy kết quả tự log",
  worklog_restricted: "Worklog bị giới hạn người xem nên không chuyển được",
  invalid_threshold: "Số giờ tối thiểu để tự log ngoài khoảng cho phép",
  invalid_time: "Giờ đặt không hợp lệ",
  duplicate_weekday: "Lịch tự log bị lặp ngày trong tuần",
  no_days: "Lịch tự log chưa chọn ngày nào",
  future_date: "Log cho ngày chưa tới",
  not_a_workday: "Ngày này không phải ngày làm việc",
  invalid_input: "Dữ liệu gửi lên không hợp lệ",
  "ai_unavailable:key_not_set": AI_KEY_UNUSABLE,
  "ai_unavailable:key_needs_reentry": AI_KEY_UNUSABLE,
  "ai_unavailable:shared_key_off": "Key AI chung đang tắt",
  "translate_failed:key_unavailable": AI_KEY_UNUSABLE,
  "translate_failed:key_rejected": "Key AI riêng bị từ chối",
  "translate_failed:rate_limited": "Key AI riêng bị giới hạn hoặc hết hạn mức",
  translate_failed: "App không dịch được",
  token_invalid: SLACK_TOKEN,
  token_not_user: SLACK_TOKEN,
  slack_check_failed: SLACK_TOKEN,
  sticky_name_taken: "Tên sticky đã có",
  already_tracked: "Board đã được theo dõi",
  render_failed: "Màn hình không hiện được",
  script_error: "Lỗi trong mã trang web",
  promise_rejected: "Trang gặp lỗi ngầm",
  asset_failed: "Không tải được file của trang",
  worklog_not_saved: "Jira đã nhận nhưng app không lưu được",
  auto_log_failed: "App không tự log được theo lịch",
  "backup_failed:low_disk": "Sao lưu hỏng vì ổ đĩa sắp đầy",
  "backup_failed:busy": "Sao lưu hỏng vì dữ liệu đang bận",
  "backup_failed:corrupt": "Sao lưu hỏng vì file dữ liệu bị lỗi",
  backup_failed: "Sao lưu không được",
  cleanup_failed: "App không dọn được dữ liệu cũ",
  toast_failed: "Không hiện được thông báo Windows",
  notice_failed: "Không hiện được thông báo trên máy chạy app",
  poll_failed: POLL,
  poll_partial: POLL,
  secret_store_unavailable: "Không mở được kho lưu key",
  unhandled: UNEXPECTED,
  internal: UNEXPECTED,
};

/** Mã AI mà câu khác nhau theo key bị lỗi là key chung (hệ ngoài) hay key riêng của người dùng (thao tác). */
const AI_KEY: Readonly<Record<string, string>> = {
  "ai_failed:key_rejected": "bị từ chối",
  "ai_failed:access_denied": "thiếu quyền",
  "ai_failed:rate_limited": "bị giới hạn hoặc hết hạn mức",
};
const AI_BASE: Partial<Record<ErrorKind, string>> = { external: "Gọi AI không được", system: "App không soạn được yêu cầu cho AI" };

const own = <T>(table: Readonly<Record<string, T>>, key: string): T | undefined => (Object.hasOwn(table, key) ? table[key] : undefined);

/** `kind` `null`: không rõ loại lỗi (234), thì chữ không khẳng định key AI là chung hay riêng. */
export function codeLabel(code: string, kind: ErrorKind | null, tool: string): string | null {
  // Slack Catchup dùng chung mã này cho kết nối Slack của nó.
  if (code === "not_connected" && tool === "slack-catchup") return "Chưa kết nối Slack";
  const base = code.split(":", 1)[0]!;
  const key = own(AI_KEY, code);
  if (key !== undefined && (kind === "external" || kind === "input")) return `Key AI ${kind === "external" ? "chung" : "riêng"} ${key}`;
  if (key !== undefined && kind === null) return `Key AI ${key}`;
  const exact = own(LABELS, code);
  if (exact !== undefined) return exact;
  const status = /^jira_failed:http_(\d{3})$/.exec(code)?.[1];
  if (status !== undefined) return `Jira báo lỗi ${status}`;
  if (/^http_5\d\d$/.test(code)) return UNEXPECTED;
  if (base === "ai_failed") return kind === null ? null : (AI_BASE[kind] ?? null);
  return own(LABELS, base) ?? null;
}

/** Câu nói thêm của lỗi trang web; `source` là `web` khi không biết vị trí trong file JS. */
export function codeNote(code: string, source: string): string | null {
  if (code === "promise_rejected") return source === "web" ? "Có thể do tiện ích trình duyệt." : null;
  return code === "asset_failed" ? "Thường do tab mở từ bản cũ. Tải lại trang là hết." : null;
}
