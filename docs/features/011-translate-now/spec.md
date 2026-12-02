# 011 — Dịch ngay + mở issue bằng URL

- Trạng thái: done
- Context: Tracking (mở issue bằng URL: `parseIssueUrl`, use case `LoadIssueOnDemand`, port `GitHubGateway.fetchIssueByNumber`, ADR-0018 Proposed); Translation (phần phía app: use case Dịch ngay, `JobItem.reason = requested`, quy tắc issue đóng của `TranslationWorker`, ADR-0012); đọc Tracking qua port `IssueContentReader` (ACL có sẵn); read model `IssuePageQuery` (ADR-0013); HTTP `POST` đầu tiên của `/api/*` (`{ tool, access: "write" }`, ADR-0017); web `tools/translator/features/issue-reader`
- Cần UI: có

> **Nguồn:** dòng 011 của `docs/product/roadmap.md` (M2, kéo từ M3 ở GATE 1 của 008 ngày 2026-12-01): "Dịch ngay" cho issue chưa có bản dịch (issue cũ, issue đang unlisten, issue đã đóng theo quy tắc close của 005b). Lý do kéo lên: title/body/comment cũ được 005b lưu im lặng nên trang issue hiện "Chưa dịch" mãi (008 phản biện 5, Câu 6). Phụ thuộc 008 (xong) và R1 (xong: TanStack Query + `createApiRouter`).
>
> **GATE 1 (2026-12-02):** user chọn phương án (b): 011 chỉ dịch nội dung **đã có trong DB**, không gọi `gh`. Phần "issue chỉ có mốc" (lấy chi tiết theo yêu cầu) chuyển sang story mới **023 "Backlog: xem toàn bộ issue trên board"** (M3). Các câu hỏi mở đã đóng theo khuyến nghị, không AC nào đổi.
>
> **Đổi phạm vi (user, 2026-12-02, sau GATE 1):** gộp **mở issue bằng URL** vào 011. Luồng: dán URL issue GHES (`https://<GH_HOST>/<owner>/<repo>/issues/<n>`) → app tìm issue → lấy chi tiết từ GitHub theo yêu cầu → mở `/issues/:id` → bấm "Dịch ngay". Phần lấy chi tiết theo yêu cầu (phương án (a) cũ) vì vậy làm ở 011; 023 thu lại chỉ còn trang backlog và dùng lại cơ chế này. Thêm AC-15…AC-25, phản biện 14–21, Câu 11–17 (mở), ADR-0018 (Proposed). AC-1…AC-14 không đổi.

## User story
Là người dùng đọc board tiếng Nhật qua trang issue, tôi muốn bấm một nút để đưa mọi nội dung chưa có bản dịch của issue (title, body, comment cũ được lưu im lặng, bản dịch đã cũ mà không còn job, nội dung dịch lỗi hẳn) vào hàng đợi dịch, kể cả khi issue đã đóng, để đọc được cả issue bằng tiếng Việt mà không phải chờ issue thay đổi trên GitHub. Với issue app mới chỉ ghi mốc (chưa tải nội dung, không có trên danh sách), tôi muốn dán URL issue GitHub để app lấy nội dung về và mở trang của nó, rồi bấm Dịch ngay.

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

### Mở issue bằng URL (thêm sau GATE 1, đã kiểm trong code 2026-12-02)
14. **URL cho `owner/repo/number`, không cho node id; issue chỉ có mốc trong DB lại không có `repo`/`number`.** `markOnly` để `repo`/`number`/`url` = null, nên không tra được trong DB. Port `GitHubGateway` chỉ có `scanProject` và `fetchIssueDetails(nodeIds)` → phải thêm cách tìm theo số. Đề xuất method mới **`fetchIssueByNumber({ repo: "owner/name", number }): Promise<GitHubIssueSnapshot | null>`**: một query GraphQL `repository(owner:, name:) { issue(number:) { …cùng trường như IssueDetails… } }` (owner, name, number là biến GraphQL, qua stdin như ADR-0010), comment > 100 phân trang bằng `IssueComments` có sẵn. `null` = repo hoặc issue không đọc được (không tồn tại / không có quyền / số là PR). Theo quy tắc "port + fake trước": `FakeGitHub` (tra fixture `items` + `extraIssues` theo `repo` + `number`), `fake-gh.mjs` thêm `operationName` mới, chạy chung contract test `github-gateway.contract.ts`. Lỗi phân loại như cũ (`GitHubFailure`); "không tìm thấy" **không** phải lỗi (Cần kiểm chứng hình dạng lỗi `NOT_FOUND` trên GHES, xem mục đó).
15. **Chỉ issue có trên board đang theo dõi.** Bảng `issue` bắt buộc `project_id`, một project duy nhất (013 chưa làm). Issue không có trong bảng `issue` (không trên board, hoặc vừa thêm vào board sau chu kỳ poll gần nhất) → từ chối với thông báo rõ, không lưu gì. Thông báo gợi ý "vừa thêm vào board thì chờ chu kỳ poll sau" (Câu 11).
16. **Đồng bộ với `PollCycle` là phần rủi ro nhất → ADR-0018 (Proposed).** Đã kiểm `poll-cycle.ts`: chu kỳ làm hết `await` (quét, lấy chi tiết) rồi mới mở transaction từng issue, trong transaction **đọc lại issue và tính lại `trackingDecision`**, khác kết quả thì bỏ qua. Đề xuất `LoadIssueOnDemand` theo cùng mẫu: `await fetchIssueByNumber` (ngoài transaction) → một `UnitOfWork.run`: đọc lại issue theo node id, rồi áp **đúng ngữ nghĩa `refresh` của một issue** (dùng chung code với `PollCycle`, tách hàm `apply`/`diffContents` hiện có):
    - Mốc mới = `laterTimestamp(M, snapshot.updatedAt)` (không bao giờ lùi), `contentsLoaded = true`, `repo`/`number`/`url`/`assignees` từ snapshot, **giữ `closed` đã lưu** (snapshot không có `state`/Status của item).
    - Issue **đang mở** và `snapshot.updatedAt > M`: phân loại như poll (`diffContents` với `contentsLoaded` đã lưu và `M`): comment có `createdAt > M` → `ContentChanged(new_comment)`, nội dung đã biết có hash khác → `edited`. Đây chính là việc chu kỳ poll kế tiếp sẽ làm; làm trước thì chu kỳ sau thấy `unchanged` (mốc đã tiến), không phát trùng.
    - Còn lại (issue đóng, hoặc mốc không mới hơn): lưu im lặng (như lần `refresh` đầu của issue chỉ có mốc), không event — khớp 005b "comment phát sinh lúc đóng không tính là mới khi mở lại".
    - **Không bao giờ** `IssueDiscovered` / `new_issue` (issue đã biết) → không toast 007.
    - Tranh chấp: poll commit trước → `LoadIssueOnDemand` đọc lại thấy mốc ≥ snapshot thì không ghi đè (chỉ trả node id); `LoadIssueOnDemand` commit trước → poll đọc lại, `trackingDecision` ra `unchanged` ≠ `refresh` nên bỏ qua (cơ chế có sẵn). `BEGIN IMMEDIATE` tuần tự hoá hai bên. Hai lần mở cùng issue chồng nhau: gộp trong bộ nhớ theo `repo#number` như `PollCycle.run()` (không gọi `gh` hai lần).
    - Phương án bị loại: (1) chỉ lưu nội dung, giữ mốc `M` → chu kỳ sau `refresh`, nội dung đã có hash nên comment mới sau `M` bị coi là cũ (mất `new_comment`); (2) gọi cả `PollCycle` → quét cả board (~3 trang) cho một issue, chậm và không lấy được issue không đổi.
17. **Issue đóng chỉ có mốc lấy chi tiết được** (`fetchIssueByNumber` không áp quy tắc close; adapter không áp quy tắc close theo ADR-0010). Sau khi tải: trang có hộp "Đã đóng", nút Dịch ngay hoạt động như AC-3 (mục `requested`). Câu 5 đã chốt "Dịch ngay không gọi GitHub" vẫn giữ cho **nút**; luồng URL là đường lấy nội dung mới cho issue đóng (Câu 12, Câu 15).
18. **Ô nhập URL đặt ở `/`** (luôn hiện, kể cả khi Inbox rỗng — lúc mới cài đặt toàn bộ issue đều chỉ có mốc). Lỗi phân biệt: URL sai dạng (gồm URL PR `/pull/<n>`), khác `GH_HOST`, không tìm thấy trên GitHub, không trên board, `gh` lỗi (theo `GitHubFailure.reason`). Route mới `POST /api/issues/open-by-url` là `write` (lưu nội dung vào DB), dùng chung kiểm `Content-Type: application/json` (Câu 10). Server tự kiểm URL (`parseIssueUrl`, domain Tracking, thuần); host so với `GH_HOST` (nhánh thật đọc từ env, đã bắt buộc ở `startup`; nhánh fake là hằng `ghes.example`, khớp fixture e2e 008).
19. **E2E đã khoá: không phải re-lock.** 008 AC-19 khẳng định issue chỉ có mốc (E) không có ở `/`; quy tắc danh sách là "issue đã tải nội dung", không đổi. Sau khi mở bằng URL, issue thành đã tải nội dung và xuất hiện trên danh sách — đúng quy tắc, và AC-19 không mở E bằng URL nên vẫn xanh. Ô nhập mới ở `/` không được có heading chứa chữ "Inbox" (smoke dùng `getByRole("heading", { name: "Inbox" })` không `exact`), không làm ẩn `inbox-empty`, không dùng testid `issue-row`. 008 AC-13 (trang chỉ có mốc) giữ nguyên: trang đó vẫn không có nút.
20. **Harness cần 2 năng lực mới:** (i) nạp issue tồn tại trên GitHub nhưng **không** trên board: `seedIssues` nhận `onBoard?: false` từng issue (đưa vào `extraIssues` của fixture, tương thích ngược); (ii) giả lỗi `gh`: `POST /__test__/github/failures { count, reason }` → `Harness.failGitHub(count, reason)`, làm `count` lần gọi `GitHubGateway` kế tiếp ném `GitHubFailure(reason)`; `/reset` xoá. Không cần giữ (hold) lần gọi `gh`: trạng thái "đang mở" không có AC e2e (chỉ `aria-busy`), chấp nhận.
21. **Cỡ tăng lên M+, sát L.** Thêm: method port + adapter `gh` + fake mức process + contract test; `parseIssueUrl`; tách logic `refresh` dùng chung; use case + ADR-0018; route; form ở `/`; 2 năng lực harness; 11 AC. Đề xuất làm hai lượt implementer trong cùng story/PR: lượt 1 Dịch ngay, lượt 2 mở bằng URL; nếu lượt 2 phình thì tách 011b (Câu 16).

## Phạm vi
- **Có:**
  - Hàm domain thuần chọn **nội dung cần dịch ngay** của một issue (`translateNowSelection`): nội dung có chữ (không rỗng/chỉ khoảng trắng), chưa có bản dịch hiện hành (không có hoặc `stale`), và không nằm trong job `queued`/`running` của issue; nội dung trong job `failed` thì tính.
  - `JobItem.reason` thêm `requested`; migration `0007` dựng lại `job_content`; `jobPriority` = 2 khi có mục `requested`; mục do Dịch ngay chọn luôn mang `requested`.
  - Use case `TranslateNow` (Translation phía app): trong một `UnitOfWork`, đọc mọi nội dung của issue qua `IssueContentReader`, bản dịch + job qua `TranslationJobRepository`, chọn, rồi tạo/gộp/mở lại job. Trả số nội dung đã đưa vào hàng đợi.
  - `TranslationWorker`: issue đang đóng → giữ lại mục `requested`, bỏ mục khác; không còn mục → bỏ job như cũ. `TranslationReady` mang `reason = requested` → `toastDecision` trả `null`.
  - API `POST /api/issues/:id/translate-now` (`access: "write"`, bắt buộc `Content-Type: application/json`, body `{}`), nudge worker ở nhánh thật. `GET /api/issues/:id` thêm trường `translateNow: { count }` (số nội dung cần dịch ngay; 0 khi issue chỉ có mốc).
  - **Mở issue bằng URL:** `parseIssueUrl` (thuần, Tracking); `GitHubGateway.fetchIssueByNumber` + `GhCliGateway` + `FakeGitHub` + `fake-gh.mjs` + contract test; use case `LoadIssueOnDemand` theo ADR-0018 (chỉ issue có trong bảng `issue`); `POST /api/issues/open-by-url` (`write`); ô nhập URL ở `/`, mở `/issues/:id` khi thành công; dòng log `[open-issue] …` chỉ mã và số; harness `onBoard: false` + `failGitHub`.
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
- Gộp mục do Dịch ngay: mục được chọn ghi `reason = requested`, **ghi đè** `reason` cũ của cùng `contentId` trong job `failed` được mở lại (Câu 7: chấp nhận mất toast "Issue mới" khi Dịch lại job lỗi của issue mới). Mục chưa chọn của job `failed` mở lại: `new_issue`/`new_comment` cũng thành `requested` (vd. body rỗng của issue mới không được chọn nhưng vẫn không được toast, Câu 7), `edited` giữ nguyên. Gộp do `ContentChanged` sau đó vẫn theo "mạnh hơn thắng", thứ tự đề xuất `new_issue` > `new_comment` > `requested` > `edited` (comment mới của issue cùng lúc được yêu cầu vẫn được 014 báo).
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

### Mở issue bằng URL
**`parseIssueUrl(text, host)`** (thuần, `contexts/tracking/domain/`): trim; scheme `https:` hoặc `http:`; host so không phân biệt hoa thường với `host` (giữ cổng nếu `GH_HOST` có cổng); path `/<owner>/<repo>/issues/<n>` với `n` nguyên dương, cho phép `/` cuối, `?…`, `#…` (vd. `#issuecomment-123`). Trả `{ ok: true, repo: "owner/repo", number }` hoặc `{ ok: false, reason: "invalid_url" | "wrong_host" | "not_issue_url" }` (`not_issue_url`: đúng host nhưng không phải `/issues/<n>`, vd. `/pull/<n>`, trang repo).

**Use case `LoadIssueOnDemand.open(url)`** (Tracking application): parse → `await github.fetchIssueByNumber` (gộp lời gọi chồng theo `repo#number`) → `null` thì `issue_not_found` → không có hàng `issue` theo `snapshot.nodeId` thì `issue_not_on_board` (không ghi gì) → một `UnitOfWork.run` theo ADR-0018 (phản biện 16), phát event nếu có → trả `{ kind: "opened", issueId }`. `GitHubFailure` → `{ kind: "github_failed", reason }`. Luôn gọi GitHub kể cả khi issue đã tải nội dung (Câu 12). Nhánh thật: có `ContentChanged` thì `nudge()` worker sau commit.

**API**
```jsonc
// POST /api/issues/open-by-url   { tool: "translator", access: "write" }, Content-Type: application/json
{ "url": "https://ghes.example/acme/web/issues/12" }
// 200 { "issueId": "I_kwDO…" }                  → web điều hướng tới /issues/<encodeURIComponent(issueId)>
// 400 { "error": "invalid_url" | "wrong_host" | "not_issue_url" | "invalid_input" }   // invalid_input: body không có url dạng chuỗi
// 404 { "error": "issue_not_found" }            // GitHub không trả issue (không có, không có quyền, là PR)
// 409 { "error": "issue_not_on_board" }
// 502 { "error": "github_failed", "reason": "<GitHubFailureReason>" }
// 415 { "error": "unsupported_media_type" }
```
Dòng log `[open-issue] OK events=<n>` / `[open-issue] NOT_FOUND` / `[open-issue] NOT_ON_BOARD` / `[open-issue] INVALID reason=<…>` / `[open-issue] FAIL reason=<GitHubFailureReason>`; không in URL, owner, repo, số, id (hàm `open-issue-line.ts` có test).

### Harness
Phần Dịch ngay không thêm endpoint; phần mở bằng URL thêm 2 năng lực (phản biện 20, bảng cuối mục). E2E dùng các năng lực có sẵn (`docs/architecture/testing-harness.md`). Lỗi gửi yêu cầu: `page.route("**/api/issues/*/translate-now", r => r.abort())`.

Lưu ý cho e2e-writer: tạo "nội dung lưu im lặng" theo mẫu 008 AC-11 (BASELINE với B có comment cũ C0 → B có comment mới C2, `updatedAt` muộn hơn → `runPoll` → `runTranslation`). Tạo "job bị bỏ vì đóng": issue mới A (job `queued`) → `seedIssues` A `state: "CLOSED"`, `updatedAt` muộn hơn → `runPoll` → `runTranslation` (báo cáo `skipped: 1`). `FakeTranslator` trả `"[vi] " + text`.

| Năng lực | Route | `Harness` | Dùng cho |
|---|---|---|---|
| Issue có trên GitHub nhưng không trên board: `seedIssues` nhận `onBoard?: false` từng issue (vào `extraIssues`; mặc định trên board) | `POST /__test__/github/issues` (mở rộng) | `seedIssues` (kiểu rộng hơn) | AC-19 |
| `count` lần gọi `GitHubGateway` kế tiếp ném `GitHubFailure(reason)`; `/reset` xoá | `POST /__test__/github/failures` `{ count, reason }` | `failGitHub(count, reason)` | AC-20 |

Chế độ fake: `GH_HOST` của luồng URL là hằng `ghes.example`. Cập nhật bảng trong `docs/architecture/testing-harness.md`.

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

Scenario: AC-15 Mở issue chỉ có mốc bằng URL rồi Dịch ngay
  Given sau reset, seedIssues([E]) với E: nodeId "I_E", repo "acme/web", number 21, url "https://ghes.example/acme/web/issues/21", title "古い課題E", body "古い説明E", comment Ce, rồi runPoll (BASELINE: E chỉ có mốc)
  When tôi mở "/", nhập "https://ghes.example/acme/web/issues/21" vào "open-issue-url-input" và bấm "open-issue-url-submit"
  Then URL là "/issues/I_E", h1 là "古い課題E" (issue-title-ja), title, body, Ce có nhãn "Chưa dịch", có nút "translate-now"
  When tôi bấm "Dịch ngay" rồi runTranslation
  Then trong vòng 10 giây title, body, Ce hiện bản Việt
  When runPoll rồi runTranslation (E trên GitHub không đổi)
  Then không khối nào có nhãn, harness.toasts() rỗng
  When tôi mở "/"
  Then có dòng "issue-row" của I_E với "[vi] 古い課題E"

Scenario: AC-16 Các dạng URL hợp lệ
  Given issue mới A (như 008) đã được dịch
  When tôi mở "/" và mở bằng URL lần lượt "https://GHES.example/acme/web/issues/12/", "https://ghes.example/acme/web/issues/12#issuecomment-1", "  https://ghes.example/acme/web/issues/12?x=1  "
  Then mỗi lần đều tới "/issues/I_A" và hiện "[vi] ログイン画面が崩れる"

Scenario: AC-17 URL không hợp lệ
  When tôi mở "/" và gửi lần lượt "abc", "https://github.com/acme/web/issues/12", "https://ghes.example/acme/web/pull/12"
  Then "open-issue-url-error" (role="alert") có data-error-code lần lượt "invalid_url", "wrong_host", "not_issue_url" và câu tương ứng (copy chốt ở GATE 2)
  And URL trang vẫn là "/", ô nhập giữ nguyên chữ đã nhập

Scenario: AC-18 Không tìm thấy issue trên GitHub
  Given sau reset, seedIssues([]) rồi runPoll
  When tôi mở bằng URL "https://ghes.example/acme/web/issues/999"
  Then "open-issue-url-error" có data-error-code "issue_not_found", URL vẫn là "/"

Scenario: AC-19 Issue không nằm trên board đang theo dõi
  Given sau reset, seedIssues([A]) rồi runPoll (BASELINE), rồi seedIssues([A, X]) với X onBoard false (repo "acme/web", number 30)
  When tôi mở bằng URL "https://ghes.example/acme/web/issues/30"
  Then "open-issue-url-error" có data-error-code "issue_not_on_board" và câu gợi ý chờ chu kỳ poll sau nếu vừa thêm vào board, URL vẫn là "/"
  And mở "/issues/" + node id của X → "issue-not-found" (không lưu gì)

Scenario: AC-20 gh lỗi khi mở bằng URL
  Given issue E chỉ có mốc (như AC-15)
  And failGitHub(1, "not_authenticated")
  When tôi mở bằng URL của E
  Then "open-issue-url-error" có data-error-code "github_failed", data-reason "not_authenticated" và câu nhắc đăng nhập `gh` (copy chốt ở GATE 2)
  When tôi bấm gửi lại
  Then URL là "/issues/I_E" và trang hiện nội dung của E

Scenario: AC-21 Issue đã đóng chỉ có mốc
  Given sau reset, seedIssues([E với state "CLOSED"]) rồi runPoll (BASELINE)
  When tôi mở bằng URL của E
  Then trang có hộp "issue-closed", title, body, Ce "Chưa dịch", có nút "translate-now"
  When tôi bấm "Dịch ngay" rồi runTranslation
  Then title, body, Ce hiện bản Việt, harness.toasts() rỗng

Scenario: AC-22 parseIssueUrl (logic thuần)
  Then nhận https/http, host không phân biệt hoa thường, "/" cuối, query, fragment, khoảng trắng hai đầu; trả repo "owner/repo" và number
  And từ chối: không phải URL / scheme khác / number không phải số nguyên dương → invalid_url; host khác → wrong_host; /pull/<n>, /issues, trang repo, thừa đoạn → not_issue_url

Scenario: AC-23 Lấy chi tiết theo yêu cầu đồng bộ với PollCycle (ADR-0018)
  Given SQLite thật, issue chỉ có mốc M (mở / đóng), issue đã tải nội dung, và snapshot có updatedAt bằng hoặc sau M
  Then sau khi tải: contentsLoaded true, repo/number/url/assignees theo snapshot, closed giữ nguyên, mốc = max(M, snapshot.updatedAt)
  And issue mở, snapshot.updatedAt > M: comment createdAt > M → ContentChanged(new_comment), nội dung đã biết có hash khác → edited; không bao giờ IssueDiscovered/new_issue
  And issue đóng hoặc snapshot không mới hơn M: lưu im lặng, không event
  And chu kỳ poll ngay sau với cùng dữ liệu GitHub: unchanged, không event, không job mới
  And poll commit trước (mốc ≥ snapshot) → không ghi đè; tải commit trước → poll đọc lại ra unchanged, bỏ qua
  And issue không có trong bảng issue → issue_not_on_board, không ghi gì; fetchIssueByNumber null → issue_not_found; GitHubFailure → github_failed(reason)
  And hai lần mở chồng cùng repo#number → một lần gọi GitHub

Scenario: AC-24 Contract fetchIssueByNumber
  Given cùng fixture cho FakeGitHub và GhCliGateway + fake-gh
  Then trả snapshot đủ trường (cả issue không trên board, cả issue CLOSED), comment > 100 đủ và theo createdAt
  And repo không có / số không có / số là PR → null
  And lỗi xác thực / mạng / timeout → GitHubFailure đúng reason; owner, repo, number đi qua biến GraphQL trên stdin, không ở argv

Scenario: AC-25 API mở issue bằng URL
  Then POST /api/issues/open-by-url trả 200 {issueId}, 400 invalid_url/wrong_host/not_issue_url/invalid_input, 404 issue_not_found, 409 issue_not_on_board, 502 {error: github_failed, reason}, 415 thiếu Content-Type JSON
  And route có metadata { tool: "translator", access: "write" } trong bảng của api-route.test.ts
  And mỗi lần gọi in đúng một dòng [open-issue] … không chứa URL, owner, repo, số hay id
  And nhánh thật: có ContentChanged thì nudge worker sau commit
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-9 | e2e | `e2e/specs/011-translate-now.spec.ts` (AC-8 dùng `page.route`; AC-7 dùng `request` của Playwright cho POST thứ hai) |
| AC-10 | unit (Hono `app.request`, SQLite `:memory:`) | `apps/app/src/server/app.test.ts`, `apps/app/src/server/api-route.test.ts`, `apps/app/src/queries/issue-page.test.ts`, `apps/app/src/composition-root.test.ts` (nudge) |
| AC-11 | unit | `apps/app/src/contexts/translation/domain/translate-now-selection.test.ts` |
| AC-12 | unit | `apps/app/src/contexts/translation/application/translation-worker.test.ts`, `apps/app/src/contexts/notification/domain/toast-kind.test.ts` |
| AC-13 | unit | `apps/app/src/contexts/translation/domain/translation-job.test.ts`, `apps/app/src/contexts/translation/application/translate-now.test.ts`, `apps/app/src/contexts/translation/infrastructure/sqlite-translation-job-repository.test.ts` |
| AC-14 | unit | `apps/app/src/shared/infrastructure/sqlite/migrations.test.ts` |
| AC-15 … AC-21 | e2e | `e2e/specs/011-translate-now.spec.ts` (AC-19 dùng `onBoard: false`, AC-20 dùng `failGitHub`) |
| AC-22 | unit | `apps/app/src/contexts/tracking/domain/parse-issue-url.test.ts` |
| AC-23 | unit (SQLite `:memory:`, `FakeGitHub`) | `apps/app/src/contexts/tracking/application/load-issue-on-demand.test.ts`, `poll-cycle.test.ts` (sau khi tách logic dùng chung) |
| AC-24 | unit (contract) | `apps/app/src/shared/ports/testing/github-gateway.contract.ts` (+ test của `FakeGitHub`, `GhCliGateway`), `fake-gh.test.ts` |
| AC-25 | unit | `apps/app/src/server/app.test.ts`, `api-route.test.ts`, `open-issue-line.test.ts`, `composition-root.test.ts` |
| Harness mới (`onBoard`, `failGitHub`) | unit | `apps/app/src/test-harness/routes.test.ts`, `fake-github.test.ts` |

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
  - Tracking (mở bằng URL): `GitHubGateway.fetchIssueByNumber({ repo, number })` (method mới, port 005a); dùng lại `TrackingRepository` (`getIssue`, `saveIssue`, `upsertContents`, `listContents`). Không event mới: dùng `ContentChanged` có sẵn (không bao giờ `new_issue`).
- Thuật ngữ mới (Tracking, draft 011): **URL issue** (`parseIssueUrl`), **Lấy chi tiết theo yêu cầu** (`LoadIssueOnDemand`), `fetchIssueByNumber`.
- ADR cần viết: **ADR-0018 (Proposed)** lấy chi tiết một issue theo yêu cầu, ngoài `PollCycle` (`docs/architecture/adr/0018-on-demand-issue-load.md`). Phần Dịch ngay nằm trong khuôn ADR-0012/0017, ghi nhận vào ADR-0012 khi implement.

## UI (nếu có)
Canvas đã chốt GATE 2 (2026-12-02): https://claude.ai/artifact/BtXzP3pnfVnxtKw3Eg7SaR (13 artboard: 1a–1e trang issue, 2 issue đóng tối, 3 Dịch lại, 4 hẹp 720, 5a–5e Inbox + ô URL + bảng lỗi). Chỉ token (`var(--…)`), không thiếu token. Quy ước component: `apps/app/web/CLAUDE.md`.

### Trang issue `/issues/:id`
- `<header>` thành lưới `minmax(0,1fr) auto`, `column-gap: --space-6`: cột trái giữ nguyên 008 (h1, title JA, meta — h1 không chứa nút), cột phải căn đỉnh chứa nút. Màn < 900px: một cột, nút xuống dưới dòng meta, căn trái. Topbar không đổi.
- Nút `translate-now`: `<button type="button">`, `Button variant="primary"` + `IconTranslate`, nhãn **"Dịch ngay (N)"** (N = `translateNow.count`), cùng nhãn cho ca Dịch lại khối "Dịch lỗi". Chỉ render khi N > 0, cả khi có hộp "issue-closed" và ở chế độ "Chỉ tiếng Việt".
- Đang gửi: nút `disabled` + `aria-busy="true"`, nhãn giữ nguyên; `<span role="status">` luôn trong DOM (rỗng lúc rảnh) hiện "Đang gửi…". Giữ disabled tới khi `invalidateQueries` xong. `Button` thêm kiểu `:disabled` (nền `--surface-2`, chữ `--ink-muted`, viền trong suốt).
- Đã gửi (chốt GATE 3: **nút luôn hiện khi `translateNow.count > 0` sau khi tải lại**; `translate-now-done` hiện cạnh nút, hoặc thế chỗ nút khi N = 0, và mất khi count đổi lần sau): `translate-now-done` (`role="status"`): `queued > 0` → "Đã đưa N nội dung vào hàng đợi dịch."; `queued = 0` → "Không còn nội dung nào cần dịch."
- Lỗi gửi: `Notice variant="error"` `translate-now-error` `role="alert"` ngay dưới header (trên hộp "Đã đóng"), một `<p>`: "Không gửi được yêu cầu dịch. Kiểm tra app còn đang chạy rồi thử lại." Không nút riêng; bấm lại thì xoá lỗi khi bắt đầu gửi.
- Hộp "issue-closed": câu đã khoá của 008 giữ nguyên; khi có nút thêm dòng phụ "Nút “Dịch ngay” vẫn dịch được nội dung app đang lưu."
- Khối nội dung: giữ nguyên 008, không thêm câu.

### Trang `/` — form mở issue bằng URL
- Đầu vùng nội dung, trên câu phụ và danh sách/khối rỗng (`inbox-empty` giữ nguyên); rộng tối đa `--measure`, `padding-bottom: --space-6`. Không có heading chứa "Inbox".
- `<form noValidate data-testid="open-issue-url">` (bắt buộc `noValidate`, nếu không trình duyệt chặn "abc" và AC-17 không nhận `invalid_url`). Thứ tự: `<label for="open-issue-url-input" class="t-label">` "Mở issue bằng URL" → hàng [ô nhập flex 1 + nút + `role="status"`] → hộp lỗi → câu gợi ý (`t-meta`, `--ink-muted`).
- Ô nhập `open-issue-url-input`: `<input type="url" id="open-issue-url-input" autocomplete="off" spellcheck="false">`, placeholder "https://…/owner/repo/issues/123", `aria-describedby` → hộp lỗi + câu gợi ý, `aria-invalid="true"` + viền `--status-failed` khi lỗi; vẫn sửa được khi đang mở.
- Nút `open-issue-url-submit`: `type="submit"`, "Mở issue"; đang mở: `disabled` + `aria-busy="true"`, status "Đang lấy issue từ GitHub…".
- Câu gợi ý: "Dán link issue từ board đang theo dõi, kể cả issue chưa có trong danh sách. App lấy nội dung mới nhất từ GitHub rồi mở trang issue."
- Lỗi `open-issue-url-error`: `role="alert"`, `id` cho `aria-describedby`, `data-error-code`, `data-reason` chỉ khi `github_failed`. Dáng Notice error (`Notice` nhận thêm `data-*`); dòng 1 `t-body-strong` `--status-failed` + `IconWarn`, dòng 2 `t-meta` `--ink` (có `<code>`). Hai `<p>` → e2e kiểm bằng `data-error-code` + `toContainText` từng câu. Lỗi biến mất khi sửa ô nhập hoặc gửi thành công. Thành công: điều hướng `/issues/$id`, `invalidateQueries` danh sách.

| `data-error-code` | Tiêu đề | Câu giải thích |
|---|---|---|
| `invalid_url` | "URL không hợp lệ." | "Dán đầy đủ link issue, dạng https://<máy chủ GitHub>/<owner>/<repo>/issues/<số>." |
| `wrong_host` | "URL không thuộc máy chủ GitHub app đang theo dõi." | "App chỉ mở issue trên máy chủ đã cấu hình trong GH_HOST. Kiểm tra lại tên máy chủ trong link." |
| `not_issue_url` | "Đây không phải link issue." | "Link cần có dạng …/<owner>/<repo>/issues/<số>. Link pull request hay trang repo không mở được." |
| `issue_not_found` | "Không tìm thấy issue trên GitHub." | "Issue không tồn tại, bạn không có quyền xem, hoặc số này là pull request." |
| `issue_not_on_board` | "Issue không nằm trên board đang theo dõi." | "App chỉ mở issue có trên board. Nếu issue vừa được thêm vào board, chờ chu kỳ poll sau rồi thử lại." |
| `github_failed` | "Không lấy được issue từ GitHub." | theo `data-reason`, bảng dưới |
| `network` (app không phản hồi) | "Không gửi được yêu cầu." | "App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại." |
| `unknown` (thêm ở GATE 2: 500, `invalid_input`, mã lạ) | "Không mở được issue." | "Lỗi không rõ. Thử lại; nếu vẫn lỗi, xem log của app." |

| `data-reason` (`github_failed`) | Câu giải thích |
|---|---|
| `not_authenticated` | "`gh` chưa đăng nhập vào máy chủ GitHub. Chạy `gh auth login --hostname <GH_HOST>` rồi thử lại." |
| `scope_missing` | "Token của `gh` thiếu quyền. Chạy `gh auth refresh -s read:project --hostname <GH_HOST>` rồi thử lại." |
| `gh_not_found` | "Không tìm thấy lệnh `gh` trên máy. Cài GitHub CLI, đăng nhập rồi khởi động lại app." |
| `network` | "Không kết nối được tới máy chủ GitHub. Kiểm tra mạng hoặc VPN rồi thử lại." |
| `timeout` | "GitHub phản hồi quá lâu. Thử lại sau ít phút." |
| `process_failed` | "Lệnh `gh` bị lỗi. Thử lại; nếu vẫn lỗi, chạy `pnpm diagnose` để kiểm tra." |
| `bad_output` | "Không đọc được kết quả từ `gh`. Thử lại; nếu vẫn lỗi, chạy `pnpm diagnose` để kiểm tra." |
| còn lại | "Lỗi không rõ. Thử lại; nếu vẫn lỗi, chạy `pnpm diagnose` để kiểm tra." |

`<GH_HOST>` hiển thị tên máy chủ thật. Timeout phía web ≥ 130 giây.

### data-testid
`translate-now`, `translate-now-done`, `translate-now-error`, `open-issue-url`, `open-issue-url-input`, `open-issue-url-submit`, `open-issue-url-error`. Không dùng `content-status`, `issue-row`; không nút tên "Thử lại", "Song song", "Chỉ tiếng Việt", "Xem bản gốc".

## Ngoài phạm vi
- **Trang backlog** (xem toàn bộ issue trên board kể cả issue chỉ có mốc, mở rộng `scanProject` lấy title/số/repo) → **023** (M3), dùng lại `LoadIssueOnDemand` của 011.
- Nút "Tải nội dung" trên trang issue chỉ có mốc (008 AC-13 giữ nguyên); dạng ngắn `owner/repo#123`, số issue trần (Câu 17); issue không nằm trên board (Câu 11); nhiều `GH_HOST`.
- Nút Dịch ngay tự lấy lại nội dung mới nhất từ GitHub cho issue đã đóng (Câu 5); thay vào đó mở lại bằng URL (Câu 12, 15).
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

- **Hình dạng lỗi "không tìm thấy" của GraphQL trên GHES.** Theo hành vi đã biết của github.com: `data.repository = null` + `errors[].type = "NOT_FOUND"` ("Could not resolve to a Repository…") khi repo không có / không có quyền, và `repository.issue = null` + `NOT_FOUND` khi số không có hoặc là PR; `gh` thoát mã ≠ 0. Chưa kiểm trên GHES. `classifyGhFailure` hiện chỉ nhận "Could not resolve to an Organization/User" (→ `project_not_found`), nên adapter phải nhận `NOT_FOUND` theo `path` của lỗi và trả `null`. Cách kiểm: trên máy Windows chạy `gh api graphql` với repo/số không tồn tại và số của một PR (hoặc thêm `--issue-url` vào `pnpm -s github-check`, chỉ in mã); ghi vào `docs/spikes/`. Fake `gh` mô phỏng theo kết quả đó.
- **`repository(owner, name)` với tên repo đã đổi.** Cách kiểm: như trên với tên cũ; không theo thì trả `issue_not_found` (chấp nhận).

## Câu hỏi mở
(Trả lời ở GATE 1, 2026-12-02. Không AC nào đổi: spec đã viết theo các khuyến nghị được chọn.)
- [x] 1. **Phạm vi issue chỉ có mốc.** → **(b)**: nút Dịch ngay chỉ dịch nội dung đã có trong DB. **Cập nhật sau GATE 1 (user, 2026-12-02):** gộp *mở issue bằng URL* (lấy chi tiết theo yêu cầu) vào 011; 023 chỉ còn trang backlog, dùng lại cơ chế của 011. Ghi chú gốc: Thêm story **023 "Backlog: xem toàn bộ issue trên board"** vào roadmap (M3, cạnh 010, thứ tự chốt sau): mở rộng `scanProject` lấy title/số/repo, Dịch ngay ở issue chỉ có mốc thì lấy chi tiết theo yêu cầu rồi dịch (phương án (a) chuyển sang đó, cần ADR khi làm). Phụ thuộc 011, 008.
- [x] 2. **Issue đang unlisten.** → Bỏ khỏi 011; dòng 006b trong roadmap ghi: dùng cơ chế `requested` của 011.
- [x] 3. **Dịch lại cho "Dịch lỗi".** → Gộp vào cùng nút, kèm vá ca mất dấu `input_too_large` (AC-4, AC-5).
- [x] 4. **Tự kèm nội dung chưa dịch khi issue cũ có comment mới.** → Dời sang 014 (ghi ở dòng 014 của roadmap). 011 không có AC cho việc này.
- [x] 5. **Issue đã đóng.** → Chỉ dịch nội dung đang có trong DB, không gọi GitHub.
- [x] 6. **Nút.** → Một nút cho cả issue.
- [x] 7. **Toast.** → Không toast; chấp nhận mất toast "Issue mới" khi Dịch lại job lỗi của issue mới (mục bị ghi đè thành `requested`).
- [x] 8. **Ưu tiên.** → Mức 2 cho job có mục `requested`; 014 xếp lại thang khi thêm "liên quan tới tôi".
- [x] 9. **Câu cố định của 008.** → Giữ nguyên, chỉ thêm nút, không re-lock.
- [x] 10. **Chặn CSRF rẻ.** → Route `write` bắt buộc `Content-Type: application/json` (415 `unsupported_media_type`), làm ở 011; ghi quy ước vào `apps/app/src/CLAUDE.md` (mục HTTP API), bước 13 của kế hoạch.

Câu mới (mở bằng URL, chờ user):
- [x] 11. **Issue không nằm trên board đang theo dõi:** từ chối (`issue_not_on_board`, không lưu gì) hay vẫn cho xem/dịch. Cho xem thì phải lưu issue không có `project_id` hợp lệ (cột bắt buộc, một project) → đụng 013 (issue ↔ project nhiều-nhiều). **Khuyến nghị: từ chối**, câu thông báo gợi ý chờ chu kỳ poll sau nếu vừa thêm vào board. → **User (2026-12-02): Từ chối.**
- [x] 12. **Luồng URL luôn gọi GitHub** (kể cả issue đã tải nội dung, làm mới nội dung, cả issue đóng) hay tra DB theo `repo#number` trước và chỉ gọi GitHub khi chưa có. Trade-off: luôn gọi = một đường code, nội dung luôn mới (issue đóng có comment sau khi đóng), tốn ~0,5–3 giây và phụ thuộc `gh`; tra DB trước = nhanh, không cần `gh` cho issue đã có nhưng thêm nhánh + method repository, nội dung issue đóng vẫn cũ. **Khuyến nghị: luôn gọi.** → **User (2026-12-02): Luôn gọi GitHub.**
- [x] 13. **Vị trí ô nhập URL:** ở `/` (thanh trên cạnh h1 "Inbox", hoặc đầu vùng nội dung). **Khuyến nghị: ở `/`, đầu vùng nội dung**, designer chốt ở GATE 2. → **User (2026-12-02): Ở `/`; vị trí cụ thể designer chốt ở GATE 2.**
- [x] 14. **Sau khi mở bằng URL:** chỉ mở trang, người dùng tự bấm Dịch ngay (đúng luồng user mô tả), hay tự Dịch ngay luôn. Trade-off: tự dịch bớt một cú bấm nhưng tốn một lần gọi `claude -p` cả khi người dùng chỉ muốn xem bản gốc. **Khuyến nghị: chỉ mở trang.** → **User (2026-12-02): Chỉ mở trang.**
- [x] 15. **Câu 5 (issue đóng) sau khi có luồng URL:** nút Dịch ngay vẫn không gọi GitHub; muốn nội dung mới nhất của issue đóng thì mở lại bằng URL (nếu Câu 12 = luôn gọi). **Khuyến nghị: giữ Câu 5 như đã chốt**; designer có thể thêm câu phụ gợi ý, không đổi câu đã khoá. → **User (2026-12-02): Giữ Câu 5.**
- [x] 16. **Cỡ M+ sát L:** làm hai lượt implementer trong cùng story/PR (lượt 1 Dịch ngay, lượt 2 mở bằng URL), hay tách 011b. **Khuyến nghị: hai lượt, một PR**; tách 011b chỉ khi lượt 2 phát sinh thêm (vd. kết quả kiểm `NOT_FOUND` trên GHES khác dự đoán). → **User (2026-12-02): Hai lượt implementer, một PR.**
- [x] 17. **Dạng nhập khác URL** (`owner/repo#123`, `#123` khi chỉ có một repo). **Khuyến nghị: không**, chỉ URL đầy đủ (dán từ trình duyệt là thao tác thật; dạng ngắn mơ hồ khi board nhiều repo). → **User (2026-12-02): Không, chỉ URL đầy đủ.**

## Kế hoạch implement
(Mỗi bước một commit `feat(<ctx>): … (011)`, test xanh sau mỗi bước; e2e của 011 chỉ xanh hết ở cuối.)

**Lượt 1 — Dịch ngay:**
1. **Migration `0007-job-content-requested.sql`** dựng lại `job_content` với `requested`. AC-14.
2. **Domain Translation:** `JobItemReason` (+ `requested`), thứ tự `strongerReason`, `jobPriority` mức 2, hàm áp Dịch ngay lên job (`applyRequest`: mở lại `failed` kể cả `input_too_large`, ghi đè `requested` cho mục chọn), `translateNowSelection`. Cập nhật kiểu `TranslationReady`. AC-11, AC-13 (phần domain).
3. **Port + adapter:** `IssueContentReader.readAll`; `TranslationJobRepository` ghi theo `applyRequest` (tạo / gộp vào `queued` / mở lại `failed`), `claimNext` theo priority mới. Test SQLite `:memory:`. AC-13 (phần repository).
4. **Application:** use case `TranslateNow` (một `UnitOfWork`: đọc, chọn, ghi; trả `{ kind: "issue_not_found" } | { kind: "queued", count }`); `TranslationWorker` giữ mục `requested` khi issue đóng; `toastDecision` không đổi nhưng thêm test `requested` → `null`. AC-12, AC-13.
5. **Read model + HTTP:** `IssuePageQuery` thêm `translateNow.count` (dùng `translateNowSelection`); kiểm `Content-Type: application/json` cho mọi route `write` (đặt trong `createApiRouter` để route ghi sau này tự có, 415 `unsupported_media_type`); `POST /api/issues/:id/translate-now` qua `createApiRouter` (`write`), gọi use case, nudge ở nhánh thật (composition root truyền callback sau commit); cập nhật bảng route trong `api-route.test.ts`. AC-10.
6. **Web:** `api.ts` của `issue-reader` thêm DTO `translateNow` + hàm POST; hook `use-translate-now.ts` (`useMutation`, `invalidateQueries(["translator","issue-page",id])`); component nút + lỗi theo mục UI đã chốt; hàm thuần quyết định hiện nút (có test). AC-1…AC-9. (Docs của Dịch ngay gộp vào bước 13.)
**Lượt 2 — mở issue bằng URL** (Câu 16):
7. **Domain Tracking:** `parseIssueUrl`. AC-22.
8. **Port + fake trước:** `GitHubGateway.fetchIssueByNumber`; `FakeGitHub` (+ `onBoard: false`, giả lỗi `count` lần); case mới trong contract test chạy với `FakeGitHub`. AC-24 (phần fake).
9. **Adapter thật:** `GhCliGateway.fetchIssueByNumber` (query `IssueByNumber`, phân trang comment bằng `IssueComments`, `NOT_FOUND` → `null`); `fake-gh.mjs` thêm `operationName` và các ca lỗi; contract test xanh cho cả hai. AC-24.
10. **Application:** tách logic `refresh` một issue dùng chung khỏi `PollCycle` (test `PollCycle` giữ xanh), use case `LoadIssueOnDemand` theo ADR-0018 (gộp lời gọi chồng), `open-issue-line.ts`. AC-23.
11. **HTTP + harness:** `POST /api/issues/open-by-url` qua `createApiRouter` (`write`), `GH_HOST` vào composition root (thật: env; fake: `ghes.example`), nudge; `POST /__test__/github/failures`, `seedIssues` nhận `onBoard`, `Harness.failGitHub`; cập nhật `testing-harness.md`. AC-25.
12. **Web:** feature `open-issue` (đề xuất tên, `tools/translator/features/open-issue/`, gắn vào `InboxPage` qua `index.ts`): form, `useMutation`, điều hướng, lỗi theo mã; hàm thuần ánh xạ mã → copy (có test). AC-15…AC-21.
13. **Docs:** `ubiquitous-language.md`, `bounded-contexts/translation.md`, `bounded-contexts/tracking.md` bỏ dấu draft 011, ADR-0018 → Accepted sau review, bảng kiểm Windows (mở một issue thật bằng URL, ca `NOT_FOUND`) trong `docs/spikes/diagnose.md`, ghi nhận vào ADR-0012, **thêm quy ước vào mục "HTTP API" của `apps/app/src/CLAUDE.md`: route `access: "write"` bắt buộc `Content-Type: application/json`, sai thì 415 `{ error: "unsupported_media_type" }` (chặn CSRF rẻ tới khi có auth)**, câu trạng thái `CLAUDE.md` (cần user đồng ý), roadmap ✅. `pnpm verify` xanh.

Cỡ ước lượng: **M+, sát L** (13 bước, 25 AC: 16 e2e + 9 unit; 2 năng lực harness; một migration dựng lại bảng; một method port mới có adapter `gh` + fake mức process; ADR-0018). Lượt 1 riêng ≈ S–M, lượt 2 riêng ≈ M.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-02 | Spec draft 14 AC (9 e2e, 5 unit), không harness mới, không ADR mới. Kiểm code: issue chỉ có mốc (`markOnly`) không có nội dung và không tới được từ UI (danh sách chỉ lấy `contentsLoaded`, 008 AC-19 đã khoá) → khuyến nghị tách phần lấy chi tiết theo yêu cầu (Câu 1 = b); worker đang bỏ job của issue đóng → thêm `JobItem.reason = requested` (migration `0007` dựng lại `job_content`), mục `requested` dịch được khi đóng, không toast; gộp Dịch lại cho job `failed`, vá ca mất dấu `input_too_large`. Cập nhật `ubiquitous-language.md`, `bounded-contexts/translation.md` (draft 011). 10 câu hỏi mở |
| GATE 1 — trả lời câu hỏi | 2026-12-02 | User trả lời 10 câu theo khuyến nghị: (1) phương án (b), thêm story 023 "Backlog: xem toàn bộ issue trên board" (M3) nhận phần issue chỉ có mốc; (2) unlisten bỏ khỏi 011, ghi vào 006b; (3) gộp Dịch lại + vá `input_too_large`; (4) tự kèm title/body dời sang 014; (5) issue đóng không gọi GitHub; (6) một nút; (7) không toast; (8) priority 2; (9) giữ copy 008, không re-lock; (10) `Content-Type: application/json` (415) cho route write, ghi quy ước vào `apps/app/src/CLAUDE.md`. Không AC nào đổi. Roadmap cập nhật dòng 006b, 011, 014, thêm 023. Spec vẫn draft |
| Đổi phạm vi | 2026-12-02 | User gộp "mở issue bằng URL" vào 011 (023 chỉ còn trang backlog). Kiểm code: port chỉ có `scanProject` + `fetchIssueDetails(nodeIds)`, issue chỉ có mốc không có `repo`/`number` → method mới `fetchIssueByNumber`; `PollCycle` đọc lại + tính lại quyết định trong transaction → `LoadIssueOnDemand` theo cùng mẫu, ngữ nghĩa `refresh` một issue, mốc `max(M, snapshot.updatedAt)`, không `new_issue` (ADR-0018 Proposed). Thêm AC-15…25 (7 e2e, 4 unit), phản biện 14–21, harness `onBoard: false` + `failGitHub`; không re-lock (008 AC-19 vẫn đúng). Cập nhật `ubiquitous-language.md`, `tracking.md`, roadmap 011/023. Câu 11–17 chờ user. Cỡ M+ sát L. Spec vẫn draft |
| GATE 1 — duyệt | 2026-12-02 | User trả lời Câu 11–17 theo khuyến nghị (từ chối issue ngoài board; luôn gọi GitHub; vị trí ô URL chốt ở GATE 2; chỉ mở trang; giữ Câu 5; hai lượt implementer một PR; chỉ URL đầy đủ). Không AC nào đổi. Spec approved (25 AC), ADR-0018 Proposed |
| 2 Design | 2026-12-02 | Designer không có tool Artifact → dựng canvas HTML bằng token thật; orchestrator publish: https://claude.ai/artifact/BtXzP3pnfVnxtKw3Eg7SaR (13 artboard). Chờ GATE 2 |
| GATE 2 — duyệt | 2026-12-02 | User duyệt canvas; chấp nhận nhãn "Dịch ngay (N)", thêm `translate-now-done`, dòng phụ trong hộp "issue-closed"; mã lỗi `unknown`. Mục UI cập nhật. AC không đổi hành vi |
| 3 Khoá hành vi | 2026-12-02 | `e2e/specs/011-translate-now.spec.ts` 16 test (AC-1…9, 15…21), orchestrator chạy lại: 16/16 đỏ vì thiếu nút/ô URL. Harness client: `onBoard:false`, `failGitHub` (route server do implementer). AC-2/AC-9 thêm ca đối chứng. GATE 3 duyệt; quy tắc nút luôn hiện khi N > 0. `pnpm e2e:lock` |
| 4 Implement lượt 1 | 2026-12-02 | 6 commit (bước 1–6), typecheck + 966 unit xanh, e2e AC-1,3–9 xanh. AC-2 đỏ do lỗi dựng dữ liệu đối chứng trong test (B gọi sau baseline) → user đồng ý sửa setup AC-2 (hành vi giữ nguyên), re-lock. Lệch: `IssueContentReader.readAll` trả `IssueContentSnapshot` (+projectId); `applyRequest` đặt `lastError = null` khi mở lại job failed (ghi docs ở bước 13) |
| 4 Implement lượt 2 | 2026-12-02 | Bước 7–13: `parseIssueUrl`; `fetchIssueByNumber` (port, `FakeGitHub` + `onBoard:false` + `failNext`, `GhCliGateway`, `fake-gh.mjs` `IssueByNumber`, contract test); `refreshIssue` dùng chung với `PollCycle`; `LoadIssueOnDemand` + `open-issue-line`; `POST /api/issues/open-by-url`, `GH_HOST` ở composition root, `POST /__test__/github/failures`; web `features/open-issue`; docs. Lệch: bước 8 và 9 gộp một commit (thêm method vào port làm `GhCliGateway` phải theo để typecheck xanh); `invalid_input` (body sai) trả 400 không in dòng `[open-issue]` (use case không được gọi); host trong câu hướng dẫn `gh auth login --hostname` lấy từ URL người dùng nhập (API không trả host); `NOT_FOUND` thật trên GHES vẫn chưa kiểm (bảng kiểm trong `diagnose.md`) |
| 5 Verify | 2026-12-02 | Lượt 2 xong (6 commit, bước 7–13). Orchestrator tự chạy `pnpm verify`: xanh — typecheck, 1053 unit (90 file), lock OK, 51/51 e2e |
| 6 Review vòng 1 → sửa | 2026-12-02 | MUST: (1) `applyRequest` trên job `failed` đổi mọi mục `new_issue`/`new_comment` thành `requested` (body rỗng không còn toast); (2) `LoadIssueOnDemand` chỉ áp guard "poll đã làm" khi issue mở, issue đóng luôn ghi nội dung (ADR-0018 bước 3 cập nhật). SHOULD: (3) `fetchIssueByNumber` chỉ trả `null` khi mọi `errors[].type` là `NOT_FOUND` (runner trả `errorTypes`), lỗi khác ném `GitHubFailure`. NIT: (4) log `[open-issue] FAIL reason=internal` khi use case ném lỗi lạ; (5) số issue > Int32 → `invalid_url`; (6) `FakeGitHub` so repo không phân biệt hoa thường |
| 6 Review vòng 2 | 2026-12-02 | APPROVED, không must/should-fix mới. Nit để lại (ghi PR): Dịch lại ở issue đóng có thể dịch thừa mục không chọn; test composition-root mới chưa close storage |
| 7 PR | 2026-12-02 | GATE 4: user duyệt; spec done, roadmap ✅, ADR-0018 Accepted, CLAUDE.md trạng thái |
