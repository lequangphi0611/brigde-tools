# 020b — Deploy bản mới từ zip tự tải, tự rollback khi không lên, giữ 3 bản, lệnh rollback, lối tắt Desktop

- Trạng thái: done
- Context: công cụ vận hành ngoài process app (`apps/app/src/cli/service/`, launcher `scripts/service/`); hạ tầng dùng chung (`instance-lock.ts`, `sqlite/migrations.ts`, `build-info.ts`, `data-dir.ts`). ADR-0026 (Proposed, mục "Cho 020b"), ADR-0027 (Proposed, mới)
- Cần UI: không

> **Nguồn:** dòng 020b của `docs/product/roadmap.md` (M6), tách từ 020; mục "Cho 020b" của ADR-0026 và phản biện 5, 13, 14, 15 của spec 020a. Bối cảnh user chốt (2026-12-03): máy chạy thật là máy Windows công ty, user thường; code tới bằng zip GitHub tự tải (không có `.git`); bản cài theo 020a (`C:\tools\bridge-tools`, `releases\<id>`, `current.txt`, `service.json`, `bridge-tools.cmd`, task `Bridge Tools`).

## User story
Là người dùng chạy app nền trên máy Windows công ty, tôi muốn tải zip bản mới từ GitHub rồi bấm đúp một lối tắt trên Desktop để app tự cài bản đó (dựng xong trong khi bản cũ vẫn chạy, chỉ dừng app vài giây lúc đổi bản, sao lưu dữ liệu trước khi đổi, tự quay lại bản cũ nếu bản mới không chạy), và có lệnh quay về bản trước khi bản mới chạy được nhưng có lỗi, để cập nhật app mà không phải gỡ/cài lại hay sợ mất dữ liệu.

## Phản biện story (analyst)
Đã đọc (2026-12-04): spec 020a (mục Thiết kế, AC-6…AC-20, "Cho 020b"), ADR-0026, ADR-0015, `cli/service/*` (`InstallService`, `stopApp`, `StartService`, `waitForProbe`, `servicePaths`, `bridgeToolsCmd`, `PnpmPackageManager`, `NodeInstallFiles`, `parseCurrentRelease`, `commitFromSource`), `scripts/service/launcher.mjs`, `shared/infrastructure/{instance-lock,build-info,data-dir}.ts`, `sqlite/{open-database,app-storage,migrations}.ts`, `docs/operations/README.md`.

1. **Lần deploy đầu tiên không chạy được từ bản 020a.** `bridge-tools.cmd` chạy CLI của **release hiện hành**; release cài bằng 020a không có lệnh `deploy` (sẽ in `FAIL usage`). → Lần chuyển lên bản có 020b đi đường cài lại của 020a (`uninstall` rồi `pnpm -s service install` từ thư mục giải nén mới; `dataDir` không bị đụng nên không mất dữ liệu). README ghi rõ. Không viết code "bootstrap" riêng (Câu 1).
2. **CLI deploy là code cũ cài code mới** (yêu cầu của user nêu rủi ro). Hệ quả:
   - Sửa lỗi trong logic deploy chỉ có hiệu lực **từ lần deploy sau** bản chứa bản sửa. Đường vòng khi deploy cũ có lỗi: chạy deploy bằng code mới từ thư mục giải nén `pnpm -s service deploy <zip>` (lệnh vận hành chạy từ nguồn dùng `installRoot` mặc định, AC-20 của 020a) hoặc cài lại.
   - **Hợp đồng bố cục cài phải tương thích ngược**: `current.txt`, `service.json`, `build-info.json`, `deploy.json`, tham số launcher. Deploy cũ chép `launcher.mjs` của bản mới vào `installRoot` → launcher mới phải đọc được `service.json` cũ. Đổi hợp đồng không tương thích = phải cài lại (ghi vào ADR-0027).
   - Lệnh `rollback` chạy bằng CLI của **bản mới** (bản đang hiện hành). Nếu CLI của bản mới hỏng (vd lỗi import) thì không gọi được rollback → giảm rủi ro bằng kiểm cấu trúc zip có `apps\app\src\cli\service\main.ts` (AC-5) và mục "Quay lại bằng tay" trong README. Chạy thử CLI mới trước khi đổi bản (`cli_check`) dời sang story sau.
   - `bridge-tools.cmd` **không** được deploy ghi lại: cmd.exe đọc file `.bat` theo từng lệnh tại vị trí byte cũ, ghi đè file đang chạy (deploy chạy *trong* `bridge-tools.cmd`) làm cmd.exe đọc rác sau khi node thoát. Đổi mẫu `bridge-tools.cmd` = cài lại. (`launcher.mjs` thì thay được: chỉ được đọc lúc task khởi động, và deploy thay nó khi app đã dừng.)
3. **Sao lưu `app.db` an toàn với WAL.** Kill cứng (020a) để lại `app.db-wal` chưa checkpoint: chép riêng `app.db` là **mất dữ liệu / hỏng**. Chép ba file `app.db`, `-wal`, `-shm` thì đúng nhưng khôi phục phải chép đủ ba và không được để `-wal` cũ nằm cạnh. → Chọn `VACUUM INTO '<backup>'` qua `node:sqlite` sau khi app đã dừng hẳn: một file duy nhất, nhất quán, đã gộp WAL; kiểm lại bằng `quick_check` + đọc `user_version`. Khôi phục: xoá `app.db-wal`, `app.db-shm` rồi thay `app.db` bằng bản sao (chép sang file tạm cùng thư mục rồi đổi tên đè). **Để `-wal` cũ cạnh file khôi phục sẽ làm SQLite áp WAL lạ lên DB → hỏng**; AC-11 khoá điều này bằng test SQLite thật.
4. **"Dừng hẳn" phải nghĩa là không còn ai giữ `app.db`.** `stopApp` của 020a chỉ chờ cổng hết app; cổng đóng không chắc process đã thoát và OS đã nhả handle. Ngoài ra `pnpm start` chạy tay từ thư mục khác không bị `AppProcesses.find` thấy. → Sau `stopApp`, deploy chờ `AppProcesses.find` rỗng (tối đa 15 s) rồi **giữ khoá `instance.lock` của `dataDir`** (cùng cơ chế ADR-0015, thử lại tối đa 10 s) trong lúc sao lưu/khôi phục, nhả trước khi chạy lại task. Khoá bận = có app khác đang dùng `dataDir` → không đụng DB. Đây là ngoại lệ có chủ đích với invariant 020a "không dò trạng thái bằng thử lấy `instance.lock`": deploy chỉ giữ khoá **sau khi đã dừng app**, không phải để dò (cập nhật `operations.md`).
5. **Rollback sau vài ngày: bản sao DB cũ quá.** Migration chỉ tiến (ADR-0008); app từ chối DB có `user_version` lớn hơn số migration nó biết (`schema_too_new`). Vậy:
   - Bản mới **không thêm migration** → bản cũ mở được DB hiện tại → **giữ DB**, không mất gì.
   - Bản mới **có thêm migration** → bản cũ không chạy được với DB hiện tại → **bắt buộc** khôi phục bản sao lúc deploy; mọi thứ ghi sau đó mất: bản dịch (tốn quota Claude để dịch lại), trạng thái đã đọc, project thêm từ UI (013b, `source = app`), theo dõi lại/huỷ theo dõi, và **mốc theo dõi lùi lại → poll kế tiếp coi các thay đổi sau thời điểm sao lưu là mới: dịch lại và có thể bắn toast lần hai** cho issue đã báo.
   → Quy tắc (Câu 4): rollback chỉ khôi phục DB khi `user_version` của DB > số migration lớn nhất của bản đích; luôn in kế hoạch (`db=keep|restore`, giờ sao lưu) và hỏi; trước khi khôi phục luôn sao lưu DB hiện tại (khôi phục được bằng tay). Tự rollback trong deploy thì **luôn** khôi phục (bản sao mới vài giây/phút, bản mới có thể đã chạy migration).
6. **Deploy trùng hoặc zip cũ.** "Cũ hơn bản đang chạy" không suy ra được từ nội dung zip GitHub khi không có `.git` (tên thư mục `brigde-tools-main` không có thời gian; comment zip chưa kiểm chứng trên GHES). → So **giờ tải zip** (mtime của file) với giờ tải zip của bản đang chạy (ghi vào `build-info.json` lúc deploy: `source.downloadedAt`); bản cài bằng 020a chưa có trường này thì so với `builtAt`. Cùng sha256 với zip của bản đang chạy → `already_deployed`. Giới hạn: tải zip A, tải zip B, rồi mới deploy A → B bị coi là cũ (tải lại B). Không có `--force` (muốn về bản cũ dùng `rollback`).
7. **Giải nén.** `tar.exe` của Windows (bsdtar, có từ Windows 10 1803) đọc được zip. **Phải gọi bằng đường dẫn tuyệt đối `%SystemRoot%\System32\tar.exe`**: Git for Windows đưa GNU tar vào PATH, GNU tar không đọc zip. Liệt kê trước (`tar -tf`) để: phát hiện zip tải dở (thư mục trung tâm của zip nằm cuối file → liệt kê lỗi; trình duyệt đặt tên `.crdownload`/`.part` lúc đang tải nên mẫu `*.zip` không khớp file đang tải), kiểm cấu trúc, lấy tên thư mục gốc (commit) và danh sách migration (AC-5). Giải nén thẳng vào `releases\<id>` bằng `--strip-components=1` (không cần đổi tên thư mục — đổi tên trên Windows hay bị antivirus khoá). bsdtar mặc định từ chối mục `..`/đường dẫn tuyệt đối. — **Cần kiểm chứng** trên máy công ty: `--strip-components` với zip, liệt kê zip cắt dở thoát mã ≠ 0 (bảng kiểm D2, D3).
8. **Gọi pnpm khi chạy từ `bridge-tools.cmd`.** Lệnh cài 020a dựa vào `npm_execpath` (chạy qua `pnpm -s service`); `bridge-tools.cmd` và lối tắt Desktop **không có** biến này. Lưu đường dẫn pnpm lúc cài vào `service.json` thì vỡ khi corepack/pnpm đổi phiên bản (đường dẫn có số phiên bản). → `PackageManager` của deploy: có `npm_execpath` hợp lệ thì dùng như 020a; không có thì chạy `cmd.exe /d /s /c pnpm <đối số cố định>` (tìm `pnpm` trong PATH của phiên, đối số là hằng, không có dữ liệu người dùng; corepack theo `packageManager` của zip). Không tìm thấy pnpm → `exit=9009` (mã của cmd.exe). — **Cần kiểm chứng** (D4).
9. **Hai deploy cùng lúc** (bấm đúp lối tắt hai lần) → hai bên cùng dừng app, cùng ghi `current.txt`. → Khoá `<installRoot>\deploy.lock` (cùng cơ chế ADR-0015, OS nhả khi process chết) giữ suốt `deploy`/`rollback`. Bận → `FAIL deploy_in_progress`. `start`/`stop` của 020a không xét khoá này (ngoài phạm vi; README dặn không chạy song song).
10. **Đóng cửa sổ / Ctrl+C giữa chừng.** Trước khi dừng app: chỉ để lại thư mục release dở (bị dọn ở lần giữ 3 bản sau, không phải bản hiện hành nên launcher không chạy nó). Sau khi dừng app: app có thể nằm im; nếu đã ghi `current.txt` thì `deploy.json` đã có → `rollback` dùng được. Không bắt Ctrl+C trong 020b; README: "đừng đóng cửa sổ khi đang deploy; lỡ đóng: `status` → `start` hoặc `rollback`".
11. **Lối tắt Desktop.** Nhúng `installRoot` vào `.cmd` → cùng vấn đề code page OEM như M1 của 020a (đường dẫn có chữ Việt). → Dòng trước `chcp 65001` thuần ASCII, `%` nhân đôi. Desktop lấy bằng `[Environment]::GetFolderPath('Desktop')` (có thể bị chuyển sang OneDrive; OneDrive đồng bộ file `.cmd` là chấp nhận được). Ai tạo (Câu 2): lệnh cài tạo, **deploy thành công ghi lại** (giữ nội dung đúng với bản đang chạy, và bản cài lại lần đầu theo phản biện 1 tự có lối tắt), `uninstall` xoá nếu file đúng là của mình (có dòng đánh dấu và đúng `installRoot`).
12. **Thư mục Downloads** không cố định (`%USERPROFILE%\Downloads` có thể bị chuyển hướng bằng chính sách/OneDrive). → Đọc `HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders`, giá trị `{374DE290-123F-4565-9164-39C4925E467B}` (mở rộng biến môi trường), thiếu thì `<home>\Downloads`. — **Cần kiểm chứng** (D1). Giờ tải = mtime của file; Edge/Chrome đặt mtime = lúc tải xong theo hiểu biết hiện tại — **Cần kiểm chứng** (D1).
13. **Health check.** "App trả lời trên cổng" chưa đủ: có thể là bản cũ còn sót (cổng do process khác giữ). → Sau khi `AppProbe` trả `app` (tối đa 60 s như 020a), đọc `GET /api/status` → `build.version` phải bằng id bản mới (020a AC-5 đã có trường `build`). Không có thời gian "ổn định" thêm: lỗi khởi động (cấu hình, lưu trữ, `schema_too_new`) xảy ra trước khi bind cổng.
14. **Bản mới cũ hơn schema DB.** Zip có ít migration hơn `user_version` của DB (vd zip của nhánh cũ) → bản mới chắc chắn `schema_too_new`. → Kiểm trước từ danh sách migration trong zip (AC-5), trước khi dựng: `FAIL deploy schema_older_than_db`, không dừng app.
15. **Không trùng story khác.** 020a (dùng lại `stopApp`, `waitForProbe`, `StartService`, ports), 007a (khoá), 021 (hướng dẫn cài lần đầu). Không đụng UI, không đổi e2e đã khoá.
16. **Cỡ: M lớn, sát L** (giống 020a). Đã cắt sẵn (xem "Ngoài phạm vi"): `cli_check`, commit từ comment zip, `--force`, rollback nhiều bước, cập nhật `bridge-tools.cmd`, xử lý Ctrl+C. Nếu vẫn cần cắt: tách **020b-2 = lệnh `rollback` thủ công (Phần D) + xoá lối tắt khi `uninstall`**; kế hoạch implement đặt Phần D cuối để cắt được mà không đụng phần còn lại (Câu 6).

## Phạm vi
- **Có:**
  - `<installRoot>\bridge-tools.cmd deploy [<đường dẫn zip>] [--yes]`: tìm zip, kiểm trước, hỏi, dựng release mới khi bản cũ vẫn chạy, đổi bản có sao lưu DB, health check, tự rollback, giữ 3 bản, ghi lối tắt Desktop.
  - `<installRoot>\bridge-tools.cmd rollback [--yes]`: về bản trước một bước, DB theo quy tắc phản biện 5.
  - `Deploy Bridge Tools.cmd` trên Desktop (cài tạo, deploy ghi lại, gỡ xoá).
  - README vận hành: deploy, rollback, quay lại bằng tay, bảng sự cố.
  - Bảng kiểm Windows thủ công D0–D14.
- **Không:** xem "Ngoài phạm vi".

## Thiết kế

### Bố cục (bổ sung vào 020a)
```
C:\tools\bridge-tools\
  bridge-tools.cmd  launcher.mjs  service.json  current.txt   # như 020a (deploy chỉ ghi current.txt, launcher.mjs)
  deploy.json       # bản ghi deploy gần nhất (mới); chỉ có khi rollback được
  deploy.lock       # khoá deploy/rollback (cơ chế ADR-0015; không xoá)
  logs\service.log  logs\install.log                            # install.log nhận cả log pnpm của deploy
  releases\<id>\    # tối đa 3 bản (+ bản hiện hành, bản trước nếu chúng không nằm trong 3 bản mới nhất)
<dataDir>\
  app.db  config.json  instance.lock  logs\app.log              # như cũ
  backups\app-<YYYYMMDD-HHmmss>.db                              # bản sao DB (mới), giờ UTC lúc sao lưu
```
- `deploy.json` (`DeployRecord`): `{ "release": "<id bản mới>", "previous": "<id bản trước>", "deployedAt": "<ISO UTC>", "backup": { "file": "app-<…>.db", "takenAt": "<ISO UTC>", "schemaVersion": <n> } }`. Chỉ hợp lệ khi `release` = id trong `current.txt` (deploy dở dang hoặc đã rollback → không hợp lệ). Ghi trước `current.txt`; xoá sau tự rollback hoặc rollback thành công.
- `build-info.json` của release do deploy tạo: như 020a + `"source": { "zip": "<tên file>", "sha256": "<hex>", "downloadedAt": "<ISO UTC mtime>" }`. `parseBuildInfo` bỏ qua khoá lạ nên app không đổi.
- `dataDir` của bản cài = `resolveDataDir({ ...env phiên, ...service.json.env }, platform, homedir)` (giống env launcher dựng cho app).

### Luồng `deploy`
1. **Kiểm trước (không ghi gì)** theo thứ tự AC-3.
2. **In thông tin + hỏi** (AC-6).
3. **Dựng** (app cũ vẫn chạy): giải nén → chép `config\*.local.json` từ bản hiện hành → `build-info.json` → `pnpm install --frozen-lockfile` → `pnpm build`. Lỗi → xoá `releases\<id mới>`, bản cũ không bị đụng.
4. **Đổi bản**: dừng app (`stopApp` 020a) → chờ hết process app → giữ khoá `dataDir` → `VACUUM INTO` bản sao → nhả khoá → ghi `deploy.json` → `current.txt` → `launcher.mjs` (từ `scripts\service\launcher.mjs` của bản mới) → chạy task → chờ app (60 s) → `build.version` = id mới.
5. **Lỗi ở bước 4 trước khi ghi `deploy.json`** → chạy lại bản cũ, DB không đổi. **Lỗi từ `deploy.json` trở đi** → tự rollback: dừng → giữ khoá → khôi phục bản sao → nhả → `current.txt`/`launcher.mjs` của bản cũ → chạy → `build.version` = id cũ → xoá `deploy.json` và `releases\<id mới>`.
6. **Dọn**: giữ 3 bản + bản sao DB (AC-15), ghi lối tắt Desktop (AC-16). Lỗi dọn/lối tắt chỉ là WARN.

### Luồng `rollback`
Kiểm trước (AC-17) → kế hoạch DB (AC-18) → hỏi → dừng → (nếu `restore`: giữ khoá, sao lưu DB hiện tại, khôi phục bản sao trong `deploy.json`, nhả) → `current.txt`/`launcher.mjs` của bản trước → chạy → `build.version` = id bản trước → xoá `deploy.json`. Lỗi → quay lại bản đang chạy trước rollback (khôi phục bản sao an toàn nếu đã khôi phục).

### Dòng in ra
- Tiền tố `[deploy]` cho lệnh `deploy`, `[rollback]` cho lệnh `rollback` (cùng quy ước `[service]`: dòng FAIL không chứa đường dẫn, `GH_HOST`, login; đường dẫn đi dòng riêng `<tiền tố> dir=|log=|backup=|zip=…`).
- Mức: `INFO` (thông tin trước khi hỏi), `STEP <bước>` (in **ngay** trước mỗi bước, vì `pnpm install` có thể vài phút), `WARN`, `OK`, `FAIL`, `CANCEL`. Dòng in dần (không gom cuối như `ServiceResult` của 020a).
- Tên bước: `extract`, `copy_config`, `write_files`, `pnpm_install`, `pnpm_build`, `stop`, `backup`, `switch`, `start`, `health_check`; bước của tự rollback/quay lại: `revert_stop`, `revert_restore`, `revert_switch`, `revert_start`, `revert_health_check`.
- Giờ hiển thị cho người (giờ tải zip, giờ sao lưu) dạng `YYYY-MM-DD HH:mm` theo giờ máy; giờ trong file là ISO UTC từ `Clock`.
- Mã thoát: 0 OK hoặc CANCEL; 2 lỗi người dùng sửa được (kiểm trước); 1 lỗi hệ thống (mọi dòng `step=`).

### Ports (thêm vào `cli/service/`, fake cạnh test như 020a; không vào `test-harness/` vì không có e2e)
- `ZipArchive`: `list(zipFile) → { ok: true, entries: string[] } | { ok: false, exitCode }`, `extract(zipFile, toDir) → { ok: true } | { ok: false, exitCode }` (bỏ một lớp thư mục gốc), `sha256(file) → string`. Adapter `WindowsTarZipArchive`: `%SystemRoot%\System32\tar.exe -tf <zip>` / `-xf <zip> --strip-components=1 -C <dir>`, không shell.
- `UserFolders`: `downloads() → string | null`, `desktop() → string | null`. Adapter PowerShell (`-EncodedCommand`, như 020a).
- `Confirm`: `ask(question) → boolean` (đọc một dòng stdin; `y`/`yes` không phân biệt hoa thường → true; khác, rỗng, EOF → false).
- `DatabaseBackup`: `schemaVersion(dbFile) → number | null` (null = không có file; mở chỉ đọc), `snapshot(dbFile, backupFile) → { schemaVersion }` (`VACUUM INTO`, kiểm `quick_check` bản sao), `restore(backupFile, dbFile)` (xoá `-wal`/`-shm`, chép tạm, đổi tên đè). Ném lỗi có mã ngắn. Adapter `SqliteDatabaseBackup` (`node:sqlite`) — test được bằng SQLite thật trên Linux.
- `DirLock`: `acquire(dir, fileName) → { release() } | "busy"` — bọc `acquireInstanceLock` (thêm tham số tên file, mặc định `instance.lock`; app không đổi hành vi). Dùng cho `deploy.lock` (installRoot) và `instance.lock` (dataDir).
- `AppProbe` thêm `buildVersion(port) → string | null` (`GET /api/status`, Host đúng ADR-0014; lỗi/thiếu trường → null).
- `InstallFiles` thêm `stat(file) → { mtimeMs, size } | null`, `copyFile(from, to)`, `removeFile(file)` (idempotent).
- `PackageManager` (adapter): nhánh không có `npm_execpath` (phản biện 8).
- Ghi dòng: `out(line)` tiêm vào use case (thật: `console.log`).

### Hàm thuần (`cli/service/domain/`)
`pickLatestZip(entries)`, `inspectZipEntries(entries) → { topDir, commit, maxMigration } | { error: "zip_layout" }`, `zipFreshness(zip, currentBuildInfo) → ok | already_deployed | older | unknown`, `parseDeployRecord` / `serializeDeployRecord`, `releasesToPrune(ids, current, previous, keep=3)`, `backupsToPrune(files, referenced, keep=3)`, `rollbackDbPlan(dbVersion, targetMaxMigration, backup) → keep | restore | backup_missing`, `maxMigrationInDir(fileNames)` (dùng `parseMigrationFileNames`), `deployShortcutCmd(installRoot)`, `isOurDeployShortcut(text, installRoot)`, `formatDeployLine(prefix, level, …)`, `formatLocalTime(iso, tzOffset)`.

## Acceptance criteria

### Phần A — Tìm và kiểm zip (không ghi gì)

```gherkin
Scenario: AC-1 Tự tìm zip mới nhất trong Downloads
  Given UserFolders.downloads() trả thư mục D có các file:
    | tên                              | mtime (UTC)          |
    | brigde-tools-main.zip            | 2026-12-03T01:00:00Z |
    | brigde-tools-main (1).zip        | 2026-12-04T02:00:00Z |
    | Brigde-Tools-abc1234.ZIP         | 2026-12-04T01:00:00Z |
    | brigde-tools-main (2).zip.crdownload | 2026-12-04T03:00:00Z |
    | brigde-tools-main.zip.part       | 2026-12-04T03:00:00Z |
    | other.zip                        | 2026-12-04T04:00:00Z |
    | brigde-tools-dir.zip (là thư mục) | 2026-12-04T05:00:00Z |
  When "deploy" không có đường dẫn
  Then zip được chọn là "brigde-tools-main (1).zip" (khớp brigde-tools*.zip không phân biệt hoa thường, chỉ file thường, mtime lớn nhất)
  And D không có file khớp → "[deploy] FAIL zip_not_found" rồi dòng "[deploy] dir=<D>", exit 2
  And UserFolders.downloads() trả null → "[deploy] FAIL downloads_not_found", exit 2

Scenario: AC-2 Đường dẫn zip chỉ định
  When "deploy C:\tmp\bản mới.zip"
  Then dùng đúng file đó, không đọc Downloads; dòng INFO chỉ in tên file, đường dẫn đầy đủ ở dòng "[deploy] zip=<path>"
  And file không có → "[deploy] FAIL zip_not_found" exit 2; không có đuôi .zip (không phân biệt hoa thường) hoặc là thư mục → "[deploy] FAIL zip_invalid" exit 2

Scenario: AC-3 Kiểm trước theo thứ tự, dừng ở lỗi đầu tiên, không ghi gì, không dừng app
  When chạy "deploy" trong từng trường hợp sau
  Then in đúng một dòng FAIL (kèm dòng chi tiết nếu ghi), mã thoát như bảng; không tạo file/thư mục nào, không gọi TaskScheduler.end/run, không đụng app.db:
    | Trường hợp                                                          | Dòng                                    | Exit |
    | không phải Windows                                                  | [deploy] FAIL unsupported_platform      | 2 |
    | service.json thiếu/hỏng hoặc task "Bridge Tools" missing            | [deploy] FAIL not_installed             | 2 |
    | current.txt thiếu/sai dạng hoặc releases\<current> không có         | [deploy] FAIL current_invalid           | 2 |
    | đang có deploy/rollback khác (deploy.lock bận)                      | [deploy] FAIL deploy_in_progress        | 2 |
    | task disabled                                                       | [deploy] FAIL task_disabled             | 2 |
    | tìm zip lỗi (AC-1, AC-2)                                            | zip_not_found / downloads_not_found / zip_invalid / zip_path_not_absolute | 2 |
    | ZipArchive.list thất bại (zip tải dở/hỏng)                          | [deploy] FAIL zip_corrupt               | 2 |
    | cấu trúc zip sai (AC-5)                                             | [deploy] FAIL zip_layout                | 2 |
    | cùng sha256 với zip của bản đang chạy (AC-4)                        | [deploy] FAIL already_deployed release=<current> | 2 |
    | zip tải không muộn hơn bản đang chạy (AC-4)                         | [deploy] FAIL zip_older_than_current    | 2 |
    | app.db hiện tại không đọc được (schemaVersion ném lỗi)              | [deploy] FAIL db_corrupt                | 2 |
    | số migration lớn nhất trong zip < schemaVersion của app.db          | [deploy] FAIL schema_older_than_db      | 2 |
    | cổng có app trả lời nhưng task không chạy (pnpm start)              | [deploy] FAIL running_outside_task port=<n> | 2 |
    | cổng bị chương trình khác chiếm                                     | [deploy] FAIL port_in_use port=<n>      | 2 |
  And app.db không có (chưa chạy lần nào) thì bỏ qua kiểm schema
  And deploy.lock được nhả khi lệnh kết thúc (kể cả FAIL)

Scenario: AC-4 Zip cũ hơn hoặc trùng bản đang chạy
  Given build-info.json của bản hiện hành có source {sha256 "S", downloadedAt "2026-12-03T05:00:00Z"}
  When zip có sha256 "S" → "[deploy] FAIL already_deployed release=<current>"
  And zip có mtime 2026-12-03T05:00:00Z hoặc sớm hơn → "[deploy] FAIL zip_older_than_current" và dòng "[deploy] INFO zip_downloaded=<giờ máy> current_downloaded=<giờ máy>" trước dòng FAIL
  And zip có mtime 2026-12-03T05:00:01Z → qua
  And build-info.json không có source (bản cài bằng 020a) → so mtime với builtAt
  And build-info.json không có hoặc hỏng → không kiểm tuổi, in "[deploy] WARN current_build_unknown", vẫn tiếp tục (vẫn hỏi ở AC-6)

Scenario: AC-5 Đọc cấu trúc zip từ danh sách mục
  Given danh sách mục của zip
  Then hợp lệ khi: mọi mục nằm dưới đúng một thư mục gốc T, không mục nào chứa ".." hoặc là đường dẫn tuyệt đối, và có T/package.json, T/pnpm-lock.yaml, T/apps/app/src/main.ts, T/apps/app/src/cli/service/main.ts, T/scripts/service/launcher.mjs (phân tách "/" hoặc "\")
  And commit = commitFromSource(T) của 020a: "brigde-tools-0123abc" → "0123abc", "brigde-tools-main" → null
  And maxMigration = số lớn nhất của T/apps/app/src/shared/infrastructure/sqlite/migrations/NNNN-*.sql (theo parseMigrationFileNames); không có file nào → zip_layout
  And hai thư mục gốc, thiếu một file bắt buộc, hoặc mục có ".." → zip_layout

Scenario: AC-6 In thông tin và hỏi xác nhận
  Given mọi kiểm ở AC-3 đạt
  When "deploy" không có --yes
  Then in theo thứ tự:
    "[deploy] INFO zip=\"brigde-tools-main (1).zip\" downloaded=2026-12-04 11:00 size=<MiB, 1 chữ số thập phân> commit=<sha|none>"
    "[deploy] INFO current=<id> commit=<sha|none> port=<n>"
  And hỏi "Deploy file này? (y/N) " qua Confirm
  And trả lời y / Y / yes → tiếp tục; trả lời khác, rỗng hoặc stdin đóng (EOF) → "[deploy] CANCEL", exit 0, không ghi gì
  When có --yes
  Then vẫn in hai dòng INFO nhưng không gọi Confirm
```

### Phần B — Dựng release mới (bản cũ vẫn chạy)

```gherkin
Scenario: AC-7 Dựng release mới
  Given đã xác nhận, đồng hồ 2026-12-04T03:00:00Z, bản hiện hành 20261203-101500 có config\claude-cli.local.json và config\x.local.json
  When deploy dựng release
  Then lần lượt in "[deploy] STEP <bước>" rồi làm: extract (ZipArchive.extract vào releases\20261204-030000) → copy_config (chép mọi config\*.local.json của bản hiện hành mà bản mới chưa có) → write_files (build-info.json {version "20261204-030000", commit, builtAt "2026-12-04T03:00:00Z", source {zip, sha256, downloadedAt}}) → pnpm_install (--frozen-lockfile, log nối vào logs\install.log) → pnpm_build
  And trong suốt các bước này không gọi TaskScheduler.end/run, AppProcesses.killTree, không đổi current.txt, không đụng dataDir
  And releases\20261204-030000 đã tồn tại → "[deploy] FAIL step=extract reason=release_exists" exit 1, không xoá thư mục đó

Scenario: AC-8 Bản hiện hành không có cấu hình Claude CLI
  Given bản hiện hành không có config\*.local.json
  Then in "[deploy] WARN claude_config_missing" ở bước copy_config và vẫn dựng tiếp

Scenario: AC-9 Bước dựng lỗi: dọn release mới, bản cũ không bị đụng
  When ZipArchive.extract thất bại → "[deploy] FAIL step=extract exit=<n>"
  And chép config lỗi → step=copy_config; ghi build-info lỗi → step=write_files
  And pnpm install / pnpm build thoát mã ≠ 0 → "[deploy] FAIL step=pnpm_install exit=<n>" (hoặc pnpm_build) rồi dòng "[deploy] log=<installRoot>\logs\install.log"
  Then exit 1; releases\<id mới> bị xoá (xoá lỗi → thêm dòng "[deploy] dir=<release>"); current.txt, launcher.mjs, deploy.json, dataDir không đổi; app cũ vẫn chạy (không gọi end/run/killTree)
```

### Phần C — Đổi bản, health check, tự rollback

```gherkin
Scenario: AC-10 Đổi bản thành công
  Given release mới 20261204-030000 dựng xong, bản hiện hành 20261203-101500 đang chạy bằng task, app.db schemaVersion 11
  When deploy đổi bản
  Then đúng thứ tự:
    STEP stop: stopApp (020a) → chờ AppProcesses.find rỗng tối đa 15 giây → DirLock.acquire(dataDir, "instance.lock") (thử lại tối đa 10 giây)
    STEP backup: DatabaseBackup.snapshot(<dataDir>\app.db, <dataDir>\backups\app-<giờ UTC YYYYMMDD-HHmmss>.db) → nhả khoá dataDir
    STEP switch: ghi deploy.json {release "20261204-030000", previous "20261203-101500", deployedAt, backup {file, takenAt, schemaVersion 11}} → ghi current.txt "20261204-030000" (không xuống dòng) → ghi launcher.mjs = scripts\service\launcher.mjs của bản mới
    STEP start: TaskScheduler.run → chờ AppProbe "app" tối đa 60 giây
    STEP health_check: AppProbe.buildVersion(port) = "20261204-030000"
  And sau đó dọn (AC-15), ghi lối tắt (AC-16), in "[deploy] OK release=20261204-030000 previous=20261203-101500" rồi "[deploy] backup=<đường dẫn bản sao>", exit 0
  And app không chạy trước deploy (task ready, cổng trống) → stop là already_stopped, vẫn đổi bản và chạy bản mới
  And app.db không có → bỏ qua backup (deploy.json.backup = null), vẫn đổi bản

Scenario: AC-11 Sao lưu và khôi phục DB nhất quán với WAL (adapter SqliteDatabaseBackup, SQLite thật)
  Given app.db ở chế độ WAL, có dữ liệu chỉ nằm trong app.db-wal (chưa checkpoint, kết nối ghi đã bị bỏ như kill cứng)
  When snapshot(app.db, B)
  Then B là một file SQLite duy nhất qua quick_check, chứa cả dữ liệu trong WAL, user_version = của app.db; trả schemaVersion đó
  And B đã tồn tại → ném lỗi mã "backup_exists"; app.db hỏng (không qua quick_check) → mã "corrupt"; không ghi được → mã "write_failed"
  When ghi thêm vào app.db (tạo app.db-wal mới) rồi restore(B, app.db)
  Then app.db-wal và app.db-shm cũ bị xoá trước khi thay; mở app.db thấy đúng dữ liệu của B, không có dữ liệu ghi sau, quick_check ok
  And schemaVersion(file không có) = null; schemaVersion đọc user_version không ghi gì vào file

Scenario: AC-12 Lỗi trước khi ghi deploy.json: chạy lại bản cũ, DB không đổi
  When stopApp trả timeout hoặc AppProcesses.find còn pid sau 15 giây → "[deploy] FAIL step=stop reason=stop_timeout rollback=<ok|failed>"
  And DirLock dataDir bận sau 10 giây → "[deploy] FAIL step=stop reason=data_dir_busy rollback=<ok|failed>"
  And snapshot ném lỗi mã c → "[deploy] FAIL step=backup reason=<c> rollback=<ok|failed>"
  Then current.txt, launcher.mjs không đổi, không ghi deploy.json; nhả khoá dataDir nếu đang giữ; chạy lại task và chờ app (60 s): lên → rollback=ok, không lên → rollback=failed
  And releases\<id mới> được giữ (đã build, deploy lại được) — lần deploy sau tạo id mới, bản này bị dọn theo AC-15
  And exit 1

Scenario: AC-13 Tự rollback khi bản mới không lên
  Given đã ghi deploy.json (AC-10 STEP switch)
  When một trong các lỗi: ghi current.txt/launcher.mjs lỗi (step=switch), TaskScheduler.run ném (step=start code=<mã>), không có "app" sau 60 giây (step=start reason=start_timeout), buildVersion khác id mới hoặc null (step=health_check reason=version_mismatch)
  Then tự rollback theo thứ tự: stopApp + chờ hết process (revert_stop) → giữ khoá dataDir → DatabaseBackup.restore(bản sao vừa tạo, app.db) → nhả khoá (revert_restore) → ghi current.txt "20261203-101500" và launcher.mjs của bản cũ (revert_switch) → TaskScheduler.run + chờ "app" (revert_start) → buildVersion = "20261203-101500" (revert_health_check)
  And thành công → xoá deploy.json và releases\<id mới>; in "[deploy] FAIL step=<bước> <chi tiết> rollback=ok" rồi "[deploy] log=<installRoot>\logs\service.log"; exit 1
  And app.db không có lúc deploy (không có bản sao) → bỏ qua khôi phục, xoá app.db do bản mới tạo (cùng -wal/-shm)

Scenario: AC-14 Tự rollback thất bại
  When một bước revert_* thất bại
  Then dừng tự rollback ở đó, không xoá deploy.json, không xoá release mới hay bản sao
  And in "[deploy] FAIL step=<bước gốc> <chi tiết> rollback=failed at=<revert_bước>" rồi các dòng "[deploy] backup=<bản sao>", "[deploy] log=<service.log>", exit 1
  And README mục "Quay lại bằng tay" mô tả cách làm tiếp từ trạng thái này

Scenario: AC-15 Giữ 3 bản và dọn bản sao DB
  Given sau đổi bản thành công: releases có 20261201-…, 20261202-…, 20261203-101500 (previous), 20261204-030000 (current), thư mục "tmp-x" (không đúng dạng id)
  Then xoá 20261201-… (giữ 3 bản mới nhất theo id; không bao giờ xoá current hay previous; không đụng mục không đúng dạng id)
  And backups giữ 3 file app-*.db mới nhất theo tên cộng file được deploy.json tham chiếu, xoá phần còn lại; không đụng file khác trong backups
  And xoá lỗi (vd file bị khoá) → "[deploy] WARN prune_failed" (một dòng cho cả lần dọn) rồi dòng OK như thường, exit 0

Scenario: AC-16 Lối tắt "Deploy Bridge Tools.cmd" trên Desktop
  Given UserFolders.desktop() = Dk, installRoot "C:\tools\bridge tools Việt 100%"
  Then deployShortcutCmd(installRoot) cho nội dung CRLF, các dòng trước "chcp 65001 >nul" thuần ASCII:
    "@echo off" / "rem bridge-tools-deploy-shortcut" / "title Deploy Bridge Tools" / "chcp 65001 >nul" / "call \"C:\tools\bridge tools Việt 100%%\bridge-tools.cmd\" deploy" / "echo." / "pause"
  And deploy thành công ghi (đè) Dk\Deploy Bridge Tools.cmd; lệnh install (020a) cũng ghi sau khi in OK
  And desktop() null hoặc ghi lỗi → "[deploy] WARN desktop_shortcut_failed" (install: "[service] WARN desktop_shortcut_failed"), kết quả vẫn OK
  And uninstall xoá file đó chỉ khi isOurDeployShortcut (có dòng đánh dấu và đúng installRoot); file lạ cùng tên → giữ nguyên; xoá lỗi → "[service] WARN desktop_shortcut_left"
```

### Phần D — Rollback thủ công

```gherkin
Scenario: AC-17 Kiểm trước rollback (không ghi gì)
  When chạy "rollback" trong từng trường hợp
  Then một dòng FAIL, exit 2, không dừng app, không đụng app.db:
    | Trường hợp                                                                    | Dòng                                       |
    | không phải Windows                                                            | [rollback] FAIL unsupported_platform       |
    | chưa cài (như AC-3)                                                           | [rollback] FAIL not_installed              |
    | current.txt sai                                                               | [rollback] FAIL current_invalid            |
    | deploy.lock bận                                                               | [rollback] FAIL deploy_in_progress         |
    | deploy.json không có, hỏng, hoặc release ≠ current                            | [rollback] FAIL no_previous                |
    | releases\<previous> thiếu, hoặc thiếu web\dist\index.html / src\main.ts       | [rollback] FAIL previous_missing release=<previous> |
    | cổng có app nhưng task không chạy / chương trình khác                         | running_outside_task / port_in_use port=<n> |
    | cần khôi phục (AC-18) mà deploy.json.backup null, file không có, hoặc schemaVersion của file > maxMigration của bản trước | [rollback] FAIL backup_missing |

Scenario: AC-18 Kế hoạch DB và xác nhận
  Given current 20261204-030000, previous 20261203-101500 có maxMigration 11 (từ thư mục migrations của release đó)
  When app.db schemaVersion 11 (bản mới không thêm migration)
  Then in "[rollback] INFO from=20261204-030000 to=20261203-101500 db=keep" và hỏi "Rollback về bản 20261203-101500? (y/N) "
  When app.db schemaVersion 12
  Then in "[rollback] INFO from=20261204-030000 to=20261203-101500 db=restore backup_at=<giờ máy của backup.takenAt>"
  And in "[rollback] WARN data_loss" kèm một dòng giải thích tiếng Việt: dữ liệu ghi sau giờ sao lưu (bản dịch, đã đọc, project thêm từ UI) sẽ mất, issue thay đổi sau giờ đó có thể được dịch lại và báo lại; DB hiện tại được sao lưu trước khi khôi phục
  And trả lời không phải y/yes, rỗng, EOF → "[rollback] CANCEL" exit 0; --yes → không hỏi
  And app.db không có → db=keep

Scenario: AC-19 Rollback thành công
  When xác nhận
  Then STEP stop (stopApp + chờ hết process); nếu db=restore: giữ khoá dataDir → STEP backup: snapshot DB hiện tại vào backups\app-<giờ>.db → STEP restore: restore(bản sao trong deploy.json) → nhả khoá
  And STEP switch: current.txt "20261203-101500", launcher.mjs của bản đó → STEP start → STEP health_check: buildVersion = "20261203-101500"
  And xoá deploy.json; không xoá releases\20261204-030000 (dọn theo AC-15 ở lần deploy sau)
  And in "[rollback] OK release=20261203-101500 from=20261204-030000 db=<kept|restored>"; restored thì thêm dòng "[rollback] backup=<bản sao DB trước khi khôi phục>"; exit 0
  And chạy "rollback" lần nữa → "[rollback] FAIL no_previous"

Scenario: AC-20 Rollback lỗi: quay lại bản trước rollback
  When stop lỗi / bận khoá / snapshot lỗi (trước khi khôi phục hay đổi current.txt)
  Then "[rollback] FAIL step=<stop|backup> reason=<…> revert=<ok|failed>": chạy lại bản hiện hành, không đổi gì khác, exit 1
  When restore, switch, start hoặc health_check lỗi
  Then quay lại: stop → (đã khôi phục thì restore bản sao an toàn vừa tạo) → current.txt + launcher.mjs của 20261204-030000 → start → buildVersion = "20261204-030000"
  And in "[rollback] FAIL step=<bước> <chi tiết> revert=ok" (giữ deploy.json) hoặc "revert=failed at=<revert_bước>" kèm "[rollback] backup=…", "[rollback] log=…"; exit 1
```

### Phần E — CLI, adapter, README

```gherkin
Scenario: AC-21 Cú pháp và dòng in
  When "deploy" nhận tối đa một đường dẫn (tham số không bắt đầu bằng "--") và cờ "--yes" (một lần, vị trí bất kỳ); "rollback" chỉ nhận "--yes"
  Then cờ lạ, hai đường dẫn, lặp cờ, tham số cho rollback → in cách dùng (thêm dòng deploy/rollback) và "[service] FAIL usage" exit 2
  And "bridge-tools.cmd deploy" và "pnpm -s service deploy" (từ thư mục nguồn, installRoot mặc định hoặc BRIDGE_TOOLS_ROOT) đều vào cùng use case; deploy/rollback chạy được cả khi có BRIDGE_TOOLS_ROOT (khác install)
  And dòng STEP/INFO/WARN được in ngay khi xảy ra (trước khi bước dài bắt đầu), không đợi cuối lệnh
  And không dòng FAIL/STEP/INFO nào chứa đường dẫn (ngoài tên file zip trong INFO), GH_HOST hay tên user; lỗi lạ → "[deploy] FAIL unexpected" (hoặc "[rollback] FAIL unexpected") exit 1, không stack; deploy.lock và khoá dataDir luôn được nhả

Scenario: AC-22 Adapter giải nén và pnpm
  When WindowsTarZipArchive.list / extract với SystemRoot "C:\Windows"
  Then chạy "C:\Windows\System32\tar.exe" (không tìm trong PATH, không shell) với ["-tf", zip] / ["-xf", zip, "--strip-components=1", "-C", dir]; tách dòng liệt kê theo \r?\n, bỏ dòng rỗng; thoát ≠ 0 hoặc không chạy được → ok false với exitCode (null nếu không chạy được); không đưa stderr ra dòng in
  And sha256 đọc file theo luồng
  When PackageManager chạy khi không có npm_execpath hợp lệ (pnpmCommand null)
  Then chạy "cmd.exe" với ["/d", "/s", "/c", "pnpm install --frozen-lockfile"] (hoặc "pnpm build"), cwd = release, ghi nối log như 020a; có npm_execpath hợp lệ thì giữ cách 020a
  And DirLock.acquire(dir, "deploy.lock") lần hai trong process con khác → "busy"; process giữ khoá chết → lấy lại được (như test của 007a)

Scenario: AC-23 README vận hành
  Then docs/operations/README.md thay mục "Cập nhật bản mới / quay lại bản cũ (020b)" bằng: Cập nhật lần đầu từ bản 020a (gỡ + cài lại, phản biện 1), Deploy (tải zip, bấm đúp lối tắt Desktop hoặc "bridge-tools.cmd deploy [zip] [--yes]", điều gì xảy ra, app dừng bao lâu, không đóng cửa sổ), Rollback (khi nào db=keep/restore, hậu quả mất dữ liệu / dịch lại / báo lại, bản sao an toàn), Quay lại bằng tay (dừng, sửa current.txt, khôi phục bản sao: xoá app.db-wal/-shm trước, chạy lại), Giữ 3 bản và thư mục backups, bảng sự cố cho mọi dòng [deploy]/[rollback] FAIL|WARN của spec này (gồm exit=9009 = không thấy pnpm trong PATH, zip_older_than_current = tải lại zip)
  And mục "Cài lần đầu" nhắc lối tắt Desktop; mục "Gỡ" nhắc lối tắt bị xoá, thư mục backups trong dataDir giữ nguyên
  And mọi lệnh, cờ, dòng trong README khớp spec (reviewer đối chiếu)
```

### Bảng "Khoá bằng"

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-4, AC-5, AC-15 (chọn mục xoá), AC-16 (nội dung lối tắt), AC-18 (quy tắc DB) | unit (hàm thuần) | `apps/app/src/cli/service/domain/{pick-latest-zip,inspect-zip-entries,zip-freshness,deploy-record,retention,rollback-db-plan,deploy-shortcut}.test.ts` |
| AC-2, AC-3, AC-6…AC-10, AC-12…AC-16 | unit (fake port) | `apps/app/src/cli/service/deploy-service.test.ts` |
| AC-11 | unit (SQLite thật, thư mục tạm) | `apps/app/src/cli/service/infrastructure/sqlite-database-backup.test.ts` |
| AC-16 (install/uninstall) | unit (fake port) | `install-service.test.ts`, `uninstall-service.test.ts` |
| AC-17…AC-20 | unit (fake port) | `apps/app/src/cli/service/rollback-service.test.ts` |
| AC-21 | unit | `run-service.test.ts`, `deploy-service.test.ts` (thứ tự dòng so với lời gọi port) |
| AC-22 | unit mức process (`fake-tar.mjs`, `fake-cmd`/RunProcess giả; process con giữ khoá) | `infrastructure/{windows-tar-zip-archive,pnpm-package-manager,dir-lock}.test.ts`, `infrastructure/http-app-probe.test.ts` (`buildVersion`) |
| AC-23 | review | `docs/operations/README.md` |
| Hành vi thật trên Windows | bảng kiểm tay D0–D14 | dưới đây |

Không e2e: không có UI, không đổi spec đã khoá. Không gọi `tar.exe`, Task Scheduler, PowerShell thật trong test.

### Bảng kiểm Windows (máy công ty, user thường; ghi vào `docs/spikes/diagnose.md` mục "Kiểm deploy (020b)"; chỉ gõ lại dòng `[deploy]`/`[rollback]`/`[service]`, không gõ host, login, đường dẫn)
| Bước | Thao tác | Mong đợi |
|---|---|---|
| D0 | Bản đang cài là 020a: `bridge-tools.cmd uninstall`, giải nén zip có 020b, `pnpm install`, `pnpm -s service install` | `[service] OK install …`; Desktop (cả khi Desktop nằm trong OneDrive) có `Deploy Bridge Tools.cmd`; dữ liệu cũ còn (Inbox như trước) |
| D1 | Tải zip mới bằng Edge (và Chrome nếu có) vào Downloads; ghi lại Downloads có bị chuyển hướng không | Bấm đúp lối tắt: dòng INFO đúng tên file và giờ tải (so với giờ tải thật trong trình duyệt), hỏi `Deploy file này? (y/N)`, chữ Việt hiển thị đúng; trả `n` → `CANCEL`, cửa sổ chờ bấm phím |
| D2 | Bấm lại, trả `y` | Các dòng STEP lần lượt; app vẫn mở được trong lúc `pnpm_install`/`pnpm_build`; `[deploy] OK release=<mới> previous=<cũ>`; `/status` hiện phiên bản mới; app dừng bao lâu (ghi lại); `--strip-components` đúng (`releases\<id>\package.json` có, không có lớp `brigde-tools-main\`) |
| D3 | Chép zip, cắt đôi file (`fsutil file seteof <file> <nửa kích thước>`), `bridge-tools.cmd deploy <file cắt>` | `[deploy] FAIL zip_corrupt` (tar thoát ≠ 0), không tạo release |
| D4 | Trong cửa sổ mới (không qua pnpm) `bridge-tools.cmd deploy` với zip mới hơn | `pnpm install` chạy qua `cmd /c pnpm` (corepack hoặc pnpm toàn cục); ghi lại `npm_execpath` có/không; nếu `exit=9009` thì ghi PATH có pnpm không |
| D5 | Deploy lại đúng zip vừa deploy | `FAIL already_deployed` |
| D6 | Có Git for Windows trong PATH (`where tar` ra GNU tar trước) | Deploy vẫn giải nén được (dùng `System32\tar.exe`) |
| D7 | Đang dịch một job thì deploy | Sau OK: job dịch tiếp (`[queue] START recovered=…`), không toast trùng; `backups\app-*.db` mở được (DB Browser hoặc `sqlite3`) |
| D8 | Làm bản mới hỏng có chủ đích: giải nén zip, thêm `process.exit(1)` vào đầu `apps\app\src\main.ts`, nén lại thành `brigde-tools-broken.zip` (giữ một thư mục gốc), `bridge-tools.cmd deploy <file>` | `FAIL step=start reason=start_timeout rollback=ok`; `/status` về phiên bản cũ; `releases\<mới>` bị xoá; dữ liệu nguyên vẹn |
| D9 | `bridge-tools.cmd rollback` sau D2 (bản mới không thêm migration) | `INFO … db=keep`, hỏi; `y` → `[rollback] OK … db=kept`; dữ liệu ghi sau deploy còn |
| D10 | Deploy bản có migration mới, dùng vài phút (đánh dấu đã đọc vài issue), rồi `rollback` | `db=restore backup_at=…`, `WARN data_loss`; `OK … db=restored` + `backup=`; trạng thái đọc trở về lúc deploy |
| D11 | `rollback` lần nữa | `FAIL no_previous` |
| D12 | Deploy ba lần liên tiếp (zip tải mới mỗi lần) | Còn đúng 3 thư mục trong `releases` (gồm hiện hành + trước), `backups` ≤ 4 file; xoá được thư mục cũ (không bị khoá) |
| D13 | Bấm đúp lối tắt hai lần nhanh | Cửa sổ thứ hai `FAIL deploy_in_progress` (sau khi trả lời hoặc ngay lúc kiểm) |
| D14 | `bridge-tools.cmd uninstall` | Lối tắt Desktop bị xoá; `dataDir\backups` còn |

## Spec đã khoá bị ảnh hưởng
Không. Không đổi e2e, route, UI. Lệnh `install`/`uninstall` của 020a thêm hành vi lối tắt (AC-16) — chỉ là dòng WARN mới có thể có, các dòng OK/FAIL cũ giữ nguyên.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm "020b, draft"): **Deploy** (`deploy`), **Zip phát hành** (`ReleaseZip`), **Bản ghi deploy** (`DeployRecord`, `deploy.json`), **Bản trước** (`previous`), **Bản sao DB** (`DbBackup`, `<dataDir>\backups\app-<id>.db`), **Đổi bản** (`switch`), **Tự rollback** (`revert`), **Rollback** (`rollback`), **Kế hoạch DB của rollback** (`RollbackDbPlan`: `keep`/`restore`), **Lối tắt deploy** (`Deploy Bridge Tools.cmd`), **Khoá deploy** (`deploy.lock`).
- Aggregate / event: không (CLI ngoài process app, không bảng, không event). Invariant vận hành mới/sửa:
  - `current.txt` chỉ trỏ tới release đã install + build xong (giữ từ 020a) **và** chỉ được ghi sau khi đã có bản sao DB (nếu có `app.db`) và `deploy.json`.
  - Chỉ deploy/rollback đụng `dataDir`, và chỉ: ghi `backups\`, thay `app.db` khi khôi phục (xoá `-wal`/`-shm` trước). Lệnh cài/gỡ vẫn không đụng `dataDir`.
  - Deploy/rollback giữ `instance.lock` của `dataDir` **chỉ** sau khi đã dừng app và chỉ trong lúc sao lưu/khôi phục; nhả trước khi chạy task (ngoại lệ có chủ đích của "không dò trạng thái bằng khoá").
  - Không bao giờ xoá release hiện hành hay bản trước; `deploy.json` hợp lệ chỉ khi `release` = `current.txt`.
  - Deploy không ghi `bridge-tools.cmd`.
- Port mới/đổi: `ZipArchive`, `UserFolders`, `Confirm`, `DatabaseBackup`, `DirLock` (mới); `AppProbe.buildVersion`, `InstallFiles.stat|copyFile|removeFile`, `PackageManager` (adapter thêm nhánh `cmd /c`) (đổi). `acquireInstanceLock` thêm tham số tên file (mặc định giữ nguyên).
- ADR: **ADR-0027** (Proposed) — deploy từ zip: `tar.exe` System32 + liệt kê trước, `VACUUM INTO` + khôi phục xoá WAL, khoá `dataDir` khi sao lưu, `deploy.json`, tự rollback luôn khôi phục DB, rollback thủ công khôi phục DB chỉ khi schema bắt buộc, giữ 3 bản, không ghi `bridge-tools.cmd`, hợp đồng bố cục tương thích ngược. ADR-0026 mục "Cho 020b" trỏ sang ADR-0027.
- `docs/domain/bounded-contexts/operations.md`: thêm mục 020b.

## UI (nếu có)
Không có UI. Phiên bản sau deploy hiện trên `/status` bằng dòng "Phiên bản" sẵn có của 020a.

## Ngoài phạm vi
- Chạy thử CLI của bản mới trước khi đổi bản (`cli_check`) — story sau nếu thấy cần.
- Lấy commit từ comment của zip (`git archive`) — Cần kiểm chứng trên GHES, story sau.
- `--force` deploy zip cũ; deploy từ URL / tự tải từ GitHub.
- Rollback nhiều bước (về bản trước nữa); "roll forward" sau rollback (deploy lại zip).
- Cập nhật `bridge-tools.cmd` bằng deploy (phải cài lại).
- Bắt Ctrl+C / đóng cửa sổ giữa chừng; khoá `start`/`stop` trong lúc deploy.
- Migration lùi (down migration).
- Nút deploy/rollback trên UI; thông báo có bản mới.
- Tự khởi động lại khi app chết (020a Câu 2).

## Câu hỏi mở
User uỷ quyền orchestrator duyệt các cổng (2026-12-03): mỗi câu đã chọn mặc định, **chốt mặc định (orchestrator duyệt)**; user có thể đổi ở bất kỳ lúc nào trước khi khoá implement.
- [x] 1. **Lệnh và điểm vào:** `bridge-tools.cmd deploy [zip] [--yes]` và `bridge-tools.cmd rollback [--yes]` (lệnh con của CLI `service`; `pnpm -s service deploy|rollback` từ thư mục nguồn chạy cùng code). **Không** thêm script `pnpm deploy-zip`: trên máy công ty thư mục nguồn có thể đã bị xoá sau khi cài, còn `pnpm deploy` trùng lệnh có sẵn của pnpm. Lần đầu từ bản 020a: gỡ + cài lại (phản biện 1). `--yes` để chạy không hỏi. — chốt mặc định (orchestrator duyệt). Roadmap dòng 020b ghi `pnpm deploy-zip`/`pnpm deploy-rollback`: đề xuất sửa thành tên lệnh trên khi đóng story.
- [x] 2. **Ai tạo lối tắt Desktop:** cả `install` (sửa `InstallService`, WARN nếu lỗi) lẫn `deploy` thành công (ghi đè, giữ nội dung khớp bản đang chạy); `uninstall` xoá nếu đúng của mình. Lý do: người cài lại lần đầu theo phản biện 1 có ngay lối tắt; deploy tự sửa lối tắt nếu user xoá/đổi Desktop. — chốt mặc định (orchestrator duyệt).
- [x] 3. **Kiểm "zip cũ hơn":** so mtime zip với `source.downloadedAt` của bản đang chạy (fallback `builtAt` cho bản cài 020a), cùng sha256 → `already_deployed`, không có `--force`. — chốt mặc định (orchestrator duyệt).
- [x] 4. **DB khi rollback thủ công:** chỉ khôi phục khi `user_version` của DB > số migration lớn nhất của bản đích (bản đích không mở được DB); ngược lại giữ DB. Luôn in kế hoạch + hỏi (trừ `--yes`), khôi phục thì cảnh báo mất dữ liệu / dịch lại / báo lại và sao lưu DB hiện tại trước. Tự rollback trong deploy luôn khôi phục. Lý do: phản biện 5 — rollback sau vài ngày mà bản mới không đổi schema thì không mất gì; có đổi schema thì khôi phục là cách duy nhất để bản cũ chạy, và bản sao an toàn cho phép lấy lại bằng tay. Phương án "luôn khôi phục" bị loại (mất dữ liệu vô ích, gây dịch lại + toast lại); "không bao giờ khôi phục" bị loại (bản cũ dừng ở `schema_too_new`). — chốt mặc định (orchestrator duyệt).
- [x] 5. **Nơi để bản sao DB:** `<dataDir>\backups\` (dữ liệu công ty nằm trong thư mục riêng của user `%LOCALAPPDATA%`, không ở `C:\tools` mà user khác trên máy có thể đọc; còn sau khi gỡ và xoá thư mục cài), giữ 3 bản mới nhất + bản đang được `deploy.json` tham chiếu. — chốt mặc định (orchestrator duyệt).
- [x] 6. **Cỡ:** giữ một story M (lớn); nếu implement vượt thì tách Phần D (rollback thủ công) + xoá lối tắt khi gỡ thành 020b-2. — chốt mặc định (orchestrator duyệt).
- [x] 7. **Trả lời "không" ở câu hỏi xác nhận:** `[deploy] CANCEL` / `[rollback] CANCEL`, exit 0 (người dùng chủ động huỷ, không phải lỗi). — chốt mặc định (orchestrator duyệt).

## Kế hoạch implement
(Mỗi bước một commit `feat(operations): … (020b)`; thứ tự domain → application → infrastructure → CLI → docs. Phần D ở cuối để cắt được.)
1. **Hàm thuần zip:** `pickLatestZip`, `inspectZipEntries` (dùng `commitFromSource`, `parseMigrationFileNames`), `zipFreshness`, `formatLocalTime`. AC-1, AC-4, AC-5.
2. **Hàm thuần đổi bản:** `parseDeployRecord`/`serializeDeployRecord`, `releasesToPrune`, `backupsToPrune`, `rollbackDbPlan`, `deployShortcutCmd`/`isOurDeployShortcut`, `formatDeployLine`; `servicePaths` thêm `deployJson`, `deployLock`, `releaseLauncher(id)`, `releaseMigrations(id)`, `backups(dataDir)`. AC-15, AC-16 (nội dung), AC-18 (quy tắc).
3. **Ports + fake:** `ZipArchive`, `UserFolders`, `Confirm`, `DatabaseBackup`, `DirLock`, `AppProbe.buildVersion`, `InstallFiles.stat|copyFile|removeFile`; mở rộng `testing/fakes.ts`.
4. **`DeployService` — kiểm trước + hỏi + dựng:** AC-2, AC-3, AC-6, AC-7, AC-8, AC-9 (dòng in qua `out`).
5. **`DeployService` — đổi bản, tự rollback, dọn, lối tắt:** tách thủ tục dùng chung `switchRelease`/`revert` (dùng lại `stopApp`, `waitForProbe`). AC-10, AC-12, AC-13, AC-14, AC-15, AC-16 (deploy).
6. **Adapter:** `SqliteDatabaseBackup` (AC-11, SQLite thật), `DirLock` (tham số tên file cho `acquireInstanceLock`, test process con), `WindowsTarZipArchive` (+ `fake-tar.mjs`), `PowerShellUserFolders`, `StdinConfirm`, `HttpAppProbe.buildVersion`, nhánh `cmd /c pnpm` của `PnpmPackageManager`, `NodeInstallFiles` mới. AC-22.
7. **CLI:** `run-service.ts` (lệnh `deploy`/`rollback`, cờ, usage; deploy/rollback không trả `ServiceResult` gom cuối mà in dần), `main.ts` lắp adapter. AC-21.
8. **Lối tắt trong install/uninstall:** `InstallService` (thêm `UserFolders`), `UninstallService`. AC-16.
9. **`RollbackService`** (dùng lại `switchRelease`/`revert` của bước 5). AC-17…AC-20. *(cắt được → 020b-2)*
10. **Docs:** README vận hành (AC-23), "Kiểm deploy (020b)" (D0–D14) trong `docs/spikes/diagnose.md`, câu trạng thái + lệnh trong `CLAUDE.md` (cần user đồng ý), ADR-0027 "Ghi nhận khi triển khai", roadmap 020b ✅ + tên lệnh. `pnpm verify` xanh. Bảng kiểm Windows do user chạy.

## Thêm khi implement
Lượt 1 (bước 1–5 của kế hoạch). Lệch/chi tiết so với thiết kế trên; spec này là nguồn sự thật.
- `InstallFiles.stat` trả `{ mtimeMs, size, isFile }` (thêm `isFile` để AC-1 loại thư mục tên `*.zip`). `NodeInstallFiles.stat|copyFile|removeFile` và `HttpAppProbe.buildVersion` làm ngay ở bước 3 (không đợi bước 6) vì đổi interface port thì adapter phải biên dịch được.
- `zipFreshness(zip, current)` nhận `current` từ `parseCurrentBuildSource(text)` (`builtAt`, `source`) và trả object `{ result: "ok" | "already_deployed" | "older" | "unknown", currentDownloadedAt? }` (cần giờ của bản đang chạy để in dòng INFO của AC-4).
- `formatLocalTime(iso, offsetMinutes)`: `offsetMinutes` là phút lệch về phía đông UTC (UTC+7 = 420), không phải `Date.getTimezoneOffset()`.
- `rollbackDbPlan(dbVersion, targetMaxMigration, backup)`: `backup` là `{ schemaVersion } | null`; người gọi truyền null khi `deploy.json.backup` null hoặc file bản sao không còn.
- `parseDeployRecord` chỉ nhận `backup.file` đúng mẫu `app-<YYYYMMDD-HHmmss>.db` (chặn đường dẫn lạ trong `deploy.json`).
- `DeployService.execute(request, environment, installRoot)` trả mã thoát (`0|1|2`) và in từng dòng qua `deps.out` (không dùng `ServiceResult`). `DeployEnvironment` = `{ platform, env, homedir, tzOffsetMinutes }`. `service.json.env.APP_DATA_DIR` sai dạng ở kiểm trước → `[deploy] FAIL config_invalid field=APP_DATA_DIR` exit 2.
- Dòng `[deploy] zip=<path>` chỉ in khi người dùng chỉ định đường dẫn; zip tự tìm chỉ lộ tên file trong dòng INFO.
- Thủ tục dùng chung với `RollbackService` nằm ở `cli/service/release-switch.ts` (`stopAndWait`, `acquireWithRetry`, `activateRelease`, `startAndVerify`, `rerunApp`); không in dòng nào, người gọi in STEP/FAIL. Khoá dataDir chỉ lấy khi thư mục `dataDir` tồn tại (chưa chạy app lần nào thì không có gì để khoá).
- Lỗi ghi `deploy.json` (trước `current.txt`) được coi là lỗi trước bản ghi: `FAIL step=switch rollback=<ok|failed>`, không khôi phục DB (chưa đổi gì).
- Lối tắt Desktop do deploy ghi đè vô điều kiện (đúng spec); chỉ `uninstall` kiểm `isOurDeployShortcut`.
- Dọn (`releasesToPrune`/`backupsToPrune`) chạy trước khi ghi lối tắt; lỗi ở phần dọn bỏ qua phần còn lại của lần dọn đó (một dòng WARN `prune_failed`).

Lượt 2 (bước 6–10). Lệch/chi tiết:
- Thứ tự commit: bước 9 (`RollbackService`) làm trước bước 7 (CLI) để `run-service.ts`/`main.ts` nối được cả `deploy` lẫn `rollback` trong một commit.
- File adapter: `NodeDirLock` (`infrastructure/node-dir-lock.ts`, test `node-dir-lock.test.ts` có process con), `WindowsTarZipArchive` nhận `executable`/`prefixArgs` để test bằng `testing/fake-tar.mjs`, `PowerShellUserFolders` trả đường dẫn qua base64 UTF-8, `StdinConfirm` (readline), `SqliteDatabaseBackup`.
- `maxMigrationInDir(fileNames)` (`domain/max-migration.ts`) mới thêm cho `RollbackService` (số migration lớn nhất của bản đích; không đọc được → `previous_missing`).
- `PnpmPackageManager`: `pnpmCommand` null (rỗng, `.cmd`, lạ) → `cmd.exe /d /s /c pnpm …`; test `.cmd` của 020a đổi theo (không còn `ok:false` không spawn). `InstallService` vẫn chặn `not_via_pnpm`.
- `RollbackService` thêm kiểm `task_disabled` (spec chỉ liệt kê ở AC-3). Kiểm trước theo thứ tự: platform, not_installed, current_invalid, deploy.lock, no_previous, previous_missing, task_disabled, config_invalid, running_outside_task/port_in_use, backup_missing. Kiểm "bản sao dùng được" đọc `schemaVersion` của chính file bản sao (không tin `deploy.json.backup.schemaVersion`).
- `WARN data_loss` của rollback kèm một dòng `[rollback] INFO <giải thích tiếng Việt>` ngay sau đó.
- `FakeDatabaseBackup` đếm lời gọi `snapshot`/`restore` riêng (`snapshotCalls`/`restoreCalls`) để `…ErrorOnCall` đúng khi lời gọi lỗi không được ghi vào `snapshots`/`restores`.
- `install` ghi lối tắt Desktop sau khi cài xong (trước dòng OK trong nhật ký thao tác nhưng WARN `desktop_shortcut_failed` đứng sau dòng `dir=`); `uninstall` xoá lối tắt sau khi gỡ task thành công, không xoá khi `already_removed`.

- Sửa theo review (2026-12-04):
  - `stopAndBackup` (deploy) và các bước `stop`/giữ khoá `dataDir` của `perform` (rollback) bắt mọi exception (`acquireWithRetry` ném, `schemaVersion` hỏng sau khi dừng, `stopAndWait` ném `TaskSchedulerError`) và chuyển thành `step=stop|backup reason=unexpected`, đi vào `failBeforeRecord`/`failEarly` (chạy lại bản cũ, `rollback|revert=ok|failed`); không còn `FAIL unexpected` khi app đã dừng.
  - `isOurDeployShortcut` so không phân biệt hoa/thường (đường dẫn Windows).
  - Zip chỉ định phải là đường dẫn đầy đủ (`X:\` hoặc UNC); không thì `FAIL zip_path_not_absolute` exit 2 (chọn mã riêng thay vì `zip_invalid` để README chỉ đúng cách sửa). `bridge-tools.cmd` chạy CLI với cwd là thư mục release nên đường dẫn tương đối sai nghĩa.
  - Kiểm trước đọc `schemaVersion` của `app.db` ném lỗi → `FAIL db_corrupt` exit 2 (deploy và rollback), chưa dừng app.
  - `parseMigrationFileNames` tách sang `shared/infrastructure/sqlite/migration-file-names.ts` (thuần, không `node:*`); `migrations.ts` vẫn export lại. Domain CLI (`inspect-zip-entries`, `max-migration`) import file thuần.
  - Dòng `dir=` in **sau** dòng `FAIL` (cả lỗi dựng lẫn tự rollback). `rollback` với `revert=failed` ở giai đoạn đầu in thêm `log=` như `deploy`.
  - `PnpmPackageManager` nhánh không có `npm_execpath` chạy `%ComSpec%` (đường dẫn tuyệt đối) hoặc `<SystemRoot>\System32\cmd.exe` (`resolveCmdPath`), không dựa vào PATH.
  - `bridge-tools.cmd` (020a) chạy `node --disable-warning=ExperimentalWarning --import tsx …` nên không còn dòng `ExperimentalWarning: SQLite`; lối tắt Desktop chỉ `call bridge-tools.cmd` nên không đổi. Mẫu đổi này an toàn vì chưa ai cài bản 020a riêng; bản cài trước đó phải cài lại mới có cờ.
  - README: bảng sự cố đối chiếu lại với code (dòng `step=switch` tách ca ghi `deploy.json` lỗi: chạy lại bản cũ, không khôi phục DB, giữ release mới; thêm `WARN data_loss`, `db_corrupt`, `zip_path_not_absolute`, `reason=unexpected`, `dir=`).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-04 | Spec draft, 23 AC (unit hàm thuần / fake port / SQLite thật / mức process; AC-23 review; không e2e, Cần UI: không) + bảng kiểm Windows D0–D14. ADR-0027 Proposed; cập nhật `ubiquitous-language.md`, `operations.md`, ADR-0026 ("Cho 020b" → ADR-0027). Phản biện chính: deploy đầu tiên không chạy từ bản 020a (cài lại); CLI cũ cài code mới (hợp đồng tương thích ngược, không ghi `bridge-tools.cmd`); sao lưu WAL bằng `VACUUM INTO`, khôi phục phải xoá `-wal`/`-shm`; khoá `dataDir` khi sao lưu; rollback khôi phục DB chỉ khi schema bắt buộc (mất dữ liệu, dịch lại, toast lại); `tar.exe` System32 (GNU tar của Git không đọc zip); `cmd /c pnpm` khi không có `npm_execpath`. 7 câu hỏi mở đều chốt mặc định (orchestrator duyệt) |
| GATE 1 | 2026-12-04 | Orchestrator duyệt theo uỷ quyền của user (chạy tới PR không hỏi): giữ cả Phần D (rollback thủ công là lý do chọn `releases\`), giữ 7 quyết định mặc định. Không UI, không e2e → bỏ bước 2 và 3. 020b đi chung branch/PR #26 với 020a nên user cài lần đầu đã có `deploy` (rủi ro 1 không xảy ra nếu chưa cài bản 020a riêng) |
| 4 Implement (lượt 1/2) | 2026-12-04 | Bước 1–5: hàm thuần, port + fake, `DeployService` (kiểm trước, hỏi, dựng, đổi bản, tự rollback, dọn, lối tắt) + `release-switch.ts`. Còn: adapter (bước 6), CLI (7), install/uninstall (8), `RollbackService` (9), docs (10) |
| 4 Implement (lượt 2/2) | 2026-12-04 | Bước 6–10: adapter (SQLite thật cho AC-11), `RollbackService`, lệnh `deploy`/`rollback` trong CLI, lối tắt trong install/uninstall, README vận hành, bảng kiểm D0–D14, ADR-0027 "Ghi nhận khi triển khai" (giữ Proposed), `CLAUDE.md`, roadmap (tên lệnh; chưa ✅). Bảng kiểm Windows do user chạy |
| Sửa theo review | 2026-12-04 | Bắt exception khi dừng/sao lưu (deploy, rollback), lối tắt so hoa/thường, `zip_path_not_absolute`, `db_corrupt`, tách migration-file-names thuần, `dir=` sau FAIL, `log=` khi `revert=failed`, `cmd.exe` tuyệt đối, `--disable-warning=ExperimentalWarning`, README + ADR cập nhật |
| 6 Review | 2026-12-04 | APPROVED (không must-fix); implementer sửa 3 should-fix + nit 4–9 + bỏ ExperimentalWarning trong `bridge-tools.cmd`; orchestrator sửa thêm: `stopAndWait` ném lúc tự rollback/revert → `rollback=failed at=revert_stop` thay vì `FAIL unexpected` (deploy + rollback). Còn lại: lỗi bất ngờ khác trong `switchRelease`/`autoRevert` vẫn ra `FAIL unexpected` (hiếm, các bước chính đã có try/catch) |
| 7 PR | 2026-12-04 | Spec done, roadmap ✅; ADR-0027 giữ Proposed tới khi user chạy bảng kiểm D0–D14. Chung PR #26 với 020a |
