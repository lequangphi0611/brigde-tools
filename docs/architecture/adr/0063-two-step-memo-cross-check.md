# ADR-0063: Tạo memo hai bước có đối chiếu

- Trạng thái: Proposed (146 bước tóm từng channel; 147 bổ sung bước gộp; orchestrator đặt Accepted khi 147 xong nếu không đổi hướng)
- Ngày: 2026-12-23
- Story: 146 (`docs/features/146-channel-summary/spec.md`), 147
- Liên quan: vision `docs/product/tools/slack-catchup/vision.md` mục 9 (hướng B, user chọn); ADR-0046 (AI trả dữ liệu có cấu trúc, code kiểm); ADR-0062 (khoá gateway)

## Bối cảnh
User chọn hướng B (tóm từng channel rồi AI gộp) vì ưu tiên chất lượng. Rủi ro chính là sót "việc đang chờ tôi" ở bước tóm và làm rơi ý ở bước gộp; người dùng tin memo và không đọc lại channel. Tin nhắn có thể chứa lệnh nhắm vào AI. Một channel sau kỳ nghỉ có thể dài hơn một lần gọi.

## Quyết định (146: bước 1 và 2)
1. **Bản ghi channel có mã tin ngắn** `m<n>` theo thời gian; code giữ ánh xạ mã → `ts` để dựng link tin gốc. Không lưu tin gốc.
2. **Chia phần theo ngân sách ký tự**, thread nằm trọn một phần khi vừa; thread quá dài chia phần liên tiếp, phần sau có lại tin gốc làm bối cảnh.
3. **AI trả ý có mã tin và phán quyết từng thread** (`has_points` / `nothing`) theo JSON Schema cố định; system prompt cố định, mọi dữ liệu (kể cả danh tính người đọc) nằm trong nội dung JSON và được nói rõ là dữ liệu.
4. **Code kiểm**: mã tin phải thuộc phần đã gửi; nhóm thuộc 5 nhóm của memo; ý không còn mã hợp lệ bị bỏ và đếm; ý dẫn tới tin của thread thì thread là `has_points`.
5. **Hỏi lại đúng một lần** các thread thiếu phán quyết, chỉ gửi tin của các thread đó; vẫn thiếu thì ghi vào độ phủ.
6. **Độ phủ là số đếm**: tin, thread, tin bị cắt, phần lỗi, phần chưa chạy, thread chưa phán quyết, tin chưa tóm, mã lạ, ý bị bỏ; trạng thái `done` / `partial` / `stopped`.
7. 147 thêm bước 3 và 4 (gộp theo 5 nhóm có dẫn mã ý, tìm ý bị rơi, lọc tin nhắc tên) và lưu ý của từng channel cùng memo gộp (151).

## Phương án đã loại
- **Một lần gọi cho cả channel**: không vừa với channel dài; lỗi một lần mất cả channel.
- **Dùng `ts` của Slack làm mã**: dài, AI dễ chép sai, tốn token.
- **Phán quyết cho từng tin lẻ**: đầu ra phình theo số tin; tin lẻ không có trả lời ít rủi ro bị bỏ qua hơn thread.
- **Hỏi lại tới khi đủ**: tốn gọi và có thể lặp mãi; một lần hỏi lại rồi báo ở độ phủ là đủ để người dùng biết chỗ thiếu.

## Hệ quả
- Ý của từng channel gần như là kết quả của hướng A: nếu bước gộp làm hỏng nội dung, bỏ bước gộp là việc nhỏ (quyết ở điểm dừng 2).
- Prompt injection vẫn có thể bóp méo chữ của một ý; link tin gốc do code dựng từ mã tin, không lấy link AI viết.
- Cỡ phần (40 000 ký tự) và trần tin (4 000 ký tự) là số tạm, chỉnh theo số đo ở 147.
