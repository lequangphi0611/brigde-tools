-- 222 (ADR-0086): số đo vận hành, phần tốc độ và máy (context Số đo vận hành). Không gắn với người dùng, không nội dung, không địa chỉ.
-- `kind`: `request` app xử lý một route (trừ lúc chờ hệ ngoài), `external` một lần gọi hệ ngoài, `wait` chờ tới lượt.
-- `name`: đường khai báo của route, tên hệ ngoài, hoặc tên hàng chờ. `count` = 0: mới chỉ có việc còn đang chờ (`max_ms`).

-- Theo giờ, giữ 30 ngày. `hour` là đầu giờ, ISO UTC.
CREATE TABLE speed_hour (
  hour TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('request', 'external', 'wait')),
  tool TEXT NOT NULL,
  name TEXT NOT NULL,
  count INTEGER NOT NULL CHECK (count >= 0),
  failed INTEGER NOT NULL CHECK (failed >= 0),      -- hỏng (route 5xx, hệ ngoài không trả lời dùng được)
  limited INTEGER NOT NULL CHECK (limited >= 0),    -- hệ ngoài bảo gọi chậm lại
  total_ms INTEGER NOT NULL CHECK (total_ms >= 0),
  max_ms INTEGER NOT NULL CHECK (max_ms >= 0),
  over_1s INTEGER NOT NULL,                         -- số lần chậm hơn từng mốc
  over_2s INTEGER NOT NULL,
  over_3s INTEGER NOT NULL,
  over_5s INTEGER NOT NULL,
  over_10s INTEGER NOT NULL,
  PRIMARY KEY (hour, kind, tool, name)
) STRICT, WITHOUT ROWID;

-- Theo ngày VN `YYYY-MM-DD`, giữ 365 ngày. Cột như `speed_hour`.
CREATE TABLE speed_day (
  day TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('request', 'external', 'wait')),
  tool TEXT NOT NULL,
  name TEXT NOT NULL,
  count INTEGER NOT NULL CHECK (count >= 0),
  failed INTEGER NOT NULL CHECK (failed >= 0),
  limited INTEGER NOT NULL CHECK (limited >= 0),
  total_ms INTEGER NOT NULL CHECK (total_ms >= 0),
  max_ms INTEGER NOT NULL CHECK (max_ms >= 0),
  over_1s INTEGER NOT NULL,
  over_2s INTEGER NOT NULL,
  over_3s INTEGER NOT NULL,
  over_5s INTEGER NOT NULL,
  over_10s INTEGER NOT NULL,
  PRIMARY KEY (day, kind, tool, name)
) STRICT, WITHOUT ROWID;

-- Máy chạy app theo ngày VN, giữ 365 ngày. CPU, RAM là của cả máy, trừ `app_ram_peak_bytes`. Ổ đĩa và DB là số mới nhất của ngày.
CREATE TABLE machine_day (
  day TEXT PRIMARY KEY NOT NULL,
  cpu_peak_percent INTEGER,
  cpu_peak_at TEXT,
  ram_peak_bytes INTEGER NOT NULL,
  ram_total_bytes INTEGER NOT NULL,
  app_ram_peak_bytes INTEGER NOT NULL,
  disk_free_bytes INTEGER,
  disk_total_bytes INTEGER,
  db_bytes INTEGER,
  read_at TEXT NOT NULL
) STRICT, WITHOUT ROWID;

-- Job dịch chạy được từ lúc nào, để đo thời gian chờ (ISO UTC). Khác `created_at`: job lỗi được dịch lại vẫn giữ `created_at` cũ.
ALTER TABLE job ADD COLUMN waiting_since TEXT;
UPDATE job SET waiting_since = COALESCE(next_attempt_at, updated_at);
