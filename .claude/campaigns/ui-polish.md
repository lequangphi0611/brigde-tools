# Campaign ui-polish
- Mục tiêu: rà soát và cải thiện UI của mọi tool qua nhiều vòng: tester dùng thử → designer tổng hợp, quyết sửa gì → implementer sửa → tester thử lại.
- Quyền uỷ (user 2026-12-25: "Team bao nhiêu người bao nhiêu vị trí tuỳ bạn quyết", "mục đích cuối là cải thiện ui"): orchestrator tự chọn đội, tự duyệt thay đổi giao diện. **Không** gồm sửa `e2e/specs/**` hay chạy `pnpm e2e:lock`: thay đổi nào phá e2e đã khoá thì không làm, ghi vào "Chờ user quyết".
- Phạm vi: chỉ giao diện (bố cục, câu chữ, trạng thái, a11y, theme tối, màn hẹp). Không tính năng mới, API, migration, dependency.
- Đội: `designer` trưởng (1, giữ xuyên các vòng) · `user-tester` (4, mỗi người một vai) · `implementer` (tối đa 2, vùng file tách nhau) · `reviewer` (1, cuối vòng) · orchestrator tổng hợp, tái hiện lỗi, verify.
- Nhịp: tự động, chạy liền tới gần hết usage. Đo: `list_events` của chính phiên, kind `rate_limit_event`. Trên 85% cửa sổ 5 giờ thì không mở agent mới, commit, push, chờ hẹn.
- Nhánh: `claude/friendly-allen-3ezxnk` · PR: không tự tạo.
- Điều kiện dừng: verify đỏ 3 vòng; hết vòng 3; vòng nào không còn lỗi đáng sửa.
- Số story: 190 trở đi (nhánh `clever-johnson-gjotg9` đang dùng tới 18x).

## Thứ tự
| # | Mục | Skill | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | Vòng 1 (story 190): rà mọi màn, sửa lỗi nặng | vòng UI | đang làm: 2 implementer sửa theo `docs/features/190-ui-polish-round-1/spec.md` (Phần A ở nhánh chính, Phần B ở nhánh tạm `wip-ui-b`); rồi verify, tester thử lại B1 B2 A12, reviewer | |
| 2 | Vòng 2 (story 191): thử lại, sửa lỗi vừa | vòng UI | chờ | |
| 3 | Vòng 3 (story 192): thử lại, tinh chỉnh | vòng UI | chờ | |

## Hẹn kế
2026-12-25 15:24 UTC (22:24 giờ VN), sau khi cửa sổ 5 giờ hồi lúc 15:20 UTC · `/campaign resume ui-polish`

## Chờ user quyết
- 10 mục ở "Chờ user quyết" của spec 190, kèm khuyến nghị.

## Cần user xác nhận cuối chiến dịch
