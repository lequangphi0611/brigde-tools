# Campaign relevant-inbox
- Mục tiêu: hoàn thành epic `docs/product/epics/relevant-inbox.md` (chuông và Inbox theo từng người: đọc/chưa đọc riêng, liên quan tới tôi, Quan tâm, Ghim, nhóm theo ngày, panel không modal) — story 103–112.
- Quyền uỷ: toàn bộ (user 2026-12-15) — orchestrator tự duyệt mọi GATE của /feature, kể cả `pnpm e2e:lock` và re-lock e2e đã khoá được nêu trong epic (031 AC-9/10/11/16, 052 AC-6, 010, 048, 027 AC-7/AC-22); mỗi quyết định như vậy ghi 1 dòng vào "Cần user xác nhận". Không uỷ: đổi quyết định sản phẩm đã chốt trong epic (Nhật ký quyết định), re-lock e2e ngoài danh sách trên.
- Khoảng chờ giữa story: 0
- Nhánh: `claude/kind-hopper-dr57i5` · PR: một PR cập nhật dần theo từng story (user chốt)
- Điều kiện dừng: verify đỏ 3 vòng; cần đổi hành vi/quyết định ngoài quyền uỷ; tới mục cần user làm tay (110); câu hỏi mở chặn mà epic không trả lời.

## Thứ tự
| # | Mục | Skill | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | 103 Đọc/chưa đọc riêng từng người + chuông member | /feature | ✅ | f9a05b3 |
| 2 | 110 Spike GHES (phần code: cờ `github-check`) | /feature | ✅ code (chờ user chạy tay trên Windows) | b4fba5a |
| 3 | 104 GitHub login của tôi + trạng thái khớp | /feature | ✅ | 934bb51 |
| 4 | 108 Inbox nhóm theo ngày (gộp 050, user nhắc 2026-12-15) | /feature | ✅ | 0a09d37 |
| 5 | 112 Panel issue không modal (đọc lại 055/056) | /feature | ✅ | 240bd79..fcccb1e, 6b04c8f, 88d1597 |
| 6 | 105 Liên quan tới tôi + chuông lọc | /feature | ✅ | b642b6a, 5c3411f, cfaea86 |
| 7 | 109 Lý do trên mục chuông | /feature | ✅ | 024d274, c662b87 |
| 8 | 106 Nút Quan tâm / Bỏ quan tâm | /feature | ✅ | 2cf199f, c662b87 |
| 9 | 107 Inbox tab Liên quan / Tất cả | /feature | ✅ | b7d01eb..4a7c385, 0187059, 6e3cd10 |
| 10 | 111 Ghim ở Inbox | /feature | đang làm: e2e đã khoá, implement | |

## Hẹn kế
Không hẹn (khoảng chờ 0). User 2026-12-15 16:03Z: sau 110 không dừng, chạy tiếp; đã hỏi 105: chờ kết quả 110 hay làm theo phương án an toàn. Session chạy campaign bắt đầu bằng `/campaign resume relevant-inbox`.

## Cần user xác nhận cuối chiến dịch
- 108: lock lại e2e của chính 108 AC-7 một dòng (`toHaveURL(/q=12/)` → `/q=/`, lỗi viết test, không đổi hành vi)
- 105: user 2026-12-15 "tới bước 110 … không cần dừng lại" → làm 105 không chờ kết quả 110, phương án an toàn (đọc assignee ở pha quét); kết quả 110 có thể buộc sửa lại một phần
- 105 GATE 1: lấy mặc định Câu 1–12, 14 (dấu `assignedAt` riêng; Quan tâm tính lúc đọc; cột `content.mentions` + chạy bù; chỉ issue mở; tải im lặng; chỉ người đã khớp; không lọc Inbox/`/projects`; "Đánh dấu tất cả" chỉ issue liên quan; cắt ở 20 assignee; bỏ design; một story). Câu 13: user duyệt 2026-12-16 ("Ok") re-lock 104 AC-11/AC-13 (số chuông sau khi khớp → chuông rỗng)
- 109 GATE 1: mặc định Câu 1–9 (một lý do chính theo thứ tự assign > mention > comment > quan tâm; bỏ design); câu chuông rỗng khi đã khớp gồm cả Quan tâm
- 106 GATE 1: mặc định Câu 1–11 (ẩn nút với người chưa khớp; bản ghi tay mới nhất thắng; nút chỉ ở trang issue và panel; có design ngắn)
- 106 GATE 2: chữ nút cố định "Quan tâm" (không đổi thành "Đang quan tâm"), bật/tắt báo bằng sao đặc/rỗng + `aria-pressed`; tooltip mới "Báo issue này trên chuông của bạn" / "Bỏ quan tâm"; canvas https://claude.ai/artifact/Xd9U4JvhvujZtZ9MGsao7H
- 109 GATE 3: khoá e2e 109 AC-7…11
- 106 GATE 3: khoá e2e 106 AC-9…17
- 107 (user duyệt 2026-12-16 re-lock 12 test): tab Liên quan mặc định làm đỏ 12 test đã khoá của chính chiến dịch (105 AC-15/16/17/19/21, 106 AC-9/10/11/13/14, 109 AC-9/10), ngoài danh sách re-lock được uỷ. Đề xuất: mở `/?view=all` trước các dòng đó, không đổi ý test
- 107/111 làm trước mốc "M2 dùng thật 1 tuần" của epic (campaign đã gồm 107/111); `/roadmap replan` sau M2 có thể chỉnh
- 112 GATE 1 (user duyệt 2026-12-16): bỏ modal cần sửa thêm dòng `aria-modal="true"` của e2e 027 AC-1, ngoài quyền re-lock (027 AC-7/AC-22). Đã hỏi user 2026-12-15 (đề xuất cho sửa). Trong lúc chờ làm 108
- 112 GATE 1: mặc định Câu 2–11 (cạnh nhau ≥ B, phủ dưới B; Esc đóng trừ khi gõ/chuông mở; bấm dòng `replace`; focus vào gốc panel; đổi lọc giữ panel; bỏ lớp phủ; sửa ADR-0025)
- 112 GATE 2: B = 1200px; token mới `list-min` 380px, bỏ `panel-peek`; dòng đang mở thêm `aria-current`; chế độ phủ không chừa peek; sidebar z 42 trên panel z 41; canvas https://claude.ai/artifact/SQRCfSVvSFwB2d7wYNX8f8
- 107 GATE 1: mặc định Câu 2–10 (tab trên URL; `/projects` không đếm theo tab; giữ 027 AC-21; gọi `githubIdentityOf`; không số trên tab; push lịch sử)
- 107 GATE 2: thêm `tabpanel` `inbox-view-panel`, Home/End; `aria-selected` theo URL (đề xuất cũ: theo dữ liệu); tab gạch chân; canvas https://claude.ai/artifact/HA4d37PuEi7CCfgJdrpH3G
- 112 GATE 3: khoá e2e 112 AC-1…14; re-lock 027 AC-1 (dòng `aria-modal`, user duyệt), AC-7 và AC-22 (trong quyền uỷ); tên test 027 AC-7/AC-22 đổi theo hành vi mới
- 107 GATE 3: khoá e2e 107 AC-5…15; re-lock 12 test 105/106/109 bằng `/?view=all` (user duyệt)
- 107: lock lại e2e của chính 107 AC-7 một dòng (`/q=12/` → `/q=(%22)?12(%22)?(&|$)/`, lỗi viết test giống 108 AC-7, không đổi hành vi)
- 112 review: sửa thêm thanh trên dính ở cửa sổ < 900px khi panel phủ, banner chừa chỗ cho panel, giờ cập nhật chỉ ẩn khi panel mở
- 111 GATE 1: mặc định Câu 1–15 (người chưa khớp cũng có Ghim, khác 106; khối "Đã ghim" ngoài trần 100, ẩn khi tìm; tab Liên quan của Inbox gồm cả issue đã ghim; ghi cho replan issue-split-view: 056 giữ chữ "Pin", không dùng "Ghim")
- 111 GATE 2: dòng Inbox ở cửa sổ hẹp (< 520px, panel không cạnh nhau) thành hai tầng để giữ giờ cập nhật; nút Ghim cuối dòng; canvas https://claude.ai/artifact/UeBFzq3rXBFM9HamPrtDEv
- 107b (user yêu cầu 2026-12-16): gõ tìm ở tab Liên quan không có kết quả thì tự chuyển sang tab Tất cả (chỉ khi tab Tất cả có kết quả, có dòng báo); bấm tay về tab Liên quan không tự chuyển. Sửa e2e đã khoá 107 AC-7 theo yêu cầu này
- 111 GATE 3: khoá e2e 111 AC-7…15
- 107b: khoá lại 107 AC-7 (phần tìm "課題B" giờ tự chuyển sang tab Tất cả) và thêm AC-18
- 104 GATE 2: nhận 11 chỗ làm rõ của designer (canvas X9HsTh91sN7fmFJ6bsaXfH); trang Tài khoản đổi nhãn "Username GitHub" thành "Tên đăng nhập"
- 108: lấy mặc định 7 câu hỏi mở; nhóm "khớp số" đứng đầu khi tìm số hoặc chữ; dòng trong nhóm ngày chỉ hiện HH:mm
- 104: lấy mặc định 10 câu hỏi mở; khi đã khớp chuông hiện câu trung tính nêu login (chưa lọc), 105 mới đổi thành "Đang lọc theo `x`"; tra login bằng GraphQL theo mặc định 110 (chưa có kết quả GHES thật)
- 110: lấy mặc định 10 câu hỏi mở (hai cờ `--relevance` và `--assign-probe`, probe chỉ chạy trên project cá nhân, tra login bằng GraphQL, ngưỡng ratio ≤ 2)
- 103: `Issue.lastTranslatedAt` tăng ngặt theo issue (+1 ms khi dịch lại cùng thời điểm) để giữ 006b AC-A5; `asOf` chuông = max(giờ, bản dịch mới nhất)
- 103: lấy mặc định 8 câu hỏi mở; lệnh đọc mới `PUT` (mức self) + giữ alias `POST` (write) để không re-lock 030 AC-19; bỏ bước design; ADR-0048

## Việc user phải làm tay
- 110: chạy `github-check` với cờ mới trên Windows + bước tay assign/bỏ assign chính mình trên project cá nhân GHES, gõ lại các dòng output (chỉ mã/số) — chặn GATE 1 của 105.
- 103 AC-17: bảng kiểm read state theo người trong `docs/spikes/diagnose.md` (2 admin + member, sau deploy).
- Bảng kiểm Windows của từng story (nếu spec có).
