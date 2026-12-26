# Vision: Harness Coach (tên tạm, tool trong Bridge Tools)

- Trạng thái: draft (discovery, chờ GATE 1)
- Ngày: 2026-12-26
- Loại: tool mới trong app "Bridge Tools" (ADR-0017, ADR-0028), slug tạm `harness-coach`

## Nhật ký quyết định

| Ngày | Quyết định | Ai chốt |
|---|---|---|
| 2026-12-26 | Trọng tâm là **harness engineering** (cấu hình quanh Claude Code), không phải dạy viết prompt | user |
| 2026-12-26 | Bot **tự chạy nền** trên session Claude Code của user, tìm chỗ vướng rồi đề xuất | user |
| 2026-12-26 | Người dùng **tự nhập đường dẫn** nguồn transcript; bao được Windows và WSL, tương lai cả Mac | user |
| 2026-12-26 | Yêu cầu trả lời: **member có dùng được không**. Đây là câu hỏi, chưa phải quyết định mở cho member | user |

### Đề xuất, user chưa xác nhận

| Đề xuất | Của ai |
|---|---|
| Tạm dừng Prompt Coach 036–047 | orchestrator |
| Luồng: code lọc tín hiệu (không AI) → che bí mật → AI phân tích theo lô ban đêm, chỉ đoạn quanh tín hiệu → gộp, chỉ báo khi lặp (ngưỡng tạm 3 session) → đề xuất kèm bằng chứng và diff → user duyệt → đếm lại trước/sau | orchestrator |
| Không tự áp dụng; quyền và hook luôn cần duyệt; không chép giá trị bí mật | orchestrator |
| M0 là script đo chỉ đọc, in số đếm; làm trước hai loại: lỗi Bash lặp và prompt lặp | orchestrator |
| Phân biệt thiếu biến môi trường với sai cú pháp shell; không gộp lỗi giữa Windows và WSL | orchestrator |
| Chỉ sửa được đường dẫn khi ngồi ở máy server; member đi đường riêng (mục 7) | strategist |

## 1. Vấn đề

**Lời user:** muốn một con bot "tự động phân tích các session của tôi ở nền, tìm ra điểm gỡ rồi đề xuất". Ví dụ: chạy bash hay lỗi biến môi trường thì cấu hình thêm biến vào `settings.local.json`; một prompt gần giống nhau lặp nhiều lần thì gợi ý làm thành command.

- **Của ai:** user (admin), người dùng Claude Code hằng ngày.
- **Đau ở đâu:** cùng một chỗ vướng lặp lại qua nhiều session. Mỗi lần chỉ mất một chút nên không ai dừng lại sửa tận gốc, và Claude thường tự xoay xở được nên lỗi khó thấy.
- **Đang xoay xở thế nào, mất bao lâu, lặp bao nhiêu lần:** chưa biết. M0 trả lời.

## 2. Người dùng

- **Bản đầu:** admin, trên chính máy chạy app.
- **Member:** chưa có bằng chứng là member dùng Claude Code hay muốn tool này. `docs/product/users.md` không nhắc; vision Prompt Coach chỉ mô tả "đồng nghiệp dùng Claude Code" là người dùng dự kiến. Phải hỏi (câu 4).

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
| Người dùng | Admin | Member, theo mục 7 | Admin xem chỗ vướng của từng member; xếp hạng người |
| Nguồn | Transcript trên máy chạy app: Windows và WSL cùng máy; nhiều nguồn, mỗi nguồn một môi trường | Mac; bộ thu trên máy khác | Session cloud; ổ mạng; máy member qua đường dẫn |
| Loại chỗ vướng | Lỗi shell lặp; prompt lặp | Lệnh hay phải duyệt; hook lỗi; file hay đọc lại; Claude làm sai quy ước lặp lại | Chấm điểm cách viết prompt; chi phí token |
| Loại đề xuất | Biến môi trường, skill, dòng cho `CLAUDE.md` | Quyền, hook (luôn duyệt từng cái) | Tự ghi file cấu hình; nới quyền rộng kiểu cho phép mọi lệnh |
| Áp dụng | Hiện diff và nơi đặt, người dùng tự chép | Lệnh áp dụng chạy trên máy có file | Server ghi thẳng vào repo hay thư mục cấu hình |
| Nhịp chạy | Chạy nền khi máy bật, bù lượt lỡ; có nút chạy ngay | Lịch tuỳ chỉnh | Can thiệp trong lúc session đang chạy |
| Dữ liệu giữ | Mẫu đã chuẩn hoá, số đếm, trích đoạn ngắn đã che, trạng thái đề xuất | Thời hạn giữ tuỳ chỉnh | Bản sao transcript |

## 5. Ràng buộc

**Kỹ thuật**
- Định dạng dòng transcript là **nội bộ, đổi giữa các phiên bản**; tài liệu chính thức cảnh báo script tự đọc có thể vỡ ở bất kỳ bản nào [S1]. Phải nhận ra dòng lạ và báo "không đọc được", không im lặng cho số 0.
- Mặc định Claude Code xoá transcript sau **30 ngày** (`cleanupPeriodDays`, tối thiểu 1) [S2]. Muốn so trước/sau lâu hơn thì phải giữ số đếm riêng.
- Vị trí mặc định là `~/.claude/projects/<project>/<session>.jsonl`, đổi được bằng `CLAUDE_CONFIG_DIR` [S1]. Trên Windows `~/.claude` là `%USERPROFILE%\.claude` [S3]. Claude trong WSL cài và chạy trong distro [S4], nên transcript nằm ở home của distro. Người dùng vừa chạy Windows vừa chạy WSL có **hai nguồn**.
- App chỉ chạy khi laptop bật và đã đăng nhập Windows (`docs/operations/README.md`). "Ban đêm" có thể không bao giờ tới, nên cần chạy bù.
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
- Nơi AI được nhận trích đoạn transcript **chưa được cho phép** (câu 3). Phép gửi nội dung Slack ở ADR-0071 không bao gồm việc này.

**Quan hệ với cái đã có**
- Dùng lại: shell và quyền tool (ADR-0017, 0031), AI core (ADR-0039), chạy nền (ADR-0026), SSE (ADR-0037), kho bí mật (ADR-0040).
- App gọi `claude -p` với `--no-session-persistence` (ADR-0003, dòng 16), nên bot không tự đọc lại lời gọi của chính nó.
- Đợt 2 (136–138) đọc **trạng thái** session và cam kết không lưu nội dung prompt; tool này đọc **nội dung**. Có thể chung phần tìm session, nhưng phải giữ hai cam kết tách nhau.

### Quyết định cũ phải thay nếu làm tool này

| Chỗ | Đang ghi | Đổi thành |
|---|---|---|
| Vision Prompt Coach mục 4, dòng "Nguồn prompt" | "Tự động thu mọi prompt" ngoài phạm vi | Vẫn cấm **gửi mọi prompt lên server**. Cho phép đọc transcript tại chỗ, trên máy của chính người đó |
| Vision Prompt Coach mục 4, dòng "Đơn vị phân tích" | "Phân tích toàn bộ lịch sử / chi phí token" ngoài phạm vi | Phân tích lịch sử thuộc Harness Coach; chi phí token vẫn ngoài |
| Vision Prompt Coach mục 11.1, tín hiệu S4 | Tự động từ transcript ngoài MVP | Chuyển sang Harness Coach, dùng cho chỗ vướng, không dùng để chấm người |
| Roadmap Prompt Coach, story 037 | Không tự parse JSONL vì định dạng không có tài liệu | Chấp nhận rủi ro có kiểm soát ở Harness Coach |
| `docs/product/roadmap.md`, Đợt 4 | "Không mở tool riêng", "Tự động thu toàn bộ nội dung session vẫn ngoài phạm vi" | Mở tool riêng; quyết số phận 036–047 |

Lý do từ chối trước đây (thu toàn bộ, lộ bí mật, cảm giác bị giám sát) vẫn đúng với member. Với admin đọc file của mình trên máy của mình thì phần lớn không còn áp dụng.

## 6. Nguồn dữ liệu: đường dẫn và lựa chọn khác

**Đường dẫn theo môi trường** (user đã chọn cách nhập tay)

| Môi trường | Dạng đường dẫn | Lưu ý |
|---|---|---|
| Windows | `C:\Users\<tên>\.claude\projects` | Trường hợp dễ nhất |
| WSL cùng máy | `\\wsl.localhost\<distro>\home\<tên>\.claude\projects` | Đọc qua ranh giới hai hệ file nên chậm; có thể đánh thức distro đang tắt [W1]. Chạy từ Task Scheduler: chưa kiểm |
| Mac (tương lai) | `/Users/<tên>/.claude/projects` | App hiện chỉ chạy trên Windows, nên cần bộ thu chạy trên Mac |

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
App chạy trên laptop của admin, nên đường dẫn được mở **trên laptop đó**. Member nhập `C:\Users\<member>\...` hay `\\wsl.localhost\...` thì app tìm trên máy admin: không thấy, hoặc thấy nhầm dữ liệu của admin.

### Rủi ro nếu vẫn cho member nhập
- **Đọc file trên laptop admin:** app chạy bằng user Windows của admin. Đường dẫn tuỳ ý thành cửa đọc transcript và file khác của admin; chỉ thông báo "có / không có" cũng đã lộ cấu trúc thư mục.
- **Lộ thông tin xác thực Windows:** mở đường UNC tới máy lạ có thể khiến Windows tự xác thực với máy đó qua NTLM. Microsoft có chính sách chặn NTLM đi ra và nêu nguy cơ relay, dò mật khẩu [W2]. Đây là suy ra từ hiểu biết chung; chưa tìm được trang Microsoft nói thẳng về ca này.

### Ai được nhập, giới hạn thế nào (đề xuất)
1. Chỉ admin, và **chỉ từ chính máy server**, như `/setup` (ADR-0038 mục 5). Lý do: cookie phiên đi dạng rõ trong LAN (ADR-0038, "Hệ quả"); ai lấy được phiên admin cũng không đổi được đường dẫn.
2. Chỉ nhận ổ đĩa cục bộ và đúng hai host `wsl.localhost`, `wsl$`. Từ chối mọi UNC khác **trước khi chạm hệ file**, vì chỉ kiểm "có tồn tại" cũng đủ gây xác thực.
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
- (e) vẫn gửi trích đoạn tới AI mà Claude Code của member đang dùng, tức cùng nơi session đó đã đi qua. Bản cài Claude Code không bảo đảm máy có Node, nên phải kiểm trước khi chọn cách đóng gói bộ thu.
- (c), (b) và (a2) vẫn khiến admin có thể đọc DB trên máy mình. Phải nói thẳng với member, không hứa "admin không xem được".

**Khuyến nghị:** MVP cho admin → đưa cùng bộ lọc cho 1–2 member theo cách (e) → chỉ làm (c) khi có nhu cầu gộp theo team và member đồng ý.

### Phải đặt vào kiến trúc từ đầu
1. **Bộ thu tách khỏi server:** đọc transcript, chuẩn hoá, che bí mật; không cần DB, web hay đăng nhập. Chạy được một mình trên Windows, WSL, Mac.
2. **Hợp đồng là "tín hiệu đã lọc", có phiên bản**, không phải transcript. Các bước sau không bao giờ cần file gốc.
3. **Che bí mật nằm trong bộ thu**, trước khi dữ liệu rời máy nguồn.
4. Mỗi tín hiệu mang **chủ sở hữu, nguồn, môi trường** (Windows / WSL kèm distro / Mac) ngay từ dòng đầu tiên. Bản đầu chủ sở hữu luôn là admin.
5. Đề xuất là **diff kèm nơi đặt**, không giả định server ghi được file.

## 8. Dữ kiện / Giả định / Cần kiểm chứng

### Dữ kiện
1. Các quyết định trong Nhật ký (lời user, 2026-12-26).
2. App chạy trên laptop Windows của admin, member vào qua LAN HTTP: ADR-0038, `docs/product/users.md`.
3. Vị trí, thời hạn, tính nội bộ của transcript; cách `env`, skill, hook hoạt động: [S1]–[S9].
4. Claude Code đã có công cụ trùng một phần (mục 9): [S10], [S11].
5. Lần đo ở story 172, gateway báo model không phải Claude (spec `docs/features/173-admin-source-settings/spec.md`, mục Kỹ thuật).

### Giả định

| # | Giả định | Rủi ro | Cách kiểm |
|---|---|---|---|
| A1 | Có đủ chỗ vướng lặp để đáng làm tool | **Cao** | M0: script đếm trên 30 ngày, theo G1 |
| A2 | Công cụ có sẵn chưa đủ | **Cao** | User chạy `/insights`, `/doctor`, `/fewer-permission-prompts` một lần trước khi xây; ghi chỗ nào còn thiếu |
| A3 | Code lọc được tín hiệu mà ít báo nhầm (test đỏ khi làm TDD không phải chỗ vướng; "tiếp tục" không phải prompt lặp) | **Cao** | M0: user xem tay 20 mẫu, đếm đúng/sai |
| A4 | Định dạng transcript đủ ổn định | **Cao** | M0 in tỉ lệ dòng nhận ra theo `version`; đường lùi là hook |
| A5 | Che bí mật đủ tốt để gửi AI | **Cao** | Mẫu có bí mật giả; ưu tiên chỉ gửi tên biến, dạng lỗi, lệnh đã chuẩn hoá |
| A6 | Task Scheduler đọc được `\\wsl.localhost` | **Cao** nếu user dùng WSL | Chạy thử một task tạm trên máy thật, cả khi distro tắt |
| A7 | Áp dụng xong thì chỗ vướng giảm | Trung bình | G3 |
| A8 | Member dùng Claude Code và muốn tool này | Thấp ở MVP, cao khi mở rộng | Hỏi 1–2 member |

### Cần kiểm chứng
- User chạy Claude Code ở đâu: cmd, WSL hay cả hai; có đặt `CLAUDE_CONFIG_DIR` hay đổi `cleanupPeriodDays` không.
- Phiên bản Claude Code trên máy user và cấu trúc transcript của bản đó, nhất là dấu hiệu từ chối quyền và bị ngắt.
- `webkitdirectory` trên HTTP; hành vi UNC và NTLM; `\\wsl.localhost` trên trang gốc của Microsoft. Phiên này không mở được MDN và Microsoft Learn.
- Message Batches: spec 173 để ngoài MVP; chưa biết gateway có hỗ trợ không. Gọi thường vào ban đêm là đủ.

## 9. Phản biện

1. **Đã có sẵn nhiều phần.** `/insights` phân tích session gần đây trên máy, nêu chỗ vướng và gợi ý, tối đa 200 session mới mỗi lần chạy [S10]. `/fewer-permission-prompts` quét transcript để đề xuất danh sách cho phép; `/doctor` kiểm cấu hình và đề xuất cách sửa; `/update-config` sửa settings theo lời mô tả, kể cả đặt biến môi trường [S11]. Marketplace có thêm plugin gợi ý hook, skill [W5]. Phần Harness Coach thêm được chỉ là: **chạy nền, nhớ lâu hơn 30 ngày, chỉ báo khi lặp, đo trước/sau, tách Windows và WSL**. Nếu user không cần các điểm này thì **không nên xây**.
2. **Nên làm nhỏ hơn trước.** Thứ tự rẻ nhất: chạy các lệnh có sẵn → script M0 → nếu G1 đạt, một skill đọc kết quả script và đề xuất ngay trong Claude Code. Skill này cũng là cách (e) cho member. Chỉ đưa vào app khi cần chạy nền và đo dài hạn. Đánh đổi: bản nhỏ chưa đúng ý "tự chạy nền" của user.
3. **Ví dụ biến môi trường có thể dẫn tới sửa sai.** Nhiều lỗi kiểu này do sai cú pháp shell (`$env:X`, `%X%`, `$X`), do `export` không giữ qua lệnh sau, hoặc do Windows và WSL khác nhau. Thêm vào `settings.local.json` không sửa được các ca đó. Bot phải được quyền nói "không rõ nguyên nhân".
4. **Lỗi không đồng nghĩa với chỗ vướng.** Claude thử, lỗi, rồi tự sửa trong vài giây là bình thường. Nên xếp hạng theo số lần lặp và số lượt mất thêm, không theo số lỗi.
5. **Thêm cấu hình cũng có giá.** Mỗi skill hay dòng `CLAUDE.md` chiếm thêm ngữ cảnh. Bot chỉ biết thêm sẽ làm harness phình; về sau cần cả đề xuất gỡ bỏ.
6. **Rủi ro lớn nhất về an toàn** là nội dung độc trong transcript biến thành đề xuất trông hợp lý mà user duyệt theo thói quen. Vì vậy quyền và hook để giai đoạn 2, và luôn kèm nguồn gốc của bằng chứng.
7. **Tên và ranh giới:** hai tool "coach" dễ lẫn. Nếu dừng hẳn Prompt Coach thì nên nói rõ là thay thế, tránh để 12 story treo.

## 10. Đề xuất thuật ngữ (chưa thêm vào `ubiquitous-language.md`)

| Thuật ngữ | Code (đề xuất) | Định nghĩa |
|---|---|---|
| Nguồn session | `SessionSource` | Một thư mục transcript, thuộc một người và một môi trường |
| Tín hiệu | `FrictionSignal` | Một lần vướng đã lọc và che, không có AI |
| Chỗ vướng | `FrictionPattern` | Nhóm tín hiệu cùng mẫu, cùng môi trường, lặp qua nhiều session |
| Đề xuất harness | `HarnessSuggestion` | Thay đổi cấu hình kèm bằng chứng, diff, nơi đặt; trạng thái chờ / đã áp dụng / bỏ qua |

## 11. Câu hỏi mở cho GATE 1

Chặn quyết định:
1. **Claude Code của bạn chạy ở đâu:** cmd/PowerShell, WSL, hay cả hai? Có đặt `CLAUDE_CONFIG_DIR` không? *Nếu có WSL thì phải kiểm A6 trước.*
2. **Đã thử `/insights`, `/doctor`, `/fewer-permission-prompts` chưa, còn thiếu gì?** *Khuyến nghị: thử trước, song song với M0.*
3. **Trích đoạn transcript đã che được gửi tới AI nào:** Claude CLI của bạn (cùng nơi session đã đi qua, nếu cùng tài khoản) hay gateway LiteLLM? *Khuyến nghị: Claude CLI cho session của bạn. M0 không gọi AI nên không bị chặn.*
4. **Member:** đồng ý MVP chỉ admin, member đi theo cách (e) sau không? Có member nào đang dùng Claude Code và muốn thử không?
5. **Prompt Coach 036–047:** tạm dừng, huỷ hẳn, hay giữ song song? *Khuyến nghị: tạm dừng, quyết lại sau M0.*

Không chặn M0:
6. Đồng ý chỉ sửa đường dẫn khi ngồi ở máy server không?
7. Ngưỡng 3 session và các ngưỡng G1–G4 có hợp lý không? *Khuyến nghị: chốt sau khi có số M0.*
8. Sau khi duyệt, bạn tự chép diff hay muốn có lệnh áp dụng? *Khuyến nghị: tự chép ở MVP.*
9. Có dự án nào **không** được phân tích (vd. dữ liệu khách hàng) không?

## 12. Nguồn (đọc 2026-12-26)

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
