# ADR-0077: Log worklog theo giờ người dùng hẹn

- Trạng thái: Accepted (2026-12-30; 205b cài mục 1, 2, 3, 6, 206b cài mục 4, 5, 207b cài mục 7)
- Ngày: 2026-12-30
- Story: 205 (`docs/features/205-schedule-auto-log/spec.md`), 206 (`docs/features/206-run-scheduled-log/spec.md`), 207 (`docs/features/207-undo-scheduled-log/spec.md`)
- Liên quan: ADR-0044 (cổng Jira, "Bổ sung 096": ghi sau hộp xác nhận), ADR-0043 (niêm phong token), ADR-0015 (một instance), ADR-0012 và ADR-0073 (hai cách chạy nền đã có)

## Bối cảnh
Từ 096, chỉ `POST /log-batch` ghi worklog mới lên Jira, sau hộp xác nhận. Người đã soạn nháp vẫn hay quên quay lại bấm. User chọn cho từng người tự hẹn giờ; tới giờ app ghi thay họ (epic `docs/product/epics/worklog-auto-log.md`, 2026-12-29 và 2026-12-30). Hai điều khó: ghi Jira khi không ai nhìn màn, và app chạy trên một máy có thể tắt, ngủ hay khởi động lại đúng giờ hẹn.

## Quyết định
1. **Đặt hẹn là lần xác nhận.** Bật lịch, ngay dưới lời đồng ý, là đồng ý cho các lần ghi sau đó. Mặc định tắt; chỉ chính chủ bật, bằng token của mình; admin không bật thay. Bật đòi Jira đang kết nối. Tắt luôn làm được và không mất giờ đã đặt.
2. **Chỉ ghi dòng sạch**: không mã chặn, không cảnh báo, không bị giữ lại. Luật nằm ở một hàm thuần (`autoLogLinesOf`), bảng nháp nhìn trước và lần chạy thật dùng chung. Không kiểm được với Jira là chưa biết, không phải sạch.
3. **Giờ hẹn tính lại từ dữ liệu, không lưu theo ngày.** Giờ hẹn của một ngày nháp là hàm thuần của lịch, ngày nghỉ và ngày đó (`autoLogAtOf`). Đã tới hoặc đã qua thì bảng nháp nói log tay.
4. **Mốc "đã xét tới lúc nào" của từng người thay cho hàng đợi** (`AutoLogClaims`). Mỗi nhịp, với mỗi người, app chỉ nhận những ngày có giờ hẹn trong khoảng (mốc của người đó, bây giờ], tạo hàng "lần chạy" cho từng ngày rồi dời mốc, cùng một transaction.
   - Chưa có mốc thì lấy bây giờ: giờ hẹn trước đó không log bù. Mốc ở tương lai (đồng hồ máy từng chạy sai) thì kéo về bây giờ. Khoá duy nhất (người, ngày nháp) chống nhận hai lần.
   - Lưu lịch, đánh dấu hay bỏ ngày nghỉ, trong một transaction: nhận các ngày tới hạn theo cấu hình **cũ**, dời mốc tới bây giờ, rồi mới lưu. Nhờ vậy một lần đổi không bao giờ làm một ngày tới hạn ngay lúc lưu; giờ mới còn ở tương lai thì theo giờ mới. Phân biệt được "đã qua vì app tắt" (log bù) với "đã qua vì vừa đổi" (log tay).
   - Sau khi lưu, hàng **còn đợi** (hoặc đợi thử lại) mà giờ mới khác hay lịch đã tắt thì **xoá**, để giờ mới nhận lại được. Hàng đang ghi hay đã chạy thì giữ, và nó thắng giờ hẹn tính lại ở cả bảng nháp lẫn "lần tới": ngày đã chạy không hứa chạy lại.
   - Luôn tạo hàng, kể cả khi không báo gì (nháp trống ở ngày nghỉ, tài khoản bị khoá, mất quyền tool), để một ngày chỉ được xét một lần.
   - Chưa có gì tới hạn thì không dời mốc, để nhịp 30 giây không ghi DB. Lịch đổi đúng lúc một hàng đang chạy mà chưa ghi gì thì hàng đó cũng bỏ, để giờ mới nhận lại được.
   - Lúc khởi động: nhận ngày tới hạn cho mọi người (chỉ dùng DB, mỗi người một transaction) trước, rồi mới chạy lần lượt với Jira. Hàng nhớ lúc thử đầu tiên để tính hạn thử lại 1 giờ.
5. **Một đường ghi.** Lõi ghi tách ra `DraftBatchWriter`; `LogDraftBatch` và `RunAutoLog` tự vào cổng một lô rồi gọi nó.
   - Thứ tự: vào cổng → đọc nháp, dấu giữ, bộ rule → đọc Jira, chọn dòng → `whoAmI` → **đọc lại lịch, dấu giữ và token lần nữa** (đọc Jira có thể mất 30 giây, người dùng có thể vừa tắt) → ghi. Đã gửi dòng đầu thì chạy tới hết lô.
   - Trước **mỗi** lần gửi lưu ý định ghi của dòng đó: đặt luôn dấu chưa rõ lên dòng nháp, và tăng phiên bản ngày một lần mỗi lô để hộp xác nhận mở từ trước không gửi lại dòng ấy. Áp dụng cho cả log tay. Khởi động lại mà còn ý định dở thì dòng là "chưa rõ", không tự gửi lại. Hàng đang chạy mà chưa có ý định nào thì về đợi; đã có thì đóng với kết quả một phần hoặc chưa rõ, phần còn lại log tay.
6. **Nhìn trước không tốn lượt đọc Jira.** Kết quả đọc worklog của ngày và ticket (của bảng nháp, 090 và 201) được nhớ trong bộ nhớ 5 phút theo người và token (`JiraReadCache`); đọc lỗi nhớ 60 giây. Sau mỗi lần nháp tự lưu, server tính lại từ đó. App vừa ghi lên Jira, kể cả chưa rõ kết quả, thì worklog đã nhớ bị bỏ, cùng mọi lần đọc bắt đầu trước đó. Hộp xác nhận và lần chạy thật không dùng bộ nhớ này.
7. **Hoàn tác: chỉ xoá thứ chắc chắn là của lần tự log đó** (`UndoAutoLog`, 207). Đi theo lần chạy → lô → `worklog_logged_entry`, trong 7 ngày kể từ lúc chạy xong, cùng cổng một lô, sau khi kiểm danh tính.
   - Mỗi worklog: đọc trên Jira → chỉ đi tiếp khi còn **y như tool đã ghi** (`isAsLogged`) → một transaction trả dòng về nháp với dấu giữ và dấu chưa rõ, ghi ý định xoá (`undo = 'deleting'`) → gửi **một** lệnh xoá → chắc chắn đã xoá thì bỏ dấu chưa rõ; không thì đọc lại một lần, và chỉ lấy dòng ra khỏi nháp khi chắc chắn worklog còn trên Jira. Vẫn chưa rõ thì để nguyên dấu và dừng.
   - Dòng về nháp **trước** lệnh xoá: app tắt lúc nào cũng không mất giờ công. Khoảng đó dòng vừa ở nháp vừa ở Jira, và dấu chưa rõ của mục 5 chặn việc log trùng, nên khởi động lại không cần dọn gì.
   - Dòng trả về luôn bị giữ lại, nên không lịch nào ghi lại nó.
   - Chưa rõ thì chỉ người dùng bấm lần nữa mới thử tiếp, và chỉ khi dòng trả về vẫn mang đúng dấu của lần xoá đó. Dòng đã bị gộp hay đổi giờ từ lần trước thì giữ dấu, vì dấu có thể là của phần giờ khác.

## Phương án đã loại
- **Xoá trước, trả dòng về nháp sau:** app tắt ở giữa là mất cả worklog lẫn nháp.
- **Xoá theo id mà không so nội dung:** mất phần người dùng đã sửa trên Jira.
- **Log hết mọi dòng đủ dữ liệu:** dòng AI đoán sai cũng lên Jira.
- **Chốt từng ngày rồi máy ghi:** vẫn phải nhớ bấm, gần như không hơn hiện tại.
- **Lưu sẵn kế hoạch cho từng ngày nháp** (hàng đợi bền kiểu ADR-0012): phải sửa hàng loạt mỗi khi đổi lịch, ngày nghỉ hay nháp, và lệch là ghi sai giờ.
- **Mỗi thứ nhớ lúc giờ của nó được đặt, giờ hẹn phải sau lúc đó:** vẫn ghi nhầm khi đổi ngày nghỉ. Bật lúc 14:00 thứ Hai thì nháp thứ Sáu (hẹn 10:00 thứ Hai) phải log tay; hôm sau đánh dấu nghỉ thứ Hai thì giờ hẹn của nó thành 10:00 thứ Ba, sau lúc bật, và app tưởng là bị lỡ.
- **Task Scheduler của Windows cho từng giờ hẹn:** chạy ngoài process nên không dùng được cổng một lô; mỗi người mỗi lịch là một task trên máy admin.
- **Trình duyệt giữ kết quả đọc Jira rồi tự tính dòng sạch:** hai nơi giữ một luật, sớm muộn lệch.

## Hệ quả
- Token của người dùng được dùng khi không ai ngồi trước máy. Nơi bật hẹn và nơi nhập token phải nói rõ (205 AC-13).
- Bất biến của 096 "chỉ ghi sau hộp xác nhận" thành "chỉ ghi sau hộp xác nhận, hoặc theo lịch chính chủ đã bật".
- App xoá được dữ liệu trên Jira, chỉ khi chính chủ bấm hoàn tác, và chỉ worklog do lần tự log đó tạo.
- Lịch, mốc đã xét, dấu giữ và sổ đã log nằm trong `app.db` nên khôi phục DB là lùi cùng nhau, và app có thể tự log lại dòng đã hoàn tác hay theo lịch đã tắt. Hiện dựa vào runbook (`docs/operations/README.md`, "Dừng tự log của mọi người"). Trước lần deploy có migration kế tiếp cần code: `rollback` và tự rollback tắt tự log sau khi khôi phục, và vòng tự log đầu tiên đợi qua health check của deploy.
- Không hứa đúng giờ: máy tắt hay ngủ thì trễ; 206 log bù trong 24 giờ và báo thật.
- Bộ hẹn giờ chạy ở mọi bản thật từ 206b, nhưng lịch mặc định tắt và tới 205f mới có chỗ bật trên màn.
- Một lô log tay hỏng hết cũng tăng phiên bản ngày, nên tab khác đang mở ngày đó phải đọc lại.

## Khi nào phải đổi
- App chạy nhiều process: vòng lặp và cổng một lô trong bộ nhớ không còn đủ.
- Hơn vài chục người cùng giờ hẹn: chạy lần lượt sẽ trễ đáng kể.
