# Context: Session Reading (tool session-coach)

- Vị trí code: `apps/app/src/tools/session-coach/contexts/session-reading` (tạo ở 200)
- Loại: Supporting (của tool); dùng lại được ngoài app
- Quyết định: ADR-0080 (nguồn transcript), ADR-0081 (tín hiệu đã che), ADR-0084 (dòng thời gian), ADR-0085 (hồ sơ session đã che)

## Trách nhiệm
Đọc transcript Claude Code trên chính máy chạy app, tách prompt người gõ, lời gọi tool và kết quả, đếm những gì không hiểu; rút tín hiệu (lỗi shell lặp, prompt lặp, lệnh bị từ chối), che bí mật và gom nhóm; dựng dòng thời gian từng session, nối session thành việc tới PR, tính mức thường gặp và gợi ý session đáng soi; dựng hồ sơ đã che của một session thuộc dự án được phép. Không biết gì về cấu hình harness, không gọi AI, không lưu. Chưa có bảng, chưa có event.

## Model
| Khái niệm | Code | Ghi chú |
|---|---|---|
| Nguồn session | `SessionSource`, `parseSessionSource` | Kiểm bằng chữ theo hệ điều hành, trước khi chạm hệ file |
| Dòng transcript | `TranscriptLine`, `parseTranscriptLine` | `message`, `metadata`, `unknown_type`, `bad_shape`, `bad_json`; chỗ duy nhất biết định dạng |
| Sự kiện session | `SessionEvent` | `prompt`, `slash_command`, `machine_text`, `claude_text`, `tool_use`, `tool_result`; mang chữ thô, chỉ ở bộ nhớ |
| Số đếm của nguồn | `SourceTally`, `TallyReport` | Không giữ chữ nào; lọc dòng chép theo `uuid`, nối kết quả với lời gọi trên cả nguồn |
| Lần đọc | `ReadSessionSource`, `SourceReport` | Từ đầu tới cuối, có trần thời gian, huỷ được |
| Tín hiệu, chỗ vướng | `FrictionSignal`, `FrictionPattern`, `SignalReport` | Hợp đồng ra ngoài context, ở `shared/signals/friction-signal.ts` của tool |
| Bộ thu tín hiệu | `SignalCollector`, `ExtractSignals` | Nối kết quả với lời gọi sau khi đọc hết; loại trừ dự án trước khi gom |
| Nhãn lệnh, loại lỗi | `summarizeCommand`, `classifyShellError`, `verdictOf` | Danh sách cho phép; lỗi bình thường (test đỏ, tìm không thấy, dò file) không thành tín hiệu |
| Lệnh bị từ chối | `refusalOf`, `hookResultOf`, `HookRunRule` | Kết quả lỗi không có mã thoát: hook, quyền, sai tham số…; hook chạy lệnh hộ tách khỏi hook chặn thật nhờ câu đánh dấu người dùng khai |
| Lỗi chưa hiểu | `tellingLine`, `maskOutputLine`, `UnknownGroup` | Chỉ cho file mẫu trên máy người dùng; giữ từ theo danh sách `domain/error-words.ts` |
| Che, gom prompt | `maskPrompt`, `normalizePrompt`, `groupPrompts` | Bộ bí mật giả ở `domain/testing/secret-samples.ts` |
| Dòng thời gian | `SessionTimeline`, `TimelineCollector`, `splitLane` | Hợp đồng ở `shared/timeline/session-timeline.ts` của tool; chỉ số và nhãn. `BuildTimelines` là cửa vào |
| Tên lệnh, kết quả lệnh | `WorkCommand`, `judgeRun` | Cụ thể hơn `CommandSummary`; xanh phải có bằng chứng |
| Vòng đỏ | `RedLoop`, `redLoops` | Theo từng lệnh kiểm trong một session |
| Việc, chặng | `WorkItem`, `WorkPhase`, `workItems` | Các đoạn session cùng nhánh git; chia tới lúc tạo PR |
| Mức thường gặp, session đáng soi | `WorkBaseline`, `ReviewCandidate` | Trong từng nguồn; gợi ý xem ở đâu, không phải phát hiện |
| Tên riêng, gợi ý câu đánh dấu | `PrivateNames`, `HookRunSuggestion` | Chữ thô, ở phần `local` của `BuiltTimelines`: chỉ hiện trên máy admin |
| Hồ sơ session | `SessionDossier`, `PrepareDossiers`, `buildDossier`, `dossierText` | Hợp đồng ở `shared/dossier/session-dossier.ts` của tool; `dossierText` là đúng từng ký tự AI nhận |
| Số đo của hồ sơ | `DossierFacts`, `factsOf` | (203) Hợp đồng ở `shared/dossier/dossier-facts.ts`; không gửi AI |
| Dự án có session | `ListSessionProjects`, `projectRootOf` | (203) Để admin đánh dấu thay vì gõ đường dẫn; chữ thô, chỉ ghi vào file trên máy admin |
| Dự án được phép | `ProjectAccess`, `parseAllowedProject`, `commandParts` | Xét mọi dòng của mọi file; không kiểm được thì loại; `culpritOf` cho biết đường dẫn nào gây ra |
| Che câu | `draftSpoken`, `maskSpoken`, `PrivateTerms`, `withoutCode`, `withoutNames` | Chỉ giữ từ biết trước; câu mẫu ở `domain/testing/spoken-samples.ts` |
| Lời sửa, lời nhắc | `correctionCues`, `SpokenCollector` | So mặt chữ, ba thứ tiếng |

## Invariant
- Mỗi dòng không trống được đếm đúng một lần trong `lines`, hoặc ở `partialTails` khi là đuôi đang ghi dở.
- Có dữ liệu mà không nhận ra dòng hội thoại nào thì là `unrecognized`, không phải "0 session".
- Lỗi file chỉ là mã; không đường dẫn nào ra khỏi context.
- Không chữ thô nào của transcript ra khỏi context; trích đoạn chỉ do `maskPrompt`, `maskOutputLine`, `maskSpoken` tạo.
- Câu của hook và dòng output không nằm trong `SignalReport`.
- Chưa khai câu đánh dấu thì không kết quả nào từ hook được gọi là "bị chặn".
- Đổi luật phân loại, danh sách chương trình, cách che hay ngưỡng gom thì tăng `RULES_VERSION`.
- Các đoạn của một dòng thời gian nối liền, không chồng, cộng lại bằng cả session; `unknown` luôn kèm lý do.
- Hợp đồng dòng thời gian không có chữ của transcript; tên riêng chỉ là mã `loại#băm`.
- Chưa khai dự án nào thì không có hồ sơ nào. Có dòng hay file của session không đọc được thì không có hồ sơ cho session đó.
- Hồ sơ không có id session, đường dẫn, tên nhánh, mã băm, ngày giờ thật; đổi nghĩa trường thì tăng `DOSSIER_VERSION`.
- Tổng các dòng thời gian cộng `omitted.timeMs` bằng cả session.
- Hai nhánh git khác tên không bao giờ thành một việc.
- Đổi luật chia thời gian hay ngưỡng thì tăng `TIMELINE_VERSION`.
- Hai nguồn không bao giờ gộp chung một chỗ vướng.
- Không theo liên kết bên trong nguồn, không mở UNC nào ngoài WSL; chỉ thêm lại dấu phân cách ở đầu cho host WSL.

## Port
| Port | Hệ ngoài | Adapter / fake |
|---|---|---|
| `SessionFiles` (`shared/ports/session-files.port.ts` của tool) | Hệ file | `NodeSessionFiles` / `FakeSessionFiles`, chung một hợp đồng test |
| `DistroStatus` (`shared/ports/distro-status.port.ts` của tool) | `wsl.exe` | `WslDistroStatus` / `FakeDistroStatus` |
