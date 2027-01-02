# Lộ trình ra MVP

MVP = phạm vi cột "MVP" trong `docs/product/tools/translator/vision.md`: nhiều Projects v2, dịch Nhật→Việt (title/body/comment), toast theo quy tắc, inbox, glossary hai tầng, listen/unlisten. Giai đoạn 2 (Việt→Nhật, post comment) nằm ngoài.

Nguyên tắc sắp xếp:
1. **Rủi ro trước:** spike những thứ chỉ kiểm được trên Windows trước khi viết tính năng phụ thuộc vào chúng.
2. **Có giá trị sớm:** hết M2 đã dùng thật được với một project (nhận toast, đọc bản dịch). Từ đó dùng hằng ngày để phát hiện vấn đề thật.
3. **Mỗi story vừa một lượt `/feature`:** kích cỡ S (≈ nửa ngày làm với agent) hoặc M (≈ một ngày). Story L phải tách trước khi làm.

Không ghi ngày: chưa có số liệu tốc độ thật. Sau M1, dùng số story xong mỗi tuần để ước lượng phần còn lại.

## Đường găng

```
M0 Spike ──▶ M1 Lõi dịch ──▶ M2 Walking skeleton ──▶ M3 Đọc ──┐
                                   │                          ├──▶ M6 Đóng gói ──▶ MVP
                                   └──────▶ M4 Đa project ──▶ M5 Listen ──┘
```

M3 và M4 có thể làm song song hoặc đảo thứ tự sau M2.

---

## M0 — Spike và chốt quyết định (trên máy Windows)

Không đi qua `/feature`. **Ràng buộc:** máy chạy thật là máy công ty, code lấy về bằng zip, không push kết quả ngược lại được, và không được mang dữ liệu công ty ra ngoài. Vì vậy spike gói thành lệnh `pnpm diagnose` (`scripts/diagnose/`, Node thuần, chạy được trước `pnpm install`): output chỉ gồm trạng thái / phiên bản / số đếm / mã lỗi. Người dùng gõ lại các dòng đó; Claude ghi kết quả vào `docs/spikes/`. Cách chạy và đọc kết quả: `docs/spikes/diagnose.md`.

| # | Việc | Dòng trong `diagnose` | Đầu ra |
|---|---|---|---|
| S0.1 | Runner `claude -p` chạy thủ công và qua Task Scheduler: xác thực, PATH, UTF-8 tiếng Nhật, tên cờ trên bản đang cài, thời gian mỗi lần dịch | `claude path/-p`, `--scheduler` → `[sched] …` | `docs/spikes/claude-cli-windows.md`, file `config/claude-cli.local.json` chạy được |
| S0.2 | GHES (`GH_HOST`): Projects v2 có không, `items(query: "updated:…")` có hỗ trợ không; checklist `totalCount` (base = gt + lt + eq, khoảng tương lai = 0); filter theo updatedAt của item hay Issue; độ chi tiết giờ/phút; chi phí rate limit | `ghes`, `scope`, `projectsV2`, `updated:`, `filter basis`, `updated time`, `query cost` | `docs/spikes/projects-v2-polling.md` |
| S0.3 | Toast PowerShell WinRT; bấm toast mở `http://localhost:<port>/issues/<id>` | `--toast` | `docs/spikes/windows-toast.md` |
| S0.4 | Mẫu dịch theo lô (sau 001): model giữ nguyên chỗ giữ `⟦N⟧` và trả JSON mảng `{ segments }` không; mẫu cố định, không phải dữ liệu công ty | `claude batch` → `OK` / `PLACEHOLDER_MISMATCH n` / `MISSING_SEGMENT` / `NO_SEGMENTS` | bổ sung `docs/spikes/claude-cli-windows.md`; quyết định giữ kiểm chỗ giữ chặt hay nới |

Thiết kế phòng thủ vì không debug được trên máy thật: chỗ nào chưa chắc thì adapter có hai nhánh chọn bằng config (vd. poller lọc `updated:` phía server hoặc lấy hết rồi lọc phía client), `diagnose` cho biết nên chọn nhánh nào.

**Quyết định cần chốt khi hết M0:**
- [x] github.com hay GHES → GHES qua `GH_HOST`
- [x] ADR-0004: `node:sqlite`; nâng Node máy thật lên ≥ 24.15
- [x] ADR-0005: PowerShell WinRT; toast từ Task Scheduler OK (2026-11-27)
- [ ] Hai giả định về listen/unlisten trong `vision.md` (chặn M5)

**Xong khi:** dịch được một issue thật từ process do Task Scheduler chạy, và lấy được thay đổi của một project thật bằng một query.

---

## M1 — Lõi dịch (`core-translate`)

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 001 ✅ | Dịch ja→vi qua `ClaudeCliTranslator`, **cả issue trong một lần gọi** (title + body + comment mới; ~100s/lần trên máy thật, xem `docs/spikes/claude-cli-windows.md`), giữ nguyên code block, inline code, link, `@mention`; nội dung issue được coi là dữ liệu (khối phân cách, vô hiệu hoá thẻ giả) | Translation | – | M | S0.1 |
| 002 ✅ | Glossary hai tầng ghép vào prompt (bản của project thắng khi trùng) | Translation | – | S | 001 |
| 003 ✅ | (Làm sau 004, user đồng ý 2026-11-27 để adapter dùng SQLite ngay) Cache bản dịch theo `hash + direction + glossaryVersion` (port trong core-translate, adapter ở app) | Translation | – | S | 001, 004 |
| 003b ✅ | (Tách từ 003 ở GATE 1, 2026-11-27) Script dịch title + body của một issue thật trên Windows: đầu vào là file JSON người dùng tự xuất bằng `gh issue view <số> --repo <owner/repo> --json title,body` (script không gọi `gh`); dùng `ClaudeCliTranslator` + cache SQLite trong `dataDir`; in bản dịch ra màn hình và một dòng trạng thái hit/miss/engine **không chứa nội dung** để gõ lại được | Translation | – | S | 003 |

**Xong khi:** script của 003b dịch được title + body của một issue thật trên Windows, chạy lần hai thì lấy từ cache (dòng trạng thái báo không gọi engine).

✅ **Đạt 2026-11-27** (`docs/spikes/claude-cli-windows.md` Lần 5). Cần đo thêm thời gian theo độ dài issue trước 006.

---

## M2 — Walking skeleton: một project → toast → đọc

Lần đầu tiên dùng thật được. Project cấu hình cứng trong file config.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 004 ✅ | Lưu trữ SQLite + migration + bảng `setting` | hạ tầng | – | S | ADR-0004 |
| 005a ✅ | (Tách từ 005 ở GATE 1, 2026-11-27) Adapter GitHub: port `GitHubGateway` hai pha (quét toàn bộ board theo `Issue.updatedAt` + lấy chi tiết kèm comment theo lô), `GhCliGateway` + fake `gh` mức process, contract test với `FakeGitHub`; 4 dòng đo mới trong `diagnose`; lệnh `pnpm -s github-check` chỉ in mã và số đếm. ADR-0010 | Tracking | – | M | S0.2 |
| 005b ✅ | (Tách từ 005) Poller một project, **logic chạy trọn trong container**: phát hiện issue mới và comment mới theo `Issue.updatedAt` (so mốc từng issue); lần đầu chỉ lấy mốc thời gian; issue bị sửa thì phát `ContentChanged(edited)` để dịch lại nhưng không báo. **Quy tắc close (chốt 2026-11-27):** issue đã đóng = state CLOSED hoặc Status của item thuộc danh sách close cấu hình theo project (mặc định field `Status`, danh sách rỗng = chỉ dùng state); mọi chu kỳ, issue đang đóng không dịch, không báo, kể cả comment mới; mở lại thì theo dõi bình thường. Gồm domain Tracking, `PollCycle`, migration + repository, event bus đồng bộ trong transaction (ADR-0011), `PollScheduler`, dòng `[poll]`, `POST /__test__/poll` cho chế độ fake. Spec: `docs/features/005b-project-poller/spec.md` (approved GATE 1, 2026-11-27) | Tracking | – | M | 005a, 004 |
| 005c ✅ | (Tách từ 005b ở GATE 1, 2026-11-27) Lắp nhánh adapter thật: đọc `<dataDir>/config.json` (project, `pollIntervalMin`, `claudeCliConfig`), `GH_HOST` bắt buộc, `openAppStorage` + `dataDir`, `GhCliGateway`, `buildRealTranslator`; dòng lỗi `StorageError` có đường dẫn DB ở dòng riêng, hàm format có unit test (dời từ review 004); `pnpm start`; bảng kiểm 7 bước trên Windows thật với project cá nhân GHES. Spec: `docs/features/005c-real-adapter-wiring/spec.md` (approved) | hạ tầng | – | S | 005b, 003b |
| 006 ✅ | Hàng đợi dịch bền (bảng `job`), logic chạy trọn trong container: tối đa `concurrency` job song song (lấy từ cấu hình Claude CLI; đo thật 154s/1024 ký tự ≈ 47 lần gọi/giờ với 2 job), gộp các thay đổi của cùng issue vào một job, retry có giới hạn, ưu tiên nội dung mới trước nội dung bị sửa (**"liên quan tới tôi" chuyển sang 014**, user chốt 2026-12-01), job dở được chạy lại sau khi restart, bản dịch lưu ở `content_translation`, event `TranslationReady`, harness `/__test__/translate`. ADR-0012. Spec: `docs/features/006-translation-job-queue/spec.md` (approved GATE 1, 2026-12-01) | Translation | – | M | 003, 004, 005b |
| 006c ✅ | (Tách từ 006 ở GATE 1, 2026-12-01) Lắp hàng đợi vào nhánh adapter thật: khối `translationQueue` trong `config.json` (`maxAttempts`, `retryBaseDelaySec`, `retryMaxDelaySec`), khôi phục khi khởi động, vòng lặp worker sau khi server lên, dừng khi tắt; bảng kiểm Windows và số đo `chars=`/`ms=` (Phần B của spec 006). Kèm nit dời từ review 006: `settleFailure` chỉ khi lỗi từ `process()`, `recover()` không chạy khi đang có job, `maxAttempts` nguyên. Spec: `docs/features/006c-translation-queue-wiring/spec.md` (approved GATE 1, 2026-12-01) | Translation | – | S | 006, 005c |
| 006b ✅ | **Mở rộng (user 2026-12-02): Phần A kéo từ 010** — đã đọc/chưa đọc theo issue (bản dịch mới → chưa đọc, mở trang là đã đọc), chuông trên shell (số + dropdown + đánh dấu tất cả), nút đánh dấu trên Inbox, đánh dấu chưa đọc trên trang issue; làm vòng 1. **Phần B (vòng 2, ✅ 2026-12-02; bảng kiểm Windows AC-B16 và ADR-0020 Accepted chờ user chạy tay):** (User chốt 2026-11-27) Trang hàng đợi dịch: xem issue đang dịch / đang chờ / lỗi; huỷ job đang chờ, dừng job đang dịch (kill process `claude -p`; runner cần hỗ trợ huỷ — Cần kiểm chứng kill cây process trên Windows; **không bắt buộc**: nếu khó thì job đang dịch được đánh dấu huỷ, chạy nốt, kết quả không hiển thị và không báo nhưng vẫn lưu vào cache dịch để theo dõi lại thì có ngay — user chốt 2026-11-27), tạm dừng / bật lại cả hàng đợi. Huỷ job = unlisten luôn issue đó cho tới khi user bấm theo dõi lại. Dịch ngay cho issue đang unlisten dùng cơ chế `requested` của 011 (mục `requested` không bị quy tắc bỏ qua, như issue đóng; GATE 1 của 011, 2026-12-02). **Xung đột với 019:** unlisten từng issue vốn thuộc 019 (M5) → 006b kéo lên sớm phần tối thiểu (cờ unlisten trên issue, poller bỏ qua issue đó, nút theo dõi lại); 019 sau đó mở rộng (listen riêng khi project tắt báo comment, theo dõi thủ công issue đã đóng) Spec: `docs/features/006b-read-state-and-queue/spec.md`, ADR-0020 | Tracking (read state, unlisten) + Translation | có | L (hai vòng, một spec) | 006, 008, 007, 011 |
| 007a ✅ | (Tách từ 007 ở GATE 1, 2026-12-01; phần "chỉ một instance" kéo từ 020 vì hai instance sẽ bắn toast trùng) Chặn instance thứ hai của `pnpm start`: khoá SQLite độc quyền trên `<dataDir>/instance.lock` lấy trước khi mở `app.db`, `[startup] FAIL already_running`, giữ bind cổng làm lớp thứ hai. ADR-0015. Chung branch và PR với 007. Spec: `docs/features/007a-single-instance-lock/spec.md` (approved) | hạ tầng | – | S | 006c |
| 007 ✅ | Toast khi bản dịch đã sẵn (chỉ issue mới), title tiếng Việt, dòng 2 `Issue mới · <tên project>`, bấm mở `/issues/<id>`; ghi nhận "đã báo" trong transaction của `TranslationReady`, gửi tối đa một lần, tuần tự; dịch lỗi hẳn thì im lặng (GATE 1, 2026-12-01). ADR-0016. Comment mới / assign / mention để 014. Spec: `docs/features/007-new-issue-toast/spec.md` (approved GATE 1, 2026-12-01; tên project lấy từ `ProjectV2.title` khi quét board) | Notification (+ Tracking: tên project) | – | M | 007a, 006, 006c, 008, ADR-0005 |
| 008 ✅ | Trang issue: tiếng Việt và tiếng Nhật song song, có link sang GitHub, trạng thái "đang dịch" và "dịch lỗi" | Tracking | có | M | 006 |
| R1 ✅ | (User chốt 2026-12-02, làm trước 011) Refactor kỹ thuật theo ADR-0017, không đổi hành vi: web chuyển sang shell nhiều tool (tool registry), TanStack Router + Query, cấu trúc `tools/<tool>/features`, `shared/ui` + CSS Modules; server khai báo `{ tool, access }` cho mọi route `/api/*`. E2E đã khoá xanh không sửa spec; ảnh chụp trước/sau trùng từng pixel. Quy ước: `apps/app/web/CLAUDE.md`, `apps/app/src/CLAUDE.md` | hạ tầng | – | M | 008 |
| 011 ✅ | (Kéo từ M3 lên M2, user chốt 2026-12-01 ở GATE 1 của 008: title/body/comment cũ được 005b lưu im lặng nên trang issue hiện "Chưa dịch" mãi, toast comment mới sẽ mở ra trang có title tiếng Nhật; không dùng thật được nếu thiếu nút này) "Dịch ngay" cho issue chưa có bản dịch (issue cũ, issue đang unlisten, issue đã đóng theo quy tắc close của 005b). **GATE 1 (2026-12-02):** chỉ nội dung đã có trong DB, không gọi GitHub (issue chỉ có mốc → 023; issue unlisten → 006b); một nút cho cả issue, gộp Dịch lại cho "Dịch lỗi" + vá `input_too_large`; mục `reason = requested` (dịch cả khi issue đóng, không toast), priority 2; route write bắt buộc `Content-Type: application/json`. **Gộp thêm (user, 2026-12-02): mở issue bằng URL** — dán URL issue GHES ở `/` → tìm issue (`GitHubGateway.fetchIssueByNumber` mới) → lấy chi tiết theo yêu cầu, đồng bộ mốc với `PollCycle` (ADR-0018 Proposed; chỉ issue có trên board) → mở `/issues/:id` → Dịch ngay. Spec: `docs/features/011-translate-now/spec.md` | Translation + Tracking | có | M+ (hai lượt implementer) | 008 |
| 024 ✅ | (Bugfix, user báo 2026-12-02) Markdown body/comment: xuống dòng đơn bị dính thành một đoạn ở cả hai cột; render như GitHub (`remark-breaks`). Spec: `docs/features/024-markdown-line-breaks/spec.md` | Tracking (UI) | – | S | 008 |
| 026 ✅ | (Bugfix, user báo 2026-12-03) Chế độ "Chỉ tiếng Việt": cột Việt chỉ 72ch, nửa phải trống; nới lên `--measure-wide` 120ch khi khối chưa mở bản gốc. Spec: `docs/features/026-vi-mode-wide-column/spec.md` | Tracking (UI) | – | S | 008 |
| 027 ✅ | (User đề xuất 2026-12-03) **Mở issue dạng popup** (panel bên phải kiểu GitHub Projects) từ Inbox, Backlog, Queue: URL vẫn là `/issues/:id` (deep link/toast/F5 ra trang đầy đủ, Back đóng popup), Esc đóng, giữ trạng thái danh sách; j/k chuyển issue trước/sau. Spec: `docs/features/027-issue-side-panel/spec.md` | Tracking (UI) | có | M | 008, 010, 023, 006b |
| 009 ✅ | Trang tình trạng tối thiểu: gh đã đăng nhập chưa, Claude CLI đã cấu hình chưa (cấu hình + `--version`, không gọi `claude -p`), lần poll cuối (cảnh báo trễ khi quá 3 × chu kỳ), số job lỗi theo mã, lần gọi Claude cuối; huy hiệu cảnh báo trên sidebar (job lỗi không tính); ghi log ra file local (`<dataDir>/logs/app.log`, 1 MiB × 5). GATE 1 2026-12-02: cỡ S → M, giữ log trong 009. Context mới Operations, ADR-0019 Accepted. Spec: `docs/features/009-status-page/spec.md` (done) | vận hành | có | M | 005c, 006 |

Thứ tự làm (user chốt 2026-12-01; R1 chèn trước 011 ngày 2026-12-02): 008 → 007a → 007 → R1 → 011 → 009 (008 trước 007 vì toast mở route `/issues/<id>` do 008 định nghĩa; 007a trước 007 để không có toast trùng do hai instance; 007a và 007 chung branch, chung PR; 011 ngay sau 007, trước 009).

**Xong khi (cổng dùng thật):** chạy trên máy thật ít nhất vài ngày với một project. Ghi lại lỗi gặp phải thành story mới hoặc sửa thứ tự các mốc sau.

---

## M3 — Inbox và đọc

011 "Dịch ngay" đã kéo lên M2 (2026-12-01).

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 010 ✅ | Inbox gộp mọi project (**bỏ "nhóm theo project"**: issue nhiều-nhiều, phá thứ tự thời gian và trần 100; thay bằng lọc project; nhãn project trên dòng là ý tưởng sau) (đã đọc/chưa đọc + chuông đã chuyển sang 006b, 2026-12-02). **User chốt 2026-12-03:** lọc theo project; lọc Mở/Đóng theo đóng hiệu lực, **mặc định Mở** (đổi hành vi 008 → được re-lock e2e liên quan); tìm theo số issue (trùng số giữa các repo thì ra nhiều dòng) hoặc title tiếng Nhật / tiếng Việt, phía server (danh sách hiện giới hạn 100 dòng), không cần bỏ qua dấu tiếng Việt; tìm cả trên Backlog (023: title tiếng Nhật từ thẻ + số). Lọc "liên quan tới tôi" chuyển sang 014 | Tracking | có | M | 008, 023 |
| 023 ✅ | (User thêm ở GATE 1 của 011, 2026-12-02; làm sau 013a, user chốt 2026-12-02; màn backlog riêng để không đụng 008 AC-19, lọc `?project=`) **Backlog: xem toàn bộ issue trên board**, kể cả issue chỉ có mốc (lần lấy mốc và issue vào board khi đã đóng chỉ lưu nodeId + mốc). Mở rộng `scanProject` lấy title/số/repo (scan hiện chỉ nodeId + updatedAt + state + status; sửa port 005a, contract test, `GhCliGateway`) để liệt kê. (Thu hẹp 2026-12-02: phần lấy chi tiết theo yêu cầu đã làm ở 011 — `LoadIssueOnDemand`, ADR-0018 — 023 chỉ dùng lại khi bấm mở / Dịch ngay ở issue chỉ có mốc.) Lưu ý: 008 AC-19 đã khoá khẳng định danh sách `/` không có issue chỉ có mốc → backlog là màn riêng hoặc phải re-lock. Spec: `docs/features/023-board-backlog/spec.md` (done; bảng kiểm Windows AC-17 và ADR-0022 chờ user) | Tracking | có | M | 011, 008, 013a |
| 012 | Báo dịch sai thuật ngữ → thêm thẳng vào glossary từ màn đọc, dịch lại khi glossary đổi | Translation | có | M | 002, 008 |
| 025 | (User đề xuất 2026-12-03, sau 010; làm sau) **Mở issue bằng URL trong popup** để Inbox đỡ rối (sau 010 có hai ô nhập: "Mở issue bằng URL" của 011 và "Tìm issue" của 010). User chọn hướng A: nút "Mở bằng URL" trên topbar Inbox → hộp thoại modal có ô URL + nút "Mở issue"; hành vi mở của 011/ADR-0018 giữ nguyên, chỉ đổi chỗ chứa. Chưa chốt: nút chỉ ở Inbox hay trên shell ở mọi trang. Đổi hành vi đã khoá: 11 chỗ dùng `open-issue-url` trong e2e 011 (8), 022 (2), 010 AC-13 (1) → cần user duyệt re-lock. A11y: focus vào ô khi mở, Esc đóng, trả focus về nút, lỗi hiện trong hộp thoại. Phương án khác đã cân nhắc: gộp vào ô tìm (dán URL → gợi ý mở), thu gọn tại chỗ | Tracking (UI) | có | S | 010, 011 |

---

## M4 — Đa project và cấu hình

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 022 ✅ | (User đề xuất 2026-12-01, chuẩn bị cho onboarding) App khởi động được khi chưa có project: `pnpm start` không còn `[startup] FAIL` vì thiếu `project` trong `config.json`; server lên, poller nằm im, `/` chuyển sang màn onboarding. Làm trước 013. Thiếu cả file `config.json` vẫn FAIL (013 xem lại); `/onboarding` tĩnh, 013 thay bằng wizard; `/status` không cảnh báo poll khi chưa có project. Spec: `docs/features/022-start-without-project/spec.md` (done) | hạ tầng | có | S | 005c |
| 013a ✅ | (Tách từ 013, user chốt 2026-12-02; thứ tự **013a → 023 → 013b**) Mô hình nhiều project, chưa có wizard: bảng project trong DB thay khoá `project` của `config.json` (project trong config được chuyển sang một lần khi khởi động); tách quan hệ issue ↔ project nhiều-nhiều bằng migration mới (bảng `issue` hiện PK = node id + một `project_id`, `0003-tracking.sql`); poller quét tuần tự N project mỗi chu kỳ; quy tắc close theo từng project. Spec: `docs/features/013a-multi-project-model/spec.md` (done; bảng kiểm Windows AC-23 và ADR-0021 chờ user) (`PollCycle`, `trackingDecision` phải xét lại); tên project trên toast khi issue nằm trên nhiều board. Lọc theo project là query của trang danh sách (`/?project=…`), URL trang issue không chứa project | Tracking | ít/không | M | 005b, 005c, 022 |
| 013b ✅ | (Tách từ 013) **Wizard onboarding** ghi vào bảng project của 013a, thay `/onboarding` tĩnh của 022: kiểm `gh`/`GH_HOST` và `claude -p` (dùng chung code kiểm của 009) → dán URL (`orgs/…` hoặc `users/…`), kiểm quyền, hiện tên + repo → chọn field Status và giá trị "đã đóng" → xác nhận, lần quét đầu chỉ lấy mốc; nút "Thêm project" dùng lại bước 2–4. `GH_HOST` giữ là biến môi trường (user chốt 2026-12-01). Spec: `docs/features/013b-project-wizard/spec.md` (done; bảng kiểm Windows AC-17 và ADR-0023 chờ user) | Tracking | có | M | 013a |
| 014 | Quy tắc thông báo theo project (issue mới / assign hoặc mention tôi / comment mới) và chu kỳ poll; thêm mức ưu tiên "liên quan tới tôi" cho hàng đợi dịch (chuyển từ 006, cột `priority` đã có; xếp lại thang cùng mức 2 `requested` của 011). **Chuyển từ 011 (GATE 1, 2026-12-02):** khi issue cũ có comment mới, cân nhắc tự kèm title (và body?) chưa dịch của issue đó vào cùng job để toast comment mới có title tiếng Việt; trade-off: body 1000 ký tự ≈ +150s/job. **(Tách 2026-12-15, epic relevant-inbox)** phần "phát hiện assign/mention" và "lọc liên quan tới tôi trên Inbox" chuyển sang **105** và **107** ([epics/relevant-inbox.md](epics/relevant-inbox.md)); 014 giữ quy tắc toast theo project, chu kỳ poll, ưu tiên hàng đợi, kèm title; toast assign/mention và ưu tiên "liên quan tới tôi" dùng phát hiện của 105: nghe `IssueAssigneesChanged.added` (Tracking, ADR-0050; `added` chỉ có login khi issue mở hiệu lực và tập không bị cắt) và chỉ mục `Content.mentions` (toast Windows không lọc theo người; còn mở: "tôi" của toast trên máy server là ai) | Notification | có | M | 007, 013a, 105 |
| 015 | Quản lý glossary: chung và riêng từng project | Translation | có | S | 002 |
| 016 | ~~Xoá project (dữ liệu và job liên quan)~~ (replan 2026-12-16, epic member-self-serve) gộp vào **120a** | Tracking | có | S | 013a |

---

## M5 — Listen / unlisten

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 017 | Tạm dừng toàn cục có hẹn giờ (1 giờ / hết ngày / đến khi bật lại); chỉ tắt toast; hết giờ thì tự bật lại, không bắn bù. Khác "tạm dừng hàng đợi dịch" của 006b (dừng dịch, không phải dừng toast) | Notification | có | S | 007 |
| 018 ✅ | Tạm dừng quét / quét lại một board (tên cũ: unlisten / listen project): dừng quét và dịch, giữ dữ liệu và quyền xem; quét lại thì dịch bù, không báo dồn và **không** có toast tóm tắt (epic app-operations 2026-12-29 thay câu cũ; chốt ở spec). Spec: `docs/features/018-pause-board-scan/spec.md` (phần server xong, màn hình 018f) | Tracking | có | M | 013a |
| 019 | Listen / unlisten từng issue, kể cả listen riêng khi project tắt báo comment, và theo dõi thủ công issue đã đóng (quy tắc close của 005b bỏ qua issue đóng; listen riêng thì vẫn dịch/báo). Phần tối thiểu của unlisten issue (cờ trên issue, poller bỏ qua, theo dõi lại) đã có từ 006b; 019 mở rộng trên đó. 006b chọn: unlisten vẫn lấy chi tiết và lưu im lặng, theo dõi lại không dịch bù; 019 thêm dịch bù khi listen lại và nút bỏ theo dõi chủ động | Tracking | có | M | 018, 006b |

---

## M6 — Đóng gói và nghiệm thu (Windows)

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 020a ✅ | (Tách từ 020, user chốt 2026-12-03; kéo lên làm trước 014a) Chạy nền khi đăng nhập: lệnh cài / gỡ / dừng / chạy task Task Scheduler chạy app ẩn, cổng cố định; thư mục cài cố định (`C:\tools\bridge-tools`) với `releases\<giờ>` + `current.txt` (task đọc `current.txt`); lệnh cài lần đầu từ thư mục giải nén tay; tạo `Deploy Bridge Tools.cmd` trên Desktop (dùng ở 020b); dòng `[startup] version=<ghi lúc build>` trong log và trên `/status`; **README vận hành cho user** (cài lần đầu, dừng/chạy, gỡ, xem log/tình trạng). Spec: `docs/features/020a-background-service/spec.md` (done; bảng kiểm Windows W0–W14 và ADR-0026 chờ user) | vận hành | ít | M | 007a, 009 |
| 020b ✅ | (Tách từ 020) Deploy từ zip tự tải: `bridge-tools.cmd deploy [đường dẫn] [--yes]` (hoặc lối tắt `Deploy Bridge Tools.cmd` trên Desktop; không có script `pnpm deploy-zip`; mặc định tìm `brigde-tools*.zip` mới nhất trong Downloads, hỏi xác nhận, từ chối zip cũ hơn bản đang chạy), tự giải nén bằng `tar.exe` vào `releases\<giờ>`, `pnpm install --frozen-lockfile` + `pnpm build` khi bản cũ vẫn chạy, dừng task + chờ khoá 007a nhả, backup `app.db`, trỏ `current.txt`, chạy lại, health check, không lên thì tự rollback (khôi phục DB + bản cũ), giữ 3 bản; `bridge-tools.cmd rollback [--yes]`; dòng `[deploy]`/`[rollback]` `STEP|OK|FAIL <bước>`; bổ sung README vận hành (deploy, rollback) Spec: `docs/features/020b-deploy-from-zip/spec.md` (done; bảng kiểm Windows D0–D14 và ADR-0027 chờ user) | vận hành | – | M | 020a |
| 021 | Hướng dẫn cài đặt lần đầu (gh, Claude CLI, file cấu hình) và trang tình trạng đầy đủ (chuyển từ 009 ở GATE 1, 2026-12-02: toast khi app hỏng, đếm toast lỗi, nút "Thử dịch mẫu" gọi `claude -p` thật). (Ghi chú 2026-12-01: phần hướng dẫn cài đặt lần đầu có thể gộp vào wizard onboarding của 013) | vận hành | có | S | 009 |

**Nghiệm thu MVP (trên máy thật, có checklist ghi lại):**
- [ ] Thêm hai project bằng URL, không bị báo dồn issue cũ
- [ ] Issue mới / comment mới / assign tôi → toast tiếng Việt theo đúng quy tắc của từng project
- [ ] Bấm toast mở đúng issue, đọc được song song Việt | Nhật
- [ ] Tạm dừng toàn cục, unlisten project, unlisten issue hoạt động đúng như bảng trong `vision.md`
- [ ] Khởi động lại máy → app tự chạy, không mất job, không bắn toast trùng
- [ ] gh hết đăng nhập hoặc Claude CLI lỗi → trang tình trạng chỉ rõ lỗi

## Vận hành — ưu tiên trước epic platform (user, 2026-12-05)

Vấn đề gặp khi dùng thật, làm trước 028. Thứ tự đề xuất: **049 → 051 → 048 → 050**.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 049 ✅ | (Bugfix) Sidebar shell cuộn theo nội dung → sidebar cố định, chỉ vùng nội dung cuộn, để chuyển tool dễ | shell (UI) | có | S | – |
| 051 ✅ | (Bugfix) Bảng trong body/comment issue bị ngắt dòng giữa từ (theo ký tự), khó đọc → giữ chữ trong ô, bảng rộng thì cuộn ngang | Tracking (UI) | có | S | 008 |
| 048 ✅ | **Một project đang xem, dùng chung cho mọi màn** (replan 2026-12-08, user chốt: thay "tập n project"): tập board được phép xem vẫn là n (hôm nay = mọi project đang theo dõi; sau 031 = board admin cấp), nhưng Inbox, Backlog (và các màn theo board về sau) xem **một project tại một thời điểm**, giữ nguyên khi chuyển màn, đổi bằng bộ chọn project; lưu ở server. Hiện Inbox xem tất cả và lọc `?project=` riêng từng màn nên qua Backlog ra project khác. Là nền cho 031 (member đổi trong tập board được cấp; sau này member có key tự thêm project). Đổi hành vi đã khoá của 010/023 (`?project=`) → cần user duyệt re-lock. **User chốt 2026-12-08:** (1) **bỏ "Tất cả project"**, Inbox luôn xem đúng một project; (2) **lưu theo người xem**: bảng lựa chọn có khoá người xem, chưa có auth thì mọi request dùng một người xem cố định (vd. `local`), thiết kế để 029 chỉ thay nguồn người xem, không sửa migration cũ. **Nợ bắt buộc:** 029 phải chuyển sang người dùng đăng nhập thật. Spec: `docs/features/048-single-viewing-project/spec.md` (done; bảng kiểm Windows AC-19 chờ user; ADR-0029 Accepted) | Tracking | có | M | 010, 023 |
| ~~050~~ | (2026-12-15) **Gộp vào 108** của [epic relevant-inbox](epics/relevant-inbox.md): Inbox nhóm theo ngày của `Issue.updatedAt` theo giờ máy người xem ("Hôm nay / Hôm qua / dd/mm") | – | – | – | – |
| 057 ✅ | (Bugfix, user báo 2026-12-08) e2e 027 AC-19 chập chờn trên CI: nhấn j trước khi nội dung I_D tải → chờ nội dung rồi mới nhấn (sửa spec đã khoá, user duyệt) | Tracking (test) | – | S | 027 |

## Sau MVP — epic platform và tool prompt-coach (approved 2026-12-05)

- **Epic platform** (cấu trúc theo tool, đăng nhập + quyền theo tool/board, member vào qua link mời và xem translator qua LAN, AI core LiteLLM + virtual key): story **028a, 028b, 029–035, 058–061**, chi tiết và đường găng ở [epics/platform.md](epics/platform.md). Đường găng (replan 2026-12-08, GATE 4): 028b → 029 → 030 → 058 → 059 (hoặc 033) → 032; 032 cần thêm 031, 033, 052, 059, 060, 061 và bảng kiểm Windows gom của 029, 030, 058, 059, 060 (replan 2026-12-09); còn lại (2026-12-09): 061 → 033 → 031 → 052 → 032; 034 song song sau 028b; 035 sau 034 + 029. (replan 2026-12-09) 034/035 chuyển sang [epic claude-sdk-migration](epics/claude-sdk-migration.md).
- **Tool prompt-coach** (review prompt Claude Code, học sau khi sai): story **036–047**, ở [tools/prompt-coach/roadmap.md](tools/prompt-coach/roadmap.md). M0 (036–038, spike skill `/coach`) làm song song được ngay; M1 trở đi cần AI core (replan 2026-12-09: M1 của epic claude-sdk-migration — 066, 069, 067) và đăng nhập (029–031).
- **Tool worklog-assistant** (log work Jira hằng ngày với AI nháp, approved 2026-12-10): story **085–101**, ở [tools/worklog-assistant/roadmap.md](tools/worklog-assistant/roadmap.md). Bắt đầu sau khi 069 + 073 (epic claude-sdk-migration) xong; 087 cần 067 merge.
- **Tool todo** (bảng sticky theo chủ đề, dải Hôm nay có thứ tự, issue GitHub của tôi tự hiện; approved 2026-12-22): story **145–153, 157–160, 194–198** (replan 2026-12-23: sticky con nhiều tầng, vị trí tự do, dây nối; 2026-12-26: kế hoạch ngày mai, "Đang làm", số việc ở sidebar), ở [tools/todo/roadmap.md](tools/todo/roadmap.md). Hai cổng cần user: K1 (số `mineOpen` trên máy thật) trước 148, K2 (dùng thật 3 tuần) trước 153.
- **Tool slack-catchup** (memo từ channel Slack sau kỳ nghỉ, approved 2026-12-23): story **170–178**, tách `b` (backend) và `f` (giao diện), ở [tools/slack-catchup/roadmap.md](tools/slack-catchup/roadmap.md). Làm trước Đợt 2 và Đợt 3; dừng sau 172b nếu số đo hoặc chất lượng memo không đạt.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 028a ✅ | `CLAUDE.md` gốc chỉ điều hướng; hướng dẫn riêng cho translator; sắp docs theo tool; chốt cấu trúc đích backend | docs | – | S | – |
| 028b ✅ | Dời code backend translator vào cấu trúc theo tool, tách phần dùng chung, test luật import; giữ `e2e/specs/`. Spec: [028b](../features/028b-per-tool-backend-structure/spec.md) (done; AC-14 kiểm Windows chờ user) | hạ tầng | – | M | 028a |
| 029 ✅ | (replan 2026-12-08) Tài khoản, đăng nhập, phiên phía server; **username = username GitHub**; onboarding admin lần đầu chỉ từ máy server (điền sẵn `login` của `gh`); tự đổi mật khẩu (đặt lại + buộc đổi chuyển sang 060); **bắt buộc:** project đang xem (048) chuyển từ người xem cố định sang người dùng đăng nhập Spec: `docs/features/029-accounts-login-sessions/spec.md` (done; bảng kiểm Windows AC-30 chờ user; ADR-0030 Accepted) | Identity & Access | có | M | 028b |
| 030 ✅ | (replan 2026-12-08) Quyền theo tool + project, authz `{ tool, access }` + vai trò, `access: "self"` (nợ ADR-0029), API "tôi là ai, được gì", sidebar lọc theo quyền; bỏ CLI quản trị Spec: `docs/features/030-tool-project-permissions/spec.md` (done; bảng kiểm Windows AC-22 chờ user; ADR-0031 Accepted) | Identity & Access | ít | M | 029 |
| 061 ✅ | (replan 2026-12-09) Vận hành translator chỉ admin: `GET /api/queue`, `/api/status`, `/api/status/summary` gắn `adminOnly` (giữ ngoại lệ probe loopback của CLI `service` khi không có phiên), mục sidebar Hàng đợi/Tình trạng và huy hiệu chỉ hiện với admin; không đụng `/api/onboarding` | Identity & Access + UI translator | ít | S | 030 |
| 031 ✅ | (replan 2026-12-09) Translator chỉ xem cho member (lọc board ở server, ẩn thao tác ghi, không đổi trạng thái đọc của admin); Hàng đợi/Tình trạng đã khoá ở 061, không lọc hàng đợi theo board. (replan 2026-12-09, GATE 4 claude-sdk-migration) **Chỉ xem là ràng buộc tạm thời khi chưa có AI core**; có AI core thì mở cho member (079, phạm vi chốt ở spec) | Tracking + Identity & Access | có | M | 030, 048, 061 |
| 058 ✅ | (replan 2026-12-08) Khu Quản trị trên sidebar (chỉ admin, ngang translator) + link mời: tạo (tool, project, hạn tuỳ chọn mặc định 7 ngày), danh sách, dừng mời; dùng nhiều lần, không sửa được, không cấp admin Spec: `docs/features/058-admin-area-invite-links/spec.md` (done; bảng kiểm Windows AC-24 chờ user; ADR-0032 Accepted) | Identity & Access | có | M | 030 |
| 059 ✅ | (replan 2026-12-08) Tạo tài khoản qua link mời: username GitHub + mật khẩu tự đặt (cảnh báo không dùng mật khẩu công ty), quyền chép từ link lúc tạo, link dừng/hết hạn bị từ chối Spec: `docs/features/059-invite-signup/spec.md` (done; bảng kiểm Windows AC-23 chờ user; ADR-0034 Accepted) | Identity & Access | có | M | 058 |
| 060 ✅ | (replan 2026-12-08) CLI khôi phục: `user list`, `user reset-password` (mật khẩu tạm, buộc đổi, thu hồi phiên) Spec: `docs/features/060-cli-password-recovery/spec.md` (done; bảng kiểm Windows AC-23 chờ user; ADR-0033 Accepted) | Identity & Access | – | S | 029 |
| 052 ✅ | Đẩy thay đổi bằng SSE + SharedWorker (một kết nối cho mọi tab), poll chậm dự phòng; thay poll 3 giây trước khi mở LAN; (replan 2026-12-09) member không tải lại query chỉ admin (`queue`/`status`) | hạ tầng web + server | ít | M | 028b |
| 032 ✅ | (replan 2026-12-08) Mở truy cập LAN chỉ HTTP; link mời bằng địa chỉ LAN; bảng kiểm "máy khác mở được"; (replan 2026-12-09) xoá `invite-lan-hint` (058), `baseUrl` dùng chung toast + link mời; **điều kiện:** bảng kiểm Windows của 029, 030, 058, 059, 060 đã chạy gom và qua trước khi mở LAN | hạ tầng + vận hành | ít | S | 031, 033, 062, 052, 059, 060, 061; bảng kiểm Windows gom của 029, 030, 058, 059, 060 |
| 033 ✅ | (replan 2026-12-08) Màn Thành viên trong khu Quản trị: sửa tool/project từng member, khoá, đặt lại mật khẩu, sửa username GitHub, nhiều admin (không còn cắt được, làm trước 032); (replan 2026-12-09) lắp `ResetPassword`/`ListAccounts` (060) vào nhánh adapter thật | Identity & Access | có | M | 058, 060 |
| 063 ✅ | (thêm 2026-12-09, user xem ảnh 033: UI chưa tối ưu) Màn Thành viên dạng bảng gọn: mỗi người một dòng (Username · Trạng thái · Quyền · Vào qua · Đăng nhập cuối · ⋯), thao tác qua menu ⋯, sửa quyền/khoá/đặt lại/sửa username mở trong panel hoặc hộp thoại, 720px chuyển thẻ; chừa chỗ cho nút nâng/hạ admin của 062; relock e2e 033 | Identity & Access | có | M | 033 |
| 062 ✅ | (tách từ 033, 2026-12-09) Nhiều admin trên màn Thành viên: nâng/hạ admin, khoá và đặt lại mật khẩu cho admin khác, không hạ/khoá admin cuối chưa khoá, không tự hạ/khoá mình, log `ROLE_CHANGED`; làm trước 032 | Identity & Access | có | S–M | 033, 063 |
| ~~034~~ | (replan 2026-12-09, GATE 4 claude-sdk-migration) **Thay bằng 064 + 066 + 069** của [epic claude-sdk-migration](epics/claude-sdk-migration.md): AI core trên Messages API (`@anthropic-ai/sdk`) qua LiteLLM (replan 2026-12-10; trước đó: Claude Agent SDK) | AI | – | – | – |
| ~~035~~ | (replan 2026-12-09, GATE 4 claude-sdk-migration) **Tách sang** 067/068 (kho key mã hoá + base URL https của app, admin) và 073 (key member) của [epic claude-sdk-migration](epics/claude-sdk-migration.md); bỏ "URL riêng của người dùng" | AI + Identity & Access | – | – | – |
| 036–047 | Prompt-coach, xem roadmap của tool (member dùng cần thêm 059 và 032) | Coaching | có | – | M0 không phụ thuộc; M1+ cần 029–031, (replan 2026-12-09) 066, 069, 067 (member dùng: thêm 073) |


## Epic claude-sdk-migration — AI core trên Messages API (`@anthropic-ai/sdk`) qua LiteLLM (approved 2026-12-09, replan 2026-12-10)

AI core dùng chung (`packages/ai-core`, provider `claude-cli` + `anthropic-api` qua LiteLLM https), radio "API (LiteLLM)" / "Claude CLI" cấp app, rồi key member + pool key theo project. Chi tiết, đường cắt, ADR: [epics/claude-sdk-migration.md](epics/claude-sdk-migration.md). Thay 034/035 của platform. (replan 2026-12-10) Đổi provider từ Claude Agent SDK sang `@anthropic-ai/sdk`; 065 bỏ. Đường găng: 064 → 069 → 070 → 071 → 072 (M1); 073 → 075 → 076 → 077 → 078 (M2a); 067 → 068 song song 069.

| # | Story | Mốc | Cỡ | Phụ thuộc |
|---|---|---|---|---|
| 064 ✅ | (replan 2026-12-10) (đã chạy thật 2026-12-10: proceed; G4 sửa ở 082) Spike Messages API ↔ LiteLLM https bằng key admin, lệnh `litellm-check`: header (`x-api-key`/Bearer), `/v1/messages`, structured output qua LiteLLM, `/v1/models`, TLS/CA/proxy của Node, lỗi 401/URL sai — **điểm dừng** nếu không có model Claude hoặc không có `/v1/messages` | M0 | M | – |
| ~~065~~ | **bỏ (replan 2026-12-10)**: hết đối tượng khi không còn process Claude Code; lỗi rẻ → 064, huỷ/timeout/429 → 069, Task Scheduler (TLS/proxy) → 072 | – | – | – |
| 066 ✅ | Tách `packages/ai-core` + provider `claude-cli`, không đổi hành vi; đổi luật `runClaudeCli` | M1 | M | – (song song M0) |
| 067 ✅ | Kho bí mật AI mã hoá: virtual key + base URL https của app + model theo key (replan 2026-12-10) | M1 | M | 064 |
| 068 ✅ | Trang Cài đặt AI (admin): key, base URL, model (gợi ý từ `/v1/models`), kiểm thử bằng `/v1/models` (replan 2026-12-10) | M1 | S | 067 |
| 069 ✅ | (replan 2026-12-10) Provider `anthropic-api` (`@anthropic-ai/sdk`, entry phụ `@app/ai-core/anthropic-api`, peer optional): key + model theo lần gọi, JSON qua prompt + zod hoặc structured output, lỗi có kiểu, huỷ/timeout | M1 | S–M | 064, 066, 067 |
| 070 ✅ | Lệnh so sánh parity hai provider trên bộ mẫu | M1 | M | 069, 067 |
| 071 ✅ | Radio "API (LiteLLM)" / "Claude CLI" cấp app (admin), áp cho job mới — cơ chế rollback; khoá cache gồm provider + model (replan 2026-12-10) | M1 | M | 069, 070, 068 |
| 072 ✅ | `diagnose`, Tình trạng, wizard biết provider đang chọn; (replan 2026-12-10) kéo lên trước cổng dùng thật M1, `diagnose --scheduler` kiểm HTTPS/TLS/proxy tới LiteLLM; phần wizard cắt (GATE 1 072) | M1 | M | 071 |
| 083 ✅ | (Bugfix, user đồng ý 2026-12-11) Hàng bảng Thành viên cao 71px > 64 khi font không phải Segoe (063 AC-4 đỏ trên CI): ô "Vào qua" cắt dòng bằng "…" ở dạng bảng. Spec: `docs/features/083-members-row-height/spec.md` | M1 | S | 063 |
| 084 ✅ | (Bugfix, user báo 2026-12-11) Bấm chuông thì khung thông báo nằm sau nội dung trang: sidebar `overflow-y: auto` (049) cắt khung 360px; khung dùng `position: fixed` ở cửa sổ rộng. Spec: `docs/features/084-bell-panel-clipped/spec.md` | M1 | S | 006b, 049 |
| 073 ✅ | Key member trên trang Tài khoản | M2a | M | 067, M1 |
| 074 | ~~Hướng dẫn lấy key bằng Markdown (gõ tay / import `.md`)~~ (replan 2026-12-16, epic member-self-serve) dưới đường cắt | M2a | S–M | 073 |
| 075 | ~~Góp key vào pool project, đồng ý rõ ràng, rút lại được~~ (replan 2026-12-16, epic member-self-serve) **bỏ**: key chung = key app thay pool | M2a | M | 073 |
| 076 | ~~Chủ key trên job; issue nhiều project theo thứ tự cố định~~ (replan 2026-12-16, epic member-self-serve) phần "job ghi người yêu cầu + nguồn key" gộp vào **116** | M2a | M | 075 |
| 077 | ~~Mỗi key 1 slot, trần toàn máy = số lần gọi đồng thời tối đa do admin đặt (replan 2026-12-10), xếp lượt giữa project~~ (replan 2026-12-16, epic member-self-serve) **bỏ**: key chung = key app thay pool | M2a | M | 076 |
| 078 | ~~Lỗi key tách khỏi lỗi job; toast "issue mới, chưa dịch được"~~ (replan 2026-12-16, epic member-self-serve) phần "lỗi key tách khỏi lỗi job" gộp vào **116** | M2a | M | 077 |
| 079 | ~~Member đã góp key được Dịch; xem job đã tiêu key của mình~~ (replan 2026-12-16, epic member-self-serve) thay bằng **116** | M2a | M | 078 |
| 080 | ~~Slot mỗi key do admin chỉnh~~ (replan 2026-12-16, epic member-self-serve) **bỏ**: key chung = key app thay pool | M2b | S | 077 |
| 081 | ~~Dự phòng key admin theo project~~ (replan 2026-12-16, epic member-self-serve) **bỏ**: key chung = key app thay pool | M2b | S | 078 |
| 082 ✅ | (Bugfix, user báo 2026-12-10) `litellm-check` báo dừng nhầm khi model của key là alias không theo `claude-*`; 403 (model không được phép) bị tính là key sai. Spec: `docs/features/082-litellm-check-alias-model/spec.md` | M0 | S | 064 |

## Xem sub-issue và pin issue song song — sau platform M2 (approved 2026-12-08)

Chi tiết: [epics/issue-split-view.md](epics/issue-split-view.md). Không còn chờ platform M2 (replan 2026-12-08, user bỏ phụ thuộc 053 → 032; 028b đã xong nên 054 viết trên cấu trúc mới). Đường găng: 053 → 054 → 055 → 056.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 053 | Spike sub-issue trên GHES 3.20: có field `subIssues`/`parent` không, đếm con ngoài board/repo, đo thời gian quét; kết quả quyết định có làm 054 (replan 2026-12-08: bỏ phụ thuộc 032) (replan 2026-12-16, epic member-self-serve) kiểm cả Sub-issues gốc lẫn tasklist trong body; chuyển sang epic member-self-serve M0 | Tracking (CLI) | – | S | – |
| 054 | ~~Lưu quan hệ cha/con; danh sách sub-issue trong popup và trang issue (con ngoài board chỉ thẻ + link GitHub)~~ (replan 2026-12-16, epic member-self-serve) thu hẹp, tách thành **054a/054b** ở epic member-self-serve | Tracking | có | M | 053 |
| 055 | ~~Hai popup song song cha \| con, mỗi popup giữ Việt \| Nhật; trạng thái trên URL; màn hẹp co lại rồi gập popup neo~~ (replan 2026-12-16, epic member-self-serve) dưới đường cắt | Tracking (UI) | có | M | 054, 027 |
| 056 | ~~Pin một issue (chỉ trong trang hiện tại, chuyển trang/F5 là mất); khi có pin, mở issue khác hiện cạnh issue đã pin~~ (replan 2026-12-16, epic member-self-serve) dưới đường cắt | Tracking (UI) | có | S | 055 |

## Chuông và Inbox theo từng người — epic relevant-inbox (approved 2026-12-15)

Chi tiết, giả định, đường cắt, ADR: [epics/relevant-inbox.md](epics/relevant-inbox.md). Liên quan tới tôi = đang assign cho tôi HOẶC đang Quan tâm (mention và comment của tôi tự bật Quan tâm); đọc/chưa đọc riêng từng người; member có chuông; toast Windows không đổi. Thứ tự (GATE 3): 103 → 104 → 105 → 109 → 106 → 107 → 111; 110 song song 103/104 (campaign dừng chờ user chạy 110 trên Windows trước GATE 1 của 105); 108 và 112 chạy sớm, song song.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 103 ✅ | Đọc/chưa đọc riêng từng người + chuông cho member (bỏ `ToolBell.adminOnly` và read state trung tính của 031); mốc bắt đầu: read state chung chép cho admin, member hiện có và tài khoản mới coi mọi thứ trước mốc là đã đọc; SSE `translator.unread` có đích người. Re-lock 031 (AC-9, AC-10, AC-11, có thể AC-16), 052 AC-6 | Tracking + shell web | có | M | 006b, 031, 048, 052, 062 |
| 110 ✅ | Spike GHES (mở rộng `github-check`, chỉ in mã và số): assign/bỏ assign có đẩy `Issue.updatedAt` không (bước tay), `scanMs` khi thêm assignees vào lần quét, số issue chỉ có mốc có assignee, tra login `OK`/`NOT_FOUND` | Tracking (CLI) | – | S | – |
| 104 ✅ | GitHub login của tôi (mặc định username, tự sửa trên trang Tài khoản), tra trên GHES bằng `gh`; chuông hiện "Đang lọc theo `x`" / "Chưa khớp GitHub, đang hiện tất cả"; `FakeGitHub` mặc định không biết login nào | Identity & Access hoặc translator (ADR) | có | S | 103, 029, 033; nên có 110 |
| 108 ✅ | (Gộp 050) Inbox nhóm theo ngày của `Issue.updatedAt` theo giờ máy người xem | UI translator | có | S–M | 048, 010 |
| 112 ✅ | Panel issue không modal: khi panel 027 mở, danh sách, ô tìm, chuông, sidebar vẫn dùng được; bấm dòng khác thì panel đổi issue; j/k giữ. Đổi quyết định modal của 027 → re-lock e2e 027 (AC-7, AC-22), bổ sung ADR-0025; đọc lại 055/056 của epic issue-split-view | Tracking (UI) | có | M | 027 |
| 105 ✅ | "Liên quan tới tôi" = đang assign ∨ đang Quan tâm; Quan tâm cá nhân tự bật khi có `@tôi` hoặc comment của tôi; vừa được assign → chưa đọc với người đó; chuông = liên quan ∩ chưa đọc khi đã khớp. Thay phần "phát hiện assign/mention + lọc liên quan" của 014 | Tracking | có | M | 103, 104, 110 |
| 109 ✅ | Lý do trên từng mục chuông ("được assign", "mention bạn", "bạn đã comment", …) | read model + UI | có | S | 105 |
| 106 ✅ | Nút Quan tâm / Bỏ quan tâm (cả member), gỡ được Quan tâm tự bật; tách khỏi "Theo dõi lại"/listen | Tracking | có | S | 105 |
| 107 ✅ | Inbox tab "Liên quan tới tôi" / "Tất cả", mặc định Liên quan; người chưa khớp chỉ thấy Tất cả | Tracking (read model) | có | S–M | 105, 106, 108 |
| 111 ✅ | Ghim ở Inbox, riêng từng người: khối "Đã ghim" trên cùng ở cả hai tab, phía trên các nhóm ngày; Ghim tự bật Quan tâm; tên tách khỏi "Pin" của 056 | Tracking | có | S | 106, 107, 108 |

## Member tự phục vụ — epic member-self-serve (approved 2026-12-16)

Chi tiết, quyết định, rủi ro đã chấp nhận, ADR, e2e có thể re-lock: [epics/member-self-serve.md](epics/member-self-serve.md). Key chung = key của app (key riêng của member trước, thiếu thì key app); member có quyền translator được Dịch, mở issue bằng URL, thêm/gỡ board; sub-issue một panel. Thay pool key 075–081 và 016, 054–056 (xem các dòng đã gạch). Thứ tự (replan 2026-12-16 sau khi user trả lời mục 13 của epic; 121 chen đầu theo user): 121 → 113 → 114 → 115 → 116 → 117 → 118s → 118 → 120a → 119 → 120b → 054a → 054b; 053 và 118s user chạy tay trên Windows (053 chỉ chặn 054a, 118s chặn 118).

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 121 ✅ | (Bugfix, user chen vào campaign 2026-12-16) Translator qua API: lô dịch lớn chạm `max_tokens` (16 384) → lỗi chung chung; user tạm nâng 32 768 thì chạy. Khối cấu hình riêng của translator trong `<dataDir>/config.json`: trần output token (mặc định 32 768) + hạn thời gian; lỗi riêng `output_too_large` và hết giờ có câu dễ hiểu chỉ khoá cần tăng (trang issue, Hàng đợi); dòng `[translate]` thêm `outTokens=` (không nội dung) để chốt con số thật sau khi chạy; so sánh với hướng giảm `maxInputChars` để sau khi có số đo. Chỉ tool dịch, không đụng worklog | Translation + vận hành | có | S–M | 069, 071, 006c |
| 113 ✅ | Description worklog một dòng + tooltip (mở được bằng bàn phím) ở trang ngày và bảng chat; `JiraGateway` đọc thêm comment (Cloud: ADF → chữ), sửa 090 D-3 và invariant 097 | Worklog | có | S (có thể S–M) | 090, 095, 102 |
| 114 ✅ | Key app làm key chung: luật key riêng → key app cho mọi tính năng AI của member; ADR thay invariant 073; trang Tài khoản cho biết đang dùng key nào; worklog dùng luật mới | ai-secrets + Identity & Access | có | M | 073, 095 |
| 115 ✅ | Admin thu hẹp phạm vi key chung theo tính năng (Cài đặt AI); mặc định mọi tính năng | ai-secrets (UI admin) | có | S | 114, 068 |
| 116 ✅ | Member Dịch ngay / Dịch lại trên board được xem; job ghi người yêu cầu + nguồn key (gộp 076); lỗi key tách khỏi lỗi job (gộp 078); mức truy cập ghi mới có phạm vi board (ADR-0031) | Translation | có | M | 114, 011, 071, 031 |
| 117 ✅ | Member mở issue bằng URL / Tải nội dung, chỉ board được xem | Tracking | có | S | 116, 023 |
| ~~118s~~ | (user bỏ 2026-12-16) Spike (user chạy tay trên Windows): `gh` của admin kiểm được quyền đọc của một login khác trên repo / Projects v2 không; thất bại → lùi về danh sách org do admin cho phép | Tracking (CLI) | – | S | 104 |
| 118 ✅ | Member thêm board mới bằng wizard 013b (bỏ bước kiểm môi trường), **chỉ khi owner của board nằm trong danh sách admin cho phép** (user bỏ 118s, 2026-12-16; ADR-0055), ghi "thêm bởi", người thêm + admin xem | Tracking + Identity & Access | có | M | 117, 118s, 013b, 033 |
| 120a ✅ | Màn project của admin (cột "Thêm bởi / Tự cấp", huy hiệu trên mục Quản trị) + gỡ board (admin luôn; member khi không còn ai khác ngoài admin xem; gộp 016) | Tracking | có | M | 118 |
| 119 ✅ | Dán URL board đã theo dõi: tự cấp quyền xem **chỉ khi member có quyền trên GHES** + báo admin trên màn project; cờ "board hạn chế" do admin đặt | Tracking + Identity & Access | có | S–M | 120a, 118 |
| 120b ✅ | Người thêm / admin sửa quy tắc đóng (field Status, giá trị đóng); cắt được | Tracking | có | S–M | 120a |
| 053 ✅ | (xem dòng 053 ở mục sub-issue) Spike sub-issue GHES, user chạy tay. **Xong 2026-12-17: nguồn Sub-issues gốc, đọc ở Quét** (`docs/spikes/sub-issues.md` "Lần 1"). Lệnh chạy trên Windows (`github-check --sub-issues` / `--sub-issue-probe`, spec `docs/features/053-sub-issue-spike/spec.md`; cách chạy và chỗ ghi kết quả `docs/spikes/sub-issues.md`); xong khi có kết quả thật và chọn được nguồn + chỗ đọc cho 054a | Tracking (CLI) | – | S | – |
| 054a ✅ | Dữ liệu quan hệ cha/con + read model (nguồn theo kết quả 053) | Tracking | – | M | 053 |
| 054b ✅ | Panel bấm là đổi cha ↔ con, Back quay lại; dòng con: title Việt, mở/đóng + Status, assignee; con ngoài board chỉ thẻ + link | Tracking (UI) | có | S | 054a, 112 |
| – | Để sau: gỡ provider `claude-cli` (user 2026-12-16: CLI sẽ bỏ) | ai-core + vận hành | – | – | 116 |
| – | Để sau: member chứng minh quyền GHES bằng token của chính mình (dùng một lần, không lưu), thay danh sách org nếu 118s thất bại; báo admin trong chuông | Tracking + Identity & Access | có | – | 118, 120a |

---

## Đề xuất của user 2026-12-22 — tiện dụng, monitoring, quan điểm review (thứ tự user duyệt 2026-12-22)

Thứ tự: Đợt 1 (130 → 131 → 132 → 133 → 134 → 135) → Đợt 2 (136 → 137 → 138; 139 độc lập) → Đợt 3 (140 → 141 → 142) → Đợt 4. Đợt 2 và Đợt 3 không phụ thuộc nhau, đổi chỗ được. Cỡ là ước lượng trước khi có spec.

Số story bắt đầu từ **130**: 113–121 đã dùng ở PR #39 (member-self-serve), PR #40 (release-notes) đã đổi sang 122–129. Nên merge PR #39 trước khi làm 132–135, 139, 140 (cùng chạm hàng đợi dịch, Status trên board, `usage`, key AI).

**Quyết định của user (2026-12-22):** monitoring chỉ cho máy của user (máy chạy app), session mở ở terminal; bộ quan điểm review sinh **chỉ từ issue** để review PR, không đọc code hay convention.

### Đợt 1 — Việc nhỏ, đau hằng ngày

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 130 ✅ | Trang "Worklog theo ngày" hiện khối **"Nháp chưa log"** của ngày đang xem: chỉ xem, link sang trang soạn; tổng giờ nháp **tách riêng** khỏi tổng đã log trên Jira. Kiểm e2e 090 đã khoá có phải đổi không | Worklog | có | S | 090, 095 |
| 131 ✅ | **Cấp quyền tool cho nhiều member một lần** (khu Quản trị): chọn tool, chọn nhiều người, "Cấp thêm". Chỉ **cộng thêm** quyền, không ghi đè quyền đang có (màn 033 thay toàn bộ quyền từng người); translator phải chọn board; không tự cấp tool mới cho mọi người | Identity & Access | có | S | 030, 033 |
| 132 | **Tăng hạn chờ khi dịch lại vì timeout:** hôm nay thử lại tối đa 3 lần với cùng `timeoutSeconds`. Chỉ lỗi `timeout` mới tăng hạn (đề xuất ×1,5 mỗi lần: 300 → 450 → 675 giây, có trần). Đánh đổi: một issue hỏng có thể giữ một slot dịch khoảng 24 phút. PR #39 (121) đưa hạn qua API lên 900 giây, trần cấu hình 1800: khi đó tối đa khoảng 67 phút, nên đo lại xem còn cần story này cho provider API không | Translation | – | S | 006 |
| 133 | **Giữ kết quả từng lô khi dịch issue dài:** hôm nay một lô lỗi thì mất cả các lô đã dịch xong. Lưu lô xong vào cache để lần thử sau chỉ dịch phần thiếu | Translation (`core-translate`) | – | S | 003 |
| 134 ✅ | **Lọc Backlog theo Status và "Chưa assign ai":** Status đã lấy ở lần quét nhưng chưa lưu trên `main` (PR #39, 054a thêm cột `project_issue.status`: dùng lại); assignee đã lưu từ 105. Kèm nút sẵn **"Việc có thể nhận"** (đang mở, chưa ai nhận, status do người dùng chọn) | Tracking | có | M | 023, 105 |
| 135a ✅ | (Tách từ 135, user duyệt 2026-12-23) **Lệnh đo thời gian quét khi lấy thêm label:** mở rộng `github-check`, chỉ in mã và số đếm; user chạy tay trên GHES, kết quả quyết định cách lấy label ở 135 | Tracking (CLI) | – | S | 110 |
| 135 ✅ | **Lọc Backlog theo label** và **lưu bộ lọc riêng từng người:** thêm label vào query quét (đo lại `scanMs` trên GHES bằng `github-check`), lưu label, nhớ bộ lọc | Tracking | có | S–M | 134, 135a |

### Đợt 2 — Monitoring session Claude Code và số liệu AI

Tool mới hay phần của khu Quản trị: chốt ở spec 137 (tool mới thì theo ADR-0017, ADR-0028). Chỉ admin; không lưu nội dung prompt; không duyệt lệnh từ xa.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 136 | **Spike nguồn trạng thái session** trên máy thật: `claude agents --json` có thấy session thường ở terminal không, `status` (`busy`/`waiting`/`idle`) và `waitingFor` có đúng không, chạy từ Task Scheduler có thấy như vậy không. Chỉ ghi trạng thái và số đếm, không ghi đường dẫn hay tên session. **Điểm rẽ:** không đủ thì dùng hook HTTP của Claude Code (báo nhanh hơn, phải cài hook và thêm xác thực) | hạ tầng (CLI) | – | S | – |
| 137 | **Một màn hình mọi session Claude Code trên máy:** đang làm, chờ duyệt, chờ trả lời, đang rảnh; session cần người lên đầu | chốt ở spec | có | M | 136 |
| 138 | **Thông báo khi session xong, cần duyệt hoặc cần trả lời:** toast Windows, một lần mỗi lần đổi trạng thái. Câu hỏi mở: có phân biệt được "xong" với "bị người dùng ngắt" không | chốt ở spec | ít | S | 137, 007 |
| 139 | **Ghi số token mỗi lần gọi API rồi thử prompt caching:** provider `anthropic-api` hôm nay không gửi `cache_control` và không đọc `usage` (PR #39, 121 đã thêm số token output: mở rộng thêm input và cache). Ghi token (không nội dung), kiểm LiteLLM có chuyển tiếp `cache_control` không, thử trước ở chat worklog (system prompt dài, cố định); chỉ giữ nếu số đo có lợi | AI core | – | S | 069 |

### Đợt 3 — Bộ quan điểm review từ issue

**Cổng trước 140:** thử tay trên 5–10 issue thật trong máy công ty; phần lớn quan điểm không dùng được thì dừng và xem lại. Bộ này kiểm PR đúng và đủ yêu cầu của issue, không thay review code. Giới hạn bản đầu: yêu cầu chỉ nằm trong ảnh bị sót.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 140 | **Tạo bộ quan điểm review từ issue** theo yêu cầu: đọc title, body, comment bản gốc (quyết định mới hơn thắng). Mỗi quan điểm: điều cần kiểm dạng đạt/không đạt, câu gốc tiếng Nhật làm căn cứ, nhãn "Issue nói rõ" hoặc "AI suy ra"; chỗ mơ hồ vào mục "Cần hỏi lại". Copy Markdown cho agent; báo đã cũ khi issue đổi, cho tạo lại. Lưu phiên bản prompt và model. Câu hỏi mở: dùng key nào (cá nhân hay của app), member có được tạo không | chốt ở spec | có | M | 008, 069, 073 |
| 141 | **Admin sửa prompt của bot quan điểm review, có phiên bản và rollback:** chỉ sửa phần hướng dẫn; phần an toàn và định dạng đầu ra khoá trong code. Chỉ cho bot này, chưa dựng nền tảng bot chung; prompt dịch nằm ngoài vì đổi prompt kéo theo khoá cache bản dịch | chốt ở spec | có | S–M | 140 |
| 142 | **Hoạt động và hiệu quả của bot:** người dùng đánh dấu từng quan điểm hữu ích/không; admin xem số lần chạy, lỗi, thời gian, token và tỉ lệ hữu ích **theo phiên bản prompt** | chốt ở spec | có | S–M | 139, 141 |
| 143 ✅ | (Bugfix, 2026-12-22) e2e 054b AC-10 và 089 AC-17 chập chờn trên CI (sửa hai test đã khoá, không đổi AC); CI chia e2e 3 phần, huỷ lượt cũ, giữ trace khi trượt | Test, CI | – | S | 054b, 089 |
| 144 ✅ | (Bugfix, user báo 2026-12-22, từ lượt dùng thử) Nút "Log ngày này lên Jira" nói lý do khi nháp chưa lưu dòng nào; câu "Ngoài bộ rule" ở khung chat khớp hộp log; tên tab "Bridge Tools" | worklog, web | – | S | 095, 096 |
| 154 ✅ | (Bugfix, 2026-12-23) Unit test `HttpJiraGateway` ca "không tới được (dns)" chập chờn vì hỏi DNS thật; giả bước phân giải tên | Test | – | S | 088, 102 |
| 155 ✅ | (Bugfix, 2026-12-23, từ lượt dùng thử 146b) Todo: dán nhiều dòng thì danh sách cho thấy từ dòng đầu vừa dán, không nhảy tới dòng cuối | todo, web | – | S | 146 |
| 156 ✅ | **Sao lưu `app.db` định kỳ** khi app đang chạy, để dữ liệu gõ tay (Todo) không mất khi DB hỏng hoặc xoá nhầm (không gồm rollback qua migration và hỏng ổ); user yêu cầu 2026-12-23, làm trước khi dùng thật Todo | Vận hành | có (nhỏ, `/status` khi lỗi) | S | 004, 020b |
| 161 ✅ | (Bugfix, 2026-12-24) E2e 092 "nhắc giờ Worklog" đỏ ngẫu nhiên ở AC-5, AC-9, AC-12; chỉ sửa cách test chờ và đọc response | Test | – | S | 092 |
| 193 ✅ | (Bugfix, 2026-12-26) E2e 102 "Jira Cloud" đỏ ngẫu nhiên ở AC-2; chỉ sửa cách test đọc response | Test | – | S | 102, 161 |

### Đợt 4 — Cải thiện flow AI: gộp vào Prompt Coach

Không mở tool riêng. Làm 036, 037 (`/coach-retro`) trong [roadmap Prompt Coach](tools/prompt-coach/roadmap.md) trước. Việc dùng số liệu không chứa nội dung từ 137 (vd. loại chờ duyệt hay gặp) để gợi ý sửa cấu hình harness: xét khi `/roadmap replan prompt-coach`, chưa có số story. Tự động thu toàn bộ nội dung session vẫn ngoài phạm vi theo vision đã duyệt.

---

## Rà soát và cải thiện giao diện (user yêu cầu 2026-12-25, chiến dịch `ui-polish`)

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 190 ✅ | Rà soát và đánh bóng UI, vòng 1 | shell web + mọi tool | có | M | – |
| 191 ✅ | Rà soát và đánh bóng UI, vòng 2 | shell web + mọi tool | có | M | 190 |
| 192 ✅ | Menu và bố cục mới: menu một cột thu gọn được, giữ chỗ khi đọc issue, bảng nháp log work chỉ rõ dòng bị chặn | shell web + mọi tool | có | L | 191 |
| 199 ✅ | **Tách phần tải lần đầu theo từng tool:** mở trang nào chỉ tải phần chung và tool của trang đó, thay vì mọi tool (hiện khoảng 552 kB JS nén); hạ trần `pnpm bundle:check` theo mức mới (user yêu cầu 2026-12-26, ADR-0074) | shell web + mọi tool | – | M | 192 |

## Có gì mới sau mỗi lần deploy — epic release-notes (approved 2026-12-16)

Chi tiết, giả định, đường cắt, ADR: [epics/release-notes.md](epics/release-notes.md). Nền tảng dùng chung mọi tool: mỗi story có Mục nháp (agent haiku soạn theo góc người dùng, không từ kỹ thuật); xong campaign / trước merge gom thành Đợt phát hành (owner quyết phát hành hay bỏ qua); người dùng thấy modal "Có gì mới" một lần, lọc theo quyền tool + đối tượng, tài khoản mới không thấy đợt cũ. Không đo sử dụng, không trang lịch sử. Thứ tự (GATE 3): 122 → 123 → 125 → 124 → 126 → dừng (deploy, chờ một story người dùng đi hết vòng: M1) → 127 → 128 → 129. Story người dùng tới PR trước khi 123 merge → orchestrator soạn nháp bù.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 122 ✅ | Định dạng Mục nháp và Đợt phát hành, schema dùng chung, unit test hợp lệ + từ cấm trong `pnpm verify`, ADR "Có gì mới" | `whats-new` + `scripts/` | – | S | – |
| 123 ✅ | Agent soạn nháp (haiku, chỉ đọc AC + màn hình đổi) ở cuối `/feature`; mục "Có gì mới" trong template PR | tooling | – | S | 122 |
| 124 ✅ | Gom Đợt phát hành gọi tay: ~2–4 điểm, sửa lỗi gom một dòng, cờ phát hành / bỏ qua | tooling | – | S | 122, 123 |
| 125 ✅ | Server đọc + kiểm file đợt lúc khởi động (đợt lỗi: bỏ + log), lọc quyền tool / đối tượng / mốc tài khoản, dấu đã xem theo tài khoản, route `self`, harness | `whats-new` + `server` | – | M | 122 |
| 126 ✅ | Modal "Có gì mới": hiện một lần, gộp mọi đợt chưa xem, đóng = đã xem | shell web (`app/`) | có | M | 125 |
| 127 ✅ | Bước nháp trong `/bugfix`, bước gom khi kết thúc `/campaign` | tooling | – | S | 123, 124 |
| 128 ✅ | `pnpm verify` đỏ khi story ✅ ngoài tập miễn đóng băng lúc bật kiểm thiếu Mục nháp hoặc "không có note" | `scripts/` | – | S | 122, 127 |
| 129 ✅ | Tab mở từ trước deploy được gợi ý "Có bản mới — Tải lại" (không tự tải lại) | shell web + `server` | có | S–M | 126 |

## Log work đúng ngày, dễ soát, tự log theo giờ hẹn — epic worklog-auto-log (approved 2026-12-29)

Chi tiết: [epics/worklog-auto-log.md](epics/worklog-auto-log.md). Giao mọi story trong một PR.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 200 ✅ | (Bugfix) Hết khoảng trắng khi cuộn lúc chat có bảng worklog đã log | web | – | S | 101 |
| 201 ✅ | Bảng nháp hiện title ticket; ticket có nhiều dòng thì nói số dòng và tổng giờ; dòng gọn để đọc, bấm bút mới sửa; nháp tự lưu, có Hoàn tác. Vẫn là worklog riêng trên Jira. Không đọc được title thì vẫn soạn và log được | Worklog | có | M | 095, 096 |
| 202 ✅ | Tin nhắn thiếu ngày: tool tự để ngày, không hỏi lại; đổi ngày ở hộp xác nhận (đổi hướng 2026-12-29); vào ngày của bảng đang mở | Worklog | – | M | 095 |
| 203 ✅ | Chuyển dòng nháp, hoặc cả ngày, sang ngày khác ngay ở bảng nháp và hộp xác nhận; hộp nói rõ "hôm nay" hay "hôm qua" | Worklog | có | M | 096, 202 |
| 204 ✅ | Tick một hay nhiều worklog đã log rồi chuyển ngày một lần, có xác nhận, chỉ với worklog của chính mình. Jira từ chối thì nói lý do và đưa link | Worklog | có | M | 089, 090, 203 |
| 205 ✅ | Người dùng hẹn giờ log cho nháp của từng ngày trong tuần: một giờ **cùng ngày**, hoặc một giờ **ngày hôm sau**; mặc định tắt. Mỗi người tự cấu hình của mình trong trang Worklog, gồm **ngưỡng tổng giờ của ngày** (đã log + nháp sạch, mặc định từ 6h, sửa được). Bảng nháp cho thấy sẽ tự log lúc nào và còn bao lâu, đã đủ ngưỡng chưa, dòng nào sẽ được log, và giữ lại được từng dòng | Worklog | có | M | 203, 092 |
| 206 ✅ | Tới giờ hẹn, tổng giờ của ngày (đã log + nháp sạch) đạt ngưỡng thì log các dòng sạch lên Jira, mỗi dòng một worklog, rồi báo kết quả; chưa đạt thì không log dòng nào và báo còn thiếu bao nhiêu; dòng không sạch ở lại nháp kèm lý do, nháp trống thì nhắc. App tắt, token hỏng hay Jira lỗi đều phải báo; không tự ghi lại dòng chưa rõ đã ghi hay chưa. Tách số đo log theo hẹn và log tay | Worklog | có | M | 204, 205 |
| 207 ✅ | Hoàn tác lần tự log vừa rồi: xoá đúng worklog tool vừa tạo, đưa dòng về nháp | Worklog | có | M | 206 |

---

## Chuyển sang Mac mini (user, 2026-12-24)

**Mục tiêu:** chuyển máy chạy app từ Windows sang Mac mini bằng một lệnh ở mỗi máy, mang theo app, DB, bí mật và log; sau đó deploy trên Mac. Windows vẫn cài và deploy được như cũ.

Đường găng: **181 → 179 → 182 → 180 → 183**. Mỗi story merge và deploy lên Windows riêng được. 180 đứng trước 183 để không có lúc nào tồn tại lệnh tạo gói mà chưa khôi phục được.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 181 ✅ | **Đặt máy chủ GitHub trong `config.json`** thay cho biến môi trường `GH_HOST`; biến vẫn thắng nên bản đang chạy không đổi. [Spec](../features/181-gh-host-in-app-config/spec.md) | Vận hành | – | S | – |
| 179 ✅ | **Cài và chạy nền trên macOS:** install, start, stop, restart, status, uninstall, user bằng cùng bộ lệnh với Windows; hướng dẫn dùng Mac làm server. [Spec](../features/179-macos-background-service/spec.md), ADR-0075 | Vận hành | – | M | 181 |
| 182 ✅ | **Deploy và rollback trên macOS** từ zip GitHub, giữ sao lưu DB và tự rollback như Windows. [Spec](../features/182-macos-deploy-rollback/spec.md) | Vận hành | – | S | 179 |
| 180 ✅ | **Khôi phục trên máy mới:** định dạng gói đã mã hoá, và một lệnh trên Mac để build, khôi phục, chạy. [Spec](../features/180-restore-on-new-machine/spec.md), ADR-0076 | Vận hành | – | M | 179, 181 |
| 183 ✅ | **Đóng gói trên Windows** bằng một lệnh: app, DB, bí mật, log, mã hoá bằng mật khẩu; máy cũ dừng hẳn sau khi xong. [Spec](../features/183-pack-for-new-machine/spec.md) | Vận hành | – | M | 180 |

**Xong khi:** trên Mac mini thật, một lệnh khôi phục được gói tạo từ máy Windows; đăng nhập bằng tài khoản cũ, thấy dữ liệu cũ, key AI và token Jira dùng được ngay; khởi động lại máy và đăng nhập thì app tự chạy; deploy được một zip mới trên Mac; bản Windows vẫn deploy được.

**User tự kiểm trên máy thật** (agent chỉ có Linux): bảng M1 đến M11 trong spec 179 và 182, bảng P1 đến P7 trong spec 180 và 183. Làm đủ sau khi cả năm story xong; trước lúc đó app trên Windows vẫn chạy bình thường. **Nên thử sớm ngay sau 179** bằng dữ liệu thử (spec 179, mục "Thử sớm"), không chặn chiến dịch.

**Đường cắt:** bỏ lối tắt Desktop trên Mac (182) trước tiên. Cần sang Mac sớm thì dời cả 182: cập nhật tạm bằng gỡ rồi cài lại từ mã nguồn mới, không có tự rollback. Không cắt: dữ liệu có sẵn không bị ghi đè, chạy lại được khi hỏng giữa chừng, mã hoá gói.

**Chưa có story:** thông báo trên macOS, tự chạy lại khi app chết.

---

## Vận hành app khi dữ liệu và số người dùng tăng — epic app-operations (approved 2026-12-29)

Chi tiết, luật đã chốt, ADR: [epics/app-operations.md](epics/app-operations.md). Thứ tự: đo (220, 221, 222, 229) → nhìn và báo (223, 233 → 224, 225, 226 → 227) → dọn dữ liệu (228, 018 → 230 → 231) → góp ý (232). Mỗi mốc một PR. 018 lấy từ M5, đổi một điểm: quét lại không báo dồn.

| # | Story | Context | UI | Cỡ | Phụ thuộc |
|---|---|---|---|---|---|
| 220 ✅ | Đếm lượt dùng theo người, tool, ngày, và số người dùng cùng lúc cao nhất. Phần `f` chỉ gửi tín hiệu dùng, không có màn hình | đo vận hành (mới) | – | M | – |
| 221 ✅ | Ghi lỗi có giờ, người, tool, mã lỗi; gồm trang web hỏng ở máy member; tự xoá sau 30 ngày | đo vận hành (mới) | – | M | – |
| 222 ✅ | Đo tốc độ theo giờ: request chậm, lần gọi hệ ngoài lỗi, thời gian chờ dịch; CPU, RAM, ổ đĩa, dung lượng DB theo ngày | đo vận hành (mới) | – | M | – |
| 229 ✅ | Ghi lúc issue đóng. Issue đã đóng từ trước thì tính từ ngày bắt đầu ghi, để không dọn nhầm | Tracking | – | S | – |
| 223 ✅ | Nhắn tin cho member, hai mức, xem ai đã đọc. Đứng đầu vì ba trang sau đều có nút soạn tin | tin nhắn và góp ý (mới) | có | M | – |
| 224 ✅ | Trang Mức sử dụng: tổng theo tool, Chưa bắt đầu, Lâu không dùng, Đang dùng | đo vận hành (mới) | có | M | 220, 223 |
| 225 ✅ | Trang Lỗi, và lỗi của một người đặt cạnh sự cố cùng lúc | đo vận hành (mới) | có | M | 221, 222, 223 |
| 226 ✅ | Trang Tốc độ và khối Máy chủ | đo vận hành (mới) | có | M | 220, 222, 223 |
| 227 ✅ | Trang Cần xử lý, số đếm ở menu, thông báo việc nặng | đo vận hành (mới) | có | M | 224, 225, 226 |
| 233 ✅ | Thu hồi tin đã gửi: tin gửi nhầm hoặc đã cũ thôi hiện với người nhận. Làm trước màn hình của 223 | tin nhắn và góp ý (mới) | có | S | 223 |
| 234 ✅ | Trang Lỗi, trang Tốc độ và trang Cần xử lý (227) biết sự cố đã được báo cho ai, lúc nào, để không báo trùng; kèm dấu ở đầu menu khi có việc nên làm ngay. Làm trước khi deploy mốc 2 | tin nhắn và góp ý, đo vận hành | có | S | 223, 225 |
| 228 ✅ | Trang Dữ liệu: loại nào chiếm chỗ, tốc độ tăng, board không ai mở | đo vận hành (mới) | có | M | 220, 222 |
| 230 ✅ | Tự dọn nội dung issue đã đóng, có xem trước và xác nhận; đọc lại được từ GitHub | Tracking + Translation (phía app) | có | M | 228, 229 |
| 231 ✅ | Dọn bộ đệm bản dịch cũ, theo cùng công tắc của 230 | Translation (phía app) | – | S | 230 |
| 232 | Nút Góp ý, Góp ý của tôi, trang Góp ý của admin | tin nhắn và góp ý (mới) | có | M | 223 |

## Đường cắt nếu cần ra MVP sớm hơn

| Có thể dời sau MVP | Lý do giữ được |
|---|---|
| 012 Thêm thuật ngữ từ màn đọc | Vẫn sửa glossary được qua 015 |
| 016 Xoá project | Có thể unlisten project thay thế |
| 019 Listen từng issue | Listen theo project và tạm dừng toàn cục đã đủ để "tắt khi không muốn nghe" |

Không nên cắt: 011 "Dịch ngay" (thiếu nó thì issue cũ không bao giờ có bản dịch), 009 trang tình trạng (app chạy nền mà lỗi im lặng thì người dùng không biết).

## Cách dùng với workflow

- Làm một story: `/feature <số story>`, ví dụ `/feature 005b`. Orchestrator lấy mô tả ở bảng trên làm user story đầu vào, `analyst` mở rộng thành spec `docs/features/005b-…/spec.md`.
- Xong story thì đánh dấu ở đây (thêm ✅ vào cột #). Story mới phát sinh thì thêm vào mốc phù hợp với số tiếp theo.
- Epic hay tool mới cần nhiều story: `/roadmap <ý tưởng>` tạo lộ trình rồi thêm story vào đây sau khi user duyệt. Sau mỗi mốc: `/roadmap replan` để đối chiếu roadmap với tiến độ thật.
