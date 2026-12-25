# 178 — Gỡ workspace (178b)

- Trạng thái: done
- Tool: slack-catchup
- Context: catchup (kết nối Slack, tạo memo)
- Cần UI: có (178f)
- Phần: 178b (backend, API): AC-1 tới AC-5. 178f (hộp xác nhận gỡ ở Cài đặt Slack): AC-6 tới AC-10. Nhãn "workspace đã gỡ" làm ở 177f (D-16), khung memo bị dừng ở 176f (AC-22, AC-24); lộ trình `docs/product/tools/slack-catchup/roadmap.md`

## User story
Là admin, khi công ty thôi dùng một workspace Slack trong tool, tôi muốn gỡ nó một lần là xong: không ai đọc tiếp được, không token nào nằm lại, còn memo đã làm thì chủ của nó vẫn đọc được.

## Hành trình
1. Ở cấu hình, admin bấm gỡ một workspace. Hộp xác nhận nói trước: bao nhiêu người đang kết nối, có memo nào đang chạy sẽ bị dừng, memo cũ được giữ, token trên Slack phải tự thu hồi.
2. Xác nhận: workspace biến khỏi danh sách, token của mọi người ở đó mất khỏi app, memo đang chạy có channel ở đó dừng ngay.
3. Chủ memo bị dừng thấy lý do "workspace đã gỡ" chứ không phải tự nhiên mất.
4. Memo cũ mở ra như trước, channel thuộc workspace đó có nhãn "workspace đã gỡ". Chủ memo tự xoá khi không cần.

**Bổ sung 178f.** Vai: admin, đang ở "Cài đặt Slack", bấm "Xoá" ở dòng workspace. Màn dùng chữ "Xoá" như 173, tài liệu gọi là gỡ.
- **Biết đã xong:** dòng workspace mất, câu báo ngay trên danh sách nói đã xoá gì và việc còn lại (nhắn mọi người thu hồi token trên Slack).
- **Khi lỗi:** hộp còn mở, nói chưa xoá được, bấm lại được.
- **Dễ sai:** tưởng xoá token ở app là token hết tác dụng; không biết memo của người khác bị dừng; hộp mở từ lâu nên số liệu đã cũ.

## Acceptance criteria

```gherkin
Scenario: AC-1 Gỡ khi đã xác nhận
  When admin DELETE workspace với { confirmed: true }
  Then workspace và kết nối của mọi người ở đó bị xoá hẳn trong cùng một transaction; workspace khác và kết nối của nó giữ nguyên
  And không gọi Slack; lỗi giữa chừng thì không mất gì và không memo nào bị dừng
  And id không có hoặc sai dạng: 404 workspace_not_found

Scenario: AC-2 Chưa xác nhận
  Given còn người kết nối, hoặc còn memo đang chạy có channel ở đó
  When DELETE không thân, {} hoặc { confirmed: false }
  Then 409 workspace_in_use, không xoá gì, memo chạy tiếp
  And không còn ai kết nối và không memo nào chạy: xoá luôn như 173
  And cấu hình cho biết trước số người kết nối và có memo đang chạy hay không

Scenario: AC-3 Memo đang chạy
  Then memo đang chạy của bất kỳ ai có channel ở workspace đó dừng ngay cả memo, kể cả khi nó còn channel ở workspace khác
  And trạng thái cancelled, reason = workspace_removed; bỏ nội dung, giữ số đo gọi AI; chủ memo nhận tín hiệu; memo mới tạo được liền
  And memo không có channel ở đó thì chạy tiếp
  And memo còn ở bước kiểm: bị từ chối workspace_not_found, không tạo memo, không đọc tin

Scenario: AC-4 Memo đã lưu
  Then nội dung, link tin gốc, tên workspace giữ nguyên; chỉ chủ đọc và xoá được như 177
  And channel ở workspace đã gỡ có workspaceRemoved = true, tính lúc đọc
  And thêm lại đúng host đó là một workspace mới: phải dán token lại, memo cũ vẫn mang nhãn

Scenario: AC-5 Quyền và không lộ
  Then chỉ admin gỡ được (member 403, chưa đăng nhập 401); response chỉ có số người, không nói là ai, không nói memo của ai
  And log chỉ có mã, số, userId, id workspace, id memo; mọi response no-store
```

### Giao diện (178f)
Câu chữ ở mục "UI (178f)". "Có thứ sẽ mất" nghĩa là `connections > 0` hoặc `memoRunning = true`.

```gherkin
Scenario: AC-6 Không có gì sẽ mất: hộp đơn giản
  Given chưa ai kết nối ở workspace và không memo nào đang đọc ở đó
  When bấm "Xoá"
  Then hộp, cách huỷ và kết quả y như 173 AC-16; request không có confirmed: true

Scenario Outline: AC-7 Có thứ sẽ mất: hộp hậu quả
  Given workspace có <kết nối> và <memo>
  When bấm "Xoá"
  Then hộp nói <phải nói>; luôn nói memo đã xong được giữ và thêm lại thì phải dán token lại
  And chưa gửi gì, focus ở "Huỷ"; "Huỷ" hoặc Escape thì đóng hộp, không gì thay đổi
  Examples:
    | kết nối | memo           | phải nói                                                                                      |
    | 2 người | không chạy     | token của mọi người bị xoá, đang có 2 người; token trên Slack vẫn dùng được, admin phải nhắn họ |
    | 1 người | của người khác | như trên với 1 người; memo đang chạy dừng ngay, kể cả của người khác                          |
    | không   | đang chạy      | memo đang chạy dừng ngay; ai vừa kết nối cũng mất token                                       |

Scenario: AC-8 Xác nhận ở hộp hậu quả
  Given hai admin đã kết nối, memo của người kia đang chạy có channel ở đó
  When bấm "Xoá workspace"
  Then đúng một request, có confirmed: true; trong lúc gửi, hộp không đóng và không gửi thêm được
  And dòng đó mất, workspace khác giữ nguyên, tải lại vẫn vậy; không ai còn kết nối ở đó, memo kia dừng với lý do workspace bị gỡ
  And trang nói đã xoá workspace cùng token, memo đã dừng, và token trên Slack vẫn dùng được cho tới khi thu hồi

Scenario: AC-9 Trạng thái đổi sau khi mở hộp
  Given hộp đơn giản đang mở, rồi có người kết nối hoặc memo bắt đầu chạy ở đó
  When bấm "Xoá workspace"
  Then chưa xoá gì; hộp đổi tại chỗ thành hộp hậu quả với số liệu mới, nói vì sao đổi, focus về "Huỷ"
  And không tự gửi lại; chỉ khi admin bấm lần nữa mới gửi confirmed: true
  And tải lại mà không thấy còn gì sẽ mất, hoặc không tải lại được: hộp báo chưa xoá gì, bấm lại được, vẫn không gửi confirmed: true
  And workspace đã bị xoá ở nơi khác, ở cả hai loại hộp: như 173 AC-17

Scenario: AC-10 Gửi lỗi ở hộp hậu quả
  When mất mạng, 5xx hoặc mã lạ
  Then hộp còn nguyên nội dung kèm câu lỗi, dòng workspace còn; bấm lại thì xoá được
  And server đã xoá xong nhưng response bị mất: danh sách tải lại không còn workspace thì đóng hộp và nói như khi đã bị xoá trước đó, không báo "Không xoá được"
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-2 | unit | `…/application/source-settings.test.ts`, `…/infrastructure/sqlite-slack-connection-repository.test.ts`, `apps/app/src/server/catchup-memos-api.test.ts` |
| AC-3, AC-4 | unit | `…/application/memo-runs.test.ts`, `apps/app/src/server/catchup-memos-api.test.ts` |
| AC-5 | unit | `apps/app/src/server/slack-catchup-access.test.ts`, `apps/app/src/server/catchup-memos-api.test.ts`, `…/application/source-settings.test.ts` |
| AC-6 | e2e có sẵn (AC-16, AC-20); unit web: chọn loại hộp | `e2e/specs/173-slack-catchup-settings.spec.ts`; `source-settings-logic.test.ts` của feature |
| AC-7, AC-8, AC-9, AC-10 | e2e; unit web: nội dung hộp theo `connections`, `memoRunning`; bước kế theo kết quả và cấu hình mới | `e2e/specs/178-slack-remove-workspace.spec.ts`; như trên |

`…` = `apps/app/src/tools/slack-catchup/contexts/catchup`.

## Gỡ thì mất gì, còn gì

| Thứ | Sau khi gỡ workspace | Sau khi một người tự xoá kết nối của mình (174) |
|---|---|---|
| Workspace trong danh sách | Mất | Còn |
| Token trong app | Mất của **mọi người** ở workspace đó | Mất của chính người đó, ở workspace đó |
| Token ở workspace khác | Còn | Còn |
| Token trên Slack | **Vẫn sống** tới khi chủ token thu hồi hoặc gỡ app trên Slack | Như bên trái |
| Memo đang chạy có channel ở đó | Dừng ngay, bỏ nội dung, giữ số token | Không dừng. Còn đang đọc Slack thì mọi channel ở đó ghi `not_connected`, channel ở workspace khác vẫn thành memo; đọc xong rồi thì memo chạy hết |
| Memo đã xong | Còn nguyên, chỉ chủ đọc, có nhãn | Còn nguyên |
| Bản sao lưu cũ của `app.db` | Còn token ở dạng niêm phong; mở được chỉ khi có khoá chủ | Như bên trái |

Người có token bị xoá theo **không được app báo**: họ thấy workspace biến khỏi màn kết nối. Admin nên nhắn họ thu hồi token trên Slack.

## Hợp đồng API (cho 178f)
Tool `slack-catchup`, chỉ admin, `Cache-Control: no-store`.

| Route | Thân | Trả |
|---|---|---|
| `DELETE /api/slack-catchup/admin/workspaces/:id` | không thân, `{}` hoặc `{ "confirmed": boolean }` | 200 cả `SettingsView`; 409 `workspace_in_use` khi còn người kết nối hoặc còn memo chạy mà chưa xác nhận; 404 `workspace_not_found`; 400 `invalid_input` |

Lỗi chung như spec 173. Thêm trường, không bỏ trường nào:

```ts
// SettingsView (173)
workspaces: { id: number; name: string; host: string; addedAt: string; connections: number; memoRunning: boolean }[];
// MemoView (176)
reason: "workspace_removed" | …;                       // đi với status "cancelled"; chủ memo tự huỷ thì reason = null
channels: { …; workspaceRemoved: boolean }[];
```

Cho 178f:
- Luôn hỏi trước khi gỡ. Dựng câu hỏi từ `connections` và `memoRunning` đang có, rồi gửi `{ "confirmed": true }` **chỉ khi** hộp đã nói có người kết nối hoặc có memo chạy. Hộp nói "chưa ai kết nối" thì gửi không thân: 409 nghĩa là vừa có người kết nối, tải lại cấu hình và hỏi lại.
- Hộp phải nói: token của N người bị xoá khỏi app; memo đang chạy bị dừng và mất; memo cũ được giữ; token trên Slack vẫn sống, từng người phải tự thu hồi; thêm lại workspace thì mọi người phải dán token lại.
- `cancelled` kèm `reason = workspace_removed`: nói "Đã dừng vì workspace bị gỡ", đừng nói "Bạn đã huỷ".
- Memo có channel `workspaceRemoved`: nút Chạy lại (176f) phải bỏ channel đó ra hoặc ẩn nút, gửi nguyên sẽ nhận `workspace_not_found`. Link tin gốc vẫn hiện: mở được hay không là do quyền của người đọc trên Slack.
- Chủ đề đẩy `slack-catchup.memo` báo cho chủ memo bị dừng. Màn cấu hình và màn kết nối chưa có chủ đề đẩy: tab khác thấy khi tải lại.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`): Gỡ workspace (`SourceSettings.removeWorkspace`), Workspace đã gỡ (`workspaceRemoved`).
- Context `catchup`: `SourceSettings.removeWorkspace` nhận `confirmed`; `MemoRuns` thêm `isRunningIn`, `stopIn`; port `SlackConnectionRepository` thêm `countForWorkspace`, `deleteForWorkspace` (thay `existsForWorkspace`); `MemoRepository.close` nhận lý do.
- Không bảng, không migration, không event, không ADR mới. ADR-0070 thêm mục "Bổ sung 178".

## Tác động (178f)
**Backend:** không đổi. Không route, trường, bảng, event, thuật ngữ hay ADR mới.

**Web**, chỉ trong `features/source-settings/`:
- `WorkspaceDto` và `parseSettings` đọc thêm `connections` (số nguyên từ 0), `memoRunning` (boolean); thiếu hoặc sai kiểu thì `null` như các trường khác.
- `deleteWorkspace(id, confirmed)`: gửi `{ "confirmed": true }` hoặc `{}`. Sửa chú thích "không bao giờ gửi `confirmed: true`" ở đây và ở `RemoveWorkspaceConfirm`.
- `source-settings-logic.ts` (thuần, có test):
  - `removalImpact(ws)`: `none` hoặc `loss` kèm số người và có memo hay không.
  - `afterRemove(outcome, fresh, id)`: `workspace_not_found`, hoặc `failed` / `workspace_in_use` mà cấu hình mới không còn id đó → `gone`; `workspace_in_use` mà cấu hình mới có thứ sẽ mất → `ask_again` với workspace mới; còn lại → báo lỗi tại hộp.
- Cấu hình mới đọc bằng `useReadSettings` sau lần ghi: hook đã tải lại xong rồi mới gọi callback.
- Hộp giữ số liệu **lúc mở**, không đổi theo lần tải nền. Khi `ask_again`, `WorkspaceBlock` thay workspace đang hỏi và đổi `key` của hộp, để hộp gắn lại và focus về "Huỷ".
- Không cần dọn cache của màn khác: kết nối đọc lại khi mở trang, channel có `gcTime: 0`, memo có chủ đề đẩy.

### E2E đã khoá phải sửa
Chỉ một test ở `e2e/specs/173-slack-catchup-settings.spec.ts`: **"AC-17 Không xoá được workspace đang được dùng"**. Test này đang khoá "không bao giờ gửi `confirmed: true`", là phần 173 để lại cho 178f. Sửa rồi khoá lại cùng e2e 178:
- Giữ phần dựng (đã kết nối trước khi mở trang). Bấm "Xoá": hộp có `data-kind="loss"`, chưa có `DELETE` nào. Bấm "Huỷ": hộp đóng, vẫn không có `DELETE`, dòng còn, tải lại vẫn còn.
- Đổi tên thành "AC-17 Workspace đang được dùng không bị xoá khi chưa xác nhận"; bỏ hằng `E_IN_USE`. Phần 409 và "chưa hỏi lại thì không gửi `confirmed: true`" chuyển sang e2e 178 (AC-9), nên không nới.

Các test khác của 173 (AC-15, AC-16, AC-17 "đã bị xoá ở tab khác", AC-20), 174 và 175 không đổi: hoặc không có kết nối, hoặc xoá thẳng qua API.

### Dựng trạng thái trong e2e
Không thêm route harness. Dùng API thật (domain, workspace, kết nối, key, xác nhận gateway, tạo memo), tài khoản admin thứ hai như e2e 174, và `holdCatchupAi`, `releaseCatchupAi` của 176f.
- **Hai người kết nối:** cả hai dán cùng token giả của workspace A.
- **Memo đang chạy:** treo AI rồi tạo memo có channel ở A, chờ tới bước tóm. `seedInterruptedMemo` không dùng được: memo đó không thật sự chạy nên `memoRunning = false`.
- **Không ai kết nối mà memo còn chạy:** như trên, rồi chủ memo xoá kết nối qua API (174: memo đã đọc xong thì chạy tiếp).
- **Đổi giữa chừng (AC-9):** mở hộp, kết nối bằng `page.request`, rồi bấm.
- **Tải lại không thấy gì sẽ mất:** `page.route` trả 409 `workspace_in_use` cho `DELETE` khi thật ra chưa ai kết nối.
- **Mất response (AC-10):** `page.route` cho `DELETE` tới server (`route.fetch`) rồi `abort`.
- Kiểm kết quả ở AC-8 bằng `GET /connections` và `GET /memos/latest` của từng người.

### Docs sửa cùng code
- `docs/product/tools/slack-catchup/README.md`: câu "chỉ báo lỗi (web không gửi `confirmed: true`…)" ở bảng "Màn hình"; mục "Gỡ workspace (178)". Lộ trình: ✅ 178f, dòng 178f chỉ còn hộp xác nhận.
- Spec 173, AC-17: ghi "178f thay" cạnh hai câu về workspace đang được dùng.

## UI (178f)
Không cần canvas: chỉ đổi nội dung một hộp có sẵn. Dùng `Dialog` (cỡ mặc định, tự cuộn khi thấp), `Button`, `styles.warn`, `styles.error`. Thêm một lớp CSS cho danh sách gạch đầu dòng trong hộp, chỉ dùng token.

**Hộp đơn giản:** giữ nguyên chữ của 173.

**Hộp hậu quả**, từ trên xuống:

| Phần | Khi nào | Chữ |
|---|---|---|
| Tiêu đề | luôn | Xoá workspace “{tên}”? |
| Câu vì sao hộp đổi (`warn`) | chỉ sau 409 | Chưa xoá gì: vừa có người kết nối hoặc memo bắt đầu chạy ở workspace này. Đọc lại rồi bấm xoá nếu vẫn muốn. |
| Mở đầu | luôn | Địa chỉ: {host}. Sau khi xoá, không ai đọc được channel của workspace này qua tool nữa. Ngoài ra: |
| Token trong app | có người kết nối | Token Slack của mọi người ở đây bị xoá khỏi app (đang có {n} người kết nối). |
| | không ai kết nối | Hiện không ai kết nối ở đây. Ai vừa kết nối thì token cũng bị xoá. |
| Token trên Slack | có người kết nối | Token trên Slack vẫn dùng được cho tới khi được thu hồi ở đó. App không báo cho ai, bạn cần nhắn họ tự thu hồi. |
| Memo đang chạy | có | Một memo đang đọc workspace này sẽ dừng ngay và mất phần đã làm, kể cả khi là memo của người khác hoặc có cả channel ở workspace khác. |
| | không | Hiện không có memo nào đang đọc workspace này. Memo vừa bắt đầu thì cũng bị dừng. |
| Memo cũ | luôn | Memo đã tạo xong vẫn được giữ, chủ memo vẫn đọc được. |
| Thêm lại | luôn | Không hoàn tác được: thêm lại workspace thì mọi người phải dán token lại. |
| Lỗi (`error`, `role="alert"`), trên hàng nút | gửi lỗi | Không xoá được workspace. Kiểm tra app còn chạy rồi thử lại. (như 173) |
| Nút | luôn | **Xoá workspace** (đang gửi: Đang xoá…), **Huỷ** |

Các dòng từ "Token trong app" tới "Thêm lại" là một danh sách `ul`.

**Câu lỗi `workspace_in_use`** (409 mà tải lại không thấy gì sẽ mất, thay câu của 173): Chưa xoá gì: lúc bấm, workspace còn người kết nối hoặc còn memo đang chạy. Bấm xoá lần nữa để kiểm tra lại.

**Câu báo xong**, theo những gì hộp đã nói:

| Hộp đã nói | Chữ |
|---|---|
| Hộp đơn giản | Đã xoá workspace “{tên}”. (như 173) |
| Có người kết nối | Đã xoá workspace “{tên}” và token của mọi người ở đó khỏi app. Token trên Slack vẫn dùng được: nhắn họ tự thu hồi. |
| Có memo đang chạy | thêm vào cuối câu của dòng trên, hoặc của hộp đơn giản khi không ai kết nối: Memo đang đọc workspace này đã dừng. |

**data-testid:** giữ mọi tên của 173. Thêm `data-kind="simple"` hoặc `"loss"` trên `catchup-workspace-remove-dialog`; `catchup-workspace-remove-changed` (câu vì sao hộp đổi); `catchup-workspace-remove-tokens`, `-slack-tokens`, `-memo`, `-kept`, `-readd` (từng dòng của danh sách, cùng tiền tố `catchup-workspace-remove`).

**Focus và a11y:** mở hộp và khi hộp đổi loại: focus ở "Huỷ". Huỷ: về nút "Xoá" của dòng đó. Xong hoặc đã bị xoá trước: về tiêu đề khối. Lỗi: focus không bị kéo đi chỗ khác. `aria-describedby` trỏ tới phần gồm câu vì sao đổi, câu mở đầu và danh sách, nên không cần `alert` cho câu vì sao đổi.

## Đổi so với quyết định cũ
- **173 AC-17** (178f). Trước: workspace đang được dùng thì chỉ báo lỗi, web không gửi `confirmed: true`. Nay: hộp hậu quả, xác nhận thì xoá.
- **174 AC-10.** Trước: còn kết nối thì luôn 409. Nay: 409 chỉ khi admin chưa xác nhận.
- **173, `SettingsView.workspaces`** thêm `connections`, `memoRunning`. **176, `MemoView`** thêm `workspaceRemoved` và mã lý do `workspace_removed`.

## Lỗi cũ sửa cùng lúc
Có từ 176b: chủ xoá token ngay sau khi app đọc xong channel và trước khi tóm, thì channel đó bị bỏ qua mà memo vẫn báo `done`. Nay channel ghi lý do và memo là `partial` (hoặc `failed` khi không còn channel nào). Test ở `…/application/memo-runs.test.ts`.

## Quyết định thiết kế
User đã chốt ở GATE 2 (2026-12-23): gỡ workspace thì xoá token, giữ memo cũ; vision ghi thêm hỏi xác nhận, dừng memo đang chạy, nhãn "workspace đã gỡ". Các điểm dưới đây do orchestrator tự chốt theo quyền uỷ; user xác nhận cuối chiến dịch.
- **D-1 Dừng cả memo, không chỉ bỏ channel của workspace đó.** Theo đúng chữ của vision. Đánh đổi: memo còn channel ở workspace khác cũng mất, phải tạo lại và tốn token AI lần nữa.
- **D-2 Server đòi `confirmed`** khi có thứ sẽ mất, không chỉ dựa vào hộp hỏi ở màn hình: giữa lúc mở hộp và lúc bấm có thể vừa có người kết nối.
- **D-3 Không báo cho người có token bị xoá theo.** Chưa có chỗ báo và hiện chỉ admin dùng tool. Xét lại khi cấp cho member (M4).
- **D-4 Thêm lại cùng host là workspace mới**, memo cũ vẫn mang nhãn đã gỡ: id không cấp lại (173), nên không token hay memo cũ nào tự sống lại.
- **D-5 Xoá token và workspace trước, dừng memo sau.** Gỡ lỗi thì không memo nào bị dừng oan; dừng memo mà ghi DB lỗi thì memo vẫn bị cắt và đọc ra là gián đoạn.

178f:
- **D-6 Một hộp, hai nội dung, chọn theo `connections` và `memoRunning` lúc mở.** Không bắt gõ tên workspace: focus đã ở "Huỷ" và chỉ admin vào được.
- **D-7 Hộp giữ số liệu lúc mở.** Đổi chữ theo lần tải nền thì admin có thể bấm vào nội dung chưa kịp đọc. Đánh đổi: số người có thể cũ, nên câu chữ nói "mọi người" và nói cả trường hợp vừa kết nối, vừa chạy.
- **D-8 Sau 409 thì hỏi lại trong cùng hộp**, không tự gửi lại: `confirmed: true` luôn là một lần bấm sau khi đã đọc hậu quả.
- **D-9 Không nói tên người kết nối hay chủ memo.** API chỉ trả số người (AC-5). Admin phải tự biết cần nhắn ai.

advisor (178f): bỏ qua, chỉ đổi một hộp trên API có sẵn, đảo lại được.
advisor: bỏ qua lượt agent riêng (phiên này không mở subagent); quyết định khó đảo ngược là xoá token, đã do user chốt.

## Chưa kiểm được
- Gỡ trong lúc có lời gọi Slack thật đang chạy: lời gọi đó bị cắt ở phía app, Slack có thể đã trả tin cho lần đọc cuối. Tin đó bị bỏ, không tới AI. Danh sách channel (175) đang tải dở thì chạy nốt tối đa 20 giây, không đọc tin.

## Ngoài phạm vi
- Thu hồi token qua API Slack (ADR-0070 không cho); báo cho người bị mất kết nối.
- Xoá memo của người khác theo workspace: user chốt giữ memo.

## Câu hỏi mở
- [ ] (178f, không chặn) Admin có cần biết ai đang kết nối để nhắn thu hồi token không. Hiện chỉ có số người (AC-5, D-9). Xét cùng D-3 khi cấp tool cho member (M4).

## Kế hoạch implement
1. Port và kho kết nối: đếm, xoá theo workspace (+ test).
2. `MemoRuns.isRunningIn`, `stopIn`, nhãn `workspaceRemoved` (+ test).
3. `SourceSettings.removeWorkspace`, route, composition root (+ test).
4. Docs.

**178f:** làm sau khi 176f xong (cần `holdCatchupAi`). Sửa test AC-17 của e2e 173 và viết e2e 178 trước (GATE 3).
1. `parseSettings`, `removalImpact`, `afterRemove` (+ test).
2. `deleteWorkspace` nhận `confirmed`; copy.
3. Hộp hậu quả, hỏi lại sau 409, câu báo xong (AC-6 tới AC-10).
4. Docs theo mục "Docs sửa cùng code"; Có gì mới (`audience: "admin"`).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-24 | Orchestrator (phiên duet) tự viết spec theo `.claude/agents/analyst.md`; quyền uỷ toàn bộ nên tự duyệt GATE 1. Phiên điều phối xếp 178b trước 173f–175f, user chưa trả lời riêng về thứ tự này |
| 2 Design | 2026-12-24 | Bỏ qua: phần `b` không có UI |
| 3 Khoá hành vi | 2026-12-24 | Bỏ qua: không e2e ở phần `b`, mọi AC khoá bằng unit |
| 4 Implement | 2026-12-24 | Orchestrator tự làm theo `.claude/agents/implementer.md` |
| 5 Verify | 2026-12-24 | Phiên duet không cài package. Tại chỗ: test của tool, route, phân quyền, vòng đời và `architecture.test.ts` chạy bằng Node với vitest tự viết ngoài repo; typecheck bằng `tsc` có sẵn. Cổng chính là CI của PR #47 (typecheck, unit, e2e lock, e2e) |
| 6 Review | 2026-12-24 | Orchestrator tự đọc lại diff, không có agent review riêng |
| 6b Có gì mới | 2026-12-24 | Để 178f soạn: người dùng chưa thấy gì, story 178 chưa ✅ |
| 178f-1 Phân tích, UI | 2026-12-24 | Analyst bổ sung AC-6 tới AC-10, D-6 tới D-9 và mục UI (không cần canvas). Không đổi backend, không thêm harness ngoài phần của 176f. E2e khoá phải sửa: một test AC-17 ở 173. Không có câu hỏi chặn |
| 178f GATE 1, 2 | 2026-12-24 | Orchestrator duyệt AC-6 tới AC-10, D-6 tới D-9, mục UI (không canvas: sửa hộp có sẵn) và việc đổi e2e 173 AC-17, theo quyền user cấp. Kế: xong 176f, 177f thì viết e2e |
| 178f-3 Khoá hành vi, GATE 3 | 2026-12-24 | `e2e/specs/178-slack-remove-workspace.spec.ts` 16 test đỏ cả 16 (hộp chưa có `data-kind`); 173 AC-17 đổi theo hành vi mới. Khoá theo quyền user cấp |
| 178f-4 Implement | 2026-12-24 | Hộp hậu quả ở `features/source-settings`; e2e 178 16/16, 173 39/39. Tải lại không được sau 409 thì không hỏi lại bằng số liệu cũ, báo chưa xoá gì |
| 178f-5 Verify | 2026-12-24 | Commit 97364aa, bản sao riêng: 1440/1440 e2e, 9078 unit, typecheck, lock đều xanh. Sau đó chỉ đổi chữ "AI của công ty" ở hộp xác nhận của 176 (e2e AC-16, AC-24 xanh lại) và tài liệu |
| 178f-6 Review | 2026-12-24 | Không must-fix. Sửa: gửi lỗi thì trả focus về nút xác nhận (khoá trong e2e); mất mạng thì báo lỗi ngay, không giữ lệnh xoá rồi tự gửi. Để lại: câu báo xong theo số liệu lúc mở hộp |
| 178f-5b, 6b | 2026-12-24 | Không chạy user-tester riêng (một hộp xác nhận, chỉ admin); orchestrator xem ảnh màn rộng và màn hẹp tối. Có note |
