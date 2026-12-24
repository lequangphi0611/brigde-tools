# Campaign mac-mini
- Trạng thái: đang chạy. Mục kế: 182.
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
| 3 | 182 deploy, rollback trên macOS | /feature | đang làm | |
| 4 | 180 khôi phục trên máy mới | /feature | chờ | |
| 5 | 183 đóng gói trên Windows | /feature | chờ | |

## Hẹn kế
Không hẹn giờ; xong story thì mở session mới cho story kế.

## Bàn giao cho 182
Đọc trước: spec 182 (nháp, chưa có kế hoạch implement: hoàn thiện spec trước), spec 179 mục "Cho 182", ADR-0075, ADR-0027.

- Khác biệt theo hệ điều hành: `domain/service-platform.ts` (thuần) và `infrastructure/platform-adapters.ts` (adapter). `deploy-service.ts`, `rollback-service.ts`, `release-switch.ts` còn dùng `path.win32` và chặn `platform !== "win32"`.
- `stopApp` chụp cây process trước khi dừng (`AppProcesses.capture`); deploy gọi chung hàm này nên được hưởng sẵn.
- Test macOS ở `*.darwin.test.ts`, chạy trên Linux. `service-chain.darwin.test.ts` ghép chuỗi thật với `fake-launchctl.mjs` (`spawn: true` chạy thật plist): mở rộng nó cho deploy và rollback.
- `docs/operations/macos.md` có mục "Cập nhật bản mới (tới khi có 182)": thay khi 182 xong. Hai dòng `unsupported_platform` của deploy ở `docs/operations/README.md` cũng vậy.
- Thứ tự sau đó: 180 trước 183, để không có lệnh tạo gói mà chưa khôi phục được.
- 183: thêm kiểm trên Linux "build từ đúng danh sách file trong gói" vì không có CI macOS.
- **CI đang đỏ sẵn trên `main`** từ lúc merge PR #49 (`549e7438`): `159-todo-free-board.spec.ts` "AC-7 Mép trên lệch đủ một dải tên", đỏ mọi lượt ở `main`, PR #47, #49, #50. Thuộc chiến dịch `todo`, không sửa ở đây. Story ở đây coi là đạt khi e2e chỉ đỏ đúng test này. Phỏng đoán, chưa kiểm: font trên CI làm dải tên cao hơn 48px mà test đặt cứng.
- E2e 092 "Banner tới giờ" đỏ ngẫu nhiên có sẵn trên `main`; sửa ở mục 3e-1 của `.claude/campaigns/todo.md`, không sửa ở đây.
- Số story và ADR (kiểm 2026-12-24): 170–178 và ADR-0070 đến 0073, migration 0048–0050 thuộc PR #47. ADR kế ở đây là 0076, migration kế 0051. Kiểm lại trên mọi PR đang mở trước khi thêm.

## Cần user xác nhận cuối chiến dịch
- 181: `ghHostRenamedFrom` chỉ cần khác rỗng, không kiểm định dạng, để điền lại được tên đã gõ nhầm.
- 179: `service.json` chép cả biến proxy của phiên cài (có thể chứa mật khẩu proxy), quyền file 0600.
- 179: node ghi lúc cài không còn thì lệnh `bridge-tools` dùng `node` của Terminal, để `status` và `uninstall` vẫn chạy được.
- 179: hướng dẫn macOS khuyên giữ FileVault và mở khoá bằng tay sau khi mất điện, thay vì tự đăng nhập.

## Việc user phải làm tay
- Ngay bây giờ (179 đã xong): mục "Thử sớm" của spec 179 trên Mac mini (không chặn chiến dịch).
- Sau 183: bảng M (spec 179, 182) và P (spec 180, 183).
