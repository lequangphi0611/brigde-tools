# Bounded Context: Có gì mới (122)

Vị trí: `apps/app/src/contexts/whats-new/` (context **nền tảng**, ADR-0028), hiện có `domain/` + `infrastructure/`; `application/` do 125 thêm. Quyết định: ADR-0059 (Accepted). Spec: `docs/features/122-whats-new-format/spec.md`. Epic: `docs/product/epics/release-notes.md`.

Mục đích: giữ định dạng và luật của ghi chú "Có gì mới" sau deploy, theo góc người dùng (làm được gì, ở đâu), không từ kỹ thuật. Nội dung là file trong repo, đi theo zip; không nằm trong DB (migration chỉ tiến, rollback khôi phục DB).

Ai viết Mục nháp: agent `whats-new-writer` (`.claude/agents/whats-new-writer.md`, model haiku, chỉ đọc AC + mục UI của spec) ở bước 6b của `/feature` (123), hoặc gọi riêng khi soạn nháp bù / soạn lại; owner duyệt câu chữ trong PR. Không đổi code của context.

Phụ thuộc: không import `tools/`, `server/`, `test-harness/`, context khác (luật L18 ở `apps/app/src/architecture.test.ts`). Danh sách tool hợp lệ do nền tảng khai (`WHATS_NEW_TOOLS` ở `apps/app/src/server/tool-catalog.ts`) và truyền vào như dữ liệu. `domain/` không dùng zod, không I/O, chỉ import domain của chính nó.

## Model
- **Mục** `WhatsNewEntry { tool, audience, kind, text }`: `tool` = `app` | id tool cấp được; `audience` = `everyone` | `admin` (`WhatsNewAudience`); `kind` = `feature` | `fix` (`WhatsNewEntryKind`); `text` văn bản trơn một dòng 10–200 ký tự, không `` ` ``/`<`/`>`, không từ cấm.
- **Mục nháp** `WhatsNewDraft`: file `whats-new.json` trong thư mục spec của story; `{ entries: [1–3 mục] }` (`WhatsNewNoteDraft`) hoặc không có note `{ noNote: "<lý do 10–300 ký tự>" }` (`WhatsNewNoNoteDraft`). Số story lấy từ tên thư mục (`storyNumberOfDir`); nháp kèm số story: `WhatsNewStoryDraft`.
- **Đợt phát hành** `WhatsNewBatch { id, date, publish, stories, entries }`: một file `<id>.json` trong thư mục `whats-new/` của workspace app (`WHATS_NEW_BATCH_DIR`); `id` = `YYYY-MM-DD-<slug>` (≤ 60 ký tự, tiền tố = `date`) = tên file; `publish` = cờ phát hành / bỏ qua; `stories` ≥ 1 số không trùng; `entries` 1–6 khi phát hành, 0–6 khi bỏ qua.

## Code
- `apps/app/src/contexts/whats-new/domain/whats-new.ts`: kiểu, giới hạn, luật `entryTextProblems`, `noNoteReasonProblems`, `batchIdProblems`, `batchDateProblems`, `batchProblems` (chéo trường), `isStoryNumber`, `storyNumberOfDir`.
- `apps/app/src/contexts/whats-new/domain/forbidden-terms.ts`: từ cấm G5 (`WHATS_NEW_FORBIDDEN_TERMS`, `WHATS_NEW_FORBIDDEN_PATTERNS`, `forbiddenTermsIn`); agent soạn (123) và gom (124) đọc file này.
- `apps/app/src/contexts/whats-new/domain/release-rules.ts`: `unreleasedStories`, `batchReferenceProblems` (vấn đề có `story`, `batchIds`, `message`).
- `apps/app/src/contexts/whats-new/infrastructure/whats-new-schema.ts`: zod strict, `parseWhatsNewDraft`, `parseWhatsNewBatch` → `{ ok, value } | { ok: false, problems }` (vấn đề `<đường dẫn trường>: <mô tả>`, JSON hỏng → `invalid_json`).
- `apps/app/src/contexts/whats-new/infrastructure/whats-new-files.ts`: `WHATS_NEW_BATCH_DIR`, `readWhatsNewBatchDir`, `readWhatsNewDrafts`, `whatsNewRepoProblems` (kiểm toàn repo: dòng lỗi `<file tương đối gốc repo>: <đường dẫn trường>: <vấn đề>`) (không ném, không log); `WHATS_NEW_DRAFT_FILE` = `whats-new.json`.
- Kiểm toàn repo trong `pnpm verify`: `scripts/whats-new/whats-new-files.test.ts` (chỉ gọi `whatsNewRepoProblems`, mong `[]`).

## Invariant (kiểm trong `pnpm verify`)
- Mọi nháp và đợt có mặt trong repo hợp lệ theo schema (trường thừa là lỗi).
- `text` của mọi mục không chứa từ cấm (so theo từ, ranh giới chữ/dấu tổ hợp/số Unicode, không phân biệt hoa thường; mã HTTP 400–599 trong ngoặc không bị coi là số story); lý do `noNote` không bị kiểm.
- Một story nằm trong tối đa một đợt; đợt chỉ gom nháp có ghi chú tồn tại; `id` đợt = tên file; không hai thư mục story cùng số cùng có nháp.
- Chưa phát hành = nháp có ghi chú chưa thuộc đợt nào (đợt bỏ qua cũng tính). Gom không sửa/xoá nháp.

## Event
Không.

## Use case
Chưa có (122 chỉ có hàm thuần và bộ đọc file). 125 (draft, spec `docs/features/125-whats-new-unseen/spec.md`, ADR-0059 "Quyết định (125)" Proposed):
- `WhatsNewCatalog.load()`: đọc thư mục đợt một lần lúc khởi động (port `WhatsNewBatchSource`, adapter = `readWhatsNewBatchDir`), giữ đợt phát hành đã sắp "mới nhất trên"; file lỗi bị bỏ + dòng `[whats-new]`, app chạy tiếp. Nhánh fake: thư mục đợt giả rỗng, harness nạp.
- `GetMyUnseenWhatsNew` (`GET /api/whats-new`): đợt chưa xem của người đọc, lọc theo tool được cấp + đối tượng + Mốc Có gì mới (ngày tạo tài khoản giờ VN, port `AccountCreatedAtReader`).
- `MarkWhatsNewSeen` (`PUT /api/whats-new/seen`): ghi Dấu đã xem cho các đợt đang hiện với người đó (idempotent; id khác bỏ qua).

## Lưu trữ (125, draft)
- Bảng `whats_new_seen (user_id, batch_id)` (migration mới, không FK, không cột thời gian); port `WhatsNewSeenRepository` chỉ theo một tài khoản. Nội dung đợt không bao giờ vào DB.
- Invariant: một dấu mỗi (tài khoản, đợt), chỉ tiến; không route/log nào lộ ai đã xem; route đánh dấu không phát tín hiệu đẩy.
