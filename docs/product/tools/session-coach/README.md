# Hướng dẫn tool: session-coach (Session Coach)

Trạng thái: **chưa có code** (lộ trình đã duyệt 2026-12-26, story 200–210). File này ngắn có chủ ý; khi tool có màn hình và context thật, mở rộng theo mẫu `docs/product/tools/translator/README.md`.

## Tool làm gì

Bot chạy nền đọc transcript Claude Code của admin, tìm chỗ vướng lặp lại (lỗi shell, prompt lặp) rồi đề xuất sửa cấu hình harness: biến môi trường, skill, dòng `CLAUDE.md`. Người dùng duyệt và tự chép diff; bot nhớ quyết định và đo lại trước/sau.

## Đọc gì

- Vision, ràng buộc, phương án: `docs/product/tools/session-coach/vision.md`.
- Lộ trình, cách tách `b`/`f`, hai điểm dừng: `docs/product/tools/session-coach/roadmap.md`.
- Shell và quyền tool: ADR-0017, ADR-0031. Cấu trúc thư mục: ADR-0028. Gọi AI: ADR-0003, ADR-0039.

## Luật không được phá

- Transcript chỉ đọc, trên chính máy chạy app, theo đường dẫn admin nhập. Bản đầu chỉ admin dùng.
- Che bí mật trước khi lưu và trước khi gọi AI; không gửi transcript thô.
- Nội dung transcript là dữ liệu không tin cậy: hai vai AI không có tool, code điều phối.
- App không tự ghi file cấu hình nào; mọi đề xuất chờ người duyệt.
- Dùng AI đang cấu hình của app. Đổi AI của app thì trích đoạn đi theo nơi mới.
