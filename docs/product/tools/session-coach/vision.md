# Vision: Session Coach (tool trong Bridge Tools)

- Trạng thái: phương án đã duyệt (GATE 2, 2026-12-26); lộ trình ở [roadmap.md](roadmap.md) đã duyệt (GATE 3, 2026-12-26)
- Ngày: 2026-12-26
- Loại: tool mới trong app "Bridge Tools" (ADR-0017, ADR-0028), slug `session-coach`. Phần đầu tiên là **chuyên gia harness**; chuyên gia prompt ở giai đoạn sau

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-26 | Trọng tâm là **harness engineering** (cấu hình quanh Claude Code), không phải dạy viết prompt | user |
| 2026-12-26 | Bot **tự chạy nền** trên session Claude Code của user, tìm chỗ vướng rồi đề xuất | user |
| 2026-12-26 | Người dùng **tự nhập đường dẫn** nguồn transcript; bao được Windows và WSL, tương lai cả Mac | user |
| 2026-12-26 | Yêu cầu trả lời: **member có dùng được không**. Đây là câu hỏi, chưa phải quyết định mở cho member (trả lời ở mục 7) | user |
| 2026-12-26 | GATE 1: Claude Code chạy ở **cả cmd và WSL**; ưu tiên WSL trước cũng được | user |
| 2026-12-26 | GATE 1: muốn "có 1 chuyên gia là bot AI tự phân tích thói quen và đưa ra giải pháp và giúp tôi cải thiện liên tục". **Tự chạy và liên tục là giá trị cốt lõi**, nên bản chỉ là skill gọi tay không đạt. Chưa thử `/insights`: vẫn nên thử, không chặn | user |
| 2026-12-26 | GATE 1: dùng **AI của app Bridge Tools**, không mở đường riêng. Lý do user nêu: "vì cùng bản" (hệ quả: mục 5, "Đường đi của AI") | user |
| 2026-12-26 | GATE 1: bản đầu **chỉ admin**; member dùng **skill cục bộ** ở bước sau | user |
| 2026-12-26 | GATE 1: **tạm dừng Prompt Coach 036–047**. Sau này thêm một bot cải thiện prompt trên cùng transcript, vì transcript có sẵn prompt | user |
| 2026-12-26 | Yêu cầu thêm: dữ liệu lớn nên bot phải **có kiến thức về harness** (chia nhiều subagent tuỳ thiết kế), tận dụng cache, batches, workflow, agents (cách đáp ứng: mục 12.9) | user |
| 2026-12-26 | GATE 2: chọn **phương án B với 2 vai AI** (chuyên gia, phản biện) do code điều phối, không tool | user |
| 2026-12-26 | GATE 2: **không cần lựa chọn AI riêng, không cần tự dừng khi nơi nhận đổi**. Bot dùng AI đang cấu hình của app; WSL vẫn cùng AI của app. Khác khuyến nghị của advisor | user |
| 2026-12-26 | GATE 2: đổi tên thành **Session Coach** (`session-coach`) | user |
| 2026-12-26 | Về việc chuyển app sang Mac mini: "Sau khi chuyển thì phải setting lại path máy (đối với admin)". Tức là **app đọc theo đường dẫn trên chính máy chạy app**; chuyển máy thì admin nhập lại đường dẫn. Không làm bộ thu đẩy về app trong MVP | user |
| 2026-12-27 | Sau lần chạy thật đầu tiên ở WSL: kết quả từ hook chiếm phần lớn lỗi, nên đưa **phần đếm** hook, quyền, sai tham số từ giai đoạn 2 lên; phần đề xuất giữ nguyên ở giai đoạn 2 | user chọn "Mở phiên sửa" theo đề xuất của orchestrator |

### Đề xuất, user chưa xác nhận

| Đề xuất | Của ai |
|---|---|
| Luồng: code lọc tín hiệu (không AI) → che bí mật → AI phân tích theo lô, chỉ đoạn quanh tín hiệu → gộp, chỉ báo khi lặp (ngưỡng tạm 3 session) → đề xuất kèm bằng chứng và diff → user duyệt → đếm lại trước/sau | orchestrator |
| Không tự áp dụng; quyền và hook luôn cần duyệt; không chép giá trị bí mật | orchestrator |
| M0 là script đo chỉ đọc, in số đếm; làm trước hai loại: lỗi Bash lặp và prompt lặp | orchestrator |
| Phân biệt thiếu biến môi trường với sai cú pháp shell; không gộp lỗi giữa Windows và WSL | orchestrator |
| Chỉ sửa được đường dẫn khi ngồi ở máy server | strategist |
| Các ngưỡng G1–G5 (mục 3) | strategist |
| Trần 6 lần gọi AI mỗi ngày | advisor |

## 1. Vấn đề

**Lời user:** muốn một con bot "tự động phân tích các session của tôi ở nền, tìm ra điểm gỡ rồi đề xuất". Ví dụ: chạy bash hay lỗi biến môi trường thì cấu hình thêm biến vào `settings.local.json`; một prompt gần giống nhau lặp nhiều lần thì gợi ý làm thành command.

- **Của ai:** user (admin), người dùng Claude Code hằng ngày.
- **Đau ở đâu:** cùng một chỗ vướng lặp lại qua nhiều session. Mỗi lần chỉ mất một chút nên không ai dừng lại sửa tận gốc, và Claude thường tự xoay xở được nên lỗi khó thấy.
- **Đang xoay xở thế nào, mất bao lâu, lặp bao nhiêu lần:** chưa biết. M0 trả lời.

## 2. Người dùng

- **Bản đầu:** admin, với session nằm trên chính máy chạy app (Windows kèm WSL, hoặc Mac).
- **Member:** chưa có bằng chứng là member dùng Claude Code hay muốn tool này. `docs/product/users.md` không nhắc; vision Prompt Coach chỉ mô tả "đồng nghiệp dùng Claude Code" là người dùng dự kiến. Hỏi trước khi làm bước dành cho member.

## 3. Mục tiêu đo được

Các ngưỡng là đề xuất, user chưa duyệt; chỉnh lại sau M0.

| # | Tín hiệu | Cách đo |
|---|---|---|
| G1 | Có đủ chỗ vướng để đáng làm: ít nhất 3 mẫu khác nhau, mỗi mẫu lặp ở từ 3 session trong 30 ngày | Script M0, chỉ in số đếm |
| G2 | Đề xuất đáng làm: user áp dụng ít nhất 5 trong 10 đề xuất đầu | User đánh dấu áp dụng / bỏ qua kèm lý do |
| G3 | Chỗ vướng giảm thật: số lần gặp trên mỗi 100 lệnh shell giảm ít nhất một nửa trong 2 tuần sau khi áp dụng | Đếm lại đúng mẫu đó, cùng môi trường. Số nhỏ thì hiện số thô, không kết luận |
| G4 | Không tốn công: xem và quyết hết đề xuất trong tuần dưới 5 phút | User tự bấm giờ vài lần đầu |
| G5 | Không lộ bí mật: 0 giá trị bí mật trong đề xuất, log, DB, và dữ liệu gửi AI | Transcript mẫu có bí mật giả, cộng soát tay 10 đề xuất đầu |

## 4. Phạm vi

| Hạng mục | MVP | Giai đoạn 2 | Ngoài phạm vi |
|---|---|---|---|
| Người dùng | Admin | Member, bằng skill cục bộ (GATE 1) | Admin xem chỗ vướng của từng member; xếp hạng người |
| Nguồn | Transcript trên máy chạy app: WSL, Windows, Mac; nhiều nguồn, mỗi nguồn một môi trường trên một máy | Bộ thu trên máy khác | Session cloud; ổ mạng; máy member qua đường dẫn |
| Chuyên gia | Harness | Cải thiện prompt, trên cùng transcript (GATE 1) | Nền tảng tạo bot tuỳ ý |
| Loại chỗ vướng | Lỗi shell lặp; prompt lặp. Lệnh bị hook chặn, cần duyệt quyền, sai tham số: **chỉ đếm** (2026-12-27) | Đề xuất cho lệnh hay phải duyệt, hook chặn hay lỗi; file hay đọc lại; Claude làm sai quy ước lặp lại | Điểm số, xếp hạng; chi phí token |
| Loại đề xuất | Biến môi trường, skill, dòng cho `CLAUDE.md` | Quyền, hook (luôn duyệt từng cái) | Tự ghi file cấu hình; nới quyền rộng kiểu cho phép mọi lệnh |
| Áp dụng | Hiện diff và nơi đặt, người dùng tự chép | Lệnh áp dụng chạy trên máy có file | Server ghi thẳng vào repo hay thư mục cấu hình |
| Nhịp chạy | Chạy nền khi máy bật, bù lượt lỡ; có nút chạy ngay | Lịch tuỳ chỉnh | Can thiệp trong lúc session đang chạy |
| Dữ liệu giữ | Mẫu đã chuẩn hoá, số đếm, trích đoạn ngắn đã che, trạng thái đề xuất | Thời hạn giữ tuỳ chỉnh | Bản sao transcript |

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
- Trên Mac chưa có thông báo của hệ điều hành (nhánh đó ghi "chưa có story"), nên báo đề xuất mới bằng dấu trong app.

**Kỹ thuật (tiếp)**
- Trên Windows, lệnh có thể đi qua Bash (Git Bash) hoặc PowerShell [S5]. Chỉ đếm tool Bash là sót.

**Cấu hình Claude Code (ảnh hưởng nội dung đề xuất)**
- `env` trong settings áp cho mọi process con, giá trị được chép nguyên văn: `~` và `$HOME` **không** được mở rộng [S6]. Vì vậy `PATH` kiểu `$PATH:...` không đặt ở đây được.
- `settings.local.json` chỉ áp cho mình, trong một dự án [S6]. Biến cần ở mọi dự án phải vào `~/.claude/settings.json`. Một số biến (vd. `CLAUDE_CONFIG_DIR`, `HOME`, `TEMP`) đặt ở mức dự án thì bị bỏ qua [S7].
- `export` ở một lệnh không còn ở lệnh sau [S5]. Lỗi "thiếu biến" có thể do việc này; cách sửa có thể là `CLAUDE_ENV_FILE` hoặc hook SessionStart, không phải `env`.
- Custom command **đã gộp vào skill**; file trong thư mục `commands` cũ vẫn chạy [S8]. Đề xuất cho prompt lặp nên là skill.
- `env` là chữ thường không mã hoá [S7]. Biến là bí mật thì chỉ nêu tên biến và cách nạp, không bao giờ kèm giá trị.

**Dữ liệu**
- Transcript lưu dạng rõ; lệnh in ra bí mật hoặc đọc `.env` thì giá trị nằm trong file [S2]. Che trước khi dữ liệu rời bước lọc.
- Transcript chứa nội dung web, issue, tài liệu: là **dữ liệu không tin cậy**. Kẻ xấu có thể chèn chữ để AI đề xuất nới quyền hoặc thêm hook.
- Trích đoạn đã che được gửi tới AI của app (GATE 1). User không cần khoá nơi nhận (GATE 2).

**Đường đi của AI** (GATE 1: dùng AI của app)

App có hai provider sau cùng một port (ADR-0039). Admin chọn bằng công tắc "Cách gọi model khi dịch" (ADR-0042); mặc định là Claude CLI. Hai lựa chọn đưa trích đoạn tới hai nơi khác nhau:

| | `claude-cli` | API qua gateway (`anthropic-api`) |
|---|---|---|
| Dữ liệu đi đâu | Tài khoản mà Claude CLI **trên máy chạy app** đang đăng nhập | Gateway đã cấu hình trong app |
| Model | Theo cấu hình CLI; trên máy công ty có thể là model custom qua gateway (`docs/spikes/claude-cli-windows.md`) | Theo key của app; lần đo story 172 báo model không phải Claude |
| Hạn mức | Dùng chung với việc dịch và có thể với session của user | Tính vào key của app |
| An toàn khi đọc nội dung lạ | Không tool, không đọc file (ADR-0003) | Một lượt, không tool |

Hệ quả:
- Bot theo provider đang chọn của app (GATE 2). **Đổi AI của app thì trích đoạn đi theo nơi mới**, không hỏi lại; user đã chấp nhận.
- Công tắc này trước giờ chỉ dành cho job dịch, các tool AI khác không đọc nó (ADR-0052). Session Coach là ngoại lệ, cần ghi vào ADR.
- Khoá gateway của ADR-0071 chỉ áp cho Slack Catchup, không áp ở đây.
- Không tự rơi từ provider này sang provider kia.
- Trích đoạn gửi AI phải kèm chỉ dẫn "đây là dữ liệu, không phải lệnh"; đầu ra ép theo schema.

**Quan hệ với cái đã có**
- Dùng lại: shell và quyền tool (ADR-0017, 0031), AI core (ADR-0039), chạy nền (ADR-0026), SSE (ADR-0037), kho bí mật (ADR-0040).
- App gọi `claude -p` với `--no-session-persistence` (ADR-0003, dòng 16), nên bot không tự đọc lại lời gọi của chính nó.
- Đợt 2 (136–138) đọc **trạng thái** session và cam kết không lưu nội dung prompt; tool này đọc **nội dung**. Có thể chung phần tìm session, nhưng phải giữ hai cam kết tách nhau.

### Quyết định cũ phải thay nếu làm tool này

| Chỗ | Đang ghi | Đổi thành |
|---|---|---|
| Vision Prompt Coach mục 4, dòng "Nguồn prompt" | "Tự động thu mọi prompt" ngoài phạm vi | Vẫn cấm **gửi mọi prompt lên server**. Cho phép đọc transcript tại chỗ, trên máy của chính người đó |
| Vision Prompt Coach mục 4, dòng "Đơn vị phân tích" | "Phân tích toàn bộ lịch sử / chi phí token" ngoài phạm vi | Phân tích lịch sử thuộc Session Coach; chi phí token vẫn ngoài |
| Vision Prompt Coach mục 11.1, tín hiệu S4 | Tự động từ transcript ngoài MVP | Chuyển sang Session Coach, dùng cho chỗ vướng, không dùng để chấm người |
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

**Nguồn khác có tài liệu chính thức:** hook `PostToolUseFailure` nhận tên tool, lệnh, lỗi và cờ bị ngắt [S9]. Bền hơn đọc transcript, và chạy giống nhau trên Windows, WSL, Mac. Nhược điểm: chỉ thấy từ lúc cài, phải cài trên từng môi trường, không có lịch sử. **Khuyến nghị:** M0 đọc transcript vì có ngay 30 ngày dữ liệu; giữ hook làm đường lùi nếu định dạng hay vỡ.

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
2. **Hợp đồng là "tín hiệu đã lọc", có phiên bản**, không phải transcript. Các bước sau không bao giờ cần file gốc.
3. **Che bí mật nằm trong bộ thu**, trước khi dữ liệu rời máy nguồn.
4. Mỗi tín hiệu mang **chủ sở hữu, nguồn, môi trường** (Windows / WSL kèm distro / Mac) ngay từ dòng đầu tiên. Bản đầu chủ sở hữu luôn là admin.
5. Đề xuất là **diff kèm nơi đặt**, không giả định server ghi được file.
6. **Tên cấu hình đang có** (biến, skill, loại hook, MCP) lấy cùng chỗ với transcript. Chỉ tên, không giá trị.

## 8. Dữ kiện / Giả định / Cần kiểm chứng

### Dữ kiện
1. Các quyết định trong Nhật ký, gồm GATE 1 (lời user, 2026-12-26).
2. App hiện chạy trên laptop Windows của admin, member vào qua LAN HTTP: ADR-0038, `docs/product/users.md`. Kế hoạch chuyển sang Mac mini nằm trên nhánh chưa merge (mục 5).
3. Vị trí, thời hạn, tính nội bộ của transcript; cách `env`, skill, hook hoạt động: [S1]–[S9].
4. Claude Code đã có công cụ trùng một phần (mục 9): [S10], [S11].
5. Lần đo ở story 172, gateway báo model không phải Claude (spec `docs/features/173-admin-source-settings/spec.md`, mục Kỹ thuật).

### Giả định

| # | Giả định | Rủi ro | Cách kiểm |
|---|---|---|---|
| A1 | Có đủ chỗ vướng lặp để đáng làm tool | **Cao** | M0: script đếm trên 30 ngày, theo G1 |
| A2 | Công cụ có sẵn chưa đủ | Trung bình: chúng phải gọi tay, còn user cần tự chạy và liên tục (GATE 1) | Không chặn. User chạy `/insights`, `/doctor`, `/fewer-permission-prompts` một lần trong lúc làm M0; ghi chỗ nào còn thiếu |
| A3 | Code lọc được tín hiệu mà ít báo nhầm (test đỏ khi làm TDD không phải chỗ vướng; "tiếp tục" không phải prompt lặp) | **Cao** | M0: user xem tay 20 mẫu, đếm đúng/sai |
| A4 | Định dạng transcript đủ ổn định | **Cao** | M0 in tỉ lệ dòng nhận ra theo `version`; đường lùi là hook |
| A5 | Che bí mật đủ tốt để gửi AI | **Cao** | Mẫu có bí mật giả; ưu tiên chỉ gửi tên biến, dạng lỗi, lệnh đã chuẩn hoá |
| A6 | App chạy từ Task Scheduler đọc được transcript trong WSL | **Cao** (user dùng WSL) | M0a chạy trong một task tạm trên máy thật, cả khi distro tắt (mục 12.3) |
| A11 | App chạy nền trên Mac đọc được `~/.claude/projects` | Trung bình | Thử trên Mac mini ngay khi app chạy ở đó |
| A7 | Áp dụng xong thì chỗ vướng giảm | Trung bình | G3 |
| A10 | AI của app đủ hiểu Claude Code để đề xuất đúng | **Cao** với model không phải Claude | Lượt thử 10 đề xuất, user chấm (mục 12.6); đưa kèm kiến thức cấu hình cần thiết trong prompt |
| A8 | Member dùng Claude Code và muốn tool này | Thấp ở MVP, cao khi mở rộng | Hỏi 1–2 member |

### Cần kiểm chứng
- User có đặt `CLAUDE_CONFIG_DIR` hay đổi `cleanupPeriodDays` không; tên distro.
- App đang chọn provider nào (để hiểu chất lượng đề xuất, không chặn).
- Phiên bản Claude Code trên máy user và cấu trúc transcript của bản đó, nhất là dấu hiệu từ chối quyền và bị ngắt.
- `webkitdirectory` trên HTTP; hành vi UNC và NTLM; `\\wsl.localhost` trên trang gốc của Microsoft. Phiên này không mở được MDN và Microsoft Learn.
- Message Batches: spec 173 để ngoài MVP; chưa biết gateway có hỗ trợ không. Gọi thường ở lượt quét nền là đủ.

## 9. Phản biện

1. **Đã có sẵn nhiều phần.** `/insights` phân tích session gần đây trên máy, nêu chỗ vướng và gợi ý, tối đa 200 session mới mỗi lần chạy [S10]. `/fewer-permission-prompts` quét transcript để đề xuất danh sách cho phép; `/doctor` kiểm cấu hình và đề xuất cách sửa; `/update-config` sửa settings theo lời mô tả, kể cả đặt biến môi trường [S11]. Marketplace có thêm plugin gợi ý hook, skill [W5]. Phần Session Coach thêm được chỉ là: **chạy nền, nhớ lâu hơn 30 ngày, chỉ báo khi lặp, đo trước/sau, tách Windows và WSL**. GATE 1 xác nhận user cần đúng phần chạy nền và liên tục, nên có lý do để xây; M0 vẫn phải chứng minh có đủ chỗ vướng.
2. **Làm nhỏ hơn thì nhỏ ở đâu.** Skill gọi tay đã bị loại làm đích vì không tự chạy (GATE 1). Phần nên giữ nhỏ là: M0 trước, hai loại chỗ vướng, một chuyên gia, và thử chất lượng đề xuất trước khi làm giao diện.
3. **Ví dụ biến môi trường có thể dẫn tới sửa sai.** Nhiều lỗi kiểu này do sai cú pháp shell (`$env:X`, `%X%`, `$X`), do `export` không giữ qua lệnh sau, hoặc do Windows và WSL khác nhau. Thêm vào `settings.local.json` không sửa được các ca đó. Bot phải được quyền nói "không rõ nguyên nhân".
4. **Lỗi không đồng nghĩa với chỗ vướng.** Claude thử, lỗi, rồi tự sửa trong vài giây là bình thường. Nên xếp hạng theo số lần lặp và số lượt mất thêm, không theo số lỗi.
5. **Thêm cấu hình cũng có giá.** Mỗi skill hay dòng `CLAUDE.md` chiếm thêm ngữ cảnh. Bot chỉ biết thêm sẽ làm harness phình; về sau cần cả đề xuất gỡ bỏ.
6. **Rủi ro lớn nhất về an toàn** là nội dung độc trong transcript biến thành đề xuất trông hợp lý mà user duyệt theo thói quen. Vì vậy quyền và hook để giai đoạn 2, và luôn kèm nguồn gốc của bằng chứng.
7. **"Chuyên gia phân tích thói quen" rộng hơn "đếm lỗi lặp".** Lọc bằng code chỉ thấy loại vướng đã biết trước; thói quen chưa ai đặt tên sẽ bị bỏ sót. Đây là khác biệt chính giữa các phương án ở mục 12.

## 10. Đề xuất thuật ngữ (chưa thêm vào `ubiquitous-language.md`)

| Thuật ngữ | Code (đề xuất) | Định nghĩa |
|---|---|---|
| Nguồn session | `SessionSource` | Một thư mục transcript, thuộc một người và một môi trường |
| Tín hiệu | `FrictionSignal` | Một lần vướng đã lọc và che, không có AI |
| Chỗ vướng | `FrictionPattern` | Nhóm tín hiệu cùng mẫu, cùng môi trường, lặp qua nhiều session |
| Đề xuất harness | `HarnessSuggestion` | Thay đổi cấu hình kèm bằng chứng, diff, nơi đặt; trạng thái chờ, để sau, đã áp dụng, bỏ qua (mục 12.5) |

## 11. Câu hỏi mở

Đã trả lời ở GATE 1 (xem Nhật ký quyết định): môi trường chạy, nơi gọi AI, member, Prompt Coach. `/insights` chưa thử, không chặn.

Đã trả lời ở GATE 2 và sau đó: phương án, AI dùng chung với app, không khoá nơi nhận, tên tool, app đọc theo đường dẫn trên máy chạy app.

Còn mở:
1. **Dự án nào không được phân tích** (vd. dữ liệu khách hàng)? *Cần trước lần gọi AI đầu tiên (M0b), không chặn M0a.*

Đang là đề xuất, không chặn:
2. Các ngưỡng G1–G5 và ngưỡng 3 session. *Khuyến nghị: chốt sau khi có số M0a.*
3. Trần 6 lần gọi AI mỗi ngày.
4. Chỉ sửa đường dẫn khi ngồi ở máy server.
5. Tự chép diff hay muốn có lệnh áp dụng? *Khuyến nghị: tự chép ở MVP.*

## 12. Phương án

Mọi phương án đều tự chạy nền, chỉ cho admin, đọc cả WSL lẫn Windows, không tự áp dụng thay đổi, và bắt đầu bằng M0 (mục 12.6). Khác nhau ở **AI được thấy gì** và **bot sống ở đâu**.

### 12.1 Ba phương án

**A: Agent Claude Code chạy theo lịch, ngoài app.** Một skill chuyên gia được lịch hệ thống gọi định kỳ, tự đọc transcript bằng tool chỉ đọc, ghi báo cáo và trí nhớ ra file.
- Được: có kết quả sớm nhất, ít code; skill dùng lại được cho member.
- Mất: **trái quyết định GATE 1** về dùng AI của app. AI cầm tool đọc file trong lúc đọc nội dung không tin cậy. Trí nhớ bằng file dễ lệch, khó đo trước/sau. Không có màn duyệt.

**B: Tool trong app, code lọc trước, AI chỉ thấy phần đã lọc.** Lõi mỏng đọc transcript, che và rút tín hiệu; chuyên gia harness nhóm tín hiệu và viết đề xuất; app nhớ quyết định và đo lại.
- Được: ít dữ liệu ra ngoài nhất, số đo lặp lại được, chi phí AI nhỏ, bộ lọc tái dùng cho member.
- Mất: chỉ thấy loại vướng đã được dạy. Mỗi loại mới là thêm code.

**C: Tool trong app, AI đọc cả session.** Mỗi session đã che được AI tóm thành các quan sát, rồi một lượt gộp tìm thói quen qua nhiều session.
- Được: gần nhất với "chuyên gia tự phân tích thói quen", bắt được thói quen chưa ai đặt tên; phục vụ luôn chuyên gia prompt.
- Mất: gửi đi gần như toàn bộ nội dung làm việc; che bí mật khó bảo đảm; tốn hạn mức; kết quả đổi giữa các lần chạy nên khó đo trước/sau.

### 12.2 So sánh

| Tiêu chí | A: agent ngoài app | B: lọc trước | C: AI đọc cả session |
|---|---|---|---|
| Đúng ý "tự chạy, liên tục" | Một phần: tự chạy, nhớ và đo yếu | **Có** | **Có** |
| Tìm được thói quen lạ | Có | Không, trừ khi thêm lượt mẫu (12.8) | **Tốt nhất** |
| Giá trị tới sớm | **Sớm nhất** | Giữa: có số từ M0, có đề xuất trước giao diện | Muộn nhất |
| Dữ liệu gửi AI | Nhiều, khó kiểm soát | **Ít nhất** | Nhiều nhất |
| Đo trước/sau | Yếu | **Tốt** (code đếm) | Yếu |
| Rủi ro lớn nhất | Nội dung độc khi AI có tool | Đề xuất nông | Lộ dữ liệu, tốn hạn mức |
| Chi phí tương đối | Thấp | Trung bình | Cao |
| Khó đảo ngược | Thấp | Thấp đến trung bình (dữ liệu tín hiệu, tên tool) | Trung bình; dữ liệu đã gửi thì **không thu lại được** |
| Đường cho member | Dùng luôn skill | Bộ lọc đóng gói cùng skill | Khó, vì cần gửi nhiều |

### 12.3 Đọc WSL thế nào

| Cách | Được | Mất |
|---|---|---|
| **`\\wsl.localhost\<distro>`** | Cùng một cách đọc file với Windows; đúng ý user nhập đường dẫn; không chạy lệnh nào | Chậm qua ranh giới hệ file; có thể đánh thức distro [W1]; chưa kiểm từ Task Scheduler |
| **`wsl.exe`** gọi lệnh trong distro | Đọc bằng hệ file của Linux; hỏi được distro có đang chạy không [W6] | Phải chạy process với tên distro và đường dẫn do người dùng nhập, nên phải chặn chèn lệnh; phụ thuộc công cụ có trong distro; thêm một đường code riêng |
| Bộ thu cài trong WSL | Nhanh nhất; giống cách cho Mac và member | Phải cài, cập nhật và nối về app; quá sớm |

**Khuyến nghị:** `\\wsl.localhost` trước, và chỉ đọc phần mới của mỗi file để bớt chậm. M0 đo thời gian và thử trong Task Scheduler. Không đạt thì chuyển sang `wsl.exe`. Distro đang tắt thì đợi lần sau: file vẫn còn trong thời hạn giữ. Phần đọc nguồn cần đứng riêng để đổi cách mà không chạm phần lọc.

### 12.4 Chạy nền và chạy bù
- **Theo khoảng cách, không theo giờ cố định:** khi app khởi động và định kỳ, nếu lần quét thành công gần nhất đã quá một ngày thì quét. Laptop tắt qua đêm không làm mất lượt.
- **Nhớ đã đọc tới đâu** theo từng file. Dừng giữa chừng (deploy tắt app đột ngột) rồi chạy lại không đếm trùng. Session đang ghi dở thì chỉ đọc tới dòng hoàn chỉnh cuối.
- **Giới hạn của chạy bù:** transcript bị xoá trước khi quét thì mất hẳn. Màn hình phải nói khoảng ngày thật sự đã đọc, theo từng nguồn.
- **Nhường việc dịch:** quét không được làm chậm job dịch hay ăn hết hạn mức AI. Mỗi lượt cần trần số lần gọi.

### 12.5 Bot nhớ gì để cải thiện liên tục

Trí nhớ nằm ở DB của app, không nằm trong AI: mỗi lần gọi AI vẫn độc lập và được đưa kèm các quyết định cũ liên quan.

| Tình huống | Bot làm gì |
|---|---|
| Đề xuất mới | Chờ user: áp dụng, bỏ qua kèm lý do, hoặc để sau |
| Bỏ qua | Không nhắc lại, trừ khi chỗ vướng tăng rõ rệt; lần đó nói rõ là nhắc lại |
| Đã áp dụng | Chốt số trước, đếm số sau cùng mẫu, cùng nguồn |
| Chuyển máy khi đang đo | Dừng đo ở nguồn cũ, ghi "chưa đủ để kết luận"; nguồn mới đo từ đầu |
| Giảm | Ghi "có hiệu quả" kèm số |
| Không giảm hoặc tái phát | Đề xuất cách khác, hoặc gỡ thay đổi cũ |
| Ít dữ liệu | Ghi "chưa đủ để kết luận" |

Phần này là khác biệt chính so với `/insights`, nên không nên cắt khỏi MVP. Số trước/sau chỉ cho thấy tương quan: đổi dự án hay đổi loại việc cũng làm số thay đổi.

### 12.6 M0 và các điểm dừng
1. **Đo số lượng, không AI.** Script chỉ đọc cả hai nguồn, in số đếm: số mẫu lặp, tỉ lệ dòng nhận ra theo phiên bản, thời gian đọc WSL, kết quả khi chạy từ Task Scheduler. User xem tay 20 mẫu.
   **Dừng hoặc thu hẹp nếu** không đạt G1, hoặc phần lớn mẫu là báo nhầm.
2. **Đo chất lượng, có AI, chưa có giao diện.** Chạy tay để lấy 10 đề xuất từ dữ liệu thật, user chấm.
   **Dừng nếu** không đạt G2. Nếu đề xuất đúng nhưng nông thì xét lượt mẫu ở 12.8.

Chỉ làm giao diện và chạy nền sau khi qua cả hai.

### 12.7 Hai chuyên gia: tổng quát tới đâu, tên gì

| Làm chung ngay | Chưa làm, đợi chuyên gia thứ hai |
|---|---|
| Đọc nguồn, che bí mật, tách prompt người gõ với kết quả tool | Giao diện "cắm" chuyên gia, danh mục bot |
| Nhãn môi trường, nguồn, chủ sở hữu | Màn tạo bot, sửa prompt của bot, lịch riêng từng bot |
| Đề xuất có ghi **chuyên gia nào** đưa ra | Khung chấm điểm chung |
| Vòng đời đề xuất ở 12.5 | Chuyên gia gọi lẫn nhau |

Nguyên tắc: phần đọc transcript không biết gì về harness; mọi thứ khác viết thẳng cho harness. Rút phần chung khi bắt đầu chuyên gia prompt, lúc đã có hai ví dụ thật. Chuyên gia prompt cần đọc nhiều chữ của prompt hơn, nên **phải hỏi lại phép gửi dữ liệu**. Rubric của Prompt Coach có thể dùng lại ở đó.

**Tên:** "Harness Coach" (tên tạm trước GATE 2) sẽ hẹp khi có chuyên gia prompt, và dễ lẫn với Prompt Coach. Định danh tool đi vào đường dẫn, quyền và thư mục (ADR-0028), nên đổi sau khi có code thì đắt. User chốt **Session Coach** (`session-coach`) ở GATE 2; "chuyên gia harness" là phần đầu tiên.

### 12.8 Khuyến nghị (user đã chọn B ở GATE 2)
**Chọn B, và để sẵn một cửa hẹp sang C.** Lý do:
1. B đạt giá trị cốt lõi (tự chạy, nhớ, đo) với ít dữ liệu ra ngoài nhất.
2. Đo trước/sau chỉ đáng tin khi code đếm; đó là bằng chứng rằng user đang cải thiện.
3. B dừng sớm được: hai điểm dừng đều nằm trước giao diện.

Điểm yếu là B không thấy thói quen lạ. Nếu lượt chấm 10 đề xuất cho thấy điều này, thêm **lượt mẫu**: AI đọc vài session đã che mỗi tuần, chỉ để gợi ý *loại tín hiệu mới* cho code đếm. Bật lượt này cần user đồng ý riêng. Không chọn C ngay vì dữ liệu gửi đi không thu lại được.

### 12.9 Yêu cầu thêm của user và ý kiến solution-advisor (2026-12-26)

**User yêu cầu:** dữ liệu lớn nên bot phải có kiến thức về harness (có thể chia nhiều subagent), tận dụng cache, batches, workflow, agents.

**Advisor:** giữ B, thêm quy trình AI cố định do code điều phối. User đã duyệt quy trình hai vai và chốt dòng "Nơi nhận AI" ở GATE 2; các dòng khác là hướng thiết kế, chốt tiếp ở spec và ADR.

| Điểm | Khuyến nghị |
|---|---|
| Quy trình | Code lọc, che, gom cụm → AI **chuyên gia** đề xuất → AI **phản biện** (chỉ giữ, hạ hoặc bỏ) → code kiểm bằng chứng, khoá cấu hình, trùng lặp. Mỗi vai một lượt gọi, không tool. Tách thêm vai khi số đo cho thấy cần |
| Kiến thức harness | Bộ tài liệu chọn lọc trong repo, có phiên bản, URL chính thức, ngày kiểm, bản Claude Code đã đối chiếu. Mỗi lượt chỉ đưa phần liên quan; lệch phiên bản thì cảnh báo |
| Cấu hình đang có | Code đọc và so tại chỗ để không đề xuất trùng; chỉ gửi tên (biến, skill, loại hook, MCP), không gửi giá trị. Chỉ đọc dự án admin cho phép |
| Cache | Đặt phần kiến thức cố định lên đầu. AI core chưa gửi `cache_control`; gateway có hỗ trợ không thì chưa kiểm. Không phải tiền đề |
| Batches | Bản đầu tự chia lô. Message Batches API lưu dữ liệu tới 29 ngày, runner CLI không có đường này, gateway chưa kiểm |
| Dữ liệu lớn | Quét tăng dần theo vị trí đã đọc; quét và gọi AI là hai pha; trần tạm 6 lần gọi mỗi ngày, một lần một lúc, nhường việc dịch |
| Nơi nhận AI | **User chốt:** dùng AI đang cấu hình của app, không có lựa chọn riêng, không tự dừng khi đổi. Advisor từng khuyên ngược lại |
| Che bí mật | Lỗi shell: chỉ gửi trường có cấu trúc trong danh sách cho phép. Prompt: quét mẫu, cắt ngắn, nghi ngờ thì bỏ. Che trước khi ghi DB. G5 nên hiểu là "0 trên bộ mẫu và soát tay" |
| Gom nhóm | Lỗi: khoá chính xác theo môi trường, lệnh, loại lỗi, tên biến. Prompt: chuẩn hoá rồi so độ giống ký tự |
| Loại vướng lạ | Code đếm nhóm "chưa phân loại" và hiện tại chỗ, làm trước lượt mẫu ở 12.8 |
| Đọc WSL | `\\wsl.localhost` trong process con có hạn giờ; distro tắt thì bỏ lượt, không đánh thức; `wsl.exe` là đường lùi |
| Package | Đặt trong tool, có biên import; tách khi làm skill cho member |

**Bổ sung cho mục 5:** `claude-cli` trên máy công ty có thể đi qua gateway công ty, dùng model custom, và hook `UserPromptSubmit` nhận cả nội dung `-p` (`docs/spikes/claude-cli-windows.md`). Prompt hệ thống hiện truyền qua tham số dòng lệnh, nên gói kiến thức dài cần cách truyền khác.

**Phải xong trước lần gọi AI đầu tiên:** danh sách dự án loại trừ; bộ mẫu bí mật giả đạt.

**ADR cần viết (chưa viết):** xem [roadmap.md](roadmap.md), mục "ADR cần viết".

## 13. Nguồn (đọc 2026-12-26)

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

**Chỉ thấy qua kết quả tìm kiếm, chưa đọc trang gốc**
- [W1] [Microsoft: WSL interop](https://learn.microsoft.com/en-us/windows/dev-environment/wsl-interop)
- [W2] [Microsoft: Restrict NTLM, outgoing traffic](https://docs.microsoft.com/en-us/windows/device-security/security-policy-settings/network-security-restrict-ntlm-outgoing-ntlm-traffic-to-remote-servers)
- [W3] [MDN: showDirectoryPicker](https://developer.mozilla.org/en-US/docs/Web/API/Window/showDirectoryPicker)
- [W4] [Can I use: webkitdirectory](https://caniuse.com/mdn-api_htmlinputelement_webkitdirectory)
- [W5] [Claude Code Setup](https://claude.com/plugins/claude-code-setup), [hookify](https://claude.com/marketplace/plugins/hookify)
- [W6] [Microsoft: Basic commands for WSL](https://learn.microsoft.com/en-us/windows/wsl/basic-commands)
