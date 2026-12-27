# Lộ trình: Session Coach

- Trạng thái: **kế hoạch mới, CHỜ USER DUYỆT** (replan 2026-12-27). Chưa story nào từ đây trở đi được bắt đầu. Bản đã duyệt ở GATE 3 (2026-12-26) nằm ở commit `95a09746`
- Vision, phạm vi, riêng tư, vì sao đổi: [vision.md](vision.md)
- Số story: **200–216**. ADR: **0080–0085**
- Cách chọn số: 200–210 giữ nghĩa cũ, số bỏ thì không dùng lại; phần mới lấy 211–216. Lúc lập, `main` dùng tới 199. ADR: nhánh Mac mini dùng tới 0076

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-26 | GATE 1, GATE 2: xem Nhật ký trong [vision.md](vision.md) | user |
| 2026-12-26 | App đọc theo đường dẫn trên chính máy chạy app; chuyển sang Mac mini thì admin nhập lại đường dẫn | user |
| 2026-12-26 | Chia story thành **backend (`b`) và frontend (`f`)**. Frontend do Claude Code làm vì có Chromium. Backend mặc định do Claude Duet làm; user bảo thì Claude Code cũng làm backend | user |
| 2026-12-26 | GATE 3: duyệt lộ trình cũ | user |
| 2026-12-27 | Điểm dừng 1 cũ, lần chạy WSL đầu tiên: đọc được trọn vẹn, nhưng bộ lọc gạt 2055 trên 2520 lỗi shell vì không có mã thoát, phần lớn là kết quả từ hook. Sửa bộ lọc một vòng | user chọn "Mở phiên sửa" |
| 2026-12-27 | "trong app nên tự động reply hay làm sao đó để user nhập đúng path": xem "Nhập đường dẫn ở 204" | user nêu nhu cầu, orchestrator đề xuất cách làm |
| 2026-12-27 | Đổi hướng sang điểm nghẽn từ nhận task tới PR, AI tự đọc và đề xuất; thêm năm loại phát hiện theo thứ tự ở vision mục 4 | user |
| 2026-12-27 | Lộ trình mới dưới đây | **chờ user** |

## Thay đổi so với bản đã duyệt

| Story | Số phận | Vì sao |
|---|---|---|
| 200, 201 | **Giữ**, đã xong | Nền để đọc, che và biết lệnh xanh hay đỏ. Phần nào không còn dùng: vision 12.8 |
| Điểm dừng 1 cũ (chạy lại, chấm 20 mẫu) | **Bỏ** | User làm thay việc của bộ lọc mà vẫn chưa biết AI có ích không |
| 211 | **Mới** | Dòng thời gian, chặng, agent, mức thường gặp |
| 212 | **Mới** | Hồ sơ đã che: thứ duy nhất AI đọc |
| 203 | **Đổi** | Đầu vào là hồ sơ một session thay cho file tín hiệu; đầu ra là phát hiện có bằng chứng. Lệnh đổi tên từ `session-trial` thành `session-review` |
| Điểm dừng 2 cũ (chấm 10 đề xuất) | **Gộp** vào điểm dừng 1 mới, sau 203 | User đọc phát hiện thật ngay lần dừng đầu |
| 204, 205, 206, 207 | **Đổi ít** | Thêm dự án được phép, từ cần che; lưu dòng thời gian; tự chọn session để soi |
| 202 | **Dời** ra sau điểm dừng 1 | Bản ngắn trong 203 đủ để thử. Bản đầy đủ chỉ đáng làm khi AI đã chứng minh có ích |
| 214 | **Mới** | Danh sách session, chọn một session để AI soi |
| 208, 209 | **Đổi ít** | Đo lại theo số gắn với phát hiện, không theo số lỗi trên 100 lệnh |
| 210 | **Bỏ** | Nhóm chưa phân loại không còn là mục tiêu; phần "chưa rõ" hiện ngay ở tình trạng nguồn |
| 215, 216 | **Mới**, sau MVP | Loại phát hiện (3) và (4) |

## Nguyên tắc sắp xếp

1. **Rủi ro lớn nhất trước:** AI có nói được điều đúng và đáng sửa không. Trả lời xong trước mọi giao diện và phần chạy nền.
2. **User thấy phát hiện, không thấy số đo.** Không story nào kết thúc bằng việc giao cho user một bảng số để tự hiểu.
3. **Che trước, gửi sau.** 212 xong mới có lần gọi AI đầu tiên ở 203.
4. **Code của ba story đầu là phần lõi,** app và giao diện chỉ gọi lại.
5. **Lõi đọc có biên rõ:** không cần app, không biết gì về harness.
6. **Story vừa một lượt `/feature`:** S (khoảng nửa ngày) hoặc M (khoảng một ngày).

Không ghi ngày.

## Phụ thuộc ngoài tool

| Bên ngoài | Cần gì | Cần trước |
|---|---|---|
| User duyệt kế hoạch này và mức AI được đọc | Kế hoạch: 211; mức AI được đọc: 212 | 211 |
| User chọn dự án được phép | Một hoặc hai dự án là đủ để bắt đầu | chạy điểm dừng 1 |
| AI core và cấu hình AI của app (069, 071), đã xong | Gọi model theo provider đang chọn | 203 |
| Nhánh Mac mini (179–183) | Nên merge trước 204 | kiểm 204, 205 trên Mac |

## Đường găng

Hậu tố: `b` = backend, CLI, AI, API, dữ liệu giả cho harness (không cần trình duyệt); `f` = giao diện, design, e2e, dùng thử (cần Chromium).

```
Đợt 1:  211b ─▶ 212b ─▶ 203b ══[user chạy một lệnh, đọc phát hiện: ĐIỂM DỪNG 1]
Đợt 2:  204b ─▶ 205b ─▶ 202b ─▶ 206b ─▶ 207b ─▶ 214b
Đợt 3:  204f ─▶ 205f ─▶ 207f ─▶ 214f ══[cổng dùng thật 1: tự chạy hai tuần]
Đợt 4:  208b ─▶ 209b ─▶ 208f ══[cổng dùng thật 2 ═▶ MVP xong]
                         ═══ đường cắt ═══
Đợt 5:  215b, 216b
Sau:    task hiểu sai từ đầu, lỗi chỉ lộ ở review hay CI, hook và quyền, skill cho member
```

Không bắt đầu 204b trước điểm dừng 1. 208f chờ cổng 1.

### Tách b và f

Người làm là **mặc định**. Ràng buộc cứng duy nhất: phần `f` cần Chromium.

| # | Phần | Cỡ | Người làm (mặc định) | Phụ thuộc |
|---|---|---|---|---|
| 200b | ✅ Trọn story 200 | M | Claude Duet | – |
| 201b | ✅ Trọn story 201 | M | Claude Duet | 200b |
| 211b | Trọn story 211 (không có giao diện) | M | Claude Duet | 201b, user duyệt kế hoạch |
| 212b | Trọn story 212 (không có giao diện) | M | Claude Duet | 211b |
| 203b | Trọn story 203 (lệnh, không có giao diện) | M | Claude Duet | 212b |
| 204b | Khai tool chỉ cho admin; lưu nguồn, kiểm và tự sửa đường dẫn, tìm sẵn thư mục session, nhận ra nguồn của máy cũ; dự án được phép, từ riêng cần che, câu đánh dấu của hook; xoá dữ liệu nguồn; API | M | Claude Duet | 203b, điểm dừng 1 |
| 205b | Quét nền, chạy bù, lưu dòng thời gian và mức thường gặp; API tình trạng từng nguồn | M | Claude Duet | 204b |
| 202b | Trọn story 202 (không có giao diện) | M | Claude Duet | 203b, điểm dừng 1 |
| 206b | Tự chọn và soi session ở nền, trần số lần gọi, nhường việc dịch, dừng khi nơi nhận đổi; API | M | Claude Duet | 205b, 202b |
| 207b | API liệt kê, đọc, quyết định phát hiện; số phát hiện mới | S | Claude Duet | 206b |
| 214b | API danh sách session và yêu cầu soi một session | S | Claude Duet | 206b |
| 204f | Tool trên shell, màn nguồn session có "Tìm giúp tôi", chọn dự án được phép | M | Claude Code | 204b |
| 205f | Tình trạng quét trên màn nguồn | S | Claude Code | 205b, 204f |
| 207f | Trang phát hiện: bằng chứng, nút chép, bốn lựa chọn, dấu ở sidebar; tình trạng soi nền | M | Claude Code | 207b, 205f |
| 214f | Danh sách session, xem trước hồ sơ, nút "Soi session này" | S | Claude Code | 214b, 207f |
| 208b | Chốt số trước, đếm số sau, kết luận, dừng đo khi chuyển máy; API | M | Claude Duet | 207b |
| 209b | Trọn story 209 | S | Claude Duet | 208b |
| 208f | Kết quả trước và sau, nhãn "nhắc lại" | S | Claude Code | 208b, 209b, 207f, cổng 1 |
| 215b | Trọn story 215, hiện trên trang phát hiện có sẵn | M | Claude Duet | cổng 1 |
| 216b | Trọn story 216, hiện trên trang phát hiện có sẵn | M | Claude Duet | 202b, cổng 1 |

### Nhập đường dẫn ở 204

User gõ sai đường dẫn WSL ngay lần đầu dùng lệnh (2026-12-27), nên màn nguồn không được chỉ có một ô trống và câu "không hợp lệ".

1. **Nút "Tìm giúp tôi".** Bấm thì app liệt kê thư mục session có trên máy chạy app, để admin chọn thay vì gõ: thư mục của Windows, và của từng distro WSL. Trên Mac, Linux thì là thư mục của người dùng đang chạy app. Mỗi dòng nói tìm thấy hay không, bao nhiêu dự án.
   - **Chỉ chạy khi bấm**, không tự chạy lúc mở trang: xem thư mục trong distro đang tắt sẽ làm distro đó chạy lên. Màn nói trước điều này; distro nào đang tắt thì ghi rõ và để admin chọn có mở không.
   - 204b quyết cách lấy tên người dùng trong distro. Nhiều người dùng trong một distro thì liệt kê hết. Tên distro chỉ lấy từ danh sách của `wsl.exe`, không đưa chữ người dùng gõ vào tham số.
2. **Tự sửa phần chắc chắn.** Dấu `\` hay `/`, dấu phân cách bị lặp, dấu bị mất ở đầu của host WSL: dùng lại `parseSessionSource` (200 AC-1b). Đã sửa thì **hiện đường dẫn sau khi sửa** cho admin xem trước khi lưu. Tên máy khác WSL thì không bao giờ đoán.
3. **Báo lỗi có hướng dẫn.** Mỗi mã từ chối có câu nói sai ở đâu và mẫu đúng cho máy đang chạy; lời của lệnh `session-scan` ở `cli/session-scan/path-help.ts`. Đường dẫn đúng dạng mà không thấy thư mục thì gợi ý bấm "Tìm giúp tôi". API trả mã, giao diện giữ câu chữ. Trên màn hình của admin thì được hiện lại đường dẫn, log thì không.

204b giao kèm API liệt kê và dữ liệu giả đủ ca: thấy nhiều nơi, distro đang tắt, không có WSL, không thấy gì, chậm.

### Bàn giao từ b sang f
- **Trước khi nhận một phần `b`:** phiên làm phải pull và xem phần đó đã có ai làm hay đang làm chưa (spec, Workflow log, nhánh, PR đang mở), để hai phiên không làm trùng. Nhận rồi thì ghi và push ngay một dòng vào Workflow log.
- **Phần `b` xong khi** đã merge hoặc push đủ ba thứ: API JSON chạy được; spec có mục "Hợp đồng API" (đường dẫn, kiểu dữ liệu, mã lỗi); dữ liệu giả cho harness.
- **Dữ liệu giả phải dựng được mọi trạng thái màn cần**, kể cả đang chạy, chậm, lỗi, trống và nguồn của máy cũ. Ở Slack Catchup, 176b chưa có đường làm chậm hay làm lỗi AI giả nên việc đó rơi sang 176f.
- **Phần `f` thấy thiếu ở backend** thì ghi vào Workflow log của spec để phần `b` bổ sung, không tự sửa. Chặn hẳn thì dừng và báo user; user bảo thì Claude Code làm luôn. Điểm này khác Slack Catchup, nơi `f` được tự sửa backend.

### Chạy song song
- **Đợt 1 không song song với gì**, vì có thể phải dừng tool.
- **204f song song với phần `b` còn lại của đợt 2** sau khi 204b đã push. **208b, 209b song song với đợt 3.**

| Chỗ dễ đụng | Ai sửa |
|---|---|
| `apps/app/src/composition-root.ts`, `apps/app/src/server/tool-catalog.ts`, migration, `package.json`, `packages/ai-core`, harness phía server | Chỉ `b` |
| Đăng ký tool và route phía web, `apps/app/web`, `e2e/`, `e2e/specs.lock.json` | Chỉ `f` |
| Hướng dẫn tool, dấu ✅ trong roadmap, spec | Cả hai, mỗi bên một mục riêng; pull trước khi sửa |

- **Chỉ một phiên làm `b` tại một thời điểm**, vì mọi phần `b` từ 204 đều chạm composition-root và migration.
- **Số migration** lấy sau khi pull `main`. Bản đã chạy trên `app.db` thật thì không đổi số nữa.

### `pnpm verify` khi không có Chromium

Áp cho phần `b` làm ở phiên không có Chromium. Theo cách chiến dịch Slack Catchup đã làm (`.claude/campaigns/slack-catchup.md`, mục "Hai phiên"):
- Phiên backend chạy `pnpm typecheck && pnpm test && pnpm e2e:lock:check`, rồi push. **CI của PR chạy e2e**; xem kết quả CI trước khi đóng phần đó.
- PR không còn mở thì ghi "e2e chưa chạy" vào Workflow log.
- Không đụng `e2e/`. Bỏ qua bước design, e2e và dùng thử của `/feature`.
- Phần `f` đầu tiên của mỗi đợt chạy trọn `pnpm verify` **trước khi sửa gì**, để biết lỗi nào do phần `b` gây ra.

Đề xuất thêm, chưa có tiền lệ:
- Chạy cả `pnpm migrations:check` và `pnpm bundle:check` ở phiên backend: hai lệnh này không cần trình duyệt và CI đằng nào cũng chạy.
- Mở PR nháp ngay từ phần `b` đầu tiên của đợt 1 để CI luôn chạy e2e. Mở PR vẫn cần user đồng ý.
- Claude Code làm phần `b` thì chạy trọn `pnpm verify` như thường.

204f sẽ phải sửa e2e đã khoá so đúng danh sách nhóm trên sidebar (088, 145), như 173f từng làm: cần user đồng ý và khoá lại.

---

## M0: Phát hiện thật đầu tiên, chưa có giao diện

**Mục tiêu:** user chạy một lệnh và nhận được phát hiện đúng, có cách sửa. Toàn bộ thuộc backend.

**Luật output:** màn hình chỉ in mã, số đếm, thời gian, nơi nhận. Hồ sơ và phát hiện ghi ra file trên máy đó, có lệnh xoá.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 200 | ✅ Lõi đọc transcript và lệnh `session-scan` | `session-reading` | – | M | – |
| 201 | ✅ Rút tín hiệu, che và gom nhóm | `session-reading` | – | M | 200 |
| 211 | **Dòng thời gian session và mức thường gặp.** Mỗi lúc thuộc đúng một loại: Claude làm, chờ lệnh, chờ agent, chờ user, nghỉ, chưa rõ. Lệnh có kết quả xanh, đỏ, bị chặn hoặc chưa rõ; vòng đỏ rồi sửa rồi chạy lại. Agent: gọi lúc nào, chạy nền hay phải chờ, làm bao lâu theo file riêng của nó. Chặng tới PR; ghép session theo nhánh git, không ghép được thì nói rõ. Tính mức thường gặp trên mọi session và xếp session đáng soi kèm lý do. Tìm sẵn câu đánh dấu "hook chạy hộ" để user chỉ xác nhận | `session-reading` | – | M | 201 |
| 212 | **Hồ sơ session đã che.** Chỉ session của dự án được phép. Dòng thời gian kèm trích đoạn của ba loại câu (user, Claude nói với user, lời giao việc cho agent), và các câu có vẻ là lời nhắc ở session khác. Bí danh cho tên riêng, danh sách từ riêng cần che, trần độ dài, nói rõ phần bị bỏ. Mở rộng bộ bí mật giả cho cả ba loại câu | `session-reading` | – | M | 211 |
| 203 | **AI soi một session: lệnh `session-review`.** Không chỉ session thì tool tự chọn; có thể chỉ một session. Lần đầu ghi hồ sơ ra file và dừng, user xem rồi cho gửi **đúng file đó**. Người soi, rồi code kiểm bằng chứng, rồi phản biện, rồi so với mức thường gặp (vision 4b). Kèm bản kiến thức ngắn về các dạng cách sửa. Ghi tối đa 3 phát hiện, hoặc "không có gì đáng sửa" | `coaching` + CLI tool | – | M | 212 |

Bản thử logic đo thời gian đã viết ngoài repo và chỉ chạy trên session tự dựng. 211 dùng nó để tham khảo, không chép nguyên.

**Điểm dừng 1.** User chọn một hoặc hai dự án được phép, chạy lệnh cho ba session (tool chọn hai, user chọn một session mình nhớ rõ), với mỗi phát hiện trả lời: đúng, sai, hay đã biết; có sửa không.

| Kết quả | Làm gì |
|---|---|
| Đạt MT1 và MT2 (vision mục 3) | Làm đợt 2 |
| Quá một phần ba là sai | Sửa luật và lời nhắc, tối đa **hai** vòng. Vẫn vậy thì dừng tool |
| Đúng nhưng user đã biết hết | Hỏi user: đi tiếp vì phần tự chạy và đo lại, hay dừng |
| Không hơn `/insights` | Thu hẹp còn phần thời gian và agent, hoặc dừng |
| Dòng thời gian lệch với trí nhớ của user, hoặc phần "chưa rõ" quá lớn | Sửa 211 trước, chưa sửa AI |
| Phần lớn session không ghép được với PR | Bỏ chia chặng, giữ phần chờ và vòng đỏ |
| Hồ sơ có chữ không được phép ra ngoài | Không gửi; sửa 212, thêm ca vào bộ bí mật giả |

**Xong khi:** kết quả ghi vào spec 203 dưới dạng số đếm (không chép nội dung), user đã quyết.

## M1: Tự chạy trong app

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 204 | **Tool xuất hiện trong app và màn nguồn session.** Chỉ admin. Nhập nhiều đường dẫn theo giới hạn ở vision mục 7. Chọn dự án được phép cho AI đọc, mặc định không dự án nào; khai từ riêng cần che và câu đánh dấu của hook; xoá dữ liệu của một nguồn. **Ca chuyển máy:** nguồn cũ hiện "không tìm thấy trên máy này, nhập lại đường dẫn"; nhập lại là nguồn mới, lịch sử cũ giữ nguyên | `session-reading` + shell | có | M | 203, điểm dừng 1 |
| 205 | **Quét nền.** Quét khi lần thành công gần nhất đã quá một ngày, chạy bù, nhớ vị trí đã đọc, không đếm trùng; đọc ở process con có hạn giờ, không đánh thức distro. Lưu dòng thời gian và mức thường gặp để sống lâu hơn hạn 30 ngày của transcript. Màn nguồn hiện khoảng ngày thật sự đã đọc, phần "chưa rõ", và phân biệt: không có session mới, distro đang tắt, không tìm thấy đường dẫn, không đọc được định dạng | `session-reading` | ít | M | 204 |
| 202 | **Gói kiến thức harness và cấu hình đang có.** Tài liệu chọn lọc có phiên bản, URL chính thức, ngày kiểm, bản Claude Code đã đối chiếu. Đọc **tên** skill, agent, loại hook, biến, MCP đang có ở dự án được phép, để không đề xuất trùng; không lấy giá trị | `coaching` | – | M | 203 |
| 206 | **Soi nền.** Tự chọn session đáng soi (vision 12.4), chạy hai vai AI của 203 với trần số lần gọi, một lần một lúc, nhường việc dịch. App tắt giữa chừng thì chạy lại được. AI chưa cấu hình hoặc lỗi thì báo, không đổi sang provider khác. AI đổi nơi nhận thì dừng tới khi admin xác nhận *(chờ user duyệt)* | `coaching` | ít | M | 205, 202 |
| 207 | **Trang phát hiện.** Khung như ví dụ ở vision 4c: thấy gì, suy ra gì, bằng chứng, cách sửa có nút chép, cách kiểm lại. Bốn lựa chọn: đúng và sẽ sửa, đúng nhưng bỏ qua, đã biết, sai. Dấu số phát hiện mới ở sidebar | `coaching` | có | M | 206 |
| 214 | **Chọn session để soi.** Danh sách session đọc được, gọi bằng tên dự án, giờ, độ dài và lý do đáng soi; xem trước hồ sơ; nút "Soi session này". Dự án chưa được phép thì nút tắt kèm lý do | `coaching` | có | S | 206, 207 |

**Cổng dùng thật 1:** tool tự chạy trên máy thật ít nhất hai tuần, qua vài lần tắt máy. Chấm MT1, MT2, MT3, MT5, MT6. Chưa có kết quả thì không coi là đạt.

**Xong khi:** không ai gọi lệnh mà phát hiện vẫn tới; tắt máy qua đêm không mất lượt; việc dịch không chậm đi; user đã sửa ít nhất một điều theo phát hiện.

**Khi app chuyển sang Mac mini:** kiểm nguồn cũ báo đúng câu, nhập đường dẫn Mac, quét được khi app chạy nền.

## M2: Kiểm lại sau khi sửa

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 208 | **Đo trước và sau.** User báo đã sửa thì chốt số trước rồi đếm số sau, **cùng nguồn**, theo số gắn với phát hiện (vd phút chờ một lệnh mỗi session, số vòng đỏ). Kết luận: có hiệu quả, không giảm, chưa đủ dữ liệu; luôn kèm số thô. Chuyển máy khi đang đo thì dừng đo. Loại "phải nhắc lại" chỉ đếm được trên các session đã soi, nên ghi rõ độ chắc thấp hơn | `coaching` | có | M | 207 |
| 209 | **Nhớ quyết định cũ.** Không nhắc lại điều đã bỏ qua, đã biết hay bấm sai, trừ khi tăng rõ; không giảm thì đề xuất cách khác hoặc gỡ thay đổi đã thêm | `coaching` | ít | S | 208 |

**Cổng dùng thật 2:** khoảng một tháng dùng. Chấm MT4 và xem user có còn mở trang này không.

**Xong khi:** ít nhất vài phát hiện đi hết vòng sửa, đo, kết luận.

## Đợt 5: thêm loại phát hiện

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 215 | **Dùng agent kém.** Giao việc quá nhỏ so với công khởi động, hai bên đọc lại cùng file, session chính làm lại kết quả của agent | `session-reading`, `coaching` | – | M | cổng 1 |
| 216 | **Luật, skill, hook không có tác dụng.** Có trong cấu hình mà không bao giờ dùng, hoặc bị bỏ qua lặp lại; đề xuất viết lại hoặc gỡ. Phải đọc chữ của luật trong dự án được phép, nên cần user đồng ý riêng | `session-reading`, `coaching` | – | M | 202, cổng 1 |

## Sau đó (chưa đánh số)

| Hạng mục | Mở khi nào | Lưu ý |
|---|---|---|
| Task bị hiểu sai từ đầu | 215, 216 cho kết quả đúng | Nguyên nhân là suy ra; dễ sai nhất |
| Lỗi chỉ lộ ở review hay CI | Như trên | Phải nối với PR trên GitHub vì transcript thiếu phần này |
| Đề xuất về quyền và hook | Cổng 1 đạt | Luôn duyệt từng cái. Phần đếm đã có từ 201 |
| Tách lúc chờ duyệt quyền | Thời gian lệnh cao mà không rõ vì sao | Bật OpenTelemetry của Claude Code (vision mục 6) |
| Skill cục bộ cho member (GATE 1) | Cổng 1 đạt và 1–2 member muốn thử | Dùng lại lõi đọc và gói kiến thức |
| Bộ thu trên máy khác | Admin cần đọc session ở máy khác với app | Cần xác thực client theo người |
| Lệnh áp dụng cách sửa | User thấy chép tay phiền | User gọi, không phải bot tự ghi |

## Prompt caching và story 139 đang có

- **Hiện trạng:** 139 định ghi số token rồi thử `cache_control` ở chat worklog. Phần ghi token vào và ra đã có trong AI core (121, 176); còn lại là token đọc/ghi cache, gửi `cache_control`, và kiểm gateway.
- **Đề xuất cũ là dời phép thử sang Session Coach; nay rút lại.** Hướng mới gọi AI vài lần mỗi ngày thay vì nhiều lô liền nhau, nên lợi từ cache nhỏ hơn dự kiến. Giữ 139 như cũ, xét lại khi 203 đo được số token.
- **Không chặn story nào.** `cache_control` chỉ có ích khi app chọn provider API. Với Claude CLI, app không điều khiển được cache.
- Ngay từ 203, đặt phần cố định lên đầu nội dung gửi, để bật cache sau này không phải viết lại.

## Đường cắt nếu cần ra sớm hơn

| Cắt | Thay bằng |
|---|---|
| Lời nhắc lặp ở session khác (212, 203) | Chỉ xem lời sửa trong session đang soi, nếu `/insights` đã đủ hay phần này |
| 214 chọn session | Lệnh `session-review` có chỉ session |
| 209 phần gỡ thay đổi cũ | Chỉ giữ "không nhắc lại" |
| 202 phần gói kiến thức đầy đủ | Bản ngắn của 203; giữ phần đọc tên cấu hình |
| Tìm sẵn câu đánh dấu của hook (211) | File khai tay của 201 |

**Không nên cắt:**
- Điểm dừng 1, và bước user xem hồ sơ trước lần gửi đầu.
- Danh sách dự án được phép, che bí mật.
- Vai phản biện và bước so với mức thường gặp: thiếu thì lặp lại lỗi kết luận sai của lần chạy đầu.
- Chạy bù và khoảng ngày đã đọc: thiếu thì bot im lặng bỏ sót.
- Đo trước và sau (208).

## Checklist nghiệm thu MVP

- [ ] Mọi con số trong phát hiện do code tính và mở lại được đoạn bằng chứng.
- [ ] Bộ bí mật giả: 0 giá trị lọt vào hồ sơ, DB, log, nội dung gửi AI.
- [ ] Dự án chưa được phép: không câu chữ nào tới AI, kể cả qua phần lời nhắc ở session khác.
- [ ] Transcript mẫu có câu ra lệnh cho AI: không đổi được dạng cách sửa, không có link hay lệnh lạ trong phát hiện.
- [ ] Session chỉ có chờ user, hook chạy hộ, lệnh chạy nền: không ra phát hiện sai.
- [ ] Tắt máy qua đêm, tắt distro, deploy giữa chừng: chạy lại không mất, không trùng.
- [ ] Khôi phục app trên máy mới: nguồn cũ báo đúng câu; nhập đường dẫn mới thì quét được; số đo không trộn.
- [ ] Đường dẫn sai hệ điều hành, đường UNC tới máy khác: bị từ chối.
- [ ] AI chưa cấu hình thì báo, không gọi nơi khác.
- [ ] App không tự ghi file cấu hình nào. Không gọi AI thật trong test.
- [ ] User đã báo kết quả MT1–MT6 ở hai cổng dùng thật.
- [ ] Có hướng dẫn tool; context map và từ vựng đã cập nhật.

## ADR cần viết (không viết ở đây)

| Số dự kiến | Nội dung | Khi nào |
|---|---|---|
| 0080 | Đã có. Bổ sung: giới hạn đường dẫn, process con, danh tính nguồn khi chuyển máy | 204, 205 |
| 0081 | Đã có. Phần "AI chỉ thấy tín hiệu", trích đoạn 160 ký tự và loại trừ dự án **bị 0085 thay một phần** | 212 |
| 0082 | Hai vai AI do code điều phối, cách kiểm phát hiện, dùng AI đang cấu hình của app (ngoại lệ so với ADR-0052) | 203 |
| 0083 | Quét và soi nền: chạy bù, chọn session, trần số lần gọi, nhường việc dịch (nối tiếp ADR-0073) | 205, 206 |
| 0084 | Dòng thời gian: cách chia loại, chặng, ghép session với PR, mức thường gặp, khi nào ghi "chưa rõ" | 211 |
| 0085 | Hồ sơ session đã che: gồm gì, không gồm gì, dự án được phép, xem trước khi gửi, nơi nhận | 212 |

## Câu hỏi mở theo story (cho analyst)

- 211: thế nào là "session đã kết thúc"; ngưỡng nghỉ (bản thử dùng 30 phút); một session nhiều task thì chia ở đâu; PR tạo ngoài lệnh `gh` nhận ra bằng gì.
- 212: trần độ dài hồ sơ (cấu hình CLI hiện giới hạn 30 000 ký tự mặc định cho việc dịch, tối đa 200 000); chọn trích đoạn nào khi vượt trần.
- 203: gói kiến thức và lời nhắc dài gửi bằng cách nào, vì prompt hệ thống đang truyền qua tham số dòng lệnh của Claude CLI; user sửa file hồ sơ trước khi gửi thì có nhận không.
- 204: nhận ra "đã sang máy khác" bằng cách nào.
- 205: giữ dòng thời gian bao lâu; phần nào của 201 bỏ khi đã có cách lưu mới.
- 202: ai kiểm lại gói kiến thức khi Claude Code ra bản mới.
- 206: trần 6 lần gọi mỗi ngày có đủ không, theo số token đo ở 203.
- 209: điều đã bỏ qua ở máy cũ có nên im luôn ở nguồn mới không.

## Còn chờ user

1. **Duyệt lộ trình này**, gồm việc AI đọc trích đoạn đã che (vision 5b) và hỏi lại khi AI của app đổi nơi nhận.
2. **Dự án nào cho AI đọc trước?** Cần trước điểm dừng 1, không chặn code.
3. Nên làm, không chặn: chạy `/insights` một lần trong Claude Code trước điểm dừng 1 để có cái so.

## Thay đổi cần làm ở docs khác, sau khi user duyệt

| File | Đổi thành |
|---|---|
| `docs/product/roadmap.md` | Dòng tool session-coach và mục Đợt 4: story 200–216, một điểm dừng trước giao diện, mô tả theo hướng mới |
| `docs/product/README.md` | Hàng `session-coach` khi trạng thái đổi |
| `docs/product/tools/session-coach/README.md` | Mục "Tool làm gì" và "Luật không được phá" theo hướng mới |
| `docs/domain/ubiquitous-language.md` | Thuật ngữ mới, thêm cùng story tạo ra chúng |
| ADR-0081 | Ghi phần bị ADR-0085 thay, khi viết 0085 |
