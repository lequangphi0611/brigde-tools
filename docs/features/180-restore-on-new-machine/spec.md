# 180 — Khôi phục app trên máy mới từ gói chuyển máy

- Trạng thái: done
- Tool: platform
- Context: CLI vận hành (`apps/app/src/cli/service/`), ngoài process app
- Cần UI: không
- Cỡ: M. Phụ thuộc 179, 181. Story này gồm **định dạng gói** (cả ghi lẫn đọc) và phía máy mới; lệnh đóng gói ở 183

## User story
Là admin có gói chuyển máy, tôi muốn một lệnh trên Mac mini để giải nén, build, khôi phục và chạy, để có lại app cùng toàn bộ dữ liệu mà không phải tự ghép từng bước.

## Hành trình
1. Chép gói vào `~/Downloads`, `gh` đã đăng nhập sẵn trên Mac. Dán lệnh mà 183 đã in (một dòng):
   `cd ~/Downloads && echo "<sha256>  <tên>.tar.gz" | shasum -a 256 -c && tar -xzf <tên>.tar.gz -C ~ && sh ~/<tên>/setup-mac.sh`
   Mã SHA-256 không khớp thì dừng ngay, chưa giải nén gì.
2. Thiếu công cụ: lệnh liệt kê hết một lượt kèm câu `brew install …`; cài rồi chạy lại.
3. Nhập mật khẩu gói. Lệnh khôi phục, build, đăng ký chạy nền và chạy app.
4. Xong khi thấy `[restore] OK`, địa chỉ mở app, chỗ để log cũ và việc còn lại.
5. Lỗi giữa chừng: chạy lại đúng `sh ~/<tên>/setup-mac.sh`. Dữ liệu đã khôi phục rồi thì không hỏi lại mật khẩu.

**Máy mới chưa có repo thì giải mã bằng gì?** Mã nguồn và `setup-mac.sh` nằm trong gói ở dạng rõ, chỉ dữ liệu bị mã hoá. Script cài phụ thuộc trước, rồi chính mã nguồn trong gói hỏi mật khẩu và giải mã. Vì mã này chạy trước khi nhập mật khẩu, lệnh dán phải kiểm SHA-256 của cả file trước.

## Acceptance criteria

```gherkin
Scenario: AC-1 Kiểm công cụ trước khi làm
  Given Mac thiếu node, node cũ hơn 22.13, thiếu pnpm hoặc thiếu gh
  When chạy setup-mac.sh
  Then liệt kê mọi thứ thiếu trong một lần kèm lệnh cài, mã thoát 2, chưa ghi gì ngoài thư mục đã giải nén
  And thiếu claude chỉ là cảnh báo, vì app có thể dùng LiteLLM
  And chạy trên hệ điều hành khác macOS thì in unsupported_platform
  And biến GH_HOST của phiên Terminal bị bỏ qua, để không lấn máy chủ ghi trong gói

Scenario: AC-2 Khôi phục bằng một lệnh
  Given Mac đủ công cụ, chưa có dữ liệu app, chưa cài
  When chạy setup-mac.sh và nhập đúng mật khẩu gói
  Then cài phụ thuộc, khôi phục dữ liệu, build, đăng ký chạy nền và chạy app với cổng cũ
  And đăng nhập được bằng tài khoản cũ, thấy bản dịch, việc Todo và project cũ
  And key AI và token Jira đã lưu dùng được ngay, không hiện "cần nhập lại"
  And in "[restore] OK", địa chỉ mở app, đường dẫn log cũ và việc còn lại

Scenario: AC-3 Log cũ không lẫn với log mới
  When khôi phục xong
  Then log cũ của app ở "<dataDir>/logs-old/<tên gói>/app/", log cũ của bản cài ở "<dataDir>/logs-old/<tên gói>/service/"
  And log mới bắt đầu bằng file mới, và xoay vòng log không xoá log cũ

Scenario: AC-4 Không đọc được dữ liệu nếu không có mật khẩu
  Given một gói vừa tạo
  When giải nén gói bằng công cụ bất kỳ
  Then mọi phần dữ liệu, bí mật, cấu hình và log đều đã mã hoá
  And phần để rõ chỉ có mã nguồn, setup-mac.sh, phiên bản định dạng, mã gói ngẫu nhiên, tên gói, tham số suy khoá, giờ tạo, phiên bản app, commit, cỡ và tên quy ước của các phần
  And không có tên máy chủ GitHub, tên project hay tên máy ở dạng rõ

Scenario: AC-5 Sai mật khẩu hoặc gói hỏng
  When nhập sai mật khẩu, hoặc một phần hay bản kê của gói bị sửa, tráo hay cắt cụt
  Then sai mật khẩu được hỏi lại, tối đa 3 lần rồi FAIL passphrase_invalid; phần hoặc bản kê bị hỏng là FAIL package_corrupt
  And riêng muối, mã gói hoặc phần kiểm bị sửa thì không phân biệt được với sai mật khẩu, nên cũng là passphrase_invalid
  And tham số suy khoá khác với tham số của phiên bản định dạng thì FAIL package_corrupt, không thử suy khoá
  And tên phần ngoài danh sách cố định, hoặc tên log sai mẫu, thì FAIL package_corrupt; không phần nào ghi được ra ngoài thư mục tạm
  And mật khẩu có dấu tiếng Việt gõ trên Windows mở được trên Mac
  And không ghi gì vào dataDir, không đăng ký chạy nền, không còn bản rõ nào trên đĩa
  And mật khẩu không hiện khi gõ, không nhận qua tham số hay biến môi trường, không vào log
  And không có bàn phím (stdin không phải Terminal) thì FAIL no_terminal; bấm Ctrl+C thì dừng, chưa ghi gì

Scenario: AC-6 Dữ liệu lớn
  Given một phần trong gói lớn hơn bộ nhớ cho phép của process
  When niêm phong rồi mở
  Then nội dung giống hệt, và bộ nhớ dùng không tăng theo cỡ file

Scenario: AC-6b Kiểm dữ liệu trước khi dùng
  Given mọi phần đã giải mã vào thư mục tạm
  When app.db không qua quick_check, hoặc phiên bản DB cao hơn mã nguồn trong gói, hoặc khoá chủ không đúng khoá đã ghi lúc đóng gói
  Then FAIL package_corrupt, thư mục tạm bị xoá, dataDir không được tạo
  And config.json sau khi viết lại mà app không nhận thì FAIL config_invalid field=<trường>, cũng không để lại gì

Scenario: AC-7 Không ghi đè dữ liệu đang có
  Given dataDir trên Mac đã có dữ liệu không phải từ gói này (thư mục rỗng coi là chưa có dữ liệu)
  When chạy setup-mac.sh
  Then in "[restore] FAIL data_exists", đường dẫn đó và cách đổi tên nó, mã thoát 2, không đụng gì, không hỏi mật khẩu

Scenario: AC-7b Máy đã có bản cài khác
  Given app đã được cài chạy nền trên Mac, không phải bởi lần khôi phục gói này
  When chạy setup-mac.sh
  Then FAIL already_installed kèm lệnh gỡ, mã thoát 2, không hỏi mật khẩu; có cả dữ liệu cũ thì in cả hai chỉ dẫn trong một lần

Scenario: AC-8 Hỏng giữa chừng thì chạy lại được
  Given lần trước dừng ở bất kỳ bước nào (mất mạng lúc pnpm install, đóng Terminal, build lỗi, app không lên)
  When chạy lại đúng lệnh đó
  Then làm tiếp tới khi xong mà không cần dọn tay
  And dữ liệu đã khôi phục từ chính gói này được giữ, không bị ghi đè bằng bản trong gói
  And dataDir chỉ xuất hiện khi đã đủ và đã kiểm; phần giải mã dở của lần trước bị xoá
  And lệnh kết thúc (xong hay lỗi) thì cấu hình Claude CLI đã ghi tạm vào thư mục nguồn bị xoá; bản dùng thật nằm trong release
  And xong hết thì phần cấu hình chờ dùng trong restore.json cũng bị xoá
  And chạy lại khi đã xong thì in "[restore] OK already_restored", không đụng gì

Scenario: AC-9 Viết lại cấu hình theo máy mới
  Given cấu hình cũ có đường dẫn Windows
  When khôi phục
  Then "command" của Claude CLI là đường dẫn claude trên Mac; "--settings" trỏ tới bản đã khôi phục; khoá claudeCliConfig bị bỏ
  And không có claude trên Mac thì không ghi file cấu hình đó, in WARN claude_missing và cách thêm sau
  And máy chủ GitHub trong service.json cũ (nếu có) được ghi vào khoá ghHost của config.json; service.json mới không ghi GH_HOST
  And APP_DATA_DIR, PATH và đường dẫn node cũ không được mang sang; biến khác trong service.json có giá trị là đường dẫn Windows, hoặc có tên là token hay mật khẩu, bị bỏ kèm WARN env_dropped name=<tên biến>
  And biến còn lại được ghi vào service.json mới; phiên Terminal có biến cùng tên thì lấy của phiên
  And cấu hình Claude CLI còn đường dẫn Windows ở chỗ không tự đổi được thì in WARN claude_config_check
  And mọi khoá khác của config.json giữ nguyên

Scenario: AC-10 Báo việc phải làm tay
  When khôi phục xong
  Then gh chưa đăng nhập vào đúng máy chủ thì in WARN gh_not_logged_in kèm lệnh đăng nhập; đăng nhập sau thì app dùng được, không phải cài lại
  And LAN đang bật với tên máy cũ thì in WARN lan_hosts_check kèm tên máy mới và chỗ sửa; danh sách host không tự đổi
  And máy cũ có biến CA/proxy mà phiên này không có thì in WARN env_needed name=<tên biến> kèm chỗ thêm
```

| AC | Khoá bằng |
|---|---|
| AC-1 | test mức process: chạy `setup-mac.sh` với PATH giả và `uname` giả |
| AC-2, AC-3 | integration khứ hồi: DB SQLite thật có tài khoản và key đã niêm phong; launchd và pnpm giả |
| AC-4, 5, 6, 6b | integration trên thư mục tạm: quét gói tìm giá trị nhạy cảm đã gài, gồm một dòng log |
| AC-7, AC-7b, AC-8 | integration trên thư mục tạm, dừng ở từng bước rồi chạy lại |
| AC-9, AC-10 | unit hàm thuần; phần in ra ở integration |

Không có e2e. Không có CI macOS (user chốt 2026-12-24); luồng khôi phục chạy thử trên Linux bằng gói từ dữ liệu giả, `launchctl` giả; phần riêng của macOS ở bảng P.

### Bảng kiểm trên Mac mini thật
| # | Làm | Mong đợi |
|---|---|---|
| P3 | Lệnh một dòng khi còn thiếu công cụ | AC-1, đúng lệnh cài |
| P4 | Chạy lại khi đủ công cụ | AC-2; đăng nhập, mở một issue, xem Todo, gọi AI một lần, xem worklog Jira |
| P5 | Ngắt mạng giữa `pnpm install` rồi chạy lại | AC-8 |
| P6 | Xem `/status` | `gh` và cách gọi model đang dùng đều OK |

## Thiết kế

### 1. Bố cục gói (phiên bản định dạng 1)
```
<tên gói>/                    bridge-tools-move-<YYYYMMDD-HHmmss>
  setup-mac.sh                chép từ scripts/service/setup-mac.sh
  manifest.json               bản kê, để rõ
  source/…                    mã nguồn, để rõ (danh sách cho phép ở 183)
  data/<tên phần>.sealed      phần niêm phong
```
Mã nguồn nằm trong `source/` để `install` không chép phần niêm phong vào release.

`manifest.json`: `{ format, name, packageId, createdAt, appVersion, commit, kdf: { name, N, r, p, salt }, parts: [{ name, size }] }`. Tối đa 1 MiB. `size` là cỡ bản rõ.

| Tên phần | Bắt buộc | Nội dung | Ghi ra (trong `dataDir`) |
|---|---|---|---|
| `check` | có | SHA-256 (32 byte) của đúng các byte của `manifest.json`; không có trong `parts` | – |
| `origin.json` | có | `{ masterKeyId, networkEnv }`: mã khoá chủ lúc đóng gói (hoặc `null`), tên các biến CA/proxy đang đặt trên máy cũ | – |
| `app.db` | có | DB đã gộp WAL | `app.db` |
| `config.json` | có | cấu hình app | `config.json` (viết lại) |
| `service.json` | có | `service.json` của bản cài cũ | – |
| `ai-master.key` | không | khoá chủ | `secrets/ai-master.key` |
| `claude-cli.json` | không | cấu hình Claude CLI đang dùng | – (vào release) |
| `claude-settings.json` | không | file mà `--settings` trỏ tới | `claude-settings.json` |
| `app-log.<file>` | không | `app.log`, `app.<n>.log` | `logs-old/<tên gói>/app/<file>` |
| `service-log.<file>` | không | `service.log`, `service.log.1`, `install.log`, `launchd.log` | `logs-old/<tên gói>/service/<file>` |

Tên lạ, trùng, thiếu phần bắt buộc, file `.sealed` thiếu hoặc sai cỡ: `package_corrupt`, trước khi hỏi mật khẩu. Đường ghi lấy từ bảng này, không lấy từ gói.

### 2. Niêm phong
- File `.sealed` = nonce 12 byte, bản mã, tag 16 byte. AES-256-GCM, AAD `bt-move:v<format>:<packageId>:<tên phần>`.
- Khoá: scrypt trên mật khẩu đã chuẩn hoá NFC, muối 16 byte. Bản kê có tham số khác thì `package_corrupt`, không suy khoá.
- Mở theo luồng: bản rõ ghi thẳng ra file trong thư mục tạm, chỉ được dùng khi mọi phần đã qua xác thực.
- `infrastructure/move-package/` có cả phía ghi (`writeMovePackage`) để 183 dùng.

### 3. Các bước của `service restore`
`setup-mac.sh` kiểm công cụ, bỏ `GH_HOST`, chạy `pnpm install --frozen-lockfile` trong `source/`, rồi `pnpm -s service restore`. Lệnh không có tham số: gói là thư mục cha của mã nguồn đang chạy, không phải gói thì `not_in_package`.

1. Giữ khoá `restore.lock` trong thư mục gói (`busy` nếu có lần chạy khác). Xoá thư mục tạm và cấu hình Claude CLI còn sót của lần trước. Khoá chỉ chặn trong cùng một thư mục gói: hai gói chạy song song thì lần chạy trước báo lỗi, chấp nhận.
2. `dataDir` có `restore.json` của đúng gói này: đi tiếp từ bước 6. Có dữ liệu khác: `data_exists`. Đã có bản cài: `already_installed`. Chưa đăng nhập màn hình Mac: `no_gui_session`.
3. Hỏi mật khẩu, tối đa 3 lần. Mở phần `check`: không mở được là sai mật khẩu, mở được mà lệch là gói hỏng.
4. Mở mọi phần vào `<dataDir>.restoring-<ngẫu nhiên>` (thư mục 0700, file 0600). Kiểm DB, khoá chủ, cấu hình. Viết lại `config.json`, ghi `restore.json`.
5. Đổi tên thư mục tạm thành `dataDir`. Đây là lúc dữ liệu được nhận; mọi lỗi trước đó đều xoá thư mục tạm.
6. Chưa cài: ghi cấu hình Claude CLI vào `source/config/`, gọi `InstallService` với cổng cũ. Đã cài với đúng `dataDir` này: `StartService`.
7. Rút gọn `restore.json`, in kết quả và việc còn lại.

`restore.json` (0600) trong `dataDir`: `{ format, packageId, name, commit, port, env, networkEnv, claudeConfig, claudeSettings, done }`. Nó giữ những gì bước 6 cần để chạy lại không phải nhập mật khẩu. Xong thì chỉ còn `{ format, packageId, name, port, done: true }`.

### 4. Viết lại cấu hình
| Chỗ | Cách làm |
|---|---|
| `config.json` | Bỏ `claudeCliConfig`; `GH_HOST` của `service.json` cũ (nếu có) ghi vào `ghHost`; khoá khác giữ nguyên |
| Biến của `service.json` cũ | Bỏ `GH_HOST`, `APP_DATA_DIR`, `PATH`, `PORT` không báo; bỏ kèm `env_dropped` nếu giá trị có đường dẫn Windows, hoặc tên có `TOKEN`, `SECRET`, `PASSWORD`, `API_KEY` |
| `command` của Claude CLI | `claude` đầu tiên trong PATH bền (179) rồi `~/.local/bin`. Cấu hình cũ gọi `node` kèm `cli.js` thì bỏ cả `cli.js` ở đầu `args` |
| `--settings` | Trỏ tới `<dataDir>/claude-settings.json`; gói không có file đó thì bỏ cờ, kèm `claude_config_check`; giá trị là JSON viết thẳng thì giữ |
| `env` của Claude CLI | Bỏ biến có đường dẫn Windows, kèm `env_dropped`. Token ở đây được giữ: đây là chỗ của nó, file 0600 |

### 5. Dòng kết quả
| Dòng `[restore]` | Mã thoát |
|---|---|
| `FAIL tools_missing`, `unsupported_platform`, `not_in_package`, `busy`, `data_exists`, `already_installed`, `no_gui_session`, `no_terminal`, `passphrase_invalid`, `package_corrupt`, `config_invalid field=<f>` | 2 |
| `CANCEL` (Ctrl+C lúc nhập mật khẩu) | 2 |
| `FAIL step=<pnpm_install\|preflight\|unseal\|commit\|claude_config> code=<mã>`; lỗi không lường trước là `[service] FAIL restore unexpected` | 1 |
| `FAIL step=install`, `FAIL step=start`: đứng sau dòng `[service] FAIL …` nêu lý do | theo dòng đó |
| `WARN passphrase_wrong left=<n>`, `claude_missing`, `claude_config_check`, `env_dropped`, `env_needed`, `gh_not_logged_in`, `lan_hosts_check`, `state_not_cleared` | – |

Dòng `FAIL` không chứa đường dẫn hay tên máy chủ; các thứ đó ở dòng riêng.

## Quyết định
- Cách mã hoá, bootstrap, khôi phục trọn vẹn: ADR-0076 (`docs/architecture/adr/0076-move-package-sealed-data.md`, Accepted).
- Khôi phục dữ liệu trước rồi gọi `install` của 179. Đã cài rồi mà app chưa lên thì `start`.
- `InstallRequest` thêm `extraEnv` tuỳ chọn, chỉ có tác dụng trên macOS. Windows không truyền.
- Biến có tên là token hay mật khẩu trong `service.json` cũ không được mang sang, theo ADR-0075 mục 5 (biến chứa token không được chép vào `service.json`). User duyệt 2026-12-25.
- `restore.json` giữ cấu hình Claude CLI tới khi app chạy: ADR-0076, mục "Điểm bảo mật chốt khi triển khai". User duyệt 2026-12-25.
- Gói thiếu `app.db`, `config.json` hay `service.json` là gói hỏng: 183 chỉ đóng gói từ bản đã cài và đã chạy.

## Hiệu năng
- Cỡ dữ liệu thật và trần (số hàng, số mục, độ dài nội dung): gói chứa cả `app.db` và log; mỗi phần đọc ghi theo luồng, trần 64 GiB mỗi phần. Chưa đo với gói thật.
- Mở màn hoặc bấm nút phát bao nhiêu request; mấy lần gọi hệ ngoài (GitHub, Jira, Slack): không có màn. `gh` chỉ để kiểm đăng nhập.
- Gọi AI: không.
- Chờ quá 1 giây thì người dùng thấy gì, có huỷ hay làm việc khác được không: mỗi bước in `[restore] STEP <tên>`; ngắt giữa chừng thì xoá bản rõ tạm rồi thoát, chạy lại được.

## Ngoài phạm vi
- Mang đăng nhập `gh`: user chốt đăng nhập sẵn trên máy mới.
- Khôi phục trên Windows, ghi đè hoặc gộp dữ liệu đang có, tự cài Homebrew và công cụ, xoay khoá chủ.

## Tác động domain
Không aggregate, bảng, event hay migration. Port mới của CLI: `PassphrasePrompt`, `MovePackageReader`, `RestoreTarget`, `RestoreHost`. Thuật ngữ thêm: "Bản kê gói", "Phần niêm phong", "Trạng thái khôi phục".

## Kế hoạch implement
Mỗi bước một commit; sau mỗi bước `pnpm typecheck` và test của `apps/app/src/cli`, `scripts/service` xanh.

1. **Định dạng gói.** `domain/move-package.ts` (bản kê, tên phần, AAD), `infrastructure/move-package/` (suy khoá, niêm phong và mở theo luồng, ghi và đọc gói). AC-4, 5, 6.
2. **Viết lại cấu hình.** `domain/restore-config.ts`, `domain/restore-state.ts`. AC-9.
3. **Lệnh `restore`.** Port, `RestoreService`, adapter thư mục tạm, bàn phím, `gh`/`claude`; nối `run-service.ts`, `main.ts`. AC-5, 6b, 7, 8, 10.
4. **`setup-mac.sh`.** AC-1.
5. **Khứ hồi trên Linux.** Gói từ dữ liệu giả, SQLite thật, launchd và pnpm giả. AC-2, 3, 8.
6. **Tài liệu.** `docs/operations/macos.md`, bảng P3 đến P6 trong `docs/spikes/diagnose.md`, ADR-0076, `operations.md`, `ubiquitous-language.md`.

**Cắt được nếu cần:** mang theo file `--settings`.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-24 | Spec draft, 10 AC, ADR-0076 Proposed. User chốt: gói mang bí mật, app, log, DB; mã hoá bằng mật khẩu tự nhập |
| 1b Tư vấn | 2026-12-24 | advisor (solution): kiểm SHA-256 trước khi giải nén, .tar.gz, tham số scrypt cố định, bảng tên phần cố định, kiểm DB và khoá chủ trước khi đổi tên; quyết theo khuyến nghị; khoá chủ so với mã khoá ghi lúc đóng gói, không so với giá trị trong DB. Chưa qua GATE 1 |
| 1c Hoàn thiện | 2026-12-24 | Spec đầy đủ sau 179, 182: bố cục gói, thiết kế, 6 bước. Thêm AC-7b (đã có bản cài khác), `no_terminal`, `config_invalid`; nói rõ ca không phân biệt được với sai mật khẩu |
| GATE 1 | 2026-12-24 | Orchestrator duyệt theo quyền uỷ chiến dịch |
| 2, 3 Design, e2e | 2026-12-24 | Bỏ qua: không đổi màn hình nào |
| 4 Implement | 2026-12-24 | Bước 1: `d1e2fecf`; bước 2: `e9639281`; bước 3: `671092ea`; bước 4, 5: `896381e0`; bước 6: `400a1ebe`. Không dependency mới, không file test Windows nào bị sửa |
| 5 Verify | 2026-12-24 | Tại chỗ: typecheck, cả bộ unit, e2e lock check xanh. E2e chạy ở CI của PR #50. Chạy thử trên Linux bằng app thật: dữ liệu giả, `launchctl`, `uname`, `gh` giả; dán đúng lệnh một dòng, sai mật khẩu một lần rồi đúng; đăng nhập được bằng tài khoản cũ, key AI cũ còn "set"; chạy lại, `data_exists`, `no_terminal`, Ctrl+C đúng như spec |
| 5b Dùng thử | 2026-12-24 | Bỏ qua: Cần UI: không |
| 6 Review | 2026-12-24 | Độc lập: reviewer (general-purpose đọc `.claude/agents/reviewer.md`, rà riêng bí mật và mất dữ liệu): 2 must-fix, 4 should-fix, 2 nit. Sửa ở `648b6760`: `APP_DATA_DIR` có dấu `/` cuối để lại bản rõ, cấu hình Claude CLI còn sót khi bị ngắt giữa `install`, `restore.json` ghi không nguyên tử, `dataDir` là symlink, thiếu nhắc proxy khi chạy lại, biến của phiên phải thắng, lệnh gỡ khi cài bằng `--dir`. Để lại 1 nit (khoá theo thư mục gói), ghi ở Thiết kế. advisor (review): bỏ qua, giải pháp đã tư vấn ở 1b và diff không lệch ADR-0076 |
| 6b Có gì mới | 2026-12-24 | Không có note; orchestrator tự soạn theo file agent |
| GATE 4 | 2026-12-24 | Đóng theo quyền uỷ chiến dịch. Chưa thử trên Mac thật: P3 đến P6, cần gói do 183 tạo |
| User duyệt | 2026-12-25 | Hai điểm bảo mật tự chốt: không mang biến bí mật của `service.json` cũ; `restore.json` giữ cấu hình Claude CLI tới khi app chạy. Ghi ở ADR-0076, mục "Điểm bảo mật chốt khi triển khai" |
