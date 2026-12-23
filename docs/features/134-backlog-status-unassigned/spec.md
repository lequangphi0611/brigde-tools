# 134 — Lọc Backlog theo Status và "Chưa assign ai"

- Trạng thái: done
- Tool: translator
- Context: **Tracking** (đọc thêm `project_issue.status` của 054a và tập assignee `issue_assignee_set` của 105 trong `listOnBoard`; bảng mới `claimable_status` qua migration `0041`; domain `claimable-status.ts`; use case `SaveClaimableStatuses`); read model `queries/backlog.ts` (lọc Status, Chưa assign ai, chế độ "Việc có thể nhận"); HTTP `translator-api.ts` (`GET /api/backlog` thêm tham số, route mới `PUT /api/backlog/claimable-statuses`); web `features/backlog`
- Cần UI: có

> **Nguồn:** dòng 134 của `docs/product/roadmap.md` (Đề xuất của user 2026-12-22, Đợt 1): "Lọc Backlog theo Status và 'Chưa assign ai': Status đã lấy ở lần quét (PR #39, 054a thêm cột `project_issue.status`: dùng lại); assignee đã lưu từ 105. Kèm nút sẵn 'Việc có thể nhận' (đang mở, chưa ai nhận, status do người dùng chọn)". Chiến dịch `daily-quick-wins`, mục "User đã chốt" (2026-12-23): "134: mỗi người tự chọn Status 'có thể nhận' cho từng board, app nhớ lại."
>
> **Đã đọc (2026-12-23, nhánh `claude/vigilant-feynman-345kar`, HEAD `de02b3f`):** `CLAUDE.md`, `.claude/skills/feature/SKILL.md`, `.claude/campaigns/daily-quick-wins.md`; spec 023, 054a, 105; migration `0010`, `0012`, `0032`, `0039`; `queries/backlog.ts` + test; `contexts/tracking/{domain/issue.ts,domain/assignee-change.ts,application/tracking-repository.port.ts,application/select-viewing-project.ts,application/poll-cycle.ts,infrastructure/sqlite-tracking-repository.ts}`; `http/translator-api.ts`; `test-harness/fakes.ts` (`scanProject` trả `status` khi board có `statusOptions`); web `features/backlog/*`, `routes.ts`, `shared/ui/Dialog.tsx`, `admin/members/BulkGrantDialog.tsx`; e2e 023, 054a.

## User story
Là người dùng theo dõi board Projects v2 tiếng Nhật (admin hay member), tôi muốn lọc Backlog theo cột Status của board và theo "chưa ai được assign", và có một nút sẵn "Việc có thể nhận" (đang mở, chưa ai nhận, Status do tôi chọn cho từng board), để tìm ngay việc mình có thể nhận mà không phải mở GitHub lọc tay.

## Hành trình
Vai: dev trong nhóm (`docs/product/users.md`), sáng đầu ngày muốn biết board còn việc nào chưa ai nhận. Hôm nay Backlog chỉ lọc Mở/Đóng và tìm chữ; Status và người được assign không hiện trên dòng. Sau story: mỗi dòng Backlog hiện Status và người được assign (hoặc "Chưa ai nhận"). Dưới thanh lọc có hàng chip Status (bấm nhiều chip để chọn nhiều Status), nút "Chưa assign ai", và nút "Việc có thể nhận". Lần đầu bấm "Việc có thể nhận" trên một board, trang báo chưa chọn Status và mở được hộp "Status có thể nhận" để tick (vd "Todo", "Ready"), Lưu. Từ đó nút này hiện ngay các issue đang mở, chưa ai được assign, có Status đã chọn; app nhớ lựa chọn theo người và theo board (đổi board thì là lựa chọn của board đó). Bấm lại nút để về bộ lọc thường. Bộ lọc nằm trên URL nên F5/Back giữ.

## Hiện trạng (dữ kiện, đọc repo 2026-12-23)
- `project_issue.status` (054a, migration `0039`): tên option Status của item trên **board này**, ghi ở mọi lần quét khi khác; `NULL` = board không có field Status / item chưa có giá trị. Board có `statusField = null` (wizard chọn "không dùng Status") thì lần quét không đọc field → `NULL`.
- `issue_assignee_set` (105, migration `0032`): tập assignee quan sát ở lần quét (`logins` tối đa 20, `total`), ghi cả ở chu kỳ lấy mốc. Vắng hàng = chưa quan sát bằng lần quét; khi đó `issue.assignees` (pha chi tiết) là dự phòng, `null` với issue chỉ có mốc (`currentAssignees` của 105).
- `BacklogQuery.get` đọc `tracking.listOnBoard(projectId)` (chỉ hàng `on_board = 1` của project đang theo dõi), lọc tìm (010) → đếm Mở/Đóng → lọc trạng thái → sắp → cắt 1000.
- Lưu theo người xem có mẫu sẵn: `viewing_project` (048, khoá `viewer_id`), route `PUT /api/viewing-project` mức `self` (member tự đổi), kiểm phạm vi bằng `inScope`.

## Phản biện story
1. **Không trùng 135:** 135 lọc theo label và "lưu bộ lọc riêng từng người" (nhớ cả bộ lọc). 134 chỉ nhớ **tập Status "có thể nhận" của từng board** (user chốt); chip Status và "Chưa assign ai" là bộ lọc trên URL, không lưu. 135 có thể gộp phần lưu sau.
2. **"Chưa assign ai" khi không biết assignee:** issue chưa từng được quét với assignee và chưa tải nội dung (`issue.assignees = null`) thì **không biết** → không coi là chưa assign (không lọt vào "Việc có thể nhận"). Thực tế hiếm: mọi lần quét từ 105 đều lấy assignee, kể cả lấy mốc. Tập bị cắt (`total > 20`) thì chắc chắn có người.
3. **Board không dùng Status:** không có chip Status; hộp "Status có thể nhận" báo board chưa có Status nào; "Việc có thể nhận" khi chưa chọn Status trả rỗng kèm lời nhắc (không âm thầm bỏ điều kiện Status).
4. **Thứ tự chip:** app không lưu thứ tự option của field Status (lần quét chỉ trả tên + optionId của item). Chip sắp theo tên (so chuỗi theo `localeCompare`, không phân biệt hoa thường). Lấy thứ tự GitHub cần đọc field ở lần quét → ngoài phạm vi (ghi ở "Cần user xác nhận").
5. **Status đã lưu không còn trên board** (đổi tên cột): vẫn hiện trong hộp (số 0) để người dùng bỏ tick; không tự xoá.
6. **Rủi ro bảo mật:** chỉ đọc dữ liệu đã có trong phạm vi board người xem được xem; lưu một danh sách tên Status theo người xem (mức `self`), kiểm phạm vi như `SelectViewingProject`. Không gọi GitHub, không event, không log.
7. **Cỡ:** M (repository + read model + 1 route + 1 bảng + web chip/nút/hộp). Đường cắt nếu vượt: bỏ hiện Status/assignee trên dòng (AC-5) sang story sau.

## Quyết định thiết kế (orchestrator tự chốt theo quyền uỷ toàn bộ của chiến dịch)
- **D-1 Đọc dữ liệu:** `OnBoardIssue` thêm `status: string | null` (`project_issue.status` của board này) và `assigneeSet: AssigneeSet | null` (hàng `issue_assignee_set`, LEFT JOIN trong cùng câu `listOnBoard`). Không đổi `PollCycle`, không đổi cách ghi.
- **D-2 Người được assign đã biết** (hàm thuần `knownAssignees(observed, detailed)` trong `domain/assignee-change.ts`): có tập quan sát → `logins` (và "chưa assign" chỉ khi `total = 0`); không có → `issue.assignees` của pha chi tiết nếu là mảng; còn lại `null` (không biết). `isUnassigned` = đã biết và rỗng (tập quan sát thì `total = 0`).
- **D-3 Status có thể nhận** (domain `claimable-status.ts`, thuần): `normalizeClaimableStatuses(raw)` cắt khoảng trắng hai đầu, bỏ chuỗi rỗng, bỏ trùng (so đúng chữ), giữ thứ tự; trần `MAX_CLAIMABLE_STATUSES = 50`, `MAX_STATUS_NAME_LENGTH = 100` (route kiểm). Migration `0041-claimable-status.sql`: bảng `claimable_status (viewer_id TEXT NOT NULL, project_id TEXT NOT NULL REFERENCES tracked_project (id), statuses TEXT NOT NULL /* JSON mảng */, updated_at TEXT NOT NULL, PRIMARY KEY (viewer_id, project_id)) STRICT`. Lưu danh sách rỗng = xoá hàng. Không xoá khi gỡ board (gỡ là thôi theo dõi mềm; thêm lại board thì lựa chọn cũ quay lại).
- **D-4 Use case** `SaveClaimableStatuses.save(viewer, seq, statuses, scope)` trong một `UnitOfWork`: project phải đang theo dõi và trong `scope` (như `SelectViewingProject`), không thì `project_not_found` và không ghi. Trả `{ kind: "ok", seq, statuses }` (đã chuẩn hoá). Không event, không log.
- **D-5 Read model** `BacklogQuery.get` thêm đầu vào `statuses?: string[]`, `unassigned?: boolean`, `view?: "claimable"`:
  - Thường: lọc Status = rỗng là không lọc, không thì Status của dòng thuộc tập (dòng `status = null` không khớp); `unassigned` = chỉ dòng `isUnassigned`.
  - `view: "claimable"`: bỏ qua `state`, `statuses`, `unassigned` của yêu cầu; điều kiện = đang mở trên board + chưa assign + Status thuộc tập "có thể nhận" đã lưu của người xem cho board; tập rỗng → không dòng nào.
  - Thứ tự lọc: tìm (010) → Status + chưa assign → `counts` (Mở/Đóng) → trạng thái → sắp → cắt 1000 (`total` sau lọc).
  - Thêm vào kết quả: `filter: { q, statuses, unassigned, view }` (giá trị hiệu lực; `claimable` thì `statuses` = tập đã lưu, `unassigned = true`), `statusOptions: [{ name, count }]` = mọi Status khác `null` của dòng trên board (mọi trạng thái, trước tìm) hợp với tập đã lưu, `count` = số dòng sau tìm + chưa assign + trạng thái có Status đó, sắp theo tên; `claimableStatuses` = tập đã lưu (rỗng khi chưa chọn). Dòng thêm `status: string | null`, `assignees: string[] | null`.
- **D-6 HTTP:** `GET /api/backlog` thêm `status` (lặp lại được, mỗi giá trị 1–100 ký tự, tối đa 50), `assignee=none`, `view=claimable`; giá trị sai → `400 invalid_input`. Route mới `PUT /api/backlog/claimable-statuses` (`{ tool: "translator", access: "self" }`), thân strict `{ project: số nguyên dương, statuses: string[] (≤ 50, mỗi chuỗi ≤ 100 ký tự) }` → `200 { project, statuses }`; `400 invalid_input`; `404 project_not_found` (không có, đã gỡ, ngoài phạm vi member).
- **D-7 Web:** thanh lọc thêm hàng thứ hai: chip Status (`aria-pressed`, nhiều chip), nút bật/tắt "Chưa assign ai", nút "Việc có thể nhận" + nút "Chọn Status" mở hộp "Status có thể nhận". URL: `status` (mảng), `assignee=none`, `view=claimable`; đổi giữ từ khoá, panel đang mở như lọc trạng thái (112 D-4). Khi "Việc có thể nhận" bật: nhóm Mở/Đóng, chip Status, "Chưa assign ai" bị tắt (`disabled`), dòng ghi chú nêu điều kiện. Dòng Backlog hiện Status (chip trung tính) và người được assign (`@login`, hoặc "Chưa ai nhận"; không biết thì không hiện).
- **D-8 Advise (1b):** bỏ qua: không đổi kiến trúc hay luật phụ thuộc, không hệ ngoài, bảng mới theo mẫu `viewing_project` (048); user đã chốt phạm vi lưu.

## Acceptance criteria
Dữ liệu chung e2e: admin `fake-user`; P1 = `org:fake/1` "Fake Project" (`seq` 1), quy tắc đóng Status/["Done"] (`setProjects`), board nạp bằng `seedBoard` với Status "Todo", "Doing", "Review", "Done"; đồng hồ `2026-12-01T03:00:00Z`; "đã quét" = `harness.runPoll()` (lấy mốc: mọi issue chỉ có mốc, có thẻ, có Status và tập assignee). Board P1: A (Todo, chưa ai), B (Doing, `alice`), C (Todo, `bob`), D (Review, chưa ai), E (Done → đóng trên board, chưa ai), F (Todo, chưa ai). P2 = `org:fake/2` "Bảng thứ hai" (`seq` 2, admin thêm trong app), Status "Backlog", "Ready", "Done": G (Ready, chưa ai), H (Backlog, chưa ai). Member `dong-nghiep` có translator chỉ `org:fake/1`.

```gherkin
Scenario: AC-1 Lọc theo một hay nhiều Status
  When admin mở Backlog của P1
  Then có chip Status "Doing", "Done", "Review", "Todo" (theo tên), chip "Todo" ghi số 3 (đang mở)
  When bấm chip "Todo"
  Then chip "Todo" aria-pressed true, chỉ còn A, C, F; số Mở là 3; URL có bộ lọc Status
  When bấm thêm chip "Review"
  Then còn A, C, D, F
  When tải lại trang
  Then hai chip vẫn bật, vẫn A, C, D, F
  When bấm lại chip "Todo" rồi chip "Review"
  Then về đủ A, B, C, D, F

Scenario: AC-2 Chưa assign ai, kết hợp với Status
  When bấm "Chưa assign ai"
  Then nút aria-pressed true, còn A, D, F (B, C có người)
  When bấm chip "Todo"
  Then còn A, F
  When chọn Đóng
  Then danh sách rỗng (E đóng nhưng có Status "Done"), trang báo "Không có issue khớp bộ lọc."; số Đóng là 0

Scenario: AC-3 Việc có thể nhận: lần đầu chọn Status, app nhớ
  When bấm "Việc có thể nhận" trên P1
  Then nút aria-pressed true, trang báo chưa chọn Status có thể nhận cho board này, không có dòng nào
  When bấm "Chọn Status" ở lời nhắc, tick "Todo" và "Review" trong hộp, bấm Lưu
  Then hộp đóng, danh sách là A, D, F (đang mở, chưa ai nhận, Todo hoặc Review)
  And nhóm Mở/Đóng, chip Status, "Chưa assign ai" bị tắt; dòng ghi chú nêu "Todo, Review"
  When tải lại trang
  Then vẫn A, D, F
  When bấm lại "Việc có thể nhận"
  Then về danh sách Mở đầy đủ A, B, C, D, F

Scenario: AC-4 Mỗi người, mỗi board một lựa chọn
  Given admin đã lưu "Todo", "Review" cho P1
  When admin đổi sang P2 và bấm "Việc có thể nhận"
  Then trang báo chưa chọn Status cho board này
  When admin chọn "Ready" và Lưu
  Then danh sách là G
  When admin về P1
  Then "Việc có thể nhận" vẫn là A, D, F
  And member dong-nghiep đọc GET /api/backlog?view=claimable của P1 → claimableStatuses rỗng, rows rỗng
  When member PUT /api/backlog/claimable-statuses { project: 1, statuses: [" Doing ", "Doing"] }
  Then 200 { project: 1, statuses: ["Doing"] }; lựa chọn của admin cho P1 không đổi
  And member PUT cho project 2 → 404 project_not_found

Scenario: AC-5 Dòng hiện Status và người được assign
  When admin mở Backlog của P1
  Then dòng B có Status "Doing" và "@alice"; dòng A có Status "Todo" và "Chưa ai nhận"
  And dòng có data-status = tên Status và data-assigned = "true" | "false"

Scenario: AC-6 Lỗi đầu vào
  When GET /api/backlog với assignee=ai, view=khac, status rỗng hoặc dài 101 ký tự
  Then 400 invalid_input
  When PUT /api/backlog/claimable-statuses thiếu statuses, statuses không phải mảng, quá 50 phần tử, phần tử dài 101 ký tự, hay project 0
  Then 400 invalid_input
  When PUT cho project 9 (không có)
  Then 404 project_not_found

Scenario: AC-7 Không biết assignee thì không coi là chưa assign (unit)
  Given issue chỉ có mốc chưa có tập assignee quan sát (`issue.assignees = null`)
  Then không vào lọc "Chưa assign ai" hay "Việc có thể nhận"; dòng có assignees null
  And tập quan sát bị cắt (logins rỗng nhưng total > 0) không phải chưa assign
  And issue đã tải nội dung không có tập quan sát, `issue.assignees = []` → chưa assign

Scenario: AC-8 Migration 0041 (unit)
  When nâng cấp DB từ 40
  Then có bảng claimable_status rỗng, STRICT, khoá (viewer_id, project_id), FK project_id → tracked_project; dữ liệu cũ giữ nguyên
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e + unit (`BacklogQuery` lọc Status, `statusOptions`) | e2e/specs/134-backlog-status-unassigned.spec.ts, apps/app/src/tools/translator/queries/backlog.test.ts |
| AC-2 | e2e + unit (`BacklogQuery` chưa assign, `counts`) | e2e/specs/134-backlog-status-unassigned.spec.ts, apps/app/src/tools/translator/queries/backlog.test.ts |
| AC-3 | e2e + unit (`BacklogQuery` claimable, web `backlog-filter-logic`) | e2e/specs/134-backlog-status-unassigned.spec.ts, apps/app/src/tools/translator/queries/backlog.test.ts, apps/app/web/src/tools/translator/features/backlog/backlog-filter-logic.test.ts |
| AC-4 | e2e + unit (`SaveClaimableStatuses`, repository) | e2e/specs/134-backlog-status-unassigned.spec.ts, apps/app/src/tools/translator/contexts/tracking/application/save-claimable-statuses.test.ts, apps/app/src/tools/translator/contexts/tracking/infrastructure/sqlite-tracking-repository.test.ts |
| AC-5 | e2e + unit (`listOnBoard` trả Status, tập assignee) | e2e/specs/134-backlog-status-unassigned.spec.ts, apps/app/src/tools/translator/contexts/tracking/infrastructure/sqlite-tracking-repository.test.ts |
| AC-6 | e2e + unit (route, `normalizeClaimableStatuses`) | e2e/specs/134-backlog-status-unassigned.spec.ts, apps/app/src/tools/translator/contexts/tracking/domain/claimable-status.test.ts |
| AC-7 | unit (`knownAssignees`, `BacklogQuery`) | apps/app/src/tools/translator/contexts/tracking/domain/assignee-change.test.ts, apps/app/src/tools/translator/queries/backlog.test.ts |
| AC-8 | unit | apps/app/src/shared/infrastructure/sqlite/migrations.test.ts |

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, Tracking): "Status có thể nhận" (`claimable_status`, `SaveClaimableStatuses`), "Việc có thể nhận" (chế độ lọc của Backlog), "Chưa assign ai" (người được assign đã biết và rỗng, `knownAssignees`).
- Aggregate / invariant: không đổi aggregate `Issue`; `claimable_status` là sở thích theo người xem như `viewing_project`.
- Port: `TrackingRepository.listOnBoard` trả thêm `status`, `assigneeSet`; thêm `getClaimableStatuses(viewer, projectId)`, `saveClaimableStatuses(viewer, projectId, statuses, at)`. Event: không. ADR: không (theo mẫu ADR-0029 của `viewing_project`).

## UI
Không có canvas Design Artifact (phiên cloud không có agent `designer`; GATE 2 tự duyệt theo quyền uỷ): chip theo mẫu nhóm Mở/Đóng/Tất cả (`BacklogFilters`), hộp theo mẫu `Dialog` + checkbox của 131.

- Hàng lọc thứ hai `backlog-filters-extra` (dưới ô tìm và nhóm Trạng thái):
  - Nhóm "Status" (nhãn `t-label`), chỉ hiện khi `statusOptions` không rỗng: mỗi chip `backlog-status-option` (`data-status`, `aria-pressed`), chữ = tên Status + số `backlog-status-count`.
  - Nút bật/tắt `backlog-unassigned` "Chưa assign ai" (`aria-pressed`).
  - Nút bật/tắt `backlog-claimable` "Việc có thể nhận" (`aria-pressed`) và nút ghost `backlog-claimable-edit` "Chọn Status" (mở hộp).
- "Việc có thể nhận" bật: nhóm Mở/Đóng/Tất cả, chip Status, `backlog-unassigned` có `disabled`; dòng `backlog-claimable-note`: "Đang mở, chưa ai nhận, Status: {danh sách, nối bằng ', '}." Chưa chọn Status: thay danh sách bằng khối `backlog-claimable-unset` "Bạn chưa chọn Status có thể nhận cho board này." + câu "Chọn các Status mà việc ở đó có thể nhận (vd việc chưa bắt đầu)." + nút `backlog-claimable-setup` "Chọn Status".
- Hộp `claimable-dialog`, h2 "Status có thể nhận", câu "Lựa chọn lưu riêng cho bạn và cho board {tên board}." Mỗi Status một checkbox `claimable-status-option` (`data-status`), chữ = tên Status (thứ tự như chip; thứ tự lưu = thứ tự tick); board chưa có Status nào → `claimable-no-status` "Board này chưa có Status nào trong lần quét gần nhất." Nút `claimable-save` "Lưu" (primary), `claimable-cancel` "Huỷ"; lỗi `claimable-error` "Không lưu được, hãy thử lại." Lưu xong: đóng hộp, bật "Việc có thể nhận" (nếu chưa bật), làm mới Backlog.
- Dòng Backlog: thêm `data-status` (khi có) và `data-assigned` (`"true"` | `"false"` | `"unknown"`); trong hàng meta: chip `backlog-row-status` (tên Status, trung tính) và `backlog-row-assignees` (`@a, @b`, hoặc "Chưa ai nhận"; không biết thì không có phần tử).
- Danh sách rỗng khi có bộ lọc Status / Chưa assign ai / Việc có thể nhận (không tìm chữ): `backlog-empty` với `data-filtered="true"`, chữ "Không có issue khớp bộ lọc." và câu phụ "Bỏ bớt bộ lọc để xem thêm."

## Ngoài phạm vi
- Lưu chip Status / "Chưa assign ai" theo người (135 "lưu bộ lọc riêng từng người").
- Thứ tự chip theo thứ tự option trên GitHub; lọc "không có Status".
- Lọc theo một người được assign cụ thể ("assign cho tôi" đã có ở Inbox tab Liên quan, 107).
- Inbox: không đổi.

## Câu hỏi mở
- (không — user đã chốt phạm vi lưu; các điểm tự chốt ghi ở "Cần user xác nhận" của chiến dịch: thứ tự chip theo tên, không biết assignee thì không coi là chưa ai nhận, lựa chọn không xoá khi gỡ board, bộ lọc khác bị tắt khi "Việc có thể nhận" bật)

## Kế hoạch implement
1. Migration `0041` + test; domain `claimable-status.ts`, `knownAssignees` + test; repository (`listOnBoard` thêm cột, `get/saveClaimableStatuses`) + test.
2. Use case `SaveClaimableStatuses` + test; read model `BacklogQuery` + test; route `GET` thêm tham số, `PUT /api/backlog/claimable-statuses` + bảng route + wiring hai nhánh `composition-root.ts`.
3. Web: `api.ts` (DTO, `putClaimableStatuses`), `backlog-filter-logic.ts` + test, route search, `BacklogFilters` hàng thứ hai, hộp `ClaimableStatusDialog`, dòng hiện Status/assignee, copy.
4. Hướng dẫn tool translator, thuật ngữ, roadmap ✅, whats-new.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-23 | Orchestrator tự phân tích (agent `analyst` chưa đăng ký trong phiên cloud); uỷ toàn bộ → spec approved. 1b bỏ qua (D-8) |
| 2 Design | 2026-12-23 | Không có Design Artifact / agent `designer` trong phiên cloud: UI theo mẫu thanh lọc 023 và hộp 131, tự duyệt theo quyền uỷ |
| 3 Khoá hành vi | 2026-12-23 | Orchestrator tự viết `e2e/specs/134-backlog-status-unassigned.spec.ts` (6 test, agent `e2e-writer` chưa đăng ký); không chạy được đỏ tại chỗ (máy cloud không có Chromium); `pnpm e2e:lock` theo quyền uỷ (`node scripts/e2e-lock.mjs write`) |
| 4 Implement | 2026-12-23 | Orchestrator tự làm theo kế hoạch 1–3 (agent `implementer` chưa đăng ký). Repository, read model, use case chạy thử tại chỗ bằng Node (`--experimental-transform-types`, `node:sqlite`) khớp AC-1–AC-4. Hộp "Status có thể nhận" không ghi số cạnh tên (số của chip phụ thuộc bộ lọc đang bật). Không đổi e2e đã khoá nào; sửa hai test unit cũ theo hình DTO mới (`app.test.ts` 023 AC-6, `backlog.test.ts` 023/010) |
| 5 Verify | 2026-12-23 | Không `pnpm install` trên cloud: typecheck, unit, e2e giao CI của PR #45 |
| 5b Dùng thử | – | Bỏ qua: phiên cloud không có trình duyệt cho `user-tester` |
| 6 Review | 2026-12-23 | Tự review diff (agent `reviewer` chưa đăng ký): route `self` kiểm phạm vi trong `UnitOfWork` như 048; chỉ đọc dữ liệu đã có của board người xem được xem; không log, không event; lọc phía server trước trần 1000. Không còn must-fix |
| 6b Có gì mới | 2026-12-23 | Có note (`translator`, everyone); orchestrator tự soạn theo `.claude/agents/whats-new-writer.md` (agent chưa đăng ký) |
| 7 PR | 2026-12-23 | Chung PR #45 của chiến dịch; GATE 4 tự duyệt theo quyền uỷ toàn bộ |
