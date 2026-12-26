# 183 — Đóng gói app trên Windows để chuyển máy

- Trạng thái: done
- Tool: platform
- Context: CLI vận hành (`apps/app/src/cli/service/`), ngoài process app
- Cần UI: không
- Cỡ: M. Phụ thuộc 180. Làm sau 180 để không bao giờ có lệnh tạo ra gói chưa khôi phục được

## User story
Là admin đang chạy app trên Windows, tôi muốn một lệnh đóng gói app, dữ liệu, bí mật và log thành một file đã mã hoá, để mang sang Mac mini mà không mất gì.

## Hành trình
Deploy bản có story này như mọi lần, rồi chạy `C:\tools\bridge-tools\bridge-tools.cmd pack`. Lệnh liệt kê thứ có và không có trong gói, nói app sẽ dừng, hỏi xác nhận, rồi hỏi mật khẩu gói hai lần. Xong thì in đường dẫn file và lệnh phải chạy trên Mac, có sẵn mã SHA-256 của file. Lệnh này chuyển sang Mac bằng đường khác với file gói (vd tin nhắn cho chính mình). Muốn quay về Windows: bật lại tác vụ và `start`, dữ liệu ở đó còn nguyên.

## Gói có gì, không có gì

| Có trong gói | Dạng | Trên máy mới |
|---|---|---|
| Mã nguồn của bản **đang chạy**, chỉ phần cần để build và chạy | để rõ | `~/bridge-tools/releases/<id>`; build lại tại chỗ |
| `app.db` (tài khoản, bản dịch, Todo, key và token đã mã hoá) | niêm phong | `<dataDir>/app.db` |
| Khoá chủ `secrets/ai-master.key` | niêm phong | `<dataDir>/secrets/` |
| `config.json`, cổng, máy chủ GitHub | niêm phong | `<dataDir>/config.json`, `service.json` |
| Cấu hình Claude CLI đang dùng (`config/*.local.json`, có thể chứa token), và file mà `--settings` trỏ tới | niêm phong | Đường dẫn được viết lại |
| Log của app: `<dataDir>\logs` | niêm phong | `<dataDir>/logs-old/<tên gói>/app/` |
| Log của bản cài: `<installRoot>\logs` | niêm phong | `<dataDir>/logs-old/<tên gói>/service/` |

| Không có trong gói | Việc phải làm |
|---|---|
| Đăng nhập `gh` | Đăng nhập sẵn trên máy mới |
| Đăng nhập Claude CLI | Đăng nhập trên máy mới, nếu còn dùng Claude CLI |
| Biến CA/proxy mức user (`NODE_EXTRA_CA_CERTS`, `HTTPS_PROXY`…) và file CA | Đặt trên máy mới trước khi chạy lệnh cài |
| `node_modules`, bản build | Không cần, máy mới tự cài và build |
| `backups` (bản sao DB cũ), các release cũ | Còn trên máy cũ; muốn giữ thì chép riêng |

## Acceptance criteria

```gherkin
Scenario: AC-1 Đóng gói bằng một lệnh
  Given app đang chạy nền trên Windows từ bản cài bằng install hoặc deploy
  When chạy "bridge-tools.cmd pack", trả lời "y" và nhập mật khẩu gói hai lần giống nhau
  Then có một file "bridge-tools-move-<YYYYMMDD-HHmmss>.tar.gz" trong Downloads, trong đó mọi thứ nằm dưới một thư mục cùng tên
  And in "[pack] OK", đường dẫn file, cỡ file và lệnh chạy trên Mac
  And lệnh đó là một dòng dán được, kiểm SHA-256 của cả file trước khi giải nén
  And lệnh đó chỉ in ra màn hình, không ghi ra file nào; kèm lời dặn không để chung với file gói
  And gói đó khôi phục được theo 180
  And lệnh deploy không bao giờ chọn nhầm file này

Scenario: AC-1b Phần để rõ không có bí mật
  Given releases/<id>/config/claude-cli.local.json có một token gài sẵn trong "env", và có file .env, .claude/settings.local.json trong release
  When đóng gói
  Then phần để rõ chỉ gồm các mục trong danh sách cho phép, không có ba file trên và không có token đó ở đâu
  And cấu hình Claude CLI nằm trong phần niêm phong
  And bộ lọc chép của lệnh install không đổi

Scenario: AC-2 Thấy danh sách trước khi quyết
  When chạy "bridge-tools.cmd pack"
  Then trước câu hỏi xác nhận có đủ hai danh sách "Có trong gói" (kèm cỡ hoặc số file) và "Không có trong gói" (kèm việc phải làm)
  And thứ máy cũ không có (vd chưa từng có khoá chủ) ghi "không có trên máy này"
  And biến CA/proxy đang đặt trên máy cũ được nêu tên, không nêu giá trị
  And trả lời khác "y" thì in "[pack] CANCEL", không ghi gì, app không bị dừng

Scenario: AC-2b Biết ngay thứ mà máy mới sẽ từ chối
  Given config.json thiếu máy chủ GitHub hoặc có khoá sai, cổng ngoài khoảng cho phép, DB không có, DB hỏng hoặc mới hơn mã nguồn của bản đang chạy
  When chạy "bridge-tools.cmd pack"
  Then in "[pack] FAIL <mã>" trước khi hỏi gì, mã thoát 2, app vẫn chạy
  And khoá chủ hỏng thì không dừng, nhưng danh sách ghi rõ là không mang theo và phải nhập lại key trên máy mới
  And chạy bằng "pnpm -s service pack" từ thư mục nguồn, hay trên hệ khác Windows, thì bị từ chối

Scenario: AC-3 Mật khẩu gói
  When nhập mật khẩu
  Then chữ không hiện khi gõ; ngắn hơn 12 ký tự hoặc hai lần khác nhau thì hỏi lại, app vẫn chạy
  And không nhận mật khẩu qua tham số hay biến môi trường, không in ra, không vào log
  And lệnh nhắc: mất mật khẩu thì không mở được gói, và nên mang mật khẩu bằng đường khác với file

Scenario: AC-4 Dữ liệu được chốt và máy cũ thôi chạy
  Given app đang ghi dữ liệu
  When đóng gói
  Then mã nguồn được chép khi app còn chạy, sau đó app dừng rồi mới niêm phong DB và log, nên gói có mọi dữ liệu đã lưu
  And không deploy, rollback hay app nào chạy được trên dữ liệu đó trong lúc đóng gói
  And chỉ khi file gói đã hoàn chỉnh thì tác vụ chạy nền mới bị tắt; app vẫn dừng, đăng nhập lại Windows app không tự chạy
  And dữ liệu trên máy cũ còn nguyên
  And không tắt được tác vụ thì gói vẫn dùng được, kèm WARN task_not_disabled và cách tắt tay

Scenario: AC-4b Đóng gói lại
  Given đã đóng gói một lần (app dừng, tác vụ đang tắt), nhưng quên mật khẩu hoặc mất file
  When chạy lại "pack"
  Then tạo được gói mới như lần đầu, không phải bật lại tác vụ

Scenario: AC-5 Đóng gói lỗi thì máy cũ chạy tiếp
  Given một bước sau khi dừng app bị lỗi (DB hỏng, ổ đầy, tạo file gói lỗi)
  When lệnh kết thúc
  Then app được chạy lại, tác vụ không bị tắt, in "[pack] FAIL step=<bước> reason=<mã> restart=<ok|failed>"
  And app vốn không chạy từ trước thì để nguyên như thế, in restart=not_needed
  And bấm Ctrl+C sau khi đã nhập mật khẩu, kể cả lúc đang nén, cũng đi đường này với reason=interrupted, không để app nằm im
  And thứ đã ghi là có trong danh sách (vd khoá chủ) mà lúc niêm phong không đọc được thì dừng với reason=contents_changed, không giao gói thiếu
  And không có file gói mang tên hoàn chỉnh
  And một file log không đọc được chỉ là WARN log_skipped, không làm hỏng việc đóng gói

Scenario: AC-6 Không sót bản rõ
  When đóng gói, kể cả khi lỗi hoặc bị tắt ngang
  Then DB, bí mật, cấu hình và log không bao giờ được chép ra dạng rõ ở bất cứ đâu ngoài file gốc
  And file dở của lần bị tắt ngang chỉ chứa phần đã niêm phong và mã nguồn; lần "pack" kế tiếp xoá nó

Scenario: AC-7 Quay về máy cũ
  Given đã đóng gói trên Windows và tác vụ đang tắt
  When bật lại tác vụ theo hướng dẫn rồi chạy "bridge-tools.cmd start"
  Then app chạy với dữ liệu lúc đóng gói
  And hướng dẫn nói rõ dữ liệu ghi trên Mac không theo về, và không để hai máy cùng chạy

Scenario: AC-8 Hướng dẫn chuyển máy
  When đọc docs/operations/README.md
  Then có mục "Chuyển sang máy khác" theo đúng thứ tự làm, hai danh sách trên, bảng mã lỗi [pack] và [restore]
  And có việc dọn: xoá gói, gỡ máy cũ sau khi Mac chạy ổn
```

| AC | Khoá bằng |
|---|---|
| AC-1, 2, 2b, 3, 4, 4b, 5 | unit với fake, đường dẫn Windows |
| AC-1, 1b, 4, 6 | integration khứ hồi trên thư mục tạm: DB SQLite đang có WAL, khoá chủ, `tar` thật; `pack` rồi `restore` của 180 chạy tới khi app lên; quét gói và mọi file tạm tìm giá trị đã gài |
| AC-1b (danh sách cho phép) | so với danh sách file của repo; dựng cây chỉ gồm danh sách đó rồi `pnpm install --frozen-lockfile`, `pnpm build` |
| AC-7, AC-8 | bảng kiểm P và bước review |

Không có e2e: không đổi màn hình nào.

### Bảng kiểm trên máy thật
| # | Máy | Làm | Mong đợi |
|---|---|---|---|
| P1 | Windows | `pack` | AC-1, AC-2; `tar.exe` tạo được `.tar.gz`; lệnh in ra dán được nguyên dòng |
| P2 | Windows | Đăng nhập lại | App không tự chạy |
| P4 | Mac | Khôi phục gói vừa tạo | 180, bảng P3 đến P6 |
| P7 | Cả hai | Tắt app trên Mac, bật lại Windows | AC-7 |

## Thiết kế

### 1. Các bước của `pack`
Chỉ chạy qua `bridge-tools.cmd` (mã ghi gói phải là mã nằm trong gói). Không có tham số.

1. **Kiểm trước**, chưa ghi gì, giữ `deploy.lock`: đã cài, bản hiện hành hợp lệ và đủ file cần cho máy mới, DB đọc được và không mới hơn mã nguồn, `config.json` sau khi viết lại theo 180 qua được bộ kiểm của app, cổng hợp lệ, tìm được Downloads.
2. In hai danh sách, hỏi `y/N`, rồi hỏi mật khẩu hai lần.
3. `STEP source`: xoá phần dở của lần trước, chép mã nguồn vào `<installRoot>\pack-tmp\<tên gói>\source`. App vẫn chạy.
4. `STEP stop`: dừng app như `deploy`, giữ `instance.lock` của `dataDir`.
5. `STEP seal`: `quick_check`, gộp WAL, đóng DB; niêm phong từng phần thẳng từ file gốc.
6. `STEP archive`: `tar.exe` nén trong `pack-tmp`, tính SHA-256, chuyển sang Downloads, đặt tên cuối cùng.
7. `STEP disable`: tắt tác vụ rồi đọc lại trạng thái. Nhả khoá, xoá `pack-tmp`, in kết quả và lệnh.

Lỗi ở bước 3 đến 6: nhả `instance.lock`, xoá phần dở, chạy lại app nếu trước đó app đang chạy.

### 2. Phần để rõ
Hai lớp, cả hai phải qua: thuộc danh sách cho phép ở mục Quyết định; và không phải thứ bị loại: tên bắt đầu bằng dấu chấm (`.env`, `.claude`, `.npmrc`…), `*.local.*`, `node_modules`, `dist`, `logs`, `coverage`, `test-results`, `playwright-report`, `*.log`, file DB, `*.key`, `*.pem`. Không phân biệt hoa thường. Liên kết (symlink, junction) không được đi theo và không được chép.

`setup-mac.sh` ở gốc gói luôn xuống dòng kiểu LF: bản cài từ git trên Windows có thể mang CRLF, `sh` không chạy được.

### 3. Dòng kết quả
| Dòng `[pack]` | Mã thoát |
|---|---|
| `CANCEL` | 0 khi trả lời khác `y`; 2 khi bấm Ctrl+C lúc nhập mật khẩu |
| `FAIL unsupported_platform`, `run_from_install`, `not_installed`, `current_invalid`, `release_incomplete`, `deploy_in_progress`, `downloads_not_found`, `config_missing`, `config_invalid field=<f>`, `db_missing`, `db_corrupt`, `db_newer_than_release`, `running_outside_task`, `port_in_use`, `no_terminal` | 2 |
| `FAIL step=<source\|stop\|seal\|archive> reason=<mã> restart=<ok\|failed\|not_needed>` | 1 |
| `WARN passphrase_too_short`, `passphrase_mismatch`, `part_missing name=<phần>`, `log_skipped name=<phần>`, `task_not_disabled`, `leftover` | – |
| `OK release=<id> size=<MB>`, rồi `file=<đường dẫn>` và lệnh cho máy mới | 0 |

Mật khẩu không có trong dòng nào. Dòng `FAIL` không chứa đường dẫn.

## Quyết định
- Theo ADR-0076. Tác vụ bị tắt (disable), không bị gỡ, để quay về chỉ cần bật lại.
- Danh sách cho phép của phần để rõ: `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `apps`, `packages`, `scripts`, `config/claude-cli.example.json`. Thêm thư mục gốc mới mà build cần thì phải thêm vào danh sách; test dựng cây và build ở trên bắt được chỗ thiếu.
- File gói để ở Downloads, không ở Desktop, vì Desktop trên máy công ty có thể đồng bộ lên OneDrive.
- Phần dở nằm ở một chỗ cố định `<installRoot>\pack-tmp`: lần sau biết đúng chỗ mà xoá, đường dẫn ngắn, và `tar.exe` chỉ nhận tên file ASCII dù tên user có dấu.
- Khoá chủ hỏng không chặn đóng gói: trên máy cũ các key đó cũng đã không mở được.
- Log đọc vào bộ nhớ rồi mới niêm phong, vì log có giới hạn cỡ (xoay vòng) và nhờ vậy lỗi đọc log tách hẳn khỏi lỗi ghi gói (ổ đầy vẫn phải dừng).
- Ctrl+C sau khi nhập mật khẩu không giết lệnh ngay, vì như thế app nằm im mà không ai biết.

## Hiệu năng
- Cỡ dữ liệu thật và trần (số hàng, số mục, độ dài nội dung): cả `app.db`, log và mã nguồn của bản đang chạy; mỗi phần đọc ghi theo luồng, trần 64 GiB mỗi phần. Chưa đo với dữ liệu thật.
- Mở màn hoặc bấm nút phát bao nhiêu request; mấy lần gọi hệ ngoài (GitHub, Jira, Slack): không.
- Gọi AI: không.
- Chờ quá 1 giây thì người dùng thấy gì, có huỷ hay làm việc khác được không: mỗi bước in `[pack] STEP <tên>`; app dừng từ `stop`. Ctrl+C thì huỷ và app chạy lại.

## Ngoài phạm vi
- Đóng gói trên macOS, đóng gói thử khi app vẫn chạy, tự chép gói sang Mac, chọn bỏ bớt phần.

## Tác động domain
Không aggregate, bảng, event hay migration. Port mới của CLI: `MovePackageBuilder`, `InterruptGuard`; `TaskScheduler` thêm `disable` (chỉ Windows), sao lưu DB thêm `DatabaseConsolidation`. Không thuật ngữ mới.

## Kế hoạch implement
Mỗi bước một commit; sau mỗi bước `pnpm typecheck` và test của `apps/app/src/cli`, `scripts/service` xanh.

1. **Phần thuần:** danh sách cho phép, danh sách in ra, lệnh cho máy mới, file `--settings`, kiểm cấu hình dùng chung với 180. AC-1b, 2.
2. **Hạ tầng:** `disable`, gộp WAL, dựng và nén gói, bắt Ctrl+C. AC-1, 4, 6.
3. **Lệnh `pack`:** `PackService`, nối `run-service.ts`, `main.ts`. AC-1 đến 5.
4. **Khứ hồi và build từ danh sách.** AC-1, 1b, 4, 6.
5. **Tài liệu:** `docs/operations/README.md`, `macos.md`, bảng P1, P2, P7, ADR-0076, `operations.md`, roadmap. AC-7, 8.

**Cắt được nếu cần:** bắt Ctrl+C.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-24 | Spec draft, 8 AC, tách khỏi 180 |
| 1b Tư vấn | 2026-12-24 | advisor (solution): phần để rõ theo danh sách cho phép, lệnh in ra có kiểm SHA-256, niêm phong thẳng app.db nên không có bản rõ tạm, giữ hai khoá, tắt tác vụ sau cùng; quyết theo khuyến nghị. Chưa qua GATE 1 |
| 1c Hoàn thiện | 2026-12-24 | Spec đầy đủ sau 180: các bước, dòng kết quả, hai lớp lọc phần để rõ. Thêm AC-2b (kiểm trước thứ máy mới sẽ từ chối), AC-4b (đóng gói lại khi tác vụ đang tắt), Ctrl+C, `setup-mac.sh` luôn LF |
| GATE 1 | 2026-12-24 | Orchestrator duyệt theo quyền uỷ chiến dịch |
| 2, 3 Design, e2e | 2026-12-24 | Bỏ qua: không đổi màn hình nào |
| 4 Implement | 2026-12-24 | Bước 1 đến 5: `git log --grep "(183"`. Không dependency mới, không migration, không file test Windows nào bị sửa |
| 5 Verify | 2026-12-24 | Tại chỗ: typecheck, cả bộ unit, e2e lock check xanh. E2e chạy ở CI của PR #50. Chạy thử trên Linux qua terminal giả lập với scrypt và `tar` thật: hai danh sách, mật khẩu không hiện, Ctrl+C lúc dừng app thì app chạy lại |
| 5b Dùng thử | 2026-12-24 | Bỏ qua: Cần UI: không |
| 6 Review | 2026-12-24 | Độc lập: reviewer (general-purpose đọc `.claude/agents/reviewer.md`, rà riêng bí mật và dữ liệu đang chạy): không thấy đường lộ bí mật; 1 must-fix (Ctrl+C lúc nén bị bỏ qua vì `tar.exe` không nhận), 1 should-fix (khoá chủ có thể rớt khỏi gói mà vẫn báo OK), 5 nit. Đã sửa hết, có test. advisor (audit cả chiến dịch): không có mục `chặn`; sửa trong lượt này: quay về Windows phải gỡ app trên Mac chứ không chỉ `stop`, dọn dữ liệu còn trên máy cũ, bước thử trên Mac trước khi dọn |
| 6b Có gì mới | 2026-12-24 | Không có note; orchestrator tự soạn theo file agent |
| GATE 4 | 2026-12-24 | Đóng theo quyền uỷ chiến dịch. Chưa thử trên máy thật: P1, P1b, P2, P7 |
| User duyệt | 2026-12-25 | Bốn điểm bảo mật tự chốt: khoá chủ hỏng vẫn đóng gói; thiếu thứ đã hứa thì dừng; lọc hai lớp phần để rõ; phần dở ở `pack-tmp`. Ghi ở ADR-0076, mục "Điểm bảo mật chốt khi triển khai" |
