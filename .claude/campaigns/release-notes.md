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
| 5 | 126 | /feature | ✅ | 402bc14 |
| 6 | 127 | /feature | ✅ | 27f4602 |
| 7 | 128 | /feature | ✅ | bf4f2bf4 |
| 8 | 129 | /feature | ✅ | db5763f1 |

## Hẹn kế
User cho chạy 2026-12-22, **mỗi story một session, chung PR #40**: session làm xong một story thì ghi bàn giao rồi dừng; orchestrator mở session mới cho story kế. Đã gộp `main` (sau PR #39) vào nhánh 2026-12-22. 122 ✅, 123 ✅, 125 ✅, 124 ✅, 126 ✅, 127 ✅, 128 ✅ 2026-12-22 (session 128 gộp `main` lần nữa: thêm `/advise` + `solution-advisor`, CI chia e2e 3 phần). User 2026-12-22 14:07 UTC: "Đồng ý. Chạy hết rồi deploy luôn" → **không dừng ở M1**: chạy tiếp 127 → 128 → 129 (vẫn mỗi story một session, không chờ), deploy + kiểm M1 sau khi xong. Kế tiếp: 129. **Kết thúc chiến dịch (127):** session làm 129, sau bước 6b của 129, chạy `/campaign` Bước 4 mới: `/whats-new` bước 5 nay tự `git fetch origin +main:refs/remotes/origin/main` (128); `/campaign` Bước 4 mục 1 có thêm `solution-advisor` audit nếu chiến dịch đụng điều kiện `/advise` (từ `main`), gom `/whats-new gom phát hành release-notes` (quyền uỷ toàn bộ → orchestrator tự quyết cờ, ghi vào mục dưới), báo cáo, xoá file trạng thái, rồi chuyển PR #40 sang ready. User cho cài `pnpm install` trên máy cloud cho session này và các session sau của chiến dịch (2026-12-22: "Cho cài, cả session sau").

## Cần user xác nhận cuối chiến dịch
- 2026-12-22: đổi số story 113–120 → 122–129 (+9) vì PR #39 đã merge với 113–121; dùng đúng dải roadmap đề xuất 2026-12-22 đã chừa.
- 122: định dạng JSON, nháp cạnh spec, đợt ở `apps/app/whats-new/`; từ cấm bỏ "pull request" (chữ UI đang có), giữ "PR"; mẫu "(NNN)" bỏ qua mã 400–599 (xem ADR-0059).

- 123: agent soạn nháp tên `whats-new-writer`, đọc thêm dòng `Tool:`/`Cần UI:`/`Loại:`, mục User story và `apps/app/src/server/tool-catalog.ts` (lấy id tool) ngoài "AC + màn hình đổi" của epic; thêm một test nối dây `scripts/whats-new/draft-agent-wiring.test.ts`; `/bugfix` chưa có bước nháp (127), bugfix trước đó đi đường soạn bù.
- 123 (rủi ro lịch): bước 6b chỉ vào `main` khi PR #40 merge; story người dùng làm trên nhánh khác trước đó phải soạn nháp bù bằng tay.

- 125: hai route thay vì một (`GET /api/whats-new` read, `PUT /api/whats-new/seen` self) vì route `self` không được là GET; mốc = ngày giờ VN của `created_at`, đợt cùng ngày mốc vẫn hiện; đánh dấu id không thấy được thì bỏ qua và vẫn 200; đợt còn 0 mục sau lọc không hiện, hiện ra nếu sau này được cấp tool; route đánh dấu không phát tín hiệu đẩy (tránh lộ "ai vừa xem"); bảng dấu không có cột thời gian (xem ADR-0059 mục 125).

- 124 (**user đã xác nhận 2026-12-22 14:07 UTC**: "Đồng ý"): agent gom riêng `whats-new-batcher` (không thêm chế độ vào `whats-new-writer`); phần tất định (story chưa phát hành, ngày giờ VN, dòng sửa lỗi gộp) bằng code + lệnh `pnpm -s whats-new-unreleased`, haiku chỉ viết câu; gọi bằng skill riêng `/whats-new gom [phát hành|bỏ qua] [slug]` (127 chỉ nối vào `/campaign`, `/bugfix`); dòng sửa lỗi gộp câu cố định "Sửa một số lỗi.", tool chung hoặc `app`, đối tượng `admin` chỉ khi mọi lỗi là admin; đợt bỏ qua vẫn soạn mục; thêm một dòng vào `CLAUDE.md` gốc; thử khô do implementer tự gom (phiên không tạo được subagent), chất lượng câu của haiku chưa đo (theo dõi ở đợt thật).

- 126: modal hỏi server một lần mỗi lần gắn phần shell có sidebar (tải trang, sau đăng nhập, sau đổi mật khẩu bắt buộc; điều hướng trong app và tín hiệu đẩy không hỏi lại), query tắt (ngoại lệ có tên ở `apps/app/web/CLAUDE.md`); PUT đã xem lỗi thì hộp vẫn đóng, không báo lỗi, đợt hiện lại lần tải sau; GET lỗi/sai dạng/quá 10 giây thì không hiện gì; nhãn tool theo registry, `app` → "Chung", mục admin thêm chip "Chỉ admin" (dùng màu `--ai-soft`/`--ai`, vốn là màu "liên quan tới tôi"); focus mở vào thân hộp, không có nút X (chỉ "Đã xem" và Esc); không dùng `keepalive` cho PUT (đóng rồi tải lại ngay có thể thấy lại đợt một lần); nháp 126 = không có note. Canvas: https://claude.ai/artifact/51Fc8Gj8sK9aL47xbRbmHq. E2E 054b AC-10 flaky có từ trước 126 (không do 126).

- 127: agent soạn nháp đọc thêm mục `## Lỗi` của spec bugfix (lệch nhẹ chữ epic "chỉ AC + màn hình đổi") để phân loại: người dùng app gặp → nháp sửa lỗi, chỉ dev/CI gặp → không có note; `/bugfix` chạy riêng (ngoài chiến dịch) tự gom sau GATE C, trước push, cờ hỏi trong GATE C; trong chiến dịch thì bước kết thúc `/campaign` gom chung; `/campaign` quyền uỷ toàn bộ → orchestrator tự quyết cờ (mặc định phát hành), dừng giữa chừng vẫn gom; không thêm gom tự động vào `/feature`. Còn treo: `/whats-new` bước 5 cần `origin/main` trong clone nông (đề xuất sửa một dòng skill sau).

- 128: mốc G4 là **tập miễn đóng băng** (96 story ✅ lúc bật kiểm, đều < 122) thay vì "số ≥ 122", để story số cũ chưa xong (012, 036–047…) xong sau này vẫn phải có nháp; nguồn ✅ gồm roadmap chung + roadmap riêng của tool (worklog-assistant 087–102 chỉ ✅ ở đó); story ✅ không có thư mục spec thì báo lỗi; nháp bù 143 = không có note; kiểm G4 là test riêng, không chặn lệnh gom; gộp sửa `/whats-new` bước 5 (fetch `origin/main` bằng refspec, không `--depth`; reviewer thử được trên clone nông). Hệ quả: PR khác ✅ story mà thiếu `whats-new.json` sẽ đỏ CI sau khi gộp `main` có PR #40. Nháp 128 = không có note.
- Gộp `main` (session 128): xung đột ở `/campaign` Bước 4 và `/feature` (bảng bước, Bước 7) → giữ cả `/advise` của `main` lẫn bước Có gì mới của chiến dịch.

- 129: đọc phiên bản từ `GET /api/health` sẵn có (mốc = lần kiểm thành công đầu của lần tải trang), không thêm route/chủ đề/header; theo `solution-advisor` thêm `Cache-Control: no-cache` cho `index.html` (đổi server nhỏ); gợi ý hiện ở mọi trang kể cả đăng nhập/link mời; không nút đóng; rollback về bản của tab thì gợi ý ẩn; thẻ nổi góc dưới-trái dùng bóng `--shadow-popover` (nới quy tắc chỉ menu/popover đổ bóng), có chấm `--ai`; vùng `role="status"` chèn cùng nội dung (một số trình đọc màn hình có thể không đọc); khung hẹp che một phần thanh Lưu worklog. **Relock e2e 129 AC-3** (lỗi của test: `signalChange("all")` không kích lần kiểm phiên bản; chữ AC giữ nguyên). Nháp 129 có note. Canvas: https://claude.ai/artifact/8iaFZLA4UefvqnBZJ5Eg5v.
- Gộp `main` (session 129, sau PR #43, #44): xung đột chỉ ở `e2e/specs.lock.json` (tạo lại); CLAUDE.md gốc vượt 8000 ký tự sau gộp → rút dòng `/whats-new gom`; story 144 từ `main` thiếu nháp (G4 đỏ) → soạn nháp bù 144 có note (3 dòng sửa lỗi).

## Việc user phải làm tay
- Deploy lên máy thật, kiểm M1: 1 admin + 1 member, 2 trình duyệt cùng tài khoản, 1 tài khoản tạo qua link mời; một tính năng mới thật hiện trong modal.
