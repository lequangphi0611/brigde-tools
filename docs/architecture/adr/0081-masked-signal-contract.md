# ADR-0081: Hợp đồng tín hiệu đã che

- Trạng thái: Accepted (2026-12-26, orchestrator tự đặt theo quyền uỷ của user: "không cần tôi approved gì, orchestrator toàn quyền"; chờ user xem lại ở điểm dừng 1)
- Ngày: 2026-12-26
- Story: 201 (`docs/features/201-friction-signals/spec.md`)
- Liên quan: ADR-0080 (nguồn transcript); vision `docs/product/tools/session-coach/vision.md` mục 5, 7, 12.9

## Bối cảnh
Transcript chứa lệnh, output, prompt ở dạng rõ, có thể có bí mật và tên dự án khách hàng. Các bước sau (AI ở 203, lưu DB ở 205) không được thấy chữ thô. Vision đòi hợp đồng giữa bộ thu và phần còn lại là "tín hiệu đã lọc, có phiên bản", và việc che nằm trong bộ thu.

## Quyết định
1. **Hợp đồng là `SignalReport`** ở `tools/session-coach/shared/signals/`, `version = 1`. Đổi nghĩa hay bỏ trường thì tăng số; bên nhận từ chối phiên bản lạ.
2. **Che trong `session-reading`, trước khi tín hiệu ra khỏi context.** Chữ thô chỉ sống trong bộ nhớ tới khi gom xong một nguồn.
3. **Lỗi shell: danh sách cho phép.** Chỉ có loại lỗi, nhãn lệnh và tên chương trình biết trước, tên biến môi trường đúng dạng, mã thoát. Không câu lỗi, tham số, đường dẫn, tên gói.
4. **Prompt: quét mẫu, che, cắt 160 ký tự; còn nghi thì bỏ cả trích đoạn.** Kiểu `MaskedText` chỉ hàm che tạo được. Đây là bộ lọc theo mẫu, **không bảo đảm tuyệt đối**: mật khẩu là một từ thường, tên người, tên khách hàng gõ trong câu vẫn có thể còn. Vì vậy user soát file trước lần gửi AI đầu tiên.
5. **Dự án là mã băm của tên thư mục.** Đủ để loại trừ, không lộ tên khi nhìn vào file. Băm không khoá nên đoán được tên thì kiểm được: đây là che khỏi mắt, không phải mã hoá. Không gửi mã này cho AI.
6. **Không gộp giữa hai nguồn.** Mẫu mang nguồn và môi trường của nó.
7. **Ghi đĩa chỉ ở lệnh, khi người chạy yêu cầu.** Vào thư mục `.session-coach` trong thư mục người dùng, ngoài repo, có lệnh xoá. Lõi đọc vẫn không có thao tác ghi (luật L20).

## Phương án đã loại
- **Giữ câu lỗi đã che để AI đọc:** đề xuất có thể sâu hơn, nhưng output lệnh là chỗ bí mật hay lộ nhất và cũng là nội dung không tin cậy.
- **Băm tên chương trình lạ thay vì `other`:** gom chính xác hơn, nhưng mật khẩu ngắn băm ra vẫn dò được.
- **Bí danh dự án theo thứ tự (`p1`, `p2`):** không lộ gì, nhưng muốn loại trừ thì file phải kèm bảng tên thật.
- **Ghi file vào thư mục dữ liệu của app:** thư mục đó được sao lưu và chuyển máy cùng app; mẫu thì nên ở lại máy và xoá đi.

## Hệ quả
- Muốn biết tên chương trình lạ hay gói thiếu thì phải mở lại session theo id.
- Thêm loại lỗi hay chương trình vào danh sách là việc thường xuyên sau điểm dừng 1; không đổi phiên bản hợp đồng vì bên nhận phải chịu được giá trị lạ.
- 205 phải quyết khoá bền cho nhóm prompt trước khi lưu.
