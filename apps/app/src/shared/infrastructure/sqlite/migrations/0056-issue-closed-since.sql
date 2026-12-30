-- 229 (ADR-0021 "Bổ sung 229"): "Đóng từ lúc" của issue (Tracking), để 230 biết issue đã đóng bao lâu. Chỉ ADD COLUMN.
-- ISO UTC từ Clock: lần đầu app thấy issue đóng hiệu lực mà từ đó chưa thấy mở lại. NULL = đang mở.
-- KHÔNG UPDATE: issue đã đóng từ trước được đặt mốc lúc app khởi động (`StartClosedSince`), vì thời gian phải lấy từ Clock.
ALTER TABLE issue ADD COLUMN closed_since TEXT;
