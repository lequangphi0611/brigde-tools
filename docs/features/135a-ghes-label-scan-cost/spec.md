# 135a — Lệnh đo thời gian quét khi lấy thêm label

- Trạng thái: done
- Tool: translator (lệnh CLI `github-check`, `apps/app/src/tools/translator/cli/github-check/`)
- Context: Tracking (adapter `GhCliGateway` + `fake-gh.mjs`; **không** đổi port `GitHubGateway`, `FakeGitHub`, contract test, poller)
- Cần UI: không

> **Nguồn:** dòng 135a của `docs/product/roadmap.md` (tách từ 135, user duyệt 2026-12-23), chiến dịch `daily-quick-wins` mục 1. Cùng cách làm của 110 và 053: mở rộng `github-check`, phương thức ngoài port của `GhCliGateway`, chỉ in mã và số đếm; user chạy tay trên GHES rồi gõ lại. **Tên label là dữ liệu công ty: không in ra** (stdout, stderr không `--raw`, log).

## User story
Là người phân tích story 135 (lọc Backlog theo label), tôi muốn chạy trên máy công ty một lệnh chỉ in mã và số để biết thêm `labels` vào query quét của poller tốn thêm bao nhiêu `scanMs`, bao nhiêu issue có label và có bao nhiêu label khác nhau, để chọn cách lấy label ở 135 mà không mang dữ liệu công ty ra ngoài.

## Phản biện story (analyst)
1. **Mốc so phải là query quét của poller hôm nay**, không phải query trần của dòng `OK`: poller (`poll-cycle.ts`) quét với `assignees: true, relations: true` (105, 054a). 135 thêm label vào đúng query đó, nên lệnh so "query của poller" với "query của poller + `labels`". Cả hai lần quét đều đọc trang con của Sub-issues như poller, để số đo gần chi phí thật của một chu kỳ.
2. **Giữ spike nhỏ (S):** không đổi port `GitHubGateway`, `ProjectIssueStamp`, `FakeGitHub`, contract test hay poller; quyết định đưa label vào port thuộc 135 sau khi có số. Phần mới chỉ nằm trên `GhCliGateway` (phương thức ngoài port), `fake-gh.mjs`, fixture (trường tuỳ chọn chỉ fake gh đọc) và lệnh `github-check`.
3. **Query quét của poller giữ nguyên từng byte** (test 054a/110 hiện có vẫn khoá). Query đo dùng `operationName` riêng `LabelScan` để log và fake phân biệt được, như `SubIssueScan` của 053.
4. **Chưa đo được label đổi có đẩy `Issue.updatedAt` không.** Chỉ cần khi `ratio` vượt ngưỡng và 135 phải lấy label ở pha chi tiết; khi đó 135 thêm một bước tay kiểu `--assign-probe` (ghi ở bảng diễn giải), không làm trước ở đây.
5. `first: 20` cho label mỗi issue (cùng cỡ với assignees của 110); `over20` cho biết có issue bị cắt không.

## Thiết kế

### Cờ mới của `github-check`

```
pnpm -s github-check --owner <org|user> --number <n> [--owner-type user] [--status-field <tên>] [--days <1-30>] [--max-details <1-200>] [--raw] --labels [--repeat <1-5>]
```

- `--labels` (không tương tác; chạy trên **board công ty**): chạy như cũ (dòng `github-check OK …` không đổi), rồi thêm dòng `LABELS`.
- `--repeat <1-5>` (mặc định 3): hợp lệ kèm `--relevance` hoặc `--labels`.
- `--labels` cùng `--relevance`, `--assign-probe`, `--sub-issues` hoặc `--sub-issue-probe` → `github-check FAIL usage` (exit 2).

### Adapter (chỉ `GhCliGateway`, ngoài port)

- Query `LabelScan` = query quét của poller (`scanQuery(…, { withAssignees: true, withRelations: true })`) đổi tên operation thành `LabelScan` và thêm vào nhánh `... on Issue`, ngay sau đoạn assignees, đoạn ` labels(first: 20) { totalCount nodes { name } }`. Biến, phân trang, đọc trang con Sub-issues như poller.
- `scanProjectWithLabels(project, { statusField })` → `ProjectScan` cộng bảng `nodeId → { names, total }`. Tên label chỉ ở trong bộ nhớ của process.

### `fake-gh.mjs` và fixture

- `GitHubFixture.labels?`: nodeId → tên label (chỉ `fake-gh.mjs` đọc; mặc định rỗng).
- `LabelScan` (operation mới) chạy như `ScanProject`; query có `labels(` → mỗi Issue thêm `labels { totalCount nodes { name } }` (nodes tối đa 20).
- Chế độ mới `labels-unsupported`: query có `labels(` → stderr `Field 'labels' doesn't exist on type 'Issue'`, exit 1; query khác chạy bình thường.

### Dòng output (stdout; chỉ mã và số)

```
github-check OK host=GH_HOST items=286 issues=278 … detailMs=2900
github-check LABELS OK runs=3 scanMs=2100 scanMsLabels=2300 ratio=1.10 pages=3 pagesLabels=3 issues=278 labeled=190 openLabeled=21 maxLabels=4 over20=0 distinctLabels=17
```

| Trường | Ý nghĩa |
|---|---|
| `runs` | `--repeat`: số lần quét mỗi biến thể, xen kẽ (query của poller, có label, …) |
| `scanMs`, `scanMsLabels` | Trung vị thời gian quét toàn board bằng query của poller / query của poller + `labels` (ms, số nguyên) |
| `ratio` | `scanMsLabels / scanMs`, 2 chữ số thập phân; `-` nếu `scanMs` = 0 |
| `pages`, `pagesLabels` | Số trang của lần quét cuối mỗi biến thể (phải bằng nhau) |
| `issues` | Số Issue trên board (lần quét có label cuối) |
| `labeled`, `openLabeled` | Issue có ≥ 1 label (mọi trạng thái); Issue `OPEN` có ≥ 1 label |
| `maxLabels` | Nhiều label nhất trên một issue (`totalCount`) |
| `over20` | Số issue có `totalCount` > 20 (bị cắt bởi `first: 20`) |
| `distinctLabels` | Số tên label khác nhau trên board (so đúng chuỗi, trong 20 label đầu mỗi issue) |

Lỗi: lần quét đo lỗi → `github-check LABELS FAIL github:<reason>`, exit 1 (dòng `OK` đã in vẫn giữ). Dòng `OK` đầu lỗi thì như hiện tại: `github-check FAIL github:<reason>`, exit 1, không chạy dòng `LABELS`.

### Bước tay của user (Windows, máy công ty)

1. `git pull`, `pnpm install`, `GH_HOST` đã đặt như mọi lần.
2. Board công ty (owner và số board như cấu hình app): `pnpm -s github-check --owner <org> --number <n> --labels`
3. Gõ lại **hai dòng** stdout vào `docs/spikes/ghes-labels.md` mục "Lần 1" (hoặc gửi cho Claude). Không gõ lại stderr; `--raw` chỉ khi có `FAIL` (tự đọc, không gõ lại).

### Diễn giải cho 135

Ngưỡng `ratio` ≤ 2 lấy từ ADR-0022 (chi phí quét tối đa 2 lần trước khi đổi phương án); ở đây so với query của poller hôm nay.

| `ratio` | Đề xuất cho 135 |
|---|---|
| ≤ 2 | **Đọc label ở pha quét** (thêm vào `ProjectIssueStamp`, bổ sung ADR-0022): mỗi chu kỳ thấy label của mọi issue trên board, kể cả issue chỉ có mốc |
| > 2 | Đọc label ở **pha chi tiết** (`nodes(ids:)`), cần biết label đổi có đẩy `Issue.updatedAt` không: 135 thêm bước tay kiểu `--assign-probe` trên project cá nhân trước GATE 1; issue chỉ có mốc cần lấy chi tiết một lần khi ra mắt |

Thêm cho 135: `over20` > 0 → tăng `first:` hoặc chấp nhận cắt; `distinctLabels` lớn (vài chục trở lên) → ô chọn label cần ô tìm; `pages` ≠ `pagesLabels` → bất thường, báo lại.

## Acceptance criteria
Không có UI: mọi scenario khoá bằng unit test (Vitest, fake gh mức process).

```gherkin
Scenario: AC-1 không có --labels thì không đổi gì
  Given lệnh chạy không có cờ --labels
  Then stdout chỉ có dòng OK như trước, không lần gọi nào là LabelScan, không query nào có "labels("

Scenario: AC-2 dòng LABELS với số đếm đúng
  Given board có issue mở và đóng, có và không có label, một issue có 21 label
  When chạy với --labels --repeat 2
  Then stdout có hai dòng: OK rồi "github-check LABELS OK runs=2 …" với labeled, openLabeled, maxLabels, over20, distinctLabels đúng
  And các lần quét là: 1 ScanProject của dòng OK, rồi xen kẽ ScanProject của poller và LabelScan (2 lần mỗi loại); exit 0

Scenario: AC-3 query đo đúng query của poller cộng labels
  When gateway quét bằng scanProjectWithLabels
  Then operationName là LabelScan, query bằng query quét của poller (assignees + quan hệ) đổi tên operation và thêm " labels(first: 20) { totalCount nodes { name } }" sau assignees; biến như ScanProject
  And lần quét đối chứng của --labels gửi đúng query của poller (assignees: true, relations: true)

Scenario: AC-4 lỗi ở lần quét đo
  Given GHES không có field labels (labels-unsupported)
  When chạy với --labels
  Then dòng OK vẫn in, dòng sau là "github-check LABELS FAIL github:<reason>", exit 1
  And lỗi auth thì chỉ một dòng "github-check FAIL github:not_authenticated", exit 1

Scenario: AC-5 kết hợp cờ sai
  When --labels đi cùng --relevance, --assign-probe hoặc --sub-issues; hoặc --repeat không có --relevance/--labels
  Then "github-check FAIL usage", exit 2, không gọi gh

Scenario: AC-6 không rò dữ liệu công ty
  Given tên label, owner, repo, title có chuỗi đánh dấu
  When chạy --labels ở chế độ ok và các chế độ lỗi (không --raw)
  Then stdout và stderr không chứa chuỗi đánh dấu
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts |
| AC-2 | unit | apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts |
| AC-3 | unit | apps/app/src/tools/translator/contexts/tracking/infrastructure/gh-cli/gh-cli-gateway.test.ts, run-github-check.test.ts |
| AC-4 | unit | apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts |
| AC-5 | unit | apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts |
| AC-6 | unit | apps/app/src/tools/translator/cli/github-check/run-github-check.test.ts |

## Tác động domain
- Thuật ngữ mới: không (label là thuật ngữ GitHub, chỉ ở adapter và lệnh CLI).
- Aggregate / invariant / event thay đổi: không.
- Port mới hoặc đổi: không (phương thức ngoài port của `GhCliGateway`, khai báo trong `CheckGateway`).
- ADR cần viết: không. Quyết định nguồn label thuộc 135 (bổ sung ADR-0022 nếu đọc ở pha quét).

## Ngoài phạm vi
- Lưu label, lọc Backlog theo label, nhớ bộ lọc (135).
- Bước tay đo label đổi có đẩy `Issue.updatedAt` không (chỉ cần khi `ratio` > 2, làm ở 135).

## Câu hỏi mở
- (không còn; chiến dịch uỷ toàn bộ, các điểm tự chốt ghi ở "Cần user xác nhận cuối chiến dịch")

## Kế hoạch implement
1. `fake-gh.mjs`: operation `LabelScan`, trường `labels` khi query có `labels(`, chế độ `labels-unsupported`; fixture `labels?`.
2. `GhCliGateway.scanProjectWithLabels` + test query (AC-3).
3. `github-check --labels`: parse cờ, dòng `LABELS`, hàm thuần đếm; test AC-1, 2, 4, 5, 6.
4. Docs: hướng dẫn tool translator (lệnh riêng), `docs/spikes/diagnose.md`, `docs/spikes/ghes-labels.md` (khung "Lần 1"), roadmap ✅.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-22 23:30 UTC | Orchestrator tự phân tích (agent `analyst` chưa đăng ký trong phiên cloud); uỷ toàn bộ theo chiến dịch → spec approved. 1b: bỏ qua `/advise`: field `labels` của GitHub chỉ được đọc trong lệnh đo, cách app dùng GitHub không đổi; chọn nguồn label (quyết định thật) để ở 135, khi đó gọi advisor |
| 2 Design | – | Bỏ qua: Cần UI không |
| 3 Khoá hành vi | – | Không có e2e: lệnh CLI, AC khoá bằng unit test |
| 4 Implement | 2026-12-22 23:50 UTC | Orchestrator tự làm theo kế hoạch 1–4 (agent `implementer` chưa đăng ký trong phiên cloud); commit `feat(tracking): github-check --labels …` |
| 5 Verify | 2026-12-22 23:55 UTC | Máy cloud không `pnpm install` trong phiên này: typecheck, unit, e2e giao CI của PR #45 (user 2026-12-23: e2e để CI chạy). Tại chỗ chỉ kiểm cú pháp file và chạy tay `fake-gh.mjs` (LabelScan, `labels-unsupported`) |
| 5b Dùng thử | – | Bỏ qua: Cần UI không |
| 6 Review | 2026-12-22 23:55 UTC | Tự review diff (agent `reviewer` chưa đăng ký): không lộ tên label ở stdout/stderr; query của poller giữ nguyên (test 054a/110 cũ + test mới); `--repeat` giữ ràng buộc cũ khi không có `--labels`. Không còn must-fix |
| 6b Có gì mới | 2026-12-22 23:55 UTC | Không có note (lệnh CLI chạy tay); orchestrator tự soạn theo `.claude/agents/whats-new-writer.md` (agent chưa đăng ký) |
| 7 PR | 2026-12-22 | Chung PR #45 của chiến dịch; GATE 4 tự duyệt theo quyền uỷ toàn bộ |
