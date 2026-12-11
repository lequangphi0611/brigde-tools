# Bounded Context: Worklog (worklog-assistant)

Vị trí: `apps/app/src/tools/worklog-assistant/contexts/worklog/{domain,application,infrastructure}` (tool `worklog-assistant`, ADR-0028). HTTP: `tools/worklog-assistant/http/worklog-assistant-api.ts`. Port ACL dùng chung trong tool: `JiraGateway` ở `tools/worklog-assistant/shared/ports/` (ADR-0044, Accepted; các kiểu kết quả `JiraBaseUrl`, `JiraServerProbe` khai trong chính file port). Vision và lộ trình: `docs/product/tools/worklog-assistant/`. Tạo ở 088.

Mục đích (cả lộ trình): liên kết Jira theo người, đọc worklog và tổng giờ ngày, nháp, kiểm, log hàng loạt, worklog đã tạo, ngày nghỉ, ví dụ sửa (vision 10.5, B2). Bộ rule thuộc context `logging-rules` (093).

Phụ thuộc: không import `tools/translator`, `contexts/` gốc (Identity & Access, Kho bí mật AI), `@app/ai-core`. Người xem qua `viewerOf`; bí mật (089) qua `SecretCipher` của kernel (ADR-0043).

## Model (088)
- `JiraBaseUrl` (VO, `parseJiraBaseUrl`): URL tuyệt đối `http:`/`https:`, không user:pass, không query/fragment, đường dẫn không chứa `/rest/`; chuẩn hoá bỏ `/` cuối, giữ đường dẫn ngữ cảnh (vd `/jira`). `insecure` = scheme `http:`. Một giá trị của app, lưu `SettingStore` khoá `worklog.jiraBaseUrl` (rõ, không phải bí mật).
- `JiraServerProbe` (kết quả port): `ok { version, versionNumbers, deploymentType }` | `auth_required` | `redirect` | `http { status }` | `not_jira` | `unreachable { reason: timeout | dns | refused | tls | network }`.
- `patSupportOf(probe ok)`: `cloud` (deploymentType Cloud) | `supported` (≥ 8.14) | `unsupported`.
- Use case: `GetJiraSetup`, `SetJiraBaseUrl` (chỉ admin, route `write`), `CheckJiraServer` (không lưu gì).

## Invariant (088)
- Địa chỉ Jira đã lưu luôn qua `parseJiraBaseUrl`.
- Mọi lời gọi Jira chỉ tới địa chỉ đã kiểm + đường dẫn cố định (ADR-0044); không theo chuyển hướng, không retry; ở 088 không mang xác thực.
- Member không đọc được địa chỉ Jira qua API (chỉ `configured`); địa chỉ, host, phiên bản, thân response không vào log (`[jira]` chỉ mã).
- Kiểm tra máy chủ không đổi dữ liệu.

## Event
Không có (088).

## Sẽ thêm (story sau)
- 089: Jira PAT theo người (loại bí mật `jira`/`pat`, chủ thể `user:<id>`), `JiraIdentityLink` (một định danh Jira ↔ một tài khoản app), `JiraGateway.whoAmI`.
- 090+: đọc worklog, tổng ngày, lịch, ngày nghỉ, nháp, log.
