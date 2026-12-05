# 020a — Chạy nền khi đăng nhập (Task Scheduler), thư mục cài có release, phiên bản trên `/status`, README vận hành

- Trạng thái: done
- Context: công cụ vận hành ngoài process app (`apps/app/src/cli/service/` + launcher `scripts/service/`); hạ tầng dùng chung (`BuildInfo`, dòng `[startup] version=`); Operations / read model `StatusQuery` (trường `build` trên `/status`); web `tools/translator/features/status`. ADR-0026 (Proposed)
- Cần UI: có (nhỏ: một dòng "Phiên bản" trên `/status`; user bỏ bước design ở GATE 1, dùng kiểu dòng sẵn có của trang)

> **Nguồn:** dòng 020a của `docs/product/roadmap.md` (M6), tách từ 020 (user chốt 2026-12-03). Bối cảnh user chốt: máy chạy thật là máy Windows công ty, code lấy bằng zip GitHub tự tải (không có `.git`, không push ngược); `pnpm start` trong terminal đã chạy ổn. 020b (deploy từ zip, rollback, giữ 3 bản) là story sau: **spec này không viết AC cho 020b** nhưng bố cục thư mục, `current.txt`, launcher, lệnh dừng/chạy và health check được thiết kế để 020b dùng lại nguyên vẹn.

## User story
Là người dùng chạy app trên máy Windows công ty, tôi muốn cài app một lần thành tác vụ chạy nền tự bật khi tôi đăng nhập (không có cửa sổ console, luôn ở cùng một cổng), có lệnh dừng / chạy / xem tình trạng / gỡ, biết đang chạy phiên bản nào và có hướng dẫn tiếng Việt để tự vận hành, để không phải giữ một terminal `pnpm start` mở cả ngày và không mất toast khi quên chạy lại sau khi khởi động máy.

## Phản biện story (analyst)
Đã đọc code và tài liệu (2026-12-03): `main.ts`, `startup.ts`, `lifecycle.ts`, `main-wiring.ts`, `app-config.ts`, `data-dir.ts`, `instance-lock.ts` (ADR-0015), `queries/status.ts` (ADR-0019), `server/app.ts`, `scripts/diagnose/index.mjs` (`checkScheduler`), `docs/spikes/{claude-cli-windows,windows-toast,diagnose}.md`, `kill-process-tree.ts` (006b).

1. **`GH_HOST` gần như chắc chắn không có trong ngữ cảnh Task Scheduler.** Mọi hướng dẫn hiện có (`docs/spikes/diagnose.md`) đặt `$env:GH_HOST = "…"` trong phiên PowerShell: biến chỉ sống trong phiên đó. Task Scheduler dựng môi trường từ registry (biến User + System), nên task sẽ dừng ở `[startup] FAIL gh_host_unset` (exit 2) và người dùng không thấy gì vì không có console. Cùng vấn đề với `APP_DATA_DIR` nếu người dùng có đặt. Diagnose cũng ghi nhận `LOCALAPPDATA` có thể vắng trong task (`[sched] LOCALAPPDATA INFO unset`); `resolveDataDir` đã có fallback `<homedir>\AppData\Local` nên `dataDir` vẫn đúng. → Đề xuất: lệnh cài chép giá trị `GH_HOST` (và `APP_DATA_DIR` nếu có) của phiên hiện tại vào `service.json` của bản cài, launcher đặt lại khi chạy app (Câu 3). `GH_HOST` là hostname, không phải bí mật; token của `gh` nằm trong cấu hình `gh` của user, task chạy dưới cùng user nên đọc được.
2. **Lỗi khởi động sẽ "im lặng".** `startup()` in `[startup] FAIL …` ra **stderr trước khi** mở file log (`<dataDir>/logs/app.log` chỉ có sau khi lấy khoá 007a, và 007a cố ý không cho instance hai đụng file log). Chạy ẩn thì các dòng này mất, crash stack cũng mất. → Launcher ghi stderr của app vào `<installRoot>\logs\service.log` (file riêng của bản cài, không phải `app.log`), kèm dòng `[launcher] …` của chính nó (AC-13). Lệnh `status` in mã thoát lần chạy cuối có giải nghĩa (AC-18).
3. **`pnpm start` không phù hợp làm lệnh của task.** Cây process hiện tại: `pnpm` (node) → `tsx` CLI (node) → node chạy `main.ts` (tsx 4 chạy script trong process con) → `claude`/`gh`/`powershell`. Trên Windows dừng process cha **không** dừng process con (lý do 006b phải `taskkill /T /F`). Ngoài ra `server/app.ts` phục vụ `./web/dist` **tương đối theo cwd** → cwd phải là `<release>\apps\app`, và `pnpm start` không build web. → Launcher chạy thẳng `node --import tsx src/main.ts` với cwd `<release>\apps\app` (một process node cho app), web build sẵn lúc cài (AC-7, AC-13).
4. **Dừng task có dừng cả cây process không: Cần kiểm chứng, và thiết kế không dựa vào nó.** Hiểu biết hiện tại: "End" / `Stop-ScheduledTask` kết thúc process mà task khởi động; process con có thể sống tiếp (đây là phàn nàn phổ biến, chưa kiểm trên máy công ty). Nếu chỉ `Stop-ScheduledTask` thì có thể còn node app (giữ khoá 007a, giữ cổng) và `claude -p` mồ côi. → Lệnh `stop` tự tìm process app theo dòng lệnh (đường dẫn tuyệt đối `<installRoot>\releases\…\main.ts`), dừng task, rồi `taskkill /PID <pid> /T /F` cho process còn sống (cùng cách 006b), chờ cổng đóng (AC-15). Bước W7 của bảng kiểm ghi lại hành vi thật của `Stop-ScheduledTask` để cập nhật ADR-0026.
5. **Dừng là kill cứng, không tắt êm.** Windows không gửi `SIGTERM`/`SIGINT` cho process không có console; muốn tắt êm phải thêm kênh điều khiển (route HTTP `POST` tắt app hoặc file cờ). Kill cứng an toàn với thiết kế hiện có: SQLite giao tác nguyên tử (WAL), job `running` được `recover` lần chạy sau (ADR-0012), toast `sending` thành `failed interrupted` (tối đa một lần, ADR-0016), khoá 007a do OS nhả (đã kiểm ở 007a bước 6). Tắt êm còn **tệ hơn** ở một điểm: `TranslationWorker.stop()` không huỷ `claude -p` đang chạy, nên tắt êm để lại `claude` mồ côi; `taskkill /T` thì không. → 020a chọn kill cây process; không thêm route tắt app. 020b cần sao lưu `app.db` sau khi dừng: chép cả `app.db-wal` hoặc mở DB rồi `VACUUM INTO` (ghi chú cho 020b, ADR-0026).
6. **Chạy ẩn bằng gì (trade-off, ADR-0026).**
   | Cách | Cửa sổ | Rủi ro |
   |---|---|---|
   | `node.exe` trực tiếp làm action | Có cửa sổ console suốt đời app (node là app console) | Người dùng đóng cửa sổ = tắt app. Loại |
   | `wscript.exe` + VBS `Run …, 0` | Không | VBScript đang bị Microsoft loại dần (Windows 11 24H2 là tính năng tuỳ chọn, có lộ trình gỡ); antivirus/GPO công ty hay chặn `.vbs`. Loại |
   | `conhost.exe --headless node …` | Không | Cờ không có tài liệu chính thức; hành vi có thể đổi theo bản Windows. Phương án dự phòng |
   | `powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand …` → node | Cửa sổ chớp ngắn lúc đăng nhập (Cần kiểm chứng: bao lâu, có thấy không) | `-EncodedCommand` không bị execution policy chặn (toast đã dùng, ADR-0016, chạy được trên máy công ty) |
   | Task "chạy dù không đăng nhập" (S4U/mật khẩu) | Không | Chạy ở session 0: **toast không hiện**; S4U không có thông tin xác thực mạng (proxy NTLM/Kerberos). Loại |
   → Đề xuất PowerShell ẩn làm action, script nhúng ngắn và cố định chỉ gọi `node <installRoot>\launcher.mjs`; logic (đọc `current.txt`, đặt env, ghi `service.log`, spawn app) nằm trong `launcher.mjs` để 020b có thể thay launcher mà không đăng ký lại task. Nếu bước W3 thấy chớp cửa sổ khó chịu thì đổi action sang `conhost.exe --headless` (chỉ đổi định nghĩa task, không đổi launcher).
7. **User non-admin có tạo được task không.** Diagnose `--scheduler` đã đăng ký task (principal `Interactive`, `RunLevel Limited`, **không trigger**) và chạy được trên máy công ty. Task của 020a cần thêm **trigger lúc đăng nhập**: trigger `-AtLogOn` không chỉ định user (mọi user) cần quyền admin; chỉ định đúng user hiện tại thì user thường tạo được theo hiểu biết hiện tại — **Cần kiểm chứng** (bước W1). GPO có thể chặn hẳn. Phương án lùi nếu bị chặn: lối tắt trong thư mục Startup của user (không cần quyền, nhưng mất trạng thái task/`LastTaskResult`) — **không làm trong 020a** (Câu 4); lệnh cài báo `FAIL step=register_task` với mã và gợi ý.
8. **Mặc định của Task Scheduler giết app âm thầm.** Task tạo mới mặc định: giới hạn thời gian chạy **72 giờ** (tự dừng sau 3 ngày), **không khởi động khi chạy pin** và **dừng khi rút sạc** (laptop). Định nghĩa task phải tắt cả ba (AC-10), kiểm bằng XML task ở bước W2.
9. **Restart-on-failure: không dùng trong 020a.** Theo hiểu biết hiện tại, "If the task fails, restart every…" của Task Scheduler chỉ áp khi task **không khởi động được**, không áp khi process thoát mã ≠ 0 (Cần kiểm chứng, không chặn story). Tự khởi động lại trong launcher thì có nguy cơ lặp: `[startup] FAIL config_invalid` (exit 2), `already_running` / `port_in_use` / `storage` (exit 1) sẽ lặp mãi; còn crash thật của node **cũng** thoát mã 1, không phân biệt được với `already_running` nếu không đổi mã thoát của 007a. → 020a: không tự khởi động lại; app chết thì nằm im tới lần đăng nhập sau hoặc khi người dùng `start`; `status` cho biết mã thoát. Câu 2 hỏi user; nếu cần, story sau đổi mã thoát của lỗi khởi động dự kiến sang mã riêng rồi mới cho launcher thử lại có giới hạn.
10. **Cổng cố định.** Cổng hiện lấy từ `PORT` (mặc định 4317), dùng để bind và dựng URL trong toast (`openUrl`). Toast cũ trong Action Center giữ URL cũ, nên cổng phải ổn định qua các lần chạy. → Cổng nằm trong `service.json` (mặc định 4317, đổi bằng `--port` lúc cài), launcher đặt `PORT`. Không thêm khoá `port` vào `config.json` (khoá lạ bị bỏ qua là được, nhưng hai nguồn cổng sẽ lệch nhau). 4317 cũng là cổng e2e trên máy dev: không xung đột vì máy công ty không chạy e2e (đã chốt ở spike Lần 3).
11. **Tương tác với khoá một instance (007a).** Đã đúng sẵn, chỉ cần lệnh vận hành nói rõ: (a) task đang chạy, user lỡ `pnpm start` → bản tay dừng ở `already_running`; (b) `pnpm start` đang chạy trong terminal lúc đăng nhập / lúc `start` → app của task thoát mã 1, task về `Ready`; `status` phải báo "app đang chạy ngoài task" (cổng trả lời nhưng task không chạy) thay vì "đang chạy" (AC-18). Lệnh cài từ chối khi cổng đã có app trả lời (AC-6) để lần chạy đầu không rơi vào ca (b). Không dùng thử lấy khoá `instance.lock` để dò trạng thái: giữ khoá dù 1 ms cũng có thể làm app đang khởi động báo `already_running`.
12. **Thư mục cài khác mặc định.** `C:\tools\bridge-tools`: user thường tạo được thư mục ở gốc `C:\` trên Windows mặc định, nhưng GPO có thể chặn → `--dir <đường dẫn tuyệt đối>`. Ràng buộc: tuyệt đối, ổ cục bộ (không UNC; ổ mạng làm khoá file và WAL không tin cậy, ADR-0015), không nằm trong thư mục nguồn và thư mục nguồn không nằm trong nó (chép đệ quy vào chính nó). Đường dẫn có dấu cách / ký tự Việt phải chạy được (quote trong task và `.cmd`, kiểm ở unit). Đường dẫn được ghi vào định nghĩa task và `bridge-tools.cmd`, nên đổi chỗ = gỡ rồi cài lại.
13. **File cấu hình Claude CLI nằm trong thư mục code.** Mặc định `claudeCliConfig` = `config/claude-cli.local.json` **tương đối theo mã nguồn** (`DEFAULT_CLAUDE_CLI_CONFIG`), file này bị `.gitignore` nên **không có trong zip**. Người dùng đang có nó trong thư mục giải nén cũ. → Lệnh cài chép `config/*.local.json` từ thư mục nguồn vào release (AC-7); thiếu thì vẫn cài nhưng in `[service] WARN claude_config_missing` (app vẫn chạy, job chờ `not_configured` như 006c). 020b phải chép các file này từ release hiện hành sang release mới (ghi vào ADR-0026, mục "Cho 020b"). Phương án sạch hơn (đặt `claudeCliConfig` tuyệt đối trong `config.json` trỏ vào `dataDir`) là việc của người dùng, README gợi ý.
14. **Phiên bản khi không có `.git`.** Zip GitHub giải nén tay mất mọi dấu vết commit, trừ khi người dùng tải zip theo commit (thư mục giải nén tên `brigde-tools-<sha>`). Tải bằng "Code → Download ZIP" của nhánh cho thư mục `brigde-tools-main` (không có sha). → `version` = mã release (giờ cài UTC `YYYYMMDD-HHmmss`, trùng tên thư mục `releases\<id>`), `commit` lấy theo thứ tự: `--commit <sha>` → hậu tố tên thư mục nguồn khớp `-[0-9a-f]{7,40}$` → `null`. Ghi vào `build-info.json` ở gốc release lúc cài. Chạy từ mã nguồn (máy dev, `pnpm start` tay) không có file → `version=dev`. 020b đọc được sha từ **comment của file zip** (zip do `git archive` của GitHub tạo chứa id commit trong comment — Cần kiểm chứng trên GHES) — ghi cho 020b.
15. **`Deploy Bridge Tools.cmd` trên Desktop: đề xuất chuyển sang 020b.** Ở 020a lệnh deploy chưa tồn tại; một stub chỉ in "chưa có" gây nhầm và 020b phải viết lại nội dung lẫn kiểm thử. Ngoài ra Desktop trên máy công ty hay bị chuyển hướng sang OneDrive (`[Environment]::GetFolderPath('Desktop')` mới đúng, không phải `%USERPROFILE%\Desktop`) — đó là rủi ro của 020b. 020a đã có điểm vào ổn định `<installRoot>\bridge-tools.cmd` để 020b thêm lệnh `deploy`. (Câu 1)
16. **Cỡ: M lớn, sát L.** Phần lớn công sức là adapter Windows (PowerShell ScheduledTasks, `Win32_Process`, `taskkill`, chép cây thư mục, gọi `pnpm`) và bảng kiểm tay; phần logic có thể unit đầy đủ với fake. Phần phiên bản (`BuildInfo` + `/status`) độc lập, làm trước và có thể tách thành 020a-1 nếu cần cắt (Câu 5).
17. **Không trùng story khác.** 007a (khoá, đã xong), 009 (`/status`, file log — dùng lại), 020b (deploy/rollback/giữ 3 bản/Desktop), 021 (hướng dẫn cài `gh`, Claude CLI, `config.json` lần đầu — README 020a chỉ dẫn chiếu, không viết lại). Nghiệm thu MVP "Khởi động lại máy → app tự chạy, không mất job, không bắn toast trùng" phụ thuộc 020a (bảng kiểm W4).

## Phạm vi
- **Có:**
  - `pnpm -s service install [--dir <path>] [--port <n>] [--commit <sha>]` chạy từ thư mục giải nén tay (sau `pnpm install` ở đó): kiểm trước, tạo `releases\<id>`, chép app, `pnpm install --frozen-lockfile` + `pnpm build` trong release, `build-info.json`, `current.txt`, `launcher.mjs`, `service.json`, `bridge-tools.cmd`, đăng ký task, chạy, chờ app trả lời.
  - `<installRoot>\bridge-tools.cmd start | stop | restart | status | uninstall`.
  - Launcher: đọc `current.txt`, đặt `PORT` / `GH_HOST` / `APP_DATA_DIR`, chạy app ẩn, ghi `logs\service.log`.
  - `BuildInfo`: dòng `[startup] version=<v> commit=<c>` (nhánh thật) và phiên bản trên `/status`.
  - README vận hành tiếng Việt cho người dùng.
  - Bảng kiểm Windows thủ công.
- **Không:** xem "Ngoài phạm vi".

## Thiết kế

### Bố cục thư mục cài (mặc định `C:\tools\bridge-tools`, gọi là `installRoot`)
```
C:\tools\bridge-tools\
  bridge-tools.cmd          # lệnh vận hành: start/stop/restart/status/uninstall (020b thêm deploy/rollback)
  launcher.mjs              # Node thuần, không dependency; task gọi file này
  service.json              # { port, nodePath, taskName, env: { GH_HOST, APP_DATA_DIR? }, installedAt } — không bí mật
  current.txt               # một dòng: id release hiện hành, vd 20261203-101500
  logs\service.log          # dòng [launcher] + stderr của app; cắt khi > 1 MiB lúc launcher khởi động (giữ service.log.1)
  releases\20261203-101500\ # bản app đầy đủ: mã nguồn + node_modules + apps\app\web\dist + build-info.json + config\*.local.json
```
`dataDir` (`%LOCALAPPDATA%\gh-issue-translator`: `app.db`, `config.json`, `instance.lock`, `logs\app.log`) **không** nằm trong `installRoot` và không bao giờ bị lệnh cài/gỡ đụng tới.

### Task
- Tên `Bridge Tools` (thư mục gốc của Task Scheduler; tạo thư mục con có thể cần quyền — tránh).
- Trigger: lúc đăng nhập của **user hiện tại** (`DOMAIN\user`), trễ 30 giây (mạng/VPN chưa lên thì chu kỳ poll đầu FAIL và tự hồi phục ở chu kỳ sau, không cần chờ lâu hơn).
- Principal: user hiện tại, `LogonType Interactive`, `RunLevel Limited` (giống diagnose).
- Settings: `MultipleInstances IgnoreNew`, `ExecutionTimeLimit` không giới hạn, chạy khi dùng pin và không dừng khi rút sạc, **không** restart-on-failure, `Hidden` không cần.
- Action: `powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand <b64>`; script (sửa theo review, S1): `if (-not (Test-Path -LiteralPath '<nodePath>')) { exit 4 }; & '<nodePath>' '<installRoot>\launcher.mjs'; exit $(if ($null -eq $LASTEXITCODE) { 1 } else { $LASTEXITCODE })` (node không còn → mã 4, không báo 0). Working directory `installRoot`.
- Đăng ký qua PowerShell `ScheduledTasks` (`Register-ScheduledTask`), script qua `-EncodedCommand`, như `checkScheduler` của diagnose.

### Launcher (`scripts/service/launcher.mjs`, chép vào `installRoot`)
1. Mở/cắt `logs\service.log`, ghi `<giờ UTC> [launcher] START`.
2. Đọc `service.json` (thiếu/hỏng → `[launcher] FAIL service_config`), `current.txt` (bỏ BOM, trim; thiếu → `current_missing`; không khớp `^\d{8}-\d{6}$` → `release_invalid`), kiểm `releases\<id>\apps\app\web\dist\index.html` và `releases\<id>\apps\app\src\main.ts` (thiếu → `release_missing` / `build_missing`).
3. Spawn `<nodePath> --import tsx <release>\apps\app\src\main.ts` (đường dẫn tuyệt đối để `stop` nhận diện được), cwd `<release>\apps\app`, env = env của task + `PORT` + `env` trong `service.json`, `windowsHide: true`, stdin/stdout bỏ, **stderr ghi vào `service.log`**. Ghi `[launcher] START release=<id> port=<n>`.
3b. (sửa theo review, S5) Task Scheduler đôi khi thiếu `APPDATA`/`LOCALAPPDATA` trong env: launcher bù từ `os.homedir()` (`<home>\AppData\Roaming|Local`) khi thiếu; không đổi AC-7 (`service.json.env` vẫn chỉ `GH_HOST`/`APP_DATA_DIR`). Điểm vào của launcher so bằng realpath, không phân biệt hoa/thường (S2); `WindowsAppProcesses.find` khớp dòng lệnh theo cả `installRoot` gốc lẫn realpath, không phân biệt hoa/thường, và ném `TaskSchedulerError` có mã (`process_find_<n>` → `code=`, N9).
4. Chờ app thoát → `[launcher] EXIT code=<n>` → launcher thoát cùng mã. Lỗi của chính launcher thoát mã 3 (khác 1/2 của app).

### Lệnh `service` (`apps/app/src/cli/service/`)
- Mỗi lệnh in một dòng kết quả cuối `[service] OK <lệnh> …` hoặc `[service] FAIL <lệnh> <mã> …`; dòng FAIL không chứa đường dẫn hay `GH_HOST` (đường dẫn, nếu cần, in dòng riêng `[service] dir=…` / `[service] log=…`), giống quy ước `[startup]`. Mã thoát: 0 OK, 2 lỗi người dùng sửa được (đầu vào, cấu hình, chưa cài), 1 lỗi hệ thống.
- Điểm vào: `pnpm -s service <lệnh>` (script root, `tsx`) và `<installRoot>\bridge-tools.cmd <lệnh>` (đọc `current.txt`, chạy `node --import tsx` CLI của release hiện hành; `install` chỉ chạy được từ thư mục nguồn). Sửa theo review (M1): cmd.exe đọc `.bat` theo code page OEM, không phải UTF-8, nên file KHÔNG nhúng `installRoot` (lấy lúc chạy bằng `%~dp0`, bỏ `\` cuối) và các dòng trước `chcp 65001` thuần ASCII; chỉ `nodePath` được nhúng, sau `chcp 65001 >nul` (lưu code page cũ rồi khôi phục sau khi chạy, giữ mã thoát), `%` nhân đôi thành `%%`. `current.txt` ghi không xuống dòng; launcher đọc được cả không xuống dòng, LF, CRLF (sửa theo review, N7).
- Gọi `pnpm` từ lệnh cài (sửa theo review, S4): `npm_execpath` đuôi `.exe` (pnpm standalone) → spawn trực tiếp; `.js/.cjs/.mjs` → `node <npm_execpath> …` (Node ≥ 20 trên Windows không spawn được `pnpm.cmd` khi `shell: false`); thiếu hoặc đuôi khác (`.cmd`…) → `FAIL install not_via_pnpm`. stdout/stderr của pnpm ghi nối vào `<installRoot>\logs\install.log` (nằm ngoài release nên còn sau khi dọn release dở); `FAIL install step=pnpm_install|pnpm_build exit=<n>` rồi dòng `[service] log=<…>\install.log` (S3).
- Ports của CLI (khai báo trong `cli/service/`, fake cho unit test cạnh đó; không có e2e nên không vào `test-harness/`):
  - `TaskScheduler`: `query(name) → { state: "missing" | "ready" | "running" | "disabled", lastRunAt, lastResult } `, `register(definition)`, `run(name)`, `end(name)`, `unregister(name)`.
  - `AppProcesses`: `find(installRoot) → pid[]` (node có dòng lệnh chứa `<installRoot>\releases\` và `\apps\app\src\main.ts`), `killTree(pid)`.
  - `AppProbe`: `responds(port, timeoutMs) → "app" | "other" | "none"` (`GET http://127.0.0.1:<port>/api/status/summary`, Host đúng ADR-0014; JSON có `problems` → `app`; kết nối được mà không phải app → `other`).
  - `PackageManager`: `install(dir, logFile)`, `build(dir, logFile)` (kết quả `ok` | `{ failed, exitCode }`).
  - `InstallFiles`: chép cây thư mục có bộ lọc, ghi file, đọc file, kiểm tồn tại.
  - `Clock` (dùng lại `shared/ports`).
- Hàm thuần (unit): `releaseId(nowIso)`, `parseCurrentRelease(text)`, `validateInstallDir(dir, sourceDir, platform)`, `commitFromSource(folderName, flag)`, `taskDefinition(opts)` (→ cấu trúc + script PowerShell, có quote), `launcherCommand(...)`, `formatServiceLine(...)`, `describeLastResult(code)` (dùng lại bảng `describeTaskResult` của diagnose, thêm mã 1/2/3 của app/launcher và 4 của action = "không thấy node.exe, cài lại").

### `BuildInfo` (hạ tầng dùng chung)
- `apps/app/src/shared/infrastructure/build-info.ts`: `parseBuildInfo(text) → { version, commit }`; đọc `<gốc mã nguồn>/build-info.json` (tương đối theo file như `DEFAULT_CLAUDE_CLI_CONFIG`). Không có file → `{ version: "dev", commit: null }`; hỏng/sai dạng → `{ version: "unknown", commit: null }`.
- Dạng file: `{ "version": "20261203-101500", "commit": "abc1234" | null, "builtAt": "<ISO UTC>" }`. `version` khớp `^\d{8}-\d{6}$`, `commit` khớp `^[0-9a-f]{7,40}$` hoặc `null`.
- Nhánh thật: `wireMain` in `[startup] version=<v> commit=<7 ký tự đầu | none>` là dòng đầu tiên sau khi mở file log (tức sau khi lấy khoá 007a → instance thứ hai không in, không đụng `app.log`).
- `StatusView` thêm `build: { version: string; commit: string | null }`. Composition root nhận `BuildInfo` (thật: đọc file một lần lúc khởi động; fake: holder mặc định `dev`, đặt được qua harness).
- Harness: `POST /__test__/build-info` body `{ version, commit }` hoặc `null` (về `dev`); `/reset` về `dev`. `Harness.setBuildInfo(info | null)`.

## Acceptance criteria

### Phần A — Phiên bản (`BuildInfo`)

```gherkin
Scenario: AC-1 Đọc build-info.json
  Given gốc mã nguồn có build-info.json {"version":"20261203-101500","commit":"abc1234def","builtAt":"2026-12-03T10:15:00Z"}
  When app đọc BuildInfo
  Then được version "20261203-101500", commit "abc1234def"
  And không có file → version "dev", commit null
  And file không phải JSON, version sai dạng (vd "1.0", "") hoặc commit sai dạng (vd "xyz") → version "unknown", commit null, app vẫn chạy

Scenario: AC-2 Dòng phiên bản trong log của nhánh thật
  Given nhánh thật khởi động thành công với BuildInfo {version "20261203-101500", commit "abc1234def"}
  Then dòng đầu tiên ghi vào file log (và stdout) sau khi mở file log là "[startup] version=20261203-101500 commit=abc1234"
  And BuildInfo dev → "[startup] version=dev commit=none"
  And khi startup() thất bại (vd already_running, config_missing) thì không in dòng version và không đụng file log

Scenario: AC-3 /status hiện phiên bản đã cài
  Given harness đặt BuildInfo {version "20261203-101500", commit "abc1234def"}
  When tôi mở /status
  Then trang hiện phiên bản "20261203-101500" và commit "abc1234" (7 ký tự đầu)

Scenario: AC-4 /status khi chạy từ mã nguồn hoặc thông tin phiên bản hỏng
  Given harness đặt BuildInfo null (hoặc sau /__test__/reset)
  When tôi mở /status
  Then trang hiện phiên bản là bản chạy từ mã nguồn ("dev"), không hiện commit
  And harness đặt {version "unknown", commit null} → trang hiện "không rõ phiên bản", không hiện commit

Scenario: AC-5 GET /api/status trả trường build
  Given BuildInfo {version "20261203-101500", commit null}
  When GET /api/status
  Then JSON có build = {"version":"20261203-101500","commit":null}
```

### Phần B — Lệnh cài

```gherkin
Scenario: AC-6 Kiểm trước khi cài, dừng ở lỗi đầu tiên và không ghi gì
  Given thư mục nguồn hợp lệ
  When chạy "service install" trong từng trường hợp sau
  Then in đúng một dòng FAIL, mã thoát như bảng, không tạo thư mục/file nào trong installRoot, không đăng ký task:
    | Trường hợp                                                       | Dòng                                         | Exit |
    | không phải Windows                                               | [service] FAIL install unsupported_platform  | 2 |
    | không chạy qua pnpm (thiếu npm_execpath)                         | [service] FAIL install not_via_pnpm          | 2 |
    | GH_HOST trống                                                    | [service] FAIL install gh_host_unset         | 2 |
    | dataDir không có config.json / config.json không hợp lệ          | [service] FAIL install config_missing / config_invalid field=<f> | 2 |
    | --dir tương đối, UNC, nằm trong thư mục nguồn hoặc chứa thư mục nguồn | [service] FAIL install install_dir_invalid reason=<relative|unc|inside_source|contains_source> | 2 |
    | APP_DATA_DIR không hợp lệ (thêm khi implement)                   | [service] FAIL install config_invalid field=APP_DATA_DIR | 2 |
    | --port ngoài 1024–65535                                          | [service] FAIL install port_invalid          | 2 |
    | task "Bridge Tools" đã tồn tại                                   | [service] FAIL install already_installed     | 2 |
    | cổng đã có app trả lời (vd pnpm start trong terminal)            | [service] FAIL install app_running port=<n>  | 2 |
    | cổng bị chương trình khác chiếm                                  | [service] FAIL install port_in_use port=<n>  | 2 |
  And kiểm config.json dùng chung quy tắc với startup() (loadAppConfig, resolveDataDir với APP_DATA_DIR của phiên)

Scenario: AC-7 Cài lần đầu thành công
  Given mọi kiểm ở AC-6 đạt, đồng hồ 2026-12-03T10:15:00Z, thư mục nguồn tên "brigde-tools-main" có config/claude-cli.local.json
  When chạy "service install" (mặc định --dir C:\tools\bridge-tools, --port 4317)
  Then các bước chạy đúng thứ tự: tạo releases\20261203-101500 → chép thư mục nguồn (bỏ mọi node_modules, .git, apps\app\web\dist, test-results, playwright-report, logs, *.db, *.db-wal, *.db-shm [sửa theo review, N6]) gồm cả config\*.local.json → ghi build-info.json {version "20261203-101500", commit null} → pnpm install --frozen-lockfile trong release → pnpm build trong release → ghi launcher.mjs, service.json {port 4317, nodePath = node đang chạy, taskName "Bridge Tools", env {GH_HOST của phiên}} → ghi bridge-tools.cmd → ghi current.txt "20261203-101500" → đăng ký task → chạy task → chờ app trả lời trên cổng
  And khi AppProbe trả "app" trong 60 giây thì in "[service] OK install release=20261203-101500 port=4317" rồi dòng "[service] dir=C:\tools\bridge-tools", exit 0
  And phiên có APP_DATA_DIR thì service.json.env có APP_DATA_DIR; không có thì không có khoá đó

Scenario: AC-8 Commit lấy từ cờ hoặc tên thư mục nguồn
  Given thư mục nguồn tên "brigde-tools-0123456789abcdef0123456789abcdef01234567"
  When "service install" không có --commit
  Then build-info.json có commit "0123456789abcdef0123456789abcdef01234567"
  And có --commit abc1234 → commit "abc1234" (cờ thắng tên thư mục)
  And --commit sai dạng (không phải 7–40 hex) → "[service] FAIL install commit_invalid", exit 2, không ghi gì

Scenario: AC-9 Thiếu cấu hình Claude CLI không chặn cài
  Given thư mục nguồn không có config/*.local.json
  When "service install"
  Then in "[service] WARN claude_config_missing" trước dòng OK và vẫn cài như AC-7

Scenario: AC-10 Định nghĩa task
  When dựng định nghĩa task cho installRoot "C:\tools\bridge tools Việt" (có dấu cách, có dấu) và user "CORP\an"
  Then tên "Bridge Tools"; trigger lúc đăng nhập của đúng "CORP\an", trễ 30 giây; principal "CORP\an" Interactive, RunLevel Limited
  And MultipleInstances IgnoreNew; ExecutionTimeLimit không giới hạn; cho chạy khi dùng pin và không dừng khi rút sạc; không có restart-on-failure
  And action là powershell.exe với -NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand; script giải mã gọi đúng nodePath và "<installRoot>\launcher.mjs" (quote đúng với dấu cách, dấu nháy đơn, ký tự Việt) rồi thoát bằng mã của node

Scenario: AC-11 Bước cài thất bại giữa chừng
  Given kiểm trước đạt
  When pnpm install (hoặc pnpm build) trong release thoát mã ≠ 0
  Then in "[service] FAIL install step=pnpm_install" (hoặc step=pnpm_build) exit 1
  And không ghi current.txt, không đăng ký task; thư mục release dở dang bị xoá (xoá lỗi thì in thêm "[service] dir=<release>" để xoá tay)
  When chép thư mục nguồn lỗi → step=copy; ghi build-info / launcher / service.json / bridge-tools.cmd / current.txt lỗi → step=write_files, cùng cách dọn

Scenario: AC-12 Đăng ký hoặc chạy task bị từ chối
  Given các file đã ghi xong (AC-7 tới current.txt)
  When TaskScheduler.register thất bại (vd Access denied do GPO)
  Then in "[service] FAIL install step=register_task code=<mã>" exit 1; giữ nguyên các file (cài lại sau khi sửa quyền dùng lại được thư mục: AC-6 chỉ chặn khi task đã tồn tại)
  When register được nhưng chạy task thất bại
  Then in "[service] FAIL install step=run_task code=<mã>" exit 1, giữ file và task đã đăng ký (thêm khi implement)
  When register và chạy được nhưng app không trả lời trong 60 giây
  Then in "[service] FAIL install step=start_timeout" kèm dòng "[service] log=<installRoot>\logs\service.log", exit 1; task vẫn được đăng ký (status/stop/uninstall dùng được)
```

### Phần C — Launcher

```gherkin
Scenario: AC-13 Launcher chạy release hiện hành
  Given installRoot có service.json {port 4317, nodePath N, env {GH_HOST "h"}}, current.txt "﻿20261203-101500\r\n" (có BOM và xuống dòng), release đó có apps\app\web\dist\index.html và apps\app\src\main.ts
  When launcher chạy
  Then spawn N với args ["--import", "tsx", "<installRoot>\releases\20261203-101500\apps\app\src\main.ts"], cwd "<installRoot>\releases\20261203-101500\apps\app", env có PORT "4317" và GH_HOST "h", windowsHide true
  And service.log có "[launcher] START release=20261203-101500 port=4317", mọi dòng stderr của app được ghi tiếp vào service.log, khi app thoát mã n thì có "[launcher] EXIT code=n" và launcher thoát mã n
  And service.log lớn hơn 1 MiB lúc launcher khởi động thì được đổi thành service.log.1 (ghi đè bản .1 cũ) trước khi ghi

Scenario: AC-14 Launcher từ chối release không chạy được
  When service.json thiếu/hỏng, current.txt thiếu, id không khớp YYYYMMDD-HHmmss (vd "..\x", rỗng), thư mục release không có, hoặc thiếu web\dist\index.html
  Then service.log có "[launcher] FAIL <service_config|current_missing|release_invalid|release_missing|build_missing>", không spawn app, launcher thoát mã 3
```

### Phần D — Vận hành

```gherkin
Scenario: AC-15 Dừng
  Given task đang chạy và AppProcesses.find trả pid 4100 (node app)
  When "bridge-tools.cmd stop"
  Then gọi TaskScheduler.end("Bridge Tools"), rồi killTree(4100) nếu pid đó còn trong find, rồi chờ AppProbe trả "none" tối đa 15 giây
  And in "[service] OK stop" exit 0
  And task không chạy và không có process app → "[service] OK stop already_stopped" exit 0
  And sau 15 giây cổng vẫn có app trả lời → "[service] FAIL stop stop_timeout port=4317" exit 1
  And task chưa cài (service.json/task không có) → "[service] FAIL stop not_installed" exit 2

Scenario: AC-16 Chạy
  Given task đã cài, không chạy, cổng không có app
  When "bridge-tools.cmd start"
  Then gọi TaskScheduler.run, chờ AppProbe "app" tối đa 60 giây → "[service] OK start release=<id> port=4317"
  And app đã trả lời trên cổng trước khi chạy: task đang chạy → "[service] OK start already_running"; task không chạy → "[service] FAIL start running_outside_task port=4317" exit 2 (có pnpm start khác đang chạy; không gọi run)
  And task bị tắt (disabled) → "[service] FAIL start task_disabled" exit 2
  And (thêm khi implement) task chưa cài (service.json hỏng/không có hoặc task missing) → "[service] FAIL start not_installed" exit 2; cổng bị chương trình khác chiếm → "[service] FAIL start port_in_use port=<n>" exit 2; TaskScheduler.run bị từ chối → "[service] FAIL start run_task code=<mã>" exit 1
  And không trả lời sau 60 giây → "[service] FAIL start start_timeout" + dòng log=, exit 1

Scenario: AC-17 Khởi động lại
  When "bridge-tools.cmd restart"
  Then chạy stop rồi start; stop FAIL thì không start và in dòng FAIL của stop

Scenario: AC-18 Tình trạng
  When "bridge-tools.cmd status"
  Then in một dòng "[service] STATUS task=<missing|ready|running|disabled> app=<up|down|other> release=<id|none> version=<version trong build-info của release|unknown> port=<n> last_run=<ISO UTC|never> last_result=<hex>:<giải nghĩa>"
  And giải nghĩa dùng bảng của diagnose (0x41301, 0x41303, 0x41306, 0x80070002, …) thêm: 1 = "app thoát mã 1 (already_running, port_in_use, lỗi lưu trữ hoặc crash; xem service.log)", 2 = "lỗi cấu hình (xem service.log)", 3 = "launcher không chạy được release (xem service.log)"
  And task=ready, app=up → thêm "note=running_outside_task"
  And exit 0 khi đọc được trạng thái (kể cả task=missing)

Scenario: AC-19 Gỡ
  Given task đã cài
  When "bridge-tools.cmd uninstall"
  Then dừng như AC-15 rồi TaskScheduler.unregister("Bridge Tools")
  And in "[service] OK uninstall" và dòng "[service] dir=<installRoot>" kèm lời nhắc xoá thư mục bằng tay; không xoá installRoot, không đụng dataDir
  And task không có → "[service] OK uninstall already_removed"
  And dừng thất bại (stop_timeout) → vẫn gỡ task, in "[service] WARN stop_timeout" trước dòng OK
  And (thêm khi implement) dòng nhắc xoá tay là "[service] WARN remove_dir_manually" (sau dòng dir=); unregister bị từ chối → "[service] FAIL uninstall unregister_failed code=<mã>" exit 1

Scenario: AC-20 Lệnh và tham số sai
  When "service" không có lệnh, lệnh lạ, hoặc cờ lạ
  Then in cách dùng và "[service] FAIL usage" exit 2
  And "bridge-tools.cmd install" (từ thư mục cài) → "[service] FAIL install run_from_source" exit 2
  And (thêm khi implement) cờ của install là "--dir <v>" hoặc "--dir=<v>", mỗi cờ tối đa một lần và phải có giá trị; các lệnh khác không nhận tham số; "--port" không phải số → port_invalid (qua AC-6)
  And (thêm khi implement) lỗi Task Scheduler không bắt được ở lệnh → "[service] FAIL <lệnh> task_scheduler code=<mã>" exit 1 (vd code=powershell_not_found trên máy không có PowerShell); lỗi lạ khác → "[service] FAIL <lệnh> unexpected" exit 1, không in stack/đường dẫn
  And (thêm khi implement) lệnh vận hành (không phải install) chạy từ thư mục nguồn bằng "pnpm -s service <lệnh>" dùng installRoot mặc định C:\tools\bridge-tools; "bridge-tools.cmd" đặt BRIDGE_TOOLS_ROOT nên dùng đúng thư mục cài
```

### Phần E — README vận hành

```gherkin
Scenario: AC-21 README vận hành tiếng Việt
  Given file README vận hành (vị trí theo Câu 5)
  Then có các mục: Chuẩn bị (dẫn tới cài gh / Claude CLI / config.json hiện có), Cài lần đầu (giải nén, pnpm install, pnpm -s service install, cờ --dir/--port/--commit), Dừng / chạy / khởi động lại / tình trạng, Gỡ (và xoá thư mục bằng tay; dữ liệu ở dataDir giữ nguyên), Xem log (service.log, app.log, /status), Xử lý sự cố (bảng: từng dòng [service] FAIL / [launcher] FAIL / last_result → nguyên nhân → cách sửa, gồm GH_HOST, GPO chặn task, cổng bị chiếm, pnpm start song song, chớp cửa sổ lúc đăng nhập, file cấu hình Claude CLI), và chỗ trống "Cập nhật bản mới / quay lại bản cũ" ghi "(020b)"
  And mọi lệnh trong README khớp tên lệnh, cờ, dòng FAIL của spec này (reviewer đối chiếu)
```

### Bảng "Khoá bằng"

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/shared/infrastructure/build-info.test.ts` |
| AC-2 | unit | `apps/app/src/main-wiring.test.ts` |
| AC-3, AC-4 | e2e | `e2e/specs/020a-background-service.spec.ts` |
| AC-5 | unit (route) | `apps/app/src/server/app.test.ts`, `apps/app/src/queries/status.test.ts` |
| AC-6…AC-12 | unit (fake port) | `apps/app/src/cli/service/install-service.test.ts`, `apps/app/src/cli/service/domain/*.test.ts` (`validateInstallDir`, `releaseId`, `commitFromSource`, `taskDefinition`) |
| AC-13, AC-14 | unit (process con giả, thư mục tạm) | `scripts/service/launcher.test.ts` |
| AC-15…AC-20 | unit (fake port) | `apps/app/src/cli/service/*.test.ts` |
| AC-10 (script PowerShell thật), adapter `TaskScheduler` / `AppProcesses` | unit mức process (`fake-powershell.mjs` ghi lại script đã giải mã) | `apps/app/src/cli/service/infrastructure/*.test.ts` |
| AC-21 | review (reviewer đối chiếu README với spec) | README vận hành |
| Hành vi thật trên Windows | bảng kiểm tay | dưới đây |

Không e2e được Task Scheduler, PowerShell, `taskkill` (Linux CI, chế độ fake). Chỉ phần phiên bản trên `/status` có e2e.

### Bảng kiểm Windows (máy công ty, user non-admin; ghi kết quả vào `docs/spikes/diagnose.md` mục "Kiểm chạy nền (020a)")
| Bước | Thao tác | Mong đợi |
|---|---|---|
| W0 | Dừng `pnpm start` đang chạy trong terminal. Ghi `$env:npm_execpath` (qua `pnpm exec node -p "process.env.npm_execpath"` hoặc `pnpm -s exec`; S4: `.exe`/`.cjs`). Tải zip, giải nén, `pnpm install`, `pnpm -s service install` (lần thử thêm với `--dir` có chữ Việt, vd `C:\tools\Công cụ`: `bridge-tools.cmd status` chạy đúng, M1) | `[service] OK install release=… port=4317`; `C:\tools\bridge-tools\releases\<id>` có `node_modules`, `apps\app\web\dist`, `build-info.json`, `config\claude-cli.local.json` |
| W1 | (trong W0) User không phải admin | Đăng ký được task có trigger lúc đăng nhập. Không được → ghi `code=` của `step=register_task`, dừng, báo (Câu 4) |
| W2 | `schtasks /query /tn "Bridge Tools" /xml` | Có `LogonTrigger` với `UserId` của mình, `ExecutionTimeLimit` `PT0S`, `DisallowStartIfOnBatteries` false, `StopIfGoingOnBatteries` false, `MultipleInstancesPolicy` IgnoreNew, không có `RestartOnFailure` |
| W3 | Đăng xuất rồi đăng nhập lại | Sau ~30 s app tự chạy (mở `http://localhost:4317` được). Ghi lại: có thấy cửa sổ chớp không, bao lâu. Không có cửa sổ console nào ở lại. Task Manager: một `powershell.exe` + một `node.exe` launcher + một `node.exe` app |
| W4 | Khởi động lại máy, đăng nhập | Như W3; `/status` poll chạy; `app.log` có `[startup] version=<id> commit=…`; job dở trước khi tắt máy được dịch tiếp (`[queue] START recovered=…`), không toast trùng |
| W5 | Có issue mới trên board (hoặc chờ) | Toast tiếng Việt hiện khi app chạy bằng task; bấm toast mở `http://localhost:4317/issues/<id>` |
| W6 | `/status` | Hiện phiên bản `<id>` (và commit nếu cài từ thư mục `brigde-tools-<sha>`); `GH_HOST` đúng (đã lấy từ `service.json`, không cần `setx`); `gh` OK trên /status khi app chạy bằng task (S5: `APPDATA`/`LOCALAPPDATA` đủ) |
| W7 | Khi đang dịch một job (`claude` có trong Task Manager): (a) `Stop-ScheduledTask -TaskName "Bridge Tools"` một mình, xem Task Manager, rồi (b) `bridge-tools.cmd stop` | (a) ghi lại: node app / `claude` có còn sống không (cập nhật ADR-0026 "Cần kiểm chứng"). (b) `[service] OK stop`; không còn `node.exe` app, `claude`, `gh` nào của app; `localhost:4317` không mở được |
| W8 | `bridge-tools.cmd start`, rồi `status` | `[service] OK start …`; `status` `task=running app=up release=<id> version=<id>` |
| W9 | Task đang chạy, mở terminal `pnpm start` trong thư mục nguồn | `[startup] FAIL already_running`, task không bị ảnh hưởng |
| W10 | `bridge-tools.cmd stop`; `pnpm start` trong terminal; `bridge-tools.cmd start`; `status` | `start` → `FAIL start running_outside_task`; `status` có `note=running_outside_task`. Dừng `pnpm start`, `start` lại → OK |
| W11 | Sửa `config.json` sai (vd `pollIntervalMin: 0`), `restart`, `status`, mở `service.log` | `start_timeout`; `status` `last_result=0x2:lỗi cấu hình`; `service.log` có `[startup] FAIL config_invalid field=pollIntervalMin`. Sửa lại, `restart` → OK |
| W12 | (Laptop) rút sạc khi app đang chạy | App vẫn chạy |
| W13 | `bridge-tools.cmd uninstall` | `[service] OK uninstall`; Task Scheduler không còn "Bridge Tools"; app không chạy; `dataDir` nguyên vẹn. Xoá tay `C:\tools\bridge-tools` được (không có file bị khoá) |
| W14 | Rà output các lệnh | Dòng `[service] FAIL …` không có đường dẫn, `GH_HOST`, login |

Ghi chú (không sửa code, sửa theo review): N4 task mặc định Priority 7 (thấp hơn tiến trình thường): nếu dịch chậm thì cân nhắc `-Priority 5/6` khi đăng ký; N5 `user` lấy từ `USERDOMAIN\USERNAME` có thể sai trên máy Entra ID/AAD (kiểm `whoami` nếu `register_task` báo lỗi principal); N8 `stop` ngay lúc launcher vừa khởi động có thể race (task đã `end` nhưng app chưa spawn): chạy `status`/`stop` lại.

W1 hoặc W3 không đạt → ghi Workflow log, báo user (phương án lùi: Câu 4 / `conhost --headless`).

## Spec đã khoá bị ảnh hưởng
- `e2e/specs/009-*.spec.ts`: chỉ thêm trường `build` vào `GET /api/status` và một dòng trên trang; không đổi testid/copy cũ. Designer cần đặt dòng phiên bản không phá các locator hiện có (vd. không đổi nội dung `status-log-file`). Không spec khoá nào phải sửa nếu giữ nguyên.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm "020a, draft"): **Thư mục cài** (`installRoot`), **Bản phát hành** (`Release`, id `YYYYMMDD-HHmmss`), **Bản hiện hành** (`current.txt`), **Thông tin bản dựng** (`BuildInfo`), **Tác vụ chạy nền** (`ServiceTask`, tên `Bridge Tools`), **Launcher** (`launcher.mjs`), **Lệnh vận hành** (`service` / `bridge-tools.cmd`), **Log dịch vụ** (`service.log`).
- Aggregate / invariant / event: không đổi. Invariant vận hành mới: `dataDir` không bao giờ nằm trong `installRoot` và không bị lệnh cài/gỡ đụng tới; `current.txt` chỉ được ghi sau khi release đã build xong (020b dựa vào điều này).
- Port mới: `TaskScheduler`, `AppProcesses`, `AppProbe`, `PackageManager`, `InstallFiles` — port của CLI vận hành (`apps/app/src/cli/service/`), không phải của process app. `StatusView.build`.
- ADR: **ADR-0026** (Proposed) — chạy nền bằng Task Scheduler qua PowerShell ẩn + launcher, thư mục cài `releases` + `current.txt`, dừng bằng kill cây process, `BuildInfo`.
- `docs/domain/bounded-contexts/operations.md`: thêm mục 020a (BuildInfo trên `/status`; CLI vận hành nằm ngoài process app).

## UI (nếu có)
Bỏ bước design (user, GATE 1 2026-12-04): dùng lại kiểu dòng/ô sẵn có của trang `/status`, không thêm khối mới. Trên `/status` một dòng/ô "Phiên bản" hiện `version` và (nếu có) 7 ký tự đầu `commit`; ca `dev` ("Chạy từ mã nguồn") và `unknown` ("Không rõ phiên bản") có copy riêng. Nhãn: "Phiên bản". Testid: `status-build-version`, `status-build-commit` (chỉ có khi có commit). Không thêm nút.

## Ngoài phạm vi
- Deploy từ zip, rollback, giữ 3 bản, sao lưu `app.db`, file `Deploy Bridge Tools.cmd` trên Desktop (020b; Câu 1).
- Tự khởi động lại khi app chết, đổi mã thoát của lỗi khởi động dự kiến (Câu 2).
- Tắt êm (route HTTP tắt app), huỷ `claude -p` khi tắt.
- Lối tắt Startup folder thay cho Task Scheduler (Câu 4).
- Cài `gh`, Claude CLI, tạo `config.json` lần đầu (021 / wizard 013b).
- Lệnh vận hành trên Linux/macOS (in `unsupported_platform`).
- Hiện trạng thái task / nút dừng-chạy trên UI.

## Câu hỏi mở
User duyệt cả 5 đề xuất mặc định ở GATE 1 (2026-12-04).
- [x] 1. **`Deploy Bridge Tools.cmd` trên Desktop:** chuyển sang 020b (020a không tạo; điểm vào `<installRoot>\bridge-tools.cmd` có sẵn để 020b thêm `deploy`)? **Đề xuất: có, chuyển sang 020b** (phản biện 15).
- [x] 2. **Tự khởi động lại khi app chết:** 020a không tự khởi động lại (không restart-on-failure, launcher không lặp); app chết thì nằm im tới lần đăng nhập sau hoặc `start`, `status` cho biết mã thoát? **Đề xuất: đồng ý**; nếu thấy crash khi vận hành thì mở story đổi mã thoát + thử lại có giới hạn (phản biện 9).
- [x] 3. **Biến môi trường cho task:** lệnh cài chép `GH_HOST` (và `APP_DATA_DIR` nếu có) của phiên hiện tại vào `service.json`, launcher đặt lại; đổi host thì gỡ rồi cài lại (hoặc sửa `service.json` rồi `restart`)? Thay vì bắt người dùng `setx GH_HOST`. **Đề xuất: chép vào `service.json`** (phản biện 1).
- [x] 4. **Nếu GPO chặn user thường tạo task có trigger đăng nhập** (bước W1): dừng ở `FAIL step=register_task` và báo, chưa làm phương án lối tắt Startup folder trong 020a? **Đề xuất: đồng ý**, chỉ làm phương án lùi khi W1 thật sự fail.
- [x] 5. **README và cỡ story:** README vận hành đặt ở `docs/operations/README.md`, thêm `README.md` ngắn ở gốc repo (thấy ngay khi giải nén zip / trên GitHub) chỉ tới nó; giữ 020a là một story M (làm Phần A phiên bản trước, tách thành 020a-1 chỉ khi cần cắt)? **Đề xuất: đồng ý cả hai.**

## Kế hoạch implement
(Mỗi bước một commit; thứ tự domain → application → infrastructure → HTTP → UI. Phần A đi trước, độc lập với Phần B–E.)
1. **`BuildInfo`:** `shared/infrastructure/build-info.ts` (`parseBuildInfo`, đọc file tương đối theo mã nguồn) + test. AC-1. `feat(shared): build info (020a)`.
2. **Dòng `[startup] version=`:** `main-wiring.ts` in sau khi mở file log; test thứ tự và ca startup lỗi. AC-2.
3. **`StatusView.build` + harness:** `queries/status.ts`, composition root (thật: đọc file; fake: holder), `POST /__test__/build-info`, `Harness.setBuildInfo`, bảng trong `docs/architecture/testing-harness.md`; test route. AC-5.
4. **UI `/status`** theo mục UI (e2e AC-3/AC-4 đã khoá).
5. **Hàm thuần CLI vận hành:** `cli/service/domain/` — `releaseId`, `parseCurrentRelease`, `validateInstallDir`, `commitFromSource`, `taskDefinition` (+ script PowerShell, quote), `formatServiceLine`, `describeLastResult`. AC-8, AC-10 (phần cấu trúc), AC-18 (giải nghĩa).
6. **Launcher:** `scripts/service/launcher.mjs` (Node thuần, không dependency) + `launcher.test.ts` (process con giả, thư mục tạm, BOM, cắt log). AC-13, AC-14.
7. **Ports + use case:** `cli/service/*.port.ts`, fake cạnh test; `InstallService` (AC-6, AC-7, AC-9, AC-11, AC-12), `StopService`/`StartService`/`RestartService`/`StatusService`/`UninstallService` (AC-15…AC-19).
8. **Adapter thật:** `PowerShellTaskScheduler` (`ScheduledTasks` qua `-EncodedCommand`, như diagnose), `WindowsAppProcesses` (`Get-CimInstance Win32_Process` + `taskkill /PID /T /F`, dùng lại cách của `kill-process-tree.ts`), `HttpAppProbe`, `PnpmPackageManager` (`node <npm_execpath>`), `NodeInstallFiles` (`fs.cpSync` có bộ lọc); test mức process với `fake-powershell.mjs`. AC-10 (script thật).
9. **CLI + điểm vào:** `cli/service/main.ts` + `run-service.ts` (parse cờ, AC-20), script `service` ở `package.json` gốc, mẫu `bridge-tools.cmd`.
10. **Docs:** README vận hành (AC-21), mục "Kiểm chạy nền (020a)" trong `docs/spikes/diagnose.md` (bảng kiểm), câu trạng thái + lệnh trong `CLAUDE.md` (cần user đồng ý), ADR-0026 cập nhật "Ghi nhận khi triển khai". `pnpm verify` xanh. Bảng kiểm Windows do user chạy.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-03 | Spec draft, 21 AC (AC-3/AC-4 e2e; AC-1, AC-2, AC-5, AC-6…AC-20 unit; AC-21 review) + bảng kiểm Windows W0–W14. ADR-0026 Proposed. Phản biện chính: `GH_HOST` không có trong ngữ cảnh task; lỗi khởi động mất khi chạy ẩn (→ `service.log`); `pnpm start` sinh cây process + cwd `web/dist` (→ launcher chạy `node --import tsx` thẳng); dừng = kill cây process; mặc định task 72h / pin; không restart-on-failure; file cấu hình Claude CLI không có trong zip. 5 câu hỏi mở có đề xuất mặc định |
| GATE 1 | 2026-12-04 | User duyệt spec và cả 5 đề xuất mặc định; bỏ bước 2 design (UI chỉ một dòng, dùng kiểu sẵn có). Được phép sửa `CLAUDE.md` ở bước 10 theo luồng thường |
| 3 Khoá e2e | 2026-12-04 | AC-3, AC-4 đỏ (harness 404); user duyệt và uỷ quyền chạy tới PR không cần hỏi |
| Sửa theo review | 2026-12-04 | M1 (`bridge-tools.cmd` không nhúng installRoot, `chcp 65001`), S1 (exit 4 khi thiếu node), S2 (realpath/hoa-thường), S3 (`install.log`, `exit=`), S4 (`npm_execpath` .exe/.js), S5 (bù `APPDATA`), S6 (test unregister), N2, N3, N6, N7, N9; ghi chú N4/N5/N8 vào bảng W |
| 4 Implement lượt 3 | 2026-12-04 | Adapter thật + test mức process, `main.ts`/`run-service.ts`, script `service`, README vận hành, bảng kiểm W0–W14 trong diagnose, cập nhật CLAUDE.md/ADR-0026. Bảng kiểm Windows chưa chạy (user) |
| 6 Review vòng 2 | 2026-12-04 | APPROVED. Orchestrator sửa should-fix (`set "CURRENT="` + `if not defined CURRENT` trong `bridge-tools.cmd`) và nit JSDoc; nit còn lại để sau (install.log không xoay vòng, Ctrl+C không khôi phục chcp, tên `TaskSchedulerError` cho lỗi tìm process, thứ tự Workflow log) |
| 7 PR | 2026-12-04 | Spec done, roadmap ✅; ADR-0026 giữ Proposed tới khi user chạy bảng kiểm W0–W14 trên Windows |
