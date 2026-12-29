import type { CoachAiFailure } from "../../contexts/coaching/application/coach-ai.port.ts";
import type { DossierRefusal } from "../../contexts/session-reading/application/prepare-dossiers.ts";
import type { SourceStatus } from "../../contexts/session-reading/application/read-session-source.ts";
import { rejectionText } from "../session-scan/path-help.ts";
import { OUTPUT_DIR } from "../coach-folder.ts";
import type { ReviewAiProblem, ReviewRecipient } from "./review-runtime.ts";
import { SETUP_FILE, type SetupProblem } from "./setup-file.ts";

/** Câu chữ trên màn hình (203 AC-9): mỗi lỗi nói phải làm gì tiếp. Không câu nào có tên dự án, đường dẫn hay lời user. */
export const COMMAND = "pnpm -s session-review";

export const openCommand = (file: string, platform: string): string =>
  platform === "win32" ? `notepad "$env:USERPROFILE\\${OUTPUT_DIR}\\${file}"` : platform === "darwin" ? `open -e ~/${OUTPUT_DIR}/${file}` : `less ~/${OUTPUT_DIR}/${file}`;

const PROJECT_PROBLEM = {
  not_absolute: "chưa phải đường dẫn đầy đủ. Chép nguyên đường dẫn thư mục dự án, ví dụ /home/ten/du-an hoặc C:/Users/ten/du-an.",
  dot_segment: 'có đoạn "..". Gõ thẳng thư mục cần tới.',
  too_broad: "rộng quá: đó là thư mục người dùng hay cả ổ đĩa. Chọn từng dự án bên trong.",
} as const;

export function setupProblemText(p: SetupProblem, platform: string): string {
  const at = `Dòng ${p.line} của ${SETUP_FILE}`;
  switch (p.kind) {
    case "source":
      return `${at}: đường dẫn ${rejectionText(p.reason, platform === "win32")}`;
    case "project":
      return `${at}: đường dẫn ${PROJECT_PROBLEM[p.reason]}`;
    case "mark":
      return `${at}: dấu trong ngoặc vuông phải là [x] hoặc [ ], rồi tới đường dẫn.`;
    case "place":
      return `${at}: nằm trước mục "== 1." nên không biết là nguồn, dự án hay từ cần che. Chuyển xuống đúng mục.`;
    case "term_note":
      return `${at}: dòng bắt đầu bằng # nên từ này sẽ không được che. Là từ cần che thì bỏ dấu #; là ghi chú thì xoá dòng.`;
    case "term_brackets":
      return `${at}: có dấu ngoặc, gạch ngang, hai chấm hay dấu bằng nên không rõ phải che chữ nào. Chỉ ghi từ cần che, mỗi dòng một từ; ghi chú thì để sau dấu #.`;
    case "term_unusable":
      return `${at}: chỉ có một chữ cái hoặc dấu câu nên không che được. Ghi cả từ.`;
    case "term":
      return `${at}: từ cần che dài quá 200 ký tự, hoặc đã quá 500 từ.`;
    case "too_long":
      return `${SETUP_FILE} dài quá. Xoá file rồi chạy lại ${COMMAND} để tạo mới.`;
  }
}

/** `null`: đọc trọn. */
export function sourceProblemText(status: SourceStatus): string | null {
  switch (status) {
    case "ok":
      return null;
    case "partial":
      return "có file không đọc được. Session nào dính file đó thì bị loại, session khác vẫn soi được.";
    case "empty":
      return "không có session nào trong khoảng ngày. Thử thêm --days 60.";
    case "unrecognized":
      return "đọc được nhưng không hiểu định dạng. Có thể Claude Code vừa đổi cách ghi: báo lại, đừng gửi gì.";
    case "deadline":
      return "chưa đọc xong trong thời gian cho phép nên không soi được. Thêm --max-minutes 60, hoặc --days 10.";
    case "not_found":
      return `không thấy thư mục. Chạy ${COMMAND} --setup để tìm lại.`;
    case "no_access":
      return "Windows không cho đọc thư mục. Kiểm quyền của thư mục đó.";
    case "timeout":
      return "thư mục không trả lời. Distro có thể đang tắt hay treo: mở nó rồi chạy lại.";
    case "io_error":
      return "lỗi khi đọc. Chạy lại; vẫn vậy thì báo lại.";
    case "aborted":
      return "đã dừng.";
  }
}

export const REFUSED: Readonly<Record<DossierRefusal, string>> = {
  no_project_allowed: "chưa chọn dự án",
  other_project: "có lúc làm ở dự án chưa đánh dấu",
  outside_file: "có đọc, sửa file hay chạy lệnh ở thư mục ngoài dự án đã đánh dấu",
  folder_unknown: "có dòng không ghi thư mục",
  not_fully_read: "có phần không đọc được nên không kiểm được",
  source_not_read: "nguồn đọc dở",
  not_found: "không thấy",
  via_sdk: "do script mở, không phải bạn gõ",
};

export const recipientText = (r: ReviewRecipient): string =>
  r.provider === "claude-cli" ? `Claude CLI trên máy này, ${r.gateway ? "đi qua địa chỉ riêng đã cấu hình cho CLI" : "tới Anthropic bằng tài khoản CLI đang dùng"} (dấu ${r.mark})` : `API qua gateway đã lưu ở Cài đặt AI của app (dấu ${r.mark})`;

const PART: Readonly<Record<keyof ReviewRecipient["parts"], string>> = { way: "cách gọi AI", address: "địa chỉ", model: "model", account: "tài khoản hoặc key" };
/** "địa chỉ, model": khác gì so với nơi đã đồng ý; trống khi không biết. */
export const changedText = (before: ReviewRecipient["parts"] | null, now: ReviewRecipient["parts"]): string => (before === null ? "" : (Object.keys(PART) as Array<keyof typeof PART>).filter((k) => before[k] !== now[k]).map((k) => PART[k]).join(", "));

export function aiProblemText(reason: ReviewAiProblem): string {
  switch (reason) {
    case "data_dir_invalid":
      return "Thư mục dữ liệu của app không hợp lệ: --data-dir hoặc APP_DATA_DIR phải là đường dẫn đầy đủ.";
    case "db_missing":
      return "Không thấy dữ liệu của app Bridge Tools trên tài khoản này, nên không biết app dùng AI nào. Chạy lệnh trên máy và tài khoản đang chạy app, hoặc thêm --data-dir.";
    case "db_corrupt":
    case "open_failed":
      return "Không mở được dữ liệu của app để biết app dùng AI nào. Thử lại; vẫn vậy thì chạy pnpm diagnose.";
    case "schema_outdated":
      return "Dữ liệu của app cũ hơn mức lệnh này đọc được. Cập nhật app rồi chạy lại.";
    case "schema_too_new":
      return "App đang chạy mới hơn mã nguồn ở thư mục này. Lấy mã nguồn mới hơn rồi chạy lại.";
    case "app_config_invalid":
      return "File config.json của app sai định dạng. Chạy pnpm diagnose để biết sai ở đâu.";
    case "key_not_set":
    case "base_url_not_set":
      return "App đang chọn API nhưng chưa có địa chỉ hay key. Vào Cài đặt AI trong app để điền, hoặc chọn Claude CLI.";
    case "key_needs_reentry":
    case "base_url_needs_reentry":
      return "Key hay địa chỉ AI của app không mở được nữa. Vào Cài đặt AI trong app nhập lại.";
    case "cli_config_missing":
      return [
        "App đang dùng Claude CLI, nhưng thư mục mã nguồn này chưa có config\\claude-cli.local.json. Chép từ bản app đang cài:",
        "  Get-ChildItem C:\\tools\\bridge-tools\\releases\\*\\config\\claude-cli.local.json | Sort-Object LastWriteTime | Select-Object -Last 1 | Copy-Item -Destination config",
        "App cài ở thư mục khác thì đổi C:\\tools\\bridge-tools.",
      ].join("\n");
    case "cli_config_invalid":
      return "File config\\claude-cli.local.json sai. Chạy pnpm diagnose để biết sai ở đâu.";
  }
}

export function aiFailureText(reason: CoachAiFailure): string {
  switch (reason) {
    case "recipient_changed":
      return "AI của app vừa đổi trong lúc chạy nên lượt này không được gửi. Chạy lại lệnh gửi.";
    case "not_configured":
      return "AI của app không còn dùng được. Xem Cài đặt AI trong app rồi chạy lại.";
    case "too_long":
      return "Nội dung dài hơn mức AI của app nhận. Đặt maxInputChars trong config\\claude-cli.local.json từ 30000 trở lên rồi chạy lại lệnh gửi.";
    case "timeout":
      return "AI trả lời quá lâu (hơn 15 phút). Chạy lại lệnh gửi.";
    case "aborted":
      return "Đã dừng.";
    case "bad_output":
      return "AI trả lời không đúng khuôn. Chạy lại lệnh gửi; lặp lại nhiều lần thì báo lại mã bad_output.";
    case "output_limit":
      return "AI viết dài quá mức nên bị cắt. Chạy lại lệnh gửi.";
    case "key_rejected":
    case "access_denied":
      return "Nơi nhận từ chối key. Kiểm key ở Cài đặt AI trong app.";
    case "rate_limited":
      return "Hết hạn mức AI lúc này. Đợi rồi chạy lại lệnh gửi.";
    case "unreachable":
      return "Không kết nối được tới gateway. Kiểm mạng hay VPN rồi chạy lại.";
    case "failed":
      return "Gọi AI không được. Với Claude CLI: mở một cửa sổ Claude Code xem còn đăng nhập không, rồi chạy lại.";
  }
}
