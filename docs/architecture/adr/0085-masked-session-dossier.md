# ADR-0085: Hồ sơ session đã che

- Trạng thái: Accepted (2026-12-27, orchestrator tự đặt theo quyền uỷ của user cho chiến dịch session-coach; chờ user xem lại ở điểm dừng 1)
- Ngày: 2026-12-27
- Story: 212 (`docs/features/212-session-dossier/spec.md`)
- Liên quan: ADR-0081 (tín hiệu đã che; mục 4 và 5 bị ADR này thay cho phần gửi AI), ADR-0084 (dòng thời gian); vision `docs/product/tools/session-coach/vision.md` mục 5b

## Bối cảnh
User cho AI của tool đọc đoạn ngắn đã che của ba loại câu: user gõ, Claude nói với user, lời giao việc cho agent. Không bao giờ gửi code, output lệnh, nội dung file, tên dự án. Đã gửi thì không thu lại được. Bộ che của 201 quét theo mẫu: thấy hình dạng quen thì che, còn lại cho qua, nên mật khẩu hay tên khách hàng gõ như một từ thường thì lọt.

## Quyết định
1. **`SessionDossier` là thứ duy nhất AI đọc**, một hồ sơ cho một session, `version = 1`, ở `tools/session-coach/shared/dossier/`. `dossierText` ra đúng từng ký tự AI nhận, cũng là thứ admin xem trước. Không có bản "cho người" khác bản "cho AI".
2. **Danh sách dự án cho phép, mặc định trống; xét trên mọi dòng.** Kể cả dòng cũ, dòng chép, file agent. Phần nào không đọc được thì coi như không được phép. Lời gọi đọc, sửa file hay `cd` ra ngoài dự án cũng loại session, kể cả lệnh user tự chạy bằng `!`. Lệnh shell chỉ được đọc bằng mẫu, không phải chạy thử, nên đường dẫn dựng bằng biến hay nằm trong script thì không thấy; khi đó chỉ câu chữ đã che lọt vào hồ sơ, không phải nội dung file.
3. **Chữ Latinh chỉ giữ từ biết trước.** Âm tiết tiếng Việt, từ tiếng Anh chung, tên công nghệ, tên chương trình. Từ khác thành `[từ-lạ]`. Bước này chạy sau các bước quét mẫu của 201 và bước bỏ code.
4. **Tên riêng che theo ba nguồn:** từ admin khai; tên tool tự biết từ thư mục, tài khoản máy, nhánh, repo; cách viết (chữ hoa giữa câu, cách xưng hô). Tên agent, script thành bí danh dùng chung với nhãn của dòng thời gian.
5. **Vẫn không bảo đảm tuyệt đối.** Những thứ biết là còn lọt:
   - tên người, tên khách hàng, mật khẩu gõ **chữ thường** mà trùng âm tiết tiếng Việt hoặc từ tiếng Anh thường ("chị lan", "hoa hong", "apple tree"), khi không có từ khoá đứng gần;
   - tên viết hoa đầu câu mà trùng một từ thường hay mở câu;
   - tên người, tên công ty tiếng Nhật không kèm さん, 様, 株式会社, 社, 担当 hay tên ngành (銀行, 電機…);
   - nội dung của câu: chuyện kinh doanh, con số nhỏ, tên tính năng kể bằng từ thường;
   - code hay dữ liệu dán vào mà từng dòng trông như câu văn, và một hai chữ thường còn lại quanh đoạn code đã bỏ.

   Ba lớp bù: danh sách từ riêng, trích ngắn, và admin xem trước lần gửi đầu.
6. **Còn từ khoá bí mật ở bất cứ đâu trong câu thì giữ lại cả câu,** kể cả khi nó nằm xa phần được trích. Mất câu thì hồ sơ kém đi một chút; đoán sai thì lộ.
7. **Trích đoạn không thể thành lệnh hay định dạng:** một dòng, trong «…», không có ký tự đóng trích dẫn, thẻ, Markdown, ký tự ẩn. Câu bảo AI bỏ qua chỉ dẫn thì giữ lại, theo các cách nói quen ở ba thứ tiếng; nói vòng thì lọt. Đây chỉ là lớp ngoài: lớp chắc là AI không có tool, đầu ra theo khuôn và code kiểm bằng chứng (203).
8. **Phần `local` tách khỏi hồ sơ:** id session, giờ, tên thật của bí danh chỉ để hiện trên máy admin.

## Phương án đã loại
- **Mở rộng bộ quét mẫu của 201:** mỗi vòng review lại có mẫu lọt mới; bản chất là liệt kê cái xấu.
- **Che theo từ điển tên người:** cần dữ liệu ngoài, vẫn sót tên khách hàng.
- **Nhờ một AI che hộ:** phải gửi bản chưa che đi trước.
- **Bản tóm tắt riêng cho admin xem:** dễ đọc hơn, nhưng admin duyệt thứ không phải thứ được gửi.
- **Danh sách loại trừ dự án:** quên khai một dự án khách hàng là lộ.

## Hệ quả
- Từ tiếng Anh hiếm thành `[từ-lạ]`, câu khó đọc hơn một chút. Thêm từ vào `domain/known-words.ts` khi thấy che nhầm; không thêm tên riêng.
- Session có đọc file ngoài dự án không soi được, dù chỉ một lần.
- 203 ghi hồ sơ ra đĩa thì phải mở luật L20 có chủ đích, và gửi đúng file admin đã xem.
- Tool sai về phía loại dư: session có `ls ..` hay mở worktree đặt ngoài thư mục dự án bị loại cho tới khi khai thêm thư mục đó.
- 204 cần chỗ khai dự án được phép và từ riêng; 205 không lưu hồ sơ đầy đủ.
