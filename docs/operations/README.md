# Vận hành Bridge Tools (chạy nền trên Windows)

Tài liệu cho người cài và chạy app trên máy Windows (user thường, không cần admin). App chạy nền bằng một task của Task Scheduler tên `Bridge Tools`, tự chạy khi bạn đăng nhập Windows, giao diện ở `http://localhost:4317`. Thiết kế: `docs/architecture/adr/0026-*.md`, spec: `docs/features/020a-background-service/spec.md`.

## Chuẩn bị

Cần có trước khi cài:

1. **Node.js ≥ 22.13** và **pnpm** (`corepack enable` hoặc cài pnpm riêng). Kiểm: `node -v`, `pnpm -v`.
2. **`gh` (GitHub CLI) đã đăng nhập vào máy chủ GitHub của bạn** kèm scope `read:project`:
   `gh auth login --hostname <host>` rồi `gh auth refresh -s read:project --hostname <host>`.
3. **Biến `GH_HOST`** = hostname GitHub Enterprise (vd `github.example.co.jp`). Đặt trong **phiên PowerShell dùng để cài**: `$env:GH_HOST = "<host>"`. Lệnh cài chép giá trị này vào `service.json` của bản cài, task nền không cần `setx`.
4. **`<dataDir>\config.json`** với `dataDir` mặc định `%LOCALAPPDATA%\gh-issue-translator` (hoặc theo `APP_DATA_DIR` nếu bạn đặt, cũng trong phiên cài). Phải có file (có thể chỉ là `{}`: app chạy không project, thêm project sau bằng trang `/onboarding`). Ví dụ có project:
   ```json
   { "projects": [ { "owner": "<org hoặc user>", "ownerType": "org", "number": 1, "closedStatuses": ["Done"] } ], "pollIntervalMin": 5 }
   ```
   Chi tiết các khoá: `docs/spikes/diagnose.md`, mục "Kiểm poller".
5. **`config/claude-cli.local.json`** trong thư mục nguồn (chép từ `config/claude-cli.example.json`, sửa `command` thành đường dẫn tuyệt đối tới `claude.exe`). File này không có trong zip GitHub. Lệnh cài chép mọi `config/*.local.json` vào bản cài. Thiếu file: cài vẫn chạy nhưng in `[service] WARN claude_config_missing` và job dịch chờ `not_configured`.

## Cài lần đầu

Cài từ zip (deploy tự động từ zip là story 020b, chưa có).

```powershell
# 1. Giải nén zip vào một thư mục (tên dạng brigde-tools-<sha> thì commit được ghi vào phiên bản)
cd <thư mục đã giải nén>
pnpm install
# 2. Đặt GH_HOST (và config.json, config/claude-cli.local.json như mục Chuẩn bị), rồi:
$env:GH_HOST = "<host>"
pnpm -s service install
```

Cờ của `install`:

| Cờ | Mặc định | Ý nghĩa |
|---|---|---|
| `--dir <thư mục>` | `C:\tools\bridge-tools` | Thư mục cài (`installRoot`). Phải là đường dẫn tuyệt đối trên ổ cục bộ (không UNC), không nằm trong hoặc chứa thư mục nguồn |
| `--port <số>` | `4317` | Cổng của app, 1024–65535 |
| `--commit <hash>` | lấy từ tên thư mục nguồn `brigde-tools-<sha>`, không có thì không ghi | 7–40 ký tự hex, hiện trên `/status` |

Lệnh cài kiểm trước (không ghi gì nếu lỗi), chép mã nguồn vào `releases\<id>`, chạy `pnpm install --frozen-lockfile` và `pnpm build` trong đó, đăng ký task, chạy task rồi chờ app trả lời tối đa 60 giây. Thành công in:

```
[service] OK install release=<id> port=4317
[service] dir=C:\tools\bridge-tools
```

Phải cài từ thư mục nguồn bằng `pnpm -s service install` (cần `pnpm` để gọi pnpm đúng cách). Dữ liệu (`app.db`, `config.json`, log của app) nằm ở `dataDir`, không nằm trong thư mục cài, cài hay gỡ không đụng tới.

## Dừng, chạy, khởi động lại, tình trạng

Dùng `bridge-tools.cmd` trong thư mục cài (ở PowerShell: `C:\tools\bridge-tools\bridge-tools.cmd <lệnh>`):

| Lệnh | Việc làm | Dòng thành công |
|---|---|---|
| `stop` | Dừng task, dừng cứng mọi process app còn sót, chờ cổng hết app tối đa 15 giây | `[service] OK stop` (hoặc `OK stop already_stopped`) |
| `start` | Chạy task, chờ app trả lời tối đa 60 giây | `[service] OK start release=<id> port=<n>` (hoặc `OK start already_running`) |
| `restart` | `stop` rồi `start` | hai dòng OK |
| `status` | Chỉ đọc, một dòng | `[service] STATUS task=<missing\|ready\|running\|disabled> app=<up\|down\|other> release=<id\|none> version=<…> port=<n> last_run=<ISO UTC\|never> last_result=<hex>:<giải nghĩa>` |
| `uninstall` | Dừng rồi gỡ task | `[service] OK uninstall` |

`status` có thêm `note=running_outside_task` khi app đang chạy mà không phải do task (vd `pnpm start` ở terminal). Exit code: 0 = OK, 2 = lỗi bạn sửa được (đầu vào, cấu hình, chưa cài), 1 = lỗi hệ thống.

Task tự chạy khoảng 30 giây sau khi đăng nhập. App chết giữa chừng thì nằm im tới lần đăng nhập sau hoặc tới khi `start` (không tự khởi động lại).

## Chạy song song với `pnpm start`

Mỗi `dataDir` chỉ cho một instance. Đang có app chạy nền thì `pnpm start` ở terminal in `[startup] FAIL already_running` và không ảnh hưởng gì. Muốn chạy bằng terminal: `bridge-tools.cmd stop` trước. Ngược lại, `pnpm start` đang chạy thì `bridge-tools.cmd start` báo `FAIL start running_outside_task`: tắt `pnpm start` rồi `start` lại.

## Gỡ

```powershell
C:\tools\bridge-tools\bridge-tools.cmd uninstall
```

In `[service] OK uninstall`, dòng `[service] dir=<thư mục cài>` và `[service] WARN remove_dir_manually`: lệnh không xoá thư mục cài, hãy xoá tay thư mục đó nếu không dùng nữa (chạy `uninstall` từ chính thư mục cài thì xoá sau khi lệnh kết thúc). **Dữ liệu ở `dataDir` được giữ nguyên.** Task không còn: `[service] OK uninstall already_removed`.

## Xem log

| Nơi | Nội dung |
|---|---|
| `<installRoot>\logs\service.log` | Dòng `[launcher] …` và stderr của app khi chạy bằng task (lỗi khởi động `[startup] FAIL …`, crash). Quay vòng khi > 1 MiB (giữ `service.log.1`) |
| `<dataDir>\logs\app.log` | Dòng `[poll]`, `[queue]`, `[translate]`, `[toast]`, `[check]`, `[startup] version=…` của app đang chạy |
| `http://localhost:4317/status` | Tình trạng `gh`, Claude CLI, poll, hàng đợi và **Phiên bản** đang chạy |

## Xử lý sự cố

Dòng `[service] FAIL …` không chứa đường dẫn hay `GH_HOST`; nếu cần, lệnh in thêm dòng riêng `[service] dir=…` / `[service] log=…`.

### Lệnh `install`

| Dòng | Nguyên nhân | Cách sửa |
|---|---|---|
| `FAIL install unsupported_platform` | Không phải Windows | Chạy trên máy Windows |
| `FAIL install not_via_pnpm` | Không chạy qua pnpm | Dùng `pnpm -s service install` |
| `FAIL install gh_host_unset` | Phiên chưa có `GH_HOST` | `$env:GH_HOST = "<host>"` rồi cài lại |
| `FAIL install config_missing` | Chưa có `<dataDir>\config.json` | Tạo file (tối thiểu `{}`) |
| `FAIL install config_invalid field=<f>` | `config.json` sai tại khoá `<f>` (`APP_DATA_DIR` = đường dẫn dữ liệu không hợp lệ) | Sửa khoá đó (xem `docs/spikes/diagnose.md`) |
| `FAIL install install_dir_invalid reason=<r>` | `relative` (không tuyệt đối), `unc` (đường dẫn mạng), `inside_source` / `contains_source` (lồng với thư mục nguồn) | Chọn `--dir` khác, ví dụ `C:\tools\bridge-tools` |
| `FAIL install port_invalid` | `--port` ngoài 1024–65535 hoặc không phải số | Sửa `--port` |
| `FAIL install commit_invalid` | `--commit` không phải 7–40 ký tự hex | Sửa hoặc bỏ cờ |
| `FAIL install already_installed` | Task `Bridge Tools` đã tồn tại | `bridge-tools.cmd uninstall` rồi cài lại (cập nhật bản: 020b) |
| `FAIL install app_running port=<n>` | Đã có app chạy trên cổng (vd `pnpm start`) | Tắt app đó rồi cài lại |
| `FAIL install port_in_use port=<n>` | Chương trình khác chiếm cổng | Đổi `--port` hoặc tắt chương trình đó |
| `FAIL install step=copy` / `write_files` | Không chép/ghi được file (ổ đầy, thiếu quyền, file bị khoá) | Sửa lỗi ổ đĩa/quyền; thư mục release dở dang đã được dọn (nếu không, lệnh in `dir=` để xoá tay) |
| `FAIL install step=pnpm_install` / `pnpm_build exit=<n>` | `pnpm install --frozen-lockfile` hoặc `pnpm build` trong bản cài lỗi (mạng, registry, proxy) | Mở `<thư mục cài>\logs\install.log` (lệnh in `log=`; file nằm ngoài release nên còn sau khi dọn); chạy lại; thử `pnpm install` trong thư mục nguồn |
| `FAIL install step=register_task code=<mã>` | Task Scheduler từ chối tạo task (`access_denied` hoặc mã HRESULT: chính sách công ty chặn) | Báo quản trị viên; các file đã ghi được giữ, cài lại sau khi được cấp quyền |
| `FAIL install step=run_task code=<mã>` | Đăng ký được nhưng không chạy được task | Xem `code=`; thử `bridge-tools.cmd start`; task vẫn được đăng ký |
| `FAIL install step=start_timeout` | App không trả lời trong 60 giây | Mở `service.log` (lệnh in `log=`); task vẫn được đăng ký, dùng `status`/`stop`/`uninstall` |
| `WARN claude_config_missing` | Thiếu `config/*.local.json` trong thư mục nguồn | Tạo `config/claude-cli.local.json` rồi cài lại (sau `uninstall`), hoặc chép file vào `releases\<id>\config\` rồi `restart` |

### Lệnh vận hành

| Dòng | Nguyên nhân | Cách sửa |
|---|---|---|
| `FAIL start\|stop not_installed` | Chưa cài, hoặc `service.json`/task không có | `pnpm -s service install` |
| `FAIL start task_disabled` | Task bị tắt trong Task Scheduler | Bật lại task "Bridge Tools" trong Task Scheduler |
| `FAIL start running_outside_task port=<n>` | Có app khác (thường là `pnpm start`) đang chạy trên cổng | Tắt app đó rồi `start` |
| `FAIL start port_in_use port=<n>` | Chương trình khác chiếm cổng | Tắt chương trình đó hoặc cài lại với `--port` khác |
| `FAIL start run_task code=<mã>` | Task Scheduler từ chối chạy task | Xem `code=`; báo quản trị viên nếu `access_denied` |
| `FAIL start start_timeout` | App không trả lời trong 60 giây | `service.log` (dòng `log=`), xem bảng `last_result` bên dưới |
| `FAIL stop stop_timeout port=<n>` | Sau 15 giây cổng vẫn có app | Thử lại `stop`; xem Task Manager tìm `node.exe` còn sót |
| `FAIL uninstall unregister_failed code=<mã>` | Không gỡ được task | Xem `code=`; gỡ tay trong Task Scheduler |
| `WARN stop_timeout` (trong `uninstall`) | Không dừng được app nhưng task vẫn được gỡ | Tắt `node.exe` còn sót bằng Task Manager |
| `FAIL <lệnh> task_scheduler code=powershell_not_found` | Không tìm thấy `powershell.exe` | Kiểm biến `SystemRoot`/PATH |
| `FAIL <lệnh> task_scheduler code=<mã>` / `unexpected` | Lỗi Task Scheduler/lỗi lạ | Chạy lại; báo kèm `code=` |
| `FAIL install run_from_source` | Chạy `bridge-tools.cmd install` từ thư mục cài | Cài từ thư mục nguồn bằng `pnpm -s service install` |
| `FAIL usage` | Thiếu lệnh, lệnh lạ hoặc cờ lạ | Đọc phần "Cách dùng" in ngay phía trên |
| `FAIL current_missing` / `release_missing` (từ `bridge-tools.cmd`) | Thư mục cài thiếu `current.txt` hoặc bản hiện hành | Cài lại |

### `[launcher] FAIL …` trong `service.log` (launcher thoát mã 3)

| Mã | Nguyên nhân | Cách sửa |
|---|---|---|
| `service_config` | `service.json` thiếu hoặc hỏng | Gỡ rồi cài lại |
| `current_missing` / `release_invalid` | `current.txt` thiếu hoặc id không đúng dạng `YYYYMMDD-HHmmss` | Gỡ rồi cài lại |
| `release_missing` | Thư mục `releases\<id>` không còn | Gỡ rồi cài lại (đừng xoá tay trong `releases`) |
| `build_missing` | Thiếu `apps\app\web\dist\index.html` hoặc `main.ts` trong bản cài | Gỡ rồi cài lại |

Lỗi của app (`[startup] FAIL gh_host_unset`, `config_invalid field=…`, `already_running`, `[storage] FAIL …`) cũng nằm trong `service.log`.

### `last_result` trong `status`

| Giá trị | Nghĩa | Cách sửa |
|---|---|---|
| `0x0:đã chạy xong` | App đã thoát bình thường | `start` nếu cần |
| `0x1:app thoát mã 1` | `already_running`, `port_in_use`, lỗi lưu trữ hoặc crash | `service.log` |
| `0x2:lỗi cấu hình` | `[startup] FAIL gh_host_unset / config_missing / config_invalid …` | Sửa theo dòng trong `service.log`, rồi `restart` (đổi `GH_HOST`: sửa `service.json` hoặc gỡ và cài lại) |
| `0x3:launcher không chạy được release` | Xem bảng `[launcher] FAIL` | như trên |
| `0x41301:vẫn đang chạy` | Task đang chạy | Bình thường khi app đang chạy |
| `0x41303:chưa chạy lần nào` | Task chưa được khởi động | `start`, hoặc đăng xuất rồi đăng nhập lại |
| `0x41306:bị dừng giữa chừng` | Task bị dừng (vd `stop`) | Bình thường sau `stop` |
| `0x4` | Task chạy nhưng `node.exe` đã bị xoá/di chuyển (Node được gỡ hoặc nâng cấp sang thư mục khác) | Cài lại Node rồi `uninstall` và cài lại từ thư mục nguồn |
| `0x80070002` / `0x8007010b` | Không tìm thấy `powershell.exe`/script, hoặc thư mục làm việc không hợp lệ (đã xoá/di chuyển thư mục cài) | Gỡ rồi cài lại |
| `0x80070005` / `0x80070569` | Bị từ chối quyền / user không được phép logon cho task (chính sách) | Báo quản trị viên |

### Tình huống khác

- **Cửa sổ chớp lúc đăng nhập:** action chạy PowerShell `-WindowStyle Hidden`, có thể chớp rất ngắn. Nếu khó chịu, báo lại để đổi action (story riêng).
- **GH_HOST sai / đổi host:** sửa `env.GH_HOST` trong `<installRoot>\service.json` rồi `restart`, hoặc gỡ và cài lại với `GH_HOST` mới.
- **Toast không hiện / không dịch:** xem `/status` (khối `gh`, Claude CLI) và mục "Kiểm chạy nền" trong `docs/spikes/diagnose.md`.
- **Xoá được thư mục cài không:** được, sau `uninstall`. Nếu Windows báo file đang bị dùng thì còn `node.exe` của app: chạy lại `stop`.

## Cập nhật bản mới / quay lại bản cũ

(020b) Chưa có. Hiện muốn cập nhật: `bridge-tools.cmd uninstall`, cài lại từ bản mới theo mục "Cài lần đầu" (dữ liệu ở `dataDir` giữ nguyên).
