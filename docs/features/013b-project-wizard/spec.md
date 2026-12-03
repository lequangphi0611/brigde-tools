# 013b — Wizard thêm project (onboarding + "Thêm project")

- Trạng thái: done
- Context: Tracking (port `GitHubGateway.describeProject` mới, hàm thuần `parseProjectUrl` + `suggestCloseRule`, use case `InspectProject` + `AddProject` ghi `tracked_project` `source = app`, `PollScheduler` thức dậy khi có project mới); Operations (chỉ dùng lại `EnvironmentChecks`, không đổi); web: feature `add-project` trong tool translator, `/onboarding` thay màn tĩnh, route mới `/projects/new`, link trên `/backlog`
- Cần UI: có (wizard 4 bước trên `/onboarding`, 3 bước trên `/projects/new`, một link trên `/backlog`; mục UI chờ bước design)

> **Nguồn:** dòng 013b của `docs/product/roadmap.md` (tách từ 013; thứ tự 013a → 023 → 013b): "Wizard onboarding ghi vào bảng project của 013a, thay `/onboarding` tĩnh của 022: kiểm `gh`/`GH_HOST` và `claude -p` (dùng chung code kiểm của 009) → dán URL (`orgs/…` hoặc `users/…`), kiểm quyền, hiện tên + repo → chọn field Status và giá trị "đã đóng" → xác nhận, lần quét đầu chỉ lấy mốc; nút "Thêm project" dùng lại bước 2–4. `GH_HOST` giữ là biến môi trường (user chốt 2026-12-01)". Cỡ M, phụ thuộc 013a (xong). Dựa trên 022 (guard `/` ↔ `/onboarding`), 009 (`EnvironmentChecks`, ADR-0019), 013a (`tracked_project`, `source`, `removedAt`, `SyncConfiguredProjects`, `PollRound`, ADR-0021), 023 (`/backlog`, `backlog-not-scanned`, ADR-0022).
>
> **User chốt trước:** `GH_HOST` là biến môi trường, không nhập từ UI; wizard có bước kiểm `gh`/`claude`.
>
> **Uỷ quyền:** user giao orchestrator tự duyệt GATE. Mọi câu hỏi mở có "Khuyến nghị:" + lý do; mục "Quyết định đề xuất" là phương án analyst chọn, orchestrator chốt ở GATE 1.

## User story
Là người dùng mới cài app (hoặc đang theo dõi vài board và muốn thêm board nữa), tôi muốn kiểm `gh`/Claude CLI, dán URL project Projects v2, xem tên board + repo, chọn field Status và các cột "đã đóng" rồi bấm thêm ngay trong app, để bắt đầu theo dõi board mà không phải sửa `config.json` và khởi động lại app, và không bị báo/dịch dồn issue cũ.

## Phản biện story (analyst)
Đã đọc code ngày 2026-12-02: `composition-root.ts` (nhánh thật/fake), `poll-scheduler.ts`, `idle-poll-scheduler.ts`, `poll-round.ts`, `sync-configured-projects.ts`, `configured-projects.port.ts`, `tracking-repository.port.ts`, `domain/issue.ts`, `domain/close-rule.ts`, `domain/parse-issue-url.ts`, `github-gateway.port.ts`, `gh-cli-gateway.ts`, `gh-cli-runner.ts`, `gh-failure.ts`, `testing/fake-gh.mjs`, `shared/ports/testing/github-gateway.contract.ts`, `test-harness/{fakes,routes,harness-projects,github-fixture}.ts`, `operations/application/environment-checks.ts`, `queries/{onboarding,status}.ts`, `server/{app,api-route}.ts`, web `tools/translator/{routes,tool}.ts`, `features/onboarding/*`, `features/status/api.ts`, `shared/github-hint.ts`, e2e đã khoá 022, 023, 013a, 009, 008, smoke.

1. **Không mâu thuẫn vision.** Vision: "Nhiều Projects v2, thêm/xoá từ UI". 013b làm phần "thêm"; xoá là 016, unlisten là 018. Không trùng 021 (hướng dẫn cài `gh`/Claude lần đầu): wizard chỉ **kiểm** và chỉ cách sửa, không hướng dẫn cài.
2. **Bẫy lớn nhất: nhánh thật quyết định "nằm im" một lần lúc khởi động.** `composition-root` dựng `IdlePollScheduler` khi bảng rỗng lúc khởi động (013a Q-1, 022 Quyết định 4) → thêm project qua wizard khi app đang nằm im sẽ **không bao giờ được quét** tới lần khởi động sau. Story vô dụng nếu không sửa. → Quyết định 5: nhánh thật luôn dựng `PollRound` + `PollScheduler`; scheduler nằm im khi danh sách rỗng và có `wake()`.
3. **Thêm project khi đang chạy:** `PollRound` đã đọc danh sách đầu mỗi vòng (013a AC-6), nên không đánh thức thì project mới đợi tới `pollIntervalMin` phút (mặc định 5). Người dùng vừa bấm "Thêm" mà board "chưa được quét" vài phút là khó hiểu. → `wake()` chạy vòng ngay (lần quét đầu chỉ lấy mốc, ~3 lần gọi `gh` cho board ~286 item, ≈ 2 s; Quyết định 5).
4. **Port cần phương thức mới.** `scanProject` cần biết trước `statusField` và quét **toàn bộ** item; wizard cần danh sách field single select + options và tên project trước khi chọn `CloseRule`. → `describeProject(project)` một lần gọi `gh` (Quyết định 2). Repo lấy từ **mẫu 100 item đầu** (không phân trang): đủ để người dùng nhận ra board, không tốn thêm lần gọi; board > 100 item thì UI ghi rõ là mẫu.
5. **Hành vi GraphQL chưa kiểm chứng trên GHES:** `ProjectV2.fields(first:)` (union `ProjectV2Field | ProjectV2IterationField | ProjectV2SingleSelectField`), `ProjectV2SingleSelectField.options { name }`, `items.totalCount`. Theo tài liệu schema GitHub.com các trường này có; GHES 3.20 **cần kiểm chứng** (bảng kiểm Windows bước 2: wizard hiện field + options; sai hình → `bad_output`, dòng `[projects] INSPECT FAIL reason=bad_output`).
6. **e2e đã khoá của 022 khẳng định nội dung màn tĩnh** (AC-9: h1 "Chưa có project nào", `onboarding-config-path`, `onboarding-config-sample` chứa `"owner"`/`"ownerType"`/`"number"`, `onboarding-restart-hint` chứa `pnpm start`; AC-13: `onboarding-status-link` → `/status`). Thay hẳn màn tĩnh bằng wizard sẽ đỏ AC-9 và AC-13 → phải re-lock. → Quyết định 8: giữ h1, giữ phần "Cách khác: thêm bằng file cấu hình" **hiển thị** dưới wizard ở bước đầu, giữ link sang `/status` → **không re-lock**. Chi tiết ở mục "Ảnh hưởng tới e2e đã khoá".
7. **Trùng với config và hàng đã bỏ** (013a để chỗ: `source`). Ba ca: project đang theo dõi (dù `config` hay `app`) → từ chối "đã theo dõi"; project đã bỏ (thường là hàng `config` bị xoá khỏi `config.json`) → theo dõi lại với `source = app`, **lấy mốc lại** (013a Q-5: không báo dồn phần vắng mặt); `config.json` sau đó khai báo project đã thêm bằng wizard → đồng bộ chuyển hàng sang `config` (013a đã làm). Owner khác hoa/thường (`Acme` vs `acme`) tạo id khác (`trackedProjectId` giữ nguyên chữ) → wizard so trùng không phân biệt hoa thường (Quyết định 4).
8. **"Kiểm quyền" nghĩa là gì.** App chỉ cần quyền **đọc** board (+ scope `read:project`, đã kiểm ở bước 1). `describeProject` thành công = đọc được. GitHub trả cùng một dạng cho "không tồn tại" và "không có quyền" (`Could not resolve…` / `projectV2: null`) → một mã `project_not_found` với copy nói cả hai khả năng. Item không có quyền (repo private không được cấp) đếm `inaccessible` trong mẫu để báo trước.
9. **Bước 1 không chặn bằng Claude CLI.** Lấy mốc và quét không cần Claude; Claude hỏng chỉ làm job dịch lỗi (có `/status`, Dịch lại). `gh` hỏng thì bước 2 chắc chắn lỗi → chặn. (Câu hỏi 1.)
10. **Thiếu file `config.json`** (ADR-0021 "Để mở" giao 013b). Wizard ghi DB, nhưng `startup` vẫn bắt buộc có file (022 Quyết định 2). Cho phép thiếu file là đổi 005c/022 (unit), dòng `[startup] config=<path>` đang chỉ người dùng tới thư mục dữ liệu. → Đề xuất **không làm trong 013b**, giao 021 (hướng dẫn cài đặt lần đầu vốn phải tạo file cấu hình Claude CLI) (Câu hỏi 6).
11. **Ngoài phạm vi nhưng dễ bị kéo vào:** sửa `CloseRule` của project đã thêm (chưa có màn; hàng `app` hiện không sửa được trừ khi khai báo vào `config.json` để đồng bộ chiếm quyền), bỏ/xoá project (016), listen/unlisten project (018), quy tắc báo theo project (014). Ghi ở "Ngoài phạm vi".
12. **Kích cỡ.** Port + 2 fake + adapter + contract (S), domain thuần (XS), 2 use case + dòng log (S), scheduler `wake` + lắp nhánh thật (S), 2 route (XS), web wizard 4 bước + route `/projects/new` + link (M−). Tổng **M (cận trên)**, hai lượt implementer (bước 1–6 backend; 7–9 web + docs). **Đường cắt nếu vượt M:** tách **013c "Thêm project khi đã có project"** = route `/projects/new`, link `backlog-add-project`, AC-15 + phần web tương ứng; 013b còn wizard ở `/onboarding` (khi đã có project, người dùng vẫn thêm được bằng `config.json`) (Câu hỏi 2).

## Quyết định đề xuất (orchestrator chốt ở GATE 1)

### Q-1. Luồng wizard
| Bước | `/onboarding` (chưa có project) | `/projects/new` (đã có ≥ 1 project) |
|---|---|---|
| 1 Môi trường (`step=env`) | có | không (môi trường đã chạy được; trang `/status` vẫn có) |
| 2 Project (`step=project`) | có | bước đầu |
| 3 Quy tắc đóng (`step=rules`) | có | có |
| 4 Xác nhận (`step=confirm`) | có | có |

- **Bước 1 — Môi trường.** Hiện kết quả kiểm môi trường hiện có (`GET /api/status` → `environment`, dữ liệu của 009): `gh` (OK + login + `GH_HOST`, hoặc lỗi + câu chỉ cách sửa theo `reason`) và Claude CLI (OK + phiên bản, hoặc lỗi theo mã 009). Vào bước khi `environment.state = "never"` → tự gọi `POST /api/status/checks` **một lần**; có nút "Kiểm lại" (cùng API). `GH_HOST` chỉ hiển thị, kèm câu "đặt bằng biến môi trường khi chạy app".
  - `gh` lỗi → nút "Tiếp tục" bị vô hiệu, hiện câu sửa (dùng lại `githubReasonHint` với host = `GH_HOST`).
  - Claude CLI lỗi → **vẫn cho Tiếp tục**, hiện cảnh báo "Project vẫn được thêm và quét; bản dịch sẽ lỗi tới khi sửa Claude CLI" + link `/status`.
  - Đang kiểm → "Tiếp tục" vô hiệu, `aria-busy`.
- **Bước 2 — Project.** Ô dán URL + nút "Kiểm tra" → `POST /api/projects/inspect { url }`. Thành công → hiện tên project (nguyên văn, text thuần), `owner/number`, loại owner, số item trên board, mẫu repo (từ ≤ 100 item đầu: `owner/name` + số issue, "N item không có quyền xem" nếu > 0), rồi "Tiếp tục". Lỗi → hộp lỗi theo mã (Q-6), giữ nội dung ô.
- **Bước 3 — Quy tắc đóng.** Chọn field: danh sách field single select của board + lựa chọn "Không dùng field (chỉ coi issue đóng trên GitHub là đóng)". Chọn field → hiện mọi option của field đó dạng checkbox "coi là đã đóng". Mặc định theo `suggestCloseRule` (Q-3). Đổi field → bỏ chọn hết rồi áp gợi ý của field mới. Board không có field single select → chỉ có lựa chọn "Không dùng field".
- **Bước 4 — Xác nhận.** Tóm tắt: tên project, `owner/number`, field + các option đã chọn (hoặc "Chỉ dùng trạng thái đóng của issue"), câu "Lần quét đầu chỉ lấy mốc: issue đang có trên board sẽ không được báo hay dịch. Chỉ issue mới và comment mới từ sau lúc đó." Nút "Thêm project" → `POST /api/projects { url, statusField, closedStatuses }`. Thành công → invalidate `onboarding`, `status`, `backlog`; điều hướng `/backlog?project=<seq>` (trang backlog đã có trạng thái `backlog-not-scanned` cho "đang lấy mốc", Q-5). Lỗi `already_tracked` (đua giữa hai tab) → hộp lỗi như bước 2.
- **Trạng thái wizard (web):** bước trên search param `step` (zod, giá trị sai → bước đầu); URL đã dán trên search param `url` (để tải lại trang không mất). Kết quả `inspect` là dữ liệu mutation trong bộ nhớ: vào `rules`/`confirm` mà chưa có kết quả (tải lại trang, mở link trực tiếp) → về `project` với ô URL điền sẵn từ `url`. Lựa chọn field/option là state form cục bộ của bước 3–4 (không phải dữ liệu server). "Quay lại" ở mọi bước sau bước đầu.

### Q-2. Port `GitHubGateway.describeProject`
```ts
interface ProjectFieldOption { readonly name: string }
interface ProjectSingleSelectField { readonly name: string; readonly options: readonly ProjectFieldOption[] } // thứ tự như GitHub
interface ProjectDescription {
  readonly title: string | null;                       // ProjectV2.title; không phải chuỗi → null (như ProjectScan.title)
  readonly singleSelectFields: readonly ProjectSingleSelectField[]; // chỉ field single select, thứ tự như GitHub
  readonly itemCount: number;                          // items.totalCount (mọi loại item)
  readonly sample: {
    readonly items: number;                            // số item trong mẫu (≤ 100)
    readonly repos: readonly { readonly repo: string; readonly issues: number }[]; // Issue trong mẫu theo repo, số issue giảm dần rồi tên tăng dần
    readonly inaccessible: number;                     // item content null hoặc kiểu lạ trong mẫu
  };
}
describeProject(project: ProjectRef): Promise<ProjectDescription>;
```
- Lỗi như `scanProject`: owner/`projectV2` null → `GitHubFailure("project_not_found")` (ưu tiên hint `scope_missing`/`not_authenticated` như ADR-0010); sai hình → `bad_output`. Không có kết quả `null`.
- `GhCliGateway`: một lần `runGhCli`, `operationName: "DescribeProject"`, owner/number là biến (không ghép vào query), owner field theo `ownerType` như `scanQuery`:
  ```graphql
  query DescribeProject($owner: String!, $number: Int!) {
    organization(login: $owner) {            # hoặc user(login: $owner)
      projectV2(number: $number) {
        title
        fields(first: 100) { nodes { __typename ... on ProjectV2SingleSelectField { name options { name } } } }
        items(first: 100) { totalCount nodes { content { __typename ... on Issue { repository { nameWithOwner } } } } }
      }
    }
  }
  ```
  Chi phí (ADR-0010): **một** lần gọi, ≈ một trang quét nhưng mỗi item chỉ `__typename` + tên repo; không có body/comment. Chỉ chạy khi người dùng bấm "Kiểm tra". **Cần kiểm chứng** trên GHES 3.20 (Phản biện 5).
- `FakeGitHub.describeProject`: project tồn tại ⇔ `org:fake/1` hoặc board đã nạp bằng `seedBoard` (khác `scanProject`, vốn trả board rỗng cho `fake/N` chưa nạp); còn lại → `project_not_found`. `title` = tên board; field = `fixture.statusField` nếu `single_select` (field `text` không trả); mẫu tính từ 100 item đầu của fixture. Chịu `failNext` như mọi phương thức.
- `fake-gh.mjs`: thêm `DescribeProject` đọc cùng fixture; các kịch bản lỗi sẵn có (`auth`, `scope`, `not-resolved`, `network`, `bad-shape`…) áp như `ScanProject`. Contract test chung chạy cho cả hai.

### Q-3. Domain thuần (Tracking)
- `parseProjectUrl(text, host)` (cạnh `parse-issue-url.ts`): nhận `<http|https>://<host>/(orgs|users)/<owner>/projects/<n>`, cho phép thêm `/views/<k>` (URL copy từ trình duyệt), `/` cuối, query, fragment; trim khoảng trắng. `host` = `GH_HOST`, so không phân biệt hoa thường, có cổng nếu cấu hình có cổng (như `parseIssueUrl`). `<n>` nguyên dương ≤ 2 147 483 647; `<owner>` khớp `^[A-Za-z0-9][A-Za-z0-9._-]*$`. Trả `{ ok: true, ref: { owner, ownerType: "org" | "user", number } }` hoặc `{ ok: false, reason: "invalid_url" | "wrong_host" | "not_project_url" }`. `not_project_url`: đúng host nhưng không phải dạng trên (URL issue, URL repo, `…/projects` không số, project cấp repo `/<owner>/<repo>/projects/<n>`, `/views` không số…).
- `suggestCloseRule(fields)` → `{ statusField: string | null, closedStatuses: string[] }`: field đầu tiên có tên (NFKC + trim + viết thường, như `normalizeStatusName`) thuộc `{ "status", "ステータス", "状態" }`; không có → `{ null, [] }`. Option gợi ý "đã đóng" = option có tên chuẩn hoá thuộc `{ "done", "closed", "close", "resolved", "完了", "終了", "クローズ", "対応済み", "対応完了", "解決済み" }`, giữ đúng tên gốc và thứ tự của GitHub.
- `sameProjectRef(a, b)`: cùng `ownerType`, cùng `number`, `owner` bằng nhau không phân biệt hoa thường.
- `toCloseRule(statusField, closedStatuses)`: `statusField = null` → `{ statusField: "Status", closedStatuses: [] }` (giữ invariant `CloseRule.statusField` là chuỗi; `closedStatuses` rỗng thì không đọc field khi quét, `scanStatusField`). `closedStatuses` khử trùng theo tên chuẩn hoá, giữ lần đầu.

### Q-4. Use case (Tracking application)
- **`InspectProject.run(url)`** (không ghi DB):
  1. `parseProjectUrl(url, ghHost)` lỗi → `invalid { reason }`, không gọi GitHub.
  2. Đọc `listProjects()` (đang theo dõi): có hàng `sameProjectRef` → `already_tracked { seq, source }`, không gọi GitHub.
  3. `github.describeProject(ref)` (ngoài transaction): `GitHubFailure` → `github_failed { reason }` (gồm `project_not_found`).
  4. → `ok { ref, description, suggestion: suggestCloseRule(fields) }`.
- **`AddProject.run({ url, statusField, closedStatuses })`** (một `UnitOfWork`, **không gọi GitHub**: dựa vào bước kiểm vừa làm; field sai sẽ hiện ở `[poll] … warn=status_field_missing` như 005b):
  1. Validate: `parseProjectUrl` (lỗi → `invalid { reason }`); `closedStatuses` không rỗng mà `statusField = null` → `invalid { reason: "closed_without_field" }`.
  2. Hàng đang theo dõi trùng (`sameProjectRef`) → `already_tracked { seq, source }`, không ghi.
  3. Hàng đã bỏ cùng id (`removedAt ≠ null`) → `reactivateProject(id, { ...toCloseRule(...), source: "app" })` (013a: `removedAt = null`, `baselinedAt = null` → lấy mốc lại, `seq` giữ) → `added { seq, reactivated: true }`.
  4. Không có hàng → `insertProject({ id, owner, ownerType, number, ...toCloseRule(...), source: "app" })` (`seq = max + 1`, chưa lấy mốc) → `added { seq, reactivated: false }`.
  - Không event, không đụng issue/`project_issue`/job/toast. Tên project (`title`) để chu kỳ poll đầu ghi (007).
- **Dòng log** (`projects-line.ts`, cạnh `formatProjectsSyncLine`; không owner, số project GitHub, title, URL — 005b AC-27):
  - `[projects] INSPECT OK fields=<số field single select> items=<itemCount> ms=<n>`
  - `[projects] INSPECT INVALID reason=<invalid_url|wrong_host|not_project_url>`
  - `[projects] INSPECT DUPLICATE project=<seq>`
  - `[projects] INSPECT FAIL reason=<GitHubFailureReason>`
  - `[projects] ADD project=<seq> reactivated=<0|1>` / `[projects] ADD DUPLICATE project=<seq>` / `[projects] ADD INVALID reason=<…>`
  - Nhánh thật in qua `log` chung (có trong `app.log`); fake không in.

### Q-5. Thêm project khi đang chạy: poller thức dậy
- Nhánh thật **luôn** dựng `PollRound` + `PollRecorder` + `PollScheduler` (bỏ `IdlePollScheduler` khỏi nhánh thật; có thể giữ lớp nếu implementer muốn bọc). `PollScheduler` nhận thêm `hasProjects: () => boolean` (từ `ConfiguredProjects.list().length > 0`) và có `wake()`:
  - `start()`: không có project → in `[poll] IDLE no_project` (một lần mỗi process), **nằm im** (không hẹn giờ, không vòng, không `PollRecord`); có project → như nay (vòng ngay, hẹn vòng sau).
  - `wake()`: đã `stop()` → không làm gì. Nằm im hoặc đang chờ hẹn giờ → huỷ hẹn giờ, chạy vòng ngay. Đang chạy vòng → đánh dấu, chạy thêm **một** vòng ngay sau vòng hiện tại (nhiều `wake()` trong lúc chạy gộp thành một).
  - Trước mỗi vòng: không có project → về nằm im, không gọi `runRound`, không in thêm dòng (không xảy ra trong 013b vì không có xoá project lúc chạy, nhưng phải an toàn).
  - Sau vòng: hẹn vòng sau `pollIntervalMin` phút như nay.
- `Deps.addProject(input)`: chạy `AddProject` (đã commit) → in dòng log → kết quả `added` thì `scheduler.wake()`. Fake: không có scheduler, e2e gọi `harness.runPoll()`.
- **022 AC-3/AC-4 (unit)** đổi một chỗ: `Deps.pollCycle` **có mặt** cả khi chưa có project (trước: `undefined`). Phần còn lại của 022 AC-4 giữ: đúng một dòng IDLE, không `scanProject`, không `PollRecord`, không dòng `[poll]` khác kể cả khi hẹn giờ chạy hết — **cho tới khi** có project được thêm. Unit test của 022 không bị khoá; ghi vào commit.
- "Đang lấy mốc": không thêm trạng thái mới. Sau khi thêm, wizard điều hướng `/backlog?project=<seq>`; backlog hiện `backlog-not-scanned` cho tới khi chu kỳ đầu xong (`lastPolledAt ≠ null`), trang tự làm mới (023) nên danh sách hiện ra sau vài giây ở máy thật. `/status` (≥ 2 project) hiện "Chưa poll" cho project đó (013a).

### Q-6. HTTP API
Cả hai route `{ tool: "translator", access: "write" }`, đăng ký qua `createApiRouter` (bắt buộc `Content-Type: application/json`, 415 như mọi route write). `inspect` là `POST` dù không ghi DB: nó chạy lệnh ngoài theo yêu cầu (cùng lý do `POST /api/status/checks`, 009), và tránh `GET` bị trình duyệt/TanStack Query gọi lại khi focus.

`POST /api/projects/inspect` body `{ url: string }` (1–2000 ký tự):
| Kết quả | Status | Body |
|---|---|---|
| body sai dạng | 400 | `{ "error": "invalid_input" }` |
| `invalid` | 400 | `{ "error": "invalid_url" \| "wrong_host" \| "not_project_url" }` |
| `already_tracked` | 409 | `{ "error": "already_tracked", "seq": 1, "source": "config" \| "app" }` |
| `github_failed` reason `project_not_found` | 404 | `{ "error": "project_not_found" }` |
| `github_failed` khác | 502 | `{ "error": "github_failed", "reason": "<GitHubFailureReason>" }` |
| `ok` | 200 | xem dưới |
```jsonc
{
  "project": { "owner": "fake", "ownerType": "org", "number": 2, "title": "Bảng thứ hai" | null },
  "itemCount": 3,
  "sample": { "items": 3, "repos": [{ "repo": "acme/web", "issues": 2 }], "inaccessible": 0 },
  "fields": [{ "name": "Status", "options": ["未着手", "対応中", "完了"] }],
  "suggestion": { "statusField": "Status" | null, "closedStatuses": ["完了"] }
}
```
`POST /api/projects` body `{ url: string, statusField: string | null, closedStatuses: string[] }` (`statusField` 1–100 ký tự; tối đa 50 option, mỗi option 1–100 ký tự):
| Kết quả | Status | Body |
|---|---|---|
| body sai dạng | 400 | `{ "error": "invalid_input" }` |
| `invalid` | 400 | `{ "error": "invalid_url" \| "wrong_host" \| "not_project_url" \| "closed_without_field" }` |
| `already_tracked` | 409 | `{ "error": "already_tracked", "seq": 1, "source": "config" \| "app" }` |
| `added` | 200 | `{ "seq": 2, "reactivated": false }` |

`GET /api/onboarding` không đổi hình (`{ hasProject, configFile }`). `GH_HOST` cho UI lấy từ `GET /api/status` → `environment.ghHost` (đã có).

### Q-7. Tương tác với `config.json` (giữ ADR-0021)
- Bảng vẫn là nguồn sự thật; config là nguồn nhập chỉ chạm hàng `config`. Hàng `app` không bao giờ bị đồng bộ bỏ.
- Wizard thêm project **đang** khai báo trong config (đang theo dõi) → `already_tracked` (source `config`), copy nói "khai báo trong `config.json`".
- Wizard thêm project từng có trong config nhưng đã bị bỏ → theo dõi lại, `source = app`, lấy mốc lại, `seq` giữ. Lần khởi động sau, config không có project đó → hàng `app` giữ nguyên.
- Người dùng sau đó khai báo project (đã thêm bằng wizard) vào `config.json` → lần khởi động sau hàng thành `config`, `CloseRule` lấy theo config (013a AC-3 dòng "phần tử cấu hình trùng hàng `app`").
- Hàng `app` chưa sửa/bỏ được trong UI (016/018/story sửa quy tắc). Cách tạm: khai báo vào `config.json` (chiếm quyền), rồi sửa/bỏ trong config như 013a.

### Q-8. Màn `/onboarding` giữ hợp đồng 022
- Một `h1` duy nhất "Chưa có project nào" (giữ nguyên). Wizard nằm dưới đoạn dẫn.
- Ở bước `env` (mặc định khi mở `/onboarding`), dưới wizard có khối **hiển thị sẵn** (không gập) "Cách khác: thêm bằng file cấu hình" giữ nguyên `onboarding-config-path`, `onboarding-config-sample` (có `"owner"`, `"ownerType"`, `"number"`), `onboarding-restart-hint` (chứa `pnpm start`). Mẫu có thể đổi sang khoá `projects` (013a) miễn là còn ba khoá trên; designer chốt.
- `onboarding-status-link` (`<Link to="/status">`) nằm trong bước `env` (vd. "Xem chi tiết ở trang Tình trạng"), hiển thị ở bước mặc định.
- Bỏ câu "Bản sau sẽ có màn thêm project ngay trong app, không cần sửa file."
- Ở các bước sau `env`, khối "Cách khác" có thể ẩn (không e2e nào đã khoá kiểm ở đó).
- Guard `/` ↔ `/onboarding` (022) giữ nguyên. Route mới `/projects/new` không có guard (chưa có project vẫn mở được; dùng được như wizard không có bước 1).

## Acceptance criteria
Dữ liệu chung e2e: sau `reset` có một project `org:fake/1` (`seq` 1, board "Fake Project") như 013a/023; `GH_HOST` giả là `ghes.example`; đồng hồ `2026-12-01T03:00:00Z` (`NOW`), trình duyệt `Asia/Ho_Chi_Minh`. Board thứ hai `P2` = `org:fake/2`, URL `https://ghes.example/orgs/fake/projects/2`, nạp bằng `harness.seedBoard({ project: { owner: "fake", number: 2 }, title: "Bảng thứ hai", issues: [I_OLD], statusOptions: ["未着手", "対応中", "完了"] })`; `I_OLD` = `acme/web#30`, title "古い課題", OPEN, không Status, updatedAt `2026-11-30T00:00:00Z`. Copy trong AC e2e là **tạm**, chốt ở mục UI sau design; `data-testid`, `data-*` và URL là hợp đồng (designer có thể đổi tên testid trước khi khoá).

```gherkin
Scenario: AC-1 parseProjectUrl
  Given host "ghes.example"
  Then "https://ghes.example/orgs/acme/projects/5" → ok { owner "acme", ownerType "org", number 5 }
  And "  HTTPS://GHES.example/users/taro/projects/12/views/3?filterQuery=x#y  " → ok { owner "taro", ownerType "user", number 12 }
  And "https://ghes.example/orgs/acme/projects/5/" → ok
  And host "ghes.example:8443": "https://ghes.example:8443/orgs/a/projects/1" → ok; "https://ghes.example/orgs/a/projects/1" → wrong_host
  And "https://github.com/orgs/acme/projects/5" → wrong_host
  And "https://ghes.example/acme/web/issues/1", "https://ghes.example/orgs/acme/projects", "https://ghes.example/acme/web/projects/2", "https://ghes.example/orgs/acme/projects/5/views", "https://ghes.example/orgs/acme/projects/5/settings" → not_project_url
  And "", "abc", "ftp://ghes.example/orgs/a/projects/1", "https://ghes.example/orgs/a/projects/0", "https://ghes.example/orgs/a/projects/2147483648", "https://ghes.example/orgs/a b/projects/1", "https://ghes.example/orgs/a/projects/01" → invalid_url

Scenario: AC-2 suggestCloseRule, toCloseRule, sameProjectRef
  Given fields [ {"優先度": ["高","低"]}, {"Status": ["Todo","In Progress","Done","Closed"]} ]
  Then suggestCloseRule → { statusField "Status", closedStatuses ["Done","Closed"] }
  And fields [ {"ステータス": ["未着手","対応中","完了"]} ] → { "ステータス", ["完了"] }
  And fields [ {"ｓｔａｔｕｓ ": ["ＤＯＮＥ"]} ] (chữ toàn khổ, có khoảng trắng) → { "ｓｔａｔｕｓ ", ["ＤＯＮＥ"] } (giữ tên gốc)
  And fields [ {"Status": ["Todo","Doing"]} ] → { "Status", [] }; fields [] hoặc chỉ {"優先度"} → { null, [] }
  And toCloseRule(null, []) → { statusField "Status", closedStatuses [] }; toCloseRule("Status", ["Done","done ","Closed"]) → ["Done","Closed"]
  And sameProjectRef(org:Acme/5, org:acme/5) = true; (org:acme/5, user:acme/5) = false; (org:acme/5, org:acme/6) = false

Scenario: AC-3 describeProject (contract test: FakeGitHub và GhCliGateway trên fake-gh.mjs)
  Given fixture board title "案件ボード <b>2</b>", field Status single select ["未着手","対応中","完了"], item: 2 Issue repo "acme/web", 1 Issue repo "acme/api", 1 PR, 1 draft, 1 item không có quyền
  When describeProject({ owner, ownerType, number })
  Then title "案件ボード <b>2</b>" (nguyên văn), singleSelectFields [ { "Status", options theo thứ tự } ], itemCount 6
  And sample { items 6, repos [ {acme/web, 2}, {acme/api, 1} ], inaccessible 1 } (PR/draft không vào repos, không vào inaccessible)
  And field Status kiểu text → singleSelectFields []; board không có item → itemCount 0, sample { 0, [], 0 }
  And board 150 item → itemCount 150, sample.items 100 (chỉ trang đầu, một lần gọi)
  And project không có (owner/projectV2 null) → GitHubFailure project_not_found; kịch bản "scope" → scope_missing; "auth" → not_authenticated; "network" → network; "bad-shape" → bad_output
  And GhCliGateway: đúng một lần gọi gh, operationName "DescribeProject", owner/number chỉ nằm trong variables (chuỗi query không chứa owner), query dùng "organization" cho org và "user" cho user
  And FakeGitHub: org:fake/1 và board đã seedBoard → tồn tại; org:fake/9 chưa nạp → project_not_found; failNext áp dụng

Scenario: AC-4 InspectProject
  Given ghHost "ghes.example", project đang theo dõi org:fake/1 (seq 1, source config) và org:Acme/3 (seq 2, source app); org:old/4 đã bỏ
  When run("https://ghes.example/orgs/fake/projects/1") → already_tracked { seq 1, source config }, không gọi GitHub
  And run(".../orgs/acme/projects/3") → already_tracked { seq 2, source app } (khác hoa thường), không gọi GitHub
  And run("https://github.com/orgs/x/projects/1") → invalid wrong_host, không gọi GitHub
  And run(".../orgs/old/projects/4") → gọi describeProject (project đã bỏ không tính là trùng) → ok
  And describeProject ném GitHubFailure(project_not_found) → github_failed { project_not_found }; ném network → github_failed { network }
  And ok → { ref, description, suggestion = suggestCloseRule(fields) }
  And không ghi DB trong mọi trường hợp

Scenario: AC-5 AddProject
  Given bảng có org:fake/1 (seq 1, config, đang theo dõi), org:old/4 (seq 3, config, đã bỏ, baselined_at có), max seq = 3
  When run({ url ".../orgs/fake/projects/2", statusField "Status", closedStatuses ["完了"] })
  Then thêm hàng org:fake/2: seq 4, source app, status_field "Status", closed_statuses ["完了"], baselined_at NULL, removed_at NULL, title NULL → added { seq 4, reactivated false }
  When run({ url ".../orgs/old/projects/4", statusField null, closedStatuses [] })
  Then org:old/4: removed_at NULL, baselined_at NULL, source app, seq 3 giữ, CloseRule { "Status", [] } → added { seq 3, reactivated true }
  And run lại org:fake/2 (hoặc org:FAKE/2) → already_tracked { seq 4, source app }, không ghi
  And run org:fake/1 → already_tracked { seq 1, source config }
  And statusField null + closedStatuses ["Done"] → invalid closed_without_field; URL sai → invalid <reason>; không ghi
  And không gọi GitHubGateway; không event; issue, project_issue, job, toast không đổi; mọi ghi trong một UnitOfWork

Scenario: AC-6 Đồng bộ config không đụng hàng app; config chiếm hàng app
  Given AddProject đã thêm org:fake/2 (source app) và theo dõi lại org:old/4 (source app)
  When SyncConfiguredProjects.run([org:fake/1])
  Then org:fake/2 và org:old/4 vẫn đang theo dõi, source app, CloseRule giữ; removed = 0
  When SyncConfiguredProjects.run([org:fake/1, org:fake/2 với closedStatuses ["Done"]])
  Then org:fake/2 source config, closed_statuses ["Done"], baselined_at giữ, updated = 1

Scenario: AC-7 Dòng log [projects] chỉ có mã và số
  Then formatInspectLine / formatAddLine trả đúng các dòng ở Q-4 (vd "[projects] INSPECT OK fields=1 items=286 ms=812", "[projects] ADD project=4 reactivated=0", "[projects] INSPECT FAIL reason=project_not_found")
  And với owner/title/URL đặc trưng trong đầu vào, dòng không chứa chuỗi đó, không chứa số project GitHub

Scenario: AC-8 PollScheduler nằm im và thức dậy
  Given hasProjects() = false, hẹn giờ tiêm vào
  When start()
  Then log đúng một dòng "[poll] IDLE no_project", runRound không được gọi, không hẹn giờ nào, kể cả khi hẹn giờ chạy hết
  When hasProjects() = true và wake()
  Then runRound chạy ngay một lần, sau đó hẹn vòng sau pollIntervalMin phút
  And đang chờ hẹn giờ mà wake() → huỷ hẹn giờ cũ, chạy vòng ngay
  And wake() 3 lần khi vòng đang chạy → đúng một vòng nữa ngay sau vòng hiện tại, rồi hẹn như thường
  And stop() rồi wake() → không chạy vòng
  And hasProjects() = true lúc start() → hành vi như trước 013b (vòng ngay, không dòng IDLE)
  And trước một vòng mà hasProjects() = false → không gọi runRound, không ghi PollRecord, về nằm im

Scenario: AC-9 Nhánh thật: thêm project khi đang nằm im được quét ngay, lần đầu chỉ lấy mốc
  Given nhánh thật với config {}, gh giả (fake-gh.mjs hoặc tiêm) có board org:fake/2 chứa 2 issue, hẹn giờ tiêm vào
  When lifecycle.onListening() chạy
  Then log có "[projects] SYNC active=0 …" rồi đúng một "[poll] IDLE no_project"; Deps.pollCycle có mặt
  When Deps.addProject({ url của org:fake/2, statusField null, closedStatuses [] })
  Then log "[projects] ADD project=1 reactivated=0" rồi "[poll] BASELINE project=1 issues=2 …" mà không cần chờ hẹn giờ
  And không lời gọi fetchIssueDetails, không event, không job, không toast
  And Deps.inspectProject in "[projects] INSPECT …" đúng một dòng mỗi lần gọi

Scenario: AC-10 API inspect và add
  When POST /api/projects/inspect và POST /api/projects với các đầu vào của AC-4/AC-5 (app fake)
  Then status + body đúng bảng Q-6
  And thiếu Content-Type: application/json → 415, handler không chạy
  And body { url: 123 }, { url: "" }, thiếu url, closedStatuses 51 phần tử, statusField "" → 400 invalid_input
  And hai route có trong bảng createApiRouter với { tool: "translator", access: "write" }
  And GET /api/onboarding sau khi add (lúc chưa có project) → hasProject true

Scenario: AC-11 E2E: onboarding — wizard thêm project đầu tiên, lần quét đầu chỉ lấy mốc
  Given harness.setProjectConfigured(false); board P2 đã nạp (title "Bảng thứ hai", I_OLD, Status ["未着手","対応中","完了"])
  When tôi mở "/"
  Then URL là "/onboarding", h1 "Chưa có project nào", bước "wizard-step-env" đang hiện
  And "wizard-env-github" có data-state="ok" và chứa "fake-user" và "ghes.example"; "wizard-env-claude" có data-state="ok"
  When tôi bấm "wizard-next"
  Then URL có "step=project"
  When tôi điền "wizard-project-url" bằng "https://ghes.example/orgs/fake/projects/2" và bấm "wizard-project-inspect"
  Then "wizard-project-summary" chứa "Bảng thứ hai", "fake/2", "acme/web"
  When tôi bấm "wizard-next"
  Then "wizard-rules-field" đang chọn "Status"; checkbox "wizard-rules-option" có data-option="完了" được chọn, "未着手" và "対応中" không
  When tôi bấm "wizard-next"
  Then "wizard-confirm" chứa "Bảng thứ hai", "Status", "完了" và câu lấy mốc ("wizard-confirm-baseline-note")
  When tôi bấm "wizard-add"
  Then URL là "/backlog?project=2" và thấy "backlog-not-scanned"
  When harness.runPoll() (kết quả project seq 2 là BASELINE) và tải lại trang
  Then "backlog-project-title" chứa "Bảng thứ hai"; dòng "backlog-row" data-issue-id="I_OLD" có data-loaded="false"
  And harness.runTranslation() → không có toast nào
  When tôi bấm "nav-inbox"
  Then URL là "/" (không bị chuyển về onboarding)

Scenario: AC-12 E2E: quy tắc đóng đã chọn được dùng khi poll
  Given đã thêm P2 qua wizard như AC-11 (closedStatuses ["完了"]) và runPoll() (lấy mốc)
  When nạp thêm lên board P2 issue mới I_NEW (title "新しい課題", không Status) và I_DONE (title "完了済み課題", Status "完了"), runPoll() rồi runTranslation()
  Then đúng một toast, title "[vi] 新しい課題", body "Issue mới · Bảng thứ hai"; không toast cho I_DONE

Scenario: AC-13 E2E: bước môi trường khi gh lỗi và khi Claude CLI lỗi
  Given harness.setProjectConfigured(false); harness.failGitHub(1, "not_authenticated")
  When tôi mở "/onboarding"
  Then "wizard-env-github" có data-state="fail" và chứa "gh auth login --hostname ghes.example"; "wizard-next" bị vô hiệu
  When tôi bấm "wizard-env-recheck"
  Then "wizard-env-github" có data-state="ok"; "wizard-next" bấm được
  Given (test riêng) harness.setClaudeCliProbe({ status: "not_runnable", reason: "not_found" })
  When tôi mở "/onboarding"
  Then "wizard-env-claude" có data-state="fail", thấy cảnh báo "wizard-env-claude-warning"; "wizard-next" vẫn bấm được và sang được bước project

Scenario: AC-14 E2E: lỗi ở bước project
  Given đang ở "/onboarding?step=project" (chưa có project; P2 đã nạp)
  When kiểm "https://github.com/orgs/fake/projects/2"
  Then "wizard-project-error" có data-error-code="wrong_host" và chứa "ghes.example"
  When kiểm "https://ghes.example/acme/web/issues/1"
  Then data-error-code="not_project_url"
  When kiểm "https://ghes.example/orgs/fake/projects/9"
  Then data-error-code="project_not_found"
  When harness.failGitHub(1, "network") rồi kiểm URL của P2
  Then data-error-code="github_failed" và chứa "Không kết nối được tới máy chủ GitHub"; ô URL vẫn giữ giá trị; "wizard-next" không có
  When kiểm lại URL của P2
  Then thấy "wizard-project-summary"; không còn "wizard-project-error"

Scenario: AC-15 E2E: "Thêm project" khi đã có project; trùng project
  Given project mặc định fake/1 đã lấy mốc (seedIssues([]) → runPoll()); P2 đã nạp
  When tôi mở "/backlog" và bấm "backlog-add-project"
  Then URL là "/projects/new" (bước project là bước đầu, không có "wizard-step-env"); "nav-backlog" có aria-current="page"
  When kiểm "https://ghes.example/orgs/fake/projects/1"
  Then "wizard-project-error" data-error-code="already_tracked" chứa "#1"
  When kiểm URL của P2, Tiếp tục, chọn "wizard-rules-field-none" (Không dùng field), Tiếp tục, bấm "wizard-add"
  Then URL là "/backlog?project=2"; "backlog-project-select" có hai lựa chọn "Fake Project" và "fake/2" (chưa quét nên chưa có tên)
  When runPoll() và tải lại
  Then "backlog-project-select" có "Bảng thứ hai"

Scenario: AC-16 E2E: màn onboarding vẫn có cách thêm bằng file cấu hình
  Given harness.setProjectConfigured(false)
  When tôi mở "/onboarding"
  Then thấy "onboarding-config-path", "onboarding-config-sample", "onboarding-restart-hint", "onboarding-status-link" cùng lúc với "wizard-step-env"
  And chỉ có một heading level 1

Scenario: AC-17 Bảng kiểm trên Windows thật (thủ công, không chặn merge)
  Then các bước ở mục "Bảng kiểm Windows" được user chạy và ghi kết quả vào docs/spikes/diagnose.md mục "Kiểm wizard thêm project (013b)"
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/contexts/tracking/domain/parse-project-url.test.ts` |
| AC-2 | unit | `apps/app/src/contexts/tracking/domain/suggest-close-rule.test.ts` (+ `project-ref.test.ts`) |
| AC-3 | unit | `apps/app/src/shared/ports/testing/github-gateway.contract.ts` (chạy bởi `test-harness/fake-github.test.ts` và `gh-cli/gh-cli-gateway.test.ts`), `gh-cli-gateway.test.ts` (một lần gọi, biến) |
| AC-4 | unit | `apps/app/src/contexts/tracking/application/inspect-project.test.ts` |
| AC-5 | unit | `apps/app/src/contexts/tracking/application/add-project.test.ts` |
| AC-6 | unit | `apps/app/src/contexts/tracking/application/sync-configured-projects.test.ts` |
| AC-7 | unit | `apps/app/src/contexts/tracking/application/projects-line.test.ts` |
| AC-8 | unit | `apps/app/src/contexts/tracking/application/poll-scheduler.test.ts` |
| AC-9 | unit | `apps/app/src/composition-root.test.ts`, `apps/app/src/lifecycle.test.ts` (hoặc `main-wiring.test.ts`) |
| AC-10 | unit | `apps/app/src/server/app.test.ts`, `apps/app/src/server/api-route.test.ts` (bảng route) |
| AC-11 | e2e | `e2e/specs/013b-project-wizard.spec.ts` |
| AC-12 | e2e | `e2e/specs/013b-project-wizard.spec.ts` |
| AC-13 | e2e | `e2e/specs/013b-project-wizard.spec.ts` |
| AC-14 | e2e | `e2e/specs/013b-project-wizard.spec.ts` |
| AC-15 | e2e | `e2e/specs/013b-project-wizard.spec.ts` |
| AC-16 | e2e | `e2e/specs/013b-project-wizard.spec.ts` |
| AC-17 | thủ công | `docs/spikes/diagnose.md` |

Logic thuần phía web (không khoá e2e, unit cạnh feature): bước hợp lệ từ search param + có/không có kết quả inspect (`wizard-step.ts`), trạng thái form quy tắc khi đổi field (`rules-form.ts`), chọn copy lỗi theo mã (`add-project-error.ts`, dùng lại `githubReasonHint`), quyết định "Tiếp tục" ở bước môi trường (`env-gate.ts`: gh ok bắt buộc, Claude lỗi chỉ cảnh báo).

### Ảnh hưởng tới e2e đã khoá (mục tiêu: không sửa, không re-lock)
| Spec đã khoá | Assert có nguy cơ vỡ | Cách giữ nguyên |
|---|---|---|
| `022` AC-9 | `heading level 1 name "Chưa có project nào"`; `onboarding-config-path` text `/fake/data/config.json`; `onboarding-config-sample` hiện + chứa `"owner"`, `"ownerType"`, `"number"`; `onboarding-restart-hint` hiện + chứa `pnpm start`; không `open-issue-url-input`, không `inbox-empty`; `nav-inbox` `aria-current` | Q-8: giữ h1 (một h1), khối "Cách khác" hiển thị (không `<details>` gập) ở bước mặc định `env`, mẫu còn ba khoá, bước 3 vẫn có `pnpm start`; wizard không dùng testid/ô của Inbox; `activeOn` của Inbox giữ `/onboarding`. **Nếu** designer muốn bỏ hẳn phần file cấu hình hoặc đổi h1 → phải re-lock AC-9 (4 assert: h1, config-path, config-sample, restart-hint) — khuyến nghị không làm (Câu hỏi 3) |
| `022` AC-13 | `onboarding-status-link` hiện ở `/onboarding`, bấm → `/status` | Link nằm trong bước `env` (mặc định) hoặc khối "Cách khác" |
| `022` AC-10/11/12 | guard `/` ↔ `/onboarding`, fail open khi `/api/onboarding` lỗi | Không đổi guard, không đổi `GET /api/onboarding`. Bước `env` gọi thêm `GET /api/status` + có thể `POST /api/status/checks`: không trùng pattern `**/api/onboarding` mà AC-12 chặn |
| `022` AC-14 | `/status` khi chưa có project: không `nav-status-alert`, `status-github` sau "Kiểm lại" | Test mở thẳng `/status`, không qua `/onboarding` → không có lần kiểm tự động. Không đổi `/status` |
| `022` AC-15, `023` AC-15 | mở `/backlog` khi chưa có project → URL `/onboarding`, rồi đi tiếp | Bước `env` tự kiểm khi `state = never` (gh/Claude fake mặc định OK) → không bật huy hiệu cảnh báo; request còn treo khi rời trang vô hại. `backlog-add-project` nằm ở đầu board, ẩn trong trạng thái `backlog-project-not-found` → `notFound.getByRole("link")` vẫn chỉ một link |
| `023` AC-9…16 | heading "Backlog" exact, `backlog-project-title`, `backlog-row`, `nav-backlog` `aria-current` chỉ trên `/backlog`, `nav-inbox` | Thêm một link trong đầu board (không phải heading, không trong `backlog-list`); `nav-backlog.activeOn` thêm `/projects/new` (không ảnh hưởng AC-16 vì chỉ kiểm trên `/backlog` và `/`) |
| `013a` AC-18…22 | `setProjects`, `seedBoard`, `/__test__/poll` báo cáo vòng, khối `status-poll` | Harness không đổi ngữ nghĩa; `FakeGitHub.scanProject` không đổi (chỉ thêm `describeProject`) |
| `009` | `heading level 1` đúng một trên `/status`; link sidebar "Tình trạng", "Inbox" | Không đổi `/status`, không thêm mục sidebar |
| `008`, `006b`, `007`, `011`, `024`, smoke | Inbox, trang issue, toast, sidebar | Không đụng |

Unit test có sẵn sẽ phải sửa (không bị khoá): `composition-root.test.ts`/`lifecycle.test.ts` (022 AC-3: `pollCycle` có mặt khi chưa có project; nhánh thật dùng `PollScheduler` nằm im thay `IdlePollScheduler`), `idle-poll-scheduler.test.ts` (bỏ hoặc giữ nếu giữ lớp), `api-route.test.ts` (bảng route thêm 2 dòng), test `OnboardingPage` nếu có.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm): Wizard thêm project (`/onboarding`, `/projects/new`, feature `add-project`); Kiểm project (`InspectProject`, `POST /api/projects/inspect`); Mô tả project (`ProjectDescription`, `GitHubGateway.describeProject`); Thêm project (`AddProject`, `POST /api/projects`, dòng `[projects] ADD`); URL project (`parseProjectUrl`); Gợi ý quy tắc đóng (`suggestCloseRule`); Đánh thức poller (`PollScheduler.wake`). Sửa: "Poller nằm im" (nay là trạng thái của `PollScheduler`, thoát khi có project), "Màn onboarding" (wizard + cách khác bằng file), "Nguồn project" (`app` do `AddProject` ghi).
- Aggregate / invariant / event thay đổi: `TrackedProject` không thêm trường. Invariant mới: `AddProject` chỉ thêm hàng `source = app` chưa lấy mốc, hoặc theo dõi lại hàng đã bỏ (lấy mốc lại, `seq` giữ); không bao giờ thêm hàng trùng project đang theo dõi (so owner không phân biệt hoa thường); không gọi GitHub, không event. Poller không bao giờ chạy vòng khi không có project đang theo dõi; có project mới → vòng chạy ngay. Không event mới.
- Port mới hoặc đổi: `GitHubGateway.describeProject(project): ProjectDescription` (ADR-0010 bổ sung bởi ADR-0023). `PollScheduler` nhận `hasProjects`, thêm `wake()`. `TrackingRepository` không đổi (dùng `listProjects`, `listAllProjects`/`getProject`, `insertProject`, `reactivateProject` có sẵn).
- ADR cần viết: **ADR-0023 (Proposed)** `docs/architecture/adr/0023-add-project-from-ui.md`: `describeProject` (một lần gọi, mẫu 100 item), thêm project không gọi lại GitHub, poller luôn được dựng và thức dậy, quy tắc trùng/đã bỏ/config.

## UI (nếu có)
Chờ bước design. Ràng buộc cho designer (từ AC và luật web):
- `/onboarding`: một `h1` "Chưa có project nào"; wizard (`data-testid="wizard"`, `data-step`) + khối "Cách khác: thêm bằng file cấu hình" giữ testid 022 (Q-8). `/projects/new`: `PageLayout data-testid="add-project-page"`, h1 do designer chốt (vd. "Thêm project"), không có bước `env`.
- Bước trên search param `step` (`env|project|rules|confirm`) và `url`; chỉ báo bước hiện tại (`aria-current="step"`).
- Testid tối thiểu (hợp đồng khi khoá): `wizard-step-env`, `wizard-env-github` (`data-state` ok|fail|checking|never), `wizard-env-claude` (`data-state`), `wizard-env-claude-warning`, `wizard-env-recheck`, `wizard-next`, `wizard-back`, `wizard-step-project`, `wizard-project-url`, `wizard-project-inspect`, `wizard-project-summary`, `wizard-project-error` (`data-error-code`: `invalid_url` | `wrong_host` | `not_project_url` | `already_tracked` | `project_not_found` | `github_failed` | `unknown`), `wizard-step-rules`, `wizard-rules-field` (select hoặc radio group), `wizard-rules-field-none`, `wizard-rules-option` (`data-option` = tên option), `wizard-step-confirm`, `wizard-confirm`, `wizard-confirm-baseline-note`, `wizard-add`, `wizard-add-error`, `backlog-add-project`, `add-project-page`.
- State: kiểm môi trường đang chạy (`aria-busy`), inspect đang chạy (nút disabled + "Đang kiểm…"), add đang chạy; lỗi `role="alert"`; tên project và option tiếng Nhật gắn `lang="ja"`? — tên do người dùng đặt, có thể Việt/Nhật/Anh: hiển thị nguyên văn, text thuần (không markdown, không HTML); không gắn `lang` trừ khi designer có quy tắc.
- Copy lỗi tạm (designer chốt): `invalid_url` "Không đọc được URL. Dán URL đầy đủ của project, dạng https://{GH_HOST}/orgs/<org>/projects/<số>."; `wrong_host` "URL không thuộc máy chủ GitHub app đang dùng ({GH_HOST}). Máy chủ đặt bằng biến môi trường GH_HOST khi chạy app."; `not_project_url` "Đây không phải URL của một project. URL project có dạng …/orgs/<org>/projects/<số> hoặc …/users/<user>/projects/<số>."; `already_tracked` "Project này đã được theo dõi (#{seq})." + (source config) "Project được khai báo trong config.json." + link `/backlog?project={seq}`; `project_not_found` "Không tìm thấy project, hoặc tài khoản gh ({login}) không có quyền xem project này."; `github_failed` → `githubReasonHint(reason, GH_HOST)`.
- Không thêm mục sidebar. `nav-backlog.activeOn` thêm `/projects/new`.

### UI đã chốt (GATE 2, 2026-12-02)
Không có canvas (phiên không truy cập được Design Artifact); đặc tả text thay canvas. Chỉ token; không mã màu. Implementer chụp ảnh tự kiểm (sáng/tối, rộng/hẹp).

**Khung wizard (cả hai route):** `section data-testid="wizard" data-step="env|project|rules|confirm" data-flow="onboarding|add" aria-labelledby=<h2 bước>`; viền `--border`, `--radius-lg`, padding `--space-6`, rộng tối đa `--measure`. Thanh bước `ol aria-label="Các bước thêm project"`, mỗi `li data-step data-status="done|current|upcoming"`, bước hiện tại `aria-current="step"`; không bấm nhảy bước; vòng số 24px (current nền `--ai` chữ `--on-ai`; done nền `--ai-soft` + IconCheck + sr-only "(đã xong)"; upcoming viền `--border-strong`). Tên bước: **Môi trường · Project · Cột đã đóng · Xác nhận** (`/projects/new`: 3 bước, đánh số từ 1). Tiêu đề bước `h2.t-title-section tabIndex=-1`; đổi bước → focus h2 mới + `scrollIntoView({block:"nearest"})` (mở/tải lại trang không cướp focus). Chân: `wizard-back` (secondary, trái; không có ở bước đầu) và `wizard-next` / `wizard-add` (primary, phải). Search param `step` (sai → bước đầu; `env` sai ở `/projects/new`), `url` ghi lúc bấm Kiểm tra. Hẹp (≤ 899px): ẩn nhãn bước không hiện tại (giữ sr-only), padding `--space-4`, hàng URL wrap, `dl` một cột.

**`/onboarding`:** `PageLayout data-testid="onboarding-page"`, một h1 trong thân `.t-title-page` "Chưa có project nào"; dẫn: "App đang chạy nhưng chưa theo dõi project GitHub nào. Thêm project đầu tiên ngay tại đây: kiểm môi trường, dán URL project rồi chọn cột đã đóng. Lần quét đầu chỉ lấy mốc, không báo hay dịch issue cũ." Dưới là wizard; chỉ ở bước env thêm khối "Cách khác".

*Bước env* (`wizard-step-env`): h2 "Kiểm tra môi trường"; dẫn "App dùng `gh` để đọc board và Claude CLI để dịch. Cần `gh` chạy được mới đi tiếp được." Hai hàng `wizard-env-github` / `wizard-env-claude` (`data-state="never|checking|ok|fail"`, `data-reason` khi fail), badge dùng lại `githubBadge`/`claudeBadge` của `/status`; github ok: Facts "Tài khoản", "Máy chủ (GH_HOST)"; fail: `githubProblem(reason, ghHost)` của status (câu lỗi + gợi ý + lệnh `<pre class="t-code">`, vd. not_authenticated "`gh` chưa đăng nhập vào `GH_HOST`" / "Chạy lệnh này trong terminal rồi bấm “Kiểm lại”:" / `gh auth login --hostname {host}`); luôn có dòng "Máy chủ GitHub lấy từ biến môi trường `GH_HOST` lúc chạy app. Muốn đổi máy chủ, đặt lại `GH_HOST` rồi khởi động lại app." Claude ok: "Phiên bản"; fail: `claudeProblem` của 009 + Facts "File cấu hình". Claude lỗi → `wizard-env-claude-warning` (Notice `variant="warning"` mới, `role="note"`): "Có thể tiếp tục" / "Project vẫn được thêm và quét; bản dịch sẽ lỗi tới khi sửa Claude CLI. Sửa xong, dịch lại các job lỗi ở trang Hàng đợi." Hàng hành động: `wizard-env-recheck` "Kiểm lại" (đang kiểm disabled + aria-busy, `role="status"` "Đang kiểm `gh` và Claude CLI…"), link `onboarding-status-link` "Xem chi tiết ở trang Tình trạng". Tự `POST /api/status/checks` một lần khi `environment.state="never"`. Lỗi `GET /api/status`: Notice error `wizard-env-error` "Không đọc được tình trạng môi trường" / "App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại." + "Thử lại". `wizard-next` "Tiếp tục" disabled khi gh ≠ ok; Claude lỗi vẫn bấm được.

*Bước project* (`wizard-step-project`): h2 "Dán URL project"; form noValidate (Enter submit): label "URL project", ô `wizard-project-url` (`type=url`, `aria-invalid`, `aria-describedby`), placeholder `https://{ghHost}/orgs/<org>/projects/<số>`; nút `wizard-project-inspect` "Kiểm tra" / "Đang kiểm…"; `role="status"` "Đang đọc project trên GitHub…" / "Đã tìm thấy project."; gợi ý "Mở board trên GitHub rồi chép URL trên thanh địa chỉ; URL có `/views/…` vẫn dùng được. Project cấp repo (`…/<owner>/<repo>/projects/<số>`) chưa hỗ trợ." Sửa ô → xoá tóm tắt/lỗi. Lỗi `wizard-project-error` (Notice error `role="alert"` `data-error-code` `data-reason`). Thành công `wizard-project-summary`: tên (title, null → `owner/number`), Facts "Project", "Loại" ("Tổ chức (org)" / "Người dùng (user)"), "Item trên board" (`{itemCount} item`), "Repo" (`itemCount > 100` → "Repo (trong 100 item đầu)"; `acme/web · 2 issue`, tối đa 5 dòng rồi "và {k} repo khác"; rỗng "Chưa có issue nào trong mẫu."); `inaccessible > 0`: "{n} item không có quyền xem. App bỏ qua các item này khi quét." `wizard-next` chỉ khi có tóm tắt.

*Bước rules* (`wizard-step-rules`): h2 "Chọn cột đã đóng"; dẫn "App coi issue là đã đóng khi issue bị đóng trên GitHub, hoặc khi nằm ở một cột bạn chọn dưới đây. Issue đã đóng không được dịch hay báo, kể cả comment mới." `fieldset data-testid="wizard-rules-field" data-value` (legend "Field trạng thái"): radio mỗi field single select `data-testid="wizard-rules-field-choice" data-field` (gợi ý kèm `StatusBadge neutral` "Gợi ý"), radio cuối `wizard-rules-field-none` "Không dùng field (chỉ coi issue đóng trên GitHub là đã đóng)"; board không có field: chỉ radio none (chọn sẵn) + "Board không có field chọn một (single select) nào, nên app chỉ dùng trạng thái đóng của issue." Fieldset cột (khi đã chọn field), legend "Cột coi là đã đóng trong “{field}”", checkbox `data-testid="wizard-rules-option" data-option` (lưới 2 cột ≥ 900px); có gợi ý: "Đã chọn sẵn theo tên cột thường gặp (Done, Closed, 完了…). Kiểm lại cho đúng board của bạn."; không chọn cột: "Chưa chọn cột nào: chỉ issue đóng trên GitHub được coi là đã đóng."; field không option: "Field này chưa có lựa chọn nào." Đổi field → áp gợi ý field mới; lựa chọn giữ khi qua lại bước 3↔4; kiểm URL khác → đặt lại. E2E kiểm field đang chọn bằng `data-value` hoặc radio checked (không `toHaveValue`).

*Bước confirm* (`wizard-step-confirm`): h2 "Xác nhận và thêm"; `dl data-testid="wizard-confirm"`: "Project" = title · `owner/number`; "Field trạng thái" = tên hoặc "Không dùng field"; "Cột đã đóng" = option nối ", " hoặc "Chỉ dùng trạng thái đóng của issue". `wizard-confirm-baseline-note` (Notice `role="note"`): "Lần quét đầu chỉ lấy mốc: issue đang có trên board sẽ không được báo hay dịch. Chỉ issue mới và comment mới từ sau lúc đó." Meta: "Sau khi thêm, app quét board ngay; danh sách ở Backlog hiện ra sau vài giây." và "Cột đã đóng chưa sửa được trong app. Muốn đổi sau này, khai báo project trong `config.json`." `wizard-add` "Thêm project" / "Đang thêm…" (Quay lại disabled khi đang gửi); lỗi `wizard-add-error`; thành công invalidate query, điều hướng `/backlog?project=<seq>`.

**Khối "Cách khác"** (chỉ bước env của `/onboarding`, luôn mở): `section`, border-top `--border-subtle`; h2 "Cách khác: thêm bằng file cấu hình"; dẫn "Dùng khi muốn khai báo nhiều project một lần, hoặc giữ cấu hình trong file để chép sang máy khác. App chỉ đọc file lúc khởi động." Ba bước của 022 (tiêu đề h3), giữ `onboarding-config-path`, `onboarding-restart-hint`; bước 2 "Thêm khối `projects`", `onboarding-config-sample` là mảng `projects` (`owner`, `ownerType`, `number`, `statusField`, `closedStatuses`) với câu dẫn "Thêm khoá `projects` vào object ngoài cùng của file, giữ nguyên các khoá đang có. Mỗi project là một phần tử. Nếu file đã có khoá `project` (một project), chuyển nó thành phần tử đầu của `projects`; không để cả hai. Thay phần trong `< >` bằng thông tin project của bạn:". Bỏ Notice "Kiểm tra môi trường" cũ (link status đã ở bước env).

**`/projects/new`:** `PageLayout data-testid="add-project-page"`, topbar h1 "Thêm project"; dẫn "Dán URL project Projects v2 để theo dõi thêm một board. Lần quét đầu chỉ lấy mốc, không báo hay dịch issue cũ."; wizard `data-flow="add"` 3 bước; bước đầu có link `wizard-cancel` "Huỷ" → `/backlog`; `nav-backlog` `activeOn` thêm `/projects/new`.

**`/backlog`:** link `backlog-add-project` "Thêm project" (+ `IconPlus` mới, màu `--ai`) bên phải đầu board; hiện khi đã quét và chưa quét; không render khi project-not-found / loading / error.

**Copy lỗi `wizard-project-error`** (`{host}` = `environment.ghHost`, chưa có thì `hostOfUrl(url)`):
| code | Tiêu đề | Gợi ý |
|---|---|---|
| invalid_url | Không đọc được URL. | Dán URL đầy đủ của project, dạng `https://{host}/orgs/<org>/projects/<số>`. |
| wrong_host | URL không thuộc máy chủ GitHub app đang dùng ({host}). | Máy chủ đặt bằng biến môi trường `GH_HOST` khi chạy app. Kiểm tra lại tên máy chủ trong URL. |
| not_project_url | Đây không phải URL của một project. | URL project có dạng `…/orgs/<org>/projects/<số>` hoặc `…/users/<user>/projects/<số>`. URL issue, repo hay project cấp repo không dùng được. |
| already_tracked | Project này đã được theo dõi (#{seq}). | config: "Project được khai báo trong `config.json`." · app: "Project đã được thêm trong app." + link `wizard-project-error-link` "Mở Backlog của project này" → `/backlog?project={seq}` |
| project_not_found | Không tìm thấy project. | Project không tồn tại, hoặc tài khoản `gh` ({login} / "đang dùng") không có quyền xem project này. Kiểm tra số project trong URL. |
| github_failed | Không đọc được project từ GitHub. | `githubReasonHint(reason, host)` (network: "Không kết nối được tới máy chủ GitHub. Kiểm tra mạng hoặc VPN rồi thử lại."); `projects_v2_unsupported` ghi đè trong `add-project-error.ts`: "Máy chủ GitHub không hỗ trợ Projects v2. Hỏi quản trị viên GHES về phiên bản máy chủ." |
| unknown | Không kiểm được project. | Lỗi không rõ. Thử lại; nếu vẫn lỗi, xem log của app. |

**`wizard-add-error`:** already_tracked: "Project này đã được theo dõi (#{seq})." / "Có thể project vừa được thêm ở tab khác." + link; invalid_url/wrong_host/not_project_url: "Không thêm được project." / "URL không còn hợp lệ. Quay lại bước Project và kiểm tra lại."; closed_without_field: "Không thêm được project." / "Đã chọn cột đóng nhưng chưa chọn field. Quay lại bước Cột đã đóng."; unknown: "Không thêm được project." / "Lỗi không rõ. Thử lại; nếu vẫn lỗi, xem log của app."

**Testid mới ngoài spec (chấp nhận):** `wizard-env-error`, `wizard-rules-field-choice` (`data-field`), `wizard-project-error-link`, `wizard-cancel`; `data-value` trên `wizard-rules-field`, `data-flow` trên `wizard`, `data-status` trên mục thanh bước. Primitive: Notice `variant="warning"`, `IconPlus`.

**Quyết định orchestrator ở GATE 2:** radio thay select cho field; bước env dùng `githubProblem`/`claudeProblem` của `/status` (cùng copy); mẫu cấu hình chuyển sang `projects` (013a AC-1 vẫn nhận `project` số ít, câu dẫn đã nói không để cả hai); câu dẫn bước rules sửa thành "…không được dịch hay báo, kể cả comment mới" cho đúng quy tắc close của 005b; giữ mọi phần thêm ngoài AC designer đề xuất.

## Ngoài phạm vi
- Sửa `CloseRule`, đổi tên, bỏ/xoá project đã thêm (016; story sửa quy tắc chưa có trong roadmap — đề xuất thêm). Listen/unlisten project (018). Quy tắc báo + chu kỳ poll theo project (014). Glossary theo project (015).
- Nhập `GH_HOST` từ UI (user chốt: biến môi trường). Hướng dẫn cài `gh`/Claude CLI (021).
- Cho phép thiếu file `config.json` (Câu hỏi 6, khuyến nghị giao 021).
- Ghi project vào `config.json` (wizard chỉ ghi DB).
- Liệt kê đủ repo của board lớn (chỉ mẫu 100 item đầu); hiện field không phải single select; chọn field theo `optionId` (giữ so tên như 005b).
- Kiểm lại project với GitHub ở bước "Thêm" (AddProject không gọi GitHub).
- Gộp project trùng do owner khác hoa/thường giữa `config.json` và hàng có sẵn (wizard chặn trùng; config vẫn so chính xác như 013a).

## Câu hỏi mở
Mọi câu có khuyến nghị; orchestrator chốt ở GATE 1.
1. [x] Bước môi trường thất bại có cho đi tiếp không? **Khuyến nghị: `gh` lỗi → chặn "Tiếp tục"; Claude CLI lỗi → cho đi tiếp kèm cảnh báo.** Lý do: bước 2 gọi `gh` nên chắc chắn lỗi nếu `gh` hỏng; lấy mốc và quét không cần Claude, còn job dịch lỗi thì có `/status` + Dịch lại, chặn sẽ bắt người dùng sửa Claude trước khi kịp lấy mốc.
2. [x] Nút "Thêm project" khi đã có project: làm trong 013b không, đặt ở đâu? **Khuyến nghị: làm trong 013b, một lối vào duy nhất: link `backlog-add-project` ở đầu board trên `/backlog` → route `/projects/new` (bước 2–4).** Lý do: dùng lại cùng component wizard nên chỉ thêm một route + một link (XS), roadmap ghi rõ "dùng lại bước 2–4"; backlog là màn "theo board" nên người dùng tìm ở đó; không thêm mục sidebar (009/008 khoá danh sách link sidebar). `/status` không thêm (khối Poll chỉ liệt kê khi ≥ 2 project). Đây là **đường cắt đầu tiên** nếu implement vượt M → 013c.
3. [x] Thay màn tĩnh 022 đến mức nào? **Khuyến nghị: giữ h1 và khối "Cách khác: thêm bằng file cấu hình" hiển thị ở bước đầu (Q-8), không re-lock 022.** Lý do: tránh đổi hợp đồng đã khoá; khối này vẫn có ích (khai báo nhiều project một lần, giữ cấu hình trong file để sao lưu/chép sang máy khác). Re-lock chỉ khi user muốn màn gọn hơn.
4. [x] Thêm project lúc đang chạy: đợi chu kỳ sau hay quét ngay? **Khuyến nghị: quét ngay bằng `PollScheduler.wake()` (chạy một vòng đầy đủ; đang chạy thì thêm một vòng ngay sau).** Lý do: người dùng thấy kết quả trong vài giây; một vòng thêm ≈ 3 lần gọi `gh` cho mỗi project, GHES tắt rate limit (ADR-0010); dùng lại `PollRound` nên không có hai chu kỳ chạy chồng (giữ giả định tuần tự của 013a). Phương án chạy riêng chu kỳ của project mới cạnh vòng đang chạy bị loại vì phá giả định tuần tự.
5. [x] Repo hiện ở bước 2 lấy từ đâu? **Khuyến nghị: mẫu 100 item đầu trong cùng query `describeProject` (một lần gọi `gh`), UI ghi "trong 100 item đầu" khi `itemCount > 100`.** Lý do: mục đích là nhận ra đúng board, không cần đủ; quét đủ tốn ~3 lần gọi và lặp việc của lần lấy mốc ngay sau đó. `ProjectV2.repositories` (repo liên kết) không dùng vì nhiều board không liên kết repo.
6. [x] Thiếu file `config.json` có cho chạy không (ADR-0021 "Để mở")? **Khuyến nghị: không đổi trong 013b, giao 021.** Lý do: lần cài đầu vẫn phải tạo thư mục dữ liệu và file cấu hình Claude CLI bằng tay (021 hướng dẫn), tạo thêm `{}` không đáng kể; đổi sẽ sửa AC unit của 005c/022 và dòng `[startup] config=<path>` đang chỉ đường cho người dùng; giữ 013b ở cỡ M.
7. [x] `POST /api/projects` có gọi lại GitHub để kiểm field/option và lấy tên không? **Khuyến nghị: không.** Lý do: vừa kiểm ở bước 2 (vài giây trước); field sai vẫn an toàn (`[poll] … warn=status_field_missing`, 005b); tên project được chu kỳ đầu (chạy ngay nhờ `wake`) ghi; bỏ được một nhánh lỗi GitHub ở bước cuối.
8. [x] Project đã bỏ khỏi config rồi thêm lại bằng wizard: hàng mới hay theo dõi lại hàng cũ? **Khuyến nghị: theo dõi lại hàng cũ (`seq` giữ, `source = app`, lấy mốc lại).** Lý do: đúng 013a Q-5 (không báo/dịch dồn phần vắng mặt), dữ liệu issue và số hiệu trong log cũ còn khớp; tạo hàng mới sẽ trùng `id` (khoá chính).
9. [x] Gợi ý field và option "đã đóng" mặc định? **Khuyến nghị: theo `suggestCloseRule` (Q-3): field tên "Status"/"ステータス"/"状態", option trong danh sách tên phổ biến Anh/Nhật; không khớp thì "Không dùng field".** Lý do: board tiếng Nhật thật đã thấy field Status 6 option (spike Lần 4) nhưng tên option chưa biết; gợi ý sai chỉ là mặc định, người dùng thấy và sửa ở bước 3; không khớp thì an toàn nhất là chỉ dùng `state` (không bỏ sót nội dung).

## Bảng kiểm Windows (AC-17, user chạy tay, ghi vào `docs/spikes/diagnose.md` mục "Kiểm wizard thêm project (013b)")
Chỉ chép lại dòng trạng thái và số đếm (không owner, không title, không URL).
1. **Khởi động chưa có project:** `dataDir` mới (hoặc bản sao) với `config.json` = `{}`. `pnpm start` → `[projects] SYNC active=0 …`, `[poll] IDLE no_project`. Mở `http://localhost:4317` → `/onboarding`, bước môi trường: `gh` OK có login, Claude CLI OK.
2. **Kiểm project thật:** dán URL project copy từ thanh địa chỉ trình duyệt (thường có `/views/<k>`) → thấy tên board, field Status với đủ option, mẫu repo. Log: `[projects] INSPECT OK fields=<n> items=<n> ms=<n>`. Ghi `fields`, `items`, `ms`. So `items` với `github-check` cùng board (`issues` + các số `skipped`); lệch → báo. (Kiểm chứng `fields(first:)`, `options { name }`, `items.totalCount` trên GHES 3.20; nếu `INSPECT FAIL reason=bad_output` → chạy `github-check … --raw` và báo.)
3. **Thêm:** chọn cột đóng, bấm "Thêm project" → `[projects] ADD project=1 reactivated=0`, ngay sau (không đợi chu kỳ) `[poll] BASELINE project=1 issues=<n> …`. Không toast. `/backlog` hiện danh sách sau vài giây (tải lại nếu cần), số `backlog-count-open + backlog-count-closed` = `issues=` của dòng BASELINE.
4. **Khởi động lại:** `[projects] SYNC active=1 added=0 updated=0 removed=0` (hàng `app` không bị bỏ), `[poll] OK project=1 …` (không phải BASELINE).
5. **Thêm project thứ hai:** từ `/backlog` bấm "Thêm project", dán URL board thứ hai → `[poll] BASELINE project=2 …` ngay sau dòng `ADD`. Dán lại URL board thứ nhất → báo "đã được theo dõi (#1)", log `[projects] INSPECT DUPLICATE project=1`.
6. **Lỗi:** URL sai máy chủ (vd. `https://github.com/orgs/x/projects/1`) → báo sai máy chủ, `INSPECT INVALID reason=wrong_host`; số project không tồn tại → "Không tìm thấy project…", `INSPECT FAIL reason=project_not_found`; (nếu tiện) tắt VPN → `reason=network`.
7. **Project của user** (nếu có board dạng `/users/<tên>/projects/<n>`): kiểm được như org.
8. **Issue mới sau khi thêm:** thêm một issue thử vào board vừa thêm → toast "Issue mới · <tên board>" trong một chu kỳ.
9. **`app.log`:** các dòng `[projects] INSPECT/ADD` có trong `<dataDir>/logs/app.log`.

## Cần kiểm chứng
- GHES 3.20: `ProjectV2.fields(first: 100)` trả union có `ProjectV2SingleSelectField { name options { name } }`; `items(first: 100) { totalCount }`; project không có quyền đọc trả `projectV2: null` + lỗi `NOT_FOUND` (phân loại `project_not_found`, không phải `process_failed`). Cách kiểm: bảng kiểm bước 2, 6. Trong lúc chờ, contract test khoá theo tài liệu schema GitHub.com.
- URL project GHES có dạng `/orgs/<o>/projects/<n>` và `/users/<u>/projects/<n>` (và `/views/<k>` khi copy từ trình duyệt). Cách kiểm: bước 2, 7. Dạng khác → `not_project_url`, báo lại để mở rộng `parseProjectUrl`.
- `wake()` từ handler HTTP chạy vòng trong cùng process trong khi server đang phục vụ: vòng là async (`gh` là process con) nên không chặn HTTP; kiểm bằng AC-9 + bảng kiểm bước 3.

## Kế hoạch implement
(TDD, mỗi bước một commit. Lượt implementer 1: bước 1–6; lượt 2: bước 7–9.)
1. **Domain Tracking:** `parse-project-url.ts`, `suggest-close-rule.ts` (`suggestCloseRule`, `toCloseRule`), `sameProjectRef` (AC-1, AC-2).
2. **Port + fake + adapter:** `ProjectDescription` + `describeProject` trong `github-gateway.port.ts`; `FakeGitHub.describeProject` (tồn tại ⇔ `org:fake/1` hoặc đã `seedBoard`); `fake-gh.mjs` thêm `DescribeProject`; contract test chung; `GhCliGateway.describeProject` (query Q-2, schema zod, mẫu repo) (AC-3). Cập nhật `docs/architecture/testing-harness.md` (FakeGitHub mô tả project).
3. **Use case:** `InspectProject`, `AddProject` + `projects-line.ts` (AC-4, AC-5, AC-7); thêm ca cho `SyncConfiguredProjects` (AC-6).
4. **Scheduler:** `PollScheduler` `hasProjects` + `wake()` + nằm im (AC-8); giữ `formatPollIdleLine`.
5. **Composition root + lifecycle:** nhánh thật luôn dựng `PollRound`/`PollRecorder`/`PollScheduler`; `Deps.inspectProject`, `Deps.addProject` (log + `wake`); fake dùng cùng use case, không wake (AC-9). Sửa unit 022 AC-3 (`pollCycle` có mặt). Chạy toàn bộ e2e đã khoá: phải xanh không sửa spec.
6. **HTTP:** `POST /api/projects/inspect`, `POST /api/projects` qua `createApiRouter` (`write`), zod body, bảng mã ở Q-6; cập nhật `api-route.test.ts`, `app.test.ts` (AC-10).
7. **Web — feature `add-project`:** `api.ts` (DTO, mutation inspect/add, invalidate `onboarding`/`status`/`backlog`), hàm thuần (`wizard-step.ts`, `rules-form.ts`, `env-gate.ts`, `add-project-error.ts`) + test, component wizard theo mục UI sau design. Bước `env` dùng dữ liệu môi trường qua `features/status/index.ts` (hoặc đưa phần hiển thị dùng chung xuống `tools/translator/shared/` nếu ≥ 2 feature cần).
8. **Web — route + lối vào:** `OnboardingPage` = h1 + wizard (4 bước) + khối "Cách khác" giữ testid 022 (Q-8); route `/projects/new` (`validateSearch` `step`, `url`) dùng wizard 3 bước; `backlog-add-project` ở đầu board; `nav-backlog.activeOn` thêm `/projects/new`; `router.test.ts` khoá URL mới. Chạy e2e 013b + toàn bộ e2e đã khoá.
9. **Docs:** `CLAUDE.md` (câu trạng thái: wizard 013b), `docs/spikes/diagnose.md` mục "Kiểm wizard thêm project (013b)" = bảng kiểm, `docs/domain/bounded-contexts/tracking.md` (bỏ chữ draft khi xong), roadmap ✅.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-02 | Analyst viết spec draft: 17 AC (10 unit, 6 e2e, 1 thủ công), Cần UI: có. 9 câu hỏi mở, đều có khuyến nghị. Phát hiện nhánh thật nằm im vĩnh viễn nếu khởi động không có project → `PollScheduler.wake()`. Giữ hợp đồng 022 (không re-lock). Cập nhật `ubiquitous-language.md`, `bounded-contexts/tracking.md`; ADR-0023 Proposed. Cỡ M (cận trên), đường cắt: 013c "Thêm project khi đã có project" |
| GATE 1 | 2026-12-02 | Orchestrator duyệt (user giao toàn quyền). Chốt cả 9 khuyến nghị. Điểm quan trọng chấp nhận: nhánh thật luôn dựng `PollRound` + `PollScheduler` có `wake()` (nếu không, project thêm bằng wizard khi khởi động không có project sẽ không bao giờ được quét tới lần khởi động sau) → đổi assert unit 022 AC-3 (unit không khoá). Giữ h1 + khối file cấu hình của 022 để không relock. Làm luôn lối vào "Thêm project" (`/projects/new` từ `/backlog`), đường cắt sang 013c nếu vượt M |
| 2 Design | 2026-12-02 | Designer không truy cập được Design Artifact → đặc tả text (mục "UI đã chốt"). Orchestrator duyệt GATE 2; quyết định ghi cuối mục UI |
| 3 E2E | 2026-12-02 | 7 test (AC-11…16, AC-13 hai test) trong `e2e/specs/013b-project-wizard.spec.ts`, không thêm harness. Cả 7 đỏ vì thiếu wizard/testid. Orchestrator duyệt GATE 3, `pnpm e2e:lock` |
| 4 Implement | 2026-12-03 | Hai lượt implementer: backend bước 1–6 (3ef8d6e…5a09690; đổi assert unit 022 AC-3 + 013a AC-5 vì nhánh thật luôn dựng PollScheduler), web + docs bước 7–9 (d320cbf, 330f902, 0d312d3, 9f39592; lượt 2 bị ngắt một lần vì giới hạn API rồi tiếp tục). Chấp nhận: bộ chọn board hiện cả khi board chưa quét (cần cho AC-15), Notice `flush`, key onboarding chuyển sang `shared/`, testid phụ `wizard-env-*` |
| 5 Verify | 2026-12-03 | Orchestrator chạy `pnpm verify`: exit 0, 1549 unit, lock OK (12 file), 123 e2e |
| 6 Review | 2026-12-03 | APPROVE, không must-fix. Should-fix: `PollScheduler.hasProjects()` ngoài `try` → lỗi SQLite thành unhandled rejection làm chết process → sửa: in `[poll] FAIL internal`, không ghi PollRecord, hẹn vòng sau. Nit đã sửa: xoá `wizard-add-error` khi đổi bước, tiền tố `[projects]` trong `apps/app/src/CLAUDE.md`, lưu ý hoa/thường owner trong bảng kiểm. Ngoại lệ chấp nhận: `AddProjectWizard` gọi hook dữ liệu (wizard dùng chung cho hai Page) thay vì Page |
| 7 PR | 2026-12-03 | `pnpm verify` xanh (1550 unit, 123 e2e, lock OK). Spec done, roadmap ✅. ADR-0023 giữ Proposed tới khi user chạy bảng kiểm Windows AC-17 |
