# 176 — Tạo memo chạy nền (176b)

- Trạng thái: in-progress (176b xong; 176f chờ)
- Tool: slack-catchup
- Context: catchup (tạo memo)
- Cần UI: không
- Phần: 176b (backend, API). 176f làm nút tạo memo, tiến độ, huỷ, chạy lại, đọc mục "Hợp đồng API"; lộ trình `docs/product/tools/slack-catchup/roadmap.md`

## User story
Là người vừa nghỉ về, tôi muốn bấm tạo memo rồi làm việc khác trong lúc tool đọc Slack và tóm, để lúc quay lại có memo, hoặc biết chỗ nào thiếu và vì sao.

## Hành trình
1. Đã chọn channel và khoảng ngày (175), có thể thêm cách người khác gọi mình. Bấm tạo memo.
2. App kiểm AI, lựa chọn, token. Có gì sai thì nói ngay; chưa đọc tin nào.
3. Memo chạy nền: thấy đang đọc channel nào trên tổng số, đang tóm phần nào trên tổng số, đang gộp, hay đang chờ Slack hoặc gateway. Đóng trang cũng không dừng.
4. Muốn dừng thì huỷ; memo mới tạo được ngay.
5. Xong: memo đủ, hoặc thiếu một phần kèm lý do từng channel. App tắt giữa chừng thì memo thành gián đoạn; chạy lại bằng cùng lựa chọn.

## Acceptance criteria

```gherkin
Scenario: AC-1 Bắt đầu và chạy nền
  When POST memos với lựa chọn hợp lệ
  Then trả 202 cùng memo running rồi chạy tiếp ở nền, kể cả khi trang đóng
  And route xem là read, route tạo và huỷ là self; member 403 khi tool còn ở ADMIN_ONLY_TOOLS, chưa đăng nhập 401
  And không response nào ở story này có nội dung memo, token, mã người, dấu vân hay base URL; mọi response no-store

Scenario: AC-2 Kiểm trước khi đọc tin
  Then theo thứ tự: cách gọi, AI (key dùng được, gateway đã xác nhận và chưa đổi), lựa chọn (như 175), scope và workspace của từng token (auth.test)
  And sai ở bước nào thì trả lý do của bước đó, không tạo memo, không đọc tin, không gọi AI
  And trang đóng trong lúc kiểm: không tạo memo

Scenario: AC-3 Channel chung với tổ chức khác
  Then bị từ chối channel_external ở cả selection/check và POST memos; vẫn có trong danh sách channel, isExternal = true
  And lệnh slack-memo-trial dừng với STOP channel_external trước khi đọc tin
  And (2026-12-24) Slack không nói rõ có chung hay không: cũng từ chối, lý do channel_sharing_unknown, isExternal = null; lệnh dừng với STOP channel_sharing_unknown

Scenario: AC-4 Một memo mỗi lúc
  Given đang có memo chạy, của bất kỳ ai
  Then POST memos trả memo_running; hai request cùng lúc thì chỉ một được chạy

Scenario: AC-5 Gọi AI song song
  Then tối đa 3 lần gọi AI cùng lúc cho cả memo, tính chung mọi channel; mã ý vẫn theo thứ tự tin
  And lỗi dừng ở một lần gọi: các lần đang chạy bị cắt, không gửi thêm, mọi phần còn lại nhận cùng một lý do
  And khoá gateway được kiểm lại ở từng request

Scenario: AC-6 Gateway bị giới hạn hoặc quá tải
  Given gateway trả 429, 503 hoặc 529 kèm Retry-After không quá 120 giây
  Then không request mới nào được gửi trong lúc chờ, request đó được gửi lại đúng một lần, phần còn lại của memo chạy từng request một
  And không có Retry-After, hoặc quá 120 giây, hoặc 429 do hết hạn mức chi tiêu: không gửi lại
  And tiến độ báo đang chờ slack hay gateway; mỗi lần tiến độ đổi có tín hiệu slack-catchup.memo tới đúng chủ memo

Scenario: AC-7 Người đọc memo
  Then mỗi channel dùng mã Slack và tên của người đọc ở workspace của channel đó, cộng cách gọi đã nhập (tối đa 5)

Scenario: AC-8 Số đo gọi AI
  Then lưu cho mỗi request: bước, nhãn channel, lần thứ mấy, số ký tự gửi, kết quả, số token vào và ra, thời gian
  And gateway không báo số token thì để trống, không ước tính; không có nội dung Slack trong số đo

Scenario: AC-9 Thiếu một phần thì memo vẫn ra
  Then done: đủ mọi channel, mọi phần; partial: có ý nhưng thiếu channel, thiếu phần hoặc gộp lỗi; failed: không đọc được channel nào hoặc AI không ra ý nào vì lỗi
  And lỗi của từng channel nằm ở read của channel đó; phần đọc Slack có trần 30 phút

Scenario: AC-10 Lưu gì
  Then lưu ý của từng channel, phán quyết, độ phủ, memo gộp, và ts của tin được dẫn
  And không lưu chữ hay người viết của tin gốc; log chỉ có mã, số, userId, id memo

Scenario: AC-11 Huỷ
  Then chỉ chủ memo huỷ được; có hiệu lực ngay, không gọi AI thêm, bỏ nội dung, giữ số đo; memo mới tạo được liền

Scenario: AC-12 App tắt giữa chừng
  Then tắt có thứ tự: dừng gọi AI và đánh dấu interrupted trước khi đóng DB
  And tắt đột ngột: đọc ra là interrupted ngay, lần khởi động sau ghi lại
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-2, AC-4, AC-11 | unit | `…/application/memo-runs.test.ts`, `apps/app/src/server/catchup-memos-api.test.ts` |
| AC-3 | unit | `…/infrastructure/slack-http/http-slack-gateway.test.ts`, `…/domain/channel-list.test.ts`, `…/domain/memo-selection.test.ts`, `…/application/catchup-channels.test.ts`, `apps/app/src/tools/slack-catchup/cli/slack-memo-trial/run-slack-memo-trial.test.ts` |
| AC-5, AC-6 | unit | `…/application/memo-ai-calls.test.ts`, `…/application/summarize-channel.test.ts`, `packages/ai-core/src/infrastructure/anthropic-api/anthropic-api-provider.test.ts`, `apps/app/src/composition-root.catchup-ai.wiring.test.ts` |
| AC-7 | unit | `…/application/merge-memo.test.ts`, `…/application/memo-runs.test.ts` |
| AC-8 | unit | `…/application/memo-ai-calls.test.ts`, `…/infrastructure/sqlite-memo-repository.test.ts`, `packages/ai-core/…/anthropic-api-provider.test.ts` |
| AC-9, AC-10 | unit | `…/domain/memo-run.test.ts`, `…/application/memo-runs.test.ts`, `…/infrastructure/sqlite-memo-repository.test.ts` |
| AC-12 | unit | `…/application/memo-runs.test.ts`, `apps/app/src/lifecycle.test.ts` |

`…` = `apps/app/src/tools/slack-catchup/contexts/catchup`.

## Hợp đồng API (cho 176f)
Tool `slack-catchup`, `Cache-Control: no-store`.

| Route | Mức | Thân | Trả |
|---|---|---|---|
| `GET /api/slack-catchup/memos/latest` | `read` | – | 200 `{ memo: MemoView \| null, busy: boolean }`: memo mới nhất của người gọi; `busy` = đang chạy memo của người khác |
| `POST /api/slack-catchup/memos` | `self` | `NewMemoInput`, JSON, tối đa 2 KiB | 202 `{ memo: MemoView }`. Hỏi Slack trước khi trả nên có thể mất tới khoảng 20 giây |
| `POST /api/slack-catchup/memos/:id/cancel` | `self` | `{}` | 200 `{ memo: MemoView }` |

Lỗi của `POST /memos`:

| Mã | Thân |
|---|---|
| 400 | `{ error: "invalid_input" }`, `{ error: "invalid_call_names" }` |
| 409 | `{ error: "memo_running" }`; `{ error: "ai_unavailable", reason }`; `{ error: "request_closed" }` (trang đã đóng, không ai thấy) |
| 422 | `{ error: "selection_invalid", problem: SelectionProblem }` (spec 175); `{ error: "slack_check_failed", workspaceId, check: SlackCheckFailure }` (spec 174) |

Lỗi của `cancel`: 404 `memo_not_found`, 409 `memo_not_running`. Lỗi chung: 401 `unauthenticated`, 403 `forbidden`, 415 `unsupported_media_type`, 500 `internal`.

`ai_unavailable.reason`: `gateway_not_confirmed`, `gateway_changed` (admin xác nhận lại ở cấu hình Slack Catchup), `key_not_set`, `key_needs_reentry`, `base_url_not_set`, `base_url_needs_reentry`, `shared_key_off` (Cài đặt AI).

```ts
interface NewMemoInput extends MemoSelectionInput { callNames?: string[] } // tối đa 5, mỗi tên 1–40 ký tự
interface MemoView {
  id: number;
  status: "running" | "done" | "partial" | "failed" | "cancelled" | "interrupted";
  reason: string | null;            // lý do chung khi không done; null khi chỉ thiếu vài channel hay vài phần
  from: string; to: string;         // YYYY-MM-DD giờ VN
  callNames: string[];
  createdAt: string; finishedAt: string | null; // ISO
  channels: { label: string; workspaceId: number; workspaceName: string; channelId: string; name: string; isPrivate: boolean; read: ChannelReadStatus | null; workspaceRemoved: boolean }[]; // workspaceRemoved: 178
  progress: { step: "reading" | "summarizing" | "merging"; done: number; total: number; waiting: "slack" | "gateway" | null } | null; // chỉ khi running
  ai: { calls: number; inputTokens: number | null; outputTokens: number | null };
}
type ChannelReadStatus = "ok" | "not_connected" | "needs_reentry" | "workspace_not_found" | "slack_unreachable" | "slack_error" | "slack_rate_limited" | "timeout" | "too_many_messages";
```

`reason`: `workspace_removed` (178, đi với `cancelled`), `no_channel_read`, `summary_failed`, `too_large` (quá nhiều ý để gộp), `internal`, các mã `ai_unavailable` ở trên, và lỗi gọi AI: `key_rejected`, `access_denied`, `rate_limited`, `timeout`, `unreachable`, `bad_output`, `failed`.

Cho 176f:
- Chủ đề đẩy `slack-catchup.memo` (chỉ tới chủ memo): nhận tín hiệu thì đọc lại `memos/latest`. Web phải thêm chủ đề này vào bảng ánh xạ chủ đề. Tiến độ không lưu, mất kết nối đẩy thì hỏi lại theo nhịp khi còn `running`.
- **Chạy lại** = `POST /memos` với `from`, `to`, `callNames` và các cặp `workspaceId`, `channelId` của memo cũ. Không có route riêng.
- `summarizing.total` tăng dần lúc đầu, vì mỗi channel báo số phần của nó khi bắt đầu.
- `partial` với mã AI (như `key_rejected`): ý đã tóm vẫn giữ, bước gộp có thể chưa chạy.
- Channel có `isExternal` khác `false` ở `GET …/channels`: cho thấy nhưng không cho chọn. `true`: "chung với tổ chức khác, tạm chưa cho gửi tới AI"; `null`: "Slack không cho biết channel này có chung với tổ chức khác không, nên tạm chưa cho gửi tới AI".
- App fake: channel `du-an-a` và `du-an-b` có tin ngày 24 và 25/11/2026; AI giả trả lời theo chính nội dung nhận được. Vẫn phải nhập base URL, key và xác nhận gateway. Chưa có route `/__test__` để làm chậm hay làm lỗi AI giả: 176f thêm nếu e2e cần.

Cho 177b:
- Nội dung ở `catchup_memo.content` (`MemoContent`: mục, mã ý bị rơi, việc chờ tôi bị gộp sang nhóm khác, tin nhắc tên) và `catchup_memo_channel.notes` (`MemoChannelNotes`: ý, phán quyết, độ phủ, chỗ của tin). Kiểu ở `application/memo-repository.port.ts`; port có thêm hàm đọc nội dung, liệt kê, xoá từ 177b.
- Link tin gốc: `slackMessageLink("https://<workspaceHost>/", channelId, ts, threadTs)`; mã tin có trong `notes.messages`.
- Xoá memo phải xoá cả ba bảng `catchup_memo`, `catchup_memo_channel`, `catchup_memo_ai_call` trong một transaction. Không xoá memo đang `running`: huỷ trước.
- `cancelled`, `interrupted` không có nội dung.

Cho 178b (đã làm, spec 178): gỡ workspace phải dừng memo đang chạy có channel ở đó, của bất kỳ ai; `MemoRuns.cancel` chỉ nhận chủ memo, nên 178 dùng `MemoRuns.stopIn`. Tên và host của workspace đã chụp vào memo nên memo cũ vẫn đọc được.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`): Lần tạo memo (`MemoRuns`, `MemoStatus`), Lần gọi AI của memo (`MemoAiCalls`, `MemoAiCallStat`), Chỗ của tin (`MessageRef`), Channel chung với tổ chức khác (`channel_external`).
- Context `catchup`: domain `memo-run.ts`; application `memo-runs.ts`, `create-memo.ts`, `memo-ai-calls.ts`, port `memo-repository.port.ts`, `memo-ai-source.port.ts`; infrastructure `sqlite-memo-repository.ts`; HTTP `http/catchup-memos-api.ts`.
- Bảng `catchup_memo`, `catchup_memo_channel`, `catchup_memo_ai_call` (migration 0049). Không event.
- `packages/ai-core`: `AiCallFailure.retryAfterSec`, `AiUsage.inputTokens` (chỉ `anthropic-api`). Provider vẫn không tự gọi lại; dịch và worklog không đổi hành vi.
- ADR mới: ADR-0073 (chạy nền trong process). Bổ sung ADR-0071, ADR-0072.

## Đổi so với quyết định cũ
User chốt 2026-12-24 ("Mở 176b như đề nghị").
- **171 D-6 và AC-6, phần `rate_limited`.** Trước: gateway giới hạn tần suất thì dừng channel, không gọi lại. Nay: gateway **có** bảo chờ (tối đa 120 giây) thì chờ và gửi lại một lần. Phần còn nguyên: không bảo chờ, bảo chờ quá lâu, hoặc gửi lại vẫn bị từ chối thì dừng, không gửi thêm. `SummarizeChannel` không đổi luật; phần chờ và gửi lại nằm ở `MemoAiCalls`.
- **172, thứ tự gọi AI.** Trước: từng channel, từng phần. Nay: tối đa 3 lần cùng lúc, nên lỗi dừng ở một channel cũng cắt channel đang chạy song song. Bước gộp vẫn một lần, sau cùng.
- **175 D-6.** Trước: channel chung với tổ chức khác chọn được, có đánh dấu. Nay: chưa chọn được để tạo memo, tạm thời; server chặn.
- **Thứ tự chiến dịch.** 176b làm trước 173f, 174f, 175f. Không story `f` nào đổi nội dung vì việc này, trừ 175f phải cho thấy channel không chọn được.

## Quyết định thiết kế (orchestrator tự chốt theo quyền uỷ; user xác nhận cuối chiến dịch)
- **D-1 Ba lần gọi cùng lúc** (đề xuất là 2–3). Sau lần đầu bị bảo chờ thì phần còn lại chạy từng lần một: đã chạm giới hạn thì không đẩy tiếp.
- **D-2 Chờ tối đa 120 giây**, bằng mức chờ Slack. Tính cả 503 và 529 kèm `Retry-After`, không chỉ 429.
- **D-3 Đọc lùi 30 ngày, tối đa 200 thread mỗi channel**, là mức đã dùng khi đo. Phần đọc Slack có trần 30 phút; hết giờ thì channel chưa đọc ghi `timeout`.
- **D-4 Ngày cuối là hôm nay: lấy tin tới lúc đọc** (câu hỏi mở của lộ trình).
- **D-5 Key AI: key riêng của người dùng, chưa có thì key chung của app.** Chưa có công tắc bật tắt ở Cài đặt AI như worklog, vì danh sách công tắc đang khoá bởi e2e 115 và tool mới chỉ admin dùng. Khi cấp cho member (M4) thì chuyển `SLACK_CATCHUP_AI_FEATURE` vào `SHARED_KEY_FEATURES`.
- **D-6 Không hàng đợi, không chạy tiếp sau khi app tắt** (ADR-0073).
- **D-7 Huỷ thì bỏ hết nội dung**, chỉ giữ số đo gọi AI.
- **D-8 Slack không nói rõ channel có chung với bên ngoài hay không thì chặn**, lý do riêng `channel_sharing_unknown`. [Siết 2026-12-24] Chỉ `is_ext_shared = false` mới cho qua; thiếu cờ này thì không suy ra từ `is_shared` hay `is_org_shared`. Đánh đổi: Slack bỏ cờ thì tool dừng thay vì gửi nhầm. `slack-check` in `extUnknown` để biết trước workspace nào rơi vào ca này.
- **D-9 `slack-memo-trial` dùng cùng cách gọi AI** và in dòng `AI_STATS`, để thử gọi song song với gateway thật trước khi có màn hình.

advisor: bỏ qua lượt agent riêng (phiên này không mở subagent). Quyết định khó đảo ngược nhất là dạng bảng memo; chưa có memo thật nào trước 176f.

## Chưa kiểm được
Phiên này không gọi được gateway thật, chỉ gateway giả và Slack giả:
- Gateway công ty có chuyển `Retry-After` không. Không chuyển thì tool dừng như trước, không hỏng gì.
- Gateway có trả số token không, và số đó có đúng với `gpt-6-luna` không.
- Ba lần gọi cùng lúc có nhanh hơn không, và có chạm giới hạn không.

Cách kiểm: chạy `slack-memo-trial` như lần đo trước, gửi lại dòng `AI_STATS` và dòng cuối (chỉ có số).

## Ngoài phạm vi
- Màn hình (176f); đọc, liệt kê, xoá memo, link tin gốc (177); gỡ workspace (178).
- Streaming, batches, prompt caching: giữ quyết định ở spec 173.
- Cho phép channel chung với tổ chức khác: cần user quyết lại.

## Câu hỏi mở
- [ ] Channel chung với tổ chức khác: chặn hẳn hay sau này cho phép kèm điều kiện.
- [ ] Ba điểm ở "Chưa kiểm được".

## Kế hoạch implement
1. `packages/ai-core`: số giây chờ, số token vào.
2. Domain `memo-run.ts`, `memo-selection.ts`; application `memo-ai-calls.ts`, tóm song song (+ test).
3. Migration 0049, kho memo (+ test).
4. `create-memo.ts`, `memo-runs.ts` (+ test).
5. HTTP, composition root, vòng đời app, dữ liệu giả (+ test route, phân quyền, kiến trúc).
6. `slack-memo-trial` dùng `MemoAiCalls`.
7. Docs, ADR-0073.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-24 | Orchestrator (phiên duet) tự viết spec theo `.claude/agents/analyst.md`; quyền uỷ toàn bộ nên tự duyệt GATE 1. User chốt trước: thứ tự, ba đề xuất SDK, chặn channel chung với tổ chức khác |
| 2 Design | 2026-12-24 | Bỏ qua: phần `b` không có UI |
| 3 Khoá hành vi | 2026-12-24 | Bỏ qua: không e2e ở phần `b`, mọi AC khoá bằng unit |
| 4 Implement | 2026-12-24 | Orchestrator tự làm theo `.claude/agents/implementer.md` |
| 5 Verify | 2026-12-24 | Phiên duet không cài package. Tại chỗ: test của tool, route, phân quyền, vòng đời và `architecture.test.ts` chạy bằng Node với vitest tự viết ngoài repo; typecheck bằng `tsc` có sẵn; test cần `@anthropic-ai/sdk` chỉ chạy ở CI. Cổng chính là CI của PR #47 (typecheck, unit, e2e lock, e2e) |
| 6 Review | 2026-12-24 | Orchestrator tự đọc lại diff, không có agent review riêng. Test bắt được một lỗi: request đang xếp hàng lọt ra khi gateway vừa bảo chờ; đã sửa |
| 6b Có gì mới | 2026-12-24 | Để 176f soạn: người dùng chưa thấy gì, story 176 chưa ✅ |
| Bổ sung | 2026-12-24 | Rà lại phần backend, user đồng ý sửa ngay: AC-3 và D-8 siết lại, thêm `channel_sharing_unknown`. Lưu thêm chỗ của thread không có ý nào (spec 177 AC-7) |
