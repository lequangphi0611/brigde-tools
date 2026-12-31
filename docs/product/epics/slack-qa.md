# Epic: Hỏi đáp trên Slack bằng chat (slack-qa)

Trạng thái: draft (discovery, chưa có phương án và lộ trình)
Ngày: 2026-12-31
Loại: epic trong tool Slack Catchup đã có. Vision gốc: `docs/product/tools/slack-catchup/vision.md`, lộ trình gốc: `docs/product/tools/slack-catchup/roadmap.md`.

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-31 | Ý tưởng, nguyên văn: "Slack: buils server mcp và chat bot. Để chat bot làm theo user yêu cầu. Ví dụ tôi muốn hỏi là trong thread a mọi người đã chốt gì, chat bot đọc thread và sumarize lại, tôi hỏi sumarize nội dung về rules x vào ngày hôm qua... các kịch bản hỏi bạn expand ra. Tôi muốn có chat bot như vậy á" | user |
| 2026-12-31 | Hỏi trên web, trong tool slack-catchup. Giữ chỉ đọc và chỉ LLM của khách hàng | user (chọn A) |
| 2026-12-31 | MCP là nội bộ: "Ý tôi là mcp gửi tôil để con bot trong bride tool sử dụng". Hiểu là chỉ bot trong Bridge Tools dùng, không phải Claude Code hay Claude Desktop | user; cách hiểu của orchestrator |
| 2026-12-31 | Đã dùng slack-catchup với dữ liệu thật: "Dùng rồi nội dung meno ok" | user |

Dòng cuối là bằng chứng dùng thật ở mức định tính. User không đưa số chấm G1–G3 và không nói đã thử mấy workspace, nên cổng dùng thật của slack-catchup vẫn chưa có số.

## 1. Vấn đề

- **Của ai:** người có nhiều channel và thread trên Slack, cần một câu trả lời cụ thể.
- **Đau ở đâu:** memo trả lời "kỳ nghỉ vừa rồi có gì". Nó không trả lời được "thread này chốt gì" hay "hôm qua nói gì về rule X". Muốn biết thì phải tự mở Slack đọc lại.
- **Hiện xoay xở thế nào, bao lâu một lần:** chưa biết (câu hỏi 5).

**Người dùng:** bản đầu là admin, vì tool chỉ mở cho admin. Member để sau, theo mốc M4 của lộ trình gốc.

## 2. Mục tiêu đo được

Mọi ngưỡng là **đề xuất**, user chưa duyệt.

| # | Tín hiệu | Cách đo | Ngưỡng đề xuất |
|---|---|---|---|
| Q1 | Câu trả lời đúng với tin gốc | 10 câu hỏi thật đầu tiên, user mở link nguồn, đếm ý sai | Tối đa 1 ý sai; không ý nào nói "đã chốt" khi chưa chốt |
| Q2 | Không sót quyết định khi hỏi một thread | 5 thread user đã biết kết quả | 0 quyết định bị sót |
| Q3 | Biết nói "không tìm thấy" | 3 câu hỏi về điều chắc chắn không có trong phần đã đọc | 3/3 không bịa |
| Q4 | Nhanh hơn tự đọc | App đo từ lúc gửi tới lúc có câu trả lời | Một thread: dưới 45 giây. Một channel, một ngày: dưới 2 phút |
| Q5 | Được dùng lại | Số ngày có hỏi trong 2 tuần đầu (số đếm, không ghi nội dung) | Từ 4 ngày trở lên |

## 3. Kịch bản hỏi

"Đọc được" nghĩa là đủ với 5 scope hiện có: `channels:read`, `groups:read`, `channels:history`, `groups:history`, `users:read`.

| # | Kịch bản và câu ví dụ | Dữ liệu cần | Đọc được? | Độ khó | Đề xuất |
|---|---|---|---|---|---|
| K1 | **Thread chốt gì.** "Trong thread này mọi người chốt gì?" | Trọn thread | Có | Thấp | MVP |
| K2 | **Thread: ai làm gì, hạn nào.** "Ai nhận việc gì, bao giờ xong?" | Trọn thread, tên người | Có | Thấp | MVP |
| K3 | **Thread: còn gì chưa thống nhất.** "Còn điểm nào chưa chốt, đang chờ ai?" | Trọn thread | Có | Vừa: phải phân biệt đề xuất với quyết định | MVP |
| K4 | **Channel theo thời gian.** "Hôm qua channel này có gì?" | Channel đã chọn, khoảng ngày | Có | Thấp: gần với memo | MVP |
| K5 | **Chủ đề và thời gian.** "Tóm nội dung về rule X hôm qua" | Channel đã chọn, khoảng ngày, chủ đề | Có, trong phạm vi đã chọn | Vừa: cùng chủ đề nhưng khác từ | MVP |
| K6 | **Hỏi tiếp.** "Ai phản đối ý đó?" | Phạm vi và câu trả lời trước, đọc lại tin | Có | Vừa: phụ thuộc cách lưu (câu hỏi 4) | MVP, giữ nguyên phạm vi của câu trước |
| K7 | **Việc chờ tôi.** "Tuần này có gì đang chờ tôi trả lời?" | Channel đã chọn, danh tính của tôi | Có | Vừa: memo đã làm phần này | Sau; trước mắt dùng memo |
| K8 | **Tôi đã hứa gì.** "Tôi đã nhận làm gì mà chưa báo xong?" | Tin tôi viết và trả lời sau đó | Có, một phần | Cao: việc có thể xong ở nơi khác | Sau |
| K9 | **Theo người.** "A nói gì về việc deploy tuần này?" | Channel đã chọn, lọc theo người | Có | Vừa: trùng tên; dễ thành theo dõi đồng nghiệp | Sau, chỉ hỏi kèm chủ đề |
| K10 | **Diễn biến một quyết định.** "Vì sao đổi từ cách A sang B?" | Nhiều thread, có khi nhiều channel, khoảng dài | Có, tốn nhiều lần gọi | Cao: sót một thread là kể sai | Sau |
| K11 | **Soạn nháp trả lời.** "Viết giúp câu trả lời, tôi tự gửi" | Thread đã đọc | Có | Thấp | Sau. App chỉ cho copy, không gửi |
| K12 | **Tìm trên toàn Slack.** "Ở đâu từng nói về rule X?" | API tìm kiếm | **Không** | Cao, thêm quyền | Ngoài phạm vi |

Tin nhắn riêng, nội dung file, ảnh và thẻ của bot hiện không đọc được. Câu trả lời phải nói rõ khi phần đã đọc có tin không có chữ.

### Chọn thread bằng cách nào

| Cách | Được | Mất |
|---|---|---|
| **Dán link Slack** | Chính xác, không cần đoán; đủ mã channel và thread | Phải mở Slack để copy |
| Chọn channel, ngày, rồi chọn thread trong danh sách | Không cần rời app | Thêm màn; phải hiện chữ tin gốc trong app |
| Mô tả bằng lời ("thread về deploy hôm qua") | Tự nhiên nhất | Phải đọc cả channel trước; dễ nhầm thread |

**Đề xuất:** MVP dùng dán link. Mô tả bằng lời thì trả lời như K5, kèm link các thread liên quan.

Một điểm kỹ thuật phải xử lý: link tin có thể mang host tổ chức, còn app lưu host từng workspace (đo ở `docs/features/170-slack-check/spec.md`). Vì vậy host của link không đủ để biết workspace; phải tra mã channel trong danh sách channel của người hỏi.

## 4. Phạm vi

| MVP | Giai đoạn 2 | Ngoài phạm vi |
|---|---|---|
| Trang chat trong tool, chỉ admin | Cấp cho member (cùng M4) | Mọi thao tác ghi lên Slack |
| Hỏi một thread bằng link: K1, K2, K3 | K7 việc chờ tôi, K8 đã hứa gì | Bot nằm trong Slack |
| Hỏi channel đã chọn theo ngày, có thể kèm chủ đề: K4, K5 | K9 theo người, K10 diễn biến | Tìm toàn Slack (K12), kho lưu tin |
| Hỏi tiếp trong cùng phạm vi: K6 | K11 nháp trả lời để copy | Tin nhắn riêng, file, ảnh |
| Mỗi ý có link tin gốc; luôn hiện đã đọc gì, thiếu gì | Hỏi thêm từ một memo có sẵn | MCP cho client bên ngoài app |
| Dừng được câu đang chạy; xoá được chat (nếu có lưu) | | Channel chung với tổ chức ngoài |

## 5. Ràng buộc

### Giữ nguyên, muốn đổi phải hỏi user

| Luật | Nguồn | Hệ quả cho chat |
|---|---|---|
| Chỉ đọc, 5 scope, danh sách method cố định | ADR-0070 | Mọi kịch bản MVP làm được mà không thêm scope |
| Nội dung Slack chỉ tới gateway đã xác nhận, không qua `claude` CLI | ADR-0071 | Mọi lần gọi AI của chat, kể cả bước hiểu câu hỏi, phải qua khoá này |
| Không lưu tin gốc | ADR-0072, ADR-0073 | Lịch sử chat không chứa tin gốc. Câu trả lời của AI là nội dung dẫn xuất, giống memo (câu hỏi 4) |
| Chỉ đọc channel người dùng đã chọn | Hướng dẫn tool, ADR-0070 lớp 5 | Xem ngay dưới |
| Chặn channel chung với tổ chức ngoài, kể cả khi Slack không nói rõ | ADR-0071, "Bổ sung 176" | Link tới thread ở channel đó cũng bị từ chối, trước khi đọc tin |
| Chỉ admin | `ADMIN_ONLY_TOOLS` | Không đổi ở MVP |

**Chat tự chọn channel có phá luật không? Có**, nếu AI tự quyết đọc channel nào. Hai việc sau thì không phá: user dán link (là chỉ đích danh một thread), và user chọn channel trên màn hình. Nếu user gõ tên channel trong câu hỏi, code có thể đối chiếu tên với danh sách rồi **hỏi lại để xác nhận**; đọc ngay không hỏi là nới luật (câu hỏi 1).

### Dùng lại được gì

| Cần | Đã có |
|---|---|
| Đọc channel theo ngày, chờ khi Slack giới hạn | `readChannelTranscript`, `SlackCallBudget`. Hiện chỉ lấy trả lời **trong** khoảng ngày |
| Đọc trọn một thread | Port có `replies`. Chưa có đường đọc cả thread từ tin đầu |
| Mã tin, đối chiếu, link do code dựng | Khuôn của memo (ADR-0072) |
| Song song tối đa 3, chờ gateway, đếm token | `MemoAiCalls`, đang viết riêng cho memo |
| Khuôn chat: AI trả dữ liệu có cấu trúc, code kiểm và thực thi | Chat của worklog-assistant (ADR-0046, "Bổ sung 101"). Chỉ tham khảo, tool không import tool khác |

### AI core hiện tại

- Port `AiProvider` là **một lần gọi, không tool, không nhiều lượt, không streaming** (ADR-0039).
- ADR-0041 cấm `tools` và `tool_choice` trong request, có test giữ. ADR-0046 đã xét và loại cách "nhiều lượt có tool" cho worklog.
- Muốn AI tự gọi thao tác đọc theo kiểu tool use thì phải sửa AI core và ADR-0041. Đây là phần dùng chung với các tool khác.
- Gateway trỏ tới model không phải của Anthropic (`gpt-6-luna`, đo ở `docs/features/172-memo-merge-trial/spec.md`). Tài liệu LiteLLM mô tả việc chuyển đổi tham số `tools` giữa các nhà cung cấp ([ánh xạ tham số](https://docs.litellm.ai/docs/anthropic_unified/messages_to_responses_mapping)), nhưng gateway này có hỗ trợ hay không thì **chưa biết**.

## 6. MCP nội bộ: dữ kiện và đánh đổi

Chưa chọn ở bước này; để phần phương án.

**Tách hai thứ:** *bộ thao tác đọc* (đọc thread, đọc channel theo ngày, tra tên người) là thứ bot cần. *MCP* là một cách chuẩn để đưa bộ thao tác đó cho nhiều ứng dụng AI cùng dùng: ứng dụng chủ tạo client nối tới từng server ([kiến trúc MCP](https://modelcontextprotocol.io/docs/2026-07-28/learn/architecture)).

| | Gọi thẳng trong process | MCP nội bộ |
|---|---|---|
| Khả năng của bot | Như nhau | Như nhau: vẫn là các thao tác đó |
| Khi chỉ một bot dùng | Đủ | Thêm một lớp giao thức mà chưa có bên thứ hai dùng |
| Dependency | Không thêm | Thêm thư viện MCP, hoặc tự viết giao thức (repo chưa có) |
| Bảo mật | Dùng các lớp chặn đang có | Nếu mở cổng hay process riêng thì có thêm một cửa vào nơi giữ token Slack |
| Lợi về sau | Phải bọc thêm nếu mở cho client khác | Sẵn cho client khác, nhưng user đã nói chỉ bot nội bộ dùng |

- **MCP không thay cho tool use.** Model vẫn phải tự quyết gọi thao tác nào, nên vẫn vướng giới hạn của AI core ở mục 5.
- **Có đường không cần tool use:** AI đọc câu hỏi và trả ra phạm vi có cấu trúc, code đọc Slack, rồi AI trả lời. Số lần gọi cố định. Đổi lại, bot không tự lần thêm sang thread khác.
- Slack có MCP server chính thức, gồm cả công cụ gửi tin và cần scope tìm kiếm ([tổng quan](https://docs.slack.dev/ai/slack-mcp-server/)). Không hợp với luật chỉ đọc 5 scope hiện tại.

## 7. Tìm theo chủ đề: đọc rồi lọc, hay API tìm kiếm

**Mức chắc của cột phải:** phiên này không mở được `docs.slack.dev`. Nội dung lấy từ kết quả tìm kiếm, chưa đọc trang gốc: **Cần kiểm chứng**.

| | Đọc khoảng ngày ở channel đã chọn | API tìm kiếm của Slack |
|---|---|---|
| Quyền | 5 scope hiện có | Thêm scope `search:read…`. Phải nới danh sách cho phép (quyết định của user, ADR-0070), cài lại hai app và dán lại token |
| Phạm vi | Đúng channel đã chọn | Rộng hơn channel đã chọn; phải lọc sau khi Slack đã trả về |
| Bắt được chủ đề khi khác từ | AI đọc nội dung nên có thể bắt được | Tuỳ cách Slack tìm, chưa rõ |
| Khoảng dài, nhiều channel | Chậm, tốn token | Nhanh hơn |
| Tình trạng | Đã chạy thật | `search.messages` là phương thức cũ, Slack khuyên thay ([trang phương thức](https://docs.slack.dev/reference/methods/search.messages/)). Bản mới `assistant.search.context` có giới hạn riêng khoảng 10 lần/phút mỗi người; các trang nói **không thống nhất** về việc có trả channel riêng tư không ([Real-time Search](https://docs.slack.dev/apis/web-api/real-time-search-api/)) |

**Nhận định:** các ví dụ của user ("hôm qua") có khoảng ngày hẹp, nên đọc rồi lọc là đủ cho MVP. Hai channel đã đo đều là channel riêng tư, đúng chỗ API mới chưa rõ.

## 8. Chi phí và thời gian một câu hỏi

Số đo thật duy nhất, từ spec 170 và 172, một workspace:

- Một channel, 7 tin và 4 thread: 8 lần gọi Slack, 4,5 giây.
- Hai channel, hai ngày, 159 tin và 27 thread: 43 lần gọi Slack, không bị giới hạn; ở lần chạy lại, 4 lần gọi AI, 79 giây. Lúc đó AI chưa gọi song song.

Suy ra, **chưa đo**:

- **Một thread:** vài lần gọi Slack và ít nhất một lần gọi AI. Rẻ nhất, nên làm trước.
- **Một channel theo ngày:** mỗi thread có hoạt động tốn một lần gọi Slack. Memo đang đọc lùi 30 ngày để bắt thread cũ, nên hỏi "hôm qua" vẫn phải tải tin gốc của 30 ngày.
- **Hỏi tiếp:** nếu không giữ tin thì phải đọc lại Slack mỗi lượt. Giữ tin trong bộ nhớ một thời gian ngắn sẽ nhanh hơn, và vẫn không ghi xuống đĩa.
- **Tần suất:** chat và memo dùng chung giới hạn của Slack và gateway. Cần luật khi memo đang chạy, và trần số lần gọi AI cho mỗi câu.

## 9. Dữ kiện / Giả định / Cần kiểm chứng

### Dữ kiện
- Các quyết định của user ở Nhật ký.
- Memo chấm ở một workspace: 0 việc bị thiếu, 0 sai trong 10 ý, 2 ý mờ nhẹ (`docs/features/172-memo-merge-trial/spec.md`). Đây là kết quả của lệnh chấm thử, không phải của cổng dùng thật.
- AI core không có tool use; repo chưa có thư viện MCP (mục 5, 6).
- "Hỏi thêm về memo" đã nằm ở Giai đoạn 2 của vision gốc. "Tìm kiếm toàn bộ Slack" và "tự trả lời thay người dùng" nằm ngoài phạm vi.
- "Chatbot" trong `docs/product/epics/platform.md` là bot hướng dẫn dùng app, không phải epic này.

### Giả định

| # | Giả định | Rủi ro | Cách kiểm |
|---|---|---|---|
| A1 | AI phân biệt đúng "đã chốt" với "mới đề xuất" trong tiếng Việt viết tắt | **Cao** | Spike: 5 thread user đã biết kết quả, user chấm (Q2) |
| A2 | AI chịu nói "không tìm thấy" thay vì đoán | **Cao** | Spike: 3 câu hỏi không có đáp án (Q3) |
| A3 | User hỏi đủ thường để đáng làm | **Cao** | Hỏi user (câu hỏi 5), rồi đo Q5 |
| A4 | Thời gian chờ chấp nhận được | Vừa | Đo cùng spike |
| A5 | AI hiểu đúng ngày và phạm vi từ câu hỏi tự do | Vừa | Hiện lại phạm vi đã hiểu; đếm số lần user phải sửa |
| A6 | Gateway hỗ trợ tool use | **Cao, chỉ khi chọn hướng cần tool use** | Một lần gọi thử không có dữ liệu Slack |
| A7 | Dán link không quá phiền | Thấp | Dùng thử |

### Cần kiểm chứng
- Tài liệu Slack về tìm kiếm (mục 7): đọc trang gốc khi truy cập được.
- Dạng link khi copy từ Slack: tin đầu thread, trả lời trong thread, từng workspace. Thử với vài link thật, chỉ báo lại cấu trúc.
- Độ dài của thread dài nhất user muốn hỏi. Một phần gửi AI hiện khoảng 40.000 ký tự; dài hơn phải chia, dễ mất mạch quyết định.

## 10. Rủi ro và phản biện

### Rủi ro

| Rủi ro | Giảm bằng |
|---|---|
| **Trả lời trôi chảy nhưng sai, nhất là "đã chốt"** | Mỗi ý phải dẫn mã tin có thật, code kiểm; ý không có nguồn thì bỏ. Tách "đã chốt" với "đang đề xuất" |
| **Không thấy bị hiểu là không có** | Mẫu câu cố định: "không tìm thấy trong phần đã đọc", kèm channel, khoảng ngày và phần chưa đọc được. Do code dựng, không để AI tự nói |
| **Tin nhắn chứa lệnh nhắm vào AI** | Bước chọn phạm vi chỉ thấy câu hỏi của user, không thấy tin Slack, nên tin nhắn không mở rộng được phạm vi đọc. Nếu AI tự gọi thao tác sau khi đã đọc tin thì mất lớp chặn này. Câu trả lời là chữ thường, link do code dựng. Nội dung vẫn có thể bị bóp méo |
| **Câu sai kéo dài qua các lượt** | Lượt sau đọc lại tin gốc, không chỉ dựa vào câu trả lời trước |
| **Lịch sử chat thành kho nội dung Slack** | Câu hỏi 4; xoá được; không vào log. Bản sao lưu cũ vẫn giữ, như memo |
| **Thành công cụ theo dõi đồng nghiệp (K9)** | Để sau; bắt buộc kèm chủ đề, chỉ trong channel đã chọn |

### Phản biện

1. **Đổi mục đích của tool.** Slack Catchup sinh ra cho lúc nghỉ về, dùng ít. Chat là việc hằng ngày. Điều này chữa được điểm yếu "tần suất thấp" của vision gốc, nhưng nhu cầu hằng ngày mới chỉ là lời muốn, chưa có số.
2. **"Bot làm theo mọi yêu cầu" quá to.** Phần chắc giá trị là hỏi một thread: rẻ, đọc trọn được, user kiểm được ngay. Nên làm K1–K3 trước.
3. **MCP không làm bot thông minh hơn.** Khi chỉ một bot nội bộ dùng, nó thêm lớp mà không thêm khả năng (mục 6). Thứ user cần là bộ thao tác đọc và một bot biết dùng chúng.
4. **Có cách đơn giản hơn cho một phần nhu cầu:** nút "Tóm thread này" với ô dán link, không cần chat. Nó phủ K1–K3 nhưng không hỏi tiếp được. Nên là một phương án để so.
5. **Cổng dùng thật của memo chưa có số.** Chat dùng lại cùng phần đọc và cùng model, nên lỗi sót ở memo sẽ theo sang. Nhận xét "ok" đủ để bắt đầu discovery; Q1–Q3 vẫn phải chấm riêng.

## 11. Đề xuất thuật ngữ (chưa thêm vào từ vựng)

- **Câu hỏi Slack:** một lượt hỏi của người dùng trong chat.
- **Phạm vi hỏi:** một thread, hoặc các channel cùng khoảng ngày mà câu hỏi được phép đọc.
- **Câu trả lời có nguồn:** câu trả lời mà mỗi ý dẫn tới tin gốc đã kiểm.

## 12. Câu hỏi mở

Câu 1–3 chặn việc chọn phương án.

1. **Bot được đọc tới đâu?** (a) Chỉ thread bạn dán link và channel bạn chọn; (b) bạn gõ tên channel, bot hỏi lại rồi mới đọc; (c) bot tự chọn trong mọi channel bạn thấy. *Khuyến nghị: (a) cho MVP, (b) thêm sau. (c) phá luật "chỉ đọc channel đã chọn" và gửi nhiều nội dung hơn tới LLM.*
2. **MCP là bắt buộc, hay chỉ cần bot có đủ thao tác đọc?** *Khuyến nghị: chỉ cần thao tác đọc, gọi thẳng trong app. Khi có ứng dụng thứ hai cần dùng thì bọc MCP sau.*
3. **Bản đầu gồm những câu hỏi nào?** *Khuyến nghị: K1–K6, làm K1–K3 trước. Việc chờ tôi, theo người, diễn biến và nháp trả lời để sau.*
4. **Có lưu lịch sử chat không?** (a) Lưu câu hỏi, câu trả lời và link nguồn tới khi bạn xoá, như memo; (b) không lưu, đóng trang là mất. *Khuyến nghị: (a). Cả hai cách đều không lưu tin gốc.*
5. **Tuần vừa rồi bạn đã phải tự mở Slack tìm lại mấy lần, và để trả lời câu gì?** *Khuyến nghị: đưa 3–5 câu thật, bỏ tên riêng, để làm bộ chấm thử. Nếu dưới một lần mỗi tuần thì nên làm bản nhỏ "Tóm thread này" trước.*
