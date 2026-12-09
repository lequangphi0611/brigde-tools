-- 029 (ADR-0030): tài khoản và phiên. Thời gian ISO UTC từ Clock.
CREATE TABLE user_account (
  id INTEGER PRIMARY KEY AUTOINCREMENT,                               -- UserId; người xem = 'user:' || id
  username TEXT NOT NULL,                                  -- username GitHub như đã gõ
  username_key TEXT NOT NULL UNIQUE,                       -- chữ thường, so trùng
  role TEXT NOT NULL CHECK (role IN ('admin', 'member')),
  password_hash TEXT NOT NULL,                             -- 'scrypt$N=…,r=…,p=…$salt$hash'
  created_at TEXT NOT NULL,
  password_changed_at TEXT NOT NULL,
  last_login_at TEXT
) STRICT;

CREATE TABLE user_session (
  token_hash TEXT PRIMARY KEY NOT NULL,                    -- sha256 hex của token, không lưu token
  user_id INTEGER NOT NULL REFERENCES user_account (id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
) STRICT;
CREATE INDEX user_session_by_user ON user_session (user_id);
