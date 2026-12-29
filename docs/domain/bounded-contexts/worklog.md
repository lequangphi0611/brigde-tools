# Bounded Context: Worklog (worklog-assistant)

Vị trí: `apps/app/src/tools/worklog-assistant/contexts/worklog/{domain,application,infrastructure}` (tool `worklog-assistant`, ADR-0028). HTTP: `tools/worklog-assistant/http/worklog-assistant-api.ts`. Port ACL dùng chung trong tool: `JiraGateway` ở `tools/worklog-assistant/shared/ports/` (ADR-0044, Accepted; các kiểu kết quả `JiraBaseUrl`, `JiraServerProbe` khai trong chính file port). Vision và lộ trình: `docs/product/tools/worklog-assistant/`. Tạo ở 088.

Mục đích (cả lộ trình): liên kết Jira theo người, đọc worklog và tổng giờ ngày, nháp, kiểm, log hàng loạt, worklog đã tạo, ngày nghỉ, ví dụ sửa (vision 10.5, B2). Bộ rule thuộc context Logging Rules (093, `docs/domain/bounded-contexts/logging-rules.md`, ADR-0045): Worklog chỉ giữ `(ruleSetId, version)` và đọc bản chụp qua port đọc của mình (adapter ở composition root, từ 095).

Phụ thuộc: không import `tools/translator`, `contexts/` gốc (Identity & Access, Kho bí mật AI), `@app/ai-core`. Người xem qua `viewerOf`; bí mật (089) qua `SecretCipher` của kernel (ADR-0043), loại `jira`/`pat`; (102) `jira`/`cloud` (gói email + API token).

## Model (088)
- `JiraBaseUrl` (VO, `parseJiraBaseUrl`): URL tuyệt đối `http:`/`https:`, không user:pass, không query/fragment, đường dẫn không chứa `/rest/`; chuẩn hoá bỏ `/` cuối, giữ đường dẫn ngữ cảnh (vd `/jira`). `insecure` = scheme `http:`. Một giá trị của app, lưu `SettingStore` khoá `worklog.jiraBaseUrl` (rõ, không phải bí mật).
- `JiraServerProbe` (kết quả port): `ok { version, versionNumbers, deploymentType }` | `auth_required` | `redirect` | `http { status }` | `not_jira` | `unreachable { reason: timeout | dns | refused | tls | network }`.
- `patSupportOf(probe ok)`: `cloud` (deploymentType Cloud) | `supported` (≥ 8.14) | `unsupported`. (102) `cloud` không còn ngoài phạm vi: version Cloud (`isCloudJiraVersion`, vd `1001.0.0-SNAPSHOT`) được nhận khi `deploymentType` là Cloud và Kiểm tra chọn sẵn Loại Jira Cloud.
- Use case: `GetJiraSetup`, `SetJiraBaseUrl` (chỉ admin, route `write`), `CheckJiraServer` (không lưu gì).

## Invariant (088)
- Địa chỉ Jira đã lưu luôn qua `parseJiraBaseUrl`.
- Mọi lời gọi Jira chỉ tới địa chỉ đã kiểm + đường dẫn cố định (ADR-0044); không theo chuyển hướng, không retry; ở 088 không mang xác thực.
- Member không đọc được địa chỉ Jira qua API (chỉ `configured`); địa chỉ, host, phiên bản, thân response không vào log (`[jira]` chỉ mã).
- Kiểm tra máy chủ không đổi dữ liệu.

## Event
Không có (088).

## Model (089, spec `docs/features/089-jira-pat-identity-link/spec.md`)
- `JiraPat` (VO, `parseJiraPat`): 8–512 ký tự ASCII nhìn thấy sau trim; dạng che `maskJiraPat` = `…` + 4 ký tự cuối (≥ 16 ký tự). Niêm phong qua `SecretCipher` của kernel, ngữ cảnh `{ kind: { namespace: "jira", field: "pat" }, subject: "user:<id>" }`.
- `JiraIdentity` (từ `JiraGateway.whoAmI`, `GET /rest/api/2/myself` Bearer PAT): `{ key, name, displayName | null }`.
- `JiraIdentityLink`: `{ userId, jiraKey, jiraName, displayName, linkedAt, refreshedAt }`; tạo ở lần lưu PAT đầu thành công (`decideIdentityLink`: `create` / `keep` / `mismatch` / `linked_elsewhere`).
- `JiraConnection` (theo người, tính khi đọc, `connectionStateOf`): `not_connected` / `connected` / `needs_reentry` với lý do `url_changed` → `secret_unreadable` → `jira_rejected` → `identity_changed`. PAT lưu kèm địa chỉ Jira lúc lưu.
- Use case: `GetJiraConnection`, `SaveJiraToken` (route `self`), `DeleteJiraToken` (`self`), `CheckJiraConnection` (`self`), `ListJiraLinks` (admin, `read` + `adminOnly`), `RemoveJiraLink` (admin, `write`). Dịch vụ `JiraCredentials` cho mọi lời gọi Jira bằng PAT (090, 096): `forUser(userId)` trả `{ userId, baseUrl, token, link, patRef }` hoặc lý do không dùng được; `reportUnauthorized(credential)` / `reportIdentity(credential, identity)` nhận chính credential đã đọc và chỉ đánh dấu khi PAT trong kho vẫn là `patRef` (không đánh dấu nhầm PAT vừa được thay trong lúc gọi Jira).
- Port: `JiraConnectionRepository` (bảng `worklog_jira_link`, `worklog_jira_pat`, migration `0020-worklog-jira-connection.sql`), `AppAccountNames` (tên tài khoản app cho danh sách liên kết; composition root cài bằng `ListAccounts` của Identity). Bí mật qua `SecretCipher` nhận ở constructor; ngữ cảnh niêm phong dựng ở `jira-pat-seal.ts`.
- File: domain `jira-pat.ts`, `jira-identity.ts`, `jira-connection.ts`; application `jira-connection.ts`, `check-jira-connection.ts`, `jira-credentials.ts`, `jira-links.ts`, `jira-pat-seal.ts`, `jira-connection-view.ts`, `jira-connection-repository.port.ts`, `app-account-names.port.ts`; infrastructure `sqlite-jira-connection-repository.ts`, `testing/jira-connection-fixture.ts` (fixture cho unit test application/HTTP). `whoAmI` của `JiraGateway` cài ở `infrastructure/jira-http/http-jira-gateway.ts`.

## Invariant (089)
- Một tài khoản app ↔ một `jiraKey` (duy nhất cả hai chiều). Có PAT ⇒ có liên kết và PAT đã được `myself` xác nhận cùng `key`; không lưu PAT khi Jira không xác nhận được.
- PAT chỉ gửi tới địa chỉ Jira đã lưu cùng PAT và chỉ khi bằng địa chỉ hiện tại; không theo chuyển hướng.
- 401 khi dùng PAT → `jira_rejected`; PAT đã đánh dấu không được gửi lại cho tới lần lưu kế tiếp (không retry). Mọi lời gọi bằng PAT đi qua `JiraCredentials`.
- Xoá PAT giữ liên kết; mất khoá chủ giữ liên kết; chỉ admin gỡ liên kết, gỡ xoá luôn PAT. Khoá tài khoản app giữ cả hai.
- Token, `jiraKey`, `jiraName`, địa chỉ Jira không ra trình duyệt của người dùng thường; chỉ `displayName` hiện cho chính chủ và admin. Log `[jira]` chỉ mã và `userId`.

## Model (090, spec `docs/features/090-my-worklogs-by-day/spec.md`)
- `VnDate` (VO, `parseVnDate`; phần ngày ở `apps/app/src/shared/vn-date.ts` (147, dùng chung với Todo), `domain/vn-date.ts` xuất lại và giữ phần riêng của Worklog): ngày lịch `YYYY-MM-DD` từ 2000-01-01 (`VN_DATE_MIN`), theo giờ VN cố định UTC+7 (`VN_UTC_OFFSET_MINUTES`); `vnDateOf(instant)`, `vnDayBounds(date)`, `addVnDays`, `vnTimeOf`, `jqlWindowOf`; khoảng ngày `vnDateRangeOf(from, to, today)` (from ≤ to ≤ hôm nay, tối đa `MAX_VN_RANGE_DAYS` = 31), `vnDatesOf`, `vnDaysBetween`. "Hôm nay" = `vnDateOf(Clock.now())` ở server.
- `parseJiraDateTime` (`domain/jira-datetime.ts`; thời điểm Jira dạng `…T09:00:00.000+0700`, offset bắt buộc), `isJiraIssueKey` + `jiraBrowseUrlOf(baseUrl, key)` (`domain/jira-issue-key.ts`).
- `JiraWorklog` (từ `JiraGateway.listWorklogs`): `{ id, issueKey, issueSummary, author { key, name }, startedAt, timeSpentSeconds }`, mọi tác giả của các ticket ứng viên; phân tích một worklog thô của Jira bằng `jiraWorklogOf`, summary bằng `jiraIssueSummaryOf` (`domain/jira-worklog.ts`, adapter và fake dùng chung).
- `jqlWindowOf(from, to)`: cửa sổ JQL nới ±1 ngày. `myWorklogsOf(worklogs, link, range)`: lọc theo tác giả (`jiraKey`, dự phòng `jiraName`) và `started` trong ngày VN. `dayTotalsOf`: mỗi ngày → `totalSeconds` + danh sách đã sắp xếp (`domain/my-worklogs.ts`).
- Use case `ReadMyWorklogs` (`application/read-my-worklogs.ts`; `day`, `range` 1–31 ngày): kiểm ngày → `JiraCredentials.forUser` → `listWorklogs` (hạn tổng 30 giây) → lọc, gom; 401 → `reportUnauthorized`. Không lưu, không cache. Dòng `[jira] WORKLOG_READ` chỉ số đếm (`application/jira-line.ts`). Route `GET /api/worklog-assistant/worklogs` chỉ mở một ngày.

## Invariant (090)
- Ngày của worklog = ngày VN của `started` (cả thời lượng thuộc ngày bắt đầu); không phụ thuộc múi giờ tiến trình, trình duyệt hay hồ sơ Jira.
- Tổng giờ ngày chỉ có khi mọi request của lần đọc thành công; không kết quả một phần.
- Chỉ worklog của chính người dùng rời server; không trả tác giả, `jiraKey`, `jiraName`, token. Địa chỉ Jira chỉ ra trình duyệt trong link `…/browse/<KEY>` của response đọc worklog của chính người đã kết nối.
- Mỗi lần đọc có trần: ≤ 50 ticket ứng viên, ≤ 5 trang worklog mỗi ticket, request tuần tự, hạn tổng 30 giây; vượt → lỗi có mã.

## Model (091, spec `docs/features/091-worklog-calendar-days-off/spec.md`)
- Domain `domain/worklog-calendar.ts`: `vnWeekdayOf` (1 = Thứ Hai … 7 = Chủ Nhật), `isWorkday` (T2–T6); kỳ lịch `CalendarPeriod { view: "month" | "week", from, to }` (`parseCalendarMonth`, `monthPeriodOf`, `weekPeriodOf` Thứ Hai → Chủ Nhật, `calendarPeriodOf(query, today)`, `monthOf(date)`; hợp lệ khi `from` trong `[2000-01-01, hôm nay + CALENDAR_MAX_AHEAD_DAYS (366)]`, `calendarMaxDateOf(today)`); `readableRangeOf(period, today)` = `[from, min(to, hôm nay)]` hoặc `null` khi toàn tương lai; `SHORT_DAY_THRESHOLD_SECONDS` = 25200 (7h); `baseStatusOf` (`weekend` → `future` → `today` → `short` → `ok`), `dayStatusOf` (`day_off` thắng mọi trạng thái trừ `weekend`); `calendarOf(period, today, dayTotals, daysOff)` → ngày, tuần (cắt theo kỳ), tổng kỳ.
- Domain `domain/day-off.ts`: `DayOff` theo người, `dayOffDecisionOf(date, today)` → được / `not_a_workday` / `invalid_date`.
- Use case `ReadWorklogCalendar` (`application/read-worklog-calendar.ts`): kỳ từ query (`month` | `week` | vắng = tháng này; sai → `invalid_period`) → một `ReadMyWorklogs.range` trên phần đọc (lỗi map nguyên 090) hoặc, khi kỳ toàn tương lai, chỉ `JiraCredentials.forUser` để lấy trạng thái → `DayOffRepository.listBetween` → `calendarOf`. Không lưu, không cache, không log riêng.
- Use case `SetDayOff` (`application/day-off.ts`, `mark`/`unmark`): chỉ cho chính `currentUserId`; idempotent; không gọi Jira, không cần kết nối Jira.
- Port `DayOffRepository` (`application/day-off-repository.port.ts`; `listBetween`, `mark`, `unmark`, đồng bộ, idempotent), cài bởi `SqliteDayOffRepository` (`infrastructure/sqlite-day-off-repository.ts`, chỉ composition root dựng); bảng `worklog_day_off (user_id, day, created_at)`, khoá `(user_id, day)`, migration `0021-worklog-day-off.sql`, không khoá ngoại sang `user_account`, không lưu lý do.
- Route (`tools/worklog-assistant/http/worklog-assistant-api.ts`): `GET /api/worklog-assistant/calendar` (`read`; `422` mang thêm `today`/`maxDate`), `PUT`/`DELETE /api/worklog-assistant/days-off/:date` (`self`, `bodyOptional`). `JiraGateway` không đổi.
- Web: `apps/app/web/src/tools/worklog-assistant/features/calendar/` (trang `/worklog-assistant/calendar`); sau khi bấm Nghỉ/Bỏ nghỉ chỉ vá cache bằng `dayStatusOf` tương đương ở web, không đọc lại Jira.

## Invariant (091)
- Ngày thiếu = ngày làm việc (T2–T6), trước hôm nay, không phải ngày nghỉ, Tổng giờ ngày < 7h. T7/CN, hôm nay, ngày tương lai, ngày nghỉ không bao giờ thiếu.
- Ngày nghỉ chỉ T2–T6, trong `[2000-01-01, hôm nay + 366]`, của từng người, chỉ chính chủ đánh dấu/bỏ (admin cũng chỉ sửa của mình). Gỡ liên kết Jira, xoá PAT, khoá tài khoản app không xoá ngày nghỉ.
- Mỗi kỳ hiển thị là đúng một lần đọc Jira (không lần nào nếu toàn tương lai); không đọc ngày sau hôm nay; lỗi đọc → không tổng nào (không kết quả một phần). Đánh dấu nghỉ không đọc lại Jira.
- Response lịch chỉ có tổng theo ngày/tuần/kỳ, trạng thái, ngày nghỉ; không worklog từng dòng, không link hay địa chỉ Jira.
- Không event (092 đọc lại theo nhu cầu).

## Model (092, spec `docs/features/092-worklog-short-day-reminders/spec.md`)
- Domain `domain/short-day-reminder.ts`: `shortDayWindowOf(linkedDate, today)` = `[max(ngày VN của linkedAt, ngày 1 tháng trước), hôm qua]` hoặc `null`; `windowChunksOf` (≤ 2 khoảng theo tháng, mỗi khoảng ≤ 31 ngày); `shortDayCountOf(window, today, dayTotals, daysOff)` dùng `baseStatusOf`/`dayStatusOf` của 091.
- Domain `domain/reminder-time.ts`: `ReminderTime` (`HH:mm` giờ VN), `parseReminderTime`, `reminderTimesOf` (sai dạng → `invalid_time` kèm vị trí, kể cả phần tử không phải chuỗi; rồi trùng → `duplicate_time`; rồi > `MAX_REMINDER_TIMES` = 5 → `too_many_times`; hợp lệ → sắp tăng dần), `dueReminderOf(times, now)` → `{ time, at } | null`.
- Application `ShortDayTracker` (`application/short-day-tracker.ts`; `WORKLOG_REMINDER_TOPIC`, `SHORT_DAY_COUNT_TTL_MS` = 30 phút): bản đếm theo người trong bộ nhớ (tổng giây theo ngày của cửa sổ, hoặc lỗi), còn tươi khi cùng ngày VN, `patRef`, ngày đầu cửa sổ và tuổi < 30 phút theo `Clock`; làm mới lười, một lần chạy mỗi người, tuần tự từng khoảng qua `ReadMyWorklogs.range` (cửa sổ rỗng: một lần làm mới không gọi Jira), không đếm một phần; xong → `ChangeSignals` chủ đề `worklog-assistant.reminder` có đích người đó + dòng `[jira] REMINDER_COUNT` (`application/jira-line.ts` `reminderCount`); `record` vá từ lần đọc thành công của `ReadMyWorklogs` (phụ thuộc tuỳ chọn `onDayTotals`, không bao giờ làm hỏng lần đọc); công tắc `autoRefresh` (thật: bật; fake: harness, tắt sau `/reset`); `forgetAll` (reset harness: bỏ mọi bản đếm, lần đang chạy dở bỏ kết quả).
- Use case `ReadWorklogReminder`, `SetReminderTimes` (`application/worklog-reminder.ts`): giờ nhắc + mốc nhắc đã tới + trạng thái bản đếm, không bao giờ chờ Jira; thay toàn bộ danh sách của chính người gọi.
- Port `ReminderTimeRepository` (`application/reminder-time-repository.port.ts`; `listOf`, `replace`), cài bởi `SqliteReminderTimeRepository` (`infrastructure/sqlite-reminder-time-repository.ts`, `replace` trong một transaction, chỉ composition root dựng); bảng `worklog_reminder_time (user_id, time, created_at)`, khoá `(user_id, time)`, `STRICT, WITHOUT ROWID`, migration `0022-worklog-reminder-time.sql` (`apps/app/src/shared/infrastructure/sqlite/migrations/`), không khoá ngoại sang `user_account`. `JiraCredentials.forUser` trả thêm `link.linkedAt`.
- Route (`tools/worklog-assistant/http/worklog-assistant-api.ts`): `GET /api/worklog-assistant/reminder` (`read`, không nhận query), `PUT /api/worklog-assistant/reminder/times` (`self`). Chủ đề 052 `worklog-assistant.reminder` đăng ký ở `createPushHub` (`composition-root.ts`, người nhận: tool `worklog-assistant`); `wireWorklogAssistant` trả `{ api, shortDays }`. Harness `/__test__/worklog-assistant/reminder` (`tools/worklog-assistant/test-harness/routes.ts`).
- Web (`apps/app/web/src/tools/worklog-assistant/features/reminder/`): query `["worklog-assistant","reminder"]` (bật; banner của shell poll 60 giây kể cả khi tab ẩn); badge `useShortDaysBadge` trên mục `nav-worklog-day`; `WorklogReminderBanner` qua `ToolDefinition.banner` (ADR-0017 "Bổ sung 092": banner, tiêu đề tab `use-tab-title.ts`, Web Notification `browser-notification.ts`); `ReminderSettingsBlock` (khối "Nhắc log work" trên trang Kết nối Jira); logic thuần `reminder-logic.ts`. Lịch 091 invalidate query nhắc sau khi lưu Nghỉ/Bỏ nghỉ.

## Invariant (092)
- Badge chỉ đếm Ngày thiếu giờ trong Cửa sổ đếm ngày thiếu; một khoảng đọc lỗi → không có số (không đếm một phần).
- Mỗi người tối đa một lần làm mới đang chạy và tối đa một lần làm mới mỗi 30 phút trong cùng ngày VN, cùng PAT; chỉ làm mới khi có tab hỏi; số tab không làm tăng số lần đọc Jira.
- Bản đếm chỉ phục vụ lời nhắc; trang ngày và lịch luôn đọc Jira (không cache); ngày nghỉ luôn đọc mới.
- Mốc nhắc theo giờ VN của server; giờ nhắc của từng người, chỉ chính chủ sửa, tối đa 5; không có giờ mặc định.
- Web Notification chỉ trên origin an toàn; xin quyền chỉ khi người dùng bấm nút.
- `GET /reminder` không chứa token, định danh Jira, địa chỉ Jira, khoá ticket hay danh sách ngày.

## Model (095, spec `docs/features/095-chat-draft-by-day/spec.md`, ADR-0046)
- `WorklogDraft` theo (người, ngày VN), `DraftDay { date, version }` (0 khi chưa có; tăng khi ghi có thay đổi). `DraftEntry { id, date, logTicket | null, workRef | null, durationMinutes | null, description, ticketSource, aiOrigin | null }` (`parseDraftEntry`; giới hạn D-2 của spec). `ticketSourceOf` → `rules` / `user` / `outside` / `null` (code đánh dấu). `AiOrigin { userText, aiEntry, ruleSetId, ruleVersion, model, at }` (cho 099/G3, không ra HTTP).
- `DraftOperation` (`add` / `update` / `delete`), `applyDraftOperations` (tất cả hoặc không). `DRAFT_AI_OUTPUT_SCHEMA` + `parseDraftAiOutput` (`kind` = `operations` / `clarify` / `off_topic` / `question` / `log_request`). `draftPromptOf` (system prompt cố định + content JSON: giờ VN, bản chụp bộ rule, nháp 31 ngày, đã log của ngày đang xem, ≤ 6 tin gần nhất, tin mới).
- `ChatThread` (một luồng mở mỗi người, "Chat mới" đóng), `ChatMessage` (payload tin AI: `kind`, bảng trong chat ảnh chụp, `focusDate`); tin > 7 ngày tự xoá (xoá lười).
- Use case: `GetDraftDay`, `SaveDraftDay` (`baseVersion`), `GetChat`, `StartNewChat`, `SendChatMessage` (khoá một lượt mỗi người, hạn AI 60 giây, kiểm lại phiên bản trước khi áp, chỉ lượt thành công được lưu, một dòng `[worklog-ai] TURN`).
- Port (application): `DraftAssistantAi` (`status`, `draft`; composition root cài bằng `UserAiCredentialSource.resolveForUser` + `AnthropicApiProvider`, fake `FakeAiProvider` theo kịch bản harness `/__test__/worklog-assistant/ai`), `ActiveRuleSetReader` (adapter bọc `ReadRuleSetSnapshot.current` của Logging Rules), `DraftRepository`, `ChatRepository` (bảng `worklog_draft_day`, `worklog_draft_entry`, `worklog_chat_thread`, `worklog_chat_message`, migration `0025-worklog-draft-chat.sql`). Đã log của ngày đang xem đọc qua `ReadMyWorklogs.day` (không đường đọc Jira mới).
- File: domain `domain/{worklog-draft,draft-operation,draft-ai-output,draft-prompt,chat-thread}.ts`; application `application/save-draft-day.ts` (`GetDraftDay`, `SaveDraftDay`), `application/chat-thread.ts` (`GetChat`, `StartNewChat`), `application/send-chat-message.ts`, `application/draft-views.ts` (DTO cho HTTP, bỏ `aiOrigin`), port `application/{draft-assistant-ai,active-rule-set-reader,draft-repository,chat-repository}.port.ts`; infrastructure `infrastructure/sqlite-{draft,chat}-repository.ts`. Adapter `draftAssistantAiOf` và adapter `ActiveRuleSetReader` ở `apps/app/src/composition-root.ts`; harness kịch bản AI `tools/worklog-assistant/test-harness/worklog-ai-script.ts`.
- Route (`tools/worklog-assistant/http/worklog-assistant-api.ts`): `GET /api/worklog-assistant/chat` (`read`), `POST …/chat/messages` (`self`), `POST …/chat/new` (`self`), `GET …/drafts?date=` (`read`), `PUT …/drafts/:date` (`self`); hình dạng và mã lỗi ở `docs/product/tools/worklog-assistant/README.md` (Màn hình). Không event, không chủ đề đẩy mới.
- Web (`apps/app/web/src/tools/worklog-assistant/features/chat/`): trang `/worklog-assistant/chat?date=` (chat + bảng ngày); query `["worklog-assistant","chat"]`, `["worklog-assistant","drafts",date]` (bật, chỉ đọc DB), đã log của bảng là query tắt đọc bằng `refetch`; link "Soạn bằng chat" trên thanh ngày của trang ngày.

## Invariant (095)
- Không ghi Jira. Ngày nháp ≤ hôm nay giờ VN; ≤ 30 dòng/ngày; thời lượng nguyên 1–1440 phút hoặc trống (thiếu giờ, không cộng tổng).
- Thao tác của một lượt áp tất cả hoặc không; `entryId` phải thuộc nháp đã gửi AI; lệch phiên bản → không áp.
- Chỉ lượt thành công được lưu; mọi số liệu (tổng, bảng trong chat, nguồn ticket) do code tính.
- AI gọi bằng key của chính người gửi (không bao giờ key app); Worklog không thấy bản rõ, không import Kho bí mật AI, Logging Rules hay `@app/ai-core`.
- Lời kể, ticket, instruction, model không vào log; `aiOrigin` không ra HTTP.

## Ngày đoán (202, spec `docs/features/202-guessed-date/spec.md`, ADR-0046 "Bổ sung 202")
- Domain: `domain/day-words.ts` (`quoteStatesDate`: danh sách chữ chỉ ngày, chỉ để kiểm), `domain/date-guess.ts` (`dateQuoteFound`, `resolveDraftDates` chốt ngày từng thao tác AI trước `applyDraftOperations`, `suggestedDateOf`, `dateGuessesOf`), `domain/draft-move.ts` (`moveDraftEntries`). `DraftEntry.dateGuessed` lưu ở cột `date_guessed` (migration `0053-worklog-date-guessed.sql`).
- Use case: `MoveDraftEntries` (`application/move-draft-entries.ts`, `POST …/drafts/move`, `self`): chuyển hoặc xác nhận ngày. `SendChatMessage` ghi `dateGuesses` vào payload tin AI, đọc ngày nghỉ qua `DayOffRepository` để gợi ý ngày; `GetChat` so với nháp hiện tại ra `openEntryIds`.
- Invariant: AI không tự khai ngày rõ, chỉ trích chữ; chữ không có thật, không chỉ ngày, lệch ngày AI chọn hoặc thiếu → ngày đoán. Người dùng không nói ngày thì dòng thêm vào ngày của bảng, dòng ngày rõ được sửa thì giữ ngày cũ, do code đặt. Chỉ người dùng (route chuyển, hoặc nói ngày trong chat) xoá được dấu đoán.
- (203, spec `docs/features/203-move-draft-day/spec.md`) `MoveDraftEntries` không đòi phiên bản: chuyển chỉ đổi ngày, dòng không còn ở ngày nguồn → `draft_changed`. `PreviewLogBatch` trả `dateGuessed` của từng dòng, tách khỏi `warnings`.

## Model (101, spec `docs/features/101-chat-questions/spec.md`, ADR-0046 "Bổ sung 101")
- Đầu ra AI của lượt chat thêm khoá `question` (`QuestionRequest { type: worklogs | short_days | rule | other_person | unsupported, from, to, ticket, project }`, `null` khi kind khác). Vẫn một lần gọi AI mỗi lượt.
- `domain/chat-question.ts` (thuần): `questionRangeOf` (≤ 31 ngày, cắt theo hôm nay), `matchProject`, `belongsToProject`, `QuestionAnswer { type, status, reason?, link, range, logged }`, `LoggedTable` (worklog đã log, ≤ 50 dòng, tổng tính đủ), `answerTextOf` (mẫu câu cố định của code, cắt ở 4000 ký tự), các hàm dựng câu trả lời `fixedReplyOf`, `paramErrorReplyOf`, `jiraUnavailableReplyOf`, `projectErrorReplyOf`, `worklogsReplyOf`, `shortDaysReplyOf`, `ruleReplyOf`. Payload tin AI cũ (trước 101, không có `answer`) đọc ra `answer: null`.
- `application/answer-question.ts` (`AnswerQuestion`): kiểm tham số trước, rồi tối đa một `ReadMyWorklogs.range` (+ `DayOffRepository` cho ngày thiếu) hoặc `ActiveRuleSetReader` cho câu về bộ rule. `SendChatMessage` gọi khi `kind = question`; payload tin AI thêm `answer`. Không port, migration, route mới.

## Invariant (101)
- Câu trả lời câu hỏi do code dựng từ dữ liệu đọc bằng `userId` của phiên; `message` của AI không hiển thị cho `question`; schema không có trường người.
- Câu hỏi không ghi nháp, không đổi phiên bản ngày, không ghi Jira; lỗi tham số không đọc Jira; lỗi Jira là một câu trả lời (lượt vẫn lưu).

## Model (096, spec `docs/features/096-log-batch/spec.md`, ADR-0044 "Bổ sung 096")
- Domain thuần: `domain/log-check.ts` (`projectsOfLine`: theo ticket của bộ rule, rồi tiền tố Jira của dự án kiểu A; `checkDraftLine`: mã chặn `future_date` | `ticket_missing` | `duration_missing` | `description_missing` | `ticket_not_found` | `ticket_forbidden`, cảnh báo `outside_rules` | `ticket_from_ai_outside` | `possible_duplicate` (097) | `time_overlap` (192); `MAX_BATCH_LINES` = 30, `MAX_PREVIEW_TICKETS` = 30); `domain/log-batch.ts` (tóm tắt hộp, `worklogRequestOf`: `comment`, `started` theo giờ bắt đầu đã xếp; 192: `placeStarts` xếp vào chỗ trống đầu tiên 09:00 đến 16:00 VN quanh `BusySlot` của worklog đã có, `parseStartTime` kiểm giờ hộp xác nhận gửi lại; offset `+0700`, `timeSpentSeconds`, không `author`; `verifyLogged` → `check_day` | `check_author`; làm sạch thông điệp Jira; số đo G2/G3 `batchMetricsOf`).
- Application: `PreviewLogBatch` (`application/preview-log-batch.ts`: kiểm dòng, đọc ticket tuần tự qua `JiraGateway.readIssue`, hạn tổng 30 giây, không ghi gì, không bị cổng chặn); `LogDraftBatch` (`application/log-draft-batch.ts`: cổng một lô mỗi người `LogBatchGate` (`application/log-batch-gate.ts`, bộ nhớ); phiên bản các ngày khớp bản người dùng đã xem; kiểm lại chặn bằng code; `whoAmI` + so `key` liên kết một lần trước lần ghi đầu; ghi tuần tự qua `JiraGateway.addWorklog`, 10 giây mỗi lần, hạn lô 120 giây; mỗi dòng ghi xong: xoá dòng nháp + tăng phiên bản ngày (một lần mỗi ngày mỗi lô) + bản ghi đã log trong một `UnitOfWork`; dòng log `[worklog] LOG_BATCH`; `ShortDayTracker.invalidate(userId)` khi có dòng đã log, chỉ đánh dấu cũ). `SaveDraftDay` và bước áp `operations` của `SendChatMessage` trả `batch_in_progress` khi lô của người đó đang chạy (lượt câu hỏi/clarify/off_topic vẫn chạy).
- Port: `JiraGateway.readIssue`, `JiraGateway.addWorklog` (port dùng chung trong tool); `LoggedWorklogRepository` (`SqliteLoggedWorklogRepository`); `DraftRepository` thêm xoá một dòng. Bảng `worklog_log_batch` (số đếm, mã dừng, số đo), `worklog_logged_entry` (worklog id Jira, giá trị đã gửi, bộ rule và phiên bản đang dùng lúc log, `aiOrigin`, cảnh báo kiểm), migration `0026-worklog-log-batch.sql`.
- HTTP: `GET /log-batch/preview?dates=` (`read`), `POST /log-batch` (`self`), mã lỗi ở hướng dẫn tool.

## Invariant (096)
- Thân ghi không bao giờ có `author`; chỉ `POST /log-batch` ghi Jira, sau hộp xác nhận, bằng PAT lấy qua `JiraCredentials.forUser`.
- Mỗi người tối đa một lô chạy; lô chỉ ghi khi phiên bản các ngày khớp và `myself` cùng `key` liên kết; dòng bị chặn không bao giờ được ghi.
- Lỗi mạng hay thân lạ sau khi đã gửi → `uncertain`, dừng lô, dòng ở lại nháp; không retry.
- Dòng đã log rời nháp cùng transaction với bản ghi đã log; dòng lỗi/không rõ/chưa tới lượt ở lại nháp.
- Bản ghi đã log và `aiOrigin` không ra HTTP; log `[worklog] LOG_BATCH`, `[jira] WORKLOG_WRITE`, `[jira] ISSUE_CHECK` (và `[jira] RULE_TICKET_CHECK` của 093b) chỉ mã và số đếm. Không event.

## Cảnh báo log trùng (097, spec `docs/features/097-duplicate-warning/spec.md`)
- Domain thuần `domain/duplicate-check.ts` (`duplicatesOf`): cùng ticket + cùng ngày VN + worklog của chính mình, và giờ lệch ≤ 15 phút hoặc description bằng nhau sau chuẩn hoá với worklog do tool log (comment lấy từ bản ghi đã log theo worklog id). Cảnh báo `possible_duplicate` đứng sau các cảnh báo 096.
- `PreviewLogBatch` đọc worklog đã có chỉ qua `ReadMyWorklogs.range` (khoảng ngày của dòng có ticket), sau khi đọc ticket thành công; 401 → `needs_reentry`, lỗi khác → `duplicateCheck: "unavailable"`, không chặn. `LoggedWorklogRepository.commentsOf` (chỉ của chính người đó, tối đa 200 id mỗi lần), chỉ hỏi id của worklog cùng ticket + ngày với một dòng. Khoảng ngày mà `range` từ chối (vd quá 31 ngày) hay ngoại lệ cũng là `unavailable`. `JiraGateway` không đổi.
- Invariant: cảnh báo trùng không chặn dòng, không đổi `POST /log-batch`; comment của bản ghi đã log không ra HTTP; preview vẫn không chứa địa chỉ Jira. (Sửa bởi 113: comment trong bản ghi đã log (DB) vẫn không route nào đọc và preview vẫn không có comment; description lấy từ Jira của worklog của chính mình nay ra HTTP ở `GET /worklogs` và bảng 101, xem mục 113.)

## Ví dụ sửa và few-shot (099, ADR-0046 "Bổ sung 099", spec `docs/features/099-learn-from-edits/spec.md`)
- `AiOrigin.firstProposal?` (đề xuất đầu tiên, giữ qua các lần AI `update`); domain thuần `domain/edit-example.ts` (`changedFieldsOf`, `ruleMappingsCompatible`, `editExampleOf`, `examplesForPrompt`; `MAX_EDIT_EXAMPLES` 50, `PROMPT_EXAMPLES` 10, `PROMPT_MAX_EXAMPLE_CHARS` 20 000).
- Port `EditExampleRepository` (bảng `worklog_edit_example`, migration `0028`), `RuleSetVersionReader` (adapter bọc `ReadRuleSetSnapshot.of`/`.latest`; bộ còn sống chưa có phiên bản → `{ found: true, ruleSet: null }`). `LogDraftBatch` ghi ví dụ cùng `UnitOfWork` với bản ghi đã log (dòng `LOG_BATCH ... examples=<n>`); `SendChatMessage` thêm `examples` vào prompt (dòng `TURN ... ex=<n>`). Use case `ListEditExamples`, `DeleteEditExample` (`application/edit-examples.ts`). Route `GET /edit-examples?ruleSetId=` (`read`), `DELETE /edit-examples/:id` (`self`, `bodyOptional`).
- Invariant: ví dụ chỉ của chính chủ; chỉ cùng bộ đang dùng và ánh xạ tương thích mới vào prompt; tối đa 50 mỗi người; không theo hạn chat; không ra ngoài người đó (không share/copy). Không event.

## Jira Cloud (102, spec `docs/features/102-jira-cloud/spec.md`, ADR-0047 Accepted)
- **Loại Jira** (`worklog.jiraFlavor`, `server` mặc định) lưu cùng địa chỉ; Kiểm tra máy chủ nhận `deploymentType: Cloud` và chọn sẵn. Route đọc `GET /jira-flavor`.
- Port `JiraGateway` nhận `JiraAuth = JiraPat | JiraCloudAuth`; biến thể Cloud (REST v3, Basic email + API token, `search/jql` phân trang `nextPageToken`, comment ADF) tự chứa trong `infrastructure/jira-http`. Domain/use case không biết đường dẫn REST.
- Lưu trữ: migration `0027` thêm cột `flavor` cho `worklog_jira_pat` và `worklog_jira_link`; gói niêm phong Cloud `jira`/`cloud`. Lý do cần nhập lại thêm `flavor_changed` (ưu tiên sau `url_changed`); liên kết khác loại được thay (`relink`, giữ `linked_at`).
- Use case: `SetJiraBaseUrl` lưu địa chỉ + loại cùng lúc (composition root ghi trong một `UnitOfWork`; `FLAVOR_SET` chỉ khi loại đổi), `readJiraFlavor`, `SaveJiraToken` nhận PAT hoặc email + API token theo loại hiện tại (khác loại → `flavor_mismatch`), `JiraCredentials` mở bí mật theo loại (chỉ ở `application/jira-credentials.ts`). Dòng `[jira]` của thông tin đăng nhập Cloud thêm ` flavor=cloud`; dòng Server giữ nguyên byte.
- Invariant: bí mật của loại khác loại hiện tại không bao giờ được mở hay gửi; liên kết một-một trong cùng loại; email + API token không ra trình duyệt hay log. Không event.

## Description worklog (113, spec `docs/features/113-worklog-description/spec.md`, ADR-0044 "Bổ sung 113" Accepted)
- Sửa 090 D-3: `JiraWorklog` thêm `comment` (chữ thuần đã chuẩn hoá bằng `worklogDescriptionOf`, domain); `jiraWorklogOf` đọc chuỗi của Server; Cloud chuyển ADF → chữ trong `infrastructure/jira-http/jira-adf.ts` (`adfPlainTextOf`; `withPlainTextComment` thay `comment` của bản thô trước `cloudWorklogOf`, adapter và `FakeJiraGateway` dùng chung; `adfDocOf` của 102 dời về cùng file) (luật 102 D-13: ADF chỉ ở adapter). Không request mới, không đổi giới hạn. `addWorklog` (`JiraCreatedWorklog`) không có comment.
- `MyWorklog.description`; câu hỏi 101: `AnswerWorklog`/`LoggedRow.description`, lưu trong ảnh chụp bảng (khoá tuỳ chọn của `payload`, tin cũ không có vẫn đọc được; có mà không phải chuỗi → `corrupt`). DTO `GET /worklogs` (`myWorklogDtoOf` ở route) và `answer.logged.rows` (`questionAnswerViewOf` ở `application/draft-views.ts`, dùng cho mọi tin chat ra HTTP) có khoá `description` chỉ khi khác `null`; domain giữ `string | null`.
- Web: description một dòng + tooltip toàn văn (`shared/ui/TruncatedText`) ở trang ngày, khối "Đã log trên Jira" và ô "Tiêu đề ticket" của bảng 101.
- Invariant: chỉ description của Worklog của tôi rời server (comment của worklog người khác bị bỏ cùng worklog ở `myWorklogsOf`); comment sai dạng không làm worklog sai dạng (không `not_jira`, tổng giờ vẫn có); description không vào log, prompt AI (`logged` của 095 giữ nguyên), preview log-batch; luật trùng 097 không đổi. Không event.

## Sẽ thêm (story sau)
- 093b (spec `docs/features/093b-rule-ticket-check/spec.md`, đã làm 2026-12-15): **Kiểm ticket bộ rule** `CheckRuleTickets` (`application/check-rule-tickets.ts`, domain `rule-ticket-check.ts`): đọc một phiên bản bộ rule của chính chủ qua `RuleSetVersionReader.of`, ticket qua `ruleTicketsOf` (trùng đọc một lần, trần 50), `readIssue` tuần tự bằng credential của `JiraCredentials.forUser` (cả hai loại Jira, không nhánh theo loại), hạn tổng 30 giây; trạng thái `ok` / `not_found` / `forbidden` / `unchecked` / `skipped`; 401 → `reportUnauthorized`. Route `GET /api/worklog-assistant/rule-sets/:id/ticket-check?version=` (`read`). Không lưu kết quả; dòng `[jira] RULE_TICKET_CHECK` chỉ số đếm/mã. L17: `readIssue` trong application ở đúng hai file. Hằng giờ (`ISSUE_READ_TIMEOUT_MS`, `ISSUE_CHECK_TIMEOUT_MS`) và `jiraCheckOf` dời sang `application/jira-issue-check.ts` (dùng chung với 096, tránh import chéo use case). Web: khối "Kiểm ticket trên Jira" trên `/worklog-assistant/rules` (tự chạy sau `PUT /rules` `changed: true`, nút "Kiểm lại"), không có ở bộ được share.
- 095b (đề xuất): màn xem luồng chat cũ (chỉ xem).
