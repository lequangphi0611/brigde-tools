# ADR-0075: Chạy nền trên macOS bằng LaunchAgent, dùng chung bố cục cài và use case với Windows

- Trạng thái: Accepted; mục "Điểm bảo mật chốt khi triển khai" Accepted (user duyệt 2026-12-25)
- Ngày: 2026-12-24
- Liên quan: story 179 (`docs/features/179-macos-background-service/spec.md`), 182 (`docs/features/182-macos-deploy-rollback/spec.md`), ADR-0026 (chạy nền trên Windows), ADR-0027 (deploy từ zip), ADR-0008 (`dataDir`)

## Bối cảnh
Máy chạy app chuyển từ Windows sang Mac mini, Windows vẫn phải dùng được. CLI `service` đã tách port, nhưng use case ghép đường dẫn kiểu Windows và chỉ có adapter PowerShell. `gh` và `claude` có thể lưu đăng nhập trong keychain của user. Môi trường phát triển là Linux, không có máy Mac để thử.

## Các lựa chọn
**Cách chạy nền**
1. LaunchAgent trong phiên đồ hoạ của user: không cần admin, có keychain, chỉ chạy sau khi đăng nhập.
2. LaunchDaemon: chạy trước khi đăng nhập, nhưng cần `sudo` để cài và gỡ, và không có keychain đăng nhập nên `gh`, `claude` có thể mất xác thực.
3. `pm2`, `brew services`: thêm phụ thuộc, bên dưới vẫn là launchd.

**Cách tổ chức code**
- (a) Một bộ use case, đường dẫn chọn theo nền tảng, mỗi hệ điều hành một bộ adapter.
- (b) Script shell riêng cho macOS: nhanh lúc đầu, nhưng deploy, sao lưu DB và tự rollback phải viết và kiểm hai lần.

## Quyết định (đề xuất)
1. **LaunchAgent (1)** `~/Library/LaunchAgents/local.bridge-tools.plist`, nạp vào `gui/<uid>`. `RunAtLoad` bật, `KeepAlive` tắt: không tự chạy lại, như ADR-0026.
2. **Code theo (a).** Nền tảng được tiêm vào use case như `environment.platform` hiện có. `main.ts` của CLI là nơi duy nhất chọn bộ adapter. Bố cục `releases`, `current.txt`, `service.json`, `deploy.json` giữ nguyên.
3. **`installRoot` mặc định `~/bridge-tools`.** Tránh Desktop, Documents, Downloads vì macOS giới hạn quyền đọc của chương trình nền ở đó.
4. **`dataDir` giữ `~/.local/share/gh-issue-translator`** như code hiện tại. Lệnh cài ghi đường dẫn này vào `service.json`, để app nền không tính ra chỗ khác vì thiếu biến môi trường của Terminal.
5. **PATH của phiên cài, biến CA/proxy và biến chỉ chỗ cấu hình của `gh`, `claude` ghi vào `service.json.env`** lúc cài, vì launchd không đọc cấu hình shell. Không dựa vào Homebrew: máy công ty có thể cài công cụ ở chỗ khác. Biến chứa token không được chép. Launcher đã áp `service.env` sẵn. Windows giữ cách `setx` ở mức user.
6. **Đường dẫn node** lấy từ PATH khi trỏ cùng file với `process.execPath`, để không ghim vào thư mục có số phiên bản (vd của Homebrew). Không khớp mục nào thì dùng `process.execPath`.
7. **Dừng app:** `launchctl kill`, giữ LaunchAgent đang nạp; `bootout` chỉ dùng khi gỡ. Sau đó tìm process theo dòng lệnh bằng `ps` và dừng cả cây con, cùng ý với cách (iii) của ADR-0026.
8. **Trạng thái job** đọc từ `launchctl print`, chỉ lấy vài trường (đang chạy, mã thoát cuối). Không coi đầu ra lệnh này là giao diện ổn định: không đọc được thì trả "không biết". App sống hay chết vẫn xác định bằng HTTP.
9. **Trạng thái nạp:** có plist mà chưa nạp là `ready`, lệnh chạy tự nạp trước. Bị tắt trong System Settings là `disabled`. Nạp có thể làm app chạy ngay, nên lệnh chạy phải chấp nhận job đang chạy.
10. **Không có phiên đồ hoạ** (vd qua SSH khi chưa ai đăng nhập) thì `install` dừng ở `no_gui_session`, kiểm trước khi ghi gì.
11. **`service.json` có quyền 0600** trên macOS, vì có thể chứa địa chỉ proxy kèm tài khoản. Port ghi file thêm khả năng đặt quyền.

## Hệ quả
- Mac khởi động lại mà chưa ai đăng nhập thì app chưa chạy. Bật FileVault thì không tự đăng nhập được; đây là đánh đổi user chọn.
- Sửa logic deploy một lần cho cả hai hệ điều hành, nhưng mọi thay đổi phải giữ test của cả hai.
- **Quyền Local Network** (macOS 15 trở lên, Apple TN3179, đọc 2026-12-24): LaunchAgent bị chặn kết nối tới địa chỉ cùng mạng với Mac (không qua router) và tên `.local` cho tới khi user cho phép; lệnh trong Terminal, qua SSH và daemon thì được miễn. Ảnh hưởng GHES, Jira, LiteLLM khi nằm cùng mạng. App không tự cấp được quyền này; phải nằm trong hướng dẫn và bảng lỗi.
- Không có toast trên macOS cho tới khi có story riêng.
- Node đổi bản lớn qua Homebrew có hiệu lực ở lần chạy sau của app, không qua bước deploy.

## Bổ sung 182: deploy và rollback
- Hai lệnh dùng nguyên use case của ADR-0027. Khác biệt chỉ nằm ở `ServicePlatform` và adapter: giải nén bằng `/usr/bin/tar`, Downloads và Desktop trong home, lối tắt `.command`.
- pnpm chạy qua `/usr/bin/env pnpm`, với biến của phiên phủ bằng `service.json.env`, `PATH` đã ghi đứng trước. Lý do: lối tắt và Terminal mới có thể thiếu PATH, proxy của phiên đã cài. Không ghi sẵn đường dẫn pnpm vì nó thường có số phiên bản.
- Node đã ghi lúc cài không còn thì cả hai lệnh dừng ở `node_missing` trước khi đụng tới app, vì dừng app xong sẽ không chạy lại được, kể cả bản cũ.
- Lệnh dừng chờ launchd hết báo pid (tối đa 2 giây), để lệnh chạy ngay sau không tưởng job cũ còn sống.

## Điểm bảo mật chốt khi triển khai (user duyệt 2026-12-25)
1. **Proxy trong `service.json` (179).** Lệnh cài chép cả biến proxy, nên địa chỉ proxy kèm mật khẩu thì mật khẩu nằm trong file này; quyền 0600 (quyết định 11). Lý do: thiếu proxy thì app nền không ra được mạng. Đổi lại: bỏ các biến proxy khỏi `COPIED_ENV` trong `domain/service-env.ts`.
2. **`pnpm` lúc deploy nhận các biến đó (182)**, gồm địa chỉ proxy có thể kèm mật khẩu. Lý do: lối tắt và Terminal mới có thể thiếu proxy, CA. Đổi lại: `darwinPackageEnv` trong `domain/service-env.ts`.
3. **Giữ FileVault (179).** Hướng dẫn khuyên giữ FileVault bật và chấp nhận mở khoá bằng tay sau khi mất điện, thay vì tắt để máy tự đăng nhập. App không tự đổi cài đặt này. Đổi lại: `docs/operations/macos.md`, mục "Mac làm server: sau khi mất điện".

## Cần kiểm chứng
Chưa đọc được tài liệu gốc của launchd trong phiên phân tích. Bảng M trong spec 179 và 182, trọng tâm: đọc keychain và quyền Local Network khi chạy từ LaunchAgent (M3), `launchctl` khi job đang chạy, chưa nạp hoặc bị tắt (M1, M5, M5b), `/usr/bin/tar` giải nén zip bỏ một lớp thư mục (M6), đường dẫn node của Homebrew (M9). Không có CI macOS (user chốt 2026-12-24), nên mọi điểm này chỉ kiểm được trên máy của user.
