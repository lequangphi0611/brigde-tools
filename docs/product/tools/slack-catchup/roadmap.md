# Lộ trình — Slack Catchup

- Trạng thái: draft (chờ GATE 3)
- Ngày: 2026-12-23
- Vision, phạm vi, phương án: [vision.md](vision.md) (GATE 2: hướng B, hai app Slack, mỗi workspace một token)
- Số story: từ **145**. Số lớn nhất tìm thấy là **144**, có ở cả `docs/features/` (144-worklog-first-use-copy) và [roadmap.md](../../roadmap.md). Chỉ kiểm được các branch có trong bản clone này.

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-23 | GATE 2: hướng B, hai app Slack cùng manifest chỉ đọc, dán tay token, không HTTPS/OAuth ở MVP; gỡ workspace thì xoá token, giữ memo | user |
| 2026-12-23 | Thử chất lượng AI trước mọi story giao diện; chạy trong process, một memo mỗi lúc | orchestrator (chờ GATE 3) |

## Nguyên tắc sắp xếp

1. **Rủi ro trước.** Hai rủi ro lớn nhất là giới hạn tần suất của Slack và việc AI bỏ sót. M0 trả lời cả hai, có điểm dừng.
2. **Code của M0 được dùng tiếp.** Phần đọc Slack và phần tạo memo viết ở M0 là phần lõi của tool; giao diện chỉ gọi lại.
3. **Bảo mật đi cùng dữ liệu thật.** Chỉ đọc, kiểm scope và giới hạn channel có từ 145. Khoá gateway có từ 146, là lúc nội dung Slack lần đầu tới AI.
4. **Story vừa một lượt `/feature`:** cỡ S (≈ nửa ngày) hoặc M (≈ một ngày).

Không ghi ngày. Tool chưa có Workflow log nên chưa có số liệu tốc độ.

## Phụ thuộc ngoài tool

| Bên ngoài | Cần gì | Cần trước |
|---|---|---|
| AI core và Kho bí mật AI (069, 073, 114, 115), đã xong | Gọi LLM qua gateway đã cấu hình | 146 |
| Kernel niêm phong bí mật (087), đã xong | Lưu token Slack | 149 |
| SSE tín hiệu thay đổi (052), đã xong | Hiện tiến độ | 151 |
| User tạo hai app Slack từ manifest trong vision | Hai token để chạy thử | chạy 145 |

## Đường găng

```
M0:  145 (đọc Slack, đo) ──[ĐIỂM DỪNG 1]──▶ 146 (tóm từng channel) ─▶ 147 (gộp, chấm thử) ──[ĐIỂM DỪNG 2]
M1:  ─▶ 148 (tool, cấu hình admin) ─▶ 149 (kết nối bằng token) ─▶ 150 (chọn channel)
M2:  ─▶ 151 (chạy nền, lưu memo) ─▶ 152 (trang memo) ═▶ [cổng dùng thật]
M3:  ─▶ 153 (gỡ workspace) ═▶ [MVP xong]
```

Mọi story nằm trên một đường, vì mỗi story dùng kết quả của story trước. 148 không cần code của 147, nhưng **không bắt đầu trước điểm dừng 2**.

---

## M0 — Spike trên máy công ty

**Mục tiêu:** biết đọc được Slack ở tốc độ dùng được và memo đủ tin được, trước khi làm giao diện.

**Luật output:** màn hình lệnh chỉ in trạng thái, mã lỗi, số đếm và thời gian. Không in token, domain, tên channel, tên người hay nội dung tin. Token nhập lúc chạy, không lưu, không vào lịch sử shell. Nội dung để user chấm chỉ ghi ra file trên máy đó, có lệnh xoá.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 145 | **Lệnh đo Slack `slack-check`.** Port Slack chỉ có thao tác đọc, fake trước, adapter thật sau; danh sách method cố định; kiểm scope thật và workspace của token; chỉ đọc channel người chạy chọn. Đo ở **cả hai** workspace: máy gọi ra được Slack không (cả khi chạy từ Task Scheduler, vì app chạy nền như vậy), scope thừa hay thiếu, số tin tối đa mỗi lần gọi, có bị giới hạn tần suất không, số tin và thread của 4–5 channel trong một kỳ nghỉ đã qua, số thread cũ có trả lời mới và phải đọc lùi bao nhiêu ngày để bắt được | `catchup` (kết nối Slack) + CLI tool | – | M | – |
| 146 | **Tóm từng channel bằng AI.** Chia tin thành phần vừa một lần gọi, cố giữ trọn thread; AI trả các ý có mã tin và phán quyết từng thread; code kiểm mã, hỏi lại một lần phần thiếu; prompt có danh tính người dùng và coi tin nhắn là dữ liệu. **Khoá gateway** bằng dấu vân base URL ngay ở đây; chỉ đi qua provider API, không có đường sang `claude` CLI | `catchup` (tạo memo) | – | M | 145 |
| 147 | **Gộp memo và lệnh chấm thử.** AI gộp các ý thành memo theo 5 nhóm, dẫn mã ý; code tìm ý bị rơi, lọc tin nhắc tên, tính độ phủ. Lệnh chạy trọn hướng B trên một kỳ nghỉ đã qua, ghi file để user so **memo gộp** với **danh sách ý** trên cùng dữ liệu; màn hình chỉ in số lần gọi AI, thời gian, số ý, số ý rơi | `catchup` (tạo memo) + CLI tool | – | M | 146 |

**Cách chấm ở 147** (user làm, chỉ báo lại số đếm):
- Việc đang chờ tôi có trong channel gốc nhưng **thiếu ở danh sách ý**: lỗi bước tóm.
- Ý có trong danh sách nhưng **sai hoặc mờ trong memo**: lỗi bước gộp. Ý bị rơi hẳn thì code tự đếm.
- Trong 10 ý bất kỳ, bao nhiêu ý sai so với tin gốc.
- User thấy bản nào giúp bắt đầu làm việc nhanh hơn: memo gộp hay danh sách ý.

**Điểm dừng 1 (sau khi chạy 145):**

| Kết quả | Làm gì |
|---|---|
| Không lấy được token, hoặc máy không gọi ra được Slack | Dừng. Hỏi admin Slack hoặc người quản lý mạng |
| Slack chỉ cho 1 lần gọi/phút hoặc 15 tin mỗi lần | Dừng tool, báo user. Không làm 146 |
| Không đọc được scope của token | Dừng, chọn lại cách bảo đảm chỉ đọc với user |
| Có scope nền do Slack tự thêm | Tiếp tục nếu tài liệu Slack cho thấy scope đó chỉ đọc; thêm vào danh sách cho phép khi user đồng ý |
| Thread cũ phải đọc lùi quá xa | Tiếp tục với giới hạn, dòng độ phủ nói rõ |

**Điểm dừng 2 (sau khi chạy 147):**

| Kết quả | Làm gì |
|---|---|
| Danh sách ý vẫn sót việc đang chờ tôi sau **hai** vòng sửa prompt | Dừng tool. Giao diện không chữa được lỗi này |
| Danh sách ý đủ, nhưng memo gộp sai ý hoặc user không thấy dễ đọc hơn | Hỏi user: bỏ bước gộp (thành hướng A) hay sửa tiếp |
| Đủ và memo gộp tốt hơn | Làm M1 |
| Chạy quá lâu hoặc bị gateway giới hạn | Giảm số channel hoặc khoảng ngày; ghi trần vào 150 |

**Xong khi:** hai lệnh đã chạy trên máy công ty ở cả hai workspace, kết quả ghi vào spec 145–147 dưới dạng số đếm, và user đã quyết ở điểm dừng 2.

## M1 — Kết nối và chọn channel

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 148 | **Tool xuất hiện trong app và trang cấu hình của admin:** nhập domain Slack được phép, thêm workspace vào danh sách, xác nhận gateway AI hiện tại được nhận nội dung Slack (lệch dấu vân thì đòi xác nhận lại). Chỉ admin thấy tool; chưa cấp được cho member | `catchup` + shell | có | M | 147 (đã qua điểm dừng 2) |
| 149 | **Kết nối Slack bằng token cho từng workspace:** hướng dẫn tạo app từ manifest chỉ đọc, dán token, kiểm scope và workspace trước khi lưu, niêm phong, chỉ hiện dạng che, Thay/Xoá, báo khi token hỏng, cách thu hồi trên Slack | `catchup` (kết nối Slack) | có | M | 148 |
| 150 | **Màn chọn channel và khoảng ngày:** một danh sách cho mọi workspace đã kết nối, có nhãn workspace, tìm theo tên, bỏ trùng channel dùng chung; chọn tối đa 5 channel, từ ngày đến ngày theo giờ Việt Nam; workspace chưa kết nối hoặc lỗi thì nói rõ | `catchup` | có | M | 149 |

**Xong khi:** admin kết nối cả hai workspace trên máy thật và thấy channel của cả hai trong một màn; token có quyền ghi hoặc thuộc workspace ngoài danh sách bị từ chối.

## M2 — Memo trên web

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 151 | **Tạo memo chạy nền:** một memo mỗi lúc, chạy trong process, hiện tiến độ, huỷ được, chờ đúng thời gian khi Slack giới hạn; một channel lỗi thì memo vẫn ra và ghi thiếu; app khởi động lại thì memo dở thành "gián đoạn", cho chạy lại. Lưu ý của từng channel và memo gộp theo chủ, không lưu tin gốc. Kiểm lại scope và dấu vân gateway trước khi chạy | `catchup` (tạo memo) | có | M | 147, 150 |
| 152 | **Trang đọc memo:** 5 nhóm, "đang chờ tôi" lên đầu; mỗi ý có workspace, channel, ngày và link tin gốc; ý bị rơi lúc gộp, tin nhắc tên chưa được ý nào dẫn, và dòng độ phủ; mở được danh sách ý của từng channel; danh sách memo cũ, xoá memo | `catchup` | có | M | 151 |

**Cổng dùng thật:** user chạy 4–5 channel ở cả hai workspace trên máy thật, sau một kỳ nghỉ thật hoặc một kỳ nghỉ đã qua **khác** với kỳ dùng ở M0. Chấm G1, G2, G3 trong vision. Chưa có kết quả thì không coi là đạt.

**Xong khi:** user đọc memo trên web và báo kết quả chấm. Sót việc đang chờ tôi thì sửa trước khi làm M3.

## M3 — Hoàn thiện MVP

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 153 | **Gỡ workspace:** xác nhận, dừng memo đang chạy có channel ở đó, xoá mọi token của workspace đó, giữ memo cũ với nhãn "workspace đã gỡ"; nhắc rằng token trên Slack vẫn phải tự thu hồi | `catchup` | có | S | 149, 152 |

**Xong khi:** checklist nghiệm thu đạt.

---

## Sau MVP (chưa đánh số)

**M4 — Cấp cho member.** Chỉ bắt đầu khi cổng dùng thật đạt và có member cần. Câu hỏi mở của mốc: lấy token bằng OAuth qua HTTPS hay mỗi member tự tạo app; dán token qua LAN bằng HTTP có chấp nhận được không; member dùng key AI riêng hay key chung; nhiều người cùng chạy thì có cần hàng đợi không.

**Việc khác:** nhớ nhóm channel hay dùng; đánh dấu ý đã xử lý; hỏi thêm về memo; file và ảnh đính kèm; domain Slack thứ hai (phải hỏi lại phép về LLM); bot trong Slack.

## Checklist nghiệm thu MVP

- [ ] M0 đã chạy ở cả hai workspace; output không có token, tên hay nội dung.
- [ ] App không gọi được method Slack nào ngoài danh sách đọc; token có scope thừa bị từ chối.
- [ ] Token không xuất hiện dạng rõ trong `app.db`, bản sao lưu, log, response hay thông báo lỗi.
- [ ] Chỉ đọc tin ở channel đã chọn, thuộc workspace trong danh sách.
- [ ] Base URL của AI đổi thì tool dừng tới khi admin xác nhận lại; không có đường nào sang `claude` CLI.
- [ ] Mỗi ý có link mở đúng tin gốc; ý bị rơi, tin nhắc tên và phần chưa đọc được đều hiện ra.
- [ ] Không lưu tin gốc; nội dung không vào log; file của lệnh chấm thử đã xoá.
- [ ] Memo chỉ chủ xem được qua web, xoá được; gỡ workspace thì xoá token và giữ memo.
- [ ] Không gọi Slack thật hay AI thật trong test.
- [ ] User đã báo kết quả G1, G2, G3 ở cổng dùng thật.
- [ ] Có hướng dẫn tool; context map và từ vựng đã cập nhật.

## Đường cắt nếu cần ra sớm hơn

| Cắt | Thay bằng |
|---|---|
| 153 gỡ workspace | Xoá token ở màn kết nối (149); workspace vẫn nằm trong danh sách |
| Tìm theo tên trong màn chọn channel (150) | Danh sách xếp theo workspace rồi theo tên |
| Huỷ memo đang chạy (151) | Chờ chạy xong |
| Mở danh sách ý của từng channel trên trang memo (152) | Vẫn lưu ý; chỉ hiện ý bị rơi và link tin gốc |

**Không nên cắt:**
- M0 và hai điểm dừng.
- Các lớp chỉ đọc, giới hạn channel và khoá gateway: user yêu cầu bảo mật.
- Phán quyết từng thread, ý bị rơi, danh sách nhắc tên, dòng độ phủ: chúng bù cho rủi ro sót của hướng B.
- Lưu ý của từng channel: thiếu thì không kiểm được bước gộp và không quay lại hướng A được.
- Xoá memo và xoá token.
- Định danh kèm workspace trong dữ liệu.

## ADR cần viết (không viết ở đây)

1. **Kết nối Slack chỉ đọc** (145, bổ sung ở 149): danh sách method, kiểm scope, token theo người và workspace, danh sách workspace được phép, không OAuth ở MVP.
2. **Tạo memo hai bước có đối chiếu** (146, 147): ý có mã tin, phán quyết từng thread, gộp có dẫn mã ý, lưu gì và không lưu gì.
3. **Khoá gateway cho nội dung nhạy cảm** (146): so dấu vân base URL, nơi đặt luật, quan hệ với ADR-0040 và ADR-0052.
4. **Chạy nền trong process** (151): vì sao khác hàng đợi bền của ADR-0012, và khi nào phải đổi.

## Câu hỏi mở theo story (cho analyst, không chặn GATE 3)

- 145: tên context (`catchup` là đề xuất); một hay hai context; dạng link tin gốc khi có nhiều workspace.
- 146: cỡ mỗi phần, và cách xử lý một thread dài hơn một phần.
- 147: file chấm thử để ở đâu, tự xoá khi nào; lệnh đọc credential AI đã lưu theo cách của `translate-parity`.
- 148: tên hiển thị của tool; khai tool thế nào để admin dùng được mà chưa cấp được cho member (hôm nay danh mục chỉ có tool cấp được và tool hệ thống).
- 151: ngày cuối kỳ nghỉ là hôm nay thì lấy tin tới lúc nào.

## Câu hỏi cho GATE 3

1. Duyệt lộ trình này không? Làm **trước hay sau** Đợt 2 (136–139) và Đợt 3 (140–142) trong [roadmap.md](../../roadmap.md)? Đề xuất: làm M0 trước, rồi quyết phần còn lại theo kết quả, vì M0 có thể dừng cả tool.
2. Đồng ý ngưỡng đạt không: 0 việc đang chờ tôi bị sót, tối đa 1 ý sai trong 10, dưới 10 phút để biết việc đầu tiên?
3. Bạn có một kỳ nghỉ đã qua mà vẫn đọc lại được channel để chấm không? Nên trong 90 ngày gần đây, phòng khi workspace dùng gói miễn phí.
