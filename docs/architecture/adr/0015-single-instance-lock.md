# ADR-0015: Chặn instance thứ hai bằng khoá SQLite độc quyền trên file riêng trong dataDir (giữ bind cổng làm lớp thứ hai)

- Trạng thái: Accepted (2026-12-02; story 007a; cơ chế đã được user duyệt ở GATE 1 của 007, 2026-12-01; kiểm Windows bước 0a, 0 đạt)
- Ngày: 2026-12-01
- Liên quan: ADR-0004 / ADR-0008 (`node:sqlite`, `dataDir`), ADR-0011 (event trong transaction), ADR-0012 (`recover` giả định một process), ADR-0005 / ADR-0016 (toast), story 006c (Phản biện 3, bước 7 bảng kiểm), 007a (`docs/features/007a-single-instance-lock/spec.md`), 007, 020

## Bối cảnh
- Hai process `pnpm start` cùng chạy trên một `app.db` thì: hai `PollCycle` cùng phát `ContentChanged` (đã chống trùng ở mức transaction, ADR-0011), hai `TranslationWorker` có thể `recover` job của nhau và dịch trùng (ADR-0012), và từ 007 **hai bên cùng gửi toast**. Toast trùng là lỗi người dùng thấy ngay.
- Hiện "khoá" duy nhất là bind `127.0.0.1:<port>` (006c): `recover`, worker, poller chỉ chạy sau khi bind thành công. Trên Windows chưa kiểm được (bước 7 bảng kiểm 006c: instance thứ hai thoát mã 1 nhưng không rõ do `port_in_use` hay lỗi khác, `docs/spikes/claude-cli-windows.md`). libuv không bật `SO_REUSEADDR` cho TCP trên Windows theo hiểu biết hiện tại, nên `EADDRINUSE` là kết quả dự kiến, nhưng **chưa kiểm chứng**.
- Bind cổng chỉ chặn theo **cổng**: chạy lần hai với `PORT` khác trên cùng `dataDir` thì cả hai cùng chạy. Tài nguyên dùng chung thật sự là `dataDir` (`app.db`).
- `startup()` mở `app.db` và chạy migration **trước** khi bind cổng: instance thứ hai đã đụng DB trước khi bị chặn (vô hại với migration `BEGIN IMMEDIATE`, nhưng không sạch).
- `translate-issue` và `github-check` dùng cùng `app.db` / `dataDir` khi app đang chạy và **phải** tiếp tục được phép (004, `busy_timeout`).
- Trên Windows, process hay bị dừng không qua handler: Task Manager (`TerminateProcess`), tắt máy, cập nhật Windows. Khoá không được để lại dấu vết làm instance sau tưởng đang có người chạy.

## Các lựa chọn
1. **Chỉ bind cổng** (như hiện tại). Không thêm code; OS tự nhả khi process chết. Nhưng: chưa kiểm trên Windows; theo cổng chứ không theo `dataDir`; lấy sau khi đã mở DB; một app khác chiếm cổng cũng báo giống hệt.
2. **File PID** (`<dataDir>/app.pid`, tạo bằng `open(..., "wx")`). Dễ hiểu, đọc được PID. Nhưng file còn lại sau khi process bị kill hoặc mất điện → phải kiểm PID còn sống (`process.kill(pid, 0)`), và PID được tái dùng sau khi khởi động lại máy → báo nhầm "đang chạy"; muốn chắc phải lưu thêm thời điểm khởi động process và so; có khe tranh chấp giữa "đọc file cũ" và "ghi đè".
3. **Named pipe / Unix socket** (`\\.\pipe\gh-issue-translator-<hash(dataDir)>`; VS Code dùng cách này). Windows tự nhả khi process chết. Trên Linux file socket còn lại sau khi chết → cần dọn (thử kết nối rồi `unlink`), tức hai nhánh code theo hệ điều hành.
4. **Khoá độc quyền của SQLite trên file riêng** `<dataDir>/instance.lock`: mở bằng `node:sqlite` (busy timeout 0), `PRAGMA locking_mode = EXCLUSIVE`, ghi một hàng trong `BEGIN EXCLUSIVE … COMMIT`; ở chế độ này SQLite giữ khoá ghi tới khi đóng kết nối. Instance thứ hai nhận `SQLITE_BUSY` ngay. Khoá là khoá file của OS (`LockFileEx` trên Windows, khoá POSIX trên Linux) nên OS nhả khi process chết theo bất kỳ cách nào; không có trạng thái cũ. Một nhánh code cho mọi hệ điều hành, không thêm dependency, test được trên Linux bằng process con.
5. Cờ `UV_FS_O_EXLOCK` của libuv khi mở file (share mode 0). Chỉ có trên Windows, không test được trên Linux/CI. Loại.

## Quyết định (đề xuất)
Chọn **4**, **giữ 1** làm lớp thứ hai.
- `acquireInstanceLock(dataDir)` (hạ tầng dùng chung, `apps/app/src/shared/infrastructure/instance-lock.ts`) gọi trong `startup()` **sau** khi đọc `config.json`, **trước** khi mở `app.db`. Thứ tự: `GH_HOST` → `dataDir` → `config.json` → khoá → storage.
- Bị chiếm → `[startup] FAIL already_running` (exit 1), không mở `app.db`, không bind cổng, không in `[queue] START`. Lỗi khác khi tạo/khoá file → `[startup] FAIL instance_lock code=<mã>` (exit 1). Không in đường dẫn hay PID trên dòng FAIL.
- Giữ handle khoá suốt đời process; `shutdown` nhả **sau** khi đóng `app.db`. Lỗi khởi động sau khi đã lấy khoá (vd. `StorageError`) → nhả khoá trước khi trả lỗi.
- Chỉ `pnpm start` (nhánh adapter thật) lấy khoá. Chế độ fake, `translate-issue`, `github-check`, `diagnose` không lấy và không bị chặn.
- Bind cổng giữ nguyên (`[startup] FAIL port_in_use port=<n>` của 006c): bắt trường hợp hai `dataDir` khác nhau cùng cổng, hoặc app khác chiếm cổng. `recover` vẫn chạy sau khi bind (006c).

## Hệ quả
- Chặn theo `dataDir`, không phụ thuộc hành vi bind cổng của Windows; instance thứ hai không đụng `app.db`.
- Thêm một file `instance.lock` (vài KB) trong `dataDir`; xoá file khi app không chạy là vô hại.
- 020 không còn phần "một instance": chỉ còn cài/gỡ Task Scheduler + cổng cố định. Task Scheduler có tuỳ chọn "Do not start a new instance"; nếu dùng thì instance thứ hai không bao giờ khởi động, khoá vẫn là lưới an toàn khi user chạy tay.
- ADR-0012 "`recover` giả định một process" nay được bảo đảm cho `pnpm start`.

## Cần kiểm chứng
- Windows: instance thứ hai nhận `SQLITE_BUSY` (→ `already_running`) khi instance thứ nhất đang chạy; sau khi kill bằng Task Manager, lần chạy kế tiếp lấy được khoá. Tài liệu Windows ghi OS nhả khoá của process đã kết thúc "tuỳ tài nguyên hệ thống" nên có thể trễ ngắn; nếu gặp, thử lại vài lần trong ~2 giây trước khi báo `already_running`. Cách kiểm: bước 5a và 6 bảng kiểm Windows chung (spec 007, cột "Story" = 007a).
- `dataDir` nằm trên ổ mạng / thư mục đồng bộ (OneDrive) thì khoá file có thể không tin cậy; `%LOCALAPPDATA%` mặc định không bị chuyển hướng. Ghi nhận, không xử lý.
- Windows: bind `127.0.0.1:<port>` lần hai có thật sự `EADDRINUSE` không (bước 5b bảng kiểm, đặt `APP_DATA_DIR` khác cho instance thứ hai).
