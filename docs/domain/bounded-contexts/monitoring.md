# Bounded Context: Số đo vận hành (220)

Vị trí: `apps/app/src/contexts/monitoring/` (context **nền tảng**, ADR-0028). Quyết định: `docs/architecture/adr/0086-operations-metrics.md`. Epic: `docs/product/epics/app-operations.md`.

Mục đích: cho admin biết app được dùng ra sao và đang gánh bao nhiêu. Hôm nay mới có lượt dùng (220); lỗi (221), tốc độ và máy (222) vào cùng context này.

Phụ thuộc (luật L20 ở `apps/app/src/architecture.test.ts`): chỉ import chính nó và `shared/`. Id người dùng và id tool là dữ liệu mờ do `server/` đưa vào.

## Model
- `Use { userId, tool, kind }`: một lượt dùng, `open` (web báo mở màn hình) hoặc `action` (route ghi 2xx, server đếm).
- `UsageDay { day, userId, tool, opens, actions }`: số đếm một ngày VN. Có hàng = có dùng trong ngày.
- `UsagePeak { day, users, at }`: số người dùng cùng lúc cao nhất của ngày.
- `ActiveUsers`: người có lượt dùng trong 5 phút gần nhất, chỉ trong RAM.

## Invariant
- Không lưu giờ theo người, không lưu màn hình hay nội dung.
- Số cùng lúc cao nhất trong một ngày chỉ tăng.
- Số quá 365 ngày bị xoá ở lượt dùng đầu tiên của ngày.
- Ghi số đo không bao giờ ném lỗi ra ngoài và không nằm trong transaction của việc chính.

## Use case
- `RecordUsage.execute(use)`: gọi từ route `POST /api/usage` và từ móc sau route ghi (`apps/app/src/server/monitoring/usage-api.ts`).

Chưa có use case đọc: 224 và 226 thêm.

## Lưu trữ
Bảng `usage_day`, `usage_peak` (migration `0053-usage-counts.sql`), port `UsageRepository`.

## Event
Không.
