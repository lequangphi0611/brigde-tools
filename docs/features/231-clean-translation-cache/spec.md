# 231 — Dọn bộ đệm bản dịch cũ

- Trạng thái: done
- Tool: translator
- Context: Tracking (luật dọn), Translation phía app (bộ đệm)
- Cần UI: không
- Epic: `docs/product/epics/app-operations.md` (mốc 3). Story chỉ có phần `b` (server). Cùng công tắc, cùng lượt dọn với 230; màn hình là của 230f.

## User story
Là admin, khi bật dọn dữ liệu cũ tôi muốn app bỏ luôn bộ đệm bản dịch đã cũ, để dữ liệu thật sự ngừng phình; và tôi phải thấy trước phần này sẽ mất bao nhiêu, và sau đó việc gì sẽ tốn lại tiền AI.

## Bộ đệm là gì
Mỗi lần AI dịch xong một đoạn (title, body hay một comment), app giữ hai bản: bản đang hiện trên issue, và một bản trong bộ đệm để gặp lại đúng chữ đó thì khỏi gọi AI. Bộ đệm không có ngày hết hạn nên chỉ có tăng. Dọn bộ đệm **không làm mất chữ nào đang đọc được trong app**.

## Luật

**Xoá:** đoạn trong bộ đệm mà lần dịch gần nhất đã đủ số ngày của luật dọn (gợi ý 30, từ 14 đến 365). Tính theo ngày giờ VN: với 30 ngày, đoạn dịch lúc nào trong ngày 10/10 cũng bị xoá từ 0 giờ ngày 10/11. Lấy tròn ngày để con số đứng yên từ lúc xem trước tới lúc xác nhận, và để không xoá sớm hơn số ngày đã hẹn.

**Không bao giờ xoá:** bản dịch đang hiện trên issue (của mọi issue, trừ issue bị dọn theo luật 230), bản gốc, việc dịch đang chờ, đoạn mới dịch hay vừa dịch lại trong số ngày đó, và mọi thứ khác 230 đã hứa giữ.

**Không giữ theo issue.** Ghim hay Quan tâm một issue không giữ đoạn của nó trong bộ đệm: issue đó vẫn còn nguyên bản dịch đang hiện, nên không mất gì. Bộ đệm cũng không biết đoạn nào của issue nào.

**Dùng lại không làm trẻ lại.** Tuổi tính từ lần AI dịch, không từ lần dùng lại, vì dùng lại thì kết quả đã nằm trên issue rồi.

**Cùng công tắc với 230, mặc định tắt.** Xem trước cho thấy bao nhiêu đoạn và bao nhiêu byte sẽ mất. Dấu xác nhận gồm cả hai con số này: lệch thì phải xem lại. Chưa xem trước và xác nhận thì không đoạn nào bị xoá.

**Ai đã bật từ trước khi có 231** thì app vẫn dọn issue như đã hẹn, nhưng chưa đụng bộ đệm, tới khi admin xem trước và xác nhận lại. Giữ nguyên số ngày cũng xác nhận lại được. Chỉ nâng số ngày mà không xem trước thì vẫn chưa gồm bộ đệm.

**Lúc nào dọn:** trong lượt dọn của 230, trước phần issue: ngay sau khi xác nhận, rồi mỗi ngày một lượt. Mỗi lần 200 khoá, trước mỗi lần đọc lại luật, nên tắt giữa chừng thì phần còn lại được giữ. Không cần GitHub, nên GitHub hỏng thì bộ đệm vẫn dọn.

## Dọn xong thì việc gì tốn lại tiền AI

| Việc | Trước 231 | Từ 231, khi đoạn đó đã cũ |
|---|---|---|
| Đọc issue đang có bản dịch | không tốn | không tốn |
| Issue đã dọn (230): Tải lại rồi bấm Dịch ngay | gần như không tốn | tốn một lần dịch cả issue, trừ title. Key theo luật của 116 |
| Issue đã dọn mở lại: app dịch bù | gần như không tốn | tốn một lần dịch cả issue, trừ title. App trả |
| Issue đã dọn, tải lại và đã dịch lại, rồi mới mở lại | gần như không tốn | **không tốn**: dịch bù bỏ qua nội dung đang có bản dịch đúng |
| Admin đổi quy tắc đóng của board làm nhiều issue đã dọn mở ra cùng lúc | gần như không tốn | **tốn nhất**: mỗi issue một lần dịch, app trả |
| Gỡ board rồi thêm lại, sửa chữ rồi sửa về như cũ, comment giống hệt một comment cũ, lệnh `translate-issue` trên issue cũ, Dịch ngay lại một issue từng bị huỷ dịch giữa chừng | không tốn | tốn như nội dung mới |

Issue đủ điều kiện bị dọn thường không có bản dịch nào mới trong số ngày đó, nên bộ đệm của nó thường mất cùng lúc hoặc ngày hôm sau: app không cố ý giữ thêm một khoảng nào.

## Acceptance criteria

```gherkin
Scenario: AC-1 Không tự xoá
  Given bộ đệm có đoạn rất cũ
  When chưa bật dọn, hoặc mới chỉ xem trước, hoặc vừa xác nhận mà lượt dọn chưa chạy
  Then không đoạn nào bị xoá

Scenario: AC-2 Xem trước gồm cả bộ đệm
  When admin xem trước với một số ngày
  Then thấy số đoạn và dung lượng bộ đệm sẽ xoá, tách khỏi dung lượng của issue
  When có thêm đoạn bị xoá so với lúc xem mà vẫn xác nhận
  Then từ chối, phải xem lại
  When chỉ có đoạn mới được dịch thêm
  Then xác nhận được

Scenario: AC-3 Xoá gì, giữ gì
  When lượt dọn chạy
  Then đoạn dịch đã đủ số ngày biến mất, đoạn mới hơn hoặc vừa dịch lại còn nguyên
  And mọi bảng khác không đổi một hàng nào vì việc này, kể cả bản dịch đang hiện của issue đang mở hay đang Ghim
  And lượt dọn ghi lại số đoạn và dung lượng đã xoá, đúng như xem trước

Scenario: AC-4 Đã bật từ trước 231
  Given luật được bật khi chưa có phần bộ đệm
  When tới lượt dọn, hoặc admin nâng số ngày mà không xem trước
  Then issue vẫn được dọn, bộ đệm không bị đụng
  When admin xem trước rồi xác nhận, kể cả giữ nguyên số ngày
  Then bộ đệm được dọn, và lần nâng số ngày sau không làm mất điều đó

Scenario: AC-5 Đổi ý giữa chừng
  Given đang xoá dở bộ đệm
  When admin tắt, hay app dừng
  Then phần còn lại được giữ
  When admin nâng số ngày, hay một đoạn vừa được dịch lại
  Then phần còn lại theo số ngày mới, đoạn vừa dịch lại được giữ
  When GitHub không trả lời
  Then bộ đệm vẫn được dọn

Scenario: AC-6 Không trả tiền hai lần
  Given issue có bản dịch đúng mà bộ đệm của nó đã bị dọn
  When app dịch bù issue đó (mở lại, hay board quét lại), kể cả việc dịch bị giữ lúc tạm dừng vừa được thả
  Then chỉ nội dung chưa dịch hoặc dịch từ chữ cũ mới được gửi đi dịch
  And nội dung mới, nội dung vừa sửa và Dịch ngay thì như trước
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 – AC-5 | unit | `apps/app/src/tools/translator/contexts/tracking/application/content-cleanup.test.ts` |
| AC-1 – AC-3, AC-6 | unit | `apps/app/src/server/content-cleanup-api.test.ts` |
| AC-3 | unit | `apps/app/src/tools/translator/contexts/translation/infrastructure/sqlite-translation-cache.test.ts` |
| AC-6 | unit | `apps/app/src/tools/translator/contexts/translation/application/translation-worker.test.ts` |
| AC-1, AC-3 trên nhánh thật | unit | `apps/app/src/composition-root.content-cleanup.wiring.test.ts` |

## Hợp đồng API
Không có route mới. Ba route của 230 thêm trường, đã ghi vào `docs/features/230-clean-closed-issues/spec.md`, mục "Hợp đồng API":
- `rule.includesCache`: `false` là luật bật trước 231, bộ đệm chưa được dọn.
- `lastRun.cacheEntries`, `lastRun.cacheBytes`.
- Xem trước có `cache: { entries, bytes }`, không cộng vào `bytes`.
- `PUT` cùng số ngày: không kèm `previewId` thì vẫn không đổi gì; kèm `previewId` khi `includesCache` đang `false` thì được kiểm như lúc bật.

Việc của 230f: mục "Để phần `f` lưu ý" của spec 230, các dòng "(231)".

## Tác động domain
- Thuật ngữ mới: Bản dịch cũ trong bộ đệm (`docs/domain/ubiquitous-language.md`).
- Tracking: `CleanupRule.includesCache`, `cacheCutoff`, port `CachedTranslations`; `CleanIssueContents` và `SetContentCleanup` dùng port này.
- Translation phía app: port `TranslationCacheCleanup` trên `SqliteTranslationCache`; `TranslationWorker` bỏ qua mục dịch bù đang có bản dịch đúng (log `SKIP … reason=translated` khi không còn mục nào). `core-translate` không đổi.
- Không migration, không bảng hay cột mới, không event mới.
- ADR: bổ sung 231 trong `docs/architecture/adr/0089-clean-closed-issue-contents.md`, và `docs/architecture/adr/0009-translation-cache.md`.

## UI
Không có màn hình riêng.

## Hiệu năng
- Đo trên máy cloud với 50.000 đoạn (260 MB file): đếm khoảng 0,1 giây, lấy danh sách khoá 0,15 giây, mỗi lô xoá dưới 0,1 giây, giữa hai lô app vẫn trả lời. Không thêm chỉ mục: một lượt mỗi ngày, mà chỉ mục lại làm bộ đệm to thêm. Chưa đo trên máy thật.
- Lượt dọn không gọi AI, không gọi GitHub.

## Ngoài phạm vi
- Số ngày riêng, công tắc riêng cho bộ đệm.
- Giữ bộ đệm thêm một thời gian sau khi issue bị dọn.
- Làm nhỏ file `app.db`; xoá khỏi các bản sao lưu (như 230).

## Câu hỏi mở
Không.

## Kế hoạch implement
1. `cacheCutoff`, hai port, phần dọn trên `SqliteTranslationCache`.
2. Luật (`includesCache`), dấu xác nhận, xem trước, lượt dọn, dòng log.
3. Dịch bù bỏ qua bản dịch đúng; lắp ở `composition-root.ts`; docs.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2027-01-01 | Phiên duet, orchestrator tự viết spec (không giao `analyst`), đọc "Để 231 lưu ý" của 230, "Để 230, 231 lưu ý" của 228. GATE 1 tự duyệt theo quyền uỷ của chiến dịch. 6 AC |
| 1b Giải pháp | 2027-01-01 | Chọn: cũ theo ngày dịch, đã có sẵn cột `created_at`. Đã loại: ghi lần dùng cuối, chỉ xoá đoạn không còn khớp nội dung nào trong app, giữ thêm sau khi dọn issue. Lý do ở ADR-0089 "Bổ sung 231". Hỏi người review độc lập ở bước 6 |
| 2 Design | – | Không áp dụng: Cần UI: không |
| 3 Khoá hành vi | – | Không có e2e: không có màn hình; khoá bằng unit |
| 4 Implement | 2027-01-01 | Orchestrator tự viết (không giao `implementer`) |
| 5 Verify | 2027-01-01 | `pnpm typecheck` sạch; `pnpm test` 11238 passed, 2 skipped sau lần soát hai (một test `run-github-check.test.ts` quá 5 giây khi hai shard chạy song song, chạy riêng xanh); `pnpm e2e:lock:check`, `pnpm migrations:check` OK |
| 6 Review | 2027-01-01 | Độc lập: `general-purpose` theo `reviewer.md` và `solution-advisor.md` — không must-fix, không đường nào xoá trước khi xác nhận (44 đột biến, 14 sống). 4 should-fix, 4 nit, đã sửa hết: lọc dịch bù chuyển từ lúc xếp việc sang lúc chạy (lọc sớm làm bản dịch kẹt ở chữ cũ khi sửa rồi sửa về giữa lúc đang dịch, và bỏ lọt việc bị giữ); hai câu cũ trong spec 230; thêm test cho dấu xác nhận và đổi số ngày giữa lượt |
| 6 Review vòng 2 | 2027-01-01 | Độc lập: `general-purpose` khác theo `reviewer.md`, chỉ soát phần sửa — APPROVE (25 đột biến, 9 sống). 1 should-fix (thiếu test cho việc dịch lẫn nhiều lý do và cho phần còn lại của việc hỏng), 3 nit: đã sửa, gồm dừng app giữa lúc dọn bộ đệm thì không mở thêm transaction nào |
| 6b Có gì mới | 2027-01-01 | Không có note: orchestrator tự soạn (không giao `whats-new-writer`), vì story chưa có gì người dùng thấy; màn hình ở 230f |
| User duyệt | 2027-01-01 | User giữ cả 7 điểm tự quyết ("Giữ cả bảy"), gồm việc không giữ thêm bản dịch để dành của issue vừa dọn. Danh sách ở file chiến dịch |
