# Epic: Xem sub-issue và pin issue song song (issue-split-view)

Trạng thái: approved (GATE 2+3 gộp, 2026-12-08; bỏ phụ thuộc 053 → 032 ngày 2026-12-08)
Ngày: 2026-12-08 (tạo 2026-12-07 với slug `issue-dependencies`)
Loại: epic nhỏ trong tool GH Issue Translator đã có (không phải tool mới)

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-07 | Bước 0: (1) "Project" = các board GitHub Projects v2 đang theo dõi trong translator (Dự án theo dõi, `TrackedProject`). Tiền đề user nêu: có một story để khi xem thì chỉ xem **một project** cho tới khi bấm đổi (hiện xem tất cả). (2) Hai cách xác định phụ thuộc: (a) **cơ học**: sub-issue và có thể "blocked by" của GitHub; (b) **bằng AI**: user/admin **dạy AI cách đọc** quy tắc phụ thuộc riêng của từng project (giống glossary theo project); (b) cần AI core của platform (034/035, LiteLLM, virtual key). (3) "Làm được" = **không bị issue nào còn mở chặn** và **chưa ai được assign** | user |
| 2026-12-08 | GATE 1 — đổi phạm vi: **bỏ** "task làm được", blocked-by, sơ đồ phụ thuộc, dạy AI đọc phụ thuộc ("phần issue block này không cần làm"). **Phạm vi mới:** (1) task có sub-issue; khi xem task thì thấy danh sách sub-issue, bấm một sub-issue thì nó hiện **song song với issue cha**; (2) **pin issue đang xem**: mở issue khác (kể cả không phải con) thì hiện song song với issue đã pin; cần cách mở thêm issue khác khi đang ở popup (panel 027); (3) **chỉ pin 1 issue**. Đổi slug `issue-dependencies` → `issue-split-view`; phần đã bỏ giữ ở mục "Đã bỏ" | user |
| 2026-12-08 | GATE 1 (bổ sung): (1) **Hai popup song song, mỗi issue một popup riêng**, tổng bề rộng gấp đôi một popup hiện tại; không nhét hai issue vào popup cũ; mỗi popup giữ bố cục của nó (Việt \| Nhật). Màn hẹp vẫn nêu thành câu hỏi, không đổi hướng. (2) Lối mở issue khác khi đang ở popup: **danh sách sub-issue ngay trong popup** là lối chính trong phạm vi; link `#123`, ô tìm, URL để sau (trừ khi pin cần một lối mở issue không phải sub-issue → câu hỏi có khuyến nghị) | user |
| 2026-12-08 | GATE 2+3 (phỏng vấn user): (1) **Pin chỉ giữ trong lúc ở trang hiện tại** — chuyển trang (Inbox ↔ Backlog…) hoặc F5 là mất pin → pin là trạng thái trong bộ nhớ của trang, **không** lưu `localStorage` (thay khuyến nghị cũ); analyst chốt F5 khi URL đang có hai popup thì mở lại hai popup nhưng không còn pin, hay chỉ mở popup đang xem. (2) Mở sub-issue **không** tự pin cha, cha là neo tạm; đang pin A mà bấm con của B thì A giữ, con thay B. (3) Mở issue không phải con khi đang pin: Esc đóng popup → bấm dòng trong danh sách (không thêm lối mới). (4) Màn hẹp: chia đều + container query, < ~900px gập popup neo thành thanh; designer chốt ngưỡng. (5) Sub-issue ngoài board: chỉ thẻ + link GitHub. (6) **Thứ tự: cả epic (kể cả spike 053) làm sau platform M2** (sau 032), 054 trên cấu trúc thư mục mới nên không phải dời code | user |
| 2026-12-08 | Replan platform (GATE 4): **bỏ phụ thuộc 053 → 032** — thay ý (6) của GATE 2+3; epic không còn chờ platform M2. 028b đã xong nên 054 viết trên cấu trúc thư mục mới. Che sub-issue ngoài phạm vi khi có member vẫn theo luật 031 | user |

## 1. Vấn đề

| # | Đau ở đâu | Của ai | Hiện xoay xở thế nào |
|---|---|---|---|
| V1 | Task lớn được chia thành sub-issue trên GitHub, nhưng trang issue/panel của translator không hiện sub-issue. Muốn biết task gồm những gì phải mở GitHub (tiếng Nhật) | Người đọc issue (admin; member sau 031) | Mở GitHub, đọc mục Sub-issues, rồi tìm từng issue lại trong translator |
| V2 | Đọc sub-issue thì mất ngữ cảnh issue cha (yêu cầu chung, định nghĩa xong việc nằm ở cha). Hôm nay mỗi lần chỉ xem được **một** issue (trang đầy đủ hoặc panel 027) | Như trên | Mở hai tab trình duyệt, hoặc đi lại bằng Back |
| V3 | Cần đối chiếu một issue "mốc" (spec, issue tổng hợp, issue đang làm) với nhiều issue khác lần lượt, kể cả không phải con của nó | Như trên | Như trên |
| V4 | Đang ở panel thì không mở được issue khác: panel là modal (027 Câu 1), bấm ra ngoài là đóng; `#123` trong body không thành link (ADR-0014 dòng 34); URL issue GHES trong body mở GitHub ở tab mới | Như trên | Đóng panel, tìm lại trong danh sách |

Dữ kiện từ repo:
- Trang issue có hai cột Việt | Nhật hoặc "Chỉ tiếng Việt", lưu chung mọi issue ở `localStorage` `issuePage.viewMode` (spec 008, dòng 470–471). Ở chế độ Chỉ tiếng Việt, cột Việt rộng tối đa `--measure-wide` 120ch (026).
- Panel 027 (done, ADR-0025 Proposed): modal, `role="dialog"`, phần sau `inert`, rộng `min(--panel-max 1120px, 100% − sidebar − peek 160px)`, ở cửa sổ 1280px còn khoảng 880px; dưới 900px thì rộng 100%. URL được che bằng route masking `/issues/:id`, F5 ra trang đầy đủ (`unmaskOnReload`), Esc/Back đóng, j/k đổi issue bằng `replace`. Ruột `IssueReader` dùng chung cho trang đầy đủ và panel, có container query (spec 027 mục UI, Kế hoạch bước 1–2).
- Hôm nay lần quét board và lần lấy chi tiết **không lấy sub-issue/cha** (`gh-cli-gateway.ts:27-44, 59-80`).
- `LoadIssueOnDemand` (011/023, ADR-0018/0022) chỉ tải được issue **có trên board** (theo URL hoặc theo node id). Issue chỉ có mốc thì nút "Tải nội dung" trên Backlog tải được.

## 2. Người dùng

- **Admin** (user): người dùng duy nhất cho tới khi platform 031/032 xong. Được bấm "Tải nội dung" và "Dịch ngay" cho sub-issue chưa có nội dung hoặc bản dịch.
- **Member** (sau 031): chỉ xem, chỉ board được cấp. Xem sub-issue, chia đôi và pin là thao tác đọc, member dùng được (pin lưu theo trình duyệt). Sub-issue nằm ngoài các board được cấp: theo luật 031 "ngoài phạm vi = không tồn tại" thì không lộ title, chỉ hiện "1 sub-issue ngoài phạm vi của bạn". Member không tải nội dung, không dịch.

## 3. Mục tiêu đo được

- Từ issue cha, xem được nội dung tiếng Việt của một sub-issue bên cạnh cha trong **1 lần bấm**, không mở GitHub, không mất bộ lọc / cuộn / ô tìm của danh sách phía sau (giữ cam kết của 027).
- Danh sách sub-issue trong translator khớp GitHub: trên mẫu 10 issue cha, số con, số thứ tự và trạng thái mở/đóng trùng mục Sub-issues trên GitHub, cho phép trễ **≤ 1 chu kỳ poll**.
- Pin A, rồi lần lượt mở 5 issue khác (bấm sub-issue trong popup, đóng popup rồi bấm dòng khác trong danh sách, j/k): A luôn ở nguyên popup của nó, không phải pin lại.
- Màn đủ rộng (≥ khoảng 1920px, designer chốt), hai popup cạnh nhau, mỗi popup giữ Việt | Nhật hai cột; ở màn hẹp hơn không có thanh cuộn ngang (xem Câu hỏi 4).
- Không re-lock e2e đã khoá nào (027, 008, 026, 011, 023) cho phần xem đơn: mọi hành vi mới chỉ xuất hiện khi đang chia đôi hoặc đang có pin.
- Dùng thật: user báo không còn mở GitHub chỉ để xem sub-issue (tự báo sau vài ngày).

## 4. Phạm vi

| Hạng mục | Trong epic | Để sau (Giai đoạn 2) | Ngoài phạm vi |
|---|---|---|---|
| Dữ liệu | Quan hệ cha → con của GitHub sub-issue (con theo thứ tự GitHub, số con, đã đóng bao nhiêu), lưu trong DB, làm mới theo poll | Cây nhiều tầng (cháu) hiện lồng; tiến độ x/y trên dòng Inbox/Backlog | Tạo, sửa, sắp xếp sub-issue lên GitHub |
| Hiển thị con | Danh sách sub-issue **ngay trong popup** (và trang đầy đủ): số, title (Việt nếu có, không thì Nhật), mở/đóng, nhãn "chưa tải nội dung" / "ngoài board"; link "Issue cha" ở issue con. Đây là lối mở issue khác chính khi đang ở popup | Lọc con mở/đóng trong khối | |
| Hai popup song song | Bấm một con → **popup thứ hai** cạnh popup cha, mỗi popup riêng, giữ bố cục Việt \| Nhật của nó, tổng bề rộng gấp đôi một popup; màn hẹp xử lý theo Câu hỏi 4 | Kéo đổi tỉ lệ; ba popup trở lên | Nhét hai issue vào một popup |
| Pin | Pin **một** issue; issue được mở sau đó (sub-issue, dòng danh sách sau khi đóng popup, j/k) hiện ở popup thứ hai cạnh popup đã pin; bỏ pin; thay pin | | Pin nhiều issue; đồng bộ pin giữa các máy |
| Lối mở issue khác (không phải sub-issue) | Không thêm lối mới trong popup; pin dùng lối sẵn có (Câu hỏi 3) | Nút "Mở issue khác" (tìm `#số` / title, dán URL, có thể gộp 025); autolink `#123` / URL issue GHES trong body (đụng ADR-0014) | Panel không modal (bấm dòng phía sau khi popup đang mở) |
| Sub-issue ngoài board / ngoài repo | Hiện thẻ (repo#số, title Nhật, trạng thái) và link GitHub | Tải nội dung + dịch issue ngoài board (mở rộng ADR-0018) | |
| Đã bỏ (GATE 1) | – | – | "Task làm được", blocked-by, sơ đồ phụ thuộc, AI đọc phụ thuộc (xem mục "Đã bỏ") |

## 5. Ràng buộc

- **GHES 3.20.12, gh 2.94.0** (`docs/spikes/projects-v2-polling.md:10, 42`); chỉ kiểm được bằng lệnh in mã và số đếm. Sửa port `GitHubGateway` kéo theo sửa contract test, `FakeGitHub`, `fake-gh.mjs` (ADR-0010).
- **E2E đã khoá:** 027 (panel, Esc/Back, j/k, F5), 008 (`issue-page` + `data-view-mode` trên `<main>`, AC-25…32), 026, 011 AC-15/20/21 và 023 AC-11 (title `h1` trong panel). Trong DOM chỉ được có **một** `issue-page` khi xem đơn. Khi chia đôi sẽ có hai ruột `IssueReader`, nên test mới phải khoanh locator theo từng bên; giữ testid cũ nguyên vẹn cho xem đơn.
- **Platform 028b** dời code backend translator. Chỉ story dữ liệu (054) đụng backend; phần còn lại là web. Tránh làm 054 đúng lúc đang chạy 028b.
- **Markdown không tin cậy (ADR-0014):** chưa autolink `#123`; đổi hành vi link là đổi một ADR an ninh, nên để sau.

## 6. Dữ kiện / Giả định / Cần kiểm chứng

### 6.1 Dữ kiện

| # | Dữ kiện | Nguồn |
|---|---|---|
| F1 | Lần quét và lần lấy chi tiết hôm nay không lấy cha/con | `gh-cli-gateway.ts:27-44, 59-80` |
| F2 | Sub-issues có trong thông báo GA của GHES 3.18 | [GHES 3.18 GA](https://github.blog/changelog/2025-10-14-github-enterprise-server-3-18-is-now-generally-available) |
| F3 | GitHub lưu quan hệ cha/con trong MySQL để hỗ trợ được GHES, và mở qua GraphQL | [Introducing sub-issues](https://github.blog/engineering/architecture-optimization/introducing-sub-issues-enhancing-issue-management-on-github/) |
| F4 | `LoadIssueOnDemand` chỉ cho issue có trên board | ADR-0018, ADR-0022 mục 3 |
| F5 | Panel modal, masking, `unmaskOnReload`, j/k `replace`, Esc/Back đóng | spec 027, ADR-0025 |
| F6 | Chế độ hiển thị lưu chung mọi issue (`issuePage.viewMode`) | spec 008 dòng 471 |
| F7 | `#123` không được autolink; link ngoài mở tab mới | ADR-0014 dòng 26, 34 |

Tên trường GraphQL (`subIssues`, `parent`, `subIssuesSummary`) trên GHES 3.20 **chưa xác nhận**: phiên trước không truy cập được `docs.github.com`.

### 6.2 Giả định

| # | Giả định | Rủi ro | Cách kiểm |
|---|---|---|---|
| A1 | GHES 3.20.12 có `Issue.subIssues`, `Issue.parent`, `Issue.subIssuesSummary` qua GraphQL và admin GHES không tắt tính năng | **cao** | Spike 053: introspection `__type(name: "Issue")`, query thử trên một issue cha, in có/không |
| A2 | Các project thật dùng sub-issue (user nói "task sẽ có sub-issue") | thấp (lời user) | Spike 053 đếm số issue có con / có cha trên từng board |
| A3 | Thêm/bỏ một sub-issue **có đẩy** `Issue.updatedAt` của cha. Nếu không, lấy con ở pha chi tiết sẽ cũ, phải đọc `parent { id }` trong lần quét (như Status) | **cao** (quyết định chỗ đọc) | Spike 053 trên project cá nhân GHES: thêm con, so mốc cha trước/sau |
| A4 | Thêm `parent { id }` (và `subIssuesSummary { total completed }`) vào query quét giữ `scanMs` ≤ 2 × hiện tại (ngưỡng ADR-0022) | thấp | Spike 053 đo `scanMs` trước/sau |
| A5 | Con có thể ở repo khác hoặc ngoài board. Snapshot của cha mang đủ repo/số/title/state của con, không cần gọi thêm. Con ở repo không đọc được thì trả `null` | cao (mô hình) | Spike 053 đếm con ngoài board, ngoài repo, `null` |
| A6 | Số con mỗi cha nhỏ (dưới 50), không cần phân trang trong UI | thấp | Spike 053: max số con |
| A7 | Hai popup, mỗi popup Việt \| Nhật, đọc được trên laptop 1280–1600px khi chia đều và xếp dọc theo container query | trung bình | Canvas của designer ở 1280 / 1440 / 1920 |

### 6.3 Cần kiểm chứng (spike 053, một lệnh in số, mở rộng `github-check`)

Có trường hay không (A1); số issue có con / có cha, max số con, con ngoài board / ngoài repo / `null` (A2, A5, A6); mốc cha có đổi khi thêm con không (A3, kiểm tay trên project cá nhân); `scanMs` trước/sau (A4).

## 7. Phản biện

1. **Cỡ: đây không phải epic lớn.** Một nguồn dữ liệu mới (sub-issue) và hai thay đổi UI trên popup 027 đã có. Mỗi quyết định chính chỉ còn một hướng hợp lý (user đã chốt hai popup và lối mở bằng sub-issue), nên mục 8 gộp luôn phương án và lộ trình ngắn: 1 spike + 3 story, cộng phần để sau.
2. **Mô hình chung cho "con" và "pin":** hai popup = **popup neo** (trái) và **popup đang xem** (phải). Popup neo là issue đã pin nếu có, không thì là cha (neo tạm) khi mở từ danh sách sub-issue. Pin chỉ khác ở chỗ popup neo được **giữ lại**. Cả hai tính năng dùng chung một layout, một URL, một quy tắc Esc/Back, nên story pin rất nhỏ sau khi đã có hai popup.
   - Mở con khi chưa pin: **không** ngầm pin cha. Đóng popup đang xem, j/k, hoặc mở dòng khác từ danh sách thì về một popup. Muốn giữ cha thì bấm Pin.
   - Đã pin A, đang xem B, bấm con C trong popup B: A giữ nguyên, C thay B ở popup đang xem (pin thắng), Back về B. Muốn đối chiếu B với C thì "Pin B" (thay pin, chỉ một).
   - Bấm con trong popup neo: con mở ở popup đang xem. Bấm con trong popup đang xem khi chưa pin: đi sâu xuống (popup neo thành issue vừa xem, con ở popup đang xem). Quy tắc chi tiết để analyst chốt.
3. **URL, F5, deep link:** trạng thái hai popup phải nằm ở URL để F5 / Back đúng, ví dụ `/issues/<đang xem>?side=<neo>` (tên tham số để analyst chốt, đi cùng route masking ADR-0025). ~~Pin lưu ở `localStorage`~~ → user chốt 2026-12-08: pin chỉ sống trong trang hiện tại, chuyển trang hoặc F5 là mất. Đây chính là thứ làm "mở issue khác thì hiện song song với issue đã pin" hoạt động với danh sách. Toast/deep link: Câu hỏi 1.
4. **Bề rộng hai popup (user chốt: mỗi issue một popup, gấp đôi, giữ Việt | Nhật):** một popup hiện rộng `min(1120px, 100% − sidebar − 160px)`, khoảng 880px ở cửa sổ 1280px. Gấp đôi là khoảng 1760px cộng sidebar, nên chỉ vừa màn khoảng ≥ 1920px. Trên laptop 1280–1600px thì không đủ chỗ cho hai popup đầy đủ. Khuyến nghị (Câu hỏi 4), giữ đúng hướng "hai popup riêng":
   - Đủ rộng: mỗi popup rộng như hiện tại, đứng cạnh nhau, bỏ phần nhìn thấy danh sách (peek), vẫn có lớp phủ.
   - Không đủ: hai popup **chia đều** phần còn lại. Ruột mỗi popup đã có container query 559px (027) nên tự xếp Nhật dưới Việt khi hẹp. Bố cục của từng popup giữ nguyên, chỉ xếp dọc, không cuộn ngang.
   - Cửa sổ < 900px (popup đã rộng 100%): không đặt cạnh nhau; popup neo gập thành một thanh hẹp ở mép trái ("Đã pin: #12" / "Cha: #12"), bấm để đổi qua lại.
   - Ngưỡng cụ thể để designer chốt trên canvas (1280 / 1440 / 1920).
   - Chế độ Song song / Chỉ tiếng Việt vẫn dùng chung `issuePage.viewMode` (không có chế độ riêng cho popup thứ hai).
5. **Esc / Back / j/k khi có hai popup:** Esc đóng popup đang xem trước (về một popup), Esc lần nữa đóng popup còn lại. Mỗi lần mở con hay mở issue cạnh pin là một mục lịch sử, nên Back lùi về trạng thái trước. j/k chỉ đổi **popup đang xem** theo thứ tự danh sách phía sau: pin giữ nguyên, neo tạm (cha) bị bỏ. Một popup thì hành vi 027 không đổi, nên không re-lock.
6. **Lối mở issue khác khi đang ở popup:** user chốt danh sách sub-issue trong popup là lối chính. Pin còn cần mở được issue **không phải con** (V3), mà popup là modal nên không bấm được dòng phía sau. Khi có hai popup thì danh sách cũng bị che gần hết. Khuyến nghị (Câu hỏi 3): **không thêm lối mới**, dùng lối sẵn có. Pin A, Esc đóng popup, danh sách hiện lại, bấm dòng khác thì mở hai popup A | dòng đó (pin còn trong `localStorage`); j/k trong popup đang xem đi tiếp theo danh sách mà vẫn giữ A. Không đổi modal của 027 (đổi thì phải re-lock AC-7/AC-22). Nếu dùng thật thấy thiếu: nút "Mở issue khác" (tìm `#số` / title + dán URL, gộp 025) hoặc autolink `#123` (đụng ADR-0014), cả hai để sau.
7. **Sub-issue chưa có nội dung:**
   - Con trên board nhưng chỉ có mốc: popup đang xem hiện trạng thái "Chưa tải nội dung" sẵn có (`issue-not-loaded`) kèm "Tải nội dung" (`LoadIssueOnDemand.load(issueId)`, 023), rồi "Dịch ngay" (011).
   - Con ngoài board hoặc ngoài repo: hôm nay không tải được (F4). MVP chỉ hiện thẻ và link GitHub; mở rộng ADR-0018 để sau.
8. **Chỗ đọc dữ liệu sub-issue** phụ thuộc A3. Khuyến nghị:
   - (i) lấy danh sách con (`subIssues`, đủ thẻ) ở **pha chi tiết** của cha, cộng `parent { id }` trong **lần quét**: con trên board được cập nhật mỗi chu kỳ dù mốc cha không đổi;
   - (ii) nếu A3 đúng thì chỉ cần pha chi tiết;
   - (iii) **không** gọi `gh` lúc mở trang (mỗi lần xem tốn một lần gọi, member 031 không được kích hoạt `gh`).

   Cha chỉ có mốc thì chưa có danh sách con, phải "Tải nội dung" cha trước. Analyst quyết lại sau spike, ghi ADR.
9. **Quan hệ với 048** ("một project đang xem"): yếu. Con có thể ở board khác, danh sách sub-issue hiện mọi con bất kể board. Epic không phụ thuộc 048. **Với 025:** không còn đụng trong phạm vi, vì hộp "Mở issue khác" đã dời ra để sau. **Với 027:** chỉ thêm hành vi khi có hai popup hoặc có pin; DOM/testid khi chỉ có một popup giữ nguyên.
10. **Có nên không làm?** GitHub web đã có sub-issue và side panel. Giá trị riêng ở đây là **tiếng Việt song song** và không rời translator. Đủ lý do, với điều kiện spike 053 xác nhận A1. Nếu A1 sai (GHES tắt sub-issue) thì chỉ còn pin + hai popup (055–056, lối vào là pin + danh sách), vẫn có giá trị cho V3.

## 8. Phương án và lộ trình ngắn

**Hướng duy nhất đề xuất:** dữ liệu trước nhưng mỏng, hai popup dùng chung cho con và pin. Hướng khác đã cân nhắc là làm pin + hai popup trước (không cần spike, giá trị tới sớm cho V3). Hướng đó hợp lệ nếu chưa chạy được spike trên máy công ty: 055 đổi phụ thuộc thành 027, lối vào là pin. Thứ tự dưới đây theo vấn đề user nêu đầu tiên (sub-issue).

### M0 — Spike sub-issue trên GHES 3.20

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 053 | Spike sub-issue: mở rộng `github-check` (cờ mới), không ghi DB, chỉ in mã và số: có trường `subIssues`/`parent`/`subIssuesSummary` không; số issue có con / có cha; max số con; con ngoài board / ngoài repo / `null`; `scanMs` khi thêm `parent { id }`. Bước tay trên project cá nhân: thêm một con, so `Issue.updatedAt` của cha. Ghi kết quả vào `docs/spikes/` | Tracking (CLI) | – | S | – (replan 2026-12-08: bỏ phụ thuộc platform M2) |

**Xong khi:** biết có trường hay không, chọn được (i)/(ii) ở Phản biện 8. Không có trường thì bỏ 054, 055 lấy pin làm lối vào.

### M1 — Sub-issue trong popup, mở cạnh cha (cổng dùng thật)

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 054 | Dữ liệu và danh sách sub-issue: port `GitHubGateway` thêm con (thẻ: repo, số, url, title, state, thứ tự) và cha của issue, `GhCliGateway` + fake + contract test; migration quan hệ cha/con (Tracking), làm mới theo kết quả spike; read model trang issue thêm danh sách con (title Việt nếu có, đóng/mở, "chưa tải nội dung", "ngoài board") và link "Issue cha"; hiện trong popup và trang đầy đủ (bấm con lúc này thay issue trong cùng popup; hai popup tới ở 055) | Tracking | có | M | 053 |
| 055 | Hai popup song song cha \| con: bấm con → popup thứ hai cạnh popup cha, mỗi popup giữ bố cục Việt \| Nhật, tổng gấp đôi một popup; bề rộng theo Phản biện 4 (đủ rộng / chia đều + container query / < 900px gập popup neo); trạng thái ở URL (F5, deep link, Back); Esc đóng popup đang xem trước; j/k đổi popup đang xem và bỏ neo tạm; con chỉ có mốc → "Tải nội dung" + "Dịch ngay" trong popup; trang đầy đủ: hai cột issue cạnh nhau theo cùng quy tắc; một popup giữ nguyên DOM/testid (không re-lock 027/008/026). Đường cắt nếu vượt M: tách 055b "cửa sổ < 900px (gập popup neo)" và "hai issue trên trang đầy đủ" | Tracking (UI) | có | M (cận trên) | 054, 027 |

**Xong khi (cổng dùng thật):** dùng vài ngày trên board thật, đọc con cạnh cha mà không mở GitHub; ghi lại chỗ vướng (bề rộng trên laptop, thứ tự Esc/Back) cho 056.

### M2 — Pin

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 056 | Pin một issue: nút "Pin" / "Bỏ pin" trên popup và trang issue; pin là trạng thái của trang hiện tại (không lưu `localStorage`): chuyển trang hoặc F5 là mất pin (user, 2026-12-08); khi có pin, mọi lần mở issue khác (sub-issue, dòng danh sách sau khi đóng popup, j/k) mở popup đang xem cạnh popup đã pin; pin issue khác thì thay pin; issue đã pin không còn đọc được (không tồn tại / ngoài phạm vi) thì tự bỏ pin; dòng đang pin có dấu hiệu trong danh sách. Lối mở không phải sub-issue theo Câu hỏi 3 | Tracking (UI) | có | S | 055 |

**Xong khi:** pin A rồi đọc lần lượt nhiều issue (sub-issue, danh sách, j/k) mà A luôn ở popup của nó.

### Để sau (chưa cam kết, chưa đánh số)

| Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|
| Nút "Mở issue khác" trong popup: tìm `#số` / title (010) + dán URL (011); có thể gộp 025 (đụng 11 chỗ `open-issue-url` đã khoá) | Tracking (UI) | có | M | 055 |
| Autolink `#123` / `owner/repo#123` và URL issue GHES trong body/comment: issue có trong DB → mở trong app (cạnh pin nếu có); sửa ADR-0014 | Tracking (UI) | có | S–M | 055 |
| Tải nội dung và dịch sub-issue ngoài board (mở rộng ADR-0018) | Tracking | có | M | 054 |

### Đường găng

```
053 ─▶ 054 ─▶ 055 ══▶ [M1: con cạnh cha, dùng thật] ─▶ 056 ══▶ [M2: pin]
```

Nếu 053 bác bỏ A1: 027 ─▶ 055 (lối vào = pin) ─▶ 056 gộp vào 055.

### Nghiệm thu epic (máy thật)

- [ ] Issue cha thật trên GHES: danh sách sub-issue trong popup khớp GitHub (số, thứ tự, đóng/mở)
- [ ] Bấm con → popup thứ hai cạnh popup cha, mỗi popup Việt | Nhật; F5 giữ trạng thái; Back/Esc đúng thứ tự
- [ ] Trên laptop (cửa sổ 1280–1600px): hai popup đọc được, không cuộn ngang
- [ ] Con chỉ có mốc: tải nội dung và dịch được từ popup
- [ ] Pin A, mở 5 issue khác (sub-issue, danh sách, j/k): A không mất
- [ ] Một popup không đổi: e2e 027/008/026/011/023 xanh, không re-lock

### Đường cắt / Không nên cắt

| Có thể dời | Lý do giữ được |
|---|---|
| Cửa sổ < 900px gập popup neo (055b) | Dưới 900px chỉ mở một popup, có link "Issue cha" để quay lại |
| Hai issue trên trang đầy đủ (055b) | Popup là lối đọc chính từ danh sách; trang đầy đủ (toast, deep link) vẫn đọc một issue |

**Không nên cắt:** một popup giữ nguyên DOM/testid (nếu không sẽ kéo re-lock hàng loạt e2e đã khoá); trạng thái hai popup nằm ở URL (F5/Back của 027 dựa vào đó); che sub-issue ngoài phạm vi khi có member (031).

### ADR cần viết (không viết ở đây)

1. Nguồn dữ liệu sub-issue: đọc ở pha quét hay pha chi tiết, lưu quan hệ cha/con, con ngoài board (054; bổ sung ADR-0010/0022).
2. Hai popup và pin: tham số URL cùng route masking của ADR-0025, bề rộng/gập theo cửa sổ, pin là trạng thái trang (không lưu bền), Esc/Back/j/k khi có hai popup (055/056; bổ sung ADR-0025).

Số story: 053–056 (đã kiểm: 048–052 đã dùng, 036–047 của prompt-coach; số lớn nhất trong `docs/features/` là 027). Phần để sau lấy số khi được kéo vào. Chưa có tốc độ đo được cho epic này.

### Đề xuất thuật ngữ (chưa thêm vào `ubiquitous-language.md`)

| Thuật ngữ | Code gợi ý | Ghi chú |
|---|---|---|
| Sub-issue / Issue cha | `subIssues`, `parentIssueId` | Theo GitHub; con có thể ngoài board / ngoài repo |
| Hai popup song song | `IssuePanelPair` (gợi ý) | Popup neo + popup đang xem, mỗi popup là một `IssuePanel` của 027 |
| Popup neo / Popup đang xem | `anchor` / `current` | Popup neo = issue đã pin, hoặc cha (neo tạm) |
| Issue đã pin | `pinnedIssueId` | Tối đa một, theo trình duyệt |

## 9. Câu hỏi mở (câu chặn trước, tối đa 5)

1. **(Chặn 056) Pin giữ tới đâu?** *Khuyến nghị:* giữ tới khi bấm "Bỏ pin" hoặc pin issue khác, qua lúc đóng popup, đổi trang và F5 (lưu theo trình duyệt). Toast và deep link vẫn mở trang đầy đủ một issue, kèm nút "Mở cạnh issue đã pin", để link không bất ngờ thành hai issue.
2. **(Chặn 055) Mở sub-issue có tự pin cha không?** *Khuyến nghị:* không. Cha là neo tạm: đóng popup con hoặc j/k thì về một popup; muốn giữ cha thì bấm Pin. Đã pin A mà bấm con của B: A giữ nguyên, con thay B (pin thắng, chỉ một pin).
3. **(Chặn 056) Pin cần lối mở issue không phải sub-issue: dùng gì?** *Khuyến nghị:* không thêm lối mới trong popup. Pin A, Esc đóng popup, bấm dòng khác trong danh sách thì mở hai popup A | dòng đó; j/k trong popup đang xem đi tiếp theo danh sách mà vẫn giữ A. Giữ popup modal (không bấm dòng phía sau khi đang mở, vì hai popup cũng che gần hết danh sách). Nút "Mở issue khác" (tìm / URL, gộp 025) và autolink `#123` để sau, chỉ làm khi dùng thật thấy thiếu.
4. **Màn không đủ chỗ cho hai popup đầy đủ (laptop 1280–1600px)?** *Khuyến nghị:* đủ rộng (khoảng ≥ 1920px) thì mỗi popup rộng như hiện tại; hẹp hơn thì hai popup chia đều phần còn lại, mỗi popup tự xếp Nhật dưới Việt theo container query đã có (vẫn là bố cục của nó, không cuộn ngang); cửa sổ < 900px thì không đặt cạnh nhau, popup neo gập thành thanh "Đã pin / Cha: #12" để đổi qua lại. Ngưỡng do designer chốt trên canvas.
5. **Sub-issue ngoài board / ngoài repo, và thứ tự so với platform?** *Khuyến nghị:* MVP chỉ hiện thẻ + link GitHub, chưa tải/dịch (để sau). Spike 053 làm ngay; 054 (đụng backend) xếp trước hoặc sau 028b, miễn không chạy cùng lúc; 055–056 chỉ là web. Vị trí so với 049 → 051 → 048 → 050 do bạn chọn.

---

## Đã bỏ (GATE 1, 2026-12-08)

**Lý do:** user không cần ("phần issue block này không cần làm"). Bỏ: "task làm được" (không bị chặn + chưa assign), blocked-by / issue dependencies, sơ đồ phụ thuộc, dạy AI đọc quy tắc phụ thuộc theo project. Còn dùng lại từ bản trước: dữ kiện về scan/gateway, GHES 3.20.12, sub-issue có trong GHES 3.18, ý tưởng spike bằng lệnh in số mở rộng `github-check`. Không còn hiệu lực: các câu hỏi mở và khuyến nghị của bản dưới (kể cả đề xuất về 048, giờ chỉ còn là tham khảo).

Nguồn web của bản trước (không còn dùng cho phạm vi mới): [Dependencies on issues (2025-08-21)](https://github.blog/changelog/2025-08-21-dependencies-on-issues/), [GHES 3.20 REST issue-dependencies](https://docs.github.com/en/enterprise-server@3.20/rest/issues/issue-dependencies), [GHES 3.19 REST issue-dependencies](https://docs.github.com/en/enterprise-server@3.19/rest/issues/issue-dependencies), [GraphQL issues reference](https://docs.github.com/en/graphql/reference/issues).

Bản discovery 2026-12-07 (giữ nguyên, tiêu đề hạ một cấp):

### 1. Vấn đề

Translator hiện trả lời "issue này nói gì" (dịch) và "có gì mới" (poll, toast, Inbox). Nó chưa trả lời câu hỏi mà người làm việc trên board hỏi mỗi ngày: **"trong project này, task nào tôi cầm lên làm được ngay?"**

| # | Đau ở đâu | Của ai | Hiện xoay xở thế nào |
|---|---|---|---|
| D1 | Muốn biết task nào làm được phải mở từng issue trên GitHub, đọc (tiếng Nhật) xem nó có chờ issue khác không, rồi kiểm issue đó đã xong chưa | Người chọn task trên board (admin; member sau 031) | (Giả định, cần hỏi user) mở GitHub từng issue / hỏi người Nhật / đoán theo cột Status |
| D2 | Không thấy được bức tranh "cái gì chặn cái gì" trong một project, nên khó biết làm issue nào trước thì mở khoá nhiều issue nhất | Như trên | (Giả định) không có, hoặc nhớ trong đầu |
| D3 | Mỗi project Nhật ghi phụ thuộc theo kiểu riêng (có nơi dùng sub-issue, có nơi viết trong body), nên một quy tắc cơ học không đủ | Admin (người cấu hình project) | Chưa có; đây là lý do user đề xuất cách (b) |

**Dữ kiện từ repo cho thấy hôm nay app chưa có nguyên liệu nào cho việc này:**
- Lần quét board (`scanProject`) chỉ lấy `id updatedAt state number url title repository` + giá trị field Status (`apps/app/src/tools/translator/contexts/tracking/infrastructure/gh-cli/gh-cli-gateway.ts:27-44`). **Không có assignee, sub-issue, blocked-by.**
- Assignee chỉ có trong `fetchIssueDetails` / `fetchIssueByNumber` (`assignees(first: 20)`, cùng file dòng 65, 76), lưu cột `issue.assignees` (`migrations/0003-tracking.sql:19`), tức là **chỉ có ở issue đã tải nội dung**, và chỉ được làm mới khi `Issue.updatedAt` đổi. Issue chỉ có mốc (phần lớn board sau lần lấy mốc) không có assignee.
- Backlog (023) đã liệt kê **mọi issue trên một board**, kể cả issue chỉ có mốc, qua Thẻ issue `issue_card` (ADR-0022) và lọc theo **đóng trên board**. Đây là nền gần nhất cho danh sách "làm được".

### 2. Người dùng

- **Admin** (chính user): người dùng duy nhất cho tới khi platform 031/032 xong. Thấy mọi board đang theo dõi. Là người duy nhất được "dạy AI" quy tắc phụ thuộc và sửa tay kết quả (thao tác ghi).
- **Member** (sau platform 031): chỉ xem, **chỉ các board admin cấp cho từng người** (platform, GATE 1). Theo nguyên tắc của 031 ("ngoài phạm vi = không tồn tại"), member thấy danh sách "làm được" và phụ thuộc của board được cấp; issue chặn nằm ở board không được cấp **không được lộ title/số** (chỉ hiện "bị chặn bởi 1 issue ngoài phạm vi của bạn"). Member không dạy AI, không sửa tay. Đây có thể là nhóm được lợi nhiều nhất (người chọn task), nhưng chỉ dùng được sau 031 + 032.
- Ai thực sự chọn task trong nhóm (admin chia việc hay từng người tự nhận), và họ tự assign ở đâu: **chưa có dữ liệu** (Câu hỏi 1).

### 3. Mục tiêu đo được

| Khối | Tín hiệu quan sát được khi dùng thật |
|---|---|
| Cơ học | Với một project đang xem, danh sách "làm được" khớp với GitHub: lấy mẫu 20 issue, mỗi issue có trong danh sách ⇔ đang mở trên board, không có assignee, không còn issue chặn đang mở (đối chiếu bằng tay trên GitHub). Sai lệch 0 trên mẫu, trừ sai lệch do trễ |
| Cơ học | Độ trễ: assign một issue hoặc đóng issue chặn trên GitHub → danh sách đổi trong **≤ 1 chu kỳ poll** |
| Cơ học | Chi phí: `scanMs` của `github-check` sau khi thêm trường ≤ 2 × trước (cùng ngưỡng ADR-0022); không thêm lần gọi `gh` cho issue trên board (chỉ thêm cho issue chặn ngoài board, có đếm trong log) |
| Cơ học | Dùng thật: user chọn được task tiếp theo từ màn "làm được" mà không mở GitHub để kiểm phụ thuộc (user tự báo sau vài ngày dùng) |
| AI | Trên một mẫu do admin gán nhãn tay (vd. 30 issue của một project có quy tắc riêng): tỉ lệ phụ thuộc AI đề xuất đúng và tỉ lệ bỏ sót, ngưỡng do user chốt (Câu hỏi 6). Khi dùng thật: tỉ lệ đề xuất bị admin sửa tay theo thời gian giảm sau khi chỉnh quy tắc |
| AI | Chi phí: số lần gọi + token mỗi vòng chỉ tỉ lệ với số issue **đổi** (không chạy lại cả board mỗi chu kỳ); một lần chạy toàn board có số đếm trong log trước khi bật mặc định |

### 4. Phạm vi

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

### 5. Ràng buộc

- **Kỹ thuật:** GHES qua `gh api graphql` (ADR-0010), máy dùng GHES **3.20.12**, gh 2.94.0 (`docs/spikes/projects-v2-polling.md:10, 42`). Không debug được trên máy thật, chỉ gõ lại mã và số đếm → mọi kiểm chứng phải là lệnh in số (kiểu `github-check`). Board thật ~286 issue, 3 trang, quét ≈ 1,9 s (ADR-0022, spike Lần 4).
- **Quét một lần cho cả hai pha:** mọi thay đổi assignee/phụ thuộc phải thấy được mà không dựa vào `Issue.updatedAt` của issue bị chặn (đóng issue chặn chỉ đổi mốc của issue chặn). Cách rẻ nhất là đọc trong lần quét như Status (ADR-0010: Status đọc mỗi chu kỳ nên không cần mốc).
- **Translation:** cách (b) không thuộc bounded context Translation; `packages/core-translate` dùng chung với tool dịch chat, không được nhét logic phụ thuộc vào đó. Nếu (b) chạy bằng `claude -p`, nó tranh chỗ với hàng đợi dịch (đo thật ≈ 47 lần gọi/giờ với 2 job, `docs/product/roadmap.md` dòng 006).
- **Platform:** AI qua LiteLLM cần 034 (sau 028b) + 035 (sau 034 + 029) (`docs/product/epics/platform.md`, đường găng). 028b dời code backend translator vào cấu trúc theo tool; code Tracking mới viết trước 028b sẽ bị dời thêm một lần (platform: "dời sau = dời hai lần").
- **Quan hệ với cái đã có:** dùng lại Backlog/`BacklogQuery` + `issue_card` (023, ADR-0022), Tìm issue (010, ADR-0024), panel issue (027, ADR-0025), quy tắc close theo project và **đóng trên board** (005b/013a, ADR-0021). Chạm port `GitHubGateway` (ADR-0010: sửa port = sửa contract test + `FakeGitHub` + `fake-gh.mjs`). Story 048 (phạm vi project dùng chung) và 014 (phát hiện assign) cùng chạm vùng này.
- **Dữ liệu:** không đưa dữ liệu công ty vào truy vấn web; nội dung issue gửi cho AI chỉ qua kênh đã được chấp thuận (`claude -p` của admin, hoặc LiteLLM công ty theo platform GATE 0).

### 6. Dữ kiện / Giả định / Cần kiểm chứng

#### 6.1 Dữ kiện (có nguồn)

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

#### 6.2 Giả định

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

#### 6.3 Cần kiểm chứng (gom thành spike M0 của epic, một lệnh in số)

1. Trường GraphQL có trên GHES 3.20.12: sub-issue (cha, con, tóm tắt), dependencies (bị chặn bởi, đang chặn, tóm tắt). Tài liệu công khai chỉ chắc chắn tới mức F8–F10.
2. Dữ liệu thật trên từng board đang theo dõi: số issue có cha / con / blocked-by / assignee; số blocker ngoài board, ngoài repo, `null`; số issue OPEN mà Status thuộc danh sách close; số cạnh, độ sâu, số vòng.
3. `scanMs` trước/sau khi thêm trường (ngưỡng 2 ×).
4. (Chỉ khi cần) gán assignee / thêm phụ thuộc có đẩy `Issue.updatedAt` không.
5. Giới hạn: 50 mỗi loại quan hệ (F9) có áp cho GHES không; sub-issue tối đa bao nhiêu con mỗi cha (chưa có nguồn, không ghi số).

Lệnh này mở rộng được từ `github-check` (đã có mẫu "chỉ in mã và số đếm", không ghi DB, không gọi Claude) và không đụng cấu trúc thư mục 028b.

### 7. Phản biện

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

### 8. Đề xuất thuật ngữ (chưa thêm vào `ubiquitous-language.md`)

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

### 9. Câu hỏi mở (câu chặn quyết định trước)

1. **(Chặn hướng đi) Các project Nhật hôm nay ghi "phải xong A mới làm B" bằng cách nào?** Sub-issue, "blocked by" của GitHub, chữ trong body/comment (vd. kiểu 「#12 完了後」), field tuỳ chỉnh trên board, label, hay không ghi gì? Và ai chọn task (admin chia hay mỗi người tự nhận)? Cho ví dụ dạng chung, không cần dữ liệu thật. *Khuyến nghị:* trả lời định tính ngay, phần định lượng để spike M0 đếm trên board thật trước khi chọn phương án. Câu này quyết định AI có cần hay không.
2. **(Chặn) Phạm vi xem: một project hay n?** 048 đang ghi "chọn tập n project", tiền đề của bạn là "chỉ xem một project tới khi bấm đổi". *Khuyến nghị:* epic này không chờ 048, đặt "Làm được" thành bộ lọc trên Backlog (đã là một board); đồng thời cân nhắc đổi 048 thành "project đang xem" một project (Inbox thêm "Tất cả") — orchestrator đưa lên như đề xuất sửa 048, không phải quyết định trong epic này.
3. **(Chặn ngữ nghĩa) "Bị chặn" và "đã đóng" tính thế nào?** (a) Issue chặn kéo sang cột đóng (vd. "完了") nhưng chưa close: hết chặn chưa? (b) Issue cha còn sub-issue mở: có vào danh sách "làm được" không? *Khuyến nghị:* (a) dùng **đóng trên board đang xem** nếu issue chặn nằm trên board đó, ngoài board thì chỉ `state`; (b) cha còn con mở không tính "làm được", con không bị cha chặn.
4. **Sơ đồ phụ thuộc cần tới mức nào?** *Khuyến nghị:* MVP của epic = danh sách "làm được" + khối "Phụ thuộc" dạng cây trên trang issue/panel (cha, con, bị chặn bởi, đang chặn); đồ thị đầy đủ cả project để sau, chỉ làm khi dùng thật thấy thiếu.
5. **Thứ tự so với platform:** mốc cơ học làm trước hay sau 028b (dời code backend)? *Khuyến nghị:* spike M0 làm ngay (chỉ là lệnh kiểm, không đụng cấu trúc); story tính năng làm **sau 028b** để không dời code hai lần, trừ khi bạn cần "làm được" sớm hơn platform — khi đó chấp nhận 028b dời thêm phần này.
6. **AI (cách b): chạy bằng gì, ai dạy, ngưỡng nào là đủ dùng?** *Khuyến nghị:* chưa cam kết cho tới khi có kết quả Câu hỏi 1 + spike; nếu làm: chỉ admin viết quy tắc (có phiên bản, đổi quy tắc thì chạy lại có kiểm soát), chạy qua AI core LiteLLM bằng key của admin (035) thay vì `claude -p` để không tranh hàng đợi dịch, chỉ chạy issue đổi, mọi phụ thuộc AI có mức tin cậy + đoạn trích làm căn cứ và sửa tay được; ngưỡng chất lượng do bạn đặt trên mẫu gán nhãn (vd. đúng ≥ 90 %).

Số story khi lập lộ trình: bắt đầu từ **053** (048–052 đã dùng, 036–047 của prompt-coach).
