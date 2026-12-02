# ADR-0012: Hàng đợi dịch bền ở phần Translation phía app, một job mỗi issue

- Trạng thái: Accepted (2026-12-01, sau 006/006c)
- Ngày: 2026-12-01
- Liên quan: ADR-0003 (runner, `concurrency` / `timeoutSeconds`), ADR-0006 (port theo lô), ADR-0008 (lưu trữ), ADR-0009 (cache theo đoạn), ADR-0011 (event đồng bộ trong transaction), story 006 (`docs/features/006-translation-job-queue/spec.md`), 007, 008, 006b, 014

## Bối cảnh
- 005b phát `ContentChanged { issueId, contentIds, reason }` trong transaction của Tracking (ADR-0011). Handler phải đồng bộ, chỉ ghi DB; việc chậm (gọi `claude -p`, 100–150 giây mỗi lần trên máy thật) do bên nghe tự chạy ngoài transaction từ bảng của mình.
- Bounded context Translation nằm trong `packages/core-translate`, dùng chung với tool dịch chat, **không được import `apps/`**, không biết SQLite hay `Clock` của app. Nhưng hàng đợi gắn với `ContentId`, event của Tracking, SQLite, `Clock`.
- CLAUDE.md hiện ghi `apps/app/src/contexts/translation/infrastructure/` chỉ chứa adapter cho port của core-translate.
- Dịch cả issue trong một lần gọi (ADR-0006): comment mới và nội dung bị sửa của cùng một issue nên đi chung một lần gọi.
- Cache 003 khoá theo `glossaryVersion` + `promptVersion` + `configuredModel`; trang issue (008) cần bản dịch **hiện hành** của từng `Content` kể cả khi glossary/prompt đổi.
- Translation không được đọc bảng của Tracking, nhưng cần text gốc (lưu ở bảng `content` của Tracking) lúc dịch.

## Các lựa chọn
Vị trí:
- a. Domain job + worker trong `core-translate`, adapter SQLite ở app. Tool chat không cần hàng đợi bền; package phải biết khái niệm "issue"/"lý do thay đổi".
- b. **Phần Translation phía app**: `apps/app/src/contexts/translation/{domain,application,infrastructure}`; `core-translate` không đổi.

Đơn vị job:
- c. Một job mỗi `Content`: gộp phải làm lúc lấy job; nhiều lần gọi cho một issue nếu không gộp.
- d. **Một job mỗi issue**, mục (`JobItem`) là `ContentId` + `reason`; tối đa một job chờ/lỗi và một job đang chạy mỗi issue (index unique có điều kiện).

Kết quả:
- e. Chỉ cache 003.
- f. **Bảng `content_translation`** (bản dịch hiện hành theo `ContentId`, kèm `source_hash`), cache 003 giữ để chống dịch lại.

Đọc text gốc:
- g. Snapshot text vào `job_content` lúc tạo job: dữ liệu trùng, bản sửa trong lúc chờ phải cập nhật snapshot.
- h. **Port `IssueContentReader`** do Translation khai báo, adapter ở `contexts/translation/infrastructure/` bọc `TrackingRepository`; đọc lúc chạy (luôn là text mới nhất).

## Quyết định (đề xuất)
Chọn b + d + f + h.
- Handler `ContentChanged` (đồng bộ, trong transaction của Tracking) tạo/gộp/mở lại job; không gọi engine.
- `TranslationWorker` lấy job (`queued`, tới giờ, issue không có job đang chạy; `priority` giảm dần rồi FIFO), tối đa `concurrency` job cùng lúc, gọi `Translator` đã bọc `CachingTranslator`, lưu `content_translation` + xoá job + phát `TranslationReady` trong một transaction.
- Thử lại có giới hạn (`maxAttempts`, backoff mũ có trần), `input_too_large` lỗi ngay, `not_configured` chờ không tính lần thử. Khởi động: job `running` → `queued` (giữ `attempts`).
- `TranslationReady { projectId, issueId, contents: [{ contentId, reason }], occurredAt }`, một event mỗi job, ở `shared/events/translation-events.ts`.
- Adapter `TrackingIssueContentReader` là chỗ duy nhất Translation chạm Tracking, chỉ ở tầng infrastructure, qua port của Tracking, ánh xạ sang kiểu của Translation.

## Hệ quả
- `core-translate` giữ nguyên, tool dịch chat không bị ảnh hưởng. Sửa một câu trong CLAUDE.md và `context-map.md`: Translation gồm package + phần phía app.
- Không có job mồ côi: job commit/rollback cùng trạng thái Tracking (ADR-0011).
- Bản dịch có hai bản (cache + `content_translation`); dung lượng nhỏ ở quy mô 10–50 mục/ngày; dọn dẹp sau 009.
- Job đã xong bị xoá: không có lịch sử job. 009 chỉ đếm job đang chờ/lỗi.
- Text đọc lúc chạy: process chết sau khi gọi engine nhưng trước khi lưu thì lần chạy lại trúng cache (ADR-0009), không tốn thêm lần gọi.
- 014 thêm mức ưu tiên vào cột `priority` có sẵn; 006b thêm huỷ/dừng/tạm dừng trên cùng bảng (có thể cần trạng thái mới bằng migration mới).
- `recover` giả định một process; hai instance trên một DB (trước 020) có thể chạy trùng job.

## Cập nhật 006b (huỷ, dừng, tạm dừng)
- Không thêm trạng thái job: `job.cancel_requested_at` (migration `0009`) đánh dấu job `running` đang bị huỷ; job `queued`/`failed` bị xoá luôn. Worker có `AbortController` theo job, outcome `cancel` (tính vào `skipped`), không ghi `content_translation`/`TranslationReady`. Tạm dừng qua `QueuePauseStore` (khoá `translation.queuePaused`): `pump()` không `claimNext`, job đang chạy chạy nốt. Issue không theo dõi chỉ giữ mục `requested`. Chi tiết: ADR-0020.

## Cập nhật 011 (Dịch ngay)
- `JobItem.reason` thêm `requested` (migration `0007` dựng lại `job_content`); `jobPriority` thêm mức 2; thứ tự gộp `new_issue` > `new_comment` > `requested` > `edited`. Dịch ngay là một đường ghi job thứ hai bên cạnh handler `ContentChanged`, cùng bảng, cùng index unique có điều kiện, trong một `UnitOfWork`.
- Worker: issue đang đóng chỉ bỏ mục không phải `requested` (trước đây bỏ cả job). Không toast cho `requested`.
- Không đổi quyết định gốc: một job = một issue, đọc text lúc chạy, không lịch sử job.

## Cần kiểm chứng
- Thời gian một job theo độ dài trên máy thật (dòng `[translate] … chars=… ms=…`, bảng kiểm của 006) để chọn lại `timeoutSeconds` / `concurrency`.
