# 022 — Khởi động khi chưa có project + màn onboarding tối thiểu

- Trạng thái: approved
- Context: hạ tầng khởi động (`app-config`, `startup`, `composition-root`, `lifecycle`); Tracking (port mới `ConfiguredProject`, poller nằm im, dòng `[poll] IDLE no_project`); Operations (`statusProblems` bỏ qua vấn đề poll khi chưa có project); read model `OnboardingQuery` + `StatusQuery` (ADR-0013); web `tools/translator/features/onboarding` + guard trên route `/`
- Cần UI: có

> **Nguồn:** dòng 022 của `docs/product/roadmap.md` (M4, user đề xuất 2026-12-01, chuẩn bị cho onboarding): "App khởi động được khi chưa có project: `pnpm start` không còn `[startup] FAIL` vì thiếu `project` trong `config.json`; server lên, poller nằm im, `/` chuyển sang màn onboarding. Làm trước 013". Cỡ S, phụ thuộc 005c (xong).
>
> **Uỷ quyền:** user uỷ quyền cho orchestrator tự quyết các cổng duyệt trong lượt này; analyst tự chốt câu hỏi mở theo phương án nhỏ nhất hợp lý (mục "Quyết định đã chốt").

## User story
Là người dùng mới cài app (hoặc vừa bỏ project khỏi cấu hình), tôi muốn `pnpm start` vẫn chạy được khi `config.json` chưa có `project`, và khi mở `localhost` thì thấy một màn giải thích "chưa có project" kèm cách thêm, để không phải đọc dòng `[startup] FAIL` mới biết thiếu gì, và để 013 có sẵn chỗ đặt wizard thêm project.

## Phản biện story (analyst)
Đã kiểm trong code (2026-12-02):

1. **Chỗ gây FAIL hiện nay.** `loadAppConfig` (`shared/infrastructure/app-config.ts`) dùng schema zod với `project` bắt buộc → thiếu `project` ra `config_invalid field=project` → `startup()` trả `[startup] FAIL config_invalid field=project`, exit 2. `AppConfig.project` là kiểu bắt buộc; người dùng duy nhất là `toPollProjectConfig` trong `composition-root.ts` (dựng `PollCycle`). Phạm vi đổi nhỏ: schema + kiểu + nhánh thật của `buildDeps`.
2. **"Poller nằm im" cần định nghĩa rõ.** Nhánh thật hiện luôn dựng `PollCycle` (bắt buộc có project) + `PollScheduler`; `lifecycle.onListening` gọi `scheduler.start()`. Khi không có project: không dựng `PollCycle`, không gọi `GitHubGateway.scanProject`, không ghi `PollRecord`. Vẫn chạy: worker dịch (job còn sót từ trước, "Dịch ngay" trên issue đã có), bộ gửi toast, kiểm môi trường lúc khởi động (`checkAccess` không cần project, 009). Người vận hành cần **một dòng** để biết vì sao không có `[poll]` → `[poll] IDLE no_project` in một lần (Quyết định 3).
3. **Trang tình trạng sẽ báo sai nếu không xử lý.** `PollRecord` bền qua restart (`setting` khoá `tracking.lastPoll`). Người dùng bỏ `project` khỏi cấu hình → bản ghi chu kỳ cuối còn đó → sau `3 × pollIntervalMin` phút `pollOverdue` = true → huy hiệu `nav-status-alert` sáng mãi; nếu chu kỳ cuối là FAIL thì `poll_failed` sáng mãi. Cả hai là cảnh báo giả. Cần cờ "chưa có project" đi vào `statusProblems` và khối Poll của `/status` (009 phản biện 14 đã hẹn: "022 thêm 'Chưa có project'").
4. **Chế độ fake không có khái niệm "chưa có project".** `FAKE_POLL_PROJECT` cố định trong `composition-root.ts`. Để e2e khoá được màn onboarding cần một năng lực harness mới đổi được lúc chạy (luật dự án: harness trước). Nhánh thật đọc cấu hình một lần lúc khởi động, nên giá trị cố định suốt đời process; fake cho đổi để e2e không phải khởi động lại server. Đề xuất port `ConfiguredProject` (Tracking) với adapter tĩnh (thật) và adapter đổi được (fake); 013 thay adapter tĩnh bằng adapter đọc DB mà không đổi người dùng port.
5. **Web cần biết "chưa có project" qua API nào.** Bảng `tracked_project` **không** dùng được làm nguồn: `PollCycle.ensureProject` chỉ tạo hàng ở chu kỳ đầu, nên app có project mà chưa poll lần nào vẫn có bảng rỗng, và ngược lại bỏ project khỏi cấu hình thì hàng cũ vẫn còn. Nguồn đúng là cấu hình (qua port ở điểm 4). Đề xuất read model mới `OnboardingQuery`, `GET /api/onboarding` (`access: "read"`), trả `{ hasProject, configFile }`. 013 mở rộng cùng endpoint (bước wizard) thay vì thêm endpoint song song.
6. **Ranh giới với 013 và 021.** 013 là wizard (kiểm `gh`/`claude`, dán URL, chọn Status, lưu project). 021 là hướng dẫn cài đặt lần đầu. 022 **chỉ** làm màn tĩnh: nói chưa có project, chỉ đường dẫn `config.json`, mẫu khối `project`, bảo khởi động lại, link sang `/status` để kiểm `gh`/Claude. Không form, không ghi file, không kiểm project. Màn này sẽ bị wizard 013 thay; URL `/onboarding` và guard trên `/` giữ lại cho 013.
7. **Thiếu cả file `config.json` thì sao?** Story nói "thiếu `project` trong `config.json`", không nói thiếu file. Cho phép thiếu file sẽ đổi AC của 005c (`config_missing` + dòng `config=<đường dẫn>`, chính dòng này đang chỉ người dùng tới chỗ cần tạo file). Giữ nguyên trong 022 (Quyết định 2); 013 quyết khi project chuyển vào DB.
8. **Dữ liệu cũ khi bỏ project.** Nếu DB còn issue từ project trước, `/` vẫn chuyển sang onboarding (story yêu cầu) nhưng `/issues/:id` (link từ toast cũ), `/queue`, `/status`, chuông vẫn dùng bình thường. Xoá dữ liệu project là 016, không làm ở đây.
9. **Cache phía web.** Cấu hình chỉ đổi khi khởi động lại app, nhưng tab trình duyệt có thể mở suốt lúc restart. Nếu guard dùng giá trị cache mãi, người dùng thêm project + restart rồi bấm "Inbox" vẫn bị đẩy về onboarding. Guard phải hỏi lại server mỗi lần vào `/` (localhost, rẻ) (Quyết định 6).
10. **Không trùng story khác, cỡ S giữ được.** Backend: một trường optional, một port + 2 adapter nhỏ, một read model, một hàm dòng log, một nhánh trong `buildDeps`, một cờ trong `statusProblems`. Web: một feature trang tĩnh, một guard, một trạng thái mới của khối Poll. Harness: một endpoint.

## Quyết định đã chốt (analyst, theo uỷ quyền)
1. **Chỉ thiếu khoá `project` mới là "chưa có project".** `project` vắng mặt (undefined) → `AppConfig.project = null`. Có khoá `project` nhưng sai (kể cả `null`, chuỗi, mảng, `{}`, field con sai) → `config_invalid field=<…>` như 005c. Lý do: story yêu cầu "sai định dạng vẫn FAIL"; `null` viết tay thường là nhầm, báo lỗi rõ hơn đoán ý.
2. **Thiếu file `config.json` vẫn `[startup] FAIL config_missing`** (giữ 005c). Người dùng tạo file `{}` là chạy được. Lý do: phạm vi literal của story, giữ dòng chỉ đường dẫn file; 013 xem lại khi project chuyển vào DB.
3. **Dòng log:** sau khi server lên, nếu không có project thì in đúng **một** dòng `[poll] IDLE no_project` (cùng chỗ thường là chu kỳ poll đầu), không có dòng `[poll]` nào khác suốt đời process. Không đổi dòng `listening on …`, không thêm dòng `[startup]` (dòng `[startup]` hiện chỉ dùng cho FAIL). Dòng đi qua `log` chung nên có cả trong `<dataDir>/logs/app.log`. Hàm dựng dòng đặt trong `contexts/tracking/application/poll-line.ts` (`formatPollIdleLine`), có test.
4. **Poller nằm im = không có `PollCycle`/`PollScheduler` thật.** Nhánh thật dựng một scheduler "nằm im" (`IdlePollScheduler`, Tracking application: `start()` in dòng ở Quyết định 3 một lần, `stop()` không làm gì) để `lifecycle` không cần nhánh riêng; `Deps.pollCycle` = `undefined`. Worker dịch, bộ gửi toast, kiểm môi trường khởi động vẫn chạy như cũ.
5. **Nguồn "có project" là port `ConfiguredProject`** (Tracking, `contexts/tracking/application/configured-project.port.ts`): `get(): PollProjectConfig | null`, đồng bộ, không I/O. Thật: `StaticConfiguredProject` (từ `AppConfig.project`, cố định). Fake: `SwitchableConfiguredProject` trong `test-harness/` (mặc định `FAKE_POLL_PROJECT`, `/reset` khôi phục). 022 chỉ có tối đa một project; 013 đổi thành danh sách/DB.
6. **API + guard web:** `GET /api/onboarding` → `{ hasProject: boolean, configFile: string | null }` (`tool: "translator"`, `access: "read"`, read model `queries/onboarding.ts`). `configFile` = `<dataDir>/config.json` tuyệt đối (nhánh thật; hiện được vì chỉ chạy `127.0.0.1`, cùng lý do 009 hiện đường dẫn file log/cấu hình Claude), fake = `/fake/data/config.json`, `null` khi không biết. Web: route `/` có `beforeLoad` gọi `queryClient.fetchQuery` với `staleTime: 0` (hỏi lại mỗi lần vào `/`); `hasProject = false` → `redirect` sang **`/onboarding`** (replace). Route `/onboarding` có guard ngược: `hasProject = true` → `redirect` về `/`. Lỗi gọi API ở guard của `/` → **không chuyển**, hiện Inbox như cũ (fail open: Inbox tự báo lỗi của nó; không để lỗi phụ chặn trang chính). Không tự chuyển khi đang đứng ở `/onboarding` (không polling) — người dùng bấm "Inbox" hoặc tải lại.
7. **Các trang khác không bị chặn** khi chưa có project: `/issues/:id`, `/queue`, `/status`, chuông, sidebar giữ nguyên. Ô "Mở issue bằng URL" (011) chỉ nằm trên Inbox nên không hiện trên onboarding (issue chưa lưu thì `issue_not_on_board`, vô ích khi không có board).
8. **Trang `/status` khi chưa có project:** `StatusView.poll` thêm `configured: boolean`; `configured = false` → `overdue = false`; `statusProblems` thêm input `pollConfigured` và không trả `poll_failed` / `poll_overdue` khi `false`. Khối Poll (`status-poll`) ở trạng thái mới `data-state="idle"`, hiện câu "chưa có project" + link về `/` (sẽ chuyển sang onboarding), **không** hiện các mục chu kỳ cuối/thành công cuối/cảnh báo trễ/lỗi (bản ghi cũ của project trước không còn ý nghĩa). Khối `gh`, Claude CLI, hàng đợi, lần gọi Claude cuối không đổi.
9. **Harness `/__test__/poll` khi chưa có project** trả `409 { error: "no_project" }`, không chạy `PollCycle`, không ghi `PollRecord` (mô phỏng "poller nằm im"; nhánh thật không có scheduler chạy chu kỳ).
10. **Không ADR mới.** Quyết định đảo ngược được, nằm trong khuôn ADR-0013 (read model), ADR-0017 (route + guard), ADR-0019 (statusProblems). Port `ConfiguredProject` ghi vào `docs/domain/bounded-contexts/tracking.md`.

## Acceptance criteria
Dữ liệu chung cho e2e: sau `reset`, project của fake được cấu hình (`fake/org/1`) như trước 022; `harness.setProjectConfigured(false)` mô phỏng `config.json` không có `project`. Đồng hồ và trình duyệt như 009 (`2026-12-01T03:00:00Z`, `Asia/Ho_Chi_Minh`). Copy trong AC là **tạm**, chốt ở mục UI sau bước design; `data-testid` là hợp đồng (designer có thể đổi tên trước khi khoá).

```gherkin
Scenario: AC-1 Cấu hình không có project là hợp lệ
  Given <dataDir>/config.json là {} hoặc { "pollIntervalMin": 2 } hoặc chỉ có translationQueue
  When loadAppConfig đọc file
  Then kết quả ok với project = null
  And pollIntervalMin, claudeCliConfig, translationQueue nhận giá trị như 005c/006c (mặc định khi thiếu)

Scenario: AC-2 Có project nhưng sai vẫn là lỗi; thiếu file vẫn là lỗi
  Given config.json có "project": null, hoặc "project": "x", hoặc "project": [], hoặc "project": {}, hoặc project.number = "12"
  When loadAppConfig đọc file
  Then lỗi config_invalid với field lần lượt project, project, project, project.owner, project.number
  And không có file config.json → lỗi config_missing kèm đường dẫn (không đổi so với 005c)
  And JSON hỏng → config_invalid field=(root) (không đổi)

Scenario: AC-3 pnpm start không FAIL khi thiếu project
  Given GH_HOST đã đặt, config.json là {}
  When startup() chạy rồi wireMain lắp nhánh thật
  Then startup trả ok (đã giữ khoá một instance, đã mở app.db), không có dòng "[startup] FAIL"
  And wireMain trả ok, Deps.pollCycle là undefined, Deps.scheduler có mặt

Scenario: AC-4 Poller nằm im và in đúng một dòng IDLE
  Given nhánh thật với config không có project (gh, notifier, hẹn giờ tiêm vào)
  When lifecycle.onListening() chạy
  Then worker dịch recover + start, bộ gửi toast start, kiểm môi trường chạy một lần như 006c/007/009
  And log nhận đúng một dòng "[poll] IDLE no_project"
  And không có lời gọi GitHubGateway.scanProject / fetchIssueDetails nào, không có PollRecord nào được ghi, không có dòng "[poll]" nào khác kể cả khi hẹn giờ chạy hết
  And shutdown() vẫn tắt đúng thứ tự (scheduler.stop không lỗi), exit 0
  And với config có project, hành vi như cũ (không có dòng IDLE)

Scenario: AC-5 Dòng IDLE có hàm dựng riêng
  When formatPollIdleLine() được gọi
  Then trả đúng "[poll] IDLE no_project" (không owner, số project, hostname)

Scenario: AC-6 statusProblems không báo poll khi chưa có project
  Given pollConfigured = false
  And chu kỳ cuối FAIL, hoặc pollOverdue = true
  When statusProblems(input) chạy
  Then danh sách không chứa poll_failed và poll_overdue
  And github / claude_cli / engine_failed vẫn tính như 009
  And pollConfigured = true thì kết quả như 009 (AC-24 của 009 không đổi)

Scenario: AC-7 API onboarding
  Given app fake
  When GET /api/onboarding
  Then 200 { hasProject: true, configFile: "/fake/data/config.json" }
  And sau POST /__test__/project { configured: false } thì { hasProject: false, configFile: "/fake/data/config.json" }
  And route có trong bảng createApiRouter với { tool: "translator", access: "read" }
  And nhánh thật trả configFile = đường dẫn tuyệt đối <dataDir>/config.json, hasProject theo AppConfig.project

Scenario: AC-8 Harness: chu kỳ poll không chạy khi chưa có project
  Given POST /__test__/project { configured: false }
  When POST /__test__/poll
  Then 409 { error: "no_project" }, không có PollRecord mới, không gọi FakeGitHub
  And POST /__test__/reset → project được cấu hình lại, /__test__/poll chạy BASELINE như trước
  And body sai dạng của /__test__/project → 400

Scenario: AC-9 Chưa có project: "/" chuyển sang màn onboarding
  Given harness.setProjectConfigured(false)
  When tôi mở "/"
  Then URL là "/onboarding"
  And thấy trang onboarding ("onboarding-page") có tiêu đề h1 "Chưa có project nào"
  And thấy đường dẫn file cấu hình "/fake/data/config.json" ("onboarding-config-path")
  And thấy mẫu khối project có các khoá "owner", "ownerType", "number" ("onboarding-config-sample")
  And thấy hướng dẫn khởi động lại app
  And không thấy ô mở issue bằng URL của Inbox và không thấy "inbox-empty"
  And mục "Inbox" trên sidebar ("nav-inbox") có aria-current="page"

Scenario: AC-10 Đã có project: Inbox như cũ, "/onboarding" quay về "/"
  Given project được cấu hình (mặc định sau reset)
  When tôi mở "/"
  Then URL vẫn là "/" và thấy Inbox (ô mở issue bằng URL, "inbox-empty" khi chưa có issue)
  When tôi mở "/onboarding"
  Then URL là "/" và thấy Inbox

Scenario: AC-11 Thêm project rồi bấm Inbox thì vào được Inbox (guard hỏi lại server)
  Given harness.setProjectConfigured(false) và tôi đang ở "/onboarding"
  When project được cấu hình lại (harness.setProjectConfigured(true)) mà không tải lại trang
  And tôi bấm "nav-inbox"
  Then URL là "/" và thấy Inbox

Scenario: AC-12 Lỗi đọc trạng thái onboarding không chặn Inbox
  Given harness.setProjectConfigured(false)
  And request GET /api/onboarding bị chặn (abort)
  When tôi mở "/"
  Then URL vẫn là "/" và thấy Inbox (không chuyển sang onboarding, không trang trắng)

Scenario: AC-13 Màn onboarding dẫn tới trang tình trạng
  Given harness.setProjectConfigured(false) và tôi ở "/onboarding"
  When tôi bấm link "onboarding-status-link"
  Then URL là "/status" và thấy trang tình trạng (không bị chuyển về onboarding)

Scenario: AC-14 Trang tình trạng khi chưa có project: không cảnh báo poll giả
  Given project được cấu hình, seedIssues([]) → runPoll() (BASELINE), rồi failGitHub(1, "network") → runPoll() (FAIL)
  And harness.setProjectConfigured(false)
  And đồng hồ (server + trình duyệt) tiến thêm 1 ngày
  When tôi mở "/status"
  Then khối "status-poll" có data-state="idle" và hiện "status-poll-idle" (câu "chưa có project")
  And không có "status-poll-overdue", "status-poll-message", "status-poll-result"
  And không có "nav-status-alert" trên sidebar (gh và Claude chưa kiểm, không lần gọi Claude nào)
  When tôi bấm "Kiểm lại" ("status-recheck")
  Then khối "status-github" có data-state="ok" (kiểm gh không cần project)

Scenario: AC-15 Các trang khác vẫn mở được khi chưa có project
  Given project được cấu hình, issue mới A đã poll (BASELINE → seed A → OK) và đã dịch (runTranslation)
  And harness.setProjectConfigured(false)
  When tôi mở "/issues/<id của A>"
  Then thấy trang issue A với title tiếng Việt (không chuyển sang onboarding)
  When tôi mở "/queue"
  Then thấy trang hàng đợi (không chuyển sang onboarding)
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/shared/infrastructure/app-config.test.ts` |
| AC-2 | unit | `apps/app/src/shared/infrastructure/app-config.test.ts` |
| AC-3 | unit | `apps/app/src/startup.test.ts`, `apps/app/src/main-wiring.test.ts` |
| AC-4 | unit | `apps/app/src/composition-root.test.ts`, `apps/app/src/lifecycle.test.ts` (hoặc test của `IdlePollScheduler`) |
| AC-5 | unit | `apps/app/src/contexts/tracking/application/poll-line.test.ts` |
| AC-6 | unit | `apps/app/src/contexts/operations/domain/status-problems.test.ts` |
| AC-7 | unit | `apps/app/src/server/app.test.ts`, `apps/app/src/server/api-route.test.ts` (bảng route), `apps/app/src/queries/onboarding.test.ts` |
| AC-8 | unit | `apps/app/src/test-harness/routes.test.ts` |
| AC-9 | e2e | `e2e/specs/022-start-without-project.spec.ts` |
| AC-10 | e2e | `e2e/specs/022-start-without-project.spec.ts` |
| AC-11 | e2e | `e2e/specs/022-start-without-project.spec.ts` |
| AC-12 | e2e | `e2e/specs/022-start-without-project.spec.ts` |
| AC-13 | e2e | `e2e/specs/022-start-without-project.spec.ts` |
| AC-14 | e2e | `e2e/specs/022-start-without-project.spec.ts` |
| AC-15 | e2e | `e2e/specs/022-start-without-project.spec.ts` |

Ghi chú khoá: e2e đã khoá của 008/009/006b/011 mở `/` sau `reset` (project mặc định có) nên không đổi hành vi; guard thêm một request `GET /api/onboarding` không trùng pattern `page.route` nào đang dùng (`**/api/issues/**`, `/api/unread`, `/api/status`). Cần chạy lại toàn bộ e2e để xác nhận, **không** re-lock spec cũ.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`): "Project đã cấu hình" `ConfiguredProject` (port Tracking); "Chưa có project" (`AppConfig.project = null`, `hasProject = false`); "Poller nằm im" `IdlePollScheduler` / dòng `[poll] IDLE no_project`; "Màn onboarding" (`/onboarding`, `OnboardingQuery`, `GET /api/onboarding`). Sửa dòng `AppConfig`: `project` tuỳ chọn từ 022.
- Aggregate / invariant / event thay đổi: không aggregate/event mới. Invariant Tracking mới: không có project đã cấu hình → không chu kỳ poll nào chạy, không `PollRecord` nào được ghi. Operations: `statusProblems` không báo vấn đề poll khi chưa có project.
- Port mới hoặc đổi: `ConfiguredProject` (Tracking application, `get(): PollProjectConfig | null`, đồng bộ, không I/O, giá trị cố định suốt đời process ở nhánh thật). Không đổi `GitHubGateway`/`Notifier`/`Clock`. `StatusProblemsInput` thêm `pollConfigured: boolean`.
- ADR cần viết: không (Quyết định 10).

## UI (nếu có)
_Chờ bước design (GATE 2)._ Yêu cầu tối thiểu từ phân tích (designer chốt copy, bố cục, testid cuối cùng):

- **Trang `/onboarding`** (feature `tools/translator/features/onboarding`, bọc `PageLayout`, trong shell có sidebar + chuông): h1 (tạm) "Chưa có project nào"; một câu giải thích app đang chạy nhưng chưa theo dõi project nên chưa quét board / chưa dịch issue mới; các bước thêm tạm thời: (1) mở file cấu hình `configFile` (ẩn dòng này khi `null`), (2) thêm khối `project` theo mẫu tĩnh (owner, ownerType, number, statusField, closedStatuses; giá trị là chỗ trống, không phải dữ liệu thật), (3) tắt app rồi chạy lại `pnpm start`; link "Kiểm tra `gh` và Claude CLI" → `/status`. Ghi chú 013 sẽ thay bằng màn thêm project. Không form, không nút ghi.
- testid đề xuất: `onboarding-page`, `onboarding-config-path`, `onboarding-config-sample`, `onboarding-restart-hint`, `onboarding-status-link`.
- Trạng thái: chỉ hiện sau khi guard đã có `hasProject = false`; nếu chính trang gọi lại API lỗi (vd. mở thẳng `/onboarding` mà API lỗi) thì vẫn hiện nội dung tĩnh, ẩn đường dẫn (không chặn bằng trang lỗi).
- **Khối Poll của `/status`** trạng thái mới `data-state="idle"`: câu (tạm) "Chưa có project nên app không poll board." + link về `/`; testid `status-poll-idle`; không hiện `status-poll-result`, `status-poll-last-at`, `status-poll-last-success`, `status-poll-overdue`, `status-poll-message`, `status-poll-empty`; huy hiệu khối (nếu có) là trung tính, không phải cảnh báo.
- Sidebar: mục "Inbox" sáng (`activeOn` thêm `/onboarding`).

## Ngoài phạm vi
- Wizard thêm project, kiểm quyền project, ghi `config.json`/DB từ UI (013). Nhiều project (013).
- Cho phép thiếu cả file `config.json` (Quyết định 2; xem lại ở 013).
- Tự chuyển màn onboarding → Inbox khi project xuất hiện mà không có thao tác (không polling `/api/onboarding`).
- Xoá dữ liệu của project đã bỏ khỏi cấu hình (016). Ẩn issue cũ trên `/issues/:id`, `/queue`, chuông.
- Hướng dẫn cài đặt `gh`/Claude CLI lần đầu (021).
- Đổi chế độ fake để mặc định không có project (giữ mặc định có project để mọi e2e đã khoá không đổi).

## Câu hỏi mở
Đã chốt hết theo uỷ quyền (mục "Quyết định đã chốt"). Ghi lại để user xem lại nếu muốn:
- [x] Thiếu file `config.json` có được chạy không? → Không, giữ `config_missing` (Quyết định 2).
- [x] `"project": null` có tính là "chưa có project"? → Không, là `config_invalid field=project` (Quyết định 1).
- [x] Dòng log? → `[poll] IDLE no_project` một lần sau khi server lên (Quyết định 3).
- [x] URL màn onboarding? → `/onboarding`, `/` redirect bằng `beforeLoad` (Quyết định 6); 013 dùng lại URL này cho wizard (bước trên search params).
- [x] API? → `GET /api/onboarding` `{ hasProject, configFile }` (Quyết định 6).
- [x] `/status`, `/issues/:id`, `/queue` khi chưa có project? → không chặn; `/status` khối Poll `idle`, không báo poll lỗi/trễ (Quyết định 7, 8).

## Kế hoạch implement
(Mỗi bước một commit, TDD.)
1. **Cấu hình:** `AppConfig.project` → `… | null`; schema `project` `.optional()` (vắng → `null`, `null`/sai → `config_invalid` như cũ). Test AC-1, AC-2. Sửa chỗ dùng (`toPollProjectConfig`) cho typecheck. Kiểm `startup.test.ts` cho AC-3 phần startup.
2. **Tracking application:** port `configured-project.port.ts` (`ConfiguredProject`); `formatPollIdleLine()` trong `poll-line.ts` (AC-5); `IdlePollScheduler` (`start()` in một lần, `start()` lần hai không in lại, `stop()` không lỗi) + test. Adapter thật `StaticConfiguredProject` (`contexts/tracking/infrastructure/`).
3. **Operations domain:** `StatusProblemsInput.pollConfigured`; `statusProblems` bỏ `poll_failed`/`poll_overdue` khi `false` (AC-6). `StatusQuery` nhận `ConfiguredProject`: `poll.configured`, `overdue = false` khi chưa có project, truyền `pollConfigured`; test `queries/status.test.ts` (bản ghi FAIL/trễ cũ + chưa có project → `problems` rỗng phần poll, `summary()` cũng vậy).
4. **Read model onboarding:** `queries/onboarding.ts` (`OnboardingQuery.get()` → `{ hasProject, configFile }`) + test; thêm vào `Queries`.
5. **Harness:** `SwitchableConfiguredProject` trong `test-harness/` (mặc định `FAKE_POLL_PROJECT`); `POST /__test__/project { configured: boolean }` (sai dạng → 400); `/reset` khôi phục; `/__test__/poll` trả 409 `no_project` khi chưa có project (AC-8). Fixture `Harness.setProjectConfigured(configured)` trong `e2e/support/harness.ts`; cập nhật bảng trong `docs/architecture/testing-harness.md`.
6. **Composition root + wiring:** `RealWiring.configFile?`; `wireMain` truyền `path.join(dataDir, CONFIG_FILE_NAME)`. Nhánh thật: `config.project === null` → không dựng `PollCycle`/`PollRecorder`/`PollScheduler`, `scheduler = new IdlePollScheduler({ log })`, `pollCycle` undefined; `Deps.scheduler` đổi kiểu sang interface `{ start(); stop() }` nếu cần. Nhánh fake: `PollCycle` vẫn với `FAKE_POLL_PROJECT`, `ConfiguredProject` đổi được cho query + harness. Test AC-3 (wireMain), AC-4 (composition-root + lifecycle: một dòng IDLE, không `scanProject`, không `PollRecord`, tắt sạch).
7. **HTTP:** `GET /api/onboarding` qua `createApiRouter` `{ tool: "translator", access: "read" }`; cập nhật bảng route trong `api-route.test.ts`; test `app.test.ts` (AC-7).
8. **Web:** feature `tools/translator/features/onboarding` (`api.ts` DTO + query key `["translator", "onboarding"]`, `OnboardingPage`, copy theo mục UI); route `/onboarding` + `beforeLoad` hai chiều (`fetchQuery` `staleTime: 0`, lỗi ở `/` → không redirect); `nav-inbox.activeOn` thêm `/onboarding`; `router.test.ts` khoá URL mới. Khối Poll `/status`: DTO `poll.configured`, `pollState` trả `idle` (hàm thuần trong `status-labels.ts` + test), render `status-poll-idle`.
9. **Docs:** `CLAUDE.md` (câu trạng thái + `pnpm start` không còn cần `project`), `docs/spikes/diagnose.md` mục "Kiểm poller" (config `{}` → `[poll] IDLE no_project`, thêm một bước kiểm trên máy thật: chạy với `{}` thấy dòng IDLE, `/` hiện onboarding), roadmap đánh dấu 022.

## Cần kiểm chứng
- TanStack Router: `throw redirect()` trong `beforeLoad` của route `/` và gọi `context.queryClient.fetchQuery` (async) trong `beforeLoad` — đúng API của phiên bản đang dùng (`apps/app/web/package.json`); kiểm bằng `router.test.ts` / e2e AC-9…AC-11. Lỗi trong `beforeLoad` phải được bắt để fail open (AC-12), không rơi vào `errorComponent`.
- Trên máy Windows thật: `pnpm start` với `config.json` = `{}` in `listening on …` rồi `[poll] IDLE no_project`, không `[startup] FAIL`; dòng IDLE có trong `app.log`. Bước này thêm vào bảng kiểm `docs/spikes/diagnose.md`, user chạy khi vận hành (không chặn merge, giống 009).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-02 | Analyst viết spec draft: 15 AC (8 unit, 7 e2e), Cần UI: có. Tự chốt 10 quyết định theo uỷ quyền (thiếu khoá `project` mới là "chưa có project", thiếu file vẫn FAIL, `[poll] IDLE no_project`, port `ConfiguredProject`, `GET /api/onboarding`, `/onboarding` + guard `beforeLoad` fail open, `/status` khối Poll `idle` + `statusProblems.pollConfigured`, harness `POST /__test__/project`). Cập nhật `ubiquitous-language.md`, `bounded-contexts/tracking.md`, `bounded-contexts/operations.md`. Không ADR |
| GATE 1 | 2026-12-02 | Orchestrator duyệt theo uỷ quyền của user (tự quyết các cổng, chỉ báo khi có PR). Chọn 022 trước 010 vì 010 cần 013/014 mới có ý nghĩa |
