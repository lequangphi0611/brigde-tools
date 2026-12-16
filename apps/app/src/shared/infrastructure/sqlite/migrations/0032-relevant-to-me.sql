-- 105 (ADR-0050): "Liên quan tới tôi" (Tracking). Không sửa migration cũ.

-- Tập assignee quan sát ở lần quét board (D-1), một hàng mỗi issue; ghi khi khác. Vắng hàng = chưa quan sát bằng lần quét.
-- `issue.assignees` (pha chi tiết) chỉ còn là dự phòng cho issue chưa từng được quét.
CREATE TABLE issue_assignee_set (
  issue_id TEXT NOT NULL PRIMARY KEY REFERENCES issue (id),
  logins TEXT NOT NULL,                           -- JSON mảng login như GitHub trả (tối đa 20)
  total INTEGER NOT NULL,                         -- assignees.totalCount; > số login = tập bị cắt
  observed_at TEXT NOT NULL                       -- ISO UTC từ Clock
) STRICT;

-- "Vừa được assign" (D-3): ghi lúc poll cho người xem đã khớp; khác NULL = chưa đọc; mở issue xoá. Hàng cũ: NULL.
ALTER TABLE issue_read_mark ADD COLUMN assigned_at TEXT;
CREATE INDEX issue_read_mark_assigned ON issue_read_mark (viewer_id) WHERE assigned_at IS NOT NULL;

-- Chỉ mục mention (D-4): JSON mảng khoá login được `@`; NULL = chưa lập chỉ mục (nội dung trước 105, chạy bù lúc khởi động).
ALTER TABLE content ADD COLUMN mentions TEXT;
CREATE INDEX content_mentions_pending ON content (issue_id) WHERE mentions IS NULL;
