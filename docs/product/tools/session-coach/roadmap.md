# Lộ trình: Session Coach

- Trạng thái: approved (GATE 3, 2026-12-26)
- Ngày: 2026-12-26
- Vision, phạm vi, phương án: [vision.md](vision.md) (GATE 2: phương án B, hai vai AI)
- Số story: **200–210**. ADR: **0080–0083**.
- Cách chọn số: lớn nhất trên nhánh hiện tại là 193; nhánh chưa merge `claude/clever-johnson-gjotg9` dùng 179–183. Bắt đầu từ 200, chừa 184–189 và 194–199 cho bugfix và nhánh khác. ADR: nhánh hiện tại tới 0074, nhánh kia dùng 0074 và 0075. **Hai nhánh đang trùng ADR-0074**, một bên sẽ phải đổi số, nên chừa 0076–0079.

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-26 | GATE 1, GATE 2: xem Nhật ký trong [vision.md](vision.md) | user |
| 2026-12-26 | App đọc theo đường dẫn trên chính máy chạy app; chuyển sang Mac mini thì admin nhập lại đường dẫn. Không làm bộ thu đẩy về app trong MVP | user |
| 2026-12-26 | Chia story thành **backend (`b`) và frontend (`f`)**. Frontend do Claude Code làm vì có Chromium. Backend mặc định do Claude Duet làm vì phiên đó không có Chromium; user bảo thì Claude Code cũng làm backend | user |
| 2026-12-26 | GATE 3: duyệt lộ trình, hai điểm dừng, cách chia đợt và các thay đổi docs ở mục cuối | user |
| 2026-12-27 | Điểm dừng 1, lần chạy WSL đầu tiên: đọc được trọn vẹn, nhưng bộ lọc gạt 2055 trên 2520 lỗi shell vì không có mã thoát, phần lớn là kết quả từ hook. Sửa bộ lọc một vòng trước 202b. **Hook, quyền và sai tham số được đếm sớm**, ở 201; đề xuất về hook và quyền vẫn sau MVP | user chọn "Mở phiên sửa" theo đề xuất của orchestrator |
| 2026-12-27 | "trong app nên tự động reply hay làm sao đó để user nhập đúng path": 204b, 204f có nút **Tìm giúp tôi**, tự sửa đường dẫn, báo lỗi có hướng dẫn. Chi tiết ở mục "Nhập đường dẫn ở 204" | user nêu nhu cầu, orchestrator đề xuất cách làm |

## Nguyên tắc sắp xếp

1. **Rủi ro trước.** Chưa biết có đủ chỗ vướng lặp không, và AI có đề xuất đúng không. M0a và M0b trả lời từng câu, mỗi mốc có điểm dừng, đều trước giao diện.
2. **M0a chạy độc lập** trên máy có transcript, không cần app đang chạy.
3. **Code M0 dùng tiếp.** Lõi đọc và lọc, hợp đồng tín hiệu, hai vai AI là phần lõi của tool; app và giao diện chỉ gọi lại.
4. **Che trước, gửi sau.** Che bí mật có từ 201, trước lần gọi AI đầu tiên ở 203.
5. **Lõi đọc và lọc có biên rõ:** không cần app, không biết gì về harness. Skill của member và chuyên gia prompt sẽ dùng lại. Không dựng nền tảng bot.
6. **Story vừa một lượt `/feature`:** S (khoảng nửa ngày) hoặc M (khoảng một ngày).

Không ghi ngày. Tool chưa có Workflow log nên chưa có số liệu tốc độ.

## Phụ thuộc ngoài tool

| Bên ngoài | Cần gì | Cần trước |
|---|---|---|
| AI core và cấu hình AI của app (069, 071), đã xong | Gọi model theo provider đang chọn | 203 |
| User cho danh sách dự án loại trừ | Không gửi nhầm dữ liệu | chạy 203 |
| Nhánh Mac mini (179–183) | Nên merge trước 204: app chạy được trên Mac thì mới kiểm được nguồn Mac và việc nhập lại đường dẫn | kiểm 204, 205 trên Mac |

## Đường găng

Hậu tố: `b` = backend, CLI, script, AI core, API, dữ liệu giả cho harness (không cần trình duyệt); `f` = giao diện, design, e2e, dùng thử, soát màn thật (cần Chromium). Bảng mốc bên dưới mô tả trọn story; phần nào thuộc `b`, phần nào thuộc `f` ghi ở mục "Tách b và f".

```
Đợt 1:  200b ─▶ 201b ══[user chạy trên máy có transcript: ĐIỂM DỪNG 1]
Đợt 2:  202b ─▶ 203b ══[user chạy và chấm 10 đề xuất: ĐIỂM DỪNG 2]
Đợt 3:  204b ─▶ 205b ─▶ 206b ─▶ 207b
Đợt 4:  204f ─▶ 205f ─▶ 207f ══[cổng dùng thật 1]
Đợt 5:  208b ─▶ 209b ─▶ 210b            (làm trong lúc chờ cổng 1)
Đợt 6:  208f ─▶ 210f ══[cổng dùng thật 2 ═▶ MVP xong]
                         ═══ đường cắt ═══
Sau: skill cho member, chuyên gia prompt, quyền và hook, lượt mẫu, bộ thu máy khác, Message Batches
```

Không bắt đầu 202b trước điểm dừng 1, không bắt đầu 204b trước điểm dừng 2. 208f chờ cổng 1, vì kết quả cổng có thể đổi trang đề xuất. 210 cắt được mà không ảnh hưởng phần khác.

### Tách b và f

Người làm là **mặc định**. Ràng buộc cứng duy nhất: phần `f` cần Chromium.

| # | Phần | Cỡ | Người làm (mặc định) | Phụ thuộc |
|---|---|---|---|---|
| 200b | ✅ Trọn story 200 (lệnh, không có giao diện) | M | Claude Duet | – |
| 201b | ✅ Trọn story 201 (lệnh, không có giao diện) | M | Claude Duet | 200b |
| 202b | Trọn story 202 (không có giao diện) | M | Claude Duet | 201b, điểm dừng 1 |
| 203b | Trọn story 203 (lệnh, không có giao diện) | M | Claude Duet | 202b |
| 204b | Khai tool chỉ cho admin; lưu nguồn, kiểm và tự sửa đường dẫn theo hệ điều hành, tìm sẵn thư mục session (mục "Nhập đường dẫn ở 204"), nhận ra nguồn của máy cũ, dự án loại trừ, xoá dữ liệu nguồn; API | M | Claude Duet | 203b, điểm dừng 2 |
| 205b | Quét nền, chạy bù, lưu tín hiệu; API tình trạng từng nguồn, đủ bốn ca | M | Claude Duet | 204b |
| 206b | Trọn story 206: phân tích nền, trần, nhường việc dịch; API tình trạng và chạy ngay. Phần nhìn thấy nằm ở 207f | M | Claude Duet | 205b |
| 207b | API liệt kê, đọc và quyết định đề xuất; số đề xuất mới | S | Claude Duet | 206b |
| 204f | Tool trên shell, màn nguồn session có nút "Tìm giúp tôi", câu báo chuyển máy | M | Claude Code | 204b |
| 205f | Tình trạng quét trên màn nguồn: lần cuối, khoảng ngày đã đọc, bốn ca | S | Claude Code | 205b, 204f |
| 207f | Trang đề xuất, copy diff, quyết định, dấu ở sidebar; tình trạng phân tích và nút chạy ngay (của 206) | M | Claude Code | 206b, 207b, 205f |
| 208b | Chốt số trước, đếm số sau, kết luận, dừng đo khi chuyển máy; API | M | Claude Duet | 207b |
| 209b | Trọn story 209: luật nhắc lại, đề xuất cách khác hoặc gỡ. Nhãn "nhắc lại" hiện ở 208f | S | Claude Duet | 208b |
| 210b | API nhóm chưa phân loại, ghi lại loại user chỉ ra | S | Claude Duet | 207b |
| 208f | Kết quả trước/sau trên đề xuất, nhãn "nhắc lại" (của 209) | S | Claude Code | 208b, 209b, 207f, cổng 1 |
| 210f | Màn nhóm chưa phân loại | S | Claude Code | 210b, 207f |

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
- **204f song song với 205b, 206b, 207b** sau khi 204b đã push; **205f** sau 205b. Đợt 3 và 4 có thể chồng nhau, nếu user muốn chạy hai phiên cùng lúc.
- **208b, 209b, 210b song song với 207f** được, vì `f` chỉ dùng API đã bàn giao ở 207b.
- **Đợt 1 và 2 không song song với gì**, vì có thể phải dừng tool.

| Chỗ dễ đụng | Ai sửa |
|---|---|
| `apps/app/src/composition-root.ts`, `apps/app/src/server/tool-catalog.ts`, migration, `package.json`, `packages/ai-core`, harness phía server | Chỉ `b` |
| Đăng ký tool và route phía web, `apps/app/web`, `e2e/`, `e2e/specs.lock.json` | Chỉ `f` |
| Hướng dẫn tool, dấu ✅ trong roadmap, spec | Cả hai, mỗi bên một mục riêng; pull trước khi sửa |

- **Chỉ một phiên làm `b` tại một thời điểm**, vì mọi phần `b` đều chạm composition-root và migration.
- **Số migration** lấy sau khi pull `main`. Slack Catchup từng phải đổi số vì một PR khác merge trước. Bản đã chạy trên `app.db` thật thì không đổi số nữa.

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

## M0a: Đo số lượng, không AI

**Mục tiêu:** biết có đủ chỗ vướng lặp để đáng làm không, và đọc được transcript thật không. Toàn bộ thuộc backend; **user chạy lệnh trên máy thật** rồi báo lại số đếm.

**Luật output:** màn hình chỉ in số đếm, mã lỗi, thời gian, phiên bản Claude Code. Không in đường dẫn, tên dự án, lệnh hay prompt. Mẫu để user xem tay chỉ ghi ra file trên máy đó, có lệnh xoá.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 200 | **Lõi đọc transcript và lệnh `session-scan`.** Nhận đường dẫn người chạy nhập, chạy WSL trước rồi Windows; hiểu cả đường dẫn Mac. Chỉ đọc; tách prompt người gõ khỏi kết quả tool; dòng lạ được đếm theo phiên bản, không bỏ im. Đo số session, khoảng ngày, thời gian đọc WSL, và kết quả khi chạy từ Task Scheduler, cả lúc distro tắt | `session-reading` + CLI tool | – | M | – |
| 201 | **Rút tín hiệu, che và gom nhóm.** Hai loại: lỗi shell lặp (Bash và PowerShell) và prompt lặp. Tách thiếu biến với sai cú pháp shell, không gộp giữa các môi trường, đếm nhóm "chưa phân loại". Xuất **tín hiệu đã che, có phiên bản**; bộ mẫu bí mật giả. Lệnh in số mẫu lặp theo số session và ghi 20 mẫu cho user xem tay | `session-reading` + CLI tool | – | M | 200 |

**Điểm dừng 1 (sau khi chạy 201 trên máy thật):**

| Kết quả | Làm gì |
|---|---|
| Không đạt G1 (3 mẫu, mỗi mẫu từ 3 session) | Dừng tool. Chỉ còn một loại đạt thì hỏi user có thu hẹp không |
| Phần lớn trong 20 mẫu là báo nhầm | Sửa bộ lọc một vòng; vẫn vậy thì dừng |
| Nhiều dòng không nhận ra | Xét nguồn hook `PostToolUseFailure` trước khi làm tiếp |
| Không đọc được WSL từ Task Scheduler | Chuyển sang `wsl.exe`; không dừng tool |
| Bộ mẫu bí mật giả lọt | Không sang M0b tới khi sửa xong |

**Xong khi:** số đếm của WSL và Windows ghi vào spec 200 và 201, user đã xem 20 mẫu và quyết ở điểm dừng 1. Ngưỡng G1–G5 chốt lại theo số thật.

## M0b: Đo chất lượng, có AI, chưa có giao diện

**Mục tiêu:** biết đề xuất có đáng làm theo không. Toàn bộ thuộc backend; **user chạy lệnh trên máy thật và chấm**.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 202 | **Gói kiến thức harness và danh mục cấu hình đang có.** Tài liệu chọn lọc trong repo (biến môi trường, skill, `CLAUDE.md`, giới hạn của từng nơi đặt), có phiên bản, URL chính thức, ngày kiểm, bản Claude Code đã đối chiếu. Lõi đọc lấy thêm **tên** biến, skill, loại hook, MCP đang có ở dự án được phép; không lấy giá trị | `coaching` (chuyên gia harness, đọc session) | – | M | 201, qua điểm dừng 1 |
| 203 | **Hai vai AI và lệnh `session-trial`.** Nhận **file tín hiệu đã che** từ 201. Chuyên gia đề xuất, phản biện giữ/hạ/bỏ, code kiểm bằng chứng, khoá cấu hình và trùng lặp. Dùng AI đang cấu hình của app, không tool. Ghi 10 đề xuất ra file cho user chấm; màn hình chỉ in số lần gọi, token, thời gian, số bị loại | `coaching` (chuyên gia harness) + CLI tool | – | M | 202 |

**Trước khi chạy 203 trên dữ liệu thật:** có danh sách dự án loại trừ, bộ mẫu bí mật giả đạt, user soát file tín hiệu một lần.

**Điểm dừng 2 (user chấm 10 đề xuất):**

| Kết quả | Làm gì |
|---|---|
| Dưới 5 đề xuất đáng làm sau **hai** vòng sửa prompt và kiến thức | Dừng tool. Giữ lệnh `session-scan` để tự xem số |
| Đúng nhưng nông, user đã biết hết | Hỏi user: bật lượt mẫu (vision 12.8) hay dừng |
| Phản biện không loại thêm được gì đúng | Hỏi user có bỏ vai này không, để đỡ số lần gọi |
| Đạt | Làm M1 |

**Xong khi:** kết quả chấm ghi vào spec 203 dưới dạng số đếm, user đã quyết ở điểm dừng 2.

## M1: Chạy nền trong app

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 204 | **Tool xuất hiện trong app và màn nguồn session.** Chỉ admin. Nhập nhiều đường dẫn (WSL, Windows, Mac), kiểm dạng theo hệ điều hành của máy chạy app, theo giới hạn ở vision mục 7. Danh sách dự án loại trừ; xoá dữ liệu của một nguồn. **Chịu trách nhiệm ca chuyển máy:** nguồn cũ hiện "không tìm thấy trên máy này, nhập lại đường dẫn"; nhập lại là nguồn mới, lịch sử nguồn cũ giữ nguyên | `coaching` (đọc session) + shell | có | M | 203, qua điểm dừng 2 |
| 205 | **Quét nền và lưu tín hiệu.** Quét khi lần thành công gần nhất đã quá một ngày, chạy bù, nhớ vị trí đã đọc, không đếm trùng. Đọc WSL có hạn giờ, không đánh thức distro. Màn nguồn hiện lần quét cuối và khoảng ngày thật sự đã đọc, phân biệt bốn ca: không có session mới, distro đang tắt, không tìm thấy đường dẫn, không đọc được định dạng | `coaching` (đọc session) | ít | M | 204 |
| 206 | **Phân tích nền.** Khi có tín hiệu mới, chạy hai vai AI của 203 với trần số lần gọi mỗi ngày (tạm 6), một lần một lúc, nhường việc dịch. App tắt giữa chừng thì chạy lại được. AI chưa cấu hình hoặc lỗi thì báo, không đổi sang provider khác. Có nút chạy ngay | `coaching` (chuyên gia harness) | ít | M | 205 |
| 207 | **Trang đề xuất.** Mỗi đề xuất có vấn đề, bằng chứng đã che, nguồn, số lần và số session, diff kèm nơi đặt, nút copy; quyết định: áp dụng, bỏ qua kèm lý do, để sau. Dấu số đề xuất mới ở sidebar, không dựa vào thông báo hệ điều hành | `coaching` | có | M | 206 |

**Cổng dùng thật 1:** bot tự chạy trên máy thật ít nhất hai tuần, qua vài lần tắt máy; user quyết các đề xuất trên web. Chấm G2, G4, G5. Chưa có kết quả thì không coi là đạt.

**Xong khi:** không ai gọi lệnh mà đề xuất vẫn tới; tắt máy qua đêm không mất lượt; việc dịch không chậm đi; user đã áp dụng ít nhất một đề xuất.

**Khi app chuyển sang Mac mini** (trước hay sau cổng đều được): kiểm nguồn cũ báo đúng câu, nhập đường dẫn Mac, quét được khi app chạy nền.

## M2: Nhớ và đo, để cải thiện liên tục

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 208 | **Đo trước và sau.** Khi user đánh dấu đã áp dụng, chốt số trước rồi đếm số sau cùng mẫu, **cùng nguồn**, theo mỗi 100 lệnh. Kết luận: có hiệu quả, không giảm, hoặc chưa đủ dữ liệu; luôn kèm số thô. Chuyển máy khi đang đo thì dừng đo, không nối số của hai máy. Số đếm sống lâu hơn hạn 30 ngày của transcript | `coaching` | có | M | 207 |
| 209 | **Nhớ quyết định cũ.** Không nhắc lại đề xuất đã bỏ qua trừ khi chỗ vướng tăng rõ; tái phát hoặc không giảm thì đề xuất cách khác hay gỡ thay đổi cũ. Chuyên gia được đưa kèm quyết định cũ liên quan | `coaching` (chuyên gia harness) | ít | S | 208 |
| 210 | **Nhóm "chưa phân loại".** Hiện những lỗi hay gặp mà bộ lọc chưa hiểu, để user chỉ ra loại vướng mới. Không gọi AI | `coaching` | có | S | 207 |

**Cổng dùng thật 2:** khoảng một tháng dùng. Chấm G3 trên các đề xuất đã áp dụng và xem user có còn mở trang này không. Chuyển máy giữa chừng thì tính lại từ đầu trên nguồn mới.

**Xong khi:** ít nhất vài đề xuất đi hết vòng áp dụng, đo, kết luận; đề xuất đã bỏ qua không quay lại vô cớ.

---

## Sau MVP (dưới đường cắt, chưa đánh số)

| Hạng mục | Mở khi nào | Lưu ý |
|---|---|---|
| Skill cục bộ cho member (GATE 1) | Cổng 1 đạt và 1–2 member dùng Claude Code muốn thử | Dùng lại lõi đọc và gói kiến thức. Kiểm máy member có Node không |
| Chuyên gia prompt (GATE 1) | Cổng 2 đạt | Hỏi lại phép gửi vì đọc nhiều chữ của prompt hơn. Dùng lại rubric của Prompt Coach. Lúc này mới rút phần chung giữa hai chuyên gia |
| Đề xuất về quyền và hook | Cổng 1 đạt | Luôn duyệt từng cái; rủi ro chèn lệnh cao nhất. Phần **đếm** đã có từ 201 (`refused_call`), nên lúc mở đã có số để quyết |
| Lượt mẫu: AI đọc vài session đã che | Đề xuất đúng nhưng nông | Cần user đồng ý riêng |
| Bộ thu trên máy khác, đẩy tín hiệu về app | Admin hoặc member cần đọc session ở máy khác với app | **Giới hạn đã biết của MVP:** session ở máy khác thì đường dẫn không đọc được. Cần xác thực client theo người |
| Message Batches | Chi phí gọi AI đáng kể | Chỉ có ở đường API, gateway chưa kiểm, dữ liệu lưu ở nhà cung cấp |
| Lệnh áp dụng diff | User thấy chép tay phiền | Chạy do người dùng gọi, không phải bot tự ghi |

## Prompt caching và story 139 đang có

- **Hiện trạng:** 139 định ghi số token rồi thử `cache_control` ở chat worklog. Phần ghi token vào và ra đã có trong AI core (121, 176); còn lại là token đọc/ghi cache, gửi `cache_control`, và kiểm gateway.
- **Đề xuất, không tự đổi 139:** giữ số 139, thu hẹp vào phần còn lại, và thử trước ở **Session Coach sau 203**. Ở đây phần kiến thức cố định dài và nhiều lần gọi liền nhau, nên hợp với cache hơn chat worklog. 203 cho biết cỡ thật của phần đó.
- **Không chặn story nào.** `cache_control` chỉ có ích khi app chọn provider API. Với Claude CLI, app không điều khiển được cache.
- Ngay từ 203, đặt phần cố định lên đầu nội dung gửi, để bật cache sau này không phải viết lại.

## Đường cắt nếu cần ra sớm hơn

| Cắt | Thay bằng |
|---|---|
| 210 nhóm chưa phân loại | Lệnh `session-scan` in số đếm của nhóm này |
| 209 phần gỡ thay đổi cũ | Chỉ giữ "không nhắc lại đề xuất đã bỏ qua" |
| 207 phần để sau | Để nguyên ở trạng thái mới |
| 206 nút chạy ngay | Đợi lượt nền |
| Prompt lặp (201) | Làm lỗi shell trước, nếu M0a cho thấy prompt lặp nhiều báo nhầm |

**Không nên cắt:**
- Hai điểm dừng ở M0.
- Che bí mật ở lõi đọc và danh sách dự án loại trừ.
- Chạy bù, khoảng ngày đã đọc, và báo rõ nguồn không tìm thấy: thiếu thì bot im lặng bỏ sót.
- Đo trước và sau (208): đây là phần "cải thiện liên tục" user yêu cầu.
- Biên giữa lõi đọc và app: skill của member cần nó.

## Checklist nghiệm thu MVP

- [ ] Số đếm M0a của WSL và Windows đã ghi; output không có đường dẫn, lệnh hay prompt.
- [ ] Bộ mẫu bí mật giả: 0 giá trị lọt vào tín hiệu, DB, log, nội dung gửi AI.
- [ ] Dự án trong danh sách loại trừ không có tín hiệu nào được gửi.
- [ ] Tắt máy qua đêm, tắt distro, deploy giữa chừng: chạy lại không mất, không trùng.
- [ ] Khôi phục app trên máy mới: nguồn cũ báo "không tìm thấy trên máy này, nhập lại đường dẫn"; nhập đường dẫn mới thì quét được; lịch sử cũ còn nguyên, số đo không trộn.
- [ ] Đường dẫn sai hệ điều hành, đường UNC tới máy khác: bị từ chối.
- [ ] Đổi AI của app thì bot dùng AI mới; AI chưa cấu hình thì báo, không gọi nơi khác.
- [ ] Mỗi đề xuất có bằng chứng, diff, nơi đặt; app không tự ghi file cấu hình nào.
- [ ] Không gọi AI thật trong test.
- [ ] User đã báo kết quả G2–G5 ở hai cổng dùng thật.
- [ ] Có hướng dẫn tool; context map và từ vựng đã cập nhật.

## ADR cần viết (không viết ở đây)

| Số dự kiến | Nội dung | Khi nào |
|---|---|---|
| 0080 | Nguồn transcript: định dạng nội bộ, dòng lạ, đường lùi sang hook; bổ sung ở 204 và 205: giới hạn đường dẫn theo hệ điều hành, đọc WSL, danh tính nguồn khi chuyển máy | 200 |
| 0081 | Hợp đồng tín hiệu đã che, có phiên bản; che ở đâu, lưu gì và không lưu gì; biên của lõi đọc | 201 |
| 0082 | Hai vai AI do code điều phối, gói kiến thức có phiên bản, dùng AI đang cấu hình của app (ngoại lệ so với ADR-0052; không khoá nơi nhận) | 203 |
| 0083 | Quét và phân tích nền: chạy bù, trần số lần gọi, nhường việc dịch (nối tiếp ADR-0073) | 205, 206 |

## Câu hỏi mở theo story (cho analyst)

- 200: đã trả lời (ADR-0080): lõi đọc là context riêng `session-reading` trong tool; chuyên gia harness từ 202 là `coaching`.
- 201: đã trả lời (spec 201, ADR-0081): test, lint, build đỏ, tìm không thấy và dò file là bình thường; prompt giống nhau từ 0,8 (tạm); lỗi shell theo danh sách cho phép, prompt quét mẫu rồi cắt.
- 202: ai kiểm lại gói kiến thức khi Claude Code ra bản mới, bao lâu một lần.
- 203: gói kiến thức dài, mà prompt hệ thống đang truyền qua tham số dòng lệnh của Claude CLI, thì gửi bằng cách nào.
- 204: nhận ra "đã sang máy khác" bằng cách nào, để đường dẫn trùng tên trên hai máy không bị coi là một nguồn; có chỉ cho sửa đường dẫn ở máy server không.
- 205: giữ tín hiệu bao lâu; câu đánh dấu "hook chạy hộ" khai ở đâu khi app tự quét (lệnh dùng file `.session-coach/hook-runs.json`).
- 206: trần 6 lần mỗi ngày có đủ không, theo số token đo ở 203.
- 209: đề xuất đã bỏ qua ở máy cũ có nên im luôn ở nguồn mới không.

## Còn chờ user

1. **Dự án nào không được phân tích?** Cần trước khi chạy 203, không chặn M0a.
2. Đồng ý chuyển phép thử caching của 139 sang Session Coach không?
3. Còn là đề xuất: ngưỡng G1–G5, trần 6 lần gọi mỗi ngày, chỉ sửa đường dẫn ở máy server.

## Thay đổi cần làm ở docs đang có (GATE 4)

Đã làm 2026-12-26, trừ hàng 139 (chờ user) và ADR-0074 (xử lý khi merge). Nhánh Mac mini cũng sửa `docs/product/roadmap.md`, nên ai merge sau phải rebase.

| File | Chỗ | Đổi thành |
|---|---|---|
| `docs/product/roadmap.md` | Danh sách tool ở mục "Sau MVP", cạnh dòng slack-catchup | Thêm dòng Session Coach: story 200–210, tách `b` và `f`, link lộ trình này, hai điểm dừng |
| `docs/product/roadmap.md` | Dòng "Tool prompt-coach … 036–047" ở cùng danh sách | Thêm "tạm dừng (user, 2026-12-26)"; bỏ ý "M0 làm song song được ngay" |
| `docs/product/roadmap.md` | Hàng "036–047" trong bảng story | Ghi "tạm dừng", giữ số, không dùng lại |
| `docs/product/roadmap.md` | Tiêu đề và đoạn Đợt 4 ("gộp vào Prompt Coach", "Không mở tool riêng", "Tự động thu … vẫn ngoài phạm vi") | Đợt 4 là Session Coach. App đọc transcript của admin tại chỗ là trong phạm vi; gửi mọi prompt lên server vẫn ngoài phạm vi |
| `docs/product/roadmap.md` | Hàng 139 | Chỉ khi user đồng ý: thu hẹp và đổi nơi thử theo mục "Prompt caching" ở trên |
| `docs/product/tools/prompt-coach/roadmap.md` | Trạng thái và Nhật ký | "Tạm dừng", lý do, link sang Session Coach; phần dùng lại được là rubric và danh mục loại sai |
| `docs/product/tools/prompt-coach/vision.md` | Trạng thái và Nhật ký | "Tạm dừng"; ghi các dòng bị thay theo bảng "Quyết định cũ phải thay" trong vision Session Coach |
| `docs/product/tools/prompt-coach/README.md` | Dòng Trạng thái | "Chưa có code, tạm dừng", link sang Session Coach |
| `docs/product/README.md` | Bảng Tool | Thêm hàng `session-coach` (cần tạo README của tool); hàng `prompt-coach` ghi "Chưa có code, tạm dừng" |
| `CLAUDE.md` | Danh sách tool | Thêm một dòng `session-coach` trỏ tới hướng dẫn tool. Không ghi trạng thái, theo luật của file |
| ADR-0074 trên hai nhánh | Trùng số | Ngoài tool này: đổi số một bên khi merge |
