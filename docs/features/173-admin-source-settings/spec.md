# 173 — Cấu hình Slack Catchup của admin (173b, 173f)

- Trạng thái: done
- Tool: slack-catchup
- Context: catchup (kết nối Slack, khoá gateway)
- Cần UI: có (173f)
- Phần: 173b (backend, API): AC-1 tới AC-9. 173f (giao diện): tool vào shell và trang cấu hình, AC-10 tới AC-20, đọc mục "Hợp đồng API". Các mục có chữ "(173f)" là của phần giao diện; lộ trình `docs/product/tools/slack-catchup/roadmap.md`

## User story
Là admin, tôi muốn khai domain Slack được phép, danh sách workspace và xác nhận gateway AI hiện tại được nhận nội dung Slack, để các bước sau (dán token, đọc channel, tạo memo) chỉ chạy trong phạm vi tôi đã cho phép.

## Hành trình
1. Admin mở trang cấu hình (173f) và thấy ba phần: domain, workspace, gateway. Lần đầu cả ba trống.
2. Đặt domain (tên công ty trên Slack), thêm từng workspace bằng tên gợi nhớ và địa chỉ Slack.
3. Đối chiếu dấu vân gateway với trang Cài đặt AI rồi xác nhận.
4. Sau này base URL AI đổi: trạng thái gateway thành "đã đổi", tool không gửi nội dung Slack tới khi admin xác nhận lại.
5. Gõ sai địa chỉ workspace: xoá dòng đó rồi thêm lại.

**Bổ sung 173f.** Vai: admin (`docs/product/users.md`), thường làm một lần trước khi dùng tool.
- **Vào từ đâu:** nhóm "Slack Catchup" trên sidebar, mục duy nhất "Cài đặt Slack" (`/slack-catchup/admin`).
- **Lần đầu:** trang nói cần làm gì trước: chưa có domain thì chưa thêm được workspace; chưa có base URL AI thì có link sang Cài đặt AI.
- **Biết đã xong:** thấy domain, ít nhất một workspace, và gateway "đã xác nhận" kèm thời điểm.
- **Khi lỗi:** câu lỗi nằm ở đúng phần đang làm, chữ đã gõ còn nguyên, sửa rồi gửi lại.
- **Member:** không thấy tool; mở thẳng URL thì gặp trang chưa được cấp quyền sẵn có của shell.

## Acceptance criteria

```gherkin
Scenario: AC-1 Tool chỉ dành cho admin
  Then danh mục nền tảng có slack-catchup trong ADMIN_ONLY_TOOLS: route của tool hợp lệ, không nằm trong GRANTABLE_TOOLS
  And không cấp được cho member (link mời, màn Thành viên từ chối tool_not_grantable như tool lạ)
  And member gọi mọi route của tool nhận 403 forbidden, kể cả khi thiếu Content-Type; chưa đăng nhập nhận 401

Scenario: AC-2 Đặt domain
  When PUT domain "Tencongty", "tencongty.slack.com" hoặc "tencongty.enterprise.slack.com"
  Then lưu host đầy đủ, chữ thường; đọc lại thấy đúng host đó
  When giá trị không phải host Slack hợp lệ
  Then 400 invalid_domain, không ghi gì
  When đổi sang domain khác trong khi còn workspace
  Then 409 workspaces_exist, không ghi gì; gửi lại đúng domain cũ thì 200

Scenario: AC-3 Thêm workspace
  Given domain đã đặt
  When POST workspace { name, host }
  Then thêm một dòng { id, name, host, addedAt }; tên bỏ khoảng trắng thừa, 1–60 ký tự, không ký tự điều khiển
  And domain dạng <tên>.slack.com: host phải đúng bằng domain
  And domain dạng <tên>.enterprise.slack.com: host là <workspace>.slack.com hoặc chính domain
  And sai tên 400 invalid_workspace_name; sai host 400 invalid_workspace_host; ngoài domain 409 host_outside_domain
  And chưa đặt domain 409 domain_not_set; trùng host 409 workspace_exists; trùng tên (không phân biệt hoa thường) 409 workspace_name_taken; quá 10 workspace 409 workspace_limit

Scenario: AC-4 Xoá workspace
  When DELETE một workspace có thật
  Then dòng đó mất, các dòng khác giữ; id không bao giờ được cấp lại
  When id không có hoặc sai dạng
  Then 404 workspace_not_found

Scenario: AC-5 Trạng thái gateway
  Then chưa đặt base URL AI (hoặc cần nhập lại): no_gateway
  And chưa xác nhận, hoặc bản xác nhận đã lưu bị hỏng: not_confirmed
  And dấu vân đã xác nhận khác dấu vân base URL hiện tại: changed
  And khớp: confirmed

Scenario: AC-6 Xác nhận gateway
  When PUT gateway-confirmation { fingerprint } đúng bằng dấu vân base URL hiện tại
  Then lưu dấu vân, thời điểm và người xác nhận; trạng thái confirmed
  When dấu vân khác dấu vân hiện tại (base URL vừa đổi ở tab khác)
  Then 409 gateway_changed, không ghi gì
  When không có base URL dùng được
  Then 409 no_gateway; sai dạng 8 hex: 400 invalid_input
  And đổi base URL sau khi xác nhận: changed; đổi về đúng địa chỉ cũ: confirmed

Scenario: AC-7 Cho bước tạo memo đọc
  Then readConfirmedGateway trả dấu vân đã xác nhận hoặc null, đúng dạng confirmedGateway mà catchupAiOf (171) nhận

Scenario: AC-8 Không lộ
  Then log chỉ có mã, userId và id workspace: không domain, host, tên workspace, dấu vân, base URL
  And response chỉ có dạng che của base URL; mọi response no-store
  And lỗi lưu trữ bất ngờ: 500 internal, log chỉ có tên thao tác và mã SQLite

Scenario: AC-9 Thân request
  Then thân strict: trường thừa, thiếu, JSON hỏng hoặc quá 2 KiB nhận 400 invalid_input
```

### Giao diện (173f)
Câu chữ chính xác do bước design chốt ở mục "UI (173f)". "Câu lỗi riêng" = mỗi mã một câu tiếng Việt, nói cách sửa, không hiện mã thô.

```gherkin
Scenario: AC-10 Admin thấy tool trên shell
  Given admin đã đăng nhập
  Then sidebar có nhóm "Slack Catchup" đứng sau Todo, trước Quản trị, với đúng một mục "Cài đặt Slack"
  When bấm mục đó
  Then URL là /slack-catchup/admin, mục được đánh dấu là trang hiện tại, trang có ba phần domain, workspace, gateway

Scenario: AC-11 Member không thấy tool
  Given member được cấp tool khác (hoặc không được cấp tool nào)
  Then sidebar không có nhóm "Slack Catchup"
  When mở thẳng /slack-catchup/admin
  Then thấy trang chưa được cấp quyền của shell với data-tool = slack-catchup và data-reason = tool (không có tool nào: no-tools); URL giữ nguyên
  And trang cấu hình không hiện, trình duyệt không gọi /api/slack-catchup/*

Scenario: AC-12 Lần đầu, chưa cấu hình gì
  Given chưa có domain, workspace hay base URL AI
  When admin mở trang
  Then phần domain có ô nhập trống và ví dụ cách ghi
  And phần workspace nói cần đặt domain trước, chưa có ô thêm workspace
  And phần gateway ở trạng thái no_gateway, có link tới /admin/ai-settings, không có nút xác nhận

Scenario: AC-13 Đặt và đổi domain
  When nhập "Tencongty" rồi lưu
  Then trang hiện "tencongty.slack.com", tải lại vẫn còn, và phần workspace mở ô thêm
  When nhập giá trị không phải địa chỉ Slack (vd "https://tencongty.slack.com/")
  Then câu lỗi riêng ở phần domain, chữ đã gõ còn nguyên, domain đang lưu không đổi
  Given danh sách workspace trống
  Then lưu được domain khác
  Given đã có workspace
  Then không có ô đổi domain; trang nói phải xoá hết workspace trước
  And workspace vừa được thêm ở tab khác nên lưu bị từ chối (workspaces_exist): câu lỗi riêng, và workspace đó hiện trong danh sách

Scenario: AC-14 Thêm workspace
  Given domain đã đặt, danh sách trống
  Then trang nói chưa có workspace nào
  When nhập tên và địa chỉ rồi thêm
  Then danh sách có dòng mới với tên và địa chỉ đầy đủ, theo thứ tự thêm; hai ô trống lại; tải lại vẫn còn
  And tên chứa ký tự như <b> hiện đúng nguyên văn, không thành định dạng

Scenario Outline: AC-15 Không thêm được workspace
  When thêm workspace mà server trả <mã>
  Then câu lỗi riêng ở phần workspace, danh sách không đổi, chữ đã gõ còn nguyên; sửa rồi thêm lại được
  Examples:
    | mã                      | cách gây ra                                            |
    | invalid_workspace_name  | tên trống hoặc dài hơn 60 ký tự                        |
    | invalid_workspace_host  | địa chỉ không phải địa chỉ Slack                       |
    | host_outside_domain     | domain "tencongty", địa chỉ "khac.slack.com"           |
    | workspace_exists        | địa chỉ đã có trong danh sách                          |
    | workspace_name_taken    | tên đã có, khác hoa thường                             |
    | workspace_limit         | đã đủ 10 workspace                                     |

Scenario: AC-16 Xoá workspace
  When bấm xoá một workspace
  Then hộp xác nhận nêu tên và địa chỉ workspace đó; chưa gửi gì
  When huỷ hoặc bấm Escape
  Then hộp đóng, danh sách không đổi
  When xác nhận
  Then dòng đó mất, các dòng khác giữ nguyên, tải lại vẫn vậy

Scenario: AC-17 Không xoá được workspace
  Given workspace còn người kết nối Slack hoặc còn memo đang chạy
  When xác nhận xoá
  Then câu lỗi nói workspace đang được dùng nên chưa xoá, dòng đó còn nguyên (178f thay: hộp hậu quả, xác nhận thì xoá; spec 178)
  And trang không bao giờ gửi confirmed: true (178f làm phần này) (178f thay: chỉ gửi confirmed: true từ hộp hậu quả)
  Given workspace đã bị xoá ở tab khác
  When xác nhận xoá
  Then trang nói workspace không còn, và danh sách bỏ dòng đó

Scenario: AC-18 Bốn trạng thái gateway
  Then no_gateway: nói chưa có base URL AI dùng được (chưa đặt hoặc cần nhập lại), link tới Cài đặt AI, không có nút xác nhận
  And not_confirmed: hiện dạng che và dấu vân hiện tại, trùng với hai giá trị ở trang Cài đặt AI, và nút xác nhận
  And confirmed: hiện dấu vân và thời điểm xác nhận, không có nút xác nhận
  And changed: cảnh báo gateway đã đổi và tool không gửi nội dung Slack tới khi xác nhận lại; hiện dấu vân đã xác nhận, dấu vân hiện tại và nút xác nhận
  And trạng thái luôn có chữ, không chỉ màu; base URL đầy đủ không có trong trang hay response

Scenario: AC-19 Xác nhận gateway
  Given trạng thái not_confirmed hoặc changed
  When bấm xác nhận
  Then trạng thái thành confirmed, tải lại vẫn vậy
  Given base URL AI vừa bị đổi ở nơi khác sau khi trang đã mở
  When bấm xác nhận
  Then không xác nhận gì; trang báo gateway vừa đổi và hiện dấu vân mới; không tự gửi lại
  When admin bấm xác nhận lần nữa
  Then trạng thái confirmed với dấu vân mới
  And base URL không còn dùng được lúc bấm (409 no_gateway): trang chuyển sang trạng thái no_gateway

Scenario: AC-20 Đang tải, lỗi tải, lỗi gửi
  Then lần tải đầu chưa xong: trang báo đang tải, chưa hiện ba phần
  And tải lỗi (mạng, 500): khối lỗi có nút "Thử lại"; bấm khi server đã ổn thì hiện ba phần
  And đang gửi một thao tác: nút của thao tác đó không bấm thêm được, chỉ một request đi
  And gửi lỗi mạng, 500 hay mã lạ: câu lỗi chung ở phần đang làm, chữ đã gõ và dữ liệu đang hiện còn nguyên, thử lại được
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/server/tool-catalog.test.ts`, `apps/app/src/server/api-route.test.ts`, `apps/app/src/server/slack-catchup-access.test.ts` |
| AC-2, AC-3 | unit | `…/domain/allowed-workspace.test.ts`, `…/application/source-settings.test.ts` |
| AC-4 | unit | `…/infrastructure/sqlite-allowed-workspace-repository.test.ts`, `…/application/source-settings.test.ts` |
| AC-5, AC-6, AC-7 | unit | `…/application/source-settings.test.ts`, `apps/app/src/server/slack-catchup-access.test.ts` |
| AC-8, AC-9 | unit | `…/application/source-settings.test.ts`, `apps/app/src/server/slack-catchup-access.test.ts` |
| AC-10, AC-11 | e2e + unit web | `e2e/specs/173-slack-catchup-settings.spec.ts`; `apps/app/web/src/app/router.test.ts` (route), `apps/app/web/src/app/identity/tool-access.test.ts` (registry thật: member không thấy tool) |
| AC-12, AC-13, AC-14, AC-16, AC-17, AC-20 | e2e | `e2e/specs/173-slack-catchup-settings.spec.ts` |
| AC-15 | e2e cả sáu mã; unit web: bảng mã → câu lỗi, gồm `domain_not_set` và mã lạ | như trên; `source-settings-logic.test.ts` của feature |
| AC-18, AC-19 | e2e; unit web: trạng thái → phần hiện, có nút hay không | như trên |

`…` = `apps/app/src/tools/slack-catchup/contexts/catchup`.

## Hợp đồng API (cho 173f)
Mọi route: tool `slack-catchup`, chỉ admin, `Cache-Control: no-store`. Route ghi cần `Content-Type: application/json`, thân tối đa 2 KiB. Route ghi 2xx trả lại **cả** `SettingsView`, web không cần đọc lại.

| Route | Thân | Lỗi |
|---|---|---|
| `GET /api/slack-catchup/admin/settings` | – | – |
| `PUT /api/slack-catchup/admin/domain` | `{ "domain": string }` | 400 `invalid_domain`; 409 `workspaces_exist` |
| `POST /api/slack-catchup/admin/workspaces` | `{ "name": string, "host": string }` | 400 `invalid_workspace_name`, `invalid_workspace_host`; 409 `domain_not_set`, `host_outside_domain`, `workspace_exists`, `workspace_name_taken`, `workspace_limit` |
| `DELETE /api/slack-catchup/admin/workspaces/:id` | không thân, `{}` hoặc (178) `{ "confirmed": boolean }` | 404 `workspace_not_found`; (174, 178) 409 `workspace_in_use` khi còn kết nối Slack hoặc memo đang chạy của bất kỳ ai mà chưa gửi `confirmed: true` (spec 178) |
| `PUT /api/slack-catchup/admin/gateway-confirmation` | `{ "fingerprint": "<8 hex>" }` | 409 `no_gateway`, `gateway_changed` |

Lỗi chung: 400 `invalid_input`, 401 `unauthenticated`, 403 `forbidden`, 415 `unsupported_media_type`, 500 `internal`.

```ts
interface SettingsView {
  domain: string | null;            // host đầy đủ, vd "tencongty.enterprise.slack.com"
  workspaces: { id: number; name: string; host: string; addedAt: string; connections: number; memoRunning: boolean }[]; // theo thứ tự thêm; hai trường cuối từ 178
  gateway: {
    status: "no_gateway" | "not_confirmed" | "changed" | "confirmed";
    current: { fingerprint: string; maskedBaseUrl: string } | null;          // null khi no_gateway
    confirmed: { fingerprint: string; confirmedAt: string } | null;
  };
}
```

Cho 173f:
- Khai tool ở web với `system: true` (member không thấy); admin thấy mọi tool trong registry nên `/api/session` không cần đổi.
- Nút xác nhận gửi đúng `gateway.current.fingerprint` đang hiện. 409 `gateway_changed` thì tải lại và cho admin nhìn giá trị mới, không tự gửi lại.
- Chưa có chủ đề đẩy: tab khác của admin thấy thay đổi khi tải lại. `WHATS_NEW_TOOLS` chưa có `slack-catchup`: mục "Có gì mới" của 173f dùng `tool: "app"`, đối tượng admin.

Cho 174b:
- Token chỉ được lưu khi host của `auth.test` đúng bằng `host` của một workspace trong danh sách.
- Domain enterprise: `<workspace>.slack.com` không cho biết thuộc tổ chức nào, nên 174b phải đòi `enterprise_id` có mặt và giống nhau giữa mọi workspace đã kết nối. [Tài liệu `auth.test`](https://docs.slack.dev/reference/methods/auth.test/) nói token của workspace thuộc tổ chức Enterprise có trường này; số đo workspace 1 cũng có (`enterprise=yes`).
- Xoá workspace đã có kết nối: 174b chặn, 178b làm trọn luồng gỡ (đã làm, spec 178).

Cho 176b: `readConfirmedGateway(settings)` là `confirmedGateway` của `buildRealCatchupAi`.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`): Tool chỉ admin (`ADMIN_ONLY_TOOLS`), Workspace được phép (`AllowedWorkspace`), Xác nhận gateway (`GatewayConfirmation`), Trạng thái gateway (`GatewayStatus`).
- Context `catchup`: domain `allowed-workspace.ts`, `gateway-confirmation.ts`; application `source-settings.ts`, `catchup-line.ts`, port `allowed-workspace-repository.port.ts`, `current-ai-gateway.port.ts`; infrastructure `sqlite-allowed-workspace-repository.ts`; HTTP `tools/slack-catchup/http/slack-catchup-api.ts`.
- Bảng `catchup_workspace` (migration 0048). Khoá `SettingStore`: `catchup.slackDomain`, `catchup.gatewayConfirmation`. Không event.
- ADR: bổ sung ADR-0070 (domain và danh sách workspace) và ADR-0071 (admin xác nhận). Cả hai Accepted 2026-12-24 (user duyệt sau 173b).

## Kỹ thuật của Claude API/SDK cho luồng tạo memo
User nhờ xem xét 2026-12-24 ("batches, streaming, ..."). **173b không gọi AI**, nên không kỹ thuật nào được thêm vào code ở story này; bảng dưới là quyết định cho các story có gọi AI. Mục ghi "đề xuất" chờ user đồng ý.

**Tool gọi AI thế nào (đọc trong code):** `@anthropic-ai/sdk` 1.19.0, `POST /v1/messages` qua gateway LiteLLM của công ty; một lượt, không stream, không tool, không retry; `max_tokens` 16 384, hạn 180 giây; đầu ra ép bằng `output_config.format`, gặp 400 thì lùi một lần sang JSON qua prompt (ADR-0041).

**Gateway:** đã đo được `/v1/messages` và `output_config.format` chạy (story 064). Lần đo 172 gateway báo model `gpt-6-luna`, tức không phải model Claude. Phiên này không gọi được gateway, nên **chưa biết** nó hỗ trợ stream, batches, `cache_control`, `count_tokens` hay `effort`. Tài liệu Anthropic mô tả API của Anthropic; không suy ra được gateway và model này làm y như vậy.

**Số đo làm mốc (172, workspace 1, lần 2):** 4 lần gọi AI, 79 giây; bước gộp 10,5 giây, còn lại khoảng 68 giây cho 3 lần tóm chạy lần lượt.

| Kỹ thuật | Quyết định | Vì sao, đánh đổi |
|---|---|---|
| Đầu ra theo schema (`output_config.format`) | **Đang dùng**, giữ | Chạy qua gateway đã đo. Code vẫn kiểm mã tin, mã ý vì schema không biết mã nào có thật [A1] |
| Gọi song song các phần | **Đã làm ở 176b**, 3 lần một lúc (user chốt 2026-12-24) | Không phải tính năng của API nên không phụ thuộc gateway. Lợi nhất về độ trễ: phần tóm 68 giây có thể còn gần bằng lần gọi chậm nhất (ước tính, chưa đo). Chi phí token không đổi. Giá: dễ chạm giới hạn tần suất hơn, code phải huỷ các lần đang chạy khi gặp lỗi dừng |
| Chờ rồi gọi lại khi bị giới hạn (429, `retry-after`) | **Đã làm ở 176b**, một lần, cả 503 và 529 (user chốt 2026-12-24) | Trước 176b, `rate_limited` dừng cả memo. Chỉ gọi lại khi có `retry-after`: 429 do hết hạn mức chi tiêu không có header này và gọi lại vô ích [A2]. Phải sửa `packages/ai-core` để đưa header ra; gateway có chuyển header không: chưa biết |
| Streaming để hiện chữ dần | **Không dùng** | Đầu ra là JSON và memo chỉ được hiện sau khi code kiểm mã, tìm ý bị rơi (ADR-0072). Hiện chữ sớm là cho đọc ý chưa kiểm. 176b hiện tiến độ theo từng phần, đủ cho người đang chờ |
| Streaming để giữ kết nối (SDK gom lại thành một message) | **Để sau**, xét ở 176b nếu có `timeout` | Anthropic khuyên dùng cho request dài, nhất là trên 10 phút [A3]; lần gọi của ta trung bình khoảng 20 giây. Đổi `AiProvider` dùng chung với dịch và worklog, thêm ca lỗi giữa luồng mà SDK không tự gọi lại [A3]. LiteLLM ghi `/v1/messages` stream được với mọi provider [L1]; bản gateway công ty: chưa biết |
| Message Batches | **Không dùng cho MVP**; xét lại khi có memo chạy theo lịch (đang để sau MVP) | Rẻ hơn 50% nhưng thường xong trong 1 giờ, tối đa 24 giờ [A4]: trái với mục tiêu biết việc đầu tiên trong 10 phút. Kết quả nằm ở nhà cung cấp 29 ngày [A4], phải hỏi lại phép về dữ liệu Slack. Đường batches của LiteLLM cần key Anthropic ở gateway [L2]; với `gpt-6-luna` thì chưa biết |
| Prompt caching (`cache_control`) | **Để sau**, xét ở 176b khi có số token | Phần lặp lại giữa các lần gọi chỉ là system prompt khoảng 1 700 ký tự và schema; tin Slack mỗi lần mỗi khác. Mức tối thiểu là 512–4 096 token tuỳ model Claude, ngắn hơn thì không lưu và không báo lỗi [A5]. Tiết kiệm nhỏ; gọi song song còn trượt cache vì cache chỉ có sau khi lần đầu bắt đầu trả lời [A5]. Với model OpenAI, LiteLLM ghi là tự cache từ 1 024 token [L3] |
| Đếm token trước khi gọi (`count_tokens`) | **Không dùng** | Miễn phí nhưng là ước tính [A6] và thêm một lần gọi mỗi phần. Chia theo ký tự đang chạy tốt. Thay vào đó 176b lưu (user chốt 2026-12-24) số token `usage` của mỗi lần gọi (chỉ là số) để chỉnh cỡ phần và biết chi phí |
| Mức suy nghĩ (`output_config.effort`) | **Để sau**, thử bằng `slack-memo-trial` khi user muốn đổi chất lượng hoặc tốc độ | Kết quả chấm hiện tốt (0 ý sai). Gateway từ chối tham số lạ bằng 400 thì provider lùi sang JSON qua prompt mà không báo, tức mất ép schema: phải sửa chỗ lùi trước khi thử |
| Citations | **Không dùng** | API trả 400 khi bật cùng `output_config.format` [A1]. Mã tin đã làm việc này và code kiểm được |
| Một lần gọi cho cả channel nhờ cửa sổ ngữ cảnh lớn | **Không dùng** | Lỗi một lần mất cả channel (ADR-0072); cỡ 40 000 ký tự đã đo ổn |
| Tool use, agent, Files API, message threads, compaction | **Không dùng** | Dành cho hội thoại nhiều lượt hoặc AI tự hành động. Ở đây mỗi lần gọi một lượt và AI không được có tool (vision mục 8) |

Nguồn, đọc 2026-12-24. **Tài liệu chính thức của Anthropic:** [A1] [Structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs); [A2] [Rate limits](https://platform.claude.com/docs/en/api/rate-limits); [A3] [Errors, mục Long requests và lỗi trong luồng](https://platform.claude.com/docs/en/api/errors), [Streaming](https://platform.claude.com/docs/en/build-with-claude/streaming); [A4] [Batch processing](https://platform.claude.com/docs/en/build-with-claude/batch-processing); [A5] [Prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching); [A6] [Token counting](https://platform.claude.com/docs/en/build-with-claude/token-counting). **Tài liệu chính thức của LiteLLM** (không phải Anthropic, bản mới nhất, gateway công ty có thể là bản khác): [L1] [/v1/messages](https://docs.litellm.ai/docs/anthropic_unified/); [L2] [Anthropic passthrough](https://docs.litellm.ai/docs/pass_through/anthropic_completion); [L3] [Prompt caching](https://docs.litellm.ai/docs/completion/prompt_caching). Không dùng nguồn cộng đồng.

**Muốn hết chỗ "chưa biết":** thêm vào `litellm-check` vài dòng thử stream, `retry-after`, số token cache và batches rồi user chạy trên máy công ty. Việc này ngoài 173b, cần user đồng ý.

## Tác động web (173f)
- **Tool:** `apps/app/web/src/tools/slack-catchup/` gồm `tool.ts`, `routes.ts`, `features/source-settings/` (theo khuôn `features/jira-settings` của Worklog Assistant: `api.ts`, `use-source-settings.ts`, copy, logic thuần có test, trang và ba khối). Thêm một dòng ở `apps/app/web/src/app/tool-registry.ts` (trước `adminTool`) và nối route ở `apps/app/web/src/app/router.tsx`.
- **Khai tool:** `id: "slack-catchup"`, `system: true`. Sửa ghi chú của `system` ở `tool-definition.ts`: cũng dùng cho tool đang ở `ADMIN_ONLY_TOOLS`.
- **Route:** `/slack-catchup/admin`, `beforeLoad` gọi `requireTool` rồi `requireAdminPage`; khi mở tool cho member (M4) và bỏ `system`, trang này vẫn chỉ admin. Mục nav có `adminOnly: true`, testid `nav-catchup-settings`.
- **Chừa chỗ:** `/slack-catchup` cho màn chính (175f, 176f), `/slack-catchup/connections` cho 174f, `/slack-catchup/memos/$id` cho 177f. 173f không tạo route nào trong số này: mở ra là trang không tìm thấy. Các mục sau đứng trước "Cài đặt Slack".
- **Dữ liệu:** query `["slack-catchup", "source-settings"]`, tải lại khi quay lại cửa sổ. Mỗi lần ghi xong, kể cả lỗi, thì `invalidateQueries` theo `apps/app/web/CLAUDE.md`. Nút xác nhận gửi dấu vân đang hiện trên màn, không đọc lại trước khi gửi.
- **Test kiến trúc:** `apps/app/web/src/architecture.test.ts` tự quét thư mục mới (tool không import tool khác hay `app/`, feature qua `index.ts`, không mã màu); không cần sửa. Link tới Cài đặt AI là `Link to="/admin/ai-settings"`, không import `app/admin`.
- **E2E đã khoá phải sửa:** hai test so đúng cả danh sách nhóm trên sidebar. Mỗi chỗ thêm `"slack-catchup"` trước `"admin"`, không đổi gì khác:
  - `e2e/specs/088-worklog-tool-shell.spec.ts`, AC-1 (dòng 139)
  - `e2e/specs/145-todo-sticky-board.spec.ts`, AC-1 (dòng 179)
- **Backend:** không đổi.

### Dựng trạng thái trong e2e
Không cần thêm route `/__test__`: `reset` đã xoá mọi bảng, còn lại dùng API thật bằng cookie admin.

| Cần | Cách |
|---|---|
| Domain, workspace, đủ 10 workspace | `PUT …/admin/domain`, `POST …/admin/workspaces` |
| `not_confirmed` | `PUT /api/admin/ai-settings/base-url` |
| `confirmed`, `changed` | xác nhận trên màn, rồi `PUT` base URL khác |
| `no_gateway` | sau `reset`; hoặc `harness.setAiMasterKey("lost")` khi đã có base URL (ca cần nhập lại) |
| 409 `gateway_changed`, `workspaces_exist`, 404 `workspace_not_found` | mở trang trước, rồi đổi bằng API |
| 409 `workspace_in_use` | domain `<tổ chức>.enterprise.slack.com`, workspace host `duan-a.slack.com`, rồi `PUT /api/slack-catchup/connections/:id` với token giả của workspace A trong `FAKE_SLACK_WORKSPACES`. Ca memo đang chạy: đã khoá bằng unit ở 178b |
| Đang tải, lỗi mạng, 500 | `page.route` giữ hoặc trả lỗi, như các e2e có sẵn |

## UI (173f)
Canvas (riêng tư): https://claude.ai/artifact/M5NE7o87AUJYefNrVt6kT9. Lệch giữa canvas và mục này thì theo mục này.

### Hiểu người dùng
- **Vai chính:** admin (`users.md`), biết rõ app, cấu hình một lần rồi hiếm khi quay lại. Member không thấy màn này.
- **Vào từ đâu:** sidebar "Slack Catchup" > "Cài đặt Slack"; hoặc quay lại từ Cài đặt AI sau khi đặt base URL.
- **Việc chính:** khai domain, thêm workspace, đồng ý cho gửi nội dung Slack tới địa chỉ AI. **Đã xong** khi ba nhãn là "Đã đặt", "N workspace", "Đã xác nhận".
- **Lần đầu:** câu mở đầu nói thứ tự; phần workspace nói đặt domain trước; phần AI có link "Mở Cài đặt AI".
- **Dễ sai:** ghi địa chỉ tổ chức vào ô workspace; đặt domain thường khi công ty dùng Enterprise; dán cả `https://…`; xác nhận mà không so dấu vân.
- **Quay lại được:** domain đổi được khi chưa có workspace; workspace xoá rồi thêm lại được. Xác nhận AI **không rút lại được**, nên màn nói rõ trước khi bấm.
- **Giả định:** (1) admin hiểu "domain", "workspace", "LiteLLM"; (2) người đặt base URL cũng là người xác nhận ở đây; (3) chủ yếu dùng màn rộng.

### Khung trên canvas
| Khung | Nội dung |
|---|---|
| 1–4 | đã đủ; lần đầu trống; có domain chưa workspace; theme tối kèm địa chỉ AI đã đổi |
| 5–8 | đang tải; lỗi tải; hộp xác nhận xoá; `workspace_in_use` trong hộp |
| 9–12 | `invalid_domain`; `workspaces_exist`; lỗi chung; đang lưu |
| 13–19 | sáu mã lỗi thêm workspace; workspace đã mất ở tab khác |
| 20–25 | bốn trạng thái gateway; gateway vừa đổi; gateway vừa mất |
| 26–28 | hẹp 390px: đã đủ, lần đầu, hộp xoá |

### Bố cục
- `PageLayout` + `TopbarTitle`; thân tối đa 880px: câu mở đầu rồi ba thẻ theo thứ tự domain, workspace, địa chỉ AI. Dáng lấy từ `JiraSettings.module.css` (`block`, `head`, `facts`, `form` 560px, `field`, `input`, `actions`).
- Chỉ ghép `Button`, `Notice`, `Dialog`, `StatusBadge`, `PageLayout`. Không component mới, **không thiếu token**.
- Mỗi thẻ: `h2` (`t-title-section`) + `StatusBadge`, một câu mô tả (`t-meta`, `--ink-muted`), nội dung.
- **Domain:** chưa đặt thì form, nút `primary`. Đã đặt, chưa có workspace thì địa chỉ đang lưu và form "Domain mới" (ô trống, nút `secondary`, để nút chính là "Thêm workspace"). Có workspace thì địa chỉ và câu giải thích, không form.
- **Workspace:** danh sách `ul` (tên `t-body-strong`, địa chỉ mono `--ink-muted`, nút "Xoá" bên phải, kẻ `--border-subtle`), rồi `h3` và form thêm. Chọn danh sách thay bảng để màn hẹp không cuộn ngang.
- **Địa chỉ AI:** cảnh báo nếu có, bảng giá trị, câu nhắc so dấu vân, câu hậu quả (`t-body`, `--ink`), câu lỗi, nút.
- **Màn hẹp:** cùng DOM; sidebar thành thanh trên (< 900px); `facts` một cột (< 600px).
- Icon tool `IconChat`, icon mục nav `IconSliders`.
- `.input` có sẵn dùng font mono; ô "Tên gợi nhớ" cần thêm lớp dùng `--font-sans`.

### Copy chính xác

#### Chung
| Chỗ | Copy |
|---|---|
| Tên tool / mục nav / tiêu đề | Slack Catchup / Cài đặt Slack / Cài đặt Slack |
| Mở đầu | Cấu hình chung cho Slack Catchup, làm lần lượt từ trên xuống: đặt domain, thêm workspace, xác nhận địa chỉ AI. Đủ cả ba thì tool mới đọc được Slack và tạo memo. Chỉ admin thấy trang này. |
| Đang tải | Đang tải cài đặt Slack… |
| Lỗi tải | **Không tải được cài đặt Slack** / Kiểm tra app còn chạy rồi thử lại. / nút **Thử lại** |

#### Domain
| Chỗ | Copy |
|---|---|
| Tiêu đề; nhãn | Domain Slack; Chưa đặt / Đã đặt |
| Mô tả | Địa chỉ Slack của công ty. Dùng Slack Enterprise thì mỗi workspace vẫn có địa chỉ riêng, vd. duan-a.slack.com; khi ai đó dán token, tool kiểm token đó thuộc cùng tổ chức. |
| Dòng đang lưu | Domain đang lưu |
| Nhãn ô | chưa đặt: Domain; đã đặt: Domain mới |
| Placeholder | tencongty |
| Gợi ý | Nhập tên đứng trước .slack.com, vd. tencongty. Công ty dùng Slack Enterprise thì nhập đủ địa chỉ tổ chức, vd. tencongty.enterprise.slack.com. |
| Nút | chưa đặt: Lưu domain; đã đặt: Đổi domain; đang gửi: Đang lưu… |
| Lưu xong | Đã lưu domain. |
| Đang có workspace | Đang có workspace nên chưa đổi được domain. Muốn đổi, xoá hết workspace ở phần bên dưới trước. |

| `data-error` | Câu lỗi |
|---|---|
| `invalid_domain` | Domain không hợp lệ. Chỉ nhập tên hoặc địa chỉ Slack, vd. tencongty.slack.com: bỏ https:// ở đầu và mọi thứ sau .slack.com. |
| `workspaces_exist` | Chưa đổi domain: vừa có workspace được thêm ở nơi khác, xem danh sách bên dưới. |
| `failed` (mạng, 500, mã lạ) | Không lưu được domain. Kiểm tra app còn chạy rồi thử lại. |

#### Workspace
| Chỗ | Copy |
|---|---|
| Tiêu đề; nhãn | Workspace được phép; Chưa có / {n} workspace |
| Mô tả | Tool chỉ đọc channel trong các workspace ở danh sách này. Tối đa 10. |
| Chưa có domain | Đặt domain Slack ở phần bên trên trước, rồi thêm workspace ở đây. |
| Danh sách trống | Chưa có workspace nào. |
| Tiêu đề form | Thêm workspace |
| Ô 1: nhãn, placeholder, gợi ý | Tên gợi nhớ; Dự án A; Tên do bạn đặt để dễ nhận ra, tối đa 60 ký tự. |
| Ô 2: nhãn, placeholder | Địa chỉ workspace; Enterprise: duan-a.slack.com; domain thường: {domain} |
| Gợi ý ô 2, Enterprise | Ghi địa chỉ riêng của workspace, vd. duan-a.slack.com. Không ghi địa chỉ tổ chức {domain} thấy trong link tin nhắn. |
| Gợi ý ô 2, domain thường | Ghi đúng {domain}: domain đang lưu không phải Slack Enterprise nên chỉ có một địa chỉ này. |
| Nút | Thêm workspace; đang gửi: Đang thêm… |
| Thêm xong | Đã thêm workspace “{tên}”. |
| Nút dòng | Xoá (`aria-label`: Xoá workspace {tên}) |
| Cảnh báo dưới địa chỉ, khi địa chỉ đúng bằng domain Enterprise đang lưu (cố định, màu warning) | Đây là địa chỉ của cả tổ chức, thường không phải của một workspace nên token sẽ không khớp. Nếu nhầm, xoá rồi thêm lại bằng địa chỉ riêng, vd. duan-a.slack.com. |
| Xoá xong (vùng `role="status"`, mất ở thao tác kế tiếp cùng phần) | Đã xoá workspace “{tên}”. |

| `data-error` | Vị trí | Câu lỗi |
|---|---|---|
| `invalid_workspace_name` | ô tên | Tên gợi nhớ phải có 1 đến 60 ký tự và không chứa ký tự ẩn. |
| `workspace_name_taken` | ô tên | Đã có workspace mang tên này (không phân biệt hoa thường). Đặt tên khác. |
| `invalid_workspace_host` | ô địa chỉ | Địa chỉ không hợp lệ. Nhập dạng ten-workspace.slack.com: bỏ https:// ở đầu và mọi thứ sau .slack.com. |
| `host_outside_domain`, domain thường | ô địa chỉ | Domain đang lưu là {domain} nên chỉ thêm được đúng địa chỉ đó. Nếu công ty dùng Slack Enterprise, đổi domain ở phần bên trên thành địa chỉ tổ chức trước. |
| `host_outside_domain`, Enterprise (gõ địa chỉ tổ chức khác; không có khung) | ô địa chỉ | Đây là địa chỉ của tổ chức khác. Ghi địa chỉ riêng của workspace, vd. duan-a.slack.com. |
| `workspace_exists` | ô địa chỉ | Địa chỉ này đã có trong danh sách. |
| `workspace_limit` | trên nút | Đã đủ 10 workspace. Xoá một workspace không dùng nữa rồi thêm lại. |
| `domain_not_set` (không có khung) | trên nút; form đã ẩn thì dưới câu "Đặt domain…" | Chưa thêm được: domain Slack chưa được đặt. Đặt domain ở phần bên trên rồi thêm lại. |
| `failed` (mạng, 500, mã lạ; không có khung) | trên nút | Không thêm được workspace. Kiểm tra app còn chạy rồi thử lại. |

#### Hộp xoá
| Chỗ | Copy |
|---|---|
| Tiêu đề | Xoá workspace “{tên}”? |
| Thân | Địa chỉ: {địa chỉ}. Sau khi xoá, không ai đọc được channel của workspace này qua tool nữa. Memo đã tạo vẫn được giữ. Bạn có thể thêm lại workspace sau. |
| Nút | Xoá workspace (đang gửi: Đang xoá…) / Huỷ |
| `workspace_in_use`, trong hộp | Chưa xoá được: workspace này đang được dùng, còn người kết nối Slack hoặc còn memo đang chạy. Thử lại khi không còn ai dùng. |
| `failed`, trong hộp (không có khung) | Không xoá được workspace. Kiểm tra app còn chạy rồi thử lại. |
| `workspace_not_found`: đóng hộp, báo ở phần workspace | Workspace “{tên}” đã bị xoá trước đó. Danh sách đã được cập nhật. |

#### Địa chỉ AI
| Chỗ | Copy |
|---|---|
| Tiêu đề | Địa chỉ AI nhận nội dung Slack |
| Mô tả | Để tạo memo, tool gửi nội dung tin nhắn Slack tới AI qua gateway LiteLLM ở địa chỉ này. Địa chỉ lấy từ trang [Cài đặt AI]. (`no_gateway`: chữ thường, link nằm trong hộp) |
| Nhãn | `no_gateway` Chưa có địa chỉ AI (neutral); `not_confirmed` Chưa xác nhận (neutral); `changed` Đã đổi, cần xác nhận lại (warning); `confirmed` Đã xác nhận (ok) |
| Hộp `no_gateway` | **Chưa có địa chỉ AI dùng được** / Base URL của LiteLLM chưa được đặt hoặc cần nhập lại. Đặt ở trang Cài đặt AI, rồi quay lại đây để xác nhận. / link **Mở Cài đặt AI** |
| Hộp `changed` | **Địa chỉ AI đã đổi sau lần xác nhận trước** / Tool không gửi nội dung Slack tới AI cho tới khi bạn xác nhận lại. |
| Tên dòng | Địa chỉ (đã che); Dấu vân; `changed`: Dấu vân hiện tại, Dấu vân đã xác nhận; Xác nhận lúc (`changed`, `confirmed`) |
| Nhắc so, `not_confirmed` | So hai giá trị này với khối “Base URL của LiteLLM” ở trang Cài đặt AI. Khớp thì xác nhận. |
| Nhắc so, `changed` | So địa chỉ và dấu vân hiện tại với khối “Base URL của LiteLLM” ở trang Cài đặt AI. Khớp thì xác nhận. |
| Hậu quả, trước nút | Bấm xác nhận là cho phép tool gửi nội dung tin nhắn Slack tới địa chỉ này. Trang này không có nút rút lại. |
| Nút | Xác nhận địa chỉ AI này; đang gửi: Đang xác nhận… |
| Xác nhận xong | Đã xác nhận địa chỉ AI. |
| Ghi chú `confirmed` | Khi địa chỉ AI đổi, tool dừng gửi nội dung Slack và trang này yêu cầu xác nhận lại. |

| `data-error` | Câu lỗi |
|---|---|
| `gateway_changed`, đã có dấu vân mới | Chưa xác nhận: địa chỉ AI vừa đổi sau khi bạn mở trang. Dấu vân mới là {fp}. So lại với trang Cài đặt AI rồi bấm xác nhận lần nữa. |
| `gateway_changed`, tải lại lỗi nên còn dấu vân cũ (không có khung) | Chưa xác nhận: địa chỉ AI vừa đổi sau khi bạn mở trang. Không tải được dấu vân mới, hãy tải lại trang. |
| `no_gateway` | Chưa xác nhận: địa chỉ AI vừa không còn dùng được. |
| `failed` (không có khung) | Không xác nhận được. Kiểm tra app còn chạy rồi thử lại. |

"Xác nhận lúc" dùng `formatDateTime` có sẵn (`dd/MM/yyyy HH:mm`).

### data-testid và data-*
- **Trang:** `nav-catchup-settings`, `catchup-settings-page`, `catchup-settings-loading`, `catchup-settings-error`, `catchup-settings-retry`
- **Domain:** `catchup-domain-block`, `catchup-domain-state` (`data-state` = `not_set` | `set`), `catchup-domain-saved`, `catchup-domain-form`, `catchup-domain-input`, `catchup-domain-save`, `catchup-domain-saved-note`, `catchup-domain-locked`, `catchup-domain-error` (`data-error`)
- **Workspace:** `catchup-workspace-block` (`data-state` = `needs_domain` | `empty` | `list`), `catchup-workspace-state` (cùng `data-state`), `catchup-workspace-needs-domain`, `catchup-workspace-empty`, `catchup-workspace-list`, `catchup-workspace-row` (`data-workspace-id`), `catchup-workspace-name`, `catchup-workspace-host`, `catchup-workspace-org-host`, `catchup-workspace-remove`, `catchup-workspace-form`, `catchup-workspace-name-input`, `catchup-workspace-host-input`, `catchup-workspace-host-hint`, `catchup-workspace-add`, `catchup-workspace-added-note`, `catchup-workspace-error` (`data-error`), `catchup-workspace-gone`, `catchup-workspace-removed-note`
- **Hộp xoá:** `catchup-workspace-remove-dialog`, `catchup-workspace-remove-confirm`, `catchup-workspace-remove-cancel`, `catchup-workspace-remove-error` (`data-error`)
- **Địa chỉ AI:** `catchup-gateway-block` (`data-status` = mã trạng thái), `catchup-gateway-state` (`data-state` = mã trạng thái), `catchup-gateway-settings-link` (luôn đúng một link), `catchup-gateway-none`, `catchup-gateway-changed`, `catchup-gateway-masked`, `catchup-gateway-fingerprint` (hiện tại), `catchup-gateway-confirmed-fingerprint` (chỉ `changed`), `catchup-gateway-confirmed-at`, `catchup-gateway-confirm`, `catchup-gateway-confirmed-note`, `catchup-gateway-error` (`data-error`)
- Trừ `catchup-settings-page` và `nav-catchup-settings` (spec đã đặt), các testid trên là đề xuất. Tên mã đứng trong `data-error`, không hiện ra chữ.

### Focus và a11y
- Mỗi thẻ là `section` có `aria-labelledby`; `h2` có `tabIndex={-1}`.
- Câu lỗi `role="alert"`; câu thành công nằm trong vùng `role="status"`; đang tải `role="status"` + `aria-busy`.
- Ô nhập có `label`, `aria-describedby` tới gợi ý và câu lỗi. Chỉ lỗi của chính ô mới đặt `aria-invalid` và viền đỏ, rồi đưa focus về ô đó. `workspace_limit`, `domain_not_set`, `failed` không bôi đỏ ô nào.
- Đang gửi: nút thao tác đó `disabled` + `aria-busy`, ô nhập `readOnly` để không mất chữ gõ thêm; phần khác vẫn dùng được.
- Thêm xong: hai ô trống, focus về "Tên gợi nhớ". Lưu domain xong: ô trống, focus về ô domain.
- Hộp xoá: focus đầu ở "Huỷ"; Escape = Huỷ; huỷ thì focus về nút "Xoá" của dòng; xoá xong hoặc `workspace_not_found` thì focus về `h2` phần workspace.
- Nút hay form biến mất (xác nhận xong, `workspaces_exist`, 409 `no_gateway`): focus về `h2` của phần đó.
- Câu lỗi giữ tới lần gửi kế tiếp cùng phần, trừ: `workspaces_exist` ẩn khi danh sách trống; mọi lỗi gateway (kể cả `gateway_changed`) ẩn khi trạng thái thành `confirmed`.
- Ngoại lệ: `host_outside_domain`, `domain_not_set` (cả viền đỏ, `aria-invalid`) ẩn khi domain đã khác domain lúc lỗi.
- Câu lỗi đặt sau khi tải lại xong, để `gateway_changed` lấy đúng dấu vân mới.

### Lệch, làm rõ, thêm ngoài AC
| # | Nội dung | Quyết (orchestrator nhận hết) |
|---|---|---|
| 1 | Tiêu đề phần gateway là "Địa chỉ AI nhận nội dung Slack"; "gateway LiteLLM" chỉ ở câu mô tả | Nhận: đúng ràng buộc không dùng "gateway" trơ trọi |
| 2 | Câu hậu quả "không có nút rút lại" trước nút xác nhận (AC không nêu) | Nhận: thao tác không hoàn tác được, liên quan dữ liệu Slack |
| 3 | Ba câu báo thành công (AC không nêu) | Nhận: nút hoặc chữ vừa gõ biến mất, cần biết đã xong |
| 4 | Domain thường chỉ thêm được đúng một workspace (luật 173b); gợi ý và lỗi nói rõ, form vẫn hiện để AC-15 thử được | Nhận |
| 5 | AC-13 không nói ô domain sau khi lưu: chọn để trống, địa chỉ lưu hiện ngay trên | Nhận |
| 6 | Trạng thái `confirmed` hiện thêm địa chỉ đã che | Nhận |
| 7 | `workspace_in_use` chưa nói được cách gỡ vì chưa có màn kết nối hay memo | Nhận cho 173f; 178f thay cả hộp |
| 8 | Nút dùng "Xoá" theo 173; spec 178 gọi là "Gỡ" | Giữ "Xoá"; 178f đổi một lượt nếu muốn |
| 9 | 400 `invalid_input` (thân quá 2 KiB) đang rơi vào câu chung "Kiểm tra app…", hơi lệch | Chấp nhận, rất hiếm |
| 10 | Dùng thử 2026-12-24: cảnh báo ở dòng mang địa chỉ tổ chức Enterprise (backend vẫn nhận vì D-2, workspace 2 chưa đo), mô tả khối Domain nói rõ mỗi workspace có địa chỉ riêng, thêm câu báo đã xoá | Nhận |

## Quyết định thiết kế (orchestrator tự chốt theo quyền uỷ; user xác nhận cuối chiến dịch)
- **D-1 `ADMIN_ONLY_TOOLS`** trong danh mục nền tảng: tool có thật, chỉ admin, chưa cấp được. Không dùng `SYSTEM_TOOLS` (khu quản trị của nền tảng, không bao giờ cấp được). Khi làm M4 thì chuyển sang `GRANTABLE_TOOLS`; vì vậy route đọc vẫn khai `adminOnly` để chuyển mà quên cũng không lộ.
- **D-2 Domain là tổ chức, workspace là host cụ thể.** Đo ở 170: token trả `<workspace>.slack.com`, khác host `<tổ chức>.enterprise.slack.com`. So một domain duy nhất với token thì hai workspace không cùng khớp được, nên mỗi workspace có host riêng và token phải khớp host trong danh sách. Host của workspace 2 chưa đo; nếu Slack trả cùng một host cho cả hai thì bước thêm sẽ báo `workspace_exists` và phải phân biệt bằng `team_id`.
- **D-3 Đổi domain chỉ khi danh sách workspace trống**: tránh workspace của tổ chức cũ nằm lại dưới domain mới (vision: domain thứ hai phải hỏi lại phép về LLM).
- **D-4 Có xoá workspace ngay ở 173b** (lộ trình để "gỡ workspace" ở 178): chưa có token hay memo nào gắn vào, và thiếu nó thì gõ sai không sửa được. 178b vẫn làm phần dừng memo, xoá token, giữ memo.
- **D-5 Xác nhận gateway gửi kèm dấu vân admin đang nhìn**, server so với giá trị hiện tại; không có nút "xác nhận giá trị hiện tại" mù.
- **D-6 Bảng cho workspace, `SettingStore` cho domain và xác nhận:** 174b cần id bền để gắn token; hai giá trị kia chỉ có một của mỗi loại.
- **D-7 Tối đa 10 workspace, tên 1–60 ký tự**: số tạm.
- **D-8 Một workspace là đủ cho M0** (user chốt 2026-12-24): giữ bước gộp và ngưỡng G1–G3. Cổng dùng thật cuối M2 vẫn đòi cả hai workspace.

Tạm chốt cho 173f (analyst đề xuất):
- **D-9 Tên:** tool "Slack Catchup", mục nav "Cài đặt Slack".
- **D-10 Member** gặp trang chưa được cấp quyền có sẵn. Câu "Liên hệ admin nếu bạn cần dùng" hơi lệch vì tool chưa cấp được, nhưng member không có đường nào dẫn tới URL này; không thêm biến thể mới.
- **D-11 Đã có workspace thì ẩn ô đổi domain** và nói lý do, thay vì cho gõ rồi báo lỗi.
- **D-12 `workspace_in_use`** chỉ báo lỗi. Số người kết nối và memo đang chạy để 178f đưa vào hộp xác nhận.
- **D-13 Không chủ đề đẩy:** tab khác thấy thay đổi khi quay lại cửa sổ hoặc tải lại.

advisor: bỏ qua lượt agent riêng; phiên này không mở subagent, orchestrator tự so phương án theo `.claude/agents/solution-advisor.md` (D-1, D-2, D-6 và bảng kỹ thuật).

## Ngoài phạm vi
- Token, bảng kết nối, kiểm `enterprise_id` (174b); gỡ workspace trọn luồng (178b); trang cấu hình (173f).
- Sửa tên hay host của workspace (xoá rồi thêm); rút lại xác nhận gateway; chủ đề đẩy.
- Mọi thay đổi ở `packages/ai-core`.
- (173f) Màn kết nối (174f), chọn channel (175f), hộp gỡ workspace trọn luồng (178f), cấp tool cho member (M4).

## Câu hỏi mở
- [x] ADR-0070 và ADR-0071: user duyệt 2026-12-24.
- [x] Ba đề xuất cho 176b: gọi song song, gọi lại một lần theo `retry-after`, lưu số token. User chốt 2026-12-24, đã làm (spec 176).
- [ ] Có thêm phần thử gateway vào `litellm-check` không.
- [ ] Host của workspace 2 (D-2).
- [x] (173f) Sửa và khoá lại một dòng ở mỗi e2e 088 và 145: user đồng ý 2026-12-24.
- [ ] (173f) Tên hiển thị "Slack Catchup": dùng tạm, user chốt lúc nào cũng được.

## Kế hoạch implement
1. Domain: `allowed-workspace.ts`, `gateway-confirmation.ts` (+ test).
2. Migration 0048, port và repository SQLite (+ test).
3. Application `source-settings.ts`, `catchup-line.ts` (+ test).
4. HTTP, danh mục tool, composition root, `server/app.ts` (+ test phân quyền, bảng route, L19).
5. Docs: hướng dẫn tool, context, thuật ngữ, ADR, lộ trình, vận hành.

**173f** (sau design và e2e đỏ):
1. Khai tool, route, registry, với trang chỉ có tải, lỗi tải (AC-10, AC-11, AC-20) + unit router, `tool-access`.
2. `api.ts`, logic thuần: mã lỗi → câu, trạng thái gateway → phần hiện (+ test).
3. Khối domain (AC-12, AC-13).
4. Khối workspace: thêm, xoá có xác nhận (AC-14 tới AC-17).
5. Khối gateway (AC-18, AC-19).
6. Docs: hướng dẫn tool (màn hình, thư mục web), lộ trình; `whats-new.json` với `tool: "app"`, `audience: "admin"`.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-24 | Orchestrator (phiên duet) tự viết spec theo `.claude/agents/analyst.md`; quyền uỷ toàn bộ nên tự duyệt GATE 1. Điểm dừng 1 và 2: user chốt một workspace là đủ |
| 2 Design | 2026-12-24 | Bỏ qua: phần `b` không có UI |
| 3 Khoá hành vi | 2026-12-24 | Bỏ qua: không e2e ở phần `b`, mọi AC khoá bằng unit |
| 4 Implement | 2026-12-24 | Orchestrator tự làm theo `.claude/agents/implementer.md` |
| 5 Verify | 2026-12-24 | Phiên duet không cài package: test thuần (domain, application, SQLite, L19, migration) chạy tại chỗ bằng Node với vitest tự viết ngoài repo; test route, typecheck đủ và e2e do CI của PR #47 chạy |
| 6 Review | 2026-12-24 | Orchestrator tự đọc lại diff, không có agent review riêng |
| 6b Có gì mới | 2026-12-24 | Để 173f soạn: người dùng chưa thấy gì, story 173 chưa ✅ |
| 173f-1 Phân tích | 2026-12-24 | Analyst bổ sung AC-10 tới AC-20, tác động web, cách dựng trạng thái e2e. Harness đủ, API không thiếu gì chặn việc. Chờ user: sửa e2e 088, 145 |
| 173f GATE 1 | 2026-12-24 | Orchestrator duyệt AC-10 tới AC-20 và D-9 tới D-13 theo quyền user cấp (spec, ADR, design, khoá e2e). advisor: bỏ qua — chỉ là giao diện theo khuôn `jira-settings`, API không đổi. User đồng ý sửa và khoá lại e2e 088, 145 |
| 173f-2 Design, GATE 2 | 2026-12-24 | Canvas 28 khung ở mục UI. Orchestrator duyệt theo quyền user cấp, nhận cả 9 chỗ lệch, AC không đổi. Kế: e2e |
| 173f-3 Khoá hành vi, GATE 3 | 2026-12-24 | `e2e/specs/173-slack-catchup-settings.spec.ts` 39 test, orchestrator tự chạy: 39 đỏ vì chưa có giao diện. Orchestrator duyệt và khoá theo quyền user cấp; cùng lúc khoá lại 088, 145 (mỗi chỗ thêm `"slack-catchup"`). Trước khi sửa, `pnpm verify` xanh 1124/1124. Lưu ý cho implementer: ô tên không đặt `maxLength`; testid và copy ở mục UI là hợp đồng; đang gửi thì Enter không sinh request thứ hai |
| 173f-4 Implement | 2026-12-24 | `tools/slack-catchup/features/source-settings`; e2e liên quan 131/131 |
| 173f-5 Verify | 2026-12-24 | `pnpm verify` xanh, 1163/1163 e2e; sau các sửa bên dưới chạy lại typecheck, unit liên quan và 173 (39/39). Verify đủ lần nữa gộp vào 174f |
| 173f-6 Review | 2026-12-24 | Không must-fix; sửa S1 (câu lỗi theo domain cũ), S2 (trạng thái gateway sau tải lại), S3 (dùng response khi ghi), N1, N2. Để lại N3, N4 |
| 173f-5b Dùng thử | 2026-12-24 | Vai admin không rành Slack, làm xong trọn việc. Sửa: cảnh báo khi workspace mang địa chỉ tổ chức (không chặn, D-2 chưa đo), mô tả domain, câu báo đã xoá. Để lại: không có nút sửa workspace; câu lỗi tên trống; chữ "Dấu vân"; link Cài đặt AI mở đầu trang; 176f phải báo khi thiếu key AI |
| 173f-6b Có gì mới | 2026-12-24 | Có note, agent `whats-new-writer` |
