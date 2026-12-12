# 073 — Key AI cá nhân trên trang Tài khoản: nhập/thay/xoá virtual key kèm model, kiểm thử, trạng thái; port giải credential theo người dùng cho tool khác

- Trạng thái: approved
- Tool: platform (nền tảng dùng chung gọi model; người dùng đầu tiên: tool worklog-assistant 095/101, sau đó pool key của translator 075+)
- Context: **Kho bí mật AI** (`contexts/ai-secrets/`: dùng lại bảng `ai_key` với chủ key `user:<id>`, tổng quát hoá use case lưu/xoá/kiểm thử theo chủ key, port mới `UserAiCredentialSource`); HTTP nền tảng `server/ai/` (route `/api/account/ai-key*`, tool `app`); web `apps/app/web/src/app/identity/` (khối mới trên `/account`). Không đổi `packages/ai-core`, `packages/core-translate`, Identity & Access (chỉ dùng `userId` của người dùng hiện tại), Translation. Không migration
- Cần UI: **có** (khối mới trên trang `/account`; mục UI để trống chờ bước design, xem D-9)

> **Nguồn:** `docs/product/epics/claude-sdk-migration.md` mục 11.4 (dòng 073, cỡ M, phụ thuộc 071), 11.1 (đường găng M2a 073 → 075 → 076 → 077 → 078), 3.3 (K1, K2, K3, K7), 4 (hàng "Lưu key", "Base URL": quyết định (i)), 5 (Dữ liệu: base URL là host nội bộ, "không bao giờ ghép key admin với URL do member nhập"), 9.1–9.2 (pool: "hỏng" khi 401/403, "tạm nghỉ" khi 429/hết budget), 11.6 (radio = CLI), 11.9 (platform 035: trạng thái key của member ở trang Tài khoản giữ trong 073); Nhật ký 2026-12-10 ("khi thêm key thì nhập cả tên model … áp cho 073"; "mỗi key chọn model riêng, key member ở 073"; model có thể là alias không phải `claude-*`). Spec 067 (D-1 chủ key `user:<id>`, D-3 quy tắc nhập + niêm phong AAD gắn chủ key, D-4 bảng `ai_key` đã nhận `user:<id>`, D-5 `AiCredentialSource`, Câu hỏi 5 "không chặn nhập từ LAN, nhất quán 073", Câu hỏi 7 "key riêng của từng người, kể cả admin, là 073"), 068 (D-2 `POST …/check` hai nguồn `saved`/`form`, D-3 phân loại, D-4 gợi ý, D-5 timeout 15 giây + dòng `CHECK`, Câu hỏi 10 "073 xét lưu kết quả kiểm thử cho member"), 069 (D-8 credential theo lần gọi), 071 (radio cấp app chỉ cho job dịch; D-5 `provider_in_use` chỉ cho key của app). `docs/product/tools/worklog-assistant/roadmap.md` mục "Phụ thuộc ngoài tool" (095, 101 gọi AI bằng key của người đang dùng qua 073), dòng 095 ("chưa có key thì dẫn tới trang Tài khoản"), dòng 087 (dời cipher + khoá chủ xuống kernel, AAD dữ liệu AI giữ nguyên byte).

## User story
Là một người dùng đã đăng nhập (member hoặc admin), tôi muốn tự nhập virtual key LiteLLM **của riêng mình** kèm model của key trên trang Tài khoản, kiểm thử được key đó và thấy trạng thái của nó, để các tool AI của app gọi model bằng key của tôi (LiteLLM tính chi tiêu vào key tôi), không dùng key của app hay key của người khác, và key của tôi không bao giờ hiện lại dạng rõ.

## Hiện trạng (dữ kiện, đọc repo ngày 2026-12-11)
- **Kho bí mật AI đã sẵn chủ key người dùng ở tầng lưu trữ:** `AiKeyOwner = "app" | \`user:${number}\`` (`contexts/ai-secrets/domain/ai-key.ts`); migration `0019-ai-secrets.sql` CHECK `owner = 'app' OR owner GLOB 'user:[1-9]*' …`; repository `keyOf(owner)`, `saveKey(record)`, `deleteKey(owner)` theo chủ key; niêm phong token với AAD `bt-ai:v1:token:<owner>` (`tokenContext(owner)` trong `application/ai-secrets.ts`). Hoán đổi ciphertext giữa hai chủ key không mở được (067 AC-15).
- **Use case vẫn cố định chủ `app`:** `GetAiSettings`, `SaveAppAiKey`, `DeleteAppAiKey` (có chặn `provider_in_use` của 071), `CheckAiConnection.prepare` (đọc `APP_OWNER` cho kiểu header khi `form`, `credentials.resolve(APP_OWNER)` khi `saved`). `ResolveAiCredential.resolve(owner)` đã nhận mọi chủ key (base URL luôn là của app).
- **Dòng log** `aiSecretsLine.keySaved/keyDeleted/needsReentry` in cố định `owner=app`; dòng `CHECK` không ghi key của ai.
- **Trang `/account`** (`apps/app/web/src/app/identity/AccountPage.tsx`, 029): hai khối "Thông tin" và "Đổi mật khẩu"; e2e 029/030 khoá `account-page`, `account-username`, `account-password-*` (không khoá số khối). Không push riêng cho trang này.
- **Route của người dùng tự phục vụ** dùng tool `app`: `PUT /api/account/password` (`access: "self"`), `GET /api/session` (`read`). Route `self` không đi với `GET`, bắt buộc JSON (415). Route ghi 2xx của tool `app` phát `admin.*` + kiểm lại kết nối (`route-signals.ts`): vô hại.
- **Không có xoá tài khoản** (chỉ khoá/mở khoá, đổi username, đổi vai trò; 033, 060, 062): chủ key `user:<id>` không bao giờ mồ côi vì xoá tài khoản; `userId` không đổi khi đổi username.
- **Harness có sẵn đủ cho 073:** `/__test__/identity/*` (tạo member, phiên), `POST /__test__/ai-secrets/master-key { state }` (mất/hỏng khoá chủ áp cho mọi chủ key), `POST|GET /__test__/ai-secrets/gateway` (`acceptToken`, `status`, `unreachable`, đếm lần gọi, `lastAuthHeader`).
- **Tool không import được context nền tảng:** `tools/` chỉ import `server/api-route.ts`; luật 071 (L14) cho Translation: provider và credential chỉ dựng ở composition root, context chỉ thấy port của mình. `ViewerId` của tool là chuỗi `user:<id>` (`viewerIdOf`, 029) — cùng dạng với `AiKeyOwner` người dùng nhưng là kiểu khác.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng.** 073 là phần "key member" tách từ platform 035 (GATE 4), dùng lại đúng kho 067 (không kho thứ hai, epic 7.6). Base URL vẫn là của app (quyết định (i)); member không đặt, không thấy URL. 074 (hướng dẫn Markdown), 075 (góp key vào pool) đi sau.
2. **"hỏng" và "tạm nghỉ" là trạng thái của pool, không phải của kho.** Theo epic 9.1 và dòng 078: "hỏng" = key bị LiteLLM trả 401/403 **khi job dùng nó** (báo chủ key); "tạm nghỉ" = 429/hết budget, nghỉ có thời hạn do admin đặt để job đổi sang key khác. Ở 073 chưa có gì dùng key member ngoài chính người dùng bấm kiểm thử (kết quả hiện ngay, 401 → "Key bị từ chối"), và tool worklog (095) gọi khi người dùng đang ngồi trước màn, lỗi hiện ngay trong lượt chat. "Tạm nghỉ" chỉ có nghĩa khi có pool để đổi key + một đồng hồ hết hạn do admin đặt (078). Đề xuất (D-7): 073 làm **"đã lưu / cần nhập lại / chưa có"** + kết quả kiểm thử trực tiếp; **"hỏng" và "tạm nghỉ" để 078**, nơi có người ghi nhận (job nền) và người đọc (chủ key không có mặt). Dạng `AccountAiKeyView` cộng thêm trường được (không phá) (Câu hỏi 1).
3. **Story đứng sau cổng duyệt M2a** ("M1 xong và radio SDK đã chạy thật […] ngày", epic 11.4). M1 đã xong (071, 072 done) nhưng số ngày chạy thật chưa ai điền/đo. 073 không chạm job dịch (key member chưa được dùng cho dịch tới 076), nên làm trước điều kiện "chạy thật N ngày" không làm tăng rủi ro cho translator; rủi ro chỉ là làm sớm một màn mà pool có thể đòi đổi. Ghi để orchestrator biết cổng M2a đang được vượt theo uỷ quyền campaign (Câu hỏi 9).
4. **Không bao giờ rơi sang key của app** (K3, K7). Port cho tool khác phải **không thể** xin key của app: nhận `userId` số, tự dựng chủ `user:<id>`, không nhận chuỗi chủ key hay `ViewerId` thô (chuỗi `app` lọt từ chỗ khác sẽ ra key của app). Kiểm thử của member khi chưa có key trả `key_not_set`, không dùng key của app (D-5, AC-10).
5. **Port cho tool khác (worklog 095/101): giải credential, không dựng sẵn bộ gọi AI.** Tool không import ai-secrets; theo mẫu 071, tool khai port riêng (vd "gọi AI cho người xem này"), composition root cài bằng `UserAiCredentialSource.resolveForUser(userId)` + provider `anthropic-api`. Dựng sẵn "bộ gọi AI theo người" ở 073 là code chưa có người dùng (không có e2e, dễ lệch nhu cầu 095: schema, timeout, huỷ). Đề xuất: 073 giao **port giải credential + hàm đổi `ViewerId` → `userId` + công thức ghi ở bounded context**; bộ gọi dựng ở 095 (Câu hỏi 2).
6. **Radio "Claude CLI" / "API (LiteLLM)" (071) không áp cho key cá nhân.** Radio là cách **job dịch của app** gọi model; người dùng không có `claude -p` (GATE 0/1). Key cá nhân luôn đi qua LiteLLM khi một tool dùng nó; port giải credential không đọc radio. Khi radio = CLI, pool không dùng key member (11.6) là việc của 076, không phải 073 (Câu hỏi 3).
7. **Admin cũng là người dùng.** Key cá nhân của admin (`user:<adminId>`) khác key của app; trang Tài khoản của admin có cùng khối. Dễ nhầm hai thứ → copy phải nói rõ "key của bạn, không phải key của app" (D-9). Admin không xem/sửa key của member ở 073 (Câu hỏi 4).
8. **Kiểm thử bằng token chưa lưu (`form`) không mở thêm bề mặt tấn công đáng kể.** Base URL luôn là base URL đã lưu của app (không SSRF); member trong LAN gọi thẳng LiteLLM được nếu với tới, nên app không phải oracle mạnh hơn. Không thêm giới hạn tần suất ở 073; mỗi lần ghi dòng `CHECK by=<userId>` (Câu hỏi 5).
9. **Không trùng 068 ở web.** Copy kết quả kiểm thử (mã D-3 của 068, `unreachable` theo `reason`) gần như giống; khác ở câu hành động ("báo admin" thay vì "kiểm tra base URL" khi lỗi thuộc phía cấu hình app). Implementer tách phần copy dùng chung khỏi `admin/ai-settings/ai-settings-copy.ts` thay vì chép (D-9).
10. **Không lộ qua response khác.** `GET /api/admin/ai-settings` giữ nguyên dạng (e2e 067 khoá `toEqual`); không thêm trạng thái key member vào `/api/session`, `/api/admin/members`, `/api/status`.
11. **Cỡ M, sát trần.** Tổng quát hoá 3 use case theo chủ key (S, phần lớn là đổi tham số, app giữ nguyên hành vi), port + hàm thuần (S), 4 route (S), khối web dùng lại logic 068 (S–M), docs. Đường cắt nếu phình, theo thứ tự: (a) nút "Lấy danh sách model" cho người dùng (chỉ gõ tay model; giữ kiểm thử key đã lưu); (b) kiểu header trên form người dùng (luôn `bearer`); (c) AC-12 e2e (chỉ unit). Không cắt: D-5 (không rơi sang key app), port `UserAiCredentialSource`, cô lập theo người (AC-10, AC-11), "cần nhập lại".
12. **Ràng buộc với 087 (worklog):** 087 dời `SecretCipher` + `MasterKeyStore` xuống kernel và giữ AAD dữ liệu AI nguyên byte. 073 không đổi định dạng niêm phong hay AAD (`bt-ai:v1:token:user:<id>` đã có từ 067), nên thứ tự 073/087 không quan trọng; nếu 087 vào trước, implementer 073 chỉ đổi đường import. (087 đã implement: port ở `shared/ports/`, adapter ở `shared/infrastructure/secrets/`; `tokenContext(owner)` đã export từ `contexts/ai-secrets/application/ai-secrets.ts`, trả ngữ cảnh kernel `{ kind: { namespace: "ai", field: "token" }, subject: owner }`, AAD vẫn `bt-ai:v1:token:user:<id>`.)

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Chủ key của người dùng: hàm thuần, không nhận chuỗi tuỳ ý
- Domain ai-secrets (`ai-key.ts`): `userAiKeyOwner(userId: number): AiKeyOwner` → `user:<userId>` (ném lỗi lập trình nếu `userId` không phải số nguyên dương; không phải ca nghiệp vụ). `userIdOfViewer(viewer: string): number | null`: chỉ nhận đúng mẫu `^user:[1-9][0-9]*$` (không khoảng trắng, không số 0 đầu), `local`/`app`/khác → `null`. Hàm thứ hai dành cho composition root khi cài port của tool (tool truyền `ViewerId`).
- Không thêm kiểu chủ key mới; `ai_key` không đổi, không migration.

### D-2. Use case tổng quát theo chủ key; key của app giữ nguyên hành vi
- `SaveAppAiKey` → lõi `saveKeyFor(owner, input, by)` dùng chung; `SaveAppAiKey.save(input, by)` = `saveKeyFor("app", …)` (067 AC-4…AC-8 không đổi); use case mới `SaveUserAiKey.save(userId, input)` = `saveKeyFor(user:<userId>, input, by = userId)`. Cùng thứ tự kiểm: `invalid_token` → `invalid_model` → `token_required` (vắng token khi `not_set`/`needs_reentry`) → `secret_store_unavailable`. Kiểu header: body ?? giá trị đang lưu của **chính chủ key đó** ?? `bearer`.
- `DeleteUserAiKey.delete(userId)` idempotent; **không** kiểm `provider_in_use` (chỉ key của app, 071). `DeleteAppAiKey` không đổi.
- `GetUserAiKey.read(userId)` → `AccountAiKeyView` (D-4).
- Mọi use case người dùng chỉ nhận `userId` của người gọi (HTTP lấy từ phiên), không có tham số chủ key từ bên ngoài.

### D-3. Kiểm thử kết nối theo chủ key
- `CheckAiConnection.check(input, by, opts)` thêm tham số chủ key: `check(input, { requester, keyOwner }, opts)` (hoặc lớp bọc `CheckUserAiConnection`; implementer chọn, hành vi như sau). `keyOwner` = `app` (nút 068, kiểm môi trường 072: không đổi) | `user:<id>` (trang Tài khoản).
- `prepare`: base URL đã lưu của app trước (`base_url_not_set`, `base_url_needs_reentry`); `form` → kiểu header = body ?? key đã lưu **của `keyOwner`** (đọc được cả khi `needs_reentry`) ?? `bearer`; `saved` → `credentials.resolve(keyOwner)`. Người dùng chưa có key + `saved` → `key_not_set`, **không** gọi gateway, **không** đọc key của app.
- `modelListed` khi `saved` như 068. Kết quả, timeout 15 giây, huỷ theo `signal`, phân loại D-3 068, gợi ý D-4 068: không đổi.
- Dòng `CHECK` nối cuối ` key=app|user` (sau `cause` nếu có). `by=<userId>` đã cho biết là ai; `key=user` luôn là key của chính `by`.

### D-4. HTTP (`server/ai/account-ai-key-api.ts`, tool `app`, `Cache-Control: no-store`, JSON lỗi bắt bằng `.catch` như 067)

| Method | Path | access | Body (zod strict) | Kết quả |
|---|---|---|---|---|
| GET | `/api/account/ai-key` | read | – | 200 `AccountAiKeyView` |
| PUT | `/api/account/ai-key` | self | `{ token?: string, model: string, authHeader?: "bearer" \| "x-api-key" }` | 200 `AccountAiKeyView` · 400 `invalid_input` / `invalid_token` / `invalid_model` / `token_required` · 500 `secret_store_unavailable` |
| DELETE | `/api/account/ai-key` | self | `{}` (vẫn gửi `content-type: application/json`) | 200 `AccountAiKeyView` (idempotent) |
| POST | `/api/account/ai-key/check` | self | `{ token?: string, authHeader?: "bearer" \| "x-api-key" }` | 200 `AiConnectionCheck` (dạng 068) · 400 `invalid_input` / `invalid_token` |

```ts
type AccountAiKeyView = {
  key:
    | { state: "not_set" }
    | { state: "set" | "needs_reentry"; masked: string; model: string; authHeader: "bearer" | "x-api-key"; updatedAt: string };
  /** Base URL của app, chỉ trạng thái: không dạng che, không dấu vân, không host (host nội bộ, epic mục 5). */
  appBaseUrl: "not_set" | "set" | "needs_reentry";
};
```
- Trường thừa (vd `owner`, `userId`) → `400 invalid_input`: không có cách chỉ định chủ key qua API.
- Mọi người dùng đã đăng nhập dùng được (tool `app`: kể cả member chưa được cấp tool nào, kể cả admin cho key cá nhân của mình). Chưa đăng nhập → 401 (cổng phiên); route `self` không JSON → 415.
- Không response nào lặp lại token, base URL, host, dấu vân. `GET /api/admin/ai-settings` không đổi dạng.
- Không thêm chủ đề đẩy (trang Tài khoản chỉ của một người; tab khác tải lại khi focus như mẫu 068).

### D-5. Port giải credential theo người dùng (cho tool khác, 095/101; và 076)
- Port (application của ai-secrets, `user-ai-credential-source.port.ts`): `UserAiCredentialSource.resolveForUser(userId: number): ResolveCredentialResult` (cùng kiểu kết quả `AiCredentialSource`: `{ ok: true, credential: { token, baseUrl, model, authHeader } }` | `{ ok: false, reason: key_not_set | key_needs_reentry | base_url_not_set | base_url_needs_reentry }`).
- Cài bằng `ResolveAiCredential` hiện có (`resolve(userAiKeyOwner(userId))`): đồng bộ, đọc DB + mở mỗi lần (không cache: thay/xoá key có hiệu lực ở lần gọi kế tiếp), không log, không ném cho ca dự kiến.
- **Invariant:** chỉ trả key của đúng `user:<userId>` + base URL của app; không bao giờ trả key của app hay của người khác; không đọc radio 071; không có tham số nào chọn được chủ `app`.
- **Công thức cho tool (ghi vào `bounded-contexts/ai-secrets.md`, không code ở 073):** tool khai port riêng trong context của mình, nhận `ViewerId` (vd `WorklogAi.call(viewer, request)`); composition root cài: `userIdOfViewer(viewer)` (`null` → lỗi "không có người dùng") → `resolveForUser(userId)` → `ok:false` thì trả lý do cho tool (tool dẫn người dùng tới `/account`), `ok:true` thì gọi provider `anthropic-api` (`@app/ai-core/anthropic-api`) với credential theo lần gọi (069 D-8). Tool không bao giờ thấy bản rõ, không import ai-secrets hay `@app/ai-core/anthropic-api` (giống L14 của 071).

### D-6. Log `[ai-secrets]` (hàm dựng ở `ai-secrets-line.ts`)
- `keySaved(by, token, owner)`, `keyDeleted(by, owner)`: in `owner=app` (như cũ) hoặc `owner=user:<id>`. Key người dùng: `KEY_SAVED owner=user:<id> by=<id> token=replaced|kept`, `KEY_DELETED owner=user:<id> by=<id>` (chỉ khi có hàng).
- `CHECK … key=app|user` (D-3). Dòng `STATE`, `NEEDS_REENTRY` lúc khởi động không đổi (chỉ key của app; số key người dùng không in, xem Ngoài phạm vi).
- Không bao giờ có token, đuôi che, model, base URL, host, dấu vân, id trong danh sách model. `userId` không phải bí mật (đã có ở `by=`).

### D-7. Trạng thái key cá nhân ở 073
- Lưu trữ: `not_set` | `set` ("Đã lưu") | `needs_reentry` ("Cần nhập lại": mất/khác/hỏng khoá chủ; dạng che + model + kiểu header vẫn hiện, như key của app 067 AC-12).
- Kết quả kiểm thử hiện trực tiếp, **không lưu** (như 068 Câu hỏi 10): 401 → "Key bị từ chối", 403 → "Không có quyền", 429 → "LiteLLM đang giới hạn tần suất".
- "Hỏng" (401/403 khi job dùng key) và "Tạm nghỉ" (429/hết budget, có thời hạn) → **078** (Câu hỏi 1). Lý do ở Phản biện 2.

### D-8. Fake + harness
- Không endpoint harness mới. Nhánh fake dùng `InMemoryMasterKeyStore` + `FakeAiGateway` sẵn có; `/__test__/reset` đã xoá `ai_key` (mọi chủ key). e2e tạo member bằng `/__test__/identity/*`.

### D-9. Yêu cầu cho designer (không phải thiết kế)
- **Chỗ:** khối mới trên `/account`, sau "Thông tin", trước "Đổi mật khẩu" (đề xuất; designer chốt). Cùng kiểu `section` + `h2 t-title-section` của trang; không thêm mục sidebar.
- **Nội dung khối "Key AI của bạn":** trạng thái (Chưa có / Đã lưu / Cần nhập lại) + dạng che + model + kiểu header + "Cập nhật"; ô token `type="password"`, `autocomplete="off"`, luôn trống, xoá sau khi lưu; ô model gõ tự do + "Lấy danh sách model" (token đang gõ, nếu trống thì key đã lưu) + danh sách gợi ý như 068; kiểu header (Bearer mặc định); Lưu; Xoá có hộp xác nhận (primitive `Dialog`); Kiểm thử key đã lưu (kết quả theo mã D-3 068, `modelListed=false` là cảnh báo).
- **Câu phân biệt:** "Đây là key của riêng bạn; LiteLLM tính chi tiêu vào key này. Không phải key của app." Trên trang của admin cũng hiện câu này (admin có thể có cả hai).
- **Câu giới hạn bảo mật** thường trực (như 068, viết cho người dùng): mã hoá khi lưu, chỉ hiện dạng che; người kiểm soát máy chủ vẫn lấy được key; HTTP trong LAN không mã hoá đường truyền.
- **Base URL của app:** không hiện URL. `appBaseUrl = not_set` → nút Kiểm thử và "Lấy danh sách model" vô hiệu kèm lý do "Admin chưa đặt địa chỉ LiteLLM của app; liên hệ admin" (vẫn cho lưu key); `needs_reentry` → "Admin cần nhập lại địa chỉ LiteLLM của app". Lỗi phía cấu hình app (`not_found`, `bad_response`, `unreachable/*`) gợi ý "báo admin", không gợi ý "kiểm tra base URL" (người dùng không sửa được).
- **Key dùng vào đâu:** một câu trung tính, không hứa tính năng chưa có (vd "Các tool AI của app dùng key này khi bạn gọi AI. Bản dịch của Issue Translator vẫn dùng key của app."). Chỗ dẫn sang hướng dẫn lấy key để trống cho 074.
- **Cần nhập lại:** Notice ở đầu khối; nhập lại token (model giữ sẵn) → Đã lưu.
- State: đang tải, lỗi tải khối (không làm hỏng phần đổi mật khẩu), đang lưu, đang kiểm thử (tối đa 15 giây), 720px, dark.
- Copy kết quả kiểm thử: tách phần dùng chung với `admin/ai-settings/ai-settings-copy.ts` (Phản biện 9).
- `data-testid` đề xuất (chốt ở design): `account-ai-key-block`, `account-ai-key-state` (`data-state`), `account-ai-key-masked`, `account-ai-key-model`, `account-ai-key-auth-header` (`data-value`), `account-ai-key-token-input`, `account-ai-key-model-input`, `account-ai-key-auth-header-bearer`, `account-ai-key-auth-header-x-api-key`, `account-ai-key-save`, `account-ai-key-error` (`data-error`), `account-ai-key-fetch-models`, `account-ai-key-model-suggestions`, `account-ai-key-models-message` (`data-result`), `account-ai-key-delete`, `account-ai-key-delete-dialog`, `account-ai-key-delete-confirm`, `account-ai-key-delete-cancel`, `account-ai-key-check-run`, `account-ai-key-check-result` (`data-result`, `data-status`, `data-reason`, `data-model-listed`), `account-ai-key-base-url-note` (`data-state`), `account-ai-key-reentry`, `account-ai-key-limitation`.

## Acceptance criteria
Quy ước: "admin" = phiên admin mặc định của harness; "mem1", "mem2" = hai member tạo qua harness identity (mem1 không được cấp tool nào trừ khi ghi rõ); `TOKEN1` = `sk-user1-0123456789abcdefWXYZ` (đuôi `WXYZ`), `TOKEN2` = `sk-user2-0123456789abcdefQRST`, `APPTOKEN` = `sk-app-0123456789abcdefAAAA`; `URL` = `https://litellm.corp-test.local`. "Không chứa bí mật" = chuỗi không chứa token nào ở trên, phần giữa `0123456789abcdef`, `URL`, host `litellm.corp-test.local`. "Base URL đã đặt" = admin đã `PUT /api/admin/ai-settings/base-url { baseUrl: URL }`.

```gherkin
Scenario: AC-1 Người dùng chưa có key
  Given base URL đã đặt, mem1 chưa có key
  When mem1 mở /account
  Then khối "Key AI của bạn" hiện trạng thái "Chưa có", câu phân biệt "không phải key của app" và câu giới hạn bảo mật
  And GET /api/account/ai-key (phiên mem1) trả 200 { key: { state: "not_set" }, appBaseUrl: "set" } kèm Cache-Control: no-store
  And trang không hiện URL, host hay dấu vân của base URL

Scenario: AC-2 Lưu key cá nhân lần đầu với model tên tuỳ ý
  Given base URL đã đặt
  When mem1 nhập TOKEN1, model "corp/Fast-Alias@2", bấm Lưu
  Then khối hiện "Đã lưu", dạng che "sk-…WXYZ", model "corp/Fast-Alias@2", kiểu header "Bearer", ô token trống lại
  And response và trang không chứa bí mật
  And GET /api/admin/ai-settings (admin) vẫn appKey = { state: "not_set" } (key cá nhân không thành key của app)

Scenario: AC-3 Token hoặc model sai dạng hiện lỗi tại chỗ, không lưu
  When mem1 lưu với token "sk-abc\r\nX-Evil: 1" (model "m1")
  Then lỗi invalid_token hiện tại khối, trạng thái vẫn "Chưa có", body lỗi không chứa token đã gửi
  When mem1 lưu với TOKEN1 và model "   "
  Then lỗi invalid_model, không lưu

Scenario: AC-4 Thay key: đổi model và kiểu header giữ token; đổi token đổi dạng che; cần token khi chưa có key
  Given mem1 chưa có key
  When mem1 lưu chỉ model "m1" (ô token trống)
  Then lỗi token_required, không lưu
  Given key của mem1 đã lưu (TOKEN1, "m1", Bearer)
  When mem1 đổi model "m2", chọn x-api-key, để trống ô token, bấm Lưu
  Then "sk-…WXYZ", model "m2", kiểu header "x-api-key"
  When mem1 nhập TOKEN2, bấm Lưu
  Then dạng che "sk-…QRST", kiểu header vẫn "x-api-key"

Scenario: AC-5 Xoá key có xác nhận
  Given key của mem1 đã lưu
  When mem1 bấm Xoá, bấm Huỷ trong hộp xác nhận
  Then key vẫn "Đã lưu"
  When mem1 bấm Xoá rồi xác nhận
  Then khối về "Chưa có"; DELETE lần nữa vẫn 200 { key: { state: "not_set" }, … }

Scenario: AC-6 Lấy danh sách model bằng token đang gõ, chưa lưu
  Given base URL đã đặt, gateway giả { models: ["m-b", "m-a"], acceptToken: TOKEN1 }, mem1 chưa có key
  When mem1 nhập TOKEN1 (chưa lưu), bấm "Lấy danh sách model"
  Then danh sách gợi ý "m-a", "m-b" (thứ tự code point); chọn "m-a" điền vào ô model
  And key của mem1 vẫn "Chưa có"; gateway nhận đúng 1 lần gọi với header Bearer

Scenario: AC-7 Kiểm thử key đã lưu: thành công và cảnh báo model không có trong danh sách
  Given base URL đã đặt, key của mem1 đã lưu (TOKEN1, model "m-a"), gateway { models: ["m-a"], acceptToken: TOKEN1 }
  When mem1 bấm Kiểm thử
  Then kết quả "Kết nối được" (data-result="ok", data-model-listed="true")
  Given gateway { models: ["m-z"], acceptToken: TOKEN1 }
  When mem1 bấm Kiểm thử
  Then kết quả cảnh báo (data-model-listed="false")

Scenario Outline: AC-8 Kiểm thử thất bại hiện mã phân loại
  Given base URL đã đặt, key của mem1 đã lưu, gateway <kịch bản>
  When mem1 bấm Kiểm thử
  Then account-ai-key-check-result có data-result="<result>"<thêm>, nội dung không chứa bí mật
  Examples:
    | kịch bản                         | result       | thêm                  |
    | { models: [], acceptToken: TOKEN2 } | key_rejected | , data-status="401"   |
    | { status: 403 }                  | access_denied | , data-status="403"  |
    | { status: 429 }                  | rate_limited | , data-status="429"   |
    | { unreachable: "tls_untrusted" } | unreachable  | , data-reason="tls_untrusted" |

Scenario: AC-9 Chưa đủ cấu hình: không gọi gateway
  Given admin chưa đặt base URL, mem1 đã lưu key
  Then GET /api/account/ai-key trả appBaseUrl "not_set"; nút Kiểm thử và "Lấy danh sách model" vô hiệu kèm lý do "admin chưa đặt"
  And POST /api/account/ai-key/check (phiên mem1, body {}) trả 200 { result: "base_url_not_set" }
  Given base URL đã đặt, mem1 chưa có key
  When POST /api/account/ai-key/check body {}
  Then 200 { result: "key_not_set" }
  And trong cả hai trường hợp gateway giả nhận 0 lần gọi

Scenario: AC-10 Không bao giờ dùng key của app hay của người khác
  Given base URL đã đặt, admin đã lưu key của app (APPTOKEN, model "app-m"), key của mem2 đã lưu (TOKEN2), mem1 chưa có key, gateway { models: ["x"], acceptToken: APPTOKEN }
  When mem1 POST /api/account/ai-key/check body {}
  Then 200 { result: "key_not_set" } và gateway nhận 0 lần gọi
  When mem1 PUT /api/account/ai-key { token: TOKEN1, model: "m1", owner: "app" } hoặc { …, userId: <id của mem2> }
  Then 400 { error: "invalid_input" }; key của app và key của mem2 không đổi
  When mem1 lưu TOKEN1 rồi GET /api/account/ai-key
  Then dạng che "sk-…WXYZ" (không phải của mem2 hay của app); phiên mem2 GET vẫn thấy "sk-…QRST"

Scenario: AC-11 Key cá nhân và key của app độc lập, kể cả với admin
  Given base URL đã đặt, radio provider = "anthropic-api" (key của app đã lưu)
  When admin lưu key cá nhân (TOKEN1, "m1") trên /account của mình
  Then /account của admin hiện "sk-…WXYZ"; /admin/ai-settings vẫn hiện key của app "sk-…AAAA"
  When admin xoá key cá nhân trên /account
  Then 200, key cá nhân về "Chưa có" (không bị chặn provider_in_use); key của app vẫn "Đã lưu"
  When mem1 lưu rồi xoá key cá nhân
  Then key của app không đổi

Scenario: AC-12 Mất khoá chủ → cần nhập lại
  Given key của mem1 đã lưu (TOKEN1, "m1", x-api-key)
  When khoá chủ bị mất (harness: master key lost)
  Then /account của mem1 hiện "Cần nhập lại" với dạng che "sk-…WXYZ", model "m1", kiểu header "x-api-key"; nút Kiểm thử báo cần nhập lại, không gọi gateway
  When mem1 nhập lại TOKEN1 (model giữ sẵn), bấm Lưu
  Then "Đã lưu"; kiểu header vẫn "x-api-key"

Scenario: AC-13 Quyền và hợp đồng HTTP
  Given không có phiên
  Then GET/PUT/DELETE /api/account/ai-key và POST …/check trả 401
  Given phiên mem1 (chưa được cấp tool nào)
  Then cả bốn route chạy được (200)
  And PUT/DELETE/POST không có content-type application/json → 415
  And body JSON cụt chứa TOKEN1, body "[]", authHeader "basic" → 400 { error: "invalid_input" }, không response 500, body không chứa bí mật
  And mọi response do handler trả có Cache-Control: no-store

Scenario: AC-14 Port giải credential theo người dùng
  Given base URL đã lưu (URL), key của app đã lưu (APPTOKEN), key của user 7 đã lưu (TOKEN1, "m1", x-api-key)
  When resolveForUser(7)
  Then { ok: true, credential: { token: TOKEN1, baseUrl: URL, model: "m1", authHeader: "x-api-key" } }
  And resolveForUser(8) (chưa có key) → { ok: false, reason: "key_not_set" } dù key của app đã lưu
  And chưa có base URL → base_url_not_set; khoá chủ mất → key_needs_reentry
  And userIdOfViewer("user:7") = 7; userIdOfViewer("app" | "local" | "user:0" | "user:07" | " user:7" | "user:7x") = null
  And userAiKeyOwner(7) = "user:7"

Scenario: AC-15 Niêm phong gắn chủ key, DB không có bản rõ
  Given key của user 7 và user 8 đã lưu vào app.db trên đĩa (thư mục tạm)
  When đọc toàn bộ byte của app.db (sau checkpoint WAL)
  Then không chứa TOKEN1, TOKEN2, phần giữa của token, kể cả dạng base64/base64url
  When hoán đổi sealed_token giữa hàng user:7 và user:8 (hoặc với hàng app)
  Then cả hai về "needs_reentry", resolveForUser trả key_needs_reentry (không bao giờ trả token của người khác)

Scenario: AC-16 Không lộ qua log
  When chạy lần lượt: mem1 lưu key, đổi model, thay token, xoá, gửi token sai, gửi JSON cụt chứa token, kiểm thử saved và form (ok, 401, unreachable)
  Then mọi dòng log (kể cả console.error) không chứa bí mật, đuôi che "WXYZ", model, dấu vân
  And có đúng các dòng: KEY_SAVED owner=user:<id mem1> by=<id mem1> token=replaced|kept, KEY_DELETED owner=user:<id mem1> by=<id mem1>, CHECK by=<id mem1> … key=user
  And dòng của key của app (067/068) không đổi ngoài phần nối cuối key=app ở CHECK

Scenario: AC-17 Không lộ qua response khác
  Given key của mem1 đã lưu
  When admin GET /api/admin/ai-settings, /api/admin/members, /api/status, /api/session; mem1 GET /api/session
  Then không body nào chứa bí mật hay đuôi che "WXYZ"
  And GET /api/admin/ai-settings giữ đúng dạng { baseUrl, appKey }

Scenario: AC-18 Bảng kiểm Windows (tay, máy công ty, LiteLLM thật)
  Given bản có 073 đã deploy, một member có virtual key LiteLLM riêng, admin đã đặt base URL
  When member mở /account từ một máy khác trong LAN, lưu key + model, bấm "Lấy danh sách model" và Kiểm thử
  Then kết quả "Kết nối được" (Cần kiểm chứng: /v1/models với virtual key của member trả danh sách giống key admin ở 064)
  And findstr TOKEN/host trong app.db, backups\*.db, logs\*.log không thấy
  And sau deploy bản kế, rollback, khởi động lại máy: key của member vẫn "Đã lưu"
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e (UI + `page.request`) | `e2e/specs/073-member-ai-key.spec.ts` |
| AC-2 | e2e | e2e ở trên |
| AC-3 | e2e (một ca mỗi lỗi) + unit (đã có ở 067: `ai-key.test.ts`) | e2e ở trên |
| AC-4 | e2e + unit (`saveKeyFor` theo chủ key) | e2e ở trên; `apps/app/src/contexts/ai-secrets/application/ai-secrets.test.ts` |
| AC-5 | e2e | e2e ở trên |
| AC-6 | e2e | e2e ở trên |
| AC-7 | e2e | e2e ở trên |
| AC-8 | e2e (4 ca) | e2e ở trên |
| AC-9 | e2e (UI + `page.request`, `aiGatewayCalls`) + unit | e2e ở trên; `apps/app/src/contexts/ai-secrets/application/check-ai-connection.test.ts` |
| AC-10 | e2e (`page.request`) + unit (`prepare` theo `keyOwner`) | e2e ở trên; `check-ai-connection.test.ts` |
| AC-11 | e2e | e2e ở trên |
| AC-12 | e2e (harness master key lost) | e2e ở trên |
| AC-13 | e2e (`page.request`) + bảng route + integration HTTP | e2e ở trên; `apps/app/src/server/api-route.test.ts`; `apps/app/src/server/ai/account-ai-key-api.test.ts` |
| AC-14 | unit | `apps/app/src/contexts/ai-secrets/domain/ai-key.test.ts`; `apps/app/src/contexts/ai-secrets/application/ai-secrets.test.ts` |
| AC-15 | integration (SQLite file thật + cipher thật) | `apps/app/src/contexts/ai-secrets/infrastructure/ai-secrets-at-rest.test.ts` |
| AC-16 | unit (dòng log) + integration HTTP (log recorder, `console.error` bị chặn) | `ai-secrets.test.ts`; `check-ai-connection.test.ts`; `account-ai-key-api.test.ts` |
| AC-17 | e2e (`page.request`) | e2e ở trên |
| AC-18 | bảng kiểm tay | `docs/spikes/diagnose.md` (mục "Kiểm kho bí mật AI", phần 073) |

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã thêm, draft 073): **Key AI cá nhân** (key của chủ `user:<id>`, trang Tài khoản), **Giải credential theo người dùng** (`UserAiCredentialSource.resolveForUser`), `userAiKeyOwner`, `userIdOfViewer`, **Khối Key AI của bạn** (UI `/account`). Sửa dòng "Chủ key".
- Aggregate / invariant / event: không aggregate mới, không bảng, không migration, không event. Invariant mới (đã ghi draft ở `docs/domain/bounded-contexts/ai-secrets.md`): người dùng chỉ đọc/ghi/xoá/kiểm thử key của chính mình (chủ key lấy từ phiên, không từ body); key cá nhân không bao giờ thay cho key của app và ngược lại; port cho tool không chọn được chủ `app`; `provider_in_use` chỉ áp cho key của app.
- Port mới: `UserAiCredentialSource` (application của ai-secrets; cài bằng `ResolveAiCredential`). Đổi: `CheckAiConnection` nhận chủ key; `SaveAppAiKey`/`DeleteAppAiKey` dùng lõi chung theo chủ key (hành vi key của app không đổi). `AiProvider`, `AiCredentialSource`, `AiGatewayModels` không đổi.
- Context map: sửa dòng Kho bí mật AI (đã sửa: 073 thêm route `/api/account/ai-key*` tool `app`, port `UserAiCredentialSource` cho tool khác qua composition root).
- ADR cần viết: **không** (lưu trữ, niêm phong, khoá chủ đã ở ADR-0040; 073 không thêm quyết định khó đảo ngược). Quy tắc dùng key cá nhân trong pool (đồng ý góp key, chủ key trên job) thuộc ADR của 075/076 (epic 11.10 mục 5).

## UI (nếu có)
_(Chờ GATE 2. Designer 2026-12-12.)_

- **Canvas:** https://claude.ai/artifact/FTKvaUb8vqTzmhzJov8Jxb (mới, "073 Key AI cá nhân"; design system "GH Issue Translator", đã cài `ds/gh-issue-translator/tokens.json`; artboard `<url>#artboard-<tên>`; `bt.css` = canvas 094 + một khối "073" mô phỏng `AccountPage.module.css`, `UserBlock.module.css`, `AiSettingsBlock.module.css`).
- **Artboard (10):** Main (đã lưu, kiểm thử ok, AC-2/AC-7) · NoKey (chưa có key, AC-1) · Reentry (cần nhập lại, AC-12) · BaseUrlUnset (admin chưa đặt base URL, AC-9) · CheckResults (mọi kết quả Kiểm thử: đang chạy, ok, model không có, 5 mã HTTP, bad_response, 8 lý do unreachable, app_error, 4 mã chặn) · FormStates (lỗi lưu, đang lưu, Lấy danh sách model: gợi ý, hơn 500, rỗng, chặn, thất bại) · OtherStates (hộp xác nhận xoá, lỗi xoá, đang tải, lỗi tải, base URL cần nhập lại) · Narrow720 · Dark · DarkParts.
- **Đọc code ngày 2026-12-12:** `/account` vẫn đúng như mục Hiện trạng (029: hai section, chưa đổi từ 087–094); copy/logic 068 ở `admin/ai-settings/ai-settings-copy.ts`, `ai-settings-logic.ts`, `AppKeyBlock.tsx`, `ConnectionCheckBlock.tsx`, `DeleteKeyConfirm.tsx`. Copy và testid của 068 không đổi.

### Bố cục
- **Vị trí (Câu hỏi 10 mặc định):** `section` thứ hai của `.body` trang `/account`, giữa "Thông tin" và "Đổi mật khẩu". Cùng kiểu với hai section kia: `section aria-labelledby` + `h2.t-title-section`, cột `gap` `--space-3`, **không** viền thẻ (khác 068 dùng `.block` có viền). `.body` giữ `max-width: var(--measure)`, `gap` `--space-8`. Không thêm mục sidebar; `sidebar-account` sáng như cũ.
- **Thứ tự trong khối** (`account-ai-key-block`, `data-state` = trạng thái key khi đã tải):
  1. Hàng đầu (`.head`: flex, `gap` `--space-2`, `wrap`): h2 "Key AI của bạn" · `StatusBadge` (`account-ai-key-state`, `data-state`; tone `neutral`/`ok`/`warning` như `stateTone` của 068) · khi có key: `Button secondary` "Xoá key" (`account-ai-key-delete`) đẩy phải (`margin-left: auto`). Không có điều kiện vô hiệu (không `provider_in_use`).
  2. Câu phân biệt + câu dùng vào đâu (`account-ai-key-intro`: hai `p.t-meta` `--ink-muted`). Chỗ cho link hướng dẫn lấy key của 074 nằm ngay sau, chưa vẽ.
  3. Khi `needs_reentry`: `Notice warning role="note"` (`account-ai-key-reentry`).
  4. Khi `appBaseUrl` ≠ `set`: `Notice warning role="note"` (`account-ai-key-base-url-note`, `data-state` = `not_set` | `needs_reentry`, có `id`). Đây là lý do chung: nút "Lấy danh sách model" và "Kiểm thử" `disabled` + `aria-describedby` trỏ vào nó. Không bao giờ có URL, host, dấu vân.
  5. Khi có key: `dl` dạng `facts` của trang Tài khoản (`dt.t-label` muted, `gap` `--space-2` `--space-6`): Key (dạng che `mono`, `account-ai-key-masked`; `needs_reentry` nối " · không giải mã được, cần nhập lại" màu `--status-warning`) · Model (`mono`, `account-ai-key-model`) · Kiểu header (`account-ai-key-auth-header`, `data-value`) · Cập nhật (`formatTime(updatedAt)`).
  6. `Notice` mặc định `role="note"` (`account-ai-key-limitation`): giới hạn bảo mật, luôn hiện (khi đã tải).
  7. Form (`account-ai-key-form`, `noValidate`, tối đa 560px, cột `gap` `--space-4`): giống hệt form của `AppKeyBlock` 068 (cùng CSS `AiSettingsBlock.module.css`: `.field`, `.row`, `.input.mono`, `.suggestions`, `.radios`): ô token `type="password"` `autocomplete="off"` `spellCheck=false`, luôn trống, xoá sau khi lưu (`account-ai-key-token-input`) + gợi ý theo trạng thái · ô model + `Button secondary` "Lấy danh sách model" cùng hàng (`account-ai-key-model-input`, `account-ai-key-fetch-models`) + gợi ý + dòng kết quả (`account-ai-key-models-message`, `data-result`, `data-tone`) + danh sách gợi ý (`account-ai-key-model-suggestions`, mỗi mục `button` `data-model`, `aria-pressed`, dấu ✓) · `fieldset` radio kiểu header (`account-ai-key-auth-header-bearer` / `-x-api-key`) + gợi ý · dòng lỗi `p.t-meta` `--status-failed` `role="alert"` (`account-ai-key-error`, `data-error`) · `Button primary` "Lưu key" (`account-ai-key-save`).
  8. Phần Kiểm thử (`div role="group"` `aria-labelledby` h3; kẻ trên 1px `--border-subtle`, padding-top `--space-4`): h3 `t-body-strong` "Kiểm thử key" · mô tả `t-meta` muted · `Button secondary` "Kiểm thử" (`account-ai-key-check-run`; khác 068 dùng primary, vì khối đã có nút chính "Lưu key") + "Tối đa 15 giây." khi chạy · `Notice role="status"` kết quả (`account-ai-key-check-result`, `data-result`, `data-status`, `data-reason`, `data-model-listed`), tone theo `checkResultView` của 068.
- **Luật trạng thái:**
  - Query riêng `GET /api/account/ai-key` (khoá query riêng, `refetchOnWindowFocus` như 068); query phiên không đổi. Đang tải: chỉ hàng đầu không badge + câu phân biệt + `account-ai-key-loading`. Lỗi tải: `Notice error role="alert"` (`account-ai-key-load-error`) + "Thử lại" (`account-ai-key-retry`). Section "Thông tin" và "Đổi mật khẩu" không bị ảnh hưởng.
  - Form dựng lại theo chữ ký key (như `keySignature` của 068): lưu/xoá xong → token trống, model + kiểu header theo giá trị mới, lỗi và gợi ý cũ bỏ. Kết quả Kiểm thử bỏ khi chữ ký key hoặc `appBaseUrl` đổi. Mặc định form: model + kiểu header đang lưu (`needs_reentry` cũng giữ), chưa có key thì trống + Bearer. Thân PUT: ô token trống → bỏ trường `token` (`appKeyBody`).
  - "Lấy danh sách model": ô token có chữ → `POST …/check { token, authHeader }`, trống → `{}` (key đã lưu). Vô hiệu chỉ khi đang lấy hoặc `appBaseUrl` ≠ `set`; chưa có key + ô trống vẫn bấm được, server trả `key_not_set` → dòng cảnh báo. Gõ token hay đổi kiểu header thì bỏ gợi ý cũ (như 068).
  - "Kiểm thử": luôn `POST …/check {}` (key đã lưu). Vô hiệu khi: `appBaseUrl` ≠ `set` (lý do là Notice ở mục 4, không hiện kết quả), hoặc key `not_set` / `needs_reentry` (hiện sẵn kết quả chặn `key_not_set` / `key_needs_reentry` dưới nút, như 068), hoặc đang chạy. Server vẫn trả mã chặn (cấu hình đổi giữa chừng) thì hiện kết quả chặn tương ứng.
  - Xoá: hộp `Dialog` (`account-ai-key-delete-dialog`, mẫu `DeleteKeyConfirm`): focus đầu ở "Huỷ", Escape/Huỷ đóng và trả focus về "Xoá key"; xác nhận → `DELETE {}`; 200 → đóng, khối về "Chưa có", focus về h2 của khối (nút Xoá đã mất). Lỗi → dòng `account-ai-key-delete-error` trong hộp.
  - Lưu: đang lưu thì nút "Đang lưu…" `disabled aria-busy`; lỗi → focus ô liên quan (`invalid_token`/`token_required` → ô token, `invalid_model` → ô model), ô `aria-invalid`, `aria-describedby` thêm id dòng lỗi.
  - Admin: `/account` của admin có cùng khối, cùng copy (câu "Không phải key của app" là đủ phân biệt với `/admin/ai-settings`).
- **720px** (Narrow720): sidebar hẹp sẵn có (029/049); khối không đổi bố cục (hàng ô model + nút chỉ xếp dọc dưới 600px theo CSS 068; `facts` một cột dưới 600px).
- **Theme tối:** chỉ token (Dark, DarkParts). Cặp màu dùng lại 068/089 (`--status-warning` trên `--status-warning-bg`, `--ai` trên `--ai-soft` ở gợi ý đang chọn), đều ≥ 4.5:1 theo giá trị token (ước, chưa đo bằng công cụ).

### Copy chính xác
Cột "Nguồn": **chung 068** = chuỗi đã có trong `ai-settings-copy.ts`, tách sang file copy dùng chung và cả hai nơi đọc cùng một hằng (068 không đổi chữ nào); **riêng 073** = chuỗi mới, đặt trong copy của `identity/`.

| Chỗ | Copy | Nguồn |
|---|---|---|
| Tiêu đề khối | "Key AI của bạn" | riêng 073 |
| Badge trạng thái | "Chưa có" · "Đã lưu" · "Cần nhập lại" | chung 068 (`key.states`) |
| Câu phân biệt (`account-ai-key-intro`, câu 1) | "Đây là key của riêng bạn; LiteLLM tính chi tiêu vào key này. Không phải key của app." | riêng 073 (D-9) |
| Câu dùng vào đâu (câu 2) | "Các tool AI của app dùng key này khi bạn gọi AI. Bản dịch của Issue Translator vẫn dùng key của app." | riêng 073 (D-9) |
| Notice cần nhập lại | tiêu đề "Cần nhập lại key" · thân "App không giải mã được key đã lưu vì khoá chủ đã mất hoặc không khớp. Dán lại key ở ô bên dưới rồi lưu; model và kiểu header giữ nguyên. Kiểm thử chỉ chạy lại sau khi nhập lại." | riêng 073 (tiêu đề trùng chữ `reentryTitleKey` 068) |
| Notice base URL `not_set` | "Admin chưa đặt địa chỉ LiteLLM của app; liên hệ admin. Bạn vẫn lưu được key, nhưng chưa kiểm thử hay lấy danh sách model được." | riêng 073 |
| Notice base URL `needs_reentry` | "Admin cần nhập lại địa chỉ LiteLLM của app; liên hệ admin. Bạn vẫn lưu được key, nhưng chưa kiểm thử hay lấy danh sách model được." | riêng 073 |
| Notice giới hạn | tiêu đề "Giới hạn của việc mã hoá" · thân "Key được mã hoá khi lưu và chỉ hiện lại ở dạng che. Nhưng server phải giải mã được key để gọi LiteLLM, nên người kiểm soát máy chủ của app vẫn lấy được key. Mã hoá khi lưu cũng không bảo vệ key lúc gửi qua HTTP trong mạng LAN." | riêng 073 (tiêu đề trùng chữ 068) |
| Nhãn facts | "Key" · "Model" · "Kiểu header" · "Cập nhật" · đuôi " · không giải mã được, cần nhập lại" · giá trị "Bearer" / "x-api-key" | chung 068 |
| Nhãn ô token | "Key" / "Key mới" / "Nhập lại key" (chưa có / đã lưu / cần nhập lại) | chung 068 |
| Gợi ý ô token | "Dán virtual key LiteLLM (thường bắt đầu bằng sk-). Sau khi lưu, ô được xoá trống." / "Để trống để giữ key đang lưu, chỉ đổi model hoặc kiểu header." / "Key đã lưu không giải mã được nữa, cần dán lại key." | chung 068 |
| Ô model | nhãn "Model" · placeholder "vd. claude-sonnet-4-5" · gợi ý "Gõ tên model hoặc alias của key. “Lấy danh sách model” dùng key đang nhập ở trên, nếu trống thì dùng key đã lưu." · nút "Lấy danh sách model" / "Đang lấy…" · nhãn danh sách "Model LiteLLM trả về" | chung 068 |
| Kiểu header | legend "Kiểu header xác thực" · "Bearer (Authorization)" · "x-api-key" · gợi ý "Mặc định Bearer. Chỉ đổi khi LiteLLM của bạn yêu cầu x-api-key." | chung 068 |
| Nút | "Lưu key" / "Đang lưu…" · "Xoá key" | chung 068 |
| Đang tải / lỗi tải | "Đang tải key AI…" · tiêu đề "Không tải được key AI" · thân "Kiểm tra app còn chạy rồi thử lại." · nút "Thử lại" | riêng 073 (thân + nút trùng chữ 068) |
| Lỗi lưu `invalid_token` | "Key không hợp lệ: cần 8–512 ký tự ASCII in được, không có khoảng trắng." | chung 068 |
| Lỗi lưu `invalid_model` | "Nhập model (1–200 ký tự, không có ký tự điều khiển)." | chung 068 |
| Lỗi lưu `token_required` | chưa có key: "Nhập key để lưu." · cần nhập lại: "Key cần nhập lại: dán key rồi lưu." | chung 068 |
| Lỗi lưu `secret_store_unavailable` | "Không ghi được kho bí mật của app (đĩa hoặc quyền thư mục). Thử lại; nếu vẫn lỗi, báo admin." | riêng 073 (068 bảo xem log, người dùng không xem được) |
| Lỗi lưu khác (`invalid_input`, mạng, 5xx lạ; `data-error` = mã hoặc `network`) | "Không lưu được key, hãy thử lại." | chung 068 |
| Hộp xoá | tiêu đề "Xoá key của bạn?" · thân "Sau khi xoá, các tool AI của app không gọi được LiteLLM bằng key của bạn nữa cho tới khi bạn lưu key mới. Key của app không bị ảnh hưởng. Không hoàn tác được: muốn dùng lại phải dán lại key." · "Xoá key" · "Huỷ" · lỗi "Không xoá được key, hãy thử lại." | riêng 073 (hai nút trùng chữ 068) |
| Phần Kiểm thử | h3 "Kiểm thử key" · mô tả "Gọi danh sách model của LiteLLM (GET /v1/models) bằng key đã lưu của bạn. Không tốn token, không lưu kết quả." · "Kiểm thử" / "Đang kiểm thử…" · "Tối đa 15 giây." | riêng 073: h3, mô tả · chung 068: nút, đang chạy, ghi chú |
| Kết quả `ok` | tiêu đề "Kết nối được" · "LiteLLM trả về {count} model, có model của key ({model})." hoặc "LiteLLM trả về {count} model." · dòng cuối "Kiểm thử lúc HH:mm." · count > 500: "hơn 500" | chung 068 |
| Kết quả `ok`, `modelListed=false` (tone warning) | tiêu đề "Kết nối được, nhưng model của key không có trong danh sách" · "LiteLLM trả về {count} model, không có {model}. Lần gọi model có thể bị từ chối (403): kiểm tra tên model ở ô Model bên trên." · 0 model: "LiteLLM không trả về model nào cho key này. Lần gọi model có thể bị từ chối (403): kiểm tra quyền của key với người quản lý LiteLLM." | tiêu đề, câu 0 model: chung 068 · câu có {model}: riêng 073 |
| `key_rejected` | tiêu đề "Key bị từ chối (401)" · "LiteLLM không nhận key này. Kiểm tra key còn hạn và đúng, rồi dán lại key và lưu." | tiêu đề chung 068 · thân riêng 073 |
| `access_denied` | tiêu đề "Không có quyền (403)" · "LiteLLM nhận key nhưng không cho xem danh sách model. Hỏi người quản lý LiteLLM về quyền của key." | chung 068 |
| `not_found` | tiêu đề "Không tìm thấy API của LiteLLM ({status})" · "Địa chỉ LiteLLM của app có thể sai đường dẫn. Báo admin." | tiêu đề chung 068 · thân riêng 073 |
| `rate_limited` | tiêu đề "LiteLLM đang giới hạn tần suất (429)" · "Đợi một lúc rồi kiểm thử lại." | chung 068 |
| `gateway_error` | tiêu đề "LiteLLM trả lỗi (HTTP {status})" · "Lỗi phía LiteLLM hoặc proxy. Thử lại sau; nếu vẫn lỗi, báo người quản lý LiteLLM." | chung 068 |
| `bad_response` | tiêu đề "Địa chỉ không trả về danh sách model của LiteLLM" · "Có phản hồi nhưng sai dạng, có thể bị chuyển hướng sang trang đăng nhập hoặc proxy. Báo admin kiểm tra địa chỉ LiteLLM của app." | tiêu đề chung 068 · thân riêng 073 |
| `unreachable` · `tls_untrusted` | tiêu đề "Không kết nối được tới LiteLLM" · "Máy chạy app không tin chứng chỉ TLS của LiteLLM (thường do CA nội bộ của công ty). Báo admin." | tiêu đề chung 068 · thân riêng 073 (không có dòng "Chi tiết: pnpm -s litellm-check") |
| `unreachable` · `tls_hostname` | tiêu đề "Không kết nối được tới LiteLLM" · "Tên máy trong chứng chỉ TLS không khớp với địa chỉ LiteLLM của app. Báo admin." | tiêu đề chung 068 · thân riêng 073 (không có dòng "Chi tiết: pnpm -s litellm-check") |
| `unreachable` · `tls_expired` | tiêu đề "Không kết nối được tới LiteLLM" · "Chứng chỉ TLS của LiteLLM đã hết hạn hoặc chưa có hiệu lực. Báo admin." | tiêu đề chung 068 · thân riêng 073 (không có dòng "Chi tiết: pnpm -s litellm-check") |
| `unreachable` · `dns` | tiêu đề "Không kết nối được tới LiteLLM" · "Máy chạy app không tìm thấy tên máy của LiteLLM. Báo admin." | tiêu đề chung 068 · thân riêng 073 (không có dòng "Chi tiết: pnpm -s litellm-check") |
| `unreachable` · `refused` | tiêu đề "Không kết nối được tới LiteLLM" · "LiteLLM từ chối kết nối từ máy chạy app. Báo admin." | tiêu đề chung 068 · thân riêng 073 (không có dòng "Chi tiết: pnpm -s litellm-check") |
| `unreachable` · `reset` | tiêu đề "Không kết nối được tới LiteLLM" · "Kết nối từ máy chạy app bị ngắt giữa chừng, thường do proxy hoặc tường lửa. Báo admin." | tiêu đề chung 068 · thân riêng 073 (không có dòng "Chi tiết: pnpm -s litellm-check") |
| `unreachable` · `timeout` | tiêu đề "Không kết nối được tới LiteLLM" · "Quá 15 giây không có phản hồi từ LiteLLM. Thử lại; nếu vẫn lỗi, báo admin." | tiêu đề chung 068 · thân riêng 073 (không có dòng "Chi tiết: pnpm -s litellm-check") |
| `unreachable` · `network` | tiêu đề "Không kết nối được tới LiteLLM" · "Lỗi mạng không rõ loại giữa máy chạy app và LiteLLM. Báo admin." | tiêu đề chung 068 · thân riêng 073 (không có dòng "Chi tiết: pnpm -s litellm-check") |
| `app_error` (mạng, 5xx lạ, `invalid_input`, `invalid_token` của nút Kiểm thử) | tiêu đề "Không kiểm thử được" · "App không phản hồi. Kiểm tra app còn chạy rồi thử lại." | chung 068 |
| Kiểm thử chặn `base_url_not_set` | "Admin chưa đặt địa chỉ LiteLLM của app; liên hệ admin." | riêng 073 |
| Kiểm thử chặn `base_url_needs_reentry` | "Admin cần nhập lại địa chỉ LiteLLM của app; liên hệ admin." | riêng 073 |
| Kiểm thử chặn `key_not_set` | "Lưu key của bạn trước khi kiểm thử." | riêng 073 |
| Kiểm thử chặn `key_needs_reentry` | "Key cần nhập lại trước khi kiểm thử." | riêng 073 |
| Danh sách model ok | "LiteLLM trả về {n} model. Chọn một model hoặc gõ tên khác." · hơn 500: "LiteLLM trả về hơn 500 model; chỉ hiện 500 model đầu theo thứ tự chữ. Gõ tên nếu không thấy model cần dùng." · 0 model (warning): "LiteLLM không trả model nào cho key này. Gõ tên model rồi lưu." | chung 068 |
| Danh sách model chặn `base_url_not_set` (warning) | "Admin chưa đặt địa chỉ LiteLLM của app; chưa lấy được danh sách model." | riêng 073 |
| Danh sách model chặn `base_url_needs_reentry` (warning) | "Admin cần nhập lại địa chỉ LiteLLM của app; chưa lấy được danh sách model." | riêng 073 |
| Danh sách model chặn `key_not_set` (warning) | "Nhập key ở ô trên để lấy danh sách model." | chung 068 |
| Danh sách model chặn `key_needs_reentry` (warning) | "Key đã lưu cần nhập lại: dán key ở ô trên để lấy danh sách model." | chung 068 |
| Danh sách model thất bại từ gateway | đậm "Không lấy được danh sách model: {tiêu đề kết quả, viết thường đầu câu}." + thân của kết quả đó ở bảng trên (bản 073) · `invalid_token`: câu lỗi `invalid_token` · app không phản hồi: "Không lấy được danh sách model: app không phản hồi. Thử lại." | khung chung 068 |

### data-testid
- **Theo D-9 (giữ nguyên tên):** `account-ai-key-block`, `account-ai-key-state` (`data-state`), `account-ai-key-masked`, `account-ai-key-model`, `account-ai-key-auth-header` (`data-value`), `account-ai-key-token-input`, `account-ai-key-model-input`, `account-ai-key-auth-header-bearer`, `account-ai-key-auth-header-x-api-key`, `account-ai-key-save`, `account-ai-key-error` (`data-error`), `account-ai-key-fetch-models`, `account-ai-key-model-suggestions`, `account-ai-key-models-message` (`data-result`), `account-ai-key-delete`, `account-ai-key-delete-dialog`, `account-ai-key-delete-confirm`, `account-ai-key-delete-cancel`, `account-ai-key-check-run`, `account-ai-key-check-result` (`data-result`, `data-status`, `data-reason`, `data-model-listed`), `account-ai-key-base-url-note` (`data-state`), `account-ai-key-reentry`, `account-ai-key-limitation`.
- **Mới (đề xuất):** `account-ai-key-intro` (câu phân biệt, cho AC-1), `account-ai-key-form`, `account-ai-key-loading`, `account-ai-key-load-error`, `account-ai-key-retry`, `account-ai-key-delete-error` (`data-error`); thuộc tính thêm: `data-state` trên `account-ai-key-block`, `data-tone` trên `account-ai-key-models-message`, `data-model` + `aria-pressed` trên mỗi nút gợi ý (như 068).
- **Giữ nguyên:** `account-page`, `account-username`, `account-role`, `account-password-*`, `account-current-password`, `account-new-password*`, `sidebar-account` (029/030); mọi `ai-*` của 068.

### Làm rõ so với AC / spec (designer)
1. Vị trí khối: giữa "Thông tin" và "Đổi mật khẩu" (Câu hỏi 10); khối là section không viền như trang, phần bên trong theo dáng 068. Facts dùng kiểu `dt.t-label` của trang Tài khoản, không kiểu `t-meta` của 068. — không đổi API.
2. "Kiểm thử" luôn gửi `{}` (key đã lưu); token đang gõ chỉ dùng cho "Lấy danh sách model". Đúng D-9 ("Kiểm thử key đã lưu"), AC-7/AC-8 dùng key đã lưu. — không đổi API.
3. `appBaseUrl` ≠ `set`: một Notice làm lý do chung cho hai nút (AC-9 "kèm lý do 'admin chưa đặt'": chuỗi "Admin chưa đặt địa chỉ LiteLLM của app; liên hệ admin."), không lặp kết quả chặn dưới nút Kiểm thử. Key `not_set`/`needs_reentry` thì hiện kết quả chặn dưới nút như 068 (AC-12 "nút Kiểm thử báo cần nhập lại"). — không đổi API.
4. "Lấy danh sách model" không vô hiệu khi chưa có key (người dùng gõ token rồi bấm, AC-6); ô trống thì server trả `key_not_set` → dòng cảnh báo, gateway không bị gọi. — không đổi API.
5. Nút "Kiểm thử" dùng `secondary` (068: `primary`) vì cùng khối với "Lưu key". — không đổi API.
6. Tách copy dùng chung: `checkResultView`, `modelsMessageView`, `gatewayFailureCopy`, `blockedCheckView`, `keyErrorMessage` trong `ai-settings-logic.ts` đang đọc thẳng `copy` của 068; cần nhận bộ copy theo nơi dùng (chung + phần ghi đè của 073 cho `key_rejected`, `not_found`, `bad_response`, `unreachable/*`, câu model không có, mã chặn, `secret_store_unavailable`). 068 phải ra đúng chuỗi cũ (test 068 giữ xanh). — không đổi API.
7. Copy riêng 073 bỏ mọi chỗ bảo người dùng sửa base URL, cấu hình CA/proxy, khởi động lại app hay xem log (người dùng không làm được), thay bằng "Báo admin". Bỏ dòng "Chi tiết: chạy pnpm -s litellm-check…". `gateway_error`, `access_denied`, `rate_limited` giữ câu 068 (lỗi phía LiteLLM, không phải cấu hình app). — không đổi API.
8. Câu giới hạn bảo mật viết cho key cá nhân (không nhắc base URL), cùng ý 068 (D-9). — không đổi API.
9. Xoá thành công: focus về h2 của khối (nút "Xoá key" đã mất); 068 trả focus về nút vì nút còn. — không đổi API.
10. Lỗi tải khối là query riêng; không chặn hay ẩn section "Đổi mật khẩu" (D-9). — không đổi API.
11. Hiện trạng spec khớp code hiện tại: `AccountPage.tsx` vẫn hai section (029), 087–094 không đổi `/account` hay copy/testid 068. Không có điểm lệch cần sửa spec. — không đổi API.

### Thêm ngoài AC (đề xuất, chờ GATE 2)
1. Câu thứ hai trong Notice base URL: "Bạn vẫn lưu được key, nhưng chưa kiểm thử hay lấy danh sách model được." (nói rõ Câu hỏi 8).
2. Notice cần nhập lại có thân riêng (model và kiểu header giữ nguyên).
3. Dòng "Cập nhật" trong facts (như 068).
4. h3 "Kiểm thử key" + câu mô tả.
5. Câu thân hộp xoá có "Key của app không bị ảnh hưởng."; dòng lỗi xoá `account-ai-key-delete-error`.
6. Trạng thái đang tải / lỗi tải + nút Thử lại của khối.
7. Testid mới ở mục data-testid; chỗ trống cho link 074 sau câu phân biệt.

Token thiếu: không. Primitive mới: không (`Notice`, `StatusBadge`, `Button`, `Dialog` sẵn có; CSS form dùng lại `AiSettingsBlock.module.css` hoặc tách sang chỗ chung).

## Ngoài phạm vi
- Trạng thái "hỏng" (401/403 khi job dùng key) và "tạm nghỉ" (429/hết budget, có thời hạn) → 078 (D-7, Câu hỏi 1).
- Hướng dẫn lấy key bằng Markdown trên trang Tài khoản → 074.
- Góp key vào pool, đồng ý trả tiền cho bản dịch chung, dùng key member cho job dịch, hành vi khi radio = CLI → 075/076/079.
- Bộ gọi AI theo người dùng dựng sẵn ở composition root (gọi provider bằng `resolveForUser`) → tool đầu tiên dùng (095) (Câu hỏi 2).
- Admin xem/xoá key của member (màn Thành viên), số key người dùng trong dòng `STATE` hay `/status` (Câu hỏi 4).
- Base URL theo người dùng (bỏ theo quyết định (i)); hiện base URL cho member dưới mọi dạng.
- Lưu/hiện "kết quả kiểm thử gần nhất"; giới hạn tần suất kiểm thử (Câu hỏi 5).
- Xoá key khi tài khoản bị khoá hay hạ vai trò (không có xoá tài khoản; key ở yên, không ai dùng khi người đó không đăng nhập được).
- Chủ đề đẩy cho trang Tài khoản.

## Câu hỏi mở
Mỗi câu kèm **phương án mặc định đề xuất** (orchestrator có uỷ quyền chọn mặc định).
- [ ] 1. "Hỏng" và "tạm nghỉ" làm ở 073 hay để 078? **Mặc định: để 078.** 073 có "Chưa có / Đã lưu / Cần nhập lại" + kết quả kiểm thử trực tiếp (401 hiện "Key bị từ chối" ngay). Lý do: hai trạng thái này do job nền ghi nhận khi người dùng không có mặt; "tạm nghỉ" cần thời hạn do admin đặt và pool để đổi key, chưa có ở 073. Phương án khác: lưu "hỏng" khi kiểm thử trả 401 (thêm cột + migration, xoá cờ khi thay key/kiểm thử ok).
- [ ] 2. 073 có dựng sẵn bộ gọi AI theo người dùng (composition root: `resolveForUser` + `AnthropicApiProvider`) cho tool khác không? **Mặc định: không**; 073 giao port `UserAiCredentialSource.resolveForUser(userId)` + `userIdOfViewer` + công thức ở bounded context; 095 dựng bộ gọi theo nhu cầu của nó (schema, timeout, huỷ). Lý do: tránh code không người dùng, không khoá được bằng e2e.
- [ ] 3. Port giải credential theo người dùng có xét radio 071 không? **Mặc định: không** (radio là cách job dịch của app gọi model; người dùng không có `claude -p`; tool dùng key cá nhân luôn đi LiteLLM). Hành vi pool khi radio = CLI vẫn là việc của 076 (epic 11.6).
- [ ] 4. Admin có xem trạng thái/xoá key cá nhân của member ở 073 không? **Mặc định: không** (để 075/078, nơi admin cần thấy pool và key lỗi). Admin chỉ quản lý key cá nhân của chính mình trên `/account`.
- [ ] 5. Giới hạn tần suất "Kiểm thử"/"Lấy danh sách model" cho người dùng? **Mặc định: không** (base URL cố định của app, người dùng trong LAN gọi thẳng LiteLLM được nên app không phải oracle mạnh hơn; mỗi lần có dòng `CHECK by=`). Thêm nếu log cho thấy lạm dụng.
- [ ] 6. Ai dùng được khối key: mọi tài khoản đã đăng nhập (tool `app`) hay chỉ người được cấp tool có AI? **Mặc định: mọi tài khoản đã đăng nhập** (chưa có tool AI nào cho member; worklog sẽ cấp quyền riêng của nó; key không tốn gì khi không dùng).
- [ ] 7. Người dùng chọn được kiểu header (Bearer / `x-api-key`) như key của app? **Mặc định: có**, cùng dạng phụ như 068 (cùng API, 064 thấy cả hai chạy). Cắt (luôn `bearer`) nếu phình (Phản biện 11 mục b).
- [ ] 8. Cho lưu key khi admin chưa đặt base URL? **Mặc định: có** (lưu không cần base URL; kiểm thử và lấy danh sách model vô hiệu kèm lý do "admin chưa đặt").
- [ ] 9. Làm 073 trước điều kiện mở cổng M2a "radio API chạy thật […] ngày" (epic 11.4, chưa điền số)? **Mặc định: có, theo uỷ quyền campaign**; 073 không chạm job dịch (key member chưa dùng cho dịch tới 076), cổng M2a vẫn áp trước 075/076. Ghi vào Workflow log khi GATE 1.
- [ ] 10. Vị trí khối trên `/account`: giữa "Thông tin" và "Đổi mật khẩu"? **Mặc định: có** (designer chốt).
- [ ] 11. Nếu vượt cỡ M: tách 073a (domain/application/port/HTTP + e2e qua `page.request`) / 073b (khối web + e2e UI)? **Mặc định: không tách**; cắt theo thứ tự ở Phản biện 11 trước.

## Kế hoạch implement
(Mỗi bước một commit `feat(ai-secrets): … (073)` / `feat(account): … (073)`, kiểm bằng test của bước; `pnpm typecheck` xanh sau mỗi bước.)
1. **Domain** `contexts/ai-secrets/domain/ai-key.ts`: `userAiKeyOwner`, `userIdOfViewer` (AC-14 phần thuần).
2. **Application:** lõi `saveKeyFor(owner, …)` dùng chung cho `SaveAppAiKey` và `SaveUserAiKey`; `DeleteUserAiKey`, `GetUserAiKey` (`AccountAiKeyView`, `appBaseUrl` chỉ trạng thái); port `user-ai-credential-source.port.ts` cài bằng `ResolveAiCredential`; `CheckAiConnection` nhận `keyOwner` (app giữ nguyên hành vi); dòng log `owner=` + `key=` ở `ai-secrets-line.ts`. Test: AC-4, AC-9, AC-10, AC-14, AC-16 phần dòng; test 067/068/072 của key app vẫn xanh (chỉ sửa kỳ vọng dòng `CHECK` thêm ` key=app`).
3. **Infrastructure:** test at-rest AC-15 (thêm hàng `user:7`, `user:8`, hoán đổi giữa người dùng và với `app`). Không đổi adapter, không migration.
4. **Composition root:** lắp `SaveUserAiKey`, `DeleteUserAiKey`, `GetUserAiKey`, `UserAiCredentialSource` (xuất ra `Deps` để tool sau dùng), `CheckAiConnection` dùng chung.
5. **HTTP:** `server/ai/account-ai-key-api.ts` (`registerAccountAiKeyApi(api, deps)`), một dòng trong `server/app.ts`; bảng `api-route.test.ts` (4 route, tool `app`: `read`, `self`×3); `account-ai-key-api.test.ts` (AC-13, AC-16 phần HTTP: JSON cụt, `console.error`, `Cache-Control`, trường thừa `owner`/`userId`). Sau bước này phần `page.request` của e2e xanh.
6. **Web:** khối mới trong `apps/app/web/src/app/identity/` (component khối, `api.ts` thêm 4 hàm, logic + test copy cho mọi mã lỗi/kết quả/`appBaseUrl`); tách copy kết quả kiểm thử dùng chung với `admin/ai-settings/` (không đổi copy/testid của 068). Theo UI đã chốt ở bước design. Sau bước này e2e 073 xanh.
7. **Docs:** `docs/operations/README.md` (mục Kho bí mật AI: key cá nhân, mất khoá chủ → mọi người dùng nhập lại; dòng `KEY_SAVED owner=user:<id>`, `CHECK … key=` trong bảng log), `docs/spikes/diagnose.md` (bảng kiểm AC-18), `apps/app/src/CLAUDE.md` (bản đồ thư mục: `server/ai/account-ai-key-api.ts`), `docs/domain/bounded-contexts/ai-secrets.md` + `context-map.md` (bỏ chữ "draft 073"), `docs/product/tools/worklog-assistant/roadmap.md` không đổi (095 đọc công thức ở bounded context).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-11 | analyst: spec draft, 18 AC, 11 câu hỏi mở kèm mặc định, Cần UI: có; thêm thuật ngữ (draft) vào ubiquitous language, ghi port/invariant/use case (draft 073) vào `bounded-contexts/ai-secrets.md` và context map; không ADR |
| GATE 1 | 2026-12-12 | orchestrator duyệt theo quyền uỷ campaign worklog-usable (user: "cứ làm tới 073 luôn"): chọn mặc định cả 11 câu hỏi mở. Câu hỏi 9: làm 073 trước điều kiện "radio API chạy thật N ngày" của cổng M2a, vì 073 không chạm job dịch; cổng M2a vẫn áp trước 075/076. Không tách 073a/073b. |
| 2 Design | 2026-12-12 | designer: canvas https://claude.ai/artifact/FTKvaUb8vqTzmhzJov8Jxb (10 artboard), mục UI trong spec; 11 điểm làm rõ, không đổi API; copy và testid của 068 giữ nguyên, logic kết quả kiểm thử 068 nhận bộ copy theo nơi dùng |
| GATE 2 | 2026-12-12 | orchestrator duyệt theo quyền uỷ: nhận cả 11 điểm làm rõ và các phần thêm ngoài AC. |
