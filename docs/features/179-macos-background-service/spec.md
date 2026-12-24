# 179 — Cài và chạy nền trên macOS

- Trạng thái: draft (kế hoạch implement viết khi tới lượt)
- Tool: platform
- Context: không có context mới; CLI vận hành (`apps/app/src/cli/service/`) và launcher (`scripts/service/launcher.mjs`), ngoài process app
- Cần UI: không
- Cỡ: M. Phụ thuộc 181. Deploy và rollback tách sang 182

## User story
Là admin chuyển máy chạy app sang Mac mini, tôi muốn cài, chạy, dừng, xem tình trạng và gỡ app trên macOS bằng đúng bộ lệnh đang dùng trên Windows, để vận hành như cũ mà máy Windows vẫn dùng được.

## Hành trình
Admin mở Terminal trên Mac, vào thư mục mã nguồn, chạy `pnpm -s service install`, thấy `[service] OK install …`, mở `http://localhost:4317`. Về sau dùng `~/bridge-tools/bridge-tools <lệnh>`. Khi lỗi: dòng `FAIL <mã>` như Windows, tra bảng trong README vận hành.

## Hiện trạng (đã đọc code)
- `install` dừng ở `unsupported_platform` khi khác `win32`. `servicePaths` và các use case ghép đường dẫn bằng `path.win32`. `main.ts` luôn lắp adapter PowerShell.
- Port đã đủ để thay adapter: `TaskScheduler`, `AppProcesses`, `UserFolders`, `PackageManager`.
- `pnpmCommand` không nhận pnpm bản standalone trên macOS vì file không có đuôi.
- `process.execPath` của Node cài bằng Homebrew có thể nằm trong thư mục có số phiên bản. Ghi đường dẫn đó vào `service.json` thì lần `brew upgrade` sau app không chạy được (Cần kiểm chứng: M9).
- Trên Windows, biến CA/proxy đặt bằng `setx` ở mức user và task tự thấy. launchd không có chỗ tương đương.

## Giả định
"Build phía Windows vẫn đáp ứng được" = Windows vẫn cài, build, deploy như hôm nay từ cùng mã nguồn và cùng zip GitHub. Không làm cách hiểu kia (build trên Windows rồi mang bản dựng sang Mac): `esbuild` và `rollup` có phần nhị phân riêng cho từng hệ điều hành, nên Mac vẫn phải tự `pnpm install`.

## Acceptance criteria

```gherkin
Scenario: AC-1 Cài trên macOS
  Given macOS, có config.json hợp lệ, đã biết máy chủ GitHub, chưa cài lần nào
  When chạy "pnpm -s service install" từ thư mục mã nguồn
  Then dựng release, chạy pnpm install và pnpm build, đăng ký LaunchAgent, chạy app, chờ app trả lời tối đa 60 giây
  And thư mục cài mặc định là "<home>/bridge-tools"
  And in "[service] OK install release=<id> port=4317" rồi "[service] dir=<thư mục cài>"
  And --dir, --port, --commit và các lỗi kiểm trước giữ nguyên mã như Windows

Scenario: AC-2 Tự chạy khi đăng nhập
  Given đã cài
  When đọc định nghĩa đã đăng ký
  Then đó là LaunchAgent của đúng user, chạy "<node> <installRoot>/launcher.mjs" lúc đăng nhập, không cần quyền admin
  And không giới hạn thời gian chạy và không tự chạy lại khi app thoát (như Windows)
  And đường dẫn có dấu cách, "&" hoặc chữ Việt vẫn cho file plist hợp lệ

Scenario: AC-2b Không có phiên đồ hoạ
  Given chạy install qua SSH khi chưa ai đăng nhập vào màn hình Mac
  When kiểm trước
  Then in "[service] FAIL install no_gui_session" kèm việc phải đăng nhập vào màn hình, mã thoát 2, chưa ghi gì

Scenario: AC-3 App nền có đủ biến môi trường như Terminal
  Given launchd không đọc PATH và biến môi trường của Terminal
  When cài trên macOS
  Then service.json.env có PATH gồm thư mục của node, /opt/homebrew/bin, /usr/local/bin, <home>/.local/bin và các thư mục hệ thống
  And service.json.env.APP_DATA_DIR là dataDir đã dùng khi kiểm trước, kể cả khi phiên cài đặt XDG_DATA_HOME
  And NODE_EXTRA_CA_CERTS, HTTPS_PROXY, NODE_USE_ENV_PROXY, NO_PROXY nếu có trong phiên cài thì được chép vào service.json.env
  And service.json có quyền 0600
  And trên Windows service.json.env không thêm gì so với hiện nay

Scenario: AC-4 Nâng cấp Node không làm hỏng bản cài
  Given node trong PATH là "/opt/homebrew/bin/node", trỏ tới cùng file với process.execPath trong thư mục Cellar
  When cài
  Then service.json.nodePath là "/opt/homebrew/bin/node"
  And không có mục nào trong PATH trỏ tới cùng file thì dùng process.execPath

Scenario: AC-5 Dừng, chạy, khởi động lại, tình trạng, gỡ, tài khoản
  Given đã cài trên macOS
  When chạy "<installRoot>/bridge-tools" với stop, start, restart, status, uninstall hoặc user
  Then dòng kết quả và mã thoát giống Windows
  And stop dừng cả launcher, app và mọi process con cháu (gh, claude), rồi chờ cổng đóng tối đa 15 giây
  And stop không gỡ LaunchAgent; app nằm im tới lần đăng nhập sau hoặc tới khi start
  And có file plist mà LaunchAgent chưa được nạp thì status in "task=ready" và start tự nạp rồi chạy
  And LaunchAgent bị tắt trong System Settings thì status in "task=disabled", start in FAIL task_disabled kèm chỗ bật lại
  And đăng ký xong mà app đã tự chạy thì install vẫn OK, không chạy thêm app thứ hai
  And status in "last_run=unknown" khi app đã cài, vì launchd không cho biết giờ chạy cuối
  And uninstall gỡ LaunchAgent, giữ nguyên thư mục cài và dataDir

Scenario: AC-6 Nhận mọi cách cài pnpm phổ biến
  Given npm_execpath là file pnpm.cjs/.mjs, hoặc file chạy không đuôi (pnpm standalone)
  When cài trên macOS
  Then dùng được cả hai
  And trên Windows đường dẫn không đuôi vẫn bị báo not_via_pnpm như hiện nay

Scenario: AC-7 Windows không đổi
  When chạy toàn bộ test hiện có của CLI service và launcher
  Then mọi khẳng định cũ vẫn đúng, không phải sửa: đường dẫn, script PowerShell, service.json, bridge-tools.cmd, dòng in ra

Scenario: AC-8 Chỗ chưa hỗ trợ báo rõ
  When chạy install trên Linux, hoặc deploy, rollback trên macOS trước khi có 182
  Then in FAIL unsupported_platform, mã thoát 2, không ghi gì

Scenario: AC-9 Hướng dẫn cho máy để bàn làm server
  When đọc docs/operations/README.md
  Then có phần macOS: cài công cụ, cài app, xem log, mở LAN, và bảng "sau khi mất điện"
  And bảng đó nói rõ: chống ngủ, tự bật lại, FileVault và tự đăng nhập, app chỉ chạy sau khi đã đăng nhập
  And bảng lỗi có dòng: gh, Jira hoặc LiteLLM trong mạng nội bộ chạy được ở Terminal mà app nền không kết nối được, do quyền Local Network, kèm chỗ bật
```

| AC | Khoá bằng |
|---|---|
| AC-1, 2b, 3, 4, 8 | unit (fake), `install-service.test.ts` |
| AC-2 | unit hàm dựng plist và hàm đọc kết quả `launchctl`; `plutil -lint` ở bảng M1 |
| AC-5 | unit (fake), test adapter với `launchctl` và `ps` giả |
| AC-6 | unit, `pnpm-command.test.ts` |
| AC-7 | toàn bộ test cũ của CLI service và launcher |
| AC-9 | soát ở bước review |

Không có e2e: không đổi màn hình nào. AC-1, 2, 5 trên máy thật: bảng dưới.

### Bảng kiểm trên Mac mini thật
| # | Làm | Mong đợi |
|---|---|---|
| M1 | Cài lần đầu, mở `localhost:4317` | AC-1; ghi lại macOS có hiện hộp thoại nào |
| M2 | Khởi động lại máy, đăng nhập | App lên trong 1 phút, không mở Terminal |
| M3 | Xem `/status` khi app chạy nền | `gh` và cách gọi model đang dùng đều OK (đọc được keychain, đúng PATH). Ghi lại macOS có hỏi quyền Local Network không; từ chối rồi bật lại để biết lỗi trông thế nào |
| M4 | `stop` lúc đang dịch | Không còn `node`, `claude`, `gh` của app |
| M5 | Dừng nóng `node` của app rồi `status`, `start` | `last_result` khác 0, `start` OK |
| M5b | Tắt app trong System Settings, Login Items | `status` in `task=disabled` |
| M8 | Bật LAN, mở từ máy khác | Vào được trang đăng nhập; ghi lại hộp thoại firewall |
| M9 | `brew upgrade node`, rồi `restart` | App vẫn lên |
| M10 | Rút điện, cắm lại | Đúng như bảng "sau khi mất điện" |
| M11 | Để qua đêm không đụng máy | App vẫn trả lời, `[poll]` đều |

### Thử sớm ngay sau story này (không chặn chiến dịch)
Mục đích: biết sớm macOS có chỗ nào khác dự đoán, trước khi làm 180 và 183. Dùng dữ liệu thử, không đụng máy Windows.

1. Trên Mac: cài công cụ, đăng nhập `gh`, giải nén zip GitHub, `pnpm install`.
2. `export APP_DATA_DIR="$HOME/bridge-tools-try-data"`, tạo thư mục đó với `config.json` chỉ có `{ "ghHost": "<máy chủ>" }`.
3. `pnpm -s service install`, mở `http://localhost:4317`, tạo admin thử, thêm một board.
4. Làm M1, M2, M3, M5, M9. Ghi lại dòng lỗi và hộp thoại của macOS.
5. Gỡ sạch: `~/bridge-tools/bridge-tools uninstall`, rồi xoá `~/bridge-tools`, `~/bridge-tools-try-data` và mở Terminal mới.

## Quyết định
- LaunchAgent, bố cục cài, `dataDir`, PATH, cách dừng: ADR-0073 (`docs/architecture/adr/0073-macos-launch-agent-service.md`, Proposed).
- App không đổi cài đặt hệ thống. Chống ngủ, tự bật lại sau mất điện, FileVault, firewall, đăng nhập `gh` và `claude` nằm trong hướng dẫn.
- Đổi trong code giữ mặc định Windows, macOS là nhánh thêm vào, để test cũ không phải sửa. Launcher không bù `APPDATA`/`LOCALAPPDATA` khi chạy trên macOS.
- **Không có CI macOS** (user chốt 2026-12-24: Mac mini là máy công ty, không build qua GitHub Actions). macOS chỉ được thử trên máy thật của user bằng bảng M; mục "Thử sớm" vì thế quan trọng hơn.
- Mac mini là máy công ty: chính sách quản lý thiết bị có thể chặn mục chạy nền, USB, Homebrew hoặc quyền Local Network. Kiểm ở "Thử sớm".

## Ngoài phạm vi
- **Thông báo macOS.** App không hiện toast trên Mac; `app.log` có `[toast] FAIL` cho mỗi issue mới. Chuông trong app vẫn đủ. Cần thì làm story riêng: thông báo gửi bằng `osascript` có thể không mở được link khi bấm (Cần kiểm chứng), nên phải chọn công cụ trước.
- Tự chạy lại khi app chết (Windows cũng không có), chạy khi chưa đăng nhập, hỗ trợ Linux.
- Dừng cây process khi timeout hoặc huỷ một lần dịch trên macOS (`kill-process-tree.ts` chỉ dừng process con trực tiếp). `stop` không dính.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-24 | Spec draft, 9 AC, ADR-0073 Proposed |
| 1b Tư vấn | 2026-12-24 | advisor (solution): quyền Local Network, stop không gỡ LaunchAgent, mã no_gui_session, trạng thái chưa nạp và bị tắt, service.json 0600, cho user thử Mac sớm; quyết theo khuyến nghị. Chưa qua GATE 1 |
