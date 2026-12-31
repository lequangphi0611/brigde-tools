# ADR-0044: Cổng Jira Server/DC cho worklog-assistant: ACL qua REST v2, tập endpoint cố định, khoá origin

- Trạng thái: Accepted (2026-12-11, implement 088); mục "Bổ sung 089" Accepted (2026-12-11, implement 089); mục "Bổ sung 090" Accepted (2026-12-11, implement 090); mục "Bổ sung 091" Accepted (2026-12-12, implement 091); mục "Bổ sung 092" Accepted (2026-12-12, implement 092); mục "Bổ sung 096" Accepted (2026-12-12, implement 096); mục "Bổ sung 113" Accepted (2026-12-16, implement 113)
- Jira Cloud (102): biến thể REST v3 + Basic email + API token của cùng cổng, Loại Jira là cài đặt của app: ADR-0047 (`docs/architecture/adr/0047-jira-cloud-variant.md`). ADR này vẫn là quyết định cho biến thể Server/DC.
- Ngày: 2026-12-11
- Liên quan: story 088 (`docs/features/088-worklog-tool-shell/spec.md`), 089 (`docs/features/089-jira-pat-identity-link/spec.md`), 090 (`docs/features/090-my-worklogs-by-day/spec.md`, đọc worklog), 091 (`docs/features/091-worklog-calendar-days-off/spec.md`, đọc theo kỳ lịch), 092 (`docs/features/092-worklog-short-day-reminders/spec.md`, đếm ngày thiếu cho lời nhắc), roadmap worklog-assistant mục "ADR cần viết" dòng 2, vision worklog-assistant mục 4, 5, 6.1 D1, 6.2 GZ1/GZ8, 10.5; ADR-0002 (port + fake), ADR-0028 (port dùng chung trong tool ở `tools/<tool>/shared/`), ADR-0043 (kernel bí mật, dùng từ 089), spec 064/068 (mẫu client HTTP có rào: khoá origin, không redirect, không retry)

## Bối cảnh
- Jira công ty là **Server/Data Center** nội bộ, có Personal Access Tokens (user tự xác nhận, nhật ký roadmap 2026-12-11). Spike đo GZ1/GZ3/GZ4/GZ10/GZ11 (085/086) đã bỏ/dời: hành vi chưa đo phải ghi "Cần kiểm chứng" ở story dùng nó.
- Jira là hệ ngoài mới; luật repo: port + fake trước, adapter thật sau, contract chung cho cả hai; không gọi Jira thật trong test; không đưa host nội bộ vào log.
- Từ 089, lời gọi mang PAT (toàn quyền Jira của chủ token). Lỗi cấu hình (chuyển hướng sang origin khác, thử lại vô hạn khi 401) có thể làm rò token hoặc khoá tài khoản Jira.
- L13 (`architecture.test.ts`): chỉ `contexts/ai-secrets/infrastructure/` được import `@app/ai-core/anthropic-api`; tool không dùng được client HTTP có rào của AI core.

## Các lựa chọn
1. **Client tự viết trên `fetch` của Node, REST v2, tập endpoint cố định.** Không dependency mới; kiểm soát được redirect, timeout, giới hạn thân, header.
2. Thư viện client Jira (npm). Nhiều endpoint không cần, khó bảo đảm "không redirect, không retry, không gửi token sang origin khác"; thêm dependency cho vài lời gọi.
3. Dùng lại client của AI core. Trái L13 và trộn hai hệ ngoài khác nhau.

## Quyết định
Chọn **1**.
- **Port** `JiraGateway` ở `apps/app/src/tools/worklog-assistant/shared/ports/` (dùng chung giữa các context của tool: `worklog`, sau này `logging-rules` kiểm mã ticket). Fake `FakeJiraGateway` ở `tools/worklog-assistant/test-harness/`; contract `shared/ports/testing/jira-gateway.contract.ts` chạy cho fake và adapter thật (adapter thật trỏ vào server `node:http` cục bộ). Chỉ `composition-root.ts` dựng adapter thật.
- **Adapter thật** `HttpJiraGateway` (`contexts/worklog/infrastructure/jira-http/`): `fetch`, `Accept: application/json`, `redirect: "manual"` (3xx là kết quả, không đi theo), không retry, timeout mỗi lời gọi, đọc thân có giới hạn, không cookie. Mọi URL dựng từ **địa chỉ Jira đã kiểm** (`parseJiraBaseUrl`) + đường dẫn cố định; không nhận URL tuyệt đối từ response.
- **Tập endpoint cố định** (thêm endpoint = sửa ADR này trong story đó):
  | Endpoint | Xác thực | Story | Dùng cho |
  |---|---|---|---|
  | `GET /rest/api/2/serverInfo` | không (088); 089 **không** gọi bằng PAT (xem "Bổ sung 089") | 088 | kiểm địa chỉ là Jira, phiên bản (PAT từ 8.14) |
  | `GET /rest/api/2/myself` | Bearer PAT | 089 (`whoAmI`) | định danh Jira của chủ token |
  | `GET` và `PUT /rest/api/2/issue/{key}/worklog/{id}` | Bearer PAT | 204 (`readWorklog`, `updateWorklogStarted`, xem "Bổ sung 204") | chuyển ngày một worklog của chính mình |
  | `DELETE /rest/api/2/issue/{key}/worklog/{id}` | Bearer PAT | 207 (`deleteWorklog`, xem "Bổ sung 207") | hoàn tác lần tự log |
  | `GET /rest/api/2/search` (JQL cố định do adapter dựng, `fields=summary`) và `GET /rest/api/2/issue/{key}/worklog` | Bearer PAT | 090 (`listWorklogs`, Proposed, xem "Bổ sung 090") | worklog của chính mình, tổng giờ ngày |
- **Kết quả là union có mã**, không ném cho ca dự kiến; không mang URL, host, thân response hay `message` lỗi. Lỗi mạng phân loại bằng bộ phân loại riêng của tool (`timeout`, `dns`, `refused`, `tls`, `network`).
- **Địa chỉ Jira**: một giá trị của app, admin đặt trên trang cài đặt của tool, lưu rõ ở `SettingStore` khoá `worklog.jiraBaseUrl` (không phải bí mật; không vào log). Nhận `https:` và `http:` (http có cảnh báo trên UI). Một Jira host cho mọi member (GZ8).
- **Log** tiền tố `[jira]`, chỉ mã/kết quả, không host, đường dẫn, phiên bản, token.

## Hệ quả
- **Mở (review 089):** địa chỉ `http:` vẫn được nhận (088), nên từ 089 PAT có thể đi không mã hoá; member chưa được cảnh báo. Chờ quyết định: chặn PAT khi `http:` hay cảnh báo trên form token.
- Không thêm dependency. Proxy HTTP không được hỗ trợ (Node `fetch` không tự đọc `HTTPS_PROXY`); CA nội bộ qua `NODE_EXTRA_CA_CERTS` như các lời gọi khác.
- `serverInfo` ẩn danh có thể bị admin Jira chặn (403) hoặc không trả phiên bản ở bản mới: `auth_required` là kết quả dự kiến; 089 không kiểm lại phiên bản bằng PAT mà dựa vào `myself` thành công (mục "Bổ sung 089"). **Cần kiểm chứng** trên Jira công ty (spec 088, Câu hỏi 9).
- **Chấp nhận rủi ro SSRF có giới hạn:** admin đặt được địa chỉ bất kỳ (kể cả loopback, link-local, host LAN), nên nút Kiểm tra dò được mạng nhìn từ máy chạy app (refused/timeout/dns/mã HTTP). Coi admin là người vận hành; giới hạn: chỉ admin, route `write` bắt JSON (chặn CSRF), đường dẫn cố định `…/rest/api/2/serverInfo`, chỉ GET, không theo chuyển hướng, kết quả chỉ là mã. Từ 089 khi gửi PAT, PAT chỉ đi tới đúng địa chỉ đã lưu, không theo chuyển hướng.
- Mỗi story thêm endpoint phải thêm phương thức port + ca fake + ca contract cùng lúc, và cập nhật bảng trên.

## Ghi nhận khi triển khai (088)
- Đúng quyết định: port `JiraGateway.checkServer(baseUrl)` ở `tools/worklog-assistant/shared/ports/jira-gateway.port.ts`; adapter `HttpJiraGateway` chỉ dựng ở `composition-root.ts`; fake `FakeJiraGateway` + contract chung chạy cho fake và adapter thật (server `node:http` cục bộ).
- Kiểu kết quả dùng chung trong tool (`JiraBaseUrl`, `JiraServerProbe`, `JIRA_UNREACHABLE_REASONS`) nằm ngay trong file port, không ở domain của `worklog`, vì `logging-rules` sau này cũng dùng; domain `worklog` giữ phần diễn giải (`jiraServerCheckOf`, `patSupportOf`, `isJiraVersion`, `versionNumbersOf`, ngưỡng PAT 8.14).
- `parseJiraBaseUrl` bỏ **mọi** dấu `/` ở cuối đường dẫn (giữ context path như `/jira`); chỉ nhận `http:`/`https:`, từ chối user/password, query, fragment và đường dẫn có đoạn `rest`.
- Adapter: timeout 10 giây (`AbortSignal.timeout` gộp với signal của lời gọi), đọc thân tối đa 64 KiB (vượt → `not_jira`), `redirect: "manual"`, `credentials: "omit"`, không cookie, không `Authorization`, không retry. Kết quả không mang URL, host, thân hay `message`.
- Bộ phân loại lỗi mạng riêng của tool (`infrastructure/jira-http/jira-network-error.ts`). Ca `tls` chỉ được test qua `fetch` tiêm vào (contract với server cục bộ không dựng TLS); `timeout`, `refused`, `dns` có ca thật hoặc tiêm.
- Người thao tác ở dòng `[jira] URL_SET by=<id>` lấy qua `currentUserId(c)` mới ở `apps/app/src/server/viewer.ts`, `server/app.ts` truyền vào `registerWorklogAssistantApi` (tool không import `server/viewer.ts`).
- Luật import của tool là L17 trong `apps/app/src/architecture.test.ts` (không import translator, `contexts/` gốc, `test-harness/` gốc, `@app/ai-core`, `@anthropic-ai/sdk`; `JiraGateway` chỉ khai ở `shared/ports/`; `HttpJiraGateway` chỉ ở composition root).
- Web: tool `scope: "none"` được chọn trong `Selection` của khu Quản trị bằng giá trị `true` (thân `{ tool }` không `projects`); người chỉ thấy tool này mở `/` được chuyển tới `/worklog-assistant` (`landingGuard` trong guard gốc).
- Chưa kiểm trên Jira công ty: `serverInfo` ẩn danh có bị chặn hay không (`auth_required`), CA nội bộ qua `NODE_EXTRA_CA_CERTS`.

## Bổ sung 089 (Accepted)
Nguồn: spec 089 (D-2, D-3, D-5, D-7, D-8). Thay mục "Để mở (089 bổ sung)" cũ.

**Bối cảnh thêm.** Từ 089, lời gọi mang PAT (toàn quyền Jira của chủ token). Spike 085 đã bỏ nên các trường `myself` (GZ11) và mã trả cho PAT hết hạn chưa đo. 088 cho admin đổi địa chỉ Jira bất kỳ lúc nào: nếu PAT đã lưu đi theo địa chỉ mới, PAT có thể tới một máy khác.

**Quyết định.**
1. **`whoAmI`**: `GET <địa chỉ>/rest/api/2/myself` với `Authorization: Bearer <PAT>`, cùng rào của `checkServer` (`redirect: "manual"`, `credentials: "omit"`, không cookie, không retry, timeout 10 giây, thân ≤ 64 KiB). Kết quả union có mã: `ok { identity: { key, name, displayName \| null } }` / `unauthorized` (401) / `forbidden` (403) / `redirect` / `http` / `not_jira` / `unreachable`. Kết quả và lỗi không chứa token, URL, host, thân, `message`. Contract kiểm: chuyển hướng sang origin khác không làm Authorization rời origin.
2. **Không gọi `serverInfo` bằng PAT.** `myself` thành công đủ chứng minh PAT dùng được; bỏ dòng dự kiến của 088.
3. **PAT gắn với địa chỉ lúc lưu.** PAT chỉ được gửi tới địa chỉ đã lưu cùng PAT, và chỉ khi địa chỉ đó bằng địa chỉ hiện tại (chuỗi đã chuẩn hoá). Admin đổi địa chỉ → mọi PAT "cần nhập lại" (`url_changed`), không tự gửi tới địa chỉ mới.
4. **401 → cần nhập lại, không retry.** 401 khi dùng PAT đánh dấu PAT `jira_rejected`; PAT đã đánh dấu không được gửi lại tới Jira cho tới lần lưu kế tiếp. Lỗi khác (403, 3xx, 5xx, mạng) không đổi trạng thái và không tự thử lại. Mọi lời gọi bằng PAT lấy PAT qua dịch vụ `JiraCredentials` của context Worklog (lối duy nhất), báo 401 qua `reportUnauthorized`.
5. **Liên kết định danh một-một theo `key`.** Lần lưu đầu (sau `myself` thành công) gắn tài khoản app với `key` Jira; `UNIQUE` cả hai chiều; token có `key` khác liên kết → từ chối (`identity_mismatch`); `key` đã thuộc tài khoản app khác → từ chối (`identity_linked_elsewhere`). Xoá PAT và mất khoá chủ giữ liên kết; chỉ admin gỡ liên kết (gỡ xoá luôn PAT). `myself` bằng PAT đã lưu trả `key` khác → PAT "cần nhập lại" (`identity_changed`). 096 kiểm lại `myself` trước mỗi lô ghi.
6. **Lưu PAT** qua kernel `SecretCipher` (ADR-0043), loại `jira` / `pat`, chủ thể `user:<id>` (AAD `bt-jira:v1:pat:user:<id>`), bảng riêng của Worklog (migration `0020`). Không lưu PAT nào chưa được `myself` xác nhận (Jira không trả lời được → không lưu).
7. **Trình duyệt:** chỉ gửi PAT một lần trong thân request lưu; không response nào trả token, `key`, `name` hay địa chỉ Jira cho người dùng thường; chỉ `displayName` được hiện cho chính chủ và admin. Log `[jira]` chỉ mã (`PAT_SAVED`, `PAT_SAVE_REFUSED`, `PAT_DELETED`, `PAT_CHECK`, `PAT_NEEDS_REENTRY`, `LINK_REMOVED`).

**Hệ quả.**
- Đổi địa chỉ Jira (kể cả http → https cùng máy) bắt mọi người nhập lại token: chấp nhận, đổi lấy việc PAT không bao giờ rời tới máy chưa được người dùng xác nhận.
- Lần lưu đầu là lúc một người có thể gắn nhầm danh tính bằng token của người khác; giảm nhẹ bằng hiện `displayName` sau khi kết nối, thông báo "đã liên kết với tài khoản app khác" cho người thật, và danh sách gỡ liên kết của admin.
- **Cần kiểm chứng** trên Jira công ty: `myself` bằng PAT có `key`/`name`/`displayName`; `key` không đổi khi đổi username; PAT hết hạn/thu hồi trả 401 (không phải 403); PAT sai có làm tăng đếm đăng nhập sai/CAPTCHA không.

## Ghi nhận khi triển khai (089)
- Đúng quyết định: `JiraGateway.whoAmI(baseUrl, token, opts)` thêm vào `tools/worklog-assistant/shared/ports/jira-gateway.port.ts` cùng kiểu `JiraPat`, `JiraIdentity`, `JiraWhoAmI`; `HttpJiraGateway.whoAmI` dùng chung khung của `checkServer` và chỉ lời gọi này gửi `Authorization: Bearer` + `Accept: application/json`; contract chạy cho fake và adapter thật, có ca 302 sang origin khác (origin kia không nhận request nào). Fake: bảng token → phản hồi, token lạ → `unauthorized`, đếm `myselfCalls` riêng (`calls` giữ nghĩa 088).
- Định danh: `key`/`name` rỗng, quá 255 ký tự hoặc có ký tự điều khiển → `not_jira`; `displayName` vắng, rỗng, sai dạng hoặc có ký tự điều khiển → `null`.
- Lưu trữ: migration `0020-worklog-jira-connection.sql` (bảng `worklog_jira_link`, `worklog_jira_pat`, không khoá ngoại sang Identity); repository `SqliteJiraConnectionRepository`. Quyết định liên kết chạy trước khi niêm phong (từ chối sớm không tạo khoá chủ) và chạy lại trong transaction; `UNIQUE(jira_key)` vi phạm lúc ghi (hai người lưu cùng lúc) → `identity_linked_elsewhere`, không để lại PAT.
- `JiraCredentials.forUser` trả thêm `userId` và `patRef` (dạng niêm phong đã đọc); `reportUnauthorized(credential)` và `reportIdentity(credential, identity)` nhận credential thay vì `userId` (spec D-7 ghi `userId`): đánh dấu chỉ áp khi `sealed_token` còn khớp và chưa bị đánh dấu, nên PAT được thay giữa lúc đang gọi Jira không bị đánh dấu nhầm; đánh dấu không đổi `updatedAt`.
- Log: `PAT_SAVE_REFUSED`/`PAT_CHECK` với `redirect` có thêm `status=<3xx>` (response vẫn bỏ mã redirect như 088). Không có dòng `[jira]` khi kernel tạo khoá chủ lần đầu.
- `DELETE /api/worklog-assistant/connection` khi địa chỉ Jira chưa đặt vẫn xoá PAT rồi trả `409 jira_url_not_set`.
- `AppAccountNames` (tên tài khoản app cho danh sách liên kết) cài ở `composition-root.ts` bằng `ListAccounts` của Identity, cả hai nhánh; `SecretCipher` là `Deps.secrets.cipher` dùng chung, nên harness `POST /__test__/ai-secrets/master-key` làm mất khoá cho cả PAT.
- L17 mở rộng (`apps/app/src/architecture.test.ts`): code không phải test của tool không import `shared/infrastructure/secrets`; `JiraConnectionRepository`, `AppAccountNames` chỉ khai ở application Worklog, repository chỉ cài bởi `SqliteJiraConnectionRepository`; chỉ `jira-credentials.ts` gọi `cipher.open`; `.whoAmI(` trong application chỉ ở `jira-connection.ts` (token vừa dán) và `check-jira-connection.ts` (PAT đã lưu, qua `JiraCredentials.forUser`).
- Web: token chỉ nằm trong state của ô nhập và thân `PUT`, không vào URL, query key, biến mutation (hook đọc qua ref lúc gửi), log hay `localStorage`; ô `type="password"`, `autocomplete="off"`, `spellcheck="false"`, xoá sau khi lưu thành công, giữ giá trị khi lưu thất bại.
- Chưa kiểm trên Jira công ty: các mục "Cần kiểm chứng" của "Bổ sung 089".

## Bổ sung 090 (Accepted)
Nguồn: spec 090 (`docs/features/090-my-worklogs-by-day/spec.md`, D-1 … D-10). Thay cho ADR riêng "Đọc worklog và ranh giới ngày" (roadmap, "ADR cần viết" mục 3).

**Bối cảnh thêm.** Spike 085 đã bỏ: GZ3 (cách và chi phí đọc worklog của mình theo ngày) và GZ4 (ngày của worklog theo múi giờ nào) chưa đo; user sẽ đối chiếu tổng ngày với Jira vài ngày sau deploy. Ticket "chỉ để log work" (kiểu B) có thể chứa hàng nghìn worklog của cả team, mỗi worklog ~1–2 KB JSON: giới hạn thân 64 KiB của `checkServer`/`whoAmI` không đủ. Tổng giờ sai là rủi ro lớn nhất của tool (R3).

**Các lựa chọn.**
1. **JQL `worklogAuthor = currentUser()` + `worklogDate` trong cửa sổ nới ±1 ngày → worklog từng ticket → lọc bằng code** theo tác giả và thời điểm `started`. Đúng với mọi múi giờ hồ sơ Jira và với cả khi hai điều kiện JQL khớp hai worklog khác nhau; số request tăng theo số ticket.
2. JQL đúng khoảng ngày rồi tin JQL. Ít request hơn nhưng phụ thuộc hành vi chưa đo (múi giờ của `worklogDate`, hai điều kiện có áp trên cùng worklog không): sai lặng lẽ ở ranh giới nửa đêm.
3. `GET /rest/api/2/worklog/updated` + `worklog/list`. Lọc theo thời điểm sửa, không theo `started`: log bù ngày cũ không chặn được khoảng; phải quét rộng.
4. Cache cục bộ worklog. Chưa có số đo để biện minh; lệch ngay khi người dùng log tay trên Jira.

**Quyết định.** Chọn **1**, không cache.
1. **`listWorklogs(baseUrl, token, window, opts)`**: (a) đúng một `GET /rest/api/2/search?jql=…&fields=summary&startAt=0&maxResults=50`; `total > 50` → `too_many_issues`; (b) tuần tự cho từng ticket ứng viên `GET /rest/api/2/issue/{key}/worklog?startAt=<s>&maxResults=1000`, kiểm `startAt` trả về bằng `startAt` gửi đi, tối đa 5 trang mỗi ticket; Jira trả hết một lần thì một trang là đủ. Cùng rào của mục Quyết định (Bearer, `redirect: "manual"`, `credentials: "omit"`, không cookie, không retry, khoá origin, URL từ địa chỉ đã kiểm + đường dẫn cố định; khoá ticket qua `isJiraIssueKey` trước khi vào đường dẫn).
2. **Giới hạn theo endpoint:** thân search ≤ 1 MiB, trang worklog ≤ 8 MiB (vượt → `too_large`); `serverInfo`/`myself` giữ 64 KiB. Mỗi request ≤ 10 giây; cả lần đọc ≤ 30 giây (`opts.timeoutMs` là hạn tổng của `listWorklogs`). Chỉ giữ `id`, khoá + summary ticket, `author.key`/`name`, `started`, `timeSpentSeconds`; bỏ comment, email, avatar, `self`.
3. **Không kết quả một phần:** bất kỳ request nào lỗi, vượt giới hạn hoặc phân trang không như mong đợi (`incomplete`) → cả lần đọc lỗi có mã; 401 ở bất kỳ request nào → `unauthorized` → `JiraCredentials.reportUnauthorized` (luật "Bổ sung 089" mục 4).
4. **Ranh giới ngày:** giờ VN cố định UTC+7; worklog thuộc ngày VN của `started` (thời điểm có offset, phân tích bằng `parseJiraDateTime`), cả thời lượng thuộc ngày bắt đầu; "hôm nay" là ngày VN của đồng hồ server. Không dùng múi giờ tiến trình, trình duyệt hay hồ sơ Jira.
5. **Tác giả:** so `author.key` với `jiraKey` của liên kết (dự phòng `author.name` = `jiraName` khi Jira không trả `key`); worklog của người khác không rời server. Không gọi `myself` khi đọc.
6. **Link Jira:** response đọc worklog (chỉ của chính người đã kết nối) có `issueUrl = <địa chỉ>/browse/<KEY>`. Sửa một phần "Bổ sung 089" mục 7: địa chỉ Jira nay tới trình duyệt của người dùng thường **chỉ** qua link này; các API khác giữ nguyên.
7. **Log:** `[jira] WORKLOG_READ by=<id> days=<n> result=<kind>[ status][ cause] requests=<n> ms=<n>[ issues worklogs mine]`, chỉ số đếm (thay số đo GZ3 sau deploy).

**Hệ quả.**
- Một ngày thường tốn 1 + số ticket ứng viên request (cửa sổ 3 ngày làm tăng nhẹ số ticket). Trường hợp xấu nhất 251 request, bị hạn 30 giây chặn. Ticket có > 5000 worklog hoặc trang > 8 MiB không đọc được (lỗi rõ, không tổng sai).
- Mọi số giới hạn là ước lượng, chỉnh khi có dòng `WORKLOG_READ` thật.
- **Cần kiểm chứng** trên Jira công ty: JQL `worklogAuthor = currentUser()` + `worklogDate` chạy với PAT; múi giờ của `worklogDate`; `issue/{key}/worklog` có tôn trọng `startAt`/`maxResults`; worklog có `author.key`; độ trễ chỉ mục sau khi log tay; mẫu khoá dự án; Jira có bật giới hạn tốc độ (429).
- Mục mở về PAT qua địa chỉ `http:` (review 089) không đổi: lời đọc gửi PAT tới đúng địa chỉ đã gắn như `whoAmI`.

## Ghi nhận khi triển khai (090)
- Đúng quyết định: `JiraGateway.listWorklogs` cùng kiểu `JqlDate`, `JiraWorklog`, `JiraWorklogRead` và hằng `JIRA_WORKLOG_MAX_ISSUES` (50), `JIRA_WORKLOG_PAGE_SIZE` (1000), `JIRA_WORKLOG_MAX_PAGES` (5) ở `tools/worklog-assistant/shared/ports/jira-gateway.port.ts`; contract `runJiraWorklogsContract` chạy cho `FakeJiraGateway` và `HttpJiraGateway` (trỏ vào server `node:http` cục bộ). Trần request mỗi lần đọc: 1 search + tối đa 50 ticket × 5 trang = 251; hết hạn tổng giữa hai request thì không gửi thêm.
- Hằng thân: `JIRA_MAX_BODY_BYTES` (64 KiB) giữ cho `serverInfo`/`myself`; thêm `JIRA_SEARCH_MAX_BODY_BYTES` (1 MiB), `JIRA_WORKLOG_MAX_BODY_BYTES` (8 MiB), `JIRA_WORKLOG_REQUEST_TIMEOUT_MS` (10 giây mỗi request, adapter); hạn tổng `JIRA_WORKLOG_READ_TIMEOUT_MS` (30 giây) do use case truyền qua `opts.timeoutMs`, gộp với `signal` của request HTTP. Tuỳ chọn chỉ cho test `worklogRequestTimeoutMs`.
- Domain thêm ngoài D-1: `vnDateRangeOf(from, to, today)` (kiểm from ≤ to ≤ hôm nay, ≤ 31 ngày), `vnDatesOf`, `vnDaysBetween`, `VN_DATE_MIN`, `MAX_VN_RANGE_DAYS`; `domain/jira-worklog.ts` (`jiraWorklogOf`, `jiraIssueSummaryOf`) dùng chung cho adapter và fake để hai bên phân tích worklog giống hệt; `isJiraTextField` (trước là hàm riêng của `jira-identity.ts`) dùng lại cho `author.key`/`name`.
- `jiraBrowseUrlOf` ném `TypeError` với khoá không hợp lệ, `HttpJiraGateway.listWorklogs` ném `TypeError` nếu cửa sổ không phải `YYYY-MM-DD` (khoá và cửa sổ đều đã kiểm ở thượng nguồn: đây là lỗi lập trình, không phải phản hồi của Jira).
- Fake: số request của kịch bản `limit` (`too_many_worklogs` → 6, `incomplete` → 2, còn lại 1) chỉ thấy ở `requests=` của dòng log; token không có phản hồi `myself` dạng `user` → `unauthorized` với `requests: 1`.
- Use case: `ReadMyWorklogsDeps.elapsedMs?` (nguồn ms đơn điệu cho `ms=`, mặc định `performance.now`) để test có dòng log ổn định; gateway ném lỗi (lỗi nối dây) → `unreachable`/`network` với `requests=0`, bỏ message (có thể chứa token/host). 401 in `PAT_NEEDS_REENTRY` trước rồi mới `WORKLOG_READ result=unauthorized`.
- HTTP: `GET /api/worklog-assistant/worklogs` chỉ nhận một `date` (key lạ hoặc lặp, kể cả `userId` → `400 invalid_input`); `?date=` rỗng → `invalid_date`; `422` không mang `today` (thanh ngày ở web tính từ `?date=` khi lỗi); `redirect` trong DTO không mang mã (dòng log có). L17 mở rộng: `.listWorklogs(` trong application chỉ ở `read-my-worklogs.ts`, với PAT qua `JiraCredentials.forUser`.
- Web: không dùng đồng hồ hay múi giờ của trình duyệt (nhãn ngày, ngày trước/sau tính bằng số học UTC trên chuỗi `YYYY-MM-DD` của server). Đọc đúng một lần mỗi lần mở trang, đổi ngày, Làm mới, Thử lại: query của trang **tắt** (`enabled: false`, `gcTime: 0`) và đọc bằng `refetch`, vì luồng đẩy 052 tải lại mọi query đang bật khi mở hoặc nối lại luồng (mỗi lần tải lại là một lần gọi Jira); không đọc khi focus/reconnect. Mục nav "Worklog theo ngày" đứng đầu nhóm nhưng trang mặc định của `/` vẫn là Kết nối Jira (`ToolDefinition.landing`).
- Review 090: mỗi ticket adapter giữ tập id worklog; id trùng (trong hay giữa các trang: Jira bỏ qua `startAt` mà không trả `startAt`), `total` đổi giữa các trang, hay các trang cộng lại vượt `total` → `incomplete`; một trang có nhiều worklog hơn chính `total` của nó (kể cả `total` 0) → `not_jira`, như search `issues` > `total`. `author.key` có mặt mà sai dạng → không rơi về so `name` (không phải của mình).
- Chưa kiểm trên Jira công ty: các mục "Cần kiểm chứng" của "Bổ sung 090" (đối chiếu tổng ít nhất 5 ngày, câu hỏi 16 của spec 090).

## Bổ sung 091 (Accepted)
Nguồn: spec 091 (`docs/features/091-worklog-calendar-days-off/spec.md`, D-2, D-4, D-8). Không đổi port `JiraGateway`, endpoint hay giới hạn của "Bổ sung 090".

**Bối cảnh thêm.** Lịch tháng đọc cửa sổ JQL tới 33 ngày (31 ngày ± 1): người log trên nhiều ticket có thể vượt 50 ticket ứng viên hoặc sát hạn 30 giây. GZ3 vẫn chưa đo.

**Quyết định.**
1. **Một kỳ hiển thị = một lần đọc:** mỗi lần mở, đổi kỳ (tháng hoặc tuần), Làm mới, Thử lại gọi đúng một `ReadMyWorklogs.range(from, min(to, hôm nay))`, tức một `listWorklogs`. Kỳ toàn tương lai không gọi Jira (chỉ kiểm trạng thái kết nối qua `JiraCredentials.forUser`).
2. **Không** đọc tháng thành nhiều tuần ở server, **không** phân trang search, **không** cache, **không** nâng trần 50 ticket; không kết quả một phần (như 090).
3. **Tháng quá lớn:** `too_many_issues` hoặc `unreachable timeout` ở chế độ tháng → lỗi có mã như 090, web thêm đường thoát **"Xem theo tuần"** (cửa sổ tuần tối đa 9 ngày).
4. **Ngày nghỉ** là dữ liệu cục bộ theo người (bảng `worklog_day_off`), không đọc hay ghi Jira.
5. **Log:** không dòng mới; `[jira] WORKLOG_READ … days=<n>` của 090 phân biệt tháng (28–31) và tuần (≤ 7).

**Hệ quả.**
- Đọc tháng tốn tối đa như một lần đọc 090 (251 request, 30 giây); người log nhiều ticket có thể chỉ xem được theo tuần.
- **Cần kiểm chứng** sau deploy (spec 091, Câu hỏi 15): `result`, `requests`, `ms`, `issues` của `WORKLOG_READ days=28..31` và `days=7`. `too_many_issues` hay `ms` > ~10 000 thường xuyên ở chế độ tháng → story riêng (cache tổng ngày hoặc đọc theo tuần), `/roadmap replan` trước 092.

## Ghi nhận khi triển khai (091)
- Đúng quyết định: `ReadWorklogCalendar` (`tools/worklog-assistant/contexts/worklog/application/read-worklog-calendar.ts`) gọi đúng một `ReadMyWorklogs.range(from, min(to, hôm nay))` mỗi kỳ; kỳ toàn tương lai chỉ gọi `JiraCredentials.forUser` (cùng ba lỗi 409, không request Jira, không dòng log). Port `JiraGateway`, endpoint và giới hạn của "Bổ sung 090" không đổi. L17 thêm: `ReadWorklogCalendar` không import cổng Jira, không đụng token/cipher, chỉ đọc qua `readMyWorklogs.range(`; `DayOffRepository` chỉ khai ở application của Worklog, chỉ `SqliteDayOffRepository` cài, chỉ composition root dựng.
- Domain (`domain/worklog-calendar.ts`, `domain/day-off.ts`) thêm ngoài D-1: `calendarMaxDateOf(today)` (hôm nay + `CALENDAR_MAX_AHEAD_DAYS` = 366), `monthOf`, `parseCalendarMonth`, `readableRangeOf` (phần đọc được của kỳ, `null` khi toàn tương lai), `dayOffDecisionOf` (ngày hợp lệ, ≤ maxDate, T2–T6). Ngưỡng ngày thiếu `SHORT_DAY_THRESHOLD_SECONDS` = 25 200.
- HTTP: `invalid_date` từ `range` (chỉ khi đồng hồ lùi giữa hai lần lấy "hôm nay") trả `400 invalid_period` kèm `today`/`maxDate` mới; `422 jira_read_failed` của lịch mang thêm `today`/`maxDate` (khác 090) để thanh kỳ ở web dựng được kỳ "Tháng này/Tuần này" khi URL không có tham số và để đường thoát "Xem theo tuần" trỏ tới tuần `min(cuối kỳ, hôm nay)`.
- `bodyOptional` (`server/api-route.ts`): `PUT`/`DELETE /api/worklog-assistant/days-off/:date` không cần thân, nên route khai `bodyOptional: true`; request **không thân** qua mà không cần `Content-Type`, request **có thân** vẫn phải `application/json` (415 nếu không). Chỉ cho phép trên PUT/DELETE (khai trên method khác ném lúc dựng app). Vẫn an toàn CSRF: form HTML chỉ gửi được GET/POST, còn `fetch` cross-origin với PUT/DELETE luôn qua preflight CORS mà server không trả header CORS cho (cùng cookie `SameSite=Lax`, 029); kiểm tra phiên và `self` của guard không đổi. Web vẫn gửi thân `{}` kèm `Content-Type: application/json`.
- Log: không dòng mới. `days=` của `WORKLOG_READ` là số ngày đã đọc (`[from, min(to, hôm nay)]`), nên tháng đã qua là 28–31 nhưng tháng hiện tại là số ngày từ mùng 1 tới hôm nay (đầu tháng cũng có thể ≤ 7, trùng với tuần); cách đọc ghi ở `docs/operations/README.md`. Ghi/xoá ngày nghỉ không in log.
- Web: như 090, query lịch **tắt** (`enabled: false`, `gcTime: 0`) và đọc bằng `refetch` mỗi khi đổi kỳ, nên luồng đẩy 052 và focus/reconnect không gây thêm lần đọc Jira. Sau khi bấm Nghỉ/Bỏ nghỉ, web **vá cache** bằng `setQueryData` (áp lại luật "nghỉ thắng mọi trạng thái trừ T7/CN" trên `baseStatus` server trả) thay vì `invalidateQueries`, vì làm mới sẽ là một lần đọc tháng từ Jira (D-3). Không thêm mục nav: mục "Worklog theo ngày" sáng cả ở `/worklog-assistant/calendar` (`activeOn`); trang ngày có link "Xem lịch".
- Chưa kiểm trên Jira công ty: các mục "Cần kiểm chứng" của "Bổ sung 091" (spec 091, câu hỏi 15).

## Bổ sung 092 (Accepted)
Nguồn: spec 092 (`docs/features/092-worklog-short-day-reminders/spec.md`, D-1, D-3, D-4, D-9, D-11). Không đổi port `JiraGateway`, endpoint hay giới hạn của "Bổ sung 090"; trang ngày và lịch vẫn đọc Jira mỗi lần (không cache).

**Bối cảnh thêm.** Badge nhắc nằm trên mọi trang, mọi tab, và đếm ngày thiếu trong `[max(ngày liên kết, ngày 1 tháng trước), hôm qua]` (roadmap GATE 3): tới ~61 ngày lịch, tức **hai** `ReadMyWorklogs.range` (mỗi lần tới 251 request, 30 giây). Luồng 052 tải lại mọi query đang bật mỗi lần nối lại, poll dự phòng 30–60 giây. GZ3 chưa đo.

**Các lựa chọn.**
1. **Mỗi tab tự đọc Jira** qua một `GET` đọc thẳng Jira (query tắt + đọc khi mở trang, hoặc poll chậm). Không trạng thái ở server, nhưng chi phí nhân theo số tab × số lần tải × số lần nối lại; người hay mở nhiều tab dội Jira công ty.
2. **Server giữ bản đếm theo người trong bộ nhớ**, làm mới lười khi có tab hỏi mà bản đếm cũ, một lần chạy chung cho mọi tab, chạy nền, báo xong qua 052; tab chỉ đọc bộ nhớ. Trần chi phí theo người, không theo tab; độ trễ tối đa bằng hạn.
3. Server đọc Jira theo lịch nền cho mọi người đã kết nối. Đọc cả khi không ai mở app; tốn nhất.
4. Lưu tổng ngày bền vững (bảng) làm cache cho cả lịch và trang ngày. Trái 090/091 (Jira là nguồn sự thật mỗi lần xem); lệch khi log tay.

**Quyết định.** Chọn **2**.
1. **Bản đếm** (`ShortDayTracker`, application Worklog) chỉ giữ tổng giây theo ngày của cửa sổ (không worklog, khoá ticket, summary), trong bộ nhớ tiến trình; mất khi khởi động lại. Còn tươi khi cùng ngày VN, cùng `patRef`, cùng ngày đầu cửa sổ và tuổi < **30 phút** (`SHORT_DAY_COUNT_TTL_MS`); lỗi đọc cũng giữ 30 phút.
2. **Làm mới:** chỉ khi một request `GET /api/worklog-assistant/reminder` thấy bản đếm cũ; tối đa một lần chạy mỗi người; đọc tuần tự tối đa hai khoảng theo tháng bằng `ReadMyWorklogs.range` (giới hạn và hạn 30 giây của 090 mỗi khoảng; không gắn `signal` của request); khoảng nào lỗi thì không đếm (không kết quả một phần); 401 qua `reportUnauthorized` như 090. Xong → `ChangeSignals.signal(["worklog-assistant.reminder"], { userId })`. `GET /reminder` không bao giờ chờ Jira.
3. **Vá:** mỗi lần `ReadMyWorklogs` đọc thành công (trang ngày, lịch) ghi đè tổng các ngày đó vào bản đếm cùng ngày VN và cùng `patRef` (không gọi thêm Jira, không kéo dài hạn). Ngày nghỉ đọc mới từ DB mỗi lần hỏi.
4. **Bản đếm không bao giờ là nguồn** cho trang ngày, lịch hay bất kỳ tổng giờ nào hiển thị ngoài số ngày thiếu của lời nhắc.
5. **Công tắc tự đếm** nhận ở constructor: nhánh thật luôn bật; nhánh fake do harness điều khiển, tắt sau mỗi `/reset` (e2e đã khoá của 090/091 đếm chính xác số lần đọc Jira).
6. **Log:** dòng mới `[jira] REMINDER_COUNT by=<id> result=<ok|empty|kind> reads=<0..2> ms=<n>[ days=<n>]` mỗi lần làm mới; không số ngày thiếu, ngày, khoá ticket, token, host. Các lần đọc bên trong vẫn sinh `WORKLOG_READ`.

**Hệ quả.**
- Trần: tối đa 2 lần đọc Jira (≤ 502 request) mỗi người mỗi 30 phút trong cùng ngày VN, chỉ khi người đó có ít nhất một tab mở; không phụ thuộc số tab; không đọc khi không ai mở app. Thêm một lần làm mới khi sang ngày VN mới hoặc thay PAT.
- Badge có thể trễ tới 30 phút sau khi log tay trên Jira nếu người dùng không mở trang ngày/lịch; trong lúc làm mới vẫn hiện số cũ.
- Người vượt 50 ticket ứng viên trong một tháng không có badge (không đường thoát theo tuần như lịch).
- Trạng thái trong bộ nhớ chỉ đúng với một tiến trình app (đúng với khoá một phiên bản chạy hiện có).
- **Cần kiểm chứng** sau deploy (spec 092, Câu hỏi 15): `result`, `reads`, `ms`, `days` của `REMINDER_COUNT`; badge khớp số "ngày thiếu" của lịch hai tháng. `too_many_issues` hay `ms` > ~20 000 thường xuyên → `/roadmap replan`.

## Ghi nhận khi triển khai (092)
- Đúng quyết định: `ShortDayTracker` (`tools/worklog-assistant/contexts/worklog/application/short-day-tracker.ts`) đọc Jira chỉ qua `readMyWorklogs.range(` (L17), tuần tự tối đa hai khoảng; `ReadWorklogReminder`/`SetReminderTimes` (`application/worklog-reminder.ts`) không bao giờ chờ Jira. Port `JiraGateway` không đổi. `ReadMyWorklogs` thêm phụ thuộc tuỳ chọn `onDayTotals(credential, today, days)` (gọi sau lần đọc `day`/`range` thành công, không bao giờ làm hỏng lần đọc); `JiraCredentials.forUser` trả thêm `link.linkedAt`. Bảng `worklog_reminder_time` (migration `0022-worklog-reminder-time.sql`), port `ReminderTimeRepository` (L17: chỉ khai ở application của Worklog, chỉ `SqliteReminderTimeRepository` cài, chỉ composition root dựng).
- Cửa sổ rỗng (liên kết hôm nay) vẫn tính **một lần làm mới đã xong** không gọi Jira, ghi `REMINDER_COUNT result=empty reads=0` và tăng `refreshes` của harness (sửa D-3 ở GATE 3 cho khớp AC-2 và D-9); lần `GET` đầu đã trả `ok` với 0.
- Lần làm mới bị bỏ (credential đổi, hoặc đồng hồ lùi trong lúc chạy): không ghi bản đếm (bản cũ giữ nguyên; `statusOf` tự lọc theo hôm nay/PAT/cửa sổ), không dòng `REMINDER_COUNT`; vẫn tính vào `refreshes` nhưng **không** phát tín hiệu (sửa sau CI e2e đầu tiên): tín hiệu làm mọi tab đọc lại ngay, lần đọc đó lại khởi động làm mới, nên một lần làm mới cứ bị bỏ sẽ thành vòng lặp. Thay đổi làm nó bị bỏ (đổi/xoá kết nối qua route `self`, harness đổi đồng hồ) tự phát tín hiệu; còn lại tab đọc lại ở lần poll 60 giây. Lỗi bất ngờ trong lần làm mới → `error` với `kind: "unreachable"`, không ném ra ngoài.
- `PUT /reminder/times`: phần tử không phải chuỗi trả `400 invalid_time` kèm vị trí (D-6 gõ `times` là `string[]`, AC-13 liệt kê lỗi theo phần tử); chỉ hình dạng ngoài sai (khoá lạ, `times` không phải mảng, JSON hỏng) mới là `invalid_input`. Thứ tự kiểm: sai dạng → trùng → quá 5. Lưu lỗi thì danh sách giữ nguyên.
- Chủ đề `worklog-assistant.reminder` đăng ký ở `createPushHub`; mọi route `self`/`write` 2xx của tool phát chủ đề này tới người gọi, gồm cả `PUT /connection` và `PUT`/`DELETE /days-off/:date` của 091 (badge mọi tab của người đó cập nhật; query lịch vẫn tắt nên không đọc lại Jira). Web (`features/reminder/`): query nhắc bật, tải lại theo chủ đề, focus, nối lại luồng và poll 60 giây kể cả khi tab ẩn; endpoint chỉ đọc bộ nhớ nên các lần tải lại đó không làm server đọc thêm Jira. Lịch 091 invalidate query nhắc sau khi lưu Nghỉ/Bỏ nghỉ.
- Harness (nhánh fake): `POST`/`GET /__test__/worklog-assistant/reminder` (`autoRefresh`, `refreshes`); `/reset` tắt tự đếm, gọi `forgetAll()` (lần đang chạy dở bỏ kết quả) và làm rỗng `worklog_reminder_time`. Test app-level "reset trong lúc đang làm mới" bỏ vì fake trong tiến trình xong quá nhanh để xen vào; unit `ShortDayTracker.forgetAll` khoá hành vi đó.
- e2e 092 chưa chạy ở môi trường implement (không có trình duyệt); lần chạy thật đầu tiên là CI. Chưa kiểm trên Jira công ty: các mục "Cần kiểm chứng" ở trên (spec 092, Câu hỏi 15).

## Bổ sung 096 (Accepted, spec `docs/features/096-log-batch/spec.md`)
**Bối cảnh thêm.** 096 là lời gọi **ghi** đầu tiên lên Jira. Spike 086 (ghi thử: GZ4 múi giờ của `started`, GZ10 tác giả gửi kèm, deep link, mã lỗi ticket đóng/không quyền) chưa chạy; tài liệu REST chính thức của Jira Server/DC không đọc được tự động lúc phân tích. Ghi worklog không idempotent và không hoàn tác được trong tool.

**Quyết định.**
1. **Hai endpoint mới** (thêm vào bảng "Tập endpoint cố định"): `GET /rest/api/2/issue/{key}?fields=summary` (`readIssue`: ticket tồn tại/xem được, lấy summary cho hộp xác nhận) và `POST /rest/api/2/issue/{key}/worklog` (`addWorklog`). Cùng rào: Bearer PAT lấy qua `JiraCredentials.forUser`, `redirect: "manual"`, `credentials: "omit"`, không retry, timeout 10 giây mỗi request, thân response ≤ 64 KiB, khoá ticket qua `isJiraIssueKey` rồi mã hoá đường dẫn.
2. **Thân ghi cố định:** đúng ba khoá `comment`, `started` (`YYYY-MM-DDTHH:mm:ss.SSS+0700`, offset tường minh), `timeSpentSeconds`; adapter dựng từ kiểu riêng, không nhận object tuỳ ý; **không bao giờ** gửi `author`, `updateAuthor`, `visibility`; không query param (`adjustEstimate` để mặc định Jira).
3. **Kết quả ghi** là union có mã: `created` (worklog đã kiểm dạng bằng `jiraWorklogOf`), `rejected` (400, thông điệp Jira đã làm sạch: `errorMessages` + giá trị `errors`, bỏ ký tự điều khiển, ≤ 200 ký tự mỗi câu, ≤ 3 câu), `forbidden`, `not_found`, `unauthorized`, `redirect`, `http`, `not_jira` (2xx thân sai: Jira có thể đã tạo), `unreachable`. Thông điệp chỉ tới response của chính người dùng, không vào log hay DB.
4. **Người gọi phân loại chắc/không chắc:** `dns`/`refused`/`tls` = chưa tới Jira; `timeout`/`network`/`not_jira`/`redirect`/5xx = không rõ đã tạo (dừng lô, dòng ở lại nháp).
5. **Đọc lại không tốn request:** người gọi so ngày VN của `started` và tác giả trong response `created` với dự kiến; lệch → cảnh báo, không ghi lại.
6. **Log:** `[jira] WORKLOG_WRITE by=<id> result=<kind>[ status][ reason] ms=<n>`, `[jira] ISSUE_CHECK by=<id> tickets=<n> result=<kind> ms=<n>`; không ticket, ngày, thông điệp, worklog id, token, host.

**Hệ quả.**
- Watcher của ticket có thể nhận email mỗi worklog (Jira Server chưa cho tắt thông báo khi ghi worklog qua REST, theo JRASERVER-63577 trên issue tracker công khai của Atlassian); không tắt được từ tool.
- **Cần kiểm chứng** trên Jira công ty (spec 096, K1–K11): `started` có offset được tôn trọng; response 201 có `id`/`started`/`author`; mã trả cho ticket đóng/kỳ khoá/không quyền; `GET issue` trả 404 cho ticket không xem được; dạng deep link tới worklog; độ trễ ghi.

## Ghi nhận khi triển khai (096)
- Đúng quyết định: `readIssue`/`addWorklog` ở port `tools/worklog-assistant/shared/ports/jira-gateway.port.ts`, adapter `HttpJiraGateway` (`infrastructure/jira-http/`), `FakeJiraGateway` (tập ticket, kịch bản ghi theo thứ tự, bản ghi lần ghi; worklog tạo ra xuất hiện ở `listWorklogs`) và contract chung cho cả hai. L17: `.addWorklog(` trong application chỉ ở `log-draft-batch.ts`, `.readIssue(` chỉ ở `preview-log-batch.ts`, cả hai với PAT qua `JiraCredentials.forUser`. Use case `PreviewLogBatch`, `LogDraftBatch`, cổng một lô `LogBatchGate`; bảng `worklog_log_batch`, `worklog_logged_entry` (migration `0026-worklog-log-batch.sql`, port `LoggedWorklogRepository`).
- `ISSUE_CHECK` chỉ in khi lần mở hộp có đọc ít nhất một ticket; 404/403 chỉ chặn dòng (`result=ok`), lỗi khác dừng đọc ở ticket đó và trả `422 jira_check_failed` (redirect không kèm mã, như 088–090). Đọc ticket có hạn tổng 30 giây.
- Lô bị từ chối trước khi ghi (409/422: `draft_changed`, `lines_blocked`, `identity_check_failed`, `batch_in_progress`…) không in `[worklog] LOG_BATCH`; chỉ lô đã tới bước ghi mới có. `verify` của lô = số dòng đã log có ít nhất một cảnh báo.
- Signal của request không truyền vào `whoAmI` hay lần ghi: lô đã bắt đầu ghi chạy tới cùng (trong hạn 120 giây) dù trình duyệt đóng kết nối, để không bỏ dở giữa lần ghi không idempotent.
- `rule_set_id`/`rule_version` của bản ghi đã log = bộ rule đang dùng lúc log (không phải lúc soạn). `ShortDayTracker.invalidate` chỉ đánh dấu bản đếm cũ, không phát tín hiệu đẩy; web tự tải lại lời nhắc sau lô.
- Cổng một lô ở bước áp lượt chat chỉ chặn lượt có `operations`; lượt câu hỏi, clarify, off_topic trong lúc lô chạy vẫn 200.
- Web (`features/chat`): hộp xác nhận chỉ gọi preview khi mở (query tắt, không cache, kết quả chỉ tin khi tải sau lúc mở hộp); nút xác nhận chặn bấm hai lần đồng bộ; check `forbidden` của `jira_check_failed` hiện như HTTP 403. Sau lô: tải lại nháp các ngày đã gửi, "Đã log trên Jira" và lời nhắc.
- e2e 096 chưa chạy ở môi trường implement (không có trình duyệt); lần chạy thật đầu tiên là CI. Chưa kiểm trên Jira công ty: K1–K11 của spec 096 (checklist thứ Hai; hướng dẫn tool mục "Lần đầu dùng với Jira thật", `docs/spikes/diagnose.md` mục "Kiểm log hàng loạt lên Jira (096)").

## Bổ sung 113 (Accepted, spec `docs/features/113-worklog-description/spec.md`)
**Bối cảnh thêm.** Người dùng cần phân biệt hai worklog cùng ticket trong một ngày bằng description (epic member-self-serve, QĐ 8). "Bổ sung 090" mục 2 bỏ comment khi đọc worklog; 097 vì vậy chỉ so description với comment do tool đã gửi. Jira vẫn trả comment trong `issue/{key}/worklog` (Server REST v2: chuỗi; Cloud REST v3: ADF, ADR-0047), nên đọc comment không thêm request. Jira công ty là Cloud.

**Các lựa chọn.**
1. **Giữ comment dạng chữ trong `JiraWorklog`**: Server lấy chuỗi; Cloud chuyển ADF → chữ ngay trong adapter (`infrastructure/jira-http`), domain chỉ chuẩn hoá chuỗi; comment sai dạng → `null`, không làm hỏng lần đọc.
2. Giữ ADF thô (`unknown`) qua cổng, web tự dựng: lộ định dạng Jira ra domain/HTTP, trái luật 102 D-13 (ADF chỉ ở adapter); web phải biết hai định dạng.
3. Endpoint riêng đọc comment theo worklog id khi mở tooltip: thêm request mỗi lần rê chuột, thêm route, thêm độ trễ; không cần vì comment đã có trong response hiện tại.

**Quyết định.** Chọn **1**.
1. `JiraWorklog.comment: string | null` (chữ thuần): `\n` cho xuống dòng, NFC, bỏ ký tự điều khiển (tab → dấu cách), trim; rỗng → `null`; trần 1000 điểm mã (+ `…`). Sửa một phần mục 2 của "Bổ sung 090": comment được giữ dạng chữ; vẫn bỏ email, avatar, `updateAuthor`, `self`.
2. Cloud: `adfPlainTextOf` (thuần, trong `infrastructure/jira-http`) theo luật ở spec 113 D-2 (khối nối `\n`, `hardBreak` → `\n`, `mention`/`emoji`/`status` → `attrs.text`, `inlineCard` → `attrs.url`, danh sách có tiền tố, node lạ lấy chữ của con, trần sâu 32 / 5000 node); khứ hồi với `adfDocOf` của "ghi worklog" (102) được kiểm bằng test.
3. Không request mới, không đổi trần thân, số request, mã kết quả. Comment sai dạng không bao giờ thành `not_jira`.
4. Comment chỉ rời server trong response đọc worklog **của chính người đã kết nối** (`GET /worklogs`, bảng worklog đã log của câu hỏi 101); không vào log, prompt AI, preview log-batch.

**Hệ quả.**
- (+) Phân biệt worklog cùng ticket mà không mở Jira; không thêm tải lên Jira.
- (−) Thêm nội dung công ty trong bộ nhớ một lần đọc (comment của mọi tác giả trên ticket ứng viên, bỏ khi lọc); ảnh chụp bảng 101 lưu description của chính người hỏi theo hạn chat.
- (−) ADF đa dạng: node chưa biết chỉ mất chữ của chính nó (không lỗi); cần bổ sung luật sau khi kiểm trên site thật.
- **Cần kiểm chứng** trên Jira công ty (spec 113, K1–K3): dạng `comment` của Server (chuỗi wiki markup thô); các node ADF thật của worklog log tay trên Cloud; khứ hồi description của worklog do tool log.

## Ghi nhận khi triển khai (113)
- Đúng quyết định: `worklogDescriptionOf`, `WORKLOG_DESCRIPTION_MAX_LENGTH` ở `domain/jira-worklog.ts`; `JiraWorklog.comment` ở port; ADF ở `infrastructure/jira-http/jira-adf.ts` (`adfPlainTextOf`, `withPlainTextComment` thay `comment` của bản thô trước `cloudWorklogOf`; `adfDocOf` của 102 dời về đây). `FakeJiraGateway` import `withPlainTextComment`/`adfDocOf` (không tự viết ADF; L17 xanh); worklog do fake tạo lưu comment như Jira sẽ trả (Server chuỗi, Cloud `adfDocOf`). Contract `listWorklogs` có ca comment cho fake, Server, Cloud (subject Cloud dựng ADF bằng `adfDocOf`).
- Luật ADF như spec 113 D-2, thêm các điểm chỉ thấy khi viết: gốc `doc` là cấp 0, sâu tối đa 32 cấp, thăm tối đa 5000 node (quá trần → dừng, dùng chữ đã gom, không ném); **danh sách lồng không thụt lề** (mục con thành dòng "- …" ngay dưới mục cha); số thứ tự của `orderedList` chỉ tăng ở mục có chữ (mục rỗng không chiếm số); **paragraph rỗng bị bỏ** (khối chứa khối chỉ nối con có chữ), nên dòng trống giữa hai đoạn của comment log tay trên Cloud mất — xem lại ở K2. Dòng trống trong comment do tool log (một đoạn + hai `hardBreak`) vẫn khứ hồi đúng.
- HTTP: khoá `description` chỉ có khi khác `null`, ở route `GET /worklogs` và ở view tin chat (`application/draft-views.ts` `questionAnswerViewOf`, cho mọi tin ra HTTP); domain và payload JSON của bảng 101 cũng chỉ ghi khoá khi khác `null`. Web: `shared/ui/TruncatedText` (một dòng + tooltip portal `position: fixed`).
- e2e 113 chưa chạy ở môi trường implement (không có trình duyệt); lần chạy thật đầu tiên là CI. Chưa kiểm trên Jira công ty: K1–K3 (hướng dẫn tool mục "Lần đầu dùng với Jira thật").

## Bổ sung 192 (Accepted, spec `docs/features/192-ui-modernize/spec.md`)

- **Giờ bắt đầu** thay luật "09:00 cộng dồn theo lô" của 096: luật cũ không biết worklog đã có nên lô thứ hai trong ngày chồng lên lô đầu. Giờ xếp vào chỗ trống đầu tiên từ 09:00 (`placeStarts`), tính lúc xem trước từ chính lần đọc worklog của cảnh báo trùng (không thêm lần gọi Jira).
- Trình duyệt gửi lại giờ đã hiện (`starts`), server kiểm khoảng 09:00 đến 16:00 và đủ đúng các dòng, rồi ghi nguyên. Không đọc lại worklog lúc ghi: worklog thêm giữa lúc xem và lúc xác nhận vẫn có thể chồng giờ. Đổi lại, người dùng luôn nhận đúng giờ đã thấy.
- `starts` tuỳ chọn để tab mở từ bản cũ vẫn log được (theo luật cũ).
- Đã loại: chặn khi ngày kín (096 chọn cảnh báo, không chặn); cho sửa giờ từng dòng trong hộp (chưa có nhu cầu).

## Bổ sung 201 (Accepted, 2026-12-29; spec `docs/features/201-draft-ticket-titles/spec.md`)

**Bối cảnh thêm.** Bảng nháp cần title ticket mỗi khi mở. Tới giờ `readIssue` chỉ chạy khi người dùng mở hộp log (096) hoặc lưu bộ rule (093b).

**Quyết định.**
1. Không endpoint Jira mới: `ReadTicketTitles` gọi `readIssue` tuần tự, tối đa 30 ticket mỗi lần, 10 giây mỗi request, hạn tổng 30 giây. Vòng đọc `readIssuesInOrder` dùng chung với `CheckRuleTickets`.
2. Route riêng `GET /api/worklog-assistant/ticket-titles?keys=`, không gắn vào `GET /drafts`: Jira chậm hay hỏng không được làm mất bảng nháp.
3. Lỗi không phải 404/403/401 dừng việc đọc nhưng giữ title đã đọc (096 thì không, vì ở đó sắp ghi). 401 đánh dấu kết nối cần nhập lại như mọi lần đọc.
4. Server không lưu và không cache title: quyền xem khác nhau theo người. Trang giữ title trong lúc mở và chỉ hỏi ticket chưa biết. (205, ADR-0077: chỉ nhớ **trạng thái** ticket 5 phút theo người và token, cho phần nhìn trước của tự log.)
5. Log: `[jira] TICKET_TITLES by=<id> tickets=<n> read=<n> ok=<n> notFound=<n> forbidden=<n> result=<kind> ms=<n>`; không mã ticket, title, host hay token.

**Phương án đã loại.** Một `search` với `key in (…)`: ít request hơn nhưng thêm endpoint cho cả hai loại Jira, và một khoá không tồn tại có thể làm hỏng cả câu (cần kiểm chứng). Đọc song song: nhanh hơn, dồn tải lên Jira.

**Hệ quả.** (+) Thấy sai ticket trước khi log. (−) Thêm tối đa một request Jira cho mỗi ticket chưa biết mỗi lần mở trang; ngày nhiều ticket thì title hiện chậm. Độ trễ thật chưa đo.

## Bổ sung 204 (Accepted, 2026-12-29; spec `docs/features/204-move-logged-worklog/spec.md`)

**Bối cảnh thêm.** Tới giờ cổng chỉ đọc và tạo worklog. Người dùng cần chuyển ngày một worklog đã log. User xác nhận họ sửa và xoá được worklog của chính mình trên Jira công ty (epic `worklog-auto-log`, 2026-12-29).

**Quyết định.**
1. **Hai endpoint mới** (thêm vào "Tập endpoint cố định"), cùng rào của "Bổ sung 096" (credential qua `JiraCredentials.forUser`, không theo chuyển hướng, không retry, 10 giây mỗi request, khoá ticket và id worklog kiểm trước khi vào đường dẫn). Server/DC REST v2, Cloud REST v3:
   - `GET /rest/api/{2,3}/issue/{key}/worklog/{id}` (`readWorklog`).
   - `PUT /rest/api/{2,3}/issue/{key}/worklog/{id}?adjustEstimate=leave` (`updateWorklogStarted`), thân **đúng một khoá** `started` với offset tường minh. Không bao giờ gửi `timeSpentSeconds`, `comment`, `visibility`, `author`, `updateAuthor`. Đây là lời gọi duy nhất sửa dữ liệu có sẵn trên Jira (207 thêm lời gọi xoá).
   - Thân response ≤ 1 MiB (mô tả log tay có thể dài hơn 64 KiB). Thân 2xx phải là worklog đúng dạng **và đúng id**, không thì `not_jira`.
2. **Phân loại lỗi của lần sửa** như lần ghi (`writeFailureOf`): `timeout`/`network`/`not_jira`/`redirect`/5xx là không rõ. Khác `POST`, `started` là giá trị tuyệt đối nên người gọi được đọc lại để biết kết quả, và người dùng gửi lại không sinh dữ liệu mới. Tool vẫn không tự gửi lại.
3. **Chỉ báo đã chuyển theo worklog Jira trả về**, không theo mã 2xx.
4. **Chỉ worklog của chính người gọi:** kiểm danh tính trước lần sửa (`checkJiraIdentity`, dùng chung với 096) rồi so tác giả bằng đúng luật đọc của "Bổ sung 090"; của người khác thì trả như không tồn tại, dù tài khoản Jira có quyền sửa.
5. **Worklog có `visibility` thì không sửa:** tài liệu không nói Jira giữ hay bỏ giới hạn khi thân không có khoá này.
6. **Log:** `[jira] WORKLOG_MOVE by=<id> result=<moved|failed|uncertain> write=<kind>[ status][ reason] readBack=<kind|-> verify=<n> ms=<n>`; dừng ở bước đọc: `result=refused read=<kind>[ status][ reason]`; `[jira] WORKLOG_MOVE_NOT_RECORDED by=<id>` khi Jira đã đổi mà bản ghi của tool không cập nhật được. Không ticket, id worklog, ngày, mô tả, câu lỗi Jira, địa chỉ, token.

**Phương án đã loại.** Xoá rồi tạo lại: hỏng giữa chừng là mất giờ công hoặc trùng, và đổi id worklog. Gửi lại cả số giờ và mô tả cho "chắc": tool chỉ giữ mô tả dạng chữ đã cắt, gửi lại sẽ phá định dạng.

**Hệ quả.** (+) Không có trạng thái nửa vời: worklog ở ngày cũ hoặc ngày mới. (−) Mỗi lần chuyển tốn ba, có khi bốn, request. (−) Watcher có thể nhận email. **Cần kiểm chứng** trên Jira công ty: K1–K4 của spec 204, nhất là Jira có giữ nguyên các khoá vắng mặt không (tool so lại số giờ và mô tả, không so được định dạng).

## Bổ sung 207 (Accepted, 2026-12-30; spec `docs/features/207-undo-scheduled-log/spec.md`)

**Bối cảnh thêm.** Hoàn tác lần tự log phải xoá worklog tool vừa tạo. Đây là lời gọi đầu tiên xoá dữ liệu trên Jira.

**Quyết định.**
1. **Một endpoint mới**, cùng rào của "Bổ sung 204": `DELETE /rest/api/{2,3}/issue/{key}/worklog/{id}?adjustEstimate=auto` (`deleteWorklog`), không thân. Chỉ `UndoAutoLog` được gọi (khoá ở `architecture.test.ts`), và chỉ sau khi `readWorklog` cho thấy worklog còn y như tool đã ghi (ADR-0077 mục 7).
2. **`auto`**, vì lần ghi của 096 để Jira tự trừ Remaining Estimate; xoá phải trả lại. Khác 204 (`leave`), nơi số giờ không đổi.
3. **Chỉ 204 mới là đã xoá.** 2xx khác là `not_jira` (trang đăng nhập, proxy).
4. **Phân loại lỗi khác lần ghi** (`deleteFailureOf`): đoán nhầm "chưa xoá" thì mất giờ công, không phải ghi trùng. Chỉ `401`, `dns`, `refused` là chắc ngay. Jira từ chối (403, 404, 4xx khác) thì đọc lại, còn thấy worklog mới tin. Mất trả lời, `tls`, 408, 5xx, 2xx lạ thì còn thấy cũng chưa chắc, vì lệnh có thể còn đang chạy. "Không thấy worklog" chỉ là đã xoá khi `readIssue` cho thấy ticket còn xem được.
5. **`readWorklog` báo `richComment`:** bản chữ thuần của mô tả Cloud (113) bỏ ảnh, thẻ link, ngày, định dạng, nên so chữ không thấy được phần người dùng thêm. Mô tả khác dạng tool ghi thì không xoá.
6. **Log:** `[jira] WORKLOG_DELETE by=<id> result=<kind>[ status][ reason] readBack=<gone|present|unknown|-> ms=<n>`; cả lần: `[worklog] AUTO_LOG_UNDO user= lines= undone= kept= failed= uncertain= skipped= stopped= ms=`. Không ticket, id worklog, ngày, mô tả, câu lỗi Jira, địa chỉ, token.

**Hệ quả.** (−) Xoá là không lấy lại được trên Jira; bản sao duy nhất là dòng nháp. (−) Giữa lần đọc và lần xoá có thể có người sửa; Jira không có xoá kèm điều kiện. (−) Watcher có thể nhận email. **Cần kiểm chứng** trên Jira thật: K1–K5 của spec 207, nhất là `auto` cộng trả đúng số giờ, vì tài liệu của lệnh xoá viết không rõ.

## Để mở
- Quyết định PAT qua địa chỉ `http:` (mục "Hệ quả").
