# Campaign worklog-auto-log
- Mục tiêu: xong epic `docs/product/epics/worklog-auto-log.md` (200–207), giao cùng một lần, không dùng thử (user 2026-12-29).
- Quyền uỷ: toàn bộ, gồm khoá lại e2e của story bị ảnh hưởng (dự kiến 095, 096). User cho chạy `pnpm e2e:lock` cho 200 và mọi story còn lại (2026-12-29). Ngoại lệ: dừng hỏi ở design của 205 và 206.
- Nhịp: user gọi; mỗi lần gọi, Claude Code làm một mục `f`; duet làm mỗi mục `b` một phiên riêng (user 2026-12-29, thay cho "chạy liền các mục `b`")
- Nhánh: claude/eloquent-ride-ngufqo · PR: một PR cho cả chiến dịch, chỉ tạo khi user yêu cầu
- Điều kiện dừng: verify đỏ 3 vòng; phải đổi hành vi ngoài epic

## Hai phiên (user chốt 2026-12-29; quy ước tạm, không chép vào CLAUDE.md, skill hay docs)
Trước mỗi mục: `git fetch`, `git pull`. Biết mình là phiên nào bằng cách thử mở Chromium của Playwright.
- **Claude duet (không Chromium): mục `b`** = spec và backend: domain, application, prompt AI, port + fake, migration, route, ADR. Bỏ design, e2e, dùng thử. Không đụng `e2e/` hay `apps/app/web/`. Spec viết cả AC của phần `f` và phải có mục "Hợp đồng API" cho `f`. Verify = `pnpm typecheck && pnpm test && pnpm e2e:lock:check && pnpm migrations:check`; ghi "e2e chưa chạy" vào Workflow log. Có review độc lập trước khi đóng. Mỗi phiên một mục `b`, xong thì bàn giao rồi dừng.
- **Claude Code (có Chromium): mục `f`** = design, e2e và khoá, frontend, `user-tester`, soát UI, chụp màn gửi user, "Có gì mới", đóng story (✅ ở roadmap). Trước mục `f` đầu tiên của mỗi đợt: chạy `pnpm verify` để bắt lỗi e2e do các mục `b` gây ra.
- **`f` cần đổi backend:** thiếu nhỏ trong hợp đồng thì tự sửa, ghi vào Workflow log; đổi hợp đồng hay domain thì ghi thành mục `b` mới cho duet.
- **Nhánh của duet:** xuất phát từ nhánh chung ở trên và push thẳng vào đó. Môi trường không cho thì push nhánh của mình và ghi tên nhánh vào Workflow log của spec; user báo tên nhánh cho phiên `f` để merge về.
- **Gặp mục không thuộc phiên mình:** commit, push, dừng. Báo user: vừa xong gì, mục kế, phiên nào chạy, lệnh cần gõ.

## Thứ tự
| # | Mục | Phiên | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | 200 khoảng trắng khi cuộn (/bugfix) | Claude Code | ✅ | de1d9fbc |
| | **Đợt 1: soát được, sửa được** | | | |
| 2 | 202b ngày AI đoán | duet | ✅ | aa24f5d3 |
| | 202c đổi hướng theo user: không hỏi ngày trong chat, không xét giờ, đổi ngày ở hộp xác nhận | duet | ✅ | 2a2ef5bd |
| 3 | 203b chuyển dòng nháp sang ngày khác | duet | ✅ | 67143a79 |
| 4 | 201b title ticket cho nháp | duet | ✅ | 8adc30d7 |
| 5 | 204b chuyển ngày worklog đã log, ADR-0044 bổ sung | duet | ✅ | 758394fd |
| 6 | ~~202f~~ | – | bỏ: không còn giao diện riêng, phần còn lại nằm trong 203f | |
| 7 | 203f, đóng cả 202 và 203 | Claude Code | ✅ | commit `docs(202, 203): đóng story` |
| 8 | 201f title ticket, dạng đọc, tự lưu trên bảng nháp | Claude Code | ✅ | commit `docs(201): đóng story` |
| 9 | 204f chọn nhiều worklog đã log, chuyển ngày một lần | Claude Code | ✅ | commit `docs(204): đóng story` |
| | **Đợt 2: tự log theo giờ hẹn** | | | |
| 10 | 205, 206: design trước backend, user duyệt | Claude Code | ✅ | commit `docs(205, 206): user duyệt design` |
| 11 | 205b cấu hình giờ hẹn, ngưỡng, giữ lại dòng; ADR log theo hẹn (ADR-0077) | duet | ✅ | commit `feat(worklog): lịch tự log, giữ lại dòng, nhìn trước (205b)` |
| 12 | 206b chạy lúc tới giờ, kết quả, lỗi | duet | ✅ | commit `feat(worklog): tự log tới giờ hẹn, báo kết quả (206b)` |
| 13 | 207b hoàn tác | duet | ✅ | commit `feat(worklog): hoàn tác lần tự log (207b)` |
| 14 | 205f | Claude Code | ✅ | commit `docs(205): đóng story` |
| 15 | 206f | Claude Code | ✅ | commit `docs(206): đóng story` |
| 16 | 207f | Claude Code | ✅ | commit `docs(207): đóng story` |

Mọi mục còn lại chạy bằng `/feature <số>`, đúng phần của phiên mình. Design 205, 206 làm trước backend vì user còn duyệt màn, tránh sửa lại API.

## Hẹn kế
Không hẹn. Mọi mục đã xong (2026-12-30; e2e 2032/2032, audit không có mục chặn). Còn bước kết thúc: "Có gì mới" đã gom; báo user, hỏi PR, xoá file này. Đang hỏi user: duyệt danh sách "Chưa duyệt", tạo PR; đã xếp hai story sau (ô chọn từng dòng ở hộp log tay; rollback an toàn và nút dừng tự log).
**Cách user duyệt design:** user xem và ghi góp ý thẳng trên canvas, nên gửi link sớm và đợi góp ý trước khi viết e2e. Ý đã nói: thích thao tác hàng loạt hơn từng dòng, không thích cụm nút lộn xộn, lặp thông tin hay nhiều chữ (nhắc lại 2026-12-30).
**Khoá e2e:** phiên có luật chặn sửa `e2e/specs.lock.json`; user cho chạy `pnpm e2e:lock` cho 113, 204, 205 và 206 (2026-12-30). Story sau: hỏi lại nếu luật còn.
**Chạy e2e song song:** chép repo ra scratchpad, mỗi bản chạy `--shard=i/3` trong `unshare -n` (bật `lo`), cả bộ mất khoảng 10 phút.

**Merge main (user cho 2026-12-30):** PR #59 đã vào nhánh; bốn migration chưa phát hành của nhánh đổi số 0053 tới 0056 thành 0057 tới 0060; 206f thêm 0061. Nhánh PR app-operations đang có 0057-member-message chưa merge: PR merge sau phải đổi số.
**Mục `b` nhỏ còn thiếu cho sổ lỗi (221):** chuyển ngày worklog đã log (`move-logged-worklog.ts`) và hoàn tác (`undo-auto-log.ts`) trả 200 khi Jira từ chối hoặc không lưu được, nhưng chưa báo `ErrorReporter`. Tự lưu nháp (`PUT /drafts/:date`) đang được đếm là lượt thao tác (220): cần chốt có khai `notUserAction` không.
**Ghi chú môi trường:** container không có lệnh `ip`: bật `lo` trong `unshare -n` bằng ioctl Python.

**Cho 207f:** user đồng ý thêm câu lý do khi app dừng giữa chừng (2026-12-30). Kết quả đã hoàn tác thì `resultTone` (`auto-log/result-text.ts`) phải ra dáng trung tính, hiện còn dấu tích xanh. Bundle 297,0/300 kB, CSS 34,5/35. Hợp đồng và "Điều web phải lo" ở spec 207. Ba chỗ dễ sai: chỉ nói đã hoàn tác theo `status: "undone"` của từng dòng; đọc lại nháp mọi ngày trong `days`; `loggedLines` của kết quả không trừ dòng đã hoàn tác, xem khoá `undo`. Bản vẽ màn hoàn tác và câu đang hỏi user: mục UI và Workflow log của spec 207. Kịch bản xoá của Jira giả: `deletes` ở `testing-harness.md`.
**User chốt 2026-12-30 cho 205, 206:** dòng tool tự để ngày được tự log (205b bỏ nhánh `toDate` = `fromDate` của route); ticket ngoài rule không tự log; app tắt thì log bù trong 24 giờ.

## Cần user xác nhận cuối chiến dịch
**Đợt 1: user đã duyệt cả 12 điểm dưới đây ("Duyệt cả 12", 2026-12-29; hai điểm của 201 về nhóm đã được user thay).** Điểm tự chốt mới từ các mục sau thì ghi thêm ở cuối, dưới "Chưa duyệt".
- 202: chỉ nói buổi ("sáng làm A, chiều làm B") thì vẫn coi là chưa nói ngày: dòng vào ngày của bảng và mang dấu tool tự để ngày.
- 203 (user đổi sau, 2026-12-29: chỉ khi chuyển cả ngày; vài dòng thì không tự chọn): chuyển ngày trong hộp log thì ngày đích được chọn sẵn, nên dòng nháp có sẵn của ngày đó cũng log cùng nếu không bỏ chọn; hộp nói rõ số dòng đó.
- 203: chuyển không đòi phiên bản nháp; dòng mới thêm ở tab khác mà chưa thấy thì ở lại ngày cũ.
- 203: dòng có thể đã có trên Jira thì chỉ nhắc trước khi chuyển, không chặn.
- 201 (user đổi sau, 2026-12-29): không gom nhóm nữa; bảng giữ thứ tự đã lưu, ticket lặp thì ghi số dòng và tổng giờ.
- 201: title đọc từng ticket một sau khi bảng đã hiện, nên ngày nhiều ticket thì title hiện dần; server không lưu title.
- 204: chuyển worklog giữ nguyên giờ bắt đầu, kể cả khi trùng giờ một worklog có sẵn ở ngày đích; không tự xếp lại giờ.
- 204: worklog bị giới hạn người xem (chỉ một nhóm hay vai trò) thì tool không chuyển, đưa link để sửa trên Jira, vì chưa chắc Jira giữ giới hạn đó.
- 204 (user đổi sau, 2026-12-30): chuyển được cả worklog log tay; tick nhiều worklog rồi chuyển một lần, web gửi lần lượt.
- 204: lúc chưa rõ Jira đã đổi chưa thì tool đọc lại một lần rồi báo, không tự gửi lại lệnh.
- Số story 200–207 trùng với chiến dịch session-coach (PR #57, thư mục spec 200, 201 đã có ở cả hai): PR merge sau phải đổi số.

**Đợt 2: user đã duyệt cả 25 điểm của 205b, 206b, 207b ("Duyệt cả 25", 2026-12-30), giữ nguyên hành vi đang có.** Danh sách gửi user gộp ba điểm về số migration và ADR thành một, nên dưới đây là 27 dòng.
- 205b: bật tự log đòi Jira đang kết nối; "Lưu" giờ không bao giờ bật lại lịch đang tắt, chỉ nút "Bật tự log" (có lời đồng ý) mới bật.
- 205b: giữ lại hay bỏ giữ dòng không làm được trong lúc đang log hàng loạt.
- 205b: phần nhìn trước ở bảng nháp dùng kết quả đọc Jira tối đa 5 phút trước (vừa log hay chuyển ngày trong app thì đọc lại); Jira lỗi thì 60 giây sau mới tự hỏi lại, hoặc bấm "Kiểm lại". Lúc log thật luôn đọc Jira mới.
- 205b: AI xoá một dòng đang giữ rồi thêm lại dòng mới thì mất dấu giữ, dòng mới có thể tự log. Sửa dòng thì vẫn giữ.
- 205b: đổi lịch hay ngày nghỉ làm giờ hẹn của nháp cũ rơi vào tương lai thì nháp đó tự log theo giờ mới; rơi vào quá khứ thì log tay.
- 205b: lô log tay có dòng chưa rõ kết quả giờ cũng làm mới số ngày thiếu giờ (trước đây chỉ khi có dòng log được).
- 205b: nháp trống lúc nhìn trước chưa có câu trong bản vẽ; chỉ nói giờ hẹn.
- 205b: số migration 0054 và ADR-0077 có thể trùng với PR #59 (0053 tới 0056) và PR #50 (ADR 0075, 0076): PR merge sau phải đổi số.
- 206b: hộp log tay mở **trước** khi app gửi một dòng thì bấm xác nhận sẽ bị báo nháp đã đổi, kể cả khi lần gửi đó hỏng hết. Đổi lại là không bao giờ gửi lần hai một dòng vừa thành chưa rõ mà người dùng chưa thấy.
- 206b: dấu "chưa rõ" cũng dùng cho log tay, và đi theo khi AI viết lại, gộp, tách hay đổi ticket dòng đó trong cùng một lượt; AI thêm một việc khác vào đúng ngày đó trong cùng lượt thì dòng mới cũng mang dấu, phải xác nhận một lần.
- 206b: vừa log tay xong cũng tính là nháp vừa đổi, nên phần còn lại đợi thêm 5 phút.
- 206b: "log muộn" chỉ nói khi app trễ từ 10 phút; nháp trống mà app tắt quá 24 giờ thì không báo gì.
- 206b: nhiều ngày cùng giờ mà Jira lỗi ở ngày đầu thì các ngày sau cùng đợi thử lại; hỏng token thì báo hết ngay.
- 206b: giữ lại cả ngày thì tới giờ vẫn báo "N dòng cần xem", không im lặng.
- 206b: kết quả chưa đóng hiện ở banner tối đa 31 ngày; trang ngày giữ luôn.
- 206b: ngày đã xét rồi thì đổi lịch, đổi giờ cũng không chạy lại.
- 206b: xoá hay thay token đúng lúc app đang đọc Jira thì lần đó không ghi: xoá thì báo mất kết nối, thay thì thử lại sau 10 phút.
- 206b: số migration 0055 có thể trùng với PR #59: PR merge sau phải đổi số.
- 207b: chỉ hoàn tác được lần **tự log**, cả lần một lúc; log tay thì không.
- 207b: hoàn tác được trong 7 ngày kể từ lúc tự log xong.
- 207b: worklog đã bị sửa trên Jira (ngày, giờ, mô tả, thêm ảnh hay link, giới hạn người xem), hoặc Jira ghi lệch từ đầu, thì tool để yên và báo, không xoá. Chuyển ngày bằng tool thì vẫn hoàn tác được.
- 207b: dòng trả về nháp luôn ở trạng thái giữ lại, không tự log lần nữa cho tới khi người dùng bỏ giữ.
- 207b: mất kết nối lúc xoá thì dòng về nháp với dấu "chưa rõ"; app không tự xoá lại, người dùng bấm lần nữa hoặc tự kiểm.
- 207b: worklog đã bị xoá trên Jira từ trước thì không trả dòng về nháp; nháp ngày đó đủ 30 dòng thì không xoá.
- 207b: hoàn tác xong thì banner của lần đó đóng ở mọi máy, và AI không học từ những dòng đã gỡ.
- 207b: xoá thì trả lại Remaining Estimate cho ticket (cần thử trên Jira thật).
- 207b: số migration 0056 trùng với PR #59: PR merge sau phải đổi số.

Chưa duyệt:
- 205f: nhãn "Đang giữ" ở hộp log tay (user chọn); còn hở rất hẹp: xoá rồi Hoàn tác một dòng trước khi lệnh giữ lại kịp trả lời thì dòng mất dấu giữ.
- 201 (design đã duyệt, gồm tự lưu, xoá sẵn, bảng hành vi cũ sẽ mất): báo lại lúc cuối là đã khoá lại e2e 095, 096, 099, 114, 144, 192, 203; hoàn tác xoá làm dòng mất nhãn "AI".
- 201: nâng trần bundle worklog-assistant 265 lên 268 kB (đo 267,4); 204f gần như chắc chạm trần, cân nhắc tải sau hộp log và hộp chuyển ngày. PR phải ghi lý do.
- 201: đổi sang tài khoản Jira khác cùng loại ở tab khác thì tab cũ vẫn hiện title cũ tới khi tải lại.
- 201, từ dùng thử, chưa sửa: hộp log ở cửa sổ thấp phải cuộn mới soát hết dòng.
- 204: nâng trần bundle worklog-assistant 268 lên 280 kB; CSS chung còn 19 byte dưới trần 34 kB, story có CSS kế tiếp phải dọn hoặc nâng.
- 204: chuyển nhiều worklog thì đóng trang giữa chừng là phần còn lại không chạy tiếp (user duyệt 2026-12-30 cùng bản vẽ).
- 204, từ dùng thử, chưa sửa: Jira từ chối một dòng thì chỉ có lý do và link mở Jira, không gợi ý bước kế.
- 203: hộp log có nút một bấm "Chuyển cả N dòng sang hôm qua" ở thẻ hôm nay, không hỏi lại (chuyển ngược được).
- 203: chuyển cả ngày ngay trong hộp thì bảng nháp phía sau nhảy theo ngày đích.
- 203: ô chọn ngày chỉ nhận từ hôm nay lùi 30 ngày. Canvas (user chưa xem): https://claude.ai/artifact/KAK3UZV9aqdyVXxDRiCtzF
- 203, từ dùng thử, chưa sửa: (1) hộp log chỉ bỏ được cả ngày, không bỏ được một dòng; (2) bảng trong chat vẫn ghi ngày cũ sau khi chuyển. Nhãn "Tool tự để ngày" đã bỏ khỏi mọi màn theo user (2026-12-29), chỉ giữ `dateGuessed` trong dữ liệu; design 205, 206 đừng vẽ lại nhãn này khi chưa hỏi.
- 205, 206 (design đã duyệt; các con số này chưa hỏi riêng): đợi 5 phút không sửa rồi mới log; Jira lỗi thì thử lại mỗi 10 phút trong 1 giờ; ngưỡng đặt được 30m tới 12h, một số chung cho mọi ngày; mỗi ngày nháp chỉ tự chạy một lần, còn lại log tay; không dùng toast Windows.
- 205: đề xuất story riêng đổi tên trang "Kết nối Jira" (giờ có cả nhắc giờ và tự log), gợi ý "Cài đặt của tôi".
- 205f: đang tắt mà từng bật thì gạt công tắc là bật lại ngay, lời đồng ý hiện sẵn tại đó; bật lỗi thì khung có lời đồng ý vẫn mở để thử lại.
- 205f: trần bundle worklog-assistant 280 lên 295 kB (gồm 2 kB phần chung từ main), CSS 34 lên 35 kB; đồ giả Jira sửa cho giống gateway thật khi không tới được.
- 205f, câu mới ngoài bản vẽ: "Chưa tắt được", "Chưa giữ được, thử lại.", "Chưa bỏ giữ được, thử lại.", "Chưa ẩn được, thử lại.", "Đang lưu…".
- 205f, từ dùng thử, chưa sửa: trang ngày không nói gì về tự log (đúng D-8, xem lại sau 206f); "Đủ giờ" không nói đã cộng giờ có trên Jira; "Giữ lại" nằm sau nút bút; khối cài đặt ở cuối trang "Kết nối Jira" nên khó tìm.
- 206f: hộp log tay vẫn chọn sẵn dòng chưa rõ (e2e 097 đã khoá), chỉ thêm nhãn và câu "1 dòng chưa rõ đã ghi chưa (SM-2), kiểm trên Jira trước khi log."
- 206f: trần bundle worklog-assistant 295 lên 300 kB; migration 0061 lưu ticket đã gửi của dòng chưa rõ.
- 206f: ngày đã log 8h từ 09:00 thì dòng thêm không còn chỗ xếp giờ (muộn nhất 16:00), thành "Chồng giờ" và không tự log.
- 206f: đang sửa dở một dòng mà app log bản đã lưu thì dòng bị bỏ khỏi nháp, báo "Dòng N đã log theo bản đã lưu".
- 206f, câu mới ngoài bản vẽ: nhiều ngày đều xong "Đã tự log 3 ngày: 7 dòng, 18h"; "…1 dòng chưa rõ, còn 2 dòng chưa log"; "nháp đổi liên tục quá 24 giờ"; ba câu lỗi của "Chưa có, giữ để log".
- 206f, từ dùng thử, chưa sửa: dòng sạch chưa log vì app dừng giữa chừng không nói lý do; hai nút của dòng chưa rõ nằm dưới mép màn ở cửa sổ thấp.
- 207f: trần bundle worklog-assistant 300 lên 305 kB.
- 207f: đang gõ dở ở bảng nháp tab khác lúc hoàn tác thì tự gộp dòng trả về; chỉ khi chắc an toàn, không thì vẫn ra hộp xung đột.
- 207f, câu ngoài bản vẽ: "app đã dừng nên còn dòng chưa log" ở bảng nháp; mô tả ở dòng chưa hoàn tác.
- Audit cuối (2026-12-30): không có mục chặn. Đã bổ sung runbook khôi phục DB, dừng tự log, dòng log hoàn tác. Còn lại, đề xuất một story sau, trước lần deploy có migration kế tiếp: rollback tự tắt tự log, vòng đầu đợi health check, nút dừng chung cho admin, hoàn tác và chuyển ngày báo sổ lỗi 221 (kèm `PUT /drafts/:date`), chuyển ngày vào cùng cổng với hoàn tác.
- Audit, cần user quyết: hộp log tay chỉ bỏ được **cả ngày**, không bỏ được từng dòng, nên log một dòng khác cùng ngày thì dòng vừa hoàn tác ("Đang giữ") cũng lên lại Jira. Đề xuất story sau: ô chọn từng dòng, dòng "Đang giữ" không chọn sẵn (cần design, khoá lại e2e). Tránh tạm: xoá dòng hoặc chuyển sang ngày khác.
- Audit, ghi nhận: đổi địa chỉ Jira trong 7 ngày khi còn dòng hoàn tác chưa rõ thì "Hoàn tác tiếp" có thể báo sai.
- "Có gì mới": đã gom đợt 2026-12-30-worklog-auto-log, cờ phát hành (orchestrator tự quyết theo quyền uỷ).

## Việc user phải làm tay
- DB nào đã chạy thử nhánh này trước khi đổi số migration (2026-12-30) thì phải xoá: app sẽ tưởng migration cùng số của main đã chạy rồi.
- 202: DB nào đã chạy thử bản 202b (ead113b5 tới 2861e27a) thì bấm "Chat mới" hoặc xoá DB thử.
- 202: thử với AI thật khoảng 10 tin: nhiều việc một ngày, "sáng…, chiều…", "hqua", gõ không dấu, "mấy hôm nay", "à hôm qua nhé" sau khi quên ngày; xem bot có còn hỏi lại ngày không.
- 201: mở một ngày có nhiều ticket trên Jira thật, xem title hiện sau bao lâu; thử một mã không tồn tại và một ticket không có quyền xem.
- 206: trước khi dùng thật, đặt hẹn sau vài phút cho một ngày có đúng một dòng 30 phút bỏ đi được, ngưỡng đặt 30 phút; xem Jira có đúng một worklog, đúng ngày. Rồi thử máy ngủ 10 phút qua giờ hẹn, mở lại xem có log bù. Làm được sau 206f.
- 207: trước khi dùng thật, tự log một dòng 30 phút bỏ đi được rồi hoàn tác; xem worklog đã mất, worklog khác còn nguyên, Remaining Estimate về số cũ, watcher có nhận email không. Tài khoản cần quyền xoá worklog của mình. Làm được sau 207f.
- 204: trước khi dùng thật, chuyển thử một worklog nhỏ của chính mình, có mô tả bỏ đi được (có xuống dòng, chữ đậm); xem trên Jira ngày, giờ, số giờ, mô tả, Remaining Estimate, và watcher có nhận email không. Làm được sau 204f, khi đã có nút.
