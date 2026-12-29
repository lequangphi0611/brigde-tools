# Hướng dẫn tool: prompt-coach (Prompt Coach)

Trạng thái: **chưa có code, tạm dừng** (user, 2026-12-26); thay bằng Session Coach: `docs/product/tools/session-coach/README.md`. File này ngắn có chủ ý; khi tool có màn hình và context thật, mở rộng theo mẫu `docs/product/tools/translator/README.md` (nghiệp vụ, màn hình, context, thư mục code, e2e, lệnh, bẫy đã biết). Quy ước: cập nhật theo màn hình, context, lệnh, ADR; không ghi theo story.

## Đọc gì

- Vision và phương án: `docs/product/tools/prompt-coach/vision.md`.
- Lộ trình và story (036–047): `docs/product/tools/prompt-coach/roadmap.md`. Story 039 trở đi cần AI core và đăng nhập của epic `docs/product/epics/platform.md`.
- Shell nhiều tool, đăng ký tool, quyền route: ADR-0017 (`docs/architecture/adr/0017-web-multi-tool-shell-router-feature-structure.md`).
- Cấu trúc thư mục đích và luật import: ADR-0028 (`docs/architecture/adr/0028-per-tool-structure-backend-and-docs.md`).

## Thư mục đích (theo ADR-0028; chưa tạo)

- Web: `apps/app/web/src/tools/prompt-coach/features/<x>`.
- Backend: `apps/app/src/tools/prompt-coach/{contexts/coaching,queries,http,shared,cli,test-harness}`; route khai báo `{ tool: "prompt-coach", access }` qua `createApiRouter`.
- Docs: `docs/product/tools/prompt-coach/`; context Coaching sẽ thêm doc ở `docs/domain/bounded-contexts/` và dòng trong `docs/domain/context-map.md` (cột Tool = `prompt-coach`).
- Dùng chung với tool khác thì đưa xuống `apps/app/src/shared/` hoặc `contexts/` gốc của `apps/app/src` (nền tảng, tạo khi cần); tool này không import `tools/translator`.
- Mẫu nối route `/api/*`: hàm `register<Tool>Api(api, deps, viewerOf)` như `apps/app/src/tools/translator/http/translator-api.ts`, gọi từ `apps/app/src/server/app.ts`.

## Tìm spec của tool

Số story 036–047 trong `docs/product/roadmap.md` và `docs/product/tools/prompt-coach/roadmap.md`; spec ở `docs/features/NNN-slug/spec.md` có dòng `Tool: prompt-coach`.
