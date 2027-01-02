# Lộ trình — Worklog Assistant

- Trạng thái: approved (GATE 3, 2026-12-10)
- Ngày: 2026-12-10
- Vision, phạm vi, phương án: [vision.md](vision.md) (GATE 2: Hướng C điều chỉnh, context B2, kho bí mật xuống kernel)

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-10 | GATE 2: thứ tự **đọc trước → ghi bằng AI ngay**, không có bước bảng nhập tay thuần riêng; sau đó Cải thiện bằng AI, học từ lần sửa, share/copy (đều trong MVP); bộ rule có phiên bản trước AI nháp; context `logging-rules` + `worklog`; story platform S dời kho bí mật 067 xuống kernel trước story kết nối Jira; mọi ghi Jira có hộp xác nhận; M0 spike Jira bắt buộc đầu tiên, output chỉ mã/số đếm | user |
| 2026-12-10 | Số story từ **083** (064–082 đã dùng ở epic claude-sdk-migration, branch `origin/claude/jolly-gates-8ges7d`) | user |
| 2026-12-10 | GATE 3 duyệt: (1) badge đếm ngày thiếu từ ngày người dùng kết nối Jira, không lùi quá tháng trước (tháng hiện tại + tháng trước); lịch vẫn xem được mọi tháng. (2) **Không** bắt đầu M0/M1 sớm: cả roadmap (kể cả M0) bắt đầu **sau khi 069 + 073 xong** (cổng bắt đầu chung) | user |
| 2026-12-11 | Chat tự do (user, sau GATE 3; chưa đổi thứ tự mốc): chat nhiều lần, cách nhau bất kỳ; mỗi tin AI trả **thao tác có cấu trúc** (thêm/sửa/xoá dòng, câu hỏi, hỏi lại, lạc đề), code thực thi, số liệu do code tính. Một luồng liên tục + nút **Chat mới**; luồng cũ chỉ xem, xoá sau **7 ngày**. Nháp thuộc **ngày**, không thuộc luồng; bảng ngày = **Đã log** (chỉ đọc, từ Jira, link) + **Nháp**. **Hỏi đáp trong MVP** → story mới **101**; 095 viết lại. Ví dụ học giữ riêng cả câu chat gốc (~50 gần nhất, xem/xoá được), không theo hạn 7 ngày. Trước 04:00 thiếu ngày → hỏi lại; nháp có phiên bản (chống ghi đè giữa tab); độ trễ mỗi lượt lấy số đo 064 | user |
| 2026-12-11 | Bảng trong chat: worklog (nháp / đã log) trong câu trả lời của bot hiện dạng bảng do code dựng; chỉ xem, là ảnh chụp có giờ + link sang nháp hiện tại; áp dụng cho 095 (dòng vừa thêm/sửa được tô + tổng ngày) và 101 | user |
| 2026-12-11 | Đổi số story **083–099 → 085–101** (dời +2): 083, 084 đã dùng cho bugfix trên `main` (083 hàng bảng Thành viên, 084 khung chuông, merge qua PR #36). Các số trong tài liệu này đã đổi theo, kể cả ở các dòng nhật ký cũ | user |
| 2026-12-11 | User muốn dùng tool sớm: **bỏ 085** (spike đọc; tool tự làm phép thử khi kết nối PAT ở 089 và đọc worklog ở 090), **dời 086** (ghi thử, GZ4/GZ10/deep link) tới trước 096. Bỏ cổng bắt đầu "sau 069 + 073": làm 087 → 092 trước, 073 sau 094. GZ1: user tự xác nhận Jira công ty có mục Personal Access Tokens. GZ3/GZ4/GZ11 chưa đo → 088–090 ghi "Cần kiểm chứng"; port `JiraGateway` + fake chuyển sang 088 | user |
| 2026-12-15 | Jira công ty là **Cloud**, không phải Server/DC như vision giả định: thêm story **102** (hỗ trợ Jira Cloud, REST v3, email + API token), chen trước 099/100/093b vì chặn dùng thật; Server/DC giữ nguyên hành vi | user |

## Nguyên tắc sắp xếp

1. **Rủi ro trước.** Rủi ro lớn nhất là đọc/ghi worklog Jira (R3, GZ1, GZ3, GZ4, GZ10, GZ11 trong vision). M0 chạy trên máy công ty, **trước mọi story UI**; có **điểm dừng**.
2. **Giá trị sớm.** M1 chỉ đọc: người dùng biết ngày nào thiếu giờ mà chưa có rủi ro ghi Jira (cổng dùng thật 1). M2 là walking skeleton của giá trị chính: kể lại → AI nháp → review → xác nhận → log (cổng dùng thật 2).
3. **Story vừa một lượt `/feature`.** Cỡ S (≈ nửa ngày) hoặc M (≈ một ngày). Không có L.
4. **Ràng buộc MVP của user:** Cải thiện bằng AI (098), học từ lần sửa (099), share/copy (100) **nằm trong MVP**; chỉ được xếp thứ tự, không cắt khi user chưa đồng ý.

Không ghi ngày. Tool này chưa có Workflow log nên chưa có số liệu tốc độ riêng; không mượn số của epic khác. Sau M1, dùng số story xong mỗi tuần để ước lượng phần còn lại.

## Phụ thuộc ngoài tool

| Bên ngoài | Tool cần gì | Cần trước story |
|---|---|---|
| Platform: đăng nhập, quyền theo tool, link mời, màn Thành viên (029–033, 058–063), mở LAN (032) | Người xem của mọi request (`viewerOf`); cấp quyền tool `worklog-assistant` cho member qua cơ chế có sẵn; member truy cập qua LAN | 088 |
| claude-sdk-migration **067** (kho bí mật AI, ADR-0040) **merge** | Mã nguồn để dời xuống kernel | 087 |
| claude-sdk-migration **069** (provider `anthropic-api`) + **073** (key member theo tài khoản) | Gọi AI bằng key của người đang dùng, JSON theo schema | 095, 101 |
| Platform 052 (SSE tín hiệu thay đổi) | Badge cập nhật không cần tải lại (không bắt buộc: thiếu thì poll chậm) | 092 |

**Cổng bắt đầu (GATE 3):** cả roadmap, kể cả M0, bắt đầu **sau khi 069 + 073 xong** (user chốt, dù M0/M1 không cần AI). Giả định của user: AI core đã ổn lúc đó.

## Đường găng

```
M0:  085 (jira-check: đọc) ─▶ 086 (jira-check: ghi thử) ──[ĐIỂM DỪNG: GZ1, GZ3 hoặc GZ10 fail → replan]
plat: 067 merge ─▶ 087 (kho bí mật xuống kernel) ──────────────┐
M1:  086 ─▶ 088 (tool + URL Jira + JiraGateway thật) ─▶ 089 (PAT + liên kết định danh) ─▶ 090 (worklog của tôi, tổng ngày) ─▶ 091 (lịch, ngày nghỉ) ─▶ 092 (badge, tiêu đề tab, banner) ═▶ [cổng dùng thật 1]
                    └─▶ 093 (bộ rule: ánh xạ, mẫu, phiên bản) ─▶ 094 (instruction, nhiều bộ rule) ─┐
M2:  069 + 073 (AI core) ─────────────────────────────────────────────────────────────────────▶ 095 (chat → thao tác trên nháp theo ngày) ─▶ 096 (kiểm, xác nhận, log hàng loạt) ─▶ 097 (cảnh báo trùng) ═▶ [cổng dùng thật 2]
                                                                                              └─▶ 101 (hỏi đáp worklog + rule, sau 090 + 095)
M3:  098 (Cải thiện bằng AI) ─▶ 099 (học từ lần sửa) ─▶ 100 (share/copy bộ rule) ═▶ [MVP xong]
```

- **Đường găng:** 085 → 086 → 088 → 089 → 090 → 095 → 096 → 099. Phụ thuộc ngoài: 087 (cần 067 merge) vào 089; 069 + 073 vào 095.
- 093 → 094 chạy song song với 090 → 092 (đều sau 088), và phải xong trước 095.
- 101 (hỏi đáp) sau 095, song song với 096 → 097; nằm trong MVP (user, 2026-12-11) và trước cổng dùng thật 2.
- 087 chạy song song với M0.
- 098 và 100 không phụ thuộc nhau; thứ tự 098 → 099 → 100 theo GATE 2, đổi được khi replan.

---

## M0 — Spike chẩn đoán Jira trên máy công ty

**Mục tiêu:** trả lời bằng số đo các giả định rủi ro cao trước khi viết UI. Mọi output chỉ là mã HTTP, tên trường có/không, số đếm, thời gian; không in token, nội dung issue, tên người, host (dữ liệu không rời máy công ty).

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 085 | Lệnh chẩn đoán `jira-check` (kiểu `github-check`), **phần đọc**. Port `JiraGateway` (ACL, ở `shared/` của tool theo ADR-0028) + fake trong test-harness của tool; PAT nhập lúc chạy (không lưu, không vào lịch sử shell, không in). In ra: phiên bản Jira (GZ1), PAT dùng được hay không, các trường `myself` **có hay không** (GZ11, không in giá trị), JQL `worklogAuthor`/`worklogDate` chạy được hay không, số request + thời gian để đọc worklog của mình cho 1 ngày và 1 tháng (GZ3), số worklog trên ticket nhiều worklog nhất đã gặp, có bị rate limit hay không | `worklog` (ACL) + CLI tool | – | M | – |
| 086 | `jira-check` **phần ghi thử** trên ticket thử do người chạy chỉ định, có cờ xác nhận rõ: ghi một worklog lúc 23:30 giờ VN rồi đọc lại ngày qua `started` và qua JQL (GZ4); ghi có gửi kèm author khác rồi đọc lại tác giả (GZ10); thử deep link tới đúng worklog (in URL để người chạy tự mở trên máy, không gửi đi đâu); lỗi trả về khi ticket đóng hoặc không có quyền (mã + loại); dọn worklog thử nếu quyền cho phép, nếu không thì in hướng dẫn tự xoá. Cập nhật `diagnose` / tài liệu spike | `worklog` (ACL) + CLI tool | – | S | 085 |

**Xong khi:** đã chạy cả hai lệnh trên máy công ty bằng PAT thật, kết quả ghi vào spec 085/086 (chỉ mã/số đếm). Mỗi giả định GZ1, GZ3, GZ4, GZ10, GZ11 và deep link được đánh **xác nhận / bác bỏ / một phần**.
**Điểm dừng:**
- GZ1 fail (không có PAT) hoặc GZ10 fail (ghi được tác giả khác): dừng, `/roadmap replan`.
- GZ3 quá chậm (đọc một tháng không chấp nhận được): replan 090–092, vd thêm cache cục bộ hoặc thu hẹp cửa sổ lịch.

## Platform — kho bí mật dùng chung (song song M0)

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 087 ✅ | Dời `SecretCipher` + `MasterKeyStore` + adapter AES-256-GCM của 067 xuống kernel `shared/` (port + adapter), ngữ cảnh niêm phong tổng quát (**loại bí mật + chủ thể**); `ai-secrets` dùng qua kernel, không đổi hành vi. **Một** file khoá chủ dùng chung (không đổi tên/vị trí file nếu không có bước chuyển an toàn). AAD của dữ liệu AI **giữ nguyên byte** (`bt-ai:v1:<field>:<owner>`); loại bí mật mới dùng tiền tố riêng. **Kiểm bắt buộc:** giá trị đã niêm phong theo định dạng 067 vẫn mở được (fixture + test). **Cần kiểm chứng:** 067 đã chạy thật/lưu key trên máy công ty chưa. Nếu đã chạy, bảng kiểm Windows có bước "key cũ vẫn mở được sau deploy". Bổ sung/thay ADR-0040 | kernel `shared/` + `ai-secrets` | – | S | 067 merge |

**Xong khi:** `ai-secrets` chạy qua kernel, test AI cũ xanh, có test mở được fixture niêm phong theo định dạng 067, luật import (tool không import `ai-secrets`) được kiểm bằng test kiến trúc.

## M1 — Đọc: biết ngày nào thiếu giờ

**Mục tiêu:** member kết nối Jira bằng PAT và thấy ngay tổng giờ từng ngày (gồm cả log tay), lịch tháng đánh dấu ngày thiếu, được nhắc khi mở app. Chưa ghi Jira.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 088 ✅ | Khung tool `worklog-assistant`: đăng ký trong registry (web + backend, route `{ tool: "worklog-assistant", access }`), cấp quyền tool cho member qua link mời / màn Thành viên có sẵn; màn quản trị nhỏ của tool (`adminOnly`): đặt **URL Jira**; adapter thật `JiraGateway` (dùng kết quả 085/086) + fake trong harness; trang tool trống có lời dẫn "Kết nối Jira". Cập nhật hướng dẫn tool + `docs/domain/context-map.md` (cột Tool) | `worklog` + shell | ít | M | 086 |
| 089 ✅ | **Kết nối Jira bằng PAT:** ô nhập kiểu password; khuyến nghị PAT hạn ngắn; câu chữ đã chốt ("Token được mã hoá khi lưu. Admin server cam kết không truy cập token của bạn."); kiểm thử; lưu qua kho kernel (087); sau khi lưu chỉ hiện dạng che, có Thay/Xoá. Lần lưu đầu gọi `myself` → **liên kết định danh Jira** cố định với tài khoản app; **một định danh chỉ một tài khoản**; token của người Jira khác bị từ chối. Admin gỡ liên kết trên màn quản trị của tool. Token hết hạn hoặc bị thu hồi (401) → trạng thái "cần nhập lại", không retry vô hạn. Mất khoá chủ cũng → cần nhập lại, liên kết giữ nguyên. Log `[jira]` chỉ mã, không token. Trình duyệt không bao giờ gửi token hay username Jira | `worklog` | có | M | 087, 088 |
| 090 ✅ | **Worklog của tôi theo ngày:** đọc mọi worklog của người đang dùng (gồm log tay) cho một ngày / một khoảng, theo cách M0 đo được là chạy nổi (GZ3); ngày theo **giờ VN** (cách xử lý ranh giới theo kết quả GZ4); trang "Hôm nay" (và chọn ngày) hiện tổng giờ + danh sách worklog (ticket, giờ, link Jira); làm mới khi mở trang. Có cache hay không do analyst chốt theo số đo, và **Jira luôn là nguồn sự thật** | `worklog` | có | M | 089 |
| 091 ✅ | **Lịch tuần/tháng:** mỗi ngày một tổng; **ngày thiếu** = ngày làm việc (T2–T6, không tương lai, không phải ngày nghỉ) có tổng < 7h; người dùng tự đánh dấu / bỏ đánh dấu **ngày nghỉ**; bấm một ngày → trang ngày của 090 | `worklog` | có | M | 090 |
| 092 ✅ | **Nhắc:** badge trên mục sidebar của tool đếm số ngày thiếu (từ ngày kết nối Jira, không lùi quá tháng trước — GATE 3); khi có ngày thiếu, **tiêu đề tab nhấp nháy** (vd "(2) Thiếu log"); **banner trong trang** tới giờ mỗi người tự đặt (nhiều mốc, vd 17:30 và 09:00); Web Notification chỉ tự bật khi origin an toàn (admin qua `localhost`), không xin quyền trên HTTP. Cập nhật qua SSE (052) nếu có, không thì poll chậm | `worklog` + shell (badge) | có | M | 091 |

**Xong khi:**
- Một member thật kết nối PAT; token của người khác bị từ chối; token không xuất hiện trong `app.db` dạng rõ, log, response, lỗi.
- Tổng giờ của 5 ngày bất kỳ trong tool **khớp** đối chiếu tay trên Jira, gồm ngày có worklog log tay và một ngày sát nửa đêm.
- Lịch đánh dấu đúng ngày thiếu; ngày nghỉ và T7/CN không bị tính; badge, tiêu đề tab và banner hiện đúng.

**Cổng dùng thật 1:** user và ít nhất một đồng nghiệp dùng lịch + nhắc trong một tuần làm việc, **vẫn log tay trên Jira**. Ghi lại:
- số lần tổng trong tool lệch Jira (nếu > 0 thì dừng trước M2);
- số ngày thiếu được phát hiện và log bù;
- người dùng có mở tab đủ để thấy nhắc không (R9).

## M2 — Ghi bằng AI (walking skeleton giá trị chính)

**Mục tiêu:** chat tự do (nhiều lần, cách nhau bất kỳ) để dựng nháp theo ngày và hỏi về worklog/rule; người dùng review/sửa, xác nhận, log hàng loạt. AI không bao giờ tự ghi và không tự tính số liệu: mỗi tin AI chỉ trả **thao tác có cấu trúc**, code thực thi.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 093 ✅ | **Bộ rule — bảng ánh xạ:** context mới `logging-rules`. Mỗi dòng gồm: dự án, kiểu A/B, ticket log mặc định, ticket theo loại việc (dev, họp…), dấu hiệu nhận diện (tiền tố Jira, tên repo, từ khoá), **nhiều mẫu tham chiếu** (mẫu có chỗ trống thân thiện, không regex, khớp một là đủ). Mỗi lần lưu là một **phiên bản**. Port đọc **bản chụp theo ID + phiên bản** cho `worklog`. Khi lưu, kiểm mã ticket qua Jira: không tồn tại / không có quyền thì cảnh báo | `logging-rules` (mới) | có | M | 088, 089 |
| 093b ✅ | **Bộ rule — kiểm ticket qua Jira khi lưu** (tách từ 093, 2026-12-12): đọc từng ticket trong bảng ánh xạ qua `JiraGateway`; không tồn tại / không có quyền xem → cảnh báo, không chặn lưu. Jira trả 404 cho cả hai trường hợp; quyền log là quyền khác (cần kiểm chứng). Làm 2026-12-15: use case ở `worklog` (`CheckRuleTickets`, ADR-0045 "Bổ sung 093b"), tự kiểm sau lưu có thay đổi, nút kiểm lại, không lưu kết quả | `worklog` (đọc phiên bản bộ rule qua `RuleSetVersionReader`) | có | S | 093, 089 |
| 094 ✅ | **Bộ rule — instruction và nhiều bộ:** ô instruction văn xuôi (format comment, cách chọn ticket, giờ, ngoại lệ) thuộc phiên bản rule; một người nhiều bộ rule, chọn bộ đang dùng; xoá bộ rule (nháp và ví dụ cũ vẫn giữ tham chiếu phiên bản) | `logging-rules` | có | S | 093 |
| 095 ✅ | **Chat → thao tác trên nháp theo ngày:** một **luồng chat liên tục** + nút **Chat mới** (AI quên tin cũ, vẫn biết nháp, rule, ví dụ); luồng cũ **chỉ xem**, tự xoá sau **7 ngày**. Mỗi tin gọi AI core (069) bằng key của người dùng (073; chưa có key thì dẫn tới trang Tài khoản); prompt gồm bản chụp bộ rule đang dùng + **nháp hiện tại** + dòng **đã log** của ngày liên quan (chỉ đọc) + vài tin gần nhất (không gửi cả lịch sử). AI trả JSON theo schema: **thao tác** thêm/sửa/xoá/gộp dòng (ticket log, tham chiếu làm việc, ngày, thời lượng, description), **hỏi lại** (thiếu giờ, không rõ dự án/dòng nào, trước 04:00 mà thiếu ngày (đã bỏ ở 202)), hoặc **lạc đề** (từ chối); câu hỏi chuyển cho 101. Code thực thi thao tác, chặn ngày tương lai, **không bịa giờ** (thiếu giờ → ô trống bắt buộc). Nháp thuộc **ngày**, không thuộc luồng chat; bảng ngày gồm **Đã log** (từ Jira/090, chỉ đọc, link) + **Nháp** (sửa từng ô, thêm/xoá dòng); bảng nhảy tới ngày mà tin vừa nhắc; tổng giờ **live** = đã log + nháp. Nháp có **phiên bản**: lưu từ bản cũ (tab khác) → từ chối + tải lại, không ghi đè im lặng. **Code đánh dấu** ticket ngoài bảng ánh xạ và không phải mã user gõ. Nội dung dán vào là dữ liệu; giới hạn độ dài tin. Sau mỗi thao tác, câu trả lời có bảng các dòng vừa thêm/sửa (tô sáng) + tổng ngày. **Bảng trong chat** (user, 2026-12-11): khi câu trả lời có worklog (nháp hoặc đã log), hiện dạng **bảng do code dựng** (không phải markdown AI viết): Ngày · Ticket log · Tham chiếu · Giờ · Description rút gọn · Trạng thái (Nháp / Đã log / Lỗi) + dòng **Tổng**; dòng đã log có link Jira; **chỉ xem** (sửa ở bảng nháp hoặc qua chat), là **ảnh chụp** tại lúc trả lời (ghi giờ chụp + link "xem nháp hiện tại"). "Log đi" trong chat chỉ mở hộp xác nhận của 096. **Lưu nháp gốc của AI + câu chat gốc** (kèm phiên bản rule, model) cho 099 và G3. Log `[worklog-ai]` không chứa nội dung | `worklog` | có | M | 090, 094, 069, 073 |
| 096 ✅ | **Kiểm, xác nhận, log hàng loạt:** kiểm bằng code: ticket tồn tại + có quyền; tham chiếu có trong description và khớp một mẫu của dự án (không khớp → chặn dòng); không cho ngày tương lai; **liên kết định danh còn đúng** (gọi lại `myself` trước mỗi lô). **Hộp xác nhận** tóm tắt số dòng, tổng giờ theo ngày, ticket. Ghi từng dòng; kết quả theo dòng (thành công / lỗi Jira nguyên văn đã làm sạch); dòng lỗi giữ lại để sửa và log lại. Dòng đã log có link (deep link worklog nếu 086 xác nhận, không thì link issue); **lưu worklog id**. Lưu cặp (nháp AI → bản đã log) riêng tư; đo thời gian từ lần gửi chat đầu tới lô thành công (G2) và tỷ lệ giữ nguyên ticket (G3), không chứa nội dung | `worklog` | có | M | 095 |
| 097 ✅ | **Cảnh báo log trùng:** trước hộp xác nhận, dòng nháp gần giống worklog đã có trên Jira (cùng ticket + cùng ngày, thời lượng/description gần giống; luật do analyst chốt) được đánh dấu cảnh báo, không chặn | `worklog` | có | S | 096 |
| 101 ✅ | **Hỏi đáp trong chat (user, 2026-12-11):** AI chỉ phân loại câu hỏi và rút tham số (khoảng ngày, ticket, dự án); **code** đọc dữ liệu và trả lời theo mẫu câu (không để AI cộng số): worklog của tôi theo ngày/tuần/tháng/ticket (gồm log tay, từ 090), ngày thiếu giờ (091), tổng giờ, "dự án X log vào ticket nào / format ra sao" (từ bộ rule đang dùng). Worklog trong câu trả lời hiện dạng **bảng chỉ xem** như 095 (kèm dòng Tổng). Chỉ dữ liệu của **chính người hỏi**; hỏi về người khác → từ chối | `worklog` (+ đọc `logging-rules`) | có | S–M | 095, 090, 091 |
| 102 ✅ | **Hỗ trợ Jira Cloud (user, 2026-12-15):** Jira công ty là Cloud (`*.atlassian.net`). Admin chọn **loại Jira** (Server/DC hoặc Cloud; Kiểm tra máy chủ tự nhận và chọn sẵn); member kết nối bằng **email tài khoản Atlassian + API token** (niêm phong một gói, không trả trình duyệt). Biến thể Cloud của `JiraGateway` dùng REST v3 (Basic, `search/jql` phân trang `nextPageToken`, comment ADF), định danh theo `accountId`; đổi loại → mọi người nhập lại. Server/DC không đổi hành vi. Script chẩn đoán chỉ đọc cho user chạy trên máy công ty | `worklog` + port Jira | có | M | 089, 090, 096 |

**Xong khi:**
- Kể qua nhiều tin nhắn, cách nhau bất kỳ (kể cả tải lại trang, Chat mới), người dùng dựng được nháp nhiều dòng trên nhiều ticket (kiểu A và B) và log qua một hộp xác nhận.
- Hỏi "hôm qua log gì, mấy giờ" / "tuần này thiếu ngày nào" / "dự án X log vào đâu" ra đúng số liệu của Jira và bộ rule (101).
- Dòng thiếu hoặc sai mẫu tham chiếu bị chặn; ticket ngoài bảng bị đánh dấu.
- Không có đường nào log dưới tên người Jira khác.
- Mỗi dòng đã log có link và worklog id; tổng ngày cập nhật đúng sau khi log.
- Lỗi Jira (kỳ khoá, quyền) hiện đúng dòng.

**Cổng dùng thật 2:** user log mọi ngày làm việc của ít nhất một tuần qua tool. Ghi lại:
- thời gian log một ngày, mục tiêu < 3 phút (G2);
- tỷ lệ dòng giữ nguyên ticket, lấy làm baseline G3;
- số dòng bị chặn vì mẫu tham chiếu;
- số lỗi Jira theo loại.

## M3 — Hoàn thiện MVP

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 098 ✅ | **Cải thiện bằng AI:** nút icon nhỏ cạnh ô instruction. AI sắp xếp lại nội dung và tìm lỗ hổng: thiếu, mâu thuẫn, mơ hồ, có đối chiếu bảng ánh xạ (vd dự án thiếu ticket cho loại việc họp; mẫu tham chiếu không được nhắc trong format). AI đề xuất bản viết lại. **Chỉ đề xuất:** hiện danh sách vấn đề + so sánh cũ/mới; người dùng Dùng / sửa / bỏ; không tự lưu. AI chỉ viết lại instruction văn xuôi; thay đổi bảng có cấu trúc chỉ là gợi ý để người dùng tự sửa. Nhận bản viết lại = phiên bản rule mới | `logging-rules` | có | S | 094, 095 |
| 099 ✅ | **Học từ lần sửa:** ví dụ = **câu chat gốc → nháp AI → bản đã log** của chính người đó, dùng làm few-shot cho lần sau; ghi nhận cả sửa bằng chat lẫn sửa trong bảng. Ví dụ lưu **riêng**, không theo hạn 7 ngày của lịch sử chat; giữ ~**50** ví dụ gần nhất (con số chốt ở analyst), cũ hơn tự xoá; **xem/xoá** được trên trang rule. Chỉ lấy ví dụ cùng bộ rule; ví dụ của phiên bản có ticket/mẫu đã đổi bị loại; riêng tư, không share | `worklog` | có | M | 096 |
| 100 ✅ | **Share/copy bộ rule:** bật/tắt share cho **mọi member**, có xem trước nội dung sẽ share; danh sách bộ rule được share; **copy** = bản chụp gồm bảng ánh xạ, mẫu tham chiếu, instruction, không mang ví dụ sửa hay token, không theo dõi gốc; tắt share không thu hồi bản đã copy (nói rõ trên UI) | `logging-rules` | có | M | 094 |

**Xong khi:**
- Cải thiện bằng AI không bao giờ tự lưu, và chỉ đổi instruction.
- Few-shot chỉ dùng ví dụ của chính người đó, đúng bộ rule và phiên bản còn hợp lệ.
- Member B copy được bộ rule share của member A; sửa bản copy không ảnh hưởng bản của A; ví dụ sửa và token của A không đi theo.

**Cổng dùng thật (MVP):** theo dõi G1–G3 của vision:
- 4 tuần liên tục không còn ngày làm việc < 7h, so với baseline tính từ worklog các tháng trước;
- log một ngày < 3 phút;
- tỷ lệ giữ nguyên ticket tăng so với baseline của cổng 2.

---

## Sau MVP (dưới đường cắt, chưa đánh số)

| Việc | Ghi chú |
|---|---|
| Sửa/xoá worklog trong tool | Dùng worklog id đã lưu từ 096; luôn qua hộp xác nhận (GATE 1) |
| Gom dấu vết tự động (Jira transitions/comment, GHES commit/PR, lịch họp) | Quyết định 3, 12 |
| Kênh nhắc ngoài (email/Teams) | Kéo lên nếu cổng dùng thật 1 cho thấy nhắc trong tab không đủ (R9) |
| Lịch nghỉ tự động (lễ, nghỉ phép) | Quyết định 12 |
| Theo dõi bản gốc rule (đồng bộ khi chủ sửa) | Quyết định 6, 12 |
| Chọn ví dụ theo độ giống (thay vì gần nhất) | Mở rộng 099 |
| Nhắc trước khi PAT hết hạn | Chỉ khi M0 cho thấy đọc được hạn PAT |
| Tổng giờ theo dự án/tuần cho chính mình | Báo cáo cá nhân |

## Checklist nghiệm thu MVP

- [ ] M0 đã chạy trên máy công ty; mỗi GZ có kết luận ghi trong spec 085/086; output không chứa token/nội dung.
- [ ] Giá trị AI đã niêm phong theo định dạng 067 vẫn mở được sau 087; một file khoá chủ cho mọi loại bí mật.
- [ ] Jira PAT không xuất hiện dạng rõ trong `app.db`, bản sao lưu, log, response API, thông báo lỗi; UI chỉ hiện dạng che.
- [ ] Một định danh Jira một tài khoản app; token của người khác bị từ chối; kiểm lại định danh trước mỗi lô; không có trường chọn người log.
- [ ] Tổng ngày gồm worklog log tay, khớp Jira, đúng ngày giờ VN ở ranh giới nửa đêm.
- [ ] Ngày thiếu: T2–T6, < 7h, không tương lai, không phải ngày nghỉ; badge, tiêu đề tab, banner hoạt động trên HTTP LAN; Web Notification chỉ khi origin an toàn.
- [ ] AI không tự ghi; mọi lần ghi Jira qua hộp xác nhận; ticket ngoài bảng/mã user gõ bị đánh dấu; tham chiếu không khớp mẫu bị chặn.
- [ ] Mỗi dòng đã log có link và worklog id; lỗi Jira hiện theo dòng.
- [ ] Cải thiện bằng AI chỉ đề xuất; nhận = phiên bản rule mới.
- [ ] Few-shot riêng tư, theo bộ rule + phiên bản; share = bản chụp, không mang ví dụ sửa/token.
- [ ] Không gọi AI thật hay Jira thật trong test (fake `JiraGateway`, fake AI core).
- [ ] Hướng dẫn tool `worklog-assistant` (README) và context-map cập nhật theo màn hình, context, lệnh, ADR.

## Đường cắt nếu cần ra sớm hơn

| Cắt | Thay bằng |
|---|---|
| 097 cảnh báo trùng | Bảng review hiện sẵn worklog đã có của ngày (từ 090/095) để người dùng tự thấy |
| Banner theo giờ + Web Notification trong 092 | Chỉ badge + tiêu đề tab (vẫn thấy khi mở app) |
| Deep link tới đúng worklog (096) | Link issue |
| Kiểm mã ticket khi lưu bảng ánh xạ (093) | Chỉ kiểm lúc log (096 vẫn chặn) |
| Nhiều bộ rule (094) | Một bộ mỗi người; 100 copy thì ghi đè sau xác nhận (đổi hành vi, cần user đồng ý) |

**Chỉ cắt khi user đồng ý (user đã chốt trong MVP):** 098 Cải thiện bằng AI, 099 học từ lần sửa, 100 share/copy, 101 hỏi đáp.

**Không nên cắt:**
- 085/086 (M0, có điểm dừng) và 087 (một kho bí mật, một khoá chủ).
- Liên kết định danh + kiểm lại trước mỗi lô (089, 096): biện pháp chống log thay người khác.
- Hộp xác nhận và lưu worklog id (096): GATE 1; worklog id là tiền đề sửa/xoá sau MVP, thiếu thì dữ liệu cũ không có id.
- Phiên bản rule (093): 098, 099 và G3 đều dựa vào.
- Lưu bản nháp gốc của AI + câu chat gốc từ 095: thiếu thì 099 không có dữ liệu.
- Phiên bản nháp (095): thiếu thì hai tab ghi đè nhau.
- Kiểm khớp mẫu tham chiếu và đánh dấu ticket ngoài bảng (095/096).

## ADR cần viết (không viết ở đây)

1. **Kho bí mật dùng chung ở kernel** (087): ngữ cảnh loại bí mật + chủ thể, AAD tương thích 067, một khoá chủ, mất khoá chủ áp mọi loại; bổ sung hoặc thay ADR-0040.
2. **Jira gateway và PAT theo người** (088/089): tập endpoint cố định, liên kết định danh một-một, kiểm lại trước khi ghi, 401 → cần nhập lại không retry, log không token.
3. **Đọc worklog và ranh giới ngày** (090): Jira là nguồn sự thật, cách đọc/làm mới/cache theo số đo M0, ngày theo giờ VN.
4. **Ranh giới `logging-rules` / `worklog` và bản chụp rule theo phiên bản** (093), gồm chỗ đặt `JiraGateway` (dùng chung trong tool).
5. **AI nháp có ràng buộc** (095/099/101): AI chỉ trả thao tác có cấu trúc, code thực thi và tính số; dữ liệu nào vào prompt, code lọc ticket ngoài bảng, few-shot riêng tư theo phiên bản rule.

## Câu hỏi mở theo story (cho analyst, không chặn GATE 3)

- 085: cách nhập PAT cho lệnh mà không vào lịch sử shell / biến môi trường lưu lâu.
- 088: URL Jira đặt trong màn quản trị của tool hay `config.json` (như `GH_HOST`).
- 090: có cache cục bộ không, làm mới khi nào (theo số đo GZ3).
- 095: nháp chưa log giữ bao lâu; số tin gần nhất gửi kèm; giới hạn độ dài tin; **độ trễ mỗi lượt** lấy từ số đo 064 — quá chậm cho chat (đề xuất ngưỡng xem lại ~10 giây, chưa phải số đo) thì xem lại cách làm trước khi implement.
- 101: danh sách loại câu hỏi và mẫu câu trả lời; câu hỏi ngoài danh sách trả lời thế nào.
- 099: chốt số ví dụ tối đa (đề xuất 50); số ví dụ đưa vào mỗi lần gọi.
- 100: chủ bộ rule xoá bộ đã share thì bản copy của người khác vẫn giữ (khuyến nghị: giữ). Spec 100 (draft) chọn mặc định: giữ; bản share ghim phiên bản đã xem trước.

## Quyết định GATE 3

1. Badge đếm ngày thiếu từ ngày người dùng kết nối Jira, không lùi quá tháng trước (tháng hiện tại + tháng trước); lịch vẫn xem được mọi tháng.
2. Cả roadmap bắt đầu sau khi 069 + 073 xong; không chạy M0/M1 trước.

> 192 (2026-12-26): mẫu tham chiếu đã bỏ theo phản hồi dùng thật; các chỗ nhắc ở trên là kế hoạch ban đầu.
