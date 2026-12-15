# 109 — Lý do trên từng mục chuông

- Trạng thái: done
- Tool: translator (read model chuông `UnreadQuery`, `GET /api/unread`, web `features/unread`); chạm nền tảng: shell chuông (`BellEntry.reason`, `BellData.emptyHint` tuỳ chọn, ADR-0017)
- Context: **Tracking** (domain: lý do liên quan, thứ tự ưu tiên, chỗ sẵn cho Quan tâm tay của 106; không migration); read model `queries/unread.ts`; web shell + web translator
- Cần UI: **có, ít** (không màn mới: một nhãn chữ trong dòng meta của mỗi `bell-item` khi đã khớp; câu phụ khi chuông rỗng). Đề xuất **không cần Design Artifact** (Câu hỏi 8)

> **Nguồn:** dòng 109 của `docs/product/roadmap.md` ("Lý do trên từng mục chuông ("được assign", "mention bạn", "bạn đã comment", …)"); epic `docs/product/epics/relevant-inbox.md`: mục 8 dòng 109 ("thêm "bạn quan tâm" sau 106 và "đã ghim" sau 111 nếu cần; nhiều lý do thì hiện lý do chính; không hiện khi chưa khớp"), mục 3 mục tiêu 2 (lý do giúp kiểm "không sót việc của tôi"), M2 (109 là công cụ kiểm cổng dùng thật của 105), Nhật ký quyết định GATE 3 (1) (**liên quan = đang assign ∨ đang Quan tâm**; mention và comment của tôi chỉ là nguồn tự bật Quan tâm; Bỏ quan tâm gỡ được). Epic đã chốt các quyết định này; spec không đổi chúng. Nền: 105 (spec `docs/features/105-relevant-to-me-bell/spec.md`, ADR-0050: `relevanceFor` → `{ relevant, reasons }` với `assigned | mentioned | commented`, tính lúc đọc theo login đã khớp; `interestOf({ autoSourceAt, manual })` để sẵn `manual` cho 106; dấu `assignedAt` "vừa được assign"), 104 (`GitHubIdentity`, `BellStatusLine`), 103 (read state theo người xem), 006b/084 (shell chuông).

## User story
Là admin hoặc member có translator đã khớp GitHub login, tôi muốn mỗi mục trên chuông ghi vì sao issue đó liên quan tới tôi ("Được assign", "Mention bạn", "Bạn đã comment"), để biết ngay mình cần làm gì với nó mà không phải mở GitHub xem assignee hay đọc lại comment, và để kiểm được chuông lọc có đúng không.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng story, cỡ S.** 105 đã tính `reasons` (thứ tự cố định `assigned`, `mentioned`, `commented`) nhưng không trả ra API (105 D-5). 109 chỉ đưa lý do ra `GET /api/unread` và vẽ trên mục chuông. Không lọc thêm, không đổi số đếm, thứ tự, `asOf`, "Đánh dấu tất cả", Inbox, trang issue, toast. Không migration, không port mới, không event mới.
2. **Lý do trả lời "vì sao liên quan", không phải "cái gì mới".** Mục chuông hiện vì *chưa đọc* (bản dịch mới, đánh dấu chưa đọc tay, vừa được assign) **và** *liên quan*. Lý do của 109 giải thích vế liên quan (đúng V3 của epic: "không biết vì sao một issue cần mình xem"). Hệ quả: issue đang assign cho tôi có comment mới `@tôi` vẫn hiện "Được assign" (lý do chính), không phải "Mention bạn". Phương án "lý do theo nguồn mới nhất" (kiểu dòng thời gian) cần thời điểm của từng nguồn so với bản dịch mới, phức tạp hơn và khó đoán khi đọc; để Câu hỏi 2.
3. **Lý do phải khớp với Quan tâm khi 106 có Bỏ quan tâm, nên đặt quy tắc ngay ở 109.** Ở 105, `relevanceFor` đưa `mentioned`/`commented` vào `reasons` mỗi khi có nguồn, bất kể Quan tâm (đúng vì 105 chưa có bản ghi tay). Sau 106, người dùng Bỏ quan tâm một issue vẫn đang assign cho họ: nếu giữ cách 105, `reasons` = `["assigned", "mentioned"]`, tức hiện một lý do người dùng đã gỡ. Quy tắc đúng (D-1): nguồn tự bật có thời điểm **không mới hơn** bản ghi "Bỏ quan tâm" thì không còn là lý do; bản ghi "Quan tâm" tay là lý do `interested`. Quy tắc này tương đương `interestOf` của ADR-0050 (bản ghi mới nhất thắng), nên `relevant` của 105 không đổi. Làm ở 109 (hàm thuần, có test với bản ghi tay giả) để 106 chỉ cấp dữ liệu, không phải sửa lại hàm lý do và API (yêu cầu của orchestrator; xem D-8).
4. **"Vừa được assign" và "được assign" dùng chung một nhãn.** Dấu `assignedAt` (105 D-3) là lý do *chưa đọc*, không phải lý do *liên quan*: người vừa được assign rồi bị bỏ assign trước khi đọc thì issue không còn liên quan và rời chuông (105 D-5). Issue còn trên chuông nhờ assign thì `assigned` đúng. Tách nhãn "Vừa được assign" thêm một trạng thái mà người đọc khó phân biệt; Câu hỏi 3.
5. **Chỉ hiện khi đã khớp.** Chưa khớp thì không lọc (104/105), mọi mục có thể không liên quan, nên không có lý do (epic dòng 109). Harness mặc định chưa khớp (`FakeGitHub` không biết login nào, epic Phản biện 6), nên mọi e2e cũ không thấy phần tử mới. Soát ở "Re-lock e2e đã khoá": **không** e2e đã khoá nào phải đổi.
6. **Shell không biết mã lý do của translator** (ADR-0017: shell vẽ, tool cấp dữ liệu). `BellEntry` nhận `reason?: { code, text }` đã dịch sẵn ra chữ; bảng nhãn ở web translator.
7. **Tự mention trong comment của chính mình** (`@tôi` trong comment tôi viết) cho `reasons` = `["mentioned", "commented"]`, lý do chính "Mention bạn" hơi lạ. Bỏ mention do chính tôi viết khỏi lý do sẽ lệch với liên quan của 105 trong ca tôi tự `@` mình ở body issue của mình (105 tính liên quan nhờ mention đó). Hiếm; giữ nguyên ngữ nghĩa 105 (Câu hỏi 7).
8. **Truy cập:** nhãn nằm trong link `bell-item`, nên tên truy cập của link có thêm lý do (đọc ngay sau title). Nhãn là chữ, không tiêu điểm: thứ tự Tab của panel không đổi (084 AC-4).
9. **Câu phụ khi chuông rỗng** ("Issue có bản dịch mới sẽ hiện ở đây.") sai với người đã khớp sau 105 (chuông còn hiện issue vừa được assign, và chỉ issue liên quan). Review 105 để lại cho 109. Đề xuất câu riêng khi đã khớp (D-6, Câu hỏi 6); không e2e nào khoá câu này.
10. **Phụ thuộc còn treo của 105:** re-lock 104 AC-11/AC-13 (105 Câu hỏi 13, chờ user) không do 109 gây ra và 109 không thêm vào. Tới khi user quyết, `pnpm e2e` vẫn đỏ ở hai test đó như sau 105.

## Quyết định thiết kế (đề xuất, chốt ở GATE 1)

### D-1. Mô hình lý do (Tracking, domain thuần, sửa `relevance.ts`)
- `RelevanceReason = "assigned" | "mentioned" | "commented" | "interested"`. Thứ tự trong union là **thứ tự ưu tiên** (Câu hỏi 2): `assigned` > `mentioned` > `commented` > `interested`. `interested` = Quan tâm tay của 106; ở 109 **không có nguồn nào trong production sinh ra** (đặt sẵn, Câu hỏi 5).
- `RelevanceInput` thêm `manualInterest?: ManualInterest | null` (vắng = `null`), `ManualInterest = { state: "on" | "off"; at: string }` (đúng hình `manual` của `interestOf`, ADR-0050).
- `relevanceFor(input, loginKey) → { relevant, reasons }`:
  - `assigned` ⇔ `isAssignedTo(input.assignees, loginKey)` (như 105).
  - **Nguồn tự bật hiệu lực**: nguồn mention (thời điểm `ghUpdatedAt` của content) và nguồn comment của tôi (thời điểm `ghCreatedAt ?? ghUpdatedAt`) như `autoInterestSourceAt` của 105; nếu `manualInterest.state = "off"` thì chỉ giữ nguồn có thời điểm **mới hơn** `manualInterest.at`; còn lại giữ mọi nguồn.
  - `mentioned` ⇔ có nguồn mention hiệu lực; `commented` ⇔ có nguồn comment của tôi hiệu lực; `interested` ⇔ `manualInterest.state = "on"`.
  - `reasons` theo thứ tự ưu tiên, không trùng. **Invariant:** `relevant ⇔ reasons.length > 0`. Tương đương với 105: `relevant = assigned ∨ interestOf({ autoSourceAt, manual: manualInterest })` (unit test kiểm tương đương trên bảng ca).
  - `manualInterest = null` (mọi lời gọi ở 109): kết quả **y hệt** 105 (AC-2 của 105 giữ nguyên).
- `primaryReason(reasons) → RelevanceReason | null` = phần tử đầu (một chỗ quyết định "lý do chính").

### D-2. Lý do trên mục chuông (read model `UnreadQuery`)
- `UnreadItem.reasons: readonly RelevanceReason[] | null`:
  - `relevantTo = null` (chưa khớp) → `null` ở mọi mục;
  - đã khớp → mảng **không rỗng**, theo thứ tự ưu tiên, tính bằng `relevanceFor` của D-1 theo khoá login đã khớp hiện tại (lúc đọc, như 105).
- Chỉ tính cho các mục **được trả về** (`items`, tối đa `UNREAD_ITEMS_LIMIT` = 20), trong cùng `UnitOfWork.run` với `count`/`asOf`. Bước lọc `keepRelevant` (đếm) giữ tối ưu của 105 (issue đang assign không cần đọc content); với ≤ 20 mục trả về, đọc thêm siêu dữ liệu content của issue đang assign để có lý do phụ (một lời gọi `listRelevanceContents`, không đọc `text`). Implementer chọn: `keepRelevant` trả kèm `Relevance` hay hàm riêng; ràng buộc là một snapshot và không đọc `text`.
- Không đổi: `count`, thứ tự `items` (theo `unreadAt`), `asOf`, `MarkAllRead`, `IssueListQuery`, `IssuePageQuery`, `ViewingProjectQuery`.

### D-3. HTTP
- `GET /api/unread`: mỗi phần tử `items[]` thêm `reasons` (D-2). Không route mới, không đổi URL, tool, mức, thứ tự route; trường `github` không đổi.
- Không ghi login hay lý do vào log.

### D-4. Web translator (`features/unread`)
- `UnreadItemDto.reasons?: readonly string[] | null` (chuỗi, không ràng kiểu chặt: web gặp mã lạ thì bỏ qua, không vỡ).
- Bảng nhãn `RELEVANCE_REASON_LABELS` (copy, Câu hỏi 4):

  | Mã | Nhãn |
  |---|---|
  | `assigned` | **Được assign** |
  | `mentioned` | **Mention bạn** |
  | `commented` | **Bạn đã comment** |
  | `interested` | **Bạn đang quan tâm** (đặt sẵn cho 106; 106 được đổi chữ) |

- `toBellData`: `entry.reason = { code, text }` của **mã đầu tiên có nhãn** trong `reasons`; `reasons` vắng, `null`, rỗng hoặc không mã nào có nhãn → không có `reason`.
- Đã khớp → `BellData.emptyHint` = **"Issue assign cho bạn, có @bạn, có comment của bạn hoặc bạn đang quan tâm sẽ hiện ở đây."** (D-6; đã gồm Quan tâm để 106 không phải đổi câu đã khoá). Chưa khớp → vắng.

### D-5. Shell chuông (`Bell.tsx`, `tool-definition.ts`)
- `BellEntry.reason?: { readonly code: string; readonly text: string }` (tuỳ chọn; vắng thì không vẽ gì, DOM như hôm nay).
- Có `reason` → phần tử **đầu tiên** của dòng meta (`itemMeta`) trong link `bell-item`: `<span data-testid="bell-item-reason" data-reason="<code>">text</span>`, rồi dấu `·` như các phần tử meta khác, rồi tên project, nhãn `repo#số`, giờ. Không `tabindex`, không link, không nút.
- Một mục chỉ có **một** nhãn lý do (lý do chính).

### D-6. Câu phụ khi chuông rỗng
- `BellData.emptyHint?: string`; shell: có → hiện thay câu "Issue có bản dịch mới sẽ hiện ở đây."; vắng → giữ câu đó. Đoạn câu phụ thêm `data-testid="bell-empty-hint"` (phần tử có sẵn, chỉ thêm testid). `bell-empty` không đổi (006b, 105 khoá).

### D-7. Không đổi
Số đếm, thứ tự, thời điểm mục chuông; "Đánh dấu tất cả"; định nghĩa liên quan (105); dấu `assignedAt`; tín hiệu đẩy (`IssueAssigneesChanged` → `translator.issues` của 105 đã làm chuông tải lại, nên lý do đổi theo không cần tải trang); Inbox, trang issue, panel, `/projects`; toast Windows; `github-check`; dòng trạng thái chuông.

### D-8. 106 thêm "Bạn đang quan tâm" thế nào (không làm lại 109)
Sau 109, 106 chỉ cần:
1. Lưu bản ghi Quan tâm tay theo (người xem, issue) (bảng + migration của 106) và đọc nó trong cùng snapshot của `UnreadQuery` (và `keepRelevant`, `MarkAllRead`) để truyền `manualInterest` vào `relevanceFor`.
2. Không sửa `relevanceFor`, thứ tự ưu tiên, `UnreadItem.reasons`, DTO, `toBellData`, shell: mã `interested` và nhãn "Bạn đang quan tâm" đã có; "Bỏ quan tâm" tự loại `mentioned`/`commented` cũ khỏi lý do (D-1) và khỏi liên quan (`interestOf`).
3. Tuỳ chọn: đổi chữ nhãn `interested` và `emptyHint` (một chuỗi mỗi cái).
Nếu analyst 106 chọn hình bản ghi tay khác `{ state, at }`, chỉ đổi kiểu tham số `manualInterest`; quy tắc "bản ghi mới nhất thắng" của ADR-0050 giữ. 111 (Ghim tự bật Quan tâm) cũng theo đường này: hoặc Ghim ghi bản ghi Quan tâm tay (`interested`), hoặc thêm mã `pinned` vào cuối union + một nhãn (thêm, không sửa).

## Acceptance criteria
Dữ liệu chung e2e: như 105 (`e2e/specs/105-relevant-to-me-bell.spec.ts`): sau `reset` có admin `fake-user` chưa khớp; "khớp `fake-user`" = `setGitHubUsers(["fake-user"])` rồi mở `/` **trước** `runPoll` có đổi assignee; "một board" = BASELINE rỗng, `seedIssues([...])`, `runPoll`, `runTranslation`. Issue: I_A (`acme/web#12`, assignees `["Fake-User"]`); I_B (không gì); I_C (comment tác giả `dong-nghiep` "@fake-user 確認お願いします"); I_D (comment tác giả `fake-user`); I_F (`acme/web#16`, assignees `["fake-user"]` **và** comment tác giả `dong-nghiep` "@fake-user レビューお願いします"). Đổi assignee mà không đẩy `Issue.updatedAt` = `seedIssues` lại cùng `updatedAt`. `data-testid`, `data-reason`, mã lý do trong API là hợp đồng; câu khoá: bốn nhãn của D-4 (ba nhãn đầu khoá bằng e2e, `interested` bằng unit), câu `emptyHint`.

```gherkin
Scenario: AC-1 Lý do và thứ tự ưu tiên (domain, thuần)
  Given khoá "fake-user", manualInterest vắng
  Then assignees ["Fake-User"] → reasons ["assigned"]
  And assignees ["fake-user"] + comment của người khác mention fake-user → ["assigned", "mentioned"]; primaryReason "assigned"
  And comment tác giả "FAKE-USER" có "@fake-user" → ["mentioned", "commented"]; primaryReason "mentioned"
  And cả ba nguồn → ["assigned", "mentioned", "commented"]
  And không nguồn nào (chỉ tác giả issue, mention trong title, "@acme/team") → relevant false, reasons [], primaryReason null
  And mọi ca AC-2 của 105 cho cùng relevant và reasons như 105

Scenario: AC-2 Quan tâm tay (domain, thuần; chỗ sẵn cho 106)
  Given comment mention fake-user lúc T1, comment tác giả fake-user lúc T2 > T1, không assign
  Then manualInterest { off, T3 > T2 } → relevant false, reasons []
  And manualInterest { off, T1 < T0 < T2 } → reasons ["commented"] (nguồn mới hơn lần Bỏ quan tâm)
  And manualInterest { off, T3 } + assignees ["fake-user"] → reasons ["assigned"]
  And manualInterest { on, T3 }, không nguồn nào → relevant true, reasons ["interested"]
  And manualInterest { on, T0 } + hai nguồn → ["mentioned", "commented", "interested"]
  And trên bảng ca (assign có/không × mỗi nguồn có/không × manual null/on/off trước/sau nguồn): relevant = (reasons không rỗng) = (assigned ∨ interestOf({ autoSourceAt, manual }))

Scenario: AC-3 Read model chuông trả lý do (UnreadQuery, SQLite :memory:)
  Given người xem v (phạm vi all) chưa đọc I_A, I_B, I_C, I_D, I_F (dữ liệu như phần chung)
  When UnreadQuery.get relevantTo "fake-user"
  Then count 4; reasons theo id: I_A ["assigned"], I_C ["mentioned"], I_D ["commented"], I_F ["assigned", "mentioned"]
  And issue liên quan nhờ issue.assignees (không có hàng issue_assignee_set, mở bằng URL) → ["assigned"]
  When relevantTo null
  Then count 5 và mọi mục reasons null; count, thứ tự items, asOf y hệt trước 109
  And với 22 issue liên quan chưa đọc: count 22, 20 items đều có reasons không rỗng; không đọc cột text của content (repository method siêu dữ liệu)

Scenario: AC-4 HTTP
  Given fake-user khớp "fake-user" (GitHub giả biết), board như AC-3; member DN chưa khớp
  Then fake-user GET /api/unread → 200, items[] có reasons như AC-3; github { state: "matched", login: "fake-user" }
  And DN GET /api/unread → items[] có reasons null
  And bảng route /api/* không đổi URL, tool, mức, thứ tự

Scenario: AC-5 Web translator: logic thuần
  Then toBellData với item reasons ["assigned", "mentioned"] → entry.reason { code "assigned", text "Được assign" }
  And ["mentioned"] → "Mention bạn"; ["commented"] → "Bạn đã comment"; ["interested"] → "Bạn đang quan tâm"
  And ["pinned-chua-biet", "commented"] → { "commented", "Bạn đã comment" }; ["chi-ma-la"], [], null, vắng → không có reason
  And github matched → emptyHint "Issue assign cho bạn, có @bạn, có comment của bạn hoặc bạn đang quan tâm sẽ hiện ở đây."; unmatched hoặc vắng github → không có emptyHint

Scenario: AC-6 Shell chuông: logic thuần (web không có test component; DOM kiểm ở e2e AC-7, AC-10, AC-11)
  Then bellEmptyHint({ emptyHint: "X" }) = "X"; bellEmptyHint({}) = "Issue có bản dịch mới sẽ hiện ở đây."
  And typecheck: BellEntry.reason và BellData.emptyHint là trường tuỳ chọn (tool khác, vd worklog-assistant, không phải sửa)

Scenario: AC-7 E2E: mỗi mục chuông có lý do chính
  Given khớp fake-user; một board I_A, I_B, I_C, I_D, I_F
  When fake-user mở "/" và bấm "bell"
  Then trong 10 giây có đúng 4 "bell-item" (I_A, I_C, I_D, I_F)
  And "bell-item-reason" của I_A: data-reason "assigned", chữ "Được assign"
  And của I_C: "mentioned", "Mention bạn"; của I_D: "commented", "Bạn đã comment"
  And của I_F: "assigned", "Được assign" (lý do chính khi có nhiều lý do); mỗi mục có đúng một "bell-item-reason"
  And mở chuông bằng bàn phím: Tab đầu tiên tới "bell-mark-all-read" (nhãn lý do không thêm điểm dừng Tab)

Scenario: AC-8 E2E: lý do đổi theo dữ liệu, không tải lại trang
  Given như AC-7, panel chuông đang mở
  When I_F đổi assignees [] (updatedAt giữ nguyên), harness runPoll
  Then trong 10 giây (không tải lại) "bell-item" I_F vẫn còn, "bell-item-reason" của I_F data-reason "mentioned", chữ "Mention bạn"
  And I_A vẫn "Được assign"

Scenario: AC-9 E2E: vừa được assign hiện "Được assign"
  Given khớp fake-user; một board I_A, I_B (assignees []); fake-user mở "/issues/I_A" rồi "/issues/I_B" (đã đọc)
  When I_B đổi assignees ["fake-user"] (updatedAt giữ nguyên), harness runPoll
  Then trong 10 giây "bell-item" I_B có "bell-item-reason" data-reason "assigned", chữ "Được assign"

Scenario: AC-10 E2E: chưa khớp không có lý do; member đã khớp có lý do của riêng mình
  Given member DN khớp "dn-github" (đặt trên /account); fake-user chưa khớp; một board I_A assignees ["dn-github"], I_B không gì; dịch xong sau khi tạo DN
  When DN mở "/" và bấm "bell"
  Then "bell-item" I_A có "bell-item-reason" "Được assign"
  And context fake-user: bấm "bell" thấy 2 "bell-item", không có "bell-item-reason" nào; "bell-github-status" data-state "unmatched"

Scenario: AC-11 E2E: câu phụ khi chuông rỗng
  Given khớp fake-user; một board I_A, I_B
  When fake-user bấm "bell" rồi "bell-mark-all-read"
  Then "bell-empty-hint" là "Issue assign cho bạn, có @bạn, có comment của bạn hoặc bạn đang quan tâm sẽ hiện ở đây."
  And một context khác, người chưa khớp với chuông rỗng: "bell-empty-hint" là "Issue có bản dịch mới sẽ hiện ở đây."

Scenario: AC-12 E2E đã khoá
  Then toàn bộ e2e/specs/** xanh (trừ 104 AC-11/AC-13 nếu re-lock của 105 Câu hỏi 13 vẫn chờ user, không do 109)
  And e2e/specs.lock.json chỉ thêm dòng 109
  And 006b-read-state, 027, 031, 048, 052, 084, 103, 104, 105, 108, 010 xanh không sửa

Scenario: AC-13 Bảng kiểm Windows (thủ công, không chặn merge)
  Given bản 109 trên máy thật; một người đã khớp login GHES
  When một đồng nghiệp assign tôi vào một issue, và ở issue khác comment có @tôi
  Then trong một chu kỳ poll, mục chuông thứ nhất ghi "Được assign", mục thứ hai "Mention bạn"
  And issue tôi đã comment, có comment mới của người khác: mục ghi "Bạn đã comment"
  And ghi lại trong tuần dùng thật mục nào có lý do sai hoặc thiếu (dùng cho cổng M2, chỉ ghi mã lý do và số, không nội dung)
  And app.log không có login hay mã lý do theo người
```

| AC | Kiểm bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/tools/translator/contexts/tracking/domain/relevance.test.ts` |
| AC-2 | unit | `apps/app/src/tools/translator/contexts/tracking/domain/relevance.test.ts` |
| AC-3 | unit (SQLite `:memory:`) | `apps/app/src/tools/translator/queries/unread.test.ts`, `contexts/tracking/application/relevant-issues.test.ts` |
| AC-4 | unit (HTTP `app.request`) | `apps/app/src/server/app.test.ts` (các test `/api/unread` hiện có), `apps/app/src/server/api-route.test.ts` |
| AC-5 | unit (web) | `apps/app/web/src/tools/translator/features/unread/bell-data.test.ts` |
| AC-6 | unit (web) + typecheck | `apps/app/web/src/shared/lib/bell-count-label.test.ts` (`bellEmptyHint` cạnh `bellEmptyText`); DOM của nhãn và câu phụ: e2e AC-7, AC-10, AC-11 |
| AC-7 … AC-11 | e2e | `e2e/specs/109-bell-item-reasons.spec.ts` (mới) |
| AC-12 | e2e (toàn bộ) + `pnpm e2e:lock:check` | `e2e/specs/**` |
| AC-13 | thủ công | `docs/spikes/diagnose.md` mục "Kiểm liên quan tới tôi (105)" thêm các dòng lý do |

### Re-lock e2e đã khoá
**Không có.** Đã soát:
| File | Vì sao không đổi |
|---|---|
| `e2e/specs/006b-read-state.spec.ts` (`:119-125`, `:315-319`) | `fake-user` chưa khớp → không có `reason`; các kiểm `toContainText` (title, tên project, giờ) vẫn đúng; câu `bell-empty` giữ |
| `e2e/specs/084-bell-panel-clipped.spec.ts` (`:142-163` Tab, hình học `:54-100`) | chưa khớp → DOM mục không đổi; nhãn không tiêu điểm |
| `e2e/specs/103-per-user-read-state.spec.ts` (`:213` `toContainText`) | mọi người chưa khớp |
| `e2e/specs/104-my-github-login.spec.ts` (`:152` Tab; `:173-179`, `:261` chờ re-lock của 105) | Tab không đổi; hai test chờ re-lock là của 105 Câu hỏi 13, 109 không thêm điều kiện mới (sau re-lock đề xuất chuông đã khớp ở đó rỗng) |
| `e2e/specs/105-relevant-to-me-bell.spec.ts` | đã khớp nhưng chỉ kiểm số, `data-issue-id`, `bell-empty` (không đổi); nhãn thêm vào mục không phá kiểm nào |
| 027, 031, 048, 052 (`:306` danh sách chủ đề), 108, 010 | không chạm chuông đã khớp, API chủ đề đẩy không đổi |

Danh sách re-lock cho phép của campaign (031 AC-9/10/11/16, 052 AC-6, 010, 048, 027 AC-7/AC-22) **không cần** cho 109.

Ghi chú cho e2e-writer: tái dùng helper của 105 (`matchOnHome`, `openBell`, `openIssueAndRead`); comment có tác giả qua `SeedIssue.comments[].author`; AC-8 giữ panel mở rồi chờ `bell-item-reason` của I_F đổi `data-reason` (chủ đề `translator.issues` tải lại chuông); không cần thêm route harness.

## Tác động domain
- Thuật ngữ mới / sửa (→ `ubiquitous-language.md`, dạng draft 109): **Lý do liên quan** (`RelevanceReason`, `primaryReason`, mã `assigned | mentioned | commented | interested`, nhãn trên mục chuông). Phân biệt với "Lý do thay đổi" (`ContentChangeReason`), "Lý do của mục job" (`JobItemReason`), "Loại toast" (`ToastKind`). Sửa "Liên quan tới tôi" (invariant `relevant ⇔ reasons ≠ []`, nguồn tự bật cũ hơn lần Bỏ quan tâm không còn là lý do) khi 109 xong.
- Aggregate / invariant (Tracking, tính lúc đọc): `relevant ⇔ reasons ≠ []`; lý do chính = lý do đầu theo thứ tự ưu tiên cố định; nguồn tự bật có thời điểm không mới hơn bản ghi "Bỏ quan tâm" (106) không phải lý do; `interested` chỉ khi bản ghi tay là "Quan tâm".
- Event: không.
- Port: không đổi port. Shell: `BellEntry.reason`, `BellData.emptyHint` (tuỳ chọn, ADR-0017 kiểu dữ liệu chuông).
- Migration: **không**.
- ADR: **không cần ADR mới** (không có quyết định khó đảo ngược: chỉ đọc, tính lúc đọc, không lưu). Khi đóng story: ADR-0050 thêm mục "Bổ sung (109)" (lý do trả ra API, thứ tự ưu tiên, quy tắc nguồn hiệu lực với bản ghi tay).

## UI (nếu có)
Không màn mới. Ràng buộc cho designer (nếu GATE 1 chọn có bước design; mặc định không, Câu hỏi 8):
- Nhãn lý do là **chữ** trong dòng meta của `bell-item` (`t-meta`), phần tử đầu, trước tên project, ngăn bằng `·` như các phần tử meta khác. Có thể nhấn nhẹ hơn chữ meta còn lại (vd. màu `--ink` thay `--ink-muted`, hoặc đậm) nhưng chỉ dùng token có sẵn trong `tokens.json` (không mã màu trong component; không dùng `--shu`, màu riêng của nhãn JA). Không icon bắt buộc.
- Không thêm phần tử tiêu điểm được; Tab đầu tiên trong panel vẫn tới `bell-mark-all-read` (084 AC-4); dòng trạng thái GitHub giữ chỗ (sau nút theo DOM).
- Không đổi chiều cao tối đa của title (`line-clamp: 2`); dòng meta đã `flex-wrap`, nhãn dài nhất "Bạn đang quan tâm" phải xuống dòng gọn trong khung chuông ở cửa sổ hẹp (720 px, 084).
- Mỗi mục một nhãn. Chưa khớp: không có nhãn.
- Câu phụ khi rỗng: thay chữ của đoạn đang có, không thêm phần tử.
- `data-testid` mới: `bell-item-reason` (kèm `data-reason`), `bell-empty-hint` (thêm vào đoạn có sẵn).

## Ngoài phạm vi
- Lý do trên dòng Inbox, trang issue, panel (107 có thể dùng lại mã lý do); hiện mọi lý do của một mục; lý do theo nguồn mới nhất (Câu hỏi 2).
- Nút Quan tâm / Bỏ quan tâm, bảng bản ghi tay (106); Ghim (111).
- Tách nhãn "Vừa được assign" (Câu hỏi 3); lý do cho tác giả issue, mention team, review request (epic Phản biện 5).
- Lọc, đếm, toast (105, 014).

## Câu hỏi mở
(Orchestrator chọn mặc định nếu epic không chặn; mỗi câu có mặc định đề xuất và lý do. Không câu nào cần re-lock e2e đã khoá.)
1. [ ] Hiện **một lý do chính** hay mọi lý do trên mục chuông? **Mặc định: một lý do chính** (dòng 109 của epic: "nhiều lý do thì hiện lý do chính"); API vẫn trả đủ danh sách để 107 hoặc sau này hiện thêm không đổi API.
2. [ ] Lý do chính theo **thứ tự ưu tiên cố định** (`assigned` > `mentioned` > `commented` > `interested`) hay theo **nguồn mới nhất**? **Mặc định: cố định.** Lý do: đoán được, kiểm được, rẻ; assign là "việc của tôi" mạnh nhất, mention là có người hỏi tôi, comment là tôi đã tham gia, Quan tâm tay là chung chung nhất. Nguồn mới nhất cần thời điểm assign (hôm nay chỉ có `assignedAt` khi vừa được assign) và khó giải thích khi lý do đổi giữa hai lần mở chuông (Phản biện 2).
3. [ ] Tách nhãn **"Vừa được assign"** (khi dấu `assignedAt` còn) khỏi "Được assign"? **Mặc định: không**, một nhãn "Được assign" (Phản biện 4).
4. [ ] Copy nhãn: "Được assign", "Mention bạn", "Bạn đã comment", "Bạn đang quan tâm" (viết hoa chữ đầu vì đứng riêng như một nhãn; dòng roadmap viết thường trong ngoặc)? **Mặc định: như trên.** GATE 1 sửa chữ được; e2e khoá ba nhãn đầu.
5. [ ] Đặt sẵn mã `interested`, nhãn của nó và tham số `manualInterest` ở 109 (có unit test, chưa có nguồn trong production) hay để 106 thêm? **Mặc định: đặt sẵn ở 109** (yêu cầu thiết kế cho 106 không phải làm lại, D-8). Cái giá: một nhánh chưa chạy trong production tới 106 (có test). Phương án để 106 thêm cũng là thêm chứ không sửa, nhưng 106 sẽ phải sửa lại quy tắc lọc nguồn cũ của `mentioned`/`commented` nếu 109 không làm (Phản biện 3).
6. [ ] Đổi câu phụ khi chuông rỗng cho người đã khớp ("Issue assign cho bạn, có @bạn, có comment của bạn hoặc bạn đang quan tâm sẽ hiện ở đây.")? **Mặc định: có** (review 105 để lại cho 109; câu cũ sai với chuông lọc). Chưa khớp giữ câu cũ.
7. [ ] Mention do chính tôi viết (tự `@` mình) có tính là lý do `mentioned`? **Mặc định: có, giữ ngữ nghĩa 105** (Phản biện 7). Bỏ thì lệch với liên quan của 105 trong ca tự `@` ở body issue của mình.
8. [ ] Bỏ bước Design Artifact? **Mặc định: có** (một nhãn chữ trong dòng meta có sẵn, một câu; ràng buộc ở mục UI; như 105 Câu hỏi 12). Chọn làm design nếu muốn nhãn có kiểu riêng (chip, màu).
9. [ ] Hình bản ghi tay `manualInterest = { state: "on" | "off", at }` theo `interestOf` của ADR-0050? **Mặc định: có.** 106 (đang phân tích song song) dùng hình khác thì story merge sau chỉ đổi kiểu tham số (D-8).

## Kế hoạch implement
(Thứ tự domain → application → HTTP → UI; mỗi bước một commit, test xanh. Commit `feat(tracking): … (109)` / `feat(shell): … (109)`.)
1. **Domain** (AC-1, AC-2): `relevance.ts`: union thêm `interested`; `RelevanceInput.manualInterest`; nguồn tự bật hiệu lực; `relevanceFor` theo D-1; `primaryReason`. Test 105 AC-2 giữ, thêm bảng ca tương đương với `interestOf`.
2. **Read model** (AC-3): `UnreadItem.reasons`; tính cho ≤ 20 mục trả về trong cùng `UnitOfWork`; `keepRelevant` trả kèm `Relevance` hoặc hàm riêng (không đọc `text`); `relevantTo = null` → `null`.
3. **HTTP** (AC-4): test `/api/unread` có `reasons`; không đổi route.
4. **Web translator** (AC-5): `api.ts` (`reasons`), bảng nhãn, `toBellData` (`reason`, `emptyHint`).
5. **Shell** (AC-6): `BellEntry.reason`, `BellData.emptyHint` ở `tool-definition.ts`; `bellEmptyHint` ở `shared/lib/bell-count-label.ts`; `Bell.tsx` vẽ `bell-item-reason` đầu dòng meta, `bell-empty-hint`; CSS Modules chỉ dùng token.
6. **E2E** (AC-7 … AC-11) do e2e-writer viết và khoá (`e2e/specs/109-bell-item-reasons.spec.ts`).
7. **Docs**: README translator (mục chuông: lý do), UL bỏ chữ "draft 109" + sửa dòng "Liên quan tới tôi", `tracking.md`, ADR-0050 "Bổ sung (109)", `docs/spikes/diagnose.md` các dòng AC-13, roadmap ✅.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích + GATE 1 | 2026-12-15 | Analyst: 13 AC (unit AC-1–6, e2e AC-7–11, AC-12 lock, AC-13 tay), không migration, không ADR mới (bổ sung ADR-0050 lúc đóng), bỏ design. Orchestrator duyệt theo quyền uỷ mặc định Câu 1–9; đổi câu phụ chuông rỗng khi đã khớp thành "Issue assign cho bạn, có @bạn, có comment của bạn hoặc bạn đang quan tâm sẽ hiện ở đây." (gồm Quan tâm, để 106 không phải khoá lại e2e của 109). Không re-lock |
| 3 E2E + GATE 3 | 2026-12-15 | e2e-writer: `e2e/specs/109-bell-item-reasons.spec.ts`, 5 test AC-7…11, không thêm harness. Chưa chạy được cục bộ (không có trình duyệt), đỏ được kiểm trên CI. Orchestrator duyệt và khoá |
| 4 Implement | 2026-12-15 | Domain (AC-1, AC-2): `relevance.ts` thêm `interested`, `RELEVANCE_REASONS`, `ManualInterest`, `RelevanceInput.manualInterest`, nguồn tự bật hiệu lực theo bản ghi Bỏ quan tâm, `primaryReason`; test 105 giữ nguyên, thêm bảng ca 88 ca tương đương `assigned ∨ interestOf`. Read model (AC-3): `relevanceReasonsOf` (application, cạnh `keepRelevant`: một lần `getAssigneeSets` + `listRelevanceContents` cho ≤ 20 mục trả về, không đọc `text`), `UnreadItem.reasons`; test 006b cũ thêm `reasons: null` vào literal. HTTP (AC-4): test ở `server/identity/identity-api.test.ts` (cạnh 105 AC-11, cần harness GitHub users và member) thay vì `app.test.ts`; route không đổi (test bảng route sẵn có). Web (AC-5, AC-6): `UnreadItemDto.reasons`, `RELEVANCE_REASON_LABELS`, `bellReasonOf`, `toBellData` (`reason`, `emptyHint`); shell `BellEntry.reason`, `BellEntryReason`, `BellData.emptyHint`, `bellEmptyHint`, `Bell.tsx` vẽ `bell-item-reason` đầu dòng meta (màu `--ink`) và `bell-empty-hint`. Docs: UL, `tracking.md` bỏ "draft", ADR-0050 "Bổ sung (109)", README translator, `diagnose.md` R9–R12. `pnpm typecheck && pnpm test` xanh; `pnpm e2e:lock:check` chỉ báo `106-interest-toggle.spec.ts` mới chưa khoá (của story 106 đang viết song song, không do 109); e2e chưa chạy được ở máy implement (không có trình duyệt). Roadmap ✅ để bước đóng story |
| 5 Review | 2026-12-15 | Reviewer: APPROVE, 5 nit. Sửa: `RELEVANCE_REASONS` `as const` và suy ra `RelevanceReason`; comment `manualInterest` cập nhật sau 106. Chấp nhận: gọi `getAssigneeSets` hai lần trong cùng snapshot (≤ 20 id), test đếm `listRelevanceContents` lỏng, `primaryReason` chưa có nơi gọi production (web dựa thứ tự server, D-4) |
| 6 Verify | 2026-12-15 | CI trên 2cf199f: 5 e2e 109 xanh, 582 passed, unit 6436. Đỏ còn lại chỉ là 104 AC-11/13 (chờ user duyệt re-lock của 105) và một test 092 flaky không liên quan. Fix review c662b87 không đụng hành vi e2e |
| 7 Đóng | 2026-12-15 | Spec done, roadmap ✅, campaign ✅ |
