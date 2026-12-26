# ADR-0074: Ai chịu trách nhiệm chất lượng UI thật, hiệu năng và review độc lập

- Trạng thái: Accepted
- Ngày: 2026-12-26

## Bối cảnh
Khảo sát quy trình `/feature` ngày 2026-12-26 thấy ba khoảng trống:
- `designer` chỉ làm trước khi có code. Không ai đối chiếu màn đã code với thiết kế ở theme tối, màn hẹp hay trạng thái lỗi.
- Không agent, skill hay mẫu spec nào nhắc hiệu năng. Web tải một file JS khoảng 550 kB gzip cho mọi trang mà không có gì chặn nó phình thêm.
- Một số story ghi "không mở subagent" rồi để orchestrator tự review code của chính phiên mình, sau đó vẫn đóng.

Hai file `apps/app/src/CLAUDE.md` và `apps/app/web/CLAUDE.md` dài 43 và 47 nghìn ký tự, luật lẫn với lịch sử story, nên agent nào cũng phải nạp phần lớn thứ không liên quan.

## Các lựa chọn
1. Thêm agent mới (performance engineer, UI reviewer): thêm lượt gọi, thêm chỗ giao việc, vai chồng lên agent đang có.
2. Thêm vai vào agent đang có, phần nào máy kiểm được thì thành test.
3. Kiểm UI bằng so ảnh tự động: ảnh lệch theo máy, và chỉ bắt được "khác trước", không bắt được "xấu từ đầu".

## Quyết định
1. Chọn 2.
2. `designer` có chế độ `soát`: nhìn ảnh màn thật sau khi code (bước 5c của `/feature`), ảnh chụp bằng lệnh `shots` của `scripts/user-test/browser.mjs`.
3. Spec có mục "Hiệu năng"; `analyst` điền, `implementer` làm theo, `reviewer` kiểm.
4. `pnpm bundle:check` (trong `pnpm verify` và CI) chặn dung lượng tải đầu. Trần ở `scripts/bundle/bundle-size.ts`, nâng được nhưng phải nêu lý do trong PR.
5. Review phải do một ngữ cảnh khác với bên viết code. Không có subagent thì ghi "chưa review độc lập" và chưa đóng story; chỉ user được bỏ qua, quyền uỷ của `/campaign` không bao gồm việc này. Ngoại lệ: `/bugfix` có diff nhỏ, không đụng vùng bắt buộc review, orchestrator tự rà và ghi lý do.
6. Hai `CLAUDE.md` con chỉ giữ luật, có giới hạn độ dài trong `scripts/docs/doc-paths.test.ts`. Chi tiết chuyển sang `docs/architecture/backend-reference.md` và `docs/architecture/web-reference.md`.
7. Luật kiểm được bằng máy thì kiểm bằng máy, chốt ở `pnpm verify` và CI: `scripts/docs/story-log.test.ts` (story đóng phải ghi review độc lập, bước 5c, mục "Hiệu năng"; story đóng trước 2026-12-26 được miễn) và `pnpm migrations:check`.
8. Hook `.claude/hooks/guard-edit.mjs` chỉ để chặn sớm khi agent dùng Edit/Write: `implementer` không sửa e2e, không ai sửa migration đã merge hay `tokens.css`. Không dùng hook để chạy typecheck, test hay `verify`: chậm, và code đang dở thường đỏ.

## Hệ quả
- Test chỉ thấy Workflow log có ghi, không chứng minh được review đã diễn ra. Hook không thấy sửa file qua Bash và không nhận ra `general-purpose` đang đóng vai `implementer`; phần đó do e2e lock và CI giữ.
- Story có UI tốn thêm một lượt opus và vài phút chụp màn. Story không có UI không đổi.
- `pnpm verify` thêm một lần build web, khoảng 6 giây.
- Agent phải tự tra file chi tiết khi sửa vùng có ngoại lệ; quên tra là rủi ro mới. Giảm bằng dòng liệt kê file ngoại lệ trong `CLAUDE.md` và bằng test kiến trúc sẵn có.
- Trần bundle đặt sát mức hiện tại nên chỉ chặn phình thêm, chưa làm app nhanh hơn. Tách bundle theo tool là việc riêng.
- `designer` cũng là Claude nên có thể cùng điểm mù với bên code; phản hồi dùng thật vẫn là bằng chứng mạnh nhất.

## Bổ sung 199: trần theo phần chung và từng tool (2026-12-26)
Sau khi web tách theo tool (ADR-0017 "Bổ sung 199"), một con số "tải đầu" không còn nói được gì. `pnpm bundle:check` dựng bản riêng có manifest ra thư mục tạm và chặn từng dòng:

- JS phần chung: entry cộng mọi import tĩnh và `import()`, trừ đích là `pages.ts`.
- JS mỗi tool: phần chung cộng mọi file mà `pages.ts` của tool kéo theo, qua cả import tĩnh lẫn `import()`.
- CSS: mọi file CSS của bản dựng.

Vượt trần, bằng 0, có `pages.ts` mà không có trần hay ngược lại đều đỏ. Trần đặt cao hơn số đo ngày 2026-12-26 khoảng 5%. Không bị tính: worker của luồng đẩy, font, file tải bằng `fetch`.
