# ADR-0016: Toast ghi nhận trong transaction của `TranslationReady`, gửi ngoài transaction tối đa một lần; dữ liệu toast qua stdin

- Trạng thái: Accepted (2026-12-02; story 007; Câu 1, 2, 4 được user duyệt ở GATE 1, 2026-12-01; kiểm Windows bước 0a, 0 đạt)
- Ngày: 2026-12-01
- Liên quan: ADR-0003 (tinh thần an toàn khi spawn), ADR-0005 (PowerShell WinRT — ADR này **sửa** cách truyền dữ liệu của ADR-0005), ADR-0011 (handler đồng bộ, chỉ ghi DB), ADR-0012 (`TranslationReady` một lần mỗi job), ADR-0015 (một instance, 007a), story 007, 014, 017, 018

## Bối cảnh
- Notification nghe `TranslationReady` (ADR-0011/0012). Handler chạy đồng bộ trong transaction của worker (cùng lúc lưu `content_translation` và xoá job), không được làm I/O ngoài DB; gửi toast là spawn `powershell.exe` (dưới 1 giây, có thể treo).
- Yêu cầu: issue mới báo **đúng một lần**: không báo lại khi restart, khi `recover` chạy lại job, khi dịch lại vì issue bị sửa (`ContentChanged(edited)`), khi job đã lỗi được mở lại (job mở lại không tạo toast thứ hai). Hệ quả đã chấp nhận (2026-12-01): issue mới lỗi `input_too_large` rồi được sửa và dịch xong thì không bao giờ có toast, vì `dropOld` trong `translation-job.ts` bỏ reason `new_issue`; muốn báo thì tách story riêng vì đụng hành vi của 006.
- Title là dữ liệu không tin cậy (người ngoài viết được issue). ADR-0005 dựng XML phía Node, base64 rồi **nhúng vào script** truyền qua `-EncodedCommand`: dữ liệu đã mã hoá nên không tiêm được, nhưng vẫn nằm trong argv (thấy được trong danh sách process, giới hạn độ dài dòng lệnh ~32K ký tự) và script thay đổi theo dữ liệu.
- stdin của `powershell.exe` 5.1 đọc theo code page OEM của console: chuyển UTF-8 tiếng Việt qua stdin dạng text thô có thể hỏng dấu.

## Các lựa chọn
Ghi nhận / gửi:
1. Handler gửi toast ngay (bất đồng bộ, fire-and-forget). Vi phạm ADR-0011; process chết giữa commit và gửi là mất; không có chỗ chống trùng.
2. **Handler chèn một hàng vào bảng `toast` của Notification (khoá duy nhất `(issue_id, kind)`), một bộ gửi (`ToastDispatcher`) đọc hàng `pending` ngoài transaction và gửi.** Cùng mẫu với hàng đợi dịch (ADR-0012).
3. Bảng outbox chung cho mọi event. Lớn hơn nhu cầu (một bên nghe bất đồng bộ).

Ngữ nghĩa giao:
- a. Ít nhất một lần: đánh dấu `sent` sau khi gửi; chết giữa "đã hiện toast" và "đánh dấu" → gửi lại sau restart (trùng).
- b. **Tối đa một lần:** chuyển `pending → sending` (commit) **trước** khi spawn, `sent`/`failed` sau; lúc khởi động hàng còn `sending` → `failed` (`interrupted`), không gửi lại. Chết đúng trong ~1 giây đó thì mất một toast, không bao giờ trùng.

Kênh dữ liệu:
- x. Như ADR-0005: dữ liệu base64 trong `-EncodedCommand`.
- y. **Script cố định (không chứa dữ liệu) qua `-EncodedCommand`; XML toast UTF-8 → base64 (ASCII) qua stdin;** script đọc `[Console]::In.ReadToEnd()`, decode base64 → UTF-8 → `LoadXml`. argv không bao giờ chứa title/URL; base64 ASCII không phụ thuộc code page.

## Quyết định (đề xuất)
Chọn **2 + b + y**.
- Bảng `toast` (migration `0006-notification.sql`): `id`, `project_id`, `issue_id`, `kind` (`new_issue`; 014 thêm loại khác), `status` (`pending` / `sending` / `sent` / `failed`), `last_error` (mã), `created_at`, `updated_at`; `UNIQUE (issue_id, kind)`. Hàng giữ vĩnh viễn (là bằng chứng "đã báo"); dọn sau 009 nếu cần.
- Handler `RecordToastOnTranslationReady`: hàm domain `toastDecision(event)` → `INSERT … ON CONFLICT DO NOTHING`. Rollback của worker → không có hàng.
- `ToastDispatcher` gửi **tuần tự** (một `powershell.exe` tại một thời điểm), đọc title tiếng Việt lúc gửi qua port `ToastContentReader` (Notification khai báo, adapter bọc port đọc của Tracking + Translation, như `TrackingIssueContentReader` của ADR-0012). Đánh thức: `nudge()` hoãn qua `setImmediate` do composition root gọi sau `publish` (chạy sau khi transaction của worker kết thúc), và một lần khi khởi động.
- Lỗi gửi: hàng `failed` + mã, dòng `[toast] FAIL …` không chứa nội dung, **không thử lại**, không ảnh hưởng job dịch.
- `PowerShellToastNotifier`: `spawn(<SystemRoot>\System32\WindowsPowerShell\v1.0\powershell.exe, ["-NoProfile", "-NonInteractive", "-EncodedCommand", <script cố định>], { shell: false, windowsHide: true })`, stdin = base64(XML UTF-8), hết giờ 15 giây → kill. Mọi giá trị trong XML đã XML-escape và bỏ ký tự không hợp lệ trong XML 1.0; `launch` chỉ nhận `http://localhost:<port>/…`. stderr không bao giờ được in.

## Hệ quả
- Không báo trùng trong mọi trường hợp restart/recover/dịch lại; khoá duy nhất là lưới an toàn cuối cùng ngay cả khi Translation phát `new_issue` lần hai cho cùng issue.
- Có thể mất tối đa một toast khi process chết đúng lúc gửi; chấp nhận (bản dịch vẫn ở Inbox).
- Toast `pending` còn lại từ trước khi tắt được gửi lúc khởi động lại (có thể trễ). 017 (tạm dừng) và 014 (quy tắc theo project) cắm vào `toastDecision` / lúc gửi mà không đổi bảng.
- ADR-0005 giữ quyết định PowerShell WinRT, AUMID của PowerShell, `activationType="protocol"`; chỉ thay "dữ liệu nhúng trong `-EncodedCommand`" bằng "qua stdin".

## Cần kiểm chứng
- Windows PowerShell 5.1: `[Console]::In.ReadToEnd()` đọc được stdin khi chạy với `-EncodedCommand` từ process Node có stdin là pipe, kể cả khi process cha do Task Scheduler chạy. Cách kiểm: `pnpm -s toast-check` (bước 0 bảng kiểm spec 007) rồi bước 1.
- `%SystemRoot%` có trong môi trường của task Task Scheduler (dự kiến có); thiếu thì dùng `powershell.exe` theo PATH.
- Bấm toast mở `http://localhost:<port>/issues/<id>` với node id thật (có thể chứa `%3D` sau `encodeURIComponent`) và trình duyệt tới được server chỉ bind `127.0.0.1` (trình duyệt thử `::1` trước có thể chậm một nhịp). Cách kiểm: bước 2 bảng kiểm.
