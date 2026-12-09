# 062 — Nhiều admin trên màn Thành viên: nâng/hạ admin, khoá và đặt lại mật khẩu cho admin khác

- Trạng thái: done
- Tool: platform (dùng chung mọi tool); màn Thành viên của khu Quản trị (tool hệ thống `admin`, 033/063)
- Context: **Identity & Access** (đổi vai trò, luật admin cuối chưa khoá, kiểm lại người thao tác trong giao dịch); HTTP nền tảng `apps/app/src/server/identity/member-api.ts` (thêm `PUT /api/admin/members/:id/role`); web `apps/app/web/src/app/admin/members/` (hai mục menu ⋯ + hai hộp xác nhận). **Không migration** (cột `user_account.role` có `CHECK (role IN ('admin','member'))` từ 0013).
- Cần UI: **có** (thêm 2 mục menu ⋯ và 2 hộp xác nhận theo mẫu hộp Khoá của 063; không đổi bố cục bảng). Đề xuất **không cần Design Artifact mới**: designer chỉ duyệt copy + testid ở mục "Đề xuất UI" (xem Câu hỏi 8).

> **Nguồn:** dòng 062 của `docs/product/roadmap.md` và `docs/product/epics/platform.md`: "Nhiều admin trên màn Thành viên: nâng/hạ admin, admin khoá hoặc đặt lại mật khẩu cho admin khác; không hạ/khoá admin cuối chưa khoá, không tự hạ/khoá mình, member không khôi phục admin; log `ROLE_CHANGED`. Tách từ 033". Phụ thuộc 033 ✅, 063 ✅; chặn 032.
>
> **Đã chốt (không hỏi lại):** quyền và vai trò đọc lại từ DB mỗi request, thu hồi quyền có hiệu lực ở request kế tiếp không cần thu hồi phiên (ADR-0031); admin có mọi quyền ngầm định và **không có hàng quyền** (ADR-0031, invariant `admin_has_full_access`); khoá và đặt lại mật khẩu thu hồi mọi phiên, sửa quyền/username và **hạ admin** không thu hồi (ADR-0035 mục 4); mọi route theo `userId`; mỗi thao tác một giao dịch `BEGIN IMMEDIATE` (ADR-0035 mục 7); thao tác bị từ chối không log; link mời không bao giờ cấp admin (058/059); CLI chỉ khôi phục (`user list`, `user reset-password`), không có CLI quản trị (ADR-0031 mục 8, ADR-0033); GATE 3 epic: "admin quên → một admin khác đặt lại hoặc CLI; **không** cho member xác nhận để khôi phục admin"; 063 D-2: 062 chỉ thêm nhóm "vai trò" vào `memberMenu` và hộp xác nhận dùng primitive `Dialog`.

## User story
Là admin chạy Bridge Tools, tôi muốn nâng một thành viên đáng tin lên admin và để các admin khoá, mở khoá, đặt lại mật khẩu hay hạ vai trò của nhau trên màn Thành viên, để khi tôi quên mật khẩu hay vắng mặt vẫn có người quản trị app mà không phải lên máy server chạy CLI, và app không bao giờ rơi vào cảnh không còn admin nào đăng nhập được.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng story.** Đúng phần 033 đã tách ra (033 "Phần tách: 062") và đúng chỗ 063 chừa sẵn (`memberMenu` nhóm "vai trò"). GATE 3 epic khuyến nghị "luôn có 2 admin": story này là đường thực hiện khuyến nghị đó.
2. **Cỡ: M (≈ 1 ngày), ở cận trên của S–M.** Việc: domain (mở rộng `memberActionDecision`, hàm luật admin cuối) + 2 phương thức repository + use case `ChangeRole` + kiểm lại người thao tác trong giao dịch ở 5 use case ghi có sẵn (gồm một tham số guard cho `ResetPassword.resetById`) + 1 route + 1 dòng log + web (2 mục menu, 1 component hộp xác nhận dùng cho cả nâng và hạ, copy) + e2e mới 6 test + sửa 1 assert của e2e 063 AC-5 (relock). Không migration, không harness mới, không bố cục mới. **Không đề xuất tách.** Nếu cần cắt: bỏ kiểm lại người thao tác ở `SetMemberAccess`/`ChangeUsername` (rủi ro thấp nhất), giữ ở nâng/hạ, khoá/mở, đặt lại (Câu hỏi 2).
3. **"Admin cuối chưa khoá" qua HTTP gần như không chạm được, và đó là điều tốt.** Người thao tác luôn là admin chưa khoá (cổng phiên: tài khoản khoá → `401`; cổng phân quyền: không phải admin → `403`) và không được nhắm chính mình, nên khi hạ/khoá một admin chưa khoá khác thì luôn còn ít nhất người thao tác. Chỗ hở duy nhất là **khe giữa cổng và giao dịch** (handler `await` đọc body trước khi gọi use case): A hạ B và B hạ A cùng lúc, cả hai qua cổng khi còn là admin. Nên bất biến phải giữ **trong** giao dịch, bằng hai lớp (D-1, D-3):
   - (a) **kiểm lại người thao tác** trong `UnitOfWork`: phải còn tồn tại, là admin, chưa khoá; không → `actor_not_admin` (HTTP `403 forbidden`, web đọc lại phiên như 030);
   - (b) **đếm admin chưa khoá** trong cùng giao dịch trước khi hạ/khoá một admin chưa khoá: còn ≤ 1 → `last_admin` (`409`).
   Với (a), (b) không bao giờ xảy ra qua HTTP; (b) là lưới an toàn để bất biến không phụ thuộc thứ tự kiểm hay một đường gọi tương lai (CLI, actor hệ thống). AC-2 khoá (b) bằng test domain, AC-9 khoá kết quả "không bao giờ 0 admin" bằng test hai kết nối SQLite.
4. **(a) quan trọng hơn (b) về bảo mật, áp cho mọi thao tác ghi của màn Thành viên.** Không có (a), admin B vừa bị A hạ (hay khoá) vẫn hoàn tất được request đang bay: nâng một member thân quen lên admin (giữ được chỗ đứng), hoặc **đặt lại mật khẩu của A rồi đăng nhập bằng mật khẩu tạm** (chiếm admin). `ResetMemberPassword` hiện kiểm luật ngoài giao dịch rồi băm (async) rồi mới ghi, khe lớn nhất (033 đã ghi chú "062: kiểm lại vai trò trong UnitOfWork"). Đề xuất: mọi use case ghi (`ChangeRole`, `LockAccount`, `UnlockAccount`, `ResetMemberPassword`, `SetMemberAccess`, `ChangeUsername`) đọc lại cả người thao tác lẫn tài khoản đích trong `UnitOfWork` và áp hàm quyết định (Câu hỏi 2).
5. **Hạ admin không thu hồi phiên** (ADR-0035 mục 4 đã chốt, xem lại và giữ): vai trò đọc lại mỗi request (`ResolveSession` đọc `role` từ DB), nên request kế tiếp của người bị hạ đã là member; web nhận `403 forbidden` thì đọc lại phiên (`session-expiry.ts`, 030) → sidebar mất "Quản trị", trang khu Quản trị thành trang chưa được cấp quyền. Thu hồi phiên chỉ bắt người bị hạ đăng nhập lại mà không thêm an toàn. Nâng admin cũng không thu hồi; người được nâng thấy "Quản trị" từ lần tải phiên kế tiếp (tải lại trang).
6. **Khoá / đặt lại mật khẩu admin khác: không cần hành vi mới.** Giống hệt member (033): khoá ghi `lockedAt` + xoá mọi phiên (phiên của admin bị khoá chết ngay, `ResolveSession` → `null`); đặt lại = mật khẩu tạm một lần + buộc đổi + xoá mọi phiên, vai trò giữ nguyên, tài khoản khoá vẫn khoá. Mở khoá admin khác: được (không phải chính mình). Mật khẩu tạm của **admin** đi qua HTTP và màn hình của admin khác: cùng biện pháp 033 (một lần, `no-store`, không log); rủi ro giống, nhưng giá trị cao hơn (ghi ở Rủi ro).
7. **Sửa username của admin khác:** đã được từ 033 (`change_username` luôn được), giữ. **Sửa quyền của admin:** admin không có hàng quyền và luôn `full`, nên `set_access` lên admin vẫn từ chối `target_is_admin` (giữ mã của 033) và menu hàng admin **không có** "Sửa quyền" (như 033/063).
8. **Quyền tool sau khi nâng/hạ:**
   - Nâng member lên admin: **xoá mọi hàng quyền** của người đó trong cùng giao dịch (giữ invariant "admin không có hàng quyền", ADR-0031). Nếu giữ hàng quyền cũ để "hạ thì trả lại", invariant bị phá và mọi chỗ đọc quyền phải biết hàng quyền của admin là "ngủ".
   - Hạ admin xuống member: **không tool nào** (`granted`, `tools: []`): sidebar chỉ còn trang nền tảng (Tài khoản); admin cấp lại bằng "Sửa quyền" ngay sau đó. Không chép quyền mẫu nào (không có nguồn hợp lý; "mọi project đang theo dõi" là cấp quyền ngầm). Hộp xác nhận nói rõ điều này (Câu hỏi 3).
9. **"Member không khôi phục admin" = không thêm đường nào, chỉ giữ và khoá các cửa có sẵn.** Không có luồng "member xác nhận để khôi phục admin" (GATE 3). Đường khôi phục admin quên mật khẩu: (1) một admin khác đặt lại trên màn Thành viên (story này); (2) CLI `user reset-password <username>` trên máy server (060, không đổi, vẫn là lối cuối: chạy được với mọi tài khoản kể cả admin). Bất biến "luôn còn ≥ 1 admin chưa khoá" bảo đảm lối (2) luôn đưa được một admin trở lại (CLI không mở khoá được, và không cần). Các cửa member không được chạm: `PUT /api/admin/members/:id/role` và mọi `/api/admin/*` → `403` ở cổng (tool hệ thống); link mời không có trường vai trò (`invalid_input`, 058/059); không CLI đổi vai trò. AC-19 khoá phần member.
10. **Không tự hạ mình** (`cannot_target_self`, đã có cho khoá). Admin muốn thôi làm admin phải nhờ admin khác hạ. Hệ quả: admin duy nhất không bao giờ tự hạ/khoá được (đúng ý), và khi có hai admin thì một trong hai luôn còn.
11. **Nâng một member đang bị khoá / đang chờ đổi mật khẩu:** đề xuất **cho** (Câu hỏi 4). Admin bị khoá không tính vào "admin chưa khoá", không đăng nhập được, nên không mở rộng quyền thực tế; chặn thì thêm mã lỗi + nhánh UI mà không thêm an toàn. Hạ một admin đang bị khoá cũng luôn được (không đổi số admin chưa khoá).
12. **Link mời do admin bị hạ/khoá tạo vẫn mời tiếp.** Link thuộc app, không thuộc người tạo (058); 033 đã chọn nhắc chứ không tự dừng link khi khoá. Giữ; màn Link mời vẫn hiện "bởi {username}". Ngoài phạm vi.
13. **Đồng thời nhiều tab của cùng admin / admin khác nhìn danh sách cũ:** danh sách tải lại sau mỗi thao tác và khi focus (033). Nâng/hạ idempotent: gửi vai trò đích đã đúng → `200`, không ghi, không log. Hai admin cùng nâng một member → một ghi, một no-op.
14. **E2E đã khoá bị ảnh hưởng:** chỉ `063 AC-5` (assert đúng danh sách mục menu của member: thêm `member-promote` giữa `member-edit-username` và `member-reset-password`). 033 AC-15 (hàng của chính mình không có khoá/đặt lại/sửa quyền) vẫn đúng. Copy `intro` của 033 ("Với tài khoản admin (kể cả bạn), ở đây chỉ sửa được username.") sai sau 062 và phải đổi; không e2e nào assert câu này.

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Domain (`contexts/identity-access/domain/account-admin.ts`)
- `MemberAction` thêm `"promote"` | `"demote"` (use case suy ra từ vai trò hiện tại và vai trò đích).
- `memberActionDecision(actor, target, action)` đổi tham số đầu từ `actorId` sang **tài khoản người thao tác** `{ id, role, lockedAt }` (đọc trong giao dịch). Thứ tự:
  1. `actor.role !== "admin"` hoặc `actor.lockedAt !== null` → `actor_not_admin`;
  2. `change_username` → ok (mọi đích, kể cả chính mình);
  3. `target.id === actor.id` → `cannot_target_self`;
  4. `set_access` lên `target.role === "admin"` → `target_is_admin`;
  5. còn lại → ok (`lock`/`unlock`/`reset_password`/`demote` lên admin khác đều ok; `promote` lên member).
- `lastAdminDecision(target, action, unlockedAdminCount)` (thuần): `action ∈ { lock, demote }` và `target.role === "admin"` và `target.lockedAt === null` và `unlockedAdminCount <= 1` → `last_admin`; còn lại ok. **Admin chưa khoá** = `role = admin` và `lockedAt = null` (kể cả đang chờ đổi mật khẩu: đăng nhập được rồi tự đổi).
- Không event mới (không context nào cần nghe; 033 cũng không).

### D-2. Repository (`UserAccountRepository`, SQLite)
- `changeRole(id, role)`: ghi `role`. Gọi trong `UnitOfWork.run`; người gọi đã kiểm.
- `countUnlockedAdmins(): number` = `SELECT COUNT(*) … WHERE role='admin' AND locked_at IS NULL`.
- Không migration. `UserAccessRepository.replaceGrants(userId, [], at)` dùng để xoá quyền khi nâng (có sẵn).

### D-3. Use case (`contexts/identity-access/application/`)
- **`ChangeRole.change(actor, userId, role)`** (mới, `change-role.ts`), trong một `UnitOfWork`:
  1. đọc người thao tác (`findById(actor)`; không có → `actor_not_admin`) và tài khoản đích (không có → `member_not_found`);
  2. `memberActionDecision(actor, target, role === "admin" ? "promote" : "demote")` (lỗi → trả, không ghi);
  3. `target.role === role` → `{ ok: true, changed: false, from: role, to: role }` (không ghi, không log);
  4. hạ: `lastAdminDecision(target, "demote", countUnlockedAdmins())` (lỗi → `last_admin`, không ghi);
  5. nâng: `changeRole(id, "admin")` + `replaceGrants(id, [], now)` (`grantsRemoved` = số tool trước đó); hạ: `changeRole(id, "member")` (không tạo hàng quyền);
  6. không thu hồi phiên, không đổi `lockedAt`, mật khẩu, cờ buộc đổi, username, link nguồn, project đang xem.
  - Trả `{ ok: true, changed, from, to, grantsRemoved }` | `actor_not_admin` | `member_not_found` | `cannot_target_self` | `last_admin`. (`role` không hợp lệ bị chặn ở HTTP; use case nhận kiểu `Role`.)
- **`LockAccount.lock`**: thêm bước đọc người thao tác + `lastAdminDecision(target, "lock", countUnlockedAdmins())` trước khi ghi; phần còn lại như 033 (idempotent; khoá đích đã khoá → `changed: false` trước khi đếm).
- **`UnlockAccount.unlock`**, **`SetMemberAccess.set`**, **`ChangeUsername.change`**: đọc người thao tác trong `UnitOfWork`, áp `memberActionDecision` với tài khoản người thao tác (thêm `actor_not_admin`).
- **`ResetMemberPassword.reset`**: giữ kiểm sớm ngoài giao dịch (khỏi băm vô ích), **và** kiểm lại người thao tác + đích trong giao dịch của `ResetPassword.resetById(userId, { guard })`: `guard(account)` chạy trong `UnitOfWork` trước khi ghi, trả lỗi thì không ghi gì. Hợp đồng `reset(username)` của CLI/harness không đổi (không guard).
- `MemberAdminError` thêm `actor_not_admin`, `last_admin`.
- `SetUserAccess.set` (harness/059) giữ `admin_has_full_access`.

### D-4. HTTP (`server/identity/member-api.ts`)
| Route | Meta | Thân / trả |
|---|---|---|
| `PUT /api/admin/members/:id/role` | `{ tool: "admin", access: "write" }` | Thân `{ role: "admin" \| "member" }` strict. `200 { member: MemberDto }`; `400 invalid_input` |

- Lỗi (mọi route ghi của màn Thành viên): `actor_not_admin` → **`403 { error: "forbidden" }`** (cùng mã cổng phân quyền, để `session-expiry.ts` đọc lại phiên); `last_admin` → `409`; `cannot_target_self`, `target_is_admin`, `username_taken` → `409` (như 033); `member_not_found` → `404`.
- Member gọi `PUT …/role` → `403 forbidden` ở cổng (tool hệ thống). Thứ tự cổng giữ: `401` → `403 password_change_required` → `403 forbidden` → `415` → handler.
- Log `[auth]` (`auth-line.ts`), chỉ khi `changed`: `[auth] ROLE_CHANGED user=<id> by=<id> from=<admin|member> to=<admin|member>`. Nâng có xoá quyền: không in số quyền (đủ dấu vết ở `from/to`; giữ dòng ngắn). Khoá/mở/đặt lại admin khác dùng đúng dòng 033 (`ACCOUNT_LOCKED`, `ACCOUNT_UNLOCKED`, `PASSWORD_RESET … by=<id>`). Từ chối (`last_admin`, `cannot_target_self`, `actor_not_admin`) không log (giữ quy tắc 033).
- `api-route.test.ts` thêm 1 dòng route.

### D-5. Composition root
- `wireIdentity` (dùng chung thật + fake) dựng `ChangeRole`; `MemberApiDeps` thêm `changeRole`. Harness: không endpoint mới (`harness.createAccount({ role: "admin" })` + `harness.createSession` đủ cho e2e).

### D-6. Web (`apps/app/web/src/app/admin/members/`)
- `memberMenu(m)`:
  - hàng của mình: giữ `[["edit-username", "self-account"]]`;
  - admin khác: `[["edit-username"], ["demote"], ["reset-password", lock|unlock]]`;
  - member: `[["edit-access", "edit-username"], ["promote"], ["reset-password", lock|unlock]]`.
- `MemberMenuItem` thêm `promote`, `demote`. Một component hộp xác nhận `RoleConfirm` (mẫu `LockConfirm`, primitive `Dialog`), tham số theo hướng nâng/hạ; focus khi mở ở nút Huỷ; Escape/Huỷ đóng; bấm nền không đóng; thành công → đóng hộp, tải lại danh sách, focus về nút ⋯ của hàng.
- `api.ts`: `changeRole(id, role)`. Lỗi: `409 last_admin` → `member-row-error` với copy riêng + tải lại danh sách; `403 forbidden` → handler chung đọc lại phiên (người thao tác vừa bị hạ/khoá).
- `rowErrorText`: thêm `last_admin`.
- `member-copy.ts`: đổi `intro`; thêm copy nâng/hạ (mục "Đề xuất UI").

## Đề xuất UI (chờ GATE 2; không cần canvas nếu designer đồng ý)
Không đổi bố cục bảng, cột, thẻ 720/1199px, menu, `Dialog`. Vai trò đã hiện ở `member-role` (dòng meta dưới tên, 063).

**Mục menu** (nhóm "vai trò", giữa nhóm "sửa" và nhóm "truy cập", separator hai bên):
- `member-promote` "Nâng lên admin" (chỉ hàng member, kể cả member đã khoá);
- `member-demote` "Hạ xuống thành viên" (chỉ hàng admin khác, kể cả admin đã khoá).
- Hàng admin khác nay có thêm `member-reset-password`, `member-lock` | `member-unlock`.

**Hộp xác nhận** (testid trên phần tử `dialog`, theo mẫu `member-lock-group`):
| Hộp | testid | Tiêu đề | Thân | Nút |
|---|---|---|---|---|
| Nâng | `member-promote-group`, `member-promote-confirm`, `member-promote-cancel` | Nâng {u} lên admin? | {u} sẽ có mọi quyền như bạn: dùng mọi tool và project, xem Hàng đợi và Tình trạng, quản lý link mời và thành viên (kể cả khoá, đặt lại mật khẩu hay hạ admin khác). Quyền tool đang cấp riêng cho {u} bị bỏ vì admin không cần. {u} không bị đăng xuất; quyền mới áp dụng từ lần thao tác kế tiếp. | Nâng lên admin / Huỷ |
| Hạ | `member-demote-group`, `member-demote-confirm`, `member-demote-cancel` | Hạ {u} xuống thành viên? | {u} mất quyền quản trị từ lần thao tác kế tiếp, không bị đăng xuất. Sau khi hạ, {u} chưa được cấp tool nào: cấp lại ở Sửa quyền nếu cần. | Hạ xuống thành viên / Huỷ |

- Ghi chú phụ trong hộp Nâng khi đích đang khoá (`member-promote-locked-note`): "Tài khoản đang bị khoá: {u} chưa đăng nhập được cho tới khi được mở khoá." (tuỳ designer; không có AC e2e).
- Nút xác nhận primary, Huỷ secondary (063). Câu "mọi quyền như bạn" là cảnh báo chính; không cần màu cảnh báo riêng (designer quyết, chỉ dùng token có sẵn).

**Copy đổi / thêm**
| Chỗ | Copy |
|---|---|
| `intro` (đổi) | Mọi tài khoản của app, theo thứ tự tạo. Admin có mọi quyền nên không có mục Sửa quyền; với tài khoản của bạn, ở đây chỉ sửa được username. |
| Lỗi tại hàng `last_admin` | Phải còn ít nhất một admin chưa bị khoá. Danh sách đã được tải lại. |
| sr-only sau nâng/hạ (`member-actions-status`) | Đã nâng {u} lên admin. / Đã hạ {u} xuống thành viên. |

**Cần designer kiểm:** menu 5 mục + 2 separator ở hàng cuối và ở chế độ thẻ (lật lên, nằm trọn viewport, quy tắc 063); độ dài thân hộp Nâng ở 480px và 720px.

## E2E đã khoá: ảnh hưởng
- **Sửa `e2e/specs/063-members-compact-table.spec.ts` AC-5** (cần user đồng ý, rồi relock): danh sách mục menu của Octo-Cat thành `["member-edit-access", "member-edit-username", "member-promote", "member-reset-password", "member-lock"]`. Không đổi gì khác (AC-6: ArrowUp từ mục đầu vẫn về `member-lock` là mục cuối).
- **033** (`033-admin-members.spec.ts`): không đổi; AC-15 kiểm hàng của chính mình, AC-23 member gọi `lock` → `403` vẫn đúng.
- **029, 030, 058, 059, 060, 061**: không chạm. `harness.createAccount` mặc định `admin` đã có từ 029.
- Unit (không khoá, phải cập nhật): `account-admin.test.ts` (chữ ký mới, `target_is_admin` chỉ còn cho `set_access`), `member-admin.test.ts` (các ca "lock/reset admin B → target_is_admin" đổi thành ok), `member-logic.test.ts` (`memberMenu`), `api-route.test.ts`.

## Acceptance criteria
Dữ liệu chung e2e: sau `reset` có admin mặc định `fake-user` (cookie phiên của `page`), project `org:fake/1`. "Admin B" = `harness.createAccount({ username: "boss-two", password: "boss-pass-1234", role: "admin" })`; "phiên của B" = `harness.createSession("boss-two")` gắn vào một browser context riêng (`ctxB`). "Member M" = `harness.createAccount({ username: "Octo-Cat", password: "member-pass-123", role: "member" })` + `harness.setAccess("Octo-Cat", [{ tool: "translator", projects: ["org:fake/1"] }])`. Copy trong AC e2e là tạm (chốt ở GATE 2); `data-testid`, URL, mã lỗi API là hợp đồng.

```gherkin
Scenario: AC-1 Quyết định thao tác có người thao tác và nâng/hạ (domain, thuần)
  Given actor là tài khoản { id, role, lockedAt }
  Then memberActionDecision(actor, target, action):
    | actor                | target            | action                                   | kết quả            |
    | member hoặc đã khoá  | bất kỳ            | mọi action (kể cả change_username)       | actor_not_admin    |
    | admin chưa khoá      | chính mình        | change_username                          | ok                 |
    | admin chưa khoá      | chính mình        | lock/unlock/reset_password/set_access/promote/demote | cannot_target_self |
    | admin chưa khoá      | admin khác        | lock/unlock/reset_password/demote/change_username    | ok                 |
    | admin chưa khoá      | admin khác        | set_access                               | target_is_admin    |
    | admin chưa khoá      | member            | mọi action                               | ok                 |

Scenario: AC-2 Luật admin cuối chưa khoá (domain, thuần)
  Then lastAdminDecision(target, action, unlockedAdminCount):
    | target                  | action        | đếm | kết quả    |
    | admin chưa khoá         | lock / demote | 1   | last_admin |
    | admin chưa khoá         | lock / demote | 0   | last_admin |
    | admin chưa khoá         | lock / demote | 2   | ok         |
    | admin đã khoá           | lock / demote | 1   | ok         |
    | admin chưa khoá         | unlock / reset_password / change_username / promote | 1 | ok |
    | member                  | lock          | 1   | ok         |
  And admin đang chờ đổi mật khẩu (mustChangePassword) mà chưa khoá được tính là admin chưa khoá

Scenario: AC-3 Repository đổi vai trò và đếm admin chưa khoá (SQLite :memory:)
  Given 3 tài khoản: admin A, admin B đã khoá, member M
  Then countUnlockedAdmins() = 1
  When changeRole(M, "admin")
  Then findById(M).role = "admin", countUnlockedAdmins() = 2, các cột khác của M giữ nguyên
  When changeRole(M, "member")
  Then countUnlockedAdmins() = 1

Scenario: AC-4 Nâng member lên admin (application)
  Given admin A, member M có quyền translator org:fake/1, M có 1 phiên còn hạn
  When ChangeRole.change(A, M, "admin")
  Then { changed: true, from: "member", to: "admin" }; M.role = admin; grantsOf(M) = []
  And phiên của M còn; ResolveSession(token của M).role = "admin"; ReadUserAccess.of(M) = full
  And lockedAt, mustChangePassword, username, passwordHash, link nguồn của M không đổi
  When gọi lại ChangeRole.change(A, M, "admin")
  Then { changed: false } và không ghi gì
  And nâng member đang khoá → ok, M là admin và vẫn khoá, countUnlockedAdmins() không đổi

Scenario: AC-5 Hạ admin xuống member (application)
  Given admin A, admin B (có 1 phiên còn hạn)
  When ChangeRole.change(A, B, "member")
  Then { changed: true, from: "admin", to: "member" }; phiên của B còn; ResolveSession(token của B).role = "member"
  And ReadUserAccess.of(B) = { kind: "granted", tools: [] }; không có hàng quyền nào được tạo
  And ChangeRole.change(A, A, "member") → cannot_target_self, không ghi
  And hạ admin đã khoá C → ok, C là member và vẫn khoá
  And ChangeRole.change(A, 999, "member") → member_not_found

Scenario: AC-6 Khoá, mở khoá, đặt lại mật khẩu admin khác (application)
  Given admin A, admin B có 2 phiên
  When LockAccount.lock(A, B)
  Then { changed: true, revoked: 2 }; ResolveSession(token cũ của B) = null; LogIn(B, mật khẩu đúng) → account_locked
  When UnlockAccount.unlock(A, B)
  Then { changed: true }; B đăng nhập lại được, vẫn là admin
  When ResetMemberPassword.reset(A, B)
  Then trả mật khẩu tạm; B.mustChangePassword = true; mọi phiên của B bị xoá; B.role vẫn admin
  And lock(A, A) / reset(A, A) → cannot_target_self; SetMemberAccess.set(A, B, …) → target_is_admin; ChangeUsername.change(A, B, "boss-2") → ok

Scenario: AC-7 Kiểm lại người thao tác trong giao dịch (application)
  Given admin A, admin B, member M; A đã qua "cổng" nhưng trước khi use case chạy A bị hạ (hoặc bị khoá, hoặc bị xoá khỏi DB)
  Then ChangeRole, LockAccount, UnlockAccount, SetMemberAccess, ChangeUsername do A gọi → actor_not_admin, không ghi gì
  And ResetMemberPassword.reset(A, B) mà A bị hạ trong lúc băm (sau kiểm sớm, trước giao dịch) → actor_not_admin; mật khẩu, cờ buộc đổi và phiên của B không đổi
  And ResetPassword.reset(username) (CLI/harness) không có guard, hợp đồng 060 giữ nguyên

Scenario: AC-8 Không bao giờ còn 0 admin chưa khoá (application, SQLite file, hai kết nối)
  Given đúng hai admin chưa khoá A và B; hai kết nối riêng tới cùng app.db
  When A hạ B và B hạ A xen kẽ theo cả hai thứ tự
  Then đúng một thành công, cái kia actor_not_admin; countUnlockedAdmins() = 1
  And tương tự với (A khoá B, B khoá A) và (A hạ B, B khoá A): luôn còn đúng 1 admin chưa khoá
  And B nâng member M trong khi A hạ B trước khi B ghi → M vẫn là member
  And B đặt lại mật khẩu A (băm xong, chưa ghi) trong khi A hạ B → mật khẩu của A không đổi, B nhận actor_not_admin

Scenario: AC-9 HTTP đổi vai trò và mã lỗi (unit HTTP)
  Given phiên admin A
  Then PUT /api/admin/members/:id/role { role: "admin" } với member M → 200 { member } có role "admin", access { kind: "full" }
  And { role: "member" } với admin B → 200, member.access = { kind: "granted", tools: [] }
  And thân { role: "owner" } / { role: "admin", x: 1 } / không JSON hợp lệ → 400 invalid_input; :id "abc" hoặc 999 → 404 member_not_found
  And nhắm chính mình → 409 cannot_target_self; use case trả last_admin → 409 last_admin; actor_not_admin → 403 { error: "forbidden" }
  And POST …/lock, …/reset-password lên admin B → 200; PUT …/access lên admin B → 409 target_is_admin
  And phiên member gọi PUT …/role → 403 forbidden; api-route.test.ts có dòng { tool: "admin", access: "write" } cho route mới

Scenario: AC-10 Log ROLE_CHANGED (unit)
  Then nâng M in đúng một dòng "[auth] ROLE_CHANGED user=<M> by=<A> from=member to=admin"; hạ B in "… user=<B> by=<A> from=admin to=member"
  And gửi lại cùng vai trò, last_admin, cannot_target_self, actor_not_admin: không in dòng nào
  And khoá / đặt lại admin B in đúng dòng ACCOUNT_LOCKED / PASSWORD_RESET … by=<A> như 033, không chứa mật khẩu tạm, username

Scenario: AC-11 Lắp ráp (composition-root.test.ts)
  When buildDeps ở nhánh thật và nhánh fake
  Then MemberApiDeps có changeRole; PUT /api/admin/members/:id/role với phiên admin → 200

Scenario: AC-12 Web: logic thuần
  Then memberMenu:
    | hàng                     | nhóm                                                                 |
    | của mình (admin)         | [edit-username, self-account]                                        |
    | admin khác chưa khoá     | [edit-username] · [demote] · [reset-password, lock]                  |
    | admin khác đã khoá       | [edit-username] · [demote] · [reset-password, unlock]                |
    | member đang hoạt động    | [edit-access, edit-username] · [promote] · [reset-password, lock]    |
    | member đã khoá           | [edit-access, edit-username] · [promote] · [reset-password, unlock]  |
  And rowErrorText(409, "last_admin") = copy last_admin; (409, "target_is_admin") vẫn là copy từ chối chung

Scenario: AC-13 E2E: mục menu cho hàng admin khác và hàng member
  Given admin B, member M
  When admin mở /admin/members
  Then hàng boss-two có member-role "Admin"; menu ⋯ của boss-two có đúng các menuitem theo thứ tự member-edit-username, member-demote, member-reset-password, member-lock (không có member-edit-access, member-promote)
  And menu ⋯ của Octo-Cat theo thứ tự member-edit-access, member-edit-username, member-promote, member-reset-password, member-lock
  And menu của fake-user vẫn chỉ member-edit-username, member-self-account

Scenario: AC-14 E2E: nâng member lên admin
  Given member M có phiên trong browser context riêng ctxM, đang mở /account (sidebar không có nav-admin-members)
  When admin chọn member-promote trong menu của Octo-Cat
  Then hộp member-promote-group mở, focus ở member-promote-cancel, chứa "Octo-Cat"
  When bấm member-promote-cancel
  Then hộp đóng, member-role của Octo-Cat vẫn "Thành viên"
  When mở lại và bấm member-promote-confirm
  Then hộp đóng; hàng Octo-Cat có member-role "Admin", member-access "Mọi quyền"; menu của Octo-Cat có member-demote, không có member-edit-access và member-promote
  When ctxM tải lại trang
  Then ctxM không bị đưa về /login và thấy nav-admin-members; ctxM mở /admin/members thấy admin-members-page

Scenario: AC-15 E2E: hạ admin khác, người bị hạ không bị đăng xuất
  Given admin B có phiên trong ctxB đang mở /admin/members
  When admin (page) chọn member-demote trong menu của boss-two và bấm member-demote-confirm
  Then hàng boss-two có member-role "Thành viên", member-access "Chưa được cấp tool nào"; menu có member-edit-access và member-promote
  When ctxB tải lại trang
  Then ctxB thấy no-access-page data-tool="admin", không bị đưa về /login, sidebar không có nav-admin-members
  And GET /api/session của ctxB → 200, role "member", access.tools = []

Scenario: AC-16 E2E: khoá và mở khoá admin khác
  Given admin B có phiên trong ctxB
  When admin khoá boss-two qua menu và member-lock-confirm
  Then hàng boss-two data-status="locked"; ctxB tải lại trang → về /login
  And đăng nhập boss-two với mật khẩu đúng → login-error báo tài khoản đã khoá
  When admin chọn member-unlock trong menu của boss-two
  Then hàng boss-two data-status="active", member-role vẫn "Admin"; boss-two đăng nhập lại được và thấy nav-admin-members

Scenario: AC-17 E2E: đặt lại mật khẩu cho admin khác
  Given admin B có phiên trong ctxB
  When admin đặt lại mật khẩu boss-two qua menu và member-reset-confirm
  Then member-temp-password có giá trị; ctxB tải lại → về /login
  When đăng nhập boss-two bằng mật khẩu tạm
  Then bị buộc đổi mật khẩu (luồng 060); sau khi đổi, thấy nav-admin-members (vẫn là admin)

Scenario: AC-18 E2E: hai admin hạ nhau, admin bị hạ trước không hạ được người kia
  Given admin B có phiên trong ctxB; page của fake-user đang mở /admin/members với boss-two là Admin
  When ctxB gọi PUT /api/admin/members/<id fake-user>/role { role: "member" } → 200
  And page chọn member-demote của boss-two và bấm member-demote-confirm
  Then page thấy no-access-page data-tool="admin" (web đọc lại phiên sau 403 forbidden), không về /login
  And GET /api/admin/members của ctxB cho thấy boss-two role "admin", trạng thái active; fake-user role "member"

Scenario: AC-19 E2E: member không đổi được vai trò, không khôi phục được admin
  Given member M có phiên trong ctxM; admin B
  Then ctxM gọi PUT /api/admin/members/<id M>/role { role: "admin" } → 403 forbidden; M vẫn là member
  And ctxM gọi POST /api/admin/members/<id boss-two>/reset-password {} → 403 forbidden; ctxM gọi PUT /api/admin/members/<id boss-two>/role { role: "member" } → 403
  And phiên admin gọi PUT /api/admin/members/<id fake-user>/role { role: "member" } → 409 cannot_target_self

Scenario: AC-20 E2E toàn bộ
  Then e2e/specs/** xanh, gồm 063 AC-5 đã sửa (thêm member-promote) và 033 không đổi
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-2 | unit | `apps/app/src/contexts/identity-access/domain/account-admin.test.ts` |
| AC-3 | unit (SQLite) | `apps/app/src/contexts/identity-access/infrastructure/sqlite-identity-repositories.test.ts` |
| AC-4 … AC-7 | unit | `apps/app/src/contexts/identity-access/application/member-admin.test.ts` (+ `reset-password.test.ts` cho guard) |
| AC-8 | unit (SQLite file, hai kết nối) | `apps/app/src/contexts/identity-access/application/member-admin-concurrency.test.ts` |
| AC-9 | unit (HTTP) | `apps/app/src/server/identity/member-api.test.ts`, `apps/app/src/server/api-route.test.ts` |
| AC-10 | unit | `apps/app/src/server/identity/auth-line.test.ts`, `member-api.test.ts` |
| AC-11 | unit | `apps/app/src/composition-root.test.ts` |
| AC-12 | unit | `apps/app/web/src/app/admin/members/member-logic.test.ts` |
| AC-13 … AC-19 | e2e | `e2e/specs/062-multi-admin.spec.ts` |
| AC-20 | e2e (toàn bộ) | `e2e/specs/**` (sửa `063-members-compact-table.spec.ts` AC-5) |

Không có AC thủ công trên Windows: không chạm hệ ngoài, OS hay migration. Implementer thêm một dòng "nâng/hạ admin, `ROLE_CHANGED` trong app.log" vào mục "Kiểm màn Thành viên (033)" của `docs/spikes/diagnose.md` để gom vào bảng kiểm Windows trước 032 (không chặn story).

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm): **Nâng lên admin / Hạ xuống thành viên** (`ChangeRole`, `PUT /api/admin/members/:id/role`, log `ROLE_CHANGED`); **Admin chưa khoá** và **luật admin cuối** (`lastAdminDecision`, `last_admin`); **người thao tác không còn là admin** (`actor_not_admin`). Cập nhật dòng "Vai trò", "Thao tác quản trị tài khoản", "Màn Thành viên".
- Aggregate / invariant: `UserAccount.role` đổi được qua màn Thành viên; **luôn còn ≥ 1 admin chưa khoá** (kiểm trong giao dịch khi hạ/khoá admin); admin không có hàng quyền (nâng xoá hàng quyền trong cùng giao dịch); hạ → member không tool nào; mọi thao tác ghi của màn Thành viên kiểm lại người thao tác trong giao dịch. Không event mới.
- Port: `UserAccountRepository.changeRole(id, role)`, `.countUnlockedAdmins()`; `ResetPassword.resetById(userId, { guard? })`.
- ADR: **ADR-0036 (Accepted)** `docs/architecture/adr/0036-multi-admin-role-change-last-admin.md`.

## Ngoài phạm vi
- Vai trò thứ ba / quyền quản trị chia nhỏ (vd. admin chỉ quản lý link mời).
- Chuyển quyền "chủ app" hay đánh dấu admin đầu tiên là đặc biệt (mọi admin ngang nhau).
- Tự thôi làm admin (phải nhờ admin khác hạ).
- Giữ lại quyền tool cũ khi nâng để trả lại khi hạ; chọn quyền ngay trong hộp Hạ (dùng "Sửa quyền" sau).
- CLI đổi vai trò, CLI mở khoá; member xác nhận khôi phục admin (GATE 3: không).
- Tự dừng link mời của admin bị hạ/khoá; lịch sử thao tác quản trị trên UI (chỉ log `[auth]`).
- Hạn của mật khẩu tạm (032 xem lại, như 033).
- Đẩy cập nhật vai trò tức thời tới trang đang mở của người bị nâng/hạ (có hiệu lực ở request kế tiếp; sidebar đổi khi đọc lại phiên).

## Câu hỏi mở
- [ ] **1. Quyền tool khi nâng/hạ.** **Đề xuất:** nâng xoá mọi hàng quyền (giữ invariant ADR-0031); hạ → không tool nào, admin cấp lại bằng "Sửa quyền". Phương án khác: hạ → chép quyền mẫu "translator với mọi project đang theo dõi" (cấp ngầm, không khuyến nghị).
- [ ] **2. Kiểm lại người thao tác trong giao dịch (`actor_not_admin` → 403 forbidden) cho mọi thao tác ghi của màn Thành viên.** **Đề xuất: có, cả 6 use case** (chặn admin vừa bị hạ/khoá hoàn tất request đang bay: nâng người khác, đặt lại mật khẩu admin còn lại). Phương án cắt nếu cần giữ S: chỉ `ChangeRole`, `LockAccount`, `UnlockAccount`, `ResetMemberPassword`.
- [ ] **3. Hạ admin có thu hồi phiên không.** **Đề xuất: không** (ADR-0035 mục 4; vai trò đọc lại mỗi request; người bị hạ thấy trang chưa được cấp quyền ở request kế tiếp, không phải đăng nhập lại). Nâng cũng không.
- [ ] **4. Nâng member đang bị khoá.** **Đề xuất: cho** (admin khoá không tính, không đăng nhập được; chặn thêm mã lỗi mà không thêm an toàn). Hộp Nâng có ghi chú "đang bị khoá" (tuỳ designer).
- [ ] **5. Đặt lại mật khẩu admin khác trên web (033 Câu hỏi để lại cho 062).** **Đề xuất: cho**, cùng cơ chế 033 (mật khẩu tạm một lần, buộc đổi, thu hồi phiên, không log); CLI vẫn là lối cuối. Phương án khác: chỉ CLI cho admin (mất lợi ích chính của "nhiều admin": khôi phục không cần lên máy server).
- [ ] **6. Một route `PUT …/role { role }` (idempotent) hay hai route `POST …/promote`, `POST …/demote`.** **Đề xuất: một route `PUT`** (gửi lại cùng vai trò → 200 no-op, khớp kiểu `PUT …/access`, `PUT …/username`).
- [ ] **7. Log `ROLE_CHANGED` có in số hàng quyền bị xoá khi nâng không.** **Đề xuất: không** (`user=… by=… from=… to=…`, đúng như story ghi).
- [ ] **8. Design Artifact.** **Đề xuất: không vẽ canvas mới**; designer duyệt copy + testid ở mục "Đề xuất UI" và kiểm menu 5 mục ở hàng cuối/chế độ thẻ (quy tắc lật của 063 có sẵn). Nếu user muốn xem hình hộp Nâng (câu cảnh báo dài) thì thêm 1 artboard vào canvas 063.
- [ ] **9. Sửa và relock `063 AC-5`** (thêm `member-promote` vào danh sách mục menu của member). **Đề xuất: đồng ý** (thay đổi đúng như 063 đã chừa chỗ; không assert nào khác đổi).

## Rủi ro
- **Mật khẩu tạm của admin đi qua màn hình admin khác** (sau 032 là HTTP trong LAN): giá trị cao hơn mật khẩu tạm của member. Biện pháp như 033; thêm: chỉ admin đã được nâng (tin cậy) mới thấy; mọi lần đặt lại có `[auth] PASSWORD_RESET … by=<id>`. Hạn mật khẩu tạm để 032 quyết.
- **Nâng nhầm người = trao toàn quyền**, kể cả quyền hạ/khoá chính admin đã nâng. Hộp xác nhận nói rõ "mọi quyền như bạn … kể cả hạ admin khác"; focus mặc định ở Huỷ.
- **Một admin "tranh chấp" có thể hạ/khoá mọi admin khác** (trừ chính mình). Đúng mô hình "mọi admin ngang nhau"; lối thoát: người nắm máy server dùng CLI `user reset-password` cho admin còn lại. Không giải quyết ở 062 (Ngoài phạm vi: chủ app).
- Khe cổng–giao dịch: đã xử lý bằng kiểm lại trong giao dịch (D-3); AC-7, AC-8 khoá.

## Cần kiểm chứng
- `ResolveSession` đọc `role` từ DB mỗi request (đã đọc code: `apps/app/src/contexts/identity-access/application/resolve-session.ts` lấy `account.role` sau `findById`) → hạ có hiệu lực ở request kế tiếp mà không thu hồi phiên. Implementer giữ nguyên, AC-5/AC-15 khoá.
- `session-expiry.ts` phản ứng với `403 forbidden` của mọi request `/api/*` cùng origin (trừ `DELETE /api/session`) qua `isWatchedRequest` (đã đọc code) → `PUT …/role` trả `403 forbidden` sẽ kích hoạt đọc lại phiên (AC-18). Implementer chỉ cần đảm bảo `api.ts` của members gọi qua `fetch` đã được bọc (như các route members khác).

## Kế hoạch implement
(Bước e2e-writer trước: viết `e2e/specs/062-multi-admin.spec.ts` đỏ (AC-13 … AC-19) + sửa `063` AC-5; user duyệt; `pnpm e2e:lock`. Implementer TDD, mỗi bước một commit, `pnpm test` xanh mỗi bước; không sửa `e2e/specs/**`.)
1. **Domain:** `memberActionDecision` nhận tài khoản người thao tác, thêm `promote`/`demote`, `actor_not_admin`, `target_is_admin` chỉ cho `set_access`; `lastAdminDecision` + test (AC-1, AC-2). Sửa các nơi gọi cho typecheck xanh (truyền tài khoản đọc trong giao dịch).
2. **Repository:** `changeRole`, `countUnlockedAdmins` + test SQLite (AC-3).
3. **Kiểm lại người thao tác:** `LockAccount` (+ luật admin cuối), `UnlockAccount`, `SetMemberAccess`, `ChangeUsername` đọc actor trong `UnitOfWork`; `ResetPassword.resetById(userId, { guard })` + `ResetMemberPassword` dùng guard; cập nhật `member-admin.test.ts` (AC-6, AC-7).
4. **`ChangeRole`** (`change-role.ts`) + test (AC-4, AC-5); test hai kết nối (AC-8).
5. **HTTP + log:** route `PUT /api/admin/members/:id/role`, map `actor_not_admin` → 403 `forbidden`, `last_admin` → 409 ở mọi route members; `authLine.roleChanged`; `api-route.test.ts` (AC-9, AC-10).
6. **Composition root:** `wireIdentity` dựng `ChangeRole`, `MemberApiDeps.changeRole` (AC-11).
7. **Web:** `memberMenu` + `rowErrorText` + copy (AC-12); `api.ts changeRole`; `RoleConfirm` (mẫu `LockConfirm`, `Dialog`), mục menu `member-promote`/`member-demote`, `member-actions-status`; chạy e2e 062, 063, 033.
8. **Toàn bộ:** `pnpm e2e` (AC-20).
9. **Docs:** `bounded-contexts/identity-access.md` (bỏ chữ "đề xuất" nếu có), `docs/operations/README.md` (khuyến nghị luôn có 2 admin; khôi phục admin: admin khác đặt lại trên web hoặc CLI), `docs/spikes/diagnose.md` (một dòng kiểm 062), hướng dẫn đọc nếu có mục khu Quản trị, roadmap; ADR-0036 → Accepted khi đóng.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-09 | Analyst viết spec draft: 20 AC (11 unit, 7 e2e mới ở `062-multi-admin.spec.ts`, 1 e2e toàn bộ gồm sửa + relock `063 AC-5`), Cần UI: có (2 mục menu + 2 hộp xác nhận theo mẫu sẵn; đề xuất không canvas mới). Không migration. Bất biến "≥ 1 admin chưa khoá" giữ bằng kiểm lại người thao tác + đếm admin chưa khoá trong `UnitOfWork`. Hạ admin không thu hồi phiên; nâng xoá hàng quyền; hạ → không tool nào. 9 câu hỏi mở kèm đề xuất. ADR-0036 nháp (Proposed); cập nhật `ubiquitous-language.md`, `bounded-contexts/identity-access.md` |
| GATE 1 | 2026-12-09 | Orchestrator duyệt (uỷ quyền phiên). Chốt 9 câu hỏi theo đề xuất analyst: (1) nâng xoá hàng quyền, hạ → không tool; (2) kiểm lại actor trong `UnitOfWork` cho cả 6 use case; (3) không thu hồi phiên khi nâng/hạ; (4) nâng được member đang khoá; (5) admin đặt lại mật khẩu admin khác trên web; (6) một route `PUT …/role`; (7) log chỉ user/by/from/to; (8) bỏ Design Artifact — UI theo mẫu `LockConfirm`/menu 063, orchestrator chụp màn thật trước khi đóng; (9) sửa + relock `063 AC-5` (đưa vào tổng kết cuối phiên cho user xác nhận) |
| 2 Design | 2026-12-09 | Bỏ canvas (chỉ thêm mục menu + hộp xác nhận theo mẫu có sẵn); copy/testid theo mục "Đề xuất UI" của spec |
| 3 Khoá e2e | 2026-12-09 | `e2e/specs/062-multi-admin.spec.ts` 7 test (AC-13…AC-19) đỏ đúng lý do (thiếu mục menu/route `PUT …/role` 404); sửa `063 AC-5` thêm `member-promote` (1 dòng). Orchestrator duyệt GATE 3 + `pnpm e2e:lock` (uỷ quyền phiên; relock 063 đưa vào tổng kết cuối phiên) |
| 4 Implement | 2026-12-09 | 9 commit (40e808a…934850a). Lệch: `NoAccessPage` luôn gắn `data-tool` (kể cả `no-tools`) để AC-15/18 thấy `data-tool="admin"`; cập nhật câu trong spec 030 |
| Relock | 2026-12-09 | e2e AC-15 dòng 159 đọc sai trường `body.role` → `body.user.role` (DTO `/api/session` từ 030); hành vi không đổi. Orchestrator relock theo uỷ quyền; đưa vào tổng kết cuối phiên |
| 5 Verify | 2026-12-09 | `pnpm verify` xanh: 2492 unit, 252 e2e, lock OK |
| 6 Review | 2026-12-09 | Reviewer: không lỗi đúng đắn/race/DDD. must-fix duy nhất là quy trình (2 lần relock cần user xác nhận: 062 AC-15, 063 AC-5) → giữ theo uỷ quyền phiên, đưa vào tổng kết cuối phiên. 4 should-fix + 3 nit sửa ở a5679e5, e182009, c3e522a; 2 nit để lại (AC-6 unit chưa kiểm ResolveSession/LogIn — e2e AC-16 phủ; member không tool mở /admin thấy copy "chưa được cấp tool") |
| 7 Đóng | 2026-12-09 | `pnpm verify` lại xanh: 2493 unit, 252 e2e. Chụp màn thật (fake :4400, `shots5.cjs`): menu admin khác, hộp hạ, sau nâng, thẻ 720px — bố cục không đổi so với 063. ADR-0036 → Accepted; roadmap + epic 062 ✅. Không PR (rule phiên) |
