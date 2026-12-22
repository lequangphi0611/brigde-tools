# Feature specs

Mỗi user story một thư mục `NNN-slug/` (ví dụ `003-add-project-by-url/`), sinh bởi workflow `/feature`:

- `spec.md` — theo `_template.md`. Là **nguồn sự thật** cho e2e và implement.
- `whats-new.json` — Mục nháp "Có gì mới" của story (122): `{ "entries": [1–3 mục] }` hoặc `{ "noNote": "<lý do>" }`. Định dạng và từ cấm: ADR-0059 (`docs/architecture/adr/0059-whats-new-format.md`); kiểm trong `pnpm test` (`scripts/whats-new/whats-new-files.test.ts`).

Không lưu prompt gửi Claude Design ở đây; chỉ lưu kết quả design đã chốt (mô tả UI, state, copy) vào mục "UI" của spec.
