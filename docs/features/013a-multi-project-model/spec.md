# 013a — Mô hình nhiều project (chưa có wizard)

- Trạng thái: done
- Context: Tracking (bảng project là nguồn sự thật, quan hệ issue ↔ project nhiều-nhiều, `PollRound`, `trackingDecision`, đồng bộ cấu hình); hạ tầng (`app-config`, migration `0010`, `composition-root`, harness); read model `StatusQuery`/`OnboardingQuery` (ADR-0013); web: một danh sách nhỏ trong khối Poll của `/status`
- Cần UI: có (nhỏ: danh sách project trong khối "Poll board" của `/status`, chỉ hiện khi có từ 2 project; xem mục UI)

> **Nguồn:** dòng 013a của `docs/product/roadmap.md` (tách từ 013, user chốt 2026-12-02; thứ tự **013a → 023 → 013b**): "Mô hình nhiều project, chưa có wizard: bảng project trong DB thay khoá `project` của `config.json` (project trong config được chuyển sang một lần khi khởi động); tách quan hệ issue ↔ project nhiều-nhiều bằng migration mới; poller quét tuần tự N project mỗi chu kỳ; quy tắc close theo từng project (`PollCycle`, `trackingDecision` phải xét lại); tên project trên toast khi issue nằm trên nhiều board. Lọc theo project là query của trang danh sách (`/?project=…`), URL trang issue không chứa project". Cỡ M, phụ thuộc 005b, 005c, 022 (xong).
>
> Ranh giới: **023** (làm ngay sau) là màn backlog theo project, cần quan hệ issue ↔ project nhiều-nhiều của 013a và tự mở rộng `scanProject` để có title/số/repo. **013b** là wizard ghi vào bảng project của 013a.
>
> **Uỷ quyền:** user giao orchestrator tự duyệt GATE. Mọi câu hỏi mở đều có "Khuyến nghị:"; mục "Quyết định đề xuất" là phương án analyst chọn, orchestrator chốt ở GATE 1.

## User story
Là người dùng theo dõi nhiều board Projects v2 tiếng Nhật (một issue có thể nằm trên nhiều board), tôi muốn app quét mọi project tôi khai báo trong một vòng poll, mỗi issue chỉ được phát hiện, dịch và báo một lần dù nằm trên mấy board, và project mới thêm chỉ lấy mốc, để thêm board thứ hai mà không bị báo dồn hay báo trùng, và để 023/013b có sẵn mô hình dữ liệu.

## Phản biện story (analyst)
Đã đọc code ngày 2026-12-02 (`poll-cycle.ts`, `tracking-decision.ts`, `refresh-issue.ts`, `load-issue-on-demand.ts`, `sqlite-tracking-repository.ts`, migration `0003`/`0005`/`0006`/`0008`/`0009`, `composition-root.ts`, `app-config.ts`, `test-harness/*`, `queries/status.ts`, e2e đã khoá).

1. **"Chuyển một lần rồi thôi" không hợp với cách vận hành hiện tại.** Máy thật lấy code bằng zip và sửa `config.json` bằng tay; trước 013b không có UI nào để thêm project thứ hai, sửa `closedStatuses` hay bỏ project. Nếu chỉ chuyển một lần thì sau đó không còn cách nào làm ba việc này (trừ sửa DB bằng tay). Gọi API cũng không ổn: trên Windows phải dùng `curl`/PowerShell, lại phải mở route ghi mới mà chưa có auth. → Đề xuất **đồng bộ cấu hình vào DB mỗi lần khởi động** cho các hàng do cấu hình quản lý (Quyết định 1). Bảng DB vẫn là nguồn sự thật của poller và UI; `config.json` là một **nguồn nhập**, và 013b thêm nguồn thứ hai (wizard) mà không giẫm lên nhau nhờ cột `source`.
2. **Hiện `saveIssue` ghi đè `project_id`** (`ON CONFLICT (id) DO UPDATE SET project_id = excluded.project_id`). Có hai project thì issue sẽ "nhảy" project theo board nào được quét sau. Phải đổi thành bất biến (Quyết định 3).
3. **`closed` đang là cột của `issue`, nhưng quy tắc close là theo project** (Status là giá trị của *project item*, mỗi board một giá trị). Phải tách `closed` theo cặp (project, issue) và định nghĩa trạng thái đóng hiệu lực của issue (Quyết định 4).
4. **Mốc (`Issue.updatedAt`) là thuộc tính của issue GitHub**, nội dung và `diffContents` cũng theo issue. Mốc theo cặp sẽ làm cùng một comment được phát hiện hai lần (hai `ContentChanged(new_comment)`, hai job). → Mốc giữ **theo issue** (Quyết định 4).
5. **Lần lấy mốc của project mới có thể làm mất comment mới.** Nếu lần lấy mốc của project P ghi đè mốc của issue đã được project Q theo dõi bằng `Issue.updatedAt` hiện tại, comment phát sinh từ lần quét Q trước đó sẽ không bao giờ được phát hiện. → Lấy mốc của project mới **không đụng** issue đang có project khác giữ mốc (Quyết định 5).
6. **Ngược lại, project bị bỏ rồi thêm lại** mà giữ `baselinedAt` cũ thì vòng đầu sẽ phát hiện mọi issue mới trong khoảng vắng mặt → toast dồn. → Thêm lại = lấy mốc lại (Quyết định 1, 5).
7. **Dòng `[poll]` cần định danh project mà không vi phạm 005b AC-27** (log không có owner, số project, title: người dùng gõ lại log ra ngoài máy công ty). → Số hiệu project `seq` (số nguyên do app cấp) và bảng tra `seq → tên project` nằm trên UI `/status` (chỉ ở localhost). Đây là lý do duy nhất 013a cần UI.
8. **`/status` đang có một bản ghi poll** (`setting` `tracking.lastPoll`), e2e 009 khoá hình dạng của nó (`status-poll-result`, `status-poll-reason`, `data-state`). → Giữ một bản ghi **gộp theo vòng**, với một project thì giống hệt hiện nay; thêm bản ghi theo project cho danh sách mới (Quyết định 7).
9. **Harness đang giả định một project.** `FakeGitHub.scanProject` bỏ qua tham số project (một fixture); `SwitchableConfiguredProject` cố định `fake/org/1`; `/__test__/reset` xoá mọi bảng, mà sau 013a project nằm trong bảng. Nếu `reset` không nạp lại project mặc định thì **mọi** e2e đã khoá hỏng. → Mục "Harness" và Quyết định 9.
10. **`LoadIssueOnDemand` (011) không đổi:** vẫn chỉ nhận issue đã có trong bảng `issue`; dùng `closed` hiệu lực đã lưu trên `issue`. ADR-0018 mục "Để mở" (issue không nằm trên board) vẫn để mở, không thuộc 013a.
11. **Kích cỡ.** Backend là phần lớn: migration, cấu hình, đồng bộ, vòng poll, quyết định theo dõi, harness. UI chỉ là một danh sách. Ước lượng **M+**, hai lượt implementer (bước 1–7 backend + harness; bước 8–10 read model, web, docs). **Đường cắt nếu vượt M:** dời danh sách project trên `/status` (AC-19, AC-20 và bước 9) sang 013b (wizard vốn cần danh sách project). Khi đó 013a vẫn giữ `poll.projects` trong `GET /api/status`, còn `[poll] … project=<seq>` tạm chưa tra được tên trên UI.
12. **Không trùng story khác.** Lọc Inbox theo project (`/?project=`) thuộc 010/023; xoá project là 016; listen/unlisten project là 018; quy tắc báo + chu kỳ theo project là 014. 013a chỉ để chỗ (cột `source`, `removed_at`) và không làm hành vi của các story đó.

## Quyết định đề xuất (orchestrator chốt ở GATE 1)

### Q-1. Nguồn sự thật và `config.json`
- **Nguồn sự thật:** bảng `tracked_project`. Project **đang theo dõi** = hàng có `removed_at IS NULL`, thứ tự theo `seq`. Poller, `/status`, `/onboarding` chỉ đọc bảng (port `ConfiguredProjects`, thay `ConfiguredProject` của 022).
- **Cột mới:** `seq` (số hiệu project, nguyên dương, duy nhất, không dùng lại), `status_field`, `closed_statuses` (JSON), `source` (`config` | `app`; 013a chỉ tạo `config`, `app` dành cho 013b), `removed_at` (thời điểm bỏ khỏi cấu hình, ISO từ `Clock`), bản ghi poll theo project (`last_poll_finished_at`, `last_poll_status`, `last_poll_reason`).
- **`config.json`:** thêm khoá `projects` (mảng, mỗi phần tử cùng hình như khối `project` của 005c). Khoá `project` (object) cũ vẫn hợp lệ, nghĩa là mảng một phần tử (file đang chạy trên máy thật không phải sửa). Có cả hai khoá → `config_invalid field=projects`. Hai phần tử trùng `<ownerType>:<owner>/<number>` (sau khi áp mặc định `ownerType = org`) → `config_invalid field=projects.<chỉ số của phần tử trùng sau>`. Field con sai → `config_invalid field=projects.<i>.<field>` (hoặc `project.<field>` khi dùng khoá cũ, như 005c). `projects: []` hoặc vắng cả hai khoá = không có project nào trong cấu hình. `"project": null` vẫn `config_invalid field=project` (022 AC-2 giữ nguyên). Thiếu cả file vẫn `config_missing` (022 Quyết định 2, xem lại ở 013b).
- **Đồng bộ mỗi lần khởi động** (`SyncConfiguredProjects`, Tracking application, một `UnitOfWork`, chạy sau khi mở DB và trước khi dựng scheduler). Chỉ đụng hàng `source = 'config'`:
  - Phần tử chưa có hàng → thêm: `seq = max(seq) + 1` (theo thứ tự trong mảng), `baselined_at = NULL`, `CloseRule` từ cấu hình.
  - Có hàng đang theo dõi → cập nhật `status_field`/`closed_statuses` nếu khác; **giữ** `baselined_at` (đổi `closedStatuses` không làm lấy mốc lại).
  - Có hàng đã bỏ (`removed_at` khác NULL) → theo dõi lại: `removed_at = NULL`, `baselined_at = NULL` (lấy mốc lại, Quyết định 5), `last_polled_at` giữ, `seq` giữ.
  - Hàng `source = 'config'` đang theo dõi mà không còn trong cấu hình → `removed_at = now`. Không xoá gì (issue, nội dung, bản dịch, job, toast giữ nguyên; xoá thật là 016). Job đang chờ của issue thuộc project đã bỏ vẫn chạy (như 022 khi bỏ project).
  - (Cho 013b) Phần tử cấu hình trùng hàng `source = 'app'` → hàng chuyển sang `source = 'config'`, nhận `CloseRule` của cấu hình. Hàng `app` không có trong cấu hình thì không bị đụng.
  - In đúng một dòng `[projects] SYNC active=<n> added=<a> updated=<u> removed=<r>` (theo dõi lại tính vào `added`), không owner/số/title.
- **Chế độ thật:** danh sách đọc từ DB **mỗi đầu vòng poll** (013b thêm project lúc chạy không cần đổi poller). Quyết định Idle/không Idle vẫn lấy **lúc khởi động** như 022: sau đồng bộ không có project nào → `IdlePollScheduler`, `[poll] IDLE no_project`. Thêm project lúc chạy (không có trong 013a) là việc của 013b.

### Q-2. Migration `0010-project-issue.sql`
- `tracked_project`: `ADD COLUMN` các cột ở Q-1 (`status_field TEXT NOT NULL DEFAULT 'Status'`, `closed_statuses TEXT NOT NULL DEFAULT '[]'`, `source TEXT NOT NULL DEFAULT 'config' CHECK (source IN ('config','app'))`, `seq INTEGER`, `removed_at TEXT`, `last_poll_finished_at TEXT`, `last_poll_status TEXT`, `last_poll_reason TEXT`); gán `seq` cho hàng có sẵn theo thứ tự `rowid` (1, 2, …); `CREATE UNIQUE INDEX tracked_project_seq ON tracked_project (seq)`. Không dựng lại bảng (khoá chính `id` giữ nguyên, khoá ngoại từ `issue` vẫn đúng).
- Bảng mới `project_issue` ("Issue trên board"): `project_id` (→ `tracked_project`), `issue_id` (→ `issue`), `closed INTEGER NOT NULL CHECK (closed IN (0,1))` (đóng theo `CloseRule` của project đó), `on_board INTEGER NOT NULL DEFAULT 1 CHECK (on_board IN (0,1))`, `PRIMARY KEY (project_id, issue_id)`, `STRICT`; index `(issue_id)`.
- Dữ liệu có sẵn: mỗi hàng `issue` sinh một hàng `project_issue (issue.project_id, issue.id, issue.closed, 1)`.
- `issue.project_id` **giữ**, đổi nghĩa thành **project gốc**: project đã lưu issue lần đầu, không bao giờ đổi. `issue.closed` **giữ**, đổi nghĩa thành **đóng hiệu lực** (Q-3), tính lại mỗi khi ghi hàng `project_issue` của issue đó, cùng transaction. Người đọc hiện có (`IssueContentReader`, `LoadIssueOnDemand`, trang issue, Inbox) không phải đổi.
- Hàng `tracked_project` có sẵn được giữ `baselined_at` → nâng cấp không lấy mốc lại, không toast dồn. Lần khởi động đầu sau nâng cấp, đồng bộ ghi `CloseRule` từ cấu hình vào hàng đó (thường `updated=1`); hàng không còn trong cấu hình (người dùng từng đổi project) → `removed`.

### Q-3. Quy tắc close nhiều board, mốc
- **Mốc theo issue** (`issue.gh_updated_at`), không theo cặp. Mọi quy tắc so mốc của 005b/011 giữ nguyên.
- **Đóng theo board:** trong vòng quét project P, `closedHere = isIssueClosed(stamp, CloseRule của P)`, ghi vào `project_issue(P, issue).closed`.
- **Đóng hiệu lực** (`effectiveClosed`, hàm domain thuần): issue **đóng ⇔ đóng trên mọi board đang tính**, tức `closedHere` và mọi hàng `project_issue` khác của issue thuộc project đang theo dõi, có `on_board = 1` đều `closed = 1`. Board của project đã bỏ hoặc issue đã rời board không tính. `state = CLOSED` làm issue đóng trên mọi board (do mọi `CloseRule` đều đóng khi `CLOSED`).
- Hệ quả: issue một board coi là đóng (Status "Done" của P), board kia (Q) đang mở → **vẫn theo dõi**: lấy chi tiết, dịch nội dung mới, `/issues/:id` không hiện "đã đóng". Chuyển đóng/mở hiệu lực **không** phát event (005b). Comment phát sinh lúc đóng hiệu lực vẫn không tính là mới khi mở lại (005b) **với issue một board**. Issue trên ≥ 2 board: `skip_closed` không tiến mốc, nên comment/sửa lúc đóng hiệu lực thành nội dung mới khi mở lại (có job dịch, chuông, không toast) — khác 005b.
- `trackingDecision` nhận thêm trạng thái đóng của issue trên các board khác (`otherBoards: readonly { closed: boolean }[]`, chỉ board đang tính) và dùng `effectiveClosed` thay cho `isIssueClosed`. Trả thêm `closedHere` để `PollCycle` ghi hàng `project_issue`. Đây vẫn là chỗ duy nhất quyết định.
- **Issue rời board:** vòng quét **thành công** của P (BASELINE/OK/PARTIAL) đặt `on_board = 0` cho mọi hàng `project_issue` của P không có trong lần quét, `on_board = 1` cho hàng có. Vòng FAIL không đổi gì. Không event, không xoá dữ liệu (005b: issue biến khỏi board thì giữ). 023 dùng `on_board` để liệt kê issue đang nằm trên board.

### Q-4. Poller N project (`PollRound`)
- **Vòng poll** (`PollRound`, Tracking application): đầu vòng đọc danh sách project đang theo dõi (theo `seq`), chạy `PollCycle` của từng project **tuần tự**. Không chạy chồng vòng (gọi khi đang chạy thì nhận kết quả vòng đó, như `PollCycle.run`). `PollScheduler` hẹn vòng sau `pollIntervalMin` phút kể từ khi vòng trước xong (`pollIntervalMin` vẫn là một giá trị toàn app; theo project là 014).
- **Một project lỗi không chặn project khác:** `PollCycle` của P trả FAIL (GitHub, lưu trữ, nội bộ) hoặc ném lỗi → ghi FAIL cho P, vòng đi tiếp project sau.
- **Dòng log:** mỗi project một dòng, thêm `project=<seq>` ngay sau trạng thái: `[poll] OK project=2 issues=… ms=…`, `[poll] FAIL project=2 github:project_not_found ms=…`, `[poll] BASELINE project=3 issues=…`. Áp cho cả khi chỉ có một project (định dạng thống nhất, `grep` được). Không owner, số project GitHub, title (005b AC-27 giữ nguyên). `[poll] IDLE no_project` không đổi.
- Worker dịch được đánh thức **một lần sau mỗi vòng** (thay vì sau mỗi chu kỳ).

### Q-5. Lần lấy mốc của project mới (kể cả issue đã theo dõi qua project khác)
Chu kỳ đầu của project P (`baselinedAt = NULL`): không lấy chi tiết, không phát event (005b). Với từng issue trên board P:
- **Issue chưa có trong DB** → lưu chỉ có mốc như 005b, project gốc = P, thêm hàng `project_issue`.
- **Issue đã có và đang được project khác giữ mốc** (có hàng `project_issue` `on_board = 1` của project khác đang theo dõi và đã lấy mốc) → **chỉ thêm/cập nhật hàng `project_issue` của P** (và tính lại đóng hiệu lực). Không đụng mốc, nội dung, `contentsLoaded`, `listening`, read state. Comment mới chưa được phát hiện vẫn được vòng sau phát hiện (qua P hoặc Q, project nào quét trước).
- **Issue đã có nhưng không ai giữ mốc** (project gốc đã bỏ, hoặc P được theo dõi lại) → lấy mốc như 005b: mốc = `max(mốc đã lưu, stamp.updatedAt)`, giữ nội dung, không event. Nhờ vậy theo dõi lại một project không dịch/báo dồn phần đã bỏ lỡ (dịch bù là 018).
- Hàm domain thuần `baselineWrite(stored, heldElsewhere)` → `insert_mark` | `membership_only` | `advance_mark`.
- **Sau khi P đã lấy mốc:** issue có `nodeId` chưa biết trên **toàn app** mới là issue mới (`discover`, `IssueDiscovered`). Issue đã theo dõi qua Q nay được kéo vào board P → chỉ thêm hàng `project_issue`, quyết định theo mốc như thường (`unchanged`/`refresh`), **không** báo issue mới.

### Q-6. Toast, `projectId` trong event
- Mọi event của Tracking (`IssueDiscovered`, `ContentChanged`) mang `projectId` = **project gốc** của issue. `IssueDiscovered` chỉ xảy ra một lần cho mỗi issue trên toàn app, ở chu kỳ của project đầu tiên (theo `seq` trong vòng) thấy issue, nên project gốc chính là project phát hiện. `refreshIssue` vốn dùng `previous.projectId` nên không đổi.
- Dòng 2 của toast = `Issue mới · <tên project gốc>` (007 không đổi: `ToastContentReader.read(record.projectId, …)`). Issue xuất hiện cùng lúc trên P (`seq` 1) và Q (`seq` 2) → tên P, tất định.
- **Không báo trùng:** chỉ một `IssueDiscovered` cho mỗi issue, và bảng `toast` đã `UNIQUE (issue_id, kind)` (ADR-0016).
- Job (`job.project_id`), `TranslationReady`, tên project trên `/queue` và chuông là project gốc. 014 (quy tắc báo theo project) sẽ đọc danh sách board của issue khi cần; ngoài phạm vi.

### Q-7. Bản ghi poll và `/status`
- **Bản ghi gộp theo vòng** (`PollRecord`, khoá `setting` `tracking.lastPoll` như 009): `finishedAt` = lúc vòng xong; `status` = trạng thái "nặng" nhất theo thứ tự FAIL > PARTIAL > BASELINE > OK; `reason` = `reason` của project FAIL có `seq` nhỏ nhất; `lastSuccessAt` chỉ tiến khi vòng không có project FAIL. **Một project → giống hệt 009** (cùng `status`, `reason`, mốc giờ).
- **Bản ghi theo project** (`ProjectPollRecord`: `finishedAt`, `status`, `reason?`) lưu trên hàng `tracked_project`, ghi sau cả vòng (cùng lúc với bản ghi gộp, kể cả project FAIL); vòng ném lỗi lạ thì không ghi bản ghi theo project. Ghi lỗi thì nuốt, không làm hỏng vòng (như `PollRecorder`).
- `pollOverdue` tính trên bản ghi gộp (ngưỡng `3 × pollIntervalMin` không đổi). `statusProblems` không đổi.
- `StatusView.poll` thêm `projects: [{ seq, title, owner, ownerType, number, last: ProjectPollRecord | null }]` (project đang theo dõi, theo `seq`). `configured` = danh sách không rỗng (022).
- UI: danh sách chỉ render khi `projects.length ≥ 2` (một project thì khối Poll giữ nguyên từng phần tử như 009/022).

### Q-8. Ngoài hành vi
- **Không ADR-0013/0016/0018 mới**; viết **ADR-0021 (Proposed)** cho quan hệ issue ↔ project nhiều-nhiều, project gốc, đóng hiệu lực, cấu hình là nguồn nhập (khó đảo ngược vì là migration dữ liệu).
- Port `GitHubGateway` không đổi (mỗi project một `scanProject` như nay; `fetchIssueDetails` theo lô như nay, mỗi chu kỳ một lô).

## Acceptance criteria
Dữ liệu chung e2e: sau `reset` có đúng một project `org:fake/1` (`seq` 1, tên board `Fake Project`) như trước 013a. Project thứ hai trong e2e: `org:fake/2`, tên board `Bảng thứ hai`. Đồng hồ và trình duyệt như 009 (`2026-12-01T03:00:00Z`, `Asia/Ho_Chi_Minh`). Copy trong AC e2e là tạm, chốt ở mục UI; `data-testid` là hợp đồng.

```gherkin
Scenario: AC-1 Cấu hình: projects là mảng, project cũ vẫn hợp lệ
  Given config.json có "projects": [ {owner "a", number 1}, {owner "b", ownerType "user", number 2, closedStatuses ["Done"]} ]
  When loadAppConfig đọc file
  Then ok với projects = 2 phần tử theo đúng thứ tự, mặc định ownerType "org", statusField "Status", closedStatuses [] như 005c
  And config có "project": {owner "a", number 1} (khoá cũ) → projects = [ phần tử đó ]
  And {} hoặc "projects": [] → projects = []
  And có cả "project" lẫn "projects" → config_invalid field=projects
  And hai phần tử trùng org:a/1 (một phần tử bỏ ownerType) → config_invalid field=projects.1
  And "projects": [{ "owner": "a", "number": "1" }] → config_invalid field=projects.0.number
  And "project": null → config_invalid field=project; thiếu file → config_missing (022 không đổi)

Scenario: AC-2 Migration 0010 giữ dữ liệu cũ
  Given app.db ở user_version 9 có tracked_project "org:a/1" (baselined_at, title) và issue I1 (closed 0), I2 (closed 1) thuộc project đó
  When mở DB bằng openAppStorage
  Then user_version = 10
  And tracked_project "org:a/1" có seq 1, source "config", status_field "Status", closed_statuses "[]", removed_at NULL, baselined_at và title giữ nguyên
  And project_issue có ("org:a/1", I1, closed 0, on_board 1) và ("org:a/1", I2, closed 1, on_board 1)
  And issue.project_id, gh_updated_at, nội dung, read state, listening của I1, I2 không đổi
  And DB rỗng ở user_version 9 cũng lên 10 không lỗi

Scenario: AC-3 Đồng bộ cấu hình vào bảng project khi khởi động
  Given bảng có P1 (config, đã lấy mốc, seq 1), P2 (config, đã lấy mốc, seq 2), P3 (config, đã bỏ, seq 3)
  When SyncConfiguredProjects chạy với cấu hình [P1 (closedStatuses đổi thành ["Done"]), P4 mới, P3]
  Then P1: closed_statuses = ["Done"], baselined_at giữ nguyên
  And P4 được thêm với seq 4, baselined_at NULL
  And P3: removed_at NULL, baselined_at NULL, seq 3 giữ nguyên
  And P2: removed_at = giờ từ Clock; issue, nội dung, job, toast của P2 không bị xoá
  And mọi thay đổi trong một transaction (lỗi giữa chừng thì không đổi gì)
  And trả { active: 3, added: 2, updated: 1, removed: 1 }
  And chạy lại với cùng cấu hình → { added: 0, updated: 0, removed: 0 }, không đổi hàng nào
  And hàng source "app" không có trong cấu hình thì không bị đụng

Scenario: AC-4 Dòng đồng bộ chỉ có số đếm
  When formatProjectsSyncLine({ active: 2, added: 1, updated: 0, removed: 0 })
  Then trả "[projects] SYNC active=2 added=1 updated=0 removed=0"
  And với dữ liệu có owner/title đặc trưng, dòng không chứa chuỗi đó

Scenario: AC-5 Khởi động nhánh thật với nhiều project
  Given config có 2 project, gh và hẹn giờ tiêm vào
  When startup() rồi wireMain lắp nhánh thật, lifecycle.onListening() chạy
  Then log có đúng một dòng "[projects] SYNC active=2 …" trước dòng "[poll]" đầu tiên
  And vòng đầu in hai dòng "[poll] BASELINE project=1 …" rồi "[poll] BASELINE project=2 …"
  And config {} (DB chưa có project) → "[projects] SYNC active=0 …" rồi "[poll] IDLE no_project", hành vi 022 AC-3/AC-4 giữ nguyên
  And DB có project config cũ mà config.json là {} → project đó bị bỏ (removed=1), poller nằm im, /api/onboarding trả hasProject false

Scenario: AC-6 Vòng poll quét tuần tự, project lỗi không chặn project khác
  Given 3 project đang theo dõi seq 1, 2, 3 đã lấy mốc
  And scanProject của project seq 2 ném GitHubFailure(project_not_found)
  When PollRound chạy một vòng
  Then scanProject được gọi theo thứ tự seq 1, 2, 3, không lời gọi nào chồng nhau
  And project 1 và 3 xử lý như bình thường (event, mốc, PollReport OK)
  And báo cáo vòng có 3 phần tử theo seq: OK, FAIL github:project_not_found, OK
  And PollCycle của một project ném lỗi lạ → project đó FAIL internal, vòng đi tiếp
  And gọi run() khi vòng đang chạy → nhận kết quả của vòng đó, không quét thêm
  And project bị bỏ giữa hai vòng không được quét ở vòng sau; project thêm vào bảng giữa hai vòng được quét ở vòng sau

Scenario: AC-7 Dòng [poll] có số hiệu project
  When formatPollLine nhận báo cáo của project seq 2 các loại BASELINE, OK, PARTIAL, FAIL github:<reason>, FAIL storage, FAIL internal
  Then dòng có "project=2" ngay sau trạng thái, phần còn lại như 005b (vd "[poll] FAIL project=2 github:network ms=12")
  And dòng không chứa owner, số project GitHub, title, node id, tên Status (005b AC-27)
  And formatPollIdleLine() vẫn trả "[poll] IDLE no_project"

Scenario: AC-8 Bản ghi poll gộp theo vòng và theo project
  Given vòng có project 1 OK, project 2 FAIL github:network, project 3 BASELINE
  When PollRecorder ghi vòng
  Then tracking.lastPoll = { status FAIL, reason "github:network", finishedAt = lúc vòng xong }, lastSuccessAt không đổi
  And bản ghi theo project: 1 → OK, 2 → FAIL github:network, 3 → BASELINE, finishedAt = lúc chu kỳ của từng project xong
  And vòng { OK, PARTIAL } → PARTIAL; { OK, BASELINE } → BASELINE; mọi project OK → OK; các trường hợp này tiến lastSuccessAt
  And chỉ một project → bản ghi gộp giống hệt bản ghi 009 với cùng PollReport
  And ghi bản ghi lỗi (store ném) → vòng vẫn xong, các project khác vẫn được ghi

Scenario: AC-9 Một issue trên hai board: phát hiện một lần, project gốc bất biến
  Given P1 (seq 1) và P2 (seq 2) đã lấy mốc, issue X chưa có trong DB, nằm trên cả hai board, đang mở
  When một vòng poll chạy
  Then chu kỳ P1: discover X → IssueDiscovered { projectId P1 } + ContentChanged(new_issue) { projectId P1 }, issue.project_id = P1
  And chu kỳ P2: X đã biết, mốc không mới hơn → unchanged, không event; thêm project_issue (P2, X)
  And project_issue có (P1, X) và (P2, X)
  And các vòng sau (kể cả khi chỉ P2 thấy X đổi) issue.project_id vẫn là P1; saveIssue không bao giờ đổi project gốc

Scenario: AC-10 Mốc theo issue: comment mới trên issue hai board chỉ phát hiện một lần
  Given X (contentsLoaded, mở) trên board P1 và P2, cả hai đã lấy mốc
  And GitHub có comment mới C của X (Issue.updatedAt tiến)
  When một vòng poll chạy
  Then đúng một ContentChanged(new_comment) chứa comment:C, phát trong chu kỳ P1, projectId = P1 (project gốc)
  And chu kỳ P2 đọc lại trong transaction thấy unchanged, không event
  And trường hợp chỉ P2 thấy (P1 FAIL ở vòng đó) → ContentChanged phát trong chu kỳ P2, projectId vẫn là P1, vòng sau P1 thấy unchanged

Scenario: AC-11 Đóng trên một board, mở trên board kia → vẫn theo dõi
  Given P1 closedStatuses ["Done"], P2 closedStatuses []; X trên cả hai board, contentsLoaded, cả hai project đã lấy mốc
  And Status của X trên P1 là "Done", trên P2 "Doing", state OPEN
  When X có comment mới và một vòng poll chạy
  Then project_issue (P1, X).closed = 1, (P2, X).closed = 0, issue.closed = 0
  And đúng một ContentChanged(new_comment) (không skip_closed)
  And Status của X trên P2 cũng thành "Done" → vòng sau issue.closed = 1, comment mới sau đó không event (skip_closed)
  And X có state CLOSED → issue.closed = 1 bất kể Status
  And đóng/mở hiệu lực đổi không phát event nào

Scenario: AC-12 trackingDecision với nhiều board (bảng quyết định)
  Then với stamp/stored/closeRule/baselined như 005b và otherBoards = [] → kết quả y như 005b (mọi ca trong test 005b/006b giữ nguyên)
  And closedHere = true, otherBoards = [{closed: false}], stored mở, updatedAt mới hơn → refresh (closed hiệu lực false, closedHere true)
  And closedHere = true, otherBoards = [{closed: true}] → skip_closed (stored có) / store_closed (stored không có)
  And closedHere = false, otherBoards = [{closed: true}] → như mở
  And (review) closedHere = false, otherBoards = [{closed: true}], stored `closed = true` + `contentsLoaded = false` (board khác lưu chỉ có mốc), project chưa có hàng `project_issue` của issue, và mốc của issue sau `baselinedAt` của project gốc → discover (kết quả không phụ thuộc thứ tự seq; event mang project gốc; chi tiết missing thì không tạo hàng của project này); đã có hàng của project, hoặc mốc không sau `baselinedAt` của project gốc (issue cũ ở cột Done lúc lấy mốc, Q-5) → giữ nhánh cũ, không toast
  And (review) skip_closed không tiến mốc khi có board khác đang tính (board đó có thể mở lại + có comment trong cùng vòng); project_issue / issue.closed chỉ ghi khi khác giá trị đang có; chi tiết missing hoặc kind đổi vẫn ghi hàng thành viên của issue đã có
  And effectiveClosed(closedHere, others) = closedHere && others.every(o => o.closed)

Scenario: AC-13 Lấy mốc project mới không báo dồn, kể cả issue đã theo dõi qua project khác
  Given P1 đã lấy mốc và theo dõi X (contentsLoaded, mốc M, có bản dịch, chưa đọc, listening null) và Y (chỉ có mốc)
  And GitHub: X có comment mới C sau M; board P2 chứa X, Y và Z (Z chưa có trong DB, mở)
  When P2 được thêm (baselined_at NULL) và vòng poll kế tiếp chạy theo thứ tự P1 rồi P2
  Then không có IssueDiscovered nào cho Z, không toast nào
  And Z được lưu chỉ có mốc với project gốc P2
  And X: mốc, nội dung, read state, listening không bị chu kỳ P2 đổi; comment C được phát hiện đúng một lần (chu kỳ P1)
  And Thứ tự ngược (P2 lấy mốc trước P1 quét trong cùng vòng) → chu kỳ P2 không đổi mốc X, chu kỳ P1 vẫn phát hiện C
  And project_issue có (P2, X), (P2, Y), (P2, Z)
  And vòng sau, issue W mới chỉ trên P2 → IssueDiscovered { projectId P2 }

Scenario: AC-14 Lấy mốc lại khi không ai giữ mốc
  Given P1 bị bỏ khỏi cấu hình, X chỉ nằm trên board P1 (project gốc P1), mốc M
  And trong lúc P1 bị bỏ, X có comment mới sau M và issue V mới vào board P1
  When P1 được thêm lại vào cấu hình và vòng poll kế tiếp chạy
  Then chu kỳ P1 là BASELINE: mốc X = Issue.updatedAt hiện tại, nội dung X giữ, V lưu chỉ có mốc
  And không event, không job, không toast
  And baselineWrite(stored undefined) = insert_mark; (stored, heldElsewhere true) = membership_only; (stored, heldElsewhere false) = advance_mark

Scenario: AC-15 Issue rời board
  Given X trên board P1 và P2
  When X bị bỏ khỏi board P2 và chu kỳ P2 thành công
  Then project_issue (P2, X).on_board = 0; X không bị xoá, không event
  And trạng thái đóng của (P2, X) không còn được tính trong đóng hiệu lực của X
  And X quay lại board P2 → on_board = 1, so mốc bình thường (không phải issue mới)
  And chu kỳ P2 FAIL → không đổi on_board của hàng nào

Scenario: AC-16 Harness nhiều project
  Given app fake sau POST /__test__/reset
  Then có đúng một project đang theo dõi org:fake/1 (seq 1), seedIssues nạp board của project đó, tên board "Fake Project" (như trước)
  When POST /__test__/projects { projects: [ {owner "fake", number 1}, {owner "fake", number 2} ] }
  Then đồng bộ như AC-3 (dùng đúng SyncConfiguredProjects); fake/2 có seq 2, chưa lấy mốc
  And POST /__test__/github/board { project: {owner "fake", number 2}, title "Bảng thứ hai", issues: [...], statusOptions?: ["Doing","Done"] } nạp board riêng cho fake/2; board chưa nạp → board rỗng
  And fetchIssueDetails / fetchIssueByNumber thấy issue của mọi board (cùng nodeId thì là cùng issue)
  And POST /__test__/poll chạy một vòng, trả { status, stats?, cause?, warn?, ms?, projects: [{ seq, projectId, report }] }; với một project, các trường ngoài "projects" đúng bằng PollReport của project đó
  And POST /__test__/project { configured: false } = đồng bộ với danh sách rỗng; /__test__/poll khi không có project → 409 { error: "no_project" }; { configured: true } = đồng bộ lại [org:fake/1] (022 AC-8 giữ nguyên)
  And body sai dạng của /__test__/projects hoặc /__test__/github/board → 400

Scenario: AC-17 Read model: có project, danh sách project trên /api/status
  Given app fake với 2 project, đã chạy một vòng (fake/1 OK, fake/2 BASELINE)
  When GET /api/status
  Then poll.configured = true, poll.projects = [ {seq 1, title "Fake Project", owner "fake", ownerType "org", number 1, last {status OK, finishedAt}}, {seq 2, title "Bảng thứ hai", …, last {status BASELINE}} ]
  And poll.last là bản ghi gộp (BASELINE)
  And project chưa poll lần nào → last null, title null
  And GET /api/onboarding → hasProject = (có project đang theo dõi)

Scenario: AC-18 E2E: issue mới trên hai board chỉ báo một lần, dòng 2 là tên project gốc
  Given hai project fake/1 ("Fake Project") và fake/2 ("Bảng thứ hai"), cả hai board rỗng, runPoll() (lấy mốc cả hai)
  And issue I_X (title "新しい課題") được nạp lên cả hai board
  When runPoll() rồi runTranslation()
  Then đúng một toast, title "[vi] 新しい課題", body "Issue mới · Fake Project", mở /issues/I_X
  When runPoll() lần nữa và runTranslation()
  Then vẫn đúng một toast
  And mở "/" thấy đúng một dòng I_X trong Inbox

Scenario: AC-19 E2E: thêm project thứ hai chỉ lấy mốc, issue mới sau đó báo tên project đó
  Given fake/1 đã lấy mốc với issue I_A (đã dịch, toast đã có)
  And board fake/2 chứa I_A và I_OLD (chưa có trong DB)
  When harness.setProjects([fake/1, fake/2]) rồi runPoll() và runTranslation()
  Then không có toast mới; Inbox không có I_OLD
  When nạp thêm I_NEW chỉ trên board fake/2 rồi runPoll() và runTranslation()
  Then thêm đúng một toast, body "Issue mới · Bảng thứ hai"

Scenario: AC-20 E2E: đóng ở một board, mở ở board kia → comment mới vẫn được dịch
  Given fake/1 có closedStatuses ["Done"] và field Status, fake/2 không có quy tắc Status; cả hai đã lấy mốc
  And I_X đã được phát hiện và dịch (Status "Done" trên fake/1 chỉ được đặt sau đó)
  When I_X có comment mới "追加のコメント", Status trên fake/1 là "Done", trên fake/2 vẫn mở; runPoll() rồi runTranslation()
  Then trang /issues/I_X hiện bản dịch "[vi] 追加のコメント" và không hiện trạng thái đã đóng

Scenario: AC-21 E2E: /status liệt kê từng project khi có từ 2 project
  Given hai project fake/1, fake/2 đã lấy mốc; failGitHub(1, "network") rồi runPoll() (lời gọi đầu là scan của fake/1)
  When tôi mở "/status"
  Then khối "status-poll" có data-state="fail", "status-poll-reason" chứa "github:network" (bản ghi gộp)
  And thấy danh sách "status-poll-projects" có 2 dòng "status-poll-project" theo thứ tự seq
  And dòng 1 có data-seq="1", chứa "Fake Project", "status-poll-project-result" data-result="FAIL"
  And dòng 2 có data-seq="2", chứa "Bảng thứ hai", data-result="OK"

Scenario: AC-22 E2E: một project thì khối Poll như 009
  Given chỉ project mặc định, seedIssues([]) rồi runPoll()
  When tôi mở "/status"
  Then không có "status-poll-projects"; "status-poll-result" data-result="BASELINE" như 009 AC-8

Scenario: AC-23 Bảng kiểm trên Windows thật (thủ công, không chặn merge)
  Then các bước ở mục "Bảng kiểm Windows" được user chạy và ghi kết quả vào docs/spikes/diagnose.md
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/shared/infrastructure/app-config.test.ts` |
| AC-2 | unit | `apps/app/src/shared/infrastructure/sqlite/migrations.test.ts` (hoặc test migration riêng `0010`) |
| AC-3 | unit | `apps/app/src/contexts/tracking/application/sync-configured-projects.test.ts`, `…/infrastructure/sqlite-tracking-repository.test.ts` |
| AC-4 | unit | `apps/app/src/contexts/tracking/application/projects-sync-line.test.ts` |
| AC-5 | unit | `apps/app/src/main-wiring.test.ts`, `apps/app/src/composition-root.test.ts`, `apps/app/src/lifecycle.test.ts` |
| AC-6 | unit | `apps/app/src/contexts/tracking/application/poll-round.test.ts` |
| AC-7 | unit | `apps/app/src/contexts/tracking/application/poll-line.test.ts` |
| AC-8 | unit | `apps/app/src/contexts/tracking/application/poll-recorder.test.ts` |
| AC-9 | unit | `apps/app/src/contexts/tracking/application/poll-cycle.test.ts` (+ `poll-round.test.ts`) |
| AC-10 | unit | `poll-round.test.ts` |
| AC-11 | unit | `poll-round.test.ts` |
| AC-12 | unit | `apps/app/src/contexts/tracking/domain/tracking-decision.test.ts`, `…/domain/effective-closed.test.ts` |
| AC-13 | unit | `poll-round.test.ts` |
| AC-14 | unit | `poll-round.test.ts`, `…/domain/baseline-write.test.ts` |
| AC-15 | unit | `poll-cycle.test.ts` |
| AC-16 | unit | `apps/app/src/test-harness/routes.test.ts`, `apps/app/src/test-harness/fake-github.test.ts` |
| AC-17 | unit | `apps/app/src/queries/status.test.ts`, `apps/app/src/queries/onboarding.test.ts`, `apps/app/src/server/app.test.ts` |
| AC-18 | e2e | `e2e/specs/013a-multi-project-model.spec.ts` |
| AC-19 | e2e | `e2e/specs/013a-multi-project-model.spec.ts` |
| AC-20 | e2e | `e2e/specs/013a-multi-project-model.spec.ts` |
| AC-21 | e2e | `e2e/specs/013a-multi-project-model.spec.ts` |
| AC-22 | e2e | `e2e/specs/013a-multi-project-model.spec.ts` |
| AC-23 | thủ công | `docs/spikes/diagnose.md` (mục mới "Kiểm nhiều project") |

### Ảnh hưởng tới e2e đã khoá (mục tiêu: không sửa, không re-lock)
| Spec đã khoá | Phụ thuộc có nguy cơ | Cách giữ nguyên |
|---|---|---|
| `007-new-issue-toast` | body `Issue mới · Fake Project`; đúng một toast; issue đóng không toast | `reset` nạp lại `org:fake/1`, `seedIssues` vẫn là board của project đó với tên `Fake Project`; project gốc = project duy nhất; đóng hiệu lực một board = `isIssueClosed` cũ (AC-12 dòng 1) |
| `009-status-page` AC-8/9/10/15 | `status-poll` `data-state`, `status-poll-result` `data-result`, `status-poll-reason` chứa `github:network`, "Lấy mốc"/"Thành công", huy hiệu khi poll FAIL, `r.status` của `runPoll()` | bản ghi gộp một project = bản ghi 009 (AC-8); danh sách project chỉ hiện khi ≥ 2 (AC-22); `/__test__/poll` giữ trường `status` ở gốc; `failGitHub(1, …)` trúng `scanProject` của project duy nhất |
| `022-start-without-project` AC-9…15 | `setProjectConfigured(false/true)`, 409 `no_project`, khối Poll `idle`, guard `/onboarding`, issue cũ vẫn mở được | `/__test__/project` giữ nguyên ngữ nghĩa (đồng bộ rỗng / đồng bộ lại mặc định); bỏ project không xoá dữ liệu; `configured` = có project đang theo dõi |
| `008-issue-page` | Inbox liệt kê issue `contentsLoaded` của mọi project; trang issue; `closed` | `listRecentIssues` không lọc project; `issue.closed` vẫn có (nghĩa: đóng hiệu lực) |
| `011-translate-now` | mở issue bằng URL (`issue_not_on_board` khi chưa có trong bảng `issue`), `failGitHub` trên `fetchIssueByNumber` | `LoadIssueOnDemand` không đổi; `FakeGitHub.fetchIssueByNumber` tìm trên mọi board + `extraIssues` |
| `006b-read-state`, `006b-translation-queue` | tên `Fake Project` trong chuông/hàng đợi; huỷ → không theo dõi → `refresh_silent` | tên project theo project gốc; `refresh_silent` giữ trong `trackingDecision` |
| `024`, `smoke` | không | không |

Rủi ro chính: `/__test__/reset` quên nạp lại project mặc định (bảng `tracked_project` bị `clearAllTables` xoá) → mọi e2e hỏng. AC-16 khoá điều này bằng unit. Unit test đã có sẽ phải sửa (không bị khoá): `poll-line.test.ts` (thêm `project=`), `app-config.test.ts` (022 AC-1: `project = null` → `projects = []`), test của `ConfiguredProject`/`SwitchableConfiguredProject` (thay bằng port mới), `poll-cycle.test.ts` (repository mới), `composition-root`/`lifecycle` (vòng thay chu kỳ).

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm): Số hiệu project (`TrackedProject.seq`), Project đang theo dõi / đã bỏ (`removedAt`), Nguồn project (`source`: `config`/`app`), Đồng bộ cấu hình project (`SyncConfiguredProjects`, dòng `[projects] SYNC`), Issue trên board (`ProjectIssue`: `closed`, `onBoard`), Project gốc (`Issue.projectId`), Đóng hiệu lực (`effectiveClosed`), Vòng poll (`PollRound`), Bản ghi poll theo project (`ProjectPollRecord`), Ghi khi lấy mốc (`baselineWrite`). Sửa: `AppConfig` (`projects`), `ConfiguredProject` → `ConfiguredProjects`, Chu kỳ poll, Issue đã đóng, Lấy mốc.
- Aggregate / invariant / event thay đổi: `TrackedProject` giữ `CloseRule` + `seq` + `source` + `removedAt`; `Issue.projectId` bất biến (project gốc); `Issue.closed` = đóng hiệu lực; entity mới `ProjectIssue`; invariant lấy mốc (Q-5), đóng hiệu lực (Q-3), phát hiện chỉ khi `nodeId` chưa biết trên toàn app. Event không đổi hình; `projectId` = project gốc.
- Port mới hoặc đổi: `ConfiguredProjects.list(): ActiveProject[]` (đồng bộ, đọc DB; thay `ConfiguredProject.get()` của 022); `TrackingRepository` thêm phương thức cho project (thêm/cập nhật/bỏ/liệt kê theo `seq`, bản ghi poll theo project), cho `ProjectIssue` (đọc các board của một lô issue, ghi một hàng, đặt `on_board` theo lô) và `getIssues(ids)` theo lô; `listIssues(projectId)` đổi nghĩa thành issue có hàng `project_issue` của project; `lastSeen(projectId)` theo `project_issue`; `saveIssue` không đổi project gốc. `PollRecordStore` giữ nguyên (bản ghi gộp). `GitHubGateway` không đổi.
- ADR cần viết: **ADR-0021 (Proposed)** `docs/architecture/adr/0021-multi-project-issue-membership.md`.

## UI (nếu có)
Phạm vi nhỏ, chờ bước design chốt copy/style. Đề xuất ban đầu (designer có thể đổi copy và bố cục, giữ testid và điều kiện hiện):
- Trong khối "Poll board" (`status-poll`) của `/status`, dưới các Fact hiện có, khi `poll.projects.length ≥ 2`: danh sách `<ul data-testid="status-poll-projects" aria-label="Project">`, mỗi `<li data-testid="status-poll-project" data-seq="<seq>">`: số hiệu `#<seq>` (để tra với `[poll] … project=<seq>` trong log), tên project (nguyên văn, `title`; `null` → `owner/number`), `owner/number` dạng meta, kết quả chu kỳ cuối `<span data-testid="status-poll-project-result" data-result="<status>">` (nhãn giống `status-poll-result`: Lấy mốc / Thành công / Một phần / Lỗi) + giờ, lý do nếu FAIL (`status-poll-project-reason`). `last = null` → "Chưa poll".
- Một project hoặc trạng thái `idle`: không render danh sách (khối giữ nguyên như 009/022).
- Không thêm trang, không thêm mục sidebar, không đổi huy hiệu.

## Ngoài phạm vi
- Wizard thêm project, kiểm quyền, chọn Status trên UI (013b). Thêm project lúc đang chạy (013b; 013a đọc danh sách mỗi vòng nhưng chỉ đồng bộ cấu hình khi khởi động).
- Màn backlog, mở rộng `scanProject` lấy title/số/repo (023). Lọc Inbox theo project `/?project=` (010/023). URL trang issue vẫn không chứa project.
- Xoá dữ liệu project (016); listen/unlisten project, dịch bù, toast tóm tắt (018); quy tắc thông báo + chu kỳ poll theo project (014); glossary theo project (015).
- Hiển thị nhiều tên project trên toast/trang issue/hàng đợi (chỉ project gốc).
- Cho phép thiếu file `config.json` (013b xem lại).
- Đổi `LoadIssueOnDemand` cho issue không nằm trên board nào (ADR-0018 "Để mở").

## Câu hỏi mở
Mọi câu có khuyến nghị; orchestrator chốt ở GATE 1.
1. [x] Cấu hình: chuyển một lần rồi bỏ qua, hay đồng bộ mỗi lần khởi động? **Khuyến nghị: đồng bộ mỗi lần khởi động, chỉ với hàng `source = 'config'`** (Q-1). Lý do: trước 013b, sửa `config.json` bằng tay là cách duy nhất để thêm project thứ hai, sửa `closedStatuses`, bỏ project (giữ đúng hành vi 022 "bỏ project khỏi cấu hình → poller nằm im"); DB vẫn là nguồn duy nhất poller và UI đọc; cột `source` giữ chỗ cho 013b. Phương án "một lần" buộc user sửa DB bằng tay hoặc gọi API ghi không auth.
2. [x] Cùng lúc có `project` và `projects` → lỗi hay gộp? **Khuyến nghị: lỗi `config_invalid field=projects`.** Báo rõ hơn đoán ý; dòng `[startup] FAIL` chỉ đúng chỗ sửa.
3. [x] Issue đóng trên board này, mở trên board kia → theo dõi hay không? **Khuyến nghị: theo dõi (đóng hiệu lực = đóng trên mọi board đang tính).** Người dùng còn quan tâm qua board kia; bỏ sót nội dung tệ hơn dịch thừa. `state = CLOSED` vẫn đóng mọi nơi.
4. [x] Toast issue mới nằm trên nhiều board dùng tên project nào? **Khuyến nghị: project gốc (project đầu tiên theo `seq` thấy issue trong vòng đó), một toast.** Tất định, không cần đổi 007; ghép nhiều tên phụ thuộc thứ tự quét/dịch nên không tất định.
5. [x] Issue đã theo dõi qua project A được kéo vào board B → có báo "issue mới" không? **Khuyến nghị: không** (người dùng đã được báo; giữ nguyên tắc "issue mới = `nodeId` chưa biết", nay là trên toàn app).
6. [x] Project bị bỏ rồi thêm lại: lấy mốc lại hay tiếp tục từ mốc cũ? **Khuyến nghị: lấy mốc lại** (không báo/dịch dồn phần bỏ lỡ; dịch bù có chủ đích là 018).
7. [x] Định danh project trong dòng `[poll]`? **Khuyến nghị: `project=<seq>`** (số do app cấp, không phải số project GitHub), áp cả khi chỉ có một project; tra tên trên `/status`. Giữ 005b AC-27 vì log được gõ lại ra ngoài máy công ty.
8. [x] Trạng thái gộp của vòng khi các project khác nhau? **Khuyến nghị: FAIL > PARTIAL > BASELINE > OK, reason của project FAIL có `seq` nhỏ nhất, `lastSuccessAt` chỉ khi không project nào FAIL.** Bất kỳ project nào lỗi đều bật huy hiệu (đúng mục đích 009); một project thì không đổi gì.
9. [x] Danh sách project trên `/status`: làm ở 013a hay dời 013b? **Khuyến nghị: làm ở 013a nhưng nhỏ, chỉ hiện khi ≥ 2 project;** là đường cắt đầu tiên nếu implement vượt M (giữ `poll.projects` trong API).
10. [x] Đổi tên `Issue.projectId` thành `originProjectId` cho rõ nghĩa? **Khuyến nghị: không đổi tên trong 013a** (đụng event, job, toast, query, test của 6 story; giữ tên, ghi rõ nghĩa "project gốc" trong từ vựng và JSDoc). Xem lại nếu 014 cần phân biệt.
11. [x] Giới hạn số project trong cấu hình? **Khuyến nghị: không giới hạn trong 013a** (vision chỉ nói "nhiều"; mỗi project ≈ 3 trang quét + một lô chi tiết, GHES tắt rate limit). Ghi `ms=` từng project trên log để đo.

## Bảng kiểm Windows (AC-23, user chạy tay, ghi vào `docs/spikes/diagnose.md`)
Chỉ chép lại các dòng trạng thái (không owner, không title).
1. **Nâng cấp tại chỗ:** giải nén bản mới đè lên, giữ `dataDir` cũ (DB ở migration 9, `config.json` có khoá `project`). `pnpm start` → `[projects] SYNC active=1 added=0 updated=<0|1> removed=0`, rồi `[poll] OK project=1 …` (**không** phải BASELINE), không có toast nào cho issue cũ.
2. **Thêm project thứ hai:** đổi `project` thành `projects: [ <khối cũ>, <project thứ hai> ]`, khởi động lại → `added=1`; vòng đầu `[poll] OK project=1 …` và `[poll] BASELINE project=2 …`; không toast. `/status` có danh sách 2 project với tên đúng.
3. **Issue trên cả hai board:** thêm một issue thử vào cả hai board → đúng một toast, dòng 2 là tên project `#1`. Vòng sau không toast thêm.
4. **Đóng ở một board:** nếu project thứ hai có `closedStatuses`, chuyển issue thử sang cột đóng ở một board, thêm comment → trang issue vẫn có bản dịch comment.
5. **Lỗi một project:** sửa `number` của project thứ hai thành số không tồn tại, khởi động lại → mỗi vòng `[poll] FAIL project=2 github:project_not_found …` còn `[poll] OK project=1 …` vẫn chạy; `/status` báo lỗi, dòng `#2` FAIL.
6. **Bỏ project:** xoá phần tử thứ hai khỏi `projects`, khởi động lại → `removed=1`, chỉ còn dòng `project=1`.
7. **Cấu hình sai:** để cả `project` lẫn `projects` → `[startup] FAIL config_invalid field=projects`.
8. **`app.log`:** các dòng `[projects]` và `[poll] … project=` có trong `<dataDir>/logs/app.log`.

## Cần kiểm chứng
- Trên GHES thật: cùng một issue trên hai Projects v2 trả **cùng `nodeId`** qua `scanProject` của hai project (node id issue là toàn cục theo tài liệu GraphQL; kiểm bằng bước 3 bảng kiểm: một toast duy nhất chứng minh).
- Giá trị Status đọc qua `fieldValueByName` là của project item (mỗi board một giá trị) — đúng theo thiết kế 005a (`ProjectV2Item` thuộc một project); kiểm bằng bước 4.
- `ALTER TABLE … ADD COLUMN … CHECK (…)` và `UPDATE … ROW_NUMBER() OVER (ORDER BY rowid)` chạy trên `node:sqlite` của Node ≥ 24.15 (SQLite ≥ 3.25 có window function); kiểm bằng AC-2 trong CI. Nếu không, gán `seq` bằng subquery đếm `rowid` nhỏ hơn.

## Kế hoạch implement
(TDD, mỗi bước một commit. Lượt implementer 1: bước 1–7; lượt 2: bước 8–10.)
1. **Domain Tracking:** `effectiveClosed`, `baselineWrite` (hàm thuần + test); `trackingDecision` nhận `otherBoards`, trả `closedHere` (AC-12, test 005b/006b cũ giữ xanh); kiểu `ProjectIssue`, `ProjectPollRecord`; `TrackedProject` thêm `seq`, `source`, `removedAt`, `CloseRule`.
2. **Migration `0010-project-issue.sql`** + test nâng cấp từ 9 (AC-2).
3. **Repository:** `SqliteTrackingRepository` thêm phương thức project/`ProjectIssue`/`getIssues`; `saveIssue` không đổi `project_id` khi trùng; `listIssues`, `lastSeen` theo `project_issue`. Test trên `:memory:`.
4. **Cấu hình + đồng bộ:** `AppConfig.projects` (AC-1); `SyncConfiguredProjects` + `formatProjectsSyncLine` (AC-3, AC-4); port `ConfiguredProjects` + adapter SQLite (thay `ConfiguredProject`/`StaticConfiguredProject`).
5. **`PollCycle` nhiều board:** đọc stored theo lô toàn app, ghi `ProjectIssue`, đóng hiệu lực, lấy mốc theo Q-5, `on_board` (AC-9…AC-15 phần chu kỳ); `formatPollLine` thêm `project=<seq>` (AC-7).
6. **`PollRound` + `PollRecorder`:** vòng tuần tự, cô lập lỗi, chống chồng, bản ghi gộp + theo project (AC-6, AC-8, AC-10, AC-11, AC-13, AC-14 phần vòng).
7. **Harness + composition root + lifecycle:** `FakeGitHub` nhiều board (`seedBoard`, `seedIssues` = board `org:fake/1`); `/__test__/projects`, `/__test__/github/board`, `/__test__/poll` trả báo cáo vòng, `/__test__/project` qua đồng bộ, `/reset` đồng bộ lại project mặc định (AC-16); `Harness.setProjects`, `Harness.seedBoard` trong `e2e/support/harness.ts`; bảng trong `docs/architecture/testing-harness.md`. Nhánh thật: đồng bộ sau `openAppStorage`, in `[projects] SYNC`, Idle khi rỗng, `PollScheduler` chạy `PollRound`, nudge worker sau vòng (AC-5). Chạy toàn bộ e2e đã khoá: phải xanh không sửa spec.
8. **Read model + HTTP:** `StatusQuery` `poll.projects`, `configured` từ `ConfiguredProjects`; `OnboardingQuery` (AC-17).
9. **Web:** danh sách project trong `PollBlock` khi ≥ 2 (theo mục UI sau design) + test hàm nhãn (AC-21, AC-22).
10. **Docs:** `CLAUDE.md` (câu trạng thái, `pnpm start`: `projects`), `docs/spikes/diagnose.md` (mục "Kiểm nhiều project" = bảng kiểm), mẫu cấu hình trên `/onboarding` **không đổi** (khoá `project` vẫn hợp lệ; 013b thay màn này), roadmap.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-02 | Analyst viết spec draft: 23 AC (17 unit, 5 e2e, 1 thủ công), Cần UI: có (nhỏ). 11 câu hỏi mở, đều có khuyến nghị. Cập nhật `ubiquitous-language.md`, `bounded-contexts/tracking.md`; ADR-0021 Proposed. Cỡ M+ (hai lượt implementer), đường cắt: danh sách project `/status` sang 013b |
| GATE 1 | 2026-12-02 | Orchestrator duyệt (user giao toàn quyền duyệt GATE). Chốt cả 11 khuyến nghị. Lệch so với roadmap được chấp nhận: config đồng bộ mỗi lần khởi động (chỉ hàng `source=config`) thay vì chuyển một lần — lý do: trước 013b không có đường nào khác để thêm/bỏ project trên máy thật (zip + sửa config tay), và giữ hành vi 022 "bỏ project khỏi config → poller nằm im". Giữ danh sách project trên `/status` trong 013a (nhỏ, cần để tra `project=<seq>`); đường cắt sang 013b nếu vượt M. Mục tiêu: không sửa e2e đã khoá |
| 2 Design | 2026-12-02 | Bỏ qua designer (orchestrator quyết): UI chỉ là một danh sách trong khối `status-poll` đã có, dùng lại component/style của `/status` (Fact, nhãn kết quả của 009). Copy theo mục UI: số hiệu `#<seq>`, tên project, `owner/number`, nhãn kết quả như `status-poll-result`, "Chưa poll" khi chưa có lần poll |
| 3 E2E | 2026-12-02 | 5 test (AC-18…22) trong `e2e/specs/013a-multi-project-model.spec.ts`; harness thêm `setProjects`, `seedBoard`. 4 đỏ vì thiếu `/__test__/projects`, `/__test__/github/board`; AC-22 xanh sẵn (test chống hồi quy, chấp nhận). Orchestrator duyệt GATE 3, `pnpm e2e:lock` |
| 4 Implement | 2026-12-02 | Hai lượt implementer: bước 1–7 (ae5bb1b…0f42cb5), bước 8–10 + lỗi đồng bộ lúc khởi động (d90b2bf…ff87281). Chấp nhận dòng `[storage] FAIL` (cách format `StorageError` có sẵn của 005c) thay cho `[startup] FAIL`; thêm testid `status-poll-project-never` ngoài spec |
| 5 Verify | 2026-12-02 | Orchestrator chạy `pnpm verify`: exit 0, unit 1369/1369, lock OK, e2e 108 passed |
| Review fix | 2026-12-02 | Sửa theo reviewer: thêm ca discover bù vào `trackingDecision` (tham số `onThisBoard`), `skip_closed` không tiến mốc khi có board khác, ghi `project_issue`/`closed` chỉ khi khác, ghi hàng thành viên cả khi missing/kind đổi, `PollCycle` đọc project thay vì `ensureProject`, bản ghi poll theo project ghi sau cả vòng (Q-7), `HarnessProjects` chuyển sang `test-harness/`. Bảng quyết định AC-12 thêm hai dòng |
| 6 Review | 2026-12-02 | Vòng 1 CHANGES_REQUESTED (1 must-fix: issue mới đóng ở board seq nhỏ, mở ở board kia không bao giờ được phát hiện; 3 should-fix: mất comment khi `skip_closed` tiến mốc, ghi thừa mỗi chu kỳ, thiếu hàng thành viên) → sửa ở 1558017. Vòng 2 APPROVE; orchestrator vẫn cho sửa 3 should-fix (discover bù kẹt khi missing, event mang project gốc, chỉ discover bù khi mốc sau lấy mốc) → 7c75d3e. Giới hạn chấp nhận: issue cũ (updatedAt trước lấy mốc của project gốc) đóng ở P1 và mở ở P2 không được discover bù |
| 7 PR | 2026-12-02 | `pnpm verify` xanh (1376 unit, 108 e2e). Spec done, roadmap ✅. ADR-0021 giữ Proposed tới khi user chạy bảng kiểm Windows AC-23 |
