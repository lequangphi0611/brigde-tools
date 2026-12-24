# 174 — Kết nối Slack bằng token cho từng workspace (174b)

- Trạng thái: in-progress (174b xong; 174f chờ)
- Tool: slack-catchup
- Context: catchup (kết nối Slack)
- Cần UI: không
- Phần: 174b (backend, API). 174f làm màn kết nối, đọc mục "Hợp đồng API"; lộ trình `docs/product/tools/slack-catchup/roadmap.md`

## User story
Là người dùng Slack Catchup, tôi muốn dán token Slack chỉ đọc của mình cho từng workspace admin đã cho phép, để tool đọc được channel của tôi mà token được giữ kín, và tôi thay hay xoá được bất cứ lúc nào.

## Hành trình
1. Mở màn kết nối (174f) trên máy chạy app: thấy mọi workspace admin đã khai, cái nào chưa kết nối.
2. Tạo app Slack từ manifest chỉ đọc (vision mục 6), copy token, dán vào đúng workspace. App hỏi Slack một lần rồi mới lưu.
3. Dán nhầm token của workspace kia, token có quyền thừa, hay token đã thu hồi: app nói rõ lý do, không lưu, kết nối cũ (nếu có) giữ nguyên.
4. Về sau token bị thu hồi hoặc đổi quyền: bấm Kiểm tra (174f), hoặc lúc tạo memo (176), app chuyển sang "cần nhập lại".
5. Thôi dùng: Xoá token trong app, rồi tự thu hồi trên Slack.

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

Scenario: AC-9 Chỉ dán token trên máy chạy app
  When PUT token từ địa chỉ không phải loopback
  Then 403 connect_local_only, không dùng token đó, không gọi Slack
  And xem, kiểm tra, xoá vẫn dùng được từ máy khác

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

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-4 | unit | `…/domain/slack-connection.test.ts`, `…/application/slack-connections.test.ts` |
| AC-5 | unit | `…/application/slack-connections.test.ts`, `…/infrastructure/sqlite-slack-connection-repository.test.ts` |
| AC-6, AC-7, AC-8, AC-13 | unit | `…/application/slack-connections.test.ts` |
| AC-9, AC-11, AC-12 | unit | `apps/app/src/server/slack-connection-api.test.ts`, `apps/app/src/server/api-route.test.ts` |
| AC-10 | unit | `…/application/source-settings.test.ts`, `…/application/slack-connections.test.ts` |
| Ranh giới code | unit | `apps/app/src/architecture.test.ts` (L16, L19) |

`…` = `apps/app/src/tools/slack-catchup/contexts/catchup`.

## Vòng đời của token

| Lúc | Token ở đâu, dưới dạng gì |
|---|---|
| Dán | Thân `PUT` từ trình duyệt trên chính máy chạy app (loopback), tối đa 2 KiB. Không ở URL, không ở log |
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
| `PUT /api/slack-catchup/connections/:workspaceId` | `self` | `{ "token": string }` | 400 `token_not_user`, `token_invalid`; 403 `connect_local_only`; 404 `workspace_not_found`; 422 `slack_check_failed` kèm `check`; 500 `secret_store_unavailable` |
| `POST /api/slack-catchup/connections/:workspaceId/check` | `self` | `{}` | 404 `workspace_not_found`; 409 `not_connected`, `secret_unreadable` |
| `DELETE /api/slack-catchup/connections/:workspaceId` | `self` | không thân hoặc `{}` | 404 `workspace_not_found` |

Lỗi chung: 400 `invalid_input`, 401 `unauthenticated`, 403 `forbidden`, 415 `unsupported_media_type`, 500 `internal`. Route của 173 `DELETE /api/slack-catchup/admin/workspaces/:id` có thêm 409 `workspace_in_use`.

```ts
interface ConnectionsView {
  canConnectHere: boolean;        // false khi mở từ máy khác: ẩn ô dán token, nói mở trên máy chạy app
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
- Ô dán token: `type="password"`, `autocomplete="off"`, xoá giá trị khỏi state ngay sau khi gửi.
- Sau khi Xoá, nhắc tự thu hồi token trên Slack (mục "Vòng đời của token").
- App fake có sẵn hai workspace giả (`FAKE_SLACK_WORKSPACES`, `apps/app/src/tools/slack-catchup/test-harness/fake-slack-gateway.ts`) để thử; chưa có route `/__test__` điều khiển Slack giả, 174f thêm nếu e2e cần.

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

## Quyết định thiết kế (orchestrator tự chốt theo quyền uỷ; user xác nhận cuối chiến dịch)
- **D-1 Chỉ nhận token khi mở app trên chính máy chạy app** (`connect_local_only`). App LAN chạy HTTP nên token đi dạng rõ trên mạng; vision để câu "dán token qua LAN có chấp nhận được không" cho M4. Từ chối là lựa chọn an toàn tới khi user trả lời.
- **D-2 Từ chối token cài cho cả tổ chức** (`org_wide_token`): token này đọc được nhiều workspace, vượt danh sách admin cho phép. Số đo workspace 1 là `enterpriseInstall=no` nên không chặn nhầm cách đang dùng.
- **D-3 Thiếu scope cũng không lưu**, dù 170 chỉ báo: thiếu `groups:*` thì memo thiếu channel riêng tư mà người dùng không biết.
- **D-4 `enterprise_id` so với kết nối của mọi người**, không chỉ của mình: danh sách workspace là chung.
- **D-5 Kiểm đạt thì tự về `connected`**: kiểm lại chạy đủ các bước như lúc lưu, bắt dán lại chính token đó là thừa.
- **D-6 Không gắn cố định người Slack với tài khoản app** (Jira ở 089 có): chỉ admin dùng, và một người có thể cần đổi token giữa hai lần. Xét lại ở M4.
- **D-7 Route kết nối là `self`, `read`, không `adminOnly`**: dữ liệu của chính người gọi. Member vẫn bị chặn ở cổng cho tới khi tool rời `ADMIN_ONLY_TOOLS`.
- **D-8 Không giới hạn số lần thử**: mỗi lần lưu hay kiểm chỉ một request tới Slack, và chỉ admin gọi được.

advisor: bỏ qua lượt agent riêng (phiên này không mở subagent); mẫu theo ADR-0043 và Jira PAT (089).

## Ngoài phạm vi
- Màn hình, hướng dẫn tạo app Slack có hình (174f); danh sách channel (175b); gỡ workspace trọn luồng (178b).
- OAuth, xoay vòng token, thu hồi token qua API Slack, cấp tool cho member.
- Ba đề xuất kỹ thuật SDK cho 176b (spec 173): user chốt sau đó, làm ở 176b.

## Câu hỏi mở
- [ ] `auth.test` của workspace 2 trả host và `enterprise_id` nào (chưa đo).
- [x] Mã lỗi "token bị từ chối" đã đối chiếu [trang `auth.test`](https://docs.slack.dev/reference/methods/auth.test/) (tài liệu chính thức của Slack, đọc 2026-12-24); mã khác rơi vào `slack_error`, không đánh dấu token hỏng.

## Kế hoạch implement
1. Domain `slack-connection.ts` (+ test).
2. Migration 0049, port và repository SQLite (+ test).
3. Application `slack-credentials.ts`, `slack-connections.ts`; chặn xoá workspace ở `source-settings.ts` (+ test).
4. HTTP, Slack giả nhiều workspace, composition root, `server/app.ts` (+ test route, phân quyền, L16, L19).
5. Docs: hướng dẫn tool, context, thuật ngữ, ADR, lộ trình, vận hành.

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
