# 089 — Kết nối Jira bằng PAT + liên kết định danh

- Trạng thái: done
- Tool: worklog-assistant
- Context: **Worklog** (`tools/worklog-assistant/contexts/worklog`: Jira PAT theo người, liên kết định danh Jira, trạng thái kết nối; migration mới) + port ACL `JiraGateway` (thêm `whoAmI`) ở `tools/worklog-assistant/shared/ports/` + kernel bí mật (dùng `SecretCipher` của 087, loại bí mật mới `jira`/`pat`). Không đổi Identity & Access, Kho bí mật AI, translator, `packages/*`
- Cần UI: **có**: khối "Kết nối Jira của bạn" trên trang tool `/worklog-assistant` (mọi người dùng được cấp tool, kể cả admin), khối "Liên kết Jira của thành viên" trên `/worklog-assistant/admin` (chỉ admin). Mục UI để trống chờ designer (yêu cầu ở D-10)

> **Nguồn:** `docs/product/tools/worklog-assistant/roadmap.md` dòng 089 (M1, cỡ M, phụ thuộc 087 + 088), Nhật ký 2026-12-11 (bỏ 085: "tool tự làm phép thử khi kết nối PAT ở 089"; GZ1 user tự xác nhận Jira công ty là Server/DC có Personal Access Tokens; GZ3/GZ4/GZ11 chưa đo → "Cần kiểm chứng"), "ADR cần viết" mục 2, "Không nên cắt" (liên kết định danh + kiểm lại trước mỗi lô), checklist nghiệm thu MVP (PAT không xuất hiện dạng rõ trong `app.db`, bản sao lưu, log, response, lỗi; một định danh một tài khoản). `vision.md` Nhật ký GATE 1 mục (3) (biện pháp PAT, câu chữ trên form, chặn log cho người khác), GATE 1 duyệt (một định danh Jira một tài khoản app), mục 4 hàng "Kết nối Jira", 6.2 GZ1/GZ7/GZ10/GZ11, R2, 8 (`JiraIdentityLink`: "chỉ admin gỡ"), 10.4 mục 4 (gỡ liên kết là route `adminOnly` trong tool; ô nhập PAT ở trang của tool, không ở trang Tài khoản; khoá tài khoản giữ liên kết và PAT). Spec 087 + ADR-0043 (kernel `SecretCipher`, AAD `bt-<namespace>:v1:<field>:<subject>`, `Deps.secrets`, một khoá chủ, harness khoá chủ dùng chung). Spec 088 + ADR-0044 (cổng Jira, `HttpJiraGateway`, harness `/__test__/worklog-assistant/jira`, mục "Để mở (089 bổ sung)", Câu hỏi 4, 5, 9). Spec 067/068/073 (mẫu nhập bí mật theo người: ô password luôn trống, dạng che, "cần nhập lại" khi mất khoá chủ, kiểm thử không lưu kết quả).

## User story
Là một người dùng được cấp Worklog Assistant (member hoặc admin), tôi muốn dán Jira Personal Access Token của mình một lần trên trang tool, được app kiểm với Jira và gắn cố định tài khoản app của tôi với tài khoản Jira của token đó, để các story sau đọc và ghi worklog bằng chính quyền Jira của tôi, token không bao giờ hiện lại dạng rõ, và không ai (kể cả tôi do nhầm) dùng tool để log dưới tên người Jira khác.

Là admin, tôi muốn xem ai đã liên kết tài khoản Jira nào và gỡ liên kết khi có nhầm lẫn, để xử lý trường hợp một người lỡ dùng token của người khác.

## Hiện trạng (dữ kiện, đọc repo 2026-12-11, nhánh `claude/code-run-oxqlbq`)
- **088 đã có:** địa chỉ Jira (`SettingStore` khoá `worklog.jiraBaseUrl`, `parseJiraBaseUrl`), port `JiraGateway` chỉ có `checkServer` (kiểu kết quả `JiraBaseUrl`, `JiraServerProbe`, `JIRA_UNREACHABLE_REASONS`, `JiraCallOptions` khai trong file port), `HttpJiraGateway` (`fetch`, `redirect: "manual"`, `credentials: "omit"`, timeout 10 giây, thân tối đa 64 KiB, không retry, bộ phân loại lỗi mạng riêng `jira-network-error.ts`), `FakeJiraGateway` (kịch bản một biến cho mọi lần gọi, `calls`, `lastBaseUrl`), contract `shared/ports/testing/jira-gateway.contract.ts`, harness `worklogAssistantHarness` (`POST|GET /__test__/worklog-assistant/jira`), API `/api/worklog-assistant/{setup,admin/jira,admin/jira/check}`, web `/worklog-assistant` (`WorklogHomePage`, `data-state` loading/error/unset/ready) và `/worklog-assistant/admin` (`JiraSettingsPage`, `JiraUrlBlock`). Dòng log `[jira] URL_SET`, `[jira] SERVER_CHECK` (`jira-line.ts`). `registerWorklogAssistantApi(api, deps, actorOf)` nhận `currentUserId` từ `server/app.ts`. Luật kiến trúc của tool: L17 (`apps/app/src/architecture.test.ts`).
- **087 đã có:** `SecretCipher.seal/open` với `SealContext { kind: { namespace, field }, subject }` ở `shared/ports/secret-cipher.port.ts`; `Deps.secrets: SecretKernel` dựng một lần mỗi nhánh (`secretKernelOf`), "mở cho người dùng sau (089)"; ở nhánh fake là `InMemoryMasterKeyStore` dùng chung với Kho bí mật AI, nên `POST /__test__/ai-secrets/master-key { state }` làm mất khoá chủ cho **mọi** loại bí mật, kể cả PAT. Kho bí mật AI tính "cần nhập lại" bằng cách thử `open` khi đọc (067), không lưu cờ.
- **e2e đã khoá nhạy với 089:** `e2e/specs/088-worklog-tool-shell.spec.ts` AC-1, AC-2 khoá thân Notice trạng thái đã đặt (`worklog-jira-ready`) bằng hằng `READY_BODY` = "Bước tiếp theo là kết nối Jira bằng Personal Access Token của chính bạn. Bước này sẽ có trong bản cập nhật tới." (câu thứ hai sai sau 089), và khoá `GET /api/worklog-assistant/setup` bằng `toEqual({ jira: { configured: true } })`, `GET /api/worklog-assistant/admin/jira` bằng `toEqual({ baseUrl, insecure })`. Harness `jiraCalls()` đọc trường `calls` của `GET /__test__/worklog-assistant/jira` (thêm trường khác không vỡ).
- **Migration cuối:** `0019-ai-secrets.sql` (một chuỗi toàn app, ADR-0008) → 089 dùng `0020`.
- **Không có port tra tên tài khoản app cho tool.** Identity có use case `ListAccounts` (`contexts/identity-access/application/list-accounts.ts`); tool không import được `contexts/` gốc (L17), nên tên tài khoản cho danh sách liên kết phải qua port của tool do composition root cài.
- `self` là mức truy cập cho thao tác ghi của người dùng trên dữ liệu của chính mình (member được cấp tool chỉ có `read` và `self`, ADR-0031); route `self`/`write` bắt JSON (415), `adminOnly` chỉ đi với `read`.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng.** Đúng dòng 089 và 10.4 (ô nhập PAT ở trang tool, gỡ liên kết ở khu admin của tool). Spike 085 đã bỏ: các hành vi của `myself` chưa đo được ghi "Cần kiểm chứng" (D-2, Câu hỏi 2, 6).
2. **Định danh để gắn phải là trường ổn định (GZ11, chưa đo).** Theo hiểu biết chung về Jira Server/DC, `GET /rest/api/2/myself` trả `key` (khoá người dùng, không đổi khi đổi username) và `name` (username, đổi được). **Cần kiểm chứng** trên Jira công ty. Mặc định đề xuất: liên kết theo `key`; `name` chỉ lưu phía server (090 có thể cần cho JQL), cập nhật mỗi lần `myself` thành công; `displayName` để người dùng nhận ra tài khoản Jira (Câu hỏi 2, 3).
3. **Lần lưu đầu là lúc nguy hiểm nhất.** Nếu B dán nhầm token của A khi A chưa kết nối, tài khoản app của B gắn với Jira của A và A sau đó bị từ chối. Biện pháp trong phạm vi: hiện tên Jira (`displayName`) ngay sau khi kết nối để B thấy sai; A thấy câu "tài khoản Jira này đã liên kết với tài khoản app khác, nhờ admin"; admin thấy danh sách liên kết và gỡ. Không thêm bước "xác nhận trước khi liên kết" (thêm tính năng ngoài roadmap; Câu hỏi 5).
4. **Đổi địa chỉ Jira là đường rò token.** 088 cho admin đổi địa chỉ bất kỳ lúc nào. Nếu PAT đã lưu được gửi tới địa chỉ mới, PAT có thể đi tới một máy khác. Đề xuất: mỗi PAT gắn với địa chỉ Jira lúc lưu; địa chỉ hiện tại khác → PAT "cần nhập lại", không bao giờ gửi tới địa chỉ mới (D-5, Câu hỏi 9). Đây là phần an toàn còn để mở của ADR-0044, không phải tính năng thêm.
5. **"Không retry vô hạn" cần một điểm phát hiện 401.** Ở 089 chỉ có hai lần gọi Jira bằng PAT, đều do người dùng bấm: Lưu, Kiểm tra kết nối. Trang tải không gọi Jira (Câu hỏi 14). 401 ở Kiểm tra → PAT đánh dấu "cần nhập lại" và **không gọi Jira bằng PAT đó nữa** tới khi người dùng nhập lại. 090+ dùng cùng dịch vụ `JiraCredentials` (D-7) nên hưởng cùng luật.
6. **Phải sửa một e2e đã khoá (088).** Câu "Bước này sẽ có trong bản cập nhật tới." trong Notice đã khoá trở thành sai. Không có cách giữ nguyên câu mà vẫn đúng sự thật → re-lock 088 chỉ đổi hằng `READY_BODY` (Câu hỏi 1). Không đổi `GET /setup`, `GET /admin/jira` (khoá `toEqual`): dữ liệu mới đi qua route mới.
7. **Cỡ M, sát trần** (domain + migration + repository + một phương thức port/adapter/fake/contract + 6 route + hai khối web + re-lock). Đường cắt định sẵn: **089b = khối Liên kết của thành viên phía admin** (AC-15, route `admin/links`), làm ngay sau 089 (Câu hỏi 13). Không cắt: liên kết định danh, từ chối token người khác, gắn PAT với địa chỉ, 401 → cần nhập lại, mất khoá chủ → cần nhập lại.
8. **Hiện tên Jira cho trình duyệt.** Brief cấm username Jira tới trình duyệt. `displayName` không phải username nhưng là tên người; hiện cho chính chủ và admin là cách duy nhất trong phạm vi để phát hiện nhầm token (Phản biện 3). Không bao giờ trả `key` hay `name` (Câu hỏi 3).
9. **403 từ `myself` chưa rõ nghĩa với PAT** (có thể là quyền, CAPTCHA, chính sách). Mặc định: không lưu khi đang Lưu; không đánh dấu "cần nhập lại" khi đang Kiểm tra (Câu hỏi 6). **Cần kiểm chứng** mã Jira công ty trả cho PAT hết hạn/bị thu hồi (giả định: 401).

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Dữ liệu và trạng thái (domain Worklog, hàm thuần)
- **Jira PAT** (`JiraPat`, `parseJiraPat(raw)`): bỏ khoảng trắng đầu/cuối; 8–512 ký tự ASCII nhìn thấy (0x21–0x7E) → `{ ok: true, token }`, sai → `{ ok: false }` (`invalid_token`). Cùng luật với token AI (067) để không đoán định dạng PAT (Câu hỏi 15).
- **Dạng che** (`maskJiraPat`): `…` + 4 ký tự cuối khi token ≥ 16 ký tự, ngắn hơn thì chỉ `…`. Lưu rõ cột `token_hint` (như 067).
- **Định danh Jira** (`JiraIdentity` từ `whoAmI`): `{ key, name, displayName | null }`; `key`, `name` 1–255 ký tự, không ký tự điều khiển; `displayName` chuỗi ≤ 255 ký tự không ký tự điều khiển, sai/vắng → `null`.
- **Liên kết định danh Jira** (`JiraIdentityLink`): `{ userId, jiraKey, jiraName, displayName, linkedAt, refreshedAt }`. Tạo ở lần Lưu đầu thành công; **một `userId` ↔ một `jiraKey`** (cả hai chiều duy nhất); `jiraName`/`displayName` cập nhật khi `myself` thành công với cùng `key`; chỉ admin gỡ.
- **Quyết định khi Lưu** (`decideIdentityLink(existingLinkOfUser, linkOwnerOfKey, identity)`): chưa có liên kết + `key` chưa ai giữ → `create`; chưa có + `key` thuộc người khác → `linked_elsewhere`; có liên kết cùng `key` → `keep`; có liên kết khác `key` → `mismatch`.
- **Kết nối Jira** (`JiraConnection`, trạng thái tính khi đọc, `connectionStateOf`):
  - `not_connected`: không có PAT (có thể vẫn có liên kết).
  - `connected`: có PAT, mở được, địa chỉ lúc lưu = địa chỉ hiện tại, chưa bị đánh dấu.
  - `needs_reentry` kèm `reason` theo thứ tự ưu tiên: `url_changed` (địa chỉ lúc lưu khác địa chỉ hiện tại) → `secret_unreadable` (`open` thất bại: mất/khác/hỏng khoá chủ) → `jira_rejected` (Jira trả 401 khi dùng PAT) → `identity_changed` (`myself` bằng PAT đã lưu trả `key` khác liên kết).
  - Địa chỉ Jira chưa đặt: không tính kết nối (trang hiện trạng thái `unset` của 088).

### D-2. Port `JiraGateway.whoAmI` (ACL, thêm vào `shared/ports/jira-gateway.port.ts`)
```ts
type JiraPat = string & { readonly __brand: "JiraPat" };
type JiraIdentity = { readonly key: string; readonly name: string; readonly displayName: string | null };
type JiraWhoAmI =
  | { readonly kind: "ok"; readonly identity: JiraIdentity }
  | { readonly kind: "unauthorized" }                       // 401
  | { readonly kind: "forbidden" }                          // 403
  | { readonly kind: "redirect"; readonly status: number }  // 3xx, không đi theo
  | { readonly kind: "http"; readonly status: number }      // 4xx/5xx khác
  | { readonly kind: "not_jira" }                           // 2xx sai dạng / thân > 64 KiB
  | { readonly kind: "unreachable"; readonly reason: JiraUnreachableReason };
interface JiraGateway {
  checkServer(baseUrl: JiraBaseUrl, opts: JiraCallOptions): Promise<JiraServerProbe>; // 088, không đổi
  /** GET <baseUrl>/rest/api/2/myself, Authorization: Bearer <token>. Đúng một request; không redirect, không retry. */
  whoAmI(baseUrl: JiraBaseUrl, token: JiraPat, opts: JiraCallOptions): Promise<JiraWhoAmI>;
}
```
- Adapter `HttpJiraGateway.whoAmI`: như `checkServer` (timeout 10 giây, 64 KiB, `redirect: "manual"`, `credentials: "omit"`, không cookie, không retry) + header `Authorization: Bearer <token>` và `Accept: application/json`. 2xx + JSON có `key` và `name` đúng dạng → `ok`; thiếu/sai → `not_jira`. **Không** gọi `serverInfo` bằng PAT (Câu hỏi 12): `myself` thành công đã chứng minh PAT dùng được.
- Không ném cho ca dự kiến; kết quả, lỗi ném (nếu có, lỗi lập trình) và mọi chuỗi phát sinh **không chứa token**, URL, host, thân response hay `message` lỗi mạng.
- Fake `FakeJiraGateway`: bảng token → kịch bản `myself` (D-9); token không có trong bảng → `unauthorized`; đếm `myselfCalls` riêng (`calls` giữ nghĩa cũ: số lần `checkServer`); ghi địa chỉ + token của lần `whoAmI` cuối (chỉ unit đọc).
- **Cần kiểm chứng trên Jira công ty** (sau merge, bằng chính tính năng; chỉ ghi kết quả dạng mã/có-không vào Workflow log): (a) `myself` bằng PAT trả 200 có `key`, `name`, `displayName` (GZ11); (b) `key` không đổi khi đổi username (hỏi admin Jira, không thử); (c) PAT hết hạn/bị thu hồi trả 401 (không phải 403); (d) PAT sai có làm tăng đếm đăng nhập sai/CAPTCHA của tài khoản Jira không (nếu có: thêm cảnh báo trên form).

### D-3. Lưu trữ (migration `0020-worklog-jira-connection.sql`)
- `worklog_jira_link(user_id INTEGER PRIMARY KEY, jira_key TEXT NOT NULL UNIQUE, jira_name TEXT NOT NULL, display_name TEXT, linked_at TEXT NOT NULL, refreshed_at TEXT NOT NULL) STRICT` — không khoá ngoại sang `user_account` (context không đọc bảng của nhau, như 067).
- `worklog_jira_pat(user_id INTEGER PRIMARY KEY, sealed_token TEXT NOT NULL, token_hint TEXT NOT NULL, jira_base_url TEXT NOT NULL, rejected_reason TEXT CHECK (rejected_reason IN ('jira_rejected','identity_changed')), created_at TEXT NOT NULL, updated_at TEXT NOT NULL) STRICT`. Ràng buộc nghiệp vụ "có PAT thì có liên kết" giữ ở application (một transaction), không bằng FK.
- Niêm phong: `SecretCipher.seal(token, { kind: { namespace: "jira", field: "pat" }, subject: "user:<userId>" })` → AAD `bt-jira:v1:pat:user:<userId>`. Hoán đổi `sealed_token` giữa hai người → `open` thất bại (`needs_reentry`), không bao giờ mở ra token của người khác.
- Lưu liên kết + PAT trong **một transaction**; vi phạm `UNIQUE(jira_key)` khi hai người lưu cùng lúc → `identity_linked_elsewhere`.
- Thời gian ISO UTC từ `Clock`. Repository port `JiraConnectionRepository` (application của Worklog), adapter `SqliteJiraConnectionRepository`.

### D-4. Use case (application Worklog)
- `GetJiraConnection.read(userId)` → `JiraConnectionView` (D-6). Không gọi Jira.
- `SaveJiraToken.save(userId, rawToken, opts)`: (1) địa chỉ Jira chưa đặt → `jira_url_not_set`; (2) `parseJiraPat` sai → `invalid_token` (không gọi Jira); (3) `whoAmI(địa chỉ hiện tại, token)`; không phải `ok` → `jira_check_failed` kèm kết quả (không lưu gì, kể cả 401); (4) `decideIdentityLink` → `mismatch` / `linked_elsewhere` thì từ chối (PAT cũ, nếu có, giữ nguyên); (5) `seal` (khoá chủ không tạo/ghi được → `secret_store_unavailable`); (6) transaction: tạo/làm mới liên kết, ghi PAT (thay PAT cũ, gắn `jira_base_url` = địa chỉ hiện tại, xoá `rejected_reason`); (7) log. Không lưu khi Jira không kiểm được (Câu hỏi 4).
- `DeleteJiraToken.delete(userId)`: xoá PAT, **giữ liên kết** (idempotent).
- `CheckJiraConnection.check(userId, opts)`: chỉ khi `connected`; `not_connected` → `not_connected`, `needs_reentry` → `needs_reentry` (không gọi Jira). Gọi `whoAmI` bằng PAT đã lưu tới địa chỉ đã gắn: `ok` cùng `key` → `ok` (làm mới `jiraName`/`displayName`); `ok` khác `key` → đánh dấu `identity_changed`; `unauthorized` → đánh dấu `jira_rejected`; còn lại (forbidden, redirect, http, not_jira, unreachable) → trả kết quả, **không đổi trạng thái**. Kết quả không lưu (như 068).
- `JiraCredentials` (dịch vụ dùng chung trong context cho 090+, D-7).
- `ListJiraLinks.list()` (admin): mọi liên kết + tên tài khoản app (port `AppAccountNames`) + trạng thái PAT (`connected` / `needs_reentry` / `not_connected`), không `key`, không `name`, không dạng che.
- `RemoveJiraLink.remove(userId, by)` (admin): xoá liên kết **và PAT** của người đó trong một transaction (Câu hỏi 7); không có liên kết → `link_not_found`.
- Port mới `AppAccountNames.usernamesOf(userIds): ReadonlyMap<number, string>` (application Worklog), composition root cài bằng `ListAccounts` của Identity; id không còn tên → hiện `#<id>`.

### D-5. Gắn PAT với địa chỉ Jira (bổ sung ADR-0044)
- PAT chỉ được gửi tới `jira_base_url` đã gắn lúc lưu, và chỉ khi giá trị đó **bằng** địa chỉ hiện tại (so chuỗi đã chuẩn hoá). Admin đổi địa chỉ → mọi PAT thành `needs_reentry` `url_changed`; không tự gửi PAT tới địa chỉ mới; liên kết giữ nguyên (nếu địa chỉ mới là một Jira khác, admin gỡ liên kết).
- Trang Cài đặt Jira thêm một câu gợi ý tĩnh dưới ô địa chỉ (Câu hỏi 9): đổi địa chỉ thì mọi người phải nhập lại token. Không đổi API admin của 088.

### D-6. HTTP (`/api/worklog-assistant/*`, qua `createApiRouter`, `Cache-Control: no-store`, zod strict, JSON lỗi bắt bằng `.catch`)
| Method + path | Metadata | Vào | Ra |
|---|---|---|---|
| `GET /connection` | `read` | – | `200 JiraConnectionView` · `409 { error: "jira_url_not_set" }` |
| `PUT /connection` | `self` | `{ token: string }` | `200 JiraConnectionView` · `400 invalid_input` / `invalid_token` · `409 jira_url_not_set` / `identity_mismatch` / `identity_linked_elsewhere` · `422 { error: "jira_check_failed", check: JiraTokenCheckDto }` · `500 secret_store_unavailable` |
| `DELETE /connection` | `self` | `{}` | `200 JiraConnectionView` (idempotent); chưa đặt địa chỉ Jira: vẫn xoá PAT rồi trả `409 jira_url_not_set` (ghi nhận khi review) |
| `POST /connection/check` | `self` | `{}` | `200 { result: JiraTokenCheckDto, connection: JiraConnectionView }` · `409 jira_url_not_set` / `not_connected` / `needs_reentry` |
| `GET /admin/links` | `read`, `adminOnly` | – | `200 { links: JiraLinkRowDto[] }` |
| `DELETE /admin/links/:userId` | `write` | `{}` | `200 { links: JiraLinkRowDto[] }` · `400 invalid_input` · `404 { error: "link_not_found" }` |
```ts
type JiraConnectionView = {
  state: "not_connected" | "connected" | "needs_reentry";
  reason?: "url_changed" | "secret_unreadable" | "jira_rejected" | "identity_changed"; // chỉ khi needs_reentry
  masked?: string;        // khi có PAT (connected | needs_reentry)
  updatedAt?: string;     // lần lưu PAT gần nhất
  link: { displayName: string | null; linkedAt: string } | null; // liên kết của chính mình; không key, không name
};
type JiraTokenCheckDto =
  | { kind: "ok" } | { kind: "unauthorized" } | { kind: "forbidden" } | { kind: "identity_changed" }
  | { kind: "redirect" } | { kind: "http"; status: number } | { kind: "not_jira" }
  | { kind: "unreachable"; reason: "timeout" | "dns" | "refused" | "tls" | "network" };
type JiraLinkRowDto = { userId: number; username: string; displayName: string | null; linkedAt: string; token: "connected" | "needs_reentry" | "not_connected" };
```
- Không route nào nhận `userId`, tên/khoá Jira hay địa chỉ Jira từ thân request của người dùng thường (trường thừa → `400 invalid_input`): người dùng chỉ thao tác trên kết nối của chính mình (`currentUserId`). Route admin nhận `userId` ở path.
- Không response, lỗi hay trang nào chứa token, `key`, `name` Jira, địa chỉ/host Jira. `GET /setup`, `GET|PUT /admin/jira`, `POST /admin/jira/check` của 088 giữ nguyên dạng.

### D-7. `JiraCredentials` (cho 090 đọc worklog, 096 kiểm lại trước mỗi lô)
- `forUser(userId)` → `{ ok: true, baseUrl, token: JiraPat, link: { jiraKey, jiraName } }` | `{ ok: false, reason: "jira_url_not_set" | "not_connected" | "needs_reentry" }`. Chỉ trả `ok` khi trạng thái `connected` (D-1). Không gọi Jira, không log, không cache (thay/xoá PAT có hiệu lực ngay).
- `reportUnauthorized(userId)` → đánh dấu `jira_rejected` (+ dòng log một lần khi chuyển trạng thái). `reportIdentity(userId, identity)` → `key` khác liên kết thì đánh dấu `identity_changed`, cùng thì làm mới tên.
- **Invariant cho mọi story sau:** mọi lời gọi Jira bằng PAT lấy PAT qua `forUser` (không đọc repository trực tiếp) và báo 401 qua `reportUnauthorized`; PAT đã bị đánh dấu không được gửi lại tới Jira cho tới lần Lưu kế tiếp.

### D-8. Log `[jira]` (thêm vào `jira-line.ts`, bảng trong `docs/operations/README.md`)
- `[jira] PAT_SAVED by=<userId> link=created|kept`
- `[jira] PAT_SAVE_REFUSED by=<userId> reason=<invalid_token|jira_url_not_set|identity_mismatch|identity_linked_elsewhere|secret_store_unavailable|unauthorized|forbidden|redirect|http|not_jira|unreachable>[ status=<n>][ cause=<timeout|dns|refused|tls|network>]`
- `[jira] PAT_DELETED by=<userId>` (chỉ khi có PAT)
- `[jira] PAT_CHECK by=<userId> result=<kind>[ status=<n>][ cause=<r>]`
- `[jira] PAT_NEEDS_REENTRY user=<userId> cause=jira_rejected|identity_changed` (một dòng khi chuyển trạng thái; `url_changed`, `secret_unreadable` tính khi đọc, không log)
- `[jira] LINK_REMOVED user=<userId> by=<adminId> pat=deleted|none`
- Không bao giờ có token, dạng che, `key`, `name`, `displayName`, địa chỉ/host Jira, thân response.

### D-9. Fake + hợp đồng harness e2e
Mở rộng `worklogAssistantHarness` (cùng file `tools/worklog-assistant/test-harness/routes.ts`); hai route 088 giữ nguyên hành vi.

| Endpoint | Hợp đồng |
|---|---|
| `POST /__test__/worklog-assistant/jira/myself` | Đặt phản hồi `myself` **cho một token** (thay phản hồi cũ của token đó). Body strict, một trong: `{ token, user: { key, name, displayName? } }` → `ok` (token thuộc người Jira này) · `{ token, status: 400–599 }` → 401 `unauthorized`, 403 `forbidden`, còn lại `http` · `{ token, redirect: 300–399 }` → `redirect` · `{ token, notJira: true }` → `not_jira` · `{ token, unreachable: "timeout" \| "dns" \| "refused" \| "tls" \| "network" }`. `token` 1–512 ký tự; `key`, `name` 1–255; `displayName` ≤ 255. Đúng → `200 { ok: true }`; sai → `400 { error: "invalid_body" }`, bảng giữ nguyên. Token chưa có trong bảng → `unauthorized`. Không xoá bộ đếm, không phát tín hiệu đẩy. `Harness.setJiraMyself(script)` |
| `GET /__test__/worklog-assistant/jira` | Thêm trường: `200 { calls, myselfCalls }`; `calls` giữ nghĩa 088 (số lần `checkServer`), `myselfCalls` = số lần `whoAmI` từ `/reset` (mọi token). Không trả token hay URL. `Harness.jiraMyselfCalls()` |
| `POST /__test__/ai-secrets/master-key` | Dùng lại (087): `{ state: "lost" \| "corrupt" }` làm mọi PAT đã lưu thành `needs_reentry` `secret_unreadable`; liên kết giữ |
| `POST /__test__/reset` | Thêm: bảng token của fake rỗng, `myselfCalls = 0`; bảng `worklog_jira_link`, `worklog_jira_pat` xoá qua `clearAllTables` |

Token trong e2e là chuỗi giả (vd `e2e-pat-mai-0123456789abcdefWXYZ`), không bao giờ là PAT thật. Địa chỉ fake nhận được chỉ unit đọc.

### D-10. Yêu cầu cho designer (không phải thiết kế)
- **Chỗ:** khối mới "Kết nối Jira của bạn" trên trang tool `/worklog-assistant` ở trạng thái `ready` của 088 (địa chỉ đã đặt), dưới lời dẫn; Notice `worklog-jira-ready` đổi thân (bỏ "sẽ có trong bản cập nhật tới", Câu hỏi 1) hoặc designer gộp Notice vào khối, miễn giữ testid `worklog-jira-ready` + `data-role` và tiêu đề "Đã có địa chỉ Jira". Admin cũng có khối này cho chính mình. Không thêm mục sidebar (giữ 049 AC-2).
- **Trạng thái khối:** chưa kết nối (form) · đã kết nối (dạng che `…WXYZ`, "Tài khoản Jira: <displayName>" hoặc câu không tên khi `null`, thời điểm lưu, nút Thay token, Kiểm tra kết nối, Xoá token) · cần nhập lại (Notice cảnh báo ở đầu khối, câu theo `reason`: Jira từ chối token (hết hạn/thu hồi) / dữ liệu mã hoá của app bị mất / địa chỉ Jira đã đổi / token thuộc tài khoản Jira khác; vẫn hiện tên Jira đã liên kết; form nhập lại; không có nút Kiểm tra) · chưa kết nối nhưng còn liên kết (sau Xoá token: hiện tên Jira đã liên kết, nói rõ chỉ nhận token của tài khoản đó) · đang tải · lỗi tải khối · đang lưu · đang kiểm tra ("Tối đa 10 giây.") · 720px · dark.
- **Ô token:** `type="password"`, `autocomplete="off"`, `spellcheck="false"`, không bao giờ điền sẵn, xoá sau khi lưu thành công; nút Lưu vô hiệu khi ô trống sau trim; nút có chữ rõ là sẽ kiểm với Jira (vd "Kiểm tra và lưu"). Không nút "hiện token".
- **Câu bắt buộc, nguyên văn:** "Token được mã hoá khi lưu. Admin server cam kết không truy cập token của bạn." Không viết câu hàm ý admin không thể đọc.
- **Khuyến nghị hạn ngắn:** một câu khuyến nghị tạo PAT có hạn ngắn + cách tạo trên Jira bằng chữ (Profile → Personal Access Tokens → Create token; **cần kiểm chứng** tên mục trên Jira công ty), không link tới Jira (member không thấy địa chỉ Jira, Câu hỏi 10).
- **Câu liên kết:** lần lưu đầu gắn tài khoản app với tài khoản Jira của token; sau đó chỉ nhận token của đúng tài khoản Jira đó; muốn đổi thì nhờ admin gỡ liên kết.
- **Lỗi khi Lưu** (hiện gần ô, `role="alert"`, theo mã): `invalid_token`, `identity_mismatch` ("Token này thuộc tài khoản Jira khác với tài khoản đã liên kết"), `identity_linked_elsewhere` ("Tài khoản Jira này đã liên kết với một tài khoản app khác. Nhờ admin kiểm tra." — không nói là ai), `jira_check_failed` theo `check.kind` (401: token sai/hết hạn/bị thu hồi; 403; redirect/http/not_jira/unreachable dùng lại câu 088 phù hợp, bỏ phần gợi ý chỉ admin làm được, thay bằng "báo admin"), `secret_store_unavailable`, lỗi app không phản hồi. Mọi trường hợp nói rõ "chưa lưu token".
- **Kết quả Kiểm tra:** ok (dòng "Kiểm tra lúc HH:mm."), lỗi tạm thời không đổi trạng thái (nói rõ token vẫn giữ), 401/`identity_changed` chuyển khối sang cần nhập lại.
- **Xoá token:** hộp xác nhận (`Dialog`), nói rõ liên kết vẫn giữ.
- **Admin, `/worklog-assistant/admin`:** khối mới "Liên kết Jira của thành viên" dưới khối "Địa chỉ Jira": bảng (tài khoản app, tên Jira, liên kết từ, trạng thái token: Đã kết nối / Cần nhập lại / Chưa có token), trống ("Chưa ai kết nối Jira."), đang tải, lỗi tải; nút "Gỡ liên kết" mỗi hàng + hộp xác nhận nói rõ sẽ xoá luôn token đã lưu của người đó và họ phải kết nối lại. Thêm câu gợi ý tĩnh dưới ô địa chỉ (D-5).
- **`data-testid` đề xuất** (chốt ở design): `worklog-jira-connection` (`data-state`, `data-reason`), `worklog-jira-token-input`, `worklog-jira-token-save`, `worklog-jira-token-error` (`data-error`, `data-kind`), `worklog-jira-token-masked`, `worklog-jira-linked-name`, `worklog-jira-token-updated`, `worklog-jira-token-check`, `worklog-jira-token-check-result` (`data-kind`, `data-status`, `data-reason`), `worklog-jira-token-delete`, `worklog-jira-token-delete-dialog`, `worklog-jira-token-delete-confirm`, `worklog-jira-token-reentry`, `worklog-jira-token-commitment`, `worklog-jira-links` (`data-state`), `worklog-jira-link-row` (`data-user-id`), `worklog-jira-link-token` (`data-state`), `worklog-jira-link-remove`, `worklog-jira-link-remove-dialog`, `worklog-jira-link-remove-confirm`, `worklog-jira-url-change-hint`.

## Acceptance criteria
Quy ước: "admin" = phiên admin mặc định của harness; "mai", "an" = member tạo qua harness identity, được cấp Worklog Assistant (không translator) trừ khi ghi rõ. `URL_A` = `https://jira.example.test`, `URL_B` = `https://jira-b.example.test/jira` (host `jira.example.test`, `jira-b.example.test`). Token giả: `T_MAI` = `e2e-pat-mai-0123456789abcdefWXYZ`, `T_MAI2` = `e2e-pat-mai2-0123456789abcdefMNOP`, `T_AN` = `e2e-pat-an-0123456789abcdefQRST`. Người Jira giả: `J_MAI` = `{ key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" }`, `J_AN` = `{ key: "JIRAUSER10102", name: "an.jira-zq", displayName: "An Tran (Jira)" }`. "Không chứa bí mật" = không chứa chuỗi token nào ở trên, chuỗi `0123456789abcdef`, `JIRAUSER1010`, `mai.jira-zq`, `an.jira-zq`, hai host. Trừ khi ghi khác: admin đã đặt `URL_A`; harness đặt `T_MAI` → `J_MAI`, `T_MAI2` → `J_MAI`, `T_AN` → `J_AN`. Testid chốt ở mục UI (GATE 2).

```gherkin
Scenario: AC-1 Người dùng chưa kết nối thấy form kết nối Jira
  Given mai chưa lưu token
  When mai mở /worklog-assistant
  Then trang ở trạng thái đã đặt địa chỉ (worklog-home data-state="ready") và khối kết nối ở trạng thái chưa kết nối
  And ô token là type="password", autocomplete="off", trống
  And khối có nguyên văn "Token được mã hoá khi lưu. Admin server cam kết không truy cập token của bạn.", câu khuyến nghị token hạn ngắn và câu về liên kết định danh
  And Notice worklog-jira-ready vẫn có tiêu đề "Đã có địa chỉ Jira" và không còn câu "Bước này sẽ có trong bản cập nhật tới."
  And nút lưu vô hiệu khi ô trống hoặc chỉ có khoảng trắng
  And myselfCalls = 0 (mở trang không gọi Jira)

Scenario: AC-2 Kết nối lần đầu tạo liên kết định danh
  When mai dán T_MAI và lưu
  Then khối ở trạng thái đã kết nối, hiện dạng che "…WXYZ" và tên Jira "Mai Nguyen (Jira)"
  And ô token trống lại; myselfCalls = 1
  And GET /api/worklog-assistant/connection của mai trả { state: "connected", masked: "…WXYZ", link: { displayName: "Mai Nguyen (Jira)", … } } và không chứa bí mật
  When mai tải lại trang
  Then vẫn đã kết nối và myselfCalls vẫn = 1

Scenario: AC-3 Jira không xác nhận token thì không lưu gì
  When mai lưu một token không có trong bảng của fake (Jira trả 401)
  Then khối hiện lỗi "Jira từ chối token" kèm ý "chưa lưu token", vẫn chưa kết nối, không có liên kết
  And PUT trả 422 { error: "jira_check_failed", check: { kind: "unauthorized" } }
  When harness đặt T_MAI trả 403, rồi trả unreachable "timeout", rồi trả 503, và mai lưu T_MAI mỗi lần
  Then mỗi lần khối hiện câu riêng (forbidden, unreachable timeout, http 503), vẫn chưa kết nối, không có liên kết
  And mỗi lần lưu gọi myself đúng một lần

Scenario: AC-4 Token sai dạng bị chặn trước khi gọi Jira
  When mai lưu "abc def ghi" (có khoảng trắng ở giữa) rồi "1234567" (7 ký tự)
  Then khối hiện lỗi token không hợp lệ, PUT trả 400 { error: "invalid_token" }, myselfCalls = 0

Scenario: AC-5 Thay token cùng tài khoản Jira
  Given mai đã kết nối bằng T_MAI
  When mai thay bằng T_MAI2 và lưu
  Then đã kết nối với dạng che "…MNOP", tên Jira giữ "Mai Nguyen (Jira)", thời điểm liên kết không đổi

Scenario: AC-6 Token của người Jira khác bị từ chối khi đã liên kết
  Given mai đã kết nối bằng T_MAI
  When mai lưu T_AN
  Then khối hiện lỗi token thuộc tài khoản Jira khác, PUT trả 409 { error: "identity_mismatch" }
  And mai vẫn đã kết nối với dạng che "…WXYZ" và tên "Mai Nguyen (Jira)"

Scenario: AC-7 Một tài khoản Jira chỉ gắn một tài khoản app
  Given mai đã kết nối bằng T_MAI
  When an lưu T_MAI
  Then khối của an hiện lỗi "đã liên kết với một tài khoản app khác" (không nêu tên mai), PUT trả 409 { error: "identity_linked_elsewhere" }
  And an vẫn chưa kết nối và không có liên kết; trang và response của an không chứa "Mai Nguyen (Jira)" hay bí mật

Scenario: AC-8 Xoá token giữ liên kết
  Given mai đã kết nối bằng T_MAI
  When mai bấm Xoá token và xác nhận
  Then khối ở trạng thái chưa kết nối nhưng vẫn hiện tên Jira đã liên kết "Mai Nguyen (Jira)"
  When mai lưu T_AN
  Then bị từ chối identity_mismatch
  When mai lưu T_MAI
  Then đã kết nối lại; liên kết giữ thời điểm cũ
  And bấm Huỷ trong hộp xác nhận thì không xoá gì

Scenario: AC-9 Kiểm tra kết nối thành công
  Given mai đã kết nối bằng T_MAI
  When mai bấm Kiểm tra kết nối
  Then hiện kết quả thành công kèm "Kiểm tra lúc HH:mm."; myselfCalls tăng đúng 1

Scenario: AC-10 Token hết hạn hoặc bị thu hồi (401) chuyển sang cần nhập lại, không gọi lại Jira
  Given mai đã kết nối bằng T_MAI
  And harness đặt T_MAI trả status 401
  When mai bấm Kiểm tra kết nối
  Then khối chuyển sang cần nhập lại với lý do Jira từ chối token (data-reason="jira_rejected"), vẫn hiện tên Jira đã liên kết, không còn nút Kiểm tra
  And myselfCalls tăng đúng 1
  When mai tải lại trang và gọi POST /api/worklog-assistant/connection/check
  Then trạng thái vẫn cần nhập lại, API trả 409 { error: "needs_reentry" } và myselfCalls không tăng
  When mai lưu T_MAI2
  Then đã kết nối với dạng che "…MNOP"

Scenario: AC-11 Lỗi tạm thời khi kiểm tra không đổi trạng thái
  Given mai đã kết nối bằng T_MAI
  When harness đặt T_MAI lần lượt trả unreachable "timeout", status 503, status 403 và mai bấm Kiểm tra mỗi lần
  Then mỗi lần hiện kết quả lỗi tương ứng (role="alert") và câu token vẫn được giữ; khối vẫn đã kết nối

Scenario: AC-12 Mất khoá chủ chuyển sang cần nhập lại, liên kết giữ
  Given mai đã kết nối bằng T_MAI
  When harness làm mất khoá chủ (POST /__test__/ai-secrets/master-key { state: "lost" }) và mai tải lại trang
  Then khối cần nhập lại với lý do dữ liệu mã hoá bị mất (data-reason="secret_unreadable"), vẫn hiện dạng che "…WXYZ" và tên Jira
  And POST …/connection/check trả 409 needs_reentry, myselfCalls không tăng
  When mai lưu T_AN
  Then bị từ chối identity_mismatch
  When mai lưu T_MAI
  Then đã kết nối

Scenario: AC-13 Đổi địa chỉ Jira chuyển token sang cần nhập lại, không gửi token tới địa chỉ mới
  Given mai đã kết nối bằng T_MAI
  When admin lưu địa chỉ URL_B và mai tải lại trang
  Then khối của mai cần nhập lại với lý do địa chỉ Jira đã đổi (data-reason="url_changed")
  And POST …/connection/check trả 409 needs_reentry và myselfCalls không tăng
  When mai lưu T_MAI
  Then đã kết nối (lần gọi myself đi tới URL_B: khoá ở unit)
  And trang Cài đặt Jira của admin có câu gợi ý đổi địa chỉ thì mọi người phải nhập lại token

Scenario: AC-14 Chưa đặt địa chỉ Jira thì không kết nối được
  Given admin chưa đặt địa chỉ Jira
  When mai mở /worklog-assistant
  Then trang ở trạng thái chưa đặt của 088, không có khối kết nối, không có ô token
  And PUT /api/worklog-assistant/connection { token: T_MAI } và GET …/connection trả 409 { error: "jira_url_not_set" }; myselfCalls = 0

Scenario: AC-15 Admin xem và gỡ liên kết
  Given mai đã kết nối bằng T_MAI; an chưa từng lưu token
  When admin mở /worklog-assistant/admin
  Then khối "Liên kết Jira của thành viên" có đúng một hàng: tài khoản "mai", tên Jira "Mai Nguyen (Jira)", trạng thái token "Đã kết nối"
  And GET /api/worklog-assistant/admin/links không chứa bí mật
  When admin bấm Gỡ liên kết ở hàng của mai và xác nhận
  Then khối trống ("Chưa ai kết nối Jira.")
  And mai tải lại trang thì chưa kết nối và không còn tên Jira đã liên kết
  When an lưu T_MAI
  Then an đã kết nối với tên "Mai Nguyen (Jira)"
  And bấm Huỷ trong hộp xác nhận thì không gỡ gì

Scenario: AC-16 Quyền và không chỉ định được người khác
  Given member "khach" chỉ được cấp translator
  Then GET/PUT/DELETE /api/worklog-assistant/connection và POST …/connection/check của khach trả 403 forbidden
  And GET /api/worklog-assistant/admin/links và DELETE …/admin/links/<id> của mai trả 403 forbidden
  And PUT …/connection của mai với thân { token: T_MAI, userId: <id của an> } hoặc { token: T_MAI, jiraKey: "x" } trả 400 { error: "invalid_input" }
  And myselfCalls = 0

Scenario: AC-17 Token và định danh Jira không tới trình duyệt
  When chạy luồng AC-2, AC-6, AC-10, AC-15 (mai và admin)
  Then mọi response JSON của /api/worklog-assistant/* và HTML của các trang đã mở không chứa bí mật
  And sau khi lưu thành công, giá trị ô token là ""
```

```gherkin
Scenario: AC-18 Domain kết nối Jira
  Then parseJiraPat nhận 8–512 ký tự 0x21–0x7E sau trim, từ chối rỗng, khoảng trắng giữa, ký tự điều khiển, ngoài ASCII, 7 và 513 ký tự
  And maskJiraPat cho "…" + 4 ký tự cuối khi ≥ 16 ký tự, "…" khi ngắn hơn
  And decideIdentityLink cho create / keep / mismatch / linked_elsewhere đúng bốn ca
  And connectionStateOf ra not_connected / connected / needs_reentry với thứ tự lý do url_changed → secret_unreadable → jira_rejected → identity_changed
  And JiraIdentity từ chối key/name rỗng, > 255 ký tự, có ký tự điều khiển; displayName sai → null

Scenario: AC-19 Adapter whoAmI gửi PAT đúng một nơi, không đi theo chuyển hướng
  Given HttpJiraGateway trỏ vào server node:http cục bộ
  When whoAmI("http://127.0.0.1:<port>/jira", token)
  Then server nhận đúng một GET /jira/rest/api/2/myself có "Authorization: Bearer <token>", "Accept: application/json", không Cookie
  And 302 tới origin khác → { kind: "redirect" }, origin kia không nhận request nào (không có Authorization nào rời origin)
  And 401 → unauthorized, 403 → forbidden, 500 → http 500, thân > 64 KiB / không JSON / thiếu key hoặc name → not_jira, quá timeout → unreachable timeout, cổng đóng → refused
  And cùng bộ contract chạy xanh cho FakeJiraGateway và HttpJiraGateway
  And không kết quả, lỗi ném hay chuỗi nào sinh ra chứa token, URL hay host

Scenario: AC-20 Lưu trữ niêm phong và một-một
  Then sau khi lưu, không cột nào của worklog_jira_pat/worklog_jira_link và không byte nào của file DB chứa token rõ
  And sealed_token mở được với ngữ cảnh { jira, pat, user:<id> } (AAD bt-jira:v1:pat:user:<id>) và không mở được với user:<id khác> hay namespace ai
  And hai lần lưu cùng jira_key cho hai userId (kể cả đồng thời) → đúng một thành công, lần kia identity_linked_elsewhere, không để lại PAT
  And migration 0020 chạy trên DB có dữ liệu 0019 không đổi dữ liệu cũ

Scenario: AC-21 Use case và JiraCredentials
  Then SaveJiraToken không lưu khi whoAmI khác ok, khi mismatch/linked_elsewhere (PAT cũ giữ nguyên byte), khi seal lỗi (secret_store_unavailable)
  And SaveJiraToken gửi whoAmI tới địa chỉ hiện tại và ghi jira_base_url = địa chỉ đó
  And CheckJiraConnection không gọi gateway khi not_connected/needs_reentry; 401 → jira_rejected; key khác → identity_changed; lỗi khác không đổi trạng thái
  And JiraCredentials.forUser chỉ trả ok khi connected; reportUnauthorized làm forUser trả needs_reentry tới lần lưu kế tiếp
  And RemoveJiraLink xoá liên kết và PAT trong một transaction; DeleteJiraToken giữ liên kết
  And ListJiraLinks không chứa key, name hay dạng che

Scenario: AC-22 Log không lộ bí mật
  When chạy các use case ở mọi nhánh (lưu thành công/từ chối, xoá, kiểm tra, chuyển cần nhập lại, gỡ liên kết)
  Then các dòng là đúng dạng D-8
  And không dòng nào chứa token, dạng che, key, name, displayName, địa chỉ hay host Jira

Scenario: AC-23 Đăng ký route và luật kiến trúc
  Then bảng route trong api-route.test.ts có thêm đúng sáu route của D-6 với metadata đúng
  And tools/worklog-assistant không import contexts/ai-secrets, contexts/identity-access hay shared/infrastructure/secrets; chỉ nhận SecretCipher và AppAccountNames qua constructor; JiraConnectionRepository chỉ cài ở infrastructure của Worklog
  And mọi lời gọi whoAmI bằng PAT đã lưu trong application đi qua JiraCredentials

Scenario: AC-24 Harness
  Then POST /__test__/worklog-assistant/jira/myself nhận đủ năm dạng thân, từ chối thân sai (400 invalid_body, bảng giữ nguyên)
  And GET /__test__/worklog-assistant/jira trả { calls, myselfCalls } với calls chỉ đếm checkServer
  And POST /__test__/reset làm bảng token rỗng, myselfCalls = 0, xoá hai bảng mới
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-17 | e2e | `e2e/specs/089-jira-pat-identity-link.spec.ts` |
| AC-1 (câu Notice) | e2e đã khoá, re-lock | `e2e/specs/088-worklog-tool-shell.spec.ts` (chỉ đổi hằng `READY_BODY`, Câu hỏi 1) |
| AC-18 | unit | `apps/app/src/tools/worklog-assistant/contexts/worklog/domain/*.test.ts` |
| AC-19 | unit/integration | `…/shared/ports/testing/jira-gateway.contract.ts`, `…/infrastructure/jira-http/http-jira-gateway.test.ts`, `…/test-harness/fake-jira-gateway.test.ts` |
| AC-20 | unit | `…/infrastructure/sqlite-jira-connection-repository.test.ts` (kernel `AesGcmSecretCipher` + `InMemoryMasterKeyStore`) |
| AC-21 | unit | `…/contexts/worklog/application/*.test.ts` |
| AC-22 | unit | `…/contexts/worklog/application/jira-line.test.ts` + test use case |
| AC-23 | unit | `apps/app/src/server/api-route.test.ts`, `apps/app/src/architecture.test.ts` (mở rộng L17), `…/http/worklog-assistant-api.test.ts` |
| AC-24 | unit + e2e | `…/test-harness/routes.test.ts`; e2e qua fixture |
| AC-2, AC-10, AC-13 (logic) | unit | `apps/app/web/src/tools/worklog-assistant/features/jira-connection/*-logic.test.ts` (trạng thái hiển thị, câu lỗi theo mã) |
| 088, 049, 030 | e2e đã khoá | phải xanh (088 sau re-lock) |

## Tác động domain
- **Thuật ngữ mới** (đã thêm vào `docs/domain/ubiquitous-language.md`): Jira PAT (`JiraPat`, `parseJiraPat`, `maskJiraPat`), Định danh Jira (`JiraIdentity`, `whoAmI`), Liên kết định danh Jira (`JiraIdentityLink`, `jiraKey`), Kết nối Jira (`JiraConnection`, trạng thái + lý do cần nhập lại), Gỡ liên kết (`RemoveJiraLink`), `JiraCredentials`. Dòng "Ngữ cảnh niêm phong": chốt `jira` / `pat` / `user:<id>`. Dòng "Cổng Jira": thêm `whoAmI`.
- **Aggregate / invariant:** `JiraConnection` theo người (PAT + liên kết). Invariant: một `userId` ↔ một `jiraKey`; có PAT ⇒ có liên kết và PAT đã được `myself` xác nhận cùng `key`; PAT chỉ gửi tới địa chỉ đã gắn lúc lưu và bằng địa chỉ hiện tại; PAT bị Jira trả 401 không được gửi lại tới khi nhập lại; xoá PAT giữ liên kết; gỡ liên kết xoá PAT; mất khoá chủ không xoá liên kết; token, `key`, `name`, địa chỉ Jira không ra trình duyệt. Không domain event (không context khác cần biết ở 089).
- **Port:** `JiraGateway.whoAmI` (thêm); `JiraConnectionRepository`, `AppAccountNames` (mới, application Worklog); dùng `SecretCipher` (kernel 087), `SettingStore`, `Clock`.
- **Migration:** `0020-worklog-jira-connection.sql` (hai bảng).
- **ADR:** **sửa ADR-0044** (thêm mục "Bổ sung 089", trạng thái phần đó Proposed): `myself` Bearer PAT trong bảng endpoint, bỏ dự kiến `serverInfo` có PAT, gắn PAT với địa chỉ, 401 → cần nhập lại không retry, liên kết một-một theo `key`, `JiraCredentials` là lối duy nhất lấy PAT. **ADR-0043**: chốt dòng `jira` / `pat` / `user:<id>` trong bảng không gian tên.
- `docs/domain/bounded-contexts/worklog.md`: thêm mục Model/Invariant (089). `docs/domain/context-map.md`: cập nhật dòng Worklog.

## UI (nếu có)
_(GATE 2 duyệt 2026-12-11 bởi orchestrator theo uỷ quyền campaign worklog-usable; nhận cả 7 chỗ làm rõ và 9 phần thêm ngoài AC. Tên menu PAT trong khối "Cách tạo token trên Jira" cần kiểm trên Jira công ty, câu hỏi 16.)_

- **Canvas:** https://claude.ai/artifact/JuqJ9X6L64PDjZgxKpTCyE (design system "GH Issue Translator"; artboard `<url>#artboard-<tên>`). Canvas 088 giữ nguyên, không sửa.
- **Artboard (21):** Main (UI-1 mai · chưa kết nối (form)); HomeConnected (UI-1 mai · đã kết nối · Kiểm tra thành công); HomeJustSaved (UI-1 vừa lưu lần đầu · ô trống · Đã kết nối Jira.); HomeAdminConnected (UI-1 admin · đã kết nối · tên Jira null); HomeReentry (UI-1 cần nhập lại · Jira từ chối (401)); ReentryReasons (UI-1 Notice cần nhập lại · 4 lý do); HomeLinkedNoToken (UI-1 chưa kết nối nhưng còn liên kết (sau Xoá token)); HomeReentryUrl (UI-1 cần nhập lại · địa chỉ Jira đã đổi · lỗi identity_mismatch); HomeSaving (UI-1 đang lưu (gọi Jira, tối đa 10 giây)); HomeChecking (UI-1 đang kiểm tra kết nối); BlockLoadStates (UI-1 khối đang tải / lỗi tải); DeleteDialog (UI-1 Xoá token · hộp xác nhận); SaveErrors (UI-1 câu lỗi khi Lưu (17)); CheckResults (UI-1 kết quả Kiểm tra (401 và identity_changed → cần nhập lại)); AdminLinks (UI-2 Cài đặt Jira · câu đổi địa chỉ · Liên kết Jira của thành viên); AdminLinksStates (UI-2 khối Liên kết · trống / đang tải / lỗi tải); RemoveDialog (UI-2 Gỡ liên kết · hộp xác nhận); Narrow720 (UI-3 cửa sổ 720px · mai · đã kết nối); Narrow720Admin (UI-3 cửa sổ 720px · admin · Liên kết); HomeDark (UI-3 theme tối · cần nhập lại (mất khoá chủ)); AdminLinksDark (UI-3 theme tối · Liên kết · đã kết nối).

### Bố cục
- **Trang tool `/worklog-assistant` (UI-1), chỉ ở `data-state="ready"`:** giữ nguyên lời dẫn và Notice `worklog-jira-ready` (variant `success`, `data-role`, tiêu đề "Đã có địa chỉ Jira", link "Mở Cài đặt Jira" cho admin), chỉ đổi thân (READY_BODY mới). Ngay dưới Notice là khối mới `section.block` "Kết nối Jira của bạn" (`aria-labelledby` trỏ h2), dáng thẻ viền như khối 068/088 (`border` 1px `--border`, `--radius-lg`, padding `--space-4`, `gap` `--space-3`). Trạng thái `unset`/`loading`/`error` của trang (088) không có khối, không có ô token (AC-14). Admin thấy khối này cho chính mình, giống member. Không thêm mục sidebar (049 AC-2 giữ).
- **Khối, thứ tự từ trên xuống:**
  1. Hàng đầu `.head`: h2 `t-title-section` + StatusBadge trạng thái (`neutral` "Chưa kết nối" / `ok` "Đã kết nối" / `warning` "Cần nhập lại"); nút secondary "Xoá token" đẩy về phải (`margin-left: auto`, như "Xoá key" của 068), chỉ khi có token (đã kết nối, cần nhập lại).
  2. Cần nhập lại: Notice `warning` `role="note"` nêu lý do (bảng dưới), ngay dưới hàng đầu.
  3. Chưa kết nối và chưa từng liên kết: câu mô tả `t-meta` muted.
  4. Có liên kết (đã kết nối, cần nhập lại, chưa kết nối nhưng còn liên kết): `dl.facts` `t-body` hai cột (dt `t-meta` muted): "Tài khoản Jira" (displayName; `null` thì câu muted thay tên), "Token" (dạng che, `--font-mono`; cần nhập lại thì thêm "· không dùng được nữa" màu `--status-warning`), "Lưu lúc" (lần lưu PAT gần nhất, `formatTime`), "Liên kết từ" (`formatTime(linkedAt)`). Không có PAT thì không có hai dòng Token và Lưu lúc.
  5. Câu liên kết `t-meta` muted (hai biến thể: chưa liên kết / đã liên kết).
  6. Đã kết nối: hàng nút "Kiểm tra kết nối" (secondary) + câu mô tả Kiểm tra `t-meta` muted; Notice kết quả ngay dưới.
  7. Chưa kết nối / cần nhập lại: hướng dẫn tạo token (`worklog-jira-token-guide`): câu khuyến nghị hạn ngắn `t-meta` muted + `details` (mở sẵn chỉ khi chưa từng liên kết), `summary` `t-ui` màu `--ai`, `ol` `t-meta` bốn bước. Chưa từng liên kết: hướng dẫn đứng trước câu liên kết; chưa kết nối nhưng còn liên kết: sau câu liên kết, trước form; cần nhập lại: sau form.
  8. Form token (rộng tối đa 560px, `gap` `--space-4`), có ở mọi trạng thái đã tải; đã kết nối thì có tiêu đề nhỏ h3 `t-label` "Thay token" (form thay token luôn hiện, không có nút "Thay token" riêng). Trong `.field`: label `t-label` (theo chế độ), ô token, hint `t-meta` muted, câu cam kết `t-meta` muted, câu lỗi `t-meta` `--status-failed` `role="alert"`. Hàng nút: primary "Kiểm tra và lưu" / "Kiểm tra và thay token"; đang chạy "Đang kiểm tra với Jira…" + `t-meta` "Tối đa 10 giây.". Sau hàng nút một vùng `role="status"` chứa dòng "đã lưu" màu `--status-ok`.
- **Ô token:** `input type="password" autocomplete="off" spellcheck="false"`, `--font-mono`, cao 36px, không điền sẵn, không placeholder, không nút hiện token. `aria-describedby` = hint + câu cam kết (+ câu lỗi khi có); `aria-invalid="true"` chỉ với `invalid_token`. Nút lưu vô hiệu khi ô trống sau trim, khi đang lưu và khi đang kiểm tra. Lưu thành công: ô về `""`, câu lỗi xoá, hiện dòng "đã lưu". Lưu thất bại: ô giữ giá trị để sửa (như 068), câu lỗi giữ tới lần Lưu kế tiếp.
- **Đang lưu / đang kiểm tra:** nút đang chạy `aria-busy="true"` + chữ đang chạy + "Tối đa 10 giây."; các nút khác của khối (Lưu, Kiểm tra, Xoá token) vô hiệu tới khi xong.
- **Kiểm tra kết nối:** chỉ khi đã kết nối. `ok` → Notice `success` `role="status"`; `forbidden` / `redirect` / `http` / `not_jira` / `unreachable` / app không phản hồi → Notice `error` `role="alert"`, khối giữ "Đã kết nối". Mọi kết quả có tiêu đề chữ + dòng cuối "Kiểm tra lúc HH:mm."; kết quả lỗi thêm "Token đã lưu vẫn giữ nguyên." trước dòng giờ. `unauthorized` và `identity_changed`: không hiện Notice kết quả; khối tải lại, chuyển "Cần nhập lại" với Notice lý do. API trả 409 `not_connected` / `needs_reentry` (đua): tải lại khối, không hiện kết quả. Kết quả mất khi Kiểm tra lại, Lưu hoặc Xoá token.
- **Xoá token:** `Dialog` (mẫu `DeleteKeyConfirm` 068), focus ban đầu ở "Huỷ", Escape = Huỷ. Xoá xong: đóng hộp, tải lại khối (chưa kết nối, còn liên kết), focus về ô token. Lỗi: câu `role="alert"` trong hộp.
- **Đang tải / lỗi tải khối:** khối vẫn có h2; đang tải `p.t-meta` muted `role="status" aria-busy="true"`; lỗi tải Notice `error` `role="alert"` + nút secondary "Thử lại". `GET /connection` trả 409 `jira_url_not_set` (đua với admin): tải lại `GET /setup` để trang về trạng thái chưa đặt của 088.
- **Cài đặt Jira `/worklog-assistant/admin` (UI-2):** khối "Địa chỉ Jira" của 088 giữ nguyên, thêm câu gợi ý tĩnh `t-meta` muted ngay dưới hint của ô địa chỉ (luôn hiện; `aria-describedby` của ô thêm id câu này). Dưới khối là khối mới `section.block` "Liên kết Jira của thành viên": h2, câu mô tả `t-meta` muted (rộng tối đa `--measure`), rồi theo trạng thái: bảng / câu trống `t-body` muted / đang tải / Notice lỗi + "Thử lại".
- **Bảng liên kết:** `table` `table-layout: fixed` trong hộp `overflow-x: auto` (bảng tối thiểu 560px), `aria-labelledby` trỏ h2. Cột: Tài khoản app 20%, Tài khoản Jira 30%, Liên kết từ 16% (`t-meta`, `formatTime`), Token 16% (StatusBadge), cột cuối 18% (tiêu đề "Thao tác" chỉ cho trình đọc màn hình), căn phải, nút secondary "Gỡ liên kết" với `aria-label="Gỡ liên kết của <username>"`. `th` như bảng Thành viên (500, `--ink-muted`, kẻ dưới `--border`), `td` padding `--space-2` × `--space-3`, kẻ dưới `--border-subtle`. Hàng xếp theo username a→z; username trống thì in `#<id>` (D-4). displayName `null` → chữ muted.
- **Gỡ liên kết:** `Dialog` như Xoá token, focus ban đầu ở "Huỷ". Thành công: đóng, tải lại danh sách, focus về h2 của khối. 404 `link_not_found`: câu trong hộp, danh sách tải lại.
- **720px (UI-3):** sidebar ngang của 088 (dưới 900px). Trang padding `--space-4`; khối và form co theo cột; hàng nút `flex-wrap`; dưới 599px `dl.facts` một cột (như 068/088). Bảng liên kết ở 720px vừa, không cuộn; hẹp hơn thì cuộn ngang trong hộp.
- **Theme tối:** chỉ token; badge và Notice cảnh báo dùng `--status-warning` / `--status-warning-bg`.

### Copy chính xác
**Notice đã đặt (`worklog-jira-ready`):** tiêu đề "Đã có địa chỉ Jira" (giữ); thân mới "Mỗi người kết nối Jira bằng Personal Access Token của chính mình ở khối bên dưới." (thay câu 088; hằng `READY_BODY` của e2e 088 khoá lại bằng câu này).

**Khối "Kết nối Jira của bạn":**
- Badge: "Chưa kết nối" · "Đã kết nối" · "Cần nhập lại".
- Mô tả (chưa từng liên kết): "Worklog Assistant gọi Jira bằng Personal Access Token (PAT) của chính bạn, nên chỉ làm được những gì tài khoản Jira của bạn được phép."
- Câu liên kết, chưa liên kết: "Lần lưu đầu tiên gắn tài khoản app của bạn với tài khoản Jira của token. Sau đó app chỉ nhận token của đúng tài khoản Jira đó; muốn đổi sang tài khoản Jira khác, nhờ admin gỡ liên kết."
- Câu liên kết, đã liên kết: "Tài khoản app của bạn đã liên kết với tài khoản Jira trên. App chỉ nhận token của đúng tài khoản Jira đó; muốn đổi sang tài khoản Jira khác, nhờ admin gỡ liên kết."
- Khuyến nghị hạn ngắn: "Nên tạo token riêng cho Worklog Assistant, có hạn ngắn (vd. 90 ngày). Khi token hết hạn, tạo token mới rồi dán lại ở đây."
- Hướng dẫn: summary "Cách tạo token trên Jira"; các bước (1) "Mở Jira trên trình duyệt, bấm ảnh đại diện ở góc trên bên phải, chọn Profile." (2) "Chọn mục Personal Access Tokens, bấm Create token." (3) "Đặt tên (vd. Worklog Assistant), chọn ngày hết hạn, bấm Create." (4) "Chép token ngay và dán vào ô bên dưới.". Tên mục Profile / Personal Access Tokens / Create token **cần kiểm chứng** trên Jira công ty (Câu hỏi 16).
- Câu cam kết (nguyên văn, mọi form): "Token được mã hoá khi lưu. Admin server cam kết không truy cập token của bạn."
- Facts: "Tài khoản Jira" · displayName null: "Đã liên kết (Jira không trả tên hiển thị)" · "Token" · cần nhập lại thêm "· không dùng được nữa" · "Lưu lúc" · "Liên kết từ".
- Label: chưa kết nối "Personal Access Token"; đã kết nối "Token mới" (dưới tiêu đề "Thay token"); cần nhập lại "Nhập lại Personal Access Token".
- Hint: chưa kết nối "Khi lưu, app gọi Jira một lần để kiểm token và lấy tên tài khoản Jira của token. Sau khi lưu, ô được xoá trống."; đã kết nối "Dán token mới của cùng tài khoản Jira khi token cũ sắp hết hạn. Token đang lưu giữ nguyên nếu token mới không qua kiểm tra."; cần nhập lại "Khi lưu, app gọi Jira một lần để kiểm token. Sau khi lưu, ô được xoá trống."
- Nút lưu: "Kiểm tra và lưu" (chưa kết nối, cần nhập lại) · "Kiểm tra và thay token" (đã kết nối) · đang chạy "Đang kiểm tra với Jira…" + "Tối đa 10 giây."
- Dòng đã lưu: lần đầu và sau cần nhập lại "Đã kết nối Jira."; thay token khi đã kết nối "Đã lưu token mới."
- Kiểm tra: nút "Kiểm tra kết nối" / "Đang kiểm tra…" + "Tối đa 10 giây."; mô tả "Kiểm tra gọi Jira bằng token đã lưu để xác nhận token còn dùng được và vẫn thuộc tài khoản Jira đã liên kết. Không lưu kết quả."
- Nút xoá: "Xoá token"
- Đang tải: "Đang tải kết nối Jira của bạn…"; lỗi tải: tiêu đề "Không tải được kết nối Jira của bạn", thân "Kiểm tra app còn chạy rồi thử lại.", nút "Thử lại".

**Cần nhập lại** (`worklog-jira-token-reentry`, `data-reason`):

| reason | Tiêu đề | Thân |
|---|---|---|
| `jira_rejected` | Jira từ chối token đã lưu | Token có thể đã hết hạn hoặc bị thu hồi trên Jira. App ngừng dùng token này cho tới khi bạn lưu token mới: tạo token mới trên Jira rồi dán ở ô bên dưới. |
| `secret_unreadable` | App không mở được token đã lưu | Dữ liệu mã hoá của app trên máy chủ bị mất hoặc không khớp, nên token đã lưu không dùng được nữa. Dán lại token ở ô bên dưới; nếu không còn giữ token cũ, tạo token mới trên Jira. |
| `url_changed` | Địa chỉ Jira đã đổi | Admin đã đổi địa chỉ Jira sau khi bạn lưu token. Để token không bị gửi tới địa chỉ mới, app ngừng dùng token đã lưu. Dán lại token ở ô bên dưới để kết nối với địa chỉ mới. |
| `identity_changed` | Token đã lưu thuộc tài khoản Jira khác | Lần kiểm tra gần nhất, Jira cho biết token đã lưu không thuộc tài khoản Jira đã liên kết. App ngừng dùng token này. Dán token của đúng tài khoản Jira đã liên kết; muốn đổi tài khoản, nhờ admin gỡ liên kết. |

**Lỗi khi Lưu** (`worklog-jira-token-error`): câu = phần chính + câu đóng. Câu đóng: khối chưa kết nối hoặc cần nhập lại "Chưa lưu token."; khối đã kết nối "Chưa lưu token mới, token đang lưu vẫn giữ nguyên."

| `data-error` | Phần chính |
|---|---|
| `invalid_token` | Token không hợp lệ: cần 8–512 ký tự ASCII in được, không có khoảng trắng. |
| `identity_mismatch` | Token này thuộc tài khoản Jira khác với tài khoản đã liên kết. Dán token của đúng tài khoản Jira đã liên kết; muốn đổi tài khoản, nhờ admin gỡ liên kết. |
| `identity_linked_elsewhere` | Tài khoản Jira này đã liên kết với một tài khoản app khác. Nhờ admin kiểm tra. |
| `jira_url_not_set` | Địa chỉ Jira chưa được đặt. Tải lại trang để xem trạng thái mới. |
| `secret_store_unavailable` | App không ghi được token vào kho bí mật trên máy chủ. Thử lại sau; nếu vẫn lỗi, báo admin. |
| `jira_check_failed` | "<tiêu đề>. <thân>" theo bảng kết quả Jira dưới (vd. "Jira từ chối token (401). Token sai, đã hết hạn hoặc đã bị thu hồi. Kiểm tra lại token hoặc tạo token mới trên Jira. Chưa lưu token.") |
| `app_error` (lỗi mạng, phản hồi không đúng dạng, `invalid_input`) | "App không phản hồi. Kiểm tra app còn chạy rồi thử lại." |

**Bảng kết quả Jira** (dùng chung cho lỗi Lưu `jira_check_failed` và Notice kết quả Kiểm tra):

| `kind` | Tiêu đề | Thân |
|---|---|---|
| `unauthorized` (chỉ khi Lưu) | Jira từ chối token (401) | Token sai, đã hết hạn hoặc đã bị thu hồi. Kiểm tra lại token hoặc tạo token mới trên Jira. |
| `forbidden` | Jira từ chối quyền truy cập (403) | Token có thể vẫn đúng. Đăng nhập Jira trên trình duyệt để xem tài khoản có bị khoá hoặc đang yêu cầu CAPTCHA không; nếu vẫn lỗi, báo admin. |
| `redirect` | Jira chuyển hướng sang trang khác | Địa chỉ Jira của app có thể chưa đúng. Báo admin kiểm tra ở Cài đặt Jira. |
| `http` 404 | Không tìm thấy API của Jira (404) | Địa chỉ Jira của app có thể chưa đúng. Báo admin kiểm tra ở Cài đặt Jira. |
| `http` khác | Jira trả lỗi (HTTP {status}) | Thử lại sau; nếu vẫn lỗi, báo admin. |
| `not_jira` | Phản hồi không phải của Jira | Có phản hồi nhưng không đúng dạng của Jira, có thể là proxy hoặc một trang khác. Báo admin kiểm tra địa chỉ Jira. |
| `unreachable` | Không kết nối được tới Jira | theo `reason` bên dưới |
| app không phản hồi (`app_error`, chỉ Kiểm tra) | App không phản hồi | Kiểm tra app còn chạy rồi thử lại. |

`unreachable` theo `reason`: `timeout` "Quá 10 giây không có phản hồi. Thử lại sau; nếu vẫn lỗi, báo admin."; `dns` "Máy chạy app không tìm thấy tên máy của Jira. Báo admin."; `refused` "Máy chủ Jira từ chối kết nối. Báo admin."; `tls` "Chứng chỉ TLS của Jira không được tin cậy hoặc không khớp tên máy. Báo admin."; `network` "Lỗi mạng không rõ loại. Thử lại sau; nếu vẫn lỗi, báo admin."

Kiểm tra thành công: tiêu đề "Jira nhận token đã lưu"; thân "Token còn dùng được và vẫn thuộc tài khoản {displayName}." (displayName null: "Token còn dùng được và vẫn thuộc tài khoản Jira đã liên kết."). Kết quả lỗi thêm "Token đã lưu vẫn giữ nguyên.". Dòng cuối mọi kết quả: "Kiểm tra lúc {HH:mm}."

**Hộp Xoá token:** tiêu đề "Xoá token Jira đã lưu?"; thân "App sẽ không gọi Jira bằng token này nữa cho tới khi bạn lưu token mới. Liên kết với tài khoản Jira vẫn giữ: sau này app chỉ nhận token của đúng tài khoản đó. Token trên Jira không bị thu hồi; muốn thu hồi, vào Personal Access Tokens trên Jira."; nút "Xoá token" (primary) / "Huỷ"; lỗi "Không xoá được token, hãy thử lại."

**Cài đặt Jira (admin):**
- Câu gợi ý dưới ô địa chỉ: "Đổi địa chỉ thì mọi người phải nhập lại token Jira: app không gửi token đã lưu tới địa chỉ mới."
- Khối: tiêu đề "Liên kết Jira của thành viên"; mô tả "Mỗi tài khoản app gắn với một tài khoản Jira ở lần kết nối đầu. Gỡ liên kết khi ai đó lỡ kết nối bằng token của người khác; người đó phải kết nối lại."
- Cột: "Tài khoản app" · "Tài khoản Jira" · "Liên kết từ" · "Token" · "Thao tác" (chỉ trình đọc màn hình). displayName null: "Không có tên hiển thị".
- Trạng thái token: "Đã kết nối" (`ok`) · "Cần nhập lại" (`warning`) · "Chưa có token" (`neutral`).
- Nút "Gỡ liên kết"; trống "Chưa ai kết nối Jira."; đang tải "Đang tải liên kết Jira…"; lỗi tải "Không tải được liên kết Jira" / "Kiểm tra app còn chạy rồi thử lại." / "Thử lại".
- Hộp gỡ: tiêu đề "Gỡ liên kết Jira của {username}?"; thân "Tài khoản app {username} sẽ không còn gắn với tài khoản Jira {displayName}, và token đã lưu của người này cũng bị xoá. Người này phải kết nối Jira lại; lần lưu kế tiếp gắn với tài khoản Jira của token mới. Không hoàn tác được." (displayName null: "{displayName}" thay bằng "đã liên kết"); nút "Gỡ liên kết" (primary) / "Huỷ"; lỗi "Không gỡ được liên kết, hãy thử lại."; 404 `link_not_found` "Liên kết này đã được gỡ trước đó. Danh sách đã tải lại."

### data-testid
- **Trang tool (giữ của 088):** `worklog-home` (`data-state`), `worklog-jira-ready` (`data-role`), `worklog-jira-settings-link`.
- **Khối người dùng:** `worklog-jira-connection` (`section`; `data-state` = loading / error / not_connected / connected / needs_reentry; `data-reason` chỉ khi needs_reentry), `worklog-jira-connection-state` (badge, `data-state`), `worklog-jira-connection-loading`, `worklog-jira-connection-error`, `worklog-jira-connection-retry`, `worklog-jira-token-reentry` (`data-reason`), `worklog-jira-linked-name` (`data-empty="true"` khi displayName null), `worklog-jira-linked-at`, `worklog-jira-token-masked`, `worklog-jira-token-updated`, `worklog-jira-link-note`, `worklog-jira-token-guide`, `worklog-jira-token-form` (`data-mode` = new / replace / reentry), `worklog-jira-token-input`, `worklog-jira-token-commitment`, `worklog-jira-token-save`, `worklog-jira-token-error` (`data-error` = invalid_token / identity_mismatch / identity_linked_elsewhere / jira_check_failed / jira_url_not_set / secret_store_unavailable / app_error; khi jira_check_failed thêm `data-kind`, `data-status` cho http, `data-reason` cho unreachable), `worklog-jira-token-saved-note`, `worklog-jira-token-check`, `worklog-jira-token-check-result` (`data-kind` = ok / forbidden / redirect / http / not_jira / unreachable / app_error; `data-status`, `data-reason`), `worklog-jira-token-delete`, `worklog-jira-token-delete-dialog`, `worklog-jira-token-delete-confirm`, `worklog-jira-token-delete-cancel`, `worklog-jira-token-delete-error`.
- **Cài đặt Jira:** `worklog-jira-url-change-hint`, `worklog-jira-links` (`data-state` = loading / error / empty / list), `worklog-jira-links-loading`, `worklog-jira-links-error`, `worklog-jira-links-retry`, `worklog-jira-links-empty`, `worklog-jira-link-row` (`data-user-id`), `worklog-jira-link-name`, `worklog-jira-link-token` (`data-state` = connected / needs_reentry / not_connected), `worklog-jira-link-remove`, `worklog-jira-link-remove-dialog`, `worklog-jira-link-remove-confirm`, `worklog-jira-link-remove-cancel`, `worklog-jira-link-remove-error` (`data-error` = failed / link_not_found). Testid 088 của khối "Địa chỉ Jira" giữ nguyên.
- **a11y:** khối là `section` có `aria-labelledby`; trạng thái luôn có chữ (badge, tiêu đề Notice); lỗi `role="alert"`, kết quả ok và dòng đã lưu `role="status"`, đang tải `aria-busy`; nút đang chạy `aria-busy="true"`; hộp thoại `Dialog` (`labelledBy` + `describedBy`); bảng `th scope="col"`.

### Đề xuất của designer chờ GATE 2
**Làm rõ so với AC:**
1. Không có nút "Thay token" riêng: khi đã kết nối, form "Thay token" (ô "Token mới") luôn hiện, để ô token luôn có trong DOM (AC-2, AC-17 đọc ô trống sau khi lưu).
2. Notice `worklog-jira-ready` giữ riêng (không gộp vào khối), chỉ đổi thân; câu mới đúng ở mọi trạng thái kết nối.
3. Kiểm tra trả 401 / `identity_changed`: không có Notice kết quả, Notice "Cần nhập lại" thay chỗ (AC-10). Lỗi Kiểm tra khác giữ "Đã kết nối" và có "Token đã lưu vẫn giữ nguyên." (AC-11).
4. Tiêu đề 403 cũng bắt đầu bằng "Jira từ chối"; e2e phân biệt bằng `data-kind`, không bằng chữ.
5. Lưu thất bại giữ giá trị trong ô (như 068); chỉ lưu thành công mới xoá ô.
6. `GET /connection` 409 `jira_url_not_set` → tải lại `/setup`; Kiểm tra 409 `not_connected` / `needs_reentry` → tải lại khối.
7. Câu gợi ý đổi địa chỉ luôn hiện (cả khi chưa đặt địa chỉ).

**Phần thêm ngoài AC:**
1. Hướng dẫn "Cách tạo token trên Jira" (`details`, bốn bước bằng chữ, không link; tên mục cần kiểm chứng).
2. StatusBadge trạng thái ở hàng đầu khối (`worklog-jira-connection-state`).
3. Dòng "Liên kết từ" (`worklog-jira-linked-at`) ở khối của người dùng.
4. Dòng đã lưu "Đã kết nối Jira." / "Đã lưu token mới." (`worklog-jira-token-saved-note`).
5. Câu đóng "Chưa lưu token mới, token đang lưu vẫn giữ nguyên." khi đã kết nối.
6. Câu trong hộp Xoá token: xoá trong app không thu hồi token trên Jira.
7. Câu riêng cho `http` 404, và câu 403 gợi ý kiểm tài khoản bị khoá / CAPTCHA (chỉ gợi ý, Câu hỏi 6).
8. Câu mô tả khối Liên kết; `aria-label` nút gỡ; câu `link_not_found` trong hộp gỡ.
9. Testid mới ngoài D-10: `worklog-jira-connection-state`, `-connection-loading`, `-connection-error`, `-connection-retry`, `worklog-jira-linked-at`, `worklog-jira-link-note`, `worklog-jira-token-guide`, `worklog-jira-token-form`, `worklog-jira-token-saved-note`, `worklog-jira-token-delete-cancel`, `worklog-jira-token-delete-error`, `worklog-jira-links-loading`, `-links-error`, `-links-retry`, `-links-empty`, `worklog-jira-link-name`, `worklog-jira-link-remove-cancel`, `worklog-jira-link-remove-error`.

**Không tự kiểm được:** hình render thật (canvas chỉ rà bằng đọc nguồn); số dòng câu dài ở 720px; tên mục tạo PAT trên Jira công ty.

## Ngoài phạm vi
- Đọc worklog, tổng giờ (090); kiểm lại định danh trước mỗi lô ghi (096 dùng `JiraCredentials` + `whoAmI`).
- Kiểm thử token **chưa lưu** tách khỏi Lưu (Lưu đã kiểm, Câu hỏi 5); xác nhận "liên kết với tài khoản Jira X?" trước khi tạo liên kết.
- Gọi `serverInfo` bằng PAT; hiện/nhắc hạn PAT (sau MVP, chỉ khi đọc được hạn).
- Link tới trang tạo PAT trên Jira cho member; cho member thấy địa chỉ Jira.
- Admin xem/sửa token của người khác; admin tự tạo liên kết thay người khác; gỡ liên kết hàng loạt.
- Tự kiểm token định kỳ hoặc khi mở trang; thông báo khi token hết hạn ngoài trang tool.
- Xoá địa chỉ Jira (088 Câu hỏi 5 vẫn "không"); đếm số người bị ảnh hưởng khi admin đổi địa chỉ.
- Lệnh CLI cho kết nối Jira; dòng trong `pnpm diagnose`.
- Chủ đề đẩy SSE cho kết nối (trang tải lại khi focus như 088).

## Câu hỏi mở
Chiến dịch uỷ quyền orchestrator duyệt GATE; mỗi câu có **mặc định đề xuất**.
- [ ] 1. **Đổi hành vi đã khoá (088):** câu "Bước này sẽ có trong bản cập nhật tới." trong `worklog-jira-ready` sai sau 089. **Mặc định: re-lock `e2e/specs/088-worklog-tool-shell.spec.ts`, chỉ đổi hằng `READY_BODY` sang copy mới do designer chốt**; không đổi gì khác của 088. Cần người có quyền duyệt đổi hành vi đã khoá xác nhận ở GATE 3 (commit `test(e2e): relock 088 — thân Notice đã đặt sau khi có kết nối PAT (089)`).
- [ ] 2. Trường gắn liên kết (GZ11, chưa đo): **mặc định `key`** (không đổi khi đổi username); `name` lưu phía server cho 090, làm mới mỗi lần `myself` thành công. Cần kiểm chứng sau merge (D-2).
- [ ] 3. Hiện tên Jira cho trình duyệt? **Mặc định: chỉ `displayName`, cho chính chủ và admin**; không bao giờ `key` hay `name`. Nếu không chấp nhận: bỏ hẳn tên, chỉ hiện "Đã liên kết" (mất khả năng phát hiện nhầm token, Phản biện 3).
- [ ] 4. Jira không kiểm được (timeout, 5xx…) khi Lưu: **mặc định không lưu** (không có PAT nào chưa được `myself` xác nhận).
- [ ] 5. Nút kiểm thử riêng cho token đang gõ? **Mặc định: không**; nút Lưu luôn kiểm với Jira trước ("Kiểm tra và lưu"), nút "Kiểm tra kết nối" chỉ cho token đã lưu.
- [ ] 6. `myself` trả 403: **mặc định không lưu khi Lưu; không đổi trạng thái khi Kiểm tra** (chỉ 401 làm "cần nhập lại"). Cần kiểm chứng mã Jira công ty trả cho PAT hết hạn/thu hồi.
- [ ] 7. Gỡ liên kết có xoá token không? **Mặc định: có** (giữ invariant "có PAT ⇒ có liên kết đã xác nhận").
- [ ] 8. Xoá token có gỡ liên kết không? **Mặc định: không** (roadmap: chỉ admin gỡ; tránh đổi danh tính bằng xoá rồi thêm).
- [ ] 9. Đổi địa chỉ Jira khi đã có token: **mặc định gắn PAT với địa chỉ lúc lưu; địa chỉ khác → cần nhập lại, không gửi PAT tới địa chỉ mới; liên kết giữ; thêm một câu gợi ý tĩnh trên trang Cài đặt Jira**, không đổi API admin của 088.
- [ ] 10. Link tới trang tạo PAT trên Jira cho member: **mặc định không** (member không thấy địa chỉ Jira, 088 Câu hỏi 4); hướng dẫn bằng chữ.
- [ ] 11. Admin thấy trạng thái token của từng người trong danh sách liên kết? **Mặc định: có** (Đã kết nối / Cần nhập lại / Chưa có token; không dạng che).
- [ ] 12. Gọi `serverInfo` bằng PAT khi ẩn danh bị chặn (088 Câu hỏi 9, ADR-0044)? **Mặc định: không**; `myself` thành công đủ chứng minh PAT dùng được. Sửa ADR-0044.
- [ ] 13. Cỡ: **mặc định giữ một story**; đường cắt nếu implementer vượt ~1 ngày: **089b** = AC-15 (route `admin/links`, `ListJiraLinks`, `RemoveJiraLink`, `AppAccountNames`, khối admin), làm ngay sau 089.
- [ ] 14. Mở trang có tự kiểm token với Jira không? **Mặc định: không** (Jira chỉ được gọi khi người dùng bấm Lưu/Kiểm tra; 090 sẽ gọi khi đọc worklog).
- [ ] 15. Luật dạng token: **mặc định 8–512 ký tự ASCII nhìn thấy sau trim** (như token AI), không đoán định dạng PAT của Jira.
- [ ] 16. **Cần kiểm chứng (không chặn GATE):** sau merge, trên máy công ty, một người kết nối bằng PAT thật; ghi vào Workflow log chỉ: `myself` có `key`/`name`/`displayName` (có/không), mã trả cho PAT sai, tên mục tạo PAT trên Jira. Trước khi deploy 089 chạy bảng kiểm 087 (`docs/spikes/diagnose.md` mục "Kiểm kho bí mật dùng chung (087)").

## Kế hoạch implement
(Mỗi bước một commit `feat(worklog): … (089)`; `pnpm test` xanh sau mỗi bước. Re-lock 088 do e2e-writer làm ở bước 3 của workflow, không phải implementer.)
1. **Domain:** `jira-pat.ts` (`parseJiraPat`, `maskJiraPat`), `jira-identity.ts` (`JiraIdentity` kiểm trường, `decideIdentityLink`), `jira-connection.ts` (`connectionStateOf`, lý do) + test (AC-18).
2. **Port + fake + contract + harness:** thêm `JiraPat`, `JiraIdentity`, `JiraWhoAmI`, `whoAmI` vào `jira-gateway.port.ts`; `FakeJiraGateway` (bảng token, `myselfCalls`, ghi lần gọi cuối); ca contract `whoAmI`; route `POST /__test__/worklog-assistant/jira/myself`, `GET` thêm `myselfCalls`, reset (AC-24).
3. **Adapter:** `HttpJiraGateway.whoAmI` (Bearer, dùng chung khung `checkServer`) + contract với server `node:http` cục bộ, ca redirect sang origin khác không nhận Authorization (AC-19).
4. **Lưu trữ:** migration `0020-worklog-jira-connection.sql`; port `JiraConnectionRepository`; `SqliteJiraConnectionRepository` (transaction liên kết + PAT, `UNIQUE(jira_key)` → `linked_elsewhere`) + test niêm phong/không bản rõ/hoán đổi (AC-20).
5. **Application:** `GetJiraConnection`, `SaveJiraToken`, `DeleteJiraToken`, `CheckJiraConnection`, `JiraCredentials`, `ListJiraLinks`, `RemoveJiraLink`, port `AppAccountNames`; dòng `[jira]` mới trong `jira-line.ts` + test (AC-21, AC-22).
6. **HTTP + nối:** sáu route D-6 trong `worklog-assistant-api.ts`; composition root (`SecretCipher` từ `Deps.secrets`, `AppAccountNames` cài bằng `ListAccounts`, cả hai nhánh); `api-route.test.ts`, mở rộng L17 (AC-23).
7. **Web, người dùng:** `tools/worklog-assistant/features/jira-connection/` (khối, logic, copy) gắn vào trang tool trạng thái `ready`; đổi thân Notice theo copy đã chốt. Chạy e2e 088 (đã re-lock), 049, 089.
8. **Web, admin:** khối "Liên kết Jira của thành viên" + câu gợi ý đổi địa chỉ trên `/worklog-assistant/admin`.
9. **Docs:** hướng dẫn tool `docs/product/tools/worklog-assistant/README.md` (màn hình, API, harness, thư mục, trạng thái); `docs/architecture/testing-harness.md` (route harness mới, nếu e2e-writer chưa ghi); `docs/operations/README.md` (dòng `[jira]` mới, file khoá chủ nay giữ cả PAT); ADR-0044 mục 089 → Accepted + "Ghi nhận khi triển khai (089)"; `docs/domain/bounded-contexts/worklog.md` cập nhật đường dẫn file thật.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-11 | analyst: spec draft, 24 AC (17 e2e + 7 unit/contract), cần UI (khối người dùng + khối admin, chờ designer), 16 câu hỏi mở kèm mặc định (câu 1 là re-lock 088); sửa ADR-0044 (mục bổ sung 089, Proposed), ADR-0043 (chốt `jira`/`pat`); thêm thuật ngữ vào ubiquitous language; cập nhật `bounded-contexts/worklog.md`, `context-map.md` |
| GATE 1 | 2026-12-11 | orchestrator duyệt theo quyền uỷ campaign worklog-usable: chọn mặc định cả 16 câu hỏi mở (giữ một story, cắt 089b = danh sách liên kết admin nếu vượt ~1 ngày). Câu 1: khoá lại hằng `READY_BODY` của e2e 088 ở GATE 3 (đổi hành vi đã khoá, ghi vào mục cần user xác nhận). Câu 16 kiểm sau merge trên máy công ty. |
| 2 Design | 2026-12-11 | canvas https://claude.ai/artifact/JuqJ9X6L64PDjZgxKpTCyE (21 artboard), GATE 2 orchestrator duyệt theo quyền uỷ, nhận 7 chỗ làm rõ + 9 phần thêm; `READY_BODY` mới: "Mỗi người kết nối Jira bằng Personal Access Token của chính mình ở khối bên dưới." |
| 3 Khoá hành vi | 2026-12-11 | e2e-writer: 17 test `e2e/specs/089-jira-pat-identity-link.spec.ts` (một test mỗi AC-1…AC-17; token giả, không PAT thật); harness `setJiraMyself(script)` (`POST /__test__/worklog-assistant/jira/myself`), `jiraMyselfCalls()` (trường `myselfCalls` của `GET /__test__/worklog-assistant/jira`, thiếu trường → throw), kiểu `JiraMyselfScript`/`JiraMyselfUser`; `jiraCalls()` giữ nguyên; thêm dòng harness vào `docs/architecture/testing-harness.md`. Re-lock 088 (GATE 1 câu 1): `e2e/specs/088-worklog-tool-shell.spec.ts` chỉ đổi hằng `READY_BODY` → "Mỗi người kết nối Jira bằng Personal Access Token của chính mình ở khối bên dưới.". Rà tĩnh bằng tsconfig tạm (đã xoá): không lỗi mới; phiên cloud không có trình duyệt nên chưa chạy, đỏ vì thiếu tính năng (route harness myself, API `/connection`, khối UI). Chưa `pnpm e2e:lock`. GATE 3 orchestrator duyệt theo quyền uỷ (gồm khoá lại `READY_BODY` của 088), `pnpm e2e:lock`. |
| 4 Implement | 2026-12-11 | implementer 2 lượt: bước 1–6 server (4204aa6…d271d44, migration 0020), bước 7–9 web + docs (c18cd5e, a7d8b41, b2537c7); `Dialog` dùng chung thêm `role="dialog"` tường minh |
| 5 Verify | 2026-12-11 | local: typecheck, 349 file / 4091 unit test, lock OK, build web OK; CI b2537c7: 385 e2e xanh (gồm 089, 088 khoá lại, 049) |
| 6 Review | 2026-12-11 | reviewer APPROVE, không must-fix; sửa nit (chỉ hiện dòng đã lưu khi đã kết nối, chặn ký tự định dạng Unicode trong displayName, sửa câu docs fixture, ghi lệch DELETE 409 vào D-6). Should-fix PAT qua `http:` để user quyết (ghi ADR-0044, campaign) |
