# Spike 110: GHES cho "liên quan tới tôi" (assignees, chi phí quét, tra login)

Nguồn: lệnh `pnpm -s github-check` (cờ `--relevance` và `--assign-probe`) chạy tay trên máy công ty, người dùng gõ lại các dòng stdout. Chỉ có mã và số đếm: không login, owner, hostname, tên repo, nội dung. Không có dữ liệu công ty trong file này.

- Spec: `docs/features/110-ghes-assignee-spike/spec.md` (thiết kế, ý nghĩa từng trường, bảng diễn giải).
- Epic: `docs/product/epics/relevant-inbox.md` mục 6.2 (A1–A4), 6.3. Kết quả là đầu vào GATE 1 của 105 (nguồn assignees) và 104 (tra login).
- Cách chạy và bảng trường đầy đủ: `docs/spikes/diagnose.md` mục "Kiểm adapter GitHub (005a)", phần "Liên quan tới tôi (110)".
- Spike polling trước đó (S0.2, cùng máy GHES 3.20.12, gh 2.94.0): `docs/spikes/projects-v2-polling.md` (Lần 4: board công ty ~23 issue mở; Lần 5: project cá nhân `ownerType: user` đọc được).

## Câu hỏi

| | Câu hỏi | Dòng trả lời |
|---|---|---|
| A1 | Assign / bỏ assign trên trang issue có đẩy `Issue.updatedAt` không? | `PROBE` (project cá nhân) |
| A2 | Thêm `assignees(first: 20)` vào lần quét board tốn thêm bao nhiêu `scanMs`? | `ASSIGNEES` trường `ratio` |
| A3 | Tra login bằng GraphQL `user(login:)` qua `gh` có phân biệt được "có" / "không có"? Hoa thường? | `LOGIN` |
| A4 | Bao nhiêu issue đang mở có assignee mà app chỉ có mốc (cận trên)? | `ASSIGNEES` trường `openAssignedOld` |

Giới hạn: A1 đo trên repo cá nhân (assign trên board công ty gửi thông báo cho đồng nghiệp), suy cho repo org trên **cùng** máy chủ GHES. `openAssignedOld` là cận trên của "issue chỉ có mốc có assignee" (issue thêm vào board sau mốc đã được lấy chi tiết một lần dù `Issue.updatedAt` cũ).

## Diễn giải cho GATE 1 của 105 (và 104)

Ngưỡng `ratio` ≤ 2 lấy từ ADR-0022 (chi phí quét tối đa 2 lần trước khi đổi phương án).

| A1 (`RESULT`) | A2 (`ratio`) | Đề xuất cho 105 |
|---|---|---|
| `assign=bumped unassign=bumped` | ≤ 2 | Đọc assignees ở pha quét (thêm vào `ProjectIssueStamp`, bổ sung ADR-0010/0022): mỗi chu kỳ thấy assign/bỏ assign của mọi issue, kể cả issue chỉ có mốc và issue đóng; A4 hết cần. Phát hiện "vừa được assign" bằng so tập assignee giữa hai lần quét |
| `bumped` cả hai | > 2 | Đọc assignees ở pha chi tiết (đã có): assign đẩy mốc nên poller lấy lại chi tiết. Issue chỉ có mốc: `openAssignedOld` nhỏ (vài chục) thì lấy chi tiết một lần cho issue `OPEN` chỉ có mốc khi ra mắt 105 (`ceil(n/25)` lần gọi); lớn thì ghi Phản biện ở GATE 1 |
| `not_bumped` hoặc `mixed` (ít nhất một bước) | ≤ 2 | Bắt buộc đọc ở pha quét (pha chi tiết không biết khi nào assignee đổi) |
| `not_bumped` / `mixed` | > 2 | Không phương án nào ở trên đủ: xét query riêng chỉ `assignees` cho issue `OPEN` qua `nodes(ids:)` mỗi chu kỳ, hoặc chu kỳ thưa hơn; đưa về `/roadmap replan` trước GATE 1 của 105 |
| `no_change` sau hai lần | bất kỳ | Chưa kết luận được A1: không mở GATE 1 của 105, báo user |

Thêm cho 105: `over20` > 0 → tăng `first:` hoặc chấp nhận cắt (ghi ở spec 105). `pages` ≠ `pagesAssignees` → bất thường, báo lại.

| A3 (dòng `LOGIN`) | Đề xuất cho 104 |
|---|---|
| `self=OK missing=NOT_FOUND` | Tra login bằng GraphQL `user(login:)` qua `gh` (cùng runner, phân loại bằng `errorTypes`): khớp = `OK`, không có = `NOT_FOUND`, còn lại = "không kiểm được" |
| `missing=NULL` | Như trên, nhưng "không có" gồm cả `NULL` |
| `self` hoặc `missing` = `ERR:<…>` | GraphQL `user(login:)` không dùng được với token hiện có: 104 xét REST `users/<login>` (cần thêm đường gọi `gh api <path>` vào runner và fake gh) |
| `selfUpper=OK` | GHES tra không phân biệt hoa thường; `selfUpperCanonical=yes` → 104 lưu/hiện login theo bản GHES trả về và so assignee không phân biệt hoa thường. `selfUpper=NOT_FOUND` → 104 phải so đúng hoa thường người dùng gõ |
| `ownerAsUser=NOT_FOUND` (board org) | Login của org không bị coi là khớp. `OK` → 104 phải chặn thêm (kiểm kiểu chủ sở hữu) |

`mineOpen` không quyết định gì; ghi lại làm mốc cho A6 (epic mục 3.1).

## Lần 1 (chờ user)

Máy công ty (Windows, PowerShell, ở thư mục repo). Chuẩn bị: `git pull`, `pnpm install`, `GH_HOST` đã đặt như mọi lần.

**Bước 1: board công ty** (owner org và số board như cấu hình app). `<d>` = số ngày kể từ lần đầu app theo dõi board (ngày của dòng `[poll] BASELINE` đầu tiên trong log, hoặc ngày thêm project); không biết thì `30`.

```
pnpm -s github-check --owner <org> --number <n> --days <d> --relevance
```

Gõ lại **ba dòng** stdout (`github-check OK …`, `github-check ASSIGNEES …`, `github-check LOGIN …`). Lệnh quét board 1 + 2×3 lần nên chạy lâu hơn `github-check` thường vài giây.

**Bước 2: project cá nhân** (project `ownerType: user` đã dùng ở Lần 5 của spike polling; cần ít nhất một issue đang mở trong repo của chính bạn nằm trên project đó).

```
pnpm -s github-check --owner <login của bạn> --owner-type user --number <n> --assign-probe
```

Lệnh in hai dòng hướng dẫn (stderr): (1) trên trang issue, assign **chính bạn** vào **một** issue đang mở của project, rồi nhấn Enter; (2) bỏ assign vừa làm, rồi nhấn Enter. Gõ lại **ba dòng** `github-check PROBE …`. Có `no_change` thì làm lại bước 2 một lần, chờ vài giây sau khi assign/bỏ assign rồi mới nhấn Enter.

Nếu nhấn Enter mà lệnh không chạy tiếp (phím không đi qua `pnpm -s`), Ctrl+C rồi chạy thẳng:

```
pnpm exec tsx apps/app/src/tools/translator/cli/github-check/main.ts --owner <login của bạn> --owner-type user --number <n> --assign-probe
```

và ghi lại là đã phải dùng lối này.

Lưu ý:
- Không gõ lại gì từ stderr (hướng dẫn, cảnh báo của Node).
- Không dùng `--raw` trừ khi có `FAIL` hoặc `ERR:`; khi đó tự đọc stderr, không gõ lại, chỉ gửi mã.
- `github-check FAIL probe_needs_user_project` ở bước 2 = thiếu `--owner-type user` (lệnh từ chối chạy bước tay trên board org).

Kết quả: (chưa có)
