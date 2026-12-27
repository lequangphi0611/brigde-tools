# 179 — Cài và chạy nền trên macOS

- Trạng thái: done
- Tool: platform
- Context: không có context mới; CLI vận hành (`apps/app/src/cli/service/`) và launcher (`scripts/service/launcher.mjs`), ngoài process app
- Cần UI: không
- Cỡ: M. Phụ thuộc 181 (xong). Deploy và rollback ở 182

## User story
Là admin chuyển máy chạy app sang Mac mini, tôi muốn cài, chạy, dừng, xem tình trạng và gỡ app trên macOS bằng đúng bộ lệnh đang dùng trên Windows, để vận hành như cũ mà máy Windows vẫn dùng được.

## Hành trình
Admin mở Terminal trên Mac, vào thư mục mã nguồn, chạy `pnpm -s service install`, thấy `[service] OK install …`, mở `http://localhost:4317`. Về sau dùng `~/bridge-tools/bridge-tools <lệnh>`. Khi lỗi: dòng `FAIL <mã>` như Windows, tra bảng trong hướng dẫn macOS.

## Ràng buộc và giả định
- Mac mini là **máy công ty**: có thể không có Homebrew, không có quyền admin, và bị quản lý từ xa. `node`, `gh`, `claude`, `pnpm` có thể nằm ở bất cứ đâu (gói `.pkg`, nvm, fnm, Volta, thư mục trong home). Quy tắc: **chạy được trong Terminal lúc cài thì chạy được trong app nền.**
- Không có CI macOS (user chốt). Mọi thứ phải kiểm được trên Linux bằng lệnh giả; phần còn lại nằm ở bảng M.
- "Build phía Windows vẫn đáp ứng được" = Windows vẫn cài, build, deploy như hôm nay từ cùng mã nguồn.

## Acceptance criteria

```gherkin
Scenario: AC-1 Cài trên macOS
  Given macOS, có config.json hợp lệ, đã biết máy chủ GitHub, chưa cài lần nào
  When chạy "pnpm -s service install" từ thư mục mã nguồn
  Then dựng release, chạy pnpm install và pnpm build, đăng ký LaunchAgent, chạy app, chờ app trả lời tối đa 60 giây
  And thư mục cài mặc định là "<home>/bridge-tools"
  And in "[service] OK install release=<id> port=4317" rồi "[service] dir=<thư mục cài>"
  And --dir, --port, --commit và các lỗi kiểm trước giữ nguyên mã và thứ tự như Windows
  And --dir nằm trong Desktop, Documents hoặc Downloads của home thì FAIL install_dir_invalid reason=protected, vì macOS chặn app nền đọc ở đó
  And không ghi gì lên Desktop và không WARN về lối tắt (lối tắt thuộc 182)

Scenario: AC-2 Tự chạy khi đăng nhập
  Given đã cài
  When đọc file plist đã ghi
  Then đó là LaunchAgent của đúng user, chạy "<node> <installRoot>/launcher.mjs" lúc đăng nhập, không cần quyền admin
  And không giới hạn thời gian chạy và không tự chạy lại khi app thoát (như Windows)
  And đường dẫn có dấu cách, "&", "<" hoặc chữ Việt vẫn cho XML hợp lệ, đọc ngược ra đúng đường dẫn

Scenario: AC-2b Không có phiên đồ hoạ
  Given chạy install qua SSH khi chưa ai đăng nhập vào màn hình Mac
  When kiểm trước
  Then in "[service] FAIL install no_gui_session" kèm một dòng nói phải đăng nhập vào màn hình Mac, mã thoát 2, chưa ghi gì

Scenario: AC-3 App nền có đủ biến môi trường như Terminal
  Given launchd không đọc PATH và biến môi trường của Terminal
  When cài trên macOS
  Then service.json.env.PATH gồm thư mục của node, mọi thư mục trong PATH của phiên cài, rồi các thư mục mặc định; không trùng
  And PATH đó không có thư mục tương đối, thư mục chứa "node_modules", thư mục nằm trong mã nguồn, hay thư mục tạm chỉ sống theo cửa sổ Terminal
  And service.json.env.APP_DATA_DIR là dataDir đã dùng khi kiểm trước, kể cả khi phiên cài đặt XDG_DATA_HOME
  And biến CA/proxy và biến chỉ chỗ cấu hình của gh, claude nếu có trong phiên cài thì được chép vào
  And biến chứa token (GH_TOKEN, GH_ENTERPRISE_TOKEN, ANTHROPIC_API_KEY…) không bao giờ được chép
  And service.json có quyền 0600
  And trên Windows service.json.env không thêm gì so với hiện nay

Scenario: AC-4 Đường dẫn node bền
  Given một thư mục trong PATH có "node" trỏ tới cùng file với process.execPath
  When cài
  Then service.json.nodePath là đường dẫn trong PATH đó (vd "/opt/homebrew/bin/node" thay cho đường dẫn có số phiên bản trong Cellar)
  And thư mục bị AC-3 loại thì không được chọn
  And không có mục nào khớp (nvm, fnm, Volta) thì dùng process.execPath

Scenario: AC-5 Dừng, chạy, khởi động lại, tình trạng, gỡ, tài khoản
  Given đã cài trên macOS
  When chạy "<installRoot>/bridge-tools" với stop, start, restart, status, uninstall hoặc user
  Then dòng kết quả và mã thoát giống Windows
  And stop dừng cả launcher, app và mọi process con cháu (gh, claude), rồi chờ cổng đóng tối đa 15 giây
  And stop không gỡ LaunchAgent; app nằm im tới lần đăng nhập sau hoặc tới khi start
  And có file plist mà LaunchAgent chưa được nạp thì status in "task=ready" và start tự nạp rồi chạy
  And LaunchAgent bị tắt thì status in "task=disabled", start in FAIL task_disabled kèm một dòng chỉ chỗ bật lại
  And đăng ký xong mà app đã tự chạy thì install vẫn OK, không chạy thêm app thứ hai
  And status in "last_run=unknown" khi đã cài, vì launchd không cho biết giờ chạy cuối; chưa cài vẫn là "never"
  And uninstall gỡ LaunchAgent và xoá file plist, giữ nguyên thư mục cài và dataDir
  And lệnh chạy được từ mọi thư mục, khi thư mục cài có dấu cách, và khi current.txt không có xuống dòng cuối

Scenario: AC-6 Nhận mọi cách cài pnpm phổ biến
  Given npm_execpath là file pnpm.cjs/.mjs, hoặc file chạy không đuôi (pnpm standalone)
  When cài trên macOS
  Then dùng được cả hai
  And trên Windows đường dẫn không đuôi vẫn bị báo not_via_pnpm như hiện nay

Scenario: AC-7 Windows không đổi
  When chạy toàn bộ file test có sẵn của CLI service và launcher
  Then tất cả xanh mà không file test cũ nào bị sửa

Scenario: AC-8 Chỗ chưa hỗ trợ báo rõ
  When chạy install trên Linux, hoặc deploy, rollback trên macOS trước khi có 182
  Then in FAIL unsupported_platform, mã thoát 2, không ghi gì

Scenario: AC-9 Hướng dẫn cho máy để bàn làm server
  When đọc docs/operations/macos.md
  Then có: cài công cụ khi có và khi không có Homebrew, cài app, lệnh vận hành, xem log, mở LAN, gỡ, và bảng lỗi riêng của macOS
  And bảng "sau khi mất điện" nói rõ: chống ngủ, tự bật lại, FileVault bật thì phải có người mở khoá, app chỉ chạy sau khi đã đăng nhập
  And nói rõ việc nào cần quyền admin, để user nhờ IT nếu không có
  And bảng lỗi có dòng: gh, Jira hoặc LiteLLM trong mạng nội bộ chạy được ở Terminal mà app nền không kết nối được, do quyền Local Network, kèm chỗ bật
  And bảng lỗi có dòng: gh chạy được ở Terminal nhờ biến token mà app nền báo chưa đăng nhập, kèm lệnh đăng nhập
```

## Thiết kế

### 1. Tách theo nền tảng (182 dùng lại)
Một object thuần cho mỗi hệ điều hành, đặt ở `domain/service-platform.ts`:

| Trường | Windows (giá trị hiện có) | macOS |
|---|---|---|
| `path` | `path.win32` | `path.posix` |
| `paths` | `servicePaths` hiện có | cùng hàm dựng, ghép bằng posix |
| `defaultInstallDir(home)` | `C:\tools\bridge-tools` | `<home>/bridge-tools` |
| `command` | `bridge-tools.cmd`, `bridgeToolsCmd` | `bridge-tools`, script sh, quyền 0755 |
| `shortcut` | `Deploy Bridge Tools.cmd` | `null` (182 điền) |

- `servicePlatform(platform)` trả object đó cho `win32`, `darwin`; hệ khác trả `null`, tức `unsupported_platform`.
- `service-paths.ts` thêm hàm `makeServicePaths(pathApi)`. `servicePaths` vẫn được export và vẫn là bản Windows.
- Use case có `environment.platform` (install; deploy và rollback ở 182) lấy object từ đó. Use case không có (`start`, `stop`, `status`, `uninstall`) và `stopApp` nhận tham số tuỳ chọn `platform`, mặc định Windows. Nhờ vậy test cũ không phải truyền gì thêm.
- `deploy-service.ts`, `rollback-service.ts`, `release-switch.ts` **không đổi** ở story này.
- `infrastructure/platform-adapters.ts` dựng bộ adapter: `darwin` dùng bộ macOS, mọi hệ khác dùng bộ PowerShell như hiện nay. `main.ts` chỉ gọi hàm này.

### 2. Port thêm vào, không sửa nghĩa cũ
| Port | Thêm | Windows |
|---|---|---|
| `TaskScheduler.register` | nhận thêm `LaunchAgentDefinition` (phân biệt bằng `kind: "launch-agent"`) | nhận nhầm loại thì ném `bad_definition` |
| `TaskScheduler.preflight?()` | tuỳ chọn; trả mã lỗi hoặc `null` | không cài đặt, coi là `null` |
| `TaskInfo.lastRunUnknown?` | tuỳ chọn | không đặt, vẫn in `never` |
| `InstallFiles.writeText` | tham số thứ ba tuỳ chọn `mode` | không truyền |
| `InstallEnvironment.realpath?` | tuỳ chọn, để so node trong PATH | không truyền |

File có `mode` phải mang đúng quyền **trước** khi có nội dung, kể cả khi file cũ đã tồn tại với quyền rộng hơn.

### 3. LaunchAgent
File `~/Library/LaunchAgents/local.bridge-tools.plist`, quyền 0644. `TASK_NAME` và `service.json.taskName` vẫn là `Bridge Tools`; adapter tự đổi sang nhãn `local.bridge-tools`.

| Khoá | Giá trị |
|---|---|
| `Label` | `local.bridge-tools` |
| `ProgramArguments` | `[nodePath, <installRoot>/launcher.mjs]` |
| `WorkingDirectory` | `installRoot` |
| `RunAtLoad` | `true` |
| `KeepAlive` | `false` |
| `StandardErrorPath` | `<installRoot>/logs/launchd.log` (lỗi khi node không chạy nổi launcher) |

Biến môi trường không nằm trong plist mà ở `service.json` (0600), launcher đã áp sẵn.

### 4. Lệnh `launchctl` cho từng thao tác
Gọi `/bin/launchctl` không qua shell, có timeout. `D` = `gui/<uid>`, `S` = `D/local.bridge-tools`.

| Thao tác | Lệnh | Xử lý |
|---|---|---|
| `preflight` | `print D` | Khác 0 → `no_gui_session` |
| `query` | `print S`; nếu không đang chạy thì thêm `print-disabled D` | Bảng trạng thái dưới |
| `register` | ghi plist; đã nạp thì `bootout S`; `enable S`; `bootstrap D <plist>` | `RunAtLoad` có thể làm app chạy ngay. `bootstrap` lỗi mà job chưa nạp thì ném lỗi, và xoá plist nếu lần này mới ghi, để cài lại được |
| `run` | `query` trước. Đang chạy → xong. Chưa nạp → `bootstrap D <plist>`. Rồi nếu vẫn chưa chạy → `kickstart S` | Lệnh báo lỗi nhưng job đang chạy thì coi là được; sau `kickstart` chờ pid hiện tối đa 2 giây |
| `end` | `kill SIGKILL S` | Lỗi mà `query` thấy không chạy thì coi là được |
| `unregister` | `bootout S`, chờ hết nạp tối đa 5 giây, xoá plist | Chưa nạp thì chỉ xoá plist. Vẫn còn nạp thì ném lỗi và giữ plist |

`enable` chỉ có trong `register`, vì cài lại là yêu cầu chạy rõ ràng của user. `start` không tự bật lại thứ user đã tắt.

Trạng thái, xét từ trên xuống:

| Điều kiện | `state` |
|---|---|
| `print S` được và có `pid` ở mức ngoài cùng | `running` |
| Có plist hoặc đang nạp, và bị tắt trong `print-disabled` | `disabled` |
| Đang nạp, hoặc có plist | `ready` |
| Còn lại | `missing` |

- Chỉ đọc `pid` và `last exit code` ở **mức ngoài cùng** của `print`; các khối con cũng có dòng `state`.
- `print-disabled` nhận cả hai dạng `=> disabled` và `=> true`.
- `last exit code` không phải số ("never exited", bị tín hiệu) → `lastResult = null`.
- Mẫu đầu ra trong test viết theo hiểu biết hiện có, chưa phải bản chụp từ Mac thật. Đọc không ra thì trả "không biết", không ném.

### 5. Process của app
- Tìm bằng `/bin/ps -axww -o pid=,ppid=,command=`. Khớp khi dòng lệnh có `--import tsx <gốc>/releases/` và `/apps/app/src/main.ts`, với `<gốc>` là đường dẫn cài hoặc realpath của nó, không phân biệt hoa/thường (APFS). Chạy `ps` với `LC_ALL=en_US.UTF-8` (qua `/usr/bin/env`), vì locale C làm hỏng chữ Việt trong dòng lệnh. Có `--import tsx` để không dừng nhầm trình soạn thảo đang mở file đó.
- Dừng cây: chụp bảng process một lần, gom con cháu theo `ppid`, SIGKILL từ gốc xuống. Process đã chết thì bỏ qua.
- launchd tự dừng nhóm process của job khi job chết (launchd.plist(5)), nên app có thể chết trước khi tìm thấy và con của nó thành mồ côi. Vì vậy `stop` chụp cây process **trước** `end` (`AppProcesses.capture`), sau đó dừng cứng những process trong bản chụp còn sống. Windows không cài đặt bước này.

### 6. PATH, node và biến được chép
1. `nodePath`: duyệt PATH của phiên, bỏ thư mục bị loại, lấy `<thư mục>/node` đầu tiên có realpath bằng realpath của `process.execPath`; không có thì `process.execPath`.
2. `PATH` = thư mục của `nodePath`, thư mục của `process.execPath`, các thư mục còn lại trong PATH của phiên theo thứ tự, rồi `/opt/homebrew/bin`, `/usr/local/bin`, `<home>/.local/bin`, `/usr/bin`, `/bin`, `/usr/sbin`, `/sbin`.
3. Loại thư mục: tương đối, rỗng, có đoạn `node_modules` (pnpm tự chèn khi chạy script), nằm trong thư mục mã nguồn, có đoạn `fnm_multishells`, hoặc dưới `/tmp`, `/private/tmp`, `/var/folders`, `/private/var/folders`.
4. Biến được chép, danh sách cố định:
   - CA/proxy: `NODE_EXTRA_CA_CERTS`, `NODE_USE_SYSTEM_CA`, `NODE_USE_ENV_PROXY`, `HTTPS_PROXY`, `HTTP_PROXY`, `NO_PROXY` và dạng chữ thường của ba biến proxy;
   - chỗ cấu hình: `GH_CONFIG_DIR`, `XDG_CONFIG_HOME`, `CLAUDE_CONFIG_DIR`.

Cài thêm công cụ ở thư mục mới sau khi đã cài app: sửa `env.PATH` trong `service.json` rồi `restart`, hoặc cài lại.

### 7. Mã lỗi mới
| Dòng | Khi nào | Mã thoát |
|---|---|---|
| `FAIL install no_gui_session` | Chưa ai đăng nhập vào màn hình Mac | 2 |
| `FAIL install step=preflight code=<mã>` | Không gọi được `launchctl` lúc kiểm trước | 1 |
| `FAIL node_missing` (từ `bridge-tools`) | Node đã ghi lúc cài không còn, và Terminal cũng không có `node` | 2 |
| `FAIL install install_dir_invalid reason=protected` | `--dir` trong Desktop, Documents, Downloads | 2 |
| `… step=register_task code=<mã>`, `… run_task code=<mã>` | `launchctl` từ chối. Mã: `no_gui_session`, `launchctl_not_found`, `launchctl_timeout`, `bootstrap_<n>`, `kickstart_<n>`, `kill_<n>`, `bootout_<n>`, `plist_write` | 1 |
| `last_result=0x4e:…` | launchd không chạy được node (đường dẫn node đã đổi): cài lại. Bảng riêng của macOS, không đổi bảng Windows | – |

Không đưa stderr của `launchctl` ra dòng `[service]`. `preflight` chạy ngay trước chỗ kiểm `already_installed`, sau mọi kiểm đầu vào.

### 8. Launcher
`runLauncher` nhận `platform`, mặc định `process.platform`; là `darwin` thì không bù `APPDATA`/`LOCALAPPDATA`. Linux giữ hành vi cũ, vì test cũ chạy trên Linux dựa vào đó.

## Khoá bằng gì
Test macOS nằm ở **file mới** `*.darwin.test.ts` cạnh code, không thêm vào file cũ.

| AC | Trên Linux | Chỉ kiểm được trên Mac |
|---|---|---|
| AC-1, 2b, 3, 4, 8 | unit với fake, `install-service.darwin.test.ts` | M1, M9 |
| AC-2 | unit dựng plist, đọc ngược XML | M2 |
| AC-5 | unit từng lệnh với fake; adapter với `fake-launchctl.mjs` có trạng thái (nạp, chạy, tắt, không có phiên); **chạy thật** script `bridge-tools` bằng `/bin/sh` với node giả; **chạy thật** `ps` và dừng một cây process | M3, M4, M5, M5b |
| AC-6 | unit | M1 |
| AC-7 | test cũ, xem dưới | – |
| AC-9 | soát ở bước review | M8, M10, M11 |

Không có e2e: không đổi màn hình nào.

**Chứng minh Windows không đổi (AC-7), cả ba phải đạt:**
1. `git diff --stat <commit đầu story> -- 'apps/app/src/cli/**/*.test.ts' 'scripts/service/*.test.ts'` chỉ có file mới, không file cũ nào.
2. Mọi file test cũ xanh. Chúng đã khoá script PowerShell, `service.json`, `bridge-tools.cmd`, đường dẫn và dòng in ra.
3. `testing/fakes.ts` và `testing/setup.ts` chỉ thêm tham số tuỳ chọn, mặc định vẫn Windows.

Test cũ nào phải sửa mới xanh thì dừng và báo, không sửa.

### Bảng kiểm trên Mac mini thật
| # | Làm | Mong đợi |
|---|---|---|
| M1 | Cài lần đầu, mở `localhost:4317` | AC-1. Ghi lại mọi hộp thoại, và macOS có báo chặn mục chạy nền không (máy công ty có thể bị chính sách chặn) |
| M2 | Khởi động lại máy, đăng nhập | App lên trong 1 phút, không mở Terminal |
| M3 | Xem `/status` khi app chạy nền, dịch thử một issue tiếng Nhật | `gh` và cách gọi model đều OK, bản dịch không lỗi chữ. Ghi lại macOS có hỏi quyền Local Network không; từ chối rồi bật lại để biết lỗi trông thế nào |
| M4 | `stop` lúc đang dịch | Không còn `node`, `claude`, `gh` của app |
| M5 | Dừng nóng process `main.ts` của app rồi `status`, `start` | `last_result` khác 0, `start` OK |
| M5b | Tắt app trong System Settings, Login Items | `status` in `task=disabled`. Không phải thì ghi lại dòng `status` và `start` in ra |
| M8 | Bật LAN, mở từ máy khác | Vào được trang đăng nhập; ghi lại hộp thoại firewall |
| M9 | Nâng cấp node đúng cách đã cài, rồi `restart` | App vẫn lên; với nvm, fnm: lên tới khi xoá bản node cũ |
| M10 | Rút điện, cắm lại | Đúng như bảng "sau khi mất điện" |
| M11 | Để qua đêm không đụng máy | App vẫn trả lời, `[poll]` đều |

Khi M1 hoặc M5b lệch: chạy `launchctl print gui/$(id -u)/local.bridge-tools` và gõ lại các dòng `pid`, `state`, `last exit code`.

### Thử sớm ngay sau story này (không chặn chiến dịch)
Mục đích: biết sớm macOS có chỗ nào khác dự đoán, trước khi làm 180 và 183. Dùng dữ liệu thử, không đụng máy Windows.

1. Trên Mac: cài công cụ, đăng nhập `gh`, giải nén zip GitHub, `pnpm install`.
2. `export APP_DATA_DIR="$HOME/bridge-tools-try-data"`, tạo thư mục đó với `config.json` chỉ có `{ "ghHost": "<máy chủ>" }`.
3. `pnpm -s service install`, mở `http://localhost:4317`, tạo admin thử, thêm một board.
4. Làm M1, M2, M3, M5, M9. Ghi lại dòng lỗi và hộp thoại của macOS.
5. Gỡ sạch: `~/bridge-tools/bridge-tools uninstall`, rồi xoá `~/bridge-tools`, `~/bridge-tools-try-data` và mở Terminal mới.

## Tác động domain
- **Thuật ngữ:** "Tác vụ chạy nền" gồm cả LaunchAgent (đã ghi). Không aggregate, event, migration.
- **ADR:** `docs/architecture/adr/0075-macos-launch-agent-service.md`.

## Hiệu năng
- Cỡ dữ liệu: không đọc DB; `status`, `stop` lọc danh sách process của máy bằng một lần `ps`.
- Request, hệ ngoài: không gọi GitHub, Jira, Slack; chỉ hỏi cổng app trên `127.0.0.1` mỗi 0,5 giây lúc chờ.
- Gọi AI: không.
- Chờ quá 1 giây: chờ app lên tối đa 60 giây, chờ dừng tối đa 15 giây; `pnpm` lúc cài tối đa 15 phút. Hết hạn thì in dòng `FAIL`. Chưa đo trên Mac thật (bảng M).

## Ngoài phạm vi
- **Thông báo macOS.** App không hiện toast trên Mac; `app.log` có `[toast] FAIL` cho mỗi issue mới. Chuông trong app vẫn đủ (user chấp nhận).
- Tự chạy lại khi app chết (Windows cũng không có), chạy khi chưa đăng nhập, hỗ trợ Linux.
- Dừng cây process khi timeout hoặc huỷ một lần dịch trên macOS (`kill-process-tree.ts` chỉ dừng process con trực tiếp). `stop` không dính.
- Chữ `bridge-tools.cmd` trong app (trang đăng nhập, dòng `[user]`): giữ nguyên, hướng dẫn macOS ghi lệnh tương ứng.
- App không đổi cài đặt hệ thống.

## Câu hỏi mở
Không còn.

## Kế hoạch implement
Mỗi bước một commit; sau mỗi bước `pnpm typecheck` và `pnpm test apps/app/src/cli scripts/service` xanh, không file test cũ nào đổi.

1. **Khung nền tảng.** `makeServicePaths`, `service-platform.ts` (chưa có script lệnh của macOS), thư mục cài mặc định, `reason=protected`. `FakeInstallFiles` nhận tuỳ chọn posix. Chưa use case nào dùng.
2. **Hàm thuần của macOS.** `launch-agent.ts` (định nghĩa, plist), `node-path.ts` (AC-4), `service-env.ts` (AC-3), script `bridge-tools` có test chạy thật bằng `/bin/sh`, `pnpmCommand(execPath, platform)` (AC-6), `describeLastResult(code, platform)`.
3. **Port thêm tuỳ chọn.** Bảng ở mục 2 phần Thiết kế; `NodeInstallFiles` đặt quyền, có test quyền thật trên Linux.
4. **Adapter `launchctl`.** `launchctl-output.ts` (đọc `print`, `print-disabled`), `LaunchdTaskScheduler`, `fake-launchctl.mjs` có trạng thái. Đủ các ca ở mục 4 phần Thiết kế, gồm mọi ca idempotent.
5. **Adapter process.** `PosixAppProcesses`, test với `ps` giả và với process thật trên Linux.
6. **`install`.** Dùng `servicePlatform`, `preflight`, env và quyền file mới; không lối tắt trên macOS. AC-1, 2b, 3, 4, 8.
7. **`start`, `stop`, `restart`, `status`, `uninstall`.** Tham số `platform`, `last_run=unknown`, dòng chỉ chỗ bật lại. AC-5.
8. **Launcher.** Tham số `platform`, test ở file mới.
9. **Lắp ráp.** `platform-adapters.ts`, `main.ts`, `PnpmPackageManager` nhận `platform`. Kiểm tay trên Linux: `install` vẫn in `unsupported_platform`.
10. **Chạy thử cả chuỗi trên Linux.** Test ghép use case thật, adapter thật và `fake-launchctl` trên thư mục tạm, `platform` tiêm là `darwin`, pnpm và app giả: install → status → stop → start → restart → uninstall.
11. **Tài liệu.** `docs/operations/macos.md` mới, link từ `docs/operations/README.md` và sửa dòng `unsupported_platform` ở đó; bảng M trong `docs/spikes/diagnose.md`; câu "chạy nền trên Windows" ở `CLAUDE.md` (giữ giới hạn 400 ký tự một dòng) và `docs/product/users.md`. AC-9.

**Cho 182:** điền `shortcut` của macOS; đổi chỗ chặn `win32` ở deploy và rollback sang `servicePlatform`; truyền `platform` vào `activateRelease`; `UserFolders` thật; nhánh gọi `pnpm` khi không có `npm_execpath`. Ở 179, `UserFolders` của macOS trả `null` cho cả hai thư mục.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-24 | Spec draft, 9 AC, ADR-0075 Proposed |
| 1b Tư vấn | 2026-12-24 | advisor (solution): quyền Local Network, stop không gỡ LaunchAgent, mã no_gui_session, trạng thái chưa nạp và bị tắt, service.json 0600, cho user thử Mac sớm; quyết theo khuyến nghị. Chưa qua GATE 1 |
| 1c Hoàn thiện | 2026-12-24 | Spec đầy đủ sau 181: thiết kế, lệnh `launchctl`, 11 bước. Tự chọn: chép cả PATH của phiên cài thay vì dựa vào Homebrew; không chép biến token; chặn thư mục cài trong Desktop/Documents/Downloads; hướng dẫn macOS ở file riêng |
| GATE 1 | 2026-12-24 | Orchestrator duyệt theo quyền uỷ chiến dịch. Biến proxy có thể chứa mật khẩu proxy: chấp nhận vì `service.json` là 0600; hướng dẫn macOS phải nói rõ |
| 2, 3 Design, e2e | 2026-12-24 | Bỏ qua: không đổi màn hình nào |
| 4 Implement | 2026-12-24 | Bước 1–3 xong: `13d0bfb0`, `80ed675a`, `f2dda07b`. Bước 4 dở ở `134e5375`, đã gỡ khỏi cây. Phiên sau lấy lại và làm nốt |
| 4 Implement (tiếp) | 2026-12-24 | Bước 4–11: `948eb4f9`, `4f438f3e`, `0f2eeb10`, `1ffab5d8`, `a43f5ad3`, `d54a86a8`, `65181ba4`, `c6ec5d19`. Tự chọn: `ps` chạy với locale UTF-8; kiểm trước hỏng vì `launchctl` thì `step=preflight`, mã 1. Đã đọc TN3179 và trang hỗ trợ của Apple cho hướng dẫn |
| 5 Verify | 2026-12-24 | Chạy ở CI của PR #50 (phiên cloud không cài dependency). AC-7: 179 chỉ thêm file test mới, không file cũ nào đổi |
| 5b Dùng thử | 2026-12-24 | Bỏ qua: Cần UI: không |
| 6 Review | 2026-12-24 | Độc lập: reviewer trên cả 11 bước và `5b58abf8` (181): 0 must-fix, 5 should-fix, 5 nit; 181 không có lỗi logic. Đã sửa hết ở `4a2c7a45`, nặng nhất: `stop` báo OK mà process con còn sống vì launchd dừng app trước (tái hiện được trên Linux, test chuỗi đã khoá). advisor (review): bỏ qua, giải pháp đã được tư vấn ở 1b và diff không lệch ADR-0075 |
| 6b Có gì mới | 2026-12-24 | Không có note; orchestrator tự soạn theo file agent |
| GATE 4 | 2026-12-24 | Đóng theo quyền uỷ chiến dịch. Chưa thử trên Mac thật: bảng M |
| User duyệt | 2026-12-25 | Hai điểm bảo mật tự chốt: `service.json` chép biến proxy; giữ FileVault. Ghi ở ADR-0075, mục "Điểm bảo mật chốt khi triển khai" |
