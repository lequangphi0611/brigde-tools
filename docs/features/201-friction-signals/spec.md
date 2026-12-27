# 201 — Rút tín hiệu, che và gom nhóm (201b)

- Trạng thái: done (sửa 2026-12-27: vòng sửa bộ lọc sau lần chạy thật đầu tiên, `rulesVersion` 2, AC-13 và AC-14)
- Tool: session-coach
- Context: session-reading (đọc session)
- Cần UI: không
- Phần: 201b (trọn story 201, không có giao diện; lộ trình `docs/product/tools/session-coach/roadmap.md`)

## User story
Là admin dùng Claude Code hằng ngày, tôi muốn lệnh `session-scan` cho biết lỗi shell và prompt nào lặp qua nhiều session, và ghi 20 mẫu đã che bí mật ra một file trên máy tôi, để ở điểm dừng 1 tôi xem tay mẫu nào là chỗ vướng thật rồi quyết có làm tiếp Session Coach hay không, trước khi gửi gì cho AI.

## Hành trình
Admin ở máy chạy app, trong thư mục mã nguồn.
1. Chạy `pnpm -s session-scan --samples --path "<thư mục>"` cho WSL, rồi cho Windows. Màn hình thêm các dòng số đếm tín hiệu, vẫn dán lại được.
2. Mở file mẫu trong thư mục `.session-coach` ở thư mục người dùng, đánh dấu từng mẫu: đúng, báo nhầm, không rõ. File này **không dán lại**: đã che nhưng vẫn có trích đoạn prompt.
3. Báo orchestrator: các dòng số đếm, và ba con số đúng / báo nhầm / không rõ.
4. Xong thì `pnpm -s session-scan --delete-samples`.
5. Lỗi khi ghi file: dòng `SAMPLES … written=no`, exit 1, số đếm vẫn in đủ. Mỗi lần chạy là một file mẫu mới, nên ô đã đánh dấu không mất.

## Acceptance criteria

```gherkin
Scenario: AC-1 Chỉ lỗi shell thật mới thành tín hiệu
  Given kết quả tool có is_error thuộc lời gọi Bash hoặc PowerShell, nối bằng id sau khi đọc hết nguồn (kết quả có thể tới trước lời gọi)
  When chữ mở đầu bằng "Exit code N"
  Then xét thành tín hiệu; kết quả lỗi không có "Exit code" đếm ở noExitCode và chia tiếp theo AC-13
  And một id kết quả chỉ tính một lần
  And lệnh thoát mã 0 mà chính shell vẫn báo lỗi (vd "lệnh | tail") đếm ở hidden, lệnh quá giờ chuyển sang chạy nền đếm ở backgrounded; cả hai không thành tín hiệu
  And chữ của tool khác không được giữ lại

Scenario: AC-2 Lỗi bình thường không phải chỗ vướng
  When lệnh có chạy test, lint, typecheck, build, kể cả qua chương trình chạy hộ (uv run, python -m, turbo run, docker compose exec), lỗi không do chính shell báo và output không nói rõ là thiếu biến môi trường (riêng build thì câu "TÊN is not set" cũng đủ rõ)
  Then đếm ở expected, tách theo loại đáng lẽ được gán (dòng EXPECTED) để thấy bộ lọc có bỏ nhầm không
  When lệnh tìm kiếm hay so sánh (grep, rg, diff, test, which…) thoát mã 1 mà không có câu lỗi rõ (chưa hiểu, hoặc chỉ là câu chung chung ở dưới; lệnh so sánh thì mã 1 luôn là "có khác nhau")
  Then đếm ở expected
  And với lệnh tìm kiếm và thăm dò file, câu lỗi chung chung (git_state, bad_usage, http_error, script_error) coi như chưa hiểu, vì có thể là chữ của file đang được in ra
  When lệnh thăm dò file (ls, cat, head, find, Get-Content…) không thấy đường dẫn
  Then đếm ở probes

Scenario: AC-3 Phân loại lỗi
  Then mỗi tín hiệu lỗi có đúng một loại: env_missing, shell_syntax, command_not_found, module_not_found, wrong_directory, port_in_use, network, timeout, permission_denied, path_not_found, git_state, bad_usage, http_error, script_error, unclassified
  And env_missing, shell_syntax có thêm mã chi tiết: shell_unset, program_reported; wrong_dialect, quoting, heredoc, other
  And command_not_found, shell_syntax chỉ nhận từ dòng do shell in hoặc mã lỗi của Windows, không nhận câu giống vậy trong output của chương trình
  And thiếu biến môi trường tách khỏi sai cú pháp shell: "$env:X" hay "export" gõ nhầm shell là shell_syntax, không phải env_missing hay command_not_found
  And không hiểu output thì mới xét mã thoát theo quy ước: 124 là timeout, 126 là permission_denied, 127 là command_not_found
  And câu lỗi PowerShell nhận theo cả mã lỗi (CommandNotFoundException, ParserError…) vì câu chữ đổi theo ngôn ngữ Windows

Scenario: AC-4 Tín hiệu lỗi shell không có chữ tự do
  Then lệnh chỉ là nhãn trong danh sách biết trước (vd "pnpm install"), ngoài ra "other"; tên chương trình thiếu cũng vậy
  And chuỗi pipe lấy nhãn của lệnh cuối (lệnh quyết mã thoát), bỏ qua các lệnh chỉ cắt gọn output như tail, tee
  And lệnh ghép từ nhiều chương trình khác nhau là "multi"; chữ trong nháy và thân heredoc không bao giờ quyết định nhãn
  And tên biến môi trường chỉ giữ khi là chữ hoa có gạch dưới (hoặc trong danh sách quen như PATH) và không giống khoá bí mật, ngoài ra "other"
  And không giữ tham số, đường dẫn, tên gói, câu lỗi

Scenario: AC-5 Gom lỗi bằng khoá chính xác, trong từng nguồn
  Then khoá là loại lỗi và loại shell, cộng: tên biến hoặc tên chương trình thiếu; loại không có tên thì cộng nhãn lệnh; sai cú pháp thì cộng mã chi tiết
  And hai nguồn (WSL, Windows) không bao giờ gộp
  And unclassified, script_error và nhóm chỉ có nhãn "other", "multi" đếm riêng, không tính là mẫu lặp

Scenario: AC-6 Prompt lặp
  Given prompt người gõ (marked, inferred, queued)
  Then prompt quá ngắn hay chỉ là câu đẩy ("tiếp tục", "ok làm đi") đếm ở short, không gom
  And cùng chữ, cùng giờ ở hai session là một (duplicates)
  And hai prompt giống nhau từ 0,8 trở lên (Dice trên bộ ba ký tự, sau khi bỏ hoa thường, dấu, số, đường dẫn, URL, khối code) thì cùng nhóm, so với mẫu đại diện của nhóm
  And câu có phủ định không gộp với câu không phủ định; prompt dài hơn 500 ký tự chỉ gộp với prompt cùng cỡ
  And prompt qua SDK (entrypoint bắt đầu bằng "sdk") gom riêng, in số riêng, không tính vào G1
  And chỉ gom tối đa 3000 prompt khác nhau mới nhất, phần bỏ in ở overCap

Scenario: AC-7 Che bí mật trong trích đoạn prompt
  Then trích đoạn được che trước rồi mới cắt còn 160 ký tự
  And khối code, URL, email, đường dẫn, tên máy, IP, chuỗi giống khoá, số dài, giá trị sau từ khoá bí mật bị thay bằng nhãn
  And tên và giá trị ("TÊN = …", "tên": "…", cờ -p …) thì giá trị bị che; ký tự vô hình bị bỏ trước khi quét
  And còn nghi ngờ (có từ khoá mật khẩu, token, private key… trong câu) thì cả nhóm không có trích đoạn, chỉ ghi là đã giữ lại
  And bộ mẫu bí mật giả: 0 giá trị lọt vào màn hình, file mẫu, file tín hiệu

Scenario: AC-8 Hợp đồng tín hiệu có phiên bản
  Then kiểu FrictionSignal, FrictionPattern, SignalReport ở tools/session-coach/shared/signals/, có version = 2 và rulesVersion = 2
  And file ghi chủ sở hữu ("admin"), môi trường, trạng thái đọc; mỗi tín hiệu có mã dự án, session, thời điểm
  And số lệnh shell theo ngày, dự án, loại shell
  And bộ thu nhận hàm loại trừ theo tên thư mục dự án thô và thư mục làm việc của từng dòng: dự án bị loại không thành tín hiệu và không vào số đếm nào của tín hiệu (cờ của lệnh thuộc 203)
  And không có trường nào mang chữ thô; trích đoạn có kiểu riêng, chỉ hàm che tạo được

Scenario: AC-9 Số trên màn hình
  Then mỗi nguồn in thêm SIGNALS, ERROR_KIND (theo loại), NO_EXIT_CODE, HOOKS, REFUSED (theo hook, permission, invalid_input), UNCLASSIFIED, PROMPT_GROUPS, REPEATED (số mẫu theo số session: 2, 3–5, 6–10, trên 10) và G1
  And G1 đếm mẫu ứng viên lặp ở từ 3 session, tách shell và prompt, không tính lệnh bị từ chối; enough=yes khi từ 3 ứng viên, unknown khi đọc không trọn hoặc --days khác 30. Đạt G1 thật hay không do user chấm file mẫu
  And không in lệnh, tên biến, prompt, đường dẫn hay mã dự án

Scenario: AC-10 File 20 mẫu
  When có --samples
  Then ghi .session-coach/samples-<môi trường>-<mã đường dẫn nguồn>-<ngày giờ UTC>.md trong thư mục người dùng, ngoài repo, chỉ chủ file đọc được (Mac, Linux, WSL)
  And tối đa 20 mẫu mỗi nguồn: chia đều lỗi shell và prompt, thiếu bên nào lấy bên kia; nhiều session trước; mẫu dưới 3 session ghi rõ là chưa đủ lặp
  And mỗi mẫu có loại, nhãn lệnh hoặc trích đoạn đã che, số lần, số session, số dự án, khoảng ngày, tối đa 3 lần gần nhất ở 3 session khác nhau (giờ, id session, id lời gọi tool) để mở lại, và ô đánh dấu
  And mỗi lần chạy một file, không đè file đã chấm; không có session nào đọc được thì không ghi
  And đầu file ghi số session, khoảng ngày, và nói rõ khi lần đọc không trọn
  And cuối file có lỗi chưa hiểu (AC-14), lỗi biết loại mà chưa đủ cụ thể, và phần bộ lọc đã bỏ qua, theo nhãn lệnh
  When có --signals
  Then ghi thêm signals-<môi trường>-<mã đường dẫn nguồn>.json theo hợp đồng AC-8, chỉ các nhóm từ 2 session
  And file tín hiệu ghi đè file cũ cùng tên; tên file có sẵn là liên kết thì gỡ liên kết, không ghi vào đích của nó
  And không có --samples, --signals thì không ghi gì

Scenario: AC-11 Xoá
  When chạy --delete-samples
  Then chỉ xoá file do lệnh này đặt tên trong thư mục đó (kể cả tên cũ không có giờ), giữ hook-runs.json, in số file đã xoá, exit 0 kể cả khi không có gì

Scenario: AC-12 Biên
  Then luật L20 giữ nguyên, chỉ mở một ngoại lệ ghi file: cli/session-scan/scan-output.ts
  And lõi đọc vẫn không có gói ngoài, không nhắc tới cấu hình harness

Scenario: AC-13 Lệnh bị từ chối (2026-12-27)
  Given kết quả lỗi không có "Exit code" là câu do Claude Code hoặc hook viết
  Then chia thành hook, permission, invalid_input, user_refused, cancelled, other; cộng lại bằng noExitCode
  And permission gom theo nhãn lệnh, invalid_input gom theo kiểu sai (thiếu, lạ, sai kiểu, tool không nhận); thành nhóm refused_call
  Given có hook tự chạy lệnh thay cho Claude rồi trả kết quả bằng cách từ chối lệnh gốc
  And admin khai câu đánh dấu, từ báo đạt, từ báo hỏng trong .session-coach/hook-runs.json trên máy mình
  Then câu đánh dấu nằm trong ba dòng đầu và từ báo đạt đứng sau nó trên cùng dòng: passed, không phải chỗ vướng
  And từ báo hỏng đứng trước: failed, output xét như một lệnh đỏ bình thường (AC-2, AC-3); thành tín hiệu thì đếm ở failedSignals, không cộng vào signals
  And có câu đánh dấu mà không thấy từ nào: unclear; không có câu đánh dấu: blocked, thành nhóm refused_call, gom theo câu của hook như gom prompt
  And so không phân biệt hoa thường, toàn khổ, khoảng trắng; từ báo kết quả bằng chữ Latinh không dấu phải đứng riêng ("ok" không nằm trong "token-check")
  And chỉ gom tối đa 1000 câu khác nhau mỗi loại shell, phần bỏ đếm ở ungrouped
  When chưa có file khai
  Then mọi kết quả từ hook chỉ đếm ở unsorted, không nhóm nào là "bị chặn"; file mẫu liệt kê câu của hook để admin biết cần khai gì
  When file khai sai dạng
  Then HOOK_SETTING status=invalid reason=<mã>, exit 2, chưa đọc nguồn nào, không in lại chữ trong file
  And file mẫu có mục riêng tối đa 10 lệnh bị từ chối, câu của hook chỉ lấy một dòng (dòng đầu, hoặc dòng có câu đánh dấu) và che như prompt, vài dòng đầu có từ khoá bí mật thì không giữ; nhóm refused_call không tính vào G1
  And câu của hook không có trong hợp đồng tín hiệu, trong file tín hiệu, hay trên màn hình

Scenario: AC-14 Lỗi chưa hiểu xem được trong file mẫu (2026-12-27)
  Then file mẫu gom lỗi unclassified và kết quả "other" theo một dòng output, kèm số lần, số session, lệnh, mã thoát, lần gần nhất; tối đa 25 dòng
  And dòng đó chỉ giữ từ chung của câu lỗi và tên chương trình biết trước, chữ khác thành "[…]", số thành "N"; quanh nó có từ khoá bí mật thì không giữ gì; lệnh không in gì ghi rõ là không in gì
  And dòng đó không có trong hợp đồng tín hiệu hay trên màn hình; màn hình chỉ thêm số đếm (UNCLASSIFIED)
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `…/domain/signal-collector.test.ts` |
| AC-2 | unit | `…/domain/shell-error.test.ts` |
| AC-3 | unit | `…/domain/shell-error.test.ts` |
| AC-4 | unit | `…/domain/shell-command.test.ts`, `…/domain/shell-error.test.ts` |
| AC-5 | unit | `…/domain/signal-collector.test.ts` |
| AC-6 | unit | `…/domain/prompt-groups.test.ts`, `…/domain/signal-collector.test.ts` |
| AC-7 | unit | `…/domain/secret-mask.test.ts`, `run-session-scan.test.ts` |
| AC-8 | unit | `…/domain/signal-collector.test.ts`, `apps/app/src/architecture.test.ts` |
| AC-9 | unit | `run-session-scan.test.ts` |
| AC-10 | unit | `sample-file.test.ts`, `scan-output.test.ts`, `run-session-scan.test.ts` |
| AC-11 | unit | `scan-output.test.ts`, `run-session-scan.test.ts` |
| AC-12 | unit | `apps/app/src/architecture.test.ts` (L20) |
| AC-13 | unit | `…/domain/tool-refusal.test.ts`, `…/domain/signal-collector.test.ts`, `hook-setting.test.ts`, `sample-file.test.ts`, `run-session-scan.test.ts` |
| AC-14 | unit | `…/domain/output-line.test.ts`, `…/domain/signal-collector.test.ts`, `sample-file.test.ts`, `run-session-scan.test.ts` |

`…` = `apps/app/src/tools/session-coach/contexts/session-reading`; test của lệnh ở `apps/app/src/tools/session-coach/cli/session-scan/`.

## Hợp đồng API
Không có route HTTP. Hợp đồng nội bộ cho 203, 205, ở `apps/app/src/tools/session-coach/shared/signals/friction-signal.ts`:

- `SignalReport { version, rulesVersion, owner, shellCommands, patterns }`. File `--signals` thêm `source { environment, days, status, from, to }`.
- `FrictionPattern` = một nhóm: `{ kind: "shell_error", id, sessions, error, detail, subject, shell, command, countable, signals }` hoặc `{ kind: "repeated_prompt", id, sessions, viaSdk, signals }`, hoặc `{ kind: "refused_call", id, sessions, by, detail, shell, command, countable, signals }` (từ `version` 2).
- **203 bỏ qua `refused_call`**: MVP chỉ đếm; đề xuất về quyền và hook là giai đoạn sau.
- `FrictionSignal` = một lần vướng: `{ project, session, at }`; lỗi shell thêm `command`, `exitCode` (`null` khi hook chạy lệnh hộ); prompt thêm `excerpt`. `project`, `session` không gửi AI.
- `shellCommands` = `{ day, project, shell, count }`: mẫu số "mỗi 100 lệnh" của 208, sống lâu hơn transcript. `rulesVersion` khác nhau thì không so số trước với số sau.
- **Loại trừ dự án (203, 204):** truyền `isExcluded` vào `ExtractSignals`. Hàm nhận `{ project, cwd }`; khớp một trong hai thì loại. So theo ranh giới đoạn đường dẫn, không phân biệt hoa thường trên Windows, khớp cả tiền tố vì worktree và thư mục con là thư mục dự án khác; mục loại trừ không khớp dự án nào thì phải báo.
- **Khi đọc lại từ file (203):** kiểm schema, từ chối `version` lạ, kiểm độ dài và che lại trích đoạn, rồi ghi ra đúng nội dung sắp gửi AI cho user soát. User chỉ xem 20 mẫu ở điểm dừng 1, không phải mọi trích đoạn. Mặc định không gửi nhóm `viaSdk`.
- `id` của mẫu chỉ dùng trong một báo cáo. Khoá bền qua nhiều lần quét: lỗi shell là `(error, detail, subject, shell, command)`; prompt và câu của hook thì 205 phải quyết.

## Tác động domain
- Không bảng, không event app, không migration, không port mới trong lõi. Cổng ghi `ScanOutput` thuộc lệnh, không thuộc lõi đọc.
- Thuật ngữ mới (→ `ubiquitous-language.md`): Tín hiệu (`FrictionSignal`), Chỗ vướng (`FrictionPattern`), Báo cáo tín hiệu (`SignalReport`), Trích đoạn đã che (`MaskedText`), Mã dự án (`ProjectCode`), File mẫu.
- ADR: `docs/architecture/adr/0081-masked-signal-contract.md`.

## Quyết định thiết kế
- **D-1 Lỗi shell theo danh sách cho phép, prompt theo quét mẫu.** Lỗi shell không cần chữ tự do để gom, nên không giữ chữ nào. Prompt thì phải có chữ mới xem được, nên che, cắt, và bỏ khi nghi.
- **D-2 Chương trình ngoài danh sách là `other`, không in tên.** `$TOKEN` chạy nhầm như một lệnh cho ra `<giá trị>: command not found`; tên lạ có thể chính là bí mật. Cái mất: chưa biết tên chương trình lạ, chỉ biết có bao nhiêu.
- **D-3 Lỗi test, lint, typecheck, build là bình thường**, trừ khi chính shell báo lỗi (thiếu lệnh, sai cú pháp) hoặc output nói rõ thiếu biến môi trường. Đỏ rồi sửa là vòng làm việc của TDD; thiếu biến thì là đúng ví dụ user nêu.
- **D-4 `ls`, `cat` không thấy file là thăm dò**, không cấu hình nào sửa được.
- **D-5 Gom theo tên biến hay tên chương trình thiếu, bỏ nhãn lệnh**, vì cách sửa giống nhau dù lệnh nào gọi. Vision 12.9 ghi khoá gồm cả lệnh; nhãn lệnh vẫn nằm ở từng tín hiệu. Cùng lỗi ở Bash và PowerShell là hai mẫu, vì hai shell có thể có `PATH` khác nhau.
- **D-6 Số lần lặp tính theo session**, không theo số lỗi: Claude thử lại mười lần trong một session là một chỗ vướng.
- **D-7 Subagent tính vào session cha** (`sessionId` trên dòng).
- **D-8 Giống nhau là so ký tự, không so nghĩa.** Hai prompt cùng ý khác chữ sẽ không gộp. Ngưỡng 0,8 là tạm, chỉnh sau khi user xem mẫu.
- **D-9 Mẫu ghi theo từng nguồn**, tên file có mã đường dẫn, vì WSL và Windows nên chạy thành hai lệnh và lần sau không được đè lần trước.
- **D-11 Số trên màn hình là ứng viên, không phải kết luận.** Nhóm theo nhãn lệnh khá rộng nên dễ đủ 3; G1 chỉ đạt khi user chấm ít nhất 3 mẫu đúng.
- **D-12 `hidden` chỉ đếm.** Lỗi bị pipe nuốt có thật, nhưng nhận nó làm tín hiệu thì cũng nhận mọi file log có câu giống vậy. Số này lớn thì ít ứng viên chưa chắc là ít chỗ vướng.
- **D-13 Câu đánh dấu của hook khai trên máy, không ở mã nguồn.** Repo công khai, mà câu đó là chữ của dự án người dùng. Khai bằng file JSON cạnh file mẫu thay vì cờ của lệnh: gõ một lần, không vướng nháy và bảng mã của shell. Chưa khai thì nói "chưa biết", không đoán.
- **D-14 Hook chạy hộ và đỏ xét như lệnh đỏ thường**, nên thiếu chương trình hay thiếu biến vẫn thành tín hiệu, còn test đỏ thì không. Đếm riêng để `signals` còn so được với mã thoát.
- **D-15 Lệnh bị từ chối không tính vào G1.** Vision để hook và quyền ở giai đoạn sau; đưa phần đếm lên sớm vì nó chiếm phần lớn lỗi ở lần chạy thật. Tính vào G1 thì mốc dễ đạt bằng thứ MVP không đề xuất cách sửa.
- **D-16 Output dùng danh sách từ cho phép, không dùng bộ che của prompt.** Bộ bí mật giả cho thấy một từ thường đứng trơ trong output ("environment variable … is not set") lọt qua bộ che. Cái mất: câu lỗi không phải tiếng Anh gần như chỉ còn `[…]`, phải mở lại session.
- **D-17 Mỗi lần chạy một file mẫu.** Đè file là mất ô đã chấm. Cái mất: file dồn lại tới khi `--delete-samples`.
- **D-18 Loại lỗi mới** (`git_state`, `bad_usage`, `http_error`, `script_error`) lấy câu từ chạy thật git, coreutils, curl, gh, node, python ở phiên cloud, không phải từ transcript của user; chưa biết chúng giảm được bao nhiêu `unclassified`.
- **D-10 File tín hiệu (`--signals`) có từ story này** vì 203 nhận nó làm đầu vào; điểm dừng 1 không cần tới.

## Hiệu năng
- Cỡ dữ liệu: như 200. Mỗi lỗi shell giữ một bản ghi nhỏ, không giữ chữ; mỗi prompt giữ tối đa 500 ký tự đã chuẩn hoá tới khi gom xong. Phân loại lỗi chỉ xem 4000 ký tự đầu và 4000 ký tự cuối.
- Gom prompt: tối đa 3000 prompt khác nhau, so qua chỉ mục bộ ba ký tự; mục tiêu dưới 5 giây, có test đo.
- Hệ ngoài: không thêm lần gọi nào. Gọi AI: không.
- Chờ: dòng `PROGRESS` như 200; gom nhóm chạy sau khi đọc xong mỗi nguồn.

## Ngoài phạm vi
- Gửi AI, kiến thức harness (202, 203). Lưu DB, quét nền (205). Danh sách loại trừ (203 lọc bằng mã dự án).
- Đề xuất về hook và quyền (giai đoạn sau; ở đây chỉ đếm). Loại chỗ vướng khác: file đọc lại.
- Đọc tăng dần và khoá bền cho nhóm prompt (205).

## Câu hỏi mở
Không câu nào chặn. Trả lời ở điểm dừng 1:
- [ ] Có đạt G1 không, ở nguồn nào.
- [ ] Trong 20 mẫu, bao nhiêu là báo nhầm; loại nào sai nhiều nhất.
- [x] `unclassified` chiếm bao nhiêu so với lỗi đã phân loại. Bộ lọc 1, WSL, 2026-12-27: 243 trên 326 tín hiệu, và 2055 trên 2520 lỗi bị gạt vì không có mã thoát. Quá lớn, nên có vòng sửa này.
- [ ] Bộ lọc 2 còn bao nhiêu `unclassified`, và các câu lỗi đứng đầu là gì.
- [ ] `HOOKS`: `unclear` có gần 0 không, và `blocked` gồm những câu nào.
- [ ] Có mẫu nào lộ chữ không nên có không.

Câu lỗi trong test là tự dựng theo tài liệu và quan sát. Test xanh **không** chứng minh bộ lọc đúng trên transcript thật.

## Kế hoạch implement
1. `shared/signals/friction-signal.ts`; domain `shell-command.ts`, `shell-error.ts` (+ test).
2. Domain `secret-mask.ts` và bộ mẫu bí mật giả; `prompt-text.ts`, `prompt-groups.ts` (+ test).
3. Domain `signal-collector.ts`; application `extract-signals.ts` (+ test).
4. CLI: cờ mới, dòng in, `signal-line.ts`, `sample-file.ts`, `scan-output.ts`; mở ngoại lệ L20.
5. Docs domain, ADR-0081, hướng dẫn tool.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-26 | Orchestrator (phiên Duet) tự viết spec theo `.claude/agents/analyst.md`; user giao toàn quyền tới điểm dừng 1 nên tự duyệt GATE 1 |
| 1b Tư vấn | 2026-12-26 | advisor (solution): giữ kiến trúc, sửa R1–R10. Quyết: nhận hết. Đổi chính: loại trừ dự án trong bộ thu thay vì so mã băm; thiếu biến trong test, build vẫn là tín hiệu; G1 trên màn hình là ứng viên; thêm `hidden`, `backgrounded`, `detail`, `rulesVersion`, số lệnh theo ngày; tên biến chỉ giữ khi có `_`; so prompt bỏ dấu, tách câu phủ định và prompt dài khác cỡ |
| 2 Design | 2026-12-26 | Bỏ qua: Cần UI không |
| 3 Khoá hành vi | 2026-12-26 | Bỏ qua: không có e2e (lệnh CLI, mọi AC khoá bằng unit) |
| 4 Implement | 2026-12-26 | Orchestrator tự làm theo `.claude/agents/implementer.md`. Câu lỗi bash đối chiếu với bash thật của phiên cloud; PowerShell thì chưa |
| 5 Verify | 2026-12-26 | Phiên Duet: `pnpm typecheck`, `pnpm test`, `pnpm e2e:lock:check`, `pnpm migrations:check`, `pnpm bundle:check` xanh trước review; e2e do CI của PR #57 chạy |
| 5b Dùng thử | 2026-12-26 | Bỏ qua: không có UI |
| 6 Review | 2026-12-26 | Độc lập: hai agent `general-purpose` đọc `reviewer.md` và `solution-advisor.md` — CHANGES_REQUESTED: 5 must-fix (nhận nhầm `FileNotFoundError` là lỗi mạng, biến code là biến môi trường, khối PowerShell, test chạy qua chương trình khác, bí mật có từ khoá `mk`/`pw`/`DB_PASS` và số viết cách còn lọt), 7 should-fix, 2 nit; che bí mật 80/128 câu thử còn lọt. Sửa hết; còn 5/128, ghi ở ADR-0081 mục 4 |
| 6 Review vòng 2 | 2026-12-26 | Độc lập: agent `general-purpose` đọc `reviewer.md` — CHANGES_REQUESTED: 4 must-fix do bản sửa vòng 1 gây ra (từ `pass` nghĩa là đạt làm lọt giá trị theo sau, build mất câu "DATABASE_URL is not set", `Where-Object { }` cắt đôi chuỗi pipe, một biểu thức chậm theo luỹ thừa trên dòng toàn dấu cách), 3 should-fix. Sửa hết, có test cho từng ca và test thời gian |
| 6 Review vòng 3 | 2026-12-26 | Độc lập: agent `general-purpose` đọc `reviewer.md` — CHANGES_REQUESTED: 1 must-fix (cặp `admin, <mật khẩu>` lọt lại khi bớt giữ nhầm), 5 should-fix, 3 nit. Sửa hết, mỗi câu lọt thành một mẫu trong bộ bí mật giả |
| 6 Review vòng 4 | 2026-12-26 | Độc lập: agent `general-purpose` đọc `reviewer.md` — xác nhận các sửa vòng 3, thêm 1 must-fix một dòng (`dbmk:` lọt lại), 1 should-fix. Đã sửa |
| 6 Review vòng 5 | 2026-12-26 | Độc lập: agent `general-purpose` đọc `reviewer.md` — so 11 220 câu sinh tự động với hai bản trước, không câu nào lọt lại; 1 must-fix (thiếu một ký tự làm một test đỏ), ngoài ra không còn ý kiến. Đã sửa, bộ test xanh |
| 6b Có gì mới | 2026-12-26 | Không có note (lệnh chạy tay, chưa có trong app); orchestrator tự soạn |
| 1–4 Vòng sửa bộ lọc 1 | 2026-12-27 | User chạy thật ở WSL rồi chọn "Mở phiên sửa" theo đề xuất của orchestrator. AC-13, AC-14, D-13…D-18; `RULES_VERSION` 2, `SIGNAL_VERSION` 2. Bỏ qua tư vấn riêng: hướng giải pháp đã chốt với user, không thêm dependency hay hệ ngoài |
| 5 Verify vòng sửa 1 | 2026-12-27 | Phiên Duet: `pnpm typecheck`, `pnpm test`, `pnpm e2e:lock:check`, `pnpm bundle:check` xanh; e2e do CI của PR #57 chạy. Chạy thử cả lệnh trên dữ liệu tự dựng |
| 6 Review vòng sửa 1 | 2026-12-27 | Độc lập: agent `general-purpose` đọc `reviewer.md` — CHANGES_REQUESTED: 3 must-fix (câu lỗi chung chung trong file đang in ra thành tín hiệu giả, hook chạy hộ mất phần cuối output, cắt trước khi che), 6 should-fix, 3 nit. Sửa hết, mỗi ca một test |
| 6 Review vòng sửa 1, lần 2 | 2026-12-27 | Độc lập: agent `general-purpose` đọc `reviewer.md` — xác nhận 8 mục lần 1; CHANGES_REQUESTED: 1 must-fix (lệnh dò file quá giờ mất loại timeout), 3 should-fix (câu của hook đẩy lỗi thật khỏi danh sách, mã màu, câu đánh dấu ở dòng 2), 5 nit. Sửa hết |
