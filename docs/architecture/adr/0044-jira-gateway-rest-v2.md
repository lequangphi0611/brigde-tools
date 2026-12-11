# ADR-0044: Cổng Jira Server/DC cho worklog-assistant: ACL qua REST v2, tập endpoint cố định, khoá origin

- Trạng thái: Accepted (2026-12-11, implement 088; phần PAT + liên kết định danh do 089 bổ sung)
- Ngày: 2026-12-11
- Liên quan: story 088 (`docs/features/088-worklog-tool-shell/spec.md`), 089/090 (bổ sung endpoint), roadmap worklog-assistant mục "ADR cần viết" dòng 2, vision worklog-assistant mục 4, 5, 6.1 D1, 6.2 GZ1/GZ8, 10.5; ADR-0002 (port + fake), ADR-0028 (port dùng chung trong tool ở `tools/<tool>/shared/`), ADR-0043 (kernel bí mật, dùng từ 089), spec 064/068 (mẫu client HTTP có rào: khoá origin, không redirect, không retry)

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
  | `GET /rest/api/2/serverInfo` | không (088); Bearer PAT (089, khi ẩn danh bị chặn) | 088 | kiểm địa chỉ là Jira, phiên bản (PAT từ 8.14) |
  | `GET /rest/api/2/myself` | Bearer PAT | 089 (dự kiến) | định danh Jira của chủ token |
  | đọc worklog (JQL/`issue/{key}/worklog`) | Bearer PAT | 090 (dự kiến, theo số đo GZ3) | tổng giờ ngày |
- **Kết quả là union có mã**, không ném cho ca dự kiến; không mang URL, host, thân response hay `message` lỗi. Lỗi mạng phân loại bằng bộ phân loại riêng của tool (`timeout`, `dns`, `refused`, `tls`, `network`).
- **Địa chỉ Jira**: một giá trị của app, admin đặt trên trang cài đặt của tool, lưu rõ ở `SettingStore` khoá `worklog.jiraBaseUrl` (không phải bí mật; không vào log). Nhận `https:` và `http:` (http có cảnh báo trên UI). Một Jira host cho mọi member (GZ8).
- **Log** tiền tố `[jira]`, chỉ mã/kết quả, không host, đường dẫn, phiên bản, token.

## Hệ quả
- Không thêm dependency. Proxy HTTP không được hỗ trợ (Node `fetch` không tự đọc `HTTPS_PROXY`); CA nội bộ qua `NODE_EXTRA_CA_CERTS` như các lời gọi khác.
- `serverInfo` ẩn danh có thể bị admin Jira chặn (403) hoặc không trả phiên bản ở bản mới: `auth_required` là kết quả dự kiến, 089 kiểm lại bằng PAT. **Cần kiểm chứng** trên Jira công ty (spec 088, Câu hỏi 9).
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

## Để mở (089 bổ sung)
- Gửi PAT (Bearer), 401 → "cần nhập lại" không retry, liên kết định danh một-một (trường `myself` nào ổn định: GZ11, cần kiểm chứng), kiểm lại trước mỗi lô ghi (096), đổi địa chỉ Jira khi đã có PAT.
