# Hướng dẫn tool: slack-catchup (Slack Catchup, tên tạm)

Trạng thái: **chưa có code** (lộ trình đã duyệt, story từ 145b). File này ngắn có chủ ý; khi tool có màn hình và context thật, mở rộng theo mẫu `docs/product/tools/translator/README.md`. Quy ước: cập nhật theo màn hình, context, lệnh, ADR; không ghi theo story.

## Tool làm gì

Người vừa nghỉ về chọn 4–5 channel Slack và khoảng ngày nghỉ, nhận một memo chia theo việc cần làm, mỗi ý có link về tin gốc.

## Đọc gì

- Vision, ràng buộc, rủi ro, phương án: `docs/product/tools/slack-catchup/vision.md`.
- Lộ trình, cách tách `b`/`f`, điểm dừng: `docs/product/tools/slack-catchup/roadmap.md`.
- Shell và quyền tool: ADR-0017, ADR-0031. Cấu trúc thư mục: ADR-0028. Key AI: ADR-0040, ADR-0052. Niêm phong token: ADR-0043.

## Luật không được phá

- Slack chỉ đọc: port không có thao tác ghi, method nằm trong danh sách cố định, token có scope ngoài danh sách bị từ chối.
- Chỉ đọc channel người dùng đã chọn, ở workspace admin cho phép.
- Nội dung Slack chỉ đi qua gateway AI admin đã xác nhận; base URL đổi thì dừng. Không qua `claude` CLI.
- Không lưu tin gốc. Token và nội dung không vào log, response hay output của lệnh.

## Tìm spec của tool

Story 145–153 (hậu tố `b` backend, `f` giao diện) trong lộ trình ở trên; spec ở `docs/features/NNN-slug/spec.md` có dòng `Tool: slack-catchup`.
