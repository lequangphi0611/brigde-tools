# 102 — Hỗ trợ Jira Cloud (REST v3, email + API token)

- Trạng thái: done
- Tool: worklog-assistant
- Context: **Worklog** (`tools/worklog-assistant/contexts/worklog`: loại Jira, thông tin đăng nhập Jira Cloud, định danh theo `accountId`, cần nhập lại khi đổi loại; **một migration mới** `0027`) + port ACL `JiraGateway` (đổi kiểu tham số xác thực, giữ nguyên tên và số phương thức) ở `tools/worklog-assistant/shared/ports/` + adapter `HttpJiraGateway` (thêm biến thể Cloud tự chứa) + harness của tool + một script chẩn đoán chỉ đọc ở `scripts/`. Không đổi Logging Rules, Kho bí mật AI, kernel bí mật (chỉ thêm một loại bí mật mới qua API có sẵn), translator, `packages/*`
- Cần UI: **có**: trang Cài đặt Jira (admin) thêm lựa chọn **Loại Jira** + kết quả Kiểm tra cho Cloud; khối "Kết nối Jira của bạn" có form Cloud (Email + API token); các câu "chưa kết nối" theo loại Jira. Mục UI để trống chờ designer (yêu cầu ở D-12)

> **Nguồn:** yêu cầu của user ngày 2026-12-15 (`/home/claude/c102-request.md`, nguyên văn từ thread: "Add Jira Cloud support (REST v3) to an existing Jira client"; các mục "Required behaviour", "Acceptance criteria", "Do not", "Out of scope" là phạm vi bắt buộc) và quyết định orchestrator đã báo user cùng ngày (dùng REST v3 cho cả biến thể Cloud; email nằm trong cùng gói niêm phong với API token; xuống dòng → một đoạn ADF với `hardBreak`; không chạy chẩn đoán trên Jira thật từ đây, giao script chỉ đọc cho user chạy trên máy công ty; Server/DC không đổi hành vi). Nền: spec 088 (địa chỉ Jira, Kiểm tra máy chủ, harness `/jira`), 089 (PAT, liên kết định danh, `JiraCredentials`), 090 (đọc worklog, giới hạn, tổng không bao giờ một phần), 096 (đọc ticket, ghi worklog, thân ba khoá), 097 (không đổi). ADR-0043 (kernel bí mật), ADR-0044 (cổng Jira Server/DC REST v2). Campaign `worklog-usable` dòng 15 (102 chen trước 099/100/093b vì chặn dùng thật).

## User story
Là người dùng Worklog Assistant ở công ty dùng **Jira Cloud** (`https://<site>.atlassian.net`), tôi muốn admin chọn được loại Jira là Cloud (app tự nhận ra khi Kiểm tra), rồi tự kết nối bằng **email tài khoản Atlassian + API token** của chính mình, để xem worklog theo ngày, lịch, lời nhắc và log hàng loạt hoạt động như với Jira Server/DC, mà không có đường nào làm lộ token hay log dưới tên người khác; còn công ty dùng Server/DC thì không thấy gì thay đổi.

## Hiện trạng (dữ kiện, đọc repo 2026-12-15, nhánh `claude/code-run-oxqlbq`, HEAD `011eb1c`)
- **Cổng Jira** (`shared/ports/jira-gateway.port.ts`, ADR-0044): `checkServer(baseUrl)`, `whoAmI(baseUrl, token: JiraPat)`, `listWorklogs(baseUrl, token, window)`, `readIssue(baseUrl, token, key)`, `addWorklog(baseUrl, token, key, request)`. Adapter `HttpJiraGateway` gọi cố định `/rest/api/2/serverInfo`, `/rest/api/2/myself`, `GET /rest/api/2/search?jql&fields=summary&startAt=0&maxResults=50` (dựa vào `total`; `total` > 50 → `too_many_issues`), `/rest/api/2/issue/{key}/worklog?startAt&maxResults=1000` (kiểm id trùng, `total` đổi, cộng dồn vượt `total` → `incomplete`), `/rest/api/2/issue/{key}?fields=summary`, `POST /rest/api/2/issue/{key}/worklog` (thân `worklogWriteBodyOf` ở domain `log-batch.ts`: `comment` chuỗi thuần). Header `Authorization: Bearer <PAT>`; `redirect: "manual"`, `credentials: "omit"`, không retry, timeout, thân có trần theo endpoint, kết quả union có mã.
- **Kiểm tra máy chủ** (`domain/jira-server-check.ts`): `isJiraVersion` chặt `^\d+(\.\d+){0,3}$` (≤ 40). Version `1001.0.0-SNAPSHOT` của Cloud bị `serverInfoOf` coi là `not_jira`: **đây chính là lỗi user gặp** (app chỉ gọi `/rest/api/2/serverInfo`, nên endpoint v2 đã trả lời trên site Cloud của user). `patSupportOf`: `deploymentType` "Cloud" → `cloud`; web hiện "Đây là Jira Cloud, không thuộc phạm vi tool".
- **Địa chỉ Jira**: `SettingStore` khoá `worklog.jiraBaseUrl`; `GET|PUT /api/worklog-assistant/admin/jira` trả đúng `{ baseUrl, insecure }`.
- **PAT** (089): bảng `worklog_jira_pat` (`sealed_token`, `token_hint`, `jira_base_url`, `rejected_reason`), niêm phong `jira`/`pat`/`user:<id>` (AAD `bt-jira:v1:pat:user:<id>`); `parseJiraPat` 8–512 ký tự ASCII nhìn thấy; bản rõ chỉ mở ở `application/jira-credentials.ts` (`JiraCredentials.forUser` → `{ baseUrl, token, link { jiraKey, jiraName, linkedAt }, patRef }`). Trạng thái `needs_reentry` theo ưu tiên `url_changed` → `secret_unreadable` → `jira_rejected` → `identity_changed`.
- **Liên kết định danh**: bảng `worklog_jira_link` (`jira_key` UNIQUE, `jira_name` NOT NULL, `display_name`, `linked_at`); `decideIdentityLink` so `key`. Worklog "của tôi" (`domain/my-worklogs.ts`) và đọc lại lần ghi (`verifyLogged`) so `author.key`, Jira không trả `key` thì so `author.name`.
- **HTTP**: `PUT /connection` strict `{ token }`; `GET /connection` trả `{ state, reason?, masked?, updatedAt?, link }`; `GET /setup` trả `{ jira: { configured } }`.
- **Web**: `features/jira-settings` (URL + Kiểm tra + Liên kết), `features/jira-connection` (một ô PAT `type="password"`, state cục bộ, xoá sau khi lưu), câu "Personal Access Token" ở `home-copy.ts`, `day-copy.ts`, `calendar-copy.ts`, `chat-copy.ts` (mục log-batch).
- **Harness**: `FakeJiraGateway` theo **chuỗi token**: `POST /jira/myself { token, user { key, name, displayName? } }`, `POST /jira/worklogs` (author `{ key?, name? }`), `/jira/issues`, `/jira/writes` (bản ghi `{ issueKey, body, query, asKey }`, e2e 096 so `toEqual` nguyên văn), `GET /jira` `{ calls, myselfCalls, worklogReads, issueReads, worklogWrites }`.
- **Migration cuối:** `0026-worklog-log-batch.sql`.
- **Test có sẵn khoá hành vi Server cần giữ nguyên**: contract `jira-gateway.contract.ts` ("HTTP 404 → http, **một** lần gọi", "Cloud giữ nguyên deploymentType" với version `1001.0.0`), `http-jira-gateway.test.ts` ("`9.12.0-SNAPSHOT` → not_jira" khi không có `deploymentType`), e2e 088 AC-8/9/11 so `toEqual({ baseUrl, insecure })` của `GET /admin/jira`, e2e 088 AC-1 `toEqual({ jira: { configured: true } })` của `/setup`, e2e 089 so `toEqual({ state: "not_connected", link: null })` của `GET /connection`, e2e 096 so `toEqual` bản ghi lần ghi.
- **Tài liệu Atlassian** (orchestrator đối chiếu 2026-12-15, tài liệu chính thức): `GET/POST /rest/api/{2,3}/search` đã bị gỡ (CHANGE-2046, trả "The requested API has been removed…"). `POST /rest/api/3/search/jql` nhận `jql`, `nextPageToken`, `maxResults`, `fields` (mặc định chỉ trả `id`: phải ghi `fields` tường minh), …; trả `issues[]`, `nextPageToken` (vắng ở trang cuối), `isLast` (boolean), **không có `total`**. v3 trả/nhận comment worklog dạng ADF; `hardBreak` là node inline hợp lệ trong `paragraph`. Các điểm còn lại (định dạng `accountId`, `serverInfo` ẩn danh trên site công ty, trần `maxResults` của worklog Cloud) ở mục "Cần kiểm chứng".

## Phản biện story (analyst)
1. **Mâu thuẫn với vision đã duyệt, nhưng là yêu cầu mới tường minh của user.** Vision và ADR-0044 ghi "Jira Server/DC nội bộ", Cloud "ngoài phạm vi" (088 D-5). User xác nhận Jira công ty là Cloud (campaign 2026-12-15) và yêu cầu sửa. Không cần hỏi lại; vision/README tool cập nhật ở bước docs (mục Kế hoạch bước 9). ADR mới **0047** (Proposed) thay vì vá ADR-0044 vì đổi định dạng bí mật đã lưu và thêm loại bí mật mới (khó đảo ngược).
2. **Không trùng story khác.** 086 (ghi thử) vẫn "user tự đo"; 102 không làm phần đó, chỉ thêm script chỉ đọc. 093b (kiểm ticket khi lưu rule) sẽ dùng `readIssue` sau, tự hưởng biến thể Cloud.
3. **Cỡ: sát trần, có thể vượt M.** Gồm: cài đặt loại Jira, thông tin đăng nhập mới + migration, định danh `accountId`, biến thể Cloud cho cả năm phương thức cổng (phân trang `nextPageToken`, ADF), fake + contract, hai form web, script chẩn đoán. Không có phần nào cắt được mà user vẫn dùng được trên Cloud (thiếu một phương thức là một màn không chạy). Đề xuất **giữ một story**, chia ba lượt implementer như 096 (Câu hỏi 1). Phần trình bày cắt được: xem "Đường cắt".
4. **Không đổi chữ ký kiểu làm hỏng test Server.** AC user "All existing Server/DC tests still pass" và mặc định orchestrator ("every existing server-flavor test passes unchanged") nghĩa là test hiện có **không được sửa**. Vì vậy: tham số xác thực của cổng là union `JiraPat | JiraCloudAuth` (chuỗi = PAT Server như cũ), `GET /admin/jira`, `GET /setup`, `GET /connection` giữ đúng hình dạng, bản ghi lần ghi của harness giữ đúng bốn khoá (D-2, D-4, D-8, D-13).
5. **Lệch một mặc định của orchestrator (cần orchestrator xác nhận ở GATE 1):** mặc định "404 hoặc not_jira ở v2 thì thử `GET /rest/api/3/serverInfo` một lần" làm hỏng contract đã có "HTTP 404 → http, **một** lần gọi" (Server) và mâu thuẫn mục 4. Bằng chứng từ chính lỗi của user cho thấy `/rest/api/2/serverInfo` có trả lời trên Cloud (lỗi là bộ kiểm version). Đề xuất: **giữ một GET v2**, nới bộ kiểm version **chỉ khi** `deploymentType` là Cloud; khi `serverInfo` bị chặn thì admin chọn loại bằng tay (đúng yêu cầu "overridable … needed when serverInfo is blocked"); script chẩn đoán in cả v2 lẫn v3 để user xác nhận (D-3, Câu hỏi 2).
6. **Đổi loại Jira làm liên kết định danh cũ không so được** (`key` Server ≠ `accountId` Cloud): nếu giữ luật 089 nguyên văn, mọi người sẽ bị `identity_mismatch` mãi tới khi admin gỡ từng liên kết. Đề xuất: liên kết ghi loại Jira; liên kết **khác loại hiện tại** được thay ở lần lưu đầu với loại mới (D-6, Câu hỏi 3). Trong cùng một loại, luật một-một của 089 giữ nguyên (token của người Jira khác → từ chối).
7. **Rủi ro lộ dữ liệu:** email Atlassian là dữ liệu cá nhân; API token Cloud có toàn quyền của chủ tài khoản trên mọi sản phẩm Atlassian của site. Cùng rào 089 (niêm phong, không log, không trả trình duyệt, không URL/query key) + email không bao giờ rời server sau khi lưu, kể cả trong `GET /connection`. Script chẩn đoán đọc bí mật **chỉ** từ biến môi trường, không bao giờ in giá trị (D-14).
8. **Ghi Jira Cloud chưa kiểm được trên site thật** (không có quyền truy cập từ đây; script chỉ đọc nên không trả lời được "POST worklog có nhận ADF `hardBreak` không"). Mặc định an toàn: một đoạn, `hardBreak`, không ghi node lạ; lần đầu dùng thật log **một ngày nhỏ** như 096 ("Cần kiểm chứng" K3).

## Quyết định thiết kế (đề xuất, chờ GATE 1)
Các mục D-2 … D-8 theo đúng mặc định orchestrator đã chọn cho GATE 1, trừ chỗ ghi **"lệch mặc định"**.

### D-1. Kiến trúc: biến thể Cloud tự chứa sau cùng port
- Domain và use case **không biết** phiên bản REST, đường dẫn, header hay ADF: chúng chỉ biết **Loại Jira** (`JiraFlavor = "server" | "cloud"`, khái niệm nghiệp vụ) và một giá trị xác thực mờ `JiraAuth`. Mọi lựa chọn đường dẫn, header, bộ đọc response dựa **duy nhất** vào loại của `JiraAuth` (adapter), kiểm bằng luật kiến trúc (D-13).
- Adapter: tách phần vận chuyển an toàn dùng chung (`send`/`readLimited`/phân loại lỗi mạng) **nguyên trạng** ra một module trong `infrastructure/jira-http/`; biến thể Server = code hiện có (không đổi đường dẫn, header, giới hạn); biến thể Cloud = file mới (gợi ý `cloud-jira-api.ts`: đường dẫn v3, Basic, bộ đọc `search/jql`, chuẩn hoá tác giả `accountId`, dựng ADF). `HttpJiraGateway` chọn biến thể theo `JiraAuth`. Vẫn chỉ `composition-root.ts` dựng adapter.
- Không event, không bảng mới (chỉ thêm cột).

### D-2. Loại Jira (cài đặt của app)
- `SettingStore` khoá **`worklog.jiraFlavor`**, giá trị `server` | `cloud`, lưu rõ (không phải bí mật). **Vắng hoặc hỏng ⇒ `server`** (như địa chỉ hỏng đọc như chưa đặt, 088 D-5): mọi cài đặt hiện có giữ hành vi Server.
- Admin lưu **cùng lúc** địa chỉ + loại: `PUT /api/worklog-assistant/admin/jira` nhận strict `{ baseUrl, flavor? }` (`flavor` vắng = giữ loại đang lưu; sai giá trị → `400 invalid_input`), ghi cả hai trong **một** `UnitOfWork.run`; response **giữ nguyên** `{ baseUrl, insecure }` (e2e 088 so `toEqual`). Loại đổi thật sự → một dòng `[jira] FLAVOR_SET by=<id> flavor=<server|cloud>`.
- Đọc loại: route mới **`GET /api/worklog-assistant/jira-flavor`** (`{ tool, access: "read" }`, mọi người được cấp tool, kể cả admin; `Cache-Control: no-store`) → `200 { flavor }`. Không gọi Jira, không cần địa chỉ đã đặt. Lý do không gộp vào `/setup`, `/admin/jira`, `/connection`: ba response đó bị e2e đã khoá so `toEqual`.
- Đổi loại làm mọi thông tin đăng nhập đã lưu thành "cần nhập lại" (`flavor_changed`, D-5); liên kết định danh khác loại được thay ở lần lưu sau (D-6).

### D-3. Kiểm tra máy chủ: tự nhận Cloud (**lệch mặc định**: không thử v3)
- `checkServer` giữ **đúng một** `GET /rest/api/2/serverInfo` ẩn danh (Phản biện 5). `serverInfoOf`: version qua `isJiraVersion` (chặt, như cũ) → `ok`; không qua mà `deploymentType` (không phân biệt hoa thường) là `Cloud` và version qua **`isCloudJiraVersion`** `^\d+(\.\d+){0,3}(-[A-Za-z0-9]+(\.[A-Za-z0-9]+)*)?$`, ≤ 40 ký tự → `ok` (`versionNumbers` = phần số đầu, vd `1001.0.0-SNAPSHOT` → `[1001, 0, 0]`); còn lại `not_jira`. Server (không có `deploymentType` Cloud) **không đổi** một byte nào.
- `JiraServerCheck` `ok` thêm **`flavor`** = loại phát hiện (`deploymentType` Cloud → `cloud`, còn lại `server`). `pat` giữ ba giá trị: Cloud → `cloud` (không kiểm phiên bản tối thiểu, PAT 8.14 chỉ áp Server).
  - *Lệch khi implement:* `ok` **không** thêm khoá `flavor` (test 088 so DTO bằng `toEqual`); loại phát hiện suy ra từ `pat` (`cloud` → Cloud, còn lại Server) ở web (`jira-settings-logic.ts`), `data-flavor` của kết quả Kiểm tra lấy từ đó. Không có hàm domain riêng cho việc này (ADR-0047, mục "Ghi nhận khi triển khai").
- Kiểm tra không lưu gì (088). Web chọn sẵn loại phát hiện trong ô Loại Jira sau một lần Kiểm tra `ok`; admin đổi được trước khi Lưu. Kiểm tra không `ok` (`auth_required`, `redirect`…) → không chọn sẵn, admin tự chọn.
- Copy kết quả Cloud thay câu "không thuộc phạm vi tool" (D-11). `data-kind="ok"`, `data-pat="cloud"`, `role="status"` giữ nguyên.

### D-4. Thông tin đăng nhập theo loại
- **Port**: `type JiraAuth = JiraPat | JiraCloudAuth`, `JiraCloudAuth = { readonly flavor: "cloud"; readonly email: JiraEmail; readonly apiToken: JiraApiToken }`. Chuỗi (`JiraPat`) = Server như cũ, nên mọi lời gọi và test Server **không đổi**. Năm phương thức đổi kiểu tham số `token: JiraPat` thành `auth: JiraAuth` (giữ tên tham số hay đổi tên là việc implementer, miễn test cũ biên dịch không sửa).
- **Domain** (`domain/jira-cloud-auth.ts`, thuần, không bao giờ đưa giá trị vào lỗi):
  - `parseJiraEmail(raw)`: trim; 3–254 ký tự (code point); đúng **một** `@`, phần trước và sau không rỗng; không khoảng trắng, không ký tự điều khiển/định dạng (C0, C1, Cf), không `:` (phá cặp Basic). Không đổi hoa thường.
  - `parseJiraApiToken(raw)`: cùng luật `parseJiraPat` (trim, 8–512 ký tự ASCII 0x21–0x7E).
  - Dạng che API token = luật `maskJiraPat` (`…` + 4 ký tự cuối khi ≥ 16). Email **không bao giờ** che hay hiện.
- `JiraCredential` (089 D-7) giữ trường `token`, kiểu mở rộng thành `JiraAuth` (giữ tên để test Server không phải sửa), thêm `flavor`. Use case truyền nguyên giá trị này cho cổng; không use case nào đọc `email`/`apiToken`.

### D-5. Lưu trữ (migration **`0027-worklog-jira-flavor.sql`**)
- **Số migration:** 102 chen trước 099 (campaign), mà spec 099 (approved, chưa implement) đã ghi `0027-worklog-edit-example.sql`. 102 lấy **`0027`**; 099 đổi sang `0028` khi implement (orchestrator sửa một dòng ở spec 099; chuỗi migration là một dãy, ai merge trước lấy số trước).
- `ALTER TABLE worklog_jira_pat ADD COLUMN flavor TEXT NOT NULL DEFAULT 'server' CHECK (flavor IN ('server','cloud'))`; `ALTER TABLE worklog_jira_link ADD COLUMN flavor …` (cùng định nghĩa). Hàng có sẵn thành `server`. Không đổi tên bảng (bảng PAT giữ "thông tin đăng nhập Jira" của cả hai loại). Implementer kiểm SQLite cho phép `CHECK` trong `ADD COLUMN` trên bảng `STRICT`; không được thì kiểm ở repository + test (không đổi migration cũ).
- **Niêm phong Cloud**: loại bí mật mới `{ namespace: "jira", field: "cloud" }` → AAD **`bt-jira:v1:cloud:user:<id>`** (khác AAD PAT, nên gói Cloud không mở được như PAT và ngược lại). Bản rõ = JSON `{"email":"…","apiToken":"…"}` (đúng hai khoá chuỗi) nằm trong cột `sealed_token` có sẵn; `token_hint` = dạng che API token. Không cột email riêng (quyết định đã báo user).
- Mở: `openCredential` (chỉ trong `jira-credentials.ts`) chọn loại bí mật theo `flavor` của hàng; JSON hỏng, thiếu/thừa khoá, giá trị không qua `parseJiraEmail`/`parseJiraApiToken` → như mở thất bại (`secret_unreadable`).
- **Lý do cần nhập lại** thêm **`flavor_changed`** (tính khi đọc, không lưu), ưu tiên ngay sau `url_changed`: `url_changed` → `flavor_changed` (loại của hàng PAT **hoặc** của liên kết khác loại hiện tại) → `secret_unreadable` → `jira_rejected` → `identity_changed`. Khác loại thì **không mở** niêm phong (như khác địa chỉ: bí mật không bao giờ có cơ hội đi tới loại Jira khác).

### D-6. Định danh và liên kết
- `myself` Cloud: `accountId` qua **`isJiraAccountId`** `^[A-Za-z0-9:_-]{1,128}$` (sai/vắng → `not_jira`); `displayName` như 089. Chuẩn hoá về `JiraIdentity` có sẵn: **`key = accountId`, `name = accountId`**, `displayName`. Giữ kiểu (không làm `name` nullable) vì `jira_name` là `NOT NULL` và mọi chỗ so tác giả đi nhánh `key` trước; `name` của Cloud không bao giờ ra trình duyệt hay log như `key`.
- Tác giả worklog Cloud (đọc và response ghi) chuẩn hoá thành `{ key: accountId, name: null }`; `author.accountId` sai dạng → worklog `not_jira` như `key` sai ở Server. "Chỉ worklog của tôi" và `verifyLogged` không đổi code: so `author.key` với `link.jiraKey` (= `accountId`).
- Liên kết: một tài khoản app ↔ một `key` trong **cùng loại** (luật 089). `decideIdentityLink` thêm nhánh: liên kết của người lưu **khác loại hiện tại** → **`relink`** (thay `jira_key`, `jira_name`, `display_name`, `flavor`, `refreshed_at`; **giữ `linked_at`** để cửa sổ đếm ngày thiếu 092 không đổi) với điều kiện `key` mới không thuộc người khác (`linked_elsewhere` như cũ). Cùng loại: `keep` / `mismatch` như 089. Admin vẫn gỡ được liên kết như 089.
- Token của người Jira khác người đã liên kết (cùng loại) → `identity_mismatch` khi lưu; `identity_changed` khi Kiểm tra / trước lô log (089, 096 không đổi).

### D-7. Cổng Jira: biến thể Cloud (adapter + fake + contract)
| Phương thức | Server (giữ nguyên) | Cloud |
|---|---|---|
| `checkServer` | `GET /rest/api/2/serverInfo` ẩn danh | (cùng, D-3) |
| `whoAmI` | `GET /rest/api/2/myself` | `GET /rest/api/3/myself` |
| `listWorklogs` | `GET /rest/api/2/search` + `GET /rest/api/2/issue/{key}/worklog` | `POST /rest/api/3/search/jql` (phân trang) + `GET /rest/api/3/issue/{key}/worklog?startAt&maxResults=1000` |
| `readIssue` | `GET /rest/api/2/issue/{key}?fields=summary` | `GET /rest/api/3/issue/{key}?fields=summary` |
| `addWorklog` | `POST /rest/api/2/issue/{key}/worklog` (comment chuỗi) | `POST /rest/api/3/issue/{key}/worklog` (comment ADF) |
| `Authorization` | `Bearer <PAT>` | `Basic base64(utf8("<email>:<apiToken>"))` |

- **Rào an toàn giống hệt hai loại**: `redirect: "manual"` (3xx là kết quả; `Authorization` không bao giờ rời origin), `credentials: "omit"`, không retry (kể cả 401/429/5xx), timeout mỗi request + hạn tổng của `listWorklogs`, cùng trần thân theo endpoint (search/jql mỗi trang ≤ 1 MiB, trang worklog ≤ 8 MiB, còn lại ≤ 64 KiB), cùng ánh xạ mã (401 → `unauthorized`, 403 → `forbidden`, 404 → `not_found`/`http`, 429 → `http 429`, 5xx → `http`), cùng hàm làm sạch thông điệp (`errorMessages` + `errors`). Kết quả không mang token, email, URL, host, JQL, `nextPageToken` hay thân thô.
- **`listWorklogs` Cloud** (JQL như Server, adapter dựng từ `JqlWindow` đã kiểm, không nhận chuỗi JQL từ ngoài):
  1. Trang search: `POST /rest/api/3/search/jql`, `Content-Type: application/json`, thân **đúng** `{ jql, fields: ["summary"], maxResults: 50 }`, từ trang 2 thêm `nextPageToken`. Thân response phải là object có `issues` mảng; `nextPageToken` nếu có là chuỗi 1–4096 ký tự; `isLast` nếu có là boolean; sai → `not_jira`.
  2. Đi tiếp khi `nextPageToken` có **và** `isLast !== true`. `isLast === false` mà không có `nextPageToken` → `incomplete`. Trang rỗng mà còn trang sau → `incomplete`.
  3. Đếm khoá **khác nhau** cộng dồn; vượt **50** (`JIRA_WORKLOG_MAX_ISSUES`) → **`too_many_issues` ngay**, không gửi request nào nữa (không đọc trang search hay worklog sau đó). `nextPageToken` lặp lại một token đã gặp, khoá trùng giữa các trang, hay vượt trần **51 trang** search (`JIRA_CLOUD_SEARCH_MAX_PAGES`, phòng vệ) → `incomplete`. Khoá sai `isJiraIssueKey` → `not_jira`.
  4. Sau đó đọc worklog từng ticket như Server (`startAt`/`maxResults`, kiểm id trùng, `total` đổi, cộng dồn vượt `total`, tối đa 5 trang); `author.accountId` → `key`. Lỗi ở **bất kỳ** request nào → cả lần đọc lỗi, không bao giờ tổng một phần (090 D-3). `requests` đếm mọi request đã gửi.
- **`addWorklog` Cloud**: thân **đúng ba khoá** `{ comment, started, timeSpentSeconds }`, không query, không bao giờ `author`/`updateAuthor`/`visibility`/`id`. `comment` = ADF dựng ở **adapter** (`adfDocOf(text)`, thuần, infrastructure) từ chuỗi thuần của domain: `{ type: "doc", version: 1, content: [{ type: "paragraph", content: C }] }` với `C` = tách `text` theo `\r\n|\r|\n`; trước mỗi dòng trừ dòng đầu thêm `{ type: "hardBreak" }`; dòng không rỗng thêm `{ type: "text", text: <dòng> }` (dòng rỗng không sinh text node: ADF cấm text rỗng). `started`, `timeSpentSeconds` như 096. Response `created` đọc như Server, tác giả qua `accountId`.
- **Fake** (`FakeJiraGateway`): xem mục "Harness". **Contract** chung (fake + adapter thật với server `node:http`) thêm các ca Cloud; các ca HTTP thuần (đường dẫn, header Basic, thân search/ADF, phân trang, chuyển hướng sang origin khác, quá thân) ở test của adapter (AC-11).

### D-8. HTTP (`/api/worklog-assistant/*`)
| Route | Đổi |
|---|---|
| `GET /jira-flavor` (mới) | `read`, `no-store` → `200 { flavor }` |
| `PUT /admin/jira` | thân strict `{ baseUrl, flavor? }`; response giữ `{ baseUrl, insecure }` |
| `POST /admin/jira/check` | ~~`result` `ok` thêm `flavor`~~ *Lệch khi implement:* `result` giữ đúng hình dạng 088; web suy loại từ `pat` (D-3) |
| `PUT /connection` | thân strict, **một trong**: `{ token }` (Server) · `{ email, apiToken }` (Cloud). Khoá thừa/thiếu, kiểu sai → `400 invalid_input` (như 089). Hình dạng hợp lệ nhưng **khác loại đang lưu** → **`409 flavor_mismatch`** (không gọi Jira, không ghi; web tải lại loại và form). Cloud: email sai → `400 invalid_email`, API token sai → `400 invalid_token`. Lỗi còn lại như 089 (`422 jira_check_failed { check }`, `409 identity_mismatch` …). Thân đọc có trần như 089 |
| `GET /connection`, `POST /connection/check`, `DELETE /connection` | **giữ hình dạng**; `reason` thêm giá trị `flavor_changed`; không bao giờ có email, API token, `accountId` |

Mọi route khác (worklogs, calendar, reminder, log-batch …) không đổi hợp đồng: chúng tự chạy theo loại qua `JiraCredentials`.

### D-9. Log (chỉ mã)
- Dòng Server **giữ nguyên byte**. Dòng của lần dùng thông tin đăng nhập Cloud thêm hậu tố ` flavor=cloud` ở `PAT_SAVED`, `PAT_SAVE_REFUSED`, `PAT_CHECK`; `PAT_SAVED … link=relinked` cho D-6. Mới: `[jira] FLAVOR_SET by=<id> flavor=<f>`. Không bao giờ email, API token, `accountId`, `nextPageToken`, JQL, host, đường dẫn.

### D-10. Web
- `features/jira-settings`: ô **Loại Jira** (hai lựa chọn "Jira Server/Data Center" · "Jira Cloud"), giá trị đầu = `GET /jira-flavor`; sau Kiểm tra `ok` chọn sẵn loại phát hiện; "Lưu địa chỉ" gửi `{ baseUrl, flavor }` rồi làm mới query loại; câu gợi ý tĩnh "Đổi loại Jira thì mọi người phải nhập lại thông tin đăng nhập Jira." Bỏ câu "không thuộc phạm vi tool".
- `features/jira-connection`: đọc `GET /jira-flavor`. Server: form PAT **giữ nguyên** (mọi testid, nhãn, copy). Cloud: hai ô **Email** (`type="email"`) và **API token** (`type="password"`), cả hai `autocomplete="off"`, `spellcheck=false`; ô API token **không điều khiển** (đọc qua ref lúc gửi, xoá sau khi lưu thành công), không điền sẵn; email không điền sẵn (server không trả). Giá trị chỉ ở form và **một** request `PUT /connection`; không vào URL, query key, `localStorage`/`sessionStorage`, cache React Query. Nhãn theo loại: "Personal Access Token" / "Email và API token". Hướng dẫn tạo API token Cloud (trang Atlassian "API tokens" của tài khoản; dùng email tài khoản Atlassian). Copy cho `flavor_changed`, `invalid_email`, `invalid_token` (Cloud), `flavor_mismatch`.
- Câu "chưa kết nối … Personal Access Token" ở trang chủ tool, trang ngày, lịch, hộp log theo loại: Server giữ nguyên câu cũ, Cloud dùng câu "email và API token".
- Logic thuần (chọn form, nhãn, `canSave`, chọn sẵn loại, copy) trong `*-logic.ts`, có unit test.

### D-11. Copy đề xuất (designer chốt ở GATE 2; e2e khoá theo bản chốt)
- Kết quả Kiểm tra Cloud: tiêu đề `Kết nối được Jira Cloud`; thân `Mọi người kết nối bằng email tài khoản Atlassian và API token. Chọn Loại Jira là Jira Cloud rồi lưu.`
- Nhập lại `flavor_changed`: tiêu đề `Loại Jira đã đổi`; thân `Admin đã đổi loại Jira sau khi bạn lưu thông tin đăng nhập. App ngừng dùng thông tin cũ. Nhập lại ở ô bên dưới.`
- Lỗi: `invalid_email` "Email không hợp lệ."; `invalid_token` (Cloud) "API token không hợp lệ: cần 8–512 ký tự ASCII in được, không có khoảng trắng."; `flavor_mismatch` "Admin vừa đổi loại Jira. Form đã tải lại, hãy nhập lại."

### D-12. Yêu cầu cho designer (không phải thiết kế)
Trạng thái và testid tối thiểu để e2e bám: `worklog-jira-flavor` (nhóm lựa chọn, `data-flavor` = giá trị đang chọn), `worklog-jira-flavor-hint`; form Cloud: `worklog-jira-token-form` giữ testid với `data-flavor="cloud"`, ô `worklog-jira-email-input`, `worklog-jira-api-token-input`, nút lưu dùng lại `worklog-jira-token-save`, lỗi dùng lại `worklog-jira-token-error` (`data-error`); kết quả Kiểm tra giữ `worklog-jira-check-result` và thêm `data-flavor`. Bố cục, nhóm lựa chọn (radio hay segmented), vị trí hướng dẫn API token do designer quyết. Câu "Đặt địa chỉ Jira Server/Data Center…" (088, đã khoá) giữ nguyên.

### D-13. Kiến trúc (thêm vào L17 của `architecture.test.ts`)
- Chuỗi `/rest/api/` chỉ xuất hiện trong `infrastructure/jira-http/**` (và test của nó); không có trong `domain/`, `application/`, `http/`, `test-harness/` của Worklog.
- `cipher.open` / loại bí mật `jira/cloud` chỉ ở `application/jira-credentials.ts` (+ `jira-pat-seal.ts` khai loại); `email`/`apiToken` của `JiraCloudAuth` không được đọc ở application ngoài file đó.
- Dựng ADF và Basic chỉ trong `infrastructure/jira-http/**`.

### D-14. Script chẩn đoán chỉ đọc (giao cho user chạy trên máy công ty)
- `scripts/jira-cloud-check/index.mjs` (Node ≥ 18, không dependency, chạy `pnpm -s jira-cloud-check`) + phần thuần `report.mjs` + `report.test.ts` (Vitest, `fetch` tiêm, không mạng).
- Đọc **chỉ** biến môi trường `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN` (không đối số dòng lệnh, không hỏi, không file); thiếu/sai → in tên biến thiếu và thoát mã 2. Địa chỉ phải `https:`, không user:pass/query/fragment/`/rest/`.
- Mọi request: `redirect: "manual"`, `credentials: "omit"`, timeout 10 giây, thân ≤ 1 MiB, không retry, tuần tự. **Chỉ** các request sau, **không bao giờ ghi**:
  1. `GET /rest/api/2/serverInfo`, `GET /rest/api/3/serverInfo` (ẩn danh): status, tên + kiểu khoá, `deploymentType`, `version` (chỉ khi khớp `^[0-9A-Za-z.\-]{1,40}$`, không thì dạng ký hiệu).
  2. `GET /rest/api/3/myself`, `GET /rest/api/2/myself` (Basic): status, tên + kiểu khoá, có `key`/`name` không, **dạng** `accountId` (độ dài, có `:` không, khớp `isJiraAccountId` không). Không in giá trị nào.
  3. `POST /rest/api/3/search/jql` với JQL cố định `worklogAuthor = currentUser() AND worklogDate >= "<hôm nay UTC − 7 ngày>" AND worklogDate <= "<hôm nay UTC>"`, `maxResults: 2`, một lần **có** `fields: ["summary"]` và một lần **không**: status, khoá cấp trên + kiểu, `isLast`, `nextPageToken` có không (+ độ dài), số issue, tên khoá của issue đầu và của `fields`.
  4. `GET /rest/api/2/search?jql=…&maxResults=1`: chỉ status.
  5. Nếu bước 3 có issue: `GET /rest/api/3/issue/<key đầu>/worklog?startAt=0&maxResults=1`: status, khoá cấp trên + kiểu, tên khoá của worklog đầu, của `author`, kiểu và `type` gốc của `comment`. Khoá ticket chỉ dùng trong bộ nhớ, không in.
- **Không bao giờ in** địa chỉ, host, email, token, header, `accountId`, khoá ticket, summary, `nextPageToken`, thân thô; 3xx in status, không in `Location`. Cuối cùng in bảng trả lời bốn câu hỏi mở của user (Q4 "POST có nhận ADF không" in "không kiểm: script không ghi") để user dán lại vào thread.

## Acceptance criteria
Nhân vật, dữ liệu: admin; member "mai", "an" (cấp worklog-assistant). Đồng hồ server `2026-12-11T03:00:00Z` (10:00 thứ Sáu 11/12/2026 giờ VN). Địa chỉ Cloud giả `https://e2e-cloud.example.test` (fake, không mạng). Định danh Cloud giả (`POST /jira/myself` dạng `cloudUser`): mai = token `e2e-cloud-mai-0123456789abcdefWXYZ`, email `mai@example.test`, `accountId` `712020:e2e-mai-0001`, displayName "Mai Nguyễn"; an = token `e2e-cloud-an-0123456789abcdefQRST`, email `an@example.test`, `accountId` `712020:e2e-an-0002`, displayName "An Trần"; người lạ `712020:e2e-khac-0003` ("Khác"). PAT Server giả như 089. Đặt địa chỉ + loại bằng `PUT /api/worklog-assistant/admin/jira` (hoặc UI ở AC-1).

```gherkin
Scenario: AC-1 Admin Kiểm tra site Cloud, app chọn sẵn Jira Cloud, lưu địa chỉ cùng loại
  Given harness checkServer trả serverInfo { version: "1001.0.0-SNAPSHOT", deploymentType: "Cloud" }
  When admin mở Cài đặt Jira, nhập https://e2e-cloud.example.test và bấm "Kiểm tra"
  Then kết quả có data-kind "ok", data-pat "cloud", data-flavor "cloud", role "status", chữ "Kết nối được Jira Cloud" (copy chốt ở GATE 2); không có chữ "không thuộc phạm vi"
  And ô Loại Jira chọn sẵn "Jira Cloud" (data-flavor "cloud"); jira calls = 1
  When admin bấm "Lưu địa chỉ"
  Then GET /api/worklog-assistant/jira-flavor trả { flavor: "cloud" }; GET /admin/jira trả đúng { baseUrl: "https://e2e-cloud.example.test", insecure: false }
  When admin chọn "Jira Server/Data Center" và lưu lại
  Then GET /jira-flavor trả { flavor: "server" }
  Given harness checkServer trả status 403 (serverInfo bị chặn)
  When admin Kiểm tra
  Then kết quả auth_required như 088, ô Loại Jira giữ lựa chọn đang có; admin chọn "Jira Cloud", lưu → GET /jira-flavor trả cloud
  And PUT /admin/jira { baseUrl, flavor: "dc" } trả 400 invalid_input; PUT /admin/jira { baseUrl } (không flavor) giữ loại đang lưu

Scenario: AC-2 Member kết nối Jira Cloud bằng email + API token và thấy tên hiển thị
  Given địa chỉ Cloud, loại cloud; harness myself cloudUser của mai
  When mai mở trang Kết nối Jira
  Then form có data-flavor "cloud", hai ô Email và API token (API token type password, autocomplete off, spellcheck false), không có ô Personal Access Token
  When mai nhập mai@example.test, API token của mai và bấm lưu
  Then trạng thái "Đã kết nối", tài khoản Jira "Mai Nguyễn", token che "…WXYZ"; ô API token trống
  And myselfCalls = 1; response PUT/GET /connection không chứa "mai@example.test", API token, "712020:e2e-mai-0001"
  And URL trang không chứa email hay token; localStorage và sessionStorage không chứa email hay token
  When mai bấm "Kiểm tra kết nối"
  Then kết quả ok "Mai Nguyễn"; myselfCalls = 2

Scenario: AC-3 Lưu thông tin Cloud bị từ chối: sai dạng, Jira từ chối, sai loại
  Given địa chỉ Cloud, loại cloud; harness myself cloudUser của mai
  When mai lưu email "mai example.test" (hoặc "a:b@example.test")
  Then lỗi data-error "invalid_email"; PUT trả 400 invalid_email; myselfCalls = 0
  When mai lưu API token "short"
  Then 400 invalid_token; myselfCalls = 0
  When mai lưu email an@example.test với API token của mai (email không khớp token)
  Then 422 jira_check_failed { check: { kind: "unauthorized" } }; trạng thái vẫn not_connected
  And PUT /connection { token: "<PAT Server bất kỳ>" } khi loại là cloud trả 409 flavor_mismatch, myselfCalls không tăng
  And PUT /connection { email, apiToken, userId: 2 } trả 400 invalid_input

Scenario: AC-4 Liên kết một-một theo accountId: token của người Jira khác bị từ chối
  Given loại cloud; mai đã kết nối (liên kết "712020:e2e-mai-0001")
  When harness đặt token mới T2 (email mai@example.test) thuộc accountId "712020:e2e-khac-0003" và mai lưu T2
  Then 409 identity_mismatch; token đang lưu giữ nguyên; trạng thái connected
  Given an chưa kết nối; harness đặt token của an trả accountId của mai
  When an lưu token đó
  Then 409 identity_linked_elsewhere
  Given harness đổi myself của token đang lưu của mai sang accountId "712020:e2e-khac-0003"
  When mai bấm "Kiểm tra kết nối"
  Then kết quả identity_changed; GET /connection trả needs_reentry reason "identity_changed"

Scenario: AC-5 Đổi loại Jira: thông tin cũ thành "cần nhập lại", không bao giờ gửi tới loại mới
  Given loại server; mai đã kết nối bằng PAT (liên kết key Server "mai.k")
  When admin lưu cùng địa chỉ với loại "cloud"
  Then GET /connection của mai trả needs_reentry reason "flavor_changed"; trang hiện Notice "Loại Jira đã đổi" và form Cloud
  And GET /worklogs?date=2026-12-11 của mai trả 409 needs_reentry; myselfCalls và worklogReads không tăng
  When mai lưu email + API token Cloud của mai
  Then connected, tài khoản Jira "Mai Nguyễn" (liên kết được thay sang accountId; "Liên kết từ" giữ ngày cũ); admin thấy hàng của mai với "Mai Nguyễn"
  When admin đổi loại về "server"
  Then GET /connection của mai trả needs_reentry reason "flavor_changed"; form PAT Server hiện lại đúng như 089

Scenario: AC-6 Worklog theo ngày trên Cloud: chỉ worklog của tôi, tổng đúng, quá 50 ticket không có tổng
  Given loại cloud; mai đã kết nối; harness worklogs cho token của mai: SM-1 (worklog 1h30m của accountId mai ngày 11/12, worklog 2h của accountId an cùng ngày), SM-2 (worklog 1h của mai ngày 11/12)
  When mai mở /worklog-assistant/day?date=2026-12-11
  Then tổng ngày 2h 30m; danh sách đúng 2 worklog của mai (SM-1 1h 30m, SM-2 1h); không có worklog của an
  And GET /worklogs?date=2026-12-11 không chứa accountId nào
  Given harness worklogs cho token của mai có 51 ticket ứng viên
  When mai mở lại trang ngày
  Then Notice quá nhiều ticket (too_many_issues như 090), không có tổng; GET /worklogs trả 422 { error: "jira_read_failed", read: { kind: "too_many_issues" } }

Scenario: AC-7 Log hàng loạt trên Cloud: mỗi dòng đúng một lần ghi, lỗi theo dòng không thử lại
  Given loại cloud; mai đã kết nối; bộ rule và nháp ngày 11/12 như D11 của 096 (SM-1 90 phút, SM-2 60 phút), SM-1/SM-2 có trên Jira giả của token mai
  When mai mở hộp xác nhận và xác nhận
  Then Jira giả ghi đúng 2 lần theo thứ tự, mỗi bản ghi asKey "712020:e2e-mai-0001", thân đúng ba khoá comment/started/timeSpentSeconds (comment là chuỗi thuần ở fake; ADF khoá bằng AC-11)
  And cả hai dòng "Đã log"; nháp trống
  Given nháp mới 3 dòng hợp lệ; harness writes của token mai: lần ghi thứ hai trả 400 { errorMessages: ["Kỳ đã khoá"] }
  When mai xác nhận
  Then Jira giả nhận đúng 3 lần ghi (không lần thứ tư); dòng 2 "Lỗi" kèm "Kỳ đã khoá"; dòng 1, 3 "Đã log"; nháp còn dòng 2
  And myselfCalls tăng đúng 1 mỗi lô (kiểm định danh bằng accountId trước lần ghi đầu)

Scenario: AC-8 Server/DC không đổi; câu theo loại; quyền như cũ
  Given loại không đặt (mặc định server) và mọi dữ liệu như e2e 089
  Then GET /jira-flavor trả { flavor: "server" }; form Kết nối là form PAT 089 (nhãn "Personal Access Token", không ô Email)
  And trang chủ tool, trang ngày, lịch hiện câu "… Personal Access Token …" khi chưa kết nối; với loại cloud các câu đó nói "email và API token"
  And member không được cấp tool gọi GET /jira-flavor nhận 403; member được cấp gọi PUT /admin/jira nhận 403
```

```gherkin
Scenario: AC-9 Domain (unit)
  Then isCloudJiraVersion nhận "1001.0.0-SNAPSHOT", "1001.0.0", "1.2.3-rc.1"; từ chối "1001.0.0-", "x1", chuỗi > 40, "1.2.3 -a"; versionNumbersOf phần số đầu
  And serverInfoOf: version chặt → ok như cũ; version có hậu tố chỉ ok khi deploymentType Cloud (không phân biệt hoa thường); không Cloud → not_jira; jiraServerCheckOf giữ hình dạng 088, không thêm flavor (lệch khi implement, D-3: loại suy từ pat ở web); patSupportOf Cloud không xét phiên bản
  And parseJiraEmail: trim, một @, 3–254 code point, chặn khoảng trắng/C0/C1/Cf/":"; không đổi hoa thường; không đưa giá trị vào lỗi
  And parseJiraApiToken như parseJiraPat; dạng che như maskJiraPat
  And isJiraAccountId: ^[A-Za-z0-9:_-]{1,128}$; cloudIdentityOf → { key: accountId, name: accountId, displayName }; accountId sai → null
  And connectionStateOf: thứ tự url_changed → flavor_changed (PAT khác loại, hoặc liên kết khác loại) → secret_unreadable → jira_rejected → identity_changed
  And decideIdentityLink: liên kết khác loại → relink (key thuộc người khác → linked_elsewhere); cùng loại như 089
  And mã/giải gói Cloud: đúng hai khoá chuỗi; thiếu/thừa khoá, JSON hỏng, giá trị sai → null

Scenario: AC-10 Application (unit, port giả)
  Then SetJiraBaseUrl lưu địa chỉ + loại trong một UnitOfWork; flavor vắng giữ loại cũ; [jira] FLAVOR_SET chỉ khi loại đổi; giá trị cài đặt hỏng đọc như server
  And SaveJiraToken Cloud: kiểm email trước token; whoAmI với JiraCloudAuth tới địa chỉ hiện tại đúng một lần; niêm phong loại jira/cloud (AAD bt-jira:v1:cloud:user:<id>), bản rõ JSON, token_hint là dạng che API token, cột flavor cloud; relink giữ linkedAt; hình dạng khác loại → flavor_mismatch không gọi Jira
  And JiraCredentials.forUser: chỉ mở niêm phong khi loại hàng = loại liên kết = loại hiện tại; Cloud trả token là JiraCloudAuth; gói Cloud không mở được bằng ngữ cảnh PAT và ngược lại; khác loại → needs_reentry không gọi cipher.open
  And ReadMyWorklogs, CheckJiraConnection, PreviewLogBatch, LogDraftBatch chạy với credential Cloud không đổi code nghiệp vụ (cùng bộ test, thêm ca Cloud)
  And mọi dòng log: Server giữ nguyên byte; Cloud thêm flavor=cloud; không dòng nào chứa email, API token, accountId
  And mọi test unit Server có sẵn của application xanh mà không sửa

Scenario: AC-11 Adapter HTTP biến thể Cloud (unit, server node:http cục bộ)
  Then whoAmI Cloud gửi GET /rest/api/3/myself với Authorization "Basic " + base64(utf8("mai@example.test:<token>")) đúng từng byte (kể cả email có ký tự ngoài ASCII); Server vẫn "Bearer <PAT>" tới /rest/api/2/myself
  And listWorklogs Cloud: POST /rest/api/3/search/jql, Content-Type application/json, thân đúng { jql, fields: ["summary"], maxResults: 50 } rồi thêm nextPageToken; 3 trang (nextPageToken, isLast) → đủ ticket và tổng đúng; isLast true dừng dù có token; isLast false không token → incomplete; token lặp → incomplete; khoá trùng giữa trang → incomplete; trang rỗng còn token → incomplete; 51 khoá khác nhau → too_many_issues và server không nhận thêm request nào sau trang đó; nextPageToken sai kiểu/quá 4096 → not_jira
  And trang worklog Cloud GET /rest/api/3/issue/<KEY>/worklog?startAt&maxResults=1000, author.accountId → key, kiểm toàn vẹn như Server
  And readIssue Cloud GET /rest/api/3/issue/<KEY>?fields=summary; addWorklog Cloud POST /rest/api/3/issue/<KEY>/worklog, không query, thân đúng ba khoá, comment ADF: "a" → một text; "a\nb" → text, hardBreak, text; "a\n\nb" → text, hardBreak, hardBreak, text; "\r\n" như "\n"; không text rỗng; không author
  And cả hai loại, mọi phương thức có xác thực: 401, 403, 404, 429, 500/503 → đúng kind, server đếm đúng một request (không retry); 302 với Location sang origin khác → redirect và server origin khác nhận 0 request; thân vượt trần → not_jira/too_large; timeout → unreachable timeout
  And kết quả không chứa token, email, chuỗi Basic, URL, host, JQL, nextPageToken
  And checkServer vẫn đúng một GET /rest/api/2/serverInfo (kể cả 404, not_jira); mọi test adapter và contract Server có sẵn xanh mà không sửa

Scenario: AC-12 Lưu trữ, HTTP, kiến trúc, harness (unit)
  Then migration 0027 chạy trên schema 0026: hai cột flavor, hàng có sẵn = server, không sửa migration cũ; repository đọc/ghi flavor; relink cập nhật flavor giữ linked_at
  And api-route.test.ts: GET /jira-flavor { access: "read" }; PUT /admin/jira và PUT /connection schema strict mới; no-store; worklog-assistant-api.test.ts: flavor_mismatch, invalid_email, GET /admin/jira đúng { baseUrl, insecure }
  And architecture.test.ts (L17): "/rest/api/" chỉ trong infrastructure/jira-http; ADF/Basic chỉ trong infrastructure/jira-http; mở niêm phong jira/cloud chỉ trong jira-credentials.ts
  And harness: POST /jira/myself nhận cloudUser; POST /jira/worklogs nhận author.accountId; writes.asKey = accountId cho token Cloud; /reset như cũ; testing-harness.md cập nhật

Scenario: AC-13 Logic web (unit)
  Then chọn form theo loại; nhãn theo loại; canSave Cloud cần cả hai ô không rỗng; chọn sẵn loại từ kết quả Kiểm tra ok, không chọn khi kết quả khác ok; copy cho flavor_changed, invalid_email, invalid_token (Cloud), flavor_mismatch (tải lại loại); câu "chưa kết nối" theo loại ở home/day/calendar/chat; kết quả Kiểm tra Cloud không còn câu "không thuộc phạm vi"

Scenario: AC-14 Script chẩn đoán chỉ đọc (unit + review)
  Then đọc cấu hình chỉ từ ba biến môi trường; thiếu/sai → in tên biến, mã 2, không request nào
  And với fetch tiêm: chỉ đúng các request của D-14 (GET và POST search/jql), không PUT/DELETE/POST nào khác; mọi request redirect manual, không retry
  And đầu ra không bao giờ chứa base URL, host, email, token, chuỗi Basic, accountId, khoá ticket, summary, nextPageToken (fixture có đủ các giá trị đó); 3xx in status không in Location
  And bảng trả lời bốn câu hỏi mở in đúng theo response giả

Scenario: AC-15 Hồi quy Server/DC
  Then mọi test unit có sẵn (Server) xanh không sửa; mọi e2e đã khoá xanh, trừ đúng hai câu kiểm copy Cloud của e2e 088 AC-12 được orchestrator khoá lại (mục "e2e đã khoá bị ảnh hưởng")
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-8 | e2e | `e2e/specs/102-jira-cloud.spec.ts` (tạo ở bước 3; mục "Harness") |
| AC-9 | unit | `jira-cloud-auth.test.ts`, bổ sung `jira-server-check.test.ts`, `jira-identity.test.ts`, `jira-connection.test.ts` dưới `apps/app/src/tools/worklog-assistant/contexts/worklog/domain/` |
| AC-10 | unit | bổ sung `jira-setup.test.ts`, `jira-connection.test.ts`, `jira-credentials.test.ts`, `check-jira-server.test.ts`, `jira-line.test.ts`, ca Cloud trong `read-my-worklogs.test.ts`, `log-draft-batch.test.ts` dưới `.../worklog/application/` |
| AC-11 | unit | `http-jira-gateway.cloud.test.ts` (+ `adf.test.ts`) dưới `.../worklog/infrastructure/jira-http/`; ca Cloud trong `shared/ports/testing/jira-gateway.contract.ts` (chạy cho fake + adapter) |
| AC-12 | unit | test migration có sẵn, `sqlite-jira-connection-repository.test.ts`, `apps/app/src/server/api-route.test.ts`, `.../http/worklog-assistant-api.test.ts`, `apps/app/src/architecture.test.ts`, `tools/worklog-assistant/test-harness/{routes,fake-jira-gateway}.test.ts` |
| AC-13 | unit | `jira-settings-logic.test.ts`, `connection-logic.test.ts`, test copy/logic sẵn có của home/day/calendar/chat dưới `apps/app/web/src/tools/worklog-assistant/features/` |
| AC-14 | unit + review | `scripts/jira-cloud-check/report.test.ts`; reviewer đọc `index.mjs` (chỉ các request D-14) |
| AC-15 | toàn bộ | `pnpm verify` |

Tổng: 15 AC (8 e2e + 7 unit).

> Ghi chú cho e2e-writer: loại đặt bằng `PUT /admin/jira { baseUrl, flavor }` (phiên admin) trừ AC-1 đi qua UI. Định danh Cloud đặt bằng `setJiraMyself({ token, cloudUser })` (helper mới, mục "Harness"). AC-6 dùng `author: { accountId }`. "Không có trong storage" (AC-2) đọc `localStorage`/`sessionStorage` qua `page.evaluate`. Không e2e nào kiểm ADF (fake ghi thân thuần).

## e2e đã khoá bị ảnh hưởng (orchestrator khoá lại sau khi user/quyền uỷ đồng ý)
Đã rà `e2e/specs/088…097` bằng grep "Cloud", "Personal Access Token", `toEqual` trên các response đổi:
- **`e2e/specs/088-worklog-tool-shell.spec.ts`, test "AC-12 Phiên bản không hỗ trợ PAT, Jira Cloud"**, hai dòng:
  - `await expect(result).toContainText("Đây là Jira Cloud, không thuộc phạm vi tool");`
  - `await expect(result).toContainText("Worklog Assistant chỉ hỗ trợ Jira Server/Data Center nội bộ của công ty. Kiểm tra lại địa chỉ.");`
  → đổi sang copy Cloud chốt ở GATE 2. Các kiểm tra còn lại của test đó (`data-pat="cloud"`, `data-kind="ok"`, `role="status"`, `jiraCalls() === 2`) **giữ nguyên** và vẫn xanh. Khoá lại cả file 088 (lock theo sha256 từng file).
- **Không** ảnh hưởng (đã kiểm, thiết kế né): `GET /admin/jira` (088 AC-8/9/11 `toEqual({ baseUrl, insecure })`), `/setup` (088 AC-2), `GET /connection` (089 nhiều chỗ `toEqual({ state, link })`), body lỗi `jira_check_failed` (089), bản ghi `jiraWrites()` (096 `toEqual` bốn khoá), đếm `jiraCalls()` của Kiểm tra (088 AC-11/12/13/18: vẫn một lần gọi cổng), copy Server ở 088 (`READY_BODY`, `UNSET_ADMIN`, kết quả `supported`/`unsupported`, `not_jira`), 089 (nhãn, testid form PAT), 090 (`not_connected`), 096 (`not_connected` hộp log).

## Harness (nhánh fake, thêm tối thiểu)
`FakeJiraGateway` và `routes.ts`; cập nhật `docs/architecture/testing-harness.md`:
1. **Định danh Cloud theo token**: `POST /__test__/worklog-assistant/jira/myself` thêm dạng strict `{ token, cloudUser: { accountId, email, displayName? } }` (`accountId` qua `isJiraAccountId`, `email` 3–254, `displayName` ≤ 255). Ngữ nghĩa: lời gọi bằng `JiraCloudAuth` tra bảng theo **`apiToken`**; khớp khi phản hồi là `cloudUser` **và** `email` bằng đúng email đã gửi (so chuỗi, như Jira xác thực cặp) → `ok` với định danh chuẩn hoá D-6; email khác, token lạ, hay phản hồi dạng `user` (Server) → `unauthorized`. Lời gọi bằng PAT mà phản hồi là `cloudUser` → `unauthorized`. Các dạng lỗi (`status`, `redirect`, `notJira`, `unreachable`) áp cho cả hai loại.
2. **Worklog Cloud**: `POST /jira/worklogs` cho phép `author: { accountId }` (thêm khoá, giữ `key`/`name`); với token Cloud, "người đang dùng" = `accountId` của `cloudUser`, tác giả so theo `accountId` → `key`. Giới hạn, `too_many_issues`, kịch bản lỗi như 090 (fake không mô phỏng phân trang `nextPageToken`: phần đó khoá bằng AC-11).
3. **Đọc ticket / ghi**: `readIssue`, `addWorklog` với token Cloud dùng cùng tập ticket, kịch bản (`/jira/issues`, `/jira/writes`) tra theo `apiToken`; worklog tạo ra có tác giả `{ accountId }`. Bản ghi `GET /jira/writes` **giữ đúng** `{ issueKey, body, query, asKey }`: `body` là ba khoá thuần (fake không dựng ADF), `asKey` = `accountId`.
4. `checkServer`: kịch bản sẵn có đủ (`{ serverInfo: { version: "1001.0.0-SNAPSHOT", deploymentType: "Cloud" } }` giờ là `ok`). `GET /jira` không đổi. `/reset` không đổi (khoá `worklog.jiraFlavor` xoá cùng `SettingStore` qua `clearAllTables`).
5. Helper e2e (e2e-writer thêm ở `e2e/support/harness.ts`): mở rộng kiểu của `setJiraMyself` và `setJiraWorklogs`.

## Đường cắt (nếu vượt M; mỗi dòng là việc của story sau)
- Câu "chưa kết nối" theo loại ở home/day/calendar/chat (D-10 dòng 3) → giữ câu PAT trên Cloud (sai chữ, không sai hành vi).
- Câu hỏi 3 phương án "admin gỡ liên kết" thay cho `relink` (bỏ một nhánh domain + migration cột `flavor` của bảng liên kết).
- Hướng dẫn tạo API token trong khối kết nối → chỉ ở hướng dẫn tool.

## Cần kiểm chứng trên Jira Cloud thật
Mỗi mục có mặc định an toàn; script chẩn đoán (D-14) trả lời K1, K2, K4, K5, K6; K3 chỉ biết ở lần log thật đầu tiên.

| # | Giả định | Mặc định ở 102 | Cách kiểm |
|---|---|---|---|
| K1 | `GET /rest/api/2/serverInfo` ẩn danh trả `deploymentType: "Cloud"` và version có hậu tố (bằng chứng gián tiếp: lỗi "not Jira" user gặp) | Một GET v2, nới version khi Cloud; bị chặn → admin chọn loại tay | Script mục 1 |
| K2 | `search/jql` trả `issues`, `nextPageToken`, `isLast`; không `fields` thì issue không có `fields` | Luôn gửi `fields: ["summary"]`; luật phân trang D-7 | Script mục 3 (hai lần, có/không `fields`) |
| K3 | `POST /rest/api/3/issue/{key}/worklog` nhận comment ADF một đoạn có `hardBreak`; offset `+0700` của `started` được tôn trọng (GZ4) | ADF tối thiểu (D-7); giờ bắt đầu 09:00–16:00 VN như 096; đọc lại ngày + tác giả từ response | Log **một ngày một dòng** (có xuống dòng trong description) trước khi dùng thật; xem trên Jira |
| K4 | `accountId` khớp `^[A-Za-z0-9:_-]{1,128}$` | Sai dạng → `not_jira` (không lưu được) | Script mục 2 (in dạng, không in giá trị) |
| K5 | `/rest/api/2/search` trả lời đã bị gỡ (410/404 …) | Cloud không dùng v2 search | Script mục 4 |
| K6 | Worklog Cloud có `author.accountId`, nhận `maxResults=1000`, có `total`/`startAt` | Kiểm toàn vẹn như Server | Script mục 5 |
| K7 | Rate limit Cloud (429) khi đọc tháng có nhiều ticket | Không retry; `http 429` → Notice lỗi đọc; thử lại sau | Quan sát `[jira] WORKLOG_READ … status=429` |

## Tác động domain
- **Thuật ngữ mới** (`docs/domain/ubiquitous-language.md`, context Worklog): Loại Jira (`JiraFlavor`, `worklog.jiraFlavor`), Thông tin đăng nhập Jira Cloud (`JiraCloudAuth`, `parseJiraEmail`, `parseJiraApiToken`), Xác thực Jira (`JiraAuth`), `accountId` (`isJiraAccountId`), lý do cần nhập lại `flavor_changed`, quyết định liên kết `relink`. Cập nhật: Hỗ trợ PAT (Cloud không còn "ngoài phạm vi"), Ngữ cảnh niêm phong (thêm `jira`/`cloud`), Cổng Jira (biến thể Cloud).
- **Invariant:** bí mật của một loại không bao giờ được mở hay gửi khi loại hiện tại khác; email + API token chỉ ở dạng niêm phong và trong bộ nhớ một lời gọi; liên kết một-một trong cùng loại; liên kết khác loại chỉ được thay bằng định danh của chính token vừa kiểm. Không event.
- **Port đổi:** `JiraGateway` (kiểu tham số xác thực `JiraAuth`; số phương thức không đổi); `JiraConnectionRepository` (đọc/ghi `flavor`, relink).
- **Migration:** `0027-worklog-jira-flavor.sql`.
- **ADR:** **ADR-0047** "Biến thể Jira Cloud của cổng Jira: REST v3, Basic email + API token, loại Jira là cài đặt của app" (**Proposed**); ADR-0044 thêm một dòng trỏ sang 0047 khi triển khai.

## UI (nếu có)
_(Chờ GATE 2. Designer 2026-12-15.)_

- **Canvas:** https://claude.ai/artifact/8gSeKNSLjdkN5QUXqwrcri (mới, "102 Hỗ trợ Jira Cloud"; design system "GH Issue Translator", đã cài `ds/gh-issue-translator/tokens.json`; `bt.css` = canvas 099 + một khối "102"; artboard `<url>#artboard-<tên>`). Canvas 088/089 giữ nguyên, không sửa; mọi thứ không nói ở đây = như mục UI của spec 088/089.
- **Artboard (8):** Main (admin: Kiểm tra nhận ra Cloud → chọn sẵn, chưa lưu · sau khi lưu, AC-1); AdminStates (serverInfo 403 → `auth_required`, chọn tay · nhận ra Server 9.12 → chọn sẵn Server · đang tải loại, AC-1); Cloud (member: chưa kết nối, form Cloud · đã kết nối + Kiểm tra ok + form thay, AC-2); Reentry (`flavor_changed` sang Cloud → lưu lại giữ "Liên kết từ" · về Server, form PAT 089, AC-5); Errors (`invalid_email`, `invalid_token`, 401, `flavor_mismatch`, `identity_mismatch`, `identity_linked_elsewhere`, `identity_changed`, 403, AC-3/AC-4); Server (form PAT 089 không đổi + câu "chưa kết nối" theo loại ở home/day/calendar/chat, AC-8); Narrow720; Dark.
- Không primitive mới, không token mới, không route web mới. Ghép từ `Notice`, `Button`, `StatusBadge` + CSS module sẵn có của hai feature.

### Bố cục
- **Admin, `features/jira-settings` (`JiraUrlBlock`).** Thứ tự trong khối "Địa chỉ Jira" (heading, badge, testid 088 giữ nguyên):
  1. `dl.facts`: "Địa chỉ đang lưu" (088) + dòng mới **"Loại Jira đang lưu"** (`worklog-jira-saved-flavor`, `data-flavor`, chữ = tên loại) khi địa chỉ đã đặt.
  2. Trong `form`, sau ô địa chỉ và hai câu gợi ý 088/089: **`fieldset` "Loại Jira"** (`legend.t-label` nhìn thấy; `worklog-jira-flavor`, `data-flavor` = giá trị đang chọn; `aria-describedby` = câu gợi ý + câu chưa lưu khi có). Hai `label` dạng thẻ lựa chọn chép từ `ProviderBlock.module.css` (071): hàng có viền `--border`, padding `--space-3`, `--radius-md`; đang chọn viền `--ai` + nền `--ai-soft` (style theo `data-selected`, không `:has`); bên trong `input type="radio"` (`name` chung, testid `worklog-jira-flavor-server` / `worklog-jira-flavor-cloud`, `aria-describedby` = câu mô tả) + tên `t-body-strong` + mô tả `t-meta` `--ink-muted`. Xếp dọc ở mọi bề rộng, max-width 560px như form.
  3. Câu gợi ý tĩnh luôn hiện `worklog-jira-flavor-hint` (`t-meta` muted).
  4. Câu **"chưa lưu"** `worklog-jira-flavor-unsaved` (`t-meta` `--status-warning`) chỉ khi loại đang chọn ≠ loại đang lưu.
  5. Hàng nút "Lưu địa chỉ" / "Kiểm tra" (088). "Lưu địa chỉ" gửi `{ baseUrl, flavor }` rồi làm mới query loại; ô nhập và radio vô hiệu khi đang lưu/kiểm như nút 088.
- **Giá trị radio:** khởi tạo = `GET /jira-flavor`; người dùng chọn → state cục bộ; Kiểm tra `ok` → đặt = `result.flavor` (`pat` `supported`/`unsupported` → server, `cloud` → cloud); Kiểm tra khác `ok` → không đổi; Lưu `200` → đặt lại = loại vừa lưu. Chưa có loại (query đang tải) → khối hiện câu tải 088 (`worklog-jira-settings-loading`), lỗi → Notice lỗi tải 088 (`worklog-jira-settings-error` + Thử lại). Không vẽ radio khi chưa biết loại.
- **Kết quả Kiểm tra** (`worklog-jira-check-result`, `role="status"`): thêm `data-flavor` khi `kind="ok"`. Cloud: `Notice success` (trước là warning), tiêu đề + thân ở bảng copy, rồi các dòng 088 ("chưa được lưu" khi địa chỉ khác, "Kiểm tra lúc HH:mm."). `auth_required`: thêm một dòng nhắc chọn tay (`worklog-jira-flavor-manual`) trước dòng giờ. Kết quả Server 088 giữ nguyên chữ.
- **Member, `features/jira-connection` (`JiraConnectionBlock`).** Đọc `GET /jira-flavor` (query mới của tool, dùng chung cho home/day/calendar/chat); khối ở `loading` tới khi có cả connection và loại; lỗi loại = Notice lỗi 089 (`worklog-jira-connection-error` + Thử lại).
  - **Server:** khối 089 không đổi một chữ (nhãn, gợi ý, hướng dẫn PAT, testid); chỉ thêm `data-flavor="server"` lên `worklog-jira-token-form`.
  - **Cloud:** cùng khung 089 (head + badge + nút xoá, Notice nhập lại, facts, hướng dẫn, câu liên kết, nhóm Kiểm tra, form). Form `data-flavor="cloud"`, `data-mode` như 089; trong `div` cột `gap --space-3`: ô **Email** (`label` "Email tài khoản Atlassian", `input type="email"`, font sans, `worklog-jira-email-input`, gợi ý dưới) rồi ô **API token** (`label` theo chế độ, `input type="password"`, font mono, `worklog-jira-api-token-input`, gợi ý theo chế độ), câu cam kết (`worklog-jira-token-commitment`), câu lỗi (`worklog-jira-token-error`). Cả hai ô `autocomplete="off"`, `spellCheck={false}`, **không điều khiển** (`ref`, không `value`), không điền sẵn; state chỉ giữ hai cờ "có chữ" (`onInput`) cho `canSave`; giá trị đọc từ ref lúc gửi, nằm trong đúng một `PUT /connection`, rồi hai ô được xoá (`ref.value = ""`) sau lưu thành công. Không có ô `worklog-jira-token-input`.
  - Chế độ `replace` (đã kết nối): tiêu đề con "Thay API token"; phải nhập lại cả email (server không trả email). Email không bao giờ hiện ở facts, câu lỗi hay kết quả.
  - Hướng dẫn tạo API token (`worklog-jira-token-guide`, cùng chỗ đặt/mở như 089 theo `blockLayout`): câu hạn ngắn + `details` 4 bước; bước 1 có link ngoài `worklog-jira-api-token-link` (`target="_blank" rel="noopener noreferrer"`, chữ = địa chỉ không `https://`).
  - Câu liên kết: thêm biến thể **`relink`** khi `reason = flavor_changed` (`data-variant="relink"` trên `worklog-jira-link-note`), dùng cho cả hai loại.
  - Nhập lại `flavor_changed`: Notice warning `worklog-jira-token-reentry` `data-reason="flavor_changed"` như 089; form theo loại **hiện tại**; facts vẫn hiện dạng che của thông tin cũ + "· không dùng được nữa".
  - Câu lỗi: một `p` `role="alert"` sau câu cam kết; `aria-invalid` + viền `--status-failed` chỉ ở ô sai (`invalid_email` → Email, `invalid_token` → API token); id câu lỗi nằm trong `aria-describedby` của cả hai ô. Lỗi giữ tới lần lưu kế tiếp; `409 flavor_mismatch` → `invalidateQueries` loại, form đổi sang loại mới (ô trống) và câu lỗi **vẫn hiện** ở form mới (state lỗi ở khối, không reset khi đổi loại).
- **Câu "chưa kết nối" theo loại** (home `readyBody`, day/calendar `not_connected`, chat `logBatch.notice.not_connected`): chỉ đổi thân; Server nguyên văn, Cloud ở bảng copy. Loại chưa tải hoặc lỗi → câu Server. Tiêu đề, testid, link "Mở trang Kết nối Jira" không đổi. Câu `needs_reentry` ở các màn đó giữ nguyên (đã chung chung "token Jira").
- **720px:** không đổi bố cục (hai lựa chọn vốn xếp dọc; form 560px; < 600px hàng nút xuống dòng như CSS sẵn có).
- **Theme tối:** chỉ token. Cặp màu mới (sáng / tối, công thức WCAG từ giá trị token): `--ink` trên `--ai-soft` 14.9 / 12.3; `--ink-muted` trên `--ai-soft` (mô tả trong thẻ đang chọn) 5.6 / 6.3; `--status-warning` trên `--bg` (câu chưa lưu) 7.1 / 11.0; tiêu đề `--status-ok` trên `--status-ok-bg` (kết quả Cloud giờ là success) 5.7 / 7.8; link `--ai` trên `--bg` 8.5 / 8.5. Viền thẻ chưa chọn `--border` chỉ trang trí (control là radio gốc), viền thẻ đang chọn `--ai` 8.5:1.

### Copy chính xác

**Admin (`jira-settings-copy.ts`)**

| Chỗ | Copy |
|---|---|
| Câu mở trang (thay câu 088, không bị e2e khoá) | "Địa chỉ và loại Jira của công ty. Mọi thành viên dùng chung cài đặt này khi kết nối Jira bằng thông tin đăng nhập của chính mình. Chỉ admin thấy trang này." |
| Facts | "Loại Jira đang lưu" · giá trị "Jira Server/Data Center" / "Jira Cloud" |
| Nhóm lựa chọn | legend "Loại Jira" · "Jira Server/Data Center" + "Jira cài trong công ty. Mỗi người kết nối bằng Personal Access Token." · "Jira Cloud" + "Site dạng https://tên-công-ty.atlassian.net. Mỗi người kết nối bằng email tài khoản Atlassian và API token." |
| Gợi ý (D-10) | "Đổi loại Jira thì mọi người phải nhập lại thông tin đăng nhập Jira." |
| Chưa lưu | "Loại đang chọn chưa được lưu. Bấm “Lưu địa chỉ” để áp dụng." |
| Kết quả Cloud (AC-1, thay hai câu 088 AC-12) | tiêu đề **"Kết nối được Jira Cloud"** · thân "Mọi người kết nối bằng email tài khoản Atlassian và API token của chính mình. Ô Loại Jira đã được chọn sẵn là Jira Cloud." |
| `auth_required` (dòng thêm) | "App không nhận ra loại Jira khi máy chủ cần đăng nhập: tự chọn Loại Jira ở trên trước khi lưu." |
| Bỏ | `cloudTitle` "Đây là Jira Cloud, không thuộc phạm vi tool", `cloudBody` "Worklog Assistant chỉ hỗ trợ Jira Server/Data Center nội bộ…" |

**Câu theo loại ở màn khác** (Server = câu hiện có, nguyên văn)

| Chỗ | Cloud |
|---|---|
| Trang chủ `readyBody` | "Mỗi người kết nối Jira bằng email và API token Atlassian của chính mình ở khối bên dưới." |
| Ngày `not_connected` | "Kết nối Jira bằng email và API token Atlassian của chính bạn để xem worklog theo ngày." |
| Lịch `not_connected` | "Kết nối Jira bằng email và API token Atlassian của chính bạn để xem lịch worklog." |
| Hộp log `not_connected` | "Kết nối Jira bằng email và API token Atlassian của chính bạn để log work. Nháp vẫn giữ nguyên." |

**Khối "Kết nối Jira của bạn", biến thể Cloud (`connection-copy.ts` mục `cloud`; chỗ không nêu = dùng chung câu 089)**

| Chỗ | Copy Cloud |
|---|---|
| Mô tả | "Worklog Assistant gọi Jira Cloud bằng email tài khoản Atlassian và API token của chính bạn, nên chỉ làm được những gì tài khoản Jira của bạn được phép." |
| Hạn ngắn | "Nên tạo API token riêng cho Worklog Assistant, có hạn ngắn (vd. 90 ngày). API token mang toàn quyền tài khoản Atlassian của bạn, đừng gửi cho ai. Khi token hết hạn, tạo token mới rồi nhập lại ở đây." |
| Hướng dẫn | tóm tắt "Cách tạo API token trên Atlassian" · 1 "Mở trang API tokens của tài khoản Atlassian: id.atlassian.com/manage-profile/security/api-tokens (đăng nhập bằng tài khoản bạn dùng cho Jira)." (cụm địa chỉ là link tới `https://id.atlassian.com/manage-profile/security/api-tokens`) · 2 "Bấm Create API token (loại không có scope)." · 3 "Đặt tên (vd. Worklog Assistant), chọn ngày hết hạn, bấm Create." · 4 "Bấm Copy, dán token vào ô API token bên dưới. Ô Email là email của chính tài khoản Atlassian đó." |
| Câu liên kết | `unlinked` "Lần lưu đầu tiên gắn tài khoản app của bạn với tài khoản Jira của API token. Sau đó app chỉ nhận API token của đúng tài khoản Jira đó; muốn đổi sang tài khoản Jira khác, nhờ admin gỡ liên kết." · `linked` "Tài khoản app của bạn đã liên kết với tài khoản Jira trên. App chỉ nhận API token của đúng tài khoản Jira đó; muốn đổi sang tài khoản Jira khác, nhờ admin gỡ liên kết." · `relink` (cả hai loại, khi `flavor_changed`) "Liên kết hiện có thuộc loại Jira trước. Lần lưu tới gắn tài khoản app của bạn với tài khoản Jira của thông tin mới (giữ ngày liên kết); sau đó app chỉ nhận thông tin đăng nhập của đúng tài khoản đó." |
| Facts | "Tài khoản Jira" (displayName, như 089) · "Token" (giữ nhãn 089 cho cả hai loại) · "Lưu lúc" · "Liên kết từ" |
| Ô Email | nhãn "Email tài khoản Atlassian" (mọi chế độ) · gợi ý "Email bạn dùng để đăng nhập Jira Cloud. Sau khi lưu, app không hiện lại email này." |
| Ô API token | nhãn `new` "API token" · `replace` "API token mới" · `reentry` "Nhập lại API token" |
| Gợi ý | `new` "Khi lưu, app gọi Jira một lần để kiểm email và API token, rồi lấy tên tài khoản Jira. Sau khi lưu, hai ô được xoá trống." · `replace` "Nhập email và API token mới của cùng tài khoản Jira khi token cũ sắp hết hạn. Thông tin đang lưu giữ nguyên nếu thông tin mới không qua kiểm tra." · `reentry` "Khi lưu, app gọi Jira một lần để kiểm email và API token. Sau khi lưu, hai ô được xoá trống." |
| Cam kết | "Email và API token được mã hoá khi lưu. Admin server cam kết không truy cập thông tin đăng nhập của bạn." |
| Form thay | tiêu đề con "Thay API token" · nút `new`/`reentry` "Kiểm tra và lưu" · `replace` "Kiểm tra và thay API token" · đang lưu "Đang kiểm tra với Jira…" (089) |
| Đã lưu | lần đầu / sau nhập lại "Đã kết nối Jira." (089) · thay "Đã lưu thông tin đăng nhập mới." |
| Kiểm tra | mô tả "Kiểm tra gọi Jira bằng email và API token đã lưu để xác nhận chúng còn dùng được và vẫn thuộc tài khoản Jira đã liên kết. Không lưu kết quả." · ok "Jira nhận thông tin đã lưu" / "API token còn dùng được và vẫn thuộc tài khoản <displayName>." (không tên: "API token còn dùng được và vẫn thuộc tài khoản Jira đã liên kết.") · giữ nguyên "Thông tin đăng nhập đã lưu vẫn giữ nguyên." |
| Nút xoá | "Xoá thông tin đăng nhập" (testid `worklog-jira-token-delete` giữ) |
| Hộp xoá | tiêu đề "Xoá email và API token đã lưu?" · thân "App sẽ không gọi Jira bằng thông tin này nữa cho tới khi bạn lưu lại. Liên kết với tài khoản Jira vẫn giữ: sau này app chỉ nhận API token của đúng tài khoản đó. API token trên Atlassian không bị thu hồi; muốn thu hồi, vào trang API tokens của tài khoản Atlassian." · "Xoá thông tin đăng nhập" · "Huỷ" · lỗi "Không xoá được thông tin đăng nhập, hãy thử lại." |
| Nhập lại (`data-reason`) | **`flavor_changed` (cả hai loại)** "Loại Jira đã đổi" / "Admin đã đổi loại Jira sau khi bạn lưu thông tin đăng nhập. App ngừng dùng thông tin cũ và không gửi nó tới loại Jira mới. Nhập thông tin đăng nhập cho loại mới ở ô bên dưới." · Cloud `jira_rejected` "Jira từ chối API token đã lưu" / "API token có thể đã hết hạn hoặc bị thu hồi, hoặc email không còn khớp. App ngừng dùng thông tin này cho tới khi bạn lưu lại: tạo API token mới trên Atlassian rồi nhập ở ô bên dưới." · Cloud `secret_unreadable` "App không mở được thông tin đăng nhập đã lưu" / "Dữ liệu mã hoá của app trên máy chủ bị mất hoặc không khớp, nên email và API token đã lưu không dùng được nữa. Nhập lại ở ô bên dưới; nếu không còn giữ API token cũ, tạo token mới trên Atlassian." · Cloud `url_changed` "Địa chỉ Jira đã đổi" / "Admin đã đổi địa chỉ Jira sau khi bạn lưu thông tin đăng nhập. Để API token không bị gửi tới địa chỉ mới, app ngừng dùng thông tin đã lưu. Nhập lại email và API token ở ô bên dưới để kết nối với địa chỉ mới." · Cloud `identity_changed` "API token đã lưu thuộc tài khoản Jira khác" / "Lần kiểm tra gần nhất, Jira cho biết thông tin đã lưu không thuộc tài khoản Jira đã liên kết. App ngừng dùng nó. Nhập email và API token của đúng tài khoản Jira đã liên kết; muốn đổi tài khoản, nhờ admin gỡ liên kết." |
| Lỗi lưu (`data-error`) | `invalid_email` "Email không hợp lệ: cần dạng ten@congty.vn, đúng một @, không có khoảng trắng hay dấu “:”." · `invalid_token` (Cloud) "API token không hợp lệ: cần 8–512 ký tự ASCII in được, không có khoảng trắng." · `flavor_mismatch` "Admin vừa đổi loại Jira. Form đã tải lại theo loại mới, hãy nhập lại." (không câu đóng) · Cloud `identity_mismatch` "API token này thuộc tài khoản Jira khác với tài khoản đã liên kết. Dùng email và API token của đúng tài khoản Jira đã liên kết; muốn đổi tài khoản, nhờ admin gỡ liên kết." · Cloud `secret_store_unavailable` "App không ghi được thông tin đăng nhập vào kho bí mật trên máy chủ. Thử lại sau; nếu vẫn lỗi, báo admin." · `identity_linked_elsewhere`, `jira_url_not_set`, `app_error`: câu 089 |
| Câu đóng (Cloud) | "Chưa lưu thông tin đăng nhập." · khi đã kết nối "Chưa lưu thông tin mới, thông tin đang lưu vẫn giữ nguyên." |
| Kết quả Jira (Cloud) | `unauthorized` "Jira từ chối email hoặc API token (401)" / "Email không khớp với API token, hoặc token sai, đã hết hạn hay bị thu hồi. Kiểm tra email tài khoản Atlassian và API token, hoặc tạo token mới." · `forbidden` "Jira từ chối quyền truy cập (403)" / "Email và API token có thể vẫn đúng. Đăng nhập Jira Cloud trên trình duyệt để xem tài khoản có bị khoá hoặc chưa được cấp quyền dùng Jira không; nếu vẫn lỗi, báo admin." · còn lại (3xx, 404, http, `not_jira`, `unreachable`, `app_error`): bảng 089 |

### data-testid
- **Giữ nguyên toàn bộ testid 088/089.** Form Cloud dùng lại `worklog-jira-token-form`, `worklog-jira-token-save`, `worklog-jira-token-error`, `worklog-jira-token-commitment`, `worklog-jira-token-guide`, `worklog-jira-link-note`, `worklog-jira-token-reentry`, `worklog-jira-token-delete`, `worklog-jira-token-check(-result)`, `worklog-jira-token-masked`, `worklog-jira-linked-name`.
- **Theo D-12:** `worklog-jira-flavor` (`fieldset`, `data-flavor`), `worklog-jira-flavor-hint`, `data-flavor` trên `worklog-jira-token-form` (cả hai loại) và trên `worklog-jira-check-result` (khi `ok`), `worklog-jira-email-input`, `worklog-jira-api-token-input`.
- **Mới ngoài D-12:** `worklog-jira-flavor-server`, `worklog-jira-flavor-cloud` (radio), `worklog-jira-flavor-unsaved`, `worklog-jira-saved-flavor` (`data-flavor`), `worklog-jira-flavor-manual`, `worklog-jira-api-token-link`; `data-variant="relink"` trên `worklog-jira-link-note`; `data-reason="flavor_changed"` trên khối và Notice nhập lại.
- **a11y:** nhóm loại là `fieldset` + `legend` nhìn thấy, radio gốc (phím mũi tên), mô tả nối bằng `aria-describedby`; loại đang chọn có chữ (tên trong thẻ + dòng "Loại Jira đang lưu"), không chỉ màu viền; câu chưa lưu có chữ; ô nhập có `label`; ô sai `aria-invalid`, câu lỗi `role="alert"` trong `aria-describedby`; kết quả Kiểm tra `role="status"`/`alert` như 088/089; link Atlassian là `a` ra ngoài; email không đọc lại được ở đâu trên trang.
- **Ghi chú cho implementer:** logic thuần ở `jira-settings-logic.ts` (`flavorFromCheck`, `isFlavorUnsaved`, câu kết quả có `data-flavor`) và `connection-logic.ts` (`formFlavor`, nhãn/gợi ý/nút theo loại + chế độ, `canSaveCloud(hasEmail, hasToken)`, `blockLayout` thêm `linkNote: "relink"`, `saveErrorView` theo loại); copy Cloud là một mục `cloud` trong `connection-copy.ts` (không sửa chuỗi Server); CSS thẻ lựa chọn chép vào `JiraSettings.module.css` (tools không import `app/`).

### Đề xuất của designer chờ GATE 2
**Làm rõ so với AC / D-10…D-12** (không đổi API, không đổi hành vi server):
1. **Copy khoá e2e:** AC-1 "Kết nối được Jira Cloud" + thân ở bảng; e2e 088 AC-12 khoá lại hai câu đó. AC-5 "Loại Jira đã đổi". AC-8: câu Cloud chứa đúng cụm "email và API token".
2. **Kết quả Kiểm tra Cloud đổi tone warning → success** (giờ là kết quả tốt). `data-kind`/`data-pat`/`role` không đổi nên 088 AC-12 vẫn xanh phần thuộc tính.
3. **Nhãn "Email và API token" (D-10)** thành hai nhãn ô "Email tài khoản Atlassian" + "API token"/"API token mới"/"Nhập lại API token".
4. **Ô Email cũng không điều khiển và xoá sau lưu** (D-10 chỉ nói API token); state chỉ giữ cờ có chữ để `canSave` (AC-13).
5. **Chế độ thay (đã kết nối) phải nhập lại email** vì server không trả email.
6. **`invalid_email` dài hơn D-11** (nói rõ luật); `flavor_mismatch` không có câu đóng; câu lỗi giữ lại khi form đổi loại.
7. **Nút xoá Cloud "Xoá thông tin đăng nhập"**; facts giữ nhãn "Token" cho cả hai loại (thông tin cũ khi `flavor_changed` có thể là loại kia).
8. **Câu liên kết `relink`** khi `flavor_changed` (câu 089 "chỉ nhận token của đúng tài khoản" sai khi liên kết sắp được thay).
9. **Câu "chưa kết nối" khi loại chưa tải/lỗi = câu Server.** Câu `needs_reentry` ở day/calendar/chat giữ nguyên (đã khoá, chung chung).
10. **Cần kiểm chứng:** địa chỉ `id.atlassian.com/manage-profile/security/api-tokens` và tên nút "Create API token"/"Copy" theo tài liệu chính thức của Atlassian ("Manage API tokens for your Atlassian account"), designer không mở được để đối chiếu từ đây. Mặc định giữ link; user xác nhận khi dùng thật (sai thì chỉ sửa copy).

**Thêm ngoài AC** (user quyết, mặc định nhận): dòng "Loại Jira đang lưu"; câu "chưa lưu" khi loại chọn khác loại lưu; dòng nhắc chọn tay ở `auth_required`; câu mở trang admin mới (bỏ "Server/Data Center"); link trang API tokens; testid radio.

## Ngoài phạm vi
- Theo yêu cầu user: OAuth/SSO, API token có scope (`api.atlassian.com/ex/jira/<cloudId>`), nhiều site Jira, retry/backoff khi 429, đọc song song, đọc comment worklog.
- Thử `/rest/api/3/serverInfo` khi v2 lỗi (Câu hỏi 2), ghi thử trên Jira thật (086), deep link worklog.
- Chặn `http:` cho thông tin đăng nhập (mở từ 089, không đổi ở đây; Cloud luôn https).

## Câu hỏi mở
Mỗi câu có **mặc định đề xuất**; orchestrator duyệt GATE 1 theo quyền uỷ.
- [x] 1. **Cỡ:** **mặc định giữ một story, ba lượt implementer** (server: domain + cổng + lưu trữ; application + HTTP + harness; web + docs + script). Phương án: tách 102b (web + script).
- [x] 2. **Thử v3 `serverInfo` khi v2 404/not_jira (lệch mặc định orchestrator):** **mặc định không thử; một GET v2, nới version khi Cloud, admin chọn tay khi bị chặn** (giữ contract "404 → một lần gọi" của Server). Phương án theo mặc định cũ: thử v3 một lần, cần sửa hai test Server có sẵn (contract 404, đếm request) — trái AC "test Server không đổi".
- [x] 3. **Đổi loại Jira với liên kết cũ:** **mặc định liên kết ghi loại; liên kết khác loại được thay (`relink`) ở lần lưu đầu với loại mới, giữ `linked_at`.** Phương án: admin phải gỡ liên kết từng người (đơn giản hơn, mọi người bị chặn tới khi admin gỡ).
- [x] 4. **Đọc loại Jira cho web:** **mặc định route riêng `GET /jira-flavor`** (không đụng ba response đã khoá). Phương án: thêm `flavor` vào `/setup` hoặc `/connection` và khoá lại e2e 088/089.
- [x] 5. **Email trong UI sau khi lưu:** **mặc định không hiện (server không trả).** Phương án: hiện dạng che email (vd `m…@example.test`) — lộ một phần dữ liệu cá nhân trên màn hình.
- [x] 6. **Script chẩn đoán gọi `GET /rest/api/2/myself` bằng Basic:** **mặc định có** (trả lời "v2 còn dùng được trên Cloud không" của user; chỉ đọc, chỉ in tên khoá).

## Kế hoạch implement
(Mỗi bước một commit; ba lượt implementer: 1–4, 5–7, 8–9.)
1. **Domain:** `jira-cloud-auth.ts` (email, API token, mã/giải gói), `isCloudJiraVersion` + `serverInfoOf`/`jiraServerCheckOf` (`flavor`), `isJiraAccountId` + `cloudIdentityOf`, `connectionStateOf` (`flavor_changed`), `decideIdentityLink` (`relink`). Test AC-9.
2. **Port + vận chuyển dùng chung:** `JiraAuth`, `JiraCloudAuth`, `JiraFlavor` trong port; tách `send`/`readLimited` ra module chung **không đổi hành vi** (test adapter Server có sẵn phải xanh không sửa trước khi đi tiếp).
3. **Biến thể Cloud của adapter:** `cloud-jira-api.ts` (đường dẫn v3, Basic, `search/jql` + phân trang, tác giả `accountId`, `adfDocOf`), `HttpJiraGateway` chọn theo `JiraAuth`; fake hiểu `JiraCloudAuth` + `cloudUser`; contract ca Cloud. Test AC-11, phần fake của AC-12.
4. **Lưu trữ:** migration `0027`, repository đọc/ghi `flavor`, relink. Test AC-12 (lưu trữ).
5. **Application:** `SetJiraBaseUrl` + `readJiraFlavor`, `CheckJiraServer`, `SaveJiraToken` (input union, niêm phong `jira/cloud`), `JiraCredentials` (mở theo loại), `jiraLine` (`FLAVOR_SET`, hậu tố `flavor=cloud`). Test AC-10.
6. **Composition root + harness:** route `/jira/myself` `cloudUser`, `/jira/worklogs` `accountId`; `testing-harness.md`. Test AC-12 (harness).
7. **HTTP + kiến trúc:** `GET /jira-flavor`, `PUT /admin/jira` `flavor?`, `PUT /connection` union + `flavor_mismatch`/`invalid_email`; `api-route.test.ts`, `architecture.test.ts` (L17 D-13), test HTTP. Test AC-12.
8. **Web:** ô Loại Jira + chọn sẵn, form Cloud, copy theo loại (theo mục UI sau design). Test AC-13.
9. **Script + docs:** `scripts/jira-cloud-check/` + `package.json` (`jira-cloud-check`) + test AC-14; hướng dẫn tool (mục **Jira Cloud**: admin chọn loại, tạo API token ở trang "API tokens" của tài khoản Atlassian, dùng email tài khoản Atlassian, chạy `pnpm -s jira-cloud-check` và gửi kết quả, log một ngày nhỏ trước), `vision.md` (phạm vi thêm Cloud), ADR-0047 Accepted + dòng trỏ ở ADR-0044, UL, `worklog.md`, `docs/operations/README.md` (dòng log mới), `apps/app/src/CLAUDE.md` (dòng context worklog), `CLAUDE.md` gốc (mô tả tool: "Jira Server/DC hoặc Cloud").

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-15 | Analyst: spec draft, 15 AC (8 e2e + 7 unit), Cần UI có, 6 câu hỏi mở có mặc định (câu 2 lệch mặc định orchestrator: không thử v3 `serverInfo` để giữ test Server); migration `0027`; ADR-0047 nháp (Proposed); UL, `worklog.md`; roadmap thêm dòng 102. e2e đã khoá bị ảnh hưởng: đúng hai câu copy Cloud của 088 AC-12. Script chẩn đoán chỉ đọc `scripts/jira-cloud-check/` cho user chạy trên máy công ty |
| GATE 1 | 2026-12-15 | orchestrator duyệt theo quyền uỷ campaign worklog-usable (user 2026-12-15 gửi tài liệu "Add Jira Cloud support (REST v3)" và nhờ fix): chọn mặc định cả 6 câu hỏi mở. Nhận câu 2 lệch mặc định cũ (không thử v3 `serverInfo`): admin chọn tay loại Jira khi Kiểm tra không nhận ra Cloud, đúng yêu cầu "overridable by the admin" của user. 099 dời migration sang `0028`. |
| 2 Design | 2026-12-15 | Designer: canvas https://claude.ai/artifact/8gSeKNSLjdkN5QUXqwrcri (8 artboard: Main, AdminStates, Cloud, Reentry, Errors, Server, Narrow720, Dark); mục UI: ô Loại Jira dạng `fieldset` radio thẻ (chép dáng 071), form Cloud hai ô không điều khiển, biến thể copy Cloud của khối Kết nối, câu theo loại ở home/day/calendar/chat, bảng copy (chốt "Kết nối được Jira Cloud", "Loại Jira đã đổi"), testid theo D-12 + 6 testid mới, a11y; 10 điểm làm rõ (tone success cho kết quả Cloud, hai nhãn ô thay "Email và API token", ô Email cũng không điều khiển, chế độ thay nhập lại email, câu liên kết `relink`, kiểm chứng địa chỉ trang API tokens của Atlassian), 6 phần thêm ngoài AC; không đổi AC, không đổi API, không token mới. |
| GATE 2 | 2026-12-15 | orchestrator duyệt theo quyền uỷ campaign worklog-usable: canvas https://claude.ai/artifact/8gSeKNSLjdkN5QUXqwrcri, nhận cả 10 làm rõ của designer theo mặc định (kết quả Cloud là thành công; hai nhãn trường riêng; ô Email cũng không kiểm soát, xoá sau khi lưu; thay token phải nhập lại email; địa chỉ trang API token của Atlassian user xác nhận khi dùng lần đầu). |
| 3 Khoá hành vi | 2026-12-15 | e2e-writer: `e2e/specs/102-jira-cloud.spec.ts` 8 test (AC-1..AC-8); harness mở rộng `setJiraMyself` (cloudUser), tác giả worklog `{ accountId }`; `testing-harness.md`. Orchestrator khoá (GATE 3) và khoá lại hai câu copy Cloud của 088 AC-12. |
| 4 Implement | 2026-12-15 | Ba lượt implementer: 6c49147, 77d99b6, e1ba245, 2031d43 (domain, cổng, biến thể Cloud, migration 0027); 1b564d5, 6a83238, d2ef5ff (application, harness, HTTP); 8421706, 69cda40, 4701926 (web, script `jira-cloud-check`, docs). |
| 5 Verify | 2026-12-15 | Local: typecheck, 5944 unit test, e2e:lock:check, build xanh. CI 4701926: e2e 507 passed. |
| 6 Review | 2026-12-15 | Reviewer APPROVE, không must-fix; sửa 2 should-fix + 2 nit ở a3aacc6 (UoW bắt buộc, đọc địa chỉ + loại một lần, bỏ `detectedFlavorOf`, fake serverInfo theo domain). Chưa kiểm chứng trên site Cloud thật: user chạy `pnpm -s jira-cloud-check` rồi log một dòng nhỏ. |
