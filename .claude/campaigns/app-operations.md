# Campaign app-operations
- Trạng thái: **đã duyệt** (user 2026-12-29: "Đồng ý hết, ghi vào chiến dịch và push đi"). Đợt 1 đã merge (PR #59, 2026-12-30). Đợt 2 đã merge (PR #60, 2027-01-01). Đợt 3 đang làm ở nhánh riêng, PR #63: đã xong mọi mục (228, 018, 230, 231), chưa merge. Mục kế là 19 (232b, duet), đợt 4.
- Mục tiêu: xong epic `docs/product/epics/app-operations.md` (220–233 và 018).
- Quyền uỷ: toàn bộ (user 2026-12-29): orchestrator tự duyệt spec, design và các GATE khác của skill con, tự chạy `pnpm e2e:lock`. Vẫn dừng hỏi khi: thêm dependency, đụng bảo mật, đổi hành vi ngoài epic, và các mục khác thuộc nhóm "Phải hỏi user" của `/advise`. Không bao gồm bỏ review.
- Nhịp: duet chạy liền các mục `b` của một đợt; Claude Code chạy các mục `f`, gửi user ảnh màn thật sau mỗi mục có giao diện.
- Nhánh: **đợt 3: `claude/app-operations-dot-3`, nền là `main`, PR #63 (nháp)**; chỗ nào dưới đây nói "nhánh chung" thì nay là nhánh này. PR #63 thay cho #62, tự đóng khi nhánh nền `claude/great-thompson-r5cdl9` bị xoá · PR đợt 1: #59 (đã merge) · PR đợt 2: #60 (đã merge) · PR: mỗi đợt một PR (user đồng ý 2026-12-29), để CI chạy e2e cho các mục `b` và để deploy sớm. Phiên nào push mục đầu tiên của đợt thì tạo PR theo mẫu của repo. User tự merge.
- Điều kiện dừng: verify đỏ 3 vòng; phải đổi hành vi ngoài epic; thêm dependency; tới mục của user hoặc của phiên kia.

## Hai phiên (quy ước tạm, không chép vào CLAUDE.md, skill hay docs)
Trước mỗi mục: `git fetch`, `git pull` nhánh trên. Biết mình là phiên nào bằng cách thử mở Chromium của Playwright.
- **Claude duet (không Chromium): mục `b`** = spec, domain, application, port và fake, migration, route, ADR. Bỏ design, e2e, dùng thử. Không đụng `e2e/` hay `apps/app/web/`. Spec viết cả AC của phần `f` và phải có mục "Hợp đồng API". Verify = `pnpm typecheck && pnpm test && pnpm e2e:lock:check && pnpm migrations:check`; xem CI của PR trước khi đóng mục, chưa có kết quả thì ghi "e2e chưa chạy" vào Workflow log. Có review độc lập trước khi đóng.
- **Claude Code (có Chromium): mục `f`** = design (từ canvas của epic), e2e và khoá, frontend, `user-tester` thử luồng thật trên app giả, `designer` soát màn thật, chụp màn gửi user, "Có gì mới", đóng story. Trước mục `f` đầu tiên của mỗi đợt: chạy `pnpm verify` để bắt lỗi do các mục `b`.
- **`f` cần đổi backend:** thiếu nhỏ trong hợp đồng thì tự sửa, ghi Workflow log; đổi hợp đồng hay domain thì thêm mục `b` mới cho duet.
- **Nhánh của duet:** push thẳng vào nhánh chung. Môi trường không cho thì push nhánh của mình, ghi tên nhánh vào Workflow log; user báo tên nhánh cho phiên `f` để merge về.
- **Gặp mục không thuộc phiên mình:** commit, push, dừng, không hẹn giờ. Báo user: vừa xong gì, mục kế, phiên nào chạy, lệnh cần gõ.

## Thứ tự
Mọi mục chạy bằng `/feature <số>`.

| # | Mục | Phiên | Trạng thái | Commit đóng |
|---|---|---|---|---|
| | **Đợt 1: bắt đầu đo** | | | |
| 1 | 220b đếm lượt dùng (kèm ADR đo gì, giữ bao lâu) | duet | ✅ (story còn mở, đóng ở 220f) | 81071972 |
| 2 | 221b ghi lỗi (đọc ADR-0086 "Ràng buộc cho 221 và 222") | duet | ✅ (story còn mở, đóng ở 221f) | d9946dfa |
| 3 | 222b đo tốc độ và máy (đọc ADR-0086 "Bổ sung 222") | duet | ✅ (story đóng, chỉ có phần b) | 826caf31 |
| 4 | 229b ghi lúc issue đóng | duet | ✅ (story đóng, chỉ có phần b) | fdba9fba |
| 5 | 220f gửi tín hiệu dùng (không có màn hình) | Claude Code | ✅ (story đóng) | 4d9289ee |
| 6 | 221f báo trang web hỏng | Claude Code | ✅ (story đóng) | a3d51d41 |
| – | Deploy để số liệu bắt đầu tích | user | PR #59 đã merge; chờ user deploy (không chặn đợt 2) | |
| | **Đợt 2: nhìn thấy và báo được** | | | |
| 7 | 223b nhắn tin | duet | ✅ (story còn mở, đóng ở 223f) | 7786f756 |
| 8a | 224b API trang Mức sử dụng | duet | ✅ (story còn mở, đóng ở 224f) | ff1f37e |
| 8b | 225b API trang Lỗi | duet | ✅ (story còn mở, đóng ở 225f) | 9d657141 |
| 8c | 226b API trang Tốc độ | duet | ✅ (story còn mở, đóng ở 226f) | 9b818db3 |
| 9 | 227b việc cần xử lý, thông báo việc nặng (đọc "Để 227 lưu ý" trong spec 224, 225, 226) | duet | ✅ (story còn mở, đóng ở 227f) | acfd1b6f |
| 9b | 233b thu hồi tin đã gửi (user duyệt thêm 2026-12-30) | duet | ✅ (story còn mở, đóng ở 233f) | edc68e50 |
| 10 | 223f, làm chung với 233f: một lần dựng màn Nhắn tin, mỗi story vẫn có spec và file e2e riêng (đọc "Để phần `f` lưu ý" trong hai spec) | Claude Code | ✅ (đóng cả hai story) | 7847908a |
| 11 | 224f (đọc "Để phần `f` lưu ý" trong spec 224) | Claude Code | ✅ (story đóng) | ee978f42 |
| 12 | 225f (đọc "Để phần `f` lưu ý" trong spec 225) | Claude Code | ✅ (story đóng) | 8c703e92 |
| 12b | 234b ba trang Lỗi, Tốc độ, Cần xử lý biết đã báo ai, lúc nào (user duyệt thêm 2026-12-31) | duet | ✅ (story còn mở, đóng ở 234f) | 0ee64d1d |
| 13 | 226f (đọc "Để phần `f` lưu ý" trong spec 226) | Claude Code | ✅ (story đóng) | c45f34ec |
| 14 | 227f (đọc "Để phần `f` lưu ý" trong spec 227; đừng deploy đợt 2 khi chưa có trang này) | Claude Code | ✅ (story đóng) | ce19437a |
| 14b | 234f (đọc "Để phần `f` lưu ý" trong spec 234), xong trước khi deploy đợt 2; làm kèm dấu báo việc gấp ở đầu menu, chỉ hiện khi có việc nên làm ngay (user duyệt 2026-12-31) | Claude Code | ✅ (story đóng) | 0760f991 |
| – | Merge PR #60, deploy, dùng thật hai tuần, xem lại ngưỡng | user | chờ (làm được ngay) | |
| | **Đợt 3: dọn dữ liệu** (không cần chờ hết hai tuần) | | | |
| 15 | 228b trang Dữ liệu | duet | ✅ (story còn mở, đóng ở 228f) | adebd03b |
| 15b | 018b tạm dừng quét board (đọc "Để 018 lưu ý" trong spec 228) | duet | ✅ (story còn mở, đóng ở 018f) | 926316cb |
| 16 | 230b dọn nội dung issue đã đóng | duet | ✅ (story còn mở, đóng ở 230f) | e063c030 |
| 16b | 231b dọn bộ đệm bản dịch | duet | ✅ (story đóng, chỉ có phần b; màn hình ở 230f) | 2fbcff4c |
| 17 | 228f, 018f (đọc "Để phần `f` lưu ý" trong spec 228 và spec 018) | Claude Code | ✅ (đóng 228 và 018) | 2c3e1c96 |
| 18 | 230f (đọc "Để phần `f` lưu ý" trong spec 230) | Claude Code | ✅ (story đóng) | 8ef36627 |
| | **Đợt 4: góp ý** | | | |
| 19 | 232b | duet | chờ (7) | |
| 20 | 232f | Claude Code | chờ (19) | |

## Hẹn kế
Không hẹn. 234f làm ở `claude/relaxed-mayer-fk50bu`, đã đưa về nhánh chung và cập nhật mô tả PR #60 (user đồng ý 2026-12-31). Lần sau vẫn hỏi lại.

Đã gom đợt 2 (`2027-01-01-app-operations`, phát hành), đã vào `main` cùng PR #60 (user đồng ý 2027-01-01).

Trên nhánh đợt 3: phiên duet đã hết việc, mục 17 làm ở `claude/relaxed-mayer-fk50bu`, đã đưa về nhánh đợt 3 và cập nhật mô tả PR #63 (user đồng ý 2027-01-01; lần sau vẫn hỏi lại). Mục 18 cũng làm ở đó, đã đưa về nhánh đợt 3 và cập nhật mô tả PR #63 (user đồng ý 2027-01-01; lần sau vẫn hỏi lại). **Chờ user**: merge PR #63. Đã gom "Có gì mới" của đợt 3 (`2027-01-01-app-data-cleanup`, phát hành). Sau đó duet làm mục 19 ở nhánh mới từ `main` khi PR #63 đã merge. Trước khi làm phải `git fetch`, xem nhánh đợt 3 và `main` có gì mới. Migration mới lấy từ 0068, ADR mới từ 0090.

## Cần user xác nhận cuối chiến dịch
- Đợt `2027-01-01-app-data-cleanup` (đợt 3: 018, 228, 230): orchestrator chọn phát hành; 4 điểm.
- 230f: thêm câu ở hộp xác nhận: "Issue chưa ai đọc vẫn có thể bị dọn: chưa đọc không phải lý do để giữ, trừ khi có người tự bấm Đánh dấu chưa đọc." (luật đã duyệt, hộp chưa nói).
- 230f, từ dùng thử, chưa làm, chờ user chọn: danh sách issue sẽ dọn nằm cuối hộp, cửa sổ thấp phải cuộn mới thấy; issue được giữ chỉ có số, không có tên; danh sách Backlog không đánh dấu issue nào đã dọn; hộp issue đã dọn chưa nói trước là bản dịch cũng mất; Huỷ giảm số ngày thì ô vẫn giữ số vừa gõ; tắt khi chưa dọn gì vẫn nói "Nội dung đã dọn không tự quay lại".
- 230f, để lại: tiêu đề hộp theo luật lúc mở hộp, admin khác vừa đổi thì có thể sai số cũ (server vẫn chặn xoá nhầm).
- 230f: câu lỗi "Chưa lưu được" có thể đứng cạnh trạng thái đã lưu khi mất câu trả lời lúc tắt hay tăng ngày (trạng thái hiện đúng).
- 230f: nâng trần bundle operations 227 → 234 (đo 233,4), phần lớn là câu chữ; CSS 37,9 trên trần 38, rất sát.
- 230f: khác canvas epic: một hộp vừa xem trước vừa xác nhận; nhập số ngày (14–365) thay ba nút chọn; title trong danh sách mở trang issue của app ở tab mới, không mở GitHub; danh sách chia trang 100 dòng; Tắt thì không hỏi lại.
- 228f, 018f: khoá lại e2e 224, 225, 226 (thêm mục Dữ liệu vào menu) và 120a (câu đầu danh sách ở trang Project: "đang quét" thành "đang theo dõi", thêm câu nói về Tạm dừng quét).
- 018f: thêm nút "Tải nội dung mới" ở trang issue khi board tạm dừng; cư xử như dán URL, nên nội dung mới của issue đang mở vẫn báo cho mọi người như thường.
- 018f: trang Tình trạng ghi board đang tạm dừng (ngoài AC). Chưa làm: trang Thêm project nói board đó "đang tạm dừng quét".
- 228f, 018f: nâng trần bundle: admin 215, identity 181, operations 227 (đang 226,8, rất sát).
- 228f, chưa làm, chờ user chọn: thứ lớn nhất có thể mang tên "Khác"; "Chưa thấy bản sao lưu nào" viết mờ, không có lối đi tiếp; đổi project đi từ trang Dữ liệu thì quay về trang Dữ liệu.
- 018f, chưa làm, chờ user chọn: màn Đổi project không cho biết board đang tạm dừng; trang Tình trạng dùng chữ "Poll" và chỉ liệt kê board khi có từ 2 board, nên app một board không thấy dòng tạm dừng; câu "nhờ admin" không nói nhờ bằng cách nào; trang issue chưa tải nội dung không có hộp "có thể đã cũ"; nút ở hộp Gỡ xếp ngược với hộp Tạm dừng (có từ 120a).
- 228f, 018f, ba lỗi nhỏ để lại: đọc số liệu hai lần khi mở lại trang Dữ liệu từ cache; hàng đứng ở "Chờ quét lại" tới khi mở lại trang, nếu đọc lại lỗi đúng lúc board được tạm dừng rồi quét lại ở nơi khác; huỷ hộp Quét lại khi admin khác vừa bật quét thì mất focus (mới đọc code, chưa dựng).
- Đợt `2027-01-01-app-operations`: orchestrator chọn phát hành; 4 điểm. Không nhắc câu tin thu hồi "không có thông báo nào" (233, chờ user chốt) và dấu ở đầu menu (234).
- 234f: ô "Ghi là đã báo" tự bỏ tick khi bỏ chữ soạn sẵn (user duyệt 2026-12-31; làm cả chọn hết rồi gõ đè). Còn sót: xoá dần gần hết rồi viết tiếp; hoàn tác thì không tự tick lại.
- 234f, từ dùng thử, chưa làm, chờ user chọn: mục Đã gửi chưa nói tin được ghi là đã báo gì; Cần xử lý và Lỗi chưa ghi ai đã hỏi thăm; bấm menu Lỗi mở lại trang một người vừa xem; tiêu đề tab không báo việc gấp.
- 234f: đợt hỏng đã qua chưa báo ai mà hệ khác đã báo hết thì trang Lỗi vẫn ghi "Không còn ai cần nhắn ngay." (hiếm, nút Báo vẫn còn).
- 234f: không có nút "Báo lại"; số "đã báo" không tính người gửi; dấu ở đầu menu là một hàng có chữ; form soạn tin có ô "Ghi là đã báo…" tick sẵn, bỏ chọn được.
- 234f: khoá lại e2e 234 một lần, chỉ sửa mốc chờ trong helper của test menu thu gọn, không đổi hành vi. Trần bundle operations 211 → 213.
- 227f, từ dùng thử, chờ user chọn: trang Tình trạng có vấn đề của translator mà Cần xử lý không nhắc, và menu có hai số riêng.
- 227f: mục Cần xử lý đứng đầu nhóm Vận hành; khoá lại e2e 224, 225, 226, chỉ thêm mục này vào danh sách menu. Khoá lại e2e 227 một lần sau review (câu chưa cấu hình AI, câu khi việc nền cũng hỏng).
- 227f: câu đầu trang nói "cần xử lý" khi có cả hai mức; trang và số ở menu tự hỏi lại mỗi 5 phút.
- 227f: "Dữ liệu của app có thể đã hỏng" đứng sau hệ ngoài và ổ đĩa trong nhóm Nên làm ngay (thứ tự của API).
- 227f: trần bundle operations 204 → 211, worklog-assistant 305 → 306, css 37 → 38.
- 234b: gồm cả trang Cần xử lý và tin hỏi thăm một người bị kẹt.
- E2e 145 AC-6 "Phiên hết hạn lúc đang lưu" đỏ 1 lần khi máy bận, chạy lại xanh; chưa rõ nguyên nhân.
- Gộp `main` (2026-12-31): nâng trần bundle theo tổng phần tăng của hai nhánh (shared 162, admin 210, identity 180, operations 194, css 37). Trang Lỗi thêm câu chữ cho 5 mã lỗi của phần tự log.
- E2e 220 AC-9 "đăng nhập không tính" (dòng 213) chập chờn: đọc danh sách tín hiệu trước khi sự kiện của Playwright kịp tới; đỏ 1 lần trong bộ đầy đủ, chạy lại 83 lần đều xanh. Đề xuất đổi sang `expect.poll`, phải khoá lại.
- 226f: trần JS nhóm Vận hành 194 → 204 kB. Đã nâng tiếp ở 227f.
- 226f: khoá lại e2e 224, 225, chỉ thêm mục Tốc độ vào danh sách menu Vận hành.
- 226f: khối "Từng chỗ" đứng trước "Máy chủ" (ngược canvas epic).
- 226f: thêm câu "mời thêm người" ở đầu trang; mốc máy nặng cố định: CPU thường gặp từ 80%, RAM từ 90%, ổ đĩa dưới 5 GB.
- 226f, từ dùng thử, chờ user chọn: câu "App bị đứng ở 4 lượt đo 5 phút" dễ hiểu nhầm (orchestrator khuyên đổi thành "Hôm nay có 4 khoảng 5 phút app bị đứng, lâu nhất 6,2 giây", phải khoá lại e2e 226); app chậm thì chưa có nút báo mọi người.
- 226f: app đứng từ 3 lượt đo trong ngày thì nêu ở câu chính; hệ ngoài chậm từ 2 lần thường ngày thì có huy hiệu. Trang Cần xử lý không tính hai điều này.
- 220f: 5 phút "quay lại" tính từ lúc rời tab hoặc cửa sổ mất focus. Trang bị chặn vì thiếu quyền không tính.
- 220f: đọc issue trong khung, mở trang đầy đủ rồi Back tính 3 lượt; màn báo "không tìm thấy" issue hay memo vẫn tính.
- 221f: lỗi code ở bước vào trang (`beforeLoad`) tính là trang hỏng. Mỗi lỗi báo một lần cho mỗi lần tải trang, tối đa 50.
- 225f: nút "Báo N người" chỉ có khi hệ ngoài có sự cố trong hôm nay; lỗi lẻ tẻ thì không. Nguồn "người dùng nhập sai" đổi tên thành "Thao tác bị từ chối".
- 225f: khoá lại e2e 224, chỉ thêm mục Lỗi vào danh sách menu Vận hành.
- 225f: trần JS nhóm Vận hành 179 → 191 kB, trần CSS 34 → 35 kB.
- 225f: sửa backend Slack Catchup: key AI riêng bị từ chối tính cho người đó, không tính là key chung hỏng (theo luật 221). Lỗi ghi trước bản này giữ nguyên.
- 224f: dựng nhóm menu "Vận hành" (Mức sử dụng, Nhắn tin) ngay trên Quản trị; khoá lại e2e 088, 145, 173 vì ba file này khoá danh sách nhóm.
- 224f: tin hỏi thăm gợi ý mời người nhận "nhắn lại qua chat" (app chưa có chỗ trả lời) và không nêu số ngày.
- 224f: trang Nhắn tin chuyển code sang `app/operations`, khu Quản trị nhẹ đi 9 kB. URL không đổi.
- 224f, từ dùng thử, chờ user chọn: nêu tên tool đã thu hồi ở người chỉ dùng tool đó (phải đổi API); nhắc chép tin gửi qua chat sau khi gửi hỏi thăm; trừ chính admin khỏi số người đang dùng.
- 233f: thêm AC-9, thu hồi xong gợi ý soạn tin đính chính cho người đã đọc.
- 223f: trần bundle khu Quản trị 210 → 216 kB (ADR-0074 cho phép kèm lý do).
- 223f, từ dùng thử, chờ user chọn (orchestrator khuyên để tới khi dùng thật): tên "Nhắn tin" và "Tin nhắn" gần giống nhau; xem trước nhóm nhận gồm ai; hỏi trước khi F5 lúc đang soạn.
- 233f: câu "Có gì mới" cho mọi người nói tin bị thu hồi biến mất "không có thông báo nào": giữ, sửa hay bỏ.
- Đề xuất story riêng: màn lỗi "Something went wrong!" đang là tiếng Anh; đổi sẽ phải khoá lại e2e 221.

## User đã duyệt
- 227f, dùng thử (2026-12-31): cửa sổ thấp (khoảng 600px) thì số ở mục Cần xử lý nằm dưới mép menu, trang chủ không cho thấy có việc gấp. Thêm dấu ở đầu menu, chỉ khi `severe` > 0, làm cùng 234f. Kiểu dấu và chỗ đặt do bước design của 234f chốt.

231: user duyệt cả 7 điểm dưới đây (2027-01-01: "Giữ cả bảy", gồm việc không giữ thêm bản dịch để dành của issue vừa dọn). Đổi điểm nào thì phải hỏi lại.
- 231: app không giữ lại bản dịch để dành của issue vừa dọn thêm một khoảng nào. Ai tải lại issue đó rồi bấm Dịch ngay, hay issue mở lại, thì AI phải dịch lại từ đầu, trừ title.
- 231: "cũ" là AI dịch đã đủ số ngày của luật dọn, dùng chung số ngày với issue; đoạn vừa được dùng lại gần đây cũng không được giữ thêm.
- 231: Ghim hay Quan tâm một issue không giữ bản để dành của nó trong bộ đệm. Bản dịch đang đọc được thì vẫn còn.
- 231: xem trước chỉ cho biết bao nhiêu đoạn và bao nhiêu dung lượng, không có danh sách, vì bộ đệm không biết đoạn nào của issue nào. Hai con số đổi thì phải xem lại.
- 231: ai đã bật dọn trước khi có 231 thì issue vẫn được dọn, bộ đệm thì chưa, tới khi xem trước lại.
- 231: tính tròn ngày giờ VN, nên có đoạn được xoá muộn hơn tới gần một ngày, không bao giờ sớm hơn.
- 231: issue mở lại thì app không dịch lại nội dung đang có bản dịch đúng, kể cả khi bản đó do model khác dịch.

230, phần `b`: user duyệt cả 9 điểm dưới đây (2027-01-01: "Giữ cả chín", gồm việc giữ issue có người được nhắc tên hoặc đã comment). Đổi điểm nào thì phải hỏi lại.
- 230: issue có người được nhắc tên hoặc đã comment cũng được giữ, không chỉ issue có người tự bấm Quan tâm. An toàn hơn, nhưng có thể làm số issue dọn được rất ít; xem trước nêu riêng con số này.
- 230: Ghim, Quan tâm, đánh dấu chưa đọc của bất kỳ ai đều giữ issue, kể cả tài khoản đang khoá.
- 230: issue đã đóng mà gần đây trên GitHub còn có người sửa hay comment thì chưa dọn.
- 230: issue app không còn quét thì hỏi GitHub trước; GitHub nói còn mở (kể cả issue chỉ nằm ở cột Done) hoặc không đọc được thì không bao giờ dọn.
- 230: title và bản dịch title luôn giữ, để danh sách và tìm kiếm không đổi.
- 230: xác nhận xong là dọn ngay, rồi mỗi ngày một lượt. Hạ số ngày hay bật lại thì phải xem trước lại. Số ngày từ 14 đến 365.
- 230: tải lại chỉ lấy bản gốc; ai bấm Dịch ngay thì trả lượt dịch theo luật có sẵn. Vừa tải lại hay vừa dịch thì issue được giữ thêm đủ số ngày đó.
- 230: issue mở lại thì app tự lấy lại nội dung và dịch lại bằng key của app, không báo ai.
- 230: việc dịch lỗi cũ của issue bị dọn thì bỏ luôn, không còn nằm ở hàng đợi.

018, phần `b`: user duyệt cả 10 điểm dưới đây (2027-01-01: "Giữ cả mười"). Đổi điểm nào thì phải hỏi lại.
- 018: ai được assign vào issue trong lúc board tạm dừng cũng không được báo khi quét lại; chỉ thấy issue ở tab Liên quan.
- 018: quét lại thì dịch bù mọi thứ đã lỡ, không giới hạn số lượng; không toast, không chuông, không chưa đọc, và không có cả toast tóm tắt mà roadmap cũ định làm.
- 018: chỉ admin tạm dừng được, kể cả board khai trong file cấu hình.
- 018: bản dịch đang chờ lúc tạm dừng thì giữ lại, quét lại mới dịch; bản đang chạy thì chạy nốt. Dịch bù xếp sau mọi việc dịch khác.
- 018: board tạm dừng vẫn mở issue bằng URL, tải nội dung, Dịch ngay được, và issue đó được dịch.
- 018: issue nằm trên hai board thì theo board đang quét: vẫn dịch, vẫn báo, đóng hay mở cũng theo board đó.
- 018: quét lại thì đếm 30 ngày không ai mở lại từ ngày bấm.
- 018: member biết nội dung là của ngày nào, không biết ai tạm dừng; admin thấy tên.
- 018: tạm dừng hết mọi board thì trang Tình trạng không báo quét lỗi hay quét trễ.
- 018: vài trường hợp hiếm vẫn có thông báo sau khi quét lại (issue lỗi lẻ ở vòng quét bù), hoặc thiếu thông báo (issue mới có ở cả hai board đúng lúc board kia bị GitHub lỗi).

228, phần `b`: user duyệt cả 9 điểm dưới đây (2027-01-01: "Giữ cả chín", gồm việc admin mở cũng tính là board có người mở). Đổi điểm nào thì phải hỏi lại.
- 228: app lưu thêm board nào có người mở trong ngày nào, giữ 365 ngày; không lưu ai, không lưu giờ, không lưu issue. Board chỉ một người xem được thì vẫn suy ra được ngày người đó mở.
- 228: "được mở" gồm mở Inbox hay Backlog của board, hoặc mở một issue nằm trên board. Admin mở cũng tính. Issue nằm trên nhiều board thì mọi board người đó xem được đều tính.
- 228: 30 ngày không ai mở thì nêu, số này cố định. Chỉ đếm từ lúc 228f lên máy thật, nên 30 ngày đầu chưa nêu board nào; board mới thêm hoặc thêm lại thì đếm từ lần quét đầu.
- 228: "board đang tốn gì" chỉ tính issue không nằm trên board khác đang theo dõi; dung lượng là cỡ chữ, hơi nhỏ hơn chỗ thật trên đĩa.
- 228: dòng board không ai mở ở Cần xử lý chỉ "để biết", không cộng vào số ở menu.
- 228: tốc độ tăng chỉ có cho cả app, không có cho từng loại dữ liệu; cần ít nhất 14 ngày số đo.
- 228: "cần lo" khi ổ đĩa không đủ cho 12 tháng nữa (chừa 5 GB, tính cả các bản sao lưu cùng to ra), hoặc đã dưới 5 GB.
- 228: dọn dữ liệu xong thì file không nhỏ lại, chỗ đó hiện là "chỗ trống" để app dùng lại.
- 228 (sửa kèm): bước tính khi gỡ board nhanh hơn với board rất nhiều issue, kết quả như cũ.

234, phần `b`: user duyệt cả 7 điểm dưới đây (2026-12-31: "Giữ cả bảy"). Đổi điểm nào thì phải hỏi lại.
- 234: chỉ tính tin soạn từ nút Báo hoặc Soạn tin ở các trang vận hành. Tin gõ tay ở trang Nhắn tin không tính, dù nói về Jira.
- 234: đã gửi là đã báo, không đợi người nhận đọc. Tin đã thu hồi không tính, kể cả với người đã kịp đọc.
- 234: hệ ngoài hỏng thêm trong cùng đợt thì vẫn là đã báo; hỏng một đợt mới thì phải báo lại. Đã hỏi một người thì tính cho đúng lỗi đó, trong ngày đó.
- 234: báo hết mọi người rồi thì dòng ở Cần xử lý, mức và số ở menu vẫn giữ nguyên, vì hệ ngoài vẫn đang hỏng.
- 234: admin gửi tin mà chính họ cũng bị ảnh hưởng thì tính là đã biết, admin khác không bị nhắc báo cho họ.
- 234: hai admin cùng soạn một lúc vẫn gửi trùng được; server không chặn, thu hồi một bản.
- 234: tin hỏi thăm ở trang Mức sử dụng chưa có dấu "đã hỏi" (ngoài phạm vi story này).

233, phần `b`: user duyệt cả 5 điểm dưới đây (2026-12-30: "Giữ cả năm"). Đổi điểm nào thì phải hỏi lại.
- 233: tin thu hồi biến mất với mọi người nhận, kể cả người đã đọc, và không để lại dòng "đã thu hồi". Người đã đọc tin sai không được báo; admin phải gửi tin đính chính.
- 233: admin nào cũng thu hồi được tin của admin khác, cả hai mức, không giới hạn thời gian.
- 233: admin vẫn thấy tin đã thu hồi trong mục Đã gửi, đủ nội dung, kèm ai thu hồi, lúc nào, và ai đã đọc trước đó. Nội dung không bị xoá khỏi DB và bản sao lưu.
- 233: không hoàn tác được, và không thu hồi riêng cho một người.
- 233: bấm "Đã hiểu" đúng lúc tin vừa bị thu hồi thì không báo lỗi, nhưng admin vẫn thấy người đó là chưa đọc.

Đợt 2, phần `b`: user duyệt cả gói 34 điểm (2026-12-30: "Đồng ý cả gói"). Hai điểm có việc phải làm:
- Thu hồi tin đã gửi: thêm story **233**, phần `b` làm trước 223f, phần `f` làm chung với 223f.
- 221: tài khoản GitHub chung bị thiếu quyền lúc người dùng bấm thì tính cho GitHub, không tính cho app, như lúc quét. Thay cách ghi trước đó; đã sửa. Lỗi ghi từ trước bản này vẫn nằm ở nguồn "app".

32 điểm giữ nguyên. Đổi điểm nào thì phải hỏi lại.
- 223: "mọi người dùng một tool" là mọi người được cấp tool đó, kể cả chưa dùng lần nào, và cả admin khác.
- 223: người nhận chốt lúc gửi. Người được cấp tool sau đó không thấy tin cũ. Không gửi cho chính mình và tài khoản đang khoá.
- 223: tin Thông tin nằm ở mục Tin nhắn mới trong khối tài khoản, mọi người đều có; chuông vẫn chỉ của translator. Mở mục đó là tính đã đọc.
- 223: admin xem được ai đã đọc, không xem được đọc lúc nào.
- 223: người nhận thấy tin từ "admin", không thấy tên người gửi.
- 223: nội dung là chữ thường, tối đa 1.000 ký tự; tin không tự xoá.
- 224: hai danh sách xếp theo người. Ai còn dùng một tool thì không vào "Chưa bắt đầu" hay "Lâu không dùng"; tool họ chưa mở chỉ thấy ở ô của tool đó.
- 224: người được cấp tool từ trước lần deploy 220 mà chưa từng dùng sẽ vào "Lâu không dùng" sau 30 ngày đếm, không vào "Chưa bắt đầu", vì app không biết trước đó họ có dùng không.
- 224: thêm nhóm "Chưa xếp" (canvas chưa có) cho người mới được cấp, chưa đủ số liệu, admin chưa dùng gì, và người không có tool nào.
- 224: tài khoản đang khoá không có trong trang và không có trong số đếm. Admin tính là được cấp mọi tool.
- 224: hai mốc chỉnh trong khoảng 1–90 ngày và 7–180 ngày, chung cho mọi admin. "Dùng đều" cố định là từ 10 trong 30 ngày (theo canvas).
- 225: sai token hay nhập sai trong lúc hệ ngoài liên quan đang hỏng thì tính cho hệ ngoài, không tính người đó sai. Có thể tính lây vài lỗi nhập sai thật xảy ra đúng lúc đó.
- 225: hệ ngoài coi là có sự cố khi từ hai người gặp lỗi gần nhau, hoặc một người gặp kéo dài từ 5 phút. Một lần chập chờn của một người chỉ được đếm.
- 225: canvas ghi "chưa dùng lại được", trang sẽ chỉ nói lần cuối gặp lỗi lúc nào, vì app không ghi lúc người ta làm được việc. Cũng không nói hệ ngoài "đã ổn".
- 225: danh sách người gặp lặp lại có thêm "bao nhiêu người khác cùng gặp" (canvas chưa có), và gồm cả lỗi của app chứ không riêng nhập sai.
- 225: trang của một người chỉ xem được hôm nay, không chọn ngày khác.
- 226: bảng Máy chủ so **ngày cao nhất của 7 ngày qua** với 7 ngày kết thúc 30 ngày trước, không so "hôm nay" với "30 ngày trước" như canvas: sáng sớm chưa có mấy người, và ngày cũ có thể là ngày nghỉ. Cần ít nhất 14 ngày số đo mới so được.
- 226: ngoài tỷ lệ 5%, app cần từ 10 request chậm và hệ ngoài cần từ 3 lần gọi hỏng mới coi là vượt ngưỡng, để vài lần lẻ không báo động.
- 226: hệ ngoài đang có sự cố (theo trang Lỗi) vẫn được nêu là cần để ý dù chưa vượt 5%.
- 226: tỷ lệ chậm chung của app luôn thấp vì trang web tự hỏi lại liên tục, nên trang có thêm danh sách tối đa 10 việc chậm nhiều nhất trong 7 ngày (canvas chưa có), mỗi việc tự xét theo cùng ngưỡng.
- 226: hàng đợi dịch chỉ "vượt ngưỡng" khi ngay lúc này có issue chờ quá 15 phút. Đang tạm dừng thì không tính. Số job hỏng và job hẹn thử lại hiện riêng.
- 226: "số người dùng" là số người có dùng app trong ngày, không phải số tài khoản.
- 226: khoảng chỉnh ngưỡng: mốc chậm 1, 2, 3, 5, 10 giây; hai tỷ lệ 1–50%; thời gian chờ 5–240 phút.
- 226: câu "6 trong 9 issue là của board không ai mở" trên canvas chưa làm được, vì app chưa đo việc mở theo board (228).
- 227: số ở menu chỉ đếm việc nên làm ngay và cần xem. Người chưa bắt đầu, lâu không dùng, và việc chậm chỉ tính theo 7 ngày nằm ở nhóm "Để biết", không vào số (canvas tính cả vào số 6), để số có thể về 0.
- 227: hệ ngoài chỉ là việc nặng khi đủ ba điều: hỏng kéo dài từ 30 phút; từ hai người gặp hoặc việc nền của app gặp; và từ nửa số lần gọi không được, hoặc vượt ngưỡng với từ 5 người gặp. Bị bảo gọi chậm lại (AI hết hạn mức) cũng tính là không được.
- 227: sao lưu hỏng một lần mà bản tốt gần nhất chưa quá 26 giờ thì chỉ là cần xem, chưa báo trên máy. Epic ghi "sao lưu lỗi" là việc nặng, nên đây là nới một chút.
- 227: ổ đĩa còn dưới 5 GB thì nêu, dưới 2 GB thì báo. Hai số này cố định, không chỉnh trên màn hình.
- 227: thông báo trên máy mỗi việc tối đa một lần mỗi ngày và cách nhau ít nhất 8 giờ; nhiều việc cùng lúc gộp một thông báo; không có tên người.
- 227: chưa có thông báo trên macOS. Chuyển sang Mac mini (PR #50) thì việc nặng chỉ còn thấy trên trang, cho tới khi có bộ gửi thông báo cho Mac.
- 227: lỗi của app chỉ nêu khi cùng một lỗi lặp từ 3 lần trong ngày; bỏ qua file trang không tải được (tab mở từ bản cũ) và lỗi không rõ vị trí.
- 227: không có nút "đã xong" hay ẩn dòng; dòng tự mất khi hết nguyên nhân. Người bị kẹt và lỗi của app tính theo ngày nên mất lúc nửa đêm.

Đợt 1, phần `b`: user duyệt cả 22 điểm dưới đây (2026-12-30: "Duyệt cả 22"). Đổi điểm nào thì phải hỏi lại.
- 220: web chỉ báo mở màn hình, server tự đếm thao tác; người mở một màn rồi đọc lâu chỉ tính một lượt.
- 220: "cùng lúc" = có lượt dùng trong 5 phút gần nhất; tab để quên không tính nên số hơi thấp hơn thực tế.
- 220: việc ở khu Quản trị, gỡ board và sửa quy tắc đóng không tính là dùng tool.
- 220 (sửa kèm, Identity): lưu quyền của member không còn làm mới ngày cấp của tool đã có. Ngày cấp đã bị ghi đè trước lần deploy này thì không khôi phục được.
- 221: không ghi khi người dùng xem thứ không có hoặc gõ sai lúc xem, khi chưa đăng nhập, thiếu quyền, hay đăng nhập sai. Chỉ ghi lần bấm làm việc gì đó mà bị từ chối.
- 221: token GitHub hoặc Jira, key AI riêng, số ticket bị từ chối thì tính là lỗi thao tác của người đó, không tính GitHub, Jira hay AI hỏng. (Riêng GitHub đã đổi 2026-12-30: tính cho GitHub, xem đợt 2 ở trên.)
- 221: job dịch đang tự thử lại thì chưa ghi, hết lượt thử mới ghi; job chờ key AI thì ghi ngay.
- 221: cùng một lỗi của cùng một người trong 10 phút gộp thành một dòng có số lần; mỗi người tối đa 300 dòng chi tiết mỗi ngày, số đếm theo ngày vẫn tăng.
- 221: báo trang web hỏng lưu thêm vị trí trong file JS của app (tên file, dòng, cột), không lưu câu báo lỗi.
- 221: lỗi giữ trong RAM khoảng một giây rồi mới ghi. Dừng hoặc deploy trên Windows tắt app ngay nên có thể mất lỗi của giây cuối.
- 222: thời gian của app không gồm lúc chờ GitHub, Jira, Slack, AI. Jira chậm thì tính cho Jira.
- 222: lần gọi bị từ chối vì token hay key riêng của người dùng không tính là hệ ngoài hỏng; tài khoản GitHub và key AI chung bị từ chối thì tính. Bị bảo gọi chậm lại thì đếm riêng, không tính là hỏng.
- 222: thời gian chờ dịch không gồm lúc app tắt, máy ngủ, hay admin tạm dừng hàng đợi. Job lỗi được dịch lại thì tính từ lúc bấm.
- 222: ngưỡng "chậm" sau này chỉ chỉnh được theo các mốc 1, 2, 3, 5, 10 giây.
- 222: đo thêm lần app đứng lâu nhất mỗi 5 phút (không có trong epic), vì lúc app bận thì từng request không tự thấy mình phải chờ.
- 222: số theo giờ giữ 30 ngày, theo ngày và số của máy giữ 365 ngày. CPU và RAM là mức cao nhất trong ngày; CPU tính trung bình 5 phút.
- 222: số đo gộp trong RAM, 5 phút ghi một lần. Dừng hoặc deploy trên Windows có thể mất 5 phút cuối.
- 229: "đóng" tính theo issue: còn mở ở một board đang theo dõi thì chưa tính là đóng, dù board khác đã đóng.
- 229: lấy lúc app thấy issue đóng, không lấy giờ đóng trên GitHub (kéo vào cột Done thì GitHub không có giờ). Nên có thể trễ hơn thực tế, tối đa một lần quét hoặc bằng khoảng app tắt.
- 229: issue đã đóng từ trước tính từ lần app khởi động đầu tiên sau khi deploy, kể cả issue đã rời board. Bật dọn 30 ngày thì sớm nhất 30 ngày sau deploy mới có issue cũ tới hạn, và chúng tới hạn cùng một ngày.
- 229: comment mới trên issue đang đóng không làm tính lại từ đầu; chỉ mở lại mới tính lại.
- 229: issue rời board lúc đang đóng vẫn giữ mốc. App không biết issue đó có được mở lại trên GitHub không, nên 230 phải hỏi lại GitHub trước khi dọn loại này.

## Việc user phải làm tay
- Deploy sau đợt 1. Sau đó thử trên Chrome/Edge thật: rời tab hơn 5 phút rồi quay lại, app vẫn dùng bình thường.
- Bật dọn dữ liệu lần đầu trên máy thật, sau khi xem danh sách.
