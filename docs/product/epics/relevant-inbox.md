# Epic: Chuông và Inbox theo từng người (relevant-inbox)

Trạng thái: draft
Ngày: 2026-12-15
Loại: epic trong tool GH Issue Translator đã có (không phải tool mới)

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-15 | Discovery và chọn phương án làm trực tiếp với user qua orchestrator (nhiều lượt), không qua bản nháp discovery/options riêng. Đã chốt: (1) **"Liên quan tới tôi"** = issue đang assign cho tôi, HOẶC có `@tôi` trong body/comment, HOẶC tôi từng comment (tác giả comment = tôi), HOẶC tôi bấm "Quan tâm"; bị bỏ assign thì rời danh sách nếu không còn điều kiện khác; không xét mention team `@org/team`. (2) **"Tôi"** = trường GitHub login riêng của tài khoản app, mặc định bằng username app, member tự sửa được (tên đăng nhập không đổi); server tra login trên GHES bằng tài khoản `gh` sẵn có; chuông hiện "Đang lọc theo `x`" hoặc "Chưa khớp GitHub, đang hiện tất cả"; chưa khớp thì chuông và Inbox hiện mọi issue trong phạm vi project người đó được xem; login GHES công ty không có `_`. (3) **"Quan tâm"** là khái niệm cá nhân mới (nút trong app, không đồng bộ subscribe GitHub), tách khỏi "Theo dõi lại"/listen/unlisten (006b, 019); comment xong thì tự Quan tâm; bỏ quan tâm được. (4) **Đọc/chưa đọc riêng từng người**, áp cho mọi issue trong phạm vi; chuông chỉ đếm issue liên quan tới tôi. (5) **Member có chuông** (đổi hành vi đã khoá của 031, cần user duyệt re-lock); không có thông báo trình duyệt (member vào HTTP LAN, không phải secure context); toast Windows giữ nguyên, không lọc. (6) **Inbox** mặc định tab "Liên quan tới tôi" cho mọi người, có tab "Tất cả"; người chưa khớp GitHub chỉ thấy "Tất cả"; nhóm theo ngày có hoạt động mới nhất của issue theo giờ máy người xem ("Hôm nay / Hôm qua / dd/mm"), gộp story 050. (7) **Ngoài phạm vi:** thông báo trình duyệt, HTTPS LAN, mention team, đồng bộ subscribe GitHub, lọc toast. (8) Bảy story A–G theo thứ tự A → G (mục 8) | user |

## 1. Vấn đề

| # | Đau ở đâu | Của ai | Hiện xoay xở thế nào |
|---|---|---|---|
| V1 | Chuông và Inbox lấy **mọi** issue có bản dịch mới của project đang xem/được xem, nên phần lớn mục không liên quan tới người đọc. Chuông mất tác dụng báo "việc của tôi" | Admin (người đang dùng hằng ngày) | Mở chuông, lướt qua mục không liên quan, đánh dấu tất cả đã đọc |
| V2 | Đọc/chưa đọc là **một trạng thái chung của admin** (031 GATE 1). Có nhiều admin (062) thì một người đọc là mất "chưa đọc" của người kia; member không có chuông, không có đọc/chưa đọc | Admin thứ hai trở đi, member | Member tự nhớ đã đọc gì; admin chấp nhận mất dấu |
| V3 | Không biết vì sao một issue cần mình xem (được assign? bị mention? mình đã comment?) | Mọi người | Mở GitHub xem assignee/mention |
| V4 | Inbox là một danh sách dài theo thời gian, khó tra "hôm qua có gì" (story 050 đã ghi nhu cầu này) | Mọi người | Cuộn |

Không có số đo thật về mức nhiễu (bao nhiêu % mục chuông là không liên quan). Mục 3 đề xuất cách đo dạng giả định.

## 2. Người dùng

- **Admin** (một hoặc nhiều, 062): phạm vi `all`, có toast Windows trên máy server (giữ nguyên, không lọc).
- **Member** (031, vào qua HTTP LAN, 032): chỉ xem board được cấp. Sau epic: có chuông, có đọc/chưa đọc của riêng mình, có nút Quan tâm. Việc đọc/Quan tâm là ghi **trạng thái cá nhân**, không phải ghi lên dữ liệu chung, nên không mâu thuẫn "chỉ xem" của 031 (các thao tác ghi chung như Dịch ngay, Theo dõi lại, Thêm project vẫn chỉ admin).

## 3. Mục tiêu đo được

Mục tiêu dạng tín hiệu quan sát được khi dùng thật; các con số là **giả định cần đo**, không phải dữ kiện:

1. **Chuông bớt nhiễu:** với người đã khớp GitHub, số mục chưa đọc trên chuông (chỉ liên quan) nhỏ hơn rõ rệt số chưa đọc của "Tất cả" cùng thời điểm. Cách đo đề xuất (chưa chốt): ghi số đếm "Liên quan" và "Tất cả" của từng người mỗi ngày trong 1 tuần dùng thật (chỉ số đếm, không nội dung). Nếu tỉ lệ gần 1 thì epic không giải được V1 (xem Phản biện 1).
2. **Không sót việc của tôi:** trong tuần dùng thật, user không phát hiện issue nào được assign/mention mình trên board mà chuông không báo (tự ghi lại khi gặp). Lý do trên từng mục (G) giúp kiểm.
3. **Đọc độc lập:** admin A đọc một issue không làm đổi số chuông của admin B hay member; member đọc không đổi số của admin (kiểm được bằng e2e và trên máy thật với 2 trình duyệt).
4. **Member dùng chuông:** ít nhất một member dùng chuông vài ngày qua LAN mà không cần hỏi admin "có gì mới".
5. **Inbox tra theo ngày:** tìm "issue có hoạt động hôm qua" mà không cuộn qua mục cũ hơn (tự báo).

## 4. Phạm vi

| Hạng mục | Trong epic | Để sau | Ngoài phạm vi |
|---|---|---|---|
| Đọc/chưa đọc | Riêng từng người, mọi issue trong phạm vi; member có chuông, nút đọc, tự đánh dấu khi mở | | Đồng bộ "đã đọc" với GitHub notifications |
| Danh tính GitHub | GitHub login của tài khoản (mặc định username), tự sửa, tra trên GHES, trạng thái khớp trên chuông | Admin sửa login của member trên màn Thành viên (Câu hỏi 6) | Đăng nhập bằng GitHub/OAuth |
| Liên quan tới tôi | Assign, `@tôi` trong body/comment, tôi đã comment, Quan tâm | | Mention team `@org/team`, review request, issue tôi tạo (tác giả issue) — xem Phản biện 5 |
| Quan tâm | Nút Quan tâm / Bỏ quan tâm; tự Quan tâm khi phát hiện tôi comment | | Đồng bộ subscribe GitHub |
| Chuông | Chỉ đếm issue liên quan ∩ chưa đọc của tôi; dòng trạng thái lọc; lý do trên từng mục | | Thông báo trình duyệt (Web Notification), HTTPS LAN |
| Inbox | Tab Liên quan tới tôi / Tất cả (mặc định Liên quan); nhóm theo ngày (gộp 050) | Bộ đếm theo tab trên `/projects` | |
| Toast Windows | Giữ nguyên | | Lọc toast theo người |

## 5. Ràng buộc

- **GHES 3.20.12, gh 2.94.0** (`docs/spikes/projects-v2-polling.md:10, 42`); mọi kiểm trên máy thật chỉ in mã và số đếm, user chạy tay rồi gõ lại (roadmap.md M0). Login người dùng là dữ liệu công ty: không vào truy vấn web, không in ra log/diagnose (chỉ in trạng thái).
- **Kiến trúc:** Tracking giữ read state hôm nay (`Issue.unreadSince`); Identity & Access là context nền tảng không import tool, tool nhận người xem qua `viewerOf`/`projectScopeOf` (context-map); hệ ngoài mới → port + fake trước (CLAUDE.md). Sửa port `GitHubGateway` kéo theo contract test, `FakeGitHub`, `fake-gh.mjs` (ADR-0010).
- **E2E đã khoá** có chạm chuông/đọc: 006b-read-state (110 chỗ), 027, 030, 031, 048, 052, 084, 010 (xem mục 8 cột "Re-lock"). Ràng buộc thiết kế quan trọng: Phản biện 6.
- **SSE (052, ADR-0037):** chủ đề `translator.unread` hôm nay phát chung; read state theo người cần tín hiệu có đích người (092 đã có tiền lệ "báo qua chủ đề 052 có đích người đó", context-map dòng Worklog).
- **Không Web Notification** cho member: HTTP LAN không phải secure context (spec 092 mục 9).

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
| F9 | Username app cho phép `_` ở giữa (`^[A-Za-z0-9](?:[A-Za-z0-9_-]*[A-Za-z0-9])?$`); login GHES công ty không có `_` | `apps/app/src/contexts/identity-access/domain/username.ts:7`; lời user 2026-12-15 |
| F10 | Username app = "username GitHub tự khai", không dùng để phân quyền; admin sửa được (033) | `docs/domain/ubiquitous-language.md:161, 211` |
| F11 | Có nhiều admin (062) | roadmap.md dòng 062 |
| F12 | Web Notification chỉ chạy trên secure context; member vào HTTP LAN | spec 092 mục 9 |
| F13 | Chủ đề SSE `translator.unread` đã tồn tại; member hôm nay không gọi `/api/unread` (052 AC-6 khoá điều này) | `e2e/specs/052-sse-push-updates.spec.ts:30, 316-336` |
| F14 | 014 chưa làm; đang giữ "phát hiện assign/mention" và "lọc liên quan tới tôi trên Inbox" | roadmap.md dòng 014 |

### 6.2 Giả định

| # | Giả định | Rủi ro | Cách kiểm |
|---|---|---|---|
| A1 | Assign/bỏ assign trên GHES 3.20 **có đẩy** `Issue.updatedAt`. Nếu không, poller không lấy lại chi tiết, assignees trong DB cũ mãi, "bị bỏ assign thì rời danh sách" không đúng | **cao** (quyết định đọc assignees ở pha quét hay pha chi tiết) | Spike 110, bước tay trên project cá nhân GHES: assign/bỏ assign chính mình, so `Issue.updatedAt` trước/sau |
| A2 | Thêm `assignees(first: N) { nodes { login } }` vào query quét giữ `scanMs` ≤ 2 × hiện tại (ngưỡng ADR-0022) | thấp | Spike 110 đo `scanMs` có/không assignees |
| A3 | Tra login trên GHES bằng `gh` (REST `users/<login>` hoặc GraphQL `user(login:)`) phân biệt được "có" / "không có" / "không kiểm được" bằng token hiện có | trung bình | Spike 110: tra login của chính `gh` (in `OK`) và một login chắc chắn không tồn tại (in `NOT_FOUND`); không in login |
| A4 | Issue chỉ có mốc (023) đang assign cho người dùng là **ít** hoặc chấp nhận được tới khi issue có hoạt động. Nếu sai: tab "Liên quan" thiếu việc cũ đang làm | trung bình | Spike 110 đếm số issue chỉ có mốc có assignee (nếu A2 cho đọc assignees ở pha quét thì giả định này hết cần) |
| A5 | Nhận mention bằng `@login` trong text gốc (bỏ trong code block / inline code, không phân biệt hoa thường) đủ khớp cách GitHub hiểu mention | thấp | Unit theo ca; dùng thật, đối chiếu lý do "mention bạn" (G) |
| A6 | (Giả thuyết giá trị) Với người đã khớp, "Liên quan" nhỏ hơn rõ "Tất cả" | **cao** (nếu sai thì epic không giải V1) | Đo theo mục 3.1 trong tuần dùng thật sau M2 |
| A7 | Điều kiện bền ("đã comment", mention cũ) không đưa nhiễu trở lại theo thời gian | trung bình | Dùng thật sau M2; Câu hỏi 1 |
| A8 | Lưu read state theo người không làm chậm chuông/Inbox với vài người × vài trăm issue | thấp | Unit/hiệu năng ở 103; chọn mô hình không nhân bản ghi theo người (ADR) |

### 6.3 Cần kiểm chứng (đề xuất mới: spike 110, mở rộng `github-check`, chỉ in mã và số)

A1 (bước tay), A2 (`scanMs` trước/sau), A3 (`userLookup OK|NOT_FOUND|ERR`), A4 (số issue chỉ có mốc có assignee). Hành vi API GitHub trên GHES 3.20 ở đây **chưa xác nhận**: không suy từ github.com.

## 7. Phản biện / rủi ro

1. **Có giải đúng vấn đề không?** Chuông nhiễu có thể vì đơn vị báo là "bản dịch mới" (mọi comment, mọi issue mới) chứ không chỉ vì thiếu lọc người. Lọc theo người là đúng hướng nhưng nếu một người assign/mention dày (A6 sai), cần thêm tầng khác (vd. chỉ báo comment mới khi đã Quan tâm). Vì vậy M2 có cổng dùng thật đo A6 trước khi làm Inbox.
2. **Mâu thuẫn giữa "đã comment" và "Bỏ quan tâm" (cần user chốt, Câu hỏi 1).** Quyết định (1) coi "tôi từng comment" là một điều kiện riêng, và quyết định (3) "comment xong thì tự Quan tâm; bỏ quan tâm được". Nếu "đã comment" là điều kiện độc lập thì Bỏ quan tâm trên issue mình đã comment **không có tác dụng**: nút có vẻ hỏng. Tương tự với mention cũ: bị mention một lần là liên quan mãi (tới khi sửa mention đi). Khuyến nghị, không đổi quyết định: coi "đã comment" là **nguồn tự Quan tâm** (một trạng thái, Bỏ quan tâm gỡ được; comment mới sau đó tự Quan tâm lại), mention cũng theo cách đó (mention mới làm Quan tâm lại), chỉ **assign** là điều kiện cứng. Đây là cách GitHub làm với "participating" + unsubscribe. Nếu user giữ nguyên, Bỏ quan tâm chỉ gỡ được Quan tâm bấm tay và UI phải nói rõ "vẫn liên quan vì bạn đã comment".
3. **"Được assign" mà không có bản dịch mới thì có chưa đọc không? (Câu hỏi 2).** Hôm nay chỉ bản dịch mới (hoặc đánh dấu tay) làm chưa đọc (UL:74). Assign không sinh nội dung nên không sinh bản dịch: chuông lọc "liên quan ∩ chưa đọc" sẽ **không báo** khi tôi vừa được assign, trong khi G có lý do "được assign". Khuyến nghị: trở thành liên quan vì assign mới → chưa đọc **với người đó**. Mention luôn đi cùng nội dung mới nên tự có.
4. **Comment của chính tôi làm chuông của tôi kêu (Câu hỏi 4).** Tôi comment → poll lấy về → bản dịch mới → chưa đọc với mọi người, kể cả tôi, và issue lại vừa thành liên quan (đã comment). Khuyến nghị: bản dịch mới chỉ gồm comment của chính tôi không làm chưa đọc với tôi.
5. **Issue tôi tạo (tác giả issue) không nằm trong định nghĩa.** GitHub coi tác giả là "participating". Không thêm vào phạm vi (user chưa chốt), chỉ ghi lại: nếu dùng thật thấy sót thì thêm điều kiện ở replan; dữ liệu tác giả issue hôm nay chưa lấy (F1 chỉ có tác giả comment).
6. **Giữ e2e đã khoá bằng nhánh "chưa khớp".** Quyết định (2) "chưa khớp GitHub → hiện tất cả" là đòn bẩy để **không re-lock hàng loạt**: nếu `FakeGitHub` mặc định **không biết login nào**, admin `fake-user` của harness luôn "chưa khớp", chuông và Inbox giữ hành vi cũ, nên 006b/027/048/052/084/010 không đổi. Nếu ngược lại (fake coi mọi login là có), chuông admin trong mọi e2e cũ bị lọc về 0 → re-lock gần như toàn bộ e2e chuông. Ghi thành ràng buộc cho analyst của 104/105 ("Không nên cắt").
7. **Issue chỉ có mốc (023) không có assignees/body** (F2). Nếu A1 sai hoặc A4 sai, cần đọc assignees ở **pha quét** (sửa port, ADR-0022) chứ không chỉ pha chi tiết. Mention và "đã comment" thì chỉ biết được với issue đã tải nội dung; issue đóng không lấy comment (F5) nên mention/comment trên issue đóng không được phát hiện (chấp nhận: Inbox mặc định lọc Mở).
8. **Danh tính GitHub đặt ở đâu.** Username app vốn đã là "username GitHub tự khai" (F10) nên trường login riêng gần như trùng; giá trị của nó là sửa được khi khác nhau mà không đổi tên đăng nhập. Hai chỗ đặt hợp lý: (a) thuộc tài khoản ở Identity & Access, tra GHES qua port kiểu `ServerGitHubLogin` (F8); (b) thuộc translator, giống liên kết định danh Jira nằm trong context Worklog (089). Khuyến nghị lưu `null` = "dùng username" để admin sửa username (033) vẫn kéo theo. Chọn (a)/(b) là ADR (mục 8, ADR cần viết 2).
9. **Mốc bắt đầu read state của từng người (Câu hỏi 3).** "Áp cho mọi issue trong phạm vi" mà không có mốc thì member mới thấy hàng trăm issue chưa đọc (trong chế độ "chưa khớp" chuông đếm tất cả). Khuyến nghị: bản dịch trước lúc tạo tài khoản / lúc migration là đã đọc (như quy tắc "dữ liệu trước migration `0008` = đã đọc", UL:74); trạng thái chung hiện tại chép cho **mọi admin**.
10. **Đơn giản hơn được không?** Hướng tối thiểu: chỉ lọc chuông theo assign (không mention, không Quan tâm, không read state theo người). Rẻ hơn nhiều nhưng không giải V2 (nhiều admin, member) và bỏ mất mention, nên không đề xuất thay; đường cắt ở mục 8 cho phép dừng sau M2.
11. **Gộp 050 vào epic:** hợp lý vì cùng đụng Inbox, nhưng F không phụ thuộc chuỗi lọc; nên làm song song, đừng để nó chờ spike.
12. **Ý tưởng parent/sub-issue trùng epic issue-split-view:** spike 053 (sub-issue trên GHES 3.20) và 054 (lưu quan hệ cha/con) chưa làm, đã nêu đúng câu hỏi "GHES 3.20 có sub-issues không". Khi phân tích ý tưởng dưới đây nên dùng lại 053/054 thay vì mở spike mới.

## 8. Lộ trình

**Hướng:** theo thứ tự user đã chốt (A → G). Tốc độ quan sát được gần nhất: các story worklog-assistant 088–102 đi GATE 1 → review trong khoảng 2026-12-11 → 2026-12-15 (Workflow log của từng spec, chạy bằng `/campaign`); story translator có bảng kiểm Windows thì cổng dùng thật chậm hơn vì user chạy tay. Không ghi ngày.

### Story

Số đã kiểm: 103–110 chưa dùng trong `docs/features/`, `docs/product/roadmap.md`, `docs/product/tools/*/roadmap.md`, `docs/product/epics/*.md` (số lớn nhất hiện có: 102). A–G giữ đúng 103–109 như orchestrator dự kiến; spike đề xuất mới lấy 110.

| # | Story | Context | UI | Cỡ | Phụ thuộc | E2E đã khoá có thể đụng |
|---|---|---|---|---|---|---|
| 103 (A) | **Đọc/chưa đọc riêng từng người + chuông cho member.** Read state theo người xem thay `Issue.unreadSince` chung: bản dịch mới → chưa đọc với mọi người xem có issue trong phạm vi; mở issue / nút đọc / đánh dấu tất cả / đánh dấu chưa đọc chỉ đổi của chính mình; mốc bắt đầu cho tài khoản mới và chuyển trạng thái chung hiện có (Câu hỏi 3); route đọc/chưa đọc và `/api/unread` mở cho người có translator (lọc theo phạm vi, không còn `adminOnly`); bỏ `ToolBell.adminOnly`, bỏ read state trung tính của member; số chưa đọc trên `/projects` theo người; tín hiệu SSE `translator.unread` có đích người. Chuông vẫn đếm **mọi** issue chưa đọc trong phạm vi (lọc liên quan là 105) | Tracking (read state) + read model `queries/` + shell web | có | M | 006b, 031, 048, 052, 029/030, 062 | 031 AC-9, AC-10 (member gọi `/api/issues/:id/read`, `/api/unread`), AC-11 (`viewing-project-unread`), có thể AC-16; 052 AC-6 (member gọi `/api/unread`). 006b/027/048/084 phải xanh không sửa (admin một mình: hành vi cũ) |
| 104 (B) | **GitHub login của tôi.** Trường login trên tài khoản (mặc định = username app; lưu "dùng username" để sửa username 033 kéo theo), người dùng tự sửa trên trang Tài khoản; server tra trên GHES bằng `gh` sẵn có (port + fake + contract; kết quả: khớp / không có / không kiểm được); chuông hiện "Đang lọc theo `x`" hoặc "Chưa khớp GitHub, đang hiện tất cả" kèm lối sang trang Tài khoản. Chưa lọc gì (lọc ở 105). `FakeGitHub` mặc định không biết login nào (Phản biện 6) | Identity & Access **hoặc** translator (ADR cần viết 2) + port GitHub | có | S (sát M nếu tra GHES cần port mới trên `GitHubGateway` + `fake-gh.mjs`) | 103 (dòng trạng thái nằm trên chuông của member), 029, 033; nên có kết quả 110 (A3) trước GATE 1 | Không dự kiến (testid mới); trang Tài khoản 029/073 nếu đổi bố cục |
| 110 | **(Đề xuất mới) Spike GHES cho "liên quan tới tôi"**: mở rộng `github-check` bằng cờ mới, không ghi DB, chỉ in mã và số: `scanMs` có/không `assignees` trong query quét (A2); số issue chỉ có mốc có assignee (A4); tra login của `gh` và một login không tồn tại → `OK`/`NOT_FOUND`/`ERR` (A3), không in login. Bước tay trên project cá nhân GHES: assign/bỏ assign chính mình, so `Issue.updatedAt` (A1). Ghi kết quả vào `docs/spikes/` | Tracking (CLI) | – | S | – (user chạy tay trên Windows; nên chạy trong lúc làm 103/104) | Không |
| 105 (C) | **Xác định "liên quan tới tôi" + chuông chỉ đếm liên quan.** Hàm domain liên quan(issue, login) = assign ∨ `@login` trong body/comment (bỏ code, không phân biệt hoa thường, không `@org/team`) ∨ tác giả comment = login (∨ Quan tâm, thêm ở 106); bỏ assign thì rời nếu không còn điều kiện khác; nguồn assignees ở pha quét hay chi tiết theo kết quả 110; chuông = liên quan ∩ chưa đọc của tôi khi đã khớp, giữ tất cả khi chưa khớp; quy tắc chưa đọc khi được assign mới và khi bản dịch chỉ gồm comment của chính tôi (Câu hỏi 2, 4). **Thay phần "phát hiện assign/mention + lọc liên quan tới tôi" của 014** | Tracking (+ read model chuông) | có (chuông) | M | 103, 104, 110 | Không, nếu harness admin "chưa khớp" (Phản biện 6). Ngược lại: 006b, 027, 048, 052, 084 |
| 106 (D) | **Quan tâm / Bỏ quan tâm.** Trạng thái cá nhân theo (người, issue), nút trên trang issue và panel (cả member); tự Quan tâm khi phát hiện tôi comment; Bỏ quan tâm; tên và từ ngữ tách hẳn khỏi "Theo dõi lại"/listen (006b, 019), không đồng bộ subscribe GitHub; quan hệ với "đã comment"/mention theo Câu hỏi 1 | Tracking | có | S | 105 | Không dự kiến (nút mới; 031 khoá danh sách testid ghi cụ thể, không cấm nút mới) |
| 107 (E) | **Inbox tab "Liên quan tới tôi" / "Tất cả"**, mặc định Liên quan cho mọi người; người chưa khớp chỉ thấy Tất cả (không có thanh tab: giữ DOM cũ); lọc phía server trước trần 100, kết hợp lọc trạng thái + tìm của 010 và project đang xem của 048; tab có giữ khi chuyển màn không: analyst chốt | Tracking (read model `IssueListQuery`) + UI | có | S–M | 105, 106 (để Quan tâm vào tab), 010, 048 | 010, 048 chỉ khi harness admin "khớp"; giữ "chưa khớp = chỉ Tất cả, không tab" thì có thể không re-lock |
| 108 (F) | **Inbox nhóm theo ngày** (gộp 050): nhóm theo ngày của `Issue.updatedAt` (thứ tự Inbox đã theo trường này, F7) theo giờ máy người xem, "Hôm nay / Hôm qua / dd/mm"; tương tác với trần 100 (nhóm cuối có thể thiếu) và với tab của 107; j/k (027) giữ thứ tự | UI translator (+ read model nếu cần) | có | S–M | 048, 010 (không phụ thuộc 103–107) | 010 nếu tiêu đề nhóm phá locator theo thứ tự; 027 j/k nếu thứ tự đổi (không nên đổi) |
| 109 (G) | **Lý do trên từng mục chuông**: "được assign", "mention bạn", "bạn đã comment" (và "bạn quan tâm" nếu 106 xong trước); nhiều lý do thì hiện lý do chính; không hiện khi chưa khớp | read model chuông + UI | có | S | 105 (106 cho lý do Quan tâm) | Không dự kiến (084/006b kiểm `bell-item`; chỉ thêm chữ khi đã khớp) |

### Kiểm thứ tự phụ thuộc (đề xuất, chờ user)

- **A trước B: hợp lý.** B không cần A về dữ liệu, nhưng dòng "Đang lọc theo `x`" nằm trên chuông, mà member chỉ có chuông sau A. Hai story độc lập về code, làm liền nhau được.
- **Spike 110 (mới) phải xong trước GATE 1 của C**: analyst của C cần A1/A2 để chọn đọc assignees ở pha quét hay chi tiết; B dùng A3 để chọn cách tra login (không chặn cứng: B có thể giả định và để bảng kiểm Windows xác nhận).
- **D phụ thuộc C: đúng.** Quan tâm chỉ có nghĩa khi đã có bộ lọc liên quan; tự Quan tâm khi comment cần so tác giả comment với login (B, C).
- **Đề xuất đổi 1: kéo G lên ngay sau C** (C → G → D → E). G là công cụ để kiểm cổng dùng thật của C ("vì sao mục này hiện?"), giúp phát hiện sai sót của định nghĩa trước khi làm thêm. Không đổi phạm vi.
- **Đề xuất đổi 2: F không phụ thuộc chuỗi**, làm song song bất cứ lúc nào (vd. trong lúc chờ user chạy spike 110 trên Windows). Nếu làm F trước E thì E phải giữ nhóm theo ngày trong cả hai tab.

### M0 — Spike (máy Windows thật)

| # | Story | Cỡ | Phụ thuộc |
|---|---|---|---|
| 110 | Spike GHES cho "liên quan tới tôi" (bảng trên) | S | – |

**Xong khi:** biết assign/bỏ assign có đẩy `Issue.updatedAt` không, chi phí thêm assignees vào lần quét, và cách tra login trả `OK`/`NOT_FOUND`. Analyst của 105 chọn được nguồn assignees.

### M1 — Mỗi người một trạng thái đọc (walking skeleton)

103 → 104.

**Xong khi:** hai admin và một member đọc độc lập; member có chuông qua LAN; mỗi người thấy dòng "Đang lọc theo `x`" hoặc "Chưa khớp GitHub, đang hiện tất cả".
**Cổng dùng thật:** trên máy Windows thật, admin + ít nhất một member (trình duyệt khác qua LAN) dùng vài ngày; member đọc không đổi số chuông của admin; login của từng người khớp (hoặc biết vì sao không).

### M2 — Chuông chỉ báo việc của tôi

105 → 109 (đề xuất kéo lên) → 106.

**Xong khi:** người đã khớp có chuông chỉ gồm issue liên quan ∩ chưa đọc; mỗi mục có lý do; Quan tâm/Bỏ quan tâm hoạt động; người chưa khớp giữ hành vi cũ.
**Cổng dùng thật (quan trọng nhất của epic):** dùng 1 tuần; đo A6 (số đếm Liên quan vs Tất cả mỗi ngày) và ghi lại mục sót (assign/mention mà chuông không báo) hoặc mục thừa (liên quan mãi vì comment/mention cũ). Kết quả quyết định có giữ nguyên E như đã chốt hay chỉnh định nghĩa ở `/roadmap replan`.

### M3 — Inbox theo người và theo ngày

107, 108 (108 làm được song song từ đầu).

**Xong khi:** Inbox mở ra ở tab Liên quan tới tôi, có tab Tất cả, nhóm theo ngày theo giờ máy người xem; người chưa khớp chỉ thấy Tất cả.

### Đường găng

```
110 (spike, user chạy tay) ─────────────┐
103 (A) ─▶ 104 (B) ═▶ [M1 dùng thật] ───┴─▶ 105 (C) ─▶ 109 (G) ─▶ 106 (D) ═▶ [M2 dùng thật, đo A6] ─▶ 107 (E)
108 (F) ── song song, chỉ cần 048/010 ────────────────────────────────────────────────────────────────▶ [M3]
```

### Nghiệm thu epic (máy thật)

- [ ] Hai admin và một member: đọc/chưa đọc của người này không đổi của người kia
- [ ] Member qua LAN có chuông, đếm đúng phạm vi board được cấp
- [ ] Login khớp: chuông "Đang lọc theo `x`"; sửa login sai → "Chưa khớp GitHub, đang hiện tất cả", chuông và Inbox hiện tất cả trong phạm vi
- [ ] Issue thật được assign cho tôi, có `@tôi`, có comment của tôi → vào chuông kèm lý do; bỏ assign (không còn điều kiện khác) → rời
- [ ] Quan tâm / Bỏ quan tâm trên issue không liên quan; không ảnh hưởng "Theo dõi lại" và toast
- [ ] Toast Windows không đổi (vẫn theo quy tắc hiện có)
- [ ] Inbox mặc định Liên quan tới tôi, tab Tất cả, nhóm Hôm nay / Hôm qua / dd/mm theo giờ máy
- [ ] Một tuần dùng thật: số đếm Liên quan vs Tất cả được ghi lại (A6)

### Đường cắt nếu cần ra sớm hơn

| Có thể dời | Lý do giữ được |
|---|---|
| 109 (G) Lý do trên mục chuông | Mở issue vẫn thấy assignee/mention; mất công cụ kiểm định nghĩa |
| 108 (F) Nhóm theo ngày | Inbox đã sắp theo thời gian, có tìm và lọc |
| Tự Quan tâm khi comment (phần của 106) | Nếu Câu hỏi 1 giữ "đã comment" là điều kiện riêng thì tự Quan tâm là trùng lặp; nút Quan tâm tay vẫn đủ |
| 107 (E) | Chuông đã lọc; Inbox Tất cả vẫn dùng được |

**Không nên cắt:** 103 (nền của mọi story sau, giải V2 cho nhiều admin và member); nhánh "chưa khớp → hiện tất cả" và `FakeGitHub` mặc định không biết login (giữ e2e đã khoá, Phản biện 6); tách Quan tâm khỏi listen ở mọi tên gọi (UL, code, UI); spike 110 trước 105 (A1 sai mà không biết thì "bỏ assign thì rời" hỏng âm thầm).

### ADR cần viết (không viết ở đây)

1. **Read state theo người xem** (103): thay `Issue.unreadSince` chung; mô hình lưu không nhân bản ghi theo người cho mỗi bản dịch (vd. mốc đã đọc tới đâu theo (người, issue) so với `lastTranslatedAt`, analyst chốt); mốc bắt đầu của tài khoản; chuyển dữ liệu chung sang các admin; tín hiệu SSE có đích người; bổ sung hệ quả ADR-0031 (031: read state trung tính) và ADR-0037.
2. **Danh tính GitHub của tài khoản** (104): đặt ở Identity & Access hay translator (Phản biện 8); "dùng username" khi trống; tra GHES qua port (gần `ServerGitHubLogin`), trạng thái khớp/không có/không kiểm được, khi nào tra lại; không dùng để phân quyền; không ghi login vào log.
3. **Mô hình "liên quan tới tôi" và Quan tâm** (105/106): nguồn assignees (pha quét hay chi tiết, bổ sung ADR-0010/0022 theo spike 110), nhận mention, chỗ tính (lúc đọc theo login hiện tại, vì login sửa được), Quan tâm là trạng thái cá nhân tách khỏi `Issue.listening`.

### Đề xuất thuật ngữ (chưa thêm vào `ubiquitous-language.md`)

| Thuật ngữ | Code gợi ý | Ghi chú |
|---|---|---|
| Liên quan tới tôi | `isRelevantTo(issue, login)`, `RelevanceReason` = `assigned` \| `mentioned` \| `commented` \| `interested` | Theo GitHub login của người xem; khác "Issue trong phạm vi" (quyền xem) |
| GitHub login của tôi | `GitHubLogin`, trạng thái `matched` \| `not_found` \| `unchecked` | Khác "Username GitHub" (tên đăng nhập app, UL:161); không dùng phân quyền |
| Quan tâm / Bỏ quan tâm | `Interest`, `MarkInterested`, `RemoveInterest` | Cá nhân, không đồng bộ GitHub. **Không** dùng chữ "theo dõi" (đã là listen: "Theo dõi lại", `RelistenIssue`, UL:69-73) |
| Chưa đọc (sửa) | read state theo `ViewerId` | Thay "trạng thái chung của admin" (UL:74) |
| Chuông (sửa) | `UnreadQuery` theo người | Mọi người có translator; đếm liên quan ∩ chưa đọc khi đã khớp (UL:78) |
| Tab Inbox | `view=relevant` \| `all` | Mặc định `relevant` khi đã khớp |
| Nhóm theo ngày | `InboxDayGroup` | Theo ngày của `Issue.updatedAt`, giờ máy người xem |

## 9. Câu hỏi mở (câu chặn trước)

1. **(Chặn 105/106) "Đã comment" và mention cũ có bị "Bỏ quan tâm" gỡ được không?** *Khuyến nghị:* có. "Đã comment" và mention là nguồn **tự Quan tâm** (comment/mention mới sau đó lại tự Quan tâm), chỉ assign là điều kiện cứng. Nếu giữ như đã chốt (điều kiện riêng), Bỏ quan tâm trên issue mình đã comment không có tác dụng và UI phải ghi rõ lý do vẫn liên quan (Phản biện 2).
2. **(Chặn 105) Vừa được assign (không có nội dung mới) thì issue có thành chưa đọc với tôi không?** *Khuyến nghị:* có, chỉ với người được assign (Phản biện 3); nếu không, chuông không bao giờ báo "được assign".
3. **(Chặn 103) Mốc bắt đầu read state:** *Khuyến nghị:* trạng thái chung hiện tại chép cho mọi admin; member hiện có và tài khoản mới coi mọi bản dịch trước mốc (migration / tạo tài khoản) là đã đọc (Phản biện 9).
4. **(Chặn 105) Bản dịch mới chỉ gồm comment của chính tôi có làm chưa đọc với tôi không?** *Khuyến nghị:* không (Phản biện 4).
5. **(Chặn 105) Đồng ý thêm spike 110 (S, user chạy tay `github-check` trên Windows, chỉ in mã và số) trước GATE 1 của 105?** *Khuyến nghị:* có; chạy trong lúc làm 103/104 nên không thêm thời gian chờ trên đường găng.
6. **Thứ tự:** đồng ý kéo 109 (G) lên ngay sau 105, và cho 108 (F) chạy song song từ đầu? (mục 8, "Kiểm thứ tự")
7. **Admin có sửa được GitHub login của người khác trên màn Thành viên không?** *Khuyến nghị:* để sau (member tự sửa là đủ cho MVP của epic).

---

## Ý tưởng chưa phân tích (user để sau, chưa chia story)

- **Backlog hiện quan hệ parent/sub-issue**: dạng cây hoặc nhóm theo parent (orchestrator đã gợi ý nhóm theo parent một tầng); panel issue hiện parent + sub-issue.
- Còn mở: team đánh dấu parent/sub bằng gì (sub-issue của GitHub hay quy ước khác như label, task list); GHES 3.20 có sub-issues không.
- Liên quan: epic [issue-split-view](issue-split-view.md) đã có spike 053 (trường `subIssues`/`parent` trên GHES 3.20, đếm con ngoài board) và 054 (lưu quan hệ cha/con, danh sách con trong popup), đều chưa làm. Khi phân tích ý tưởng này nên dựa trên kết quả 053 và dữ liệu của 054 thay vì mở spike riêng (Phản biện 12).
