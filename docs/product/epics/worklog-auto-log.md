# Epic: Log work đúng ngày, dễ soát, tự log theo giờ hẹn (worklog-auto-log)

Trạng thái: approved (2026-12-29)
Ngày: 2026-12-29
Loại: epic trong tool Worklog Assistant đã có. Lộ trình gốc: `docs/product/tools/worklog-assistant/roadmap.md`.

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-29 | User nêu bốn yêu cầu (mục 1). Orchestrator soạn chung discovery, phương án, lộ trình trong một bản nháp để user duyệt một lượt | orchestrator |
| 2026-12-29 | (1) **AI chỉ soạn nháp; người dùng tự hẹn giờ log**, tới giờ code chỉ log dòng sạch (hướng C). (2) Giờ log do người dùng cấu hình: một giờ trong ngày, hoặc đầu giờ ngày hôm sau vì nháp chưa soạn hết. (3) Ticket trùng: nhóm khi xem, log vẫn tách từng worklog. (4) Trên Jira công ty, sửa và xoá được worklog của chính mình. (5) **Giao mọi story cùng một lần, không dùng thử:** bỏ cổng K1, K2 và chế độ chạy thử | user |
| 2026-12-29 | Giờ hẹn cấu hình theo từng người. Nháp hiện rõ sẽ tự log lúc nào. Điều kiện chạy: tổng giờ **nháp sạch** phải đạt ngưỡng, mặc định 6h, người dùng sửa được | user |
| 2026-12-29 | Ngưỡng so với **giờ đã log trên Jira + nháp sạch** của ngày (thay "chỉ nháp sạch" ở dòng trên); đạt từ đúng ngưỡng trở lên, vd. đúng 6h thì log | user |
| 2026-12-29 | Tin nhắn không nói ngày thì cứ để hôm nay, không xét giờ; đổi ngày ở hộp xác nhận khi bấm log. Bảng nháp đang mở một ngày khác thì vào ngày của bảng. Thay hướng "đoán, nói rõ, đổi bằng một lần bấm" ở mục 5 và luật "trước 04:00 thì hỏi lại" của 095 | user |
| 2026-12-30 | Dòng do tool tự để ngày được tự log. Ticket ngoài bộ rule, kể cả tự gõ, không tự log. App tắt lúc tới giờ thì log bù trong 24 giờ, quá hạn thì báo | user |
| 2026-12-30 | Duyệt design 205, 206 (bản 2, mỗi trạng thái một dòng). Để người dùng biết có tính năng: "Có gì mới", dòng "Tự log: tắt" luôn có ở bảng nháp, và gợi ý một lần khi còn nháp ngày trước chưa log (205 AC-14) | user |

## 1. Vấn đề

| # | User nói | Hiện trạng trong code | Nỗi đau bên dưới |
|---|---|---|---|
| V1 | Muốn hẹn giờ tự log từ nháp, mỗi ngày trong tuần tuỳ cấu hình | Chỉ log khi bấm nút và xác nhận hộp. Nhắc giờ (092) chỉ báo, không ghi | Đã soạn xong vẫn phải nhớ quay lại bấm (giả định, xem mục 3) |
| V2 | Ở nháp muốn thấy title ticket, ticket trùng thì xem xét gộp | Bảng nháp chỉ có ô mã ticket. Title chỉ hiện trong hộp xác nhận | Mã không nói lên việc gì, nên khó phát hiện sai ticket trước khi log |
| V3 | Log cho hôm qua mà quên nói ngày thì vào hôm nay; muốn sửa được trước hoặc sau khi log | Ba lỗ hổng: (a) prompt không nói phải làm gì khi tin nhắn thiếu ngày sau 04:00, nên AI tự chọn; (b) bảng nháp và hộp xác nhận không có chỗ đổi ngày, chỉ nhờ chat hoặc xoá rồi gõ lại; (c) đã log thì phải sang Jira sửa | Sợ ghi sai lên Jira vì tool không hoàn tác được (`docs/product/users.md`) |
| V4 | Khoảng trắng khi cuộn, lúc bot hiện bảng worklog | Đã tái hiện trên app giả, xem dưới | Trang trông như hỏng |

**V4, nguyên nhân đã kiểm:** mỗi bảng "đã log" (`apps/app/web/src/tools/worklog-assistant/features/chat/LoggedTable.tsx`) có một nhãn ẩn `sr-only` dùng `position: absolute`. Khung cuộn của chat không phải khung neo, nên nhãn thoát ra và kéo dài cả trang. Đo sau 6 câu hỏi, cửa sổ cao 800px:

| Bề rộng | Trang cao trước khi hỏi | Sau 6 câu hỏi | Khi thử neo nhãn vào tin nhắn |
|---|---|---|---|
| 1280 | 824 | 2997 | 824 |
| 1000 | 1244 | 2413 | 1322 |
| 390 | 1380 | 2941 | 1380 |

## 2. Người dùng

Member log work và admin (`docs/product/users.md`). Dùng cuối ngày hoặc **sáng hôm sau**: chính ca sáng hôm sau sinh ra V3.

## 3. Phản biện

1. **V1 đảo hai quyết định đã chốt.** Vision ghi "Tự log theo lịch không cần người bấm" là ngoài phạm vi, và GATE 1 yêu cầu mọi lần ghi Jira có bước xác nhận. Cần user chốt lại rõ ràng, kèm ADR.
2. **V1 làm V3 nặng hơn nếu làm trước.** Hôm nay hộp xác nhận là chốt chặn cuối của lỗi nhầm ngày. Vì vậy phải có đường sửa ngày trước, tự log sau.
3. **V1 không chữa "quên soạn nháp".** Tới giờ mà nháp trống thì không có gì để log. Lúc đó phải nhắc, không được im lặng.
4. **Chưa có bằng chứng về nháp bị bỏ quên.** User đã cân nhắc và chọn làm luôn.
5. **Gộp thật nhiều dòng thành một worklog có giá phải trả:** mất mô tả từng việc, và mất cặp "AI soạn, người sửa" mà phần học từ lần sửa (099) dùng. Dự án kiểu B log nhiều việc vào một ticket nên trùng là bình thường. Khuyến nghị chỉ **nhóm khi hiển thị**.
6. **Dòng tự log chưa được người soát.** Nếu tính vào tỷ lệ "giữ nguyên ticket" (G3) thì số đo đẹp giả. Phải tách theo cách log.

## 4. Mục tiêu đo được

| # | Tín hiệu | Cách biết |
|---|---|---|
| M-1 | Không còn worklog nằm sai ngày mà phải mở Jira để sửa | User ghi lại mỗi lần gặp |
| M-2 | Không có worklog tự log nào user nói "đáng ra không được log" | User ghi lại khi dùng thật |
| M-3 | Số ngày có nháp mà quên log giảm so với trước | Đếm nháp ngày cũ, lấy mốc trước khi làm 205 |

Các mục tiêu G1–G3 của vision giữ nguyên.

## 5. Phương án

### Tự log (V1)

| Hướng | Cách chạy | Được | Mất |
|---|---|---|---|
| A. Log hết | Tới giờ, ghi mọi dòng nháp đủ dữ liệu | Ít thao tác nhất | Dòng AI đoán sai cũng lên Jira |
| B. Chốt từng ngày | Bấm "Chốt" ban ngày, tới giờ máy ghi | An toàn nhất | Vẫn phải nhớ bấm, gần như không hơn hiện tại |
| **C. Chỉ log dòng sạch (khuyến nghị)** | Bật lịch là đồng ý một lần. Tới giờ chỉ ghi dòng không bị chặn, không cảnh báo, ngày rõ ràng; dòng khác ở lại nháp và được báo | Đỡ bấm mà vẫn giữ chốt chặn | Có ngày chỉ log được một phần |

### Nhầm ngày (V3)

| Hướng | Đánh giá |
|---|---|
| Luôn hỏi lại khi thiếu ngày | Chắc chắn, nhưng thêm một lượt chat cho cả ca bình thường |
| Đoán, nói rõ đang đoán, đổi bằng một lần bấm (đã thay 2026-12-29: để ngày, đổi ở hộp xác nhận; xem nhật ký) | "Bạn không nói ngày, mình để hôm nay 29/12. Chuyển sang hôm qua". Ngày đoán bị đánh dấu |

## 6. Lộ trình

Đường găng: 202 → 203 → 204 → 205 → 206 → 207. Mọi story giao trong một PR; hai mốc chỉ là thứ tự làm.

### Mốc 1 — Soát được, sửa được

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 200 ✅ | (Bugfix) Hết khoảng trắng khi cuộn lúc chat có bảng worklog đã log | web | – | S | 101 |
| 201 ✅ | Bảng nháp hiện title ticket; ticket có nhiều dòng thì nói số dòng và tổng giờ; dòng gọn để đọc, bấm bút mới sửa; nháp tự lưu, có Hoàn tác. Giữ thứ tự dòng (user đổi 2026-12-29, thay cho nhóm khi xem), vẫn là worklog riêng trên Jira. Không đọc được title thì vẫn soạn và log được | Worklog | có | M | 095, 096 |
| 202 ✅ | Tin nhắn thiếu ngày: tool tự để ngày, không hỏi lại; đổi ngày ở hộp xác nhận (đổi hướng 2026-12-29); vào ngày của bảng đang mở | Worklog | – | M | 095 |
| 203 ✅ | Chuyển dòng nháp, hoặc cả ngày, sang ngày khác ngay ở bảng nháp và hộp xác nhận; hộp nói rõ "hôm nay" hay "hôm qua" | Worklog | có | M | 096, 202 |
| 204 ✅ | Tick một hay nhiều worklog đã log rồi chuyển ngày một lần, có xác nhận, chỉ với worklog của chính mình. Jira từ chối thì nói lý do và đưa link | Worklog | có | M | 089, 090, 203 |

**Xong khi:** lỗi nhầm ngày sửa được trong tool ở cả ba lúc: vừa soạn, sắp log, đã log.

### Mốc 2 — Tự log theo giờ hẹn

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 205 ✅ | Người dùng hẹn giờ log cho nháp của từng ngày trong tuần: một giờ **cùng ngày**, hoặc một giờ **ngày hôm sau**; mặc định tắt. Mỗi người tự cấu hình của mình trong trang Worklog, gồm **ngưỡng tổng giờ của ngày** (đã log + nháp sạch, mặc định từ 6h, sửa được). Bảng nháp cho thấy sẽ tự log lúc nào và còn bao lâu, đã đủ ngưỡng chưa, dòng nào sẽ được log, và giữ lại được từng dòng | Worklog | có | M | 203, 092 |
| 206 ✅ | Tới giờ hẹn, tổng giờ của ngày (đã log + nháp sạch) đạt ngưỡng thì log các dòng sạch lên Jira, mỗi dòng một worklog, rồi báo kết quả; chưa đạt thì không log dòng nào và báo còn thiếu bao nhiêu; dòng không sạch ở lại nháp kèm lý do, nháp trống thì nhắc. App tắt, token hỏng hay Jira lỗi đều phải báo; không tự ghi lại dòng chưa rõ đã ghi hay chưa. Tách số đo log theo hẹn và log tay | Worklog | có | M | 204, 205 |
| 207 ✅ | Hoàn tác lần tự log vừa rồi: xoá đúng worklog tool vừa tạo, đưa dòng về nháp | Worklog | có | M | 206 |

**Dòng sạch** = không bị chặn, không cảnh báo, không bị giữ lại (dòng do tool tự để ngày vẫn là dòng sạch, user 2026-12-30).

**Xong khi:** người dùng đặt được giờ log cho từng ngày trong tuần, chỉ dòng sạch được log, và lần chạy lỗi nào cũng được báo.

## 7. Đường cắt, rủi ro, ADR

- **Không cắt story nào** (user: giao cùng nhau). 205 chỉ mở cho người dùng khi 206 đã xong.
- **Quyền sửa, xoá worklog trên Jira công ty: có** (user xác nhận 2026-12-29). Đổi `started` qua API thì chưa kiểm trên Jira thật; 204 đọc lại response để chắc ngày đã đổi.
- **App chạy trên máy admin.** Máy tắt hoặc ngủ đúng giờ hẹn thì không log được cho ai; 206 phải xử lý và báo, không hứa đúng giờ tuyệt đối.
- **Token Jira dùng khi không có ai ngồi trước máy:** câu trên form kết nối phải nói rõ khi bật lịch.
- **ADR cần viết:** (1) log theo giờ người dùng hẹn: đặt hẹn là lần xác nhận, bổ sung điều "luôn có bước xác nhận" của GATE 1; (2) bổ sung `docs/architecture/adr/0044-jira-gateway-rest-v2.md` cho sửa và xoá worklog.

## 8. Để analyst chốt ở spec

- 205: hẹn "ngày hôm sau" cho nháp thứ Sáu, hoặc khi hôm sau là ngày nghỉ. Mặc định đề xuất: ngày làm việc kế tiếp.
- 205/206: dòng do tool tự để ngày: đã chốt được tự log (2026-12-30).
- 206: log bù trong 24 giờ, quá hạn thì báo (đã chốt 2026-12-30).

Thứ tự chạy, quyền uỷ và trạng thái: file campaign `worklog-auto-log` trong `.claude/campaigns/`.

## Đề xuất sau 207 (chưa đánh số, chưa chốt)
- **Chọn từng dòng trong hộp log tay**, dòng "Đang giữ" không chọn sẵn. Nay hộp chỉ bỏ được cả ngày, nên log một dòng khác cùng ngày thì dòng vừa hoàn tác cũng lên lại Jira. Cần design.
- **An toàn khi rollback**, nên xong trước lần deploy có migration kế tiếp (ADR-0077, Hệ quả): rollback tự tắt tự log sau khi khôi phục DB, vòng tự log đầu đợi qua health check, nút dừng chung cho admin, chuyển ngày vào cùng cổng với hoàn tác, chuyển ngày và hoàn tác báo sổ lỗi (221), chốt `PUT /drafts/:date` có khai `notUserAction` không.
