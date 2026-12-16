# 105 — "Liên quan tới tôi" + chuông chỉ đếm liên quan

- Trạng thái: done
- Tool: translator (poller + read model chuông + route `translator-api.ts`; web `features/unread`); chạm nền tảng: Identity & Access (một truy vấn đọc mới cho Tracking qua port, không đổi domain), shell chuông (`BellData` thêm câu khi rỗng), trang Tài khoản (đổi một câu giới thiệu của 104)
- Context: **Tracking** (tập assignee quan sát ở lần quét, event `IssueAssigneesChanged`, dấu "vừa được assign" trong dấu đọc, chỉ mục mention của `Content`, hàm liên quan; migration `0032`); **Identity & Access** (truy vấn "người xem đã khớp theo login" cho port của Tracking); web shell + web translator
- Cần UI: **có, ít** (không màn mới: đổi câu dòng trạng thái chuông khi đã khớp, câu chuông rỗng khi đã khớp, một câu trên `/account`). Đề xuất **không cần Design Artifact** (Câu hỏi 12)

> **Nguồn:** dòng 105 của `docs/product/roadmap.md`; epic `docs/product/epics/relevant-inbox.md`: Nhật ký quyết định 2026-12-15 (1)–(9) và GATE 3 (1) **liên quan tới tôi = đang assign cho tôi HOẶC đang Quan tâm**; mention `@tôi` và comment của tôi chỉ là **nguồn tự bật Quan tâm**; bị bỏ assign thì rời nếu không còn điều kiện khác; không xét `@org/team`; GATE 3 (2) **vừa được assign → chưa đọc với người đó, kể cả không có bản dịch mới**; GATE 3 (4) bản dịch mới chỉ gồm comment của chính tôi **vẫn** làm chưa đọc với tôi; (2) chưa khớp thì chuông hiện mọi issue trong phạm vi; (5) toast Windows giữ nguyên, không lọc; mục 8 dòng 105, Phản biện 2, 3, 6, 7; "ADR cần viết" 3; Câu hỏi mở 1, 2 của epic. Epic đã chốt các quyết định này; spec không đổi chúng. Nền: 103 (read state theo người xem, ADR-0048), 104 (GitHub login, `githubIdentityOf`, ADR-0049), 110 (spike; `scanQuery({ withAssignees })`, `fake-gh.mjs` hiểu `assignees`), 023 (thẻ issue, ADR-0022), ADR-0010 (hai pha quét/chi tiết).
>
> **Spike 110 chưa chạy trên GHES công ty** (`docs/spikes/ghes-assignee-login.md`, "Lần 1 (chờ user)": chưa có A1/A2/A3/A4). User chốt 2026-12-15 (campaign `relevant-inbox`, "Cần user xác nhận"): **không chờ**, làm 105 theo phương án an toàn của bảng diễn giải 110: **đọc assignees ở pha quét** (thêm vào `ProjectIssueStamp`), phát hiện "vừa được assign" bằng so tập assignee giữa hai lần quét. Phương án này đúng với **mọi** kết quả A1 (bảng 110: `bumped` lẫn `not_bumped`/`mixed` khi `ratio` ≤ 2); chi phí (A2) đo sau. Mục "Xem lại khi có kết quả 110" cuối spec liệt kê phần có thể phải sửa.

## User story
Là admin hoặc member có translator đã khớp GitHub login, tôi muốn chuông chỉ đếm issue liên quan tới tôi (đang assign cho tôi, hoặc tôi đang Quan tâm vì bị `@` hoặc đã comment) và issue vừa được assign cho tôi hiện chưa đọc ngay, để chuông báo đúng việc của tôi thay vì mọi bản dịch mới của board.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng story; thay một phần 014.** 105 nhận phần "phát hiện assign/mention + lọc liên quan" của 014 (roadmap dòng 014 đã ghi tách). Không thêm: lý do trên mục chuông (109), nút Quan tâm/Bỏ quan tâm (106), tab Inbox (107), Ghim (111), toast assign/mention và ưu tiên hàng đợi (014, sẽ nghe event `IssueAssigneesChanged` của 105). Inbox, trang issue, `/projects` không lọc ở 105 (Câu hỏi 7).
2. **Quan tâm ở 105 là trạng thái suy ra, chưa có nút.** Epic Phản biện 2: Quan tâm phải có ngay ở 105 vì là một nửa định nghĩa. Ở 105 Quan tâm chỉ có **nguồn tự bật** (mention, comment của tôi); 106 thêm bản ghi tay (bật/bỏ). Đề xuất **tính lúc đọc** theo login hiện tại từ nội dung đã lưu (D-4), không ghi hàng theo người khi poll. Hệ quả có lợi: (a) đổi GitHub login (104) thì Quan tâm theo login mới ngay; (b) "gieo Quan tâm lúc ra mắt từ nội dung đã lưu, không làm chưa đọc" (Câu hỏi mở 2 của epic) tự có, không cần bước gieo; (c) "mention/comment **mới** sau khi Bỏ quan tâm bật lại Quan tâm" (Câu hỏi mở 1 của epic, gợi ý "có") là so thời điểm nguồn mới nhất với lần Bỏ quan tâm, 106 chỉ thêm bảng tay. Hệ quả cần chấp nhận: comment bị sửa bỏ `@tôi` thì nguồn đó mất (Câu hỏi 2).
3. **"Vừa được assign → chưa đọc" là trạng thái theo người, ghi lúc poll.** Khác Quan tâm: chưa đọc phải là sự kiện có thời điểm (không suy lại được sau khi đọc), nên ghi vào **dấu đọc** của đúng người (103, ADR-0048 đã dự trù "chưa đọc do assign mới (105) cho riêng một người"). Poller không biết người xem: phát event `IssueAssigneesChanged` (kèm login được thêm), handler của Tracking tra **người xem đã khớp** theo login qua port do composition root cài từ Identity (ADR-0049 Hệ quả: "105 cần thêm port liệt kê login hiệu lực + trạng thái"). Chỉ người **đã khớp** (kết quả tra đã lưu) mới nhận, nên admin `fake-user` của harness (mặc định chưa khớp) không bao giờ nhận: giữ e2e đã khoá (epic Phản biện 6).
4. **Lưu "vừa được assign" thành trường riêng trong dấu đọc, không dùng lại `unreadSince`** (D-3, Câu hỏi 1). Dùng lại `unreadSince` (đánh dấu chưa đọc tay) thì mục chuông hiện thời điểm `lastTranslatedAt` cũ (vd 3 ngày trước) và xếp dưới cùng, còn "Đánh dấu tất cả" có thể nuốt một lần assign tới sau khi chuông đã hiện. Trường riêng `assignedAt` cho mục chuông thời điểm assign và để 109 biết lý do.
5. **Đọc assignees ở pha quét buộc đổi port** `GitHubGateway.scanProject` (ADR-0010/0022): `ProjectIssueStamp` thêm `assignees`, `ScanOptions` thêm `assignees: boolean` (poller `true`; `github-check --relevance` vẫn so được có/không). Query quét của poller **đổi** (thêm `assignees(first: 20) { totalCount nodes { login } }`), nên unit test 110 AC-1 "query của poller giữ nguyên từng byte" phải sửa thành "khi `assignees: false`" (unit, không phải e2e khoá). `FakeGitHub` và `fake-gh.mjs` đọc `assignees` từ fixture (e2e đã có trường này, mọi e2e cũ để `[]`).
6. **Lưu tập assignee ở bảng riêng, không ở `issue.assignees`.** `saveIssue` ghi đè mọi cột (issue chỉ có mốc ghi `assignees = null`), đúng lý do ADR-0022 đã loại phương án "cột mới trên `issue`". Bảng `issue_assignee_set` theo issue (D-1); `issue.assignees` (của pha chi tiết) chỉ còn là dự phòng cho issue chưa từng được quét (mở bằng URL, 011).
7. **Issue chỉ có mốc vừa được assign phải tải nội dung** (D-2): chuông lấy title từ `Content`, còn `MarkIssueRead` trả `409 issue_not_loaded` với issue chỉ có mốc (103), member không có "Tải nội dung" (031). Nếu không tải, mục chuông không có title và không bao giờ đọc được. Đề xuất: tập assignee của issue chỉ có mốc, mở hiệu lực, có login được thêm → lấy chi tiết và lưu **im lặng** (`refresh_silent`: không event, không dịch). Rẻ (chỉ issue đổi assignee). Nếu A1 = `bumped` thì poller đã lấy chi tiết sẵn; quy tắc này vô hại.
8. **E2E đã khoá phải re-lock ngoài danh sách cho phép: CHẶN.** `e2e/specs/104-my-github-login.spec.ts` khoá "104 chưa lọc" khi đã khớp: AC-11 dòng 173 (`bell-count` = "2" sau khi khớp `Fake-User`), dòng 178–179 (`bell-count` "2", 2 `bell-item`), AC-13 dòng 261 (`bell-count` "2" sau khi khớp `fake-user`). I_A, I_B ở đó có `assignees: []`, không comment: sau 105 chuông đã khớp đếm 0. 104 **không** trong danh sách re-lock của campaign (031 AC-9/10/11/16, 052 AC-6, 010, 048, 027 AC-7/AC-22). Đề xuất sửa ở Câu hỏi 13; cần user duyệt trước GATE 3. Ngoài hai test này: không e2e đã khoá nào khác phải đổi (mọi e2e khác chưa khớp; xem AC-22).
9. **Giữ e2e đã khoá bằng nhánh chưa khớp:** người chưa khớp (gồm `fake-user` mặc định) có chuông, `asOf`, "Đánh dấu tất cả", dòng trạng thái **y hệt 104**; dấu "vừa được assign" chỉ ghi cho người đã khớp. Câu "Không có issue chưa đọc." (006b AC khoá) giữ cho người chưa khớp; người đã khớp có câu riêng (D-7).
10. **Cỡ: M, sát trần (có thể L).** Server: port + 2 adapter + fake + contract, bảng tập assignee + so tập trong `PollCycle`, quy tắc tải im lặng, event + handler + port Identity, trường mới của dấu đọc, chỉ mục mention + chạy bù lúc khởi động, hàm liên quan, `UnreadQuery`/`MarkAllRead` lọc, tín hiệu. Web: ba câu. Đề xuất tách nếu vượt một ngày (Câu hỏi 14): **105a** liên quan + chuông lọc (D-1, D-4–D-8) và **105b** vừa được assign (D-2, D-3, handler). 109 cần cả hai.

## Quyết định thiết kế (đề xuất, chốt ở GATE 1)

### D-1. Tập assignee quan sát ở lần quét (port + Tracking)
- **Port** (ADR-0010, bổ sung ADR-0022): `ScanOptions.assignees: boolean`; `ProjectIssueStamp.assignees: { logins: readonly string[]; total: number } | null` (`null` khi không yêu cầu). `logins` như GitHub trả (tối đa 20), `total` = `assignees.totalCount`.
  - `GhCliGateway.scanProject`: `assignees: true` dùng `scanQuery(owner, { withAssignees: true })` của 110 (`assignees(first: 20) { totalCount nodes { login } }`); `false` giữ đúng chuỗi query trước 110. `scanProjectWithAssignees` của 110 thành lời gọi `scanProject(…, { assignees: true })` hoặc giữ nguyên (implementer chọn); `github-check --relevance` vẫn đo được `scanMs` (không assignees) và `scanMsAssignees`.
  - `FakeGitHub.scanProject`: `assignees: true` → `{ logins: issue.assignees, total: issue.assignees.length }` của fixture; `false` → `null`. `fake-gh.mjs` đã trả `assignees` khi query có chữ đó (110). Contract test (`github-gateway.contract.ts`) chạy cả hai adapter.
  - Poller (`PollCycle`) luôn gọi với `assignees: true`. `describeProject`, `fetchIssueDetails`, `findUser` không đổi.
- **Lưu** (Tracking): bảng `issue_assignee_set (issue_id PK → issue, logins TEXT JSON, total INTEGER, observed_at TEXT)` (migration `0032`). Vắng hàng = **chưa quan sát** bằng lần quét. Ghi cho mọi issue của lần quét đã có hàng `issue` (như thẻ issue 023), chỉ khi khác (so theo khoá chữ thường, bỏ thứ tự, cùng `total`), trong transaction cuối của chu kỳ (cả chu kỳ BASELINE). Không đổi `issue.assignees`, mốc, nội dung, `ProjectIssue`.
- **Assignee hiện tại** của issue (hàm đọc dùng chung): `issue_assignee_set.logins` nếu có hàng, không thì `issue.assignees` (pha chi tiết, issue chưa từng được quét như mở bằng URL 011), không thì rỗng.
- **So login không phân biệt hoa thường** (khoá = chữ thường), theo 104 D-1 / ADR-0049 Hệ quả ("105 so login không phân biệt hoa thường"). Lý do: login GitHub là duy nhất không kể hoa thường; người dùng có thể gõ khác hoa thường với GHES. Kết quả `selfUpper` của 110 chỉ ảnh hưởng tra login (104), không ảnh hưởng so ở đây.
- **Quá 20 assignee** (`total > logins.length`): tập **bị cắt**. Lưu tập nhận được và `total`; liên quan dùng các login nhìn thấy; **không** phát hiện "vừa được assign" cho issue đó khi tập trước hoặc tập mới bị cắt (thứ tự 20 người đầu có thể đổi, tránh báo giả). Theo tài liệu chính thức của GitHub (github.com: "assign up to 10 people to each issue") giới hạn là 10 nên thực tế không xảy ra; **GHES 3.20 chưa kiểm**: trường `maxAssignees`, `over20` của 110 sẽ cho số thật.

### D-2. "Vừa được assign" và tải im lặng (Tracking, domain thuần + `PollCycle`)
- Hàm thuần `assigneeChange(previous: { logins, total } | null, next: { logins, total }) → { added: readonly string[] }` (`added` = login của `next` có khoá không có trong `previous`, giữ chữ như GitHub trả, theo thứ tự `next`):
  - `previous = null` (chưa quan sát) → `added = []` (lần quan sát đầu là mốc: issue mới phát hiện, issue chỉ có mốc trước 105, chu kỳ đầu sau nâng cấp);
  - `previous` hoặc `next` bị cắt → `added = []`;
  - đổi thứ tự, đổi hoa thường, bỏ bớt → `added = []`.
- `PollCycle`, chu kỳ không phải BASELINE, issue đã có tập lưu (không phải lần quan sát đầu) mà tập mới **khác** (theo khoá hoặc `total`) → ghi tập mới và phát `IssueAssigneesChanged { projectId: <project gốc>, issueId, added, removed, occurredAt }` trong transaction cuối. `added` = `assigneeChange(…).added` nhưng **rỗng** nếu issue đóng hiệu lực (Câu hỏi 4); `removed` = login của tập cũ có khoá không còn trong tập mới (rỗng nếu một trong hai tập bị cắt). Event có cả hai rỗng vẫn phát (tập đổi do cắt): chỉ để làm mới chuông (D-8). Bỏ assign không làm gì ngoài event này: rời danh sách tính lúc đọc (D-5).
- `trackingDecision` nhận thêm `assigneesAdded: boolean` (tính trước pha bất đồng bộ từ tập đã lưu và `stamp.assignees`, cùng quy tắc `assigneeChange`): issue **đã lưu chỉ có mốc** (`contentsLoaded = false`), mở hiệu lực, `Issue.updatedAt` **không** mới hơn mốc, `assigneesAdded` → `refresh_silent` (lấy chi tiết, lưu im lặng, không event, không job). Mọi ca khác không đổi (issue đã tải nội dung không lấy chi tiết chỉ vì đổi assignee; mốc mới hơn thì giữ `refresh`/`refresh_silent` như cũ). Issue thiếu chi tiết (`missing`) giữ quy tắc 013a.
- `PollReport.stats` **không** thêm trường (dòng `[poll]` không đổi).

### D-3. Dấu "vừa được assign" trong dấu đọc (Tracking, mở rộng ADR-0048)
- `IssueReadMark` thêm `assignedAt: string | null` (cột `issue_read_mark.assigned_at`, migration `0032`). `ReadMark` gồm ba trường; `NO_READ_MARK.assignedAt = null`.
- `IssueReadState` thêm `assignedAt: string | null`. `readStateFor(issue, mark, startedAt)`: `unreadSince = mark.unreadSince ?? (bản dịch mới ? lastTranslatedAt : null) ?? mark.assignedAt`; `assignedAt = mark.assignedAt`. Mốc đọc không áp lên `assignedAt` (chỉ ghi sau mốc).
- `unreadAt(s)` (thời điểm trên mục chuông, thứ tự chuông) = `later(lastTranslatedAt, assignedAt) ?? unreadSince`. Khi `assignedAt = null` giữ đúng `lastTranslatedAt ?? unreadSince` của 006b/103.
- `markReadFor(state, mark, upTo)`: quy tắc 006b không đổi (bản dịch mới hơn `upTo` → giữ); khi đổi → `{ readUpTo: max(…), unreadSince: null, assignedAt: null }` (mở issue là đã thấy lần assign). `markUnreadFor` giữ `assignedAt`.
- `coveredByUpTo(state, upTo)` (Đánh dấu tất cả) = `markRead(state, upTo).changed` **và** (`assignedAt = null` hoặc `assignedAt ≤ upTo`): lần assign tới sau khi chuông hiện không bị nuốt.
- `markAssignedFor(mark, at) → { …mark, assignedAt: at }` (lần assign mới nhất thắng).
- Ứng viên của `listUnread` thêm `OR m.assigned_at IS NOT NULL`. `asOf` của chuông = max(giờ `Clock`, `unreadAt` mới nhất của các issue đang đếm).
- **Handler** `MarkUnreadOnAssigneesAdded` (Tracking, nghe `IssueAssigneesChanged` trong transaction của `PollCycle`, ADR-0011): `added` rỗng → không làm gì; khoá chữ thường của `added` → port `GitHubLoginOwners.matchedViewersOf(loginKeys): readonly ViewerId[]` → với mỗi người xem: `saveReadMark(viewer, issueId, markAssignedFor(mark, occurredAt))`. Không lọc phạm vi lúc ghi (phạm vi tính lúc đọc, như 103 Phản biện 8). Không ai khớp → không ghi gì.
- **Port** `GitHubLoginOwners` (khai báo ở Tracking application; adapter ở composition root bọc truy vấn đọc mới của Identity & Access, đồng bộ, cùng DB): người xem `user:<id>` có **trạng thái GitHub login = `matched`** (104: kết quả tra đã lưu có `login_key` = khoá login hiệu lực hiện tại, `result = matched`, **bất kể tuổi** của kết quả) và khoá thuộc tập. Không gọi `gh`, không tra lười (lúc poll không ai chờ). Tài khoản bị khoá (033): vẫn tính (vô hại, đọc lúc mở khoá thấy chưa đọc); Câu hỏi 6.

### D-4. Quan tâm tự bật và chỉ mục mention (Tracking, domain thuần)
- Hàm thuần `mentionedLoginKeys(markdown) → readonly string[]` (khoá chữ thường, không trùng):
  - `@` đứng đầu chuỗi hoặc sau ký tự không phải chữ/số/`_`/`` ` `` (loại email `a@b.c`), rồi login theo cú pháp 104 (`[A-Za-z0-9]`, giữa có `-`/`_`, 1–39 ký tự), kết thúc khi gặp ký tự không thuộc login;
  - **bỏ** `@org/team` (login theo sau là `/`), mention trong code block rào (```` ``` ```` hoặc `~~~`, kể cả chưa đóng tới hết văn bản), code thụt 4 dấu cách, inline code (`` `…` ``);
  - giữ mention trong trích dẫn (`>`), link, bảng (A5 của epic: chỉ yêu cầu bỏ code). Hành vi GitHub thật với trích dẫn: **chưa kiểm**, chấp nhận vì chỉ tự bật Quan tâm.
- `Content` thêm `mentions: readonly string[]` do `contentsOf` tính: body và comment = `mentionedLoginKeys(text)`; title = `[]` (epic: `@tôi` trong body/comment). Lưu cột `content.mentions` (JSON, `NULL` = chưa lập chỉ mục), ghi cùng `upsertContents`.
- **Chạy bù lúc khởi động**: use case `IndexContentMentions` (Tracking) lập chỉ mục mọi `content` có `mentions IS NULL` theo lô 500 trong `UnitOfWork`, idempotent; composition root chạy một lần trước khi poller chạy (cả nhánh fake: DB rỗng thì không làm gì). Log một dòng `[tracking] MENTIONS_INDEXED count=<n>` khi `n > 0` (không login, không nội dung).
- **Nguồn Quan tâm tự bật** của người xem có khoá `k` với issue I (tính lúc đọc): `mentioned` = có body/comment của I có `k` trong `mentions` (thời điểm nguồn = `Content.ghUpdatedAt` của nội dung đó); `commented` = có comment của I có `author` khoá = `k` (thời điểm = `ghCreatedAt`). Tác giả issue không tính (epic Phản biện 5).
- **Quan tâm** (105) ⇔ có ít nhất một nguồn tự bật. Hàm `interestOf({ autoSourceAt: string | null, manual: null })` để sẵn chỗ cho 106 (`manual = { state: "on" | "off", at }`: bản ghi mới nhất giữa nguồn tự bật và bản ghi tay thắng); 105 luôn `manual = null`, không có bảng tay.

### D-5. Liên quan tới tôi (Tracking, domain thuần)
- `relevanceFor({ assignees, contents: [{ kind, author, mentions, ghCreatedAt, ghUpdatedAt }] }, loginKey) → { relevant: boolean; reasons: readonly ("assigned" | "mentioned" | "commented")[] }`. `relevant` ⇔ `assigned` (khoá thuộc assignee hiện tại, D-1) ∨ Quan tâm (D-4). `reasons` theo thứ tự cố định `assigned`, `mentioned`, `commented` (109 dùng; 105 không trả ra API).
- Tính **lúc đọc** theo login đã khớp hiện tại (`githubIdentityOf` của 104). Chưa khớp → không lọc.
- Bị bỏ assign mà không có nguồn Quan tâm → không còn liên quan ở lần đọc kế tiếp (không cần event).

### D-6. Chuông và "Đánh dấu tất cả" lọc theo liên quan (read model + route)
| Thành phần | Sau 105 |
|---|---|
| `UnreadQuery.get({ viewer, scope, relevantTo })` | `relevantTo: { loginKey } \| null`. `null` (chưa khớp) → **y hệt 103/104**. Có → `count`, `items`, `asOf` chỉ trên issue chưa đọc ∩ trong phạm vi ∩ liên quan. Đọc assignee hiện tại và siêu dữ liệu `Content` (không đọc `text`) của các ứng viên trong cùng `UnitOfWork` |
| `MarkAllRead.run(viewer, upTo, scope, relevantTo)` | Chỉ ghi dấu cho issue **đang đếm trên chuông** (cùng lọc như trên); issue không liên quan giữ chưa đọc (Inbox vẫn hiện chấm) |
| `GET /api/unread` | truyền `relevantTo` từ `githubIdentityOf` (đã gọi ở 104); trường `github` không đổi |
| `PUT /api/unread/mark-all-read` (self), `POST` cùng đường dẫn (write, admin) | gọi `githubIdentityOf` của người gọi, truyền `relevantTo` |
| `IssueListQuery`, `IssuePageQuery`, `ViewingProjectQuery` (`/projects` số chưa đọc) | **không lọc** (Câu hỏi 7); read state theo người gồm cả `assignedAt` (Inbox hiện chấm chưa đọc cho issue vừa được assign) |
| `PUT/POST /api/issues/:id/read\|unread` | không đổi route; read state gồm `assignedAt` (D-3) |

### D-7. Web
- `bell-data.ts`: đã khớp → câu **"Đang lọc theo "** + `bell-github-login` + link "Đổi" (thay "Đã khớp GitHub: " của 104; 104 không khoá câu này). Chưa khớp: giữ nguyên "Chưa khớp GitHub, đang hiện tất cả".
- `BellData` (shell, ADR-0017) thêm trường tuỳ chọn `emptyText`; translator điền **"Không có issue liên quan chưa đọc."** khi đã khớp; vắng → shell giữ "Không có issue chưa đọc." (006b khoá). `bell-empty` giữ testid.
- `/account` (104): câu giới thiệu thứ hai "Hiện chuông chưa lọc: vẫn báo mọi issue chưa đọc." đổi thành **"Khi đã khớp, chuông chỉ báo issue liên quan tới bạn: đang assign cho bạn, có @bạn, hoặc bạn đã comment."** (copy cuối do GATE 1 hoặc designer chốt; không e2e nào khoá câu này).
- Bảng chủ đề đẩy: không đổi (`translator.issues` đã tải lại `unread` cho mọi người từ 103).

### D-8. Tín hiệu đẩy
- `IssueAssigneesChanged` → `signals.signal(["translator.issues"])` **không đích** (chủ đề tới mọi người có translator; web tải lại chuông, Inbox, `/projects` từ 103 D-5), cả khi chỉ bỏ assign (người bị bỏ assign thấy issue rời chuông không cần tải lại). Không dùng `translator.unread` không đích (chỉ tới admin, 052 AC-5). Chi phí: một lần tải lại chuông của mọi người khi tập assignee đổi, hiếm.

### D-9. Không đổi
- Toast Windows (không lọc, không nghe `IssueAssigneesChanged`; 014 sẽ nghe). Hàng đợi, ưu tiên job (014). `Issue.listening`, "Theo dõi lại" (Quan tâm tách hẳn). Quy tắc "bản dịch mới" (`countsAsNewTranslation`), không xét tác giả comment trong read state (GATE 3 (4)). Phạm vi xem 031. Trang `/account` ngoài một câu. `github-check` (110) giữ hai cờ và output.

## Acceptance criteria
Dữ liệu chung e2e: sau `reset` có admin `fake-user` (chưa khớp: `FakeGitHub` không biết login nào). "Khớp `fake-user`" = `setGitHubUsers(["fake-user"])` rồi mở `/` (lần tra lười của chuông ghi kết quả `matched`) **trước** lần poll có thay đổi assignee (port D-3 chỉ đọc kết quả đã lưu). "Một board" = BASELINE rỗng rồi `seedIssues([...])`, `runPoll`, `runTranslation` (mọi issue chưa đọc với `fake-user`, như 006b/104). Issue: I_A (`acme/web#12` "ログイン画面が崩れる"), I_B, I_C, I_D, I_E như AC-15. "Member DN" như 104 (`dong-nghiep`, translator, `org:fake/1`, context riêng). Đổi assignee mà **không** đẩy `Issue.updatedAt` = `seedIssues` lại cùng `updatedAt` (mô phỏng A1 = `not_bumped`, ca khó nhất). `data-testid`, `data-state`, URL, mã lỗi API là hợp đồng; câu khoá: "Đang lọc theo" (đã khớp), "Không có issue liên quan chưa đọc." (rỗng khi đã khớp).

```gherkin
Scenario: AC-1 Mention (domain, thuần)
  Then mentionedLoginKeys("cc @Fake-User と @dn-github") = ["fake-user", "dn-github"]
  And "@fake-user." , "(@fake-user)", "@fake-user、" → ["fake-user"]
  And "mail a@fake-user.jp", "`@fake-user`", "```\n@fake-user\n```", "~~~\n@fake-user", "    @fake-user" (code thụt) → []
  And "@acme/web-team" → []; "@ab_cd" → ["ab_cd"]; "@-x", "@" → []; login 40 ký tự → []
  And "> @fake-user" (trích dẫn) → ["fake-user"]; "@fake-user @FAKE-USER" → ["fake-user"]

Scenario: AC-2 Liên quan tới tôi (domain, thuần)
  Given khoá "fake-user"
  Then assignees ["Fake-User"] → relevant, reasons ["assigned"]
  And comment có mentions ["fake-user"] → relevant, ["mentioned"]; body có mentions ["fake-user"] → ["mentioned"]
  And comment author "FAKE-USER" → relevant, ["commented"]; cả ba → ["assigned", "mentioned", "commented"]
  And title có "@fake-user" (mentions của title luôn []) → không liên quan
  And chỉ tác giả issue / mention "@acme/team" / không gì → không liên quan, reasons []
  And interestOf({ autoSourceAt: T, manual: null }) → true; autoSourceAt null → false

Scenario: AC-3 Đổi tập assignee (domain, thuần)
  Then assigneeChange(null, { ["a"], 1 }).added = []
  And ({ ["a"], 1 }, { ["A", "B"], 2 }).added = ["B"]; ({ ["a","b"], 2 }, { ["b","a"], 2 }) → []; ({ ["a"], 1 }, { [], 0 }) → []
  And previous total 21 (logins 20) hoặc next total 21 → []
  And trackingDecision: đã lưu chỉ có mốc, mở, updatedAt bằng mốc, assigneesAdded → refresh_silent
  And đã tải nội dung, updatedAt bằng mốc, assigneesAdded → unchanged; chỉ có mốc nhưng đóng hiệu lực → skip_closed; updatedAt mới hơn → refresh / refresh_silent như cũ

Scenario: AC-4 Dấu vừa được assign (domain, thuần)
  Given lastTranslatedAt = T1
  Then mark { readUpTo T1, unreadSince null, assignedAt T2 > T1 } → chưa đọc, unreadAt = T2; assignedAt T0 < T1 với readUpTo T1 → chưa đọc, unreadAt = T1
  And issue chưa từng dịch, assignedAt T2 → chưa đọc, unreadAt T2; mốc đọc > T2 vẫn chưa đọc
  And markReadFor(state, mark, upTo = T1) → đổi, mark { readUpTo T1, unreadSince null, assignedAt null }
  And markReadFor với lastTranslatedAt > upTo → không đổi (newer_translation), assignedAt giữ
  And coveredByUpTo(upTo = T3 ≥ T2) true; upTo giữa T1 và T2 (assign tới sau) false
  And markUnreadFor giữ assignedAt; markAssignedFor(mark, T4) → assignedAt T4
  And assignedAt null: mọi kết quả AC-1 của 103 giữ nguyên

Scenario: AC-5 Port quét có assignees (contract + adapter + fake)
  Given fixture có I_A assignees ["Fake-User", "dn-github"]
  Then cả FakeGitHub và GhCliGateway + fake-gh: scanProject(…, { assignees: true }) → stamp I_A assignees { logins ["Fake-User", "dn-github"], total 2 }; { assignees: false } → assignees null
  And GhCliGateway: query có assignees(first: 20) { totalCount nodes { login } } khi true; khi false đúng từng byte chuỗi query trước 110 (thay test 110 AC-1)
  And fake-gh chế độ assignees-unsupported + { assignees: true } → ném GitHubFailure (lỗi chu kỳ poll như lỗi quét khác)
  And github-check --relevance in đúng ba dòng như 110 (scanMs không assignees, scanMsAssignees có)

Scenario: AC-6 Migration 0032 (SQLite :memory:)
  Given DB ở schema 0031 có issue I1 (chỉ có mốc), content của I2, dấu đọc (user:1, I2)
  When chạy migration 0032
  Then có bảng issue_assignee_set rỗng; issue_read_mark có cột assigned_at NULL ở hàng cũ; content có cột mentions NULL ở hàng cũ
  And /__test__/reset làm issue_assignee_set rỗng

Scenario: AC-7 Ghi tập assignee và phát IssueAssigneesChanged (PollCycle, SQLite :memory:)
  Given project P (gốc của I1, I2, I3); chu kỳ BASELINE với I1 assignees ["a"], I2 [] (I2 thành issue chỉ có mốc)
  Then issue_assignee_set có I1 ["a"], I2 []; không event IssueAssigneesChanged
  When I1 được tải nội dung; chu kỳ kế: I1 ["a", "B"] (updatedAt không đổi), I2 ["c"] (updatedAt không đổi), I3 mới phát hiện với ["d"]
  Then đúng hai event: (I1, added ["B"], removed []), (I2, added ["c"], removed []), projectId = P, occurredAt = giờ Clock; I3 không event (lần quan sát đầu); tập lưu là tập mới
  And I2 chỉ có mốc → được lấy chi tiết (refresh_silent), contentsLoaded true, title/body lưu, không ContentChanged, không job dịch; I1 đã tải nội dung → không lấy chi tiết
  When chu kỳ kế: I1 [] ; I2 đóng theo CloseRule và ["c", "e"]
  Then event (I1, added [], removed ["a", "B"]) và (I2, added [] vì đóng, removed []); tập I1 = [], I2 = ["c", "e"]
  And chuyển sang tập bị cắt (total 25, logins 20) → event added [], removed []; tập không đổi → không event, không ghi hàng; PollReport.stats không có trường mới

Scenario: AC-8 Chưa đọc do vừa được assign (handler + port, SQLite :memory:)
  Given tài khoản u1 GitHub login hiệu lực "dn-github" có kết quả tra matched (login_key "dn-github", cũ hơn 24 giờ); u2 "fake-user" kết quả not_found; u3 "x" có kết quả matched cho khoá cũ "y"; I đã đọc với u1, u2, u3
  When IssueAssigneesChanged { issueId I, added ["DN-GitHub", "fake-user", "x"], removed [], occurredAt T }
  Then chỉ u1 có dấu assignedAt = T; I chưa đọc với u1, unreadAt = T; u2, u3 không có hàng mới
  And event lần hai có added ["dn-github"] lúc T2 → assignedAt = T2
  And added [] (chỉ removed) hoặc không ai khớp → không ghi hàng nào

Scenario: AC-9 Chỉ mục mention (use case, SQLite :memory:)
  When upsertContents comment "cc @Fake-User" và body "なし"
  Then content.mentions của comment = ["fake-user"], của body = []
  Given 3 content có mentions NULL (dữ liệu trước 105), một có "@dn-github" trong code block
  When IndexContentMentions chạy hai lần
  Then lần một ghi mentions cho cả 3 (code block → []), log [tracking] MENTIONS_INDEXED count=3 không chứa login; lần hai không đổi gì, không log

Scenario: AC-10 Chuông và Đánh dấu tất cả lọc theo liên quan (read model + use case, SQLite :memory:)
  Given người xem v (phạm vi all) chưa đọc I_A (assignee "Fake-User"), I_B (không gì), I_C (comment mention @fake-user), I_D (comment tác giả fake-user), I_E (mention trong code)
  Then UnreadQuery relevantTo null → count 5 (như 104); relevantTo "fake-user" → count 3, items I_A, I_C, I_D; asOf = max(giờ, unreadAt của 3 issue đó)
  And issue có hàng issue_assignee_set ["dn-github"] nhưng issue.assignees ["fake-user"] (pha chi tiết cũ) → không assigned; issue không có hàng tập (mở bằng URL) dùng issue.assignees
  When MarkAllRead(v, asOf, all, relevantTo "fake-user")
  Then I_A, I_C, I_D đã đọc với v; I_B, I_E vẫn chưa đọc; marked = 3
  And member phạm vi only: issue liên quan ngoài phạm vi không đếm
  And chỉ đọc cột siêu dữ liệu content (không đọc text) — kiểm bằng repository method riêng

Scenario: AC-11 HTTP
  Given fake-user khớp "fake-user" (GitHub giả biết), board như AC-10, DN chưa khớp
  Then fake-user GET /api/unread → 200, count 3, github { state: "matched", login: "fake-user" }
  And DN GET /api/unread → count như 104 (không lọc), github { state: "unmatched" }
  And fake-user PUT /api/unread/mark-all-read { upTo: asOf } → 200 { marked: 3 }; GET /api/issues → I_B, I_E vẫn unread true
  And POST /api/unread/mark-all-read của admin lọc như PUT
  And bảng route /api/* không đổi URL, tool, mức, thứ tự

Scenario: AC-12 Tín hiệu đẩy
  When PollCycle phát IssueAssigneesChanged (kể cả chỉ có removed)
  Then trạm đẩy nhận signal(["translator.issues"]) không đích; không có signal "translator.unread" không đích do event này
  And chu kỳ không có IssueAssigneesChanged thì tín hiệu như trước 105

Scenario: AC-13 Web: logic thuần
  Then toBellData với github matched → status.text "Đang lọc theo ", login, link "Đổi" và emptyText "Không có issue liên quan chưa đọc."; unmatched → câu 104, không emptyText
  And shell Bell: BellData không có emptyText → "bell-empty" hiện "Không có issue chưa đọc."; có → hiện emptyText
  And copy /account intro2 là câu mới (D-7)

Scenario: AC-14 Bản dịch chỉ gồm comment của chính tôi (domain/use case)
  Given fake-user khớp; I_B đã đọc với fake-user, không liên quan
  When comment mới tác giả "fake-user" trên I_B được phát hiện + dịch
  Then I_B liên quan (commented) và chưa đọc với fake-user (GATE 3 (4)); có trên chuông lọc

Scenario: AC-15 E2E: chuông đã khớp chỉ đếm liên quan, Inbox không lọc
  Given khớp fake-user; một board: I_A assignees ["Fake-User"]; I_B không gì; I_C comment tác giả "dong-nghiep" "@fake-user 確認お願いします"; I_D comment tác giả "fake-user"; I_E comment "`@fake-user` を参照"
  When fake-user mở "/"
  Then trong 10 giây "bell-count" = "3"
  When bấm "bell"
  Then có đúng 3 "bell-item" với data-issue-id I_A, I_C, I_D; "bell-github-status" data-state "matched" chứa "Đang lọc theo"; "bell-github-login" = "fake-user"
  And Inbox có 5 dòng, cả 5 có "issue-row-unread"
  When bấm "bell-mark-all-read"
  Then không còn "bell-count"; panel có "bell-empty" chứa "Không có issue liên quan chưa đọc."
  And dòng I_B và I_E vẫn có "issue-row-unread"; I_A, I_C, I_D không còn

Scenario: AC-16 E2E: bỏ assign thì rời chuông
  Given như AC-15 trước khi đánh dấu (chuông 3)
  When I_A đổi assignees [] (updatedAt giữ nguyên), harness runPoll
  Then trong 10 giây (không tải lại) "bell-count" = "2", không còn "bell-item" I_A
  And dòng I_A trên Inbox vẫn có "issue-row-unread"

Scenario: AC-17 E2E: vừa được assign → chưa đọc dù không có bản dịch mới
  Given admin thứ hai "quan-tri-2" tạo trước bản dịch; GitHub giả biết "fake-user", "quan-tri-2"; mỗi người mở "/" một lần (khớp)
  And một board I_A, I_B (assignees []); fake-user mở "/issues/I_A" rồi "/issues/I_B" (tự đánh dấu đã đọc); "/" không có "bell-count", dòng I_B không có "issue-row-unread"
  When I_B đổi assignees ["fake-user"] (updatedAt giữ nguyên), harness runPoll
  Then trong 10 giây (không tải lại) "bell-count" = "1", "bell-item" là I_B; dòng I_B có "issue-row-unread"
  And runTranslation() trả ok 0 (không job dịch nào); harness toasts() không thêm toast
  And context của quan-tri-2: chuông không có "bell-count" và không có "bell-item" I_B (I_B không liên quan tới họ)
  When fake-user bấm dòng I_B (panel)
  Then trong 10 giây không còn "bell-count", dòng I_B không còn "issue-row-unread"

Scenario: AC-18 E2E: issue chỉ có mốc vừa được assign được tải im lặng
  Given khớp fake-user; BASELINE với I_M (acme/web#30 "古い課題M", assignees []) → I_M chỉ có mốc
  When I_M đổi assignees ["fake-user"] (updatedAt giữ nguyên), harness runPoll
  Then trong 10 giây "bell-count" = "1"; "bell-item" I_M có title "古い課題M"
  And runTranslation() trả ok 0
  When bấm "bell-item" I_M
  Then trang issue có "issue-title-ja" chứa "古い課題M", không có "issue-not-loaded"; trong 10 giây không còn "bell-count"

Scenario: AC-19 E2E: member đã khớp, chuông và Đánh dấu tất cả của riêng mình
  Given member DN khớp "dn-github" (đặt trên /account); một board: I_A assignees ["dn-github"], I_B không gì; dịch xong sau khi tạo DN
  When DN mở "/"
  Then "bell-count" = "1", "bell-item" I_A
  When DN bấm "bell-mark-all-read"
  Then không còn "bell-count"; dòng I_B của DN vẫn "issue-row-unread"
  And context fake-user (chưa khớp): "bell-count" = "2" suốt kịch bản, "bell-github-status" data-state "unmatched"

Scenario: AC-20 E2E: chưa khớp giữ hành vi cũ, assign không làm chưa đọc
  Given không setGitHubUsers; một board I_A, I_B; fake-user đã đọc cả hai
  When I_A đổi assignees ["fake-user"] (updatedAt giữ nguyên), harness runPoll
  Then sau 7 giây "/" vẫn không có "bell-count"; dòng I_A không có "issue-row-unread"
  And "bell-github-status" data-state "unmatched" chứa "Chưa khớp GitHub, đang hiện tất cả"

Scenario: AC-21 E2E: comment của chính tôi đưa issue vào chuông
  Given khớp fake-user; một board I_B (không liên quan), fake-user đã đọc I_B
  When I_B có comment mới tác giả "fake-user", harness runPoll + runTranslation
  Then trong 10 giây "bell-count" = "1", "bell-item" I_B

Scenario: AC-22 E2E đã khoá
  Then toàn bộ e2e/specs/** xanh; e2e/specs.lock.json chỉ thêm dòng 105 và đổi dòng 104 (re-lock AC-11, AC-13 nếu user duyệt Câu hỏi 13)
  And 006b-read-state, 006b-translation-queue, 008, 010, 011, 013a, 023, 027, 030, 031, 048, 052, 084, 103, 108 xanh không sửa

Scenario: AC-23 Bảng kiểm Windows (thủ công, không chặn merge)
  Given bản 105 trên máy thật; admin và một member đã khớp login GHES
  When một đồng nghiệp assign tôi vào một issue trên board (không comment)
  Then trong một chu kỳ poll chuông của tôi có issue đó chưa đọc; chuông người kia không đổi
  When bỏ assign (tôi chưa comment, không bị @)
  Then issue rời chuông ở chu kỳ sau
  And comment có @tôi → issue vào chuông kèm bản dịch; chuông người không liên quan không có
  And ghi số đếm chuông (liên quan) và số chưa đọc trên Inbox mỗi ngày trong tuần dùng thật (A6, chỉ số)
  And app.log không có login nào; dòng [poll] như trước 105
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/tools/translator/contexts/tracking/domain/mentions.test.ts` (mới) |
| AC-2 | unit | `apps/app/src/tools/translator/contexts/tracking/domain/relevance.test.ts` (mới) |
| AC-3 | unit | `contexts/tracking/domain/assignee-change.test.ts` (mới), `tracking-decision.test.ts` |
| AC-4 | unit | `contexts/tracking/domain/read-state.test.ts` |
| AC-5 | unit (contract + adapter + fake + CLI) | `shared/ports/testing/github-gateway.contract.ts`, `contexts/tracking/infrastructure/gh-cli/gh-cli-gateway.test.ts`, `test-harness/fake-github.test.ts`, `cli/github-check/run-github-check.test.ts` |
| AC-6 | unit (migration) | `apps/app/src/shared/infrastructure/sqlite/migrations.test.ts`, test harness reset |
| AC-7 | unit (SQLite `:memory:`) | `contexts/tracking/application/poll-cycle.test.ts` |
| AC-8 | unit | `contexts/tracking/application/mark-unread-on-assignees-added.test.ts` (mới), test truy vấn Identity mới |
| AC-9 | unit | `contexts/tracking/application/index-content-mentions.test.ts` (mới), `sqlite-tracking-repository.test.ts` |
| AC-10 | unit | `apps/app/src/tools/translator/queries/unread.test.ts`, `contexts/tracking/application/mark-read.test.ts` |
| AC-11 | unit (HTTP `app.request`) | test HTTP translator hiện có, `apps/app/src/server/api-route.test.ts` |
| AC-12 | unit | test `wireTranslatorSignals` / `composition-root` hiện có |
| AC-13 | unit (web) | `apps/app/web/src/tools/translator/features/unread/bell-data.test.ts`, test shell chuông, test copy `/account` |
| AC-14 | unit | `queries/unread.test.ts` |
| AC-15 … AC-21 | e2e | `e2e/specs/105-relevant-to-me-bell.spec.ts` (mới) |
| AC-22 | e2e (toàn bộ) + `pnpm e2e:lock:check` | `e2e/specs/**` + re-lock 104 (chặn, Câu hỏi 13) |
| AC-23 | thủ công | `docs/spikes/diagnose.md` mục mới "Kiểm liên quan tới tôi (105)" |

### Re-lock e2e đã khoá
| File:dòng | Test | Vì sao vỡ | Trong danh sách cho phép? |
|---|---|---|---|
| `e2e/specs/104-my-github-login.spec.ts:173` | `AC-11 E2E: khớp sau khi GitHub có login, có cache` | sau khi khớp `Fake-User`, I_A/I_B không liên quan → chuông 0, không còn `bell-count` "2" | **Không** (chặn) |
| `e2e/specs/104-my-github-login.spec.ts:177-179` | cùng test | chú thích "104 chưa lọc", `bell-count` "2", 2 `bell-item` | **Không** (chặn) |
| `e2e/specs/104-my-github-login.spec.ts:261` | `AC-13 E2E: lỗi tra không chặn, không ăn lỗi của poller, thử lại sau 10 phút` | đã khớp `fake-user` → `bell-count` không còn "2" | **Không** (chặn) |

Đã soát, không đổi: 006b (mọi test chưa khớp; câu `bell-empty` 006b:183 giữ cho chưa khớp), 027 j/k và panel, 030 AC-19, 031 (member chưa khớp), 048 (số `/projects` không lọc), 052 AC-5/AC-6 (`IssueAssigneesChanged` chỉ phát `translator.issues`, e2e 052 không đổi assignee), 084 AC-4 (thứ tự Tab: không thêm phần tử), 103 (mọi người chưa khớp), 104 AC-10/12/14/15 (AC-12: DN không có issue; câu matched không bị khoá), 108, 010. Mọi e2e cũ để `assignees: []`, nên không phát `IssueAssigneesChanged`, không lấy chi tiết thêm. Re-lock được phép trước (031, 052, 010, 048, 027) **không cần** cho 105.

Ghi chú cho e2e-writer: "khớp" phải xảy ra (mở `/` hoặc `/account` sau `setGitHubUsers`) **trước** `runPoll` có đổi assignee; đổi assignee bằng `seedIssues` lại cùng `updatedAt`; comment có tác giả qua `SeedIssue.comments[].author`; kiểm "không dịch" bằng `runTranslation()` (`ok: 0`) và `toasts()`; cửa sổ quan sát 7 giây và hai context như 103.

## Tác động domain
- Thuật ngữ mới / sửa (→ `ubiquitous-language.md`, dạng draft 105): **Liên quan tới tôi** (`relevanceFor`), **Quan tâm** (105: chỉ nguồn tự bật, `interestOf`), **Nguồn tự bật Quan tâm** (`mentioned` \| `commented`), **Mention** (`mentionedLoginKeys`, `Content.mentions`), **Tập assignee** (`issue_assignee_set`, `ProjectIssueStamp.assignees`), **Vừa được assign** (event `IssueAssigneesChanged`, `IssueReadMark.assignedAt`); sửa **Chưa đọc**, **Dấu đọc**, **Chuông**, **Mốc của issue trên board**, **Lần quét board**.
- Aggregate / invariant (Tracking): tập assignee là sự thật chung của issue (theo lần quét), ghi khi khác; lần quan sát đầu không phải thay đổi; "vừa được assign" chỉ ghi dấu cho người xem đã khớp, chỉ issue mở hiệu lực, chỉ khi tập không bị cắt; Quan tâm và liên quan tính lúc đọc theo login đã khớp hiện tại; mở issue xoá dấu vừa được assign; "Đánh dấu tất cả" không nuốt lần assign tới sau `upTo` và chỉ đụng issue đang đếm trên chuông.
- Event: **`IssueAssigneesChanged { projectId, issueId, added, removed, occurredAt }`** (Tracking, mới; phát khi tập assignee đã quan sát đổi; `added` chỉ có login khi issue mở hiệu lực và tập không bị cắt; Tracking tự nghe; trạm đẩy nghe; 014 sẽ nghe `added`).
- Port: `GitHubGateway.scanProject` (`ScanOptions.assignees`, `ProjectIssueStamp.assignees`); **`GitHubLoginOwners`** (Tracking application, mới; adapter ở composition root bọc truy vấn Identity); `TrackingRepository` thêm đọc/ghi tập assignee, siêu dữ liệu content cho liên quan, chỉ mục mention; `BellData.emptyText` (shell).
- Migration: **`0032`** (`issue_assignee_set`; `issue_read_mark.assigned_at`; `content.mentions`).
- ADR: **ADR-0050 (Proposed) "Liên quan tới tôi: assignees ở pha quét, vừa được assign, Quan tâm tính lúc đọc"** (`docs/architecture/adr/0050-relevant-to-me.md`, "ADR cần viết" 3 của epic, phần 105). Khi xong: ADR-0010 và ADR-0022 thêm mục "Bổ sung (105)", ADR-0048 thêm dòng hệ quả (`assignedAt`), ADR-0049 Hệ quả đã thực hiện (port `GitHubLoginOwners`). Số `0050` có thể đụng 112 nếu 112 chọn ADR mới thay vì sửa ADR-0025 (112 Câu hỏi 9, mặc định sửa ADR-0025): story merge sau đánh lại số.

## UI (nếu có)
Không màn mới, không testid mới. Ràng buộc cho designer (nếu GATE 1 chọn có bước design; mặc định không, Câu hỏi 12):
- Dòng trạng thái chuông khi đã khớp giữ bố cục 104 (icon check `--status-ok`, `bell-github-login` mono, link "Đổi"), chỉ đổi câu thành "Đang lọc theo " + login. Vẫn nằm **sau** `bell-mark-all-read` theo DOM (084 AC-4).
- Câu rỗng khi đã khớp: "Không có issue liên quan chưa đọc." trong `bell-empty` (chưa khớp giữ câu 006b).
- `/account` intro 2: câu mới ở D-7 (giữ hai dòng giới thiệu, không thêm phần tử).
- Không hiện lý do trên mục chuông (109), không nút Quan tâm (106).

## Ngoài phạm vi
- Lý do trên mục chuông (109); nút Quan tâm/Bỏ quan tâm và bảng bản ghi tay (106); tab Inbox Liên quan/Tất cả, lọc `/projects` (107); Ghim (111).
- Toast assign/mention, ưu tiên hàng đợi "liên quan tới tôi", kèm title (014).
- Dịch tự động issue chỉ có mốc vừa được assign (Câu hỏi 5); event bỏ assign; tác giả issue là nguồn Quan tâm (epic Phản biện 5); mention team; review request.
- Admin xem/sửa GitHub login của member (epic GATE 3 (7)).

## Câu hỏi mở
(Orchestrator chọn mặc định nếu epic không chặn; mỗi câu có mặc định đề xuất và lý do. Câu 13 cần **user** (ngoài quyền uỷ của campaign).)
1. [ ] Lưu "vừa được assign" ở trường riêng `assignedAt` của dấu đọc hay dùng lại `unreadSince`? **Mặc định: trường riêng** (D-3). Lý do: mục chuông hiện đúng thời điểm assign và xếp đúng chỗ; "Đánh dấu tất cả" không nuốt lần assign tới sau; 109 biết lý do. Dùng lại `unreadSince` gọn hơn một cột nhưng mục hiện giờ bản dịch cũ (Phản biện 4).
2. [ ] Quan tâm tự bật tính lúc đọc từ nội dung đã lưu theo login hiện tại, hay ghi hàng (người, issue) lúc poll? **Mặc định: tính lúc đọc** (D-4, Phản biện 2). Hệ quả chấp nhận: sửa comment bỏ `@tôi` thì nguồn đó mất; đổi login thì Quan tâm đi theo login mới. Ghi hàng lúc poll giữ Quan tâm cả khi nguồn mất, nhưng cần gieo lúc ra mắt và ánh xạ login → người lúc poll cho mọi comment.
3. [ ] Chỉ mục mention: cột `content.mentions` + chạy bù lúc khởi động, hay quét text lúc đọc? **Mặc định: cột + chạy bù** (D-4). Lý do: chuông làm mới mỗi 30–60 giây và theo SSE cho nhiều người; quét text mọi comment của mọi issue chưa đọc mỗi lần là nặng; 107 cần lọc trên mọi issue trong phạm vi.
4. [ ] "Vừa được assign" chỉ với issue **mở hiệu lực**? **Mặc định: có.** Lý do: issue đóng không lấy chi tiết (F5 của epic), Inbox mặc định lọc Mở; assign trên issue đóng hiếm. Issue đóng vẫn **liên quan** nếu đang assign (chuông chỉ hiện nếu chưa đọc vì lý do khác).
5. [ ] Issue chỉ có mốc vừa được assign: tải nội dung **im lặng** (không dịch) hay tải + xếp dịch (`requested`)? **Mặc định: im lặng** (D-2). Lý do: dịch tạo bản dịch mới → chưa đọc với **mọi** người trong phạm vi, trái "chưa đọc với người đó". Hệ quả: title trên chuông hiện tiếng Nhật tới khi admin "Dịch ngay" hoặc issue có thay đổi kế tiếp (014 có thể xếp dịch theo ưu tiên liên quan).
6. [ ] Dấu vừa được assign chỉ cho người xem **đã khớp** (kết quả tra đã lưu, bất kể tuổi), không tra lười lúc poll, gồm cả tài khoản đang bị khoá? **Mặc định: có.** Lý do: giữ e2e đã khoá (`fake-user` chưa khớp, epic Phản biện 6); poll không chờ `gh`; người chưa từng mở app sau 104 chưa có kết quả tra (lần mở đầu tra ngay). Tài khoản khoá: vô hại.
7. [ ] Inbox, trang issue và số chưa đọc ở `/projects` không lọc theo liên quan ở 105? **Mặc định: có (không lọc).** Lý do: epic dòng 105 chỉ nêu chuông; tab Inbox và số theo tab là 107 ("Để sau: bộ đếm theo tab trên `/projects`"); giữ 048 khoá.
8. [ ] "Đánh dấu tất cả" trên chuông đã lọc chỉ đánh dấu issue đang đếm (liên quan)? **Mặc định: có.** Lý do: 103 D-2 "chỉ ghi dấu cho issue đang đếm trên chuông"; đánh dấu cả issue không liên quan làm mất chấm chưa đọc trên Inbox mà người dùng không thấy.
9. [ ] Quá 20 assignee: không phát hiện "vừa được assign" cho issue bị cắt, liên quan theo 20 login nhìn thấy? **Mặc định: có** (D-1). Tăng `first:` lên 100 nếu 110 cho `over20 > 0`.
10. [ ] Mention: body + comment, không title; giữ trong trích dẫn; bỏ code (rào, thụt, inline), `@org/team`, email? **Mặc định: có** (D-4; A5 của epic).
11. [ ] Tín hiệu khi có `IssueAssigneesChanged`: `translator.issues` không đích (mọi người có translator tải lại) hay `translator.unread` có đích từng người được đánh dấu? **Mặc định: `translator.issues` không đích** (D-8). Lý do: không phải đưa danh sách người từ handler ra trạm đẩy; web đã tải lại chuông theo chủ đề này (103 D-5); assign hiếm. Có đích tiết kiệm request hơn nhưng cần event mới mang người xem.
12. [ ] Bỏ bước Design Artifact? **Mặc định: có** (chỉ ba câu chữ, không phần tử mới, như 103 Câu hỏi 7). Copy ở D-7, GATE 1 sửa nếu muốn.
13. [x] (User duyệt 2026-12-16) **(Cần user, chặn GATE 3)** Duyệt re-lock `e2e/specs/104-my-github-login.spec.ts` (không trong danh sách cho phép). Đề xuất sửa tối thiểu, giữ ý chính của 104 (khớp + cache + lỗi tra không ăn lỗi poller): AC-11 dòng 173 và 178–179: bỏ kiểm `bell-count` "2" / 2 `bell-item` (hoặc đổi thành: không có `bell-count`, có `bell-empty` chứa "Không có issue liên quan chưa đọc."), bỏ chú thích "104 chưa lọc"; AC-13 dòng 261: bỏ dòng `bell-count` "2" (phần còn lại của bước, mở chuông + `runPoll` FAIL network, giữ nguyên). Phương án không re-lock: **không có** (quyết định epic "chuông = liên quan ∩ chưa đọc khi đã khớp" làm hai dòng này sai).
14. [ ] Một story hay tách 105a/105b (Phản biện 10)? **Mặc định: một story, tách nếu implementer thấy vượt một ngày** (như 103, 104). 105a: D-1, D-4–D-8 (ghi tập, phát `IssueAssigneesChanged` với `removed` và tín hiệu; `added` luôn rỗng), AC-1, 2, 5, 6, 9–16, 19–21; 105b: D-2 (`added`, tải im lặng), D-3, handler, AC-3, 4, 7, 8, 17, 18.

## Kế hoạch implement
(Thứ tự domain → application → infrastructure → HTTP → UI; mỗi bước một commit, test xanh. Commit `feat(tracking): … (105)`.)
1. **Domain** (AC-1–AC-4): `mentions.ts` (`mentionedLoginKeys`), `relevance.ts` (`relevanceFor`, `interestOf`), `assignee-change.ts`; `read-state.ts` thêm `assignedAt` (`readStateFor`, `unreadAt`, `markReadFor`, `coveredByUpTo`, `markAssignedFor`); `tracking-decision.ts` thêm `assigneesAdded`; `contentsOf` thêm `mentions`.
2. **Migration `0032`** + test (AC-6): `CREATE TABLE issue_assignee_set (issue_id TEXT NOT NULL PRIMARY KEY REFERENCES issue (id), logins TEXT NOT NULL, total INTEGER NOT NULL, observed_at TEXT NOT NULL) STRICT`; `ALTER TABLE issue_read_mark ADD COLUMN assigned_at TEXT`; `ALTER TABLE content ADD COLUMN mentions TEXT`; sửa chỉ mục ứng viên chưa đọc nếu cần (`assigned_at IS NOT NULL`). Harness `/reset` xoá bảng mới.
3. **Port quét** (AC-5): `ScanOptions.assignees`, `ProjectIssueStamp.assignees`; `GhCliGateway.scanProject` dùng `scanQuery({ withAssignees })`; `FakeGitHub`; contract test; sửa test 110 AC-1 thành "khi `assignees: false`"; `github-check` giữ output.
4. **Repository** (AC-9, phần ghi AC-7): đọc/ghi `issue_assignee_set`; `upsertContents` ghi `mentions`; đọc siêu dữ liệu content (`id, issue_id, kind, author, mentions, gh_created_at, gh_updated_at`, không `text`) theo lô issue; dấu đọc ba trường; `listUnread` thêm ứng viên `assigned_at`. Use case `IndexContentMentions` + gọi ở composition root trước poller.
5. **`PollCycle`** (AC-7): `assigneesAdded` trước pha bất đồng bộ; ghi tập + phát `IssueAssigneesChanged` trong transaction cuối (cả BASELINE: chỉ ghi); kiểu event ở `shared/events` của translator.
6. **Handler + port** (AC-8): `GitHubLoginOwners` (Tracking application); truy vấn đọc Identity (người xem đã khớp theo khoá, SQL trên `user_account` + `github_login_check`); adapter ở composition root (nhánh thật và fake); `MarkUnreadOnAssigneesAdded` nối bus.
7. **Read model + use case** (AC-10, AC-14): `UnreadQuery` và `MarkAllRead` nhận `relevantTo`; hàm đọc "assignee hiện tại".
8. **HTTP + tín hiệu** (AC-11, AC-12): `/api/unread` và hai route mark-all truyền `relevantTo` từ `githubIdentityOf`; `wireTranslatorSignals` thêm `IssueAssigneesChanged` → `translator.issues`.
9. **Web** (AC-13): `bell-data.ts` câu "Đang lọc theo ", `emptyText`; `BellData.emptyText` trong shell `Bell`; copy `/account` intro 2.
10. **E2E** (AC-15…AC-21) do e2e-writer viết và khoá; re-lock 104 (AC-11, AC-13) chỉ sau khi user duyệt Câu hỏi 13.
11. **Docs**: translator README (chuông lọc liên quan, vừa được assign), UL/`tracking.md`/`identity-access.md`/`context-map.md` bỏ chữ "draft 105", ADR-0050 → Accepted, bổ sung ADR-0010/0022/0048/0049, `docs/spikes/diagnose.md` mục AC-23, `docs/operations/README.md` (dòng `[tracking] MENTIONS_INDEXED`), dòng 014 của roadmap (đã tách: phát hiện dùng `IssueAssigneesChanged.added`).

## Xem lại khi có kết quả 110
Kết quả GHES thật ghi ở `docs/spikes/ghes-assignee-login.md` mục "Lần 1". Khi có:
| Dòng 110 | Nếu | Sửa gì ở 105 |
|---|---|---|
| `ASSIGNEES ratio` (A2) | ≤ 2 | Giữ nguyên. Ghi số vào ADR-0050 + bổ sung ADR-0022 |
| | > 2 và `PROBE RESULT assign=bumped unassign=bumped` (A1) | Có thể chuyển nguồn assignees sang **pha chi tiết**: poller gọi `scanProject(…, { assignees: false })`, so tập trong `refreshIssue` (tập cũ `issue_assignee_set` vs snapshot) thay vì ở lần quét; quy tắc tải im lặng D-2 hết cần. Domain (D-3–D-5), read model, web, e2e không đổi. Issue chỉ có mốc cũ có assignee: theo bảng diễn giải 110 (`openAssignedOld`) |
| | > 2 và A1 `not_bumped`/`mixed` | Không phương án nào đủ: `/roadmap replan` (bảng 110: query riêng `nodes(ids:)` cho issue `OPEN`, hoặc chu kỳ thưa hơn) |
| `PROBE RESULT` (A1) | `bumped` | D-2 (`refresh_silent` khi chỉ đổi assignee) gần như không chạy; giữ làm lưới an toàn |
| | `not_bumped`/`mixed` | Khẳng định D-2 là cần thiết; không sửa |
| | `no_change` hai lần | Không kết luận được; 105 vẫn đúng (không dựa vào A1), báo user |
| `maxAssignees`, `over20` | `over20 > 0` | Tăng `first:` (vd 100) ở `scanQuery` và `fetchIssueDetails`, đo lại `ratio` |
| `pages ≠ pagesAssignees` | bất thường | Báo lại; không bật 105 trên máy thật tới khi rõ |
| `LOGIN selfUpper` (A3) | `NOT_FOUND` | Không ảnh hưởng so assignee (luôn chữ thường); 104 đã ghi hệ quả (gõ đúng hoa thường khi tra) |
| `mineOpen` | – | Mốc cho A6 (epic mục 3.1), so với số chuông lọc ở cổng dùng thật M2 |
| `openAssignedOld` (A4) | – | Hết cần với phương án quét; chỉ dùng nếu chuyển sang pha chi tiết |

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích + GATE 1 | 2026-12-15 | Analyst: 23 AC (unit AC-1–14, e2e AC-15–21, AC-22 lock, AC-23 tay), ADR-0050 Proposed, migration 0032, không cần design. Làm không chờ kết quả 110 (user 2026-12-15), phương án an toàn đọc assignee ở pha quét; bảng "Xem lại khi có kết quả 110". Orchestrator duyệt theo quyền uỷ mặc định Câu 1–12, 14. Câu 13 (re-lock 104 AC-11, AC-13, ngoài danh sách) đã hỏi user; chặn bước lock của 105 |
| 3 E2E + GATE 3 | 2026-12-15 | `e2e/specs/105-relevant-to-me-bell.spec.ts` (7 test, AC-15…AC-21), không thêm harness (route `/__test__/github/issues` đã nhận `assignees`; implementer: `FakeGitHub.scanProject(…, { assignees: true })` trả `{ logins, total }`, seed lại cùng `updatedAt` chỉ đổi tập; `/reset` xoá `issue_assignee_set`). Orchestrator duyệt + lock spec 105 theo quyền uỷ. Re-lock 104 AC-11/AC-13 chưa làm, chờ user (Câu 13) |
| 4 Implement pass 1 | 2026-12-15 | Domain (AC-1–AC-4, AC-9 phần `contentsOf`): `mentions.ts`, `assignee-change.ts`, `relevance.ts`, `read-state.ts` (`assignedAt`, `markAssignedFor`), `tracking-decision.ts` (`assigneesAdded` → `refresh_silent`), `Content.mentions`. Test cũ chỉ thêm trường mới vào literal (`assignedAt: null`, `mentions: []`) |
| 4 Implement pass 2 | 2026-12-15 | Migration `0032` (AC-6) + test; `/reset` xoá `issue_assignee_set` (test harness); `run-user.test.ts` đổi schema mới nhất 31 → 32 |
| 4 Implement pass 3 | 2026-12-15 | Port quét (AC-5): `ScanOptions.assignees`, `ProjectIssueStamp.assignees`; `GhCliGateway`, `FakeGitHub`, contract test hai giá trị; test 110 AC-1 thành "khi `assignees: false`"; `github-check` gọi `assignees: false`, giữ `scanProjectWithAssignees` |
| 4 Implement pass 4 | 2026-12-15 | Repository (AC-9, phần ghi AC-7): `issue_assignee_set`, `content.mentions`, dấu đọc ba trường, `listRelevanceContents` (không `text`); `IndexContentMentions` chạy ở composition root (cả nhánh fake) |
| 4 Implement pass 5 | 2026-12-15 | `PollCycle` (AC-7): `assigneesAdded` trước pha bất đồng bộ và khi quyết định lại trong transaction; ghi tập + phát `IssueAssigneesChanged` trong transaction cuối (BASELINE chỉ ghi) |
| 4 Implement pass 6 | 2026-12-15 | Handler + port (AC-8): `GitHubLoginOwners` (Tracking), truy vấn `SqliteMatchedGitHubLogins` (Identity & Access), adapter ở composition root, `MarkUnreadOnAssigneesAdded` nối bus |
| 4 Implement pass 7 | 2026-12-15 | Read model + use case (AC-10, AC-14): `keepRelevant` dùng chung; `UnreadQuery.get({ relevantTo })`, `MarkAllRead.run(…, relevantTo)`; `asOf` xét cả `assignedAt` |
| 4 Implement pass 8 | 2026-12-15 | HTTP + tín hiệu (AC-11, AC-12): `/api/unread` và hai route mark-all truyền `relevantTo`; `IssueAssigneesChanged` → `translator.issues` không đích |
| 4 Implement pass 9 | 2026-12-15 | Web (AC-13): "Đang lọc theo ", `BellData.emptyText`, `bellEmptyText` của shell, `/account` intro 2; test 104 AC-9 web "câu không nói đang lọc" đổi theo D-7 |
| 4 Implement pass 10 | 2026-12-15 | Docs: ADR-0050 Accepted, bổ sung ADR-0010/0022/0048/0049, UL/`tracking.md`/`identity-access.md`/`context-map.md` bỏ "draft", README translator, `testing-harness.md`, `diagnose.md` mục "Kiểm liên quan tới tôi (105)", `operations/README.md` dòng `[tracking]`, roadmap dòng 014. `pnpm typecheck && pnpm test && pnpm e2e:lock:check` xanh; e2e chưa chạy được ở máy implement (trình duyệt bị chặn); 104 AC-11/AC-13 dự kiến đỏ tới khi user duyệt re-lock (Câu 13) |
| 5 Review | 2026-12-15 | APPROVE, 0 blocker, 2 should-fix (sửa), nit: (1) `PollCycle`: issue `refresh_silent` chưa tải được (chi tiết `missing` hoặc transaction lỗi) không lưu tập assignee, không phát `IssueAssigneesChanged`, vòng sau thử lại (test AC-7 thêm 2 ca); (2) `mentionedLoginKeys`: dòng ```` ``` ```` có `` ` `` phía sau trên cùng dòng là inline code, không mở rào (CommonMark); nit đã sửa: bỏ mention trong HTML comment `<!-- … -->` (kể cả nhiều dòng), `getAssigneeSets` trong transaction chỉ gọi khi `refresh_silent`, `keepRelevant` chỉ đọc siêu dữ liệu content của issue chưa liên quan theo assign (`isAssignedTo`; test `relevant-issues.test.ts`). Nit giữ nguyên: code thụt trong mục danh sách bị tính là code; BASELINE của project mới thêm nuốt một lần đổi assign (ghi một dòng ở ADR-0050 Hệ quả); câu phụ chuông "Issue có bản dịch mới sẽ hiện ở đây." để 109. UL dòng Mention cập nhật |
| 6 Verify | 2026-12-15 | CI trên b642b6a: 7 e2e 105 xanh, 569 passed; chỉ 104 AC-11 và AC-13 đỏ đúng dự kiến (số chuông "2" sau khi khớp, chờ user duyệt re-lock, Câu 13). Unit 6371 |
| 3b Re-lock 104 | 2026-12-16 | User duyệt Câu 13 ("Ok"). Sửa tối thiểu `104-my-github-login.spec.ts`: AC-11 bỏ kiểm `bell-count` "2"/2 `bell-item`, thay bằng không có `bell-count` + `bell-empty` "Không có issue liên quan chưa đọc."; AC-13 bỏ dòng `bell-count` "2". Orchestrator lock lại |
| 6 Verify lần 2 | 2026-12-16 | CI trên e908f26 xanh: 584 e2e passed (gồm 104 AC-11/13 sau re-lock), 1 flaky 092 AC-9 không liên quan; unit 6436 |
| 7 Đóng | 2026-12-16 | Spec done, roadmap ✅, campaign ✅ |
