# 175 — Danh sách channel và kiểm lựa chọn (175b)

- Trạng thái: in-progress (175b xong; 175f chờ)
- Tool: slack-catchup
- Context: catchup (kết nối Slack, chọn nguồn của memo)
- Cần UI: không
- Phần: 175b (backend, API). 175f làm màn chọn channel và khoảng ngày, đọc mục "Hợp đồng API"; lộ trình `docs/product/tools/slack-catchup/roadmap.md`

## User story
Là người vừa nghỉ về, tôi muốn thấy channel của mình ở mọi workspace đã kết nối trong một danh sách và chọn vài channel cùng khoảng ngày nghỉ, để memo chỉ đọc đúng những chỗ tôi chọn.

## Hành trình
1. Mở màn chọn channel (175f): một danh sách gồm channel của mọi workspace đã kết nối, mỗi dòng có nhãn workspace. Channel dùng chung hai workspace chỉ có một dòng.
2. Workspace chưa kết nối, cần nhập lại token, hoặc Slack đang lỗi: màn nói rõ workspace nào, vì sao; channel của workspace khác vẫn chọn được.
3. Chọn tối đa 5 channel, từ ngày đến ngày theo giờ Việt Nam.
4. App kiểm lựa chọn với Slack: channel còn đọc được không, ngày hợp lệ không. Sai thì nói sai ở đâu.
5. Từ 176, bước kiểm này chạy ngay trước khi tạo memo.

## Acceptance criteria

```gherkin
Scenario: AC-1 Danh sách của chính người gọi
  When GET channels
  Then gọi users.conversations (mọi trang) bằng token đã lưu của người gọi, cho từng workspace đang connected, không gọi method nào khác
  And workspace chưa kết nối hoặc cần nhập lại: không gọi Slack, vẫn có trong sources kèm trạng thái
  And không cache: mỗi lần gọi hỏi Slack lại

Scenario: AC-2 Một danh sách cho mọi workspace
  Then channels gộp mọi workspace, xếp theo tên, trùng tên thì theo thứ tự workspace trong danh sách của admin
  And mỗi dòng có workspace, tên, riêng tư hay không, có chung với tổ chức khác hay không
  And trả kèm hạn mức: số channel, số ngày tối đa, ngày hôm nay theo giờ Việt Nam

Scenario: AC-3 Bỏ trùng channel dùng chung
  Given cùng mã channel ở hai workspace, cả hai bên đều được Slack đánh dấu dùng chung
  Then một dòng, thuộc workspace đứng trước; workspace kia nằm ở alsoInWorkspaceIds
  And riêng tư hoặc ngoài tổ chức ở một bên thì dòng gộp cũng vậy
  And cùng mã mà một bên không đánh dấu dùng chung: giữ hai dòng

Scenario: AC-4 Một workspace hỏng không chặn workspace khác
  Then token bị Slack từ chối: kết nối chuyển sang cần nhập lại (174), source là needs_reentry
  And lỗi khác: source failed với slack_unreachable, slack_error, slack_rate_limited (kèm số giây), timeout hoặc too_many_channels
  And cả lần lấy danh sách không quá 20 giây; Slack bảo chờ lâu hơn phần còn lại thì trả ngay, không chờ
  And workspace đọc dở thì không trả channel nào của nó

Scenario: AC-5 Số channel và khoảng ngày
  Then 1–5 channel; ngày YYYY-MM-DD có thật, từ ngày không sau đến ngày, tối đa 60 ngày, đến ngày không sau hôm nay (giờ Việt Nam)
  And sai thì trả lý do mà không gọi Slack

Scenario: AC-6 Đối chiếu channel
  Then mỗi channel phải có trong danh sách của token lúc kiểm; không có: channel_not_member
  And một channel chọn hai lần, kể cả qua hai workspace: channel_duplicate
  And (thêm ở 176, user chốt 2026-12-24) channel chung với tổ chức khác: channel_external; Slack không nói rõ: channel_sharing_unknown

Scenario: AC-7 Workspace của lựa chọn
  Then chỉ hỏi Slack ở những workspace được chọn
  And workspace không có trong danh sách của admin: workspace_not_found; chưa đọc được: workspace_unavailable kèm trạng thái như ở sources

Scenario: AC-8 Không lộ
  Then response, log không có token; log chỉ có mã, userId, id workspace: không tên hay mã channel
  And mọi response no-store; lỗi bất ngờ: 500 internal

Scenario: AC-9 Quyền
  Then route xem là read, route kiểm là self; không route nào nhận userId
  And member nhận 403 khi tool còn ở ADMIN_ONLY_TOOLS; chưa đăng nhập 401
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-4, AC-7 | unit | `…/application/catchup-channels.test.ts` |
| AC-2, AC-3 | unit | `…/domain/channel-list.test.ts`, `…/application/catchup-channels.test.ts` |
| AC-5, AC-6 | unit | `…/domain/memo-selection.test.ts`, `…/application/catchup-channels.test.ts` |
| AC-8, AC-9 | unit | `apps/app/src/server/catchup-channels-api.test.ts`, `apps/app/src/server/api-route.test.ts` |

`…` = `apps/app/src/tools/slack-catchup/contexts/catchup`.

## Hợp đồng API (cho 175f)
Tool `slack-catchup`, `Cache-Control: no-store`. Cả hai route đều hỏi Slack nên có thể mất vài giây, tối đa khoảng 20 giây.

| Route | Mức | Thân | Trả |
|---|---|---|---|
| `GET /api/slack-catchup/channels` | `read` | – | 200 `ChannelListView` (kể cả khi mọi workspace đều hỏng) |
| `POST /api/slack-catchup/selection/check` | `self` | `MemoSelectionInput`, JSON, tối đa 2 KiB | 200 `{ selection: MemoSelection }`; 422 `{ error: "selection_invalid", problem: SelectionProblem }` |

Lỗi chung: 400 `invalid_input`, 401 `unauthenticated`, 403 `forbidden`, 415 `unsupported_media_type`, 500 `internal`.

```ts
interface ChannelListView {
  sources: ChannelSource[];     // mọi workspace trong danh sách của admin, theo thứ tự thêm
  channels: CatchupChannel[];   // đã gộp, xếp theo tên
  limits: { maxChannels: number; maxRangeDays: number; today: string }; // today: YYYY-MM-DD giờ VN
}
type ChannelSource = { workspaceId: number; name: string } & ({ state: "ready" } | UnavailableChannelSource);
type UnavailableChannelSource =
  | { state: "not_connected" }
  | { state: "needs_reentry" }   // lý do chi tiết: GET …/connections
  | { state: "failed"; reason: "slack_unreachable" | "slack_error" | "timeout" | "too_many_channels" }
  | { state: "failed"; reason: "slack_rate_limited"; retryAfterSec: number | null };
interface CatchupChannel {
  workspaceId: number;           // workspace mà tool đọc channel qua đó
  channelId: string;
  name: string;                  // "" khi Slack không trả tên
  isPrivate: boolean;
  isExternal: boolean | null;    // chung với tổ chức khác (Slack Connect); null: Slack không nói rõ. Chỉ false mới chọn được
  alsoInWorkspaceIds: number[];  // workspace khác cũng có channel này
}

interface MemoSelectionInput { channels: { workspaceId: number; channelId: string }[]; from: string; to: string } // YYYY-MM-DD, gồm cả hai ngày
interface MemoSelection { channels: CatchupChannel[]; from: string; to: string }
type SelectionProblem =
  | { reason: "no_channel" | "too_many_channels" | "bad_date" | "from_after_to" | "range_too_long" | "date_in_future" }
  | { reason: "channel_not_member" | "channel_external" | "channel_sharing_unknown" | "channel_duplicate"; workspaceId: number; channelId: string }
  | { reason: "workspace_not_found"; workspaceId: number }
  | { reason: "workspace_unavailable"; workspaceId: number; source: UnavailableChannelSource };
```

Cho 175f:
- Khoá của một dòng là `workspaceId` + `channelId`, không phải tên: tên có thể trùng, và một channel dùng chung có thể mang tên khác ở mỗi workspace.
- Mỗi `GET` là một lượt gọi Slack: tắt tự tải lại khi quay lại tab, cho nút "Tải lại". Tìm theo tên làm ở trình duyệt trên danh sách đã có.
- `isExternal` khác `false`: cho thấy nhưng **không cho chọn**, kèm lý do (D-6 đã đổi ở 176): server trả `channel_external` khi `true`, `channel_sharing_unknown` khi `null`. Đừng viết `if (isExternal)`: `null` cũng bị chặn.
- Hạn mức lấy từ `limits`, không ghi cứng 5 và 60.
- Thứ tự đã đổi (2026-12-24): 176b xong trước 175f, nên API tạo memo đã có (spec 176). Nút tạo memo vẫn thuộc 176f; `selection/check` để màn báo lựa chọn hợp lệ hay sai ở đâu.
- App fake: hai workspace giả có sẵn channel (`FAKE_SLACK_WORKSPACES`), gồm một channel dùng chung và một channel với tổ chức khác. Từ 176b `du-an-a`, `du-an-b` có tin ngày 24 và 25/11/2026. Chưa có route `/__test__` điều khiển Slack giả.

Cho 176b:
- Gọi `CatchupChannels.checkSelection(userId, input)` rồi dùng `selection.channels` đã trả, không dùng mã channel từ trình duyệt. Đọc mỗi channel bằng token của `workspaceId` trong kết quả.
- `from`, `to` đã hợp lệ; tự dựng `vnDateWindow(from, to, <số ngày đọc lùi>)`.
- Channel giả chưa có tin: thêm `roots` cho `FAKE_SLACK_WORKSPACES`.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`): Channel để chọn (`CatchupChannel`), Nguồn channel (`ChannelSource`), Lựa chọn của memo (`MemoSelection`).
- Context `catchup`: domain `channel-list.ts`, `memo-selection.ts`; application `catchup-channels.ts`, `list-channels.ts` (chuyển từ lệnh `slack-check`, hai lệnh gọi lại); infrastructure `abortable-wait.ts` (gộp hai bản chép trong hai lệnh); HTTP `http/catchup-channels-api.ts`, `http/route-handler.ts`.
- Không bảng, không migration, không event, không ADR mới (ADR-0070 lớp 5 giữ nguyên: ID phải nằm trong `users.conversations` của chính token).

## Quyết định thiết kế (orchestrator tự chốt theo quyền uỷ; user xác nhận cuối chiến dịch)
- **D-1 Bỏ trùng theo mã channel, và chỉ khi cả hai bên đánh dấu dùng chung.** Tài liệu Slack ([Slack Connect](https://docs.slack.dev/apis/slack-connect/), [conversation object](https://docs.slack.dev/reference/objects/conversation-object/), tài liệu chính thức, đọc 2026-12-24) khuyên dựa vào mã, không dựa vào tên, nhưng **không nói rõ** một channel dùng chung có cùng mã ở mọi workspace. Nếu mã khác nhau thì channel hiện hai dòng: thừa, không sai.
- **D-2 Trần 20 giây cho cả danh sách**, hỏi các workspace song song; workspace đọc dở thì coi như lỗi, không hiện danh sách thiếu mà người dùng không biết.
- **D-3 Không cache**: channel vừa rời khỏi hay token vừa thu hồi thì không chọn được nữa.
- **D-4 Có route kiểm lựa chọn riêng**, vì 175f làm trước 176b. 176b gọi lại cùng use case.
- **D-5 Giữ hạn mức của 170**: 5 channel, 60 ngày. Lộ trình chỉ hạ khi chạy quá lâu hoặc bị gateway giới hạn; số đo workspace 1 không rơi vào ca đó. Không cho chọn ngày tương lai; cho chọn hôm nay.
- **D-6 [thay ở 176, user chốt 2026-12-24: tạm chặn, chưa chọn được để tạo memo]** Channel chung với tổ chức khác vẫn chọn được, có đánh dấu. Tin của người ngoài công ty khi đó cũng được gửi tới gateway AI đã xác nhận. Hai lệnh 170, 172 đã cho như vậy; user nên xác nhận vì vision chưa nói riêng trường hợp này.

advisor: bỏ qua lượt agent riêng (phiên này không mở subagent); không có quyết định khó đảo ngược.

## Ngoài phạm vi
- Màn hình (175f); tạo memo, đọc tin (176); nhớ nhóm channel hay dùng (sau MVP).
- Ba đề xuất kỹ thuật SDK cho 176b (spec 173): user chốt sau đó, làm ở 176b.

## Câu hỏi mở
- [x] D-6: có được gửi nội dung channel chung với tổ chức khác tới gateway AI không. User chốt 2026-12-24: tạm chặn (làm ở 176b).
- [ ] Mã của channel dùng chung có giống nhau ở hai workspace không. Kiểm bằng cách mở màn 175f khi đã kết nối cả hai: channel dùng chung còn một dòng là giống.

## Kế hoạch implement
1. Domain `channel-list.ts`, `memo-selection.ts` (+ test).
2. `list-channels.ts`, `abortable-wait.ts` tách từ hai lệnh; hai lệnh gọi lại.
3. Application `catchup-channels.ts` (+ test).
4. HTTP, dữ liệu Slack giả, composition root, `server/app.ts` (+ test route, phân quyền).
5. Docs: hướng dẫn tool, context, thuật ngữ, lộ trình, vận hành.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-24 | Orchestrator (phiên duet) tự viết spec theo `.claude/agents/analyst.md`; quyền uỷ toàn bộ nên tự duyệt GATE 1 |
| 2 Design | 2026-12-24 | Bỏ qua: phần `b` không có UI |
| 3 Khoá hành vi | 2026-12-24 | Bỏ qua: không e2e ở phần `b`, mọi AC khoá bằng unit |
| 4 Implement | 2026-12-24 | Orchestrator tự làm theo `.claude/agents/implementer.md` |
| 5 Verify | 2026-12-24 | Phiên duet không cài package. Tại chỗ: test của tool, route, phân quyền và `architecture.test.ts` chạy bằng Node với vitest tự viết ngoài repo và thư viện có sẵn trên máy; typecheck bằng `tsc` có sẵn. Cổng chính là CI của PR #47 (typecheck, unit, e2e lock, e2e) |
| 6 Review | 2026-12-24 | Orchestrator tự đọc lại diff, không có agent review riêng |
| 6b Có gì mới | 2026-12-24 | Để 175f soạn: người dùng chưa thấy gì, story 175 chưa ✅ |
