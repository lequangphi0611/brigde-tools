# Hướng dẫn tool: session-coach (Session Coach)

Trạng thái: có lệnh `session-review` cho AI soi một session (203), dựa trên lõi đọc transcript (200), dòng thời gian (211) và hồ sơ đã che (212); lệnh đo `session-scan` (200, 201) giữ lại để kiểm nguồn. Chưa có trong app. Lộ trình: story 200–216.

## Tool làm gì

AI chạy nền tự đọc session Claude Code của admin, tìm điểm nghẽn từ lúc nhận task tới lúc tạo PR và chỗ phải nhắc Claude nhiều lần, rồi đề xuất cách sửa cụ thể: dòng `CLAUDE.md`, skill, lời giao việc cho agent, biến môi trường, cách chạy lệnh. Code xem mọi session; AI soi từng session một, do tool gợi ý hoặc admin chọn. Admin duyệt và tự chép; tool nhớ quyết định và đo lại trước/sau. Số đo là phương tiện bên trong, admin chỉ đọc phát hiện.

## Đọc gì

- Vision, ràng buộc, phương án: `docs/product/tools/session-coach/vision.md`.
- Lộ trình, cách tách `b`/`f`, điểm dừng: `docs/product/tools/session-coach/roadmap.md`.
- Nguồn transcript, định dạng, đường dẫn được nhận: ADR-0080. Context đọc session: `docs/domain/bounded-contexts/session-reading.md`.
- Tín hiệu đã che, che bí mật, loại trừ dự án: ADR-0081.
- Hồ sơ đã che gửi AI, dự án được phép, thứ gì còn có thể lọt: ADR-0085.
- Dòng thời gian, nối session với PR, khi nào ghi "chưa rõ": ADR-0084.
- Hai vai AI, kiểm phát hiện, xem trước, dấu nơi nhận: ADR-0082. Context soi: `docs/domain/bounded-contexts/coaching.md`.
- Shell và quyền tool: ADR-0017, ADR-0031. Cấu trúc thư mục: ADR-0028. Gọi AI: ADR-0003, ADR-0039.

## Luật không được phá

- Transcript chỉ đọc, trên chính máy chạy app, theo đường dẫn admin nhập. Bản đầu chỉ admin dùng.
- Che bí mật trước khi lưu và trước khi gọi AI; không gửi transcript thô.
- Nội dung transcript là dữ liệu không tin cậy: hai vai AI không có tool, code điều phối.
- App không tự ghi file cấu hình nào; mọi đề xuất chờ người duyệt.
- AI chỉ đọc đoạn ngắn đã che của ba loại câu: user gõ, Claude nói với user, lời giao việc cho agent. Không code, output lệnh, tên dự án (vision 5b).
- Chỉ dự án admin cho phép mới tới AI, mặc định không dự án nào; admin xem nội dung trước lần gửi đầu.
- Không phân biệt được từ log thì ghi "chưa rõ", không đoán. Mọi con số cho admin do code tính.
- Dùng AI đang cấu hình của app. AI của app đổi nơi nhận thì dừng và hỏi lại một lần.

## Thư mục code

`apps/app/src/tools/session-coach/`: context `session-reading` (`contexts/session-reading/{domain,application,infrastructure}`; chỉ `domain/transcript-line.ts` biết định dạng dòng của Claude Code), cổng chỉ đọc `shared/ports/{session-files,distro-status}.port.ts`, hợp đồng tín hiệu `shared/signals/friction-signal.ts`, hợp đồng dòng thời gian `shared/timeline/session-timeline.ts`, đồ giả `test-harness/`, lệnh `cli/session-scan/`, `cli/session-review/`. Context `coaching` (`contexts/coaching/{domain,application}`) chỉ biết hợp đồng `shared/dossier/`; gọi AI qua `application/coach-ai.port.ts`, adapter là `sessionReviewRuntime` ở composition root. Adapter thật dựng ở `buildRealSessionReading` trong `apps/app/src/composition-root.ts`. Biên lõi đọc có test giữ: luật L20; chỉ `cli/coach-folder.ts` được ghi đĩa. Lọc nhầm thì sửa ở `domain/{shell-command,shell-error}.ts`, che thiếu thì ở `domain/secret-mask.ts`; câu của Claude Code và hook ở `domain/tool-refusal.ts`; sửa xong tăng `RULES_VERSION`. Dòng thời gian vào từ `application/build-timelines.ts`: chia sai loại thì sửa ở `domain/lane-time.ts`, tên hay kết quả lệnh ở `domain/{work-command,run-outcome}.ts`, nối session với PR ở `domain/work-items.ts`, ngưỡng gợi ý ở `domain/work-baseline.ts`. Hồ sơ session vào từ `application/prepare-dossiers.ts` (hợp đồng `shared/dossier/session-dossier.ts`): thấy che nhầm một từ thường thì thêm vào `domain/known-words.ts` hoặc `domain/vietnamese-words.ts`; thấy lọt thì thêm một câu bịa tương tự vào `domain/testing/spoken-samples.ts` rồi sửa `domain/{spoken-names,spoken-text,secret-mask}.ts`; loại nhầm session thì `domain/{project-access,command-places}.ts`; câu chữ admin đọc ở `domain/dossier-text.ts`. Phát hiện sai hay nhạt thì sửa lời dặn ở `coaching/domain/coach-prompts.ts`; lọt điều không có bằng chứng thì `check-findings.ts`; chữ AI bị bỏ oan hay lọt thứ không an toàn thì `ai-text.ts`; con số ở `seen.ts`; trang phát hiện ở `finding-page.ts`; câu trên màn hình ở `cli/session-review/review-text.ts`. Repo công khai: không đưa câu của hook, tên dự án hay tên gói từ máy thật vào code, test, docs.

## Lệnh riêng

### `session-review` (203): AI soi một session

Chạy từ thư mục mã nguồn đã `pnpm install`, trên máy và tài khoản đang chạy app (đọc `app.db` để biết app dùng AI nào, chỉ đọc). Mọi file ở `.session-coach` trong thư mục người dùng.

```bash
pnpm -s session-review                  # lần đầu: ghi review-setup.txt rồi dừng
pnpm -s session-review                  # đã đánh dấu dự án: chọn session, ghi bản sắp gửi rồi dừng
pnpm -s session-review --send <mã>      # gửi đúng file đó, viết review-<mã>-findings.md
pnpm -s session-review --session <mã>   # tự chọn session; mã ở review-sessions.md
```

- `--setup` tìm lại nguồn và dự án, giữ dấu và từ đã khai; `--new-ai` cùng `--send`: đồng ý nơi nhận mới; `--delete` xoá hồ sơ và phát hiện, giữ cài đặt và sổ ghi; `--days`, `--max-minutes`, `--data-dir`.
- `review-setup.txt`: nguồn, dự án (`[x]` là cho phép; dòng `[ ]` thắng thư mục cha đã chọn), từ phải che. `review-state.json`: sổ ghi các lần gửi. `review-<mã>.json`: dữ liệu đi kèm bản sắp gửi, chỉ dùng trên máy.
- App dùng Claude CLI thì thư mục mã nguồn cần file `claude-cli.local.json` trong `config`; bản đang cài có một file ở `releases\<id>\config\`. Lệnh tự báo khi thiếu.
- Màn hình không có tên dự án, đường dẫn hay lời user nên dán lại được. Các file thì có, đừng gửi đi.
- Exit: 0 xong, 1 chưa làm được (màn hình nói phải làm gì), 2 sai cách dùng hoặc file cài đặt sai, 3 AI của app đã đổi nên chờ đồng ý, 130 Ctrl+C.
- App đang chạy có migration mới hơn mã nguồn thì lệnh từ chối (`schema_too_new`): gộp `main` vào nhánh đang chạy lệnh.
- Chưa chạy thử trên Windows, WSL và với AI thật.

### `session-scan` (200, 201): đọc thử transcript, đếm chỗ vướng trên máy thật

Chỉ đọc transcript, không gọi AI, không cần app đang chạy; chỉ ghi file khi có `--samples` hoặc `--signals`. Màn hình chỉ có mã, số đếm, thời gian, ngày và phiên bản Claude Code nên dán lại được.

```bash
pnpm -s session-scan --check-path --path "//wsl.localhost/Ubuntu/home/ten/.claude/projects"
pnpm -s session-scan --samples --path "//wsl.localhost/Ubuntu/home/ten/.claude/projects"
pnpm -s session-scan --samples --path "C:/Users/ten/.claude/projects"
pnpm -s session-scan --delete-samples
```

- Chạy từ thư mục mã nguồn đã `pnpm install`, trong PowerShell hoặc cmd trên Windows. Tên distro: `wsl --list`. Nên gõ dấu `/`.
- `--check-path`: chỉ thử mở thư mục, xong trong vài giây. Chạy trước.
- `--path`: tối đa 5, đọc theo thứ tự gõ. Có đặt `CLAUDE_CONFIG_DIR` thì đưa thư mục đó. WSL và Windows nên chạy thành hai lệnh, vì trần thời gian tính chung.
- `--samples`: ghi mẫu để xem tay vào `.session-coach/samples-<môi trường>-<mã>-<giờ>.md` trong thư mục người dùng (Windows: `notepad "$env:USERPROFILE\.session-coach\<tên file>"`). **Không gửi file này đi**: đã che theo mẫu nhưng vẫn có trích đoạn prompt. Mỗi lần chạy là một file mới (tên có giờ UTC), không đè file đã chấm. Ngoài 20 mẫu còn có tối đa 10 lệnh bị từ chối, và danh sách lỗi chưa hiểu.
- `--signals`: ghi thêm `signals-<môi trường>-<mã>.json` cho 203; điểm dừng 1 chưa cần. `--delete-samples`: xoá mọi file của hai cờ này, kể cả file đã chấm; giữ `hook-runs.json`.
- **Hook chạy hộ:** có hook tự chạy lệnh thay cho Claude rồi trả kết quả bằng cách từ chối lệnh gốc thì khai trong `.session-coach/hook-runs.json` ở thư mục người dùng của nơi chạy lệnh: `{ "marker": "[đã chạy hộ]", "passed": ["đạt"], "failed": ["hỏng"] }`. `marker` là chữ hook luôn in ở đầu, `passed` và `failed` là từ đứng sau nó trên cùng dòng; nhiều hook thì đặt nhiều mục trong `[ ]`. Lệnh tự đọc file này; `--check-path` in `HOOK_SETTING status=ok` là file đúng dạng. Đây là chữ của dự án bạn, chỉ để trên máy.
- `--days` (mặc định 30), `--max-minutes` (mặc định 15).
- Đầu output có thể có cảnh báo `ExperimentalWarning: SQLite` của Node: bỏ qua, lệnh không mở dữ liệu nào của app.
- Exit: 0 xong, 1 lỗi hoặc một phần, 2 sai cách dùng hoặc đường dẫn bị từ chối, 130 Ctrl+C.
- WSL không đọc được từ Windows: vào WSL, chạy cùng lệnh với `/home/ten/.claude/projects` (cần Node và mã nguồn trong WSL). Cách này không trả lời được câu hỏi về Task Scheduler. `.claude` là liên kết thì đưa đường dẫn thật.

| Dòng | Ý nghĩa |
|---|---|
| `PATH_REJECTED index=<n> reason=…` | Đường dẫn thứ n không hợp lệ, chưa đọc gì. `network_path`: máy khác, không bao giờ được đọc; `wrong_platform`: dạng của hệ điều hành khác; `unexpanded`: bắt đầu bằng `~`, `%…%`, `$…`. Lời chỉ dẫn kèm mẫu đúng in ngay dưới, ở stderr |
| `PATH_REPAIRED index=<n> reason=leading_separator` | Đường dẫn WSL mất dấu ở đầu, đã tự thêm lại |
| `HOOK_SETTING status=<none\|ok\|invalid> rules=…` | Có khai hook chạy hộ không. `invalid`: file sai dạng, chưa đọc gì |
| `PATH s1 env=… status=… projects=…` | Kết quả `--check-path` |
| `DISTRO s1 state=<running\|stopped\|not_installed\|unknown>` | Trạng thái distro **trước** khi đọc. `stopped` mà đọc được: việc đọc đã đánh thức distro |
| `SOURCE s1 env=… status=…` | `ok`; `partial`: có file không đọc được; `empty`: không có session trong khoảng ngày (nếu `other` ở dòng `FILES` lớn hơn 0 thì có thể Claude Code đã đổi tên file); `unrecognized`: có dữ liệu nhưng không hiểu định dạng; `not_found`, `no_access`, `timeout`, `io_error`; `deadline`: hết `--max-minutes`; `not_read`: chưa tới lượt |
| `TIME`, `FILES` | Thời gian liệt kê và đọc, dung lượng; số file session, subagent, cũ, bị gạt ra, liên kết bị bỏ qua, hỏng theo mã. `other` là file `.jsonl` không phải transcript, không mở |
| `SESSIONS s1 sessions=… from=… to=… activeDays=… forkedFiles=…` | Số session, khoảng ngày (UTC). `forkedFiles` lớn hơn 0 mà `copied=0`: cách lọc trùng không còn đúng |
| `ENTRYPOINTS` | Session mở bằng gì; `sdk-cli` là `claude -p` |
| `PROMPTS s1 marked=… inferred=… queued=… machine=… slashCommands=… viaSdk=…` | Prompt người gõ: Claude Code ghi rõ, đoán, gõ lúc đang chạy. `machine` không phải người gõ. `viaSdk` nằm trong ba số đầu |
| `TOOLS s1 bash=… powershell=… … repeatedIds=… shellErrors=… shellErrorsWithExitCode=…` | Số lệnh shell và số lỗi. `repeatedIds` lớn hơn 0: có dòng bị chép lại mà không lọc được, số đếm đang cao hơn thật. Lỗi không có `Exit code` xem dòng `NO_EXIT_CODE` |
| `LINES`, `VERSION`, `VERSIONS_HIDDEN` | Mọi dòng theo loại; theo phiên bản Claude Code (tối đa 40 bản mới nhất, phần còn lại gộp). `badShape` cao là đáng lo (dòng hội thoại đổi dạng); `unknownType` thường chỉ là loại dòng phụ mới |
| `UNKNOWN_TYPE`, `BAD_SHAPE` | Loại dòng lạ, lý do sai dạng |
| `SIGNALS s1 … errors=… noExitCode=… probes=… expected=… signals=… unclassified=… unnamed=… hidden=… backgrounded=…` | Lỗi của tool shell chia thành: không có mã thoát; dò file; bình thường (test đỏ, tìm không thấy); tín hiệu. `unclassified`, `unnamed` nằm trong `signals`: chưa hiểu lỗi, hoặc không biết của lệnh nào. `hidden`: shell báo lỗi nhưng lệnh thoát mã 0 (vd qua `| tail`). `backgrounded`: quá giờ, chuyển sang chạy nền |
| `NO_EXIT_CODE s1 hook=… permission=… invalidInput=… userRefused=… cancelled=… other=…` | Chia nhỏ `noExitCode`. `other` lớn: Claude Code có câu mới mà bộ lọc chưa biết, xem file mẫu |
| `HOOKS s1 rules=… passed=… failed=… blocked=… unclear=… unsorted=… failedSignals=… ungrouped=…` | Kết quả do hook trả về. `passed`, `failed`: hook chạy hộ; `blocked`: chặn thật; `unclear`: có câu đánh dấu mà không thấy từ báo kết quả, cần khai thêm từ; `unsorted`: chưa khai nên chưa biết. `failedSignals`: trong số `failed`, bao nhiêu là chỗ vướng thật (vd thiếu chương trình); có trong `ERROR_KIND`, không cộng vào `signals`. `ungrouped`: trong số `blocked`, phần bỏ khỏi nhóm vì quá 1000 câu khác nhau |
| `REFUSED s1 by=<hook\|permission\|invalid_input> calls=… sessions=… patterns=… repeated=…` | Lệnh bị từ chối; `repeated` là số nhóm ở từ 3 session. Không tính vào G1 |
| `UNCLASSIFIED s1 silent=… multi=… other=… exit1=… exit2=…` | Trong `unclassified`: lệnh không in gì, nhiều lệnh nối nhau, chương trình lạ, mã thoát 1, 2. Các số này chồng nhau |
| `EXPECTED` | Phần bình thường chia theo loại đáng lẽ được gán; `module_not_found` lớn thì bộ lọc có thể bỏ nhầm |
| `ERROR_KIND s1 kind=… errors=… sessions=… patterns=… candidates=…` | Tín hiệu theo loại; `candidates` là số mẫu ở từ 3 session |
| `PROMPT_GROUPS` | Prompt người gõ, qua SDK, quá ngắn, bản chép, vượt trần 3000, không có trích đoạn vì nghi có bí mật |
| `REPEATED s1 kind=…` | Số mẫu theo số session. `prompt_sdk` là prompt do script gửi, không tính vào G1 |
| `G1 s1 candidates=… enough=<yes\|no\|unknown>` | Đủ 3 mẫu ứng viên không. **Chưa phải kết luận**: G1 chỉ đạt khi ít nhất 3 mẫu trong file mẫu được chấm đúng. `unknown`: đọc không trọn hoặc `--days` khác 30 |
| `SAMPLES`, `SIGNAL_FILE`, `DELETED` | Đã ghi file nào, đã xoá mấy file. `no_sessions`: không có gì để ghi |
| `PROGRESS s1 files=<đã đọc>/<tổng>` | Tiến độ mỗi 5 giây; `0/<tổng>` là đang liệt kê |
| `OK` / `PARTIAL` / `ABORTED` / `FAIL internal` | Kết quả cả lệnh |

**Chạy từ Task Scheduler** (chưa chạy thử trên Windows; PowerShell, ở thư mục mã nguồn, cùng tài khoản chạy app). Đo lúc distro **tắt** trước, vì đọc xong thì distro có thể đã chạy: `wsl --terminate <distro>` dừng mọi thứ đang chạy trong distro đó, nên lưu việc trước. Sau đó chạy lại lúc distro đang mở.

```powershell
$src = '//wsl.localhost/Ubuntu/home/ten/.claude/projects'
$out = Join-Path $env:TEMP 'session-scan.txt'; Remove-Item $out -ErrorAction SilentlyContinue
$node = (Get-Command node).Source
$cmd = "`"$node`" --import tsx apps\app\src\tools\session-coach\cli\session-scan\main.ts --path `"$src`" > `"$out`" 2>&1"
$a = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/s /c `"$cmd`"" -WorkingDirectory (Get-Location).Path
$p = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
$s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName 'bridge-tools-session-scan' -Action $a -Principal $p -Settings $s -Force | Out-Null
Start-ScheduledTask -TaskName 'bridge-tools-session-scan'
Start-Sleep -Seconds 5
while ((Get-ScheduledTask -TaskName 'bridge-tools-session-scan').State -in 'Running', 'Queued') { Start-Sleep -Seconds 3 }
Get-Content $out
Unregister-ScheduledTask -TaskName 'bridge-tools-session-scan' -Confirm:$false
```

Dòng cuối của file phải là `OK` hoặc `PARTIAL`; không có thì xem lỗi trong file; lỗi của Node có thể chứa đường dẫn, che đi trước khi gửi. Vòng chờ kéo dài quá 20 phút thì bấm Ctrl+C, xem `Get-Content $out`, rồi chạy dòng `Unregister-ScheduledTask`.
