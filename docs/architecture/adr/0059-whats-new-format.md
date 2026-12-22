# ADR-0059: Có gì mới: định dạng Mục nháp và Đợt phát hành, quy tắc chưa phát hành

- Trạng thái: Accepted (2026-12-22, story 122 implement; Proposed ở bước phân tích)
- Ngày: 2026-12-22
- Liên quan: story 122 (`docs/features/122-whats-new-format/spec.md`, viết ADR này), 125 (bổ sung phần server), 123/124 (agent soạn/gom viết theo định dạng này), 128 (kiểm G4); epic `docs/product/epics/release-notes.md` (mục 5 "Ràng buộc", mục 9 "Những điểm gần như cố định" và "ADR cần viết" 1, mục 10 "ADR cần viết" 1); ADR-0028 (cấu trúc theo tool, context nền tảng ở `contexts/`), ADR-0026 (`Release` = thư mục cài, `build-info.json`), ADR-0027 (deploy/rollback), ADR-0008 (migration chỉ tiến), ADR-0031 (quyền tool), ADR-0048 (mốc theo tài khoản)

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

## Để 125 bổ sung (chưa quyết ở đây)
- Server đọc và kiểm thư mục đợt lúc khởi động, nhánh fake/e2e trỏ thư mục đợt giả.
- File đợt lỗi trên máy thật: **bỏ đợt đó + ghi log, app chạy tiếp** (đã chốt ở GATE 3 của epic; bộ đọc của 122 đã trả đợt hợp lệ và danh sách vấn đề riêng, không ném).
- Lọc theo quyền tool (ADR-0031) + đối tượng + cờ phát hành; dấu đã xem theo tài khoản; mốc tài khoản (khuyến nghị của epic: so với `date` trên đợt; múi giờ so sánh do 125 chốt); thứ tự "mới nhất trên".
- Hành vi khi rollback (epic A7: có thể thấy lại một đợt, chấp nhận).
- Cấm hiển thị/xuất/log "ai đã xem".

## Hệ quả
- Agent soạn (123) và gom (124) viết JSON theo mục 2; owner đọc trong diff PR.
- Hai nhánh gom cùng một story vào hai đợt khác nhau → `main` đỏ ở kiểm chéo sau khi merge nhánh thứ hai: đúng là tín hiệu cần, sửa bằng PR.
- Đổi định dạng khi còn ít file là rẻ; sau khi có nhiều đợt, đổi định dạng phải sửa mọi file đợt trong cùng PR (đợt cũ vẫn hiện cho người chưa xem).
- Chữ của danh sách từ cấm là ràng buộc lên câu chữ của agent; chặn nhầm cần một PR sửa danh sách.

## Phương án đã cân nhắc
- **Markdown có front-matter:** dễ đọc hơn chút cho văn dài, nhưng cần thư viện YAML mới hoặc parser tự viết; mỗi mục chỉ một câu ngắn → loại.
- **Một file CHANGELOG chung:** conflict ở mọi PR song song (epic mục 5) → loại.
- **Seed đợt vào DB bằng migration / bảng nạp từ file:** migration không sửa được sau merge, rollback DB đổi nội dung (epic mục 9) → loại.
- **Đợt ở `docs/whats-new/`:** server đọc từ `docs/` dễ bị hiểu là "chỉ tài liệu" → chọn `apps/app/whats-new/`.
- **Nháp ở thư mục phẳng `docs/whats-new/drafts/<NNN>.json`:** quét dễ hơn nhưng tách khỏi spec của story → chọn cạnh spec.
- **Schema ở `scripts/` hoặc package mới:** server không import `scripts/`; package riêng quá tay cho một schema → context nền tảng.
- **Xoá/dời nháp khi gom:** conflict với nhánh khác, mất dấu vết cho G4 → loại.
