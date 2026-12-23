# Vision — Slack Catchup (tên tạm, tool trong Bridge Tools)

- Trạng thái: draft (discovery, chờ user trả lời mục 9)
- Ngày: 2026-12-23
- Loại: tool mới trong app "Bridge Tools" (ADR-0017, ADR-0028), slug tạm `slack-catchup`

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-23 | Hướng: tool trong Bridge Tools, chọn channel + khoảng ngày nghỉ, đọc memo trên web. Bot trong Slack để sau | user |
| 2026-12-23 | Ban đầu chỉ user (admin) dùng, sau đó có thể cấp thêm cho member | user |
| 2026-12-23 | Nội dung tiếng Việt, không cần dịch | user |

**Chưa chốt:** được gửi nội dung Slack tới Claude hay không (đã hỏi, chưa có câu trả lời); mọi mục ghi "đề xuất" bên dưới.

## 1. Vấn đề

**Lời user:** "Khi tôi nghỉ làm trong 1 khoảng thời gian thì tôi muốn có 1 con bot khi tôi gửi thông tin chanel thì nó giúp chắc lọc, memo thông tin rõ ràng để tôi hiểu nhanh và bắt đầu làm việc."

- **Của ai:** người vừa nghỉ về, có nhiều tin chưa đọc.
- **Việc cần xong:** biết mình phải làm gì trước và điều gì đã đổi, rồi bắt đầu làm. Tóm tắt channel chỉ là phương tiện.
- **Hiện xoay xở thế nào, mất bao lâu:** chưa biết (câu hỏi 5).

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

| MVP (đề xuất) | Giai đoạn 2 | Ngoài phạm vi |
|---|---|---|
| Admin dán user token Slack của mình; niêm phong khi lưu; có nút Thay/Xoá | Member tự kết nối Slack (cách lấy token: mục 6) | Gửi tin, thả reaction hay đánh dấu đã đọc trên Slack |
| Chọn **một** channel (công khai hoặc riêng tư mà mình ở trong) + từ ngày đến ngày | Nhiều channel trong một memo; nhớ nhóm channel hay dùng | Đọc channel mà người dùng không có quyền xem |
| Đọc tin và thread trong khoảng đó | Tin nhắn riêng và nhóm (DM) | Kho lưu trữ hay tìm kiếm toàn bộ Slack |
| Memo theo 5 nhóm (dưới bảng), mỗi ý có link tới tin gốc | Hỏi thêm về memo; đánh dấu đã xử lý | Tự tạo ticket, tự trả lời thay người dùng |
| Danh sách "Tin nhắc tên bạn" do **code** lọc, luôn hiện đủ, không phụ thuộc AI | Nội dung file, ảnh đính kèm | Dịch |
| Dòng độ phủ: đã đọc bao nhiêu tin, bao nhiêu thread, phần nào không đọc được | Bot trong Slack; memo tự chạy theo lịch | |
| Lưu memo, chỉ chủ memo xem, xoá được; **không** lưu tin gốc | Chia sẻ memo | |

**Cấu trúc memo (đề xuất của orchestrator, user chưa duyệt):** việc đang chờ tôi / quyết định đã chốt / thay đổi deadline, phạm vi / vấn đề còn mở / nên biết.

**Bản nhỏ nhất dùng thật được:** một người, một channel, một khoảng ngày, một memo có link. Nhiều channel đứng đầu Giai đoạn 2; nếu user thường phải đọc nhiều channel sau mỗi kỳ nghỉ (câu hỏi 4) thì nên kéo lên MVP.

## 5. Dùng lại được gì trong repo

| Cần | Đã có | Ghi chú |
|---|---|---|
| Gọi Claude | Port `AiProvider` của `packages/ai-core`: một lần gọi, trả JSON theo schema, không cho AI dùng tool (ADR-0039, ADR-0041) | Bên gọi phải tự kiểm JSON. Provider API mặc định hạn 300 giây, 16.384 token output |
| Key AI | `resolveForUser(userId, feature)`: key cá nhân, chưa có thì dùng key chung của app (ADR-0040, ADR-0052) | Thêm một mã vào `SHARED_KEY_FEATURES`; admin tắt được key chung riêng cho tool này |
| Lưu token Slack | Kernel `SecretCipher`, đã dùng cho Jira PAT (ADR-0043) | Thêm một không gian tên, bảng riêng của tool |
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
| Scope danh sách channel, tên người | `channels:read`, `groups:read`, `users:read` | Tổng cộng 5 scope chỉ đọc cho MVP. DM cần thêm `im:*`, `mpim:*` | [users.conversations](https://docs.slack.dev/reference/methods/users.conversations/), [users.info](https://docs.slack.dev/reference/methods/users.info/) |
| Link tới tin gốc | `chat.getPermalink` không cần scope | | [chat.getPermalink](https://docs.slack.dev/reference/methods/chat.getPermalink/) |
| Giới hạn tần suất, app nội bộ | Tier 3 (từ 50 lần gọi/phút), tối đa khoảng 1.000 tin mỗi lần. Hai trang phương thức ghi app nội bộ giữ Tier 3 | Đủ dùng | [Thay đổi 2025-05-29](https://docs.slack.dev/changelog/2025/05/29/rate-limit-changes-for-non-marketplace-apps/), [conversations.history](https://docs.slack.dev/reference/methods/conversations.history/) |
| Giới hạn tần suất, app phân phối thương mại ngoài Marketplace | 1 lần gọi/phút, 15 tin mỗi lần | Nếu app bị xếp loại này thì 1.000 tin mất hơn 1 giờ, tool không dùng được | như trên |
| App nội bộ tạo **sau** 2025-05-29 | Các đoạn trích không thống nhất: có đoạn nói mọi app nội bộ, có đoạn chỉ nhắc app tạo trước ngày này | App của user sẽ là app mới, nên phải đo thật | [Làm rõ 2025-06-03](https://docs.slack.dev/changelog/2025/06/03/rate-limits-clarity/) |
| Token cho nhiều người | Mỗi người tự cho phép thì có token riêng. Redirect URL phải là HTTPS. Có ngoại lệ `localhost` khi bật PKCE, và bật PKCE thì không tự tắt lại được | App LAN chạy HTTP nên không dùng OAuth thông thường cho member được ngay | [OAuth](https://docs.slack.dev/authentication/installing-with-oauth/), [PKCE](https://docs.slack.dev/authentication/using-pkce/) |
| Hạn token | Không hết hạn nếu không bật xoay vòng; bật thì 12 giờ hết hạn và không tắt lại được | MVP không bật, nên token lộ là rủi ro lâu dài: cần nút Xoá và hướng dẫn thu hồi | [Token rotation](https://docs.slack.dev/authentication/using-token-rotation/) |
| Lịch sử tin | Gói miễn phí chỉ xem được 90 ngày gần nhất, tin quá 1 năm bị xoá | Đủ cho kỳ nghỉ thông thường | [Giới hạn gói miễn phí](https://slack.com/help/articles/27204752526611-Feature-limitations-on-the-free-version-of-Slack) |
| Điều khoản API và LLM | Cấm dùng dữ liệu Slack để huấn luyện LLM. Các hạn chế lưu trữ tìm được nói về app cung cấp cho tổ chức **khác** | Chưa thấy điều cấm app nội bộ gửi tin tới LLM để tóm tắt, nhưng chưa đọc toàn văn | [Điều khoản API](https://slack.com/terms-of-service/api), [Cập nhật 2025-05](https://docs.slack.dev/changelog/2025/05/29/tos-updates/) |
| Duyệt app | Mặc định thành viên tự cài được. Workspace Owner có thể bật chế độ phải duyệt; khi đó app tự tạo cũng phải gửi yêu cầu. Thêm scope thì phải duyệt lại | Có thể bị chặn ngay từ đầu. Xin đủ 5 scope một lần | [Duyệt app](https://slack.com/help/articles/222386767-Manage-app-approval-for-your-workspace) |

**Cách lấy token cho member** (chưa cần chọn ở MVP):
1. OAuth với địa chỉ HTTPS nội bộ: member dễ dùng nhất, nhưng phải có chứng chỉ. Lộ trình worklog-assistant đã quyết bỏ HTTPS.
2. Mỗi member tự tạo app từ manifest mẫu rồi dán token: không cần HTTPS, nhưng nhiều bước, và mỗi app có thể phải duyệt riêng.
3. PKCE với `localhost`: địa chỉ quay về trỏ vào máy của member, nơi không chạy Bridge Tools, nên không dùng thẳng được.

### Dữ liệu và bảo mật
- Nội dung đi từ Slack về máy chạy app, rồi tới Claude qua gateway LiteLLM đã cấu hình. **Chưa có xác nhận là được phép** (câu hỏi 1). Quyết định cho phép lưu prompt thô ở Prompt Coach không bao gồm nội dung Slack.
- Memo nằm trong `app.db` và đi vào bản sao lưu khi deploy (ADR-0027). Xoá memo trên web không xoá khỏi bản sao lưu cũ. Người có quyền trên máy chạy app vẫn đọc được file.
- Qua LAN, app chạy HTTP: token member dán vào đi dạng rõ trên mạng. MVP dùng `localhost` nên chưa gặp.

## 7. Dữ kiện / Giả định / Cần kiểm chứng

### Dữ kiện
- User muốn hướng web, dùng một mình trước, nội dung tiếng Việt (lời user, 2026-12-23).
- User **nhớ là** tạo được app bằng manifest cho một workspace; chưa thử cài thật (lời user, 2026-12-23).
- Các khối dùng lại ở mục 5 có trong code hoặc ADR của repo. Repo chưa có kết nối Slack nào.
- Mỗi lần gọi `claude -p` để dịch mất 100–150 giây trên máy thật (ADR-0012). Memo dài phải chạy nền, không giữ request chờ.

### Giả định

| # | Giả định | Rủi ro | Cách kiểm |
|---|---|---|---|
| A1 | Công ty cho gửi nội dung Slack tới Claude qua gateway đang dùng | **Cao** | Hỏi người có thẩm quyền |
| A2 | User cài được app với 5 scope user token | **Cao** | Cài thử, chưa cần code |
| A3 | App nội bộ mới tạo được Tier 3 | **Cao** | Spike: gọi thật, chỉ ghi mã lỗi và số đếm |
| A4 | AI nhận ra đúng "việc đang chờ tôi" từ tin tiếng Việt viết tắt, nói trống | **Cao** | Thử prompt trên một kỳ nghỉ đã qua, sau khi có A1; chấm theo G2, G3 |
| A5 | Tính năng tóm tắt có sẵn của Slack không đủ dùng | **Cao** | User thử trên một channel thật (câu hỏi 3) |
| A6 | Việc quan trọng nằm trong channel, không nằm trong DM | Trung bình | Câu hỏi 4 |
| A7 | Key AI user nói tới là key đã cấu hình trong Bridge Tools | Thấp | Câu hỏi 7 |

### Cần kiểm chứng
- Toàn bộ bảng Slack ở mục 6: đọc lại trang gốc khi truy cập được.
- Trả lời mới trong thread **bắt đầu trước kỳ nghỉ** có hiện ra khi lấy tin theo khoảng ngày không. Nếu không, memo sẽ sót đúng loại tin quan trọng, và phải đọc lùi thêm một đoạn trước ngày nghỉ. Kiểm ở spike.
- Trang cài app có hiện user token để copy sau khi cài không. Kiểm khi cài thử.
- Số tin, số thread mỗi ngày của channel thật. Kiểm ở spike bằng số đếm.

## 8. Rủi ro và phản biện

### Rủi ro

| Rủi ro | Giảm bằng |
|---|---|
| **Sót hoặc hiểu sai việc của tôi.** Người dùng tin memo và không đọc lại | Danh sách nhắc tên do code lọc; dòng độ phủ; link ở mỗi ý; phần nào lỗi thì nói rõ là memo thiếu. Danh sách nhắc tên không bắt được lời gọi không gắn @ |
| **Tin nhắn chứa lệnh nhắm vào AI** (prompt injection) | Đưa tin vào như dữ liệu, AI không có tool, đầu ra theo schema. Link do code dựng từ mã tin, không lấy link AI viết. Vẫn còn rủi ro memo bị bóp méo nội dung |
| **Quá nhiều tin cho một lần gọi** | Chia theo thread và theo ngày, tóm từng phần rồi gộp; giữ mã tin gốc qua mỗi bước; có trần và báo trước khi vượt. Gộp nhiều tầng làm tăng khả năng sót |
| **Đọc Slack lâu.** Mỗi thread cần ít nhất một lần gọi: 200 thread khoảng 4 phút ở mức 50 lần/phút | Chạy nền, hiện tiến độ, chờ đúng thời gian Slack yêu cầu khi bị giới hạn |
| **Nội dung Slack nằm lại ở máy chủ app** | Không lưu tin gốc, không ghi nội dung vào log, memo xoá được. Thời hạn tự xoá: câu hỏi 6 |
| **Member đọc memo có channel riêng tư của người khác** | Memo chỉ chủ đọc được, kể cả admin cũng không xem qua web; mỗi người dùng token của mình; không dùng chung cache giữa hai người; không có chia sẻ ở MVP |
| **Channel chung với khách hàng** | Hỏi riêng trong câu hỏi 1; có thể phải chặn loại channel này |

### Phản biện

1. **Slack có thể đã làm sẵn việc này.** Hướng dẫn của Slack mô tả tóm tắt một channel theo tin chưa đọc, 7 ngày gần nhất, hoặc **khoảng ngày tự chọn** trên desktop ([hướng dẫn AI](https://slack.com/help/articles/25076892548883-Guide-to-AI-features-in-Slack)). Theo trang thay đổi gói, tóm tắt hội thoại có từ gói Pro; recap hằng ngày cần Business+ ([thay đổi gói](https://slack.com/help/articles/39264531104275-Updates-to-feature-availability-and-pricing-for-Slack-plans)). Cách này không cần tạo app, và nội dung không đi thêm qua gateway của ta. Hai điểm có thể thua: tiếng Việt không có trong danh sách ngôn ngữ tìm thấy (danh sách có thể đã cũ), và nó tóm tắt channel chứ không chia theo "việc đang chờ tôi".
2. **Còn một đường không cần viết tool:** Slack có [MCP server chính thức](https://docs.slack.dev/ai/slack-mcp-server/) đọc được channel và thread bằng user token, có thể nối với Claude. Vẫn cần A1 và A2. Cách này hợp để thử chất lượng memo trước khi xây.
3. **Tần suất dùng thấp.** Một người chỉ dùng sau mỗi kỳ nghỉ. Công sức xây hợp lý hơn nếu còn dùng sau cuối tuần, sau ngày họp dày, hoặc nhiều member cùng dùng.
4. **Memo nghe hợp lý nhưng thiếu còn tệ hơn không có memo.** Vì vậy danh sách nhắc tên và dòng độ phủ không nên bị cắt khỏi MVP.

**Kết luận discovery:** chưa nên viết code. Làm trước ba việc không cần code: hỏi quyền gửi dữ liệu, thử tóm tắt có sẵn của Slack trên một channel thật, cài thử app chỉ đọc. Nếu bản của Slack đủ dùng thì **không làm tool này**. Nếu không đủ và hai việc kia thông, làm spike rồi tới MVP một channel.

## 9. Câu hỏi mở

**Chặn quyết định**
1. Công ty có cho gửi nội dung Slack (cả channel riêng tư) tới Claude qua gateway đang dùng không? Channel có khách hàng tham gia thì sao? Nếu chưa rõ, ai trả lời được?
2. Bạn thử tạo app từ manifest và cài vào workspace được không, hay phải chờ admin Slack duyệt?
3. Workspace đang dùng gói nào, có nút tóm tắt channel không? Nếu có, thử với khoảng ngày của kỳ nghỉ gần nhất: thiếu gì so với điều bạn cần?

**Ảnh hưởng phạm vi MVP**

4. Sau một kỳ nghỉ bạn thường phải đọc mấy channel? Việc giao cho bạn có hay nằm trong tin nhắn riêng không?
5. Hiện bạn bắt kịp bằng cách nào và mất khoảng bao lâu?
6. Năm nhóm của memo ở mục 4 có đúng ý bạn không? Memo giữ đến khi bạn xoá, hay tự xoá sau một thời gian?

**Không chặn**

7. Key AI bạn nói tới là key đã cấu hình trong Bridge Tools, đúng không?
8. Khi mở cho member, bạn chấp nhận dựng HTTPS nội bộ, hay để mỗi người tự tạo app và dán token?

## Phương án

Viết ở chế độ `options`, sau khi có câu trả lời mục 9.
