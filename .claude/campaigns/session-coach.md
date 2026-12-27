# Campaign session-coach
- Mục tiêu: xong MVP tool session-coach theo `docs/product/tools/session-coach/roadmap.md` (200–210).
- Trạng thái: **vẫn ở điểm dừng 1** (2026-12-27): user đã chạy ở WSL, bộ lọc gạt nhầm nhiều nên sửa một vòng (`rulesVersion` 2). Chờ user chạy lại và chấm.
- Quyền uỷ: toàn bộ (user 2026-12-26: "Tôi cho orchestrator toàn quyền") — tự duyệt mọi GATE của skill con, gồm spec, ADR, design, `pnpm e2e:lock`, và khoá lại e2e 088, 145 khi 204f buộc phải đổi danh sách sidebar; ghi một dòng ở "Cần user xác nhận". Theo đề nghị user đã đồng ý, vẫn hỏi: bảo mật vượt vision, thêm dependency, đổi phạm vi, và các mục khác thuộc nhóm "Phải hỏi user" của `/advise`. Không bao gồm bỏ review. Nhắc lại 2026-12-26 khi bắt đầu chạy: "từ giờ tới điểm dừng tôi không can thiệp … không cần tôi approved gì, orchestrator toàn quyền kể cả lock e2e", và muốn thấy các quyết định đã tự chốt khi quay lại.
- Nhịp: tự động, chạy liền (0 phút) tới điểm dừng (user 2026-12-26: "Chạy cho tới điểm dừng"). Điểm dừng là mục của user hoặc của phiên kia; tới đó thì commit, push, báo user, không hẹn giờ. Mỗi story một phiên Duet mới (user 2026-12-26): xong một mục thì bàn giao, phiên điều phối mở phiên kế.
- Nhánh: `claude/great-pasteur-kgrnv5` · PR: #57, dùng chung cho cả kế hoạch và code (user 2026-12-26: "chạy /campaign resume session-coach PR 57"), CI của PR chạy e2e. User tự merge.
- Điều kiện dừng: hai điểm dừng và cổng dùng thật bên dưới; verify đỏ 3 vòng; vượt phạm vi bảo mật ở vision; thêm dependency; tới mục của user hoặc của phiên kia.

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
| 3 | **Điểm dừng 1:** chạy lệnh trên máy thật, xem 20 mẫu | user | đã chạy WSL 2026-12-27, chưa chấm | |
| 3a | Vòng sửa bộ lọc 1: tách kết quả hook, đếm quyền và sai tham số, file mẫu cho lỗi chưa hiểu, tự sửa đường dẫn WSL | duet | ✅ | commit `docs(201): vòng sửa bộ lọc 1` |
| 3b | **Điểm dừng 1, chạy lại:** khai câu của hook, chạy lại WSL, chấm | user | **tới lượt user** | |
| 4 | 202b kiến thức harness, cấu hình đang có | duet | chờ (3b) | |
| 5 | 203b hai vai AI, lệnh `session-trial` | duet | chờ | |
| 6 | **Điểm dừng 2:** chạy lệnh, chấm 10 đề xuất | user | chờ (cần danh sách dự án loại trừ) | |
| 7 | 204b nguồn session, API | duet | chờ (6) | |
| 8 | 205b quét nền | duet | chờ | |
| 9 | 206b phân tích nền | duet | chờ | |
| 10 | 207b API đề xuất | duet | chờ | |
| 11 | 204f màn nguồn session | Claude Code | chờ (7) | |
| 12 | 205f tình trạng quét | Claude Code | chờ (8, 11) | |
| 13 | 207f trang đề xuất | Claude Code | chờ (9, 10, 12) | |
| 14 | **Cổng dùng thật 1:** ít nhất hai tuần | user | chờ (13) | |
| 15 | 208b đo trước/sau | duet | chờ (10), không cần chờ 14 | |
| 16 | 209b nhớ quyết định cũ | duet | chờ (15) | |
| 17 | 210b nhóm chưa phân loại | duet | chờ (10) | |
| 18 | 208f kết quả trước/sau | Claude Code | chờ (14, 15, 16) | |
| 19 | 210f màn nhóm chưa phân loại | Claude Code | chờ (17) | |
| 20 | **Cổng dùng thật 2:** khoảng một tháng | user | chờ | |

## Hẹn kế
Không hẹn, chờ kết quả mục 3b của user.

## Cho mục 4, 5 (202b, 203b), từ review 201b
- Trước khi làm gì: có kết quả điểm dừng 1 của user (dòng số đếm, số mẫu đúng / báo nhầm). Báo nhầm nhiều thì sửa bộ lọc một vòng trước 202b, tăng `RULES_VERSION`.
- 203 bỏ qua nhóm `refused_call` (MVP chỉ đếm).
- 203 đọc file `--signals`: kiểm schema, từ chối `version` lạ (đang là 2), che lại trích đoạn, ghi ra đúng nội dung sắp gửi AI cho user soát. Mặc định không gửi nhóm `viaSdk`; không gửi `project`, `session`.
- Loại trừ dự án: truyền `isExcluded({ project, cwd })` vào `ExtractSignals`; khớp tiền tố theo đoạn đường dẫn, mục không khớp gì thì báo (spec 201, "Hợp đồng API").

## Cần user trả lời
- Trước mục 6: dự án nào không được phân tích.
- Không chặn: chuyển phép thử cache của story 139 sang sau 203 không.

## Cần user xác nhận cuối chiến dịch
- 200b: code đi chung PR #57 thay vì merge kế hoạch trước rồi mở nhánh mới.
- 200b: cài gói của repo ở phiên cloud (`pnpm install --frozen-lockfile`), không thêm dependency.
- 200b: lõi đọc là context riêng `session-reading`, không gộp vào `coaching` như lộ trình đề xuất. ADR-0080 tự đặt Accepted.
- 200b: UNC tới máy khác bị từ chối ngay ở lệnh đo, không đợi 204; ổ mạng đã gán chữ cái thì chưa chặn được.
- 200b: lệnh in thêm tên loại dòng lạ và entrypoint (giá trị biết trước), ngoài số đếm, thời gian và phiên bản mà lộ trình cho phép.
- 200b: chỉ tính 30 ngày gần đây (`--days`); chỉ nhận file tên là id session; lọc dòng chép theo `uuid` là giả định, lệnh in số để thấy khi nó sai.
- 200b: lệnh vẫn đọc khi distro tắt, có thể làm distro chạy lên; bot nền (205) thì bỏ lượt.
- 200b: chưa có transcript thật để đối chiếu và chưa chạy trên Windows; lần chạy ở mục 3 là lần kiểm đầu tiên.
- 201b: ADR-0081 tự đặt Accepted. Lỗi shell chỉ giữ mã và nhãn; prompt được che, cắt 160 ký tự, còn nghi thì bỏ. Bộ che không bảo đảm tuyệt đối, giới hạn ghi ở ADR mục 4.
- 201b: lỗi test, lint, build và lệnh tìm, dò file không tính là chỗ vướng, trừ khi thiếu lệnh, sai cú pháp shell hoặc thiếu biến môi trường.
- 201b: prompt giống nhau từ 0,8 về mặt chữ là một nhóm; câu dưới 2 từ có nghĩa thì bỏ; prompt do script gửi tính riêng.
- 201b: `G1 … enough=yes` chỉ là đủ ứng viên; G1 đạt khi user chấm đúng ít nhất 3 mẫu.
- 201b: lệnh ghi được file (`--samples`, `--signals`) vào `.session-coach` trong thư mục người dùng; mở một ngoại lệ ở luật L20.
- 201b: thêm `--signals` cho 203 dù điểm dừng 1 chưa cần.
- Vòng sửa 1: câu đánh dấu "hook chạy hộ" khai ở `.session-coach/hook-runs.json` trên máy user, vì repo công khai. Chưa khai thì chỉ đếm chung.
- Vòng sửa 1: hook chạy hộ và đỏ xét như lệnh đỏ thường. Lệnh bị từ chối đếm riêng, không tính vào G1.
- Vòng sửa 1: file mẫu có thêm câu của hook (che như prompt) và một dòng của lỗi chưa hiểu (chỉ giữ từ chung). ADR-0081 sửa mục 3, thêm mục 8.
- Vòng sửa 1: mỗi lần chạy `--samples` là một file mới. Hợp đồng tín hiệu lên `version` 2.

## Việc user phải làm tay
- Mục 3, 6, 14, 20.
- PR #50 (Mac mini) và `main` trùng số ADR-0074: bên merge sau đổi số.
