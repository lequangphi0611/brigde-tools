# Test harness

Mục tiêu: Claude implement được mà **không cần** GitHub thật, `claude -p` thật hay Windows — và không thể vô tình đổi hành vi người dùng.

## Ba tầng

| Tầng | Công cụ | Phạm vi | Ai viết |
|---|---|---|---|
| Unit | Vitest, `*.test.ts` cạnh code | domain + application, dùng fake port | `implementer` (TDD) |
| Adapter | Vitest, cạnh adapter | Adapter thật với hệ ngoài **giả ở mức process**: Claude CLI → `fake-claude-cli.mjs` (mode ok/slow/hang/garbage/fail/wrapped, ghi lại argv/stdin/cwd). `gh` → `fake-gh.mjs` (`tools/translator/contexts/tracking/infrastructure/gh-cli/testing/`; fixture JSON qua `FAKE_GH_FIXTURE`, mode qua `FAKE_GH_MODE`: ok/partial/auth/scope/project-null/not-resolved/unsupported/network/hang/fail/garbage/bad-shape/huge, ghi argv/stdin/env vào `FAKE_GH_RECORD`; `operationName`: ScanProject/DescribeProject (013b: cùng fixture; project khác `fixture.project` → `projectV2: null`)/IssueDetails/IssueComments/IssueByNumber, 011: repo lạ → `repository: null` + `NOT_FOUND`, số lạ → `issue: null` + `NOT_FOUND`, exit 1). Port `GitHubGateway` có contract test chung `apps/app/src/tools/translator/shared/ports/testing/github-gateway.contract.ts` chạy cho cả `FakeGitHub` và `GhCliGateway` + fake gh; fixture board dùng chung ở `apps/app/src/tools/translator/test-harness/github-fixture.ts` | `implementer` |
| E2E | Playwright, `e2e/specs` | Hành vi người dùng qua UI + toast | `e2e-writer`, **khoá** sau khi user duyệt |

## Chạy app ở chế độ fake

`APP_ADAPTERS=fake` → `composition-root.ts` lắp `FakeGitHub`, `FakeTranslator` (`"[vi] " + text`), `RecordingNotifier`, `ControllableClock`, `PollCycle` (với `InProcessEventBus`, `SqliteTrackingRepository`), handler `EnqueueOnContentChanged` (đăng ký cho `ContentChanged`), `TranslationWorker` (không tự chạy, 006), `RecordToastOnTranslationReady` + `ToastDispatcher` (không `start()`, chỉ `drain()`, 007) và mount `/__test__/*`:

| Endpoint | Tác dụng |
|---|---|
| `POST /__test__/reset` | Xoá state: issue giả, toast, đồng hồ, lỗi dịch đã nạp, kết quả kiểm môi trường + kết quả Claude CLI đã đặt (009), lần dịch đang giữ (thả rồi tắt hold, rồi chờ job đang chạy xong — `TranslationWorker.settle()`, 027 — để job cũ không nhận job của test sau), và mọi hàng của mọi bảng SQLite (giữ schema và `user_version`; gồm `invite_link`, 058) |
| `POST /__test__/github/issues` | Nạp issue giả (`GitHubIssueSnapshot`; `comments` tuỳ chọn, mặc định `[]`) thành board không có trường Status (`FakeGitHub.seedIssues`). Mỗi issue nhận thêm `state?: "OPEN" | "CLOSED"` (mặc định OPEN, 008) và `status?: string` (chỉ có nghĩa khi fixture có trường Status; hiện `seedIssues` không dựng trường này nên scan vẫn trả `status: null`) và `onBoard?: false` (011: issue tồn tại trên GitHub nhưng không nằm trên board, vào `extraIssues` của fixture; `fetchIssueByNumber` và `fetchIssueDetails` vẫn thấy, `scanProject` không; mặc định trên board) |
| `POST /__test__/clock` | Đặt giờ hiện tại (sau `reset` đồng hồ về `2026-12-01T03:00:00Z`, 009) |
| `POST /__test__/poll` | Chạy **một vòng poll** (013a, `PollRound`): tuần tự mọi project đang theo dõi (bảng `tracked_project`, theo `seq`), mỗi project một `PollCycle`, trên `FakeGitHub` và bảng Tracking thật; trả `{ status, stats?, cause?, warn?, ms?, projects: [{ seq, projectId, finishedAt, report }] }`: các trường ngoài `projects` là `PollReport` của project nặng nhất (FAIL > PARTIAL > BASELINE > OK, cùng mức lấy `seq` nhỏ nhất), với một project thì đúng bằng `PollReport` của nó. Không có vòng nào tự chạy. Vòng đầu của một project sau khi được thêm là `BASELINE`. Không có project (`POST /__test__/project { configured: false }` hoặc `projects: []`) thì `409 { error: "no_project" }` (022). `Harness.runPoll()`; dùng: `seedIssues` → `runPoll()` (lấy mốc) → `seedIssues` thêm → `runPoll()` (phát hiện) |
| `POST /__test__/projects` | (013a) Body `{ projects: [{ owner, number, ownerType?, statusField?, closedStatuses? }] }` (mặc định `org`, `Status`, `[]`; sai dạng → 400): đồng bộ danh sách project như khi khởi động bằng đúng `SyncConfiguredProjects` (thêm, cập nhật `CloseRule`, bỏ, theo dõi lại), trả `{ ok, active, added, updated, removed }`. Sau `/reset` chỉ còn `org:fake/1` (`seq` 1, tên board `Fake Project`). `Harness.setProjects(projects)` |
| `POST /__test__/github/board` | (013a) Body `{ project: { owner, number, ownerType? }, title, issues: [...], statusOptions?: string[] }` (issue cùng dạng `/github/issues`; sai dạng → 400): nạp board riêng của project (`FakeGitHub.seedBoard`); `statusOptions` dựng trường Status (single select), bỏ qua thì giữ trường đã nạp trước của project đó. Project `fake/org/1` ghi vào cùng board với `/github/issues`; project `fake/N` chưa nạp là board rỗng. `fetchIssueDetails` / `fetchIssueByNumber` thấy issue của mọi board (cùng `nodeId` = cùng issue). `Harness.seedBoard(board)` |
| `POST /__test__/project` | Body `{ configured: boolean }` (sai dạng → 400): `false` = đồng bộ với danh sách project rỗng (mô phỏng `config.json` không có project, 022), `true` = đồng bộ lại `[org:fake/1]` (013a: qua `SyncConfiguredProjects`; bỏ project không xoá dữ liệu); mặc định và sau `/reset` có `fake/org/1`. Khi rỗng, `POST /__test__/poll` trả `409 { error: "no_project" }`, không ghi `PollRecord`. `Harness.setProjectConfigured(configured)` (throw nếu route không OK) |
| `POST /__test__/translate` | Chạy hàng đợi dịch (006) bằng `TranslationWorker.drain()`: bơm, chờ, lặp tới khi không còn job chạy được **tại giờ hiện tại**; trả `TranslationReport` `{ ok, retried, failed, skipped, remaining }`. Không có vòng lặp tự chạy và không `recover` tự động. Tất định: job thử lại chỉ chạy lại khi test đặt đồng hồ qua `next_attempt_at` rồi gọi lại. Sau khi worker hết việc, `POST /__test__/translate` còn gọi `ToastDispatcher.drain()` (007): mọi toast `pending` được gửi qua `RecordingNotifier` rồi mới trả lời, nên `GET /__test__/toasts` đọc được ngay; tên project của board giả là `Fake Project` (mặc định `FakeGitHub`), `baseUrl` = `http://localhost:<PORT|4317>`. `Harness.runTranslation()`; dùng: `seedIssues` → `runPoll()` → `seedIssues` thêm → `runPoll()` → `runTranslation()` |
| `POST /__test__/translator/failures` | Body `{ count, reason }` (`reason` là `TranslationFailureReason`): `ScriptedTranslator` ném `TranslationFailure(reason)` cho `count` lần gọi engine kế tiếp (lần trúng cache không tính). `Harness.failTranslations(count, reason)`. `/reset` xoá lỗi đã nạp |
| `POST /__test__/github/failures` | Body `{ count, reason }` (`reason` là `GitHubFailureReason`): `count` lần gọi `GitHubGateway` kế tiếp (bất kỳ method: `scanProject`, `fetchIssueDetails`, `fetchIssueByNumber`) ném `GitHubFailure(reason)` rồi trở lại bình thường (011). `Harness.failGitHub(count, reason)`. `/reset` xoá lỗi đã nạp. Tham số sai → 400 |
| `POST /__test__/claude-cli/probe` | Body là một `ClaudeCliCheck` (`{ status: "ok", version }` \| `{ status: "config_problem", code, field? }` \| `{ status: "not_runnable", reason }`; sai dạng → 400): `ScriptedClaudeCliProbe` trả kết quả đó cho **mọi** lần kiểm Claude CLI kế tiếp (tới khi đặt lại hoặc `/reset`); mặc định `{ status: "ok", version: "0.0.0-fake" }` (009). `Harness.setClaudeCliProbe(result)`. `/reset` còn xoá kết quả kiểm môi trường trong bộ nhớ (`EnvironmentChecks` về `never`) và kết quả đã đặt. Chế độ fake không tự kiểm khi khởi động: e2e bấm "Kiểm lại" (`POST /api/status/checks`). `FakeGitHub.checkAccess()` trả `{ login: "fake-user" }` và chịu `failGitHub` như các method khác. `FakeGitHub.describeProject()` (013b): project tồn tại ⇔ `org:fake/1` hoặc board đã `seedBoard` (khác `scanProject`, vốn trả board rỗng cho `fake/N` chưa nạp); còn lại `project_not_found`; field = `Status` single select của fixture; mẫu từ 100 item đầu; chịu `failGitHub` |
| `POST /__test__/translator/outputs` | (010) Body `{ outputs: Record<string, string> }` (sai dạng → 400): `ScriptedTranslator` trả bản đã nạp cho mục có text nguồn khớp **đúng** khoá, mục khác chuyển cho `FakeTranslator` (`"[vi] " + text`); thay toàn bộ map nạp trước; hold/fail áp như cũ. `Harness.setTranslationOutputs(map)`. `/reset` xoá. Dùng để chứng minh tìm theo tiếng Việt (bản `FakeTranslator` luôn chứa nguyên chữ Nhật) |
| `POST /__test__/build-info` | (020a) Body `{ version, commit }` (`version` không rỗng, `commit` chuỗi không rỗng hoặc `null`) hoặc `null`/body rỗng (về `dev`); sai dạng → 400. Đặt `BuildInfo` hiện ở `build` của `GET /api/status`. `Harness.setBuildInfo(info \| null)`. `/reset` về `dev` (`{ version: "dev", commit: null }`) |
| `POST /__test__/identity/default` | (029) Bảo đảm admin mặc định `fake-user` / `fake-password-123` + phiên token cố định `fake-session-fake-user` (hạn năm 9999) tồn tại, idempotent; trả `{ cookieName, token }`. App fake khởi động đã có sẵn; `/reset` tạo lại. Fixture tự động `defaultSession` trong `e2e/support/harness.ts` gắn cookie này vào mọi test |
| `POST /__test__/identity/clear` | (029) Xoá mọi tài khoản, phiên, quyền (`user_tool_grant`, `user_project_grant`) và link mời (`invite_link`, xoá trước `user_account` vì khoá ngoại; 058) → app `setup_required`. `Harness.clearAccounts()` |
| `POST /__test__/identity/accounts` | (029) Body `{ username, password, role? }` (mặc định `admin`), qua chính sách username/mật khẩu (sai → 400, trùng → 409). `Harness.createAccount()` |
| `POST /__test__/identity/sessions` | (029) Body `{ username }`: tạo phiên mới, trả `{ cookieName, token }`. `Harness.createSession()` |
| `PUT /__test__/identity/access` | (030) Body `{ username, tools: [{ tool, projects? }] }`: gọi chính use case `SetUserAccess` (thay toàn bộ quyền; `tools: []` = thu hồi hết). Sai → `400 { error }` (`tool_not_grantable`, `admin_has_full_access`, `projects_required`, …); không có tài khoản → `404`. `Harness.setAccess()` |
| `POST /__test__/identity/client-address` | (029) Body `{ address: string \| null }`: mọi request `/api/*` kế tiếp coi như đến từ địa chỉ này (`null` = socket thật). `Harness.setClientAddress()`. `/reset` về `null`, xoá đếm đăng nhập sai |
| `POST /__test__/translator/hold` | `ScriptedTranslator` treo mọi lần gọi engine kế tiếp tới `release` (008). `Harness.holdTranslations()` |
| `POST /__test__/translator/release` | Thả mọi lần gọi đang treo và tắt hold. `Harness.releaseTranslations()`. `/reset` cũng thả và tắt hold |
| (006b) `ScriptedTranslator` + `signal` | `translate(request, { signal? })`: lần gọi đang giữ (`hold`) mà `signal` bị abort thì reject ngay (không cần `release`); signal đã abort trước khi gọi thì reject luôn. Nhờ vậy e2e "Dừng" kiểm được hàng biến mất mà không cần `releaseTranslations()`. `TranslationWorker.drain()` giữ tally tới khi trả báo cáo nên `runTranslation()` sau `startTranslation()` + `releaseTranslations()` vẫn đếm job đã xong trước đó. Không có endpoint mới: tạm dừng đi qua UI |
| `POST /__test__/translate/start` | Bơm worker (`TranslationWorker.pump()`) rồi trả ngay, không chờ dịch xong; dùng với `hold` để giữ job ở `running`. Sau đó `releaseTranslations()` → `runTranslation()` để chờ xong. `Harness.startTranslation()` |
| `GET /__test__/toasts` | Toast đã bắn (`RecordingNotifier.sent`; `/reset` xoá cả danh sách này lẫn bảng `toast`) |

Chế độ fake dùng **SQLite thật** ở `:memory:` (ADR-0008, `openAppStorage`) thay vì repository fake: schema và migration chạy như thật, không tạo file nào trong `dataDir`; mỗi lần `buildDeps("fake")` là một DB độc lập.

Spec dùng fixture `harness` trong `e2e/support/harness.ts`, không gọi `/__test__` trực tiếp. Thêm năng lực điều khiển mới của translator → thêm vào cả `apps/app/src/tools/translator/test-harness/routes.ts` (hàm `translatorHarness`; khung chung `/reset`, `/clock`, `/build-info` ở `apps/app/src/test-harness/routes.ts`, URL `/__test__/*` không đổi) và `Harness`. Đồ giả kỹ thuật dùng chung (`ControllableClock`, `RecordingEventBus`, `clearAllTables`) ở `apps/app/src/shared/testing/`; đồ giả riêng translator (`FakeGitHub`, `RecordingNotifier`, `ScriptedTranslator`…) ở `apps/app/src/tools/translator/test-harness/`.

## Khoá hành vi (e2e lock)

- `e2e/specs.lock.json` chứa sha256 mọi spec.
- `pnpm e2e:lock:check` chạy trong `pnpm verify` và CI → fail nếu spec đổi mà chưa re-lock.
- Chỉ orchestrator chạy `pnpm e2e:lock`, **sau khi user duyệt** spec. `implementer` không bao giờ sửa `e2e/specs/` hay chạy lock.
- Spec ghi `// @story: <id>` để truy vết về `docs/features/<id>-*/spec.md`.

## Lệnh

```
pnpm verify        # typecheck → unit → e2e lock check → e2e  (cổng bắt buộc trước PR)
pnpm test          # unit
pnpm e2e           # e2e (tự build web + chạy app fake ở :4317)
```

## Giới hạn đã biết
- E2E chạy trên Linux/CI với fake → **không** kiểm được toast Windows thật, `claude -p` từ Task Scheduler, encoding trên Windows. Những thứ này thuộc spike + contract test chạy tay trên máy Windows.
