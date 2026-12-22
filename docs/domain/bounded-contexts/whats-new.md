# Bounded Context: Có gì mới (122, 124, 125, 126, 128)

Vị trí: `apps/app/src/contexts/whats-new/` (context **nền tảng**, ADR-0028), có `domain/`, `application/` (125), `infrastructure/`. Quyết định: ADR-0059 (Accepted, các mục 122, 125, 126, 128). Spec: `docs/features/122-whats-new-format/spec.md`, `docs/features/125-whats-new-unseen/spec.md`, `docs/features/128-whats-new-g4-check/spec.md`. Epic: `docs/product/epics/release-notes.md`.

Mục đích: giữ định dạng và luật của ghi chú "Có gì mới" sau deploy, theo góc người dùng (làm được gì, ở đâu), không từ kỹ thuật. Nội dung là file trong repo, đi theo zip; không nằm trong DB (migration chỉ tiến, rollback khôi phục DB).

Ai viết Mục nháp: agent `whats-new-writer` (`.claude/agents/whats-new-writer.md`, model haiku, chỉ đọc AC + mục UI của spec) ở bước 6b của `/feature` (123) và bước 4b của `/bugfix` (127; spec bugfix thì đọc thêm mục Lỗi để biết ai gặp lỗi), hoặc gọi riêng khi soạn nháp bù / soạn lại; owner duyệt câu chữ trong PR. Không đổi code của context.

Ai gom Đợt phát hành (124): owner/orchestrator gọi skill `/whats-new gom` (`.claude/skills/whats-new/SKILL.md`) trước merge PR có story người dùng thấy hoặc khi xong chiến dịch; tự gọi ở bước kết thúc của `/campaign` và ở Bước 5 của `/bugfix` chạy ngoài chiến dịch (127). Phần tất định (story chưa phát hành, `date` = ngày giờ VN lúc gom, Dòng sửa lỗi gộp) do code của context, in bằng `pnpm -s whats-new-unreleased` (`scripts/whats-new/unreleased.ts`); câu ~2–4 điểm do agent `whats-new-batcher` (`.claude/agents/whats-new-batcher.md`, model haiku, chỉ làm trên đầu vào được giao) viết vào `apps/app/whats-new/<id>.json`. Cờ phát hành / bỏ qua theo lời owner; đợt bỏ qua vẫn có mục. Mặc định gom hết nháp chưa phát hành.

Phụ thuộc: không import `tools/`, `server/`, `test-harness/`, context khác (luật L18 ở `apps/app/src/architecture.test.ts`). Danh sách tool hợp lệ do nền tảng khai (`WHATS_NEW_TOOLS` ở `apps/app/src/server/tool-catalog.ts`) và truyền vào như dữ liệu. `domain/` không dùng zod, không I/O, chỉ import domain của chính nó. `application/` (không phải test) chỉ import `domain/`, `application/` của chính nó và `shared/ports/` (125). Ngày tạo tài khoản (Identity & Access) chỉ đọc qua port `AccountCreatedAtReader` do composition root cài (`accountCreatedAtOf`, bọc `UserAccountRepository.findById`).

## Model
- **Mục** `WhatsNewEntry { tool, audience, kind, text }`: `tool` = `app` | id tool cấp được; `audience` = `everyone` | `admin` (`WhatsNewAudience`); `kind` = `feature` | `fix` (`WhatsNewEntryKind`); `text` văn bản trơn một dòng 10–200 ký tự, không `` ` ``/`<`/`>`, không từ cấm.
- **Mục nháp** `WhatsNewDraft`: file `whats-new.json` trong thư mục spec của story; `{ entries: [1–3 mục] }` (`WhatsNewNoteDraft`) hoặc không có note `{ noNote: "<lý do 10–300 ký tự>" }` (`WhatsNewNoNoteDraft`). Số story lấy từ tên thư mục (`storyNumberOfDir`); nháp kèm số story: `WhatsNewStoryDraft`.
- **Đợt phát hành** `WhatsNewBatch { id, date, publish, stories, entries }`: một file `<id>.json` trong thư mục `whats-new/` của workspace app (`WHATS_NEW_BATCH_DIR`); `id` = `YYYY-MM-DD-<slug>` (≤ 60 ký tự, tiền tố = `date`) = tên file; `publish` = cờ phát hành / bỏ qua; `stories` ≥ 1 số không trùng; `entries` 1–6 khi phát hành, 0–6 khi bỏ qua.

## Code
- `apps/app/src/contexts/whats-new/domain/whats-new.ts`: kiểu, giới hạn, luật `entryTextProblems`, `noNoteReasonProblems`, `batchIdProblems`, `batchDateProblems`, `batchProblems` (chéo trường), `isStoryNumber`, `storyNumberOfDir`.
- `apps/app/src/contexts/whats-new/domain/forbidden-terms.ts`: từ cấm G5 (`WHATS_NEW_FORBIDDEN_TERMS`, `WHATS_NEW_FORBIDDEN_PATTERNS`, `forbiddenTermsIn`); agent soạn (123) và gom (124) đọc file này.
- `apps/app/src/contexts/whats-new/domain/release-rules.ts`: `unreleasedStories`, `batchReferenceProblems` (vấn đề có `story`, `batchIds`, `message`); (124) Gom Đợt phát hành: `whatsNewGatherPlan(drafts, batches)` → `{ stories, features, fixLine }` (mục tính năng kèm `story`, giữ thứ tự nháp), Dòng sửa lỗi gộp `mergedFixEntry`, `WHATS_NEW_FIX_LINE_TEXT` = "Sửa một số lỗi.".
- `apps/app/src/contexts/whats-new/domain/draft-coverage.ts` (128): Kiểm đủ nháp (G4) thuần — `WHATS_NEW_COVERAGE_START` (122), tập miễn đóng băng `WHATS_NEW_EXEMPT_STORIES` (96 số), `doneStoriesIn(markdown)` (số story ✅ ở ô đầu dòng bảng, bỏ khối code rào), `storiesMissingDraft(done, storiesWithDraftFile, exempt)`.
- `apps/app/src/contexts/whats-new/infrastructure/whats-new-schema.ts`: zod strict, `parseWhatsNewDraft`, `parseWhatsNewBatch` → `{ ok, value } | { ok: false, problems }` (vấn đề `<đường dẫn trường>: <mô tả>`, JSON hỏng → `invalid_json`).
- `apps/app/src/contexts/whats-new/infrastructure/whats-new-files.ts`: `WHATS_NEW_BATCH_DIR`, `readWhatsNewBatchDir`, `readWhatsNewDrafts`, `whatsNewRepoProblems` (kiểm toàn repo: dòng lỗi `<file tương đối gốc repo>: <đường dẫn trường>: <vấn đề>`) (không ném, không log); `WHATS_NEW_DRAFT_FILE` = `whats-new.json`; (124) `readWhatsNewGatherInput(dirs, nowIso)` → `{ date, stories, features, fixLine, existingBatchIds, problems }` (`problems` = đúng các dòng của `whatsNewRepoProblems`; chỉ tooling dùng, server không gọi).
- `apps/app/src/contexts/whats-new/infrastructure/whats-new-coverage.ts` (128): `whatsNewRoadmapFiles(repoDir)` (roadmap chung + `docs/product/tools/<tool>/roadmap.md`), `readDoneStories` → `{ stories: [{ story, file }], problems }`, `whatsNewCoverageProblems({ repoDir, featuresDir, roadmapFiles? })` → dòng `<file roadmap>: story <số> đã ✅ nhưng …` (chỉ xét có file `whats-new.json`, không parse; không ném, không log). Không đổi `whatsNewRepoProblems`, `readWhatsNewGatherInput`; chỉ tooling/test dùng.
- `apps/app/src/contexts/whats-new/domain/visibility.ts` (125): `whatsNewDateOf` (124: ngày lịch giờ VN của một thời điểm ISO, dùng chung cho mốc và `date` của đợt lúc gom), `whatsNewStartDate` (Mốc Có gì mới, giờ VN; chuỗi không đọc được → `null`), `WhatsNewReader`, `isEntryVisibleTo`, `visibleEntries`, `compareNewestFirst`/`sortNewestFirst`, `visibleBatchesFor` (đợt đang hiện, chưa xét dấu), `unseenBatchesFor`.
- `apps/app/src/contexts/whats-new/application/` (125): port `WhatsNewBatchSource`, `WhatsNewSeenRepository`, `AccountCreatedAtReader`; `whats-new-catalog.ts` `WhatsNewCatalog` (`load()` → `WhatsNewLoadReport { published, skipped, invalid: [{ file, fields }], unreadable }`, `published()`), `whats-new-line.ts` `whatsNewLoadLines` (dòng `[whats-new]`), `my-whats-new.ts` `GetMyUnseenWhatsNew`, `MarkWhatsNewSeen`.
- `apps/app/src/contexts/whats-new/infrastructure/sqlite-whats-new-seen-repository.ts` (125): `SqliteWhatsNewSeenRepository`, nơi duy nhất (ngoài migration, test) nhắc bảng `whats_new_seen`.
- Ngoài context (125): route `apps/app/src/server/whats-new/whats-new-api.ts` (`whatsNewReaderOf`, `registerWhatsNewApi`), lắp ráp `wireWhatsNew` ở `apps/app/src/composition-root.ts`, harness `apps/app/src/test-harness/whats-new.ts`.
- Kiểm toàn repo trong `pnpm verify`: `scripts/whats-new/whats-new-files.test.ts` (chỉ gọi `whatsNewRepoProblems` và, từ 128, `whatsNewCoverageProblems`, đều mong `[]`).
- Lệnh (124): `scripts/whats-new/unreleased.ts` (`pnpm -s whats-new-unreleased`, chỉ đọc, in JSON đầu vào gom, thoát 1 khi `problems` khác rỗng); nối dây agent gom + skill trong `scripts/whats-new/draft-agent-wiring.test.ts`.

## Invariant (kiểm trong `pnpm verify`)
- Mọi nháp và đợt có mặt trong repo hợp lệ theo schema (trường thừa là lỗi).
- `text` của mọi mục không chứa từ cấm (so theo từ, ranh giới chữ/dấu tổ hợp/số Unicode, không phân biệt hoa thường; mã HTTP 400–599 trong ngoặc không bị coi là số story); lý do `noNote` không bị kiểm.
- Một story nằm trong tối đa một đợt; đợt chỉ gom nháp có ghi chú tồn tại; `id` đợt = tên file; không hai thư mục story cùng số cùng có nháp.
- Chưa phát hành = nháp có ghi chú chưa thuộc đợt nào (đợt bỏ qua cũng tính). Gom không sửa/xoá nháp.
- Kiểm đủ nháp (G4, 128): mọi story ✅ (roadmap chung + roadmap tool) ngoài `WHATS_NEW_EXEMPT_STORIES` có `whats-new.json` trong thư mục spec cùng số (có ghi chú hay không có note đều đạt). Tập miễn đóng băng, không thêm số. Không chặn lệnh gom.

## Event
Không.

## Use case
(125, ADR-0059 "Quyết định (125)"):
- `WhatsNewCatalog.load()`: đọc thư mục đợt một lần lúc khởi động (port `WhatsNewBatchSource`, adapter = `readWhatsNewBatchDir`), giữ đợt phát hành đã sắp "mới nhất trên"; file lỗi bị bỏ + dòng `[whats-new]`, app chạy tiếp; không bao giờ ném. Nhánh thật: `WHATS_NEW_BATCH_DIR`; nhánh fake: thư mục đợt giả (mặc định không có đợt nào), harness nạp qua `POST /__test__/whats-new/batches`.
- `GetMyUnseenWhatsNew` (`GET /api/whats-new`): đợt chưa xem của người đọc, lọc theo tool được cấp + đối tượng + Mốc Có gì mới (ngày tạo tài khoản giờ VN, port `AccountCreatedAtReader`).
- `MarkWhatsNewSeen` (`PUT /api/whats-new/seen`): ghi Dấu đã xem cho các đợt đang hiện với người đó (idempotent; id khác bỏ qua), trong một `UnitOfWork.run`.
- Không use case nào ghi log hay phát event; không có tài khoản (hoặc `created_at` không đọc được) → không có đợt nào, đánh dấu không ghi gì.
- Người dùng của hai route: Modal Có gì mới (126) ở web (feature `app/whats-new/` của shell) — gọi GET một lần mỗi lần shell có sidebar được gắn, PUT với đúng các id đợt đã hiện khi đóng (ADR-0059 "Quyết định (126)"). Context không đổi.
- Ngoài context (129): Gợi ý bản mới ("Có bản mới — Tải lại") cho tab mở từ trước deploy **không thuộc context này** — feature `app/new-version/` của shell so `build.version` của `GET /api/health` (Thông tin bản dựng, ADR-0026) với Mốc phiên bản của tab; không đọc đợt, không route mới. Liên hệ duy nhất: tải lại xong thì Modal Có gì mới hỏi như mọi lần tải trang (ADR-0059 "Quyết định (129)").

## Lưu trữ (125)
- Bảng `whats_new_seen (user_id, batch_id)` (migration `0040-whats-new-seen.sql`, khoá chính kép, `STRICT`, `WITHOUT ROWID`, `CHECK (user_id > 0)`, không FK, không cột thời gian; ghi idempotent bằng `ON CONFLICT DO NOTHING`); port `WhatsNewSeenRepository` chỉ theo một tài khoản. Nội dung đợt không bao giờ vào DB.
- Invariant: một dấu mỗi (tài khoản, đợt), chỉ tiến; không route/log nào lộ ai đã xem; route đánh dấu không phát tín hiệu đẩy.
