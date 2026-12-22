# ADR-0059: Có gì mới: định dạng Mục nháp và Đợt phát hành, quy tắc chưa phát hành

- Trạng thái: Accepted (2026-12-22, story 122 implement; Proposed ở bước phân tích) cho các mục "(122)"; mục "Quyết định (125)": Accepted (2026-12-22, story 125 implement; Proposed ở bước phân tích); mục "Quyết định (126)": Accepted (2026-12-22, story 126 implement; Proposed ở bước phân tích); mục "Quyết định (128)": Accepted (2026-12-22, story 128 implement; Proposed ở bước phân tích); mục "Quyết định (129)": Accepted (2026-12-22, story 129 implement; Proposed ở bước phân tích)
- Ngày: 2026-12-22
- Liên quan: story 122 (`docs/features/122-whats-new-format/spec.md`, viết ADR này), 125 (bổ sung phần server), 126 (modal ở web, `docs/features/126-whats-new-modal/spec.md`), 123/124 (agent soạn/gom viết theo định dạng này), 128 (kiểm G4, `docs/features/128-whats-new-g4-check/spec.md`, bổ sung mục 18); 129 (gợi ý bản mới cho tab mở từ trước deploy, `docs/features/129-new-version-reload/spec.md`, mục 19–21); epic `docs/product/epics/release-notes.md` (mục 5 "Ràng buộc", mục 9 "Những điểm gần như cố định" và "ADR cần viết" 1, mục 10 "ADR cần viết" 1); ADR-0028 (cấu trúc theo tool, context nền tảng ở `contexts/`), ADR-0026 (`Release` = thư mục cài, `build-info.json`), ADR-0027 (deploy/rollback), ADR-0008 (migration chỉ tiến), ADR-0031 (quyền tool), ADR-0048 (mốc theo tài khoản), ADR-0037 (tín hiệu đẩy, 125), ADR-0017 (route `/api/*`, 125)

## Bối cảnh
- Epic release-notes (approved 2026-12-16) chốt: nội dung "Có gì mới" là **file trong repo**, mỗi story một **Mục nháp**, mỗi lần gom một **Đợt phát hành**; owner duyệt câu chữ trong PR; kiểm "không từ kỹ thuật" bằng unit test trong `pnpm verify` (G5); "chưa phát hành" = nháp chưa thuộc đợt nào; server đọc đợt lúc khởi động (125).
- Máy chạy nhận zip GitHub (cây repo đầy đủ, không `.git`), deploy giải nén rồi `pnpm install` + `pnpm build` tại chỗ → file trong repo có mặt lúc chạy. `build-info.json` không cho biết nội dung (ADR-0026) → đợt tự mang định danh.
- Nhiều nhánh chạy song song, số story không theo thứ tự hoàn thành → một file CHANGELOG chung sẽ conflict.
- Migration chỉ tiến (ADR-0008), rollback khôi phục DB (ADR-0027) → DB không hợp để chở câu chữ cần sửa trong PR.
- Repo có `zod` (dependency của `@app/app`), không có thư viện YAML. `scripts/**` không được typecheck; tiền lệ test ở `scripts/` import code dưới `apps/app/src`.

## Quyết định (122)

### 1. Vị trí
- Mục nháp: `docs/features/<NNN-slug>/whats-new.json`, cạnh `spec.md` của story (cả `/feature` và `/bugfix`). Số story lấy từ tên thư mục.
- Đợt phát hành: `apps/app/whats-new/<id>.json`, mỗi đợt một file, tên file = `id`. Đường dẫn tính theo `import.meta.url` (như `BUILD_INFO_FILE`), không theo `cwd`. Thư mục vắng = chưa có đợt nào.

### 2. Định dạng JSON
- UTF-8, bỏ qua BOM đầu file, trường thừa là lỗi.
- Mục: `{ tool, audience, kind, text }`. `tool` = `"app"` (chung) hoặc id tool cấp được (`GRANTABLE_TOOLS`); danh sách hợp lệ do nền tảng khai (`WHATS_NEW_TOOLS`) và truyền vào bộ kiểm như dữ liệu. `audience` = `everyone` | `admin`. `kind` = `feature` | `fix`. `text`: văn bản trơn một dòng, 10–200 ký tự, không khoảng trắng đầu/cuối, không `` ` ``, `<`, `>`, không từ cấm.
- Mục nháp: `{ entries: [1–3 mục] }` hoặc `{ noNote: "<lý do, 10–300 ký tự, một dòng>" }`.
- Đợt: `{ id, date, publish, stories, entries }`; `id` = `YYYY-MM-DD-<slug>` (≤ 60 ký tự, tiền tố = `date`, = tên file); `date` ngày lịch có thật; `publish` boolean (phát hành / bỏ qua); `stories` ≥ 1 số không trùng; `entries` 1–6 khi `publish`, 0–6 khi bỏ qua.
- Không có trường "phiên bản định dạng": file đợt luôn đi cùng code đọc nó trong một zip; rollback đổi cả hai.

### 3. Quy tắc chưa phát hành và kiểm chéo
- Nháp chưa phát hành ⇔ có `entries` và số story không nằm trong `stories` của đợt nào (đợt bỏ qua cũng tính là đã xử lý).
- Nháp `noNote` không bao giờ chưa phát hành và không được nằm trong đợt.
- Một story nằm trong tối đa một đợt; mỗi số trong đợt phải có nháp có ghi chú; không hai thư mục story cùng số cùng có nháp.
- Gom không sửa/xoá file nháp; dấu vết "đã gom" chỉ ở file đợt.

### 4. Từ cấm (G5)
- Danh sách từ và mẫu là dữ liệu trong một file domain của context; so theo từ (ranh giới chữ/số Unicode), không phân biệt hoa thường; chỉ áp cho `text` của mục (nháp và đợt), không cho lý do `noNote`.
- Không cấm chữ người dùng đang thấy trên UI (`API`, `AI`, `LiteLLM`, `GitHub`, `Jira`, `token`…). Chặn nhầm thì sửa danh sách trong PR và ghi lý do vào mục "Ghi nhận" của ADR này. Không có lối thoát theo từng mục.

### 5. Chỗ đặt code
- Context nền tảng **Có gì mới** ở `contexts/whats-new/` dưới `apps/app/src` (ADR-0028: nghiệp vụ dùng cho mọi tool). `domain/`: kiểu, luật mục, từ cấm, quy tắc chưa phát hành, kiểm chéo (thuần, không zod, không I/O). `infrastructure/`: schema zod (gọi luật domain) và bộ đọc file. `application/` do 125 thêm.
- Một schema dùng chung: server (125) và test toàn repo ở `scripts/whats-new/` cùng import hàm của context; `scripts/` không tự viết lại luật.
- Context không import `tools/`, `server/`, context khác; luật L12 thêm `whats-new`.
- Tên code tiền tố `WhatsNew…` (tránh `Release` của ADR-0026, `WorklogDraft`).

### 6. Kiểm trong `pnpm verify`
- Unit test của context + một test toàn repo (`scripts/whats-new/`): mọi nháp/đợt có mặt hợp lệ, kiểm chéo, từ cấm. Thiếu nháp cho story ✅ (G4) là việc của 128.

## Ghi nhận khi triển khai (122)
- Code: `apps/app/src/contexts/whats-new/` gồm `domain/whats-new.ts` (kiểu, giới hạn, luật từng trường + `batchProblems` chéo trường: tiền tố `id` = `date`, story không trùng, đợt phát hành ≥ 1 mục), `domain/forbidden-terms.ts`, `domain/release-rules.ts`, `infrastructure/whats-new-schema.ts`, `infrastructure/whats-new-files.ts`; `WHATS_NEW_TOOLS` ở `apps/app/src/server/tool-catalog.ts`; kiểm toàn repo `scripts/whats-new/whats-new-files.test.ts`; nháp `noNote` của chính 122. Chưa có thư mục đợt (chưa có đợt nào).
- Từ cấm: danh sách tối thiểu của spec giữ nguyên, không thêm; bớt đúng một từ (`pull request`, xem dưới). Mẫu dùng ranh giới chữ/dấu tổ hợp/số Unicode (`(?<![\p{L}\p{M}\p{N}_])…`, cờ `u`) thay cho `\b` (`\b` của JS chỉ hiểu ASCII nên coi chữ có dấu tiếng Việt và dấu tổ hợp NFD là ranh giới: `/\btest\b/` khớp nhầm trong "testể", mẫu snake_case bắt nhầm "i_m" trong "Lỗi_mạng"; có test khoá); mẫu camelCase phân biệt hoa thường (nên `GitHub`, `LiteLLM` không bị bắt), các mẫu khác không phân biệt; mẫu snake_case nhận cả chữ hoa. `forbiddenTermsIn` trả `{ kind, label, match }`, `describeForbiddenHit` dựng chữ cho thông báo.
- Sửa theo review (122): bỏ `pull request` khỏi danh sách từ cấm vì đó là chữ UI đang có (Backlog: "Pull request và draft issue không hiển thị ở đây."), cấm nó trái nguyên tắc mục 4 "không cấm chữ người dùng đang thấy". Giữ `PR` là ngoại lệ có chủ ý: UI hiện không có chữ "PR" đứng riêng, và với người dùng đây là viết tắt nội bộ của quy trình làm app (ghi chú nên nói việc người dùng làm được, không nói PR nào); chặn nhầm sau này thì sửa ở đây như mọi từ khác.
- Sửa theo review (122): mẫu "số story trong ngoặc" thành `\((?![45]\d\d\))\d{3}[a-z]?\)`: mã HTTP trơn 400–599 trong ngoặc là chữ UI đang có ("Key bị từ chối (401)", "Không có quyền (403)", "(404)", "(429)"), không bị bắt; vẫn bắt "(122)", "(054b)", "(120a)", "(399)", "(600)", "(401a)". Đánh đổi: số story trơn 400–599 sẽ lọt mẫu này; khi số story tới 400 thì xem lại mẫu (thêm hậu tố chữ vẫn bị bắt).
- Thông báo lỗi tiếng Việt dạng `<đường dẫn trường>: <mô tả>` (gốc = `(gốc)`; trường thừa: `entries[0]: trường thừa "link"`; mục không phải object: `entries[0]: phải là object`), không lặp lại nội dung file; giá trị `tool` sai nêu lại tối đa 40 ký tự rồi cắt `…`. Dòng lỗi kiểm toàn repo (`<file tương đối gốc repo>: <đường dẫn trường>: <vấn đề>`, AC-8) dựng ở `whatsNewRepoProblems` của `infrastructure/whats-new-files.ts`, khoá bằng unit test trên thư mục tạm; `scripts/whats-new/` chỉ gọi hàm này và mong `[]`. Nháp kiểm "đúng một trong `entries`, `noNote`" trước khi chọn schema strict. Luật chéo trường của đợt chỉ chạy khi từng trường đã đúng.
- `batchReferenceProblems` trả vấn đề có cấu trúc `{ story, batchIds, message }` (không chỉ chuỗi) để test toàn repo gắn mỗi dòng với đúng file (đợt `apps/app/whats-new/<id>.json` hoặc các file nháp trùng số); thêm kiểm "hai nháp cùng số story" vào hàm này.
- Bộ đọc: `file` trong vấn đề tương đối thư mục được đọc (phân cách `/`), file và đợt sắp theo tên; thư mục là file / không đọc được → một vấn đề `file: "."`, không ném. Kiểu nháp kèm số: `WhatsNewStoryDraft` (domain), `WhatsNewFileDraft` (thêm `file`).
- Luật kiến trúc L18 (`apps/app/src/architecture.test.ts`): domain chỉ import domain của chính nó; context (kể cả test) không import `tools/`, `server/`, `test-harness/`, context khác; `scripts/whats-new/` chỉ import hàm của context + `WHATS_NEW_TOOLS`. `whats-new` được thêm vào `PLATFORM_CONTEXTS` (L12) ngay từ bước đầu tiên để L12 không đỏ giữa chừng.

## Quyết định (125)
Bổ sung theo mục "Để 125 bổ sung" cũ (spec `docs/features/125-whats-new-unseen/spec.md`, D-1..D-11). Các điểm dưới thay mục đó.

### 7. Đọc đợt lúc khởi động
- `WhatsNewCatalog.load()` (application) đọc thư mục đợt **một lần** lúc lắp ráp qua port `WhatsNewBatchSource` (adapter = `readWhatsNewBatchDir` của 122), giữ trong bộ nhớ chỉ đợt `publish: true`, đã sắp "mới nhất trên". Không đọc lại khi đang chạy (đổi đợt = deploy = khởi động lại).
- Đường dẫn: nhánh thật `WHATS_NEW_BATCH_DIR` (đã kiểm: launcher chạy `node --import tsx src/main.ts` trong cây release, `cwd = <release>\apps\app`, server không bundle → `import.meta.url` nằm trong release; zip GitHub có file đợt vì repo không có `export-ignore`). Nhánh fake: thư mục đợt giả riêng của process, **rỗng** lúc khởi động và sau `/reset`; e2e nạp qua `POST /__test__/whats-new/batches` (ghi file rồi gọi lại `load()`). App fake không bao giờ đọc đợt thật của repo (nếu đọc, modal 126 sẽ bật ở mọi e2e).
- File đợt lỗi (chốt GATE 3 của epic): bỏ đúng file đó, đợt khác vẫn dùng, app chạy tiếp; thư mục không đọc được → 0 đợt. Log lúc khởi động: `[whats-new] BATCH_INVALID file=<tên> fields=<đường dẫn trường>` mỗi file lỗi, `[whats-new] DIR_UNREADABLE`, rồi luôn `[whats-new] LOADED published=<n> skipped=<n> invalid=<n>`; không giá trị, không câu chữ.

### 8. Mốc tài khoản
- Mốc = ngày lịch **giờ Việt Nam (UTC+7 cố định)** của `created_at` của tài khoản; đợt có `date < mốc` không hiện, `date = mốc` vẫn hiện. So với ngày ghi trên đợt (khuyến nghị epic mục 10): tất định, không trạng thái thêm, không dính rollback. Không so với "hôm nay".
- `created_at` đọc qua port `AccountCreatedAtReader` do composition root cài bằng kho tài khoản của Identity (context không import Identity). Không dùng event `AccountCreated` + bảng mốc như ADR-0048: mọi tài khoản đã có `created_at` đúng nghĩa, tài khoản có sẵn tự nhiên thấy đợt đầu, không cần migration gieo dữ liệu.

### 9. Lọc, thứ tự, chưa xem
- Người đọc `{ userId, isAdmin, tools }` do server dựng từ người dùng + quyền đã gắn trên request: admin → mọi `WHATS_NEW_TOOLS`; member → `app` + tool được cấp (cấp tool không board vẫn tính là có tool).
- Mục thấy được ⇔ `tool ∈ tools` và (`everyone` hoặc admin). Đợt chưa xem ⇔ phát hành, không trước mốc, còn ≥ 1 mục thấy được, chưa đánh dấu. Đợt còn 0 mục sau lọc: không trả, không đánh dấu được, hiện sau nếu được cấp thêm tool (như ADR-0048 "board được cấp sau").
- Mới nhất trên: `date` giảm dần, cùng ngày `id` giảm dần; mục giữ thứ tự file. Đánh dấu theo đợt, không theo mục.

### 10. Dấu đã xem
- Bảng `whats_new_seen (user_id, batch_id)` khoá chính kép, `STRICT`, không FK (khác context), **không cột thời gian**, migration mới (số kế tiếp, ADR-0008). Port `WhatsNewSeenRepository` chỉ đọc/ghi theo một tài khoản (`seenBatchIds`, `markSeen` idempotent), không đọc theo đợt.
- Dấu của đợt không còn trong catalog được giữ, vô hại; đợt quay lại thì dấu còn hiệu lực.

### 11. Route
- `GET /api/whats-new` (`app`, `read`, `no-store`) → `{ batches: [{ id, date, entries: [{ tool, audience, kind, text }] }] }`, chỉ của người gọi, không `stories`/`publish`.
- `PUT /api/whats-new/seen` (`app`, `self`, trần thân 8 KiB, `no-store`), thân strict `{ batchIds: [1–50 id] }` → `200 { ok: true }`; chỉ ghi dấu cho đợt đang hiện với người gọi, id khác (không tồn tại, bỏ qua, trước mốc, không còn mục thấy được) bị bỏ qua, không lỗi; lặp lại idempotent. Gửi id (không "đánh dấu tất cả") để tab mở từ trước deploy không đánh dấu đợt mới chưa thấy. `self` không được là `GET` (ADR-0031) nên lấy và đánh dấu là hai route.

### 12. Không lộ "ai đã xem"
- Không route, màn, xuất hay log nào cho biết ai đã xem hoặc bao nhiêu người đã xem; không log khi lấy/đánh dấu; không lưu giờ xem.
- `PUT /api/whats-new/seen` không phát tín hiệu đẩy nào (`route-signals.ts` có danh sách route im lặng), khác mọi route ghi `app` khác (vốn phát chủ đề quản trị + revalidate): tránh kênh phụ thời gian trên tab admin. Không có chủ đề SSE cho "Có gì mới" (GATE 1).
- Chỉ adapter SQLite của context nhắc tới bảng (ngoài migration, test): luật kiến trúc.

### 13. Rollback (epic A7)
- Rollback sang bản chưa có 125 → deploy CLI khôi phục DB (ADR-0027) → mất dấu; deploy lại thì người đã xem có thể thấy lại một đợt: chấp nhận. Rollback giữa hai bản đều có 125 → DB giữ nguyên, đợt chỉ có ở bản mới biến mất rồi quay lại với dấu còn nguyên.

### 14. Chỗ đặt code
- `contexts/whats-new/application/` (catalog, dòng log, `GetMyUnseenWhatsNew`, `MarkWhatsNewSeen`, ba port), `domain/visibility.ts` (mốc, lọc, thứ tự), `infrastructure/sqlite-whats-new-seen-repository.ts`; route ở `server/whats-new/whats-new-api.ts`; harness `test-harness/whats-new.ts`. `application/` chỉ import domain, port của mình, `shared/ports`. L18 mở rộng.

## Ghi nhận khi triển khai (125)
- Code: `contexts/whats-new/domain/visibility.ts`; `application/` (`whats-new-batch-source.port.ts`, `whats-new-seen-repository.port.ts`, `account-created-at.port.ts`, `whats-new-catalog.ts`, `whats-new-line.ts`, `my-whats-new.ts`); `infrastructure/sqlite-whats-new-seen-repository.ts`; migration `0040-whats-new-seen.sql`; route `server/whats-new/whats-new-api.ts` (`registerWhatsNewApi`, `whatsNewReaderOf`); route im lặng `SILENT_ROUTES` ở `server/push/route-signals.ts`; harness `test-harness/whats-new.ts`; lắp ráp `wireWhatsNew` + `accountCreatedAtOf` ở `composition-root.ts` (`Deps.whatsNew`, `harness.whatsNew`).
- `whatsNewStartDate` trả `string | null`: `created_at` không đọc được → `null` = không có đợt nào (như không có tài khoản). Use case nhận phần đọc của catalog qua kiểu `WhatsNewPublishedBatches` (`published()`).
- Bảng: `CHECK (user_id > 0)` và `WITHOUT ROWID` (khoá chính kép là truy cập duy nhất). Kho idempotent bằng `INSERT … ON CONFLICT (user_id, batch_id) DO NOTHING` thay cho `INSERT OR IGNORE` (cách đó nuốt cả lỗi CHECK).
- Dòng log: vấn đề `file: "."` của bộ đọc = thư mục không đọc được (`DIR_UNREADABLE`, không tính là file lỗi); mã trơn `invalid_json` giữ nguyên, mã trơn khác (không đọc được file) → `fields=unreadable`; tên file trong dòng log đổi khoảng trắng và ký tự điều khiển thành `?` để một file luôn là một dòng, một trường. Nguồn ném (không mong đợi) → coi như thư mục không đọc được.
- Nhánh thật: `RealWiring.whatsNewBatchDir` (chỉ test) thay `WHATS_NEW_BATCH_DIR`; `Deps.whatsNew.batchDir` ghi thư mục đã đọc để test nối dây kiểm. Nhánh fake in không dòng `[whats-new]` nào (log rỗng như mọi phần khác của nhánh fake).
- Thư mục đợt giả (`FakeWhatsNewBatchDir`): đường dẫn ngẫu nhiên dưới thư mục tạm, **chỉ tạo khi harness nạp file** (vắng = không có đợt, như bộ đọc 122), `/reset` xoá về vắng; một móc `exit` chung xoá các thư mục đã tạo. Lý do lệch khỏi "`mkdtemp` lúc khởi động": unit test gọi `buildDeps("fake")` hàng trăm lần, tạo sẵn sẽ để lại hàng trăm thư mục rỗng.
- Route harness: thân strict; thêm từ chối tên file trùng (không phân biệt hoa thường) để "thay toàn bộ thư mục" tất định; `content` ≤ 64 KiB tính theo byte UTF-8; `invalid` theo thứ tự tên file (thứ tự của bộ đọc).
- `PUT /api/whats-new/seen`: id kiểm bằng `batchIdProblems` của domain (dạng + ≤ 60 ký tự); người đọc dựng từ `currentUserOf` + `userAccessOf`, thiếu một trong hai → `401`.
- L18 mở rộng (`architecture.test.ts`): `application/` (không phải test) chỉ import `domain/`, `application/` của chính nó và `shared/ports/`; `WhatsNewSeenRepository` chỉ khai báo ở port, chỉ `SqliteWhatsNewSeenRepository` cài, chỉ `composition-root.ts` dựng; ngoài migration và test, chỉ adapter SQLite nhắc `whats_new_seen`.
- Test có sẵn đổi theo: `apps/app/src/cli/user/run-user.test.ts` schema mới nhất 39 → 40; các test bắt mọi dòng log của nhánh thật (`composition-root.test.ts`, `server/app.test.ts`) lọc bỏ dòng `[whats-new]` (kiểm riêng ở `composition-root.whats-new.wiring.test.ts`) để không phụ thuộc số đợt có trong repo.

## Ghi nhận khi triển khai (124)
- Gom Đợt phát hành tách hai phần. Phần tất định ở context (thuần, có test): `whatsNewGatherPlan` (`domain/release-rules.ts`: story chưa phát hành theo mục 3, mục tính năng kèm số story, Dòng sửa lỗi gộp) và bộ đọc `readWhatsNewGatherInput` (`infrastructure/whats-new-files.ts`, kèm `problems` = đúng các dòng kiểm toàn repo của mục 6); lệnh mỏng `pnpm -s whats-new-unreleased` (`scripts/whats-new/unreleased.ts`) in JSON, thoát 1 khi repo có lỗi. Phần câu chữ do agent `whats-new-batcher` (haiku, `Read, Write, Edit`) qua skill `/whats-new gom`. Không đổi định dạng mục 2, schema hay server.
- Dòng sửa lỗi gộp tất định (`mergedFixEntry`): mọi mục `fix` của các story được gom thành đúng một mục, câu cố định "Sửa một số lỗi." (`WHATS_NEW_FIX_LINE_TEXT`); `tool` = tool chung nếu mọi lỗi cùng tool, không thì `app`; `audience` = `admin` nếu mọi lỗi là admin, không thì `everyone`. Agent chép nguyên văn. Không thêm kiểm máy "tối đa một mục `fix`" hay "2–4 điểm" vào schema (luật soạn, không phải luật định dạng).
- `date` của đợt = ngày lịch giờ VN (UTC+7) lúc gom, cùng quy ước với Mốc Có gì mới của mục 8 (`whatsNewDateOf` dùng chung với `whatsNewStartDate`, không đổi hành vi mốc).
- Mặc định gom hết nháp chưa phát hành; chỉ để lại story owner nêu tên. Đợt bỏ qua (`publish: false`) vẫn có `entries` như đợt phát hành, để owner thấy mình bỏ qua gì và đổi ý chỉ cần sửa cờ.
- Gom lại trên cùng nhánh: đợt chưa vào `main` thì xoá file và gom lại (một PR một đợt); đợt đã vào `main` thì không sửa, phần mới thành đợt mới.

## Quyết định (126)
Modal "Có gì mới" ở web (spec `docs/features/126-whats-new-modal/spec.md`, D-1..D-7). Không đổi server, route, harness.

### 15. Khi nào hiện
- Feature `app/whats-new/` của web, gắn trong nhánh có sidebar của `AppShell`. Mỗi lần nhánh đó được gắn với phiên đã đăng nhập (tải trang, sau đăng nhập, sau đổi mật khẩu bắt buộc) gọi `GET /api/whats-new` đúng một lần; có đợt → mở modal, không có → không vẽ gì. Điều hướng client và tín hiệu đẩy không hỏi lại (query `["app","whats-new"]` tắt, ngoại lệ có tên ở `apps/app/web/CLAUDE.md`). Trang không có sidebar (`/login`, `/setup`, `/change-password`, `/invite/*`) không gọi, không hiện.
- Modal hiện bản chụp; trạng thái một chiều `idle → open → closed` trong một lần gắn.

### 16. Đóng = đã xem; lỗi
- Nút đóng hoặc Escape: modal biến mất ngay, gửi `PUT /api/whats-new/seen` với đúng các id đợt đã hiện (nhóm ≤ 50 id); không "đánh dấu tất cả".
- PUT lỗi: không báo, không thử lại; đợt hiện lại ở lần tải sau (thấy lại an toàn hơn lỡ, không có trang lịch sử). GET lỗi, sai hình, quá 10 giây: không hiện gì, không báo.

### 17. Trình bày
- Mỗi đợt một nhóm, tiêu đề ngày `dd/MM/yyyy` từ `date` (không đổi múi giờ), thứ tự theo server. Nhãn tool từ registry của web, `app` → "Chung", id lạ → chính id; mục `audience: "admin"` thêm nhãn "Chỉ admin". Câu là văn bản trơn. Escape không lan tới listener `document` của trang phía sau.

## Ghi nhận khi triển khai (126)
- Feature `apps/app/web/src/app/whats-new/` (`WhatsNewHost` gắn ở `AppShell` ngoài lưới `.shell`, trong nhánh có sidebar). Hỏi khi phiên trong cache là `authenticated` **và** `mustChangePassword` tắt: trong lúc điều hướng còn chờ guard (vd. đăng nhập bằng mật khẩu tạm rồi bị chuyển sang `/change-password`), nhánh có sidebar có thể được gắn thoáng qua; điều kiện này giữ đúng "không hỏi ở trang đổi mật khẩu". Mỗi lần gắn hỏi tối đa một lần (cờ `ref`, không phụ thuộc StrictMode).
- Query `["app","whats-new"]` tắt + `gcTime: 0`; reducer chỉ nhận kết quả của chính lần `refetch` của lần gắn đó (không đọc `data` của cache), nên lần gắn sau không bao giờ mở bằng dữ liệu cũ.
- `PUT /api/whats-new/seen` qua `useMutation` (`mutationFn: putWhatsNewSeen`, không invalidate gì; review 126 should-fix): nhóm ≤ 50 id gửi song song, `Promise.allSettled` nuốt lỗi; cờ `ref` chặn gửi hai lần khi Escape và bấm nút trùng nhau. **Không dùng `keepalive`** (khuyến nghị của spec D-4, không phải AC): request `keepalive` của Chromium do tiến trình trình duyệt gửi và chưa kiểm được việc e2e chặn/đếm nó; đóng rồi tải lại ngay có thể mất PUT → đợt hiện lại một lần (phía an toàn của D-4).
- Chặn lan truyền: `stopPropagation` cho **mọi** `keydown` trong nội dung hộp (một `div` `display: contents` bọc con của `Dialog`), không chỉ Escape: trang phía sau đã inert, nên phím `j`/`k` của panel issue cũng không được bước issue. Không `preventDefault` (để `cancel` của `<dialog>` chạy). `Dialog` primitive không đổi.
- Focus: lưu phần tử đang có focus lúc render đầu (trước `showModal()`); đóng xong trả về đó chỉ khi focus đang ở `body` và phần tử còn trong DOM, không bị vô hiệu.

## Quyết định (128)
Kiểm G4 của epic ("mọi story ✅ kể từ khi epic chạy có Mục nháp hoặc không có note") trong `pnpm verify` (spec `docs/features/128-whats-new-g4-check/spec.md`, D-1..D-8). Không đổi định dạng mục 2, kiểm 122, lệnh gom, server.

### 18. Kiểm đủ nháp (G4)
- **Nguồn "story ✅":** `docs/product/roadmap.md` (bắt buộc) + mọi `docs/product/tools/<tool>/roadmap.md`; không đọc epic. Dòng ✅ = dòng bảng có ô đầu là `<số story> ✅` (số theo `storyNumberOfDir`), bỏ qua khối code rào; một số ở nhiều dòng/file tính một lần.
- **Mốc = tập miễn đóng băng**, không phải "số ≥ 122": story ✅ phải có nháp trừ khi nằm trong `WHATS_NEW_EXEMPT_STORIES` (96 số đã ✅ lúc bật kiểm, đều < 122; không thêm số, test khoá số lượng). Lý do: số story không theo thứ tự thời gian, story số cũ (014, 036, 118s…) có thể ✅ sau khi epic chạy; "≥ 122" sẽ sót chúng.
- **Đạt** ⇔ có file `whats-new.json` trong ít nhất một thư mục `docs/features/<số>-*` cùng số (có ghi chú hay không có note đều được). File sai định dạng chỉ do kiểm mục 6 báo. Story ✅ không có thư mục spec là thiếu.
- **Thông báo:** mỗi story thiếu một dòng `<file roadmap>: story <số> đã ✅ nhưng …` kèm đường dẫn nháp mong đợi, sắp theo số, đủ mọi story trong một lần chạy.
- **Chỗ đặt:** luật thuần (`doneStoriesIn`, `storiesMissingDraft`, tập miễn) ở `domain/`; đọc roadmap + quét thư mục (`whatsNewRoadmapFiles`, `whatsNewCoverageProblems`) ở `infrastructure/`; `scripts/whats-new/whats-new-files.test.ts` chỉ gọi hàm, mong `[]`. Hàm riêng, không gộp vào `whatsNewRepoProblems`: gom (124, `pnpm -s whats-new-unreleased`) không bị chặn vì story thiếu nháp.
- Bật kiểm kèm nháp bù "không có note" cho 143 (bugfix CI/test ✅ trước khi có kiểm).

## Ghi nhận khi triển khai (128)
- Bộ đọc ở file riêng `infrastructure/whats-new-coverage.ts` (`whatsNewRoadmapFiles`, `readDoneStories`, `whatsNewCoverageProblems`); `whats-new-files.ts` không đổi. `roadmapFiles` tuỳ chọn, mặc định `whatsNewRoadmapFiles(repoDir)`.
- `docs/features` không đọc được → một dòng `docs/features: không đọc được thư mục`, không xét từng story (tránh báo sai "không có thư mục" cho mọi story).
- `/whats-new` bước 5 chạy `git fetch origin +main:refs/remotes/origin/main` trước `git diff` (D-8); đã chạy thử trên bản checkout không nông: cả hai lệnh thoát 0. Reviewer đã thử thêm trên clone nông `--depth 1 --single-branch` (file://): fetch và diff thoát 0, repo vẫn nông.

## Quyết định (129)
Gợi ý "Có bản mới — Tải lại" cho tab mở từ trước deploy (spec `docs/features/129-new-version-reload/spec.md`, D-1..D-7). Không phải nội dung Có gì mới: chỉ báo server đã là bản khác; ghi ở đây theo epic "ADR cần viết" 2 (không chạm mọi request, không thêm endpoint chung nên không cần ADR riêng). Không đổi route, harness, 126; server chỉ thêm `Cache-Control: no-cache` cho `index.html` (mục 21).

### 19. Nguồn phiên bản và mốc của tab
- Web đọc `build.version` của `GET /api/health` có sẵn (công khai từ 029 D-11, CLI `service` cũng đọc; đổi hình route này phải giữ `build.version`). Không header phiên bản trên `/api/*`, không chèn vào `index.html`, không nhúng lúc build.
- **Mốc** = `build.version` của lần kiểm thành công đầu tiên trong một lần tải trang; không đặt lại khi điều hướng client, đăng nhập/đăng xuất. Gợi ý hiện ⇔ lần kiểm thành công gần nhất khác mốc (so chuỗi; `dev`, `unknown` như mọi chuỗi); trả đúng mốc (rollback) thì ẩn. Lần kiểm hỏng (mạng, status, thân sai hình) bỏ qua, không báo.

### 20. Lúc kiểm, không chủ đề SSE
- Query `["app","server-version"]` **bật**: kiểm khi shell gắn, khi tab hiện lại (TanStack) và cửa sổ nhận focus (listener thêm), và ở mọi `invalidateAll` có sẵn của luồng đẩy (luồng nối lại sau restart của deploy là lúc người đang nhìn app biết bản mới). Không thêm chủ đề, không thêm khoá vào bảng chủ đề, không poll theo chu kỳ (GATE 1 epic: không SSE cho Có gì mới).

### 21. Gợi ý, không tự tải lại
- Thanh thông báo không modal (`role="status"`) ở **mọi** trang, cả trang đăng nhập/link mời/thiết lập (route công khai, không lộ gì mới); nút "Tải lại" = `location.reload()`; không tự tải lại, không nút đóng. Sau tải lại, Modal Có gì mới (mục 15) tự hỏi như mọi lần tải trang.
- Rủi ro chấp nhận: server đổi bản trong khoảng giữa lúc tải JS và lần kiểm đầu → mốc nhầm, tab đó không được báo (khoảng vài chục ms, deploy dừng server vài giây); Back/Forward có thể lấy trang cũ từ bộ nhớ trình duyệt rồi lấy bản mới làm mốc (hiếm, chỉ lỡ gợi ý tới lần tải lại kế tiếp).
- `index.html` trả kèm `Cache-Control: no-cache` (cả `/` và đường dự phòng SPA; asset băm tên giữ nguyên) để trình duyệt không cache tài liệu chính theo heuristic (response không có `Last-Modified`/`ETag`). Theo `solution-advisor` (GATE 1 129).

## Ghi nhận khi triển khai (129)
- Feature `apps/app/web/src/app/new-version/`: logic thuần `new-version-logic.ts` (`parseServerVersion` → chuỗi hoặc `null` = lần kiểm hỏng, `nextBaseline`, `newVersionAvailable`), `api.ts` (`fetchServerVersion` qua `getJson` + timeout 10 giây, ném khi hỏng), store cấp module `version-store.ts` (`{ baseline, latest }`, chỉ ghi khi thành công; một store cho mỗi lần tải trang), hook `use-new-version.ts`, `NewVersionHost` + `NewVersionNotice`.
- Store nằm ngoài cache TanStack: `queryFn` ghi vào store khi thành công; gợi ý đọc store qua `useSyncExternalStore`, không đọc `data`. `queryClient.clear()` (đăng xuất, đổi mật khẩu) bỏ query khỏi cache nên hook nghe `QueryCache` (sự kiện `removed` của khoá này) để vẽ lại, cho observer dựng lại query trong cache (nếu không, `invalidateAll` và listener focus không còn tới được nó). Mốc không mất.
- Lắng nghe `focus` của `window` **và** `visibilitychange` trên `document` (mẫu `use-members.ts`; sự kiện phát trên tài liệu không bubble lên `window` nên TanStack bỏ lỡ). Hai sự kiện trong cùng một lượt gộp bằng microtask thành một `invalidateQueries`, dùng mặc định `cancelRefetch: true`: lần kiểm khi quay lại luôn là request gửi **sau** lúc quay lại (request đang chạy từ trước, vd. của `invalidateAll` khi luồng đóng, bị huỷ chứ không được dùng lại). Luồng đẩy vẫn gộp (`cancelRefetch: false` của controller), không đổi.
- `AppShell` trả Fragment `[nhánh có/không sidebar, <NewVersionHost layout=… />]`: đổi nhánh chỉ thay phần tử thứ nhất, host không bị gắn lại; đứng sau nội dung nên cuối thứ tự Tab. `layout` theo `hasSidebar(pathname)` chỉ để chọn chỗ đặt (CSS theo canvas; < 900px cùng góc, sát mép hơn).
- Server: middleware ngay trước `serveStatic` đặt `Cache-Control: no-cache` cho response `text/html` (chỉ có `index.html`: `/`, `/index.html`, đường dự phòng SPA); asset và `/api/*` không đổi. `createApp(deps, { webRoot })` nhận thư mục web tuỳ chọn (mặc định `./web/dist`) để unit test AC-12 dùng thư mục tạm.

## Hệ quả
- Agent soạn (123) và gom (124) viết JSON theo mục 2; owner đọc trong diff PR.
- Hai nhánh gom cùng một story vào hai đợt khác nhau → `main` đỏ ở kiểm chéo sau khi merge nhánh thứ hai: đúng là tín hiệu cần, sửa bằng PR.
- Đổi định dạng khi còn ít file là rẻ; sau khi có nhiều đợt, đổi định dạng phải sửa mọi file đợt trong cùng PR (đợt cũ vẫn hiện cho người chưa xem).
- Chữ của danh sách từ cấm là ràng buộc lên câu chữ của agent; chặn nhầm cần một PR sửa danh sách.
- (125) Sửa câu chữ một đợt đã phát hành không hiện lại cho người đã xem; muốn hiện lại phải là đợt mới (id mới). Đổi `publish` từ `false` sang `true` ở bản sau thì đợt hiện với người chưa xem.
- (125) Tài khoản tạo giữa ngày gom và ngày deploy lỡ đợt đó (đã chấp nhận ở epic). Tool bị bỏ khỏi `WHATS_NEW_TOOLS` làm đợt có mục của tool đó không hợp lệ: bị bỏ + log lúc khởi động (`pnpm verify` chặn trước).

## Phương án đã cân nhắc
- **Markdown có front-matter:** dễ đọc hơn chút cho văn dài, nhưng cần thư viện YAML mới hoặc parser tự viết; mỗi mục chỉ một câu ngắn → loại.
- **Một file CHANGELOG chung:** conflict ở mọi PR song song (epic mục 5) → loại.
- **Seed đợt vào DB bằng migration / bảng nạp từ file:** migration không sửa được sau merge, rollback DB đổi nội dung (epic mục 9) → loại.
- **Đợt ở `docs/whats-new/`:** server đọc từ `docs/` dễ bị hiểu là "chỉ tài liệu" → chọn `apps/app/whats-new/`.
- **Nháp ở thư mục phẳng `docs/whats-new/drafts/<NNN>.json`:** quét dễ hơn nhưng tách khỏi spec của story → chọn cạnh spec.
- **Schema ở `scripts/` hoặc package mới:** server không import `scripts/`; package riêng quá tay cho một schema → context nền tảng.
- **Xoá/dời nháp khi gom:** conflict với nhánh khác, mất dấu vết cho G4 → loại.
- (125) **Mốc bằng event `AccountCreated` + bảng mốc (như ADR-0048):** cần migration gieo mốc cho tài khoản có sẵn và handler; `created_at` đã đúng nghĩa → loại.
- (125) **Mốc = lúc app thấy đợt lần đầu:** cần bảng ghi lần đầu thấy mỗi đợt, lùi theo rollback DB, khó dựng trong e2e (epic mục 10) → loại.
- (125) **So mốc theo ngày UTC / `date > mốc`:** lệch 7 giờ ở biên ngày với team ở VN / người tạo tài khoản cùng ngày gom lỡ đợt → chọn ngày giờ VN, `date ≥ mốc`.
- (125) **Một route `PUT` "đánh dấu tất cả đợt đang chưa xem":** tab mở từ trước deploy sẽ đánh dấu đợt mới chưa thấy → gửi `batchIds`.
- (125) **Nguồn đợt trong bộ nhớ cho nhánh fake:** phải viết lại phần kiểm `id` = tên file và bỏ file lạ của bộ đọc → dùng thư mục tạm + bộ đọc thật.
- (129) **Chủ đề SSE "có bản mới":** server phát lúc khởi động thì tab chưa nối lại không nhận được, và GATE 1 epic loại SSE cho Có gì mới; luồng nối lại đã đủ làm lúc kiểm → loại.
- (129) **Header phiên bản trên mọi `/api/*`:** biết sớm nhất nhưng chạm mọi request, mọi hook dữ liệu phải đọc header, cần ADR riêng → loại.
- (129) **Server chèn phiên bản vào `index.html` (thẻ meta):** mốc chính xác hơn (không có khoảng hở lúc tải) nhưng phải đổi phục vụ tĩnh (đang `serveStatic` thẳng file) cho một rủi ro vài chục ms → loại. Đổi sang cách này nếu kiểm tay trên Windows thấy trình duyệt lấy `index.html` cũ khi điều hướng thường hoặc Back, hoặc người dùng kể bị lỡ gợi ý (`solution-advisor`, 129).
- (129) **Vite nhúng phiên bản lúc build:** `build-info.json` có trước `pnpm build` khi deploy, nhưng e2e build web một lần còn phiên bản app fake đổi lúc chạy, và `pnpm dev` không có file → không kiểm được → loại.
- (129) **Tự tải lại khi thấy bản mới / khi tab ẩn:** mất dữ liệu đang gõ dở, giật trang khi người dùng quay lại → chỉ gợi ý (epic câu 4).
