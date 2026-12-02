-- 006b: trạng thái đã đọc / chưa đọc của issue. Issue có sẵn: NULL = đã đọc.
ALTER TABLE issue ADD COLUMN unread_since TEXT;
ALTER TABLE issue ADD COLUMN last_translated_at TEXT;
CREATE INDEX issue_unread ON issue (unread_since) WHERE unread_since IS NOT NULL;
