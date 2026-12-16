-- 103 (ADR-0048): read state theo người xem (Tracking). Không sửa migration cũ.
-- `issue.last_translated_at` (0008) là sự thật chung; `issue.unread_since` để nguyên, không đọc nữa sau migration này.
-- Dấu đọc: chỉ ghi khi người xem thao tác (đọc, chưa đọc, đánh dấu tất cả). Vắng hàng = { read_up_to: NULL, unread_since: NULL }.
CREATE TABLE issue_read_mark (
  viewer_id TEXT NOT NULL,                       -- người xem 'user:<id>' (ADR-0029)
  issue_id TEXT NOT NULL REFERENCES issue (id),
  read_up_to TEXT,                               -- ISO UTC; bản dịch có thời điểm ≤ mốc này là đã đọc
  unread_since TEXT,                             -- ISO UTC; khác NULL = chưa đọc (đánh dấu tay)
  PRIMARY KEY (viewer_id, issue_id)
) STRICT;
CREATE INDEX issue_read_mark_unread ON issue_read_mark (viewer_id) WHERE unread_since IS NOT NULL;

-- Mốc đọc: một hàng mỗi người xem; bản dịch có thời điểm ≤ started_at là đã đọc. Vắng hàng hoặc NULL = không có mốc.
CREATE TABLE viewer_read_start (
  viewer_id TEXT NOT NULL PRIMARY KEY,
  started_at TEXT
) STRICT;

-- Chưa đọc được tính lúc đọc từ last_translated_at: đếm cần lọc nhanh issue đã có bản dịch.
CREATE INDEX issue_last_translated ON issue (last_translated_at) WHERE last_translated_at IS NOT NULL;

-- Chép dữ liệu lúc nâng cấp (D-3). Ngoại lệ một lần của "context không đọc bảng của context khác" (ADR-0048): chỉ ở migration này.
-- Không giờ tường (không có Clock): mốc của mọi tài khoản có sẵn = bản dịch mới nhất đã có (mọi bản dịch đã có là trước mốc).
-- Không có bản dịch nào thì không ghi hàng mốc. MAX so chuỗi: last_translated_at là ISO UTC dạng toISOString() từ Clock.
INSERT INTO viewer_read_start (viewer_id, started_at)
SELECT 'user:' || u.id, m.at
FROM user_account u, (SELECT MAX(last_translated_at) AS at FROM issue) m
WHERE m.at IS NOT NULL;

-- Mọi admin có sẵn nhận state chung: issue đang chưa đọc thành dấu đọc chưa đọc của từng admin. Member có sẵn: không dấu (đã đọc hết).
INSERT INTO issue_read_mark (viewer_id, issue_id, read_up_to, unread_since)
SELECT 'user:' || u.id, i.id, NULL, i.unread_since
FROM user_account u, issue i
WHERE u.role = 'admin' AND i.unread_since IS NOT NULL;
