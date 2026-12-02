# Spike S0.3: Toast trên Windows

## Lần 1 (2026-11-26)

| Hạng mục | Kết quả |
|---|---|
| Cách gửi | PowerShell WinRT (`ToastNotificationManager`, AppUserModelID của PowerShell) |
| Hiện toast, tiếng Việt đúng dấu | OK |
| Bấm toast mở `http://localhost:4317/issues/123` | OK |

**Đề xuất ADR-0005:** PowerShell WinRT (`activationType="protocol"`), không cần thư viện npm nên không phụ thuộc registry công ty. Còn cần kiểm khi gọi từ process chạy nền qua Task Scheduler.

## Lần 2 (2026-11-27): từ Task Scheduler

| Hạng mục | Kết quả |
|---|---|
| Toast gửi từ task do Task Scheduler chạy (`diagnose --scheduler --toast`) | OK, người dùng thấy toast "[M0] Toast từ Task Scheduler" |
| Toast trong terminal, tiếng Việt, bấm mở `http://localhost:4317/issues/123` | OK (lặp lại lần 1) |

**Kết luận:** điểm "chưa kiểm" của ADR-0005 đã đóng. Story 007 không còn bị chặn bởi toast.

## Lần 3 (2026-12-02): bảng kiểm 007/007a, bước 0

| Hạng mục | Kết quả |
|---|---|
| `pnpm -s toast-check` (PowerShell 5.1, `-EncodedCommand` cố định, dữ liệu base64 qua stdin, ADR-0016) | `[toast] OK ms=782` |

**Kết luận:** kênh stdin của ADR-0016 chạy được trên máy thật, không cần quay về cách truyền qua argv của ADR-0005. Bước 1–8 của bảng kiểm (toast issue mới thật, bấm mở trang, không toast khi sửa/comment, instance thứ hai, kill rồi chạy lại) user chốt kiểm trong lúc vận hành; lỗi thì mở story/sửa sau.
