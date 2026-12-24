# 175 — Chọn channel và khoảng ngày (175b, 175f)

- Trạng thái: done
- Tool: slack-catchup
- Context: catchup (kết nối Slack, chọn nguồn của memo)
- Cần UI: có (175f)
- Phần: 175b (backend, API): AC-1 tới AC-9. 175f (màn chọn channel và khoảng ngày): AC-10 tới AC-20; lộ trình `docs/product/tools/slack-catchup/roadmap.md`

## User story
Là người vừa nghỉ về, tôi muốn thấy channel của mình ở mọi workspace đã kết nối trong một danh sách và chọn vài channel cùng khoảng ngày nghỉ, để memo chỉ đọc đúng những chỗ tôi chọn.

## Hành trình
1. Mở màn chọn channel (175f): một danh sách gồm channel của mọi workspace đã kết nối, mỗi dòng có nhãn workspace. Channel dùng chung hai workspace chỉ có một dòng.
2. Workspace chưa kết nối, cần nhập lại token, hoặc Slack đang lỗi: màn nói rõ workspace nào, vì sao; channel của workspace khác vẫn chọn được.
3. Chọn tối đa 5 channel, từ ngày đến ngày theo giờ Việt Nam.
4. App kiểm lựa chọn với Slack: channel còn đọc được không, ngày hợp lệ không. Sai thì nói sai ở đâu.
5. Từ 176, bước kiểm này chạy ngay trước khi tạo memo.

**Bổ sung 175f.** Vai: người dùng Slack Catchup vừa nghỉ về. Hiện là admin, sau này là member qua LAN (`docs/product/users.md` chưa có vai riêng cho tool này), nên màn viết cho người chưa biết app.
- **Vào từ đâu:** sidebar "Slack Catchup" > "Chọn channel" (`/slack-catchup/channels`).
- **Lần đầu:** chưa có workspace, hoặc chưa kết nối cái nào: màn nói việc cần làm trước, không hiện ô chọn trống.
- **Biết đã xong:** bấm "Kiểm tra lựa chọn", màn báo lựa chọn dùng được, kèm tên channel, workspace và khoảng ngày; nói rõ app chưa đọc tin nào. 176f thêm nút tạo memo cạnh nút này.
- **Khi lỗi:** câu lỗi nằm đúng workspace, channel hay ngày bị sai; lựa chọn đã có không mất.
- **Dễ sai:** nhầm hai channel trùng tên; không hiểu vì sao một channel không bấm được; tưởng kiểm xong là đã có memo.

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

### Giao diện (175f)
Câu chữ chính xác do bước design chốt. "Câu riêng" = mỗi mã một câu tiếng Việt nói cách xử lý, không hiện mã thô. Chữ không giả định người đọc là admin.

```gherkin
Scenario: AC-10 Vào màn từ shell
  Given admin đã đăng nhập
  Then nhóm "Slack Catchup" có đúng ba mục theo thứ tự "Chọn channel", "Kết nối Slack", "Cài đặt Slack" (thay "đúng hai mục" của 174 AC-14)
  When bấm "Chọn channel"
  Then URL là /slack-catchup/channels, chỉ mục đó được đánh dấu là trang hiện tại, tiêu đề trang là "Chọn channel"
  And member mở thẳng URL: trang chưa được cấp quyền (data-tool = slack-catchup), trình duyệt không gọi /api/slack-catchup/*

Scenario: AC-11 Chưa có gì để chọn
  Given admin chưa khai workspace nào
  Then trang nói cần admin thêm workspace trước; chỉ người là admin thấy link "Cài đặt Slack"
  Given có workspace nhưng không cái nào đọc được (chưa kết nối, cần nhập lại hoặc lỗi)
  Then trang nêu từng workspace như AC-13; không có ô tìm, ô ngày hay nút kiểm tra, trừ khi đang giữ lựa chọn từ trước
  Given workspace đọc được nhưng tôi không ở channel nào
  Then trang nói không có channel nào để chọn, thay cho danh sách trống

Scenario: AC-12 Danh sách channel
  Given workspace A và B đã kết nối
  Then một danh sách theo thứ tự server trả, mỗi dòng có tên channel và tên workspace; channel riêng tư có nhãn chữ
  And channel dùng chung hai workspace chỉ có một dòng, nêu cả workspace kia, và chọn được
  And hai channel trùng tên ở hai workspace: hai dòng, chọn dòng này không chọn dòng kia
  And channel không có tên: nói không có tên và hiện mã channel

Scenario Outline: AC-13 Workspace chưa đọc được
  Given workspace A đọc được, workspace B ở <trạng thái>
  Then trang nêu tên B kèm câu riêng và <lối đi>; channel của A vẫn chọn được
  Examples:
    | trạng thái         | câu phải nói                                     | lối đi                 |
    | not_connected      | chưa kết nối; không cần đọc B thì bỏ qua được     | link "Kết nối Slack"   |
    | needs_reentry      | kết nối không còn dùng được, cần dán lại token    | link "Kết nối Slack"   |
    | slack_unreachable  | app chưa gọi được tới Slack                      | "Tải lại"              |
    | slack_error        | Slack trả lỗi khác                               | "Tải lại"              |
    | slack_rate_limited | số giây phải chờ nếu có                          | "Tải lại"              |
    | timeout            | lấy danh sách quá lâu nên đã dừng                | "Tải lại"              |
    | too_many_channels  | quá nhiều channel, tool chưa đọc được workspace này | không có, nói rõ    |

Scenario: AC-14 Channel không chọn được
  Given channel có isExternal = true, và channel có isExternal = null
  Then cả hai vẫn hiện trong danh sách nhưng không chọn được, lý do bằng chữ ngay ở dòng
  And true: chung với tổ chức khác nên không gửi tới AI, hãy đọc trên Slack; null: Slack không cho biết có chung với tổ chức khác không nên không gửi tới AI, hãy đọc trên Slack

Scenario: AC-15 Tìm theo tên
  When gõ một phần tên
  Then chỉ còn các dòng có tên chứa phần đó, không phân biệt hoa thường và dấu tiếng Việt, bỏ khoảng trắng hai đầu và dấu # đứng đầu; khoảng trắng và dấu "-" coi như nhau (gõ "dự án" ra du-an-a)
  And không gọi server; channel đã chọn mà bị lọc khỏi danh sách vẫn nằm ở phần đã chọn
  And không khớp gì: trang nói vậy; xoá chữ tìm thì danh sách đủ trở lại

Scenario: AC-16 Chọn tối đa theo hạn mức
  Then phần "đã chọn" hiện số đã chọn trên limits.maxChannels, từng channel kèm workspace, bỏ từng cái được
  When đã chọn đủ
  Then các dòng chưa chọn không chọn thêm được, trang nói đã đủ; bỏ một cái thì chọn tiếp được

Scenario: AC-17 Khoảng ngày
  Then có ô từ ngày và ô đến ngày; lần đầu từ ngày trống, đến ngày là limits.today; trang nói ngày tính theo giờ Việt Nam và gồm cả hai đầu
  And lúc 01:00 ngày 02/12 giờ Việt Nam (vẫn là 01/12 theo UTC) thì đến ngày là 02/12
  When bấm kiểm tra với ngày trống, từ ngày sau đến ngày, dài hơn limits.maxRangeDays, hoặc đến ngày sau hôm nay
  Then câu riêng ở phần ngày (quá dài thì nêu số ngày tối đa); sửa ngày thì câu lỗi mất

Scenario: AC-18 Kiểm tra lựa chọn
  When chọn channel, đặt ngày hợp lệ rồi bấm "Kiểm tra lựa chọn"
  Then trang báo lựa chọn dùng được, nêu channel, workspace và khoảng ngày server trả về, và nói app chưa đọc tin nào
  And đổi channel hay ngày, kể cả khi đang chờ kiểm: kết quả cũ không còn hiện, kiểm lại được
  When chưa chọn channel nào mà bấm: câu riêng no_channel
  When server báo sai một channel (channel_not_member, channel_external, channel_sharing_unknown, channel_duplicate)
  Then câu riêng ở đúng channel đó trong phần đã chọn; các channel khác vẫn được chọn
  When server báo workspace_unavailable hoặc workspace_not_found
  Then câu riêng nêu tên workspace, cùng lời và lối đi như AC-13

Scenario: AC-19 Giữ lựa chọn
  Given đã chọn channel và đặt ngày
  When bấm "Tải lại", hoặc sang "Kết nối Slack" rồi quay lại
  Then channel và ngày đã chọn còn nguyên
  And channel đã chọn không còn trong danh sách của workspace đọc được, hoặc nay không chọn được nữa: vẫn ở phần đã chọn, có câu nói vì sao và cần bỏ ra
  And workspace của channel đã chọn nay chưa đọc được: channel vẫn được giữ, nói chưa kiểm được
  And channel đã chọn nay gộp vào dòng của workspace khác: dòng đó hiện là đã chọn, không bị báo mất, không chọn được lần hai
  And tải lại cả trang, đóng tab hay đăng xuất thì lựa chọn mất; lựa chọn không nằm ở URL, localStorage hay sessionStorage

Scenario: AC-20 Đang tải, lỗi tải, lỗi kiểm
  Then lần tải đầu: báo đang hỏi Slack và có thể mất tới khoảng 20 giây; tải lỗi: khối lỗi có nút "Thử lại"
  And đang tải lại: danh sách cũ còn hiện, chọn tiếp được, nút "Tải lại" không bấm được; tải lại lỗi thì giữ danh sách cũ kèm câu lỗi
  And quay lại cửa sổ hay luồng đẩy nối lại không gọi GET channels
  And đang kiểm: nút kiểm tra báo đang chạy, chỉ một request đi; lỗi mạng, 500 hay mã lạ: câu lỗi chung, lựa chọn còn nguyên, bấm lại được
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-4, AC-7 | unit | `…/application/catchup-channels.test.ts` |
| AC-2, AC-3 | unit | `…/domain/channel-list.test.ts`, `…/application/catchup-channels.test.ts` |
| AC-5, AC-6 | unit | `…/domain/memo-selection.test.ts`, `…/application/catchup-channels.test.ts` |
| AC-8, AC-9 | unit | `apps/app/src/server/catchup-channels-api.test.ts`, `apps/app/src/server/api-route.test.ts` |
| AC-10 | e2e; unit web cho route và nav | `e2e/specs/175-slack-channel-selection.spec.ts`; `apps/app/web/src/app/router.test.ts`, `apps/app/web/src/app/identity/tool-access.test.ts` |
| AC-11, AC-13 | e2e mọi dòng trong bảng; unit web: người không phải admin không thấy link, `retryAfterSec` null, mã lạ | như trên; `channel-selection-logic.test.ts` của feature |
| AC-12, AC-14, AC-16, AC-17, AC-20 | e2e | như trên |
| AC-15 | e2e một ca có dấu, một ca không khớp; unit web các ca còn lại (gồm tên tiếng Nhật) | như trên |
| AC-18 | e2e: đạt, `no_channel`, `channel_not_member`, `workspace_unavailable`, đổi lựa chọn khi đang chờ; unit web: mọi `reason` → câu và chỗ hiện | như trên |
| AC-19 | e2e; unit web: ghép lựa chọn với danh sách mới (mất, bị chặn, chưa đọc được, gộp dòng) | như trên |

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

## Tác động (175f)
### Backend
Không đổi API, bảng, event hay thuật ngữ. Không ADR.

### Web
- **Feature mới** `apps/app/web/src/tools/slack-catchup/features/channel-selection/` theo khuôn `slack-connections`: `api.ts`, hook, copy, `channel-selection-logic.ts` (thuần, có test), trang, danh sách, phần đã chọn, ô ngày.
- **Route** `/slack-catchup/channels`, `beforeLoad` chỉ gọi `requireTool("slack-catchup")`. **Nav** đứng đầu nhóm: "Chọn channel", testid `nav-catchup-channels`, không `adminOnly`.
- **Danh sách:** query `["slack-catchup", "channels"]` **tắt** (`enabled: false`, `gcTime: 0`), tải bằng `refetch` khi mở trang và khi bấm "Tải lại", theo mẫu query đắt trong `apps/app/web/CLAUDE.md`.
- **Lựa chọn:** store trong bộ nhớ của tab, gắn với tài khoản đang đăng nhập (mẫu `board-stores.ts` của Todo). Mỗi channel giữ `workspaceId`, `channelId`, tên và tên workspace lần thấy cuối, để còn gọi tên được khi channel biến mất. Đây là ngoại lệ của luật "không chép dữ liệu server": ghi vào `apps/app/web/CLAUDE.md`.
- **Ghép lựa chọn với danh sách** theo đúng nghĩa `findChannel` ở server: cùng `channelId`, và `workspaceId` là của dòng hoặc nằm trong `alsoInWorkspaceIds`.
- **Kiểm ngày và số channel để server làm** (không gọi Slack khi sai); web chỉ khoá dòng khi đủ `limits.maxChannels` và đặt `max` cho ô ngày.
- **Unit web đổi:** `apps/app/web/src/app/router.test.ts:28` (thêm route; `/slack-catchup` và `/slack-catchup/memos/1` vẫn chưa có), `apps/app/web/src/app/identity/tool-access.test.ts:195` (ba mục).

### Ranh giới với 176f
- 176f thêm nút tạo memo cạnh "Kiểm tra lựa chọn" ở cùng trang, dùng lại store lựa chọn và hàm `SelectionProblem` → câu, chỗ hiện: `POST /memos` trả cùng `selection_invalid`. Nút kiểm tra giữ nguyên nên e2e 175 không phải khoá lại.
- Để riêng cho 176f: cách người khác gọi mình, thiếu key AI, gateway chưa xác nhận, `memo_running`, tiến độ, huỷ, chạy lại.
- Câu "chưa tạo được memo ở bản này" (nếu design cần) không khoá bằng e2e, vì 176f sẽ bỏ.

### E2E đã khoá phải sửa
- `e2e/specs/173-slack-catchup-settings.spec.ts:193` (AC-10) và `e2e/specs/174-slack-connections.spec.ts:277` (AC-14) đều khoá đúng danh sách `["nav-catchup-connections", "nav-catchup-settings"]`: thêm mục mới là đỏ cả hai.
- Chốt: chỉ thêm `nav-catchup-channels` vào đầu hai mảng, vẫn khoá danh sách đủ (không nới test). Khoá lại cùng lúc với e2e 175; 177f lại thêm một mục.
- E2e 088 và 145 khoá danh sách nhóm tool, không đụng tới.

### Dựng trạng thái trong e2e
Có sẵn: domain, workspace, kết nối qua API thật; `setClock` cho ngày Việt Nam; `page.route` cho đang tải, đang kiểm, lỗi mạng, 500, `timeout`. Đếm lần gọi bằng request của trình duyệt.

**Thiếu, phải thêm trước khi viết e2e** (`apps/app/src/tools/slack-catchup/test-harness/routes.ts`, chỉ nhánh fake; ghi vào `docs/architecture/testing-harness.md`):

| Route | Để làm gì |
|---|---|
| `POST /__test__/slack-catchup/slack/channels` `{ token, channels: { id, name, isPrivate?, isOrgShared?, isExtShared?: boolean \| null }[] }` | Thay danh sách channel của workspace giả giữ token đó: rỗng, hơn 5 channel chọn được (dữ liệu sẵn chỉ có 4), trùng tên, không tên, `isExtShared` null, channel biến mất. Mã đã có thì giữ tin mẫu của nó. Token lạ: 404 `unknown_token` |
| `POST /__test__/slack-catchup/slack/fail` thêm `token?` | Chỉ lời gọi của workspace đó nhận lỗi. Hàng lỗi hiện nay chung cho mọi workspace, mà danh sách hỏi các workspace song song, nên không chọn được workspace nào hỏng. Vắng `token` thì như cũ |

Thân strict; `/__test__/reset` trả lại như đầu. Hàm ở `e2e/support/harness.ts`: thêm `setSlackChannels(token, channels)`, thêm tham số `token` tuỳ chọn cho `failSlack`.

Lưu ý khi viết e2e:
- `slack_rate_limited` cần `retryAfterSec` từ 20 trở lên thì server trả ngay; nhỏ hơn thì server chờ thật rồi gọi lại.
- Slack giả trả 2 channel mỗi trang, server dừng ở 50 trang: hơn 100 channel là `too_many_channels`.

### Docs sửa cùng code
- `docs/product/tools/slack-catchup/README.md`: dòng trạng thái, bảng "Màn hình" (cả câu nói đường dẫn chừa cho 175f–177f), "Thư mục code".
- `apps/app/web/CLAUDE.md` (query tắt, store lựa chọn), `docs/architecture/testing-harness.md`, lộ trình đánh ✅, `docs/product/README.md` (đang nói tool chưa có màn).

## UI (175f)
Canvas (riêng tư): https://claude.ai/artifact/DxuAWfrQxVDSPeoDijys2r. Lệch giữa canvas và mục này thì theo mục này.

### Hiểu người dùng
- **Vai chính:** người vừa nghỉ về. Hiện là admin (`users.md`), sau này là member mở qua LAN. Màn viết cho người chưa biết app.
- **Vào từ đâu:** sidebar "Slack Catchup" > "Chọn channel", hoặc quay lại từ "Kết nối Slack" sau khi dán token. Họ đang vội, nhiều tin chưa đọc.
- **Việc chính:** tìm vài channel trong vài chục cái, đặt khoảng ngày nghỉ. **Đã xong** khi trang báo "Lựa chọn này dùng được" kèm channel, workspace và ngày.
- **Lần đầu, thiếu cấu hình:** chưa có workspace, hoặc chưa đọc được cái nào: trang nói việc cần làm trước, không hiện ô trống.
- **Dễ sai:** nhầm hai channel trùng tên (nên mọi chỗ đều kèm workspace); không hiểu vì sao có channel không bấm được (lý do nằm ở dòng); tưởng đã có memo; đọc nhầm ngày với tháng (ô ngày hiện theo ngôn ngữ của trình duyệt, nên có thêm dòng ngày kiểu Việt Nam).
- **Quay lại được:** không có gì ghi lên Slack hay server; bỏ, đổi, kiểm lại bao nhiêu lần cũng được. Tải lại cả trang (F5) thì mất lựa chọn.
- **Giả định:** (1) thường có 20–60 channel, 1–3 workspace; (2) người dùng nhớ tên channel nên tìm theo tên là đủ; (3) chủ yếu dùng màn rộng; (4) hiểu "workspace", "channel", "token".

### Khung trên canvas
| Khung | Nội dung |
|---|---|
| 1 | Lần đầu, chưa chọn gì; một workspace chưa kết nối |
| 2 | Cuộn giữa danh sách dài: khung bên phải đứng yên |
| 3 | Kiểm tra đạt |
| 4 | Theme tối, đã đủ 5 channel |
| 5 | Đủ bảy lý do workspace chưa đọc được |
| 6, 7 | Không workspace nào đọc được; cùng tình huống nhưng đang giữ lựa chọn |
| 8 | Channel đã chọn: biến mất, bị chặn, chưa kiểm được |
| 9 | Sáu dáng của khung lựa chọn: `no_channel`, `bad_date`, `range_too_long`, `workspace_unavailable`, `failed`, đang kiểm |
| 10, 11 | Tìm không thấy và đang tải lại; tải lại lỗi |
| 12, 13, 14, 15 | Không ở channel nào; chưa có workspace (admin xem); đang tải; lỗi tải |
| 16, 17, 18 | Hẹp 390px: lần đầu; đang cuộn; khung mở, kiểm đạt, theme tối |
| 19 | Chỗ cho 176f, **không làm ở 175f** |

Không có khung riêng: các mã còn lại, câu "không channel nào chọn được". Chúng dùng đúng chỗ và kiểu dưới đây.

### Bố cục
- `PageLayout` + `TopbarTitle`; thân tối đa 1120px (rộng hơn 880px của 173, 174 vì có hai cột). Trên cùng là câu mở đầu, dưới là hai cột cách nhau `--space-6`.
- **Cột trái, `h2` "Channel":** hàng tiêu đề có nút "Tải lại" ở mép phải; câu lỗi tải lại; các workspace chưa đọc được; ô tìm và số channel; danh sách.
- **Cột phải, `h2` "Lựa chọn của bạn", rộng 340px:** `position: sticky`, cao tối đa `calc(100vh - var(--topbar-h) - 4 * var(--space-6) - var(--space-1))` để nút kiểm thấy được ngay khi trang chưa cuộn (khung bắt đầu ở khoảng 132px). Ba phần: **đầu** (tiêu đề, số đã chọn, câu "đã đủ"), **thân** tự cuộn (channel đã chọn, khoảng ngày, kết quả kiểm), **đáy** luôn thấy (nút kiểm).
- **Dưới 1040px:** một cột, khung lựa chọn thành thanh dính đáy màn hình, viền trên `--border-strong`. Mặc định thu gọn: tiêu đề, "Đã chọn 3/5 channel.", khoảng ngày, nút "Kiểm tra lựa chọn", nút "Xem và sửa".
  - Thu gọn dùng `position: sticky; bottom: 0`. **Mở** thì `position: fixed` neo đáy, cao tối đa `80vh`: sticky không vượt lên trên đầu khối cha nên lúc trang chưa cuộn sẽ bị đẩy ra ngoài màn. Từ 900 tới 1039px, khung mở chừa `--sidebar-width` bên trái.
  - Bấm kiểm mà có lỗi hay có kết quả thì khung tự mở. Cùng một DOM ở mọi bề rộng, không vẽ hai khung.
- **Dòng channel:** `label` bọc `input type="checkbox"`, tên, nhãn "Riêng tư", workspace ở cột phải (dưới 600px: xuống dưới tên). Cao tối thiểu 40px. Đang chọn: nền `--ai-soft`. Không chọn được: ô tick `disabled`, tên `--ink-muted`, **lý do nằm ngay dưới tên**.
- **Workspace chưa đọc được:** mỗi cái một khối nhỏ `t-meta`. `not_connected` nền `--surface-1`; còn lại nền `--status-warning-bg`. Tên `t-body-strong` + nhãn chữ.
- **Kết quả:** đạt dùng `Notice` `success`; lỗi là dòng chữ `--status-failed`; workspace chưa đọc được dùng lại đúng khối ở cột trái.
- Ghép từ `Button`, `IconButton` (nút bỏ), `Notice`, `StatusBadge`, `PageLayout`. Icon mục nav: `IconList`. Không component `shared/ui` mới, **không thiếu token**. Khối `.viewport`, `.panels`, `.openPhone` trong CSS của canvas chỉ để trình bày, không chép.

**Phần hiện theo tình huống:**

| Tình huống | Tải lại | Ô tìm, danh sách | Khung lựa chọn |
|---|---|---|---|
| Đang tải lần đầu, lỗi tải | không | không | không |
| Chưa có workspace | có | không | chỉ khi đang giữ channel |
| Không workspace nào đọc được | có | không | chỉ khi đang giữ channel |
| Đọc được nhưng không có channel | có | không | chỉ khi đang giữ channel |
| Có channel | có | có | có |

"Đang giữ channel" là có ít nhất một channel đã chọn; chỉ mới đặt ngày thì không tính.

### Copy chính xác
{tên} là tên workspace, {channel} là tên có dấu `#`, {max} là `limits.maxChannels`, {ngày max} là `limits.maxRangeDays`. Ngày hiện dạng `dd/MM/yyyy`.

#### Trang
| Chỗ | Copy |
|---|---|
| Mục nav, tiêu đề | Chọn channel |
| Mở đầu | Chọn những channel cần xem lại và khoảng ngày bạn nghỉ. Bridge Tools chỉ đọc channel bạn chọn. |
| Mở đầu, câu tạm (**176f bỏ, không khoá e2e**) | Bản này mới kiểm tra được lựa chọn, chưa tạo được memo. |
| Đang tải | Đang hỏi Slack danh sách channel của bạn… Có thể mất tới khoảng 20 giây. |
| Lỗi tải | **Không lấy được danh sách channel** / Thử lại sau ít phút. Vẫn lỗi thì báo admin. / nút **Thử lại** |
| Thêm vào câu đang tải và lỗi tải, khi đang giữ channel | Lựa chọn của bạn vẫn còn. |
| Chưa có workspace | **Chưa có workspace nào được phép** / Admin cần thêm workspace vào danh sách trước. Sau đó bạn kết nối Slack rồi chọn channel ở đây. / chỉ admin: link **Mở Cài đặt Slack** |
| Không workspace nào đọc được | **Chưa đọc được workspace nào** / Vì vậy chưa có channel để chọn. Chỉ cần xử lý được một workspace dưới đây là chọn được. |
| Không ở channel nào | **Không có channel nào để chọn** / Bạn chưa ở channel nào trong các workspace đọc được. Vào channel cần xem trên Slack rồi bấm “Tải lại”. |

#### Danh sách
| Chỗ | Copy |
|---|---|
| Tiêu đề cột | Channel |
| Nút tải lại | Tải lại (đang tải: Đang tải lại…) |
| Tải lại lỗi | Không tải lại được danh sách, đang hiện danh sách lấy trước đó. Bấm “Tải lại” để thử lần nữa; vẫn lỗi thì báo admin. |
| Nhãn ô tìm | Tìm theo tên channel |
| Số channel | {n} channel; khi có chữ tìm: {k} trên {n} channel |
| Tìm không thấy | Không có channel nào có tên chứa “{chữ}”. / nút **Xoá chữ tìm** |
| Tên | #{tên channel}; không có tên: Channel không có tên {mã channel} (mã dùng `t-code`) |
| Nhãn riêng tư | Riêng tư |
| Workspace | {tên}; dùng chung: {tên} · cũng có ở {tên kia} (nhiều cái nối bằng ", ") |
| `isExternal` = `true` | Chung với tổ chức khác nên không gửi tới AI. Hãy đọc channel này trên Slack. |
| `isExternal` = `null` | Slack không cho biết channel này có chung với tổ chức khác không, nên không gửi tới AI. Hãy đọc channel này trên Slack. |
| Có channel nhưng không cái nào chọn được | Hiện không có channel nào chọn được. Lý do ghi ở từng dòng. |

#### Workspace chưa đọc được
| Trạng thái, `data-reason` | Nhãn | Câu | Lối đi |
|---|---|---|---|
| `not_connected` | Chưa kết nối | Channel của workspace này chưa hiện trong danh sách. Không cần đọc workspace này thì cứ bỏ qua. | link **Kết nối Slack** |
| `needs_reentry` | Cần nhập lại | Kết nối này không còn dùng được, cần dán lại token. Lý do cụ thể có ở trang Kết nối Slack. | link **Kết nối Slack** |
| `slack_unreachable` | Chưa đọc được | Bridge Tools chưa gọi được tới Slack. Bấm “Tải lại”; vẫn lỗi thì báo admin. | nút Tải lại của cột |
| `slack_error` | Chưa đọc được | Slack trả về lỗi khác nên chưa lấy được channel. Chờ ít phút rồi bấm “Tải lại”. | như trên |
| `slack_rate_limited`, có số | Chưa đọc được | Slack đang giới hạn số lần gọi. Chờ {n} giây rồi bấm “Tải lại”. | như trên |
| `slack_rate_limited`, `null` | Chưa đọc được | Slack đang giới hạn số lần gọi. Chờ một lát rồi bấm “Tải lại”. | như trên |
| `timeout` | Chưa đọc được | Lấy danh sách channel quá lâu nên đã dừng. Bấm “Tải lại” để thử lần nữa. | như trên |
| `too_many_channels` | Chưa đọc được | Workspace này có quá nhiều channel nên Bridge Tools chưa đọc được, tải lại cũng vậy. Cần đọc workspace này thì báo admin. | không có |
| mã lạ (`unknown`) | Chưa đọc được | Chưa lấy được channel của workspace này. Bấm “Tải lại”; vẫn lỗi thì báo admin. | nút Tải lại của cột |

#### Khung "Lựa chọn của bạn"
| Chỗ | Copy |
|---|---|
| Tiêu đề | Lựa chọn của bạn |
| Số đã chọn | Đã chọn {n}/{max} channel. |
| Đủ hạn mức | Đã đủ, bỏ bớt một channel thì mới chọn được channel khác. |
| Chưa chọn gì | Chưa chọn channel nào. Chọn trong danh sách, tối đa {max} channel. |
| `aria-label` nút bỏ | Bỏ {channel} của {tên} |
| Tiêu đề phần ngày | Khoảng ngày bạn nghỉ |
| Nhãn ô | Từ ngày; Đến ngày |
| Dòng ngày (đủ hai ngày, không có lỗi ngày) | {từ} – {đến} ({n} ngày) |
| Gợi ý | Tính theo giờ Việt Nam, gồm cả hai ngày. |
| Nút | Kiểm tra lựa chọn (đang gửi: Đang kiểm tra…) |
| Dưới nút, đang kiểm | Đang hỏi Slack, có thể mất tới khoảng 20 giây. |
| Màn hẹp, nút mở/thu | Xem và sửa / Thu gọn |
| Màn hẹp, dòng ngày khi thu gọn | {từ} – {đến} ({n} ngày); thiếu ngày: Chưa chọn từ ngày / Chưa chọn đến ngày / Chưa chọn ngày (thiếu cả hai) |

#### Kiểm đạt
**Lựa chọn này dùng được** / mỗi channel một dòng: {channel} · {tên} / Từ {từ} đến {đến} ({n} ngày) / Bridge Tools mới kiểm tra, chưa đọc tin nào và chưa có memo.

Channel và ngày lấy từ `selection` server trả, không lấy từ store.

#### Lỗi khi kiểm
| `data-error`, `data-problem` | Chỗ hiện | Câu |
|---|---|---|
| `no_channel` | thay câu "chưa chọn gì" | Chưa chọn channel nào. Chọn ít nhất một channel trong danh sách. |
| `too_many_channels` | dưới các channel đã chọn | Chỉ chọn được tối đa {max} channel. Bỏ bớt rồi kiểm tra lại. |
| `bad_date`, thiếu từ ngày | phần ngày | Chưa chọn từ ngày. |
| `bad_date`, thiếu đến ngày | phần ngày | Chưa chọn đến ngày. |
| `bad_date`, thiếu cả hai | phần ngày | Chưa chọn từ ngày và đến ngày. |
| `bad_date`, còn lại | phần ngày | Ngày không hợp lệ. Chọn lại từ ngày và đến ngày. |
| `from_after_to` | phần ngày | Từ ngày đang sau đến ngày. Sửa lại một trong hai. |
| `range_too_long` | phần ngày | Khoảng ngày dài hơn {ngày max} ngày. Chọn khoảng ngắn hơn. |
| `date_in_future` | phần ngày | Đến ngày đang sau hôm nay. Chọn hôm nay hoặc ngày trước đó. |
| `channel_not_member` | đúng channel | Không còn thấy channel này ở “{tên}”: có thể bạn đã rời channel hoặc channel đã được lưu trữ. Bỏ ra để kiểm tra tiếp. |
| `channel_external` | đúng channel | Chung với tổ chức khác nên không gửi tới AI. Bỏ ra để kiểm tra tiếp. |
| `channel_sharing_unknown` | đúng channel | Slack không cho biết channel này có chung với tổ chức khác không, nên không gửi tới AI. Bỏ ra để kiểm tra tiếp. |
| `channel_duplicate` | đúng channel | Channel này trùng với một channel khác bạn đã chọn (một channel có ở hai workspace). Bỏ một trong hai. |
| `workspace_unavailable` | trên nút kiểm | Khối workspace như ở cột trái: tên, nhãn, câu, lối đi |
| `workspace_not_found` | trên nút kiểm | Workspace “{tên}” không còn trong danh sách được phép. Bỏ các channel của workspace này, hoặc hỏi admin. |
| `failed` (mạng, 500, mã lạ) | trên nút kiểm | Không kiểm tra được. Lựa chọn của bạn vẫn còn; thử lại, vẫn lỗi thì báo admin. |

#### Channel đã chọn sau khi tải lại (AC-19)
| `data-problem` | Khi nào | Câu |
|---|---|---|
| `channel_not_member`, `channel_external`, `channel_sharing_unknown` | mất khỏi danh sách của workspace đọc được, hoặc nay bị chặn | đúng câu ở bảng trên, màu `failed` |
| `channel_duplicate` | hai mục đã chọn nay gộp vào một dòng: báo ở mục chọn sau | đúng câu ở bảng trên, màu `failed` |
| `source_unavailable` | workspace nay chưa đọc được | Chưa kiểm được channel này vì chưa đọc được “{tên}”. (màu `warning`) |
| `workspace_not_found` | workspace không còn trong `sources` | Workspace “{tên}” không còn trong danh sách được phép. Bỏ channel này ra để kiểm tra tiếp. (màu `failed`) |

Câu nào có thì vẫn cho bấm "Kiểm tra lựa chọn": server là nơi quyết.

### data-testid và data-*
`nav-catchup-channels` do spec đặt, còn lại là đề xuất.
- **Trang:** `catchup-channels-page`, `catchup-channels-no-memo` (câu tạm), `catchup-channels-loading`, `catchup-channels-error`, `catchup-channels-retry`, `catchup-channels-kept`, `catchup-channels-no-workspace`, `catchup-channels-settings-link`, `catchup-channels-none`, `catchup-channels-empty`
- **Danh sách:** `catchup-channels` (section), `catchup-channels-reload`, `catchup-channels-reload-error`, `catchup-channel-search`, `catchup-channel-count`, `catchup-search-empty`, `catchup-search-clear`, `catchup-channels-none-selectable`, `catchup-channel-list`
- **Dòng:** `catchup-channel` (`data-workspace-id`, `data-channel-id`, `data-selectable`, `data-selected` = `true` | `false`), `catchup-channel-checkbox`, `catchup-channel-name`, `catchup-channel-workspace`, `catchup-channel-private`, `catchup-channel-blocked` (`data-reason` = `channel_external` | `channel_sharing_unknown`). `data-selectable` chỉ theo `isExternal`; bị khoá vì đủ hạn mức thì đọc `disabled` của ô tick.
- **Workspace:** `catchup-sources`, `catchup-source` (`data-workspace-id`; `data-state` = `not_connected` | `needs_reentry` | `failed`; `data-reason` khi `failed`), `catchup-source-name`, `catchup-source-connect`
- **Khung lựa chọn:** `catchup-selection` (`data-open`), `catchup-selection-toggle`, `catchup-selection-summary` (chỉ thấy khi thu gọn), `catchup-selection-count`, `catchup-selection-full`, `catchup-selected-empty`, `catchup-selected-list`, `catchup-selected` (`data-workspace-id`, `data-channel-id`, `data-problem`), `catchup-selected-problem`, `catchup-selected-remove`
- **Ngày:** `catchup-range`, `catchup-range-from`, `catchup-range-to`, `catchup-range-summary`, `catchup-range-error` (`data-error`)
- **Kiểm:** `catchup-selection-check`, `catchup-check-pending`, `catchup-check-ok`, `catchup-check-ok-channel`, `catchup-check-ok-range`, `catchup-check-error` (`data-error`; dùng cho `no_channel`, `too_many_channels`, `workspace_*`, `failed`)

Khối workspace trong `catchup-check-error` cũng mang testid `catchup-source`: tìm trong `catchup-sources` hoặc trong `catchup-check-error`. Mã chỉ nằm trong `data-*`, trừ mã channel không tên.

### Focus và a11y
- `h1` trang, `h2` Channel và Lựa chọn của bạn (cả hai `tabIndex={-1}`). Hai cột là `section` có `aria-labelledby`. DOM: danh sách trước, khung lựa chọn sau.
- **Ô tick:** cả dòng là `label` nên bấm đâu cũng được. Dòng không chọn được: `aria-describedby` tới lý do. Bị khoá vì đủ: `aria-describedby` tới câu "Đã đủ". **Dòng đang chọn luôn bỏ được**, kể cả khi nay bị chặn; bỏ xong mới khoá.
- **Ô ngày:** `input type="date"`, `max` = `limits.today`, trong `fieldset` + `legend`, `aria-describedby` tới gợi ý và câu lỗi. Không để trình duyệt chặn thay server (`noValidate`, nút không phải `submit` của form có ràng buộc). Viền đỏ và `aria-invalid`: `bad_date` ở ô thiếu (không rõ thì cả hai), `from_after_to` và `range_too_long` cả hai ô, `date_in_future` ở ô đến ngày.
- **"Đến ngày" chưa ai sửa thì theo `limits.today`** của lần tải gần nhất; store chỉ giữ khi người dùng đã đổi.
- **Thông báo:** số đã chọn, số channel khi tìm, đang kiểm và kiểm đạt nằm trong `role="status"` có sẵn trong DOM; câu lỗi khi kiểm `role="alert"`. Câu ở channel sau khi tải lại không đọc tự động.
- **Kết quả cũ mất** ngay khi đổi channel hay ngày. Đang kiểm vẫn đổi được: huỷ request, nút trở lại như cũ. Sửa ngày xoá lỗi ngày; bỏ channel xoá lỗi của channel đó.
- **Sau khi kiểm:** cuộn thân khung tới kết quả (`block: "nearest"`), màn hẹp thì mở khung trước. Focus: lỗi ngày về ô ngày sai đầu tiên; lỗi channel về nút bỏ của channel đó; đạt và các lỗi còn lại về nút kiểm.
- **Bỏ một channel ở khung:** focus sang nút bỏ kế tiếp, không có thì cái trước, hết thì `h2` của khung. Xoá chữ tìm: về ô tìm. Tải lại xong: về nút Tải lại.
- **Không giật focus:** chỉ chuyển khi focus đang ở `body` hoặc còn trong cột đó (cùng luật `mayTakeFocus` của 174; hai feature cùng dùng thì đưa hàm này xuống `slack-catchup/shared/`).
- **Khung ở màn hẹp:** nút mở có `aria-expanded`, `aria-controls`; không phải hộp thoại, không bẫy focus, Escape không làm gì. Dòng danh sách có `scroll-margin-bottom` để focus bằng bàn phím không nằm dưới thanh.

### Chỗ cho 176f
- Đáy khung là một hàng nút tự xuống dòng: 176f đặt "Tạo memo" (`primary`) trước nút kiểm và đổi nút kiểm sang `secondary`. Chữ "Kiểm tra lựa chọn" và testid giữ nguyên; e2e 175 đừng khoá màu hay thứ tự nút.
- Cách người khác gọi mình: đặt trong thân khung, sau phần ngày. Tiến độ memo: phía trên hai cột.
- Câu kiểm đạt "chưa đọc tin nào và chưa có memo" vẫn đúng khi có nút tạo memo. Chỉ bỏ câu tạm `catchup-channels-no-memo`.

### Cần kiểm khi implement
- Thanh dính đáy ở màn hẹp và thẻ "Có bản mới" (góc dưới bên trái, z-index 43) có thể đè nhau: thẻ không được che nút kiểm.
- Font và ô ngày thật trên Windows. Canvas vẽ ô ngày kiểu `mm/dd/yyyy` vì trình duyệt chụp dùng tiếng Anh.

### Lệch, làm rõ, thêm ngoài AC
| # | Nội dung | Khuyến nghị |
|---|---|---|
| 1 | `needs_reentry` nói "Kết nối này không còn dùng được", không nói "Slack không còn nhận kết nối" như bảng AC-13 | Nhận: trạng thái này gồm cả quyền đổi và app mất khoá mở token (174), lúc đó Slack vẫn nhận. Câu của AC sai với hai ca này |
| 2 | "Lối đi: Tải lại" là **một** nút ở đầu cột, câu lỗi nhắc tên nút; không lặp nút ở từng workspace | Nhận: một lần tải lại là hỏi lại mọi workspace |
| 3 | Thêm dòng khoảng ngày kiểu Việt Nam kèm số ngày | Nhận: trình duyệt tiếng Anh hiện 12/01 cho ngày 1 tháng 12, dễ chọn sai kỳ nghỉ mà không biết |
| 4 | Khung lựa chọn dính bên phải; dưới 1040px thành thanh đáy thu gọn, có nút "Xem và sửa" | Nhận: ngày và nút kiểm phải thấy được khi danh sách dài |
| 5 | Thêm số channel cạnh ô tìm và nút "Xoá chữ tìm" khi không khớp | Nhận: cho biết đang lọc |
| 6 | Dòng đang chọn mà nay bị chặn vẫn bỏ được ở danh sách, bỏ xong mới khoá | Nhận: AC-14 nói không chọn được, không cấm bỏ |
| 7 | Có channel nhưng không cái nào chọn được: thêm một câu ở đầu danh sách | Nhận: đúng ca ở "Câu hỏi mở" (Slack thiếu cờ cho cả workspace). Không có câu này thì tưởng app hỏng |
| 8 | Đang tải lần đầu hay lỗi tải mà còn giữ channel: thêm "Lựa chọn của bạn vẫn còn." | Nhận: lúc đó khung lựa chọn chưa hiện, dễ tưởng đã mất |
| 9 | Câu tạm "chưa tạo được memo" nằm ở mở đầu, thấy trước khi làm | Nhận: người vội không mất công rồi mới biết. 176f bỏ |
| 10 | Hai mục đã chọn nay gộp một dòng: web báo ngay `channel_duplicate` ở mục chọn sau | Nhận: AC-19 chỉ nói tới một mục. Không báo thì tới lúc kiểm mới lộ |
| 11 | Workspace của channel đã chọn bị admin gỡ hẳn: có câu riêng ở channel | Nhận: AC-19 chưa nêu; cùng nghĩa `workspace_not_found` |
| 12 | Đề xuất, **chưa vẽ**: khi tìm, coi khoảng trắng như dấu `-` ("dự án" ra `du-an-a`) | Nên nhận: tên channel Slack không có khoảng trắng, nên theo đúng chữ AC-15 thì gõ "dự án" luôn không ra gì. Cần thêm một ý vào AC-15 |

## Quyết định thiết kế (orchestrator tự chốt theo quyền uỷ; user xác nhận cuối chiến dịch)
- **D-1 Bỏ trùng theo mã channel, và chỉ khi cả hai bên đánh dấu dùng chung.** Tài liệu Slack ([Slack Connect](https://docs.slack.dev/apis/slack-connect/), [conversation object](https://docs.slack.dev/reference/objects/conversation-object/), tài liệu chính thức, đọc 2026-12-24) khuyên dựa vào mã, không dựa vào tên, nhưng **không nói rõ** một channel dùng chung có cùng mã ở mọi workspace. Nếu mã khác nhau thì channel hiện hai dòng: thừa, không sai.
- **D-2 Trần 20 giây cho cả danh sách**, hỏi các workspace song song; workspace đọc dở thì coi như lỗi, không hiện danh sách thiếu mà người dùng không biết.
- **D-3 Không cache**: channel vừa rời khỏi hay token vừa thu hồi thì không chọn được nữa.
- **D-4 Có route kiểm lựa chọn riêng**, vì 175f làm trước 176b. 176b gọi lại cùng use case.
- **D-5 Giữ hạn mức của 170**: 5 channel, 60 ngày. Lộ trình chỉ hạ khi chạy quá lâu hoặc bị gateway giới hạn; số đo workspace 1 không rơi vào ca đó. Không cho chọn ngày tương lai; cho chọn hôm nay.
- **D-6 [thay ở 176, user chốt 2026-12-24: tạm chặn, chưa chọn được để tạo memo]** Channel chung với tổ chức khác vẫn chọn được, có đánh dấu. Tin của người ngoài công ty khi đó cũng được gửi tới gateway AI đã xác nhận. Hai lệnh 170, 172 đã cho như vậy; user nên xác nhận vì vision chưa nói riêng trường hợp này.

175f:
- **D-7 Đường dẫn `/slack-catchup/channels`, tên mục "Chọn channel", đứng đầu nhóm.** Tên đúng cả trước và sau khi có nút tạo memo; "Tạo memo" thì 175f chưa làm được. `/slack-catchup` để dành cho danh sách memo (177f).
- **D-8 175f dừng ở nút "Kiểm tra lựa chọn"**, dùng route của D-4: một mình màn này vẫn trả lời được "tool có đọc được đúng những channel này không". Không lưu gì ở server.
- **D-9 Lựa chọn giữ trong bộ nhớ của tab.** Mất kết nối thì phải sang "Kết nối Slack" rồi quay lại, nên không để trong state của trang. Không để ở URL hay storage: tên và mã channel riêng tư không nên nằm trong lịch sử trình duyệt. Đánh đổi: F5 là mất.
- **D-10 Không tự bỏ channel khỏi lựa chọn.** Channel biến mất hay bị chặn thì đánh dấu và để người dùng bỏ; tự bỏ thì memo thiếu channel mà họ không biết.
- **D-11 Channel không chọn được vẫn hiện, kèm lý do**, để người dùng không tưởng tool đọc thiếu.
- **D-12 "Từ ngày" để trống, "đến ngày" là hôm nay.** App không biết kỳ nghỉ bắt đầu khi nào; lấy tới hôm nay thì không sót tin mới.
- **D-13 Chưa kết nối là lời nhắc thường, cần nhập lại và lỗi là cảnh báo:** có người chỉ cần đọc một workspace.
- **D-14 Danh sách hiện hết, không phân trang**, dựa vào ô tìm. Xem lại nếu chạy thật thấy chậm.

advisor: bỏ qua lượt agent riêng (phiên này không mở subagent); không có quyết định khó đảo ngược.
advisor (175f): bỏ qua, một hướng rõ theo khuôn 174f, đảo lại được.

## Ngoài phạm vi
- (175f) Nút tạo memo và mọi thứ về AI (176f); nhớ lựa chọn qua lần tải lại trang; mở tool cho member (M4).
- Tạo memo, đọc tin (176); nhớ nhóm channel hay dùng (sau MVP).
- Ba đề xuất kỹ thuật SDK cho 176b (spec 173): user chốt sau đó, làm ở 176b.

## Câu hỏi mở
- [x] D-6: có được gửi nội dung channel chung với tổ chức khác tới gateway AI không. User chốt 2026-12-24: tạm chặn (làm ở 176b).
- [ ] Mã của channel dùng chung có giống nhau ở hai workspace không. Kiểm bằng cách mở màn 175f khi đã kết nối cả hai: channel dùng chung còn một dòng là giống.
- [ ] (175f) Slack thật có trả cờ "chung với tổ chức khác" cho mọi channel không. Nếu một workspace thiếu cờ thì mọi channel ở đó đều không chọn được, và nới cách chặn là quyết định của user (bảo mật). Kiểm: số `extUnknown` của `slack-check`, hoặc mở màn này với token thật.

## Kế hoạch implement
1. Domain `channel-list.ts`, `memo-selection.ts` (+ test).
2. `list-channels.ts`, `abortable-wait.ts` tách từ hai lệnh; hai lệnh gọi lại.
3. Application `catchup-channels.ts` (+ test).
4. HTTP, dữ liệu Slack giả, composition root, `server/app.ts` (+ test route, phân quyền).
5. Docs: hướng dẫn tool, context, thuật ngữ, lộ trình, vận hành.

**175f:** hai phần harness ở "Dựng trạng thái trong e2e" làm trước, cùng bước viết e2e (GATE 3), kèm unit của `routes.test.ts` và `fake-slack-gateway.test.ts`.
1. Route, nav, trang có đang tải, lỗi tải, chưa có workspace (AC-10, AC-11, một phần AC-20) + unit router, nav.
2. `api.ts`, logic thuần: đọc response, trạng thái workspace → câu và lối đi, `SelectionProblem` → câu và chỗ hiện, tìm theo tên, ghép lựa chọn (+ test).
3. Danh sách, workspace chưa đọc được, channel không chọn được, ô tìm (AC-12 tới AC-15).
4. Store lựa chọn, phần đã chọn, ô ngày (AC-16, AC-17, AC-19) + test store.
5. Kiểm tra lựa chọn, tải lại (AC-18, AC-20).
6. Docs theo mục "Docs sửa cùng code"; Có gì mới (`audience: "admin"`).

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
| 175f-1 Phân tích | 2026-12-24 | Analyst bổ sung AC-10 tới AC-20, D-7 tới D-14. Thiếu hai phần harness cho Slack giả. E2e khoá phải sửa: 173 dòng 193, 174 dòng 277. Không có câu hỏi chặn |
| 175f GATE 1 | 2026-12-24 | Orchestrator duyệt AC-10 tới AC-20, D-7 tới D-14 theo quyền user cấp; không nhận đề xuất nới e2e 173, 174. Kế: design |
| 175f-2 Design, GATE 2 | 2026-12-24 | Canvas 19 khung ở mục UI. Orchestrator duyệt theo quyền user cấp, nhận cả 12 chỗ lệch; AC-13 (`needs_reentry`), AC-15 (khoảng trắng như "-") sửa chữ theo. Kế: e2e, cùng hai phần harness |
| 175f-3 Khoá hành vi, GATE 3 | 2026-12-24 | `e2e/specs/175-slack-channel-selection.spec.ts` 53 test, orchestrator tự chạy: đỏ cả 53 vì chưa có màn. Khoá theo quyền user cấp, khoá lại 173 AC-10 và 174 AC-14 (thêm một mục nav). Harness thêm `/slack/channels` và `token?` cho `/slack/fail` |
| 175f-4 Implement | 2026-12-24 | `tools/slack-catchup/features/channel-selection`; `mayTakeFocus` dời xuống `shared/`. E2e AC-20 "luồng đẩy nối lại" sai: đếm `/api/events` qua `page`, mà luồng chạy trong SharedWorker nên luôn 0; orchestrator bỏ bộ đếm, giữ kiểm nối lại phía server, khoá lại theo quyền user cấp |
| 175f-5 Verify | 2026-12-24 | Mọi bước của `pnpm verify`: 1292/1293 e2e; ca đỏ là 092 AC-9 "Banner tới giờ" (Worklog, không đụng tới), chạy lại 8/8 xanh nên nghi chập chờn, chưa rõ nguyên nhân. Sau các sửa bên dưới: typecheck, unit web, 175 53/53. Verify đủ lần nữa gộp vào 176f |
| 175f-6 Review | 2026-12-24 | Một must-fix (lỗi kiểm về muộn giật focus sang nút "Bỏ", gõ tiếp là mất channel), một should-fix (tải lại huỷ lần kiểm không báo), hai nit (danh sách theo tài khoản, nhãn "Riêng tư"): đã sửa, hai mục đầu đã dựng lại trên trình duyệt |
| 175f-5b Dùng thử | 2026-12-24 | Vai vừa nghỉ về: làm được, trừ channel bị chặn (đúng thiết kế). Sửa: câu "tạm chưa cho gửi" gây hiểu là lỗi nhất thời, đổi thành "không gửi tới AI. Hãy đọc channel này trên Slack." và khoá lại e2e. Chuyển sang 176f: lỗi ngày bị cắt khi khung cuộn bên trong. Để lại: F5 mất lựa chọn (D-9); "đến ngày" là hôm nay (D-12); nối xong workspace không có lối quay lại |
| 175f-6b Có gì mới | 2026-12-24 | Có note, orchestrator viết theo khuôn 174 |
