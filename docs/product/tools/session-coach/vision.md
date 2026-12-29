# Vision: Session Coach (tool trong Bridge Tools)

- Trạng thái: **approved** (user, 2026-12-27: "Duyệt, mở phiên code"). Bản trước đó (GATE 2 và 3, 2026-12-26) nằm ở commit `95a09746`; phần nào của nó còn hiệu lực ghi ở mục 12
- Ngày: 2026-12-26, viết lại 2026-12-27
- Loại: tool mới trong app "Bridge Tools" (ADR-0017, ADR-0028), slug `session-coach`. Lộ trình: [roadmap.md](roadmap.md)

**Một câu:** một AI chạy nền tự đọc các session Claude Code của admin, tìm chỗ quy trình bị nghẽn từ lúc nhận task tới lúc tạo PR, rồi đề xuất cách sửa cụ thể. Admin chỉ xem và duyệt, hoặc chỉ một session để AI soi kỹ.

Đo thời gian là phương tiện bên trong tool. Admin không phải tự chạy script đo, không phải đọc bảng số.

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-26 | Trọng tâm là **harness engineering** (cách làm việc quanh Claude Code), không phải dạy viết prompt | user |
| 2026-12-26 | Bot **tự chạy nền** trên session Claude Code của user, tìm chỗ vướng rồi đề xuất | user |
| 2026-12-26 | Người dùng **tự nhập đường dẫn** nguồn transcript; bao được Windows và WSL, tương lai cả Mac | user |
| 2026-12-26 | GATE 1: Claude Code chạy ở **cả cmd và WSL**; ưu tiên WSL trước cũng được | user |
| 2026-12-26 | GATE 1: muốn "có 1 chuyên gia là bot AI tự phân tích thói quen và đưa ra giải pháp và giúp tôi cải thiện liên tục". **Tự chạy và liên tục là giá trị cốt lõi** | user |
| 2026-12-26 | GATE 1: dùng **AI của app Bridge Tools**, không mở đường riêng ("vì cùng bản") | user |
| 2026-12-26 | GATE 1: bản đầu **chỉ admin**; member dùng **skill cục bộ** ở bước sau | user |
| 2026-12-26 | GATE 1: **tạm dừng Prompt Coach 036–047** | user |
| 2026-12-26 | Dữ liệu lớn nên bot phải có kiến thức về harness, tận dụng cache, batches, workflow, agents (mục 12.9) | user |
| 2026-12-26 | GATE 2: phương án B với 2 vai AI (chuyên gia, phản biện) do code điều phối, không tool | user |
| 2026-12-26 | GATE 2: **không cần lựa chọn AI riêng, không cần tự dừng khi nơi nhận đổi** | user |
| 2026-12-26 | GATE 2: tên **Session Coach** (`session-coach`) | user |
| 2026-12-26 | App đọc theo đường dẫn trên chính máy chạy app; chuyển sang Mac mini thì admin nhập lại đường dẫn | user |
| 2026-12-27 | Đếm hook, quyền, sai tham số từ sớm (vòng sửa bộ lọc 1) | user chọn "Mở phiên sửa" |
| 2026-12-27 | **Đổi hướng:** phân tích toàn diện quy trình ("đo lệnh chạy lâu mau", "flow call agent thế nào, khi nhận task cho tới tạo pr thì đang làm gì có điểm nghẽn gì không") thay vì "phân tích trùng lặp prompt đơn thuần" | user |
| 2026-12-27 | User chọn được một session để **AI của tool** soi kỹ | user |
| 2026-12-27 | Xác nhận mục tiêu: AI chạy nền tự đọc, tự tìm điểm nghẽn, tự đề xuất; user chỉ duyệt ("Đúng đó"). Không được lệch thành việc đo cho có số | user |
| 2026-12-27 | "ngoài đo thời gian ra tôi nghĩ nó nên làm được nhiều hơn"; đồng ý năm loại phát hiện thêm và thứ tự ở mục 4 | user ("Đồng ý") |
| 2026-12-27 | **Duyệt kế hoạch này**, gồm hai điểm dưới đây | user ("Duyệt, mở phiên code") |
| 2026-12-27 | **AI đọc tới đâu:** đoạn ngắn đã che của câu user gõ, câu Claude trả lời và lời giao việc cho agent. Không bao giờ gửi code, output lệnh, tên dự án. User xem nội dung trước lần gửi đầu (mục 5b). Mở lại GATE 2, nơi AI chỉ thấy tín hiệu đã lọc | user |
| 2026-12-27 | **AI của app đổi nơi nhận thì hỏi lại một lần.** Thay quyết định GATE 2 "không cần tự dừng", vì giờ gửi nhiều chữ hơn | user |

### Đi kèm trong bản đã duyệt

| Điểm | Đổi gì so với bản 2026-12-26 |
|---|---|
| Danh sách dự án **cho phép** AI đọc, mặc định trống, thay danh sách loại trừ | Bản cũ: đọc hết, trừ dự án bị loại |
| Bỏ bước chấm tay 20 mẫu và mốc G1 cũ; điểm dừng 1 mới là user đọc phát hiện thật (mục 12.6) | Điểm dừng 1 và 2 cũ gộp làm một |
| Các ngưỡng ở mục 3, trần số lần gọi AI: vẫn là số tạm, chỉnh sau điểm dừng 1 | Ngưỡng G1–G5 cũ |

## 1. Vấn đề

**Lời user:** "Flow call agent thế nào, khi nhận task cho tới tạo pr thì đang làm gì có điểm nghẽn gì không", và muốn bot tự tìm rồi đề xuất, không chỉ đếm prompt lặp.

- **Của ai:** user (admin), dùng Claude Code hằng ngày.
- **Đau ở đâu:** thời gian và công sức mất rải rác trong quy trình: chờ lệnh, chờ agent, sửa rồi chạy lại, nhắc Claude cùng một điều. Mỗi chỗ nhìn riêng thì nhỏ, và không ai ngồi đọc lại transcript để thấy nó lặp.
- **Mất bao nhiêu:** chưa biết. Tool phải trả lời kèm bằng chứng, không đoán trước.

**Bài học từ lần chạy thật đầu tiên (2026-12-27):** kết luận đầu tiên về chỗ vướng đã **sai**. Phần lớn "lệnh bị hook chặn" thật ra là hook chạy lệnh hộ Claude rồi trả kết quả bằng cách từ chối lệnh gốc. Vì vậy kế hoạch này coi việc **đọc nhầm tín hiệu là chuyện sẽ xảy ra**, và mọi phát hiện phải qua kiểm tra ở mục 4b trước khi hiện.

## 2. Người dùng

- **Bản đầu:** admin, với session nằm trên chính máy chạy app (Windows kèm WSL, hoặc Mac).
- **Member:** chưa có bằng chứng là member dùng Claude Code hay muốn tool này. Hỏi trước khi làm bước dành cho member (mục 7).

## 3. Mục tiêu và cách đo

Ngưỡng là đề xuất, chỉnh sau điểm dừng 1. Tên MT1–MT6 để không lẫn với `G1` mà lệnh `session-scan` đang in.

| # | Mục tiêu | Đo bằng gì |
|---|---|---|
| MT1 | **Phát hiện đúng:** không quá một phần ba bị user bấm "sai" | User chọn đúng / sai / đã biết trên từng phát hiện |
| MT2 | **Đáng sửa:** ba lượt soi đầu có ít nhất 2 phát hiện user muốn sửa, trong đó ít nhất 1 đã sửa thật | User chọn sẽ sửa / đã sửa / bỏ qua kèm lý do |
| MT3 | **Tự chạy:** không ai gọi lệnh mà session mới vẫn được xem; tuần nào không có gì đáng nói thì tool nói đúng như vậy | Ngày có session so với ngày đã quét. **Không** đặt chỉ tiêu số phát hiện, vì chỉ tiêu đó ép AI bịa |
| MT4 | **Giảm thật sau khi sửa:** số đo gắn với phát hiện đó giảm ít nhất một phần ba | Code đếm lại, cùng nguồn, trên ít nhất 10 session so được. Ít hơn thì hiện số thô, không kết luận |
| MT5 | **Ít công:** dưới 5 phút mỗi tuần, tối đa 3 phát hiện mới mỗi tuần | User tự ước vài lần đầu; code giữ trần |
| MT6 | **Không lộ:** 0 bí mật giả lọt vào hồ sơ, DB, log; 0 hồ sơ của dự án chưa được cho phép | Bộ bí mật giả trong test; test cho danh sách cho phép; user xem hồ sơ trước lần gửi đầu |

Thời gian từ nhận task tới PR **không** phải mục tiêu: task khó dễ khác nhau nên số này lên xuống vì nhiều lý do. Tool chỉ hiện nó làm bối cảnh.

## 4. Phạm vi

| Hạng mục | Bản đầu (MVP) | Giai đoạn 2 | Về sau, khó hơn | Ngoài phạm vi |
|---|---|---|---|---|
| **Loại phát hiện** | (1) Điểm nghẽn: chặng nào lâu, chờ lệnh, gọi và chờ agent, vòng đỏ rồi sửa rồi chạy lại. (2) Chỗ user phải sửa lời Claude, hoặc nhắc cùng một điều qua nhiều session | (3) Dùng agent kém: giao việc quá nhỏ, hai bên đọc lại cùng thứ, session chính làm lại kết quả. (4) Luật, skill, hook bị bỏ qua hoặc không bao giờ dùng | (5) Task bị hiểu sai từ đầu vì thiếu thông tin. (6) Lỗi chỉ lộ ở review hay CI. Nguyên nhân là suy ra, và log thiếu phần diễn ra ngoài session | Chấm điểm, xếp hạng người; can thiệp lúc session đang chạy |
| **Đầu vào phụ** | Lỗi shell lặp, lệnh bị từ chối, prompt giống nhau (200, 201): làm dấu chỉ chỗ cho AI xem, **không tự thành phát hiện** | | | |
| **Dạng cách sửa** | Dòng cho `CLAUDE.md`, skill, sửa lời giao việc cho agent, biến môi trường, đổi cách chạy lệnh, đổi thói quen của user | Hook và quyền, luôn duyệt từng cái; gỡ bớt cấu hình thừa | | Nới quyền rộng; tool tự ghi file |
| **Áp dụng** | User tự chép và tự sửa | Lệnh áp dụng do user gọi | | Server ghi thẳng vào repo hay thư mục cấu hình |
| **Người dùng** | Admin | Member, bằng skill cục bộ | | Admin xem session của member |
| **Nguồn** | Transcript trên máy chạy app: WSL, Windows, Mac | Bộ thu trên máy khác | | Session cloud; ổ mạng |
| **Nhịp** | Chạy nền khi máy bật, bù lượt lỡ; nút soi một session đã chọn | Lịch tuỳ chỉnh | | |

**Điểm khác với thứ tự user đã đồng ý:** trong loại (1), **"chờ user" chỉ hiện làm bối cảnh, chưa thành phát hiện** ở bản đầu. Transcript không phân biệt được user đang nghĩ, đi ăn, hay không biết Claude đã xong. Lúc chờ duyệt quyền cũng nằm lẫn trong thời gian chạy lệnh. Kết luận trên số đó sẽ sai nhiều. Muốn tách được chờ duyệt quyền thì phải bật OpenTelemetry của Claude Code, vốn ghi riêng khoảng này [S12]; để sau khi thấy cần.

### 4a. Hai tầng

| | Tầng 1: code, không AI | Tầng 2: AI soi một session |
|---|---|---|
| Xem gì | **Mọi** session trong nguồn | **Một** session, do user chọn hoặc tool gợi ý |
| Làm gì | Dựng dòng thời gian, chia chặng, đo lệnh và agent, tìm câu có vẻ là lời sửa; tính mức thường gặp | Đọc dòng thời gian và trích đoạn đã che, kèm các câu có vẻ là lời nhắc ở session khác, tìm nguyên nhân, đề xuất cách sửa |
| Trả ra | Số, nhãn, danh sách session đáng soi kèm lý do | Tối đa 3 phát hiện, hoặc "không có gì đáng sửa" |
| Gửi ra ngoài máy | Không gì cả | Hồ sơ đã che của session đó, chỉ dự án được phép |

Một session chậm có thể do ngẫu nhiên. Vì vậy phát hiện của tầng 2 luôn được đem so với số của tầng 1 trên các session khác trước khi gọi là thói quen.

### 4b. Kiểm một phát hiện trước khi hiện

1. **Nhãn "chưa rõ" là một kết quả hợp lệ.** Code không đoán. Các chỗ biết là dễ nhầm có luật riêng: hook chạy hộ, lệnh chạy nền (thời gian gọi không phải thời gian chạy), chờ duyệt quyền nằm trong thời gian lệnh, session bỏ đó qua đêm. Phát hiện dựa chủ yếu vào phần "chưa rõ" thì bị loại.
2. **AI phải dẫn mã đoạn** trong hồ sơ (`d12`, `d15`). Code kiểm mã có thật và dựng lại bằng chứng. **Mọi con số hiện cho user do code tính**, không lấy số AI viết.
3. **Vai phản biện** nhận cùng các đoạn đó và tìm cách giải thích khác. Vai này chỉ được giữ, hạ mức hoặc bỏ, không được thêm.
4. **So với tầng 1.** Code thấy cùng kiểu ở từ 3 session thì ghi "lặp lại". Không thì ghi "mới thấy ở session này" và không đề xuất thay đổi cấu hình lâu dài.
5. **Tách "thấy" và "suy ra".** Mỗi phát hiện ghi rõ phần nào là số đo, phần nào là nhận định của AI, và cách giải thích khác nếu có.
6. **User bấm "sai"** thì phát hiện đó thành ca kiểm cho bộ luật và lời nhắc của AI.

### 4c. Một phát hiện trông thế nào

> **VÍ DỤ, số liệu bịa để minh hoạ. Không phải kết quả thật.**
>
> **Chạy lại cả bộ test sau mỗi lần sửa một file** · lặp lại · chắc: khá
>
> **Thấy:** trong session này, `pnpm test` chạy 6 lần, mỗi lần khoảng 4 phút, chiếm 24 trong 61 phút tới lúc tạo PR. Năm lần đỏ liên tiếp trước khi xanh. 8 trong 14 session có PR gần đây cũng có từ 4 lần trở lên. *(xem 6 đoạn)*
>
> **Suy ra:** Claude không biết có cách chạy riêng một file nên mỗi lần sửa nhỏ đều chờ cả bộ. **Cũng có thể:** thay đổi chạm nhiều nơi nên cần chạy hết.
>
> **Cách sửa:** thêm vào `CLAUDE.md` của repo *(nút chép)*:
> `Khi đang sửa, chạy pnpm test <file>. Chạy cả bộ một lần trước khi tạo PR.`
>
> **Sẽ kiểm lại bằng:** số phút chờ `pnpm test` mỗi session có PR.
>
> [Đúng, sẽ sửa] [Đúng, bỏ qua] [Đã biết] [Sai]

Loại "phải nhắc lại" có cùng khung, bằng chứng là các câu user đã gõ (đã che) ở những session khác nhau.

## 5. Ràng buộc

**Kỹ thuật**
- Định dạng dòng transcript là **nội bộ, đổi giữa các phiên bản**; tài liệu chính thức cảnh báo script tự đọc có thể vỡ ở bất kỳ bản nào [S1]. Phải nhận ra dòng lạ và báo "không đọc được", không im lặng cho số 0.
- Mặc định Claude Code xoá transcript sau **30 ngày** (`cleanupPeriodDays`, tối thiểu 1) [S2]. Muốn so trước/sau lâu hơn thì phải giữ số đếm riêng.
- Vị trí mặc định là `~/.claude/projects/<project>/<session>.jsonl`, đổi được bằng `CLAUDE_CONFIG_DIR` [S1]. Trên Windows `~/.claude` là `%USERPROFILE%\.claude` [S3]. Claude trong WSL cài và chạy trong distro [S4], nên transcript nằm ở home của distro. User chạy cả hai (GATE 1), nên có **ít nhất hai nguồn** ngay từ bản đầu.
- App chỉ chạy khi máy bật và đã đăng nhập (`docs/operations/README.md`). "Ban đêm" có thể không bao giờ tới, nên cần chạy bù.

**Chuyển sang Mac mini**
- Nhánh `claude/clever-johnson-gjotg9` (chưa merge) có mục "Chuyển sang Mac mini (user, 2026-12-24)" trong roadmap chung; story 179–183 đã đánh dấu xong. Vì vậy Mac thuộc **bản đầu**, không phải tương lai xa.
- App được khôi phục sang máy mới kèm DB, nên đường dẫn cũ đi theo nhưng không còn đúng. Nguồn cũ phải báo rõ **"không tìm thấy trên máy này, nhập lại đường dẫn"**: không báo lỗi chung, không coi là "không có session mới".
- Đường dẫn nhập lại là **nguồn mới**. Đề xuất, quyết định và số đo cũ giữ nguyên theo nguồn cũ. Không so trước/sau lẫn giữa hai máy hay hai môi trường.
- **Giới hạn đã biết:** session nằm ở máy khác với app thì không đọc được. Nếu app ở Mac mà vẫn chạy Claude Code trên cmd/WSL của máy Windows thì các session đó bị bỏ ngoài.
- Trên Mac chưa có thông báo của hệ điều hành (nhánh đó ghi "chưa có story"), nên báo phát hiện mới bằng dấu trong app.

**Kỹ thuật (tiếp)**
- Trên Windows, lệnh có thể đi qua Bash (Git Bash) hoặc PowerShell [S5]. Chỉ đếm tool Bash là sót.

**Cấu hình Claude Code (ảnh hưởng nội dung đề xuất)**
- `env` trong settings áp cho mọi process con, giá trị được chép nguyên văn: `~` và `$HOME` **không** được mở rộng [S6]. Vì vậy `PATH` kiểu `$PATH:...` không đặt ở đây được.
- `settings.local.json` chỉ áp cho mình, trong một dự án [S6]. Biến cần ở mọi dự án phải vào `~/.claude/settings.json`. Một số biến (vd. `CLAUDE_CONFIG_DIR`, `HOME`, `TEMP`) đặt ở mức dự án thì bị bỏ qua [S7].
- `export` ở một lệnh không còn ở lệnh sau [S5]. Lỗi "thiếu biến" có thể do việc này; cách sửa có thể là `CLAUDE_ENV_FILE` hoặc hook SessionStart, không phải `env`.
- Custom command **đã gộp vào skill**; file trong thư mục `commands` cũ vẫn chạy [S8]. Lời nhắc hay quy trình lặp lại nên thành skill hoặc dòng `CLAUDE.md`.
- `env` là chữ thường không mã hoá [S7]. Biến là bí mật thì chỉ nêu tên biến và cách nạp, không bao giờ kèm giá trị.

**Dữ liệu**
- Transcript lưu dạng rõ; lệnh in ra bí mật hoặc đọc `.env` thì giá trị nằm trong file [S2]. Che trước khi dữ liệu rời bước lọc.
- Transcript chứa nội dung web, issue, tài liệu: là **dữ liệu không tin cậy**. Kẻ xấu có thể chèn chữ để AI đề xuất nới quyền hoặc thêm hook.
- Trích đoạn đã che được gửi tới AI của app (GATE 1). Gửi gì và khi nào: mục 5b.

**Đường đi của AI** (GATE 1: dùng AI của app)

App có hai provider sau cùng một port (ADR-0039). Admin chọn bằng công tắc "Cách gọi model khi dịch" (ADR-0042); mặc định là Claude CLI. Hai lựa chọn đưa trích đoạn tới hai nơi khác nhau:

| | `claude-cli` | API qua gateway (`anthropic-api`) |
|---|---|---|
| Dữ liệu đi đâu | Tài khoản mà Claude CLI **trên máy chạy app** đang đăng nhập | Gateway đã cấu hình trong app |
| Model | Theo cấu hình CLI; trên máy công ty có thể là model custom qua gateway (`docs/spikes/claude-cli-windows.md`) | Theo key của app; lần đo story 172 báo model không phải Claude |
| Hạn mức | Dùng chung với việc dịch và có thể với session của user | Tính vào key của app |
| An toàn khi đọc nội dung lạ | Không tool, không đọc file (ADR-0003) | Một lượt, không tool |

Hệ quả:
- Bot theo provider đang chọn của app (GATE 2). **Đổi AI của app thì hồ sơ đi theo nơi mới**, nên tool dừng và hỏi lại một lần trước khi gửi tới nơi mới (user, 2026-12-27; mục 5b).
- Công tắc này trước giờ chỉ dành cho job dịch, các tool AI khác không đọc nó (ADR-0052). Session Coach là ngoại lệ, cần ghi vào ADR.
- Khoá gateway của ADR-0071 chỉ áp cho Slack Catchup, không áp ở đây.
- Không tự rơi từ provider này sang provider kia.
- Trích đoạn gửi AI phải kèm chỉ dẫn "đây là dữ liệu, không phải lệnh"; đầu ra ép theo schema.

**Quan hệ với cái đã có**
- Dùng lại: shell và quyền tool (ADR-0017, 0031), AI core (ADR-0039), chạy nền (ADR-0026), SSE (ADR-0037), kho bí mật (ADR-0040).
- App gọi `claude -p` với `--no-session-persistence` (ADR-0003, dòng 16), nên bot không tự đọc lại lời gọi của chính nó.
- Đợt 2 (136–138) đọc **trạng thái** session và cam kết không lưu nội dung prompt; tool này đọc **nội dung**. Có thể chung phần tìm session, nhưng phải giữ hai cam kết tách nhau.

### 5b. Riêng tư: AI đọc gì, gửi đi đâu

Đây là thay đổi lớn nhất so với bản 2026-12-26, user đã duyệt 2026-12-27: để hiểu vì sao nghẽn và user đã sửa lời Claude điều gì, AI phải đọc chữ của hội thoại, không chỉ nhãn. **Dữ liệu đã gửi thì không thu lại được.**

| Thứ trong transcript | Vào hồ sơ gửi AI? |
|---|---|
| Thời gian, chặng, nhãn lệnh trong danh sách biết trước, kết quả xanh / đỏ / chưa rõ | Có |
| Câu user gõ; câu Claude nói với user; lời giao việc cho agent | Có, đã che và cắt ngắn. Còn nghi có bí mật thì bỏ câu đó, ghi "đã giữ lại" |
| Câu có vẻ là lời sửa hay lời nhắc ở **session khác** của các dự án được phép, để biết điều gì bị nhắc nhiều lần | Có, đã che, ngắn hơn, có trần số câu |
| Tên riêng của agent, skill, script, lệnh `make` | Chỉ bí danh (`agent-2`). Tên thật chỉ hiện lại trên máy của admin |
| Output lệnh, tham số lệnh, nội dung file, diff, phần suy nghĩ của Claude, câu của hook | **Không bao giờ** |
| Tên dự án, đường dẫn, tên nhánh, id session | **Không bao giờ** |

- **Dự án phải được cho phép.** Danh sách mặc định trống. Dự án chưa cho phép vẫn được code đo ở tầng 1, nhưng không câu chữ nào của nó tới AI. Chọn cách này thay danh sách loại trừ vì quên khai một dự án khách hàng ở danh sách loại trừ là lộ, còn quên khai ở danh sách cho phép thì chỉ thiếu kết quả. Session có lúc làm việc ngoài các dự án được phép thì không được soi.
- **Che theo mẫu không kín tuyệt đối** (ADR-0081 mục 4), và càng nhiều chữ thì càng nhiều cơ hội lọt: tên người, tên khách hàng, mật khẩu là từ thường. Bù lại bằng ba lớp: danh sách từ riêng cần che, khai trên máy; cắt ngắn; và **user xem đúng nội dung sắp gửi** trước lần gửi đầu của mỗi dự án.
- **Gửi tới đâu:** AI đang cấu hình của app (bảng "Đường đi của AI" ở mục 5). Nếu app dùng Claude CLI cùng tài khoản với Claude Code thì nội dung không tới nơi mới; nếu app dùng gateway thì có thể là nơi mới đối với một số dự án. Màn hình nói rõ nơi nhận trước khi gửi. AI của app đổi thì dừng và hỏi lại một lần (user, 2026-12-27).
- **Nội dung transcript là dữ liệu không tin cậy.** Câu user dán hay câu Claude viết có thể chứa lệnh lấy từ web, issue. Vì vậy: AI không có tool; hồ sơ được nói rõ là dữ liệu; đầu ra theo schema, dạng cách sửa nằm trong danh sách ở mục 4; phát hiện nói rõ dựa trên câu của ai; cách sửa có link hoặc lệnh tải về rồi chạy thì bị loại.
- **Lưu gì:** số và nhãn của dòng thời gian, phát hiện, các trích đoạn đã che mà phát hiện dẫn tới. Không lưu hồ sơ đầy đủ, không lưu bản sao transcript. Mỗi lần gửi có một dòng ghi lúc nào, dự án nào, nơi nhận, bao nhiêu ký tự.
- **Chỉ dùng một chiều:** không gửi gì về member hay ra ngoài app.

### Quyết định cũ phải thay nếu làm tool này

| Chỗ | Đang ghi | Đổi thành |
|---|---|---|
| Vision Prompt Coach mục 4, dòng "Nguồn prompt" | "Tự động thu mọi prompt" ngoài phạm vi | Vẫn cấm **gửi mọi prompt lên server**. Cho phép đọc transcript tại chỗ, trên máy của chính người đó |
| Vision Prompt Coach mục 4, dòng "Đơn vị phân tích" | "Phân tích toàn bộ lịch sử / chi phí token" ngoài phạm vi | Phân tích lịch sử thuộc Session Coach; chi phí token vẫn ngoài |
| Vision Prompt Coach mục 11.1, tín hiệu S4 | Tự động từ transcript ngoài MVP | Chuyển sang Session Coach, dùng để tìm điểm nghẽn và lời nhắc lặp, không dùng để chấm người |
| Roadmap Prompt Coach, story 037 | Không tự parse JSONL vì định dạng không có tài liệu | Chấp nhận rủi ro có kiểm soát ở Session Coach |
| `docs/product/roadmap.md`, Đợt 4 | "Không mở tool riêng", "Tự động thu toàn bộ nội dung session vẫn ngoài phạm vi" | Mở tool riêng; 036–047 tạm dừng (GATE 1) |

Lý do từ chối trước đây (thu toàn bộ, lộ bí mật, cảm giác bị giám sát) vẫn đúng với member. Với admin đọc file của mình trên máy của mình thì phần lớn không còn áp dụng.

## 6. Nguồn dữ liệu: đường dẫn và lựa chọn khác

**Đường dẫn theo môi trường** (user đã chọn cách nhập tay)

| Môi trường | Dạng đường dẫn | Lưu ý |
|---|---|---|
| Windows | `C:\Users\<tên>\.claude\projects` | Trường hợp dễ nhất |
| WSL cùng máy | `\\wsl.localhost\<distro>\home\<tên>\.claude\projects` | Đọc qua ranh giới hai hệ file nên chậm; có thể đánh thức distro đang tắt [W1]. Chạy từ Task Scheduler: chưa kiểm |
| Mac | `/Users/<tên>/.claude/projects` | Thuộc bản đầu. App chạy nền trên Mac có đọc được thư mục này không: chưa kiểm |

Nếu đặt `CLAUDE_CONFIG_DIR` thì dùng thư mục `projects` bên trong nơi đó. Dạng đường dẫn hợp lệ được kiểm **theo hệ điều hành của máy chạy app**: máy Mac từ chối đường dẫn Windows và WSL, và ngược lại.

**Nguồn khác có tài liệu chính thức:** hook `PostToolUseFailure` nhận tên tool, lệnh, lỗi và cờ bị ngắt [S9]. Bền hơn đọc transcript, và chạy giống nhau trên Windows, WSL, Mac. Nhược điểm: chỉ thấy từ lúc cài, phải cài trên từng môi trường, không có lịch sử. **Khuyến nghị:** đọc transcript vì có ngay 30 ngày dữ liệu; giữ hook làm đường lùi nếu định dạng hay vỡ. OpenTelemetry của Claude Code [S12] có sẵn thời gian lệnh và tách riêng lúc chờ duyệt quyền, có tài liệu; nhưng phải bật ở từng môi trường, cần nơi nhận dữ liệu, phần tách chờ quyền còn beta, và không có lịch sử. Xét khi cần kết luận về chờ duyệt quyền.

**Quan sát cấu trúc** (một phiên cloud bản 2.1.358, chỉ xem tên trường; bản CLI trên máy user có thể khác):
- Kết quả tool nằm ở dòng `user`, khối `tool_result`, có `is_error`; nối với khối `tool_use` của dòng `assistant` để lấy lệnh.
- Lệnh shell lỗi: nội dung bắt đầu bằng `Exit code N`, và `toolUseResult` là **chuỗi** thay vì object.
- Có `cwd`, `gitBranch`, `version`, `sessionId`, `isSidechain`, `isMeta`, `permissionDecision`, `interruptedByCancel`. Subagent nằm ở file riêng trong thư mục `subagents`.
- Dòng `user` phần lớn là kết quả tool, không phải prompt người gõ. Đếm prompt lặp mà không tách sẽ sai.
- Chưa thấy ca bị từ chối quyền, nên chưa biết dấu hiệu.

## 7. Member có dùng được không

**Trả lời ngắn: không, nếu bằng cách nhập đường dẫn trên web. Có, nếu phần đọc transcript chạy trên máy của member.** Khuyến nghị MVP chỉ cho admin, nhưng tách bộ thu khỏi server ngay từ đầu.

### Vì sao nhập đường dẫn không dùng được cho member
App chạy trên máy của admin (hiện là laptop Windows, sắp là Mac mini), nên đường dẫn được mở **trên máy đó**. Member nhập `C:\Users\<member>\...` hay `\\wsl.localhost\...` thì app tìm trên máy admin: không thấy, hoặc thấy nhầm dữ liệu của admin.

### Rủi ro nếu vẫn cho member nhập
- **Đọc file trên laptop admin:** app chạy bằng user Windows của admin. Đường dẫn tuỳ ý thành cửa đọc transcript và file khác của admin; chỉ thông báo "có / không có" cũng đã lộ cấu trúc thư mục.
- **Lộ thông tin xác thực Windows:** mở đường UNC tới máy lạ có thể khiến Windows tự xác thực với máy đó qua NTLM. Microsoft có chính sách chặn NTLM đi ra và nêu nguy cơ relay, dò mật khẩu [W2]. Đây là suy ra từ hiểu biết chung; chưa tìm được trang Microsoft nói thẳng về ca này.

### Ai được nhập, giới hạn thế nào (đề xuất)
1. Chỉ admin, và **chỉ từ chính máy server**, như `/setup` (ADR-0038 mục 5). Lý do: cookie phiên đi dạng rõ trong LAN (ADR-0038, "Hệ quả"); ai lấy được phiên admin cũng không đổi được đường dẫn.
2. Trên Windows chỉ nhận ổ đĩa cục bộ và đúng hai host `wsl.localhost`, `wsl$`; trên Mac chỉ nhận đường dẫn tuyệt đối cục bộ. Từ chối mọi UNC khác **trước khi chạm hệ file**, vì chỉ kiểm "có tồn tại" cũng đủ gây xác thực.
3. Chỉ đọc file `.jsonl` bên trong thư mục đã khai; liên kết trỏ ra ngoài thì bỏ qua.
4. Không trả nội dung file thô ra web.

### So các cách cho member

| Cách | Ma sát | Bảo mật | Riêng tư: admin thấy gì | Đánh giá |
|---|---|---|---|---|
| (a) Chọn thư mục trên trình duyệt, tải lên | Thấp, không cài gì; phải làm tay mỗi lần, không chạy nền | Transcript thô có thể chứa bí mật, đi qua HTTP dạng rõ | **Toàn bộ** transcript về laptop admin | Không dùng dạng tải thô |
| (a2) Như (a) nhưng lọc và che **ngay trong trình duyệt**, chỉ gửi phần đã lọc | Như (a) | Tốt hơn nhiều; phần đã lọc vẫn đi HTTP | Chỉ dữ liệu đã lọc | Ứng viên nếu member không cài được gì |
| (b) Bộ thu trên máy member đẩy transcript thô lên API | Cài một lần, chạy nền được | Cần token API theo người (chưa có, là B1 trong roadmap Prompt Coach); token và transcript đi dạng rõ | **Toàn bộ** transcript | Không |
| (c) Bộ thu trên máy member, chỉ gửi dữ liệu đã lọc và che | Như (b) | Vẫn cần token; lộ thì hậu quả nhỏ hơn | Mẫu lỗi, số đếm, trích đoạn đã che | Bước sau, khi muốn gộp theo team |
| (d) Chia sẻ thư mục SMB | Cao: cấu hình chia sẻ, tài khoản, tường lửa từng máy | **Kém nhất:** mở transcript ra mạng, và buộc app mở UNC tới máy khác | **Toàn bộ** | Loại |
| (e) Skill/plugin chạy hoàn toàn cục bộ | Cài một lần; mặc định gọi tay | Tốt nhất: không gửi gì về server, không cần token | **Không thấy gì** | **Khuyến nghị cho member** |

- **Trình duyệt:** `showDirectoryPicker()` (File System Access API) chỉ có trong secure context [W3], nên member mở `http://<máy>:4317` không dùng được. `webkitdirectory` được các trình duyệt lớn trên desktop hỗ trợ [W4]; kết quả tìm kiếm không nhắc yêu cầu HTTPS nhưng **chưa đọc được trang gốc**. Phải thử trên HTTP, và thử cả thư mục `.claude` lẫn đường WSL.
- (a) còn vướng app: route ghi hiện chỉ nhận JSON (`apps/app/src/server/api-route.ts`). (a2) gửi JSON nên không vướng.
- **User đã chọn hướng này ở GATE 1:** bản đầu chỉ admin, member dùng (e) ở bước sau.
- (e) vẫn gửi trích đoạn tới AI mà Claude Code của member đang dùng, tức cùng nơi session đó đã đi qua. Bản cài Claude Code không bảo đảm máy có Node, nên phải kiểm trước khi chọn cách đóng gói bộ thu.
- (c), (b) và (a2) vẫn khiến admin có thể đọc DB trên máy mình. Phải nói thẳng với member, không hứa "admin không xem được".

**Khuyến nghị:** MVP cho admin → đưa cùng bộ lọc cho 1–2 member theo cách (e) → chỉ làm (c) khi có nhu cầu gộp theo team và member đồng ý.

### Phải đặt vào kiến trúc từ đầu
1. **Bộ thu tách khỏi server:** đọc transcript, chuẩn hoá, che bí mật; không cần DB, web hay đăng nhập. Chạy được một mình trên Windows, WSL, Mac.
2. **Hợp đồng là dữ liệu đã lọc và che, có phiên bản** (tín hiệu, dòng thời gian, hồ sơ session), không phải transcript. Các bước sau không bao giờ cần file gốc.
3. **Che bí mật nằm trong bộ thu**, trước khi dữ liệu rời máy nguồn.
4. Mỗi tín hiệu mang **chủ sở hữu, nguồn, môi trường** (Windows / WSL kèm distro / Mac) ngay từ dòng đầu tiên. Bản đầu chủ sở hữu luôn là admin.
5. Cách sửa là **chữ để chép kèm nơi đặt**, không giả định server ghi được file.
6. **Tên cấu hình đang có** (biến, skill, loại hook, MCP) lấy cùng chỗ với transcript. Chỉ tên, không giá trị.

## 8. Dữ kiện / Giả định / Cần kiểm chứng

### Dữ kiện
1. Các quyết định trong Nhật ký (lời user).
2. Lõi đọc của 200 chạy được trên WSL thật: 1,6 GiB, 637 file, 38 giây, không dòng hội thoại nào sai dạng (spec `docs/features/200-session-scan/spec.md`).
3. Tín hiệu thô dễ bị đọc nhầm: xem mục 1.
4. Transcript không ghi riêng lúc chờ duyệt quyền. OpenTelemetry của Claude Code (dạng trace, còn beta) thì ghi: `claude_code.tool` tính cả lúc chờ, `claude_code.tool.blocked_on_user` là riêng lúc chờ [S12].
5. Agent do Claude gọi mặc định **chạy nền** ở bản Claude Code hiện tại [S13], nên thời gian của lời gọi agent không phải thời gian agent làm việc; phải đọc file riêng của agent.
6. `/insights` có sẵn trong Claude Code đã phân tích session gần đây, nêu chỗ vướng như hiểu sai yêu cầu và gợi ý cách dùng [S10].
7. App chạy trên máy Windows của admin (ADR-0038); vị trí, thời hạn, tính nội bộ của transcript: [S1]–[S9].

### Giả định

| # | Giả định | Rủi ro | Cách kiểm |
|---|---|---|---|
| A1 | AI tìm ra điều đúng, user chưa biết, và sửa được | **Cao** | Điểm dừng 1, trước mọi giao diện |
| A2 | Dựng được dòng thời gian đáng tin từ transcript thật. Bản thử logic mới chạy trên session tự dựng | **Cao** | 211 in phần thời gian "chưa rõ"; user đối chiếu một session mình nhớ |
| A3 | Biết được session nào thuộc task nào và lúc nào tạo PR. Một task có thể trải nhiều session, một session có thể làm nhiều task | **Cao** | 211 ghép theo nhánh git, đếm bao nhiêu session ghép được. Không ghép được thì vẫn soi, chỉ không chia chặng |
| A4 | Che đủ tốt với nhiều chữ hơn | **Cao** | Bộ bí mật giả cho cả ba loại chữ; user xem hồ sơ trước lần gửi đầu |
| A5 | AI của app đủ giỏi cho việc này | **Cao** khi model không phải Claude | Điểm dừng 1 |
| A6 | Code nhận ra câu có vẻ là lời sửa, tiếng Việt lẫn Anh | Trung bình: sót thì AI chỉ thấy các câu trong session đang soi | Đếm câu AI xác nhận trên câu code đề cử |
| A7 | Sửa xong thì số giảm, và đo được | Trung bình | MT4. Loại "phải nhắc lại" khó đo hơn loại thời gian, vì phải nhờ AI nhận chủ đề |
| A8 | Tool làm được điều `/insights` chưa làm | Trung bình | User chạy `/insights` một lần trước điểm dừng 1, so hai kết quả |
| A9 | App chạy nền đọc được transcript trong WSL (từ Task Scheduler), và trên Mac | **Cao**, nhưng chỉ chặn phần chạy nền | Đo ở 205 |
| A10 | Member dùng Claude Code và muốn tool này | Thấp ở MVP | Hỏi 1–2 member |

### Cần kiểm chứng
- App đang chọn provider nào, và nơi đó có được phép nhận nội dung của từng dự án không. **Chỉ user trả lời được.**
- Một hồ sơ dài bao nhiêu, tốn bao nhiêu token: 203 đo.
- `CLAUDE_CONFIG_DIR`, `cleanupPeriodDays` trên máy user.
- `webkitdirectory` trên HTTP, hành vi UNC và NTLM (chỉ cần khi làm phần cho member).

## 9. Phản biện

1. **`/insights` trùng một phần, và user chưa thử.** Nó đã nêu "hiểu sai yêu cầu", tức gần với loại (2) của bản đầu. `/doctor`, `/fewer-permission-prompts` [S11] và vài plugin [W5] lo phần cấu hình và quyền. Phần Session Coach thêm được: tự chạy nền, chia thời gian theo chặng tới PR, xem cách gọi agent, bằng chứng mở lại được, kiểm lại sau khi sửa. Nếu `/insights` đã đủ hay cho loại (2) thì nên thu hẹp bản đầu còn loại (1).
2. **"Từ nhận task tới PR" có thể không dựng được cho nhiều session** (A3). Đây là chỗ dễ hứa quá. Bản đầu phải có ích cả khi không chia được chặng.
3. **Chậm chưa chắc là nghẽn.** Task khó thì lâu. Tool chỉ nên nói về phần lặp lại và phần chờ, không phán session nào "tốt".
4. **Thêm luật cũng có giá.** Mỗi dòng `CLAUDE.md` chiếm ngữ cảnh ở mọi session. Bot chỉ biết thêm sẽ làm harness phình. Vì vậy trần 3 phát hiện mỗi tuần, và giai đoạn 2 có loại (4) để đề xuất gỡ bớt.
5. **Kết quả đầu tiên tới sau ba story thay vì hai.** Phần thêm là hồ sơ đã che. Bỏ nó thì AI chỉ thấy nhãn, và sẽ lặp lại đúng lỗi đọc nhầm của lần chạy đầu.
6. **Nội dung độc biến thành đề xuất trông hợp lý** là rủi ro an toàn lớn nhất. Cách giảm ở mục 5b; hook và quyền để giai đoạn 2.

## 10. Đề xuất thuật ngữ (ba dòng đầu đã vào `ubiquitous-language.md` ở 211, dòng thứ tư ở 212)

| Thuật ngữ | Code (đề xuất) | Định nghĩa |
|---|---|---|
| Dòng thời gian | `SessionTimeline` | Một session chia thành các đoạn, mỗi lúc thuộc đúng một loại: Claude làm, chờ lệnh, chờ agent, chờ tool khác (web, MCP; thêm ở 211), chờ user, nghỉ, chưa rõ. Chỉ số và nhãn |
| Chặng | `WorkPhase` | Hiểu và lên kế hoạch; sửa; kiểm và sửa tới PR; sau PR |
| Mức thường gặp | `WorkBaseline` | Số giữa và số của nhóm chậm nhất, tính trên các session cùng nguồn |
| Hồ sơ session | `SessionDossier` | Dòng thời gian kèm trích đoạn đã che của một session, thứ duy nhất AI đọc |
| Phát hiện | `CoachFinding` | Điều thấy được, bằng chứng, phần suy ra, một cách sửa, cách kiểm lại |

Đã có từ 200, 201 và giữ nguyên: Nguồn session, Tín hiệu, Chỗ vướng. `HarnessSuggestion` của bản cũ thay bằng `CoachFinding`.

## 11. Câu hỏi mở

Cần user trả lời:
1. Dự án nào cho AI đọc trước? *Khuyến nghị: một hoặc hai dự án của riêng user.* Chặn lần gửi đầu ở điểm dừng 1, không chặn code.

Đã có câu trả lời: kế hoạch, mức AI được đọc, hỏi lại khi đổi AI (user, 2026-12-27); user tự áp dụng, chỉ admin, dùng AI của app, cách nhập đường dẫn ở 204.

## 12. Phương án

### 12.1 Hướng mới: B cho mọi session, thêm một phần C cho một session
Ở GATE 2 user chọn B (AI chỉ thấy tín hiệu đã lọc) thay vì A (agent Claude Code chạy ngoài app) và C (AI đọc cả session). Hướng mới giữ B cho toàn bộ session và lấy một phần của C cho **từng session được soi**. Đây là mở lại GATE 2; user duyệt 2026-12-27.

### 12.2 So các cách

| | B ở GATE 2 | **Hướng mới** | C đầy đủ |
|---|---|---|---|
| AI thấy | Nhãn lỗi, prompt lặp 160 ký tự | Dòng thời gian và trích đoạn của **một** session | Hội thoại đã che của **mọi** session |
| Trả lời được "nghẽn ở đâu, vì sao" | Không | Có | Có |
| Thấy user phải sửa Claude | Gần như không | Có | Có, rộng nhất |
| Dữ liệu ra ngoài | Ít nhất | Vừa, theo từng session, dự án phải được phép | Nhiều nhất, khó kiểm |
| Đo trước và sau | Tốt | Tốt với thời gian, yếu hơn với lời nhắc | Yếu |
| Chi phí AI | Thấp | Khoảng hai lần gọi mỗi session được soi | Cao |

**Đã chọn: hướng mới** (user, 2026-12-27). Đường lùi nếu sau này không muốn câu chữ nào tới AI: bản chỉ có dòng thời gian, thấy nghẽn ở lệnh và agent, nhưng mất loại "phải nhắc lại" và phần giải thích vì sao sẽ yếu.

### 12.3 Đọc WSL thế nào
`\\wsl.localhost` trước (đã chạy được khi distro đang mở, 200). Chưa đọc được từ Task Scheduler thì chuyển sang `wsl.exe` [W6]; bộ thu cài trong distro là đường lùi cuối. Phần đọc nguồn đứng riêng để đổi cách mà không chạm phần sau. App nền gặp distro đang tắt thì bỏ lượt, không đánh thức.

### 12.4 Chạy nền và chạy bù
- **Theo khoảng cách, không theo giờ cố định:** khi app khởi động và định kỳ, lần quét thành công gần nhất đã quá một ngày thì quét. Laptop tắt qua đêm không làm mất lượt.
- **Nhớ đã đọc tới đâu** theo từng file; chạy lại không đếm trùng; session đang ghi dở thì chưa soi.
- **Transcript bị xoá trước khi quét thì mất hẳn.** Màn hình nói khoảng ngày thật sự đã đọc.
- **Nhường việc dịch:** quét và gọi AI là hai pha; AI chạy một lần một lúc. Trần tạm: tự soi 1 session mỗi ngày, tổng 6 lần gọi mỗi ngày kể cả session user chọn.
- **Tự chọn session nào:** dự án được phép, đã kết thúc, nhiều phút đọng nhất (211, D-8: xếp theo độ lệch thì bỏ sót chỗ nghẽn có ở mọi session), chưa soi. Không có session nào đáng thì không gọi AI.

### 12.5 Tool nhớ gì để cải thiện liên tục

Trí nhớ nằm ở DB của app. Mỗi lần gọi AI độc lập và được đưa kèm các phát hiện cũ liên quan.

| Tình huống | Tool làm gì |
|---|---|
| Phát hiện mới | Chờ user: đúng và sẽ sửa, đúng nhưng bỏ qua, đã biết, sai |
| Bấm "sai" | Không nhắc lại, ghi lý do làm ca kiểm |
| Bỏ qua, đã biết | Không nhắc lại, trừ khi tăng rõ rệt; lần đó nói rõ là nhắc lại |
| User báo đã sửa | Chốt số trước, đếm số sau, cùng nguồn |
| Giảm | Ghi "có hiệu quả" kèm số thô |
| Không giảm hoặc quay lại | Đề xuất cách khác, hoặc gỡ thay đổi đã thêm |
| Ít dữ liệu, hoặc chuyển máy khi đang đo | Ghi "chưa đủ để kết luận" |

Số trước và sau chỉ cho thấy tương quan: đổi dự án hay loại việc cũng làm số đổi.

### 12.6 Điểm dừng
Bản cũ có hai điểm dừng trước giao diện: user chấm tay 20 mẫu tín hiệu, rồi chấm 10 đề xuất. Bản mới bỏ bước chấm mẫu. Lý do: user phải làm việc của bộ lọc, mà chấm xong vẫn chưa biết AI có ích không.

**Điểm dừng 1 mới** nằm sau 203: user chạy **một lệnh**, tool tự chọn session, user xem hồ sơ sắp gửi, gửi, rồi đọc tối đa 3 phát hiện có cách sửa. Làm với ba session. Không đạt MT1, MT2 sau hai vòng sửa thì dừng tool; lúc đó chưa tốn công làm giao diện hay chạy nền.

### 12.7 Tổng quát tới đâu
Phần đọc transcript không biết gì về harness; mọi thứ khác viết thẳng cho việc này. Không dựng nền tảng bot, không có màn tạo bot. Loại phát hiện mới là thêm luật đo ở tầng 1 và thêm lời nhắc ở tầng 2, dùng chung khung phát hiện. Chuyên gia prompt riêng (GATE 1) không còn cần như một bot thứ hai: phần có ích của nó là loại (2) và (5).

### 12.8 Phần nào của 200 và 201 còn dùng

| Đã làm | Với hướng mới |
|---|---|
| Đọc transcript, tách câu user gõ, nối lệnh với kết quả, đếm dòng lạ (200) | **Giữ nguyên**, là nền của dòng thời gian |
| Kiểm và tự sửa đường dẫn (200) | **Giữ**, dùng ở 204 |
| Nhãn lệnh, loại lỗi, phân biệt hook chạy hộ, chặn, chờ quyền (201) | **Giữ**, để biết lệnh xanh, đỏ hay chưa rõ |
| Che bí mật và bộ bí mật giả (201) | **Giữ và mở rộng** cho câu của Claude và lời giao việc |
| Gom prompt giống nhau (201) | **Giữ một phần**, để tìm lời nhắc lặp lại. Chỉ so mặt chữ nên không đủ một mình |
| Mốc G1, file 20 mẫu, ô chấm tay | **Không còn dùng để quyết.** Lệnh vẫn chạy được, dùng khi cần tìm lỗi của bộ lọc |
| File `--signals` làm đầu vào cho AI | **Không còn dùng**, thay bằng hồ sơ session |
| Đẩy nhỏ nhóm "chưa phân loại" | **Không còn là mục tiêu riêng** |

Không xoá code cũ trong đợt này; 205 quyết phần nào bỏ khi đã có cách lưu mới.

### 12.9 Yêu cầu của user về AI, cache, batches, agents (2026-12-26)

| Điểm | Hướng |
|---|---|
| Quy trình AI | Hai vai cố định do code điều phối, mỗi vai một lượt, không tool: người soi, rồi phản biện. Tách thêm vai khi số đo cho thấy cần |
| Kiến thức harness | 203 dùng bản ngắn: các dạng cách sửa được phép và giới hạn của từng nơi đặt. 202 làm bản đầy đủ có phiên bản, URL chính thức, ngày kiểm |
| Cấu hình đang có | Code đọc tại chỗ, chỉ lấy tên, để không đề xuất trùng (202) |
| Cache | Đặt phần kiến thức cố định lên đầu nội dung gửi. AI core chưa gửi `cache_control`; gateway có hỗ trợ không thì chưa kiểm |
| Batches | Chưa cần: mỗi ngày một session. Message Batches còn lưu dữ liệu ở nhà cung cấp |
| Che bí mật | Che trước khi hồ sơ được tạo, trong lõi đọc. "0 bí mật" nghĩa là 0 trên bộ mẫu và soát tay |
| Package | Đặt trong tool, có biên import; tách khi làm skill cho member |

`claude-cli` trên máy công ty có thể đi qua gateway công ty và hook `UserPromptSubmit` nhận cả nội dung `-p` (`docs/spikes/claude-cli-windows.md`). Prompt hệ thống hiện truyền qua tham số dòng lệnh, nên gói kiến thức dài cần cách truyền khác.

**Phải xong trước lần gọi AI đầu tiên:** danh sách dự án được phép; bộ bí mật giả đạt cho cả ba loại câu; user đã xem hồ sơ sắp gửi.

## 13. Nguồn (đọc 2026-12-26; [S10], [S12], [S13] đọc 2026-12-27)

**Đã đọc trang chính thức của Claude Code**
- [S1] [Sessions: where transcripts are stored](https://code.claude.com/docs/en/sessions)
- [S2] [.claude directory: cleaned up automatically, plaintext storage](https://code.claude.com/docs/en/claude-directory)
- [S3] [Settings](https://code.claude.com/docs/en/settings)
- [S4] [Setup: Windows và WSL](https://code.claude.com/docs/en/setup)
- [S5] [Tools reference: Bash, PowerShell](https://code.claude.com/docs/en/tools-reference)
- [S6] [Environment variables: settings files](https://code.claude.com/docs/en/env-vars)
- [S7] [Settings reference: `env`](https://code.claude.com/docs/en/settings-reference)
- [S8] [Skills](https://code.claude.com/docs/en/skills)
- [S9] [Hooks: PostToolUseFailure](https://code.claude.com/docs/en/hooks)
- [S10] [Costs: analyze your usage patterns (`/insights`)](https://code.claude.com/docs/en/costs)
- [S11] [Commands](https://code.claude.com/docs/en/commands)
- [S12] [Monitoring: OpenTelemetry, span `claude_code.tool` và `blocked_on_user`](https://code.claude.com/docs/en/monitoring-usage)
- [S13] [Sub-agents: foreground và background](https://code.claude.com/docs/en/sub-agents)

**Chỉ thấy qua kết quả tìm kiếm, chưa đọc trang gốc**
- [W1] [Microsoft: WSL interop](https://learn.microsoft.com/en-us/windows/dev-environment/wsl-interop)
- [W2] [Microsoft: Restrict NTLM, outgoing traffic](https://docs.microsoft.com/en-us/windows/device-security/security-policy-settings/network-security-restrict-ntlm-outgoing-ntlm-traffic-to-remote-servers)
- [W3] [MDN: showDirectoryPicker](https://developer.mozilla.org/en-US/docs/Web/API/Window/showDirectoryPicker)
- [W4] [Can I use: webkitdirectory](https://caniuse.com/mdn-api_htmlinputelement_webkitdirectory)
- [W5] [Claude Code Setup](https://claude.com/plugins/claude-code-setup), [hookify](https://claude.com/marketplace/plugins/hookify)
- [W6] [Microsoft: Basic commands for WSL](https://learn.microsoft.com/en-us/windows/wsl/basic-commands)
