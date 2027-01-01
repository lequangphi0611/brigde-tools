# ADR-0089: Dọn nội dung issue đã đóng: xoá chữ, giữ issue, hỏi GitHub khi không chắc

- Trạng thái: Accepted (2027-01-01, orchestrator đặt theo quyền uỷ của chiến dịch app-operations; "mặc định tắt, xem trước rồi mới bật, miễn Ghim và Quan tâm, mở lại không phải issue mới" do user chốt ở epic mục 4)
- Ngày: 2027-01-01
- Story: 230 (`docs/features/230-clean-closed-issues/spec.md`)
- Liên quan: ADR-0009 (bộ đệm bản dịch, 231), ADR-0011 (event trong transaction), ADR-0018 và ADR-0022 (tải nội dung theo yêu cầu), ADR-0021 "Bổ sung 229" (Đóng từ lúc), ADR-0062 (bản sao lưu), ADR-0088 (dịch bù, board đang quét)

## Bối cảnh
Body, comment và bản dịch là phần lớn `app.db`, và chưa bao giờ được xoá. GitHub vẫn giữ bản gốc, nên đây là thứ duy nhất xoá được mà lấy lại được. Nhưng xoá nhầm thì người dùng mất thời gian và app mất tiền dịch lại, nên phải chắc hai điều: issue đã đóng thật, và không ai còn cần.

## Quyết định
1. **Xoá chữ, giữ issue.** Xoá hàng `content` của body và comment cùng `content_translation` của chúng. Title, bản dịch title và mọi bảng khác giữ nguyên, nên danh sách, tìm kiếm, Ghim, dấu đã đọc không đổi.
2. **Issue đã dọn là một trạng thái riêng,** `issue.contents_cleaned_at`, và `contents_loaded` vẫn là 1. Tải lại lúc còn đóng chỉ ghi `contents_fetched_at`: nội dung coi là đủ khi mốc này không sớm hơn mốc dọn (`hasCleanedContents`), còn mốc dọn ở lại để lúc mở lại app biết bản dịch cũ đã mất mà dịch bù. Issue mở lại đi đường `refresh` của issue đã biết: nội dung cũ thành `catch_up` (ADR-0088), comment sau mốc vẫn là `new_comment`, không bao giờ `new_issue`. Vì mốc GitHub có thể không đổi khi issue mở lại bằng cách đổi cột trên board, `trackingDecision` coi issue đã dọn mà đang mở là phải lấy lại.
3. **Một chỗ quyết định issue nào dọn được,** `FindCleanableIssues`: xem trước, bật và lượt dọn cùng hỏi ở đó.
4. **Bằng chứng còn đóng.** Board quét được trong 24 giờ qua thì tin dữ liệu của app. Còn lại thì hỏi GitHub `state` và `updatedAt` ngay trước khi dọn, không có câu trả lời chắc chắn thì giữ. Lý do giữ cũng theo hướng đó: login GitHub chưa tra được vẫn tính là của người đó (`possibleViewersOf`).
5. **Bật phải kèm dấu của danh sách đã xem** (băm của số ngày và các id). Server tính lại trong cùng transaction với việc bật; lệch thì từ chối. Không lưu bản xem trước ở server.
6. **Mỗi lô là một transaction xét lại từ đầu:** luật, Ghim, Quan tâm, việc dịch. Không khoá, không cần huỷ: tắt hay Ghim giữa chừng có tác dụng ở lô kế.
7. **Translation tự xoá phần của mình** khi nghe `IssueContentsCleaned`, trong cùng transaction. Tracking gửi kèm id các nội dung còn giữ.
8. **Tải lại là "Tải nội dung" có sẵn,** im lặng, không tạo việc dịch. Người cần tiếng Việt bấm Dịch ngay, trả tiền theo luật của 116.

## Phương án đã loại
- **Dùng lại `contents_loaded = 0`** (issue chỉ có mốc): không thêm cột, và nút Tải nội dung có sẵn hiện ra ngay. Nhưng app không phân biệt được với issue chưa từng tải: mở lại thì nội dung cũ không được lấy về, title đã dịch bị coi như chưa có gì, và người đọc không biết vì sao nội dung biến mất.
- **Giữ hàng `content`, xoá chữ bên trong:** giữ được khoá băm nên biết comment nào đã có. Nhưng hàng rỗng vẫn chiếm chỗ, và mọi chỗ đọc nội dung phải biết chữ rỗng nghĩa là gì.
- **Xoá cả issue:** dọn được nhiều nhất, nhưng mất Ghim, dấu đã đọc, và mở lại thành issue mới.
- **Hỏi GitHub cho mọi issue:** chắc chắn hơn một chút, tốn lượt gọi mỗi ngày cho thứ app vừa quét xong.
- **Chỉ dọn issue còn trên board đang quét:** không phải hỏi GitHub, nhưng issue rời board là phần lớn issue cũ, tức là bỏ lại đúng phần đáng dọn nhất.
- **Lưu bản xem trước ở server rồi dọn đúng danh sách đó:** xem gì xoá nấy, nhưng từ ngày thứ hai trở đi app vẫn tự chọn, và danh sách đã cũ thì có thể xoá thứ vừa được Ghim.
- **Tự dịch lại sau khi Tải lại:** tiện hơn một cú bấm, nhưng tốn tiền của app cho người chỉ cần xem bản gốc.

## Hệ quả
- File `app.db` không nhỏ lại, chỗ trống được dùng lại. Dữ liệu vừa xoá còn trong các bản sao lưu tới khi bản cũ bị thay (ADR-0062).
- Comment đã bị xoá trên GitHub, hay issue app mất quyền đọc, thì không lấy lại được.
- Vì sao một issue liên quan tới tôi (được nhắc tên, đã comment) nằm trong comment. Người đang Quan tâm vì lý do đó thì issue được giữ; ai khớp GitHub login **sau** khi dọn thì không thấy issue ở Liên quan.
- Issue chỉ đóng theo cột Done, GitHub vẫn mở, đã rời board thì không bao giờ được dọn, và ngày nào cũng bị hỏi lại.
- Đổi quy tắc đóng của board làm nhiều issue mở ra cùng lúc thì issue nào đã dọn sẽ được lấy lại và dịch bù, app trả. Còn bộ đệm thì gần như không tốn; từ 231 thì bộ đệm của các issue đó thường đã mất, nên tốn một lần dịch cho mỗi issue.
- Ai đọc `content` phải chấp nhận issue `contents_loaded = 1` mà chỉ có title.
- Ai thêm một cách người dùng "còn cần" một issue (vd một loại đánh dấu mới) phải thêm vào `cleanupHold`.

## Khi nào phải đổi
- Lý do `involved` giữ lại quá nhiều issue nên dọn không bõ: thu hẹp lại, ví dụ chỉ tính người còn mở issue gần đây.
- (231, bên dưới) Tải lại hay mở lại issue đã dọn nhiều tới mức tiền dịch lại đáng kể: giữ bộ đệm thêm một khoảng sau khi dọn issue.

## Bổ sung 231: dọn bộ đệm bản dịch (2027-01-01)
Spec: `docs/features/231-clean-translation-cache/spec.md`. Cùng công tắc, cùng số ngày, cùng lượt dọn.

1. **Cũ là cũ theo lần dịch** (`translation.created_at`), không phải theo lần dùng hay theo issue. Worker gửi mỗi nội dung thành một đoạn và lưu kết quả vào `content_translation`, nên đoạn của nội dung đang có bản dịch chỉ là bản sao: xoá đi không mất gì.
2. **Mốc là đầu ngày giờ VN** (`cacheCutoff`). Lấy đúng giờ phút thì cứ vài phút lại có đoạn tới hạn, và dấu xác nhận vừa xem đã hết đúng.
3. **Dấu xác nhận gồm số đoạn và số byte,** không băm từng khoá: đó đúng là những gì admin thấy, vì bộ đệm không biết đoạn nào của issue nào.
4. **`CleanupRule.includesCache`** ghi lại admin đã xem phần này chưa. Luật cũ không có trường này thì là `false`: dọn issue tiếp, không đụng bộ đệm.
5. **Dịch bù bỏ qua nội dung đang có bản dịch đúng** (cùng `sourceHash`), xét trong `TranslationWorker` lúc chạy. Trước đây dịch lại là miễn phí nhờ bộ đệm. Không lọc lúc xếp việc: việc bị giữ (018) được thả không đi qua đó, và lần dịch đang dở có thể vừa ghi đè bằng bản của chữ giữa chừng. Lý do khác thì không lọc, vì `TranslationReady` là thứ báo cho người dùng.
6. Tracking giữ luật và nhịp dọn, hỏi qua port `CachedTranslations`; chỉ adapter của Translation chạm bảng `translation`.

**Đã loại**
- **Ghi lần dùng cuối:** mỗi lần tra bộ đệm thành một lần ghi, cần migration, mà kết quả vừa dùng lại thì đã nằm ở `content_translation`.
- **Chỉ xoá đoạn không khớp nội dung nào còn trong app:** giữ lại đúng phần sao trùng, phải nối bảng của hai context, và vẫn không giúp issue đã dọn, vì bản gốc của nó không còn để so.
- **Giữ bộ đệm thêm một khoảng sau khi dọn issue:** Tải lại và mở lại rẻ hơn, nhưng phải nhớ đoạn nào của issue nào, và chỗ trống tới chậm hơn. Mở lại sau khi đóng hơn 30 ngày mà không ai còn cần thì hiếm.
- **Chỉ mục trên `created_at`:** quét cả bảng một lần mỗi ngày là đủ nhanh, chỉ mục thì làm bộ đệm to thêm.
