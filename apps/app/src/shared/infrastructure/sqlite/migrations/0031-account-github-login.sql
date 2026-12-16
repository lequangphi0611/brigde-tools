-- 104 (ADR-0049): GitHub login của tài khoản (Identity & Access). Không sửa migration cũ.
-- NULL = dùng username (login hiệu lực = github_login ?? username).
ALTER TABLE user_account ADD COLUMN github_login TEXT;

-- Kết quả tra GitHub login: một hàng mỗi tài khoản; chỉ có hiệu lực khi login_key = login hiệu lực hiện tại (chữ thường).
CREATE TABLE github_login_check (
  user_id INTEGER PRIMARY KEY REFERENCES user_account (id),
  login_key TEXT NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('matched', 'not_found', 'unchecked')),
  github_login TEXT,                              -- login GitHub trả về (chỉ matched)
  reason TEXT,                                    -- mã lỗi (chỉ unchecked)
  checked_at TEXT NOT NULL                        -- ISO UTC từ Clock
) STRICT;
