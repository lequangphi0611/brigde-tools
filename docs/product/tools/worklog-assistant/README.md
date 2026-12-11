# Hướng dẫn tool: worklog-assistant (Worklog Assistant)

Trạng thái: **chưa có code** (lộ trình đã duyệt 2026-12-10, story 085–101). File này ngắn có chủ ý; khi tool có màn hình và context thật, mở rộng theo mẫu `docs/product/tools/translator/README.md` (nghiệp vụ, màn hình, context, thư mục code, e2e, lệnh, bẫy đã biết). Quy ước: cập nhật theo màn hình, context, lệnh, ADR; không ghi theo story.

## Tool làm gì

Giúp mỗi người log work hằng ngày lên Jira (Server/DC nội bộ) bằng PAT của chính mình: kể lại công việc trong ô chat → AI soạn nháp theo bộ rule (bảng ánh xạ dự án/ticket, mẫu tham chiếu, instruction) → người dùng review, sửa → xác nhận → log hàng loạt. Tổng giờ ngày (gồm worklog log tay) và lịch ngày thiếu (< 7h) do code tính, không do AI.

## Đọc gì

- Vision, phạm vi, ràng buộc, phương án: `docs/product/tools/worklog-assistant/vision.md`.
- Lộ trình và story (085–101): `docs/product/tools/worklog-assistant/roadmap.md`. Cổng bắt đầu: 069 + 073 của epic claude-sdk-migration xong; 087 cần 067 merge.
- Đăng nhập, quyền theo tool, member qua LAN: `docs/product/epics/platform.md`.
- Shell nhiều tool, đăng ký tool, quyền route: ADR-0017 (`docs/architecture/adr/0017-web-multi-tool-shell-router-feature-structure.md`).
- Cấu trúc thư mục đích và luật import: ADR-0028 (`docs/architecture/adr/0028-per-tool-structure-backend-and-docs.md`).

## Luật riêng của tool (đã chốt ở vision)

- AI chỉ soạn nháp; mọi ghi Jira có hộp xác nhận; không có đường ghi Jira không qua người dùng.
- PAT mã hoá qua kho bí mật dùng chung (087); không xuất hiện trong log, response, lỗi; request trình duyệt không mang token hay định danh Jira; một định danh Jira gắn một tài khoản app.
- Không gọi Jira thật hay AI thật trong test: port `JiraGateway` có fake trong `test-harness/` trước adapter thật.
- Lệnh chẩn đoán `jira-check` (M0) chỉ in mã và số đếm, không in dữ liệu công ty.

## Thư mục đích (theo ADR-0028; chưa tạo)

- Web: `apps/app/web/src/tools/worklog-assistant/features/<x>`.
- Backend: `apps/app/src/tools/worklog-assistant/{contexts/worklog,contexts/logging-rules,queries,http,shared,cli,test-harness}`; route khai báo `{ tool: "worklog-assistant", access }` qua `createApiRouter`.
- Docs: `docs/product/tools/worklog-assistant/`; hai context sẽ thêm doc ở `docs/domain/bounded-contexts/` và dòng trong `docs/domain/context-map.md` (cột Tool = `worklog-assistant`).
- Không import `tools/translator` hay tool khác; phần dùng chung (kho bí mật) ở `apps/app/src/shared/`.

## Tìm spec của tool

Số story 085–101 trong `docs/product/tools/worklog-assistant/roadmap.md`; spec ở `docs/features/NNN-slug/spec.md` có dòng `Tool: worklog-assistant`.
