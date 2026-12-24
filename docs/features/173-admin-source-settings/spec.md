# 173 — Cấu hình Slack Catchup của admin (173b)

- Trạng thái: in-progress (173b xong; 173f chờ)
- Tool: slack-catchup
- Context: catchup (kết nối Slack, khoá gateway)
- Cần UI: không
- Phần: 173b (backend, API). 173f làm trang cấu hình, đọc mục "Hợp đồng API"; lộ trình `docs/product/tools/slack-catchup/roadmap.md`

## User story
Là admin, tôi muốn khai domain Slack được phép, danh sách workspace và xác nhận gateway AI hiện tại được nhận nội dung Slack, để các bước sau (dán token, đọc channel, tạo memo) chỉ chạy trong phạm vi tôi đã cho phép.

## Hành trình
1. Admin mở trang cấu hình (173f) và thấy ba phần: domain, workspace, gateway. Lần đầu cả ba trống.
2. Đặt domain (tên công ty trên Slack), thêm từng workspace bằng tên gợi nhớ và địa chỉ Slack.
3. Đối chiếu dấu vân gateway với trang Cài đặt AI rồi xác nhận.
4. Sau này base URL AI đổi: trạng thái gateway thành "đã đổi", tool không gửi nội dung Slack tới khi admin xác nhận lại.
5. Gõ sai địa chỉ workspace: xoá dòng đó rồi thêm lại.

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

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/server/tool-catalog.test.ts`, `apps/app/src/server/api-route.test.ts`, `apps/app/src/server/slack-catchup-access.test.ts` |
| AC-2, AC-3 | unit | `…/domain/allowed-workspace.test.ts`, `…/application/source-settings.test.ts` |
| AC-4 | unit | `…/infrastructure/sqlite-allowed-workspace-repository.test.ts`, `…/application/source-settings.test.ts` |
| AC-5, AC-6, AC-7 | unit | `…/application/source-settings.test.ts`, `apps/app/src/server/slack-catchup-access.test.ts` |
| AC-8, AC-9 | unit | `…/application/source-settings.test.ts`, `apps/app/src/server/slack-catchup-access.test.ts` |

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

## Quyết định thiết kế (orchestrator tự chốt theo quyền uỷ; user xác nhận cuối chiến dịch)
- **D-1 `ADMIN_ONLY_TOOLS`** trong danh mục nền tảng: tool có thật, chỉ admin, chưa cấp được. Không dùng `SYSTEM_TOOLS` (khu quản trị của nền tảng, không bao giờ cấp được). Khi làm M4 thì chuyển sang `GRANTABLE_TOOLS`; vì vậy route đọc vẫn khai `adminOnly` để chuyển mà quên cũng không lộ.
- **D-2 Domain là tổ chức, workspace là host cụ thể.** Đo ở 170: token trả `<workspace>.slack.com`, khác host `<tổ chức>.enterprise.slack.com`. So một domain duy nhất với token thì hai workspace không cùng khớp được, nên mỗi workspace có host riêng và token phải khớp host trong danh sách. Host của workspace 2 chưa đo; nếu Slack trả cùng một host cho cả hai thì bước thêm sẽ báo `workspace_exists` và phải phân biệt bằng `team_id`.
- **D-3 Đổi domain chỉ khi danh sách workspace trống**: tránh workspace của tổ chức cũ nằm lại dưới domain mới (vision: domain thứ hai phải hỏi lại phép về LLM).
- **D-4 Có xoá workspace ngay ở 173b** (lộ trình để "gỡ workspace" ở 178): chưa có token hay memo nào gắn vào, và thiếu nó thì gõ sai không sửa được. 178b vẫn làm phần dừng memo, xoá token, giữ memo.
- **D-5 Xác nhận gateway gửi kèm dấu vân admin đang nhìn**, server so với giá trị hiện tại; không có nút "xác nhận giá trị hiện tại" mù.
- **D-6 Bảng cho workspace, `SettingStore` cho domain và xác nhận:** 174b cần id bền để gắn token; hai giá trị kia chỉ có một của mỗi loại.
- **D-7 Tối đa 10 workspace, tên 1–60 ký tự**: số tạm.
- **D-8 Một workspace là đủ cho M0** (user chốt 2026-12-24): giữ bước gộp và ngưỡng G1–G3. Cổng dùng thật cuối M2 vẫn đòi cả hai workspace.

advisor: bỏ qua lượt agent riêng; phiên này không mở subagent, orchestrator tự so phương án theo `.claude/agents/solution-advisor.md` (D-1, D-2, D-6 và bảng kỹ thuật).

## Ngoài phạm vi
- Token, bảng kết nối, kiểm `enterprise_id` (174b); gỡ workspace trọn luồng (178b); trang cấu hình (173f).
- Sửa tên hay host của workspace (xoá rồi thêm); rút lại xác nhận gateway; chủ đề đẩy.
- Mọi thay đổi ở `packages/ai-core`.

## Câu hỏi mở
- [x] ADR-0070 và ADR-0071: user duyệt 2026-12-24.
- [x] Ba đề xuất cho 176b: gọi song song, gọi lại một lần theo `retry-after`, lưu số token. User chốt 2026-12-24, đã làm (spec 176).
- [ ] Có thêm phần thử gateway vào `litellm-check` không.
- [ ] Host của workspace 2 (D-2).

## Kế hoạch implement
1. Domain: `allowed-workspace.ts`, `gateway-confirmation.ts` (+ test).
2. Migration 0048, port và repository SQLite (+ test).
3. Application `source-settings.ts`, `catchup-line.ts` (+ test).
4. HTTP, danh mục tool, composition root, `server/app.ts` (+ test phân quyền, bảng route, L19).
5. Docs: hướng dẫn tool, context, thuật ngữ, ADR, lộ trình, vận hành.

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
