# Vision — Slack Catchup (tên tạm, tool trong Bridge Tools)

- Trạng thái: draft (options, chờ user chốt GATE 2 ở mục 9)
- Ngày: 2026-12-23
- Loại: tool mới trong app "Bridge Tools" (ADR-0017, ADR-0028), slug tạm `slack-catchup`

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-23 | Hướng: tool trong Bridge Tools, chọn channel + khoảng ngày nghỉ, đọc memo trên web. Bot trong Slack để sau | user |
| 2026-12-23 | Ban đầu chỉ user (admin) dùng, sau đó có thể cấp thêm cho member | user |
| 2026-12-23 | Nội dung tiếng Việt, không cần dịch | user |
| 2026-12-23 | GATE 1: được gửi nội dung Slack tới **LLM do khách hàng cung cấp**. Phép này chỉ bao gồm LLM đó | user |
| 2026-12-23 | GATE 1: admin cấu hình domain Slack được phép và **thêm được workspace**; app từ chối token ngoài phạm vi đó | user |
| 2026-12-23 | GATE 1: **một** Slack app, **một** domain Slack; channel cần đọc nằm ở **hai** workspace khác nhau. Cài ở cấp workspace, không phải cả tổ chức | user |
| 2026-12-23 | GATE 1: workspace không có nút tóm tắt AI của Slack, nên tool đáng làm | user |
| 2026-12-23 | GATE 1: cài app được ngay. **Bắt buộc:** hướng dẫn chỉ xin quyền đọc, code không có quyền ghi, tuân thủ bảo mật | user |
| 2026-12-23 | GATE 1: 4–5 channel mỗi lần; không có tin nhắn riêng | user |
| 2026-12-23 | GATE 1: user giao orchestrator đề xuất phần còn lại. Đề xuất ở mục 4, **chờ user xác nhận ở GATE 2** | orchestrator (chưa duyệt) |

## 1. Vấn đề

**Lời user:** "Khi tôi nghỉ làm trong 1 khoảng thời gian thì tôi muốn có 1 con bot khi tôi gửi thông tin chanel thì nó giúp chắc lọc, memo thông tin rõ ràng để tôi hiểu nhanh và bắt đầu làm việc."

- **Của ai:** người vừa nghỉ về, có nhiều tin chưa đọc ở 4–5 channel.
- **Việc cần xong:** biết mình phải làm gì trước và điều gì đã đổi, rồi bắt đầu làm. Tóm tắt channel chỉ là phương tiện.
- **Hiện xoay xở thế nào, mất bao lâu:** chưa biết (hỏi khi đo G1).

## 2. Người dùng

- **Bản đầu:** admin, mở app bằng `localhost` trên máy chạy app.
- **Sau đó:** member được cấp tool, vào qua LAN bằng HTTP. Mỗi người chỉ được thấy nội dung Slack mà chính họ có quyền xem.

Admin biết rõ app bên trong nên không đại diện cho member (`docs/product/users.md`).

## 3. Mục tiêu đo được

Các ngưỡng là đề xuất, user chưa duyệt.

| # | Tín hiệu | Cách đo |
|---|---|---|
| G1 | Từ lúc mở memo tới lúc biết việc đầu tiên cần làm: dưới 10 phút | User tự bấm giờ ở lần dùng thật; so với cách đang làm |
| G2 | Không sót việc đang chờ tôi | Ở 3 lần dùng đầu, user đọc lại channel gốc, đếm việc bị sót. Mục tiêu: 0 |
| G3 | Ý trong memo đúng với tin gốc | User mở link của 10 ý bất kỳ, đếm ý sai. Mục tiêu: tối đa 1, và không có ý sai nào ở nhóm "đang chờ tôi" |
| G4 | Được dùng lại | Lần nghỉ kế tiếp user mở tool mà không cần ai nhắc |

G4 đến chậm vì chỉ có tín hiệu khi có kỳ nghỉ. Có thể thử sớm bằng cách chọn lại khoảng ngày của một kỳ nghỉ đã qua.

## 4. Phạm vi

| MVP | Giai đoạn 2 | Ngoài phạm vi |
|---|---|---|
| Admin cấu hình domain Slack được phép và danh sách workspace: thêm, gỡ | Member tự kết nối Slack (cách lấy token: mục 6) | **Mọi thao tác ghi lên Slack:** gửi tin, reaction, đánh dấu đã đọc |
| Mỗi workspace một user token của mình; app từ chối token ngoài phạm vi hoặc có quyền thừa; có nút Thay/Xoá. Cách lấy token thứ hai: mục 6 | Nhớ nhóm channel hay dùng | Đọc channel mà người dùng không có quyền xem |
| **Một màn chọn channel** cho mọi workspace đã kết nối, mỗi channel có nhãn workspace (công khai hoặc riêng tư mà mình ở trong); chọn 4–5 channel, từ ngày đến ngày | Hỏi thêm về memo; đánh dấu đã xử lý | Kho lưu trữ hay tìm kiếm toàn bộ Slack |
| **Một memo gộp các channel** theo 5 nhóm, mỗi ý ghi workspace, channel và link tới tin gốc | Nội dung file, ảnh đính kèm | Tự tạo ticket, tự trả lời thay người dùng |
| Danh sách "Tin nhắc tên bạn" do **code** lọc, luôn hiện đủ, không phụ thuộc AI | Bot trong Slack; memo tự chạy theo lịch | Dịch |
| Dòng độ phủ theo từng channel: đã đọc bao nhiêu tin, thread, phần nào không đọc được | Chia sẻ memo | Tin nhắn riêng (user không cần) |
| Lưu memo tới khi chủ xoá, chỉ chủ memo xem; **không** lưu tin gốc | Domain Slack thứ hai | |

**Năm nhóm của memo:** việc đang chờ tôi / quyết định đã chốt / thay đổi deadline, phạm vi / vấn đề còn mở / nên biết.

Memo gộp channel qua các workspace, năm nhóm, danh sách nhắc tên, độ phủ và cách lưu là **đề xuất**, chờ user xác nhận ở GATE 2.

## 5. Dùng lại được gì trong repo

| Cần | Đã có | Ghi chú |
|---|---|---|
| Gọi LLM | Port `AiProvider` của `packages/ai-core`: một lần gọi, trả JSON theo schema, không cho AI dùng tool (ADR-0039, ADR-0041) | Bên gọi phải tự kiểm JSON. Provider API mặc định hạn 300 giây, 16.384 token output |
| Key AI | `resolveForUser(userId, feature)`: key cá nhân, chưa có thì dùng key chung của app (ADR-0040, ADR-0052) | Thêm một mã vào `SHARED_KEY_FEATURES`. Đường đi của nội dung: mục 6, "Ràng buộc LLM" |
| Lưu token Slack | Kernel `SecretCipher`, đã dùng cho Jira PAT (ADR-0043) | Thêm một không gian tên, bảng riêng của tool; chủ thể gồm người và workspace |
| Kết nối theo từng người | Mẫu Jira của worklog-assistant: dán token, kiểm danh tính, gắn cố định với tài khoản app, báo nhập lại khi hỏng | Theo mẫu, không import: tool không được import tool khác |
| Cấp tool cho member | `GRANTABLE_TOOLS` với `scope: "none"`, route `self` cho dữ liệu của chính mình (ADR-0031) | Quyền xem channel do token Slack của từng người quyết định |
| Việc dài chạy nền | Hàng đợi bền của translator (ADR-0012) là mẫu, không phải hàng đợi dùng chung | Tool phải có hàng đợi và worker riêng, đơn giản hơn |
| Báo tiến độ lên web | SSE `ChangeSignals` (ADR-0037) | Tín hiệu chỉ chứa tên chủ đề, gửi riêng cho một người được |
| AI không được tự hành động | ADR-0046: AI trả dữ liệu có cấu trúc, code kiểm | Ở đây code kiểm mã tin mà AI dẫn có thật trong dữ liệu đã đọc |
| Hiện nội dung lạ trên web | Luật ADR-0014 (lọc HTML, giới hạn loại link, CSP) | |

**Chưa có:** kết nối Slack (cần port và fake trước, adapter thật sau); chia nội dung dài thành nhiều phần rồi gộp cho bài tóm tắt (cách chia ở `core-translate` chỉ dành cho dịch).

## 6. Ràng buộc

### Slack

**Mức chắc của bảng này:** phiên làm việc không mở được `docs.slack.dev` và `slack.com` (mạng chặn). Nội dung lấy từ kết quả tìm kiếm giới hạn trong domain chính thức của Slack, **chưa đọc trang gốc**. Coi tất cả là "Cần kiểm chứng" trước khi dựa vào để thiết kế.

| Chủ đề | Tài liệu nói gì (theo kết quả tìm kiếm) | Hệ quả | Nguồn |
|---|---|---|---|
| User token và bot token | User token đọc được mọi channel công khai và channel riêng tư mà người đó ở trong. Bot chỉ đọc được nơi bot đã được thêm vào | Ủng hộ đề xuất dùng user token: không phải mời bot vào từng channel | [Tokens](https://docs.slack.dev/authentication/tokens/), [conversations.history](https://docs.slack.dev/reference/methods/conversations.history/) |
| Đọc thread | Với thread trong channel, tài liệu yêu cầu user token; bot token không đủ quyền | Thêm một lý do chọn user token | [conversations.replies](https://docs.slack.dev/reference/methods/conversations.replies/) |
| Scope đọc tin và thread | `channels:history` (công khai), `groups:history` (riêng tư) | Không xin scope ghi | như trên |
| Scope danh sách channel, tên người | `channels:read`, `groups:read`, `users:read` | Tổng cộng 5 scope chỉ đọc cho MVP | [users.conversations](https://docs.slack.dev/reference/methods/users.conversations/), [users.info](https://docs.slack.dev/reference/methods/users.info/) |
| Link tới tin gốc | `chat.getPermalink` không cần scope | | [chat.getPermalink](https://docs.slack.dev/reference/methods/chat.getPermalink/) |
| Giới hạn tần suất, app nội bộ | Tier 3 (từ 50 lần gọi/phút), tối đa khoảng 1.000 tin mỗi lần. Hai trang phương thức ghi app nội bộ giữ Tier 3 | Đủ dùng | [Thay đổi 2025-05-29](https://docs.slack.dev/changelog/2025/05/29/rate-limit-changes-for-non-marketplace-apps/), [conversations.history](https://docs.slack.dev/reference/methods/conversations.history/) |
| Giới hạn tần suất, app phân phối thương mại ngoài Marketplace | 1 lần gọi/phút, 15 tin mỗi lần | Nếu app bị xếp loại này thì 1.000 tin mất hơn 1 giờ, tool không dùng được | như trên |
| App nội bộ tạo **sau** 2025-05-29 | Các đoạn trích không thống nhất: có đoạn nói mọi app nội bộ, có đoạn chỉ nhắc app tạo trước ngày này | App của user sẽ là app mới, nên phải đo thật | [Làm rõ 2025-06-03](https://docs.slack.dev/changelog/2025/06/03/rate-limits-clarity/) |
| Token cho nhiều người | Mỗi người tự cho phép thì có token riêng. Redirect URL phải là HTTPS. Có ngoại lệ `localhost` khi bật PKCE, và bật PKCE thì không tự tắt lại được. Refresh token của app bật PKCE hết hạn sau 30 ngày | App LAN chạy HTTP nên không dùng OAuth thông thường cho member được ngay | [OAuth](https://docs.slack.dev/authentication/installing-with-oauth/), [PKCE](https://docs.slack.dev/authentication/using-pkce/) |
| Đọc quyền thật của token | Response của Web API có header `x-oauth-scopes` liệt kê scope của token; `auth.test` trả `url`, `team_id`, `user_id` | Kiểm được quyền và workspace ngay lúc lưu token. Nguồn về header là trang cũ, và chưa rõ Slack có tự thêm scope nền như `identify` không | [auth.test](https://docs.slack.dev/reference/methods/auth.test/), [OAuth scopes (cũ)](https://api.slack.com/legacy/oauth-scopes) |
| Cài cho cả tổ chức Enterprise | Phải bật trong app và có Org Admin duyệt; app có một token cho nhiều workspace. Chưa thấy câu nào khẳng định cho user token | Không cần cho MVP; là đường mở về sau | [Cài cho cả tổ chức](https://docs.slack.dev/enterprise/migrating-to-organization-wide-deployment/) |
| Cài ở cấp workspace | Nút cài một lần trong trang quản lý app chỉ cho token của workspace **gốc** (nơi tạo app). Mỗi workspace có token riêng, kèm `team_id` | Hợp với thiết kế mỗi workspace một token | [Phân phối app](https://docs.slack.dev/app-management/distribution/) |
| Cài cùng một app ở workspace thứ hai | Phải bật phân phối rồi cài qua OAuth, **kể cả khi hai workspace cùng một tổ chức Enterprise**. Redirect phải là HTTPS | Tài liệu tìm được không ủng hộ việc dán tay token thứ hai từ trang quản lý app. Bật phân phối còn có thể đưa app vào mức 1 lần gọi/phút | [Phân phối app](https://docs.slack.dev/app-management/distribution/), [OAuth](https://docs.slack.dev/authentication/installing-with-oauth/) |
| Liệt kê channel | `users.conversations` với token cấp workspace trả channel của workspace đó và bỏ qua `team_id` | Gọi một lượt cho mỗi token rồi ghép danh sách | [users.conversations](https://docs.slack.dev/reference/methods/users.conversations/) |
| Nhận biết tổ chức và workspace | Workspace thuộc Enterprise có `enterprise_id` không đổi. Kiểu dữ liệu `auth.test` của SDK có `url`, `team_id`, `enterprise_id`, `is_enterprise_install`, đều có thể vắng. Không rõ `url` là domain workspace hay domain tổ chức | Đối chiếu domain bằng `url` kèm hai mã này, không chỉ bằng chuỗi domain | [Enterprise](https://docs.slack.dev/enterprise/developing-for-enterprise-orgs/), [AuthTestResponse](https://docs.slack.dev/tools/node-slack-sdk/reference/web-api/type-aliases/AuthTestResponse/) |
| Channel dùng chung | `is_org_shared`: chung giữa các workspace trong một tổ chức. `is_ext_shared`: chung với tổ chức khác (Slack Connect) | Phân biệt được hai trường hợp ở spike. Không tìm thấy tài liệu về dạng permalink khi có nhiều workspace | [Conversation object](https://docs.slack.dev/reference/objects/conversation-object/) |
| Giới hạn IP dùng token | App có thể khai danh sách IP được dùng token; nơi khác gọi thì bị từ chối | Lớp bảo vệ thêm khi token lộ, nếu máy chạy app ra Internet bằng IP cố định | [Security](https://docs.slack.dev/concepts/security/) |
| Hạn token | Không hết hạn nếu không bật xoay vòng; bật thì 12 giờ hết hạn và không tắt lại được | MVP không bật, nên token lộ là rủi ro lâu dài: cần nút Xoá và hướng dẫn thu hồi | [Token rotation](https://docs.slack.dev/authentication/using-token-rotation/) |
| Lịch sử tin | Gói miễn phí chỉ xem được 90 ngày gần nhất, tin quá 1 năm bị xoá | Đủ cho kỳ nghỉ thông thường | [Giới hạn gói miễn phí](https://slack.com/help/articles/27204752526611-Feature-limitations-on-the-free-version-of-Slack) |
| Điều khoản API và LLM | Cấm dùng dữ liệu Slack để huấn luyện LLM. Các hạn chế lưu trữ tìm được nói về app cung cấp cho tổ chức **khác** | Chưa thấy điều cấm app nội bộ gửi tin tới LLM để tóm tắt, nhưng chưa đọc toàn văn | [Điều khoản API](https://slack.com/terms-of-service/api), [Cập nhật 2025-05](https://docs.slack.dev/changelog/2025/05/29/tos-updates/) |
| Duyệt app | Mặc định thành viên tự cài được. Workspace Owner có thể bật chế độ phải duyệt; khi đó app tự tạo cũng phải gửi yêu cầu. Thêm scope thì phải duyệt lại | User cho biết cài được ngay, nhưng cài cấp tổ chức cần Org Admin. Xin đủ 5 scope một lần | [Duyệt app](https://slack.com/help/articles/222386767-Manage-app-approval-for-your-workspace) |

**Cách lấy token cho member** (chưa cần chọn ở MVP):
1. OAuth với địa chỉ HTTPS nội bộ: member dễ dùng nhất, nhưng phải có chứng chỉ. Lộ trình worklog-assistant đã quyết bỏ HTTPS.
2. Mỗi member tự tạo app từ manifest mẫu rồi dán token: không cần HTTPS, nhưng nhiều bước, và mỗi app có thể phải duyệt riêng.
3. PKCE với `localhost`: địa chỉ quay về trỏ vào máy của member, nơi không chạy Bridge Tools, nên không dùng thẳng được.

### Chỉ đọc (user yêu cầu, bắt buộc)

Nhiều lớp, để một lớp hỏng thì app vẫn không ghi được lên Slack:

1. **App Slack chỉ xin 5 user scope đọc.** Không bot, không scope ghi, không nhận event. Đây là lớp mạnh nhất vì do Slack chặn.
2. **App kiểm scope thật của token lúc lưu.** Có scope ngoài danh sách cho phép thì từ chối và nói rõ scope thừa. Không đọc được danh sách scope thì cũng từ chối. Kiểm lại trước mỗi lần tạo memo.
3. **Port Slack chỉ có thao tác đọc,** không có hàm gửi hay sửa.
4. **Danh sách method cố định:** `auth.test`, `users.conversations`, `conversations.history`, `conversations.replies`, `users.info`, `chat.getPermalink`. Method khác bị chặn trước khi gửi; có test giữ danh sách này. `chat.getPermalink` chỉ lấy link, không gửi tin.

Giữ token an toàn:

- Niêm phong khi lưu, không vào log, không trả lại web (chỉ dạng che). Chỉ gửi tới host API của Slack cố định trong code, không đi theo redirect.
- Nút Xoá chỉ xoá token trong app. Hướng dẫn phải chỉ thêm cách gỡ app hoặc thu hồi token trên Slack, vì app không gọi method thu hồi.

Manifest đề xuất (chưa cài thử; tên trường scope theo [App manifest](https://docs.slack.dev/reference/app-manifest/)):

```yaml
display_information:
  name: Catchup Read Only
oauth_config:
  scopes:
    user:
      - channels:read
      - groups:read
      - channels:history
      - groups:history
      - users:read
```

Không bật `org_deploy_enabled`, phân phối hay PKCE khi chưa chọn cách lấy token thứ hai ở phần dưới.

Trước khi bấm cài, kiểm màn hình xin quyền của Slack chỉ liệt kê quyền xem. Token chỉ dán vào app, không dán vào chat, issue hay file trong repo.

### Nhiều workspace trong một domain

**Lời user:**
- "Nhiều workspace nhưng cùng 1 app slack. Do chanel thuộc 2 workspace khác nhau nhưng cùng 1 domain slack".
- "Cài workspace. Trước đây tôi cài hai workspace và app load chanel của hai workspace đó cho tôi chọn".

**Chưa rõ:** app trước đây có phải chính app Slack này không, dùng user token hay bot token, lấy token bằng cách nào. Hai workspace nhiều khả năng cùng một tổ chức Enterprise, nhưng đây vẫn là suy luận và MVP không phụ thuộc vào nó.

**Thiết kế chính: mỗi workspace một token** (đề xuất):

- Một màn chọn channel cho cả hai workspace, có nhãn workspace, như user đã quen. Chọn 4–5 channel cho một memo gộp.
- Channel luôn được định danh kèm workspace. App dùng đúng token của workspace đó để đọc.
- Admin cấu hình domain được phép cộng danh sách workspace. Lúc lưu, app hỏi Slack token thuộc workspace nào; ngoài danh sách thì từ chối. Domain phải khớp đúng, không nhận domain gần giống. Link tin gốc cũng phải thuộc domain được phép.
- Một workspace lỗi thì memo vẫn ra, và dòng độ phủ ghi rõ channel nào thiếu.
- **Gỡ workspace:** app hỏi xác nhận, dừng memo đang chạy có channel ở đó, ngừng đọc và xoá mọi token của workspace đó. Memo cũ giữ nguyên, có nhãn "workspace đã gỡ", chủ tự xoá. Token trên Slack vẫn sống tới khi được thu hồi ở đó.

Cài cấp tổ chức (một token cho mọi workspace) là đường mở về sau, không thiết kế trước cho nó.

**Lấy token của workspace thứ hai** là điểm chưa chắc nhất:

| Cách | Được gì | Vướng gì |
|---|---|---|
| **a. Một app, dán tay token thứ hai** | Đúng ý "cùng 1 app", ít việc nhất | Tài liệu tìm được chỉ nói trang quản lý app cho token của workspace gốc. Phải thử mới biết |
| **b. Hai app Slack từ cùng một manifest,** mỗi workspace một app | Mỗi app cài ở workspace gốc của nó nên có token để dán. Không cần phân phối, OAuth hay HTTPS. Người dùng Bridge Tools không thấy khác biệt | Khác ý "cùng 1 app" của user, cần user đồng ý |
| c. Một app, OAuth qua HTTPS | Cách chuẩn của Slack | Cần địa chỉ HTTPS và bật phân phối; có nguy cơ rơi vào mức 1 lần gọi/phút |
| d. Một app, OAuth với `localhost` + PKCE | Không cần HTTPS; dùng được cho admin vì admin mở app ngay trên máy chạy app | Không tự tắt PKCE được, có thể vẫn phải bật phân phối, phải cho phép lại định kỳ nếu dùng refresh token; member qua LAN không dùng được |

**Khuyến nghị:** thử a ở spike. Không được thì dùng b, vì giữ được cách dán token và tránh rủi ro tần suất. Chỉ xét c, d khi bắt buộc phải là một app.

### Ràng buộc LLM

Nội dung Slack chỉ được đi tới LLM do khách hàng cung cấp, qua gateway đã cấu hình. Đã kiểm trong code:

- `resolveForUser` luôn trả base URL của app, dù dùng key cá nhân hay key chung, và không đọc lựa chọn provider: `apps/app/src/contexts/ai-secrets/application/ai-secrets.ts:239-251`.
- Bản thân hàm này **không chọn provider**. Việc không đi qua `claude` CLI là do composition root nối với `AnthropicApiProvider`, như Worklog: `apps/app/src/composition-root.ts:982-988` và `:1704`. Tool mới phải nối cùng cách, có test giữ, và không có đường dự phòng sang CLI.
- Base URL là **một** giá trị chung của app. Admin đổi giá trị này thì nội dung Slack sẽ đi tới nơi mới.

**Domain của khách hàng khác:** hai workspace hiện tại cùng domain nên rủi ro thấp. Nếu sau này thêm một domain thuộc khách hàng khác, nội dung của họ sẽ đi vào LLM của khách hàng hiện tại. Lúc đó phải hỏi lại phép; vì vậy domain thứ hai để ngoài MVP.

### Dữ liệu và bảo mật
- Memo nằm trong `app.db` và đi vào bản sao lưu khi deploy (ADR-0027). Xoá memo trên web không xoá khỏi bản sao lưu cũ. Người có quyền trên máy chạy app vẫn đọc được file.
- Qua LAN, app chạy HTTP: token member dán vào đi dạng rõ trên mạng. MVP dùng `localhost` nên chưa gặp.

## 7. Dữ kiện / Giả định / Cần kiểm chứng

### Dữ kiện
Lời user, 2026-12-23:
- Dùng trên web, một mình trước, nội dung tiếng Việt.
- LLM do khách hàng cung cấp và được phép dùng cho nội dung Slack.
- Một Slack app, một domain Slack, channel nằm ở hai workspace; admin thêm được workspace.
- Workspace không có nút tóm tắt AI.
- Cài được app ngay, ở cấp workspace.
- Trước đây từng cài một app vào hai workspace, và app đó hiện channel của cả hai để chọn.
- Mỗi lần cần đọc 4–5 channel, không có tin nhắn riêng.

Từ repo: các khối ở mục 5 có trong code hoặc ADR; chưa có kết nối Slack nào.

### Giả định

| # | Giả định | Rủi ro | Cách kiểm |
|---|---|---|---|
| A1 | Gateway đang cấu hình trong Bridge Tools chính là LLM của khách hàng | **Cao** | Câu hỏi 1 |
| A2 | Lấy được user token ở **cả hai** workspace mà không cần HTTPS | **Cao** | Spike: thử cách a, không được thì cách b (mục 6). Chỉ ghi được/không và số channel thấy ở mỗi workspace |
| A3 | App được tính là app nội bộ, tần suất Tier 3 | **Cao** | Spike: gọi thật, chỉ ghi mã lỗi và số đếm. Đo lại nếu phải bật phân phối |
| A4 | LLM nhận ra đúng "việc đang chờ tôi" từ tin tiếng Việt viết tắt, nói trống | **Cao** | Chạy trên một kỳ nghỉ đã qua, user chấm theo G2, G3 |
| A5 | Máy chạy app gọi ra được API Slack | Trung bình | Spike, chạy cả từ Task Scheduler |
| A6 | Kiểm được scope thật của token | Trung bình | Spike: đọc header, so với 5 scope đã xin |

### Cần kiểm chứng
- Toàn bộ bảng Slack ở mục 6: đọc lại trang gốc khi truy cập được.
- Trả lời mới trong thread **bắt đầu trước kỳ nghỉ** có hiện ra khi lấy tin theo khoảng ngày không. Nếu không, memo sẽ sót đúng loại tin quan trọng, và phải đọc lùi thêm một đoạn trước ngày nghỉ. Kiểm ở spike.
- Trang cài app có hiện user token để copy không. Kiểm khi cài.
- Domain do `auth.test` trả và domain của link tin gốc khi có nhiều workspace. Kiểm ở spike.
- Có channel nào dùng chung giữa hai workspace không (`is_org_shared`, `is_ext_shared`). Nếu có, danh sách phải bỏ trùng.
- Số tin, số thread, tổng độ dài của 4–5 channel thật trong một kỳ nghỉ. Kiểm ở spike bằng số đếm; quyết định cỡ mỗi phần và trần.

## 8. Rủi ro và phản biện

### Rủi ro

| Rủi ro | Giảm bằng |
|---|---|
| **Sót hoặc hiểu sai việc của tôi.** Người dùng tin memo và không đọc lại | Danh sách nhắc tên do code lọc; dòng độ phủ; link ở mỗi ý; phần nào lỗi thì nói rõ là memo thiếu. Danh sách nhắc tên không bắt được lời gọi không gắn @ |
| **Tin nhắn chứa lệnh nhắm vào AI** (prompt injection) | Đưa tin vào như dữ liệu, AI không có tool, đầu ra theo schema. Link do code dựng từ mã tin, không lấy link AI viết. Vẫn còn rủi ro memo bị bóp méo nội dung |
| **Quá nhiều tin cho một lần gọi** | Chia thành nhiều phần, giữ mã tin gốc, có trần và báo trước khi vượt. Cách gộp: mục 10 |
| **Đọc Slack lâu.** Mỗi thread cần ít nhất một lần gọi: 200 thread khoảng 4 phút ở mức 50 lần/phút | Chạy nền, hiện tiến độ, chờ đúng thời gian Slack yêu cầu khi bị giới hạn |
| **Nội dung Slack nằm lại ở máy chủ app** | Không lưu tin gốc, không ghi nội dung vào log, memo xoá được. |
| **Member đọc memo có channel riêng tư của người khác** | Memo chỉ chủ đọc được, kể cả admin cũng không xem qua web; mỗi người dùng token của mình; không dùng chung cache giữa hai người; không có chia sẻ ở MVP |
| **Không lấy được token của workspace thứ hai** | Thử ở spike trước khi làm màn hình; đường lui là mỗi workspace một app từ cùng manifest |
| Nội dung khách hàng khác đi vào LLM hiện tại (thấp, chỉ khi thêm domain khác) | Domain thứ hai ngoài MVP; hỏi lại phép trước khi thêm |
| **Nội dung đi tới LLM ngoài phép** | Chỉ dùng provider API qua gateway đã cấu hình, không có đường dự phòng (mục 6) |
| **Token bị lộ hoặc có quyền ghi** | Các lớp chỉ đọc và cách giữ token ở mục 6 |

### Phản biện

1. **Slack có tính năng tương tự nhưng workspace này không có** (lời user). Nếu sau này workspace được nâng gói thì nên so lại trước khi đầu tư Giai đoạn 2 ([hướng dẫn AI của Slack](https://slack.com/help/articles/25076892548883-Guide-to-AI-features-in-Slack)).
2. **Tần suất dùng thấp.** Một người chỉ dùng sau mỗi kỳ nghỉ. Vì vậy MVP phải nhỏ, và chỉ mở rộng khi G4 đạt hoặc có member cần.
3. **Memo nghe hợp lý nhưng thiếu còn tệ hơn không có memo.** Danh sách nhắc tên và dòng độ phủ không nên bị cắt khỏi MVP.
4. **Danh sách nhắc tên không đủ để thay memo.** Nó chỉ bắt được tin có gắn @, nên giá trị chính vẫn nằm ở phần AI và phải thử phần này sớm.

## 9. Câu hỏi mở

**Chặn lộ trình**
1. Địa chỉ AI đang cấu hình trong Bridge Tools có đúng là LLM của khách hàng không? Nếu không, tool cần cấu hình AI riêng và phạm vi MVP lớn hơn.
2. Nếu Slack không cho lấy token thứ hai từ cùng một app, bạn có chấp nhận tạo **hai app Slack giống hệt nhau**, mỗi workspace một app không? Trong Bridge Tools vẫn chỉ có một màn chọn channel. Nếu còn nhớ: app trước đây tự lấy token qua nút đăng nhập Slack, hay bạn dán token?

**GATE 2**

3. Đồng ý hướng A ở mục 10 không?
4. Đồng ý đề xuất ở mục 4 không: một memo gộp 4–5 channel qua các workspace theo 5 nhóm, danh sách nhắc tên, dòng độ phủ, không lưu tin gốc, memo giữ tới khi bạn xoá?
5. Khi gỡ một workspace: ngừng đọc và xoá token của workspace đó, giữ memo cũ cho chủ tự xoá. Đồng ý không?

**Không chặn MVP**

6. Khi mở cho member: dựng HTTPS nội bộ, hay mỗi người tự tạo app và dán token?

## 10. Phương án

Ba hướng khác nhau ở **chỗ nào có thể làm mất thông tin**. Cả ba dùng chung phần kết nối Slack chỉ đọc, danh sách nhắc tên, dòng độ phủ và link do code dựng.

### Hướng A — AI rút từng ý, code gộp
Chia tin của mọi channel thành nhiều phần, cố giữ trọn mỗi thread. Với mỗi phần, AI trả danh sách ý: nhóm, nội dung, mã tin gốc. Code kiểm mã tin, xếp vào 5 nhóm, sắp theo thời gian. Không có bước AI nào tóm lại bản tóm tắt.

### Hướng B — Tóm từng channel, rồi AI gộp
AI viết memo cho từng channel, sau đó một lần gọi nữa gộp thành memo chung.

### Hướng C — Code lọc trước, AI chỉ đọc phần đã lọc
Code giữ lại tin nhắc tên, thread mình tham gia, tin có từ khoá như "deadline", "chốt". AI chỉ đọc phần này.

| | A. Rút ý, code gộp | B. Tóm rồi AI gộp | C. Lọc trước |
|---|---|---|---|
| Rủi ro sót việc | **Thấp nhất:** AI chỉ có thể sót ở một bước (rút ý) | Cao hơn: sót ở cả bước tóm lẫn bước gộp | **Cao nhất:** tin không khớp luật bị bỏ mà người dùng không biết |
| Chi phí gọi AI | Trung bình: đọc mọi tin một lần | Cao nhất: như A, thêm lần gộp | Thấp nhất |
| Chất lượng đọc | Có thể có ý trùng, hoặc quyết định cũ nằm cạnh quyết định mới | **Mạch lạc nhất** | Gọn nhưng thiếu bối cảnh |
| Giá trị tới sớm nhất | Memo một channel; thêm channel chỉ là thêm phần | Memo một channel; nhiều channel phải làm thêm bước gộp | Danh sách lọc, chưa cần AI |
| Nội dung gửi tới LLM | Mọi tin trong khoảng đã chọn | Mọi tin trong khoảng đã chọn | Ít nhất |
| Công sức tương đối | Vừa | Vừa đến lớn | Vừa, cộng việc chỉnh luật lâu dài |

### Điều khó đảo ngược
- **Memo lưu thành danh sách ý có mã tin gốc, hay thành đoạn văn.** Có danh sách ý thì sau này vẫn thêm được bước viết mạch lạc, đánh dấu đã xử lý, hoặc lọc theo channel. Lưu đoạn văn thì khó tách ngược lại. A lưu sẵn dạng danh sách ý.
- **Dữ liệu gắn với workspace, mỗi người một token cho mỗi workspace:** làm từ đầu, như mục 6.
- **Scope của app:** thêm sau thì mỗi người phải cho phép lại ở từng workspace.
- **Bật PKCE hoặc xoay vòng token:** không tự tắt lại được trên Slack.
- Cỡ mỗi phần, câu lệnh cho AI và số channel đều đổi được sau.

### Khuyến nghị: hướng A

**Lý do:** sót việc là rủi ro lớn nhất, và A chỉ có một bước AI có thể sót. Mỗi ý gắn với mã tin nên kiểm được bằng link. Thêm channel hay workspace không đổi cách gộp. Điểm yếu là ý trùng hoặc quyết định đã bị thay: MVP hiện ngày và sắp theo thời gian; nếu dùng thật thấy rối thì thêm một bước AI **chỉ nối các ý liên quan, không được xoá ý**.

Phần tốt của C vẫn được dùng: danh sách nhắc tên là lọc bằng code, nhưng để bổ sung chứ không quyết định AI được đọc gì.

**Thứ tự cắt lát đề xuất** (chi tiết ở chế độ `roadmap`):
1. **Spike trên máy thật,** chỉ in trạng thái và số đếm: lấy token của cả hai workspace, tần suất, scope, thread cũ, khối lượng tin.
2. **Một workspace, một channel, trọn đường:** token → đọc → memo có link, nhắc tên và độ phủ. Dữ liệu đã gắn workspace, domain đầu tiên do admin nhập. **Cổng dùng thật:** chạy trên một kỳ nghỉ đã qua, chấm G2 và G3. Không đạt thì sửa cách rút ý trước khi làm tiếp.
3. **4–5 channel ở cả hai workspace trong một memo.** Từ đây dùng được sau kỳ nghỉ thật.
4. **Admin thêm và gỡ workspace trên web.** Xong bước này là đủ MVP. Bước 2 và 3 đã dùng danh sách này, chỉ chưa có đủ thao tác quản lý.

Làm một channel trước để kiểm chất lượng rút ý sớm nhất. Rủi ro lấy token ở workspace thứ hai đã được spike trả lời trước đó.

## 11. Điều chỉnh sau khi cố vấn kỹ thuật soát (2026-12-23, đề xuất, chờ GATE 2)

Khi khác với các mục trên thì theo mục này; gộp vào các mục trên ở bước lộ trình. Thông tin Slack ở đây cũng lấy từ kết quả tìm kiếm, chưa đọc trang gốc.

- **Token workspace thứ hai:** thêm cách e: một app, bật phân phối (không đưa lên Marketplace), OAuth với redirect `https://localhost`, người dùng dán lại URL có `code` vào Bridge Tools. Cần kiểm chứng Slack nhận redirect này. Hai workspace cùng `enterprise_id` thì ưu tiên e, không thì b (hai app cùng manifest). Lưu kết nối theo `(người, workspace)`, tách khỏi cách lấy token.
- **Giới hạn tần suất:** app dùng trong tổ chức Enterprise đã tạo ra nó có thể vẫn được tính là nội bộ dù đã bật phân phối. Đo ở spike, sau khi bật.
- **Chống sót việc (hướng A):** AI phải trả phán quyết cho từng thread, kể cả "không có gì"; code đối chiếu đủ mã, thiếu thì hỏi lại một lần rồi ghi vào dòng độ phủ. Tin nhắc tên không được ý nào dẫn tới thì hiện riêng. Prompt có danh tính của người dùng (mã Slack, tên, cách gọi).
- **Thread cũ:** đọc lùi thêm một số ngày để bắt trả lời mới trong thread bắt đầu trước kỳ nghỉ; dòng độ phủ ghi rõ giới hạn.
- **Khoá gateway:** admin xác nhận gateway được nhận nội dung Slack; tool so dấu vân base URL trước mỗi lần gọi, lệch thì dừng. Dấu vân không khoá được model phía sau gateway.
- **Giới hạn channel:** user token đọc được mọi channel người đó thấy; app tự chặn, chỉ đọc channel đã chọn.
- **Chạy nền:** không làm hàng đợi bền ở MVP. Chạy trong process, một memo mỗi lúc; app khởi động lại thì memo dở được đánh dấu gián đoạn để chạy lại.
- **Spike:** thử chất lượng AI trên một kỳ nghỉ đã qua trước khi làm giao diện; vẫn sót việc "đang chờ tôi" sau khi sửa prompt thì dừng.
