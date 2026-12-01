# ADR-0013: Read model cho UI ghép nhiều context ở tầng query của app

- Trạng thái: Accepted (2026-12-01, sau review 008)
- Ngày: 2026-12-01
- Liên quan: ADR-0008 (một file `app.db`), ADR-0011 (event đồng bộ trong transaction), ADR-0012 (hàng đợi dịch, `content_translation`), story 008 (`docs/features/008-issue-page/spec.md`), 010 (inbox), 006b (trang hàng đợi), 009 (trang tình trạng)

## Bối cảnh
- Trang issue (008) cần trên cùng một màn: nội dung gốc (Tracking: `issue`, `content`) và bản dịch + trạng thái job (Translation phía app: `content_translation`, `job`, `job_content`). Inbox (010), trang hàng đợi (006b), trang tình trạng (009) cũng cần dữ liệu của nhiều context.
- `context-map.md`: context không đọc bảng của nhau, không gọi chéo repository, không import domain của nhau; giao tiếp bằng event chứa ID.
- Dữ liệu cùng một file SQLite, đọc đồng bộ (`node:sqlite`), quy mô nhỏ (10–50 mục/ngày).

## Các lựa chọn
1. **Projection qua event:** Tracking (hoặc một context "Reading") nghe `TranslationReady` + `ContentChanged` và giữ bảng sao chép đủ cho UI. Đúng chữ nguyên tắc, nhưng trùng dữ liệu, phải dựng lại khi thêm trường, trạng thái job (đang dịch, thử lại lúc nào) không có event nên vẫn phải đọc bảng job.
2. **Một context gọi port của context kia** (vd. Tracking có port `TranslationStatusReader` do adapter bọc repository của Translation, như `IssueContentReader` của ADR-0012). Hợp với ghi (worker cần text gốc), nhưng mỗi màn hình kéo thêm một port vào một context không cần nó cho nghiệp vụ.
3. **Read model ở tầng query của app, trên các context:** module `apps/app/src/queries/` (không thuộc context nào) gọi phương thức **chỉ đọc** của port từng context (`TrackingRepository`, `TranslationJobRepository`), ghép theo ID (`ContentId`, issue id), trả DTO cho HTTP. Logic suy diễn thuộc context nào thì nằm ở domain của context đó (vd. `contentTranslationStatus` ở Translation) và query chỉ gọi.

## Quyết định (đề xuất)
Chọn 3.
- `apps/app/src/queries/<màn hình>.ts`: được import port và hàm domain thuần của nhiều context; **không** ghi, không phát event, không chứa quy tắc nghiệp vụ ngoài việc ghép. Chỉ server HTTP (`apps/app/src/server`) dùng.
- Context vẫn không import nhau. Phương thức đọc thêm vào port của context là một phần API của context đó (đặt tên theo nghĩa, không lộ bảng).
- Đọc trong một `UnitOfWork.run` để các câu đọc cùng một snapshot (tránh thấy bản dịch mới nhưng job cũ giữa hai câu đọc).
- DTO của query không phải kiểu domain; HTTP trả DTO nguyên dạng.

## Hệ quả
- Màn hình mới (010, 006b, 009) thêm file query, không đụng context khác.
- Query biết hình dạng dữ liệu của nhiều context: đổi port đọc thì sửa query. Chấp nhận vì chỉ là tầng trình bày.
- Nếu sau này tách process/DB (không dự kiến), query phải đổi sang projection (lựa chọn 1).
- `context-map.md` ghi thêm ngoại lệ có kiểm soát này.
