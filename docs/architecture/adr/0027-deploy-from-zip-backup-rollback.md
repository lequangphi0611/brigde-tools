# ADR-0027: Deploy từ zip: giải nén bằng `tar.exe` System32, sao lưu DB bằng `VACUUM INTO` dưới khoá `dataDir`, `deploy.json`, tự rollback, rollback khôi phục DB chỉ khi schema bắt buộc

- Trạng thái: Proposed
- Ngày: 2026-12-04
- Liên quan: story 020b (`docs/features/020b-deploy-from-zip/spec.md`), ADR-0026 (bố cục `releases` + `current.txt`, launcher, dừng bằng kill cây process; mục "Cho 020b"), ADR-0015 (khoá một instance), ADR-0008 (migration chỉ tiến, `user_version`), ADR-0016 (toast tối đa một lần)

## Bối cảnh
- Bản cài 020a: `installRoot\releases\<id>`, `current.txt`, `launcher.mjs` (task đọc khi khởi động), `service.json`, `bridge-tools.cmd` (chạy CLI của release hiện hành). Dừng app = kill cứng cây process → `app.db-wal` có thể chưa checkpoint.
- Code tới bằng zip GitHub tải tay (không `.git`): thư mục gốc `brigde-tools-main\` hoặc `brigde-tools-<sha>\`. Máy Windows công ty, user thường; Git for Windows có thể đưa GNU tar (không đọc zip) vào PATH.
- App từ chối DB có `user_version` lớn hơn số migration nó biết (`schema_too_new`); không có migration lùi.
- Lệnh deploy chạy bằng CLI của release hiện hành (code cũ cài code mới); `rollback` chạy bằng CLI của bản mới.
- cmd.exe đọc file `.bat` theo từng lệnh ở vị trí byte cũ: ghi đè `bridge-tools.cmd` trong lúc nó đang chạy làm hỏng phần còn lại.

## Các lựa chọn
**Giải nén:** (a) `Expand-Archive` PowerShell: chậm với nhiều file nhỏ, không bỏ được lớp thư mục gốc; (b) `tar.exe` theo PATH: có thể trúng GNU tar; (c) `%SystemRoot%\System32\tar.exe` (bsdtar, Windows 10 1803+), `-tf` để liệt kê/kiểm trước, `-xf --strip-components=1 -C releases\<id>`; (d) thư viện unzip trong Node: thêm dependency cho CLI.

**Sao lưu DB:** (a) chép `app.db` một mình: mất phần trong WAL; (b) chép `app.db` + `-wal` + `-shm`: đúng nếu khôi phục đủ ba, dễ sai; (c) `VACUUM INTO` qua `node:sqlite` khi app đã dừng: một file nhất quán, kiểm được bằng `quick_check`; (d) Online Backup API: `node:sqlite` có `backup()` ở bản mới, không cần vì app đã dừng.

**Đảm bảo app đã dừng khi đụng DB:** (a) chỉ chờ cổng đóng; (b) chờ process app biến mất; (c) (b) + giữ `instance.lock` của `dataDir` (ADR-0015) trong lúc sao lưu/khôi phục — bắt được cả `pnpm start` chạy tay.

**Bản trước để rollback:** (a) suy từ thứ tự id trong `releases`: sai khi có release dở/hỏng; (b) `deploy.json` ghi `{ release, previous, backup }` trước `current.txt`, hợp lệ chỉ khi `release` = `current.txt`.

**DB khi rollback thủ công:** (a) luôn khôi phục bản sao lúc deploy; (b) không bao giờ; (c) chỉ khi `user_version` của DB > số migration lớn nhất của bản đích, sao lưu DB hiện tại trước.

## Quyết định (đề xuất)
- Giải nén **(c)**, liệt kê trước để phát hiện zip tải dở, kiểm cấu trúc (một thư mục gốc, có `package.json`, `pnpm-lock.yaml`, `apps/app/src/main.ts`, `apps/app/src/cli/service/main.ts`, `scripts/service/launcher.mjs`, không `..`), lấy commit từ tên thư mục gốc và số migration lớn nhất.
- Dựng release mới (`pnpm install --frozen-lockfile` + `pnpm build`) khi bản cũ vẫn chạy; pnpm theo `npm_execpath` nếu có, không thì `cmd.exe /d /s /c pnpm <đối số cố định>`.
- Sao lưu **(c)** vào `<dataDir>\backups\app-<YYYYMMDD-HHmmss>.db`; khôi phục = xoá `app.db-wal`/`app.db-shm`, chép bản sao sang file tạm cùng thư mục, đổi tên đè `app.db`.
- Dừng **(c)**: `stopApp` (ADR-0026) → chờ hết process app → giữ `instance.lock` của `dataDir` chỉ trong lúc sao lưu/khôi phục, nhả trước khi chạy task.
- `deploy.json` **(b)**; thứ tự ghi khi đổi bản: bản sao DB → `deploy.json` → `current.txt` → `launcher.mjs` (của bản mới). Health check = app trả lời trong 60 s **và** `GET /api/status` `build.version` = id mới.
- Lỗi trước `deploy.json` → chạy lại bản cũ, DB không đổi. Lỗi từ `deploy.json` trở đi → **tự rollback luôn khôi phục DB** (bản sao vài phút tuổi), xoá release mới và `deploy.json`.
- Rollback thủ công **(c)**, một bước, hỏi xác nhận (trừ `--yes`), cảnh báo mất dữ liệu khi khôi phục.
- Giữ 3 release mới nhất theo id + không bao giờ xoá hiện hành / bản trước; giữ 3 bản sao DB mới nhất + bản `deploy.json` tham chiếu.
- Khoá `<installRoot>\deploy.lock` (cùng cơ chế ADR-0015) cho deploy/rollback.
- Deploy **không** ghi `bridge-tools.cmd`; có ghi `launcher.mjs` (khi app đã dừng).
- Lối tắt `Deploy Bridge Tools.cmd` trên Desktop (`[Environment]::GetFolderPath('Desktop')`): install tạo, deploy thành công ghi lại, uninstall xoá nếu đúng của mình; dòng trước `chcp 65001` thuần ASCII.

## Hệ quả
- Thời gian app dừng khi deploy ≈ dừng + `VACUUM INTO` + khởi động (vài giây tới vài chục giây tuỳ cỡ DB); dựng release không làm gián đoạn.
- **Hợp đồng bố cục cài phải tương thích ngược** (`current.txt`, `service.json`, `build-info.json`, `deploy.json`, tham số launcher): deploy của bản cũ phải cài được bản mới, launcher của bản mới phải đọc được `service.json` cũ. Đổi không tương thích hoặc đổi `bridge-tools.cmd` = cài lại.
- Sửa lỗi trong logic deploy chỉ có hiệu lực từ lần deploy sau; đường vòng: `pnpm -s service deploy` từ thư mục giải nén mới. Lần đầu lên bản có deploy từ bản 020a: gỡ + cài lại.
- Rollback cần CLI của bản mới chạy được; hỏng thì quay lại bằng tay theo README.
- Khôi phục DB làm lùi mốc theo dõi: issue thay đổi sau giờ sao lưu được dịch lại (tốn quota) và có thể báo toast lần hai; chấp nhận vì chỉ xảy ra khi bản đích không mở được DB hiện tại.
- Invariant 020a "không dò trạng thái bằng thử lấy `instance.lock`" có ngoại lệ có chủ đích: deploy/rollback giữ khoá sau khi đã dừng app.
- `dataDir` có thêm `backups\` (lệnh cài/gỡ vẫn không đụng `dataDir`).

## Cần kiểm chứng (bảng kiểm D của 020b)
- `tar.exe` System32: `--strip-components=1` với zip; liệt kê zip bị cắt thoát mã ≠ 0 (D2, D3, D6).
- Thư mục Downloads qua `User Shell Folders` `{374DE290-123F-4565-9164-39C4925E467B}`; mtime file tải bằng Edge/Chrome = lúc tải xong (D1).
- `cmd.exe /c pnpm` từ phiên không có `npm_execpath` (corepack / pnpm toàn cục) (D4).
- Đổi tên đè `app.db` không bị antivirus chặn (D10).
- Desktop chuyển hướng OneDrive vẫn ghi được lối tắt (D0).

## Ghi nhận khi triển khai
Trạng thái giữ **Proposed** tới khi bảng kiểm D0–D14 (`docs/spikes/diagnose.md`, mục "Kiểm deploy (020b)") đạt trên máy Windows công ty. Chi tiết cài đặt (story 020b, `apps/app/src/cli/service/`):
- Thủ tục đổi bản dùng chung giữa `deploy` và `rollback` nằm ở `release-switch.ts` (`stopAndWait`, `acquireWithRetry`, `activateRelease`, `startAndVerify`, `rerunApp`); không in dòng nào, người gọi in STEP/FAIL. Khoá `dataDir` chỉ lấy khi thư mục `dataDir` tồn tại và luôn được nhả **trước** khi chạy lại task (kể cả khi lỗi).
- `SqliteDatabaseBackup`: `schemaVersion` mở chỉ đọc; `snapshot` kiểm `quick_check` nguồn rồi `VACUUM INTO ?` và kiểm lại bản sao; `restore` chép sang `app.db.restore-tmp` rồi xoá `-wal`/`-shm` và đổi tên đè. Test bằng SQLite thật, mô phỏng kill cứng bằng cách chép `app.db` + `-wal` (không `-shm`) khi kết nối còn mở.
- `acquireInstanceLock(dir, clock, fileName = "instance.lock")`: thêm tham số tên file; app giữ nguyên hành vi. `NodeDirLock` bọc hàm đó cho `deploy.lock`.
- `WindowsTarZipArchive` gọi `%SystemRoot%\System32\tar.exe` tuyệt đối (test bằng `testing/fake-tar.mjs`). `PowerShellUserFolders` trả đường dẫn qua base64 UTF-8 (đường dẫn có chữ Việt không bị code page OEM của stdout làm hỏng).
- `PnpmPackageManager`: `npm_execpath` hợp lệ như 020a; rỗng/không hợp lệ → `<cmd.exe tuyệt đối> /d /s /c pnpm <đối số cố định>`. `InstallService` vẫn từ chối `not_via_pnpm` (chỉ deploy dùng nhánh `cmd`).
- Rollback thủ công khôi phục DB chỉ khi `user_version` của DB > số migration lớn nhất của bản đích (đọc từ thư mục `migrations` của release đích) và bản sao dùng được; bản sao an toàn (`backups\app-<giờ>.db`) lấy trước khi khôi phục. Lỗi sau khi đã khôi phục → quay lại bằng cách khôi phục bản sao an toàn.
- `rollback` thêm kiểm `task_disabled` (spec chỉ liệt kê cho `deploy`); `install` ghi lối tắt Desktop sau dòng OK, `uninstall` xoá nếu `isOurDeployShortcut`.
- Sửa theo review: mọi exception ở `stop`/giữ khoá/sao lưu thành `step=… reason=unexpected` và chạy lại bản cũ (không để app dừng mà `FAIL unexpected`); zip chỉ định phải là đường dẫn đầy đủ (`zip_path_not_absolute`, vì `bridge-tools.cmd` chạy ở thư mục release); `app.db` không đọc được lúc kiểm trước → `db_corrupt` (exit 2); nhánh `cmd /c pnpm` dùng `%ComSpec%`/`<SystemRoot>\System32\cmd.exe` tuyệt đối; `bridge-tools.cmd` chạy node với `--disable-warning=ExperimentalWarning` (Node ≥ 22.13) nên không in cảnh báo SQLite (đổi được mẫu vì chưa ai cài bản 020a riêng; bản đã cài phải cài lại).
