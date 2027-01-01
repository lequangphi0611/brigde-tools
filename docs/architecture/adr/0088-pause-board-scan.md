# ADR-0088: Tạm dừng quét một board: giữ job, quét bù, không báo dồn

- Trạng thái: Accepted (2027-01-01, orchestrator đặt theo quyền uỷ của chiến dịch app-operations; "giữ dữ liệu và quyền xem, quét lại không báo dồn" do user chốt ở epic mục 4)
- Ngày: 2027-01-01
- Story: 018 (`docs/features/018-pause-board-scan/spec.md`)
- Liên quan: ADR-0011 (event trong transaction), ADR-0012 (hàng đợi dịch), ADR-0016 (toast), ADR-0021 (nhiều board), ADR-0048 (chưa đọc theo người xem), ADR-0056 (gỡ board), ADR-0086 "Bổ sung 228" (board không ai mở)

## Bối cảnh
Admin cần cắt phần tốn của một board không ai mở mà không mất dữ liệu. Một issue có thể nằm trên nhiều board, job dịch gắn với issue chứ không với board, và ba nơi khác nhau quyết định có báo hay không: toast, chuông, dấu "vừa được assign".

## Quyết định
1. **Trạng thái quét nằm trên board:** `on`, `paused`, `catching_up`. `catching_up` là trạng thái thật, lưu lại, vì vòng quét bù có thể hỏng hoặc app tắt giữa chừng. Board chỉ về `on` trong cùng transaction kết thúc vòng quét bù.
2. **Không quét thì trạng thái đóng của board đó không còn được tính** vào đóng hiệu lực của issue (sửa ADR-0021 mục đóng hiệu lực: "board đang theo dõi" thành "board đang quét"). `catching_up` cũng chưa tính, vì số liệu vẫn cũ. Mốc của issue nằm chung thì không tiến khi issue đang đóng, để quét bù còn thấy phần đã lỡ.
3. **Job của issue không còn board nào quét thì giữ, không xoá:** cờ `job.held`. Tracking tính danh sách issue và phát `BoardScanPaused`; Translation giữ. Thả ở `PausedIssuesReleased`, phát khi có board quét thấy lại issue, không phải lúc bấm nút: lúc đó app mới biết issue nào đã đóng. Gỡ board tạm dừng cũng thả job của issue được giữ lại, trừ issue còn ở một board tạm dừng khác. Worker, số đếm và thời gian chờ chỉ thấy job không bị giữ.
4. **Dịch bù là một lý do dịch riêng, `catch_up`,** đi từ `ContentChanged` qua `job_content` tới `TranslationReady`. Toast và dấu chưa đọc đều đã quyết định theo lý do nên không phải sửa. Yếu nhất khi gộp: có thay đổi thật sau đó thì vẫn báo. Ưu tiên thấp nhất trong hàng đợi. Job bị giữ khi thả cũng thành `catch_up`. **Chỉ im lặng với issue mà không board nào khác vẫn quét và coi là mở:** board kia chưa từng ngừng báo, nên thay đổi nó chưa kịp thấy phải được báo như thường. Vì thế vòng quét để board chờ quét bù sau các board đang quét, cho chúng thấy issue mới trước; nhưng trước board chưa lấy mốc, vì lấy mốc coi mọi issue là cũ. Issue mà một board thêm vào trong lúc tạm dừng đã lấy mốc như issue cũ thì quét bù vẫn phát hiện lại (`trackingDecision`, `pausedAt`).
5. **Người dùng tự tay đòi thì không bị chặn:** Dịch ngay, mở issue bằng URL, tải nội dung vẫn chạy trên board tạm dừng và thả job đang giữ của issue đó.
6. **Chỉ admin, mọi nguồn board.** Board khai trong file cấu hình không gỡ được từ app, nên đây là cách duy nhất để cắt phần tốn của nó.

## Phương án đã loại
- **Xoá job đang chờ, lúc quét lại tìm nội dung chưa dịch để xếp lại:** không phân biệt được với nội dung cố ý không dịch (issue cũ lúc lấy mốc, issue đã Huỷ dịch), nên sẽ dịch cả đống thứ chưa ai cần.
- **Để job đang chờ chạy nốt:** đơn giản nhất, nhưng trang Tốc độ gợi ý tạm dừng chính là vì các job đó đang chiếm hàng đợi.
- **Worker tự hỏi Tracking mỗi lần lấy job:** không phải lưu cờ, nhưng mọi số đếm và thời gian chờ cũng phải hỏi, và job chờ từ trước khi dừng sẽ hiện là đã chờ hàng tuần ngay khi quét lại.
- **Lấy mốc lại từ đầu khi quét lại** (như gỡ rồi thêm lại): không báo dồn, nhưng mất luôn phần dịch bù.
- **Một toast tóm tắt khi quét lại** (roadmap cũ): toast hiện trên máy chạy app, không tới member, còn admin vừa bấm nút thì đang nhìn màn hình.
- **Xét từng nội dung theo giờ GitHub so với giờ bấm Quét lại:** phải so đồng hồ của hai máy, điều luật phát hiện thay đổi của 005b cố tránh.

## Hệ quả
- Nội dung đổi trong lúc dừng không được báo cho ai, kể cả người vừa được assign. Muốn biết thì xem tab Liên quan.
- Vài issue lỗi lẻ trong vòng quét bù được xử lý ở vòng sau như nội dung mới, nên có thể có vài thông báo. Giữ board ở `catching_up` tới khi không còn lỗi nào thì một issue hỏng mãi sẽ làm cả board im lặng mãi.
- Issue mới xuất hiện ở cả board quét bù và một board đang quét, đúng vòng mà board đang quét bị GitHub lỗi: issue đó thành dịch bù, không được báo.
- Board cấu hình bị bỏ khỏi file lúc đang tạm dừng: job của nó vẫn giữ tới khi khai lại board, issue sang board đang quét, hoặc có người tự mở. Chạy chúng chỉ tốn tiền cho thứ không ai xem.
- Thêm một board mới chứa issue của board đang tạm dừng: với issue app đã theo dõi, vòng quét kế của board mới thấy phần đã lỡ như thay đổi mới, nên các issue đó thành chưa đọc (không có toast). Issue sinh ra trong lúc tạm dừng thì chờ quét bù của board kia, và **có thể sót**: nếu board mới đã lấy mốc nó, rồi trước khi quét bù nó có comment mới, được assign hay có người tự mở, hoặc đúng vòng quét bù app không lấy được nó, thì title và body không được dịch bù. Người dùng vẫn bấm Dịch ngay được. Không vá thêm: Tracking không biết nội dung nào đã dịch, và mỗi luật thêm ở đây dễ sinh lỗi mới.
- Board cấu hình bị bỏ rồi khai lại trong lúc board kia tạm dừng thì lấy mốc lại, nên vài issue cũ của nó vừa được thêm vào board kia có thể được dịch thừa, không báo ai.
- Ai thêm truy vấn job chờ phải lọc `held = 0`; ai thêm luật tính theo các board của issue phải chọn giữa `projectActive` (còn theo dõi, dùng cho quyền xem) và `projectScanned` (số liệu còn mới).

## Khi nào phải đổi
- Dịch bù làm tốn nhiều tiền AI: thêm lựa chọn quét lại mà bỏ qua phần đã lỡ (lấy mốc lại).
- 019 (theo dõi từng issue) cần dịch bù: dùng lại `catch_up`.
