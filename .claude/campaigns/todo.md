# Campaign todo
- Trạng thái: đang chạy từ 2026-12-22.
- Mục tiêu: có tool Todo dùng thật hằng ngày (story 145–152 và 157–160), rồi quyết có làm AI nhập nhanh (153) theo cổng K2. Lộ trình: `docs/product/tools/todo/roadmap.md`.
- Quyền uỷ: **toàn bộ** (user 2026-12-24, nguyên văn: "tôi cho bạn quyền duyệt mọi thứ, những điểm đặc biệt thì cuối chiến dịch hỏi tôi, hoặc chỉ report tôi, cả quyền lock e2e tôi cũng cấp cho bạn không được hỏi tôi"). Orchestrator tự duyệt mọi GATE, tự chạy `pnpm e2e:lock`. Điểm đặc biệt (nhóm "Phải hỏi user" của `/advise`): chọn hướng đảo lại được, ghi vào "Cần user xác nhận"; việc không đảo lại được thì gác, không làm. Không tự merge PR. Không giả kết quả K1, K2.
- Đã cho phép riêng: sửa và re-lock e2e **088** ở story 145, chỉ các chỗ liệt kê nhóm sidebar và tool cấp được; user xem thay đổi trước khi khoá.
- Đã cho phép riêng (user 2026-12-23): sửa dòng 654 e2e **145** (AC-8, link thành bấm được) ở 146b; user xem thay đổi trước khi khoá.
- Đã cho phép riêng (user 2026-12-23): orchestrator tự khoá e2e của **146b**, gồm dòng 654 ở trên, không cần dừng cho user xem trước. Chỉ cho 146b.
- Đã cho phép riêng (user 2026-12-23): thêm và khoá **một** e2e mới vào 146b cho ca "dán nhiều dòng vào sticky trống trên màn hình thấp" (review tìm ra lỗi sập bảng). Test phải đỏ trên `d81183d`, xanh sau khi sửa.
- Đã cho phép riêng (user 2026-12-23): khoá 51 e2e của **147**; lúc implement được sửa **lỗi kỹ thuật** của riêng `e2e/specs/147-todo-today-strip.spec.ts` rồi khoá lại (không đổi hành vi, câu chữ hay điều kiện kiểm), báo user từng chỗ.
- Đã cho phép riêng (user 2026-12-24): khoá 49 e2e của **157**; sửa **lỗi kỹ thuật** của riêng `e2e/specs/157-todo-child-sticky.spec.ts` rồi khoá lại (không đổi hành vi, câu chữ hay điều kiện kiểm), báo user từng chỗ.
- Đã cho phép riêng (user 2026-12-24): khoá 60 e2e của **158** và 8 chỗ sửa của 157; sửa **lỗi kỹ thuật** của riêng `e2e/specs/158-todo-close-child-sticky.spec.ts` rồi khoá lại (không đổi hành vi, câu chữ hay điều kiện kiểm), báo user từng chỗ.
- Đã cho phép riêng (user 2026-12-24): khoá 53 e2e của **159**; sửa **lỗi kỹ thuật** của riêng `e2e/specs/159-todo-free-board.spec.ts` rồi khoá lại (không đổi hành vi, câu chữ hay điều kiện kiểm), báo user từng chỗ.
- Đã cho phép riêng (user 2026-12-24): e2e **159** AC-9 "Hai tab", hạ số kết nối đẩy phải chờ từ 2 xuống 1 rồi khoá lại; duyệt câu "Chưa đổi được kiểu xếp. Hãy thử lại.".
- Nhịp: **tự động, chạy liền** tới khi hết usage; hẹn lặp gọi `/campaign resume todo` để chạy tiếp khi có lại usage (user 2026-12-24).
- Nhánh: `claude/admiring-heisenberg-398if9` · PR: không tự tạo; cuối chiến dịch hỏi gộp/tách
- Điều kiện dừng: verify đỏ 3 vòng; cần đổi hành vi hoặc e2e đã khoá ngoài quyền uỷ; tới K1, K2; 145 vượt cỡ M (tách rồi hỏi).

## Thứ tự
| # | Mục | Skill | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | 145 khung tool, sticky, ghi nhanh | /feature | ✅ | 4f1eb37 |
| 2a | 146a sửa, xoá, hoàn tác, gập việc xong | /feature | ✅ | b498cab |
| 2b | 146b sắp xếp, chuyển, dán nhiều dòng, link | /feature | ✅ | d96dccb |
| 2b-1 | Unit Worklog "không tới được (dns)" chập chờn: `http-jira-gateway.test.ts` (dòng 99, 172, 265 khu vực) gọi DNS thật, hạn 1,5 giây; CI đỏ ở `6317b24`, xanh lại khi không đổi code | /bugfix | ✅ (story 154) | d1780fb |
| 2b-2 | Todo: dán nhiều dòng thì danh sách cuộn xuống cuối, tưởng thiếu việc đầu; cho thấy từ dòng đầu vừa dán. Không phá e2e 146b AC-13, AC-21 | /bugfix | ✅ (story 155) | 2012674 |
| 2c | 156 sao lưu `app.db` định kỳ | /feature | ✅ | a83cf09 |
| 3 | 147 dải Hôm nay | /feature | ✅ | 272f341 |
| 3b | Sửa danh sách "Hôm qua còn…" của 147, rồi merge PR #46 | – | ✅ (user merge 2026-12-23) | 487dee5 |
| 3c | 157 mở việc thành sticky con (ADR-0063 trước spec) | /feature | ✅ | be0158d |
| 3d | 158 đóng sticky con, mở lại | /feature | ✅ | b2ffbd8 |
| 3e | 159 kéo sticky tới vị trí bất kỳ (bản kéo thử ở bước design, ADR-0064) | /feature | ✅ | aef4f28 |
| 3e-1 | E2e 092 (nhắc giờ Worklog) đỏ ngẫu nhiên: AC-9 "Banner tới giờ" (nguyên nhân ở Workflow log 145), AC-5 và AC-12 (đọc body khi trang đã chuyển đi; chưa chẩn đoán AC-5). User đồng ý thêm mục này 2026-12-24; **cho user xem bản sửa trước khi khoá lại 092** | /bugfix | ✅ (story 161; user duyệt khoá lại 092 ngày 2026-12-24) | d034986 |
| 3e-1b | 162 menu ⋯ thành dropdown có icon, thêm "Lên đầu" (user yêu cầu 2026-12-24; làm trước 150a vì 150a thêm nút vào menu này) | /feature | ✅ | eb0f1cd8 |
| 3e-2 | 150a cờ Quan trọng, hạn cho việc gõ tay (user đồng ý tách 2026-12-24, làm trước K1; chừa chỗ cho issue) | /feature | ✅ | ca06e0ca |
| 3e-3 | 151a gợi ý hai nhóm cho việc gõ tay (tách từ 151, làm trước K1) | /feature | ✅ | 4382866d |
| 3f | 160 dây nối | /feature | **gác** (user 2026-12-24: tạm gác, có thể không làm); `next` bỏ qua mục này, chỉ làm khi user nói; hỏi lại ở replan sau K2 | |
| 4 | 148 sticky issue của tôi | /feature | chờ (cần user: K1; ADR-0061 trước spec) | |
| 5 | 149 issue vào Hôm nay | /feature | chờ | |
| 6 | 150b cờ Quan trọng, hạn cho issue | /feature | chờ (sau 149) | |
| 7 | 151b gợi ý: ghép issue, câu nhắc | /feature | chờ | |
| 8 | 152 lệnh số đo dùng thật | /feature | chờ | |
| 9 | Replan sau K2 | /roadmap replan todo | chờ (cần user: K2, 3 tuần) | |
| 10 | 153 AI nhập nhanh | /feature | chờ (K2 đạt; cần user: re-lock e2e 115) | |

146 đứng trước 147 (user chốt 2026-12-23): 145 chưa sửa/xoá được nên gõ nhầm là kẹt; dùng thật bắt đầu sau 146. Không làm chọn cỡ hay kéo dãn sticky (user chốt 2026-12-23), sticky tự cao theo nội dung. Cả hai chỉ cần 145.

K1 xong sớm thì chèn mục 4, 5 ngay sau 3d (replan 2026-12-23). Số dành cho Todo: story 157–169, ADR 0063–0069; PR #47 giữ 170–178 và 0070–0072.

## Hẹn kế
Hẹn lặp **mỗi giờ** (phút 17, UTC) · `trig_01JiFt99zEe2fTKWH2ritg1b` · `/campaign resume todo`. User 2026-12-25: hẹn liên tục cho tới khi xong chiến dịch. Chỉ xoá khi xong, hoặc khi mọi mục còn lại đều chờ user.
Tới hẹn: mục đang chạy (agent còn sống) thì để yên; agent đã chết vì hết usage thì xem `git status` và Workflow log rồi làm tiếp từ phần đã có, không làm lại từ đầu. Mỗi bước xong thì commit và push ngay.
Sau 161: 148 chờ K1, kéo theo 149–152. Mục kế là 150a (3e-2), không chờ gì.

## Cần user xác nhận cuối chiến dịch
- **159, CI của `main` đỏ ổn định** (từ PR #49): e2e AC-7 "Mép trên lệch…" ghi cứng 48px, font của CI (tái hiện được bằng DejaVu Sans) làm dải tên cao hơn. App đúng, test sai. Đã có bản vá (đo dải tên thật bằng `clearance`), user duyệt, đã sửa và khoá lại 2026-12-24 (53/53 xanh với Inter và DejaVu Sans); CI của `main` chỉ xanh khi nhánh này được merge. Chi tiết: Workflow log 159.
- **PR #52** (hai bản sửa e2e 092, 159, gỡ CI đỏ của `main`): đã merge 2026-12-24.
- 162: menu đứng yên nên "Dời phải" liên tiếp đưa sticky chui dưới menu (bấm ra ngoài là thấy lại); từ dùng thử, chờ user chọn: thêm cách đặt thẳng vào vị trí bất kỳ, câu ở khay của lệnh trước còn nằm lại.
- 162: canvas https://claude.ai/artifact/MeRFYT4udfyDaXWpjjkgLH, user chưa xem; mục menu có icon kèm chữ (không bỏ chữ); ở màn hẹp bấm "Lên" liên tiếp thì tên việc có thể chui dưới menu.
- 162: "Lên đầu" cho việc từng bị bỏ ở GATE design 147, nay user yêu cầu lại; có ở cả việc, sticky và dải Hôm nay (orchestrator chọn). Bấm ra ngoài nay đóng menu. Khoá lại 2 chỗ ở e2e 157 theo quyền uỷ. Bỏ "chừa 18px khi mở ⋯" đã duyệt ở 150a, vì menu nổi không cần nữa.
- E2e ngoài Todo đỏ một lần khi máy bận, chạy lại xanh, chưa sửa: 030 AC-20, 006b AC-A2 (Issue Translator), 092 AC-5 (Worklog, khác lỗi đã sửa ở 161). Đề xuất một `/bugfix`.
- 159: khoá lại 7 chỗ của e2e 159 (chờ danh sách request bằng `expect.poll`, không đổi điều kiện kiểm); lỗi kỹ thuật của test, app đúng.
- 151a: từ dùng thử, chờ user chọn: đặt hạn "hôm nay" bằng một lần bấm; câu trống của dải nhắc nút "Chọn" (đổi e2e 147). Canvas https://claude.ai/artifact/PhEmvd3Ao9Hah8o9U5LTbB, user chưa xem.
- 151a: "sắp tới" là hôm nay cộng 3 ngày; mỗi nhóm hiện 3 việc kèm "Xem cả n"; việc gốc nhường việc con; tự gập khi dải đủ 3 mục, dưới 900px mặc định gập; việc thôi đủ điều kiện để lại dòng xám tới lần sắp lại.
- 150a: từ dùng thử, chờ user chọn: thêm "Bỏ hạn" thẳng vào menu; câu giải thích ở menu của việc đã xong; ô hạn khuất nút Lưu ở màn thấp.
- 150a: khoá lại ba test e2e 162 (AC-2, AC-5, AC-8) vì menu có thêm hai mục của 150a.
- 150a: user duyệt design và năm câu hỏi mở theo đề xuất (2026-12-24). Tách 151a (gợi ý cho việc gõ tay) làm trước K1: orchestrator tự quyết theo quyền uỷ, báo user. Migration là **0051** (catchup đã vào `main` với 0048–0050).
- PR #46 (145–147, 154–156) đã merge 2026-12-23, migration 0043–0045 không trùng. 157 trở đi ở PR mới, cùng tên nhánh, làm lại từ `main`; chỉ tạo PR khi user yêu cầu.
- 146a: chữ đã "Xoá" vẫn nằm trong `app.db` và bản sao lưu. Trước khi cấp Todo cho member, chờ user quyết: tự xoá chữ sau bao nhiêu ngày (advisor đề xuất 30, giữ hàng). Mất hẳn, không khôi phục được.
- 145: re-lock e2e AC-6 (đảo thứ tự `unroute`/`abort`), user đã đồng ý 2026-12-23.
- 145: test 092 "Banner tới giờ" (Worklog) chập chờn có sẵn, đã tìm ra nguyên nhân (Workflow log 145); đỏ lại một lần ở verify của 156; ở 159 thêm AC-5 và AC-12 cũng đỏ ngẫu nhiên (AC-5: 1/8 lượt ở cả bản trước và sau 159, không do 159); user đồng ý sửa 2026-12-24, xem mục 3e-1.
- 146b: orchestrator khoá 48 e2e mới và dòng 654 của 145 theo quyền user cấp 2026-12-23.
- 146b, nút "Lên đầu" cho việc: user chốt **bỏ** ở GATE design 147 (2026-12-23), dải Hôm nay thay chỗ đó.
- 157: hai luật "chưa tick được" và "tầng trên mở lại" chuyển từ 158 sang 157. Khoá 49 e2e; sửa rồi khoá lại hai chỗ: AC-3 thêm sticky đệm (lỗi kỹ thuật), AC-5 thứ tự việc đã xong (user đồng ý 2026-12-24).
- 157: migration **0046**; `git fetch` rồi kiểm lại số ngay trước merge.
- 158 làm ngay sau 157 (bảng phình khi sticky con đã xong còn nằm lại); đọc mục "158, đọc trước khi viết spec" trong spec 157.
- 159: **PR #49** (đã merge 2026-12-24; từ 161 làm ở nhánh làm lại từ `main`), "Có gì mới" đợt `2026-12-24-todo-free-board` (orchestrator chọn phát hành).
- 159: migration **0047** trùng số với nhánh PR #47 (0047–0049 của slack-catchup). User 2026-12-24: chưa build bản nào của nhánh đó, nên `app.db` thật chưa chạy 0047. PR merge trước giữ số, PR sau đánh số lại; `git fetch` rồi kiểm lại ngay trước merge.
- 159: e2e khoá 53 test, khoá lại hai chỗ: AC-2 thêm bước đưa focus về ô tên (lỗi kỹ thuật), AC-9 số kết nối từ 2 xuống 1 (user đồng ý).
- 159, từ dùng thử, chờ user chọn: giữ cách xếp cũ qua tải lại; dấu hiệu có sticky nằm dưới; chỗ trống cho form, sticky con (user đã chọn "được che"). Orchestrator khuyên để tới khi dùng thật.
- PR **#48** (157, 158) đã merge 2026-12-24, migration 0046. 159 trở đi ở PR mới, cùng tên nhánh, làm lại từ `main`; chỉ tạo PR khi user yêu cầu.
- 159: user đã dùng thật và chốt làm (2026-12-24): "cần cho user tự sắp xếp". Orchestrator hiểu là tự đặt vị trí sticky; kéo việc giữa các sticky vẫn hoãn theo lộ trình.
- 158: xem lại sticky đã ẩn phải bỏ tick việc gốc, từng tầng một; dùng thử thấy vướng nhất. Chờ user chọn: để tới K2 (orchestrator khuyên) hay thêm story "xem mà không bỏ tick".
- 158, từ dùng thử, chờ user chọn có làm không: xoá việc gốc có việc con đã xong thì khay nói thêm; ⋯ tự đóng khi bấm ra ngoài (có từ 146).
- 158: khoá 60 e2e và 8 chỗ sửa của 157 (user duyệt 2026-12-24); không sửa e2e nào sau khi khoá.
- 158: 152 không đếm riêng được "việc gốc xong do đóng sticky" (nút và ô tick là cùng một lệnh), trái ghi chú ở lộ trình; "Hiện lại" rồi đóng lại làm mất `done_at` cũ.
- 147: khoá 51 e2e mới, rồi khoá lại hai lỗi kỹ thuật của riêng file đó (AC-5 thứ tự thả request, AC-10 chờ nhầm nút); đã báo user 2026-12-23.
- 147: danh sách "Hôm qua còn…" gập còn một dòng khi dải đủ 3 mục, thay vì ẩn hẳn; user duyệt đổi AC-8 và khoá lại e2e 147 (2026-12-23).
- 147: cách dùng thật cần xem ở K2: chọn một việc mất hai lần bấm; "Bỏ khỏi Hôm nay" không nói việc còn ở sticky.
- Mục 148, 149 đọc "Để lại cho story sau" trong spec 147 (dòng "149, đọc trước khi viết spec").
- 156 (mục 2c): user đồng ý 2026-12-23: ca rollback chỉ cảnh báo + hướng dẫn (sao lưu định kỳ không cứu ca này); mỗi ngày một bản; bản sao cùng ổ với DB. Design và 3 e2e mới đã duyệt, đã khoá 2026-12-23.
- 156: từ lượt dùng thử, chờ user chọn có làm không (phải đổi e2e 156 nếu sửa chữ): hộp "dữ liệu hỏng" nói thêm "đừng ghi thêm, việc ghi sau giờ bản sao sẽ mất" (orchestrator khuyên làm).
- 156, ứng viên story sau: lệnh chép lại việc Todo sau rollback; `deploy`/`rollback` báo nhầm `db_corrupt` khi DB chỉ đang bị khoá.
- 155: khoá thêm 3 e2e mới, user duyệt 2026-12-23; không đổi test nào đã khoá.

## Việc user phải làm tay
- 150a: trên Chrome/Edge Windows: thứ tự ngày/tháng trong ô hạn, chọn bằng lịch (lịch có bị cắt không), Escape khi lịch mở, Unikey/EVKey trong ô ngày.
- 162: trên Chrome/Edge Windows: ô "Chuyển sang…" trong menu (danh sách hiện đủ, chọn xong menu không đóng), cuộn bằng thanh cuộn thì menu đóng, chạm và vuốt nếu có màn cảm ứng.
- 159: kéo bằng touchpad và màn cảm ứng (nếu có), lăn chuột lúc đang kéo, đi bằng Tab trên bảng đã xếp, kéo lúc Unikey/EVKey đang soạn chữ; xem trên Windows bằng font Segoe UI.
- 145: thử gõ Enter bằng Unikey/EVKey trên Windows (việc không bị gửi nửa chừng hay gửi hai lần).
- 146a: thử Unikey/EVKey trong ô sửa tên việc và tên sticky (Enter, Escape giữa từ).
- 146b: dán bằng Unikey/EVKey (chế độ gửi chữ qua clipboard không được bật câu hỏi dán); sticky hẹp với số lớn ở dải đáy bằng font Segoe UI.
- 156: bảng kiểm B1–B4 (`docs/spikes/diagnose.md`) sau khi deploy; nên làm B3 (khôi phục thử) trước khi dùng thật Todo.
- **K1, đang chặn mục 4 (148)**: xem mục K1 trong lộ trình, ghi kết quả vào `docs/spikes/ghes-assignee-login.md`.
- 158: xem hàng nút "Xong việc gốc" và khay "Hiện lại" trên Windows bằng font Segoe UI.
- 157: xem dải tên sticky con ("Từ: …", tên dài) trên Windows bằng font Segoe UI.
- 147: xem dải trên Windows bằng font Segoe UI (tên dài, nhãn chủ đề).
- K2: dùng thật 3 tuần sau 152.
