# Campaign ui-polish
- Mục tiêu: rà soát và cải thiện UI của mọi tool qua nhiều vòng: tester dùng thử → designer tổng hợp, quyết sửa gì → implementer sửa → tester thử lại.
- Mục tiêu bổ sung (user 2026-12-25): "Tôi muốn ui tối ưu và hiện đại hơn nên hãy rà lại. Thời gian k phải vấn đề". Đồng ý kế hoạch vòng 3 có designer dùng `frontend-design`. Hướng hình ảnh mới (màu, font, khung): dựng mẫu trên màn thật, user chọn rồi mới áp.
- **Yêu cầu của user cho vòng 3** (2026-12-25, sau khi xem mẫu A/B): "Đồng ý nhưng đó đổi ít. Trong detail thì sao. Ngoài màu ra còn cách bố trí, độ tiện dụng, ví dụ menu nên có collapse hoặc cách tổ chức menu hiện đại hơn, khi mở pannel thì issue bị scroll lên đầu gây khó". Orchestrator hiểu: áp hướng A (khuyến nghị) và font Be Vietnam Pro đóng gói trong app; mẫu CSS ở `.claude/campaigns/ui-polish-mau/`. Trọng tâm là bố cục từng màn, menu thu gọn/tổ chức lại, sửa cuộn khi mở panel.
- **Đề bài vòng 3 cho designer** (story 192, theo skill `frontend-design`): (1) menu: thu gọn thành cột hình có nhớ lựa chọn và phím tắt; gom theo tool, mở/gập từng tool; Quản trị và cài đặt tách khỏi việc hằng ngày; dựng 2 phương án trên màn thật; (2) bố cục từng màn: Inbox/Backlog bớt đầu trang (bộ lọc gọn), trang worklog bớt khung lồng, khối "Hôm nay" của Todo, form cài đặt; (3) vỏ hướng A + font. Danh sách menu khoá ở 088:141, 090:926, 049…: được đổi và khoá lại, ghi rõ test nào.
- Đã xong của vòng 3: mở panel issue không còn cuộn danh sách về đầu (dòng bấm đứng yên, j/k cuộn theo). E2e hiện chỉ đo sau khi đóng panel; thêm ca đo lúc panel đang mở vào 027 (đã có quyền).
- **Quyền uỷ: toàn bộ** (user 2026-12-25: "Tôi cho bạn toàn quyền. Sửa quyền ask tạm trong phiên này đi", trả lời câu hỏi có được sửa và khoá lại e2e menu không): orchestrator tự chọn phương án menu/bố cục, tự sửa `e2e/specs/**` và chạy `pnpm e2e:lock` khi hành vi giao diện đổi có chủ ý (không phải để làm xanh test bắt đúng lỗi). Mỗi lần khoá lại ghi 1 dòng ở "Cần user xác nhận cuối chiến dịch": test nào, vì sao. Vẫn hỏi: mở PR, merge, API/dữ liệu/migration mới. Không sửa tay `e2e/specs.lock.json` (deny).
- Quyền ask: `.claude/settings.json` trong container này đã chuyển hai lệnh khoá e2e từ `ask` sang `allow`, đánh dấu `skip-worktree`, KHÔNG commit. Hết chiến dịch thì trả lại: `git update-index --no-skip-worktree .claude/settings.json && git checkout .claude/settings.json`. Container mới thì tự về như cũ.
- Phạm vi: chỉ giao diện (bố cục, câu chữ, trạng thái, a11y, theme tối, màn hẹp). Không tính năng mới, API, migration, dependency.
- Đội: `designer` trưởng (1, giữ xuyên các vòng) · `user-tester` (4, mỗi người một vai) · `implementer` (tối đa 2, vùng file tách nhau) · `reviewer` (1, cuối vòng) · orchestrator tổng hợp, tái hiện lỗi, verify.
- **Skill bắt buộc (user 2026-12-25): dùng plugin `frontend-design`** cho mọi việc thiết kế và sửa giao diện từ đây. Container mới thì cài lại: `claude plugin install frontend-design@anthropic-plugin-directory --scope user`. Skill chưa gọi được qua công cụ Skill thì đọc thẳng `find ~/.claude/plugins -path '*frontend-design*' -name SKILL.md`. Dặn designer và implementer đọc file đó trước khi làm, designer nói rõ mục nào đến từ skill.
- Nhịp: tự động, chạy liền tới gần hết usage. Đo: `list_events` của chính phiên, kind `rate_limit_event`. Trên 85% cửa sổ 5 giờ thì không mở agent mới, commit, push, chờ hẹn.
- Nhánh: `claude/friendly-allen-3ezxnk` · PR: không tự tạo.
- Điều kiện dừng: verify đỏ 3 vòng; hết vòng 3; vòng nào không còn lỗi đáng sửa.
- Số story: 190 trở đi (nhánh `clever-johnson-gjotg9` đang dùng tới 18x).

## Thứ tự
| # | Mục | Skill | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | Vòng 1 (story 190): rà mọi màn, sửa lỗi nặng | vòng UI | ✅ | 17c0fbf |
| 2 | Vòng 2 (story 191): thử lại, sửa lỗi vừa | vòng UI | ✅ (tester thử lại xong, việc còn lại vào 192) | 40d7c82 |
| 3 | Vòng 3 (story 192): designer rà lại mọi màn theo skill `frontend-design`, tester thử lại, sửa; gồm sót 390px: nút ở topbar trang issue gãy hai dòng, "Nháp · mới" trong bảng chat gãy dòng. Đổi bảng màu, font hay nhận diện: dựng mẫu cho user chọn trước, chưa áp | vòng UI | đang làm: spec 192 đã duyệt, mẫu ở nhánh tạm `wip-ui-mau`; người làm nền ở nhánh chính, e2e đổi ở nhánh tạm `wip-ui-e2e`, rồi A/B song song | |

## Hẹn kế
2026-12-26 03:25 giờ VN (2026-12-25 20:25 UTC), dự phòng · `/campaign resume ui-polish`

## Chờ user quyết
- Hướng hình ảnh: ĐÃ CHỌN, xem "Yêu cầu của user cho vòng 3".
- 15 mục ở "Chờ user quyết" của spec 191 (đã gộp spec 190), kèm khuyến nghị.

- `apps/app/web/CLAUDE.md`: bảng `shared/ui` nên ghi thêm TextControl (quy tắc `input.x`), Button `danger`, StatusBadge `accent`, PageLayout `width="form"`. Chưa sửa vì là file chỉ dẫn; khuyến nghị thêm.

## Cần user xác nhận cuối chiến dịch
- Khoá lại 112 AC-11: chỉ thêm bước chờ cuộn đứng yên (test đua với cuộn mượt), không đổi điều kiểm tra.
- Menu "Một cột" (thu gọn 64px, Ctrl+B, Thiết lập và Quản trị tách riêng) được chọn thay phương án hai cột; khoảng 105 e2e đổi theo giao diện mới, danh sách và lý do ở spec 192 mục "Test phải đổi".
- 192 khoá lại 37 file e2e + spec mới 192. Điều kiểm tra đổi thật: gợi ý Todo không tự gập khi đủ ba việc và hai nhóm gợi ý xếp dọc (151a); Status/label của Backlog sau nút "Bộ lọc", "Việc có thể nhận" chưa cấu hình thì mở thẳng hộp chọn (134, 135); câu gợi ý dưới ô URL của member thay bằng chữ mời trong ô tìm (117); chữ không phải link là từ khoá tìm (011); đã nối Jira thì vào Bộ rule bằng menu (093); "Inbox" trên trang issue là link (008); nút không dùng được thì ẩn (090, 091). Còn lại chỉ đổi chữ và đường đi.
- Trạng thái dở 25/12 17:50 UTC: nền và e2e đã ở nhánh chính; phần A sửa ở cây chính, phần B ở worktree nhánh tạm `wip-ui-b3`. Container mất thì làm lại A, B theo spec 192.
- Khoá lại 068 (câu lỗi model "Chọn hoặc gõ tên model (1–200 ký tự).") và 062 AC-18 (giữ kênh đẩy ở trang của admin bị hạ, bỏ SharedWorker để chặn được thật, để tình huống "trang còn cũ" không phụ thuộc tốc độ máy; điều kiểm tra giữ nguyên).
- E2e đầy đủ sau khi gộp vòng 3 (538430a): 1597 xanh, 10 đỏ = 9 cổng cứng (chạy riêng 27/27 xanh) + 062 AC-18 (đua, đã sửa). Unit 9283 xanh.
- Sửa theo reviewer đã gộp, 192 thêm ca và khoá lại; còn: chạy lại toàn bộ, chụp r4, designer nghiệm thu, tester thử lại.
- Đề nghị cập nhật `apps/app/web/CLAUDE.md`: bỏ mô tả ô "Mở issue bằng URL" đã xoá, thêm `section`, `nav-memory`, `leave-question`, `More`, `--frame-gap`/`--bar-h`. Chưa sửa, chờ user.
- Khoá lại 006b AC-A2, AC-A3: rời trang issue trước khi bản dịch mới về (đang xem thì app tính là đã đọc, đúng luật; test cũ thua cuộc đua khi máy chậm, tái hiện chắc chắn bằng chờ 2 giây). Điều kiểm tra giữ nguyên.
- Sau review (ea20de9): unit 9285 xanh; e2e 1608 xanh, 11 đỏ = 9 cổng cứng (riêng 27/27) + 006b AC-A2, AC-A3 đã sửa. Ảnh r4 đã chụp, không trang nào tràn ngang.
- Còn: tester thử lại (2 người), designer nghiệm thu r4, sửa nốt, kết thúc (Bước 4).
- Vụn thấy ở r4 390px, đưa vào lượt sửa cuối: "Thiếu giờ" và "Ticket log" gãy dòng ở bảng chat; tên ngày gãy hai dòng cạnh ô ngày ở trang Worklog theo ngày; dấu "·" mồ côi cuối dòng ở đầu panel issue và Tình trạng; "3h 30m" sát mép ô ở Lịch.
- Lượt cuối 25/12 20:45 UTC: 2 tester + designer đã báo. Sửa ở `wip-ui-b3` (danh sách designer P1–P5, N1–N6 + lý do bị chặn giữ trên bảng nháp, "Sửa và log" ở điện thoại, Bộ rule, key AI) và `wip-ui-e2e` (Back từ trang đầy đủ về đúng panel, ghim không xếp lại khi đang đọc, link mời, menu Quản trị). Gộp, chạy toàn bộ, rồi Bước 4.
- 027 AC-24 đổi: Back từ trang đầy đủ (mở từ panel) về danh sách với panel đang mở, trước đây panel đóng.
- Hẹn dự phòng: 2026-12-26T01:25Z `trig_01UVGicxzLBuJJtbVrUGbJTk`.
- Chờ user quyết thêm: (a) giờ bắt đầu app tự đặt có thể chồng worklog đã có, và không hiện trước khi log (đổi server); (b) server trả hết lỗi của một dòng một lần, và cho bảng nháp biết ticket nào cần tham chiếu; (c) "Worklog theo ngày" và "Worklog của tôi" chọn một tên; (d) thứ tự nút trong hộp thoại; (e) sticky 264px; (f) rút chữ trang cài đặt; (g) "Kết nối Jira/Slack" dễ lẫn "Cài đặt Jira/Slack"; (h) gợi ý Todo ghi "Đánh dấu hôm nay" bị đọc thành nút.
- 092 AC-9 chập chờn hiếm (2 lần, qua khi thử lại). Chạy lặp: bản mới 73/73 và bản trước chiến dịch 73/73 xanh, chưa tái hiện nên chưa rõ nguyên nhân; story 161 từng sửa đúng chỗ này. Không sửa mò.
- Ghim: bấm nút trong panel thì dòng giữ chỗ tới khi đóng panel; nút ghim trên dòng vẫn xếp lại ngay (111 AC-13 giữ nguyên).
- Lỗi thật tìm thấy lúc gộp: "Đánh dấu chưa đọc" rồi j/k làm các issue sau không tự đánh dấu đã đọc; đã sửa, có ca 192.
- Audit không có điểm chặn. Chờ user: ADR-0025 còn ghi Proposed dù đã dùng từ 027, xin chuyển Accepted; `apps/app/web/CLAUDE.md` dòng 54 vẫn tả menu hẹp là "một hàng cuộn ngang" (nay là ngăn kéo).
- Đợt "Có gì mới" `2026-12-26-ui-polish` để cờ phát hành (tự quyết theo mặc định), 4 điểm và một dòng sửa lỗi.
