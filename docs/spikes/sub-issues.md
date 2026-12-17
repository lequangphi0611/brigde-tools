# Spike 053: sub-issue trên GHES (Sub-issues gốc, tracked issues, tasklist trong body)

Nguồn: lệnh `pnpm -s github-check` (cờ `--sub-issues` và `--sub-issue-probe`) chạy tay trên máy công ty, người dùng gõ lại các dòng stdout. Chỉ có mã và số đếm: không title, body, tên repo, owner, login, hostname, URL, số issue. Không có dữ liệu công ty trong file này.

- Spec: `docs/features/053-sub-issue-spike/spec.md` (thiết kế, ý nghĩa từng trường, bảng diễn giải).
- Epic: `docs/product/epics/member-self-serve.md` mục 6 "M0 song song + M5". **053 xong khi** chọn được nguồn (gốc / tasklist / cả hai) và chỗ đọc (quét / chi tiết) cho 054a; không nguồn nào có dữ liệu → bỏ 054a–b.
- Bảng trường đầy đủ: `docs/spikes/diagnose.md` mục "Kiểm adapter GitHub (005a)", phần "Sub-issue (053)".
- Tiền lệ cùng cách làm: `docs/spikes/ghes-assignee-login.md` (spike 110).

## Câu hỏi

| | Câu hỏi | Dòng trả lời |
|---|---|---|
| S1 | GHES 3.20 có Sub-issues gốc (`subIssues`, `parent`, `subIssuesSummary` trên `Issue`) không? Còn tracked issues (`trackedIssues`, `trackedInIssues`) không? | `SUBISSUES SCHEMA` (introspection, gồm field deprecated) |
| S2 | Board công ty có dùng Sub-issues gốc không, cỡ bao nhiêu (cha, con, con ngoài board / ngoài repo / không đọc được, nhiều con nhất, cây nhiều tầng)? | `SUBISSUES NATIVE` |
| S3 | Board có dùng tracked issues không? | `SUBISSUES TRACKED` |
| S4 | Body có tasklist trỏ tới issue khác không (`- [ ] #số`, `owner/repo#số`, URL issue), trùng sub-issue gốc bao nhiêu? | `SUBISSUES TASKLIST` |
| S5 | Quét board kèm quan hệ tốn thêm bao nhiêu so với quét của poller? | `SUBISSUES COST` (`ratio`) |
| S6 | Thêm / bỏ một sub-issue có đẩy `Issue.updatedAt` của cha và của con không? | `SUBPROBE` (project cá nhân) |

Giới hạn:
- S6 đo trên project và repo **cá nhân** (thêm sub-issue trên issue công ty gửi thông báo và để lại vết), suy cho repo org trên cùng máy chủ GHES.
- `refOffBoard` của tasklist gồm cả tham chiếu tới issue không tồn tại (lệnh không tra từng tham chiếu).
- Nếu Sub-issues trên GHES 3.20 cần header tính năng GraphQL thì introspection có thể báo `subIssues=no` dù giao diện web có nút sub-issue. Gặp trường hợp này thì ghi lại (spec 053, Phản biện 7).
- Không đo: đóng / mở một con có đẩy mốc của cha không; sub-issue qua field "Parent issue" của board.

## Diễn giải cho 054a

Nguồn (dòng `NATIVE`, `TRACKED`, `TASKLIST` trên board công ty):

| Kết quả | Nguồn cho 054a |
|---|---|
| `NATIVE parents` > 0, `TASKLIST parents` = 0 | Gốc |
| `NATIVE` là `ERR:field_missing` hoặc `parents=0`, `TASKLIST parents` > 0 | Tasklist (nếu `TRACKED parents` > 0: đọc quan hệ tracked bằng GraphQL thay vì tự parse body là lựa chọn ở GATE 1 của 054a) |
| Cả hai > 0 | Cả hai, ưu tiên gốc (epic mục 12 câu 8). `alsoNative` gần bằng `refs` → tasklist chỉ lặp lại gốc, chọn gốc |
| Cả hai = 0 (và `TRACKED` không có hoặc = 0) | Không: theo epic bỏ 054a–b; báo user trước khi bỏ (board có thể chưa dùng sub-issue dù GHES có) |

Chỗ đọc:

| Nguồn | Điều kiện | Chỗ đọc |
|---|---|---|
| Gốc | `SUBPROBE RESULT add=bumped remove=bumped childAdd=bumped childRemove=bumped` | **Chi tiết** đủ (thêm/bỏ con đẩy mốc cả cha lẫn con nên poller lấy lại chi tiết). Quét cũng được nếu `ratio` ≤ 2 (ngưỡng ADR-0022) |
| Gốc | Vế cha (`add` hoặc `remove`) là `not_bumped` hoặc `mixed`, `ratio` ≤ 2 | **Quét** (bắt buộc) |
| Gốc | Vế cha `not_bumped`/`mixed`, `ratio` > 2 | Không phương án nào đủ: query nhẹ riêng (chỉ `subIssuesSummary`) hoặc chu kỳ thưa; `/roadmap replan` trước GATE 1 của 054a |
| Gốc | Chỉ vế con (`childAdd`/`childRemove`) không đẩy mốc | Danh sách con đọc ở cha (chi tiết); link "cha" của con lấy ngược từ cha trên board; cha ngoài board (`parentOffBoard` > 0) cần đọc `parent` ở quét |
| Gốc | `no_change` sau hai lần chạy bước 2 | Chưa kết luận: không mở GATE 1 của 054a, báo user |
| Tasklist | (luôn) | **Chi tiết**: body đã có ở pha chi tiết; sửa body là sửa issue nên đẩy `Issue.updatedAt` |

Thêm cho 054a: `truncated` > 0 hoặc `maxChildren` > 50 → tăng `first:` hoặc phân trang; `childOffBoard`/`refOffBoard` > 0 → thẻ con ngoài board của 054b có việc làm; `childOtherRepo`/`refOtherRepo` > 0 → read model lưu repo của con; `childNoAccess` > 0 → quyết định cách hiện con không đọc được; `nested` > 0 → panel đi nhiều tầng; `summaryMismatch` > 0 hoặc `pages` ≠ `pagesRel` → bất thường, báo lại.

## Lần 1 (user chạy 2026-12-17, máy công ty)

Máy công ty (Windows, PowerShell, ở thư mục repo).

**Chuẩn bị** (như mọi lần chạy `github-check`):

```powershell
git pull
pnpm install
$env:GH_HOST = "<host GHES>"
```

`gh` đã đăng nhập GHES với scope `read:project` (đã kiểm ở spike trước; thiếu thì lệnh in `github-check FAIL github:scope_missing`).

**Bước 1: board công ty** (không tương tác, chỉ đọc). Mở board trên trình duyệt, copy nguyên URL ở thanh địa chỉ (dạng `https://<host>/orgs/<org>/projects/<số>`, có `/views/<k>` hay `?…` phía sau cũng được). Đặt URL trong **ngoặc kép** (PowerShell hiểu sai `&` nếu URL có query):

```powershell
pnpm -s github-check --sub-issues "<URL board>"
```

Lệnh quét board khoảng 3 + 2×3 lần nên lâu hơn `github-check` thường vài chục giây. Output mẫu (số minh hoạ):

```
github-check SUBISSUES SCHEMA subIssues=yes parent=yes subIssuesSummary=yes trackedIssues=deprecated trackedInIssues=deprecated addSubIssue=yes
github-check SUBISSUES NATIVE OK issues=278 parents=12 children=40 listed=40 childOnBoard=35 childOffBoard=4 childNoAccess=1 childOtherRepo=2 withParent=36 parentOffBoard=1 nested=2 maxChildren=9 truncated=0 summaryMismatch=0 errPages=0
github-check SUBISSUES TRACKED OK issues=278 parents=0 refs=0 listed=0 refOnBoard=0 refOffBoard=0 refNoAccess=0 refOtherRepo=0 trackedIn=0 maxRefs=0 truncated=0 errPages=0
github-check SUBISSUES TASKLIST OK issues=278 parents=3 refs=10 refOnBoard=8 refOffBoard=2 refOtherRepo=1 viaHash=5 viaRepoHash=1 viaUrl=4 checked=3 maxRefs=5 tasklistBlocks=0 alsoNative=2 bodyMs=2300 pages=3
github-check SUBISSUES COST OK rel=native runs=3 scanMs=1870 scanMsRel=2100 ratio=1.12 pages=3 pagesRel=3
```

GHES không có Sub-issues lẫn tracked issues thì sẽ là:

```
github-check SUBISSUES SCHEMA subIssues=no parent=no subIssuesSummary=no trackedIssues=no trackedInIssues=no addSubIssue=no
github-check SUBISSUES NATIVE ERR:field_missing
github-check SUBISSUES TRACKED ERR:field_missing
github-check SUBISSUES TASKLIST OK issues=278 parents=3 refs=10 … alsoNative=- bodyMs=2300 pages=3
github-check SUBISSUES COST SKIP no_graph_source
```

**Gõ lại đúng năm dòng** bắt đầu bằng `github-check SUBISSUES` (hoặc một dòng `github-check FAIL …` nếu lệnh dừng sớm).

**Bước 2: project cá nhân** (có bước tay). Chỉ chạy khi dòng `SCHEMA` ở bước 1 có `subIssues=yes` (hoặc `deprecated`) và `parent=yes`; không thì lệnh chỉ in `github-check SUBPROBE SKIP native=ERR:field_missing`, gõ lại dòng đó là xong.

Cần: một project của **chính bạn** (URL `https://<host>/users/<login của bạn>/projects/<số>`, như project đã dùng ở spike 110) có ít nhất **hai issue đang mở** trong repo của bạn, chưa là sub-issue của nhau.

```powershell
pnpm -s github-check --sub-issue-probe "<URL project cá nhân>"
```

Lệnh in hai dòng hướng dẫn (stderr) và chờ Enter:
1. Trên trang issue thứ nhất, thêm issue thứ hai làm sub-issue (trên github.com là nút "Create sub-issue" → "Add existing issue"; chữ trên GHES 3.20 có thể khác), rồi nhấn Enter.
2. Gỡ quan hệ vừa thêm (trên github.com: menu "…" của dòng sub-issue → "Remove sub-issue"; issue con vẫn giữ), rồi nhấn Enter.

Output mẫu:

```
github-check SUBPROBE step=add issues=4 parentChanged=1 bumped=1 notBumped=0 childChanged=1 childBumped=1 childNotBumped=0 bumpedOther=0
github-check SUBPROBE step=remove issues=4 parentChanged=1 bumped=1 notBumped=0 childChanged=1 childBumped=1 childNotBumped=0 bumpedOther=0
github-check SUBPROBE RESULT add=bumped remove=bumped childAdd=bumped childRemove=bumped
```

**Gõ lại đúng ba dòng** bắt đầu bằng `github-check SUBPROBE`. Có `no_change` thì chạy lại bước 2 một lần, đợi vài giây sau khi thêm/gỡ rồi mới nhấn Enter, và gõ lại cả hai lần.

Nếu nhấn Enter mà lệnh không chạy tiếp (phím không đi qua `pnpm -s`), Ctrl+C rồi chạy thẳng, và ghi lại là đã phải dùng lối này:

```powershell
pnpm exec tsx apps/app/src/tools/translator/cli/github-check/main.ts --sub-issue-probe "<URL project cá nhân>"
```

Lưu ý:
- Không gõ lại gì từ stderr (hướng dẫn, cảnh báo của Node).
- Có `FAIL` (vd `github-check SUBISSUES NATIVE FAIL github:process_failed`): chạy lại cùng lệnh thêm `--raw` để **tự đọc** stderr gốc của `gh` (có thể có hostname/owner); chỉ gửi lại mã, không dán stderr.
- `github-check FAIL project_url:wrong_host` = host trong URL khác `GH_HOST`; `project_url:not_project_url` = không phải URL project (vd URL issue hay repo); `probe_needs_user_project` = bước 2 nhận URL `/orgs/…`.

Kết quả (bước 1, board công ty; user gửi 2026-12-17 02:38Z, gõ lại nguyên văn):

```
github-check SUBISSUES SCHEMA subIssues=yes parent=yes subIssuesSummary=yes trackedIssues=no trackedInIssues=no addSubIssue=yes
github-check SUBISSUES NATIVE OK issues=216 parents=34 children=207 listed=202 childOnBoard=195 childOffBoard=7 childNoAccess=0 childOtherRepo=0 withParent=200 parentOffBoard=0 nested=26 maxChildren=55 truncated=1 summaryMismatch=0 errPages=0
github-check SUBISSUES TRACKED ERR:field_missing
github-check SUBISSUES TASKLIST OK issues=216 parents=17 refs=18 refOnBoard=17 refOffBoard=1 refOtherRepo=0 viaHash=18 viaRepoHash=0 viaUrl=0 checked=0 maxRefs=2 tasklistBlocks=0 alsoNative=0 bodyMs=3722 pages=3
github-check SUBISSUES COST OK rel=native runs=3 scanMs=2191 scanMsRel=2727 ratio=1.24 pages=3 pagesRel=3
```

Bước 2 (`--sub-issue-probe`): user chưa chạy. Không cần cho quyết định dưới đây, vì `ratio` ≤ 2 nên chỗ đọc **Quét** đúng với mọi kết quả của bước 2 (bảng "Chỗ đọc" dòng 1 và 2).

### Kết luận cho 054a (orchestrator, 2026-12-17)

- **Nguồn: Sub-issues gốc.** GHES có `subIssues`/`parent`/`subIssuesSummary`; board dùng thật (34 cha, 207 con, 200 issue có cha). Tracked issues không có (`ERR:field_missing`).
- **Tasklist không dùng làm quan hệ.** `TASKLIST parents=17` nhưng `tasklistBlocks=0`, `checked=0` và cả 18 ref là `#số` trong body (`viaHash=18`), `alsoNative=0`: đây là nhắc tên issue trong body chứ không phải danh sách việc con. Theo bảng "Nguồn" ("cả hai > 0, ưu tiên gốc", epic mục 12 câu 8), 054a chỉ đọc gốc; nếu muốn hiện các nhắc `#số` thì là story khác.
- **Chỗ đọc: Quét** (đọc quan hệ trong lần quét board của poller). `ratio=1.24` (2,2 s → 2,7 s cho 3 trang), dưới ngưỡng 2 của ADR-0022; số trang không đổi (`pages=pagesRel=3`).
- **Phân trang con:** `maxChildren=55`, `truncated=1` → một cha có hơn 50 con; 054a phải phân trang `subIssues` (hoặc đọc thêm ở pha chi tiết cho cha bị cắt), không chỉ `first: 50`.
- **Nhiều tầng:** `nested=26` → panel 054b đi nhiều tầng (con có con).
- **Con ngoài board:** `childOffBoard=7` → thẻ con ngoài board của 054b có việc làm. `childNoAccess=0`, `childOtherRepo=0`, `parentOffBoard=0`: chưa gặp con không đọc được, con khác repo hay cha ngoài board trên board này (vẫn phải xử lý, nhưng không cần tối ưu).
- **Bất thường:** không (`summaryMismatch=0`, `errPages=0`).
