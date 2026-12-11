# 088 — Khung tool Worklog Assistant: đăng ký, quyền, địa chỉ Jira và cổng Jira

- Trạng thái: approved
- Tool: worklog-assistant
- Context: **Worklog** (`tools/worklog-assistant/contexts/worklog`, mới: địa chỉ Jira, kiểm tra máy chủ Jira) + port ACL `JiraGateway` ở `tools/worklog-assistant/shared/ports/` + shell (registry web, danh mục tool backend, khu Quản trị: cấp tool không theo project). Không đổi Identity & Access domain/DB, translator, `packages/*`. Không migration (địa chỉ Jira ở `SettingStore`)
- Cần UI: **có (ít)**: trang tool `/worklog-assistant`, trang cài đặt Jira chỉ admin, ô chọn tool không theo project ở Link mời và Thành viên. Mục UI chờ designer (yêu cầu cho designer ở mục UI)

> **Nguồn:** `docs/product/tools/worklog-assistant/roadmap.md` dòng 088 (M1, cỡ M), "Phụ thuộc ngoài tool" (platform 029–033, 058–063, 032), "ADR cần viết" mục 2, "Câu hỏi mở theo story" (088: URL Jira ở màn quản trị hay `config.json`), Nhật ký 2026-12-11 (bỏ 085, dời 086; port `JiraGateway` + fake chuyển sang 088; GZ1 user tự xác nhận Jira công ty là Server/DC có Personal Access Tokens; GZ3/GZ4/GZ11 chưa đo). `vision.md` mục 4 (URL Jira do admin đặt; Jira Cloud, nhiều Jira host ngoài phạm vi), 5 (Jira là hệ ngoài mới → port + fake trước), 6.1 D1 (PAT từ 8.14), 6.2 GZ1/GZ8, 10.4 (thao tác quản trị đặt trong tool, route `adminOnly`), 10.5 (`JiraGateway` ở `tools/<tool>/shared/`). ADR-0017, ADR-0028, ADR-0031 (quyền theo tool), ADR-0032 (link mời), spec 068 (mẫu trang cài đặt + nút kiểm thử).

## User story
Là admin của Bridge Tools, tôi muốn có tool Worklog Assistant trong shell, cấp được nó cho đồng nghiệp qua link mời hoặc màn Thành viên, và đặt + kiểm tra địa chỉ Jira Server/DC của công ty trên trang cài đặt của tool, để các story sau (089 kết nối PAT, 090 đọc worklog) có sẵn chỗ đặt, quyền và cổng Jira đã kiểm được máy chủ.

## Hiện trạng (dữ kiện, đọc repo 2026-12-11, nhánh `claude/code-run-oxqlbq`)
- Web: `app/tool-registry.ts` = `[translatorTool, adminTool]`; tool mới = `tools/<id>/{tool.ts,routes.ts,features/}` + một dòng registry + nối route trong `app/router.tsx`; route gọi `requireTool(id)` đầu `beforeLoad`, trang chỉ admin gọi thêm `requireAdminPage` (061), mục nav `adminOnly: true`.
- Backend: `server/tool-catalog.ts` `GRANTABLE_TOOLS = [{ id: "translator", scope: "project" }]`; route của tool qua `register<Tool>Api(api, deps, viewerOf, …)` gọi một dòng trong `server/app.ts`; harness tool `<tool>Harness(deps)` mount trong `test-harness/routes.ts`.
- **Quyền:** `decideRouteAccess` (Identity domain): member được cấp tool chỉ có `read` và `self`; `write` luôn chỉ admin. Domain + DB đã hỗ trợ tool `scope: "none"` (`checkToolGrants`, `checkInviteTemplate`, `ReadUserAccess` chuẩn hoá `projects: null`, bảng `user_tool_grant` không cần hàng project; trang nhận lời mời 059 `grantLine` đã in tên tool khi không có project).
- **Khoảng trống phía web Quản trị:** `Selection = tool → id project[]`; `createInviteBody`, `canCreate` (Link mời) và `accessBody` (Thành viên, có chú thích "tool `scope: "none"` sẽ bị bỏ khỏi thân … cần xử lý riêng") bỏ mọi tool không có project; `CreateInviteForm`/`AccessEditor` chỉ vẽ bộ chọn project; `InviteRow` và `accessLines` in `"<tool> · <project…>"` (với tool không project sẽ thành `"Worklog Assistant · "`).
- `/` là Inbox của translator: member chỉ được cấp tool khác sẽ thấy trang "Không có quyền truy cập Issue Translator" sau đăng nhập/nhận lời mời.
- `SettingStore` (khoá `<context>.<tên>`, `^[a-z]+\.`) dùng được cho `worklog.jiraBaseUrl`. Mẫu trang cài đặt + kiểm thử kết nối: 068 (`POST …/check` là route `write`, kết quả kiểm thử luôn 200 + `result`).
- Luật L13 (`architecture.test.ts`): ngoài `contexts/ai-secrets/infrastructure/` không file nào được import `@app/ai-core` → adapter Jira không dùng được `classifyNetworkError` của AI core.
- e2e đã khoá nhạy với tool mới: `049` AC-2 (cửa sổ 720px, sidebar của **admin** xếp ngang phải cao < 450px), `030` (member không tool: `/` vẫn là trang "Chưa có tool nào"), `058`/`033`/`063` (chọn project bằng `invite-project-option` / `member-access-project-option`, lọc theo tên project nên ô tool mới không làm vỡ nếu giữ testid cũ).

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng.** Đúng roadmap 088 và 10.4 (quản trị trong tool, không thêm vào màn Thành viên). Port `JiraGateway` chuyển từ 085 sang đây theo nhật ký 2026-12-11.
2. **Adapter thật trong 088 chỉ có một thứ để gọi.** Chưa có PAT (089) nên lần gọi Jira duy nhất hợp lý là `GET /rest/api/2/serverInfo` **không xác thực**: kiểm địa chỉ đúng là Jira, lấy phiên bản (≥ 8.14 mới có PAT, D1). Đây cũng là nửa đo được của GZ1 (nửa còn lại, PAT dùng được, kiểm ở 089). Port 088 **chỉ khai `checkServer`**; `whoAmI` (089), đọc worklog (090) do story đó thêm cùng fake + contract (D-4), để không có phương thức "khai mà chưa cài".
3. **`serverInfo` ẩn danh có thể bị chặn.** Tài liệu Atlassian cho phép admin Jira chặn endpoint này với người chưa đăng nhập (urlrewrite trả 403), và lỗi JRASERVER-71317 ghi "Fix Version 10.2.0" cho việc trả thông tin phiên bản cho người ẩn danh. Nên 401/403 là **kết quả dự kiến** (`auth_required`: "máy chủ trả lời nhưng cần đăng nhập; kiểm lại phiên bản khi có PAT ở 089"), không phải lỗi. **Cần kiểm chứng** trên Jira công ty (D-5).
4. **Cấp tool không theo project là việc của platform, chưa từng có UI.** Đây là phần làm 088 vượt mức "khung tool": 4 hàm thuần + 2 form + 2 dòng hiển thị ở khu Quản trị (D-3). Không làm thì member không bao giờ được cấp tool → không đạt "Xong khi" của M1.
5. **Trang mặc định cho member không có translator.** Không xử lý thì đồng nghiệp chỉ dùng Worklog Assistant luôn đáp xuống trang "không có quyền" của Issue Translator sau đăng nhập. Đề xuất `/` chuyển sang trang đầu của tool hiển thị đầu tiên khi người dùng không thấy translator nhưng thấy tool khác (D-6, AC-7). Không đổi hành vi đã khoá (030: không tool nào → vẫn "Chưa có tool nào"; member có translator → vẫn Inbox).
6. **Cỡ M, sát trần (đánh giá thật: ~1–1,3 ngày).** Nếu implementer vượt, đường cắt đã định sẵn (Câu hỏi 1): tách **088b** = nút Kiểm tra + adapter thật + contract (AC-11…AC-15); 088 giữ khung tool, quyền, URL Jira, port + fake. 088b vẫn trước 089.
7. **Địa chỉ Jira không phải bí mật**, lưu rõ ở `SettingStore` (khác base URL LiteLLM của 067, bị niêm phong do checklist epic). Vẫn giữ luật repo: không in host/URL vào log (`[jira]` chỉ mã). Admin thấy URL đầy đủ trên trang của mình; member chỉ biết "đã đặt / chưa đặt" (Câu hỏi 4).
8. **http hay https.** Jira nội bộ có thể chỉ có `http://`. Chặn http thì tool có thể không dùng được; cho http thì PAT (089) đi dạng rõ giữa server app và Jira (cùng loại rủi ro LAN HTTP đã chấp nhận). Đề xuất cho cả hai, http có cảnh báo (Câu hỏi 3).
9. **Rủi ro e2e đã khoá 049 AC-2:** thêm một tool có 2 mục nav cho admin làm sidebar ngang ở 720px cao thêm. Designer phải giữ < 450px (yêu cầu UI-5); implementer chạy 049 trước khi xin duyệt.
10. **Ghi của member về sau.** `write` chỉ admin (ADR-0031) nên mọi thao tác của member ở 089+ (lưu PAT, log worklog) phải là `self`. Không thuộc 088, ghi lại để analyst 089 biết (Ngoài phạm vi).

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Định danh, URL, chỗ đặt
- `<tool>` = `worklog-assistant` ở mọi nơi (ADR-0028): `ToolDefinition.id`, `tool` trong metadata route, thư mục web/backend, tiền tố query key, tiền tố URL.
- Tên hiển thị: **"Worklog Assistant"** (registry web). Danh mục backend: `GRANTABLE_TOOLS` thêm `{ id: "worklog-assistant", scope: "none" }` (thứ tự sau translator).
- Web: trang tool `/worklog-assistant`, trang cài đặt Jira `/worklog-assistant/admin` (chỉ admin). Registry: `[translatorTool, worklogAssistantTool, adminTool]`.
- Backend: `tools/worklog-assistant/{contexts/worklog/{domain,application,infrastructure},http/worklog-assistant-api.ts,shared/ports/jira-gateway.port.ts (+ testing/jira-gateway.contract.ts),test-harness/{fake-jira-gateway.ts,routes.ts}}`. Không `queries/` ở 088 (một context, route gọi use case đọc).

### D-2. API (`/api/worklog-assistant/*`, mọi route qua `createApiRouter`)
| Method + path | Metadata | Vào | Ra |
|---|---|---|---|
| `GET /api/worklog-assistant/setup` | `{ tool: "worklog-assistant", access: "read" }` | – | `200 { jira: { configured: boolean } }` (không trả URL) |
| `GET /api/worklog-assistant/admin/jira` | `read`, `adminOnly: true` | – | `200 { baseUrl: string \| null, insecure: boolean }` (`insecure` = scheme `http:`) |
| `PUT /api/worklog-assistant/admin/jira` | `write` | `{ baseUrl: string }` (zod strict) | `200 { baseUrl, insecure }` (đã chuẩn hoá) · `400 { error: "invalid_jira_url", reason }` · `400 invalid_input` |
| `POST /api/worklog-assistant/admin/jira/check` | `write` | `{ baseUrl?: string }` (strict; vắng = URL đã lưu) | `200 { result: JiraServerCheckDto }` · `400 invalid_jira_url` · `409 { error: "jira_url_not_set" }` |
- Kiểm tra **không lưu gì**, không đổi URL đã lưu (như 068). Không đăng ký chủ đề đẩy mới: trang tool tải lại `setup` khi focus (Câu hỏi 6).
- `JiraServerCheckDto`: `{ kind: "ok", version, pat: "supported" | "unsupported" | "cloud" }` · `{ kind: "auth_required" }` · `{ kind: "redirect" }` · `{ kind: "http", status }` · `{ kind: "not_jira" }` · `{ kind: "unreachable", reason: "timeout" | "dns" | "refused" | "tls" | "network" }`.

### D-3. Cấp tool không theo project ở khu Quản trị (platform, web)
- `Selection` đổi thành: tool `scope: "project"` → `readonly string[]` (như cũ); tool `scope: "none"` → `true` khi được chọn (vắng = không chọn).
- Link mời: `CreateInviteForm` vẽ mỗi tool `scope: "none"` một ô chọn tên tool (không bộ chọn project); `createInviteBody` gửi `{ tool }` (không `projects`) cho tool đó; `canCreate` bật khi chọn ít nhất một tool (project hợp lệ như cũ hoặc tool không theo project). `InviteRow`: tool không project in **tên tool** (không " · ").
- Thành viên: `AccessEditor` cùng ô chọn; `accessBody` gửi `{ tool }`; `accessToSelection` đặt `true` cho tool đã cấp không project; `accessLines` in tên tool. Bỏ chú thích cảnh báo cũ trong `accessBody`.
- Backend Identity **không đổi** (đã hỗ trợ). Chỉ cần `GRANTABLE_TOOLS` + `grantable-tools` trả thêm `{ tool: "worklog-assistant", scope: "none", projects: [] }` (đã có sẵn nhánh `scope === "none"`).
- `GrantableProjectCatalog` không đổi (tool khác → `[]`).

### D-4. Port `JiraGateway` (ACL, `tools/worklog-assistant/shared/ports/jira-gateway.port.ts`)
```ts
interface JiraGateway {
  /** GET <baseUrl>/rest/api/2/serverInfo, không xác thực, không theo chuyển hướng. Không ném cho ca dự kiến. */
  checkServer(baseUrl: JiraBaseUrl, opts: { timeoutMs: number; signal?: AbortSignal }): Promise<JiraServerProbe>;
}
type JiraServerProbe =
  | { kind: "ok"; version: string; versionNumbers: readonly number[]; deploymentType: string | null }
  | { kind: "auth_required"; status: 401 | 403 } | { kind: "redirect"; status: number }
  | { kind: "http"; status: number } | { kind: "not_jira" }
  | { kind: "unreachable"; reason: "timeout" | "dns" | "refused" | "tls" | "network" };
```
- **Ranh giới:** 088 chỉ có `checkServer`. Story sau thêm phương thức + ca fake + ca contract của mình: 089 `whoAmI` (`GET /rest/api/2/myself`, Bearer PAT; cũng dùng `checkServer` có PAT để đọc phiên bản khi ẩn danh bị chặn); 090 đọc worklog (cách đọc theo số đo GZ3). Danh sách endpoint cố định nằm trong ADR-0044, mỗi story thêm endpoint thì cập nhật ADR.
- Adapter thật `HttpJiraGateway` (`contexts/worklog/infrastructure/jira-http/`): `fetch` của Node, `Accept: application/json`, **không** header `Authorization`/cookie ở 088, `redirect: "manual"` (3xx → `redirect`, không đi theo), không retry, timeout (mặc định 10 giây, `AbortSignal.timeout` + signal của request), đọc tối đa 64 KiB thân. Phân loại: 2xx + JSON có `version` dạng `^\d+(\.\d+){0,3}$` (≤ 40 ký tự) → `ok` (`versionNumbers` lấy từ trường cùng tên nếu là mảng số, không thì tách từ `version`; `deploymentType` chỉ giữ nếu là chuỗi ≤ 20 ký tự); 2xx khác → `not_jira`; 401/403 → `auth_required`; 3xx → `redirect`; 4xx/5xx khác → `http`; lỗi mạng → `unreachable` theo mã Node (`ETIMEDOUT`/abort → `timeout`, `ENOTFOUND`/`EAI_AGAIN` → `dns`, `ECONNREFUSED` → `refused`, mã TLS/chứng chỉ → `tls`, còn lại `network`). Bộ phân loại lỗi mạng tự viết trong tool (L13 cấm import AI core). Không có `message` lỗi, URL, host hay thân response trong kết quả.
- Fake `FakeJiraGateway` (`tools/worklog-assistant/test-harness/`): kịch bản `{ serverInfo: { version, versionNumbers?, deploymentType? } } | { status } | { redirect: number } | { notJira: true } | { unreachable: reason }`; mặc định `{ serverInfo: { version: "9.12.0", versionNumbers: [9,12,0], deploymentType: "Server" } }`; đếm mọi lần gọi, ghi URL lần cuối (chỉ unit đọc). Contract chung `jira-gateway.contract.ts` chạy cho fake và cho adapter thật trỏ vào server `node:http` cục bộ (127.0.0.1, cổng 0) — không gọi Jira thật.

### D-5. Domain Worklog (thuần)
- `parseJiraBaseUrl(raw)` → `{ ok: true, url, insecure }` | `{ ok: false, reason }`, lý do đầu tiên gặp theo thứ tự: `empty` (sau trim) · `too_long` (> 2048) · `has_query` (`?`) · `has_fragment` (`#`) · `not_absolute` (`new URL` lỗi / không host) · `bad_scheme` (khác `http:`/`https:`) · `has_credentials` · `has_rest_path` (pathname chứa đoạn `/rest/` hoặc kết thúc `/rest`). Chuẩn hoá: `new URL(s).href` bỏ `/` cuối (giữ đường dẫn ngữ cảnh như `/jira`). `insecure = protocol === "http:"`.
- `patSupportOf(probe ok)`: `deploymentType` không phân biệt hoa thường = `cloud` → `cloud`; `versionNumbers` ≥ [8,14] → `supported`; còn lại `unsupported`. Nguồn: D1 (PAT từ 8.14). **Cần kiểm chứng:** giá trị `deploymentType` của Jira DC công ty (tài liệu cộng đồng cho thấy `"Server"`; không dùng nó cho gì khác ngoài nhận Cloud).
- Use case (application): `GetJiraSetup` (đọc `{ configured }` / `{ baseUrl, insecure }`), `SetJiraBaseUrl` (kiểm + lưu `SettingStore` khoá `worklog.jiraBaseUrl`, ghi đè; ghi log), `CheckJiraServer` (URL từ body đã kiểm hoặc URL đã lưu → `JiraGateway.checkServer` → DTO + log). Không xoá URL ở 088 (Câu hỏi 5).

### D-6. Trang mặc định khi không thấy translator
- Hàm thuần ở shell (`app/identity/tool-access.ts`): `defaultLanding(tools, session)` → `null` (giữ `/`) khi phiên chưa biết, admin, thấy translator, hoặc không thấy tool nào; ngược lại → `to` của mục nav đầu tiên (đã lọc `visibleNavItems`) của tool hiển thị đầu tiên. Guard của `/` gọi nó **trước** `requireTool("translator")` và `redirect` (thay URL). Không đổi `safeRedirect` hay luồng đăng nhập: sau đăng nhập/nhận lời mời vẫn về `/`, rồi `/` chuyển tiếp.

### D-7. Log
- Tiền tố `[jira]` (thêm vào bảng "Dòng trạng thái trong log" ở `docs/operations/README.md`): `[jira] URL_SET by=<userId> scheme=<http|https>` và `[jira] SERVER_CHECK result=<kind>[ status=<n>][ reason=<r>][ pat=<supported|unsupported|cloud>]`. Không URL, host, đường dẫn, phiên bản, thân response.

## Acceptance criteria
Dữ liệu Jira trong e2e luôn từ `FakeJiraGateway` qua harness. Testid trong AC là đề xuất; designer chốt ở mục UI, e2e-writer theo mục UI.

```gherkin
Scenario: AC-1 Admin thấy tool trong sidebar và mở trang tool khi chưa đặt địa chỉ Jira
  Given admin đã đăng nhập, chưa đặt địa chỉ Jira
  Then sidebar có nhóm tool "Worklog Assistant" (li[data-tool="worklog-assistant"]) với mục trang tool và mục cài đặt Jira
  When admin bấm mục trang tool
  Then URL là /worklog-assistant, trang có tiêu đề và lời dẫn "Kết nối Jira" (worklog-home)
  And trang hiện trạng thái chưa đặt địa chỉ Jira cho admin (worklog-jira-unset) kèm link tới trang cài đặt Jira

Scenario: AC-2 Member được cấp tool thấy trang tool, không thấy mục cài đặt
  Given member "mai" được cấp Worklog Assistant (không project), không được cấp translator
  When mai mở /worklog-assistant
  Then sidebar có nhóm Worklog Assistant chỉ với mục trang tool (không mục cài đặt Jira), không có nhóm Issue Translator
  And khi chưa đặt địa chỉ Jira: trang hiện trạng thái chưa đặt cho member (worklog-jira-unset, câu nhờ admin), không link tới trang cài đặt
  When admin đặt địa chỉ Jira hợp lệ và mai tải lại trang
  Then trang hiện trạng thái đã đặt (worklog-jira-ready) với lời dẫn kết nối Jira
  And thân GET /api/worklog-assistant/setup không chứa địa chỉ Jira

Scenario: AC-3 Member không được cấp tool bị chặn
  Given member "an" chỉ được cấp translator
  Then sidebar không có nhóm Worklog Assistant
  When an mở /worklog-assistant
  Then trang chưa được cấp quyền (no-access-page, data-tool="worklog-assistant"), URL giữ nguyên
  And GET /api/worklog-assistant/setup trả 403 { error: "forbidden" }

Scenario: AC-4 Trang và API cài đặt Jira chỉ dành cho admin
  Given member "mai" được cấp Worklog Assistant
  When mai mở /worklog-assistant/admin
  Then trang chưa được cấp quyền biến thể admin (data-reason="admin")
  And GET /api/worklog-assistant/admin/jira, PUT /api/worklog-assistant/admin/jira, POST /api/worklog-assistant/admin/jira/check của mai đều trả 403 forbidden
  And FakeJiraGateway không nhận lần gọi nào

Scenario: AC-5 Link mời cấp Worklog Assistant không kèm project
  Given admin ở trang Link mời
  Then form tạo link có ô chọn "Worklog Assistant" không kèm bộ chọn project, bên cạnh bộ chọn project của Issue Translator
  When admin chỉ chọn Worklog Assistant rồi tạo link
  Then link được tạo; hàng link ghi "Worklog Assistant" (không có " · " thừa)
  When một người mở link và tạo tài khoản
  Then trang nhận lời mời liệt kê "Worklog Assistant"; sau khi tạo, người đó thấy nhóm Worklog Assistant và không thấy Issue Translator
  When admin chọn cả Worklog Assistant và một project translator rồi tạo link
  Then quyền của link gồm cả hai

Scenario: AC-6 Màn Thành viên cấp và gỡ Worklog Assistant
  Given member "an" chỉ được cấp translator project P1
  When admin mở "Sửa quyền" của an, bật Worklog Assistant và lưu
  Then hàng của an có dòng quyền "Worklog Assistant" và dòng translator P1 giữ nguyên
  When admin tắt Worklog Assistant và lưu
  Then hàng chỉ còn dòng translator; an tải lại /worklog-assistant thì thấy trang chưa được cấp quyền

Scenario: AC-7 Trang mặc định cho người không thấy translator
  Given member "mai" chỉ được cấp Worklog Assistant
  When mai đăng nhập (hoặc mở /)
  Then URL thành /worklog-assistant và trang tool hiện (không có trang "không có quyền" của Issue Translator)
  And member chỉ được cấp translator mở / vẫn ở Inbox; member không được cấp tool nào mở / vẫn thấy "Chưa có tool nào" (hành vi 030 không đổi)

Scenario: AC-8 Admin đặt địa chỉ Jira
  Given admin ở /worklog-assistant/admin, chưa đặt địa chỉ
  When admin nhập "  https://jira.example.test/jira/  " và bấm Lưu
  Then trang hiện địa chỉ đã lưu "https://jira.example.test/jira" và thông báo đã lưu
  And tải lại trang vẫn hiện địa chỉ đó; FakeJiraGateway không nhận lần gọi nào
  When admin lưu địa chỉ khác hợp lệ
  Then địa chỉ mới thay địa chỉ cũ

Scenario: AC-9 Địa chỉ Jira không hợp lệ bị từ chối, không lưu
  Given admin đã lưu "https://jira.example.test"
  When admin lưu lần lượt "", "jira.example.test", "ftp://jira.example.test", "https://u:p@jira.example.test", "https://jira.example.test/?a=1", "https://jira.example.test/#x", "https://jira.example.test/rest/api/2"
  Then mỗi lần trang hiện câu lỗi theo lý do (empty, not_absolute, bad_scheme, has_credentials, has_query, has_fragment, has_rest_path) ngay ô nhập
  And API trả 400 { error: "invalid_jira_url", reason } và địa chỉ đã lưu vẫn là "https://jira.example.test"

Scenario: AC-10 Địa chỉ http được nhận kèm cảnh báo
  When admin lưu "http://jira.example.test"
  Then địa chỉ được lưu và trang hiện cảnh báo địa chỉ không mã hoá (worklog-jira-insecure)
  When admin lưu lại địa chỉ https
  Then cảnh báo biến mất

Scenario: AC-11 Kiểm tra máy chủ Jira thành công
  Given FakeJiraGateway trả serverInfo phiên bản "9.12.0" (versionNumbers [9,12,0], deploymentType "Server")
  When admin bấm Kiểm tra với địa chỉ trong ô nhập
  Then trang hiện kết quả thành công kèm phiên bản "9.12.0" và câu "hỗ trợ Personal Access Token"
  And FakeJiraGateway nhận đúng 1 lần gọi với địa chỉ đã chuẩn hoá; địa chỉ đã lưu không đổi (kiểm tra không lưu)

Scenario: AC-12 Phiên bản không hỗ trợ PAT, Jira Cloud
  Given FakeJiraGateway trả phiên bản "8.13.5" ([8,13,5])
  When admin bấm Kiểm tra
  Then kết quả cảnh báo: phiên bản này chưa có Personal Access Token (cần 8.14 trở lên)
  Given FakeJiraGateway trả deploymentType "Cloud"
  When admin bấm Kiểm tra
  Then kết quả cảnh báo: Jira Cloud không thuộc phạm vi tool

Scenario: AC-13 Kiểm tra thất bại được phân loại
  When FakeJiraGateway lần lượt trả 403, chuyển hướng 302, 404, thân không phải Jira, không tới được (timeout), không tới được (tls)
  Then trang hiện câu riêng cho từng loại (auth_required là trạng thái trung tính "cần đăng nhập, sẽ kiểm lại khi có token"; còn lại là lỗi có gợi ý)
  And không câu nào chứa địa chỉ Jira, thân response hay thông điệp lỗi gốc

Scenario: AC-14 Nút Kiểm tra dùng ô nhập, không cần lưu trước
  Given chưa lưu địa chỉ và ô nhập trống
  Then nút Kiểm tra vô hiệu
  When admin gõ địa chỉ không hợp lệ và bấm Kiểm tra
  Then trang hiện lỗi định dạng như AC-9, FakeJiraGateway không nhận lần gọi nào
  And POST /api/worklog-assistant/admin/jira/check với thân {} khi chưa lưu địa chỉ trả 409 { error: "jira_url_not_set" }

Scenario: AC-15 Adapter thật gọi đúng một endpoint, không mang xác thực, không đi theo chuyển hướng
  Given HttpJiraGateway trỏ vào server node:http cục bộ
  When checkServer("http://127.0.0.1:<port>/jira")
  Then server nhận đúng một request GET /jira/rest/api/2/serverInfo, có Accept: application/json, không Authorization, không Cookie
  And 302 tới origin khác → { kind: "redirect" } và origin kia không nhận request nào
  And không trả lời quá timeout → { kind: "unreachable", reason: "timeout" }, cổng đóng → reason "refused", tên không phân giải → reason "dns"; thân > 64 KiB, không phải JSON hoặc version sai dạng → { kind: "not_jira" }
  And cùng bộ contract chạy xanh cho FakeJiraGateway và HttpJiraGateway; kết quả không chứa URL, host hay message lỗi

Scenario: AC-16 Log không lộ địa chỉ Jira
  When admin lưu địa chỉ và kiểm tra (thành công và thất bại)
  Then app ghi "[jira] URL_SET by=<id> scheme=https" và "[jira] SERVER_CHECK result=<kind> …"
  And không dòng log nào chứa host, đường dẫn, phiên bản hay thân response của Jira

Scenario: AC-17 Đăng ký route và luật kiến trúc
  Then bảng route trong api-route.test.ts có đúng bốn route mới với metadata D-2 (tool "worklog-assistant" thuộc KNOWN_TOOLS)
  And tools/worklog-assistant không import tools/translator, contexts/ gốc, @app/ai-core hay test-harness/ gốc; JiraGateway chỉ khai ở tools/worklog-assistant/shared/ports/; HttpJiraGateway chỉ được dựng ở composition-root.ts
  And web: tools/worklog-assistant không import tools/translator hay app/

Scenario: AC-18 Harness reset
  Given admin đã lưu địa chỉ Jira và đặt kịch bản FakeJiraGateway lỗi
  When e2e gọi POST /__test__/reset
  Then địa chỉ Jira chưa đặt, kịch bản fake về mặc định, bộ đếm lần gọi về 0
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-14 | e2e | `e2e/specs/088-worklog-tool-shell.spec.ts` |
| AC-5, AC-6 (logic chọn) | unit | `apps/app/web/src/app/admin/invites/invite-logic.test.ts`, `apps/app/web/src/app/admin/members/member-logic.test.ts` (thân request, `canCreate`, dòng quyền) |
| AC-7 (logic) | unit | `apps/app/web/src/app/identity/tool-access.test.ts` (`defaultLanding`) |
| AC-9, AC-10, AC-12 (logic) | unit | `apps/app/src/tools/worklog-assistant/contexts/worklog/domain/*.test.ts` (`parseJiraBaseUrl` đủ lý do + chuẩn hoá, `patSupportOf`) |
| AC-11 … AC-14 (use case + route) | unit | `…/contexts/worklog/application/*.test.ts`, `…/http/worklog-assistant-api.test.ts` (403/409/400, kiểm tra không ghi `SettingStore`) |
| AC-15 | unit/integration | `…/shared/ports/testing/jira-gateway.contract.ts` + `…/contexts/worklog/infrastructure/jira-http/http-jira-gateway.test.ts`, `…/test-harness/fake-jira-gateway.test.ts` |
| AC-16 | unit | `…/contexts/worklog/application/jira-line.test.ts` (hàm dựng dòng) + test use case ghi log |
| AC-17 | unit | `apps/app/src/server/api-route.test.ts`, `apps/app/src/architecture.test.ts`, `apps/app/web/src/architecture.test.ts` |
| AC-18 | e2e + unit | `e2e/specs/088-worklog-tool-shell.spec.ts` (qua fixture), `…/test-harness/routes.test.ts` nếu có |
| 049 AC-2, 030, 058, 033, 063 | e2e đã khoá | không sửa, phải xanh |

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm): Worklog Assistant (tool), Địa chỉ Jira (`JiraBaseUrl`), Cổng Jira (`JiraGateway`), Kiểm tra máy chủ Jira (`CheckJiraServer` / `JiraServerProbe`), Hỗ trợ PAT (`patSupportOf`), Tool không theo project trên UI Quản trị.
- Context mới: **Worklog** (`docs/domain/bounded-contexts/worklog.md`, đã tạo, phần của 088). `context-map.md`: thêm dòng (cột Tool = `worklog-assistant`).
- Aggregate/invariant/event: không aggregate, không event ở 088. Invariant: địa chỉ Jira đã lưu luôn qua `parseJiraBaseUrl`; mọi lần gọi Jira chỉ tới địa chỉ đã kiểm, không theo chuyển hướng, không mang xác thực ở 088.
- Port mới: `JiraGateway` (tool `shared/ports`). Port dùng lại: `SettingStore`, `Clock` (không cần), viewer qua `viewerOf`.
- ADR: **ADR-0044 nháp (Proposed)** — Cổng Jira Server/DC qua REST v2 (`fetch`, tập endpoint cố định, khoá origin, không redirect/retry, phân loại lỗi, URL ở `SettingStore`, http có cảnh báo). Phần PAT + liên kết định danh do 089 bổ sung vào ADR này.

## UI (nếu có)
*Chờ designer.* Yêu cầu cho designer:
- **UI-1 Trang tool `/worklog-assistant`** (feature `home`, `PageLayout`): một `h1`, lời dẫn "Kết nối Jira" (Jira PAT sẽ nhập ở 089 — không vẽ ô nhập, không nút giả). Ba trạng thái: đang tải / lỗi (Notice + Thử lại) / chưa đặt địa chỉ (bản admin có link tới trang cài đặt; bản member nhờ admin) / đã đặt (lời dẫn: bước tiếp theo là kết nối bằng token cá nhân). Testid đề xuất: `worklog-home`, `worklog-jira-unset`, `worklog-jira-ready`, `worklog-jira-settings-link`.
- **UI-2 Trang cài đặt Jira `/worklog-assistant/admin`** (feature `jira-settings`, theo khuôn trang Cài đặt AI 068): ô "Địa chỉ Jira" (gợi ý dạng `https://jira.congty.vn` hoặc có đường dẫn `/jira`), nút Lưu (primary), nút Kiểm tra (secondary, vô hiệu khi ô trống), địa chỉ đang lưu, câu lỗi theo 8 lý do của `parseJiraBaseUrl`, cảnh báo http, vùng kết quả kiểm tra theo 9 trường hợp (ok-supported, ok-unsupported, ok-cloud, auth_required trung tính, redirect, http, not_jira, unreachable × 5 lý do gộp được thành câu). Kết quả hiện chữ (không chỉ màu), `role="status"`/`role="alert"` đúng loại. Testid đề xuất: `worklog-jira-url-input`, `worklog-jira-save`, `worklog-jira-check`, `worklog-jira-saved-url`, `worklog-jira-url-error`, `worklog-jira-insecure`, `worklog-jira-check-result` (`data-kind`, `data-pat`).
- **UI-3 Sidebar:** tên nhóm "Worklog Assistant", icon mới (thêm vào `shared/ui/Icons.tsx` nếu cần), hai mục: trang tool (testid đề xuất `nav-worklog-home`) và cài đặt Jira `adminOnly` (`nav-worklog-jira-settings`). Nhãn mục do designer chọn.
- **UI-4 Khu Quản trị:** ô chọn tool không theo project trong form Link mời và hộp Sửa quyền (testid đề xuất `invite-tool-option` / `member-access-tool-option` có `data-tool`); giữ nguyên `invite-project-option`, `member-access-project-option` và mọi testid đã khoá của 058/033/063. Dòng quyền hiện tên tool.
- **UI-5 Ràng buộc đã khoá:** ở 720px sidebar xếp ngang của admin (3 nhóm: translator, Worklog Assistant, Quản trị) phải cao < 450px (049 AC-2). Menu ⋯ và hộp thoại Thành viên không đổi bố cục (063).
- Copy tiếng Việt chốt ở mục này; implementer lấy nguyên văn.

## Ngoài phạm vi
- Nhập/lưu Jira PAT, `myself`, liên kết định danh, gỡ liên kết, loại bí mật `jira` (089). Đọc worklog, cache (090). Mọi phương thức `JiraGateway` khác `checkServer`.
- Lệnh `jira-check` / dòng trong `pnpm diagnose` (085 đã bỏ; nếu cần kiểm Jira trên máy công ty ở 088 thì dùng nút Kiểm tra).
- Xoá địa chỉ Jira; đổi địa chỉ khi đã có PAT/liên kết (089 quyết: cảnh báo hoặc chặn).
- Chủ đề đẩy SSE cho tool; badge (092).
- Proxy HTTP cho lời gọi Jira (Node `fetch` không tự đọc `HTTPS_PROXY`); CA nội bộ chỉ qua `NODE_EXTRA_CA_CERTS` như các lời gọi khác của app.
- Đổi `decideRouteAccess`/mức `self` cho thao tác ghi của member (089+ dùng `self`).
- Jira Cloud, nhiều Jira host (vision: ngoài phạm vi).

## Câu hỏi mở
Chiến dịch uỷ quyền orchestrator duyệt GATE; mỗi câu có **mặc định đề xuất**.
- [ ] 1. Cỡ: giữ 088 một story (M sát trần) hay tách? **Mặc định: giữ một story**; đường cắt định sẵn nếu implementer vượt ~1 ngày: **088b** = AC-11…AC-15 (nút Kiểm tra, `HttpJiraGateway`, contract), 088 giữ khung tool, quyền, URL Jira, port + fake (AC-1…AC-10, AC-16 phần `URL_SET`, AC-17, AC-18). 088b phải xong trước 089.
- [ ] 2. URL Jira ở trang cài đặt của tool hay `config.json` (như `GH_HOST`)? **Mặc định: trang cài đặt của tool, lưu `SettingStore` `worklog.jiraBaseUrl`** (roadmap dòng 088; admin đổi không cần khởi động lại; `config.json` chưa có cơ chế khối config theo tool — nợ D-7 của ADR-0028).
- [ ] 3. Cho `http://`? **Mặc định: cho cả http và https, http có cảnh báo** (Jira nội bộ có thể không có TLS; cùng loại rủi ro LAN HTTP đã chấp nhận ở platform). Chặn http là đổi một dòng trong `parseJiraBaseUrl`.
- [ ] 4. Ai thấy địa chỉ Jira? **Mặc định: chỉ admin (trang cài đặt); member chỉ biết đã/chưa đặt**; lưu rõ (không niêm phong), không vào log. 089 có thể cho member thấy link "tạo token trên Jira" nếu cần.
- [ ] 5. Có nút xoá địa chỉ ở 088? **Mặc định: không** (chỉ đặt/thay); 089 quyết hành vi khi đổi địa chỉ lúc đã có PAT.
- [ ] 6. Chủ đề đẩy (SSE) để trang member cập nhật khi admin đặt URL? **Mặc định: không ở 088**; trang tải lại khi focus (mặc định TanStack Query của feature). Đăng ký chủ đề tool khi 092 cần.
- [ ] 7. `/` chuyển tiếp cho người không thấy translator (D-6, AC-7)? **Mặc định: có** (nhỏ, không đổi hành vi đã khoá). Nếu cần cắt: cắt mục này đầu tiên.
- [ ] 8. Kiểm tra dùng địa chỉ đang gõ hay chỉ địa chỉ đã lưu? **Mặc định: địa chỉ đang gõ** (`{ baseUrl }`), vắng thì dùng địa chỉ đã lưu; kiểm tra không lưu.
- [ ] 9. **Cần kiểm chứng (không chặn GATE):** trên Jira công ty, `serverInfo` ẩn danh trả 200 hay 401/403, giá trị `deploymentType`, và phiên bản. Cách kiểm: sau khi merge, admin đặt địa chỉ trên máy công ty và bấm Kiểm tra; ghi kết quả (chỉ `result`, `pat`, phiên bản major.minor) vào Workflow log của spec này. Nếu `auth_required`: 089 phải kiểm phiên bản bằng `serverInfo` có PAT. Nếu `tls`: hướng dẫn `NODE_EXTRA_CA_CERTS` vào `docs/operations/README.md`.
- [ ] 10. Tên nhãn mục sidebar và tên trang: **mặc định để designer chốt** (đề xuất "Kết nối Jira" cho trang tool, "Cài đặt Jira" cho trang admin).

## Kế hoạch implement
(Implementer làm theo thứ tự, mỗi bước một commit `feat(worklog): … (088)` / `feat(admin): … (088)`; `pnpm test` xanh sau mỗi bước.)
1. **Domain Worklog:** `parseJiraBaseUrl` (+ `insecure`), `patSupportOf`, kiểu `JiraServerCheck` + test đủ lý do/chuẩn hoá/ngưỡng 8.14/Cloud.
2. **Port + fake + contract:** `shared/ports/jira-gateway.port.ts`, `shared/ports/testing/jira-gateway.contract.ts`, `test-harness/fake-jira-gateway.ts` + test chạy contract cho fake.
3. **Application:** `GetJiraSetup`, `SetJiraBaseUrl`, `CheckJiraServer` (qua `SettingStore`, `JiraGateway`), `jira-line.ts` (dòng `[jira]`) + test (kiểm tra không ghi setting, 409 khi chưa đặt).
4. **Adapter thật:** `contexts/worklog/infrastructure/jira-http/http-jira-gateway.ts` + bộ phân loại lỗi mạng của tool; chạy contract với server `node:http` cục bộ (redirect, timeout, refused, dns, tls nếu dựng được, body lớn).
5. **HTTP + nối:** `http/worklog-assistant-api.ts` (`registerWorklogAssistantApi`, 4 route D-2, zod strict), một dòng trong `server/app.ts`, `GRANTABLE_TOOLS` thêm tool, composition root (fake: `FakeJiraGateway`; thật: `HttpJiraGateway`), harness `worklogAssistantHarness` (`POST /__test__/worklog-assistant/jira` đặt kịch bản, `GET` đọc `{ calls }`, reset) mount ở `test-harness/routes.ts`, fixture `e2e/support/harness.ts`; cập nhật `api-route.test.ts`, `architecture.test.ts` (luật AC-17).
6. **Web khu Quản trị (D-3):** `Selection` mới, `createInviteBody`/`canCreate`/`accessBody`/`accessToSelection`/`accessLines` + test; ô chọn tool trong `CreateInviteForm`, `AccessEditor`; `InviteRow` in tên tool. Chạy e2e 058/033/063/059.
7. **Web tool:** `tools/worklog-assistant/{tool.ts,routes.ts,features/home,features/jira-settings}` theo mục UI; dòng registry + `router.tsx`; `defaultLanding` + guard `/` (D-6) + test. Chạy e2e 049/030.
8. **Docs:** hướng dẫn tool `docs/product/tools/worklog-assistant/README.md` (trạng thái có code, màn hình, context, thư mục, API, harness, lệnh); `apps/app/src/CLAUDE.md` + `apps/app/web/CLAUDE.md` (bản đồ thư mục: tool thứ hai, cấp tool `scope: "none"`); `docs/architecture/testing-harness.md` (route harness mới); `docs/operations/README.md` (tiền tố `[jira]`, CA nội bộ); ADR-0044 → Accepted + "Ghi nhận khi triển khai"; `CLAUDE.md` gốc mục "Dự án" thêm dòng tool `worklog-assistant`.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-11 | analyst: spec draft, 18 AC (14 e2e + unit/contract), cần UI (ít, chờ designer), 10 câu hỏi mở kèm mặc định; ADR-0044 nháp (Proposed); thêm thuật ngữ vào ubiquitous language; tạo `bounded-contexts/worklog.md`; thêm dòng Worklog vào `context-map.md` |
| GATE 1 | 2026-12-11 | orchestrator duyệt theo quyền uỷ campaign worklog-usable: chọn mặc định cả 10 câu hỏi mở (giữ một story, cắt 088b nếu vượt ~1 ngày). Câu 9 kiểm sau merge trên máy công ty. |
