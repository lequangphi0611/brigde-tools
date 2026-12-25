# Campaign ui-polish
- Mục tiêu: rà soát và cải thiện UI của mọi tool qua nhiều vòng: tester dùng thử → designer tổng hợp, quyết sửa gì → implementer sửa → tester thử lại.
- Mục tiêu bổ sung (user 2026-12-25): "Tôi muốn ui tối ưu và hiện đại hơn nên hãy rà lại. Thời gian k phải vấn đề". Đồng ý kế hoạch vòng 3 có designer dùng `frontend-design`. Hướng hình ảnh mới (màu, font, khung): dựng mẫu trên màn thật, user chọn rồi mới áp.
- **Yêu cầu của user cho vòng 3** (2026-12-25, sau khi xem mẫu A/B): "Đồng ý nhưng đó đổi ít. Trong detail thì sao. Ngoài màu ra còn cách bố trí, độ tiện dụng, ví dụ menu nên có collapse hoặc cách tổ chức menu hiện đại hơn, khi mở pannel thì issue bị scroll lên đầu gây khó". Orchestrator hiểu: áp hướng A (khuyến nghị) và font Be Vietnam Pro đóng gói trong app; mẫu CSS ở `.claude/campaigns/ui-polish-mau/`. Trọng tâm là bố cục từng màn, menu thu gọn/tổ chức lại, sửa cuộn khi mở panel.
- **Đề bài vòng 3 cho designer** (story 192, theo skill `frontend-design`): (1) menu: thu gọn thành cột hình có nhớ lựa chọn và phím tắt; gom theo tool, mở/gập từng tool; Quản trị và cài đặt tách khỏi việc hằng ngày; dựng 2 phương án trên màn thật; (2) bố cục từng màn: Inbox/Backlog bớt đầu trang (bộ lọc gọn), trang worklog bớt khung lồng, khối "Hôm nay" của Todo, form cài đặt; (3) vỏ hướng A + font. Menu nào làm đỏ danh sách khoá (088:141, 090:926, 049…) thì ghi rõ test nào, hỏi user, không tự re-lock.
- Đã xong của vòng 3: mở panel issue không còn cuộn danh sách về đầu (dòng bấm đứng yên, j/k cuộn theo). E2e hiện chỉ đo sau khi đóng panel; đề nghị user cho thêm ca đo lúc panel đang mở.
- Quyền uỷ (user 2026-12-25: "Team bao nhiêu người bao nhiêu vị trí tuỳ bạn quyết", "mục đích cuối là cải thiện ui"): orchestrator tự chọn đội, tự duyệt thay đổi giao diện. **Không** gồm sửa `e2e/specs/**` hay chạy `pnpm e2e:lock`: thay đổi nào phá e2e đã khoá thì không làm, ghi vào "Chờ user quyết".
- Phạm vi: chỉ giao diện (bố cục, câu chữ, trạng thái, a11y, theme tối, màn hẹp). Không tính năng mới, API, migration, dependency.
- Đội: `designer` trưởng (1, giữ xuyên các vòng) · `user-tester` (4, mỗi người một vai) · `implementer` (tối đa 2, vùng file tách nhau) · `reviewer` (1, cuối vòng) · orchestrator tổng hợp, tái hiện lỗi, verify.
- **Skill bắt buộc (user 2026-12-25): dùng plugin `frontend-design`** cho mọi việc thiết kế và sửa giao diện từ đây. Container mới thì cài lại: `claude plugin install frontend-design@anthropic-plugin-directory --scope user`. Skill chưa gọi được qua công cụ Skill thì đọc thẳng `find ~/.claude/plugins -path '*frontend-design*' -name SKILL.md`. Dặn designer và implementer đọc file đó trước khi làm, designer nói rõ mục nào đến từ skill.
- Nhịp: tự động, chạy liền tới gần hết usage. Đo: `list_events` của chính phiên, kind `rate_limit_event`. Trên 85% cửa sổ 5 giờ thì không mở agent mới, commit, push, chờ hẹn.
- Nhánh: `claude/friendly-allen-3ezxnk` · PR: không tự tạo.
- Điều kiện dừng: verify đỏ 3 vòng; hết vòng 3; vòng nào không còn lỗi đáng sửa.
- Số story: 190 trở đi (nhánh `clever-johnson-gjotg9` đang dùng tới 18x).

## Thứ tự
| # | Mục | Skill | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | Vòng 1 (story 190): rà mọi màn, sửa lỗi nặng | vòng UI | ✅ | 17c0fbf |
| 2 | Vòng 2 (story 191): thử lại, sửa lỗi vừa | vòng UI | đang làm: đã gộp, sửa theo reviewer, unit và e2e đầy đủ xanh; còn tester thử lại (thêm hai chỗ chống mất dữ liệu chưa có test riêng: link Bộ rule khi đang ghi Jira, AI trả lời khi bảng đang sửa) và designer nghiệm thu | |
| 3 | Vòng 3 (story 192): designer rà lại mọi màn theo skill `frontend-design`, tester thử lại, sửa; gồm sót 390px: nút ở topbar trang issue gãy hai dòng, "Nháp · mới" trong bảng chat gãy dòng. Đổi bảng màu, font hay nhận diện: dựng mẫu cho user chọn trước, chưa áp | vòng UI | chờ | |

## Hẹn kế
2026-12-25 15:24 UTC (22:24 giờ VN), sau khi cửa sổ 5 giờ hồi lúc 15:20 UTC · `/campaign resume ui-polish`

## Chờ user quyết
- Hướng hình ảnh: ĐÃ CHỌN, xem "Yêu cầu của user cho vòng 3".
- 15 mục ở "Chờ user quyết" của spec 191 (đã gộp spec 190), kèm khuyến nghị.

- `apps/app/web/CLAUDE.md`: bảng `shared/ui` nên ghi thêm TextControl (quy tắc `input.x`), Button `danger`, StatusBadge `accent`, PageLayout `width="form"`. Chưa sửa vì là file chỉ dẫn; khuyến nghị thêm.

## Cần user xác nhận cuối chiến dịch
