# 180 — Khôi phục app trên máy mới từ gói chuyển máy

- Trạng thái: draft (kế hoạch implement viết khi tới lượt)
- Tool: platform
- Context: CLI vận hành (`apps/app/src/cli/service/`), ngoài process app
- Cần UI: không
- Cỡ: M. Phụ thuộc 179, 181. Story này gồm **định dạng gói** (cả ghi lẫn đọc) và phía máy mới; lệnh đóng gói ở 183

## User story
Là admin có gói chuyển máy, tôi muốn một lệnh trên Mac mini để giải nén, build, khôi phục và chạy, để có lại app cùng toàn bộ dữ liệu mà không phải tự ghép từng bước.

## Hành trình
1. Chép gói vào `~/Downloads`, `gh` đã đăng nhập sẵn trên Mac. Dán lệnh mà 183 đã in (một dòng):
   `cd ~/Downloads && echo "<sha256>  <tên>.tar.gz" | shasum -a 256 -c && tar -xzf <tên>.tar.gz -C ~ && sh ~/<tên>/setup-mac.sh`
   Mã SHA-256 không khớp thì dừng ngay, chưa giải nén gì.
2. Thiếu công cụ: lệnh liệt kê hết một lượt kèm câu `brew install …`; cài rồi chạy lại.
3. Nhập mật khẩu gói. Lệnh build, khôi phục, đăng ký chạy nền và chạy app.
4. Xong khi thấy `[restore] OK`, địa chỉ mở app, chỗ để log cũ và việc còn lại.
5. Lỗi giữa chừng: chạy lại đúng `sh ~/<tên>/setup-mac.sh`.

**Máy mới chưa có repo thì giải mã bằng gì?** Mã nguồn và `setup-mac.sh` nằm trong gói ở dạng rõ, chỉ dữ liệu bị mã hoá. Script cài phụ thuộc trước, rồi chính mã nguồn trong gói hỏi mật khẩu và giải mã. Vì mã này chạy trước khi nhập mật khẩu, lệnh dán phải kiểm SHA-256 của cả file trước.

## Acceptance criteria

```gherkin
Scenario: AC-1 Kiểm công cụ trước khi làm
  Given Mac thiếu node, node cũ hơn 22.13, thiếu pnpm hoặc thiếu gh
  When chạy setup-mac.sh
  Then liệt kê mọi thứ thiếu trong một lần kèm lệnh cài, mã thoát 2, chưa ghi gì ngoài thư mục đã giải nén
  And thiếu claude chỉ là cảnh báo, vì app có thể dùng LiteLLM
  And chạy trên hệ điều hành khác macOS thì in unsupported_platform
  And biến GH_HOST của phiên Terminal bị bỏ qua, để không lấn máy chủ ghi trong gói

Scenario: AC-2 Khôi phục bằng một lệnh
  Given Mac đủ công cụ, chưa có dữ liệu app, chưa cài
  When chạy setup-mac.sh và nhập đúng mật khẩu gói
  Then cài phụ thuộc, khôi phục dữ liệu, build, đăng ký chạy nền và chạy app với cổng cũ
  And đăng nhập được bằng tài khoản cũ, thấy bản dịch, việc Todo và project cũ
  And key AI và token Jira đã lưu dùng được ngay, không hiện "cần nhập lại"
  And in "[restore] OK", địa chỉ mở app, đường dẫn log cũ và việc còn lại

Scenario: AC-3 Log cũ không lẫn với log mới
  When khôi phục xong
  Then log cũ của app ở "<dataDir>/logs-old/<tên gói>/app/", log cũ của bản cài ở "<dataDir>/logs-old/<tên gói>/service/"
  And log mới bắt đầu bằng file mới, và xoay vòng log không xoá log cũ

Scenario: AC-4 Không đọc được dữ liệu nếu không có mật khẩu
  Given một gói vừa tạo
  When giải nén gói bằng công cụ bất kỳ
  Then mọi phần dữ liệu, bí mật, cấu hình và log đều đã mã hoá
  And phần để rõ chỉ có mã nguồn, setup-mac.sh, phiên bản định dạng, tham số suy khoá, giờ tạo, phiên bản app, commit, cỡ và tên quy ước của các phần
  And không có tên máy chủ GitHub, tên project hay tên máy ở dạng rõ

Scenario: AC-5 Sai mật khẩu hoặc gói hỏng
  When nhập sai mật khẩu, hoặc một phần hay bản kê của gói bị sửa, tráo hay cắt cụt
  Then sai mật khẩu được hỏi lại tối đa 3 lần rồi FAIL passphrase_invalid; phần hoặc bản kê bị hỏng là FAIL package_corrupt
  And tham số suy khoá khác với tham số của phiên bản định dạng thì FAIL package_corrupt, không thử suy khoá
  And tên phần ngoài danh sách cố định, hoặc tên log sai mẫu, thì FAIL package_corrupt; không phần nào ghi được ra ngoài thư mục tạm
  And mật khẩu có dấu tiếng Việt gõ trên Windows mở được trên Mac
  And không ghi gì vào dataDir, không cài gì, không còn bản rõ nào trên đĩa
  And mật khẩu không hiện khi gõ, không nhận qua tham số hay biến môi trường, không vào log

Scenario: AC-6 Dữ liệu lớn
  Given một phần trong gói lớn hơn bộ nhớ cho phép của process
  When niêm phong rồi mở
  Then nội dung giống hệt, và bộ nhớ dùng không tăng theo cỡ file

Scenario: AC-6b Kiểm dữ liệu trước khi dùng
  Given mọi phần đã giải mã vào thư mục tạm
  When app.db không qua quick_check, hoặc phiên bản DB cao hơn mã nguồn trong gói, hoặc khoá chủ không đúng khoá đã ghi lúc đóng gói
  Then FAIL package_corrupt, thư mục tạm bị xoá, dataDir không được tạo

Scenario: AC-7 Không ghi đè dữ liệu đang có
  Given dataDir trên Mac đã có dữ liệu không phải từ gói này (thư mục rỗng coi là chưa có dữ liệu)
  When chạy setup-mac.sh
  Then in "[restore] FAIL data_exists", đường dẫn đó và cách đổi tên nó, mã thoát 2, không đụng gì

Scenario: AC-8 Hỏng giữa chừng thì chạy lại được
  Given lần trước dừng ở bất kỳ bước nào (mất mạng lúc pnpm install, đóng Terminal, build lỗi, app không lên)
  When chạy lại đúng lệnh đó
  Then làm tiếp tới khi xong mà không cần dọn tay
  And dữ liệu đã khôi phục từ chính gói này được giữ, không bị ghi đè bằng bản trong gói
  And dataDir chỉ xuất hiện khi đã đủ và đã kiểm; phần giải mã dở của lần trước bị xoá
  And xong hết thì cấu hình Claude CLI đã ghi tạm vào thư mục nguồn bị xoá; bản dùng thật nằm trong release

Scenario: AC-9 Viết lại cấu hình theo máy mới
  Given cấu hình cũ có đường dẫn Windows
  When khôi phục
  Then "command" của Claude CLI là đường dẫn claude trên Mac; "--settings" trỏ tới bản đã khôi phục; khoá claudeCliConfig bị bỏ
  And không có claude trên Mac thì không ghi file cấu hình đó, in WARN claude_missing và cách thêm sau
  And máy chủ GitHub trong service.json cũ (nếu có) được ghi vào khoá ghHost của config.json; service.json mới không ghi GH_HOST
  And APP_DATA_DIR và đường dẫn node cũ không được mang sang; biến khác trong service.json có giá trị là đường dẫn Windows bị bỏ, kèm WARN env_dropped name=<tên biến>
  And mọi khoá khác của config.json giữ nguyên

Scenario: AC-10 Báo việc phải làm tay
  When khôi phục xong
  Then gh chưa đăng nhập vào đúng máy chủ thì in WARN gh_not_logged_in kèm lệnh đăng nhập; đăng nhập sau thì app dùng được, không phải cài lại
  And LAN đang bật với tên máy cũ thì in WARN lan_hosts_check kèm tên máy mới và chỗ sửa; danh sách host không tự đổi
  And máy cũ có biến CA/proxy mà phiên này không có thì in WARN env_needed name=<tên biến> kèm chỗ thêm
```

| AC | Khoá bằng |
|---|---|
| AC-1 | test mức process: chạy `setup-mac.sh` với PATH giả và `uname` giả |
| AC-2, AC-3 | integration khứ hồi: DB SQLite thật có tài khoản và key đã niêm phong; launchd và pnpm giả |
| AC-4, 5, 6, 6b | integration trên thư mục tạm: quét gói tìm giá trị nhạy cảm đã gài, gồm một dòng log |
| AC-7, AC-8 | unit, dừng ở từng bước rồi chạy lại |
| AC-9, AC-10 | unit hàm thuần |

Không có e2e. Không có CI macOS (user chốt 2026-12-24); luồng khôi phục chạy thử trên Linux bằng gói từ dữ liệu giả, `launchctl` giả; phần riêng của macOS ở bảng P.

### Bảng kiểm trên Mac mini thật
| # | Làm | Mong đợi |
|---|---|---|
| P3 | Lệnh một dòng khi còn thiếu công cụ | AC-1, đúng lệnh cài |
| P4 | Chạy lại khi đủ công cụ | AC-2; đăng nhập, mở một issue, xem Todo, gọi AI một lần, xem worklog Jira |
| P5 | Ngắt mạng giữa `pnpm install` rồi chạy lại | AC-8 |
| P6 | Xem `/status` | `gh` và cách gọi model đang dùng đều OK |

## Quyết định
- Cách mã hoá, bootstrap, khôi phục trọn vẹn: ADR-0074 (`docs/architecture/adr/0074-move-package-sealed-data.md`, Proposed).
- Khôi phục dữ liệu trước rồi gọi `install` của 179. Đã cài rồi mà app chưa lên thì `start`.

## Ngoài phạm vi
- Mang đăng nhập `gh`: user chốt đăng nhập sẵn trên máy mới.
- Khôi phục trên Windows, ghi đè hoặc gộp dữ liệu đang có, tự cài Homebrew và công cụ, xoay khoá chủ.

**Cắt được nếu cần:** mang theo file `--settings` (đổi thành cảnh báo).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-24 | Spec draft, 10 AC, ADR-0074 Proposed. User chốt: gói mang bí mật, app, log, DB; mã hoá bằng mật khẩu tự nhập |
| 1b Tư vấn | 2026-12-24 | advisor (solution): kiểm SHA-256 trước khi giải nén, .tar.gz, tham số scrypt cố định, bảng tên phần cố định, kiểm DB và khoá chủ trước khi đổi tên; quyết theo khuyến nghị; khoá chủ so với mã khoá ghi lúc đóng gói, không so với giá trị trong DB. Chưa qua GATE 1 |
