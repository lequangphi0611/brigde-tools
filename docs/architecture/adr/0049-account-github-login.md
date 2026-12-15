# ADR-0049: GitHub login của tài khoản ở Identity & Access, tra GHES lười qua port, cache theo login hiệu lực

- Trạng thái: Proposed
- Ngày: 2026-12-15
- Liên quan: story 104 (spec `docs/features/104-my-github-login/spec.md`), epic `docs/product/epics/relevant-inbox.md` (Nhật ký quyết định 2026-12-15 (2), GATE 3 (7); Phản biện 6, 8; "ADR cần viết" 2), spike 110 (`docs/features/110-ghes-assignee-spike/spec.md`, kết quả ở `docs/spikes/ghes-assignee-login.md`, chưa có), ADR-0008 (migration chỉ thêm), ADR-0010 (port `GitHubGateway`, contract test, fake gh), ADR-0028 (context nền tảng không import tool), ADR-0030 (tài khoản), ADR-0035 (sửa username 033), ADR-0048 (read state theo người, chuông của mọi người có translator)

## Bối cảnh
- User chốt (epic, 2026-12-15): "tôi" = trường **GitHub login** riêng của tài khoản app, mặc định bằng username app, người dùng tự sửa (tên đăng nhập không đổi); server tra login trên GHES bằng tài khoản `gh` sẵn có; chuông hiện trạng thái khớp. Admin sửa login của người khác: ngoài đợt này (GATE 3 (7)).
- Username app vốn là "username GitHub tự khai" (029 GATE 4) nhưng admin sửa được (033) và cho phép `_`; login GHES của công ty không có `_` (epic F9).
- Translator là tool duy nhất có `gh` (`GitHubGateway`, ADR-0010). Identity & Access là context nền tảng, không import tool; đã có tiền lệ port do composition root cài bằng `GitHubGateway` của translator theo cấu trúc (`ServerGitHubLogin`, 029).
- 105 sẽ lọc chuông/Inbox theo login này; 104 chỉ lưu, tra và hiện trạng thái (chưa lọc).
- E2E đã khoá: harness admin `fake-user` trùng login `gh` của `FakeGitHub` (`checkAccess`). Nếu tài khoản mặc định "khớp", 105 sẽ lọc chuông của mọi e2e cũ về 0 (epic Phản biện 6). `harness.failGitHub(n)` đếm lần gọi bất kỳ method của `FakeGitHub`.
- Spike 110 chưa có kết quả trên GHES: chưa biết `user(login:)` có dùng được với token hiện có, có phân biệt hoa thường, có trả `null` không kèm lỗi, có coi login của org là user không.

## Các lựa chọn
- **Chỗ đặt:** (a) Identity & Access: cột trên tài khoản, tra GHES qua port mới của Identity, adapter ở composition root bọc `GitHubGateway`; tool nhận kết quả qua tham số như `viewerOf`/`projectScopeOf`. (b) Translator (như liên kết định danh Jira của Worklog, 089): bảng theo người xem trong Tracking, trang sửa trong tool.
- **Lúc tra:** (a) lười, đồng bộ khi đọc trạng thái (chuông, trang Tài khoản), có cache; (b) chạy nền (lúc khởi động, khi tạo tài khoản, định kỳ) + tín hiệu đẩy khi xong; (c) chỉ khi người dùng bấm lưu/kiểm tra.
- **Lưu kết quả tra:** (a) bảng SQLite; (b) bộ nhớ server (như bản đếm nhắc log work 092).
- **Port GitHub:** (a) thêm `findUser` vào `GitHubGateway` (contract test chạy cả `FakeGitHub` và `GhCliGateway` + fake gh); (b) dùng thẳng `GhCliGateway.lookupUser` của 110 ngoài port.

## Quyết định (đề xuất)
1. **Chỗ đặt (a), Identity & Access.** Login là thuộc tính của tài khoản (lời user), sửa trên trang Tài khoản của nền tảng, mặc định suy từ `Username` (cùng context), nên sửa username (033) kéo theo mà không cần event. (b) buộc translator đọc username qua port mới, buộc trang Tài khoản nhúng UI của tool (thanh con khu Tài khoản đã khoá hai mục ở 073), và trùng lặp khi tool GitHub khác xuất hiện.
2. **Lưu:** cột `user_account.github_login TEXT NULL` (migration `0031`); `NULL` = "dùng username". Login hiệu lực = `github_login ?? username`. Người dùng gõ đúng username (không phân biệt hoa thường) hoặc để trống → lưu `NULL`. Cú pháp như `Username` (1–39 ký tự `A–Z a–z 0–9 - _`, không bắt đầu/kết thúc bằng `-`/`_`, không `--`), bỏ khoảng trắng hai đầu và một `@` đầu. Không dùng để phân quyền, không duy nhất (hai tài khoản cùng login được: không chặn, chỉ là tự khai).
3. **Kết quả tra (a) bảng** `github_login_check (user_id PK, login_key, result, github_login, reason, checked_at)`: `result` ∈ `matched` | `not_found` | `unchecked`; `login_key` = login hiệu lực chữ thường lúc tra; `github_login` = login GHES trả về (chỉ `matched`); `reason` = mã lỗi (chỉ `unchecked`). Kết quả chỉ có hiệu lực khi `login_key` = login hiệu lực hiện tại, nên đổi login hay đổi username tự làm kết quả cũ hết hiệu lực. Lưu bền để sau khởi động lại chuông có trạng thái ngay và 105 đọc được trạng thái của mọi tài khoản lúc poll mà không gọi `gh`.
4. **Lúc tra (a), lười và đồng bộ:** đọc trạng thái (chuông qua `GET /api/unread`, trang Tài khoản) mà kết quả vắng, khác `login_key`, `matched`/`not_found` cũ hơn 24 giờ, hoặc `unchecked` cũ hơn 10 phút (giờ `Clock`; `now < checked_at` coi là còn mới) → tra ngay, chờ tối đa 5 giây, rồi lưu. Lưu login (`PUT`) luôn tra lại. Gộp các lần tra đang chạy theo (tài khoản, `login_key`) trong bộ nhớ. Hết 5 giây hoặc lỗi → `unchecked`. Gọi `gh` ngoài transaction; ghi kết quả trong một `UnitOfWork` riêng. Không chạy nền, không chủ đề đẩy mới. (b) đúng hơn về độ trễ nhưng thêm vòng đời tác vụ nền và tín hiệu; (c) để tài khoản không bao giờ mở trang Tài khoản mãi "chưa khớp", trái ý "mặc định bằng username".
5. **Port GitHub (a):** `GitHubGateway.findUser(login): Promise<{ login } | null>`: `null` = không có user đó (gồm `user` null không kèm lỗi); lỗi hệ thống ném `GitHubFailure` như các method khác. `GhCliGateway.findUser` bọc `lookupUser` của 110 (GraphQL `user(login:)`, login là biến qua stdin, phân loại bằng `errorTypes`). Nếu kết quả 110 trên GHES khác (GraphQL không dùng được với token → REST `users/<login>`; `null` có nghĩa khác) thì chỉ sửa adapter thật + fake gh, port và Identity không đổi.
6. **Port Identity:** `GitHubUserDirectory.find(login)` → `found(login)` | `not_found` | `unavailable(reason)`, không ném; adapter ở `server/identity/` bọc `{ findUser }` theo cấu trúc, cài ở composition root (như `createServerGitHubLogin`), kèm giới hạn 5 giây.
7. **`FakeGitHub` mặc định không biết login nào** (kể cả `fake-user`): biết login qua `GitHubFixture.users` và một lệnh harness riêng; so không phân biệt hoa thường và trả login như đã nạp (giả định của fake, như `fake-gh.mjs` ở 110). `findUser` **không** chịu `failNext` (`harness.failGitHub`), có công tắc lỗi riêng, để lần tra lười của chuông không ăn mất lỗi mà e2e cũ đã cài cho poller. `fake-gh.mjs` giữ hành vi 110 (biết login của `Viewer`): contract test chỉ dùng login trong `users`.
8. **Tool nhận kết quả qua tham số:** kiểu kernel `GitHubIdentity = { state: "matched"; login } | { state: "unmatched" }` (`not_found` và `unchecked` đều là `unmatched`); `registerTranslatorApi` nhận thêm `githubIdentityOf(c): Promise<GitHubIdentity>`. Translator không import Identity.
9. **Không ghi login vào log, diagnose, CLI.** Log `[auth]` chỉ có id tài khoản, nguồn (`username`/`custom`), mã kết quả và mã lỗi.

## Hệ quả
- Một lần gọi `gh` mỗi tài khoản mỗi ngày (và mỗi 10 phút khi GHES lỗi); lần đọc chuông đầu tiên sau khi đổi login hay hết hạn có thể chờ tới 5 giây.
- Tab khác của chính người đó thấy trạng thái mới ở lần làm mới chuông kế tiếp (tín hiệu 052 hoặc poll dự phòng), không tức thì.
- Kết quả `matched` cũ tới 24 giờ sau khi login GHES đổi tên; người dùng bấm "Kiểm tra lại" để tra ngay.
- Login của org có thể bị tra là "khớp" nếu GHES coi nó là user (110 đo `ownerAsUser`); chấp nhận vì chỉ ảnh hưởng chuông của chính người tự khai.
- Hoa thường: hiển thị login GHES trả về; 105 so login không phân biệt hoa thường. Nếu 110 cho thấy GHES phân biệt hoa thường khi tra (`selfUpper=NOT_FOUND`), người dùng phải gõ đúng; mô hình không đổi.
- 105 cần thêm port liệt kê login hiệu lực + trạng thái của mọi tài khoản (cho phát hiện "vừa được assign" lúc poll); đọc từ bảng của quyết định 3.
