# 104 — GitHub login của tôi

- Trạng thái: done
- Tool: platform (Identity & Access, trang Tài khoản, shell chuông) + translator (port `GitHubGateway.findUser`, `GET /api/unread`, dữ liệu chuông)
- Context: **Identity & Access** (GitHub login của tài khoản, kết quả tra, port `GitHubUserDirectory`, migration `0031`); **Tracking** (adapter + fake + contract của `findUser`; `UnreadQuery`/route trả trạng thái khớp); web shell (`Bell`, trang Tài khoản) + web translator (dữ liệu chuông)
- Cần UI: **có** (mục mới trên trang Tài khoản `/account`; một dòng trạng thái mới trong panel chuông)

> **Nguồn:** dòng 104 của `docs/product/roadmap.md`; epic `docs/product/epics/relevant-inbox.md`: Nhật ký quyết định 2026-12-15 (2) (user chốt: "tôi" = trường GitHub login riêng của tài khoản, mặc định bằng username app, member tự sửa, tên đăng nhập không đổi; server tra login trên GHES bằng `gh` sẵn có; chuông hiện "Đang lọc theo `x`" hoặc "Chưa khớp GitHub, đang hiện tất cả"; chưa khớp thì hiện mọi issue trong phạm vi; login GHES công ty không có `_`), GATE 3 (7) (admin sửa login của người khác: ngoài đợt này), Phản biện 6 (`FakeGitHub` mặc định không biết login nào), Phản biện 8, mục 8 dòng 104 ("Chưa lọc gì"), "ADR cần viết" 2. Epic đã chốt các quyết định này; spec không đổi chúng. Nền: 029 (tài khoản), 033 (admin sửa username), 073 (khu Tài khoản, thanh con), 103 (chuông của mọi người có translator, ADR-0048), 110 (tra login bằng GraphQL `user(login:)` qua `GhCliGateway.lookupUser`, ngoài port).

## User story
Là admin hoặc member có translator, tôi muốn app biết GitHub login của tôi (mặc định là username app, tự sửa được trên trang Tài khoản) và cho tôi thấy ngay trên chuông login đó đã khớp với một người dùng GHES chưa, để story 105 lọc chuông "liên quan tới tôi" theo đúng người, và tôi tự sửa được khi username app khác login GitHub.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng story.** 104 chỉ thêm danh tính GitHub và trạng thái khớp. Không lọc chuông hay Inbox (105, 107), không lý do (109), không Quan tâm (106). Admin sửa login của member: ngoài đợt này (GATE 3 (7)).
2. **Câu chữ của chuông ở 104 (quyết định của analyst, D-7).** Epic chốt hai câu cho chuông sau khi epic xong: "Đang lọc theo `x`" / "Chưa khớp GitHub, đang hiện tất cả". Nhưng dòng 104 của chính epic ghi "Chưa lọc gì": ở 104 chuông của người đã khớp **chưa** lọc. Hiện "Đang lọc theo `x`" ở 104 là nói sai với người dùng trong suốt cổng dùng thật M1 (vài ngày). Vì vậy ở 104: chưa khớp → đúng câu của epic "Chưa khớp GitHub, đang hiện tất cả" (đúng cả ở 104 lẫn sau 105); đã khớp → câu trung tính nêu login đã khớp (vd. "Đã khớp GitHub: `x`", designer chốt), 105 đổi thành "Đang lọc theo `x`". E2E của 104 khoá trạng thái (`data-state`) và login (`bell-github-login`), **không** khoá câu của trạng thái đã khớp, nên 105 đổi câu mà không re-lock. Phương án theo chữ epic: Câu hỏi 2.
3. **Giữ e2e đã khoá:** `FakeGitHub` mặc định không biết login nào (kể cả `fake-user`), nên admin mặc định của harness luôn "chưa khớp" (epic Phản biện 6, "không nên cắt"). Ở 104 điều này chỉ thêm một dòng vào panel chuông; ở 105 nó giữ chuông của mọi e2e cũ không bị lọc.
4. **Bẫy `harness.failGitHub` (rủi ro chính với e2e đã khoá).** `failGitHub(n)` làm `n` lần gọi **bất kỳ** method kế tiếp của `FakeGitHub` ném lỗi. Nếu lần tra login lười của chuông đi qua cùng bộ đếm, nó ăn mất lỗi mà e2e cũ (009, 011, 013a, 013b, 022, 023, 029, 061 dùng `failGitHub`) cài cho poller/`checkAccess`/wizard → các test đó đỏ. Vì vậy `findUser` của `FakeGitHub` **không** chịu `failNext`, có công tắc lỗi riêng (D-4, AC-5, AC-13).
5. **Bẫy thứ tự Tab (084 AC-4, đã khoá, không trong danh sách re-lock):** mở chuông bằng bàn phím, Tab đầu tiên phải tới `bell-mark-all-read`. Dòng trạng thái có lối sang trang Tài khoản (một link) nên phải nằm **sau** nút "Đánh dấu tất cả đã đọc" theo thứ tự DOM (D-7, AC-9).
6. **Bẫy thanh con khu Tài khoản (073, đã khoá):** 073 khoá thanh con đúng hai mục "Thông tin" · "Key AI" theo thứ tự. Nên GitHub login là **một mục mới trong trang "Thông tin" (`/account`)**, không phải trang/mục thanh con mới. 029 chỉ khoá `account-page`, `account-username`, form mật khẩu bằng `data-testid`: thêm mục không phá.
7. **Chỗ đặt (ADR-0049 nháp):** Identity & Access, không phải translator. Login là thuộc tính tài khoản, sửa trên trang của nền tảng, mặc định suy từ `Username` (cùng context) nên sửa username (033) kéo theo không cần event; translator nhận kết quả qua tham số như `viewerOf`/`projectScopeOf`. Phương án translator (kiểu liên kết Jira 089) buộc tool đọc username qua port mới và nhúng UI tool vào khu Tài khoản (Câu hỏi 1).
8. **Phụ thuộc spike 110 (chưa có kết quả GHES).** Thiết kế theo mặc định của 110: tra bằng GraphQL `user(login:)` (`GhCliGateway.lookupUser`). Ánh xạ sang port mới `findUser`: `ok` → khớp; `not_found` và `null` (user null không kèm lỗi) → không có; `err` → lỗi (`GitHubFailure`). Nếu kết quả 110 khác: `self`/`missing` = `ERR` → đổi adapter sang REST `users/<login>`; `missing=NULL` → đã gộp vào "không có"; `selfUpper=NOT_FOUND` (GHES phân biệt hoa thường) → người dùng phải gõ đúng hoa thường, mô hình không đổi; `ownerAsUser=OK` → login org có thể "khớp" (chấp nhận, chỉ ảnh hưởng chuông của chính người tự khai; ghi ở ADR-0049 Hệ quả). Mọi thay đổi theo 110 chỉ nằm ở `GhCliGateway.findUser` + `fake-gh.mjs`; port, Identity, web, e2e không đổi.
9. **Không lộ login.** Login là dữ liệu công ty (epic mục 5): không vào `app.log`, `pnpm diagnose`, CLI `user list`, thông báo lỗi. Log chỉ có id tài khoản, nguồn, mã kết quả, mã lỗi (AC-3, AC-4).
10. **Cỡ: M, sát trần** (epic ước S, "sát M nếu cần port mới trên `GitHubGateway` + `fake-gh.mjs`": đúng trường hợp đó). Server: migration, VO + hàm thuần, 2 use case + cache tra, port Identity + adapter, `findUser` trên port + 2 adapter + contract, 2 route + trường mới của `/api/unread`, harness. Web: mục trang Tài khoản, dòng chuông. Nếu vượt một ngày: **104a** server + harness (AC-1…AC-8) và **104b** web + e2e (AC-9…AC-16). 105 cần cả hai.

## Quyết định thiết kế (đề xuất, chốt ở GATE 1)

### D-1. GitHub login của tài khoản (Identity & Access, domain thuần)
- `UserAccount` thêm `githubLogin: string | null` (cột `user_account.github_login`, migration `0031`; `null` = "dùng username").
- **Login hiệu lực** `effectiveGitHubLogin(account) = account.githubLogin ?? account.username`; **khoá** = chữ thường.
- `parseGitHubLoginInput(input, username)` (thuần) → `{ githubLogin: string | null }` | `invalid_github_login`:
  - bỏ khoảng trắng hai đầu, rồi bỏ **một** `@` đầu;
  - chuỗi rỗng → `null`; trùng username không phân biệt hoa thường → `null`;
  - còn lại theo cú pháp như `Username` (1–39 ký tự `A–Z a–z 0–9 - _`, không bắt đầu/kết thúc bằng `-`/`_`, không `--`); sai → `invalid_github_login`. Giữ `_` vì username app cho phép và GHES khác có thể có; login công ty không có `_` thì tra sẽ ra "không có".
- Không duy nhất (hai tài khoản cùng login được), không dùng để phân quyền.

### D-2. Kết quả tra và lúc tra
- **Kết quả tra** `GitHubLoginCheck { userId, loginKey, result: "matched" | "not_found" | "unchecked", githubLogin: string | null, reason: string | null, checkedAt }` (bảng `github_login_check`, khoá `user_id`). `githubLogin` = login GHES trả về (chỉ `matched`); `reason` = mã lỗi (chỉ `unchecked`, vd `network`, `timeout`, `not_authenticated`).
- **Trạng thái GitHub login** của tài khoản (tính, không lưu) `githubLoginStatus(account, check | null)`: `check` vắng hoặc `check.loginKey ≠` khoá login hiệu lực → `unchecked` (chưa tra login này); còn lại → `check.result`.
- **Cần tra lại** `checkDue(account, check | null, now)` (thuần): vắng / khác khoá → có; `matched`/`not_found` và `now − checkedAt ≥ 24 giờ` → có; `unchecked` và `now − checkedAt ≥ 10 phút` → có; `now < checkedAt` → không (đồng hồ lùi). Còn lại không.
- **Tra lười, đồng bộ:** đọc trạng thái (use case `GetGitHubLogin`, dùng bởi `GET /api/account/github-login` và bởi `githubIdentityOf` của `GET /api/unread`) mà `checkDue` → gọi `GitHubUserDirectory.find(loginHiệuLực)` **ngoài** transaction, chờ tối đa 5 giây, rồi ghi kết quả trong một `UnitOfWork` (ghi theo `loginKey` đã tra; đọc lại chỉ tin kết quả khi khoá khớp, nên một lần tra cũ về muộn không đè trạng thái của login mới). Các lần đọc đồng thời của cùng (tài khoản, khoá) dùng chung một lần tra đang chạy (bộ nhớ server).
- `SetGitHubLogin.set(userId, input)` lưu (D-1) rồi **luôn** tra lại (bỏ qua `checkDue`). Nút "Kiểm tra lại" gửi lại đúng thiết lập đang lưu (`PUT` cùng giá trị).
- Đổi username (033, `ChangeUsername`) khi đang "dùng username" làm khoá đổi → lần đọc kế tiếp tra lại. Không event mới.
- Không chạy nền, không chủ đề đẩy mới (ADR-0049 quyết định 4).

### D-3. Port
- **Identity:** `GitHubUserDirectory.find(login)` → `{ kind: "found", login }` | `{ kind: "not_found" }` | `{ kind: "unavailable", reason }`; không ném. Adapter `server/identity/` bọc một nguồn có `findUser(login)` theo cấu trúc (context nền tảng không import tool), giới hạn 5 giây (hết giờ → `unavailable("timeout")`), `GitHubFailure` → `unavailable(<reason>)`, lỗi khác → `unavailable("process_failed")`. Composition root cài bằng `GitHubGateway` của translator (thật hoặc `FakeGitHub`), như `createServerGitHubLogin`.
- **Translator (ADR-0010):** `GitHubGateway.findUser(login): Promise<{ readonly login: string } | null>`. `null` = không có user đó; lỗi hệ thống ném `GitHubFailure`. Không ghi DB, không phát event.
  - `GhCliGateway.findUser` bọc `lookupUser` của 110: `ok` → `{ login }` (login GHES trả về); `not_found`, `null` → `null`; `err(reason)` → ném `GitHubFailure(reason)`. `lookupUser` và `github-check` không đổi.
  - Contract test (`github-gateway.contract.ts`) chạy cả `FakeGitHub` và `GhCliGateway` + `fake-gh.mjs` trên fixture có `users`: login có trong `users` (khác hoa thường) → login như trong `users`; login không có → `null`. Không kiểm login của `Viewer` (`fake-gh.mjs` biết `fake-user` theo 110, `FakeGitHub` thì không: khác biệt có chủ đích, ghi ở `docs/architecture/testing-harness.md`).

### D-4. `FakeGitHub` và harness
- `FakeGitHub.findUser`: biết login trong `GitHubFixture.users` (khi `load`) cộng tập do harness nạp; **mặc định rỗng** (không biết `fake-user`); so không phân biệt hoa thường, trả login như đã nạp. **Không** đi qua `failNext`/`maybeFail`; có công tắc riêng `failNextUserLookup(count, reason)`. Đếm số lần gọi (`userLookups`) cho e2e kiểm cache. `reset()` xoá tập login, công tắc, bộ đếm.
- Harness (route `/__test__/…`, fixture `e2e/support/harness.ts`): `setGitHubUsers(logins)` (thay toàn bộ tập), `failGitHubUserLookup(count, reason)`, `gitHubUserLookups()` → số. `/reset` và `/identity/clear` xoá bảng `github_login_check`; cột `github_login` đi theo tài khoản.

### D-5. HTTP
| Route | Mức | Thân / kết quả |
|---|---|---|
| `GET /api/account/github-login` | `{ tool: "app", access: "read" }` (createApiRouter: GET ⇔ read; chỉ trả dữ liệu của người gọi) | 200 `GitHubLoginView` của **chính người gọi**; có thể tra lười (D-2) |
| `PUT /api/account/github-login` | `{ tool: "app", access: "self" }` | thân strict `{ login: string \| null }` (`null` hoặc `""` = dùng username); 200 `GitHubLoginView` sau khi lưu + tra; `400 { error: "invalid_github_login" }` (cú pháp) / `400 { error: "invalid_input" }` (thân sai); không lưu gì khi lỗi |
| `GET /api/unread` (translator, đã có) | read | thêm trường `github: { state: "matched", login } \| { state: "unmatched" }` cho người gọi; các trường cũ không đổi; **không lọc** gì |
- `GitHubLoginView = { login: string /* login hiệu lực */, source: "username" | "custom", status: { state: "matched", githubLogin: string, checkedAt } | { state: "not_found", checkedAt } | { state: "unchecked", reason: string | null, checkedAt: string | null } }`. `unchecked` với `reason: null, checkedAt: null` chỉ xảy ra khi đọc không tra được (không có ở đường thường vì đọc là tra).
- Cổng 401 → `403 password_change_required` → `403 forbidden` → 415 giữ nguyên. Route tool `app`: mọi người đã đăng nhập (kể cả member không có translator; web chỉ hiện mục khi có translator, Câu hỏi 6).
- `registerTranslatorApi` nhận thêm tham số `githubIdentityOf: (c) => Promise<GitHubIdentity>` (kiểu kernel `GitHubIdentity = { state: "matched"; login: string } | { state: "unmatched" }`; `not_found` và `unchecked` đều là `unmatched`). Translator không import Identity.
- Log `[auth] GITHUB_LOGIN_SET user=<id> source=<username|custom>` khi lưu; `[auth] GITHUB_LOGIN_CHECK user=<id> result=<matched|not_found|unchecked>[ reason=<mã>]` khi kết quả khác kết quả đã lưu trước đó (không log mỗi lần tra lại cùng kết quả). Không bao giờ in login (đã gõ, hiệu lực hay GHES trả về).
- Route ghi tool `app` đã phát `admin.*` + `revalidate` (052); không thêm chủ đề. Trang Tài khoản làm mới chuông của tab đang mở sau khi lưu (mặc định: invalidate mọi query React Query, vì trang nền tảng không biết khoá query của tool); tab khác cập nhật ở lần làm mới chuông kế tiếp.

### D-6. Trang Tài khoản (`/account`, mục "Thông tin")
- Mục mới "GitHub login" trong trang `/account` (không thêm mục thanh con: 073), chỉ hiện với người thấy translator (admin luôn; member có quyền translator).
- Hiện: login hiệu lực + nguồn ("theo username" / "tự đặt"), trạng thái (đã khớp + login GHES trả về / không có trên GitHub / chưa kiểm được), ô sửa, Lưu, "Dùng username" (khi đang tự đặt), "Kiểm tra lại"; trạng thái đang lưu/kiểm (tới 5 giây); lỗi cú pháp tại ô; lỗi mạng của app.
- Nhãn "Username GitHub" của dòng tên đăng nhập trên trang này: Câu hỏi 7 (mặc định đổi thành "Tên đăng nhập"; `account-username` không đổi).

### D-7. Chuông
- `BellData` (shell, ADR-0017) thêm trường tuỳ chọn cho **dòng trạng thái** do tool cung cấp (vd `status?: { state: "matched" | "unmatched"; login?: string }` + câu và lối đi do tool dựng; tên do implementer chọn). Translator điền từ `github` của `/api/unread`. Tool không cung cấp → shell không vẽ gì (DOM như cũ).
- Vẽ trong panel chuông khi dữ liệu đã tải (`ok`), kể cả khi không có issue chưa đọc; không vẽ ở trạng thái đang tải/lỗi. **Sau** nút "Đánh dấu tất cả đã đọc" theo thứ tự DOM (084 AC-4). Huy hiệu số và danh sách không đổi (104 chưa lọc).
- Câu: chưa khớp = **"Chưa khớp GitHub, đang hiện tất cả"** (khoá ở e2e); đã khớp = câu trung tính nêu login (designer chốt; **không** "Đang lọc theo" ở 104, Phản biện 2); cả hai có lối sang `/account` (link). Bấm lối thì đi tới `/account` và panel đóng (hành vi đóng khi đổi trang đã có).

### D-8. Không đổi
- Toast Windows, read state (103), phạm vi project, Inbox, Hàng đợi, Tình trạng, `github-check`/`lookupUser` (110), `ServerGitHubLogin` (029), trang `/setup` và câu "Nhập username GitHub" (029 khoá), màn Thành viên (033: admin không thấy, không sửa login của người khác), CLI `user list` (không in login).

## Acceptance criteria
Dữ liệu chung e2e: sau `reset` có admin `fake-user`; GitHub giả **không biết login nào** (D-4). "Một board" = `seedIssues([I_A, I_B])` (I_A `acme/web#12` "ログイン画面が崩れる"), BASELINE rỗng rồi phát hiện, `runTranslation` (cả hai chưa đọc với `fake-user`, như 006b). "Member DN" = `createAccount({ username: "dong-nghiep", role: "member" })` + `setAccess(…, [{ tool: "translator", projects: ["org:fake/1"] }])`, phiên trong browser context riêng (như 031/103). `data-testid`, `data-state`, URL, mã lỗi API là hợp đồng; câu chữ chỉ khoá câu "Chưa khớp GitHub, đang hiện tất cả".

```gherkin
Scenario: AC-1 Nhập GitHub login và login hiệu lực (domain, thuần)
  Given username "dong-nghiep"
  Then parseGitHubLoginInput("  @dn-github ") → githubLogin "dn-github"
  And "" , "   ", "@" (sau khi bỏ @ là rỗng) → githubLogin null
  And "DONG-NGHIEP", "@dong-nghiep" → githubLogin null (trùng username)
  And "a b", "-abc", "abc-", "a--b", "a/b", "x" lặp 40 lần → invalid_github_login
  And "ab_cd" → "ab_cd"
  And effectiveGitHubLogin({ username "dong-nghiep", githubLogin null }) = "dong-nghiep"; với githubLogin "dn-github" = "dn-github"

Scenario: AC-2 Trạng thái và cần tra lại (domain, thuần)
  Given tài khoản có login hiệu lực "Abc"
  Then không có kết quả tra → trạng thái unchecked, checkDue true
  And kết quả loginKey "abc" matched lúc T → trạng thái matched; checkDue tại T + 23h59m false, tại T + 24h true
  And kết quả loginKey "khac" (login hiệu lực đã đổi) → trạng thái unchecked, checkDue true
  And not_found lúc T → checkDue false tại T + 1h, true tại T + 24h
  And unchecked lúc T → checkDue false tại T + 9m59s, true tại T + 10m
  And now < checkedAt → checkDue false

Scenario: AC-3 Tra lười, cache, gộp, lỗi (use case GetGitHubLogin, SQLite :memory:)
  Given tài khoản u1 "dong-nghiep" dùng username; GitHubUserDirectory giả biết "Dong-Nghiep"; Clock = T
  When GetGitHubLogin(u1) hai lần
  Then directory được gọi đúng một lần với "dong-nghiep"; kết quả matched, githubLogin "Dong-Nghiep", checkedAt T
  When hai lần đọc đồng thời của u2 (chưa tra) mà directory trả lời chậm
  Then directory được gọi đúng một lần cho u2
  When directory của u3 không trả lời sau 5 giây
  Then kết quả u3 là unchecked, reason "timeout"; đọc lại tại T + 5 phút không gọi directory; tại T + 10 phút gọi lại
  When directory trả unavailable("not_authenticated") cho u4
  Then u4 unchecked, reason "not_authenticated"
  When ChangeUsername đổi username của u1 thành "dn-2" (u1 vẫn dùng username)
  Then GetGitHubLogin(u1) gọi directory với "dn-2"
  And mọi dòng log [auth] của kịch bản không chứa "dong-nghiep", "Dong-Nghiep", "dn-2"; GITHUB_LOGIN_CHECK chỉ ghi khi kết quả đổi
  And một lần tra cho khoá cũ về sau khi login đã đổi không làm trạng thái của login mới thành kết quả đó

Scenario: AC-4 Lưu GitHub login (use case SetGitHubLogin)
  Given u1 "dong-nghiep" đã matched lúc T (khoá "dong-nghiep")
  When SetGitHubLogin(u1, "dn-github") lúc T + 1 phút, directory biết "dn-github"
  Then cột github_login = "dn-github"; directory được gọi (dù kết quả cũ còn mới); view login "dn-github", source custom, matched
  When SetGitHubLogin(u1, "a b")
  Then invalid_github_login; github_login và kết quả tra không đổi; directory không được gọi
  When SetGitHubLogin(u1, null) hoặc "DONG-NGHIEP"
  Then github_login = NULL; view source username, login "dong-nghiep"; directory được gọi
  When SetGitHubLogin(u1, giá trị đang lưu) ("Kiểm tra lại")
  Then directory được gọi lại, checkedAt mới
  And log [auth] GITHUB_LOGIN_SET user=<id> source=<…> không chứa login

Scenario: AC-5 Port findUser (contract + FakeGitHub)
  Given fixture có users ["ZZ-User"]
  Then với cả FakeGitHub và GhCliGateway + fake-gh: findUser("zz-user") → { login: "ZZ-User" }; findUser("khong-co") → null; login đi qua biến GraphQL trong stdin (GhCliGateway)
  And GhCliGateway.findUser: lookupUser "null" → null; err(network) → ném GitHubFailure("network")
  And FakeGitHub sau reset: findUser("fake-user") → null (mặc định không biết login nào)
  And FakeGitHub.failNext(1, "network") rồi findUser(…) → không ném; lần gọi scanProject kế tiếp vẫn ném GitHubFailure("network")
  And FakeGitHub.failNextUserLookup(1, "timeout") → findUser ném GitHubFailure("timeout") một lần; userLookups đếm mọi lần gọi
  And adapter GitHubUserDirectory: nguồn ném GitHubFailure("scope_missing") → unavailable("scope_missing"); nguồn treo > 5 giây → unavailable("timeout"); lỗi khác → unavailable("process_failed")

Scenario: AC-6 Migration 0031 (SQLite :memory:)
  Given DB ở schema 0030 có admin A (id 1) và member M (id 2)
  When chạy migration 0031
  Then user_account có cột github_login, NULL với A và M; bảng github_login_check rỗng
  And harness /reset và /identity/clear làm bảng github_login_check rỗng

Scenario: AC-7 Bảng route
  When dựng app và đọc bảng route /api/*
  Then có GET /api/account/github-login (tool "app", mức read) và PUT /api/account/github-login (tool "app", mức self)
  And mọi route khác không đổi URL, tool, mức, thứ tự (GET /api/unread vẫn read, tool translator, không adminOnly)

Scenario: AC-8 HTTP
  Given admin fake-user và member DN có phiên; GitHub giả biết "dn-github"
  Then DN: GET /api/account/github-login → 200 { login: "dong-nghiep", source: "username", status.state: "not_found" }
  And DN: PUT { login: "dn-github" } → 200 { login: "dn-github", source: "custom", status: { state: "matched", githubLogin: "dn-github" } }
  And fake-user: GET → login "fake-user", not_found (không thấy gì của DN)
  And DN: GET /api/unread → 200, có github { state: "matched", login: "dn-github" }; count và items như trước 104
  And fake-user: GET /api/unread → github { state: "unmatched" }
  And PUT { login: "a b" } → 400 invalid_github_login; PUT { } hoặc { login: 5 } hoặc trường lạ → 400 invalid_input; thiếu JSON → 415; không cookie → 401
  And tài khoản đang buộc đổi mật khẩu: GET /api/account/github-login → 403 password_change_required

Scenario: AC-9 Web: logic thuần
  Then dữ liệu chuông của translator ánh xạ github unmatched → dòng trạng thái state "unmatched" (câu "Chưa khớp GitHub, đang hiện tất cả", lối "/account"); matched → state "matched" kèm login
  And shell Bell: BellData không có dòng trạng thái → không render phần tử "bell-github-status"
  And trong panel, "bell-github-status" đứng sau "bell-mark-all-read" theo thứ tự DOM
  And mục "account-github" hiện khi phiên có translator (admin hoặc member có quyền translator), không hiện khi member chỉ có tool khác
  And API client: PUT gửi { login: null } khi chọn "Dùng username"; "Kiểm tra lại" gửi lại thiết lập đang lưu

Scenario: AC-10 E2E: mặc định harness chưa khớp, chuông không lọc
  Given một board (I_A, I_B chưa đọc với fake-user)
  When fake-user mở "/" và bấm "bell"
  Then "bell-count" = "2" và có 2 "bell-item"
  And "bell-github-status" có data-state "unmatched" và chứa "Chưa khớp GitHub, đang hiện tất cả"; không có "bell-github-login"
  When đóng chuông, focus "bell", nhấn Enter rồi Tab
  Then "bell-mark-all-read" có focus
  When bấm "bell-github-link"
  Then URL là "/account", "bell-panel" ẩn, "account-github" hiện
  And "account-github-login" chứa "fake-user", "account-github-source" có data-source "username", "account-github-status" có data-state "not_found"

Scenario: AC-11 E2E: khớp sau khi GitHub có login, có cache
  Given một board; GitHub giả biết "Fake-User"
  When fake-user mở "/account"
  Then "account-github-status" có data-state "matched" và chứa "Fake-User"
  When mở "/" và bấm "bell"
  Then "bell-github-status" có data-state "matched", "bell-github-login" có text "Fake-User"
  And "bell-count" vẫn "2", có 2 "bell-item" (104 chưa lọc)
  And từ lúc mở "/account" tới đây, tải lại "/" ba lần: gitHubUserLookups() vẫn bằng 1

Scenario: AC-12 E2E: tự sửa login, dùng username, lỗi nhập, người khác không đổi
  Given member DN; GitHub giả biết "dn-github"
  When DN mở "/account", nhập " @dn-github " vào "account-github-input", bấm "account-github-save"
  Then trong 10 giây "account-github-status" có data-state "matched", "account-github-login" chứa "dn-github", "account-github-source" có data-source "custom"
  And chuông của DN có "bell-github-status" data-state "matched", "bell-github-login" = "dn-github" (không tải lại trang)
  When DN nhập "a b" và bấm "account-github-save"
  Then "account-github-error" hiện; tải lại "/account" thì login vẫn "dn-github"
  When DN bấm "account-github-use-username"
  Then "account-github-login" chứa "dong-nghiep", data-source "username", data-state "not_found"
  And trong context của fake-user, "/account" có login "fake-user", data-source "username"

Scenario: AC-13 E2E: lỗi tra không chặn, không ăn lỗi của poller, thử lại sau 10 phút
  Given một board; harness failGitHubUserLookup(1, "network"); đồng hồ NOW
  When fake-user mở "/account"
  Then "account-github-status" có data-state "unchecked"; chuông có "bell-github-status" data-state "unmatched"
  When harness setGitHubUsers(["fake-user"]); đồng hồ NOW + 5 phút; tải lại "/account"
  Then vẫn "unchecked"; gitHubUserLookups() không tăng
  When đồng hồ NOW + 11 phút; tải lại "/account"
  Then "account-github-status" có data-state "matched"
  Given (cùng test, sau đó) harness failGitHub(1, "network"); fake-user tải lại "/" và mở chuông
  When harness runPoll()
  Then kết quả poll là lỗi network (lần tra login không tiêu lỗi đã cài cho poller)

Scenario: AC-14 E2E: admin đổi username, login theo username đổi theo
  Given member DN dùng username; GitHub giả biết "dn-moi"
  When admin đổi username của DN thành "dn-moi" (PUT /api/admin/members/:id/username, 033)
  And DN mở "/account"
  Then "account-github-login" chứa "dn-moi", data-source "username", data-state "matched"
  When DN lưu login "dn-github" rồi admin đổi username của DN thành "dn-ba"
  Then "/account" của DN vẫn login "dn-github", data-source "custom"

Scenario: AC-15 E2E: không có translator thì không có mục GitHub login
  Given member "chi-worklog" chỉ có quyền worklog-assistant
  When mở "/account"
  Then "account-page" hiện, không có "account-github", không có "bell"

Scenario: AC-16 E2E đã khoá giữ nguyên
  Then toàn bộ e2e/specs/** xanh; e2e/specs.lock.json chỉ thêm dòng của 104
  And 006b-read-state, 009, 011, 013a, 013b, 022, 023, 029, 031, 048, 052, 060, 061, 073, 084, 103 xanh không sửa

Scenario: AC-17 Bảng kiểm Windows (thủ công, không chặn merge)
  Given bản 104 trên máy thật, `gh` đăng nhập GH_HOST như mọi lần; admin và một member qua LAN
  When mỗi người mở "/account"
  Then người có username trùng login GHES thấy "đã khớp" kèm login GHES; người khác sửa login thì khớp
  And chuông của mỗi người hiện đúng trạng thái; số chuông như trước 104
  And app.log không có login nào (tìm theo login của từng người); pnpm diagnose không in login
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/contexts/identity-access/domain/github-login.test.ts` (mới) |
| AC-2 | unit | `apps/app/src/contexts/identity-access/domain/github-login.test.ts` (mới) |
| AC-3 | unit (SQLite `:memory:`) | `apps/app/src/contexts/identity-access/application/github-login.test.ts` (mới) |
| AC-4 | unit (SQLite `:memory:`) | `apps/app/src/contexts/identity-access/application/github-login.test.ts` (mới) |
| AC-5 | unit (contract + fake + adapter) | `apps/app/src/tools/translator/shared/ports/testing/github-gateway.contract.ts`, `apps/app/src/tools/translator/test-harness/fake-github.test.ts`, `apps/app/src/tools/translator/contexts/tracking/infrastructure/gh-cli/gh-cli-gateway.test.ts`, test adapter mới ở `apps/app/src/server/identity/` |
| AC-6 | unit (migration) | `apps/app/src/shared/infrastructure/sqlite/migrations.test.ts`, `apps/app/src/test-harness/identity.test.ts` |
| AC-7 | unit | `apps/app/src/server/api-route.test.ts` |
| AC-8 | unit (HTTP `app.request`) | `apps/app/src/server/identity/identity-api.test.ts`, test HTTP translator hiện có |
| AC-9 | unit (web) | test cạnh `apps/app/web/src/tools/translator/features/unread/bell-data.ts`, `apps/app/web/src/app/identity/tool-access.test.ts`, `apps/app/web/src/app/identity/api.test.ts`, test shell chuông |
| AC-10 … AC-15 | e2e | `e2e/specs/104-my-github-login.spec.ts` (mới) |
| AC-16 | e2e (toàn bộ) + `pnpm e2e:lock:check` | `e2e/specs/**` |
| AC-17 | thủ công | `docs/spikes/diagnose.md` mục mới "Kiểm GitHub login (104)" |

**Re-lock e2e đã khoá:** không cần. Đã soát: 084 AC-4 (Tab đầu tới `bell-mark-all-read`: dòng trạng thái sau nút, D-7), 084 AC-1…AC-3 (hình học panel: dòng mới nằm trong `bell-panel`), 006b/103 (đếm `bell-item`, không kiểm toàn bộ chữ của panel hay số link), 073 (thanh con hai mục: không thêm mục, D-6), 029 (chỉ `account-page`, `account-username`, form mật khẩu; câu "Nhập username GitHub" ở `/setup` không đổi), 060 AC-19 (`GET /api/unread` khi buộc đổi → 403, không đổi), mọi test dùng `failGitHub` (D-4). Không có e2e nào so nguyên JSON của `GET /api/unread`.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, dạng draft 104): **GitHub login** (của tài khoản), **login hiệu lực**, **kết quả tra GitHub login** / **trạng thái GitHub login** (`matched` | `not_found` | `unchecked`), **dòng trạng thái chuông**. Phân biệt rõ với "Username GitHub" (tên đăng nhập app).
- Aggregate / invariant / event: `UserAccount` thêm `githubLogin` (`null` = dùng username); kết quả tra chỉ có hiệu lực khi khoá trùng login hiệu lực hiện tại; không duy nhất; không phân quyền; không event mới (đổi username tự làm kết quả cũ hết hiệu lực qua khoá).
- Port mới hoặc đổi: Identity `GitHubUserDirectory` (mới); `UserAccountRepository` thêm đọc/ghi `githubLogin`; repository kết quả tra (mới, bảng `github_login_check`); translator `GitHubGateway.findUser` (thêm vào port, contract test, `FakeGitHub`, `GhCliGateway`); `registerTranslatorApi` nhận `githubIdentityOf`; kiểu kernel `GitHubIdentity`.
- ADR cần viết: **ADR-0049** (nháp, Proposed) `docs/architecture/adr/0049-account-github-login.md` ("ADR cần viết" 2 của epic). Bổ sung ADR-0010 (method mới của port) khi story xong.

## UI (nếu có)
Canvas (GATE 2 duyệt 2026-12-15): https://claude.ai/artifact/X9HsTh91sN7fmFJ6bsaXfH — 13 artboard: trang `/account` (matched, not_found, unchecked + gợi ý theo reason, đang kiểm, lỗi cú pháp, tự đặt, tải/lỗi tải/lỗi app), panel chuông (unmatched, matched, rỗng), theme tối, màn hẹp 390.

**Trang `/account`:** section mới `account-github` (`aria-labelledby="account-github-h"`) trong trang "Thông tin", giữa "Thông tin" và "Đổi mật khẩu"; thanh con giữ hai mục. h2 "GitHub login"; hai dòng giới thiệu; `dl` "Login đang dùng" (`account-github-login` mono + `account-github-source` `data-source`) và "Trạng thái" (`account-github-status` `data-state` gồm `StatusBadge` + câu + giờ; nút secondary `account-github-recheck` "Kiểm tra lại" ngay dưới khối, ngoài form). Form: `account-github-input` (nhãn "Sửa GitHub login", điền sẵn login hiệu lực, `autoComplete=off`, `autoCapitalize=none`, `spellCheck=false`), `account-github-save` "Lưu" (submit), `account-github-use-username` "Dùng username" (chỉ khi tự đặt). Đang lưu/kiểm: section `aria-busy`, khối status mờ 0.6 giữ `data-state` cũ, mọi nút/ô vô hiệu, nút "Đang lưu…"/"Đang kiểm…", dòng `account-github-pending` (`role=status`). Lỗi: `account-github-error` `data-kind="syntax"` dưới ô (`role=alert`, focus về ô) hoặc `data-kind="app"` (`Notice` dưới hàng nút). Tải: `account-github-loading`, `account-github-load-error` + `account-github-retry`. Nhãn dòng tên đăng nhập đổi thành "Tên đăng nhập" (Câu hỏi 7). Tone: matched `ok`, not_found `warning`, unchecked `neutral`. Màn < 600px: `dl` một cột.

**Panel chuông:** `<p data-testid="bell-github-status" data-state>` ngay sau `.bellhead` (sau `bell-mark-all-read` theo DOM), trước lỗi/danh sách/khối rỗng; hiện cả khi rỗng. Unmatched: "Chưa khớp GitHub, đang hiện tất cả" + link `bell-github-link` "Sửa GitHub login" (`/account`). Matched: icon check `--status-ok`, "Đã khớp GitHub: " + `bell-github-login` + link "Đổi". Unchecked hiện như unmatched.

**Copy chính xác:**
| Chỗ | Copy |
|---|---|
| Giới thiệu 1 | Login của bạn trên GitHub công ty, để chuông lọc ra issue liên quan tới bạn. Mặc định bằng username; sửa nếu login GitHub của bạn khác. |
| Giới thiệu 2 (105 bỏ/đổi) | Hiện chuông chưa lọc: vẫn báo mọi issue chưa đọc. |
| Nguồn | (theo username) · (tự đặt) |
| matched | "Đã khớp" · "Khớp với người dùng GitHub {githubLogin}." · "Kiểm lúc {HH:mm}." |
| not_found | "Không có trên GitHub" · "GitHub không có người dùng {login}. Kiểm lại chính tả, hoặc sửa login ở ô bên dưới." · "Kiểm lúc {HH:mm}." |
| unchecked | "Chưa kiểm được" · câu theo reason · "Lần thử cuối lúc {HH:mm}." (bỏ khi `checkedAt` null) |
| reason network/timeout | GitHub không phản hồi. App tự kiểm lại sau 10 phút, hoặc bấm Kiểm tra lại. |
| reason not_authenticated | `gh` trên máy chạy app chưa đăng nhập GitHub. Báo admin. |
| reason gh_not_found | Máy chạy app chưa cài `gh`. Báo admin. |
| reason scope_missing | `gh` trên máy chạy app thiếu quyền đọc người dùng GitHub. Báo admin. |
| reason khác/null | Không kiểm được lúc này. App tự kiểm lại sau 10 phút, hoặc bấm Kiểm tra lại. |
| Gợi ý ô | Gõ đúng login trên GitHub công ty. Để trống để dùng username. |
| Đang kiểm | Đang kiểm với GitHub, có thể mất vài giây… |
| Lỗi cú pháp | GitHub login không hợp lệ: chỉ gồm chữ, số, `-`, `_`, tối đa 39 ký tự, không bắt đầu hay kết thúc bằng `-` hoặc `_`, không có `--`. |
| Lỗi app | `NETWORK_ERROR` hiện có; invalid_input: "Dữ liệu gửi lên không hợp lệ." / "Tải lại trang rồi thử lại." |
| Lỗi tải | Không tải được GitHub login. / App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại. / nút "Thử lại" |

## Ngoài phạm vi
- Lọc chuông/Inbox theo login, "liên quan tới tôi", lý do, Quan tâm (105, 109, 106, 107).
- Admin xem/sửa GitHub login của member trên màn Thành viên (GATE 3 (7)).
- Đăng nhập bằng GitHub/OAuth; đồng bộ username app theo login GHES.
- Tra login chạy nền định kỳ, tín hiệu đẩy khi tra xong (ADR-0049 quyết định 4).
- Chặn hai tài khoản cùng một GitHub login.
- Đổi `github-check`/`lookupUser` của 110; dòng mới trong `pnpm diagnose`.

## Câu hỏi mở
(Orchestrator chọn mặc định nếu epic không chặn; mỗi câu ghi mặc định đề xuất và lý do. Không câu nào bị epic chặn.)
1. [ ] Đặt GitHub login ở Identity & Access hay translator? **Mặc định: Identity & Access** (ADR-0049). Lý do: Phản biện 7; tiền lệ port `ServerGitHubLogin`.
2. [ ] Câu của chuông khi **đã khớp** ở 104: câu trung tính nêu login (vd "Đã khớp GitHub: `x`"), 105 đổi thành "Đang lọc theo `x`" **hay** dùng ngay chữ epic "Đang lọc theo `x`"? **Mặc định: câu trung tính.** Lý do: 104 chưa lọc (dòng 104 của epic: "Chưa lọc gì"); hiện "đang lọc" là sai trong cổng dùng thật M1. E2E không khoá câu này nên 105 đổi không cần re-lock. Câu chưa khớp dùng đúng chữ epic ở cả hai phương án.
3. [ ] Lúc tra: lười, đồng bộ khi đọc (chờ ≤ 5 giây), cache 24 giờ (`matched`/`not_found`) và 10 phút (`unchecked`), lưu login luôn tra lại? **Mặc định: có.** Lý do: không cần tác vụ nền hay chủ đề đẩy; tài khoản không bao giờ mở trang Tài khoản vẫn được tra (chuông gọi); một lần `gh` mỗi người mỗi ngày. Phương án khác: chạy nền lúc khởi động/tạo tài khoản + tín hiệu đẩy (to hơn); chỉ tra khi bấm lưu (người không mở trang mãi "chưa khớp", trái "mặc định bằng username").
4. [ ] Lưu kết quả tra trong SQLite hay bộ nhớ? **Mặc định: SQLite** (bảng `github_login_check`). Lý do: khởi động lại không phải tra lại cả loạt; 105 đọc trạng thái mọi tài khoản lúc poll không cần gọi `gh`. Bộ nhớ (như 092) gọn hơn một bảng nhưng 105 phải tra lại cả loạt sau mỗi lần khởi động.
5. [ ] GraphQL `user` null không kèm lỗi (`null` của 110) tính là "không có"? **Mặc định: có** (bảng diễn giải A3 của 110: `missing=NULL` → "không có" gồm cả `NULL`). Đổi theo kết quả 110 chỉ ở adapter.
6. [ ] Mục GitHub login chỉ hiện với người có translator? **Mặc định: có** (admin luôn; member có quyền translator). Lý do: login chỉ dùng cho chuông translator; member chỉ có worklog thấy là nhiễu. API vẫn trả cho mọi người đã đăng nhập (vô hại, gọn hơn kiểm quyền tool ở route `app`).
7. [ ] Đổi nhãn "Username GitHub" của dòng tên đăng nhập trên `/account` thành "Tên đăng nhập"? **Mặc định: có** (chỉ trang `/account`; `/setup`, `/login` giữ chữ cũ, 029 khoá "Nhập username GitHub"). Lý do: cùng trang có "GitHub login" riêng, hai nhãn "GitHub" dễ nhầm. Không e2e nào khoá nhãn này (029 chỉ dùng `account-username`).
8. [ ] Gõ đúng username (khác hoa thường) thì lưu là "dùng username" (`NULL`)? **Mặc định: có.** Lý do: tương đương lúc lưu và sửa username sau đó (033) kéo theo; hiển thị dùng login GHES trả về nên không mất hoa thường.
9. [ ] Cú pháp GitHub login cho phép `_` (như username app)? **Mặc định: có.** Lý do: login mặc định là username (có thể có `_`), GHES khác có thể có `_`; login công ty không có `_` thì tra trả "không có" (đúng sự thật). Chặn `_` làm username có `_` không lưu được thiết lập mặc định.
10. [ ] Tách 104a (server + harness, AC-1…AC-8) / 104b (web + e2e, AC-9…AC-16) nếu vượt một ngày? **Mặc định: làm một story, tách nếu implementer thấy vượt.**

## Kế hoạch implement
(Thứ tự domain → application → infrastructure → HTTP → UI; mỗi bước một commit, test xanh. Commit `feat(identity): … (104)`, `feat(tracking): … (104)`.)
1. **Domain** Identity `github-login.ts`: `parseGitHubLoginInput`, `effectiveGitHubLogin`, `githubLoginStatus`, `checkDue`, kiểu `GitHubLoginCheck` (AC-1, AC-2). Kiểu kernel `GitHubIdentity` ở `apps/app/src/shared/`.
2. **Migration `0031`** + test (AC-6): `ALTER TABLE user_account ADD COLUMN github_login TEXT`; `CREATE TABLE github_login_check (user_id INTEGER PRIMARY KEY REFERENCES user_account(id), login_key TEXT NOT NULL, result TEXT NOT NULL CHECK (result IN ('matched','not_found','unchecked')), github_login TEXT, reason TEXT, checked_at TEXT NOT NULL) STRICT`. Repository: `UserAccountRepository` đọc/ghi `githubLogin`; repository kết quả tra. Harness `/reset`, `/identity/clear` xoá bảng mới.
3. **Port translator `findUser`** (AC-5): `GitHubGateway.findUser`; `FakeGitHub` (tập login, không `failNext`, `failNextUserLookup`, `userLookups`, `reset`); `GhCliGateway.findUser` bọc `lookupUser`; contract test với `users`; ghi khác biệt `fake-gh.mjs`/`FakeGitHub` ở `docs/architecture/testing-harness.md`.
4. **Port Identity + adapter** (AC-5): `GitHubUserDirectory`; adapter `server/identity/` (giới hạn 5 giây, ánh xạ lỗi); cài ở composition root cho cả nhánh thật và fake.
5. **Use case** (AC-3, AC-4): `GetGitHubLogin` (tra lười, gộp lần tra đang chạy, ghi theo khoá), `SetGitHubLogin`, `githubIdentityOf` (→ `GitHubIdentity`); log `[auth]`.
6. **HTTP** (AC-7, AC-8): `GET|PUT /api/account/github-login`; `registerTranslatorApi(…, githubIdentityOf)`; `GET /api/unread` thêm `github`; cập nhật `api-route.test.ts`.
7. **Harness e2e**: route `/__test__/…` + `e2e/support/harness.ts` (`setGitHubUsers`, `failGitHubUserLookup`, `gitHubUserLookups`).
8. **Web** (AC-9): `BellData` dòng trạng thái + vẽ trong `Bell` (sau nút đánh dấu tất cả); translator `bell-data.ts` điền từ `github`; trang `/account` mục GitHub login theo design (API client, invalidate query sau khi lưu, ẩn khi không có translator); nhãn tên đăng nhập (Câu hỏi 7).
9. **E2E** (AC-10…AC-15) do e2e-writer viết và khoá.
10. **Docs**: `docs/product/tools/translator/README.md` (chuông có dòng trạng thái GitHub), `identity-access.md`/`tracking.md`/UL/`context-map.md` bỏ chữ "draft 104", ADR-0010 bổ sung `findUser`, ADR-0049 → Accepted, `docs/spikes/diagnose.md` mục AC-17, `docs/operations/README.md` (hai dòng log `[auth]` mới).

**Phụ thuộc còn mở:** kết quả spike 110 trên GHES (`docs/spikes/ghes-assignee-login.md`, "Lần 1 (chờ user)"). 104 không chờ: thiết kế theo mặc định GraphQL; khi có kết quả, nếu khác thì sửa `GhCliGateway.findUser` + `fake-gh.mjs` (Phản biện 8), ghi vào Workflow log.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-15 | Analyst: spec draft, 17 AC (6 e2e mới + 9 unit + toàn bộ e2e + thủ công), Cần UI có (mục GitHub login trên `/account`, dòng trạng thái trong panel chuông), 10 câu hỏi mở có mặc định; migration `0031`; ADR-0049 nháp (Proposed); UL, `identity-access.md`, `tracking.md`, `context-map.md` cập nhật dạng draft. Không re-lock e2e đã khoá. Phụ thuộc kết quả 110 (thiết kế theo GraphQL mặc định) |
| 1 Phân tích + GATE 1 | 2026-12-15 | Analyst: 17 AC, Cần UI có, ADR-0049 nháp. Orchestrator duyệt theo quyền uỷ campaign: mặc định cả 10 câu hỏi mở (Identity & Access; câu chuông khi khớp ở 104 là câu trung tính, 105 đổi sang "Đang lọc theo `x`"; tra lười ≤ 5 s, cache 24 h/10 phút, lưu SQLite; `user` null = không có; mục chỉ hiện với người có translator; nhãn "Tên đăng nhập" trên `/account`; trùng username → null; cho phép `_`; một story). Theo mặc định GraphQL của 110, chưa có kết quả GHES thật |
| 2 Design + GATE 2 | 2026-12-15 | Canvas https://claude.ai/artifact/X9HsTh91sN7fmFJ6bsaXfH. Orchestrator duyệt theo quyền uỷ: nhận cả 11 chỗ làm rõ/thêm của designer (link chuông đổi chữ theo trạng thái; không thêm `data-state` checking; "Kiểm tra lại" ngoài form; ô điền sẵn; focus; tone; câu "Báo admin." chung; testid mới `account-github-pending/loading/load-error/retry`, `data-kind` trên lỗi). Không đổi AC |
| 3 E2E + GATE 3 | 2026-12-15 | `e2e/specs/104-my-github-login.spec.ts` (AC-10…AC-15, 6 test) + harness client `setGitHubUsers`/`failGitHubUserLookup`/`gitHubUserLookups` (route `POST /__test__/github/users` `{logins}`, `POST /__test__/github/user-lookup-failures` `{count,reason}`, `GET /__test__/github/user-lookups` → `{lookups}`; `/reset` xoá cả ba). Orchestrator duyệt + lock theo quyền uỷ. Ghi chú: AC-11…14 đỏ ở route harness chưa có (server harness để implementer); AC-12 khoá thêm `data-kind="syntax"` (có trong UI đã duyệt); AC-14 admin đổi tên qua màn Thành viên (033) |
| 4 Implement pass 1 | 2026-12-15 | Domain: `contexts/identity-access/domain/github-login.ts` (`parseGitHubLoginInput`, `effectiveGitHubLogin`, `gitHubLoginKeyOf`, `githubLoginStatus`, `checkDue`, `GitHubLoginCheck`, TTL 24 giờ / 10 phút) + 9 test (AC-1, AC-2); kernel `shared/github-identity.ts`. Typecheck + test xanh |
| 4 Implement pass 2 | 2026-12-15 | Persistence: migration `0031-account-github-login.sql` (cột `user_account.github_login`, bảng `github_login_check` STRICT) + 2 test migration (AC-6); `UserAccount.githubLogin`, `UserAccountRepository.setGitHubLogin`; port + `SqliteGitHubLoginCheckRepository` (upsert); `/__test__/identity/clear` xoá `github_login_check` trước `user_account` (khoá ngoại), test harness identity; `run-user.test.ts` `user_version` 30 → 31 |
| 4 Implement pass 3 | 2026-12-15 | Port translator (AC-5): `GitHubGateway.findUser`; `FakeGitHub` (`setUsers`, `failNextUserLookup`, `userLookups`, không dùng `failNext`, `reset` xoá); `GhCliGateway.findUser` bọc `lookupUser` (ok → login, not_found/null → `null`, err → `GitHubFailure`); contract test `findUser` (users `["ZZ-User"]`), test fake + adapter |
| 4 Implement pass 4 | 2026-12-15 | Port Identity `GitHubUserDirectory` + adapter `server/identity/github-user-directory.ts` (giới hạn 5 giây → `timeout`; nhận `GitHubFailure` theo cấu trúc `name` + mã, lỗi khác → `process_failed`) + 3 test |
| 4 Implement pass 5 | 2026-12-15 | Use case `application/github-login.ts`: `GitHubLoginLookups` (đọc trong UoW, tra khi `checkDue`/buộc, gộp lần tra theo (tài khoản, khoá), giới hạn 5 giây riêng, ghi theo khoá, khoá đổi giữa chừng thì không ghi, log CHECK chỉ khi kết quả đổi), `GetGitHubLogin` (+ `identityOf`), `SetGitHubLogin`; `github-login-line.ts`; 11 test (AC-3, AC-4) |
| 4 Implement pass 6 | 2026-12-15 | HTTP (AC-7, AC-8): `GET /api/account/github-login` mức `read` (createApiRouter cấm `self` trên GET; spec ghi `self`), `PUT` mức `self` (zod strict `{ login: string ≤ 200 \| null }`, body ≤ 1 KB); `registerTranslatorApi(…, githubIdentityOf)`, `GET /api/unread` thêm `github`; wiring composition root cả nhánh fake và thật; `api-route.test.ts`, `identity-api.test.ts`. Test: 440 file / 6268 xanh (gồm pass 7) |
| 4 Implement pass 7 | 2026-12-15 | Harness: `POST /__test__/github/users`, `POST /__test__/github/user-lookup-failures`, `GET /__test__/github/user-lookups` → `{ lookups }` (`/reset` qua `FakeGitHub.reset`) + test route |
| 4 Implement pass 8 | 2026-12-15 | Web (AC-9): `BellData.status` + `BellStatus` trong `Bell` sau `.head` (testid `bell-github-status` `data-state`, `bell-github-login`, `bell-github-link`); translator `bell-data.ts` điền từ `github`; client `fetchGitHubLogin`/`putGitHubLogin`; mục `AccountGitHubLogin` trên `/account` (chỉ khi `showsGitHubLogin`), copy/logic tách file thuần + test; `TextField` nhận `autoComplete="off"`; sau khi lưu `setQueryData` rồi invalidate mọi query khác (chuông cập nhật không tải lại); nhãn "Tên đăng nhập". Test: 441 file / 6277 xanh |
| 4 Implement pass 9 | 2026-12-15 | Docs: `testing-harness.md` (3 route + khác biệt `fake-gh.mjs`/`FakeGitHub`), `operations/README.md` (hai dòng `[auth]`), translator README (dòng trạng thái chuông), UL/`identity-access.md`/`tracking.md`/`context-map.md` bỏ "draft" của 104 (identity-access ghi GET `read`), ADR-0010 mục bổ sung `findUser`, ADR-0049 → Accepted + Hệ quả đã thực hiện, `docs/spikes/diagnose.md` mục "Kiểm GitHub login (104)" (AC-17). `pnpm typecheck` + `pnpm test` xanh; `pnpm e2e:lock:check` chỉ báo `108-inbox-day-groups.spec.ts` mới chưa khoá (của agent 108), 104 khớp bản khoá |
| 6 Verify | 2026-12-15 | CI trên 68415dc: 6 e2e 104 xanh; unit 6277 xanh; lock OK. Chỉ 12 e2e 108 đỏ (đúng dự kiến, chưa implement) + 092 AC-9 flaky có từ trước |
| 5 Review | 2026-12-15 | APPROVE, 0 blocker, 0 should-fix, 5 nit. Sửa nit 1 (D-5/AC-7 ghi GET mức `read`) và nit 2 (chú thích `api-route.ts`: GET chỉ ghi cache tra lười). Nit 3 (Kiểm tra lại chờ lần tra cùng khoá đang chạy), nit 4 (`inFlight` không xoá khi `/reset`, xem đầu tiên nếu e2e flaky quanh `gitHubUserLookups`), nit 5 (thứ tự dòng trạng thái chuông chỉ do e2e AC-10 khoá, repo web không có test DOM): chấp nhận, ghi ở đây |
| 7 Đóng | 2026-12-15 | Spec done, roadmap ✅, campaign ✅ |
