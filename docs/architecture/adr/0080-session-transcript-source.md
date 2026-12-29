# ADR-0080: Nguồn transcript Claude Code

- Trạng thái: Accepted (2026-12-26, orchestrator tự đặt theo quyền uỷ của user: "không cần tôi approved gì, orchestrator toàn quyền"; chờ user xem lại ở điểm dừng 1)
- Ngày: 2026-12-26
- Story: 200 (`docs/features/200-session-scan/spec.md`)
- Liên quan: vision `docs/product/tools/session-coach/vision.md` mục 5–7, 12.3; ADR-0028 (cấu trúc theo tool), ADR-0002 (port và fake)

## Bối cảnh
Session Coach cần đọc lịch sử session Claude Code trên chính máy chạy app: WSL, Windows, sau này là Mac. Tài liệu chính thức nói định dạng dòng là nội bộ, đổi giữa các phiên bản, script tự đọc có thể vỡ ở bất kỳ bản nào. Transcript lưu dạng rõ, có thể chứa bí mật và nội dung không tin cậy.

## Quyết định
1. **Đọc thẳng file `.jsonl`**, chấp nhận rủi ro định dạng, vì có ngay lịch sử khoảng 30 ngày. Đường lùi khi định dạng hay vỡ: hook `PostToolUseFailure` (có tài liệu, nhưng chỉ thấy từ lúc cài).
2. **Dòng lạ không bao giờ bị bỏ im.** Mỗi dòng vào đúng một nhóm: hội thoại, phụ đã biết, `unknownType`, `badShape`, `badJson`, `tooLong`, chép lại. Ba nhóm lạ được đếm theo phiên bản Claude Code. Có dòng mà không nhận ra dòng hội thoại nào thì nguồn là `unrecognized`, không phải "0 session".
3. **Lõi đọc là context riêng `session-reading`** trong tool. Không import app, gói ngoài, hay kiến thức harness (luật L20), để sau này dùng lại cho skill của member và chuyên gia prompt.
4. **Cổng chỉ đọc `SessionFiles`**, lỗi là mã, không kèm thông điệp hệ điều hành vì thông điệp có đường dẫn. Không theo liên kết bên trong nguồn.
5. **Kiểm đường dẫn theo hệ điều hành của máy chạy, trước khi chạm hệ file.** Windows: ổ đĩa có chữ cái, và UNC chỉ với `wsl.localhost`, `wsl$`. Mac, Linux: đường dẫn tuyệt đối. Mọi UNC khác bị từ chối vì chỉ cần hỏi "có tồn tại" là Windows có thể tự xác thực tới máy đó. (Bổ sung 2026-12-27) Dấu phân cách bị mất ở đầu chỉ được thêm lại khi đoạn đầu đúng là một trong hai host WSL đó; `\máy\thư-mục` với tên khác vẫn bị từ chối, không đoán là UNC.
6. **Đọc WSL qua `\\wsl.localhost`.** Hỏi distro có đang chạy không bằng `wsl.exe --list`, tên distro chỉ dùng để so, không đưa vào tham số.
7. **Lọc trùng theo `uuid` trong một nguồn**, vì `/branch` và `--fork-session` chép lịch sử sang file mới. Tài liệu không nói `uuid` được giữ, nên đây là giả định; báo cáo có số file nhánh và số dòng chép để thấy khi nó sai.
8. **Chỉ nhận file ở vị trí đã biết:** `<dự án>/<session>.jsonl`, `<dự án>/agent-*.jsonl`, `<session>/subagents/**/agent-*.jsonl`. Không vào `memory/`, `tool-results/`…, không đọc bản `*.orphaned-*`.
9. **Prompt người gõ:** tin dấu hiệu Claude Code ghi trước, đoán sau, và luôn tách hai số.

## Phương án đã loại
- **Hook ngay từ đầu:** phải cài trên từng môi trường và chờ vài tuần mới có dữ liệu để quyết ở điểm dừng 1.
- **`/export` hay `claude -p --resume`:** kênh có tài liệu, nhưng phải chạy theo từng session, và cách sau tốn lượt gọi model.
- **`wsl.exe` đọc file trong distro:** nhanh hơn nhưng phải đưa đường dẫn người dùng gõ vào lệnh. Giữ làm đường lùi khi `\\wsl.localhost` không chạy được từ Task Scheduler. Để chỉ lấy số một lần thì chạy thẳng lệnh trong WSL với đường dẫn Linux cũng được.
- **Đọc chung một context với chuyên gia harness:** ít thư mục hơn, nhưng biên chỉ còn là lời dặn.

## Hệ quả
- Thao tác file bị treo không huỷ được, và `process.exit` cũng chờ nó. Lệnh CLI tự kết thúc process; app nền (205) phải đọc ở process con.
- Claude Code đổi định dạng thì số đếm lạ tăng và phải sửa `transcript-line.ts`; đó là chỗ duy nhất biết định dạng.
- Danh sách type phụ là theo quan sát, sẽ lỗi thời; hậu quả chỉ là `unknownType` tăng.
- Ổ mạng đã gán chữ cái trên Windows chưa bị nhận ra (204 xử lý khi lưu nguồn).
- 204, 205 sẽ bổ sung ADR này: danh tính nguồn khi chuyển máy, process con có hạn giờ, bỏ lượt khi distro tắt.
