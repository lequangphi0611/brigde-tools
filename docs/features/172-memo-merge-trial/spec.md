# 172 — Gộp memo và lệnh chấm thử (172b)

- Trạng thái: done
- Tool: slack-catchup
- Context: catchup (tạo memo) + CLI tool
- Cần UI: không
- Phần: 172b (trọn story 172, có lệnh, không có giao diện; lộ trình `docs/product/tools/slack-catchup/roadmap.md`)

## User story
Là admin chuẩn bị dùng Slack Catchup, tôi muốn chạy trọn hướng B (đọc Slack, AI tóm từng channel, AI gộp memo) trên một kỳ nghỉ đã qua và nhận file để so **memo gộp** với **danh sách ý** trên cùng dữ liệu, để quyết ở điểm dừng 2 là giữ bước gộp, bỏ nó (hướng A) hay dừng tool, mà màn hình lệnh không lộ nội dung Slack.

## Hành trình
1. Trên máy chạy app (có Kho bí mật AI với key của app), người chạy lấy dấu vân gateway ở trang Cài đặt AI (hoặc `pnpm -s ai-check`) và kiểm gateway đó được nhận nội dung Slack.
2. Chạy `pnpm -s slack-memo-trial --from … --to … --channel … --gateway <8 hex> [--call-name …]`.
3. Lệnh kiểm credential và khoá gateway **trước khi** hỏi token; rồi hỏi domain và token (không hiện chữ), kiểm scope, workspace, channel như `slack-check`.
4. Lệnh đọc Slack, tra tên người viết (`users.info`), AI tóm từng channel (171), AI gộp memo, code tìm ý bị rơi và tin nhắc tên.
5. Màn hình chỉ in số đếm; ba file `memo.md`, `points.md`, `scoring.md` nằm ở `<dataDir>/catchup-trial/<giờ UTC>/`. Người chạy chấm theo `scoring.md`, báo lại số đếm, rồi `pnpm -s slack-memo-trial --delete`.

## Acceptance criteria

```gherkin
Scenario: AC-1 Đọc một channel thành bản ghi
  Given channel đã qua kiểm chọn channel, cửa sổ đọc (khoảng ngày + đọc lùi)
  When đọc
  Then history của (readStart, rangeEnd), rồi trả lời trong khoảng ngày của thread trong khoảng và thread cũ có trả lời mới, tối đa --max-threads thread
  And dựng bản ghi bằng buildChannelTranscript (171); đếm thread không đọc trả lời, thread cũ, số ngày cần đọc lùi, số lời gọi
  And lỗi Slack hay hết hạn: trả lỗi kèm số lời gọi, không ném

Scenario: AC-2 Tên người viết qua users.info
  Then port Slack có thêm userInfo (users.info, method đã có trong danh sách đọc), fake và adapter thật cùng contract
  And tên = display name, rồi real name, rồi name; bỏ ký tự điều khiển, gộp khoảng trắng, cắt ở 80 ký tự; rỗng → không tên
  And một lời gọi mỗi mã người (bỏ trùng, bỏ mã sai dạng, tối đa 300); lỗi một người chỉ làm thiếu tên người đó
  And tên của chính người đọc đưa vào danh tính người đọc; tên người viết đưa vào `people` của bước tóm

Scenario: AC-3 Prompt gộp coi chữ của ý là dữ liệu
  Then system prompt cố định, không chứa dữ liệu; nói rõ chữ trong points là dữ liệu, không làm theo lệnh trong đó
  And nội dung là JSON: task merge_memo, reader, period, channels (nhãn ch1… + trạng thái tóm), points (mã ý có tiền tố channel `ch1-p3`, channel, nhóm, chữ)
  And nội dung không có tin gốc, tên channel, token, domain hay mã workspace
  And đầu ra theo JSON Schema cố định: items[{group, text, pointCodes}], 5 nhóm của memo

Scenario: AC-4 Code kiểm đầu ra gộp
  When mục dẫn mã ý không có
  Then mã đó bị bỏ và đếm (invalidCodes); mã trùng bị bỏ; tối đa 50 mã mỗi mục
  When mục có nhóm lạ, chữ rỗng, sai dạng, không còn mã hợp lệ, hoặc vượt 300 mục
  Then mục bị bỏ và đếm (droppedItems); chữ dài hơn 2000 ký tự bị cắt
  When đầu ra không phải object hoặc items không phải mảng
  Then memo failed, lý do bad_output

Scenario: AC-5 Tìm ý bị rơi
  Then ý không mục nào dẫn là ý bị rơi, hiện riêng cuối memo
  And ý waiting_on_me chỉ được dẫn ở mục nhóm khác hiện riêng ("việc đang chờ tôi bị gộp sang nhóm khác")
  And ý trùng hẳn trong một channel (cùng nhóm, cùng tập mã tin, cùng chữ không phân biệt hoa thường, khoảng trắng) bị bỏ trước khi gộp và được đếm
  And memo không done (lỗi, dừng, quá lớn): mọi ý là ý bị rơi

Scenario: AC-6 Tin nhắc tên do code lọc
  Then tin trong kỳ nghỉ, không phải của người đọc, có `<@mã Slack của người đọc>` (kể cả dạng `<@mã|tên>`), hoặc có tên Slack hay một cách gọi đứng riêng thành từ (không phân biệt hoa thường)
  And bỏ tin bối cảnh trước kỳ nghỉ; không bắt `@channel`, `@here` hay lời gọi viết khác (vd. bỏ dấu)
  And mỗi tin nhắc tên ghi có hay chưa có ý được memo dẫn dựa vào tin đó; danh sách luôn hiện đủ trong memo, không qua AI

Scenario: AC-7 Link tin gốc do code dựng
  Then link = https://<workspace>.slack.com/archives/<channel>/p<ts bỏ dấu chấm>, trả lời trong thread thêm ?thread_ts=<ts tin gốc>&cid=<channel>
  And chỉ dựng khi địa chỉ workspace là https://<tên>.slack.com (đã khớp domain được phép), mã channel C…/G…, ts đúng dạng; sai → không có link, chỉ mã tin

Scenario: AC-8 Gộp memo: khi nào gọi AI
  Then đúng một lần gọi, không hỏi lại
  And bước tóm đã gặp lỗi dừng: không gọi, memo stopped với lý do đó; không có ý nào: skipped; đã huỷ: stopped aborted
  And nội dung vượt 150 000 ký tự: không gọi, memo too_large
  And lỗi dừng của lần gọi: stopped; lỗi tạm: failed

Scenario: AC-9 Lệnh slack-memo-trial: đối số và thứ tự
  Then cờ: --from, --to, --channel (1–5), --gateway (8 hex, bỏ khoảng trắng, chấp nhận chữ hoa), --call-name (≤ 5, mỗi cách ≤ 40 ký tự), --lookback, --max-threads, --max-minutes; --delete; --help
  And không có cờ nhận token, domain, key hay base URL; cờ lạ, lặp cờ, thiếu cờ bắt buộc → usage, exit 2
  And thứ tự: mở app.db chỉ đọc → kiểm credential và khoá gateway (không gọi AI) → hỏi domain, token (không hiện chữ, cần TTY) → kiểm scope, workspace, channel → đọc Slack mọi channel → users.info → tóm từng channel → gộp → ghi file
  And khoá gateway lệch hoặc chưa xác nhận: STOP trước khi hỏi token hay gọi Slack, exit 3; credential chưa dùng được: FAIL credential:<lý do>, exit 2
  And token cài cho cả tổ chức: STOP org_wide_token trước khi đọc channel, exit 3 (bổ sung 2026-12-24, như spec 174 D-2)
  And lỗi dừng của AI ở một channel: channel sau không tóm, gộp không gọi AI
  And exit: 0 xong, 1 lỗi hoặc một phần (PARTIAL), 2 sai cách dùng/đầu vào, 3 dừng vì kiểm bảo mật, 130 Ctrl+C (không ghi file)

Scenario: AC-10 Màn hình lệnh không lộ nội dung
  Then màn hình chỉ có mã, số đếm, thời gian, số thứ tự channel ch1…ch5, tên scope đã lọc, tên model đã lọc và đường dẫn thư mục file
  And không có token, domain, tên channel, mã channel, mã hay tên người, chữ của tin, của ý hay của memo
  And lỗi ngoài dự kiến: một dòng FAIL internal

Scenario: AC-11 Ba file chấm, có lệnh xoá
  Then thư mục mới <dataDir>/catchup-trial/<giờ UTC>/ với memo.md (memo theo 5 nhóm có mã ý, ý bị rơi, việc chờ tôi bị gộp sang nhóm khác, tin nhắc tên, độ phủ), points.md (ý từng channel theo nhóm, mỗi ý kèm link tin gốc, giờ VN, tên người viết), scoring.md (số code đếm và chỗ trống cho số người chấm đếm)
  And file không chứa chữ của tin gốc, token hay domain ngoài link
  And chữ do AI hay người khác viết chỉ hiện như chữ thường: không thành ảnh, link, mã Markdown hay thẻ HTML; địa chỉ trong chữ bị tách ra (`https: //…`) để khung xem không tự nhận là link (bổ sung 2026-12-24)
  And --delete xoá cả thư mục <dataDir>/catchup-trial/, không đụng file khác; không tự xoá

Scenario: AC-12 Runtime ở composition root
  Then mở <dataDir>/app.db có sẵn chỉ đọc (không migrate, khoá chủ chỉ đọc), credential của chủ key app đọc lại mỗi lần gọi
  And kiểm trước bằng catchupAiPreflight (cùng gatewayLockVerdict với adapter); AI chỉ qua buildRealCatchupAi (khoá gateway mỗi lần gọi, AnthropicApiProvider); Slack qua buildRealSlackGateway
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `…/application/read-channel-transcript.test.ts` |
| AC-2 | unit | `…/application/lookup-people.test.ts`, `tools/slack-catchup/shared/ports/testing/slack-gateway.contract.ts`, `…/infrastructure/slack-http/http-slack-gateway.test.ts`, `apps/app/src/architecture.test.ts` (L19) |
| AC-3 | unit | `…/domain/memo-merge.test.ts`, `…/application/merge-memo.test.ts` |
| AC-4 | unit | `…/domain/memo-merge.test.ts` |
| AC-5 | unit | `…/domain/memo-merge.test.ts`, `…/application/merge-memo.test.ts` |
| AC-6 | unit | `…/domain/reader-mentions.test.ts`, `…/application/merge-memo.test.ts` |
| AC-7 | unit | `…/domain/slack-message-link.test.ts` |
| AC-8 | unit | `…/application/merge-memo.test.ts` |
| AC-9 | unit | `tools/slack-catchup/cli/slack-memo-trial/trial-args.test.ts`, `…/run-slack-memo-trial.test.ts` |
| AC-10 | unit | `tools/slack-catchup/cli/slack-memo-trial/run-slack-memo-trial.test.ts`, `…/trial-report.test.ts` |
| AC-11 | unit | `tools/slack-catchup/cli/slack-memo-trial/run-slack-memo-trial.test.ts` |
| AC-12 | unit | `apps/app/src/composition-root.slack-memo-trial.wiring.test.ts` |

Đường dẫn `…` = `apps/app/src/tools/slack-catchup/contexts/catchup` (AC-1–AC-8) hoặc `apps/app/src/tools/slack-catchup/cli/slack-memo-trial` (AC-9–AC-11); `tools/…` nằm dưới `apps/app/src/`.

## Hợp đồng API
Story này **không có route HTTP**. Hợp đồng nội bộ cho 176 (chạy nền) và story `f`:

- **Đọc channel**: `readChannelTranscript(reader: SlackChannelReader, token, channelId, window, maxThreads?)` → `ReadResult<ChannelTranscriptRead> & { calls }`; `ChannelTranscriptRead { transcript, threadsRead, threadsSkipped, oldThreads, lookbackNeededDays, latestReplyMissing, historyCalls, repliesCalls }`.
- **Tên người**: port `SlackGateway.userInfo(token, userId, opts)` → `SlackResult<{ id, name | null }>`; `lookupPeople(gateway, budget, token, userIds)` → `{ people: Map<mã, tên>, missing, calls, stopped }`.
- **Gộp**: `new MergeMemo(ai).run({ channels: [{ label, summary | null, transcript | null }], reader, window, signal?, stopReason? })` → `CatchupMemo { status: done | skipped | too_large | failed | stopped, reason, items: [{ group, text, pointCodes }], points, droppedPoints, waitingMoved, duplicates, invalidCodes, droppedItems, mentions: [{ channel, code, kind: tag | name, covered }], aiCalls, model }`. 176 lưu `CatchupMemo` và `ChannelSummary` của từng channel (không lưu bản ghi).
- **Link tin gốc**: `slackMessageLink(workspaceUrl, channelId, ts, threadTs | null)` → `string | null` (177 dùng).
- **Mã lỗi cho web** (story `f`): chưa có; 176b định nghĩa khi có route. Trạng thái memo và lý do (`CatchupAiFailureReason`) là đầu vào của các mã đó.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`): Memo gộp (`CatchupMemo`), Mục của memo (`MemoItem`), Mã ý có tiền tố channel (`ch1-p3`), Ý bị rơi, Việc chờ tôi bị gộp sang nhóm khác (`waitingMoved`), Tin nhắc tên (`ReaderMention`), Link tin gốc (`slackMessageLink`), Lệnh chấm thử (`slack-memo-trial`).
- Context `catchup`: domain `memo-merge.ts`, `reader-mentions.ts`, `slack-message-link.ts`; application `read-channel-transcript.ts`, `lookup-people.ts`, `merge-memo.ts`. Không bảng, không event, không migration.
- Port `SlackGateway` thêm `userInfo` (chỉ đọc; method `users.info` đã có trong `SLACK_READ_METHODS`).
- Composition root: `catchupAiPreflight`, `openSlackMemoTrialRuntime`, `slackMemoTrialRuntime`.
- ADR-0072 Accepted (bước 3 và 4 thêm vào, không đổi hướng). ADR-0071 Accepted 2026-12-24 (user duyệt).

## Quyết định thiết kế (orchestrator tự chốt theo quyền uỷ; user xác nhận cuối chiến dịch)
- **D-1 Lệnh riêng `slack-memo-trial`**, không gộp vào `slack-check`: lệnh này cần app.db, Kho bí mật AI và gọi AI; `slack-check` giữ nguyên là lệnh chỉ đo Slack.
- **D-2 Kiểm AI trước khi đọc Slack, đọc hết Slack rồi mới gọi AI**: khoá gateway lệch thì không tốn lời gọi Slack nào; `--max-minutes` chỉ là trần phần đọc Slack, mỗi lần gọi AI có hạn riêng 180 giây (171).
- **D-3 File chấm ở `<dataDir>/catchup-trial/<giờ UTC>/`**, không có `--out`, không tự xoá; `--delete` xoá cả thư mục. File không có chữ tin gốc, chỉ mã tin kèm link về Slack, giờ và tên người viết (câu hỏi mở 172 của lộ trình).
- **D-4 Dạng link tin gốc** lấy theo link Slack thường thấy, **chưa đối chiếu tài liệu gốc** (mạng chặn slack.com): user kiểm ở câu 6 của phiếu chấm.
- **D-5 Dấu vân gateway qua cờ `--gateway` mỗi lần chạy**: người chạy tự xác nhận (173 sẽ lưu xác nhận của admin); credential là key của app (cách của `translate-parity`), chưa theo người dùng.
- **D-6 Tin nhắc tên**: tag, tên Slack (từ `users.info`) và cách gọi do người chạy đưa (`--call-name`); bỏ tin của chính người đọc và tin bối cảnh; không bắt `@channel`/`@here`, không bắt viết bỏ dấu.
- **D-7 Thêm danh sách "việc đang chờ tôi bị gộp sang nhóm khác"** (ngoài câu chữ của lộ trình): ý chờ tôi chỉ nằm ở nhóm khác dễ bị đọc lướt qua, nên cũng hiện riêng như ý bị rơi để bảo vệ G2.
- **D-8 Code chỉ bỏ ý trùng hẳn**; ý gần giống để AI gộp và dẫn đủ mã (bỏ nhầm một ý chờ tôi tệ hơn để trùng).
- **D-9 Gộp một lần gọi, không hỏi lại**; trần nội dung 150 000 ký tự (số tạm); gộp lỗi thì mọi ý hiện ở danh sách ý bị rơi, danh sách ý vẫn đủ ở points.md.
- **D-10 `users.info`**: tối đa 300 người một lần; tên dùng display name trước. Không đọc email hay hồ sơ khác.
- **D-11 Màn hình in đường dẫn thư mục file** (có thể chứa tên tài khoản Windows) để người chạy biết chỗ mở file; không in gì của Slack.

## Ngoài phạm vi
- Lưu ý và memo, chạy nền, tiến độ (176); lưu xác nhận gateway của admin (173); màn hình (173f–177f).
- `chat.getPermalink` (link do code dựng), chia nhiều lần gộp khi quá lớn, hỏi lại ở bước gộp.

## Kết quả đo (user chạy ở mục 4 của chiến dịch, ghi số đếm)
- [ ] `slack-check` (170) ở hai workspace: workspace 1 xong (số ở spec 170, chưa chạy lượt Task Scheduler); workspace 2 chưa chạy.
- [ ] `slack-memo-trial` ở hai workspace: workspace 1 xong, workspace 2 chưa chạy. Workspace 1, kỳ nghỉ 2026-12-23 → 2026-12-24, 2 channel riêng tư:
  - Lần 1 (08:41 UTC): đọc ch1 134 tin, 22 thread; ch2 25 tin, 5 thread; 12 người, 43 lần gọi Slack, không bị giới hạn. ch1 tóm xong (2 phần, 15 ý); lần gọi AI đầu của ch2 bị gateway trả 401 (`key_rejected`) nên dừng cả bước gộp (`PARTIAL`). Cùng key vừa dùng được ở ch1; nguyên nhân phía gateway chưa rõ.
  - Lần 2 (chạy lại): ch1 13 ý, ch2 3 ý; gộp xong: 16 mục, 16 ý, dropped=0, waitingMoved=0, duplicates=0, invalidCodes=0; tin nhắc tên 25, chưa có ý 16; 4 lần gọi AI, 79 s (gộp 10,5 s, 1 lần gọi); model gateway báo `gpt-6-luna`.
- [x] Phiếu chấm lần 2 (workspace 1): (1) việc chờ tôi thiếu ở danh sách ý: 0; (2) ý sai hoặc mờ trong memo: 0 sai, 2 mờ nhẹ; (3) 10 ý mở link so tin gốc: 0 sai, nhóm chờ tôi 0 sai; (4) memo giúp bắt đầu nhanh hơn, danh sách ý giúp tìm thread gốc; (5) 5 phút; (6) link đúng cấu trúc 25/25 (lần 1 user mở link: đúng tin).

## Câu hỏi mở
- [x] (điểm dừng 2) User chốt 2026-12-24: kết quả ổn, một workspace là đủ, làm tiếp. Giữ bước gộp và ngưỡng G1–G3.
- [ ] (đo) Cỡ phần 40 000 ký tự, trần gộp 150 000 ký tự có hợp model thật của gateway không; gateway có trả `rate_limited` tạm thời không (176: có bảo chờ thì chờ và gửi lại một lần; không thì vẫn là lỗi dừng). Từ 176 lệnh tóm các channel song song (tối đa 3 lần gọi cùng lúc), nên lỗi dừng ở một channel cắt cả channel đang chạy; thêm dòng `AI_STATS` và `STOP channel_external`.
- [ ] Dạng link tin gốc mở đúng tin không (D-4).

## Kế hoạch implement
1. Port `userInfo` + fake + adapter thật + contract test; L19 cập nhật danh sách thao tác.
2. Domain: `memo-merge.ts`, `reader-mentions.ts`, `slack-message-link.ts` (+ test).
3. Application: `read-channel-transcript.ts`, `lookup-people.ts`, `merge-memo.ts` (+ test).
4. CLI `cli/slack-memo-trial/` (đối số, runtime, file chấm, lệnh) + script `slack-memo-trial`; composition root `slackMemoTrialRuntime` (+ wiring test).
5. Docs: hướng dẫn tool, context, thuật ngữ, ADR-0072 Accepted, lộ trình.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-23 | Orchestrator (phiên duet, một story mỗi phiên) tự viết spec theo `.claude/agents/analyst.md`; quyền uỷ toàn bộ nên tự duyệt GATE 1 |
| 2 Design | 2026-12-23 | Bỏ qua: Cần UI không, phiên duet bỏ bước design |
| 3 Khoá hành vi | 2026-12-23 | Bỏ qua: không có e2e (lệnh, không UI), mọi AC khoá bằng unit |
| 4 Implement | 2026-12-23 | Orchestrator tự làm theo `.claude/agents/implementer.md` (TDD) |
| 5 Verify | 2026-12-23 | Phiên duet không cài package (coordinator dặn): chạy test thuần của tool và `architecture.test.ts` bằng Node với vitest tự viết ngoài repo, typecheck bằng `tsc` toàn cục (lọc lỗi do thiếu kiểu node_modules); CI của PR #47 chạy đủ |
| 6 Review | 2026-12-23 | Xem dòng review trong commit đóng 172b |
| 6b Có gì mới | 2026-12-23 | Không có note (lệnh chấm thử cho admin, người dùng app chưa thấy gì); orchestrator tự soạn theo `.claude/agents/whats-new-writer.md` |
| 7 PR | 2026-12-23 | Chung PR #47 (chiến dịch slack-catchup); ADR-0072 Accepted (orchestrator tự đặt, không đổi hướng); ADR-0071 giữ Proposed |
