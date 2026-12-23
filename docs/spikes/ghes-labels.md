# Spike 135a: chi phí quét khi lấy thêm label (GHES)

Nguồn: lệnh `pnpm -s github-check --labels` chạy tay trên máy công ty, người dùng gõ lại các dòng stdout. Chỉ có mã và số đếm: không tên label, owner, hostname, tên repo, nội dung. Không có dữ liệu công ty trong file này.

- Spec: `docs/features/135a-ghes-label-scan-cost/spec.md` (thiết kế, ý nghĩa từng trường). Kết quả là đầu vào GATE 1 của 135 (lọc Backlog theo label).
- Bảng trường đầy đủ: `docs/spikes/diagnose.md` mục "Kiểm adapter GitHub (005a)", phần "Label (135a)".
- Các lần đo chi phí quét trước đó: `docs/spikes/ghes-assignee-login.md` (110, assignees), `docs/spikes/sub-issues.md` (053, quan hệ cha/con).

## Câu hỏi

| | Câu hỏi | Trường trả lời |
|---|---|---|
| L1 | Thêm `labels(first: 20)` vào query quét của poller tốn thêm bao nhiêu `scanMs`? | `ratio` (cùng `scanMs`, `scanMsLabels`) |
| L2 | Bao nhiêu issue có label, có issue nào bị cắt ở 20 label không? | `labeled`, `openLabeled`, `maxLabels`, `over20` |
| L3 | Board dùng bao nhiêu label khác nhau (cỡ ô chọn label của 135)? | `distinctLabels` |

## Cách chạy (Windows, máy công ty)

1. `git pull`, `pnpm install`, `GH_HOST` đã đặt như mọi lần.
2. Board công ty (owner và số board như cấu hình app):

```
pnpm -s github-check --owner <org> --number <n> --labels
```

3. Gõ lại **hai dòng** stdout (`github-check OK …` và `github-check LABELS …`) vào mục "Lần 1" dưới đây hoặc gửi cho Claude. Không gõ lại stderr; chỉ dùng `--raw` khi có `FAIL` (tự đọc stderr, không gõ lại).

## Diễn giải cho GATE 1 của 135

Ngưỡng `ratio` ≤ 2 lấy từ ADR-0022 (chi phí quét tối đa 2 lần trước khi đổi phương án); ở đây so với query quét của poller hôm nay (đã có assignees và quan hệ cha/con).

| `ratio` | Đề xuất cho 135 |
|---|---|
| ≤ 2 | Đọc label ở pha quét (thêm vào `ProjectIssueStamp`, bổ sung ADR-0022): mỗi chu kỳ thấy label của mọi issue trên board, kể cả issue chỉ có mốc |
| > 2 | Đọc label ở pha chi tiết (`nodes(ids:)`). Cần biết label đổi có đẩy `Issue.updatedAt` không: 135 thêm bước tay kiểu `--assign-probe` trên project cá nhân trước GATE 1; issue chỉ có mốc cần lấy chi tiết một lần khi ra mắt |

Thêm cho 135: `over20` > 0 → tăng `first:` hoặc chấp nhận cắt; `distinctLabels` lớn (vài chục trở lên) → ô chọn label cần ô tìm; `pages` ≠ `pagesLabels` → bất thường, báo lại. `LABELS FAIL github:process_failed` → GHES có thể không cho đọc `labels` trên Issue: chạy lại với `--raw`, tự đọc stderr, báo lại mã.

## Lần 1

2026-12-23, user chạy trên máy công ty, gửi lại hai dòng stdout:

```
github-check OK host=GH_HOST items=295 issues=294 skipped=pr:1,draft:0,noaccess:0 closed=145 statusField=found statusSet=256 statusOptions=4 pages=3 scanMs=2590 recent=156 details=50 missing=0 detailCalls=2 comments=31 maxComments=4 commentPages=0 jaChars=39208 newerComment=0 editedComment=0 detailMs=1613
github-check LABELS OK runs=3 scanMs=3797 scanMsLabels=3866 ratio=1.02 pages=3 pagesLabels=3 issues=294 labeled=292 openLabeled=148 maxLabels=6 over20=0 distinctLabels=12
```

Diễn giải (đầu vào GATE 1 của 135):

- L1: `ratio=1.02` ≤ 2 → **đọc label ở pha quét** (thêm vào `ProjectIssueStamp`, bổ sung ADR-0022). Không cần bước tay đo label đổi có đẩy `Issue.updatedAt` (chỉ cần khi `ratio` > 2).
- L2: 292/294 issue có label, 148 issue mở có label; `maxLabels=6`, `over20=0` → `labels(first: 20)` đủ, không cắt.
- L3: `distinctLabels=12` → chip label không cần ô tìm.
- `pages` = `pagesLabels` = 3: bình thường.
