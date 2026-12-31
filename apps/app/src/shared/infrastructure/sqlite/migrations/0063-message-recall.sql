-- 233 (ADR-0087 mục 8): admin thu hồi tin đã gửi. NULL = chưa thu hồi; hai cột luôn đi cùng nhau. Tin và người nhận giữ nguyên để admin
-- xem lại ai đã đọc. `recalled_at` là ISO UTC từ Clock; `recalled_by` là id tài khoản, không khoá ngoại (khác context, như `sent_by`).
ALTER TABLE member_message ADD COLUMN recalled_at TEXT;
ALTER TABLE member_message ADD COLUMN recalled_by INTEGER CHECK ((recalled_by IS NULL) = (recalled_at IS NULL) AND (recalled_by IS NULL OR recalled_by > 0));
