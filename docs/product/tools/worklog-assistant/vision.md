# Vision — Worklog Assistant (tool trong Bridge Tools)

- Trạng thái: draft (discovery, chờ GATE 1)
- Ngày: 2026-12-10
- Loại: tool mới trong app "Bridge Tools" (ADR-0017: tool registry, `tools/<tool>/features`; ADR-0028: `<tool>` = `worklog-assistant` ở mọi nơi)
- Phụ thuộc định hướng: AI core (034) + key theo người mã hoá (035) + đăng nhập/member (029–033, 058–063) + mở LAN (032) của epic `docs/product/epics/platform.md`. Giả định của user: 034/035 đã xong và ổn.
- Số story: dự kiến bắt đầu từ **064** (số lớn nhất hiện có: 063, `docs/features/063-members-compact-table`).

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-10 | Bước 0 (phỏng vấn BA): (1) **AI bot hỗ trợ log work**, tool tự đọc/ghi Jira bằng **Jira PAT cá nhân** (mỗi người tự tạo, bắt buộc để dùng), mã hoá như virtual key (cơ chế 035). (2) Jira **Server/DC nội bộ**, server Bridge Tools cùng mạng gọi được; PAT chỉ có từ Jira DC 8.14+ → kiểm bằng lệnh kiểu `github-check`/dòng `diagnose` **trước** tính năng. (3) Đầu vào MVP: **gõ/dán mô tả công việc trong ô chat**; gom dấu vết tự động để sau. (4) AI chỉ **soạn nháp** (chọn ticket + description theo format); **AI không tự ghi**; người dùng review, sửa, bấm "Log" → log hàng loạt; cộng giờ / kiểm 7h do **code**; mọi mã ticket phải kiểm tồn tại + quyền trên Jira trước khi cho log. (5) Hai kiểu dự án: **A** log trên chính ticket Jira đang làm; **B** làm ở issue GHES, log vào ticket Jira "chỉ để log work" cố định của dự án (có thể theo loại việc: dev, họp…); có task chung (họp). Mỗi dòng nháp có hai trường tách biệt **ticket log** và **tham chiếu làm việc** (Jira key hoặc `repo#số` GHES); tham chiếu làm việc **bắt buộc** có trong description theo format, thiếu → chặn log. (6) **Bộ rule** = bảng ánh xạ có cấu trúc (dự án, kiểu A/B, ticket log mặc định, ticket theo loại việc, dấu hiệu nhận diện: tiền tố Jira, tên repo, từ khoá) + instruction văn xuôi (format comment, ngoại lệ); AI chỉ chọn ticket **trong bảng hoặc mã user gõ**; một người nhiều bộ rule; share tuỳ chọn cho **mọi member**, người nhận chỉ **copy** (bản chụp, không theo dõi gốc); không share ví dụ sửa và token. (7) **Học từ lần sửa** (cặp nháp AI → bản user sửa làm few-shot, riêng tư) **trong MVP**, xếp cuối MVP (user chốt dù được đề xuất để sau). (8) **Share rule trong MVP**. (9) Giờ: tối thiểu 7h/ngày, không trần; tổng ngày = worklog đã có trên Jira (kể cả log tay) + nháp; cảnh báo log trùng; cho log bù ngày quá khứ bất kỳ, không cho tương lai; lịch tuần/tháng đánh dấu ngày <7h; ngày theo **giờ VN**; T7/CN không tính thiếu; ngày nghỉ user tự đánh dấu; Jira khoá kỳ cũ → hiện lỗi Jira trả về theo dòng (không đoán). (10) Nhắc: **badge trên sidebar** đếm số ngày thiếu + **Web Notification** theo giờ mỗi người tự đặt (vd 17:30, 09:00 hôm sau), chỉ khi còn tab app mở; email/Teams sau MVP. (11) Thước đo: 4 tuần liên tục không còn ngày làm việc <7h; log một ngày <3 phút; tỷ lệ dòng nháp giữ nguyên ticket tăng dần. (12) Sau MVP: gom dấu vết tự động, kênh nhắc ngoài, lịch nghỉ tự động, theo dõi bản gốc rule | user |

---

## 1. Vấn đề

**Lời user (dữ kiện, phỏng vấn 2026-12-10):**

| # | Đau ở đâu | Của ai | Hiện xoay xở thế nào |
|---|---|---|---|
| P1 | **Quên log work** trên Jira, có ngày bỏ sót | User và đồng nghiệp phải log work | Nhớ lại và log bù tay trên Jira (chi tiết tần suất: chưa có số liệu) |
| P2 | Một ngày log **nhiều task**, mỗi task **nhiều thao tác** trên Jira (mở ticket, Log work, nhập giờ, ngày, comment) → chậm, lặp | như trên | Log tay từng ticket |
| P3 | Log tới task thứ 3 thì **quên tổng giờ đã log** trong ngày (khuyến nghị ≥ 7h, ngày làm 8h) | như trên | Tự cộng nhẩm / mở lại các ticket |
| P4 | **Rule log work hay quên**: ticket nào cho việc nào (nhất là dự án kiểu B log vào ticket "chỉ để log work"), format comment | như trên | Hỏi lại, tra lại, hoặc log sai rồi sửa (giả định) |

**Nhận xét:** P3 và P1 (phần "phát hiện ngày thiếu") là bài toán **cộng số + lịch**, giải bằng code thuần, không cần AI. P2 và P4 là chỗ AI có giá trị: biến mô tả tự do thành các dòng đã chọn đúng ticket + description đúng format. Thiết kế đã chốt (AI chỉ nháp, code cộng giờ) khớp với cách tách này.

## 2. Người dùng

- **Member** (gồm admin): đồng nghiệp trong công ty, đã có tài khoản Bridge Tools (platform), tự có Jira PAT trên Jira DC nội bộ và virtual key LiteLLM (035). Mỗi người chỉ thấy và thao tác dữ liệu của chính mình (bộ rule, nháp, ví dụ sửa, token).
- **Người share bộ rule**: một member bất kỳ bật share cho bộ rule của mình; mọi member khác thấy và copy được.
- Số người dự kiến, số dự án Jira/GHES mỗi người, tỷ lệ dự án kiểu A/B: **chưa có dữ liệu** (không chặn discovery; ảnh hưởng ưu tiên share rule).

JTBD (rút từ lời user, cần xác nhận khi dùng thật):
1. *Cuối ngày (hoặc sáng hôm sau), tôi muốn kể lại hôm nay làm gì bằng vài câu rồi log hết trong một lần, để không phải mở từng ticket.*
2. *Trong lúc log, tôi muốn luôn thấy tổng giờ của ngày (gồm cả cái đã log tay), để không thiếu 7h và không log trùng.*
3. *Tôi muốn tool nhớ rule log của từng dự án thay tôi, để không log nhầm ticket hay sai format.*
4. *Tôi muốn biết ngay ngày nào trong tuần/tháng còn thiếu giờ, để log bù trước khi bị nhắc.*

## 3. Mục tiêu đo được (user chốt, 2026-12-10)

| # | Tín hiệu | Đo thế nào (đề xuất) | Ghi chú |
|---|---|---|---|
| G1 | **4 tuần liên tục** không còn ngày làm việc nào < 7h (theo người) | Tính từ worklog trên Jira (nguồn sự thật, gồm cả log tay) trừ T7/CN và ngày nghỉ đã đánh dấu | **Mốc so sánh miễn phí:** cùng cách tính chạy được trên các tháng **trước** khi có tool (đọc worklog lịch sử) → có baseline thật thay vì cảm giác. Cần kiểm chứng chi phí đọc lịch sử (mục 6, GZ3) |
| G2 | Log **một ngày < 3 phút** | Thời gian từ lúc gửi mô tả đầu tiên trong ngày đó tới lúc log hàng loạt thành công (đo trong app, không chứa nội dung) | Không tính thời gian chờ AI quá lâu → vẫn tính, vì người dùng chịu nó; ghi riêng thời gian AI để biết chậm do đâu |
| G3 | **Tỷ lệ dòng nháp giữ nguyên ticket** tăng dần | Theo dòng: ticket log AI đề xuất == ticket lúc bấm Log | Cùng dữ liệu với "ví dụ sửa" (học từ lần sửa) nên không tốn thêm; chỉ có ý nghĩa khi bộ rule ổn định (đổi rule → đứt chuỗi so sánh, cần ghi phiên bản rule theo lượt) |

Tín hiệu phụ đề xuất (không phải mục tiêu): số lần dòng bị chặn vì thiếu tham chiếu làm việc; số lỗi Jira theo dòng (kỳ khoá, không quyền) — để biết chỗ hay vỡ.

## 4. Phạm vi

| Hạng mục | MVP | Sau MVP | Ngoài phạm vi |
|---|---|---|---|
| Kết nối Jira | Mỗi người nhập **Jira PAT** (kiểu password, chỉ hiện dạng che, mã hoá theo cơ chế 035), nút kiểm thử; URL Jira do admin đặt; **lệnh chẩn đoán kiểu `github-check` trước tính năng** (phiên bản Jira, PAT, đọc worklog, quyền log) | Hiện hạn PAT và nhắc trước khi hết hạn (nếu đọc được, cần kiểm chứng) | Jira Cloud; OAuth/SSO Jira; nhiều Jira host |
| Đầu vào | Gõ/dán mô tả công việc trong ô chat (một ngày hoặc chọn ngày) | Gom dấu vết tự động: Jira transitions/comment, GHES commit/PR, lịch họp | Theo dõi thời gian thực (timer) |
| Soạn nháp | AI trả danh sách dòng: ticket log, tham chiếu làm việc, thời lượng, ngày, description theo format; người dùng sửa từng ô, thêm/xoá dòng | Nhiều phương án cho một dòng | **AI tự ghi Jira**; AI tự chọn ticket ngoài bảng ánh xạ / mã user gõ |
| Kiểm trước khi log (code) | Ticket tồn tại + người dùng có quyền log; tham chiếu làm việc có trong description đúng format (thiếu → chặn); tổng giờ ngày = Jira + nháp; cảnh báo log trùng; chặn ngày tương lai | Kiểm tham chiếu GHES có thật (xem Câu hỏi 4) | |
| Log | **Log hàng loạt**, kết quả theo dòng (thành công / lỗi Jira trả về nguyên văn đã làm sạch); dòng lỗi giữ lại để sửa và log lại | Sửa/xoá worklog đã log qua tool (xem Câu hỏi 5) | Tự log theo lịch không cần người bấm |
| Bộ rule | Bảng ánh xạ có cấu trúc + instruction văn xuôi; nhiều bộ rule mỗi người | Theo dõi bản gốc rule (đồng bộ khi chủ sửa) | Rule do admin áp xuống bắt buộc |
| Share rule | Bật/tắt share cho **mọi member**; người khác **copy** (bản chụp) | Theo dõi gốc; share theo nhóm | Share ví dụ sửa, token |
| Học từ lần sửa | Lưu cặp (nháp AI → bản đã sửa) **riêng tư**, đưa làm few-shot cho lần sau; **cuối MVP** | Xem/xoá ví dụ; chọn ví dụ theo độ giống | Fine-tune model; gom ví dụ của nhiều người |
| Giờ và lịch | Tổng ngày live; lịch tuần/tháng đánh dấu ngày < 7h; giờ VN; T7/CN không tính thiếu; ngày nghỉ tự đánh dấu; log bù mọi ngày quá khứ | Lịch nghỉ tự động (lễ, nghỉ phép từ hệ thống HR) | Trần giờ/ngày; tính lương/OT |
| Nhắc | Badge sidebar đếm số ngày thiếu; Web Notification theo giờ mỗi người đặt, khi còn tab mở (**xem phản biện R1: không chạy trên HTTP LAN**) | Email/Teams | Nhắc khi không có tab nào mở (push server) — cần HTTPS + service worker |
| AI | Qua AI core dùng chung (034), key của người đang dùng (035), kết quả JSON theo schema | | Gọi `claude -p` hay API riêng trong tool |
| Báo cáo | | Tổng giờ theo dự án/tuần cho chính mình | Báo cáo quản lý/xếp hạng giữa người |

## 5. Ràng buộc

**Kỹ thuật**
- Server là laptop Windows của admin, chạy nền khi admin đăng nhập (ADR-0026, `docs/product/epics/platform.md` "Rủi ro đã chấp nhận"); member chỉ dùng được khi máy bật. Nhắc qua tab trình duyệt nên cũng phụ thuộc server sống.
- Truy cập LAN **chỉ HTTP** (rủi ro đã chấp nhận ở GATE 2 platform, `docs/product/epics/platform.md` dòng 13, 246): mật khẩu, cookie, virtual key **và từ nay Jira PAT** đi dạng rõ trong LAN.
- Gọi AI chỉ qua AI core (port 034); không gọi AI thật trong test; Jira là **hệ ngoài mới** → port (ACL, đề xuất tên `JiraGateway`) + fake trong `apps/app/src/tools/<tool>/test-harness/` (ở đây `<tool>` = `worklog-assistant`, chưa tạo) trước, adapter thật sau (`CLAUDE.md`).
- Cơ chế mã hoá key của 035 nằm trong AI/Identity; Jira PAT dùng lại nó → phần mã hoá + khoá chủ phải là **thứ dùng chung của nền tảng** (`shared/` hoặc `contexts/` gốc, ADR-0028 mục 2: ≥ 2 tool/ngữ cảnh dùng → đưa xuống). Nếu 035 đặt nó bên trong context AI thì cần một bước tách (chạm platform).
- Badge sidebar: shell đã hỗ trợ `useBadge` cho mục nav (`apps/app/web/src/app/shell/Sidebar.tsx:16-20`) → dùng lại.
- Giờ VN cố định (UTC+7, không DST); lưu thời gian ISO UTC qua `Clock` (ADR-0008); "ngày làm việc" là ngày lịch theo giờ VN.
- Migration: một chuỗi toàn app, chỉ thêm file mới (ADR-0008).

**Dữ liệu**
- Mô tả công việc, tên ticket, bộ rule đi qua LiteLLM tới nhà cung cấp model — cùng chính sách đã áp cho prompt-coach (platform G7). Không đưa dữ liệu công ty vào truy vấn web.
- Jira PAT mang **toàn bộ quyền Jira của chủ token** (không giới hạn phạm vi; xem R2). Server giải mã được → admin về kỹ thuật lấy được PAT của đồng nghiệp (cùng giới hạn đã ghi cho virtual key ở 035, nhưng hậu quả nặng hơn).
- Bộ rule share cho mọi member chứa mã ticket, tên repo, từ khoá dự án — nội bộ công ty, nhưng member không thuộc dự án cũng thấy (chấp nhận theo quyết định 6; nêu ở phản biện R6).

**Quan hệ với cái đã có**
- Dùng lại: shell + registry + quyền `{ tool, access }` (ADR-0017), `viewerOf` (Identity & Access), trang "Tài khoản của tôi" + cơ chế key của 035, AI core 034, SSE tín hiệu thay đổi (052) để badge cập nhật, SQLite + migration, markdown an toàn (ADR-0014) nếu hiển thị lỗi/nội dung Jira.
- Không phụ thuộc context của translator (Tracking, Translation, Notification); không import `tools/translator` (ADR-0028).
- `gh` của admin trên server: **không** dùng để kiểm tham chiếu GHES của member trừ khi user chốt (Câu hỏi 4) — vì nó thấy repo mà member có thể không có quyền.

## 6. Dữ kiện / Giả định / Cần kiểm chứng

### 6.1 Dữ kiện (có nguồn)

| # | Dữ kiện | Nguồn |
|---|---|---|
| D1 | PAT có từ Jira Core/Software **8.14**; mặc định tối đa 10 token/người, mỗi token đặt hạn riêng; ở Data Center, sysadmin Jira xem và thu hồi được mọi token | [Atlassian: Using Personal Access Tokens](https://confluence.atlassian.com/enterprise/using-personal-access-tokens-1026032365.html), [Jira Software 8.14.x release notes](https://confluence.atlassian.com/display/JIRASOFTWARE/JIRA+Software+8.14.x+release+notes) |
| D2 | **Notifications API chỉ chạy trong secure context** (HTTPS hoặc `localhost`); Chrome và Firefox không cho xin quyền thông báo trên origin không an toàn | [MDN: Notifications API](https://developer.mozilla.org/en-US/docs/Web/API/Notifications_API), [caniuse: secure context required](https://caniuse.com/mdn-api_notification_secure_context_required), [Chromium intent to deprecate](https://groups.google.com/a/chromium.org/g/blink-dev/c/IVgkxkRNtMo) |
| D3 | App mở LAN chỉ HTTP (rủi ro đã chấp nhận) | `docs/product/epics/platform.md` dòng 13, 246; story 032 |
| D4 | Khi có plugin Tempo Timesheets, kỳ (period) đã đóng chặn log/sửa worklog; lỗi API dạng "Time sheet must be open for period"; Tempo có REST riêng (`/rest/tempo-timesheets/4/worklogs`) | [Tempo DC: mở/đóng kỳ](https://help.tempo.io/timesheets-dc/latest/manually-opening-and-closing-timesheet-periods-tem), [Tempo KB: tạo worklog cho một khoảng thời gian](https://help.tempo.io/kb/latest/creating-worklogs-for-a-period-of-time-using-the-t), [Atlassian Community: lỗi period](https://community.atlassian.com/t5/Jira-questions/error-message-quot-quot-Time-sheet-must-be-open-for-period-quot/qaq-p/2842719) |
| D5 | Shell đã có badge trên mục nav | `apps/app/web/src/app/shell/Sidebar.tsx:16-20` |
| D6 | Số story lớn nhất hiện có: 063 | `docs/features/063-members-compact-table` |
| D7 | Server chỉ sống khi admin đăng nhập laptop | ADR-0026; `docs/product/epics/platform.md` dòng 248 |

### 6.2 Giả định (mức rủi ro, cách kiểm)

| # | Giả định | Rủi ro | Cách kiểm |
|---|---|---|---|
| GZ1 | Jira DC của công ty ≥ 8.14 và **PAT được bật/cho phép** (admin Jira có thể giới hạn) | **Cao** (không có PAT = không có tool theo hướng đã chốt) | Lệnh chẩn đoán (M0): gọi `serverInfo`/`myself` bằng PAT, in phiên bản + mã HTTP, không in token |
| GZ2 | Log work đi qua **API worklog chuẩn của Jira** (không phải plugin như Tempo bắt buộc thuộc tính riêng) | **Cao** (dùng Tempo → API khác, kỳ khoá, có thể bắt buộc trường riêng; D4) | Hỏi user (Câu hỏi 2) + chẩn đoán thử liệt kê plugin/endpoint Tempo có trả lời không |
| GZ3 | Đọc được **mọi worklog của chính mình theo ngày** (gồm log tay) đủ nhanh cho tổng ngày và lịch tháng | **Cao** (tổng 7h và lịch sai thì mất lý do tồn tại). Cách phổ biến: JQL `worklogAuthor`/`worklogDate` ra danh sách issue, rồi đọc worklog từng issue và lọc theo tác giả + ngày — số request tăng theo số ticket; ticket "chỉ để log work" của dự án B có thể chứa **rất nhiều** worklog của cả team | Chẩn đoán đo trên Jira thật: số request + thời gian cho 1 ngày và 1 tháng; xác nhận JQL `worklogAuthor`/`worklogDate` chạy trên bản DC của công ty (nguồn chỉ là cộng đồng, chủ yếu Cloud: [Atlassian Community](https://community.atlassian.com/t5/Jira-questions/Recommended-way-to-get-my-own-worklogs-through-the-REST-API/qaq-p/2514784)) |
| GZ4 | "Ngày" của worklog trên Jira khớp ngày theo giờ VN mà tool tính | **Cao** (worklog lệch ngày ở ranh giới nửa đêm → ngày đủ giờ bị đánh dấu thiếu, hoặc ngược lại). Trường `started` có múi giờ; JQL `worklogDate` có thể theo múi giờ của profile Jira người dùng (có thể đặt giờ Nhật) — **cần kiểm chứng** | Chẩn đoán: log thử một worklog lúc 23:30 giờ VN trên ticket thử, đọc lại qua cả hai đường |
| GZ5 | Ticket "chỉ để log work" (kiểu B) luôn **cho log** (không ở trạng thái đóng/không sửa được, có quyền Work On Issues, time tracking bật) | Trung bình | Kiểm khi lưu bảng ánh xạ + ở bước kiểm trước khi log; lỗi Jira hiện theo dòng (quyết định 9) |
| GZ6 | AI chọn đúng ticket trong bảng ánh xạ đủ thường để < 3 phút/ngày (G2) mà không cần ví dụ sửa ngay từ đầu | Trung bình | Dùng thật vài ngày trước khi làm "học từ lần sửa"; đo G3 tuần đầu |
| GZ7 | Đồng nghiệp **chấp nhận đưa Jira PAT** (toàn quyền Jira của họ) cho server do admin chạy, qua HTTP; chính sách công ty không cấm | **Cao** (không ai nhập token = không ai dùng) | Hỏi user (Câu hỏi 3); hỏi 2–3 đồng nghiệp trước khi làm |
| GZ8 | Một Jira host cho mọi member | Thấp | Hỏi khi tới story cấu hình |
| GZ9 | "Cảnh báo log trùng" làm được bằng luật đơn giản (cùng ticket + cùng ngày + thời lượng/description gần giống) | Thấp | Analyst chốt luật; chỉ cảnh báo, không chặn |

### 6.3 Cần kiểm chứng (kiến thức chung, chưa xác nhận trên môi trường thật)

- Endpoint ghi worklog của Jira DC (REST v2, `POST /rest/api/2/issue/{key}/worklog`) và các tham số (`started`, `timeSpentSeconds`, `comment`, cách điều chỉnh remaining estimate) — đọc tài liệu REST của đúng phiên bản Jira công ty, thử trên ticket thử.
- Kiểm "có quyền log" trước khi ghi: có endpoint quyền (`mypermissions`) hay chỉ biết khi ghi thử — không đoán; chẩn đoán xác nhận.
- Đọc hạn của PAT qua API được không (để nhắc hết hạn).
- Lỗi khoá kỳ: Jira lõi không có khái niệm kỳ; khoá kỳ thường do plugin (D4) — nội dung lỗi và mã HTTP chỉ biết khi gặp thật (quyết định 9: hiển thị nguyên văn theo dòng).
- Giới hạn tốc độ/khóa tài khoản do gọi API nhiều (Jira DC có thể bật rate limiting) — kiểm khi đo GZ3.
- Web Notification trên HTTP: có chính sách trình duyệt doanh nghiệp (vd. danh sách origin được coi là an toàn) trên máy công ty không — chỉ IT trả lời được.

## 7. Phản biện

**R1 — Web Notification sẽ không chạy cho member (nghiêm trọng, mâu thuẫn quyết định 10 với GATE 2 platform).** Notifications API chỉ có trong secure context (D2); member mở app qua `http://<IP-LAN>` → không xin được quyền thông báo. Chỉ admin mở bằng `localhost` trên chính laptop là nhận được. Lựa chọn: (a) MVP chỉ dùng tín hiệu **không cần secure context** khi tab mở: badge sidebar, tiêu đề tab/favicon có số ngày thiếu, banner trong trang tới giờ đã đặt; Web Notification chỉ bật khi origin an toàn; (b) kéo **HTTPS trong LAN** (đang dưới đường cắt của platform) lên trước — cũng mở đường cho PAT không đi dạng rõ (R2); (c) chính sách trình duyệt do IT đẩy coi origin LAN là an toàn — phụ thuộc IT. Khuyến nghị sơ bộ: (a) cho MVP, (b) quyết cùng R2. → **Câu hỏi 1.**

**R2 — Jira PAT nặng hơn virtual key nhiều.** Virtual key LiteLLM có hạn mức, thu hồi được, chỉ tiêu tiền; Jira PAT là **toàn quyền Jira của người đó** (đọc mọi issue họ thấy, sửa, chuyển trạng thái, xoá worklog). Cộng với HTTP dạng rõ trong LAN và "admin về kỹ thuật lấy được key" (035), rủi ro là **mạo danh đồng nghiệp trên Jira**. Không đề xuất đảo quyết định 1, nhưng giảm nhẹ phải là một phần của MVP, không để sau: khuyến nghị PAT có **hạn ngắn** (người dùng tự đặt khi tạo, vd. ≤ 90 ngày) và nhắc trên form; ghi rõ giới hạn như 035; server chỉ gọi tập endpoint cố định (đọc issue/worklog, tạo worklog); log `[jira]` không chứa token/nội dung; nút Xoá token thu hồi ngay trong app + hướng dẫn thu hồi trên Jira. Nếu chính sách công ty cấm giao PAT cho server khác → hướng đã chốt không đi được. → **Câu hỏi 3.**

**R3 — Nền móng của mục tiêu nằm ở việc đọc worklog, không ở AI.** Mọi mục tiêu (G1, tổng ngày, lịch, cảnh báo trùng, badge) dựa vào GZ3 + GZ4 (đọc đủ, đúng ngày, đủ nhanh). Đây là rủi ro kỹ thuật lớn nhất và phải là spike M0 cùng GZ1/GZ2, trước mọi story UI.

**R4 — MVP to.** MVP đang gồm: kết nối Jira + token, chat → nháp AI, kiểm + log hàng loạt, tổng giờ + lịch + ngày nghỉ, bộ rule có cấu trúc, share/copy, học từ lần sửa, badge + nhắc. Ước sơ bộ 10–14 story S/M (chỉ để cân, không phải lộ trình). **Hướng đơn giản hơn đạt phần lớn mục tiêu sớm:** walking skeleton **không AI** — bảng dòng nhập tay (ticket log, tham chiếu, giờ, description có khuôn từ bộ rule) + tổng ngày từ Jira + log hàng loạt + lịch ngày thiếu. Nó giải P1, P3 và một phần P2/P4 (khuôn description, ticket theo bộ rule) và kiểm chứng R3 bằng dùng thật; AI soạn nháp lắp lên sau như "đổ dòng vào bảng". Đây là đề xuất thứ tự (để chế độ `options`), không phải bỏ AI.

**R5 — Học từ lần sửa cần dữ liệu và cần bộ rule ổn định.** User đã chốt giữ trong MVP, xếp cuối — đồng ý. Lưu ý thiết kế: few-shot chỉ có ích khi ví dụ còn khớp bộ rule hiện tại; đổi rule (đổi ticket log của dự án) làm ví dụ cũ dạy sai → ví dụ nên gắn với bộ rule/phiên bản và bị loại khi rule đổi. Cũng nên lưu cặp nháp/sửa **từ story log đầu tiên** (rẻ) để khi tới story học đã có dữ liệu thật và đo được G3.

**R6 — Share cho mọi member.** Rule của dự án A lộ cho member không thuộc dự án A (mã ticket, tên repo khách hàng, từ khoá). Trong công ty nên chấp nhận được (cùng tinh thần quyết định platform), nhưng instruction văn xuôi có thể chứa thứ người viết không định share (tên người, ghi chú). Giảm nhẹ rẻ: xem trước nội dung sẽ share + có thể tắt share bất cứ lúc nào (bản đã copy vẫn ở lại — người dùng cần biết điều này).

**R7 — Tham chiếu GHES.** Kiểu B bắt buộc `repo#số` trong description. Kiểm **định dạng** bằng code là chắc; kiểm **tồn tại** cần gọi GHES — bằng `gh` của admin thì lộ sự tồn tại của repo/issue member không có quyền, bằng token GHES của member thì thêm một token nữa. → **Câu hỏi 4.**

**R8 — Trùng với thứ đã có?** Jira/Tempo có màn timesheet và báo cáo của riêng nó; nếu công ty dùng Tempo, phần "tổng ngày + lịch tháng" có thể đã có sẵn (người dùng vẫn quên vì phải mở riêng). Giá trị khác biệt của tool là **rule + nháp + log hàng loạt + nhắc**, không phải lịch. Nếu Tempo có sẵn, lịch trong tool vẫn nên có (một chỗ), nhưng không cần làm cầu kỳ.

**R9 — Server không phải lúc nào cũng sống, nhắc chỉ khi tab mở.** Người hay quên log cũng dễ không mở tab. Badge chỉ thấy khi đã vào app. Tín hiệu mạnh nhất trong MVP vẫn là "mở app là thấy ngày thiếu". Đo G1 sẽ cho biết đủ hay phải kéo kênh ngoài (email/Teams) lên.

## 8. Đề xuất thuật ngữ (chưa thêm vào `ubiquitous-language.md`)

| Thuật ngữ (VN) | Tên trong code (đề xuất) | Nghĩa |
|---|---|---|
| Worklog | `Worklog` | Một lần ghi giờ trên Jira (đã tồn tại trên Jira, gồm cả log tay) |
| Bản nháp log | `WorklogDraft` | Tập dòng AI soạn (hoặc người dùng nhập) cho một hoặc nhiều ngày, chưa ghi Jira |
| Dòng nháp | `DraftEntry` | Một dòng: ticket log, tham chiếu làm việc, ngày, thời lượng, description |
| Ticket log | `LogTicket` | Ticket Jira nhận worklog (kiểu A: chính ticket làm; kiểu B: ticket "chỉ để log work") |
| Tham chiếu làm việc | `WorkReference` | Nơi việc thật diễn ra: Jira key hoặc `repo#số` GHES |
| Bộ rule | `RuleSet` | Bảng ánh xạ + instruction của một người; share được dạng bản chụp |
| Bảng ánh xạ | `ProjectMapping` | Một dòng: dự án, kiểu A/B, ticket log mặc định, ticket theo loại việc, dấu hiệu nhận diện |
| Ví dụ sửa | `CorrectionExample` | Cặp nháp AI → bản người dùng đã log, riêng tư, dùng làm few-shot |
| Ngày thiếu giờ | `ShortDay` | Ngày làm việc (không T7/CN, không ngày nghỉ đã đánh dấu, không tương lai) có tổng worklog < 7h |
| Ngày nghỉ | `DayOff` | Ngày người dùng tự đánh dấu không tính thiếu |

Bounded context đề xuất (tên tạm): **Worklog** (nháp, kiểm, log, ngày/giờ) và có thể tách **Logging Rules** (bộ rule, share, ví dụ sửa) — để `options`/analyst quyết. Port ACL `JiraGateway` thuộc tool.

## 9. Câu hỏi mở (câu chặn quyết định trước)

1. **(Chặn thiết kế nhắc — R1)** Web Notification không chạy trên HTTP LAN. Chọn: (a) MVP nhắc bằng badge + tiêu đề tab + banner trong trang tới giờ đã đặt, Web Notification chỉ khi origin an toàn (admin trên localhost); (b) kéo HTTPS trong LAN của platform lên trước tool này; (c) nhờ IT đẩy chính sách trình duyệt. Khuyến nghị: (a).
2. **(Chặn chọn API — GZ2)** Công ty log work bằng Jira lõi hay qua plugin (Tempo Timesheets hoặc khác)? Kỳ bị khoá mà bạn nhắc là do plugin nào? Không chắc thì để lệnh chẩn đoán M0 trả lời.
3. **(Chặn đi tiếp — GZ7, R2)** Chính sách công ty có cho giao Jira PAT cá nhân cho một server nội bộ do đồng nghiệp chạy (qua HTTP) không; có quy định hạn PAT không? Bạn có đồng ý ghi "PAT nên có hạn ngắn" + giới hạn "admin lấy được token" lên form như 035?
4. **(R7)** Tham chiếu GHES `repo#số` chỉ kiểm định dạng (khuyến nghị MVP), hay phải kiểm tồn tại — nếu kiểm thì bằng `gh` của admin (lộ tồn tại issue ngoài quyền member) hay thêm token GHES của từng người?
5. **(Phạm vi)** Sau khi bấm Log, sửa/xoá worklog đã ghi qua tool có trong MVP không? Khuyến nghị: không — sửa trên Jira; tool chỉ đọc lại tổng (đã gồm log tay).

## Nguồn

- [Atlassian: Using Personal Access Tokens](https://confluence.atlassian.com/enterprise/using-personal-access-tokens-1026032365.html)
- [Jira Software 8.14.x release notes](https://confluence.atlassian.com/display/JIRASOFTWARE/JIRA+Software+8.14.x+release+notes)
- [MDN: Notifications API](https://developer.mozilla.org/en-US/docs/Web/API/Notifications_API)
- [caniuse: Notification API secure context required](https://caniuse.com/mdn-api_notification_secure_context_required)
- [Chromium blink-dev: Insecure origin usage of Notifications](https://groups.google.com/a/chromium.org/g/blink-dev/c/IVgkxkRNtMo)
- [Atlassian Community: lấy worklog của chính mình qua REST](https://community.atlassian.com/t5/Jira-questions/Recommended-way-to-get-my-own-worklogs-through-the-REST-API/qaq-p/2514784)
- [Tempo Timesheets DC: mở/đóng kỳ](https://help.tempo.io/timesheets-dc/latest/manually-opening-and-closing-timesheet-periods-tem)
- [Tempo KB: tạo worklog qua API DC](https://help.tempo.io/kb/latest/creating-worklogs-for-a-period-of-time-using-the-t)
- [Atlassian Community: lỗi "Time sheet must be open for period"](https://community.atlassian.com/t5/Jira-questions/error-message-quot-quot-Time-sheet-must-be-open-for-period-quot/qaq-p/2842719)
