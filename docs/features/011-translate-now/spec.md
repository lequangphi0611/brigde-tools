# 011 — Dịch ngay

- Trạng thái: draft
- Context: Translation (phần phía app: use case Dịch ngay, `JobItem.reason = requested`, quy tắc issue đóng của `TranslationWorker`, ADR-0012); đọc Tracking qua port `IssueContentReader` (ACL có sẵn); read model `IssuePageQuery` (ADR-0013); HTTP `POST` đầu tiên của `/api/*` (`{ tool, access: "write" }`, ADR-0017); web `tools/translator/features/issue-reader`
- Cần UI: có

> **Nguồn:** dòng 011 của `docs/product/roadmap.md` (M2, kéo từ M3 ở GATE 1 của 008 ngày 2026-12-01): "Dịch ngay" cho issue chưa có bản dịch (issue cũ, issue đang unlisten, issue đã đóng theo quy tắc close của 005b). Lý do kéo lên: title/body/comment cũ được 005b lưu im lặng nên trang issue hiện "Chưa dịch" mãi (008 phản biện 5, Câu 6). Phụ thuộc 008 (xong) và R1 (xong: TanStack Query + `createApiRouter`).
>
> **GATE 1 (2026-12-02):** user chọn phương án (b): 011 chỉ dịch nội dung **đã có trong DB**, không gọi `gh`. Phần "issue chỉ có mốc" (lấy chi tiết theo yêu cầu) chuyển sang story mới **023 "Backlog: xem toàn bộ issue trên board"** (M3). Các câu hỏi mở đã đóng theo khuyến nghị, không AC nào đổi.

## User story
Là người dùng đọc board tiếng Nhật qua trang issue, tôi muốn bấm một nút để đưa mọi nội dung chưa có bản dịch của issue (title, body, comment cũ được lưu im lặng, bản dịch đã cũ mà không còn job, nội dung dịch lỗi hẳn) vào hàng đợi dịch, kể cả khi issue đã đóng, để đọc được cả issue bằng tiếng Việt mà không phải chờ issue thay đổi trên GitHub.

## Phản biện story (analyst)
Đã kiểm trong code (2026-12-02):

1. **Issue chỉ có mốc không có gì để dịch, và người dùng không tới được trang của nó.** `PollCycle` lưu issue ở lần lấy mốc bằng `markOnly` (`poll-cycle.ts` dòng ~147): `contentsLoaded: false`, `repo`/`number`/`url` = null, không có hàng `content`. Issue vào board khi đã đóng (`store_closed`) cũng đi qua `markOnly`. Muốn dịch các issue này phải gọi `GitHubGateway.fetchIssueDetails` trước, kéo theo: trạng thái "đang lấy nội dung", lỗi `gh` (9 mã `GitHubFailure`), `missing`, tranh chấp với `PollCycle` khi ghi mốc/nội dung, và harness phải giả lỗi/giữ lần gọi `gh`. Cỡ lên M hoặc hơn.
   Quan trọng hơn: **không có đường nào trên UI dẫn tới trang của issue chỉ có mốc.** Danh sách ở `/` chỉ lấy issue `contentsLoaded = true` (`TrackingRepository.listRecentIssues`), và e2e đã khoá **008 AC-19** khẳng định issue chỉ có mốc *không* có trong danh sách. Toast chỉ có cho issue mới (đã tải nội dung). Issue chỉ có mốc lại không có title hay `repo#number` để hiện trên danh sách. Muốn chọn được chúng phải có tính năng khác (vd. dán URL issue GitHub → tra node id → lấy chi tiết → dịch), tức một story riêng.
   Ca chính mà 008 phản biện 5 nêu (issue cũ có comment mới → toast/danh sách mở trang, title/body vẫn tiếng Nhật) là issue **đã tải nội dung**: lần `refresh` đầu tiên lưu im lặng title/body/comment cũ (`diffContents`, `contentsLoaded = false` → không `edited`, comment cũ không mới). Ca này không cần `gh`.
   → **Chốt (b)** (GATE 1, Câu 1): 011 = Dịch ngay cho nội dung đã có (cỡ S, sát M); lấy chi tiết theo yêu cầu cho issue chỉ có mốc + cách thấy các issue đó chuyển sang 023 (Backlog).
2. **Issue đã đóng: poller có lấy nội dung không?** Không, khi đang đóng. `trackingDecision` trả `store_closed` (chưa biết → `markOnly`, không nội dung) hoặc `skip_closed` (đã biết → chỉ tiến mốc, giữ nội dung cũ, không lấy chi tiết). Vậy issue đóng có hai dạng: (i) đã tải nội dung trước khi đóng → có nội dung, **có thể thiếu comment phát sinh sau khi đóng**; (ii) vào board khi đã đóng → chỉ có mốc (thuộc điểm 1). Ngoài ra **worker bỏ job khi issue đang đóng** (`TranslationWorker.process`: `view.closed` → `drop`, `[translate] SKIP reason=closed`), nên nội dung của job bị bỏ hiện "Chưa dịch" hoặc "Bản dịch cũ" không có job. Dịch ngay cho issue đóng **bắt buộc** đổi quy tắc này: mục do người dùng yêu cầu vẫn được dịch dù issue đóng (AC-3, AC-12). 011 dịch nội dung đang có trong DB của dạng (i), không lấy lại từ GitHub (Câu 5).
3. **"Issue đang unlisten" chưa tồn tại.** Cờ unlisten issue thuộc 006b (chưa làm; roadmap: 006b kéo phần tối thiểu của 019). → Bỏ khỏi phạm vi 011. Khi 006b thêm unlisten, Dịch ngay cho issue unlisten dùng đúng cơ chế của 011 (mục `requested` không bị quy tắc bỏ qua, như issue đóng); 006b ghi một AC cho ca đó (Câu 2).
4. **Gộp "Dịch lại" cho nội dung "Dịch lỗi" vào cùng nút: chi phí thấp, đề xuất làm.** Nội dung của job `failed` là "chưa có bản dịch hiện hành, không có job đang chạy/chờ" — cùng bộ lọc với nội dung lưu im lặng. `applyChange` đã mở lại job `failed` (`queued`, `attempts = 0`). Kèm theo, 011 vá luôn **ca mất dấu `input_too_large`** (008 phản biện 6, 006 AC-16): mục quá dài bị bỏ khi job mở lại hiện "Chưa dịch" → nút hiện → bấm thì dịch lại (nếu vẫn quá dài thì nhãn "Dịch lỗi (nội dung quá dài)" quay lại, người dùng thấy đúng lý do). Nhãn "Dịch lỗi … thử lại lúc …" (`retrying`, job còn `queued`) **không** tính: job đó sẽ tự chạy (Câu 3).
5. **Nút theo issue, không theo từng khối.** Hàng đợi gộp theo issue (một job = một issue, ADR-0012), mỗi lần gọi `claude -p` mang cả issue. Nút từng khối chỉ tạo thêm lựa chọn mà không rẻ hơn (vẫn một job). Đề xuất một nút ở đầu trang, dịch **mọi** nội dung cần dịch của issue (Câu 6).
6. **Không toast cho kết quả Dịch ngay — cần một `reason` mới, kéo theo migration.** 007 phản biện 8: 011 không được phát `TranslationReady` mang `new_issue`. Nội dung lưu im lặng chưa có job nên chưa có `reason` nào; `ContentChangeReason` (`new_issue`/`new_comment`/`edited`) là "vì sao nội dung đổi", không đúng nghĩa "người dùng yêu cầu". Đề xuất thêm `reason = requested` cho `JobItem` (không thêm vào `ContentChangeReason` của Tracking): `toastDecision` bỏ qua (chỉ báo `new_issue`), worker dùng nó để biết mục nào được dịch dù issue đóng. Bảng `job_content` có `CHECK (reason IN ('new_issue','new_comment','edited'))` (`0004-translation-job.sql`) → SQLite không sửa được CHECK, phải **dựng lại bảng** trong migration `0007` (tạo bảng mới, chép dữ liệu, xoá, đổi tên). Ca biên: job `failed` của **issue mới** (mục `new_issue`, toast chưa từng gửi vì dịch lỗi hẳn) được bấm Dịch lại → nếu giữ `new_issue` thì toast sẽ bắn sau khi dịch xong. Đề xuất: mục người dùng chọn **luôn** mang `requested` (ghi đè `reason` cũ), không toast (Câu 7).
7. **Ưu tiên.** `jobPriority` hiện 1 (có mục mới) / 0 (chỉ `edited`); 014 định thêm mức "liên quan tới tôi". Người dùng vừa bấm và đang chờ trên trang, nên đề xuất mức **2** cho job có mục `requested` (lấy trước job của issue mới/comment mới). Trade-off: một lần gọi ~100–450s chen trước có thể làm toast issue mới đến chậm tương ứng; không cắt ngang job đang chạy. 014 xếp lại thang khi thêm "liên quan tới tôi" (Câu 8).
8. **Idempotent và tranh chấp.** Bấm nhiều lần, hai tab, hoặc bấm đúng lúc poll vừa tạo job: use case chọn nội dung và ghi job trong **một** `UnitOfWork.run` (đồng bộ, `BEGIN IMMEDIATE`), bỏ nội dung đã có trong job `queued`/`running` → lần bấm sau không thêm gì (`queued: 0`), không trùng mục. Issue đang có job `running`: nội dung khác được đưa vào job `queued` thứ hai (invariant cho phép một `running` + một `queued`). Không cần khoá trong bộ nhớ vì không có bước `await` (khác phương án a).
9. **Mỗi lần gọi dài hơn.** Issue cũ có nhiều comment → một job lớn: đo thật 154s/1024 ký tự; adapter chia lô theo `maxInputChars` và gọi con **tuần tự**, một lần gọi con lỗi → cả job lỗi (không có kết quả một phần). Một comment đơn lẻ vượt `maxInputChars` (mặc định 30 000 ký tự sau khi che code block) làm **cả issue** lỗi `input_too_large`. Hiếm (log thường nằm trong code block, bị che), chấp nhận ở 011; người dùng tăng `maxInputChars` rồi Dịch lại. Tách mục quá dài khỏi job để sau (ngoài phạm vi).
10. **Câu cố định của 008 đã khoá.** "Sẽ dịch lại khi nội dung trên GitHub thay đổi." (job `failed`, 008 AC-9), "Nội dung này chưa được dịch." (AC-11), "App không tự dịch và không báo nội dung mới của issue đã đóng." (AC-12) vẫn đúng ("tự") và e2e 008 kiểm bằng `toContainText`. 011 **giữ nguyên** các câu này, chỉ thêm nút và (nếu designer muốn) câu phụ. Đổi câu = sửa e2e đã khoá, cần user đồng ý và re-lock (Câu 9). Kiểm thêm: nút mới không được tên "Thử lại" (008 AC-18 lấy nút "Thử lại" trong `issue-load-error`), "Song song", "Chỉ tiếng Việt", "Xem bản gốc" (AC-26/27 tìm nút theo tên); không dùng testid `content-status` (AC-1 đếm bằng 0). Không e2e đã khoá nào phải sửa.
11. **Hướng bổ sung "khi issue cũ có comment mới thì kèm title/body chưa dịch vào cùng job" (orchestrator đề xuất).** Rẻ về code (cùng bộ lọc với Dịch ngay, thêm trong handler `ContentChanged` `new_comment`), sửa luôn ca toast comment mới (014) có title tiếng Nhật. Trade-off: mỗi job comment mới dài thêm; body cũ 1000 ký tự ≈ +150s/job, với 2 job song song ≈ 47 lần gọi/giờ thì hàng đợi chậm thấy rõ khi nhiều issue cũ cùng có comment. → **Chốt: dời sang 014** (GATE 1, Câu 4); 011 không có AC cho việc này. Không tự dịch mọi issue cũ ở ưu tiên thấp (board vài trăm issue chiếm hàng đợi hàng giờ).
12. **Quyền.** Route ghi đầu tiên: `POST /api/issues/:id/translate-now`, khai báo `{ tool: "translator", access: "write" }` qua `createApiRouter`; `GET` không đổi dữ liệu. Chưa có auth nên chưa có `<Can>` ở web (chưa có component này); khi có auth, viewer chỉ xem không thấy nút và server từ chối (ADR-0017). Kiểm `Host` của ADR-0014 vẫn áp dụng. **CSRF:** server chỉ bind `127.0.0.1` và kiểm `Host`; một trang web lạ vẫn có thể gửi `POST` dạng form tới `http://localhost:4317/...` (Host hợp lệ). Hậu quả tối đa: tốn một lần gọi `claude -p` cho issue đã có trong DB, không lộ dữ liệu (không đọc được response). Đề xuất 011 yêu cầu `Content-Type: application/json` (form HTML không gửi được kiểu này mà không preflight CORS, và server không trả header CORS) → chặn rẻ; chống CSRF đầy đủ để khi có auth (ADR-0017 "Để mở") (Câu 10).
13. **Harness: không cần năng lực mới.** Đủ với `seedIssues` (kể cả `state`), `runPoll`, `runTranslation`, `failTranslations`, `holdTranslations`/`startTranslation`/`releaseTranslations`, `toasts`. Chế độ fake không chạy vòng lặp worker, nên sau khi bấm, nội dung đứng ở "Đang chờ dịch" tới khi test gọi `runTranslation()` (tất định). Lỗi gửi yêu cầu giả bằng `page.route` như 008 AC-18. Nhánh thật: sau khi use case commit, route gọi `translationWorker.nudge()` (giống sau mỗi chu kỳ poll, 006c) để không phải chờ timer 60s.

## Phạm vi
- **Có:**
  - Hàm domain thuần chọn **nội dung cần dịch ngay** của một issue (`translateNowSelection`): nội dung có chữ (không rỗng/chỉ khoảng trắng), chưa có bản dịch hiện hành (không có hoặc `stale`), và không nằm trong job `queued`/`running` của issue; nội dung trong job `failed` thì tính.
  - `JobItem.reason` thêm `requested`; migration `0007` dựng lại `job_content`; `jobPriority` = 2 khi có mục `requested`; mục do Dịch ngay chọn luôn mang `requested`.
  - Use case `TranslateNow` (Translation phía app): trong một `UnitOfWork`, đọc mọi nội dung của issue qua `IssueContentReader`, bản dịch + job qua `TranslationJobRepository`, chọn, rồi tạo/gộp/mở lại job. Trả số nội dung đã đưa vào hàng đợi.
  - `TranslationWorker`: issue đang đóng → giữ lại mục `requested`, bỏ mục khác; không còn mục → bỏ job như cũ. `TranslationReady` mang `reason = requested` → `toastDecision` trả `null`.
  - API `POST /api/issues/:id/translate-now` (`access: "write"`, bắt buộc `Content-Type: application/json`, body `{}`), nudge worker ở nhánh thật. `GET /api/issues/:id` thêm trường `translateNow: { count }` (số nội dung cần dịch ngay; 0 khi issue chỉ có mốc).
  - UI trang issue: nút Dịch ngay khi `translateNow.count > 0` (kể cả issue đã đóng); đang gửi; lỗi gửi; sau khi gửi thì làm mới dữ liệu (TanStack Query `invalidateQueries`), các khối chuyển "Đang chờ dịch", nút ẩn.
- **Không:** xem "Ngoài phạm vi".

## Thiết kế

### Nội dung cần dịch ngay (`translateNowSelection`, logic thuần, `contexts/translation/domain/`)
Đầu vào: các nội dung của issue `{ contentId, hash, text }`, `ContentTranslation` của issue, các `TranslationJob` của issue. Đầu ra: danh sách `contentId` theo thứ tự đầu vào.

Một nội dung được chọn khi **cả ba**:
1. `text.trim() !== ""` (nội dung rỗng không bao giờ được gửi dịch, giống `CachingTranslator`; 008 hiện "Không có mô tả."/"Không có nội dung." không nhãn).
2. Không có `ContentTranslation`, hoặc `sourceHash ≠ hash` (bản dịch cũ).
3. Không nằm trong job `queued` (kể cả `queued` có `lastError` = "thử lại lúc …") hoặc `running` của issue.

Nội dung nằm trong job `failed` thỏa (3) → được chọn. Dùng chung cho read model (`translateNow.count`) và use case, nên nút hiện ⇔ bấm thì có việc (trừ khi trạng thái đổi giữa hai lần, xem AC-7).

| Trạng thái 008 của nội dung | Được chọn? |
|---|---|
| "Chưa dịch" (`untranslated`) | có |
| "Bản dịch cũ", không có job | có |
| "Dịch lỗi (…)" (`failed`), có hoặc không có bản dịch cũ | có |
| "Đang chờ dịch" / "Đang dịch" / "Dịch lỗi (…), thử lại lúc …" | không |
| Đã dịch, hiện hành | không |
| Rỗng | không |

### Job và `reason`
- `JobItemReason = ContentChangeReason | "requested"` (kiểu của Translation phía app; `ContentChangeReason` của Tracking không đổi). `TranslationReady.contents[].reason` dùng `JobItemReason` (kiểu ở `shared/events/translation-events.ts`).
- Gộp mục do Dịch ngay: mục được chọn ghi `reason = requested`, **ghi đè** `reason` cũ của cùng `contentId` trong job `failed` được mở lại (Câu 7: chấp nhận mất toast "Issue mới" khi Dịch lại job lỗi của issue mới). Mục chưa chọn của job `failed` giữ nguyên `reason`. Gộp do `ContentChanged` sau đó vẫn theo "mạnh hơn thắng", thứ tự đề xuất `new_issue` > `new_comment` > `requested` > `edited` (comment mới của issue cùng lúc được yêu cầu vẫn được 014 báo).
- `jobPriority`: 2 nếu có mục `requested`; 1 nếu có `new_issue`/`new_comment`; 0 nếu chỉ `edited` (Câu 8).
- Job `failed` `input_too_large` được mở lại bằng Dịch ngay: các mục của nó được chọn lại theo bảng trên (khác `applyChange` của `ContentChanged`, vốn bỏ mục cũ).
- Worker, issue đang đóng: `items = items.filter(reason === "requested")`; rỗng → `drop` + `[translate] SKIP reason=closed` như cũ; còn → `keepItems` rồi dịch tiếp.

### Migration `0007-job-content-requested.sql`
Dựng lại `job_content` với `CHECK (reason IN ('new_issue','new_comment','edited','requested'))`, giữ khoá chính, `REFERENCES job (id) ON DELETE CASCADE`, chép toàn bộ hàng. Chạy trong transaction của bộ chạy migration với `foreign_keys = ON` (bảng con, không bảng nào tham chiếu tới `job_content`). Cần kiểm chứng: unit test migration trên DB có sẵn hàng `job` + `job_content` (xem "Cần kiểm chứng").

### API
```jsonc
// POST /api/issues/:id/translate-now   { tool: "translator", access: "write" }
// Header bắt buộc: Content-Type: application/json; body: {}
// 200
{ "queued": 3 }          // số nội dung vừa đưa vào hàng đợi; 0 = không còn gì cần dịch (bấm lại, poll vừa tạo job, issue chỉ có mốc)
// 404 { "error": "issue_not_found" }
// 415 { "error": "unsupported_media_type" }   // thiếu/sai Content-Type
```
- Không có `409` cho issue chỉ có mốc: trả `{ queued: 0 }` (UI không hiện nút ở trạng thái này).
- `GET /api/issues/:id` thêm `"translateNow": { "count": 3 }` ở gốc (cạnh `issue`, `contents`). Không đổi trường cũ.
- Nhánh thật: `queued > 0` thì gọi `translationWorker.nudge()` sau commit.

### Harness
Không thêm endpoint. E2E dùng các năng lực có sẵn (`docs/architecture/testing-harness.md`). Lỗi gửi yêu cầu: `page.route("**/api/issues/*/translate-now", r => r.abort())`.

Lưu ý cho e2e-writer: tạo "nội dung lưu im lặng" theo mẫu 008 AC-11 (BASELINE với B có comment cũ C0 → B có comment mới C2, `updatedAt` muộn hơn → `runPoll` → `runTranslation`). Tạo "job bị bỏ vì đóng": issue mới A (job `queued`) → `seedIssues` A `state: "CLOSED"`, `updatedAt` muộn hơn → `runPoll` → `runTranslation` (báo cáo `skipped: 1`). `FakeTranslator` trả `"[vi] " + text`.

## Acceptance criteria
Dữ liệu chung như 008 (đồng hồ fake `2026-12-01T03:00:00Z`, trình duyệt `Asia/Ho_Chi_Minh` + `page.clock.setFixedTime`, chế độ Song song). "Issue cũ B" = sau `reset`, `seedIssues([B])` với B: title `古い課題`, body `古い説明`, comment cũ `C0` (`古いコメント`) → `runPoll()` (BASELINE) → `seedIssues([B'])` với B' thêm comment `C2` (`新しいコメント`, `createdAt` sau mốc), `updatedAt` muộn hơn → `runPoll()` → `runTranslation()`. Kết quả: title, body, C0 "Chưa dịch"; C2 đã dịch (đúng như 008 AC-11). Copy của nút và các thông báo là **tạm**, chốt ở GATE 2 (mục UI); testid là hợp đồng.

```gherkin
Scenario: AC-1 Dịch ngay nội dung cũ của issue có comment mới
  Given issue cũ B
  When tôi mở trang của B
  Then có nút "Dịch ngay" (data-testid "translate-now")
  When tôi bấm "Dịch ngay"
  Then trong vòng 10 giây, không tải lại trang, title, body và C0 có nhãn "Đang chờ dịch" (data-status "queued"), C2 vẫn hiện bản Việt không nhãn
  And không còn nút "translate-now"
  When runTranslation
  Then trong vòng 10 giây, h1 là "[vi] 古い課題" (issue-title-vi), body và C0 hiện bản Việt "[vi] …", không khối nào có nhãn trạng thái
  And harness.toasts() rỗng
  When tôi mở "/"
  Then dòng của B hiện "[vi] 古い課題"

Scenario: AC-2 Không có gì cần dịch thì không có nút
  Given issue mới A (như 008) đã được dịch
  When tôi mở trang của A
  Then không có "translate-now"
  Given issue mới A' chưa chạy runTranslation (mọi khối "Đang chờ dịch")
  When tôi mở trang của A'
  Then không có "translate-now"
  Given issue mới A'' có body "" và một comment "   ", title đã dịch (runTranslation)
  When tôi mở trang của A''
  Then không có "translate-now" (nội dung rỗng không tính)

Scenario: AC-3 Dịch ngay issue đã đóng
  Given issue mới A, chưa dịch
  And seedIssues với A state "CLOSED" và updatedAt muộn hơn, rồi runPoll, rồi runTranslation (job bị bỏ vì issue đóng)
  When tôi mở trang của A
  Then hộp "issue-closed" vẫn có câu "Issue này đã đóng. App không tự dịch và không báo nội dung mới của issue đã đóng."
  And title, body, C1 có nhãn "Chưa dịch", và có nút "translate-now"
  When tôi bấm "Dịch ngay" rồi runTranslation
  Then trong vòng 10 giây, title, body, C1 hiện bản Việt, không nhãn, hộp "issue-closed" vẫn hiện
  And harness.toasts() rỗng

Scenario: AC-4 Dịch lại nội dung dịch lỗi
  Given issue mới A
  And failTranslations(3, "process_failed"); runTranslation; đặt đồng hồ qua nextAttemptAt và runTranslation cho tới khi job "failed" (RetryPolicy fake: 3 lần)
  When tôi mở trang của A
  Then các khối có nhãn "Dịch lỗi (Claude CLI lỗi)" (data-status "failed") và có nút "translate-now"
  When tôi bấm "Dịch ngay"
  Then trong vòng 10 giây các khối có nhãn "Đang chờ dịch"
  When runTranslation
  Then các khối hiện bản Việt, không nhãn
  And harness.toasts() rỗng (Câu 7: kết quả Dịch lại không toast, kể cả issue mới)

Scenario: AC-5 Nội dung quá dài bị mất dấu lỗi thì Dịch ngay hiện lại lý do
  Given issue mới A; failTranslations(1, "input_too_large"); runTranslation (job failed input_too_large)
  And seedIssues với A thêm comment C3 (updatedAt muộn hơn), runPoll, runTranslation (job mở lại chỉ có C3; title, body, C1 thành "Chưa dịch")
  When tôi mở trang của A
  Then title, body, C1 có nhãn "Chưa dịch", C3 hiện bản Việt, có nút "translate-now"
  When failTranslations(1, "input_too_large"), tôi bấm "Dịch ngay", rồi runTranslation
  Then trong vòng 10 giây title, body, C1 có nhãn "Dịch lỗi (nội dung quá dài)" (data-error-code "input_too_large") và nút "translate-now" lại hiện
  When tôi bấm "Dịch ngay" rồi runTranslation
  Then title, body, C1 hiện bản Việt

Scenario: AC-6 Bản dịch cũ không còn job
  Given issue mới A đã được dịch
  And seedIssues với A có body mới "修正後の本文" (updatedAt muộn hơn), runPoll (body vào job edited)
  And seedIssues với A state "CLOSED" (updatedAt muộn hơn nữa), runPoll, runTranslation (job bị bỏ)
  When tôi mở trang của A
  Then body có "Bản dịch cũ" (content-stale), không có nhãn job, và có nút "translate-now"
  When tôi bấm "Dịch ngay" rồi runTranslation
  Then trong vòng 10 giây cột Việt của body là "[vi] 修正後の本文", không còn "content-stale"
  And title và C1 không đổi (vẫn bản dịch hiện hành, không nhãn)

Scenario: AC-7 Đang có job dịch, bấm nhiều lần
  Given issue cũ B, và B' có thêm comment C4 (updatedAt muộn hơn), runPoll (C4 "Đang chờ dịch")
  And holdTranslations rồi startTranslation (C4 "Đang dịch")
  When tôi mở trang của B và bấm "Dịch ngay"
  Then title, body, C0 có nhãn "Đang chờ dịch", C4 vẫn "Đang dịch"
  And gửi thêm POST "/api/issues/<B>/translate-now" (Content-Type application/json, body {}) trả 200 {"queued":0}
  When releaseTranslations rồi runTranslation
  Then trong vòng 10 giây title, body, C0, C4 đều hiện bản Việt

Scenario: AC-8 Lỗi gửi yêu cầu Dịch ngay
  Given issue cũ B
  And request tới "**/api/issues/*/translate-now" bị chặn (page.route abort)
  When tôi mở trang của B và bấm "Dịch ngay"
  Then "translate-now-error" (role="alert") hiện "Không gửi được yêu cầu dịch. Kiểm tra app còn đang chạy rồi thử lại."
  And title, body, C0 vẫn "Chưa dịch", nút "translate-now" vẫn bấm được
  When bỏ chặn và bấm "Dịch ngay"
  Then "translate-now-error" biến mất và title, body, C0 có nhãn "Đang chờ dịch"

Scenario: AC-9 Issue chỉ có mốc không có nút
  Given sau reset, seedIssues([B]) rồi runPoll (BASELINE)
  When tôi mở trang của B
  Then "issue-not-loaded" hiện như 008 AC-13 và không có "translate-now"

Scenario: AC-10 API Dịch ngay
  Given SQLite thật (fake) với issue đã tải nội dung, issue chỉ có mốc, và id không có
  Then POST /api/issues/:id/translate-now với Content-Type application/json trả 200 {queued: n} (n = số nội dung được chọn), lần thứ hai trả {queued: 0}
  And id không có → 404 {"error":"issue_not_found"}; issue chỉ có mốc → 200 {queued: 0}
  And thiếu Content-Type hoặc "application/x-www-form-urlencoded" → 415 {"error":"unsupported_media_type"}, không ghi job
  And route có metadata { tool: "translator", access: "write" } trong bảng của api-route.test.ts
  And GET /api/issues/:id có translateNow.count bằng số nội dung được chọn; issue chỉ có mốc → 0
  And nhánh thật: queued > 0 thì gọi translationWorker.nudge() đúng một lần sau commit; queued = 0 thì không

Scenario: AC-11 Chọn nội dung cần dịch ngay (logic thuần)
  Then translateNowSelection chọn nội dung có chữ, không có bản dịch hoặc bản dịch cũ, và không nằm trong job queued/running
  And nội dung trong job failed được chọn; trong job queued có lastError (retrying) thì không
  And nội dung rỗng hoặc chỉ khoảng trắng không được chọn
  And giữ thứ tự đầu vào; không có gì thì trả rỗng

Scenario: AC-12 Job requested khi issue đóng và không toast
  Given job có mục requested và mục new_comment của issue đang đóng
  When worker chạy job
  Then chỉ mục requested được gửi dịch, mục new_comment bị bỏ; job chỉ có mục khác requested thì bị bỏ (SKIP reason=closed) như cũ
  And TranslationReady mang reason "requested" cho các mục đó, toastDecision trả null
  And issue mở: job có cả requested và new_comment dịch đủ hai loại

Scenario: AC-13 Gộp, ghi đè reason và ưu tiên
  Then TranslateNow trên job failed: mở lại (queued, attempts 0, nextAttemptAt null), mục được chọn mang requested (ghi đè new_issue/new_comment/edited), cả khi lastError là input_too_large (mục cũ không bị bỏ)
  And TranslateNow khi issue có job running: tạo job queued riêng chỉ với nội dung không nằm trong job running
  And ContentChanged gộp vào job có mục requested: new_issue/new_comment thắng requested, requested thắng edited
  And jobPriority = 2 khi có mục requested; claimNext lấy job requested trước job new_issue tạo sớm hơn
  And chọn và ghi trong một UnitOfWork; gọi hai lần liên tiếp không tạo mục trùng

Scenario: AC-14 Migration job_content nhận requested
  Given DB ở schema 6 có job và job_content với ba reason cũ
  When chạy migration 0007
  Then mọi hàng job_content còn nguyên, chèn được reason "requested", reason lạ vẫn bị CHECK từ chối, xoá job vẫn xoá job_content (CASCADE)
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-9 | e2e | `e2e/specs/011-translate-now.spec.ts` (AC-8 dùng `page.route`; AC-7 dùng `request` của Playwright cho POST thứ hai) |
| AC-10 | unit (Hono `app.request`, SQLite `:memory:`) | `apps/app/src/server/app.test.ts`, `apps/app/src/server/api-route.test.ts`, `apps/app/src/queries/issue-page.test.ts`, `apps/app/src/composition-root.test.ts` (nudge) |
| AC-11 | unit | `apps/app/src/contexts/translation/domain/translate-now-selection.test.ts` |
| AC-12 | unit | `apps/app/src/contexts/translation/application/translation-worker.test.ts`, `apps/app/src/contexts/notification/domain/toast-kind.test.ts` |
| AC-13 | unit | `apps/app/src/contexts/translation/domain/translation-job.test.ts`, `apps/app/src/contexts/translation/application/translate-now.test.ts`, `apps/app/src/contexts/translation/infrastructure/sqlite-translation-job-repository.test.ts` |
| AC-14 | unit | `apps/app/src/shared/infrastructure/sqlite/migrations.test.ts` |

E2E đã khoá: không spec nào phải sửa (phản biện 10). `pnpm e2e` toàn bộ phải xanh.

## Tác động domain
- Thuật ngữ mới / đổi (→ `ubiquitous-language.md`, đánh dấu draft 011): **Dịch ngay** (`translateNow`, `TranslateNow`) cập nhật định nghĩa; **Nội dung cần dịch ngay** (`translateNowSelection`); **Lý do của mục job** (`JobItemReason`, thêm `requested`); **Mục của job** và **Ưu tiên job** cập nhật thứ tự `reason` và mức 2.
- Aggregate / invariant / event thay đổi (Translation phía app, `bounded-contexts/translation.md`):
  - `JobItem.reason` thêm `requested`; thứ tự "mạnh hơn" `new_issue` > `new_comment` > `requested` > `edited`, trừ Dịch ngay ghi đè thành `requested` cho mục nó chọn.
  - Issue đang đóng lúc chạy job: chỉ bỏ mục **không phải** `requested` (trước: bỏ cả job).
  - Job `failed` `input_too_large` mở lại bằng Dịch ngay: không bỏ mục cũ.
  - `TranslationReady.contents[].reason` có thể là `requested`; Notification bỏ qua.
  - `jobPriority` thêm mức 2.
- Port mới hoặc đổi:
  - `IssueContentReader.readAll(issueId)` (đề xuất tên): mọi nội dung + `closed` của issue, cùng hình `IssueContentView`; `undefined` khi issue không có; issue chỉ có mốc → `contents: []`. Adapter `TrackingIssueContentReader` bọc `getIssue` + `listContents` (đã có).
  - `TranslationJobRepository.requestTranslation(...)` (đề xuất tên, hoặc mở rộng `enqueue` với cờ) để ghi job theo luật gộp của Dịch ngay; gọi trong `UnitOfWork.run`.
  - Tracking không đổi. Không event mới.
- ADR cần viết: không. Thay đổi nằm trong khuôn ADR-0012 (hàng đợi, `reason`, quy tắc đóng) và ADR-0017 (route ghi); ghi nhận vào mục "Ghi nhận khi triển khai" của ADR-0012 khi implement. ADR cho "lấy chi tiết theo yêu cầu + đồng bộ với `PollCycle`" viết ở 023.

## UI (nếu có)
Chờ bước design (GATE 2). Yêu cầu tối thiểu từ AC để designer chốt:
- Nút `translate-now` trên trang issue khi `translateNow.count > 0`, kể cả khi có hộp "issue-closed"; vị trí (đầu trang / thanh trên cạnh "Hiển thị") do designer chọn. Có hiển thị số nội dung hay không (vd. "Dịch ngay (3)") — designer đề xuất; e2e chỉ dựa vào testid và tên bắt đầu bằng "Dịch ngay".
- Đang gửi (POST chưa xong): nút `disabled` + `aria-busy="true"`; thường rất ngắn (không gọi `gh`).
- Lỗi gửi: `translate-now-error` `role="alert"` (copy tạm ở AC-8); nút vẫn bấm được.
- Sau khi gửi: không thông báo riêng (các khối chuyển "Đang chờ dịch" là đủ) — designer có thể đề xuất `role="status"` ngắn.
- Không đổi các câu cố định của 008 đã khoá (phản biện 10). Tên nút tránh trùng "Thử lại", "Song song", "Chỉ tiếng Việt", "Xem bản gốc".
- Chế độ "Chỉ tiếng Việt": nút vẫn hiện; khối chưa có bản Việt vẫn mở bản gốc như 008.
- Cửa sổ hẹp 720px: nút không che trail / nhóm "Hiển thị".

## Ngoài phạm vi
- Issue chỉ có mốc (`contentsLoaded = false`) → **023 "Backlog: xem toàn bộ issue trên board"** (M3, phụ thuộc 011, 008): mở rộng `scanProject` lấy title/số/repo (sửa port 005a), Dịch ngay ở issue chỉ có mốc thì lấy chi tiết từ GitHub theo yêu cầu (`fetchIssueDetails`, trạng thái "đang lấy nội dung", lỗi `gh`, đồng bộ mốc với `PollCycle`, ADR khi làm) rồi dịch.
- Lấy lại nội dung mới nhất từ GitHub cho issue đã đóng trước khi dịch (comment phát sinh sau khi đóng) (Câu 5; 023 hoặc 019).
- Unlisten issue và Dịch ngay cho issue unlisten (006b dùng cơ chế `requested` của 011; 019) (Câu 2).
- Nút từng khối; "thử lại ngay" cho job đang chờ thử lại (`retrying`); huỷ yêu cầu Dịch ngay (006b).
- Toast khi Dịch ngay xong (Câu 7).
- Tự kèm title/body chưa dịch khi issue cũ có comment mới → 014 (Câu 4). Tự dịch mọi issue cũ ở ưu tiên thấp: không làm.
- Tách mục quá dài (`input_too_large`) khỏi job để phần còn lại vẫn dịch được (phản biện 9).
- Dịch lại khi glossary đổi (012). Dịch ngay hàng loạt từ danh sách `/` (010).
- Auth, `<Can>`, chống CSRF đầy đủ (sau MVP, ADR-0017).

## Cần kiểm chứng
- **Dựng lại `job_content` trong migration với `foreign_keys = ON`.** Bộ chạy migration bọc mỗi file trong `BEGIN IMMEDIATE … COMMIT` (`migrations.ts`); `PRAGMA foreign_keys` không đổi được trong transaction. `job_content` là bảng con (không bảng nào tham chiếu nó) nên `DROP TABLE job_content` không vướng FK; bảng mới có `REFERENCES job (id)` và dữ liệu chép từ bảng cũ đã hợp lệ. Cách kiểm: AC-14 trên DB có dữ liệu, thêm `PRAGMA foreign_key_check` sau migration.
- **Hono đọc body JSON rỗng và kiểm `Content-Type`.** Cách kiểm: unit AC-10 với `app.request(..., { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })` và với form.

## Câu hỏi mở
(Trả lời ở GATE 1, 2026-12-02. Không AC nào đổi: spec đã viết theo các khuyến nghị được chọn.)
- [x] 1. **Phạm vi issue chỉ có mốc.** → **(b)**: 011 chỉ dịch nội dung đã có trong DB. Thêm story **023 "Backlog: xem toàn bộ issue trên board"** vào roadmap (M3, cạnh 010, thứ tự chốt sau): mở rộng `scanProject` lấy title/số/repo, Dịch ngay ở issue chỉ có mốc thì lấy chi tiết theo yêu cầu rồi dịch (phương án (a) chuyển sang đó, cần ADR khi làm). Phụ thuộc 011, 008.
- [x] 2. **Issue đang unlisten.** → Bỏ khỏi 011; dòng 006b trong roadmap ghi: dùng cơ chế `requested` của 011.
- [x] 3. **Dịch lại cho "Dịch lỗi".** → Gộp vào cùng nút, kèm vá ca mất dấu `input_too_large` (AC-4, AC-5).
- [x] 4. **Tự kèm nội dung chưa dịch khi issue cũ có comment mới.** → Dời sang 014 (ghi ở dòng 014 của roadmap). 011 không có AC cho việc này.
- [x] 5. **Issue đã đóng.** → Chỉ dịch nội dung đang có trong DB, không gọi GitHub.
- [x] 6. **Nút.** → Một nút cho cả issue.
- [x] 7. **Toast.** → Không toast; chấp nhận mất toast "Issue mới" khi Dịch lại job lỗi của issue mới (mục bị ghi đè thành `requested`).
- [x] 8. **Ưu tiên.** → Mức 2 cho job có mục `requested`; 014 xếp lại thang khi thêm "liên quan tới tôi".
- [x] 9. **Câu cố định của 008.** → Giữ nguyên, chỉ thêm nút, không re-lock.
- [x] 10. **Chặn CSRF rẻ.** → Route `write` bắt buộc `Content-Type: application/json` (415 `unsupported_media_type`), làm ở 011; ghi quy ước vào `apps/app/src/CLAUDE.md` (mục HTTP API), bước 7 của kế hoạch.

## Kế hoạch implement
(Mỗi bước một commit `feat(<ctx>): … (011)`, test xanh sau mỗi bước; e2e của 011 chỉ xanh hết ở cuối.)
1. **Migration `0007-job-content-requested.sql`** dựng lại `job_content` với `requested`. AC-14.
2. **Domain Translation:** `JobItemReason` (+ `requested`), thứ tự `strongerReason`, `jobPriority` mức 2, hàm áp Dịch ngay lên job (`applyRequest`: mở lại `failed` kể cả `input_too_large`, ghi đè `requested` cho mục chọn), `translateNowSelection`. Cập nhật kiểu `TranslationReady`. AC-11, AC-13 (phần domain).
3. **Port + adapter:** `IssueContentReader.readAll`; `TranslationJobRepository` ghi theo `applyRequest` (tạo / gộp vào `queued` / mở lại `failed`), `claimNext` theo priority mới. Test SQLite `:memory:`. AC-13 (phần repository).
4. **Application:** use case `TranslateNow` (một `UnitOfWork`: đọc, chọn, ghi; trả `{ kind: "issue_not_found" } | { kind: "queued", count }`); `TranslationWorker` giữ mục `requested` khi issue đóng; `toastDecision` không đổi nhưng thêm test `requested` → `null`. AC-12, AC-13.
5. **Read model + HTTP:** `IssuePageQuery` thêm `translateNow.count` (dùng `translateNowSelection`); kiểm `Content-Type: application/json` cho mọi route `write` (đặt trong `createApiRouter` để route ghi sau này tự có, 415 `unsupported_media_type`); `POST /api/issues/:id/translate-now` qua `createApiRouter` (`write`), gọi use case, nudge ở nhánh thật (composition root truyền callback sau commit); cập nhật bảng route trong `api-route.test.ts`. AC-10.
6. **Web:** `api.ts` của `issue-reader` thêm DTO `translateNow` + hàm POST; hook `use-translate-now.ts` (`useMutation`, `invalidateQueries(["translator","issue-page",id])`); component nút + lỗi theo mục UI đã chốt; hàm thuần quyết định hiện nút (có test). AC-1…AC-9.
7. **Docs:** `ubiquitous-language.md`, `bounded-contexts/translation.md` bỏ dấu draft 011, ghi nhận vào ADR-0012, **thêm quy ước vào mục "HTTP API" của `apps/app/src/CLAUDE.md`: route `access: "write"` bắt buộc `Content-Type: application/json`, sai thì 415 `{ error: "unsupported_media_type" }` (chặn CSRF rẻ tới khi có auth)**, câu trạng thái `CLAUDE.md` (cần user đồng ý), roadmap ✅. `pnpm verify` xanh.

Cỡ ước lượng: **S, sát M** (7 bước, 14 AC: 9 e2e + 5 unit, không harness mới, một migration dựng lại bảng). Phần lấy chi tiết theo yêu cầu ở 023.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-02 | Spec draft 14 AC (9 e2e, 5 unit), không harness mới, không ADR mới. Kiểm code: issue chỉ có mốc (`markOnly`) không có nội dung và không tới được từ UI (danh sách chỉ lấy `contentsLoaded`, 008 AC-19 đã khoá) → khuyến nghị tách phần lấy chi tiết theo yêu cầu (Câu 1 = b); worker đang bỏ job của issue đóng → thêm `JobItem.reason = requested` (migration `0007` dựng lại `job_content`), mục `requested` dịch được khi đóng, không toast; gộp Dịch lại cho job `failed`, vá ca mất dấu `input_too_large`. Cập nhật `ubiquitous-language.md`, `bounded-contexts/translation.md` (draft 011). 10 câu hỏi mở |
| GATE 1 — trả lời câu hỏi | 2026-12-02 | User trả lời 10 câu theo khuyến nghị: (1) phương án (b), thêm story 023 "Backlog: xem toàn bộ issue trên board" (M3) nhận phần issue chỉ có mốc; (2) unlisten bỏ khỏi 011, ghi vào 006b; (3) gộp Dịch lại + vá `input_too_large`; (4) tự kèm title/body dời sang 014; (5) issue đóng không gọi GitHub; (6) một nút; (7) không toast; (8) priority 2; (9) giữ copy 008, không re-lock; (10) `Content-Type: application/json` (415) cho route write, ghi quy ước vào `apps/app/src/CLAUDE.md`. Không AC nào đổi. Roadmap cập nhật dòng 006b, 011, 014, thêm 023. Spec vẫn draft |
