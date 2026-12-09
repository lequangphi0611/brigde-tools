# Campaign share-members
- Mục tiêu: chia sẻ Bridge Tools cho member và quản lý member, tới mở truy cập LAN (032).
- Quyền uỷ: toàn bộ — orchestrator tự duyệt mọi GATE của skill con, kể cả `pnpm e2e:lock`.
- Khoảng chờ giữa story: 90 phút (giãn mức dùng)
- Nhánh: claude/ecstatic-ritchie-q8jqkf · PR: không; cuối chiến dịch hỏi gộp/tách
- Điều kiện dừng: verify đỏ 3 vòng; cần đổi hành vi ngoài quyền uỷ; tới 032 khi bảng kiểm Windows chưa chạy.

## Thứ tự
| # | Mục | Skill | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | 029 | /feature | ✅ | c4db6eb |
| 2 | 030 | /feature | ✅ | 3a11a66 |
| 3 | 058 | /feature | ✅ | 923410c |
| 4 | 060 | /feature | ✅ | 6456e62 |
| 5 | 059 | /feature | ✅ | 1ee995d |
| 6 | replan platform | /roadmap replan | ✅ | 1834aa4 |
| 7 | 061 | /feature | ✅ | c05d22b |
| 8 | 033 | /feature | ✅ | c65bb6d |
| 9 | 063 | /feature | ✅ | c9dbdae |
| 10 | 062 | /feature | ✅ | 96744c7 |
| 11 | 031 | /feature | ✅ | 0eb28e4 |
| 12 | 052 | /feature | đang làm | |
| 13 | 032 | /feature | chờ (cần user: bảng kiểm Windows) | |

## Hẹn kế
2026-12-09 17:46 UTC (00:46 VN 10/12) · trig_01KrS2euMJr2uYQz1qdCULCk · `/campaign resume share-members`

## Cần user xác nhận cuối chiến dịch
- 033: relock e2e AC-16 (chỉ thêm fixture harness).
- 033: tách phần nhiều admin sang 062.
- 063: thêm story sau khi user xem ảnh 033; relock e2e 033; ngưỡng thẻ 1199px thay 720px.
- 061: sửa thêm `/projects/new` (member không poll `/api/status`).
- 062: relock 063 AC-5 (thêm `member-promote`); relock 062 AC-15 (`body.role` → `body.user.role`, sửa đường dẫn trường).
- 062: `NoAccessPage` luôn có `data-tool`; rủi ro chấp nhận: mọi admin ngang quyền, lối thoát cuối là CLI `user reset-password`.
- 031: `/api/onboarding` + `/api/unread` chỉ admin; member đọc state trung tính; title dòng backlog chỉ có mốc là link với member; domain được import kernel `shared/project-scope.ts` (ghi vào luật).
- 031: phát hiện lỗi có sẵn ngoài phạm vi — header Backlog chật (nhãn "Tìm issue" sát phụ đề) ở cả admin; đề xuất `/bugfix` riêng.

## Việc user phải làm tay
- Bảng kiểm Windows gom: 029 AC-30, 030 AC-22, 058 AC-24, 060 AC-23, 059 AC-23, 033 AC-25 (+063: Escape hai lần, Tab trong hộp thoại, font Segoe) — trước 032.
