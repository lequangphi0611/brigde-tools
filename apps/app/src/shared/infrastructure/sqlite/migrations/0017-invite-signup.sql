-- 059 (ADR-0034): tài khoản tạo qua link mời nào (link nguồn). Một tài khoản tối đa một link nguồn.
-- Bảng riêng (không thêm cột vào user_account) để tránh vòng khoá ngoại với invite_link.created_by.
CREATE TABLE invite_signup (
  user_id INTEGER PRIMARY KEY REFERENCES user_account (id),
  invite_id INTEGER NOT NULL REFERENCES invite_link (id),
  created_at TEXT NOT NULL                                   -- ISO UTC từ Clock
) STRICT;
CREATE INDEX invite_signup_by_invite ON invite_signup (invite_id);
