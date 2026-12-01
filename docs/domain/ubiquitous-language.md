# Ubiquitous Language

Code, test, UI và tài liệu dùng **đúng** các từ dưới đây. Tên trong code = cột "Code".
Khi story đưa thêm khái niệm, `analyst` thêm vào đây TRƯỚC khi implement.

| Thuật ngữ | Code | Context | Định nghĩa |
|---|---|---|---|
| Dự án theo dõi | `TrackedProject` | Tracking | Một GitHub Project v2 người dùng đã thêm vào tool |
| Issue | `Issue` | Tracking | Issue GitHub nằm trên board của một TrackedProject. Định danh = GitHub node id |
| Nội dung | `Content` | Tracking | Một đoạn cần dịch: title, body hoặc một comment (`kind`) |
| Mốc đã thấy | `lastSeen` | Tracking | `Issue.updatedAt` lớn nhất đã xử lý. Luôn là của Issue, KHÔNG phải của project item ; theo project = max `Issue.ghUpdatedAt` đã lưu (suy ra, không lưu cột riêng — 005b). Phát hiện thay đổi so mốc **từng issue**, không so với `lastSeen` |
| Tên project | `TrackedProject.title` | Tracking | (007, draft) `ProjectV2.title` lấy cùng lần quét board (`ProjectScan.title`, `null` nếu không đọc được), lưu ở `tracked_project.title`, cập nhật mỗi chu kỳ; hiển thị nguyên văn, không dịch, không in ra log. 013 dùng lại khi thêm project bằng URL |
| Chu kỳ poll | `PollCycle` | Tracking | Một lần quét một project tìm thay đổi |
| Lần quét board | `ProjectScan` | Tracking | Kết quả `GitHubGateway.scanProject`: mọi Issue trên board (`ProjectIssueStamp`), số item bị bỏ qua (PR, draft, không có quyền), số trang (story 005a); (007, draft) `title` của project |
| Mốc của issue trên board | `ProjectIssueStamp` | Tracking | `{ nodeId, updatedAt, state, status }`: `updatedAt` = `Issue.updatedAt` (không phải của project item), `state` = `OPEN`/`CLOSED`, `status` = giá trị field Status của item hoặc `null`. Adapter chỉ trả dữ liệu, không áp quy tắc close |
| Issue đã đóng | `closed` (`isIssueClosed`) | Tracking | Issue có `state = CLOSED` **hoặc** giá trị Status của item thuộc danh sách close của project. Mọi chu kỳ: đang đóng thì không dịch, không báo (kể cả comment mới); mở lại thì theo dõi bình thường; người dùng vẫn listen riêng (019) / Dịch ngay (011) được |
| Field Status | `statusField` | Tracking | Tên field single select của Projects v2 dùng cho quy tắc close, cấu hình theo project (mặc định `Status`). Giá trị đọc được: `ProjectItemStatus { name, optionId }` |
| Danh sách close | `closedStatuses` | Tracking | Các giá trị Status coi là đã đóng, theo project; rỗng = chỉ dùng `state` (và không đọc field Status khi quét). So tên option sau NFKC + trim + viết thường (005b) |
| Quy tắc close | `CloseRule` | Tracking | `{ statusField, closedStatuses }` của một project; `isIssueClosed(stamp, rule)` áp quy tắc (005b); cảnh báo Status field không dùng được (`warn=`) do `PollCycle` suy từ `ProjectScan.statusField` |
| Lấy mốc | `baseline` / `baselinedAt` | Tracking | Chu kỳ đầu tiên của một project: chỉ lưu `Issue.updatedAt` + trạng thái đóng của mọi issue, không lấy chi tiết, không phát event. `TrackedProject.baselinedAt = null` = chưa lấy mốc |
| Issue chỉ có mốc | `contentsLoaded = false` | Tracking | Issue đã lưu mốc nhưng chưa có `Content` (từ lần lấy mốc, hoặc vào board khi đã đóng). Lần đầu lấy chi tiết: title/body/comment cũ lưu im lặng, chỉ comment có `createdAt` > mốc là mới |
| Quyết định theo dõi | `trackingDecision` | Tracking | Hàm domain duy nhất quyết định một issue trong một chu kỳ: `baseline` / `store_closed` / `skip_closed` / `discover` / `refresh` / `unchanged`. Unlisten issue (006b) và listen riêng (019) mở rộng tại đây |
| Mã nội dung | `ContentId` | Tracking | `title:<issueNodeId>`, `body:<issueNodeId>`, `comment:<commentNodeId>`; ổn định qua chu kỳ và restart |
| Lý do thay đổi | `ContentChangeReason` | Tracking | `new_issue` / `new_comment` / `edited`, trong `ContentChanged`. Bên báo (007/014) không nghe `edited` |
| Báo cáo chu kỳ | `PollReport` | Tracking | Kết quả `PollCycle`: `BASELINE` / `OK` / `PARTIAL` / `FAIL` + số đếm; in thành dòng `[poll] …` chỉ có mã và số (005b) |
| Vòng lặp poll | `PollScheduler` | Tracking | Chạy `PollCycle` ngay khi khởi động rồi mỗi `pollIntervalMin` phút sau khi chu kỳ trước xong; không chạy chồng; lỗi không dừng vòng lặp |
| Cấu hình app | `AppConfig` | Shared (hạ tầng) | File `<dataDir>/config.json`: `project { owner, ownerType, number, statusField, closedStatuses }`, `pollIntervalMin`, `claudeCliConfig`. Đọc khi khởi động nhánh adapter thật (005c). Tạm cho tới khi 013 có UI |
| Phát event | `DomainEventPublisher` | Shared (port) | `publish(events)` đồng bộ, gọi trong `UnitOfWork` của bên phát; handler chạy trong cùng transaction (ADR-0011). Adapter `InProcessEventBus` |
| Đơn vị công việc | `UnitOfWork` | Shared (port) | `run(fn)` đồng bộ trong một transaction SQLite; Tracking dùng một `UnitOfWork` cho mỗi issue mỗi chu kỳ (ADR-0011) |
| Chi tiết issue | `IssueDetails` | Tracking | Kết quả `GitHubGateway.fetchIssueDetails`: `GitHubIssueSnapshot` (kèm mọi comment) + `missing` (id không còn đọc được) |
| Lỗi GitHub | `GitHubFailure` | Tracking | Lỗi của port `GitHubGateway`: `reason` = `gh_not_found` / `not_authenticated` / `scope_missing` / `project_not_found` / `projects_v2_unsupported` / `network` / `timeout` / `process_failed` / `bad_output`; không chứa owner, hostname, id hay nội dung |
| Adapter gh | `GhCliGateway` | Tracking | Adapter thật của `GitHubGateway`: gọi `gh api graphql` qua `runGhCli` (không shell, query + biến qua stdin), ADR-0010 |
| Listen / Unlisten | `ListenState` | Tracking | Theo dõi hay không. Unlisten = dừng cả dịch lẫn báo |
| Kế thừa listen | `listening: null` | Tracking | Issue không đặt riêng → theo project |
| Tạm dừng toàn cục | `pausedUntil` | Notification | Chỉ tắt toast, vẫn poll và dịch |
| Quy tắc thông báo | `NotifyRules` | Notification | `newIssue`, `assignedOrMentioned`, `newComment` — theo project |
| Toast | `Toast` | Notification | Thông báo Windows; bấm mở `localhost` đúng issue. Port `Notifier.notify(toast: { title, body, openUrl })`; (007, draft) adapter thật `PowerShellToastNotifier` (ADR-0005, ADR-0016), fake `RecordingNotifier` |
| Loại toast | `ToastKind` | Notification | (007, draft) Lý do báo: `new_issue` (007); 014 thêm `new_comment`, `assigned_or_mentioned` |
| Quyết định toast | `toastDecision` | Notification | (007, draft) Hàm domain thuần: `TranslationReady` → `ToastKind` hoặc `null`. 007: `new_issue` khi có mục `reason = new_issue`. 014 (`NotifyRules`) và 017 (`pausedUntil`) mở rộng tại đây |
| Toast đã ghi nhận | `ToastRecord` | Notification | (007, draft) Hàng bảng `toast`: `{ issueId, projectId, kind, status, lastError }`, `status` `pending`/`sending`/`sent`/`failed`. Mỗi `(issueId, kind)` tối đa một hàng (bằng chứng "đã báo"); chèn trong transaction của `TranslationReady` (ADR-0016) |
| Bộ gửi toast | `ToastDispatcher` | Notification | (007, draft) Gửi `ToastRecord` `pending` ngoài transaction, tuần tự, **tối đa một lần** (`sending` trước khi spawn; còn `sending` lúc khởi động → `failed interrupted`); `start` / `nudge` / `drain` (fake) / `stop`; dòng `[toast] …` chỉ mã và số |
| Lỗi toast | `ToastFailure` | Notification | (007, draft) Lỗi của port `Notifier`: `reason` = `unsupported_platform` / `not_found` / `timeout` / `process_failed` / `bad_toast`; không chứa nội dung. Mã lưu ở `ToastRecord.lastError` thêm `content_missing` / `interrupted` / `internal` |
| Đọc nội dung toast | `ToastContentReader` | Notification (port) | (007, draft) Port Notification khai báo để đọc title tiếng Việt hiện hành + tên project (`TrackedProject.title`) lúc gửi; adapter bọc port đọc của Tracking và Translation phía app |
| Khoá một instance | `InstanceLock` (`acquireInstanceLock`) | Shared (hạ tầng) | (007a, draft) Khoá SQLite độc quyền trên `<dataDir>/instance.lock`, lấy trong `startup()` trước khi mở `app.db`, giữ suốt đời process, OS nhả khi process chết; bị chiếm → `[startup] FAIL already_running`. Chỉ `pnpm start` lấy (ADR-0015) |
| Toast tóm tắt | `SummaryToast` | Notification | Một toast "N mục mới" khi listen lại project |
| Bản dịch | `Translation` | Translation | Bản dịch đã lưu của **một đoạn**, khoá = `TranslationCacheKey`; thuộc tính `text`, `model`, `createdAt`; không lưu text nguồn (story 003) |
| Cache bản dịch | `TranslationCache` | Translation | Port tra/ghi `Translation` theo khoá (`lookup`/`store`); port trong `core-translate`, adapter SQLite ở app (bảng `translation`) |
| Khoá cache | `TranslationCacheKey` | Translation | `sourceHash` (sha256 text gốc của đoạn) + `direction` + `glossaryVersion` (thuật ngữ liên quan của đoạn) + `promptVersion` + `configuredModel`. Không gồm `hint`, model thực tế |
| Phiên bản mẫu dịch | `promptVersion` | Translation | Chuỗi do bên lắp đặt truyền vào cache (vd `CLAUDE_CLI_PROMPT_VERSION = "claude-cli/p1"`); tăng tay khi đổi system prompt, định dạng stdin hay luật che phần giữ nguyên |
| Model đã cấu hình | `configuredModel` | Translation | Giá trị cờ `--model` trong `args` của cấu hình Claude CLI (lần cuối thắng), không khai báo thì `""`. Khác `model` (model thực tế đọc từ output sau khi gọi) |
| Phiên bản engine | `EngineVersion` | Translation | `{ promptVersion, configuredModel }` mà `CachingTranslator` lấy mỗi lần dịch qua hàm do composition root truyền vào (`claudeCliEngineVersion(configPath)` cho adapter thật) |
| Translator có cache | `CachingTranslator` | Translation | Decorator của `Translator`: chỉ gửi các đoạn chưa có trong cache, ghi kết quả; lỗi cache không làm hỏng việc dịch |
| Chiều dịch | `Direction` | Translation | `{ from, to }`; MVP chỉ `ja→vi` |
| Đoạn dịch | `TranslationSegment` | Translation | Một chuỗi cần dịch trong một yêu cầu, `{ id, text }`; `id` mờ do bên gọi đặt (app map `Content` → đoạn) |
| Yêu cầu dịch | `TranslationRequest` | Translation | Lô đoạn dịch + `Direction` + ngữ cảnh, đi trong **một** lần gọi engine (cả issue một lần) |
| Kết quả dịch | `TranslationResult` | Translation | Đúng tập id của yêu cầu, cùng thứ tự, kèm `model`; không có kết quả một phần |
| Phần giữ nguyên | `ProtectedSpan` | Translation | Đoạn không được dịch: code block, inline code, URL, `@mention`, email, comment HTML, thẻ phân cách giả |
| Chỗ giữ | `placeholder` | Translation | Ký hiệu `⟦N⟧` thay phần giữ nguyên khi gửi cho engine, khôi phục nguyên văn sau khi nhận |
| Lỗi dịch | `TranslationFailure` | Translation | Lỗi của port: `reason` = `not_configured` / `input_too_large` / `timeout` / `process_failed` / `bad_output`; không chứa nội dung |
| Thuật ngữ | `GlossaryTerm` | Translation | Cặp ja↔vi (+ `note`). Trong `core-translate` là `GlossaryTermInput { ja, vi, note? }`; tầng chung/project là hai danh sách riêng. `projectId` (`null` = chung) chỉ có ở lưu trữ phía app (015). Project thắng khi trùng khoá |
| Khoá thuật ngữ | `termKey` | Translation | `ja` sau NFKC, gộp khoảng trắng, trim, viết thường. Hai thuật ngữ trùng ⇔ cùng khoá (ADR-0007) |
| Glossary đã gộp | `Glossary` | Translation | Kết quả `mergeGlossary(common, project)`: danh sách `{ ja, vi }` đã chuẩn hoá, khoá duy nhất, sắp theo khoá. Là `TranslationContext.glossary` |
| Thuật ngữ liên quan | `relevantTerms` | Translation | Thuật ngữ có phía nguồn xuất hiện (sau chuẩn hoá) trong text đã che của các đoạn; chỉ những thuật ngữ này vào prompt |
| Phiên bản glossary | `glossaryVersion` | Translation | `"g1-"` + 16 hex đầu sha256 của danh sách thuật ngữ đã chuẩn hoá; rỗng = `GLOSSARY_VERSION_EMPTY`. Đổi glossary → bản dịch cũ có thể dịch lại. Khoá cache dùng version của thuật ngữ liên quan tới **từng đoạn** (002 Câu hỏi 3, story 003) |
| Job dịch | `TranslationJob` | Translation (phía app) | (006, draft) Việc dịch của **một issue** trong hàng đợi bền (bảng `job`): `status` `queued`/`running`/`failed` (job xong thì xoá), `priority`, `attempts`, `nextAttemptAt`, `lastError` (mã lỗi). Mỗi issue tối đa một job chờ/lỗi và một job đang dịch. Code ở `apps/app/src/contexts/translation/` (ADR-0012), không ở core-translate |
| Mục của job | `JobItem` | Translation (phía app) | (006, draft) `{ contentId, reason }` trong một job (bảng `job_content`); gộp theo `contentId`, giữ `reason` mạnh hơn: `new_issue` > `new_comment` > `edited` |
| Ưu tiên job | `jobPriority` | Translation (phía app) | (006, draft) 1 = job có mục `new_issue`/`new_comment`, 0 = chỉ có `edited`. Lấy job theo `priority` giảm dần rồi FIFO. "Liên quan tới tôi" (mức cao hơn) thuộc 014 |
| Lấy job | `claim` | Translation (phía app) | (006, draft) Chọn job `queued` đã tới `nextAttemptAt`, issue không có job đang dịch; chuyển `running`, `attempts + 1` |
| Thử lại | `retryDecision` / `RetryPolicy` | Translation (phía app) | (006, draft) Quyết định sau lỗi dịch: thử lại sau `min(retryBaseDelaySec × 2^(n−1), retryMaxDelaySec)` tới `maxAttempts` rồi `failed`; `input_too_large` lỗi ngay; `not_configured` chờ không tính lần thử |
| Khôi phục hàng đợi | `recover` | Translation (phía app) | (006) Lúc khởi động: job `running` (process trước dừng giữa chừng) → `queued`, giữ `attempts`; hết lượt (`attempts ≥ maxAttempts`) → `failed` `internal`; in `[queue] START …`. (006c) Ở nhánh thật chạy **sau khi server lên**, trước `start()`; (007a, draft) chống hai instance bằng `InstanceLock` trên `dataDir`, bind cổng là lớp thứ hai; không được chạy khi worker đang có job |
| Worker dịch | `TranslationWorker` | Translation (phía app) | (006) Chạy job ngoài transaction, tối đa `concurrency` job cùng lúc; `pump` / `drain` (fake, test). (006c) `start`–`stop` (nhánh thật): bơm khi job xong, sau mỗi chu kỳ poll (`nudge`), theo một timer `min(nextAttemptAt sớm nhất − now, 60s)`; `stop` không lấy job mới, job đang chạy để nguyên |
| Đánh thức worker | `nudge` | Translation (phía app) | (006c) Hẹn một lần bơm sớm (gộp nhiều lần gọi); gọi sau khi chu kỳ poll xong, tức sau khi job mới đã commit. Không làm gì khi vòng lặp chưa `start` hoặc đã `stop` |
| Bản dịch nội dung | `ContentTranslation` | Translation (phía app) | (006, draft) Bản dịch hiện hành của một `Content` (bảng `content_translation`): `contentId`, `sourceHash` (hash text gốc đã gửi dịch), `text`, `model`, `translatedAt`. Khác `Translation` (cache theo khoá). 008 so `sourceHash` với `Content.hash` |
| Đọc nội dung issue | `IssueContentReader` | Translation (port) | (006, draft) Port đồng bộ Translation khai báo để đọc text gốc, title và trạng thái đóng lúc chạy job; adapter `TrackingIssueContentReader` bọc `TrackingRepository` |
| Bản dịch đã sẵn | `TranslationReady` | Translation → Notification | (006, draft) Event một lần mỗi job: `{ projectId, issueId, contents: [{ contentId, reason }], occurredAt }`, không chứa text |
| Cấu hình hàng đợi | `translationQueue` | Shared (hạ tầng) | (006c) Khối tuỳ chọn trong `AppConfig` (`<dataDir>/config.json`), số nguyên: `maxAttempts` (1–10, mặc định 3), `retryBaseDelaySec` (10–3600, 60), `retryMaxDelaySec` (60–86400, ≥ base, 1800); đọc khi khởi động. `concurrency` / `timeoutSeconds` (mỗi lần gọi con) lấy từ cấu hình Claude CLI, đọc lại mỗi lần (GATE 1 của 006, Câu 2); không có timeout cho cả job |
| Trang issue | `IssuePage` (route `/issues/:id`) | Tracking (UI) | (008) Màn đọc một issue: title, body, comment, mỗi nội dung một khối bản Việt cạnh bản Nhật, link GitHub (`Issue.url`), trạng thái dịch từng nội dung. `:id` = node id của `Issue`, `encodeURIComponent`; 007 dựng `http://localhost:<port>/issues/${encodeURIComponent(issueId)}` |
| Trạng thái dịch của nội dung | `ContentTranslationStatus` / `contentTranslationStatus` | Translation (phía app) | (008) Suy ra (không lưu) từ `ContentTranslation` + các `TranslationJob` của issue cho một `Content`: `translation` (không có / hiện hành / cũ) và `job.state` `queued` / `running` / `retrying` (job `queued` có `lastError`) / `failed`, ưu tiên `running` > `retrying` > `queued` > `failed`. Không có cả hai = "chưa dịch" |
| Bản dịch cũ | `stale` | Translation (phía app) | (008) `ContentTranslation.sourceHash ≠ Content.hash`: nội dung gốc đã sửa sau lần dịch; vẫn hiển thị, có đánh dấu |
| Read model | `IssuePageQuery` (`apps/app/src/queries/`) | (trên các context) | (008, ADR-0013) Module chỉ đọc ghép dữ liệu của nhiều context theo ID cho một màn hình, gọi phương thức đọc của port từng context; không ghi, không phát event |
| Dịch ngay | `translateNow` | Translation | Người dùng yêu cầu dịch issue chưa có bản dịch |
| Dịch bù | `backfill` | Tracking→Translation | Dịch phần bỏ lỡ khi listen lại |
| Cài đặt | `Setting` / `SettingStore` | Shared (hạ tầng) | Cặp khoá–giá trị chuỗi trong bảng `setting`. Khoá dạng `<context>.<tên>` (vd `notification.pausedUntil`); context tự mã hoá giá trị (story 004) |
| Thư mục dữ liệu | `dataDir` | Shared (hạ tầng) | Nơi chứa `app.db` (và log ở 009), ngoài thư mục code: `APP_DATA_DIR`, hoặc `%LOCALAPPDATA%\gh-issue-translator` trên Windows (ADR-0008) |
| Migration | `Migration` | Shared (hạ tầng) | File `NNNN-<tên>.sql`, một chuỗi đánh số liên tục cho toàn app; mỗi story thêm bảng thì thêm file kế tiếp, không sửa file đã merge |
| Phiên bản schema | `schemaVersion` | Shared (hạ tầng) | `PRAGMA user_version` = số migration cuối đã commit. App từ chối chạy khi lớn hơn migration nó biết |
| Lỗi lưu trữ | `StorageError` | Shared (hạ tầng) | `reason` = `open_failed` / `corrupt` / `invalid_migrations` / `migration_failed` / `schema_too_new`; kèm số migration và mã lỗi SQLite, không chứa dữ liệu |
