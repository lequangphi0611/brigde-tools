-- 058 (ADR-0032): link mời. Quyền mẫu bất biến, lưu JSON đã chuẩn hoá bằng checkInviteTemplate.
-- Token lưu rõ (admin sao chép lại được khi link đang mời). Thời gian ISO UTC từ Clock.
CREATE TABLE invite_link (
  id INTEGER PRIMARY KEY AUTOINCREMENT,                      -- InviteId, không dùng lại
  token TEXT NOT NULL UNIQUE,                                -- 32 byte base64url
  grants TEXT NOT NULL,                                      -- JSON [{ "tool": "translator", "projects": ["org:fake/1"] }]
  created_by INTEGER NOT NULL REFERENCES user_account (id),
  created_at TEXT NOT NULL,
  expires_at TEXT,                                           -- NULL = không hạn
  stopped_at TEXT,                                           -- NULL = chưa dừng
  stopped_by INTEGER REFERENCES user_account (id),
  CHECK ((stopped_at IS NULL) = (stopped_by IS NULL))
) STRICT;
