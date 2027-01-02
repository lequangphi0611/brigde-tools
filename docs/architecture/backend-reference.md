# Tra cứu backend (`apps/app/src`)

Chi tiết theo vùng code, tra khi sửa đúng vùng đó (tìm bằng tên file, tên symbol hoặc số story); không cần đọc cả file. **Luật bắt buộc nằm ở `apps/app/src/CLAUDE.md`**, file này không thay luật nào. Khác với code hoặc test thì code và test đúng, sửa lại đây.

Story đổi một vùng có mục ở đây thì cập nhật mục đó. Chi tiết chỉ thuộc một tool thì ghi ở `docs/product/tools/<tool>/README.md` hoặc `docs/domain/bounded-contexts/`, không thêm vào đây.

## Bản đồ thư mục

### `composition-root.ts`

NƠI DUY NHẤT chọn adapter thật/fake (APP_ADAPTERS), lắp handler event, dựng Queries

### `startup.ts, lifecycle.ts, main.ts, main-wiring.ts`

khởi động (khoá instance, config, DB), dừng có thứ tự

### `server/app.ts`

Hono: kiểm Host, CSP, /api/health, gọi register\<Tool>Api, /__test__ (chỉ fake), file tĩnh web/dist (index.html `Cache-Control: no-cache`, 129; `createApp(deps, { webRoot })`). `/assets/*` (199, AC-8): nén gzip bằng `hono/compress` và `Cache-Control: public, max-age=31536000, immutable`; file không có → 404 `no-store`, không rơi xuống index.html (tab mở từ trước lần deploy xin file cũ). Không nén `/api/*` (luồng SSE, ADR-0037)

### `server/push/`

luồng đẩy SSE (052, ADR-0037): `GET /api/events` (push-api.ts), PushHub (push-hub.ts: kết nối, lọc người nhận theo quyền, gộp tín hiệu, giữ kết nối 25 giây), route-signals.ts (`afterWrite` của createApiRouter: route ghi 2xx phát tín hiệu theo chủ đề, GET/4xx/5xx không phát), request-rate-meter.ts (request/giây 60 giây cho `/api/status`)

### `server/api-route.ts`

- createApiRouter: đăng ký route /api/* kèm { tool, access } (ADR-0017); trần thân `maxBodyBytes`/`bodyOptional` + `jsonBodyOf(c)` (073 review) dùng chung cho mọi route, kể cả tool;
- (116, ADR-0053) mức `scoped` (ghi trong phạm vi project được cấp: member có tool qua cổng, chỉ tool trong `SCOPED_TOOLS` của `tool-catalog.ts`): **handler `scoped` BẮT BUỘC kiểm phạm vi bằng `projectScopeOf(c)` trước khi ghi, ngoài phạm vi trả đúng như "không tồn tại" của route đó**; router không kiểm được thân handler;
- (117) translator đăng ký mọi route `scoped` qua helper cục bộ `scopedRoute` của `translator-api.ts` (handler nhận phạm vi làm tham số)
- (220, ADR-0086) `notUserAction: true` ở metadata: route ghi 2xx này không được đếm là lượt thao tác. **Bắt buộc khai** cho route ghi mà web tự gọi (không do người dùng bấm), route `POST` chỉ kiểm tra để hiện hộp thoại, và route cấu hình của admin mang id tool. `afterWrites(...)` gộp các móc sau route ghi, móc này lỗi không làm mất móc kia

### `server/viewer.ts`

currentViewer (người xem của request = user:\<id> của người dùng hiện tại, 048/029); currentUserId (id số của người dùng hiện tại, 088; `server/app.ts` truyền vào route tool cần ghi người thao tác vào log)

### `server/tool-catalog.ts`

- danh mục tool: APP_TOOL, GRANTABLE_TOOLS, SYSTEM_TOOLS (030), (173) ADMIN_ONLY_TOOLS (tool có thật nhưng chỉ admin, chưa cấp được: `slack-catchup`; cổng chặn member qua `isAdminOnlyTool`);
- (122) `WHATS_NEW_TOOLS` = `app` + id tool cấp được (giá trị `tool` hợp lệ của Mục Có gì mới, không có `admin`), truyền vào context Có gì mới như dữ liệu;
- (220) `USAGE_TOOLS` = tool cấp được + tool chỉ admin (mọi tool có màn hình riêng; không có `app`, `admin`): tool được đếm lượt dùng;
- (115) danh mục tính năng key chung `SHARED_KEY_FEATURES` (hôm nay `WORKLOG_AI_FEATURE`, `MEMBER_TRANSLATE_AI_FEATURE`; thứ tự = thứ tự hiển thị), composition root truyền vào Kho bí mật AI như dữ liệu; tính năng mới (116) thêm đúng một mục ở đây + một nhãn web;
- (176) `SLACK_CATCHUP_AI_FEATURE` khai riêng, chưa vào danh mục này vì tool chỉ admin dùng

### `server/access.ts`

đọc quyền của người dùng hiện tại từ DB mỗi request (030)

### `server/identity/access-gate.ts`

cổng phân quyền /api/* (030): decideRouteAccess → 403 forbidden

### `server/identity/`

HTTP nền tảng của danh tính (029): cổng phiên cho /api/* (session-gate.ts), cookie bt_session_\<port>, clientAddressOf (địa chỉ socket), identity-api.ts (/api/session, /api/setup, /api/account/password), auth-line.ts (dòng [auth], gồm INVITE_CREATED/INVITE_STOPPED không token)

### `server/identity/invite-api.ts`

khu Quản trị (058): /api/admin/{grantable-tools,invites,invites/:id/stop} với tool hệ thống `admin` (SYSTEM_TOOLS); `inviteBaseUrl()` do composition root cấp (URL link mời dựng mỗi lần đọc, không lưu); grantable-project-catalog.ts bọc TrackingRepository.listProjects() theo cấu trúc (Identity không import tool)

### `server/identity/invite-signup-api.ts`

route CÔNG KHAI của link mời (059, ADR-0034): `GET /api/invites/:token` (xem trước), `POST /api/invites/:token/signup` (tạo tài khoản `member`, 201 + cookie phiên); một mã `404 invite_unavailable` cho link sai/dừng/hết hạn; `SignupThrottle` 10 lần/15 phút/địa chỉ; log `INVITE_SIGNUP`/`INVITE_SIGNUP_FAIL`, không token/URL/username/mật khẩu

### `server/identity/member-api.ts`

màn Thành viên (033): `/api/admin/members*` (list, `PUT :id/access`, `POST :id/lock|unlock|reset-password`, `PUT :id/username`, `PUT :id/role` nâng/hạ admin: 062) với tool hệ thống `admin`; mọi thao tác theo `userId`; `registerMemberApi(api, MemberApiDeps)` (deps dựng ở `wireIdentity`, cả nhánh thật lẫn fake, mật khẩu tạm `CryptoTemporaryPasswords`); `Cache-Control: no-store` cho đặt lại mật khẩu; log `MEMBER_ACCESS_SET`/`ACCOUNT_LOCKED`/`ACCOUNT_UNLOCKED`/`PASSWORD_RESET`/`USERNAME_CHANGED`/`ROLE_CHANGED` (chỉ id) và `LOGIN_FAIL reason=account_locked`

### `contexts/identity-access/`

- context NỀN TẢNG (không thuộc tool nào, không import tools/): tài khoản, mật khẩu scrypt, phiên phía server, thiết lập admin lần đầu, giới hạn đăng nhập sai, link mời (058: Invite, quyền mẫu, token lưu rõ, migration 0015, ADR-0032;
- 059: `SignUpWithInvite`, `GetInvitePreview`, link nguồn `invite_signup` migration 0017, ADR-0034;
- 118: `GrantProjectToAdder`;
- 120a, ADR-0056: `RevokeRemovedProject` thu hồi board đã gỡ (xoá hàng quyền board, bỏ board khỏi quyền mẫu link mời; composition root lắp `wireProjectRemovedRevoke`), `ReadProjectAudience` người xem của project chỉ đọc (adapter port `ProjectAudience` của translator: `translatorProjectAudienceOf`)) (domain/application/infrastructure; ADR-0030, doc docs/domain/bounded-contexts/identity-access.md)

### `contexts/ai-secrets/`

- context NỀN TẢNG Kho bí mật AI (067, ADR-0040): virtual key + base URL https của app (niêm phong qua kernel bí mật `shared/` (087): ngữ cảnh `tokenContext(owner)`, `BASE_URL_CONTEXT` không gian tên `ai`, AAD giữ byte 067, fixture tương thích `infrastructure/testing/sealed-067.fixture.ts`), model + kiểu header theo key; `AiCredentialSource.resolve(owner)` giao bản rõ cho composition root; domain thuần (`parseAiBaseUrl`, `parseAiToken`, `maskAiToken`…), infrastructure (`SqliteAiSecretRepository`, migration 0019);
- (068) `CheckAiConnection` kiểm thử kết nối qua port `AiGatewayModels` (LiteLLM `GET /v1/models`; adapter `AnthropicApiGatewayModels`, fake `FakeAiGateway`); không import `tools/`, Identity hay `@app/ai-core`, trừ `infrastructure/` (không phải test) được import riêng entry phụ `@app/ai-core/anthropic-api`; (073/114/115) `UserAiCredentialSource.resolveForUser(userId, feature)` (mã tính năng của danh mục key chung, bắt buộc: chỉ thu hẹp, mã ngoài danh mục → ném) cho tool gọi AI theo người dùng; phạm vi key chung ở `application/shared-key-scope.ts` (`SharedKeyScopeSetting` nhận `SettingStore` + danh mục, khoá `ai.sharedKeyOff.<mã>`; `GetSharedKeyScope`, `SetSharedKeyScope`) (L13);
- (073) key AI cá nhân chủ `user:<id>` (`SaveUserAiKey`/`DeleteUserAiKey`/`GetUserAiKey`, `CheckUserAiConnection`), port `UserAiCredentialSource` cho tool khác (cài bằng `ResolveUserAiCredential` nhận `AiSecretsDeps`, composition root xuất `Deps.userAiCredentials`);
- (114, ADR-0052) luật key chung: key cá nhân `not_set` thì rơi sang key của app (hàm thuần `sharedKeyChoice`, `aiKeyInUseOf` ở `domain/secret-state.ts`), `needs_reentry` không rơi; kết quả `ResolveUserCredentialResult` mang `keySource: user | app`; `GetAiKeyInUse` cho trang Key AI (doc docs/domain/bounded-contexts/ai-secrets.md)

### `contexts/monitoring/`

context NỀN TẢNG Số đo vận hành (220, ADR-0086): `domain/usage.ts` (kiểu, `ActiveUsers` cửa sổ 5 phút trong RAM, `oldestKeptDay`); `application/` (`RecordUsage` không bao giờ ném, port `UsageRepository`, dòng `[usage]`); `infrastructure/sqlite-usage-repository.ts` là nơi duy nhất nhắc bảng `usage_day`, `usage_peak` (0053). (224) `domain/usage-status.ts` (`toolUseState`, `usageGroup`, `parseUsageThresholds`: luật xếp nhóm), `GetUsageOverview`, `UsageThresholdSetting` (khoá `monitoring.usageThresholds`, hỏng thì mặc định), port `AccountDirectory` cài ở composition root (`accountDirectoryOf`). (225) `domain/outage.ts` (`outagesOf`, `outageDuring`, `serviceOfCode`: sự cố hệ ngoài, bảng mã → hệ, khoảng nối), `application/error-overview.ts` (`GetErrorOverview`, `GetPersonErrors`). (226) `domain/bottleneck.ts` (ngưỡng nghẽn, `isSlowOver`, `isFailedOver`, `windowNow`, `worstWindow`), `application/speed-overview.ts` `GetSpeedOverview` (nơi duy nhất ghép số đo, ngưỡng, sự cố từ `GetOngoingOutages`), `SpeedThresholdSetting` (khoá `monitoring.speedThresholds`), port `TranslateQueue` cài ở composition root bằng `TranslationWorker.queueNow`. (227) `domain/attention.ts` (mức của việc, `isSevereOutage`, `isNoticeDue`), `application/attention.ts` (`GetAttention` gom ba use case đọc, `AttentionBoard` giữ số ở menu 2 phút; app fake không giữ), `application/notify-severe.ts` `NotifySevere` (chạy từ `MeasureMachine.afterBeat`, dòng `[attention]`), port `BackupHealth`, `MachineNotifier` (`machineNotifierOf` ở composition root). (234) `domain/told.ts` (`isAboutOutage`, `isAboutOutageOrLater`, `toldAtOf`: tin nào nói tới sự cố nào, ai đã được báo), ghép vào kết quả ở `readWeek` của `error-overview.ts` nên mọi trang cùng có; port `ToldLog` cài ở composition root bằng `MessageRepository.aboutSince`. (228) `domain/data-kind.ts` (`sizeByKind`), `domain/data-growth.ts` (`growthOf`, `monthsLeft`), `application/data-overview.ts` `GetDataOverview`; port `IdleBoards` cài bằng `IdleBoardsQuery` của translator. Luật L20: chỉ import chính nó và `shared/`

(221) Sổ lỗi: `domain/app-error.ts` (kiểu, mốc gộp và giữ, `errorCodeOf` chỉ nhận thứ đúng dạng mã); `application/record-errors.ts` `RecordErrors` (gom RAM, ghi sau 1 giây, thử lại thưa dần, `stop` ghi nốt lúc tắt trong `lifecycle.ts`), port `ErrorLogRepository`, dòng `[errors]`; `infrastructure/sqlite-error-log-repository.ts` là nơi duy nhất nhắc bảng `error_event`, `error_day` (0054)

(222) Tốc độ và máy: `domain/speed.ts` (chuỗi số đo, mốc chậm, giờ, thời gian giữ), `domain/machine.ts` (`mergeMachineDay`); `application/record-speed.ts` `RecordSpeed` (gộp trong RAM, `flush` ghi), `application/measure-machine.ts` `MeasureMachine` (nhịp 5 phút, chỉ app thật), port `SpeedRepository`, dòng `[speed]`; `infrastructure/sqlite-speed-repository.ts` là nơi duy nhất nhắc bảng `speed_hour`, `speed_day`, `machine_day` (0055). Đọc máy: `shared/infrastructure/machine/node-machine-probe.ts` (port `MachineProbe`, vì L20 cấm context import `node:`)

### `contexts/messaging/`

context NỀN TẢNG Tin nhắn và góp ý (223, ADR-0087): `domain/message.ts` (`checkBody`: chuẩn hoá rồi đếm theo code point), `domain/recipients.ts` (`resolveRecipients`: ai nhận, ai bị bỏ qua); `application/` (`SendMessage`, `RecallMessage` (233), `ListAudiences`, `SentMessages`, `MyMessages`, port `MessageRepository`, `RecipientDirectory`; use case tự phát `app.messages` có đích sau transaction, chỉ khi có gì đổi); `infrastructure/sqlite-message-repository.ts` là nơi duy nhất nhắc bảng `member_message*` (0062, 0063, 0064), trừ lệnh xoá của harness. `RecipientDirectory` cài ở composition root (`recipientDirectoryOf`). Luật L21: chỉ import chính nó và `shared/`, không log

### `contexts/whats-new/`

- context NỀN TẢNG Có gì mới (122, ADR-0059): `domain/` thuần (không zod, không I/O: `whats-new.ts` kiểu `WhatsNewEntry`/`WhatsNewDraft`/`WhatsNewBatch` + luật text/lý do noNote/id/date/số story, `forbidden-terms.ts` từ cấm G5 (ranh giới từ Unicode, không `\b`) `WHATS_NEW_FORBIDDEN_TERMS`/`WHATS_NEW_FORBIDDEN_PATTERNS`/`forbiddenTermsIn`, `release-rules.ts` `unreleasedStories`/`batchReferenceProblems`, (124) đầu vào gom `whatsNewGatherPlan`/`mergedFixEntry`); `infrastructure/` (`whats-new-schema.ts` zod strict `parseWhatsNewDraft`/`parseWhatsNewBatch`, `whats-new-files.ts` `WHATS_NEW_BATCH_DIR`/`readWhatsNewBatchDir`/`readWhatsNewDrafts`/`whatsNewRepoProblems` (dòng lỗi kiểm toàn repo), (124) `readWhatsNewGatherInput` (đầu vào gom cho `pnpm -s whats-new-unreleased`): không ném, không log);
- (125) `domain/visibility.ts` (Mốc Có gì mới `whatsNewStartDate` giờ VN, `WhatsNewReader`, lọc mục, "mới nhất trên", `visibleBatchesFor`/`unseenBatchesFor`); `application/` (port `WhatsNewBatchSource`, `WhatsNewSeenRepository`, `AccountCreatedAtReader`; `WhatsNewCatalog` đọc đợt một lần lúc lắp ráp, giữ đợt phát hành; `whats-new-line.ts` dòng `[whats-new]`; `GetMyUnseenWhatsNew`, `MarkWhatsNewSeen`: không log, chỉ ghi dấu cho đợt đang hiện); `infrastructure/sqlite-whats-new-seen-repository.ts` (bảng `whats_new_seen`, migration 0040, không cột giờ); không import `tools/`, `server/`, `test-harness/`, context khác (L18); kiểm toàn repo ở `scripts/whats-new/` (doc docs/domain/bounded-contexts/whats-new.md)

### `../whats-new/`

(122, ADR-0059) NGOÀI src: thư mục Đợt phát hành `apps/app/whats-new/<id>.json` (mỗi đợt một file, đi theo zip; vắng = chưa có đợt nào); `WHATS_NEW_BATCH_DIR` trỏ tới đây theo `import.meta.url`. Mục nháp ở `docs/features/<NNN-slug>/whats-new.json`

### `server/ai/ai-settings-api.ts`

- `/api/admin/ai-settings*` (067): tool hệ thống `admin`, chỉ trả dạng che, `Cache-Control: no-store`, JSON lỗi bắt bằng `.catch`; `registerAiSettingsApi(api, AiSettingsApiDeps)`;
- (068) `POST …/check` (`write`, zod strict `{ token?, authHeader? }`, gọi `CheckAiConnection` với `c.req.raw.signal`; kết quả kiểm thử luôn 200 + `result`, 400 chỉ cho `invalid_input`/`invalid_token`);
- (115) `GET|PUT …/shared-key-scope` (`read`/`write`, thân PUT zod strict `{ feature, shared }` trần 1024 byte, mã ngoài danh mục → 400 `unknown_feature`) → `{ features: [{ feature, shared }] }`

### `server/ai/account-ai-key-api.ts`

- `/api/account/ai-key*` (073): key AI cá nhân của chính người dùng, tool `app` (`read` cho GET, `self` cho PUT/DELETE/POST check; mọi người đã đăng nhập, kể cả member chưa được cấp tool nào); chủ key lấy từ phiên, zod strict (trường thừa `owner`/`userId` → 400 `invalid_input`), thân đọc có trần 16 KiB, DELETE đòi thân `{}`, `Cache-Control: no-store`; `registerAccountAiKeyApi(api, AccountAiKeyApiDeps { getKey, saveKey, deleteKey, checkKey, getKeyInUse })`;
- (114) `GET /api/account/ai-key/in-use` (tool `app`, `read`, no-store) → `{ source: user | app } | { source: none, reason }` (route riêng để body `AccountAiKeyView` giữ dạng 073);
- (115) `source: app` mang thêm `excludedFeatures` chỉ khi admin tắt key chung cho ít nhất một tính năng

### `server/messaging/messages-api.ts`

(223, ADR-0087) Người nhận (`app`): `GET /api/messages/unread`, `GET /api/messages`, `PUT /api/messages/seen` (chỉ tin Thông tin), `POST /api/messages/:id/ack` (nút Đã hiểu). Admin (`admin`): `GET /api/admin/messages/audiences`, `GET /api/admin/messages?before=`, `GET /api/admin/messages/:id/recipients`, `POST /api/admin/messages`, `POST /api/admin/messages/:id/recall` (233). Hợp đồng đầy đủ: spec 223, 233, 234 (`about`). Bốn route ghi nằm trong `SILENT_ROUTES`: use case tự báo đúng người

### `server/monitoring/usage-api.ts`

(220, ADR-0086) `POST /api/usage { tool, board?, issue? }` (`app`, `self`, trần 256 byte, strict, `board` và `issue` chỉ cho tool trong `SCOPED_TOOLS` (228, `RecordBoardOpen`), `tool` thuộc `USAGE_TOOLS`): web báo mở màn hình; tool không được cấp thì bỏ qua, vẫn 200; không phát tín hiệu đẩy (`USAGE_PATH` trong `SILENT_ROUTES`). `createUsageActions` là móc sau route ghi, đếm lượt thao tác. (224) `GET /api/admin/usage`, `PUT /api/admin/usage/thresholds { startDays, idleDays }` (`admin`, `server/monitoring/usage-overview-api.ts`): hợp đồng đầy đủ ở spec 224

### `server/monitoring/error-api.ts`

- (221, ADR-0086) `createErrorWatch` → `around` (móc `ApiAround` bao quanh cổng và handler của mọi route, trừ `/api/events`, `/api/usage`, `/api/client-errors`) và `reporter` (`ErrorReporter` đưa cho tool và việc nền). Báo mà vắng `userId` hay `source` thì lấy của request đang xử lý (`AsyncLocalStorage`); **việc chạy nền phải khai cả hai**, vì timer do request đánh thức vẫn thấy request đó, hoặc chạy trong `within({ source, userId }, …)` (tự log, 206);
- `server/monitoring/api-error.ts` `apiErrorOf(method, status, body)`: response lỗi nào là lỗi gì. Route có mã lỗi hệ ngoài mới thì thêm vào `EXTERNAL_CODES`; mã thao tác mới nói về một hệ ngoài mà không bắt đầu bằng tên hệ thì thêm vào `SERVICE_OF_CODE` (`contexts/monitoring/domain/outage.ts`, 225); `OWN_FAULT` (hệ ngoài từ chối vì quyền của chính người gọi) không áp cho GitHub, vì app dùng một tài khoản chung;
- `POST /api/client-errors { tool, code, at? }` (`app`, `self`, trần 512 byte, strict, không nhận chữ tự do): web báo trang hỏng; không phát tín hiệu đẩy;
- nơi tự báo: `poll-errors.ts`, `translate-errors.ts`, `ToastDispatcher`, `PeriodicBackup`, `DraftBatchWriter`, `RunAutoLog`, `AutoLogLoop`, `CatchupChannels`, `memo-errors.ts`, `callWithUserAiKey` (composition root), và cổng Jira bọc bằng `watchJiraErrors` (`tools/worklog-assistant/contexts/worklog/infrastructure/jira-http/jira-error-watch.ts`, ngoại lệ có tên của L17)

### `server/monitoring/error-overview-api.ts`

(225) `GET /api/admin/errors`, `GET /api/admin/errors/people/:userId` (`admin`, `read`): hợp đồng đầy đủ ở spec 225, phần đã báo ai ở spec 234

### `server/monitoring/speed-overview-api.ts`

(226) `GET /api/admin/speed` (`admin`, `read`), `PUT /api/admin/speed/thresholds` (`admin`, `write`, trần 256 byte): hợp đồng đầy đủ ở spec 226. Không trả số theo giờ hay theo ngày của từng route (ADR-0087)

### `server/monitoring/attention-api.ts`

(227) `GET /api/admin/attention`, `GET /api/admin/attention/count` (`admin`, `read`): hợp đồng đầy đủ ở spec 227

### `server/monitoring/data-overview-api.ts`

(228) `GET /api/admin/data` (`admin`, `read`): hợp đồng đầy đủ ở spec 228. Cỡ DB: `shared/infrastructure/sqlite/sqlite-storage-sizes.ts` (`dbstat`, cần Node từ 22.16); cỡ thư mục sao lưu: `shared/infrastructure/backup/backup-folder-size.ts`. **Thêm bảng mới thì khai loại dữ liệu ở `server/data-catalog.ts`**

### `server/monitoring/speed-watch.ts`

- (222, ADR-0086) `createSpeedWatch` → `around` (đo mọi route trừ `UNWATCHED_ROUTES`, bao ngoài móc của 221 bằng `aroundAll`; trừ lúc chờ hệ ngoài; bỏ 401, 403) và `calls` (port `ExternalCalls`);
- **hệ ngoài mới phải bọc bằng `measuredCall`** (`shared/ports/external-calls.port.ts`), mọi lần chờ khác vì hệ ngoài bọc bằng `waitedCall`, nếu không lúc chờ bị tính là app chậm. Đang bọc: `measuredGitHub`, `measuredSlack`, `measuredTranslator`, `watchJiraErrors`, và trong composition root `measuredAiCall`, `waitedGateway`, lần kiểm môi trường, lúc đợi `Retry-After` của Slack. Lý do AI hỏng thành kết quả gì: `shared/ai-outcome.ts`

### `server/whats-new/whats-new-api.ts`

(125, ADR-0059) `GET /api/whats-new` (`app`, `read`, no-store) → `{ batches: [{ id, date, entries }] }` đợt chưa xem của chính người gọi; `PUT /api/whats-new/seen` (`app`, `self`, trần 8 KiB, zod strict `{ batchIds: [1–50 id] }`, id không đang hiện bị bỏ qua, 200 `{ ok: true }`); `whatsNewReaderOf(user, access)` thuần dựng Người đọc Có gì mới từ `currentUserOf` + `userAccessOf`; `registerWhatsNewApi(api, WhatsNewApiDeps { getUnseen, markSeen })`. PUT không phát tín hiệu đẩy (`SILENT_ROUTES` ở `server/push/route-signals.ts`); không log

### `tools/<tool>/`

- code của một tool (hiện có: translator, worklog-assistant, todo, slack-catchup (170: context `catchup`, port `SlackGateway` chỉ đọc, lệnh `slack-check`; luật L19, ADR-0070;
- 171: tóm từng channel, port `CatchupAi`, adapter `catchupAiOf` khoá gateway + `AnthropicApiProvider` ở composition root, ADR-0071/0072;
- 172: gộp memo `MergeMemo`, lệnh `slack-memo-trial` với runtime `slackMemoTrialRuntime` ở composition root;
- 173: cấu hình của admin `application/source-settings.ts`, bảng `catchup_workspace` migration 0048, khoá `SettingStore` `catchup.*`, port `current-ai-gateway.port.ts` bọc `GetAiSettings` ở composition root, route `/api/slack-catchup/admin/*`;
- 174: Kết nối Slack theo người và workspace, bảng `catchup_connection` migration 0049, token niêm phong `slack`/`user_token`, bản rõ chỉ mở trong `application/slack-credentials.ts`, route `self` `/api/slack-catchup/connections*`, dán token chỉ từ loopback;
- 175: danh sách channel gộp các workspace và kiểm lựa chọn `application/catchup-channels.ts`, không bảng, route `/api/slack-catchup/channels`, `/api/slack-catchup/selection/check`;
- 176: tạo memo chạy nền `application/memo-runs.ts` (ADR-0073, lifecycle gọi `recover`/`stop`), mọi lần gọi AI qua `application/memo-ai-calls.ts`, bảng `catchup_memo*` migration 0050, chủ đề đẩy `slack-catchup.memo`, route `/api/slack-catchup/memos*`, AI theo người dùng `catchupMemoAiOf` ở composition root;
- 177: đọc, liệt kê, xoá memo `application/memo-detail.ts`, chỉ chủ memo, người khác 404;
- 178: gỡ workspace trọn luồng `SourceSettings.removeWorkspace` (đòi `confirmed`, xoá token mọi người, `MemoRuns.stopIn`)). Cấu trúc và luật: ADR-0028; hướng dẫn từng tool ở docs/product/tools/\<tool>/README.md

### `tools/<tool>/contexts/<ctx>/`

- todo: task-board (145: sticky và việc riêng theo `user_id`, bảng `todo_sticky`/`todo_task` migration 0043;
- 146: cột `position` và `deleted_at` ở migration 0044, sửa và xoá mềm/khôi phục (`application/rename-task.ts`, `edit-sticky.ts`, `set-task-deleted.ts`, `set-sticky-deleted.ts`), đặt chỗ (`application/place-task.ts`, `place-sticky.ts`; port `placeTask`, `placeSticky` dời cả hàng đã xong và đã xoá), phương thức đọc của repository mặc định bỏ hàng đã xoá và việc trong sticky đã xoá; chủ đề đẩy `todo.board`, tên không vào log;
- 147: Hôm nay, bảng `todo_today_item` migration 0045 (`domain/today-item.ts`, `application/choose-for-today.ts`, `place-today-item.ts`, port `today-repository.port.ts` không join bảng việc, `infrastructure/sqlite-today-repository.ts`, `ref_id` luôn là `String(id)`;
- 150a: cờ và hạn, bảng `todo_signal` migration 0051, port `SignalRepository`, route `PUT /api/todo/signals/{important,due}`;
- 195: nhãn Đang làm, cột `doing_at` migration 0052, `application/set-doing.ts` dùng chung luật mốc `set-mark.ts` với `SetImportant`, route `PUT /api/todo/signals/doing`;
- 151a: `signals` trong GET kèm mốc `importantAt` cho khu gợi ý (quy tắc ở web); không bản in-memory, unit dùng SQLite `:memory:`; `GetBoard` trả `today` dạng tham chiếu theo ngày VN của `Clock`; route `PUT /api/todo/today/{item,place}`; 194: hai route này nhận thêm ngày kế hoạch và GET trả `plan`, luật ngày ở `domain/plan-day.ts`, không migration;
- 157, ADR-0063: sticky con (`application/open-child-sticky.ts`, `reopen-above.ts`), cây thuần `domain/tree.ts` quyết "còn trên bảng" cho cả SQLite lẫn bản trong bộ nhớ, cột `parent_task_id` migration 0046, route `PUT /api/todo/tasks/:id/child`; 196: `application/count-open-today.ts`, route `GET /api/todo/today/open-count` trả đúng `{ openCount }`, đọc mục Hôm nay rồi `findTask` từng việc thay vì cả bảng vì web hỏi ở mọi trang); doc docs/domain/bounded-contexts/task-board.md);
- translator: tracking, translation (116, ADR-0054: `job` thêm người yêu cầu + luật key + nguồn key của lần chạy, migration 0035; port `JobKeyCheck` kiểm key lúc Dịch ngay của member, composition root cài), notification, operations (kiểm môi trường `gh` + Claude CLI + provider AI qua port `AiProviderProbe`, 072; không bảng, không event);
- worklog-assistant: worklog (088, ADR-0044: địa chỉ Jira trong `SettingStore` khoá `worklog.jiraBaseUrl`, kiểm máy chủ Jira qua port `JiraGateway` ở `tools/worklog-assistant/shared/ports/`, adapter `HttpJiraGateway` ở `infrastructure/jira-http/`;
- 089: Jira PAT theo người niêm phong qua `SecretCipher` (loại `jira`/`pat`) + liên kết định danh Jira, bảng `worklog_jira_link`/`worklog_jira_pat` (migration 0020), bản rõ PAT chỉ mở trong `application/jira-credentials.ts`, fixture unit test ở `infrastructure/testing/`;
- 090: đọc worklog của chính mình theo ngày VN UTC+7 (`domain/vn-date.ts`, `jira-datetime.ts`, `jira-issue-key.ts`, `jira-worklog.ts`, `my-worklogs.ts`; use case `application/read-my-worklogs.ts`, không bảng, không cache; `JiraGateway.listWorklogs`;
- 091: lịch tháng/tuần và ngày thiếu (`domain/worklog-calendar.ts`, use case `application/read-worklog-calendar.ts`, mỗi kỳ một `ReadMyWorklogs.range`), ngày nghỉ theo người (`domain/day-off.ts`, `application/day-off.ts`, port `application/day-off-repository.port.ts`, `infrastructure/sqlite-day-off-repository.ts`, bảng `worklog_day_off` migration 0021);
- 092: nhắc log work (`domain/short-day-reminder.ts`, `domain/reminder-time.ts`; `application/short-day-tracker.ts` giữ bản đếm ngày thiếu theo người trong bộ nhớ, `application/worklog-reminder.ts`; port `application/reminder-time-repository.port.ts`, `infrastructure/sqlite-reminder-time-repository.ts`, bảng `worklog_reminder_time` migration 0022; chủ đề đẩy `worklog-assistant.reminder`;
- 095, ADR-0046: nháp theo ngày có phiên bản + chat soạn nháp bằng AI (`domain/worklog-draft.ts`, `draft-operation.ts`, `draft-ai-output.ts`, `draft-prompt.ts`, `chat-thread.ts`; `application/save-draft-day.ts`, `chat-thread.ts`, `send-chat-message.ts` (khoá một lượt mỗi người trong bộ nhớ, dòng `[worklog-ai]`), `draft-views.ts`; port `draft-assistant-ai.port.ts`, `active-rule-set-reader.port.ts` (adapter cả hai ở `composition-root.ts`: `UserAiCredentialSource.resolveForUser` + `AnthropicApiProvider`, `ReadRuleSetSnapshot.current`), `draft-repository.port.ts`, `chat-repository.port.ts`, `infrastructure/sqlite-draft-repository.ts`, `sqlite-chat-repository.ts`; bảng `worklog_draft_day`/`worklog_draft_entry`/`worklog_chat_thread`/`worklog_chat_message` migration 0025; lượt chat không ghi Jira;
- 096: kiểm và log nháp hàng loạt lên Jira (`domain/reference-match.ts`, `log-check.ts`, `log-batch.ts`; `application/preview-log-batch.ts` (`JiraGateway.readIssue`), `log-draft-batch.ts` (kiểm trước, rồi ghi qua `draft-batch-writer.ts`: `JiraGateway.addWorklog`, dòng `[worklog] LOG_BATCH`), `log-batch-gate.ts` (một lô mỗi người trong bộ nhớ, `batch_in_progress`); `jira-issue-check.ts` (hằng giờ đọc ticket dùng chung 096/093b; `jiraCheckOf` của 096);
- 093b: kiểm ticket bộ rule `domain/rule-ticket-check.ts` (`ruleTicketCheckPlan`, trần 50), `application/check-rule-tickets.ts` (`CheckRuleTickets`, `JiraGateway.readIssue`, đọc phiên bản qua `RuleSetVersionReader`, dòng `[jira] RULE_TICKET_CHECK`), route `GET …/rule-sets/:id/ticket-check`; port `logged-worklog-repository.port.ts`, `infrastructure/sqlite-logged-worklog-repository.ts`; bảng `worklog_log_batch`/`worklog_logged_entry` migration 0026; route `GET /api/worklog-assistant/log-batch/preview`, `POST …/log-batch`;
- 201: title ticket cho bảng nháp `domain/ticket-title.ts` (trần 30 khoá), `application/read-ticket-titles.ts` (`ReadTicketTitles`, `JiraGateway.readIssue`, dòng `[jira] TICKET_TITLES`), vòng đọc tuần tự `readIssuesInOrder` ở `application/jira-issue-check.ts` (chung với 093b), route `GET …/ticket-titles`;
- 204: chuyển ngày worklog đã log `domain/worklog-move.ts`, `application/move-logged-worklog.ts` (`MoveLoggedWorklog`, `JiraGateway.readWorklog`, `JiraGateway.updateWorklogStarted`, dòng `[jira] WORKLOG_MOVE`), kiểm danh tính trước lần ghi `application/jira-identity-check.ts` (chung với 096), `LoggedWorklogRepository.recordMoved`, route `POST …/worklogs/move`;
- 205, ADR-0077: lịch tự log `domain/auto-log-schedule.ts`, `domain/auto-log-plan.ts` (luật dòng sạch), `application/auto-log-schedule.ts` (dòng `[worklog] AUTO_LOG`), `hold-draft-entries.ts`, `preview-auto-log.ts`, port `auto-log-schedule-repository.port.ts`, `infrastructure/sqlite-auto-log-schedule-repository.ts` (migration 0058, cột `held` của nháp), `jira-read-cache.ts` (kết quả đọc Jira nhớ 5 phút trong bộ nhớ, chỉ cho nhìn trước), route `…/auto-log/*`, `POST …/drafts/hold`;
- 206, ADR-0077 mục 4, 5: tự log tới giờ hẹn: `application/auto-log-loop.ts` (30 giây, chỉ nhánh thật, `lifecycle` start/stop) → `run-auto-log.ts` (một vòng, dòng `[worklog] AUTO_LOG_RUN`), `auto-log-claims.ts` (nhận ngày tới giờ theo mốc; `SetAutoLogSchedule`, `SetDayOff` đổi cấu hình qua `whileChanging`), `domain/auto-log-run.ts`, port `auto-log-run-repository.port.ts` + `infrastructure/sqlite-auto-log-run-repository.ts` (migration 0059), port `auto-log-account-directory.port.ts` (adapter ở composition root), `auto-log-results.ts`; `draft-batch-writer.ts` = đường ghi worklog duy nhất, chung với `log-draft-batch.ts`; `confirm-not-logged.ts`;
- 207, ADR-0077 mục 7: hoàn tác lần tự log `domain/auto-log-undo.ts`, `application/undo-auto-log.ts` (`UndoAutoLog`, dòng `[worklog] AUTO_LOG_UNDO`, `[jira] WORKLOG_DELETE`; nơi duy nhất gọi `JiraGateway.deleteWorklog`), `LoggedWorklogRepository.undoLinesOf` và các hàm cùng nhóm (migration 0060), khoá `undo` ở `auto-log-results.ts`, route `POST …/auto-log/results/undo`;
- 206: dòng nháp `uncertain` gửi trình duyệt kèm `issueUrl` (`draftEntryViewOf`, `GetDraftDay`/`SaveDraftDay` nhận `issueUrlOf` dựng ở composition root, vì application nháp không import `JiraGateway` (L17)). member không đọc được địa chỉ Jira ở đâu khác mà khối "Chưa rõ đã ghi chưa" cần link. Không có ticket hoặc chưa đặt địa chỉ thì không có khoá. Ticket đã gửi lưu ở cột `uncertain_ticket` (0061, `setUncertain` ghi cùng dấu; `writeDays` giữ lại). `LogBatchGate.hideVersion`/`publishedVersion`: lô đang chạy thì người đọc nháp (`GET /drafts`, `GET /auto-log/preview`, `GET /log-batch/preview`, bản đọc đầu lượt chat) thấy phiên bản trước lô.
- 102, ADR-0047: Jira Cloud: Loại Jira trong `SettingStore` khoá `worklog.jiraFlavor`, xác thực `JiraAuth = JiraPat | JiraCloudAuth` (email + API token, `domain/jira-cloud-auth.ts`, niêm phong `jira`/`cloud`), biến thể REST v3 ở `infrastructure/jira-http/cloud-jira-api.ts` qua vận chuyển chung `jira-transport.ts`, định danh `accountId`, cột `flavor` migration 0027, route `GET /api/worklog-assistant/jira-flavor`;
- 099: học từ lần sửa: `domain/edit-example.ts` (so ánh xạ ticket/mẫu tham chiếu giữa hai phiên bản, chọn ≤ 10 ví dụ trong 20 000 ký tự), `AiOrigin.firstProposal` (`worklog-draft.ts`), port `application/edit-example-repository.port.ts` (≤ 50 mỗi người, cắt trong `add`) + `rule-set-version-reader.port.ts` (adapter bọc `ReadRuleSetSnapshot.of`/`.latest` ở `composition-root.ts`), use case `application/edit-examples.ts`, `infrastructure/sqlite-edit-example-repository.ts`, bảng `worklog_edit_example` migration 0028; ví dụ ghi cùng transaction với bản ghi đã log ở `draft-batch-writer.ts` (`LOG_BATCH ... examples=<n>`), gửi AI ở `send-chat-message.ts` (`TURN ... ex=<n>`); route `GET /api/worklog-assistant/edit-examples?ruleSetId=`, `DELETE …/edit-examples/:id`);
- logging-rules (093, ADR-0045: bộ rule log work của từng người, phiên bản bất biến; `domain/rule-text.ts`, `reference-pattern.ts`, `project-mapping.ts`, `rule-set.ts`; `application/get-rule-set.ts`, `save-rule-set.ts` (một `UnitOfWork.run`, `baseVersion` → `version_conflict`), `read-rule-set-snapshot.ts` (API đọc cho Worklog; người đọc đầu tiên: adapter `ActiveRuleSetReader` của 095), port `application/rule-set-repository.port.ts`, `infrastructure/sqlite-rule-set-repository.ts`; bảng `logging_rule_set`/`logging_rule_set_version` migration 0023;
- 094: instruction thuộc nội dung phiên bản (`domain/instruction.ts`), tên bộ (`domain/rule-set-name.ts`), nhiều bộ (≤ 10), một bộ đang dùng, xoá mềm (`application/list-rule-sets.ts`, `manage-rule-sets.ts`, `rule-set-views.ts`), migration 0024 (`name`, `active`, `deleted_at`, index duy nhất từng phần một bộ đang dùng);
- 098: AI rà instruction, chỉ đề xuất, không ghi (`domain/instruction-review.ts`, `application/review-instruction.ts`, port `application/instruction-review-ai.port.ts`, adapter dựng ở `composition-root.ts` bằng key cá nhân 073);
- 100: share/copy bộ rule (`domain/rule-set-share.ts`; `application/share-rule-set.ts` `GetRuleSetShare`/`ShareRuleSet`/`UnshareRuleSet`, `shared-rule-sets.ts` `ListSharedRuleSets`/`GetSharedRuleSet`/`CopySharedRuleSet`; port `application/share-owner-directory.port.ts` `ShareOwnerDirectory`, adapter `shareOwnerDirectoryOf` ở `composition-root.ts` đọc `ListAccounts` + quyền tool của Identity (L17); migration 0029 bảng `logging_rule_set_share`, `DeleteRuleSet` xoá bản share cùng transaction); không gọi Jira, không event, chỉ một dòng log `[worklog-ai] REVIEW` (mã + số đếm) ở `review-instruction.ts`); luật L17)

### `tools/<tool>/contexts/<ctx>/domain/`

thuần: kiểu, invariant, hàm quyết định. Không I/O, không Date.now, không import ngoài domain

### `tools/<tool>/contexts/<ctx>/application/`

use case, handler event, worker; *.port.ts khai báo port của context

### `tools/<tool>/contexts/<ctx>/infrastructure/`

adapter: sqlite-*-repository, adapter hệ ngoài (gh-cli/, powershell-toast/), testing/ (process giả)

### `tools/<tool>/queries/`

read model cho UI của tool, ghép nhiều context của tool, chỉ đọc (ADR-0013); translator (120a): `project-manage.ts` `ProjectManageQuery` màn project của admin (`GET /api/projects/manage`, mục mới theo `ProjectActivitySeen`); (228) `idle-boards.ts` `IdleBoardsQuery` board không ai mở, đang tốn gì, job đang chờ của nó: nơi duy nhất quyết định board nào bị nêu; (018, ADR-0088) trường `scan` và `notScannedSince` của các query lấy từ trạng thái quét của board, `queue.ts` tách job `held` khỏi hàng đợi: query mới đếm hay liệt kê job chờ phải lọc `held = 0`

### `tools/<tool>/http/<tool>-api.ts`

register\<Tool>Api(api, deps, viewerOf, projectScopeOf) + \<Tool>ApiDeps: route /api/* của tool (zod schema ở đây); (018) `PUT /api/projects/:seq/scan { paused }` (`admin`, `write`): hợp đồng đầy đủ ở spec 018; (230) `content-cleanup-api.ts` ba route `/api/issue-cleanup` (chỉ admin, gồm cả bộ đệm của 231): hợp đồng ở spec 230

### `tools/<tool>/shared/{ports,events}/`

port và event dùng trong tool: GitHubGateway, Notifier, TrackingEvent, TranslationEvent; translator (116): `AccountNames` (tên tài khoản của người yêu cầu job cho read model Hàng đợi; composition root cài bằng kho tài khoản qua `translatorAccountNamesOf`, tool không import Identity)

### `tools/<tool>/cli/<lệnh>/`

lệnh pnpm riêng của tool (main.ts mỏng + run-\<lệnh>.ts có test)

### `tools/<tool>/test-harness/`

fake riêng tool (FakeGitHub, ScriptedTranslator…) + routes.ts (\<tool>Harness: route /__test__ của tool)

### `shared/`

kernel kỹ thuật mọi tool dùng, không mang nghiệp vụ tool nào

### `shared/infrastructure/gh-host.ts`

(181) máy chủ GitHub: resolveGhHost (biến GH_HOST thắng khoá ghHost của config.json), acceptGhHost (cài đặt platform.ghHost, từ chối đổi máy chủ khi DB còn project đang theo dõi hoặc còn issue); composition root truyền GH_HOST cho gh

### `shared/infrastructure/network-mode.ts`

(032, ADR-0038) NetworkMode (loopback|lan) từ khoá `lan` của config.json, isAllowedHost/hostnameOf, bindAddressOf (127.0.0.1|0.0.0.0), AppAddresses (local() cho toast, share() cho link mời); network-line.ts dựng `[startup] network=…` + `listening on …` (không in host/IP)

### `shared/project-scope.ts`

ProjectScope (all | only): phạm vi project truyền từ server vào tool (030)

### `shared/infrastructure/backup/`

(156, ADR-0062) bản sao định kỳ: luật thuần (`periodic-backup-rules.ts`), lượt + lịch (`periodic-backup.ts`, dòng `[backup]`), `BackupStatus`; adapter `SqliteDatabaseBackup` (`infrastructure/sqlite/`) và port `ports/database-backup.port.ts` dùng chung với CLI `service`; composition root chỉ lắp ở nhánh thật

### `shared/seal-aad.ts`

(087, ADR-0043) sealAad: AAD `bt-<namespace>:v1:<field>:<subject>` của ngữ cảnh niêm phong, kiểm dạng (InvalidSealContextError); kernel không biết loại bí mật cụ thể

### `shared/ports/`

Clock, UnitOfWork, SettingStore, DomainEventPublisher; (087) SecretCipher (SealContext = loại bí mật + chủ thể), MasterKeyStore

### `shared/infrastructure/secrets/`

(087, ADR-0043; mã từ 067) AesGcmSecretCipher, FileMasterKeyStore (`<dataDir>/secrets/ai-master.key`, MỘT khoá chủ cho mọi loại bí mật), InMemoryMasterKeyStore (nhánh fake + harness), masterKeyIdOf. Composition root dựng một kho khoá chủ + một cipher mỗi process (`Deps.secrets`); luật L16 ở architecture.test.ts

### `shared/vn-date.ts`

(147) ngày giờ VN thuần (UTC+7 cố định): VnDate, parseVnDate, vnDateOf, vnTimeOf, addVnDays, vnDaysBetween, vnDayBounds; Worklog xuất lại từ `domain/vn-date.ts` của nó

### `shared/events/`

domain-event.ts (kiểu gốc DomainEvent)

### `shared/infrastructure/`

sqlite/ (mở DB, migration, UoW), events/ (bus), logging/ (file log xoay vòng, tee; chỉ nhánh thật), config, data-dir, instance-lock

### `shared/testing/`

đồ giả kỹ thuật dùng chung: ControllableClock, RecordingEventBus, clearAllTables

### `cli/service/`

CLI nền tảng: cài/chạy nền/deploy/rollback (không import tools/, contexts/)

- Windows và macOS (179, ADR-0075): khác biệt thuần ở `domain/service-platform.ts`, bộ adapter chọn ở `infrastructure/platform-adapters.ts`, test macOS ở `*.darwin.test.ts` chạy trên Linux
- Chuyển máy (180, 183, ADR-0076): `pack` trên Windows, `restore` trên macOS, định dạng gói ở `domain/move-package.ts`

### `cli/litellm-check/`

CLI chẩn đoán (064): `pnpm -s litellm-check`, gọi LiteLLM qua `@app/ai-core/anthropic-api` (không import trực tiếp `@anthropic-ai/sdk`); main.ts mỏng + run-litellm-check.ts thuần theo deps (`fetch` tiêm được). Chỉ import node built-in, `@app/ai-core/anthropic-api` và file cùng thư mục (luật AC-16 ở architecture.test.ts). Hướng dẫn: docs/spikes/litellm-messages-api.md

### `cli/ai-check/`

CLI kiểm LiteLLM (072): `pnpm -s ai-check [--data-dir <abs>]`, mở app.db chỉ đọc (không migrate, không tạo khoá chủ), `GET /v1/models` bằng credential đã lưu qua `CheckAiConnection`, in một dòng `ai-check OK|WARN|SKIP|FAIL …` (chỉ mã, tên biến CA/proxy, dấu vân 8 hex); `pnpm diagnose` spawn lệnh này (cả trong task `--scheduler`). main.ts mỏng + run-ai-check.ts thuần theo deps (`fetch` tiêm được) + ai-check-line.ts; testing/seed-ai-store.ts cho test. Chỉ import node built-in, contexts/ai-secrets/, shared/, `@app/ai-core/anthropic-api`, file cùng thư mục (luật L15 ở architecture.test.ts)

### `cli/user/`

CLI khôi phục (060, ADR-0033): `service user list|reset-password <username> [--yes]`; run-user.ts thuần theo deps, user-database.ts (mở app.db có sẵn, không migrate; phần dùng chung ở shared/infrastructure/sqlite/open-existing-database.ts, 070), user-recovery.ts, main-user.ts (nạp động từ cli/service/main.ts chỉ khi lệnh là `user`). Chỉ import contexts/identity-access/, shared/, cli/service/ (luật L11 ở architecture.test.ts: không tools/, server/, test-harness/, file gốc)

### `test-harness/`

khung /__test__ (/reset, /clock, /build-info), mount route của tool; chỉ APP_ADAPTERS=fake

### `test-harness/network.ts`

(032) HarnessNetwork + POST /__test__/network: đổi allowlist Host + địa chỉ chia sẻ trong bộ nhớ, KHÔNG đổi bind (app fake luôn 127.0.0.1)

### `test-harness/ai-secrets.ts`

(067) POST /__test__/ai-secrets/master-key { state: lost|corrupt } điều khiển `InMemoryMasterKeyStore`; (068) POST|GET /__test__/ai-secrets/gateway điều khiển/đọc `FakeAiGateway`; `/reset` về khoá rỗng, gateway `{ models: [] }`, bộ đếm 0

### `test-harness/identity.ts`

/__test__/identity/* (admin mặc định fake-user + phiên token cố định, xoá/tạo tài khoản và phiên, ghi đè địa chỉ client; 029)

### `test-harness/usage.ts`

(220) `GET /__test__/usage` → `{ days, peaks }` đọc thẳng số đếm lượt dùng; `/reset` gọi `RecordUsage.restart()` (quên ai đang dùng). (224) `POST /__test__/usage` dựng số đếm của ngày bất kỳ

### `test-harness/errors.ts`

(225) `POST /__test__/errors` dựng dòng lỗi ở giờ bất kỳ. (221) `GET /__test__/errors` → `{ events, days }`: ghi ngay lỗi đang chờ rồi đọc sổ lỗi; `/reset` gọi `RecordErrors.restart()` (bỏ lỗi đang chờ)

### `test-harness/speed.ts`

(226) `POST /__test__/speed` dựng số đo và số của máy ở giờ bất kỳ. (222) `GET /__test__/speed` → `{ hours, days, machine }`: ghi ngay số đang gộp rồi đọc; `/reset` gọi `RecordSpeed.restart()`. App fake không đọc máy

### `test-harness/attention.ts`

(227) `POST /__test__/attention/check` → `{ notified }`: chạy một lượt `NotifySevere.run()`; `/reset` gọi `restart()`

### `test-harness/whats-new.ts`

(125) `FakeWhatsNewBatchDir` (thư mục đợt giả dưới thư mục tạm, chỉ tạo khi nạp, khác `WHATS_NEW_BATCH_DIR`) + POST /__test__/whats-new/batches { files: [{ name, content }] } (0–20 file, thay toàn bộ thư mục rồi gọi lại `WhatsNewCatalog.load()`, trả `{ ok, published, skipped, invalid }`; sai → 400 invalid_body); `/reset` về vắng (0 đợt). Không có route đọc dấu đã xem

## Luật import chi tiết

Danh sách đủ và ngoại lệ của từng luật L1-L20 ở `apps/app/src/architecture.test.ts`; dưới đây là phần giải thích, không đủ mọi luật.

- `shared/` không import `tools/`, `server/`, `test-harness/`, `cli/`, file gốc. `tools/<a>` không import `tools/<b>`. `tools/` chỉ import `server/api-route.ts` (không import `test-harness/` gốc, `cli/` gốc, file gốc); ngoại lệ: `tools/<t>/cli/**` được import `composition-root.ts`. `cli/service/` không import `tools/`, `contexts/`. `cli/user/` (L11) chỉ import `contexts/identity-access/`, `shared/`, `cli/service/`. `cli/litellm-check/` chỉ import node built-in, `@app/ai-core/anthropic-api`, file cùng thư mục. `cli/ai-check/` (L15) chỉ import node built-in, `@app/ai-core/anthropic-api`, `contexts/ai-secrets/`, `shared/`, file cùng thư mục. `contexts/ai-secrets/` (L13) không import `@app/ai-core` hay `@anthropic-ai/sdk`; riêng file không phải test dưới `infrastructure/` được import `@app/ai-core/anthropic-api`. `tools/worklog-assistant/` (L17, kể cả test) không import `tools/translator`, `contexts/` gốc, `test-harness/` gốc, `@app/ai-core`, `@anthropic-ai/sdk`; `JiraGateway` chỉ khai ở `tools/worklog-assistant/shared/ports/`, `HttpJiraGateway` chỉ dựng ở `composition-root.ts`;
- (089) file không phải test của tool không import `shared/infrastructure/secrets/` (nhận `SecretCipher` qua constructor), `JiraConnectionRepository`/`AppAccountNames` chỉ khai ở application của Worklog, bản rõ PAT chỉ mở trong `JiraCredentials` và `whoAmI` bằng PAT đã lưu đi qua nó;
- (090) `.listWorklogs(` trong application chỉ ở `read-my-worklogs.ts`, với PAT qua `JiraCredentials.forUser`;
- (091) `read-worklog-calendar.ts` không import cổng Jira, không đụng token/cipher, chỉ đọc qua `readMyWorklogs.range(`; `DayOffRepository` chỉ khai ở application của Worklog, chỉ `SqliteDayOffRepository` cài, chỉ `composition-root.ts` dựng;
- (092) `ReminderTimeRepository` chỉ khai ở application của Worklog, chỉ `SqliteReminderTimeRepository` cài, chỉ `composition-root.ts` dựng; `ShortDayTracker` đọc Jira chỉ qua `readMyWorklogs.range(`;
- (093) `contexts/logging-rules` và `contexts/worklog` (code không phải test) không import nhau, `contexts/logging-rules` (kể cả test) không import `tools/worklog-assistant/shared/ports/**` và không nhắc `JiraGateway`, `RuleSetRepository` chỉ khai ở `contexts/logging-rules/application/rule-set-repository.port.ts`, chỉ `SqliteRuleSetRepository` cài, chỉ `composition-root.ts` dựng; code không phải test của `contexts/logging-rules` không phát event (094) và không ghi log, trừ dòng `[worklog-ai] REVIEW` của `application/review-instruction.ts` (098, mẫu được khoá). `contexts/whats-new/` (L18, 122): `domain/` chỉ import domain của chính nó (không zod, `node:*`); cả context (kể cả test) không import `tools/`, `server/`, `test-harness/`, context khác; `scripts/whats-new/` chỉ gọi hàm export của context + `WHATS_NEW_TOOLS`;
- (125) `application/` (không phải test) chỉ import `domain/`, `application/` của chính nó và `shared/ports/`; `WhatsNewSeenRepository` chỉ khai ở port, chỉ `SqliteWhatsNewSeenRepository` cài, chỉ `composition-root.ts` dựng; ngoài migration và test, chỉ adapter SQLite nhắc `whats_new_seen`.

## Dòng trạng thái trong log

- **Log dòng trạng thái.** Mỗi tiến trình nền in một dòng tiền tố cố định (`[poll]`, `[queue]`, `[translate]`, `[toast]`, `[startup]`, `[open-issue]`, `[load-issue]`, `[check]`, `[projects]`, `[storage]`, `[auth]` (đăng nhập, 029), `[usage]` (220: chỉ khi ghi lượt dùng hỏng), `[whats-new]` (125: chỉ lúc khởi động, file đợt lỗi `BATCH_INVALID`, `DIR_UNREADABLE`, tổng `LOADED`; chỉ tên file, đường dẫn trường và số đếm), `[catchup]` (slack-catchup, 173: đặt domain, thêm/xoá workspace, xác nhận gateway;
- 176: bắt đầu, xong, huỷ, gián đoạn memo;
- 177: xoá memo;
- 178: dừng memo vì gỡ workspace; chỉ mã, số, userId, id workspace, id memo), `[jira]` (worklog-assistant, 088: đặt địa chỉ Jira, kết quả Kiểm tra;
- 089: lưu/xoá/kiểm PAT, PAT cần nhập lại, gỡ liên kết;
- 092: `REMINDER_COUNT` mỗi lần làm mới bản đếm ngày thiếu;
- 102: `FLAVOR_SET`, hậu tố ` flavor=cloud`; chỉ mã, số và `userId`); ngoài process app: `[service]` do CLI `cli/service/` in, `[launcher]` do `scripts/service/launcher.mjs` ghi vào `service.log`; `[deploy]`, `[rollback]`, `[pack]`, `[restore]` do CLI cùng tên in; `[user]` do CLI khôi phục `cli/user/` in, chỉ ra stdout, không ghi `app.log`). Bảng ý nghĩa từng tiền tố: `docs/operations/README.md` mục "Dòng trạng thái trong log". Hàm dựng dòng tách riêng (`*-line.ts`) và có test. Không in nội dung issue hay bản dịch.

## Route ghi: Content-Type, trần thân

**Route `access: "write"` bắt buộc `Content-Type: application/json`** (kiểm trong `createApiRouter`, không tự kiểm ở từng route): thiếu hoặc sai kiểu thì `415 { error: "unsupported_media_type" }` và handler không chạy. Form HTML không gửi được kiểu này mà không preflight CORS (server không trả header CORS), nên đây là cách chặn CSRF rẻ tới khi có auth (ADR-0017 "Để mở"). Client luôn gửi header này kể cả body `{}`; test route ghi phải gửi `content-type: application/json`. Ngoại lệ (091): route `PUT`/`DELETE` khai `bodyOptional: true` nhận request **không thân** mà không cần `Content-Type` (có thân thì vẫn phải JSON); `createApiRouter` ném lúc dựng nếu `bodyOptional` đi với method khác. Trần thân (073 review): route `write`/`self` khai `maxBodyBytes` (route `bodyOptional` luôn trần `BODY_OPTIONAL_MAX_BYTES`) thì `createApiRouter` đọc thân có trần sau `415`, trước handler (`Content-Length` khai quá trần → từ chối không đọc; chunked → huỷ luồng khi vượt) → `400 { error: "invalid_input" }` + `no-store`; handler đọc thân bằng `jsonBodyOf(c)` (JSON hỏng → `undefined`); không tự viết hàm đọc thân có trần ở route. Vẫn chặn CSRF vì form HTML không gửi được `PUT`/`DELETE` và `fetch` khác origin với hai method này luôn preflight (ADR-0044 "Ghi nhận khi triển khai (091)").

## Mức truy cập route

- **Mức truy cập route (030, ADR-0031): `read` (luôn `GET`), `self` (thiết lập riêng của chính người gọi: đăng xuất, đổi mật khẩu của mình, project đang xem; không `GET`, bắt buộc JSON, handler chỉ được ghi dữ liệu gắn với người dùng hiện tại; ngoại lệ có tên: `POST /api/usage` ghi thêm dấu "board có người mở hôm nay" không gắn với ai, 228), `scoped` (116, ADR-0053: ghi dữ liệu dùng chung trong phạm vi project được cấp; member có tool qua cổng; không `GET`, bắt buộc JSON; chỉ tool trong `SCOPED_TOOLS`; **handler bắt buộc kiểm phạm vi**, ngoài phạm vi trả như "không tồn tại" của route đó; route hiện có: `POST /api/issues/:id/translate-now` (116), `POST /api/issues/open-by-url` (117: ngoài phạm vi → `409 issue_not_on_board`, như issue không trên board), `POST /api/issues/:id/load` (117: → `404 issue_not_found`), `POST /api/projects/inspect` và `POST /api/projects` (118, ADR-0055: phạm vi gồm board được cấp và danh sách owner cho phép của Tracking; board đang theo dõi ngoài phạm vi → `409 tracked_not_granted`, owner không được phép → `409 owner_not_allowed`, thân chỉ có mã; người thêm = `requesterOf(c).userId`;
- 119, ADR-0057: board đang theo dõi ngoài phạm vi, không hạn chế → `409 self_grantable { title }`), `DELETE /api/projects/:seq` (120a), `POST /api/projects/:seq/close-rule/inspect` và `PUT /api/projects/:seq/close-rule` (120b), `POST /api/projects/self-grant` (119, ADR-0057: member tự cấp quyền xem board đang theo dõi, không hạn chế; người tự cấp = `requesterOf(c).userId`); translator đăng ký mọi route `scoped` qua helper cục bộ `scopedRoute(method, path, (c, scope) => …)` trong `registerTranslatorApi`, không gọi `api.route` với `access: "scoped"` trực tiếp (unit `issue-load-response.test.ts` khoá)), `write` (chỉ admin).** `adminOnly: true` chỉ đi với `read` (route đọc chỉ admin;
- 061: `GET /api/queue`, `/api/status`, `/api/status/summary`; 031 gắn thêm nếu cần).
- (118) `GET /api/projects/member-owners` là `read` không `adminOnly` (web của member đọc để hiện lối vào), `PUT` cùng đường dẫn là `write`. `createApiRouter` ném lúc dựng khi `self`/`scoped` đi với `GET`, `adminOnly` với `self`/`scoped`/`write`, `public` với `self`/`scoped`, `scoped` cho tool ngoài `SCOPED_TOOLS` (`app`, `admin`, tool `scope: "none"`), hoặc `tool` ngoài `{"app"} ∪ GRANTABLE_TOOLS ∪ SYSTEM_TOOLS ∪ ADMIN_ONLY_TOOLS` (`server/tool-catalog.ts`). Cổng phân quyền (`server/identity/access-gate.ts`, bọc cổng phiên) đọc quyền từ DB mỗi request rồi `decideRouteAccess` → `403 { error: "forbidden" }`; thứ tự `401` → `403` → `415` → handler; admin có mọi quyền ngầm định (không hàng quyền). Tool nhận phạm vi project qua tham số `projectScopeOf(c)` của `registerTranslatorApi` (kernel `shared/project-scope.ts`), không import context Identity;
- (116) người yêu cầu job dịch qua tham số `requesterOf(c)` (`currentRequester` ở `server/viewer.ts`: admin → luật key `app`, member → `requester`). Thêm route mới phải chọn đúng mức và cập nhật bảng trong `api-route.test.ts`; không có CLI quản trị tài khoản/quyền (cấp quyền qua link mời 058/059 và màn Thành viên 033).

## Tín hiệu đẩy

**Phát tín hiệu đẩy (052):** route ghi KHÔNG tự phát (ngoại lệ có tên: tin nhắn, 223, 233, ADR-0087: bốn route im lặng, use case phát có đích sau transaction); `createApiRouter` gọi `afterWrite` (`server/push/route-signals.ts`) sau 2xx của route `write`/`scoped`/`self` (`scoped` như `write`). Nguồn nền (poll, hàng đợi dịch) phát tín hiệu qua PushHub sau khi `UnitOfWork.run` trả về, không ghi socket trong transaction. Thêm chủ đề mới: cập nhật bảng D-3 trong spec 052 và `route-signals.test.ts`. Người nhận của chủ đề (`TopicAudience`, khai ở composition root): `admin`, `tool`, `target` (chỉ khi tín hiệu có đích) hoặc `toolTarget` (103: có đích → người đó nếu có tool; không đích → chỉ admin; dùng cho `translator.unread`). Route `self` 2xx phát có đích người gọi, nên chủ đề `toolTarget` chỉ tới các tab của chính người đó.

## Đăng ký route và cổng phiên

**Mọi route `/api/*` đăng ký qua `createApiRouter` (`server/api-route.ts`, ADR-0017)**: `api.route("POST", "/api/…", { tool: "translator", access: "write" }, handler)`. Không gọi `app.get/post` thẳng cho `/api/*`. Helper ném lỗi nếu `GET` không phải `read` hoặc `read` không phải `GET`. `api-route.test.ts` kiểm mọi route Hono dưới `/api/` đều có metadata và giữ bảng route hiện tại (thêm route thì cập nhật bảng trong test). Cổng phiên (029, `server/identity/session-gate.ts`) đọc bảng này: route không khai `public: true` (chỉ `tool: "app"`) đòi phiên hợp lệ, không thì `401 unauthenticated`/`setup_required`; người dùng hiện tại gắn vào context để `currentViewer` đọc. Dòng `[auth]` không bao giờ in mật khẩu, token, cookie, hash hay username đã gõ khi thất bại. Lọc theo phạm vi project nằm ở `queries/`, nên không được bỏ qua `queries/` cho dữ liệu UI.
