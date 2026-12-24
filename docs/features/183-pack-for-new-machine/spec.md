# 183 — Đóng gói app trên Windows để chuyển máy

- Trạng thái: draft (kế hoạch implement viết khi tới lượt)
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

Scenario: AC-5 Đóng gói lỗi thì máy cũ chạy tiếp
  Given một bước sau khi dừng app bị lỗi (DB hỏng, ổ đầy, tạo file gói lỗi)
  When lệnh kết thúc
  Then app được chạy lại, tác vụ không bị tắt, in "[pack] FAIL step=<bước> restart=<ok|failed>"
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

Khoá bằng unit (fake) cho AC-1 đến AC-6; AC-1b quét file gói thật trong integration; cộng integration khứ hồi `pack` rồi `restore` trên thư mục tạm; AC-7, AC-8 bằng bảng kiểm và bước review. Không có e2e.

### Bảng kiểm trên máy thật
| # | Máy | Làm | Mong đợi |
|---|---|---|---|
| P1 | Windows | `pack` | AC-1, AC-2; `tar.exe` tạo được `.tar.gz`; lệnh in ra dán được nguyên dòng |
| P2 | Windows | Đăng nhập lại | App không tự chạy |
| P4 | Mac | Khôi phục gói vừa tạo | 180, bảng P3 đến P6 |
| P7 | Cả hai | Tắt app trên Mac, bật lại Windows | AC-7 |

## Quyết định
- Theo ADR-0074. Tác vụ bị tắt (disable), không bị gỡ, để quay về chỉ cần bật lại.
- Danh sách cho phép của phần để rõ: `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `apps`, `packages`, `scripts`, `config/claude-cli.example.json`. Trong đó vẫn loại `*.local.json`, `.env*`, `.claude`, `node_modules`, bản build, log và file DB. Thêm thư mục gốc mới mà build cần thì phải thêm vào danh sách; không có CI macOS nên cần một kiểm chạy được trên Linux: dựng cây chỉ gồm danh sách này, `pnpm install --frozen-lockfile` rồi `pnpm build` phải qua.
- File để ở Downloads, không ở Desktop, vì Desktop trên máy công ty có thể đồng bộ lên OneDrive.

## Ngoài phạm vi
- Đóng gói trên macOS, đóng gói thử khi app vẫn chạy, tự chép gói sang Mac, chọn bỏ bớt phần.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-24 | Spec draft, 8 AC, tách khỏi 180 |
| 1b Tư vấn | 2026-12-24 | advisor (solution): phần để rõ theo danh sách cho phép, lệnh in ra có kiểm SHA-256, niêm phong thẳng app.db nên không có bản rõ tạm, giữ hai khoá, tắt tác vụ sau cùng; quyết theo khuyến nghị. Chưa qua GATE 1 |
