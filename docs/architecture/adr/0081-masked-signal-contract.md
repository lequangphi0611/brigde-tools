# ADR-0081: Hợp đồng tín hiệu đã che

- Trạng thái: Accepted (2026-12-26, orchestrator tự đặt theo quyền uỷ của user: "không cần tôi approved gì, orchestrator toàn quyền"; chờ user xem lại ở điểm dừng 1)
- Ngày: 2026-12-26
- Bổ sung 2026-12-27 (vòng sửa bộ lọc, orchestrator tự quyết theo hướng user chọn "Mở phiên sửa"): mục 1, 3, 7, 8
- Bị ADR-0085 thay một phần (2026-12-27): với phần **gửi AI**, mục 4 (che, cắt 160 ký tự) và mục 5 (loại trừ dự án) nhường cho hồ sơ session đã che và danh sách dự án được phép. Tín hiệu và file mẫu của `session-scan` vẫn theo ADR này
- Story: 201 (`docs/features/201-friction-signals/spec.md`)
- Liên quan: ADR-0080 (nguồn transcript); vision `docs/product/tools/session-coach/vision.md` mục 5, 7, 12.9

## Bối cảnh
Transcript chứa lệnh, output, prompt ở dạng rõ, có thể có bí mật và tên dự án khách hàng. Các bước sau (AI ở 203, lưu DB ở 205) không được thấy chữ thô. Vision đòi hợp đồng giữa bộ thu và phần còn lại là "tín hiệu đã lọc, có phiên bản", và việc che nằm trong bộ thu.

## Quyết định
1. **Hợp đồng là `SignalReport`** ở `tools/session-coach/shared/signals/`, `version = 2` (từ 2026-12-27: thêm nhóm `refused_call`, `exitCode` có thể là `null`; chưa có bên nhận nào dùng bản 1). Đổi nghĩa hay bỏ trường thì tăng số; bên nhận từ chối phiên bản lạ. `rulesVersion` riêng cho bộ lọc: đổi luật phân loại, danh sách chương trình, cách che hay ngưỡng gom thì tăng, và số của hai `rulesVersion` không so với nhau. Báo cáo kèm số lệnh shell theo ngày, dự án, loại shell để 208 tính được tỉ lệ sau khi transcript đã bị xoá.
2. **Che trong `session-reading`, trước khi tín hiệu ra khỏi context.** Chữ thô chỉ sống trong bộ nhớ tới khi gom xong một nguồn.
3. **Lỗi shell: danh sách cho phép.** Chỉ có loại lỗi, nhãn lệnh và tên chương trình biết trước, tên biến môi trường, mã thoát. Không câu lỗi, tham số, đường dẫn, tên gói. Tên biến phải là chữ hoa có `_` hoặc nằm trong danh sách quen, vì `"ab$P4SSW0RD"` với `set -u` biến mảnh mật khẩu thành "tên biến". Tên biến vẫn có thể chứa tên khách hàng (`ACME_API_URL`); vision cho gửi tên biến nên chấp nhận. Luật này áp cho **hợp đồng và màn hình**. Riêng file mẫu trên máy người chạy có một dòng output của lỗi chưa hiểu, để biết bộ lọc còn thiếu gì; dòng đó chỉ giữ từ trong một danh sách từ chung của câu lỗi (`domain/error-words.ts`) và tên chương trình biết trước.
4. **Prompt: quét mẫu, che, cắt 160 ký tự; còn nghi thì bỏ cả trích đoạn.** Kiểu `MaskedText` chỉ hàm che tạo được. Đây là bộ lọc theo mẫu, **không bảo đảm tuyệt đối**. Những thứ biết là còn lọt: mật khẩu là một từ thường không có từ khoá gần đó, hoặc từ khoá gõ sai (`maatj khaaur`), hoặc chỉ có chữ "key" đứng trước, hoặc theo sau câu nghe như test đã đạt ("test pass, …"); khoá bị ngắt bằng dấu cách hay xuống dòng (`abcd efgh ijkl mnop`); chuỗi ngẫu nhiên ngắn chỉ có chữ; tên người, tên khách hàng gõ trong câu. Một câu trong nhóm bị giữ lại thì cả nhóm không có trích đoạn. Vì vậy 203 phải ghi ra đúng nội dung sắp gửi để user soát trước lần gửi AI đầu tiên. Kiểu này mất tác dụng khi đi qua file JSON: bên đọc phải kiểm độ dài và che lại.
5. **Loại trừ dự án nằm trong bộ thu, trước khi gom, trên tên thư mục thô.** Tên thư mục là cả đường dẫn làm việc nên worktree và thư mục con là thư mục khác; phải khớp được tiền tố, mà mã băm thì không. Hàm loại trừ nhận cả thư mục làm việc (`cwd`) của từng dòng, vì session mở ở thư mục cha vẫn có thể đang làm trong dự án cần loại. Trong tín hiệu, dự án chỉ còn là mã băm để đếm: che khỏi mắt, không phải mã hoá, không gửi AI.
6. **Không gộp giữa hai nguồn.** Mẫu mang nguồn và môi trường của nó.
7. **Ghi đĩa chỉ ở lệnh, khi người chạy yêu cầu.** Vào thư mục `.session-coach` trong thư mục người dùng, ngoài repo, có lệnh xoá. Lõi đọc vẫn không có thao tác ghi (luật L20). File mẫu mang giờ chạy trong tên nên không đè bản đã chấm.
8. **Câu của hook là chữ của dự án người dùng.** Không đưa vào mã nguồn, hợp đồng, file tín hiệu hay màn hình. Câu đánh dấu "hook đã chạy lệnh hộ" khai ở `.session-coach/hook-runs.json` trên máy đó; chưa khai thì kết quả từ hook là "chưa biết", không gọi là bị chặn. Trong file mẫu, câu của hook chặn thật được che như prompt, với cùng giới hạn ở mục 4.

## Phương án đã loại
- **Giữ câu lỗi đã che để AI đọc:** đề xuất có thể sâu hơn, nhưng output lệnh là chỗ bí mật hay lộ nhất và cũng là nội dung không tin cậy.
- **Băm tên chương trình lạ thay vì `other`:** gom chính xác hơn, nhưng mật khẩu ngắn băm ra vẫn dò được.
- **Loại trừ dự án ở 203 bằng cách so mã băm:** gọn, nhưng worktree của dự án khách hàng ra mã khác và lọt mà không ai biết.
- **Ghi file vào thư mục dữ liệu của app:** thư mục đó được sao lưu và chuyển máy cùng app; mẫu thì nên ở lại máy và xoá đi.

## Hệ quả
- Muốn biết tên chương trình lạ hay gói thiếu thì phải mở lại session theo id.
- Thêm loại lỗi hay chương trình vào danh sách là việc thường xuyên sau điểm dừng 1; tăng `rulesVersion`, không đổi `version` vì bên nhận phải chịu được giá trị lạ.
- 205 phải quyết khoá bền cho nhóm prompt và nhóm hook chặn trước khi lưu, và nơi lưu câu đánh dấu của hook khi app tự quét.
- 203 bỏ qua `refused_call`: đề xuất về quyền và hook là giai đoạn sau.
- Câu của Claude Code (`PreToolUse:… hook error:`, `InputValidationError`…) là nội bộ, đối chiếu với bản 2.1.358; bản khác đổi câu thì số ở `NO_EXIT_CODE other` tăng.
