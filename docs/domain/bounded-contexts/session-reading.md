# Context: Session Reading (tool session-coach)

- Vị trí code: `apps/app/src/tools/session-coach/contexts/session-reading` (tạo ở 200)
- Loại: Supporting (của tool); dùng lại được ngoài app
- Quyết định: ADR-0080 (nguồn transcript)

## Trách nhiệm
Đọc transcript Claude Code trên chính máy chạy app, tách prompt người gõ, lời gọi tool và kết quả, đếm những gì không hiểu. Không biết gì về cấu hình harness, không gọi AI, không lưu. Chưa có bảng, chưa có event.

## Model
| Khái niệm | Code | Ghi chú |
|---|---|---|
| Nguồn session | `SessionSource`, `parseSessionSource` | Kiểm bằng chữ theo hệ điều hành, trước khi chạm hệ file |
| Dòng transcript | `TranscriptLine`, `parseTranscriptLine` | `message`, `metadata`, `unknown_type`, `bad_shape`, `bad_json`; chỗ duy nhất biết định dạng |
| Sự kiện session | `SessionEvent` | `prompt`, `slash_command`, `machine_text`, `tool_use`, `tool_result`; mang chữ thô, chỉ ở bộ nhớ |
| Số đếm của nguồn | `SourceTally`, `TallyReport` | Không giữ chữ nào; lọc dòng chép theo `uuid`, nối kết quả với lời gọi trên cả nguồn |
| Lần đọc | `ReadSessionSource`, `SourceReport` | Từ đầu tới cuối, có trần thời gian, huỷ được |

## Invariant
- Mỗi dòng không trống được đếm đúng một lần trong `lines`, hoặc ở `partialTails` khi là đuôi đang ghi dở.
- Có dữ liệu mà không nhận ra dòng hội thoại nào thì là `unrecognized`, không phải "0 session".
- Lỗi file chỉ là mã; không đường dẫn nào ra khỏi context.
- Không theo liên kết bên trong nguồn, không mở UNC nào ngoài WSL.

## Port
| Port | Hệ ngoài | Adapter / fake |
|---|---|---|
| `SessionFiles` (`shared/ports/session-files.port.ts` của tool) | Hệ file | `NodeSessionFiles` / `FakeSessionFiles`, chung một hợp đồng test |
| `DistroStatus` (`shared/ports/distro-status.port.ts` của tool) | `wsl.exe` | `WslDistroStatus` / `FakeDistroStatus` |
