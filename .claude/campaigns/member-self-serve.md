# Campaign member-self-serve
- Mục tiêu: sửa 121 (lỗi output quá dài của translator, user chen đầu) rồi làm xong epic `docs/product/epics/member-self-serve.md` (113 → 054b): worklog có description, key app làm key chung, member Dịch / mở issue bằng URL / thêm–gỡ board, sub-issue một panel.
- Quyền uỷ: toàn bộ — orchestrator tự duyệt mọi GATE của /feature, kể cả `pnpm e2e:lock` và re-lock e2e do các quyết định đã chốt ở epic (danh sách mục 9 của epic); mọi quyết định tự lấy ghi 1 dòng vào "Cần user xác nhận cuối chiến dịch". Không uỷ: đổi quyết định sản phẩm đã chốt ở epic, tách story làm đổi số đã duyệt (vd 120 → 120a/120b) mà chưa hỏi.
- Khoảng chờ giữa story: 0
- Nhánh: claude/clever-wright-5uj7vv · PR: gộp một PR cuối chiến dịch (user chốt lại 2026-12-16, kể cả 121); PR nháp #39 mở sớm chỉ để CI chạy e2e (cloud không có trình duyệt), bỏ nháp khi xong
- Điều kiện dừng: verify đỏ 3 vòng; cần đổi hành vi ngoài quyền uỷ; mục "Cần user trước khi chạy" chưa có trả lời khi tới story đó; tới mục user làm tay (118s, 053) mà chưa có kết quả — khi đó chạy tiếp mục kế không phụ thuộc nếu có.

## Thứ tự
| # | Mục | Skill | Trạng thái | Commit đóng |
|---|---|---|---|---|
| 1 | 121 max output token translator (config + lỗi dễ hiểu + outTokens) | /feature (leo thang từ /bugfix) | ✅ | 19c30f0 |
| 2 | 113 description worklog | /feature | ✅ | 385cef5 |
| 3 | 114 key app làm key chung | /feature | ✅ | d5cc840 |
| 4 | 115 phạm vi key chung | /feature | ✅ | 8c2b45e |
| 5 | 116 member Dịch | /feature | ✅ | bbb94ae |
| 6 | 117 member mở issue bằng URL | /feature | ✅ | aa321f6 |
| 7 | 118s spike quyền GHES của member | tay (user, Windows) | bỏ (user 13:29Z: dùng danh sách org admin cho phép) | |
| 8 | 118 member thêm board | /feature | ✅ | a4ac7dc |
| 9 | 120a màn project + gỡ board | /feature | ✅ | 73307dc |
| 10 | 119 tự cấp (danh sách owner cho phép) + board hạn chế | /feature | ✅ | f3edb2b |
| 11 | 120b sửa quy tắc đóng | /feature | ✅ | 5427564 |
| 12 | 053 spike sub-issue | tay (user, Windows) | ✅ (user gửi kết quả 02:38Z 12-17) | (commit đóng 053) |
| 13 | 054a quan hệ cha/con | /feature | ✅ | fa0081c |
| 14 | 054b panel cha ↔ con | /feature | ✅ | 6bfda81 (CI xanh trên merge 4cef0e1) |

## Hẹn kế
Mọi story xong (2026-12-22). Còn bước kết thúc chiến dịch, chạy ở một session mới (user 2026-12-22: mỗi story một session): viết lại thân PR #39, bỏ nháp, xoá file này (`chore(campaign): end member-self-serve`), báo cáo cuối với danh sách bên dưới.

## Cần user trước khi chạy
- (đã trả lời mục 13 của epic, 2026-12-16)

## Cần user xác nhận cuối chiến dịch
- 121: leo thang /bugfix → /feature (đổi port `AiCallResult` thêm usage, lý do lỗi mới xuyên ai-core/core-translate/job, không retry khi chạm trần, copy UI mới).
- 121 GATE 1: chốt 9 câu hỏi theo đề xuất analyst — khoá phẳng `translator.maxOutputTokens`/`translator.timeoutSeconds`, hạn mặc định 900 s (job API trước đây dùng `timeoutSeconds` CLI > 900 sẽ thấy hạn giảm), hint chỉ admin, hint `timeout` nêu cả hai khoá, `outTokens` = max mỗi lần gọi, `translate-parity` giữ 16384, `core-translate` thêm `output_too_large` vào union công khai (tool dịch chat khác có thể vỡ kiểu khi nâng bản; ADR-0051).
- 121 GATE 2: nhận copy designer (hint "…rồi dịch lại issue; không cần khởi động lại app", tiêu đề hộp "Cách khắc phục lỗi dịch"), sửa thêm copy timeout ở /status. Nợ: câu "Job API vẫn đọc … timeoutSeconds" trong e2e khoá 072 sai sau 121 — cần user cho đổi + re-lock.
- 121 đóng: ADR-0051 còn Proposed (chờ user cho Accepted); `translate-parity` đổi mã lỗi chạm trần sang `translate:output_too_large`; nit để lại: parser `TranslationApiLimits` ở `shared/infrastructure`, trùng `HintText`/`RichText`.
- 113 GATE 1: chốt 10 câu hỏi theo mặc định analyst (DTO `description?` tuỳ chọn, description trong ô "Tiêu đề ticket" của bảng 101, trần 1000 ký tự, không dùng comment Jira cho luật trùng 097, không gửi description cho AI); không re-lock e2e. Môi trường cloud không chạy được Playwright → e2e chạy trên CI của PR nháp.
- 113: re-lock e2e của chính 113 AC-4 (test tìm chữ trong cả bảng 101, sửa chỉ so đoạn chữ câu trả lời; không đổi hành vi). Nit để lại: Esc của tooltip có thể chặn lần Esc đầu của hộp thoại khi chuột đang trên description; chạm trên iPhone chưa kiểm (đóng tooltip dựa vào mouseleave giả lập); dòng trống giữa hai đoạn ADF Cloud bị gộp (xem lại ở K2).
- 114 GATE 1: chốt 10 câu hỏi theo mặc định analyst (chỉ `not_set` rơi sang key app; lỗi key app lúc gọi → `failed` "báo admin"; route riêng `/api/account/ai-key/in-use`; không lộ key app cho member; ADR-0052 thay invariant 073). Re-lock thân Notice `key_not_set` ở 095 AC-6 và 098 AC-4 (trong mục 9 epic). Rủi ro chấp nhận: xoá key app tắt AI của mọi người chưa có key riêng (chỉ thêm câu cảnh báo). Nit để lại: listener focus trùng `refetchOnWindowFocus` (gọi API 2 lần mỗi lần focus). Cần kiểm tay mục "Kiểm key chung (114)" ở `docs/spikes/diagnose.md`.
- 115 GATE 1: chốt 10 câu hỏi theo mặc định analyst (lưu "danh sách tắt" nên tính năng thêm sau như 116 bật sẵn dù admin đã tắt worklog; lý do mới `shared_key_off`; phạm vi áp cả admin chưa có key riêng; không lọc dòng "key chung không dùng cho …" theo tool được cấp). Không re-lock. GATE 2: nhận thêm ngoài AC (dòng key app chưa dùng được, nhãn chữ trạng thái, lỗi `unknown_feature`, lỗi tải có Thử lại). Chưa ai xem hình render công tắc (theme tối, 720px). Nit để lại: luật key chung còn viết ở 2 hàm (`aiKeyInUseOf`, `sharedKeyChoice`).
- 116 GATE 1: chốt câu 1–7, 10, 11 theo mặc định analyst (radio CLI: member bấm vẫn chạy `claude -p` của máy admin, không ẩn nút; key riêng lỗi → job `failed` ngay; poll mở lại job lỗi key thì bỏ người yêu cầu và chạy bằng key app; ADR-0053 mức `scoped`, ADR-0054). Giữ một story (cỡ L), hai lượt implementer. Re-lock trong mục 9: 030:186, 032:219-221.
- 116 GATE 2: nhận thiết kế; KHÔNG thêm câu "báo admin" trên trang issue khi key chung lỗi lúc chạy (job chỉ hiện "thử lại lúc …"; ADR-0052 QĐ 6 nói người dùng thấy "báo admin" — muốn có cần read model mang nguồn key).
- 116 câu 8: user duyệt "Cho sửa" (2026-12-16 10:18Z) re-lock 4 dòng e2e 115 (198, 206, 415, 713).
- 117 GATE 1: chốt câu 1–6, 8–10 theo mặc định analyst (member gộp lỗi mở URL thành `issue_not_on_board` để không dò được issue/repo trên GHES; nội dung member tải dịch bằng key app; re-lock 031:118, 219, 223–224). Câu 7: user duyệt "Cho sửa dòng 103" (11:38Z) re-lock 103:218. GATE 2: nhận copy member (không lệnh gh/pnpm, "báo admin"), ẩn ô URL khi danh sách chưa tải xong.
- 118: user duyệt "Cho sửa dòng 068" (13:47Z) re-lock 068:125 (thêm `nav-admin-projects`).
- 118 GATE 1: chốt câu 1–12 theo mặc định analyst (danh sách owner cho phép ở trang mới `/admin/projects`, rỗng = member không thêm được board; ADR-0055). Rủi ro: admin lưu màn Thành viên mở từ trước có thể xoá quyền member vừa tự được cấp; theo dõi lại board đã bỏ làm sống quyền cũ của người khác.
- 120a GATE 1: chốt câu 1–12, 14, 15 theo mặc định analyst (ADR-0056: gỡ board xoá vĩnh viễn bản dịch, job, toast, quyền của issue chỉ thuộc board đó, không hoàn tác; gỡ sửa quyền mẫu của mọi link mời chứa board mà không hỏi admin; board config không gỡ từ UI; "còn ai khác được xem" tính cả member bị khoá và link mời). Câu 13: user duyệt "Cho sửa" (15:18Z) re-lock 118:78 (câu dẫn trang `/admin/projects`). GATE 2: nhận mặc định designer (huy hiệu tông `info` mới, nút gỡ dùng `primary` vì chưa có biến thể nguy hiểm).
- 119 GATE 1: chốt câu 2–12 theo mặc định analyst (ADR-0057: tự cấp bằng một lần bấm sau Kiểm tra, cùng điều kiện owner cho phép của 118; bật hạn chế không thu hồi quyền đã tự cấp; lịch sử tự cấp xoá khi gỡ board). Câu 1 (mặc định cờ hạn chế): hỏi user.
- 120b GATE 1: chốt câu 1, 3–12 theo mặc định analyst (áp ở lần quét kế tiếp + `wake`, board `config` không sửa từ UI, issue mở ra do quy tắc mới không báo/không tự dịch, không migration/ADR mới). Câu 2: tự chốt cách đọc chặt QĐ 4: người thêm chỉ sửa quy tắc đóng khi không còn ai khác (ngoài admin) xem board, như gỡ board (lý do `shared_with_others`); muốn nới thì user quyết.
- 120b GATE 2: nhận thiết kế designer (câu 2–9 theo mặc định). Câu 1: user "2 Cho sửa" (23:13Z) re-lock 118:60 (câu member mới ở bước Xác nhận); câu admin giữ chữ `config.json` (118:603) nên không re-lock.
- 120b: tự re-lock e2e của chính 120b (`inspect()` gửi thân `{}`), vì router chặn `POST` không thân (ADR-0044, chống CSRF); không nới router.
- 119 câu 1: user "1 Mở sẵn" (23:13Z): board config, board có sẵn và board admin thêm không hạn chế; board member thêm hạn chế. Hệ quả: nếu đã chạy bản có 118 ở máy thật và member đã thêm board trước khi cài 119, các board đó thành tự cấp được (admin bật lại công tắc Hạn chế ở /admin/projects). Re-lock 118: chèn 3 dòng trước :372 (admin bật hạn chế board 1), user cho sửa 23:13Z.
- 054b đóng: nút Thử lại của khối quan hệ chưa có kiểu mờ khi đang thử lại; Đóng ở panel mở bằng URL gõ tay đã đi sâu thì thay tại chỗ (Back mở lại issue trước). Kiểm tay: bảng kiểm Windows spec 054b (Back/Esc, cú nháy khi đóng sau khi đổi lọc, 4 chỗ cần nhìn ảnh).
- Nhánh đã gộp main (4cef0e1) vì roadmap xung đột với PR #41 (story 130–142); giữ cả hai mục.
- 054a đóng: chỗ hở của luật cùng repo: con/cha chưa có trong app hoặc chỉ trên board đã bỏ thì member cùng repo vẫn thấy thẻ (số, title, link), kể cả khi issue đó thật ra nằm trên board họ không được xem (thường chỉ tạm thời, tới khi board kia quét xong). Muốn kín hẳn thì member chỉ thấy số đếm. Kiểm tay: bảng kiểm Windows spec 054a (`ms` của `[poll]` ≤ 2 lần, thứ tự con khớp GitHub web).
- 054b GATE 1, 2: Esc đóng hẳn panel; không nút Quay lại riêng; thu gọn khi > 10 con; thẻ ngoài board luôn kèm repo; tiêu đề "Sub-issue (n)". Cần nhìn ảnh 4 chỗ trên máy công ty.
- 054a GATE 1: chốt câu 1 = member thấy thẻ con/cha ngoài board (không thuộc board đang theo dõi nào) khi cùng repo với issue đang xem, khác repo chỉ đếm, admin luôn thấy (epic chưa chốt; muốn chặt hơn: member chỉ đếm, hoặc rộng hơn: thấy mọi thẻ); không báo khi quan hệ cha/con đổi; một story.
- 119 đóng: board config, board có sẵn và board admin thêm mặc định không hạn chế (member tự cấp được ngay sau khi cài); board member thêm mặc định hạn chế; bật hạn chế không thu hồi quyền đã tự cấp. Nit để lại: hai lượt tự cấp gần như cùng lúc có thể ghi 2 hàng lịch sử; `SetProjectRestricted` không nhận `by`. Kiểm tay: bảng kiểm Windows của spec 119.
- 053 đóng: tự chốt nguồn Sub-issues gốc, đọc ở Quét (`ratio=1.24`); bỏ tasklist vì 18 ref chỉ là nhắc `#số` trong body (`tasklistBlocks=0`); không đợi bước 2 (probe) vì Quét đúng với mọi kết quả probe khi `ratio` ≤ 2.
- 120b đóng: người thêm board chỉ sửa quy tắc đóng khi không ai khác (ngoài admin) xem (cách đọc chặt QĐ 4, nới thì user quyết); quy tắc mới áp từ lần quét kế tiếp; issue mở ra theo quy tắc mới không được báo hay tự dịch; nit để lại: chưa test inspect thiếu JSON → 415 và việc đọc người xem trong transaction.
- 120a đóng: gỡ board không hoàn tác (mất bản dịch, job, toast, quyền của issue chỉ thuộc board); thêm lại board = board chưa quét, không dịch lại issue cũ; một transaction lớn khi gỡ board nhiều issue (đo ở bảng kiểm Windows); nit để lại: kết nối đẩy của member vừa mất board chỉ kiểm lại ở nhịp giữ kết nối.
- 118 đóng: member dùng `gh` của máy admin ở bước Kiểm tra (không trần); board member thêm chỉ người thêm + admin xem; nit để lại: hai route danh sách owner không đặt trần cỡ body.
- 117 đóng: member dùng `gh` của máy admin khi mở URL (không trần số lần gọi); nội dung member tải dịch bằng key app; nit để lại: test `scopedRoute` đọc mã nguồn bằng regex, điều kiện ẩn ô URL tính inline.
- 116 đóng: tự chốt luật khi cài (ADR-0054): job lỗi key gộp vào job chờ thì bỏ người yêu cầu; đổi/bỏ người yêu cầu thì xoá nguồn key; Tình trạng không tính lỗi key riêng của member. Hạn chế: khối "Lần gọi model cuối" không tách key app/key riêng; log FAIL lỗi key in `attempt=1` dù DB giữ 0. Cần kiểm tay: LiteLLM ghi chi tiêu đúng virtual key (spec 116 bảng kiểm).

## Việc user phải làm tay
- 053: xong (bước 1). Bước 2 `--sub-issue-probe` không cần nữa. 118s đã bỏ.
- Bảng kiểm Windows của từng story (nếu có).
- 121: sau deploy kiểm mục "Cần kiểm chứng" của spec (LiteLLM trả `usage`? model nhận 32768? CLI có `usage.output_tokens`? 900 s đủ?) qua dòng `outTokens=`.
