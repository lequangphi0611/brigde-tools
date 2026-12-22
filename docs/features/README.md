# Feature specs

Mỗi user story một thư mục `NNN-slug/` (ví dụ `003-add-project-by-url/`), sinh bởi workflow `/feature`:

- `spec.md` — theo `_template.md`. Là **nguồn sự thật** cho e2e và implement.
- `whats-new.json` — Mục nháp "Có gì mới" của story (122): `{ "entries": [1–3 mục] }` hoặc `{ "noNote": "<lý do>" }`. Định dạng và từ cấm: ADR-0059 (`docs/architecture/adr/0059-whats-new-format.md`); kiểm trong `pnpm test` (`scripts/whats-new/whats-new-files.test.ts`). Kiểm đủ nháp (G4, 128): mọi story ✅ trong `docs/product/roadmap.md` hoặc `docs/product/tools/<tool>/roadmap.md`, trừ tập miễn đóng băng lúc bật kiểm (`WHATS_NEW_EXEMPT_STORIES`), phải có `whats-new.json` trong thư mục spec cùng số, không thì `pnpm verify` đỏ.
  Nháp do agent `whats-new-writer` (`.claude/agents/whats-new-writer.md`) soạn ở bước 6b của `/feature` (123) và ở bước 4b của `/bugfix` (127, `.claude/skills/bugfix/SKILL.md`); soạn nháp bù / soạn lại thì gọi riêng agent với danh sách story (`.claude/skills/feature/SKILL.md`). Owner duyệt câu chữ ở mục "Có gì mới" của PR.
  Đợt phát hành (`apps/app/whats-new/<id>.json`) do agent `whats-new-batcher` (`.claude/agents/whats-new-batcher.md`) gom qua `/whats-new gom` (124, `.claude/skills/whats-new/SKILL.md`): mọi nháp chưa phát hành thành ~2–4 điểm, lỗi đã sửa gộp một dòng "Sửa một số lỗi."; xem trước bằng `pnpm -s whats-new-unreleased`. `/campaign` gọi ở bước kết thúc, `/bugfix` ngoài chiến dịch gọi trước push (127).

Không lưu prompt gửi Claude Design ở đây; chỉ lưu kết quả design đã chốt (mô tả UI, state, copy) vào mục "UI" của spec.
