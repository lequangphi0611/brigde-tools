# Chạy `diagnose` trên máy công ty

Máy công ty không push ngược lại được và không được mang dữ liệu ra ngoài. `diagnose` chỉ in trạng thái, phiên bản, số đếm, thời gian và mã lỗi, nên **gõ lại các dòng đó** cho Claude là đủ. Đừng gửi output của `--raw`: nó có thể chứa hostname hoặc owner, chỉ dùng để tự đọc.

## Chuẩn bị

1. Tải zip của repo, giải nén. Không cần `pnpm install`, chỉ cần Node ≥ 22 và `gh`. Riêng mục `ai-check` (gọi thử LiteLLM bằng base URL + key đã lưu của app, 072) cần `pnpm install` (hoặc chạy ở thư mục bản cài); thiếu thì dòng `ai-check SKIP needs_pnpm_install`, phần còn lại vẫn chạy.
2. `gh auth login --hostname <host GHES>`. Token phải có scope `read:project`: `gh auth refresh -s read:project --hostname <host>`.
3. (Tuỳ chọn) chép `config/claude-cli.example.json` → `config/claude-cli.local.json`, sửa `command` thành đường dẫn tuyệt đối tới `claude.exe`. Không có file này thì `diagnose` tìm `claude` trong PATH.

## Chạy (PowerShell, ở thư mục repo)

```powershell
$env:GH_HOST = "<host GHES>"
node scripts/diagnose/index.mjs --owner <org> --number <số project>                # GitHub + claude -p
node scripts/diagnose/index.mjs --owner <org> --number <n> --scheduler --toast     # thêm Task Scheduler + toast
```

- Project của user thay vì org: thêm `--owner-type user`. Số project nằm trong URL `.../orgs/<org>/projects/<n>`.
- `--scheduler` tạo một task tạm, chạy lại phần Claude trong ngữ cảnh Task Scheduler, rồi tự xoá task. Có thể có cửa sổ console bật lên.
- `--toast` hiện một toast thử và hỏi y/n.
- `--skip-claude` để bỏ qua phần Claude, `--skip-ai` để bỏ qua mục `ai-check`, `--raw` để xem lỗi gốc (chỉ tự đọc). Với `--scheduler`, hai cờ này cũng áp cho lượt chạy trong task: `--scheduler --skip-claude` chỉ kiểm LiteLLM trong task, không tốn lượt Claude.

## Đọc kết quả

| Dòng | Ý nghĩa nếu không OK |
|---|---|
| `scope WARN` | Thiếu `read:project`, query Projects v2 sẽ lỗi `SCOPE_MISSING` |
| `projectsV2 FAIL PROJECTS_V2_UNSUPPORTED` | Bản GHES chưa có Projects v2, phải xem lại toàn bộ cách theo dõi |
| `updated: FAIL ARG_QUERY_UNSUPPORTED` hoặc `server bỏ qua filter` | Poller phải lấy hết item rồi lọc phía client |
| `filter miss FAIL` | Có issue cập nhật (comment…) mà `item.updatedAt` không đổi nên filter bỏ sót → không dùng filter `updated:` làm nguồn chính; phải so `Issue.updatedAt` phía client |
| `filter basis` | Filter dựa trên updatedAt của item hay của Issue. App theo dõi `Issue.updatedAt`: nếu filter dựa trên item thì chỉ dùng nó để thu hẹp, vẫn phải so lại `Issue.updatedAt` |
| `updated time` | Server có hiểu giờ/phút không. Không hiểu thì chỉ lọc được ở mức ngày |
| `item scan` | `FAIL`: không quét được toàn bộ item (mã lỗi). `OK`: `pages`, `items`, `issues`, `pr`, `draft`, `noaccess`, `ms` = chi phí **một chu kỳ poll** của 005b (số lần gọi `gh` = `pages`) → chọn chu kỳ poll mặc định. Thêm: `closed` (số Issue có `state` CLOSED), `statusField` (`found` = project có field tên `--status-field`, mặc định `Status`; `missing` = không có field đó, kiểm lại tên; `unsupported` = GHES không nhận `fieldValueByName`/`field(name:)`, phép đo chạy lại không có Status), `statusSet` (số item có giá trị Status), `statusOptions` (số optionId khác nhau). Không in tên field hay tên giá trị. Dùng để chốt cách poller nhận issue "đóng" (state CLOSED hoặc Status thuộc danh sách cấu hình) ngay trong pha quét |
| `gql stdin` | `FAIL <mã>`: `gh api graphql --input -` (JSON `{query, variables}` qua stdin) không chạy → adapter dùng `-f query=… -F …` (đã chạy được ở dòng `projectsV2`), id đi inline. `OK ms=…` → adapter dùng stdin |
| `comments WARN … newerComment=N` | N > 0: comment mới KHÔNG làm `Issue.updatedAt` đổi → thiết kế 005b (phát hiện comment mới) sai, **báo lại trước khi làm tiếp** |
| `comments` | `issues` (số Issue lấy được), `withComments`, `maxComments`, `over100` (số issue hơn 100 comment → phải phân trang comment; 0 = ít cần), `newerComment` (phải 0), `editedComment` (comment cuối được sửa sau `Issue.updatedAt`; chấp nhận được), `batches`, `batchMs` (trung bình mỗi lô 25 id), `batchMsMax` → chọn `DETAIL_BATCH` |
| `gql partial` | `nodes(ids:[thật, giả])`: `exit=<mã gh> stdoutJson=yes\|no data=<số node không null> errors=yes\|no`. `exit=1 stdoutJson=yes data=1` → dùng `data` và coi `null` là id mất (giả định hiện tại). `stdoutJson=no` → `gh` bỏ stdout khi có lỗi, adapter phải chia nhỏ lô để cô lập id hỏng. `exit=0` → server không coi id hỏng là lỗi |
| `claude -p FAIL NOT_FOUND` | `command` không spawn được (shim npm không đuôi, alias PowerShell). Dùng `--write-config` hoặc sửa config, xem README |
| `claude path FAIL` | `command` đang trỏ tới `.cmd`/`.ps1`. Cần trỏ tới `claude.exe`, hoặc `node` + `cli.js` |
| `claude -p FAIL UNKNOWN_FLAG --x` | Bản Claude CLI đang cài không có cờ đó, ADR-0003 cần chỉnh |
| `claude cfg FAIL … chứa cờ --x` | Config có cờ mà app tự đặt hoặc cấm (cấp tool, bỏ quyền…). Xoá cờ đó khỏi `args` |
| `scheduler FAIL task không chạy xong …` | Task con không xong trong hạn chờ (60s + `timeoutSeconds` nếu chạy phần Claude, + 60s nếu chạy `ai-check`, + 120s). Các dòng `[sched]` phía trên cho biết nó dừng ở bước nào. `0x41301` = vẫn đang chạy (chậm), `0x41303` = chưa từng chạy (GPO/quyền logon), `0x80070002` = không thấy node/script, `1` = crash hoặc có FAIL |
| `[sched] …` | Kết quả của cùng phép thử khi chạy qua Task Scheduler (khác PATH, khác môi trường) |
| `ai-check OK\|WARN\|SKIP\|FAIL …` | (072) Dòng của lệnh `pnpm -s ai-check`, in lại nguyên văn: provider đang chọn, kết quả `GET /v1/models` bằng credential đã lưu (`api=ok listed=yes\|no`, `not_configured reason=…`, `key_rejected status=401`, `unreachable network=<kind> cause=<mã>`…), `ms`, dấu vân base URL `hash` (8 hex, so với trang Cài đặt AI), tên biến CA/proxy có mặt (`tlsEnv`, `proxyEnv`, `systemCa`), nguồn `data`. `WARN listed=no` = model đã lưu không có trong danh sách. `SKIP needs_pnpm_install` = chưa `pnpm install`. `FAIL storage:<mã>` = không mở được `app.db` (chỉ đọc). `FAIL spawn:<timeout\|mã>` = lệnh con không chạy được/quá 60 s. `FAIL no_output exit=<n>` = lệnh con thoát mà không in dòng trạng thái. `FAIL bad_args`/`FAIL data_dir_invalid` = tham số sai (exit 2), `FAIL internal` = lỗi lạ. Mở `app.db` chỉ đọc khi service không chạy vẫn có thể để lại `app.db-wal`/`app.db-shm` cạnh `app.db` (SQLite không xoá được khi chỉ đọc); `app.db` không đổi, hai file này vô hại. Dòng `ai-check INFO hint …` kèm `unreachable`: tên biến cần đặt |
| `[sched] ai-check …` | (072) Cùng phép thử LiteLLM trong task tạm. Terminal OK mà `[sched]` FAIL `unreachable` → biến CA/proxy chỉ có ở phiên PowerShell, chưa ở mức user: xem `docs/operations/README.md` (biến CA/proxy cho service) |
| `node:sqlite file FAIL bước "…": <mã>` | Không tạo/ghi/bật WAL trong thư mục dữ liệu (`dataDir`). Mã như `EPERM`, `SQLITE_CANTOPEN`, `JOURNAL_DELETE` (ổ không hỗ trợ WAL, vd chia sẻ mạng). Dòng chỉ ghi nguồn đường dẫn (`APP_DATA_DIR`/`LOCALAPPDATA`/`fallback`), không ghi đường dẫn. Dùng `APP_DATA_DIR` để đổi chỗ. Không mở `app.db` thật |
| `node:sqlite file WARN bước "dọn file tạm"` | Ghi/đọc được nhưng xoá `diagnose-*.db` (và `-wal`/`-shm`) không được: nghi antivirus/khoá file. Ghi lại mã lỗi để quyết định story thử lại khi khởi động |
| `[sched] LOCALAPPDATA INFO unset` | Task Scheduler chạy không có `LOCALAPPDATA`; app dùng fallback `<homedir>\AppData\Local` (vẫn đúng chỗ) |
| `node:sqlite FAIL` | Không dùng được SQLite có sẵn trong Node → xem lại ADR-0004 (better-sqlite3) |
| `sched toast FAIL` | Toast gửi từ process nền không hiện → xem lại ADR-0005 |
| `toast click FAIL` | Cần cách toast khác, đưa vào ADR-0005 |

### Bốn dòng đo cho adapter GitHub (005a, bước 1)

Chạy khi có `--owner` và `--number` (cần `projectsV2 OK`), sau các dòng `filter …`/`updated time`. Chỉ chạy lệnh đọc, không ghi gì lên GitHub. Dòng `gql partial` cố ý gửi một id không tồn tại (id thật đổi ký tự cuối); lỗi đó là phép thử, không phải sự cố.

```powershell
$env:GH_HOST = "<host GHES>"
node scripts/diagnose/index.mjs --owner <org> --number <n> --skip-claude            # thêm --status-field <tên> nếu field không tên "Status"
```

Mẫu output (số liệu minh hoạ):

```
item scan        OK    pages=3 items=286 issues=278 pr=5 draft=3 noaccess=0 closed=120 statusField=found statusSet=270 statusOptions=5 ms=4100
gql stdin        OK    ms=700
comments         OK    issues=278 withComments=190 maxComments=31 over100=0 newerComment=0 editedComment=2 batches=12 batchMs=2400 batchMsMax=3100
gql partial      INFO  exit=1 stdoutJson=yes data=1 errors=yes
```

Gõ lại cả 4 dòng (chỉ có số đếm, mã và thời gian). Cách đọc để chốt thiết kế:

| Quyết định | Đọc ở đâu |
|---|---|
| Chu kỳ poll mặc định | `item scan ms` (và `pages`): chu kỳ phải lớn hơn nhiều lần `ms` |
| `DETAIL_BATCH` | `comments batchMs`/`batchMsMax` (lô 25 id, chỉ lấy comment cuối). `batchMsMax` gần 60 s (timeout mỗi lần gọi) → giảm lô; thấp → có thể tăng. Lô thật còn lấy body + tối đa 100 comment nên nặng hơn: chừa dư |
| Cách truyền query | `gql stdin`: `OK` → `--input -`; `FAIL` → `-f query=… -F …` |
| Lỗi một phần | `gql partial`: xem bảng trên |
| Phân trang comment | `comments over100`: AC-4 vẫn giữ; 0 nghĩa là nhánh phân trang hiếm khi chạy |
| Giả định cốt lõi | `comments newerComment` phải bằng 0 |

## Dịch thử một issue (003b)

Kiểm lõi dịch M1 (`claude -p` + cache SQLite) trên một issue thật mà không cần poller. Khác `diagnose`, lệnh này cần `pnpm install` (dùng `tsx` và `node:sqlite`, Node ≥ 22.13).

1. Xuất issue ra file bằng **`cmd /c`** (giữ nguyên byte; `>` của PowerShell 5.1 có thể làm hỏng tiếng Nhật thành `?` trước khi vào file):
   ```
   cmd /c "gh issue view <số> --repo <owner/repo> --json title,body > issue.json"
   ```
   Ghi chú: file do `>`/`Out-File` của PowerShell (UTF-8 có BOM, UTF-16LE) vẫn đọc được, nhưng nếu tiếng Nhật đã hỏng thì script không cứu được.
2. Chạy bằng `pnpm -s` (`-s` tắt banner `> …` mà pnpm in ra stdout, có đường dẫn tuyệt đối và tên file; nếu quên `-s` thì **không gõ lại các dòng `>` đó**). Phải đứng trong thư mục repo (thư mục gốc, hoặc thư mục con không có `package.json` riêng); không chạy từ `apps/app`. Đường dẫn tương đối tính theo thư mục đang đứng; file ở ngoài repo thì truyền đường dẫn tuyệt đối.
   ```
   pnpm -s translate-issue issue.json
   pnpm -s translate-issue issue.json --config <path> --out vi.txt
   ```
   `--config` mặc định `config/claude-cli.local.json` (cùng file `diagnose` dùng). `--out` ghi bản dịch ra file UTF-8 có BOM, khi đó màn hình chỉ có dòng trạng thái. Chạy lại lần hai để thấy cache.
3. Dòng cuối là **dòng trạng thái**, chỉ gồm mã, số đếm và thời gian. **Chỉ gõ lại dòng này** cho Claude; đừng gửi bản dịch hay đường dẫn.

```
translate-issue OK enc=utf8 jaChars=120 srcChars=200 segments=2 hits=0 misses=2 engine=called ms=8000 cache=ok data=LOCALAPPDATA tmpLeft=0
```

| Trường | Ý nghĩa |
|---|---|
| `enc` | Encoding của file: `utf8`, `utf8-bom`, `utf16le-bom` |
| `jaChars` | Số ký tự kana/kanji. **0 với issue tiếng Nhật = file đã hỏng encoding**, xuất lại bằng `cmd /c` |
| `srcChars`, `segments` | Độ dài và số đoạn có chữ cần dịch (title, body) |
| `hits` / `misses` | Số đoạn trúng / trượt cache. Lần hai phải là `hits=2 misses=0 engine=skipped` |
| `engine` | `called` nếu có gọi `claude -p`, `skipped` nếu cache đủ |
| `ms` | Thời gian dịch (không gồm mở DB) |
| `cache` | `ok` hoặc `warn:<engineVersion\|lookup\|store>[/sqlite=<mã>]` (cache lỗi nhưng vẫn dịch) |
| `data` | Nguồn của `dataDir` (không in đường dẫn) |
| `tmpLeft` | Số thư mục `ghit-ai-*` còn trong thư mục tạm (theo dõi EPERM, chỉ đếm) |

Lỗi: `FAIL <mã>`. Exit 2 là đầu vào sai (`usage`, `input_not_found`, `input_unreadable`, `input_encoding`, `input_not_json`, `input_bad_shape`, `data_dir_invalid`); exit 1 là `storage:<lý do>`, `translate:<lý do>` (kèm `detail=`), `output_write`, `internal`. `translate:not_configured` nghĩa là `--config` thiếu hoặc sai; xem `detail=` và `field=`: `config_missing` (không có file), `config_not_json`, `config_invalid field=<key>` (key sai kiểu hoặc ngoài khoảng, vd `timeoutSeconds` 10–1800, `concurrency` 1–4, `maxInputChars` 100–200000), `forbidden_flag field=args` (cờ cấm trong `args`), `command_cmd_bat field=command` (Windows không nhận `.cmd`/`.bat`). Dòng `claude cfg FAIL` của `diagnose` cũng nêu trường và khoảng hợp lệ. Stderr có thể có `ExperimentalWarning` của SQLite trên Node < 24.15, không chứa dữ liệu.

Ghi kết quả hai lần chạy (`ms`, `tmpLeft`, `enc`, `jaChars`) vào `docs/spikes/claude-cli-windows.md` mục "Lần 5".

## Kiểm adapter GitHub (005a)

Kiểm `GhCliGateway` (quét board Projects v2 + chi tiết issue kèm comment qua `gh`) trên máy thật, chạy sau `pnpm diagnose`. Cần `pnpm install` và máy chủ GitHub: `GH_HOST`, không có thì khoá `ghHost` của `<dataDir>/config.json` (không có ở đâu: `FAIL gh_host_unset`, exit 2). Chỉ đọc: không ghi DB, không gọi Claude.

```
pnpm -s github-check --owner <org|user> --number <n> [--owner-type user] [--status-field <tên, mặc định Status>] [--days <1-30, mặc định 7>] [--max-details <1-200, mặc định 50>]
```

Chạy bằng `pnpm -s` từ thư mục repo (như `translate-issue`). **Chỉ gõ lại dòng cuối** (`github-check OK …` hoặc `github-check FAIL …`): chỉ có mã và số đếm; owner, hostname, tên field/giá trị Status, tên repo, nội dung không bao giờ được in. `--raw` in thêm stderr gốc của `gh` ra stderr để tự đọc (có thể có hostname/owner), không gõ lại.

```
github-check OK host=GH_HOST items=286 issues=278 skipped=pr:5,draft:3,noaccess:0 closed=40 statusField=found statusSet=270 statusOptions=5 pages=3 scanMs=4100 recent=23 details=23 missing=0 detailCalls=1 comments=140 maxComments=31 commentPages=0 jaChars=51234 newerComment=0 editedComment=2 detailMs=2900
```

| Trường | Ý nghĩa |
|---|---|
| `host` | Luôn là chữ `GH_HOST` (có đặt), không in giá trị |
| `items`, `issues`, `skipped` | Số item trên board; số Issue; số PR / draft / không có quyền |
| `closed` | Số Issue có `state = CLOSED` |
| `statusField`, `statusSet`, `statusOptions` | `found` / `missing` / `not_single_select`; số Issue có giá trị Status; số giá trị Status khác nhau đang dùng |
| `pages`, `scanMs` | Số trang và thời gian quét (chi phí mỗi chu kỳ của 005b) |
| `recent`, `details`, `missing` | Issue đổi trong `--days`; số lấy chi tiết được (tối đa `--max-details`, mới nhất trước); số id không còn |
| `detailCalls`, `commentPages` | Số lần gọi `gh` lấy chi tiết (lô 25); số lần gọi thêm để phân trang comment |
| `comments`, `maxComments` | Tổng comment / nhiều nhất trên một issue |
| `jaChars` | Số ký tự kana/kanji trong title+body+comment. **0 với project tiếng Nhật = hỏng encoding giữa `gh` và Node** |
| `newerComment` | Số issue có comment `createdAt` > `Issue.updatedAt`. Khác 0 = comment mới không đẩy mốc, 005b sẽ bỏ sót comment |
| `editedComment` | Số issue có comment `updatedAt` > `Issue.updatedAt` (gồm cả comment mới, vì `updatedAt` ≥ `createdAt`) |
| `detailMs` | Thời gian lấy chi tiết |

Lỗi: `github-check FAIL <mã>`. Exit 2 = đầu vào sai (`usage`, `gh_host_unset`, `probe_needs_user_project`, `project_url:<lý do>` của 053); exit 1 = `github:<reason>` (`gh_not_found`, `not_authenticated`, `scope_missing`, `project_not_found`, `projects_v2_unsupported`, `network`, `timeout`, `process_failed`, `bad_output`) hoặc `internal`.

Ghi kết quả vào `docs/spikes/projects-v2-polling.md` (Lần 5).

### Liên quan tới tôi (110): `--relevance` và `--assign-probe`

Spike cho 104/105 (spec `docs/features/110-ghes-assignee-spike/spec.md`; lệnh cần chạy, bảng diễn giải và chỗ ghi kết quả: `docs/spikes/ghes-assignee-login.md`). Query quét của poller không đổi; hai cờ chỉ thêm lần quét kèm `assignees(first: 20)` và lần tra `user(login:)` trong lệnh này. Login (của `gh`, của assignee, login thử) chỉ ở trong bộ nhớ, không bao giờ in.

```
pnpm -s github-check --owner <org> --number <n> --days <d> --relevance [--repeat <1-5, mặc định 3>]
pnpm -s github-check --owner <login của bạn> --owner-type user --number <n> --assign-probe
```

`--relevance` (board công ty, không tương tác) in dòng `OK` như trên, rồi:

```
github-check ASSIGNEES OK runs=3 scanMs=1870 scanMsAssignees=2100 ratio=1.12 pages=3 pagesAssignees=3 issues=278 assigned=150 openAssigned=20 openAssignedOld=12 mineOpen=4 maxAssignees=3 over20=0
github-check LOGIN OK self=OK selfUpper=OK selfUpperCanonical=yes missing=NOT_FOUND ownerAsUser=NOT_FOUND
```

| Trường | Ý nghĩa |
|---|---|
| `runs` | `--repeat`: số lần quét mỗi biến thể, xen kẽ thường / có assignees |
| `scanMs`, `scanMsAssignees`, `ratio` | Trung vị thời gian quét toàn board không / có `assignees` (ms); `ratio` = có / không, 2 chữ số, `-` nếu `scanMs` = 0 |
| `pages`, `pagesAssignees` | Số trang của lần quét cuối mỗi biến thể (phải bằng nhau) |
| `issues`, `assigned`, `openAssigned` | Số Issue; Issue có ≥ 1 assignee; Issue `OPEN` có ≥ 1 assignee |
| `openAssignedOld` | Issue `OPEN` có assignee và `Issue.updatedAt` cũ hơn `--days` ngày (cận trên của issue chỉ có mốc có assignee). Đặt `--days` = số ngày từ lần đầu app theo dõi board; không biết thì `30` |
| `mineOpen` | Issue `OPEN` có login của `gh` trong assignees (không phân biệt hoa thường); `-` nếu không lấy được login |
| `maxAssignees`, `over20` | Nhiều assignee nhất trên một issue; số issue có hơn 20 assignee (bị cắt) |
| `self`, `selfUpper`, `selfUpperCanonical` | Tra login của `gh`; tra login đó viết HOA (`SKIP` nếu không đổi chuỗi); `yes`/`no` = GHES trả login chuẩn hay đúng chuỗi đã gõ, `-` khi `selfUpper` khác `OK` |
| `missing`, `ownerAsUser` | Tra login cố định không tồn tại; tra `--owner` như một user (board org kỳ vọng `NOT_FOUND`) |

Giá trị mỗi lần tra: `OK` · `NOT_FOUND` · `NULL` (user null không kèm lỗi) · `ERR:<reason>`. Lỗi từng dòng: `github-check ASSIGNEES FAIL github:<reason>`, `github-check LOGIN FAIL github:<reason>`; dòng sau vẫn chạy, có dòng `FAIL` thì exit 1 (`ERR:` vẫn là dữ liệu, exit 0). Dòng `OK` đầu lỗi thì như trước: chỉ `github-check FAIL github:<reason>`.

`--assign-probe` (project cá nhân, có bước tay; chỉ nhận `--owner-type user`, thiếu thì `FAIL probe_needs_user_project`, không gọi `gh`): quét kèm assignees, in hướng dẫn ra stderr và chờ Enter hai lần (assign chính mình vào một issue đang mở trên trang issue; bỏ assign đó), quét lại sau mỗi lần Enter rồi so theo issue:

```
github-check PROBE step=assign issues=4 open=3 assigneeChanged=1 bumped=1 notBumped=0 bumpedOther=0
github-check PROBE step=unassign issues=4 open=3 assigneeChanged=1 bumped=1 notBumped=0 bumpedOther=0
github-check PROBE RESULT assign=bumped unassign=bumped
```

`assigneeChanged` = issue có tập assignee khác giữa hai lần quét; trong số đó `bumped` có `Issue.updatedAt` mới hơn, `notBumped` không đổi; `bumpedOther` = mốc mới hơn mà assignee không đổi (không tính vào kết luận). `RESULT` mỗi bước: `bumped` · `not_bumped` · `mixed` · `no_change` (không thấy đổi assignee: chưa làm, làm trên board khác, hoặc lần quét chưa thấy). Hết stdin trước một lần Enter: `github-check PROBE FAIL no_input`, exit 2. Nếu Enter không đi qua `pnpm -s`: chạy thẳng `pnpm exec tsx apps/app/src/tools/translator/cli/github-check/main.ts <cùng tham số>`.

### Sub-issue (053): `--sub-issues` và `--sub-issue-probe`

Spike cho 054a (spec `docs/features/053-sub-issue-spike/spec.md`; lệnh cần chạy, output mẫu, dòng cần gõ lại, bảng diễn giải và chỗ ghi kết quả: `docs/spikes/sub-issues.md`). Nhận **URL board** (copy từ trình duyệt, đặt trong ngoặc kép) thay cho `--owner/--number`; không đi cùng `--owner`, `--number`, `--owner-type`, `--days`, `--max-details`, `--relevance`, `--assign-probe`. Query quét của poller không đổi; lệnh dùng query riêng `SubIssueScan`. Title, body, repo, số issue chỉ ở trong bộ nhớ.

```
pnpm -s github-check --sub-issues "<URL board>" [--repeat <1-5, mặc định 3>]
pnpm -s github-check --sub-issue-probe "<URL project cá nhân>"
```

`--sub-issues` (board công ty, không tương tác) in năm dòng:

| Dòng | Nội dung |
|---|---|
| `SUBISSUES SCHEMA` | Introspection `Issue` (gồm field deprecated): `subIssues`, `parent`, `subIssuesSummary`, `trackedIssues`, `trackedInIssues` = `yes` / `deprecated` / `no`; `addSubIssue` (mutation) |
| `SUBISSUES NATIVE` | Sub-issues gốc trên board: `parents`, `children` (tổng `totalCount`), `listed`, `childOnBoard`/`childOffBoard`/`childNoAccess`, `childOtherRepo`, `withParent`, `parentOffBoard`, `nested`, `maxChildren`, `truncated` (> 50 con), `summaryMismatch`, `errPages`. GHES không có `subIssues` → `NATIVE ERR:field_missing` |
| `SUBISSUES TRACKED` | Như trên cho tracked issues (`refs`, `refOnBoard`, `refOffBoard`, `refNoAccess`, `refOtherRepo`, `trackedIn`, `maxRefs`). Không có → `ERR:field_missing` |
| `SUBISSUES TASKLIST` | Tham chiếu trên dòng task trong body (`#số`, `owner/repo#số`, URL issue cùng `GH_HOST`): `parents`, `refs`, `refOnBoard`/`refOffBoard`, `refOtherRepo`, `viaHash`/`viaRepoHash`/`viaUrl`, `checked`, `maxRefs`, `tasklistBlocks`, `alsoNative` (trùng sub-issue gốc; `-` nếu NATIVE không OK), `bodyMs`, `pages` |
| `SUBISSUES COST` | `rel=native` (hoặc `tracked`), `runs`, trung vị `scanMs` (query quét của poller) và `scanMsRel` (kèm quan hệ), `ratio`, `pages`/`pagesRel`. Không có nguồn GraphQL nào → `COST SKIP no_graph_source` |

`ERR:field_missing` và `SKIP` là dữ liệu (exit 0). Một lần quét lỗi → `github-check SUBISSUES <dòng> FAIL github:<reason>`, dòng sau vẫn chạy, exit 1. Introspection lỗi → chỉ `github-check FAIL github:<reason>`. URL sai → `github-check FAIL project_url:<invalid_url|wrong_host|not_project_url>`, exit 2.

`--sub-issue-probe` (project cá nhân, có bước tay; URL `/orgs/…` → `FAIL probe_needs_user_project`, không gọi `gh`): introspection (thiếu `subIssues`/`parent` → `github-check SUBPROBE SKIP native=ERR:field_missing`, exit 0), rồi quét kèm `parent` + `subIssues`, chờ Enter hai lần (thêm một issue làm sub-issue của issue khác; gỡ quan hệ đó), quét lại sau mỗi lần Enter. Dòng `SUBPROBE step=add|remove …`: `parentChanged` (tập con đổi), `bumped`/`notBumped` (mốc của cha), `childChanged` (`parent` đổi), `childBumped`/`childNotBumped`, `bumpedOther`. `SUBPROBE RESULT add= remove= childAdd= childRemove=` mỗi vế `bumped` · `not_bumped` · `mixed` · `no_change`. Hết stdin: `github-check SUBPROBE FAIL no_input`, exit 2.

### Label (135a): `--labels`

Spike cho 135 (spec `docs/features/135a-ghes-label-scan-cost/spec.md`; lệnh cần chạy, dòng cần gõ lại, bảng diễn giải và chỗ ghi kết quả: `docs/spikes/ghes-labels.md`). Query quét của poller không đổi; lệnh so query của poller (assignees + quan hệ) với query riêng `LabelScan` (query đó cộng `labels(first: 20)`). Tên label chỉ ở trong bộ nhớ, không bao giờ in. Không đi cùng `--relevance`, `--assign-probe`, `--sub-issues`, `--sub-issue-probe`.

```
pnpm -s github-check --owner <org> --number <n> --labels [--repeat <1-5, mặc định 3>]
```

In dòng `OK` như trên, rồi:

```
github-check LABELS OK runs=3 scanMs=2100 scanMsLabels=2300 ratio=1.10 pages=3 pagesLabels=3 issues=278 labeled=190 openLabeled=21 maxLabels=4 over20=0 distinctLabels=17
```

| Trường | Ý nghĩa |
|---|---|
| `runs` | `--repeat`: số lần quét mỗi biến thể, xen kẽ query của poller / có label |
| `scanMs`, `scanMsLabels`, `ratio` | Trung vị thời gian quét toàn board bằng query của poller / query đó cộng `labels` (ms); `ratio` = có / không, 2 chữ số, `-` nếu `scanMs` = 0 |
| `pages`, `pagesLabels` | Số trang của lần quét cuối mỗi biến thể (phải bằng nhau) |
| `issues`, `labeled`, `openLabeled` | Số Issue; Issue có ≥ 1 label; Issue `OPEN` có ≥ 1 label |
| `maxLabels`, `over20` | Nhiều label nhất trên một issue (`totalCount`); số issue có > 20 label (bị cắt) |
| `distinctLabels` | Số tên label khác nhau trên board |

Lần quét có label lỗi → `github-check LABELS FAIL github:<reason>`, exit 1 (dòng `OK` vẫn giữ).

## Kiểm poller (005b/005c)

Kiểm `pnpm start` (nhánh adapter thật: `gh` thật, DB thật, `PollScheduler`) trên máy Windows thật. Từ 006c `pnpm start` còn dịch nền (mục dưới); không toast. Cần `pnpm install`, máy chủ GitHub (`GH_HOST` hoặc `ghHost` trong `config.json`), và `gh` đã đăng nhập. Nên kiểm trước bằng `pnpm -s github-check --owner <user> --owner-type user --number <n>` (xem mục trên); `FAIL project_not_found` / `scope_missing` thì dừng và báo lại.

Tạo `%LOCALAPPDATA%\gh-issue-translator\config.json` (app không tự tạo; từ 022 khoá `project` là tuỳ chọn, xem bước 8; thư mục `dataDir` có thể chưa có, tự tạo):

```json
{ "project": { "owner": "<user hoặc org>", "ownerType": "user", "number": <n>, "closedStatuses": ["<tên cột đóng nếu có>"] }, "pollIntervalMin": 1 }
```

Mặc định: `ownerType` "org", `statusField` "Status", `closedStatuses` [], `pollIntervalMin` 5 (số nguyên 1–60), `claudeCliConfig` `config/claude-cli.local.json` trong repo (từ 006c dùng để dịch nền; không có file thì job chờ `not_configured`, poller vẫn chạy; xem mục "Kiểm hàng đợi dịch"). Khoá lạ bị bỏ qua. Đổi cấu hình thì chạy lại app.

Chạy `pnpm start` (không phải `pnpm dev`, vốn chỉ chạy fake). Dòng cần gõ lại là dòng `[startup]`, `[storage]` (trừ dòng `db=` / `config=`, để tự đọc) và `[poll]`.

| Bước | Thao tác | Dòng mong đợi |
|---|---|---|
| 1 | Khởi động lần đầu | `[poll] BASELINE issues=<số issue trên board> closed=<…> skipped=… pages=<…> ms=<…>` |
| 2 | Chờ một chu kỳ, không làm gì | `[poll] OK … details=0 new=0 newComments=0 edited=0 …` |
| 3 | Comment vào một issue đang mở | `[poll] OK … details=1 … newComments=1 …` |
| 4 | Sửa body issue đó | `[poll] OK … edited=1 …` |
| 5 | Comment vào issue đã đóng (hoặc kéo issue có comment mới sang cột close) | `[poll] OK … details=0 … closedChanged=1 newComments=0 …` |
| 6 | Ctrl+C rồi chạy lại `pnpm start` | dòng `[poll]` đầu là `OK …` (không phải `BASELINE`), `new=0` |
| 7 | Bỏ `GH_HOST` và khoá `ghHost` trong `config.json` rồi chạy | `[startup] FAIL gh_host_unset` kèm dòng chỉ khoá `ghHost` |
| 8 | Từ 022: đặt `config.json` = `{}` (không có khoá `project`), chạy `pnpm start`; mở `http://localhost:4317/` | `listening on …`, rồi đúng một dòng `[poll] IDLE no_project`, không `[startup] FAIL`, không dòng `[poll]` nào nữa; dòng IDLE cũng có trong `logs/app.log`. Trình duyệt chuyển sang `/onboarding` ("Chưa có project nào", hiện đường dẫn file); `/status` khối Poll "Chưa có project", không cảnh báo poll. Thêm khối `project`, chạy lại: `/` vào Inbox, `[poll] BASELINE …`. File `config.json` bị thiếu hẳn vẫn là `[startup] FAIL config_missing`; `"project": null` là `config_invalid field=project` |

Từ 013a mỗi dòng `[poll]` có `project=<seq>` ngay sau trạng thái (ví dụ `[poll] BASELINE project=1 issues=…`; số hiệu do app cấp, tra tên project ở `/status`) và trước dòng `[poll]` đầu có đúng một dòng `[projects] SYNC active=<n> added=<a> updated=<u> removed=<r>`; các bảng dưới vẫn đúng với phần còn lại của dòng.

Dòng `[poll]` (chỉ mã và số đếm, không owner, số project, hostname, tên field/Status, title, nội dung):

| Trường | Ý nghĩa |
|---|---|
| `issues`, `closed`, `skipped`, `pages` | Từ lần quét board; `closed` = số issue đóng theo `state` hoặc `closedStatuses` |
| `details`, `missing` | Số id lấy chi tiết; số id không còn đọc được |
| `new` | Issue mới thấy |
| `newComments` | Số comment mới trong các issue có comment mới |
| `edited` | Số nội dung bị sửa |
| `closedChanged` | Số issue đóng mà lẽ ra phải xem (có `updatedAt` mới, hoặc mới vào board) |
| `failed` | Số issue rollback vì lỗi lưu trữ; > 0 thì chữ đầu là `PARTIAL` |
| `warn=` | Chỉ có khi Status field không dùng được |
| `ms` | Thời gian cả chu kỳ |

Lỗi khởi động (exit 2): `[startup] FAIL gh_host_unset` · `data_dir_invalid data=<nguồn>` · `config_missing` (kèm dòng riêng `[startup] config=<đường dẫn>`) · `config_invalid field=<field>` (`(root)` = không phải JSON/object; field như `project.number`, `pollIntervalMin`, `project.closedStatuses.0`). Lưu ý: lỗi đọc `config.json` khác "không có file" (không có quyền, đường dẫn là thư mục, `EPERM`) hiện in `config_invalid field=(root)`, không phải `config_missing`. Lỗi lưu trữ (exit 1): `[storage] FAIL <reason>[ migration=N][ sqlite=C]: <message>` kèm dòng riêng `[storage] db=<đường dẫn>`. `gh` chưa đăng nhập / thiếu scope / mạng lỗi không chặn khởi động: chu kỳ in `[poll] FAIL github:<reason> ms=…` rồi thử lại chu kỳ sau.

Ghi số đo vào `docs/spikes/projects-v2-polling.md` (Lần 5). `closed=` ở bước 1 lệch số thấy trên board thì kiểm `closedStatuses` và tên field.

## Kiểm nhiều project (013a, AC-23)

Kiểm trên máy Windows thật, `pnpm start`, hai project Projects v2 trên GHES (ít nhất một issue thử nằm trên cả hai board). Chỉ gõ lại các dòng trạng thái (`[projects]`, `[poll]`, `[startup]`, `[storage]`), không owner, không title. Không chặn merge.

| Bước | Thao tác | Mong đợi |
|---|---|---|
| 1 | Nâng cấp tại chỗ: giải nén bản mới đè lên, giữ `dataDir` cũ (DB migration 9, `config.json` có khoá `project`), `pnpm start` | `[projects] SYNC active=1 added=0 updated=<0\|1> removed=0`, rồi `[poll] OK project=1 …` (không phải `BASELINE`); không toast nào cho issue cũ |
| 2 | Đổi `project` thành `projects: [ <khối cũ>, <project thứ hai> ]`, khởi động lại | `added=1`; vòng đầu `[poll] OK project=1 …` và `[poll] BASELINE project=2 …`; không toast; `/status` có danh sách 2 project (`#1`, `#2`, tên đúng) |
| 3 | Thêm một issue thử vào cả hai board | Đúng một toast, dòng 2 là tên project `#1`; vòng sau không toast thêm |
| 4 | Nếu project thứ hai có `closedStatuses`: chuyển issue thử sang cột đóng ở một board, thêm comment | Trang issue vẫn có bản dịch comment (đóng hiệu lực = đóng trên mọi board) |
| 5 | Sửa `number` của project thứ hai thành số không tồn tại, khởi động lại | Mỗi vòng `[poll] FAIL project=2 github:project_not_found …` còn `[poll] OK project=1 …` vẫn chạy; `/status` báo lỗi, dòng `#2` là "Lỗi" |
| 6 | Xoá phần tử thứ hai khỏi `projects`, khởi động lại | `removed=1`, chỉ còn dòng `project=1` |
| 7 | Để cả `project` lẫn `projects` | `[startup] FAIL config_invalid field=projects` |
| 8 | Mở `<dataDir>\logs\app.log` | Có các dòng `[projects]` và `[poll] … project=` |

Cần kiểm chứng: cùng một issue trên hai board trả cùng `nodeId` qua hai `scanProject` (bước 3: một toast duy nhất chứng minh); Status là của project item, mỗi board một giá trị (bước 4). Ghi kết quả bên dưới khi chạy.

Kết quả: (chưa chạy)

## Kiểm wizard thêm project (013b, AC-17)

Kiểm trên máy Windows thật, `pnpm start`, GHES có Projects v2. Chỉ gõ lại các dòng trạng thái và số đếm (`[projects]`, `[poll]`), không owner, không title, không URL. Không chặn merge.

| Bước | Thao tác | Mong đợi |
|---|---|---|
| 1 | Khởi động chưa có project: `dataDir` mới (hoặc bản sao) với `config.json` = `{}`, `pnpm start`; mở `http://localhost:4317` | Log `[projects] SYNC active=0 …` rồi `[poll] IDLE no_project`; trình duyệt chuyển sang `/onboarding`, bước Môi trường: `gh` OK có tài khoản và `GH_HOST`, Claude CLI OK; khối "Cách khác: thêm bằng file cấu hình" hiện bên dưới |
| 2 | Kiểm project thật: sang bước Project, dán URL copy từ thanh địa chỉ trình duyệt (thường có `/views/<k>`), bấm "Kiểm tra" | Thấy tên board, `owner/number`, loại, số item, mẫu repo; bước sau thấy field Status với đủ option. Log `[projects] INSPECT OK fields=<n> items=<n> ms=<n>`: ghi `fields`, `items`, `ms`. So `items` với `github-check` cùng board (`issues` + các số `skipped`); lệch thì báo. Nếu `INSPECT FAIL reason=bad_output`: chạy `github-check … --raw` và báo (kiểm chứng `fields(first:)`, `options { name }`, `items.totalCount` trên GHES 3.20) |
| 3 | Thêm: chọn cột đã đóng (xem gợi ý "Done/完了…" có chọn sẵn đúng không), Xác nhận, bấm "Thêm project" | Log `[projects] ADD project=1 reactivated=0`, ngay sau đó (không đợi chu kỳ) `[poll] BASELINE project=1 issues=<n> …`; không toast; trình duyệt sang `/backlog?project=1`, danh sách hiện sau vài giây (tải lại nếu cần); `backlog-count-open + backlog-count-closed` bằng `issues=` của dòng BASELINE |
| 4 | Tắt app, chạy lại | `[projects] SYNC active=1 added=0 updated=0 removed=0` (hàng `app` không bị bỏ), `[poll] OK project=1 …` (không phải `BASELINE`) |
| 5 | Thêm project thứ hai: ở `/backlog` bấm "Thêm project" (`/projects/new`, không có bước Môi trường), dán URL board thứ hai; sau đó dán lại URL board thứ nhất | `[poll] BASELINE project=2 …` ngay sau dòng `ADD`; board thứ nhất báo "đã được theo dõi (#1)" kèm link Backlog, log `[projects] INSPECT DUPLICATE project=1` |
| 6 | Lỗi: URL sai máy chủ (vd. `https://github.com/orgs/x/projects/1`); số project không tồn tại; (nếu tiện) tắt VPN | Báo sai máy chủ, `INSPECT INVALID reason=wrong_host`; "Không tìm thấy project…", `INSPECT FAIL reason=project_not_found`; `reason=network` kèm gợi ý mạng/VPN |
| 7 | Project của user (nếu có board `/users/<tên>/projects/<n>`) | Kiểm và thêm được như org |
| 8 | Thêm một issue thử vào board vừa thêm | Toast "Issue mới · <tên board>" trong một chu kỳ |
| 9 | Mở `<dataDir>\logs\app.log` | Có các dòng `[projects] INSPECT/ADD` |

Lưu ý: nếu sau này khai báo cùng project vào `config.json`, viết owner đúng hoa/thường như lúc thêm bằng wizard (wizard so không phân biệt hoa thường, đồng bộ cấu hình thì so chính xác); khác hoa/thường sẽ thành hai hàng cùng board và board bị quét hai lần.

Cần kiểm chứng: hình GraphQL của `describeProject` trên GHES 3.20 (bước 2); `project_not_found` cho project không có quyền đọc (bước 6); `wake()` từ handler HTTP chạy vòng trong cùng process mà không chặn trang (bước 3). Ghi kết quả bên dưới khi chạy.

Kết quả: (chưa chạy)

## Kiểm backlog (023, AC-17)

Kiểm trên máy Windows thật với GHES, `pnpm start`, cùng buổi với "Kiểm nhiều project (013a, AC-23)". Chỉ chép lại số đếm và dòng trạng thái (`[poll]`, `[load-issue]`), không owner, không title, không số issue. Không chặn merge. Bước 1 chạy **trước** khi nâng cấp lên bản 023.

| Bước | Thao tác | Mong đợi |
|---|---|---|
| 1 | Chi phí quét: trên bản **trước** 023 chạy `pnpm -s github-check --owner <org\|user> --number <n>`, ghi `pages`, `issues`, `scanMs`; trên bản 023 chạy lại cùng lệnh | `scanMs` sau không quá 2 lần `scanMs` trước (query quét thêm `number url title repository { nameWithOwner }`). Vượt thì báo để xét phương án dự phòng của ADR-0022 (`nodes(ids:)` riêng cho issue chưa có thẻ) |
| 2 | Nâng cấp tại chỗ: giữ `dataDir`, `pnpm start` | Migration lên 11 không lỗi; vòng đầu `[poll] OK project=1 …` (không `BASELINE`); không toast |
| 3 | Mở `/backlog`, cộng `backlog-count-open` + `backlog-count-closed` | Bằng `issues=` của `github-check` (cùng board, cùng lúc). Ghi hai số |
| 4 | Chọn một dòng "Chỉ có mốc", so `repo#number` và title với GitHub | Đúng (chỉ ghi đúng/sai) |
| 5 | Bấm "Tải nội dung" ở một dòng "Chỉ có mốc" | Mở `/issues/<id>` có nội dung tiếng Nhật "Chưa dịch"; log `[load-issue] OK events=<n>`; bấm "Dịch ngay" có bản dịch; không toast |
| 6 | Một issue ở cột thuộc `closedStatuses` | Nằm ở bộ lọc "Đóng" (nhãn "Đóng trên board"), không ở "Mở" |
| 7 | Nếu đã cấu hình 2 project (013a): mở `/backlog` | Có bộ chọn "Board" với hai board; issue thử nằm trên cả hai board có ở backlog của cả hai |
| 8 | Mở `<dataDir>\logs\app.log` | Có dòng `[load-issue]`, không chứa id, repo, số, title |

Dòng `[load-issue]`: `OK events=<n>`, `NOT_FOUND`, `UNAVAILABLE`, `FAIL reason=<gh_not_found|not_authenticated|scope_missing|network|timeout|process_failed|bad_output|internal|…>`.

Kết quả: (chưa chạy)

## Kiểm hàng đợi dịch (006/006c)

Kiểm `pnpm start` dịch nền issue/comment mà poller phát hiện, bằng `claude -p` thật, trên máy Windows thật. Điều kiện: đã qua mục "Kiểm poller", `config/claude-cli.local.json` đã chạy được (mục "Dịch thử một issue"). Dùng project cá nhân GHES, `pollIntervalMin: 1`. Ghi lại `concurrency` và `timeoutSeconds` đang dùng.

Khối tuỳ chọn trong `config.json` (thiếu = mặc định; đọc một lần khi khởi động, đổi thì chạy lại app; riêng khối `translator` của 121 xem dưới):

```json
{ "translationQueue": { "maxAttempts": 3, "retryBaseDelaySec": 60, "retryMaxDelaySec": 1800 } }
```

| Trường | Kiểu | Khoảng | Mặc định |
|---|---|---|---|
| `maxAttempts` | số nguyên | 1–10 | 3 |
| `retryBaseDelaySec` | số nguyên | 10–3600 | 60 |
| `retryMaxDelaySec` | số nguyên | 60–86400, ≥ `retryBaseDelaySec` | 1800 |

Khối `translator` (121, chỉ job dịch qua API; đọc lại mỗi lần chạy job, kiểm cả lúc khởi động: sai → `config_invalid field=translator[.maxOutputTokens|.timeoutSeconds]`):

| Trường | Kiểu | Khoảng | Mặc định |
|---|---|---|---|
| `translator.maxOutputTokens` | số nguyên | 1024–64000 | 32768 |
| `translator.timeoutSeconds` | số nguyên | 10–1800 | 900 |

Kiểm dịch qua API: chọn "API (LiteLLM)", để một issue dài được dịch, đọc `app.log`: `[translate] OK … outTokens=<n> provider=anthropic-api`. Không dòng `OK engine=called` nào có `outTokens=` nghĩa là gateway không trả `usage` (không phải lỗi). Issue chạm trần: `[translate] FAIL … reason=output_too_large attempt=1/3` (không `RETRY`), trang issue (admin) hiện câu hướng dẫn `translator.maxOutputTokens`; tăng khoá rồi bấm "Dịch ngay" (không restart).

Sai thì `[startup] FAIL config_invalid field=translationQueue.<tên>` (exit 2). `concurrency` (1–4, mặc định 2) và `timeoutSeconds` (10–1800, mặc định 300, **mỗi lần gọi `claude`**, không phải cả job) nằm trong file cấu hình Claude CLI, đọc lại mỗi lần (đổi không cần restart). Lưu ý: body > 2000 ký tự rất có thể vượt 300 giây; đặt `timeoutSeconds` cao (vd. 900) trước bước 5 để lấy được số đo thay vì chỉ thấy timeout.

| Bước | Thao tác | Dòng mong đợi |
|---|---|---|
| 1 | `pnpm start` | `listening on …`, `[queue] START recovered=0 queued=0 failed=0`, rồi `[poll] OK …` |
| 2 | Tạo một issue mới ngắn trên board | `[poll] OK … new=1 …`, rồi `[translate] OK job=… segments=2 chars=… engine=called attempt=1 ms=…` |
| 3 | Chờ dòng `OK` của bước 2. Thêm hai comment vào issue đó trong cùng một phút | `[poll] OK … newComments=2 …`, đúng **một** dòng `[translate] OK … segments=2 …` (nếu một chu kỳ poll chạy giữa hai comment thì có hai job, mỗi job `segments=1`: làm lại nhanh hơn) |
| 4 | Sửa body | `[poll] OK … edited=1 …`, `[translate] OK … segments=1 …` |
| 5 | Đặt `timeoutSeconds: 900`. Comment vào một issue khác có body dài (> 2000 ký tự), Ctrl+C khi chưa có dòng `[translate]` cho job đó, rồi `pnpm start` lại | `[queue] STOP running=1` khi tắt; khi chạy lại `[queue] START recovered=1 …`, rồi `[translate] OK … attempt=2 …` cho job đó |
| 6 | Đặt `timeoutSeconds: 10`, comment mới | `[translate] RETRY … reason=timeout attempt=1/3 next=60s …`; trả lại giá trị cũ, sau ~60 giây lần thử sau `OK … attempt=2 …` (không restart) |
| 7 | Khi app đang chạy, mở cửa sổ thứ hai chạy `pnpm start` | Từ 007a: instance thứ hai in đúng một dòng `[startup] FAIL already_running` (không stack, không đường dẫn/PID), thoát mã 1 **trước** khi in `listening on` hay `[queue] START`; instance thứ nhất không có dòng lạ. Lớp thứ hai `[startup] FAIL port_in_use port=4317` kiểm ở bước 5b bên dưới (cần kiểm chứng trên Windows) |
| 8 | Đổi tên tạm file cấu hình Claude CLI, comment mới; đổi lại tên | `[translate] WAIT job=… reason=not_configured next=1800s`. Sau khi đổi lại, job chạy ở lần thử sau (≤ `retryMaxDelaySec`); muốn nhanh thì đặt `translationQueue.retryMaxDelaySec: 60` trước bước này rồi chạy lại app |

Thêm (không bắt buộc): một lần đo với `concurrency: 1` trên issue dài để có số đo không bị chạy song song ảnh hưởng.

Dòng `[translate]` (chỉ mã và số, không owner, node id, title, nội dung, đường dẫn):

| Dòng | Ý nghĩa |
|---|---|
| `OK job=<id> segments=<n> chars=<n> engine=called\|skipped attempt=<n> ms=<n>[ outTokens=<n>] provider=<…> requester=<id>\|- key=app\|user\|cli` | Dịch xong. (121) `outTokens` = số token output lớn nhất của một lần gọi con (job qua API; vắng khi không báo hoặc `engine=skipped`): dùng để chốt `translator.maxOutputTokens`. `chars` = tổng text gốc trước khi che; `ms` gồm cả khởi động `claude`, mọi lần gọi con và tra cache. Chỉ dòng `engine=called` dùng làm số đo |
| `RETRY job=<id> reason=<mã> attempt=<n>/<max> next=<s>s ms=<n>` | Lỗi tạm thời, thử lại sau `next` giây |
| `FAIL job=<id> reason=<mã> attempt=<n>/<max> ms=<n>` | Hết lượt, `input_too_large` hoặc `output_too_large` (121, chạm trần output, không thử lại). (116) Lỗi key của job do member yêu cầu: `reason=key_rejected\|rate_limited … key=user` (key riêng, không tự thử lại) hoặc `reason=key_unavailable` (không còn key lúc chạy, không có `key=`); không tính lượt thử (DB giữ số lượt trước lần chạy, dòng vẫn in `attempt` của lần đó) |
| `WAIT job=<id> reason=not_configured next=<s>s` | Chưa dùng được `claude` (cấu hình), không tính lần thử. (116) Cũng `reason=key_rejected\|rate_limited … key=app`: key của app (hoặc key chung) bị LiteLLM từ chối/giới hạn, chờ như `not_configured` |
| `SKIP job=<id> reason=closed\|missing\|unlistened\|translated requester=<id>\|-` | Issue đã đóng / không còn nội dung / không theo dõi (006b) / dịch bù mà mọi nội dung đã có bản dịch đúng (231); (116) `requester` = người yêu cầu job (`-` = job của app/poll) |
| `FAIL storage[ sqlite=<n>]`, `FAIL internal` | Lỗi của chính worker |

(071, 116) Dòng có job (trừ `FAIL storage`/`FAIL internal`) nối thêm ` provider=<claude-cli\|anthropic-api>` (khi đã chọn engine), ` requester=<id>\|-` và ` key=app\|user\|cli` (khi đã chọn được key); bảng trên chỉ ghi phần chính. Bảng đầy đủ: `docs/operations/README.md` mục "Dòng trạng thái trong log".

Dòng `[queue]`: `START recovered=<n> queued=<n> failed=<n>` (sau khi server lên), `STOP running=<n>` (khi Ctrl+C; job đang chạy sẽ được khôi phục lần sau), `FAIL storage[ sqlite=<n>]` / `FAIL internal` (khôi phục lỗi lúc khởi động: app thoát, exit 1).

Ghi mọi cặp `chars=` / `ms=` (chỉ `engine=called`, kèm `segments=`, `concurrency`, `timeoutSeconds`) vào `docs/spikes/claude-cli-windows.md` (Lần 6). Bước 7 không đạt (instance thứ hai vẫn chạy) thì ghi lại và báo lại.

**Khoá một instance (007a, ADR-0015)** — kiểm chung với bảng kiểm của 007 (`docs/features/007-new-issue-toast/spec.md`):

| Bước | Thao tác | Mong đợi |
|---|---|---|
| 5a | Khi `pnpm start` đang chạy, cửa sổ thứ hai `pnpm start` | `[startup] FAIL already_running`, thoát; không có `listening on`, `[queue] START`; instance một không có dòng lạ |
| 5b | (Tuỳ chọn) Cửa sổ thứ hai đặt `APP_DATA_DIR` tới thư mục tạm có `config.json` rồi `pnpm start` | `[startup] FAIL port_in_use port=4317` |
| 6 (phần khoá) | End task process `node` trong Task Manager rồi `pnpm start` lại | Khởi động bình thường, không `already_running`. Nếu vẫn `already_running` ngay rồi được sau vài giây: báo lại (cần thêm thử lại ~2 giây, ADR-0015) |
| 8 (phần khoá) | Rà output | Các dòng `[startup] FAIL …` không có đường dẫn, PID |

## Kiểm hàng đợi: dừng và tạm dừng (006b, AC-B16)

Kiểm trên máy Windows thật, `pnpm start`, `claude -p` thật, `timeoutSeconds` đủ lớn (vd. 900). Mở `/queue`. Mở Task Manager (hoặc Process Explorer) để đếm process `claude`/`node` con.

| Bước | Thao tác | Mong đợi |
|---|---|---|
| 1 | Comment vào issue có body dài (> 2000 ký tự); khi `/queue` hiện "Đang dịch" mà log chưa có `[translate]` cho job đó, ghi lại các process `claude`/`node` con (Claude CLI có sinh process con khi `--tools ""` không?) | Có hàng "Đang dịch" |
| 2 | Bấm "Dừng" trên hàng đó, xác nhận "Dừng dịch" | Hàng ở lại với "Đang dừng…", trong vòng 5 giây Task Manager không còn process `claude`/`node` con của lần dịch đó, hàng biến mất; log `[translate] CANCEL job=<id> ms=<n>`; không toast; chuông không sáng; trang issue có hộp "Không theo dõi" |
| 3 | (Nếu bước 2 kill không ăn) ghi lại | Phương án lùi (ADR-0020): lần gọi chạy nốt rồi hàng biến mất, vẫn không hiện bản dịch, không toast; "Theo dõi lại" + "Dịch ngay" trúng cache (`engine=skipped`) |
| 4 | Bấm "Tạm dừng hàng đợi", comment mới vào một issue khác | `[queue] PAUSE`; hàng mới nằm ở "Đang chờ", không có `[translate]`; sidebar có dấu tạm dừng cạnh "Hàng đợi" |
| 5 | Ctrl+C rồi `pnpm start` lại | `[queue] START recovered=0 queued=<n> failed=<n> paused=1`; vẫn tạm dừng, worker không lấy job |
| 6 | Bấm "Bật lại" | `[queue] RESUME`, job được dịch (`[translate] OK …`) |

Dòng log mới: `[translate] CANCEL job=<id> ms=<n>` (job bị huỷ/dừng, không ghi bản dịch), `[queue] PAUSE`, `[queue] RESUME`, và `paused=0|1` trong `[queue] START`. Ghi kết quả bước 1–3 (có process con không, kill có ăn không) vào ADR-0020 mục "Cần kiểm chứng".

## Kiểm toast issue mới (007/007a)

Bảng kiểm Windows chung cho 007a (khoá một instance) và 007 (toast issue mới): chạy **một lần** trên máy Windows thật, project cá nhân trên GHES (không dùng project công ty), `config.json` như mục "Kiểm hàng đợi dịch", `timeoutSeconds` 900. Gõ lại **chỉ** các dòng log; không gõ title, tên project hay URL thật. Bảng đầy đủ và cột "Story" nằm ở `docs/features/007-new-issue-toast/spec.md`; kết quả ghi vào `docs/spikes/windows-toast.md` (Lần 3).

| Bước | Story | Thao tác | Mong đợi |
|---|---|---|---|
| 0a | 007 | `pnpm -s github-check --owner <user> --owner-type user --number <n>` trên GHES | Dòng số đếm như trước, không `bad_output`/`process_failed`: query có `ProjectV2.title` chạy được. Lỗi → dừng, báo lại |
| 0 | 007 | `pnpm -s toast-check` (app chưa chạy; `--port <n>` nếu đổi cổng) | Toast "[007] Thử toast: Lỗi đăng nhập — tiếng Việt đúng dấu" hiện đúng dấu; `[toast] OK ms=<n>`. `[toast] FAIL reason=<mã>[ code=<n>]` → dừng, gửi dòng FAIL (nghi kênh stdin, ADR-0016) |
| 1 | 007 | `pnpm start`; tạo issue mới (title tiếng Nhật) trên board cá nhân | `[toast] START pending=0 interrupted=0`, `[poll] OK … new=1 …`, `[translate] OK … engine=called …`, `[toast] OK kind=new_issue ms=<n>`; toast hiện title tiếng Việt, dòng hai `Issue mới · <tên board>` đúng tên board |
| 2 | 007 (+ 008) | Bấm toast | Trình duyệt mở `http://localhost:4317/issues/<id>`, trang tải được, title/body song song Việt \| Nhật. Ghi lại nếu tải chậm bất thường (`localhost` thử `::1` trước, server chỉ bind `127.0.0.1`) |
| 3 | 007 | Sửa title và body của issue đó | `[poll] OK … edited=…`, `[translate] OK …`, **không** có `[toast]` |
| 4 | 007 | Thêm một comment vào issue đó | `[translate] OK …`, không có `[toast]` (comment thuộc 014) |
| 5a, 5b | 007a | Xem bảng "Khoá một instance" ở mục trước | Như bảng đó |
| 6 | 007 + 007a | Ctrl+C rồi `pnpm start` lại; sau đó End task process `node` rồi `pnpm start` lại | Cả hai lần `[toast] START pending=0 interrupted=0`, không toast nào hiện lại; sau End task không bị `already_running` |
| 7 | 007 | (Tuỳ chọn) Hai issue mới trong cùng một phút | Hai `[toast] OK …`, hai toast, mỗi toast mở đúng issue |
| 8 | 007 + 007a | Rà toàn bộ output | Không dòng nào chứa title, nội dung, tên project, owner, hostname, node id, URL, PID (ngoài `[startup] config=` / `[storage] db=` đã có) |

Dòng `[toast]`: `START pending=<n> interrupted=<n>` (khi `pnpm start`; `interrupted` = hàng `sending` dở của lần chạy trước, không gửi lại), `OK kind=new_issue ms=<n>`, `FAIL kind=new_issue reason=<unsupported_platform|not_found|timeout|process_failed|bad_toast|content_missing|internal>[ code=<exit>]`, `FAIL storage[ sqlite=<n>]`. Không có retry: một toast lỗi giữ `failed`. Bước 0 FAIL thì dự phòng là đưa dữ liệu vào `-EncodedCommand` như `diagnose --toast` (cần user đồng ý, ADR-0016).

## Kiểm Dịch ngay và mở issue bằng URL (011)

Chạy trên máy Windows thật với `pnpm start` (project cá nhân trên GHES, `config.json` như mục "Kiểm hàng đợi dịch", `timeoutSeconds` 900). Mở `http://localhost:4317/`. Gõ lại **chỉ** các dòng log, không gõ URL, owner, repo, số issue hay title thật. Kết quả "Cần kiểm chứng" của spec (hình dạng `NOT_FOUND` trên GHES) ghi vào `docs/spikes/` (một file mới hoặc cuối file này) rồi cập nhật mô phỏng của `fake-gh.mjs` nếu khác.

| Bước | Thao tác | Mong đợi |
|---|---|---|
| 1 | Chờ `[poll] BASELINE`. Dán URL của một issue **đã có trên board** nhưng chưa có nội dung (issue cũ, poll chỉ lưu mốc) vào ô "Mở issue bằng URL" | `[open-issue] OK events=0`; trang `/issues/<id>` mở, title/body/comment hiện tiếng Nhật "Chưa dịch", có nút "Dịch ngay (N)". Chu kỳ poll kế tiếp `[poll] OK … new=0 newComments=0 edited=0 …` (không phát trùng, không toast) |
| 2 | Bấm "Dịch ngay" | `[translate] OK job=… segments=<N> …`, các khối hiện bản Việt, không toast |
| 3 | Dán URL một issue **đã đóng** chỉ có mốc, rồi "Dịch ngay" | `[open-issue] OK events=0`, hộp "Đã đóng", dịch được (không `[translate] SKIP reason=closed`) |
| 4 | Dán URL issue **không nằm trên board** (cùng repo) | `[open-issue] NOT_ON_BOARD`; ô báo "Issue không nằm trên board đang theo dõi." |
| 5 | Dán URL có số **không tồn tại** của repo có thật; rồi URL của một **pull request** (`/pull/<n>` → `[open-issue] INVALID reason=not_issue_url`; số của PR dạng `/issues/<n>` → `NOT_FOUND`); rồi repo không tồn tại | `[open-issue] NOT_FOUND` mỗi lần, ô báo "Không tìm thấy issue trên GitHub." Ghi lại nếu có dòng `FAIL reason=process_failed` hay `bad_output` thay cho `NOT_FOUND` (nghĩa là `gh` trả lỗi khác dự đoán, adapter cần sửa) |
| 6 | Đổi tên repo trên GitHub (tuỳ chọn), dán URL cũ | `NOT_FOUND` hoặc mở được: ghi lại hành vi |
| 7 | `gh auth logout` rồi dán URL | `[open-issue] FAIL reason=not_authenticated`; ô báo kèm lệnh `gh auth login --hostname <GH_HOST>`; đăng nhập lại rồi bấm gửi lại thì mở được |
| 8 | Rà output | Dòng `[open-issue] …` chỉ có mã và số; không URL, owner, repo, số, node id |

## Kiểm project đang xem (048)

AC-19, thủ công, không chặn merge. Máy Windows thật đang chạy bản trước 048 với ≥ 2 project trong `config.json`; dataDir giữ nguyên. Không gõ lại tên project, owner hay URL thật.

| Bước | Thao tác | Mong đợi |
|---|---|---|
| 1 | Deploy bản 048 (`pnpm -s service deploy`), giữ dataDir | Khởi động không lỗi, migration lên 12 (`viewing_project` có, chưa có hàng) |
| 2 | Mở `/` và `/backlog` | Cả hai hiện project có `seq` nhỏ nhất; có bộ chọn project, không có "Mọi project" |
| 3 | Chọn project thứ hai ở bộ chọn, bấm `nav-backlog` | Backlog hiện đúng project thứ hai (giữ khi chuyển màn) |
| 4 | `pnpm -s service restart`, mở lại `/` rồi `/backlog` | Cả hai màn vẫn hiện project thứ hai (lưu ở server) |
| 5 | Mở một link cũ `/?project=<seq>` hợp lệ | URL được bỏ `project=`, project đang xem đổi theo |

## Kiểm đăng nhập (029, AC-30)

Thủ công, không chặn merge. Máy Windows thật đang chạy bản trước 029 (có project, đã chọn project đang xem khác `seq` 1), cài bằng service. Không gõ lại tên project, owner hay URL vào file này.

| Bước | Thao tác | Mong đợi |
|---|---|---|
| 1 | `bridge-tools.cmd deploy` bản 029 (CLI của bản cũ) | Deploy OK, không tự rollback (CLI cũ dò `/api/status/summary` từ loopback vẫn qua); `app.log` có `[auth] STATE setup_required` |
| 2 | Mở `http://localhost:4317` | Chuyển tới `/setup`, username điền sẵn login `gh`; tạo admin; Inbox hiện đúng project đã chọn trước nâng cấp; `app.log` có `[auth] SETUP user=1` |
| 3 | Ghi `from=` ở dòng `[auth] LOGIN_FAIL` (đăng nhập sai một lần) | Địa chỉ socket là `127.0.0.1` hay `::ffff:127.0.0.1` (xác nhận cách nhận máy server) |
| 4 | Bấm một toast bản dịch mới | Trình duyệt mở trang issue, không hỏi đăng nhập (cookie `SameSite=Lax` được gửi khi điều hướng cấp cao nhất) |
| 5 | `pnpm -s service restart`, mở lại | Vẫn đăng nhập |
| 6 | `bridge-tools.cmd rollback` (CLI 029 dò app trước 029) rồi `deploy` lại | Cả hai OK; DB rollback theo `RollbackDbPlan` (`user_version` 13 > 12 → khôi phục bản sao, cảnh báo mất tài khoản vừa tạo); deploy lại thì `/setup` lại |
| 7 | Mở `http://<IP LAN của máy>:4317` từ chính máy đó | Host bị chặn như trước khi chưa bật LAN (mặc định, 032) |
| 8 | Đo thời gian đăng nhập (`LOGIN` so với lúc bấm) | `scrypt` `N=2^15` khoảng 50–150 ms; > 300 ms thì giảm `N` (chuỗi băm tự mô tả, không cần migration) |
| 9 | Thử mục "Quên mật khẩu" ở `docs/operations/README.md` trên DB thật | App về `setup_required`, tạo lại admin được |
| 10 | Chạy `gh api user --jq .login` và so với quy tắc username (1–39 ký tự chữ, số, `-`, `_`) | Login hợp lệ; nếu GHES trả dạng khác (vd. có `.`), báo để nới quy tắc `parseUsername` |

## Kiểm phân quyền (030, AC-22)

Thủ công, không chặn merge. Máy Windows thật đang chạy bản 029 và đã có admin. Hôm nay chưa có đường tạo member thật (058/059), nên chỉ kiểm rằng admin không bị ảnh hưởng và migration lên 14.

| Bước | Thao tác | Mong đợi |
|---|---|---|
| 1 | `bridge-tools.cmd deploy` bản 030 | Deploy OK; log `[storage]` có migration lên 14 |
| 2 | Đăng nhập admin, mở Inbox, Backlog, Hàng đợi, Tình trạng | Hiện đủ như trước; sidebar có chuông và ô project |
| 3 | Bấm Dịch ngay, Tạm dừng hàng đợi, đổi project đang xem, đổi mật khẩu, đăng xuất | Chạy như trước (không `403`) |
| 4 | `bridge-tools.cmd rollback` rồi `deploy` lại | Cả hai OK; `RollbackDbPlan` = restore (`user_version` 14 > 13), cảnh báo mất dữ liệu như ADR-0027 |

## Kiểm link mời (058)

Thủ công, không chặn merge. Máy Windows thật chạy bản 030, đã có admin và ít nhất một project đang theo dõi.

| Bước | Thao tác | Mong đợi |
|---|---|---|
| 1 | `bridge-tools.cmd deploy` bản 058 | Deploy OK; log `[storage]` có migration lên 15 |
| 2 | Đăng nhập admin, mở `http://localhost:<port>` | Sidebar có "Quản trị" → "Link mời" cạnh Issue Translator; không vỡ bố cục |
| 3 | Mở Link mời, chọn một project, hạn 7 ngày, Tạo link mời | Hiện link `http://localhost:<port>/invite/<43 ký tự>` và dòng "Đang mời" kèm hạn |
| 4 | Bấm Sao chép, dán vào Notepad | Ra đúng link |
| 5 | Dừng mời link đó, tải lại trang | Hàng chuyển "Đã dừng", không còn nút sao chép và không hiện link |
| 6 | Đọc `app.log` | Có `[auth] INVITE_CREATED …` và `INVITE_STOPPED …`; không có token, `/invite/` hay id project |
| 7 | `bridge-tools.cmd rollback` rồi `deploy` lại | Cả hai OK; `RollbackDbPlan` = restore (`user_version` 15 > 14), cảnh báo mất dữ liệu như ADR-0027 |

## Kiểm tạo tài khoản qua link mời (059)

Thủ công, không chặn merge. Máy Windows thật chạy bản 058/060, đã có admin, ít nhất một project đang theo dõi và một link đang mời.

| Bước | Thao tác | Mong đợi |
|---|---|---|
| 1 | `bridge-tools.cmd deploy` bản 059 | Deploy OK; log `[storage]` có migration lên 17 |
| 2 | Mở link mời trong cửa sổ InPrivate trên chính máy server | Trang "Tạo tài khoản" (không sidebar) liệt kê tool và project của link |
| 3 | Tạo tài khoản `thu-nghiem-059` với mật khẩu tự đặt | Vào app ngay; chỉ thấy Issue Translator, không thấy Quản trị |
| 4 | Admin mở Link mời | Hàng link hiện "1 người đã vào" |
| 5 | Dừng link, mở lại link trong InPrivate | Hiện "Link mời không còn hiệu lực"; `thu-nghiem-059` vẫn đăng nhập được |
| 6 | Đọc `app.log` | Có `INVITE_SIGNUP`, `INVITE_SIGNUP_FAIL reason=stopped`; không có token, `/invite/`, mật khẩu |
| 7 | `bridge-tools.cmd rollback` rồi `deploy` lại | Cả hai OK; `RollbackDbPlan` = restore (`user_version` 17 > 16), cảnh báo mất dữ liệu như ADR-0027 |

## Kiểm chế độ chỉ xem của member (031)

Thủ công, không chặn merge. Máy Windows thật chạy bản 031, admin có từ 2 project, một member được cấp đúng 1 board (link mời 059 hoặc màn Thành viên 033).

| Bước | Thao tác | Mong đợi |
|---|---|---|
| 1 | Member đăng nhập từ trình duyệt khác trên cùng máy (chưa mở LAN) | Chỉ thấy board được cấp ở Inbox, Backlog, `/projects`; không nút ghi (từ 103: có chuông và nút đọc/chưa đọc của riêng member, mục "Kiểm read state theo người (103)") |
| 2 | Member mở vài issue, kể cả mở thẳng URL issue của board khác | Issue của board khác hiện "Không tìm thấy issue" |
| 3 | Admin kiểm chuông | Số chưa đọc không đổi so với trước khi member mở |
| 4 | Member mở thẳng `/onboarding` | Trang "Không có quyền truy cập" (chỉ admin) |

## Kiểm read state theo người (103, AC-17)

Thủ công, không chặn merge. Máy Windows thật đang chạy bản **trước** 103; admin có N issue chưa đọc trên chuông (ghi lại N và các issue đó); có ít nhất một member được cấp board (và, nếu có, một admin thứ hai). Member và admin dùng hai trình duyệt khác nhau (qua LAN nếu đã mở, 032).

| Bước | Thao tác | Mong đợi |
|---|---|---|
| 1 | Deploy bản 103 (`bridge-tools.cmd deploy`; migration `0030` chạy khi khởi động) | App lên bình thường; `[startup]` không lỗi |
| 2 | Mọi admin mở `/` | Chuông mỗi admin đúng N, đúng các issue đã ghi ở trên |
| 3 | Member có sẵn mở `/` | Có chuông, không số; không dòng nào có chấm chưa đọc |
| 4 | Chờ (hoặc Dịch ngay) một bản dịch mới trên board member được cấp | Chuông admin và member cùng tăng, không cần tải lại; dòng issue có chấm ở cả hai |
| 5 | Admin mở issue đó (đã đọc với admin) | Chuông member không đổi |
| 6 | Member bấm "Đánh dấu đã đọc" trên dòng, rồi mở `/projects` | Chuông member giảm, số chưa đọc của board giảm; chuông admin không đổi |
| 7 | Member mở issue rồi bấm "Đánh dấu chưa đọc" | Chuông member tăng lại và không tự đánh dấu lại khi đang xem; admin không đổi |
| 8 | Nếu có admin thứ hai: admin thứ hai bấm "Đánh dấu tất cả đã đọc" | Chuông admin thứ hai hết số; chuông admin kia và member không đổi |

Nếu sai ở bước 2 (số khác N): chụp chuông, dừng, rollback (`bridge-tools.cmd rollback`, mục "Kiểm deploy (020b)") và báo lại; không sửa DB tay.

## Kiểm màn Thành viên (033)

Thủ công, không chặn merge (AC-25). Máy Windows thật chạy bản 058/059/060, đã có admin, ít nhất một project đang theo dõi và một link đang mời.

| Bước | Thao tác | Mong đợi |
|---|---|---|
| 1 | `bridge-tools.cmd deploy` bản 033 | Deploy OK; log `[storage]` có migration lên 18 |
| 2 | Admin mở Quản trị → Thành viên | Danh sách có admin ("Bạn", chỉ sửa username) và các member kèm trạng thái, link nguồn, lần đăng nhập cuối |
| 3 | Tạo member qua link mời trong InPrivate (từ chính máy), rồi khoá member đó | Cửa sổ InPrivate bị đăng xuất ở thao tác kế tiếp; đăng nhập lại báo "Tài khoản đã bị khoá"; khung xác nhận khoá nhắc link nguồn còn đang mời |
| 4 | Mở khoá, member đăng nhập lại | Vào được, quyền cũ giữ nguyên |
| 5 | Đặt lại mật khẩu member | Hiện mật khẩu tạm một lần; dùng nó đăng nhập thì bị buộc đổi mật khẩu; bấm Xong rồi tải lại thì không còn mật khẩu tạm |
| 6 | Sửa quyền (đổi project) và sửa username của member | Member không bị đăng xuất; đăng nhập bằng username mới được |
| 7 | Đọc `app.log` | Có `[auth] MEMBER_ACCESS_SET`, `ACCOUNT_LOCKED`, `ACCOUNT_UNLOCKED`, `PASSWORD_RESET`, `USERNAME_CHANGED`, `LOGIN_FAIL reason=account_locked`; không có mật khẩu tạm, username, id project |
| 8 | `bridge-tools.cmd user list` | Mỗi dòng có `locked=yes\|no` |
| 9 | `bridge-tools.cmd rollback` rồi `deploy` lại | Cả hai OK; `RollbackDbPlan` = restore (`user_version` 18 > 17), cảnh báo mất dữ liệu như ADR-0027 |
| 10 (062) | Nâng một member lên admin rồi hạ lại; thử khoá/đặt lại mật khẩu admin thứ hai; đọc `app.log` | Người bị nâng/hạ không bị đăng xuất; không tự hạ/khoá được mình; `app.log` có `[auth] ROLE_CHANGED user=<id> by=<id> from=… to=…` |

## Kiểm trang tình trạng (009)

Chạy trên máy Windows thật với `pnpm start` (`GH_HOST`, `config.json` và `config/claude-cli.local.json` như mục "Kiểm hàng đợi dịch"). Mở `http://localhost:4317/status`. Gõ lại **chỉ** các dòng `[check]` và kết luận ngắn, không gõ login, host, đường dẫn. Kết quả của các mục "Cần kiểm chứng" #1, #2, #4 trong `docs/features/009-status-page/spec.md` ghi vào `docs/spikes/` (hoặc cuối file này) rồi cập nhật spec và `fake-gh.mjs` nếu khác dự đoán.

| Bước | Thao tác | Mong đợi |
|---|---|---|
| 1 | `pnpm start`, mở `/status` ngay sau khi có `listening on …` | Có dòng `[check] gh=OK claude=OK` sau vài giây; trang hiện "Đã đăng nhập" (login, host) và "Chạy được" (phiên bản) với giờ kiểm; sidebar không có huy hiệu |
| 2 | Chờ một chu kỳ `[poll]`; xem khối Poll board | Chu kỳ cuối và "Lần thành công cuối" đúng giờ máy; tự làm mới sau vài giây, không cần tải lại |
| 3 | `gh auth logout --hostname $env:GH_HOST`, bấm "Kiểm lại" | Dòng `[check] gh=FAIL:not_authenticated claude=OK`; khối GitHub hiện lệnh `gh auth login --hostname <host>` chép được; huy hiệu sidebar hiện "1"; chu kỳ poll kế tiếp `[poll] FAIL github:not_authenticated` thì khối Poll cũng lỗi (huy hiệu "2"). Đăng nhập lại, "Kiểm lại" → hết lỗi, huy hiệu mất sau chu kỳ poll thành công. (Cần kiểm chứng #1) |
| 4 | `gh auth refresh --remove-scopes read:project --hostname $env:GH_HOST`, "Kiểm lại"; rồi `gh auth refresh -s read:project` và kiểm lại | Mong `[check] gh=FAIL:scope_missing`, rồi `gh=OK`. Nếu GHES không báo lỗi scope ở `viewer.projectsV2` thì ghi lại (checkAccess chỉ kiểm đăng nhập, scope dựa vào dòng poll). (Cần kiểm chứng #1) |
| 5 | Đổi tên `config/claude-cli.local.json` rồi "Kiểm lại"; sửa `timeoutSeconds` thành `5`; trả lại | `claude=FAIL:config_missing`, rồi `claude=FAIL:config_invalid:timeoutSeconds`; khối Claude CLI nêu đường dẫn file và cách sửa; trả lại → `claude=OK` |
| 6 | Với `config/claude-cli.local.json` thật (có `--model`/`--settings` trong `args` nếu bạn dùng), bấm "Kiểm lại" | `claude=OK` với phiên bản; không tốn lượt dùng. Lỗi `process_failed` mà chạy tay `command` + `args` + `--version` vẫn thoát 0 thì ghi lại (có thể phải lọc `--model`). Xem thư mục tạm rỗng của lần chạy có bị xoá không, `--version` có tự cập nhật gì không. (Cần kiểm chứng #2, #4) |
| 7 | Sửa `command` thành đường dẫn sai, "Kiểm lại" | `claude=FAIL:not_found`; khối hiện "Không chạy được lệnh trong cấu hình" |
| 8 | Dịch một issue bằng Claude đã đăng xuất / cấu hình sai khiến job lỗi | Khối "Lần gọi model cuối" (trước 072: "Lần gọi Claude cuối") hiện lỗi ngay (trước khi job hết số lần thử); sidebar huy hiệu; job lỗi theo mã hiện ở khối Hàng đợi |
| 9 | Rà output | Dòng `[check]` chỉ có mã (`gh=…`, `claude=…`); không login, host, đường dẫn, phiên bản |

Dòng `[check]`: `[check] gh=<OK|FAIL:<mã GitHub>> claude=<OK|FAIL:<mã cấu hình>[:<field>]|FAIL:<not_found|timeout|process_failed>>`, in một lần khi khởi động và sau mỗi lần "Kiểm lại" ở nhánh thật. Từ 072 dòng nối thêm ` provider=<claude-cli|anthropic-api>` và, khi đang dùng API, ` api=<OK|OK:model_unlisted|FAIL:…>` (xem mục "Kiểm provider dưới Task Scheduler (072)").


### Kiểm log ra file (009 Phần B, AC-31)

Chạy `pnpm start` trên máy Windows thật vài phút. File log: `%LOCALAPPDATA%\gh-issue-translator\logs\app.log` (trang `/status` hiện đúng đường dẫn này ở "status-log-file").

| Bước | Thao tác | Mong đợi |
|---|---|---|
| L1 | `pnpm start`, chờ ít nhất một chu kỳ `[poll]`, mở `app.log` | Có `listening on …`, `[check] …`, `[poll] …`; mỗi dòng bắt đầu bằng giờ ISO UTC (`2026-…Z`), nội dung dòng giống hệt stdout; UTF-8, xuống dòng `\n` |
| L2 | Ctrl+C rồi `pnpm start` lại | File ghi nối tiếp (không bị xoá); dòng cũ còn nguyên |
| L3 | Chạy `pnpm start` lần hai khi lần một đang chạy | `[startup] FAIL already_running` chỉ ra màn hình; `app.log` của instance đầu không có dòng mới nào từ instance hai |
| L4 | Mở `/status` | Hiện đúng đường dẫn `app.log`; mở file bằng Notepad trong lúc app chạy rồi xem app vẫn ghi tiếp, không có `[log] FAIL` |
| L5 | (tuỳ chọn) Nối file tới >1 MiB hoặc chờ lâu | Xuất hiện `app.1.log`; tối đa `app.log` + `app.1…4.log`; nếu đổi tên lỗi (EPERM/EBUSY do chương trình khác giữ file) thì đúng một dòng `[log] FAIL code=…` |
| L6 | Rà file | Không có nội dung issue, bản dịch, stderr của gh/claude, stack trace |


## Kiểm chạy nền (020a)

Chạy trên máy Windows công ty, user thường (không admin), theo `docs/operations/README.md`. Điều kiện trước: Node, pnpm, `gh` đã đăng nhập, `GH_HOST` trong phiên cài, `config.json`, `config/claude-cli.local.json`. Gõ lại **chỉ** các dòng `[service]`, `[launcher]`, `[startup]` và kết luận ngắn (không gõ login, host, đường dẫn). Kết quả của các mục "Cần kiểm chứng" trong ADR-0026 (W1, W3, W7a, W7b) ghi vào ADR-0026 mục "Ghi nhận khi triển khai" rồi đổi trạng thái ADR sang Accepted khi đạt.

| Bước | Thao tác | Mong đợi |
|---|---|---|
| W0 | Dừng `pnpm start` đang chạy trong terminal. Ghi `npm_execpath` của pnpm (`pnpm -s exec node -p "process.env.npm_execpath"`; đuôi `.exe` chạy thẳng, `.js/.cjs/.mjs` qua node, đuôi khác → `not_via_pnpm`). Tải zip, giải nén, `pnpm install`, `pnpm -s service install`; thử thêm một lần với `--dir` có chữ Việt (vd `C:\tools\Công cụ`) rồi `bridge-tools.cmd status` (cmd.exe đọc `.bat` theo code page OEM: file không nhúng đường dẫn cài, dùng `%~dp0` + `chcp 65001`) | `[service] OK install release=… port=4317`; `C:\tools\bridge-tools\releases\<id>` có `node_modules`, `apps\app\web\dist`, `build-info.json`, `config\claude-cli.local.json` |
| W1 | (trong W0) User không phải admin | Đăng ký được task có trigger lúc đăng nhập. Không được → ghi `code=` của `step=register_task`, dừng, báo (Câu 4) |
| W2 | `schtasks /query /tn "Bridge Tools" /xml` | Có `LogonTrigger` với `UserId` của mình, `ExecutionTimeLimit` `PT0S`, `DisallowStartIfOnBatteries` false, `StopIfGoingOnBatteries` false, `MultipleInstancesPolicy` IgnoreNew, không có `RestartOnFailure` |
| W3 | Đăng xuất rồi đăng nhập lại | Sau ~30 s app tự chạy (mở `http://localhost:4317` được). Ghi lại: có thấy cửa sổ chớp không, bao lâu. Không có cửa sổ console nào ở lại. Task Manager: một `powershell.exe` + một `node.exe` launcher + một `node.exe` app |
| W4 | Khởi động lại máy, đăng nhập | Như W3; `/status` poll chạy; `app.log` có `[startup] version=<id> commit=…`; job dở trước khi tắt máy được dịch tiếp (`[queue] START recovered=…`), không toast trùng |
| W5 | Có issue mới trên board (hoặc chờ) | Toast tiếng Việt hiện khi app chạy bằng task; bấm toast mở `http://localhost:4317/issues/<id>` |
| W6 | `/status` | Hiện phiên bản `<id>` (và commit nếu cài từ thư mục `brigde-tools-<sha>`); `GH_HOST` đúng (đã lấy từ `service.json`, không cần `setx`); `gh` OK trên /status khi app chạy bằng task (launcher bù `APPDATA`/`LOCALAPPDATA` nếu task thiếu) |
| W7 | Khi đang dịch một job (`claude` có trong Task Manager): (a) `Stop-ScheduledTask -TaskName "Bridge Tools"` một mình, xem Task Manager, rồi (b) `bridge-tools.cmd stop` | (a) ghi lại: node app / `claude` có còn sống không (cập nhật ADR-0026 "Cần kiểm chứng"). (b) `[service] OK stop`; không còn `node.exe` app, `claude`, `gh` nào của app; `localhost:4317` không mở được |
| W8 | `bridge-tools.cmd start`, rồi `status` | `[service] OK start …`; `status` `task=running app=up release=<id> version=<id>` |
| W9 | Task đang chạy, mở terminal `pnpm start` trong thư mục nguồn | `[startup] FAIL already_running`, task không bị ảnh hưởng |
| W10 | `bridge-tools.cmd stop`; `pnpm start` trong terminal; `bridge-tools.cmd start`; `status` | `start` → `FAIL start running_outside_task`; `status` có `note=running_outside_task`. Dừng `pnpm start`, `start` lại → OK |
| W11 | Sửa `config.json` sai (vd `pollIntervalMin: 0`), `restart`, `status`, mở `service.log` | `start_timeout`; `status` `last_result=0x2:lỗi cấu hình`; `service.log` có `[startup] FAIL config_invalid field=pollIntervalMin`. Sửa lại, `restart` → OK |
| W12 | (Laptop) rút sạc khi app đang chạy | App vẫn chạy |
| W13 | `bridge-tools.cmd uninstall` | `[service] OK uninstall`; Task Scheduler không còn "Bridge Tools"; app không chạy; `dataDir` nguyên vẹn. Xoá tay `C:\tools\bridge-tools` được (không có file bị khoá) |
| W14 | Rà output các lệnh | Dòng `[service] FAIL …` không có đường dẫn, `GH_HOST`, login |

Ghi chú theo review (không sửa code): N4 task mặc định Priority 7 — dịch chậm thì cân nhắc đăng ký với `-Priority 5/6`; N5 `user` lấy từ `USERDOMAIN\USERNAME` có thể sai trên máy Entra ID (so với `whoami` nếu `register_task` lỗi); N8 `stop` đúng lúc launcher vừa khởi động có thể race (chạy lại `status`/`stop`).

W1 hoặc W3 không đạt: ghi Workflow log trong `docs/features/020a-background-service/spec.md`, báo user (phương án lùi: lối tắt Startup folder hoặc `conhost --headless`, story riêng).

## Kiểm chạy nền trên macOS (179, 182)

Chạy trên Mac mini thật, theo `docs/operations/macos.md`. Không có CI macOS nên các điểm này chỉ kiểm được ở đây. Gõ lại **chỉ** các dòng `[service]`, `[launcher]`, `[deploy]`, `[rollback]` và nội dung hộp thoại của macOS; không gửi đường dẫn, tên máy chủ hay login. Thử sớm bằng dữ liệu thử: spec `docs/features/179-macos-background-service/spec.md`, mục "Thử sớm ngay sau story này".

| # | Làm | Mong đợi |
|---|---|---|
| M1 | Cài lần đầu, mở `localhost:4317` | AC-1. Ghi lại mọi hộp thoại, và macOS có báo chặn mục chạy nền không (máy công ty có thể bị chính sách chặn) |
| M2 | Khởi động lại máy, đăng nhập | App lên trong 1 phút, không mở Terminal |
| M3 | Xem `/status` khi app chạy nền, dịch thử một issue tiếng Nhật | `gh` và cách gọi model đều OK, bản dịch không lỗi chữ. Ghi lại macOS có hỏi quyền Local Network không; từ chối rồi bật lại để biết lỗi trông thế nào |
| M4 | `stop` lúc đang dịch | Không còn `node`, `claude`, `gh` của app |
| M5 | Dừng nóng process `main.ts` của app rồi `status`, `start` | `last_result` khác 0, `start` OK |
| M5b | Tắt app trong System Settings, Login Items | `status` in `task=disabled`. Không phải thì ghi lại dòng `status` và `start` in ra |
| M6 | Deploy zip tải bằng Safari và bằng Chrome, một lần gõ lệnh và một lần bấm đúp lối tắt | Như mục Deploy của `docs/operations/macos.md`. Ghi lại mọi hộp thoại hỏi quyền Downloads, Desktop; giờ `downloaded=` có đúng lúc tải không; Safari có tự giải nén không |
| M7 | Rollback ngay sau deploy | Về bản trước, dữ liệu còn đủ |
| M8 | Bật LAN, mở từ máy khác | Vào được trang đăng nhập; ghi lại hộp thoại firewall |
| M9 | Nâng cấp node đúng cách đã cài, rồi `restart` | App vẫn lên; với nvm, fnm: lên tới khi xoá bản node cũ |
| M10 | Rút điện, cắm lại | Đúng như bảng "sau khi mất điện" |
| M11 | Để qua đêm không đụng máy | App vẫn trả lời, `[poll]` đều |

## Kiểm chuyển máy: đóng gói trên Windows, khôi phục trên Mac (180, 183)

Làm theo mục "Chuyển sang máy khác" của `docs/operations/README.md` rồi mục "Chuyển từ máy khác sang" của `docs/operations/macos.md`. Đã chạy cả chuỗi trên Linux với dữ liệu giả (2026-12-24); chưa chạy trên máy thật nào. Chỉ gõ lại các dòng `[pack]`, `[restore]`, `[service]`; không gõ lại lệnh có mã SHA-256 và không gõ mật khẩu.

| # | Làm | Mong đợi |
|---|---|---|
| P1 | Windows: `bridge-tools.cmd pack`, lần đầu trả lời `n`, lần sau `y`. Gõ mật khẩu bằng đúng bộ gõ tiếng Việt đang dùng | Lần đầu `CANCEL`, app vẫn chạy. Lần sau đủ hai danh sách, chữ Việt đúng, mật khẩu không hiện; `[pack] OK`. Ghi lại: số giây app dừng, cỡ file, lệnh in ra có chép được nguyên một dòng không |
| P1b | Windows: chạy lại `pack`, bấm Ctrl+C ở `STEP seal` hoặc `STEP archive` (làm trước P1 để app còn đang chạy) | `FAIL … reason=interrupted restart=ok`, `status` in `app=up` |
| P2 | Windows: đăng xuất rồi đăng nhập lại | App không tự chạy, `status` in `task=disabled app=down`. Ghi lại nếu P1 in `WARN task_not_disabled` |
| P3 | Dán lệnh một dòng khi còn thiếu công cụ | `FAIL tools_missing`, liệt kê đủ, đúng lệnh cài. Ghi lại macOS có chặn chạy `setup-mac.sh` vừa giải nén không, `/usr/bin/tar` có đọc được gói do Windows tạo không |
| P4 | Chạy lại khi đủ công cụ | `[restore] OK`; đăng nhập bằng tài khoản cũ, mở một issue, xem Todo, gọi AI một lần, xem worklog Jira. Gõ mật khẩu bằng đúng bộ gõ tiếng Việt đang dùng |
| P5 | Ngắt mạng giữa `pnpm install` rồi chạy lại | Đi tiếp tới khi xong, không phải dọn gì |
| P6 | Xem `/status` | `gh` và cách gọi model đang dùng đều OK |
| P7 | Theo mục "Quay về Windows": gỡ app trên Mac, bật lại Windows, rồi khởi động lại Mac | App Windows chạy với dữ liệu lúc đóng gói; app Mac không tự lên |

Khi M1 hoặc M5b lệch: chạy `launchctl print gui/$(id -u)/local.bridge-tools` và gõ lại các dòng `pid`, `state`, `last exit code`.

## Kiểm deploy (020b)

Chạy trên máy Windows công ty, user thường, sau khi cài theo `docs/operations/README.md` (bản đã có `deploy`). Điều kiện trước: bản cài chạy được (`bridge-tools.cmd status` → `app=up`), có ít nhất một zip bản mới hơn tải về qua trình duyệt. Gõ lại **chỉ** các dòng `[deploy]`, `[rollback]`, `[service]` và kết luận ngắn (không gõ login, host, đường dẫn). Kết quả của các mục "Cần kiểm chứng" trong ADR-0027 (D0, D1, D2, D3, D4, D6, D10) ghi vào ADR-0027 mục "Ghi nhận khi triển khai" rồi đổi trạng thái ADR sang Accepted khi đạt.

| Bước | Thao tác | Mong đợi |
|---|---|---|
| D0 | Bản đang cài là 020a (chưa có `deploy`): `bridge-tools.cmd uninstall`, giải nén zip có 020b, `pnpm install`, `pnpm -s service install` | `[service] OK install …`; Desktop (cả khi Desktop nằm trong OneDrive) có `Deploy Bridge Tools.cmd`; dữ liệu cũ còn (Inbox như trước) |
| D1 | Tải zip mới bằng Edge (và Chrome nếu có) vào Downloads; ghi lại Downloads có bị chuyển hướng không | Bấm đúp lối tắt: dòng INFO đúng tên file và giờ tải (so với giờ tải thật trong trình duyệt), hỏi `Deploy file này? (y/N)`, chữ Việt hiển thị đúng; trả `n` → `CANCEL`, cửa sổ chờ bấm phím |
| D2 | Bấm lại, trả `y` | Các dòng STEP lần lượt; app vẫn mở được trong lúc `pnpm_install`/`pnpm_build`; `[deploy] OK release=<mới> previous=<cũ>`; `/status` hiện phiên bản mới; app dừng bao lâu (ghi lại); `--strip-components` đúng (`releases\<id>\package.json` có, không có lớp `brigde-tools-main\`) |
| D3 | Chép zip, cắt đôi file (`fsutil file seteof <file> <nửa kích thước>`), `bridge-tools.cmd deploy <file cắt>` | `[deploy] FAIL zip_corrupt` (tar thoát ≠ 0), không tạo release |
| D4 | Trong cửa sổ mới (không qua pnpm) `bridge-tools.cmd deploy` với zip mới hơn | `pnpm install` chạy qua `cmd /c pnpm` (corepack hoặc pnpm toàn cục); ghi lại `npm_execpath` có/không; nếu `exit=9009` thì ghi PATH có pnpm không |
| D5 | Deploy lại đúng zip vừa deploy | `FAIL already_deployed` |
| D6 | Có Git for Windows trong PATH (`where tar` ra GNU tar trước) | Deploy vẫn giải nén được (dùng `System32\tar.exe`) |
| D7 | Đang dịch một job thì deploy | Sau OK: job dịch tiếp (`[queue] START recovered=…`), không toast trùng; `backups\app-*.db` mở được (DB Browser hoặc `sqlite3`) |
| D8 | Làm bản mới hỏng có chủ đích: giải nén zip, thêm `process.exit(1)` vào đầu `apps\app\src\main.ts`, nén lại thành `brigde-tools-broken.zip` (giữ một thư mục gốc), `bridge-tools.cmd deploy <file>` | `FAIL step=start reason=start_timeout rollback=ok`; `/status` về phiên bản cũ; `releases\<mới>` bị xoá; dữ liệu nguyên vẹn |
| D9 | `bridge-tools.cmd rollback` sau D2 (bản mới không thêm migration) | `INFO … db=keep`, hỏi; `y` → `[rollback] OK … db=kept`; dữ liệu ghi sau deploy còn |
| D10 | Deploy bản có migration mới, dùng vài phút (đánh dấu đã đọc vài issue), rồi `rollback` | `db=restore backup_at=…`, `WARN data_loss`; `OK … db=restored` + `backup=`; trạng thái đọc trở về lúc deploy |
| D11 | `rollback` lần nữa | `FAIL no_previous` |
| D12 | Deploy ba lần liên tiếp (zip tải mới mỗi lần) | Còn đúng 3 thư mục trong `releases` (gồm hiện hành + trước), `backups` ≤ 4 file; xoá được thư mục cũ (không bị khoá) |
| D13 | Bấm đúp lối tắt hai lần nhanh | Cửa sổ thứ hai `FAIL deploy_in_progress` (sau khi trả lời hoặc ngay lúc kiểm) |
| D14 | `bridge-tools.cmd uninstall` | Lối tắt Desktop bị xoá; `dataDir\backups` còn |

Ghi chú: Dòng `[rollback] FAIL task_disabled` (task bị tắt) chưa có trong bảng spec, kiểm khi tiện.

## Kiểm sao lưu định kỳ (156)

Trên máy Windows thật, sau khi deploy bản 156 (không chặn merge). Spec: `docs/features/156-periodic-db-backup/spec.md`. Chỉ gõ lại dòng `[backup]` và kết luận ngắn (không đường dẫn, không dữ liệu).

| Bước | Thao tác | Mong đợi |
|---|---|---|
| B1 | Deploy, chờ 3 phút | `app.log` có `[backup] OK`; ghi lại `mb` và `ms`. `ms` trên 1000 → xét lại worker thread (ADR-0062). `FAIL reason=write_failed` (hoặc `[deploy] FAIL step=backup reason=write_failed`) → xem antivirus có chặn `fsync` hay đổi tên không |
| B2 | Deploy ba lần | Số bản `auto-` trong `<dataDir>\backups` không giảm vì deploy |
| B3 | Làm mục "Khôi phục từ bản sao", phần A, với một bản `auto-` trên bản chép của `dataDir` | App lên, thấy việc cũ |
| B4 | Để máy ngủ qua đêm | Có bản của ngày mới trong khoảng một giờ sau khi máy thức |

Kết quả: (chưa chạy)

## Kiểm truy cập LAN (032, AC-17)

Thủ công, user chạy trên laptop thật khi quyết định bật LAN; cần một máy đồng nghiệp cùng mạng công ty. Không chặn merge (mặc định app vẫn chỉ nghe `127.0.0.1`). Bước 0 khuyến nghị, không bắt buộc. Kết quả ghi vào Workflow log của `docs/features/032-lan-access/spec.md`. Bước nào fail thì tắt LAN (`"enabled": false`, `restart`) và `/roadmap replan`. Hướng dẫn bật/tắt: `docs/operations/README.md` mục "Mở truy cập LAN (032)".

| Bước | Thao tác | Mong đợi |
|---|---|---|
| 0 (khuyến nghị) | Chạy gom bảng kiểm Windows của 029, 030, 058, 059, 060, 033/063, 052 (các mục trên); đối chiếu chính sách dữ liệu công ty về chia sẻ trong LAN (ADR-0014) | Đều qua; ghi kết quả |
| 1 | `bridge-tools.cmd status`, `deploy` bản 032 (chưa sửa `config.json`) | Deploy OK; log `[startup] network=loopback bind=127.0.0.1 port=4317` |
| 2 | Từ máy đồng nghiệp mở `http://<tên máy>:4317` | Không kết nối được (app chưa nghe LAN) |
| 3 | Lấy tên máy (`hostname`) và IP (`ipconfig`); khai `"lan": { "enabled": true, "hosts": ["<tên máy>", "<IP>"] }` trong `config.json`; `bridge-tools.cmd restart` | Hai dòng OK; log `[startup] network=lan bind=0.0.0.0 port=4317 hosts=2`; `status` `app=up` |
| 4 | Ghi lại có hộp thoại Windows Defender Firewall hiện ra không (task chạy ẩn), đã chọn gì | Ghi kết quả (Cần kiểm chứng) |
| 5 | Từ máy đồng nghiệp mở `http://<tên máy>:4317` rồi `http://<IP>:4317` | Thấy trang đăng nhập. Không mở được → tạo rule firewall (lệnh trong README, quyền admin cục bộ) rồi thử lại; vẫn không được → ghi lỗi, tắt LAN, `/roadmap replan` |
| 6 | Từ máy đồng nghiệp mở `http://<IP khác của laptop, nếu có>:4317` hoặc dùng IP không khai | `403` (JSON `forbidden_host`) |
| 7 | Admin (trên laptop, `localhost`) tạo link mời chỉ một board | Link dạng `http://<tên máy>:4317/invite/…`; Notice nhắc LAN không còn; nút Sao chép chạy (laptop là `localhost`) |
| 8 | Đồng nghiệp mở link, tạo tài khoản, xem translator | Chỉ thấy board được cấp; không có Hàng đợi, Tình trạng, Quản trị; trang tự cập nhật khi có bản dịch mới (052 qua LAN, SharedWorker trên HTTP không phải `localhost`; `edge://inspect/#workers`) |
| 9 | Admin dừng link; đồng nghiệp thứ hai mở link | "Link mời không còn hiệu lực" |
| 10 | Admin khoá tài khoản đồng nghiệp; đồng nghiệp tải lại trang | Bị đưa về đăng nhập; đăng nhập báo "Tài khoản đã bị khoá" |
| 11 | Mở toast issue mới trên laptop | Mở `http://localhost:4317/issues/…`, admin vẫn đăng nhập |
| 12 | `bridge-tools.cmd status`, `restart`, `deploy` (cùng zip), `rollback` rồi `deploy` lại | Đều OK (probe qua `127.0.0.1` khi bind `0.0.0.0`); sau rollback về trước 032 log không có `network=`, máy đồng nghiệp không kết nối được; deploy lại thì LAN bật lại |
| 13 | Trong khi app chạy nền ở LAN, chạy `pnpm dev` với `PORT=4317` ở repo | Ghi kết quả: `port_in_use` hay cả hai cùng chạy (Cần kiểm chứng; luôn dùng `PORT` khác cho `pnpm dev`) |
| 14 | Đọc `app.log` | Không có tên máy/IP đã khai trong dòng `[startup]`; `[auth] LOGIN … from=<IP đồng nghiệp>` |
| 15 | Đặt `"enabled": false`, `restart` | Log `network=loopback`; máy đồng nghiệp không kết nối được |

## Kiểm khôi phục mật khẩu (060)

Chạy trên máy Windows công ty, bản cài đã có 060 (migration 0016) đang chạy nền, ít nhất một tài khoản. Gõ lại **chỉ** các dòng `[user]` (che mật khẩu tạm khi chép) và kết luận ngắn; không gõ username thật nếu là dữ liệu công ty. Không chặn merge. Hướng dẫn dùng: `docs/operations/README.md` mục "Quên mật khẩu" (AC-23).

| Bước | Thao tác | Mong đợi |
|---|---|---|
| U1 | Đăng nhập cùng một tài khoản ở hai trình duyệt; chạy `bridge-tools.cmd user list` (app đang chạy) | `[user] db=<…>\app.db`, `OK list accounts=<n>`, dòng tài khoản có `sessions=2 must_change=no` |
| U2 | `bridge-tools.cmd user reset-password <username>`, trả `y` | `OK reset-password … revoked=2`, một dòng `TEMP_PASSWORD xxxx-xxxx-xxxx-xxxx`, dòng hướng dẫn. Trả `n` hoặc Enter: `CANCEL`, không đổi gì |
| U3 | Thao tác tiếp ở cả hai trình duyệt, không restart app | Cả hai về `/login` ở thao tác kế tiếp |
| U4 | Đăng nhập bằng mật khẩu tạm | Chuyển tới `/change-password`, không sidebar; mở trang khác vẫn bị đưa về đó; đổi mật khẩu xong dùng được app; `user list` cho `must_change=no` |
| U5 | `bridge-tools.cmd stop`; `user reset-password <username> --yes`; `bridge-tools.cmd start` | Reset chạy được khi app tắt; mật khẩu tạm mới đăng nhập được sau `start` |
| U6 | Mở `logs\app.log` | Có `[auth] LOGIN user=<id> must_change=1` và `PASSWORD_CHANGED … forced=1`; **không** có mật khẩu tạm |
| U7 | `user reset-password khong-co`; chạy với `APP_DATA_DIR` trỏ thư mục trống; `echo y \| bridge-tools.cmd user reset-password <username>` | `FAIL user_not_found` (exit 2, không hỏi); `FAIL db_missing`, không tạo `app.db`; pipe `y` hoạt động (EOF = không) |

## Kiểm kho bí mật AI (067, AC-20)

Bảng kiểm tay trên máy Windows thật (bản có 067 đã deploy, chạy nền bằng Task Scheduler). Không dán key thật vào chat hay ticket.

1. Đăng nhập admin, lưu base URL rồi key ở trang Cài đặt AI (`/admin/ai-settings`, 068) hoặc qua API (PowerShell với phiên đã đăng nhập: `PUT /api/admin/ai-settings/base-url` rồi `PUT /api/admin/ai-settings/app-key`).
2. File khoá chủ tồn tại: `Test-Path "$env:LOCALAPPDATA\gh-issue-translator\secrets\ai-master.key"` trả `True`.
3. Quyền file: `icacls "$env:LOCALAPPDATA\gh-issue-translator\secrets\ai-master.key"` chỉ liệt kê user hiện tại, `SYSTEM`, `Administrators`. Thừa ai khác thì ghi lại (ACL thừa hưởng từ `%LOCALAPPDATA%`).
4. `findstr /s /i /c:"<một đoạn giữa của key>" /c:"<host LiteLLM>" "$env:LOCALAPPDATA\gh-issue-translator\app.db" "$env:LOCALAPPDATA\gh-issue-translator\backups\*.db" "$env:LOCALAPPDATA\gh-issue-translator\logs\*.log"` không thấy gì.
5. Deploy bản kế (`pnpm -s service deploy`), rollback (`pnpm -s service rollback`), rồi khởi động lại máy. Sau mỗi lần, `logs\app.log` có `[ai-secrets] STATE baseUrl=set appKey=set` và `GET /api/admin/ai-settings` vẫn `state: "set"` cho cả hai.
6. (Tuỳ chọn) Đổi tên `ai-master.key` rồi khởi động lại: log có `STATE … needs_reentry` và `NEEDS_REENTRY … reason=master_key_missing`; app vẫn chạy. Đổi tên lại: `GET` trả `set` mà không cần khởi động lại.

### Phần 068: trang Cài đặt AI, kiểm thử kết nối (AC-20)

Bản có 068 đã deploy, chạy nền (Task Scheduler), LiteLLM thật, mạng công ty. Ghi lại kết quả từng dòng (không dán key, host).

| Bước | Thao tác | Mong đợi |
|---|---|---|
| A1 | Trên trang Cài đặt AI: đặt base URL + key thật, bấm "Lấy danh sách model" (ô key còn trống: dùng key đã lưu) | Gợi ý có model alias mà `pnpm -s litellm-check` thấy (dòng `models total=`) |
| A2 | Bấm "Kiểm thử" | "Kết nối được", có model của key trong danh sách |
| A3 | So dấu vân trên trang với `env hash=` của `pnpm -s litellm-check` cho cùng URL | Bằng nhau |
| A4 | Gõ vào ô key một token sai một ký tự, bấm "Lấy danh sách model" | "Không lấy được danh sách model: key bị từ chối (401)." (`key_rejected`); trạng thái key không đổi |
| A5 | Tắt VPN, bấm "Kiểm thử" | `unreachable`; ghi lại `reason` thực tế (dòng `[ai-secrets] CHECK … reason=` trong `logs\app.log`) |
| A6 | Xem `/v1/models` có `has_more`/phân trang không (`litellm-check` hoặc trình duyệt với key) | Ghi lại; nếu có, gợi ý chỉ là trang đầu (admin vẫn gõ tay được) |
| A7 | `findstr /s /i /c:"<một đoạn giữa của key>" /c:"<host LiteLLM>" "$env:LOCALAPPDATA\gh-issue-translator\logs\*.log"` | Không thấy gì; mỗi lần kiểm thử có đúng một dòng `[ai-secrets] CHECK`, không có model hay id |

### Phần 073: key AI cá nhân trên trang Key AI (AC-18)

Bản có 073 đã deploy, chạy nền (Task Scheduler), LiteLLM thật, admin đã đặt base URL. Cần một member có virtual key LiteLLM **riêng** (không dùng key của app). Ghi lại kết quả từng dòng (không dán key, host).

| Bước | Thao tác | Mong đợi |
|---|---|---|
| U1 | Từ **một máy khác trong LAN**, member đăng nhập, bấm "Tài khoản" ở sidebar rồi "Key AI" ở thanh con | URL `/account/ai-key`, khối "Key AI của bạn" trạng thái "Chưa có"; trang không có địa chỉ LiteLLM |
| U2 | Dán key riêng vào ô Key, bấm "Lấy danh sách model" | Gợi ý giống danh sách model khi dùng key của admin ở 064/068 (**cần kiểm chứng**: `/v1/models` với virtual key của member); ghi lại nếu khác |
| U3 | Chọn model, bấm "Lưu key", rồi "Kiểm thử" | "Đã lưu", dạng che `sk-…<4 ký tự cuối>`; "Kết nối được", có model của key |
| U4 | Trang Cài đặt AI (admin) | Key của app không đổi (dạng che, model như trước) |
| U5 | `findstr /s /i /c:"<một đoạn giữa của key member>" /c:"<host LiteLLM>" "$env:LOCALAPPDATA\gh-issue-translator\app.db" "$env:LOCALAPPDATA\gh-issue-translator\backups\*.db" "$env:LOCALAPPDATA\gh-issue-translator\logs\*.log"` | Không thấy gì; `logs\app.log` có `[ai-secrets] KEY_SAVED owner=user:<id> by=<id> token=replaced` và `CHECK by=<id> … key=user` |
| U6 | Deploy bản kế (`pnpm -s service deploy`), rollback (`pnpm -s service rollback`), khởi động lại máy | Sau mỗi lần, trang Key AI của member vẫn "Đã lưu" (cùng dạng che, model) |

## Kiểm kho bí mật dùng chung (087)

Kiểm tay trên Windows công ty (087 AC-10). Không chặn merge 087 nhưng **phải chạy trước khi deploy 089** (từ 089 khoá chủ giữ thêm Jira PAT của đồng nghiệp). Spec: `docs/features/087-kernel-secret-cipher/spec.md`. Không dán key, URL, host; chỉ ghi dòng log, hash, có/không.

| Bước | Thao tác | Mong đợi |
|---|---|---|
| K0 | Bản **trước 087** đang chạy nền. Ghi lại: `Test-Path "$env:LOCALAPPDATA\gh-issue-translator\secrets\ai-master.key"` và dòng `[ai-secrets] STATE` gần nhất trong `logs\app.log` | Ghi "067 đã lưu key thật trên máy này: có/không" |
| K1 | Nếu K0 là "không": lưu base URL + key (thật hoặc thử) ở trang Cài đặt AI trên bản trước 087 | `[ai-secrets] STATE baseUrl=set appKey=set` sau khi `bridge-tools.cmd restart` |
| K2 | `Get-FileHash "$env:LOCALAPPDATA\gh-issue-translator\secrets\ai-master.key"`; `Get-ChildItem "$env:LOCALAPPDATA\gh-issue-translator\secrets"`; `pnpm -s ai-check` (hoặc "Kiểm thử" trên trang Cài đặt AI) | Ghi hash, danh sách file (chỉ `ai-master.key`), kết quả kiểm thử |
| K3 | Deploy bản có 087 (`pnpm -s service deploy`) | `logs\app.log`: `[ai-secrets] STATE baseUrl=set appKey=set`; **không** có `MASTER_KEY_CREATED`, `MASTER_KEY_SET_ASIDE`, `NEEDS_REENTRY` |
| K4 | Lặp lệnh K2 | Hash **bằng** K2; `secrets\` vẫn chỉ có `ai-master.key`; `ai-check`/"Kiểm thử" cho kết quả như K2 |
| K5 | Trên bản 087: thay key ở trang Cài đặt AI (lưu lại cùng key hoặc key thử), rồi `pnpm -s service rollback` về bản trước 087 | Sau rollback: `STATE baseUrl=set appKey=set` (bản cũ mở được giá trị do kernel niêm phong); hash file khoá không đổi |
| K6 | Deploy lại bản 087 | `STATE baseUrl=set appKey=set`; hash không đổi; không có `MASTER_KEY_*` |

Kết quả: (chưa chạy)

## Kiểm soạn nháp bằng chat (095)

Kiểm tay trên Windows công ty sau khi deploy bản có 095 (chạy nền, LiteLLM thật, admin đã đặt base URL). Cần một người đã lưu **key AI cá nhân** (Phần 073 ở trên) và được cấp Worklog Assistant; nên có kết nối Jira (089) và bộ rule đang dùng (093/094). Spec: `docs/features/095-chat-draft-by-day/spec.md`. Không dán key, host, lời kể hay mã ticket thật vào kết quả; chỉ ghi dòng log, số, có/không.

| Bước | Thao tác | Mong đợi |
|---|---|---|
| C1 | Trang **Worklog theo ngày** → link "Soạn bằng chat" | URL `/worklog-assistant/chat?date=<ngày đang xem>`; cột Chat có dòng "Theo bộ rule đang dùng, phiên bản N" (hoặc Notice chưa có bộ rule); bảng ngày có "Đã log trên Jira" đọc được |
| C2 | Gửi một tin thật ngắn kể 1–2 việc của hôm nay, có thời lượng | Trong ≤ 60 giây: tin AI kèm bảng "Thay đổi nháp lúc HH:mm"; bảng ngày hiện các dòng mới, tổng = đã log + nháp |
| C3 | Xem `logs\app.log` | Đúng một dòng `[worklog-ai] TURN user=<id> kind=operations ops=<n> ms=<n>` cho lượt đó và một `[jira] WORKLOG_READ`; dòng không chứa lời kể, ticket, model. **Ghi `kind`, `ops`, `ms`** |
| C4 | Sửa tay một ô Giờ trên bảng ngày, Lưu; tải lại trang | "Đã lưu."; sau tải lại giá trị vẫn đúng |
| C5 | Gửi tin "trời đẹp quá" | Câu cố định "Mình chỉ giúp soạn log work từ lời kể của bạn." (không bảng); log `kind=off_topic ops=0` |
| C6 | Tạm xoá key cá nhân ở `/account/ai-key`, quay lại trang chat | Notice thiếu key + nút tới `/account/ai-key`, ô soạn vô hiệu; không có dòng `[worklog-ai]` mới. Lưu lại key. (Từ 114: chỉ đúng khi key của app chưa lưu; key của app "Đã lưu" thì chat chạy bằng key chung, xem mục "Kiểm key chung (114)") |
| C7 | `findstr /s /i /c:"<một đoạn giữa của key>" "$env:LOCALAPPDATA\gh-issue-translator\logs\*.log"` | Không thấy gì |

Kết quả: (chưa chạy)

## Kiểm key chung (114)

Kiểm tay trên Windows công ty sau khi deploy bản có 114 (chạy nền, LiteLLM thật), spec `docs/features/114-shared-app-key/spec.md` AC-13. Admin đã đặt base URL và **key của app** ở Cài đặt AI; cần một member được cấp Worklog Assistant **chưa lưu key AI riêng** (có bộ rule đang dùng). Không dán key, host, lời kể hay mã ticket thật vào kết quả; chỉ ghi dòng log, mã HTTP, có/không.

| Bước | Thao tác | Mong đợi |
|---|---|---|
| S1 | Member mở **Tài khoản → Key AI** (`/account/ai-key`) | Phần tử "Tool AI đang dùng key chung của app" ngay dưới câu giới thiệu; không có dạng che, model hay địa chỉ LiteLLM của key app |
| S2 | Member mở trang Soạn log bằng chat, gửi một tin ngắn kể việc | Không có Notice thiếu key; lượt chạy; `logs\app.log` có dòng `[worklog-ai] TURN user=<id> … key=app` (không token, model) |
| S3 | Trên giao diện/API chi tiêu của LiteLLM, xem chi tiêu của virtual key của app quanh lúc S2 | **Cần kiểm chứng:** chi tiêu của lượt S2 ghi vào key của app. Ghi có/không |
| S4 | Admin mở `/admin/ai-settings` | Khối "Key của app" có câu "Key này cũng là key chung: …"; bấm "Xoá key" rồi "Huỷ": hộp có thêm câu về người dùng chưa lưu key riêng |
| S5 | (Tuỳ chọn, nếu đặt được budget nhỏ cho key của app trên LiteLLM) cho key app hết budget, member gửi một tin chat | Người dùng thấy "Gọi AI không thành công… báo admin", không có Notice dẫn tới trang Key AI; dòng `TURN … failed=failed … key=app`. **Ghi mã HTTP LiteLLM trả khi hết budget** (Cần kiểm chứng: 429 hay 400; mã khác 401/403/429 vẫn ra `failed`) |
| S6 | Member lưu key riêng ở trang Key AI, gửi một tin chat | Phần tử đổi sang "Tool AI đang dùng key của bạn"; dòng `TURN … key=user` |

Kết quả: (chưa chạy)

## Kiểm Dịch ngay của member (116)

Kiểm tay trên Windows công ty sau khi deploy bản có 116 (chạy nền, LiteLLM thật), spec `docs/features/116-member-translate/spec.md` AC-20. Radio "Cách gọi model khi dịch" là **API (LiteLLM)**; admin đã đặt base URL và key của app; khối "Phạm vi key chung" bật hàng "Issue Translator (Dịch ngay của thành viên)". Cần hai member được cấp Issue Translator trên cùng một board: **M1 có key AI riêng** (đã lưu ở `/account/ai-key`), **M2 không có key riêng**; mỗi người một issue trên board đó còn nội dung chưa dịch (nút "Dịch ngay (N)" hiện). Không dán key, host, model, tên người hay nội dung issue vào kết quả; chỉ ghi dòng log (đã bỏ phần thừa), mã HTTP, có/không.

| Bước | Thao tác | Mong đợi |
|---|---|---|
| M1 | M1 mở issue của mình, bấm "Dịch ngay" | Câu "Đã đưa … nội dung vào hàng đợi dịch."; `logs\app.log` có `[translate] OK job=<id> … provider=anthropic-api requester=<id của M1> key=user` (không token, model, username) |
| M2 | M2 làm như M1 trên issue của mình | `[translate] OK … requester=<id của M2> key=app` |
| M3 | Admin tạm dừng hàng đợi ở `/queue`, M1 bấm "Dịch ngay" trên một issue khác còn nội dung chưa dịch, admin xem `/queue` rồi tiếp tục hàng đợi | Hàng của job ghi "Yêu cầu bởi <tên M1>" · "Chưa chọn key" (chưa chạy lần nào); khi job đang chạy hoặc đã lỗi, nguồn key là "Key riêng của người yêu cầu" (job của M2: "Key chung của app") |
| M4 | Trên giao diện/API chi tiêu của LiteLLM, xem chi tiêu của virtual key của M1 và của key app quanh lúc M1, M2 | **Cần kiểm chứng (chưa kiểm):** chi tiêu của job M1 ghi vào key của M1, của job M2 vào key của app. Ghi có/không |
| M5 | (Tuỳ chọn, nếu đặt được budget nhỏ cho key của M1 trên LiteLLM) cho key của M1 hết budget, M1 bấm "Dịch ngay" trên một issue còn nội dung chưa dịch | **Cần kiểm chứng (chưa kiểm): LiteLLM trả 429 hay 400 khi hết budget.** 429 → `[translate] FAIL … reason=rate_limited … key=user`, job `failed` ngay (không `RETRY`), trang issue của M1 có Notice "Key AI của bạn đang bị giới hạn", nhãn "Dịch lỗi (key bị giới hạn hoặc hết hạn mức)". 400 → hiện rơi vào lỗi dịch thường: `RETRY … reason=process_failed` tới hết lượt rồi `FAIL … reason=process_failed`, không có Notice lỗi key. Ghi mã HTTP thấy được (từ log LiteLLM) và dòng `[translate]` |
| M6 | (Tuỳ chọn) M1 xoá key riêng khi admin đã tắt hàng "Issue Translator (Dịch ngay của thành viên)", rồi bấm "Dịch ngay" | Notice "Key chung không dùng cho Dịch ngay" có nút "Mở trang Key AI", không job mới, không dòng `[translate]`; bật lại hàng đó sau khi kiểm |

Kết quả: (chưa chạy)

## Kiểm log hàng loạt lên Jira (096)

Kiểm tay trên Windows công ty sau khi deploy bản có 096, bằng PAT thật của chính bạn (đã kết nối Jira, 089), có bộ rule đang dùng. Đây là lần ghi Jira thật đầu tiên (spike 086 chưa chạy): log **một ngày nhỏ, một dòng** trước. Spec: `docs/features/096-log-batch/spec.md` (mục "Cần kiểm chứng trên Jira thật", K1–K11). Không dán token, host, ticket, comment hay worklog id thật vào kết quả; chỉ ghi mã, số, có/không.

| Bước | Thao tác | Mong đợi |
|---|---|---|
| L1 | Chọn một ngày chưa đủ giờ (vd hôm qua); trên trang chat ngày đó nháp **một dòng** 15–30 phút trên ticket chắc chắn được log, description có tham chiếu đúng mẫu; Lưu | Bảng ngày có 1 dòng, không còn thay đổi chưa lưu; nút "Log ngày này lên Jira" bật |
| L2 | Bấm "Log ngày này lên Jira", đọc hộp | 1 dòng, giờ đúng, ticket kèm tiêu đề đúng từ Jira, không dòng bị chặn; log có một `[jira] ISSUE_CHECK … tickets=1 result=ok` |
| L3 | Bấm "Log 1 dòng lên Jira" | Kết quả "Đã log", có "Worklog #<số>", **không** có cảnh báo "Kiểm tra lại trên Jira" (K1–K4) |
| L4 | Bấm "Mở trên Jira" | Worklog có trên ticket, tác giả là bạn, đúng ngày, bắt đầu 09:00, thời lượng và comment đúng (K1, K2). **Ghi** Remaining Estimate trước/sau (K5) |
| L5 | Đóng hộp; xem bảng ngày và trang Worklog theo ngày | Dòng nháp đã rời bảng; "Đã log trên Jira" và trang ngày có dòng mới, tổng ngày đúng |
| L6 | Xem `logs\app.log` | Một `[jira] WORKLOG_WRITE by=<id> result=created ms=<n>` và một `[worklog] LOG_BATCH user=<id> lines=1 logged=1 … verify=0 …`; dòng không chứa ticket, ngày, comment, worklog id. **Ghi `ms=`** của cả hai (K11) |
| L7 | Tuỳ chọn: tự ghép deep link với id vừa có (K9); hỏi một watcher có nhận email không (K6); nháp một ticket không tồn tại rồi mở hộp (K8: dòng bị chặn "Jira không thấy ticket"); thử ticket đã đóng / không có quyền nếu có sẵn (K7: ghi `status=` của `WORKLOG_WRITE`) | Ghi lại mã/số, có/không |
| L8 | Có gì sai | Xoá worklog đó bằng tay trên Jira, ghi lại mã/cảnh báo vào Workflow log của spec; chưa log tiếp các ngày khác |

Kết quả: (chưa chạy)

## Kiểm GitHub login (104)

Thủ công, không chặn merge (AC-17). Máy Windows thật chạy bản 104, `gh` đăng nhập `GH_HOST` như mọi lần, có admin và ít nhất một member có quyền translator vào qua LAN. Spec: `docs/features/104-my-github-login/spec.md`. Không dán login, host hay tên người thật vào kết quả; chỉ ghi có/không, mã và số.

| Bước | Thao tác | Mong đợi |
|---|---|---|
| G1 | `bridge-tools.cmd deploy` bản 104 | Deploy OK; log `[storage]` có migration lên 31 |
| G2 | Mỗi người (admin, member) mở **Tài khoản** (`/account`) | Có mục "GitHub login"; login đang dùng = username "(theo username)"; trạng thái hiện sau tối đa vài giây |
| G3 | Người có username trùng login GHES | "Đã khớp", câu nêu login GHES (đúng hoa thường GHES trả về) |
| G4 | Người có username khác login GHES: gõ login thật vào "Sửa GitHub login", Lưu | "(tự đặt)", "Đã khớp"; gõ sai cú pháp (vd có dấu cách) → lỗi dưới ô, không lưu |
| G5 | Mỗi người mở chuông | Dòng trạng thái đúng ("Đã khớp GitHub: …" hoặc "Chưa khớp GitHub, đang hiện tất cả"); số chuông và danh sách như trước 104 |
| G6 | Ghi lại: lần mở `/account` đầu tiên mất bao lâu tới khi có trạng thái; có `unchecked` không, `reason=` gì | Số giây, mã (đối chiếu kết quả spike 110 nếu đã có) |
| G7 | Tìm trong `logs\app.log` theo login của từng người | Không có dòng nào chứa login; chỉ có `[auth] GITHUB_LOGIN_SET user=<id> source=…` và `[auth] GITHUB_LOGIN_CHECK user=<id> result=…` |
| G8 | `pnpm diagnose`, `bridge-tools.cmd user list` | Không in login GitHub |

Kết quả: (chưa chạy)

## Kiểm liên quan tới tôi (105)

Thủ công, không chặn merge (AC-23). Máy Windows thật chạy bản 105 (R17–R19: bản 107; R20–R23: bản 111), admin và ít nhất một member đã "Đã khớp" GitHub login (mục "Kiểm GitHub login (104)"), một đồng nghiệp có quyền assign trên board. Spec: `docs/features/105-relevant-to-me-bell/spec.md`. Kết quả spike 110 (`docs/spikes/ghes-assignee-login.md`) nên có trước. Không dán login, host, tên người, title hay số issue thật vào kết quả; chỉ ghi có/không, số đếm và mã.

| Bước | Thao tác | Mong đợi |
|---|---|---|
| R1 | `bridge-tools.cmd deploy` bản 105 | Deploy OK; log `[storage]` có migration lên 32; nếu DB có comment cũ: một dòng `[tracking] MENTIONS_INDEXED count=<n>` lúc khởi động (lần khởi động sau không còn) |
| R2 | Người đã khớp mở chuông | Dòng trạng thái "Đang lọc theo `<login>`"; số chuông ≤ số chưa đọc trên Inbox; người chưa khớp: "Chưa khớp GitHub, đang hiện tất cả", số như trước 105 |
| R3 | Đồng nghiệp assign tôi vào một issue trên board (không comment) | Trong một chu kỳ poll, chuông của tôi có issue đó chưa đọc (không cần tải lại); chuông người kia không đổi; không có job dịch mới cho riêng việc assign |
| R4 | Bỏ assign tôi (tôi chưa comment, không bị `@`) | Ở chu kỳ sau issue rời chuông của tôi; trên Inbox issue vẫn giữ trạng thái đọc như trước |
| R5 | Đồng nghiệp comment có `@<login của tôi>` trên một issue khác | Sau khi dịch xong, issue vào chuông của tôi kèm bản dịch; chuông người không liên quan không có |
| R6 | Bấm "Đánh dấu tất cả đã đọc" trên chuông đã lọc | Chuông hết số; issue không liên quan vẫn còn chấm chưa đọc trên Inbox |
| R7 | Trong một tuần dùng thật, mỗi ngày ghi: số chuông (liên quan) và số chưa đọc trên Inbox (A6) | Chỉ hai số mỗi ngày |
| R8 | Tìm trong `logs\app.log` theo login của từng người; so dòng `[poll]` trước/sau 105 | Không dòng nào chứa login; dòng `[poll]` cùng các trường như trước 105 |
| R9 (109) | Đồng nghiệp assign tôi vào một issue, và ở issue khác comment có `@<login của tôi>` | Trong một chu kỳ poll, mục chuông thứ nhất ghi "Được assign", mục thứ hai "Mention bạn" (spec `docs/features/109-bell-item-reasons/spec.md`, AC-13) |
| R10 (109) | Issue tôi đã comment có comment mới của người khác | Mục chuông ghi "Bạn đã comment"; người chưa khớp: không mục nào có nhãn lý do |
| R11 (109) | Trong tuần dùng thật (cùng R7), ghi mục nào có lý do sai hoặc thiếu (cổng M2) | Chỉ mã lý do (`assigned`, `mentioned`, `commented`) và số mục, không nội dung |
| R12 (109) | Tìm trong `logs\app.log` theo login và theo mã lý do | Không dòng nào chứa login hay mã lý do theo người |
| R13 (106) | `bridge-tools.cmd deploy` bản 106; member đã khớp mở một issue không liên quan, bấm "Quan tâm"; sau đó có comment mới trên issue đó | Log `[storage]` có migration lên 33; nút đổi sang trạng thái bật (sao đặc); sau khi dịch xong, chuông member có issue đó, mục ghi "Bạn đang quan tâm"; chuông admin không đổi (spec `docs/features/106-interest-toggle/spec.md`, AC-19) |
| R14 (106) | Admin mở một issue đang trên chuông vì bị `@`, bấm "Quan tâm" (đang bật) để Bỏ quan tâm; sau đó đồng nghiệp comment `@<login admin>` mới | Issue rời chuông admin ngay (không tải lại); có `@` mới thì quay lại chuông |
| R15 (106) | Bỏ quan tâm một issue đang assign cho mình | Nút tắt, có dòng "Issue đang assign cho bạn nên vẫn được báo trên chuông."; issue vẫn trên chuông |
| R16 (106) | Bấm Quan tâm / Bỏ quan tâm trên issue đã huỷ dịch; tìm trong `logs\app.log` theo login | "Theo dõi lại" vẫn hiện, không toast Windows mới, hàng đợi không đổi; không dòng nào chứa login |
| R17 (107) | `bridge-tools.cmd deploy` bản 107; admin đã khớp mở Inbox `/`; bấm tab "Tất cả"; member chưa khớp mở Inbox | Admin: mặc định tab "Liên quan tới tôi" chỉ có issue liên quan, URL `/` không tham số; tab "Tất cả" đủ board, URL có `view=all`; member chưa khớp không thấy thanh tab (spec `docs/features/107-inbox-relevant-tab/spec.md`, AC-17) |
| R18 (107) | DevTools → Network: thời gian `GET /api/issues` ở tab Liên quan và ở tab Tất cả (lọc Mở), mỗi tab ba lần | Chỉ số ms của từng lần, không URL đầy đủ (có `q`), không response |
| R19 (107) | Trong tuần dùng thật (cùng R7), mỗi ngày ghi số dòng tab Liên quan và tab Tất cả (lọc Mở) (A6) | Chỉ hai số mỗi ngày |
| R20 (111) | `bridge-tools.cmd deploy` bản 111; admin đã khớp ghim 2 issue, member (qua LAN) ghim 1 issue khác; mỗi người xem cả hai tab Inbox | Log `[storage]` có migration lên 34; mỗi người chỉ thấy khối "Đã ghim" của mình, ở cả tab "Liên quan tới tôi" và "Tất cả"; dòng ghim không lặp ở dưới (spec `docs/features/111-inbox-pin/spec.md`, AC-17) |
| R21 (111) | Có bản dịch mới trên một issue đã ghim mà trước đó không liên quan tới người ghim | Issue vào chuông của người ghim, mục ghi "Bạn đang quan tâm"; chuông người kia không đổi |
| R22 (111) | Mở panel ở cửa sổ ≥ 1200px (panel cạnh danh sách) và thu cửa sổ hẹp | Title vẫn đọc được; nút ghim và nút "Đánh dấu đã đọc" không chồng nhau |
| R23 (111) | DevTools → Network: thời gian `GET /api/issues` (lọc Mở, tab Tất cả) trên board thật trước và sau khi có ghim, mỗi lần ba lượt | Chỉ số ms của từng lượt, không URL đầy đủ, không response |

Kết quả: (chưa chạy)

## Kiểm provider dưới Task Scheduler (072)

Kiểm tay trên Windows công ty sau khi deploy bản 072 (AC-18, không chặn merge). Spec: `docs/features/072-provider-aware-diagnose/spec.md`. Không gõ lại key, URL, host, model; chỉ gõ lại các dòng `ai-check …`, `[sched] ai-check …`, `[check] …`.

| Bước | Thao tác | Mong đợi |
|---|---|---|
| S1 | Ở thư mục bản cài (hoặc nguồn đã `pnpm install`), provider đang là Claude CLI: `pnpm diagnose --skip-claude` | `ai-check OK provider=claude-cli api=ok listed=yes …` (hoặc `WARN listed=no`); ghi `tlsEnv`, `proxyEnv`, `systemCa`, `hash` (so với dấu vân trên trang Cài đặt AI: bằng nhau) |
| S2 | `pnpm diagnose --scheduler --skip-claude` | `[sched] ai-check OK …`; ghi `tlsEnv`/`proxyEnv`/`data` của dòng `[sched]` so với S1 (G18 dưới Task Scheduler) |
| S3 | Nếu S1 OK mà S2 FAIL `unreachable`: đặt biến theo dòng `hint` bằng `setx`, đăng xuất/đăng nhập, chạy lại S2 | `[sched] ai-check OK`; ghi biến đã đặt (tên, không giá trị) vào hướng dẫn vận hành |
| S4 | Service đã deploy bản 072: Cài đặt AI → "Kiểm thử" OK; chọn "API (LiteLLM)"; `bridge-tools.cmd restart`; mở `logs\app.log` và `/status` | `[check] gh=OK claude=… provider=anthropic-api api=OK`; `/status` khối API "Kết nối được", chỉ báo "API (LiteLLM)" |
| S5 | Khởi động lại máy hai lần (hoặc qua hai ngày), mỗi lần xem `app.log`; dịch một issue | Mỗi lần có `[check] … api=OK`; `[translate] OK … provider=anthropic-api`; "Lần gọi model cuối" ghi "qua API (LiteLLM)" (T4) |
| S6 | Tắt VPN, bấm "Kiểm lại" trên `/status`; chạy `pnpm diagnose --skip-claude` | Khối API lỗi `unreachable` + gợi ý, huy hiệu sidebar; `ai-check FAIL … network=<kind> cause=<mã>` + `hint`; ghi `kind`/`cause` thực tế (bổ sung bảng `kind` của 064) |
| S7 | `findstr /s /i /c:"<một đoạn giữa của key>" /c:"<host LiteLLM>" "$env:LOCALAPPDATA\gh-issue-translator\logs\*.log"`; rà output `diagnose` | Không thấy gì; dòng `[ai-secrets] CHECK by=system …` có mặt |
| S8 | Chọn lại "Claude CLI", "Kiểm lại" | Chỉ báo "Claude CLI", không còn khối API, không có dòng `CHECK` mới |

Cần kiểm chứng thêm: (1) biến mức user có trong env của task tạm và của service, biến `$env:` của phiên thì không; (2) `node --import tsx` chạy được từ task tạm với cwd `apps\app`; (3) `ai-check` mở `app.db` chỉ đọc khi service đang chạy (WAL) không lỗi và không chặn service; (4) `cause` thật khi proxy chặn (407/CONNECT); (5) `GET /v1/models` vẫn 200 khi model của key bị cấm (403 chỉ ở `/v1/messages`).

Kết quả: (chưa chạy)

## Kiểm Messages API ↔ LiteLLM (`litellm-check`)

Lệnh riêng (`pnpm -s litellm-check`, cần `pnpm install`) gọi LiteLLM bằng virtual key qua `@anthropic-ai/sdk` và in mã + số đếm. Hướng dẫn chạy, bảng điền và phán quyết: `docs/spikes/litellm-messages-api.md`.
