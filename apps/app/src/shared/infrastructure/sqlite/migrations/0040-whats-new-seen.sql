-- 125 (ADR-0059 mục 10): Dấu đã xem Có gì mới (context Có gì mới). Một dấu mỗi (tài khoản, đợt); đánh dấu chỉ tiến (không "bỏ đã xem").
-- `batch_id` = id Đợt phát hành (`YYYY-MM-DD-<slug>`, tên file trong apps/app/whats-new). Không cột thời gian (không hành vi nào cần
-- "xem lúc nào"; không giữ dữ liệu "ai xem lúc nào"). Không khoá ngoại sang user_account (khác context, như 0021). Không gieo dữ liệu.
-- Dấu của đợt không còn trong danh sách đợt được giữ nguyên (vô hại; đợt quay lại thì dấu còn hiệu lực).
CREATE TABLE whats_new_seen (
  user_id INTEGER NOT NULL CHECK (user_id > 0),
  batch_id TEXT NOT NULL,
  PRIMARY KEY (user_id, batch_id)
) STRICT, WITHOUT ROWID;
