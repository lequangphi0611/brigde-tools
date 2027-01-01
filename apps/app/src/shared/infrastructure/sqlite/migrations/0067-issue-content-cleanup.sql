-- 230 (ADR-0089): dọn nội dung issue đã đóng (Tracking). Chỉ ADD COLUMN, không đổi hàng cũ: không issue nào đang ở trạng thái đã dọn.
-- contents_cleaned_at: app đã xoá phần nội dung và comment (giữ title) lúc này, ISO UTC từ Clock. NULL = còn đủ, hoặc đã được tải lại.
ALTER TABLE issue ADD COLUMN contents_cleaned_at TEXT;
-- contents_fetched_at: lần cuối có người tự tải nội dung issue này, để không dọn lại ngay thứ người ta vừa cần.
ALTER TABLE issue ADD COLUMN contents_fetched_at TEXT;
