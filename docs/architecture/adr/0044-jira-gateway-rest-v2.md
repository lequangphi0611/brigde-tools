# ADR-0044: Cổng Jira Server/DC cho worklog-assistant: ACL qua REST v2, tập endpoint cố định, khoá origin

- Trạng thái: Accepted (2026-12-11, implement 088); mục "Bổ sung 089" Accepted (2026-12-11, implement 089)
- Ngày: 2026-12-11
- Liên quan: story 088 (`docs/features/088-worklog-tool-shell/spec.md`), 089 (`docs/features/089-jira-pat-identity-link/spec.md`), 090 (bổ sung endpoint), roadmap worklog-assistant mục "ADR cần viết" dòng 2, vision worklog-assistant mục 4, 5, 6.1 D1, 6.2 GZ1/GZ8, 10.5; ADR-0002 (port + fake), ADR-0028 (port dùng chung trong tool ở `tools/<tool>/shared/`), ADR-0043 (kernel bí mật, dùng từ 089), spec 064/068 (mẫu client HTTP có rào: khoá origin, không redirect, không retry)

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
  | đọc worklog (JQL/`issue/{key}/worklog`) | Bearer PAT | 090 (dự kiến, theo số đo GZ3) | tổng giờ ngày |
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

## Để mở
- 090: endpoint đọc worklog (theo số đo GZ3), thêm vào bảng endpoint.
