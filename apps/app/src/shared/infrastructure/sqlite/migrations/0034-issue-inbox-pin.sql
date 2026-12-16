-- 111 (ADR-0050 "Bổ sung (111)"): bản ghi Ghim ở Inbox theo (người xem, issue) (Tracking). Không sửa migration cũ.
-- Có hàng = đang ghim, vắng = không ghim. Ghim lặp giữ pinned_at cũ; bỏ ghim xoá hàng.
-- Theo người xem, không theo GitHub login: đổi login (104) giữ ghim. Không gieo dữ liệu.
-- Khác "Pin" của 056 (neo tạm trong trang, không lưu).
CREATE TABLE issue_inbox_pin (
  viewer_id TEXT NOT NULL,                        -- người xem 'user:<id>' (ADR-0029, như issue_interest)
  issue_id TEXT NOT NULL REFERENCES issue (id),
  pinned_at TEXT NOT NULL,                        -- ISO UTC từ Clock lúc ghim mới
  PRIMARY KEY (viewer_id, issue_id)
) STRICT;
