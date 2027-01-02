# Vận hành Bridge Tools (chạy nền trên Windows)

**Máy Mac:** cài, lệnh vận hành và xử lý sự cố riêng ở `docs/operations/macos.md`. File này viết cho Windows; phần cấu hình trong app dùng chung cho cả hai.

Tài liệu cho người cài và chạy app trên máy Windows (user thường, không cần admin). App chạy nền bằng một task của Task Scheduler tên `Bridge Tools`, tự chạy khi bạn đăng nhập Windows, giao diện ở `http://localhost:4317`. Thiết kế: `docs/architecture/adr/0026-*.md` (chạy nền) và `docs/architecture/adr/0027-*.md` (deploy từ zip), spec: `docs/features/020a-background-service/spec.md`, `docs/features/020b-deploy-from-zip/spec.md`.

## Chuẩn bị

Cần có trước khi cài:

1. **Node.js ≥ 22.13** và **pnpm** (`corepack enable` hoặc cài pnpm riêng). Từ 22.16 thì trang Dữ liệu mới có dung lượng của từng loại dữ liệu (228). Kiểm: `node -v`, `pnpm -v`.
2. **`gh` (GitHub CLI) đã đăng nhập vào máy chủ GitHub của bạn** kèm scope `read:project`:
   `gh auth login --hostname <host>` rồi `gh auth refresh -s read:project --hostname <host>`.
3. **Máy chủ GitHub** = hostname GitHub Enterprise (vd `github.example.co.jp`, có thể kèm cổng, vd `host:8443`; chỉ chữ, số, `.`, `_`, `-`; không `https://`, không `/`). Đặt một lần bằng khoá `ghHost` trong `config.json` (mục 4): `{ "ghHost": "<host>" }`. Cách cũ vẫn chạy: biến `GH_HOST` trong **phiên PowerShell dùng để cài** (`$env:GH_HOST = "<host>"`), lệnh cài chép vào `service.json` của bản cài. **Biến `GH_HOST` thắng `config.json`**; bản cài đã có `GH_HOST` trong `service.json` không phải đổi gì. App ghi nhận máy chủ của dữ liệu: còn project đang theo dõi hoặc còn issue thì đổi sang máy chủ khác bị từ chối (`gh_host_changed`, mục "Tình huống khác").
4. **`<dataDir>\config.json`** với `dataDir` mặc định `%LOCALAPPDATA%\gh-issue-translator` (hoặc theo `APP_DATA_DIR` nếu bạn đặt, cũng trong phiên cài). Phải có file (có thể chỉ là `{}`: app chạy không project, thêm project sau bằng trang `/onboarding`). Ví dụ có project:
   ```json
   { "projects": [ { "owner": "<org hoặc user>", "ownerType": "org", "number": 1, "closedStatuses": ["Done"] } ], "pollIntervalMin": 5 }
   ```
   Chi tiết các khoá: `docs/spikes/diagnose.md`, mục "Kiểm poller".
5. **`config/claude-cli.local.json`** trong thư mục nguồn (chép từ `config/claude-cli.example.json`, sửa `command` thành đường dẫn tuyệt đối tới `claude.exe`). File này không có trong zip GitHub. Lệnh cài chép mọi `config/*.local.json` vào bản cài. Thiếu file: cài vẫn chạy nhưng in `[service] WARN claude_config_missing` và job dịch chờ `not_configured`.

## Cài lần đầu

Cài lần đầu từ zip tải tay. Các lần cập nhật sau dùng lệnh `deploy` (mục "Deploy: cập nhật bản mới").

> **Đang chạy bản 020a cài riêng (trước khi có `deploy`)?** Bản đó chưa có lệnh `deploy`: gỡ (`bridge-tools.cmd uninstall`) rồi cài lại theo mục này từ zip mới (xem "Cập nhật lần đầu từ bản 020a"). Khuyến nghị: cài lần đầu **sau khi** PR 020a + 020b đã merge, để bản cài đầu tiên đã có `deploy`, `rollback` và lối tắt Desktop.

```powershell
# 1. Giải nén zip vào một thư mục (tên dạng brigde-tools-<sha> thì commit được ghi vào phiên bản)
cd <thư mục đã giải nén>
pnpm install
# 2. Tạo config.json (có "ghHost") và config/claude-cli.local.json như mục Chuẩn bị, rồi:
pnpm -s service install
```

Cờ của `install`:

| Cờ | Mặc định | Ý nghĩa |
|---|---|---|
| `--dir <thư mục>` | `C:\tools\bridge-tools` | Thư mục cài (`installRoot`). Phải là đường dẫn tuyệt đối trên ổ cục bộ (không UNC), không nằm trong hoặc chứa thư mục nguồn |
| `--port <số>` | `4317` | Cổng của app, 1024–65535 |
| `--commit <hash>` | lấy từ tên thư mục nguồn `brigde-tools-<sha>`, không có thì không ghi | 7–40 ký tự hex, hiện trên `/status` |

Lệnh cài kiểm trước (không ghi gì nếu lỗi), chép mã nguồn vào `releases\<id>`, chạy `pnpm install --frozen-lockfile` và `pnpm build` trong đó, đăng ký task, chạy task rồi chờ app trả lời tối đa 60 giây. Thành công in:

```
[service] OK install release=<id> port=4317
[service] dir=C:\tools\bridge-tools
```

Cài xong, lệnh ghi thêm lối tắt **`Deploy Bridge Tools.cmd`** lên Desktop (bấm đúp để deploy bản mới, xem mục Deploy); không ghi được thì in `[service] WARN desktop_shortcut_failed` và kết quả vẫn là OK (deploy bằng `bridge-tools.cmd deploy` như thường).

Phải cài từ thư mục nguồn bằng `pnpm -s service install` (cần `pnpm` để gọi pnpm đúng cách). Dữ liệu (`app.db`, `config.json`, log của app) nằm ở `dataDir`, không nằm trong thư mục cài, cài hay gỡ không đụng tới.

## Dừng, chạy, khởi động lại, tình trạng

Dùng `bridge-tools.cmd` trong thư mục cài (ở PowerShell: `C:\tools\bridge-tools\bridge-tools.cmd <lệnh>`):

| Lệnh | Việc làm | Dòng thành công |
|---|---|---|
| `stop` | Dừng task, dừng cứng mọi process app còn sót, chờ cổng hết app tối đa 15 giây | `[service] OK stop` (hoặc `OK stop already_stopped`) |
| `start` | Chạy task, chờ app trả lời tối đa 60 giây | `[service] OK start release=<id> port=<n>` (hoặc `OK start already_running`) |
| `restart` | `stop` rồi `start` | hai dòng OK |
| `status` | Chỉ đọc, một dòng | `[service] STATUS task=<missing\|ready\|running\|disabled> app=<up\|down\|other> release=<id\|none> version=<…> port=<n> last_run=<ISO UTC\|never> last_result=<hex>:<giải nghĩa>` |
| `uninstall` | Dừng rồi gỡ task | `[service] OK uninstall` |

`status` có thêm `note=running_outside_task` khi app đang chạy mà không phải do task (vd `pnpm start` ở terminal). Exit code: 0 = OK, 2 = lỗi bạn sửa được (đầu vào, cấu hình, chưa cài), 1 = lỗi hệ thống.

Task tự chạy khoảng 30 giây sau khi đăng nhập. App chết giữa chừng thì nằm im tới lần đăng nhập sau hoặc tới khi `start` (không tự khởi động lại).

## Chạy song song với `pnpm start`

Mỗi `dataDir` chỉ cho một instance. Đang có app chạy nền thì `pnpm start` ở terminal in `[startup] FAIL already_running` và không ảnh hưởng gì. Muốn chạy bằng terminal: `bridge-tools.cmd stop` trước. Ngược lại, `pnpm start` đang chạy thì `bridge-tools.cmd start` báo `FAIL start running_outside_task`: tắt `pnpm start` rồi `start` lại.

## Gỡ

```powershell
C:\tools\bridge-tools\bridge-tools.cmd uninstall
```

In `[service] OK uninstall`, dòng `[service] dir=<thư mục cài>` và `[service] WARN remove_dir_manually`: lệnh không xoá thư mục cài, hãy xoá tay thư mục đó nếu không dùng nữa (chạy `uninstall` từ chính thư mục cài thì xoá sau khi lệnh kết thúc). **Dữ liệu ở `dataDir` được giữ nguyên, gồm cả thư mục `backups` (bản sao định kỳ và bản sao lúc deploy).** Lối tắt `Deploy Bridge Tools.cmd` trên Desktop bị xoá nếu đúng là của lệnh cài này (file lạ cùng tên được giữ; không xoá được thì `[service] WARN desktop_shortcut_left`). Task không còn: `[service] OK uninstall already_removed`.

## Xem log

| Nơi | Nội dung |
|---|---|
| `<installRoot>\logs\service.log` | Dòng `[launcher] …` và stderr của app khi chạy bằng task (lỗi khởi động `[startup] FAIL …`, crash). Quay vòng khi > 1 MiB (giữ `service.log.1`) |
| `<dataDir>\logs\app.log` | Mọi dòng trạng thái của app đang chạy (bảng bên dưới), tiền tố giờ UTC; xoay vòng khi > 1 MiB, giữ 5 file. Instance thứ hai trên cùng `dataDir` dừng ở `[startup] FAIL already_running` và không đụng file log |
| `http://localhost:4317/status` | Tình trạng `gh`, Claude CLI, API (LiteLLM) khi đang dùng (072), poll, hàng đợi, lần gọi model cuối và **Phiên bản** đang chạy |

### Dòng trạng thái trong log

Mỗi tiến trình nền in một dòng có tiền tố cố định, không chứa nội dung issue, bản dịch, login hay host. Hàm dựng dòng nằm cạnh use case (`*-line.ts`). Chi tiết từng dòng và cách kiểm trên Windows: `docs/spikes/diagnose.md` (mục ghi ở cột cuối).

| Tiền tố | Ai in | Ý nghĩa | Mục kiểm trong `diagnose.md` |
|---|---|---|---|
| `[startup]` | `startup.ts`, `main-wiring.ts`, `lifecycle.ts` | `version=<…>` phiên bản đang chạy; `network=loopback\|lan bind=<địa chỉ> port=<n> [hosts=<số>]` chế độ mạng (032, không in tên host/IP); `gh_host=env\|config` nguồn của máy chủ GitHub và `WARN gh_host_mismatch` khi biến `GH_HOST` khác `ghHost` trong `config.json` (181, không in tên máy chủ); `FAIL gh_host_unset\|gh_host_changed`; `config=`, `FAIL config_missing\|config_invalid\|already_running\|instance_lock` lỗi khởi động | Kiểm chạy nền (020a) |
| `[storage]` | `startup.ts` | `db=` mở DB; `FAIL` lỗi lưu trữ (kể cả lúc đồng bộ project từ `config.json`) | Kiểm nhiều project (013a) |
| `[projects]` | Tracking | `SYNC` đồng bộ `config.json` vào bảng project; `INSPECT`, `ADD` từ wizard thêm project. (118) `ADD project=<seq> reactivated=<0\|1> by=<userId>` (người thêm, admin hoặc member); member: `INSPECT OWNER_NOT_ALLOWED` / `ADD OWNER_NOT_ALLOWED` (owner ngoài danh sách cho phép, không gọi `gh`), `INSPECT NOT_GRANTED project=<seq>` / `ADD NOT_GRANTED project=<seq>` (board đang theo dõi mà người gọi chưa được cấp); `MEMBER_OWNERS count=<n>` khi admin lưu danh sách owner ở `/admin/projects`. (120a) Gỡ board: `REMOVE project=<seq> by=<userId> purged=<n> kept=<n> grants=<n> invites=<n>` (số issue xoá/giữ, số hàng quyền đã xoá, số link mời đã bỏ board), `REMOVE DENIED reason=<config_project\|not_adder\|shared_with_others> project=<seq> by=<userId>`, `REMOVE NOT_FOUND by=<userId>` (không có hoặc ngoài phạm vi). (120b) Sửa quy tắc đóng: `CLOSE_RULE project=<seq> by=<userId> field=<set\|none> closed=<n> changed=<true\|false>` (số cột đóng; `changed=true` thì nhánh thật đánh thức poll, quy tắc áp từ vòng quét kế tiếp), `CLOSE_RULE DENIED reason=<config_project\|not_adder\|shared_with_others> project=<seq> by=<userId>`, `CLOSE_RULE NOT_FOUND by=<userId>`, `CLOSE_RULE INVALID reason=closed_without_field by=<userId>`, `CLOSE_RULE FAIL reason=internal by=<userId>` (lỗi lạ, không ghi gì); mở hộp sửa: `CLOSE_RULE INSPECT OK project=<seq> by=<userId>`, `CLOSE_RULE INSPECT DENIED reason=<…> project=<seq> by=<userId>`, `CLOSE_RULE INSPECT NOT_FOUND by=<userId>`, `CLOSE_RULE INSPECT FAIL reason=<mã lỗi gh\|internal> [project=<seq> ]by=<userId>`. (119) Tự cấp quyền xem và board hạn chế: `INSPECT SELF_GRANTABLE project=<seq>` / `ADD SELF_GRANTABLE project=<seq>` (member kiểm/thêm board đang theo dõi, không hạn chế, chưa được cấp: tự cấp được, không ghi), `SELF_GRANT project=<seq> by=<userId>` (đã cấp), `SELF_GRANT DENIED reason=<owner_not_allowed\|not_tracked\|restricted\|already_granted\|invalid> [project=<seq> ]by=<userId>`, `SELF_GRANT FAIL reason=internal by=<userId>` (lỗi lạ, không ghi gì), `RESTRICTED project=<seq> value=<0\|1> by=<userId>` (admin bật/tắt Hạn chế ở `/admin/projects`), `RESTRICTED NOT_FOUND by=<userId>`. Không in owner, URL, tên board, tên field hay tên cột | Kiểm nhiều project (013a), wizard (013b); member thêm board: bảng kiểm Windows của `docs/features/118-member-add-board/spec.md`; tự cấp, board hạn chế: bảng kiểm Windows của `docs/features/119-member-self-grant-board/spec.md` (018) `SCAN project=<seq> state=<on\|paused\|catching_up> changed=<0\|1> by=<userId>` khi admin tạm dừng quét hoặc bấm quét lại một board, `SCAN NOT_FOUND by=<userId>` (228) `OPENED FAIL reason=internal` khi không ghi được dấu board có người mở, một dòng cho cả chuỗi hỏng; việc của người dùng vẫn xong |
| `[poll]` | Tracking (`PollRound`) | Mỗi vòng quét: `BASELINE`, kết quả, `project=<seq>`; `IDLE no_project` nằm im khi chưa có project; `FAIL`; (120a) `SKIP project=<seq> reason=removed`: board bị gỡ (kể cả gỡ rồi thêm lại ngay) trong lúc chu kỳ của nó đang chờ `gh`, chu kỳ không ghi gì (không phải lỗi); (018) `SKIP project=<seq> reason=paused`: board vừa bị tạm dừng quét, xử lý như vậy; `catchUp=1` ở dòng `OK`, `PARTIAL`, `BASELINE`: vòng quét bù sau khi bấm quét lại, không báo cho ai; board tạm dừng thì không có dòng nào; (054a) `BASELINE`/`OK`/`PARTIAL` có `subPages=<n>` sau `pages=`: số lần gọi `SubIssuePage` (cha hơn 50 con), chỉ số; `ms=` đã gồm phần này (ngưỡng ADR-0022: ≤ 2 lần trước 054a) | Kiểm poller (005b/005c); bảng kiểm Windows 054a |
| `[queue]` | Translation | `START` (kèm `paused=0\|1`), `PAUSE`, `RESUME`, `FAIL` của hàng đợi dịch | Kiểm hàng đợi dịch (006/006c), dừng và tạm dừng (006b) |
| `[translate]` | Translation | `OK`, `RETRY`, `FAIL`, `WAIT`, `SKIP`, `CANCEL` cho mỗi job dịch; (071) `OK`/`RETRY`/`FAIL`/`WAIT`/`CANCEL` kết thúc bằng ` provider=<claude-cli\|anthropic-api>` (provider của engine đã chọn cho lần chạy đó; vắng khi lỗi trước khi chọn engine); (121) `OK` thêm ` outTokens=<n>` ngay trước ` provider=` (số token output lớn nhất của một lần gọi con; vắng khi `engine=skipped` hoặc provider không báo), `FAIL … reason=output_too_large` (chạm trần, không `RETRY`); (116, ADR-0054) sau ` provider=` thêm ` requester=<userId>|-` (người yêu cầu job: người bấm Dịch ngay gần nhất; `-` = job của app/poll; có trên mọi dòng có job, kể cả `SKIP job=… reason=… requester=…` và `FAIL`/`RETRY` `internal` trước khi chọn engine) và ` key=app|user|cli` (nguồn key của lần chạy: `user` = key riêng của người yêu cầu, `app` = key của app hoặc key chung, `cli` = Claude CLI; vắng khi chưa chọn được key); lỗi key của job: `FAIL … reason=key_rejected\|rate_limited` (key riêng, không tự thử lại) hoặc `WAIT … reason=key_rejected\|rate_limited … key=app` (key của app/key chung, chờ như `not_configured`), `FAIL … reason=key_unavailable` (người yêu cầu không còn key dùng được lúc chạy, không có `key=`); lỗi key không tính lượt thử (dòng `FAIL` vẫn in `attempt=<n>/<max>` của lần chạy đó, số lưu trong DB không tăng); ba mã cũng là `outcome` của setting `translation.lastEngineRun` (kèm `keySource`); không model, base URL, key, tên người dùng | Kiểm hàng đợi dịch (006/006c), dừng và tạm dừng (006b) |
| `[toast]` | Notification | `OK`, `FAIL` khi gửi toast issue mới | Kiểm toast (007/007a) |
| `[check]` | Operations | Kết quả kiểm `gh` và Claude CLI (lúc khởi động và nút "Kiểm lại"); (072) nối ` provider=<claude-cli\|anthropic-api>` và, khi đang dùng API, ` api=<OK\|OK:model_unlisted\|FAIL:not_configured:<lý do>\|FAIL:<mã>[:<status HTTP\|loại lỗi mạng>]>` (kèm đúng một dòng `[ai-secrets] CHECK by=system …`). Không model, URL, host, dấu vân | Kiểm trang tình trạng (009), kiểm provider dưới Task Scheduler (072) |
| `[open-issue]` | Tracking | Mở issue bằng URL: `OK`, `NOT_FOUND`, `NOT_ON_BOARD`, `OUT_OF_SCOPE` (117: member dán link issue trên board mình không được xem), `INVALID`, `FAIL`; mã thật của lần mở (kể cả khi HTTP của member gộp thành `issue_not_on_board`), không người gọi | Kiểm Dịch ngay và mở issue bằng URL (011, 117) |
| `[load-issue]` | Tracking | "Tải nội dung" ở Backlog: `OK events=<n>`, `NOT_FOUND`, `UNAVAILABLE`, `OUT_OF_SCOPE` (117: issue ngoài board người gọi được xem, không gọi GitHub), `FAIL reason=<…>` | Kiểm backlog (023, 117) |
| `[tracking]` | Tracking (`IndexContentMentions`, 105) | `MENTIONS_INDEXED count=<n>`: lúc khởi động, lập chỉ mục mention bù cho `<n>` content lưu trước 105 (chỉ số, không login); không in khi không có gì để lập | Kiểm liên quan tới tôi (105) |
| `[tracking]` | Tracking (`StartClosedSince`, 229) | `CLOSED_SINCE_STARTED count=<n>`: lúc khởi động, `<n>` issue đã đóng mà chưa biết từ lúc nào được tính từ bây giờ; thường chỉ in một lần sau khi cài bản 229 | – |
| `[cleanup]` | Tracking (`ContentCleanupLoop`, 230, 231) | `RULE on days=<n> cache=<on\|off> by=<userId>` / `RULE off by=<userId>`: admin bật, chỉnh, tắt; `cache=off` = luật bật trước 231, chưa dọn bộ đệm bản dịch. `OK cleaned=<n> bytes=<n> cache=<n> cacheBytes=<n> unconfirmed=<n> ms=<n>`: một lượt dọn nội dung issue đã đóng; `cache` = số đoạn cũ đã xoá khỏi bộ đệm; `unconfirmed` = issue giữ lại vì GitHub nói còn mở, vừa đổi hay không đọc được. `PARTIAL … github=<lý do>`: GitHub không trả lời, giờ sau làm lại. `FAIL internal`: lỗi không lường trước, giờ sau làm lại. Không tên issue | – |
| `[service]` | CLI `service` (ngoài app) | `OK`, `FAIL`, `WARN`, `STATUS` của `install`/`start`/`stop`/`restart`/`status`/`uninstall` | Kiểm chạy nền (020a) |
| `[launcher]` | `scripts/service/launcher.mjs` | Dòng của launcher trong `service.log` | Kiểm chạy nền (020a) |
| `[deploy]` | CLI `deploy` | `STEP <tên>`, `CANCEL`, `OK`, `FAIL step=… rollback=ok` | Kiểm deploy (020b) |
| `[rollback]` | CLI `rollback` | Kết quả quay về bản trước | Kiểm deploy (020b) |
| `[pack]`, `[restore]` | CLI `pack` (Windows, 183), `restore` (macOS, 180) | Đóng gói và khôi phục khi chuyển máy; chỉ in ra cửa sổ lệnh. Không bao giờ có mật khẩu gói, giá trị biến, tên máy chủ | Kiểm chuyển máy (180, 183) |
| `[backup]` | Bản sao định kỳ (156, `shared/infrastructure/backup/`) | `OK file=<tên file> mb=<n> ms=<n> kept=<n>`, `FAIL reason=<mã>`, `WARN prune_failed`. Không đường dẫn, không message của SQLite, không dữ liệu; lượt chưa đến hạn không in gì. Bảng tra mã ở mục "Sao lưu định kỳ (156)" | Kiểm sao lưu định kỳ (156) |
| `ai-check` | Lệnh `pnpm -s ai-check` và mục `ai-check` của `pnpm diagnose` (072, ngoài process app, chỉ stdout) | `OK\|WARN\|SKIP\|FAIL provider=<id> api=<mã> … ms=<n> hash=<8 hex> tlsEnv=<tên biến\|none> proxyEnv=<…> systemCa=<yes\|no> data=<nguồn>`; `FAIL storage:<mã>`; `hint <tên biến>` khi `unreachable`; `FAIL bad_args`, `FAIL data_dir_invalid data=<nguồn>` (exit 2), `FAIL internal` (exit 1); phía `diagnose`: `FAIL spawn:<timeout\|mã>`, `FAIL no_output exit=<n>`. Không key, URL, host, model, đường dẫn. Mở `app.db` chỉ đọc khi service không chạy vẫn có thể để lại `app.db-wal`/`app.db-shm` cạnh `app.db` (SQLite không xoá được khi chỉ đọc); `app.db` không đổi, hai file này vô hại. | Kiểm provider dưới Task Scheduler (072) |
| `[user]` | CLI khôi phục `service user …` (ngoài process app, chỉ in ra stdout, không ghi `app.log`) | `db=<đường dẫn>`, `OK list accounts=<n>`, `OK reset-password user=<id> username=<tên> revoked=<n>`, `TEMP_PASSWORD <…>` (chỉ ở cửa sổ lệnh), `INFO`, `CANCEL`, `FAIL <mã>` | Kiểm khôi phục mật khẩu (060) |
| `[auth]` | Identity & Access (`server/identity/auth-line.ts`) | `STATE setup_required` (kèm gợi ý mở `http://localhost:<port>/setup` trên máy này) hoặc `STATE ready accounts=<n>` lúc khởi động; `SETUP user=<id>`, `LOGIN user=<id>` (thêm ` must_change=1` khi tài khoản đang bị buộc đổi mật khẩu), `LOGIN_FAIL reason=invalid_credentials\|too_many_attempts\|account_locked from=<địa chỉ>`, `LOGOUT user=<id>`, `PASSWORD_CHANGED user=<id> revoked=<n>` (thêm ` forced=1` khi đổi lúc bị buộc đổi), `PASSWORD_FAIL user=<id> reason=…`; màn Thành viên (033, chỉ id): `MEMBER_ACCESS_SET user=<id> by=<id> tools=<ids\|-> projects=<số>`, `ACCOUNT_LOCKED user=<id> by=<id> revoked=<n>`, `ACCOUNT_UNLOCKED user=<id> by=<id>`, `PASSWORD_RESET user=<id> by=<id> revoked=<n>`, `USERNAME_CHANGED user=<id> by=<id>`; GitHub login (104, chỉ id và mã): `GITHUB_LOGIN_SET user=<id> source=username\|custom` khi người dùng lưu trên `/account`, `GITHUB_LOGIN_CHECK user=<id> result=matched\|not_found\|unchecked` (thêm ` reason=<mã lỗi GitHub>` khi `unchecked`) khi kết quả tra GHES đổi (không in mỗi lần đọc). Không bao giờ có login GitHub, mật khẩu, token, cookie, hash hay username đã gõ khi thất bại | Kiểm đăng nhập (029) |
| `[ai-secrets]` | Kho bí mật AI (`contexts/ai-secrets/application/ai-secrets-line.ts`) | `STATE baseUrl=<not_set\|set\|needs_reentry> appKey=<…>` lúc khởi động (kèm `NEEDS_REENTRY field=<token\|base_url> owner=app reason=<master_key_missing\|master_key_mismatch\|unreadable>`); `BASE_URL_SAVED by=<id>`, `KEY_SAVED owner=<app\|user:<id>> by=<id> token=replaced\|kept`, `KEY_DELETED owner=<app\|user:<id>> by=<id>` (073: `owner=user:<id>` là key AI cá nhân của chính `by`; `KEY_DELETED` chỉ khi có hàng), `MASTER_KEY_CREATED keyId=<8 hex>`, `MASTER_KEY_SET_ASIDE reason=invalid`, `FAIL reason=secret_store_unavailable code=<errno>`; (068) `CHECK by=<id> source=<saved\|form> result=<mã>[ status=<n>][ reason=<kind>] models=<số id hợp lệ> listed=<yes\|no\|-> ms=<n>[ cause=<mã\|other\|none>] key=<app\|user>` mỗi lần kiểm thử kết nối / lấy danh sách model (kể cả tiền kiểm không đạt; body sai thì không in; `cause` chỉ khi `unreachable`, 072; `key=user` là key cá nhân của chính `by`, trang Key AI, 073); (071) `PROVIDER_SET by=<id> provider=<claude-cli\|anthropic-api>`, `PROVIDER_REJECTED by=<id> reason=<base_url_not_set\|base_url_needs_reentry\|key_not_set\|key_needs_reentry>`, `KEY_DELETE_REJECTED owner=app by=<id> reason=provider_in_use`; (115) `SHARED_SCOPE_SET by=<id> feature=<mã tính năng> shared=<on\|off>` mỗi lần admin bật/tắt key chung cho một tính năng ở khối "Phạm vi key chung" (kể cả đặt lại giá trị đang có; mã ngoài danh mục thì không in). Không bao giờ có token, đuôi che, base URL, host, dấu vân, model, id trong danh sách model, đường dẫn file | Kiểm kho bí mật AI (067, 068), đổi cách gọi model (071), key AI cá nhân (073), phạm vi key chung (115) |
| `[whats-new]` | Có gì mới (`contexts/whats-new/application/whats-new-line.ts`) | Chỉ lúc khởi động (125, ADR-0059), sau khi đọc thư mục đợt `apps/app/whats-new/`: `BATCH_INVALID file=<tên file> fields=<đường dẫn trường, phân cách ",">` mỗi file đợt lỗi (`fields=invalid_json` khi JSON hỏng, `fields=unreadable` khi không đọc được file; file đó bị bỏ, các đợt khác vẫn dùng), `DIR_UNREADABLE` khi thư mục không đọc được (0 đợt, app vẫn chạy), rồi luôn `LOADED published=<n> skipped=<n> invalid=<n>` (`skipped` = đợt `publish: false`). Không bao giờ có câu chữ của mục, giá trị trường hay ai đã xem; không có dòng nào khi người dùng xem hay đóng "Có gì mới" | Kiểm sau deploy: thấy `BATCH_INVALID` thì sửa file đợt đó bằng PR (`pnpm verify` vốn chặn trước) |
| `[usage]` | Số đo vận hành (`contexts/monitoring/application/usage-line.ts`) | (220, ADR-0086) Chỉ khi ghi lượt dùng hỏng: `FAIL sqlite=<mã SQLite\|none>`, một dòng cho cả chuỗi hỏng liên tiếp. Việc của người dùng không bị ảnh hưởng, chỉ mất số đếm. Không người, không tool | – |
| `[errors]` | Số đo vận hành (`contexts/monitoring/application/errors-line.ts`) | (221, ADR-0086) Chỉ khi ghi sổ lỗi trục trặc: `FAIL sqlite=<mã SQLite\|none>`, một dòng cho cả chuỗi hỏng liên tiếp (lỗi được giữ lại và thử ghi lại); `DROPPED count=<n>` khi bộ nhớ chờ đã đầy nên bỏ bớt `n` lỗi. Không người, không tool, không mã lỗi | – |
| `[speed]` | Số đo vận hành (`contexts/monitoring/application/speed-line.ts`) | (222, ADR-0086) Chỉ khi ghi số đo tốc độ trục trặc: `FAIL sqlite=<mã SQLite\|none>`, một dòng cho cả chuỗi hỏng liên tiếp (số được giữ lại và ghi lại sau 5 phút); `DROPPED count=<n>` khi bộ nhớ chờ đã đầy nên bỏ bớt `n` lần đo. Không người, không route | – |
| `[attention]` | Số đo vận hành (`contexts/monitoring/application/attention-line.ts`) | (227, ADR-0086) Báo việc nặng trên máy chạy app: `NOTIFIED count=<số việc>`; `FAIL notice reason=<mã>` khi không gửi được (`unsupported_platform`: máy không có thông báo, một dòng mỗi ngày; mã khác: thử lại sau một giờ); `FAIL check source=<measures\|backup>` khi không đọc được số để xét, một dòng cho cả chuỗi hỏng liên tiếp. Không người, không tên hệ ngoài | – |
| `[catchup]` | Slack Catchup (`apps/app/src/tools/slack-catchup/contexts/catchup/application/catchup-line.ts`, 173) | Admin đổi cấu hình: `DOMAIN_SET by=<id> kind=<workspace\|enterprise>`, `WORKSPACE_ADDED by=<id> workspace=<id>`, `WORKSPACE_REMOVED by=<id> workspace=<id> connections=<số token đã xoá theo>`, `GATEWAY_CONFIRMED by=<id>`. (174) Kết nối Slack: `TOKEN_SAVED by=<id> workspace=<id> replaced=<yes\|no>`, `TOKEN_REFUSED by=<id> workspace=<id> reason=<mã>`, `TOKEN_DELETED by=<id> workspace=<id>`, `TOKEN_CHECK user=<id> workspace=<id> result=<ok\|mã>`, `TOKEN_NEEDS_REENTRY user=<id> workspace=<id> cause=<mã>`. (175) Không lấy được danh sách channel của một workspace: `CHANNELS_FAILED user=<id> workspace=<id> reason=<mã>`. (176) Tạo memo: `MEMO_STARTED user=<id> memo=<id> channels=<n> days=<n>`, `MEMO_FINISHED user=<id> memo=<id> status=<done\|partial\|failed> reason=<mã\|none> aiCalls=<n> retried=<n> inputTokens=<n\|none> outputTokens=<n\|none> ms=<n>`, `MEMO_CANCELLED user=<id> memo=<id>`, `MEMOS_INTERRUPTED count=<n>` (app tắt giữa chừng). (177) Xoá memo: `MEMO_DELETED user=<id> memo=<id>`. (178) Memo đang chạy bị dừng vì gỡ workspace: `MEMO_STOPPED user=<id> memo=<id> cause=workspace_removed workspace=<id>`. `FAIL op=<thao tác>[ sqliteCode=<n>]` khi lỗi lưu trữ. Không token, dạng che, tên scope, domain, host, tên workspace, tên hay mã channel, dấu vân hay base URL | |
| `[jira]` | Worklog Assistant (`tools/worklog-assistant/contexts/worklog/application/jira-line.ts`, 088) | `URL_SET by=<id> scheme=<http\|https>` khi admin lưu địa chỉ Jira; `SERVER_CHECK result=<ok\|auth_required\|redirect\|http\|not_jira\|unreachable>[ status=<n>][ reason=<timeout\|dns\|refused\|tls\|network>][ pat=<supported\|unsupported\|cloud>]` mỗi lần bấm Kiểm tra ở trang Cài đặt Jira (địa chỉ sai dạng thì không gọi Jira, không in); (089) `PAT_SAVED by=<id> link=<created\|kept>`, `PAT_SAVE_REFUSED by=<id> reason=<invalid_token\|jira_url_not_set\|identity_mismatch\|identity_linked_elsewhere\|secret_store_unavailable\|unauthorized\|forbidden\|redirect\|http\|not_jira\|unreachable>[ status=<n>][ cause=<timeout\|dns\|refused\|tls\|network>]` (`status` cho `http` và `redirect`), `PAT_DELETED by=<id>` (chỉ khi có token), `PAT_CHECK by=<id> result=<ok\|unauthorized\|forbidden\|identity_changed\|redirect\|http\|not_jira\|unreachable>[ status=<n>][ cause=<…>]`, `PAT_NEEDS_REENTRY user=<id> cause=<jira_rejected\|identity_changed>` (một dòng khi chuyển trạng thái; đổi địa chỉ Jira và mất khoá chủ tính khi đọc, không in), `LINK_REMOVED user=<id> by=<adminId> pat=<deleted\|none>`; (090) `WORKLOG_READ by=<id> days=<n> result=<ok\|unauthorized\|forbidden\|redirect\|http\|not_jira\|too_large\|too_many_issues\|too_many_worklogs\|incomplete\|unreachable>[ status=<n>][ cause=<timeout\|dns\|refused\|tls\|network>] requests=<n> ms=<n>[ issues=<n> worklogs=<n> mine=<n>]` mỗi lần đọc worklog gọi Jira (`status` cho `http` và `redirect`; ba trường cuối chỉ khi `ok`; không in khi bị chặn trước Jira: ngày sai, chưa kết nối…). Không bao giờ có địa chỉ Jira, host, đường dẫn, phiên bản, thân response, token, dạng che, khoá, username hay tên hiển thị Jira, JQL, ngày được hỏi, khoá ticket, summary hay tác giả (096) `ISSUE_CHECK by=<id> tickets=<n> result=<ok\|kind> ms=<n>` mỗi lần mở hộp xác nhận log có đọc ticket; `WORKLOG_WRITE by=<id> result=<created\|rejected\|forbidden\|not_found\|unauthorized\|redirect\|http\|not_jira\|unreachable>[ status=<n>][ reason=<…>] ms=<n>` mỗi lần ghi worklog (không ticket, ngày, comment, worklog id). (102) `FLAVOR_SET by=<id> flavor=<server\|cloud>` khi admin đổi Loại Jira (chỉ khi loại thật sự đổi); thông tin đăng nhập Jira Cloud thêm hậu tố ` flavor=cloud` ở `PAT_SAVED`, `PAT_SAVE_REFUSED`, `PAT_CHECK`; `PAT_SAVED … link=relinked` khi liên kết của loại cũ được thay; `PAT_SAVE_REFUSED` thêm `reason=invalid_email\|flavor_mismatch`. Dòng Server giữ nguyên byte; không bao giờ email, API token, `accountId`. (093b) `RULE_TICKET_CHECK by=<id> tickets=<n> read=<n> ok=<n> notFound=<n> forbidden=<n> skipped=<n> result=<ok\|unauthorized\|redirect\|http\|not_jira\|unreachable> ms=<n>` mỗi lần kiểm ticket của một phiên bản bộ rule có đọc Jira (bộ không có ticket thì không có dòng); chỉ số đếm và mã, không khoá ticket; (201) `TICKET_TITLES by=<id> tickets=<n> read=<n> ok=<n> notFound=<n> forbidden=<n> result=<như trên> ms=<n>` mỗi lần đọc title ticket cho bảng nháp có gọi Jira; không khoá ticket, không title. (204) `WORKLOG_MOVE by=<id> result=<moved\|failed\|uncertain> write=<mã lần sửa>[ status=<n>][ reason=<…>] readBack=<mã lần đọc lại\|-> verify=<n> ms=<n>` mỗi lần chuyển ngày một worklog đã tới bước sửa; `result=refused read=<mã>` khi không đọc được worklog; `WORKLOG_MOVE_NOT_RECORDED by=<id>` khi Jira đã đổi mà bản ghi của tool không cập nhật được; không khoá ticket, id worklog, ngày, mô tả. (207) `WORKLOG_DELETE by=<id> result=<mã lần xoá>[ status=<n>][ reason=<…>] readBack=<gone\|present\|unknown\|-> ms=<n>` mỗi lần app gửi lệnh **xoá** một worklog trên Jira, chỉ khi chính người đó bấm Hoàn tác; không khoá ticket, id worklog. | Mục "Worklog Assistant: địa chỉ Jira (088)", "Worklog Assistant: kết nối Jira bằng PAT (089)" và "Worklog Assistant: worklog theo ngày (090)" bên dưới |
| `[worklog-ai]` | Worklog Assistant, soạn nháp bằng chat (`tools/worklog-assistant/contexts/worklog/application/send-chat-message.ts`, 095) | Một dòng mỗi lượt chat đã vào khoá: `TURN user=<id> kind=<operations\|clarify\|off_topic\|log_request> ops=<số thao tác> ex=<số ví dụ sửa trong prompt, 099> ms=<n>` khi xong (câu hỏi, 101: `TURN user=<id> kind=question q=<worklogs\|short_days\|rule\|other_person\|unsupported> status=<answered\|range_invalid\|range_future\|range_too_long\|ticket_invalid\|project_not_found\|no_rule_set\|jira_unavailable> ex=<n> ms=<n>`, không khoảng ngày, ticket hay dự án), `TURN user=<id> failed=<mã> ms=<n>` khi lỗi (`mã` = lý do của `ai_failed`/`ai_unavailable` như `timeout`, `key_rejected`, `rate_limited`, `bad_output`, `key_not_set`, `shared_key_off` (115: admin tắt key chung cho Worklog Assistant, người dùng chưa có key riêng); hoặc `draft_changed`, `future_date`, `too_many_entries`; `drafts_too_large` = riêng nháp ngày của bảng đã quá trần prompt 100 000 ký tự, không gọi AI, người dùng thấy lỗi `ai_failed failed`; ngoại lệ bất ngờ → `error`). `ms` = cả lượt (đọc bộ rule, nháp, Jira, gọi AI, ghi). (114) Cuối dòng có ` key=user|app` (nguồn key: key cá nhân hay key chung của app) khi lần gọi AI đã tới provider, kể cả khi lượt hỏng sau đó (`bad_output`, `too_many_entries`, `batch_in_progress`, `aborted` khi đang đọc Jira, `failed=error`); không có `key=` khi thiếu key / base URL, `shared_key_off`, `drafts_too_large` hay lỗi trước lần gọi. Không lời kể, ticket, mô tả, instruction, model hay token. Chữ rỗng/quá dài, ngày sai, đang có lượt khác: không có dòng |
| `[worklog-ai] REVIEW` | Worklog Assistant, "Cải thiện instruction bằng AI" (`tools/worklog-assistant/contexts/logging-rules/application/review-instruction.ts`, 098; dòng log duy nhất của Logging Rules) | Một dòng mỗi lần xem lại đã qua kiểm đầu vào: `REVIEW user=<id> findings=<số vấn đề> rewrite=<0\|1> ms=<n>` khi xong, `REVIEW user=<id> failed=<mã> ms=<n>` khi lỗi (`mã` = lý do của `ai_unavailable`/`ai_failed`: `key_not_set`, `key_needs_reentry`, `shared_key_off` (115), `base_url_not_set`, `base_url_needs_reentry`, `timeout`, `key_rejected`, `access_denied`, `rate_limited`, `unreachable`, `bad_output`, `failed`, `aborted`; ngoại lệ bất ngờ → `error`). `ms` = thời gian gọi AI và kiểm đầu ra. (114) Cuối dòng có ` key=user|app` khi lần gọi đã tới provider (cả `bad_output`, `failed=error` sau lần gọi); thiếu key / base URL hay `shared_key_off` thì không. Không instruction, bảng, vấn đề, bản viết lại, model hay token. Instruction trống, bộ rule sai (`invalid_rule_set`), thân sai: không có dòng |
| `[worklog]` | Worklog Assistant, log hàng loạt lên Jira (`tools/worklog-assistant/contexts/worklog/application/draft-batch-writer.ts`, 096) | Một dòng mỗi lô đã tới bước ghi: `LOG_BATCH user=<id> lines=<n> logged=<n> failed=<n> uncertain=<n> skipped=<n> stopped=<unauthorized\|unreachable\|uncertain\|deadline\|storage\|-> verify=<n> aiLines=<n> keptTicket=<n> g2s=<n\|-> examples=<n> ms=<n> by=<manual\|scheduled>`. `by` (206): log tay hay tự log theo lịch; `keptTicket`, `g2s` chỉ có nghĩa với `manual`. `skipped` = dòng chưa tới lượt; `examples` (099) = số ví dụ sửa đã lưu cùng các dòng đã log; `verify` = số dòng đã log có cảnh báo `check_day`/`check_author`; `aiLines`, `keptTicket`, `g2s` = số đo G2/G3 trên các dòng đã log (số dòng do AI soạn, trong đó số dòng giữ ticket AI đề xuất, giây từ lúc AI soạn dòng sớm nhất tới khi lô xong; `-` khi không có dòng AI). Không ngày, ticket, comment, worklog id. Mỗi lần ghi in thêm một `[jira] WORKLOG_WRITE`, mỗi lần mở hộp một `[jira] ISSUE_CHECK` (hàng `[jira]`). (205, `auto-log-schedule.ts`) `AUTO_LOG user=<id> enabled=<on weekdays=<n>\|off>` khi một người bật hay tắt lịch tự log của mình. (206, `run-auto-log.ts`) `AUTO_LOG_RUN user=<id> outcome=<logged\|partial\|uncertain\|below_threshold\|no_clean_line\|empty_draft\|missed\|connection\|jira_error\|skipped> logged=<n> left=<n> uncertain=<n> guessed=<n> stopped=<như LOG_BATCH, thêm interrupted\|-> late=<0\|1>` một dòng mỗi ngày nháp xét xong (`guessed` = số dòng tool tự để ngày, trừ lần `interrupted`; `skipped` = không có gì để báo). `AUTO_LOG_FAIL internal[ user=<id>]`: lỗi bất ngờ khi xét, app tự thử lại ở vòng sau; lặp lại hoài với một người thì nháp hay lịch của người đó hỏng. (207, `undo-auto-log.ts`) `AUTO_LOG_UNDO user=<id> lines=<n> undone=<n> kept=<n> failed=<n> uncertain=<n> skipped=<n> stopped=<mã\|-> ms=<n>` một dòng mỗi lần hoàn tác (`kept` = để nguyên vì đã sửa hay không còn trên Jira; `uncertain` = chưa rõ đã xoá chưa). Không ngày, ticket, mô tả | Kiểm log hàng loạt lên Jira (096); biết ai đang bật tự log và lần chạy ra sao |

## Tài khoản và đăng nhập (029)

Từ 029 app đòi đăng nhập cho mọi `/api/*` (trang web chuyển sang `/login`). Poll, dịch, toast chạy nền không đổi.

- **Lần đầu sau khi nâng cấp lên 029:** app chưa có tài khoản nào (log in `[auth] STATE setup_required`). Mở `http://localhost:4317` **trên chính máy chạy app**: trang chuyển tới `/setup`, username điền sẵn login `gh`; đặt mật khẩu (ít nhất 10 ký tự) để tạo admin. Admin chỉ tạo được từ máy server; mở từ máy khác chỉ thấy lời nhắc. Project đang xem đã chọn trước đó được giữ cho admin này.
- **Trên laptop luôn mở bằng `http://localhost:4317`** (không dùng `127.0.0.1` hay IP; đồng nghiệp mở bằng tên máy khi bật LAN, mục "Mở truy cập LAN"): cookie phiên gắn theo host, nên đăng nhập ở host này không có ở host kia, và toast mở `localhost`. Cookie tên `bt_session_<cổng>` nên bản cài và `pnpm dev` không đè nhau. Phiên sống 30 ngày kể từ lúc đăng nhập.
- **Rủi ro HTTP (đã chấp nhận):** app chỉ phục vụ HTTP, mật khẩu không được mã hoá khi gửi đi. Đặt một mật khẩu chỉ dùng cho Bridge Tools, đừng dùng lại mật khẩu công ty. Đăng nhập sai 5 lần trong 15 phút (theo username + địa chỉ) thì bị chặn tạm.
- **Không có CLI quản trị tài khoản hay cấp quyền** (030). Hôm nay chỉ có admin (tạo ở `/setup`, có mọi quyền). Cấp tool/project cho member sẽ làm qua link mời (058/059) và màn Thành viên (033); CLI chỉ có khôi phục mật khẩu (060, mục "Quên mật khẩu").
- Tự đổi mật khẩu ở trang `/account` (đổi xong mọi phiên khác bị đăng xuất).

## Mở truy cập LAN (032, ADR-0038)

**Mặc định app chỉ nghe `127.0.0.1`: merge bản 032 không mở gì ra mạng.** Chỉ bật khi bạn (admin, chủ laptop) muốn đồng nghiệp trong mạng công ty tự mở app qua link mời. Trước khi bật, **khuyến nghị** chạy gom bảng kiểm Windows của 029, 030, 058, 059, 060, 033/063, 052 (`docs/spikes/diagnose.md`) và đối chiếu chính sách dữ liệu công ty về chia sẻ trong LAN (ADR-0014; trách nhiệm của bạn, app không kiểm).

**Bật:**
1. Lấy tên máy (`hostname`) và IP (`ipconfig`). App không tự dò. Nên khai **tên máy trước, IP sau** (IP đổi theo DHCP); host đầu tiên là địa chỉ trong link mời.
2. Thêm vào `<dataDir>/config.json`: `"lan": { "enabled": true, "hosts": ["<tên máy>", "<IP>"] }` (1 đến 10 host: tên máy, FQDN hoặc IPv4; không scheme, cổng, `*`, IPv6, `localhost`, `127.x`). Sai cấu hình thì app **không khởi động** (`[startup] FAIL config_invalid field=lan…`, mã 2); không tự lùi về loopback.
3. `bridge-tools.cmd restart` (cấu hình chỉ đọc lúc khởi động). Xác nhận trong `app.log`: `[startup] network=lan bind=0.0.0.0 port=4317 hosts=<số>` rồi `listening on http://0.0.0.0:4317`. Dòng này không in tên host/IP. Chế độ mặc định: `[startup] network=loopback bind=127.0.0.1 port=4317`.
4. Firewall: Windows có thể hiện hộp thoại cho `node.exe` lần đầu (task chạy ẩn nên dễ bỏ lỡ). Không mở được từ máy khác thì tạo rule bằng PowerShell **chạy quyền admin cục bộ**: `New-NetFirewallRule -DisplayName "Bridge Tools 4317" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 4317 -Profile Domain -RemoteAddress LocalSubnet`. Gỡ: `Remove-NetFirewallRule -DisplayName "Bridge Tools 4317"`. Nếu mạng công ty là profile `Private` (kiểm `Get-NetConnectionProfile`) hoặc máy đồng nghiệp ở subnet khác thì chỉnh `-Profile` / `-RemoteAddress` tương ứng.
5. Đồng nghiệp mở `http://<tên máy>:4317` (hoặc `http://<IP>:4317`) và thấy trang đăng nhập. Host không khai (kể cả IP khác của laptop) nhận `403 forbidden_host`; so khớp chính xác, không hậu tố.

**Cách dùng:** bạn vẫn quản trị trên laptop bằng `http://localhost:4317` (toast cũng mở `localhost`, nên phiên của bạn không đổi); **không nên quản trị từ máy khác** vì mật khẩu admin đi dạng rõ. Link mời tạo ở Quản trị → Link mời mang địa chỉ host đầu tiên; khi LAN tắt, màn đó hiện dòng nhắc trỏ tới mục này. Tạo admin đầu tiên (`/setup`) vẫn chỉ làm được trên chính laptop. Chạy `pnpm dev` song song với app nền đang ở LAN phải đặt `PORT` khác (Windows có thể cho hai process cùng bind `127.0.0.1:4317` và `0.0.0.0:4317`).

**Rủi ro đã chấp nhận (chỉ HTTP, không HTTPS):**
- Mật khẩu (đăng nhập, tạo tài khoản qua link, đổi mật khẩu, mật khẩu tạm), cookie phiên (30 ngày) và token link mời đi **dạng rõ** trong mạng. Ai bắt được gói trong cùng mạng (Wi-Fi chung, máy bị nhiễm) lấy được phiên hoặc link còn đang mời. Mật khẩu của app chỉ dùng cho app, không dùng lại mật khẩu công ty.
- **Lộ link mời:** dừng link ngay ở Quản trị → Link mời (có hiệu lực tức thì); đặt hạn ngắn; không link nào cấp admin. **Lộ tài khoản:** khoá hoặc đặt lại mật khẩu ở Quản trị → Thành viên (thu hồi mọi phiên).
- App **chỉ sẵn sàng khi laptop bật** và bạn đã đăng nhập Windows (task chạy khi đăng nhập).
- Laptop đổi mạng (Wi-Fi công cộng, mạng nhà) khi đang bật LAN: app nghe mọi card mạng. **Tắt LAN khi rời mạng công ty.** Lớp chặn là allowlist `Host` (người lạ gõ IP không khai nhận `403`) và firewall (rule chỉ `Domain` + `LocalSubnet`).
- Giới hạn đăng nhập sai và tạo tài khoản qua link tính theo địa chỉ máy kết nối (socket), không theo header.

**Tắt:** đặt `"enabled": false` (hoặc xoá khoá `lan`), `bridge-tools.cmd restart`; gỡ rule firewall nếu đã tạo. **Rollback** về bản trước 032 bỏ qua khoá `lan` nên quay về `127.0.0.1`; deploy lại thì LAN bật lại theo `config.json`.

Bảng kiểm "máy khác mở được" (thủ công, fail thì tắt LAN và `/roadmap replan`): `docs/spikes/diagnose.md` mục "Kiểm truy cập LAN (032)".

## Link mời (058)

Admin mở **Quản trị → Link mời** (`/admin/invites`, chỉ admin thấy) để tạo link mang sẵn tool + project đồng nghiệp được xem, hạn dùng 1 / 7 (mặc định) / 30 ngày hoặc không hạn. Link dùng được nhiều lần, không giới hạn số người, không bao giờ cấp admin, không sửa được; **Dừng mời** chặn ngay việc tạo tài khoản mới bằng link đó (người đã vào giữ tài khoản). Link hết hạn hoặc đã dừng vẫn nằm trong danh sách (không xoá).

- **Người nhận tạo tài khoản (059, ADR-0034):** mở `/invite/<token>` (không cần đăng nhập), nhập username GitHub và tự đặt mật khẩu (cảnh báo không dùng mật khẩu công ty) là có tài khoản `member` với quyền của link và được đăng nhập luôn. Link đã dừng, hết hạn hoặc sai đều hiện "Link mời không còn hiệu lực" (dừng có hiệu lực ngay cả khi người kia đang điền form). Màn Link mời hiện "N người đã vào" cho từng link. **Link bị lộ → dừng link ngay**; tài khoản đã tạo vẫn giữ quyền (khoá tài khoản là việc của 033). Giới hạn: 10 lần gửi form / 15 phút / địa chỉ client (trong bộ nhớ, mất khi khởi động lại), quá thì `429`. Mặc định app chỉ nghe loopback nên đồng nghiệp ở máy khác chưa mở được link: bật LAN theo mục "Mở truy cập LAN (032)"; link mời khi đó mang địa chỉ host đầu tiên của `lan.hosts`.
- **Log tạo tài khoản qua link (059):** `[auth] INVITE_SIGNUP user=<id> invite=<id> tools=<…> projects=<số> from=<địa chỉ>` và `[auth] INVITE_SIGNUP_FAIL reason=<unknown|stopped|expired|template_invalid|username_taken|too_many_attempts> invite=<id|-> from=<địa chỉ>`; không token, URL, username đã gõ, mật khẩu hay id project.
- **Nâng cấp / rollback (059):** bản 059 thêm migration 0017 (bảng `invite_signup`). Rollback về bản trước 059 khôi phục DB trước nâng cấp (`RollbackDbPlan = restore`, `user_version` 17 > 16) nên mất tài khoản tạo qua link sau lúc sao lưu.
- **Rủi ro: token lưu rõ trong `app.db`** (ADR-0032). Admin cần sao chép lại link đang mời nên token không băm như phiên. Ai đọc được `app.db` hoặc bản sao của nó (`backups`, bản sao DB, chỉ nằm trên máy chạy app) tạo được tài khoản `member` với quyền của link còn hiệu lực; người đó vốn đã đọc được mọi issue đã tải trong cùng file. Giảm rủi ro: đặt hạn ngắn, dừng link khi không cần, không gửi link qua kênh công khai, không chép `app.db` ra ngoài máy. Token không bao giờ vào log (`app.log` chỉ có `[auth] INVITE_CREATED invite=<id> …` và `INVITE_STOPPED`, không token, URL hay id project); API chỉ trả URL cho link đang mời và chỉ cho admin.
- **Nâng cấp / rollback:** bản 058 thêm migration 0015 (bảng `invite_link`). Rollback về bản 030 khôi phục DB trước nâng cấp (`RollbackDbPlan = restore`, ADR-0027) nên mất link mời đã tạo.
- **Nâng cấp / rollback (060):** bản 060 thêm migration 0016 (cột `must_change_password`). Rollback về bản trước 060 khôi phục DB trước nâng cấp (`RollbackDbPlan = restore`) nên mất mọi đặt lại mật khẩu, tài khoản và dữ liệu ghi sau lúc sao lưu.

## Màn Thành viên (033, ADR-0035)

Admin mở **Quản trị → Thành viên** (`/admin/members`) để xem mọi tài khoản (vai trò, trạng thái, vào qua link mời nào, lần đăng nhập cuối) và với từng member, qua menu **⋯** của hàng (mở hộp thoại; 063): **sửa quyền** (tool + project, không đăng xuất người đó), **khoá / mở khoá**, **đặt lại mật khẩu**, **sửa username**. Hàng của bạn chỉ sửa được username. Từ 062 có nhiều admin: menu ⋯ còn **Nâng lên admin** (member) / **Hạ xuống thành viên** (admin khác), và admin khoá, mở khoá, đặt lại mật khẩu được admin khác (không tự hạ/khoá mình; luôn còn ít nhất một admin chưa khoá). Nâng xoá quyền tool riêng (admin có mọi quyền); hạ để người đó chưa có tool nào, cấp lại ở Sửa quyền. Không ai bị đăng xuất khi nâng/hạ. Log `[auth] ROLE_CHANGED user=<id> by=<id> from=… to=…`. Nút **Cấp thêm quyền** (131) cộng thêm một tool (Issue Translator: chọn ít nhất một board đang theo dõi) cho nhiều member một lần: chỉ thêm, quyền đang có của từng người giữ nguyên; danh sách người nhận không có admin và tài khoản đang khoá. Log mỗi người được thêm `[auth] MEMBER_ACCESS_ADDED user=<id> by=<id> tool=<tool> projects=<số board mới>`.
- **Khuyến nghị: luôn có ít nhất 2 admin** để một admin quên mật khẩu thì admin kia đặt lại trên web, không phải ra máy server. Member không có đường nào khôi phục admin.

- **Khoá:** người bị khoá không đăng nhập được (báo "Tài khoản đã bị khoá" chỉ khi mật khẩu đúng) và mọi phiên đăng nhập bị đăng xuất ngay. Quyền, dữ liệu giữ nguyên; mở khoá không cấp phiên. Khoá **không** dừng link mời đã dùng: nếu link còn đang mời, người đó tạo lại được tài khoản mới, nên dừng link ở **Link mời** nếu cần.
- **Đặt lại mật khẩu trên web:** app tạo mật khẩu tạm, hiện **một lần** trên màn hình (bấm Xong hoặc rời trang là mất; lỡ mất thì đặt lại lần nữa), mật khẩu cũ hết dùng, mọi phiên bị đăng xuất, người đó phải đặt mật khẩu mới ở lần đăng nhập kế tiếp. Tài khoản đang khoá vẫn khoá sau khi đặt lại. Mật khẩu tạm không vào log, response có `Cache-Control: no-store`.
- **Rủi ro: mật khẩu tạm không có hạn.** Mật khẩu tạm chưa dùng nằm trong lịch sử chat là mật khẩu thật cho tới khi người đó đổi. Gửi qua kênh riêng, không gửi vào nhóm chat; admin vô hiệu mật khẩu tạm cũ bằng cách đặt lại lần nữa. Mật khẩu tạm đi dạng rõ trong response: khi bật LAN, đặt lại mật khẩu từ laptop (`localhost`). Hạn mật khẩu tạm (gợi ý 72 giờ) chưa làm.
- **Đồng thời:** mỗi thao tác là một giao dịch; username trùng do tab khác vừa đặt báo `username_taken`; sửa quyền là thay toàn bộ (ghi sau thắng). Danh sách tải lại sau mỗi thao tác và khi cửa sổ được focus lại.
- **CLI:** `bridge-tools.cmd user list` có thêm cột `locked=yes|no`; CLI vẫn chấp nhận DB `user_version` 16-18.
- **Nâng cấp / rollback (033):** bản 033 thêm migration 0018 (cột `locked_at`). Rollback về bản trước 033 khôi phục DB trước nâng cấp (`RollbackDbPlan = restore`, `user_version` 18 > 17) nên mất mọi khoá tài khoản, đổi username, quyền, đặt lại mật khẩu làm sau nâng cấp.

### Quên mật khẩu

Lối khôi phục luôn có, **chỉ làm trên máy chạy app** (060, ADR-0033). Admin quên mật khẩu mà còn admin khác chưa khoá: admin kia đặt lại ở Quản trị → Thành viên (062); CLI dưới đây là lối cuối (kể cả khi chỉ còn một admin). Chạy được khi app đang chạy hay đang tắt; không cần dừng app.

```powershell
C:\tools\bridge-tools\bridge-tools.cmd user list
C:\tools\bridge-tools\bridge-tools.cmd user reset-password <username> [--yes]
```

Từ thư mục nguồn: `pnpm -s service user list` / `pnpm -s service user reset-password <username>`.

- `user list`: `[user] OK list accounts=<n>` rồi mỗi tài khoản một dòng `id=… username=… role=… must_change=<yes|no> sessions=<n> last_login=… created=…` (giờ địa phương; không in hash hay token). Chưa có tài khoản: `[user] INFO setup_required url=http://localhost:<port>/setup`.
- `user reset-password <username>`: hỏi `[y/N]` (bỏ qua bằng `--yes`), rồi in `[user] OK reset-password user=<id> username=<tên> revoked=<n>` và đúng một dòng `[user] TEMP_PASSWORD <mật khẩu tạm>` (dạng `xxxx-xxxx-xxxx-xxxx`). Mật khẩu tạm **chỉ** hiện ở cửa sổ này (không vào log hay file): chép lại rồi đóng cửa sổ. Dùng được cho cả admin và member; username không phân biệt hoa thường.
- Hiệu lực ở request kế tiếp, không cần restart: mọi phiên đăng nhập của tài khoản đó bị đăng xuất, mật khẩu cũ hết dùng. Đăng nhập bằng mật khẩu tạm thì app buộc đặt mật khẩu mới ngay (trang `/change-password`, không dùng được gì khác tới khi đổi xong). Mật khẩu tạm không có hạn.
- Vai trò, quyền tool/project, project đang xem không đổi.
- Vừa đăng nhập sai nhiều lần thì có thể bị chặn tới 15 phút (đếm nằm trong bộ nhớ app, CLI không xoá được): đợi hoặc `bridge-tools.cmd restart`.
- CLI mở thẳng `<dataDir>\app.db` (`dataDir` tính như `deploy`: biến môi trường, đè bằng `env` trong `service.json`) và in `[user] db=<đường dẫn>` trước kết quả. Không tạo file khi thiếu DB, không chạy migration.

| Dòng | Nguyên nhân | Cách sửa |
|---|---|---|
| `[user] FAIL usage` (exit 2) | Sai cú pháp | Xem hai dòng `user …` trong cách dùng |
| `FAIL user_not_found` (2) | Không có username đó | `user list` |
| `FAIL config_invalid field=APP_DATA_DIR` (2) | `APP_DATA_DIR` không tuyệt đối | Sửa biến môi trường hoặc `service.json` |
| `FAIL db_missing` (2) | Không có `app.db` ở `dataDir` | Kiểm `[user] db=…`, đặt đúng `APP_DATA_DIR` |
| `FAIL db_corrupt` (2) | File không phải SQLite hoặc hỏng | Khôi phục từ `backups` |
| `FAIL schema_outdated db=<n> need=16` (2) | DB chưa lên migration 0016 | Chạy app (hoặc deploy bản 060) một lần rồi thử lại |
| `FAIL schema_too_new db=<n> code=<m>` (2) | CLI cũ hơn DB | Chạy CLI của bản đang cài (`bridge-tools.cmd`) |
| `FAIL db_busy` (1) | App giữ giao dịch ghi quá 5 giây | Chạy lại; không đổi gì |
| `[user] CANCEL` (1) | Trả lời không ở câu xác nhận | Chạy lại và trả lời `y` |

## Kho bí mật AI (067, ADR-0040)

Virtual key LiteLLM của app, model của key và base URL https của LiteLLM do admin nhập ở trang **Cài đặt AI** (`/admin/ai-settings`, mục thứ ba của khu Quản trị, 068) hoặc qua API `GET/PUT/DELETE /api/admin/ai-settings*`. Hai giá trị nhạy cảm (key, base URL) được mã hoá AES-256-GCM trước khi vào `app.db`; API chỉ trả dạng che (`sk-…abcd`, `https://li…al`) cùng dấu vân 8 hex của base URL (bằng dòng `env hash=` của `pnpm -s litellm-check`).

- **Khoá chủ** nằm ở `<dataDir>\secrets\ai-master.key` (Windows: `%LOCALAPPDATA%\gh-issue-translator\secrets\ai-master.key`), **ngoài `app.db` và `backups\`**. Tạo lười ở lần lưu key/base URL đầu tiên; không bao giờ bị ghi đè. Deploy, rollback, gỡ cài đặt không đụng tới thư mục này.
- **Khoá chủ dùng cho mọi bí mật của app** (087, ADR-0043): tên file có chữ `ai` vì lịch sử, nhưng đây là khoá chủ chung của app: key và base URL AI, và Jira PAT của từng người ở worklog-assistant (089, ngữ cảnh niêm phong `jira`/`pat`/`user:<id>`), token Slack của từng người ở slack-catchup (174). Mất, hỏng hay thay file này thì **mọi** bí mật cùng chuyển "cần nhập lại": admin nhập lại key AI và base URL của app, **mọi người** đã lưu key AI cá nhân dán lại key ở trang Key AI (073; model và kiểu header giữ nguyên), **mọi người** dùng Worklog Assistant dán lại token Jira (liên kết định danh Jira giữ nguyên), **mọi người** đã kết nối Slack dán lại token Slack. Bản sao lưu riêng file khoá vì thế giữ quyền mở cả PAT của đồng nghiệp: cất như mật khẩu. Deploy/rollback qua 087 không đổi tên, vị trí, nội dung file (bảng kiểm `docs/spikes/diagnose.md` mục "Kiểm kho bí mật dùng chung (087)").
- **Sao lưu khoá chủ riêng.** Bản sao lưu `backups\app-*.db` không có khoá chủ. Khôi phục DB trên cùng máy (cùng file khoá) vẫn mở được key; mất file khoá, hoặc tự chép DB sang máy khác mà không có file khoá, thì key và base URL hiện "cần nhập lại" (app vẫn chạy bình thường, `[ai-secrets] STATE … needs_reentry`). Muốn giữ được, chép riêng file `ai-master.key` vào nơi an toàn. Chuyển máy bằng lệnh `pack` thì khoá chủ đi cùng gói (mục "Chuyển sang máy khác").
- **Không gửi kèm thư mục `secrets\`** khi chia sẻ `dataDir` hoặc log để nhờ hỗ trợ.
- **Mất hoặc hỏng khoá chủ:** admin nhập lại key và base URL qua API. File khoá sai định dạng được dời sang `ai-master.key.invalid-<YYYYMMDDTHHmmssZ>` (không xoá); khôi phục file khoá đúng từ bản sao riêng có hiệu lực ngay, không cần khởi động lại.
- **Giới hạn (không hứa quá):** server phải giải mã được key để gọi LiteLLM, nên người kiểm soát máy chạy app (admin máy, process cùng user Windows) về kỹ thuật vẫn lấy được key. "Không lộ" nghĩa là không qua UI/API, `app.db`, bản sao lưu, log. Mã hoá khi lưu không bảo vệ lúc truyền qua HTTP trong LAN (rủi ro HTTP đã chấp nhận).
- **Kiểm thử kết nối (068):** nút "Kiểm thử" gọi `GET /v1/models` của LiteLLM bằng base URL và key **đã lưu** (không tốn token, không lưu kết quả, chờ tối đa 15 giây); nút "Lấy danh sách model" dùng key đang gõ (chưa lưu) hoặc key đã lưu, vẫn chỉ gửi tới base URL đã lưu. Lỗi theo mã: `key_rejected` (401: key sai/hết hạn), `access_denied` (403), `not_found` (404/405: base URL sai đường dẫn), `bad_response` (2xx sai dạng hoặc 3xx, vd. bị chuyển sang trang đăng nhập SSO/proxy: app không theo chuyển hướng), `unreachable reason=<tls_untrusted|dns|timeout|…>` (CA nội bộ, VPN, proxy). Chi tiết hơn: `pnpm -s litellm-check` trên máy chạy app. Model của key không có trong danh sách gateway chỉ là cảnh báo.
- **Cách gọi model khi dịch (071, ADR-0042):** khối đầu trang Cài đặt AI có hai lựa chọn "Claude CLI" (mặc định) và "API (LiteLLM)" (`GET|PUT /api/admin/ai-settings/provider`, lưu ở setting `ai.provider`). Chọn là áp ngay, không cần khởi động lại hay deploy: mỗi lần chạy job dịch (kể cả lần thử lại) đọc lựa chọn lúc bắt đầu chạy; lần chạy đang dở chạy nốt bằng cách cũ. Đổi không dịch lại gì: bản dịch đã có giữ nguyên, cache tách theo provider + model của key (quay về Claude CLI trúng lại bản dịch CLI cũ; đổi model của key thì nội dung gặp lại được dịch lại). "API (LiteLLM)" chỉ chọn được khi base URL và key đã lưu và giải mã được (`409 provider_unavailable` kèm lý do); nên bấm Kiểm thử và chạy `pnpm -s translate-parity` trước. Job API dùng `maxInputChars` và `concurrency` của cấu hình Claude CLI (cấu hình CLI hỏng thì job API cũng `not_configured`); trần output token và hạn thời gian của job API lấy từ khối `translator` trong `config.json` (xem mục kế).
- **Trần output token và hạn thời gian của job dịch qua API (121, ADR-0051):** khối tuỳ chọn trong `<dataDir>\config.json`: `"translator": { "maxOutputTokens": 32768, "timeoutSeconds": 900 }`. `maxOutputTokens` (số nguyên 1024–64000, mặc định 32768) là `max_tokens` của mỗi lần gọi con; `timeoutSeconds` (10–1800, mặc định 900) là hạn của mỗi lần gọi con. **Chỉ áp khi dịch qua API (LiteLLM)**: Claude CLI vẫn dùng `timeoutSeconds` của file cấu hình Claude CLI; `translate-parity` vẫn dùng `--max-tokens` (mặc định 16384; muốn so cùng trần với job thì thêm `--max-tokens 32768`); worklog không đổi. Khối sai thì app không khởi động (`[startup] FAIL config_invalid field=translator.maxOutputTokens`, `translator.timeoutSeconds` hoặc `translator`). **Đọc lại mỗi lần chạy job**: sửa khoá rồi bấm "Dịch ngay" / "Dịch lại" là có hiệu lực, không cần khởi động lại; sửa sai lúc đang chạy thì job chờ `not_configured` (`[translate] WAIT … reason=not_configured provider=anthropic-api`), không gọi gateway. Lỗi `output_too_large` (model chạm trần) không thử lại: trang issue và Hàng đợi hiện câu hướng dẫn tăng `translator.maxOutputTokens`; lỗi `timeout` hướng dẫn `translator.timeoutSeconds` (API) hoặc `timeoutSeconds` của file cấu hình Claude CLI. Số đo thật: `app.log` dòng `[translate] OK … outTokens=<n>` để chốt trần. **Ghi chú nâng cấp:** trước 121 job API lấy hạn từ `timeoutSeconds` của cấu hình CLI (mặc định 300); admin đã nâng giá trị đó trên 900 sẽ thấy hạn của job API giảm về 900 cho tới khi đặt `translator.timeoutSeconds`.
- **Bật API sau parity, quay về khi thấy lạ:** chọn "API (LiteLLM)" rồi xem `app.log` có `[translate] OK … provider=anthropic-api`; thấy lạ (lỗi 401/403/429 hàng loạt, bản dịch kém) thì chọn "Claude CLI": lần chạy kế tiếp của mọi job (kể cả job đang chờ thử lại) dùng Claude CLI (`RETRY … provider=anthropic-api` rồi `OK … provider=claude-cli`).
- **Đang dùng API mà credential không dùng được** (mất khoá chủ, key/base URL cần nhập lại): app **không** tự chuyển sang Claude CLI; job dịch chờ `not_configured` (thử lại sau `retryMaxDelaySec`, không tính vào số lần thử, `[translate] WAIT … reason=not_configured provider=anthropic-api`), trang Cài đặt AI hiện cảnh báo. Nhập lại ở khối bên dưới hoặc chọn "Claude CLI".
- **Không xoá được key khi đang dùng API** (nút "Xoá key" vô hiệu, API trả `409 provider_in_use`): chọn "Claude CLI" trước rồi xoá.
- **Rollback deploy về bản trước 071:** bản cũ không biết `ai.provider` nên luôn chạy Claude CLI và không đọc dòng cache của API; deploy lại bản 071 thì lựa chọn đã lưu có hiệu lực lại. Bản cũ không chặn xoá key: nếu trong lúc chạy bản cũ admin xoá key khi `ai.provider=anthropic-api`, thì khi deploy lại bản 071 mọi job dịch chờ `not_configured` (`[translate] WAIT … reason=not_configured provider=anthropic-api`) cho tới khi admin chọn lại "Claude CLI" (hoặc lưu lại key).
- Kiểm trên máy Windows thật: `docs/spikes/diagnose.md`, mục "Kiểm kho bí mật AI (067, AC-20)" (gồm phần 068); 071: spec `docs/features/071-ai-provider-switch/spec.md` mục "Cần kiểm chứng"; 072: mục "Kiểm provider dưới Task Scheduler (072)".

### Key AI cá nhân (073)

- **Ai, ở đâu:** mọi người đã đăng nhập (member chưa được cấp tool nào, và cả admin) tự nhập virtual key LiteLLM **của riêng mình** kèm model ở trang **Tài khoản → Key AI** (`/account/ai-key`; API `GET|PUT|DELETE /api/account/ai-key`, `POST /api/account/ai-key/check`). Mỗi người chỉ thấy và sửa key của chính mình (chủ key lấy từ phiên); admin không xem hay xoá được key cá nhân của member. Key cá nhân của admin khác key của app ở Cài đặt AI.
- **Dùng vào đâu:** các tool AI của app gọi model bằng key của người đang dùng (LiteLLM tính chi tiêu vào key đó). Bản dịch của Issue Translator vẫn dùng key của app (job tự dịch, Dịch ngay của admin); từ 116, Dịch ngay của **member** dùng key riêng của người bấm, thiếu thì key chung (tính năng "Issue Translator (Dịch ngay của thành viên)"); radio "Cách gọi model khi dịch" không áp cho key cá nhân, và xoá key cá nhân không bao giờ bị chặn `provider_in_use`. Kiểm thử trên trang Key AI chỉ kiểm key cá nhân: người chưa có key kiểm thử thì nhận `key_not_set`, không gọi LiteLLM.
- **Key chung (114, ADR-0052):** người dùng **chưa lưu** key cá nhân thì tool AI dùng **key của app** (key chung) nếu key của app "Đã lưu"; LiteLLM tính chi tiêu vào key của app (app không đếm hay chặn theo người, chỉ budget LiteLLM). Key cá nhân "Cần nhập lại" thì **không** rơi sang key chung (người đó nhập lại, hoặc xoá key của mình để dùng key chung). Radio "Cách gọi model khi dịch" không tắt key chung. Admin chưa lưu key cá nhân cũng dùng key chung. Trang Key AI cho mỗi người biết tool đang dùng key nào (phần tử "Tool AI đang dùng …", API `GET /api/account/ai-key/in-use`); trang Cài đặt AI ghi rõ key của app là key chung. Xoá key của app (hay mất khoá chủ) là mọi người chưa có key cá nhân mất tool AI cùng lúc. LiteLLM từ chối / giới hạn key chung lúc gọi (`key_rejected`, `access_denied`, `rate_limited`): người dùng thấy "Gọi AI không thành công… báo admin" (`ai_failed failed`), dòng log có `failed=failed … key=app`; admin kiểm key của app bằng `pnpm -s ai-check` và budget trên LiteLLM.
- **Phạm vi key chung (115, ADR-0052 Bổ sung 115):** trang Cài đặt AI có khối **"Phạm vi key chung"** (sau khối Key của app, trước Kiểm thử kết nối; API `GET|PUT /api/admin/ai-settings/shared-key-scope`, lưu ở setting `ai.sharedKeyOff.<mã>`): mỗi tính năng AI của người dùng một công tắc "Dùng key chung" (hôm nay chỉ **Worklog Assistant**: chat soạn log, câu hỏi, học từ lần sửa, Cải thiện instruction). Mặc định bật; đổi là lưu ngay, áp cho lần gọi AI kế tiếp (không khởi động lại). Tắt thì người **chưa có key riêng** (kể cả admin) không dùng được tính năng đó bằng key chung: màn của tính năng hiện Notice "Key chung không dùng cho Worklog Assistant" kèm nút tới trang Key AI (lý do `shared_key_off`, `409 ai_unavailable`, không gọi AI), trang Key AI ghi thêm "Key chung không dùng cho …: admin đã tắt". Người có key riêng không bị ảnh hưởng; key riêng "Cần nhập lại" vẫn báo nhập lại. Job dịch của app không thuộc phạm vi này. Tắt được cả khi key của app chưa lưu (khối ghi "Key của app chưa dùng được…"). Chi phí vẫn chỉ kiểm bằng budget LiteLLM. Mỗi lần đổi in `[ai-secrets] SHARED_SCOPE_SET`. Từ 116 có hàng thứ hai **Issue Translator (Dịch ngay của thành viên)** (mã `member-translate`, bật sẵn kể cả khi đã tắt Worklog Assistant): tắt thì member chưa có key riêng bấm Dịch ngay nhận Notice "Key chung không dùng cho Dịch ngay" (`409 ai_unavailable`, không tạo job); Dịch ngay của admin và job tự dịch không bị ảnh hưởng.
- **Dịch ngay của member và lỗi key của job dịch (116, ADR-0053, ADR-0054):** member có Issue Translator bấm Dịch ngay trên issue thuộc board được xem; job ghi người yêu cầu và chạy bằng key riêng của người đó, thiếu thì key chung (radio "Claude CLI" thì vẫn chạy CLI như mọi job, không kiểm key). Đối chiếu chi tiêu LiteLLM theo người: dòng `[translate] … requester=<userId> key=user|app` (tên người yêu cầu xem ở cột Hàng đợi khi job còn hàng; job xong thì xoá hàng, chỉ còn log). Lỗi key không tính lượt thử: key riêng bị từ chối/giới hạn (401/403/429) hoặc không còn key lúc chạy → job `failed` ngay, người yêu cầu thấy Notice trên trang issue và tự sửa ở trang Key AI rồi bấm lại (admin không cần làm gì; trang Tình trạng không bật huy hiệu vì lỗi này, nhưng khối "Lần gọi model cuối" vẫn hiện "Lỗi" nếu đó là lần gọi cuối); key của app (hoặc key chung) bị từ chối/giới hạn → job chờ như `not_configured` (`WAIT … key=app`), tự chạy lại sau khi admin sửa key/budget. Poll đưa nội dung mới vào job lỗi key của member thì job thành job của app. Cách LiteLLM báo hết budget của virtual key (429 hay 400) chưa kiểm chứng: 400 rơi vào lỗi dịch thường (`process_failed`, thử lại tới hết lượt); bảng kiểm tay ở `docs/spikes/diagnose.md` mục "Kiểm Dịch ngay của member (116)" (AC-20).
- **Base URL vẫn là của app:** người dùng không đặt và không thấy địa chỉ LiteLLM (chỉ trạng thái). Admin chưa đặt / cần nhập lại base URL thì trang Key AI vẫn cho lưu key, nhưng "Kiểm thử" và "Lấy danh sách model" vô hiệu với câu "liên hệ admin".
- **Kiểm thử:** như 068 nhưng bằng key đã lưu của chính người dùng (lỗi phía cấu hình app như `not_found`, `bad_response`, `unreachable/*` bảo người dùng "Báo admin"). Kết quả không được lưu. Mỗi lần in `[ai-secrets] CHECK by=<id> … key=user`.
- **Mất khoá chủ:** key của mọi người hiện "Cần nhập lại" (dạng che, model, kiểu header vẫn hiện); từng người dán lại key ở trang Key AI. Không có lệnh nào nhập lại hộ.
- **Tool thiếu key cá nhân:** theo quy ước 073 D-10, màn của tool hiện Notice kèm nút dẫn thẳng tới `/account/ai-key` (từ 095). Từ 114, Notice "Chưa có key AI của bạn" chỉ hiện khi người đó chưa có key cá nhân **và** app không có key chung dùng được ("… hoặc báo admin").
- Kiểm trên máy Windows thật: `docs/spikes/diagnose.md`, mục "Kiểm kho bí mật AI (067, AC-20)", phần 073.

### Kiểm provider và biến CA/proxy cho service (072)

- **Trang Tình trạng biết provider:** dòng "Cách gọi model" (link Cài đặt AI); khi đang dùng "API (LiteLLM)" có khối **API (LiteLLM)** (kết quả `GET /v1/models` bằng credential đã lưu, lúc service khởi động và khi bấm "Kiểm lại"; lỗi lên huy hiệu sidebar), khối Claude CLI chỉ báo lỗi cấu hình (job API vẫn đọc file cấu hình CLI). "Lần gọi model cuối" ghi provider ("qua Claude CLI" / "qua API (LiteLLM)").
- **Ngoài app:** `pnpm -s ai-check` (cần `pnpm install`; ở thư mục bản cài đã có) mở `app.db` chỉ đọc và gọi `GET /v1/models` bằng credential đã lưu, dù provider đang chọn là gì; `pnpm diagnose --scheduler --skip-claude` chạy cùng lệnh đó trong một task tạm của Task Scheduler (dòng `[sched] ai-check …`), không tốn lượt Claude.
- **`ai-check` ở terminal OK mà `[sched] ai-check` FAIL `unreachable`:** biến CA/proxy chỉ có ở phiên PowerShell, task (và service) không thấy. Đặt ở **mức user** theo dòng `hint`: `setx NODE_EXTRA_CA_CERTS "<đường dẫn file CA .pem>"` (CA nội bộ, `tls_untrusted`), hoặc `setx HTTPS_PROXY "<proxy>"` cùng `setx NODE_USE_ENV_PROXY 1` (proxy), hoặc `setx NO_PROXY "<host LiteLLM>"` (không đi qua proxy). Đăng xuất rồi đăng nhập lại Windows (task đọc env của user lúc chạy), chạy lại `pnpm diagnose --scheduler --skip-claude` đến khi `[sched] ai-check OK`, rồi `bridge-tools.cmd restart`. **Không** đặt các biến này trong `service.json` `env`: task tạm của `diagnose` không thấy, nên không kiểm được trước. Tên biến và cờ Node theo bảng gợi ý của 064 (cần kiểm chứng trên Node của máy).
- **Thứ tự cổng dùng thật M1** (bật API cho cả nhóm):
  1. Trang Cài đặt AI: "Kiểm thử" OK trên service.
  2. `pnpm diagnose --scheduler --skip-claude` → `ai-check OK …` và `[sched] ai-check OK …`.
  3. `pnpm -s translate-parity` đạt T1 (070).
  4. Chọn "API (LiteLLM)" ở trang Cài đặt AI.
  5. `bridge-tools.cmd restart` → `logs\app.log` có `[check] … provider=anthropic-api api=OK`; `/status` khối API (LiteLLM) "Kết nối được".

## Worklog Assistant: địa chỉ Jira (088, ADR-0044)

Hướng dẫn tool: `docs/product/tools/worklog-assistant/README.md`.

- **Cấp tool cho đồng nghiệp:** ở Link mời hoặc Thành viên, tick "Cho dùng Worklog Assistant" (tool này không chia theo project). Người chỉ có tool này mở `/` sẽ vào thẳng trang "Kết nối Jira".
- **Đặt địa chỉ Jira:** admin mở Worklog Assistant → **Cài đặt Jira**, nhập URL gốc của Jira công ty (`https://…`, có thể kèm đường dẫn ngữ cảnh như `/jira`; không kèm `/rest/…`, query hay user:password) rồi **Lưu**. `http:` lưu được nhưng có cảnh báo. Log: `[jira] URL_SET by=<id> scheme=<…>`.
- **Kiểm tra:** nút **Kiểm tra** gọi `GET /rest/api/2/serverInfo` (không xác thực, không theo chuyển hướng, tối đa 10 giây) với địa chỉ đang trong ô, không lưu gì. Thay cho lệnh `jira-check` (085 đã bỏ). Log: `[jira] SERVER_CHECK result=<…>`.
- **`result=unreachable reason=tls`:** Node không tin CA nội bộ của Jira. Đặt `NODE_EXTRA_CA_CERTS` ở mức user như mục "Kiểm provider và biến CA/proxy cho service (072)" ở trên, đăng xuất/đăng nhập lại Windows, `bridge-tools.cmd restart`, bấm Kiểm tra lại. Proxy HTTP **không** được hỗ trợ cho Jira (app gọi thẳng).
- **`result=auth_required`:** Jira chặn `serverInfo` khi chưa đăng nhập; địa chỉ có thể vẫn đúng. Từ 089 app kiểm lại bằng PAT. **Cần kiểm chứng** trên Jira công ty (spec `docs/features/088-worklog-tool-shell/spec.md`).
- **`result=redirect`:** địa chỉ chuyển hướng (thường do thiếu đường dẫn ngữ cảnh hoặc nhầm `http`/`https`); nhập đúng địa chỉ cuối cùng mở được trên trình duyệt.

## Worklog Assistant: kết nối Jira bằng PAT (089, ADR-0044, ADR-0043)

- **Mỗi người tự kết nối** ở trang tool `/worklog-assistant` (khối "Kết nối Jira của bạn"): dán Personal Access Token của chính mình, app gọi `GET /rest/api/2/myself` một lần (Bearer, không theo chuyển hướng, tối đa 10 giây) rồi mới lưu; Jira không xác nhận thì không lưu gì. Token được niêm phong bằng khoá chủ chung (`<dataDir>\secrets\ai-master.key`), không bao giờ ra log, response hay trang. Log: `[jira] PAT_SAVED` / `PAT_SAVE_REFUSED reason=<…>`.
- **Liên kết định danh:** lần lưu đầu gắn tài khoản app với tài khoản Jira của token (một tài khoản Jira một tài khoản app). Sau đó chỉ nhận token của đúng tài khoản Jira đó (`PAT_SAVE_REFUSED reason=identity_mismatch`); token của tài khoản Jira đã gắn với người khác bị từ chối (`reason=identity_linked_elsewhere`). Xoá token giữ liên kết.
- **Gỡ liên kết (admin):** trang Cài đặt Jira, khối "Liên kết Jira của thành viên" → **Gỡ liên kết** ở hàng của người đó. Xoá luôn token đã lưu của họ; họ phải kết nối lại. Dùng khi ai đó lỡ dán token của người khác. Log: `[jira] LINK_REMOVED user=<id> by=<adminId> pat=<deleted|none>`.
- **"Cần nhập lại"** (người dùng dán lại token ở khối của mình): Jira trả 401 khi Kiểm tra kết nối (`PAT_NEEDS_REENTRY cause=jira_rejected`; token hết hạn/bị thu hồi), `myself` trả tài khoản khác (`cause=identity_changed`), admin **đổi địa chỉ Jira** (mọi token, app không gửi token đã lưu tới địa chỉ mới), hoặc mất/hỏng khoá chủ (mọi token). Token đã bị đánh dấu không được gửi lại tới Jira cho tới lần lưu kế tiếp.
- **Trước khi đổi địa chỉ Jira** báo trước cho mọi người: sau khi đổi, ai cũng phải dán lại token. Nếu địa chỉ mới là một Jira khác hẳn, gỡ liên kết của từng người.
- **Cần kiểm chứng trên Jira công ty** (spec `docs/features/089-jira-pat-identity-link/spec.md`, câu hỏi 16): `myself` bằng PAT có `key`/`name`/`displayName`; mã Jira trả cho PAT sai/hết hạn (giả định 401); tên mục tạo PAT trên Jira. Trước khi deploy, chạy bảng kiểm kho bí mật dùng chung (`docs/spikes/diagnose.md`, mục "Kiểm kho bí mật dùng chung (087)").

## Worklog Assistant: worklog theo ngày (090, ADR-0044)

- **Trang Worklog theo ngày** (`/worklog-assistant/day`, mục đầu nhóm Worklog Assistant): mỗi người thấy tổng giờ và danh sách worklog **của chính mình** trên Jira cho một ngày, đọc bằng PAT đã lưu. Mỗi lần mở trang, đổi ngày, bấm Làm mới hoặc Thử lại là một lần đọc Jira; app không cache, không đọc nền, không đọc khi quay lại cửa sổ. Không gọi `myself` khi đọc.
- **Ngày tính theo giờ Việt Nam (UTC+7)** của `started`, cả thời lượng thuộc ngày bắt đầu; "hôm nay" là ngày VN của đồng hồ máy chạy app (không theo múi giờ của Windows, trình duyệt hay hồ sơ Jira). Chỉ xem được từ 01/01/2000 tới hôm nay.
- **Một lần đọc:** search JQL `worklogAuthor = currentUser()` + `worklogDate` trong cửa sổ ±1 ngày quanh ngày xem (1 request), rồi worklog từng ticket ứng viên, tuần tự (1 request mỗi 1000 worklog). Giới hạn: ≤ 50 ticket (`too_many_issues`), ≤ 5 trang mỗi ticket (`too_many_worklogs`), thân search ≤ 1 MiB / trang worklog ≤ 8 MiB (`too_large`), 10 giây mỗi request, 30 giây cả lần đọc (`unreachable cause=timeout`). Lỗi giữa chừng: không hiện tổng (không bao giờ tổng một phần), kết nối giữ nguyên; riêng 401 chuyển token sang "cần nhập lại" (`PAT_NEEDS_REENTRY cause=jira_rejected` in trước `WORKLOG_READ result=unauthorized`).
- **Số đo (thay GZ3):** dòng `[jira] WORKLOG_READ … requests=<n> ms=<n> issues=<n> worklogs=<n> mine=<n>`. `requests` = 1 + số trang worklog đã đọc; `ms` = thời gian cả lần đọc; `issues` = ticket ứng viên; `worklogs` = worklog Jira trả về (mọi tác giả); `mine` = worklog của mình trong ngày. Một ngày thường xuyên quá ~5 giây hoặc `worklogs` rất lớn (ticket log work chung) → báo để mở story cache/tối ưu. Tìm nhanh: `Select-String -Path logs\app.log -Pattern 'WORKLOG_READ'`. Người dùng rời trang (đóng tab, chuyển ngày) giữa lúc đọc cũng in `result=unreachable cause=timeout`, giống hệt Jira chậm: khi dùng dòng này làm số đo GZ3, đừng kết luận Jira chậm từ một vài `timeout` lẻ; chỉ tính khi lặp lại hoặc `ms` gần 30 giây.
- **Đối chiếu tổng với Jira** (cần kiểm chứng sau deploy, spec `docs/features/090-my-worklogs-by-day/spec.md` câu hỏi 16): trước tiên xem múi giờ trong hồ sơ Jira của mình; không phải giờ Việt Nam thì worklog sát nửa đêm có thể nằm ở ngày khác trên giao diện Jira. Với ít nhất 5 ngày (có ngày log tay trên Jira, ngày có worklog trên ticket log work chung nhiều worklog, ngày có worklog gần 00:00), so "Tổng" của trang với tổng worklog của chính mình trên Jira cùng ngày (vd. bộ lọc `worklogAuthor = currentUser() AND worklogDate = "YYYY-MM-DD"` rồi cộng thời lượng của mình trên từng ticket). Vừa log tay trên Jira thì bấm **Làm mới**; chưa thấy thì có thể do độ trễ chỉ mục của Jira. Ghi vào Workflow log của spec chỉ số ngày khớp/lệch và số `requests`/`ms` lớn nhất; lệch > 0 thì dừng trước story lịch ngày thiếu.
- **Lỗi thường gặp:** `result=http status=400` (Jira không nhận JQL `worklogAuthor`/`worklogDate`: báo lại, cần đổi cách tìm), `status=429` (Jira giới hạn tốc độ: đợi rồi Thử lại; app không tự thử lại), `result=too_many_issues` (hơn 50 ticket trong 3 ngày quanh ngày xem), `result=incomplete` (Jira không phân trang worklog như app cần: `startAt` khác, id worklog lặp giữa các trang, `total` đổi giữa các trang hay các trang cộng lại vượt `total`; nếu do có người thêm/xoá worklog đúng lúc đọc thì Thử lại là hết), `cause=tls` (như mục 088: `NODE_EXTRA_CA_CERTS`).

## Worklog Assistant: lịch worklog và ngày nghỉ (091, ADR-0044)

- **Trang Lịch worklog** (`/worklog-assistant/calendar`, mở bằng link "Xem lịch" trên trang Worklog theo ngày; không có mục riêng ở thanh bên): tổng giờ từng ngày của **chính mình** theo tháng (mặc định) hoặc tuần, ngày thiếu (T2–T6, không tương lai, không nghỉ, tổng < 7h) và nút **Nghỉ / Bỏ nghỉ** cho từng ngày làm việc. Ngày và "hôm nay" theo giờ Việt Nam như mục 090. Xem được từ 01/01/2000 tới hôm nay + 366 ngày.
- **Mỗi kỳ là đúng một lần đọc Jira** (cùng cách đọc và giới hạn như mục 090, cửa sổ JQL rộng hơn): mở trang, đổi kỳ, Làm mới, Thử lại. Kỳ toàn tương lai không gọi Jira (không có dòng log). Bấm Nghỉ / Bỏ nghỉ chỉ ghi vào SQLite của app (bảng `worklog_day_off`, theo người), **không** gọi Jira và **không** in log; không đọc lại lịch sau khi bấm.
- **Đọc dòng `[jira] WORKLOG_READ … days=<n>`** khi đối chiếu lịch (thay GZ3 cho lịch): `days` = số ngày đã đọc = từ đầu kỳ tới `min(cuối kỳ, hôm nay)`. Tháng đã qua → `days=28..31`; tháng hiện tại → số ngày từ mùng 1 tới hôm nay; tuần → `days≤7`; trang ngày của 090 → `days=1`. Vì tháng hiện tại đầu tháng cũng có `days≤7`, muốn tách tháng/tuần thì nhìn thêm `issues` và giờ log so với thao tác trên trang. Tìm nhanh: `Select-String -Path logs\app.log -Pattern 'WORKLOG_READ' | Select-String -Pattern 'days=(2[89]|3[01]) '`.
- **Tháng quá nhiều ticket:** `result=too_many_issues` (hơn 50 ticket ứng viên trong cửa sổ tháng) hoặc `result=unreachable cause=timeout` ở chế độ tháng → trang hiện lỗi kèm nút **Xem theo tuần** (tuần chứa ngày cuối kỳ đã qua). App không tự chia tháng thành nhiều lần đọc.
- **Cần kiểm chứng sau deploy** (spec `docs/features/091-worklog-calendar-days-off/spec.md`, câu hỏi 15): mở lịch tháng hiện tại và tháng trước của ít nhất hai người (một người log nhiều ticket, một người log trên ticket chung); ghi vào Workflow log của spec chỉ `result`, `requests`, `ms`, `issues` của các dòng `days=28..31` và `days=7`, cùng số ngày thiếu khớp/lệch khi đối chiếu tay. `too_many_issues` hay `ms` > ~10 000 thường xuyên ở chế độ tháng → báo để replan trước 092.
- **Ngày nghỉ** không sao lưu riêng: nằm trong file SQLite như mọi dữ liệu khác của app; gỡ liên kết Jira không xoá ngày nghỉ.

## Worklog Assistant: nhắc log work (092, ADR-0044)

- **Người dùng thấy gì:** badge số ngày thiếu giờ trên mục "Worklog theo ngày" của thanh bên; tiêu đề tab "(N) …" (nhấp nháy "(N) Thiếu log" khi tab ẩn); banner "Đến giờ log work" ở mọi trang có thanh bên vào các giờ mỗi người tự đặt (tối đa 5, giờ Việt Nam, đặt ở khối "Nhắc log work" trên trang Kết nối Jira; mặc định không có giờ nào); thông báo trình duyệt chỉ khi mở app bằng địa chỉ an toàn (`https:` hoặc `localhost` trên máy chạy app) và người dùng đã bấm "Bật thông báo trình duyệt". Member vào qua HTTP LAN chỉ có badge, tiêu đề tab và banner. Mọi thứ chỉ chạy khi có ít nhất một tab của app đang mở.
- **Số ngày thiếu đếm gì:** ngày thiếu (luật của lịch 091, ngày nghỉ đọc mới) trong `[max(ngày liên kết Jira đầu tiên, ngày 1 tháng trước), hôm qua]`. Thay PAT không đổi ngày bắt đầu; admin gỡ liên kết rồi người đó kết nối lại thì đếm lại từ ngày kết nối mới. Một khoảng đọc lỗi (vd. `too_many_issues`) → **không** badge (không đếm một phần), thử lại sau 30 phút.
- **Chi phí đọc Jira:** app giữ bản đếm theo người **trong bộ nhớ** và chỉ đọc lại khi có tab hỏi mà bản đếm đã quá 30 phút, sang ngày mới hoặc PAT đổi; một lần đọc chung cho mọi tab, chạy nền, tuần tự tối đa **2** lần đọc như mục 091 (phần tháng trước và phần tháng này). Trần: 2 lần đọc mỗi người mỗi 30 phút khi người đó có tab mở, không phụ thuộc số tab; không đọc khi không ai mở app. Mở trang ngày hay lịch thì kết quả đọc của trang vá luôn vào bản đếm (không đọc thêm). Khởi động lại app thì bản đếm mất, tab tiếp theo hỏi sẽ đọc lại. Đổi giờ nhắc, đánh dấu ngày nghỉ, banner, thông báo: không gọi Jira, không in log.
- **Dòng log mới** `[jira] REMINDER_COUNT by=<id> result=<ok|empty|kind> reads=<0..2> ms=<n>[ days=<n>]`, một dòng mỗi lần làm mới bản đếm: `reads` = số lần đọc Jira đã gọi (mỗi lần cũng in một dòng `WORKLOG_READ` riêng như mục 090), `ms` = cả lần làm mới, `days` = số ngày của cửa sổ (chỉ khi `ok`), `result=empty` = cửa sổ rỗng (vừa kết nối hôm nay, không gọi Jira). Không ghi số ngày thiếu. Một lần làm mới bị bỏ giữa chừng (người dùng thay PAT đúng lúc đó) không in dòng nào. Tìm nhanh: `Select-String -Path logs\app.log -Pattern 'REMINDER_COUNT'`. Để tách lần đọc của badge với lần đọc của trang trong `WORKLOG_READ`: lần đọc của badge là tối đa `reads` dòng `WORKLOG_READ` cùng `by=` in ngay trước `REMINDER_COUNT` đó (thường `days=` là phần tháng trước rồi phần tháng này); nếu người đó mở trang ngày/lịch đúng lúc thì các dòng có thể xen nhau.
- **Cần kiểm chứng sau deploy** (spec `docs/features/092-worklog-short-day-reminders/spec.md`, câu hỏi 15): với ít nhất hai người (một người log nhiều ticket, một người log trên ticket chung), ghi vào Workflow log của spec chỉ `result`, `reads`, `ms`, `days` của `REMINDER_COUNT` và số dòng `WORKLOG_READ` mỗi giờ, cùng badge khớp/lệch tổng ngày thiếu của lịch hai tháng. `too_many_issues` hay `ms` > ~20 000 thường xuyên → báo để replan.

## Worklog Assistant: soạn nháp bằng chat (095, ADR-0046)

- **Người dùng thấy gì:** trang **Soạn log bằng chat** (`/worklog-assistant/chat`, mở từ link "Soạn bằng chat" trên trang Worklog theo ngày): kể việc đã làm → AI (bằng **key AI cá nhân** của chính người đó, mục "Key AI cá nhân (073)") soạn dòng nháp theo bộ rule đang dùng (114: chưa có key cá nhân thì bằng key chung của app, mục "Key AI cá nhân (073)"); bảng ngày bên cạnh cho sửa tay và lưu. Lượt chat không ghi Jira; log lên Jira qua hộp xác nhận (mục "Worklog Assistant: log hàng loạt lên Jira (096)").
- **Điều kiện:** admin đã đặt base URL LiteLLM (mục "Kho bí mật AI"); người dùng đã lưu key cá nhân ở `/account/ai-key`, hoặc (114) chưa lưu key cá nhân và key của app "Đã lưu" (key chung). Thiếu một trong hai → Notice trên trang (thiếu key có nút tới trang Key AI; thiếu base URL thì "liên hệ admin"), không gọi AI. Không cần kết nối Jira để chat; có kết nối thì mỗi lượt đọc worklog của ngày đang xem một lần (một dòng `[jira] WORKLOG_READ` như mục 090), đọc lỗi thì lượt vẫn chạy và tổng chỉ gồm nháp.
- **Giới hạn:** tin 2000 ký tự; mỗi lượt gọi AI một lần, hạn **60 giây**, không retry; một lượt một lúc mỗi người; mỗi ngày tối đa 30 dòng nháp; không ghi nháp cho ngày tương lai (giờ VN của server).
- **Dữ liệu trong `app.db`** (migration `0025-worklog-draft-chat.sql`): `worklog_draft_day`, `worklog_draft_entry` (nháp theo người và ngày, gồm nguồn gốc AI của dòng: lời kể gốc, bản AI đề xuất, bộ rule và phiên bản, model; không tự xoá), `worklog_chat_thread`, `worklog_chat_message` (tin chat, **tự xoá sau 7 ngày** ở lần mở chat hay gửi tin kế tiếp, không tiến trình nền). Lời kể và mô tả là dữ liệu công ty nằm rõ trong `app.db` và đi qua LiteLLM tới nhà cung cấp model (vision mục 5); sao lưu `app.db` (deploy) mang theo chúng. Gỡ liên kết Jira, xoá key AI không xoá nháp hay tin chat.
- **Đọc dòng `[worklog-ai]`** (mục "Dòng trạng thái trong log"): `failed=timeout` hay `ms` > ~30 000 thường xuyên → gateway/model chậm, báo để cân nhắc model khác; `failed=key_rejected` / `access_denied` (luôn `key=user`) → người đó cần kiểm key ở trang Key AI; `failed=failed … key=app` lặp lại → key chung bị LiteLLM từ chối hoặc hết budget/giới hạn, admin kiểm key của app; `failed=bad_output` lặp lại → AI trả sai schema, ghi lại và báo; `failed=draft_changed` → nháp bị sửa ở tab khác trong lúc AI chạy (người dùng gửi lại).
- **Đọc dòng `[worklog-ai] REVIEW`** (098): `failed=timeout` hay `ms` > ~60 000 thường xuyên → model chậm với instruction dài (hạn 90 giây); `failed=bad_output` lặp lại → AI trả sai schema hoặc bản viết lại quá 4000 ký tự; `failed=key_*` → người đó cần kiểm key ở trang Key AI. Xem lại không bao giờ ghi bộ rule (chỉ "Lưu" tạo phiên bản).
- **Cần kiểm chứng sau deploy:** một lượt thật bằng key cá nhân trên máy Windows theo `docs/spikes/diagnose.md` (mục "Kiểm soạn nháp bằng chat (095)"), ghi `kind`, `ops`, `ms` của dòng `[worklog-ai]` vào Workflow log của spec `docs/features/095-chat-draft-by-day/spec.md`.
- **Hỏi đáp trong chat (101):** cùng ô chat, người dùng hỏi "hôm qua mình log gì", "tuần này thiếu ngày nào", "dự án X log vào ticket nào". Vẫn một lần gọi AI mỗi lượt (AI chỉ phân loại và rút khoảng ngày / ticket / dự án); mọi chữ và số do code dựng từ Jira, ngày nghỉ và bộ rule của **chính người hỏi**; hỏi về người khác bị từ chối. Câu hỏi worklog hay ngày thiếu đọc Jira đúng một lần (một dòng `[jira] WORKLOG_READ`, khoảng ≤ 31 ngày); câu về bộ rule, lỗi tham số (khoảng sai, quá 31 ngày, ticket sai, không thấy dự án) không đọc Jira. Chưa kết nối Jira hay đọc lỗi → câu trả lời nêu lý do kèm link, lượt vẫn lưu. Không ghi nháp, không ghi Jira. Bảng trong câu trả lời tối đa 50 dòng (tổng vẫn tính đủ). Đọc `status=` của dòng `[worklog-ai] … kind=question`: `jira_unavailable` lặp lại → xem dòng `[jira]` cùng lúc; `unsupported` / `other_person` nhiều → người dùng hỏi ngoài năm loại, ghi lại để cân nhắc story sau.

## Worklog Assistant: log hàng loạt lên Jira (096, ADR-0044 "Bổ sung 096")

- **Người dùng thấy gì:** trên trang **Soạn log bằng chat**, nút **"Log ngày này lên Jira"** của bảng ngày, hoặc gõ "Log đi" trong chat (mọi ngày có nháp trong 31 ngày tới hôm nay), mở **hộp xác nhận**: số dòng, giờ theo ngày, ticket kèm tiêu đề đọc từ Jira, dòng bị chặn và lý do. Xác nhận thì app ghi từng dòng lên Jira bằng **PAT của chính người đó**, rồi hiện kết quả từng dòng (Đã log + link, Lỗi + câu của Jira, Không rõ, Chưa log). Dòng đã log rời nháp; dòng còn lại ở nguyên.
- **Điều kiện:** địa chỉ Jira đã đặt và người dùng đã kết nối PAT (089). Không cần key AI.
- **Giới hạn:** mở hộp đọc tối đa **30** ticket khác nhau (tuần tự, 10 giây mỗi lần, tổng 30 giây); mỗi lô tối đa **30** dòng; mỗi lần ghi 10 giây, cả lô **120 giây**; mỗi người một lô một lúc (trong lúc đó lưu nháp và lượt chat có thay đổi nháp bị từ chối `batch_in_progress`). Trước lần ghi đầu app gọi `myself` một lần và so với liên kết định danh (tài khoản khác → PAT "cần nhập lại", không ghi gì). Không retry: lỗi mạng sau khi đã gửi (`timeout`, mất kết nối, thân lạ, 5xx, redirect) là **Không rõ** và dừng lô, vì Jira có thể đã tạo worklog; người dùng kiểm trên Jira trước khi log lại dòng đó. Đóng trình duyệt giữa chừng không huỷ lô (chạy tới cùng trong hạn 120 giây).
- **Jira nhận gì:** `POST /rest/api/2/issue/<KEY>/worklog` với đúng `comment` (description), `started` (09:00 giờ VN cộng dồn theo ngày, offset `+0700`), `timeSpentSeconds`; không bao giờ `author`, không query param (Remaining Estimate giảm như nút Log work mặc định, cần kiểm). Watcher của ticket có thể nhận email mỗi worklog (Jira Server không cho tắt qua REST).
- **Dữ liệu trong `app.db`** (migration `0026-worklog-log-batch.sql`): `worklog_log_batch` (mỗi lô: chỉ số đếm và mã dừng, số đo G2/G3) và `worklog_logged_entry` (mỗi worklog tool đã tạo: ngày, ticket, worklog id Jira, `started`, thời lượng, comment, tham chiếu, nguồn ticket, bộ rule và phiên bản lúc log, nguồn gốc AI của dòng, cảnh báo kiểm). Riêng tư, không route nào đọc, không tự xoá; gỡ liên kết hay xoá tài khoản không xoá. Comment là dữ liệu công ty nằm rõ trong `app.db` (như nháp 095).
- **Dòng log mới** (mục "Dòng trạng thái trong log"): `[jira] ISSUE_CHECK by=<id> tickets=<n> result=<ok|unauthorized|redirect|http|not_jira|unreachable> ms=<n>` mỗi lần mở hộp có đọc ít nhất một ticket (ticket 404/403 chỉ chặn dòng, vẫn `ok`; lỗi khác dừng đọc ở ticket đó); `[jira] WORKLOG_WRITE by=<id> result=<created|rejected|forbidden|not_found|unauthorized|redirect|http|not_jira|unreachable>[ status=<n>][ reason=<timeout|dns|refused|tls|network>] ms=<n>` mỗi lần ghi; `[worklog] LOG_BATCH user=<id> lines=<n> logged=<n> failed=<n> uncertain=<n> skipped=<n> stopped=<mã|-> verify=<n> aiLines=<n> keptTicket=<n> g2s=<n|-> ms=<n>` mỗi lô đã tới bước ghi (lô bị từ chối trước đó, vd. `draft_changed`, `lines_blocked`, `identity_check_failed`, không có dòng). Không ngày, ticket, comment, câu lỗi Jira, worklog id, token hay host. Tìm nhanh: `Select-String -Path logs\app.log -Pattern 'LOG_BATCH|WORKLOG_WRITE|ISSUE_CHECK'`.
- **Đọc dòng:** `verify=` > 0 → có worklog lệch ngày VN hoặc tác giả so với dự kiến (người dùng thấy "Kiểm tra lại trên Jira"), kiểm múi giờ hồ sơ Jira và báo lại; `uncertain=` > 0 hay `stopped=unreachable` → Jira chậm/không tới được, đối chiếu worklog trên Jira; `WORKLOG_WRITE result=rejected status=400` hay `forbidden` → ticket đóng, kỳ khoá hoặc không có quyền log (ghi lại mã); `stopped=deadline` thường xuyên hay `ms` của `WORKLOG_WRITE` > ~5 000 → báo để replan.
- **Cần kiểm chứng sau deploy** (spec `docs/features/096-log-batch/spec.md`, mục "Cần kiểm chứng trên Jira thật", K1–K11): log **một ngày nhỏ một dòng** trước theo `docs/spikes/diagnose.md` (mục "Kiểm log hàng loạt lên Jira (096)"), ghi mã/số vào Workflow log của spec.
- **Cảnh báo log trùng (097):** mở hộp xác nhận đọc thêm worklog đã có của chính người dùng (một `listWorklogs` trên khoảng ngày của các dòng nháp có ticket, sau khi đọc ticket xong) và đánh dấu dòng "Có thể trùng worklog đã có" khi cùng ticket + cùng ngày VN và giờ lệch ≤ 15 phút, hoặc cùng description (chuẩn hoá) với worklog do tool đã log (so với comment trong `worklog_logged_entry`, comment không ra trình duyệt). Chỉ cảnh báo: nút log và `POST /log-batch` không đổi. Mở hộp vì thế chậm hơn, tối đa khoảng **1 phút** (30 giây đọc ticket + 30 giây đọc worklog); mỗi lần mở có thêm một dòng `[jira] WORKLOG_READ` (mục 090), không có dòng log mới. Đọc worklog lỗi → hộp hiện "Không kiểm được log trùng lúc này…" và vẫn log được (đọc `result=` của dòng `WORKLOG_READ` cùng lúc); Jira trả 401 → hộp báo cần nhập lại token như các lần đọc khác (`PAT_NEEDS_REENTRY … cause=jira_rejected`). Không migration.
- **Kiểm ticket bộ rule (093b):** sau mỗi lần lưu bộ rule có thay đổi, trang bộ rule gọi `GET /api/worklog-assistant/rule-sets/:id/ticket-check?version=` (chỉ đọc): app đọc thử từng ticket log của phiên bản vừa lưu (`GET issue`, tuần tự, tối đa **50** khoá khác nhau, 10 giây mỗi lần, tổng 30 giây, không retry, không theo chuyển hướng) bằng kết nối Jira của chính người dùng. Không lưu kết quả, không chặn lưu. 401 → kết nối thành "cần nhập lại" như 096; 403 chỉ là trạng thái của ticket đó. Dòng `[jira] RULE_TICKET_CHECK …` (mục "Dòng trạng thái trong log"). Khi dùng thật: thử một mã ticket của dự án mình không có quyền xem, kỳ vọng "Không tìm thấy trên Jira hoặc bạn không có quyền xem" (spec `docs/features/093b-rule-ticket-check/spec.md`, mục "Cần kiểm chứng").

## Worklog Assistant: Jira Cloud (102, ADR-0047)

- **Khi nào:** Jira của công ty là Jira Cloud (`https://<site>.atlassian.net`). Hướng dẫn từng bước cho admin và người dùng: `docs/product/tools/worklog-assistant/README.md`, mục "Jira Cloud (102)".
- **Đặt loại:** admin mở **Cài đặt Jira**, nhập địa chỉ, bấm **Kiểm tra** (vẫn một `GET /rest/api/2/serverInfo`; Cloud → "Kết nối được Jira Cloud", ô **Loại Jira** chọn sẵn Jira Cloud; máy chủ đòi đăng nhập → tự chọn) rồi **Lưu địa chỉ**. Log: `[jira] URL_SET …` và `[jira] FLAVOR_SET by=<id> flavor=cloud` (chỉ khi loại đổi). Cài đặt lưu ở `SettingStore` khoá `worklog.jiraFlavor` (vắng = Server/DC).
- **Đổi loại = mọi người nhập lại:** thông tin đăng nhập của loại cũ không bao giờ được mở hay gửi tới loại mới; người dùng thấy "Loại Jira đã đổi" và nhập thông tin cho loại mới. Lần lưu đầu với loại mới thay liên kết định danh cũ (`PAT_SAVED … link=relinked flavor=cloud`), không cần admin gỡ liên kết. Báo trước cho mọi người trước khi đổi.
- **Người dùng kết nối:** email tài khoản Atlassian + API token (trang API tokens của tài khoản Atlassian). App gọi `GET /rest/api/3/myself` một lần (HTTP Basic, không theo chuyển hướng, tối đa 10 giây) rồi mới lưu. Email + API token niêm phong chung một gói bằng khoá chủ chung (`<dataDir>\secrets\ai-master.key`), email không bao giờ trả về trình duyệt. Log: `[jira] PAT_SAVED by=<id> link=<created|kept|relinked> flavor=cloud` / `PAT_SAVE_REFUSED … flavor=cloud`.
- **Dữ liệu trong `app.db`** (migration `0027-worklog-jira-flavor.sql`): cột `flavor` (`server` | `cloud`) ở `worklog_jira_pat` và `worklog_jira_link`; hàng cũ là `server`.
- **Chẩn đoán trên máy công ty:** `pnpm -s jira-cloud-check` (hoặc `node scripts/jira-cloud-check/index.mjs`, Node ≥ 18, không cần `pnpm install`), cấu hình chỉ bằng biến môi trường `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN`. Chỉ đọc (GET và `POST /rest/api/3/search/jql`), tuần tự, không retry, không ghi gì; đầu ra không có địa chỉ, email, token, `accountId`, khoá ticket nên dán được vào thread. Thiếu/sai biến → mã thoát 2, không gọi Jira. Xong thì xoá `JIRA_API_TOKEN` khỏi phiên terminal.
- **Cần kiểm chứng sau deploy** (spec `docs/features/102-jira-cloud/spec.md`, mục "Cần kiểm chứng trên Jira Cloud thật", K1–K7): chạy script (K1, K2, K4, K5, K6), rồi log **một ngày nhỏ một dòng** có xuống dòng trong description (K3, comment ADF và giờ bắt đầu 09:00 VN). `[jira] WORKLOG_READ … result=http status=429` lặp lại → Jira Cloud giới hạn tốc độ (K7), thử lại sau, báo lại số lần.

## Xử lý sự cố

Dòng `[service] FAIL …` không chứa đường dẫn hay `GH_HOST`; nếu cần, lệnh in thêm dòng riêng `[service] dir=…` / `[service] log=…`.

### Lệnh `install`

| Dòng | Nguyên nhân | Cách sửa |
|---|---|---|
| `FAIL install unsupported_platform` | Không phải Windows hay macOS | Chạy trên Windows, hoặc macOS (`docs/operations/macos.md`) |
| `FAIL install not_via_pnpm` | Không chạy qua pnpm | Dùng `pnpm -s service install` |
| `FAIL install gh_host_unset` | Phiên không có `GH_HOST` và `config.json` không có khoá `ghHost` | Thêm `"ghHost": "<host>"` vào `<dataDir>\config.json` (hoặc `$env:GH_HOST = "<host>"`) rồi cài lại |
| `FAIL install config_missing` | Chưa có `<dataDir>\config.json` | Tạo file (tối thiểu `{}`) |
| `FAIL install config_invalid field=<f>` | `config.json` sai tại khoá `<f>` (`APP_DATA_DIR` = đường dẫn dữ liệu không hợp lệ) | Sửa khoá đó (xem `docs/spikes/diagnose.md`) |
| `FAIL install install_dir_invalid reason=<r>` | `relative` (không tuyệt đối), `unc` (đường dẫn mạng), `inside_source` / `contains_source` (lồng với thư mục nguồn) | Chọn `--dir` khác, ví dụ `C:\tools\bridge-tools` |
| `FAIL install port_invalid` | `--port` ngoài 1024–65535 hoặc không phải số | Sửa `--port` |
| `FAIL install commit_invalid` | `--commit` không phải 7–40 ký tự hex | Sửa hoặc bỏ cờ |
| `FAIL install already_installed` | Task `Bridge Tools` đã tồn tại | `bridge-tools.cmd uninstall` rồi cài lại (cập nhật bản: dùng `deploy`) |
| `FAIL install app_running port=<n>` | Đã có app chạy trên cổng (vd `pnpm start`) | Tắt app đó rồi cài lại |
| `FAIL install port_in_use port=<n>` | Chương trình khác chiếm cổng | Đổi `--port` hoặc tắt chương trình đó |
| `FAIL install step=copy` / `write_files` | Không chép/ghi được file (ổ đầy, thiếu quyền, file bị khoá) | Sửa lỗi ổ đĩa/quyền; thư mục release dở dang đã được dọn (nếu không, lệnh in `dir=` để xoá tay) |
| `FAIL install step=pnpm_install` / `pnpm_build exit=<n>` | `pnpm install --frozen-lockfile` hoặc `pnpm build` trong bản cài lỗi (mạng, registry, proxy) | Mở `<thư mục cài>\logs\install.log` (lệnh in `log=`; file nằm ngoài release nên còn sau khi dọn); chạy lại; thử `pnpm install` trong thư mục nguồn |
| `FAIL install step=register_task code=<mã>` | Task Scheduler từ chối tạo task (`access_denied` hoặc mã HRESULT: chính sách công ty chặn) | Báo quản trị viên; các file đã ghi được giữ, cài lại sau khi được cấp quyền |
| `FAIL install step=run_task code=<mã>` | Đăng ký được nhưng không chạy được task | Xem `code=`; thử `bridge-tools.cmd start`; task vẫn được đăng ký |
| `FAIL install step=start_timeout` | App không trả lời trong 60 giây | Mở `service.log` (lệnh in `log=`); task vẫn được đăng ký, dùng `status`/`stop`/`uninstall` |
| `WARN claude_config_missing` | Thiếu `config/*.local.json` trong thư mục nguồn | Tạo `config/claude-cli.local.json` rồi cài lại (sau `uninstall`), hoặc chép file vào `releases\<id>\config\` rồi `restart` |

### Lệnh vận hành

| Dòng | Nguyên nhân | Cách sửa |
|---|---|---|
| `FAIL start\|stop not_installed` | Chưa cài, hoặc `service.json`/task không có | `pnpm -s service install` |
| `FAIL start task_disabled` | Task bị tắt trong Task Scheduler | Bật lại task "Bridge Tools" trong Task Scheduler |
| `FAIL start running_outside_task port=<n>` | Có app khác (thường là `pnpm start`) đang chạy trên cổng | Tắt app đó rồi `start` |
| `FAIL start port_in_use port=<n>` | Chương trình khác chiếm cổng | Tắt chương trình đó hoặc cài lại với `--port` khác |
| `FAIL start run_task code=<mã>` | Task Scheduler từ chối chạy task | Xem `code=`; báo quản trị viên nếu `access_denied` |
| `FAIL start start_timeout` | App không trả lời trong 60 giây | `service.log` (dòng `log=`), xem bảng `last_result` bên dưới |
| `FAIL stop stop_timeout port=<n>` | Sau 15 giây cổng vẫn có app | Thử lại `stop`; xem Task Manager tìm `node.exe` còn sót |
| `FAIL uninstall unregister_failed code=<mã>` | Không gỡ được task | Xem `code=`; gỡ tay trong Task Scheduler |
| `WARN stop_timeout` (trong `uninstall`) | Không dừng được app nhưng task vẫn được gỡ | Tắt `node.exe` còn sót bằng Task Manager |
| `FAIL <lệnh> task_scheduler code=powershell_not_found` | Không tìm thấy `powershell.exe` | Kiểm biến `SystemRoot`/PATH |
| `FAIL <lệnh> task_scheduler code=<mã>` / `unexpected` | Lỗi Task Scheduler/lỗi lạ | Chạy lại; báo kèm `code=` |
| `FAIL install run_from_source` | Chạy `bridge-tools.cmd install` từ thư mục cài | Cài từ thư mục nguồn bằng `pnpm -s service install` |
| `FAIL usage` | Thiếu lệnh, lệnh lạ hoặc cờ lạ | Đọc phần "Cách dùng" in ngay phía trên |
| `FAIL current_missing` / `release_missing` (từ `bridge-tools.cmd`) | Thư mục cài thiếu `current.txt` hoặc bản hiện hành | Cài lại |

### `[launcher] FAIL …` trong `service.log` (launcher thoát mã 3)

| Mã | Nguyên nhân | Cách sửa |
|---|---|---|
| `service_config` | `service.json` thiếu hoặc hỏng | Gỡ rồi cài lại |
| `current_missing` / `release_invalid` | `current.txt` thiếu hoặc id không đúng dạng `YYYYMMDD-HHmmss` | Gỡ rồi cài lại |
| `release_missing` | Thư mục `releases\<id>` không còn | Gỡ rồi cài lại (đừng xoá tay trong `releases`) |
| `build_missing` | Thiếu `apps\app\web\dist\index.html` hoặc `main.ts` trong bản cài | Gỡ rồi cài lại |

Lỗi của app (`[startup] FAIL gh_host_unset`, `gh_host_changed`, `config_invalid field=…`, `already_running`, `[storage] FAIL …`) cũng nằm trong `service.log`.

### `last_result` trong `status`

| Giá trị | Nghĩa | Cách sửa |
|---|---|---|
| `0x0:đã chạy xong` | App đã thoát bình thường | `start` nếu cần |
| `0x1:app thoát mã 1` | `already_running`, `port_in_use`, lỗi lưu trữ hoặc crash | `service.log` |
| `0x2:lỗi cấu hình` | `[startup] FAIL gh_host_unset / gh_host_changed / config_missing / config_invalid …` | Sửa theo dòng trong `service.log`, rồi `restart` (máy chủ GitHub: xem "GH_HOST sai / đổi host" bên dưới) |
| `0x3:launcher không chạy được release` | Xem bảng `[launcher] FAIL` | như trên |
| `0x41301:vẫn đang chạy` | Task đang chạy | Bình thường khi app đang chạy |
| `0x41303:chưa chạy lần nào` | Task chưa được khởi động | `start`, hoặc đăng xuất rồi đăng nhập lại |
| `0x41306:bị dừng giữa chừng` | Task bị dừng (vd `stop`) | Bình thường sau `stop` |
| `0x4` | Task chạy nhưng `node.exe` đã bị xoá/di chuyển (Node được gỡ hoặc nâng cấp sang thư mục khác) | Cài lại Node rồi `uninstall` và cài lại từ thư mục nguồn |
| `0x80070002` / `0x8007010b` | Không tìm thấy `powershell.exe`/script, hoặc thư mục làm việc không hợp lệ (đã xoá/di chuyển thư mục cài) | Gỡ rồi cài lại |
| `0x80070005` / `0x80070569` | Bị từ chối quyền / user không được phép logon cho task (chính sách) | Báo quản trị viên |

### Tình huống khác

- **Cửa sổ chớp lúc đăng nhập:** action chạy PowerShell `-WindowStyle Hidden`, có thể chớp rất ngắn. Nếu khó chịu, báo lại để đổi action (story riêng).
- **GH_HOST sai / đổi host:** sửa ở nơi đang đặt rồi `restart`: `env.GH_HOST` trong `<installRoot>\service.json` nếu có (nó thắng), không thì khoá `ghHost` trong `<dataDir>\config.json`.
- **`[startup] FAIL gh_host_changed`:** DB còn project đang theo dõi hoặc còn issue của máy chủ khác (board bỏ khỏi `config.json` vẫn giữ issue; board gỡ trên trang quản trị thì không); app không đổi project và issue. Đặt lại máy chủ cũ; nếu máy chủ chỉ đổi tên thì thêm `"ghHostRenamedFrom": "<tên cũ>"` vào `config.json` (xoá được sau lần khởi động thành công). **Gõ nhầm tên ở lần chạy đầu** (app đã ghi nhận tên sai): sửa `ghHost` cho đúng rồi điền tên đã gõ nhầm vào `ghHostRenamedFrom`. Muốn sang hẳn máy chủ khác thì dùng `dataDir` mới (`APP_DATA_DIR`).
- **Toast không hiện / không dịch:** xem `/status` (khối `gh`, Claude CLI) và mục "Kiểm chạy nền" trong `docs/spikes/diagnose.md`.
- **Xoá được thư mục cài không:** được, sau `uninstall`. Nếu Windows báo file đang bị dùng thì còn `node.exe` của app: chạy lại `stop`.

## Cập nhật lần đầu từ bản 020a

`bridge-tools.cmd` chạy CLI của **bản đang cài**; bản cài bằng 020a riêng chưa có lệnh `deploy` (in `[service] FAIL usage`). Chỉ lần chuyển lên bản có `deploy` đi đường cài lại (dữ liệu ở `dataDir` không bị đụng):

```powershell
C:\tools\bridge-tools\bridge-tools.cmd uninstall
# giải nén zip mới, cd vào thư mục đó
pnpm install
# cần "ghHost" trong config.json, hoặc $env:GH_HOST = "<host>"
pnpm -s service install
```

Cài xong có lối tắt `Deploy Bridge Tools.cmd` trên Desktop; từ lần sau chỉ cần `deploy`. Nếu bản đang cài đã có `deploy` mà logic deploy của nó có lỗi, đường vòng là chạy deploy bằng code mới từ thư mục giải nén: `pnpm -s service deploy <zip>` (dùng thư mục cài mặc định `C:\tools\bridge-tools`) hoặc cài lại như trên. `bridge-tools.cmd` không bao giờ được `deploy` ghi lại (cmd.exe đọc file đang chạy theo vị trí byte); đổi mẫu `bridge-tools.cmd` = cài lại.

## Deploy: cập nhật bản mới

1. Tải zip bản mới từ GitHub (nút Code > Download ZIP) bằng trình duyệt; zip vào thư mục Downloads (tên `brigde-tools*.zip`, vd `brigde-tools-main (1).zip`). Đợi tải xong hẳn (file đang tải có đuôi `.crdownload`/`.part` nên không bị chọn nhầm).
2. Bấm đúp **`Deploy Bridge Tools.cmd`** trên Desktop, hoặc chạy:

   ```powershell
   C:\tools\bridge-tools\bridge-tools.cmd deploy [<đường dẫn zip>] [--yes]
   ```

   **Đường dẫn zip phải đầy đủ** (vd `C:\Users\<bạn>\Downloads\brigde-tools-main.zip`, hoặc kéo-thả file zip vào cửa sổ lệnh để điền sẵn): `bridge-tools.cmd` chạy CLI ở thư mục của bản đang chạy nên đường dẫn tương đối bị hiểu sai; đường dẫn tương đối bị từ chối bằng `FAIL zip_path_not_absolute`. Không có đường dẫn: lấy zip `brigde-tools*.zip` mới nhất (theo giờ sửa file) trong Downloads (thư mục Downloads lấy từ Windows, kể cả khi bị chuyển hướng). `--yes`: không hỏi xác nhận. Từ thư mục nguồn chạy được `pnpm -s service deploy [zip] [--yes]` (cùng code).
3. Lệnh in tên file zip, giờ tải, kích thước, commit, bản đang chạy rồi hỏi `Deploy file này? (y/N)`. Chỉ `y`/`yes` mới tiếp tục; trả lời khác (hoặc đóng cửa sổ) in `[deploy] CANCEL` và không ghi gì.
4. Các bước (mỗi bước in `[deploy] STEP <tên>` ngay trước khi làm):
   - **Dựng** khi bản cũ **vẫn chạy**: `extract`, `copy_config` (chép `config\*.local.json` từ bản đang chạy), `write_files`, `pnpm_install`, `pnpm_build` (vài phút; app vẫn dùng được). Lỗi ở đây: bản mới bị xoá, bản cũ không bị đụng.
   - **Đổi bản**: `stop` (app dừng) → `backup` (sao lưu `app.db` vào `<dataDir>\backups\app-<YYYYMMDD-HHmmss>.db`) → `switch` (ghi `deploy.json`, `current.txt`, `launcher.mjs`) → `start` → `health_check` (app trả lời và `/api/status` báo đúng phiên bản mới). App chỉ dừng trong khoảng `stop` tới `start`: vài giây tới vài chục giây tuỳ cỡ DB.
   - **Tự rollback** nếu từ `switch` trở đi bản mới không lên: dừng, khôi phục bản sao DB, trỏ lại bản cũ, chạy lại, xoá bản mới (`revert_stop`, `revert_restore`, `revert_switch`, `revert_start`, `revert_health_check`). Kết thúc `[deploy] FAIL step=<bước> … rollback=ok`.
   - Lỗi ở `stop`/`backup` (trước khi đổi gì, kể cả lỗi bất ngờ như không giữ được khoá hay không đọc được DB, báo `reason=unexpected`) và lỗi ghi `deploy.json` ở `switch`: chạy lại bản cũ, DB không đổi, `rollback=ok|failed`.
5. Thành công in `[deploy] OK release=<id mới> previous=<id cũ>` rồi `[deploy] backup=<đường dẫn bản sao>`; `/status` hiện phiên bản mới. Lệnh cũng dọn bản cũ và ghi lại lối tắt Desktop.
   Tab trình duyệt đang mở app từ trước deploy (kể cả trang đăng nhập) hiện thẻ "Có bản mới của Bridge Tools." kèm nút **Tải lại** ở góc dưới-trái (129, ADR-0059 mục 19–21): app không tự tải lại, người dùng bấm lúc tiện; sau `rollback` về đúng bản của tab thì thẻ tự ẩn. Tab đó bấm sang tool chưa từng mở thì có thể thấy "Không tải được trang" (199), sau `deploy` hay `rollback` đều vậy: không phải deploy hỏng, bấm **Tải lại** là vào đúng trang.

**Đừng đóng cửa sổ hay Ctrl+C khi đang deploy.** Lỡ đóng: chạy `bridge-tools.cmd status`, rồi `start` (app đang nằm im) hoặc `rollback`; nếu trạng thái lạ, xem "Quay lại bằng tay". Không chạy `start`/`stop` song song với deploy. Hai deploy cùng lúc: cửa sổ sau in `FAIL deploy_in_progress`.

Giới hạn: lệnh không nhận zip **cũ hơn hoặc bằng** bản đang chạy (so giờ tải file với giờ tải zip của bản đang chạy) và không có `--force`; muốn về bản cũ dùng `rollback`. Tải zip A rồi zip B, rồi mới deploy A: B bị coi là cũ, tải lại B.

Từ máy không có `npm_execpath` (bấm lối tắt, `bridge-tools.cmd`), lệnh gọi `cmd /c pnpm …`: cần `pnpm` có trong PATH của phiên đăng nhập (corepack hoặc pnpm toàn cục), không thì `FAIL step=pnpm_install exit=9009`.

## Rollback

```powershell
C:\tools\bridge-tools\bridge-tools.cmd rollback [--yes]
```

Về **bản trước một bước** (bản trước deploy gần nhất). Chỉ dùng được khi bản mới chạy được nhưng có lỗi, và ngay sau một deploy (có `deploy.json` trỏ đúng bản đang chạy); chạy lần nữa in `FAIL no_previous`. Lệnh in kế hoạch rồi hỏi `Rollback về bản <id>? (y/N)`:

- `[rollback] INFO from=<mới> to=<cũ> db=keep`: bản mới không thêm migration, bản cũ mở được DB hiện tại: **giữ DB, không mất gì**.
- `[rollback] INFO … db=restore backup_at=<giờ>` kèm `[rollback] WARN data_loss`: bản mới đã thêm migration nên bản cũ không mở được DB hiện tại (`schema_too_new`); phải khôi phục bản sao lúc deploy. **Mọi thứ ghi sau giờ sao lưu mất**: sticky và việc của Todo (gõ tay, không tạo lại được), cấu hình, token và memo của Slack Catchup (tạo lại memo tốn token AI), bản dịch (tốn quota Claude để dịch lại), trạng thái đã đọc, project thêm từ UI, theo dõi lại/huỷ theo dõi, sổ worklog đã log (dòng đã lên Jira **hiện lại như nháp chưa log**: xem Jira trước khi log lại); mốc theo dõi lùi lại nên issue thay đổi sau giờ đó có thể được **dịch lại và báo toast lần hai**. DB hiện tại được sao lưu trước khi khôi phục ("bản sao an toàn", dòng `[rollback] backup=<đường dẫn>` sau `OK`). **Cần lấy lại dữ liệu thì chép file đó ra chỗ khác ngay** (nó bị dọn sau ba lần deploy) rồi làm theo mục "Khôi phục từ bản sao", phần B (vài việc Todo) hoặc C (nhiều). Bản sao định kỳ không thay được bước này: bản lấy sau deploy mang schema mới, bản cũ không mở được.

Rollback về bản trước 181 thì app không kiểm máy chủ và không đọc `ghHost` (chỉ `GH_HOST`). Đừng đổi `GH_HOST` sang máy chủ khác lúc đó: dữ liệu hai máy chủ sẽ trộn mà không có cảnh báo. Deploy lại bản mới, app vẫn so với máy chủ đã ghi nhận trước khi rollback: báo `gh_host_changed` thì làm theo "Tình huống khác".

Các bước: `stop`, (nếu `db=restore`: `backup`, `restore`), `switch`, `start`, `health_check`; thành công in `[rollback] OK release=<cũ> from=<mới> db=<kept|restored>`. Lỗi: quay lại bản đang chạy trước rollback (`revert=ok`, giữ `deploy.json`) hoặc `revert=failed at=<bước>` (làm tiếp theo mục dưới). Thư mục của bản mới không bị xoá (dọn ở lần deploy sau).

## Quay lại bằng tay

Dùng khi lệnh in `rollback=failed` / `revert=failed`, hoặc `bridge-tools.cmd` không chạy được (vd bản mới hỏng CLI):

1. Dừng app: `bridge-tools.cmd stop` (hoặc Task Scheduler: End task "Bridge Tools"; Task Manager: tắt `node.exe` của app).
2. Mở `<installRoot>\releases`, chọn id bản muốn chạy (tên `YYYYMMDD-HHmmss`, thư mục có `apps\app\web\dist\index.html`). Sửa `<installRoot>\current.txt` thành id đó (một dòng, không thêm chữ khác) và chép `releases\<id>\scripts\service\launcher.mjs` đè `<installRoot>\launcher.mjs`. Xoá `<installRoot>\deploy.json`.
3. Nếu cần khôi phục DB (bản đích báo `schema_too_new` trong `logs\service.log`): chép riêng thư mục `backups`, rồi làm bước 3 và 4 ở phần A của mục "Khôi phục từ bản sao" (chuyển ba file `app.db*` hiện có sang chỗ khác, **đừng xoá**: việc gõ sau giờ sao lưu chỉ còn ở đó), chọn bản `<dataDir>\backups\app-<…>.db` lấy lúc deploy. Bản sao DB chỉ nên chép khi app đã dừng. Chép xong thì làm bước 5 ở đó (tắt tự log) rồi mới chạy lại.
4. Chạy lại: `bridge-tools.cmd start` (hoặc Task Scheduler Run), kiểm `status` và `/status`.

Không còn cách nào: gỡ (`uninstall`) và cài lại từ zip (mục "Cài lần đầu"); `dataDir` giữ nguyên.

## Sao lưu định kỳ (156)

App tự sao lưu `app.db` **khi đang chạy**, không phải làm gì (thiết kế: `docs/architecture/adr/0062-periodic-db-backup.md`).

- **Khi nào:** kiểm lần đầu 2 phút sau khi app chạy, rồi mỗi giờ; mỗi ngày UTC một bản (sang ngày mới lúc 07:00 giờ VN). Máy tắt nhiều ngày thì khi chạy lại chỉ tạo một bản của hôm nay.
- **Ở đâu:** `<dataDir>\backups\auto-<YYYYMMDD-HHmmss>.db`, giờ trong tên là UTC (VN +7). File `auto-*.db.tmp` là bản đang ghi dở, lượt sau tự xoá.
- **Giữ bản:** 7 bản `auto-` mới nhất cộng bản mới nhất của mỗi tuần (thứ Hai đến Chủ nhật, UTC) trong 4 tuần gần nhất có bản; bản cũ nhất khoảng 2 đến 3 tuần khi app chạy mỗi ngày. Tính theo các file đang có, không theo tuổi.
- **File `auto-` mang ngày tương lai** (đồng hồ máy từng chạy sai) chiếm chỗ của bản thật khi dọn và làm sai dòng "Bản sao tốt gần nhất" ở `/status`: chuyển file đó ra chỗ khác.
- **Rollback về bản trước 156** thì sao lưu định kỳ ngừng mà không báo gì; các bản `auto-` cũ nằm lại tới khi deploy bản có 156.
- **Trong lúc sao lưu** app không trả lời request (thường dưới một giây, mỗi ngày một lần).
- **Khi lỗi:** app vẫn chạy, thử lại mỗi giờ; `/status` (admin) hiện một hộp lỗi và huy hiệu "Tình trạng" cộng một. Bình thường trang không nhắc gì tới sao lưu.

Tra mã lỗi của dòng `[backup]` trong `<dataDir>\logs\app.log`:

| Dòng | Nguyên nhân | Cách sửa |
|---|---|---|
| `[backup] FAIL reason=low_disk` | Ổ chứa dữ liệu còn trống ít hơn cỡ `app.db` + `app.db-wal` + 500 MiB | Xoá bớt file không cần trên ổ đó cho tới khi trống ít nhất 2 GB; không xoá gì trong `dataDir` |
| `[backup] FAIL reason=corrupt` | `app.db` hỏng (không qua `quick_check`) | **Chưa khởi động lại app hay máy, chưa deploy.** Chép `<dataDir>\backups` ra chỗ khác rồi làm mục "Khôi phục từ bản sao" |
| `[backup] FAIL reason=busy` | Chương trình khác đang khoá `app.db` (vd DB Browser) | Đóng chương trình đó |
| `[backup] FAIL reason=open_failed` | Không mở được `app.db` (thiếu quyền, lỗi đọc, file bị xoá) | Xem quyền trên `dataDir` và phần mềm chặn (antivirus) |
| `[backup] FAIL reason=write_failed` | Không ghi/đổi tên được bản sao (ổ đầy, thiếu quyền, antivirus chặn) | Xem ổ đĩa, quyền của `<dataDir>\backups`, phần mềm chặn |
| `[backup] FAIL reason=internal` | Lỗi không lường trước | Đợi lượt sau; còn lặp lại thì báo kèm dòng log |
| `[backup] WARN prune_failed` | Không xoá được bản thừa (file bị mở); lượt đó vẫn thành công | Vô hại; đóng chương trình đang mở file |

**Bản sao không cứu được:** hỏng ổ, mất máy, xoá cả `dataDir` (bản sao nằm cùng ổ, cùng thư mục với DB); mất khoá chủ `secrets\ai-master.key` (không nằm trong `app.db`, ADR-0040); dữ liệu gõ sau bản gần nhất (tối đa khoảng một ngày làm việc); dữ liệu bị ghi sai từ quá khoảng 3 tuần. Thỉnh thoảng chép `backups` sang nơi công ty cho phép, và chép riêng `ai-master.key`.

**Dữ liệu đã xoá còn trong bản sao.** Xoá trong Todo là xoá mềm nên chữ vẫn nằm trong chính `app.db`, và mọi bản sao lấy sau đó cũng có. Thứ bị xoá thật (vd board bị gỡ, memo của Slack Catchup) còn trong các bản `auto-` tới khoảng 3 tuần (lâu hơn nếu app tắt), và trong các bản `app-` tới khi deploy dọn. Muốn xoá hẳn phải xoá tay các bản sao. Bản sao chứa mọi thứ có trong `app.db`, gồm token link mời dạng rõ (ADR-0032): **không gửi cho người khác**.

## Khôi phục từ bản sao

Giờ trong tên file bản sao là UTC (VN +7). `auto-<…>.db` là bản định kỳ, `app-<…>.db` là bản lấy lúc deploy hoặc rollback.

### A. Khôi phục cả file (DB hỏng, mất DB)

Dữ liệu của **mọi người** lùi về giờ của bản sao.

`<dataDir>` là thư mục chứa `app.db`, tức thư mục cha của `backups` (đường dẫn đầy đủ của `backups` hiện ở hộp lỗi trên trang "Tình trạng"; mặc định `%LOCALAPPDATA%\gh-issue-translator`). Lệnh `bridge-tools.cmd` nằm ở thư mục cài, gõ trong PowerShell hoặc Command Prompt, vd `C:\tools\bridge-tools\bridge-tools.cmd stop`.

1. **Khi app còn mở, trước khi dừng:**
   - Chép cả thư mục `<dataDir>\backups` ra chỗ khác, mở ra xem đủ file. Đã chép theo lời app thì không cần chép lại.
   - Đừng ghi thêm vào app. Việc Todo ghi sau giờ của bản sao sẽ mất, nên chép tay những việc còn đọc được ra ngoài.
2. `bridge-tools.cmd stop`, chờ `bridge-tools.cmd status` báo `app=down`. App dặn "chưa khởi động lại" là vì phải chép `backups` trước; chép xong thì dừng được.
3. Chuyển `app.db`, `app.db-wal`, `app.db-shm` hiện có (cả ba, nếu có) sang một thư mục riêng, đừng xoá. **Để `app.db-wal` cũ cạnh file khôi phục sẽ làm DB hỏng.**
4. Chọn bản sao, chép vào `<dataDir>` và đổi tên thành `app.db`:
   - **DB hỏng:** bản mới nhất.
   - **`app.db` từng bị xoá, hoặc dữ liệu bị ghi sai:** bản mới nhất **trước lúc xảy ra sự cố**. Mất `app.db` thì app tự tạo DB trống rồi sao lưu cả DB trống đó, nên bản mới nhất có thể là bản trống. Đừng đoán theo cỡ file: DB còn ít dữ liệu thì bản trống và bản tốt bằng cỡ nhau.
   - Giờ trong tên file là UTC: app hiện 22/12 09:03 (giờ VN) thì tìm file `auto-20261222-0203…`.
   - So giờ bằng phần `YYYYMMDD-HHmmss`, đừng theo thứ tự tên trong Explorer (`app-` luôn xếp trước `auto-`).
5. **Tắt tự log trước khi chạy lại**, nếu không app có thể tự ghi lên Jira theo nháp và lịch cũ ngay khi khởi động. Làm mục "Dừng tự log của mọi người" bên dưới trên file `app.db` vừa chép. Báo `no such table` thì bản sao có trước tính năng tự log, bỏ qua bước này.
6. `bridge-tools.cmd start`. Bản sao từ bản app cũ hơn được tự nâng schema. Log báo `[storage] FAIL schema_too_new` nghĩa là bản sao mới hơn app đang chạy: chọn bản cũ hơn hoặc deploy bản app mới.
7. Kiểm `/status`, mở Todo. Thấy trống hoặc sai thì chưa mất: làm lại từ bước 2 với một bản cũ hơn, lấy từ thư mục đã chép ở bước 1.

Máy chủ GitHub đã ghi nhận cũng lùi theo bản sao: nếu máy chủ đã đổi tên sau giờ sao lưu thì app báo `gh_host_changed`, thêm lại `"ghHostRenamedFrom": "<tên cũ>"` vào `config.json` rồi `start`.

Hệ quả: bản dịch ghi sau giờ sao lưu mất (tốn quota để dịch lại), trạng thái đã đọc và project thêm từ UI lùi lại, issue thay đổi sau giờ đó có thể được dịch lại và báo toast lần hai; tài khoản, quyền và mật khẩu đổi sau giờ sao lưu bị lùi; **sổ worklog đã log cũng lùi, nên xem Jira trước khi log lại các ngày đó** để tránh log trùng.

Người dùng tự log: so nháp với Jira, xoá dòng đã có, giữ lại dòng chưa muốn log (dấu "Giữ lại" cũng lùi theo bản sao), rồi mới bật lại tự log ở trang "Kết nối Jira".

### Dừng tự log của mọi người (206)

Dùng sau khi khôi phục DB, hoặc khi tự log ghi sai và phải dừng ngay. Chưa có nút tắt chung trên màn.

1. `bridge-tools.cmd stop`, chờ `status` báo `app=down`.
2. Mở `<dataDir>\app.db` bằng DB Browser for SQLite, chạy hai lệnh, bấm "Write Changes" rồi đóng hẳn chương trình:

```sql
UPDATE worklog_auto_log_schedule SET enabled = 0;
DELETE FROM worklog_auto_log_run WHERE status = 'waiting';
```

3. `bridge-tools.cmd start`. Giờ hẹn, nháp và sổ worklog còn nguyên; ai cần thì tự bật lại, và app không log bù các giờ đã qua.

### B. Chỉ lấy lại vài việc Todo (sau rollback, hoặc lỡ mất vài dòng)

Không khôi phục cả file. Chép bản sao ra chỗ khác (sau rollback là file ở dòng `[rollback] backup=`), mở bản chép đó bằng DB Browser for SQLite, chạy câu dưới rồi gõ lại vào app:

```sql
SELECT s.name AS sticky, t.title, t.created_at, t.done_at, t.deleted_at, s.deleted_at AS sticky_deleted_at
FROM todo_task t JOIN todo_sticky s ON s.id = t.sticky_id
WHERE t.user_id = (SELECT id FROM user_account WHERE username_key = lower('<tên đăng nhập>'))
ORDER BY s.position, s.id, t.position, t.id;
```

Cột `deleted_at` hoặc `sticky_deleted_at` có giá trị nghĩa là việc đó, hay cả sticky chứa nó, đã được xoá có chủ ý: đừng gõ lại.

### C. Sau rollback mà dữ liệu gõ thêm nhiều

Chép ngay file `[rollback] backup=` ra chỗ khác (nó bị dọn sau ba lần deploy). Khi có bản app đã sửa với schema bằng hoặc mới hơn thì deploy, rồi làm mục A với file đó. Mọi thứ ghi trong thời gian chạy bản cũ sẽ mất; chọn B nếu phần đó đáng giữ hơn.

## Chuyển sang máy khác (183, ADR-0076)

Một lệnh ở máy Windows gom app, dữ liệu, bí mật và log thành một file đã mã hoá; một lệnh ở máy Mac mở ra, cài và chạy. **Đóng gói xong thì app trên máy Windows dừng hẳn**; dữ liệu ở đó còn nguyên nên quay về được.

1. **Trên Mac, trước hết:** cài công cụ và đăng nhập `gh` theo mục "Chuẩn bị" của `docs/operations/macos.md`. Làm trước thì app ngừng phục vụ ít thời gian nhất.
2. **Trên Windows:** deploy bản mới nhất như mọi lần, rồi chạy trong PowerShell:

   ```powershell
   C:\tools\bridge-tools\bridge-tools.cmd pack
   ```

3. Đọc hai danh sách lệnh in ra, trả lời `y`, rồi đặt mật khẩu cho gói (ít nhất 12 ký tự, gõ hai lần, chữ không hiện). Mất mật khẩu thì không mở được gói, chỉ còn cách đóng gói lại.
4. Lệnh in `[pack] OK`, chỗ để file (`bridge-tools-move-<giờ>.tar.gz` trong Downloads) và **một dòng lệnh cho máy Mac**.
5. Chép file sang `~/Downloads` của Mac bằng USB hoặc thư mục mạng. **Dòng lệnh và mật khẩu mang bằng đường khác** (vd tin nhắn cho chính mình): dòng lệnh có mã kiểm của file, để chung một chỗ thì ai sửa được file cũng sửa được mã.
6. Trên Mac: làm tiếp mục "Chuyển từ máy khác sang" của `docs/operations/macos.md`.
7. **Dọn**, khi Mac đã chạy ổn vài ngày: xoá file gói ở cả hai máy và trên USB (ai có gói và mật khẩu thì đọc được mọi key và token), rồi `bridge-tools.cmd uninstall` ở máy Windows. **`uninstall` giữ lại dữ liệu**: `%LOCALAPPDATA%\gh-issue-translator` còn nguyên DB, khoá và các bản sao lưu, thư mục cài còn cấu hình Claude CLI có thể kèm token. Trả máy hay giao cho người khác thì xoá tay cả hai thư mục. Xoá rồi thì không quay về Windows được nữa.

| Có trong gói | Dạng |
|---|---|
| Mã nguồn của bản đang chạy | để rõ |
| `app.db`: tài khoản, bản dịch, Todo, key và token đã lưu; và file khoá mở chúng | mã hoá |
| `config.json`, cổng, máy chủ GitHub | mã hoá |
| Cấu hình Claude CLI đang dùng, và file mà `--settings` trỏ tới | mã hoá |
| Log của app và của bản cài | mã hoá |

| Không có trong gói | Việc phải làm |
|---|---|
| Đăng nhập `gh`, đăng nhập Claude CLI | Đăng nhập trên máy mới |
| Biến CA/proxy (`NODE_EXTRA_CA_CERTS`, `HTTPS_PROXY`…) và file CA | Đặt trên máy mới trước khi chạy lệnh; lệnh `pack` nêu tên các biến đang đặt. Máy cũ dùng `NODE_OPTIONS=--use-system-ca` thì lệnh không nêu: trên Mac đặt `NODE_USE_SYSTEM_CA=1` |
| `backups`, các bản cài cũ | Còn trên máy cũ; muốn giữ thì chép riêng |

**Quay về Windows:** gỡ app trên Mac trước: `~/bridge-tools/bridge-tools uninstall` (dữ liệu trên Mac được giữ). Chỉ `stop` thì chưa đủ: app Mac tự chạy lại ở lần đăng nhập sau.

**Rồi tắt tự log trên Windows trước khi chạy lại app**: dữ liệu ở đó là lúc đóng gói, app có thể ghi lên Jira lần nữa những gì máy Mac đã ghi. App Windows đang dừng sẵn, nên chỉ làm bước 2 của mục "Dừng tự log của mọi người" trên `app.db` của Windows. Báo `no such table` thì bỏ qua. Xong thì chạy:

```powershell
Enable-ScheduledTask -TaskName 'Bridge Tools'
C:\tools\bridge-tools\bridge-tools.cmd start
```

App chạy với dữ liệu lúc đóng gói. **Thứ đã ghi trên Mac không theo về**, và đừng để hai máy cùng chạy: cả hai sẽ cùng quét, cùng dịch, cùng tự log lên Jira, và dữ liệu tách làm hai. Ai dùng tự log thì so nháp với Jira rồi mới bật lại, như mục "Khôi phục từ bản sao". Muốn sang Mac lần nữa thì đóng gói lại; trên Mac đổi tên thư mục dữ liệu cũ trước, lệnh khôi phục sẽ nhắc.

**Đóng gói lại** (quên mật khẩu, mất file): chạy lại `pack`, không phải bật lại tác vụ.

Bấm Ctrl+C lúc đang đóng gói thì lệnh dừng ở bước gần nhất và chạy lại app. Đóng hẳn cửa sổ hay mất điện thì app có thể đang nằm im: chạy `bridge-tools.cmd start`. Phần dở còn trên đĩa chỉ là mã nguồn và dữ liệu đã mã hoá, lần `pack` sau xoá nó.

| Dòng `[pack]` | Nghĩa | Cách xử lý |
|---|---|---|
| `FAIL run_from_install` | Chạy từ thư mục nguồn | Chạy `bridge-tools.cmd pack` trong thư mục cài |
| `FAIL release_incomplete` | Bản đang chạy thiếu file mà máy mới cần | Deploy bản mới nhất rồi chạy lại |
| `FAIL config_missing`, `FAIL config_invalid field=<trường>` | Máy mới sẽ không nhận cấu hình này. `field=ghHost`: không có máy chủ GitHub ở cả `config.json` lẫn `service.json` | Sửa `config.json` rồi chạy lại |
| `FAIL db_missing`, `FAIL db_corrupt` | Không có `app.db`, hoặc file hỏng | Mục "Khôi phục từ bản sao" |
| `FAIL db_newer_than_release` | Dữ liệu do bản mới hơn ghi | Deploy bản mới nhất rồi chạy lại |
| `FAIL deploy_in_progress`, `running_outside_task`, `port_in_use`, `not_installed`, `current_invalid` | Như `deploy` | Mục "Xử lý sự cố: `deploy` và `rollback`" |
| `FAIL no_terminal` | Không gõ được mật khẩu ở cửa sổ này | Chạy trong PowerShell hoặc Windows Terminal |
| `FAIL step=<bước> reason=<mã> restart=ok` | Hỏng giữa chừng; app đã chạy lại, không có file gói nào | `ENOSPC`, `tar_exit_1`: dọn ổ đĩa (cần trống khoảng ba lần cỡ `app.db`). `corrupt`: DB hỏng. `data_dir_busy`: tắt `pnpm start` đang chạy ở cửa sổ khác. Rồi chạy lại |
| `… restart=failed` | App chưa chạy lại được | Xem file ở dòng `log=`, chạy `bridge-tools.cmd start` |
| `… reason=contents_changed`, kèm `WARN part_missing name=<phần>` | Thứ đã có trong danh sách mà lúc đóng gói lại không đọc được (`ai-master.key` là khoá mở key và token) | Thường do chương trình khác đang giữ file: đợi một lát rồi chạy lại |
| `… reason=stop_timeout` | App không dừng trong 15 giây | `bridge-tools.cmd stop`, rồi chạy lại `pack` |
| `… reason=interrupted` | Bạn đã bấm Ctrl+C | Chạy lại khi muốn |
| `FAIL downloads_not_found` | Windows không cho biết thư mục Downloads | Mở Downloads trong File Explorer, xem mục Location trong Properties có trỏ tới thư mục có thật không |
| `WARN log_skipped name=<file>` | Một file log không đọc được | Gói vẫn dùng được, chỉ thiếu file log đó |
| `WARN task_not_disabled` | Gói dùng được, nhưng app sẽ tự chạy lại khi đăng nhập Windows | Chạy lệnh `Disable-ScheduledTask` được in ra |
| `WARN leftover` | Chưa xoá được phần dở (đã mã hoá) | Lần `pack` sau xoá, hoặc xoá tay thư mục `pack-tmp` trong thư mục cài |

Bảng mã `[restore]` ở `docs/operations/macos.md`.

## Giữ 3 bản và thư mục `backups`

- `<installRoot>\releases`: sau mỗi deploy thành công giữ 3 bản mới nhất theo id, **không bao giờ xoá bản đang chạy và bản trước**; thư mục không đúng dạng id không bị đụng. Xoá được thư mục cũ bằng tay (không bị khoá khi app đã dừng).
- `<dataDir>\backups`: deploy giữ 3 file `app-*.db` mới nhất cộng file mà `deploy.json` đang tham chiếu; app giữ bản định kỳ `auto-*.db` theo luật ở mục "Sao lưu định kỳ (156)". Hai cơ chế không xoá file của nhau, và file tên khác không bị đụng. Nằm trong `dataDir` (thư mục riêng của bạn), không ở thư mục cài, và còn sau `uninstall`. Mở được bằng `sqlite3` hoặc DB Browser.
- `<installRoot>\logs\install.log` nhận cả log `pnpm` của deploy.

## Xử lý sự cố: `deploy` và `rollback`

Trên macOS, các dòng riêng (`node_missing`, `zip_not_found` do Safari hoặc do quyền đọc Downloads, `exit=127`) ở `docs/operations/macos.md`. Dòng `[deploy] FAIL …` / `[rollback] FAIL …` không chứa đường dẫn; đường dẫn đi ở dòng riêng (`dir=`, `log=`, `backup=`, `zip=`). Exit code: 0 = OK hoặc CANCEL, 2 = lỗi bạn sửa được (kiểm trước, không ghi gì), 1 = lỗi hệ thống (có `step=`).

| Dòng | Nguyên nhân | Cách sửa |
|---|---|---|
| `FAIL unsupported_platform` | Không phải Windows hay macOS, hoặc bản đang cài trên Mac có từ trước 182 | Chạy trên máy đã cài app; bản Mac cũ: mục "Gỡ rồi cài lại mà giữ dữ liệu" của `docs/operations/macos.md` |
| `FAIL not_installed` | Chưa cài, hoặc `service.json`/task `Bridge Tools` không có | Cài (mục "Cài lần đầu") |
| `FAIL current_invalid` | `current.txt` thiếu/sai hoặc `releases\<id>` không còn | Xem "Quay lại bằng tay", hoặc gỡ và cài lại |
| `FAIL deploy_in_progress` | Deploy/rollback khác đang chạy (hoặc cửa sổ trước còn mở) | Đợi cửa sổ kia xong; nếu không còn cửa sổ nào, thử lại sau vài giây |
| `FAIL task_disabled` | Task bị tắt trong Task Scheduler | Bật lại task "Bridge Tools" |
| `FAIL zip_not_found` (+ `dir=`) | Không có zip khớp `brigde-tools*.zip` trong Downloads, hoặc đường dẫn chỉ định không có file | Tải zip hoặc chỉ đường dẫn: `deploy <zip>` |
| `FAIL downloads_not_found` | Không xác định được thư mục Downloads | Chỉ đường dẫn zip: `deploy <zip>` |
| `FAIL zip_invalid` | Đường dẫn chỉ định không có đuôi `.zip` hoặc là thư mục | Chỉ đúng file zip |
| `FAIL zip_path_not_absolute` | Đường dẫn zip chỉ định không đầy đủ (tương đối, `\x`, `C:x`) | Dùng đường dẫn đầy đủ `C:\…\x.zip` hoặc kéo-thả file vào cửa sổ |
| `FAIL zip_corrupt` | `tar.exe` không đọc được zip (tải dở/hỏng, hoặc không có `System32\tar.exe`: Windows cũ hơn 10 bản 1803) | Tải lại zip, đợi tải xong |
| `FAIL zip_layout` | Zip không đúng cấu trúc (không phải zip của repo này, hai thư mục gốc, thiếu file bắt buộc) | Tải đúng zip "Download ZIP" của repo |
| `FAIL already_deployed release=<id>` | Zip này đúng là bản đang chạy | Không cần làm gì; muốn bản khác thì tải zip mới |
| `FAIL zip_older_than_current` (kèm `INFO zip_downloaded=… current_downloaded=…`) | Zip tải không muộn hơn bản đang chạy | **Tải lại zip** (giờ tải là giờ sửa file) rồi deploy; về bản cũ: `rollback` |
| `FAIL db_corrupt` | Không đọc được `app.db` hiện tại (hỏng hoặc không phải SQLite) khi kiểm trước; exit 2, chưa dừng app | Khôi phục `app.db` từ `<dataDir>\backups` (mục "Khôi phục từ bản sao", phần A) hoặc xử lý theo `/status`; rồi chạy lại |
| `FAIL schema_older_than_db` | Zip có ít migration hơn DB hiện tại (vd zip của nhánh cũ): bản đó chắc chắn không mở được DB | Tải zip đúng nhánh/mới hơn |
| `FAIL running_outside_task port=<n>` / `port_in_use port=<n>` | App chạy ngoài task (vd `pnpm start`) / chương trình khác chiếm cổng | Tắt chương trình đó rồi chạy lại |
| `FAIL config_invalid field=APP_DATA_DIR` | `service.json` có `APP_DATA_DIR` không hợp lệ | Sửa `env.APP_DATA_DIR` trong `service.json` |
| `WARN current_build_unknown` | Không đọc được `build-info.json` của bản đang chạy nên không kiểm tuổi zip | Chỉ là cảnh báo; vẫn hỏi xác nhận |
| `WARN claude_config_missing` | Bản đang chạy không có `config\*.local.json` để chép | Tạo `config\claude-cli.local.json` trong `releases\<id mới>\config\` rồi `restart` |
| `FAIL step=extract exit=<n>` / `reason=release_exists` | `tar.exe` lỗi / thư mục release trùng id (deploy hai lần trong cùng giây) | Chạy lại sau vài giây |
| `FAIL step=copy_config` / `write_files` | Không chép/ghi được file (ổ đầy, thiếu quyền) | Sửa ổ đĩa/quyền; chạy lại. Bản cũ vẫn chạy |
| `FAIL step=pnpm_install exit=<n>` / `pnpm_build` (+ `log=`) | `pnpm` lỗi (mạng, registry, proxy). **`exit=9009` = không thấy `pnpm` trong PATH** của phiên (lối tắt/`bridge-tools.cmd` không có `npm_execpath`) | Xem `logs\install.log`; với 9009: bật corepack (`corepack enable`) hoặc cài pnpm vào PATH rồi chạy lại, hoặc deploy từ thư mục nguồn bằng `pnpm -s service deploy`. Bản cũ vẫn chạy |
| `FAIL step=stop reason=stop_timeout rollback=<ok\|failed>` (+ `log=` khi `failed`) | Không dừng hẳn được app trong 15 giây | Xem Task Manager tìm `node.exe` còn sót; `rollback=failed` → `status`/`start` |
| `FAIL step=stop reason=data_dir_busy rollback=…` | Có chương trình khác (vd `pnpm start`) giữ `instance.lock` của `dataDir` sau khi app đã dừng | Tắt chương trình đó rồi chạy lại |
| `FAIL step=stop\|backup reason=unexpected rollback=…` | Lỗi bất ngờ khi dừng/giữ khoá/đọc DB/sao lưu (vd không giữ được `instance.lock`, Task Scheduler báo lỗi, DB hỏng sau khi dừng); chạy lại bản cũ | Chạy `status`; sửa nguyên nhân rồi chạy lại |
| `FAIL step=backup reason=<mã> rollback=…` | Không sao lưu được DB: `corrupt` (DB không qua kiểm tra), `busy` (chương trình khác đang khoá `app.db`, vd DB Browser), `open_failed` (không mở được file), `write_failed` (ổ đầy/thiếu quyền), `backup_exists` | `busy`: đóng chương trình đó; `open_failed`: xem quyền và phần mềm chặn; còn lại: sửa nguyên nhân. Rồi chạy lại; bản cũ được chạy lại, DB không đổi |
| `FAIL step=switch rollback=<ok\|failed>` (không có `reason=`) | Không ghi được `deploy.json` (ổ đầy/thiếu quyền): chạy lại bản cũ, **DB không bị khôi phục** (DB chưa bị bản mới ghi), thư mục bản mới giữ lại (dọn ở lần deploy sau); `failed` kèm `log=` | Sửa ổ đĩa/quyền; chạy lại. `failed` → `status`/`start` |
| `FAIL step=switch` (không `reason=`, ghi `current.txt`/`launcher.mjs` lỗi) / `start code=<mã>` / `start reason=start_timeout` / `health_check reason=version_mismatch` + `rollback=ok` | Bản mới không lên → đã tự rollback (DB khôi phục từ bản sao, bản cũ chạy lại, bản mới bị xoá) | Xem `log=` (`service.log`); báo lỗi bản mới |
| `dir=<đường dẫn>` ngay sau dòng `FAIL` | Không xoá được thư mục bản mới sau lỗi dựng/tự rollback (file bị khoá) | Xoá tay thư mục đó khi không còn bị khoá |
| `… rollback=failed at=<revert_bước>` (+ `backup=`, `log=`) | Tự rollback cũng lỗi: dừng ở đó, giữ `deploy.json`, bản mới và bản sao | "Quay lại bằng tay" (bản sao ở dòng `backup=`) |
| `WARN prune_failed` | Không dọn được bản cũ/bản sao (file bị khoá) | Vô hại; xoá tay thư mục cũ trong `releases` khi không còn bị khoá |
| `WARN desktop_shortcut_failed` | Không ghi được lối tắt Desktop (Desktop không xác định, thiếu quyền) | Vô hại; deploy bằng `bridge-tools.cmd deploy` |
| `FAIL unexpected` | Lỗi không lường trước | Chạy `status`; xem "Quay lại bằng tay" nếu app không lên; báo kèm bước cuối đã in |
| `[rollback] FAIL no_previous` | Không có `deploy.json` hợp lệ cho bản đang chạy (chưa deploy, đã rollback rồi, deploy dở) | Không rollback được; dùng "Quay lại bằng tay" nếu cần |
| `[rollback] FAIL previous_missing release=<id>` | Thư mục bản trước đã bị xoá hoặc thiếu `web\dist`/`main.ts` | Không rollback được: tải lại zip của bản muốn chạy và cài lại (mục "Cài lần đầu"), hoặc tải zip mới hơn rồi `deploy` |
| `[rollback] FAIL backup_missing` | Cần khôi phục DB mà bản sao không còn/không dùng được (hoặc schema của nó mới hơn bản trước) | Không rollback tự động được; cài lại bản mới hơn hoặc khôi phục tay nếu bạn còn file DB phù hợp |
| `[rollback] WARN data_loss` (kèm `INFO … db=restore backup_at=<giờ>`) | Bản trước không mở được DB hiện tại: rollback sẽ khôi phục bản sao, mất dữ liệu ghi sau giờ sao lưu (xem mục Rollback); hỏi xác nhận sau dòng này | Chỉ là cảnh báo; trả lời `n` nếu không muốn mất dữ liệu |
| `[rollback] FAIL db_corrupt` | Như `deploy`: không đọc được `app.db` hiện tại; exit 2, chưa dừng app | Như `deploy` |
| `[rollback] FAIL step=<stop\|backup> reason=<…> revert=<ok\|failed>` (+ `log=` khi `failed`) | Lỗi trước khi đổi gì (gồm `reason=unexpected`): chạy lại bản đang chạy | Như `deploy` cùng bước |
| `[rollback] FAIL step=<restore\|switch\|start\|health_check> … revert=ok` | Bản trước không lên: đã quay lại bản đang chạy trước rollback (DB khôi phục từ bản sao an toàn), giữ `deploy.json` | Xem `service.log` |
| `[rollback] FAIL … revert=failed at=<revert_bước>` | Quay lại cũng lỗi | "Quay lại bằng tay"; bản sao an toàn ở `backup=` |
| `[service] WARN desktop_shortcut_failed` (lệnh `install`) / `desktop_shortcut_left` (lệnh `uninstall`) | Không ghi/xoá được lối tắt Desktop | Vô hại; xoá tay `Deploy Bridge Tools.cmd` trên Desktop nếu còn |
