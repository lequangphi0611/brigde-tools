# Bounded Context: Tracking

## Aggregates

### `TrackedProject` (aggregate root)
- Trường: `id`, `owner`, `ownerType`, `number`, `title`, `listening`, `pollIntervalMin`, `notifyRules`, `lastPolledAt`, `baselinedAt` (005b), `closeRule` (005b, từ cấu hình).
- 005b: một project, cấu hình (`owner`, `ownerType`, `number`, `CloseRule`) tiêm vào `PollCycle` (chế độ fake: project cố định); 005c đọc từ `<dataDir>/config.json`. Bảng `tracked_project` chỉ giữ trạng thái chạy (`baselined_at`, `last_polled_at`), `id` suy từ `<ownerType>:<owner>/<number>`. `lastSeen` = max `Issue.ghUpdatedAt` (suy ra).
- (007) `title` = `ProjectV2.title` lấy trong cùng query quét board (`ProjectScan.title`, `null` nếu không đọc được, không làm scan lỗi), lưu cột `tracked_project.title` (migration `0005`), `PollCycle` cập nhật mỗi chu kỳ thành công khi khác giá trị đã lưu; `null` không ghi đè. Notification đọc để hiển thị dòng 2 của toast. Không in ra log. 013 dùng lại khi thêm project bằng URL.
- **Invariant:**
  - Chu kỳ đầu tiên (`baselinedAt = null`): chỉ **lấy mốc** từng issue (`Issue.updatedAt` + đóng/mở), không lấy chi tiết, không phát event — không báo dồn issue cũ (005b). Chu kỳ lỗi thì chưa lấy mốc, chu kỳ thành công đầu tiên mới lấy.
  - `listening = false` → không poll, không dịch.
  - Listen lại → backfill từ lúc dừng, phát `ProjectResumed { newItemCount }`.
  - (005b, user chốt 2026-11-27) `CloseRule` theo project: `statusField` (mặc định `Status`) + `closedStatuses` (rỗng = chỉ dùng state, không đọc Status khi quét). So tên option sau NFKC + trim + viết thường. Field Status `missing`/`not_single_select` → chỉ dùng state, `[poll] … warn=…`.

### `Issue` (aggregate root)
- Trường: `id` (GitHub node id), `projectId`, `repo`, `number`, `url`, `assignees`, `listening` (`null` = kế thừa; `false` = không theo dõi; thêm ở 006b vòng 2; trong code vắng `listening` = null), `unreadSince` + `lastTranslatedAt` (read state, 006b vòng 1, đã có; thay `readAt` dự kiến ở 010), `ghUpdatedAt`, `closed` (005b), `contentsLoaded` (005b; `false` = issue chỉ có mốc, `repo`/`number`/`url`/`assignees` chưa có).
- Trong code, dạng lưu của `Issue` là `StoredIssue` (`domain/issue.ts`; giữ tên vì chưa gồm danh sách `Content`, repository đọc `Content` riêng). Domain khai báo kiểu tối thiểu của dữ liệu GitHub ở `domain/github-view.ts` (không import port).
- Chứa danh sách `Content` (entity): `id` (`ContentId`: `title:<issueId>` / `body:<issueId>` / `comment:<commentNodeId>`), `kind: title|body|comment`, `ghId`, `author`, `text` (bản gốc tiếng Nhật nguyên văn, không chuẩn hoá), `hash` (sha256 của text nguyên văn), `ghCreatedAt`, `ghUpdatedAt`.
- **Invariant:**
  - Listen hiệu lực = `issue.listening ?? project.listening`.
  - Unlisten issue → nội dung mới không vào hàng đợi; có thể `translateNow`.
  - Issue có thể listen riêng khi project tắt `newComment`.
  - **Issue đã đóng** (005b): `state = CLOSED` hoặc Status thuộc `closedStatuses` của project → mọi chu kỳ không lấy chi tiết, không phát event, kể cả comment mới; mốc vẫn tiến trong lúc đóng. Mở lại thì theo dõi bình thường; chuyển đóng/mở **không** phát event; comment phát sinh lúc đóng không tính là mới khi mở lại (user chốt ở GATE 1 của 005b, 2026-11-27). Issue mới vào board mà đã đóng: chỉ lưu mốc. Listen riêng issue (019) / Dịch ngay (011) vẫn dùng được cho issue đóng.
  - **Quyết định theo dõi** (005b): `trackingDecision(stamp, stored, closeRule, baselined)` là chỗ duy nhất quyết định một issue trong một chu kỳ (`baseline` / `store_closed` / `skip_closed` / `discover` / `refresh` / `unchanged`). Chỉ `discover` và `refresh` lấy chi tiết. `Issue.updatedAt` mới phải **lớn hơn** mốc đã lưu (so bằng thời điểm, không so chuỗi); mốc không bao giờ lùi. Phát hiện không dùng `Clock`.
  - **Phân loại nội dung** (005b, `refresh`), mốc `M` = `ghUpdatedAt` trước chu kỳ: comment chưa biết có `createdAt > M` → mới; chưa biết mà `createdAt ≤ M` → lưu im lặng; issue chỉ có mốc thì title/body lưu im lặng lần đầu; content đã biết có hash khác → `edited`; content biến mất → giữ, không event.
  - (011, ADR-0018) **Lấy chi tiết theo yêu cầu** (`LoadIssueOnDemand`, mở issue bằng URL): chỉ issue đã có trong bảng `issue` (không trên board → từ chối, không lưu). Snapshot lấy ngoài transaction; trong một `UnitOfWork` đọc lại issue, áp ngữ nghĩa `refresh` dùng chung với `PollCycle`: mốc `max(M, snapshot.updatedAt)`, `contentsLoaded = true`, giữ `closed`; event `new_comment`/`edited` chỉ khi issue mở và snapshot mới hơn `M`, còn lại lưu im lặng; không bao giờ `IssueDiscovered`/`new_issue`. Poll đã ghi mốc ≥ snapshot (issue đã `contentsLoaded`) → không ghi đè; ghi trước poll → poll đọc lại ra `unchanged`. Cài đặt: phần ghi + phân loại của `refresh` là hàm dùng chung `refreshIssue` (`application/refresh-issue.ts`) cho cả `PollCycle` và `LoadIssueOnDemand`; lời gọi chồng cùng `repo#number` gộp trong bộ nhớ; log `[open-issue] OK events=<n>` / `NOT_FOUND` / `NOT_ON_BOARD` / `INVALID reason=…` / `FAIL reason=…` (không URL, repo, số, id).
  - (006b, draft) **Không theo dõi issue** (`listening = false`, đặt khi nghe `IssueTranslationCancelled`): `trackingDecision` trả `refresh_silent` cho issue đã biết, mở, có thay đổi → lấy chi tiết, lưu im lặng, mốc tiến, không event; issue đóng vẫn `skip_closed`. `LoadIssueOnDemand` với issue không theo dõi: lưu im lặng. `RelistenIssue` → `listening = null`, không dịch bù (019).
  - (006b vòng 1, đã triển khai) **Read state:** chưa đọc ⇔ `unreadSince ≠ null`. Handler `MarkUnreadOnTranslationReady` (trong transaction của worker, ADR-0011): event có mục được tính (`countsAsNewTranslation`) → `lastTranslatedAt = occurredAt`, `unreadSince ??= occurredAt`; issue không có thì bỏ qua (không rollback bản dịch). `markRead(upTo)` chỉ xoá khi `lastTranslatedAt ≤ upTo`; `markUnread(now)` → `unreadSince ??= now`. Issue chỉ có mốc không đánh dấu được. Migration `0008`: dữ liệu cũ đã đọc.
  - Issue trong `missing` của `fetchIssueDetails` hoặc biến khỏi board: giữ dữ liệu, không event, mốc không tiến. Quay lại board với `nodeId` đã biết thì so mốc bình thường (không phải issue mới).

## Domain events
Kiểu event (published language) ở `apps/app/src/shared/events/`, chỉ chứa ID + `reason` + thời điểm, không chứa nội dung. Phát qua `DomainEventPublisher` **đồng bộ trong transaction** của bên phát, mỗi issue một transaction (ADR-0011, Accepted): lưu trạng thái và giao event commit/rollback cùng nhau.

| Event | Khi nào | Ai nghe |
|---|---|---|
| `IssueDiscovered { projectId, issueId, occurredAt }` | Issue có `nodeId` chưa biết, đang mở, xuất hiện trên board sau khi project đã lấy mốc (kể cả issue cũ vừa được kéo vào board) | Translation, Notification |
| `ContentChanged { projectId, issueId, contentIds, reason, occurredAt }` | `reason`: `new_issue` (mọi content của issue mới), `new_comment` (chỉ comment mới), `edited` (title/body/comment đã biết có hash khác). Tối đa một event mỗi `reason` mỗi issue mỗi chu kỳ, `new_comment` trước `edited` | Translation (006: tạo/gộp job trong cùng transaction); bên báo không nghe `edited` |
| `IssueAssignedOrMentioned` | Assignee chứa tôi hoặc text có `@me` | Notification |
| `ProjectResumed` | Listen lại project | Notification (summary toast) |

Tracking nghe (006b, draft): `TranslationReady` (read state) và `IssueTranslationCancelled` (không theo dõi issue), cả hai trong transaction của Translation phía app.

## Ports
- `GitHubGateway` (story 005a, ADR-0010 Accepted; đã thay `fetchUpdatedIssues(project, since)`; `GitHubIssueSnapshot` có thêm `comments`, `DETAIL_BATCH = 25`, comment hơn 100 được phân trang):
  - `scanProject(project, { statusField }): ProjectScan` — phân trang **toàn bộ** item của board (≈3 trang với ~286 item), mỗi Issue lấy `nodeId`, `Issue.updatedAt`, `Issue.state` và giá trị field Status của item (`fieldValueByName`, single select → `{ name, optionId }`, không có → `null`) (`ProjectIssueStamp`); `ProjectScan.statusField` = `found`/`missing`/`not_single_select`/`not_requested`; PR, draft issue, item không có quyền chỉ đếm (`skipped`). Adapter không áp quy tắc close.
  - (011, ADR-0018) `fetchIssueByNumber({ repo, number }): GitHubIssueSnapshot | null` — một issue theo `owner/repo` + số (GraphQL `repository{issue(number)}`, biến qua stdin, comment phân trang); `null` = không đọc được (không có, không có quyền, là PR). Adapter `GhCliGateway` trả `null` khi `repository` hoặc `repository.issue` là null (không dựa vào văn bản lỗi), nhưng lỗi một phần do token (`scope_missing`/`not_authenticated`) vẫn ném `GitHubFailure`. Hình dạng `NOT_FOUND` thật trên GHES **chưa kiểm chứng** (bảng kiểm "Kiểm mở issue bằng URL" trong `docs/spikes/diagnose.md`).
  - `fetchIssueDetails(nodeIds): IssueDetails` — chi tiết theo lô (title, body, repo, number, url, assignees, **mọi** comment sắp theo `createdAt`); id không còn đọc được vào `missing`, không làm hỏng cả lô.
  - Lỗi: `GitHubFailure { reason }` (`gh_not_found` / `not_authenticated` / `scope_missing` / `project_not_found` / `projects_v2_unsupported` / `network` / `timeout` / `process_failed` / `bad_output`), không chứa owner/hostname/nội dung.
  - Adapter thật `GhCliGateway` (`contexts/tracking/infrastructure/gh-cli/`): `gh api graphql --input -`, không shell, biến GraphQL qua stdin; fake mức process `fake-gh.mjs`; fake trong bộ nhớ `FakeGitHub`. Hai adapter chạy chung contract test.
  - (009 draft, ADR-0019 Accepted) `checkAccess(): { login }` — kiểm `gh` có trong PATH, đã đăng nhập vào `GH_HOST`, có scope `read:project` bằng một query GraphQL `viewer { login projectsV2(first: 1) { totalCount } }` (`operationName: "Viewer"`), không cần project; ném `GitHubFailure`. Không ghi DB, không phát event. Người gọi: `EnvironmentChecks` (context Operations), không phải `PollCycle`.
- (009 draft) `PollRecordStore` (port Tracking, đồng bộ): `PollRecord { finishedAt, status, reason? }` của chu kỳ cuối + `lastSuccessAt`; adapter trên `SettingStore` (khoá `tracking.lastPoll`, `tracking.lastPollSuccessAt`), bền qua restart. Ghi bởi bọc quanh `PollCycle.run` dùng chung cho `PollScheduler` và `/__test__/poll`; chu kỳ ném lỗi ghi `FAIL internal`; ghi lỗi thì nuốt, **không bao giờ** làm chu kỳ lỗi. Hàm thuần `pollOverdue(lastFinishedAt, pollIntervalMin, now)`: trễ khi quá `3 × pollIntervalMin` phút.
- `TrackingRepository` (005b, port của context, đồng bộ vì `node:sqlite` đồng bộ): project, issue, content, `lastSeen`. Adapter `SqliteTrackingRepository` (bảng `tracked_project`, `issue`, `content`, migration `0003-tracking.sql`).
- `DomainEventPublisher`, `UnitOfWork` (`shared/ports`, ADR-0011).
- (006, draft) Translation đọc text gốc, title và `closed` qua port `IssueContentReader` của Translation; adapter `TrackingIssueContentReader` (`contexts/translation/infrastructure/`) bọc `TrackingRepository` (`getIssue`, `listContents`). Tracking không biết gì về job.
- Trang issue đọc `getIssue` + `listContents` qua read model `IssuePageQuery` (ADR-0013); thêm `listRecentIssues(limit)` chỉ đọc (issue `contentsLoaded`, mọi project, `ghUpdatedAt` giảm dần) và `listTitles(issueIds)` đọc title theo lô (một câu truy vấn, tránh N+1 ở danh sách). Link GitHub dùng `Issue.url` đã lưu (có host GHES), không ghép từ `GH_HOST`. Route `/issues/<encodeURIComponent(Issue.id)>` là định danh ổn định cho toast (007); node id duy nhất trên toàn GHES nên URL không chứa project (lọc theo project là query của trang danh sách, 010/013).
- **Rủi ro đa project (phát hiện ở 008, xử lý ở 013):** bảng `issue` PK = node id, chỉ một `project_id` → cùng issue trên 2 board sẽ xung đột. 013 cần tách issue ↔ project nhiều-nhiều bằng migration mới.
- `Clock` (chỉ cho `baselinedAt`, `lastPolledAt`, `occurredAt`).

## Quy tắc kỹ thuật đã biết (từ spike/thiết kế)
- Projects v2 không sort theo thời gian phía server → phân trang hết rồi sort phía client.
- Không dùng `item.updatedAt` (không rõ có đổi khi có comment).
- Filter `items(query: "updated:…")` không được làm nguồn duy nhất (spike S0.2: 2/286 item có `Issue.updatedAt` mới hơn `item.updatedAt`; server chỉ hiểu mức ngày) → quét toàn bộ board mỗi chu kỳ, so `Issue.updatedAt` phía client. GHES tắt rate limit.
- (Chốt ở 005b) So mốc theo **từng issue** (`Issue.ghUpdatedAt` đã lưu) thay vì chỉ một `lastSeen` của project: `nodeId` chưa biết = issue mới trên board kể cả khi `Issue.updatedAt` cũ (issue cũ vừa được kéo vào board); `lastSeen` vẫn giữ = max đã xử lý.
- Giả định comment mới làm `Issue.updatedAt` đổi: đúng trên mẫu máy thật (`newerComment=0`/145 issue có comment, `docs/spikes/projects-v2-polling.md` Lần 4). Sửa comment có thể không đổi (`editedComment`) → không thấy được comment bị sửa; chấp nhận vì sửa không báo.

### Read model và UI của read state (006b vòng 1)
- `UnreadQuery` (`queries/unread.ts`) cho chuông: `GET /api/unread` → số + tối đa 20 mục mới nhất + `asOf`; `IssueListQuery` thêm `unread`, `lastTranslatedAt`; `IssuePageQuery` thêm `read`. Lệnh ghi qua `POST /api/issues/:id/read|unread` và `POST /api/unread/mark-all-read`; UI luôn gửi `upTo` = mốc đang hiển thị (`lastTranslatedAt`, hoặc `asOf` cho "tất cả").
- Web: chuông trên shell (ADR-0017, mục "Ghi nhận khi triển khai"); dòng Inbox có chấm + nút icon "Đánh dấu đã đọc"; trang issue tự gửi `read` khi mở và khi bản dịch mới tới lúc đang xem (trừ khi người dùng vừa bấm "Đánh dấu chưa đọc"), lỗi gửi bị nuốt.
