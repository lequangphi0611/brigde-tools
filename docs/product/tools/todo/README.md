# Hướng dẫn tool: todo (Todo)

Bảng việc riêng của từng người: sticky (một chủ đề có tên và màu) chứa việc gõ tay, ghi bằng gõ tên rồi Enter. Cấp cho member theo cả tool (`scope: "none"`), không theo project. Quy ước: cập nhật theo màn hình, context, lệnh, ADR; không ghi theo story.

## Đọc gì

- Vision và lộ trình: `docs/product/tools/todo/vision.md`, `docs/product/tools/todo/roadmap.md`.
- Model và invariant: `docs/domain/bounded-contexts/task-board.md`. Tên trong code: `docs/domain/ubiquitous-language.md`.
- Shell, đăng ký tool, quyền route: ADR-0017 (`docs/architecture/adr/0017-web-multi-tool-shell-router-feature-structure.md`); cấu trúc theo tool: ADR-0028 (`docs/architecture/adr/0028-per-tool-structure-backend-and-docs.md`).
- Màu sticky: `docs/architecture/design-tokens.md`.

## Màn hình

| URL | Mục sidebar | Việc làm được |
|---|---|---|
| `/todo` | Bảng việc | Tạo sticky, ghi nhanh, tick xong và bỏ tick |

## Context và thư mục code

- Backend: `apps/app/src/tools/todo/contexts/task-board` (domain, application, infrastructure; bảng `todo_sticky`, `todo_task`), route `/api/todo/*` ở `apps/app/src/tools/todo/http/todo-api.ts`. Không hệ ngoài, không event, không route `/__test__` riêng.
- Web: `apps/app/web/src/tools/todo` (feature `board`).
- Đẩy: chủ đề `todo.board`, chỉ tới chính người vừa ghi (ADR-0037).

## Lệnh

Không có lệnh riêng.

## E2e

`e2e/specs/145-todo-sticky-board.spec.ts`.

## Bẫy đã biết

- App được mở qua http trong LAN: không dùng API chỉ có ở origin an toàn (`crypto.randomUUID`); khoá phía client sinh bằng `crypto.getRandomValues`.
- Hạn 15 giây của lần ghi dùng `setTimeout` + `AbortController`: đồng hồ giả của e2e không điều khiển `AbortSignal.timeout`.
- Hàng chờ ghi nhanh và tick giữ ở cấp module (`board-stores.ts`) để rời trang vẫn gửi tiếp; gắn theo username, bỏ khi đăng xuất (`apps/app/web/src/shared/api/session-signals.ts`), không lưu `localStorage`.
- Tên sticky và tên việc nằm dạng rõ trong `app.db` và bản sao lưu, không đưa vào log. Nói rõ điều này trước khi cấp tool cho member.
- Rollback qua một bản có migration mới khôi phục DB lúc deploy: sticky và việc ghi sau đó mất (`docs/operations/README.md`, mục Rollback). App chưa có sao lưu định kỳ.
- Enter lúc bộ gõ đang ghép chữ không được gửi; Unikey/EVKey thật chỉ kiểm được bằng tay trên Windows.

## Tìm spec của tool

`docs/features/NNN-slug/spec.md` có dòng `Tool: todo`.
