# 212 — Hồ sơ session đã che (212b)

- Trạng thái: done
- Tool: session-coach
- Context: session-reading (đọc session)
- Cần UI: không
- Phần: 212b (trọn story 212, không có giao diện, không có lệnh; lộ trình `docs/product/tools/session-coach/roadmap.md`)

## User story
Là admin, tôi muốn AI của tool hiểu vì sao một session bị nghẽn và chỗ nào tôi phải sửa lời Claude, mà code, output lệnh, bí mật, tên khách hàng và tên dự án của tôi không rời khỏi máy; và tôi đọc được trọn nội dung sắp gửi trước lần gửi đầu.

Story này là phần bên trong: admin chưa thấy gì mới. 203 ghi hồ sơ ra file, cho admin xem, rồi mới gửi.

## Acceptance criteria

```gherkin
Scenario: AC-1 Chỉ session nằm trọn trong dự án được phép
  Given danh sách thư mục dự án được phép, mặc định trống
  Then không session nào có hồ sơ khi danh sách trống
  And một session chỉ có hồ sơ khi mọi dòng của nó đọc được và đều ở trong một thư mục được phép:
      kể cả dòng cũ hơn khoảng ngày, dòng chép từ session khác, dòng phụ có ghi thư mục, và mọi file agent
  And thư mục khớp theo từng đoạn: cho phép "/w/app" không cho phép "/w/app-khach"
  And tool đọc, sửa file ngoài dự án được phép, hoặc lệnh shell (của Claude, hay user tự chạy bằng `!`) đi tới thư mục khác, cũng loại session đó
  And thư mục tạm, thư mục hệ thống, cấu hình trong thư mục người dùng, đường dẫn của máy khác hay container (ssh, docker), chữ trong heredoc thì không tính
  And có phần không đọc được (file agent cũ không mở, file lỗi, dòng hỏng, dòng hội thoại không ghi thư mục) thì loại, vì không kiểm được
  And mỗi session bị loại có một lý do bằng mã; thư mục khai mà không khớp gì thì được báo; thư mục quá rộng ("/", "/home/ten") thì từ chối

Scenario: AC-2 Chỉ ba loại câu
  Then hồ sơ có trích đoạn của: câu user gõ (kể cả chữ sau lệnh "/…" và lời user viết khi từ chối một lời gọi), câu Claude nói với user, lời giao việc cho agent
  And không có output lệnh, tham số lệnh, nội dung file, phần suy nghĩ của Claude, câu của hook, tóm tắt compact, lời nhắn máy tạo, câu Claude trong file agent
  And code dán trong ba loại câu trên bị bỏ: khối ```, chữ trong `nháy ngược`, và dòng trông như code, log, diff, SQL, bảng

Scenario: AC-3 Che từng câu
  Then câu còn nghi có bí mật thì không giữ chữ nào, ghi "đã giữ lại"
  And chữ Latinh chỉ giữ khi là âm tiết tiếng Việt hoặc nằm trong danh sách từ biết trước; từ khác thành [từ-lạ]
  And từ viết hoa giữa câu, tên đứng cạnh cách xưng hô (anh Nam, anh Tien gõ không dấu, 田中さん, Mr. Smith, Công ty X) thành [tên-riêng], trừ tên công nghệ và tên nút bấm
  And chữ viết hoa đầu câu chỉ giữ khi là từ thường hay mở câu ("Trang này…"), còn "Trang chưa xong" thì che
  And tên thư mục của mọi dự án trong nguồn, tên người dùng máy, tên nhánh, tên repo của PR bị che ở mọi câu
  And từ riêng admin khai bị che dù viết hoa, thường, có dấu, không dấu, dính liền hay cách bằng gạch
  And bộ câu mẫu có bí mật giả, tên người, tên khách hàng, code bằng tiếng Việt, Nhật, Anh không lọt giá trị nào, ở cả ba loại câu

Scenario: AC-4 Ngắn và có trần
  Then câu user tối đa 300 ký tự, câu Claude 240, lời giao việc 300, câu ở session khác 160; cả hồ sơ tối đa 24 000 ký tự
  And vượt trần thì bỏ theo thứ tự: câu Claude nói giữa chừng, câu Claude nói cuối lượt, lời giao việc, câu user; câu có vẻ là lời sửa, và câu Claude ngay trước nó, được giữ tới cuối cùng
  And hồ sơ nói rõ giữ bao nhiêu trong bao nhiêu câu mỗi loại, bao nhiêu câu bị giữ lại và vì sao, câu nào bị cắt
  And diễn biến tối đa 90 khoảng thời gian (dài nhất trước, có phần cho lần đỏ), 20 agent, 12 chỗ nên nhìn; phần bỏ được nói bằng tổng số phút hoặc số lượng

Scenario: AC-5 Chỗ có vẻ là lời sửa hoặc lời nhắc
  Then câu user được đánh dấu khi: nói Claude làm sai, dặn một điều phải nhớ, ngắt Claude giữa chừng, từ chối một lời gọi, hoặc lặp lại câu tương tự ở session khác
  And nhận tiếng Việt có dấu và không dấu, tiếng Anh, tiếng Nhật
  And câu giao việc đầu tiên của session không tính là lời sửa, và câu gõ lặp ở nhiều session được kể riêng, không gọi là lời sửa
  And đây là đề cử cho AI xác nhận, hồ sơ viết "có vẻ", không viết như kết luận

Scenario: AC-6 Lời nhắc ở session khác
  Then hồ sơ kèm tối đa 12 câu có vẻ là lời sửa hoặc lời nhắc ở các session khác đã qua AC-1, câu giống câu trong session này đứng trước
  And mỗi câu ghi số session gặp, và mã của câu giống nó trong session này nếu có

Scenario: AC-7 Dòng thời gian đọc được
  Then hồ sơ mở đầu bằng tóm tắt bằng câu chữ, rồi chỗ nên nhìn trước, rồi diễn biến theo thứ tự, mỗi dòng một mã `d1`, `d2`…
  And chờ lệnh, chờ agent, chưa rõ có số phút, kết quả và lý do; đoạn dưới 1 phút gộp vào "Claude làm việc", khoảng chờ từ 1 phút không bao giờ bị gộp
  And chỗ transcript không cho biết thì viết là chưa rõ, chưa xét, hoặc của session khác, không viết như không có
  And tên riêng của agent, script, lệnh make là bí danh như `agent-1`, giống nhau ở cả nhãn và câu chữ
  And không có id session, tên hay mã dự án, mã băm, tên nhánh, địa chỉ PR, ngày giờ thật

Scenario: AC-8 Chữ trong transcript không thành lệnh cho AI
  Then mỗi trích đoạn nằm trên một dòng trong «…» và không chứa được «, », xuống dòng, thẻ, dấu của Markdown hay ký tự vô hình
  And câu bảo AI bỏ qua chỉ dẫn hay nhắc tới lời nhắc hệ thống bị giữ lại, ghi lý do
  And đầu hồ sơ nói rõ chữ trong «…» là dữ liệu

Scenario: AC-9 Không rò ra ngoài hồ sơ
  Then phần `local` (tên thật của bí danh, id session, dự án) tách khỏi hồ sơ
  And không gọi AI, không ghi đĩa, không in gì ra màn hình
  And cùng dữ liệu và cùng cấu hình thì ra đúng cùng một hồ sơ
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `…/domain/project-access.test.ts` (kèm `command-places.ts`), `…/application/prepare-dossiers.test.ts`, `…/application/read-session-source.test.ts` (`onLine`) |
| AC-2 | unit | `…/application/prepare-dossiers.test.ts`, `…/domain/transcript-line.test.ts`, `…/domain/spoken-mask.test.ts` |
| AC-3 | unit | `…/domain/spoken-mask.test.ts` với `…/domain/testing/{spoken,secret}-samples.ts` |
| AC-4, AC-6, AC-7, AC-9 | unit | `…/application/prepare-dossiers.test.ts` |
| AC-5 | unit | `…/domain/correction.test.ts`, `…/application/prepare-dossiers.test.ts` |
| AC-8 | unit | `…/domain/spoken-mask.test.ts`, `…/application/prepare-dossiers.test.ts` |

`…` = `apps/app/src/tools/session-coach/contexts/session-reading`.

## Hợp đồng cho story sau
- **203:** gọi `PrepareDossiers.run(source, { allowedProjects, privateTerms, … })`, lấy `candidates` (đã lọc theo quyền) rồi `dossierOf(session)`. `text` là đúng thứ gửi; `aliases` và `local` chỉ để hiện trên máy. Session bị loại trả mã lý do; `access` cho biết bao nhiêu session được phép, bị loại vì gì, thư mục nào khai sai.
- **203:** gửi đúng file admin đã xem, không dựng lại: có session mới hay từ riêng mới thì hồ sơ dựng lại có thể khác. Bằng chứng của phát hiện là mã `d…`, `n…`; code kiểm mã đó có thật trong hồ sơ. `assessed = false` thì "không có chỗ nổi lên" không nói lên gì.
- **203:** AI không được có tool, và không được dựa vào bước giữ lại câu ra lệnh (AC-8): bước đó chỉ bắt các cách nói quen.
- **204:** `parseAllowedProject` cho lỗi theo mã để màn hình báo ngay lúc nhập. Worktree đặt ngoài thư mục dự án phải khai thêm một dòng.
- **205:** không lưu `text`; muốn soi lại thì dựng lại.

## Tác động domain
Context `session-reading` thêm cửa vào `PrepareDossiers`, hợp đồng `SessionDossier` ở `shared/dossier/` của tool. Không bảng, event, port hay dependency mới. Sự kiện mới trong bộ nhớ: `claude_text`, `slash_command.args`, `machine_text.command`.

## Quyết định thiết kế
| # | Quyết định | Cái mất |
|---|---|---|
| D-1 | Danh sách từ biết trước thay cho quét mẫu (ADR-0085 mục 3) | Từ tiếng Anh hiếm thành `[từ-lạ]` |
| D-2 | Chữ hoa chỉ giữ khi biết là từ thường | "Settings page" thành "[tên-riêng] page" |
| D-3 | Từ khoá bí mật ở bất cứ đâu thì bỏ cả câu | Mất các câu nói về màn đăng nhập, mật khẩu |
| D-4 | Một dòng ở dự án khác là loại cả session | Session có mở một file dự án khác thì không soi được |
| D-5 | `~` và `$HOME` đứng trơ trong lệnh chỉ tính khi đã thấy dự án khác ở đó | `find ~` trên máy chỉ có một dự án thì vẫn qua |
| D-6 | AI và admin đọc cùng một bản chữ, viết bằng câu | Tốn thêm ít ký tự so với JSON |
| D-7 | Câu gõ lặp ở nhiều session kể riêng, không gọi là lời sửa | |

## Hiệu năng
Đo ở máy cloud: xét và cắt một câu khi đọc 0,4 ms, che một câu 4,5 ms. Chỉ giữ 4 000 ký tự đầu của mỗi câu trong bộ nhớ. Câu 100 000 ký tự lặp một mẫu: dưới 0,4 giây.

## Ngoài phạm vi
- Màn hình, lệnh, ghi file, gọi AI (203, 204).
- Nhận ra mọi tên riêng: giới hạn ở ADR-0085 mục 5.
- Đường dẫn dựng bằng biến khác `$HOME`, `$PWD`, hoặc nằm trong script được gọi; `cd ~ && cat work/x`; ổ đĩa kiểu Git Bash `/d/…` chưa thấy trong nguồn.
- Thư mục session tên `-w-app-khach` không phân biệt được là thư mục con của `/w/app` hay dự án `/w/app-khach`; từng dòng vẫn xét theo thư mục thật.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-27 | Orchestrator (phiên Duet) tự viết theo `.claude/agents/analyst.md`; user duyệt kế hoạch và mức AI được đọc 2026-12-27, giao toàn quyền tới điểm dừng 1 nên tự duyệt GATE 1 |
| 1b Tư vấn | 2026-12-27 | advisor: bỏ qua — không port, context, migration, dependency hay hệ ngoài mới; mức AI được đọc user vừa duyệt |
| 2 Design | 2026-12-27 | Bỏ qua: Cần UI không |
| 3 Khoá hành vi | 2026-12-27 | Bỏ qua: không có e2e (không màn hình, mọi AC khoá bằng unit) |
| 4 Implement | 2026-12-27 | Orchestrator tự làm theo `.claude/agents/implementer.md` |
| 5 Verify | 2026-12-27 | typecheck, unit và luật kiến trúc xanh ở máy cloud. Chưa chạy trên transcript thật |
| 5b Dùng thử | 2026-12-27 | Bỏ qua: không có UI |
| 6 Review | 2026-12-27 | Độc lập: hai lượt chỉ đọc (che và chèn lệnh; quyền và dựng hồ sơ), tự viết session giả có cài bí mật — CHANGES_REQUESTED: tên khách viết hoa lọt, ngoặc vuông làm hỏng bước che tên, session thường bị loại nhầm, khoảng chờ bị ghi thành Claude làm việc. Đã sửa |
| 6 Review vòng 2 | 2026-12-27 | Độc lập: hai lượt, 246 câu có cài và 37 đột biến — CHANGES_REQUESTED: tên gõ không dấu và tên Nhật có chữ Hán đi sau lọt, câu có chữ đậm bị coi là code, `cd` trong shell con và lệnh `!` không được xét, vài con số nói thiếu. Đã sửa, thêm test |
| 6 Review vòng 3 | 2026-12-27 | Độc lập: chỉ phần sửa của vòng 2 — CHANGES_REQUESTED, không tên nào lọt trong 50 câu; 3 chỗ phải sửa ("mk sửa lại thành …" là mật khẩu, `cd "$HOME"/x`, câu "đỏ rồi sửa" khi không có lần sửa nào) và 3 chỗ nên sửa. Đã sửa, mỗi chỗ một ca test; chạy lại đúng các ca đã báo, không mở vòng 4 |
| 6b Có gì mới | 2026-12-27 | Không có note: người dùng chưa thấy gì (orchestrator tự ghi theo mẫu của 211) |
