# ADR-0082: AI soi session

- Trạng thái: Accepted (2026-12-29, orchestrator tự đặt theo quyền uỷ của user cho chiến dịch session-coach; chờ user xem lại ở điểm dừng 1)
- Ngày: 2026-12-29
- Story: 203 (`docs/features/203-session-review/spec.md`)
- Liên quan: ADR-0084 (dòng thời gian), ADR-0085 (hồ sơ đã che), ADR-0003 và ADR-0039 (gọi AI); ngoại lệ so với ADR-0052; vision `docs/product/tools/session-coach/vision.md` mục 4b, 5b, 9.6

## Bối cảnh
AI đọc hồ sơ một session rồi nói chỗ nào đáng sửa. Ba rủi ro: phát hiện nghe hay mà sai, chữ trong transcript điều khiển được AI, và nội dung tới một nơi admin không ngờ. User nói rõ phát hiện bịa là kết quả tệ nhất, và cần xem nội dung trước lần gửi đầu.

## Quyết định
1. **Hai vai, code điều phối.** Người soi nêu tối đa 3 phát hiện; người phản biện cố bác. Giữa hai lượt và sau lượt hai là code: kiểm dòng dẫn chứng có thật, đúng loại, đủ lớn; tính số; so với session khác. AI không có tool, không nhiều lượt, không thấy nhau trừ qua code. Im lặng về một phát hiện là bác; lượt phản biện hỏng thì không có kết quả.
2. **Con số chỉ do code viết.** AI được dặn không viết số đo; câu nào vẫn có thì code bỏ. Phần "Thấy" lấy từ `DossierFacts`, không gửi AI.
3. **Chữ của AI cũng không tin cậy.** Nó đọc nội dung không tin cậy. Code làm sạch trước (ký tự ẩn, dấu đóng khung), rồi bỏ phát hiện có link, lệnh tải hay cài, nới quyền, thêm hook, xoá file, bỏ kiểm, xét trên đúng chữ sẽ in. Bỏ nhầm lời khuyên tốt cũng là lỗi: công cụ kiểm quen (`npx vitest`) và lời cấm ("đừng bỏ qua test") được cho qua. Cách sửa chỉ là chữ để admin chép, tool không áp dụng gì. Đây là danh sách mẫu, không kín: admin vẫn phải đọc trước khi chép.
4. **Hai bước.** Lệnh ghi đúng thứ sẽ gửi ra file rồi dừng. `--send` gửi nội dung đang ở trong file; chỉ được bớt chữ. Sổ ghi có trước khi gửi.
5. **AI của app, không có cấu hình riêng.** Theo `ai.provider` đang chọn, bằng key của app khi là API. ADR-0052 cho mỗi người một key; ở đây chỉ admin dùng, trên máy chạy app, nên dùng key của app. Không đổi sang provider khác khi lỗi.
6. **Dấu nơi nhận.** Mã băm ngắn của bốn phần: cách gọi, địa chỉ, model, tài khoản. Với CLI thì lấy từ cấu hình của app, biến môi trường, file `--settings`, và phần định tuyến (biến môi trường, lệnh lấy key) trong cài đặt Claude Code của người dùng; quyền và model hằng ngày ở đó không tính. Khác lần đồng ý trước thì dừng, nói phần nào khác, hỏi một lần; kiểm lại ngay trước mỗi lượt gọi. Chỉ mã băm được lưu, không giá trị nào. Đăng nhập CLI bằng tài khoản khác thì dấu không đổi.
7. **Port `CoachAi` ở context `coaching`,** adapter ở composition root. Tool không import AI core.

## Phương án đã loại
- **Một lượt AI:** rẻ hơn một nửa, nhưng không có gì chặn phát hiện nghe hợp lý mà sai.
- **Agent nhiều lượt có tool đọc file:** đọc được nhiều hơn, nhưng transcript có thể ra lệnh cho nó, và admin không xem trước được thứ nó đọc.
- **Để AI viết số rồi code kiểm lại:** khó so một câu văn với một con số; bỏ hẳn thì chắc hơn.
- **Đưa phát hiện chưa phản biện kèm cảnh báo:** admin vẫn mất công với phát hiện sai.
- **Admin sửa tự do bản xem trước:** chữ thêm vào cũng rời máy mà chưa qua bước che.

## Hệ quả
- Mỗi session tốn hai lần gọi; hồ sơ được gửi hai lần tới cùng một nơi. Với API, nơi nhận từ chối dạng yêu cầu (HTTP 400) thì AI core có thể gửi lại một lần tới đúng nơi đó.
- Lượt hai gửi thêm lời của AI lượt một, admin không xem trước phần này; nó chỉ dựa trên bản đã xem.
- Lệnh ghi nhiều loại file nên chỗ ghi đĩa duy nhất của tool chuyển sang `cli/coach-folder.ts` (luật L20).
- 206 dùng lại `ReviewSession` khi chạy nền; phần đồng ý và xem trước phải có ở app trước đó.
