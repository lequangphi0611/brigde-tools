# Lộ trình — Slack Catchup

- Trạng thái: approved (GATE 3, 2026-12-23)
- Ngày: 2026-12-23
- Vision, phạm vi, phương án: [vision.md](vision.md) (GATE 2: hướng B, hai app Slack, mỗi workspace một token)
- Số story: **170–178** (ADR **0070–0073**; 0073 thêm ở 176). Lúc lập lộ trình dùng 145–153 (lớn nhất tìm thấy là 144), nhưng PR #46 (tool Todo) cũng dùng 145–153 và 154–156, chiếm ADR-0061, 0062; một phiên sửa lỗi cuộn cũng định dùng 145, 146. Ngày 2026-12-23 đổi sang 170–178 và ADR 0070–0072, chừa 157–169 và 0063–0069 cho các nhánh kia. Bảng đổi: 145→170, 146→171, 147→172, 148→173, 149→174, 150→175, 151→176, 152→177, 153→178; ADR-0061→0070, 0062→0071, 0063→0072. Commit cũ trên nhánh vẫn mang số cũ.

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-23 | GATE 2: hướng B, hai app Slack cùng manifest chỉ đọc, dán tay token, không HTTPS/OAuth ở MVP; gỡ workspace thì xoá token, giữ memo | user |
| 2026-12-23 | Thử chất lượng AI trước mọi story giao diện; chạy trong process, một memo mỗi lúc | orchestrator |
| 2026-12-23 | GATE 3: duyệt lộ trình, chạy thành chiến dịch, orchestrator toàn quyền; tách story backend (`NNNb`) và giao diện (`NNNf`) riêng để phiên có Chromium làm phần giao diện và dùng thử | user |
| 2026-12-23 | Gom phần tách thành ba đợt để ít phải đổi phiên; 178 làm trước cổng dùng thật; sau 170b không chờ số đo mà làm tiếp 171b, 172b; vẫn dừng cứng trước 173b | orchestrator (theo quyền uỷ, user xác nhận cuối chiến dịch) |
| 2026-12-23 | Đổi số story 145–153 → 170–178 và ADR 0061–0063 → 0070–0072 để khỏi trùng PR #46 (tool Todo) và phiên sửa lỗi cuộn | user ("Ok đồng ý") |
| 2026-12-24 | Điểm dừng 1 và 2: **đo một workspace là đủ**, làm tiếp 173b; giữ bước gộp và ngưỡng G1–G3. Trước đó lộ trình đòi đo cả hai workspace. Cổng dùng thật ở M2 không đổi | user ("1 workspace là đủ rồi") |
| 2026-12-24 | Mỗi workspace trong danh sách có host riêng; domain là phạm vi tổ chức. Có xoá workspace từ 173b (chưa có token gắn vào), 178 vẫn làm phần gỡ trọn luồng | orchestrator (theo quyền uỷ, user xác nhận cuối chiến dịch) |
| 2026-12-24 | Duyệt ADR-0070 (kết nối Slack chỉ đọc) và ADR-0071 (khoá gateway) trước khi lưu token thật | user ("Duyệt, mở 174b") |
| 2026-12-24 | Channel chung với tổ chức khác vẫn chọn được, có đánh dấu; giữ hạn mức 5 channel, 60 ngày | orchestrator (theo quyền uỷ, user xác nhận cuối chiến dịch) |
| 2026-12-24 | Token chỉ dán được trên máy chạy app (đã thay, xem dòng cuối bảng); từ chối token cài cho cả tổ chức | orchestrator (theo quyền uỷ, user xác nhận cuối chiến dịch) |
| 2026-12-24 | **Làm 176b trước 173f, 174f, 175f.** 176b chỉ cần 172b và 175b | user ("Mở 176b như đề nghị") |
| 2026-12-24 | Ba đề xuất SDK vào 176b: gọi AI song song, gửi lại một lần khi gateway bảo chờ (thay phần "bị giới hạn thì dừng, không gọi lại" của 171), lưu số token | user ("Mở 176b như đề nghị") |
| 2026-12-24 | Channel chung với tổ chức khác **tạm chặn khi tạo memo** (thay dòng "vẫn chọn được" ở trên) | user ("Mở 176b như đề nghị") |
| 2026-12-24 | Chạy nền trong process, không hàng đợi, app tắt thì gián đoạn (ADR-0073); ngày cuối là hôm nay thì lấy tin tới lúc đọc | orchestrator (theo quyền uỷ, user xác nhận cuối chiến dịch) |
| 2026-12-24 | Làm 177b ngay sau 176b, trước 173f, 174f, 175f: 177b chỉ cần 176b | phiên điều phối (user chưa trả lời riêng) |
| 2026-12-24 | Làm 178b ngay sau 177b, trước 173f, 174f, 175f: 178b chỉ cần 174b và 177b | phiên điều phối (user chưa trả lời riêng) |
| 2026-12-24 | Gỡ workspace dừng cả memo đang chạy có channel ở đó, và server đòi xác nhận khi còn người kết nối hoặc còn memo chạy | orchestrator (theo quyền uỷ, user xác nhận cuối chiến dịch) |
| 2026-12-24 | Xoá memo là xoá hẳn, không thùng rác; bản sao lưu cũ không bị đụng tới | orchestrator (theo quyền uỷ, user xác nhận cuối chiến dịch) |
| 2026-12-24 | Duyệt sáu điểm phiên backend tự chốt, gồm ADR-0072 (duyệt lại riêng theo nội dung đầy đủ: "Duyệt ADR-0072") và ADR-0073; danh sách ở `.claude/campaigns/slack-catchup.md`, mục "User đã duyệt" | user ("Duyệt, mở review") |
| 2026-12-24 | Rà lại phần backend rồi sửa trước khi làm giao diện: xoá memo sạch chữ trong `app.db`, chặn channel khi Slack không nói rõ có chung với tổ chức khác, trả ra thread AI cho là không có gì | user ("Chưa mở, sửa ngay") |
| 2026-12-24 | **Dán token qua LAN được**, làm ở 174f như Jira PAT và key AI; tool vẫn chỉ admin | user ("Cho phép dán token qua lan. Vì jira và AI đang làm như vậy") |

## Nguyên tắc sắp xếp

1. **Rủi ro trước.** Hai rủi ro lớn nhất là giới hạn tần suất của Slack và việc AI bỏ sót. M0 trả lời cả hai, có điểm dừng.
2. **Code của M0 được dùng tiếp.** Phần đọc Slack và phần tạo memo viết ở M0 là phần lõi của tool; giao diện chỉ gọi lại.
3. **Bảo mật đi cùng dữ liệu thật.** Chỉ đọc, kiểm scope và giới hạn channel có từ 170. Khoá gateway có từ 171, là lúc nội dung Slack lần đầu tới AI.
4. **Story vừa một lượt `/feature`:** cỡ S (≈ nửa ngày) hoặc M (≈ một ngày).

Không ghi ngày. Tool chưa có Workflow log nên chưa có số liệu tốc độ.

## Phụ thuộc ngoài tool

| Bên ngoài | Cần gì | Cần trước |
|---|---|---|
| AI core và Kho bí mật AI (069, 073, 114, 115), đã xong | Gọi LLM qua gateway đã cấu hình | 171 |
| Kernel niêm phong bí mật (087), đã xong | Lưu token Slack | 174 |
| SSE tín hiệu thay đổi (052), đã xong | Hiện tiến độ | 176 |
| User tạo hai app Slack từ manifest trong vision | Hai token để chạy thử | chạy 170 |

## Đường găng

Hậu tố: `b` = backend, CLI, API (không cần trình duyệt); `f` = giao diện web, e2e, dùng thử (cần Chromium). Bảng mốc bên dưới mô tả trọn story; phần nào thuộc `b`, phần nào thuộc `f` ghi ở mục "Tách b và f".

```
Đợt 1:  170b ─▶ 171b ─▶ 172b ══[user chạy hai lệnh trên máy công ty: ĐIỂM DỪNG 1 và 2]
Đợt 2:  173b ─▶ 174b ─▶ 175b ─▶ 176b ─▶ 177b ─▶ 178b ─▶ 173f ─▶ 174f ─▶ 175f
Đợt 3:  176f ─▶ 177f ─▶ 178f ══[cổng dùng thật ═▶ MVP xong]
```

170b xong là user chạy lệnh đo được ngay; phiên backend không chờ mà làm tiếp 171b, 172b trên dữ liệu giả. Số đo của 170b rơi vào ca "dừng" thì bỏ phần còn lại. **Không bắt đầu 173b trước khi user qua cả hai điểm dừng** (đã qua 2026-12-24, đo ở một workspace).

### Tách b và f

| # | Phần | Cỡ | Phụ thuộc |
|---|---|---|---|
| 170b | Trọn story 170 (lệnh, không có giao diện) | M | – |
| 171b | Trọn story 171 (không có giao diện) | M | 170b |
| 172b | Trọn story 172 (lệnh, không có giao diện) | M | 171b |
| 173b | ✅ Khai tool, lưu domain, danh sách workspace và xác nhận gateway, API chỉ admin | S | 172b, qua điểm dừng 2 |
| 174b | ✅ Bảng kết nối, niêm phong token, kiểm scope và workspace, API nối/thay/xoá | M | 173b |
| 175b | ✅ API danh sách channel gộp các workspace, kiểm lựa chọn channel và khoảng ngày | S | 174b |
| 173f | ✅ Tool trên shell, trang cấu hình của admin | S | 173b, 175b |
| 174f | ✅ Màn kết nối, hướng dẫn tạo app Slack, thu hồi token | S | 174b, 173f |
| 175f | ✅ Màn chọn channel và khoảng ngày | S | 175b, 174f |
| 176b | ✅ Chạy nền, lưu ý và memo, tín hiệu tiến độ, huỷ, gián đoạn, API tạo memo | M | 175b, 172b |
| 177b | ✅ API đọc, liệt kê, xoá memo; dựng link tin gốc | S | 176b |
| 178b | ✅ Gỡ workspace: dừng memo đang chạy, xoá token, giữ memo; API | S | 174b, 177b |
| 176f | ✅ Nút tạo memo, tiến độ, huỷ, chạy lại | S | 176b, 175f |
| 177f | ✅ Trang đọc memo, danh sách và xoá memo; nhãn "workspace đã gỡ" | M | 177b, 176f |
| 178f | ✅ Hộp xác nhận gỡ workspace | S | 178b, 177f |

Hợp đồng API (đường dẫn, dạng dữ liệu, mã lỗi) ghi trong spec của `b`; `f` đọc từ đó. Khi thiết kế giao diện thấy API thiếu thì `f` được sửa backend trong phạm vi story, có unit test.

---

## M0 — Spike trên máy công ty

**Mục tiêu:** biết đọc được Slack ở tốc độ dùng được và memo đủ tin được, trước khi làm giao diện.

**Luật output:** màn hình lệnh chỉ in trạng thái, mã lỗi, số đếm và thời gian. Không in token, domain, tên channel, tên người hay nội dung tin. Token nhập lúc chạy, không lưu, không vào lịch sử shell. Nội dung để user chấm chỉ ghi ra file trên máy đó, có lệnh xoá.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 170 ✅ | **Lệnh đo Slack `slack-check`.** Port Slack chỉ có thao tác đọc, fake trước, adapter thật sau; danh sách method cố định; kiểm scope thật và workspace của token; chỉ đọc channel người chạy chọn. Đo ở **cả hai** workspace: máy gọi ra được Slack không (cả khi chạy từ Task Scheduler, vì app chạy nền như vậy), scope thừa hay thiếu, số tin tối đa mỗi lần gọi, có bị giới hạn tần suất không, số tin và thread của 4–5 channel trong một kỳ nghỉ đã qua, số thread cũ có trả lời mới và phải đọc lùi bao nhiêu ngày để bắt được | `catchup` (kết nối Slack) + CLI tool | – | M | – |
| 171 ✅ | **Tóm từng channel bằng AI.** Chia tin thành phần vừa một lần gọi, cố giữ trọn thread; AI trả các ý có mã tin và phán quyết từng thread; code kiểm mã, hỏi lại một lần phần thiếu; prompt có danh tính người dùng và coi tin nhắn là dữ liệu. **Khoá gateway** bằng dấu vân base URL ngay ở đây; chỉ đi qua provider API, không có đường sang `claude` CLI | `catchup` (tạo memo) | – | M | 170 |
| 172 ✅ | **Gộp memo và lệnh chấm thử.** AI gộp các ý thành memo theo 5 nhóm, dẫn mã ý; code tìm ý bị rơi, lọc tin nhắc tên, tính độ phủ. Lệnh chạy trọn hướng B trên một kỳ nghỉ đã qua, ghi file để user so **memo gộp** với **danh sách ý** trên cùng dữ liệu; màn hình chỉ in số lần gọi AI, thời gian, số ý, số ý rơi | `catchup` (tạo memo) + CLI tool | – | M | 171 |

**Cách chấm ở 172** (user làm, chỉ báo lại số đếm):
- Việc đang chờ tôi có trong channel gốc nhưng **thiếu ở danh sách ý**: lỗi bước tóm.
- Ý có trong danh sách nhưng **sai hoặc mờ trong memo**: lỗi bước gộp. Ý bị rơi hẳn thì code tự đếm.
- Trong 10 ý bất kỳ, bao nhiêu ý sai so với tin gốc.
- User thấy bản nào giúp bắt đầu làm việc nhanh hơn: memo gộp hay danh sách ý.

**Điểm dừng 1 (sau khi chạy 170):**

| Kết quả | Làm gì |
|---|---|
| Không lấy được token, hoặc máy không gọi ra được Slack | Dừng. Hỏi admin Slack hoặc người quản lý mạng |
| Slack chỉ cho 1 lần gọi/phút hoặc 15 tin mỗi lần | Dừng tool, báo user. Không làm 171 |
| Không đọc được scope của token | Dừng, chọn lại cách bảo đảm chỉ đọc với user |
| Có scope nền do Slack tự thêm | Tiếp tục nếu tài liệu Slack cho thấy scope đó chỉ đọc; thêm vào danh sách cho phép khi user đồng ý |
| Thread cũ phải đọc lùi quá xa | Tiếp tục với giới hạn, dòng độ phủ nói rõ |

**Điểm dừng 2 (sau khi chạy 172):**

| Kết quả | Làm gì |
|---|---|
| Danh sách ý vẫn sót việc đang chờ tôi sau **hai** vòng sửa prompt | Dừng tool. Giao diện không chữa được lỗi này |
| Danh sách ý đủ, nhưng memo gộp sai ý hoặc user không thấy dễ đọc hơn | Hỏi user: bỏ bước gộp (thành hướng A) hay sửa tiếp |
| Đủ và memo gộp tốt hơn | Làm M1 |
| Chạy quá lâu hoặc bị gateway giới hạn | Giảm số channel hoặc khoảng ngày; ghi trần vào 175 |

**Xong khi:** hai lệnh đã chạy trên máy công ty, kết quả ghi vào spec 170–172 dưới dạng số đếm, và user đã quyết ở điểm dừng 2. **Đã xong 2026-12-24** với một workspace (user chốt một workspace là đủ); workspace 2 đo được lúc nào thì ghi thêm.

## M1 — Kết nối và chọn channel

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 173 ✅ | **Tool xuất hiện trong app và trang cấu hình của admin:** nhập domain Slack được phép, thêm workspace vào danh sách, xác nhận gateway AI hiện tại được nhận nội dung Slack (lệch dấu vân thì đòi xác nhận lại). Chỉ admin thấy tool; chưa cấp được cho member | `catchup` + shell | có | M | 172 (đã qua điểm dừng 2) |
| 174 ✅ | **Kết nối Slack bằng token cho từng workspace:** hướng dẫn tạo app từ manifest chỉ đọc, dán token, kiểm scope và workspace trước khi lưu, niêm phong, chỉ hiện dạng che, Thay/Xoá, báo khi token hỏng, cách thu hồi trên Slack | `catchup` (kết nối Slack) | có | M | 173 |
| 175 ✅ | **Màn chọn channel và khoảng ngày:** một danh sách cho mọi workspace đã kết nối, có nhãn workspace, tìm theo tên, bỏ trùng channel dùng chung; chọn tối đa 5 channel, từ ngày đến ngày theo giờ Việt Nam; workspace chưa kết nối hoặc lỗi thì nói rõ | `catchup` | có | M | 174 |

**Xong khi:** admin kết nối cả hai workspace trên máy thật và thấy channel của cả hai trong một màn; token có quyền ghi hoặc thuộc workspace ngoài danh sách bị từ chối.

## M2 — Memo trên web

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 176 ✅ | **Tạo memo chạy nền:** một memo mỗi lúc, chạy trong process, hiện tiến độ, huỷ được, chờ đúng thời gian khi Slack giới hạn; một channel lỗi thì memo vẫn ra và ghi thiếu; app khởi động lại thì memo dở thành "gián đoạn", cho chạy lại. Lưu ý của từng channel và memo gộp theo chủ, không lưu tin gốc. Kiểm lại scope và dấu vân gateway trước khi chạy | `catchup` (tạo memo) | có | M | 172, 175 |
| 177 ✅ | **Trang đọc memo:** 5 nhóm, "đang chờ tôi" lên đầu; mỗi ý có workspace, channel, ngày và link tin gốc; ý bị rơi lúc gộp, tin nhắc tên chưa được ý nào dẫn, và dòng độ phủ; mở được danh sách ý của từng channel; danh sách memo cũ, xoá memo | `catchup` | có | M | 176 |

**Cổng dùng thật:** user chạy 4–5 channel ở cả hai workspace trên máy thật, sau một kỳ nghỉ thật hoặc một kỳ nghỉ đã qua **khác** với kỳ dùng ở M0. Chấm G1, G2, G3 trong vision. Chưa có kết quả thì không coi là đạt.

**Xong khi:** user đọc memo trên web và báo kết quả chấm. Sót việc đang chờ tôi thì sửa trước khi coi MVP là xong.

## M3 — Hoàn thiện MVP

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 178 ✅ | **Gỡ workspace:** xác nhận, dừng memo đang chạy có channel ở đó, xoá mọi token của workspace đó, giữ memo cũ với nhãn "workspace đã gỡ"; nhắc rằng token trên Slack vẫn phải tự thu hồi | `catchup` | có | S | 174, 177 |

**Xong khi:** checklist nghiệm thu đạt, gồm cổng dùng thật ở M2 (178 làm trước cổng này).

---

## Sau MVP (chưa đánh số)

**M4 — Cấp cho member.** Chỉ bắt đầu khi cổng dùng thật đạt và có member cần. Câu hỏi mở của mốc: lấy token bằng OAuth qua HTTPS hay mỗi member tự tạo app; dán token qua LAN bằng HTTP có chấp nhận được không; member dùng key AI riêng hay key chung; nhiều người cùng chạy thì có cần hàng đợi không.

**Việc khác:** nhớ nhóm channel hay dùng; đánh dấu ý đã xử lý; hỏi thêm về memo; file và ảnh đính kèm; domain Slack thứ hai (phải hỏi lại phép về LLM); bot trong Slack.

## Checklist nghiệm thu MVP

- [x] M0 đã chạy ở một workspace (user chốt 2026-12-24 là đủ); output không có token, tên hay nội dung.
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
| 178 gỡ workspace | Xoá token ở màn kết nối (174); workspace vẫn nằm trong danh sách |
| Tìm theo tên trong màn chọn channel (175) | Danh sách xếp theo workspace rồi theo tên |
| Huỷ memo đang chạy (176) | Chờ chạy xong |
| Mở danh sách ý của từng channel trên trang memo (177) | Vẫn lưu ý; chỉ hiện ý bị rơi và link tin gốc |

**Không nên cắt:**
- M0 và hai điểm dừng.
- Các lớp chỉ đọc, giới hạn channel và khoá gateway: user yêu cầu bảo mật.
- Phán quyết từng thread, ý bị rơi, danh sách nhắc tên, dòng độ phủ: chúng bù cho rủi ro sót của hướng B.
- Lưu ý của từng channel: thiếu thì không kiểm được bước gộp và không quay lại hướng A được.
- Xoá memo và xoá token.
- Định danh kèm workspace trong dữ liệu.

## ADR cần viết (không viết ở đây)

1. **Kết nối Slack chỉ đọc** (170, bổ sung ở 174): danh sách method, kiểm scope, token theo người và workspace, danh sách workspace được phép, không OAuth ở MVP.
2. **Tạo memo hai bước có đối chiếu** (171, 172): ý có mã tin, phán quyết từng thread, gộp có dẫn mã ý, lưu gì và không lưu gì.
3. **Khoá gateway cho nội dung nhạy cảm** (171): so dấu vân base URL, nơi đặt luật, quan hệ với ADR-0040 và ADR-0052.
4. **Chạy nền trong process** (176, đã viết: ADR-0073): vì sao khác hàng đợi bền của ADR-0012, và khi nào phải đổi.

## Câu hỏi mở theo story (cho analyst, không chặn chiến dịch)

- 170: tên context (`catchup` là đề xuất); một hay hai context; dạng link tin gốc khi có nhiều workspace.
- 171: cỡ mỗi phần, và cách xử lý một thread dài hơn một phần.
- 172: file chấm thử để ở đâu, tự xoá khi nào; lệnh đọc credential AI đã lưu theo cách của `translate-parity`.
- 173: tên hiển thị của tool (173f). Khai tool chỉ cho admin: đã chốt ở 173b bằng `ADMIN_ONLY_TOOLS`.
- 176: ngày cuối kỳ nghỉ là hôm nay thì lấy tin tới lúc nào: đã chốt ở 176b, tới lúc đọc.

## Còn chờ user

- Ngưỡng đạt (0 việc đang chờ tôi bị sót, tối đa 1 ý sai trong 10, dưới 10 phút để biết việc đầu tiên): orchestrator tạm dùng theo quyền uỷ, user xác nhận lúc chấm 172b.
- Kỳ nghỉ đã qua dùng để chấm: user chọn khi chạy lệnh của 170b.
- **Trước khi thêm admin thứ hai hoặc mở cho member (M4):** khi khoá hoặc hạ quyền một tài khoản thì xử lý token Slack và memo đang chạy của người đó thế nào.
- ~~Trước 177f: memo qua LAN.~~ Đã chốt ở spec 177 (AC-8): đọc và xoá được từ máy khác qua LAN.
