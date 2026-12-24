# Vận hành Bridge Tools trên macOS (chạy nền)

Tài liệu cho người cài và chạy app trên máy Mac để bàn làm server (user thường). App chạy nền bằng một LaunchAgent tên `local.bridge-tools`, tự chạy khi bạn đăng nhập vào màn hình Mac, giao diện ở `http://localhost:4317`. Thiết kế: `docs/architecture/adr/0075-macos-launch-agent-service.md`, spec: `docs/features/179-macos-background-service/spec.md`, `docs/features/182-macos-deploy-rollback/spec.md`.

Phần dùng chung với Windows (tài khoản, link mời, Kho bí mật AI, Worklog Assistant, ý nghĩa từng dòng log) ở `docs/operations/README.md`. Chỗ nào ở đó ghi `bridge-tools.cmd <lệnh>` thì trên Mac gõ `~/bridge-tools/bridge-tools <lệnh>`; `%LOCALAPPDATA%\gh-issue-translator` là `~/.local/share/gh-issue-translator`.

**Chưa có trên macOS:** thông báo của hệ điều hành (`app.log` có `[toast] FAIL` cho mỗi issue mới; chuông trong app vẫn chạy).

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

Lệnh ghi thêm lối tắt **`Deploy Bridge Tools.command`** lên Desktop. macOS có thể hỏi có cho Terminal truy cập thư mục Desktop không: chọn cho phép. Từ chối thì chỉ có `WARN desktop_shortcut_failed`, app vẫn cài xong và deploy bằng lệnh như thường.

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
- `uninstall` giữ nguyên thư mục cài và dữ liệu, xoá lối tắt trên Desktop nếu đúng là của bản cài này. Không dùng nữa thì tự xoá `~/bridge-tools`.

## Deploy: cập nhật bản mới

1. Tải zip bản mới từ GitHub (nút Code > Download ZIP) vào Downloads, đợi tải xong hẳn. Zip phải là bản đã có 182 trở đi: bản cũ hơn không có các lệnh cho Mac. **Dùng Safari thì đọc mục "Safari tự giải nén zip" bên dưới trước.**
2. Bấm đúp **`Deploy Bridge Tools.command`** trên Desktop, hoặc chạy:

   ```sh
   ~/bridge-tools/bridge-tools deploy
   ~/bridge-tools/bridge-tools deploy "/Users/<bạn>/Downloads/brigde-tools-main.zip"
   ```

   Lần đầu, macOS có thể hỏi có cho Terminal truy cập Downloads và Desktop không: chọn cho phép. Đường dẫn zip phải bắt đầu bằng `/`; kéo thả file vào cửa sổ Terminal để điền sẵn.
3. Xem thông tin zip vừa in, gõ `y`. Thành công in `[deploy] OK release=<id mới> previous=<id cũ>`.

Các bước, sao lưu DB, tự quay lại bản cũ khi bản mới không lên, cách dọn bản cũ và các dặn dò (đừng đóng cửa sổ giữa chừng, zip phải mới hơn bản đang chạy) giống Windows: mục "Deploy: cập nhật bản mới" của `docs/operations/README.md`.

`pnpm` được tìm trong PATH đã ghi lúc cài (`env.PATH` trong `service.json`), rồi mới tới PATH của Terminal. Proxy và CA lấy từ `service.json`.

### Safari tự giải nén zip

Safari mặc định tự mở file zip tải về, nên trong Downloads chỉ còn **thư mục** `brigde-tools-main`, không có file `.zip`. Lệnh deploy chỉ nhận zip, nên báo `zip_not_found`.

1. Safari > Settings > General, bỏ chọn **Open "safe" files after downloading**.
2. Tải lại zip.

Hoặc tải bằng Chrome. Đừng tự nén lại thư mục bằng Finder: zip đó có thể có thêm thư mục `__MACOSX` và bị báo `zip_layout`.

## Rollback

```sh
~/bridge-tools/bridge-tools rollback
```

Về bản trước một bước, ngay sau một lần deploy. Khi nào giữ DB, khi nào phải khôi phục bản sao và mất dữ liệu gì: mục "Rollback" của `docs/operations/README.md`.

**Quay lại bằng tay** khi lệnh in `rollback=failed` hoặc `revert=failed`, hoặc khi `bridge-tools` của bản mới không chạy được:

1. Mở `~/bridge-tools/releases`, chọn id bản muốn chạy (thư mục có `apps/app/web/dist/index.html`). Sửa `~/bridge-tools/current.txt` thành id đó, chép `releases/<id>/scripts/service/launcher.mjs` đè lên `~/bridge-tools/launcher.mjs`, xoá `~/bridge-tools/deploy.json`. Từ lúc này lệnh `bridge-tools` chạy bằng code của bản đó.
2. `~/bridge-tools/bridge-tools stop`. Vẫn lỗi thì `launchctl kill SIGKILL gui/$(id -u)/local.bridge-tools`, rồi mở Activity Monitor tắt nốt `node` của app.
3. Cần khôi phục DB (`service.log` báo `schema_too_new`): làm bước 3 và 4 ở phần A của mục "Khôi phục từ bản sao" trong `docs/operations/README.md`. **Chỉ đụng vào các file `app.db*` khi `http://localhost:4317` không còn trả lời và Activity Monitor không còn `node` của app**, không thì DB có thể hỏng.
4. `~/bridge-tools/bridge-tools start`, rồi xem `status` và trang `/status`.

### Gỡ rồi cài lại mà giữ dữ liệu

Dùng cho bản cài từ trước khi có 182 (không có `deploy`, `rollback`, báo `unsupported_platform`) và khi gặp `node_missing`:

1. `~/bridge-tools/bridge-tools stop`
2. Chép cả thư mục `~/.local/share/gh-issue-translator` ra chỗ khác. Chỉ chép `app.db` là thiếu: dữ liệu mới nhất có thể còn nằm ở `app.db-wal`.
3. `~/bridge-tools/bridge-tools uninstall`
4. Chép `config/claude-cli.local.json` sang mã nguồn mới, rồi làm lại mục Cài từ đó, với đúng `--dir`, `--port` đã dùng. Lần cài đầu có đặt `APP_DATA_DIR` thì `export` lại đúng giá trị đó trước khi cài (xem trong `~/bridge-tools/service.json`), nếu không app sẽ mở thư mục dữ liệu mặc định và trông như mất dữ liệu.

## Xem log

| Nơi | Nội dung |
|---|---|
| `~/bridge-tools/logs/service.log` | Dòng `[launcher] …` và lỗi khởi động của app |
| `~/bridge-tools/logs/launchd.log` | Lỗi khi node không chạy nổi launcher; bình thường rỗng |
| `~/bridge-tools/logs/install.log` | Đầu ra của `pnpm install`, `pnpm build` lúc cài và lúc deploy |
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
| `[deploy] FAIL zip_not_found`, trong Downloads chỉ có thư mục, không có file `.zip` | Safari đã tự giải nén | Mục "Safari tự giải nén zip" |
| `[deploy] FAIL zip_not_found` hoặc `zip_corrupt` dù file `.zip` có trong Downloads | macOS đang chặn Terminal đọc Downloads (đã bấm từ chối ở hộp thoại lần đầu) | System Settings > Privacy & Security > Files & Folders, bật Downloads cho Terminal, mở Terminal mới rồi chạy lại. Hoặc chuyển zip sang thư mục khác trong home và chỉ đường dẫn |
| `[deploy] FAIL zip_path_not_absolute` | Đường dẫn zip không bắt đầu bằng `/` | Kéo thả file zip vào cửa sổ Terminal |
| `[deploy]` hoặc `[rollback] FAIL node_missing` | Đường dẫn node đã ghi lúc cài không còn (vd xoá bản node cũ của nvm, fnm). App đang chạy không bị dừng, nhưng sẽ không lên lại được sau khi dừng | Mục "Gỡ rồi cài lại mà giữ dữ liệu" |
| `[deploy] FAIL step=pnpm_install exit=127` | Không thấy `pnpm` trong PATH đã ghi lúc cài và PATH của Terminal | Cài lại `pnpm` (mục Chuẩn bị) hoặc thêm thư mục chứa nó vào `env.PATH` trong `service.json`, rồi chạy lại |
| `[deploy] WARN desktop_shortcut_failed` | macOS chặn Terminal ghi lên Desktop | Vô hại. Muốn có lối tắt: bật Desktop cho Terminal ở Files & Folders như trên; lần deploy sau tự ghi |
| `/status` báo không tìm thấy `gh` | Cài `gh` sau khi đã cài app, ở thư mục chưa có trong PATH đã chép | Thêm thư mục đó vào `env.PATH` trong `service.json` rồi `restart` |

Nguồn của phần cài đặt macOS (đọc 2026-12-24): Apple Support `mchlp1168` (Energy), `102316` (tự đăng nhập, FileVault), `mh15189` (Login Items), `ibrw1072` (Safari tự mở file tải về), `mchld5a35146` (Files & Folders), Apple Technote TN3179 (Local Network). Các dòng về LaunchAgent, deploy và rollback chưa được thử trên Mac thật: bảng M ở `docs/spikes/diagnose.md`, mục "Kiểm chạy nền trên macOS (179, 182)".
