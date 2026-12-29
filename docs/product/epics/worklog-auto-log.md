# Epic: Log work đúng ngày, dễ soát, tự log theo giờ hẹn (worklog-auto-log)

Trạng thái: draft (chờ user trả lời mục 8, rồi duyệt GATE 1–3)
Ngày: 2026-12-29
Loại: epic trong tool Worklog Assistant đã có. Lộ trình gốc: `docs/product/tools/worklog-assistant/roadmap.md`.

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-29 | User nêu bốn yêu cầu (mục 1). Orchestrator soạn chung discovery, phương án, lộ trình trong một bản nháp để user duyệt một lượt | chờ user |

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
4. **Chưa có bằng chứng về nháp bị bỏ quên.** Kiểm rẻ: thanh nháp chưa log của tool đang liệt kê bao nhiêu ngày cũ. Gần như không có thì V1 chỉ bớt một lần bấm.
5. **Gộp thật nhiều dòng thành một worklog có giá phải trả:** mất mô tả từng việc, và mất cặp "AI soạn, người sửa" mà phần học từ lần sửa (099) dùng. Dự án kiểu B log nhiều việc vào một ticket nên trùng là bình thường. Khuyến nghị chỉ **nhóm khi hiển thị**.
6. **Dòng tự log chưa được người soát.** Nếu tính vào tỷ lệ "giữ nguyên ticket" (G3) thì số đo đẹp giả. Phải tách theo cách log.

## 4. Mục tiêu đo được

| # | Tín hiệu | Cách biết |
|---|---|---|
| M-1 | Không còn worklog nằm sai ngày mà phải mở Jira để sửa | User ghi lại mỗi lần gặp |
| M-2 | Không có worklog tự log nào user nói "đáng ra không được log" | Tuần chạy thử, rồi 2 tuần chạy thật |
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
| **Đoán, nói rõ đang đoán, đổi bằng một lần bấm (khuyến nghị)** | "Bạn không nói ngày, mình để hôm nay 29/12. Chuyển sang hôm qua". Ngày đoán bị đánh dấu nên không tự log |

## 6. Lộ trình

Đường găng: 202 → 203 → 204 → 205 → 206. Số 200 trở đi chưa dùng ở sổ story.

### Mốc 1 — Soát được, sửa được

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 200 | (Bugfix) Hết khoảng trắng khi cuộn lúc chat có bảng worklog đã log | web | – | S | 101 |
| 201 | Bảng nháp hiện title ticket; dòng cùng ticket đứng thành một nhóm có tổng giờ, vẫn là worklog riêng trên Jira. Không đọc được title thì vẫn soạn và log được | Worklog | có | M | 095, 096 |
| 202 | Tin nhắn thiếu ngày: chat nói rõ ngày đang đoán và cho đổi bằng một lần bấm; đang mở bảng ngày nào thì tính tới ngày đó | Worklog | có | M | 095 |
| 203 | Chuyển dòng nháp, hoặc cả ngày, sang ngày khác ngay ở bảng nháp và hộp xác nhận; hộp nói rõ "hôm nay" hay "hôm qua" | Worklog | có | M | 096, 202 |
| 204 | Chuyển ngày một worklog đã log, có xác nhận, chỉ với worklog của chính mình. Jira từ chối thì nói lý do và đưa link | Worklog | có | M | 089, 090, 203 |

**Xong khi:** lỗi nhầm ngày sửa được trong tool ở cả ba lúc: vừa soạn, sắp log, đã log.

**Cổng dùng thật K1:** user log một tuần qua tool. Ghi số lần nhầm ngày, sửa ở bước nào, và số ngày có nháp bị quên. Không có ngày nào bị quên thì xem lại có cần Mốc 2 không.

### Mốc 2 — Tự log theo giờ hẹn

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 205 | Hẹn giờ theo từng ngày trong tuần, mặc định tắt, ở **chế độ chạy thử**: tới giờ báo sẽ log dòng nào, bỏ dòng nào và vì sao, chưa ghi Jira. Nháp trống thì nhắc | Worklog | có | M | 203, 092 |
| 206 | Bật ghi thật: thấy trước "sẽ tự log lúc…", giữ lại được từng dòng, báo kết quả sau khi chạy. App tắt, token hỏng hay Jira lỗi đều phải báo; không tự ghi lại dòng chưa rõ đã ghi hay chưa. Tách số đo tự log và log tay | Worklog | có | M | 204, 205 |
| 207 | Hoàn tác lần tự log vừa rồi: xoá đúng worklog tool vừa tạo, đưa dòng về nháp | Worklog | có | M | 206 |

**Cổng dùng thật K2 (giữa 205 và 206):** chạy thử một tuần. Chỉ làm 206 khi user xem lại và thấy không dòng nào "đáng ra không được log".

**Xong khi:** tuần chạy thật không có worklog sai, và lần chạy lỗi nào cũng được báo.

## 7. Đường cắt, rủi ro, ADR

- **Cắt trước:** 207 (đã có 204 để chuyển ngày và link Jira để xoá). **Không cắt:** 204 và chế độ chạy thử của 205.
- **Quyền sửa worklog trên Jira công ty: chưa biết.** Kiểm trước 204: trên Jira, mở một worklog của mình xem có sửa và xoá được không. Không sửa được thì 204 và 207 phải đổi cách làm.
- **App chạy trên máy admin.** Máy tắt hoặc ngủ đúng giờ hẹn thì không log được cho ai; 206 phải xử lý và báo, không hứa đúng giờ tuyệt đối.
- **Token Jira dùng khi không có ai ngồi trước máy:** câu trên form kết nối phải nói rõ khi bật lịch.
- **ADR cần viết:** (1) tự log theo lịch, thay điều "luôn có bước xác nhận" của GATE 1; (2) bổ sung `docs/architecture/adr/0044-jira-gateway-rest-v2.md` cho sửa và xoá worklog.

## 8. Câu hỏi cho user

1. Tự log theo hướng A, B hay C? Khuyến nghị C, có tuần chạy thử.
2. Tới giờ hẹn thì log nháp của ngày nào? Khuyến nghị chỉ ngày hôm đó; nháp ngày cũ chỉ nhắc.
3. Gộp ticket trùng: chỉ nhóm khi xem, hay gộp thành một worklog? Khuyến nghị chỉ nhóm khi xem.
4. Trên Jira công ty, bạn có sửa và xoá được worklog của chính mình không?

## 9. Đề xuất chiến dịch `worklog-auto-log`

Chưa tạo file trạng thái: chờ user xác nhận theo skill `/campaign`.

| Thứ tự | Mục | Skill | Cần user |
|---|---|---|---|
| 1 | 200 | /bugfix | – |
| 2 | 202 | /feature | – |
| 3 | 203 | /feature | – |
| 4 | 201 | /feature | câu 3 |
| 5 | 204 | /feature | câu 4 |
| 6 | K1 | user dùng một tuần | kết quả |
| 7 | 205 | /feature | câu 1, 2 |
| 8 | K2 | user chạy thử một tuần | kết quả |
| 9 | 206 | /feature | – |
| 10 | 207 | /feature | – |

- **Vì sao thứ tự này:** 200 nhỏ và đã rõ nguyên nhân; nhầm ngày gây sai dữ liệu nên đứng trước title.
- **Nhịp:** user gọi `/campaign next` sau mỗi mục, vì phần lớn story có UI.
- **Quyền uỷ:** toàn bộ, gồm khoá lại e2e của story bị ảnh hưởng (dự kiến 095, 096). **Ngoại lệ:** dừng hỏi ở design của 205 và 206, và trước lần đầu bật ghi thật.
- **Điều kiện dừng:** verify đỏ 3 vòng; phải đổi hành vi ngoài epic; tới K1 hoặc K2; quyền Jira không cho sửa worklog.
- **PR:** một PR cho Mốc 1, một PR cho Mốc 2.
