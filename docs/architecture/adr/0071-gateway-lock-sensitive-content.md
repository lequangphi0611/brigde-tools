# ADR-0071: Khoá gateway cho nội dung nhạy cảm

- Trạng thái: Accepted (2026-12-24, user duyệt trước khi mở 174: "Duyệt, mở 174b"; Proposed 2026-12-23 ở 171; gồm "Bổ sung 173")
- Ngày: 2026-12-23
- Story: 171 (`docs/features/171-channel-summary/spec.md`)
- Liên quan: vision `docs/product/tools/slack-catchup/vision.md` mục 6 "Ràng buộc LLM"; ADR-0040 (Kho bí mật AI, base URL một giá trị của app), ADR-0052 (luật key chung), ADR-0039 (AI core), ADR-0070 (kết nối Slack chỉ đọc)

## Bối cảnh
User cho phép gửi nội dung Slack tới **LLM do khách hàng cung cấp**, qua gateway đã cấu hình trong Bridge Tools, và chỉ tới đó. Base URL của gateway là **một** giá trị chung của app (ADR-0040): admin đổi giá trị này thì mọi tính năng AI đi tới nơi mới, kể cả nội dung Slack. Các tính năng AI khác (dịch, worklog) không cần chặn việc này; Slack Catchup thì cần, vì phép của user gắn với gateway cụ thể. Thêm nữa, AI core có provider `claude-cli` (ADR-0003) đi tới nơi khác hẳn gateway.

## Quyết định
1. **Dấu vân gateway đã xác nhận.** Admin xác nhận gateway hiện tại được nhận nội dung Slack; app giữ dấu vân base URL lúc xác nhận. Dấu vân = 8 hex đầu sha256 của base URL đã chuẩn hoá (`baseUrlFingerprint`, 067), đúng giá trị trang Cài đặt AI và `ai-check` đang hiện, nên admin đối chiếu được bằng mắt. 171 chỉ định nghĩa luật và chỗ kiểm; 173 lưu xác nhận của admin, 172 nhận dấu vân từ người chạy lệnh.
2. **Kiểm trước mỗi lần gọi, bằng chính credential sẽ dùng.** Adapter `catchupAiOf` (composition root) giải credential, tính dấu vân base URL của credential đó, gọi `gatewayLockVerdict` (domain của tool), rồi mới `provider.call` với đúng credential đó. Không có khoảng hở giữa kiểm và dùng. Chưa xác nhận → `gateway_not_confirmed`; lệch → `gateway_changed`; cả hai không gửi request nào. Credential và dấu vân xác nhận đọc lại mỗi lần gọi.
3. **Chỉ provider API.** Adapter AI thật của tool (`buildRealCatchupAi`) chỉ dựng `AnthropicApiProvider`, không nhận provider từ ngoài (test chỉ tiêm `fetch`); `catchupAiOf` (nhận provider bất kỳ) chỉ gọi trong composition root. Không có nhánh `claude-cli`, không đường dự phòng. Luật L19 giữ: tool không nhắc `ClaudeCliProvider`, `runClaudeCli`, `child_process`; đoạn adapter trong composition root chỉ dựng `AnthropicApiProvider`.
4. **Tool không thấy key hay base URL.** Port `CatchupAi` của tool chỉ nhận prompt, nội dung, schema; tool không import Kho bí mật AI hay `@app/ai-core` (L19).
5. **Lỗi khoá là lỗi dừng.** Bước tóm (`SummarizeChannel`) gặp `gateway_*` thì dừng ngay, không gọi thêm.

## Bổ sung 173 (2026-12-24): admin xác nhận
User duyệt cùng ADR 2026-12-24.
- Xác nhận lưu ở `SettingStore` (`catchup.gatewayConfirmation`: dấu vân, thời điểm, userId). Vắng hay hỏng là chưa xác nhận.
- Admin gửi kèm dấu vân đang nhìn; khác dấu vân hiện tại thì từ chối `gateway_changed`, nên không xác nhận nhầm gateway chưa xem.
- Tool đọc gateway hiện tại qua port `CurrentAiGateway` (dấu vân, dạng che), không thấy base URL. Trạng thái cho admin xem dùng cùng `gatewayLockVerdict` với lúc gọi AI.
- 176 đưa `readConfirmedGateway` vào `confirmedGateway` của adapter, đọc lại mỗi lần gọi.

## Bổ sung 176 (2026-12-24): song song và gửi lại
- `MemoAiCalls` (tool) bọc port `CatchupAi`: chạy tối đa 3 lần gọi cùng lúc và gửi lại một lần khi gateway bảo chờ. Mỗi request vẫn là một lần `call` riêng của adapter, nên mục 2 áp dụng cho từng request: đổi base URL trong lúc đang chờ thì lần gửi lại trả `gateway_changed`, không gửi gì.
- Lỗi khoá ở một request cắt các request đang chạy song song và chặn mọi request sau.
- Chỉ channel không chung với tổ chức khác được gửi (user chốt 2026-12-24, tạm thời): phép gửi tới LLM của khách hàng chưa bao gồm tin của người ngoài công ty.

## Phương án đã loại
- **Tool tự kiểm trước rồi mới gọi port** (port trả dấu vân hiện tại): có khoảng hở giữa lúc đọc dấu vân và lúc adapter giải credential để gọi; adapter vẫn phải kiểm lại.
- **So nguyên chuỗi base URL**: phải lưu và hiện base URL rõ cho admin xác nhận; dấu vân đã có sẵn trên màn Cài đặt AI.
- **Dấu vân đủ 64 hex**: an toàn hơn trước va chạm cố ý, nhưng người có quyền đổi base URL là admin, vốn xác nhận lại được; 8 hex chỉ cần phát hiện thay đổi và khớp cái admin nhìn thấy.
- **Danh sách host cho phép trong code**: user không muốn sửa code khi đổi gateway; phép gắn với lựa chọn của admin.

## Hệ quả
- Đổi base URL (kể cả chỉ đổi đường dẫn) làm Slack Catchup dừng tới khi admin xác nhận lại; màn của 173/176 phải nói rõ lý do.
- Dấu vân không cho biết model phía sau gateway; user đã cho phép mọi model ở gateway đó.
- Nếu sau này có domain Slack của khách hàng khác, phép LLM phải hỏi lại (vision); khoá gateway không giải quyết việc đó.
