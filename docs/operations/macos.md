# Vận hành Bridge Tools trên macOS (chạy nền)

Tài liệu cho người cài và chạy app trên máy Mac để bàn làm server (user thường). App chạy nền bằng một LaunchAgent tên `local.bridge-tools`, tự chạy khi bạn đăng nhập vào màn hình Mac, giao diện ở `http://localhost:4317`. Thiết kế: `docs/architecture/adr/0075-macos-launch-agent-service.md`, spec: `docs/features/179-macos-background-service/spec.md`.

Phần dùng chung với Windows (tài khoản, link mời, Kho bí mật AI, Worklog Assistant, ý nghĩa từng dòng log) ở `docs/operations/README.md`. Chỗ nào ở đó ghi `bridge-tools.cmd <lệnh>` thì trên Mac gõ `~/bridge-tools/bridge-tools <lệnh>`; `%LOCALAPPDATA%\gh-issue-translator` là `~/.local/share/gh-issue-translator`.

**Chưa có trên macOS:** `deploy`, `rollback` và lối tắt Desktop (story 182), thông báo của hệ điều hành (`app.log` có `[toast] FAIL` cho mỗi issue mới; chuông trong app vẫn chạy).

## Chuẩn bị

Quy tắc: **công cụ chạy được trong Terminal lúc cài thì chạy được trong app nền.** Lệnh cài chép PATH của Terminal vào `service.json`.

1. **Node.js ≥ 22.13, pnpm, `gh`, `claude`.** Kiểm: `node -v`, `pnpm -v`, `gh --version`, `claude --version`.

   | Công cụ | Có Homebrew | Không có Homebrew, không có quyền admin |
   |---|---|---|
   | Node.js | `brew install node` | Tải bản macOS `.tar.gz` ở `https://nodejs.org/en/download`, giải nén vào một thư mục cố định trong home (không phải Downloads), thêm thư mục `bin` của nó vào PATH. nvm, fnm, Volta cũng dùng được. Bản `.pkg` cần quyền admin |
   | pnpm | `brew install pnpm` | Theo `https://pnpm.io/installation` (script cài vào home) |
   | `gh` | `brew install gh` | Tải bản macOS ở `https://github.com/cli/cli/releases`, giải nén, đặt `gh` vào một thư mục có trong PATH |
   | `claude` | Theo hướng dẫn cài Claude Code | Như bên trái; mặc định nằm ở `~/.local/bin` |

2. **`gh` đăng nhập bằng lệnh, không bằng biến token:** `gh auth login --hostname <host>` rồi `gh auth refresh -s read:project --hostname <host>`. Biến `GH_TOKEN`, `GH_ENTERPRISE_TOKEN` **không** được chép vào app nền.
3. **`~/.local/share/gh-issue-translator/config.json`**, ít nhất có máy chủ GitHub: `{ "ghHost": "<host>" }`. Các khoá khác như Windows.
4. **`config/claude-cli.local.json`** trong thư mục mã nguồn (chép từ `config/claude-cli.example.json`), `command` là đường dẫn tuyệt đối tới `claude` (xem bằng `which claude`).

## Cài

```sh
cd <thư mục mã nguồn đã giải nén>
pnpm install
pnpm -s service install
```

Thành công in:

```
[service] OK install release=<id> port=4317
[service] dir=/Users/<bạn>/bridge-tools
```

Cờ `--dir`, `--port`, `--commit` như Windows. Thư mục cài mặc định là `~/bridge-tools`. Không đặt trong Desktop, Documents hay Downloads: macOS chặn app nền đọc ở đó, lệnh cài báo `install_dir_invalid reason=protected`. Cũng đừng đặt `APP_DATA_DIR` trong ba thư mục này.

Phải chạy lệnh cài khi đang đăng nhập vào màn hình Mac. Lần đầu, macOS có thể báo có mục chạy nền mới: cho phép.

Lệnh cài ghi vào `<thư mục cài>/service.json`: đường dẫn node, PATH của Terminal, `APP_DATA_DIR`, các biến CA và proxy, biến chỉ chỗ cấu hình của `gh` và `claude`. **Địa chỉ proxy có kèm mật khẩu thì mật khẩu nằm trong file này**; file chỉ user của bạn đọc được (quyền 0600). Đổi proxy, hoặc cài thêm công cụ ở thư mục mới: sửa `env` trong `service.json` rồi `restart`.

## Dừng, chạy, khởi động lại, tình trạng, gỡ

```sh
~/bridge-tools/bridge-tools status
~/bridge-tools/bridge-tools stop
~/bridge-tools/bridge-tools start
~/bridge-tools/bridge-tools restart
~/bridge-tools/bridge-tools user list
~/bridge-tools/bridge-tools uninstall
```

Dòng kết quả và mã thoát như Windows. Khác biệt:

- `status` in `last_run=unknown` khi đã cài, vì launchd không cho biết giờ chạy cuối.
- `stop` không gỡ LaunchAgent: app nằm im tới lần đăng nhập sau hoặc tới khi `start`.
- App chết giữa chừng thì không tự chạy lại, như Windows.
- Muốn gõ ngắn hơn thì đặt alias trong shell; đừng tạo symlink tới file `bridge-tools`, lệnh sẽ báo `current_missing`.
- `uninstall` giữ nguyên thư mục cài và dữ liệu. Không dùng nữa thì tự xoá `~/bridge-tools`.

**Cập nhật bản mới (tới khi có 182).** Cách này không tự sao lưu và không tự quay về bản cũ, nên làm đủ bước:

1. `~/bridge-tools/bridge-tools stop`
2. Chép cả thư mục `~/.local/share/gh-issue-translator` ra chỗ khác. Chỉ chép `app.db` là thiếu: dữ liệu mới nhất có thể còn nằm ở `app.db-wal`.
3. `~/bridge-tools/bridge-tools uninstall`
4. Chép `config/claude-cli.local.json` sang mã nguồn mới, rồi làm lại mục Cài từ đó, với đúng `--dir`, `--port` đã dùng.

## Xem log

| Nơi | Nội dung |
|---|---|
| `~/bridge-tools/logs/service.log` | Dòng `[launcher] …` và lỗi khởi động của app |
| `~/bridge-tools/logs/launchd.log` | Lỗi khi node không chạy nổi launcher; bình thường rỗng |
| `~/bridge-tools/logs/install.log` | Đầu ra của `pnpm install`, `pnpm build` lúc cài |
| `~/.local/share/gh-issue-translator/logs/app.log` | Dòng trạng thái của app đang chạy |

## Mac làm server: sau khi mất điện

App chỉ chạy **sau khi có người đăng nhập vào màn hình Mac**, vì LaunchAgent sống trong phiên của user. Ba thứ quyết định app có tự lên lại không:

| Việc | Cài ở đâu | Ghi chú |
|---|---|---|
| Chống ngủ | System Settings > Energy > **Prevent automatic sleeping when the display is off** | Tắt màn hình vẫn được. Máy ngủ thì app ngừng poll và máy khác không vào được |
| Tự bật lại khi có điện | System Settings > Energy > **Start up automatically after a power failure**, hoặc **Start up when power is connected** ở máy mới | Tên và lựa chọn hiện ra tuỳ máy |
| Tự đăng nhập | System Settings > Users & Groups > **Automatically log in as** | **FileVault bật thì không tự đăng nhập được**: sau khi mất điện phải có người tới máy mở khoá, rồi app mới chạy |

Tự đăng nhập nghĩa là ai tới được máy đều vào được phiên của bạn. Tắt FileVault nghĩa là ổ đĩa không còn mã hoá. Máy công ty: hỏi IT trước khi đổi một trong hai; giữ FileVault và chấp nhận mở khoá bằng tay là lựa chọn an toàn hơn.

**Việc thường cần quyền admin** (nhờ IT nếu bạn không có): các mục Energy, tự đăng nhập, FileVault, firewall, cài Homebrew, cài Node bằng `.pkg`. Lệnh `service` không cần quyền admin và không đổi cài đặt nào của macOS.

## Mở truy cập LAN

Khai khoá `lan` trong `config.json` rồi `restart`, như mục "Mở truy cập LAN" của `docs/operations/README.md` (phần cảnh báo ở đó áp dụng y nguyên). Khác biệt trên Mac: firewall ở System Settings > Network > Firewall. Firewall bật thì macOS có thể hỏi có cho `node` nhận kết nối không: chọn cho phép. Nâng cấp node có thể làm macOS hỏi lại.

## Xử lý sự cố

Dòng lỗi không có trong bảng này: tra bảng ở `docs/operations/README.md`, mục "Xử lý sự cố".

| Dòng hoặc hiện tượng | Nguyên nhân | Cách xử lý |
|---|---|---|
| `FAIL install no_gui_session` | Chưa ai đăng nhập vào màn hình Mac (vd đang cài qua SSH) | Đăng nhập vào màn hình Mac rồi cài lại |
| `FAIL install install_dir_invalid reason=protected` | `--dir` nằm trong Desktop, Documents hoặc Downloads | Bỏ `--dir` hoặc chọn thư mục khác trong home |
| `FAIL install step=preflight code=<mã>` | Không gọi được `launchctl` | Chạy lại; vẫn lỗi thì gửi mã cho người phát triển |
| `FAIL install step=register_task code=bootstrap_<n>` | macOS từ chối nạp LaunchAgent; trên máy công ty có thể do chính sách chặn mục chạy nền | Xem System Settings > General > Login Items & Extensions; hỏi IT, rồi cài lại |
| `FAIL start run_task code=bootstrap_<n>` hoặc `kickstart_<n>` | macOS từ chối chạy app nền, thường do mục chạy nền bị tắt hoặc bị chính sách chặn | Như dòng trên, rồi `start` |
| `FAIL … code=no_gui_session` ở `start` hoặc `restart` | Như dòng đầu | Đăng nhập vào màn hình Mac rồi `start` |
| `FAIL start task_disabled`, `status` có `task=disabled` | Mục chạy nền bị tắt | Bật lại ở System Settings > General > Login Items & Extensions, phần cho phép chạy nền, rồi `start`. Không thấy mục nào thì `uninstall` rồi cài lại |
| `last_result=0x4e:…` | Đường dẫn node đã đổi (vd xoá bản node cũ của nvm, fnm) | `uninstall` rồi cài lại |
| Sau khi nâng cấp node, app không lên | Như trên | Như trên. Lệnh `bridge-tools` tự dùng `node` của Terminal khi node cũ không còn |
| `FAIL node_missing` | Node đã ghi không còn và Terminal cũng không có `node` | Cài Node (mục Chuẩn bị), mở Terminal mới, rồi `uninstall` và cài lại |
| `gh`, Jira hoặc LiteLLM trong **mạng nội bộ** chạy được ở Terminal mà app nền không kết nối được | macOS 15 trở lên đòi quyền **Local Network** với app nền, còn lệnh gõ trong Terminal thì được miễn. Chỉ ảnh hưởng máy chủ nằm cùng mạng với Mac (không qua router) hoặc tên đuôi `.local` | System Settings > Privacy & Security > **Local Network**, bật cho `node` (và `gh`, `claude` nếu có trong danh sách), rồi `restart`. Mục chỉ hiện sau khi app thử kết nối lần đầu. Không thấy mục nào thì nhờ IT: Apple có cách miễn cho cả dải mạng, cần quyền admin (TN3179) |
| `gh` chạy được ở Terminal mà app nền báo chưa đăng nhập | Terminal đang dùng biến `GH_TOKEN` hoặc `GH_ENTERPRISE_TOKEN`, app nền không nhận biến này | Trong Terminal: `unset GH_TOKEN GH_ENTERPRISE_TOKEN`, rồi `gh auth login --hostname <host>`, rồi `restart` |
| `/status` báo không tìm thấy `gh` | Cài `gh` sau khi đã cài app, ở thư mục chưa có trong PATH đã chép | Thêm thư mục đó vào `env.PATH` trong `service.json` rồi `restart` |

Nguồn của phần cài đặt macOS (đọc 2026-12-24): Apple Support `mchlp1168` (Energy), `102316` (tự đăng nhập, FileVault), `mh15189` (Login Items), Apple Technote TN3179 (Local Network). Các dòng về LaunchAgent chưa được thử trên Mac thật: bảng M ở `docs/spikes/diagnose.md`, mục "Kiểm chạy nền trên macOS (179)".
