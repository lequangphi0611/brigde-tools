# 120b — Người thêm / admin sửa quy tắc đóng của board

- Trạng thái: done
- Tool: translator
- Context: **Tracking** (quyết định thuần quyền sửa, use case `ChangeCloseRule` + `InspectCloseRule`, áp quy tắc mới ở chu kỳ poll kế tiếp); HTTP translator (2 route `scoped` mới); web translator (feature mới hộp sửa quy tắc đóng, nút ở đầu Backlog cho member là người thêm); web khu Quản trị (`/admin/projects`: nút mở hộp trong ô Thao tác của hàng board)
- Cần UI: **có** (một hộp sửa quy tắc đóng dùng chung admin/member, một nút trong hàng board của `/admin/projects`, một nút ở đầu Backlog). Mục UI để trống chờ bước design (GATE 1 Câu 9: đặc tả bằng chữ, không canvas, như 118/120a/119)

> **Nguồn:** dòng 120b của `docs/product/roadmap.md` (dòng 254: "Người thêm / admin sửa quy tắc đóng (field Status, giá trị đóng); cắt được", Tracking, UI có, cỡ S–M, phụ thuộc 120a); epic `docs/product/epics/member-self-serve.md`: Nhật ký QĐ 4 (dòng 11: "người thêm sửa được quy tắc đóng và gỡ board khi không còn ai khác (ngoài admin) được xem"), dòng "Trả lời mục 13" câu 2 (dòng 13: tách 120 thành 120a / **120b (sửa quy tắc đóng, cắt được)**), dòng cuối Nhật ký (dòng 15: thứ tự 120a → 119 → 120b); mục 5 dòng 53 ("Chưa có … sửa quy tắc đóng sau wizard (không route nào ngoài `POST /api/projects/inspect`, `POST /api/projects`)"); mục 6 M4 dòng 104 ("**Sửa quy tắc đóng** (field Status / giá trị đóng) cho admin và người thêm", Tracking, UI có, S–M, phụ thuộc 120a); mục 7 dòng 131 (đường cắt: "Admin gỡ rồi thêm lại board để đổi quy tắc"); mục 8 dòng 142 (ADR D cho 118–120b, bổ sung ADR-0023, ADR-0021, ADR-0031); mục 9 (không có dòng 120b); mục 12 câu 6 dòng 174 ("Sửa quy tắc đóng thì tính lại `ProjectIssue.closed` ngay hay ở chu kỳ poll sau?").
>
> **Đã đọc (2026-12-16, nhánh `claude/clever-wright-5uj7vv`, HEAD `758ec90`):** `CLAUDE.md`, `.claude/agents/analyst.md`, `.claude/skills/feature/SKILL.md`, `docs/features/_template.md`; epic member-self-serve (toàn bộ), roadmap dòng 240–256; spec 120a (Hiện trạng, Phản biện, D-1…D-10, Re-lock, UI-1…UI-6, Ngoài phạm vi), spec 119 (đầu spec, D-1, D-8, UI-4, UI-5, data-testid, GATE 2, migration `0038`), spec 118 (Phản biện mục 10); ADR-0053 (mục lục), ADR-0056 (mục lục, "Để mở" dòng 65: "Sửa quy tắc đóng trên màn project (120b)"); `docs/domain/ubiquitous-language.md` (dòng 11, 12, 16, 26, 45, 62, 63), `bounded-contexts/tracking.md` (invariant 118/120a/119). Code: `tools/translator/contexts/tracking/domain/{close-rule.ts, suggest-close-rule.ts, effective-closed.ts, tracking-decision.ts, issue.ts (dòng 1–80), project-removal.ts (dòng 1–57)}`, `application/{poll-cycle.ts (toàn bộ), poll-round.ts (dòng 1–80), add-project.ts, inspect-project.ts, sync-configured-projects.ts}`, `infrastructure/sqlite-tracking-repository.ts` (các dòng có `status_field`/`closed_statuses`), migration `0010-project-issue.sql`; `tools/translator/http/translator-api.ts` (dòng 375–490); `server/api-route.ts` (dòng 1–40); `composition-root.ts` (dòng 1405, 1507–1515, 1583–1593); `tools/translator/queries/backlog.ts` (dòng 14–126, chỗ có `closed`/`addedByMe`); `tools/translator/test-harness/fakes.ts` (`describeProject`, `failNext`); web `tools/translator/features/add-project/{rules-form.ts, RulesStep.tsx}` + danh sách file, `features/backlog/BacklogRow.tsx` (`data-closed`), `app/admin/projects/` (danh sách file), `apps/app/web/CLAUDE.md` (luật import feature, mục 120a); e2e `e2e/support/harness.ts` (`SeedIssue`, `ProjectSpec`, `BoardSeed`, danh sách hàm), `120a-admin-projects-remove-board.spec.ts` (dòng 217–247, 296–346, các dòng `toHaveText`/`toHaveCount`/`toEqual`), `118-member-add-board.spec.ts` (dòng có `backlog-add-project`), `023-board-backlog.spec.ts` (dòng 114–120, 199–239), `117-…` dòng 361, 371, `031-…` dòng 219; `grep -l "wizard-rules-"` trên `e2e/specs/`.
>
> **Đọc thêm khi cập nhật theo GATE 1 (2026-12-16, HEAD `8e964e1`):** `apps/app/src/tools/translator/contexts/tracking/domain/project-removal.ts` (toàn bộ: `ProjectRemovalDenial`, `ProjectAudienceOf`, thứ tự của `projectRemovalDecision`), `application/project-audience.port.ts` (`ProjectAudience`, `NO_AUDIENCE`), `application/remove-project.ts` (dòng 1–110: `audience.audienceOf([project.id]).get(project.id) ?? NO_AUDIENCE`, dùng cả trong `RemoveProject` lẫn `PreviewProjectRemoval`), `apps/app/src/contexts/identity-access/application/read-project-audience.ts` (dòng 16: `memberIds` gồm member đang khoá); web `features/project-removal/{project-removal-logic.ts (`canRemoveFromBacklog`, `removeErrorIsFinal`), project-removal-copy.ts (`denied.shared_with_others`, `errors.shared_with_others`)}`, `features/backlog/BacklogPage.tsx:124`; spec 120a AC-6 (dòng 158–166), UI-6 (dòng 359–363); e2e `120a-admin-projects-remove-board.spec.ts:575–632` (AC-6: hộp `denied` `shared_with_others`, nút Huỷ thành "Đóng", link mời tạo bằng `POST /api/admin/invites`).

## User story
- Là **admin**, tôi muốn sửa field Status và các giá trị coi là đã đóng của một board app đang theo dõi, để sửa quy tắc đặt sai lúc thêm (hoặc board đổi cột trên GitHub) mà không phải gỡ rồi thêm lại board (mất dữ liệu, lấy mốc lại).
- Là **member đã thêm một board**, tôi muốn tự sửa quy tắc đóng của board đó, để issue ở cột "xong" của nhóm không còn hiện là đang mở (và không bị dịch, báo) mà không phải nhờ admin.

## Hiện trạng (dữ kiện, đọc repo 2026-12-16)
- **Quy tắc đóng** (`CloseRule { statusField, closedStatuses }`, `domain/close-rule.ts`) lưu ở hai cột của `tracked_project`: `status_field TEXT NOT NULL DEFAULT 'Status'`, `closed_statuses TEXT NOT NULL DEFAULT '[]'` (JSON mảng tên option) — migration `0010-project-issue.sql` dòng 3–4. `TrackedProject extends CloseRule`. "Không dùng field" được lưu là `{ statusField: "Status", closedStatuses: [] }` (`toCloseRule(null, [])`, `suggest-close-rule.ts`); khi `closedStatuses` rỗng thì quét không đọc field (`scanStatusField` trả `null`).
- **Ghi quy tắc** hiện chỉ có ba đường: wizard thêm board (`AddProject` → `insertProject` / `reactivateProject` với `toCloseRule(input.statusField, input.closedStatuses)`; `statusField = null` mà có `closedStatuses` → `invalid closed_without_field`), đồng bộ cấu hình (`SyncConfiguredProjects` → `updateProjectConfig` khi quy tắc của `config.json` khác hàng đang lưu, **mỗi lần khởi động**, chỉ hàng `source = config`), và theo dõi lại. Không route nào sửa quy tắc sau khi thêm (epic mục 5 dòng 53).
- **Áp quy tắc** chỉ ở chu kỳ poll: `PollRound` đọc `ConfiguredProjects.list()` (DB) **mỗi đầu vòng** và dựng `PollCycle` mới với `project` (gồm `CloseRule`) của hàng (`poll-round.ts` dòng 5–8, 38–40). Trong chu kỳ: `trackingDecision` tính `closedHere = isIssueClosed(stamp, project)` cho **mọi** issue của lần quét (`tracking-decision.ts:44`); pha ghi gọi `recordMembership` cho mọi issue đã lưu (kể cả quyết định `unchanged`, `skip_closed`), ghi `project_issue.closed` và đóng hiệu lực `issue.closed` khi khác (`poll-cycle.ts:204–206, 258–266`). Vậy quy tắc mới tự được áp cho toàn board ở **vòng poll kế tiếp**, không cần code tính lại riêng.
- **App không lưu Status của từng issue**: chỉ `project_issue.closed` (đã áp quy tắc) và `issue.closed` (đóng hiệu lực); `issue_card` chỉ có repo, number, url, title, `ghUpdatedAt`. Tính lại `closed` "ngay" khi lưu quy tắc là không làm được nếu không gọi GitHub (quét board) trong request.
- **Chu kỳ đang chạy** giữ quy tắc đã đọc lúc dựng (`deps.project`); pha ghi đọc lại hàng project (`ensured`, 120a) nhưng không đọc lại quy tắc. Đổi quy tắc giữa chu kỳ → chu kỳ đó ghi theo quy tắc cũ, vòng sau sửa.
- **Đánh thức poll**: nhánh thật có `scheduler.wake()` (`composition-root.ts:1592`, sau khi thêm board): chạy vòng mới ngay, đang chạy thì gộp thành một vòng ngay sau. Nhánh fake (`composition-root.ts:1405`) không có scheduler: vòng chỉ chạy khi `harness.runPoll()`.
- **Không có event "đóng/mở"**: issue chuyển đóng chỉ đổi cờ; worker dịch bỏ qua job của issue đóng khi tới lượt (`translation-worker.ts:342`, lý do `closed`). Issue chuyển mở theo quy tắc mà mốc GitHub không đổi → quyết định `unchanged` → không lấy chi tiết, không event (issue chỉ có mốc vẫn chỉ có mốc).
- **Danh sách field/option của board** lấy bằng `GitHubGateway.describeProject(ref)` (`singleSelectFields`), như bước Kiểm của wizard (`InspectProject`, trả kèm `suggestCloseRule`). Route `POST /api/projects/inspect` là `POST` dù không ghi DB vì chạy lệnh ngoài theo yêu cầu (`translator-api.ts:376`). Fake: `describeProject` trả một field single select (option theo `seedBoard.statusOptions`), lỗi theo `harness.failGitHub` (`fakes.ts:181`).
- **Wizard, bước "Cột đã đóng"**: logic thuần `features/add-project/rules-form.ts` (`initialRules`, `selectField`, `toggleOption`, `rulesPayload`, `rulesSummary`) và component `RulesStep.tsx` (testid `wizard-rules-field`, `wizard-rules-field-choice`, `wizard-rules-field-none`, `wizard-rules-option`). Bốn e2e đã khoá dùng `wizard-rules-*`: `013b-project-wizard.spec.ts`, `048-single-viewing-project.spec.ts`, `118-member-add-board.spec.ts`, `120a-admin-projects-remove-board.spec.ts`.
- **Màn project của admin** (120a): `/admin/projects`, khối `admin-projects-list`, hàng `admin-project-row` (`data-seq`, `data-source`), ô Thao tác (`span.sr-only` "Thao tác", 120px) chứa `admin-project-remove` (board `app`) hoặc `admin-project-config-note` (board `config`). **119 (đang làm, chưa có code)** đổi ô Thao tác: rộng **152px**, công tắc `admin-project-restricted` (+ dòng trạng thái, `admin-project-restricted-error`) **trên** nút gỡ / ghi chú cấu hình, mọi board; lượt tự cấp `admin-project-self-grants` trong ô Board dưới dòng nguồn; đoạn `admin-projects-restricted-help` sau câu dẫn khối; migration `0038`, ADR-0057 (119 spec UI-4, UI-5, D-1, D-8).
- **Backlog** (120a UI-6): đầu Backlog có nhóm hành động bên phải gồm `backlog-add-project` rồi `backlog-remove-project` (chỉ member là người thêm: `project.addedByMe` của `GET /api/backlog`, `!useIsAdmin()`). Backlog đếm mở/đóng theo **đóng trên board** (`backlog-count-closed`, `data-closed` trên `backlog-row`).
- **Route:** `scoped` nhận `POST`/`PUT`/`DELETE`, không `GET`; handler bắt buộc kiểm phạm vi (ngoài phạm vi = 404 như không tồn tại; ADR-0053). `projectSeqOf(c)` có sẵn (`translator-api.ts:181`). Tín hiệu đẩy của `scoped` 2xx: mọi chủ đề translator (ADR-0053 QĐ 5).

## Phản biện story (analyst)
1. **Không mâu thuẫn vision/epic, không trùng.** Đúng QĐ 4 và mục 13 câu 2. 120a đã ghi "Sửa quy tắc đóng (120b)" ở Ngoài phạm vi; 119 cũng vậy. Không story khác sửa quy tắc đóng. Đường cắt (epic dòng 131) vẫn đúng: không làm 120b thì gỡ rồi thêm lại.
2. **"Tính lại ngay" không làm được rẻ** (epic mục 12 câu 6): app không lưu Status từng issue, nên "ngay" nghĩa là gọi `gh` quét board trong request (chậm với board lớn, lỗi GitHub lẫn vào lỗi lưu, đua với chu kỳ đang chạy). Đường poll đã tính lại mọi issue của lần quét theo quy tắc của hàng. Đề xuất: **áp ở chu kỳ poll kế tiếp + nhánh thật `wake()` ngay sau khi lưu thay đổi** (Câu hỏi 1). Hệ quả phải nói rõ trên UI: Backlog/Inbox đổi sau lần quét kế tiếp, không phải lúc bấm Lưu.
3. **QĐ 4 đọc được hai cách**: "người thêm sửa được quy tắc đóng và gỡ board khi không còn ai khác (ngoài admin) được xem" — điều kiện "không còn ai khác" gắn với cả hai hay chỉ gỡ? Dòng roadmap/epic của 120b ("cho admin và người thêm") không kèm điều kiện; sửa quy tắc đảo lại được, không xoá dữ liệu. Nhưng nó đổi Backlog/Inbox và việc dịch/báo của **mọi** người xem board. **Đã chốt ở GATE 1 (Câu 2): đọc sát chữ QĐ 4**: điều kiện "không còn ai khác (ngoài admin) được xem" áp cho **cả** sửa quy tắc đóng, giống hệt điều kiện gỡ board của 120a (cùng `ProjectAudience`, cùng lý do `shared_with_others`; tính member đang khoá và link mời còn hiệu lực). Người thêm mà board đã chia sẻ thì nhờ admin sửa; admin (phạm vi `all`) sửa được bất kể người xem. User có thể nới sau (khi đó chỉ bỏ một bước trong D-1 và đổi AC-4).
4. **Board nguồn `config`**: `SyncConfiguredProjects` ghi đè quy tắc mỗi lần khởi động khi khác `config.json` → sửa từ UI sẽ bị hoàn tác lặng lẽ. Đề xuất: **không sửa từ UI** (như gỡ ở 120a), admin sửa `config.json` (Câu hỏi 3).
5. **Issue "mở ra" do đổi quy tắc** (bỏ bớt cột đóng): issue chỉ có mốc (đã thấy đóng lúc lấy mốc hoặc lúc phát hiện) vẫn chỉ có mốc, không báo, không tự dịch (quyết định `unchanged`, không event). Đúng tinh thần "issue cũ không được báo" (120a UI-3); người xem bấm "Tải nội dung" ở Backlog như dòng chỉ có mốc khác (117). Phương án khác (coi là issue mới → báo hàng loạt) tốn dịch và gây ồn. Đề xuất giữ hiện trạng, chỉ khoá bằng test (Câu hỏi 4). Ngược lại issue "đóng lại" do thêm cột đóng: job chờ của nó bị worker bỏ qua khi tới lượt (hiện trạng), không huỷ chủ động.
6. **Đóng hiệu lực xuyên board**: sửa quy tắc của P2 đổi `issue.closed` của issue cũng nằm trên P1 (đóng hiệu lực = đóng trên mọi board đang tính). `recordMembership` đã tính lại; Backlog của P1 (đếm theo **đóng trên board** của P1) không đổi. Chỉ cần test, không code mới.
7. **Tên field/option đã lưu không còn trên board** (đổi tên cột trên GitHub): poll hiện cảnh báo `status_field_missing` / coi option không khớp là mở. Hộp sửa phải cho thấy giá trị đã lưu không còn (để người dùng chọn lại) chứ không lặng lẽ bỏ (Câu hỏi 10 nhỏ, mặc định ở D-6).
8. **Không cần migration, không cần ADR mới.** Quy tắc đã có cột; không thêm lịch sử "ai sửa, lúc nào" (chỉ dòng log). Quyết định của 120b (quyền sửa, board `config`, lúc áp) ghi thành mục "Bổ sung 120b" ở ADR-0056 (Accepted; "Để mở" dòng 65 đã nêu 120b) và thêm route vào danh sách route `scoped` của ADR-0053 khi implement. Migration `0039` và ADR-0058 **không dùng** (Câu hỏi 11).
9. **Tránh đụng 119 ở ô Thao tác** của `/admin/projects`: nút sửa quy tắc là phần tử **riêng**, testid riêng (`admin-project-close-rule`), không lồng trong `label` của công tắc 119, không thay hay đổi chữ nút gỡ / ghi chú cấu hình của 120a; đặt giữa khối công tắc 119 (kể cả `admin-project-restricted-error`) và nút `admin-project-remove`; không có ở board `config` (D-8, Câu hỏi 7).
10. **Cỡ: S–M (≈ 0,75–1 ngày)**, khớp roadmap. Backend (quyết định thuần, 2 use case, 2 route, log, `wake`) ≈ S; web (tách phần chọn field/cột của wizard thành phần dùng chung, hộp sửa 5 trạng thái, 2 nút) ≈ S–M. **Hai lượt implementer** (bước 1–4, 5–7). Không đề xuất tách.

## Quyết định thiết kế (đã chốt ở GATE 1, 2026-12-16)

### D-1. Quyết định quyền sửa (Tracking domain, thuần)
- `closeRuleEditDecision(project: { source, addedBy }, editor: { userId, scope }, audience: ProjectAudienceOf)` → `{ ok: true }` | `{ ok: false, reason: "config_project" | "not_adder" | "shared_with_others" }`. `ProjectAudienceOf` (`{ memberIds, activeInviteCount }`) là kiểu có sẵn của 120a (`domain/project-removal.ts`), đọc qua port `ProjectAudience` (`application/project-audience.port.ts`, không đổi). Đặt cạnh `projectRemovalDecision` (file `domain/project-removal.ts` hoặc file mới `domain/close-rule-edit.ts`: implementer chọn).
- Thứ tự (**giống hệt `projectRemovalDecision`**, GATE 1 Câu 2): `source = config` → `config_project` (mọi vai trò) → phạm vi `all` → ok → `addedBy?.userId !== editor.userId` (kể cả `addedBy = null`) → `not_adder` → `audience.memberIds` có id khác `editor.userId` hoặc `audience.activeInviteCount > 0` → `shared_with_others` → ok.
- "Người xem khác" tính đúng như 120a D-6: `memberIds` = tài khoản vai trò `member` có hàng quyền board (tool `translator`), **kể cả đang khoá**; `activeInviteCount` = số link mời còn hiệu lực có board trong quyền mẫu `translator`; admin không nằm trong `memberIds` (vai trò khác) nên không tính. Implementer có thể cho hai hàm dùng chung một hàm nội bộ (cùng thứ tự, cùng lý do), nhưng giữ hai tên công khai và hai kiểu lý do riêng (`ProjectRemovalDenial` không đổi).
- Kiểm "trong phạm vi" làm ở use case trước hàm này (ngoài phạm vi = `project_not_found`, không lộ lý do), như 120a D-1.

### D-2. Use case `InspectCloseRule` (Tracking application, đọc + GitHub, không ghi)
- `InspectCloseRule.run(seq, viewer: { userId, scope })` → `{ kind: "ok", seq, title, rule: { statusField: string | null, closedStatuses }, fields: SelectableField[], suggestion }` | `{ kind: "project_not_found" }` | `{ kind: "denied", reason, seq }` | `{ kind: "github_failed", reason }`.
- Thứ tự: tìm hàng đang theo dõi theo `seq` (không có, hoặc phạm vi `only` mà `!inScope` → `project_not_found`); `audience = ProjectAudience.audienceOf([id]).get(id) ?? NO_AUDIENCE` (như `PreviewProjectRemoval`); D-1 (từ chối → `denied`, **không gọi GitHub**); `describeProject(ref)` ngoài transaction (`GitHubFailure` → `github_failed`; `project_not_found` của GitHub cũng là `github_failed` với lý do đó: board còn trong app nhưng GitHub không thấy); `suggestion = suggestCloseRule(fields)`.
- `rule.statusField = null` khi `closedStatuses` rỗng (dạng "không dùng field" của wizard; ngược của `toCloseRule`).

### D-3. Use case `ChangeCloseRule` (Tracking application, ghi)
- `ChangeCloseRule.run(seq, input: { statusField: string | null, closedStatuses }, editor: { userId, scope })` → `{ kind: "changed", seq, changed: boolean, closedCount }` | `{ kind: "invalid", reason: "closed_without_field" }` | `{ kind: "project_not_found" }` | `{ kind: "denied", reason, seq }`.
- `statusField = null` mà `closedStatuses` khác rỗng → `invalid closed_without_field` (như `AddProject`). Quy tắc = `toCloseRule(statusField, closedStatuses)` (khử trùng theo tên chuẩn hoá).
- Một `UnitOfWork`: tìm hàng (như D-2) → `audience` (như D-2, đọc lại trong transaction như `RemoveProject`) → D-1 → so với quy tắc đang lưu (cùng phép so `sameRule` của `SyncConfiguredProjects`: cùng `statusField`, cùng mảng theo thứ tự); khác → port mới `TrackingRepository.setCloseRule(projectId, rule)` (chỉ `UPDATE tracked_project SET status_field, closed_statuses`), `changed: true`; giống → không ghi, `changed: false`.
- **Không** đụng `baselined_at`, `seq`, `source`, "Thêm bởi", `project_issue`, `issue`, job, toast; **không** gọi GitHub (tin danh sách của bước D-2 như `AddProject` tin bước Kiểm); **không** phát event (Câu hỏi 6).
- Hai lần lưu đua (hai tab, admin và người thêm): lần sau thắng (không khoá lạc quan).
- Người thêm mở hộp lúc chỉ mình xem (`ready`), rồi admin cấp board cho member khác hoặc tạo link mời có board, rồi người thêm bấm Lưu → `denied shared_with_others` (D-1 tính lại lúc lưu), không ghi.

### D-4. Áp quy tắc mới (epic mục 12 câu 6; Câu hỏi 1)
- Không tính lại `project_issue.closed` / `issue.closed` lúc lưu. **Vòng poll kế tiếp** dựng `PollCycle` từ hàng project (đã có) → mọi issue của lần quét tính lại theo quy tắc mới qua `recordMembership` (đã có). Không sửa `PollCycle`/`PollRound`; chỉ thêm test khoá hành vi.
- Nhánh thật: route ghép gọi `scheduler.wake()` khi `changed: true` (như thêm board). Nhánh fake: không có scheduler, e2e dùng `harness.runPoll()`.
- Chu kỳ đang chạy lúc lưu ghi theo quy tắc cũ; `wake()` gộp thành một vòng ngay sau → vòng đó sửa (chấp nhận, chỉ test).
- Issue mở ra do quy tắc mới mà mốc GitHub không đổi: không lấy chi tiết, không event, không job, không toast (hiện trạng `unchanged`; Câu hỏi 4). Issue đóng lại do quy tắc mới: chỉ đổi cờ; job đang chờ bị worker bỏ qua khi tới lượt (hiện trạng).
- Board chưa lấy mốc (vừa thêm, chưa quét): quy tắc mới dùng ngay cho chu kỳ lấy mốc.

### D-5. HTTP

| Route | Mức | Kết quả |
|---|---|---|
| `POST /api/projects/:seq/close-rule/inspect` | `scoped`, thân rỗng hoặc `{}`, luôn kèm `Content-Type: application/json` (router không cho `POST` + `bodyOptional`, ADR-0044 chống CSRF; sửa ở lượt 1) | 200 `{ seq, title, rule: { statusField: string \| null, closedStatuses: string[] }, fields: [{ name, options: string[] }], suggestion: { statusField: string \| null, closedStatuses: string[] } }` \| 404 `{ error: "project_not_found" }` \| 409 `{ error: "config_project" \| "not_adder" \| "shared_with_others" }` \| 502 `{ error: "github_failed", reason }` (kể cả `reason: "project_not_found"` của GitHub; khác 404 của app) |
| `PUT /api/projects/:seq/close-rule` | `scoped` | thân strict `{ statusField: string (≥ 1 ký tự) \| null, closedStatuses: string[] (mỗi mục ≥ 1 ký tự, trần số mục và byte như `POST /api/projects`) }`; 200 `{ seq, rule: { statusField \| null, closedStatuses }, changed: boolean }` \| 400 `{ error: "invalid_input" \| "closed_without_field" }` \| 404 `project_not_found` \| 409 `{ error: "config_project" \| "not_adder" \| "shared_with_others" }` |

- `:seq` không phải số nguyên dương → 404 (`projectSeqOf`). Member không có translator → 403 ở cả hai. Ngoài phạm vi → 404 (như không tồn tại).
- `inspect` là `POST` theo tiền lệ `POST /api/projects/inspect` (chạy `gh` theo yêu cầu) và vì `scoped` không nhận `GET`.
- Đăng ký không đụng route có sẵn: `PUT /api/projects/manage/seen` (120a), `PUT /api/projects/:seq/restricted` (119), `DELETE /api/projects/:seq` (120a) — khác đoạn cuối hoặc phương thức; thêm vào test bảng route.
- Tín hiệu đẩy 2xx của `PUT`: như mọi route `scoped` (mọi chủ đề translator). Lưu không đổi gì (`changed: false`) vẫn 200.

### D-6. Hộp sửa: dữ liệu ban đầu và giá trị đã lưu không còn trên board (web, thuần)
- Form ban đầu = quy tắc **đang lưu** (không phải gợi ý): field đang lưu có trong `fields` → chọn field đó, các option đã lưu có trong field (theo thứ tự của GitHub); quy tắc "không dùng field" → `field = null`.
- Tên đã lưu không còn trên board: field đã lưu không có trong `fields` → form `field = null` + cảnh báo nêu tên field cũ; option đã lưu không có trong field → bỏ khỏi form + cảnh báo nêu các tên đó. Cảnh báo nói rõ: lưu thì quy tắc theo những gì đang chọn. Không có tên lạ → không cảnh báo.
- Nút Lưu bật cả khi form không đổi (server trả `changed: false`, không `wake`); designer có thể chọn tắt nút khi không đổi (GATE 2).
- Gợi ý (`suggestion`) chỉ dùng cho nhãn "Gợi ý" cạnh field như wizard, không chọn sẵn.
- Phần chọn field/cột tái dùng logic `rules-form.ts` và DOM của `RulesStep` (tách thành phần dùng chung nhận tiền tố testid; đặt ở `tools/translator/shared/` vì ≥ 2 feature dùng, hoặc xuất qua `index.ts` của `add-project`: implementer chọn theo luật import của `apps/app/web/CLAUDE.md`). **DOM và testid `wizard-rules-*` của wizard không đổi** (4 e2e đã khoá).

### D-7. Log (`projects-line.ts`; chỉ mã, số, `userId`)
- `[projects] CLOSE_RULE project=<seq> by=<userId> field=<set|none> closed=<n> changed=<true|false>`; `[projects] CLOSE_RULE DENIED reason=<config_project|not_adder|shared_with_others> project=<seq> by=<userId>`; `[projects] CLOSE_RULE NOT_FOUND by=<userId>`; `[projects] CLOSE_RULE INVALID reason=closed_without_field by=<userId>`; inspect: `[projects] CLOSE_RULE INSPECT OK|DENIED|NOT_FOUND|FAIL reason=<…> project=<seq> by=<userId>` (`DENIED` cùng ba lý do trên). Không ghi số member hay số link mời (như `REMOVE DENIED` của 120a). **Không** tên field, tên option, owner, URL, title (tên cột có thể là dữ liệu công ty). Cập nhật bảng log ở `docs/operations/README.md` khi implement.

### D-8. Yêu cầu cho designer (không phải thiết kế)
- **`/admin/projects`, ô Thao tác của `admin-project-row`** (chỉ board `source = app`): nút `admin-project-close-rule` (đề xuất `Button variant="secondary"`, chữ ngắn kiểu "Quy tắc đóng", `aria-label="Sửa quy tắc đóng của board {name}"`). **Vị trí: dưới khối công tắc "Hạn chế" của 119** (`admin-project-restricted` + dòng trạng thái + `admin-project-restricted-error`), **trên** nút `admin-project-remove` (nút nguy hiểm ở cuối); cột dọc, `gap` như 119; hẹp ≤ 899px: thứ tự trong hàng ngang `flex-wrap` = công tắc, nút này, nút gỡ. Giữ độ rộng cột 152px của 119 (chữ nút xuống dòng được), không thêm cột. Board `config`: **không** nút (giữ `admin-project-config-note` của 120a như cũ, không đổi chữ). Không thêm gì vào ô Board, ô "Thêm bởi", ô "Member được xem", câu dẫn khối, `admin-projects-restricted-help`. Nếu 119 chưa merge lúc implement 120b: nút đứng đầu ô, trên nút gỡ.
- **Đầu Backlog** (member là người thêm: `project.addedByMe && !useIsAdmin()`, cùng điều kiện `canRemoveFromBacklog` của 120a): nút `backlog-close-rule` (đề xuất `variant="ghost"`, chữ "Quy tắc đóng") trong nhóm hành động bên phải, **giữa** `backlog-add-project` và `backlog-remove-project`. **Nút không phụ thuộc người xem khác**, giống hệt `backlog-remove-project` của 120a (UI-6: "Không phụ thuộc người xem khác (hộp giải thích khi bị từ chối)"): board đã chia sẻ thì nút vẫn hiện, bấm thì hộp ở `denied` `shared_with_others`. `GET /api/backlog` không thêm trường. Admin không có nút này ở Backlog (Câu hỏi 5).
- **Hộp `close-rule-dialog`** (dùng chung admin/member; `data-seq`, `data-state="loading|error|ready|denied|gone|saved"`, `data-reason` khi `denied`): mỗi lần mở gọi `POST /api/projects/:seq/close-rule/inspect` (không cache, như xem trước gỡ của 120a), chỉ tin bản tải sau khi mở. Nội dung `ready`: quy tắc đang lưu (dòng tóm tắt kiểu `rulesSummary`: "Field trạng thái" / "Cột đã đóng"), phần chọn field + cột (D-6) với testid riêng `close-rule-field` (`data-value`), `close-rule-field-choice` (`data-field`), `close-rule-field-none`, `close-rule-option` (`data-option`), cảnh báo `close-rule-stale` (D-6), ghi chú `close-rule-apply-note` (áp dụng từ lần quét board kế tiếp, vài giây tới vài phút; issue đã thấy trước đó không được báo hay tự dịch lại khi mở ra theo quy tắc mới), nút `close-rule-save`, `close-rule-cancel`. `loading`: chỉ Huỷ. `error` (GitHub lỗi / mạng): `close-rule-load-error` + `close-rule-retry`, **không** nút Lưu (Câu hỏi 8). `denied` (`data-reason="config_project|not_adder|shared_with_others"`): câu theo `data-reason`, không nút Lưu, `close-rule-cancel` chữ "Đóng" (như hộp gỡ 120a); câu `shared_with_others` nói board đã được cấp cho người khác hoặc có trong link mời còn hiệu lực nên chỉ admin sửa được, nhờ admin (cùng ý câu `denied.shared_with_others` của 120a, không số member, không nêu link). `gone` (404): board không còn được theo dõi. Lỗi khi lưu: `close-rule-error` (`data-error-code`: `config_project` | `not_adder` | `shared_with_others` | `project_not_found` | `closed_without_field` | `unknown`); 409 và 404 bỏ nút Lưu, Huỷ thành "Đóng" (như `removeErrorIsFinal` của 120a); `closed_without_field` và `unknown` giữ nút Lưu. Câu `shared_with_others` khi lưu: board vừa được cấp cho người khác hoặc thêm vào link mời còn hiệu lực, nhờ admin sửa. Thành công: `data-state="saved"` (`role="status"`, quy tắc mới + nhắc áp ở lần quét kế tiếp; `changed: false` → câu "Quy tắc không đổi"), nút "Đóng"; không đóng hộp tự động (không thêm câu báo nào vào khối của 120a/119 hay Backlog).
- Copy theo `copyRoleOf(useIsAdmin())`: member không có `config.json`, lệnh, `GH_HOST`, số member; câu lỗi GitHub của member dùng `githubReasonHintMember` (như 117/118).
- Không testid nào bắt đầu bằng `nav-admin-` (e2e 068 AC-1, 120a AC-2). Không đụng testid/chữ của 119: `admin-project-restricted*`, `admin-project-self-grant*`, `admin-projects-restricted-help`.

## Acceptance criteria
Quy ước e2e (như 118/120a/119): sau `reset` có admin mặc định (phiên sẵn), `org:fake/1` (`seq` 1, "Fake Project", nguồn `config`), danh sách owner rỗng. **P2** = `org:fake/2` "Bảng thứ hai" (URL `https://ghes.example/orgs/fake/projects/2`), nạp bằng `harness.seedBoard` với `statusOptions: ["Todo", "Doing", "Done", "Verified"]` và ba issue mở trên GitHub: **I_TODO** (Status Todo), **I_DONE** (Done), **I_VER** (Verified). "mem1 thêm P2" = admin "Đặt owner" `["fake"]`, mem1 gọi `POST /api/projects { url, statusField: "Status", closedStatuses: ["Done"] }` (P2 `seq` 2) rồi `harness.runPoll()` (lấy mốc: Backlog P2 đếm mở 2, đóng 1). "mem1" = member có translator, `projects: []` (được cấp P2 khi thêm); "mem2" = member có translator, chỉ `org:fake/1`. Copy là đề xuất (designer chốt); `data-testid`, URL, mã lỗi HTTP là hợp đồng. Cần kiểm ở bước e2e: `seedBoard` gọi lại cho cùng project có thay danh sách option không (AC-6); không thì e2e-writer đề xuất hàm harness.

```gherkin
Scenario: AC-1 Admin mở hộp sửa quy tắc đóng của board app; board cấu hình không có nút
  Given mem1 thêm P2
  When admin mở "/admin/projects"
  Then hàng data-seq="2" có "admin-project-close-rule"; hàng data-seq="1" không có "admin-project-close-rule" và vẫn có "admin-project-config-note" như 120a
  And trong ô Thao tác của hàng 2, "admin-project-close-rule" đứng trước "admin-project-remove" (thứ tự DOM)
  When admin bấm "admin-project-close-rule" ở hàng 2
  Then "close-rule-dialog" data-seq="2" sang data-state="ready"
  And "close-rule-field" data-value="Status"; bốn "close-rule-option" Todo, Doing, Done, Verified theo thứ tự đó; chỉ Done được chọn
  And không có "close-rule-stale"; có "close-rule-apply-note"
  When admin bấm "close-rule-cancel"
  Then hộp đóng, focus về "admin-project-close-rule" của hàng 2; không request PUT nào tới /api/projects/2/close-rule

Scenario: AC-2 Admin lưu quy tắc mới: Backlog đổi sau lần quét kế tiếp, không trước
  Given mem1 thêm P2; admin mở hộp sửa quy tắc của hàng 2
  When admin chọn thêm "Verified" và bấm "close-rule-save"
  Then "close-rule-dialog" data-state="saved" nêu cột đã đóng "Done, Verified" và nhắc áp dụng từ lần quét kế tiếp
  And PUT trả 200 { seq: 2, rule: { statusField: "Status", closedStatuses: ["Done", "Verified"] }, changed: true }
  And Backlog P2 (admin, "/backlog?project=2") chưa đổi: "backlog-count-closed" 1, dòng I_VER data-closed="false"
  When harness.runPoll()
  Then Backlog P2: "backlog-count-closed" 2; I_DONE, I_VER data-closed="true"; I_TODO data-closed="false"
  And harness.toasts() không có mục mới so với trước khi lưu

Scenario: AC-3 Bỏ field: chỉ issue đóng trên GitHub là đã đóng; issue mở ra không được báo hay tự dịch
  Given mem1 thêm P2; sau lần lấy mốc, nạp thêm vào P2 issue I_NEW_DONE (Status Done, mở trên GitHub, updatedAt sau mốc); harness.runPoll() (I_NEW_DONE lưu chỉ có mốc vì đóng theo quy tắc)
  When admin mở hộp sửa quy tắc của hàng 2, chọn "close-rule-field-none", bấm "close-rule-save"
  Then PUT trả rule { statusField: null, closedStatuses: [] }, changed true
  When harness.runPoll()
  Then Backlog P2: "backlog-count-closed" 0; dòng I_NEW_DONE data-closed="false" và data-loaded="false"
  And harness.toasts() không có toast của I_NEW_DONE; "/queue" của admin không có job của I_NEW_DONE

Scenario: AC-4 Người thêm sửa quy tắc khi chỉ mình (và admin) được xem; board đã chia sẻ thì chỉ admin sửa
  Given mem1 thêm P2 (chỉ mem1 được cấp P2; admin không tính là người xem khác)
  When mem1 mở "/backlog?project=2"
  Then thấy "backlog-close-rule" (đứng trước "backlog-remove-project")
  When mem1 bấm "backlog-close-rule", chọn thêm "Verified", bấm "close-rule-save"
  Then "close-rule-dialog" data-state="saved"; hộp không chứa "config.json" và không có số member
  When harness.runPoll()
  Then Backlog P2 của mem1 có "backlog-count-closed" 2
  When mem1 mở lại hộp (data-state="ready"), bỏ chọn "Verified"; admin cấp P2 cho mem2 (harness.setAccess: org:fake/1, org:fake/2); mem1 bấm "close-rule-save"
  Then "close-rule-error" data-error-code="shared_with_others"; không còn "close-rule-save"; "close-rule-cancel" có chữ "Đóng"
  When mem1 tải lại "/backlog?project=2"
  Then vẫn thấy "backlog-close-rule" (nút không phụ thuộc người xem khác, như "backlog-remove-project" của 120a)
  When mem1 bấm "backlog-close-rule"
  Then "close-rule-dialog" data-state="denied" data-reason="shared_with_others", có câu nhờ admin sửa; không có "close-rule-save"; "close-rule-cancel" có chữ "Đóng"; hộp không chứa "config.json" và không có số member
  And POST /api/projects/2/close-rule/inspect và PUT /api/projects/2/close-rule { statusField: "Status", closedStatuses: ["Done"] } (phiên mem1) trả 409 { "error": "shared_with_others" }
  And mem2 mở "/backlog?project=2" không thấy "backlog-close-rule"; inspect và PUT (phiên mem2) trả 409 { "error": "not_adder" }
  And admin mở "/backlog?project=2" không thấy "backlog-close-rule"; PUT /api/projects/2/close-rule { statusField: "Status", closedStatuses: ["Done"] } (phiên admin) trả 200 changed true (phạm vi all sửa được bất kể người xem)
  And mem2 gọi PUT /api/projects/3/close-rule (board không tồn tại) trả 404 { "error": "project_not_found" }; mem1 gọi PUT /api/projects/1/close-rule (ngoài phạm vi) trả 404 { "error": "project_not_found" }
  Given admin bỏ P2 khỏi quyền của mem2 (harness.setAccess: org:fake/1); admin tạo link mời có translator + org:fake/2 (POST /api/admin/invites, như 120a AC-6)
  Then POST /api/projects/2/close-rule/inspect và PUT /api/projects/2/close-rule (phiên mem1) vẫn trả 409 { "error": "shared_with_others" }

Scenario: AC-5 Board nguồn cấu hình không sửa được từ UI
  When admin gọi PUT /api/projects/1/close-rule { statusField: "Status", closedStatuses: ["Done"] }
  Then trả 409 { "error": "config_project" }; POST /api/projects/1/close-rule/inspect trả 409 { "error": "config_project" }
  And harness.runPoll() rồi Backlog P1 không đổi so với trước

Scenario: AC-6 Hộp sửa: lỗi GitHub, giá trị đã lưu không còn trên board, board vừa gỡ
  Given mem1 thêm P2
  When harness.failGitHub(1, "network") rồi admin mở hộp sửa quy tắc của hàng 2
  Then "close-rule-dialog" data-state="error" có "close-rule-load-error", không có "close-rule-save"
  When admin bấm "close-rule-retry"
  Then data-state="ready"
  When P2 được nạp lại với statusOptions ["Todo", "Doing", "完了", "Verified"] và admin mở lại hộp
  Then "close-rule-stale" nêu "Done"; không "close-rule-option" nào được chọn
  When mem1 gỡ P2 (DELETE /api/projects/2, chỉ mình xem) trong lúc hộp của admin mở, rồi admin bấm "close-rule-save"
  Then "close-rule-error" data-error-code="project_not_found"
  When admin mở "/admin/projects" lại
  Then không có hàng data-seq="2"

Scenario: AC-7 HTTP: kiểm thân, mã lỗi, quyền
  Then PUT /api/projects/2/close-rule với thân thiếu trường, trường thừa, statusField "" hay option "" → 400 { "error": "invalid_input" }
  And { statusField: null, closedStatuses: ["Done"] } → 400 { "error": "closed_without_field" }
  And `:seq` "abc" / "0" → 404 project_not_found; member không có translator → 403 ở cả hai route
  And inspect khi GitHub lỗi → 502 { error: "github_failed", reason }; GitHub không thấy board → 502 reason "project_not_found"
  And lưu cùng quy tắc đang có → 200 changed false
  And bảng route: hai route mới là `scoped`; PUT /api/projects/manage/seen vẫn tới handler 120a; DELETE /api/projects/:seq vẫn tới handler 120a

Scenario: AC-8 Quyết định quyền sửa (thuần)
  Then closeRuleEditDecision: source config → config_project (cả phạm vi all, kể cả audience có người khác); phạm vi all, source app → ok (kể cả addedBy null, người khác thêm, audience { memberIds [9], 2 }); phạm vi only, addedBy null → not_adder; phạm vi only, addedBy là người khác → not_adder (kể cả audience có người khác: not_adder đứng trước)
  And người thêm + audience { memberIds [], 0 } → ok; { memberIds [người thêm], 0 } → ok; { memberIds [người thêm, 9], 0 } → shared_with_others; { memberIds [9], 0 } → shared_with_others; { memberIds [người thêm], 1 } → shared_with_others
  And với cùng đầu vào, closeRuleEditDecision và projectRemovalDecision trả cùng kết quả (bảng ca dùng chung)

Scenario: AC-9 ChangeCloseRule / InspectCloseRule (SQLite)
  Then ChangeCloseRule ghi đúng status_field, closed_statuses (khử trùng theo tên chuẩn hoá, giữ lần đầu); "không dùng field" lưu { "Status", [] }
  And không đổi baselined_at, seq, source, added_by_user_id, added_at, removed_at, hàng project_issue, issue, job, toast
  And quy tắc giống quy tắc đang lưu → changed false, không UPDATE
  And denied (config_project, not_adder, shared_with_others) / project_not_found / invalid không ghi gì; InspectCloseRule denied (cả shared_with_others) / project_not_found không gọi describeProject
  And người xem lấy từ port ProjectAudience (fake trong test): người thêm + audience có member khác (kể cả member đang khoá, theo adapter 120a) hoặc link mời → denied shared_with_others; project vắng trong kết quả audienceOf → coi như không ai (NO_AUDIENCE) → changed
  And InspectCloseRule trả rule.statusField null khi closedStatuses rỗng

Scenario: AC-10 Chu kỳ poll áp quy tắc mới cho mọi issue của lần quét
  Given board đã lấy mốc, issue đã lưu với project_issue.closed theo quy tắc cũ, mốc GitHub không đổi
  When đổi quy tắc rồi chạy vòng poll
  Then project_issue.closed của mọi issue tính lại theo quy tắc mới (kể cả quyết định unchanged, skip_closed); issue.closed tính lại theo đóng hiệu lực trên các board đang tính (issue cũng nằm trên board khác)
  And không event IssueDiscovered / ContentChanged nào cho issue mở ra do quy tắc; issue chỉ có mốc vẫn chỉ có mốc
  And chu kỳ đã dựng trước khi đổi quy tắc ghi theo quy tắc cũ; vòng sau theo quy tắc mới
  And bỏ field (closedStatuses rỗng) → lần quét không yêu cầu Status field (scanStatusField null); thêm field không có trên board → cảnh báo status_field_missing như hiện tại

Scenario: AC-11 Nhánh thật đánh thức poll khi quy tắc đổi
  Then route ghép ở composition root gọi scheduler.wake() đúng một lần khi changed true; không gọi khi changed false, denied, not_found, invalid

Scenario: AC-12 Log
  Then các dòng D-7 đúng định dạng (DENIED với cả ba lý do config_project, not_adder, shared_with_others, cả CLOSE_RULE và CLOSE_RULE INSPECT); không chứa tên field, tên option, owner, URL, title, số member, số link mời

Scenario: AC-13 Logic web thuần
  Then form ban đầu từ quy tắc đã lưu (D-6) gồm ca field/option không còn trên board và ca "không dùng field"
  And câu theo data-state / data-reason (config_project, not_adder, shared_with_others) / data-error-code (gồm shared_with_others) và theo vai trò (copy member không có config.json, lệnh, GH_HOST, số member)
  And ánh xạ phản hồi: 409 shared_with_others của inspect → denied; của PUT → lỗi khi lưu shared_with_others, bỏ nút Lưu (như 409 khác và 404); unknown giữ nút Lưu
  And điều kiện nút Backlog (member là người thêm, không phải admin; không phụ thuộc người xem khác, cùng kết quả canRemoveFromBacklog) và nút ở hàng admin (chỉ board app)

Scenario: AC-14 Không đổi hành vi đã khoá
  Then 013b, 048, 118, 120a (gồm mọi "wizard-rules-*", "admin-project-*", "backlog-remove-project", "backlog-add-project"), 023, 031, 117, 068 chạy xanh không đổi một dòng, trừ 118:60 (câu member ở bước Xác nhận của wizard, user duyệt re-lock 2026-12-16 23:13Z, GATE 2 câu 1)
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e | `e2e/specs/120b-edit-close-rule.spec.ts` |
| AC-2 | e2e | `e2e/specs/120b-edit-close-rule.spec.ts` |
| AC-3 | e2e | `e2e/specs/120b-edit-close-rule.spec.ts` |
| AC-4 | e2e | `e2e/specs/120b-edit-close-rule.spec.ts` |
| AC-5 | e2e | `e2e/specs/120b-edit-close-rule.spec.ts` |
| AC-6 | e2e | `e2e/specs/120b-edit-close-rule.spec.ts` |
| AC-7 | unit + integration HTTP | test HTTP của translator (cạnh `tools/translator/http/`), `apps/app/src/server/api-route.test.ts` |
| AC-8 | unit | `apps/app/src/tools/translator/contexts/tracking/domain/close-rule-edit.test.ts` (hoặc `project-removal.test.ts` nếu đặt chung) |
| AC-9 | integration SQLite | `apps/app/src/tools/translator/contexts/tracking/application/change-close-rule.test.ts`, `inspect-close-rule.test.ts`, `infrastructure/sqlite-tracking-repository.test.ts` (`setCloseRule`) |
| AC-10 | unit | `apps/app/src/tools/translator/contexts/tracking/application/poll-cycle.test.ts`, `poll-round.test.ts` |
| AC-11 | unit (wiring) | test wiring ở composition root (implementer đặt tên, mẫu `composition-root.*.wiring.test.ts`) |
| AC-12 | unit | `apps/app/src/tools/translator/contexts/tracking/application/projects-line.test.ts` |
| AC-13 | unit | test cạnh feature web mới của translator và `apps/app/web/src/app/admin/projects/` |
| AC-14 | e2e có sẵn | các file đã khoá nêu ở AC-14 (chạy trong `pnpm verify`) |

**6 AC cần e2e mới** (AC-1…AC-6, một file `e2e/specs/120b-edit-close-rule.spec.ts`, đề xuất mỗi AC một test như 120a). AC-3 theo Câu 4, AC-4 theo Câu 2 (cách đọc chặt QĐ 4: người thêm chỉ sửa khi không còn ai khác ngoài admin được xem), AC-5 theo Câu 3 — cả ba đã chốt ở GATE 1. Tổng 14 AC (6 e2e mới, 7 unit/integration, 1 e2e có sẵn).

### Re-lock e2e đã khoá
Mục 9 của epic **không có dòng 120b**. Đã rà bằng grep (HEAD `758ec90`), **không file nào phải re-lock** nếu giữ các ràng buộc sau. Thực tế khi làm: re-lock 118:60 (câu member ở bước Xác nhận, user duyệt 23:13Z) và re-lock e2e của chính 120b (`inspect()` gửi thân `{}`, 6ec3220, ADR-0044).
- `wizard-rules-*` (`grep -l` trả `013b-project-wizard.spec.ts`, `048-single-viewing-project.spec.ts`, `118-member-add-board.spec.ts`, `120a-admin-projects-remove-board.spec.ts`): tách phần chọn field/cột thành phần dùng chung **không đổi DOM, testid, chữ** của bước "Cột đã đóng" trong wizard (D-6).
- `120a-admin-projects-remove-board.spec.ts`: khẳng định trên hàng là `toContainText` (tên, ref, nguồn: dòng 318–320, 328–330) và trên phần tử con theo testid (`:321–344`); không đếm nút trong hàng, không so nguyên văn cả hàng. Nút mới thêm chữ vào hàng nhưng không làm sai `toContainText`. `:309` so thứ tự khối `admin-projects-list`, `member-owners` (không đổi). `:392` mảng `nav-admin-*` (không testid mới có tiền tố đó). Không e2e nào gọi `/api/projects/:seq/close-rule*` hay so nguyên thân `GET /api/projects/manage` / `GET /api/backlog` (120b không đổi hai thân này).
- Đầu Backlog: `118-member-add-board.spec.ts:419, 439, 580`, `117-member-open-load-issue.spec.ts:361, 371`, `031-translator-member-readonly.spec.ts:219`, `013b-project-wizard.spec.ts:203` chỉ khẳng định theo testid `backlog-add-project`; 120a `:539, 568, 572, 616` theo testid `backlog-remove-project`. Nút mới chỉ hiện cho member là người thêm (harness cấp quyền không ghi "Thêm bởi"), admin không có.
- `023-board-backlog.spec.ts:199`, `013a-multi-project-model.spec.ts:42`, `027-issue-side-panel.spec.ts:183` đặt quy tắc qua `harness.setProjects` (board `config`): 120b không đổi đường đồng bộ cấu hình.
- **Sau GATE 1 Câu 2 (rà lại 2026-12-16, HEAD `8e964e1`):** `grep -rln "close-rule\|closeRule\|close_rule" e2e/` không trả file nào; `grep -rn "shared_with_others" e2e/specs` chỉ trả `120a-admin-projects-remove-board.spec.ts:590, 602, 628` (hộp gỡ và `DELETE /api/projects/2`). 120b không đổi `projectRemovalDecision`, `ProjectRemovalDenial`, `DELETE /api/projects/:seq`, `GET /api/projects/:seq/removal`, hộp `project-remove-confirm`, `canRemoveFromBacklog` hay thân `GET /api/backlog` (nút `backlog-close-rule` dùng `addedByMe` có sẵn) → **vẫn không re-lock**. `e2e/specs.lock.json` không có mục 119/120b.
- **Chưa kiểm được:** e2e của 119 chưa khoá (chưa có file `e2e/specs/119-*`). Khi 119 khoá, e2e-writer của 120b rà lại các khẳng định của 119 trên ô Thao tác (nếu 119 so thứ tự/đếm phần tử trong ô, nút mới có thể làm đỏ → phải đặt nút theo đúng D-8 hoặc báo user).

## Tác động domain
- Thuật ngữ (→ `ubiquitous-language.md`, thêm khi implement; analyst không sửa file dùng chung lúc 119 đang làm song song): mới **Sửa quy tắc đóng** (`ChangeCloseRule`, `PUT /api/projects/:seq/close-rule`, `closeRuleEditDecision`), **Kiểm quy tắc đóng** (`InspectCloseRule`, `POST /api/projects/:seq/close-rule/inspect`). Sửa dòng "Quy tắc close" (dòng 45): admin và người thêm sửa được sau khi thêm (board `app`), áp ở chu kỳ poll kế tiếp; dòng "Đồng bộ cấu hình project" (dòng 16): quy tắc board `config` chỉ sửa trong `config.json`.
- Aggregate / invariant (draft cho `bounded-contexts/tracking.md`, thêm khi implement): **Invariant (120b):** quy tắc đóng chỉ sửa được ở board `source = app`, bởi phạm vi `all`, hoặc bởi người thêm (`addedBy`) trong phạm vi **khi không còn ai khác ngoài admin được xem** (không member nào khác, kể cả đang khoá, được cấp board; không link mời còn hiệu lực có board) — cùng điều kiện gỡ board của 120a (QĐ 4, `ProjectAudience`); sửa quy tắc chỉ đổi `status_field`/`closed_statuses`, không ghi `project_issue`/`issue`, không phát event, không gọi GitHub; `project_issue.closed` và đóng hiệu lực theo quy tắc mới từ chu kỳ poll kế tiếp; issue mở ra do quy tắc mới không được phát hiện lại (không báo, không job).
- Event: không có event mới.
- Port mới hoặc đổi: `TrackingRepository.setCloseRule(projectId, rule)`; `TranslatorApiDeps` thêm `inspectCloseRule`, `changeCloseRule`. `GitHubGateway` không đổi (dùng `describeProject`). `ProjectAudience` (port 120a) dùng lại không đổi: `InspectCloseRule`, `ChangeCloseRule` nhận nó như `RemoveProject`/`PreviewProjectRemoval`; composition root (thật và fake) truyền cùng adapter.
- Migration: **không** (số `0039` không dùng).
- ADR: **không ADR mới** (ADR-0058 không dùng). Khi implement: mục "Bổ sung 120b" ở ADR-0056 (quyền sửa, board `config`, áp ở poll kế tiếp + `wake`; gạch dòng "Để mở" 65) và thêm hai route vào danh sách route `scoped` của ADR-0053 (Câu hỏi 11).

## UI (nếu có)
Không canvas (GATE 1, Câu 9): một hộp dùng chung admin/member, một nút trong ô Thao tác của hàng board ở `/admin/projects`, một nút ở đầu Backlog. Chỉ token có sẵn, không token mới, không primitive mới. Primitive dùng lại: `Dialog` (`wide`, `busy`, `data-*`), `Button` (`primary`, `secondary`, `ghost`), `Notice` (`error`, `warning`), `StatusBadge` (`neutral`, nhãn "Gợi ý" như wizard), `IconSliders`; `Facts`/`Fact` của feature `status` (qua `index.ts`, như `ConfirmStep` của wizard); phần chọn field/cột tách từ `RulesStep` (UI-4). Hộp theo mẫu `ProjectRemoveDialog` của 120a (cùng dáng tiêu đề, dòng chờ, Notice lỗi tải + Thử lại, dòng lỗi `role="alert"` trên hàng nút, Huỷ thành "Đóng" khi không còn việc để làm). Implementer chụp ảnh tự kiểm (sáng/tối, rộng/hẹp ≤ 899px).

**Giữ nguyên (không đổi chữ, testid, DOM, hành vi):** bước "Cột đã đóng" của wizard (`wizard-step-rules`, mọi `wizard-rules-*`, mọi câu trong bước, mặc định theo gợi ý; 4 e2e đã khoá); của 120a: `admin-project-row` (`data-seq`, `data-source`), `admin-project-remove` (chữ, `aria-label`, vẫn là phần tử cuối của ô khi là board `app`), `admin-project-config-note`, hộp `project-remove-confirm`, câu dẫn trang và khối, `backlog-add-project`, `backlog-remove-project`, `canRemoveFromBacklog`; của 119: `admin-project-restricted` (+ dòng trạng thái), `admin-project-restricted-error`, `admin-project-self-grant*`, `admin-projects-restricted-help`, độ rộng cột Thao tác 152px. Không thêm gì vào ô Board, "Thêm bởi", "Member được xem", câu dẫn khối, Backlog (ngoài nút), Inbox.

**Quy tắc chọn biến thể (như 117, 118, 120a):** `copyRoleOf(useIsAdmin())`: `true` → admin, `false` hoặc chưa biết phiên → member. Copy member không có `config.json`, lệnh (`gh …`, `pnpm …`), `GH_HOST`, đoạn `code`, "xem log của app", số member hay link mời cụ thể (khớp `OPS_WORDS` của e2e 118). Gợi ý hình dạng code (implementer chọn tên, AC-13): `inspectResultOf(status, json)`, `saveResultOf(status, json)` (như `previewOf`/`removeResultOf` của 120a), `initialEditRules(fields, rule)` → `{ form, stale }`, `selectFieldForEdit(fields, rule, name)`, `closeRuleDialogView({ name, role, inspect, saveError, saved })`, `closeRuleErrorIsFinal(code)`, `canEditCloseRuleFromBacklog({ isAdmin, addedByMe })` (cùng kết quả `canRemoveFromBacklog`).

### UI-1. Nút "Quy tắc đóng" trong ô Thao tác của `/admin/projects`
- **Chỉ hàng `data-source="app"`.** Board `config`: không nút; ô giữ công tắc 119 + `admin-project-config-note` như cũ.
- `Button variant="secondary" data-testid="admin-project-close-rule" aria-label="Sửa quy tắc đóng của board {name}"`, chữ "Quy tắc đóng" (`{name}` = `projectName(row)`, như `aria-label` của nút gỡ; tên truy cập chứa chữ hiển thị). Không icon. Rộng theo chữ (`align-self: flex-start`, như nút gỡ), không kéo full cột; chữ xuống dòng được nếu cột chật (cột 152px, nội dung 128px: "Quy tắc đóng" vừa một dòng ở cỡ chữ của `Button`).
- **Thứ tự DOM trong ô** (cột dọc, `gap: var(--space-2)` như 119): `label` công tắc `admin-project-restricted` (119) → `admin-project-restricted-error` (119, khi có) → **`admin-project-close-rule`** → `close-rule-dialog` (khi mở; `<dialog>` ở top layer nên không chiếm chỗ) → `admin-project-remove` → `project-remove-confirm` (khi mở). Nút nguy hiểm vẫn cuối. Hộp đặt trong ô của hàng (như hộp gỡ) để locator theo hàng dùng được.
- **Hẹp ≤ 899px** (thẻ, ô Thao tác cuối thẻ, hàng ngang `flex-wrap` của 119): công tắc → nút này → nút gỡ, căn trái, `gap` như 119.
- **119 chưa merge lúc implement:** nút là phần tử đầu ô, trên nút gỡ; ô dùng cột dọc `gap: var(--space-2)` (cột vẫn 120px của 120a: "Quy tắc đóng" vẫn vừa); khi 119 vào thì theo thứ tự trên.
- Mỗi trang một hộp mở một lúc (state `ruleSeq` riêng cạnh `openSeq` của hộp gỡ). Đóng hộp: focus về `admin-project-close-rule` của hàng đó; hàng không còn (board vừa gỡ) → `h2` của khối (mở rộng `FocusTarget` của `ProjectListBlock` thêm `{ to: "close-rule", seq }`, cùng cơ chế focus sau khi hộp rời DOM).
- Đóng hộp ở `gone` hoặc sau lỗi lưu `project_not_found`: `invalidateQueries` khoá `["admin","projects","manage"]` (hàng biến mất; AC-6). Đóng ở trạng thái khác: không làm mới (lưu quy tắc không đổi gì trên bảng).

### UI-2. Nút "Quy tắc đóng" ở đầu Backlog (member là người thêm)
- Điều kiện: `!useIsAdmin() && project.addedByMe` (cùng kết quả `canRemoveFromBacklog`). **Không phụ thuộc người xem khác**: board đã chia sẻ vẫn có nút, bấm thì hộp ở `denied` `shared_with_others`. Admin không có (sửa ở `/admin/projects`); member không phải người thêm không có. `GET /api/backlog` không thêm trường.
- Vị trí: nhóm `styles.headActions` (flex, `gap: var(--space-2)`, `flex-wrap`), thứ tự `backlog-add-project` (khi có) → **`backlog-close-rule`** → `backlog-remove-project`. Header không render ở not-found/loading/error/`translator-no-board` nên nút cũng không; có cả khi board chưa quét (`backlog-not-scanned`), như nút gỡ.
- `Button variant="ghost" data-testid="backlog-close-rule"`: `IconSliders` (`aria-hidden`, như `IconX` của nút gỡ) + "Quy tắc đóng". Không `aria-label` (một board mỗi trang, tên board là tiêu đề trang).
- Bọc nút + hộp trong một `span` riêng (mẫu `RemoveBoardAction`), hộp `role="member"` đặt trong `span` đó. Đóng hộp: focus về `backlog-close-rule` (sau khi hộp rời DOM). Đóng ở `gone` hoặc sau lỗi lưu `project_not_found`: `invalidateQueries` khoá `backlogQueryKeyBase` (Backlog hiện `backlog-project-not-found`; nút không còn thì không ép focus, như 120a). Lưu thành công không điều hướng, không thêm câu báo ở Backlog (Backlog đổi sau lần quét, theo tín hiệu đẩy như mọi thay đổi của poll).

### UI-3. Hộp sửa quy tắc đóng (`close-rule-dialog`, chung admin và member)
`Dialog testId="close-rule-dialog" wide labelledBy=<h2> describedBy=<id thân theo state>` + `data-seq={seq}` + `data-state="loading|error|ready|denied|gone|saved"` + `data-reason` (chỉ khi `denied`: `config_project|not_adder|shared_with_others`). `initialFocus` = `['[data-testid="close-rule-cancel"]']`. Mỗi lần mở gọi `POST /api/projects/:seq/close-rule/inspect` (query tắt có khoá riêng mỗi lần mở, `gcTime: 0`, như xem trước gỡ của 120a; chỉ tin bản tải sau khi mở). Timeout phía web không ngắn hơn chờ `gh` phía server (mẫu `load` của Backlog). Tín hiệu đẩy hay focus cửa sổ **không** tải lại và không dựng lại form khi hộp đang mở. Đóng lúc đang tải: huỷ request (`AbortSignal`), kết quả về muộn bỏ qua.

**Tiêu đề** `h2.t-title-section` (`{name}` = tên ở nơi mở: `projectName(row)` hoặc `projectName(project)` của Backlog; không đổi theo `title` của phản hồi để tiêu đề không nhảy):

| `data-state` | Tiêu đề |
|---|---|
| `loading`, `error`, `ready`, `saved` | "Quy tắc đóng của board {name}" |
| `denied` | "Không sửa được quy tắc đóng của board {name}" |
| `gone` | "Board không còn được theo dõi" |

**`loading`:** `p.t-meta role="status" aria-busy="true"` muted `data-testid="close-rule-loading"`: "Đang đọc các field của board từ GitHub…". Hàng nút chỉ có `close-rule-cancel` "Huỷ".

**`error`** (inspect không ra `ready`/`denied`/`gone`): `Notice variant="error" role="alert" flush testId="close-rule-load-error"` + `data-error-code="github_failed|unknown"` + `data-reason={reason}` (chỉ khi `github_failed`), `actions`: `Button data-testid="close-rule-retry"` "Thử lại". **Không** có phần chọn field, không `close-rule-save` (GATE 1 Câu 8). Hàng nút: `close-rule-cancel` "Huỷ". Bấm Thử lại: về `loading`, tải mới, focus sang `close-rule-cancel` (nút Thử lại rời DOM).

| Trường hợp | Tiêu đề Notice | Thân |
|---|---|---|
| 502 `github_failed`, admin | "Không đọc được field của board từ GitHub" | `reason = "project_not_found"`: "GitHub không thấy board này: board có thể đã bị xoá, đổi số, hoặc tài khoản \`gh\` của app không còn quyền xem board. Kiểm tra board trên GitHub rồi thử lại." · lý do khác: `githubReasonHint(reason, "GH_HOST")` (câu có sẵn của wizard/Backlog; `host` là chữ `GH_HOST` như fallback của `hostOfUrl`, vì phản hồi inspect không có URL; GATE 2 điểm 4). Render qua `splitCode` (đoạn \`…\` thành `code`). |
| 502 `github_failed`, member | "App không đọc được field của board từ GitHub" | `reason = "project_not_found"`: "GitHub không thấy board này: board có thể đã bị xoá hoặc app không còn quyền xem board. Báo admin." · lý do khác: `githubReasonHintMember(reason)` (117). Không đoạn `code`. |
| mạng hỏng, 5xx, 400, phản hồi lạ (`unknown`; cả hai vai trò) | "Không tải được quy tắc đóng của board" | "Kiểm tra app còn chạy rồi thử lại." (`commonCopy.loadErrorBody`) |

401/403 để `session-expiry` lo như mọi trang.

**`ready`** (200). Thứ tự trong hộp:
1. Thân `p.t-body` (id thân): "App coi issue là đã đóng khi issue bị đóng trên GitHub, hoặc khi nằm ở một cột bạn chọn dưới đây. Issue đã đóng không được dịch hay báo, kể cả comment mới." (nguyên câu của bước "Cột đã đóng" trong wizard). Admin thêm câu thứ hai trong cùng `p`: "Quy tắc dùng chung cho mọi người xem board này." (member không có: board của member ở đây chỉ member đó và admin xem).
2. Quy tắc đang lưu: `p.t-label` muted (id tự sinh) "Quy tắc đang lưu", ngay dưới là `Facts testId="close-rule-current"` (`dl`, `aria-labelledby` = id nhãn) gồm `Fact label="Field trạng thái" testId="close-rule-current-field"` và `Fact label="Cột đã đóng" testId="close-rule-current-closed"`; giá trị = `rulesSummary({ field: rule.statusField, closed: rule.closedStatuses })` của quy tắc **đang lưu nguyên văn** (kể cả tên không còn trên board): "Không dùng field" / "Chỉ dùng trạng thái đóng của issue" khi `statusField = null`.
3. Cảnh báo tên lạ (chỉ khi có, D-6): `Notice variant="warning" role="note" flush testId="close-rule-stale"` + `data-kind="field|options"`, tiêu đề "Quy tắc đang lưu có tên không còn trên board", thân một `p`:
   - `field` (field đang lưu không có trong `fields`): "Field “{field}” không còn trên board (có thể đã đổi tên hoặc bị xoá trên GitHub), nên chưa field nào được chọn. Lưu thì quy tắc theo đúng những gì đang chọn dưới đây."
   - `options` (field còn, một số cột đang lưu không còn trong field): "Cột {list} không còn trong field “{field}” (có thể đã đổi tên hoặc bị xoá trên GitHub), nên đã bỏ chọn. Lưu thì quy tắc theo đúng những gì đang chọn dưới đây." · `{list}` = các tên trong ngoặc kép cong, nối bằng ", " (vd “Done”, “Đã xong”), theo thứ tự đang lưu.
   - So khớp (D-6): option so theo cùng phép chuẩn hoá của poll (`normalizeStatusName`: NFKC + trim + thường, `close-rule.ts`), khớp thì form dùng tên hiện có trên GitHub; field so đúng chữ (implementer kiểm lại cách quét tìm field theo tên và dùng cùng phép so). Không tên lạ → không có `close-rule-stale`.
4. Phần chọn field/cột (UI-4) với testid `close-rule-*`, form ban đầu = quy tắc đang lưu (D-6), không chọn sẵn theo gợi ý; nhãn "Gợi ý" (`StatusBadge tone="neutral"`) cạnh field gợi ý như wizard.
5. Ghi chú `p.t-meta` muted `data-testid="close-rule-apply-note"`: "Quy tắc mới áp dụng từ lần quét board kế tiếp (vài giây tới vài phút sau khi lưu), không phải ngay lúc bấm Lưu. Issue đã thấy trước đó mà mở ra theo quy tắc mới không được báo hay tự dịch lại; bấm Tải nội dung ở Backlog nếu cần đọc."
6. Dòng lỗi khi lưu (khi có, xem dưới).
7. Hàng nút (`flex`, `gap: var(--space-2)`, `flex-wrap`, như hộp gỡ): `Button variant="primary" data-testid="close-rule-save"` "Lưu quy tắc" / đang gửi "Đang lưu…" (`disabled`, `aria-busy="true"`); `Button variant="secondary" data-testid="close-rule-cancel"` "Huỷ".

- Nút Lưu bật cả khi form giống quy tắc đang lưu (D-6; server trả `changed: false`; GATE 2 điểm 3). Thân `PUT` = `rulesPayload(form)`.
- **Đang gửi:** hộp `busy`, `dismissible={false}` (Escape không đóng), Huỷ `disabled`, mọi radio/checkbox `disabled`; `data-state` giữ `ready`. Chống bấm hai lần bằng cờ đồng bộ (như 096), không dựa vào `isPending`.

**Lỗi khi lưu** (`PUT` không 200): `p.t-meta role="alert" data-testid="close-rule-error" data-error-code=<mã>`, chữ `--status-failed`, ngay trên hàng nút; hộp giữ `data-state="ready"`. Lỗi mất khi bấm Lưu lại.

| `data-error-code` | Câu | Sau lỗi |
|---|---|---|
| `shared_with_others` (chỉ member) | "Không lưu được: board vừa được cấp cho người khác hoặc thêm vào link mời còn hiệu lực, nên chỉ admin sửa được quy tắc đóng. Nhờ admin sửa." | bỏ `close-rule-save`, Huỷ thành "Đóng", form `disabled` |
| `not_adder` (chỉ member) | "Không lưu được: bạn không phải người thêm board này. Nhờ admin sửa quy tắc đóng nếu cần." | như trên |
| `config_project` | admin: "Không lưu được: board này khai báo trong config.json, chỉ sửa được quy tắc đóng trong file." · member: "Không lưu được: board này do admin khai báo trong cấu hình của app." | như trên |
| `project_not_found` | "Board không còn trong danh sách đang theo dõi, có thể vừa được gỡ ở nơi khác." | như trên; đóng thì nơi mở làm mới (UI-1, UI-2) |
| `closed_without_field` | "Không lưu được: chọn một field trạng thái trước khi chọn cột đã đóng." | giữ nút Lưu, form bật |
| `unknown` (mạng, 5xx, `invalid_input`, 200 hỏng, phản hồi lạ) | "Không lưu được quy tắc, hãy thử lại." | giữ nút Lưu, form bật |

Focus sau lỗi: mã kết thúc (bốn dòng đầu, `closeRuleErrorIsFinal`) → `close-rule-cancel` ("Đóng"); `closed_without_field`/`unknown` → `close-rule-save`. 401/403 để `session-expiry` lo.

**`denied`** (inspect 409; không phần chọn field, không `close-rule-save`, `close-rule-cancel` chữ "Đóng"): thân `p.t-body` (id thân) theo `data-reason`:

| `data-reason` | Thân |
|---|---|
| `shared_with_others` (member) | "Board này đã được cấp cho người khác hoặc có trong link mời còn hiệu lực, nên chỉ admin sửa được quy tắc đóng. Nhờ admin sửa nếu cần đổi cột đã đóng." |
| `not_adder` (member) | "Bạn không phải người thêm board này nên không sửa được quy tắc đóng. Nhờ admin sửa nếu cần đổi cột đã đóng." |
| `config_project`, admin | "Board này khai báo trong file cấu hình của app (config.json) nên không sửa quy tắc đóng ở đây được. Sửa statusField, closedStatuses của board trong file rồi khởi động lại app; app đọc lại quy tắc khi khởi động." |
| `config_project`, member | "Board này do admin khai báo trong cấu hình của app nên chỉ admin sửa được quy tắc đóng." |

(Admin không có nút ở board `config`, member chỉ có nút ở board mình thêm, nên `config_project` và `not_adder` chỉ gặp khi dữ liệu đổi giữa chừng; admin không bao giờ nhận `not_adder`/`shared_with_others`, D-1. `shared_with_others` là ca thường gặp của member: nút Backlog không phụ thuộc người xem khác.)

**`gone`** (inspect 404 `project_not_found`): thân `p.t-body` "Board này không còn trong danh sách đang theo dõi, có thể vừa được gỡ ở nơi khác." (nguyên câu 120a); nút "Đóng"; đóng thì nơi mở làm mới (UI-1, UI-2).

**`saved`** (`PUT` 200; hộp không tự đóng, không câu báo ở nơi khác): phần chọn field, cảnh báo, "Quy tắc đang lưu", ghi chú áp dụng và nút Lưu rời DOM; thay bằng `div role="status" data-testid="close-rule-saved" data-changed="true|false"` (id thân) gồm:
- `p.t-body`: `changed: true` → "Đã lưu quy tắc đóng." · `changed: false` → "Quy tắc không đổi."
- `Facts` (`Fact label="Field trạng thái" testId="close-rule-saved-field"`, `Fact label="Cột đã đóng" testId="close-rule-saved-closed"`), giá trị = `rulesSummary` của `rule` trong phản hồi (vd "Status" / "Done, Verified"; `statusField: null` → "Không dùng field" / "Chỉ dùng trạng thái đóng của issue").
- Chỉ khi `changed: true`, `p.t-meta` muted: "Backlog, Inbox và việc dịch, báo đổi theo quy tắc mới sau lần quét board kế tiếp (vài giây tới vài phút)."
- Hàng nút: chỉ `close-rule-cancel` chữ "Đóng"; focus chuyển vào nút này.

**Bàn phím, aria:** Tab đi theo thứ tự DOM ở trên (Thử lại hoặc radio → checkbox → Lưu → Huỷ). Nhóm radio field là một điểm Tab, mũi tên đổi field (hành vi gốc); checkbox Space. Không dùng `<form>`: Enter không lưu, chỉ nút Lưu. Escape = Huỷ/Đóng (trừ lúc đang gửi). Mở hộp: focus ở `close-rule-cancel` (như 120a), không nhảy vào radio khi tải xong (GATE 2 điểm 5). `aria-describedby` trỏ phần tử thân của state hiện tại (dòng chờ, Notice lỗi tải, `p` thân của `ready`/`denied`/`gone`, `close-rule-saved`). Trạng thái luôn có chữ (dòng chờ, nhãn "Gợi ý", câu lỗi, câu đã lưu), không chỉ màu. Không đặt `lang` cho tên field/cột (không biết ngôn ngữ, như wizard).

**Bề rộng:** `wide` (560px; `max-width: calc(100vw - 32px)`, `max-height: calc(100vh - 32px)` cuộn trong hộp của `Dialog`). Danh sách cột theo lưới có sẵn của phần chọn (1 cột dưới 900px, 2 cột từ 900px); tên dài xuống dòng. Hẹp: hàng nút `flex-wrap`, các `Notice` và `Facts` co theo hộp. Board nhiều cột: hộp cuộn, hàng nút cuộn theo (không ghim).

**Theme tối:** chỉ token có sẵn: chữ `--ink`/`--ink-muted`, lỗi `--status-failed`, viền nhóm `--border`, nền hộp `--bg`, nền phủ `--scrim`, Notice `error`/`warning`, `StatusBadge neutral`, nút `primary` `--ai`/`--on-ai`. Không màu mới.

### UI-4. Phần chọn field/cột dùng chung (wizard + hộp)
- Tách hai `fieldset` của `RulesStep` (field trạng thái; cột coi là đã đóng) thành một thành phần nhận: tiền tố testid (`"wizard-rules"` | `"close-rule"`), `name` của nhóm radio (wizard giữ `"wizard-rules-field"`; hộp dùng `useId`), `fields`, `suggestion` (nhãn "Gợi ý"), `form`, `disabled`, `onSelectField`, `onToggle`, và cờ hiện câu "Đã chọn sẵn theo tên cột thường gặp (Done, Closed, 完了…). Kiểm lại cho đúng board của bạn." (chỉ wizard; hộp không chọn sẵn nên không có câu này). `StepHeading` và câu thân của bước ở lại `RulesStep`. Chỗ đặt (`tools/translator/shared/` hay xuất qua `index.ts` của `add-project`): implementer chọn theo luật import (D-6).
- **DOM, testid, chữ của wizard không đổi một ký tự** (4 e2e đã khoá); kiểm bằng e2e 013b, 048, 118, 120a.
- Testid ở hộp: `close-rule-field` (`fieldset`, `data-value` = field đang chọn hoặc `""`), `close-rule-field-choice` (`data-field`), `close-rule-field-none`, `close-rule-option` (`data-option`). Các câu phụ dùng chung không đổi chữ: "Không dùng field (chỉ coi issue đóng trên GitHub là đã đóng)", "Board không có field chọn một (single select) nào, nên app chỉ dùng trạng thái đóng của issue.", legend "Cột coi là đã đóng trong “{field}”", "Field này chưa có lựa chọn nào.", "Chưa chọn cột nào: chỉ issue đóng trên GitHub được coi là đã đóng.".
- **Đổi field trong hộp** (logic riêng của hộp, không dùng `selectField` của wizard vì hàm đó chọn sẵn theo gợi ý): chọn "Không dùng field" → `{ null, [] }`; chọn lại đúng field đang lưu → khôi phục các cột đang lưu còn trên board (như form ban đầu); chọn field khác → chưa cột nào được chọn (GATE 2 điểm 2). Tick/bỏ tick dùng `toggleOption` có sẵn (giữ thứ tự của GitHub).

### data-testid
- Mới: `admin-project-close-rule`, `backlog-close-rule`, `close-rule-dialog` (`data-seq`, `data-state`, `data-reason`), `close-rule-loading`, `close-rule-load-error` (`data-error-code`, `data-reason`), `close-rule-retry`, `close-rule-current`, `close-rule-current-field`, `close-rule-current-closed`, `close-rule-stale` (`data-kind`), `close-rule-field` (`data-value`), `close-rule-field-choice` (`data-field`), `close-rule-field-none`, `close-rule-option` (`data-option`), `close-rule-apply-note`, `close-rule-error` (`data-error-code`), `close-rule-save`, `close-rule-cancel`, `close-rule-saved` (`data-changed`), `close-rule-saved-field`, `close-rule-saved-closed`. Không testid nào bắt đầu bằng `nav-admin-`.
- Dùng lại không đổi: `admin-projects-list`, `admin-project-row`, `admin-project-remove`, `admin-project-config-note`, mọi testid của 119 (`admin-project-restricted*`, `admin-project-self-grant*`, `admin-projects-restricted-help`), `project-remove-confirm` và con, `backlog-add-project`, `backlog-remove-project`, `backlog-project-title`, `backlog-project-not-found`, `backlog-not-scanned`, `backlog-count-closed`, `backlog-row` (`data-closed`), mọi `wizard-rules-*`.

### Cần duyệt ở GATE 2
1. **Câu cũ của wizard thành sai sau 120b** (ngoài D-8; lệch AC-14 và mục "Re-lock e2e đã khoá" nếu chọn mặc định). Bước Xác nhận của wizard (`ConfirmStep.tsx:41–46`) đang nói "Cột đã đóng chưa sửa được trong app. Muốn đổi sau này, nhờ admin." (member) / "… khai báo project trong \`config.json\`." (admin). **Mặc định: đổi cả hai** thành member: "Muốn đổi cột đã đóng sau này: bấm Quy tắc đóng ở đầu Backlog khi chỉ bạn và admin xem board; board đã cấp cho người khác thì nhờ admin." · admin: "Muốn đổi cột đã đóng sau này: bấm Quy tắc đóng ở hàng của board trong trang Project của khu Quản trị." và **re-lock `e2e/specs/118-member-add-board.spec.ts:60`** (hằng `MEMBER_CONFIRM_META`, khẳng định `toContainText` ở `:281`; câu mới qua được `expectNoOpsHint` ở `:282`); chỉ đổi giá trị hằng. Câu admin không bị e2e nào khoá (grep "khai báo project", "Muốn đổi sau" trên `e2e/`). Phương án: giữ nguyên câu cũ (AC-14 đúng nguyên văn, nhưng UI nói điều sai).
2. **Đổi field trong hộp không chọn sẵn theo gợi ý** (đọc chặt D-6 "không chọn sẵn"); quay lại field đang lưu thì khôi phục cột đang lưu. Phương án: như wizard (chọn field gợi ý thì tick sẵn cột gợi ý, kèm câu "Đã chọn sẵn…").
3. **Nút Lưu bật cả khi form không đổi** (mặc định D-6; lưu ra "Quy tắc không đổi."). Phương án: tắt nút khi form trùng quy tắc đang lưu và không có tên lạ (thêm logic so sánh, người dùng không thấy vì sao nút mờ).
4. **Host trong câu lỗi GitHub của admin là chữ `GH_HOST`** (như fallback `hostOfUrl`), vì phản hồi inspect (D-5) không có URL board. Phương án: thêm `url` vào phản hồi 200/502 của inspect (đổi hợp đồng D-5, AC-7).
5. **Focus:** mở hộp ở Huỷ (như 120a), không tự nhảy vào radio khi tải xong; sau Thử lại, lưu xong, lỗi kết thúc → `close-rule-cancel`; lỗi giữ nút Lưu → `close-rule-save`. Phương án: khi sang `ready` focus radio đang chọn (nhanh hơn với bàn phím, nhưng focus nhảy sau một lần tải có thể tới vài chục giây).
6. **`saved` thay form bằng tóm tắt**, chỉ còn nút "Đóng"; muốn sửa tiếp thì đóng và mở lại (tải field mới). Phương án: giữ form sau khi lưu (cần tính lại "Quy tắc đang lưu" và tên lạ từ phản hồi `PUT`).
7. **Lỗi lưu kết thúc (409, 404): form vẫn hiện nhưng `disabled`**, Lưu rời DOM, Huỷ thành "Đóng" (như `removeErrorIsFinal`). Phương án: ẩn form, chỉ còn câu lỗi.
8. **Chữ nút "Quy tắc đóng" ở cả hai nơi** (không động từ, để vừa một dòng ở cột 152px; `aria-label` admin "Sửa quy tắc đóng của board {name}" chứa chữ hiển thị). Phương án: "Sửa quy tắc đóng" (xuống hai dòng trong cột 152px).
9. **Ngoài D-8 (giữ hoặc bỏ từng mục):** câu thứ hai của thân `ready` cho admin ("Quy tắc dùng chung cho mọi người xem board này."); khối "Quy tắc đang lưu" + `close-rule-current*`; `close-rule-loading`; `data-kind` của `close-rule-stale`; `data-error-code`/`data-reason` của `close-rule-load-error` và câu riêng cho `reason: "project_not_found"`; `close-rule-saved` (`data-changed`) + `close-rule-saved-field`/`-closed`; câu "Backlog, Inbox và việc dịch, báo đổi …" ở `saved`; `IconSliders` trên nút Backlog; chữ "Lưu quy tắc"; vế "bấm Tải nội dung ở Backlog nếu cần đọc" của ghi chú áp dụng; tiêu đề `denied` "Không sửa được quy tắc đóng của board {name}".

**e2e đã khoá:** chỉ `e2e/specs/118-member-add-board.spec.ts:60` (dùng ở `:281`) đỏ, và chỉ khi chọn mặc định ở điểm 1. Đã rà theo mục "Re-lock e2e đã khoá" của spec (không lặp lại): wizard không đổi DOM/testid/chữ trong bước "Cột đã đóng"; 120a chỉ khẳng định theo testid và `toContainText` trên hàng; đầu Backlog chỉ theo testid `backlog-add-project`/`backlog-remove-project`, nút mới không hiện cho admin hay member chỉ được cấp. e2e 119 chưa khoá: khi khoá, rà lại thứ tự trong ô Thao tác (UI-1).

Không tự kiểm được: (a) render thật (sáng/tối, rộng/hẹp ≤ 899px) của nút trong cột 152px cạnh công tắc 119, nhóm ba nút ở đầu Backlog khi xuống dòng, hộp `wide` với board nhiều cột (cuộn trong hộp) và với Notice cảnh báo + `Facts`; (b) thời gian thật của inspect với board lớn (dòng "Đang đọc…" có thể hiện tới thời gian chờ `gh`); (c) câu `githubReasonHint` với `GH_HOST` có đọc được với admin hay không (điểm 4).

## Ngoài phạm vi
- Sửa quy tắc board nguồn `config` từ UI (sửa `config.json`).
- Tính lại `closed` ngay lúc lưu bằng cách quét board trong request; hiển thị "đang chờ áp" cho tới lần quét kế tiếp.
- Lịch sử/huy hiệu "ai sửa quy tắc" trên màn project (`activity`); chuông báo admin.
- Hiện quy tắc đang lưu trong bảng `/admin/projects` hay đầu Backlog (chỉ trong hộp).
- Phát hiện lại / tải nội dung / dịch tự động issue mở ra do quy tắc mới; huỷ chủ động job của issue đóng lại.
- Khoá lạc quan khi hai người sửa cùng lúc.
- Sửa field khác ngoài quy tắc đóng (tên board, owner, số).
- Nới QĐ 4 cho sửa quy tắc (người thêm sửa cả khi board đã chia sẻ): GATE 1 chốt cách đọc chặt; user có thể nới sau (bỏ bước `shared_with_others` của D-1, đảo AC-4).

## Câu hỏi mở
(Đã chốt hết ở GATE 1, 2026-12-16. Orchestrator duyệt câu 1, 3–12 theo mặc định analyst; Câu 2 **không** theo mặc định. **Chạm quyết định sản phẩm đã chốt ở epic:** Câu 2 diễn giải QĐ 4; Câu 1 trả lời epic mục 12 câu 6 (để mở, không phải quyết định đã chốt); Câu 3 mở rộng cho 120b cách 120a đã chốt với board `config` khi gỡ.)
- [x] 1. **Sửa quy tắc thì tính lại `ProjectIssue.closed` ngay hay ở chu kỳ poll sau (epic mục 12 câu 6)?** **Mặc định: ở chu kỳ poll kế tiếp, và nhánh thật `wake()` ngay sau khi lưu có thay đổi** (vòng mới bắt đầu trong vài giây; nếu đang có vòng chạy thì ngay sau vòng đó; chu kỳ đang chạy lúc lưu vẫn ghi theo quy tắc cũ). Lý do: app không lưu Status của từng issue nên "ngay" bắt buộc gọi `gh` quét board trong request (chậm với board lớn, lỗi GitHub làm hỏng việc lưu, đua với chu kỳ đang chạy); đường poll đã tính lại mọi issue của lần quét theo quy tắc của hàng, không cần code tính lại mới. Hộp nói rõ "áp dụng từ lần quét kế tiếp". Phương án: (a) không `wake`, chờ chu kỳ theo `pollIntervalMin` (mặc định 5 phút); (b) route chờ một chu kỳ poll của board xong mới trả (đồng bộ, chậm, gộp lỗi). **Đã chốt (GATE 1, orchestrator duyệt theo mặc định analyst, 2026-12-16): theo mặc định.**
- [x] 2. **Người thêm sửa quy tắc khi board đã được cấp cho người khác / có trong link mời?** **Mặc định: được** (điều kiện "không còn ai khác ngoài admin được xem" của QĐ 4 chỉ áp cho gỡ board). Lý do: dòng 120b ở epic (dòng 104) và roadmap (dòng 254) ghi "cho admin và người thêm" không kèm điều kiện; sửa quy tắc đảo lại được, không xoá dữ liệu. Rủi ro: người thêm đổi cách Backlog/Inbox và việc dịch/báo của người xem khác. Phương án: áp cùng điều kiện như gỡ (`shared_with_others`, dùng `ProjectAudience` của 120a), khi đó người thêm phải nhờ admin. **Đã chốt: KHÔNG theo mặc định — orchestrator chốt cách đọc chặt QĐ 4 (2026-12-16), user xác nhận cuối chiến dịch.** Điều kiện "không còn ai khác (ngoài admin) được xem" áp cho cả sửa quy tắc đóng, giống hệt gỡ board của 120a: người thêm bị từ chối `409 shared_with_others` khi còn member khác (kể cả đang khoá) được cấp board hoặc còn link mời hiệu lực có board; admin (phạm vi `all`) sửa được bất kể. Lý do: orchestrator không được uỷ quyền nới quyết định sản phẩm đã chốt; cách đọc chặt không đổi QĐ 4; user có thể nới sau. Áp vào D-1, D-2, D-3, D-5, D-7, D-8, AC-4, AC-8, AC-9, AC-12, AC-13.
- [x] 3. **Board nguồn `config`:** **mặc định không sửa từ UI** (không nút, route trả 409 `config_project`; admin sửa `config.json` rồi khởi động lại). Lý do: `SyncConfiguredProjects` ghi đè quy tắc mỗi lần khởi động khi khác `config.json`, sửa từ UI sẽ mất lặng lẽ; nhất quán với gỡ (120a). Phương án: cho sửa và để `config.json` thắng khi khởi động (người dùng bất ngờ). **Đã chốt (GATE 1, orchestrator duyệt theo mặc định analyst, 2026-12-16): theo mặc định.**
- [x] 4. **Issue mở ra do quy tắc mới (vd bỏ cột "Done"):** **mặc định giữ hiện trạng: không báo, không tự dịch, issue chỉ có mốc vẫn chỉ có mốc** (người xem bấm "Tải nội dung" ở Backlog). Lý do: không phải issue mới hay hoạt động mới trên GitHub; tránh báo/dịch hàng loạt khi đổi quy tắc. Phương án: coi như phát hiện (`IssueDiscovered`) → báo + dịch hàng loạt (tốn key, ồn). **Đã chốt (GATE 1, orchestrator duyệt theo mặc định analyst, 2026-12-16): theo mặc định.**
- [x] 5. **Admin có nút sửa ở Backlog không?** **Mặc định không**, admin sửa ở `/admin/projects` (nhất quán 120a: admin gỡ ở màn project, không có nút ở Backlog; không đổi màn admin của 013b/023). Phương án: thêm nút cho admin ở Backlog của mọi board `app`. **Đã chốt (GATE 1, orchestrator duyệt theo mặc định analyst, 2026-12-16): theo mặc định.**
- [x] 6. **Báo admin khi member sửa quy tắc** (mục `activity` mới, huy hiệu, chip "Mới")? **Mặc định không**, chỉ dòng log `[projects] CLOSE_RULE`. Lý do: epic chỉ yêu cầu báo admin về thêm board và tự cấp (mục 13 câu 3); thêm loại mục đụng read model/huy hiệu mà 119 đang sửa. Phương án: thêm loại `close_rule_changed` vào `activity` (cần lưu lịch sử → migration `0039`). **Đã chốt (GATE 1, orchestrator duyệt theo mặc định analyst, 2026-12-16): theo mặc định.**
- [x] 7. **Chỗ đặt nút ở `/admin/projects`:** **mặc định trong ô Thao tác, dưới khối công tắc "Hạn chế" của 119, trên nút "Gỡ board"**, testid riêng `admin-project-close-rule`, không có ở board `config`, giữ cột 152px của 119 (D-8). Lý do: không thêm cột (bảng 900–1199px đã hẹp, 119 phản biện 1), không đụng ô Board (119 đặt lượt tự cấp ở đó) hay ô "Thêm bởi" (testid `admin-project-added-by` của 120a), nút nguy hiểm vẫn ở cuối. Phương án: dòng "Quy tắc đóng: …" + nút sửa trong ô Board dưới lượt tự cấp của 119. **Đã chốt (GATE 1, orchestrator duyệt theo mặc định analyst, 2026-12-16): theo mặc định.**
- [x] 8. **Mở hộp mà GitHub lỗi:** **mặc định không cho lưu** (chỉ Thử lại). Lý do: không có danh sách field thì người dùng chọn mù; ca "chỉ muốn bỏ field" hiếm. Phương án: vẫn cho chọn "Không dùng field" và lưu. **Đã chốt (GATE 1, orchestrator duyệt theo mặc định analyst, 2026-12-16): theo mặc định.**
- [x] 9. **Design:** **mặc định đặc tả bằng chữ, không canvas** (như 118, 120a, 119): một hộp, hai nút, dùng lại phần chọn field/cột của wizard và mẫu hộp `project-remove-confirm` của 120a. **Đã chốt (GATE 1, orchestrator duyệt theo mặc định analyst, 2026-12-16): theo mặc định.**
- [x] 10. **Field/option đã lưu không còn trên board:** **mặc định bỏ khỏi form ban đầu + cảnh báo `close-rule-stale` nêu tên** (D-6); lưu thì quy tắc theo những gì đang chọn. Phương án: giữ tên lạ như một ô tích "không còn trên board" (lưu lại được nguyên tên cũ). **Đã chốt (GATE 1, orchestrator duyệt theo mặc định analyst, 2026-12-16): theo mặc định.**
- [x] 11. **ADR / migration:** **mặc định không ADR mới, không migration**; ghi "Bổ sung 120b" vào ADR-0056 và danh sách route `scoped` của ADR-0053 khi implement. Lý do: không có quyết định khó đảo ngược mới (quyền và lúc áp đều đảo được bằng code; dữ liệu không đổi dạng). ADR-0058 / migration `0039` để trống cho story sau. **Đã chốt (GATE 1, orchestrator duyệt theo mặc định analyst, 2026-12-16): theo mặc định.**
- [x] 12. **Cỡ, tách story:** **mặc định giữ một story, cỡ S–M, hai lượt implementer** (bước 1–4 backend, 5–7 web + docs). Không đề xuất tách; story vẫn nằm dưới đường cắt (epic dòng 131). **Đã chốt (GATE 1, orchestrator duyệt theo mặc định analyst, 2026-12-16): theo mặc định.**

## Kế hoạch implement
(Do analyst đề xuất; implementer làm theo thứ tự, mỗi bước một commit. **Lượt 1:** bước 1–4. **Lượt 2:** bước 5–7.)
1. **Domain.** `closeRuleEditDecision` (D-1, nhận `ProjectAudienceOf`, cùng thứ tự với `projectRemovalDecision`) + test (AC-8). Kiểm: `pnpm test` file domain.
2. **Lưu trữ + use case.** `TrackingRepository.setCloseRule` (port, SQLite, fake nếu có); `InspectCloseRule` (D-2), `ChangeCloseRule` (D-3), cả hai nhận `ProjectAudience` như `RemoveProject` + test SQLite (AC-9). Test `poll-cycle`/`poll-round` khoá áp quy tắc ở vòng kế tiếp, chu kỳ đang chạy giữ quy tắc cũ, issue mở ra không event (AC-10). Kiểm: AC-9, AC-10.
3. **Log.** `projects-line.ts` dòng D-7 + test (AC-12); bảng log ở `docs/operations/README.md`.
4. **HTTP + wiring.** Hai route D-5 (`scopedRoute`, thân `{}` cho inspect, thân strict cho PUT), `TranslatorApiDeps`; composition root nhánh thật (log + `scheduler.wake()` khi `changed`) và fake, truyền adapter `ProjectAudience` có sẵn của 120a; test HTTP + bảng route (AC-7), test wiring `wake` (AC-11). Kiểm: AC-7, AC-11.
5. **Web: phần chọn field/cột dùng chung.** Tách DOM của `RulesStep` thành thành phần nhận tiền tố testid; wizard giữ nguyên DOM (`wizard-rules-*`); logic thuần form ban đầu từ quy tắc đã lưu + tên lạ (D-6) + test (một phần AC-13). Kiểm: `pnpm e2e e2e/specs/013b-project-wizard.spec.ts` xanh.
6. **Web: hộp `close-rule-dialog` + hai nút.** Feature mới của translator (xuất qua `index.ts`), `api.ts` (DTO, hai fetch), hook; nút `admin-project-close-rule` trong ô Thao tác (D-8, sau công tắc 119), nút `backlog-close-rule` ở đầu Backlog; copy theo vai trò; test logic (AC-13). Implementer chụp ảnh tự kiểm (sáng/tối, rộng/hẹp ≤ 899px). Kiểm: e2e 120b xanh (AC-1…AC-6), AC-14.
7. **Docs.** `ubiquitous-language.md`, `bounded-contexts/tracking.md` (Tác động domain), ADR-0056 "Bổ sung 120b", ADR-0053 danh sách route `scoped`, hướng dẫn tool translator (`docs/product/tools/translator/README.md`: màn project, Backlog), `apps/app/web/CLAUDE.md` (mục `admin/projects`, mục member là người thêm). Kiểm: `pnpm test` (kiểm đường dẫn trong docs).

### Yêu cầu từ e2e (e2e-writer, 2026-12-16)
- **Hộp của admin sống qua lần làm mới danh sách** (`120b-edit-close-rule.spec.ts` AC-6): mem1 gỡ P2 (`DELETE /api/projects/2`) trong lúc `close-rule-dialog` của admin đang mở; tín hiệu đẩy `translator.projects` làm mới `["admin","projects","manage"]` và hàng `data-seq="2"` rời bảng. Hộp phải còn nguyên (`data-state="ready"`, form đang chọn) để admin bấm Lưu và thấy `close-rule-error` `project_not_found`; chỉ khi đóng hộp mới làm mới/bỏ hàng và focus về `h2` "Board đang theo dõi" (UI-1). Hộp đặt trong ô của hàng (UI-1) thì giữ hàng của hộp đang mở (vd. giữ bản hàng cuối cùng khi hàng biến mất khỏi dữ liệu) hoặc render hộp ngoài vòng lặp hàng; testid và `data-seq` như UI-3.
- **Hộp của member sống qua lần làm mới Backlog** (AC-4): admin cấp P2 cho mem2 trong lúc hộp của mem1 ở `ready`; header Backlog và hộp không được unmount hay tải lại inspect (UI-3) để lần Lưu ra `close-rule-error` `shared_with_others`.
- e2e không khẳng định thứ tự `admin-project-close-rule` so với `admin-project-restricted*` của 119 (chỉ: có ở hàng `app`, không ở hàng `config`, đứng trước `admin-project-remove`), không khẳng định câu bước Xác nhận của wizard (GATE 2 câu 1), không khẳng định thân câu `githubReasonHint` (chỉ tiêu đề Notice, `data-error-code`, `data-reason`).
- Không thêm harness/fake: đổi cột trên GitHub = `seedBoard` lại (thay option và Status của issue), cấp board = `harness.setAccess`, link mời = `POST /api/admin/invites` bằng phiên admin.

### Bảng kiểm Windows (thủ công, không chặn merge)
1. Admin sửa quy tắc một board thật: dòng `[projects] CLOSE_RULE … changed=true`, vòng poll bắt đầu trong vài giây (dòng `[poll]`), Backlog đổi số đóng/mở sau vòng đó.
2. Đổi quy tắc sang field không có (đổi tên trên GitHub): poll in `warn=status_field_missing`; mở hộp thấy cảnh báo tên cũ.
3. Member là người thêm sửa từ Backlog trên LAN; member khác không thấy nút.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-16 | analyst: spec draft. 14 AC (6 e2e mới trong `e2e/specs/120b-edit-close-rule.spec.ts`: AC-1…AC-6); không re-lock e2e đã khoá (rà 013b, 048, 118, 120a, 023, 031, 117, 013a, 027; e2e 119 chưa khoá: rà lại khi khoá). Cỡ S–M, 2 lượt implementer. Không migration (`0039` không dùng), không ADR mới (`0058` không dùng; Bổ sung ADR-0056, ADR-0053 khi implement). 12 câu hỏi GATE 1; Câu 1 trả lời epic mục 12 câu 6 (mặc định: chu kỳ poll kế tiếp + `wake`), Câu 2 chạm QĐ 4. |
| GATE 1 | 2026-12-16 | orchestrator duyệt câu 1, 3–12 theo mặc định analyst (áp ở poll kế tiếp + `wake`; board `config` không sửa từ UI; issue mở ra không báo/dịch; admin không có nút ở Backlog; không báo admin; nút trong ô Thao tác dưới công tắc 119; GitHub lỗi không cho lưu; design bằng chữ; tên lạ bỏ khỏi form + `close-rule-stale`; không ADR/migration mới; một story S–M hai lượt). **Câu 2 không theo mặc định**: orchestrator chốt cách đọc chặt QĐ 4 (user xác nhận cuối chiến dịch): người thêm chỉ sửa khi không còn ai khác ngoài admin được xem, cùng `ProjectAudience` và lý do `shared_with_others` của 120a (tính member khoá, link mời); admin sửa bất kể. analyst cập nhật D-1 (thêm đầu vào `audience`, thứ tự như `projectRemovalDecision`), D-2/D-3 (đọc `ProjectAudience`), D-5 (409 thêm `shared_with_others`), D-7, D-8 (`denied` + `data-reason`/`data-error-code` `shared_with_others`; nút `backlog-close-rule` vẫn hiện như `backlog-remove-project` của 120a), AC-4 đảo (người thêm sửa được khi chỉ mình và admin xem; bị 409 `shared_with_others` khi đã cấp mem2 / có link mời; admin vẫn sửa), AC-8, AC-9, AC-12, AC-13. Vẫn 14 AC, 6 e2e mới. Rà lại e2e đã khoá (grep `close-rule`, `shared_with_others`): không re-lock. Spec vẫn draft tới khi orchestrator đặt approved. |
| 2 Design | 2026-12-16 | designer: mục UI bằng chữ, không canvas (GATE 1 Câu 9), theo D-8. UI-1 nút `admin-project-close-rule` (ô Thao tác, dưới khối công tắc 119 kể cả `admin-project-restricted-error`, trên nút gỡ; chỉ board `app`; cột 152px), UI-2 nút `backlog-close-rule` (giữa `backlog-add-project` và `backlog-remove-project`, `addedByMe && !isAdmin`), UI-3 hộp `close-rule-dialog` (`loading`/`error`/`ready`/`denied` × 3 lý do/`gone`/`saved`, lỗi lưu 6 mã, copy theo vai trò, focus/bàn phím, hẹp, tối), UI-4 tách phần chọn field/cột của `RulesStep` (wizard không đổi DOM). Không token/primitive mới. 9 điểm GATE 2; điểm 1 (mặc định đổi câu "Cột đã đóng chưa sửa được trong app" của bước Xác nhận wizard) lệch AC-14: re-lock `118-member-add-board.spec.ts:60`. Chờ GATE 2. |
| GATE 2 | 2026-12-16 | orchestrator nhận thiết kế, câu 2–9 theo mặc định designer. Câu 1 (đổi câu "Cột đã đóng chưa sửa được trong app…" ở bước Xác nhận của wizard) chạm e2e đã khoá 118:60 (`MEMBER_CONFIRM_META`, dùng ở 118:281), ngoài mục 9 epic → hỏi user. Trong lúc chờ: implementer chỉ sửa câu của admin (không khoá), giữ câu member tới khi user cho re-lock. |
| 3 e2e | 2026-12-16 | e2e-writer: `e2e/specs/120b-edit-close-rule.spec.ts`, 6 test (AC-1…AC-6, mỗi AC một test), không harness/fake mới. Không đụng e2e đã khoá, không `e2e:lock`. Không khẳng định thứ tự so với phần tử 119, không khẳng định câu Xác nhận của wizard (GATE 2 câu 1 chờ user). Yêu cầu cho implementer: mục "Yêu cầu từ e2e" của Kế hoạch implement (hộp sống qua lần làm mới danh sách/Backlog do tín hiệu đẩy). Chỉ kiểm được typecheck (không có trình duyệt Playwright trên máy). |
| e2e re-lock | 2026-12-16 | implementer lượt 1 thấy `bodyOptional` + `POST` bị router chặn (ADR-0044, CSRF). Orchestrator giữ luật router, sửa e2e của chính 120b: `inspect()` gửi `{}` kèm JSON (dòng 183); D-5 sửa theo. Re-lock. |
| 4–5 Implement + verify | 2026-12-16 | implementer **lượt 1** (bước 1–4, backend): `9a1efb8` `closeRuleEditDecision` (AC-8), `717b06f` `setCloseRule` + `ChangeCloseRule` + `InspectCloseRule` + khoá áp ở vòng poll kế tiếp (AC-9, AC-10), `9cfb9c2` log `CLOSE_RULE` (AC-12), `7d8ecbf` hai route `scoped` + wiring `wake` (AC-7, AC-11); thân `{}` của inspect theo ADR-0044 (re-lock e2e của chính 120b, dòng trên). **Lượt 2** (bước 5–7, web + docs): `5c2e52d` tách `RulesPicker` từ `RulesStep` (DOM/testid/chữ `wizard-rules-*` không đổi) + `initialEditRules`/`selectFieldForEdit` (D-6); `2a527f3` feature `close-rule` (hộp `close-rule-dialog`, `api.ts`, hook, copy theo vai trò, logic + test AC-13), nút `admin-project-close-rule` (`rowActions`, test ở `app/admin/projects/`) và `backlog-close-rule`; docs (ubiquitous-language, tracking, ADR-0056 Bổ sung 120b, ADR-0053 Bổ sung 120b, hướng dẫn tool translator, `apps/app/web/CLAUDE.md`). Lệch: hộp admin đặt ngoài vòng lặp hàng (cuối khối `admin-projects-list`) thay vì trong ô Thao tác (UI-1), theo "Yêu cầu từ e2e" để sống qua lần làm mới danh sách; đóng hộp khi board đã không còn thì focus thẳng `h2` của khối. GATE 2 câu 1 **không sửa** câu admin của `ConfirmStep.tsx`: e2e đã khoá `118-member-add-board.spec.ts:603` khẳng định bước Xác nhận của admin chứa "config.json" (câu mặc định của designer không có), câu member giữ nguyên (118:60) → chờ user. `pnpm typecheck && pnpm test && pnpm e2e:lock:check` xanh (7155 test); e2e chưa chạy (máy không có trình duyệt Playwright), chưa chụp ảnh tự kiểm. |
| GATE 2 câu 1 | 2026-12-17 | user "2 Cho sửa" (2026-12-16 23:13Z): đổi câu member theo mặc định designer, re-lock 118:60. Câu admin: thay bằng câu designer + "Board khai báo trong `config.json` thì sửa ở đó." (giữ chữ `config.json` mà 118:603 khẳng định, không re-lock dòng đó). |
| 6 Review + 7 Đóng | 2026-12-17 | reviewer APPROVE (HEAD 5427564; 7155 test, CI xanh cả e2e trên acff66b). Should-fix: AC-14 và mục Re-lock ghi thiếu hai lần re-lock (đã sửa). Nit 1 (chữ thân inspect "rỗng hoặc `{}`" ở D-5, ADR-0053, UL) đã sửa. Nit để lại: chưa test inspect thiếu JSON → 415; chưa test khoá việc đọc người xem trong transaction; `saveResultOf(200, null)` ném lỗi (đã có try/catch); inspect `scoped` phát chủ đề mỗi lần mở hộp; quy tắc tương đương khác chữ cho `changed: true`. |
