# Context: Coaching (tool session-coach)

- Vị trí code: `apps/app/src/tools/session-coach/contexts/coaching` (tạo ở 203)
- Loại: Core domain (của tool)
- Quyết định: ADR-0082 (hai vai AI, kiểm phát hiện, dấu nơi nhận)

## Trách nhiệm
Nhận hồ sơ đã che của một session, nhờ AI nêu chỗ nghẽn và lời phải nhắc nhiều lần, kiểm từng điều bằng code và một lượt AI phản biện, rồi viết trang phát hiện cho admin. Không đọc transcript, không biết ổ đĩa, provider hay lệnh nào đang gọi. Chưa có bảng, chưa có event.

## Model
| Khái niệm | Code | Ghi chú |
|---|---|---|
| Phát hiện | `CoachFinding`, `DraftFinding` | Loại: `bottleneck`, `repeated_correction`. Tối đa 3 |
| Cách sửa | `FixPlace`, `fix.text` | Đúng một; nơi đặt trong danh sách cho phép, không có hook và quyền |
| Hồ sơ đã gửi | `SentDossier` | Chữ đúng như AI nhận, kèm dữ liệu của nó trên máy |
| Kiểm bằng chứng | `checkFindings`, `DropReason` | Mã dòng phải có trong bản đã gửi và hợp với loại phát hiện |
| Phản biện | `readVerdicts`, `Verdict` | `keep`, `lower`, `drop`; không nhắc tới là `drop` |
| Phần "Thấy" | `measure` | Mọi con số do code tính từ `DossierFacts` |
| Chữ của AI | `prose`, `title`, `pasteable`, `unsafeFix` | Không tin cậy |
| Trang phát hiện | `findingPage` | Trả tên thật cho bí danh; chỉ ở trên máy admin |
| Soi một session | `ReviewSession` | Cửa vào |

## Invariant
- Phát hiện chưa qua phản biện không bao giờ tới tay admin.
- Không câu nào của AI có số đo tới tay admin.
- `repeated` chỉ đúng khi cùng một chuyện có ở từ 3 session, tính cả session này.
- Không có số đo nào cho dòng được dẫn thì phát hiện bị bỏ: phần "Thấy" không bao giờ trống.
- Chữ được kiểm là đúng chữ sẽ in.
- Dòng admin đã xoá trước khi gửi không làm chứng được.
- Lượt hai chỉ thêm lời của AI lượt một, không thêm dữ liệu nào khác của admin.

## Port
| Port | Hệ ngoài | Adapter / fake |
|---|---|---|
| `CoachAi` (`application/coach-ai.port.ts`) | AI đang cấu hình của app | `sessionReviewRuntime` ở composition root / đồ giả trong test |
