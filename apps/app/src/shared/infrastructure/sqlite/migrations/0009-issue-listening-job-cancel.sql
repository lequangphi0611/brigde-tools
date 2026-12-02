-- 006b phần B: issue không theo dõi (NULL = theo dõi, 1 = theo dõi, 0 = không theo dõi) và yêu cầu huỷ job đang chạy.
ALTER TABLE issue ADD COLUMN listening INTEGER CHECK (listening IN (0, 1));
ALTER TABLE job ADD COLUMN cancel_requested_at TEXT;
