-- 106 (ADR-0050 "Bổ sung (106)"): bản ghi Quan tâm tay theo (người xem, issue) (Tracking). Không sửa migration cũ.
-- Một hàng mỗi (người xem, issue); bấm lại ghi đè (bản ghi mới nhất là duy nhất). Vắng hàng = chưa từng bấm.
-- Theo người xem, không theo GitHub login: đổi login (104) giữ bản ghi. Không gieo dữ liệu.
CREATE TABLE issue_interest (
  viewer_id TEXT NOT NULL,                        -- người xem 'user:<id>' (ADR-0029, như issue_read_mark)
  issue_id TEXT NOT NULL REFERENCES issue (id),
  state TEXT NOT NULL CHECK (state IN ('on', 'off')), -- 'on' = Quan tâm, 'off' = Bỏ quan tâm
  at TEXT NOT NULL,                               -- ISO UTC từ Clock lúc bấm
  PRIMARY KEY (viewer_id, issue_id)
) STRICT;
