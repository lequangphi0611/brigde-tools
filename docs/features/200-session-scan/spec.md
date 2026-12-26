# 200 — Lõi đọc session và lệnh `session-scan` (200b)

- Trạng thái: approved
- Tool: session-coach
- Context: session-reading (đọc session)
- Cần UI: không
- Phần: 200b (trọn story 200, không có giao diện; lộ trình `docs/product/tools/session-coach/roadmap.md`)

## User story
Là admin dùng Claude Code hằng ngày ở WSL và Windows, tôi muốn chạy một lệnh chỉ đọc trên máy mình để biết app có đọc được transcript thật không (bao nhiêu session, khoảng ngày nào, mất bao lâu, dòng nào không hiểu, chạy từ Task Scheduler thì sao), để quyết ở điểm dừng 1 có làm tiếp Session Coach hay không, trước khi gửi gì cho AI hay làm giao diện.

## Hành trình
Admin (vai "Admin" trong `docs/product/users.md`) ở máy chạy app, trong thư mục bản cài.
1. Chạy cho WSL trước, rồi Windows: `pnpm -s session-scan --path "\\wsl.localhost\Ubuntu\home\ten\.claude\projects"`. Gõ được nhiều `--path` một lần, đọc theo đúng thứ tự gõ.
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
  When là UNC tới máy khác, "\\?\…", "\\.\…", đường dẫn tương đối, có ký tự điều khiển, hoặc dạng Mac/Linux
  Then PATH_REJECTED index=<n> reason=<mã>, exit 2, không gọi hệ file cho bất kỳ nguồn nào
  Given máy là Mac hoặc Linux
  When --path là đường dẫn tuyệt đối dạng "/…"
  Then nhận, môi trường là mac hoặc linux; dạng Windows và UNC bị từ chối (kể cả "//máy/thư mục")

Scenario: AC-2 Chỉ đọc, chỉ trong thư mục đã khai
  Then cổng đọc file không có thao tác ghi, đổi tên hay xoá
  And chỉ mở file .jsonl nằm trong thư mục đã khai; liên kết (symlink, junction) bên trong bị bỏ qua và đếm ở linksSkipped
  When đường dẫn trỏ tới thư mục cấu hình (có thư mục con "projects")
  Then đọc thư mục "projects" bên trong nó

Scenario: AC-3 Tách prompt người gõ khỏi mọi thứ khác
  Given dòng "user" có thể là prompt người gõ, kết quả tool, lệnh "/…", lệnh "!…", chữ do Claude Code tự chèn, hoặc dấu bị ngắt
  Then chỉ dòng người gõ được đếm là prompts; lệnh "/…" đếm ở slashCommands; còn lại không tính là prompt
  And dòng của subagent (isSidechain hoặc file subagent) không bao giờ là prompt người gõ
  And kết quả tool được nối với lời gọi tool cùng session bằng id; không nối được thì đếm ở unlinkedResults

Scenario: AC-4 Dòng lạ được đếm theo phiên bản, không bỏ im
  When một dòng không phải JSON object, có type chưa biết, hoặc là user/assistant nhưng cấu trúc khác dự kiến
  Then đếm lần lượt ở badJson, unknownType, badShape, theo phiên bản Claude Code
  And dòng không ghi phiên bản được tính cho phiên bản gần nhất trước nó trong cùng file, đầu file thì tính cho phiên bản đầu tiên gặp sau đó, cả file không có thì "none"
  And type lạ được in kèm số dòng; chỉ in khi khớp [a-z][a-z0-9_-]{0,39}, ngoài ra gộp vào "other"; tối đa 10 loại

Scenario: AC-5 Không đếm trùng dòng được chép
  Given /branch và --fork-session chép lịch sử sang file mới
  When một dòng có uuid đã gặp trong cùng nguồn
  Then dòng đó chỉ đếm ở copiedLines, không tính vào số khác

Scenario: AC-6 Đếm session và khoảng ngày
  Then sessions là số file session chính có ít nhất một dòng user/assistant không phải dòng chép; file subagent đếm riêng ở subagentFiles
  And from, to là ngày UTC sớm nhất và muộn nhất của các dòng đó; activeDays là số ngày có dòng
  And dòng ENTRYPOINTS đếm session theo giá trị entrypoint (để biết bao nhiêu session do script gọi claude -p), giá trị lạ dạng thì "other", không có thì "none"

Scenario: AC-7 File đang ghi dở và dòng quá dài
  When dòng cuối chưa có dấu xuống dòng và chưa phải JSON trọn vẹn
  Then đếm ở partialTails, không tính badJson
  When một dòng dài quá 32 MiB
  Then bỏ qua, đếm ở tooLong, không giữ cả dòng trong bộ nhớ, dòng sau vẫn đọc bình thường

Scenario: AC-8 Mỗi nguồn báo đúng lý do, nguồn khác vẫn chạy
  Then status của nguồn là một trong: ok, partial (có file không đọc được), empty (không có file .jsonl), unrecognized (có dòng nhưng không nhận ra dòng hội thoại nào),
       not_found, not_directory, no_access, timeout (một thao tác quá 60 giây), io_error, deadline, not_read
  And file không đọc được đếm ở filesFailed; hết giờ ở một file thì dừng nguồn đó

Scenario: AC-9 Đo thời gian và trạng thái distro
  Then dòng TIME có listMs, readMs, files, mib
  Given nguồn là WSL
  Then dòng DISTRO có before và after là running, stopped hoặc unknown, hỏi bằng "wsl.exe --list --running --quiet"
  And tên distro không vào tham số lệnh nào và không in ra

Scenario: AC-10 Trần thời gian và Ctrl+C
  Given --max-minutes 1–120 (mặc định 15)
  When hết thời gian
  Then nguồn đang đọc có status=deadline kèm số đã đếm được, nguồn chưa đọc status=not_read, dòng cuối PARTIAL, exit 1
  When bấm Ctrl+C
  Then ABORTED, exit 130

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
| AC-2 | unit | `…/infrastructure/node-session-files.test.ts`, `…/application/read-session-source.test.ts` |
| AC-3 | unit | `…/domain/transcript-line.test.ts`, `…/domain/source-tally.test.ts` |
| AC-4 | unit | `…/domain/transcript-line.test.ts`, `…/domain/source-tally.test.ts` |
| AC-5 | unit | `…/domain/source-tally.test.ts`, `…/application/read-session-source.test.ts` |
| AC-6 | unit | `…/domain/source-tally.test.ts`, `…/application/read-session-source.test.ts` |
| AC-7 | unit | `…/domain/line-splitter.test.ts`, `…/application/read-session-source.test.ts` |
| AC-8 | unit | `…/application/read-session-source.test.ts`, contract của `SessionFiles`, `run-session-scan.test.ts` |
| AC-9 | unit | `…/infrastructure/wsl-distro-status.test.ts`, `run-session-scan.test.ts` |
| AC-10 | unit | `…/application/read-session-source.test.ts`, `run-session-scan.test.ts` |
| AC-11 | unit | `run-session-scan.test.ts` (deps không có stdin), chạy thật bằng process con |
| AC-12 | unit | `run-session-scan.test.ts` |
| AC-13 | unit | `apps/app/src/architecture.test.ts` (L20) |

`…` = `apps/app/src/tools/session-coach/contexts/session-reading`; test của lệnh ở `apps/app/src/tools/session-coach/cli/session-scan/`.

## Hợp đồng API
Không có route HTTP. Hợp đồng nội bộ cho 201, 202, 205:

- **Cổng `SessionFiles`** (`tools/session-coach/shared/ports/session-files.port.ts`), chỉ đọc: `list(dir, opts)` và `read(file, opts)`. Lỗi là mã `SessionFileErrorCode` (`not_found`, `not_directory`, `no_access`, `timeout`, `io_error`), không kèm thông điệp của hệ điều hành vì thông điệp đó có đường dẫn.
- **Cổng `DistroStatus`**: `stateOf(distro)` → `running | stopped | unknown`, không đánh thức distro.
- **`ReadSessionSource`** (application): đọc một nguồn, gọi `onEvent(event, session)` cho từng sự kiện đã nhận ra (`prompt`, `slash_command`, `tool_use`, `tool_result`), trả `SourceReport` (số đếm). 201 nối bộ rút tín hiệu vào `onEvent`; 200 chỉ dùng số đếm.
- Sự kiện mang chữ thô của transcript: **chỉ sống trong bộ nhớ**, không log, không lưu, không ra khỏi máy. Che là việc của 201.

## Tác động domain
- Context mới `session-reading` của tool session-coach. Không bảng, không event app, không migration.
- Thuật ngữ mới (→ `ubiquitous-language.md`): Nguồn session (`SessionSource`), Môi trường nguồn (`SourceEnvironment`), Dòng transcript (`TranscriptLine`), Sự kiện session (`SessionEvent`), Prompt người gõ, Dòng lạ, Dòng chép, Báo cáo nguồn (`SourceReport`).
- ADR: `docs/architecture/adr/0080-session-transcript-source.md`.

## Quyết định thiết kế
- **D-1 Hai context thay vì một `coaching`.** Lộ trình để tên `coaching` là đề xuất. Lõi đọc là context riêng `session-reading`; chuyên gia harness (202 trở đi) là `coaching`. Lý do: vision đòi lõi đọc không biết gì về harness, và luật "context không import context khác" đã có test (L8, L9) nên biên được giữ sẵn. Hai bên nói chuyện bằng hợp đồng tín hiệu của 201.
- **D-2 Lõi nằm trong tool**, không thành package. Tách package khi làm skill cho member (vision 12.9).
- **D-3 Đọc cấu trúc quan sát được, không có tài liệu.** Tài liệu Claude Code nói rõ định dạng dòng là nội bộ và đổi giữa các bản. Vì vậy phân biệt ba mức: `unknownType` (thường là dòng phụ mới, ít hại), `badShape` (dòng hội thoại đổi dạng, đáng lo), `badJson`. Danh sách type phụ đã biết là theo quan sát.
- **D-4 Lọc trùng theo `uuid`.** Tài liệu nói `/branch` chép lịch sử sang file mới; không lọc thì một prompt thành "lặp ở nhiều session" và hỏng G1.
- **D-5 Đếm session theo entrypoint.** Session tạo bởi `claude -p` cũng được lưu và có prompt giống hệt nhau. 201 phải quyết cách xử lý; 200 đo trước xem có bao nhiêu.
- **D-6 Lệnh đọc cả khi distro tắt**, và in trạng thái trước/sau, để biết việc đọc có đánh thức distro không. Bot chạy nền (205) thì ngược lại: distro tắt là bỏ lượt.
- **D-7 Hạn giờ trong process.** Lệnh đua mỗi thao tác file với hạn 60 giây rồi thoát hẳn process, nên thao tác bị treo không giữ lệnh lại. Process con có hạn giờ như vision nêu là việc của 205, vì app nền không thoát được.
- **D-8 Đường dẫn đi qua `--path`.** Không phải bí mật, và Task Scheduler không gõ được. Có vào lịch sử shell trên chính máy đó.
- **D-9 In tên `type` lạ và `entrypoint`.** Đây là mã do Claude Code đặt, không phải chữ của người dùng, và đã lọc ký tự. Không có thì user báo lại được "có dòng lạ" mà không ai biết dòng gì.
- **D-10 Từ chối UNC lạ ngay ở lệnh đo**, không đợi 204, vì chỉ kiểm "có tồn tại" cũng đủ làm Windows tự xác thực tới máy đó (vision mục 7). Ổ mạng đã gán chữ cái thì chưa nhận ra được; để 204.

## Hiệu năng
- Cỡ dữ liệu: chưa biết, chính là thứ cần đo. Giả định 30 ngày, vài trăm tới vài nghìn file, tổng dưới 2 GiB. Đọc theo khối 1 MiB, giữ tối đa một dòng (trần 32 MiB) cộng tập `uuid` trong bộ nhớ (giả định dưới một triệu dòng, khoảng 100 MB).
- Hệ ngoài: hai lần gọi `wsl.exe` cho mỗi nguồn WSL, mỗi lần tối đa 10 giây.
- Gọi AI: không.
- Chờ: dòng `PROGRESS` ở stderr mỗi 5 giây; trần tổng 15 phút (`--max-minutes`); Ctrl+C dừng được.

## Ngoài phạm vi
- Rút tín hiệu, che bí mật, gom nhóm, file mẫu (201).
- Đọc cấu hình harness (202). Lưu nguồn, màn hình, đọc tiếp từ vị trí cũ (204, 205).
- Danh sách dự án loại trừ: cần trước 203; 200 không đưa nội dung ra ngoài.

## Câu hỏi mở
Không câu nào chặn. Cần kiểm chứng ở máy thật, lệnh in đủ để trả lời:
- [ ] Bản Claude Code trên máy user có dòng nào không nhận ra không (`unknownType`, `badShape`).
- [ ] Đọc WSL qua `\\wsl.localhost` mất bao lâu; chạy từ Task Scheduler có đọc được không; distro tắt có bị đánh thức không.
- [ ] Session do `claude -p` tạo chiếm bao nhiêu (`ENTRYPOINTS`).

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
