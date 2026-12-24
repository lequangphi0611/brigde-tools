# Campaign mac-mini
- Trạng thái: đang chạy, đang làm 180.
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
| 4 | 180 khôi phục trên máy mới | /feature | chờ | |
| 5 | 183 đóng gói trên Windows | /feature | chờ | |

## Hẹn kế
Không hẹn giờ; xong story thì mở session mới cho story kế.

## Bàn giao cho 180
Đọc trước: spec 180 (nháp, chưa có kế hoạch implement: hoàn thiện spec trước), ADR-0074 (Proposed), spec 179 và 182 mục Thiết kế, ADR-0075. 180 gồm cả định dạng gói (ghi lẫn đọc), 183 dùng lại.

- Dùng lại: `InstallService` (nhận `environment` tiêm vào), `StartService`, `PnpmPackageManager` (nhận `env`), `SqliteDatabaseBackup`, `NodeDirLock`, `NodeInstallFiles.writeText(…, mode)`. Khác biệt theo hệ điều hành ở `domain/service-platform.ts` và `infrastructure/platform-adapters.ts`.
- `install` không đọc `service.json` cũ: cổng, `APP_DATA_DIR` phải truyền rõ. Lệnh cài đòi `npm_execpath`; `setup-mac.sh` phải gọi qua pnpm.
- Lệnh cài chép PATH, CA, proxy của phiên chạy nó vào `service.json` (0600), nên `setup-mac.sh` phải chạy trong Terminal thường.
- Test macOS ở `*.darwin.test.ts`, chạy trên Linux. `service-chain.darwin.test.ts` có sẵn `makeMac()` (máy Mac giả, SQLite thật, launchd, tar, pnpm, app giả): dùng cho AC-2 và AC-8. Fake posix: `testing/setup-darwin.ts`.
- Test có sẵn của Windows không được sửa.
- Thư mục tạm bị loại khỏi PATH đã ghi (`durablePathDirs`): test cần công cụ ở `/tmp` thì sửa `service.json` như test chuỗi của 182.
- Thứ tự sau đó: 180 trước 183, để không có lệnh tạo gói mà chưa khôi phục được.
- 183: thêm kiểm trên Linux "build từ đúng danh sách file trong gói" vì không có CI macOS.
- **CI đang đỏ sẵn trên `main`** từ lúc merge PR #49 (`549e7438`): `159-todo-free-board.spec.ts` "AC-7 Mép trên lệch đủ một dải tên". Thuộc chiến dịch `todo`, không sửa ở đây. Story ở đây coi là đạt khi e2e chỉ đỏ đúng test này. "AC-9 Đăng xuất rồi người khác đăng nhập" của file đó và e2e 092 "Banner tới giờ" đỏ ngẫu nhiên, cũng của `todo`.
- Số story và ADR (kiểm lại 2026-12-24): 170–178, ADR-0070 đến 0073, migration 0048–0050 thuộc PR #47. ADR kế ở đây là 0076, migration kế 0051; 182 không dùng số mới. Kiểm lại trên mọi PR đang mở trước khi thêm.

## Cần user xác nhận cuối chiến dịch
- 181: `ghHostRenamedFrom` chỉ cần khác rỗng, không kiểm định dạng, để điền lại được tên đã gõ nhầm.
- 179: `service.json` chép cả biến proxy của phiên cài (có thể chứa mật khẩu proxy), quyền file 0600.
- 179: node ghi lúc cài không còn thì lệnh `bridge-tools` dùng `node` của Terminal, để `status` và `uninstall` vẫn chạy được.
- 179: hướng dẫn macOS khuyên giữ FileVault và mở khoá bằng tay sau khi mất điện, thay vì tự đăng nhập.
- 182: node đã ghi lúc cài không còn thì `deploy`, `rollback` trên Mac dừng ở `node_missing` trước khi đụng tới app (thêm AC-1b), vì dừng app xong sẽ không chạy lại được.
- 182: pnpm lúc deploy trên Mac tìm theo PATH đã ghi lúc cài rồi mới tới PATH của Terminal, và nhận proxy, CA từ `service.json`.
- 182: giữ lối tắt Desktop (thứ lộ trình cho phép cắt đầu tiên), vì khuôn có sẵn từ Windows.
- 182: Safari tự giải nén zip và macOS chặn đọc Downloads chỉ có hướng dẫn, không có mã lỗi riêng.

## Việc user phải làm tay
- Ngay bây giờ (179 đã xong): mục "Thử sớm" của spec 179 trên Mac mini (không chặn chiến dịch).
- Sau 183: bảng M (spec 179, 182) và P (spec 180, 183).
