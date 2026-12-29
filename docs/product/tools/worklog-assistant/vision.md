# Vision — Worklog Assistant (tool trong Bridge Tools)

- Trạng thái: approved (GATE 3, 2026-12-10) — lộ trình ở [roadmap.md](roadmap.md)
- Ngày: 2026-12-10
- Loại: tool mới trong app "Bridge Tools" (ADR-0017: tool registry, `tools/<tool>/features`; ADR-0028: `<tool>` = `worklog-assistant` ở mọi nơi)
- Phụ thuộc định hướng: đăng nhập/member (029–033, 058–063) + mở LAN (032) của epic `docs/product/epics/platform.md`; AI core đã chuyển sang epic claude-sdk-migration (`epics/claude-sdk-migration.md`, trên branch `origin/claude/jolly-gates-8ges7d`, chưa merge): kho bí mật AI **067**, provider `anthropic-api` **069**, key member theo tài khoản **073** (thay cho 034/035 của platform). Giả định của user: 034/035 đã xong và ổn.
- Số story: bắt đầu từ **085** (064–082 đã dùng ở epic claude-sdk-migration; 083, 084 là bugfix trên `main`; đổi từ 083 ngày 2026-12-11).

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-10 | Bước 0 (phỏng vấn BA): (1) **AI bot hỗ trợ log work**, tool tự đọc/ghi Jira bằng **Jira PAT cá nhân** (mỗi người tự tạo, bắt buộc để dùng), mã hoá như virtual key (cơ chế 035). (2) Jira **Server/DC nội bộ**, server Bridge Tools cùng mạng gọi được; PAT chỉ có từ Jira DC 8.14+ → kiểm bằng lệnh kiểu `github-check`/dòng `diagnose` **trước** tính năng. (3) Đầu vào MVP: **gõ/dán mô tả công việc trong ô chat**; gom dấu vết tự động để sau. (4) AI chỉ **soạn nháp** (chọn ticket + description theo format); **AI không tự ghi**; người dùng review, sửa, bấm "Log" → log hàng loạt; cộng giờ / kiểm 7h do **code**; mọi mã ticket phải kiểm tồn tại + quyền trên Jira trước khi cho log. (5) Hai kiểu dự án **[mẫu tham chiếu thay ở GATE 1]**: **A** log trên chính ticket Jira đang làm; **B** làm ở issue GHES, log vào ticket Jira "chỉ để log work" cố định của dự án (có thể theo loại việc: dev, họp…); có task chung (họp). Mỗi dòng nháp có hai trường tách biệt **ticket log** và **tham chiếu làm việc** (Jira key hoặc `repo#số` GHES); tham chiếu làm việc **bắt buộc** có trong description theo format, thiếu → chặn log. (6) **Bộ rule** = bảng ánh xạ có cấu trúc (dự án, kiểu A/B, ticket log mặc định, ticket theo loại việc, dấu hiệu nhận diện: tiền tố Jira, tên repo, từ khoá) + instruction văn xuôi (format comment, ngoại lệ); AI chỉ chọn ticket **trong bảng hoặc mã user gõ**; một người nhiều bộ rule; share tuỳ chọn cho **mọi member**, người nhận chỉ **copy** (bản chụp, không theo dõi gốc); không share ví dụ sửa và token. (7) **Học từ lần sửa** (cặp nháp AI → bản user sửa làm few-shot, riêng tư) **trong MVP**, xếp cuối MVP (user chốt dù được đề xuất để sau). (8) **Share rule trong MVP**. (9) Giờ: tối thiểu 7h/ngày, không trần; tổng ngày = worklog đã có trên Jira (kể cả log tay) + nháp; cảnh báo log trùng; cho log bù ngày quá khứ bất kỳ, không cho tương lai; lịch tuần/tháng đánh dấu ngày <7h; ngày theo **giờ VN**; T7/CN không tính thiếu; ngày nghỉ user tự đánh dấu; Jira khoá kỳ cũ → hiện lỗi Jira trả về theo dòng (không đoán). (10) Nhắc: **badge trên sidebar** đếm số ngày thiếu + **Web Notification** theo giờ mỗi người tự đặt (vd 17:30, 09:00 hôm sau), chỉ khi còn tab app mở; email/Teams sau MVP **[thay ở GATE 1]**. (11) Thước đo: 4 tuần liên tục không còn ngày làm việc <7h; log một ngày <3 phút; tỷ lệ dòng nháp giữ nguyên ticket tăng dần. (12) Sau MVP: gom dấu vết tự động, kênh nhắc ngoài, lịch nghỉ tự động, theo dõi bản gốc rule | user |
| 2026-12-10 | GATE 1 (trả lời 5 câu mở): (1) **Bỏ HTTPS khỏi lộ trình này.** Thay quyết định 10: nhắc MVP = **badge** số ngày thiếu + **tiêu đề tab nhấp nháy** (vd "(2) Thiếu log") + **banner trong trang** tới giờ đã đặt; Web Notification chỉ tự bật khi origin an toàn (admin qua `localhost`). (2) Công ty log bằng **Jira lõi** (nút Log work mặc định), không Tempo/plugin; khoá kỳ (nếu có) chỉ hiển thị lỗi Jira trả về. (3) PAT: LAN công ty, không có quy định riêng → **được phép** (user xác nhận). Biện pháp MVP: khuyến nghị PAT hạn ngắn trên form; mã hoá khi lưu; token không xuất hiện trong log/response/lỗi; nút Thay/Xoá; server chỉ gọi danh sách endpoint Jira cố định; token hết hạn/bị thu hồi → báo nhập lại, không retry vô hạn. Câu chữ trên form: "Token được mã hoá khi lưu. Admin server cam kết không truy cập token của bạn." — **không** ghi câu hàm ý admin không thể đọc (khoá chủ ở cùng server). **Mới — chặn log work cho người khác:** lần đầu lưu token, server gọi Jira `myself` và **gắn Jira username cố định** vào tài khoản app; thay bằng token của người Jira khác → từ chối (đổi phải nhờ admin gỡ liên kết); request trình duyệt không mang token/username Jira, không có trường chọn người log; **kiểm lại trước mỗi lần log hàng loạt**. Cần kiểm chứng ở spike M0: API worklog Jira lõi ghi tác giả = chủ token, bỏ qua author gửi kèm. **Rủi ro đã chấp nhận:** trộm cookie phiên qua HTTP trong LAN (đi kèm quyết định bỏ HTTPS). (4) Tham chiếu làm việc **không** dùng quy ước cố định `repo#số`: mỗi dòng ánh xạ dự án trong bộ rule cấu hình **mẫu tham chiếu** (vd URL issue GHES, `ABC-123`, `org/repo#123`) dạng mẫu có chỗ trống thân thiện, không bắt viết regex; tool chỉ kiểm khớp mẫu của dự án; không kiểm tồn tại trên GHES, không token GHES; mẫu đi theo khi copy bộ rule. (5) Sửa/xoá worklog **không** trong MVP: mỗi dòng đã log có link tới worklog/issue trên Jira (deep link tới đúng worklog nếu Jira DC hỗ trợ — cần kiểm chứng, không thì link issue); **lưu worklog id đã tạo ngay từ MVP** cho sửa/xoá trong tool sau MVP (log nhiều ngày khó tìm record trên Jira). **Mới:** mọi hành động ghi Jira (log; sau này sửa/xoá) luôn có **bước xác nhận** trước khi thực hiện (hộp tóm tắt: số dòng, tổng giờ theo ngày, ticket) | user |
| 2026-12-10 | GATE 1 duyệt, kèm hai mặc định: (1) **một định danh Jira chỉ gắn một tài khoản app**; (2) **một dự án có nhiều mẫu tham chiếu, khớp một là đủ**. Chuyển sang chế độ `options` (mục 10) | user |
| 2026-12-10 | GATE 2: (1) **Hướng C, điều chỉnh:** ĐỌC trước (kết nối PAT + liên kết định danh Jira, lịch ngày, tổng giờ gồm worklog tay, badge + tiêu đề tab + banner) → rồi GHI bằng **AI ngay** (chat → AI nháp theo bộ rule → bảng review/sửa tay → hộp xác nhận → log hàng loạt, link Jira, lưu worklog id); **không** có bước bảng nhập tay thuần riêng; AI không xếp cuối vì AI core có trước khi roadmap bắt đầu. Sau đó: nút **Cải thiện bằng AI**, học từ lần sửa, share/copy rule (đều trong MVP). Bộ rule (bảng ánh xạ + mẫu tham chiếu + instruction, có phiên bản) có trước story AI nháp. (2) Context **B2**: `logging-rules` + `worklog` (ADR-0028). (3) Mã hoá: **story platform S trước story kết nối Jira**, dời `SecretCipher` + `MasterKeyStore` + AES-GCM của 067 xuống kernel `shared/` với ngữ cảnh tổng quát (loại bí mật + chủ thể), **một** file khoá chủ, `ai-secrets` và worklog cùng dùng; AAD tương thích dữ liệu đã niêm phong của 067 (067 đã chạy thật chưa: cần kiểm chứng; story có kiểm key cũ vẫn mở được); phụ thuộc 067 merge. (4) **Tính năng mới trong MVP (S, sau story AI nháp đầu tiên):** nút icon "Cải thiện bằng AI" cạnh ô instruction: AI sắp xếp lại, tìm lỗ hổng (thiếu/mâu thuẫn/mơ hồ, đối chiếu bảng ánh xạ: vd dự án thiếu ticket cho loại việc họp, mẫu tham chiếu không được nhắc trong format), đề xuất bản tốt hơn; chỉ đề xuất (danh sách vấn đề + so sánh cũ/mới, user Dùng/sửa/bỏ, không tự lưu); AI chỉ sửa instruction văn xuôi, thay đổi bảng có cấu trúc chỉ là gợi ý; nhận bản viết lại = phiên bản rule mới. (5) Mọi ghi Jira có hộp xác nhận; M0 spike chẩn đoán Jira bắt buộc đầu tiên (GZ1, GZ3/GZ4, GZ10/GZ11, deep link worklog), output chỉ mã/số đếm. Dữ kiện mới: AI core ở epic claude-sdk-migration (067 kho bí mật đã implement, 069 provider, 073 key member); số 064–082 đã dùng → story tool này từ **085** | user |
| 2026-12-10 | GATE 3 duyệt lộ trình (`roadmap.md`, 085–100): badge đếm ngày thiếu từ ngày kết nối Jira, không lùi quá tháng trước; cả roadmap bắt đầu sau khi 069 + 073 xong | user |
| 2026-12-11 | Chat tự do (user, sau GATE 3; chưa đổi thứ tự mốc): chat nhiều lần, cách nhau bất kỳ; mỗi tin AI trả **thao tác có cấu trúc** (thêm/sửa/xoá dòng, câu hỏi, hỏi lại, lạc đề), code thực thi, số liệu do code tính. Một luồng liên tục + nút **Chat mới**; luồng cũ chỉ xem, xoá sau **7 ngày**. Nháp thuộc **ngày**, không thuộc luồng; bảng ngày = **Đã log** (chỉ đọc, từ Jira, link) + **Nháp**. **Hỏi đáp trong MVP** → story mới **101**; 095 viết lại. Ví dụ học giữ riêng cả câu chat gốc (~50 gần nhất, xem/xoá được), không theo hạn 7 ngày. Trước 04:00 thiếu ngày → hỏi lại; nháp có phiên bản (chống ghi đè giữa tab); độ trễ mỗi lượt lấy số đo 064 | user |
| 2026-12-11 | Bảng trong chat: worklog (nháp / đã log) trong câu trả lời của bot hiện dạng bảng do code dựng; chỉ xem, là ảnh chụp có giờ + link sang nháp hiện tại; áp dụng cho 095 (dòng vừa thêm/sửa được tô + tổng ngày) và 101 | user |
| 2026-12-11 | Đổi số story **083–099 → 085–101** (dời +2): 083, 084 đã dùng cho bugfix trên `main` (083 hàng bảng Thành viên, 084 khung chuông, merge qua PR #36). Các số trong tài liệu này đã đổi theo, kể cả ở các dòng nhật ký cũ | user |
| 2026-12-15 | Jira của công ty là **Jira Cloud** (`*.atlassian.net`), không phải Server/DC như quyết định Bước 0 (2) giả định: phạm vi thêm **Jira Cloud** (story 102, ADR-0047). Admin chọn Loại Jira (Server/DC hoặc Cloud) cùng địa chỉ; trên Cloud mỗi người kết nối bằng email tài khoản Atlassian + API token (REST v3), mọi tính năng khác như Server/DC. Server/DC giữ nguyên hành vi. OAuth/SSO, API token có scope, nhiều site Jira vẫn ngoài phạm vi | user |
| 2026-12-29 | **Log theo giờ hẹn vào phạm vi** (trước đây ngoài phạm vi): AI vẫn chỉ soạn nháp; người dùng tự hẹn giờ, tới giờ code log các dòng sạch. Kèm sửa ngày trước và sau khi log, title ticket ở nháp. Chi tiết: `docs/product/epics/worklog-auto-log.md` | user |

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

- **Member** (gồm admin): đồng nghiệp trong công ty, đã có tài khoản Bridge Tools (platform), tự có Jira PAT trên Jira DC nội bộ và virtual key LiteLLM (073). Mỗi người chỉ thấy và thao tác dữ liệu của chính mình (bộ rule, nháp, ví dụ sửa, token).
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
| Kết nối Jira | Mỗi người nhập **Jira PAT** (kiểu password, chỉ hiện dạng che, mã hoá bằng kho bí mật dùng chung (tách từ 067, xem 10.4), khuyến nghị hạn ngắn trên form, nút Thay/Xoá), nút kiểm thử; (102) Jira Cloud: admin chọn Loại Jira, mỗi người nhập **email tài khoản Atlassian + API token** (cùng cách lưu, che, Thay/Xoá; email không hiện lại), định danh theo `accountId`; lần đầu lưu → gọi `myself`, **gắn Jira username cố định** vào tài khoản app; token của người Jira khác → từ chối (đổi: admin gỡ liên kết); token hết hạn/bị thu hồi → báo nhập lại, không retry vô hạn; URL Jira do admin đặt; **lệnh chẩn đoán kiểu `github-check` trước tính năng** (phiên bản Jira, PAT, đọc worklog, quyền log, tác giả worklog = chủ token) (GATE 1) | Hiện hạn PAT và nhắc trước khi hết hạn (nếu đọc được, cần kiểm chứng) | OAuth/SSO Jira; API token Cloud có scope; nhiều Jira host (Jira Cloud vào phạm vi từ 2026-12-15, story 102) |
| Đầu vào | **Chat tự do** (2026-12-11): nhiều tin, cách nhau bất kỳ, một tin nhiều việc hoặc một việc qua nhiều tin, nói ngày tự nhiên ("hôm qua", "thứ 6 tuần trước"); một luồng liên tục + nút Chat mới; luồng cũ chỉ xem, xoá sau 7 ngày | Gom dấu vết tự động: Jira transitions/comment, GHES commit/PR, lịch họp | Theo dõi thời gian thực (timer) |
| Soạn nháp | Mỗi tin AI trả **thao tác có cấu trúc** trên nháp (thêm/sửa/xoá/gộp dòng: ticket log, tham chiếu làm việc, thời lượng, ngày, description theo format), **hỏi lại** khi thiếu (giờ, dự án; thiếu ngày thì để ngày của bảng, 202) hoặc từ chối lạc đề; code thực thi, không bịa giờ. Nháp thuộc **ngày**, có phiên bản (chống ghi đè giữa tab); bảng ngày = **Đã log** (chỉ đọc) + **Nháp** (sửa từng ô, thêm/xoá dòng) | Nhiều phương án cho một dòng | **AI tự ghi Jira**; AI tự chọn ticket ngoài bảng ánh xạ / mã user gõ |
| Kiểm trước khi log (code) | Ticket tồn tại + người dùng có quyền log; tham chiếu làm việc có trong description và **khớp mẫu tham chiếu của dự án** (thiếu/không khớp → chặn); tổng giờ ngày = Jira + nháp; cảnh báo log trùng; chặn ngày tương lai; **token vẫn thuộc đúng Jira username đã gắn** (kiểm lại trước mỗi lần log hàng loạt) | | Kiểm tham chiếu có tồn tại trên GHES; token GHES (GATE 1) |
| Log | **Hộp xác nhận** trước khi ghi (số dòng, tổng giờ theo ngày, ticket) → **log hàng loạt**, kết quả theo dòng (thành công / lỗi Jira trả về nguyên văn đã làm sạch); dòng lỗi giữ lại để sửa và log lại; dòng đã log có **link tới worklog** (deep link nếu Jira DC hỗ trợ, không thì link issue); **lưu worklog id** đã tạo (GATE 1) | Sửa/xoá worklog đã log ngay trong tool (cũng qua hộp xác nhận) | (2026-12-29: log theo giờ người dùng tự hẹn đã vào phạm vi, epic worklog-auto-log) Log thay người khác (không có trường chọn người log) |
| Hỏi đáp | **Trong MVP** (2026-12-11): "hôm qua log gì, mấy giờ", tổng tuần/tháng/ticket, ngày thiếu, "dự án X log vào đâu"; AI chỉ rút tham số, **code** đọc Jira/bộ rule và trả lời; worklog trong câu trả lời (cả 095 lẫn 101) hiện dạng **bảng chỉ xem** do code dựng (ảnh chụp có giờ, dòng Tổng, link Jira, link sang nháp hiện tại); chỉ dữ liệu của chính mình | Câu hỏi tự do ngoài danh sách | Hỏi về worklog của người khác |
| Cải thiện instruction | Nút icon "Cải thiện bằng AI" cạnh ô instruction: danh sách vấn đề + so sánh cũ/mới, Dùng/sửa/bỏ, không tự lưu; chỉ sửa văn xuôi, thay đổi bảng chỉ là gợi ý; nhận = phiên bản rule mới (GATE 2) | | AI tự sửa bảng ánh xạ |
| Bộ rule | Bảng ánh xạ có cấu trúc (gồm **mẫu tham chiếu** theo dự án, dạng mẫu có chỗ trống, không regex; đi theo khi copy) + instruction văn xuôi; nhiều bộ rule mỗi người | Theo dõi bản gốc rule (đồng bộ khi chủ sửa) | Rule do admin áp xuống bắt buộc |
| Share rule | Bật/tắt share cho **mọi member**; người khác **copy** (bản chụp) | Theo dõi gốc; share theo nhóm | Share ví dụ sửa, token |
| Học từ lần sửa | Lưu cặp (nháp AI → bản đã sửa) **riêng tư**, đưa làm few-shot cho lần sau; **cuối MVP** | Xem/xoá ví dụ; chọn ví dụ theo độ giống | Fine-tune model; gom ví dụ của nhiều người |
| Giờ và lịch | Tổng ngày live; lịch tuần/tháng đánh dấu ngày < 7h; giờ VN; T7/CN không tính thiếu; ngày nghỉ tự đánh dấu; log bù mọi ngày quá khứ | Lịch nghỉ tự động (lễ, nghỉ phép từ hệ thống HR) | Trần giờ/ngày; tính lương/OT |
| Nhắc | Badge sidebar đếm số ngày thiếu; **tiêu đề tab nhấp nháy** (vd "(2) Thiếu log") + **banner trong trang** tới giờ mỗi người đặt, khi còn tab mở; Web Notification chỉ tự bật khi origin an toàn (admin qua `localhost`) (GATE 1) | Email/Teams | HTTPS trong LAN (bỏ khỏi lộ trình này, GATE 1); nhắc khi không có tab nào mở (push server) |
| AI | Qua AI core dùng chung (provider `anthropic-api`, 069), key của người đang dùng (073), kết quả JSON theo schema | | Gọi `claude -p` hay API riêng trong tool |
| Báo cáo | | Tổng giờ theo dự án/tuần cho chính mình | Báo cáo quản lý/xếp hạng giữa người |

## 5. Ràng buộc

**Kỹ thuật**
- Server là laptop Windows của admin, chạy nền khi admin đăng nhập (ADR-0026, `docs/product/epics/platform.md` "Rủi ro đã chấp nhận"); member chỉ dùng được khi máy bật. Nhắc qua tab trình duyệt nên cũng phụ thuộc server sống.
- Truy cập LAN **chỉ HTTP** (rủi ro đã chấp nhận ở GATE 2 platform, `docs/product/epics/platform.md` dòng 13, 246): mật khẩu, cookie, virtual key **và từ nay Jira PAT** đi dạng rõ trong LAN. GATE 1: bỏ HTTPS khỏi lộ trình này; **rủi ro đã chấp nhận** thêm: trộm cookie phiên qua HTTP trong LAN → kẻ trộm log work được dưới tên nạn nhân (không lấy được token, không chọn được người log khác).
- Gọi AI chỉ qua AI core (port của package `ai-core` — 066, trên branch chưa merge — provider 069); không gọi AI thật trong test; Jira là **hệ ngoài mới** → port (ACL, đề xuất tên `JiraGateway`) + fake trong `apps/app/src/tools/<tool>/test-harness/` (ở đây `<tool>` = `worklog-assistant`, chưa tạo) trước, adapter thật sau (`CLAUDE.md`).
- Cơ chế mã hoá của 067 (context `ai-secrets`, ADR-0040, trên branch chưa merge) gắn chặt AI; Jira PAT dùng lại nó → phần mã hoá + khoá chủ phải là **thứ dùng chung của nền tảng** (GATE 2: story platform S, mục 10.4) (`shared/` hoặc `contexts/` gốc, ADR-0028 mục 2: ≥ 2 tool/ngữ cảnh dùng → đưa xuống). Nếu 035 đặt nó bên trong context AI thì cần một bước tách (chạm platform).
- Badge sidebar: shell đã hỗ trợ `useBadge` cho mục nav (`apps/app/web/src/app/shell/Sidebar.tsx:16-20`) → dùng lại.
- Giờ VN cố định (UTC+7, không DST); lưu thời gian ISO UTC qua `Clock` (ADR-0008); "ngày làm việc" là ngày lịch theo giờ VN.
- Migration: một chuỗi toàn app, chỉ thêm file mới (ADR-0008).

**Dữ liệu**
- Mô tả công việc, tên ticket, bộ rule đi qua LiteLLM tới nhà cung cấp model — cùng chính sách đã áp cho prompt-coach (platform G7). Không đưa dữ liệu công ty vào truy vấn web.
- Jira PAT mang **toàn bộ quyền Jira của chủ token** (không giới hạn phạm vi; xem R2). Server giải mã được → admin về kỹ thuật lấy được PAT của đồng nghiệp. User xác nhận (GATE 1): LAN công ty, không có quy định riêng → **được phép**. Câu chữ trên form: "Token được mã hoá khi lưu. Admin server cam kết không truy cập token của bạn." — không ghi câu hàm ý admin không thể đọc.
- Bộ rule share cho mọi member chứa mã ticket, tên repo, từ khoá dự án — nội bộ công ty, nhưng member không thuộc dự án cũng thấy (chấp nhận theo quyết định 6; nêu ở phản biện R6).

**Quan hệ với cái đã có**
- Dùng lại: shell + registry + quyền `{ tool, access }` (ADR-0017), `viewerOf` (Identity & Access), kho bí mật (067, tách xuống kernel), key member (073), AI core (069), SSE tín hiệu thay đổi (052) để badge cập nhật, SQLite + migration, markdown an toàn (ADR-0014) nếu hiển thị lỗi/nội dung Jira.
- Không phụ thuộc context của translator (Tracking, Translation, Notification); không import `tools/translator` (ADR-0028).
- `gh` của admin trên server và GHES nói chung: **không** dùng (GATE 1: tham chiếu chỉ kiểm khớp mẫu, không kiểm tồn tại).

## 6. Dữ kiện / Giả định / Cần kiểm chứng

### 6.1 Dữ kiện (có nguồn)

| # | Dữ kiện | Nguồn |
|---|---|---|
| D1 | PAT có từ Jira Core/Software **8.14**; mặc định tối đa 10 token/người, mỗi token đặt hạn riêng; ở Data Center, sysadmin Jira xem và thu hồi được mọi token | [Atlassian: Using Personal Access Tokens](https://confluence.atlassian.com/enterprise/using-personal-access-tokens-1026032365.html), [Jira Software 8.14.x release notes](https://confluence.atlassian.com/display/JIRASOFTWARE/JIRA+Software+8.14.x+release+notes) |
| D2 | **Notifications API chỉ chạy trong secure context** (HTTPS hoặc `localhost`); Chrome và Firefox không cho xin quyền thông báo trên origin không an toàn | [MDN: Notifications API](https://developer.mozilla.org/en-US/docs/Web/API/Notifications_API), [caniuse: secure context required](https://caniuse.com/mdn-api_notification_secure_context_required), [Chromium intent to deprecate](https://groups.google.com/a/chromium.org/g/blink-dev/c/IVgkxkRNtMo) |
| D3 | App mở LAN chỉ HTTP (rủi ro đã chấp nhận) | `docs/product/epics/platform.md` dòng 13, 246; story 032 |
| D4 | (Không áp dụng: GATE 1 xác nhận công ty dùng Jira lõi, không Tempo. Giữ làm bối cảnh.) Khi có plugin Tempo Timesheets, kỳ (period) đã đóng chặn log/sửa worklog; lỗi API dạng "Time sheet must be open for period"; Tempo có REST riêng (`/rest/tempo-timesheets/4/worklogs`) | [Tempo DC: mở/đóng kỳ](https://help.tempo.io/timesheets-dc/latest/manually-opening-and-closing-timesheet-periods-tem), [Tempo KB: tạo worklog cho một khoảng thời gian](https://help.tempo.io/kb/latest/creating-worklogs-for-a-period-of-time-using-the-t), [Atlassian Community: lỗi period](https://community.atlassian.com/t5/Jira-questions/error-message-quot-quot-Time-sheet-must-be-open-for-period-quot/qaq-p/2842719) |
| D5 | Shell đã có badge trên mục nav | `apps/app/web/src/app/shell/Sidebar.tsx:16-20` |
| D6 | Số story lớn nhất đang dùng: 082 (064–082 thuộc epic claude-sdk-migration) | branch `origin/claude/jolly-gates-8ges7d`: `features/082-litellm-check-alias-model` |
| D8 | 067 đã implement: `SecretCipher` (`SealContext` field `token`\|`base_url`, owner `AiKeyOwner`), `MasterKeyStore` (file `<dataDir>/secrets/ai-master.key`), AES-256-GCM với AAD `bt-ai:v1:<field>:<owner>`; chưa kiểm trên Windows thật (AC-20) | branch trên: `contexts/ai-secrets/`, ADR-0040 (mục "Ghi nhận khi triển khai") |
| D7 | Server chỉ sống khi admin đăng nhập laptop | ADR-0026; `docs/product/epics/platform.md` dòng 248 |

### 6.2 Giả định (mức rủi ro, cách kiểm)

| # | Giả định | Rủi ro | Cách kiểm |
|---|---|---|---|
| GZ1 | Jira DC của công ty ≥ 8.14 và **PAT được bật/cho phép** (admin Jira có thể giới hạn) | **Cao** (không có PAT = không có tool theo hướng đã chốt) | Lệnh chẩn đoán (M0): gọi `serverInfo`/`myself` bằng PAT, in phiên bản + mã HTTP, không in token |
| GZ2 | ~~Log work đi qua API worklog chuẩn của Jira~~ → **Xác nhận (GATE 1):** công ty dùng **Jira lõi** (nút Log work mặc định), không Tempo/plugin | Đã đóng | Chẩn đoán M0 vẫn ghi thử một worklog trên ticket thử để xác nhận endpoint |
| GZ3 | Đọc được **mọi worklog của chính mình theo ngày** (gồm log tay) đủ nhanh cho tổng ngày và lịch tháng | **Cao** (tổng 7h và lịch sai thì mất lý do tồn tại). Cách phổ biến: JQL `worklogAuthor`/`worklogDate` ra danh sách issue, rồi đọc worklog từng issue và lọc theo tác giả + ngày — số request tăng theo số ticket; ticket "chỉ để log work" của dự án B có thể chứa **rất nhiều** worklog của cả team | Chẩn đoán đo trên Jira thật: số request + thời gian cho 1 ngày và 1 tháng; xác nhận JQL `worklogAuthor`/`worklogDate` chạy trên bản DC của công ty (nguồn chỉ là cộng đồng, chủ yếu Cloud: [Atlassian Community](https://community.atlassian.com/t5/Jira-questions/Recommended-way-to-get-my-own-worklogs-through-the-REST-API/qaq-p/2514784)) |
| GZ4 | "Ngày" của worklog trên Jira khớp ngày theo giờ VN mà tool tính | **Cao** (worklog lệch ngày ở ranh giới nửa đêm → ngày đủ giờ bị đánh dấu thiếu, hoặc ngược lại). Trường `started` có múi giờ; JQL `worklogDate` có thể theo múi giờ của profile Jira người dùng (có thể đặt giờ Nhật) — **cần kiểm chứng** | Chẩn đoán: log thử một worklog lúc 23:30 giờ VN trên ticket thử, đọc lại qua cả hai đường |
| GZ5 | Ticket "chỉ để log work" (kiểu B) luôn **cho log** (không ở trạng thái đóng/không sửa được, có quyền Work On Issues, time tracking bật) | Trung bình | Kiểm khi lưu bảng ánh xạ + ở bước kiểm trước khi log; lỗi Jira hiện theo dòng (quyết định 9) |
| GZ6 | AI chọn đúng ticket trong bảng ánh xạ đủ thường để < 3 phút/ngày (G2) mà không cần ví dụ sửa ngay từ đầu | Trung bình | Dùng thật vài ngày trước khi làm "học từ lần sửa"; đo G3 tuần đầu |
| GZ7 | Đồng nghiệp **chấp nhận đưa Jira PAT** cho server do admin chạy, qua HTTP. Chính sách công ty: **được phép** (user xác nhận GATE 1); còn lại là mức chấp nhận của từng người | Trung bình (hạ từ cao) | Hỏi 2–3 đồng nghiệp khi tới cổng dùng thật; đếm số người nhập token |
| GZ10 | API worklog Jira lõi **ghi tác giả = chủ token**, bỏ qua trường author gửi kèm → không ai log được dưới tên người khác nếu token đúng người | **Cao** (nền của biện pháp "chặn log cho người khác", GATE 1) | Spike M0: gửi kèm author khác khi ghi worklog thử, đọc lại tác giả |
| GZ11 | `myself` trả về một định danh Jira **ổn định** để gắn vào tài khoản app (username có thể đổi; có `key`/`name` riêng) | Trung bình | Spike M0: ghi các trường `myself` trả về; analyst chọn trường gắn (cần kiểm chứng, không đoán) |
| GZ8 | Một Jira host cho mọi member | Thấp | Hỏi khi tới story cấu hình |
| GZ9 | "Cảnh báo log trùng" làm được bằng luật đơn giản (cùng ticket + cùng ngày + thời lượng/description gần giống) | Thấp | Analyst chốt luật; chỉ cảnh báo, không chặn |

### 6.3 Cần kiểm chứng (kiến thức chung, chưa xác nhận trên môi trường thật)

- Endpoint ghi worklog của Jira DC (REST v2, `POST /rest/api/2/issue/{key}/worklog`) và các tham số (`started`, `timeSpentSeconds`, `comment`, cách điều chỉnh remaining estimate) — đọc tài liệu REST của đúng phiên bản Jira công ty, thử trên ticket thử.
- Kiểm "có quyền log" trước khi ghi: có endpoint quyền (`mypermissions`) hay chỉ biết khi ghi thử — không đoán; chẩn đoán xác nhận.
- Đọc hạn của PAT qua API được không (để nhắc hết hạn).
- Lỗi khoá kỳ: Jira lõi không có khái niệm kỳ (công ty không dùng plugin, GATE 1); nếu Jira vẫn trả lỗi (quyền, trạng thái ticket) thì hiển thị nguyên văn theo dòng (quyết định 9).
- Deep link tới đúng một worklog trên Jira DC (vd tham số URL làm nổi worklog trên trang issue) có hay không — kiểm ở M0; không có thì link issue (GATE 1).
- `myself` trả trường nào làm định danh ổn định (GZ11); API worklog bỏ qua author gửi kèm (GZ10).
- Giới hạn tốc độ/khóa tài khoản do gọi API nhiều (Jira DC có thể bật rate limiting) — kiểm khi đo GZ3.
- Độ trễ mỗi lượt gọi AI qua LiteLLM (anthropic-api): chưa có số; lấy số đo của 064 trước 095 — trải nghiệm chat cần vài giây, không phải ~100 giây như `claude -p`.
- Chi phí: mỗi tin chat = một lần gọi tính vào key người dùng; chưa có số liệu giá thật để ước lượng chi phí/ngày.
- (Đóng ở GATE 1: bỏ HTTPS, không nhờ IT chính sách trình duyệt; Web Notification chỉ khi origin an toàn.)

## 7. Phản biện

**R1 — Web Notification không chạy cho member trên HTTP (đã xử lý ở GATE 1).** Notifications API chỉ có trong secure context (D2). User chốt: bỏ HTTPS khỏi lộ trình; MVP nhắc bằng badge + tiêu đề tab nhấp nháy + banner trong trang; Web Notification chỉ tự bật khi origin an toàn (admin trên `localhost`). Hệ quả còn lại: member chỉ được nhắc khi **đang mở tab**, và tiêu đề tab chỉ thấy được khi tab không bị ẩn trong nhóm/thu nhỏ — xem R9.

**R2 — Jira PAT nặng hơn virtual key (giảm nhẹ đã chốt, GATE 1).** PAT là toàn quyền Jira của người đó; đi dạng rõ qua HTTP; admin về kỹ thuật giải mã được. User xác nhận được phép. Biện pháp MVP (không cắt): khuyến nghị hạn ngắn, mã hoá khi lưu, không vào log/response/lỗi, Thay/Xoá, tập endpoint cố định, hết hạn → nhập lại không retry vô hạn, câu chữ trung thực trên form. **Chặn log cho người khác:** gắn định danh Jira từ `myself` vào tài khoản app, từ chối token của người khác, trình duyệt không gửi token/username Jira, không có trường chọn người log, kiểm lại trước mỗi lần log hàng loạt. Biện pháp này chỉ đứng vững nếu **GZ10** đúng (API bỏ qua author gửi kèm) → đưa vào spike M0. Rủi ro còn lại đã chấp nhận: trộm cookie phiên qua HTTP → log work dưới tên nạn nhân; hộp xác nhận không chặn được kẻ trộm phiên, nhưng worklog id được lưu nên dấu vết tìm lại được.

**R3 — Nền móng của mục tiêu nằm ở việc đọc worklog, không ở AI.** Mọi mục tiêu (G1, tổng ngày, lịch, cảnh báo trùng, badge) dựa vào GZ3 + GZ4 (đọc đủ, đúng ngày, đủ nhanh). Vẫn là rủi ro kỹ thuật lớn nhất, phải là spike M0 cùng GZ1, GZ10, GZ11 và deep link worklog, trước mọi story UI.

**R4 — MVP to (tăng nhẹ sau GATE 1).** GATE 1 thêm: liên kết định danh Jira, hộp xác nhận, lưu worklog id + link, mẫu tham chiếu trong bộ rule; bớt: kiểm GHES, HTTPS, Tempo. Ước sơ bộ vẫn 10–14 story S/M (chỉ để cân). **Hướng đơn giản hơn đạt phần lớn mục tiêu sớm:** walking skeleton **không AI** — bảng dòng nhập tay (ticket log, tham chiếu theo mẫu, giờ, description có khuôn) + tổng ngày từ Jira + xác nhận + log hàng loạt + lịch ngày thiếu. Giải P1, P3, một phần P2/P4 và kiểm chứng R3 bằng dùng thật; AI soạn nháp lắp lên sau như "đổ dòng vào bảng". Để chế độ `options` so sánh.

**R5 — Học từ lần sửa cần dữ liệu và bộ rule ổn định.** Giữ trong MVP, xếp cuối (user chốt). Ví dụ nên gắn với bộ rule/phiên bản và bị loại khi rule đổi; lưu cặp nháp/sửa **từ story log đầu tiên** (rẻ) để có dữ liệu thật và đo G3.

**R6 — Share cho mọi member.** Rule của dự án lộ cho member ngoài dự án (mã ticket, tên repo, từ khoá, giờ thêm mẫu tham chiếu chứa URL GHES nội bộ). Giảm nhẹ rẻ: xem trước nội dung sẽ share; tắt share bất cứ lúc nào (bản đã copy vẫn ở lại — người dùng cần biết).

**R7 — Mẫu tham chiếu (đã xử lý ở GATE 1).** Kiểm khớp mẫu là quyết định thuần code, không cần GHES. Rủi ro còn lại nhỏ: mẫu "thân thiện" phải đủ diễn đạt URL issue GHES lẫn `org/repo#123`; AI phải điền tham chiếu đúng mẫu vào description (code chặn nếu sai, nên lỗi này chỉ tốn thời gian, không ghi sai).

**R8 — Trùng với thứ đã có?** (Hạ xuống sau GATE 1: không Tempo.) Theo hiểu biết chung, Jira lõi xem worklog theo từng issue, không có màn timesheet theo ngày cho từng người (cần kiểm chứng trên bản Jira của công ty: hỏi user có dùng filter/dashboard nào thay thế không) → nhiều khả năng lịch/tổng ngày trong tool là giá trị thật, không trùng.

**R9 — Nhắc chỉ khi tab mở và server sống.** Người hay quên log cũng dễ không mở tab. Tín hiệu mạnh nhất trong MVP vẫn là "mở app là thấy ngày thiếu". Đo G1 sẽ cho biết đủ hay phải kéo kênh ngoài (email/Teams) lên.

**R10 — Hộp xác nhận và mục tiêu < 3 phút.** Xác nhận thêm một bước mỗi lần log; hợp lý vì ghi Jira không hoàn tác được trong tool. Để không ăn vào G2: một hộp cho cả lô (không xác nhận từng dòng), tóm tắt đọc lướt được (số dòng, tổng giờ theo ngày, ticket).

## 8. Đề xuất thuật ngữ (chưa thêm vào `ubiquitous-language.md`)

| Thuật ngữ (VN) | Tên trong code (đề xuất) | Nghĩa |
|---|---|---|
| Worklog | `Worklog` | Một lần ghi giờ trên Jira (đã tồn tại trên Jira, gồm cả log tay) |
| Bản nháp log | `WorklogDraft` | Tập dòng AI soạn (hoặc người dùng nhập) cho một hoặc nhiều ngày, chưa ghi Jira |
| Dòng nháp | `DraftEntry` | Một dòng: ticket log, tham chiếu làm việc, ngày, thời lượng, description |
| Ticket log | `LogTicket` | Ticket Jira nhận worklog (kiểu A: chính ticket làm; kiểu B: ticket "chỉ để log work") |
| Tham chiếu làm việc | `WorkReference` | Nơi việc thật diễn ra (Jira key, URL issue GHES, `org/repo#123`…), phải khớp mẫu tham chiếu của dự án |
| Bộ rule | `RuleSet` | Bảng ánh xạ + instruction của một người; share được dạng bản chụp |
| Bảng ánh xạ | `ProjectMapping` | Một dòng: dự án, kiểu A/B, ticket log mặc định, ticket theo loại việc, dấu hiệu nhận diện, mẫu tham chiếu |
| Mẫu tham chiếu | `ReferencePattern` | Mẫu có chỗ trống thân thiện (vd `ABC-{số}`, `org/repo#{số}`, URL issue GHES), không phải regex; tool chỉ kiểm khớp |
| Liên kết Jira | `JiraIdentityLink` | Định danh Jira (từ `myself`) gắn cố định với tài khoản app khi lưu token lần đầu; chỉ admin gỡ |
| Worklog đã tạo | `CreatedWorklog` | Worklog id + ticket + ngày + giờ do tool ghi, lưu để link và (sau MVP) sửa/xoá |
| Ví dụ sửa | `CorrectionExample` | Bộ ba câu chat gốc → nháp AI → bản người dùng đã log, riêng tư, dùng làm few-shot; giữ riêng (~50 gần nhất), không theo hạn của lịch sử chat |
| Luồng chat | `ChatThread` | Chuỗi tin giữa người dùng và AI; một luồng hiện hành, Chat mới mở luồng khác; luồng cũ chỉ xem, xoá sau 7 ngày |
| Thao tác nháp | `DraftOperation` | Kết quả có cấu trúc AI trả cho một tin (thêm/sửa/xoá/gộp dòng, hỏi lại, câu hỏi, lạc đề); code thực thi |
| Ngày thiếu giờ | `ShortDay` | Ngày làm việc (không T7/CN, không ngày nghỉ đã đánh dấu, không tương lai) có tổng worklog < 7h |
| Ngày nghỉ | `DayOff` | Ngày người dùng tự đánh dấu không tính thiếu |

Bounded context đề xuất (tên tạm): **Worklog** (nháp, kiểm, log, ngày/giờ) và có thể tách **Logging Rules** (bộ rule, share, ví dụ sửa) — để `options`/analyst quyết. Port ACL `JiraGateway` thuộc tool.

## 9. Câu hỏi mở

Năm câu của discovery đã trả lời ở GATE 1; hai câu còn lại (một định danh Jira một tài khoản; nhiều mẫu tham chiếu, khớp một là đủ) đã chốt khi duyệt GATE 1 (Nhật ký quyết định). Câu hỏi của phương án: cuối mục 10.

## 10. Phương án (chế độ `options`, sau GATE 1)

### 10.1 Điểm chung của mọi hướng (không phải lựa chọn)

- **M0 spike chẩn đoán Jira, bắt buộc, trước mọi story UI.** Là một lệnh chạy được (kiểu `github-check`), đi qua port `JiraGateway` + fake, bằng PAT của người chạy. Lệnh in mã HTTP và số đếm, không in token hay nội dung. Đầu ra cụ thể:
  - GZ1: phiên bản Jira và trạng thái PAT.
  - GZ11: các trường `myself` trả về.
  - GZ3: số request và thời gian để đọc worklog của mình cho 1 ngày và cho 1 tháng, gồm cả ticket kiểu B có nhiều worklog.
  - GZ4: worklog ghi lúc 23:30 giờ VN rơi vào ngày nào khi đọc qua `started` và khi đọc qua JQL.
  - GZ10: ghi worklog có gửi kèm author khác, rồi đọc lại xem tác giả là ai.
  - Có deep link tới đúng worklog hay không.
  - Lỗi trả về khi ticket đóng hoặc không có quyền.

  Nếu M0 fail ở GZ1, GZ3 hoặc GZ10 thì dừng và replan.
- **Trong MVP ở mọi hướng:** share rule (quyết định 8) và học từ lần sửa (quyết định 7, xếp cuối). Các hướng chỉ khác nhau ở **thứ tự**.
- **Lưu cặp nháp/sửa từ story AI đầu tiên:** rẻ, không có UI. Story "học từ lần sửa" ở cuối MVP chỉ thêm phần dùng làm few-shot. Có dữ liệu thì đo được G3 ngay từ tuần đầu có AI.
- **Bảo vệ PAT và chặn log cho người khác:** liên kết định danh Jira (một định danh chỉ gắn một tài khoản app), xác nhận trước khi ghi, lưu worklog id. Các mục này nằm trong story kết nối và story log đầu tiên, không cắt.
- Cần mã hoá bí mật dùng chung (mục 10.4) trước story kết nối Jira.

### 10.2 (a) Cắt lát: ba hướng

**Hướng A — Walking skeleton không AI, rồi lắp AI.**

Thứ tự: M0
→ kết nối Jira (PAT, liên kết định danh)
→ tổng ngày + lịch tháng đánh dấu ngày thiếu + ngày nghỉ (chỉ đọc)
→ bộ rule tối thiểu (bảng ánh xạ + nhiều mẫu tham chiếu) + bảng dòng **nhập tay** + kiểm + xác nhận + log hàng loạt + link worklog
→ **cổng dùng thật 1** (người dùng tự log cả tuần qua tool)
→ AI nháp từ ô chat, đổ dòng vào cùng bảng (lưu cặp nháp/sửa từ đây)
→ instruction văn xuôi + cảnh báo trùng
→ nhắc (badge, tiêu đề tab, banner)
→ share/copy bộ rule
→ học từ lần sửa
→ cổng dùng thật 2 (G1–G3).

Hai ghi chú:
- Badge chỉ là một con số lấy từ lịch nên có thể kéo lên ngay sau story lịch. Đây là bản rẻ của Hướng C bên trong Hướng A.
- Khi AI chưa có, bảng nhập tay là lối dùng duy nhất. Sau đó bảng vẫn ở lại làm chỗ review và sửa nháp AI, nên không bị vứt đi.

**Hướng B — AI nháp ngay từ đầu.**

Thứ tự: M0
→ kết nối Jira
→ bộ rule (bảng ánh xạ, mẫu, instruction)
→ chat → nháp AI → bảng review → kiểm + xác nhận + log
→ tổng ngày + lịch
→ **cổng dùng thật 1**
→ nhắc
→ share
→ học từ lần sửa.

Trải nghiệm đúng hình dung ngay từ lần dùng đầu. Đổi lại, lần dùng thật đầu tiên đến muộn hơn. Lỗi đọc/ghi Jira và lỗi chất lượng AI xuất hiện cùng lúc, khó tách nguyên nhân. Bộ rule phải đầy đủ trước khi dùng được gì.

**Hướng C — Chỉ đọc trước (lịch + nhắc), ghi sau.**

Thứ tự: M0
→ kết nối Jira (chỉ đọc)
→ tổng ngày + lịch + badge + nhắc
→ **cổng dùng thật 1** (người dùng vẫn log tay trên Jira, tool chỉ báo ngày thiếu)
→ bảng nhập tay + log
→ AI
→ share
→ học.

Đường ra giá trị nhanh nhất cho P1/P3, và chưa có rủi ro ghi Jira. Nhưng P2/P4 (nhiều thao tác, quên rule), tức lý do chính user muốn "AI bot", chưa được chạm. Nếu dừng ở cổng 1 thì tool chỉ là một lời nhắc.

### 10.3 So sánh

| | A — skeleton không AI | B — AI ngay | C — chỉ đọc trước |
|---|---|---|---|
| Giá trị tới sớm nhất | Sau ~5 story (M0, kết nối, lịch, bảng + log): log nhiều ticket một lần, thấy tổng 7h, ngày thiếu. Giải P1, P3, một nửa P2, P4 phần ticket/mẫu | Sau ~6–7 story: đủ trải nghiệm "kể lại → nháp → log" | Sau ~3–4 story: biết ngày thiếu, được nhắc; vẫn log tay trên Jira |
| Rủi ro | AI tới muộn hơn B khoảng 1–2 story; bảng nhập tay có thể bị cảm nhận là "lại một form Jira" (cổng 1 sẽ trả lời) | Hai rủi ro lớn (đọc worklog R3, chất lượng AI GZ6) rơi vào cùng một cổng; nháp AI cần bộ rule đầy đủ mới đúng → nhiều story trước khi dùng được | Ghi Jira (GZ10, xác nhận, lỗi theo dòng) được kiểm muộn nhất; giá trị cốt lõi (AI) tới muộn nhất |
| Chi phí tương đối (cả MVP) | Trung bình. Tổng gần như B; bảng nhập tay vốn cần cho review nên không thừa | Trung bình, nhưng làm lại nhiều hơn nếu M0 hoặc cổng 1 lộ vấn đề đọc worklog | Trung bình–cao. Thêm một vòng dùng thật chỉ đọc; nhắc làm trước khi biết thói quen log qua tool |
| Khó đảo ngược | Thấp. Thứ tự đổi được ở mỗi mốc | Trung bình. Hình dạng bộ rule chốt sớm theo nhu cầu prompt, trước khi có dữ liệu dùng thật | Thấp |
| Học từ lần sửa / share (trong MVP) | Cuối MVP; có dữ liệu cặp nháp/sửa từ story AI đầu tiên | Cuối MVP; có dữ liệu sớm nhất | Cuối MVP; dữ liệu ít nhất lúc tới lượt |

### 10.4 (c) Mã hoá bí mật thành thành phần dùng chung của platform

**Hiện trạng (cập nhật GATE 2, dữ kiện D8):** AI core chuyển sang epic claude-sdk-migration; kho bí mật AI là **067**, đã implement trên branch chưa merge (`contexts/ai-secrets/`, ADR-0040), gắn chặt AI (`SealContext` chỉ có `token`/`base_url`, chủ thể `AiKeyOwner`). Giả định "034/035 đã xong" ở Bước 0 nay đọc là: **069 + 073 xong** trước story AI nháp.

**Quyết định GATE 2 (user):**

1. **Story platform cỡ S, đặt trước story kết nối Jira:** dời `SecretCipher` + `MasterKeyStore` + adapter AES-GCM xuống kernel `shared/` với ngữ cảnh tổng quát (loại bí mật + chủ thể); dùng chung **một** file khoá chủ; `ai-secrets` và worklog cùng dùng. Phụ thuộc 067 merge.
2. **Điều kiện:** định dạng AAD tương thích dữ liệu đã niêm phong của 067. **Cần kiểm chứng:** 067 đã chạy thật/lưu key trên máy công ty chưa; story phải có kiểm "giá trị đã niêm phong theo định dạng 067 vẫn mở được".
3. **ADR:** bổ sung hoặc thay ADR-0040 cho kho bí mật dùng chung (phạm vi loại bí mật, AAD, một khoá chủ, mất khoá chủ áp mọi loại).
4. **Điểm chạm platform khác** (ghi để roadmap tính):
   - **Admin gỡ liên kết định danh Jira.** Cần một thao tác chỉ admin làm. Context Identity & Access không được import tool, nên khuyến nghị đặt thao tác này trong tool: route `adminOnly` của worklog-assistant, có một mục quản trị nhỏ trong tool hoặc một lệnh CLI của tool. Không thêm vào màn Thành viên (033/063) trừ khi registry có cơ chế cho tool góp mục vào menu.
   - **Ô nhập Jira PAT đặt ở trang của tool**, không ở "Tài khoản của tôi" của platform. Lý do: trang Tài khoản thuộc nền tảng, nếu đặt ở đó thì nền tảng phải biết đến Jira.
   - **Khi khoá tài khoản (033):** liên kết và PAT vẫn giữ; app chặn mọi request của người bị khoá nên không có lần ghi Jira nào xảy ra.

### 10.5 (b) Ranh giới context

| | B1 — một context `worklog` | B2 — tách `logging-rules` + `worklog` |
|---|---|---|
| Nội dung | Bộ rule, share/copy, nháp, kiểm, log, worklog đã tạo, ngày nghỉ, ví dụ sửa, liên kết Jira | **Logging Rules:** bộ rule, bảng ánh xạ, mẫu tham chiếu, instruction, share/copy, phiên bản rule. **Worklog:** liên kết Jira, nháp, kiểm, log, worklog đã tạo, ngày nghỉ, ví dụ sửa (gắn ID + phiên bản rule) |
| Ưu | Ít port và ít đường nối; story đầu nhanh hơn | Vòng đời khác nhau được tách rõ. Rule có chủ, có share, có bản chụp khi copy, có phiên bản. Worklog chỉ cần một **bản chụp rule theo ID + phiên bản** lúc soạn và lúc kiểm, đọc qua port (đúng luật "context không import domain của nhau"). Phiên bản rule là thứ R5 (loại ví dụ cũ) và G3 (đứt chuỗi khi đổi rule) đều cần |
| Nhược | Share/copy và phiên bản rule dễ trộn vào logic log; tách sau phải dời code + đổi chủ bảng | Thêm một port đọc (vd `RuleSetReader`) + adapter ở composition root; story bộ rule và story log phải thống nhất hình dạng bản chụp |
| Khó đảo ngược | Trung bình. Bảng không đổi tên được (migration đã merge không sửa, ADR-0008), nên khi tách thì context mới vẫn giữ bảng cũ, tên lệch | Thấp. Gộp lại sau chỉ là dời code |

Khuyến nghị: **B2**. Ví dụ sửa nằm ở Worklog vì nó sinh ra từ việc log. Port `JiraGateway` đặt ở `tools/<tool>/shared/` (ADR-0028), vì cả việc kiểm ticket khi lưu bảng ánh xạ lẫn việc log đều dùng. Quyết định cuối do analyst của story bộ rule đầu tiên chốt, có thể ghi ADR nếu đổi luật.

### 10.6 Khuyến nghị

**Hướng A + B2 + đưa mã hoá xuống kernel (10.4).** Lý do (khuyến nghị lúc trình GATE 2; user chọn Hướng C điều chỉnh, xem Nhật ký):

1. **Rủi ro lớn nhất là đọc worklog (R3), không phải AI.** Hướng A kiểm R3 bằng dùng thật sớm nhất mà vẫn ghi được Jira (tức kiểm luôn GZ10 và xác nhận). Hướng C kiểm R3 sớm hơn chút nhưng để việc ghi tới muộn.
2. **Bảng dòng không bị bỏ.** Đây là màn review nháp AI về sau. Vì vậy skeleton không AI gần như không tốn thêm so với B, mà tách được hai nguồn lỗi (Jira và AI) ra hai cổng.
3. **Ràng buộc MVP vẫn giữ.** Share rule và học từ lần sửa vẫn trong MVP, xếp sau AI nháp. Dữ liệu cặp nháp/sửa được thu từ story AI đầu tiên, nên khi tới lượt "học" đã có dữ liệu thật.
4. **Kéo badge lên ngay sau lịch** (nó rẻ) để lấy phần giá trị của Hướng C mà không phải trả chi phí của C.

**Cái khó đảo ngược cần chốt sớm:**
- chỗ đặt kho bí mật (10.4);
- hình dạng liên kết định danh Jira (một định danh, một tài khoản);
- bản chụp rule theo phiên bản (B2).

Thứ tự story trong Hướng A thì đảo được.

### 10.7 Câu hỏi cho user (GATE 2)

1. Chọn hướng cắt lát: **A** (khuyến nghị), B hay C?
2. Mã hoá dùng chung: sửa phạm vi 035 hay story tách sau? (Đã trả lời GATE 2: 035 thay bằng 067 đã làm → story platform S tách xuống kernel.)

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
