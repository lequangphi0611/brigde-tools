# 174 — Kết nối Slack bằng token cho từng workspace (174b, 174f)

- Trạng thái: in-progress (174b xong; 174f đang làm)
- Tool: slack-catchup
- Context: catchup (kết nối Slack)
- Cần UI: có (174f)
- Phần: 174b (backend, API): AC-1 tới AC-13. 174f (giao diện, và mở dán token qua LAN): AC-14 tới AC-28, thay AC-9; lộ trình `docs/product/tools/slack-catchup/roadmap.md`

## User story
Là người dùng Slack Catchup, tôi muốn dán token Slack chỉ đọc của mình cho từng workspace admin đã cho phép, để tool đọc được channel của tôi mà token được giữ kín, và tôi thay hay xoá được bất cứ lúc nào.

## Hành trình
1. Mở màn kết nối (174f), từ máy nào cũng được (174f thay "trên máy chạy app"): thấy mọi workspace admin đã khai, cái nào chưa kết nối.
2. Tạo app Slack từ manifest chỉ đọc (vision mục 6), copy token, dán vào đúng workspace. App hỏi Slack một lần rồi mới lưu.
3. Dán nhầm token của workspace kia, token có quyền thừa, hay token đã thu hồi: app nói rõ lý do, không lưu, kết nối cũ (nếu có) giữ nguyên.
4. Về sau token bị thu hồi hoặc đổi quyền: bấm Kiểm tra (174f), hoặc lúc tạo memo (176), app chuyển sang "cần nhập lại".
5. Thôi dùng: Xoá token trong app, rồi tự thu hồi trên Slack.

**Bổ sung 174f.** Vai: người dùng Slack Catchup. Hiện là admin (`docs/product/users.md`); sau này là member qua LAN, nên màn viết cho người chưa biết app.
- **Vào từ đâu:** sidebar "Slack Catchup" > "Kết nối Slack" (`/slack-catchup/connections`).
- **Lần đầu:** chưa có token nào thì hướng dẫn mở sẵn; admin chưa khai workspace thì trang nói cần chờ admin.
- **Biết đã xong:** mỗi workspace cần đọc hiện "Đã kết nối" kèm dạng che.
- **Khi lỗi:** câu lỗi nằm ở đúng workspace, nói cách sửa trên Slack hay trong app; kết nối cũ không mất.
- **Dễ sai:** lấy nhầm bot token; dán nhầm workspace; tưởng xoá trong app là đã thu hồi.

## Acceptance criteria

```gherkin
Scenario: AC-1 Dạng token
  When gửi chuỗi không bắt đầu bằng "xoxp-" (vd bot token)
  Then 400 token_not_user; sai ký tự hay độ dài: 400 token_invalid
  And không gọi Slack, không tạo khoá chủ, không ghi gì

Scenario: AC-2 Kiểm với Slack trước khi lưu
  When gửi token đúng dạng cho một workspace trong danh sách
  Then gọi auth.test đúng một lần, không gọi method nào khác
  And scope không đọc được: scope_unreadable; có scope ngoài danh sách cho phép: scope_extra kèm tên scope; thiếu scope đọc: scope_missing kèm tên scope
  And token cài cho cả tổ chức (is_enterprise_install): org_wide_token
  And host của auth.test khác host workspace: workspace_mismatch, kèm id workspace khác trong danh sách nếu token thuộc workspace đó
  And mọi từ chối: 422 slack_check_failed, không ghi gì, kết nối cũ giữ nguyên

Scenario: AC-3 Cùng một tổ chức
  Given domain dạng <tổ chức>.enterprise.slack.com
  Then token không có enterprise_id: enterprise_missing
  And enterprise_id khác một kết nối khác đang có: enterprise_mismatch
  And domain dạng <tên>.slack.com thì không xét enterprise_id

Scenario: AC-4 Slack không trả lời được
  Then token bị Slack từ chối (invalid_auth, token_revoked…): token_rejected
  And bị giới hạn tần suất: slack_rate_limited kèm retryAfterSec; mạng hỏng: slack_unreachable; còn lại: slack_error
  And không tự gọi lại, không lưu

Scenario: AC-5 Niêm phong
  When lưu được
  Then bảng chỉ có dạng niêm phong (AES-256-GCM) và dạng che "…" + 4 ký tự cuối
  And giá trị niêm phong gắn với người và workspace: chép sang người khác, workspace khác hay loại bí mật khác thì không mở được
  And không ghi được khoá chủ: 500 secret_store_unavailable, không lưu

Scenario: AC-6 Xem kết nối
  Then GET trả mọi workspace trong danh sách, mỗi cái not_connected, connected hoặc needs_reentry kèm lý do
  And chỉ kết nối của chính người gọi; không gọi Slack
  And mất, hỏng hay đổi khoá chủ: needs_reentry secret_unreadable

Scenario: AC-7 Kiểm tra lại token đã lưu
  Then chạy lại đúng các bước của AC-2, AC-3
  And Slack từ chối token: needs_reentry slack_rejected; scope đổi: scope_changed; workspace hay tổ chức lệch: workspace_changed
  And Slack không trả lời được: giữ nguyên trạng thái, 200 kèm check.ok = false
  And kiểm đạt: connected, checkedAt mới, kể cả khi trước đó cần nhập lại
  And token được thay trong lúc đang kiểm: kết quả cũ không ghi đè lên token mới

Scenario: AC-8 Thay và xoá
  When lưu token mới cho workspace đã kết nối
  Then token cũ mất hẳn khỏi bảng, chỉ còn token mới
  When xoá
  Then hàng kết nối mất hẳn (không xoá mềm), không gọi Slack; xoá lại vẫn 200

Scenario: AC-9 Dán token từ máy khác (174f thay; 174b chặn bằng 403 connect_local_only, user bỏ 2026-12-24)
  When PUT token từ địa chỉ không phải loopback, app mở bằng host admin đã khai, phiên hợp lệ
  Then xử lý y như trên máy chạy app; xem, kiểm tra, xoá cũng vậy
  And host không khai 403 forbidden_host, chưa đăng nhập 401, thiếu Content-Type JSON 415: không gọi Slack, không ghi gì

Scenario: AC-10 Gỡ workspace
  When admin xoá workspace còn kết nối của bất kỳ ai mà chưa xác nhận (178: có xác nhận thì xoá mọi kết nối ở đó)
  Then 409 workspace_in_use, không xoá gì
  When workspace bị xoá trong lúc đang hỏi Slack
  Then 404 workspace_not_found, không lưu

Scenario: AC-11 Không lộ
  Then log, response, thông báo lỗi không có token; response chỉ có dạng che
  And log chỉ có mã, userId, id workspace: không domain, host, team id, user id Slack, tên scope
  And mọi response no-store; lỗi bất ngờ: 500 internal

Scenario: AC-12 Quyền
  Then route xem là read, route ghi là self: chỉ thao tác trên kết nối của chính người gọi, không route nào nhận userId
  And tool còn ở ADMIN_ONLY_TOOLS nên member nhận 403 ở mọi route; chưa đăng nhập 401

Scenario: AC-13 Cho bước đọc channel và tạo memo
  Then SlackCredentials.forUser(userId, workspaceId) trả token bản rõ, workspace, mã người Slack chỉ khi connected
  And SlackCredentials.verify kiểm lại scope và workspace như AC-7 (176 gọi trước mỗi lần tạo memo)
```

### Giao diện (174f)
Câu chữ chính xác do bước design chốt. "Câu lỗi riêng" = mỗi mã một câu tiếng Việt, nói cách sửa, không hiện mã thô. Chữ không giả định người đọc là admin.

```gherkin
Scenario: AC-14 Vào màn từ shell
  Given admin đã đăng nhập
  Then nhóm "Slack Catchup" có đúng hai mục theo thứ tự "Kết nối Slack", "Cài đặt Slack" (174f thay "đúng một mục" của 173 AC-10)
  When bấm "Kết nối Slack"
  Then URL là /slack-catchup/connections, chỉ mục đó được đánh dấu là trang hiện tại, tiêu đề trang là "Kết nối Slack"

Scenario: AC-15 Member hiện chưa dùng được
  Given member được cấp tool khác
  Then sidebar không có nhóm "Slack Catchup"
  When mở thẳng /slack-catchup/connections
  Then thấy trang chưa được cấp quyền với data-tool = slack-catchup, data-reason = tool; trình duyệt không gọi /api/slack-catchup/*
  And route này chỉ kiểm quyền dùng tool, không đòi admin; mục nav không khai chỉ admin

Scenario: AC-16 Xem kết nối của tôi
  Given có workspace A (tôi đã kết nối) và B (chưa kết nối; một người khác đã kết nối)
  When mở trang
  Then hai workspace hiện theo thứ tự thêm, mỗi cái có tên, địa chỉ và trạng thái bằng chữ: A "Đã kết nối", B "Chưa kết nối"
  And A hiện token dạng che "…" + 4 ký tự cuối, lúc lưu và lúc kiểm gần nhất theo giờ Việt Nam
  And mở hay tải lại trang không gọi Slack

Scenario: AC-17 Chưa có workspace nào
  Then trang nói chưa có workspace nào được phép và cần admin thêm; không có ô dán token
  And chỉ người là admin thấy thêm link tới "Cài đặt Slack"

Scenario: AC-18 Lưu token lần đầu
  Given workspace chưa kết nối
  Then ô dán token hiện sẵn, che chữ khi gõ; ô trống thì chưa bấm lưu được
  When dán token đúng rồi lưu
  Then workspace đó thành "Đã kết nối" với dạng che, có câu báo đã lưu, ô trống lại, tải lại vẫn vậy; workspace khác không đổi

Scenario: AC-19 Token sai dạng
  When lưu "xoxb-…" (token_not_user) hoặc "xoxp-ngan" (token_invalid)
  Then câu lỗi riêng ở đúng workspace đó, vẫn "Chưa kết nối"; Slack không được gọi; sửa rồi lưu lại được

Scenario Outline: AC-20 Kiểm với Slack không đạt
  When lưu token mà server trả slack_check_failed với <lý do>
  Then câu lỗi riêng ở đúng workspace đó, không lưu gì; đang có kết nối thì kết nối giữ nguyên và câu lỗi nói vậy
  Examples:
    | lý do               | câu lỗi phải có                                                          |
    | token_rejected      | Slack không nhận token; chép lại hoặc cài lại app để lấy token mới        |
    | scope_extra         | tên các quyền thừa; sửa app về đúng manifest rồi cài lại                  |
    | scope_missing       | tên các quyền thiếu; thêm theo manifest rồi cài lại                       |
    | scope_unreadable    | app không đọc được danh sách quyền nên không nhận                         |
    | org_wide_token      | token cài cho cả tổ chức; cài app vào từng workspace                      |
    | workspace_mismatch  | tên workspace mà token thuộc về; không có trong danh sách thì nói vậy     |
    | enterprise_missing  | token không thuộc tổ chức Slack đang dùng                                 |
    | enterprise_mismatch | token thuộc tổ chức khác các kết nối đang có                              |
    | slack_rate_limited  | số giây phải chờ nếu Slack có trả                                         |
    | slack_unreachable   | app chưa gọi được tới Slack; token chưa bị kết luận là sai                |
    | slack_error         | Slack trả lỗi khác; thử lại sau                                           |
  And workspace_mismatch không tự lưu sang workspace kia

Scenario: AC-21 Thay token
  Given workspace đã kết nối
  When mở phần thay token, dán token mới rồi lưu
  Then dạng che và lúc lưu là của token mới, tải lại vẫn vậy
  When mở phần thay rồi huỷ
  Then không gửi gì, chữ đã dán mất, kết nối giữ nguyên

Scenario: AC-22 Kiểm tra lại
  Given workspace đã kết nối
  When bấm kiểm tra và Slack nhận token
  Then trang báo token còn dùng được, lúc kiểm gần nhất là giờ mới
  When Slack không trả lời được (slack_rate_limited, slack_unreachable, slack_error) hoặc không đọc được quyền (scope_unreadable)
  Then báo lý do và nói kết nối giữ nguyên; trạng thái vẫn "Đã kết nối"
  When Slack từ chối token, quyền đổi, hoặc workspace lệch
  Then trạng thái thành "Cần nhập lại" kèm lý do; quyền đổi thì kết quả kiểm nêu tên quyền

Scenario Outline: AC-23 Cần nhập lại
  Given kết nối ở needs_reentry với <lý do>
  When mở trang
  Then trạng thái "Cần nhập lại", câu giải thích riêng cho <lý do>, dạng che của token cũ, ô dán token hiện sẵn, và nút xoá
  And lưu token đúng thì về "Đã kết nối", hết câu giải thích
  Examples:
    | lý do             | có nút kiểm tra |
    | slack_rejected    | có              |
    | scope_changed     | có              |
    | workspace_changed | có              |
    | secret_unreadable | không           |
  And nút kiểm tra đạt (vd. đã sửa quyền trên Slack) thì về "Đã kết nối" mà không phải dán lại

Scenario: AC-24 Xoá token
  When bấm xoá
  Then hộp xác nhận nêu tên workspace, nói app ngừng đọc Slack ở đó và token trên Slack vẫn sống tới khi tự thu hồi; chưa gửi gì
  When huỷ hoặc bấm Escape
  Then hộp đóng, kết nối giữ nguyên
  When xác nhận
  Then workspace thành "Chưa kết nối", tải lại vẫn vậy, workspace khác giữ nguyên; trang nhắc thu hồi token trên Slack và chỉ tới hướng dẫn
  And xoá lỗi: hộp còn mở, câu lỗi trong hộp, kết nối giữ nguyên, thử lại được

Scenario: AC-25 Hướng dẫn tạo app Slack và thu hồi token
  Then trang có hướng dẫn từng bước tạo app từ manifest, cài vào đúng workspace và lấy user token xoxp-, nói mỗi workspace một app và một token
  And nhắc kiểm màn xin quyền của Slack chỉ có quyền xem, và không gửi token cho ai
  And manifest hiện đủ nguyên văn, đúng 5 quyền đọc của ALLOWED_SLACK_USER_SCOPES, không có quyền bot
  When bấm chép manifest
  Then bộ nhớ tạm có đúng manifest và trang báo đã chép; trình duyệt không cho chép (mở qua HTTP trong LAN) thì manifest được chọn sẵn và trang bảo nhấn Ctrl+C
  And có phần riêng nói cách thu hồi token trên Slack, nói rõ xoá trong app không thu hồi
  And chưa có kết nối nào thì hướng dẫn mở sẵn; đã có thì thu gọn, mở lại được

Scenario: AC-26 Token không hiện lại
  When lưu token xong, tải lại trang
  Then token đầy đủ không có trong DOM, URL, response, localStorage, sessionStorage hay console; chỉ có dạng che
  And khi lưu không đạt, ô giữ token dưới dạng che chữ để thử lại; rời trang thì mất

Scenario: AC-27 Dán token từ máy khác
  Given trang mở từ địa chỉ không phải loopback
  Then màn giống hệt lúc mở trên máy chạy app, có ô dán token, lưu được
  And ở mọi nơi, trang có sẵn một dòng nói app chạy HTTP nên token đi qua mạng LAN không được mã hoá, và token được mã hoá khi lưu

Scenario: AC-28 Đang tải, lỗi tải, đang gửi, lỗi gửi
  Then lần tải đầu chưa xong: báo đang tải; tải lỗi: khối lỗi có nút "Thử lại", bấm khi server ổn thì hiện danh sách
  And đang lưu hay kiểm tra một workspace: mọi nút ghi của workspace đó không bấm được, chỉ một request đi; workspace khác vẫn dùng được
  And lỗi mạng, 500 hay mã lạ: câu lỗi chung ở đúng workspace; secret_store_unavailable: câu riêng nói app chưa cất được token; dữ liệu đang hiện còn nguyên, thử lại được
  And workspace vừa bị gỡ (workspace_not_found): trang nói workspace không còn và danh sách bỏ nó
  And bấm kiểm tra khi token vừa bị xoá hoặc không mở được ở nơi khác (not_connected, secret_unreadable): danh sách tải lại và hiện đúng trạng thái mới
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-4 | unit | `…/domain/slack-connection.test.ts`, `…/application/slack-connections.test.ts` |
| AC-5 | unit | `…/application/slack-connections.test.ts`, `…/infrastructure/sqlite-slack-connection-repository.test.ts` |
| AC-6, AC-7, AC-8, AC-13 | unit | `…/application/slack-connections.test.ts` |
| AC-9, AC-11, AC-12 | unit | `apps/app/src/server/slack-connection-api.test.ts`, `apps/app/src/server/api-route.test.ts` |
| AC-10 | unit | `…/application/source-settings.test.ts`, `…/application/slack-connections.test.ts` |
| AC-14, AC-15 | e2e + unit web | `e2e/specs/174-slack-connections.spec.ts`; `apps/app/web/src/app/router.test.ts`, `apps/app/web/src/app/identity/tool-access.test.ts` |
| AC-16, AC-18, AC-19, AC-21, AC-24, AC-26, AC-27, AC-28 | e2e | như trên |
| AC-17 | e2e (admin); unit web: người không phải admin không thấy link | như trên; `slack-connections-logic.test.ts` của feature |
| AC-20, AC-22, AC-23 | e2e mọi dòng trong bảng; unit web: mã → câu, trạng thái → phần hiện, mã lạ, `retryAfterSec` null, id workspace không có trong danh sách | như trên |
| AC-25 | e2e (chép được, và không chép được); unit: quyền trong manifest khớp server | như trên; unit server đọc `slack-app-manifest.ts` |
| Ranh giới code | unit | `apps/app/src/architecture.test.ts` (L16, L19) |

`…` = `apps/app/src/tools/slack-catchup/contexts/catchup`.

## Vòng đời của token

| Lúc | Token ở đâu, dưới dạng gì |
|---|---|
| Dán | Thân `PUT` từ trình duyệt, tối đa 2 KiB. Từ máy khác thì đi qua LAN bằng HTTP, **không mã hoá** (174f, user chấp nhận 2026-12-24 như Jira PAT và key AI). Không ở URL, không ở log |
| Kiểm | Trong bộ nhớ của một request; chỉ gửi trong header `Authorization` tới `https://slack.com/api/auth.test` (ADR-0070) |
| Lưu | `catchup_connection.sealed_token`: AES-256-GCM, AAD `bt-slack:v1:user_token:user:<id>:workspace:<id>`; khoá chủ nằm ngoài `app.db` và `backups\` (ADR-0043). Cạnh đó là dạng che `…WXYZ` ở dạng rõ |
| Hiện | Chỉ dạng che. Không route nào trả token |
| Dùng | Chỉ `slack-credentials.ts` mở niêm phong, mỗi lần dùng đọc lại, không cache |
| Xoá | Xoá hẳn hàng. Bản đã niêm phong có thể còn trong bản sao lưu cũ của `app.db` (và trong trang trống của file tới khi SQLite dùng lại); đọc nó vẫn cần khoá chủ |
| Thu hồi | App không gọi method thu hồi của Slack (ADR-0070): người dùng tự gỡ app hoặc thu hồi token trên Slack. Đây là cách duy nhất làm token đã lộ hết tác dụng |

## Hợp đồng API (cho 174f)
Tool `slack-catchup`, `Cache-Control: no-store`. Route ghi cần `Content-Type: application/json`, thân tối đa 2 KiB (DELETE nhận không thân). `:workspaceId` là `id` trong danh sách workspace. Route ghi 2xx trả **cả** `ConnectionsView`.

| Route | Mức | Thân | Lỗi riêng |
|---|---|---|---|
| `GET /api/slack-catchup/connections` | `read` | – | – |
| `PUT /api/slack-catchup/connections/:workspaceId` | `self` | `{ "token": string }` | 400 `token_not_user`, `token_invalid`; 404 `workspace_not_found`; 422 `slack_check_failed` kèm `check`; 500 `secret_store_unavailable` |
| `POST /api/slack-catchup/connections/:workspaceId/check` | `self` | `{}` | 404 `workspace_not_found`; 409 `not_connected`, `secret_unreadable` |
| `DELETE /api/slack-catchup/connections/:workspaceId` | `self` | không thân hoặc `{}` | 404 `workspace_not_found` |

Lỗi chung: 400 `invalid_input`, 401 `unauthenticated`, 403 `forbidden`, 415 `unsupported_media_type`, 500 `internal`. Route của 173 `DELETE /api/slack-catchup/admin/workspaces/:id` có thêm 409 `workspace_in_use`.

174f bỏ mã `connect_local_only` và trường `canConnectHere` (174b có).

```ts
interface ConnectionsView {
  connections: ConnectionView[];  // mọi workspace trong danh sách, theo thứ tự thêm
}
type ConnectionView = { workspaceId: number; name: string; host: string } & (
  | { state: "not_connected" }
  | { state: "connected"; tokenHint: string; savedAt: string; checkedAt: string }
  | { state: "needs_reentry"; reason: "slack_rejected" | "scope_changed" | "workspace_changed" | "secret_unreadable"; tokenHint: string; savedAt: string; checkedAt: string }
);
// Thân 422 của PUT: { error: "slack_check_failed", check: CheckFailure }
// Thân 200 của POST …/check: ConnectionsView & { check: { ok: true } | ({ ok: false } & CheckFailure) }
type CheckFailure =
  | { reason: "scope_extra" | "scope_missing"; scopes: string[] }
  | { reason: "workspace_mismatch"; matchesWorkspaceId: number | null }
  | { reason: "slack_rate_limited"; retryAfterSec: number | null }
  | { reason: "token_rejected" | "scope_unreadable" | "org_wide_token" | "enterprise_missing" | "enterprise_mismatch" | "slack_unreachable" | "slack_error" };
```

Cho 174f:
- `workspace_mismatch` có `matchesWorkspaceId`: nói "token này của workspace X", đừng tự lưu sang đó.
- `scope_extra`: chỉ người dùng sửa app Slack về đúng manifest rồi cài lại; `scopes` là tên scope thừa, in ra được.
- Ô dán token: `type="password"`, `autocomplete="off"`, xoá giá trị khỏi state khi lưu xong (174f thay "ngay sau khi gửi", xem D-12).
- Sau khi Xoá, nhắc tự thu hồi token trên Slack (mục "Vòng đời của token").
- App fake có sẵn hai workspace giả (`FAKE_SLACK_WORKSPACES`, `apps/app/src/tools/slack-catchup/test-harness/fake-slack-gateway.ts`) để thử; route `/__test__` điều khiển Slack giả: mục "Dựng trạng thái trong e2e".

Cho 175b (đã làm, spec 175), 176b:
- Lấy token bằng `SlackCredentials.forUser(userId, workspaceId)` mỗi lần dùng; không giữ lại, không tự mở niêm phong.
- Slack trả lỗi giữa chừng: gọi `reportFailure(credential, failure)`; chỉ lỗi "token bị từ chối" mới chuyển sang cần nhập lại.
- 176b gọi `verify(userId, workspaceId)` trước mỗi lần tạo memo (ADR-0070). `slackUserId` của credential là mã người đọc memo.
- 178b: gỡ workspace trọn luồng thay chỗ chặn `workspace_in_use` (đã làm, spec 178).

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`): Kết nối Slack (`SlackConnection`), Trạng thái kết nối Slack (`SlackConnectionState`), Kiểm token Slack (`checkSlackAuth`), Credential Slack (`SlackCredential`). Loại bí mật mới `slack`/`user_token`.
- Context `catchup`: domain `slack-connection.ts`; application `slack-credentials.ts`, `slack-connections.ts`, port `slack-connection-repository.port.ts`; infrastructure `sqlite-slack-connection-repository.ts`; HTTP `tools/slack-catchup/http/slack-connection-api.ts`.
- Bảng `catchup_connection` (migration 0049). Không event.
- ADR: ADR-0070 "Bổ sung 174", ADR-0043 "Ghi nhận khi triển khai (174)".

## Tác động (174f)
### Backend: bỏ chặn dán token qua LAN
- **Mức bảo vệ của Jira PAT và key AI** (đọc trong code): không route nào xét loopback. Cả hai dựa vào lớp chung: `Host` phải là loopback hoặc host admin khai ở `lan.hosts` (`apps/app/src/server/app.ts:50-54`, 403 `forbidden_host`); cổng phiên và quyền tool (`createAccessGate`); cookie `HttpOnly; SameSite=Lax`; bắt buộc `Content-Type: application/json` nên trang lạ phải qua preflight mà server không trả CORS (`api-route.ts:165-169`); trần thân; `no-store`. Không có kiểm `Origin` hay token CSRF riêng.
- **Route Slack đã qua đúng các lớp đó** (`PUT` là `self`, thân 2 KiB, `no-store`). Bỏ chặn loopback là ngang Jira và AI, không cần thêm lớp.
- **Sửa:** `apps/app/src/tools/slack-catchup/http/slack-connection-api.ts` bỏ `isLocalRequest`, `connect_local_only`, `canConnectHere` (dòng 10-11, 22, 31, 36); `apps/app/src/composition-root.ts` bỏ dòng 911, tham số `clientAddress` của `wireSlackCatchup` (khai và hai nơi gọi, dòng 1692, 1877) và import `isLoopbackAddress`.
- **Unit đổi:** `apps/app/src/server/slack-connection-api.test.ts`: bỏ `canConnectHere` ở dòng 66-70, 99; test AC-9 (dòng 93-103) thành "dán được từ `192.168.1.20`"; thêm: host không khai 403, chưa đăng nhập 401, thiếu JSON 415, cả ba không gọi Slack.

### Web
- **Feature mới** `apps/app/web/src/tools/slack-catchup/features/slack-connections/` theo khuôn `source-settings` và `jira-connection`: `api.ts`, `use-slack-connections.ts`, copy, logic thuần có test, trang, thẻ workspace, hộp xoá, khối hướng dẫn, `slack-app-manifest.ts` (một hằng chuỗi).
- **Route** `/slack-catchup/connections`, `beforeLoad` chỉ gọi `requireTool("slack-catchup")`. **Nav** đứng trước "Cài đặt Slack": nhãn "Kết nối Slack", `IconPlug`, testid `nav-catchup-connections`, không `adminOnly`. Tool vẫn `system: true`.
- **Dữ liệu:** query `["slack-catchup", "connections"]`, tải lại khi quay lại cửa sổ; mỗi lần ghi xong, kể cả lỗi, thì `invalidateQueries`. Token chỉ ở state của ô và một `PUT`; không vào cache của React Query (đọc qua ref trong `mutationFn` như `use-jira-connection.ts`).
- **Mã lỗi 5xx:** `api.ts` của 173f gộp mọi 5xx thành `network`; ở đây phải giữ riêng `secret_store_unavailable`.
- **Dùng chung:** `use-copy.ts` đang ở `apps/app/web/src/app/admin/invites/`, tool không được import `app/`: dời sang `shared/lib/` (ba nơi đang dùng: `CreateInviteForm`, `InviteRow`, `TempPasswordResult`). `use-focus-request.ts` dời từ `source-settings` sang `tools/slack-catchup/shared/`.
- **Manifest không trôi khỏi server:** unit phía server đọc chữ của `slack-app-manifest.ts` và khối YAML trong vision, so danh sách quyền với `ALLOWED_SLACK_USER_SCOPES`.
- **Unit web đổi:** `apps/app/web/src/app/router.test.ts:28-33` (đang khoá `/slack-catchup/connections` là chưa có route).

### E2E đã khoá phải sửa
- `e2e/specs/173-slack-catchup-settings.spec.ts:193` (AC-10): `["nav-catchup-settings"]` thành `["nav-catchup-connections", "nav-catchup-settings"]`. Khoá lại cùng lúc với e2e của 174. Các e2e khác đếm mục nav đều lọc theo tool khác nên không đỏ (đã rà).

### Dựng trạng thái trong e2e
Có sẵn: domain, workspace, kết nối qua API thật; `harness.setAiMasterKey("lost")` cho `secret_unreadable` (chung khoá chủ); `setClientAddress("192.168.1.20")` cho AC-27; `setClock` cho lúc kiểm; tài khoản admin thứ hai cho AC-16; token của workspace kia cho `workspace_mismatch`; token `xoxp-` lạ cho `token_rejected`; `page.route` cho đang tải, đang gửi, lỗi mạng, 500, `secret_store_unavailable`.

**Thiếu, phải thêm trước khi viết e2e** (`apps/app/src/tools/slack-catchup/test-harness/routes.ts`, chỉ nhánh fake; ghi vào `docs/architecture/testing-harness.md`):

| Route | Để làm gì |
|---|---|
| `POST /__test__/slack-catchup/slack/workspace` `{ token, scopes?, url?, enterpriseId?, isEnterpriseInstall? }` | Đổi câu trả lời `auth.test` của workspace giả giữ token đó: năm lý do về scope và tổ chức, `scope_changed`, `workspace_changed` |
| `POST /__test__/slack-catchup/slack/fail` `{ failures: SlackCallFailure[] }` | Xếp lỗi cho lời gọi kế tiếp: `rate_limited`, `unreachable`, `slack_error`, `token_revoked` lúc kiểm lại |
| `GET /__test__/slack-catchup/slack` → `{ authTests }` | Đếm `auth.test`: mở trang không gọi, token sai dạng không gọi, mỗi lần lưu đúng một lần |

Thân strict, sai thì 400 `invalid_body`; không trả token. `/__test__/reset` phải đưa `FakeSlackGateway` về `FAKE_SLACK_WORKSPACES`, xoá hàng lỗi và bộ đếm (hiện `/reset` không đụng tới nó). Thêm ba hàm tương ứng ở `e2e/support/harness.ts`.

### Docs sửa cùng code
- `docs/product/tools/slack-catchup/README.md`: dòng 3, mục "Màn hình", "Thư mục code", và dòng 51 (đang nói chỉ dán được bằng `localhost`).
- `apps/app/web/CLAUDE.md` nếu dời `use-copy.ts`; `docs/architecture/testing-harness.md`; lộ trình đánh ✅.
- Đã sửa ở bước phân tích: ADR-0070, vision mục 6, nhật ký vision và lộ trình.

## UI (174f)
Chờ bước design.

## Quyết định thiết kế (orchestrator tự chốt theo quyền uỷ; user xác nhận cuối chiến dịch)
- **D-1 (174f thay bằng D-9) Chỉ nhận token khi mở app trên chính máy chạy app** (`connect_local_only`). App LAN chạy HTTP nên token đi dạng rõ trên mạng; vision để câu "dán token qua LAN có chấp nhận được không" cho M4. Từ chối là lựa chọn an toàn tới khi user trả lời.
- **D-2 Từ chối token cài cho cả tổ chức** (`org_wide_token`): token này đọc được nhiều workspace, vượt danh sách admin cho phép. Số đo workspace 1 là `enterpriseInstall=no` nên không chặn nhầm cách đang dùng.
- **D-3 Thiếu scope cũng không lưu**, dù 170 chỉ báo: thiếu `groups:*` thì memo thiếu channel riêng tư mà người dùng không biết.
- **D-4 `enterprise_id` so với kết nối của mọi người**, không chỉ của mình: danh sách workspace là chung.
- **D-5 Kiểm đạt thì tự về `connected`**: kiểm lại chạy đủ các bước như lúc lưu, bắt dán lại chính token đó là thừa.
- **D-6 Không gắn cố định người Slack với tài khoản app** (Jira ở 089 có): chỉ admin dùng, và một người có thể cần đổi token giữa hai lần. Xét lại ở M4.
- **D-7 Route kết nối là `self`, `read`, không `adminOnly`**: dữ liệu của chính người gọi. Member vẫn bị chặn ở cổng cho tới khi tool rời `ADMIN_ONLY_TOOLS`.
- **D-8 Không giới hạn số lần thử**: mỗi lần lưu hay kiểm chỉ một request tới Slack, và chỉ admin gọi được.

174f:
- **D-9 Dán token qua LAN được** (user chốt 2026-12-24: "Cho phép dán token qua lan. Vì jira và AI đang làm như vậy"). Bảo vệ ngang Jira PAT và key AI, kèm dòng nói HTTP không mã hoá. Ghi ở ADR-0070 "Bổ sung 174f".
- **D-10 Bỏ hẳn `canConnectHere`** thay vì luôn trả `true`: chưa có màn nào dùng.
- **D-11 Dòng HTTP hiện tĩnh, ở mọi nơi mở**, như trang Key AI; không đoán người dùng có đang ở LAN.
- **D-12 Lưu không đạt thì ô giữ token** (che chữ), như Jira: lỗi tạm của Slack không bắt đi chép lại token. Lưu xong, huỷ hoặc rời trang thì mất.
- **D-13 Đã kết nối thì ô dán nằm sau nút "Thay token"**: có thể tới 10 workspace, hiện mọi ô thì khó đọc.
- **D-14 `secret_unreadable` không có nút kiểm tra**: server luôn trả 409, chỉ dán lại mới xong. Ba lý do kia có, vì kiểm đạt thì tự hết (D-5).
- **D-15 Tên mục** "Kết nối Slack"; member hiện gặp trang chưa được cấp quyền có sẵn, không làm biến thể mới.
- **D-16 Hướng dẫn chỉ có chữ**, không ảnh chụp: giao diện Slack đổi thì ảnh sai nhanh hơn, và ảnh thật dễ lộ tên công ty.

advisor (174f): bỏ qua, một hướng rõ theo khuôn Jira, user đã chốt phần bảo mật.
advisor (174b): bỏ qua lượt agent riêng (phiên này không mở subagent); mẫu theo ADR-0043 và Jira PAT (089).

## Ngoài phạm vi
- (174f) Mở tool cho member (M4), HTTPS, thu hồi token hộ người dùng, ảnh trong hướng dẫn; danh sách channel (175b); gỡ workspace trọn luồng (178b).
- OAuth, xoay vòng token, thu hồi token qua API Slack, cấp tool cho member.
- Ba đề xuất kỹ thuật SDK cho 176b (spec 173): user chốt sau đó, làm ở 176b.

## Câu hỏi mở
- [ ] `auth.test` của workspace 2 trả host và `enterprise_id` nào (chưa đo).
- [x] Mã lỗi "token bị từ chối" đã đối chiếu [trang `auth.test`](https://docs.slack.dev/reference/methods/auth.test/) (tài liệu chính thức của Slack, đọc 2026-12-24); mã khác rơi vào `slack_error`, không đánh dấu token hỏng.
- [ ] (174f) Tên nút trên trang quản lý app Slack (tạo từ manifest, cài, chỗ lấy User OAuth Token, thu hồi mọi token): **cần kiểm chứng**. Phiên này không mở được docs.slack.dev; mới thấy qua kết quả tìm kiếm rằng [FAQ của Slack](https://docs.slack.dev/faq/) có nhắc "Revoke all tokens". Cách kiểm: user làm theo hướng dẫn ở lần dán token đầu. Tới lúc đó, câu chữ mô tả việc cần làm, không phụ thuộc đúng từng nhãn nút.

## Kế hoạch implement
1. Domain `slack-connection.ts` (+ test).
2. Migration 0049, port và repository SQLite (+ test).
3. Application `slack-credentials.ts`, `slack-connections.ts`; chặn xoá workspace ở `source-settings.ts` (+ test).
4. HTTP, Slack giả nhiều workspace, composition root, `server/app.ts` (+ test route, phân quyền, L16, L19).
5. Docs: hướng dẫn tool, context, thuật ngữ, ADR, lộ trình, vận hành.

**174f:** route `/__test__` và hàm harness làm trước, cùng bước viết e2e (GATE 3), để e2e đỏ vì thiếu màn chứ không vì thiếu harness.
1. HTTP: bỏ chặn loopback (AC-9), unit đổi trước.
2. Khai route, nav; trang chỉ có tải, lỗi tải, danh sách trống (AC-14, AC-15, AC-17) + unit router.
3. `api.ts`, logic thuần: mã → câu, trạng thái → phần hiện (+ test).
4. Thẻ workspace: xem, lưu, thay (AC-16, AC-18 tới AC-21, AC-26, AC-27).
5. Kiểm tra lại, cần nhập lại, xoá (AC-22 tới AC-24, AC-28).
6. Dời `use-copy.ts`; khối hướng dẫn, manifest, thu hồi (AC-25) + unit so quyền.
7. Docs theo mục "Docs sửa cùng code"; `whats-new.json` với `tool: "app"`, `audience: "admin"`.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-24 | Orchestrator (phiên duet) tự viết spec theo `.claude/agents/analyst.md`; quyền uỷ toàn bộ nên tự duyệt GATE 1. User duyệt ADR-0070, ADR-0071 trước khi mở story |
| 2 Design | 2026-12-24 | Bỏ qua: phần `b` không có UI |
| 3 Khoá hành vi | 2026-12-24 | Bỏ qua: không e2e ở phần `b`, mọi AC khoá bằng unit |
| 4 Implement | 2026-12-24 | Orchestrator tự làm theo `.claude/agents/implementer.md` |
| 5 Verify | 2026-12-24 | Phiên duet không cài package. Tại chỗ: test của tool, route, L16/L19, migration chạy bằng Node với vitest tự viết ngoài repo và hono, zod có sẵn trên máy; typecheck bằng `tsc` có sẵn. Cổng chính là CI của PR #47 (typecheck, unit, e2e lock, e2e) |
| 6 Review | 2026-12-24 | Orchestrator tự đọc lại diff, không có agent review riêng |
| 6b Có gì mới | 2026-12-24 | Để 174f soạn: người dùng chưa thấy gì, story 174 chưa ✅ |
| 174f-1 Phân tích | 2026-12-24 | Analyst bổ sung AC-14 tới AC-28, thay AC-9 theo quyết định dán token qua LAN của user, ADR-0070 "Bổ sung 174f". Thiếu ba route harness cho Slack giả. E2e khoá phải sửa: 173 dòng 193. Không có câu hỏi phải hỏi user |
| 174f GATE 1 | 2026-12-24 | Orchestrator duyệt AC-9 (thay), AC-14 tới AC-28, D-9 tới D-16 và ADR-0070 "Bổ sung 174f" theo quyền user cấp. Kế: design |
