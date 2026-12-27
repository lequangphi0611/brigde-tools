# Campaign session-coach
- Mục tiêu: xong MVP tool session-coach theo `docs/product/tools/session-coach/roadmap.md` (kế hoạch mới 2026-12-27: 200–214; 215, 216 sau MVP).
- Trạng thái: **DỪNG, chờ user duyệt kế hoạch mới** (viết lại 2026-12-27: AI tự tìm điểm nghẽn từ nhận task tới PR). Không chạy mục nào dưới đây trước khi user duyệt. Quyền uỷ bên dưới không thay cho lần duyệt này vì phạm vi và dữ liệu gửi AI đã đổi.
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
| 3 | **Duyệt kế hoạch mới** và mức AI được đọc | user | **tới lượt user** | |
| 4 | 211b dòng thời gian, mức thường gặp | duet | chờ (3) | |
| 5 | 212b hồ sơ session đã che | duet | chờ (4) | |
| 6 | 203b AI soi một session, lệnh `session-review` | duet | chờ (5) | |
| 7 | **Điểm dừng 1:** chọn dự án, chạy lệnh cho ba session, trả lời từng phát hiện | user | chờ (6) | |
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
Không hẹn, chờ user duyệt (mục 3).

## Cho mục 4, 5, 6 (211b, 212b, 203b)
- User duyệt rồi thì trước tiên cập nhật các docs ở cuối roadmap, rồi mới mở 211b.
- 211b: dùng lại `tool-refusal.ts`, `shell-command.ts`, `shell-error.ts` để biết lệnh xanh, đỏ hay chưa rõ; không chắc thì ghi "chưa rõ", không đoán. Lệnh và agent chạy nền: thời gian của lời gọi không phải thời gian chạy.
- 212b: dự án được phép kiểm trên `{ project, cwd }` của **mọi dòng** trong session, khớp theo đoạn đường dẫn, mục không khớp gì thì báo. Bộ che của 201 phải mở lại nhiều vòng vì sửa chỗ này hở chỗ khác: mỗi câu lọt thành một ca trong `domain/testing/secret-samples.ts`.
- 203b: gửi đúng file user đã xem; số hiện cho user do code tính; không đọc file `--signals`.
- Repo công khai: không đưa câu của hook, tên dự án, câu trong session thật vào code, test, docs, PR.

## Cần user trả lời
- Mục 3: duyệt kế hoạch mới; AI được đọc trích đoạn đã che tới đâu; AI của app đổi nơi nhận thì có hỏi lại không.
- Trước mục 7: dự án nào cho AI đọc trước.

## Cần user xác nhận cuối chiến dịch
- 200b: code đi chung PR #57 thay vì merge kế hoạch trước rồi mở nhánh mới.
- 200b: cài gói của repo ở phiên cloud (`pnpm install --frozen-lockfile`), không thêm dependency.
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
- Replan 2026-12-27: bỏ mốc G1 và file `--signals` làm đầu vào cho AI; code cũ giữ nguyên tới 205.

## Việc user phải làm tay
- Mục 3, 7, 18, 22. Nên chạy `/insights` một lần trước mục 7 để so.
