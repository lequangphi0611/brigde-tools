# ADR-0026: Chạy nền bằng Task Scheduler qua PowerShell ẩn + launcher; thư mục cài `releases` + `current.txt`; dừng bằng kill cây process; `BuildInfo` ghi lúc cài

- Trạng thái: Proposed
- Ngày: 2026-12-03
- Liên quan: story 020a (`docs/features/020a-background-service/spec.md`), 020b (deploy từ zip), ADR-0015 (khoá một instance), ADR-0016 (toast qua PowerShell `-EncodedCommand`), ADR-0019 (`/status`), ADR-0012 (`recover` hàng đợi), ADR-0020 (kill cây process `claude`), `scripts/diagnose/index.mjs` (`checkScheduler`), `docs/spikes/{claude-cli-windows,windows-toast}.md`

## Bối cảnh
- Máy chạy thật là máy Windows công ty, user thường (không admin). Code tới bằng zip GitHub giải nén tay, không có `.git`. App hiện chạy bằng `pnpm start` trong terminal.
- M0 đã kiểm: task do user tạo (principal `Interactive`, `RunLevel Limited`, không trigger) chạy được `claude -p` và hiện được toast (`docs/spikes/windows-toast.md` Lần 2). `LOCALAPPDATA` có thể vắng trong task; `resolveDataDir` có fallback đúng chỗ.
- `pnpm start` = `pnpm` → `tsx` CLI → node con chạy `main.ts`; trên Windows dừng process cha không dừng con. `server/app.ts` phục vụ `./web/dist` tương đối theo cwd; `pnpm start` không build web.
- `startup()` in lỗi khởi động ra stderr **trước** khi có file log (007a không cho instance hai đụng `app.log`). Chạy ẩn thì stderr mất.
- Hướng dẫn hiện tại đặt `GH_HOST` bằng `$env:` trong phiên PowerShell → task (môi trường dựng từ registry) không thấy.
- Task Scheduler mặc định: dừng task sau 72 giờ, không chạy khi dùng pin, dừng khi rút sạc.
- 020b sẽ deploy bản mới từ zip trong khi bản cũ vẫn chạy, đổi bản bằng một thao tác, giữ 3 bản để rollback.

## Các lựa chọn
**Cách chạy ẩn**
1. `node.exe` làm action trực tiếp: cửa sổ console suốt đời app, đóng cửa sổ = tắt app.
2. `wscript.exe` + VBS: không cửa sổ; VBScript đang bị loại dần khỏi Windows, hay bị antivirus/GPO chặn.
3. `conhost.exe --headless`: không cửa sổ; cờ không có tài liệu chính thức.
4. `powershell.exe -WindowStyle Hidden -EncodedCommand`: cửa sổ chớp ngắn lúc khởi động; `-EncodedCommand` không bị execution policy chặn và đã chạy được trên máy công ty (ADR-0016).
5. Task chạy dù không đăng nhập (S4U/mật khẩu): session 0, toast không hiện, S4U không có thông tin xác thực mạng.

**Bố cục cài**
- (a) Chạy tại chỗ trong thư mục giải nén: deploy = ghi đè thư mục đang chạy, không rollback.
- (b) `installRoot\releases\<id>\` + `current.txt` trỏ bản hiện hành; điểm vào cố định ngoài `releases` (launcher, lệnh vận hành).
- (c) Symlink/junction `current` → release: junction không cần quyền admin trên NTFS nhưng một số công cụ (antivirus, `fs.cpSync`) xử lý junction khác nhau; đổi junction không nguyên tử.

**Cách dừng**
- (i) Chỉ `Stop-ScheduledTask`: process con có thể sống tiếp (Cần kiểm chứng).
- (ii) Kênh tắt êm (route HTTP `POST` hoặc file cờ): thêm bề mặt điều khiển; `TranslationWorker.stop()` không huỷ `claude` đang chạy nên vẫn để lại process mồ côi.
- (iii) Tìm process app theo dòng lệnh (đường dẫn tuyệt đối dưới `installRoot\releases\`), dừng task, `taskkill /PID <pid> /T /F`, chờ cổng đóng.

**Phiên bản khi không có `.git`**
- `version` = id release (giờ cài UTC `YYYYMMDD-HHmmss`); `commit` từ cờ `--commit` hoặc hậu tố tên thư mục giải nén `brigde-tools-<sha>`, không có thì `null`; ghi `build-info.json` ở gốc release lúc cài.

## Quyết định (đề xuất)
- Chạy ẩn: **4**. Script nhúng trong action ngắn và cố định (`& '<node>' '<installRoot>\launcher.mjs'; exit $LASTEXITCODE`); mọi logic nằm trong `launcher.mjs` (Node thuần, không dependency, nằm ngoài `releases`) để thay launcher không cần đăng ký lại task. Dự phòng: **3** nếu chớp cửa sổ không chấp nhận được (chỉ đổi action).
- Task `Bridge Tools`: trigger lúc đăng nhập của đúng user hiện tại (trễ 30 s), `Interactive` + `Limited`, `IgnoreNew`, không giới hạn thời gian, chạy khi dùng pin, **không** restart-on-failure.
- Bố cục: **(b)**. `installRoot` mặc định `C:\tools\bridge-tools`; `current.txt` một dòng id release; `service.json` (cổng, đường dẫn node, env `GH_HOST`/`APP_DATA_DIR` chép từ phiên lúc cài); `logs\service.log`; `bridge-tools.cmd` (lệnh vận hành). `dataDir` không bao giờ nằm trong `installRoot`. `current.txt` chỉ được ghi sau khi release đã `pnpm install` + `pnpm build` xong.
- Launcher chạy `node --import tsx <release>\apps\app\src\main.ts` (đường dẫn tuyệt đối), cwd `<release>\apps\app`, `windowsHide`, đặt `PORT` + env từ `service.json`, ghi stderr của app và dòng `[launcher] …` vào `service.log`, thoát cùng mã của app (lỗi của launcher: mã 3).
- Dừng: **(iii)**. Không thêm route tắt app.
- Cổng cố định trong `service.json` (mặc định 4317), không thêm khoá `port` vào `config.json`.
- `BuildInfo` như trên; nhánh thật in `[startup] version=<v> commit=<7 ký tự|none>` sau khi mở file log; `/status` hiện phiên bản (`StatusView.build`); không có file → `dev`, hỏng → `unknown`.
- Lệnh vận hành là CLI trong `apps/app/src/cli/service/` với port riêng (`TaskScheduler`, `AppProcesses`, `AppProbe`, `PackageManager`, `InstallFiles`) + fake cho unit test; adapter thật dùng PowerShell `ScheduledTasks` qua `-EncodedCommand` (như diagnose), `Win32_Process` + `taskkill`, HTTP tới `127.0.0.1:<port>`, `node <npm_execpath>` (hoặc `npm_execpath` `.exe` trực tiếp) để gọi pnpm.

## Hệ quả
- Kill cứng mỗi lần dừng: an toàn với thiết kế hiện có (giao tác SQLite, `recover` job `running`, toast tối đa một lần, khoá 007a do OS nhả) và dọn luôn `claude`/`gh` con. Mất dòng `[queue] STOP` khi dừng.
- Lỗi khởi động khi chạy ẩn nằm ở `service.log` và `LastTaskResult`; lệnh `status` giải nghĩa.
- App chết thì nằm im tới lần đăng nhập sau hoặc `start` (không tự khởi động lại; muốn có phải tách mã thoát của lỗi khởi động dự kiến khỏi mã 1 của crash).
- Đổi `installRoot` = gỡ rồi cài lại (đường dẫn nằm trong task và `bridge-tools.cmd`).
- File cấu hình Claude CLI mặc định nằm trong mã nguồn (`config/claude-cli.local.json`, không có trong zip): lệnh cài chép `config/*.local.json` vào release.

## Cho 020b
> Đã thiết kế chi tiết ở ADR-0027 (020b, Proposed); các gạch đầu dòng dưới đây là ghi chú gốc của 020a.

- Release mới: giải nén vào `releases\<id>`, `pnpm install --frozen-lockfile` + `pnpm build` trong lúc bản cũ vẫn chạy; chép `config/*.local.json` từ release hiện hành; ghi `build-info.json` (commit đọc từ comment của zip do `git archive` tạo — Cần kiểm chứng với zip của GHES).
- Đổi bản: `stop` (AC-15 của 020a) → sao lưu `app.db` (kill cứng để lại WAL: chép cả `app.db-wal`, hoặc mở DB rồi `VACUUM INTO`) → ghi `current.txt` → `start` (chờ app trả lời = health check) → lỗi thì ghi lại `current.txt` cũ + khôi phục DB.
- Lệnh `deploy`/`rollback` thêm vào `bridge-tools.cmd`; `Deploy Bridge Tools.cmd` trên Desktop dùng `[Environment]::GetFolderPath('Desktop')` (Desktop có thể bị chuyển hướng sang OneDrive).

## Cần kiểm chứng (bảng kiểm Windows của 020a)
- User thường đăng ký được task có trigger lúc đăng nhập của chính mình (W1). Không được → phương án lùi lối tắt Startup folder (story riêng).
- Cửa sổ PowerShell `-WindowStyle Hidden` chớp bao lâu lúc đăng nhập (W3).
- `Stop-ScheduledTask` một mình có dừng node app và `claude` con không (W7a) — chỉ để ghi nhận, thiết kế không dựa vào.
- Restart-on-failure của Task Scheduler có áp cho process thoát mã ≠ 0 không (không chặn; 020a không dùng).
- Đọc `CommandLine` của `Win32_Process` cho process cùng user không cần quyền admin (W7b).

## Ghi nhận khi triển khai (020a)
- Cấu trúc code: `apps/app/src/cli/service/` (use case + port + `domain/` thuần), adapter thật trong `cli/service/infrastructure/` (`PowerShellTaskScheduler`, `WindowsAppProcesses`, `HttpAppProbe`, `PnpmPackageManager`, `NodeInstallFiles`), điểm vào `main.ts` + `run-service.ts`, launcher `scripts/service/launcher.mjs`. Test mức process bằng `infrastructure/testing/fake-powershell.mjs`; không chạy được PowerShell/Task Scheduler thật trên Linux CI nên hành vi thật nằm ở bảng kiểm W0–W14 (`docs/spikes/diagnose.md`, "Kiểm chạy nền (020a)").
- Sửa theo review: `bridge-tools.cmd` không nhúng `installRoot` (cmd.exe đọc `.bat` theo code page OEM nên đường dẫn có chữ Việt hỏng): lấy gốc bằng `%~dp0`; `nodePath` nhúng sau `chcp 65001` (khôi phục code page cũ, `%`→`%%`). Action của task thoát mã 4 khi `node.exe` không còn. `npm_execpath` `.exe` chạy thẳng, `.js/.cjs/.mjs` qua node. Log pnpm lúc cài ở `<installRoot>\logs\install.log`. Launcher bù `APPDATA`/`LOCALAPPDATA` từ `os.homedir()`; điểm vào so bằng realpath. `current.txt` ghi không xuống dòng.
- `bridge-tools.cmd` đặt `BRIDGE_TOOLS_ROOT` (không có `\` cuối) và `cd` vào `<release>\apps\app` trước khi chạy CLI; `main.ts` lấy `installRoot` từ biến này, không có thì dùng `C:\tools\bridge-tools`. Có biến này thì `install` bị từ chối (`run_from_source`).
- Task đăng ký bằng `New-ScheduledTaskTrigger -AtLogOn` + `$t.Delay = 'PT30S'`, `ExecutionTimeLimit ([TimeSpan]::Zero)`; `Stop-ScheduledTask`/`Unregister-ScheduledTask` dùng `-ErrorAction SilentlyContinue` (idempotent). Trạng thái `Queued` được coi là `running`; `LastRunTime` trước năm 2000 (task chưa chạy) thành `never`.
- Lỗi Task Scheduler thành mã ngắn (`access_denied`, hex HRESULT trong stderr, `exit_<n>`, `timeout`, `powershell_not_found`), không đưa stderr thô ra dòng `[service]`.
- Bảng `describeLastResult` chép từ `describeTaskResult` của diagnose (không import được vì ngoài rootDir); một test đồng bộ so hai bảng.
- Dòng ngoài danh sách ban đầu của spec đã được ghi vào AC (đánh dấu "thêm khi implement"): `FAIL start port_in_use|run_task|not_installed`, `FAIL install step=run_task`, `FAIL uninstall unregister_failed`, `WARN remove_dir_manually`, `FAIL <lệnh> task_scheduler|unexpected`.
- ADR vẫn **Proposed** tới khi bảng kiểm Windows chạy xong (đặc biệt W1 đăng ký task không admin, W3 chớp cửa sổ, W7 dừng cây process, W11 `last_result`).
