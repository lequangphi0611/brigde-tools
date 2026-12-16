# Campaign member-self-serve
- Mục tiêu: làm xong epic `docs/product/epics/member-self-serve.md` (113 → 054b): worklog có description, key app làm key chung, member Dịch / mở issue bằng URL / thêm–gỡ board, sub-issue một panel.
- Quyền uỷ: toàn bộ — orchestrator tự duyệt mọi GATE của /feature, kể cả `pnpm e2e:lock` và re-lock e2e do các quyết định đã chốt ở epic (danh sách mục 9 của epic); mọi quyết định tự lấy ghi 1 dòng vào "Cần user xác nhận cuối chiến dịch". Không uỷ: đổi quyết định sản phẩm đã chốt ở epic, tách story làm đổi số đã duyệt (vd 120 → 120a/120b) mà chưa hỏi.
- Khoảng chờ giữa story: 0
- Nhánh: claude/clever-wright-5uj7vv · PR: gộp một PR cuối chiến dịch (user chốt 2026-12-16)
- Điều kiện dừng: verify đỏ 3 vòng; cần đổi hành vi ngoài quyền uỷ; mục "Cần user trước khi chạy" chưa có trả lời khi tới story đó; tới mục user làm tay (053) mà chưa có kết quả.

## Thứ tự
| # | Mục | Skill | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | 113 description worklog | /feature | chờ | |
| 2 | 114 key app làm key chung | /feature | chờ | |
| 3 | 115 phạm vi key chung | /feature | chờ | |
| 4 | 116 member Dịch | /feature | chờ | |
| 5 | 117 member mở issue bằng URL | /feature | chờ | |
| 6 | 118 member thêm board | /feature | chờ (cần user: mục 13.1 của epic) | |
| 7 | 119 tự cấp + board hạn chế | /feature | chờ | |
| 8 | 120 gỡ board + sửa quy tắc đóng | /feature | chờ | |
| 9 | 053 spike sub-issue | tay (user, Windows) | chờ (cần user chạy `github-check`) | |
| 10 | 054a quan hệ cha/con | /feature | chờ (sau 053) | |
| 11 | 054b panel cha ↔ con | /feature | chờ | |

## Hẹn kế
Không (khoảng chờ 0).

## Cần user trước khi chạy
- 118: xác nhận member được thêm bất kỳ board nào `gh` của admin đọc được (epic mục 13.1).
- 119: nếu chuông admin vượt cỡ → dùng cột "Thêm bởi / Tự cấp" trên màn project, chuông để sau (epic mục 13.3).
- 120: nếu analyst thấy L → tách 120a/120b (epic mục 13.2).

## Cần user xác nhận cuối chiến dịch
- (trống)

## Việc user phải làm tay
- 053: chạy spike trên Windows, gõ lại các dòng mã/số.
- Bảng kiểm Windows của từng story (nếu có).
