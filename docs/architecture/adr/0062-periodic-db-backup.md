# ADR-0062: Sao lưu `app.db` định kỳ khi app đang chạy, trên luồng chính

- Trạng thái: Accepted (2026-12-23, orchestrator quyết theo ADR-0060 sau khi hỏi `solution-advisor`)
- Ngày: 2026-12-23
- Liên quan: story 156 (`docs/features/156-periodic-db-backup/spec.md`), ADR-0027 (sao lưu lúc deploy), ADR-0008 (WAL), ADR-0040 (khoá chủ ngoài bản sao)

## Bối cảnh
Todo chứa dữ liệu gõ tay, không tạo lại được; bản sao duy nhất hiện nay là lúc deploy. ADR-0027 sao lưu khi app đã dừng, còn sao lưu định kỳ chạy khi app đang mở DB. `node:sqlite` đồng bộ nên việc chép làm đứng app trong lúc chạy.

## Các lựa chọn
1. **Luồng chính, dùng lại `SqliteDatabaseBackup`** (`quick_check`, `VACUUM INTO`, `quick_check` bản sao). Đứng app 135–150 ms với DB 56 MB, 630–670 ms với 278 MB, mỗi ngày một lần.
2. Worker thread làm cùng việc: đứng app ít hơn (18 / 35 / 72 ms với 33 / 166 / 664 MB) nhưng thêm file `.mjs` riêng (worker `.ts` qua `tsx` lỗi ở Node 22.13.0), timeout, chống chạy chồng, xử lý thoát giữa chừng.
3. `backup()` của `node:sqlite`: không có ở Node 22.13 mà repo hỗ trợ; vẫn đứng 20 / 97 / 261 ms.

Số đo lấy trong container Linux, không phải máy Windows thật.

## Quyết định
1. Chọn **1**. Adapter và port dời từ CLI `service` xuống `shared/`, CLI và app dùng chung. Không tạo bounded context.
2. Bản định kỳ tên `auto-<YYYYMMDD-HHmmss>.db`, cùng thư mục `backups`. Tiền tố khác `app-` để hai cơ chế dọn không xoá file của nhau, kể cả CLI của bản đã cài.
3. Mỗi ngày UTC một bản. Giữ 7 bản mới nhất cộng bản mới nhất của mỗi tuần trong 4 tuần gần nhất **có bản**. Lịch suy từ tên file, không lưu trong DB.
4. Ghi file tạm, `fsync`, kiểm, đổi tên, rồi mới dọn.

**Xét lại phương án 2** khi `ms` trong dòng `[backup] OK` trên máy Windows thật vượt khoảng 1000. Việc chép nằm sau port `DatabaseBackup` nên đổi được mà không đụng lịch hay luật dọn.

## Hệ quả
- App không trả lời request trong lúc sao lưu, mỗi ngày một lần.
- DB hỏng hoặc bị xoá: mất tối đa khoảng một ngày làm việc. Không cứu rollback qua migration, hỏng ổ, hay mất khoá chủ.
- Tốn tối đa khoảng 10 lần cỡ DB; dữ liệu đã xoá sống thêm tới khoảng 3 tuần trong bản sao, lâu hơn nếu app tắt.
