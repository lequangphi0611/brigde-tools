-- 023 (ADR-0022): thẻ issue = repo/số/url/title của issue lấy từ lần quét board, để liệt kê backlog kể cả issue chỉ có mốc.
-- Bảng riêng: không đụng hàng issue (mốc, contents_loaded, repo/number/url), content, project_issue. Không backfill.
CREATE TABLE issue_card (
  issue_id TEXT PRIMARY KEY REFERENCES issue (id),
  repo TEXT NOT NULL,
  number INTEGER NOT NULL,
  url TEXT NOT NULL,
  title TEXT NOT NULL,
  gh_updated_at TEXT NOT NULL      -- Issue.updatedAt của lần quét gần nhất
) STRICT;
