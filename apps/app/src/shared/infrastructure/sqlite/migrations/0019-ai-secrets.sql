-- 067 (ADR-0040): kho bí mật AI. Giá trị nhạy cảm chỉ lưu dạng niêm phong `v1:<keyId>:<iv>:<ct>:<tag>` (AES-256-GCM), khoá chủ nằm ngoài DB.
-- Không khoá ngoại sang user_account (context không đọc bảng của nhau). Thời gian ISO UTC từ Clock.
CREATE TABLE ai_key (
  owner TEXT PRIMARY KEY
    CHECK (owner = 'app' OR (owner GLOB 'user:[1-9]*' AND substr(owner, 6) NOT GLOB '*[^0-9]*')),   -- 'app' | 'user:<id>' (073)
  sealed_token TEXT NOT NULL,
  token_hint TEXT NOT NULL,                                  -- dạng che của token (rõ, vd sk-…abcd)
  model TEXT NOT NULL,
  auth_header TEXT NOT NULL CHECK (auth_header IN ('bearer', 'x-api-key')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by INTEGER                                         -- userId của admin (không ràng buộc)
) STRICT;

CREATE TABLE ai_base_url (
  id INTEGER PRIMARY KEY CHECK (id = 1),                     -- một giá trị toàn app
  sealed_url TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by INTEGER
) STRICT;
