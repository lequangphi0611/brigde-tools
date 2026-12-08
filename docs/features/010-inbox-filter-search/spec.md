# 010 — Inbox: lọc Mở/Đóng, lọc theo project, tìm issue (cả trên Backlog)

- Trạng thái: done
- Context: Tracking (read model `IssueListQuery` mở rộng, `BacklogQuery` thêm tìm; phương thức đọc mới của `TrackingRepository`); hàm thuần tìm issue ở tầng query (ADR-0013, ADR-0024 Proposed); web: Inbox `/` và Backlog `/backlog` trong tool translator; harness: nạp bản dịch cố định cho `ScriptedTranslator`
- Cần UI: có (thanh lọc + ô tìm trên Inbox, ô tìm trên Backlog, các trạng thái rỗng mới; mục UI chờ bước design)

> **Đổi bởi 048:** bỏ lựa chọn "Mọi project" ở Inbox (AC-12 đổi: mặc định project đang xem, `project` không còn trên URL, link chuyển project; copy `inbox-project-not-found` thành "Về project đang xem"). Xem `docs/features/048-single-viewing-project/spec.md`.
>
> **Nguồn:** dòng 010 của `docs/product/roadmap.md` (cập nhật 2026-12-03): "Inbox gộp mọi project, nhóm theo project (đã đọc/chưa đọc + chuông đã chuyển sang 006b). **User chốt 2026-12-03:** lọc theo project; lọc Mở/Đóng theo đóng hiệu lực, **mặc định Mở** (đổi hành vi 008 → được re-lock e2e liên quan); tìm theo số issue (trùng số giữa các repo thì ra nhiều dòng) hoặc title tiếng Nhật / tiếng Việt, phía server (danh sách hiện giới hạn 100 dòng), không cần bỏ qua dấu tiếng Việt; tìm cả trên Backlog (023: title tiếng Nhật từ thẻ + số). Lọc "liên quan tới tôi" chuyển sang 014". Cỡ M, phụ thuộc 008, 023 (xong).
>
> **User đã chốt (không hỏi lại):** (1) tìm theo số `123` hoặc `#123`, số trùng giữa các repo → nhiều dòng, mỗi dòng có repo; (2) Inbox mặc định lọc **Mở** theo đóng hiệu lực (`Issue.closed`), có Đóng / Tất cả, được sửa + re-lock e2e đã khoá bị ảnh hưởng; (3) tìm title tiếng Nhật hoặc tiếng Việt (bản dịch hiện có), không cần bỏ qua dấu; analyst tự chọn chuẩn hoá; (4) tìm cả trên Backlog (đổi Câu 5 của 023); (5) lọc "liên quan tới tôi" thuộc 014.
>
> **Uỷ quyền:** user giao orchestrator tự duyệt GATE. Câu hỏi mở được trả lời bằng phương án khuyến nghị, ghi "Quyết định (orchestrator, uỷ quyền user)".

## User story
Là người dùng theo dõi một hoặc nhiều board Projects v2 tiếng Nhật, tôi muốn Inbox mặc định chỉ hiện issue còn mở, lọc được theo board, và tìm được issue theo số hoặc theo title tiếng Nhật / tiếng Việt (trên Inbox và trên Backlog), để tìm lại một issue cụ thể trong vài giây thay vì cuộn danh sách hoặc mở GitHub, và không bị issue đã đóng làm nhiễu.

## Phản biện story (analyst)
Đã đọc ngày 2026-12-03: `queries/issue-list.ts`, `queries/backlog.ts`, `tracking-repository.port.ts`, `sqlite-tracking-repository.ts` (`listRecentIssues`, `listTitles`, `listOnBoard`), `sqlite-translation-job-repository.ts` (`listTranslations`), `server/app.ts`, web `features/inbox/*`, `features/backlog/*`, `tools/translator/routes.ts`, `test-harness/scripted-translator.ts`, `effective-closed.ts`; spec 008, 023; mọi file trong `e2e/specs/`.

1. **Không trùng, không mâu thuẫn vision.** Inbox (008) là "issue đã tải nội dung, mọi project, mới cập nhật trước"; Backlog (023) là "mọi issue trên **một** board". 010 thêm lọc/tìm cho cả hai, không đổi định nghĩa của chúng. "Liên quan tới tôi" đã chuyển sang 014 (cần phát hiện assign/mention). Đã đọc/chưa đọc + chuông đã xong ở 006b.
2. **"Nhóm theo project" — đề xuất cắt** (Quyết định Q-6). Issue ↔ project là nhiều-nhiều (013a): nhóm theo project thì issue trên hai board phải lặp ở hai nhóm (đếm sai, đánh dấu đọc ở một nhóm làm đổi nhóm kia) hoặc chỉ ở nhóm của project gốc (người dùng tìm ở nhóm kia không thấy). Nhóm cũng phá thứ tự "mới cập nhật trước" xuyên project, khó ghép với trần 100 dòng (cắt giữa nhóm) và tìm kiếm (kết quả phân tán). Phần lớn người dùng có 1 project (multi-project mới có từ 013a/013b), khi đó nhóm vô nghĩa. Lọc `?project=<seq>` đã trả lời câu "issue của board X". Trade-off: mất cái nhìn "mỗi board có gì mới" trên một màn; bù lại: lọc theo project + chuông. Nhãn tên project trên từng dòng (khi ≥ 2 project) cũng để ngoài phạm vi để giữ cỡ M (cần thêm `listBoardsOf` vào read model và quyết định hiện project gốc hay mọi board) — ứng viên cho story sau nếu dùng thật thấy cần.
3. **Tìm phải chạy phía server, trước trần 100 dòng.** `IssueListQuery.recent(100)` đọc mọi issue đã tải rồi cắt 100 trong JS (`listRecentIssues` đã sort trong JS). Tìm ở web trên 100 dòng sẽ bỏ sót issue cũ. Đề xuất: read model đọc **mọi** issue đã tải (lọc project ở SQL), ghép title + bản dịch title, lọc trạng thái + tìm + sắp xếp trong JS, rồi mới cắt 100 và trả `total`. Lý do không làm trong SQL: bản dịch nằm ở bảng của Translation (context khác, không JOIN chéo context, ADR-0013); chuẩn hoá NFKC không có trong SQLite; quy mô vài trăm tới vài nghìn issue (board thật ~286) đọc một lượt vẫn nhỏ. Không dùng FTS5 (thêm bảng ảo, trigger đồng bộ xuyên context, tokenizer tiếng Nhật không có sẵn). Ghi thành **ADR-0024 (Proposed)**.
4. **`listTitles` hiện không chia lô.** Một câu `IN (?, …)` với mọi id; khi đọc mọi issue (vài nghìn) có nguy cơ chạm giới hạn biến của SQLite. Phải chia lô 500 như `getIssues`/`listIssueCards`/`listTranslations` (bước 2 kế hoạch, có test 1200 id).
5. **Lọc theo project dùng `ProjectIssue.onBoard` của project đang theo dõi** (giống `listOnBoard` của Backlog), **không** theo project gốc (sai với nhiều-nhiều) và không theo mọi hàng `project_issue` (issue đã rời board vẫn bị tính). Issue đã rời mọi board vẫn hiện ở "Mọi project" (Inbox không lọc theo board ở chế độ đó, như 008).
6. **Trạng thái Mở/Đóng của Inbox theo đóng hiệu lực kể cả khi lọc project** (user chốt (2)). Ca lệch: issue X đóng trên board 1, mở trên board 2 → `/?project=1` (Mở) vẫn có X, trong khi Backlog board 1 xếp X ở "Đóng". Chấp nhận và ghi rõ: Inbox trả lời "app còn theo dõi issue này không", Backlog trả lời "board này xếp issue ở cột nào". Ca lệch chỉ xảy ra với issue trên ≥ 2 board.
7. **Mặc định Mở làm "mất" vài issue khỏi Inbox mặc định**, cần user biết: (a) issue đã đóng mà còn chưa đọc vẫn đếm trên chuông (006b) nhưng không hiện ở Inbox mặc định — mở từ chuông vẫn được; (b) issue đóng được mở bằng URL và Dịch ngay (011 AC-21) không hiện ở Inbox mặc định sau khi dịch. Cả hai thấy được ở "Đóng"/"Tất cả". Không làm gì thêm (chuông không lọc theo Inbox).
8. **Rỗng có hai nghĩa phải tách.** `inbox-empty` (008, smoke và 022 đã khoá) = "chưa có issue nào". Với mặc định Mở, khi mọi issue đều đóng, danh sách rỗng nhưng không phải "chưa có issue". Đề xuất: `inbox-empty` chỉ khi không có từ khoá và phạm vi (project) không có issue đã tải nào (`counts.open + counts.closed = 0`); còn lại rỗng → `inbox-no-results` (`data-reason="search" | "state"`). Smoke (DB rỗng) vẫn thấy `inbox-empty`.
9. **URL: giá trị mặc định không ghi lên URL.** 022 AC-10/11, 006b AC-A10, 013b AC-11 khẳng định URL Inbox khớp `/\/$/`; 013b khẳng định Backlog sau wizard là `/backlog?project=2` (khớp `$`). Vì vậy `state=open` (mặc định), `project` vắng (= mọi project), `q` rỗng **không** xuất hiện trên URL. Đổi lọc/tìm dùng `navigate({ search, replace: true })` cho ô tìm (không đầy lịch sử), `replace: false` cho nút lọc (Back quay về lọc trước) — Quyết định Q-4.
10. **Chuẩn hoá khi tìm** (user giao analyst chọn, Q-2): NFKC rồi `toLowerCase()` cho cả từ khoá và chỗ tìm. NFKC gộp full-width/half-width (`ＡＰＩ`, `１２`, `ﾛｸﾞｲﾝ` → `API`, `12`, `ログイン`) — người Nhật hay gõ lẫn hai dạng; gộp chữ Việt tổ hợp/dựng sẵn (bàn phím Telex/VNI trên Windows có thể sinh dạng tổ hợp, `ệ` = `e` + 2 dấu) để "ệ" khớp "ệ". `toLowerCase()` (không theo locale) cho Latin/Việt (`Đ` → `đ`). **Không** bỏ dấu (user chốt), **không** gộp hiragana/katakana (`ろぐいん` ≠ `ログイン`; ngoài phạm vi), không tách từ tiếng Nhật (khớp chuỗi con là đủ vì tiếng Nhật không có dấu cách).
11. **Từ khoá số gây nhiễu với title có số** (ngày `12/3`, mã lỗi `404`). Đề xuất (Q-1): `#123` hoặc `owner/repo#123` → **chỉ** theo số (và repo); `123` (chỉ chữ số) → khớp số issue **hoặc** chuỗi con trong title, dòng khớp số xếp trước, rồi tới thứ tự thường. Như vậy `404` vẫn tìm được title "エラー404", còn người muốn chính xác dùng `#404`.
12. **Ô tìm ở Inbox nằm cạnh ô "Mở issue bằng URL" (011)** — hai ô nhập trên một màn dễ nhầm. Không gộp trong 010 (ô URL gọi GitHub, ghi DB; ô tìm chỉ đọc DB). Designer phân biệt bằng nhãn/vị trí. Dán URL GHES vào ô tìm: không khớp gì (URL không phải số, không có trong title) → `inbox-no-results`; gợi ý "dùng ô Mở issue bằng URL" để ngoài phạm vi.
13. **Tự cập nhật 3 giây** (Inbox, Backlog) giữ nguyên; query key gồm bộ lọc, mỗi nhịp gọi lại với cùng tham số. Chi phí: một lượt đọc mọi issue đã tải mỗi 3 giây khi tab hiện — nhỏ ở quy mô hiện tại (Cần kiểm chứng ở mục dưới).
14. **Cỡ: M (cận trên).** Hàm tìm thuần (S), read model Inbox + port + route (S), Backlog thêm `q` (S−), web Inbox (thanh lọc, bộ chọn project, ô tìm, 4 trạng thái mới) (M−), ô tìm Backlog (S−), harness bản dịch cố định (S−). **Đường cắt nếu vượt M** (Q-7): tách **010b "Tìm trên Backlog"** = AC-4, AC-14 + bước 6 kế hoạch.

## Quyết định (orchestrator, uỷ quyền user)

### Q-1. Cú pháp từ khoá
- Từ khoá thô `q`: cắt khoảng trắng hai đầu; rỗng → không tìm. Dài hơn 200 ký tự → API trả `400 invalid_input`; web cắt ở 200 (thuộc tính `maxLength`).
- Chuẩn hoá: `norm(s) = s.normalize("NFKC").toLowerCase()`; khoảng trắng liên tiếp coi như một.
- Phân loại sau chuẩn hoá (khớp cả chuỗi):
  - `^#(\d{1,9})$` → **số**: dòng có `number = n` (mọi repo).
  - `^([a-z0-9_.-]+/[a-z0-9_.-]+)#(\d{1,9})$` → **repo + số**: `number = n` và `norm(repo) = repo`.
  - `^(\d{1,9})$` → **số hoặc chữ**: `number = n` (đánh dấu khớp số) **hoặc** chuỗi con của title (như chữ).
  - Còn lại → **chữ**: tách theo khoảng trắng thành các mảnh; mỗi mảnh phải là chuỗi con của `norm(titleNhật) + "\n" + norm(titleViệt)` (AND giữa các mảnh; mảnh có thể khớp ở hai ngôn ngữ khác nhau).
- Chỗ tìm chữ: title gốc tiếng Nhật (`Content` title; Backlog: thẻ issue khi chỉ có mốc) và bản dịch title **hiện có** (kể cả bản dịch cũ). Không tìm body/comment.
- Thứ tự kết quả: dòng khớp số trước (chỉ có nghĩa với dạng "số hoặc chữ"), rồi thứ tự sẵn có của danh sách (Inbox: `ghUpdatedAt` giảm dần rồi `id`; Backlog: như 023).
- Hàm thuần `parseIssueSearch(raw): IssueSearch | null` và `matchIssueSearch(search, row: { repo, number, titles: string[] }): { matched: boolean; byNumber: boolean }` ở `apps/app/src/queries/issue-search.ts` (dùng chung Inbox + Backlog). Đây là quy tắc hiển thị/tìm, không phải invariant nghiệp vụ, nên được phép nằm ở tầng query (ADR-0013, ghi trong ADR-0024).

### Q-2. Lọc trạng thái Inbox
- `state=open` (mặc định) → `Issue.closed = false`; `closed` → `true`; `all`. Đóng hiệu lực, cả khi lọc project.
- `counts { open, closed }` tính **sau** lọc project và tìm, **trước** lọc trạng thái (để người dùng thấy "Đóng 1" khi từ khoá chỉ khớp issue đã đóng). Không có số cho "Tất cả" (giống 023).

### Q-3. Lọc project Inbox
- `project=<seq>` (số hiệu 013a). Vắng → mọi project (Inbox gộp mọi project; khác Backlog mặc định `seq` nhỏ nhất).
- Có `seq` → chỉ issue có `ProjectIssue` của project đó với `onBoard = true`, project đang theo dõi. `seq` không khớp project đang theo dõi → `project: null`, `issues: []`, counts `{0,0}`, UI hiện `inbox-project-not-found` với link "Xem mọi project" về `/`.
- Bộ chọn project chỉ hiện khi có ≥ 2 project đang theo dõi (như Backlog, `/status`); lựa chọn đầu "Mọi project" (giá trị rỗng → bỏ `project` khỏi URL).

### Q-4. URL và hành vi ô tìm
- Inbox: `/?state=closed|all&project=<seq>&q=<từ khoá>`; Backlog: thêm `q` vào `/backlog?project=&state=`. Giá trị mặc định không ghi lên URL. `validateSearch` (zod): giá trị sai → bỏ (dùng mặc định), `q` dài hơn 200 → cắt.
- Lưu ý TanStack Router: `parseSearch` mặc định thử `JSON.parse` từng giá trị nên `/?q=12` đọc ra **số** 12 và `stringifySearch` ghi chuỗi `"12"` thành `q=%2212%22`. `validateSearch` của `q` phải nhận cả số và chuỗi rồi đổi về chuỗi (`z.union([z.string(), z.number()]).transform(String)`); e2e không khoá cách mã hoá `q` trên URL, chỉ khoá có/không có tham số và kết quả.
- Ô tìm: điền sẵn từ `q` khi mở URL; gõ → cập nhật `q` sau 300 ms không gõ (debounce), Enter → ngay; `replace: true`. Nút xoá (`*-search-clear`) chỉ hiện khi ô có chữ, bấm → bỏ `q`, focus về ô. Đổi lọc/project giữ `q`; đổi `q` giữ lọc/project.
- `nav-inbox` vẫn trỏ `/` (bấm là bỏ mọi lọc); `aria-current` theo pathname như cũ.

### Q-5. Trần và DTO
- Inbox trần `INBOX_LIMIT = 100` dòng sau lọc + tìm; `total` = số dòng sau lọc + tìm; vượt trần → UI hiện `inbox-truncated` "Đang hiện 100 / {total} issue." Không phân trang (dùng tìm để thu hẹp).
- `GET /api/issues?state=&project=&q=` (giữ khoá `issues` để không đổi kiểu dòng):
```jsonc
{
  "issues": [ /* IssueListRow như 006b, không đổi */ ],
  "total": 3,
  "counts": { "open": 3, "closed": 1 },
  "projects": [{ "seq": 1, "title": "Fake Project", "owner": "fake", "ownerType": "org", "number": 1 }], // đang theo dõi, theo seq
  "project": { "seq": 1, "title": "…", "owner": "…", "ownerType": "org", "number": 1 } | null,       // null: không lọc, hoặc seq không tìm thấy
  "filter": { "state": "open", "project": 1 | null, "q": "ログイン" | null }                        // echo đã chuẩn hoá cắt khoảng trắng
}
```
  `state` sai, `project` không phải số nguyên dương, `q` > 200 ký tự → `400 { "error": "invalid_input" }`. Route giữ `{ tool: "translator", access: "read" }`.
- `GET /api/backlog?…&q=`: hình 023 không đổi, thêm `filter.q` (`string | null`); khi có `q`, `counts` và `total` tính sau tìm. Không có `q` → kết quả giống hệt 023.

### Q-6. "Nhóm theo project": cắt (Phản biện 2). Ghi vào roadmap: dòng 010 bỏ "nhóm theo project"; nhãn project trên dòng Inbox là ý tưởng sau.

### Q-7. Vượt M thì tách 010b "Tìm trên Backlog" (AC-4, AC-14, bước 6). Không tách lọc Mở/Đóng và lọc project (user chốt).

## Acceptance criteria
Dữ liệu chung e2e: sau `reset` có một project `org:fake/1` (`seq` 1, "Fake Project"); đồng hồ `2026-12-01T03:00:00Z` (`NOW`); trình duyệt `Asia/Ho_Chi_Minh` + `page.clock.setFixedTime(NOW)` như 008. "Issue mới X" = `seedIssues([])` → `runPoll()` (BASELINE) → `seedIssues([…, X])` → `runPoll()` (đã tải nội dung). "Đóng X" = `seedIssues` với X `state: "CLOSED"`, `updatedAt` muộn hơn → `runPoll()` (`Issue.closed = true`, nội dung giữ, như 008 AC-12).

Issue mẫu: A = `I_A`, `acme/web#12`, "ログイン画面が崩れる", updatedAt `NOW`; D = `I_D`, `acme/web#13`, "別の課題D", `02:00Z`; C = `I_C`, `acme/web#14`, "閉じた課題C", `01:00Z` (mở khi phát hiện, đóng sau đó với updatedAt `01:30Z`); K = `I_K`, `acme/api#12`, "APIの認証エラー", `02:30Z`. Bản dịch cố định (harness mới): "ログイン画面が崩れる" → "Màn hình đăng nhập bị vỡ"; nội dung khác giữ `"[vi] " + text`. Copy trong AC e2e là tạm (chốt ở mục UI sau design); `data-testid`, `data-*` và URL là hợp đồng.

```gherkin
Scenario: AC-1 Phân tích và khớp từ khoá (logic thuần)
  Given hàm parseIssueSearch và matchIssueSearch
  Then "" và "   " → null (không tìm); chuỗi 201 ký tự bị route từ chối (AC-3), hàm không cần xử lý
  And "#12", "＃１２" → số 12; khớp dòng number 12 của "acme/web" và "acme/api", không khớp number 120 hay title chứa "12"
  And "acme/web#12", "ACME/Web#12" → chỉ dòng acme/web number 12
  And "12" → khớp number 12 (byNumber true) và dòng có title "12月の障害" (byNumber false); không khớp number 120 có title không chứa "12"
  And "ログイン" khớp title Nhật "ログイン画面が崩れる"; "ﾛｸﾞｲﾝ" (half-width) cũng khớp; "ろぐいん" không khớp
  And "ＡＰＩ", "api" khớp title "APIの認証エラー"
  And "ĐĂNG NHẬP", "đăng nhập" khớp title Việt "Màn hình đăng nhập bị vỡ"; "dang nhap" không khớp
  And từ khoá "đăng nhập" viết dạng tổ hợp (NFD) khớp title Việt dạng dựng sẵn
  And "ログイン vỡ" khớp (mảnh Nhật khớp title Nhật, mảnh Việt khớp title Việt); "ログイン xyz" không khớp
  And dòng không có title nào (titles rỗng) và không có number → không khớp mọi từ khoá khác null
  And khoảng trắng hai đầu và giữa các mảnh không đổi kết quả

Scenario: AC-2 Read model Inbox: lọc, tìm, trần (SQLite :memory:)
  Given P1 (seq 1), P2 (seq 2) đang theo dõi, P3 (seq 3) đã bỏ
  And issue đã tải: A (P1+P2 onBoard, mở), D (P1, mở), C (P1, đóng hiệu lực), K (P2, mở), R (P1 onBoard false, mở), Z (chỉ P3, mở); E chỉ có mốc (P1)
  When IssueListQuery.list({})
  Then issues = các issue mở đã tải theo ghUpdatedAt giảm dần rồi id (A, K, D, R, Z theo dữ liệu); không có C, E
  And counts = { open: 5, closed: 1 }, total = 5, project null, filter { state "open", project null, q null }
  And list({ state: "closed" }) → C; list({ state: "all" }) → 6 dòng
  And list({ project: 1 }) → A, D (R rời board, Z không thuộc P1); counts { open: 2, closed: 1 }
  And list({ project: 2 }) → A, K; list({ project: 3 }) và list({ project: 9 }) → project null, issues [], counts {0,0}, filter.project giữ giá trị đã hỏi
  And list({ q: "#12" }) → A, K (hai repo); list({ q: "acme/api#12" }) → K
  And list({ q: "12" }) với thêm issue M (number 40, title "12月の障害", ghUpdatedAt mới nhất) → A, K trước (khớp số), M sau
  And list({ q: "đăng nhập" }) → A (theo bản dịch title); bản dịch cũ (stale) vẫn được tìm
  And list({ q: "閉じた", state: "open" }) → [], counts { open: 0, closed: 1 }
  And có 150 issue mở, issue cũ nhất có title "最古の課題": list({}) → 100 dòng, total 150, không có issue cũ nhất; list({ q: "最古" }) → đúng issue đó, total 1
  And mọi đọc trong một UnitOfWork; không ghi gì
  And listTitles với 1200 id trả đủ 1200 title (chia lô)

Scenario: AC-3 GET /api/issues với tham số lọc
  When GET /api/issues
  Then 200 đúng hình Q-5, filter.state "open"
  And GET /api/issues?state=all&project=2&q=%23%2012 → filter { state "all", project 2, q "# 12" }
  And state=xyz, project=0, project=abc, q dài 201 ký tự → 400 {"error":"invalid_input"}
  And route vẫn khai báo { tool: "translator", access: "read" }

Scenario: AC-4 Read model Backlog có tìm (SQLite :memory:)
  Given board P1 như AC-5 của 023: E (chỉ có mốc, thẻ "古い課題E" acme/web#5), A (đã tải, title đã dịch "Màn hình đăng nhập bị vỡ"), D (đã tải, chưa dịch), C (đóng trên P1, thẻ "閉じた課題C"), N (chỉ có mốc, chưa có thẻ)
  When BacklogQuery.get({ project: 1, state: "all", q: "#5" })
  Then rows = E; total 1; counts { open: 1, closed: 0 }; filter.q "#5"
  And q "古い" → E (title của thẻ); q "đăng nhập" → A (bản dịch title); q "別の" → D; q "閉じた" với state "open" → [], counts { open: 0, closed: 1 }
  And N (không có thẻ, chưa tải) không khớp q nào khác null
  And không có q → kết quả giống hệt 023 (rows, counts, total), filter.q null
  And GET /api/backlog?q=<201 ký tự> → 400 {"error":"invalid_input"}

Scenario: AC-5 E2E: Inbox mặc định chỉ hiện issue mở
  Given issue mới A, D, C; đóng C
  When tôi mở "/"
  Then URL là "/" (không có tham số); "inbox-state-open" có aria-pressed "true"
  And "issue-row" theo thứ tự I_A, I_D; không có I_C
  And "inbox-count-open" chứa "2", "inbox-count-closed" chứa "1"
  When tôi bấm "inbox-state-closed"
  Then URL có "state=closed"; chỉ có dòng I_C và dòng đó có "issue-row-closed"
  When tôi tải lại trang
  Then vẫn chỉ có I_C, "inbox-state-closed" có aria-pressed "true"
  When tôi bấm "inbox-state-all"
  Then URL có "state=all"; các dòng I_A, I_D, I_C
  When tôi bấm "nav-inbox"
  Then URL là "/" và chỉ còn I_A, I_D

Scenario: AC-6 E2E: rỗng vì lọc khác "chưa có issue"
  Given issue mới C; đóng C
  When tôi mở "/"
  Then không có "inbox-empty"; "inbox-no-results" hiện với data-reason "state"; không có "issue-row"
  When tôi bấm "inbox-state-closed"
  Then có dòng I_C, không có "inbox-no-results"
  Given reset (không có issue nào)
  When tôi mở "/"
  Then "inbox-empty" hiện, không có "inbox-no-results"

Scenario: AC-7 E2E: tìm theo số issue, trùng số giữa hai repo
  Given issue mới A, D, K
  When tôi mở "/" và gõ "#12" vào "inbox-search-input"
  Then URL có tham số "q" (không khoá cách mã hoá); các dòng I_A, I_K, không có I_D
  And dòng I_A chứa "acme/web#12", dòng I_K chứa "acme/api#12"
  When tôi xoá ô rồi gõ "acme/api#12" và nhấn Enter
  Then chỉ có dòng I_K
  When tôi bấm "inbox-search-clear"
  Then URL là "/", ô tìm rỗng, các dòng I_A, I_K, I_D

Scenario: AC-8 E2E: tìm theo title tiếng Nhật, mở URL có sẵn từ khoá
  Given issue mới A, D
  When tôi mở "/?q=" + encodeURIComponent("ﾛｸﾞｲﾝ")
  Then "inbox-search-input" có giá trị "ﾛｸﾞｲﾝ"; chỉ có dòng I_A
  When tôi thay từ khoá bằng "課題D"
  Then chỉ có dòng I_D

Scenario: AC-9 E2E: tìm theo title tiếng Việt, không bỏ dấu
  Given bản dịch cố định cho "ログイン画面が崩れる"; issue mới A, D; runTranslation
  When tôi mở "/" và gõ "ĐĂNG NHẬP"
  Then chỉ có dòng I_A, dòng hiện "Màn hình đăng nhập bị vỡ"
  When tôi thay từ khoá bằng "dang nhap"
  Then không có "issue-row"; "inbox-no-results" có data-reason "search"; không có "inbox-empty"

Scenario: AC-10 E2E: tìm chạy phía server, vượt trần 100 dòng
  Given seedIssues([]) rồi runPoll (BASELINE)
  And seedIssues 105 issue mở acme/bulk#1…#105, updatedAt tăng dần theo số, title "課題 n"; riêng #1 có title "最古の課題"; rồi runPoll
  When tôi mở "/"
  Then có đúng 100 "issue-row"; "inbox-truncated" chứa "100" và "105"; không có dòng của #1
  When tôi gõ "最古"
  Then chỉ có một dòng, chứa "acme/bulk#1"; không có "inbox-truncated"

Scenario: AC-11 E2E: tìm kết hợp lọc trạng thái
  Given issue mới A, C; đóng C
  When tôi mở "/" và gõ "閉じた"
  Then "inbox-no-results" data-reason "search"; "inbox-count-open" chứa "0", "inbox-count-closed" chứa "1"
  When tôi bấm "inbox-state-closed"
  Then URL có cả "state=closed" và "q="; có dòng I_C; ô tìm vẫn là "閉じた"

Scenario: AC-12 E2E: lọc theo project
  Given setProjects([fake/1, fake/2]); seedBoard fake/1 "Fake Project" rỗng, seedBoard fake/2 "Bảng thứ hai" rỗng; runPoll (lấy mốc cả hai)
  And seedBoard fake/1: A, D; seedBoard fake/2: A, Y (I_Y, acme/web#20, "二枚目の課題Y", updatedAt 02:30Z); runPoll
  When tôi mở "/"
  Then "inbox-project-select" có ba lựa chọn "Mọi project", "Fake Project", "Bảng thứ hai", đang chọn "Mọi project"; các dòng I_A, I_Y, I_D
  When tôi chọn "Bảng thứ hai"
  Then URL có "project=2"; các dòng I_A, I_Y
  When tôi bấm "inbox-state-all" rồi tải lại trang
  Then URL có "project=2" và "state=all"; vẫn đang chọn "Bảng thứ hai"; các dòng I_A, I_Y
  When tôi mở "/?project=9"
  Then "inbox-project-not-found" hiện, có link "Xem mọi project" tới "/"; không có "issue-row"
  Given chỉ còn một project (reset)
  When tôi mở "/"
  Then không có "inbox-project-select"

Scenario: AC-13 E2E: hợp đồng cũ của Inbox giữ nguyên
  Given issue mới A, D (A đã dịch)
  When tôi mở "/"
  Then heading "Inbox" (exact) hiện, câu "Issue đã tải nội dung, mới cập nhật trước." hiện; ô "open-issue-url-input" vẫn có
  And bấm dòng I_A mở "/issues/I_A"; nút "issue-row-mark-read" trên dòng chưa đọc vẫn hoạt động và URL vẫn là "/" sau khi bấm

Scenario: AC-14 E2E: tìm trên Backlog
  Given bản dịch cố định cho "ログイン画面が崩れる"
  And seedIssues([E]) rồi runPoll (BASELINE: E chỉ có mốc, có thẻ); seedIssues([E, A, D]) rồi runPoll và runTranslation
  When tôi mở "/backlog" và gõ "#5" vào "backlog-search-input"
  Then URL có "q="; chỉ có "backlog-row" I_E (data-loaded "false")
  When tôi thay từ khoá bằng "古い"
  Then chỉ có dòng I_E
  When tôi thay từ khoá bằng "đăng nhập"
  Then chỉ có dòng I_A
  When tôi thay từ khoá bằng "không có"
  Then "backlog-no-results" hiện; không có "backlog-empty"
  When tôi bấm "backlog-state-all" rồi tải lại trang
  Then URL có "state=all" và "q="; ô tìm vẫn là "không có"
  When tôi bấm "backlog-search-clear"
  Then URL không còn "q"; các dòng I_A, I_D, I_E

Scenario: AC-15 Harness: bản dịch cố định
  Given POST /__test__/translator/outputs { outputs: { "ログイン画面が崩れる": "Màn hình đăng nhập bị vỡ" } }
  When dịch một lô có "ログイン画面が崩れる" và "別の課題D"
  Then kết quả là "Màn hình đăng nhập bị vỡ" và "[vi] 別の課題D"
  And /__test__/reset xoá bản dịch cố định; hold/fail của ScriptedTranslator vẫn áp như trước
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/queries/issue-search.test.ts` |
| AC-2 | unit (SQLite `:memory:`) | `apps/app/src/queries/issue-list.test.ts` (mới), `apps/app/src/contexts/tracking/infrastructure/sqlite-tracking-repository.test.ts` (lọc project, `listTitles` chia lô) |
| AC-3 | unit | `apps/app/src/server/app.test.ts`, `apps/app/src/server/api-route.test.ts` |
| AC-4 | unit | `apps/app/src/queries/backlog.test.ts`, `apps/app/src/server/app.test.ts` |
| AC-5 … AC-14 | e2e | `e2e/specs/010-inbox-filter-search.spec.ts` |
| AC-15 | unit | `apps/app/src/test-harness/scripted-translator.test.ts`, `apps/app/src/test-harness/routes.test.ts` |

Harness cần thêm (một năng lực):
| Năng lực | Route | `Harness` | Dùng cho |
|---|---|---|---|
| Bản dịch cố định theo text nguồn: `ScriptedTranslator` trả bản đã nạp cho mục có text nguồn khớp đúng khoá, mục khác chuyển cho translator bên trong | `POST /__test__/translator/outputs` body `{ outputs: Record<string, string> }` | `setTranslationOutputs(map)` | AC-9, AC-14 (`FakeTranslator` chỉ thêm tiền tố `[vi] ` nên bản Việt luôn chứa nguyên chữ Nhật, không chứng minh được tìm theo tiếng Việt) |

`/reset` xoá bản đã nạp. Không sửa `FakeTranslator` của core-translate (giữ nguyên tắc 006: decorator trong `test-harness/`).

### Ảnh hưởng tới e2e đã khoá
Đã rà mọi test trong `e2e/specs/` có mở `/` hoặc `/backlog`. **Kết luận: không test đã khoá nào phải sửa** nếu giữ bốn ràng buộc: (r1) giá trị mặc định không ghi lên URL; (r2) `inbox-empty` giữ nghĩa "chưa có issue nào" (Phản biện 8); (r3) giữ câu phụ "Issue đã tải nội dung, mới cập nhật trước." khi có dòng và không thêm heading nào khác chứa chữ "Inbox"; (r4) Backlog không có `q` thì giống hệt 023. Không test đã khoá nào mong đợi dòng của issue **đóng hiệu lực** trên Inbox.

| Spec đã khoá | Phụ thuộc có nguy cơ | Vì sao không vỡ / ràng buộc |
|---|---|---|
| `smoke.spec.ts` | DB rỗng → `inbox-empty`; `getByRole("heading", { name: "Inbox" })` **không exact** (strict mode) | r2; r3 (thêm heading chứa "Inbox", vd. "Lọc Inbox", sẽ vỡ smoke) |
| `008-issue-page` AC-19 | Inbox có đúng 2 dòng I_A, I_D theo thứ tự; câu phụ; không `inbox-empty` | A, D đều mở; E chỉ có mốc; r2, r3 |
| `008-issue-page` AC-25, AC-31, AC-32 | `nav-inbox` → `/`, `aria-current` | `aria-current` theo pathname; r1 |
| `006b-read-state` AC-A1, A10, A11, A13… | dòng chưa đọc trên Inbox; AC-A10 `toHaveURL(/\/$/)` sau bấm đánh dấu | mọi issue mở; r1 |
| `011-translate-now` AC-1, AC-15 | dòng I_B/I_E trên Inbox sau Dịch ngay | I_B, I_E mở. AC-21 (issue đóng) chỉ mở bằng URL, không kiểm dòng Inbox |
| `013a-multi-project-model` AC-18, AC-19 | Inbox đúng 1 dòng I_X; I_OLD không có | issue mở, `closedStatuses` rỗng; mọi project là mặc định |
| `013b-project-wizard` AC-11 và các AC thêm project | `toHaveURL(/\/backlog\?project=2$/)`, `toHaveURL(/\/$/)` | r1 (không thêm `q=`/`state=` mặc định) |
| `022-start-without-project` AC-9/10/11 | `/` ↔ `/onboarding`, `toHaveURL(/\/$/)`, `inbox-empty` | r1, r2; guard không đổi |
| `023-board-backlog` AC-9…16 | Inbox 2 dòng I_A, I_D; Backlog lọc, đếm, `backlog-empty` | r4; `backlog-no-results` là testid mới chỉ khi có `q` |
| `007`, `006b-translation-queue`, `009`, `024` | không kiểm dòng Inbox | — |

Nếu e2e-writer/implementer phát hiện test đã khoá vỡ ngoài bảng này (vd. do designer đổi câu phụ ở r3): user đã cho phép sửa + re-lock test bị ảnh hưởng bởi **đổi hành vi lọc mặc định**; orchestrator ghi rõ tên test + lý do vào Workflow log và PR body. Đổi copy không thuộc phạm vi cho phép đó → giữ copy.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm): **Inbox** (`/`, `IssueListQuery.list`, `GET /api/issues`), **Tìm issue** (`IssueSearch`, `parseIssueSearch`, `matchIssueSearch`, tham số `q`), **Lọc trạng thái Inbox** (`state=open|closed|all` theo đóng hiệu lực).
- Aggregate / invariant / event thay đổi: không. Không migration, không event. Chỉ tầng đọc.
- Port mới hoặc đổi (chỉ đọc, `TrackingRepository`):
  - `listLoadedIssues(filter: { onBoardOfProject?: string }): StoredIssue[]` — mọi issue `contentsLoaded`; có `onBoardOfProject` thì chỉ issue có `ProjectIssue` của project đó với `onBoard = true` và project đang theo dõi; thứ tự theo `id` (read model tự sắp).
  - `listTitles(issueIds)`: không đổi chữ ký, chia lô 500.
  - `listRecentIssues(limit)`: bỏ nếu không còn người dùng sau khi `IssueListQuery` chuyển sang `listLoadedIssues` (implementer kiểm bằng `grep`).
- Read model: `IssueListQuery.recent()` → `IssueListQuery.list(input: { state?, project?, q? }): IssueListView`; `BacklogQuery.get` nhận thêm `q`.
- ADR: **ADR-0024 (Proposed)** `docs/architecture/adr/0024-issue-list-filter-search-in-read-model.md`.

## UI (nếu có)
**Design đã chốt (GATE 2, orchestrator uỷ quyền, 2026-12-03).** Không có Design Artifact trong phiên designer → bản dựng HTML/CSS chỉ dùng token, 17 artboard: `docs/features/010-inbox-filter-search/design-mock.html` (mở bằng trình duyệt; tham khảo bố cục, không phải mã nguồn).

Bố cục Inbox `/`: topbar `<h1>` "Inbox" → `OpenIssueForm` (011, giữ nguyên) → `<section aria-label="Danh sách issue">` (border-top `--border-subtle`, padding-top `--space-6`, gap `--space-3`) gồm thanh lọc flex-wrap theo thứ tự **Tìm issue → Project (≥ 2 project) → Trạng thái**, rồi câu phụ (+ dòng truncated), rồi danh sách `issue-row` không đổi. Ô tìm khác ô URL: nằm dưới đường chia, có icon kính lúp (`IconSearch` mới trong `shared/ui/Icons.tsx`), không nút gửi, nhãn ngắn. Ô tìm `flex: 1 1 320px; max-width: 420px`, viền `--border-strong`, cao `--control-h`; nút xoá IconButton 32px chồng mép phải; ẩn `::-webkit-search-cancel-button`. Nhóm Trạng thái chép segmented của `BacklogFilters`. Select project viền `--border-strong`. Màn < 900px: ô tìm chiếm cả hàng. `inbox-empty`: ẩn ô tìm + nhóm trạng thái, giữ select project nếu ≥ 2 project. `inbox-project-not-found`: ẩn cả thanh lọc. Thông báo rỗng dùng dáng `.msg` của Backlog. Đổi bộ lọc: `placeholderData: keepPreviousData` + `aria-busy`, không trạng thái loading mới. Ô tìm là component dùng chung trong `tools/translator/shared/` (Inbox + Backlog). Bỏ qua cập nhật `q` khi đang composition IME.

Backlog `/backlog`: cùng component ô tìm, đứng đầu thanh lọc 023 (trước "Board", "Trạng thái"); `backlog-no-results` thay chỗ danh sách. Phần khác của 023 không đổi (Backlog giữ chữ "Board", Inbox dùng "Project").

Copy chốt:
| Chỗ | Copy |
|---|---|
| Nhãn ô tìm (cả hai trang) | `Tìm issue` |
| Placeholder | `Số issue (#123) hoặc tiêu đề` |
| Nút xoá (aria-label + tooltip) | `Xoá từ khoá` |
| Select Inbox | nhãn `Project`; lựa chọn đầu `Mọi project` (value rỗng), rồi tên project |
| Nhóm trạng thái | nhãn `Trạng thái`; `Mở` {n}, `Đóng` {n}, `Tất cả` |
| Câu phụ (nguyên văn, khi có dòng) | `Issue đã tải nội dung, mới cập nhật trước.` |
| `inbox-no-results` search | `Không có issue khớp “{q}”.` + nếu trạng thái kia có kết quả: `Có {n} issue đã đóng khớp từ khoá.` (lọc Đóng: `Có {n} issue đang mở khớp từ khoá.`) + nút `Xem Tất cả`; không thì `Tìm theo số issue (#123) hoặc chữ trong tiêu đề tiếng Nhật / tiếng Việt, gõ đúng dấu.` |
| `inbox-no-results` state=open | `Không có issue đang mở.` / `Issue đã đóng vẫn xem được ở “Đóng” hoặc “Tất cả”.` + `Xem Tất cả` |
| `inbox-no-results` state=closed | `Không có issue đã đóng.` / `Issue đang mở xem ở “Mở” hoặc “Tất cả”.` + `Xem Tất cả` |
| `inbox-truncated` | `Đang hiện 100 / {total} issue. Dùng ô tìm để thu hẹp.` |
| `inbox-project-not-found` | `Không tìm thấy project.` / `Project #{seq} không có trong danh sách đang theo dõi.` / link `Xem mọi project` → `/` |
| `inbox-empty` (giữ 008) | `Chưa có issue nào.` / `Issue sẽ hiện ở đây khi app tải nội dung của issue từ board.` |
| `backlog-no-results` | như `inbox-no-results` search |
| Live region (sr-only) | `{total} issue.` |

`data-testid` thêm ngoài hợp đồng dưới (đã duyệt): `inbox-no-results-show-all`, `backlog-no-results-show-all` (đặt `state=all`, giữ `q` + project), `inbox-result-status` (`<p class="sr-only" role="status">`, chỉ khi có `q`). Thuộc tính: `inbox-search-input` = `<input type="search" id maxLength=200 autocomplete="off" spellcheck="false">` + `<label for>`; `inbox-state` có `aria-labelledby`; `inbox-truncated` `role="note"`.

Quyết định GATE 2 cho các chỗ lệch: nhận nút "Xem Tất cả" (cả hai trang), câu đuôi truncated, live region, ẩn thanh lọc khi rỗng/không tìm thấy, `IconSearch`, component ô tìm dùng chung. **Không** sửa viền select của `BacklogFilters` (ngoài phạm vi, ghi lại cho story sau).

Hợp đồng tối thiểu (giữ testid, `data-*`, điều kiện hiện, URL):
- **Inbox `/`** (trong `PageLayout` hiện có, topbar "Inbox" giữ nguyên, không thêm heading chứa chữ "Inbox"):
  - Ô tìm: `<input type="search" data-testid="inbox-search-input" maxLength=200>` có nhãn truy cập được (đề xuất "Tìm issue"; placeholder đề xuất "Số issue (#123) hoặc tiêu đề"); nút `inbox-search-clear` (chỉ khi ô có chữ). Phải phân biệt rõ với ô "Mở issue bằng URL" (`open-issue-url-input`, 011).
  - Nhóm lọc `role="group" data-testid="inbox-state"`: `inbox-state-open` "Mở" + `inbox-count-open`, `inbox-state-closed` "Đóng" + `inbox-count-closed`, `inbox-state-all` "Tất cả"; `aria-pressed` (mẫu `BacklogFilters`).
  - Bộ chọn `select data-testid="inbox-project-select"` khi ≥ 2 project; lựa chọn đầu "Mọi project" (value rỗng).
  - Trạng thái: `inbox-empty` (giữ nguyên 008); `inbox-no-results` `data-reason="search|state"` (đề xuất: search → "Không có issue khớp “{q}”." ; state → "Không có issue đang mở." / "Không có issue đã đóng." + gợi ý chuyển sang "Tất cả"); `inbox-truncated` "Đang hiện 100 / {total} issue."; `inbox-project-not-found` + link "Xem mọi project" (`/`).
  - Dòng `issue-row` không đổi (vẫn có `issue-row-closed` cho issue đóng ở Đóng/Tất cả).
- **Backlog `/backlog`**: ô `backlog-search-input` + `backlog-search-clear` trong thanh lọc hiện có; `backlog-no-results` khi có `q` mà rỗng (giữ `backlog-empty` cho khi không có `q`). Không đổi phần khác của 023.

## Ngoài phạm vi
- Nhóm theo project; nhãn tên project trên dòng Inbox (Q-6).
- Lọc "liên quan tới tôi" (014); lọc chưa đọc, không theo dõi (`listening = false`), theo Status/assignee/nhãn.
- Tìm trong body/comment; bỏ dấu tiếng Việt; gộp hiragana/katakana; tìm mờ, xếp hạng theo độ liên quan.
- Tìm bằng URL GHES trong ô tìm (đã có ô "Mở issue bằng URL" của 011); gợi ý khi dán URL vào ô tìm.
- Phân trang Inbox; đổi trần 100 / 1000.
- Chuông lọc theo bộ lọc Inbox.
- Lọc/tìm trên trang `/queue`.

## Câu hỏi mở
Mọi câu đã có quyết định (orchestrator, uỷ quyền user); lý do ở mục "Quyết định" và "Phản biện".
1. [x] Từ khoá chỉ gồm chữ số: chỉ số hay số + title? **Quyết định: `#123`/`repo#123` chỉ số; `123` = số hoặc title, khớp số xếp trước** (Q-1, Phản biện 11). Lý do: không mất khả năng tìm title có số (`404`), vẫn có cách chính xác.
2. [x] Chuẩn hoá? **Quyết định: NFKC + `toLowerCase()`, không bỏ dấu, không gộp kana** (Phản biện 10).
3. [x] Mặc định project của Inbox? **Quyết định: mọi project** (Inbox là "gộp mọi project"; khác Backlog vì Backlog là góc nhìn một board).
4. [x] Lọc project theo gì? **Quyết định: `ProjectIssue.onBoard` của project đang theo dõi** (Phản biện 5), cùng nghĩa với Backlog.
5. [x] Trạng thái Mở/Đóng khi lọc project: đóng hiệu lực hay đóng trên board? **Quyết định: đóng hiệu lực** (user chốt; ca lệch ghi ở Phản biện 6).
6. [x] `counts` tính trước hay sau tìm? **Quyết định: sau lọc project + tìm, trước lọc trạng thái**, cả Inbox và Backlog-khi-có-`q` (Q-2).
7. [x] Nhóm theo project? **Quyết định: cắt** (Phản biện 2, Q-6); orchestrator cập nhật dòng 010 của roadmap khi đóng story.
8. [x] Ô tìm cập nhật URL khi nào? **Quyết định: debounce 300 ms + Enter, `replace: true`** (Q-4). Lý do: không đầy lịch sử, e2e chờ URL có `q=` rồi kiểm dòng là tất định.
9. [x] Vượt M cắt gì? **Quyết định: tách 010b "Tìm trên Backlog"** (Q-7).

## Cần kiểm chứng
- **Chi phí đọc mọi issue mỗi 3 giây** (Phản biện 3, 13): unit test đo không bắt buộc; implementer chạy thử `IssueListQuery.list({ q: "x" })` trên `:memory:` với 5 000 issue có title + bản dịch, ghi thời gian vào commit message. Mục tiêu dưới 50 ms; vượt thì báo orchestrator (phương án: cache theo `lastPolledAt`/mốc bản dịch, hoặc lọc trạng thái + project trong SQL trước). Không chặn merge.
- **Mã hoá `q` của TanStack Router** (Q-4): kiểm `/?q=12`, `/?q=%2312`, `/?q=<kana>` đều điền đúng ô tìm và gọi API đúng từ khoá (unit test `validateSearch` + một ca e2e AC-8 với kana).
- **Hành vi IME tiếng Nhật với debounce**: khi đang gõ kana chưa chốt (composition), `input` vẫn bắn sự kiện; cập nhật `q` giữa chừng làm danh sách nhảy. Đề xuất bỏ qua cập nhật khi `event.nativeEvent.isComposing` / giữa `compositionstart`–`compositionend`. Kiểm tay trên Windows với IME Microsoft (bảng kiểm dưới); e2e Playwright `fill` không tạo composition.

## Bảng kiểm thủ công (không chặn merge; user chạy khi dùng thật)
1. Gõ "ログイン" bằng IME Microsoft trong ô tìm Inbox: danh sách không nhảy trước khi chốt chữ (Enter của IME không gửi form trước khi chốt).
2. Gõ "đăng nhập" bằng Unikey (Telex) trong ô tìm: khớp title Việt có chữ đó.
3. Board thật: `inbox-count-open` + `inbox-count-closed` (mọi project, không `q`) bằng số issue đã tải nội dung (so với `GET /api/issues?state=all` → `total`).

## Kế hoạch implement
(TDD, mỗi bước một commit; Không sửa `e2e/specs/**` đã khoá. Nếu vượt M thì dừng sau bước 5 + 7 theo Q-7.)
1. **Hàm tìm thuần** `apps/app/src/queries/issue-search.ts`: `parseIssueSearch`, `matchIssueSearch`, `normalizeSearchText` + test đủ ca AC-1.
2. **Repository**: `listTitles` chia lô 500 (test 1200 id); `listLoadedIssues({ onBoardOfProject })` + test `:memory:` (onBoard false, project đã bỏ, chỉ có mốc bị loại).
3. **Read model Inbox**: `IssueListQuery.list({ state, project, q })` → `IssueListView` (Q-5), trần `INBOX_LIMIT = 100`, sắp xếp khớp số trước; test AC-2. Bỏ `recent()` và `listRecentIssues` nếu không còn người dùng (sửa test cũ tương ứng).
4. **HTTP**: `GET /api/issues` validate zod (`state`, `project`, `q` ≤ 200) → 400 `invalid_input`; test AC-3; `api-route.test.ts` giữ khai báo.
5. **Harness**: `ScriptedTranslator.setOutputs`, route `POST /__test__/translator/outputs`, `/reset` xoá; `Harness.setTranslationOutputs` trong `e2e/support/harness.ts`; test AC-15.
6. **Backlog**: `BacklogQuery.get({ …, q })` dùng `matchIssueSearch` trên `repo`/`number`/`titleSource`/`titleTranslation`, `filter.q`; `GET /api/backlog` thêm `q`; test AC-4 (ca không `q` giống hệt 023).
7. **Web Inbox**: `validateSearch` cho `inboxRoute` (`state`, `project`, `q`; sai → bỏ), `features/inbox/` (api nhận tham số, query key gồm bộ lọc, thanh lọc, bộ chọn project, ô tìm có debounce + bỏ qua composition, các trạng thái `inbox-no-results`/`inbox-truncated`/`inbox-project-not-found`), hàm thuần dựng search từ thao tác (test). Theo mục UI sau design. Chạy e2e 010 + toàn bộ e2e đã khoá.
8. **Web Backlog**: ô tìm trong `BacklogFilters`, `q` trong `backlogSearch`, `backlog-no-results`. Chạy e2e 023 + 010.
9. **Docs**: `CLAUDE.md` (câu trạng thái: 010), `docs/domain/bounded-contexts/tracking.md` (bỏ chữ draft nếu xong), roadmap dòng 010 (✅, bỏ "nhóm theo project"), ADR-0024 giữ Proposed tới review.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-03 | Analyst viết spec draft: 15 AC (5 unit, 10 e2e), Cần UI: có (thanh lọc + ô tìm Inbox, ô tìm Backlog, trạng thái rỗng mới). 9 câu hỏi mở, đều đã có quyết định (orchestrator, uỷ quyền user). Cắt "nhóm theo project" (issue nhiều-nhiều, phá thứ tự thời gian và trần 100). Tìm chạy trong read model trước trần (ADR-0024 Proposed), NFKC + lowercase, `#n` chỉ số / `n` số hoặc title. Rà mọi e2e đã khoá: không test nào phải sửa nếu giữ 4 ràng buộc (mặc định không lên URL, `inbox-empty` giữ nghĩa, câu phụ + không heading "Inbox" mới, Backlog không `q` giống 023). Harness thêm bản dịch cố định. Cập nhật `ubiquitous-language.md`, `bounded-contexts/tracking.md`. Cỡ M (cận trên), đường cắt 010b "Tìm trên Backlog" |
| GATE 1 | 2026-12-03 | Orchestrator duyệt (user uỷ quyền duyệt gate, 2026-12-03): giữ nguyên 9 quyết định của analyst, gồm cắt "nhóm theo project" và chấp nhận issue đóng hiệu lực còn chưa đọc chỉ thấy qua chuông / lọc "Đóng"/"Tất cả". Spec → approved |
| 2 Design / GATE 2 | 2026-12-03 | Designer không có công cụ Artifact → bản dựng HTML token-only `design-mock.html` (17 artboard), không có URL canvas. Orchestrator duyệt (uỷ quyền): nhận 8/9 đề xuất lệch, từ chối sửa viền select Backlog (ngoài phạm vi). Mục UI cập nhật |
| Canvas | 2026-12-03 | Design đã chốt được đưa nguyên lên Design Artifact: https://claude.ai/artifact/1BSfxYWgoMz4Txi6tJ8wed (17 artboard). Sửa `.claude/agents/designer.md` để designer dùng MCP `claude-artifacts` trên phiên cloud |
| 4 Implement | 2026-12-03 | Lượt 1 bước 1–6 (backend + harness), lượt 2 bước 7–9 (web + docs). Số đo 5 000 issue: Inbox `q` ~52 ms / không `q` ~15 ms; Backlog `q` ~37 ms / không `q` ~19 ms |
| GATE 3 lock | 2026-12-03 | User trả lời "Ok khoá" (lệnh lock bị bộ phân loại auto mode chặn khi chỉ có uỷ quyền chung). Trước khi khoá: AC-14 đổi 3 assertion sang `expect.poll` (race debounce, không đổi hành vi). `66465b2` |
| 5 Verify | 2026-12-03 | `pnpm verify` xanh: unit 1602, e2e 133/133, lock OK (13 file) |
| 6 Review | 2026-12-03 | Vòng 1 CHANGES_REQUESTED (must-fix Backlog ẩn dòng "Đang tải…" lệch UI; should-fix Inbox trạng thái từ URL + dữ liệu placeholder; should-fix Backlog bỏ khớp số trước; 2 nit) → sửa 5 commit. Vòng 2 APPROVED; nit để lại: câu not-found Backlog lấy seq từ URL khi dữ liệu là placeholder (chớp thoáng) |
| 7 PR | 2026-12-03 | Spec done, roadmap ✅. ADR-0024 giữ Proposed (chờ user) |
