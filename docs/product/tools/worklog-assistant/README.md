# Hướng dẫn tool: worklog-assistant (Worklog Assistant)

Điểm vào cho người hoặc agent sửa tool worklog-assistant. Đọc sau `CLAUDE.md` gốc; phần dùng chung (server, sqlite, shell web) đọc thêm `apps/app/src/CLAUDE.md` và `apps/app/web/CLAUDE.md`.

> Quy ước: file này mô tả **hiện trạng theo màn hình, context, thư mục, lệnh, ADR**. Cập nhật khi thêm hoặc đổi màn hình, context, lệnh, ADR; không ghi theo story, không ghi nhật ký. Lộ trình và story: `docs/product/tools/worklog-assistant/roadmap.md`.

Trạng thái: **có khung tool, kết nối Jira bằng PAT và trang xem worklog theo ngày** (shell, quyền, địa chỉ Jira, cổng Jira kiểm máy chủ, PAT của từng người niêm phong qua kho bí mật dùng chung, liên kết định danh Jira một-một, admin gỡ liên kết; đọc worklog của chính mình từ Jira theo ngày VN với tổng giờ do code tính). Chưa có lịch ngày thiếu, nháp hay log (các story sau trong lộ trình).

## Tool làm gì

Giúp mỗi người log work hằng ngày lên Jira (Server/DC nội bộ) bằng PAT của chính mình: kể lại công việc trong ô chat → AI soạn nháp theo bộ rule (bảng ánh xạ dự án/ticket, mẫu tham chiếu, instruction) → người dùng review, sửa → xác nhận → log hàng loạt. Tổng giờ ngày (gồm worklog log tay) và lịch ngày thiếu (< 7h) do code tính, không do AI.

## Đọc gì

- Vision, phạm vi, ràng buộc, phương án: `docs/product/tools/worklog-assistant/vision.md`.
- Lộ trình và story: `docs/product/tools/worklog-assistant/roadmap.md`.
- Đăng nhập, quyền theo tool, member qua LAN: `docs/product/epics/platform.md`.
- Shell nhiều tool, đăng ký tool, quyền route: ADR-0017 (`docs/architecture/adr/0017-web-multi-tool-shell-router-feature-structure.md`).
- Cấu trúc thư mục và luật import: ADR-0028 (`docs/architecture/adr/0028-per-tool-structure-backend-and-docs.md`).
- Cổng Jira (REST v2, tập endpoint cố định, khoá origin; `myself` bằng PAT, gắn PAT với địa chỉ; đọc worklog: search + worklog từng ticket, giới hạn, ranh giới ngày VN, không cache): ADR-0044 (`docs/architecture/adr/0044-jira-gateway-rest-v2.md`).
- Kernel bí mật dùng chung (niêm phong PAT, một khoá chủ): ADR-0043 (`docs/architecture/adr/0043-shared-secret-cipher-kernel.md`).

## Quyền

- Tool cấp **không theo project**: danh mục backend `GRANTABLE_TOOLS` có `{ id: "worklog-assistant", scope: "none" }` (`apps/app/src/server/tool-catalog.ts`). Phiên (`GET /api/session`) liệt kê `{ tool: "worklog-assistant" }` không có `projects`.
- Admin cấp qua **Link mời** và **Thành viên** ở khu Quản trị: mỗi tool `scope: "none"` có một ô chọn "Cho dùng <tên tool>" (`invite-tool-option`, `member-access-tool-option`); lựa chọn là `true` trong `Selection`, thân gửi `{ tool }` không `projects` (`apps/app/web/src/app/admin/invites/invite-logic.ts`, `apps/app/web/src/app/admin/members/member-logic.ts`). Dòng quyền in đúng tên tool.
- Trang mặc định: người không thấy Issue Translator nhưng thấy tool này mở `/` (kể cả ngay sau đăng nhập hoặc nhận lời mời) được chuyển tới `/worklog-assistant` (`landing` của `tool.ts`, vì mục nav đầu nhóm là "Worklog theo ngày"; `defaultLanding` ở `apps/app/web/src/app/identity/tool-access.ts`, guard ở `apps/app/web/src/app/identity/root-guard.ts`).
- Đọc worklog (`GET /worklogs`) là `read`: người được đọc luôn là người dùng hiện tại của phiên (query chỉ nhận `date`, không nhận `userId`); admin cũng chỉ thấy worklog của chính mình.
- Thao tác ghi trên kết nối Jira của chính mình (lưu, xoá, kiểm tra token) là `self`: member được cấp tool làm được, chỉ trên tài khoản của chính mình (người dùng hiện tại lấy từ phiên, thân request không nhận `userId`). Thao tác của admin (địa chỉ Jira, gỡ liên kết) là `write`; đọc danh sách liên kết là `read` + `adminOnly` (ADR-0031).

## Màn hình

Route web khai báo ở `apps/app/web/src/tools/worklog-assistant/routes.ts`; backend `apps/app/src/tools/worklog-assistant/http/worklog-assistant-api.ts` (`registerWorklogAssistantApi`, mọi route `{ tool: "worklog-assistant", access }` qua `createApiRouter`).

| Route | Feature web | API | Use case | Spec | E2E |
|---|---|---|---|---|---|
| `/worklog-assistant/day` "Worklog theo ngày" (mục nav đầu nhóm, mọi người dùng được cấp tool; `?date=YYYY-MM-DD` tuỳ chọn, vắng = hôm nay của server, URL không bị viết lại): thanh ngày (nhãn "<Thứ>, DD/MM/YYYY" + "Hôm nay", Ngày trước / Ngày sau / Hôm nay, ô `type="date"` `max` = hôm nay, câu "giờ Việt Nam (UTC+7)"), "Tổng: Xh Ym", "Cập nhật lúc HH:mm" + Làm mới, bảng worklog của chính mình (giờ bắt đầu VN, khoá ticket là link mở Jira ở tab mới + summary, thời lượng). Trạng thái `worklog-day[data-state]`: `loading` · `ready` · `empty` (tổng 0h) · `unset` / `not_connected` / `needs_reentry` (Notice + link tới Kết nối Jira; 409 hoặc 422 `unauthorized`) · `error` (Notice theo `kind`, không có tổng, Thử lại) · `invalid_date` (Notice + "Về hôm nay"). Đọc Jira đúng một lần mỗi lần mở trang, đổi ngày, Làm mới, Thử lại; không đọc khi focus/reconnect, không đọc nền, không cache | `features/day` (`use-worklog-day.ts`: query tắt + `gcTime: 0`, đọc bằng `refetch`; `day-logic.ts`: `formatWorklogDuration`, nhãn ngày, ngày trước/sau bằng số học UTC trên chuỗi, trạng thái, câu lỗi; `day-bar-logic.ts`: luật thanh ngày) | `GET /api/worklog-assistant/worklogs[?date=]` (`read`; `200 MyWorklogDayDto` `{ date, today, readAt, readTime, totalSeconds, worklogs[{ id, issueKey, issueSummary, startedAt, startTime, timeSpentSeconds, issueUrl }] }`; `400 invalid_input` (query lạ/lặp) · `400 { error: "invalid_date", today }` · `409 jira_url_not_set` / `not_connected` / `needs_reentry` (không gọi Jira) · `422 { error: "jira_read_failed", read: { kind[, status][, reason] } }`) | `ReadMyWorklogs.day` (`.range` cho 091, chưa mở HTTP) | `docs/features/090-my-worklogs-by-day/spec.md` | `e2e/specs/090-my-worklogs-by-day.spec.ts` |
| `/worklog-assistant` "Kết nối Jira": lời dẫn + trạng thái địa chỉ Jira (chưa đặt / đã có), admin có link tới Cài đặt Jira; tải lại khi quay lại cửa sổ | `features/home` | `GET /api/worklog-assistant/setup` (`read`, chỉ `{ jira: { configured } }`, không trả địa chỉ) | `GetJiraSetup` | `docs/features/088-worklog-tool-shell/spec.md` | `e2e/specs/088-worklog-tool-shell.spec.ts` |
| `/worklog-assistant`, đã đặt địa chỉ: khối "Kết nối Jira của bạn" (`worklog-jira-connection`) cho mọi người dùng được cấp tool, kể cả admin: chưa kết nối / đã kết nối (dạng che, tên Jira, lưu lúc, liên kết từ) / cần nhập lại (Notice theo lý do); form token `type="password"` (không điền sẵn, xoá sau khi lưu thành công), Kiểm tra kết nối, Xoá token có hộp xác nhận. Mở trang không gọi Jira | `features/jira-connection` (gắn vào `features/home`) | `GET /api/worklog-assistant/connection` (`read`; `409 jira_url_not_set`), `PUT …/connection` (`self`, `{ token }`; 400/409/422/500 theo mã), `DELETE …/connection` (`self`, giữ liên kết), `POST …/connection/check` (`self`; 200 `{ result, connection }`, `409 not_connected`/`needs_reentry`/`jira_url_not_set` không gọi Jira) | `GetJiraConnection`, `SaveJiraToken`, `DeleteJiraToken`, `CheckJiraConnection` | `docs/features/089-jira-pat-identity-link/spec.md` | `e2e/specs/089-jira-pat-identity-link.spec.ts` |
| `/worklog-assistant/admin` "Cài đặt Jira", **chỉ admin** (`requireAdminPage`, mục nav `adminOnly`): lưu/thay địa chỉ Jira, cảnh báo http, câu gợi ý tĩnh "đổi địa chỉ thì mọi người phải nhập lại token", nút Kiểm tra (gọi `serverInfo` với địa chỉ trong ô, không lưu gì) | `features/jira-settings` | `GET /api/worklog-assistant/admin/jira` (`read`, `adminOnly`), `PUT /api/worklog-assistant/admin/jira` (`write`), `POST /api/worklog-assistant/admin/jira/check` (`write`; kết quả luôn 200 + `result`; `400 invalid_jira_url`, `409 jira_url_not_set`) | `GetJiraSetup`, `SetJiraBaseUrl`, `CheckJiraServer` | `docs/features/088-worklog-tool-shell/spec.md` | `e2e/specs/088-worklog-tool-shell.spec.ts` |
| `/worklog-assistant/admin`, khối "Liên kết Jira của thành viên" (`worklog-jira-links`): bảng tài khoản app, tên Jira, liên kết từ, trạng thái token (Đã kết nối / Cần nhập lại / Chưa có token), nút Gỡ liên kết + hộp xác nhận (xoá luôn token của người đó) | `features/jira-settings` | `GET /api/worklog-assistant/admin/links` (`read`, `adminOnly`), `DELETE …/admin/links/:userId` (`write`; 200 `{ links }`, `404 link_not_found`) | `ListJiraLinks`, `RemoveJiraLink` | `docs/features/089-jira-pat-identity-link/spec.md` | `e2e/specs/089-jira-pat-identity-link.spec.ts` |

Mọi route kết nối, liên kết và đọc worklog trả `Cache-Control: no-store`, thân zod strict (trường thừa → `400 invalid_input`); query của `GET …/worklogs` kiểm bằng tay, cũng strict: chỉ khoá `date`, đúng một lần (khoá lạ hay lặp → `400 invalid_input`; ngày sai → `400 invalid_date` kèm `today`). Không response, lỗi, log hay trang nào chứa token, khoá/username Jira hay địa chỉ Jira (trang Cài đặt Jira của admin vẫn hiện địa chỉ như 088), trừ `issueUrl` (`<địa chỉ Jira>/browse/<KEY>`) trong response đọc worklog của chính người đã kết nối. Response đọc worklog không có tác giả: worklog của người khác trên cùng ticket bị bỏ ở application.

Ngày VN: ngày của worklog = ngày lịch của `started` theo UTC+7 cố định, cả thời lượng thuộc ngày bắt đầu; "hôm nay" = ngày VN của đồng hồ server. Web không dùng đồng hồ hay múi giờ của trình duyệt (`date`, `today`, `startTime`, `readTime` do server tính). Hồ sơ Jira đặt múi giờ khác thì worklog sát nửa đêm có thể nằm ở ngày khác trên giao diện Jira (cách đối chiếu: `docs/operations/README.md`, mục "Worklog Assistant: worklog theo ngày (090)"). Token phía web chỉ nằm trong state của ô nhập và thân `PUT`: không vào URL, query key, biến mutation, log hay `localStorage`.

Copy UI ghi trong spec đã duyệt: đổi copy là đổi hành vi đã duyệt. Không có chủ đề đẩy (SSE) cho tool ở hiện tại.

## Context

| Context | Doc | Code | Ghi chú |
|---|---|---|---|
| Worklog | `docs/domain/bounded-contexts/worklog.md` | `apps/app/src/tools/worklog-assistant/contexts/worklog` | Địa chỉ Jira (`parseJiraBaseUrl`, `SettingStore` khoá `worklog.jiraBaseUrl`), kiểm máy chủ Jira (`patSupportOf`, `jiraServerCheckOf`); Jira PAT theo người (`parseJiraPat`, `maskJiraPat`, niêm phong `jira`/`pat`/`user:<id>`), liên kết định danh Jira một-một theo `key` (`decideIdentityLink`), trạng thái kết nối (`connectionStateOf`), `JiraCredentials` (lối duy nhất lấy PAT); đọc worklog của tôi: ngày VN (`domain/vn-date.ts`), thời điểm Jira (`domain/jira-datetime.ts`), khoá ticket + link (`domain/jira-issue-key.ts`), worklog thô (`domain/jira-worklog.ts`), lọc + tổng theo ngày (`domain/my-worklogs.ts`), use case `ReadMyWorklogs` (`application/read-my-worklogs.ts`, không lưu gì); migration `0020-worklog-jira-connection.sql` (bảng `worklog_jira_link`, `worklog_jira_pat`); dòng `[jira]` |

## Thư mục code

- Web: `apps/app/web/src/tools/worklog-assistant/{tool.ts,routes.ts,features/day,features/home,features/jira-connection,features/jira-settings}`; một dòng ở `apps/app/web/src/app/tool-registry.ts`, nối route ở `apps/app/web/src/app/router.tsx`. Icon `IconClock`, `IconCalendar`, `IconPlug`, `IconSliders`, `IconChevronLeft`/`IconChevronRight` (nút ngày) ở `apps/app/web/src/shared/ui/Icons.tsx`.
- Backend: `apps/app/src/tools/worklog-assistant/contexts/worklog/{domain,application,infrastructure}`, `http/worklog-assistant-api.ts`, `shared/ports/jira-gateway.port.ts` (port + kiểu kết quả dùng chung trong tool), `shared/ports/testing/jira-gateway.contract.ts`, `test-harness/{fake-jira-gateway.ts,routes.ts}`. Kết nối Jira: `contexts/worklog/application/{jira-connection.ts,check-jira-connection.ts,jira-credentials.ts,jira-links.ts,jira-pat-seal.ts,jira-connection-view.ts,jira-connection-repository.port.ts,app-account-names.port.ts}`, `contexts/worklog/infrastructure/sqlite-jira-connection-repository.ts`, fixture test `contexts/worklog/infrastructure/testing/jira-connection-fixture.ts`. `AppAccountNames` (tên tài khoản app cho danh sách liên kết) cài ở `apps/app/src/composition-root.ts` bằng `ListAccounts` của Identity; `SecretCipher` là `Deps.secrets.cipher` dùng chung.
- Luật import (L17 ở `apps/app/src/architecture.test.ts`): không import `tools/translator`, `contexts/` gốc, `test-harness/` gốc, `@app/ai-core`, `@anthropic-ai/sdk`; code không phải test không import `shared/infrastructure/secrets`; `JiraGateway` chỉ khai ở `shared/ports/`; `HttpJiraGateway` chỉ dựng ở `composition-root.ts`; `JiraConnectionRepository`/`AppAccountNames` chỉ khai ở application Worklog, repository chỉ cài bởi `SqliteJiraConnectionRepository`; chỉ `jira-credentials.ts` gọi `cipher.open`; `.whoAmI(` trong application chỉ ở `jira-connection.ts` (token vừa dán) và `check-jira-connection.ts` (PAT đã lưu, qua `JiraCredentials.forUser`); `.listWorklogs(` trong application chỉ ở `read-my-worklogs.ts` (PAT qua `JiraCredentials.forUser`). Web: không import `tools/translator` hay `app/`.

## Hệ ngoài và adapter

| Hệ ngoài | Port | Adapter thật | ADR |
|---|---|---|---|
| Jira Server/DC (địa chỉ do admin đặt) | `JiraGateway.checkServer` (`GET /rest/api/2/serverInfo`, không xác thực); `JiraGateway.whoAmI` (`GET /rest/api/2/myself`, `Authorization: Bearer <PAT>`); `JiraGateway.listWorklogs` (`GET /rest/api/2/search?jql=worklogAuthor = currentUser() AND worklogDate >= "<ngày−1>" AND worklogDate <= "<ngày+1>"&fields=summary&startAt=0&maxResults=50` rồi tuần tự `GET /rest/api/2/issue/<key>/worklog?startAt=<s>&maxResults=1000` mỗi ticket; Bearer PAT) | `HttpJiraGateway` ở `apps/app/src/tools/worklog-assistant/contexts/worklog/infrastructure/jira-http/` (`fetch`, `redirect: "manual"`, không retry, không cookie; `checkServer`/`whoAmI`: timeout 10 giây, thân tối đa 64 KiB; `listWorklogs`: thân search ≤ 1 MiB, trang worklog ≤ 8 MiB, 10 giây mỗi request, hạn tổng 30 giây do use case truyền, ≤ 50 ticket, ≤ 5 trang × 1000 worklog mỗi ticket, tối đa 1 + 50 × 5 request; chỉ `whoAmI`/`listWorklogs` gửi `Authorization`; bộ phân loại lỗi mạng riêng của tool) | 0044 |
| Kho bí mật dùng chung (khoá chủ của app) | `SecretCipher` (`shared/ports/secret-cipher.port.ts`), ngữ cảnh `{ kind: { namespace: "jira", field: "pat" }, subject: "user:<id>" }` | `AesGcmSecretCipher` (`Deps.secrets`, dựng một lần ở composition root) | 0043 |

PAT chỉ được gửi tới địa chỉ Jira đã gắn lúc lưu và chỉ khi địa chỉ đó bằng địa chỉ hiện tại; đổi địa chỉ, mất khoá chủ, Jira trả 401 (cả khi đọc worklog) hay `myself` trả tài khoản khác đều chuyển PAT sang "cần nhập lại" và không gửi lại tới khi người dùng lưu token mới. Đọc worklog không gọi `myself` và không lưu gì (không cache).

CA nội bộ qua `NODE_EXTRA_CA_CERTS` (như mọi lời gọi khác của app); proxy HTTP không được hỗ trợ.

## E2E và harness

- Harness fake (`APP_ADAPTERS=fake`): `FakeJiraGateway`; `POST /__test__/worklog-assistant/jira` đặt kịch bản `serverInfo` (`serverInfo` / `status` / `redirect` / `notJira` / `unreachable`); `POST /__test__/worklog-assistant/jira/myself` đặt phản hồi `myself` cho một token (`user` / `status` / `redirect` / `notJira` / `unreachable`; token lạ → 401); `POST /__test__/worklog-assistant/jira/worklogs` đặt dữ liệu worklog hoặc kịch bản lỗi của `listWorklogs` cho một token (`issues` [+ `jqlOffsetMinutes`] / `status` / `redirect` / `notJira` / `unreachable` / `limit`; "người đang dùng" của token = phản hồi `myself` dạng `user`); `GET /__test__/worklog-assistant/jira` đọc `{ calls, myselfCalls, worklogReads }`; "hôm nay" qua `POST /__test__/clock`; khoá chủ dùng chung qua `POST /__test__/ai-secrets/master-key` (mất khoá → mọi PAT "cần nhập lại"); `POST /__test__/reset` xoá địa chỉ Jira và hai bảng kết nối, kịch bản về mặc định (`9.12.0`, Server), bảng token và dữ liệu worklog rỗng, bộ đếm 0. Hợp đồng: `docs/architecture/testing-harness.md`. Fixture: `setJiraServer`, `jiraCalls`, `setJiraMyself`, `jiraMyselfCalls`, `setJiraWorklogs`, `jiraWorklogReads`, `setAiMasterKey`, `setClock` ở `e2e/support/harness.ts`. Token trong e2e luôn là chuỗi giả. E2E của trang ngày chạy trình duyệt ở múi giờ `America/Los_Angeles` để bắt mọi chỗ lỡ dùng giờ trình duyệt.
- Spec e2e đã khoá: `e2e/specs/088-worklog-tool-shell.spec.ts` (danh sách mục nav của nhóm), `e2e/specs/089-jira-pat-identity-link.spec.ts`, `e2e/specs/090-my-worklogs-by-day.spec.ts`; liên quan khu Quản trị và shell: 030, 049 (sidebar admin ở cửa sổ 720px phải thấp hơn 450px với đủ mục nav), 058/059/033/063.

## Lệnh riêng

Chưa có. Kiểm Jira trên máy công ty bằng nút **Kiểm tra** ở trang Cài đặt Jira (máy chủ), **Kiểm tra kết nối** ở trang tool (PAT của chính mình) và trang **Worklog theo ngày** (đọc worklog; đối chiếu tổng với Jira); log `[jira]` (`docs/operations/README.md`, mục "Dòng trạng thái trong log").

## Luật riêng của tool (đã chốt ở vision)

- AI chỉ soạn nháp; mọi ghi Jira có hộp xác nhận; không có đường ghi Jira không qua người dùng.
- PAT mã hoá qua kho bí mật dùng chung (087); không xuất hiện trong log, response, lỗi; request trình duyệt không mang token hay định danh Jira; một định danh Jira gắn một tài khoản app.
- Không gọi Jira thật hay AI thật trong test: port `JiraGateway` có fake trong `test-harness/` và contract chung chạy cho fake lẫn adapter thật (adapter thật trỏ vào server `node:http` cục bộ).
- Địa chỉ Jira không phải bí mật nhưng không vào log; member chỉ biết đã/chưa đặt, trừ link ticket (`issueUrl`) trong worklog của chính mình.
- Tổng giờ do code tính từ worklog đọc đủ từ Jira; đọc lỗi hay thiếu thì không hiện tổng (không bao giờ tổng một phần).

## Tìm spec của tool

Số story trong `docs/product/tools/worklog-assistant/roadmap.md`; spec ở `docs/features/NNN-slug/spec.md` có dòng `Tool: worklog-assistant`.
