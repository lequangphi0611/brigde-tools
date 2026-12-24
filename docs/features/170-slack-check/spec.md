# 170 — Lệnh đo Slack `slack-check` (170b)

- Trạng thái: done
- Tool: slack-catchup
- Context: catchup (kết nối Slack)
- Cần UI: không
- Phần: 170b (trọn story 170, không có giao diện; lộ trình `docs/product/tools/slack-catchup/roadmap.md`)

## User story
Là admin chuẩn bị dùng Slack Catchup, tôi muốn chạy một lệnh trên máy công ty để đo việc đọc Slack ở cả hai workspace (gọi ra được không, token có đúng quyền chỉ đọc không, đọc bao nhiêu tin mất bao lâu, có bị giới hạn tần suất không, thread cũ có trả lời mới phải đọc lùi bao xa), để quyết ở điểm dừng 1 có làm tiếp tool hay không, trước khi viết giao diện.

## Hành trình
Admin (vai "Admin" trong `docs/product/users.md`) ở máy chạy app, trong thư mục bản cài, có hai token user của hai app Slack tạo từ manifest trong vision.
1. Kiểm đường mạng: `pnpm -s slack-check --reach`. Không cần token, chạy được trong Task Scheduler. Một dòng `REACH OK` hoặc `REACH FAIL <mã>`.
2. Đo một workspace: `pnpm -s slack-check --from 2026-11-03 --to 2026-11-09 --channel C0123ABCD --channel C0456EFGH …` (1–5 channel ID, lấy ở mục "About" của channel trên Slack). Lệnh hỏi domain Slack được phép rồi token; cả hai không hiện chữ trên màn hình.
3. Lệnh kiểm token (user token, scope, workspace), kiểm từng channel có trong danh sách channel của chính token, rồi đọc. Màn hình chỉ có mã, số đếm, thời gian, tên scope và số thứ tự channel (`ch1`…`ch5`).
4. Lặp lại bước 2 với token của workspace thứ hai. Báo các dòng in ra cho orchestrator (điểm dừng 1 trong lộ trình).
5. Lỗi: dòng `FAIL`/`STOP` kèm mã và exit code khác 0; không có gì được lưu nên chạy lại là đủ.

## Acceptance criteria

```gherkin
Scenario: AC-1 Chỉ gọi method đọc trong danh sách cố định
  Given danh sách method đọc là auth.test, users.conversations, conversations.history, conversations.replies, users.info, chat.getPermalink
  When code gọi lớp vận chuyển Slack với một method khác (vd chat.postMessage, kể cả ép kiểu)
  Then lớp vận chuyển ném lỗi lập trình trước khi gửi request nào
  And test giữ đúng danh sách sáu method này

Scenario: AC-2 Request chỉ tới host cố định, không theo redirect, token chỉ ở header
  When gọi một method đọc
  Then đúng một request POST tới https://slack.com/api/<method>, redirect "manual", credentials "omit"
  And thân là application/x-www-form-urlencoded chứa tham số của method
  And token chỉ nằm ở header Authorization "Bearer …", không ở URL hay thân
  And thân response quá 8 MiB thành lỗi bad_response
  And response 3xx thành lỗi mã redirected, không gửi request thứ hai

Scenario: AC-3 Kiểm scope thật của token
  Given response của auth.test có header x-oauth-scopes
  When scope gồm đúng năm scope cho phép (channels:read, groups:read, channels:history, groups:history, users:read)
  Then dòng SCOPES status=ok
  When có scope ngoài danh sách (vd chat:write), trừ scope nền được phép (identify, bổ sung 2026-12-24)
  Then dòng STOP scope_extra scopes=<tên các scope thừa>, exit 3, không gọi thêm method nào
  And tên scope chỉ in khi khớp [a-z0-9:._-] dài 1–40, ngoài ra in other
  When không có header scope
  Then STOP scope_unreadable, exit 3, không gọi thêm method nào
  When thiếu scope trong danh sách
  Then dòng SCOPES status=missing scopes=<tên> và vẫn đo tiếp
  When token cài cho cả tổ chức (bổ sung 2026-12-24, như spec 174 D-2)
  Then sau dòng SCOPES là STOP org_wide_token, exit 3, không gọi thêm method nào

Scenario: AC-4 Chỉ nhận user token
  When token người dùng gõ không bắt đầu bằng xoxp-
  Then FAIL token_not_user, exit 2, không gọi Slack
  When token bắt đầu bằng xoxp- nhưng có ký tự ngoài chữ, số, gạch nối hoặc dài quá 255
  Then FAIL token_invalid, exit 2, không gọi Slack

Scenario: AC-5 Kiểm workspace của token theo domain được phép
  Given người dùng gõ domain được phép dạng "tencongty", "tencongty.slack.com" hoặc (bổ sung 2026-12-24) "tencongty.enterprise.slack.com"
  When url của auth.test có host đúng bằng host đó (tencongty.slack.com, hoặc tencongty.enterprise.slack.com khi gõ dạng enterprise)
  Then dòng WORKSPACE status=match enterprise=<yes|no>, không in domain, team id hay user id
  When host khác (kể cả gần giống như tencongty2.slack.com hay tencongty.slack.com.evil.io) hoặc không có url
  Then STOP workspace_mismatch hostKind=<slack|enterprise|other> (hoặc workspace_unreadable), exit 3, không đọc channel
  And hostKind chỉ nói host thuộc dạng <tên>.slack.com, <tên>.enterprise.slack.com hay dạng khác, không in tên
  When người chạy bật --show-host và host lệch (bổ sung 2026-12-24)
  Then trước dòng STOP có dòng HOST host=<host của auth.test> kèm câu nhắc không dán vào chat; không có cờ thì không in

Scenario: AC-6 Kiểm đường mạng không cần token
  When chạy với --reach
  Then lệnh gọi auth.test không kèm token; Slack trả lời JSON (kể cả ok=false not_authed) thì REACH OK ms=<n>
  And lỗi mạng thì REACH FAIL unreachable reason=<dns|refused|timeout|tls|reset|proxy|network>, exit 1
  And dòng có proxyEnv/tlsEnv chỉ là tên biến môi trường đang đặt
  And không đọc stdin nên chạy được khi không có TTY (Task Scheduler)

Scenario: AC-7 Token chỉ nhập từ bàn phím, không hiện, không lưu
  When chạy chế độ đo mà stdin không phải TTY
  Then FAIL token_needs_tty, exit 2
  When có TTY
  Then lệnh hỏi domain rồi token, không ghi ký tự nào của hai giá trị này ra màn hình
  And argv không nhận token; lệnh không ghi file nào

Scenario: AC-8 Chỉ đọc channel người chạy chọn, trong danh sách channel của chính token
  Given người dùng truyền 1–5 --channel là channel ID (C… hoặc G…)
  When có ID không nằm trong kết quả users.conversations (public_channel, private_channel) của token
  Then STOP channel_not_member index=<số thứ tự>, exit 3, không gọi conversations.history hay replies
  And mọi lời gọi conversations.history/replies chỉ mang channel đã chọn

Scenario: AC-9 Khoảng ngày theo giờ Việt Nam và số ngày đọc lùi
  Given --from, --to dạng YYYY-MM-DD (giờ Việt Nam UTC+7), --lookback 0–90 (mặc định 30)
  When from > to, ngày sai dạng, khoảng dài hơn 60 ngày, hoặc số ngoài giới hạn
  Then in cách dùng, exit 2
  When hợp lệ
  Then cửa sổ đọc history là [00:00 ngày from − lookback ngày, 00:00 ngày sau to) giờ Việt Nam

Scenario: AC-10 Số đo mỗi channel
  When đọc xong một channel
  Then dòng CHANNEL ch<n> status=ok gồm: messages (tin gốc trong khoảng), threads (tin gốc trong khoảng có trả lời),
       replies (trả lời trong khoảng), oldThreads (tin gốc trước from có latest_reply từ from trở đi),
       lookbackNeededDays (số ngày phải lùi để bắt hết oldThreads), latestReplyMissing (tin có trả lời mà thiếu latest_reply),
       threadsSkipped (vượt --max-threads), historyCalls, repliesCalls, maxPerCall (số tin lớn nhất của một trang còn has_more),
       limitRequested (limit đã xin mỗi trang), lookbackDays (số ngày đã đọc lùi), ms
  And dòng CHANNELS gồm selected, private, orgShared, extShared, extUnknown (Slack không nói rõ, bổ sung 2026-12-24), listCalls

Scenario: AC-11 Giới hạn tần suất
  When Slack trả 429 (hoặc ok=false ratelimited)
  Then chờ Retry-After giây (thiếu thì 30, trần 120) rồi gọi lại, tối đa 3 lần cho một lời gọi
  And dòng RATE gồm rateLimited, maxRetryAfterSec, waitedMs
  When quá 3 lần
  Then channel đó status=rate_limited, đo tiếp channel sau, dòng cuối PARTIAL, exit 1

Scenario: AC-11b Trần thời gian tổng và Ctrl+C
  Given --max-minutes 1–120 (mặc định 15)
  When hết thời gian giữa chừng (kể cả đang chờ vì giới hạn tần suất)
  Then không gửi thêm request, channel dở status=deadline, channel chưa đọc status=not_read, dòng cuối PARTIAL, exit 1
  When người chạy bấm Ctrl+C
  Then dừng chờ ngay, không gửi thêm request, exit 130

Scenario: AC-12 Lỗi của Slack và lỗi lạ
  When Slack trả ok=false error=<mã>
  Then in mã nếu chỉ gồm chữ thường, số, gạch dưới và dài tối đa 40 ký tự, ngoài ra in other
  When có lỗi ngoài dự kiến
  Then FAIL internal, exit 1, không in stack hay dữ liệu

Scenario: AC-13 Màn hình không lộ token, domain, tên hay nội dung
  Given dữ liệu Slack giả có token, domain, tên channel, tên người, nội dung tin, team id là các chuỗi đánh dấu
  When chạy trọn lệnh (thành công, STOP và FAIL)
  Then stdout và stderr không chứa chuỗi đánh dấu nào

Scenario: AC-14 Luật kiến trúc của tool
  Then tools/slack-catchup/ (kể cả test) không import tool khác, contexts/ gốc, test-harness/ gốc, @app/ai-core, @anthropic-ai/sdk
  And SlackGateway chỉ khai ở tools/slack-catchup/shared/ports/; lớp cài chỉ là FakeSlackGateway và HttpSlackGateway
  And HttpSlackGateway chỉ được dựng bằng new ở composition-root.ts
  And chuỗi "slack.com/api" (code không phải test) chỉ có ở lớp vận chuyển
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `tools/slack-catchup/contexts/catchup/domain/slack-read-methods.test.ts`, `…/infrastructure/slack-http/slack-web-api.test.ts` |
| AC-2 | unit | `…/infrastructure/slack-http/slack-web-api.test.ts` |
| AC-3 | unit | `…/domain/slack-scopes.test.ts`, `tools/slack-catchup/cli/slack-check/run-slack-check.test.ts` |
| AC-4 | unit | `…/domain/slack-user-token.test.ts`, `run-slack-check.test.ts` |
| AC-5 | unit | `…/domain/slack-workspace.test.ts`, `run-slack-check.test.ts` |
| AC-6 | unit | `run-slack-check.test.ts`, `…/infrastructure/slack-http/slack-web-api.test.ts` |
| AC-7 | unit | `run-slack-check.test.ts`, `slack-check-input.test.ts` |
| AC-8 | unit | `…/domain/channel-selection.test.ts`, `run-slack-check.test.ts` |
| AC-9 | unit | `…/domain/vn-date-window.test.ts`, `slack-check-input.test.ts` |
| AC-10 | unit | `…/domain/channel-measure.test.ts`, `…/application/slack-channel-reader.test.ts`, `run-slack-check.test.ts` |
| AC-11 | unit | `…/application/slack-retry.test.ts`, `run-slack-check.test.ts` |
| AC-11b | unit | `…/application/slack-retry.test.ts`, `run-slack-check.test.ts` |
| AC-12 | unit | `…/infrastructure/slack-http/slack-web-api.test.ts`, `run-slack-check.test.ts` |
| AC-13 | unit | `run-slack-check.test.ts` |
| AC-14 | unit | `apps/app/src/architecture.test.ts` (L19) |

Đường dẫn `…` = `apps/app/src/tools/slack-catchup/contexts/catchup`. Port có contract test chạy cho cả `FakeSlackGateway` và `HttpSlackGateway` (qua `fetch` giả mô phỏng Slack): `tools/slack-catchup/shared/ports/testing/slack-gateway.contract.ts`.

## Hợp đồng API
Story này **không có route HTTP** (lệnh CLI). Hợp đồng nội bộ để story `b` sau (171, 174, 176) và `f` dựa vào:

- **Port `SlackGateway`** (`tools/slack-catchup/shared/ports/slack-gateway.port.ts`), chỉ đọc, mọi phương thức trả `SlackResult<T>` = `{ ok: true, value } | { ok: false, failure }`, không ném cho lỗi Slack:
  - `probe(opts)`: gọi `auth.test` không token; Slack trả JSON → `ok`.
  - `authTest(token, opts)` → `SlackAuthInfo { url, teamId, userId, enterpriseId, isEnterpriseInstall, scopes }` (`scopes = null` khi không có header `x-oauth-scopes`).
  - `listMyChannels(token, cursor, opts)` → trang `SlackChannel { id, name, isPrivate, isOrgShared, isExtShared }`.
  - `history(token, { channelId, oldest, latest, cursor, limit }, opts)` → trang `SlackMessage { ts, threadTs, replyCount, latestReply, userId, subtype, text }`.
  - `replies(token, { channelId, threadTs, oldest, latest, cursor, limit }, opts)` → trang `SlackMessage`.
  - Trang: `{ items, nextCursor, hasMore }`. `opts = { timeoutMs, signal? }`.
- **`SlackCallFailure`**: `slack_error { code }` (mã đã lọc), `rate_limited { retryAfterSec | null }`, `http_status { status }`, `redirected`, `bad_response`, `unreachable { reason: dns | refused | timeout | tls | reset | proxy | network }`.
- **Token**: `SlackUserToken` (kiểu có nhãn, `parseSlackUserToken`: chỉ `xoxp-…`).
- **Đọc channel**: `SlackChannelReader` (application của `catchup`) đọc trọn history của một cửa sổ và trả lời của một thread, tự chờ khi bị giới hạn tần suất (luật AC-11), trả tin kèm số đếm lời gọi.
- Mã lỗi cho web (story `f`) chưa có ở story này; 174b định nghĩa khi có route kết nối.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`): Kết nối Slack chỉ đọc, Method đọc Slack (`SLACK_READ_METHODS`), Scope cho phép (`ALLOWED_SLACK_USER_SCOPES`), User token Slack (`SlackUserToken`), Domain Slack được phép (`SlackAllowedDomain`), Cửa sổ đọc (`VnDateWindow`), Thread cũ có trả lời mới (`oldThreads`).
- Context mới: `catchup` của tool slack-catchup (`tools/slack-catchup/contexts/catchup`). Story này chỉ có domain thuần và application đọc Slack; không bảng, không event, không migration.
- Port mới: `SlackGateway` (hệ ngoài Slack Web API), fake `FakeSlackGateway` ở `tools/slack-catchup/test-harness/`, adapter `HttpSlackGateway` (`fetch` của Node, không thêm dependency).
- ADR: `docs/architecture/adr/0070-slack-read-only-connection.md` (Accepted 2026-12-24, user duyệt), bổ sung ở 173, 174.

## Quyết định thiết kế
- **D-1 Một context `catchup`** cho cả kết nối Slack và tạo memo (vision gọi là "catchup (kết nối Slack)" và "catchup (tạo memo)"). Tách khi 174 thêm bảng kết nối nếu thấy lớn. Orchestrator tự chốt theo quyền uỷ.
- **D-2 Lệnh nằm trong tool:** `tools/slack-catchup/cli/slack-check/` (như `github-check` của translator), dựng gateway thật qua `buildRealSlackGateway()` của composition root.
- **D-3 Đo Task Scheduler bằng `--reach`:** gọi `auth.test` không token, Slack trả `not_authed` là đủ chứng minh máy ra được Slack. Không cần đưa token vào task. Không gắn vào `pnpm diagnose` ở story này; hướng dẫn tool ghi đoạn PowerShell (`Register-ScheduledTask`) tạo task một lần, chuyển output ra file, rồi xoá task.
- **D-4 Domain do người chạy gõ, so khớp đúng host:** người chạy gõ domain lúc chạy (không qua argv, không hiện chữ); host của `url` trong `auth.test` phải đúng bằng `<domain>.slack.com`, hoặc `<tên>.enterprise.slack.com` khi người chạy gõ đủ dạng đó (bổ sung 2026-12-24: user cho biết Slack của mình có chữ enterprise; vẫn so khớp đúng từng ký tự). Không in domain. Kết quả thật (url là domain workspace hay domain tổ chức) chính là điều cần đo; khớp sai thì báo `workspace_mismatch hostKind=…` để user biết gõ lại dạng nào.
- **D-5 Scope thừa thì dừng:** gồm cả scope nền nếu Slack tự thêm, trừ scope nền đã được user cho phép (bổ sung 2026-12-24: đo thật thấy Slack thêm `identify`; user đồng ý cho phép, `BACKGROUND_SLACK_USER_SCOPES`). Tên scope được in để user báo lại; thêm vào danh sách cho phép chỉ khi user đồng ý (điểm dừng 1).
- **D-6 Không ghi file, không DB:** lệnh chỉ in. File chấm thử thuộc 172.
- **D-8 Trần:** thân response 8 MiB; thời gian tổng `--max-minutes` (mặc định 15) vì Slack có thể xếp app vào mức 1 lần gọi/phút.
- **D-9 Chép thay vì import:** tool không được import `cli/` gốc hay tool khác, nên `readLine` (từ `cli/litellm-check`) và phân loại lỗi mạng (từ worklog) được chép, có ghi chú nguồn.
- **D-7 Proxy:** `fetch` của Node không tự dùng `HTTPS_PROXY`. Đo trên Node 22.24 ở phiên cloud (2026-12-23): không đặt `NODE_USE_ENV_PROXY` thì `--reach` báo `reason=dns`; đặt `NODE_USE_ENV_PROXY=1` thì request đi qua proxy (proxy từ chối → `reason=proxy`). Bản Node trên máy công ty vẫn cần kiểm. Lệnh chỉ in tên biến proxy/CA đang đặt; không thêm thư viện proxy (thêm dependency là điều kiện dừng của chiến dịch).

## Ngoài phạm vi
- Lưu token, bảng kết nối, cấu hình admin (173b, 174b).
- Gọi AI, file chấm thử (171b, 172b).
- `users.info`, `chat.getPermalink`: có trong danh sách method nhưng chưa dùng.
- Gắn vào `pnpm diagnose`.

## Kết quả đo (máy công ty, 2026-12-24, workspace 1; workspace 2 chưa chạy)
- `--reach`: REACH OK ms=459 khi đặt `NODE_USE_ENV_PROXY=1` (`tlsEnv=none`). Chưa chạy lượt Task Scheduler.
- SCOPES ok sau khi cho phép scope nền `identify` (Slack tự thêm; user đồng ý 2026-12-24). Header scope có mặt.
- WORKSPACE match, `enterprise=yes enterpriseInstall=no`. `auth.test` trả host dạng `<tên>.slack.com`, khác host `<tên>.enterprise.slack.com` trong link tin nhắn; cần cờ `--show-host` để biết host đúng.
- 1 channel riêng tư (24 channel đọc được): messages=7 threads=4 replies=18 oldThreads=1 lookbackNeededDays=1 (lookback 30) latestReplyMissing=0 threadsSkipped=0; 8 lần gọi, 4,5 s.
- RATE: rateLimited=0, không phải chờ.

## Câu hỏi mở
- [x] (đo 2026-12-24) `url` của `auth.test` là host `<tên>.slack.com`, không phải host enterprise; `x-oauth-scopes` có, kèm scope nền `identify`; `latest_reply` có (`latestReplyMissing=0`); chạy được qua proxy khi đặt `NODE_USE_ENV_PROXY=1`.
- [ ] (Cần kiểm chứng ở máy thật) `url` của `auth.test` là domain workspace hay domain tổ chức; header `x-oauth-scopes` có mặt không, có scope nền không; `latest_reply` có trên tin gốc không; Node trên máy công ty có cần `NODE_USE_ENV_PROXY` không. Lệnh in đủ để trả lời các câu này.

## Kế hoạch implement
1. Domain: `slack-read-methods.ts`, `slack-scopes.ts`, `slack-user-token.ts`, `slack-workspace.ts`, `vn-date-window.ts`, `channel-selection.ts`, `channel-measure.ts` (+ test).
2. Port `SlackGateway` + `FakeSlackGateway` + contract test.
3. Application: `slack-retry.ts`, `slack-channel-reader.ts` (+ test).
4. Infrastructure: `slack-http/slack-web-api.ts` (vận chuyển), `slack-http/http-slack-gateway.ts`, `slack-http/slack-network-error.ts`; contract test qua `fetch` giả; `buildRealSlackGateway()` ở composition root.
5. CLI: `cli/slack-check/{main.ts, run-slack-check.ts, slack-check-input.ts, slack-check-line.ts}` (+ test), script `slack-check` ở `package.json` gốc.
6. Luật kiến trúc L19, docs domain, ADR-0070, hướng dẫn tool (mục Lệnh riêng).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-23 | Orchestrator (phiên duet) tự viết spec theo `.claude/agents/analyst.md`; quyền uỷ toàn bộ nên tự duyệt GATE 1 |
| 2 Design | 2026-12-23 | Bỏ qua: Cần UI không, và phiên duet bỏ bước design theo file chiến dịch |
| 1b Tư vấn | 2026-12-23 | advisor (solution): khuyên domain không hiện chữ (mâu thuẫn AC-7/AC-13), thân form-urlencoded, trần thân, trần thời gian + Ctrl+C, lọc tên scope, giới hạn ký tự token, hostKind khi lệch workspace, cách chạy `--reach` trong Task Scheduler; quyết nhận tất cả (D-3 chọn hướng dẫn PowerShell, không nối vào `diagnose`). Nới D-5 và đặt ADR-0070 Accepted phải hỏi user |
| 3 Khoá hành vi | 2026-12-23 | Bỏ qua: không có e2e (lệnh CLI, mọi AC khoá bằng unit) |
| 4 Implement | 2026-12-23 | Orchestrator tự làm theo `.claude/agents/implementer.md` (TDD), 6 commit `feat(catchup)`/`docs(170)` |
| 5 Verify | 2026-12-23 | Phiên duet: `pnpm typecheck && pnpm test && pnpm e2e:lock:check` xanh (548 file, 7866 test); e2e để CI của PR #47 chạy |
| Bổ sung | 2026-12-24 | User báo Slack có chữ enterprise, đồng ý sửa: domain nhận thêm dạng `<tên>.enterprise.slack.com` (giữ host đầy đủ, so khớp đúng); link tin gốc của 172 nhận host enterprise. Commit `fix(catchup): … (170)` |
| Bổ sung | 2026-12-24 | Đo thật ở máy công ty: token từ manifest có thêm scope nền `identify` → `STOP scope_extra`. Tài liệu Slack (scope `identify`): scope legacy Slack thêm ngầm. User đồng ý cho phép; thêm `BACKGROUND_SLACK_USER_SCOPES`. Commit `fix(catchup): … (170)` |
| Bổ sung | 2026-12-24 | Đo thật: gõ địa chỉ trong link tin nhắn (cả dạng enterprise lẫn thường) vẫn `workspace_mismatch hostKind=slack`. User đồng ý thêm cờ `--show-host` (cả `slack-memo-trial`): chỉ khi người chạy bật và lệch workspace mới in `HOST host=…` kèm câu nhắc không dán vào chat. Commit `fix(catchup): … (170)` |
| 5b Dùng thử | 2026-12-23 | Bỏ qua: không có UI. Chạy thật `pnpm -s slack-check --reach` ở phiên cloud: không `NODE_USE_ENV_PROXY` → `reason=dns`; có → `reason=proxy` (proxy của phiên cloud chặn slack.com). Không có token Slack để đo chế độ đo |
| 6 Review | 2026-12-23 | reviewer + advisor (review) trong một agent `general-purpose` đọc hai file agent: 1 must-fix (request bị cắt vì hết `--max-minutes` báo `unreachable timeout` thay vì `deadline`), 1 should-fix (test AC-11b chưa khoá `not_read`), 3 nit; đã sửa hết, thêm `notRead=` vào dòng PARTIAL. Advisor: [gợi ý] luật L19 bắt địa chỉ API theo chuỗi, lớp chặn thật là danh sách method (để lại); [story sau] cần đo mức giới hạn của `conversations.history/replies` cho app nội bộ mới ở máy thật (176 phải tính) |
| 6b Có gì mới | 2026-12-23 | Không có note (lệnh chạy tay, người dùng chưa thấy gì trong app); orchestrator tự soạn theo `.claude/agents/whats-new-writer.md` |
| 7 PR | 2026-12-23 | Chung PR #47 (chiến dịch slack-catchup); ADR-0070 giữ Proposed (Accepted cần user đồng ý) |
