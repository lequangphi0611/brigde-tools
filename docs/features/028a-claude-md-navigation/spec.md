# 028a — `CLAUDE.md` gốc chỉ điều hướng; hướng dẫn riêng tool translator; docs theo tool; cấu trúc đích backend

- Trạng thái: approved
- Tool: platform (cấu trúc repo)
- Context: không (docs, cấu trúc repo)
- Cần UI: không
- Nguồn: `docs/product/epics/platform.md` mốc M1; `docs/product/roadmap.md` dòng 028a. ADR: `docs/architecture/adr/0028-per-tool-structure-backend-and-docs.md` (Proposed)

## User story
Là người (hoặc agent Claude Code) được giao sửa một chỗ trong Bridge Tools, tôi muốn `CLAUDE.md` gốc chỉ cho tôi biết đọc gì và vào thư mục nào theo tool tôi đang sửa (hay phần dùng chung), để không phải đọc một đoạn "trạng thái" dài liệt kê mọi story và không đặt file sai chỗ khi app có thêm tool.

## Hiện trạng (dữ kiện)
- `CLAUDE.md` gốc: 76 dòng nhưng 13 695 ký tự; mục "Dự án" 5 184 ký tự, trong đó một dòng "Trạng thái hiện tại" 4 821 ký tự liệt kê story 005a…027, ADR, tên lớp, dòng log. File này nạp vào **mọi** phiên và mọi subagent.
- Dòng mở đầu vẫn mô tả app là "GH Issue Translator", trong khi app đã là shell "Bridge Tools" nhiều tool (ADR-0017) và có tool thứ hai trong lộ trình (`docs/product/tools/prompt-coach/`).
- Docs nghiệp vụ của translator nằm rải: `docs/product/vision.md` (vision translator, đồng thời là chỗ skill `/roadmap` ghi danh sách tool), `docs/product/roadmap.md` (sổ story toàn app + MVP translator + chỉ mục epic), `docs/domain/*` (mọi context hiện có là của translator), `docs/features/*` (số `NNN` chung toàn repo). Không có trang nào gom "mọi thứ của translator".
- Tham chiếu bằng chữ trong repo (không có tham chiếu nào từ code `.ts/.mjs/.json`): `docs/features/` 71 chỗ / 42 file; `docs/domain/` 24 / 15; `docs/product/roadmap.md` 31 / 21; `docs/product/vision.md` 10 chỗ / 8 file (README gốc, `CLAUDE.md`, epic platform, vision prompt-coach, skill `roadmap` và `design-brief`, agent `analyst` và `strategist`; **không** spec/ADR cũ nào). Link markdown tương đối chỉ ~20 (chủ yếu trong `docs/product/`).
- Phần lớn thông tin vận hành trong đoạn "trạng thái" đã có ở nơi khác: dòng log ở `docs/spikes/diagnose.md` và `docs/operations/README.md`, luật HTTP ở `apps/app/src/CLAUDE.md`, harness ở `docs/architecture/testing-harness.md`.

## Phản biện
1. **"Sắp docs theo tool" nếu hiểu là dời thật `docs/features/`, `docs/domain/`, roadmap vào thư mục tool thì không đáng giá ở cỡ S.** Số `NNN` chung toàn repo; story platform (028–035) không thuộc tool nào; skill `/feature`, `/bugfix`, `/roadmap` và 6 agent hard-code các đường dẫn đó (tính số `NNN` tiếp theo từ `docs/features/`); ~100 tham chiếu trong spec/ADR cũ sẽ gãy hoặc phải sửa hàng loạt lịch sử. Lợi ích điều hướng đạt được bằng **hướng dẫn tool + chỉ mục**. Khuyến nghị (phương án B, xem Câu hỏi 1): chỉ dời `vision.md` của translator (8 file tham chiếu, không spec cũ nào), còn lại giữ toàn cục.
2. **Viết lại `CLAUDE.md` gốc đổi hành vi của mọi agent.** Implementer/reviewer/e2e-writer dựa vào các luật trong file đó (khoá e2e, `runClaudeCli`, composition root, core-translate không import `apps/`, migration, không đưa dữ liệu công ty vào truy vấn web). Bỏ "trạng thái" thì được, làm rơi **luật** thì không: AC-3 khoá danh sách luật phải còn.
3. **Hướng dẫn tool có thể thành "đoạn trạng thái" thứ hai.** Nếu mỗi story lại thêm một câu vào hướng dẫn tool thì sau 10 story lặp lại vấn đề. Hướng dẫn tool mô tả **hiện trạng theo màn hình / context / thư mục**, không theo story; có quy ước "cập nhật khi thêm màn, context, lệnh, ADR", không ghi nhật ký (AC-5).
4. **Đường dẫn trong hướng dẫn sẽ đổi ở 028b.** 028a ghi đường dẫn **hiện tại** (để phiên mới dùng được ngay) và ghi cấu trúc đích ở ADR-0028; 028b cập nhật hướng dẫn. Một kiểm tự động đường dẫn (AC-7) làm 028b không thể quên.
5. **Thứ tự với roadmap.** Roadmap ghi nhóm "Vận hành" (049 → 051 → 048 → 050) "làm trước 028", và hiện cả bốn chưa xong. 028a chỉ đụng docs nên xung đột thấp (trừ đoạn "trạng thái" của `CLAUDE.md` mà các PR đó hay thêm câu vào); 028b dời code backend mà 048/050 sửa nên xung đột cao (Câu hỏi 4).
6. **Không có e2e.** Story không đổi hành vi người dùng, nên bước 3 (`e2e-writer`, lock) được thay bằng: kiểm đường dẫn tự động trong `pnpm verify` + kịch bản "phiên mới" chạy ở bước 5. `e2e/specs/**` và `e2e/specs.lock.json` không đổi.
7. Cỡ: vẫn S nếu giữ phương án B (viết 1 file hướng dẫn tool + 1 chỉ mục + viết lại `CLAUDE.md` + 1 ADR + sửa ~10 file tham chiếu + 1 test nhỏ). Dời cả features/domain (phương án C) thì thành M và rủi ro gãy workflow.

## Cấu trúc đích (chốt ở 028a)

### Docs (phương án B, khuyến nghị)

```
CLAUDE.md                                  # điều hướng: app nhiều tool, đọc gì khi sửa tool X / shared, luật bắt buộc, lệnh chung, workflow
apps/app/src/CLAUDE.md, apps/app/web/CLAUDE.md   # quy ước code backend / web (giữ, bổ sung chỗ thiếu)
docs/
  README.md                                # cập nhật: thêm docs/product/tools/<tool>/
  product/
    README.md                              # MỚI: chỉ mục cấp app: danh sách tool → hướng dẫn tool, epic, sổ story, quy ước số NNN
    roadmap.md                             # giữ: sổ đăng ký mọi story (MVP translator + epic + chỉ mục tool)
    epics/<slug>.md                        # giữ
    tools/
      translator/
        README.md                          # MỚI: hướng dẫn tool translator
        vision.md                          # git mv từ docs/product/vision.md
      prompt-coach/
        README.md                          # MỚI, ngắn: chưa có code; trỏ vision/roadmap, thư mục đích theo ADR-0028
        vision.md, roadmap.md              # giữ
  features/NNN-slug/spec.md                # giữ toàn cục; _template.md thêm dòng "Tool:"
  domain/                                  # giữ toàn cục; context-map.md thêm cột "Tool"
  architecture/adr/                        # giữ; thêm ADR-0028
  operations/README.md                     # giữ; thêm mục "Dòng trạng thái trong log" (bảng tiền tố)
  spikes/                                  # giữ
```

### Backend
Theo ADR-0028 mục 2–3: `apps/app/src/tools/<tool>/{contexts,queries,http,shared,cli,test-harness}`, `contexts/` gốc cho context nền tảng, `shared/` là kernel kỹ thuật, migration một chuỗi giữ nguyên, `packages/core-translate` và `e2e/specs/` không đổi. 028a **không** dời code.

### Nội dung `CLAUDE.md` gốc (đích)
1. Dự án: Bridge Tools là app localhost nhiều tool (shell, tool registry); danh sách tool (1 dòng/tool → hướng dẫn tool); vận hành trên Windows → `docs/operations/README.md`.
2. Bảng "Sửa gì → đọc gì": tool translator → `docs/product/tools/translator/README.md`; tool prompt-coach → hướng dẫn của nó; phần dùng chung backend (server, sqlite, log, bus, CLI service) → `apps/app/src/CLAUDE.md` + ADR-0028; shell web / `shared/ui` → `apps/app/web/CLAUDE.md` + ADR-0017; thêm tool mới → ADR-0017 + ADR-0028 + `/roadmap`; thuật ngữ / context → `docs/domain/`; harness/e2e → `docs/architecture/testing-harness.md`.
3. Lệnh chung (`install`, `verify`, `typecheck`, `test`, `e2e`, `tokens`, `dev`, `start` một dòng, `diagnose`, `service` một dòng → operations README). Lệnh riêng translator (`translate-issue`, `github-check`, `toast-check`) chuyển sang hướng dẫn tool.
4. Kiến trúc tổng ngắn + luật bắt buộc (AC-3).
5. Test harness và e2e lock (giữ nguyên ý).
6. Workflow (giữ nguyên ý, rút gọn câu).

### Nội dung hướng dẫn tool translator (đích)
Nghiệp vụ (1 đoạn + link vision); bảng màn hình: route → feature web (`apps/app/web/src/tools/translator/features/<x>`) → read model / use case backend → context → ADR chính; context sở hữu + doc (`docs/domain/bounded-contexts/*.md`); thư mục code web + backend **hiện tại** và ghi chú "đổi ở 028b theo ADR-0028"; hệ ngoài và adapter (gh, Claude CLI qua `runClaudeCli`, toast PowerShell); e2e: spec trong `e2e/specs/` (hiện mọi spec đều là của translator), harness; lệnh riêng; bảng kiểm Windows (`docs/spikes/diagnose.md` theo mục); dòng log của tool (link bảng ở operations README); bẫy đã biết (mốc theo dõi là `Issue.updatedAt`; Projects v2 không sort theo thời gian phía server); cách tìm spec của tool (roadmap + `Tool:`).

### Bảng chuyển chỗ thông tin từ đoạn "trạng thái hiện tại"

| Thông tin | Đích |
|---|---|
| Danh sách story đã làm (005a…027) | `docs/product/roadmap.md` (đã có ✅) + spec; **không** chép sang hướng dẫn tool dạng danh sách story |
| Màn hình / route đã có (`/`, `/issues/:id`, `/queue`, `/status`, `/backlog`, `/onboarding`, `/projects/new`, panel issue) | Hướng dẫn tool: bảng màn hình |
| Lớp/ khái niệm chính (`PollCycle`, `PollRound`, `PollScheduler`, `TranslationWorker`, `LoadIssueOnDemand`, `SyncConfiguredProjects`, `InspectProject`, `AddProject`, `UnreadQuery`, `QueueQuery`, `BuildInfo`…) | Đã có ở `docs/domain/ubiquitous-language.md`; hướng dẫn tool trỏ tới, nêu theo context |
| ADR theo khả năng (0003, 0005, 0010, 0012–0027) | Hướng dẫn tool: cột ADR của bảng màn hình + mục "ADR liên quan" |
| Dòng log `[poll]` (`IDLE no_project`, `project=<seq>`), `[queue] PAUSE\|RESUME`, `[translate] CANCEL`, `[toast]`, `[check]`, `[projects] SYNC\|INSPECT\|ADD`, `[storage] FAIL`, `[load-issue]`, `[open-issue]`, `[startup] version= \| FAIL already_running`, `[service]`, `[launcher]`, `[deploy]`, `[rollback]` | `docs/operations/README.md` mục mới "Dòng trạng thái trong log" (tiền tố → ai in → ý nghĩa → mục kiểm trong `diagnose.md`); `apps/app/src/CLAUDE.md` bổ sung tiền tố còn thiếu (`[storage]`, `[deploy]`, `[rollback]`) vào câu quy ước |
| Log file `<dataDir>/logs/app.log`, xoay vòng 1 MiB × 5; instance thứ hai không đụng log | `docs/operations/README.md` (kiểm có chưa, thiếu thì thêm) |
| Luật route write bắt buộc `Content-Type: application/json`; kiểm Host, CSP | Đã có ở `apps/app/src/CLAUDE.md` |
| Harness `POST /__test__/translator/outputs` | Đã có ở `docs/architecture/testing-harness.md` |
| Kill cây process trên Windows kiểm theo `diagnose.md`; 007a/007 đã kiểm trên Windows, bước 1–8 kiểm khi vận hành | Hướng dẫn tool, mục "Bảng kiểm Windows" |
| Chi tiết `pnpm start` (config, `project`/`projects` tuỳ chọn, `[poll] IDLE`, onboarding) | Hướng dẫn tool (mục lệnh) + `docs/spikes/diagnose.md` mục "Kiểm poller" (đã có); `CLAUDE.md` gốc giữ 1 dòng |
| Lệnh `service` / `deploy` / `rollback` dài | `docs/operations/README.md` (đã có); gốc giữ 1 dòng |
| M0 là spike trên Windows | `docs/product/roadmap.md` (đã có) |
| Hai bẫy `updatedAt` / sort | Hướng dẫn tool mục "Bẫy đã biết" (gốc bỏ) |

## Acceptance criteria
Story không có UI và không đổi hành vi: không có e2e mới. "Khoá bằng" là kiểm docs tự động (chạy trong `pnpm test`, nên trong `pnpm verify`), lệnh kiểm ghi sẵn, hoặc kịch bản chạy ở bước 5.

```gherkin
Scenario: AC-1 CLAUDE.md gốc không còn danh sách story hay đoạn trạng thái
  Given CLAUDE.md gốc sau story
  Then không có dòng nào chứa "Trạng thái hiện tại"
  And không có chuỗi nào khớp regex \b0[0-9]{2}[a-z]?\b (số story) ngoài trong khối code của ví dụ lệnh "/feature <số story>"
  And file có tối đa 100 dòng, tối đa 8 000 ký tự, không dòng nào dài quá 400 ký tự

Scenario: AC-2 CLAUDE.md gốc mô tả app nhiều tool và có bảng điều hướng
  Given CLAUDE.md gốc
  Then đoạn mở đầu nói app là "Bridge Tools" chứa nhiều tool và liệt kê mỗi tool hiện có (translator, prompt-coach) kèm đường dẫn hướng dẫn tool
  And có bảng "sửa gì → đọc gì" với ít nhất các dòng: tool translator, tool prompt-coach, phần dùng chung backend, shell/UI dùng chung, thêm tool mới, thuật ngữ/context, harness/e2e
  And mỗi dòng trỏ tới file tồn tại

Scenario: AC-3 Luật bắt buộc không bị rơi
  Given CLAUDE.md gốc sau story (hoặc file nó trỏ tới bằng đường dẫn rõ ràng, nói rõ "bắt buộc đọc")
  Then còn đủ các luật: không sửa e2e/specs/** và không tự chạy pnpm e2e:lock khi implement, chỉ re-lock khi user đồng ý; gọi Claude CLI chỉ qua runClaudeCli, không gọi AI thật trong test; composition-root.ts là nơi duy nhất chọn adapter; packages/core-translate không import apps/; hệ ngoài mới thì port + fake trước; migration đã merge không sửa; tên trong code theo ubiquitous-language; tokens.json là nguồn token, không sửa tokens.css bằng tay; không đưa dữ liệu công ty vào truy vấn web; giao tiếp bằng tiếng Việt
  And mỗi luật trên tìm được bằng grep cụm từ khoá ghi trong cột "Khoá bằng"

Scenario: AC-4 Hướng dẫn tool translator đủ để làm việc
  Given docs/product/tools/translator/README.md
  Then có các mục: Nghiệp vụ, Màn hình (route → thư mục feature web → backend → context → ADR), Context, Thư mục code (web, backend hiện tại, ghi chú đích theo ADR-0028), Hệ ngoài, E2E và harness, Lệnh riêng, Bảng kiểm Windows, Dòng log, Bẫy đã biết, Tìm spec của tool
  And bảng Màn hình có đủ các route /, /issues/:id, /queue, /status, /backlog, /onboarding, /projects/new
  And mọi thư mục feature dưới apps/app/web/src/tools/translator/features/ xuất hiện ít nhất một lần
  And mọi file trong docs/domain/bounded-contexts/ xuất hiện ít nhất một lần

Scenario: AC-5 Hướng dẫn tool không thành nhật ký story
  Given docs/product/tools/translator/README.md
  Then không có mục liệt kê story theo thời gian (không có dòng bắt đầu bằng mã story kiểu "005a —" hay "(006b vòng 2)")
  And có một câu quy ước: cập nhật khi thêm/đổi màn hình, context, lệnh, ADR; không ghi theo story

Scenario: AC-6 Docs nghiệp vụ sắp theo tool, workflow không gãy
  Given cấu trúc docs sau story
  Then docs/product/tools/translator/vision.md tồn tại (git mv, lịch sử giữ) và docs/product/vision.md không còn
  And docs/product/README.md liệt kê mọi thư mục dưới docs/product/tools/ và mọi file dưới docs/product/epics/
  And docs/product/tools/prompt-coach/README.md tồn tại
  And mọi file trong .claude/skills/** và .claude/agents/** không còn nhắc "docs/product/vision.md"; chỗ cũ trỏ vision của tool liên quan hoặc docs/product/README.md
  And skill /roadmap bước "Ghi nhận" (tool mới) ghi dòng tool vào docs/product/README.md
  And docs/features/_template.md có dòng "- Tool:"; docs/domain/context-map.md có cột "Tool" cho mọi context
  And docs/features/, docs/domain/, docs/product/roadmap.md, docs/architecture/adr/ không bị dời

Scenario: AC-7 Đường dẫn trong tài liệu hướng dẫn không gãy (kiểm tự động)
  Given tập "tài liệu hướng dẫn sống": CLAUDE.md, apps/app/src/CLAUDE.md, apps/app/web/CLAUDE.md, docs/README.md, docs/product/README.md, docs/product/tools/*/README.md, docs/features/_template.md, docs/features/README.md, .claude/agents/*.md, .claude/skills/*/SKILL.md
  When chạy pnpm test
  Then test kiểm docs đọc từng file, lấy mọi đường dẫn trong `backtick` hoặc link markdown bắt đầu bằng docs/, apps/, packages/, e2e/, scripts/, config/, .claude/, .github/ hoặc link markdown tương đối
  And bỏ qua đường dẫn có placeholder (<, >, NNN, *, {, …) và hậu tố :<dòng>
  And mỗi đường dẫn còn lại tồn tại trên đĩa, nếu không thì test đỏ và in "<file>: <đường dẫn> không tồn tại"
  And test cũng khoá giới hạn của AC-1 cho CLAUDE.md gốc

Scenario: AC-8 Không đổi code, không đổi hành vi
  When chạy pnpm verify
  Then xanh
  And git diff main --stat không có file nào dưới apps/**/src/**, apps/app/web/src/**, packages/**, e2e/** (ngoài thêm mới test kiểm docs dưới scripts/docs/)
  And e2e/specs.lock.json không đổi

Scenario: AC-9 Cấu trúc đích backend được chốt cho 028b
  Given docs/architecture/adr/0028-per-tool-structure-backend-and-docs.md
  Then có: định danh tool dùng chung ở mọi nơi; cây thư mục đích; bảng ánh xạ từng thư mục hiện tại của translator → đích (contexts tracking/translation/notification/operations, queries, route translator, port/event riêng translator, CLI riêng); thứ giữ nguyên (migration, core-translate, e2e/specs); luật import kiểm được bằng test
  And apps/app/src/CLAUDE.md mục "Khi thêm… Tool thứ hai" trỏ ADR-0028 thay cho câu "chưa tách server theo tool"
  And dòng story 039 trong docs/product/tools/prompt-coach/roadmap.md trỏ chỗ đặt context Coaching theo ADR-0028 (tools/prompt-coach/contexts/coaching)

Scenario: AC-10 Phiên mới tìm đúng chỗ chỉ từ CLAUDE.md gốc (cổng dùng thật của M1)
  Given một subagent mới (không có ngữ cảnh hội thoại), chỉ được dặn "bắt đầu từ CLAUDE.md gốc, đi theo link, không grep toàn repo"
  When giao lần lượt ba việc giả định (chỉ tìm, không sửa):
    | Việc | Phải tìm ra |
    | A. Đổi nhãn nút "Dừng" trên trang hàng đợi của translator | apps/app/web/CLAUDE.md, apps/app/web/src/tools/translator/features/queue/, e2e/specs/006b-translation-queue.spec.ts, ADR-0020 |
    | B. Thêm điều kiện không bắn toast cho issue đã đóng | docs/product/tools/translator/README.md, apps/app/src/contexts/notification/, docs/domain/bounded-contexts/notification.md, ADR-0016 |
    | C. Thêm một route /api mới cho tool prompt-coach | apps/app/src/CLAUDE.md, apps/app/src/server/api-route.ts, ADR-0017, ADR-0028 (thư mục đích tools/prompt-coach/http) |
  Then mỗi việc, subagent trả về đủ các mục ở cột "Phải tìm ra"
  And orchestrator ghi kết quả (đủ/thiếu từng mục) vào Workflow log; thiếu mục nào thì sửa docs và chạy lại việc đó
```

| AC | Khoá bằng | File / lệnh |
|---|---|---|
| AC-1 | unit (kiểm docs) | `scripts/docs/doc-paths.test.ts` (đề xuất; Vitest đã gom `scripts/**/*.test.ts`) |
| AC-2 | review + unit (đường dẫn) | đọc `CLAUDE.md`; đường dẫn khoá bởi AC-7 |
| AC-3 | review bằng lệnh | `grep -n -e "e2e:lock" -e "runClaudeCli" -e "composition-root" -e "core-translate" -e "port + fake" -e "migration" -e "ubiquitous-language" -e "tokens.json" -e "dữ liệu công ty" -e "tiếng Việt" CLAUDE.md` → mỗi cụm ≥ 1 dòng |
| AC-4 | review bằng lệnh | `ls apps/app/web/src/tools/translator/features docs/domain/bounded-contexts` đối chiếu với README tool; đường dẫn khoá bởi AC-7 |
| AC-5 | review | đọc README tool |
| AC-6 | review bằng lệnh | `test -f docs/product/tools/translator/vision.md && ! test -e docs/product/vision.md`; `grep -rn "docs/product/vision.md" .claude CLAUDE.md README.md docs/product docs/README.md` → rỗng; `git log --follow docs/product/tools/translator/vision.md` có lịch sử cũ |
| AC-7 | unit (kiểm docs) | `scripts/docs/doc-paths.test.ts` |
| AC-8 | `pnpm verify` + lệnh | `pnpm verify`; `git diff main --stat -- apps packages e2e`; `pnpm e2e:lock:check` |
| AC-9 | review | đọc ADR-0028, `apps/app/src/CLAUDE.md`, roadmap prompt-coach |
| AC-10 | kịch bản bước 5 | orchestrator chạy 3 subagent (prompt ghi trong Workflow log); lặp lại ở 028b với đường dẫn mới |

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm): **Tool** (định danh dùng chung web/route/thư mục/docs), **Hướng dẫn tool** (`docs/product/tools/<tool>/README.md`), **Nền tảng (platform)** (phần dùng chung mọi tool: shell, server, kernel `shared/`, context nền tảng).
- Aggregate / invariant / event thay đổi: không.
- Port mới hoặc đổi: không (028b dời `GitHubGateway`, `Notifier` vào `tools/translator/shared/ports`, không đổi chữ ký).
- ADR cần viết: **ADR-0028** (Proposed, đã viết nháp): cấu trúc theo tool cho backend + docs, luật import. Bổ sung ADR-0017 phía server. Đề xuất chuyển Accepted khi 028b xong (cấu trúc đã thực thi và có test kiến trúc).

## UI (nếu có)
Không.

## Ngoài phạm vi
- Dời code backend, tách `server/app.ts`, test kiến trúc backend (028b).
- Dời `e2e/specs/` hay đổi lock.
- Dời `docs/features/`, `docs/domain/`, `docs/architecture/adr/`, tách `docs/product/roadmap.md` thành roadmap riêng của translator (có thể làm ở một lần `/roadmap replan` sau).
- Sửa đường dẫn trong spec/ADR đã xong (lịch sử). Ngoại lệ duy nhất: link tương đối trong file bị dời (`vision.md`) và tham chiếu trong tài liệu sống của AC-7.
- Viết lại nội dung vision/roadmap (chỉ dời và sửa link).
- `CLAUDE.md` lồng trong thư mục code của tool (xem Câu hỏi 5).

## Câu hỏi mở
1. [x] **Phạm vi "sắp docs theo tool".** A: không dời gì, chỉ thêm hướng dẫn tool + chỉ mục. **B (khuyến nghị):** A + `git mv docs/product/vision.md docs/product/tools/translator/vision.md`, thêm `docs/product/README.md` làm chỉ mục cấp app; 8 file tham chiếu, không spec cũ nào gãy. C: dời cả `docs/features/`, `docs/domain/`, roadmap vào thư mục tool: đối xứng nhất nhưng số `NNN` chung, story platform không có tool, skill/agent hard-code, ~100 tham chiếu cũ gãy → thành M.
2. [x] **Chỗ đặt context nền tảng (Identity & Access 029, AI 034) phía backend.** **Khuyến nghị:** `apps/app/src/contexts/<ctx>` (giữ nghĩa "bounded context của app", tool lặp lại cùng hình `tools/<tool>/contexts/<ctx>`, ít khái niệm). Phương án khác: `apps/app/src/platform/contexts/<ctx>` (tự giải thích hơn, nhưng thêm thư mục thứ ba cạnh `shared/`). Sau 028b `contexts/` gốc tạm rỗng tới 029.
3. [x] **Kiểm đường dẫn tự động (AC-7) bằng một test nhỏ `scripts/docs/doc-paths.test.ts`** chạy trong `pnpm test`/`verify`. Đây là code công cụ (không phải code app), trái chữ "không đổi code" của story nếu hiểu chặt. **Khuyến nghị: có** — 028b sẽ đổi hàng loạt đường dẫn, không có kiểm thì hướng dẫn mục dần. Nếu không, AC-7 thành lệnh chạy tay một lần ở bước 5.
4. [x] **Thứ tự với nhóm "Vận hành" (049, 051, 048, 050) mà roadmap ghi "làm trước 028".** **Khuyến nghị:** làm 028a ngay (chỉ docs); 028b chờ 048 và 050 merge (cả hai sửa backend/queries mà 028b dời), hoặc chấp nhận rebase. Từ khi 028a merge, story nào cũng cập nhật hướng dẫn tool thay vì thêm câu vào `CLAUDE.md` gốc.
5. [x] **Chỗ đặt hướng dẫn tool.** **Khuyến nghị:** `docs/product/tools/<tool>/README.md` (đường dẫn ổn định qua 028b, cạnh vision/roadmap của tool, đã có thư mục cho prompt-coach). Phương án khác: `CLAUDE.md` lồng trong thư mục code tool (Claude Code tự nạp khi đọc file trong thư mục đó) — nhưng thư mục backend của tool chỉ có sau 028b và phải giữ hai bản (web + backend). Có thể thêm CLAUDE.md lồng ngắn chỉ trỏ về hướng dẫn tool ở 028b nếu cần.

## Kế hoạch implement
(Không có bước domain/application/HTTP/UI. Mỗi bước một commit `docs(028a): …`, riêng bước 2 là `test(docs): …`.)
1. **Chỉ mục và dời vision:** `git mv docs/product/vision.md docs/product/tools/translator/vision.md`; sửa link tương đối trong file đó (`roadmap.md` → `../../roadmap.md`, `epics/…` → `../../epics/…`, `tools/prompt-coach/…` → `../prompt-coach/…`); tạo `docs/product/README.md`; sửa tham chiếu trong `README.md` gốc (link dòng 6), epic platform (dòng 23), vision prompt-coach (dòng 159), `.claude/skills/{roadmap,design-brief}/SKILL.md`, `.claude/agents/{analyst,strategist}.md`; cập nhật `docs/README.md`. Kiểm: `grep -rn "docs/product/vision.md"` chỉ còn trong spec/ADR lịch sử (hiện không có).
2. **Test kiểm docs (AC-7, AC-1):** `scripts/docs/doc-paths.test.ts` (+ hàm trích đường dẫn thuần có test riêng). Chạy trên hiện trạng trước khi viết lại `CLAUDE.md`: ghi những đường dẫn đang gãy (nếu có) và sửa. Giới hạn AC-1 để `it.todo`/tắt tới bước 5 rồi bật.
3. **Hướng dẫn tool translator** `docs/product/tools/translator/README.md` theo mục "Nội dung hướng dẫn tool translator" và bảng chuyển chỗ. Đọc `apps/app/web/src/tools/translator/routes.ts`, `server/app.ts`, `queries/` để lập bảng màn hình. Kiểm: AC-4, AC-5, test bước 2 xanh.
4. **Hướng dẫn prompt-coach ngắn + chỗ còn thiếu:** `docs/product/tools/prompt-coach/README.md`; dòng 039 trong roadmap prompt-coach; mục "Dòng trạng thái trong log" ở `docs/operations/README.md`; tiền tố thiếu và mục "Tool thứ hai" ở `apps/app/src/CLAUDE.md`; dòng `Tool:` ở `_template.md`; cột "Tool" ở `context-map.md`; sửa `docs/architecture/overview.md` mục cấu trúc thư mục cho khớp (hiện + trỏ ADR-0028).
5. **Viết lại `CLAUDE.md` gốc** theo mục "Nội dung `CLAUDE.md` gốc (đích)"; bật giới hạn AC-1 trong test. Kiểm: AC-1, AC-2, AC-3 (lệnh grep), test xanh.
6. **Rà soát skill/agent:** đọc `.claude/skills/*/SKILL.md`, `.claude/agents/*.md` tìm chỗ dựa vào nội dung cũ của `CLAUDE.md` gốc (vd. "đọc CLAUDE.md" để biết trạng thái) → bổ sung "và hướng dẫn tool liên quan" ở analyst/implementer/reviewer/e2e-writer/designer. Kiểm: test bước 2 xanh.
7. `pnpm verify`; `git diff main --stat -- apps packages e2e` rỗng (AC-8).

Bước 5 workflow (orchestrator): `pnpm verify` + kịch bản AC-10. Bước 6 reviewer kiểm AC-3/4/5/6/9 bằng lệnh trong bảng.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-08 | GATE 1 duyệt: user chọn theo mọi khuyến nghị (B; `apps/app/src/contexts/<ctx>`; có test kiểm docs; làm 028a ngay, 028b chờ 048/050 hoặc rebase; hướng dẫn tool ở `docs/product/tools/<tool>/README.md`) |
| 2 Design | | Bỏ qua (Cần UI: không) |
| 3 Khoá hành vi | | Không có e2e mới; thay bằng test kiểm docs (AC-7) + kịch bản AC-10 ở bước 5. Lock không đổi |
| 4 Implement | 2026-12-08 | 6+1 commit, 2 lượt (bước 1–4, rồi 5–6, sau đó vá lỗ hổng AC-10) |
| 5 Verify | 2026-12-08 | `pnpm verify` xanh (164 e2e); `git diff main -- apps packages e2e` chỉ có `apps/app/src/CLAUDE.md`. AC-10: việc A, B, C đều tìm đủ mục. Lỗ hổng đã vá: bảng màn hình → spec/e2e trong hướng dẫn translator; cơ chế nối route của tool (ghi vào ADR-0028 như việc mở cho 028b). Lỗ hổng ghi nhận để sau (ngoài phạm vi): `toastDecision` nằm trong `domain/toast-kind.ts` không có file riêng; `notification.md` mô tả cả phần chưa làm (NotifyRules, GlobalPause) mà không đánh dấu; nhãn nút `/queue` viết cứng trong `QueueRow.tsx`, trái quy ước `*-labels.ts` |
| 6 Review | 2026-12-08 | APPROVE, 0 must-fix; 5 should-fix + 7 nit đã sửa theo user |
