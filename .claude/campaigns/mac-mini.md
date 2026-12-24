# Campaign mac-mini
- Trạng thái: đang chạy. Mục kế: 183.
- Mục tiêu: chuyển máy chạy app từ Windows sang Mac mini bằng một lệnh ở mỗi máy (app, DB, bí mật, log), sau đó deploy trên Mac; Windows giữ nguyên. Lộ trình: `docs/product/roadmap.md`, mục "Chuyển sang Mac mini".
- Quyền uỷ: **toàn bộ** (user chốt 2026-12-24): tự duyệt spec, test, review; commit và push lên nhánh chiến dịch. Không tự tạo hay merge PR. Nhóm "Phải hỏi user" của `/advise` vẫn dừng hỏi, trừ các điểm đã chốt dưới đây.
- Bổ sung (user 2026-12-24, 23:22 giờ VN): "Cho phép mọi quyền. Tôi k online được nên bạn cứ làm. Cuối chiến dịch báo lại tôi bạn đã chốt phương án nào là được". Tức là: được `pnpm install` theo lockfile, tự chọn trong phạm vi chiến dịch rồi ghi vào "Cần user xác nhận". Merge vào `main`, deploy, xoá dữ liệu, đổi cài đặt repo vẫn chờ user.
- Quyền khoá e2e (user 2026-12-24): được tự chạy `pnpm e2e:lock` cho e2e mới và khi phải sửa e2e đã khoá để phục vụ story của chiến dịch này; commit khoá riêng, ghi từng chỗ sửa vào "Cần user xác nhận cuối chiến dịch". Chỉ khoá bằng lệnh đó, không sửa tay `e2e/specs.lock.json`. Không gồm e2e 092 (thuộc chiến dịch `todo`, user muốn xem trước khi khoá).
- Đã chốt (user 2026-12-24): gói mã hoá bằng mật khẩu, có khoá chủ đi cùng DB (ADR-0074); gói không mang token `gh`; `ghHost` trong `config.json`, không UI; đóng gói xong thì app Windows dừng hẳn; đổi máy chủ GitHub khi DB có dữ liệu thì từ chối chạy; **không có CI macOS** (Mac mini là máy công ty).
- Nhịp: mỗi story một session mới, chạy nối nhau không chờ (user 2026-12-24)
- Nhánh: PR #50 (`claude/clever-johnson-gjotg9`) chưa merge thì làm trên nhánh đó; merge rồi thì tạo nhánh mới từ `main` và ghi tên vào dòng này. PR kế: không tự tạo, hỏi user.
- Điều kiện dừng: verify đỏ 3 vòng; cần đổi hành vi người dùng đang có (gồm cách chạy trên Windows); dependency mới.

## Thứ tự
| # | Mục | Skill | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | 181 `ghHost` trong `config.json` | /feature | ✅ | 5b58abf8 |
| 2 | 179 cài và chạy nền trên macOS | /feature | ✅ | 4a2c7a45 |
| 3 | 182 deploy, rollback trên macOS | /feature | ✅ | 7bbe1021 |
| 4 | 180 khôi phục trên máy mới | /feature | ✅ | 648b6760 |
| 5 | 183 đóng gói trên Windows | /feature | đang làm | |

## Hẹn kế
Không hẹn giờ; xong story thì mở session mới cho story kế.

## Bàn giao cho 183
Đọc trước: spec 183 (nháp, chưa có kế hoạch implement: hoàn thiện spec trước), spec 180 mục Thiết kế (bố cục gói, bảng tên phần), ADR-0074.

- Phía ghi gói đã có: `writeMovePackage` (`infrastructure/move-package/move-package-writer.ts`) niêm phong từng phần thẳng từ file gốc, ghi `data/` rồi `manifest.json`. 183 lo phần còn lại: chép mã nguồn vào `source/` theo danh sách cho phép, chép `scripts/service/setup-mac.sh` ra gốc gói, dừng app, gom phần, nén `.tar.gz`, in lệnh, tắt tác vụ.
- `origin.json`: `masterKeyId` lấy bằng `FileMasterKeyStore.read()`, `networkEnv` là các tên trong `NETWORK_ENV_NAMES` đang đặt trên máy (chỉ tên). Log chỉ nhận tên hợp `logPartName`; tên khác thì bỏ qua kèm WARN.
- Gói phải có `app.db` (đã gộp WAL), `config.json`, `service.json`; thiếu thì `restore` báo `package_corrupt`. `pack` nên báo rõ trước khi dừng app.
- Nên kiểm lúc đóng gói những thứ `restore` sẽ từ chối, để không phải quay lại máy cũ: `config.json` sau `restoredAppConfig` qua được `loadAppConfig` và có `ghHost`; cổng hợp lệ; phiên bản DB không cao hơn migration trong release.
- `claude-cli.json` là file cấu hình đang dùng (`claudeCliConfig` của `config.json`, không có thì `config/claude-cli.local.json` của release). `claude-settings.json` là file mà `--settings` trỏ tới, nếu có.
- Mật khẩu: dùng lại `TtyPassphrasePrompt` (kiểm lại trên Terminal của Windows), thêm luật tối thiểu 12 ký tự và gõ hai lần. Test dùng `fastKey` ở `testing/move-package-fixture.ts` để khỏi chạy scrypt thật.
- Test khứ hồi: `restore-chain.darwin.test.ts` với `makeMac` (`testing/fake-mac.ts`); thay `makeMovePackage` bằng `pack` thật.
- "Build từ đúng danh sách file trong gói": đã chạy tay một lần trên Linux với danh sách trong spec 183 (`git archive` các mục đó, `pnpm install`, `pnpm build`, app chạy). 183 cần test tự động cho việc này.
- `docs/operations/macos.md` mục "Chuyển từ máy khác sang" đang ghi `pack` chưa có: sửa khi xong. `docs/spikes/diagnose.md` có bảng P3 đến P6; 183 thêm P1, P2, P7.
- Test có sẵn của Windows không được sửa.
- **CI đang đỏ sẵn trên `main`** từ lúc merge PR #49 (`549e7438`): `159-todo-free-board.spec.ts` "AC-7 Mép trên lệch đủ một dải tên". Thuộc chiến dịch `todo`, không sửa ở đây. Story ở đây coi là đạt khi e2e chỉ đỏ đúng test này. "AC-9 Đăng xuất rồi người khác đăng nhập" của file đó và e2e 092 "Banner tới giờ" đỏ ngẫu nhiên, cũng của `todo`.
- Số story và ADR (kiểm lại 2026-12-24): 170–178, ADR-0070 đến 0073, migration 0048–0050 thuộc PR #47. ADR kế ở đây là 0076, migration kế 0051; 180 không dùng số mới. Kiểm lại trên mọi PR đang mở trước khi thêm.

## Cần user xác nhận cuối chiến dịch
- 181: `ghHostRenamedFrom` chỉ cần khác rỗng, không kiểm định dạng, để điền lại được tên đã gõ nhầm.
- 179: `service.json` chép cả biến proxy của phiên cài (có thể chứa mật khẩu proxy), quyền file 0600.
- 179: node ghi lúc cài không còn thì lệnh `bridge-tools` dùng `node` của Terminal, để `status` và `uninstall` vẫn chạy được.
- 179: hướng dẫn macOS khuyên giữ FileVault và mở khoá bằng tay sau khi mất điện, thay vì tự đăng nhập.
- 182: node đã ghi lúc cài không còn thì `deploy`, `rollback` trên Mac dừng ở `node_missing` trước khi đụng tới app (thêm AC-1b), vì dừng app xong sẽ không chạy lại được.
- 182: pnpm lúc deploy trên Mac tìm theo PATH đã ghi lúc cài rồi mới tới PATH của Terminal, và nhận proxy, CA từ `service.json`.
- 182: giữ lối tắt Desktop (thứ lộ trình cho phép cắt đầu tiên), vì khuôn có sẵn từ Windows.
- 182: Safari tự giải nén zip và macOS chặn đọc Downloads chỉ có hướng dẫn, không có mã lỗi riêng.
- **180, bảo mật, ngoài ADR-0074 (Proposed):** biến có tên là token hay mật khẩu trong `service.json` cũ không được mang sang, chỉ báo tên.
- 180, bảo mật: từ lúc nhận dữ liệu tới khi app chạy, `restore.json` trong thư mục dữ liệu giữ cấu hình Claude CLI (có thể có token), quyền 0600, để chạy lại không phải nhập mật khẩu; xong thì rút gọn.
- 180: máy đã có bản cài khác thì dừng ở `already_installed` kèm lệnh gỡ, không tự gỡ.
- 180: sai mật khẩu và phần kiểm bị hỏng không phân biệt được, cùng báo `passphrase_invalid` kèm gợi ý file có thể hỏng.
- 180: không có `claude` trên Mac thì cấu hình Claude CLI không được ghi; thêm sau phải tạo tay.
- 180: mang theo file `--settings` của Claude CLI (thứ spec cho phép cắt).

## Việc user phải làm tay
- Ngay bây giờ (179 đã xong): mục "Thử sớm" của spec 179 trên Mac mini (không chặn chiến dịch).
- Sau 183: bảng M (spec 179, 182) và P (spec 180, 183).
