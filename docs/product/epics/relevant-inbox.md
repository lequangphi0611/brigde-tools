# Epic: Chuông và Inbox theo từng người (relevant-inbox)

Trạng thái: approved (GATE 3, 2026-12-15)
Ngày: 2026-12-15
Loại: epic trong tool GH Issue Translator đã có (không phải tool mới)

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-15 | Discovery và chọn phương án làm trực tiếp với user qua orchestrator (nhiều lượt), không qua bản nháp discovery/options riêng. Đã chốt: (1) **"Liên quan tới tôi"** = issue đang assign cho tôi, HOẶC có `@tôi` trong body/comment, HOẶC tôi từng comment (tác giả comment = tôi), HOẶC tôi bấm "Quan tâm"; bị bỏ assign thì rời danh sách nếu không còn điều kiện khác; không xét mention team `@org/team` (định nghĩa sửa ở GATE 3 bên dưới). (2) **"Tôi"** = trường GitHub login riêng của tài khoản app, mặc định bằng username app, member tự sửa được (tên đăng nhập không đổi); server tra login trên GHES bằng tài khoản `gh` sẵn có; chuông hiện "Đang lọc theo `x`" hoặc "Chưa khớp GitHub, đang hiện tất cả"; chưa khớp thì chuông và Inbox hiện mọi issue trong phạm vi project người đó được xem; login GHES công ty không có `_`. (3) **"Quan tâm"** là khái niệm cá nhân mới (nút trong app, không đồng bộ subscribe GitHub), tách khỏi "Theo dõi lại"/listen/unlisten (006b, 019); comment xong thì tự Quan tâm; bỏ quan tâm được. (4) **Đọc/chưa đọc riêng từng người**, áp cho mọi issue trong phạm vi; chuông chỉ đếm issue liên quan tới tôi. (5) **Member có chuông** (đổi hành vi đã khoá của 031, cần user duyệt re-lock); không có thông báo trình duyệt (member vào HTTP LAN, không phải secure context); toast Windows giữ nguyên, không lọc. (6) **Inbox** mặc định tab "Liên quan tới tôi" cho mọi người, có tab "Tất cả"; người chưa khớp GitHub chỉ thấy "Tất cả"; nhóm theo ngày có hoạt động mới nhất của issue theo giờ máy người xem ("Hôm nay / Hôm qua / dd/mm"), gộp story 050. (7) **Ngoài phạm vi:** thông báo trình duyệt, HTTPS LAN, mention team, đồng bộ subscribe GitHub, lọc toast. (8) Bảy story A–G. (9) Tách 014 (phát hiện assign/mention + lọc liên quan chuyển sang epic) và gộp 050 vào epic | user |
| 2026-12-15 | GATE 3 (phỏng vấn user): (1) **Chỉ assign là điều kiện cứng.** Mention (`@tôi`) và "tôi đã comment" chỉ là **nguồn tự bật Quan tâm**; Bỏ quan tâm gỡ được. Định nghĩa mới: **liên quan tới tôi = đang assign cho tôi HOẶC đang Quan tâm**. (2) **Vừa được assign** → issue thành chưa đọc với người đó, kể cả không có bản dịch mới. (3) **Mốc bắt đầu read state:** read state chung hiện tại chép cho admin; member hiện có và tài khoản mới coi mọi thứ trước mốc là đã đọc. (4) Bản dịch mới chỉ gồm comment của chính tôi **vẫn** làm chưa đọc với tôi (user chọn "Có", ngược khuyến nghị). (5) **Thêm spike 110**; campaign dừng chờ user (chạy tay trên Windows) trước GATE 1 của 105. (6) **Thứ tự:** 103 → 104 → 105 → 109 → 106 → 107; 108 chạy sớm/song song (vd. lúc chờ 110); 110 song song với 103/104. (7) Admin sửa GitHub login của member: **ngoài phạm vi đợt này**. (8) **Thêm 111 Ghim ở Inbox** (S): riêng từng người; khối "Đã ghim" trên cùng Inbox ở cả hai tab, phía trên các nhóm ngày; Ghim **tự bật Quan tâm**. (9) **Thêm 112 Panel issue không modal** (M): khi panel 027 mở, danh sách, ô tìm, chuông, sidebar vẫn dùng được; bấm dòng khác thì panel đổi sang issue đó (kiểu GitHub Projects); đổi quyết định "modal" của 027 → cần user duyệt re-lock e2e 027; độc lập với chuỗi 103–110 | user |

## 1. Vấn đề

| # | Đau ở đâu | Của ai | Hiện xoay xở thế nào |
|---|---|---|---|
| V1 | Chuông và Inbox lấy **mọi** issue có bản dịch mới của project đang xem/được xem, nên phần lớn mục không liên quan tới người đọc. Chuông mất tác dụng báo "việc của tôi" | Admin (người đang dùng hằng ngày) | Mở chuông, lướt qua mục không liên quan, đánh dấu tất cả đã đọc |
| V2 | Đọc/chưa đọc là **một trạng thái chung của admin** (031 GATE 1). Có nhiều admin (062) thì một người đọc là mất "chưa đọc" của người kia; member không có chuông, không có đọc/chưa đọc | Admin thứ hai trở đi, member | Member tự nhớ đã đọc gì; admin chấp nhận mất dấu |
| V3 | Không biết vì sao một issue cần mình xem (được assign? bị mention? mình đã comment?) | Mọi người | Mở GitHub xem assignee/mention |
| V4 | Inbox là một danh sách dài theo thời gian, khó tra "hôm qua có gì" (story 050 đã ghi nhu cầu này); issue mình đang theo sát trôi xuống dưới | Mọi người | Cuộn, tìm theo số |
| V5 | Panel issue (027) là modal: đang đọc thì không bấm được dòng khác, ô tìm, chuông; phải đóng panel rồi mở lại | Mọi người | Esc, bấm dòng khác, hoặc j/k |

Không có số đo thật về mức nhiễu (bao nhiêu % mục chuông là không liên quan). Mục 3 đề xuất cách đo dạng giả định.

## 2. Người dùng

- **Admin** (một hoặc nhiều, 062): phạm vi `all`, có toast Windows trên máy server (giữ nguyên, không lọc).
- **Member** (031, vào qua HTTP LAN, 032): chỉ xem board được cấp. Sau epic: có chuông, có đọc/chưa đọc, Quan tâm, Ghim của riêng mình. Đó là ghi **trạng thái cá nhân**, không phải ghi lên dữ liệu chung, nên không mâu thuẫn "chỉ xem" của 031 (Dịch ngay, Theo dõi lại, Thêm project vẫn chỉ admin).

## 3. Mục tiêu đo được

Mục tiêu dạng tín hiệu quan sát được khi dùng thật; các con số là **giả định cần đo**, không phải dữ kiện:

1. **Chuông bớt nhiễu:** với người đã khớp GitHub, số mục chưa đọc trên chuông (chỉ liên quan) nhỏ hơn rõ rệt số chưa đọc của "Tất cả" cùng thời điểm. Cách đo đề xuất (chưa chốt): ghi số đếm "Liên quan" và "Tất cả" của từng người mỗi ngày trong 1 tuần dùng thật (chỉ số đếm, không nội dung). Nếu tỉ lệ gần 1 thì epic không giải được V1 (xem Phản biện 1).
2. **Không sót việc của tôi:** trong tuần dùng thật, user không phát hiện issue nào được assign/mention mình trên board mà chuông không báo (tự ghi lại khi gặp). Lý do trên từng mục (109) giúp kiểm.
3. **Đọc độc lập:** admin A đọc một issue không làm đổi số chuông của admin B hay member; member đọc không đổi số của admin (kiểm được bằng e2e và trên máy thật với 2 trình duyệt).
4. **Member dùng chuông:** ít nhất một member dùng chuông vài ngày qua LAN mà không cần hỏi admin "có gì mới".
5. **Inbox tra theo ngày:** tìm "issue có hoạt động hôm qua" mà không cuộn qua mục cũ hơn; issue đã ghim luôn ở trên cùng (tự báo).
6. **Đọc nối tiếp không đóng panel:** đang mở panel, bấm dòng khác trong danh sách thì panel đổi issue, không phải Esc trước (112).

## 4. Phạm vi

| Hạng mục | Trong epic | Để sau | Ngoài phạm vi |
|---|---|---|---|
| Đọc/chưa đọc | Riêng từng người, mọi issue trong phạm vi; member có chuông, nút đọc, tự đánh dấu khi mở; vừa được assign → chưa đọc với người đó | | Đồng bộ "đã đọc" với GitHub notifications |
| Danh tính GitHub | GitHub login của tài khoản (mặc định username), tự sửa, tra trên GHES, trạng thái khớp trên chuông | Admin sửa login của member trên màn Thành viên (GATE 3: ngoài đợt này) | Đăng nhập bằng GitHub/OAuth |
| Liên quan tới tôi | **Đang assign cho tôi HOẶC đang Quan tâm** (GATE 3) | | Mention team `@org/team`, review request, tác giả issue (xem Phản biện 5) |
| Quan tâm | Trạng thái cá nhân; tự bật khi phát hiện `@tôi` hoặc comment của tôi, hoặc khi Ghim; nút Quan tâm / Bỏ quan tâm | | Đồng bộ subscribe GitHub |
| Chuông | Chỉ đếm issue liên quan ∩ chưa đọc của tôi; dòng trạng thái lọc; lý do trên từng mục | | Thông báo trình duyệt (Web Notification), HTTPS LAN |
| Inbox | Tab Liên quan tới tôi / Tất cả (mặc định Liên quan); nhóm theo ngày (gộp 050); khối "Đã ghim" trên cùng ở cả hai tab | Bộ đếm theo tab trên `/projects` | |
| Panel issue | Không modal (112): danh sách, ô tìm, chuông, sidebar dùng được khi panel mở; bấm dòng khác thì panel đổi issue; j/k giữ | | |
| Toast Windows | Giữ nguyên | | Lọc toast theo người |

## 5. Ràng buộc

- **GHES 3.20.12, gh 2.94.0** (`docs/spikes/projects-v2-polling.md:10, 42`); mọi kiểm trên máy thật chỉ in mã và số đếm, user chạy tay rồi gõ lại (roadmap.md M0). Login người dùng là dữ liệu công ty: không vào truy vấn web, không in ra log/diagnose (chỉ in trạng thái).
- **Kiến trúc:** Tracking giữ read state hôm nay (`Issue.unreadSince`); Identity & Access là context nền tảng không import tool, tool nhận người xem qua `viewerOf`/`projectScopeOf` (context-map); hệ ngoài mới → port + fake trước (CLAUDE.md). Sửa port `GitHubGateway` kéo theo contract test, `FakeGitHub`, `fake-gh.mjs` (ADR-0010).
- **E2E đã khoá** có chạm chuông/đọc/panel: 006b-read-state (110 chỗ), 027, 030, 031, 048, 052, 084, 010 (xem cột "Re-lock" ở mục 8). Ràng buộc thiết kế quan trọng: Phản biện 6.
- **SSE (052, ADR-0037):** chủ đề `translator.unread` hôm nay phát chung; read state theo người cần tín hiệu có đích người (092 đã có tiền lệ "báo qua chủ đề 052 có đích người đó", context-map dòng Worklog).
- **Không Web Notification** cho member: HTTP LAN không phải secure context (spec 092 mục 9).
- **Panel modal là quyết định đã khoá** của 027 (spec 027 mục 9 và Câu hỏi 1; AC-7 "bấm ra ngoài panel thì đóng", AC-22 bàn phím/focus; phần sau `inert`), ADR-0025 mục 5 ("panel hộp thoại modal"). Epic issue-split-view ghi "Panel không modal" là ngoài phạm vi và thiết kế 055/056 dựa trên modal (`issue-split-view.md` mục 4, Phản biện 6).

## 6. Dữ kiện / Giả định / Cần kiểm chứng

### 6.1 Dữ kiện

| # | Dữ kiện | Nguồn |
|---|---|---|
| F1 | Pha lấy chi tiết đã lấy `assignees(first: 20) { nodes { login } }` và `author { login }` của comment | `apps/app/src/tools/translator/contexts/tracking/infrastructure/gh-cli/gh-cli-gateway.ts:24, 65, 76, 130, 143` |
| F2 | `Issue.assignees` được lưu (JSON), `null` với issue chỉ có mốc | `sqlite-tracking-repository.ts:36, 104, 350-365`; `poll-cycle.ts:254` |
| F3 | Lần quét board (`ProjectIssueStamp`) **không** có assignees: chỉ nodeId, `Issue.updatedAt`, state, thẻ, Status | `apps/app/src/tools/translator/shared/ports/github-gateway.port.ts:20-31` |
| F4 | Comment mới đẩy `Issue.updatedAt` trên mẫu 145 issue (`newerComment=0`) | `docs/spikes/projects-v2-polling.md:47, 58` |
| F5 | Issue đã đóng: comment mới không được lấy chi tiết (`details=0`) | `docs/spikes/projects-v2-polling.md:84` |
| F6 | Read state là `Issue.unreadSince`, một trạng thái chung của admin; member nhận read state trung tính; `/api/unread` và `ToolBell` là `adminOnly` | `docs/domain/ubiquitous-language.md:74, 78, 34`; spec 031 dòng 20, 81 |
| F7 | Inbox sắp theo `Issue.updatedAt` (gh) giảm dần, trần 100 | `apps/app/src/tools/translator/queries/issue-list.ts:29, 105-108` |
| F8 | Đã có port `ServerGitHubLogin` (login `gh` của server) và `checkAccess()` dùng `viewer { login }` | `apps/app/src/contexts/identity-access/application/server-github-login.port.ts`; `gh-cli-gateway.ts:83, 317-324` |
| F9 | Username app cho phép `_` ở giữa; login GHES công ty không có `_` | `apps/app/src/contexts/identity-access/domain/username.ts:7`; lời user 2026-12-15 |
| F10 | Username app = "username GitHub tự khai", không dùng để phân quyền; admin sửa được (033) | `docs/domain/ubiquitous-language.md:161, 211` |
| F11 | Có nhiều admin (062) | roadmap.md dòng 062 |
| F12 | Web Notification chỉ chạy trên secure context; member vào HTTP LAN | spec 092 mục 9 |
| F13 | Chủ đề SSE `translator.unread` đã tồn tại; member hôm nay không gọi `/api/unread` (052 AC-6 khoá điều này) | `e2e/specs/052-sse-push-updates.spec.ts:30, 316-336` |
| F14 | 014 chưa làm; đang giữ "phát hiện assign/mention" và "lọc liên quan tới tôi trên Inbox" | roadmap.md dòng 014 |
| F15 | Panel 027 là modal: bấm lớp phủ đóng panel, không mở dòng bị bấm; phần sau `inert`; e2e AC-7, AC-22 | spec 027 dòng 49, 100, 224, 288; `e2e/specs/027-issue-side-panel.spec.ts:217, 579`; ADR-0025 mục 5 |
| F16 | Epic issue-split-view (053–056, chưa làm) dùng chữ "Pin" cho "issue neo trong trang hiện tại" và coi panel không modal là ngoài phạm vi | `docs/product/epics/issue-split-view.md` mục 4, mục 8 (056), Đề xuất thuật ngữ |

### 6.2 Giả định

| # | Giả định | Rủi ro | Cách kiểm |
|---|---|---|---|
| A1 | Assign/bỏ assign trên GHES 3.20 **có đẩy** `Issue.updatedAt`. Nếu không, poller không lấy lại chi tiết, assignees trong DB cũ mãi, "bỏ assign thì rời" và "vừa được assign → chưa đọc" đều không đúng | **cao** (quyết định đọc assignees ở pha quét hay pha chi tiết) | Spike 110, bước tay trên project cá nhân GHES |
| A2 | Thêm `assignees(first: N) { nodes { login } }` vào query quét giữ `scanMs` ≤ 2 × hiện tại (ngưỡng ADR-0022) | thấp | Spike 110 đo `scanMs` có/không assignees |
| A3 | Tra login trên GHES bằng `gh` (REST `users/<login>` hoặc GraphQL `user(login:)`) phân biệt được "có" / "không có" / "không kiểm được" bằng token hiện có | trung bình | Spike 110: tra login của chính `gh` và một login không tồn tại; không in login |
| A4 | Issue chỉ có mốc (023) đang assign cho người dùng là ít hoặc chấp nhận được tới khi issue có hoạt động | trung bình | Spike 110 đếm (hết cần nếu A2 cho đọc assignees ở pha quét) |
| A5 | Nhận mention bằng `@login` trong text gốc (bỏ trong code block / inline code, không phân biệt hoa thường) đủ khớp cách GitHub hiểu mention | thấp | Unit theo ca; dùng thật, đối chiếu lý do "mention bạn" (109) |
| A6 | (Giả thuyết giá trị) Với người đã khớp, "Liên quan" nhỏ hơn rõ "Tất cả" | **cao** (nếu sai thì epic không giải V1) | Đo theo mục 3.1 trong tuần dùng thật sau M2 |
| A7 | Quan tâm tự bật (mention, comment, ghim) cộng Bỏ quan tâm đủ để nhiễu không quay lại theo thời gian | trung bình | Dùng thật sau M2 |
| A8 | Lưu read state theo người không làm chậm chuông/Inbox với vài người × vài trăm issue | thấp | Unit/hiệu năng ở 103; chọn mô hình không nhân bản ghi theo người (ADR) |
| A9 | Panel không modal vẫn dùng được bằng bàn phím và trình đọc màn hình (focus giữa hai vùng, Esc, landmark) | trung bình | Designer + e2e của 112 |

### 6.3 Cần kiểm chứng (spike 110, mở rộng `github-check`, chỉ in mã và số)

A1 (bước tay), A2 (`scanMs` trước/sau), A3 (`userLookup OK|NOT_FOUND|ERR`), A4 (số issue chỉ có mốc có assignee). Hành vi API GitHub trên GHES 3.20 ở đây **chưa xác nhận**: không suy từ github.com.

## 7. Phản biện / rủi ro

1. **Có giải đúng vấn đề không?** Chuông nhiễu có thể vì đơn vị báo là "bản dịch mới" (mọi comment, mọi issue mới) chứ không chỉ vì thiếu lọc người. Lọc theo người là đúng hướng nhưng nếu một người assign/Quan tâm dày (A6 sai), cần thêm tầng khác. Vì vậy M2 có cổng dùng thật đo A6 trước khi làm Inbox.
2. **(Đã giải ở GATE 3)** Mâu thuẫn "đã comment"/mention với Bỏ quan tâm: user chốt chỉ assign là điều kiện cứng, mention và comment chỉ tự bật Quan tâm. Hệ quả cho 105: Quan tâm (trạng thái cá nhân, có nguồn) phải có ngay ở 105, vì nó là một nửa định nghĩa "liên quan"; 106 chỉ thêm nút tay. Câu hỏi cho analyst: mention/comment **mới** sau khi đã Bỏ quan tâm có bật lại Quan tâm không (gợi ý: có, như GitHub với mention mới); lúc ra mắt có gieo Quan tâm một lần từ nội dung đã lưu không (gợi ý: có, nếu không tab Liên quan gần rỗng).
3. **(Đã giải ở GATE 3)** Vừa được assign → chưa đọc với người đó, kể cả không có bản dịch mới. Phụ thuộc A1.
4. **(Đã chốt ở GATE 3)** Bản dịch mới chỉ gồm comment của chính tôi vẫn làm chưa đọc với tôi. Hệ quả: comment xong, issue đó hiện chưa đọc trên chuông của chính người viết ở chu kỳ poll sau.
5. **Issue tôi tạo (tác giả issue) không nằm trong định nghĩa.** GitHub coi tác giả là "participating". Không thêm vào phạm vi; nếu dùng thật thấy sót thì thêm nguồn tự Quan tâm ở replan (dữ liệu tác giả issue hôm nay chưa lấy, F1 chỉ có tác giả comment).
6. **Giữ e2e đã khoá bằng nhánh "chưa khớp".** Nếu `FakeGitHub` mặc định **không biết login nào**, admin `fake-user` của harness luôn "chưa khớp", chuông và Inbox giữ hành vi cũ, nên 006b/027/048/052/084/010 không đổi. Ngược lại, chuông admin trong mọi e2e cũ bị lọc về 0 → re-lock gần như toàn bộ e2e chuông. Ràng buộc cho analyst của 104/105 ("Không nên cắt").
7. **Issue chỉ có mốc (023) không có assignees/body** (F2). Nếu A1 hoặc A4 sai, cần đọc assignees ở **pha quét** (sửa port, ADR-0022). Mention và comment chỉ biết được với issue đã tải nội dung; issue đóng không lấy comment (F5), chấp nhận vì Inbox mặc định lọc Mở.
8. **Danh tính GitHub đặt ở đâu.** Username app vốn đã là "username GitHub tự khai" (F10) nên trường login riêng gần như trùng; giá trị của nó là sửa được khi khác mà không đổi tên đăng nhập. Hai chỗ đặt: (a) tài khoản ở Identity & Access, tra GHES qua port kiểu `ServerGitHubLogin` (F8); (b) translator, giống liên kết định danh Jira ở context Worklog (089). Khuyến nghị lưu `null` = "dùng username" để sửa username (033) kéo theo. Chọn (a)/(b) là ADR.
9. **(Đã giải ở GATE 3)** Mốc bắt đầu: read state chung chép cho admin; member hiện có và tài khoản mới coi mọi thứ trước mốc là đã đọc. Analyst chốt "admin" là mọi admin hiện có (062) hay chỉ admin đầu tiên (gợi ý: mọi admin hiện có).
10. **Đơn giản hơn được không?** Hướng tối thiểu (chỉ lọc chuông theo assign, không read state theo người) không giải V2; đường cắt ở mục 8 cho phép dừng sau M2.
11. **Gộp 050 vào epic (108):** hợp lý vì cùng đụng Inbox, nhưng không phụ thuộc chuỗi lọc; chạy sớm.
12. **"Ghim" (111) đụng chữ "Pin" của issue-split-view (056).** Hai khái niệm khác nhau: 111 = ghim bền theo người ở Inbox; 056 = issue neo trong trang hiện tại, mất khi đổi trang/F5. Tiếng Việt "ghim" là dịch của "pin", nên UI và code phải tách hẳn (vd. 111 `InboxPin` / chữ "Ghim"; 056 giữ "Pin"/neo `anchor`), ghi cả hai vào ubiquitous language trước khi làm cái sau. Analyst của 111 chốt; nếu 056 đổi tên thì báo epic issue-split-view.
13. **112 đổi giả định của epic issue-split-view.** Epic đó coi "panel không modal" là ngoài phạm vi và thiết kế pin (056, Câu hỏi 3) dựa trên "Esc đóng popup rồi bấm dòng khác". Panel không modal làm luồng pin đơn giản hơn nhưng 055/056 phải đọc lại trước khi làm; ADR-0025 cần bổ sung. 112 cũng đổi hành vi đã khoá AC-7/AC-22 của 027 (cần user duyệt re-lock) và kéo theo rủi ro truy cập (A9).
14. **Ghim tự bật Quan tâm (user chốt).** Câu hỏi cho analyst của 111: bỏ ghim có gỡ Quan tâm không (gợi ý: không, vì Quan tâm có thể đến từ nguồn khác và gỡ ngầm dễ gây sót).

## 8. Lộ trình

**Hướng:** theo thứ tự user chốt ở GATE 3. Tốc độ quan sát được gần nhất: các story worklog-assistant 088–102 đi GATE 1 → review trong khoảng 2026-12-11 → 2026-12-15 (Workflow log của từng spec, chạy bằng `/campaign`); story translator có bảng kiểm Windows thì cổng dùng thật chậm hơn vì user chạy tay. Không ghi ngày.

### Story (theo thứ tự chạy đề xuất)

Số đã kiểm: 103–112 chưa dùng trong `docs/features/`, `docs/product/roadmap.md`, `docs/product/tools/*/roadmap.md`, `docs/product/epics/*.md` (số lớn nhất trước epic: 102).

| Thứ tự | # | Story | Context | UI | Cỡ | Phụ thuộc | E2E đã khoá có thể đụng |
|---|---|---|---|---|---|---|---|
| 1 | 103 | **Đọc/chưa đọc riêng từng người + chuông cho member.** Read state theo người xem thay `Issue.unreadSince` chung: bản dịch mới → chưa đọc với mọi người xem có issue trong phạm vi (kể cả bản dịch chỉ gồm comment của chính người đó, GATE 3); mở issue / nút đọc / đánh dấu tất cả / đánh dấu chưa đọc chỉ đổi của chính mình; mốc bắt đầu: read state chung chép cho admin, member hiện có và tài khoản mới coi mọi thứ trước mốc là đã đọc; route đọc/chưa đọc và `/api/unread` mở cho người có translator (lọc theo phạm vi); bỏ `ToolBell.adminOnly`, bỏ read state trung tính của member; số chưa đọc trên `/projects` theo người; tín hiệu SSE `translator.unread` có đích người. Chuông vẫn đếm **mọi** issue chưa đọc trong phạm vi (lọc ở 105) | Tracking (read state) + read model `queries/` + shell web | có | M | 006b, 031, 048, 052, 029/030, 062 | 031 AC-9, AC-10, AC-11 (`viewing-project-unread`), có thể AC-16; 052 AC-6. 006b/027/048/084 phải xanh không sửa |
| song song 1–2 | 110 | **Spike GHES cho "liên quan tới tôi"**: mở rộng `github-check` bằng cờ mới, không ghi DB, chỉ in mã và số: `scanMs` có/không `assignees` trong query quét (A2); số issue chỉ có mốc có assignee (A4); tra login của `gh` và một login không tồn tại → `OK`/`NOT_FOUND`/`ERR` (A3), không in login. Bước tay trên project cá nhân GHES: assign/bỏ assign chính mình, so `Issue.updatedAt` (A1). Ghi kết quả vào `docs/spikes/`. **Campaign dừng chờ user chạy trên Windows trước GATE 1 của 105** | Tracking (CLI) | – | S | – | Không |
| 2 | 104 | **GitHub login của tôi.** Trường login trên tài khoản (mặc định = username app; lưu "dùng username" để sửa username 033 kéo theo), người dùng tự sửa trên trang Tài khoản; server tra trên GHES bằng `gh` sẵn có (port + fake + contract; khớp / không có / không kiểm được); chuông hiện "Đang lọc theo `x`" hoặc "Chưa khớp GitHub, đang hiện tất cả" kèm lối sang trang Tài khoản. Chưa lọc gì. `FakeGitHub` mặc định không biết login nào (Phản biện 6). Admin sửa login của người khác: ngoài đợt này | Identity & Access **hoặc** translator (ADR cần viết 2) + port GitHub | có | S (sát M nếu cần port mới trên `GitHubGateway` + `fake-gh.mjs`) | 103, 029, 033; nên có kết quả 110 (A3) | Không dự kiến |
| sớm, song song | 108 | **Inbox nhóm theo ngày** (gộp 050): nhóm theo ngày của `Issue.updatedAt` (thứ tự Inbox đã theo trường này, F7) theo giờ máy người xem, "Hôm nay / Hôm qua / dd/mm"; tương tác với trần 100 (nhóm cuối có thể thiếu); 107 và 111 sau đó giữ nhóm; j/k (027) giữ thứ tự | UI translator (+ read model nếu cần) | có | S–M | 048, 010 (độc lập với 103–107) | 010 nếu tiêu đề nhóm phá locator theo thứ tự; 027 j/k nếu thứ tự đổi (không nên đổi) |
| sớm, song song | 112 | **Panel issue không modal**: khi panel 027 mở, danh sách, ô tìm, chuông, sidebar vẫn dùng được; bấm dòng khác thì panel đổi sang issue đó (kiểu GitHub Projects); j/k giữ; Esc, focus giữa hai vùng, landmark, Back/F5/masking (ADR-0025) do analyst + designer chốt. Đổi quyết định modal của 027 | Tracking (UI) / web | có | M | 027 (độc lập với 103–110) | 027 AC-7 (bấm ra ngoài đóng panel), AC-22 (bàn phím/focus, `inert`); có thể các AC 027 khác dựa vào lớp phủ. Cần user duyệt re-lock |
| 3 | 105 | **"Liên quan tới tôi" + chuông chỉ đếm liên quan.** Liên quan = đang assign cho tôi ∨ đang Quan tâm (GATE 3). Quan tâm là trạng thái cá nhân theo (người, issue), **tự bật** khi phát hiện `@login` trong body/comment (bỏ code, không phân biệt hoa thường, không `@org/team`) hoặc comment có tác giả = login; có ở 105 vì là một nửa định nghĩa (nút tay ở 106). Bỏ assign mà không Quan tâm thì rời. **Vừa được assign → chưa đọc với người đó** dù không có bản dịch mới. Nguồn assignees (pha quét hay chi tiết) theo kết quả 110. Chuông = liên quan ∩ chưa đọc của tôi khi đã khớp, giữ tất cả khi chưa khớp. **Thay phần "phát hiện assign/mention + lọc liên quan tới tôi" của 014** | Tracking (+ read model chuông) | có (chuông) | M | 103, 104, 110 | Không, nếu harness admin "chưa khớp" (Phản biện 6). Ngược lại: 006b, 027, 048, 052, 084 |
| 4 | 109 | **Lý do trên từng mục chuông**: "được assign", "mention bạn", "bạn đã comment" (nguồn của Quan tâm), thêm "bạn quan tâm" sau 106 và "đã ghim" sau 111 nếu cần; nhiều lý do thì hiện lý do chính; không hiện khi chưa khớp | read model chuông + UI | có | S | 105 | Không dự kiến (084/006b kiểm `bell-item`; chỉ thêm chữ khi đã khớp) |
| 5 | 106 | **Nút Quan tâm / Bỏ quan tâm** trên trang issue và panel (cả member); Bỏ quan tâm gỡ được cả Quan tâm tự bật; tên và từ ngữ tách hẳn khỏi "Theo dõi lại"/listen (006b, 019), không đồng bộ subscribe GitHub | Tracking + UI | có | S | 105 | Không dự kiến (nút mới) |
| 6 | 107 | **Inbox tab "Liên quan tới tôi" / "Tất cả"**, mặc định Liên quan cho mọi người; người chưa khớp chỉ thấy Tất cả (không có thanh tab: giữ DOM cũ); lọc phía server trước trần 100, kết hợp lọc trạng thái + tìm của 010, project đang xem của 048, nhóm ngày của 108 | Tracking (read model `IssueListQuery`) + UI | có | S–M | 105, 106, 108, 010, 048 | 010, 048 chỉ khi harness admin "khớp"; giữ "chưa khớp = chỉ Tất cả" thì có thể không re-lock |
| 7 | 111 | **Ghim ở Inbox**: riêng từng người; khối "Đã ghim" trên cùng Inbox ở cả hai tab, phía trên các nhóm ngày; Ghim **tự bật Quan tâm**. Còn mở cho analyst: bỏ ghim có gỡ Quan tâm không (gợi ý: không); ghim có tính vào trần 100 không; tên tách khỏi "Pin" của 056 (Phản biện 12) | Tracking + UI | có | S | 106, 107, 108 | Không dự kiến (harness không ghim thì Inbox như cũ) |

### Kiểm thứ tự phụ thuộc

- 103 → 104: dòng trạng thái của 104 nằm trên chuông member, chỉ có sau 103.
- 110 chạy song song 103/104; kết quả phải có trước GATE 1 của 105 (campaign dừng chờ user).
- 105 → 109 → 106: 109 là công cụ kiểm cổng dùng thật của 105; 106 chỉ thêm nút vì Quan tâm tự bật đã có ở 105.
- 108 và 112 độc lập với chuỗi chính, chạy sớm (vd. lúc chờ 110). 108 trước 107/111 để hai story sau giữ nhóm ngày. 112 nên xong trước 106 nếu có thể, để nút Quan tâm được thiết kế một lần trên panel mới; không bắt buộc.
- 111 sau 106, 107, 108.

Chuỗi gợi ý cho `/campaign`: 103 → 110 (code; user chạy tay) → 104 → 108 → 112 → **dừng chờ kết quả 110** → 105 → 109 → 106 → 107 → 111.

### M0 — Spike (máy Windows thật)

110. **Xong khi:** biết assign/bỏ assign có đẩy `Issue.updatedAt` không, chi phí thêm assignees vào lần quét, và cách tra login trả `OK`/`NOT_FOUND`. Analyst của 105 chọn được nguồn assignees.

### M1 — Mỗi người một trạng thái đọc (walking skeleton)

103 → 104.

**Xong khi:** hai admin và một member đọc độc lập; member có chuông qua LAN; mỗi người thấy dòng "Đang lọc theo `x`" hoặc "Chưa khớp GitHub, đang hiện tất cả".
**Cổng dùng thật:** trên máy Windows thật, admin + ít nhất một member (trình duyệt khác qua LAN) dùng vài ngày; member đọc không đổi số chuông của admin; login của từng người khớp (hoặc biết vì sao không).

### M2 — Chuông chỉ báo việc của tôi

105 → 109 → 106.

**Xong khi:** người đã khớp có chuông chỉ gồm issue liên quan ∩ chưa đọc; vừa được assign thì hiện chưa đọc; mỗi mục có lý do; Quan tâm tự bật khi bị mention/comment, Bỏ quan tâm gỡ được; người chưa khớp giữ hành vi cũ.
**Cổng dùng thật (quan trọng nhất của epic):** dùng 1 tuần; đo A6 (số đếm Liên quan vs Tất cả mỗi ngày) và ghi lại mục sót hoặc mục thừa. Kết quả quyết định có chỉnh định nghĩa ở `/roadmap replan` trước 107/111 không.

### M3 — Inbox theo người, theo ngày, có ghim; panel không modal

108, 112 (chạy sớm), 107, 111.

**Xong khi:** Inbox mở ra ở tab Liên quan tới tôi, có tab Tất cả, khối "Đã ghim" trên cùng, nhóm theo ngày theo giờ máy người xem; người chưa khớp chỉ thấy Tất cả; panel mở mà vẫn bấm được dòng khác, ô tìm, chuông.

### Đường găng

```
110 (spike, user chạy tay) ─────────────┐
103 ─▶ 104 ═▶ [M1 dùng thật] ───────────┴─▶ 105 ─▶ 109 ─▶ 106 ═▶ [M2 dùng thật, đo A6] ─▶ 107 ─▶ 111
108 (gộp 050) ── sớm, song song ───────────────────────────────────────────────────────▶ (trước 107/111)
112 (panel không modal) ── sớm, song song, độc lập ─────────────────────────────────────▶ [M3]
```

### Nghiệm thu epic (máy thật)

- [ ] Hai admin và một member: đọc/chưa đọc của người này không đổi của người kia
- [ ] Member qua LAN có chuông, đếm đúng phạm vi board được cấp
- [ ] Login khớp: chuông "Đang lọc theo `x`"; sửa login sai → "Chưa khớp GitHub, đang hiện tất cả", chuông và Inbox hiện tất cả trong phạm vi
- [ ] Issue thật vừa assign cho tôi → chưa đọc trên chuông, lý do "được assign"; bỏ assign (không Quan tâm) → rời
- [ ] `@tôi` hoặc comment của tôi → tự Quan tâm, vào chuông kèm lý do; Bỏ quan tâm → rời
- [ ] Quan tâm / Bỏ quan tâm, Ghim không ảnh hưởng "Theo dõi lại" và toast
- [ ] Toast Windows không đổi (vẫn theo quy tắc hiện có)
- [ ] Inbox mặc định Liên quan tới tôi, tab Tất cả, khối "Đã ghim" trên cùng ở cả hai tab, nhóm Hôm nay / Hôm qua / dd/mm theo giờ máy
- [ ] Panel mở: bấm dòng khác thì panel đổi issue; ô tìm, chuông, sidebar dùng được; Esc và j/k đúng
- [ ] Một tuần dùng thật: số đếm Liên quan vs Tất cả được ghi lại (A6)

### Đường cắt nếu cần ra sớm hơn

| Có thể dời | Lý do giữ được |
|---|---|
| 111 Ghim | Tab Liên quan + Quan tâm đã đưa issue của tôi lên |
| 112 Panel không modal | Panel modal hiện tại vẫn đọc được, j/k để chuyển |
| 109 Lý do trên mục chuông | Mở issue vẫn thấy assignee/mention; mất công cụ kiểm định nghĩa |
| 108 Nhóm theo ngày | Inbox đã sắp theo thời gian, có tìm và lọc |
| 107 Tab Inbox | Chuông đã lọc; Inbox Tất cả vẫn dùng được |

**Không nên cắt:** 103 (nền của mọi story sau, giải V2); nhánh "chưa khớp → hiện tất cả" và `FakeGitHub` mặc định không biết login (giữ e2e đã khoá, Phản biện 6); Quan tâm tự bật trong 105 (thiếu nó thì định nghĩa chỉ còn assign); tách Quan tâm khỏi listen và Ghim khỏi Pin ở mọi tên gọi (UL, code, UI); spike 110 trước 105.

### ADR cần viết (không viết ở đây)

1. **Read state theo người xem** (103): thay `Issue.unreadSince` chung; mô hình lưu không nhân bản ghi theo người cho mỗi bản dịch; chưa đọc do assign mới (105) cho riêng một người; mốc bắt đầu của tài khoản; chép dữ liệu chung sang admin; tín hiệu SSE có đích người; bổ sung hệ quả ADR-0031 (read state trung tính của 031) và ADR-0037.
2. **Danh tính GitHub của tài khoản** (104): đặt ở Identity & Access hay translator (Phản biện 8); "dùng username" khi trống; tra GHES qua port, trạng thái khớp/không có/không kiểm được, khi nào tra lại; không dùng để phân quyền; không ghi login vào log.
3. **Mô hình "liên quan tới tôi", Quan tâm và Ghim** (105/106/111): nguồn assignees (pha quét hay chi tiết, bổ sung ADR-0010/0022 theo spike 110), nhận mention, nguồn tự bật Quan tâm, chỗ tính (lúc đọc theo login hiện tại, vì login sửa được); Quan tâm và Ghim là trạng thái cá nhân tách khỏi `Issue.listening`.
4. **Panel issue không modal** (112): bổ sung/thay mục 5 của ADR-0025 (vỏ panel, focus, `inert`, Esc, đổi issue khi bấm dòng); ghi hệ quả cho epic issue-split-view (055/056).

### Đề xuất thuật ngữ (chưa thêm vào `ubiquitous-language.md`)

| Thuật ngữ | Code gợi ý | Ghi chú |
|---|---|---|
| Liên quan tới tôi | `isRelevantTo(issue, viewer)`, `RelevanceReason` = `assigned` \| `interested` (nguồn: `mentioned` \| `commented` \| `pinned` \| `manual`) | = đang assign cho tôi ∨ đang Quan tâm (GATE 3); khác "Issue trong phạm vi" (quyền xem) |
| GitHub login của tôi | `GitHubLogin`, trạng thái `matched` \| `not_found` \| `unchecked` | Khác "Username GitHub" (tên đăng nhập app, UL:161); không dùng phân quyền |
| Quan tâm / Bỏ quan tâm | `Interest`, `MarkInterested`, `RemoveInterest` | Cá nhân, tự bật từ mention / comment của tôi / Ghim; không đồng bộ GitHub. **Không** dùng chữ "theo dõi" (đã là listen: "Theo dõi lại", `RelistenIssue`, UL:69-73) |
| Ghim (Inbox) | `InboxPin` (gợi ý) | Cá nhân, bền; khối "Đã ghim" trên cùng Inbox; tự bật Quan tâm. **Khác "Pin" của 056** (neo trong trang hiện tại, epic issue-split-view) |
| Chưa đọc (sửa) | read state theo `ViewerId` | Thay "trạng thái chung của admin" (UL:74); thêm nguồn "vừa được assign" |
| Chuông (sửa) | `UnreadQuery` theo người | Mọi người có translator; đếm liên quan ∩ chưa đọc khi đã khớp (UL:78) |
| Tab Inbox | `view=relevant` \| `all` | Mặc định `relevant` khi đã khớp |
| Nhóm theo ngày | `InboxDayGroup` | Theo ngày của `Issue.updatedAt`, giờ máy người xem |
| Panel issue (sửa) | `IssuePanel` | Không modal sau 112 (UL:131 đang ghi "hộp thoại", bấm ra ngoài thì đóng) |

## 9. Câu hỏi mở (cho analyst từng story; câu chặn quyết định của user đã chốt ở GATE 3)

1. (105) Mention/comment **mới** sau khi đã Bỏ quan tâm có bật lại Quan tâm không? Gợi ý: có.
2. (105) Lúc ra mắt có gieo Quan tâm một lần từ nội dung đã lưu (mention, comment của tôi) không? Gợi ý: có, nhưng không làm chưa đọc.
3. (103) "Read state chung chép cho admin" = mọi admin hiện có hay chỉ admin đầu tiên? Gợi ý: mọi admin hiện có.
4. (111) Bỏ ghim có gỡ Quan tâm không? Gợi ý: không. Ghim có tính vào trần 100 không?
5. (112) Esc khi focus ở danh sách làm gì; panel có còn lớp phủ không; landmark và thứ tự Tab giữa hai vùng; ảnh hưởng 055/056.

---

## Ý tưởng chưa phân tích (user để sau, chưa chia story)

- **Backlog hiện quan hệ parent/sub-issue**: dạng cây hoặc nhóm theo parent (orchestrator đã gợi ý nhóm theo parent một tầng); panel issue hiện parent + sub-issue.
- Còn mở: team đánh dấu parent/sub bằng gì (sub-issue của GitHub hay quy ước khác như label, task list); GHES 3.20 có sub-issues không.
- Liên quan: epic [issue-split-view](issue-split-view.md) đã có spike 053 (trường `subIssues`/`parent` trên GHES 3.20, đếm con ngoài board) và 054 (lưu quan hệ cha/con, danh sách con trong popup), đều chưa làm. Khi phân tích ý tưởng này nên dựa trên kết quả 053 và dữ liệu của 054 thay vì mở spike riêng.
