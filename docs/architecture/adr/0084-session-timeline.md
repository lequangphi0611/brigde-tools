# ADR-0084: Dòng thời gian session

- Trạng thái: Accepted (2026-12-27, orchestrator tự đặt theo quyền uỷ của user cho chiến dịch session-coach; chờ user xem lại ở điểm dừng 1)
- Ngày: 2026-12-27
- Story: 211 (`docs/features/211-session-timeline/spec.md`)
- Liên quan: ADR-0080 (nguồn transcript), ADR-0081 (tín hiệu đã che); vision `docs/product/tools/session-coach/vision.md` mục 4, 8

## Bối cảnh
User muốn biết quy trình nghẽn ở đâu từ lúc nhận task tới lúc tạo PR. Transcript chỉ ghi giờ của từng dòng: không ghi lúc chờ duyệt quyền, không ghi lệnh nền chạy bao lâu, không nói session thuộc task nào. Lần chạy thật đầu tiên đã cho một kết luận sai vì đọc nhầm tín hiệu, nên phần nào không chắc phải hiện ra là không chắc.

## Quyết định
1. **Mỗi lúc của session chính thuộc đúng một loại;** các đoạn nối liền và cộng lại bằng cả session. Lời gọi chồng nhau thì theo thứ tự: hỏi user, agent, lệnh, tool khác, đọc sửa file. Khoảng không có lời gọi nào thì dòng **kế tiếp** cho biết đang chờ ai.
2. **`unknown` là một kết quả, luôn kèm lý do.** Không suy ra "chờ duyệt quyền" từ thời gian dài.
3. **Hạn giờ của lệnh là ranh giới tin được.** Lệnh dài hơn hạn Claude đặt (ít nhất 10 phút) thì phần dư là `unknown`. Lệnh do hook chạy không theo hạn này. Mọi thứ khác mà Claude chờ cũng có hạn (web, MCP 10 phút; agent không nối được file và việc nền 30 phút); agent nối được file thì chỉ tính lúc file đó có hoạt động. Không có hạn thì một đêm máy ngủ thành mười giờ chờ test.
4. **Xanh phải có bằng chứng.** Mã thoát 0 bị pipe hay lệnh sau che thì đọc dòng tổng kết của chương trình quen, và chỉ nhận dòng nói về cả lần chạy; không có thì `unknown`. Đỏ cũng phải là của lệnh kiểm: `pnpm test && git push` mà push hỏng thì là `unknown`.
5. **Việc = các đoạn session cùng dự án, cùng nhánh git.** Nhánh chung không phải việc. PR chỉ dùng để nối khi thiếu tên nhánh hoặc cùng tên nhánh ở hai thư mục.
6. **Hai mức tin về lúc tạo PR:** `created` (thấy lệnh hay tool tạo PR chạy xong) và `linked` (Claude Code ghi session gắn với PR). Chỉ `created` có số "tới PR", vì dòng gắn PR cũng có khi Claude chỉ mở PR ra xem. PR thuộc nhánh đang đứng lúc **gọi** lệnh tạo; PR có sẵn, PR của nhánh hay repo khác thì bỏ qua.
7. **Lúc nhận task phải rõ.** Ở nhánh chung thì từ câu đầu tiên user gõ. Chuyển thẳng từ nhánh việc trước sang thì chỉ nhận khi có đúng một câu có thể là câu giao việc; không thì `start_unclear`, không có số.
8. **Hợp đồng chỉ có số và nhãn.** Nhãn nằm trong danh sách biết trước hoặc là mã `loại#băm`. Tên thật và câu của hook đi ở phần `local`, tách khỏi hợp đồng, để không ai lưu hay gửi nhầm.
9. **Mức thường gặp tính riêng từng nguồn;** của từng lệnh thì riêng từng dự án, vì cùng tên lệnh ở hai dự án không so được.
10. **Xếp session đáng soi theo phút đọng,** mức thường gặp chỉ đi kèm và lấy từ các session khác.

## Phương án đã loại
- **OpenTelemetry của Claude Code:** tách được lúc chờ duyệt, nhưng không có lịch sử, phải bật ở từng môi trường, phần tách còn beta. Để lại khi `over_limit` chiếm nhiều.
- **Coi mọi lệnh dài là chờ duyệt, hoặc mọi lệnh dài là lệnh chậm:** cả hai đều đoán, và sai theo hai hướng ngược nhau.
- **Nối session thành việc bằng nội dung prompt:** cần chữ, dễ nối nhầm; nhánh git thì có sẵn và rõ.
- **Xếp theo độ lệch khỏi mức thường gặp:** bỏ sót chỗ nghẽn có ở mọi session.
- **Mã băm cho tên nhánh trong hợp đồng:** chưa ai cần trước 205.

## Hệ quả
- Thời gian một lệnh dưới hạn giờ vẫn có thể gồm vài phút chờ duyệt. 203 phải nói điều này khi dựa vào nó.
- Tên trường của agent, lệnh nền, dòng gắn PR là nội bộ của Claude Code, đối chiếu với bản 2.1.358. Đổi tên thì agent thành không nối được (`unlinkedAgents` tăng) và việc nền thành `unknown`, không thành số sai.
- Đổi luật chia thời gian hay ngưỡng thì số cũ và mới không so được: tăng `TIMELINE_VERSION`.
- 212 phải đổi mã thành bí danh trước khi gửi AI.
