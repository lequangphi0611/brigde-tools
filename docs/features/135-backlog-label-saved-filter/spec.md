# 135 — Lọc Backlog theo label và lưu bộ lọc riêng từng người

- Trạng thái: done
- Tool: translator
- Context: **Tracking** (lần quét đọc thêm label: `ScanOptions.labels`, `ProjectIssueStamp.labels`; bảng `issue_label_set` và `backlog_filter` qua migration `0042`; `PollCycle` ghi tập label; domain `saved-backlog-filter.ts`; use case `SaveBacklogFilter`); read model `queries/backlog.ts` (lọc label, chip label, bộ lọc đã lưu); HTTP `translator-api.ts` (`GET /api/backlog` thêm `label`, route mới `GET`/`PUT /api/backlog/saved-filter`); web `features/backlog`, route `/backlog`
- Cần UI: có

> **Nguồn:** dòng 135 của `docs/product/roadmap.md` (Đề xuất của user 2026-12-22, Đợt 1): "Lọc Backlog theo label và lưu bộ lọc riêng từng người: thêm label vào query quét (đo lại `scanMs` trên GHES bằng `github-check`), lưu label, nhớ bộ lọc". Chiến dịch `daily-quick-wins` mục 5, phụ thuộc 134 (chip Status, "Chưa assign ai", "Việc có thể nhận") và 135a (lệnh đo).
>
> **Số đo (135a, GATE 1):** `docs/spikes/ghes-labels.md` mục "Lần 1" (user chạy trên máy công ty 2026-12-23): `ratio=1.02` (≤ 2 của ADR-0022) → đọc label ở **pha quét**; `maxLabels=6`, `over20=0` → `labels(first: 20)` đủ; `distinctLabels=12` → chip không cần ô tìm. Không cần bước tay đo label đổi có đẩy `Issue.updatedAt` (chỉ cần khi `ratio` > 2).
>
> **Đã đọc (2026-12-23, nhánh `claude/vigilant-feynman-345kar`, HEAD `d967e32`):** `CLAUDE.md`, `.claude/skills/feature/SKILL.md`, `.claude/campaigns/daily-quick-wins.md`; spec 134, 135a; ADR-0022; migration `0032`, `0041`; `gh-cli-gateway.ts` (`scanQuery`, `labelScanQuery`), `fake-gh.mjs`, `github-fixture.ts`, `test-harness/fakes.ts`, `test-harness/routes.ts`, `github-gateway.port.ts`, contract test; `poll-cycle.ts`; `sqlite-tracking-repository.ts`; `queries/backlog.ts` + test; `http/translator-api.ts`; web `features/backlog/*`, `routes.ts`, `shared/viewing-project.ts`; e2e 134.

## User story
Là người dùng theo dõi board Projects v2 tiếng Nhật (admin hay member), tôi muốn lọc Backlog theo label của issue và để app nhớ bộ lọc tôi hay dùng cho từng board, để mỗi lần mở Backlog là thấy ngay phần việc của mình mà không phải bấm lại chip.

## Hành trình
Vai: dev trong nhóm (`docs/product/users.md`). Board công ty có khoảng 12 label (loại việc, mảng), gần như issue nào cũng có. Hôm nay Backlog lọc được Status, "Chưa assign ai", "Việc có thể nhận" (134) nhưng không lọc label, và mỗi lần vào Backlog phải bấm lại chip. Sau story: mỗi dòng hiện label của issue; thanh lọc có thêm nhóm chip "Label" (bấm nhiều chip = issue có đủ các label đó, như bộ lọc label của GitHub). Chọn xong, bấm "Lưu bộ lọc": từ đó mở Backlog của board này (từ menu, sau khi đổi màn) là bộ lọc đó bật sẵn. Bỏ bằng "Bỏ bộ lọc đã lưu". Lựa chọn lưu theo người và theo board.

## Hiện trạng (dữ kiện, đọc repo 2026-12-23)
- Query quét của poller (`scanQuery`, `assignees: true, relations: true`) không có label. Query đo `LabelScan` của 135a = query đó thêm ` labels(first: 20) { totalCount nodes { name } }` ngay sau assignees (chỉ `github-check`).
- `fake-gh.mjs` đã trả label khi query có `labels(` (cả `ScanProject`), từ `GitHubFixture.labels` (nodeId → tên). `FakeGitHub` chưa đọc trường này.
- Tập assignee (105) lưu ở bảng riêng `issue_assignee_set`, ghi ở transaction cuối mỗi chu kỳ (cả lấy mốc), chỉ khi khác; `listOnBoard` LEFT JOIN (134). `purgeIssues` (120a) xoá theo danh sách bảng con.
- Bộ lọc Backlog nằm trên URL (023, 010, 134); `beforeLoad` của `/backlog` đã xử lý link `?project=` (048). Sở thích theo người xem có mẫu `viewing_project` (048), `claimable_status` (134): route mức `self`, kiểm phạm vi trong `UnitOfWork`.

## Phản biện story
1. **"Nhớ bộ lọc" tự động hay bấm lưu:** tự nhớ bộ lọc lần cuối sẽ đổi hành vi đã khoá: e2e 134 AC-4 bật "Việc có thể nhận" ở P1, sang P2 rồi về P1 bằng `/backlog` trần và chờ bộ lọc mặc định. Chọn **bấm "Lưu bộ lọc"**: chưa lưu thì mọi thứ như cũ; đã lưu thì mở `/backlog` không có bộ lọc trên URL sẽ dùng bộ lọc đã lưu. Rõ ràng hơn với người dùng (biết khi nào app nhớ), không đụng e2e đã khoá.
2. **Nhiều label = có đủ (AND), khác chip Status (một issue chỉ có một Status nên nhiều Status là "một trong các").** Theo cách lọc label của GitHub (`label:a label:b`); số trên chip label = số dòng nếu bấm thêm chip đó. Chọn từ 2 label trở lên hiện câu "Issue có đủ các label đã chọn." để khỏi hiểu nhầm.
3. **Label là dữ liệu công ty:** chỉ lưu trong DB local như title của thẻ (ADR-0022), không log, không gửi ra ngoài, không vào câu dịch. Bộ lọc đã lưu chứa tên label và Status (của người xem, trong phạm vi board được xem).
4. **Bộ lọc của board khác trên URL:** đổi board ở `/projects` quay lại URL cũ (có thể mang chip của board trước), như 134 hôm nay; bộ lọc đã lưu chỉ áp khi URL không có bộ lọc. Không đổi trong story này (ghi ở "Cần user xác nhận").
5. **Không lưu từ khoá tìm:** ô tìm là việc tức thời; bộ lọc đã lưu gồm trạng thái Mở/Đóng/Tất cả, Status, label, "Chưa assign ai", "Việc có thể nhận".
6. **Cỡ:** M (gateway + fake + poll + 2 bảng + read model + 2 route + web). Đường cắt nếu vượt: bỏ hiện label trên dòng.

## Quyết định thiết kế (orchestrator tự chốt theo quyền uỷ toàn bộ của chiến dịch)
- **D-1 Lần quét:** `ScanOptions.labels?: boolean` (vắng = `false`, poller `true`). Query quét thêm ` labels(first: 20) { totalCount nodes { name } }` ngay sau đoạn assignees, nên query của poller **bằng đúng query đã đo** `LabelScan` (khác tên operation). `ProjectIssueStamp.labels?: ScanLabels` (`names` tối đa 20 theo thứ tự GitHub, `total` = `totalCount`), vắng khi không yêu cầu. `FakeGitHub` đọc `GitHubFixture.labels` như `fake-gh.mjs`; harness `seedBoard` nhận `labels` trên từng issue. Bổ sung ADR-0022.
- **D-2 Lưu label:** migration `0042-issue-label-and-backlog-filter.sql`: bảng `issue_label_set (issue_id PK → issue, labels TEXT JSON, total INTEGER, observed_at TEXT) STRICT`. `PollCycle` ghi trong transaction cuối của chu kỳ (cả lấy mốc), cho issue của lần quét đã có hàng `issue`, chỉ khi khác (cùng thứ tự tên và `total`). Không event, không đổi mốc, thẻ, quyết định theo dõi. `purgeIssues` xoá cả bảng này.
- **D-3 Bộ lọc đã lưu** (domain `saved-backlog-filter.ts`, thuần): `SavedBacklogFilter = { state: open|closed|all, statuses: string[], labels: string[], unassigned: boolean, claimable: boolean }`. `normalizeSavedBacklogFilter` cắt khoảng trắng tên, bỏ rỗng, bỏ trùng, giữ thứ tự; bộ lọc mặc định (Mở, không chip nào) → `null` (= không lưu). Trần như 134: tối đa 50 tên mỗi danh sách, mỗi tên ≤ 100 ký tự. Bảng `backlog_filter (viewer_id, project_id → tracked_project, filter TEXT JSON, updated_at, PK (viewer_id, project_id)) STRICT` trong cùng migration; `null` = xoá hàng; không xoá khi gỡ board (như `claimable_status`).
- **D-4 Use case** `SaveBacklogFilter.save(viewer, seq, filter | null, scope)`: một `UnitOfWork`; project đang theo dõi và trong `scope`, không thì `project_not_found`, không ghi. Trả `{ kind: "ok", seq, filter }` (đã chuẩn hoá). Không event, không log.
- **D-5 Read model** `BacklogQuery.get` thêm `labels?: string[]`: dòng phải có **mọi** label đã chọn (dòng chưa quan sát label không khớp). "Việc có thể nhận" bỏ qua `labels` như Status. Thứ tự: tìm → Status + chưa assign + label → `counts` → trạng thái → sắp → cắt. Thêm vào kết quả: `filter.labels` (hiệu lực; `[]` khi "Việc có thể nhận"); `labelOptions: [{ name, count }]` = mọi label của dòng trên board (mọi trạng thái, trước tìm) hợp với label đang chọn, sắp theo tên như chip Status, `count` = số dòng sau tìm + Status + chưa assign + trạng thái + label đang chọn có label đó; số chip Status tính thêm lọc label; `savedFilter` = bộ lọc đã lưu của người xem cho board (`null` = chưa lưu); dòng thêm `labels: string[] | null`. `BacklogQuery.savedFilter({ viewer, scope })` = `{ project: seq | null, filter }` của project đang xem.
- **D-6 HTTP:** `GET /api/backlog` thêm `label` (lặp lại được, mỗi giá trị 1–100 ký tự, tối đa 50) → sai `400 invalid_input`. `GET /api/backlog/saved-filter` (`read`): `{ project, filter }` của project đang xem. `PUT /api/backlog/saved-filter` (`self`), thân strict `{ project: số nguyên dương, filter: { state, statuses, labels, unassigned, claimable } (strict) | null }` → `200 { project, filter }` (`filter` đã chuẩn hoá, mặc định → `null`); `400 invalid_input`; `404 project_not_found` (không có, đã gỡ, ngoài phạm vi member).
- **D-7 Web:** chip label (nhiều, `label` trên URL), câu "có đủ" khi ≥ 2 label, label trên dòng. Nút "Lưu bộ lọc" (bật khi bộ lọc khác mặc định và khác bản đã lưu), "Bỏ bộ lọc đã lưu" (khi đã lưu), ghi chú khi đang dùng đúng bộ lọc đã lưu. `beforeLoad` của `/backlog` (lần vào, không phải đổi search tại chỗ): URL không có `state`/`status`/`label`/`assignee`/`view` → đọc `GET /api/backlog/saved-filter`, có bộ lọc thì chuyển (replace) sang URL mang bộ lọc đó, giữ `q`, `issue`. Lỗi đọc → ở lại (fail open). "Việc có thể nhận" bật thì chip label bị tắt như chip Status.
- **D-8 Advise (1b):** bỏ qua: theo đúng hướng số đo đã chỉ (ADR-0022 ngưỡng 2 lần), bảng mới theo mẫu `issue_assignee_set` và `claimable_status`; không đổi kiến trúc, luật phụ thuộc hay hệ ngoài.

## Acceptance criteria
Dữ liệu chung e2e: admin `fake-user`; P1 = `org:fake/1` "Fake Project" (`seq` 1), P2 = `org:fake/2` "Bảng thứ hai" (`seq` 2), quy tắc đóng Status/["Done"] (`setProjects`), board nạp bằng `seedBoard`; đồng hồ `2026-12-01T03:00:00Z`; "đã quét" = `harness.runPoll()`. Board P1 (Status, assignee, label): A (Todo, chưa ai, bug + frontend), B (Doing, `alice`, frontend), C (Todo, `bob`, bug + backend), D (Review, chưa ai, backend), E (Done → đóng, chưa ai, bug), F (Todo, chưa ai, không label). P2: G (Ready, chưa ai, urgent), H (Backlog, chưa ai, không label). Member `dong-nghiep` có translator chỉ `org:fake/1`.

```gherkin
Scenario: AC-1 Lọc theo label (có đủ), kết hợp Status, giữ qua tải lại
  When admin mở Backlog của P1
  Then có chip label "backend", "bug", "frontend" (theo tên); chip "bug" ghi số 2
  And dòng A hiện label "bug", "frontend"
  When bấm chip "bug"
  Then chip aria-pressed true, còn A, C; số Đóng là 1 (E); URL có bộ lọc label
  When bấm thêm chip "frontend"
  Then còn A; có câu "Issue có đủ các label đã chọn."
  When tải lại trang
  Then hai chip vẫn bật, vẫn A
  When bấm chip Status "Todo" rồi bỏ chip "frontend"
  Then còn A, C
  When bật "Việc có thể nhận"
  Then chip label bị tắt

Scenario: AC-2 Lưu bộ lọc, mở lại Backlog dùng bộ lọc đã lưu, bỏ bộ lọc đã lưu
  Given Backlog của P1 chưa có bộ lọc đã lưu
  Then nút "Lưu bộ lọc" bị tắt, không có "Bỏ bộ lọc đã lưu"
  When bấm chip "backend" và "Chưa assign ai" rồi bấm "Lưu bộ lọc"
  Then có ghi chú đang dùng bộ lọc đã lưu, nút "Lưu bộ lọc" bị tắt
  When mở Inbox rồi mở lại /backlog
  Then URL mang bộ lọc label backend và chưa assign ai; chip bật; còn D
  When bỏ chip "backend"
  Then còn A, D, F; ghi chú biến mất; nút "Lưu bộ lọc" bật
  When bấm "Bỏ bộ lọc đã lưu" rồi mở lại /backlog
  Then danh sách Mở đầy đủ A, B, C, D, F, URL không có bộ lọc

Scenario: AC-3 Mỗi người, mỗi board một bộ lọc đã lưu
  Given admin đã lưu bộ lọc label "bug" cho P1
  When admin đổi sang P2 và mở /backlog
  Then danh sách là G, H, không chip nào bật
  When admin về P1 và mở /backlog
  Then danh sách là A, C
  And member dong-nghiep đọc GET /api/backlog/saved-filter → project 1, filter null
  When member PUT /api/backlog/saved-filter { project: 1, filter: { state: "all", statuses: [], labels: [" bug ", "bug"], unassigned: false, claimable: false } }
  Then 200 { project: 1, filter: { state: "all", statuses: [], labels: ["bug"], unassigned: false, claimable: false } }
  And bộ lọc đã lưu của admin cho P1 không đổi (savedFilter labels ["bug"], state "open")
  And member PUT cho project 2 → 404 project_not_found
  And PUT với bộ lọc mặc định → 200 filter null

Scenario: AC-4 Lần quét cập nhật label
  Given đã quét P1
  When label trên GitHub đổi: C bỏ "bug", F thêm "bug"; quét lại
  Then lọc "bug" còn A, F

Scenario: AC-5 Lỗi đầu vào
  When GET /api/backlog với label rỗng hoặc dài 101 ký tự
  Then 400 invalid_input
  When PUT /api/backlog/saved-filter thiếu filter, state lạ, labels không phải mảng, quá 50 label, label dài 101 ký tự, khoá thừa, hay project 0
  Then 400 invalid_input
  When PUT cho project 9 (không có)
  Then 404 project_not_found

Scenario: AC-6 Query quét đọc label (unit)
  When gateway quét với labels: true
  Then query bằng query LabelScan của 135a đổi tên operation thành ScanProject; stamp có labels { names, total }
  And labels vắng/false → query như trước từng byte, stamp không có labels (FakeGitHub và GhCliGateway như nhau, contract test)

Scenario: AC-7 Ghi tập label và bộ lọc đã lưu (unit)
  Then lấy mốc ghi tập label cho mọi issue có hàng; chu kỳ sau chỉ ghi khi khác; issue chưa có hàng thì bỏ qua; không event
  And normalizeSavedBacklogFilter: cắt, bỏ rỗng, bỏ trùng; bộ lọc mặc định → null
  And migration 0042: hai bảng STRICT, rỗng, FK đúng; dữ liệu cũ giữ nguyên; purgeIssues xoá tập label
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e + unit (`BacklogQuery` lọc label, `labelOptions`; web `backlog-filter-logic`) | e2e/specs/135-backlog-label-saved-filter.spec.ts, apps/app/src/tools/translator/queries/backlog.test.ts, apps/app/web/src/tools/translator/features/backlog/backlog-filter-logic.test.ts |
| AC-2 | e2e + unit (web `savedFilterSearch`, `canSaveFilter`) | e2e/specs/135-backlog-label-saved-filter.spec.ts, apps/app/web/src/tools/translator/features/backlog/backlog-filter-logic.test.ts |
| AC-3 | e2e + unit (`SaveBacklogFilter`, repository) | e2e/specs/135-backlog-label-saved-filter.spec.ts, apps/app/src/tools/translator/contexts/tracking/application/save-backlog-filter.test.ts, apps/app/src/tools/translator/contexts/tracking/infrastructure/sqlite-tracking-repository.test.ts |
| AC-4 | e2e + unit (`PollCycle` ghi tập label) | e2e/specs/135-backlog-label-saved-filter.spec.ts, apps/app/src/tools/translator/contexts/tracking/application/poll-cycle-labels.test.ts |
| AC-5 | e2e | e2e/specs/135-backlog-label-saved-filter.spec.ts |
| AC-6 | unit | apps/app/src/tools/translator/contexts/tracking/infrastructure/gh-cli/gh-cli-gateway.test.ts, apps/app/src/tools/translator/shared/ports/testing/github-gateway.contract.ts |
| AC-7 | unit | apps/app/src/tools/translator/contexts/tracking/application/poll-cycle-labels.test.ts, apps/app/src/tools/translator/contexts/tracking/domain/saved-backlog-filter.test.ts, apps/app/src/shared/infrastructure/sqlite/migrations.test.ts, apps/app/src/tools/translator/contexts/tracking/infrastructure/sqlite-tracking-repository.test.ts |

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, Tracking): "Label" (của Issue, đọc ở lần quét, `issue_label_set`), "Bộ lọc đã lưu" (`backlog_filter`, `SavedBacklogFilter`, `SaveBacklogFilter`).
- Aggregate / invariant: không đổi aggregate `Issue`; tập label là dữ liệu hiển thị/lọc như thẻ và tập assignee; bộ lọc đã lưu là sở thích theo người xem như `viewing_project`.
- Port: `ScanOptions.labels`, `ProjectIssueStamp.labels`, `ScanLabels` (dời từ adapter vào port); `TrackingRepository` thêm `getLabelSets`, `saveLabelSet`, `getBacklogFilter`, `saveBacklogFilter`; `OnBoardIssue.labels`. Event: không. ADR: bổ sung ADR-0022 ("Bổ sung (135)").

## UI
Không có canvas Design Artifact (phiên cloud không có agent `designer`; GATE 2 tự duyệt theo quyền uỷ): chip label theo mẫu chip Status của 134.

- Hàng lọc thứ hai (`backlog-filters-extra`) thêm nhóm "Label" (nhãn `t-label`), chỉ hiện khi `labelOptions` không rỗng, ngay sau nhóm Status: mỗi chip `backlog-label-option` (`data-label`, `aria-pressed`), chữ = tên label + số `backlog-label-count`. "Việc có thể nhận" bật → chip label `disabled`. Từ 2 label đang chọn: dòng `backlog-label-hint` "Issue có đủ các label đã chọn."
- Hàng thứ ba `backlog-saved-filter`: nút ghost `backlog-save-filter` "Lưu bộ lọc" (`disabled` khi bộ lọc hiện tại là mặc định hoặc trùng bản đã lưu); khi đã lưu: nút ghost `backlog-clear-saved-filter` "Bỏ bộ lọc đã lưu"; khi bộ lọc hiện tại trùng bản đã lưu: ghi chú `backlog-saved-filter-active` "Đang dùng bộ lọc đã lưu. Mở Backlog của board này sẽ bật sẵn bộ lọc này."; lỗi lưu/bỏ: `backlog-save-filter-error` (`role="alert"`) "Không lưu được bộ lọc, hãy thử lại."
- Dòng Backlog: hàng meta thêm `backlog-row-labels` chứa mỗi label một chip trung tính `backlog-row-label` (không có phần tử khi không có label hoặc chưa biết).
- Lưu/bỏ xong: làm mới Backlog (không đổi bộ lọc đang xem).

## Ngoài phạm vi
- Tự nhớ bộ lọc lần cuối (không bấm lưu); nhiều bộ lọc đặt tên; lưu từ khoá tìm.
- Đổi board thì bỏ chip của board trước trên URL.
- Lọc "không có label"; lọc label kiểu "một trong các" (OR).
- Label trên Inbox, trang issue.

## Câu hỏi mở
- (không — các điểm tự chốt ghi ở "Cần user xác nhận" của chiến dịch: bấm "Lưu bộ lọc" thay vì tự nhớ, nhiều label = có đủ, bộ lọc đã lưu không gồm từ khoá, chỉ áp khi URL không có bộ lọc)

## Kế hoạch implement
1. Port `ScanOptions.labels`, `ProjectIssueStamp.labels`, `ScanLabels`; `GhCliGateway` (query quét thêm label), `FakeGitHub` + harness `seedBoard`; contract test, test gateway.
2. Migration `0042` + test; domain `saved-backlog-filter.ts` + test; repository (`getLabelSets`, `saveLabelSet`, `listOnBoard.labels`, `purgeIssues`, `get/saveBacklogFilter`) + test; `PollCycle` ghi tập label + test.
3. Use case `SaveBacklogFilter` + test; read model `BacklogQuery` (label, `labelOptions`, `savedFilter`) + test; route `GET /api/backlog` thêm `label`, `GET`/`PUT /api/backlog/saved-filter` + wiring hai nhánh `composition-root.ts`.
4. Web: `api.ts`, `backlog-filter-logic.ts` + test, route search + `beforeLoad`, `BacklogFilters` (chip label, hàng lưu), dòng hiện label.
5. ADR-0022 bổ sung, hướng dẫn tool translator, thuật ngữ, roadmap ✅, whats-new.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-23 | Orchestrator tự phân tích (agent `analyst` chưa đăng ký trong phiên cloud); GATE 1 dùng số đo 135a Lần 1 (`ratio=1.02`); uỷ toàn bộ → spec approved. 1b bỏ qua (D-8) |
| 2 Design | 2026-12-23 | Không có Design Artifact / agent `designer` trong phiên cloud: UI theo mẫu chip Status 134, tự duyệt theo quyền uỷ |
| 3 Khoá hành vi | 2026-12-23 | Orchestrator tự viết `e2e/specs/135-backlog-label-saved-filter.spec.ts` (5 test, agent `e2e-writer` chưa đăng ký); harness `seedBoard` nhận `labels`; không chạy được đỏ tại chỗ (máy cloud không có Chromium); `pnpm e2e:lock` theo quyền uỷ (`node scripts/e2e-lock.mjs write`) |
| 4 Implement | 2026-12-23 | Orchestrator tự làm theo kế hoạch 1–4 (agent `implementer` chưa đăng ký). Unit của repository, read model, use case, `PollCycle`, migration, contract `FakeGitHub`, logic web chạy tại chỗ bằng Node (`--experimental-transform-types`, `node:sqlite`, shim thay Vitest), đạt; test cần `zod` (gateway thật, route) để CI. Không đổi e2e đã khoá nào; sửa test unit cũ theo hình DTO mới (`app.test.ts` 023 AC-6, `backlog.test.ts`, `api-route.test.ts`, `run-user.test.ts` schema 42) |
| 5 Verify | 2026-12-23 | Không `pnpm install` trên cloud: typecheck, unit, e2e giao CI của PR #45 |
| 5b Dùng thử | – | Bỏ qua: phiên cloud không có trình duyệt cho `user-tester` |
| 6 Review | 2026-12-23 | Tự review diff (agent `reviewer` chưa đăng ký): route `self` kiểm phạm vi trong `UnitOfWork` như 134; tên label chỉ lưu DB local, không log, không event; `beforeLoad` fail open, không vòng lặp chuyển trang (chỉ khi URL chưa có bộ lọc, bộ lọc mặc định không lưu). Không còn must-fix |
| 6b Có gì mới | 2026-12-23 | Có note (`translator`, everyone); orchestrator tự soạn theo `.claude/agents/whats-new-writer.md` (agent chưa đăng ký) |
| 7 PR | 2026-12-23 | Chung PR #45 của chiến dịch; GATE 4 tự duyệt theo quyền uỷ toàn bộ |
| 3 Khoá hành vi (relock) | 2026-12-23 | CI e2e (3) đỏ ở AC-2: test chờ URL `label=backend` nhưng router ghi mảng trên URL dạng JSON (`label=%5B%22backend%22%5D`, như `status` của 134). Hành vi đúng; sửa biểu thức của test thành `label=.*backend`, relock theo quyền uỷ |
