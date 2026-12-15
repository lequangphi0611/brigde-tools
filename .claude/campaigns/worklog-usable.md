# Campaign worklog-usable
- Mục tiêu: dùng được tool worklog-assistant sớm nhất (đọc: kết nối Jira, worklog theo ngày, lịch, nhắc), rồi bộ rule + 073. Dừng trước cổng dùng thật 1.
- Quyền uỷ: toàn bộ (orchestrator tự duyệt mọi GATE của skill con, kể cả `pnpm e2e:lock`), như chiến dịch sdk-admin-verify (user không đổi, 2026-12-11).
- Khoảng chờ giữa story: 0 (user 2026-12-11 15:29Z: "Lần này không cần khoảng chờ").
- Nhánh: claude/code-run-oxqlbq · PR: một PR nháp gộp cả chiến dịch (cần cho CI e2e; phiên cloud không có trình duyệt Playwright).
- Điều kiện dừng: verify đỏ 3 vòng; cần đổi hành vi ngoài quyền uỷ; tới mục user làm tay.

## Thứ tự (đổi 2026-12-11 14:47Z: user muốn dùng sớm, xác nhận Jira có PAT)
| # | Mục | Skill | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | 087 kho bí mật xuống kernel | /feature | ✅ | 5643e44 |
| 2 | 088 khung tool + URL Jira + JiraGateway thật | /feature | ✅ | 1313c2b |
| 3 | 089 kết nối Jira bằng PAT + liên kết định danh | /feature | ✅ | b48086d |
| 4 | 090 worklog của tôi theo ngày | /feature | ✅ | eb608d4 |
| 5 | 091 lịch tuần/tháng, ngày nghỉ | /feature | ✅ | 7e0b632 |
| 6 | 092 nhắc: badge, tiêu đề tab, banner | /feature | ✅ | 4d03234 |
| 7 | 093 bộ rule: bảng ánh xạ, mẫu, phiên bản | /feature | ✅ | 8e08d6e |
| 8 | 094 bộ rule: instruction, nhiều bộ | /feature | ✅ | 895e260 |
| 9 | 073 key member trên trang Tài khoản (spec draft f0eafab) | /feature resume | ✅ | be3cb38 |
| – | 085 `jira-check` phần đọc | – | bỏ (tool tự làm phép thử ở 089/090) | |
| 10 | 095 chat → thao tác trên nháp theo ngày | /feature | ✅ | 90d64a8 |
| 11 | 101 hỏi đáp trong chat | /feature | ✅ | a76b532 |
| 12 | 096 kiểm, xác nhận, log hàng loạt (ghi Jira "cần kiểm chứng", chưa có 086) | /feature | ✅ | b96965d |
| 13 | 097 cảnh báo log trùng | /feature | ✅ | c5e15d4 |
| 14 | 098 cải thiện instruction bằng AI | /feature | ✅ | 3ee06ca |
| 15 | 102 hỗ trợ Jira Cloud (REST v3, email + API token) | /feature | ✅ | a3aacc6 |
| 15b | 099 học từ lần sửa (migration 0028) | /feature | ✅ | 22c2c92 |
| 16 | 100 share/copy bộ rule | /feature | ✅ | 3460f3f |
| 17 | 093b kiểm ticket qua Jira khi lưu | /feature | ✅ | 3d4bd4d |
| – | 086 `jira-check` phần ghi thử | – | user tự đo trên Jira công ty (danh sách kiểm trong báo cáo cuối); 096 làm trước theo API chuẩn | |

> 2026-12-12 06:43Z user: "Tôi nghĩ là có. Xong hết phần worklog. T2 tôi vận hành thật rồi sửa sau" → thêm 095, 101, 096, 097, 098, 099, 100, 093b; vượt cổng dùng thật 1/2 theo ý user.

> 2026-12-15 07:00Z user: Jira công ty là **Cloud**, gửi tài liệu "Add Jira Cloud support (REST v3)" và nhờ fix → chen 102 trước 099/100/093b (chặn dùng thật).

## Hẹn kế
(không, chạy liền)

## Cần user xác nhận cuối chiến dịch
- 087: chọn mặc định 8 câu hỏi mở (giữ tên file `ai-master.key`; AAD `bt-<namespace>:v1:<field>:<subject>`; ADR-0043 Accepted). AC-8 thu hẹp: luật tên context/tool chỉ áp file kernel bí mật. Review APPROVE, sửa 2 should-fix, để lại 2 nit.
- Bỏ 085, dời 086 (user 2026-12-11: muốn dùng ngay; GZ1 user tự xác nhận có PAT). GZ3/GZ4/GZ11 chưa đo: 088–090 dùng giả định, ghi "Cần kiểm chứng" trong spec. Cần cập nhật roadmap tool cho khớp.
- 088: chọn mặc định 10 câu hỏi mở (một story, không cắt 088b; địa chỉ Jira admin đặt trong tool, lưu `SettingStore`); ADR-0044 Accepted, ghi chấp nhận rủi ro SSRF có giới hạn (admin dò được mạng qua nút Kiểm tra). Review APPROVE, sửa 2 should-fix.
- 089: chọn mặc định 16 câu hỏi mở (liên kết theo `key`; token gắn với địa chỉ Jira lúc lưu, đổi địa chỉ → nhập lại; gỡ liên kết xoá luôn token; 403 không lưu). Khoá lại câu `READY_BODY` trong e2e 088 đã khoá.
- 089 (review): nếu admin đặt địa chỉ Jira `http:`, PAT đi không mã hoá qua mạng; member không thấy cảnh báo. Spec 089 không có AC cho việc này. Cần user chọn: chặn lưu/kiểm PAT khi `http:`, hay chỉ cảnh báo trên form token (story nhỏ sau). Rủi ro chấp nhận như 068: ô token có kiểm soát nên khi đang gõ, token nằm trong thuộc tính `value` của DOM.
- 090: chọn mặc định 16 câu hỏi mở (JQL `worklogAuthor = currentUser()` cửa sổ ±1 ngày + đọc worklog từng ticket, lọc bằng code; ngày theo giờ VN cố định; không cache; không tổng một phần). Thêm mục sidebar "Worklog theo ngày" nên khoá lại danh sách nav ở 088 AC-1. Link ticket làm lộ địa chỉ Jira cho người đã kết nối (đổi quyết định 088/089).
- 091: chọn mặc định 15 câu hỏi mở (ngày nghỉ mỗi người tự đánh dấu, kể cả ngày lễ, không có danh sách lễ chung; hôm nay không tính thiếu; ngưỡng 7h cố định; một lần đọc Jira mỗi kỳ, tháng quá lớn → gợi ý xem theo tuần). Lối vào lịch là link "Xem lịch" trên trang ngày, không thêm mục sidebar. GATE 2: canvas https://claude.ai/artifact/1Y4iSRqg4e4Hwd52y3Wss2; 422 của lịch mang thêm `today`, `maxDate`.
- 092: chọn mặc định 15 câu hỏi mở (server đếm ngày thiếu theo người, giữ trong bộ nhớ, đọc Jira chạy nền tối đa 2 lần mỗi người mỗi 30 phút; đếm từ ngày kết nối Jira nhưng không trước ngày 1 tháng trước, tới hôm qua; đọc lỗi thì không hiện badge; không có giờ nhắc mặc định, mỗi người tự đặt tối đa 5 mốc; Web Notification chỉ khi origin an toàn và người dùng bấm xin quyền).
- 092 (review, để lại): khoá localStorage của "đã đóng banner" và "đã báo" là theo trình duyệt, không theo người; hai người dùng chung một trình duyệt thì người sau có thể không thấy banner người trước đã đóng.
- 093: chọn mặc định 15 câu hỏi mở (mỗi người một bộ rule, mỗi lần lưu có thay đổi là một phiên bản bất biến, hai tab lệch phiên bản → 409 + "Tải bản mới nhất"; mẫu tham chiếu dùng chỗ trống `{số}`, `{tên}`; lối vào là link trên trang Kết nối Jira). **Tách phần kiểm mã ticket qua Jira khi lưu thành 093b** (roadmap có dòng mới), không làm trong chiến dịch này: cần user chọn có làm 093b ngay sau chiến dịch không.
- 073: làm 073 trước khi mở "cổng duyệt M2a" của epic (radio API chạy thật […] ngày) theo lời user 2026-12-11 "đưa các story tiền đề vào chiến dịch".

- 2026-12-12 user: "chia nhỏ mỗi trang chỉ làm 1 nhiệm vụ như setting AI, setting Jira"; tool cần key thì khi thiếu phải chỉ chỗ cài đặt / có nút điều hướng. Áp ở 073: Key AI là trang riêng `/account/ai-key` + thanh chuyển trong khu Tài khoản; quy ước D-10 (thiếu key → thông báo + nút tới trang cài đặt, 095 theo). User chọn **giữ trang Kết nối Jira ở tool**. Để sau chiến dịch (story nhỏ, cần user duyệt): mục "Kết nối Jira" trong khu Tài khoản trỏ tới trang của tool, và tách đổi mật khẩu khỏi `/account` (phải sửa + khoá lại e2e 029/030).
- 2026-12-12 user: bước chụp màn hình CI để kiểm bố cục → "Verify sau" (chưa làm).
- 073: chọn mặc định 11 câu hỏi mở; Key AI thành trang riêng `/account/ai-key` theo yêu cầu user. Form key của app (068) cũng để token đang gõ trong thuộc tính `value` của DOM (cùng lỗi đã sửa ở 073), chưa sửa vì ngoài phạm vi.
- 095: chọn mặc định 7 câu hỏi mở (xem spec). Nhận hai chỗ lệch nhỏ (ví dụ câu giới thiệu dùng ";", trường `totals`).
- 101: chọn mặc định 8 câu hỏi mở (một lần gọi AI; năm loại câu hỏi; tối đa 31 ngày; không tính nháp; bảng tối đa 50 dòng). Hỏi đáp chỉ đọc worklog đã log trên Jira, không tính nháp.
- 096: chọn mặc định 9 câu hỏi mở (dòng log vào ticket theo loại việc không cần tham chiếu; không gửi `workRef`, `adjustEstimate`; `started` từ 09:00 cộng dồn, tối đa 16:00; ≤30 dòng/lô, lô ≤120 giây; bản ghi đã log giữ vô hạn). Ghi Jira theo API chuẩn, **chưa kiểm chứng trên Jira công ty**.
- CI: e2e 089 AC-17 chập chờn một lần (`response.text: Test ended`, spec đã khoá, không liên quan story đang làm); chưa sửa.
- 097: chọn mặc định 6 câu hỏi mở (lệch tới 15 phút hoặc cùng description, chỉ so description với worklog tool đã log; không chặn; lỗi đọc Jira chỉ báo).
- 098: chọn mặc định 7 câu hỏi mở (AI xem nội dung form chưa lưu; "Dùng" chỉ đưa vào ô, "Lưu" mới tạo phiên bản; instruction trống thì nút tắt; 90 giây, không thử lại).
- 102: chọn mặc định 6 câu hỏi mở (một story; không thử v3 `serverInfo`, admin chọn tay loại Jira khi Kiểm tra không nhận ra Cloud; liên kết khác loại được thay ở lần lưu đầu; route riêng `GET /jira-flavor`; email không hiện sau khi lưu; script chẩn đoán gọi cả myself v2). Kết quả Kiểm tra không có khoá `flavor` (web suy từ `pat`) để giữ test 088. Khoá lại hai câu copy Cloud của 088 AC-12. Địa chỉ trang API token của Atlassian viết theo tài liệu chính thức, user xác nhận khi dùng lần đầu.
- 099: chọn mặc định các câu hỏi mở (50 ví dụ mỗi người; 10 ví dụ mỗi prompt trong ngân sách 20k ký tự riêng; chỉ lưu dòng AI đã bị sửa; ví dụ của phiên bản đổi bảng ticket/mẫu tham chiếu bị loại; xoá ví dụ không hỏi lại). Dòng ví dụ hỏng trong DB bị bỏ qua khi hiện danh sách nên không xoá được trên UI, tự rơi khi vượt 50.
- 100: chọn mặc định 9 câu hỏi mở (share ghim phiên bản đã xem trước; người khác thấy username của chủ, không email; copy là bộ độc lập phiên bản 1, không mang ví dụ sửa).
- 093b: chọn mặc định 10 câu hỏi mở (kiểm bằng route chỉ đọc riêng sau khi lưu có thay đổi, không chặn lưu; tối đa 50 ticket, hạn 30 giây; 404 một câu "không tìm thấy hoặc không có quyền xem"; 403 chỉ là trạng thái ticket, 401 mới đòi nhập lại; không lưu kết quả; người nhận bộ share không kiểm). Xem được trên Jira chưa chắc log được.

## Việc user phải làm tay
- 102 (trước khi dùng thật với Jira Cloud): admin chọn Loại Jira = Jira Cloud; chạy `pnpm -s jira-cloud-check` trên máy công ty với `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN` (chỉ đọc) và gửi kết quả; kết nối bằng email + API token; log **một dòng 15–30 phút** rồi kiểm trên Jira (đúng ngày, 09:00, tác giả, mô tả hiện đúng xuống dòng).
- 096 (thứ Hai, trước khi dùng thật): làm theo bảng kiểm "Lần đầu dùng với Jira thật" trong hướng dẫn tool: log **một dòng 15–30 phút**, xem trên Jira đúng ngày, giờ bắt đầu 09:00, đúng tác giả, tổng trong tool khớp. Sai thì xoá tay worklog đó trên Jira và báo lại.
- 087 AC-10: bảng kiểm Windows "Kiểm kho bí mật dùng chung (087)" trong `docs/spikes/diagnose.md` (key cũ vẫn mở được sau deploy), trước khi deploy 089.
- 088 Câu 9: trên máy công ty, đặt địa chỉ Jira và bấm Kiểm tra; xem `serverInfo` ẩn danh có bị chặn (`auth_required`) không.
- Kết nối PAT thật (089) và đối chiếu tổng giờ vài ngày với Jira (090), thay cho spike 085.
