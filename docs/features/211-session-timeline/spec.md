# 211 — Dòng thời gian session và mức thường gặp (211b)

- Trạng thái: done
- Tool: session-coach
- Context: session-reading (đọc session)
- Cần UI: không
- Phần: 211b (trọn story 211, không có giao diện, không có lệnh; lộ trình `docs/product/tools/session-coach/roadmap.md`)

## User story
Là admin dùng Claude Code hằng ngày, tôi muốn tool tự biết mỗi session mất thời gian ở đâu từ lúc nhận task tới lúc tạo PR, và session nào đáng soi, để AI ở 203 chỉ ra đúng chỗ nghẽn mà tôi không phải tự đo hay đọc số.

Story này là phần bên trong: admin chưa thấy gì mới. Kết quả đầu tiên admin đọc là phát hiện của lệnh `session-review` (203).

## Acceptance criteria

```gherkin
Scenario: AC-1 Mỗi lúc thuộc đúng một loại
  Given một session có từ hai dòng hội thoại có giờ
  Then thời gian từ dòng đầu tới dòng cuối chia thành các đoạn nối liền, mỗi đoạn một loại:
       claude (nghĩ, viết, đọc và sửa file), command, agent, tool (web, MCP), user, idle, unknown
  And nhiều lời gọi chồng nhau thì hỏi user > agent > lệnh > tool khác > đọc sửa file
  And chờ user, hoặc không có dòng nào và không lời gọi nào đang chạy, quá 30 phút là idle
  And user từ chối lệnh, trả lời câu hỏi, duyệt kế hoạch là chờ user

Scenario: AC-2 Không phân biệt được thì là unknown, kèm lý do
  When lệnh chạy lâu hơn hạn giờ Claude đặt cho nó (ít nhất 10 phút) mà không do hook chạy
  Then phần dư là unknown (over_limit): có thể là chờ duyệt quyền, có thể là chạy lâu thật
  And web, MCP quá 10 phút cũng vậy; agent không nối được file thì quá 30 phút
  When đọc hay sửa file mà quá 20 giây, hoặc lời gọi không có kết quả
  Then là unknown với lý do slow_file_tool, no_result
  When Claude đã dừng rồi được đánh thức mà không rõ việc gì, hoặc chờ một việc nền quá 30 phút, hoặc chờ một server
  Then là unknown với lý do background
  When đang chờ agent mà file của agent không có hoạt động (máy ngủ, chờ duyệt)
  Then phần đó là unknown với lý do agent_silent
  And thời gian một lệnh vẫn gồm lúc chờ duyệt dưới hạn giờ, vì log không ghi riêng: hợp đồng nói rõ điều này

Scenario: AC-3 Kết quả lệnh: xanh, đỏ, bị chặn, bị từ chối, chưa rõ
  Then lệnh kiểm (test, lint, typecheck, build, make verify…) chỉ là xanh khi mã thoát nói lên điều đó, hoặc khi output có dòng tổng kết nói về cả lần chạy
  And lệnh nhiều bước (make verify, build), Go, Cargo và output đã lọc dòng thì một dòng tổng kết không đủ để gọi là xanh
  And lệnh ghép đỏ chỉ là đỏ khi output nói lệnh kiểm đỏ; quá giờ, bị ngắt, không có chương trình hay script, không có test nào, `cd` hỏng là chưa rõ
  And mỗi lần chạy có cờ `finished`: lệnh đã chạy tới hết hay chưa
  And mã thoát bị che ("pnpm test | tail", "pnpm test; echo xong") mà output không nói gì là chưa rõ
  And hook chạy hộ thì theo câu đánh dấu admin khai (201 AC-13); chưa khai thì chưa rõ, không gọi là bị chặn
  And nhãn lệnh tách "make verify" với "make mutation", và chạy cả bộ với chạy một phần ("[một phần]")
  And tên riêng (target make, script, task, agent) thành mã "loại#băm"; chương trình lạ là "other"

Scenario: AC-4 Từ nhận task tới PR
  Then các đoạn session cùng dự án và cùng nhánh git là một việc; worktree do Claude Code tạo tính vào dự án gốc
  And đoạn ở nhánh chung (main, develop…) ngay trước đó thuộc việc của nhánh kế, tính từ câu đầu tiên user gõ ở đó
  And không biết nhánh thì việc chỉ gồm session đó; cùng gắn một PR thì vẫn nối; hai nhánh khác tên thì không bao giờ nối
  And lúc tạo PR lấy từ lệnh hay tool tạo PR chạy xong (created); không thấy thì từ dòng Claude Code ghi session gắn với PR (linked)
  And chia chặng: understand (tới lần sửa file đầu), change (tới lần chạy lệnh kiểm đầu sau đó), check (tới PR), after_pr
  And không chia được thì nói lý do: no_edit, pull_request_time_unknown, start_not_read (phần đầu của một session cũ hơn khoảng ngày được đọc), start_unclear (chuyển thẳng từ nhánh việc trước sang mà không rõ câu nào giao việc này, hoặc sau câu đó vẫn còn sửa việc cũ); không thấy PR thì check kéo tới hết
  And lệnh tạo PR hỏng mà mã thoát bị che, PR có sẵn từ trước, PR của repo khác, của nhánh khác hay của agent ở worktree riêng thì không phải `created`
  And chỉ có số "tới lúc tạo PR" khi thấy lúc tạo, PR tạo sau lần sửa đầu, việc không gồm nhiều PR ở nhánh chung, và phần chưa rõ không quá một phần ba

Scenario: AC-5 Agent và việc chạy nền
  Then thời gian agent lấy từ lúc file riêng của nó có hoạt động, không từ lời gọi; không nối được file thì là null và file lẻ đếm ở unlinkedAgents
  And Claude dừng chờ agent nền hay lệnh nền thì tính cho chính việc đó, dựa vào thông báo xong việc
  And lệnh chạy nền không có thời gian chạy và không có kết quả, vì log chỉ ghi lúc khởi động

Scenario: AC-6 Vòng đỏ rồi sửa rồi chạy lại
  Then mỗi lệnh kiểm đỏ mở một vòng cho đúng phần được chọn (cả bộ, hay file nào); chính phần đó hoặc cả bộ xanh thì đóng
  And cả bộ đang đỏ mà chạy riêng một file thì vẫn là vòng đó, và file ấy xanh thì chưa đóng
  And lệnh ghép xanh đóng vòng của từng lệnh trong nó
  And mỗi luồng (session chính, từng agent), mỗi thư mục hay gói là một vòng riêng; sang nhánh của việc khác thì vòng cũ dừng ở "chưa xanh"
  And đếm số lần chạy lại đúng thứ vừa chạy mà giữa hai lần không thấy sửa file và không có lệnh nào có thể đổi file

Scenario: AC-7 Mức thường gặp
  Then tính trong từng nguồn, trên session đã xong (không có dòng mới trong một giờ), do người mở, làm việc từ 5 phút
  And có số giữa và mốc 10% cao nhất cho: thời gian làm việc, tỉ lệ từng loại, từng lệnh theo dự án, từng loại agent, từng chặng
  And chỉ lần chạy tới hết, đo được và trong hạn giờ mới vào thời gian một lần chạy
  And dưới 5 session thì enough là false

Scenario: AC-8 Session đáng soi
  Then mỗi gợi ý có lý do: chờ một lệnh từ 5 phút và 15% thời gian; chờ agent từ 10 phút và 30%; một vòng đỏ từ 3 lần; tới PR lâu trong nhóm 10% và gấp 1,5 lần mức giữa
  And mức để so (usualMs) lấy từ các session khác, dưới 3 session khác thì null
  And việc trải nhiều session thì lý do "tới PR lâu" chỉ vào session làm nhiều nhất trước lúc có PR
  And xếp theo số phút đọng, không cộng trùng; quá một phần ba là unknown thì xếp sau
  And không session nào có lý do thì danh sách trống: chỉ chờ user, lệnh chạy nền, hook chạy hộ xanh thì không thành lý do

Scenario: AC-9 Tìm sẵn câu đánh dấu "hook chạy hộ"
  When cùng một câu mở đầu xuất hiện từ 3 lần trong kết quả của hook, có lúc kèm từ báo đạt
  Then gợi ý câu đó và các từ đã thấy; không tự áp dụng
  And câu chỉ đi với từ báo lỗi thì là hook chặn thật, không gợi ý

Scenario: AC-10 Không lộ chữ
  Then hợp đồng dòng thời gian không có prompt, lệnh, output, tên dự án, tên nhánh, địa chỉ PR; bộ bí mật giả của 201 không lọt giá trị nào
  And tên thật của các mã và câu của hook chỉ nằm ở phần `local`, để hiện trên máy của admin
  And không gọi AI, không ghi đĩa, không in gì ra màn hình
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-2 | unit | `…/domain/lane-time.test.ts`, `…/application/build-timelines.test.ts` |
| AC-3 | unit | `…/domain/run-outcome.test.ts`, `…/domain/work-command.test.ts`, `…/application/build-timelines.test.ts` |
| AC-4, AC-5 | unit | `…/application/build-timelines.test.ts`, `…/domain/transcript-line.test.ts` |
| AC-6, AC-7, AC-8 | unit | `…/application/build-timelines.test.ts` (hai nhóm "không nói sai mà tự tin": lỗi của hai vòng review) |
| AC-9 | unit | `…/domain/hook-run-suggestion.test.ts`, `…/application/build-timelines.test.ts` |
| AC-10 | unit | `…/application/build-timelines.test.ts`, `apps/app/src/architecture.test.ts` (L20) |

`…` = `apps/app/src/tools/session-coach/contexts/session-reading`.

## Hợp đồng cho story sau
Không có route HTTP. Kiểu ở `apps/app/src/tools/session-coach/shared/timeline/session-timeline.ts`, `TIMELINE_VERSION` 1.

- **`BuildTimelines.run(source, { sinceMs, deadline, signal, hookRules, today })`** trả `source` (như 200), `timelines`, `items`, `baseline`, `candidates`, `local`. Đọc dở thì vẫn trả phần đã có: bên gọi phải xem `source.status`.
- **212:** mốc trong `SessionTimeline` là ms tính từ `startedAt`, dùng để đặt trích đoạn đúng chỗ. Mã `loại#băm` phải đổi thành bí danh trước khi gửi AI: băm ngắn, đoán được tên thì kiểm được. `session`, `project`, `code` của PR, `id` của việc cũng không gửi. 211 **không** lọc dự án được phép; 212 lọc trên `{ project, cwd }` của mọi dòng.
- **203:** `candidates[0]` là session tool tự chọn; `reasons` là chỗ cho AI nhìn, **không** phải phát hiện. `usualMs` là `null` thì chưa có gì để so. Hiện tên thật bằng `local.names` (khoá là phần `#băm`); hỏi admin xác nhận `local.hookSuggestions` rồi mới ghi vào `.session-coach/hook-runs.json`.
- **205:** lưu được `timelines` (khoảng vài chục KB mỗi session dài) và `items`. `local` thì không lưu. Việc và mức thường gặp tính lại từ dòng thời gian, nhưng nối theo nhánh cần `BranchMark` (chữ thô), nên lưu thì phải băm tên nhánh trước.

## Tác động domain
- Không bảng, không event app, không migration, không port mới, không dependency.
- `SessionEvent` thêm `pull_request`, `tool_result.launched`, `machine_text.task`; `LineHeader` thêm `branch`; `ReadSessionSource` thêm `onMessage`, `onOlderMessage`. Không đổi số của `session-scan`, nên `RULES_VERSION` giữ nguyên.
- Thuật ngữ mới (→ `ubiquitous-language.md`): Dòng thời gian, Việc (session), Chặng, Mức thường gặp, Session đáng soi, Vòng đỏ, Tên riêng.
- ADR: `docs/architecture/adr/0084-session-timeline.md`.

## Quyết định thiết kế
- **D-1 Không có lệnh in số.** Lộ trình cấm kết thúc story bằng bảng số cho user. Đánh đổi: 211 chưa chạy trên transcript thật lần nào trước điểm dừng 1.
- **D-2 Thêm loại `tool`** ngoài sáu loại ở vision mục 10: chờ web hay MCP không phải Claude làm, cũng không phải "chưa rõ".
- **D-3 "Chưa rõ" thay vì đoán chờ duyệt quyền.** Log không ghi lúc duyệt. Chỉ phần vượt hạn giờ mới chắc là có gì khác thường; phần dưới hạn vẫn tính là lệnh. Máy đặt hạn mặc định trên 10 phút mà Claude không ghi hạn trong lời gọi thì lệnh dài thật cũng có phần "chưa rõ".
- **D-4 Nhãn lệnh riêng, không dùng nhãn của 201.** 201 gộp mọi `make …` và mọi lệnh ghép vào một nhãn, đủ để gom lỗi nhưng vô dụng khi hỏi lệnh nào chậm.
- **D-5 Mã thoát 0 của lệnh có pipe không phải là xanh.** Claude rất hay gõ `… | tail`. Đọc thêm dòng tổng kết của các chương trình quen; không thấy thì chưa rõ. Nhầm đỏ thành xanh tệ hơn nói chưa rõ, nên mẫu "xanh" ngặt hơn mẫu "đỏ".
- **D-6 Việc nối theo tên nhánh trong cùng dự án,** vì PR gắn với nhánh. Worktree đặt ngoài `.claude/worktrees/` là thư mục khác nên tách thành việc khác, trừ khi cùng gắn một PR.
- **D-7 Thời gian tới PR là thời gian làm việc,** không gồm lúc nghỉ và khoảng giữa hai session. Hai session chạy song song trên một nhánh thì cộng cả hai.
- **D-8 Xếp session đáng soi theo phút đọng, không theo độ lệch** như vision 12.4 viết. Chỗ nghẽn có ở mọi session thì không lệch khỏi mức thường gặp, mà lại đáng sửa nhất. Mức thường gặp đi kèm từng lý do để 203 nói "lặp lại" hay "mới thấy".
- **D-9 Chưa làm: tìm câu có vẻ là lời sửa** (vision 4a xếp ở tầng 1). Phần đó cần chữ của prompt nên thuộc 212. Session song song tranh nhau một lệnh (vision không nêu, bản thử có đo) cũng chưa làm; thêm khi thấy cần.
- **D-10 Các ngưỡng** (30 phút, 10 phút, 20 giây, 15%, 30%, 3 lần, 1,5 lần) là số tự đặt, chỉnh sau điểm dừng 1.

- **D-11 `linked` không có số tới PR.** Dòng gắn PR cũng xuất hiện khi Claude chỉ mở PR đó ra xem. Đánh đổi: PR tạo bằng script thì mất số.
- **D-12 Lời gọi song song.** Claude Code có thể chạy chúng nối tiếp, log không nói; lời gọi xong sau thì không có `ms`, thời gian chờ của session vẫn đủ.

## Hiệu năng
- Cỡ dữ liệu: như 200 (nguồn thật đã thấy: 1,6 GiB, 637 file). Mỗi dòng hội thoại giữ một mốc nhỏ, mỗi lời gọi một bản ghi; không giữ chữ, trừ tối đa 5000 câu của hook (ba dòng, mỗi dòng 300 ký tự).
- Tính toán: chia thời gian gần tuyến tính theo số dòng. Vòng đỏ so mỗi lần chạy với các lần sửa trong cùng session. Test: 20 session, mỗi session 400 vòng sửa và chạy, dưới 10 giây.
- Hệ ngoài: không thêm. Gọi AI: không.
- Chờ: `onProgress` và trần thời gian như 200; phần tính chạy đồng bộ sau khi đọc xong.

## Ngoài phạm vi
- Trích đoạn, dự án được phép, bí danh (212). AI, lệnh `session-review` (203). Lưu DB (205).
- PR tạo ngoài session (web, script tự viết, phiên cloud) khi Claude Code không ghi dòng gắn PR. PR do script tạo: chỉ biết nhờ dòng đó.
- Sửa file bằng lệnh shell không tính là "lần sửa đầu", nên chặng change có thể bắt đầu muộn; task chỉ sửa bằng shell là `no_edit`.

- Lệnh nằm trong chuỗi (`bash -c "pnpm test"`, `wsl … "…"`) không được mở ra: nhãn là `bash`, không tính là lệnh kiểm.
- Giá trị rời của cờ đứng trước tên script (`pnpm --reporter dot test`) bị đọc là tên script, như 201; sửa thì đổi nhãn của 201.
- Việc bắt đầu ở một session cũ hơn khoảng ngày rồi làm tiếp ở session mới: file cũ không được mở nên không biết là thiếu, số tới PR hụt. Đọc khoảng ngày rộng (30 ngày) thì ít gặp.
- Một nhánh dùng cho nhiều PR: chỉ có số tới PR đầu, phần sau nằm ở `after_pr`.
- Ở nhánh chung, mấy câu hỏi chuyện khác trước khi giao task vẫn tính vào chặng understand.
- Lệnh lint, typecheck chạy trên một file không có dấu "[một phần]" ở nhãn; vòng đỏ vẫn phân biệt theo file.
- Một câu "làm A rồi B" mà sau PR của A còn làm việc: B là `start_unclear`, không có số.
- `PR_URL=$(gh pr create …)` và `gh pr create --repo …` chỉ được `linked`. Lint, typecheck xanh sau `| tail` là chưa rõ kể cả khi lệnh in `PIPESTATUS`.
- Hai session chạy song song trên một máy làm chậm nhau: không đo.

## Câu hỏi mở
Không câu nào chặn; trả lời ở điểm dừng 1, từ kết quả của 203:
- [ ] Phần `unknown` chiếm bao nhiêu trên transcript thật, lý do nào nhiều nhất.
- [ ] Bao nhiêu việc nối được với PR; bao nhiêu chỉ là `linked`.
- [ ] `toolUseResult.agentId`, `backgroundTaskId`, dòng `pr-link` có đúng tên trường trên bản Claude Code của user không: mới đối chiếu với chuỗi trong bản 2.1.358 và quan sát trước đó, chưa với file thật.
- [ ] Dòng thời gian của một session user nhớ rõ có khớp trí nhớ không (vision A2).

Transcript trong test là tự dựng. Test xanh **không** chứng minh số đúng trên transcript thật.

## Kế hoạch implement
1. `transcript-line.ts`, `read-session-source.ts`: nhánh git, việc nền, dòng gắn PR, `onMessage`.
2. `work-command.ts`, `run-outcome.ts`: tên lệnh, kết quả.
3. `lane-time.ts`, `red-loops.ts`, `timeline-collector.ts`: chia thời gian, agent, vòng đỏ.
4. `work-items.ts`, `work-baseline.ts`, `hook-run-suggestion.ts`, `build-timelines.ts`.
5. Docs domain, ADR-0084, hướng dẫn tool.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-27 | Orchestrator (phiên Duet) tự viết spec theo `.claude/agents/analyst.md`; user duyệt kế hoạch 2026-12-27 và giao toàn quyền tới điểm dừng 1 nên tự duyệt GATE 1 |
| 1b Tư vấn | 2026-12-27 | advisor: bỏ qua — không port, context, migration, dependency hay hệ ngoài mới; hướng giải pháp đã chốt trong lộ trình vừa duyệt |
| 2 Design | 2026-12-27 | Bỏ qua: Cần UI không |
| 3 Khoá hành vi | 2026-12-27 | Bỏ qua: không có e2e (không màn hình, mọi AC khoá bằng unit) |
| 4 Implement | 2026-12-27 | Orchestrator tự làm theo `.claude/agents/implementer.md`. Bản thử ngoài repo chỉ dùng tham khảo |
| 5 Verify | 2026-12-27 | typecheck, unit và luật kiến trúc xanh ở máy cloud; CI xanh ở từng bản đã đẩy. Chưa chạy trên transcript thật |
| 6 Review | 2026-12-27 | Độc lập: reviewer và một lượt thử phá riêng, chỉ đọc — CHANGES_REQUESTED: 7 chỗ tool nói sai mà tự tin (PR hỏng tính là đã tạo, lệnh ghép đỏ đổ cho test, agent chạy cùng lúc tính là chạy lại, việc nền qua đêm tính là chờ lệnh…), 12 chỗ nên sửa. Đã sửa hết, trừ các giới hạn ghi ở "Ngoài phạm vi" |
| 6 Review vòng 2 | 2026-12-27 | Độc lập: kèm 36 đột biến — CHANGES_REQUESTED: 8 chỗ (PR có sẵn, vòng đỏ gộp các file test khác nhau, lệnh bị giết tính là đỏ, sang thẳng nhánh mới hụt thời gian, PR của nhánh khác…). Đã sửa hết và thêm test; chạy lại 46 đột biến, chỉ còn một đột biến tương đương |
| 6 Review vòng 3 | 2026-12-27 | Độc lập: chỉ phần sửa của vòng 2 — CHANGES_REQUESTED: 3 chỗ (việc làm sau PR trước bị tính sang việc sau, câu giao việc ở nhánh chung bị bỏ qua, chuyển hướng tính là phần được chọn). Đã sửa, có test; chạy lại đúng các ca đã báo, không mở vòng 4 |
| 6b Có gì mới | 2026-12-27 | Không có note: người dùng chưa thấy gì |
| 5b Dùng thử | 2026-12-27 | Bỏ qua: không có UI |
