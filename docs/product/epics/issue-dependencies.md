# Epic: Phụ thuộc giữa issue và "issue làm được" (issue-dependencies)

Trạng thái: draft (discovery)
Ngày: 2026-12-07
Loại: epic trong tool GH Issue Translator đã có (không phải tool mới)

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-07 | Bước 0: (1) "Project" = các board GitHub Projects v2 đang theo dõi trong translator (Dự án theo dõi, `TrackedProject`). Tiền đề user nêu: có một story để khi xem thì chỉ xem **một project** cho tới khi bấm đổi (hiện xem tất cả). (2) Hai cách xác định phụ thuộc: (a) **cơ học**: sub-issue và có thể "blocked by" của GitHub; (b) **bằng AI**: user/admin **dạy AI cách đọc** quy tắc phụ thuộc riêng của từng project (giống glossary theo project); (b) cần AI core của platform (034/035, LiteLLM, virtual key). (3) "Làm được" = **không bị issue nào còn mở chặn** và **chưa ai được assign** | user |

---

## 1. Vấn đề

Translator hiện trả lời "issue này nói gì" (dịch) và "có gì mới" (poll, toast, Inbox). Nó chưa trả lời câu hỏi mà người làm việc trên board hỏi mỗi ngày: **"trong project này, task nào tôi cầm lên làm được ngay?"**

| # | Đau ở đâu | Của ai | Hiện xoay xở thế nào |
|---|---|---|---|
| D1 | Muốn biết task nào làm được phải mở từng issue trên GitHub, đọc (tiếng Nhật) xem nó có chờ issue khác không, rồi kiểm issue đó đã xong chưa | Người chọn task trên board (admin; member sau 031) | (Giả định, cần hỏi user) mở GitHub từng issue / hỏi người Nhật / đoán theo cột Status |
| D2 | Không thấy được bức tranh "cái gì chặn cái gì" trong một project, nên khó biết làm issue nào trước thì mở khoá nhiều issue nhất | Như trên | (Giả định) không có, hoặc nhớ trong đầu |
| D3 | Mỗi project Nhật ghi phụ thuộc theo kiểu riêng (có nơi dùng sub-issue, có nơi viết trong body), nên một quy tắc cơ học không đủ | Admin (người cấu hình project) | Chưa có; đây là lý do user đề xuất cách (b) |

**Dữ kiện từ repo cho thấy hôm nay app chưa có nguyên liệu nào cho việc này:**
- Lần quét board (`scanProject`) chỉ lấy `id updatedAt state number url title repository` + giá trị field Status (`apps/app/src/contexts/tracking/infrastructure/gh-cli/gh-cli-gateway.ts:27-44`). **Không có assignee, sub-issue, blocked-by.**
- Assignee chỉ có trong `fetchIssueDetails` / `fetchIssueByNumber` (`assignees(first: 20)`, cùng file dòng 65, 76), lưu cột `issue.assignees` (`migrations/0003-tracking.sql:19`), tức là **chỉ có ở issue đã tải nội dung**, và chỉ được làm mới khi `Issue.updatedAt` đổi. Issue chỉ có mốc (phần lớn board sau lần lấy mốc) không có assignee.
- Backlog (023) đã liệt kê **mọi issue trên một board**, kể cả issue chỉ có mốc, qua Thẻ issue `issue_card` (ADR-0022) và lọc theo **đóng trên board**. Đây là nền gần nhất cho danh sách "làm được".

## 2. Người dùng

- **Admin** (chính user): người dùng duy nhất cho tới khi platform 031/032 xong. Thấy mọi board đang theo dõi. Là người duy nhất được "dạy AI" quy tắc phụ thuộc và sửa tay kết quả (thao tác ghi).
- **Member** (sau platform 031): chỉ xem, **chỉ các board admin cấp cho từng người** (platform, GATE 1). Theo nguyên tắc của 031 ("ngoài phạm vi = không tồn tại"), member thấy danh sách "làm được" và phụ thuộc của board được cấp; issue chặn nằm ở board không được cấp **không được lộ title/số** (chỉ hiện "bị chặn bởi 1 issue ngoài phạm vi của bạn"). Member không dạy AI, không sửa tay. Đây có thể là nhóm được lợi nhiều nhất (người chọn task), nhưng chỉ dùng được sau 031 + 032.
- Ai thực sự chọn task trong nhóm (admin chia việc hay từng người tự nhận), và họ tự assign ở đâu: **chưa có dữ liệu** (Câu hỏi 1).

## 3. Mục tiêu đo được

| Khối | Tín hiệu quan sát được khi dùng thật |
|---|---|
| Cơ học | Với một project đang xem, danh sách "làm được" khớp với GitHub: lấy mẫu 20 issue, mỗi issue có trong danh sách ⇔ đang mở trên board, không có assignee, không còn issue chặn đang mở (đối chiếu bằng tay trên GitHub). Sai lệch 0 trên mẫu, trừ sai lệch do trễ |
| Cơ học | Độ trễ: assign một issue hoặc đóng issue chặn trên GitHub → danh sách đổi trong **≤ 1 chu kỳ poll** |
| Cơ học | Chi phí: `scanMs` của `github-check` sau khi thêm trường ≤ 2 × trước (cùng ngưỡng ADR-0022); không thêm lần gọi `gh` cho issue trên board (chỉ thêm cho issue chặn ngoài board, có đếm trong log) |
| Cơ học | Dùng thật: user chọn được task tiếp theo từ màn "làm được" mà không mở GitHub để kiểm phụ thuộc (user tự báo sau vài ngày dùng) |
| AI | Trên một mẫu do admin gán nhãn tay (vd. 30 issue của một project có quy tắc riêng): tỉ lệ phụ thuộc AI đề xuất đúng và tỉ lệ bỏ sót, ngưỡng do user chốt (Câu hỏi 6). Khi dùng thật: tỉ lệ đề xuất bị admin sửa tay theo thời gian giảm sau khi chỉnh quy tắc |
| AI | Chi phí: số lần gọi + token mỗi vòng chỉ tỉ lệ với số issue **đổi** (không chạy lại cả board mỗi chu kỳ); một lần chạy toàn board có số đếm trong log trước khi bật mặc định |

## 4. Phạm vi

| Hạng mục | Trong epic (đề xuất MVP của epic) | Để sau (Giai đoạn 2) | Ngoài phạm vi |
|---|---|---|---|
| Nguồn phụ thuộc | (a) cơ học: "blocked by" của GitHub và quan hệ sub-issue (cha/con), đọc khi quét board | (b) AI đọc body/comment theo "quy tắc phụ thuộc" của project; sửa tay (thêm/bỏ một phụ thuộc) | Ghi ngược phụ thuộc lên GitHub (`addBlockedBy`, thêm sub-issue); PR liên kết ("Closes #") |
| "Làm được" | Issue mở trên board đang xem, không assignee, không bị chặn (định nghĩa chính xác ở Câu hỏi 3) | Lọc thêm theo label/milestone/Status; "làm được cho tôi" (gắn với 014 "liên quan tới tôi") | Ước lượng công, xếp lịch, gợi ý ai làm |
| Phạm vi xem | Một project đang xem (khớp tiền đề user; Backlog đã một board) | Gộp nhiều board | |
| Phụ thuộc chéo | Issue chặn nằm ở repo khác / board khác / không trên board nào: hiển thị được, trạng thái đóng lấy từ GitHub | Theo dõi đầy đủ issue chặn ngoài board (dịch title…) | |
| Hiển thị | Danh sách "làm được" (bộ lọc/màn trong tool translator) + khối "Phụ thuộc" dạng cây trên trang issue/panel (cha, con, bị chặn bởi, đang chặn) | Sơ đồ đồ thị cả project; "làm issue này mở khoá N issue" | Chỉnh phụ thuộc bằng kéo thả trên đồ thị |
| AI | – | Quy tắc phụ thuộc theo project (văn bản admin viết, có phiên bản), chạy tăng dần theo issue đổi, hiện mức tin cậy + nguồn trích dẫn, người sửa tay thắng AI | Tự học quy tắc không cần admin; AI quyết định thay người |
| Quyền | Admin thấy mọi board; member (sau 031) thấy board được cấp, che issue chặn ngoài phạm vi | | Quyền riêng theo issue |
| Thông báo | – | Toast "issue X vừa hết bị chặn" (cần 014) | |

## 5. Ràng buộc

- **Kỹ thuật:** GHES qua `gh api graphql` (ADR-0010), máy dùng GHES **3.20.12**, gh 2.94.0 (`docs/spikes/projects-v2-polling.md:10, 42`). Không debug được trên máy thật, chỉ gõ lại mã và số đếm → mọi kiểm chứng phải là lệnh in số (kiểu `github-check`). Board thật ~286 issue, 3 trang, quét ≈ 1,9 s (ADR-0022, spike Lần 4).
- **Quét một lần cho cả hai pha:** mọi thay đổi assignee/phụ thuộc phải thấy được mà không dựa vào `Issue.updatedAt` của issue bị chặn (đóng issue chặn chỉ đổi mốc của issue chặn). Cách rẻ nhất là đọc trong lần quét như Status (ADR-0010: Status đọc mỗi chu kỳ nên không cần mốc).
- **Translation:** cách (b) không thuộc bounded context Translation; `packages/core-translate` dùng chung với tool dịch chat, không được nhét logic phụ thuộc vào đó. Nếu (b) chạy bằng `claude -p`, nó tranh chỗ với hàng đợi dịch (đo thật ≈ 47 lần gọi/giờ với 2 job, `docs/product/roadmap.md` dòng 006).
- **Platform:** AI qua LiteLLM cần 034 (sau 028b) + 035 (sau 034 + 029) (`docs/product/epics/platform.md`, đường găng). 028b dời code backend translator vào cấu trúc theo tool; code Tracking mới viết trước 028b sẽ bị dời thêm một lần (platform: "dời sau = dời hai lần").
- **Quan hệ với cái đã có:** dùng lại Backlog/`BacklogQuery` + `issue_card` (023, ADR-0022), Tìm issue (010, ADR-0024), panel issue (027, ADR-0025), quy tắc close theo project và **đóng trên board** (005b/013a, ADR-0021). Chạm port `GitHubGateway` (ADR-0010: sửa port = sửa contract test + `FakeGitHub` + `fake-gh.mjs`). Story 048 (phạm vi project dùng chung) và 014 (phát hiện assign) cùng chạm vùng này.
- **Dữ liệu:** không đưa dữ liệu công ty vào truy vấn web; nội dung issue gửi cho AI chỉ qua kênh đã được chấp thuận (`claude -p` của admin, hoặc LiteLLM công ty theo platform GATE 0).

## 6. Dữ kiện / Giả định / Cần kiểm chứng

### 6.1 Dữ kiện (có nguồn)

| # | Dữ kiện | Nguồn |
|---|---|---|
| F1 | Scan hiện không lấy assignee, sub-issue, blocked-by; assignee chỉ có ở pha chi tiết, lưu `issue.assignees` (JSON), chỉ cho issue đã tải | `gh-cli-gateway.ts:27-44, 65, 76`; `0003-tracking.sql:19` |
| F2 | Máy thật: GHES 3.20.12, gh 2.94.0; `fieldValueByName` chạy trên 3.20 | `docs/spikes/projects-v2-polling.md:10, 42, 54` |
| F3 | Mỗi chu kỳ ≥ 3 lần gọi `gh` cho board ~286 item; GHES tắt rate limit | ADR-0010 "Hệ quả", "Bối cảnh" |
| F4 | Backlog = mọi issue `on_board` của một project, lọc theo đóng trên board; Inbox lọc theo đóng hiệu lực | ADR-0022 mục 4; ADR-0024 |
| F5 | Ngưỡng đã dùng cho payload quét: tăng `scanMs` > 2 lần thì đổi cách | ADR-0022 "Hệ quả" |
| F6 | 048 trong roadmap ghi "user chọn tập **n** project", Backlog "hợp của n board hay chọn một board" còn là câu hỏi cho analyst | `docs/product/roadmap.md`, mục "Vận hành", dòng 048 |
| F7 | Platform: member chỉ xem board được cấp, lọc ở server, ngoài phạm vi = không tồn tại (031) | `docs/product/epics/platform.md` dòng 269 |
| F8 | Sub-issues được nêu trong thông báo GA của GHES **3.18** ("break work down with sub-issues") | [GHES 3.18 GA changelog](https://github.blog/changelog/2025-10-14-github-enterprise-server-3-18-is-now-generally-available) |
| F9 | Issue dependencies (blocked by / blocking) GA trên GitHub.com 2025-08-21, tối đa 50 issue mỗi loại quan hệ, có API + webhook; cần quyền triage để tạo | [Changelog 2025-08-21](https://github.blog/changelog/2025-08-21-dependencies-on-issues/) |
| F10 | Trang REST "issue dependencies" có trong tài liệu GHES 3.19, 3.20, 3.21, 3.22; GraphQL reference công khai có mutation `addBlockedBy`/`removeBlockedBy` | [GHES 3.20 REST issue-dependencies](https://docs.github.com/en/enterprise-server@3.20/rest/issues/issue-dependencies), [GHES 3.19](https://docs.github.com/en/enterprise-server@3.19/rest/issues/issue-dependencies), [GraphQL issues](https://docs.github.com/en/graphql/reference/issues) |

Ghi chú nghiên cứu: chỉ đọc được tiêu đề/đoạn trích qua công cụ tìm kiếm; `docs.github.com` không truy cập trực tiếp được từ phiên này, nên **tên trường GraphQL** (`subIssues`, `parent`, `blockedBy`, `blocking`, `issueDependenciesSummary`, `subIssuesSummary`) trên GHES 3.20 **chưa được xác nhận**, chỉ biết có tài liệu REST cho dependencies từ 3.19.

### 6.2 Giả định

| # | Giả định | Rủi ro | Cách kiểm |
|---|---|---|---|
| A1 | GHES 3.20.12 của công ty có sub-issue **và** issue dependencies qua **GraphQL** (không chỉ REST), đọc được lồng trong `items { content { ... on Issue } }` của lần quét | **cao** | Spike: introspection `__type(name: "Issue") { fields { name } }` trên máy thật; một query quét thử thêm trường; in `OK/FAIL` + tên trường có/không. Admin GHES có thể tắt tính năng → tách "trường có trong schema" với "có dữ liệu" |
| A2 | Các project Nhật **thực sự dùng** sub-issue / blocked-by. Nếu họ ghi phụ thuộc bằng chữ trong body, field tuỳ chỉnh hay label, cách (a) cho danh sách "làm được" gần như = "chưa assign" | **cao** | Hỏi user (Câu hỏi 1) + spike đếm: số issue có cha, có con, có blocked-by, có assignee trên từng board (chỉ in số) |
| A3 | Thêm `assignees(first: k)`, `parent { id }`, `blockedBy(first: n) { nodes { id state ... } }` vào query quét giữ `scanMs` ≤ 2 × hiện tại | cao | Spike đo `scanMs` trước/sau bằng `github-check` trên board thật |
| A4 | Gán assignee, thêm/bỏ blocked-by, thêm sub-issue có đẩy `Issue.updatedAt` hay không — **không cần** nếu đọc mỗi chu kỳ trong lần quét (như Status); chỉ quan trọng nếu chọn đọc ở pha chi tiết | thấp nếu đọc trong quét | Spike: đổi trên một issue thử của project cá nhân GHES, so mốc trước/sau |
| A5 | Issue chặn có thể ở **repo khác / board khác / không trên board nào** đang theo dõi; với GraphQL lồng, `state` của nó đi kèm luôn nên không cần gọi thêm. Issue chặn trong repo mà token không đọc được thì trả `null` | cao (ảnh hưởng mô hình) | Spike đếm: số blocker không trên board đang xem, số blocker `null` |
| A6 | Một issue chặn "đã đóng" theo **quy tắc close** của board (Status "完了" dù state còn OPEN) nên được tính là hết chặn; GitHub tự nó chỉ dùng state | cao (sai ngữ nghĩa = danh sách sai) | Hỏi user (Câu hỏi 3); spike đếm số issue OPEN nhưng Status thuộc danh sách close |
| A7 | Quan hệ cha/con **không phải** quan hệ chặn: con không bị cha chặn; cha còn con mở là "nhóm việc", không phải task làm được | cao (ngữ nghĩa) | Hỏi user (Câu hỏi 3) |
| A8 | "Chưa ai được assign" là tín hiệu đủ cho "chưa ai nhận"; nhóm không dùng cột Status "進行中" thay cho assign | thấp | Hỏi user khi dùng thử; spike đếm issue Status "đang làm" mà không assignee |
| A9 | (b) AI: một đoạn văn bản quy tắc theo project + body/comment tiếng Nhật đủ để AI rút phụ thuộc với độ chính xác dùng được; cần cả body nên issue chỉ có mốc phải được tải nội dung trước | cao | Spike offline sau khi có A2: admin viết quy tắc cho một project, gán nhãn tay 30 issue, chạy một lần, đo đúng/sót |
| A10 | Chi phí AI chấp nhận được khi chỉ chạy lại issue đổi (hash nội dung + phiên bản quy tắc), như cache dịch theo `glossaryVersion` (003) | cao (chi phí, tốc độ) | Đo token/issue trên mẫu A9; ước lượng một lần chạy toàn board ~286 issue trước khi bật |
| A11 | Đồ thị phụ thuộc của một board nhỏ và nông (vài chục cạnh), nên danh sách + cây đọc được, chưa cần đồ thị | thấp | Spike đếm số cạnh, độ sâu lớn nhất, số vòng (nếu có) |

### 6.3 Cần kiểm chứng (gom thành spike M0 của epic, một lệnh in số)

1. Trường GraphQL có trên GHES 3.20.12: sub-issue (cha, con, tóm tắt), dependencies (bị chặn bởi, đang chặn, tóm tắt). Tài liệu công khai chỉ chắc chắn tới mức F8–F10.
2. Dữ liệu thật trên từng board đang theo dõi: số issue có cha / con / blocked-by / assignee; số blocker ngoài board, ngoài repo, `null`; số issue OPEN mà Status thuộc danh sách close; số cạnh, độ sâu, số vòng.
3. `scanMs` trước/sau khi thêm trường (ngưỡng 2 ×).
4. (Chỉ khi cần) gán assignee / thêm phụ thuộc có đẩy `Issue.updatedAt` không.
5. Giới hạn: 50 mỗi loại quan hệ (F9) có áp cho GHES không; sub-issue tối đa bao nhiêu con mỗi cha (chưa có nguồn, không ghi số).

Lệnh này mở rộng được từ `github-check` (đã có mẫu "chỉ in mã và số đếm", không ghi DB, không gọi Claude) và không đụng cấu trúc thư mục 028b.

## 7. Phản biện

1. **Làm cơ học trước, AI sau: đồng ý, và nên đi xa hơn: chưa cam kết AI cho tới khi có số đo.** Cách (a) rẻ, quyết định được, kiểm được 100 % bằng đối chiếu GitHub, không cần platform. Cách (b) phụ thuộc 028b → 034 → 029 → 035 (đường găng dài nhất của platform), tốn token, kết quả không chắc chắn, phải có UI sửa tay và quản lý phiên bản quy tắc. Nếu spike (A2) cho thấy các project không dùng sub-issue/blocked-by mà viết phụ thuộc bằng chữ, thì giá trị thật **nằm ở (b)**, và mốc cơ học chỉ còn là "chưa assign" — khi đó nên nói thẳng với user trước khi đầu tư.
2. **Có hướng đơn giản hơn (b) không:** nếu quy tắc của project là mẫu cố định (vd. dòng 「前提: #123」 trong body, hoặc một field văn bản/label trên board), thì một **quy tắc mẫu (regex/từ khoá) theo project** đọc được mà không cần AI, chạy ngay trong `PollCycle`, kết quả chắc chắn. "Dạy AI" chỉ đáng khi cách viết thực sự tự do. Đây là phương án nên có ở bước `options`.
3. **(b) không nhất thiết phải chờ LiteLLM:** translator đã có `claude -p` của admin chạy nền (platform GATE 0 giữ nguyên). Nhưng dùng nó sẽ tranh chỗ với hàng đợi dịch (≈ 47 lần/giờ) và phải tách khỏi `core-translate` (package dùng chung). Đưa vào `options` như một biến thể, không chọn ở đây.
4. **Sub-issue ≠ phụ thuộc.** User nêu "dựa vào sub-issue". Cha/con là phân rã việc, không phải "phải xong A mới làm được B". Nếu coi con bị cha chặn thì không con nào làm được; nếu coi cha bị con chặn thì đúng là cha chưa làm được, nhưng cha thường không phải task để nhận. Đề xuất: cha còn con mở không vào danh sách "làm được" (là nhóm), con không bị cha chặn; "blocked by" mới là quan hệ chặn. Cần user chốt (Câu hỏi 3).
5. **"Đã đóng" của issue chặn:** quy tắc close của 005b/013a là **theo board**. Issue chặn trên board đang xem → dùng **đóng trên board** (khớp Backlog, khớp thói quen kéo sang cột "完了" trước khi close). Issue chặn ngoài board → không có `CloseRule`, chỉ dùng `state`. Hệ quả: một issue có thể "làm được" trên board này mà "bị chặn" trên board khác — chấp nhận được vì tiền đề là xem một project. Nếu chọn "chỉ state như GitHub" thì đơn giản hơn nhưng sẽ báo chặn sai khi nhóm chưa close issue đã xong.
6. **048 và tiền đề "một project":** 048 ghi "chọn tập **n** project"; user nói "chỉ xem **một** project cho tới khi bấm đổi". Hai ý này khác nhau. "Làm được" và phụ thuộc chỉ có nghĩa rõ trên **một** board (quy tắc close và trạng thái "trên board" là theo board). Ba hướng: (i) đổi 048 thành "project đang xem" (một), Inbox có thêm lựa chọn "Tất cả"; (ii) giữ 048 là n, màn phụ thuộc tự chọn một board trong phạm vi; (iii) epic **không chờ 048**: đặt "Làm được" thành bộ lọc trên Backlog (đã là một board, `?project=<seq>`), 048 làm sau vẫn khớp. Khuyến nghị (iii) cho epic, và đề xuất user xem lại 048 theo (i) — **không tự sửa 048**; đây là đề xuất để orchestrator đưa lên user (Câu hỏi 2).
7. **Sơ đồ nào vừa đủ:** đồ thị đầy đủ (DAG cả project) cần thư viện layout mới, khó a11y (bàn phím, trình đọc màn hình), title Nhật/Việt dài làm đồ thị rối, và render title không tin cậy trong SVG/thư viện như Mermaid phải xét lại ADR-0014 (markdown an toàn, CSP). Danh sách "làm được" + cây "Phụ thuộc" trên trang issue/panel (027) trả lời đúng câu hỏi "làm gì bây giờ" và "vì sao issue này chưa làm được" với component sẵn có. Khuyến nghị: đồ thị để Giai đoạn 2, chỉ làm nếu dùng thật cho thấy cần (Câu hỏi 4).
8. **Thứ tự với roadmap đang có:** roadmap ưu tiên 049 → 051 → 048 → 050 rồi platform 028a → 028b. Story tính năng của epic viết code Tracking mới (port, migration, query); làm trước 028b thì 028b phải dời thêm. Spike M0 (chỉ một lệnh kiểm) thì làm ngay được. Câu hỏi 5.
9. **Quyền và rò rỉ (khi có member):** khối "Phụ thuộc" và danh sách "bị chặn bởi" có thể lộ title của issue ở board member không được cấp. Phải theo luật 031: issue ngoài phạm vi chỉ hiện dạng ẩn danh. Không chặn MVP (chưa có member) nhưng read model nên mang thông tin "nằm trên board nào" ngay từ đầu.
10. **Có nên không làm?** GitHub Projects v2 đã có field "Parent issue", "Sub-issues progress" và biểu tượng "Blocked" trên giao diện web (biết chung từ tài liệu sub-issues/dependencies; cần kiểm trên GHES 3.20). Một view lọc trên chính GitHub (`no:assignee`, `is:open`, …) có thể đã gần đủ cho cách (a). Giá trị riêng của translator là: **tiếng Việt**, gộp mọi board trong một chỗ, tính "đã đóng" theo quy tắc close, và (b). Nếu user chỉ cần (a) cho một board, nên thử view GitHub trước một ngày rồi mới quyết.

## 8. Đề xuất thuật ngữ (chưa thêm vào `ubiquitous-language.md`)

| Thuật ngữ đề xuất | Code gợi ý | Ghi chú |
|---|---|---|
| Phụ thuộc | `IssueDependency { blockedIssueId, blockingIssueId, source }` | Một cạnh "A bị B chặn" |
| Nguồn phụ thuộc | `source = github_blocked_by \| ai \| manual` | Sub-issue là quan hệ riêng (cha/con), không phải nguồn của cạnh chặn |
| Quan hệ cha/con | `parentIssueId` | Từ sub-issue của GitHub |
| Bị chặn | `blocked` | Có ít nhất một issue chặn chưa đóng (đóng trên board đang xem, hoặc state nếu ngoài board) |
| Issue làm được | `ReadyIssue` / `isReady` | Mở trên board đang xem ∧ không assignee ∧ không bị chặn (∧ không phải cha còn con mở — chờ Câu hỏi 3) |
| Quy tắc phụ thuộc | `DependencyRules` (theo project, có `version`) | Văn bản admin "dạy AI"; giống glossary riêng project (002) |
| Mức tin cậy | `confidence` | Chỉ cho `source = ai` |

Context: phụ thuộc cơ học là dữ liệu GitHub → Tracking (qua ACL `GitHubGateway`). Phụ thuộc do AI rút ra và quy tắc phụ thuộc có thể là một context mới (vd. "Planning") để không phình Tracking; quyết ở `options`/ADR.

## 9. Câu hỏi mở (câu chặn quyết định trước)

1. **(Chặn hướng đi) Các project Nhật hôm nay ghi "phải xong A mới làm B" bằng cách nào?** Sub-issue, "blocked by" của GitHub, chữ trong body/comment (vd. kiểu 「#12 完了後」), field tuỳ chỉnh trên board, label, hay không ghi gì? Và ai chọn task (admin chia hay mỗi người tự nhận)? Cho ví dụ dạng chung, không cần dữ liệu thật. *Khuyến nghị:* trả lời định tính ngay, phần định lượng để spike M0 đếm trên board thật trước khi chọn phương án. Câu này quyết định AI có cần hay không.
2. **(Chặn) Phạm vi xem: một project hay n?** 048 đang ghi "chọn tập n project", tiền đề của bạn là "chỉ xem một project tới khi bấm đổi". *Khuyến nghị:* epic này không chờ 048, đặt "Làm được" thành bộ lọc trên Backlog (đã là một board); đồng thời cân nhắc đổi 048 thành "project đang xem" một project (Inbox thêm "Tất cả") — orchestrator đưa lên như đề xuất sửa 048, không phải quyết định trong epic này.
3. **(Chặn ngữ nghĩa) "Bị chặn" và "đã đóng" tính thế nào?** (a) Issue chặn kéo sang cột đóng (vd. "完了") nhưng chưa close: hết chặn chưa? (b) Issue cha còn sub-issue mở: có vào danh sách "làm được" không? *Khuyến nghị:* (a) dùng **đóng trên board đang xem** nếu issue chặn nằm trên board đó, ngoài board thì chỉ `state`; (b) cha còn con mở không tính "làm được", con không bị cha chặn.
4. **Sơ đồ phụ thuộc cần tới mức nào?** *Khuyến nghị:* MVP của epic = danh sách "làm được" + khối "Phụ thuộc" dạng cây trên trang issue/panel (cha, con, bị chặn bởi, đang chặn); đồ thị đầy đủ cả project để sau, chỉ làm khi dùng thật thấy thiếu.
5. **Thứ tự so với platform:** mốc cơ học làm trước hay sau 028b (dời code backend)? *Khuyến nghị:* spike M0 làm ngay (chỉ là lệnh kiểm, không đụng cấu trúc); story tính năng làm **sau 028b** để không dời code hai lần, trừ khi bạn cần "làm được" sớm hơn platform — khi đó chấp nhận 028b dời thêm phần này.
6. **AI (cách b): chạy bằng gì, ai dạy, ngưỡng nào là đủ dùng?** *Khuyến nghị:* chưa cam kết cho tới khi có kết quả Câu hỏi 1 + spike; nếu làm: chỉ admin viết quy tắc (có phiên bản, đổi quy tắc thì chạy lại có kiểm soát), chạy qua AI core LiteLLM bằng key của admin (035) thay vì `claude -p` để không tranh hàng đợi dịch, chỉ chạy issue đổi, mọi phụ thuộc AI có mức tin cậy + đoạn trích làm căn cứ và sửa tay được; ngưỡng chất lượng do bạn đặt trên mẫu gán nhãn (vd. đúng ≥ 90 %).

Số story khi lập lộ trình: bắt đầu từ **053** (048–052 đã dùng, 036–047 của prompt-coach).
