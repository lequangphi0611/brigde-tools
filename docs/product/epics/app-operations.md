# Epic: Vận hành app khi dữ liệu và số người dùng tăng (app-operations)

Trạng thái: approved (2026-12-29)
Ngày: 2026-12-29
Loại: epic nền tảng, dùng chung mọi tool. Bản thiết kế: canvas "Khu vận hành Bridge Tools", https://claude.ai/artifact/3dZvVCnrQo15UpjSqD4sP9 (riêng tư của user).

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-29 | Lý do làm: DB tăng (30 MB sau gần một tháng), 20 người sắp lên 50, sợ máy chậm; cần trang tổng hợp để tìm việc tối ưu. Làm đủ bốn phần (đo, nhìn, dọn, góp ý và nhắn tin), thứ tự do orchestrator chọn | user |
| 2026-12-29 | Theo dõi **mức B**: số lượt và số lỗi theo người, tool, ngày; chi tiết chỉ ghi cho lỗi (giờ, người, tool, mã lỗi, không nội dung). Mức C (nhật ký từng thao tác) chỉ làm nếu dùng thật thấy B không đủ. | user |
| 2026-12-29 | Dọn issue đã đóng: xoá nội dung và bản dịch, giữ hàng issue, tiêu đề, link. Luật đầy đủ ở mục 4 | user |
| 2026-12-29 | **Không làm:** tạm dừng một tool của người lâu không dùng, và "Xin dùng lại". Chỉ hiện danh sách, dẫn sang màn Thành viên có sẵn | user |
| 2026-12-29 | Board không ai mở 30 ngày: app chỉ gợi ý; admin chọn tạm dừng quét hoặc gỡ | user |
| 2026-12-29 | **Nhiều trang, mỗi trang một nhiệm vụ**, không gom vào một trang | user |
| 2026-12-29 | Góp ý có ghi tên; trạng thái cộng một câu trả lời, không chat. Nhắn tin hai mức. Gửi qua Slack hay email để sau | user |
| 2026-12-29 | Ngưỡng nghẽn, cách báo, thời gian giữ ở mục 4: lấy theo khuyến nghị, xem lại sau hai tuần dùng thật | user đồng ý |
| 2026-12-29 | **Bỏ** trang "App ghi gì về tôi" cho member (thay ý "công khai với member app đo gì" đã đồng ý trước đó). Phạm vi đo mức B không đổi | user |
| 2026-12-29 | Duyệt lộ trình mục 6 (bốn mốc), chạy bằng `/campaign` với hai phiên | user |
| 2026-12-30 | Thêm story 233: thu hồi tin đã gửi, làm trước màn hình của 223 | user |
| 2026-12-31 | Thêm story 234: trang Lỗi biết đã báo ai, lúc nào; làm trước khi deploy mốc 2 | user |
| 2026-12-30 | Sao lưu hỏng một lần mà còn bản tốt chưa quá 26 giờ thì chỉ nêu ở trang Cần xử lý, chưa thông báo (nới so với mục 4) | user đồng ý |

## 1. Vấn đề

| # | User cần | Hiện trạng trong code |
|---|---|---|
| V1 | Biết ai dùng tool gì, ai lâu không vào | Chỉ có lần đăng nhập cuối, mà phiên sống 30 ngày nên không nói lên việc có dùng hay không |
| V2 | Biết request nào nghẽn, ai hay lỗi, lúc nào | `RequestRateMeter` chỉ giữ 60 giây trong RAM; lỗi chỉ nằm trong file log |
| V3 | DB không phình mãi | Bản dịch và bộ đệm `translation` không bao giờ dọn |
| V4 | Nghe góp ý, nhắn cho member | Chưa có chỗ nào trong app |

## 2. Phản biện đã nêu

- 30 MB mỗi tháng thì dung lượng **chưa phải vấn đề gấp**. Vì vậy đo trước, dọn sau.
- App không tính trước được máy có chịu nổi 50 người. Chỉ cho thấy máy nặng lên bao nhiêu khi thêm từng nhóm.
- App chưa lưu lúc issue đóng. Phải ghi sớm (229), nếu không tới lúc dọn sẽ không biết issue đã đóng bao lâu.
- Dữ liệu vừa dọn vẫn nằm trong các bản sao lưu cho tới khi bản cũ bị thay (ADR-0062), nên ổ đĩa không trống ngay.

## 3. Mục tiêu đo được

| # | Tín hiệu | Cách biết |
|---|---|---|
| M-1 | Có người báo "app lỗi", admin nói được nguyên nhân và ai bị trong vài phút, không mở file log | User ghi lại mỗi lần |
| M-2 | Quyết định mời thêm người dựa trên số đo máy | User ghi lại khi mời nhóm kế |
| M-3 | Dung lượng DB ngừng tăng đều sau khi bật dọn | Trang Dữ liệu |
| M-4 | Góp ý được trả lời, không trôi trong chat | Trang Góp ý |

## 4. Luật đã chốt

**Có dùng:** mở màn hình khi tab đang hiện, hoặc thao tác. Request nền không tính. Tính riêng từng tool. "Chưa bắt đầu" = được cấp quá 7 ngày mà chưa dùng; "Lâu không dùng" = 30 ngày. Admin chỉnh được hai mốc.

**Lỗi:** tính lỗi hệ thống, hệ ngoài, trang web hỏng ở máy member. Lỗi do người dùng nhập chỉ nổi lên khi một người gặp cùng lỗi từ 3 lần trong ngày. Lỗi trùng lúc hệ ngoài đang hỏng thì nói rõ là trùng, không kết luận người dùng sai.

**Nghẽn (chỉnh được):** app có trên 5% request chậm hơn 2 giây; hàng đợi dịch có job chờ quá 15 phút; hệ ngoài lỗi trên 5% số lần gọi trong 1 giờ.

**Báo:** số đếm ở menu. Việc nặng (hệ ngoài hỏng kéo dài, sao lưu lỗi, ổ đĩa sắp đầy) thêm thông báo trên máy chạy app, tối đa một lần mỗi ngày cho mỗi vấn đề.

**Giữ:** chi tiết lỗi 30 ngày, số đếm theo ngày 12 tháng, tự xoá.

**Dọn issue đã đóng:** một con số chung toàn app, **mặc định tắt**, gợi ý 30 ngày, thấp nhất 14. Bật lần đầu phải xem trước số issue và dung lượng rồi xác nhận. Miễn issue đang có người Ghim hoặc Quan tâm. Mở lại issue đã dọn không được coi là issue mới. Kèm dọn bộ đệm bản dịch cũ. Không bao giờ tự xoá dữ liệu cá nhân (Todo, bộ rule, lịch sử log work, memo Slack).

**Board không ai mở 30 ngày:** tạm dừng quét thì giữ dữ liệu và quyền xem; quét lại thì không báo dồn.

**Góp ý:** nút ở mọi trang; loại (báo lỗi, đề xuất) và ô chữ; tự kèm tool và trang; nhắc không dán nội dung issue. Trạng thái: Đã nhận, Đang làm, Đã xong, kèm một câu trả lời.

**Nhắn tin:** tới một người, nhiều người, hoặc mọi người dùng một tool. "Thông tin" nằm trong mục thông báo; "Quan trọng" là thanh ngang tới khi bấm "Đã hiểu". Admin xem được ai đã đọc. Có nút "Chép tin nhắn" cho người không mở app.

## 5. Các trang

Nhóm menu **Vận hành** (chỉ admin): Cần xử lý, Mức sử dụng, Lỗi, Tốc độ, Dữ liệu, Góp ý, Nhắn tin. Member có thêm: Góp ý của tôi. Trang tình trạng của translator (`/status`) giữ nguyên, làm trang chi tiết.

## 6. Lộ trình

`b` = phần không giao diện, `f` = phần giao diện của cùng story. Cỡ là ước lượng trước khi có spec.

### Mốc 1 — Bắt đầu đo

| # | Story | Phần | Cỡ | Phụ thuộc |
|---|---|---|---|---|
| 220 | Đếm lượt dùng theo người, tool, ngày, và số người dùng cùng lúc cao nhất. Phần `f` chỉ gửi tín hiệu dùng, không có màn hình | b, f | M | – |
| 221 | Ghi lỗi có giờ, người, tool, mã lỗi; gồm trang web hỏng ở máy member; tự xoá sau 30 ngày | b, f | M | – |
| 222 | Đo tốc độ theo giờ: request chậm, lần gọi hệ ngoài lỗi, thời gian chờ dịch; CPU, RAM, ổ đĩa, dung lượng DB theo ngày | b | M | – |
| 229 | Ghi lúc issue đóng. Issue đã đóng từ trước thì tính từ ngày bắt đầu ghi, để không dọn nhầm | b | S | – |

**Xong khi:** đã deploy và số liệu thật bắt đầu tích lại. Các trang ở mốc 2 cần vài ngày số liệu mới có ích.

### Mốc 2 — Nhìn thấy và báo được

| # | Story | Phần | Cỡ | Phụ thuộc |
|---|---|---|---|---|
| 223 | Nhắn tin cho member, hai mức, xem ai đã đọc. Đứng đầu vì ba trang sau đều có nút soạn tin | b, f | M | – |
| 224 | Trang Mức sử dụng: tổng theo tool, Chưa bắt đầu, Lâu không dùng, Đang dùng | b, f | M | 220, 223 |
| 225 | Trang Lỗi, và lỗi của một người đặt cạnh sự cố cùng lúc | b, f | M | 221, 222, 223 |
| 226 | Trang Tốc độ và khối Máy chủ | b, f | M | 220, 222, 223 |
| 227 | Trang Cần xử lý, số đếm ở menu, thông báo việc nặng | b, f | M | 224, 225, 226 |
| 233 | Thu hồi tin đã gửi: tin gửi nhầm hoặc đã cũ thôi hiện với người nhận. Phần `b` làm trước 223f, phần `f` làm chung với 223f | b, f | S | 223 (phần `b`) |
| 234 | Trang Lỗi, trang Tốc độ và trang Cần xử lý (227) biết sự cố đã được báo cho ai, lúc nào, để không báo trùng; kèm dấu ở đầu menu khi có việc nên làm ngay (cả ba lượt dùng thử 225, 226, 227 đều vấp) | b, f | S | 223, 225 |

**Cổng dùng thật:** hai tuần, rồi xem lại ngưỡng ở mục 4.

### Mốc 3 — Dọn dữ liệu

| # | Story | Phần | Cỡ | Phụ thuộc |
|---|---|---|---|---|
| 228 | Trang Dữ liệu: loại nào chiếm chỗ, tốc độ tăng, board không ai mở | b, f | M | 220, 222 |
| 018 | (đã có ở roadmap) Tạm dừng quét một board, giữ dữ liệu. Khác bản cũ: quét lại không báo dồn | b, f | M | 013a |
| 230 | Tự dọn nội dung issue đã đóng, có xem trước và xác nhận; đọc lại được từ GitHub | b, f | M | 228, 229 |
| 231 | Dọn bộ đệm bản dịch cũ, theo cùng công tắc của 230 | b | S | 230 |

### Mốc 4 — Nghe góp ý

| # | Story | Phần | Cỡ | Phụ thuộc |
|---|---|---|---|---|
| 232 | Nút Góp ý, Góp ý của tôi, trang Góp ý của admin | b, f | M | 223 |

## 7. Rủi ro, ADR

- **Số trùng nhánh khác:** story bắt đầu từ 220, ADR từ 0086, vì nhánh Session Coach và worklog-auto-log đã dùng số nhỏ hơn. Số migration chốt lúc gộp `main`.
- **App có thể chuyển sang Mac mini** (PR #50): đo máy và thông báo việc nặng phải qua port, không gắn riêng Windows.
- **Chỗ đo:** `createApiRouter` là nơi duy nhất đăng ký route. Ghi số đo không được làm chậm hay làm hỏng request.
- **ADR cần viết:** (1) đo gì, giữ bao lâu, ranh giới riêng tư, context mới (tên `Operations` đã thuộc translator); (2) dọn nội dung issue đã đóng, bổ sung ADR-0009; (3) tin nhắn và góp ý.

## 8. Để analyst chốt ở spec

- 222: (đã chốt) CPU, RAM, ổ đĩa đọc được bằng API có sẵn của Node, không thêm dependency. Trên macOS số RAM đang dùng có thể cao hơn thực tế.
- 223: (đã chốt) tin "Thông tin" nằm ở mục Tin nhắn của nền tảng, mọi tài khoản đều có; chuông vẫn chỉ của translator.
- 233: (đã chốt) tin biến mất với mọi người nhận, kể cả người đã đọc, không để lại dòng nào; mục Đã gửi giữ nội dung, ai thu hồi, lúc nào và ai đã kịp đọc; admin nào cũng thu hồi được.
- 230: (đã chốt) "Tải lại" dùng lại `LoadIssueOnDemand.load`, không tự dịch; người bấm Dịch ngay trả theo luật có sẵn (key của họ, không có thì key của app). Issue mở lại thì app tự dịch bù và trả.

## 9. Kết quả thử bản thiết kế (2026-12-29)

Agent `user-tester` đóng ba vai trên bản phác thảo tĩnh, sau khi sửa bảy điểm của vòng một. Đây là AI đóng vai, không phải bằng chứng người thật cần.

| Vai | Kết quả | Vòng một |
|---|---|---|
| Admin mới, Jira đang lỗi | Xong; thiếu tên 11 người bị ảnh hưởng | Xong nhưng vất vả |
| Chủ app, sắp mời thêm người | Xong, ra được cả bốn quyết định | Xong nhưng vất vả, không dám quyết |
| Member bị lỗi khi log giờ | Xong, 12 thao tác | Chưa thử |

Đã sửa trên canvas sau lần này (chưa thử lại): tên người bị ảnh hưởng, khối Máy chủ lên đầu trang Tốc độ, CPU và RAM ghi rõ của cả máy, tên người mất quyền khi gỡ board, ngày gửi góp ý.

Luật cho spec, rút ra từ lần thử:
- Góp ý và tin nhắn: để trống nội dung, chưa chọn mức hay người nhận thì không gửi được và nói rõ thiếu gì. Gửi xong luôn có câu xác nhận (223, 232).
- Số người bị ảnh hưởng luôn mở ra được danh sách tên (225, 227).
- Lỗi của một người trùng lúc hệ ngoài hỏng thì tính vào hệ ngoài, không tính là "nhập sai" (221, 225).
- Bấm "Đã hiểu" xong vẫn xem lại được tin (223).
- Danh sách issue sắp dọn xem được hết, không chỉ vài dòng đầu (230).
