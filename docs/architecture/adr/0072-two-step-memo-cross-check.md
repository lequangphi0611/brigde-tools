# ADR-0072: Tạo memo hai bước có đối chiếu

- Trạng thái: Accepted (2026-12-23, orchestrator đặt khi 172 xong; user duyệt 2026-12-24 theo một câu tóm tắt chỉ nêu việc lấy tên người viết để tạo memo, không nêu nội dung chính của ADR; "Bổ sung 2026-12-24" bên dưới thêm sau lần duyệt đó. **Đang chờ user xác nhận lại**)
- Ngày: 2026-12-23
- Story: 171 (`docs/features/171-channel-summary/spec.md`), 172 (`docs/features/172-memo-merge-trial/spec.md`)
- Liên quan: vision `docs/product/tools/slack-catchup/vision.md` mục 9 (hướng B, user chọn); ADR-0046 (AI trả dữ liệu có cấu trúc, code kiểm); ADR-0071 (khoá gateway)

## Bối cảnh
User chọn hướng B (tóm từng channel rồi AI gộp) vì ưu tiên chất lượng. Rủi ro chính là sót "việc đang chờ tôi" ở bước tóm và làm rơi ý ở bước gộp; người dùng tin memo và không đọc lại channel. Tin nhắn có thể chứa lệnh nhắm vào AI. Một channel sau kỳ nghỉ có thể dài hơn một lần gọi.

## Quyết định (171: bước 1 và 2)
1. **Bản ghi channel có mã tin ngắn** `m<n>` theo thời gian; code giữ ánh xạ mã → `ts` để dựng link tin gốc. Không lưu tin gốc.
2. **Chia phần theo ngân sách ký tự**, thread nằm trọn một phần khi vừa; thread quá dài chia phần liên tiếp, phần sau có lại tin gốc làm bối cảnh.
3. **AI trả ý có mã tin và phán quyết từng thread** (`has_points` / `nothing`) theo JSON Schema cố định; system prompt cố định, mọi dữ liệu (kể cả danh tính người đọc) nằm trong nội dung JSON và được nói rõ là dữ liệu.
4. **Code kiểm**: mã tin phải thuộc phần đã gửi; nhóm thuộc 5 nhóm của memo; ý không còn mã hợp lệ bị bỏ và đếm; ý dẫn tới tin của thread thì thread là `has_points`.
5. **Hỏi lại đúng một lần** các thread thiếu phán quyết, chỉ gửi tin của các thread đó; vẫn thiếu thì ghi vào độ phủ.
6. **Độ phủ là số đếm**: tin, thread, tin bị cắt, phần lỗi, phần chưa chạy, thread chưa phán quyết, tin chưa tóm, mã lạ, ý bị bỏ; trạng thái `done` / `partial` / `stopped`.
7. 172 thêm bước 3 và 4 (dưới đây); 176 lưu ý của từng channel cùng memo gộp.

## Quyết định (172: bước 3 và 4)
8. **Mã ý có tiền tố channel** (`ch1-p3`) vì `p<n>` chỉ duy nhất trong một channel. Code bỏ ý trùng hẳn trong một channel (cùng nhóm, cùng tập mã tin, cùng chữ); ý gần giống để AI gộp và dẫn đủ mã.
9. **Một lần gọi gộp** theo JSON Schema cố định `items[{group, text, pointCodes}]`; AI chỉ thấy chữ của các ý, không thấy tin gốc; system prompt cố định, chữ của ý được nói rõ là dữ liệu. Không hỏi lại. Nội dung vượt trần (150 000 ký tự, số tạm) thì không gọi.
10. **Code kiểm bước 3**: mã ý phải có thật (mã lạ bị bỏ và đếm); ý không mục nào dẫn là **ý bị rơi**, hiện riêng cuối memo; ý `waiting_on_me` chỉ được dẫn ở nhóm khác cũng hiện riêng. Gộp lỗi thì mọi ý là ý bị rơi.
11. **Tin nhắc tên do code lọc**, không qua AI: tag `<@mã>` của người đọc, tên hoặc cách gọi đứng riêng thành từ; mỗi tin ghi có hay chưa có ý được memo dẫn dựa vào nó.
12. **Link tin gốc do code dựng** từ địa chỉ workspace đã khớp domain được phép, mã channel và `ts`; không lấy link AI viết.

## Bổ sung 176 (2026-12-24): chạy và lưu
- Các phần của bước 1 chạy song song (tối đa 3 cho cả memo); mã ý vẫn đánh theo thứ tự phần. Bước gộp vẫn một lần, sau cùng.
- Lưu ý, phán quyết, độ phủ của từng channel cùng memo gộp, và `ts` của các tin được dẫn để dựng link. Không lưu chữ hay người viết của tin gốc.
- Mỗi channel xét tin nhắc tên theo mã Slack của người đọc ở workspace đó.

## Bổ sung 2026-12-24: thread không có ý nào
Phán quyết `nothing` cũng là lời của AI: AI có thể phán sai, hoặc nghe theo một câu trong tin nhắn, và cả thread biến mất khỏi memo. Vì vậy độ phủ thêm:
- **Thread không có ý nào** (`threadsWithoutPoints`): thread đã có phán quyết mà không ý nào dẫn tới, kể cả khi AI nói `has_points`. Lưu `ts` của tin gốc để người đọc mở được thread.
- **Số tin không được ý nào dẫn tới** (`messagesUncited`), kể cả tin lẻ, vì tin lẻ không có phán quyết.

Không hỏi lại AI và không đổi trạng thái memo: thread không có gì là chuyện thường, chỉ cần người đọc thấy được.

## Phương án đã loại
- **Một lần gọi cho cả channel**: không vừa với channel dài; lỗi một lần mất cả channel.
- **Dùng `ts` của Slack làm mã**: dài, AI dễ chép sai, tốn token.
- **Phán quyết cho từng tin lẻ**: đầu ra phình theo số tin; tin lẻ không có trả lời ít rủi ro bị bỏ qua hơn thread.
- **Hỏi lại tới khi đủ**: tốn gọi và có thể lặp mãi; một lần hỏi lại rồi báo ở độ phủ là đủ để người dùng biết chỗ thiếu.
- **Code tự gộp ý gần giống** (so chữ): dễ gộp nhầm hai việc khác nhau từ cùng một tin, làm mất một việc chờ người đọc.
- **AI gộp tự viết link hoặc dẫn mã tin**: mở đường cho link lạ do tin nhắn tiêm vào; mã ý đủ để code lần về tin gốc.

## Hệ quả
- Ý của từng channel gần như là kết quả của hướng A: nếu bước gộp làm hỏng nội dung, bỏ bước gộp là việc nhỏ (quyết ở điểm dừng 2).
- Prompt injection vẫn có thể bóp méo chữ của một ý, hoặc khiến AI bỏ qua một thread (thread đó hiện ở độ phủ, xem Bổ sung 2026-12-24); link tin gốc do code dựng từ mã tin, không lấy link AI viết.
- Cỡ phần (40 000 ký tự), trần tin (4 000 ký tự) và trần gộp (150 000 ký tự) là số tạm, chỉnh theo số đo của lệnh chấm thử `slack-memo-trial` (172) trên máy công ty.
- Danh sách tin nhắc tên không bắt lời gọi viết khác (vd. bỏ dấu) hay `@channel`/`@here`; dòng độ phủ và danh sách ý bị rơi bù một phần.
