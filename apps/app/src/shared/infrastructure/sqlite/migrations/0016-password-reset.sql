-- 060 (ADR-0033): cờ buộc đổi mật khẩu ở lần đăng nhập kế tiếp (đặt lại mật khẩu bằng CLI khôi phục; 033 dùng lại).
ALTER TABLE user_account ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0, 1));
