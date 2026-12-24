# 178 — Gỡ workspace (178b)

- Trạng thái: in-progress (178b xong; 178f chờ)
- Tool: slack-catchup
- Context: catchup (kết nối Slack, tạo memo)
- Cần UI: không
- Phần: 178b (backend, API). 178f làm hộp xác nhận gỡ và nhãn "workspace đã gỡ", đọc mục "Hợp đồng API"; lộ trình `docs/product/tools/slack-catchup/roadmap.md`

## User story
Là admin, khi công ty thôi dùng một workspace Slack trong tool, tôi muốn gỡ nó một lần là xong: không ai đọc tiếp được, không token nào nằm lại, còn memo đã làm thì chủ của nó vẫn đọc được.

## Hành trình
1. Ở cấu hình, admin bấm gỡ một workspace. Hộp xác nhận nói trước: bao nhiêu người đang kết nối, có memo nào đang chạy sẽ bị dừng, memo cũ được giữ, token trên Slack phải tự thu hồi.
2. Xác nhận: workspace biến khỏi danh sách, token của mọi người ở đó mất khỏi app, memo đang chạy có channel ở đó dừng ngay.
3. Chủ memo bị dừng thấy lý do "workspace đã gỡ" chứ không phải tự nhiên mất.
4. Memo cũ mở ra như trước, channel thuộc workspace đó có nhãn "workspace đã gỡ". Chủ memo tự xoá khi không cần.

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

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-2 | unit | `…/application/source-settings.test.ts`, `…/infrastructure/sqlite-slack-connection-repository.test.ts`, `apps/app/src/server/catchup-memos-api.test.ts` |
| AC-3, AC-4 | unit | `…/application/memo-runs.test.ts`, `apps/app/src/server/catchup-memos-api.test.ts` |
| AC-5 | unit | `apps/app/src/server/slack-catchup-access.test.ts`, `apps/app/src/server/catchup-memos-api.test.ts`, `…/application/source-settings.test.ts` |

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

## Đổi so với quyết định cũ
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

advisor: bỏ qua lượt agent riêng (phiên này không mở subagent); quyết định khó đảo ngược là xoá token, đã do user chốt.

## Chưa kiểm được
- Gỡ trong lúc có lời gọi Slack thật đang chạy: lời gọi đó bị cắt ở phía app, Slack có thể đã trả tin cho lần đọc cuối. Tin đó bị bỏ, không tới AI. Danh sách channel (175) đang tải dở thì chạy nốt tối đa 20 giây, không đọc tin.

## Ngoài phạm vi
- Màn hình (178f); thu hồi token qua API Slack (ADR-0070 không cho); báo cho người bị mất kết nối.
- Xoá memo của người khác theo workspace: user chốt giữ memo.

## Câu hỏi mở
Không có.

## Kế hoạch implement
1. Port và kho kết nối: đếm, xoá theo workspace (+ test).
2. `MemoRuns.isRunningIn`, `stopIn`, nhãn `workspaceRemoved` (+ test).
3. `SourceSettings.removeWorkspace`, route, composition root (+ test).
4. Docs.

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
