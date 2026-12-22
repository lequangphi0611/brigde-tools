# Campaign release-notes
- Mục tiêu: làm xong epic release-notes (docs/product/epics/release-notes.md), story 122–129; kiểm M1 trên máy thật sau khi xong.
- Quyền uỷ: toàn bộ — tự duyệt mọi GATE của /feature (spec, design, e2e, `pnpm e2e:lock`, review); quyết định đáng chú ý ghi vào "Cần user xác nhận".
- Khoảng chờ giữa story: không (user 2026-12-22 10:19 UTC: "Chạy liên tục luôn"; trước đó 60 phút)
- Nhánh: claude/admiring-turing-7sgjy6 · PR: #40 (draft, tạo 2026-12-16 theo yêu cầu user); cuối chiến dịch cập nhật mô tả + chuyển ready
- Điều kiện dừng: verify đỏ 3 vòng; cần đổi hành vi đã khoá ngoài epic; story cần tách/thêm ngoài epic; AC bất khả thi.
- Story người dùng ngoài epic tới PR trước khi 123 merge → soạn nháp bù (GATE 3).

## Thứ tự
| # | Mục | Skill | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | 122 | /feature | ✅ | e7695c89 |
| 2 | 123 | /feature | ✅ | db805cde |
| 3 | 125 | /feature | ✅ | 68e1efb |
| 4 | 124 | /feature | ✅ | c3e60a6 |
| 5 | 126 | /feature | chờ | |
| 6 | 127 | /feature | chờ | |
| 7 | 128 | /feature | chờ | |
| 8 | 129 | /feature | chờ | |

## Hẹn kế
User cho chạy 2026-12-22, **mỗi story một session, chung PR #40**: session làm xong một story thì ghi bàn giao rồi dừng; orchestrator mở session mới cho story kế. Đã gộp `main` (sau PR #39) vào nhánh 2026-12-22. 122 ✅, 123 ✅, 125 ✅, 124 ✅ 2026-12-22. Kế tiếp: 126 (không chờ, user cho chạy liên tục). User cho cài `pnpm install` trên máy cloud cho session này và các session sau của chiến dịch (2026-12-22: "Cho cài, cả session sau").

## Cần user xác nhận cuối chiến dịch
- 2026-12-22: đổi số story 113–120 → 122–129 (+9) vì PR #39 đã merge với 113–121; dùng đúng dải roadmap đề xuất 2026-12-22 đã chừa.
- 122: định dạng JSON, nháp cạnh spec, đợt ở `apps/app/whats-new/`; từ cấm bỏ "pull request" (chữ UI đang có), giữ "PR"; mẫu "(NNN)" bỏ qua mã 400–599 (xem ADR-0059).

- 123: agent soạn nháp tên `whats-new-writer`, đọc thêm dòng `Tool:`/`Cần UI:`/`Loại:`, mục User story và `apps/app/src/server/tool-catalog.ts` (lấy id tool) ngoài "AC + màn hình đổi" của epic; thêm một test nối dây `scripts/whats-new/draft-agent-wiring.test.ts`; `/bugfix` chưa có bước nháp (127), bugfix trước đó đi đường soạn bù.
- 123 (rủi ro lịch): bước 6b chỉ vào `main` khi PR #40 merge; story người dùng làm trên nhánh khác trước đó phải soạn nháp bù bằng tay.

- 125: hai route thay vì một (`GET /api/whats-new` read, `PUT /api/whats-new/seen` self) vì route `self` không được là GET; mốc = ngày giờ VN của `created_at`, đợt cùng ngày mốc vẫn hiện; đánh dấu id không thấy được thì bỏ qua và vẫn 200; đợt còn 0 mục sau lọc không hiện, hiện ra nếu sau này được cấp tool; route đánh dấu không phát tín hiệu đẩy (tránh lộ "ai vừa xem"); bảng dấu không có cột thời gian (xem ADR-0059 mục 125).

- 124: agent gom riêng `whats-new-batcher` (không thêm chế độ vào `whats-new-writer`); phần tất định (story chưa phát hành, ngày giờ VN, dòng sửa lỗi gộp) bằng code + lệnh `pnpm -s whats-new-unreleased`, haiku chỉ viết câu; gọi bằng skill riêng `/whats-new gom [phát hành|bỏ qua] [slug]` (127 chỉ nối vào `/campaign`, `/bugfix`); dòng sửa lỗi gộp câu cố định "Sửa một số lỗi.", tool chung hoặc `app`, đối tượng `admin` chỉ khi mọi lỗi là admin; đợt bỏ qua vẫn soạn mục; thêm một dòng vào `CLAUDE.md` gốc; thử khô do implementer tự gom (phiên không tạo được subagent), chất lượng câu của haiku chưa đo (theo dõi ở đợt thật).

## Việc user phải làm tay
- Deploy lên máy thật, kiểm M1: 1 admin + 1 member, 2 trình duyệt cùng tài khoản, 1 tài khoản tạo qua link mời; một tính năng mới thật hiện trong modal.
