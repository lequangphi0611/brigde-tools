# 200 — Lõi đọc session và lệnh `session-scan` (200b)

- Trạng thái: done (sửa 2026-12-27 theo lần chạy thật đầu tiên: AC-1b)
- Tool: session-coach
- Context: session-reading (đọc session)
- Cần UI: không
- Phần: 200b (trọn story 200, không có giao diện; lộ trình `docs/product/tools/session-coach/roadmap.md`)

## User story
Là admin dùng Claude Code hằng ngày ở WSL và Windows, tôi muốn chạy một lệnh chỉ đọc trên máy mình để biết app có đọc được transcript thật không (bao nhiêu session, khoảng ngày nào, mất bao lâu, dòng nào không hiểu, chạy từ Task Scheduler thì sao), để quyết ở điểm dừng 1 có làm tiếp Session Coach hay không, trước khi gửi gì cho AI hay làm giao diện.

## Hành trình
Admin (vai "Admin" trong `docs/product/users.md`) ở máy chạy app, trong thư mục bản cài.
1. Thử đường dẫn trong vài giây: `pnpm -s session-scan --check-path --path "//wsl.localhost/Ubuntu/home/ten/.claude/projects"`. Được thì chạy lại không có `--check-path`, cho WSL trước rồi Windows. Gõ được nhiều `--path` một lần, đọc theo đúng thứ tự gõ.
2. Trong lúc đọc có dòng tiến độ. Xong thì mỗi nguồn (`s1`, `s2`…) có một nhóm dòng chỉ gồm số đếm, mã, thời gian, phiên bản Claude Code.
3. Dán lại các dòng đó cho orchestrator (điểm dừng 1), không phải lọc gì vì không có đường dẫn, tên dự án, lệnh hay prompt.
4. Chạy lại từ Task Scheduler, một lần khi distro đang chạy, một lần khi distro tắt (hướng dẫn tool có đoạn PowerShell).
5. Lỗi: dòng `SOURCE s1 status=<mã>` nói vì sao, nguồn khác vẫn được đọc. Không lưu gì nên chạy lại là đủ.

## Acceptance criteria

```gherkin
Scenario: AC-1 Đường dẫn được kiểm theo hệ điều hành, trước khi chạm hệ file
  Given máy chạy lệnh là Windows
  When --path là "C:\Users\ten\.claude\projects", "\\wsl.localhost\<distro>\…" hoặc "\\wsl$\<distro>\…" (dấu / cũng được)
  Then nhận, môi trường là windows hoặc wsl
  And dấu phân cách bị nhân đôi (pnpm trên Windows làm vậy với "\") được gộp lại trước khi kiểm
  When là UNC tới máy khác, "\\?\…", "\\.\…", đường dẫn tương đối, có "..", có ký tự điều khiển, hoặc dạng Mac/Linux
  Then PATH_REJECTED index=<n> reason=<mã>, exit 2, không gọi hệ file cho bất kỳ nguồn nào
  Given máy là Mac hoặc Linux
  When --path là đường dẫn tuyệt đối dạng "/…"
  Then nhận, môi trường là mac hoặc linux; dạng Windows và UNC bị từ chối (kể cả "//máy/thư mục")

Scenario: AC-1b Gõ gần đúng thì tự sửa phần chắc chắn, còn lại chỉ dẫn (2026-12-27)
  Given máy là Windows
  When đường dẫn mất một hoặc cả hai dấu phân cách ở đầu mà máy đúng là wsl.localhost hoặc wsl$
  Then thêm lại, in PATH_REPAIRED index=<n> reason=leading_separator, rồi kiểm tiếp như đường dẫn đủ
  And tên máy khác thì không bao giờ đoán, vẫn bị từ chối
  When đường dẫn bắt đầu bằng ~, %TÊN%, $TÊN, $env:TÊN
  Then reason=unexpanded
  And mọi lần từ chối có thêm lời chỉ dẫn ở stderr: sai ở đâu và mẫu đúng cho máy đang chạy; không in lại đường dẫn đã gõ

Scenario: AC-2 Chỉ đọc, chỉ trong thư mục đã khai
  Then cổng đọc file không có thao tác ghi, đổi tên hay xoá
  And chỉ mở <dự án>/<session>.jsonl (tên là id session), <dự án>/agent-*.jsonl và <dự án>/<session>/subagents/**/agent-*.jsonl; bản *.orphaned-*.jsonl chỉ đếm; không vào thư mục khác
  And liên kết (symlink, junction) bên trong bị bỏ qua và đếm ở links
  When đường dẫn trỏ tới thư mục cấu hình (có thư mục con "projects")
  Then đọc thư mục "projects" bên trong nó

Scenario: AC-3 Tách prompt người gõ khỏi mọi thứ khác
  Given dòng "user" có thể là prompt người gõ, kết quả tool, lệnh "/…", lệnh "!…", chữ do Claude Code tự chèn, hoặc dấu bị ngắt
  Then chỉ dòng người gõ được đếm là prompt, tách theo bằng chứng: marked (Claude Code ghi rõ là người), inferred (không thấy dấu hiệu máy tạo), queued (gõ lúc Claude đang chạy)
  And lệnh "/…" đếm ở slashCommands; tóm tắt compact, lượt hẹn giờ, chữ Claude Code chèn đếm ở machine
  And prompt trong session do SDK hay claude -p tạo đếm thêm ở viaSdk
  And dòng của subagent (isSidechain hoặc file subagent) không bao giờ là prompt người gõ
  And kết quả tool được nối với lời gọi bằng id trên cả nguồn; không nối được thì đếm ở unlinked
  And dòng TOOLS tách bash, powershell, other (không in tên tool khác vì tên MCP có thể là tên công ty), số lỗi của hai shell và trong đó bao nhiêu có dòng đầu "Exit code N"

Scenario: AC-4 Dòng lạ được đếm theo phiên bản, không bỏ im
  When một dòng không phải JSON object, có type chưa biết, hoặc là user/assistant nhưng cấu trúc khác dự kiến
  Then đếm lần lượt ở badJson, unknownType, badShape, theo phiên bản Claude Code
  And dòng không ghi phiên bản được tính cho phiên bản gần nhất trước nó trong cùng file, chưa gặp phiên bản nào thì "none"
  And badShape kèm mã lý do
  And type lạ được in kèm số dòng; chỉ in khi khớp [a-z][a-z0-9_-]{0,39}, ngoài ra gộp vào "other"; tối đa 10 loại

Scenario: AC-5 Không đếm trùng dòng được chép
  Given /branch và --fork-session chép lịch sử sang file mới
  When một dòng có uuid đã gặp trong cùng nguồn
  Then dòng đó chỉ đếm ở copied, không tính vào số khác
  And số file có dấu tách nhánh in ở forkedFiles: có file nhánh mà copied=0 nghĩa là cách lọc này không còn đúng
  And lời gọi tool có id đã gặp ở dòng không bị coi là chép thì đếm ở repeatedIds: số đếm đang bị thổi lên
  And file session chính được đọc trước file subagent, nên dòng trùng được tính ở file chính

Scenario: AC-6 Đếm session và khoảng ngày
  Then sessions là số file session chính có ít nhất một dòng user/assistant không phải dòng chép; file subagent đếm riêng ở subagents
  And chỉ tính --days ngày gần đây (1–3650, mặc định 30) theo ngày của dòng; dòng cũ hơn đếm ở older, file không sửa từ trước đó thì không mở và đếm ở old
  And from, to là ngày UTC sớm nhất và muộn nhất của các dòng đó; activeDays là số ngày có dòng
  And dòng ENTRYPOINTS đếm session theo giá trị entrypoint (để biết bao nhiêu session do script gọi claude -p); chỉ in giá trị trong danh sách biết trước, còn lại "other", không có thì "none"

Scenario: AC-7 File đang ghi dở và dòng quá dài
  When dòng cuối chưa có dấu xuống dòng và chưa phải JSON trọn vẹn
  Then đếm ở partialTails, không tính badJson
  When một dòng dài quá 32 MiB
  Then bỏ qua, đếm ở tooLong, không giữ cả dòng trong bộ nhớ, dòng sau vẫn đọc bình thường

Scenario: AC-8 Mỗi nguồn báo đúng lý do, nguồn khác vẫn chạy
  Then status của nguồn là một trong: ok, partial (có file không đọc được), empty (không có file transcript nào trong khoảng ngày), unrecognized (có dòng lạ mà không nhận ra dòng hội thoại nào; hoặc trong khoảng ngày không có dòng hội thoại nào còn dòng lạ thì sai dạng hay chiếm đa số; đứng trên partial),
       not_found, no_access, timeout (một thao tác quá 60 giây), io_error, deadline, not_read
  And file không đọc được đếm ở failed theo mã; hết giờ ở một file thì dừng nguồn đó

Scenario: AC-9 Đo thời gian và trạng thái distro
  Then dòng TIME có listMs, readMs, mib
  Given nguồn là WSL
  Then dòng DISTRO có state là running, stopped, not_installed hoặc unknown, hỏi bằng "wsl.exe --list" trước khi đọc
  And tên distro không vào tham số lệnh nào và không in ra

Scenario: AC-10 Trần thời gian và Ctrl+C
  Given --max-minutes 1–120 (mặc định 15)
  When hết thời gian
  Then nguồn đang đọc có status=deadline kèm số đã đếm được, nguồn chưa đọc status=not_read, dòng cuối PARTIAL, exit 1
  When bấm Ctrl+C
  Then ABORTED, exit 130, kể cả khi một thao tác file đang treo (khi đó mã thoát là của hệ điều hành)

Scenario: AC-10b Thử đường dẫn
  When chạy với --check-path
  Then mỗi nguồn một dòng PATH có env, status, số thư mục dự án, thời gian; không mở file nào

Scenario: AC-11 Chạy được từ Task Scheduler
  Then lệnh không đọc stdin, không cần TTY, không cần app đang chạy, không mở app.db, không đọc cấu hình của app

Scenario: AC-12 Màn hình không lộ nội dung
  Given transcript mẫu có đường dẫn, tên dự án, tên distro, lệnh, prompt, nhánh git, session id là các chuỗi đánh dấu
  When chạy trọn lệnh, cả khi thành công lẫn mọi loại lỗi
  Then stdout và stderr không chứa chuỗi đánh dấu nào
  And phiên bản chỉ in khi khớp dạng số phiên bản, ngoài ra "other"
  And lỗi ngoài dự kiến chỉ in FAIL internal, exit 1, không stack

Scenario: AC-13 Biên của lõi đọc
  Then code không phải test của context session-reading và các cổng của nó chỉ import node:* (chỉ ở infrastructure), và file của chính session-coach
  And không import shared/infrastructure, gói ngoài, context khác; không nhắc tới cấu hình harness
  And SessionFiles, DistroStatus chỉ khai ở tools/session-coach/shared/ports/; lớp cài thật chỉ dựng ở composition-root.ts
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `…/domain/session-source.test.ts`, `run-session-scan.test.ts` |
| AC-1b | unit | `…/domain/session-source.test.ts`, `run-session-scan.test.ts` |
| AC-2 | unit | `…/infrastructure/node-session-files.test.ts`, `…/application/read-session-source.test.ts` |
| AC-3 | unit | `…/domain/transcript-line.test.ts`, `…/domain/source-tally.test.ts` |
| AC-4 | unit | `…/domain/transcript-line.test.ts`, `…/domain/source-tally.test.ts` |
| AC-5 | unit | `…/domain/source-tally.test.ts`, `…/application/read-session-source.test.ts` |
| AC-6 | unit | `…/domain/source-tally.test.ts`, `…/application/read-session-source.test.ts` |
| AC-7 | unit | `…/domain/line-splitter.test.ts`, `…/application/read-session-source.test.ts` |
| AC-8 | unit | `…/application/read-session-source.test.ts`, contract của `SessionFiles`, `run-session-scan.test.ts` |
| AC-9 | unit | `…/infrastructure/wsl-distro-status.test.ts`, `run-session-scan.test.ts` |
| AC-10 | unit | `…/application/read-session-source.test.ts`, `run-session-scan.test.ts`, `exit-process.test.ts` |
| AC-10b | unit | `run-session-scan.test.ts` |
| AC-11 | unit | `run-session-scan.test.ts` (deps không có stdin), chạy thật bằng process con |
| AC-12 | unit | `run-session-scan.test.ts` |
| AC-13 | unit | `apps/app/src/architecture.test.ts` (L20) |

`…` = `apps/app/src/tools/session-coach/contexts/session-reading`; test của lệnh ở `apps/app/src/tools/session-coach/cli/session-scan/`.

## Hợp đồng API
Không có route HTTP. Hợp đồng nội bộ cho 201, 202, 205:

- **Cổng `SessionFiles`** (`tools/session-coach/shared/ports/session-files.port.ts`), chỉ đọc: `list`, `info`, `read`. Lỗi là `SessionFileError` chỉ mang mã (`not_found`, `no_access`, `timeout`, `io_error`), không kèm thông điệp của hệ điều hành vì thông điệp đó có đường dẫn.
- **Cổng `DistroStatus`**: `stateOf(distro)` → `running | stopped | not_installed | unknown`, không đánh thức distro.
- **`ReadSessionSource.run(source, options)`** (application): đọc một nguồn, trả `SourceReport` (số đếm). `options.onEvent(event, context)` nhận từng sự kiện: `prompt { text, evidence }`, `slash_command { name }`, `machine_text`, `tool_use { toolUseId, tool, input }`, `tool_result { toolUseId, isError, text }`. `context` có đầu dòng (`uuid`, `at`, `sessionId`, `cwd`, `version`, `entrypoint`, `sidechain`, `forked`), cờ `subagent`, `project`, `file`, và `endOffset`. `project` và `file` có tên thư mục của user nên chỉ ở bộ nhớ; 203 cần `project` để loại trừ dự án vì `cwd` có thể trống hoặc đổi giữa session. Dòng chép và dòng ngoài khoảng ngày không phát sự kiện. 201 nối bộ rút tín hiệu vào `onEvent`; 200 chỉ dùng số đếm.
- **Chưa đủ để đọc tăng dần (205 mở rộng):** `read` chưa nhận vị trí bắt đầu; vị trí cuối file chưa được trả; tập `uuid` và bảng nối lời gọi chỉ sống trong một lần đọc.
- Sự kiện mang chữ thô của transcript: **chỉ sống trong bộ nhớ**, không log, không lưu, không ra khỏi máy. Che là việc của 201.

## Tác động domain
- Context mới `session-reading` của tool session-coach. Không bảng, không event app, không migration.
- Thuật ngữ mới (→ `ubiquitous-language.md`): Nguồn session (`SessionSource`), Môi trường nguồn (`SourceEnvironment`), Dòng transcript (`TranscriptLine`), Sự kiện session (`SessionEvent`), Prompt người gõ, Dòng lạ, Dòng chép, Báo cáo nguồn (`SourceReport`).
- ADR: `docs/architecture/adr/0080-session-transcript-source.md`.

## Quyết định thiết kế
- **D-1 Hai context thay vì một `coaching`.** Lộ trình để tên `coaching` là đề xuất. Lõi đọc là context riêng `session-reading`; chuyên gia harness (202 trở đi) là `coaching`. Lý do: vision đòi lõi đọc không biết gì về harness, và luật "context không import context khác" đã có test (L8, L9) nên biên được giữ sẵn. Hai bên nói chuyện bằng hợp đồng tín hiệu của 201.
- **D-2 Lõi nằm trong tool**, không thành package. Tách package khi làm skill cho member (vision 12.9).
- **D-3 Đọc cấu trúc quan sát được, không có tài liệu.** Tài liệu Claude Code nói rõ định dạng dòng là nội bộ và đổi giữa các bản. Vì vậy phân biệt ba mức: `unknownType` (thường là dòng phụ mới, ít hại), `badShape` (dòng hội thoại đổi dạng, đáng lo), `badJson`. Danh sách type phụ đã biết là theo quan sát.
- **D-4 Lọc trùng theo `uuid`.** Tài liệu nói `/branch` chép transcript; không lọc thì một prompt thành "lặp ở nhiều session" và hỏng G1. Tài liệu **không** nói `uuid` được giữ nguyên, nên đây là giả định; `forkedFiles` và `copied` cho biết giả định còn đúng không.
- **D-5 Đếm riêng session và prompt do `claude -p`/SDK tạo.** Các session này cũng được lưu và có prompt giống hệt nhau. 200 đo xem có bao nhiêu; 201 quyết cách tính.
- **D-6 Lệnh đọc cả khi distro tắt**, và in trạng thái trước khi đọc: `state=stopped` mà đọc được nghĩa là việc đọc đã đánh thức distro. Bot chạy nền (205) thì ngược lại: distro tắt là bỏ lượt.
- **D-7 Hạn giờ trong process.** Mỗi thao tác file có hạn 60 giây. Thao tác treo không huỷ được và làm cả `process.exit` treo theo (đo trên Node 22.24, Linux), nên khi còn thao tác treo thì lệnh tự kết thúc process sau khi in xong. Process con có hạn giờ là việc của 205, vì app nền không tự kết thúc được.
- **D-8 Đường dẫn đi qua `--path`.** Không phải bí mật, và Task Scheduler không gõ được. Có vào lịch sử shell trên chính máy đó.
- **D-9 In tên `type` lạ**, đã lọc ký tự: đây là mã do Claude Code đặt; không in thì user chỉ báo được "có dòng lạ" mà không biết dòng gì. `entrypoint` thì khác: chương trình chủ đặt được qua biến môi trường, nên chỉ in giá trị biết trước.
- **D-10 Từ chối UNC lạ ngay ở lệnh đo**, không đợi 204, vì chỉ kiểm "có tồn tại" cũng đủ làm Windows tự xác thực tới máy đó (vision mục 7). Ổ mạng đã gán chữ cái thì chưa nhận ra được; để 204.
- **D-11 Ưu tiên dấu hiệu rõ rồi mới đoán prompt.** Có dấu "người gõ" thì `marked`; không có dấu nào thì `inferred`. Hai số in riêng để biết phần đoán lớn tới đâu.
- **D-12 Kiểu tín hiệu của 201 đặt ở `tools/session-coach/shared/`**, phần rút tín hiệu và che nằm trong `session-reading`: luật L9 không cho context `coaching` import thẳng context này.

## Hiệu năng
- Cỡ dữ liệu: chưa biết, chính là thứ cần đo. Giả định 30 ngày, vài trăm tới vài nghìn file, tổng dưới 2 GiB. Đọc theo khối 1 MiB, giữ tối đa một dòng (trần 32 MiB) cộng tập `uuid` trong bộ nhớ (giả định dưới một triệu dòng, khoảng 100 MB). Đo ở phiên cloud với dữ liệu tự dựng trên đĩa cục bộ: 183 MiB, 60 000 dòng, 0,85 giây.
- Hệ ngoài: tối đa hai lần gọi `wsl.exe` cho mỗi nguồn WSL, mỗi lần tối đa 10 giây.
- Gọi AI: không.
- Chờ: dòng `PROGRESS` ở stderr mỗi 5 giây; trần tổng 15 phút (`--max-minutes`); Ctrl+C dừng được.

## Ngoài phạm vi
- Rút tín hiệu, che bí mật, gom nhóm, file mẫu (201).
- Đọc cấu hình harness (202). Lưu nguồn, màn hình, đọc tiếp từ vị trí cũ (204, 205).
- Danh sách dự án loại trừ: cần trước 203; 200 không đưa nội dung ra ngoài.

## Câu hỏi mở
Không câu nào chặn. Cần kiểm chứng ở máy thật, lệnh in đủ để trả lời:
- [x] Bản Claude Code trên máy user có dòng nào không nhận ra không (`unknownType`, `badShape`). WSL, 2026-12-27: `status=ok`, `badShape=0`, `badJson=0`; `unknownType` chỉ là các loại dòng phụ mới.
- [ ] Đọc WSL qua `\\wsl.localhost` mất bao lâu (2026-12-27, distro đang chạy: 1,6 GiB, 637 file, 38 giây); chạy từ Task Scheduler có đọc được không; distro tắt có bị đánh thức không.
- [x] Session do `claude -p` tạo chiếm bao nhiêu (`ENTRYPOINTS`, `viaSdk`). WSL: không có.
- [ ] `uuid` có giữ nguyên khi tách nhánh không (`forkedFiles` so với `copied`). WSL: `forkedFiles=0` nên chưa trả lời được.
- [x] Dấu hiệu người gõ có ở bản user đang dùng không (`marked` so với `inferred`). Có: `inferred=0`.

Transcript mẫu trong test là tự dựng theo quan sát, vì phiên cloud không có transcript thật. Test xanh **không** chứng minh đọc đúng định dạng thật; lần chạy trên máy thật mới trả lời.

## Kế hoạch implement
1. Domain: `session-source.ts`, `line-splitter.ts`, `transcript-line.ts`, `source-tally.ts` (+ test).
2. Port `SessionFiles`, `DistroStatus`; fake ở `test-harness/`; contract test.
3. Application: `read-session-source.ts` (+ test).
4. Infrastructure: `node-session-files.ts`, `wsl-distro-status.ts`; hàm dựng ở composition root.
5. CLI `cli/session-scan/`, script `session-scan` ở `package.json` gốc.
6. Luật L20, docs domain, ADR-0080, hướng dẫn tool.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-26 | Orchestrator (phiên Duet) tự viết spec theo `.claude/agents/analyst.md`; user giao toàn quyền tới điểm dừng 1 nên tự duyệt GATE 1 |
| 1b Tư vấn | 2026-12-26 | advisor (solution): giữ kiến trúc, sửa R1–R9: gộp dấu phân cách bị pnpm nhân đôi, số 0 phải tự giải thích (`TOOLS`, `BAD_SHAPE`), ưu tiên dấu hiệu người gõ, `--days`, chỉ nhận đúng vị trí file, `uuid` là giả định, sự kiện đủ trường cho 201 và 205, đọc `wsl.exe` cả hai bảng mã, `--check-path`, chỉ in entrypoint biết trước; bỏ trạng thái distro sau khi đọc. Quyết: nhận hết. Không điểm nào phải hỏi user |
| 2 Design | 2026-12-26 | Bỏ qua: Cần UI không |
| 3 Khoá hành vi | 2026-12-26 | Bỏ qua: không có e2e (lệnh CLI, mọi AC khoá bằng unit) |
| 4 Implement | 2026-12-26 | Orchestrator tự làm theo `.claude/agents/implementer.md`. Thử thao tác file treo thật (FIFO) thì thấy `process.exit` cũng treo, nên thêm `exit-process.ts` (D-7) |
| 5 Verify | 2026-12-26 | Phiên Duet: `pnpm typecheck`, `pnpm test` (677 file, 9465 test), `pnpm e2e:lock:check`, `pnpm migrations:check` xanh trước review; e2e do CI của PR #57 chạy |
| 5b Dùng thử | 2026-12-26 | Bỏ qua: không có UI. Chạy thật lệnh ở phiên cloud trên dữ liệu tự dựng (183 MiB) |
| 6 Review | 2026-12-26 | Độc lập: hai agent `general-purpose` đọc `reviewer.md` và `solution-advisor.md` — 1 must-fix (`status=ok` khi định dạng đổi hẳn mà có dòng cũ), 6 should-fix, 5 nit, 5 góp ý giải pháp; không mục `chặn`. Sửa hết phần thuộc 200; phần đọc tăng dần để 205 |
| 6 Review vòng 2 | 2026-12-26 | Độc lập: agent `general-purpose` đọc `reviewer.md` — APPROVE, không must-fix; 1 should-fix (session cũ đọc được che định dạng mới lạ), 2 nit, đã sửa hết |
| 6b Có gì mới | 2026-12-26 | Không có note (lệnh chạy tay, chưa có trong app); orchestrator tự soạn |
| 4 Sửa sau lần chạy thật | 2026-12-27 | User gõ đường dẫn WSL bằng dấu `\` thì bị `not_absolute`, gõ dấu `/` thì được; không biết chính xác chuỗi đã tới lệnh. Thêm AC-1b. Review: xem dòng "6 Review" của vòng sửa bộ lọc ở spec 201 |
