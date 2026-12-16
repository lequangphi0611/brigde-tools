# Campaign member-self-serve
- Mục tiêu: làm xong epic `docs/product/epics/member-self-serve.md` (113 → 054b): worklog có description, key app làm key chung, member Dịch / mở issue bằng URL / thêm–gỡ board, sub-issue một panel.
- Quyền uỷ: toàn bộ — orchestrator tự duyệt mọi GATE của /feature, kể cả `pnpm e2e:lock` và re-lock e2e do các quyết định đã chốt ở epic (danh sách mục 9 của epic); mọi quyết định tự lấy ghi 1 dòng vào "Cần user xác nhận cuối chiến dịch". Không uỷ: đổi quyết định sản phẩm đã chốt ở epic, tách story làm đổi số đã duyệt (vd 120 → 120a/120b) mà chưa hỏi.
- Khoảng chờ giữa story: 0
- Nhánh: claude/clever-wright-5uj7vv · PR: gộp một PR cuối chiến dịch (user chốt 2026-12-16)
- Điều kiện dừng: verify đỏ 3 vòng; cần đổi hành vi ngoài quyền uỷ; mục "Cần user trước khi chạy" chưa có trả lời khi tới story đó; tới mục user làm tay (118s, 053) mà chưa có kết quả — khi đó chạy tiếp mục kế không phụ thuộc nếu có.

## Thứ tự
| # | Mục | Skill | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | 113 description worklog | /feature | chờ | |
| 2 | 114 key app làm key chung | /feature | chờ | |
| 3 | 115 phạm vi key chung | /feature | chờ | |
| 4 | 116 member Dịch | /feature | chờ | |
| 5 | 117 member mở issue bằng URL | /feature | chờ | |
| 6 | 118s spike quyền GHES của member | tay (user, Windows) | chờ (cần user chạy spike) | |
| 7 | 118 member thêm board | /feature | chờ (sau 118s) | |
| 8 | 120a màn project + gỡ board | /feature | chờ | |
| 9 | 119 tự cấp (có quyền GHES) + board hạn chế | /feature | chờ | |
| 10 | 120b sửa quy tắc đóng | /feature | chờ | |
| 11 | 053 spike sub-issue | tay (user, Windows) | chờ (cần user chạy `github-check`) | |
| 12 | 054a quan hệ cha/con | /feature | chờ (sau 053) | |
| 13 | 054b panel cha ↔ con | /feature | chờ | |

## Hẹn kế
Không (khoảng chờ 0).

## Cần user trước khi chạy
- (đã trả lời mục 13 của epic, 2026-12-16)

## Cần user xác nhận cuối chiến dịch
- (trống)

## Việc user phải làm tay
- 053, 118s: chạy spike trên Windows, gõ lại các dòng mã/số (118s chặn 118; 053 chặn 054a).
- Bảng kiểm Windows của từng story (nếu có).
