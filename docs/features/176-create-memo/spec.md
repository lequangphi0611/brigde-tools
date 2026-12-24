# 176 — Tạo memo chạy nền (176b, 176f)

- Trạng thái: done
- Tool: slack-catchup
- Context: catchup (tạo memo)
- Cần UI: có (176f)
- Phần: 176b (backend, API): AC-1 tới AC-12. 176f (nút tạo memo, tiến độ, huỷ, chạy lại): AC-13 tới AC-24; lộ trình `docs/product/tools/slack-catchup/roadmap.md`

## User story
Là người vừa nghỉ về, tôi muốn bấm tạo memo rồi làm việc khác trong lúc tool đọc Slack và tóm, để lúc quay lại có memo, hoặc biết chỗ nào thiếu và vì sao.

## Hành trình
1. Đã chọn channel và khoảng ngày (175), có thể thêm cách người khác gọi mình. Bấm tạo memo.
2. App kiểm AI, lựa chọn, token. Có gì sai thì nói ngay; chưa đọc tin nào.
3. Memo chạy nền: thấy đang đọc channel nào trên tổng số, đang tóm phần nào trên tổng số, đang gộp, hay đang chờ Slack hoặc gateway. Đóng trang cũng không dừng.
4. Muốn dừng thì huỷ; memo mới tạo được ngay.
5. Xong: memo đủ, hoặc thiếu một phần kèm lý do từng channel. App tắt giữa chừng thì memo thành gián đoạn; chạy lại bằng cùng lựa chọn.

**Bổ sung 176f.** Vai: người vừa nghỉ về, đang vội. Hiện là admin, sau này là member qua LAN (`docs/product/users.md` chưa có vai riêng cho tool này), nên màn không giả định người xem sửa được cấu hình của app.
- **Vào từ đâu:** sidebar "Slack Catchup" > "Chọn channel". Không có mục nav hay trang mới: nút tạo memo ở khung "Lựa chọn của bạn", memo ở **khung memo** phía trên hai cột.
- **Lần đầu:** mở trang là biết còn thiếu gì về AI, trước khi mất công chọn channel. Bấm "Tạo memo" thì hộp xác nhận nói nội dung nào sẽ gửi đi.
- **Trong lúc chạy:** thấy bước đang làm và số đếm; đóng tab hay sang tool khác thì memo vẫn chạy.
- **Biết đã xong:** khung memo đổi sang "xong", "thiếu một phần" hoặc "không tạo được", kèm lý do. Đọc nội dung là việc của 177f.
- **Khi lỗi:** mỗi lý do một câu và một lối đi; lựa chọn không mất; app không bao giờ tự chạy lại.
- **Dễ sai:** tưởng đóng tab là mất memo; bấm lại vì tưởng treo; tạo lại mà không biết tốn AI thêm lần nữa; tưởng memo "thiếu một phần" là đủ.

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

### Giao diện (176f)
Câu chữ chính xác do bước design chốt. "Câu riêng" = mỗi mã một câu tiếng Việt nói cách xử lý, không hiện mã thô. "Khung lựa chọn" là khung "Lựa chọn của bạn" của 175f; "khung memo" cho thấy memo mới nhất của người xem.

```gherkin
Scenario: AC-13 Khung memo
  Given tôi đã có memo, ở bất kỳ trạng thái nào
  When mở "Chọn channel"
  Then khung memo hiện trạng thái, khoảng ngày, từng channel kèm workspace và lúc bắt đầu theo giờ Việt Nam
  And vẫn hiện khi danh sách channel đang tải, tải lỗi, hoặc không workspace nào đọc được
  And chưa có memo nào thì không có khung này; memo của người khác không bao giờ hiện
  And không đọc được trạng thái memo: báo lỗi kèm "Thử lại", phần chọn channel vẫn dùng được

Scenario Outline: AC-14 AI chưa dùng được
  Given AI của tôi ở tình trạng <lý do>
  When mở "Chọn channel"
  Then trang nói ngay, chưa cần chọn gì: <câu phải nói> và <lối đi>; "Tạo memo" không bấm được, "Kiểm tra lựa chọn" vẫn dùng được
  And xử lý xong rồi quay lại trang hay cửa sổ: câu này mất, "Tạo memo" bấm được
  And link tới trang chỉ admin chỉ hiện với admin; người khác được bảo báo admin
  Examples:
    | lý do                                    | câu phải nói                                                       | lối đi                           |
    | key_not_set                              | chưa có key AI của bạn, app cũng không có key chung dùng được      | link "Key AI", hoặc báo admin    |
    | key_needs_reentry                        | key AI đã lưu không còn đọc được, cần nhập lại                     | link "Key AI"                    |
    | shared_key_off                           | key chung không dùng được cho tính năng này, cần key riêng         | link "Key AI", hoặc báo admin    |
    | base_url_not_set, base_url_needs_reentry | app chưa có địa chỉ AI dùng được, admin cần đặt lại                | admin: link "Cài đặt AI"         |
    | gateway_not_confirmed                    | admin chưa xác nhận địa chỉ AI được nhận nội dung Slack            | admin: link "Cài đặt Slack"      |
    | gateway_changed                          | địa chỉ AI đã đổi sau lần xác nhận, admin cần xác nhận lại         | admin: link "Cài đặt Slack"      |

Scenario: AC-15 Cách người khác gọi tôi
  Then khung lựa chọn có chỗ nhập không bắt buộc, tối đa 5 cách, mỗi cách 1–40 ký tự; nói rõ tin gắn @ và tên Slack của tôi đã tự nhận ra
  And bỏ khoảng trắng thừa, mục trống và mục trùng; quá 5 hoặc quá 40 ký tự: câu riêng ở đúng ô, không mở hộp xác nhận
  And được giữ và mất cùng lúc với lựa chọn (175 AC-19)

Scenario: AC-16 Biết rõ sẽ gửi gì trước khi gửi
  When bấm "Tạo memo" khi còn thiếu channel, thiếu ngày, hoặc ngày sai (175 AC-17)
  Then câu của 175 hiện ở đúng chỗ đó; không mở hộp, không gửi request nào
  When lựa chọn đủ
  Then hộp xác nhận nêu từng channel kèm workspace và nhãn riêng tư, khoảng ngày, cách gọi đã nhập
  And nói sẽ gửi tới AI của công ty mà admin đã xác nhận: chữ của tin và trả lời trong khoảng ngày, tin mở đầu của thread cũ có trả lời trong khoảng đó (tìm lùi 30 ngày), tên và mã Slack của người viết, tên, mã Slack và cách gọi của tôi
  And nói Bridge Tools không lưu tin gốc, và lần chạy này dùng key AI của tôi, chưa có thì dùng key chung
  And đóng hộp thì không request nào được gửi, lựa chọn còn nguyên
  And hộp hiện ở mọi lần tạo, kể cả chạy lại; trước khi xác nhận, AI chưa được gọi lần nào

Scenario: AC-17 Bắt đầu
  When xác nhận
  Then đúng một request tạo memo được gửi; hộp báo đang kiểm và có thể mất tới khoảng 20 giây; bấm liên tiếp không tạo thêm
  And nhận xong: hộp đóng, khung memo hiện memo đang chạy và nói đóng tab vẫn chạy; kết quả "Kiểm tra lựa chọn" cũ không còn; lựa chọn còn nguyên
  When đóng hộp trong lúc đang kiểm
  Then request bị cắt; nếu memo kịp được tạo thì khung memo hiện nó đang chạy, huỷ được

Scenario Outline: AC-18 Server chưa cho tạo
  When server từ chối vì <lý do>
  Then hộp đóng, <câu và chỗ hiện>; lựa chọn còn nguyên, bấm lại được khi điều kiện cho phép
  Examples:
    | lý do                                         | câu và chỗ hiện                                                                     |
    | selection_invalid                             | cùng câu, cùng chỗ như khi kiểm lựa chọn (175 AC-18)                                |
    | ai_unavailable                                | như AC-14                                                                           |
    | slack_check_failed, kết nối không dùng được   | nêu tên workspace, link "Kết nối Slack"                                              |
    | slack_check_failed, Slack tạm lỗi             | nêu tên workspace, thử lại sau (nêu số giây nếu có)                                 |
    | memo_running, memo của tôi ở tab khác         | khung memo hiện memo đang chạy                                                      |
    | memo_running, memo của người khác             | người khác đang tạo memo, mỗi lúc một memo, không có hàng đợi; không nêu tên ai     |
    | invalid_call_names                            | câu của AC-15 ở ô cách gọi                                                          |
    | mất mạng, 500, mã lạ                          | đọc lại memo mới nhất trước: đang chạy thì hiện nó, không báo lỗi; không thì câu lỗi chung |

Scenario: AC-19 Tiến độ
  Given memo đang chạy
  Then khung memo nói đúng một bước: đang đọc channel nào (tên, thứ mấy trên tổng số), đang tóm bao nhiêu phần trên tổng số, hoặc đang gộp
  And tổng số phần tăng dần lúc đầu nên không hiện phần trăm; không hứa thời gian còn lại
  And đang chờ slack hay gateway: nói bên nào bảo chờ và app tự chạy tiếp, không cần làm gì
  And tiến độ đổi mà không phải tải lại trang; "Tạo memo" không bấm được, có câu nói vì sao

Scenario: AC-20 Rời đi rồi quay lại
  Given memo đang chạy
  When sang trang khác, tải lại trang, hoặc đóng tab rồi mở lại
  Then khung memo hiện đúng bước đang chạy, hoặc kết quả nếu đã xong; không request tạo memo nào được gửi thêm
  And mất rồi có lại luồng đẩy: trạng thái được đọc lại

Scenario: AC-21 Huỷ
  When bấm "Huỷ memo"
  Then hỏi lại, nói: bỏ phần đã làm, token AI đã dùng không lấy lại được; không huỷ thì memo chạy tiếp
  When xác nhận huỷ
  Then khung memo báo đã huỷ, không gọi AI thêm, "Tạo memo" bấm được ngay
  And memo đã xong trước khi kịp huỷ: hiện kết quả, không báo lỗi; huỷ lỗi: câu lỗi, memo vẫn hiện đang chạy

Scenario Outline: AC-22 Kết thúc
  Given memo kết thúc ở <kết quả>
  Then khung memo hiện <phải nói>; không trạng thái nào khác "done" được trình bày như memo đủ
  Examples:
    | kết quả                                    | phải nói                                                                                |
    | done                                       | đã xong, memo đã được lưu                                                               |
    | done, chưa gọi AI lần nào                  | không có tin nào trong khoảng ngày, chưa gửi gì tới AI                                  |
    | partial                                    | có memo nhưng thiếu; lý do chung nếu có; từng channel không đọc được kèm câu riêng      |
    | partial, không lý do, mọi channel đọc được | vài phần tin AI chưa tóm được                                                           |
    | failed                                     | không tạo được, câu riêng theo lý do; không đọc được channel nào thì nêu từng channel   |
    | cancelled                                  | bạn đã huỷ, không có nội dung                                                           |
    | cancelled, workspace_removed               | dừng vì admin gỡ workspace; không nói bạn đã huỷ                                        |
    | interrupted                                | bị dừng giữa chừng, thường vì Bridge Tools tắt hoặc khởi động lại; chưa có memo; app không tự chạy lại |

Scenario: AC-23 Đã dùng AI bao nhiêu
  Given memo đã kết thúc và có số đo gọi AI
  Then hiện số lần gọi và số token vào, ra; số nào gateway không báo thì nói không có số, không hiện 0
  And interrupted hoặc failed vì internal: nói có thể đã tốn token mà app không ghi được, không nói là 0

Scenario: AC-24 Chạy lại
  Given memo partial, failed, cancelled hoặc interrupted
  When bấm "Chạy lại"
  Then hộp của AC-16 mở với channel, ngày và cách gọi của memo cũ, nói thêm: đọc và gửi lại từ đầu, tốn AI lần nữa; lựa chọn đang có khác thì sẽ bị thay
  When xác nhận
  Then lựa chọn được thay bằng của memo cũ rồi tạo memo mới như AC-17; bị từ chối thì theo AC-18 nên sửa được ngay tại khung lựa chọn
  And memo có channel thuộc workspace đã gỡ: hộp nói bỏ channel nào ra; không còn channel nào thì không có nút, nói cần chọn lại
  And memo done không có nút này
  And app khởi động lại, mở trang hay nối lại luồng đẩy: không bao giờ tự gửi request tạo memo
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
| AC-13, AC-15, AC-16, AC-17, AC-20, AC-21, AC-24 | e2e; unit web: chuẩn hoá cách gọi, dựng lựa chọn từ memo cũ | `e2e/specs/176-slack-create-memo.spec.ts`; `memo-run-logic.test.ts` của feature |
| AC-14 | e2e: `key_not_set`, `base_url_not_set`, `gateway_not_confirmed`, `gateway_changed`, sửa xong quay lại; unit web: các lý do còn lại, người không phải admin; unit server: `latest` trả đúng lý do, không gọi AI | như trên; `…/application/memo-runs.test.ts`, `apps/app/src/server/catchup-memos-api.test.ts` |
| AC-18 | e2e: `channel_not_member`, `slack_check_failed` cả hai loại, `memo_running` của người khác, mất mạng; unit web: mọi mã | như trên |
| AC-19 | e2e: đọc, tóm, chờ slack, chờ gateway; unit web: mọi bước, gồm gộp | như trên; `apps/app/web/src/shared/api/change-feed/topics.test.ts` |
| AC-22, AC-23 | e2e: đủ, không có tin, thiếu channel, `failed` vì key, đã huỷ, workspace bị gỡ, gián đoạn; unit web: mọi `reason`, mọi `read`, số token `null` | như trên |

`…` = `apps/app/src/tools/slack-catchup/contexts/catchup`.

## Hợp đồng API (cho 176f)
Tool `slack-catchup`, `Cache-Control: no-store`.

| Route | Mức | Thân | Trả |
|---|---|---|---|
| `GET /api/slack-catchup/memos/latest` | `read` | – | 200 `{ memo: MemoView \| null, busy: boolean, aiUnavailable: AiUnavailableReason \| null }`: memo mới nhất của người gọi; `busy` = đang chạy memo của người khác; `aiUnavailable` (**176f thêm**) = lý do AI của người gọi chưa dùng được, cùng tập mã với `ai_unavailable.reason` |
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
- Channel có `isExternal` khác `false` ở `GET …/channels`: cho thấy nhưng không cho chọn. `true`: "chung với tổ chức khác, không gửi tới AI"; `null`: "Slack không cho biết channel này có chung với tổ chức khác không, nên không gửi tới AI".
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
- Bảng `catchup_memo`, `catchup_memo_channel`, `catchup_memo_ai_call` (migration 0050). Không event.
- `packages/ai-core`: `AiCallFailure.retryAfterSec`, `AiUsage.inputTokens` (chỉ `anthropic-api`). Provider vẫn không tự gọi lại; dịch và worklog không đổi hành vi.
- ADR mới: ADR-0073 (chạy nền trong process). Bổ sung ADR-0071, ADR-0072.

## Tác động (176f)
### Backend
- **`latest` thêm `aiUnavailable`** = `MemoAiSource.unavailableFor(userId)`: chỉ đọc cấu hình, không gọi AI hay Slack, không tốn tiền; không lộ dấu vân hay base URL. Chỉ thêm trường. Ba chỗ `toEqual({ memo, busy })` ở `catchup-memos-api.test.ts` đổi theo.
- Không route, bảng, event, thuật ngữ hay ADR mới. AC-1 tới AC-12 giữ nguyên.

### Web
- **Feature mới** `apps/app/web/src/tools/slack-catchup/features/memo-run/`: `api.ts`, hook, copy, `memo-run-logic.ts` (thuần, có test), khung memo, câu báo AI, hộp xác nhận, hộp huỷ. Trang của 175f ghép vào qua `index.ts`.
- **Dữ liệu:** query `["slack-catchup", "memo-latest"]` **bật** (server chỉ đọc bộ nhớ và DB), tải lại khi quay lại cửa sổ. Thêm `"slack-catchup.memo": [["slack-catchup", "memo-latest"]]` vào `topics.ts`, và khoá này vào `REREAD_AFTER_IN_FLIGHT`: tín hiệu dồn dập, mất tín hiệu cuối là kẹt ở "đang chạy". Dự phòng khi còn `running` hoặc `busy`: `pollIntervalMs`, không tự viết nhịp riêng.
- **Danh sách channel** vẫn tắt tự tải (175 AC-20): tiến độ memo không làm app hỏi lại Slack.
- **Store lựa chọn (175f)** thêm cách gọi, và `isPrivate` của từng channel cho hộp xác nhận.
- **Tạo memo:** `POST` kèm `AbortSignal`, đóng hộp thì cắt. Có kết quả gì cũng tải lại `memo-latest`. Không thử lại tự động.
- **Kiểm trước ở web** (AC-16) chỉ để khỏi mở hộp vô ích: thiếu channel, ngày, khoảng ngày theo `limits`. Server vẫn là nơi quyết.
- **`slack_check_failed`** chia hai nhóm: phải xem lại kết nối (`token_rejected`, `scope_*`, `org_wide_token`, `workspace_mismatch`, `enterprise_*`) và tạm lỗi (`slack_unreachable`, `slack_error`, `slack_rate_limited`). Lý do chi tiết đã có ở trang Kết nối Slack, không chép lại.
- **"Chạy lại" cần danh sách channel đã tải xong**: lúc đang tải hay tải lỗi thì chưa bấm được, vì khung lựa chọn (nơi hiện lỗi) chưa có.
- **Bỏ** câu tạm `catchup-channels-no-memo` của 175f.
- `read` của channel là `null` tới khi memo kết thúc: lúc đang chạy chưa nói được channel nào lỗi.

### Ranh giới với 177f
- **176f kết thúc ở khung memo:** người dùng biết memo đã xong, thiếu hay hỏng, vì sao, và chạy lại được. Riêng 176f đã trả lời "có tạo được memo từ Slack thật không".
- Memo `done` hoặc `partial` có một câu tạm "chưa đọc được ở bản này, memo đã được lưu", testid riêng `catchup-memo-no-reader`, **không khoá bằng e2e**. 177f thay câu này bằng link "Đọc memo" tới `/slack-catchup/memos/:id`.
- E2e 176 khoá trạng thái, lý do và nút của mình; **không** khoá "khung chỉ có đúng những nút này". Nhờ vậy 177f thêm link mà không phải khoá lại 176.
- Danh sách memo cũ, xoá, độ phủ, thread bị bỏ qua, trang và mục nav mới: 177f. Khung memo chỉ biết memo mới nhất. Mục nav mới của 177f sẽ đổi mảng nav ở e2e 173, 174, 175.
- 178f: khung memo đã nói đúng câu cho `workspace_removed` (AC-22) và đã xử lý `workspaceRemoved` khi chạy lại (AC-24).

### E2E đã khoá phải sửa
- **Không có.** 176f không thêm mục nav, không đổi chữ hay testid của 173, 174, 175.
- Điều kiện ở e2e 175 (đang viết): không khoá câu tạm `catchup-channels-no-memo`, thứ tự hay kiểu nút trong khung lựa chọn, và không khẳng định cả trang chỉ có đúng một `alert` hay `status`: trang sẽ có thêm câu báo AI (AC-14) khi e2e 175 chưa đặt key.

### Dựng trạng thái trong e2e
Có sẵn: domain, workspace, kết nối, base URL, key, xác nhận gateway và gỡ workspace (`{ "confirmed": true }`) qua API thật; `setClock`; `setSlackChannels`, `failSlack` kèm `token` (175f); `dropPushConnections`; tài khoản admin thứ hai; `page.route` cho mất mạng và 500. Khoảng ngày có tin: 24 và 25/11/2026 ở `du-an-a`, `du-an-b`; `noi-bo-a` không có tin (ca "không có tin nào").

**Thiếu, phải thêm trước khi viết e2e** (`tools/slack-catchup/test-harness/routes.ts`, chỉ nhánh fake; ghi vào `docs/architecture/testing-harness.md`):

| Route | Để làm gì |
|---|---|
| `POST /__test__/slack-catchup/ai/hold`, `…/ai/release` | Treo mọi lần gọi AI kế tiếp tới khi thả hoặc bị cắt: giữ memo ở bước tóm để thử đóng tab, huỷ, memo của người khác, gỡ workspace |
| `POST /__test__/slack-catchup/ai/fail` `{ failures: { reason, retryAfterSec? }[] }` | Xếp lỗi cho lần gọi kế tiếp, lý do như `AiCallFailure`: `key_rejected` (failed), `rate_limited` kèm 120 giây (đang chờ gateway) |
| `GET /__test__/slack-catchup/ai` → `{ calls, callNames: string[] \| null }` | Chưa xác nhận thì `calls = 0`; mở lại trang không gọi thêm; cách gọi tới được AI |
| `POST /__test__/slack-catchup/slack/fail` thêm `channelId?` | Chỉ `conversations.history`, `conversations.replies` của channel đó nhận lỗi. Không có thì lỗi bị `users.conversations` và `auth.test` của bước kiểm ăn mất. Dùng cho channel lỗi và đang chờ Slack |
| `POST /__test__/slack-catchup/slack/hold` `{ channelId }`, `…/slack/release` | Treo việc đọc một channel: giữ memo ở "đang đọc channel 2 trên 2" |
| `POST /__test__/slack-catchup/memos/interrupted` `{ username?, from, to, channels: { workspaceId, channelId }[] }` | Ghi thẳng một hàng `running` không ai chạy, đúng cảnh app tắt đột ngột: đọc ra là `interrupted`. Không phải khởi động lại app fake |

Thân strict, sai thì 400 `invalid_body`. Hai loại hold phải nghe `signal`, nếu không thì huỷ không cắt được.

**`/__test__/reset` phải dừng memo đang chạy**, nếu không test sau nhận `memo_running`: gọi `MemoRuns.stopIn` cho từng workspace **trước** `clearAllTables` (sau đó danh sách workspace đã trống), rồi thả mọi hold, xoá lỗi và bộ đếm AI. Không thêm hàm chỉ dành cho test vào `MemoRuns`.

Hàm ở `e2e/support/harness.ts`: `holdCatchupAi`, `releaseCatchupAi`, `failCatchupAi`, `catchupAi`, `holdSlackChannel`, `releaseSlack`, `seedInterruptedMemo`; `failSlack` thêm `channelId`.

Lưu ý khi viết e2e:
- Chờ Slack và chờ gateway là chờ thật bằng đồng hồ máy: đặt 120 giây, kiểm câu "đang chờ", rồi huỷ (huỷ cắt được lần chờ). Đừng đợi hết.
- Kiểm `retryAfterSec` lớn hơn 120 ở unit, không ở e2e.
- `busy` cần hai tài khoản admin, mỗi người một kết nối Slack và một key dùng được.

### Docs sửa cùng code
- `docs/product/tools/slack-catchup/README.md`: dòng trạng thái, bảng "Màn hình", "Thư mục code", mục "Tạo memo (176)" (`aiUnavailable`).
- `apps/app/web/CLAUDE.md` (query `memo-latest`, store thêm cách gọi), `docs/architecture/testing-harness.md`, lộ trình đánh ✅.
- Spec 175, mục "Chỗ cho 176f": không cần sửa.

## UI (176f)
Canvas (riêng tư): https://claude.ai/artifact/BjRb78hztF89zYiWe7R3Wh. Lệch giữa canvas và mục này thì theo mục này. Canvas 175f giữ nguyên; khung, chữ, testid của 175f dùng lại y nguyên.

### Hiểu người dùng
- **Vai chính:** người vừa nghỉ về, đang vội. Hiện là admin, sau này là member qua LAN, nên không câu nào bảo người xem tự sửa cấu hình app, trừ khi họ là admin.
- **Vào từ đâu:** sidebar "Chọn channel"; hoặc quay lại sau khi đã bấm tạo rồi làm việc khác.
- **Việc chính:** chọn xong, bấm "Tạo memo", hiểu nhanh gửi gì cho ai, rồi đi làm việc khác. **Đã xong** khi khung "Memo gần nhất" đổi nhãn khỏi "Đang tạo".
- **Lần đầu, thiếu cấu hình:** câu báo AI ở đầu trang, trước khi mất công chọn. Chưa có memo thì không có khung memo.
- **Dễ sai:** tưởng đóng tab là mất; tưởng treo nên bấm lại; tưởng memo thiếu là đủ; nhầm memo cũ với lựa chọn vừa kiểm.
- **Quay lại được:** đóng hộp xác nhận thì chưa gửi gì. Đã gửi rồi thì huỷ được, nhưng tin đã gửi và token đã dùng không lấy lại được.
- **Giả định:** (1) mỗi kỳ nghỉ tạo một, hai memo; (2) người dùng hiểu "AI của công ty", "key AI", "token"; (3) đã xem kết quả một lần thì lần sau chỉ cần bản tóm.

### Khung trên canvas
| Khung | Nội dung |
|---|---|
| 1 | Lần đầu, chưa có key AI, chưa có memo |
| 2 | Đã chọn đủ, kiểm đạt, phía trên có memo cũ đã thu gọn |
| 3, 4 | Hộp xác nhận; đã bấm gửi, đang kiểm |
| 5, 6 | Đang đọc Slack; đang tóm, đang ghép, Slack bảo chờ, AI bảo chờ |
| 7 | Hỏi lại khi huỷ, theme tối |
| 8, 9 | Thiếu một phần: vừa xong; đã xem rồi nên thu gọn, theme tối |
| 10 | Tám kết quả khác, gồm "Chạy lại" chưa bấm được và không chạy lại được |
| 11 | Hộp chạy lại, có channel bị bỏ ra |
| 12 | AI chưa dùng được: sáu dáng, có bản cho người không phải admin |
| 13 | Chưa tạo được: kết nối Slack, Slack tạm lỗi, người khác đang tạo, lỗi chung, quá 5 cách gọi; memo của mình đang chạy |
| 14 | Không đọc được memo gần nhất, danh sách channel đang tải |
| 15, 16, 17, 18 | Hẹp 390px: đang chạy; hai nút ở thanh đáy; hộp xác nhận; khung mở, theme tối |

Các mã còn lại chỉ khác câu, nằm ở bảng copy.

### Trả lời ba điểm
1. **Hai nút ở màn 390px:** một hàng "Tạo memo" (`primary`) rồi "Kiểm tra lựa chọn" (`secondary`), vừa đủ chỗ nên thanh thu gọn không cao hơn 175f. Lý do khoá nút, nếu có, là một dòng ngay trên hai nút. "Xem và sửa" vẫn ở hàng tiêu đề.
2. **Câu kiểm đạt khi có memo cũ:** giữ nguyên câu 175. Khi có khung memo thì thêm một dòng ngay dưới, trong cùng khối: "Memo ở đầu trang là của lần tạo trước."
3. **Memo cũ không lấn việc chọn:** khung memo chỉ nằm trên cột trái nên không đẩy khung lựa chọn và nút "Tạo memo" xuống. Memo đã kết thúc mà người dùng đã xem một lần thì lần mở trang sau tự thu gọn: nhãn, khoảng ngày, lúc bắt đầu, một câu kết quả, các channel. Nhãn "Thiếu một phần" và câu "chưa đủ" **không bao giờ bị ẩn**.

### Bố cục
- **Lưới trang:** `.layout` đổi từ flex sang grid `minmax(0, 1fr) 340px`, hai hàng `auto 1fr`. Ô trái hàng 1 là `topCol` (câu báo AI, rồi khung memo hoặc lỗi đọc memo), hàng 2 là cột Channel. Khung lựa chọn ở cột phải, `grid-row: 1 / span 2`, `align-self: start`, vẫn `sticky`; công thức chiều cao của 175f giữ nguyên. Không có gì để hiện thì không vẽ `topCol`.
- **Khi chưa có khung lựa chọn** (đang tải, lỗi tải, không workspace nào): lưới vẫn giữ hai cột, để khung memo không đổi bề rộng lúc danh sách tải xong.
- **Dưới 1040px:** một cột theo thứ tự memo, Channel, thanh lựa chọn dính đáy. Lưới về flex, thanh đáy phải `align-self: stretch`.
- **Khung memo, đầy đủ:** viền `--border`, nền `--bg`. Thứ tự: tiêu đề + `StatusBadge` + nút "Thu gọn"; khoảng ngày và lúc bắt đầu; kết quả; channel; số lần gọi AI; hàng nút. Có channel lỗi thì mỗi channel một hàng: "Đã đọc" hoặc "Không đọc được" kèm lý do. Còn lại channel viết liền một dòng.
- **Khung memo, thu gọn:** nền `--surface-1`, không viền, tiêu đề `t-body-strong`; ẩn lý do từng channel, số lần gọi AI. Nút "Chạy lại" vẫn còn.
- **Đang chạy:** luôn đầy đủ, không có nút thu gọn. Một bước (chữ đậm) và một dòng số đếm. Không thanh tiến độ, phần trăm, vòng xoay hay thời gian.
- **Màu:** thiếu, bị dừng: `Notice` `warning`; không tạo được: `error`; đủ: chỉ nhãn `ok`, không khối màu; đã huỷ, không có tin: nhãn `neutral`.
- **Khung lựa chọn:** phần cách gọi ở thân khung, sau khoảng ngày, một ô chữ. Lỗi khi tạo ở cuối thân khung, đúng chỗ lỗi kiểm của 175f.
- **Hộp xác nhận:** `Dialog` `wide`. Đọc từ trên xuống theo mức cần: (1) tiêu đề và **một câu** nói gửi tin của mấy channel cho ai; (2) khối `--surface-1`: channel, khoảng ngày, cách gọi; (3) danh sách nội dung được gửi, `t-meta`, **luôn hiện**, không gập; (4) lưu gì, key nào. Hàng nút dính đáy hộp để luôn thấy khi nội dung dài.
- Ghép từ `Dialog`, `Notice`, `StatusBadge`, `Button`. Không component `shared/ui` mới, **không thiếu token**. `.sheet`, `.panels`, `.viewport`, `.openPhone`, `.stage` trong CSS của canvas chỉ để trình bày, không chép.

**Quy tắc thu gọn:** khung memo đã kết thúc hiện ra lúc trang đang được nhìn thấy thì ghi id memo vào `localStorage` (chỉ một con số, không tên channel). Mở trang mà id trùng thì bắt đầu ở dạng thu gọn. Trong cùng lần mở, khung không tự đổi dạng, chỉ đổi khi bấm nút. Không đọc hay ghi được `localStorage` thì luôn đầy đủ.

**Nút "Tạo memo" và "Chạy lại":**

| Tình huống | Tạo memo | Chạy lại |
|---|---|---|
| Bình thường; người khác đang tạo; không đọc được memo gần nhất; `latest` đang tải | bấm được | bấm được (khi có khung memo) |
| AI chưa dùng được | khoá, có câu | khoá, có câu |
| Memo của mình đang chạy | khoá, có câu | không có nút |
| Danh sách channel đang tải hoặc lỗi tải | chưa có khung lựa chọn (175) | khoá, có câu |
| Memo `done` | bấm được | không có nút |
| Mọi channel của memo thuộc workspace đã gỡ | bấm được | không có nút, có câu |

### Copy chính xác
{tên}: tên workspace. {channel}: tên có `#`, không có tên thì như 175. {kỳ}: `dd/MM/yyyy – dd/MM/yyyy ({n} ngày)`. Số có dấu chấm ngăn hàng nghìn. Bỏ câu tạm `catchup-channels-no-memo`.

#### AI chưa dùng được
Dòng cuối của mọi khối: "Bạn vẫn chọn channel và kiểm tra lựa chọn được."

| `data-reason` | Tiêu đề | Câu | Link |
|---|---|---|---|
| `key_not_set` | Cần có key AI để tạo memo | Bạn chưa có key AI, app cũng không có key chung dùng được. Thêm key của bạn, hoặc báo admin nếu bạn không có key. | Mở Key AI |
| `key_needs_reentry` | Cần nhập lại key AI | Bridge Tools không còn đọc được key AI đã lưu của bạn. Dán lại key để tạo memo. | Mở Key AI |
| `shared_key_off` | Cần có key AI của riêng bạn | Key chung của app không dùng được để tạo memo. Thêm key của bạn, hoặc báo admin nếu bạn không có key. | Mở Key AI |
| `base_url_not_set`, `base_url_needs_reentry`, admin | App chưa có địa chỉ AI dùng được | Cần đặt lại địa chỉ AI ở trang Cài đặt AI. | Mở Cài đặt AI |
| như trên, người khác | như trên | Admin cần đặt lại địa chỉ AI. Hãy báo admin. | không |
| `gateway_not_confirmed`, admin | Địa chỉ AI chưa được xác nhận | Cần admin xác nhận địa chỉ AI được nhận nội dung Slack. Xác nhận ở trang Cài đặt Slack. | Mở Cài đặt Slack |
| như trên, người khác | như trên | Admin cần xác nhận địa chỉ AI được nhận nội dung Slack. Hãy báo admin. | không |
| `gateway_changed`, admin | Địa chỉ AI đã đổi, cần xác nhận lại | Địa chỉ AI đã đổi sau lần admin xác nhận. Xác nhận lại ở trang Cài đặt Slack. | Mở Cài đặt Slack |
| như trên, người khác | như trên | Địa chỉ AI đã đổi sau lần admin xác nhận. Hãy báo admin xác nhận lại. | không |
| mã lạ | AI chưa dùng được | Hiện chưa tạo được memo. Hãy báo admin. | không |

#### Khung lựa chọn
| Chỗ | Copy |
|---|---|
| Nhãn ô cách gọi | Người khác hay gọi bạn là gì? |
| Gợi ý | Không bắt buộc. Tối đa 5 cách, cách nhau bằng dấu phẩy, vd. anh Nam, Nam-san. Tin gắn @ bạn hoặc có tên Slack của bạn thì đã tự nhận ra. |
| `too_many` | Bạn đang nhập {n} cách. Chỉ dùng được tối đa 5, bỏ bớt rồi thử lại. |
| `too_long` | “{20 ký tự đầu}…” dài quá 40 ký tự. Rút ngắn rồi thử lại. |
| `invalid_call_names` từ server | Có cách gọi không dùng được. Nhập tối đa 5 cách, mỗi cách không quá 40 ký tự. |
| Nút | Tạo memo |
| Khoá vì AI | Chưa tạo được memo, lý do ở đầu trang. |
| Khoá vì memo của mình | Đang có một memo chạy. Chờ xong, hoặc huỷ memo đó thì tạo được memo mới. |
| `busy`, chỉ báo | Người khác đang tạo memo. Mỗi lúc chỉ chạy được một memo. |
| Thêm vào khối kiểm đạt khi có khung memo | Memo ở đầu trang là của lần tạo trước. |

#### Hộp xác nhận
| Chỗ | Tạo mới | Chạy lại |
|---|---|---|
| Tiêu đề | Gửi tin Slack cho AI để tạo memo? | Gửi lại tin Slack cho AI để chạy lại memo? |
| Câu chính | Tin trong {n} channel dưới đây sẽ được gửi tới **AI của công ty**, ở địa chỉ mà admin đã xác nhận. | như bên |
| Khối thêm | không | Bridge Tools đọc và gửi lại từ đầu, tốn thêm một lượt dùng AI. |
| Lựa chọn đang có khác memo cũ | không | Lựa chọn đang có trên trang sẽ được thay bằng lựa chọn của memo này. |
| Có channel thuộc workspace đã gỡ | không | Bỏ ra vì workspace đã bị gỡ: {channel} · {tên}. (nhiều cái nối bằng ", ") |
| Nhãn khối | Channel; Khoảng ngày; Cách gọi bạn (chỉ khi có nhập) | như bên |
| Dòng channel | {channel} · {tên}, nhãn "Riêng tư" | như bên |
| Tiêu đề danh sách | Nội dung được gửi | như bên |
| Danh sách | Chữ của mọi tin và trả lời trong khoảng ngày trên. / Tin mở đầu của thread cũ, nếu có người trả lời trong khoảng ngày trên (tìm lùi 30 ngày). / Tên và mã Slack của người viết. / Tên, mã Slack và cách gọi của bạn. (không nhập cách gọi: Tên và mã Slack của bạn.) | như bên |
| Cuối | Bridge Tools không lưu tin gốc. Lần chạy này dùng key AI của bạn; bạn chưa có key thì dùng key chung của app. | như bên |
| Nút | Gửi và tạo memo / Quay lại | Gửi và chạy lại / Quay lại |
| Đang gửi | nút Đang kiểm tra… / Đang kiểm tra lựa chọn và kết nối Slack, có thể mất tới khoảng 20 giây. Chưa đọc tin nào. | như bên |

#### Chưa tạo được
| Lý do | Chỗ | Câu |
|---|---|---|
| `selection_invalid` | như 175 | đúng câu của 175 |
| `ai_unavailable` | đầu trang | bảng "AI chưa dùng được" |
| `slack_check_failed`, `data-kind="connection"` | cuối thân khung | **{tên}**, nhãn "Chưa tạo được memo" / Kết nối Slack ở workspace này không dùng được. Mở trang Kết nối Slack, bấm “Kiểm tra lại” để xem lý do. / link **Kết nối Slack** |
| `slack_rate_limited`, có số | như trên, `data-kind="temporary"` | Slack đang giới hạn số lần gọi. Chờ {n} giây rồi bấm “Tạo memo” lại. |
| `slack_rate_limited`, `null` | như trên | Slack đang giới hạn số lần gọi. Chờ một lát rồi bấm “Tạo memo” lại. |
| `slack_unreachable` | như trên | Bridge Tools chưa gọi được tới Slack. Thử lại sau ít phút; vẫn lỗi thì báo admin. |
| `slack_error`, mã kiểm lạ | như trên | Slack trả về lỗi. Chờ ít phút rồi bấm “Tạo memo” lại. |
| `memo_running`, của mình | khung memo | hiện memo đang chạy, không câu lỗi |
| `memo_running`, của người khác | cuối thân khung | Chưa tạo được: người khác đang tạo memo. Mỗi lúc chỉ chạy được một memo và Bridge Tools không xếp hàng chờ. Bấm lại sau ít phút. |
| `memo_running`, đọc lại thấy `busy=false` và không có memo của mình đang chạy | cuối thân khung | Đang có một yêu cầu tạo memo khác của bạn. Đợi ít phút rồi thử lại. |
| `failed` (mạng, 500, `invalid_input`, mã lạ) | cuối thân khung | Không tạo được memo. Lựa chọn của bạn vẫn còn; thử lại, vẫn lỗi thì báo admin. |

Đang hiện câu lỗi `memo_running` thì ẩn câu `busy` ở đáy khung.

#### Khung memo
| Chỗ | Copy |
|---|---|
| Tiêu đề | Memo gần nhất |
| Dòng phụ | {kỳ} · Bắt đầu lúc {HH:mm} ngày {dd/MM/yyyy} (giờ Việt Nam) |
| Nút | Xem chi tiết / Thu gọn; Huỷ memo; Chạy lại |
| Không đọc được | **Không xem được memo gần nhất** / Bạn vẫn chọn channel được. Thử lại; vẫn lỗi thì báo admin. / nút **Thử lại** |
| Chạy lại khoá, danh sách đang tải | Chờ tải xong danh sách channel. |
| Chạy lại khoá, danh sách lỗi | Cần tải được danh sách channel trước. |
| Chạy lại khoá, AI chưa dùng được | Xử lý phần AI ở trên trước. |
| Không chạy lại được | Mọi channel của memo này thuộc workspace đã bị gỡ nên không chạy lại được. Chọn channel khác để tạo memo mới. |
| Câu tạm (177f bỏ, **không khoá e2e**), chỉ khi `done` có gọi AI hoặc `partial` | Bản này chưa mở được memo để đọc. |

**Đang chạy**, nhãn "Đang tạo":

| `data-step` | Bước | Số đếm |
|---|---|---|
| `reading` | Bước 1/3: Đọc Slack | Đang đọc {channel} · {tên}, channel thứ {done + 1} trên {total}. |
| `summarizing` | Bước 2/3: Tóm tin bằng AI | Đã tóm {done} trên {total} phần. Số phần có thể còn tăng. |
| `merging` | Bước 3/3: Ghép thành memo | Đang ghép các phần đã tóm thành một memo. |

Chờ Slack: "Slack đang bảo chờ. Bridge Tools tự chạy tiếp, bạn không cần làm gì." Chờ AI (`gateway`): "AI đang bận và bảo chờ. Bridge Tools tự chạy tiếp, bạn không cần làm gì." Luôn có: "Đóng tab hay sang trang khác thì memo vẫn chạy. Quay lại trang này để xem kết quả."

**Kết thúc:**

| Trạng thái | Nhãn | Câu đầy đủ | Câu thu gọn |
|---|---|---|---|
| `done` | Đã xong | Memo đã tạo xong và được lưu. | như bên |
| `done`, `ai.calls = 0` | Không có tin | Không có tin nào có chữ trong khoảng ngày này. Bridge Tools chưa gửi gì tới AI. | Không có tin nào có chữ trong khoảng ngày này. |
| `partial` | Thiếu một phần | **Memo này chưa đủ** / các dòng ở dưới | Memo này chưa đủ: không đọc được {k} trên {n} channel. Không thiếu channel: Memo này chưa đủ: AI chưa tóm hết tin. `too_large`: Memo này chưa đủ: chưa ghép được các ý. |
| `failed` | Không tạo được | **Không có memo** / câu theo `reason` | Không tạo được memo. |
| `cancelled` | Đã huỷ | Bạn đã huỷ memo này. Không có nội dung nào được giữ lại. | Bạn đã huỷ memo này. |
| `cancelled`, `workspace_removed` | Đã dừng | Memo dừng vì admin đã gỡ một workspace trong memo này. Không có nội dung nào được giữ lại. | Memo dừng vì admin đã gỡ một workspace. |
| `interrupted` | Bị dừng giữa chừng | **Chưa có memo** / Memo bị dừng giữa chừng, thường vì Bridge Tools tắt hoặc khởi động lại. App không tự chạy lại; cần thì bấm “Chạy lại”. (không có nút thì bỏ "; cần thì bấm “Chạy lại”") | Chưa có memo: bị dừng giữa chừng. |

`partial`, thêm lần lượt những dòng đúng:
1. Có channel `read` khác `ok`: "Không đọc được {k} trên {n} channel. Memo không có tin nào của các channel đó."
2. Có `reason`: câu theo `reason`, rồi "Phần tin còn lại chưa được tóm." với mọi mã trừ `too_large` và các mã chỉ xảy ra khi ghép (xem dưới).
3. Không có cả hai: "Đọc được mọi channel, nhưng có vài phần tin AI chưa tóm được."

API không cho biết `timeout`, `unreachable`, `bad_output`, `failed` xảy ra lúc tóm hay lúc ghép: với bốn mã này dùng "Memo có thể thiếu ý hoặc chưa được ghép gọn." thay cho "Phần tin còn lại chưa được tóm."

**Câu theo `reason`** (`partial`, `failed`):

| `reason` | Câu | Link |
|---|---|---|
| `no_channel_read` | Không đọc được channel nào. Bridge Tools chưa gửi gì tới AI. | theo từng channel |
| `summary_failed` | AI không tóm được phần tin nào. Thử chạy lại; vẫn lỗi thì báo admin. | |
| `too_large` | Có quá nhiều ý nên chưa ghép được thành một memo gọn. Các ý đã tóm vẫn được lưu. Muốn gọn hơn thì tạo memo mới với ít channel hoặc ít ngày hơn. | |
| `internal` | Bridge Tools gặp lỗi khi tạo memo. Thử chạy lại; vẫn lỗi thì báo admin. | |
| `key_rejected` | AI không nhận key: key sai hoặc đã bị thu hồi. Kiểm tra key ở trang Key AI; nếu dùng key chung thì báo admin. | Mở Key AI |
| `access_denied` | Key AI này không được phép dùng model đang đặt. Kiểm tra ở trang Key AI; nếu dùng key chung thì báo admin. | Mở Key AI |
| `rate_limited` | AI đang giới hạn số lần gọi, hoặc key đã hết hạn mức. Chờ một lúc rồi chạy lại; vẫn vậy thì báo admin. | |
| `timeout` | AI trả lời quá lâu nên Bridge Tools đã dừng chờ. Chạy lại sau ít phút. | |
| `unreachable` | Bridge Tools không gọi được tới AI. Chạy lại sau ít phút; vẫn lỗi thì báo admin. | |
| `bad_output` | AI trả lời sai dạng nên không dùng được. Thử chạy lại; vẫn lỗi thì báo admin. | |
| `failed` | AI trả về lỗi. Chạy lại sau ít phút; vẫn lỗi thì báo admin. | |
| `key_not_set` | Trong lúc tạo memo, Bridge Tools không còn key AI để dùng. | Mở Key AI |
| `key_needs_reentry` | Trong lúc tạo memo, Bridge Tools không đọc được key AI đã lưu của bạn nữa. | Mở Key AI |
| `shared_key_off` | Trong lúc tạo memo, key chung của app không còn dùng được cho việc này. | Mở Key AI |
| `base_url_not_set`, `base_url_needs_reentry` | Trong lúc tạo memo, app không còn địa chỉ AI dùng được. Admin cần đặt lại. | |
| `gateway_not_confirmed`, `gateway_changed` | Trong lúc tạo memo, địa chỉ AI không còn khớp với địa chỉ admin đã xác nhận, nên Bridge Tools ngừng gửi tin. Admin cần xác nhận lại. | |
| mã lạ | Không rõ vì sao. Thử chạy lại; vẫn lỗi thì báo admin. | |

**Channel không đọc được:**

| `data-read` | Câu |
|---|---|
| `not_connected` | Chưa kết nối Slack ở “{tên}”. + link **Kết nối Slack** |
| `needs_reentry` | Kết nối Slack ở “{tên}” không còn dùng được, cần dán lại token. + link **Kết nối Slack** |
| `workspace_not_found` | Workspace “{tên}” không còn trong danh sách được phép. |
| `slack_unreachable` | Bridge Tools không gọi được tới Slack. |
| `slack_error` | Slack trả về lỗi khi đọc channel này. |
| `slack_rate_limited` | Slack giới hạn số lần đọc nên Bridge Tools đã dừng đọc channel này. |
| `timeout` | Hết thời gian đọc Slack (tối đa 30 phút cho cả memo) nên channel này chưa đọc xong. |
| `too_many_messages` | Channel có quá nhiều tin trong khoảng ngày này. Chọn khoảng ngày ngắn hơn rồi tạo memo mới. |
| mã lạ | Không đọc được channel này. |

`read` là `null` (đã huỷ, bị dừng, lỗi `internal`): không ghi "Đã đọc" hay "Không đọc được", chỉ viết tên channel.

**Đã dùng AI bao nhiêu:**

| Khi nào | Câu |
|---|---|
| Có cả hai số | Đã gọi AI {n} lần. AI báo đã dùng {vào} token vào và {ra} token ra. |
| Thiếu một số | Đã gọi AI {n} lần. AI báo đã dùng {vào} token vào, không báo số token ra. (hoặc ngược lại) |
| Thiếu cả hai | Đã gọi AI {n} lần. AI không báo số token. |
| Thêm khi trạng thái khác `done` và có ít nhất một số | Lần gọi bị lỗi có thể chưa có trong số này. |
| `calls = 0`, trạng thái `partial`, `failed` hoặc `cancelled` | Chưa gọi AI lần nào. (bỏ khi câu trên đã nói "chưa gửi gì tới AI") |
| `interrupted`, `failed` vì `internal` | Có thể đã tốn token AI mà Bridge Tools không ghi lại được. |

#### Hộp huỷ
**Huỷ memo đang tạo?** / Phần đã làm sẽ bị bỏ. Token AI đã dùng không lấy lại được. Không huỷ thì memo cứ chạy tiếp. / nút **Huỷ memo** (đang gửi: Đang huỷ…), **Để memo chạy tiếp**. Lỗi: "Không huỷ được, memo vẫn đang chạy. Thử lại; vẫn lỗi thì báo admin."

### data-testid và data-*
Đều là đề xuất, trừ `catchup-memo-no-reader` do spec đặt.
- **AI:** `catchup-ai-unavailable` (`data-reason`), `catchup-ai-link`
- **Khung memo:** `catchup-memo` (`data-status`, `data-reason`, `data-compact` = `true` | `false`), `catchup-memo-status`, `catchup-memo-range`, `catchup-memo-started`, `catchup-memo-toggle`, `catchup-memo-summary` (chỉ khi thu gọn), `catchup-memo-result` (chỉ khi đầy đủ), `catchup-memo-channel` (`data-workspace-id`, `data-channel-id`, `data-read` khi khác `null`), `catchup-memo-channel-problem`, `catchup-memo-connect`, `catchup-memo-ai-link`, `catchup-memo-usage`, `catchup-memo-no-reader`
- **Đang chạy:** `catchup-memo-step` (`data-step`), `catchup-memo-progress`, `catchup-memo-waiting` (`data-waiting` = `slack` | `gateway`), `catchup-memo-keeps-running`, `catchup-memo-cancel`
- **Chạy lại:** `catchup-memo-rerun`, `catchup-memo-rerun-blocked` (`data-reason` = `channels_loading` | `channels_error` | `ai`), `catchup-memo-rerun-impossible`
- **Lỗi đọc memo:** `catchup-memo-error`, `catchup-memo-retry`
- **Khung lựa chọn:** `catchup-call-names`, `catchup-call-names-input`, `catchup-call-names-error` (`data-error` = `too_many` | `too_long` | `invalid_call_names`), `catchup-create`, `catchup-create-blocked` (`data-reason` = `ai` | `running`), `catchup-create-busy`, `catchup-create-error` (`data-error` = `slack_check_failed` | `memo_running` | `failed`; `data-kind`), `catchup-create-connect`, `catchup-check-ok-older-memo`
- **Hộp xác nhận:** `catchup-confirm` (`data-mode` = `new` | `rerun`), `catchup-confirm-channels`, `catchup-confirm-channel`, `catchup-confirm-range`, `catchup-confirm-call-names`, `catchup-confirm-content`, `catchup-confirm-notes`, `catchup-confirm-rerun`, `catchup-confirm-replaces`, `catchup-confirm-removed`, `catchup-confirm-pending`, `catchup-confirm-submit`, `catchup-confirm-close`
- **Hộp huỷ:** `catchup-cancel-dialog`, `catchup-cancel-confirm`, `catchup-cancel-close`, `catchup-cancel-error`

Lỗi `selection_invalid` dùng đúng testid của 175. E2e muốn đọc lý do sau khi mở lại trang thì bấm `catchup-memo-toggle` trước. Mã chỉ nằm trong `data-*`.

### Focus và a11y
- `h2` "Memo gần nhất" (`tabIndex={-1}`), đứng trước "Channel" trong DOM. Khung là `section` có `aria-labelledby`.
- **Cách gọi:** ô `input type="text"`; tách theo `,`, `，`, `、`. Đổi lựa chọn hay sửa ô thì câu lỗi mất, như ô ngày. Chạy lại thì điền các cách gọi cũ, nối bằng ", ". Đổi cách gọi **không** xoá kết quả kiểm lựa chọn: bước kiểm không xét cách gọi.
- **Bấm "Tạo memo" khi còn thiếu:** dùng đúng luật focus của nút kiểm (175); lỗi cách gọi thì về ô cách gọi. Màn hẹp: mở khung trước. Nhiều lỗi cùng lúc: hiện hết, focus chỗ đầu tiên theo thứ tự channel, ngày, cách gọi.
- **Hộp xác nhận:** focus ban đầu ở "Quay lại"; Escape bằng "Quay lại", kể cả khi đang kiểm (cắt request). Đóng thì focus về nút đã mở hộp. Bấm nút gửi thì focus sang vùng câu chờ (`role="status"`, `tabIndex={-1}`), không sang nút, để Enter giữ hay bấm đúp không đóng hộp. `aria-describedby` trỏ câu chính. Đang kiểm: `aria-busy`, câu chờ trong `role="status"`.
- **Tạo được:** đóng hộp, màn hẹp thu gọn khung lựa chọn, cuộn tới khung memo, focus `h2` của khung.
- **Bị từ chối:** đóng hộp, cuộn tới câu lỗi (`role="alert"`). Focus: lỗi lựa chọn theo 175, lỗi cách gọi về ô đó, AI về `catchup-ai-link` (không có link thì tiêu đề khối), còn lại về "Tạo memo". Chạy lại bị từ chối cũng vậy, vì lựa chọn đã đổ vào khung.
- **Hộp huỷ:** focus ban đầu ở "Để memo chạy tiếp". Đang gửi thì không đóng được; huỷ lỗi thì focus về "Để memo chạy tiếp". Memo kết thúc khi hộp đang mở: hộp tự đóng, focus `h2` của khung.
- **Đọc tự động:** chỉ tên bước, câu chờ và kết quả cuối nằm trong `role="status"`; số đếm thì không, vì đổi liên tục. Tín hiệu đẩy không bao giờ chuyển focus, trừ khi phần tử đang có focus biến mất (nút "Huỷ memo"): về `h2` của khung.
- Nút khoá dùng `disabled` và `aria-describedby` tới câu lý do. Nút thu gọn có `aria-expanded`, `aria-controls`.

### Chỗ cho 177f
Link "Đọc memo" đứng đầu hàng nút của khung memo, **có ở cả dạng thu gọn**, thay câu tạm `catchup-memo-no-reader`. Trong `partial`, link đứng sau câu "Memo này chưa đủ".

### Cần kiểm khi implement
- Thẻ "Có bản mới" (góc dưới bên trái) không được che hai nút ở thanh đáy, như lưu ý của 175f.
- Hàng nút dính đáy trong `Dialog` khi màn thấp (chiều cao khoảng 600px, 5 channel).
- Tương phản và font thật trên Windows; canvas chụp bằng font thay thế và trình duyệt tiếng Anh.

### Lệch, làm rõ, thêm ngoài AC
| # | Nội dung | Khuyến nghị |
|---|---|---|
| 1 | Khung memo và câu báo AI nằm trên **cột trái**, không phải trên cả hai cột như phần đầu mục "Giao diện (176f)" và "Chỗ cho 176f" của 175 | Nhận: trải cả hai cột thì đẩy nút "Tạo memo" xuống dưới mép màn hình laptop. Màn hẹp vẫn nằm trên cùng |
| 2 | Memo đã xem một lần thì lần mở sau thu gọn: lý do từng channel (AC-22) và số token (AC-23) cần thêm một lần bấm "Xem chi tiết". Lưu id memo đã xem ở `localStorage` | Nhận: đây là cách khung cũ không lấn việc chọn. Lần đầu thấy kết quả luôn hiện đủ. Phương án loại: thu gọn theo số giờ, vì phụ thuộc đồng hồ máy và khó giữ ổn định trong e2e |
| 3 | Câu kiểm đạt của 175 giữ nguyên, thêm dòng "Memo ở đầu trang là của lần tạo trước." khi có khung memo | Nhận: e2e 175 kiểm bằng chứa chuỗi nên không phải khoá lại |
| 4 | Cách gọi là **một** ô, cách nhau bằng dấu phẩy, không phải năm ô; "đúng ô" của AC-15 là ô này, câu lỗi nêu cách gọi bị sai | Nhận: nhanh hơn và khung không cao thêm. Đánh đổi: cách gọi không chứa được dấu phẩy |
| 5 | "Chạy lại" cũng khoá khi AI chưa dùng được | Nhận: AC-14 chỉ nói "Tạo memo", nhưng chạy lại lúc đó chắc chắn bị từ chối |
| 6 | Hiện "Bước 1/3" cạnh tên bước | Nhận: cho biết còn mấy bước, không phải phần trăm hay thời gian. Code chạy ba bước này lần lượt |
| 7 | Số token ghi là "AI báo đã dùng", và khi memo không đủ thì thêm "Lần gọi bị lỗi có thể chưa có trong số này" | Nhận: server cộng bỏ qua các lần gọi không có số, nên tổng có thể thấp hơn thật |
| 8 | Trên màn không có chữ "gateway": AC-19, AC-23 nói gateway thì màn nói "AI" | Nhận. Chữ "token" giữ ở câu số đo và hộp huỷ vì AC-21, AC-23 yêu cầu |
| 9 | `partial` với `timeout`, `unreachable`, `bad_output`, `failed`: câu nói "có thể thiếu ý hoặc chưa được ghép gọn" | Nhận: API không cho biết lỗi ở lúc tóm hay lúc ghép; nói chắc một bên thì có lúc sai |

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

176f:
- **D-10 Không trang mới, không mục nav mới.** Tạo và theo dõi ở cùng trang chọn channel. 177f mới có trang memo.
- **D-11 176f dừng ở "biết kết quả", 177f mới "đọc được".** Không làm bản đọc tạm: phải bỏ đi, và hiện chữ AI mà thiếu link gốc với độ phủ thì trái cách kiểm của vision. Hai mục cùng một PR nên người dùng không gặp bản chỉ có 176f.
- **D-12 Báo thiếu AI ngay khi mở trang** bằng `aiUnavailable` ở `latest`, thay vì đợi `POST`: dùng thử 173 thấy không ai nhắc chuyện key. Phương án loại: web tự ghép từ API Key AI và API cấu hình, vì người không phải admin không đọc được API cấu hình.
- **D-13 Hộp xác nhận ở mọi lần tạo**, không có "đừng hỏi lại": mỗi kỳ nghỉ một lần, và đây là lúc nội dung channel riêng tư rời khỏi Slack. Hộp cũng chặn đổi lựa chọn giữa lúc đang gửi.
- **D-14 Không tự chạy lại trong mọi trường hợp**, kể cả gián đoạn hay lỗi tạm: mỗi lần chạy là tốn token. Lần gửi lại duy nhất là của từng request khi gateway bảo chờ (176b).
- **D-15 "Chạy lại" đổ memo cũ vào khung lựa chọn rồi tạo**, không gửi ngầm: bị từ chối vì một channel thì bỏ channel đó và tạo tiếp được. Đánh đổi: mất lựa chọn đang có, nên hộp nói trước.
- **D-16 Memo `partial` chạy lại là làm lại cả memo**: API không có chạy riêng phần thiếu. Memo cũ vẫn giữ.
- **D-17 Huỷ phải hỏi lại**: bấm nhầm là mất phần đã tốn tiền.
- **D-18 `busy` chỉ báo, không khoá nút**: người khác xong thì không có tín hiệu cho mình, khoá theo số cũ sẽ kẹt nút. Memo của chính mình thì khoá, vì có tín hiệu.
- **D-19 Channel lỗi chỉ báo khi memo kết thúc.** Muốn báo ngay thì phải đổi API tiến độ; memo vẫn ra với các channel còn lại nên chưa cần.
- **D-20 Hiện số token, không quy ra tiền**: app không biết giá của gateway.
- **D-21 Không báo ngoài trang khi memo xong** (toast Windows, huy hiệu nav): toast hiện trên máy chạy app, sai người khi dùng qua LAN. Xem lại sau cổng dùng thật.

advisor: bỏ qua lượt agent riêng (phiên này không mở subagent). Quyết định khó đảo ngược nhất là dạng bảng memo; chưa có memo thật nào trước 176f.
advisor (176f): bỏ qua, chỉ thêm giao diện và một trường đọc, đảo lại được; không gửi dữ liệu tới nơi mới.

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
- (176f) Đọc memo, danh sách và xoá memo (177f); hàng đợi; ước lượng thời gian hay chi phí trước khi chạy; báo khi memo xong ở ngoài trang; mở tool cho member (M4).

## Câu hỏi mở
- [ ] Channel chung với tổ chức khác: chặn hẳn hay sau này cho phép kèm điều kiện.
- [ ] Ba điểm ở "Chưa kiểm được".
- [ ] (176f, không chặn) Memo xong có cần báo ở ngoài trang không, và bằng cách nào khi người dùng vào qua LAN (D-21). Hỏi user ở cổng dùng thật.
- [ ] (176f, không chặn) Có cần trần số token hay số lần tạo memo khi nhiều người dùng chung key của app không. Hiện chỉ admin dùng; quyết trước khi cấp cho member (M4).

## Kế hoạch implement
1. `packages/ai-core`: số giây chờ, số token vào.
2. Domain `memo-run.ts`, `memo-selection.ts`; application `memo-ai-calls.ts`, tóm song song (+ test).
3. Migration 0050, kho memo (+ test).
4. `create-memo.ts`, `memo-runs.ts` (+ test).
5. HTTP, composition root, vòng đời app, dữ liệu giả (+ test route, phân quyền, kiến trúc).
6. `slack-memo-trial` dùng `MemoAiCalls`.
7. Docs, ADR-0073.

**176f:** làm sau khi 175f xong. Các phần harness ở "Dựng trạng thái trong e2e" (gồm `/reset` dừng memo) làm trước, cùng bước viết e2e (GATE 3), kèm unit của `routes.test.ts` và `fake-slack-gateway.test.ts`.
1. Application, HTTP: `latest` trả `aiUnavailable` (AC-14) + unit đổi trước.
2. `api.ts`, `memo-run-logic.ts`: đọc response, mã → câu và lối đi, trạng thái → phần hiện, cách gọi, memo cũ → lựa chọn (+ test).
3. Chủ đề đẩy, query `memo-latest`; khung memo chỉ đọc: tiến độ, kết quả, số token (AC-13, AC-19, AC-20, AC-22, AC-23) + unit `topics.test.ts`.
4. Câu báo AI (AC-14); ô cách gọi, store (AC-15).
5. Nút "Tạo memo", hộp xác nhận, gửi, các lý do từ chối (AC-16 tới AC-18); bỏ câu tạm của 175f.
6. Huỷ, chạy lại (AC-21, AC-24).
7. Docs theo mục "Docs sửa cùng code"; Có gì mới (`audience: "admin"`), gộp với 177f nếu cùng đợt.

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
| 176f-1 Phân tích | 2026-12-24 | Analyst bổ sung AC-13 tới AC-24, D-10 tới D-21. API thêm một trường `aiUnavailable` ở `latest`; AC 176b không đổi. Không e2e đã khoá nào phải sửa. Harness thiếu: điều khiển AI giả, treo và làm lỗi Slack theo channel, gieo memo gián đoạn, `/reset` dừng memo. Không có câu hỏi chặn |
| 176f GATE 1 | 2026-12-24 | Orchestrator duyệt AC-13 tới AC-24, D-10 tới D-21 theo quyền user cấp. Kế: design |
| 176f-2 Design, GATE 2 | 2026-12-24 | Canvas 18 khung ở mục UI. Orchestrator duyệt theo quyền user cấp, nhận cả 9 chỗ lệch; mục UI thắng khi khác chữ AC. Kế: xong 175f thì viết e2e cùng harness |
| 176f-3 Khoá hành vi, GATE 3 | 2026-12-24 | `e2e/specs/176-slack-create-memo.spec.ts` 67 test, orchestrator tự chạy: đỏ cả 67 vì chưa có giao diện. Khoá theo quyền user cấp. Harness: điều khiển AI giả, treo Slack theo channel, gieo memo gián đoạn, `/reset` dừng memo |
| 176f-4 Implement | 2026-12-24 | `features/memo-run`, `latest` trả `aiUnavailable`; nhãn dùng chung ở `tools/slack-catchup/shared/`. Mất câu trả lời của `POST` mà đọc lại thấy memo mới đã xong thì coi như đã tạo, để không xui bấm tạo lần nữa |
| 176f-6 Review | 2026-12-24 | Không must-fix. Sửa: giữ hoặc bấm đúp Enter ở "Gửi" tự cắt request; bốn nit (kẹt "đang tạo", id memo so bằng lớn hơn, câu "người khác đang tạo" sai khi là chính mình, focus khi huỷ lỗi) + unit. Phát hiện ở backend có sẵn: tin không có chữ (thẻ của bot, file, ảnh) bị bỏ qua mà không báo, channel chỉ có loại này hiện "không có tin nào"; câu đổi thành "không có tin nào có chữ", số đếm làm ở 177 AC-22 |
| 176f-5 Verify | 2026-12-24 | Chạy trên bản sao riêng của commit 176f: 1358/1360 e2e, 9033 unit; typecheck đỏ một chỗ ở test (`memo-runs.test.ts`), đã sửa. Hai ca đỏ ngoài story: 006b AC-A2, 159 AC-2, chạy lại 15/15 xanh mỗi ca; máy lúc đó chạy sáu trình duyệt. Sau sửa review: typecheck xanh, vitest liên quan 2161, e2e 176 67/67. Orchestrator tự thử giữ và bấm đúp Enter trên trình duyệt: một request, không bị cắt |
| 176f-5b Dùng thử, 6b Có gì mới | 2026-12-24 | Làm chung với 177f: tạo rồi đọc memo là một việc của người dùng, và bản 176f riêng chưa đọc được memo. Orchestrator đã xem ảnh hộp xác nhận, đang chạy, đã xong, màn hẹp tối |
