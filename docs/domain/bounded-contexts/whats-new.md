# Bounded Context: Có gì mới (122, draft)

Vị trí: `contexts/whats-new/{domain,infrastructure}` dưới `apps/app/src` (context **nền tảng**, ADR-0028; `application/` do 125 thêm). Quyết định: ADR-0059 (Proposed). Spec: `docs/features/122-whats-new-format/spec.md`. Epic: `docs/product/epics/release-notes.md`.

Mục đích: giữ định dạng và luật của ghi chú "Có gì mới" sau deploy, theo góc người dùng (làm được gì, ở đâu), không từ kỹ thuật. Nội dung là file trong repo, đi theo zip; không nằm trong DB (migration chỉ tiến, rollback khôi phục DB).

Phụ thuộc: không import `tools/`, `server/`, `test-harness/`, context khác. Danh sách tool hợp lệ do nền tảng khai (`WHATS_NEW_TOOLS` ở `server/tool-catalog.ts`) và truyền vào như dữ liệu. `domain/` không dùng zod, không I/O.

## Model
- **Mục** `WhatsNewEntry { tool, audience, kind, text }`: `tool` = `app` | id tool cấp được; `audience` = `everyone` | `admin`; `kind` = `feature` | `fix`; `text` văn bản trơn một dòng 10–200 ký tự.
- **Mục nháp** `WhatsNewDraft`: file `whats-new.json` trong thư mục spec của story; `{ entries: [1–3 mục] }` hoặc không có note `{ noNote: "<lý do>" }`. Số story lấy từ tên thư mục.
- **Đợt phát hành** `WhatsNewBatch { id, date, publish, stories, entries }`: một file `<id>.json` trong thư mục `whats-new/` của workspace app; `id` = `YYYY-MM-DD-<slug>` = tên file; `publish` = cờ phát hành / bỏ qua; `entries` 1–6 khi phát hành, 0–6 khi bỏ qua.

## Invariant (kiểm trong `pnpm verify`)
- Mọi nháp và đợt có mặt trong repo hợp lệ theo schema (trường thừa là lỗi).
- `text` của mọi mục không chứa từ cấm (so theo từ, không phân biệt hoa thường); lý do `noNote` không bị kiểm.
- Một story nằm trong tối đa một đợt; đợt chỉ gom nháp có ghi chú tồn tại; `id` đợt = tên file.
- Chưa phát hành = nháp có ghi chú chưa thuộc đợt nào (đợt bỏ qua cũng tính). Gom không sửa/xoá nháp.

## Event
Không.

## Use case
Chưa có (122 chỉ có hàm thuần và bộ đọc file). 125: đợt chưa xem của tôi, đánh dấu đã xem.
