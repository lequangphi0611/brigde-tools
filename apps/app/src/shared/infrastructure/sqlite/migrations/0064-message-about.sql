-- 234 (ADR-0087 mục 9): việc tin nói tới, để trang vận hành biết đã báo ai. NULL = tin thường, kể cả mọi tin có từ trước. JSON vì app chỉ đọc cả
-- giá trị, không lọc theo trường bên trong; hai dạng ở `MessageAbout` (`contexts/messaging/domain/message.ts`).
ALTER TABLE member_message ADD COLUMN about TEXT CHECK (about IS NULL OR json_valid(about));
