# Campaign session-coach
- Mục tiêu: xong MVP tool session-coach theo `docs/product/tools/session-coach/roadmap.md` (kế hoạch mới 2026-12-27: 200–214; 215, 216 sau MVP).
- Trạng thái: **đang chạy** theo kế hoạch mới (user duyệt 2026-12-27: "Duyệt, mở phiên code"), gồm AI đọc trích đoạn đã che của ba loại câu và hỏi lại một lần khi AI của app đổi nơi nhận.
- Quyền uỷ: toàn bộ (user 2026-12-26: "Tôi cho orchestrator toàn quyền") — tự duyệt mọi GATE của skill con, gồm spec, ADR, design, `pnpm e2e:lock`, và khoá lại e2e 088, 145 khi 204f buộc phải đổi danh sách sidebar; ghi một dòng ở "Cần user xác nhận". Theo đề nghị user đã đồng ý, vẫn hỏi: bảo mật vượt vision, thêm dependency, đổi phạm vi, và các mục khác thuộc nhóm "Phải hỏi user" của `/advise`. Không bao gồm bỏ review. Nhắc lại 2026-12-26 khi bắt đầu chạy: "từ giờ tới điểm dừng tôi không can thiệp … không cần tôi approved gì, orchestrator toàn quyền kể cả lock e2e", và muốn thấy các quyết định đã tự chốt khi quay lại.
- Nhịp: tự động, chạy liền (0 phút) tới điểm dừng (user 2026-12-26: "Chạy cho tới điểm dừng"). Điểm dừng là mục của user hoặc của phiên kia; tới đó thì commit, push, báo user, không hẹn giờ. Mỗi story một phiên Duet mới (user 2026-12-26): xong một mục thì bàn giao, phiên điều phối mở phiên kế.
- Nhánh: `claude/great-pasteur-kgrnv5` · PR: #57, dùng chung cho cả kế hoạch và code (user 2026-12-26: "chạy /campaign resume session-coach PR 57"), CI của PR chạy e2e. User tự merge.
- Điều kiện dừng: điểm dừng 1 và hai cổng dùng thật bên dưới; verify đỏ 3 vòng; vượt phạm vi bảo mật ở vision; thêm dependency; tới mục của user hoặc của phiên kia.

## Hai phiên
Luật bàn giao, chỗ dễ đụng và cách verify: roadmap, mục "Tách b và f". Trước mỗi mục: pull, xem mục đó đã có ai làm chưa. Biết mình là phiên nào bằng cách thử mở Chromium của Playwright.
- **Mục `b`:** Claude Duet (không Chromium), gồm 200b (user 2026-12-26); user bảo thì Claude Code cũng làm được.
- **Mục `f`:** Claude Code, vì cần Chromium. Mục `f` đầu tiên của mỗi đợt chạy `pnpm verify` trước khi sửa gì.
- **Gặp mục của phiên kia:** commit, push, dừng, báo user mục kế và phiên nào chạy.

## Thứ tự
Mọi mục code chạy bằng `/feature <số>`.

| # | Mục | Phiên | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | 200b đọc session, lệnh `session-scan` | duet | ✅ | commit `docs(200): đóng story` |
| 2 | 201b rút tín hiệu, che, gom nhóm | duet | ✅ | commit `docs(201): đóng story` |
| 2a | Vòng sửa bộ lọc 1 | duet | ✅ | commit `docs(201): vòng sửa bộ lọc 1` |
| – | Điểm dừng 1 cũ: chạy lại, chấm 20 mẫu | user | **bỏ** (kế hoạch mới) | |
| 3 | Duyệt kế hoạch mới và mức AI được đọc | user | ✅ 2026-12-27 | |
| 4 | 211b dòng thời gian, mức thường gặp | duet | ✅ | commit `docs(211): đóng story` |
| 5 | 212b hồ sơ session đã che | duet | ✅ | commit `docs(212): đóng story` |
| 6 | 203b AI soi một session, lệnh `session-review` | duet | ✅ | commit `docs(203): đóng story` |
| 7 | **Điểm dừng 1:** chọn dự án, chạy lệnh cho ba session, trả lời từng phát hiện | user | **kế tiếp** | |
| 8 | 204b nguồn session, dự án được phép, API | duet | chờ (7) | |
| 9 | 205b quét nền | duet | chờ | |
| 10 | 202b gói kiến thức, cấu hình đang có | duet | chờ (7) | |
| 11 | 206b soi nền | duet | chờ (9, 10) | |
| 12 | 207b API phát hiện | duet | chờ | |
| 13 | 214b API danh sách session, soi theo yêu cầu | duet | chờ (11) | |
| 14 | 204f màn nguồn session | Claude Code | chờ (8) | |
| 15 | 205f tình trạng quét | Claude Code | chờ (9, 14) | |
| 16 | 207f trang phát hiện | Claude Code | chờ (12, 15) | |
| 17 | 214f chọn session để soi | Claude Code | chờ (13, 16) | |
| 18 | **Cổng dùng thật 1:** ít nhất hai tuần | user | chờ (17) | |
| 19 | 208b đo trước/sau | duet | chờ (12), không cần chờ 18 | |
| 20 | 209b nhớ quyết định cũ | duet | chờ (19) | |
| 21 | 208f kết quả trước/sau | Claude Code | chờ (18, 20) | |
| 22 | **Cổng dùng thật 2:** khoảng một tháng | user | chờ | |

210 bỏ; 215b, 216b làm sau cổng 1, ngoài MVP.

## Hẹn kế
Không hẹn. Mỗi story một phiên, phiên điều phối mở phiên kế.

## Cho mục 7 (điểm dừng 1) và mục 8 (204b)
- Lệnh chưa chạy trên Windows, WSL hay session thật, chưa gọi AI thật. User chạy ba session, trả lời từng phát hiện bằng số thứ tự và một trong bốn câu; ghi số đếm vào spec 203, mục "Kết quả điểm dừng 1", không chép nội dung.
- Thấy che thiếu: thêm một câu bịa tương tự vào `domain/testing/spoken-samples.ts` rồi sửa. Phát hiện sai: xem lý do ở lời dặn (`coach-prompts.ts`) trước, rồi tới phần kiểm (`check-findings.ts`). Tối đa hai vòng sửa, không đạt MT1, MT2 thì dừng tool (vision).
- `main` có migration 0052, nhánh này tới 0051: app của user chạy bản `main` mới thì lệnh từ chối. Gộp `main` vào nhánh trước khi làm mục 8.
- 204b dùng lại `findSetup`, `parseAllowedProject`; hợp đồng ở spec 203, mục "Hợp đồng cho story sau".
- Repo công khai: không đưa câu của hook, tên dự án, câu trong session thật vào code, test, docs, PR.

## Cần user trả lời
- Trước mục 7: dự án nào cho AI đọc trước.

## Cần user xác nhận cuối chiến dịch
- 200b: code đi chung PR #57 thay vì merge kế hoạch trước rồi mở nhánh mới.
- 200b: cài gói của repo ở phiên cloud (`pnpm install --frozen-lockfile`), không thêm dependency. User đã cho phép việc này cho 211, 212, 203 (2026-12-27: "Cho cài").
- 200b: lõi đọc là context riêng `session-reading`, không gộp vào `coaching` như lộ trình đề xuất. ADR-0080 tự đặt Accepted.
- 200b: UNC tới máy khác bị từ chối ngay ở lệnh đo, không đợi 204; ổ mạng đã gán chữ cái thì chưa chặn được.
- 200b: lệnh in thêm tên loại dòng lạ và entrypoint (giá trị biết trước), ngoài số đếm, thời gian và phiên bản mà lộ trình cho phép.
- 200b: chỉ tính 30 ngày gần đây (`--days`); chỉ nhận file tên là id session; lọc dòng chép theo `uuid` là giả định, lệnh in số để thấy khi nó sai.
- 200b: lệnh vẫn đọc khi distro tắt, có thể làm distro chạy lên; bot nền (205) thì bỏ lượt.
- 200b: đã đọc được transcript thật ở WSL (2026-12-27); transcript của Windows và chạy từ Task Scheduler thì chưa thử.
- 201b: ADR-0081 tự đặt Accepted. Lỗi shell chỉ giữ mã và nhãn; prompt được che, cắt 160 ký tự, còn nghi thì bỏ. Bộ che không bảo đảm tuyệt đối, giới hạn ghi ở ADR mục 4.
- 201b: lỗi test, lint, build và lệnh tìm, dò file không tính là chỗ vướng, trừ khi thiếu lệnh, sai cú pháp shell hoặc thiếu biến môi trường.
- 201b: prompt giống nhau từ 0,8 về mặt chữ là một nhóm; câu dưới 2 từ có nghĩa thì bỏ; prompt do script gửi tính riêng.
- 201b: lệnh ghi được file (`--samples`, `--signals`) vào `.session-coach` trong thư mục người dùng; mở một ngoại lệ ở luật L20.
- Vòng sửa 1: câu đánh dấu "hook chạy hộ" khai ở `.session-coach/hook-runs.json` trên máy user, vì repo công khai. Chưa khai thì chỉ đếm chung.
- Vòng sửa 1: hook chạy hộ và đỏ xét như lệnh đỏ thường. Lệnh bị từ chối đếm riêng, không tính vào G1.
- Vòng sửa 1: file mẫu có thêm câu của hook (che như prompt) và một dòng của lỗi chưa hiểu (chỉ giữ từ chung). ADR-0081 sửa mục 3, thêm mục 8.
- Vòng sửa 1: mỗi lần chạy `--samples` là một file mới. Hợp đồng tín hiệu lên `version` 2.
- 211b: ADR-0084 tự đặt Accepted. Xếp session đáng soi theo phút đọng, không theo độ lệch như vision viết (vision 12.4 đã sửa): chỗ nghẽn có ở mọi session vẫn đứng đầu.
- 211b: chỗ nào log không nói rõ thì ghi "chưa rõ" hoặc bỏ số. Cái mất: ít việc có số tới lúc tạo PR hơn, ví dụ "làm A rồi B" trong một câu.
- 211b: các ngưỡng (chờ một lệnh từ 5 phút và 15%, chờ agent từ 10 phút và 30%, đỏ từ 3 lần, nghỉ sau 30 phút) là số tự đặt, chỉnh sau điểm dừng 1.
- 211b: thêm loại "chờ tool khác" (web, MCP). Chưa tìm câu có vẻ là lời sửa của user, để 212.
- 212b: ADR-0085 tự đặt Accepted. Trong ba loại câu, chữ Latinh chỉ giữ từ biết trước, tên riêng và từ lạ thành nhãn; câu có từ khoá bí mật thì bỏ cả câu. Vẫn không bảo đảm tuyệt đối, giới hạn ghi ở ADR mục 5: nhất là tên khách hàng gõ chữ thường.
- 212b: một dòng, một file agent, hay một lệnh ở dự án không được phép là loại cả session. Cái mất: session có mở file dự án khác thì không soi được; worktree đặt ngoài thư mục dự án phải khai thêm.
- 212b: file agent không đọc được (hỏng, quá cũ) cũng làm session bị loại, vì không kiểm được.
- 212b: trần 24 000 ký tự một hồ sơ; vượt thì bỏ câu Claude trước, giữ lời sửa của user tới cuối. Các con số trần là tự đặt.
- 212b: hồ sơ kèm tối đa 12 câu ngắn của user ở session khác, cũng chỉ trong dự án được phép, để thấy lời nhắc lặp lại.
- 203b: ADR-0082 tự đặt Accepted. Hai lượt AI; người phản biện bác hoặc không nhắc tới thì phát hiện bị bỏ; lượt phản biện hỏng thì không có kết quả nào.
- 203b: context riêng `coaching`. Chỗ khai dự án và từ riêng là file chữ `review-setup.txt` trên máy admin, tool điền sẵn; chưa có màn hình.
- 203b: bản xem trước chỉ được xoá bớt chữ. Lượt AI thứ hai gửi thêm lời của AI lượt một, admin không xem trước phần này.
- 203b: hỏi lại khi đổi cả model, địa chỉ hay key, không chỉ khi đổi provider. Để biết, lệnh đọc (chỉ đọc) phần định tuyến trong cài đặt Claude Code của user. Đăng nhập CLI bằng tài khoản khác thì tool không biết.
- 203b: từ 3 session cùng gặp mới gọi là lặp lại; mới thấy một lần thì cách sửa cho CLAUDE.md, skill, agent, env ghi là "để dành".
- 203b: không bao giờ khuyên hook, quyền, cài thêm, link, bỏ test hay bỏ kiểm; phát hiện có những thứ đó bị bỏ cả.
- 203b: `--delete` giữ file cài đặt và sổ ghi các lần gửi.
- Replan 2026-12-27: bỏ mốc G1 và file `--signals` làm đầu vào cho AI; code cũ giữ nguyên tới 205.

## Việc user phải làm tay
- Mục 7, 18, 22. Nên chạy `/insights` một lần trước mục 7 để so.
