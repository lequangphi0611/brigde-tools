# Campaign slack-catchup
- Mục tiêu: xong MVP tool slack-catchup theo `docs/product/tools/slack-catchup/roadmap.md` (170–178).
- Quyền uỷ: toàn bộ (user 2026-12-23) — tự duyệt mọi GATE của skill con, kể cả `pnpm e2e:lock` cho e2e của story trong danh sách. Bảo mật: chỉ trong phạm vi đã chốt ở vision; vượt ra thì hỏi. User nhắc lại 2026-12-24: orchestrator được duyệt spec, ADR, design, khoá e2e vì user không duyệt ngay được. Gồm cả sửa và khoá lại e2e của story ngoài danh sách khi mục `f` buộc phải đổi (user: "Đồng ý. Tôi nhớ tôi giao toàn quyền cho bạn rồi"): tự làm, ghi một dòng ở "Cần user xác nhận", không dừng hỏi. Các mục khác thuộc nhóm "Phải hỏi user" của `/advise` vẫn hỏi.
- Nhịp: tự động, chạy liền (user 2026-12-24, thay "story `f` do user tự bấm"): chạy tới khi gần hết usage thì commit, push, hẹn giờ lúc usage hồi. Đo usage: `list_events` của chính phiên, kind `rate_limit_event`.
- Nhánh: các mục `f` làm ở **claude/friendly-cray-olvskd** (phiên Claude Code chỉ được push nhánh này; đã fast-forward từ brave-ptolemy tại 5764b9c). Các mục `b` ở claude/brave-ptolemy-oejcix · PR: #47 (user yêu cầu mở 2026-12-23; user quyết lúc merge)
- Điều kiện dừng: verify đỏ 3 vòng; vượt phạm vi bảo mật; thêm dependency; tới mục "cần user" hoặc mục của phiên kia.

## Hai phiên (quy ước tạm, chỉ cho chiến dịch này; không chép vào CLAUDE.md, skill hay docs)
Trước mỗi mục: `git pull` nhánh trên. Biết mình là phiên nào bằng cách thử mở Chromium của Playwright.
- **Claude duet (không Chromium): mục `b`.** Chạy liền, không chờ. Verify = `pnpm typecheck && pnpm test && pnpm e2e:lock:check`; e2e để CI của PR #47 chạy sau khi push; xem kết quả CI trước khi đóng mục, PR không còn mở thì ghi "e2e chưa chạy" vào Workflow log. Không đụng `e2e/`. Bước design, e2e, dùng thử của `/feature` bỏ qua. Spec phải có mục "Hợp đồng API" cho `f`.
- **Claude Code (có Chromium): mục `f`.** User gõ `/campaign resume slack-catchup`. Mục `f` đầu tiên của mỗi đợt: chạy `pnpm verify` trước khi sửa gì, để bắt lỗi e2e do các mục `b` gây ra. Đủ design, e2e, `user-tester`, chụp màn gửi user.
- **Gặp mục không thuộc phiên mình:** commit, push, dừng, không hẹn giờ. Báo user: vừa xong gì, mục kế, phiên nào chạy, lệnh cần gõ, và in lại các mục còn lại theo thứ tự.

- Đổi số (user đồng ý 2026-12-23): story 145–153 → 170–178, ADR 0061–0063 → 0070–0072 vì trùng PR #46; commit đóng trong bảng là commit cũ, mang số cũ.
- Đổi số migration (phiên điều phối quyết 2026-12-24, đã báo user): 0047–0049 → **0048–0050** khi gộp `main`, vì PR #49 (Todo 159) merge trước và giữ 0047. Commit cũ mang số cũ. **Từ lúc deploy bản thử lên `app.db` thật thì 0048–0050 là số chốt, không đổi nữa:** trước khi deploy, `git fetch` và kiểm `main` vẫn ở 0047 (đúng lúc 2026-12-24 22:20 UTC); PR khác lấy từ 0051, hoặc merge #47 trước rồi mới deploy. `app.db` nào đã chạy nhánh này với số cũ thì bản mới **không mở được** (`migration_failed`, dữ liệu còn nguyên, không bỏ sót âm thầm): khôi phục bản sao lưu lấy trước khi chạy nhánh này (`docs/operations/README.md`), hoặc xoá các bảng `catchup_*` rồi đặt `PRAGMA user_version = 46` khi app đã dừng (đã thử với cả ba số cũ; mất cấu hình, token và memo của tool này).
- **E2e đỏ có sẵn từ `main`** (thấy 2026-12-24 sau khi gộp): `e2e/specs/159-todo-free-board.spec.ts`, test AC-7 "Mép trên lệch đủ một dải tên…", đỏ cả hai lượt ở CI của PR #49, của `main` và của nhánh này. Thuộc tool Todo, không sửa ở nhánh này. Mục `f` đầu tiên chạy `pnpm verify` mà chỉ đỏ đúng test đó thì không phải do các mục `b`.

## Thứ tự
| # | Mục | Phiên | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | 170b lệnh đo Slack | duet | ✅ | 85352068 |
| 2 | 171b tóm từng channel, khoá gateway | duet | ✅ | dae80f8 |
| 3 | 172b gộp memo, lệnh chấm thử | duet | ✅ | d1307a8 |
| 4 | **User chạy 170b, 172b trên máy công ty** (điểm dừng 1, 2; user chốt 2026-12-24: một workspace là đủ) | user | ✅ | b6e82ec |
| 5 | 173b cấu hình admin | duet | ✅ | f0efdd27 |
| 6 | 174b kết nối bằng token | duet | ✅ | f597d906 |
| 7 | 175b danh sách channel | duet | ✅ | 59f0f34f |
| 8 | 176b tạo memo chạy nền (user chốt 2026-12-24: làm trước 173f–175f) | duet | ✅ | e325309 |
| 9 | 173f trang cấu hình admin | Claude Code | ✅ | commit `docs(173): đóng story` |
| 10 | 174f màn kết nối | Claude Code | ✅ | commit `docs(174): đóng story` |
| 11 | 175f màn chọn channel, ngày | Claude Code | ✅ | commit `docs(175): đóng story` |
| 12 | 177b API đọc, xoá memo (phiên điều phối xếp trước 173f–175f 2026-12-24; user chưa trả lời riêng) | duet | ✅ | c084d929 |
| 13 | 178b gỡ workspace (phiên điều phối xếp trước 173f–175f 2026-12-24; user chưa trả lời riêng) | duet | ✅ | de84383e |
| 14 | 176f tạo memo | Claude Code | ✅ | commit `docs(176): đóng story` |
| 15 | 177f trang đọc memo | Claude Code | ✅ | commit `docs(177, 178): đóng story` |
| 16 | 178f gỡ workspace | Claude Code | ✅ | commit `docs(177, 178): đóng story` |
| 17 | **Cổng dùng thật** | user | chờ | |

Mọi mục chạy bằng `/feature <số>`. Xong mục 1: nhắc user chạy lệnh đo ngay, nhưng vẫn làm tiếp mục 2, 3. Mục 5 chỉ bắt đầu khi user báo qua cả hai điểm dừng (đã qua 2026-12-24).

## Hẹn kế
Không hẹn. Mục kế là 17, của user: các bước ở `docs/product/tools/slack-catchup/README.md`, mục "Cổng dùng thật". User báo kết quả thì `/campaign resume slack-catchup`: ghi số chấm vào vision, làm Bước 4 của skill (audit đã chạy 2026-12-24; `/whats-new gom` và PR gộp đã làm 2026-12-25; còn báo cáo cuối và xoá file này).

## User đã duyệt 2026-12-24 ("Duyệt, mở review")
1. **Dán token:** chỉ dán được trên máy chạy app. Có người dùng qua LAN thì phải đổi.
2. **ADR-0072 và ADR-0073** giữ Accepted. 0073: app tắt thì memo chạy lại từ đầu. 0072: câu tóm tắt lúc duyệt (lấy tên người viết để tạo memo) không đúng nội dung, nên user duyệt lại cùng ngày ("Duyệt ADR-0072"): AI tóm từng channel rồi gộp, code đối chiếu để không rơi ý, và báo ra thread bị AI bỏ qua.
3. **Memo:** không mã hoá trong `app.db`, không tự xoá, xoá là mất hẳn.
4. **Gỡ workspace:** dừng cả memo đang chạy của người khác, và không báo cho người bị xoá token.
5. **Quyền dùng:** hiện chỉ admin dùng được tool này.
6. **Workspace thứ hai:** không chặn code, nhưng phải thử đủ cả hai trước khi coi là xong.

7. **Memo qua LAN:** đọc được từ máy khác, không giới hạn ở máy chạy app ("Như vậy thì sao người khác dùng được. Cứ cho gửi đi. Vì mạng lan trong công ty nên yên tâm"). Vẫn chỉ chủ memo xem được; quyền dùng tool vẫn chỉ admin. Áp dụng cho 177f.
8. **Dán token qua LAN: mở** (thay điểm 1). User trả lời câu hỏi này: "Do sau này có thể cho thành viên dùng để kết nối slack của họ", cùng "Số người dùng có hạn và an toàn". User xác nhận lại rõ: "Cho phép dán token qua lan. Vì jira và AI đang làm như vậy". Làm ở 174f, theo đúng khuôn dán PAT Jira và key AI: bỏ chặn `connect_local_only`, thêm dòng cảnh báo HTTP không mã hoá, bổ sung ADR-0070. **Chưa** cấp tool cho member: vẫn là M4, sau cổng dùng thật; giao diện `f` viết sao cho member dùng được sau này.

## Còn chờ user quyết
- **Việc nên làm sau, từ lần soát tổng 2026-12-24** (đề xuất story riêng): (1) bước ghép chạm trần độ dài thì nói đúng lý do và khuyên bớt channel, thay vì "thử chạy lại"; (2) trần số lần gọi AI cho một memo, bắt buộc trước khi mở cho member; (3) gỡ `slack-memo-trial` sau cổng; (4) `networkMode` cho các lệnh ghi của tool khác: mất mạng thì React Query giữ lệnh rồi tự gửi khi có mạng (Slack Catchup đã sửa ở 178f).
- **Có đọc và gửi tới AI chữ trong thẻ của bot (cảnh báo CI, GitHub, monitoring) không?** Hiện chỉ đọc chữ của tin; tin không có chữ chỉ được đếm và báo số (177 AC-22). Mở rộng là đổi thứ gửi tới AI nên chờ user, hỏi ở cổng dùng thật.
- **Trước khi thêm admin thứ hai hoặc mở cho member:** khoá hoặc hạ quyền một tài khoản thì token Slack và memo đang chạy của người đó xử lý thế nào.

## Rà lại phần backend 2026-12-24 (user: "Chưa mở, sửa ngay")
Phiên duet sửa trước 173f, không thêm mục vào bảng. Không migration. Tự chốt, chờ user xác nhận:
- `secure_delete` bật ở nơi mở DB dùng chung cho mọi tool, thay vì chỉ cho kho memo (ADR-0004, "Bổ sung 2026-12-24").
- Channel Slack không nói rõ có chung với tổ chức khác: `isExternal = null`, lý do `channel_sharing_unknown`. 175f, 176f đọc lại hợp đồng ở spec 175, 176.
- "Thread không có ý nào" gồm cả thread AI nói có ý nhưng không đưa ý dùng được; thêm `threadsWithoutPoints`, `messagesUncited` cho 177f (spec 177 AC-7).
- Hai lệnh đo dừng với token cài cho cả tổ chức; file chấm thử không dựng ảnh hay link từ chữ của người khác.

## Cần user xác nhận cuối chiến dịch
- Gom `b` và `f` theo ba đợt thay vì xen kẽ từng story, để ít phải đổi phiên.
- 171b, 172b làm luôn, không chờ số đo 170b; số đo xấu thì hai mục này có thể bỏ.
- Ngưỡng đạt G1–G3 trong vision đang tạm dùng.
- Làm trước Đợt 2 (136–139) và Đợt 3 (140–142).
- 170b: một context `catchup` cho cả kết nối Slack và tạo memo; scope thừa thì dừng (2026-12-24 user cho phép scope nền `identify` sau khi đo thật, và cờ `--show-host` in host khi lệch workspace); ADR-0070 user duyệt 2026-12-24.
- 171b: khoá gateway so dấu vân 8 hex (giá trị trang Cài đặt AI hiện); lỗi `rate_limited` của gateway dừng cả channel (176b thay: gateway có bảo chờ thì chờ và gửi lại một lần); cỡ phần 40 000 ký tự tạm; ADR-0071 (khoá gateway) user duyệt 2026-12-24.
- 173b: tool khai trong `ADMIN_ONLY_TOOLS` (chưa cấp được); domain là tổ chức, mỗi workspace một host; đổi domain chỉ khi danh sách trống; có xoá workspace; tối đa 10; xác nhận gateway phải gửi dấu vân đang nhìn; migration 0048.
- 173b, kỹ thuật SDK (user nhờ xem 2026-12-24, bảng ở spec 173): không thêm gì ở 173b. Ba đề xuất (gọi song song, gọi lại một lần theo `retry-after`, lưu số token): user chốt 2026-12-24, đã làm ở 176b. Batches và streaming chữ: không dùng ở MVP. Chưa biết gateway hỗ trợ gì; đề xuất thêm phần thử vào `litellm-check`.
- 174b: chỉ dán token trên máy chạy app; từ chối token cài cho cả tổ chức; thiếu scope cũng không lưu; `enterprise_id` so với kết nối của mọi người; kiểm đạt thì tự hết "cần nhập lại"; không gắn cố định người Slack với tài khoản app; route `self`; không giới hạn số lần thử; migration 0049.
- 175b: bỏ trùng channel theo mã khi cả hai workspace đánh dấu dùng chung; trần 20 giây, không cache; route kiểm lựa chọn riêng `selection/check`; giữ 5 channel, 60 ngày, không chọn ngày tương lai; channel chung với tổ chức khác: user chốt 2026-12-24 **tạm chặn khi tạo memo**, làm ở 176b.
- 176b: 3 lần gọi AI cùng lúc, sau lần đầu bị bảo chờ thì chạy từng lần một; chờ tối đa 120 giây, tính cả 503 và 529; đọc lùi 30 ngày, đọc Slack tối đa 30 phút; ngày cuối là hôm nay thì lấy tin tới lúc đọc; key riêng rồi key app, chưa có công tắc ở Cài đặt AI (e2e 115 đang khoá); một memo mỗi lúc cho cả app, app tắt thì gián đoạn, không chạy tiếp; huỷ thì bỏ nội dung, giữ số token; Slack không nói rõ channel có chung với bên ngoài không thì chặn; `slack-memo-trial` cũng chặn channel đó; ADR-0073 Accepted; migration 0050. Chưa thử với gateway thật: gateway có chuyển `Retry-After` và số token không.
- 177b: thứ tự do phiên điều phối xếp; xoá hẳn, không thùng rác, ghi đè chữ cũ trong `app.db` (bản sao lưu cũ vẫn còn tới khoảng 3 tuần); không tự xoá memo cũ; xoá memo mất luôn số token của nó; admin khác nhận 404; danh sách không phân trang; không ADR, không migration.
- 178b: thứ tự do phiên điều phối xếp; dừng cả memo dù memo còn channel ở workspace khác; server đòi `confirmed` khi còn người kết nối hoặc còn memo chạy; không báo cho người bị xoá token theo; thêm lại cùng host là workspace mới; sửa lỗi 176b (mất kết nối ngay sau khi đọc mà memo vẫn báo đủ); không ADR mới, không migration.
- 172b: lệnh riêng `slack-memo-trial`; kiểm AI trước, đọc hết Slack rồi mới gọi AI (`--max-minutes` chỉ cho phần Slack); file chấm ở `<dataDir>/catchup-trial/`, không `--out`, không tự xoá, có `--delete`, không chứa chữ tin gốc; dạng link tin gốc chưa đối chiếu tài liệu; dấu vân gateway qua cờ `--gateway`, key của app; tin nhắc tên = tag + tên Slack + `--call-name`; thêm danh sách việc chờ tôi bị gộp sang nhóm khác; chỉ bỏ ý trùng hẳn; gộp một lần, trần 150 000 ký tự; `users.info` tối đa 300 người; màn hình in đường dẫn thư mục file; ADR-0072 Accepted.

- 173f: thêm `"slack-catchup"` vào danh sách nhóm sidebar ở e2e 088 và 145 rồi khoá lại (user đồng ý 2026-12-24).

- `.claude/settings.json` từng nới tạm để khoá e2e, **đã trả lại như cũ 2026-12-24**; khoá e2e từ nay lại hỏi user.

- 173f: tên tạm "Slack Catchup", mục "Cài đặt Slack"; workspace mang địa chỉ tổ chức chỉ bị cảnh báo, không chặn; các điểm dùng thử để lại ở Workflow log spec 173. 176f phải báo khi thiếu key AI.
- 174f: câu chữ và các điểm dùng thử để lại ở Workflow log spec 174; câu "chọn theo workspace của app" chưa đối chiếu với trang Slack thật.
- 175f: các điểm dùng thử để lại ở Workflow log spec 175 (F5 mất lựa chọn, "đến ngày" mặc định hôm nay). E2e ngoài chiến dịch đỏ một lần lúc máy tải nặng rồi xanh khi chạy lại: 092 AC-9 (8/8), 006b AC-A2 (15/15), 159 AC-2 (15/15); chưa rõ nguyên nhân gốc.
- 176f, 177f: đổi AC sau khi duyệt spec: 177 AC-22 (đếm và báo tin không có chữ); hộp xác nhận bỏ chữ "của công ty"; mất câu trả lời mà memo đã xong thì coi như đã tạo. Các điểm dùng thử để lại ở Workflow log spec 177.
- 176f, 177f, 178f: câu hỏi mở cho cổng dùng thật: báo khi memo xong ở ngoài trang; trần token khi dùng chung key; memo có tự xoá không; tin nhắc tên có quá nhiều không; admin có cần biết ai đang kết nối khi gỡ workspace.

- "Có gì mới": orchestrator chọn `phát hành` cho đợt `2026-12-25-slack-catchup` (chỉ admin thấy); muốn hoãn tới sau cổng dùng thật thì đổi `publish` thành `false` trong file đợt trước khi merge.

## Việc user phải làm tay
- 174f: lần đầu dán token, làm theo hướng dẫn trên màn và báo tên nút nào trên trang quản lý app Slack không khớp (chưa đối chiếu được tài liệu Slack).
- Tạo hai app Slack từ manifest trong vision, mỗi workspace một app; giữ hai token ngoài chat và ngoài repo.
- Nên làm trước 176f: chạy lại `slack-memo-trial` như lần đo trước, gửi dòng `AI_STATS` và dòng cuối, để biết gateway thật chịu gọi song song ra sao. Lệnh báo `STOP channel_sharing_unknown` thì gửi lại dòng đó: Slack ở workspace này không trả đủ cờ và phải quyết lại cách chặn.
- Mục 17.
