# Hướng dẫn tool: worklog-assistant (Worklog Assistant)

Điểm vào cho người hoặc agent sửa tool worklog-assistant. Đọc sau `CLAUDE.md` gốc; phần dùng chung (server, sqlite, shell web) đọc thêm `apps/app/src/CLAUDE.md` và `apps/app/web/CLAUDE.md`.

> Quy ước: file này mô tả **hiện trạng theo màn hình, context, thư mục, lệnh, ADR**. Cập nhật khi thêm hoặc đổi màn hình, context, lệnh, ADR; không ghi theo story, không ghi nhật ký. Lộ trình và story: `docs/product/tools/worklog-assistant/roadmap.md`.

Trạng thái: **có khung tool** (shell, quyền, địa chỉ Jira, cổng Jira kiểm máy chủ). Chưa có PAT, đọc worklog, nháp hay log (các story sau trong lộ trình).

## Tool làm gì

Giúp mỗi người log work hằng ngày lên Jira (Server/DC nội bộ) bằng PAT của chính mình: kể lại công việc trong ô chat → AI soạn nháp theo bộ rule (bảng ánh xạ dự án/ticket, mẫu tham chiếu, instruction) → người dùng review, sửa → xác nhận → log hàng loạt. Tổng giờ ngày (gồm worklog log tay) và lịch ngày thiếu (< 7h) do code tính, không do AI.

## Đọc gì

- Vision, phạm vi, ràng buộc, phương án: `docs/product/tools/worklog-assistant/vision.md`.
- Lộ trình và story: `docs/product/tools/worklog-assistant/roadmap.md`.
- Đăng nhập, quyền theo tool, member qua LAN: `docs/product/epics/platform.md`.
- Shell nhiều tool, đăng ký tool, quyền route: ADR-0017 (`docs/architecture/adr/0017-web-multi-tool-shell-router-feature-structure.md`).
- Cấu trúc thư mục và luật import: ADR-0028 (`docs/architecture/adr/0028-per-tool-structure-backend-and-docs.md`).
- Cổng Jira (REST v2, tập endpoint cố định, khoá origin): ADR-0044 (`docs/architecture/adr/0044-jira-gateway-rest-v2.md`).

## Quyền

- Tool cấp **không theo project**: danh mục backend `GRANTABLE_TOOLS` có `{ id: "worklog-assistant", scope: "none" }` (`apps/app/src/server/tool-catalog.ts`). Phiên (`GET /api/session`) liệt kê `{ tool: "worklog-assistant" }` không có `projects`.
- Admin cấp qua **Link mời** và **Thành viên** ở khu Quản trị: mỗi tool `scope: "none"` có một ô chọn "Cho dùng <tên tool>" (`invite-tool-option`, `member-access-tool-option`); lựa chọn là `true` trong `Selection`, thân gửi `{ tool }` không `projects` (`apps/app/web/src/app/admin/invites/invite-logic.ts`, `apps/app/web/src/app/admin/members/member-logic.ts`). Dòng quyền in đúng tên tool.
- Trang mặc định: người không thấy Issue Translator nhưng thấy tool này mở `/` (kể cả ngay sau đăng nhập hoặc nhận lời mời) được chuyển tới `/worklog-assistant` (`defaultLanding` ở `apps/app/web/src/app/identity/tool-access.ts`, guard ở `apps/app/web/src/app/identity/root-guard.ts`).
- Mọi thao tác ghi ở tool hiện là `write` (chỉ admin). Thao tác ghi của member sau này phải là `self` (ADR-0031).

## Màn hình

Route web khai báo ở `apps/app/web/src/tools/worklog-assistant/routes.ts`; backend `apps/app/src/tools/worklog-assistant/http/worklog-assistant-api.ts` (`registerWorklogAssistantApi`, mọi route `{ tool: "worklog-assistant", access }` qua `createApiRouter`).

| Route | Feature web | API | Use case | Spec | E2E |
|---|---|---|---|---|---|
| `/worklog-assistant` "Kết nối Jira": lời dẫn + trạng thái địa chỉ Jira (chưa đặt / đã có), admin có link tới Cài đặt Jira; tải lại khi quay lại cửa sổ | `features/home` | `GET /api/worklog-assistant/setup` (`read`, chỉ `{ jira: { configured } }`, không trả địa chỉ) | `GetJiraSetup` | `docs/features/088-worklog-tool-shell/spec.md` | `e2e/specs/088-worklog-tool-shell.spec.ts` |
| `/worklog-assistant/admin` "Cài đặt Jira", **chỉ admin** (`requireAdminPage`, mục nav `adminOnly`): lưu/thay địa chỉ Jira, cảnh báo http, nút Kiểm tra (gọi `serverInfo` với địa chỉ trong ô, không lưu gì) | `features/jira-settings` | `GET /api/worklog-assistant/admin/jira` (`read`, `adminOnly`), `PUT /api/worklog-assistant/admin/jira` (`write`), `POST /api/worklog-assistant/admin/jira/check` (`write`; kết quả luôn 200 + `result`; `400 invalid_jira_url`, `409 jira_url_not_set`) | `GetJiraSetup`, `SetJiraBaseUrl`, `CheckJiraServer` | `docs/features/088-worklog-tool-shell/spec.md` | `e2e/specs/088-worklog-tool-shell.spec.ts` |

Copy UI ghi trong spec đã duyệt: đổi copy là đổi hành vi đã duyệt. Không có chủ đề đẩy (SSE) cho tool ở hiện tại.

## Context

| Context | Doc | Code | Ghi chú |
|---|---|---|---|
| Worklog | `docs/domain/bounded-contexts/worklog.md` | `apps/app/src/tools/worklog-assistant/contexts/worklog` | Địa chỉ Jira (`parseJiraBaseUrl`, `SettingStore` khoá `worklog.jiraBaseUrl`), kiểm máy chủ Jira (`patSupportOf`, `jiraServerCheckOf`), dòng `[jira]` |

## Thư mục code

- Web: `apps/app/web/src/tools/worklog-assistant/{tool.ts,routes.ts,features/home,features/jira-settings}`; một dòng ở `apps/app/web/src/app/tool-registry.ts`, nối route ở `apps/app/web/src/app/router.tsx`. Icon `IconClock`, `IconPlug`, `IconSliders` ở `apps/app/web/src/shared/ui/Icons.tsx`.
- Backend: `apps/app/src/tools/worklog-assistant/contexts/worklog/{domain,application,infrastructure}`, `http/worklog-assistant-api.ts`, `shared/ports/jira-gateway.port.ts` (port + kiểu kết quả dùng chung trong tool), `shared/ports/testing/jira-gateway.contract.ts`, `test-harness/{fake-jira-gateway.ts,routes.ts}`.
- Luật import (L17 ở `apps/app/src/architecture.test.ts`): không import `tools/translator`, `contexts/` gốc, `test-harness/` gốc, `@app/ai-core`, `@anthropic-ai/sdk`; `JiraGateway` chỉ khai ở `shared/ports/`; `HttpJiraGateway` chỉ dựng ở `composition-root.ts`. Web: không import `tools/translator` hay `app/`.

## Hệ ngoài và adapter

| Hệ ngoài | Port | Adapter thật | ADR |
|---|---|---|---|
| Jira Server/DC (địa chỉ do admin đặt) | `JiraGateway.checkServer` (`GET /rest/api/2/serverInfo`, không xác thực) | `HttpJiraGateway` ở `apps/app/src/tools/worklog-assistant/contexts/worklog/infrastructure/jira-http/` (`fetch`, `redirect: "manual"`, không retry, timeout 10 giây, thân tối đa 64 KiB, không cookie/`Authorization`; bộ phân loại lỗi mạng riêng của tool) | 0044 |

CA nội bộ qua `NODE_EXTRA_CA_CERTS` (như mọi lời gọi khác của app); proxy HTTP không được hỗ trợ.

## E2E và harness

- Harness fake (`APP_ADAPTERS=fake`): `FakeJiraGateway`; `POST /__test__/worklog-assistant/jira` đặt kịch bản (`serverInfo` / `status` / `redirect` / `notJira` / `unreachable`), `GET /__test__/worklog-assistant/jira` đọc `{ calls }`; `POST /__test__/reset` xoá địa chỉ Jira, kịch bản về mặc định (`9.12.0`, Server), bộ đếm 0. Hợp đồng: `docs/architecture/testing-harness.md`. Fixture: `setJiraServer`, `jiraCalls` ở `e2e/support/harness.ts`.
- Spec e2e đã khoá: `e2e/specs/088-worklog-tool-shell.spec.ts`; liên quan khu Quản trị và shell: 030, 049 (sidebar admin ở cửa sổ 720px), 058/059/033/063.

## Lệnh riêng

Chưa có. Kiểm Jira trên máy công ty bằng nút **Kiểm tra** ở trang Cài đặt Jira; log `[jira]` (`docs/operations/README.md`, mục "Dòng trạng thái trong log").

## Luật riêng của tool (đã chốt ở vision)

- AI chỉ soạn nháp; mọi ghi Jira có hộp xác nhận; không có đường ghi Jira không qua người dùng.
- PAT mã hoá qua kho bí mật dùng chung (087); không xuất hiện trong log, response, lỗi; request trình duyệt không mang token hay định danh Jira; một định danh Jira gắn một tài khoản app.
- Không gọi Jira thật hay AI thật trong test: port `JiraGateway` có fake trong `test-harness/` và contract chung chạy cho fake lẫn adapter thật (adapter thật trỏ vào server `node:http` cục bộ).
- Địa chỉ Jira không phải bí mật nhưng không vào log; member chỉ biết đã/chưa đặt.

## Tìm spec của tool

Số story trong `docs/product/tools/worklog-assistant/roadmap.md`; spec ở `docs/features/NNN-slug/spec.md` có dòng `Tool: worklog-assistant`.
