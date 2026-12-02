# 006b — Đã đọc / chưa đọc + chuông, và trang hàng đợi dịch

- Trạng thái: done (2026-12-02; AC-B16 bảng kiểm Windows do user chạy tay)
- Context: **Phần A** — Tracking (read state của `Issue`, handler `TranslationReady`, ADR-0011), read model `UnreadQuery` / mở rộng `IssueListQuery` + `IssuePageQuery` (ADR-0013), shell web (chuông, ADR-0017). **Phần B** — Translation phía app (huỷ / dừng / tạm dừng hàng đợi, ADR-0012, ADR-0020 Proposed), `core-translate` (huỷ lần dịch qua `AbortSignal`, runner ADR-0003), Tracking (unlisten tối thiểu của issue, `trackingDecision`, `refreshIssue`), read model `QueueQuery`, web `tools/translator/features/queue`
- Cần UI: có

> **Nguồn:** dòng 006b của `docs/product/roadmap.md` (M2; user chốt 2026-11-27; ghi chú xung đột với 019 và cơ chế `requested` của 011, GATE 1 của 011 ngày 2026-12-02), **mở rộng** (user chốt phạm vi 2026-12-02) bằng Phần A kéo từ 010: đơn vị chưa đọc là issue, issue trở lại chưa đọc khi có bản dịch mới (giống GitHub notifications), mở trang issue là đã đọc; chuông trên shell có huy hiệu số issue chưa đọc + dropdown danh sách (title tiếng Việt, tên project, thời điểm) + "Đánh dấu tất cả đã đọc"; đánh dấu bằng cả 4 cách: tự động khi mở `/issues/:id` (kể cả từ toast), nút trên từng dòng Inbox, đánh dấu tất cả, đánh dấu lại chưa đọc trên trang issue. User đã được cảnh báo story thành cỡ **L** và vẫn gộp.

## User story
Là người dùng theo dõi board tiếng Nhật qua app, tôi muốn (A) biết ngay issue nào có bản dịch mới mà tôi chưa đọc (qua chuông trên shell và dấu trên Inbox), đánh dấu đã đọc / chưa đọc như GitHub notifications; và (B) xem hàng đợi dịch đang làm gì (đang dịch, đang chờ, lỗi), huỷ hoặc dừng việc dịch một issue tôi không cần (và app thôi tự dịch issue đó tới khi tôi bấm theo dõi lại), tạm dừng / bật lại cả hàng đợi, để không bỏ sót bản dịch mới và không tốn lượt `claude -p` cho issue tôi không quan tâm.

## Phản biện story (analyst)
Đã kiểm trong code (2026-12-02): `TranslationWorker` (`contexts/translation/application/translation-worker.ts`), `runClaudeCli` (`packages/core-translate/src/infrastructure/claude-cli/claude-cli-runner.ts`), `trackingDecision`, migration `0003`/`0004`/`0007`, shell web (`app/shell/Sidebar.tsx`, `ToolNavItem.useBadge`), Inbox (`features/inbox/IssueRow.tsx`), e2e đã khoá 008/009/011/smoke.

### Chung
1. **Cỡ L, hai phần gần như độc lập.** A chạm Tracking + shell + Inbox + trang issue; B chạm worker, runner của `core-translate` (package dùng chung), `trackingDecision`, trang mới. Chỉ dính nhau ở một chỗ: job bị huỷ/dừng không phát `TranslationReady` nên không làm issue chưa đọc (AC-B4). Điểm vướng thật của việc gộp là **cổng `pnpm verify`**: nó chạy toàn bộ e2e đã khoá, nên nếu khoá e2e của cả A lẫn B ngay từ đầu thì không merge được A trước khi B xong; mà B có điểm chưa kiểm chứng trên Windows (kill cây process). → Đề xuất **một spec, hai vòng** (e2e → lock → implement → verify → review → PR): vòng 1 = Phần A, vòng 2 = Phần B (Câu 1). Nếu user muốn tách hẳn: Phần B thành 006d với spec riêng, Phần A giữ số 006b (hoặc ngược lại), lý do: hai PR, hai lần review, B không chặn A.
2. **Không mâu thuẫn vision.** Vision: "mở ra là có bản dịch; chỉ bị báo điều mình quan tâm; tắt được khi không muốn nghe". Chuông là kênh báo **trong app**, không phải toast: không đụng quy tắc toast (007/014/017) — bản dịch `edited` không toast (vision) nhưng vẫn làm chưa đọc (user chốt). "Tạm dừng hàng đợi dịch" (B) khác "Tạm dừng toàn cục" (017, Notification, chỉ tắt toast, vẫn dịch) → cần tên riêng trong ubiquitous language (`queuePaused`), không dùng `pausedUntil`.
3. **Trùng 010.** 010 hiện ghi "lọc … chưa đọc …, đánh dấu đã đọc". Sau story này 010 chỉ còn lọc theo project / liên quan tới tôi (và nhóm theo project). Đề xuất sửa dòng roadmap ở "Đề xuất sửa roadmap" dưới đây; không sửa ở bước này.

### Phần A — đã đọc / chưa đọc
4. **Mốc "chưa đọc" lấy từ `TranslationReady`, không tính từ bảng bản dịch.** Hai cách:
   - (a) **Event** (đề xuất): Tracking nghe `TranslationReady` (đồng bộ, trong transaction của worker, ADR-0011) và ghi lên `Issue`: `lastTranslatedAt = occurredAt`, `unreadSince ??= occurredAt`. Lọc được theo `reason` (vd. có tính `requested` hay không, Câu 2). Dữ liệu cũ khi migration chạy: cột mới `NULL` = **đã đọc** → không dồn hàng trăm chưa đọc (AC-A6). `context-map.md` đã vẽ mũi tên `TranslationReady` → Tracking.
   - (b) Suy ra trong read model: chưa đọc ⇔ `max(content_translation.translated_at)` của issue > `Issue.readAt`. Không cần handler, nhưng không lọc được theo `reason` (bảng không lưu reason), migration phải đặt `readAt` cho mọi issue cũ (migration không có `Clock`, ADR-0008), và đếm chuông phải ghép hai context cho **mọi** issue mỗi 3 giây.
   → Chọn (a).
5. **Cái gì là "bản dịch mới".** Một job thành công = một `TranslationReady` = một lần "bản dịch mới" của issue (kể cả trúng cache hết, `engine=skipped`: với người đọc vẫn là nội dung mới). Theo user: `new_issue`, `new_comment`, `edited` đều tính. Không tính: issue chỉ có mốc, nội dung cũ lưu im lặng chưa dịch, job dịch lỗi (`failed`), job bị huỷ/dừng (Phần B, không có event). Còn mở: `requested` (Dịch ngay, kể cả issue đóng/unlisten) — đề xuất **tính** (người dùng bấm rồi rời trang, chuông báo khi xong; còn đang xem trang thì tự đã đọc, phản biện 7) (Câu 2). Issue mới dịch lỗi hẳn: im lặng ở toast (007) và cũng không chưa đọc → có thể bị bỏ sót; Phần B có nhóm "Lỗi" trên trang hàng đợi bù cho việc này (Câu 3).
6. **Đánh dấu đã đọc phải chống "nuốt" bản dịch đến sau.** Inbox, trang issue, chuông tự làm mới mỗi 3 giây; một bản dịch có thể commit giữa lúc UI hiển thị và lúc người dùng bấm. Nếu "đã đọc" = đặt cờ theo giờ bấm thì bản dịch người dùng chưa thấy bị đánh dấu đọc luôn. Đề xuất: mọi lệnh đánh dấu đã đọc gửi kèm `upTo` = mốc bản dịch mà UI đã hiển thị (`lastTranslatedAt` của issue, hoặc `asOf` của danh sách chuông cho "tất cả"); server chỉ xoá chưa đọc khi `lastTranslatedAt ≤ upTo` (AC-A12). Logic thuần `markRead` trong domain Tracking, có unit test.
7. **Tự đã đọc khi mở trang, và khi đang xem.** `GET` không được đổi dữ liệu (`apps/app/src/CLAUDE.md`) → trang issue gửi `POST /api/issues/:id/read` sau khi tải xong và thấy `unread = true`. Trang tự làm mới 3 giây: bản dịch mới tới khi đang xem (tab hiện) → coi như đã đọc (gửi lại `read`). Ngoại lệ: người dùng vừa bấm "Đánh dấu chưa đọc" trong lượt xem này → không tự đánh dấu lại cho tới khi rời trang / tải lại trang (Câu 4). Gửi `read` lỗi: im lặng (không thông báo, không làm hỏng trang) — bắt buộc để không đổi hành vi của 008 AC-18/AC-28 đã khoá (`page.route("**/api/issues/**")` chặn cả `POST …/read`).
8. **Context sở hữu read state: Tracking** (đề xuất). `tracking.md` đã có `Issue.readAt (010)`, roadmap ghi 010 thuộc Tracking, read state là thuộc tính của issue người dùng theo dõi. Notification lo kênh báo ra ngoài (toast, tạm dừng, quy tắc theo project); chuông chỉ là **view** của read state, không có quy tắc báo riêng. Phương án khác: Notification sở hữu (chuông = "thông báo trong app") — sẽ phải có bảng riêng theo issue, trùng khoá với `issue`, và Inbox (Tracking) phải đọc chéo để hiện dấu chưa đọc (Câu 5).
9. **Huy hiệu sidebar của 009 (`ToolNavItem.useBadge`) không hợp cho số chưa đọc.** Nó vẽ icon cảnh báo (`IconWarn`) và mô tả "N vấn đề cần xem"; số chưa đọc không phải cảnh báo. Đề xuất: chuông là **nơi duy nhất** hiện số chưa đọc; `nav-inbox` không có huy hiệu (giữ tên truy cập "Inbox" mà 008 AC-25/AC-31 và 009 AC-14 lấy theo `exact`) (Câu 6). Chuông là thành phần của **shell** nhưng dữ liệu là của tool translator → mở rộng `ToolDefinition` theo ADR-0017 (shell không import tool): đề xuất trường tuỳ chọn kiểu `bell?: { useBell(): BellData | null; useMarkAllRead() }`; ghi vào mục "Ghi nhận khi triển khai" của ADR-0017, không cần ADR mới.
10. **E2E đã khoá: không cần re-lock, nhưng ràng buộc thiết kế.**
    - 008 AC-19: `issue-row` hiện là **một link cả hàng**; nút "Đánh dấu đã đọc" không được nằm trong `<a>` (HTML không hợp lệ) → hàng thành `li` chứa link + nút anh em. Test bấm `rows.nth(0).click()` (giữa hộp `li`) phải vẫn trúng link: nút đặt ở mép phải, link chiếm phần giữa. `issue-row` + `data-issue-id` giữ trên `li`; title vẫn nằm trong hàng (`toContainText`).
    - smoke: `getByRole("heading", { name: "Inbox" })` **không** `exact` → không heading nào khác (chuông, dropdown, trang hàng đợi) được chứa chữ "Inbox".
    - 008 AC-31/AC-32, 009 AC-14/AC-15: chuông không nằm trong danh sách "Công cụ", không có link tên "Inbox"/"Tình trạng"; ở cửa sổ hẹp (< 900px) sidebar thành thanh trên và phải vẫn nằm **trên** khối nội dung (008 AC-32 so toạ độ) → dropdown phải nổi (không đẩy layout).
    - 011: tên nút mới không trùng "Dịch ngay", "Thử lại", "Song song", "Chỉ tiếng Việt", "Xem bản gốc", "Kiểm lại".
11. **Tần suất cập nhật chuông.** TanStack Query `refetchInterval` 3 giây, dừng khi tab ẩn (mặc định), như `GET /api/status/summary` của 009 (`usePolledQuery`). Một endpoint nhẹ `GET /api/unread` trả số + tối đa 20 mục mới nhất + `asOf`. Sau mọi lệnh đánh dấu: `invalidateQueries` cho chuông, Inbox, trang issue. Không SSE/WebSocket (008 Câu 7).

### Phần B — trang hàng đợi
12. **Dừng job đang dịch cần sửa API dùng chung của `core-translate`.** `runClaudeCli` không nhận tín hiệu huỷ; worker không giữ handle của lần gọi. Đề xuất (ADR-0020, Proposed): `Translator.translate(request, options?: { signal?: AbortSignal })` — tham số **tuỳ chọn**, tương thích ngược với tool dịch chat; `CachingTranslator` và `ClaudeCliTranslator` chuyền `signal` xuống `runClaudeCli({ …, signal })`; abort → kill process, ném `CliRunFailure("aborted")`; lần gọi con tuần tự (chia lô theo `maxInputChars`) không bắt đầu sau khi abort. Không đổi `TranslationFailureReason` lưu ở job (job bị huỷ không bao giờ thành `failed`).
13. **Kill cây process trên Windows: Cần kiểm chứng.** `child.kill("SIGKILL")` trên Windows gọi `TerminateProcess` cho **riêng** process con trực tiếp (`claude.exe`, hoặc `node` + `cli.js`); process cháu (nếu Claude CLI sinh ra) có thể sống tiếp và giữ thư mục tạm. Đề xuất: trên Windows dùng `taskkill /PID <pid> /T /F` (spawn không shell, không dữ liệu người dùng trong argv), nơi khác `SIGKILL`; dùng chung cho cả nhánh timeout hiện có (nhánh này cũng chỉ kill process con). Cách kiểm: bảng kiểm Windows (AC-B16). **Phương án lùi đã chốt trong roadmap tự có sẵn trong thiết kế:** việc huỷ được ghi vào DB trước (`cancelRequestedAt`), kill chỉ là cố gắng thêm; nếu kill không ăn, lần gọi chạy nốt, `CachingTranslator` vẫn ghi cache, worker thấy job đã huỷ nên **không** ghi `content_translation`, không phát `TranslationReady` (không toast, không chưa đọc). Theo dõi lại + Dịch ngay sau đó trúng cache (AC-B9).
14. **Huỷ là theo issue, không theo job.** Một issue có thể có cùng lúc một job `running` và một job `queued` (invariant 006). Huỷ chỉ job chờ mà job đang chạy vẫn ra kết quả (hoặc ngược lại) là khó hiểu, và "huỷ = unlisten issue" vốn là thao tác trên issue. Đề xuất: **"Huỷ" = huỷ mọi job của issue** (`queued` → xoá, `failed` → xoá, `running` → đánh dấu huỷ + abort) **và** unlisten issue, trong một `UnitOfWork`; idempotent; route theo issue `POST /api/issues/:id/cancel-translation` (Câu 9). Job lỗi có hai nút: "Dịch lại" (dùng lại `TranslateNow` của 011) và "Huỷ" (cùng nghĩa trên).
15. **Trạng thái huỷ: cột mới, không đổi CHECK.** `job.status` có `CHECK (status IN ('queued','running','failed'))` và `job_content` tham chiếu `job` → thêm trạng thái mới phải dựng lại `job` kèm khoá ngoại (rủi ro hơn 0007). Đề xuất cột `job.cancel_requested_at TEXT NULL` (`ALTER TABLE ADD COLUMN`): job `running` có cột này = đang huỷ; `complete`/`reschedule`/`fail` của job đang huỷ đổi thành **xoá job** (outcome `cancelled`, dòng `[translate] CANCEL job=<id> ms=<n>`); `recover` lúc khởi động xoá job `running` đã huỷ thay vì trả về `queued`. Index unique `job_issue_running` vẫn đúng: trong lúc job đang huỷ còn chạy, Dịch ngay tạo được job `queued` riêng.
16. **Unlisten tối thiểu (kéo từ 019).** Thêm `Issue.listening` (`NULL` = kế thừa = đang theo dõi; `0` = không theo dõi; `1` để dành cho 019 listen riêng). Câu khó: khi issue đang unlisten, poll làm gì với thay đổi?
    - (a) Như issue đóng (`skip`): không lấy chi tiết, mốc tiến. Rẻ, nhưng comment mới không bao giờ vào DB → trang issue và Dịch ngay hiện nội dung **cũ** mà không báo.
    - (b) **Lấy chi tiết, lưu im lặng, mốc tiến, không event** (đề xuất): `trackingDecision` thêm kết quả `refresh_silent`; `refreshIssue` (dùng chung với `LoadIssueOnDemand`, ADR-0018) thêm chế độ không phát event. Trang issue luôn có nội dung mới nhất; Dịch ngay dịch đúng thứ đang có trên GitHub. Tốn thêm lần gọi `gh` cho issue unlisten có thay đổi (quy mô 10–50/ngày, chấp nhận).
    - (c) Không lấy chi tiết, mốc không tiến → theo dõi lại thì dịch bù tự động; nhưng comment cũ sẽ thành `new_comment` → chưa đọc (và toast comment ở 014) "bù", ngược quy tắc "listen lại issue → dịch bù, không toast bù" của `notification.md`.
    → Đề xuất (b), và **theo dõi lại không tự dịch bù** (nội dung đổi trong lúc unlisten hiện "Chưa dịch", có nút Dịch ngay); dịch bù tự động để 019 (Câu 7, Câu 8). Issue vừa đóng vừa unlisten: quy tắc đóng thắng (`skip_closed`, như hiện tại). `LoadIssueOnDemand` (mở bằng URL) với issue unlisten: lưu im lặng, không event.
17. **Worker và issue unlisten.** Job tạo trước khi unlisten đã bị xoá khi Huỷ; job sau đó chỉ có thể đến từ Dịch ngay (`requested`). Để chắc (ví dụ job chờ của issue bị unlisten bởi đường khác ở 019), worker áp quy tắc như issue đóng: issue unlisten lúc chạy → chỉ giữ mục `requested`. `IssueContentReader.read/readAll` trả thêm `listening: boolean` (hiệu lực).
18. **Tạm dừng hàng đợi.** Lưu `SettingStore` khoá `translation.queuePaused` (bền qua restart, Câu 10). Khi tạm dừng: `claimNext` không được gọi (worker kiểm mỗi lần bơm, kể cả `drain()` của harness), poll và Dịch ngay vẫn tạo job; job đang dịch chạy nốt (muốn dừng thì bấm Dừng). Bật lại → `nudge()`. Dễ quên đang tạm dừng → trang issue có nội dung đang chờ hiện câu "Hàng đợi dịch đang tạm dừng" (AC-B12), trang hàng đợi có hộp thông báo; dòng `[queue] PAUSE` / `[queue] RESUME`, và `[queue] START … paused=1` khi khởi động trong trạng thái tạm dừng. Không tính là vấn đề vận hành của 009 (không đổi huy hiệu cảnh báo).
19. **Harness.** `holdTranslations` + `startTranslation` giữ job ở `running` (có sẵn); `ScriptedTranslator` phải tôn trọng `signal` (đang giữ mà bị abort → reject ngay) để e2e kiểm được "Dừng" không cần `release`. Không cần năng lực harness mới cho Phần A (đánh dấu đi qua API thật). Phần B: không cần endpoint mới ngoài sửa `ScriptedTranslator`; tạm dừng đi qua UI. `/reset` xoá bảng `setting` nên trạng thái tạm dừng tự về "chạy".
20. **009 đếm job.** Trang `/status` (`status-queue-*`) vẫn đếm như cũ; job đang huỷ (còn `running` tới khi process dừng) vẫn đếm ở "đang dịch" tới khi worker xoá. Có thể thêm link "Xem hàng đợi" ở khối hàng đợi của `/status` (tuỳ designer, không AC).

### Đề xuất sửa roadmap (orchestrator sửa sau GATE 1, không sửa ở bước này)
- Dòng **006b**: thêm "Phần A (kéo từ 010, user 2026-12-02): đã đọc/chưa đọc theo issue (bản dịch mới → chưa đọc, mở trang là đã đọc), chuông trên shell (số + dropdown + đánh dấu tất cả), nút đánh dấu trên Inbox, đánh dấu chưa đọc trên trang issue"; cỡ **L (hai vòng)**; context "Tracking (read state, unlisten) + Translation"; thêm ADR-0020; phụ thuộc thêm 011 (Dịch ngay), 007 (tên project).
- Dòng **010**: "Inbox gộp mọi project, lọc theo project / liên quan tới tôi, nhóm theo project (đã đọc/chưa đọc + chuông đã làm ở 006b)".
- Dòng **019**: giữ; ghi thêm "006b chọn: unlisten vẫn lấy chi tiết và lưu im lặng, theo dõi lại không dịch bù; 019 thêm dịch bù khi listen lại và nút bỏ theo dõi chủ động".
- Dòng **017**: ghi chú phân biệt với "tạm dừng hàng đợi dịch" của 006b.

## Phạm vi
- **Có (A):** read state trên `Issue` (`unreadSince`, `lastTranslatedAt`), handler Tracking cho `TranslationReady`, hàm thuần `readState` (`onTranslationReady`, `markRead(upTo)`, `markUnread(now)`), migration `0008`; API đọc `GET /api/unread`, mở rộng `GET /api/issues` (`unread`, `lastTranslatedAt`) và `GET /api/issues/:id` (`read`); API ghi `POST /api/issues/:id/read`, `POST /api/issues/:id/unread`, `POST /api/unread/mark-all-read`; chuông trên shell (huy hiệu số, dropdown, đánh dấu tất cả); dấu chưa đọc + nút "Đánh dấu đã đọc" trên dòng Inbox; tự đánh dấu khi mở/xem trang issue; nút "Đánh dấu chưa đọc" trên trang issue.
- **Có (B):** `Issue.listening` (unlisten tối thiểu), `trackingDecision` `refresh_silent`, `refreshIssue` chế độ im lặng; `job.cancel_requested_at`, use case `CancelIssueTranslation`, `RelistenIssue`, `PauseQueue`/`ResumeQueue`; worker: tạm dừng, huỷ, issue unlisten chỉ dịch `requested`; `Translator` nhận `signal`, `runClaudeCli` huỷ được + kill cây process trên Windows; migration `0009`; `QueueQuery` + `GET /api/queue`; route `POST /api/issues/:id/cancel-translation`, `POST /api/issues/:id/listen`, `POST /api/queue/pause`, `POST /api/queue/resume`; trang `/queue` + mục sidebar "Hàng đợi"; trên trang issue: hộp "Không theo dõi" + "Theo dõi lại", câu "Hàng đợi dịch đang tạm dừng"; dòng log `[queue] PAUSE|RESUME|CANCEL`, `[translate] CANCEL`; bảng kiểm Windows.
- **Không:** xem mục "Ngoài phạm vi".

## Thiết kế

### A1. Read state (Tracking, `contexts/tracking/domain/read-state.ts`, thuần)
- `IssueReadState { unreadSince: string | null; lastTranslatedAt: string | null }`. `unread ⇔ unreadSince !== null`.
- `onTranslationReady(state, event)`: nếu event có ít nhất một mục với `reason` được tính (`countsAsNewTranslation(reason)`: `new_issue`, `new_comment`, `edited`, và `requested` nếu Câu 2 chốt tính) → `lastTranslatedAt = occurredAt`, `unreadSince = unreadSince ?? occurredAt`; không thì giữ nguyên.
- `markRead(state, upTo: string | null)`: `lastTranslatedAt === null` hoặc `lastTranslatedAt ≤ upTo` (so bằng `Date.parse`) → `unreadSince = null`; ngược lại (bản dịch mới hơn thứ UI đã thấy) → giữ nguyên, trả `{ changed: false, reason: "newer_translation" }`.
- `markUnread(state, now)`: `unreadSince = unreadSince ?? now`; `lastTranslatedAt` giữ nguyên.
- "Thời điểm" hiện trong chuông = `lastTranslatedAt ?? unreadSince` (issue đánh dấu chưa đọc tay mà chưa từng có bản dịch mới sau migration).
- Issue chỉ có mốc (`contentsLoaded = false`) không thể có `TranslationReady` (không có nội dung) và không có nút; API đánh dấu trả `409 issue_not_loaded`.

### A2. Handler và use case
- `MarkUnreadOnTranslationReady` (Tracking application, đăng ký cho `TranslationReady` ở composition root, **sau** `RecordToastOnTranslationReady` hay trước đều được — cùng transaction): đọc issue, `onTranslationReady`, ghi. Issue không có → bỏ qua (không ném, để không rollback bản dịch).
- `MarkIssueRead(issueId, upTo)`, `MarkIssueUnread(issueId)`, `MarkAllRead(upTo)` (mọi issue có `unreadSince ≠ null` và `lastTranslatedAt ≤ upTo` hoặc `null`): mỗi cái một `UnitOfWork`; thời gian từ `Clock`.
- `TrackingRepository`: `updateReadState(issueId, state)`, `markAllRead(upTo)`, đọc `listUnread(limit)` (sắp `coalesce(lastTranslatedAt, unreadSince)` giảm dần), `countUnread()`.

### A3. Migration `0008-issue-read-state.sql`
`ALTER TABLE issue ADD COLUMN unread_since TEXT;` + `ADD COLUMN last_translated_at TEXT;` + index `issue_unread ON issue (unread_since) WHERE unread_since IS NOT NULL`. Mọi issue có sẵn = đã đọc.

### A4. API (đều qua `createApiRouter`, `tool: "translator"`)
| Route | access | Vào | Ra |
|---|---|---|---|
| `GET /api/unread` | read | – | `{ count, items: [{ id, repo, number, titleSource, titleTranslation: { text, stale } \| null, projectTitle: string \| null, at }], asOf }`; `items` tối đa 20, mới nhất trước; `asOf` = giờ `Clock` lúc đọc |
| `GET /api/issues` | read | – | mỗi dòng thêm `unread: boolean`, `lastTranslatedAt: string \| null` (không đổi trường cũ, không đổi thứ tự) |
| `GET /api/issues/:id` | read | – | thêm `read: { unread, lastTranslatedAt }`; (B) thêm `listening: boolean`, `queuePaused: boolean` |
| `POST /api/issues/:id/read` | write | `{ upTo: string \| null }` | `{ unread }`; 404 `issue_not_found`, 409 `issue_not_loaded`, 400 `invalid_input` |
| `POST /api/issues/:id/unread` | write | `{}` | `{ unread: true }`; 404 / 409 như trên |
| `POST /api/unread/mark-all-read` | write | `{ upTo: string }` | `{ marked: n }` |

Read model `UnreadQuery` (`queries/unread.ts`, ADR-0013): Tracking (issue + title + `TrackedProject.title`) + Translation (bản dịch title), như `IssueListQuery`.

### A5. Web
- Shell: chuông (component ở `app/shell/`, dữ liệu qua hook của tool khai báo trong `ToolDefinition`, phản biện 9), hiện trên mọi trang kể cả trang không tìm thấy và cửa sổ hẹp. Huy hiệu ẩn khi 0 hoặc lỗi tải; > 99 hiện "99+" (hàm thuần `bellCountLabel`). Dropdown: dạng disclosure (`button` `aria-expanded` + `aria-controls`, panel chứa danh sách link), Esc / bấm ngoài thì đóng, focus về nút. Bấm mục → `/issues/:id` (trang tự đánh dấu đã đọc) và đóng dropdown.
- Inbox (`features/inbox`): dòng chưa đọc có dấu (không chỉ màu: chấm + chữ cho trình đọc màn hình) và nút "Đánh dấu đã đọc" (`upTo = lastTranslatedAt` của dòng). Dòng đã đọc không có nút.
- Trang issue (`features/issue-reader`): hook `useAutoMarkRead` (gửi `read` khi `unread` và tab hiện, trừ khi người dùng vừa đánh dấu chưa đọc trong lượt xem này), nút "Đánh dấu chưa đọc" (khi đã đọc) / "Đánh dấu đã đọc" (khi đang chưa đọc do người dùng tự đánh dấu). Chỉ khi issue đã tải nội dung.

### B1. Huỷ / dừng (ADR-0020)
- Use case `CancelIssueTranslation(issueId)` (Translation phía app) trong **một** `UnitOfWork`: xoá job `queued`/`failed` của issue, đặt `cancel_requested_at = now` cho job `running`; rồi (cùng transaction) unlisten issue. Translation không ghi bảng Tracking → unlisten đi qua **event**: phát `IssueTranslationCancelled { projectId, issueId, occurredAt }` (`shared/events/translation-events.ts`), Tracking nghe và đặt `listening = 0` (ADR-0011, cùng transaction). Sau commit: `worker.abort(jobId)` (gọi `AbortController` của job đang chạy, nếu worker này đang giữ) + `nudge()`.
  - Phương án khác đã cân nhắc: route gọi hai use case của hai context trong một `UnitOfWork` — không có tiền lệ, và trộn điều phối vào tầng HTTP. Chọn event.
- Worker: giữ `Map<jobId, AbortController>`; truyền `signal` cho `translator.translate`. Sau khi `translate` xong **hoặc** lỗi: đọc lại job trong transaction; `cancelRequestedAt ≠ null` → `drop` (không ghi `content_translation`, không `TranslationReady`, không `EngineRunRecord` khi lỗi do abort), outcome `cancelled`.
- `recover`: job `running` có `cancel_requested_at` → xoá.
- Runner `runClaudeCli({ …, signal })`: `signal.aborted` trước khi spawn → ném ngay; abort khi đang chạy → kill (Windows: `taskkill /PID <pid> /T /F`, không shell; nơi khác `SIGKILL`) → `CliRunFailure("aborted")`. Nhánh timeout dùng chung hàm kill.

### B2. Unlisten tối thiểu (Tracking)
- `Issue.listening: boolean | null` (cột `issue.listening INTEGER NULL CHECK (listening IN (0,1))`), hiệu lực `issue.listening ?? true` (project listen là 018).
- `trackingDecision` thêm input `listening` của issue đã lưu: đã lấy mốc, mở, đã biết, `updatedAt > M`, unlisten → `refresh_silent` (lấy chi tiết; `needsDetails` = true). Đóng → giữ `skip_closed`.
- `refreshIssue({ silent })`: như `refresh` nhưng không phát event; mốc tiến; `contentsLoaded = true`. `LoadIssueOnDemand` truyền `silent` khi issue unlisten.
- `RelistenIssue(issueId)`: `listening = NULL`; không event, không job.

### B3. Tạm dừng
- `QueuePauseStore` (port Translation, adapter `SettingStore` khoá `translation.queuePaused`, giá trị `"1"`; không có khoá = chạy). `TranslationWorker.pump()` kiểm `paused()` trước khi `claimNext`; đọc lỗi → coi như **không** tạm dừng và log `[translate] ERROR internal` (không làm hàng đợi kẹt vì lỗi đọc). Cần quyết: đọc lỗi coi như không tạm dừng (đề xuất) hay tạm dừng.
- `PauseQueue` / `ResumeQueue` (idempotent), log `[queue] PAUSE` / `[queue] RESUME`; resume → `nudge()`.

### B4. Migration `0009-issue-listening-job-cancel.sql`
`ALTER TABLE issue ADD COLUMN listening INTEGER CHECK (listening IN (0, 1));` + `ALTER TABLE job ADD COLUMN cancel_requested_at TEXT;`.

### B5. API và trang hàng đợi
| Route | access | Ra |
|---|---|---|
| `GET /api/queue` | read | `{ paused, running: [Row], queued: [Row], failed: [Row] }`, `Row = { jobId, issueId, repo, number, titleSource, titleTranslation, projectTitle, items: n, reasons: JobItemReason[], attempts, maxAttempts, startedAt?, nextAttemptAt?, lastError?, cancelling: boolean, createdAt }`; `queued` theo thứ tự worker sẽ lấy (priority giảm dần, `createdAt`, `id`); job `queued` có `lastError` = "thử lại lúc …" |
| `POST /api/issues/:id/cancel-translation` | write | `{ cancelledQueued, cancelledRunning }`; 404 `issue_not_found`; idempotent (gọi lại → 0, 0; issue vẫn unlisten) |
| `POST /api/issues/:id/listen` | write | `{ listening: true }`; 404 |
| `POST /api/queue/pause` / `resume` | write | `{ paused }` |
- Web `features/queue`: route `/queue`, mục sidebar "Hàng đợi" (`nav-queue`, `activeOn: ["/queue"]`), ba nhóm, rỗng, tạm dừng, lỗi tải / lỗi làm mới (theo `usePolledQuery`, 3 giây), nút theo hàng, xác nhận trước khi Huỷ/Dừng (Câu 11).

## Acceptance criteria
Dữ liệu chung: project giả `fake/org/1` tên "Fake Project"; issue A `I_A` = `acme/web#12`, title `ログイン画面が崩れる`; `FakeTranslator` trả `"[vi] " + text`. Mọi test e2e đặt `page.clock.setFixedTime` và `harness.setClock`. Copy và `data-testid` dưới đây là **đề xuất**; bản chốt ở mục UI sau GATE 2 (e2e-writer dùng bản chốt).

### Phần A — đã đọc / chưa đọc + chuông

```gherkin
Scenario: AC-A1 Issue mới đã dịch thì chưa đọc, hiện trên chuông
  Given sau reset, lấy mốc rồi poll thấy issue mới A, runTranslation (giờ 2026-12-01T03:00:00Z)
  When tôi mở "/"
  Then nút chuông "bell" có huy hiệu "bell-count" = "1", mô tả truy cập "1 issue chưa đọc"
  When tôi bấm chuông
  Then "bell-panel" hiện, có đúng một "bell-item" data-issue-id "I_A" chứa "[vi] ログイン画面が崩れる", "Fake Project" và giờ "10:00" (giờ trình duyệt +07:00 như 008 AC-25)
  And dòng "issue-row" của A trong Inbox có dấu chưa đọc ("issue-row-unread") và nút "Đánh dấu đã đọc"

Scenario: AC-A2 Comment mới được dịch làm issue đã đọc thành chưa đọc lại
  Given A đã dịch và đã đọc (đã mở trang A)
  And GitHub có comment mới trên A, runPoll, runTranslation
  When tôi ở "/"
  Then "bell-count" = "1" trong vòng 10 giây và dòng A có "issue-row-unread"

Scenario: AC-A3 Nội dung sửa được dịch lại thì chưa đọc (không có toast)
  Given A đã dịch, đã đọc
  And body của A trên GitHub bị sửa, runPoll, runTranslation
  Then "bell-count" = "1"
  And harness.toasts() chỉ có toast issue mới ban đầu của A (không thêm toast)

Scenario: AC-A4 Những thứ không làm chưa đọc
  Given issue E chỉ có mốc; issue B cũ có comment mới (title/body cũ lưu im lặng) và job của B lỗi hẳn (failTranslations 1 input_too_large, runTranslation); issue C mới đang chờ dịch (chưa runTranslation)
  When tôi mở "/"
  Then không có "bell-count", và mở chuông thấy "bell-empty" "Không có issue chưa đọc."
  And không dòng Inbox nào có "issue-row-unread"

Scenario: AC-A5 Dịch ngay xong thì chưa đọc (chờ Câu 2)
  Given issue B cũ đã đọc, có nội dung "Chưa dịch"
  When tôi bấm "Dịch ngay" trên trang B, rời sang "/", rồi runTranslation
  Then "bell-count" = "1" và mục của B có title "[vi] …"

Scenario: AC-A6 Dữ liệu có sẵn khi nâng cấp đều đã đọc (unit, migration)
  Given app.db ở schema 0007 có 3 issue đã dịch
  When chạy migration 0008
  Then countUnread() = 0 và mọi issue có unreadSince = null, lastTranslatedAt = null

Scenario: AC-A7 Mở trang issue là đã đọc (kể cả từ URL của toast)
  Given A chưa đọc
  When tôi mở "/issues/I_A" trực tiếp (như bấm toast)
  Then trong vòng 10 giây "bell-count" biến mất
  When tôi về "/"
  Then dòng A không có "issue-row-unread" và không có nút "Đánh dấu đã đọc"

Scenario: AC-A8 Bản dịch mới tới khi đang xem trang thì tự đã đọc
  Given tôi đang ở trang A (đã đọc)
  When GitHub có comment mới, runPoll, runTranslation
  Then trong vòng 10 giây comment mới hiện bản Việt
  And sau đó "bell-count" không hiện (đợi thêm một nhịp làm mới 3 giây vẫn không hiện)

Scenario: AC-A9 Đánh dấu chưa đọc trên trang issue
  Given tôi đang ở trang A (đã đọc)
  When tôi bấm "Đánh dấu chưa đọc" ("issue-mark-unread")
  Then "bell-count" = "1" và trang không tự đánh dấu lại đã đọc (sau 2 nhịp làm mới vẫn "1")
  And nút đổi thành "Đánh dấu đã đọc" ("issue-mark-read"); bấm thì "bell-count" biến mất
  When tôi đánh dấu chưa đọc lần nữa rồi tải lại trang A
  Then "bell-count" biến mất (mở trang là đã đọc)

Scenario: AC-A10 Đánh dấu đã đọc từ dòng Inbox
  Given A và D chưa đọc
  When ở "/" tôi bấm "Đánh dấu đã đọc" trên dòng A
  Then URL vẫn là "/", dòng A hết "issue-row-unread", dòng D vẫn còn, "bell-count" = "1"
  And bấm vào phần title của dòng A vẫn mở "/issues/I_A" (link cả hàng còn hoạt động)

Scenario: AC-A11 Đánh dấu tất cả đã đọc từ chuông
  Given A, D chưa đọc
  When tôi mở chuông và bấm "Đánh dấu tất cả đã đọc" ("bell-mark-all-read")
  Then "bell-count" biến mất, panel hiện "bell-empty", Inbox không còn dòng chưa đọc
  And "bell-mark-all-read" không hiện khi không có mục chưa đọc

Scenario: AC-A12 Đánh dấu không nuốt bản dịch đến sau (unit, use case + repository)
  Given A chưa đọc với lastTranslatedAt = T1; danh sách chuông đọc lúc asOf = T1
  And sau đó một TranslationReady của A lúc T2 > T1 được commit
  When MarkAllRead(upTo = T1) và MarkIssueRead(A, upTo = T1)
  Then A vẫn chưa đọc (lastTranslatedAt = T2)
  And MarkIssueRead(A, upTo = T2) thì A đã đọc; upTo = null với lastTranslatedAt = null thì đã đọc

Scenario: AC-A13 Chuông có nhiều mục
  Given 22 issue mới đã dịch (chưa đọc), thời điểm khác nhau
  When tôi mở chuông
  Then "bell-count" = "22", panel có đúng 20 "bell-item" mới nhất trước, và câu "Còn 2 issue chưa đọc khác."
  And (unit) bellCountLabel(0) = null, (99) = "99", (100) = "99+"

Scenario: AC-A14 Chuông ở mọi trang, đóng mở bằng bàn phím
  Given A chưa đọc
  Then "bell" hiện ở "/", "/issues/I_D", "/status", "/queue" (sau vòng B), "/khong-co/trang-nay" và ở cửa sổ 720px
  When tôi focus "bell" và nhấn Enter
  Then "bell" có aria-expanded "true", panel hiện
  When nhấn Escape
  Then panel ẩn, focus ở "bell", aria-expanded "false"
  When mở lại và bấm mục A
  Then URL là "/issues/I_A" và panel đóng

Scenario: AC-A15 Lỗi tải chuông và lỗi đánh dấu không làm hỏng trang
  Given A chưa đọc
  And mọi request "/api/unread" bị chặn (page.route abort)
  When tôi mở "/"
  Then không có "bell-count", Inbox vẫn hiện bình thường
  When mở chuông
  Then panel hiện "bell-error" "Không tải được danh sách chưa đọc."
  Given bỏ chặn "/api/unread", chặn mọi "POST /api/issues/*/read"
  When tôi mở trang A
  Then trang A hiện đầy đủ, không có role="alert" nào trên trang, "bell-count" vẫn "1"

Scenario: AC-A16 API đánh dấu (unit, Hono app.request)
  Then POST /api/issues/khong-co/read → 404 issue_not_found; issue chỉ có mốc → 409 issue_not_loaded
  And upTo không phải ISO → 400 invalid_input; thiếu Content-Type json → 415
  And GET /api/unread, GET /api/issues, GET /api/issues/:id không đổi read state (gọi nhiều lần, countUnread không đổi)
  And api-route.test.ts có 4 route mới với { tool: "translator", access } đúng

Scenario: AC-A17 Handler TranslationReady (unit)
  Given issue A đã đọc
  When TranslationReady { reasons: [edited] } lúc T
  Then unreadSince = T, lastTranslatedAt = T
  When TranslationReady thứ hai lúc T2
  Then unreadSince giữ T, lastTranslatedAt = T2
  And TranslationReady cho issue không có trong bảng: không ném, transaction của worker commit
  And (theo Câu 2) TranslationReady chỉ có mục requested: tính / không tính
```

### Phần B — trang hàng đợi, huỷ, dừng, tạm dừng, unlisten

```gherkin
Scenario: AC-B1 Trang hàng đợi liệt kê ba nhóm
  Given issue A đang dịch (holdTranslations + startTranslation), issue D đang chờ, issue F đang chờ thử lại (failTranslations 1 timeout rồi runTranslation), issue G lỗi hẳn input_too_large
  When tôi bấm "Hàng đợi" ("nav-queue") trên sidebar
  Then URL là "/queue", "nav-queue" có aria-current "page", "nav-inbox" không có
  And nhóm "queue-running" có một "queue-row" data-issue-id "I_A" với title "ログイン画面が崩れる" (chưa dịch: title Nhật) và "acme/web#12", giờ bắt đầu
  And nhóm "queue-waiting" có D rồi F theo thứ tự worker sẽ lấy; F có "Thử lại lúc …" và mã "timeout"
  And nhóm "queue-failed" có G với lý do "nội dung quá dài"
  And bấm title của hàng A mở "/issues/I_A"

Scenario: AC-B2 Hàng đợi rỗng
  Given không có job nào
  When tôi mở "/queue"
  Then "queue-empty" hiện "Hàng đợi trống."

Scenario: AC-B3 Huỷ job đang chờ thì issue thôi được theo dõi
  Given D đang chờ dịch
  When ở "/queue" tôi bấm "Huỷ" trên hàng D và xác nhận
  Then hàng D biến mất; runTranslation trả ok = 0
  When tôi mở trang D
  Then có hộp "issue-unlistened" "Không theo dõi" với nút "Theo dõi lại", các khối "Chưa dịch"
  Given GitHub có comment mới trên D, runPoll, runTranslation
  Then trang D (tự làm mới) hiện comment mới bằng tiếng Nhật, nhãn "Chưa dịch"
  And không có toast mới, "bell-count" không hiện

Scenario: AC-B4 Dừng job đang dịch
  Given A đang dịch (holdTranslations + startTranslation)
  When ở "/queue" tôi bấm "Dừng" trên hàng A và xác nhận
  Then hàng A biến mất trong vòng 10 giây (không cần releaseTranslations)
  When releaseTranslations rồi runTranslation
  Then trang A không có bản Việt nào ("issue-title-vi" không có), có "issue-unlistened"
  And harness.toasts() rỗng, "bell-count" không hiện

Scenario: AC-B5 Huỷ job lỗi và Dịch lại job lỗi
  Given G và H lỗi hẳn (failTranslations input_too_large)
  When ở "/queue" tôi bấm "Dịch lại" trên hàng G
  Then G chuyển sang nhóm "queue-waiting"; runTranslation → trang G có bản Việt
  When tôi bấm "Huỷ" trên hàng H và xác nhận
  Then H biến mất khỏi "/queue" và trang H có "issue-unlistened"

Scenario: AC-B6 Huỷ tác động cả issue (job đang dịch + job chờ của cùng issue)
  Given A đang dịch, và A có thêm job chờ (comment mới, runPoll trong lúc A còn giữ)
  When tôi Dừng hàng A
  Then cả hai job của A biến mất khỏi "/queue"; release + runTranslation không tạo bản dịch nào cho A

Scenario: AC-B7 Theo dõi lại
  Given D đã bị huỷ (unlisten) và có comment X mới trong lúc unlisten (đã lưu im lặng)
  When trên trang D tôi bấm "Theo dõi lại"
  Then "issue-unlistened" biến mất, comment X vẫn "Chưa dịch" và nút "Dịch ngay" hiện (không tự dịch bù)
  Given GitHub có comment Y mới trên D, runPoll, runTranslation
  Then comment Y có bản Việt, X vẫn "Chưa dịch"

Scenario: AC-B8 Dịch ngay issue đang unlisten
  Given D đang unlisten, có nội dung "Chưa dịch"
  When tôi bấm "Dịch ngay" trên trang D rồi runTranslation
  Then mọi khối của D có bản Việt, D vẫn có "issue-unlistened"
  And harness.toasts() không thêm toast

Scenario: AC-B9 Huỷ khi process không dừng được vẫn không hiện kết quả (unit, worker)
  Given job J đang chạy với Translator giả bỏ qua signal và CachingTranslator thật trên cache SQLite
  When CancelIssueTranslation(issue của J), rồi Translator trả kết quả
  Then J bị xoá, không có content_translation, không TranslationReady, log "[translate] CANCEL job=<id> ms=<n>"
  And cache có bản dịch: theo dõi lại + Dịch ngay chạy job với engine=skipped

Scenario: AC-B10 Tạm dừng và bật lại hàng đợi
  Given D đang chờ dịch
  When ở "/queue" tôi bấm "Tạm dừng hàng đợi" ("queue-pause")
  Then "queue-paused" hiện "Hàng đợi dịch đang tạm dừng. Việc dịch đã xếp hàng vẫn được giữ."
  And runTranslation trả ok = 0, remaining = 1; GitHub có issue mới E, runPoll → E vào nhóm đang chờ
  When tôi bấm "Bật lại" ("queue-resume") rồi runTranslation
  Then D và E được dịch, "queue-paused" biến mất

Scenario: AC-B11 Tạm dừng không cắt job đang dịch
  Given A đang dịch (hold + startTranslation)
  When tôi tạm dừng hàng đợi, rồi releaseTranslations và runTranslation
  Then A có bản Việt; job chờ khác vẫn chờ

Scenario: AC-B12 Trang issue báo khi hàng đợi đang tạm dừng
  Given hàng đợi tạm dừng và D có nội dung "Đang chờ dịch"
  When tôi mở trang D
  Then có "issue-queue-paused" chứa "Hàng đợi dịch đang tạm dừng" và link "Hàng đợi" tới "/queue"
  And trang A (không có job chờ) không có "issue-queue-paused"

Scenario: AC-B13 Tạm dừng bền qua khởi động lại (unit, lifecycle + worker)
  Given translation.queuePaused = "1" trong setting
  When dựng lại deps nhánh thật trên cùng dataDir, onListening
  Then in "[queue] START recovered=0 queued=<n> failed=<n> paused=1" và worker không claim job nào
  And recover xoá job running có cancel_requested_at, không trả về queued

Scenario: AC-B14 Quyết định theo dõi khi unlisten (unit, domain + PollCycle + LoadIssueOnDemand)
  Given issue đã biết, mở, unlisten, updatedAt > mốc
  Then trackingDecision = refresh_silent; issue đóng + unlisten = skip_closed; listening null = refresh như cũ
  And PollCycle lưu comment mới, mốc tiến, contentsLoaded = true, không ContentChanged
  And LoadIssueOnDemand với issue unlisten: lưu, không event

Scenario: AC-B15 Runner huỷ được (unit, fake-claude-cli mode hang)
  When runClaudeCli với signal bị abort sau khi spawn
  Then promise reject CliRunFailure reason "aborted" trong < 2 giây, process giả đã chết, thư mục tạm bị xoá (hoặc lỗi xoá bị nuốt)
  And signal đã abort trước khi gọi: không spawn
  And ClaudeCliTranslator nhiều lần gọi con: abort giữa chừng thì không gọi con tiếp theo
  And Translator không có signal (tool dịch chat) chạy như cũ (test hiện có xanh)
  And trên Windows lệnh kill là taskkill /PID <pid> /T /F, không shell (unit với platform tiêm vào)

Scenario: AC-B16 Bảng kiểm Windows (thủ công, máy thật)
  Given pnpm start với issue dài đang dịch (thấy "[translate]" chưa ra)
  When bấm Dừng ở /queue
  Then Task Manager không còn process claude/node con của lần dịch đó trong vòng 5 giây, log có "[translate] CANCEL", không có toast
  And Tạm dừng → khởi động lại app → "[queue] START … paused=1"

Scenario: AC-B17 API hàng đợi (unit, Hono app.request)
  Then cancel-translation cho issue không có → 404; gọi hai lần → lần hai { cancelledQueued: 0, cancelledRunning: 0 }
  And thiếu Content-Type json → 415 cho cả 4 route ghi mới
  And GET /api/queue không đổi dữ liệu; api-route.test.ts có route mới
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-A1 … AC-A5, AC-A7 … AC-A11, AC-A13 (phần UI), AC-A14, AC-A15 | e2e | `e2e/specs/006b-read-state.spec.ts` (vòng 1) |
| AC-A6 | unit | `apps/app/src/shared/infrastructure/sqlite/migrations.test.ts` (hoặc test repository) |
| AC-A12, AC-A17 | unit | `apps/app/src/contexts/tracking/domain/read-state.test.ts`, `…/application/mark-read.test.ts`, `…/infrastructure/sqlite-tracking-repository.test.ts` |
| AC-A13 (`bellCountLabel`) | unit | `apps/app/web/src/…/bell-count-label.test.ts` |
| AC-A16 | unit | `apps/app/src/server/app.test.ts`, `api-route.test.ts` |
| AC-B1 … AC-B8, AC-B10 … AC-B12 | e2e | `e2e/specs/006b-translation-queue.spec.ts` (vòng 2) |
| AC-B9, AC-B13 | unit | `apps/app/src/contexts/translation/application/translation-worker.test.ts`, `lifecycle.test.ts` |
| AC-B14 | unit | `tracking-decision.test.ts`, `poll-cycle.test.ts`, `load-issue-on-demand.test.ts` |
| AC-B15 | unit | `packages/core-translate/src/infrastructure/claude-cli/claude-cli-runner.test.ts`, `claude-cli-translator.test.ts` |
| AC-B16 | thủ công | bảng kiểm trong `docs/spikes/diagnose.md` (mục mới "Kiểm hàng đợi: dừng, tạm dừng") |
| AC-B17 | unit | `apps/app/src/server/app.test.ts`, `api-route.test.ts` |
| E2E đã khoá 008, 009, 011, smoke | e2e (giữ xanh, không sửa) | phản biện 10 |

## Tác động domain
- **Thuật ngữ mới** (đã thêm vào `ubiquitous-language.md`, đánh dấu 006b draft): Chưa đọc (`unread` / `unreadSince`), Bản dịch mới (`lastTranslatedAt`, `countsAsNewTranslation`), Đánh dấu đã đọc (`markRead(upTo)`), Đánh dấu chưa đọc (`markUnread`), Chuông (`Bell`, `UnreadQuery`), Trang hàng đợi (`QueuePage` `/queue`, `QueueQuery`), Huỷ dịch issue (`CancelIssueTranslation`, `IssueTranslationCancelled`), Yêu cầu huỷ (`cancelRequestedAt`), Tạm dừng hàng đợi dịch (`queuePaused`), Theo dõi lại (`RelistenIssue`), Làm mới im lặng (`refresh_silent`).
- **Aggregate / invariant / event:**
  - `Issue` (Tracking): thêm read state (`unreadSince`, `lastTranslatedAt`) thay cho `readAt (010)` trong doc; `listening` có thật (0/NULL). Invariant mới: chỉ `TranslationReady` (theo `countsAsNewTranslation`) hoặc người dùng làm issue chưa đọc; đánh dấu đã đọc không xoá bản dịch mới hơn `upTo`. Unlisten → poll lưu im lặng, không event.
  - `TranslationJob`: `cancelRequestedAt`; job đang huỷ không bao giờ ghi `content_translation`/phát `TranslationReady`; `recover` xoá job đang huỷ. Worker: tạm dừng → không claim; issue unlisten → chỉ mục `requested`.
  - Event mới `IssueTranslationCancelled { projectId, issueId, occurredAt }` (Translation → Tracking). Tracking nghe thêm `TranslationReady`.
- **Port mới hoặc đổi:** `Translator.translate(request, { signal? })` (core-translate, tuỳ chọn); `runClaudeCli` nhận `signal`, `CliFailureReason` thêm `aborted`; `IssueContentReader` trả `listening`; `TrackingRepository` thêm đọc/ghi read state và `setListening`; `TranslationJobRepository` thêm `cancelForIssue`, `listQueue()`; port `QueuePauseStore`.
- **ADR cần viết:** **ADR-0020** (Proposed, đã viết nháp): huỷ/dừng/tạm dừng hàng đợi dịch — `AbortSignal` qua port `Translator`, kill cây process trên Windows, huỷ ghi DB trước (cột `cancel_requested_at`), unlisten qua event. Ghi nhận thêm vào ADR-0017 (chuông trong shell lấy dữ liệu qua `ToolDefinition`), ADR-0012 (cập nhật 006b), ADR-0018 (`refreshIssue` im lặng) khi implement.

## UI (nếu có)
### Phần A (vòng 1) — chốt GATE 2, 2026-12-02 (orchestrator duyệt thay user, D6–D8)
- **Canvas:** https://claude.ai/artifact/DTfWd2WgTBHGhfkXEnsUyU (artifact riêng tư, HTML/CSS chỉ dùng token từ `tokens.json`; Design Artifact gắn design system không dùng được trong phiên này — D6). Artboard: Inbox 1280 + chuông có số; chuông mở; các trạng thái dropdown; huy hiệu; 720px; trang issue đã đọc / sau "Đánh dấu chưa đọc" / đang gửi + lỗi; trạng thái dòng Inbox; theme tối; luồng bàn phím.

**Bố cục**
- **Chuông** ở hàng thương hiệu của sidebar, sau "Bridge Tools" (`margin-left:auto`), **ngoài** `nav` và ngoài list "Công cụ". Nút icon-only `--control-h`, không nền, icon `--ink-muted`; hover/đang mở nền `--surface-2`, icon `--ink`. Huy hiệu `bell-count`: pill `--radius-pill`, nền `--ai`, chữ `--on-ai`, `.t-label`, viền 2px `--surface-1`, đè góc trên phải icon. < 900px: chuông ở mép phải thanh trên (sau nav), panel neo mép phải.
- **Dropdown `bell-panel`**: `position:absolute` (không đẩy layout, giữ 008 AC-32), nền `--bg`, viền `--border`, `--radius-lg`, `--shadow-popover`, rộng 360px (720px: `min(360px, 100vw − 32px)`), cao tối đa `min(480px, 100vh − 96px)`, danh sách tự cuộn. Đầu: tiêu đề (`<p>`, `.t-ui` 600) + nút ghost "Đánh dấu tất cả đã đọc". Mục là link: dòng 1 title Việt (`.t-body`, cắt 2 dòng, `lang="vi"`; chưa dịch → nhãn JA + title Nhật `lang="ja"`), dòng 2 meta `.t-meta` `--ink-muted`: tên project · `repo#number` · `<time>` (`formatTime`). Chân: "Còn N…", viền trên `--border-subtle`.
- **Dòng Inbox** `li[data-testid=issue-row][data-issue-id]`, lưới `minmax(0,1fr) auto`: cột 1 là link cả hàng (chấm 8px `--ai` = `issue-row-unread` có chữ sr-only "Chưa đọc", title, meta); cột 2 là nút ghost "Đánh dấu đã đọc" — **anh em** của link, không nằm trong `<a>`, mép phải. Dòng chưa đọc: title `.t-body-strong`. Dòng đã đọc: không chấm (giữ ô 8px), không nút. Hover trên `li` (`--surface-2`).
- **Trang issue**: nút ghost trong `TopbarActions`, trước nhóm "Hiển thị": "Đánh dấu chưa đọc" (`issue-mark-unread`) ↔ "Đánh dấu đã đọc" + IconCheck (`issue-mark-read`); cùng một `<button>` đổi nhãn + testid (focus không mất); chỉ hiện khi `contentsLoaded`; theo `read.unread` của server.
- **Sửa theo user (2026-12-02, D9):** nút trên dòng Inbox và nút trên trang issue là **nút chỉ có icon + tooltip**, không hiện chữ. Dòng Inbox: `IconCheck`; trang issue: `IconCheck` khi đang đã đọc → bấm thành chưa đọc dùng icon chấm/`IconMailUnread` (implementer chọn icon trong `shared/ui/Icons.tsx`, thêm nếu thiếu). Tên truy cập qua `aria-label` ("Đánh dấu đã đọc" / "Đánh dấu chưa đọc"), tooltip cùng nội dung hiện khi hover **và** khi focus bàn phím (component `Tooltip` trong `shared/ui`, không dùng thuộc tính `title` vì không hiện khi focus). Kích thước nút `--control-h` vuông. Nút "Đánh dấu tất cả đã đọc" trong panel giữ chữ (một nút duy nhất, cần rõ nghĩa).
- Thêm `Button variant="ghost"` (nền trong suốt, chữ `--ai`, hover `--ai-soft`, cao 28px) và `IconBell` vào `shared/ui` (D7). Không thêm token màu; 360px và z-index 10 viết trong CSS Module của chuông.

**Copy chốt**
| Chỗ | Copy |
|---|---|
| `aria-label` nút chuông | Issue chưa đọc |
| `aria-describedby` (sr-only) | `{n} issue chưa đọc` (n thật, kể cả > 99); 0: `Không có issue chưa đọc`; đang tải/lỗi: không mô tả |
| Huy hiệu | `1`…`99`, `99+`; 0 hoặc lỗi lúc chưa có dữ liệu thì ẩn; lỗi làm mới nền thì giữ số cũ |
| Tiêu đề panel | Issue chưa đọc |
| Nút panel | Đánh dấu tất cả đã đọc |
| Chân panel | Còn {n} issue chưa đọc khác. |
| Rỗng | Không có issue chưa đọc. / dòng phụ: Issue có bản dịch mới sẽ hiện ở đây. |
| Lỗi tải | Không tải được danh sách chưa đọc. / dòng phụ: App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại. + nút "Thử lại" |
| Đang tải | Đang tải… |
| Lỗi làm mới nền | Không cập nhật được, đang thử lại… |
| Dấu chưa đọc dòng Inbox (sr-only) | Chưa đọc |
| Nút dòng Inbox | Đánh dấu đã đọc |
| Nút trang issue | Đánh dấu chưa đọc / Đánh dấu đã đọc |
| Lỗi khi người dùng bấm đánh dấu (dòng, trang, panel) | Không đánh dấu được, hãy thử lại. |

**`data-testid`:** `bell`, `bell-count`, `bell-panel`, `bell-list`, `bell-item` (+`data-issue-id`), `bell-more`, `bell-empty`, `bell-error`, `bell-loading`, `bell-refresh-error`, `bell-mark-all-read`, `bell-mark-all-error`, `issue-row-unread`, `issue-row-mark-read`, `issue-row-mark-error`, `issue-mark-unread`, `issue-mark-read`, `issue-mark-error`.

**A11y:** nút chuông `<button type="button" aria-expanded aria-controls="bell-panel" aria-describedby="bell-desc">`, huy hiệu `aria-hidden`. `#bell-panel` luôn trong DOM với `hidden`, nội dung chỉ render khi mở; `role="region"` + `aria-labelledby` tiêu đề (không phải heading: giữ đúng một `h1`, không heading chứa "Inbox"). Danh sách `ul` các link. `bell-error` `role="alert"` (chỉ khi mở panel); lỗi bấm đánh dấu và lỗi làm mới `role="status"`; lỗi tự đánh dấu khi mở trang im lặng (AC-A15). Nút đang gửi `disabled` + `aria-busy="true"`. Bàn phím: Enter/Space mở, focus ở lại nút (disclosure, không bẫy focus); Tab qua nút đánh dấu tất cả rồi từng mục; Esc (ở nút hoặc trong panel) đóng, focus về chuông; bấm ngoài / bấm mục / đổi route thì đóng; sau "Đánh dấu tất cả đã đọc" panel giữ mở ở trạng thái rỗng, focus về chuông. Tên truy cập link dòng chưa đọc bắt đầu bằng "Chưa đọc" (không chỉ dựa vào màu).

### Phần B (vòng 2) — chốt GATE 2, 2026-12-02 (orchestrator duyệt thay user, D14)
- **Canvas:** https://claude.ai/artifact/5EyvvxbGHXHaQPpB1Ymajs. Đây là artifact riêng tư làm bằng HTML/CSS, chỉ dùng token từ `tokens.json`, đã render bằng Chromium. Phiên này không có Design Artifact, giống D6.

**Bố cục**
- **Sidebar:** thêm mục "Hàng đợi" (`nav-queue`, `activeOn: ["/queue"]`, icon `IconQueue`), thứ tự Inbox → Hàng đợi → Tình trạng. Khi hàng đợi đang tạm dừng, mục này có dấu nhỏ `nav-queue-paused` (`aria-hidden`, kèm sr-only "Hàng đợi đang tạm dừng"), dùng biến thể huy hiệu trung tính, không dùng huy hiệu cảnh báo của 009.
- **`/queue`** (`PageLayout`, `queue-page`):
  - Thanh trên: h1 duy nhất "Hàng đợi dịch". Mép phải là một `<button>` đổi qua lại, focus giữ nguyên:
    - đang chạy: `Button secondary` + `IconPause` "Tạm dừng hàng đợi" (`queue-pause`);
    - đang tạm dừng: `Button primary` + `IconPlay` "Bật lại" (`queue-resume`).
  - Khi tạm dừng có `Notice role="status"` (`queue-paused`) ở đầu trang.
  - Ba `section` có `aria-labelledby` tới h2: "Đang dịch ({n})" (`queue-running`), "Đang chờ ({n})" (`queue-waiting`, dùng `ol` có cột số thứ tự `aria-hidden`), "Lỗi ({n})" (`queue-failed`).
  - Hàng đợi có job thì luôn hiện cả ba nhóm; nhóm rỗng có một dòng mờ. Trống hoàn toàn thì chỉ hiện `queue-empty`.
- **Hàng `queue-row`** (`data-issue-id`, `data-job-id`, `data-state` = `running|waiting|failed`, `data-cancelling`):
  - Chỉ title là link tới `/issues/:id`; chưa dịch thì hiện `JaTag` + title Nhật.
  - Meta: `{repo}#{n} · {project} · {n} nội dung · {lý do}`.
  - Cột trạng thái:
    - đang dịch: `StatusBadge translating` "Đang dịch" + "từ HH:mm";
    - đang chờ: "Xếp hàng lúc HH:mm";
    - chờ thử lại: "Dịch lỗi ({lý do})" + "Thử lại lúc HH:mm · `mã` · Đã thử a/max lần" (`queue-row-retry`);
    - lỗi: "Dịch lỗi ({lý do})" + "`mã` · Đã thử a/max lần" (nhãn lấy từ `errorReasonLabel`).
  - Nút là `IconButton` + Tooltip (D9): Dừng `queue-stop` (đang dịch), Huỷ `queue-cancel` (đang chờ), Dịch lại `queue-retry` + Huỷ (lỗi).
  - 720px: dòng đầu là title + nút, dòng sau là trạng thái.
- **Xác nhận tại hàng** (`queue-confirm`, `role="group"`):
  - Gồm tiêu đề, câu giải thích, nút `primary` "Huỷ dịch"/"Dừng dịch" (`queue-confirm-yes`) và nút `ghost` "Giữ lại" (`queue-confirm-no`).
  - Mỗi lúc chỉ một hộp mở. "Dịch lại" không cần xác nhận.
  - Nút kích hoạt có `aria-expanded` + `aria-controls`. Mở hộp thì focus vào "Giữ lại"; Esc hoặc "Giữ lại" đóng hộp và trả focus về nút icon; xác nhận xong thì focus về h2 của nhóm (`tabindex=-1`).
- **Sau khi xác nhận:**
  - Huỷ: hàng biến mất ở lần làm mới kế tiếp.
  - Dừng: hàng ở lại nhóm "Đang dịch" với `data-cancelling="true"` và `queue-row-cancelling` "Đang dừng…" (dòng phụ "Đợi tiến trình Claude thoát"), không còn nút. Job chờ cùng issue biến mất (AC-B6).
- **Trang issue:**
  - `Notice role="note"` (`issue-unlistened`) đặt sau đầu trang, gồm: nhãn "Không theo dõi", câu giải thích, câu nhắc Dịch ngay (chỉ khi có nút Dịch ngay), và `Button secondary` "Theo dõi lại" (`issue-relisten`).
  - Theo dõi lại thành công thì hộp được thay bằng `issue-relisten-done` (`role="status"`, `tabindex=-1`, nhận focus).
  - Khi tạm dừng và issue có nội dung đang chờ: `Notice role="note"` (`issue-queue-paused`, không dùng alert để giữ AC-A15), có link tới `/queue`.
  - Issue vừa đóng vừa không theo dõi thì hiện cả hai hộp, hộp "Đã đóng" trước.
- **Icon mới:** `IconQueue`, `IconPause`, `IconPlay`, `IconStop`, `IconX`, `IconRetry`, `IconEyeOff`. Không cần token mới.

**Copy chốt**
| Chỗ | Copy |
|---|---|
| Mục sidebar / h1 | Hàng đợi / Hàng đợi dịch |
| Nút thanh trên | Tạm dừng hàng đợi / Bật lại |
| h2 | Đang dịch ({n}) / Đang chờ ({n}) / Lỗi ({n}) |
| Dòng phụ nhóm chờ / lỗi | Theo thứ tự app sẽ dịch. / App sẽ dịch lại khi nội dung trên GitHub thay đổi, hoặc khi bạn bấm “Dịch lại”. |
| Nhóm rỗng | Không có issue đang dịch. / Không có issue đang chờ. / Không có job lỗi. |
| Rỗng toàn trang | Hàng đợi trống. / phụ: Nội dung mới hoặc đã sửa trên board sẽ được xếp vào đây để dịch. |
| Đang tải / lỗi tải | Đang tải hàng đợi… / Không tải được hàng đợi · App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại. + “Thử lại” |
| Lỗi làm mới / lỗi tạm dừng | Không cập nhật được, đang thử lại… / Không đổi được trạng thái hàng đợi, hãy thử lại. |
| Hộp tạm dừng | nhãn “Tạm dừng”; **Hàng đợi dịch đang tạm dừng. Việc dịch đã xếp hàng vẫn được giữ.**; phụ: Việc đang dịch vẫn chạy nốt. Issue mới và “Dịch ngay” vẫn được xếp hàng, chỉ chưa dịch cho tới khi bạn bấm “Bật lại”. |
| Nhãn lý do | Issue mới / Bình luận mới / Nội dung đã sửa / Dịch ngay |
| Nút icon (aria-label = tooltip) | Dừng / Huỷ / Dịch lại |
| Xác nhận Huỷ | **Huỷ dịch {repo}#{n}?** Mọi việc dịch của issue này sẽ bị bỏ. App thôi tự dịch issue này cho tới khi bạn bấm “Theo dõi lại” trên trang issue. [Huỷ dịch] [Giữ lại] |
| Xác nhận Dừng | **Dừng dịch {repo}#{n}?** Phần đang dịch sẽ bị bỏ, cùng mọi việc dịch đang chờ của issue này. App thôi tự dịch issue này cho tới khi bạn bấm “Theo dõi lại” trên trang issue. [Dừng dịch] [Giữ lại] |
| Lỗi trên hàng (`queue-row-error`) | Không huỷ được, hãy thử lại. / Không dừng được, hãy thử lại. / Không gửi được yêu cầu dịch lại, hãy thử lại. |
| Hộp không theo dõi | nhãn “Không theo dõi”; Bạn đã huỷ dịch issue này. App vẫn tải nội dung mới từ GitHub nhưng không tự dịch và không báo.; (khi có Dịch ngay) Nút “Dịch ngay” vẫn dịch được nội dung app đang lưu.; [Theo dõi lại]; đang gửi: Đang gửi… |
| Lỗi / xong theo dõi lại | Không theo dõi lại được, hãy thử lại. / nhãn “Đang theo dõi” + Từ giờ nội dung mới của issue này sẽ được dịch và báo như bình thường. |
| Trang issue khi tạm dừng | nhãn “Tạm dừng”; **Hàng đợi dịch đang tạm dừng.** Nội dung “Đang chờ dịch” sẽ được dịch khi bạn bật lại ở trang [Hàng đợi]. |

**`data-testid`:** `nav-queue`, `nav-queue-paused`, `queue-page`, `queue-loading`, `queue-load-error`, `queue-refresh-error`, `queue-pause`, `queue-resume`, `queue-paused`, `queue-pause-error`, `queue-running`, `queue-waiting`, `queue-failed`, `queue-empty`, `queue-row`, `queue-stop`, `queue-cancel`, `queue-retry`, `queue-confirm`, `queue-confirm-yes`, `queue-confirm-no`, `queue-row-cancelling`, `queue-row-retry`, `queue-row-error`, `issue-unlistened`, `issue-relisten`, `issue-relisten-error`, `issue-relisten-done`, `issue-queue-paused`.

**A11y:** mỗi trang một h1, không heading nào chứa chữ "Inbox". Lỗi do người dùng bấm dùng `role="status"`; chỉ lỗi tải trang dùng `role="alert"`. Nút đang gửi có `disabled` + `aria-busy`. Trạng thái luôn có chữ đi kèm. Vì nút xác nhận có chữ "Huỷ dịch"/"Dừng dịch", e2e định vị bằng testid hoặc `exact: true`.

## Ngoài phạm vi
- Lọc Inbox theo project / liên quan tới tôi, nhóm theo project (010); lọc "chỉ chưa đọc" ở Inbox (Câu 6).
- Nút "Bỏ theo dõi" chủ động trên trang issue (không qua huỷ job), listen riêng khi project tắt báo comment, theo dõi thủ công issue đóng, dịch bù khi theo dõi lại (019); unlisten project (018).
- Toast khi issue mới dịch lỗi hẳn; chưa đọc cho job lỗi (Câu 3).
- Chuông gộp nhiều tool (chỉ có một tool); chuông cho người xem khi có auth.
- Sắp xếp lại / đổi ưu tiên job bằng tay; huỷ từng nội dung trong job; lịch sử job đã xong.
- Kill process `claude` khi tắt app (020).
- Đánh dấu chưa đọc theo từng comment.

## Câu hỏi mở
GATE 1 (2026-12-02): user **duyệt hết theo đề xuất** của analyst và giao orchestrator tự quyết các cổng sau (xem "Quyết định của orchestrator").

- [x] 1. **Gộp hay tách.** (a) một spec, một lượt e2e+lock, hai lượt implement, một PR; (b) **một spec, hai vòng** (vòng 1 = A: e2e `006b-read-state.spec.ts` → lock → implement → verify → review → PR; vòng 2 = B tương tự với `006b-translation-queue.spec.ts`) — **đề xuất**: A có giá trị cao, ít rủi ro, merge được trước; B có điểm chưa kiểm chứng trên Windows không chặn A; (c) tách spec: B thành 006d.
- [x] 2. **Dịch ngay (`requested`) xong có làm chưa đọc không?** Đề xuất **có** (bấm rồi rời trang thì chuông báo khi xong; đang xem trang thì tự đã đọc). Không → AC-A5 đảo kết quả.
- [x] 3. **Issue mới dịch lỗi hẳn**: giữ im lặng (không chưa đọc), dựa vào nhóm "Lỗi" của trang hàng đợi — **đề xuất**; hay làm chưa đọc (cần event mới khi job `failed`).
- [x] 4. **Bản dịch mới tới khi đang xem trang**: tự đã đọc, trừ khi vừa bấm "Đánh dấu chưa đọc" trong lượt xem này — **đề xuất**; hay chỉ đánh dấu một lần lúc mở trang (bản dịch tới sau làm chuông sáng dù đang xem).
- [x] 5. **Context sở hữu read state**: **Tracking** (đề xuất, phản biện 8) hay Notification.
- [x] 6. **Số chưa đọc chỉ ở chuông**, không huy hiệu trên `nav-inbox`, Inbox không có lọc "chỉ chưa đọc" (dropdown tối đa 20 + "Còn N issue chưa đọc khác.") — **đề xuất**. Phương án khác: thêm lọc `/?unread=1` và link "Xem tất cả" trong dropdown (+1 AC, đụng phạm vi 010).
- [x] 7. **Issue unlisten khi có thay đổi trên GitHub**: (b) lấy chi tiết, lưu im lặng, mốc tiến — **đề xuất**; (a) bỏ qua như issue đóng (rẻ hơn nhưng nội dung cũ); (c) giữ mốc để dịch bù khi theo dõi lại.
- [x] 8. **Theo dõi lại không tự dịch bù** (nội dung đổi lúc unlisten hiện "Chưa dịch", có Dịch ngay) — **đề xuất**; dịch bù tự động (không toast) để 019.
- [x] 9. **"Huỷ"/"Dừng" theo issue**: huỷ mọi job của issue (chờ + đang dịch + lỗi) và unlisten — **đề xuất**; job lỗi có cả "Dịch lại" và "Huỷ" (Huỷ cũng unlisten). Phương án khác: "Huỷ" job lỗi chỉ xoá lỗi, không unlisten.
- [x] 10. **Tạm dừng hàng đợi**: bền qua khởi động lại, job đang dịch chạy nốt, Dịch ngay không vượt tạm dừng (chỉ xếp hàng, trang issue nhắc) — **đề xuất**.
- [x] 11. **Xác nhận trước Huỷ/Dừng** (vì kèm unlisten, và Dừng bỏ công dịch đang chạy) — **đề xuất có** (hộp xác nhận nhỏ ngay tại hàng, không modal toàn trang; designer chốt).
- [x] 12. **Phương án lùi nếu kill cây process không ăn trên Windows** (AC-B16 fail): chấp nhận hành vi lùi đã thiết kế sẵn (lần gọi chạy nốt, chỉ vào cache, không hiện/báo) và ghi vào ADR-0020, không chặn merge vòng 2 — **đề xuất**.

## Cần kiểm chứng
- **Kill cây process `claude` trên Windows** (`taskkill /T /F` từ Node không shell, kể cả khi app chạy từ Task Scheduler; `claude.exe` bản native và `node cli.js`); thư mục tạm `ghit-ai-*` sau khi kill (lỗi xoá đã được nuốt). Cách kiểm: AC-B16. Thêm dòng vào `docs/spikes/diagnose.md`.
- **Claude CLI có sinh process con khi `--tools ""`** hay không (nếu không, `TerminateProcess` process con là đủ). Cách kiểm: Process Explorer trong lúc một job đang chạy (bước 1 của AC-B16).
- `AbortSignal` cho `spawn` của Node (tuỳ chọn `signal` có sẵn) gửi `SIGTERM` mặc định — trên Windows tương đương `TerminateProcess`; đề xuất không dùng `spawn({ signal })` mà tự xử lý để dùng chung hàm kill cây với timeout.

## Kế hoạch implement
Mỗi bước một commit `feat(<ctx>): … (006b)`.

**Vòng 1 — Phần A**
1. Domain Tracking `read-state.ts` (`onTranslationReady`, `countsAsNewTranslation`, `markRead`, `markUnread`) + test. AC-A12, AC-A17 (phần thuần).
2. Migration `0008-issue-read-state.sql`; `TrackingRepository` đọc/ghi read state, `listUnread`, `countUnread`, `markAllRead`; test SQLite `:memory:`. AC-A6.
3. Application: handler `MarkUnreadOnTranslationReady` (lắp vào bus ở composition root, cả fake và thật), use case `MarkIssueRead`/`MarkIssueUnread`/`MarkAllRead`. AC-A17, AC-A12.
4. Read model: `queries/unread.ts`; mở rộng `IssueListQuery` (`unread`, `lastTranslatedAt`) và `IssuePageQuery` (`read`).
5. HTTP: `GET /api/unread`, 3 route ghi, cập nhật `api-route.test.ts`. AC-A16.
6. Web shell: mở rộng `ToolDefinition` (chuông), component chuông + dropdown, `bellCountLabel`; hook dữ liệu trong `tools/translator/features/unread` (tên feature theo ubiquitous language). AC-A1, AC-A11, AC-A13, AC-A14, AC-A15.
7. Web Inbox + trang issue: dấu chưa đọc + nút dòng; `useAutoMarkRead`; nút đánh dấu chưa đọc/đã đọc. AC-A2 … AC-A5, AC-A7 … AC-A10. Chạy lại toàn bộ e2e đã khoá.
8. Docs: ghi nhận ADR-0017, `tracking.md`, CLAUDE.md (trạng thái hiện tại).

**Vòng 2 — Phần B**
9. `core-translate`: `runClaudeCli({ signal })`, hàm kill cây (platform tiêm vào), `CliRunFailure("aborted")`, `ClaudeCliTranslator`/`CachingTranslator`/`FakeTranslator` chuyền `signal`. AC-B15.
10. Migration `0009`; Tracking: `listening`, `trackingDecision` `refresh_silent`, `refreshIssue({ silent })`, `PollCycle`, `LoadIssueOnDemand`, handler `IssueTranslationCancelled`, `RelistenIssue`. AC-B14.
11. Translation phía app: `cancelRequestedAt`, `CancelIssueTranslation` (phát `IssueTranslationCancelled`), worker (AbortController theo job, outcome `cancelled`, unlisten → chỉ `requested`, tạm dừng), `recover`, `QueuePauseStore`, `PauseQueue`/`ResumeQueue`, dòng log; `ScriptedTranslator` tôn trọng `signal`. AC-B9, AC-B13.
12. Read model `queries/queue.ts` + `GET /api/queue` + 4 route ghi (nudge/abort sau commit ở nhánh thật). AC-B17.
13. Web: `features/queue` (`/queue`, mục sidebar), hộp "Không theo dõi" + "Theo dõi lại" và câu tạm dừng trên trang issue. AC-B1 … AC-B8, AC-B10 … AC-B12.
14. Docs: ADR-0020 → Accepted sau review, ADR-0012/0018 cập nhật, `translation.md`, `testing-harness.md` (`ScriptedTranslator` + signal), bảng kiểm Windows trong `docs/spikes/diagnose.md`. AC-B16 do user chạy trên máy thật.

## Quyết định của orchestrator
User (2026-12-02): "Duyệt hết, tôi đang bận nên cứ làm như bạn quyết, tôi sẽ review output cuối, nếu bạn quyết định gì thì hãy ghi ra". Mọi quyết định orchestrator đưa ra thay user được ghi ở đây, user review lúc cuối.

| # | Thời điểm | Cổng | Quyết định | Lý do |
|---|---|---|---|---|
| D1 | 2026-12-02 | GATE 1 | Chọn đề xuất cho cả 12 câu hỏi mở (user duyệt hết) | Theo lời user |
| D2 | 2026-12-02 | GATE 1 | Câu 6: giữ "số chưa đọc chỉ ở chuông", không thêm lọc `/?unread=1` | Thêm lọc chạm danh sách `/` đã khoá ở 008 và phạm vi 010; dropdown 20 mục + "Còn N" đủ cho một project. Nếu dùng thật thấy thiếu → thêm vào 010 |
| D3 | 2026-12-02 | GATE 1 | Câu 7: giữ "unlisten vẫn lấy chi tiết, lưu im lặng, theo dõi lại không dịch bù" | Nội dung luôn mới, Dịch ngay dùng được ngay; dịch bù tự động là phạm vi 019 (ghi trong roadmap) |
| D4 | 2026-12-02 | GATE 1 | Chạy vòng 1 (Phần A) trọn tới PR trước; vòng 2 (Phần B) bắt đầu sau khi PR vòng 1 đã tạo | Câu 1 (b): A không bị B chặn |
| D5 | 2026-12-02 | GATE 1 | Sửa roadmap theo "Đề xuất sửa roadmap" (006b, 010, 019, 017) trong commit spec | Theo quy trình |
| D6 | 2026-12-02 | GATE 2 | Duyệt canvas HTML (artifact riêng tư) thay cho Design Artifact gắn design system | Designer không có tool Design Artifact trong phiên; canvas chỉ dùng token của repo, orchestrator đã render và xem bằng Chromium |
| D7 | 2026-12-02 | GATE 2 | Nhận cả 10 chỗ lệch/thêm của designer: meta có `repo#number`; rỗng/lỗi có dòng phụ + "Thử lại"; thêm trạng thái đang tải, lỗi làm mới, lỗi bấm đánh dấu, đang đánh dấu tất cả; huy hiệu giữ số cũ khi lỗi làm mới; nút trang issue theo `read.unread` của server; title chưa đọc in đậm; thêm `Button variant="ghost"` và `IconBell` | Đều là chi tiết trình bày, không đổi hành vi trong AC; phù hợp quy ước trạng thái của `apps/app/web/CLAUDE.md` |
| D8 | 2026-12-02 | GATE 2 | Testid mới: `issue-row-mark-read`, `bell-more`, `bell-list`, `bell-loading`, `bell-refresh-error`, `bell-mark-all-error`, `issue-row-mark-error`, `issue-mark-error` | E2E cần định vị ổn định |
| D9 | 2026-12-02 | sau GATE 2 | User yêu cầu: nút đánh dấu đã đọc dùng icon + tooltip, không để chữ dài. Áp cho nút dòng Inbox và nút trang issue; giữ chữ cho "Đánh dấu tất cả đã đọc" trong panel; tooltip hiện cả khi focus; `aria-label` giữ tên truy cập | Theo user; nút dòng lặp trên mọi dòng nên chữ gây rối. Giữ chữ ở panel vì là thao tác hàng loạt, cần rõ nghĩa trước khi bấm |
| D10 | 2026-12-02 | GATE 3 | Duyệt 13 e2e Phần A (`e2e/specs/006b-read-state.spec.ts`) và khoá. A6, A12, A16, A17 và nhãn "99+" của A13 kiểm bằng unit khi implement; A14 chưa kiểm `/queue` (vòng 2) | Orchestrator chạy lại: 13 đỏ vì thiếu `bell`/`bell-count`/`issue-row-unread`, không lỗi setup; e2e-writer chạy toàn bộ: 72 test đã khoá vẫn xanh |
| D11 | 2026-12-02 | Implement | Sửa locator helper `readByOpening` trong e2e đã khoá (`.or` khớp 2 phần tử khi issue đã dịch → chỉ lấy `h1`) và re-lock | User đồng ý ("Ok", 2026-12-02); chỉ sửa bộ chọn, không đổi hành vi được kiểm |
| D12 | 2026-12-02 | Review (A) | Sửa 3 should-fix (focus nút trang issue, ubiquitous-language, bảng `shared/ui`) + 4 nit (test migration bền với 0009, `IconButton` busy, `bell-title` luôn có, test AC-A17 qua bus). Để lại các nit: tooltip chưa đóng bằng Esc (WCAG 1.4.13) và `font-size` viết thẳng; `params` của link chuông ép kiểu `as object`; bấm "Đánh dấu đã đọc" khi đang chưa đọc tay gửi 2 POST `read` (idempotent); `listUnread` đọc hết rồi sắp bằng JS; luật "chỉ có mốc" lặp ở hai use case | Không must-fix; các nit để lại vô hại ở quy mô một board, ghi ở đây để xử lý sau |
| D13 | 2026-12-02 | GATE 4 (A) | Tạo PR vòng 1 (Phần A) vào `main`; roadmap ghi "vòng 1 ✅", chưa ✅ cả 006b; spec giữ `approved` tới khi vòng 2 xong | Câu 1 (b): mỗi vòng một PR |
| D14 | 2026-12-02 | GATE 2 (B) | Duyệt canvas Phần B và nhận cả 12 chỗ lệch/thêm của designer. Gồm: nút xác nhận "Huỷ dịch"/"Dừng dịch" (e2e dùng testid); ba nhóm luôn hiện khi có job; thêm "Xếp hàng lúc", "Đã thử a/max", nhãn lý do và số nội dung; `issue-relisten-done` nhận focus; hai hộp khi issue vừa đóng vừa không theo dõi; dấu tạm dừng `nav-queue-paused`; 7 icon mới. Không làm link từ `/status` sang `/queue` | Chi tiết trình bày, không đổi hành vi trong AC. Giữ `nav-queue-paused` vì trạng thái tạm dừng còn nguyên sau khởi động lại nên dễ quên |
| D15 | 2026-12-02 | GATE 3 (B) | Duyệt 11 e2e Phần B (`e2e/specs/006b-translation-queue.spec.ts`) và khoá; `ScriptedTranslator` tôn trọng `AbortSignal` (tham số tuỳ chọn). Không khoá thứ tự giữa job chờ thử lại và job chờ thường trong B1 (spec nói sắp theo priority, `createdAt`, `id`; implementer giữ đúng quy tắc đó). AC-B4 chỉ kiểm hàng biến mất trong 10 s, "Đang dừng…" kiểm bằng unit/không khoá. B9, B13–B15, B17 kiểm bằng unit; B16 do user chạy trên Windows | Orchestrator chạy lại: 11 đỏ vì thiếu `nav-queue`/`queue-*`, phần dựng dữ liệu harness chạy được; e2e-writer chạy toàn bộ: 85 test đã khoá vẫn xanh |
| D16 | 2026-12-02 | Implement (B) | Nhận `StoredIssue.listening?: boolean` (vắng mặt = NULL = đang theo dõi) thay cho `boolean \| null` | Cùng ngữ nghĩa, không phải sửa hàng loạt test dựng `StoredIssue` |
| D17 | 2026-12-02 | Implement (B) | Nhận các quyết định nhỏ của implementer: "Dịch lại" job lỗi giữ reason gốc (issue mới lỗi hẳn được dịch lại thì vẫn toast, vì chưa từng được báo); `cancel-translation` luôn phát event khi issue tồn tại; `[queue] START` chỉ in `paused=1` khi đang tạm dừng; job huỷ đếm vào `skipped`; `drain()` reset tally sau khi trả báo cáo (sửa AC-B11); chờ thử lại không có giờ thì hiện "Thử lại khi tới lượt"; sidebar đọc `GET /api/queue` mỗi 3 giây để biết đang tạm dừng | Không đổi AC; nếu sau này thấy tốn thì thêm endpoint summary |
| D18 | 2026-12-02 | Implement (B) | Sửa hai e2e đã khoá rồi re-lock: AC-B2 thêm `harness` để reset dữ liệu; AC-B6 dòng cuối đổi từ "không có `content-vi`" (bất khả thi vì 008 luôn render khối này) sang "không có `[vi]` trong `content-vi`" | User đồng ý ("Ok", 2026-12-02); chỉ sửa cách kiểm, không đổi hành vi |
| D19 | 2026-12-02 | Review (B) | Sửa must-fix kill cây process (đợi `taskkill` xong mới kill dự phòng; runner settle theo `exit` + grace 300 ms khi đã kill), should-fix AC-B15 (pid ESRCH, thư mục tạm bị xoá), hai nit (import domain Tracking, focus/pending theo hàng). Để lại 2 nit: timer grace không `clearTimeout` khi `close` đến trước (vô hại); ngoài Windows `SIGKILL` không dừng cháu (app chạy Windows) | Review lượt 2 APPROVE; orchestrator xác nhận test "cháu giữ pipe" đỏ trên runner cũ |
| D20 | 2026-12-02 | GATE 4 (B) | **ADR-0020 giữ Proposed** tới khi user chạy bảng kiểm AC-B16 trên Windows thật (kill cây process, Claude CLI có sinh process con không); roadmap đánh dấu 006b ✅ kèm ghi chú này; tạo PR vòng 2 | Rủi ro chính của ADR chưa kiểm chứng; phương án lùi (B9) giữ hành vi đúng dù kill không ăn |

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-02 | Spec draft: 17 AC Phần A + 17 AC Phần B, 12 câu hỏi mở; đề xuất một spec hai vòng (A rồi B); ADR-0020 (Proposed) nháp; cập nhật `ubiquitous-language.md`, `tracking.md`, `translation.md`, `context-map.md` (đánh dấu 006b draft). Chưa sửa roadmap (đề xuất ở mục "Đề xuất sửa roadmap") |
| GATE 1 | 2026-12-02 | User duyệt hết theo đề xuất, giao orchestrator tự quyết các cổng sau (D1–D5). Spec approved |
| 2 Design (A) | 2026-12-02 | Canvas https://claude.ai/artifact/DTfWd2WgTBHGhfkXEnsUyU; GATE 2 orchestrator duyệt (D6–D8); mục UI Phần A chốt |
| 3 E2E (A) | 2026-12-02 | 13 test đỏ đúng lý do; GATE 3 orchestrator duyệt (D10); `pnpm e2e:lock` |
| 4 Implement (A) | 2026-12-02 | Hai lượt implementer (backend bước 1–5, web + docs bước 6–8); dừng vì lỗi locator trong e2e đã khoá → user đồng ý sửa, relock (D11) |
| 5 Verify (A) | 2026-12-02 | Orchestrator chạy `pnpm verify`: 1215 unit, lock OK (7 file), 85 e2e xanh |
| 6 Review (A) | 2026-12-02 | CHANGES_REQUESTED (0 must-fix, 3 should-fix) → sửa (D12) → verify xanh |
| 7 PR (A) | 2026-12-02 | PR vòng 1 (D13). Tiếp: vòng 2 (Phần B) từ bước 2 design |
| 2 Design (B) | 2026-12-02 | Canvas https://claude.ai/artifact/5EyvvxbGHXHaQPpB1Ymajs; GATE 2 orchestrator duyệt (D14) |
| 3 E2E (B) | 2026-12-02 | 11 test đỏ đúng lý do; GATE 3 orchestrator duyệt (D15); `pnpm e2e:lock` |
| 4 Implement (B) | 2026-12-02 | Ba lượt implementer (bước 9–10, 11–12, 13–14); hai e2e đã khoá sai → user đồng ý sửa, relock (D18) |
| 5 Verify (B) | 2026-12-02 | `pnpm verify`: 1267 unit, lock OK (8 file), 96 e2e |
| 6 Review (B) | 2026-12-02 | Lượt 1 CHANGES_REQUESTED (1 must-fix) → sửa → lượt 2 APPROVE (D19) |
| 7 PR (B) | 2026-12-02 | PR vòng 2 (D20) |
