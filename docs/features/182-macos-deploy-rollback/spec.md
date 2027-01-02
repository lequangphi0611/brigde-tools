# 182 — Deploy và rollback trên macOS

- Trạng thái: done
- Tool: platform
- Context: CLI vận hành (`apps/app/src/cli/service/`), ngoài process app
- Cần UI: không
- Cỡ: S. Phụ thuộc 179

## User story
Là admin chạy app trên Mac mini, tôi muốn cập nhật bản mới và quay về bản cũ bằng cùng zip GitHub và cùng lệnh như trên Windows, để deploy trên Mac không phải học lại.

## Hành trình
Tải zip GitHub về `~/Downloads`, chạy `~/bridge-tools/bridge-tools deploy` hoặc bấm đúp lối tắt trên Desktop, trả lời `y`, thấy `[deploy] OK …`. Bản mới không lên thì bản cũ tự chạy lại.

## Acceptance criteria

```gherkin
Scenario: AC-1 Deploy và rollback từ zip GitHub
  Given đã cài và đang chạy trên macOS, có zip "brigde-tools*.zip" mới hơn trong ~/Downloads
  When chạy "<installRoot>/bridge-tools deploy"
  Then các bước, câu hỏi xác nhận, sao lưu DB, kiểm phiên bản, tự rollback và mã lỗi giống 020b
  And đường dẫn zip chỉ định phải bắt đầu bằng "/", ngược lại FAIL zip_path_not_absolute
  And "<installRoot>/bridge-tools rollback" hoạt động như 020b
  And hai lệnh chạy được khi phiên không có npm_execpath, miễn pnpm nằm trong PATH đã ghi lúc cài
  And pnpm lúc deploy nhận biến proxy và CA đã ghi lúc cài

Scenario: AC-1b Node đã ghi lúc cài không còn
  Given đường dẫn node trong service.json không còn file
  When chạy deploy hoặc rollback trên macOS
  Then FAIL node_missing, mã thoát 2, chưa hỏi, chưa ghi gì, app đang chạy không bị dừng

Scenario: AC-2 Hướng dẫn khi trình duyệt tự giải nén zip
  When đọc mục Deploy của docs/operations/macos.md và dòng zip_not_found trong bảng lỗi của file đó
  Then có cách nhận ra (trong Downloads chỉ có thư mục, không có zip) và cách tải lại đúng
  And có cách xử lý khi macOS chặn Terminal đọc Downloads, vì ca đó in cùng mã lỗi
  And lệnh deploy không có xử lý riêng cho hai ca này

Scenario: AC-3 Lối tắt trên Desktop
  When cài hoặc deploy xong trên macOS
  Then có "Deploy Bridge Tools.command" trên Desktop, bấm đúp thì mở Terminal và chạy deploy
  And không ghi được thì chỉ WARN desktop_shortcut_failed; uninstall chỉ xoá file đúng của mình

Scenario: AC-4 Windows không đổi
  When chạy toàn bộ test hiện có của deploy và rollback
  Then mọi khẳng định cũ vẫn đúng, không phải sửa
  And Linux vẫn báo unsupported_platform
```

## Thiết kế

### 1. Phần khác nhau giữa hai hệ điều hành
Mọi khác biệt nằm ở `ServicePlatform` (179) và bộ adapter; `deploy` và `rollback` không có nhánh riêng cho từng bước.

| Trường của `ServicePlatform` | Windows (giữ nguyên) | macOS |
|---|---|---|
| `isFullPath(p)` | Ổ đĩa kèm `\` hoặc UNC (chuyển từ `deploy-service.ts` sang) | Bắt đầu bằng `/` |
| `shortcut` | `Deploy Bridge Tools.cmd` | `Deploy Bridge Tools.command`, quyền 0755 |
| `shortcut.isOurs(text, root)` | `isOurDeployShortcut` | Có dòng đánh dấu và đúng dòng gọi, không phân biệt hoa/thường (APFS) |
| `packageEnv(phiên, service.env)` | `null`: pnpm nhận biến của phiên như hiện nay | Mục 3 |
| `checksNodePath` | `false` | `true` (AC-1b) |

- `deploy-service.ts` và `rollback-service.ts` lấy nền tảng bằng `servicePlatform(environment.platform)`; `null` thì `unsupported_platform` như cũ.
- `release-switch.ts` nhận `platform` tuỳ chọn trong `SwitchDeps` (mặc định Windows), truyền tiếp cho `stopApp`.

### 2. Adapter của macOS
| Port | Cách làm |
|---|---|
| `UserFolders` | `<home>/Downloads`, `<home>/Desktop`; thư mục không có thì `null` |
| `ZipArchive` | `/usr/bin/env LC_ALL=en_US.UTF-8 /usr/bin/tar`, cùng đối số với Windows. Đặt locale vì bsdtar báo lỗi với tên file ngoài ASCII khi locale là C (vd qua SSH); hôm nay repo không có tên file như vậy |
| `PackageManager` | Không có `npm_execpath` hợp lệ: `/usr/bin/env pnpm <đối số cố định>`. Không thấy pnpm thì mã thoát 127 |

`platformAdapters` trả thêm `zip`.

### 3. Biến môi trường của pnpm lúc deploy
Bấm đúp lối tắt hoặc mở Terminal mới có thể thiếu PATH và proxy của phiên đã cài. Trên macOS, `deploy` chạy pnpm với biến của phiên, phủ bằng `service.json.env`; riêng `PATH` là PATH đã ghi rồi tới PATH của phiên. Port `PackageManager.install/build` nhận thêm tham số tuỳ chọn `env`; Windows không truyền.

### 4. `node_missing`
Script `bridge-tools` trên macOS tự dùng `node` của Terminal khi node đã ghi không còn (179), nên `deploy` vẫn chạy được, nhưng launcher thì không: dừng app xong là không chạy lại được, kể cả bản cũ. Vì vậy kiểm `service.json.nodePath` ngay sau `task_disabled`. Windows không cần: `bridge-tools.cmd` không chạy được khi thiếu node.

### 5. Chờ launchd dừng job
`end` chờ pid của job biến mất, tối đa 2 giây. Nếu không, `run` ngay sau đó có thể thấy job cũ còn đang chạy và bỏ qua lệnh chạy, làm deploy báo `start_timeout` oan.

### 6. Lối tắt
```sh
#!/bin/sh
# bridge-tools-deploy-shortcut
'<installRoot>/bridge-tools' deploy
echo
printf 'Nhấn Enter để kết thúc. '
read -r _
```
Ghi sau khi cài xong và sau mỗi lần deploy thành công, như Windows. `uninstall` xoá khi `isOurs`.

## Khoá bằng gì
| AC | Trên Linux | Chỉ kiểm được trên Mac |
|---|---|---|
| AC-1, 1b | unit với fake ở `deploy-service.darwin.test.ts`, `rollback-service.darwin.test.ts`; adapter ở `platform-adapters.darwin.test.ts`; chuỗi thật ở `service-chain.darwin.test.ts` (use case, launcher, `ps`, HTTP, SQLite thật; `launchctl`, `tar`, pnpm, app giả) | M6, M7 |
| AC-2 | soát ở bước review | M6 |
| AC-3 | unit; **chạy thật** file `.command` bằng `/bin/sh` | M6 |
| AC-4 | test có sẵn của Windows, không file nào bị sửa | – |

Test có sẵn của **macOS** (179) khẳng định "chưa có lối tắt, chưa có Downloads" thì được sửa theo AC-3; đó là phần 179 ghi rõ để lại cho 182. Không có e2e: không đổi màn hình nào.

### Bảng kiểm trên Mac mini thật
| # | Làm | Mong đợi |
|---|---|---|
| M6 | Deploy zip tải bằng Safari và bằng Chrome, một lần gõ lệnh và một lần bấm đúp lối tắt | AC-1, AC-2, AC-3. Zip lấy từ nhánh đã có 182. Ghi lại mọi hộp thoại hỏi quyền Downloads, Desktop; giờ `downloaded=` có đúng lúc tải không; Safari có tự giải nén không |
| M7 | Rollback ngay sau deploy | Về bản trước, dữ liệu còn đủ |

## Quyết định
- Theo ADR-0075: dùng lại toàn bộ use case của 020b, chỉ thay adapter. Giải nén bằng `/usr/bin/tar`.
- Giữ AC-3 (lối tắt): khuôn có sẵn từ Windows, thêm ít code.
- pnpm tìm theo PATH đã ghi thay vì ghi sẵn đường dẫn pnpm: đường dẫn đó thường có số phiên bản, vỡ khi nâng cấp (cùng lý do với 020b).
- `<installRoot>/bridge-tools` không được deploy ghi lại, như Windows: đổi mẫu file này thì phải cài lại.
- Safari tự giải nén zip tải về là mặc định đã biết của macOS (Cần kiểm chứng: M6). Chỉ ghi hướng dẫn, không thêm code nhận biết.

## Hiệu năng
- Cỡ dữ liệu: sao lưu DB như bản Windows, không thêm lần chép nào.
- Request, hệ ngoài: chỉ `pnpm install` tải gói; không gọi GitHub, Jira, Slack.
- Gọi AI: không.
- Chờ quá 1 giây: cùng các bước và hạn với Windows (`pnpm` 15 phút, giải nén 10 phút, chờ app lên 60 giây); bản mới không lên thì tự về bản cũ. Chưa đo trên Mac thật (M6, M7).

## Ngoài phạm vi
Deploy từ thư mục đã giải nén, `git pull`, tự tải bản mới. Tự sửa `nodePath` khi node đổi chỗ (cài lại).

## Tác động domain
Không aggregate, event, migration. Thuật ngữ "Zip phát hành" và "Lối tắt deploy" thêm phần macOS; ADR-0075 thêm mục "Bổ sung 182".

## Kế hoạch implement
Mỗi bước một commit; sau mỗi bước `pnpm typecheck` và test của `apps/app/src/cli`, `scripts/service` xanh.

1. **Hàm thuần.** `deploy-shortcut.ts` bản macOS (test chạy thật bằng `/bin/sh`), `darwinPackageEnv`, các trường mới của `ServicePlatform`.
2. **Adapter.** `TarZipArchive` dùng chung, `MacUserFolders`, nhánh pnpm của macOS, `env` của `RunProcess`, `end` chờ job dừng, `platformAdapters` trả `zip`.
3. **`deploy` và `rollback`.** Đường dẫn, `isFullPath`, `node_missing`, `packageEnv`, `release-switch`. AC-1, 1b, 4.
4. **Lối tắt lúc cài và gỡ.** AC-3.
5. **Chuỗi thật trên Linux.** install → deploy → rollback → deploy bản hỏng (tự rollback) → uninstall.
6. **Tài liệu.** `docs/operations/macos.md`, hai dòng `unsupported_platform` ở `docs/operations/README.md`, bảng M trong `docs/spikes/diagnose.md`, ADR-0075, `operations.md`. AC-2.

**Cắt được nếu cần:** AC-3, là thứ cắt đầu tiên của cả đợt.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-24 | Spec draft, 4 AC, tách từ 179 |
| 1b Tư vấn | 2026-12-24 | advisor (solution): zip bị tự giải nén chỉ cần hướng dẫn, lối tắt Desktop là thứ cắt đầu tiên; quyết theo khuyến nghị. Chưa qua GATE 1 |
| 1c Hoàn thiện | 2026-12-24 | Spec đầy đủ sau 179: thiết kế, 6 bước. Thêm AC-1b (`node_missing`) vì `bridge-tools` của 179 chạy được cả khi node đã ghi không còn. Chuyển hướng dẫn AC-2 sang `docs/operations/macos.md`, nơi 179 đã đặt hướng dẫn macOS |
| GATE 1 | 2026-12-24 | Orchestrator duyệt theo quyền uỷ chiến dịch |
| 2, 3 Design, e2e | 2026-12-24 | Bỏ qua: không đổi màn hình nào |
| 4 Implement | 2026-12-24 | Bước 1, 2, 4: `08e7c16b`; bước 3: `edf39edd`; bước 5: `724d97a3`; bước 6: docs. Test chuỗi có ca bản hỏng đã nâng schema và ghi DB: DB về đúng như trước khi deploy |
| 5 Verify | 2026-12-24 | Tại chỗ: typecheck, unit, e2e lock check xanh (6 test ngoài CLI `service` quá hạn 5 giây khi chạy ba phần song song, chạy riêng thì xanh). E2e chạy ở CI của PR #50. AC-4: không file test Windows nào bị sửa |
| 5b Dùng thử | 2026-12-24 | Bỏ qua: Cần UI: không |
| 6 Review | 2026-12-24 | Độc lập: reviewer: APPROVE, 0 must-fix, 2 should-fix (tài liệu), 4 nit; đã sửa hết ở `7bbe1021`. advisor (review): bỏ qua, giải pháp đã tư vấn ở 1b và diff không lệch ADR-0075 |
| 6b Có gì mới | 2026-12-24 | Không có note; orchestrator tự soạn theo file agent |
| GATE 4 | 2026-12-24 | Đóng theo quyền uỷ chiến dịch. Chưa thử trên Mac thật: M6, M7 |
| User duyệt | 2026-12-25 | Điểm bảo mật tự chốt: `pnpm` lúc deploy nhận proxy, CA từ `service.json`. Ghi ở ADR-0075, mục "Điểm bảo mật chốt khi triển khai" |
