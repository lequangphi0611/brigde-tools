# ADR-0047: Biến thể Jira Cloud của cổng Jira: REST v3, Basic email + API token, loại Jira là cài đặt của app

- Trạng thái: Accepted (2026-12-15, implement 102); đọc comment worklog ADF → chữ (113): ADR-0044 "Bổ sung 113" (Accepted, implement 113)
- Ngày: 2026-12-15
- Liên quan: story 102 (`docs/features/102-jira-cloud/spec.md`), ADR-0044 (cổng Jira Server/DC REST v2 và các bổ sung 089/090/091/092/096), ADR-0043 (kernel bí mật, ngữ cảnh niêm phong), spec 088 D-5 (Cloud ngoài phạm vi, nay đổi), 089 (PAT, liên kết định danh), 090 (đọc worklog), 096 (ghi worklog)

## Bối cảnh
- Jira của công ty user là **Cloud** (`*.atlassian.net`), không phải Server/DC như vision giả định. App báo "không phải Jira" vì bộ kiểm version chặt từ chối `1001.0.0-SNAPSHOT`.
- Trên Cloud: không có PAT (dùng email tài khoản Atlassian + API token, HTTP Basic); người dùng định danh bằng `accountId` (không có `key`/`name`); `GET/POST /rest/api/{2,3}/search` đã bị gỡ, thay bằng `POST /rest/api/3/search/jql` phân trang bằng `nextPageToken`, không có `total`; v3 dùng ADF cho comment worklog.
- Ràng buộc: hành vi Server/DC **không đổi** và mọi test Server hiện có xanh **không sửa**; không lộ bí mật; domain không biết chi tiết REST.

## Các lựa chọn
1. **Một cổng, hai biến thể adapter, chọn theo giá trị xác thực** (`JiraAuth = JiraPat | JiraCloudAuth`); loại Jira là cài đặt của app (`worklog.jiraFlavor`), mặc định `server`. Cloud dùng REST v3 cho mọi endpoint có xác thực.
2. Cổng thứ hai `JiraCloudGateway` song song: mọi use case phải rẽ nhánh theo loại, nhân đôi code và test nghiệp vụ.
3. Cloud dùng lại REST v2 (Basic) cho các endpoint còn sống, chỉ thay search: hai phiên bản API lẫn lộn trong một biến thể, comment v2 là chuỗi thuần nhưng không được Atlassian đảm bảo lâu dài; user và orchestrator đã chốt v3.
4. Tự nhận loại ở mỗi lời gọi (gọi `serverInfo` trước): thêm request, không chạy khi `serverInfo` bị chặn.

## Quyết định
Chọn **1**.
- **Loại Jira** `server | cloud` lưu ở `SettingStore` (`worklog.jiraFlavor`), vắng/hỏng ⇒ `server`; admin lưu cùng địa chỉ; Kiểm tra máy chủ (vẫn một `GET /rest/api/2/serverInfo`) tự nhận `deploymentType: Cloud` và chọn sẵn, admin đổi được.
- **Port:** năm phương thức giữ tên; tham số xác thực đổi kiểu thành `JiraAuth` (chuỗi = PAT Server như cũ). Domain/use case chỉ biết `JiraFlavor` và `JiraAuth` mờ; đường dẫn, header, ADF, phân trang chỉ ở `infrastructure/jira-http/**` (luật kiến trúc).
- **Rào an toàn giống hệt hai biến thể:** `redirect: "manual"`, `credentials: "omit"`, không retry, timeout, trần thân theo endpoint, kết quả union có mã không mang bí mật/URL/thân thô.
- **Bí mật Cloud:** một gói niêm phong JSON `{ email, apiToken }` trong cột bí mật có sẵn, loại bí mật mới `jira/cloud` (AAD `bt-jira:v1:cloud:user:<id>`), cột `flavor` (migration `0027`). Bí mật của loại khác loại hiện tại không bao giờ được mở hay gửi (`needs_reentry: flavor_changed`).
- **Định danh Cloud:** `accountId` chuẩn hoá vào `JiraIdentity` (`key = name = accountId`); liên kết một-một trong cùng loại; liên kết khác loại được thay ở lần lưu đầu với loại mới.

## Hệ quả
- (+) Use case 089/090/091/092/095–097/101 chạy trên Cloud không đổi code nghiệp vụ; test Server giữ nguyên.
- (+) Bí mật một loại không thể đi tới loại kia (AAD khác, kiểm loại trước khi mở).
- (−) Đổi loại Jira buộc mọi người nhập lại thông tin đăng nhập.
- (−) Hai biến thể adapter phải giữ đồng bộ rào an toàn; contract chung + test HTTP riêng mỗi biến thể là chốt chặn.
- (−) Ghi worklog Cloud (ADF `hardBreak`, offset `started`) chưa kiểm trên site thật; mặc định tối thiểu, lần đầu log một ngày nhỏ.
- Đảo ngược: bỏ biến thể Cloud cần migration xoá hàng `flavor = 'cloud'` (người dùng nhập lại), không mất dữ liệu Server.

## Ghi nhận khi triển khai (102)
- Đúng quyết định: `JiraAuth`, `JiraCloudAuth`, `JiraFlavor` khai trong `tools/worklog-assistant/shared/ports/jira-gateway.port.ts`; vận chuyển dùng chung `infrastructure/jira-http/jira-transport.ts` (tách từ adapter Server, không đổi hành vi: test adapter Server có sẵn xanh không sửa); biến thể Cloud `infrastructure/jira-http/cloud-jira-api.ts` (REST v3, Basic, `search/jql` phân trang `nextPageToken`/`isLast`, tác giả `accountId`, comment ADF một đoạn với `hardBreak`); `HttpJiraGateway` chọn biến thể theo kiểu giá trị xác thực; `FakeJiraGateway` hiểu `JiraCloudAuth` (`cloudUser`, tác giả `accountId`), contract chung có ca Cloud.
- Lưu trữ: migration `0027-worklog-jira-flavor.sql` (cột `flavor` của `worklog_jira_pat`, `worklog_jira_link`), loại bí mật `jira`/`cloud`; composition root ghi địa chỉ + loại trong một `UnitOfWork`. `FLAVOR_SET` chỉ in khi loại thật sự đổi.
- Lệch D-3 của spec: kết quả Kiểm tra máy chủ trả trình duyệt **không** thêm khoá `flavor` (giữ hình dạng đã khoá của 088); web suy ra loại từ `pat` (`cloud` → Cloud, còn lại Server) và chỉ chọn sẵn khi kết quả `ok`.
- Web: route `GET /jira-flavor` đọc riêng (không đổi `/setup`, `/connection`, `/admin/jira`); khi loại đang tải hay lỗi, mọi câu theo loại dùng bản Server. Email và API token chỉ ở ô không điều khiển và một request `PUT /connection`, xoá sau khi lưu; `409 flavor_mismatch` làm mới loại và form.
- Script chẩn đoán chỉ đọc `scripts/jira-cloud-check/` (`pnpm -s jira-cloud-check`, D-14 của spec): chỉ GET và `POST /rest/api/3/search/jql`, không in địa chỉ, email, token, `accountId`, khoá ticket, `nextPageToken`.
- e2e 102 chưa chạy ở môi trường implement (không có trình duyệt); lần chạy thật đầu tiên là CI. Chưa kiểm trên site Cloud thật: K1–K7 của spec 102 (script cho K1, K2, K4, K5, K6; K3 ở lần log thật đầu tiên, hướng dẫn tool mục "Jira Cloud (102)").
