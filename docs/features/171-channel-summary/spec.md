# 171 — Tóm từng channel bằng AI, khoá gateway (171b)

- Trạng thái: done
- Tool: slack-catchup
- Context: catchup (tạo memo)
- Cần UI: không
- Phần: 171b (trọn story 171, không có giao diện, không có lệnh; lộ trình `docs/product/tools/slack-catchup/roadmap.md`)

## User story
Là admin chuẩn bị dùng Slack Catchup, tôi muốn tin của từng channel được AI rút thành các ý có dẫn mã tin gốc và có phán quyết cho từng thread, chỉ gửi tới gateway AI tôi đã xác nhận, để bước gộp memo (172) và lệnh chấm thử có dữ liệu kiểm được, và nội dung Slack không bao giờ đi tới nơi khác.

## Hành trình
Story này không có màn hình hay lệnh; người dùng chưa thấy gì. Người gọi là code của 172 (lệnh chấm thử) và 176 (chạy nền):
1. Đọc Slack như 170 (history của cửa sổ đọc, trả lời của từng thread), dựng bản ghi channel bằng `buildChannelTranscript`.
2. Gọi `SummarizeChannel.run` với bản ghi, danh tính người đọc, cửa sổ đọc và một `CatchupAi` do composition root dựng (`buildRealCatchupAi`).
3. Nhận `ChannelSummary`: các ý, phán quyết thread, độ phủ (số đếm), trạng thái `done` / `partial` / `stopped`.
4. Gateway chưa xác nhận hoặc base URL đã đổi: không lần gọi AI nào được gửi, trạng thái `stopped` với lý do `gateway_not_confirmed` / `gateway_changed`.

## Acceptance criteria

```gherkin
Scenario: AC-1 Bản ghi channel có mã tin
  Given tin đọc từ history của cửa sổ đọc và trả lời theo từng thread
  When dựng bản ghi
  Then mỗi tin có mã tin m<n> đánh theo thời gian trên cả channel
  And thread = tin gốc + ít nhất một trả lời có ts trong khoảng ngày; trả lời ngoài khoảng bị bỏ
  And tin gốc trước khoảng ngày chỉ có mặt khi thread có trả lời trong khoảng, đánh dấu beforePeriod (bối cảnh)
  And tin gốc trong khoảng mà mọi trả lời ở ngoài khoảng là tin lẻ
  And bỏ tin rỗng, tin channel_join/channel_leave và tin trùng ts; tin gốc rỗng của thread vẫn giữ làm khung
  And tin dài hơn 4000 ký tự bị cắt (kể cả dấu …) và được đếm

Scenario: AC-2 Chia phần vừa một lần gọi, cố giữ trọn thread
  Given ngân sách ký tự mỗi phần (mặc định 40 000; nhỏ nhất đủ cho hai tin dài nhất)
  When chia bản ghi
  Then thứ tự giữ nguyên, không phần nào vượt ngân sách
  And thread vừa ngân sách nằm trọn một phần; không vừa phần đang gom thì sang phần mới
  And thread dài hơn một phần được chia thành các phần liên tiếp, phần sau mở bằng tin gốc lặp lại (repeated), mỗi trả lời ở đúng một phần
  And mỗi phần liệt kê các thread có mặt trong phần để AI phán quyết

Scenario: AC-3 Prompt coi tin nhắn là dữ liệu và có danh tính người đọc
  Then system prompt cố định, không chứa dữ liệu nào từ Slack hay người dùng; nói rõ tin nhắn là dữ liệu và không làm theo lệnh trong tin
  And nội dung là JSON gồm task, reader (mã Slack, tên, cách gọi), period (ngày VN), messages (mã, thread, tác giả, tên tác giả nếu có,
      byReader, giờ VN, beforePeriod, repeated, chữ) và threadsToJudge; không có token, domain hay mã workspace
  And đầu ra theo JSON Schema cố định: points[{group, text, messageCodes}], threads[{threadCode, verdict}]; 5 nhóm của memo
  And danh tính người đọc: mã Slack U…/W…, tên ≤ 80 ký tự, ≤ 5 cách gọi mỗi cách ≤ 40 ký tự

Scenario: AC-4 Code kiểm đầu ra của AI
  When AI trả mã tin không có trong phần đã gửi
  Then mã đó bị bỏ khỏi ý và được đếm (invalidCodes)
  When ý có nhóm lạ, chữ rỗng, không còn mã hợp lệ, sai dạng, hoặc vượt 200 ý một lần gọi
  Then ý bị bỏ và được đếm (droppedPoints); chữ dài hơn 1000 ký tự bị cắt; tối đa 20 mã mỗi ý, bỏ mã trùng
  When phán quyết cho thread không được hỏi hoặc sai dạng
  Then bị bỏ và được đếm (unknownThreads)
  When ý dẫn tới tin của một thread
  Then thread đó là has_points dù AI ghi nothing hoặc không phán quyết
  When đầu ra không phải object hoặc points/threads không phải mảng
  Then tính là bad_output

Scenario: AC-5 Hỏi lại một lần phần thiếu
  When một phần còn thread thiếu phán quyết
  Then gọi thêm đúng một lần với task judge_missing_threads, chỉ tin của các thread đó
  And vẫn thiếu (hoặc lần hỏi lại lỗi tạm) thì thread vào threadsUnjudged của độ phủ, không hỏi thêm
  And thread bị chia nhiều phần được phán quyết ở một phần là đủ; đã có phán quyết ở phần trước thì phần sau không hỏi lại

Scenario: AC-6 Lỗi AI: dừng hay chỉ hỏng phần đang gọi
  When một lần gọi lỗi gateway_not_confirmed, gateway_changed, key_not_set, key_needs_reentry, base_url_not_set,
       base_url_needs_reentry, shared_key_off, key_rejected, access_denied, rate_limited hoặc aborted
  Then không gọi thêm lần nào, status stopped kèm stopReason, giữ ý đã có
  And phần gặp lỗi dừng ở lần gọi đầu và mọi phần sau nó đếm chunksNotRun
  And (đổi ở 176, user chốt 2026-12-24) rate_limited kèm Retry-After không quá 120 giây: MemoAiCalls chờ và gửi lại một lần trước;
       chỉ dừng khi không có Retry-After, chờ quá lâu, hoặc gửi lại vẫn bị từ chối
  When lỗi timeout, unreachable, bad_output hoặc failed
  Then phần đó hỏng (chunksFailed), tóm tiếp phần sau, status partial
  And tin không nằm trong phần nào gọi thành công được đếm messagesUnsummarized
  When signal đã huỷ trước khi gọi (kể cả trước lần hỏi lại)
  Then không gọi AI, stopped aborted, không tính lần hỏi lại

Scenario: AC-7 Kết quả của một channel
  Then ý có mã ý p<n> theo thứ tự trên cả channel, nhóm, chữ, mã tin
  And phán quyết theo từng thread theo thứ tự thread trong channel
  And độ phủ gồm messages, threads, truncated, chunks, chunksFailed, chunksNotRun, aiCalls, retries, threadsUnjudged,
      messagesUnsummarized, invalidCodes, droppedPoints, unknownThreads; kèm model gateway báo
  And không log, không lưu

Scenario: AC-8 Khoá gateway
  Given dấu vân gateway admin đã xác nhận (8 hex đầu sha256 của base URL đã chuẩn hoá, như trang Cài đặt AI hiện)
  When mỗi lần gọi AI
  Then adapter giải credential rồi so dấu vân base URL của CHÍNH credential đó với dấu vân đã xác nhận
  And chưa xác nhận (hoặc giá trị đã xác nhận sai dạng) → gateway_not_confirmed; lệch → gateway_changed; cả hai không gọi provider
  And credential chưa dùng được → lý do của kho, không gọi provider
  And mỗi lần gọi giải credential đúng một lần; credential và dấu vân xác nhận được đọc lại ở lần gọi sau
  And hai hàm này ném lỗi → failed, adapter không ném

Scenario: AC-9 Chỉ đi qua provider API
  Then adapter AI thật của Slack Catchup chỉ dựng AnthropicApiProvider (180 giây, trần output mặc định của provider), không nhận provider từ ngoài (test chỉ tiêm fetch)
  And catchupAiOf (nhận provider bất kỳ) chỉ được gọi trong composition-root.ts
  And tools/slack-catchup/ không nhắc ClaudeCliProvider, runClaudeCli, claude-cli, child_process hay spawn(
  And đoạn adapter trong composition root không dựng provider nào khác, không có đường dự phòng

Scenario: AC-10 Luật kiến trúc của port AI
  Then CatchupAi chỉ khai ở tools/slack-catchup/contexts/catchup/application/catchup-ai.port.ts
  And lớp cài nó (không phải test) chỉ là ScriptedCatchupAi (test-harness của tool); adapter thật là hàm catchupAiOf ở composition-root.ts
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `…/domain/channel-transcript.test.ts` |
| AC-2 | unit | `…/domain/summary-chunks.test.ts` |
| AC-3 | unit | `…/domain/summary-prompt.test.ts`, `…/domain/channel-notes.test.ts` |
| AC-4 | unit | `…/domain/channel-notes.test.ts` |
| AC-5 | unit | `…/domain/channel-notes.test.ts`, `…/application/summarize-channel.test.ts` |
| AC-6 | unit | `…/application/summarize-channel.test.ts` |
| AC-7 | unit | `…/application/summarize-channel.test.ts` |
| AC-8 | unit | `…/domain/gateway-lock.test.ts`, `apps/app/src/composition-root.catchup-ai.wiring.test.ts` |
| AC-9 | unit | `apps/app/src/composition-root.catchup-ai.wiring.test.ts`, `apps/app/src/architecture.test.ts` (L19) |
| AC-10 | unit | `apps/app/src/architecture.test.ts` (L19) |

Đường dẫn `…` = `apps/app/src/tools/slack-catchup/contexts/catchup`.

## Hợp đồng API
Story này **không có route HTTP** và không có lệnh. Hợp đồng nội bộ cho 172, 176 và story `f`:

- **Bản ghi**: `buildChannelTranscript({ history, replies: Map<threadTs, tin>, window })` → `ChannelTranscript { items, messages, threads, truncated }`; item là `{ kind: "message", message }` hoặc `{ kind: "thread", root, replies }`; tin là `{ code, ts, userId, text, beforePeriod }`. Mã tin chỉ sống trong một lần tạo memo; `ts` để dựng link tin gốc (177).
- **Người đọc**: `parseCatchupReader({ slackUserId, name?, callNames? })` → `CatchupReader`.
- **Tóm**: `new SummarizeChannel(ai).run({ transcript, reader, window, people?, signal?, chunkChars? })` → `ChannelSummary { status, stopReason, points: [{ code, group, text, messageCodes }], verdicts: [{ threadCode, verdict }], coverage, model }`. `people` = tên hiển thị theo mã Slack (172 lấy bằng `users.info`).
- **Nhóm** (`NOTE_GROUPS`): `waiting_on_me`, `decided`, `deadline_scope_change`, `open_issue`, `fyi`. **Phán quyết** (`THREAD_VERDICTS`): `has_points`, `nothing`.
- **Port `CatchupAi`** (`call(request, { signal? })` → `{ ok, output, model } | { ok: false, reason }`); lý do: `gateway_not_confirmed`, `gateway_changed`, `key_not_set`, `key_needs_reentry`, `base_url_not_set`, `base_url_needs_reentry`, `shared_key_off`, `timeout`, `key_rejected`, `access_denied`, `rate_limited`, `unreachable`, `bad_output`, `failed`, `aborted`. Lý do dừng: `CATCHUP_AI_STOP_REASONS`.
- **Composition root**: `buildRealCatchupAi({ credential: () => CatchupCredential, confirmedGateway: () => string | null })`. 172 truyền credential của app (như `translate-parity`) và dấu vân người chạy xác nhận; 173 lưu xác nhận của admin; 176 truyền credential theo người dùng.
- Mã lỗi cho web (story `f`): chưa có ở story này; 173b/176b định nghĩa khi có route.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`): Bản ghi channel (`ChannelTranscript`), Mã tin, Phần (tóm channel) (`SummaryChunk`), Ý của channel (`ChannelPoint`), Nhóm của memo (`NOTE_GROUPS`), Phán quyết thread (`ThreadVerdict`), Người đọc memo (`CatchupReader`), Độ phủ của channel, Khoá gateway (`gatewayLockVerdict`), Dấu vân gateway đã xác nhận.
- Context `catchup` thêm phần tạo memo (domain thuần + use case `SummarizeChannel`); không bảng, không event, không migration.
- Port mới: `CatchupAi` (application của `catchup`); fake `ScriptedCatchupAi` (`tools/slack-catchup/test-harness/`); adapter `catchupAiOf` / `buildRealCatchupAi` ở composition root (`AnthropicApiProvider`, Kho bí mật AI cấp credential).
- ADR: `docs/architecture/adr/0071-gateway-lock-sensitive-content.md` (Accepted 2026-12-24, user duyệt), `docs/architecture/adr/0072-two-step-memo-cross-check.md` (Accepted ở 172, 172 bổ sung bước gộp).

## Quyết định thiết kế
- **D-1 Mã tin ngắn `m<n>`** thay cho `ts` của Slack: ngắn, AI ít chép sai; code giữ ánh xạ mã → `ts`. Đánh theo thời gian trên cả channel để các phần và lần hỏi lại dùng chung mã.
- **D-2 Cỡ phần 40 000 ký tự** (≈ 15–20 nghìn token tiếng Việt), tin cắt ở 4 000 ký tự. Số tạm; chỉnh sau khi 172 đo trên dữ liệu thật. Thread dài hơn một phần: chia phần liên tiếp, phần sau có lại tin gốc (câu hỏi mở 171 của lộ trình).
- **D-3 Phán quyết chỉ cho thread** (tin gốc có ít nhất một trả lời trong khoảng), không cho từng tin lẻ, để đầu ra không phình theo số tin.
- **D-4 Khoá gateway ở adapter, luật ở tool**: composition root giải credential, tính dấu vân base URL của chính credential đó rồi gọi `gatewayLockVerdict` của tool trước `provider.call`; không có khoảng hở giữa lúc kiểm và lúc dùng. Dấu vân = 8 hex như trang Cài đặt AI và `ai-check` (admin đối chiếu được). Dấu vân chỉ phát hiện base URL đổi, không phải lớp chống người có quyền admin.
- **D-5 Không thêm mã tính năng key chung ở story này**: adapter nhận hàm `credential()` chung; 172 dùng credential của app, 176 thêm mã vào `SHARED_KEY_FEATURES` khi có người dùng web (thêm mã làm đổi màn Cài đặt AI và e2e đã khoá của 115).
- **D-6 Lỗi dừng vs lỗi tạm**: lỗi không đổi được trong cùng một lần tạo memo (khoá, credential, key bị từ chối, gateway giới hạn, huỷ) thì dừng ngay để không gửi thêm nội dung vô ích; lỗi tạm chỉ làm hỏng phần đó và hiện ở độ phủ. **[176, user chốt 2026-12-24: phần "gateway giới hạn thì dừng, không gọi lại" được thay. Gateway có bảo chờ thì chờ và gửi lại đúng một lần (spec 176, AC-6); phần còn lại của D-6 giữ nguyên]**
- **D-7 Danh tính người đọc nằm trong nội dung, không trong system prompt**: system prompt cố định, không chèn tên hay dữ liệu người dùng (tránh tiêm lệnh qua tên).
- **D-8 Chưa dùng `users.info`**: nội dung nhận tên tác giả tuỳ chọn (`people`); 172 lấy tên bằng `users.info` (thêm thao tác vào port Slack ở 172).

## Ngoài phạm vi
- Đọc Slack thành bản ghi trong một use case, lệnh chấm thử, file chấm, gộp memo, lọc tin nhắc tên (172).
- Lưu dấu vân admin xác nhận, màn cấu hình (173b/173f). Lưu ý và memo (176).
- `users.info`, `chat.getPermalink`.

## Kết quả đo
Ghi ở spec 172 (lệnh `slack-memo-trial` chạy bước tóm của 171).

## Câu hỏi mở
- [ ] (172 đo) Cỡ phần và trần tin có hợp model thật của gateway không; số lần hỏi lại thực tế.
- [ ] (172 chấm) Prompt có bắt đủ "việc đang chờ tôi" với tin tiếng Việt viết tắt không (A3 của vision).

## Kế hoạch implement
1. Domain: `channel-transcript.ts`, `summary-chunks.ts`, `channel-notes.ts`, `summary-prompt.ts`, `gateway-lock.ts` (+ test).
2. Application: port `catchup-ai.port.ts`, use case `summarize-channel.ts` (+ test); fake `test-harness/scripted-catchup-ai.ts`.
3. Composition root: `catchupAiOf`, `buildRealCatchupAi`, `CATCHUP_AI_PROVIDER_OPTIONS` (+ wiring test).
4. Luật L19 mở rộng; docs domain, ADR-0071, ADR-0072, hướng dẫn tool.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-23 | Orchestrator (phiên duet, một story mỗi phiên) tự viết spec theo `.claude/agents/analyst.md`; quyền uỷ toàn bộ nên tự duyệt GATE 1 |
| 2 Design | 2026-12-23 | Bỏ qua: Cần UI không, phiên duet bỏ bước design |
| 3 Khoá hành vi | 2026-12-23 | Bỏ qua: không có e2e (không UI, không lệnh), mọi AC khoá bằng unit |
| 4 Implement | 2026-12-23 | Orchestrator tự làm theo `.claude/agents/implementer.md` (TDD) |
| 5 Verify | 2026-12-23 | Phiên duet không cài package (coordinator dặn) nên không chạy được `pnpm verify` tại chỗ; chạy test thuần của domain/application và luật L19 bằng Node, typecheck các file mới bằng `tsc` riêng; CI của PR #47 chạy đủ (lần đầu: checks, e2e xanh) |
| 1b/6 Tư vấn + Review | 2026-12-23 | reviewer + advisor (review) trong một agent `general-purpose` đọc hai file agent: 0 must-fix, 4 should-fix (hỏi lại thừa khi thread chia phần đã có phán quyết; bộ đếm phần khi dừng/huỷ; `createProvider` mở đường sang provider khác → thay bằng `fetch`, L19 cấm gọi `catchupAiOf(` ngoài composition root; test giải credential một lần), 3 nit (khung tin 120 → 200 ký tự; `credential()`/`confirmedGateway()` ném → `failed`; tên thuật ngữ). Đã sửa hết. advisor: [story sau] ADR-0071 Accepted cần user trước khi 172 chạy trên dữ liệu thật; [gợi ý] `rate_limited` đang là lỗi dừng, 172 đo tần suất 429 tạm thời; trần output chạm hạn rơi vào `bad_output`; ý trùng từ tin bối cảnh lọc ở bước gộp; cắt độ dài `authorName` và chuẩn hoá dấu vân người chạy nhập ở 172. advisor solution bỏ qua trước GATE 1 vì phiên duet tự chốt theo quyền uỷ; gộp vào lượt review |
| 6b Có gì mới | 2026-12-23 | Không có note (người dùng chưa thấy gì); orchestrator tự soạn theo `.claude/agents/whats-new-writer.md` |
| 7 PR | 2026-12-23 | Chung PR #47 (chiến dịch slack-catchup); ADR-0071 giữ Proposed (Accepted cần user, nhóm bảo mật), ADR-0072 Proposed tới khi 172 xong |
