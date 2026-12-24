# ADR-0070: Kết nối Slack chỉ đọc

- Trạng thái: Accepted (2026-12-24, user duyệt trước khi mở 174: "Duyệt, mở 174b"; Proposed 2026-12-23 ở 170; gồm "Bổ sung 173")
- Ngày: 2026-12-23
- Story: 170 (`docs/features/170-slack-check/spec.md`)
- Liên quan: vision `docs/product/tools/slack-catchup/vision.md` mục 6; ADR-0028 (cấu trúc theo tool), ADR-0043 (niêm phong bí mật, dùng ở 174)

## Bối cảnh
Tool slack-catchup đọc tin Slack của người dùng để tạo memo. User yêu cầu bắt buộc: chỉ xin quyền đọc, code không có quyền ghi, tuân thủ bảo mật. Token user Slack đọc được mọi channel người đó thấy và (MVP) không hết hạn, nên một lỗi trong code có thể đọc quá phạm vi hoặc lộ token.

## Quyết định
Nhiều lớp độc lập, một lớp hỏng thì các lớp còn lại vẫn chặn:

1. **App Slack chỉ xin 5 user scope đọc** (manifest trong vision). Lớp do Slack chặn.
2. **Kiểm scope thật của token** (`slackScopeCheck`, header `x-oauth-scopes` của `auth.test`): scope ngoài `ALLOWED_SLACK_USER_SCOPES` và ngoài `BACKGROUND_SLACK_USER_SCOPES` hoặc không đọc được header → từ chối. Nới danh sách là quyết định của user. Bổ sung 2026-12-24: đo thật cho thấy Slack tự thêm scope nền `identify` (tài liệu Slack: scope legacy thêm ngầm khi app chọn user scope, "View information about a user's identity"); user đồng ý cho phép, có hay vắng đều được.
3. **Port `SlackGateway` chỉ có thao tác đọc** (`probe`, `authTest`, `listMyChannels`, `history`, `replies`); token đi theo từng lời gọi, adapter không giữ token.
4. **Danh sách method cố định** `SLACK_READ_METHODS` (`auth.test`, `users.conversations`, `conversations.history`, `conversations.replies`, `users.info`, `chat.getPermalink`); lớp vận chuyển (`slack-web-api.ts`) ném lỗi trước khi gửi nếu method khác, kể cả khi ép kiểu.
5. **Chỉ đọc channel đã chọn**: ID phải nằm trong `users.conversations` của chính token (`selectChannels`) trước mọi lần đọc tin.
6. **Vận chuyển cố định**: đúng một `POST https://slack.com/api/<method>` mỗi lần gọi, thân form-urlencoded, `redirect: "manual"` (3xx → lỗi, không theo), `credentials: "omit"`, token chỉ ở header `Authorization`, trần thân 8 MiB. Chỉ file vận chuyển biết địa chỉ API (luật L19).
7. **Workspace và domain**: host `url` của `auth.test` phải đúng bằng host của domain được phép (`<tên>.slack.com`, hoặc `<tên>.enterprise.slack.com` từ 2026-12-24), không nhận host gần giống.
8. **Không lộ**: token chỉ dạng kiểu có nhãn `SlackUserToken` (chỉ `xoxp-`, tập ký tự giới hạn); không vào log, output, argv hay file. Output lệnh chỉ mã, số đếm, tên scope đã lọc. Ngoại lệ duy nhất (user đồng ý 2026-12-24): cờ `--show-host` do người chạy tự bật, chỉ khi lệch workspace, in host của `auth.test` kèm câu nhắc không dán vào chat; không bao giờ in token.
9. Dùng `fetch` của Node, không thêm thư viện Slack hay proxy.

## Bổ sung 173 (2026-12-24): phạm vi do admin khai
User duyệt cùng ADR 2026-12-24.
- Admin khai **một** domain và danh sách workspace. Đo ở 170 cho thấy `auth.test` trả host riêng của workspace, không phải host tổ chức, nên lớp 7 so host của token với **host của từng workspace trong danh sách**, vẫn đúng từng ký tự.
- Domain `<tên>.slack.com` chỉ nhận chính nó. Domain `<tổ chức>.enterprise.slack.com` nhận `<workspace>.slack.com`; host này không chứng minh workspace thuộc tổ chức, nên 174 phải đòi `enterprise_id` có mặt và giống nhau giữa các workspace đã kết nối.
- Đổi domain chỉ khi danh sách trống, để workspace của tổ chức cũ không nằm lại.

## Bổ sung 174 (2026-12-24): token lưu trong app
Chi tiết triển khai trong phạm vi user đã duyệt; các điểm đánh dấu (*) do orchestrator tự chốt, chờ user xác nhận (spec 174 D-1 … D-8).
- Token niêm phong theo người và workspace (ADR-0043, `slack`/`user_token`), bảng `catchup_connection`; chỉ `slack-credentials.ts` mở. Web chỉ thấy dạng che.
- Lúc lưu và lúc kiểm lại, `checkSlackAuth` đòi: đủ và không thừa scope, host đúng bằng host workspace, và với domain tổ chức thì `enterprise_id` có mặt và giống mọi kết nối khác. (*) Token cài cho cả tổ chức (`is_enterprise_install`) bị từ chối vì đọc được workspace ngoài danh sách.
- (*) Chỉ nhận token từ chính máy chạy app (socket loopback): app LAN chạy HTTP. **Thay bởi "Bổ sung 174f".**
- Token hỏng, đổi scope hay lệch workspace thì kết nối thành "cần nhập lại" và không giao token ra nữa. 176 gọi `SlackCredentials.verify` trước mỗi lần tạo memo.
- Xoá là xoá hẳn hàng; app không gọi method thu hồi của Slack, người dùng tự thu hồi. Không xoá được workspace còn kết nối (178 làm trọn luồng gỡ).

## Bổ sung 174f (2026-12-24): dán token qua LAN
User chốt 2026-12-24: "Cho phép dán token qua lan. Vì jira và AI đang làm như vậy"; mạng LAN công ty, số người dùng có hạn; sau này member tự kết nối Slack của họ.
- Bỏ giới hạn loopback khi dán token. Route giữ các lớp chung mà Jira PAT và key AI đang dựa vào: `Host` phải được khai (ADR-0038), phiên và quyền tool, cookie `SameSite=Lax`, bắt buộc thân JSON, trần thân, `no-store`.
- **Rủi ro chấp nhận:** token đi dạng rõ trong LAN (HTTP, cùng rủi ro với mật khẩu và cookie ở ADR-0030). Nghe lén được thì đọc được mọi channel người đó thấy, tới khi token bị thu hồi, vì token không hết hạn. Màn kết nối nói rõ HTTP không mã hoá và chỉ cách thu hồi.
- Các lớp chỉ đọc, kiểm scope, niêm phong và dạng che không đổi. Tool vẫn chỉ admin; mở cho member là quyết định riêng (M4).

## Bổ sung 178 (2026-12-24): gỡ workspace
User đã chốt phần token và memo ở GATE 2 (2026-12-23); điểm đánh dấu (*) do orchestrator tự chốt, chờ user xác nhận (spec 178).
- Gỡ workspace xoá hẳn token của mọi người ở đó trong cùng transaction với hàng workspace, rồi cắt memo đang chạy có channel ở đó. Memo đã lưu giữ nguyên.
- (*) Còn người kết nối hoặc còn memo chạy thì server đòi admin gửi xác nhận, không chỉ dựa vào hộp hỏi ở màn hình.
- Vẫn không gọi method thu hồi của Slack: từng người tự thu hồi token của mình.

## Phương án đã loại
- **Thư viện `@slack/web-api`:** thêm dependency (điều kiện dừng của chiến dịch), có sẵn mọi method ghi; khó chứng minh "không có đường ghi".
- **Port chung `call(method, params)`:** gọn hơn nhưng mỗi tầng trên đều chạm được method; port theo thao tác giữ lớp 3 rõ ràng.
- **Bot token:** phải mời bot vào từng channel và không đủ quyền đọc thread (vision mục 6).

## Hệ quả
- Thêm method (vd `users.info` ở 171/177) là sửa danh sách có test giữ, không chỉ thêm một lời gọi.
- **Proxy công ty giải mã TLS sẽ thấy token** (và nội dung) đi qua; code không chặn được. Ghi vào hướng dẫn: hỏi bộ phận mạng nếu máy dùng proxy kiểu này.
- `fetch` của Node chỉ đi qua `HTTPS_PROXY` khi đặt `NODE_USE_ENV_PROXY=1` (đo ở Node 22.24); lệnh `slack-check --reach` in tên biến proxy đang đặt để chẩn đoán.
- Token đã lưu nằm trong bản sao lưu của `app.db` ở dạng niêm phong; xoá trong app không xoá khỏi bản sao cũ. Muốn token hết tác dụng thì phải thu hồi trên Slack.
