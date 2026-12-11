# 088 — Khung tool Worklog Assistant: đăng ký, quyền, địa chỉ Jira và cổng Jira

- Trạng thái: done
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
Dữ liệu Jira trong e2e luôn từ `FakeJiraGateway` qua harness (`/__test__/worklog-assistant/jira`, hợp đồng ở `docs/architecture/testing-harness.md`). Testid chốt ở mục UI (GATE 2); các dòng ghi "(GATE 2)" là chỗ làm rõ hoặc phần thêm ngoài AC đã được nhận.

```gherkin
Scenario: AC-1 Admin thấy tool trong sidebar và mở trang tool khi chưa đặt địa chỉ Jira
  Given admin đã đăng nhập, chưa đặt địa chỉ Jira
  Then sidebar có nhóm tool "Worklog Assistant" (li[data-tool="worklog-assistant"]) với mục trang tool và mục cài đặt Jira
  When admin bấm mục trang tool
  Then URL là /worklog-assistant, trang có tiêu đề và lời dẫn "Kết nối Jira" (worklog-home)
  And trang hiện trạng thái chưa đặt địa chỉ Jira cho admin (worklog-jira-unset, data-role="admin") kèm link "Mở Cài đặt Jira" (worklog-jira-settings-link) tới /worklog-assistant/admin
  When admin đặt địa chỉ Jira hợp lệ và mở lại trang tool
  Then trang hiện trạng thái đã đặt cho admin (worklog-jira-ready, data-role="admin") và vẫn có link "Mở Cài đặt Jira" (GATE 2)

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
  Then trang hiện địa chỉ đã lưu "https://jira.example.test/jira" (worklog-jira-saved-url, badge "Đã đặt"), ô nhập hiện giá trị đã chuẩn hoá và dòng "Đã lưu địa chỉ Jira." (worklog-jira-saved-note, GATE 2)
  And tải lại trang vẫn hiện địa chỉ đó (ô nhập điền sẵn địa chỉ đang lưu); FakeJiraGateway không nhận lần gọi nào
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
  And cảnh báo đi theo địa chỉ đã lưu, không theo ô đang gõ (GATE 2)
  When admin lưu lại địa chỉ https
  Then cảnh báo biến mất

Scenario: AC-11 Kiểm tra máy chủ Jira thành công
  Given FakeJiraGateway trả serverInfo phiên bản "9.12.0" (versionNumbers [9,12,0], deploymentType "Server")
  When admin bấm Kiểm tra với địa chỉ trong ô nhập
  Then trang hiện kết quả thành công kèm phiên bản "9.12.0" và câu "hỗ trợ Personal Access Token"
  And khi địa chỉ trong ô khác địa chỉ đã lưu, kết quả có dòng "Địa chỉ vừa kiểm tra chưa được lưu." trước dòng "Kiểm tra lúc HH:mm." (GATE 2)
  And FakeJiraGateway nhận đúng 1 lần gọi với địa chỉ đã chuẩn hoá (e2e đếm lần gọi; địa chỉ truyền vào fake khoá ở unit); địa chỉ đã lưu không đổi (kiểm tra không lưu)

Scenario: AC-12 Phiên bản không hỗ trợ PAT, Jira Cloud
  Given FakeJiraGateway trả phiên bản "8.13.5" ([8,13,5])
  When admin bấm Kiểm tra
  Then kết quả cảnh báo: phiên bản này chưa có Personal Access Token (cần 8.14 trở lên)
  Given FakeJiraGateway trả deploymentType "Cloud"
  When admin bấm Kiểm tra
  Then kết quả cảnh báo: Jira Cloud không thuộc phạm vi tool

Scenario: AC-13 Kiểm tra thất bại được phân loại
  When FakeJiraGateway lần lượt trả 403, chuyển hướng 302, 404, thân không phải Jira, không tới được (timeout), không tới được (tls)
  Then trang hiện câu riêng cho từng loại (auth_required là trạng thái trung tính "cần đăng nhập, sẽ kiểm lại khi có token", role="status"; còn lại là lỗi có gợi ý, role="alert"; copy ở mục UI)
  And không câu nào chứa địa chỉ Jira, thân response hay thông điệp lỗi gốc

Scenario: AC-14 Nút Kiểm tra dùng ô nhập, không cần lưu trước
  Given chưa lưu địa chỉ và ô nhập trống
  Then nút Kiểm tra vô hiệu (cả khi ô chỉ có khoảng trắng, GATE 2)
  When admin gõ địa chỉ không hợp lệ và bấm Kiểm tra
  Then trang hiện lỗi định dạng như AC-9 ở cùng worklog-jira-url-error (GATE 2), FakeJiraGateway không nhận lần gọi nào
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

### Hợp đồng harness e2e (e2e-writer, 2026-12-11)
Phía e2e đã khai trong `e2e/support/harness.ts` (`JiraServerScript`, `setJiraServer`, `jiraCalls`); phía server do implementer cài ở bước 5 (`tools/worklog-assistant/test-harness/routes.ts`, mount ở `test-harness/routes.ts`). Chi tiết đầy đủ ở bảng endpoint của `docs/architecture/testing-harness.md`.

| Endpoint | Hợp đồng |
|---|---|
| `POST /__test__/worklog-assistant/jira` | Body strict, một trong: `{ serverInfo: { version, versionNumbers?, deploymentType? } }` → `ok` · `{ status: 400–599 }` → 401/403 `auth_required`, còn lại `http` · `{ redirect: 300–399 }` → `redirect` · `{ notJira: true }` → `not_jira` · `{ unreachable: "timeout" \| "dns" \| "refused" \| "tls" \| "network" }`. Đúng → `200 { ok: true }`; sai → `400 { error: "invalid_body" }`, kịch bản cũ giữ. Không xoá bộ đếm, không phát tín hiệu đẩy |
| `GET /__test__/worklog-assistant/jira` | `200 { calls: number }` (mọi lần `checkServer` từ `/reset`); không trả URL |
| `POST /__test__/reset` | Thêm: kịch bản fake về mặc định (serverInfo `9.12.0`, `[9, 12, 0]`, `"Server"`), `calls = 0`; `worklog.jiraBaseUrl` bị xoá qua `clearAllTables` (AC-18) |

Route harness trả JSON (`content-type: application/json`); route chưa có thì app trả HTML của SPA và `Harness` throw "endpoint harness chưa có?".

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm): Worklog Assistant (tool), Địa chỉ Jira (`JiraBaseUrl`), Cổng Jira (`JiraGateway`), Kiểm tra máy chủ Jira (`CheckJiraServer` / `JiraServerProbe`), Hỗ trợ PAT (`patSupportOf`), Tool không theo project trên UI Quản trị.
- Context mới: **Worklog** (`docs/domain/bounded-contexts/worklog.md`, đã tạo, phần của 088). `context-map.md`: thêm dòng (cột Tool = `worklog-assistant`).
- Aggregate/invariant/event: không aggregate, không event ở 088. Invariant: địa chỉ Jira đã lưu luôn qua `parseJiraBaseUrl`; mọi lần gọi Jira chỉ tới địa chỉ đã kiểm, không theo chuyển hướng, không mang xác thực ở 088.
- Port mới: `JiraGateway` (tool `shared/ports`). Port dùng lại: `SettingStore`, `Clock` (không cần), viewer qua `viewerOf`.
- ADR: **ADR-0044 nháp (Proposed)** — Cổng Jira Server/DC qua REST v2 (`fetch`, tập endpoint cố định, khoá origin, không redirect/retry, phân loại lỗi, URL ở `SettingStore`, http có cảnh báo). Phần PAT + liên kết định danh do 089 bổ sung vào ADR này.

## UI (nếu có)
_(GATE 2 duyệt 2026-12-11 bởi orchestrator theo uỷ quyền campaign worklog-usable; nhận mọi chỗ làm rõ và 5 phần thêm ngoài AC.)_

- **Canvas:** https://claude.ai/artifact/MxRefBNZTyxK2tRrVNeX9C (design system "GH Issue Translator"; artboard `<url>#artboard-<tên>`).
- **Artboard (21):** UI-1 Main (admin, chưa đặt), HomeMemberUnset, HomeMemberReady, HomeAdminReady, HomeLoading, HomeError; UI-2 JiraSettings (đã đặt + kiểm tra ok), JiraSettingsEmpty, JiraSettingsInsecure, JiraSettingsUrlError (`has_rest_path`), JiraSettingsChecking, JiraSettingsLoadStates, JiraCheckResults (15 ô), JiraUrlErrors (9 câu), JiraSettingsDark; UI-5 Narrow720, Narrow720Member; UI-4 AdminInvite, AdminAccessEditor; AC-3/AC-4 NoAccessTool, NoAccessAdmin.

### Bố cục
- **Sidebar (UI-3):** nhóm `li[data-tool="worklog-assistant"]` "Worklog Assistant", sau translator, trước Quản trị. Hai mục: "Kết nối Jira" (`nav-worklog-home`, `to: "/worklog-assistant"`, `activeOn: ["/worklog-assistant"]`) và "Cài đặt Jira" (`nav-worklog-jira-settings`, `adminOnly`, `activeOn: ["/worklog-assistant/admin"]`). Ba icon nét 1.5px/16px thêm vào `shared/ui/Icons.tsx`:
  - `IconClock` (icon tool): `<circle cx="8" cy="8" r="5.75"/><path d="M8 4.75V8l2.25 1.5"/>`
  - `IconPlug` (mục Kết nối Jira): path `M6 2v3M10 2v3M4.25 5h7.5v2.25a3.75 3.75 0 0 1-7.5 0zM8 11v3`
  - `IconSliders` (mục Cài đặt Jira): path `M2.5 5h6.5M12.5 5h1M2.5 11h1M7 11h6.5` + circle (10.75, 5) r=1.75 và (5.25, 11) r=1.75
- **Trang tool `/worklog-assistant` (UI-1):** `PageLayout data-testid="worklog-home" data-state="loading|error|unset|ready"`, `TopbarTitle` "Kết nối Jira" (h1). Lời dẫn `t-body`, rộng tối đa `--measure`, hiện ở mọi trạng thái. Mỗi trạng thái một `Notice` `flush`:
  - chưa đặt: variant `default`, `role="note"`;
  - đã đặt: variant `success`;
  - lỗi tải: variant `error`, `role="alert"`, nút secondary "Thử lại";
  - đang tải: `p.t-meta role="status" aria-busy="true"`.
  - Link "Mở Cài đặt Jira" (chỉ admin, ở cả chưa đặt và đã đặt) là `Link` `t-ui` màu `--ai`, đặt trong `actions` của Notice.
- **Trang Cài đặt Jira `/worklog-assistant/admin` (UI-2):** theo khuôn 068 (`AiSettingsBlock.module.css`). `TopbarTitle` "Cài đặt Jira", intro `t-meta` màu muted, một khối `.block` "Địa chỉ Jira" (h2 `t-title-section`) gồm theo thứ tự:
  - StatusBadge tone `neutral` ("Chưa đặt") / `ok` ("Đã đặt");
  - `dl.facts` "Địa chỉ đang lưu" (giá trị `--font-mono`), chỉ khi đã đặt;
  - Notice `warning` cảnh báo http ngay dưới facts (theo địa chỉ **đã lưu**: `insecure` của GET/PUT, không theo ô đang gõ);
  - form rộng tối đa 560px: label `t-label`, ô `.input` mono cao 36px, hint, câu lỗi `t-meta` màu `--status-failed` `role="alert"`; hàng nút "Lưu địa chỉ" (primary) + "Kiểm tra" (secondary); dòng "đã lưu" `role="status"` màu `--status-ok`; dòng mô tả Kiểm tra `t-meta` muted;
  - Notice kết quả Kiểm tra ở cuối khối.
  - Dưới 599px hàng nút `flex-wrap`.
- **Ô nhập:** điền sẵn địa chỉ đang lưu; sau Lưu hiện giá trị đã chuẩn hoá. `aria-invalid` + `aria-describedby` (hint + câu lỗi) như 068. Câu lỗi giữ tới lần Lưu/Kiểm tra kế tiếp. Lỗi định dạng khi bấm Kiểm tra hiện ở cùng `worklog-jira-url-error`.
- **Kiểm tra:** luôn gửi `{ baseUrl }` lấy từ ô; ô trống sau trim thì nút vô hiệu (UI không đi nhánh 409, chỉ API test chạm tới). Khi chạy: nút `aria-busy="true"`, chữ "Đang kiểm tra…" + "Tối đa 10 giây.".
- **Kết quả Kiểm tra:** ok/supported → `success`; ok/unsupported và ok/cloud → `warning`; `auth_required` → `default`; lỗi còn lại → `error`. `role="status"` cho ok, cảnh báo và `auth_required`; `role="alert"` cho lỗi. Mọi kết quả có tiêu đề bằng chữ (không chỉ màu) + dòng cuối "Kiểm tra lúc HH:mm.". Kết quả `redirect` không in mã (DTO không có status). Không câu nào chứa URL, host hay thân response.
- **Khu Quản trị (UI-4):**
  - Link mời: thêm một `fieldset` cho mỗi tool `scope: "none"`, sau fieldset translator: `data-testid="invite-tool" data-tool="worklog-assistant"`, legend `t-body-strong` tên tool, dòng `t-meta` muted, một ô chọn `label.option` (dáng `GrantPicker.option`) `data-testid="invite-tool-option" data-tool`.
  - Sửa quyền (hộp `member-access-editor`): fieldset tương tự, legend `t-label`, đặt sau translator, trước dòng `accessNoLogout`; ô chọn `data-testid="member-access-tool-option" data-tool`.
  - `InviteRow` (`invite-row-tool`) và `accessLines` (`member-access`) in đúng "Worklog Assistant" (không " · ").
- **Trang chưa được cấp quyền:** dùng nguyên `NoAccessPage` (030/061), tên tool lấy từ registry.
- **UI-5 / 049 AC-2:** designer ước sidebar ngang của admin ở 720px cao ~170–210px (< 450px). Implementer phải để CI chạy 049 trước khi xin duyệt.

### Copy chính xác
**Tên:** tool "Worklog Assistant"; mục/trang tool "Kết nối Jira"; mục/trang admin "Cài đặt Jira".

**Trang tool:**
- Lời dẫn (mọi trạng thái): "Worklog Assistant giúp bạn log work lên Jira của công ty. Để bắt đầu, app cần địa chỉ Jira do admin đặt, sau đó mỗi người kết nối Jira bằng token cá nhân của mình."
- Chưa đặt (admin): tiêu đề "Chưa đặt địa chỉ Jira"; thân "Đặt địa chỉ Jira Server/Data Center của công ty để mọi người bắt đầu kết nối."; link "Mở Cài đặt Jira".
- Chưa đặt (member): tiêu đề "Chưa đặt địa chỉ Jira"; thân "Admin cần đặt địa chỉ Jira của công ty trước khi bạn kết nối được. Hãy nhờ admin đặt, rồi tải lại trang này."
- Đã đặt: tiêu đề "Đã có địa chỉ Jira"; thân "Bước tiếp theo là kết nối Jira bằng Personal Access Token của chính bạn. Bước này sẽ có trong bản cập nhật tới." (admin thêm link "Mở Cài đặt Jira").
- Đang tải: "Đang tải trạng thái Jira…"
- Lỗi: tiêu đề "Không tải được trạng thái Jira"; thân "Kiểm tra app còn chạy rồi thử lại."; nút "Thử lại".

**Cài đặt Jira:**
- Intro: "Địa chỉ Jira Server/Data Center của công ty. Mọi thành viên dùng chung địa chỉ này khi kết nối Jira bằng token cá nhân. Chỉ admin thấy trang này."
- Khối: tiêu đề "Địa chỉ Jira"; badge "Chưa đặt" / "Đã đặt"; dt "Địa chỉ đang lưu".
- Ô nhập: label "Địa chỉ Jira"; placeholder "https://jira.congty.vn"; hint "Địa chỉ gốc của Jira, giữ đường dẫn ngữ cảnh nếu có (vd. https://jira.congty.vn/jira). Không thêm /rest/… vì app tự thêm."
- Nút: "Lưu địa chỉ" / "Đang lưu…"; "Kiểm tra" / "Đang kiểm tra…" + "Tối đa 10 giây."
- Đã lưu: "Đã lưu địa chỉ Jira."
- Mô tả Kiểm tra: "Kiểm tra gọi /rest/api/2/serverInfo của Jira với địa chỉ trong ô, không kèm đăng nhập. Kiểm tra không lưu địa chỉ."
- Cảnh báo http: tiêu đề "Địa chỉ dùng http, không mã hoá"; thân "Khi mọi người kết nối Jira bằng token cá nhân, token sẽ đi qua mạng dạng rõ giữa máy chạy app và Jira. Dùng https nếu Jira của công ty có."
- Tải/lỗi tải: "Đang tải cài đặt Jira…"; "Không tải được cài đặt Jira" / "Kiểm tra app còn chạy rồi thử lại." / nút "Thử lại".

**Câu lỗi địa chỉ** (`worklog-jira-url-error`, `data-reason`):

| reason | Câu |
|---|---|
| `empty` | Nhập địa chỉ Jira. |
| `too_long` | Địa chỉ Jira dài quá 2048 ký tự. |
| `has_query` | Địa chỉ Jira không được có phần ?… (query). |
| `has_fragment` | Địa chỉ Jira không được có phần #… |
| `not_absolute` | Địa chỉ Jira phải là địa chỉ đầy đủ, vd. https://jira.congty.vn. |
| `bad_scheme` | Địa chỉ Jira phải bắt đầu bằng https:// hoặc http://. |
| `has_credentials` | Địa chỉ Jira không được chứa tên đăng nhập hay mật khẩu (dạng https://user:pass@…). |
| `has_rest_path` | Bỏ phần /rest/…: nhập địa chỉ gốc của Jira, app tự thêm đường dẫn API. |
| `failed` (lỗi mạng khi lưu) | Không lưu được địa chỉ Jira, hãy thử lại. |

**Kết quả Kiểm tra** (`worklog-jira-check-result`):

| Kết quả | Tiêu đề | Thân |
|---|---|---|
| ok/supported | Kết nối được Jira {version} | Phiên bản này hỗ trợ Personal Access Token: mọi người kết nối Jira bằng token cá nhân được. |
| ok/unsupported | Jira {version} chưa có Personal Access Token | Worklog Assistant đăng nhập Jira bằng Personal Access Token, cần Jira 8.14 trở lên. Hỏi người quản trị Jira về việc nâng cấp. |
| ok/cloud | Đây là Jira Cloud, không thuộc phạm vi tool | Worklog Assistant chỉ hỗ trợ Jira Server/Data Center nội bộ của công ty. Kiểm tra lại địa chỉ. |
| `auth_required` | Máy chủ trả lời nhưng cần đăng nhập | Jira này không cho xem phiên bản khi chưa đăng nhập. Đây không phải lỗi: phiên bản sẽ được kiểm lại khi có token cá nhân. |
| `redirect` | Địa chỉ chuyển hướng sang trang khác | Thường do thiếu đường dẫn ngữ cảnh (vd. /jira), nhầm http với https, hoặc bị chuyển sang trang đăng nhập. Mở Jira trong trình duyệt rồi chép lại địa chỉ gốc. |
| `http` 404 | Không tìm thấy API của Jira (404) | Địa chỉ có thể thiếu hoặc thừa đường dẫn ngữ cảnh (vd. /jira). Mở Jira trong trình duyệt, chép phần địa chỉ đứng trước /secure/ hoặc /browse/. |
| `http` khác | Máy chủ trả lỗi (HTTP {status}) | Thử lại sau; nếu vẫn lỗi, báo người quản trị Jira. |
| `not_jira` | Địa chỉ này không phải Jira | Có phản hồi nhưng không đúng dạng của Jira Server/Data Center, có thể là proxy hoặc một trang khác. Kiểm tra lại địa chỉ. |
| `unreachable` | Không kết nối được tới Jira | theo `reason` bên dưới |
| app không phản hồi (`app_error`) | Không kiểm tra được | App không phản hồi. Kiểm tra app còn chạy rồi thử lại. |

`unreachable` theo `reason`: `timeout` "Quá 10 giây không có phản hồi. Kiểm tra máy chạy app vào được mạng nội bộ (VPN) rồi thử lại."; `dns` "Không tìm thấy tên máy trong địa chỉ. Kiểm tra VPN và chính tả địa chỉ."; `refused` "Máy chủ từ chối kết nối. Kiểm tra cổng trong địa chỉ và http hay https."; `tls` "Chứng chỉ TLS không được tin cậy (thường do CA nội bộ của công ty) hoặc không khớp tên máy. Cấu hình CA cho app bằng NODE_EXTRA_CA_CERTS, khởi động lại app rồi thử lại."; `network` "Lỗi mạng không rõ loại. Kiểm tra VPN rồi thử lại."

Dòng cuối mọi kết quả: "Kiểm tra lúc {HH:mm}." Nếu địa chỉ vừa kiểm tra khác địa chỉ đang lưu thì thêm ngay trước nó: "Địa chỉ vừa kiểm tra chưa được lưu."

**Khu Quản trị:**
- Link mời, fieldset Worklog: legend "Worklog Assistant"; dòng phụ "Tool này không chia theo project."; ô chọn "Cho dùng Worklog Assistant".
- `createDisabled` đổi thành: "Chọn ít nhất một tool hoặc project để tạo link."
- Sửa quyền: legend "Worklog Assistant"; ô chọn "Cho dùng Worklog Assistant"; `accessHint` đổi thành: "Chọn project người này được xem ở Issue Translator và tool người này được dùng. Bỏ chọn hết ở một tool thì người này không còn dùng tool đó."
- Dòng quyền ở `InviteRow` và `member-access`: "Worklog Assistant".

### data-testid
- **Sidebar:** `nav-worklog-home`, `nav-worklog-jira-settings`, `li[data-tool="worklog-assistant"]`.
- **Trang tool:** `worklog-home` (`main`, `data-state` = loading / error / unset / ready), `worklog-jira-unset` và `worklog-jira-ready` (cả hai `data-role` = admin / member), `worklog-jira-settings-link`, `worklog-home-loading`, `worklog-home-error`, `worklog-home-retry`.
- **Cài đặt Jira:** `worklog-jira-settings-page`, `worklog-jira-settings-loading`, `worklog-jira-settings-error`, `worklog-jira-settings-retry`, `worklog-jira-block`, `worklog-jira-form`, `worklog-jira-state` (`data-state` = not_set / set), `worklog-jira-saved-note`, `worklog-jira-url-input`, `worklog-jira-save`, `worklog-jira-check`, `worklog-jira-saved-url`, `worklog-jira-url-error` (`data-reason`), `worklog-jira-insecure`, `worklog-jira-check-result` (`data-kind` = ok / auth_required / redirect / http / not_jira / unreachable / app_error; `data-pat` = supported / unsupported / cloud chỉ khi ok; `data-status` cho http; `data-reason` cho unreachable).
- **Quản trị:** `invite-tool-option`, `member-access-tool-option` (cả hai `data-tool`); fieldset Worklog dùng lại `invite-tool` + `data-tool` như translator. Testid đã khoá của 058/033/063 giữ nguyên (`invite-project-option`, `member-access-project-option`, `invite-row-tool`, `member-access`…).
- **a11y:** ô nhập `aria-invalid` + `aria-describedby` (hint + câu lỗi); nút Kiểm tra `aria-busy` khi chạy.

### Quyết định GATE 2 (orchestrator, theo uỷ quyền)
- **Làm rõ so với AC (nhận cả):** (1) ô điền sẵn địa chỉ đang lưu, sau Lưu hiện giá trị chuẩn hoá; Kiểm tra luôn gửi `{ baseUrl }` từ ô, ô trống sau trim thì nút vô hiệu, UI không đi nhánh 409; (2) câu lỗi giữ tới lần Lưu/Kiểm tra kế tiếp, lỗi định dạng của Kiểm tra (AC-14) hiện ở `worklog-jira-url-error`; (3) cảnh báo http (AC-10) theo địa chỉ đã lưu; (4) tiêu đề `redirect` không in mã; (5) copy AC-11/12/13 chứa "9.12.0", "hỗ trợ Personal Access Token", "cần Jira 8.14 trở lên", "Jira Cloud, không thuộc phạm vi", không câu nào chứa URL/host/thân response; (6) 049 AC-2 phải chạy trong CI.
- **Phần thêm ngoài AC (nhận cả 5):** link "Mở Cài đặt Jira" cả khi admin ở trạng thái đã đặt; dòng "Địa chỉ vừa kiểm tra chưa được lưu."; dòng "Đã lưu địa chỉ Jira." (`worklog-jira-saved-note`); `data-role`, `data-state` cho e2e; đổi copy `createDisabled` và `accessHint` (không e2e đã khoá nào khoá hai câu này).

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
| 2 Design | 2026-12-11 | canvas https://claude.ai/artifact/MxRefBNZTyxK2tRrVNeX9C (21 artboard), GATE 2 orchestrator duyệt theo quyền uỷ, nhận 5 phần thêm ngoài AC; mục UI điền đủ (bố cục, copy, testid); AC-1/8/10/11/13/14 ghi thêm chỗ làm rõ "(GATE 2)", không đổi hành vi đã duyệt |
| 3 Khoá hành vi | 2026-12-11 | e2e-writer: 20 test `e2e/specs/088-worklog-tool-shell.spec.ts` + harness `setJiraServer`/`jiraCalls`; rà tĩnh đỏ vì thiếu tính năng (phiên cloud không có trình duyệt, xác nhận đỏ trên CI). GATE 3 orchestrator duyệt theo quyền uỷ, `pnpm e2e:lock`. |
| 4 Implement | 2026-12-11 | implementer 2 lượt: bước 1–5 server (6ef7011…031cf8a), bước 6–8 web + docs (057204b, 7e358aa, a8db000); thêm luật L17, `currentUserId` ở `server/viewer.ts` |
| 5 Verify | 2026-12-11 | local: typecheck, 340 file / 3831 unit test, lock OK; CI a8db000: 368 e2e xanh (gồm 088, 049, 030, 058/033/063/059) |
| 6 Review | 2026-12-11 | reviewer APPROVE, không must-fix; sửa 2 should-fix (chặn Lưu quyền khi danh mục tool lỗi, bỏ câu trạng thái trong CLAUDE.md gốc) + nit so địa chỉ như server, ghi rủi ro SSRF vào ADR-0044 (1313c2b) |
