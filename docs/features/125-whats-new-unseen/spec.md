# 125 — Server: đợt "Có gì mới" chưa xem của tôi + dấu đã xem

- Trạng thái: done
- Tool: platform (nền tảng dùng chung mọi tool; người dùng đầu tiên của route: modal 126)
- Context: **Có gì mới** (`whats-new`, thêm `application/` + bảng dấu đã xem) + `server/` (route nền tảng `app`, lắp ráp, tín hiệu đẩy) + `test-harness/` (thư mục đợt giả). Identity & Access chỉ được **đọc** qua port do composition root cài (ngày tạo tài khoản); không đổi tool translator/worklog-assistant, `packages/*`, web
- Cần UI: **không** (roadmap ghi UI "–"; modal là 126. Hành vi người dùng khoá bằng e2e mức API, xem "Khoá bằng")

> **Nguồn:** `docs/product/epics/release-notes.md` (approved): Nhật ký quyết định GATE 1 (điểm 6: gộp mọi đợt chưa xem, mới nhất trên, đóng = đã xem, lọc quyền tool + đối tượng, tài khoản mới không thấy đợt cũ, mẫu ADR-0048; điểm 7: không SSE, không màn "ai đã xem"), GATE 2 (điểm 1: dấu đã xem + mốc theo tài khoản ở server; điểm 4: "trước mốc so theo gì" để analyst/ADR chốt), GATE 3 (câu mở 3: file đợt lỗi trên máy thật → bỏ đợt + log, app chạy tiếp); mục 3 (G2, G3), 5 (Ràng buộc: rollback khôi phục DB, A7; route `{ tool: "app", access: "self" }`), 6 ("Cần kiểm chứng": đường dẫn đọc lúc chạy, nhánh fake), 7 (điểm 5: không lén đưa đo lường vào), 10 (dòng 125, "Đường cắt", "Khuyến nghị cho 'trước mốc so theo gì'", "ADR cần viết" 1, "Câu hỏi còn mở" 2, 3). `docs/product/roadmap.md` dòng 125 (cỡ M, phụ thuộc 122). ADR-0059 mục "Để 125 bổ sung". Spec 122 (định dạng, bộ đọc `readWhatsNewBatchDir`). Chiến dịch `.claude/campaigns/release-notes.md` (quyền uỷ toàn bộ: orchestrator tự duyệt GATE 1).

## User story
Là người dùng app (admin hoặc member), tôi muốn server biết những **Đợt phát hành** nào tôi chưa xem (chỉ phần thuộc tool tôi được cấp và đúng đối tượng, không có đợt từ trước khi tôi có tài khoản, không có đợt bị bỏ qua) và ghi nhận khi tôi đã xem, để modal "Có gì mới" (126) hiện đúng một lần cho mỗi tài khoản dù tôi dùng nhiều trình duyệt, còn owner không phải nhắn riêng ai.

## Hiện trạng (dữ kiện, đọc repo 2026-12-22, nhánh `claude/admiring-turing-7sgjy6`)
- Context `apps/app/src/contexts/whats-new/` có `domain/` (kiểu `WhatsNewBatch`, `WhatsNewEntry`, luật, từ cấm) và `infrastructure/` (`parseWhatsNewBatch`, `readWhatsNewBatchDir(dir, knownTools)` → `{ batches, problems: { file, problems }[] }`: không ném, không log, thư mục vắng = rỗng, thư mục không đọc được = một vấn đề `file: "."`, `id` phải bằng tên file; `WHATS_NEW_BATCH_DIR` theo `import.meta.url` = `apps/app/whats-new`). Chưa có `application/`, chưa có thư mục đợt (chưa có đợt nào). Luật L18 ở `apps/app/src/architecture.test.ts` (dòng ~666): context không import `tools/`, `server/`, `test-harness/`, context khác.
- **Đường dẫn đọc lúc chạy (epic mục 6 "Cần kiểm chứng") — đã kiểm:** launcher chạy `node --import tsx <release>\apps\app\src\main.ts` với `cwd = <release>\apps\app` (`scripts/service/launcher.mjs:79,91`), server chạy TypeScript tại chỗ (không bundle; `apps/app/package.json` `start: tsx src/main.ts`) → `import.meta.url` của `whats-new-files.ts` nằm trong cây release, `WHATS_NEW_BATCH_DIR` trỏ đúng `<release>\apps\app\whats-new`. Deploy giải nén cả cây repo (`deploy-service.ts:450-455`); repo không có `.gitattributes` (không `export-ignore`) → file đợt có trong zip GitHub. Thư mục rỗng không vào git: vắng = chưa có đợt nào (122 đã xử lý).
- Tài khoản: `user_account.created_at` (ISO UTC từ `Clock`) có cho **mọi** tài khoản, kể cả tài khoản có sẵn trước 125 và admin mặc định `fake-user` của harness (tạo thẳng lúc `/reset` với giờ `Clock` = `2026-12-01T03:00:00Z`, `apps/app/src/test-harness/identity.ts:101`). `UserAccountRepository.findById(id)` trả `createdAt`. `CurrentUser` (cổng phiên gắn vào request) **không** có `createdAt`; quyền (`UserAccess`: `full` cho admin, `granted` + danh sách `ToolGrant` cho member) do cổng phân quyền gắn (`server/identity/current-user.ts`).
- Route nền tảng: `GET` luôn là `read`; `self` không bao giờ `GET`, bắt buộc JSON (`createApiRouter` ném lúc dựng nếu sai). Tool `app` + `read`/`self` → mọi người đã đăng nhập, kể cả member chưa có tool nào (`decideRouteAccess`). Tiền lệ route `self` của tool `app`: `PUT /api/account/password`, `PUT /api/account/github-login` (`server/identity/identity-api.ts`), `PUT /api/account/ai-key` (`server/ai/account-ai-key-api.ts`, `maxBodyBytes`, `Cache-Control: no-store`). Bảng route khoá ở `api-route.test.ts`.
- Tín hiệu đẩy: mọi route ghi 2xx của tool `app` phát chủ đề quản trị `admin.members`, `admin.invites`, `admin.aiSettings` và `revalidate()` mọi kết nối (`server/push/route-signals.ts`); chưa có cách cho một route không phát.
- Lắp ráp: nhánh thật nhận `log` (tee stdout + `app.log`) lúc `buildDeps` (tiền lệ dòng `[projects] SYNC` in lúc lắp); nhánh fake không có file log. Harness `/__test__` mount ở `test-harness/routes.ts`, `/reset` xoá mọi bảng (`clearAllTables`) rồi gọi `reset()` của từng phần.
- Migration mới nhất trên nhánh: `0039-sub-issue-relations.sql` → bảng mới là `0040` (đánh lại số nếu nhánh khác merge trước, ADR-0008).
- Tiền lệ e2e khoá hợp đồng HTTP qua `playwright.request.newContext` mang cookie phiên do harness tạo: `e2e/specs/114-shared-app-key.spec.ts` (AC-8 "Hợp đồng HTTP của GET /api/account/ai-key/in-use", helper `requestAs`), `030` AC-20 (member tự làm thiết lập `self`).

## Phản biện story (analyst)
1. **Không mâu thuẫn epic, không trùng.** Đúng dòng 125, GATE 1/2/3 và "Không nên cắt" (dấu đã xem ở server, mốc tài khoản, lọc quyền tool). Không thêm trang lịch sử, SSE, đo sử dụng, màn "ai đã xem".
2. **Câu chữ story "route `{ tool: "app", access: "self" }` lấy đợt chưa xem và đánh dấu" không làm đúng nguyên văn được:** `self` không được là `GET` (ADR-0031 mục 4, `createApiRouter` ném). → hai route: `GET /api/whats-new` (`app`/`read`) lấy, `PUT /api/whats-new/seen` (`app`/`self`) đánh dấu (D-6). Đúng tinh thần (mọi người đã đăng nhập, chỉ ghi dữ liệu của chính mình).
3. **Mốc: `created_at` đọc qua port, không event `AccountCreated` + bảng mốc.** ADR-0048 cần event vì Tracking phải gieo mốc cho tài khoản có sẵn bằng migration; ở đây mọi tài khoản đã có `created_at` đúng nghĩa ("lúc tạo tài khoản"), tài khoản có sẵn tự nhiên thấy đợt đầu (ngày đợt sau ngày tạo). Đọc qua port do composition root cài (mẫu `translatorAccountNamesOf`, `shareOwnerDirectoryOf`) → không bảng mốc, không handler, không migration gieo dữ liệu (D-3). "Mẫu ADR-0048" giữ ở chỗ: mốc theo tài khoản, không theo board/trình duyệt.
4. **Rủi ro lớn nhất cho 126 và mọi e2e: nhánh fake không được đọc đợt thật của repo.** Khi `apps/app/whats-new/` có đợt thật, nếu app fake đọc nó thì modal 126 sẽ bật lên ở mọi e2e đang có. → nhánh fake mặc định **không có đợt nào** (thư mục đợt giả riêng của process, rỗng sau `/reset`), e2e nạp đợt qua harness (D-8, AC-12).
5. **"Không lộ ai đã xem" không chỉ là không có route:** mọi route ghi `app` hôm nay phát chủ đề quản trị + revalidate → tab admin đang mở màn Thành viên sẽ tải lại đúng lúc một member đóng modal (kênh phụ thời gian). → `PUT /api/whats-new/seen` không phát tín hiệu nào (D-9). Không log khi lấy/đánh dấu, không lưu giờ xem, port không có phương thức liệt kê theo đợt (AC-10).
6. **Cỡ:** ~1 ngày implement (domain lọc nhỏ, 2 use case, 1 bảng, 2 route, đọc lúc khởi động + log, harness), sát ngưỡng. **Khuyến nghị không tách** (Câu hỏi mở 1): nửa "đọc + lọc + lấy" không dùng được một mình (126 cần cả "đóng = đã xem"), tách chỉ thêm một vòng spec/e2e/review. Đường cắt dự phòng ghi ở Kế hoạch implement.
7. **E2E mức API, không UI:** hợp quy ước repo (tiền lệ 114 AC-8, 030 AC-20); khoá hợp đồng mà 126 phụ thuộc và G2/G3 (hai phiên cùng tài khoản, tài khoản tạo sau đợt) trước khi có modal. 126 sẽ khoá phần UI. Không sửa e2e đã khoá.
8. **Nháp của chính 125:** "không có note" (story nền, epic mục 10 "Ràng buộc thứ tự"; người dùng chưa thấy gì tới 126).

## Quyết định thiết kế (đề xuất của analyst; orchestrator chốt ở GATE 1; ghi vào ADR-0059 mục "Quyết định (125)", Proposed)

### D-1. Đọc đợt lúc khởi động (`WhatsNewCatalog`)
- Port `WhatsNewBatchSource { read(): { batches, problems } }` (application); adapter = `readWhatsNewBatchDir(dir, WHATS_NEW_TOOLS)` của 122. Nhánh thật: `dir = WHATS_NEW_BATCH_DIR`. Nhánh fake: thư mục đợt giả (D-8).
- `WhatsNewCatalog.load(): WhatsNewLoadReport` đọc một lần lúc `buildDeps` (cả hai nhánh), giữ trong bộ nhớ **chỉ đợt `publish: true`**, sắp sẵn "mới nhất trên" (D-4). Báo cáo: `{ published, skipped, invalid: { file, fields }[], unreadable: boolean }` (`skipped` = số đợt `publish: false`).
- Không đọc lại khi đang chạy (đợt đi theo zip, đổi đợt = deploy = khởi động lại). Harness gọi lại `load()` để mô phỏng khởi động (D-8).
- **File đợt lỗi (đã chốt GATE 3):** bỏ đúng file đó, các đợt khác vẫn dùng, app khởi động bình thường. Thư mục không đọc được → 0 đợt + log, app vẫn chạy. Không bao giờ ném / dừng khởi động vì đợt.

### D-2. Dòng log `[whats-new]` (chỉ lúc khởi động)
- Mỗi file lỗi một dòng: `[whats-new] BATCH_INVALID file=<tên file> fields=<đường dẫn trường, phân cách ",">` — chỉ tên file và **đường dẫn trường** (phần trước `": "` của mỗi vấn đề, bỏ trùng, giữ thứ tự; `invalid_json` → `fields=invalid_json`; không đọc được file → `fields=unreadable`). Không giá trị, không `text`, không từ cấm bị bắt.
- Thư mục không đọc được: `[whats-new] DIR_UNREADABLE`.
- Cuối cùng một dòng tổng: `[whats-new] LOADED published=<n> skipped=<n> invalid=<n>` (luôn in, kể cả `0 0 0`).
- Không có dòng nào khi lấy đợt chưa xem hay đánh dấu đã xem. Hàm dựng dòng tách riêng `*-line.ts` có test; bảng tiền tố ở `docs/operations/README.md` thêm `[whats-new]`.

### D-3. Mốc Có gì mới (tài khoản mới không thấy đợt cũ)
- Mốc của tài khoản = **ngày lịch giờ Việt Nam (UTC+7 cố định, không DST) của `created_at`**: `whatsNewStartDate("2026-12-29T18:00:00.000Z") = "2026-12-30"`. Hàm thuần ở domain của context (không import `vn-date.ts` của worklog: L18 cấm import tool).
- Đợt **trước mốc** ⇔ `batch.date < mốc` (so chuỗi `YYYY-MM-DD`). Đợt cùng ngày với mốc **vẫn hiện** (Câu hỏi mở 3): ngày đợt là ngày gom (trước merge/deploy) nên tài khoản tạo cùng ngày gần như chắc chắn chưa biết các thay đổi đó; thấy thừa một đợt vô hại, lỡ mới là cái giá.
- So với **ngày ghi trên đợt** (khuyến nghị của epic mục 10): tất định, không lưu thêm trạng thái, không dính rollback DB. Cái giá đã chấp nhận ở epic: tài khoản tạo giữa ngày gom và ngày deploy lỡ đợt đó.
- `created_at` đọc qua port `AccountCreatedAtReader.createdAtOf(userId): string | null` (application của context), composition root cài bằng `UserAccountRepository.findById` của Identity. Không có tài khoản (`null`) → không có đợt nào (danh sách rỗng, đánh dấu bỏ qua). Không so với "hôm nay": đợt có `date` ở tương lai vẫn hiện.

### D-4. Lọc và thứ tự (hàm thuần ở domain)
- Người đọc `WhatsNewReader { userId, isAdmin, tools }`: `tools` = các giá trị `tool` mục được phép thấy. Admin (`UserAccess.kind = "full"`) → toàn bộ `WHATS_NEW_TOOLS`; member → `"app"` + id các tool trong `ToolGrant` (giao với `WHATS_NEW_TOOLS`). Member được cấp tool `scope: "project"` mà chưa có board nào **vẫn tính là có tool** (epic: "mọi người có tool"). Server dựng người đọc từ `currentUserOf` + `userAccessOf` (đã có sẵn trên request, khớp quyết định của cổng phân quyền); context nhận dữ liệu thuần, không import Identity.
- Mục thấy được ⇔ `tool ∈ reader.tools` và (`audience = "everyone"` hoặc `reader.isAdmin`).
- Đợt hiện với người đọc ⇔ `publish: true` (catalog đã lọc) **và** `date ≥ mốc` **và** còn ≥ 1 mục thấy được sau lọc **và** người đó chưa đánh dấu đợt này. Đợt mà sau lọc không còn mục nào: **không trả, không tính là chưa xem, không đánh dấu được** (D-7); nếu sau này người đó được cấp thêm tool làm đợt có mục thấy được thì đợt hiện (nếu chưa từng đánh dấu): chấp nhận, như ADR-0048 "board được cấp sau".
- Thứ tự: **mới nhất trên** = `date` giảm dần, cùng `date` thì `id` giảm dần (so chuỗi; tất định). Mục trong một đợt giữ thứ tự trong file.
- Đánh dấu theo **đợt** (không theo mục): đợt đã đánh dấu không hiện lại kể cả khi sau đó người đó thấy được thêm mục (được cấp tool). Sửa câu chữ một đợt đã phát hành không hiện lại cho người đã xem (muốn hiện lại phải là đợt mới).

### D-5. Dấu đã xem Có gì mới (bảng mới)
- Migration `0040-whats-new-seen.sql` (số kế tiếp của nhánh lúc implement): `whats_new_seen (user_id INTEGER NOT NULL, batch_id TEXT NOT NULL, PRIMARY KEY (user_id, batch_id)) STRICT`. Không FK sang `user_account` (khác context, như `user_project_grant` không FK sang Tracking), không gieo dữ liệu, **không cột thời gian** (không hành vi nào cần "xem lúc nào"; bớt dữ liệu "ai xem lúc nào").
- Port `WhatsNewSeenRepository` (application): `seenBatchIds(userId): ReadonlySet<string>`; `markSeen(userId, batchIds): void` idempotent (`INSERT OR IGNORE`), đồng bộ, gọi trong `UnitOfWork.run`. **Không** có phương thức đọc theo đợt / liệt kê người. Adapter `SqliteWhatsNewSeenRepository` ở `infrastructure/` của context; chỉ composition root dựng.
- Dấu của đợt không còn trong catalog (file bị xoá, rollback sang bản không có đợt đó) được giữ nguyên, không ảnh hưởng gì; đợt quay lại (deploy lại) thì dấu vẫn có hiệu lực.

### D-6. Route (đăng ký ở `server/whats-new/whats-new-api.ts`, `registerWhatsNewApi(api, deps)`, một dòng trong `server/app.ts`; mẫu `server/ai/account-ai-key-api.ts`)
- `GET /api/whats-new` — `{ tool: "app", access: "read" }` → `200`, `Cache-Control: no-store`:
  ```json
  {
    "batches": [
      { "id": "2026-12-30-release-notes", "date": "2026-12-30",
        "entries": [ { "tool": "translator", "audience": "everyone", "kind": "feature", "text": "Giờ bạn ghim được issue lên đầu Inbox bằng nút ghim ở mỗi dòng." } ] }
    ]
  }
  ```
  Chỉ đợt chưa xem của chính người gọi, đã lọc (D-4); không có đợt nào → `{ "batches": [] }`. **Không** trả `stories`, `publish`, số người đã xem hay bất kỳ dữ liệu của người khác. Không phụ thuộc giờ hiện tại.
- `PUT /api/whats-new/seen` — `{ tool: "app", access: "self", maxBodyBytes: 8192 }`, thân zod strict `{ "batchIds": [<1–50 chuỗi đúng dạng id đợt>] }` (trùng trong mảng được gộp) → `200 { "ok": true }`, `Cache-Control: no-store`. Thân sai (không phải JSON, `{}`, mảng rỗng, > 50, phần tử không phải chuỗi hoặc sai dạng `YYYY-MM-DD-<slug>`, trường thừa như `userId`) → `400 { "error": "invalid_input" }`; thiếu `Content-Type: application/json` → `415` (router). Chủ của dấu luôn lấy từ phiên.
- Gửi danh sách `batchIds` (không phải "đánh dấu tất cả"): đóng modal đang mở từ trước một lần deploy không được đánh dấu đợt mới mà người đó chưa thấy.
- Chưa đăng nhập → `401` (cổng phiên, như mọi route). Member không có tool nào → `200` cả hai route (tool `app`).

### D-7. Đánh dấu đợt không tồn tại / không thấy được
- Mỗi id trong `batchIds`: chỉ ghi dấu khi đợt **hiện với người gọi lúc này** theo D-4 bỏ điều kiện "chưa đánh dấu" (có trong catalog, phát hành, không trước mốc, còn mục thấy được). Id đúng dạng nhưng không tồn tại, đợt bỏ qua, đợt trước mốc, đợt không còn mục thấy được → **bỏ qua, vẫn `200 { ok: true }`** (không lỗi: tab cũ sau deploy/rollback có thể gửi id đã biến mất; báo lỗi chỉ làm modal không đóng được; danh sách đợt đã nằm công khai trong repo nên không có gì để dò). Đánh dấu lại đợt đã đánh dấu → `200`, không đổi gì (idempotent).

### D-8. Harness (nhánh fake)
- Composition root nhánh fake tạo một thư mục đợt giả riêng của process (`mkdtemp` dưới thư mục tạm của hệ điều hành), **rỗng** lúc khởi động và sau `/reset`; `WhatsNewBatchSource` fake = cùng `readWhatsNewBatchDir` trỏ vào đó (dùng chính bộ đọc thật: kiểm `id` = tên file, bỏ file không phải `.json`). Không bao giờ đọc `apps/app/whats-new` của repo.
- `POST /__test__/whats-new/batches` body strict `{ "files": [ { "name": "<tên file>", "content": "<nội dung>" } ] }` (0–20 file; `name` khớp `^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$`, không `/`, `\`, `..`; `content` chuỗi ≤ 64 KiB, có thể là JSON hỏng để mô phỏng file lỗi): **thay** toàn bộ thư mục đợt giả bằng các file này rồi gọi đúng `WhatsNewCatalog.load()` như lúc khởi động; trả `200 { ok: true, published, skipped, invalid: ["<tên file>", …] }`. Sai → `400 { "error": "invalid_body" }`, thư mục giữ nguyên. Không phát tín hiệu đẩy. `/reset`: thư mục rỗng + `load()` (0 đợt); bảng `whats_new_seen` bị `clearAllTables` xoá.
- Fixture: `Harness.seedWhatsNewBatches(files)` (và tiện ích dựng nội dung đợt hợp lệ trong `e2e/support/harness.ts` nếu e2e-writer cần). Bảng trong `docs/architecture/testing-harness.md` thêm dòng. Không có route harness đọc "ai đã xem": e2e kiểm bằng `GET /api/whats-new` của từng phiên.

### D-9. Không lộ "ai đã xem"
- Không route nào trả dấu của người khác hay số người đã xem; không màn, không xuất (GATE 1).
- Không log khi lấy hay đánh dấu (D-2).
- `PUT /api/whats-new/seen` **không phát tín hiệu đẩy** (không chủ đề quản trị, không `revalidate()`): `route-signals.ts` thêm danh sách route im lặng (`"PUT /api/whats-new/seen"`), có test. Không thêm chủ đề SSE cho "Có gì mới" (GATE 1); tab khác của cùng tài khoản thôi hiện ở lần tải trang kế tiếp (126).
- Không lưu giờ xem (D-5); port không đọc theo đợt; chỉ adapter SQLite của context nhắc tới bảng `whats_new_seen` (ngoài migration và test) — luật kiến trúc mới.

### D-10. Rollback (epic A7)
- Rollback sang bản **chưa có 125** (schema cũ hơn) → deploy CLI khôi phục DB (ADR-0027) → mất dấu đã xem; deploy lại thì người đã xem thấy lại các đợt chưa nằm trong bản sao: **chấp nhận** (A7).
- Rollback giữa hai bản **đều có 125** → DB giữ nguyên (ADR-0027 chỉ khôi phục khi schema bắt buộc); đợt chỉ có ở bản mới biến mất rồi quay lại khi deploy lại, dấu vẫn còn (D-5).
- Không có xử lý riêng; ghi vào ADR-0059.

### D-11. Chỗ đặt code (ADR-0028; L18 mở rộng)
```
apps/app/src/contexts/whats-new/
  domain/visibility.ts                     # whatsNewStartDate (UTC+7), WhatsNewReader, visibleEntries, unseenBatchesFor, sortNewestFirst
  application/whats-new-batch-source.port.ts
  application/whats-new-seen-repository.port.ts
  application/account-created-at.port.ts
  application/whats-new-catalog.ts         # WhatsNewCatalog.load() → WhatsNewLoadReport; giữ đợt phát hành đã sắp
  application/whats-new-line.ts            # dòng [whats-new] (D-2)
  application/my-whats-new.ts              # GetMyUnseenWhatsNew, MarkWhatsNewSeen
  infrastructure/sqlite-whats-new-seen-repository.ts
apps/app/src/shared/infrastructure/sqlite/migrations/0040-whats-new-seen.sql
apps/app/src/server/whats-new/whats-new-api.ts   # registerWhatsNewApi, whatsNewReaderOf(user, access) (thuần, có test)
apps/app/src/server/push/route-signals.ts        # + route im lặng
apps/app/src/test-harness/whats-new.ts           # POST /__test__/whats-new/batches, reset
apps/app/src/composition-root.ts                 # load lúc buildDeps + log; Deps.whatsNew; harness.whatsNew
docs/features/125-whats-new-unseen/whats-new.json  # noNote
```
- `application/` chỉ import domain của mình, port của mình, `shared/ports` (`UnitOfWork`); không import `infrastructure/`, Identity, `server/`. Tên tệp/hàm là đề xuất; implementer được gộp/tách miễn giữ ranh giới và tên export ở "Tác động domain".

## Acceptance criteria
Ngày giờ trong scenario theo UTC trừ khi ghi "giờ VN". "Đợt hợp lệ" = file đợt qua schema 122. Trừ khi ghi khác, đợt có `publish: true` và các tài khoản tạo lúc `2026-12-01T03:00:00Z` (giờ `/reset`).

```gherkin
Scenario: AC-1 Lấy đợt chưa xem: hình dạng JSON, mới nhất trên
  Given harness nạp ba đợt hợp lệ "2026-12-10-a", "2026-12-20-a", "2026-12-20-b", mỗi đợt hai mục tool "app" audience "everyone"
  When admin mặc định gọi GET /api/whats-new
  Then status 200, header Cache-Control "no-store"
  And thân đúng dạng { batches: [{ id, date, entries: [{ tool, audience, kind, text }] }] }, không có khoá "stories", "publish" hay khoá nào khác
  And thứ tự id là "2026-12-20-b", "2026-12-20-a", "2026-12-10-a"; mục trong mỗi đợt giữ thứ tự trong file
  When harness nạp danh sách đợt rỗng
  Then GET /api/whats-new trả { batches: [] }

Scenario: AC-2 Lọc theo quyền tool
  Given một đợt có bốn mục audience "everyone": tool "app", "translator", "worklog-assistant", "translator"
  And một đợt chỉ có mục tool "worklog-assistant"
  And member "mem-t" có translator (không board nào), member "mem-none" không có tool nào
  When từng người gọi GET /api/whats-new
  Then "mem-t" thấy đợt đầu với ba mục ("app", hai mục "translator"), không thấy đợt chỉ có "worklog-assistant"
  And "mem-none" thấy đợt đầu với đúng mục "app", không thấy đợt thứ hai
  And admin thấy cả hai đợt với đủ mọi mục

Scenario: AC-3 Lọc theo đối tượng
  Given một đợt có mục ("app", "admin"), ("translator", "admin"), ("app", "everyone")
  And một đợt chỉ có mục audience "admin"
  When member có translator gọi GET /api/whats-new
  Then member thấy đợt đầu với đúng mục ("app", "everyone"), không thấy đợt thứ hai
  When admin gọi GET /api/whats-new
  Then admin thấy cả hai đợt, đợt đầu đủ ba mục

Scenario: AC-4 Đợt bị bỏ qua không hiện cho ai
  Given đợt "2026-12-15-skip" hợp lệ với publish false (có 2 mục) và đợt "2026-12-16-ok" publish true
  When admin và member lần lượt gọi GET /api/whats-new
  Then không ai nhận "2026-12-15-skip"; cả hai nhận "2026-12-16-ok"
  And PUT /api/whats-new/seen { batchIds: ["2026-12-15-skip"] } trả 200 { ok: true } và không đổi gì

Scenario: AC-5 Tài khoản mới không thấy đợt trước mốc (G3)
  Given đồng hồ "2026-12-29T18:00:00Z" (giờ VN 30/12 01:00) và member "newbie" được tạo lúc đó
  And các đợt hợp lệ "2026-12-29-old", "2026-12-30-same", "2026-12-31-new"
  When "newbie" gọi GET /api/whats-new
  Then nhận "2026-12-31-new" và "2026-12-30-same", không nhận "2026-12-29-old"
  And PUT /api/whats-new/seen { batchIds: ["2026-12-29-old"] } trả 200 và đợt đó vẫn không hiện
  And admin mặc định (tạo 2026-12-01) nhận cả ba
  And kết quả không đổi khi đặt đồng hồ sang ngày khác (không so với hôm nay)

Scenario: AC-6 Đánh dấu đã xem theo tài khoản, áp cho mọi phiên (G2)
  Given hai đợt chưa xem "2026-12-20-a", "2026-12-21-b"; member "mem" có hai phiên A và B (hai trình duyệt); member "other"
  When phiên A gọi PUT /api/whats-new/seen { batchIds: ["2026-12-21-b"] }
  Then status 200, thân { ok: true }, header Cache-Control "no-store"
  And GET /api/whats-new của phiên A và phiên B đều chỉ còn "2026-12-20-a"
  And "other" vẫn nhận cả hai đợt
  When phiên B gọi lại PUT với ["2026-12-21-b", "2026-12-21-b"]
  Then status 200 và kết quả GET không đổi (idempotent, trùng được gộp)

Scenario: AC-7 Chỉ đánh dấu đợt đang hiện với tôi; id khác bị bỏ qua
  Given member "mem-t" có translator; đợt "2026-12-20-t" (mục translator), đợt "2026-12-20-w" (chỉ mục worklog-assistant)
  When "mem-t" gọi PUT /api/whats-new/seen { batchIds: ["2026-12-20-t", "2026-12-20-w", "2026-12-25-khong-co"] }
  Then status 200 { ok: true }; GET không còn "2026-12-20-t"
  When admin cấp thêm worklog-assistant cho "mem-t"
  Then GET của "mem-t" trả "2026-12-20-w" (đợt không thấy được lúc đánh dấu không bị ghi dấu)

Scenario: AC-8 Hợp đồng HTTP: quyền và thân sai
  Given chưa đăng nhập
  Then GET /api/whats-new và PUT /api/whats-new/seen đều 401
  Given member không có tool nào, có một đợt chưa xem với mục tool "app"
  Then GET 200 có đợt đó; PUT với id đó 200 rồi GET trả { batches: [] }
  When PUT /api/whats-new/seen với: thân không phải JSON ; {} ; { batchIds: [] } ; 51 id ; { batchIds: [1] } ;
       { batchIds: ["khong-dung-dang"] } ; { batchIds: ["2026-12-20-a"], userId: 2 } ; thân vượt 8192 byte
  Then mỗi trường hợp 400 { error: "invalid_input" }, không ghi dấu nào
  When PUT không có Content-Type application/json
  Then 415 { error: "unsupported_media_type" }
  And bảng route trong api-route.test.ts có đúng GET /api/whats-new { app, read } và PUT /api/whats-new/seen { app, self, maxBodyBytes }

Scenario: AC-9 File đợt lỗi bị bỏ, các đợt khác vẫn dùng, app chạy tiếp
  Given harness nạp các file: "2026-12-20-ok.json" hợp lệ; "2026-12-21-hong.json" JSON hỏng; "2026-12-22-x.json" hợp lệ nhưng id "2026-12-22-y";
        "2026-12-23-cam.json" có mục chứa từ cấm; "2026-12-24-thua.json" có trường thừa; "ghi-chu.txt"
  When harness trả kết quả nạp
  Then { ok: true, published: 1, skipped: 0, invalid: ["2026-12-21-hong.json", "2026-12-22-x.json", "2026-12-23-cam.json", "2026-12-24-thua.json"] }
  And GET /api/whats-new chỉ có "2026-12-20-ok"; các route khác của app vẫn chạy
  And (unit) bộ dựng dòng log in đúng: một dòng "[whats-new] BATCH_INVALID file=<tên> fields=<đường dẫn trường>" mỗi file lỗi
      (JSON hỏng → fields=invalid_json; không đọc được → fields=unreadable), rồi "[whats-new] LOADED published=1 skipped=0 invalid=4"
  And dòng log không chứa text của mục, từ cấm bị bắt hay giá trị trường nào
  And (unit) thư mục đợt vắng → "[whats-new] LOADED published=0 skipped=0 invalid=0"; thư mục không đọc được → "[whats-new] DIR_UNREADABLE" rồi
      "LOADED published=0 …"; không trường hợp nào ném hay dừng khởi động
  And (unit) nhánh thật đọc đúng một lần lúc lắp ráp từ WHATS_NEW_BATCH_DIR và in các dòng trên qua log của app

Scenario: AC-10 Không lộ "ai đã xem"
  Then (unit) lấy đợt chưa xem và đánh dấu đã xem không ghi dòng log nào
  And (unit) PUT /api/whats-new/seen 2xx không phát chủ đề nào và không revalidate kết nối nào (route-signals)
  And (unit) bảng whats_new_seen chỉ có cột user_id, batch_id; port WhatsNewSeenRepository chỉ nhận một userId (không đọc theo đợt, không liệt kê người)
  And (unit, kiến trúc) ngoài migration và test, chỉ infrastructure/sqlite-whats-new-seen-repository.ts nhắc "whats_new_seen" (không pass rỗng)
  And (e2e) GET /api/whats-new của tài khoản này không chứa thông tin nào về tài khoản khác (thân đúng dạng AC-1 trước và sau khi người khác đánh dấu)
  And harness không có route đọc dấu đã xem

Scenario: AC-11 Đợt biến mất rồi quay lại; dấu của đợt không còn trong danh sách
  Given (unit, application) catalog có đợt X, người dùng U đã đánh dấu X
  When catalog nạp lại không có X (rollback sang bản không có X), U lấy đợt chưa xem
  Then không lỗi, X không có
  When catalog nạp lại có X (deploy lại)
  Then X vẫn không hiện với U (dấu còn); người chưa đánh dấu vẫn thấy X
  And kho dấu trống (DB khôi phục khi rollback sang bản chưa có 125) thì X hiện lại với U (A7, chấp nhận)

Scenario: AC-12 Nhánh fake mặc định không có đợt nào
  Given app fake vừa /reset (kể cả khi apps/app/whats-new của repo có file đợt)
  When admin mặc định gọi GET /api/whats-new
  Then { batches: [] }
  And (unit, nối dây) nhánh fake đọc thư mục đợt giả riêng của process, khác WHATS_NEW_BATCH_DIR; nhánh thật dùng WHATS_NEW_BATCH_DIR
  And (unit) POST /__test__/whats-new/batches với name có "/", "\\" hoặc "..", content quá 64 KiB, hơn 20 file, trường thừa → 400 invalid_body, thư mục giữ nguyên
  And sau /reset bảng dấu đã xem rỗng

Scenario: AC-13 Luật thuần: mốc, lọc, thứ tự (unit)
  Then whatsNewStartDate: "2026-12-29T16:59:59.999Z" → "2026-12-29"; "2026-12-29T17:00:00.000Z" → "2026-12-30"; "2026-12-31T20:00:00.000Z" → "2027-01-01";
       "2028-02-28T17:00:00.000Z" → "2028-02-29"
  And đợt date = mốc hiện; date = mốc trừ 1 ngày không hiện
  And mục ("app", "everyone") thấy với mọi người đọc; ("app", "admin") chỉ admin; tool không thuộc reader.tools không thấy
  And đợt còn 0 mục sau lọc không trả; đợt đã đánh dấu không trả; cùng date sắp id giảm dần
  And whatsNewReaderOf: admin (full) → tools = WHATS_NEW_TOOLS; member granted [translator (projects: [])] → ["app", "translator"];
      member không quyền → ["app"]; không bao giờ chứa "admin"
  And createdAtOf trả null → không có đợt nào, đánh dấu không ghi gì

Scenario: AC-14 Ranh giới kiến trúc và nháp của 125
  Then application/ của whats-new chỉ import domain của nó, port của nó, shared/ports (không infrastructure/, không context khác, không server/)
  And whats-new (kể cả test) vẫn không import tools/, server/, test-harness/, context khác (L18)
  And WhatsNewSeenRepository chỉ SqliteWhatsNewSeenRepository cài, chỉ composition-root.ts dựng
  And docs/features/125-whats-new-unseen/whats-new.json là nháp "không có note" kèm lý do và qua kiểm toàn repo của 122
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e (API) | `e2e/specs/125-whats-new-unseen.spec.ts` |
| AC-2 | e2e (API) | cùng file |
| AC-3 | e2e (API) | cùng file |
| AC-4 | e2e (API) | cùng file |
| AC-5 | e2e (API) + unit biên ngày (AC-13) | cùng file |
| AC-6 | e2e (API) | cùng file |
| AC-7 | e2e (API) + unit `my-whats-new.test.ts` | cùng file |
| AC-8 | e2e (API: 401, member không tool, vài ca 400, 415) + unit `server/whats-new/whats-new-api.test.ts` (mọi ca 400) + `server/api-route.test.ts` (bảng route) | cùng file |
| AC-9 | e2e (API, harness) + unit `application/whats-new-catalog.test.ts`, `application/whats-new-line.test.ts`, `composition-root.whats-new.wiring.test.ts` | cùng file |
| AC-10 | unit `server/push/route-signals.test.ts`, `my-whats-new.test.ts` (không log), `infrastructure/sqlite-whats-new-seen-repository.test.ts`, `architecture.test.ts` + một ca e2e trong AC-6 | — |
| AC-11 | unit `application/my-whats-new.test.ts` (catalog + kho SQLite `:memory:`) | — |
| AC-12 | e2e (một ca: sau `/reset` rỗng) + unit `composition-root.whats-new.wiring.test.ts`, `test-harness/whats-new.test.ts` | cùng file |
| AC-13 | unit `domain/visibility.test.ts`, `server/whats-new/whats-new-api.test.ts` (`whatsNewReaderOf`), `my-whats-new.test.ts` | — |
| AC-14 | unit `architecture.test.ts` (L18 mở rộng) + `scripts/whats-new/whats-new-files.test.ts` (có sẵn) | — |

**E2E mức API:** `e2e/specs/125-whats-new-unseen.spec.ts` gọi route bằng context request mang cookie phiên do harness tạo (mẫu `requestAs` của `114`), nạp đợt bằng `harness.seedWhatsNewBatches`, tài khoản/quyền/đồng hồ bằng `createAccount`/`setAccess`/`setClock` có sẵn. Không mở trang, không chụp UI (modal là 126). Không đụng spec e2e đã khoá.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, thêm dạng draft 125): **Dấu đã xem Có gì mới** (`WhatsNewSeenRepository`, bảng `whats_new_seen`: theo tài khoản, theo đợt, không giờ), **Mốc Có gì mới** (`whatsNewStartDate(createdAt)`: ngày tạo tài khoản theo giờ VN; đợt có `date` trước mốc không hiện), **Đợt chưa xem** (`GetMyUnseenWhatsNew`: đợt phát hành, không trước mốc, còn mục thấy được, chưa đánh dấu), **Người đọc Có gì mới** (`WhatsNewReader { userId, isAdmin, tools }`).
- Aggregate / invariant / event: không aggregate, không event. Invariant: một dấu mỗi (tài khoản, đợt), đánh dấu chỉ tiến (không có "bỏ đã xem"); chỉ ghi dấu cho đợt đang hiện với người đó; route/log không lộ dấu của người khác.
- Port mới: `WhatsNewBatchSource` (đọc đợt; adapter = bộ đọc 122), `WhatsNewSeenRepository` (adapter SQLite), `AccountCreatedAtReader` (adapter ở composition root bọc `UserAccountRepository.findById`; context không import Identity).
- ADR: **bổ sung ADR-0059**, mục mới "Quyết định (125)" (Proposed) thay mục "Để 125 bổ sung". Lý do không viết ADR mới: ADR-0059 đã được viết để 125 hoàn thiện (mục "Để 125 bổ sung", epic mục 10 "ADR cần viết" 1: "viết ở 122, bổ sung ở 125"); tiền lệ bổ sung ADR theo story (ADR-0052 "Bổ sung 115", ADR-0044 "Ghi nhận khi triển khai (091)").
- Docs domain đã sửa ở bước phân tích: `docs/architecture/adr/0059-whats-new-format.md`, `docs/domain/ubiquitous-language.md` (thuật ngữ draft), `docs/domain/bounded-contexts/whats-new.md` (mục 125 draft).

## UI (nếu có)
Không có (modal là 126).

## Ngoài phạm vi
- Modal, gọi route từ web, hiện lại ở tab khác (126); báo bản mới cho tab cũ (129).
- Agent gom đợt (124), bước `/bugfix`/`/campaign` (127), kiểm G4 (128). 125 không tạo file đợt thật nào trong `apps/app/whats-new/`.
- Trang lịch sử, SSE/chủ đề đẩy cho "Có gì mới", đo sử dụng, màn/route/log "ai đã xem", tuỳ chọn tắt (GATE 1).
- "Bỏ đã xem", đánh dấu theo từng mục, hiện lại đợt đã sửa câu chữ.
- So mốc theo "lúc app thấy đợt lần đầu" (epic mục 10: chỉ khi owner thấy người mới hay lỡ đợt).
- Đọc lại thư mục đợt khi đang chạy.

## Câu hỏi mở
Chiến dịch release-notes uỷ quyền toàn bộ cho orchestrator; mỗi câu có **khuyến nghị** để chấp nhận. Không câu nào chặn.
- [ ] 1. Tách 125 thành "đọc + lọc + lấy" và "dấu đã xem"? **Khuyến nghị: không tách** (~1 ngày; nửa đầu không dùng được một mình vì 126 cần "đóng = đã xem"; tách thêm một vòng spec/e2e/review). Đường cắt nếu phình: dừng sau bước 5 của kế hoạch (đã có GET + catalog + log), dời bảng/PUT/harness phần đánh dấu sang 125b; AC-6, AC-7, AC-10 (phần PUT), AC-11 đi theo 125b.
- [ ] 2. Mốc lấy từ `created_at` qua port (không event + bảng mốc như ADR-0048)? **Khuyến nghị: đúng vậy** (mọi tài khoản đã có `created_at`; không migration gieo dữ liệu; tài khoản có sẵn tự thấy đợt đầu).
- [ ] 3. Múi giờ và biên của mốc: ngày lịch giờ VN (UTC+7 cố định) của `created_at`, đợt cùng ngày với mốc **vẫn hiện** (`date ≥ mốc`)? **Khuyến nghị: nhận** (team ở VN, ngày đợt do agent gom ghi theo ngày máy dev; thấy thừa một đợt vô hại hơn lỡ). Phương án khác: so theo ngày UTC (lệch 7 giờ ở biên), hoặc `date > mốc` (người tạo tài khoản cùng ngày gom lỡ đợt).
- [ ] 4. Hai route `GET /api/whats-new` (`read`) + `PUT /api/whats-new/seen` (`self`, thân `{ batchIds }`) thay cho câu chữ "route self lấy và đánh dấu"? **Khuyến nghị: nhận** (`self` không được là `GET`; gửi id tránh đánh dấu đợt mới xuất hiện sau deploy mà tab cũ chưa thấy).
- [ ] 5. Id không tồn tại/không thấy được trong `batchIds` → bỏ qua, vẫn `200` (không `404`/`400`)? **Khuyến nghị: nhận** (tab cũ sau deploy/rollback; danh sách đợt vốn công khai trong repo).
- [ ] 6. Đợt mà sau lọc không còn mục nào: không trả, không đánh dấu được, hiện sau nếu được cấp thêm tool? **Khuyến nghị: nhận** (như ADR-0048 "board được cấp sau").
- [ ] 7. `PUT /api/whats-new/seen` không phát tín hiệu đẩy nào (khác mọi route ghi `app` khác)? **Khuyến nghị: nhận** (không ai khác cần biết; tránh kênh phụ thời gian "ai vừa xem" trên tab admin; GATE 1 không SSE cho "Có gì mới").
- [ ] 8. Bảng dấu đã xem không có cột thời gian? **Khuyến nghị: nhận** (không hành vi nào cần; bớt dữ liệu theo người, epic mục 7 điểm 5).
- [ ] 9. Nhánh fake: thư mục đợt giả trên đĩa (thư mục tạm của process) + route harness ghi file rồi gọi lại `load()`, thay vì nguồn đợt trong bộ nhớ? **Khuyến nghị: thư mục tạm** (chạy đúng bộ đọc thật của 122, kể cả `id` = tên file và bỏ file không phải `.json`; mặc định rỗng nên đợt thật của repo không bao giờ lọt vào e2e).
- [ ] 10. E2E mức API (không UI) cho 125? **Khuyến nghị: có** (tiền lệ 114 AC-8, 030 AC-20; khoá hợp đồng 126 dùng và G2/G3 sớm; 126 khoá UI).
- [ ] 11. Dòng log khởi động chỉ in tên file + đường dẫn trường của file lỗi, kèm một dòng tổng luôn in? **Khuyến nghị: nhận** (owner tìm được file lỗi; không nội dung; file vốn đã bị `pnpm verify` chặn nên hiếm).
- [ ] 12. Nháp của 125: "không có note"? **Khuyến nghị: có** (story nền; người dùng chưa thấy gì tới 126; epic mục 10 "Ràng buộc thứ tự").

## Kế hoạch implement
(Implementer làm theo thứ tự, mỗi bước một commit `feat(whats-new): … (125)`; `pnpm typecheck` + `pnpm test` xanh sau mỗi bước.)
1. **Domain: mốc + lọc + thứ tự (AC-13):** `contexts/whats-new/domain/visibility.ts` (`whatsNewStartDate` UTC+7, `WhatsNewReader`, `visibleEntries`, `unseenBatchesFor(batches, reader, startDate, seen)`, sắp "mới nhất trên") + test.
2. **Application: catalog + log (AC-9 phần unit, AC-11 phần catalog):** port `WhatsNewBatchSource`; `WhatsNewCatalog.load()` → `WhatsNewLoadReport` (giữ đợt phát hành đã sắp, đếm bỏ qua/lỗi, đường dẫn trường); `whats-new-line.ts` (dòng `[whats-new]`) + test.
3. **Application: đợt chưa xem + đánh dấu (AC-7, AC-10 không log, AC-11, AC-13 phần `null`):** port `WhatsNewSeenRepository`, `AccountCreatedAtReader`; `GetMyUnseenWhatsNew`, `MarkWhatsNewSeen` (chỉ ghi đợt đang hiện, `UnitOfWork.run`, idempotent) + test (kho SQLite `:memory:` từ bước 4 hoặc fake port; nếu dùng SQLite thì gộp bước 4 lên trước).
4. **Infrastructure: migration + kho (AC-10 phần bảng):** `0040-whats-new-seen.sql` (số kế tiếp lúc implement); `SqliteWhatsNewSeenRepository` + test trên `:memory:` (`INSERT OR IGNORE`, chỉ theo một user).
5. **Lắp ráp + đọc lúc khởi động (AC-9 nối dây, AC-12 nối dây):** `composition-root.ts`: nhánh thật nguồn = `WHATS_NEW_BATCH_DIR`, `load()` lúc `buildDeps`, in dòng `[whats-new]` qua `log`; nhánh fake thư mục tạm rỗng; adapter `AccountCreatedAtReader` bọc `accounts.findById`; `Deps.whatsNew`; `composition-root.whats-new.wiring.test.ts`. *(Đường cắt Câu hỏi mở 1 nằm sau bước 6 phần GET.)*
6. **HTTP (AC-1..AC-8 phía server, AC-10 tín hiệu):** `server/whats-new/whats-new-api.ts` (`registerWhatsNewApi`, `whatsNewReaderOf`, zod strict, `no-store`, `maxBodyBytes`); một dòng ở `server/app.ts`; bảng `api-route.test.ts`; route im lặng ở `route-signals.ts` + test.
7. **Harness (AC-9, AC-12):** `test-harness/whats-new.ts` (`POST /__test__/whats-new/batches`, `reset`), mount ở `test-harness/routes.ts`, `/reset` gọi; fixture `seedWhatsNewBatches` ở `e2e/support/harness.ts` nếu bước 3 Khoá hành vi chưa thêm; test route harness. Chạy `e2e/specs/125-whats-new-unseen.spec.ts` tới xanh.
8. **Kiến trúc + docs (AC-14):** L18 mở rộng (application, kho chỉ composition root dựng, chỉ adapter nhắc `whats_new_seen`); `docs/features/125-whats-new-unseen/whats-new.json` (`noNote`); ADR-0059 phần 125 → Accepted + "Ghi nhận khi triển khai (125)"; `apps/app/src/CLAUDE.md` (bản đồ: `contexts/whats-new/application/`, `server/whats-new/`, `test-harness/whats-new.ts`, dòng log `[whats-new]`), `docs/architecture/testing-harness.md` (dòng route harness), `docs/operations/README.md` (tiền lệ `[whats-new]`), `docs/domain/bounded-contexts/whats-new.md`, `ubiquitous-language.md`, `context-map.md` bỏ chữ draft. Roadmap ✅ do orchestrator.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-22 | analyst: spec draft, 14 AC (không UI; e2e mức API `e2e/specs/125-whats-new-unseen.spec.ts` cho AC-1..AC-9, AC-12, còn lại unit), 12 câu hỏi mở kèm khuyến nghị (không câu nào chặn; khuyến nghị không tách story); đã kiểm đường dẫn đọc lúc chạy (launcher chạy TS tại chỗ trong cây release); ADR-0059 thêm mục "Quyết định (125)" (Proposed); thuật ngữ draft vào `ubiquitous-language.md`, mục 125 draft vào `bounded-contexts/whats-new.md` |
| GATE 1 | 2026-12-22 | orchestrator duyệt theo quyền uỷ toàn bộ của campaign release-notes: nhận cả 12 khuyến nghị ở "Câu hỏi mở" (không tách story; đường cắt dự phòng sau phần GET) |
| 3 Khoá hành vi | 2026-12-22 | e2e-writer (subagent general-purpose đọc `.claude/agents/e2e-writer.md`): `e2e/specs/125-whats-new-unseen.spec.ts` 10 test mức API (AC-1..AC-9, AC-12) + fixture `seedWhatsNewBatches`, `whatsNewBatchFile` trong `e2e/support/harness.ts`. Máy không có trình duyệt Playwright: e2e không chạy tại máy; đã xác nhận bằng curl trên app fake rằng hai route và `/__test__/whats-new/batches` đều 404 (đỏ vì thiếu tính năng). GATE 3 duyệt theo quyền uỷ campaign; `pnpm e2e:lock` |
| 4 Implement | 2026-12-22 | implementer (subagent general-purpose đọc `.claude/agents/implementer.md`), hai lượt: bước 1–4 (34ed5db, 6e5fd75, 4e22d92, 3128c4b), bước 5–8 (fb23b24, 20e3b4b, 0947904, 45a43d4). Migration 0040 (main dừng ở 0039, không PR khác mở). Lệch nhỏ ghi ở ADR-0059 "Ghi nhận khi triển khai (125)". Đi lại 10 test e2e bằng request HTTP trên app fake: khớp cả 10 |
| 5 Verify | 2026-12-22 | orchestrator tại máy: `pnpm typecheck` xanh, `pnpm test` 516 file / 7583 qua / 1 skip, `pnpm e2e:lock:check` OK. E2E thật chạy ở CI (máy không có trình duyệt Playwright) |
| 6 Review | 2026-12-22 | reviewer (subagent general-purpose đọc `.claude/agents/reviewer.md`): APPROVE, không must-fix. Should-fix 1 (thiếu nháp) xử lý ở 6b; should-fix 2 (route im lặng dựa chuỗi viết tay ở hai nơi) sửa: `WHATS_NEW_SEEN_PATH` export từ `whats-new-api.ts`, `route-signals.ts` và test dùng chung; nit tên file trong log: thêm `\p{Cf}`; nit mã trơn khác `invalid_json` gán `unreadable`: để lại (bộ đọc 122 hiện chỉ có một mã trơn khác) |
| 6b Có gì mới | 2026-12-22 | không có note. Gọi bằng dự phòng: `whats-new-writer` vẫn chưa đăng ký theo tên trong phiên này → subagent general-purpose đọc file agent, chế độ `soạn`. `whats-new-files.test.ts` xanh tại máy |
| 7 Đóng | 2026-12-22 | roadmap ✅; chung PR #40 của campaign (mục "Có gì mới" của mô tả PR thêm dòng 125) |
