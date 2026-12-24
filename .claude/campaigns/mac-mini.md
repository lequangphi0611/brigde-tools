# Campaign mac-mini
- Mục tiêu: chuyển máy chạy app từ Windows sang Mac mini bằng một lệnh ở mỗi máy (app, DB, bí mật, log), sau đó deploy trên Mac; Windows giữ nguyên. Lộ trình: `docs/product/roadmap.md`, mục "Chuyển sang Mac mini".
- Quyền uỷ: **toàn bộ** (user chốt 2026-12-24): tự duyệt spec, test, review; commit và push lên nhánh chiến dịch. Không tự tạo hay merge PR. Nhóm "Phải hỏi user" của `/advise` vẫn dừng hỏi, trừ các điểm đã chốt dưới đây.
- Đã chốt (user 2026-12-24): gói mã hoá bằng mật khẩu, có khoá chủ đi cùng DB (ADR-0074); gói không mang token `gh`; `ghHost` trong `config.json`, không UI; đóng gói xong thì app Windows dừng hẳn; đổi máy chủ GitHub khi DB có dữ liệu thì từ chối chạy; **không có CI macOS** (Mac mini là máy công ty).
- Nhịp: tự động, chờ 0 phút (chạy liền)
- Nhánh: `claude/clever-johnson-gjotg9` · PR: không tự tạo; cuối chiến dịch hỏi gộp/tách
- Điều kiện dừng: verify đỏ 3 vòng; cần đổi e2e đã khoá hoặc hành vi trên Windows; dependency mới.

## Thứ tự
| # | Mục | Skill | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | 181 `ghHost` trong `config.json` | /feature | đang làm | |
| 2 | 179 cài và chạy nền trên macOS | /feature | chờ | |
| 3 | 182 deploy, rollback trên macOS | /feature | chờ | |
| 4 | 180 khôi phục trên máy mới | /feature | chờ | |
| 5 | 183 đóng gói trên Windows | /feature | chờ | |

## Hẹn kế
Không hẹn, chạy liền.

## Cần user xác nhận cuối chiến dịch

## Việc user phải làm tay
- Sau 179: mục "Thử sớm" của spec 179 trên Mac mini (không chặn chiến dịch).
- Sau 183: bảng M (spec 179, 182) và P (spec 180, 183).
