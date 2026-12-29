# Bounded Context: Số đo vận hành (220, 221)

Vị trí: `apps/app/src/contexts/monitoring/` (context **nền tảng**, ADR-0028). Quyết định: `docs/architecture/adr/0086-operations-metrics.md`. Epic: `docs/product/epics/app-operations.md`.

Mục đích: cho admin biết app được dùng ra sao và đang gánh bao nhiêu. Hôm nay có lượt dùng (220) và lỗi (221); tốc độ và máy (222) vào cùng context này.

Phụ thuộc (luật L20 ở `apps/app/src/architecture.test.ts`): chỉ import chính nó và `shared/`. Id người dùng và id tool là dữ liệu mờ do `server/` đưa vào.

## Model
- `Use { userId, tool, kind }`: một lượt dùng, `open` (web báo mở màn hình) hoặc `action` (route ghi 2xx, server đếm).
- `UsageDay { day, userId, tool, opens, actions }`: số đếm một ngày VN. Có hàng = có dùng trong ngày.
- `UsagePeak { day, users, at }`: số người dùng cùng lúc cao nhất của ngày.
- `ActiveUsers`: người có lượt dùng trong 5 phút gần nhất, chỉ trong RAM.
- `AppError { userId, tool, kind, code, source }` (221): một lỗi của app. `kind`: `system` (app tự hỏng), `external` (hệ ngoài hỏng), `web` (trang hỏng ở máy người dùng), `input` (người dùng bị từ chối). `userId` là `null` khi không của ai.
- `ErrorEvent`: dòng chi tiết, một lỗi và các lần lặp gần nhau của nó trong một ngày VN (`firstAt`, `lastAt`, `count`).
- `ErrorDay`: số lỗi theo (ngày VN, người, tool, loại, mã).

## Invariant
- Lượt dùng: không lưu giờ theo người, không lưu màn hình. Chỉ lỗi mới có giờ.
- Không lưu nội dung, thông điệp lỗi, tên hay địa chỉ. Mã lỗi dựng bằng `errorCodeOf`, bỏ thứ không đúng dạng mã.
- Dòng chi tiết lỗi giữ 30 ngày, tối đa 300 dòng mỗi người mỗi ngày; số đếm lỗi giữ 365 ngày và không có trần. Hơn 500 dòng chờ ghi trong RAM (DB hỏng lâu) thì phần thừa bị bỏ hẳn.
- Số cùng lúc cao nhất trong một ngày chỉ tăng.
- Số quá 365 ngày bị xoá ở lượt dùng đầu tiên của ngày.
- Ghi số đo không bao giờ ném lỗi ra ngoài và không nằm trong transaction của việc chính.

## Use case
- `RecordUsage.execute(use)`: gọi từ route `POST /api/usage` và từ móc sau route ghi (`apps/app/src/server/monitoring/usage-api.ts`).
- `RecordErrors.record(error)` (221): chỉ gom vào RAM, một giây sau ghi cả nhóm; gọi được trong transaction của việc khác. Bên ngoài context báo qua port `ErrorReporter` (`apps/app/src/shared/ports/error-reporter.port.ts`), lắp ở `apps/app/src/server/monitoring/error-api.ts`.

Chưa có use case đọc: 224, 225 và 226 thêm.

## Lưu trữ
Bảng `usage_day`, `usage_peak` (migration `0053-usage-counts.sql`), port `UsageRepository`. Bảng `error_event`, `error_day` (migration `0054-error-log.sql`), port `ErrorLogRepository`.

## Event
Không.
