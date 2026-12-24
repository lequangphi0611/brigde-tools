# ADR-0070: Kết nối Slack chỉ đọc

- Trạng thái: Proposed (170; chuyển Accepted cần user đồng ý vì thuộc nhóm bảo mật, `.claude/skills/advise/SKILL.md`; bổ sung ở 174)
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
Vẫn Proposed, chờ user duyệt cùng ADR.
- Admin khai **một** domain và danh sách workspace. Đo ở 170 cho thấy `auth.test` trả host riêng của workspace, không phải host tổ chức, nên lớp 7 so host của token với **host của từng workspace trong danh sách**, vẫn đúng từng ký tự.
- Domain `<tên>.slack.com` chỉ nhận chính nó. Domain `<tổ chức>.enterprise.slack.com` nhận `<workspace>.slack.com`; host này không chứng minh workspace thuộc tổ chức, nên 174 phải đòi `enterprise_id` có mặt và giống nhau giữa các workspace đã kết nối.
- Đổi domain chỉ khi danh sách trống, để workspace của tổ chức cũ không nằm lại.

## Phương án đã loại
- **Thư viện `@slack/web-api`:** thêm dependency (điều kiện dừng của chiến dịch), có sẵn mọi method ghi; khó chứng minh "không có đường ghi".
- **Port chung `call(method, params)`:** gọn hơn nhưng mỗi tầng trên đều chạm được method; port theo thao tác giữ lớp 3 rõ ràng.
- **Bot token:** phải mời bot vào từng channel và không đủ quyền đọc thread (vision mục 6).

## Hệ quả
- Thêm method (vd `users.info` ở 171/177) là sửa danh sách có test giữ, không chỉ thêm một lời gọi.
- **Proxy công ty giải mã TLS sẽ thấy token** (và nội dung) đi qua; code không chặn được. Ghi vào hướng dẫn: hỏi bộ phận mạng nếu máy dùng proxy kiểu này.
- `fetch` của Node chỉ đi qua `HTTPS_PROXY` khi đặt `NODE_USE_ENV_PROXY=1` (đo ở Node 22.24); lệnh `slack-check --reach` in tên biến proxy đang đặt để chẩn đoán.
- 174 bổ sung: lưu token niêm phong theo người và workspace, danh sách workspace được phép do admin cấu hình, kiểm lại scope trước mỗi lần tạo memo.
