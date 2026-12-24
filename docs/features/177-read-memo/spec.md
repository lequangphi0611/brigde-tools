# 177 — Đọc và xoá memo (177b)

- Trạng thái: in-progress (177b xong; 177f chờ)
- Tool: slack-catchup
- Context: catchup (tạo memo)
- Cần UI: không
- Phần: 177b (backend, API). 177f làm trang đọc memo, danh sách và xoá memo, đọc mục "Hợp đồng API"; lộ trình `docs/product/tools/slack-catchup/roadmap.md`

## User story
Là người vừa nghỉ về, tôi muốn mở memo thấy ngay việc đang chờ mình, bấm về đúng tin gốc khi nghi ngờ, và xoá memo khi đọc xong, để bắt đầu làm việc nhanh mà không để nội dung channel riêng tư nằm lại trong app.

## Hành trình
1. Memo xong: mở ra, việc đang chờ tôi đứng đầu; mỗi mục mở được các ý bên dưới, mỗi ý có channel, giờ và link tin gốc.
2. Cuối memo: ý bị rơi lúc gộp, việc chờ tôi bị gộp sang nhóm khác, tin nhắc tên chưa có ý nào, và độ phủ từng channel.
3. Muốn kiểm kỹ thì mở danh sách ý của từng channel.
4. Danh sách memo cũ: mở lại hoặc xoá. Xoá là xoá hẳn, app không khôi phục được.

## Acceptance criteria

```gherkin
Scenario: AC-1 Quyền
  Then GET memos, GET memos/:id là read, DELETE memos/:id là self; member 403 khi tool còn ở ADMIN_ONLY_TOOLS, chưa đăng nhập 401
  And mọi response no-store; không response nào có token, mã người Slack, dấu vân hay base URL

Scenario: AC-2 Danh sách
  Then mọi memo của người gọi, mọi trạng thái, mới nhất trước, không kèm nội dung

Scenario: AC-3 Đọc nội dung
  Then mục xếp theo nhóm, việc đang chờ tôi trước; mỗi mục dẫn mã ý
  And mỗi ý có channel, nhóm, chữ, và với từng tin gốc: giờ gửi, link, có phải trả lời trong thread không
  And ý trùng hẳn chỉ hiện một lần; mỗi ý hoặc được một mục dẫn, hoặc nằm ở danh sách ý bị rơi
  And có việc chờ tôi bị gộp sang nhóm khác, tin nhắc tên (đã có ý hay chưa), độ phủ từng channel, thread AI chưa phán quyết kèm link
  And link chỉ do code dựng từ host workspace, mã channel và ts đã lưu; không dựng được thì null, không lấy link trong chữ của AI
  And memo không có kết quả (đang chạy, đã huỷ, gián đoạn, lỗi trước khi có kết quả): detail = null

Scenario: AC-4 Chỉ chủ memo
  Given memo của người khác, kể cả khi người gọi là admin
  Then danh sách không có memo đó; đọc và xoá trả 404 memo_not_found, như id không tồn tại

Scenario: AC-5 Xoá
  Then xoá memo, các channel và số đo gọi AI của nó trong một transaction; các memo khác giữ nguyên; id không cấp lại
  And memo đang chạy: 409 memo_running, phải huỷ trước; memo dở từ lần app trước xoá được ngay
  And xoá memo vừa huỷ khi lần gọi AI chưa dừng hẳn: không ghi lại hàng nào

Scenario: AC-6 Chữ đã xoá không nằm lại trong app.db
  Then các trang chứa memo trong app.db bị ghi đè, không chỉ đánh dấu trống
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/server/catchup-memos-api.test.ts`, `apps/app/src/server/api-route.test.ts` |
| AC-2 | unit | `…/infrastructure/sqlite-memo-repository.test.ts`, `…/application/memo-runs.test.ts`, `apps/app/src/server/catchup-memos-api.test.ts` |
| AC-3 | unit | `…/application/memo-detail.test.ts`, `…/domain/slack-message-link.test.ts`, `apps/app/src/server/catchup-memos-api.test.ts` |
| AC-4 | unit | `…/infrastructure/sqlite-memo-repository.test.ts`, `…/application/memo-runs.test.ts`, `apps/app/src/server/catchup-memos-api.test.ts` |
| AC-5 | unit | như AC-4 |
| AC-6 | unit | `…/infrastructure/sqlite-memo-repository.test.ts` |

`…` = `apps/app/src/tools/slack-catchup/contexts/catchup`.

## Ai đọc được memo, xoá thì mất gì

**Đọc được:**
- Qua web: chỉ tài khoản đã tạo memo. Admin khác cũng nhận 404, vì route lấy người gọi từ phiên.
- Ngoài web: memo nằm dạng chữ thường (không mã hoá) trong `app.db` và các bản sao lưu. Ai mở được file đó trên máy chạy app thì đọc được.
- Admin đặt lại mật khẩu của một tài khoản rồi đăng nhập bằng tài khoản đó thì cũng đọc được. Hiện chỉ admin dùng tool; xét lại khi cấp cho member (M4).
- Chủ memo vẫn đọc được memo cũ sau khi rời channel, xoá token hay workspace bị gỡ.

**Xoá thì mất:** memo gộp, ý của từng channel, tin nhắc tên, độ phủ, link tin gốc, số token đã dùng. App không khôi phục được; muốn có lại phải tạo memo mới, tốn token AI lần nữa và chỉ được nếu Slack còn giữ tin. Tin trên Slack không bị đụng tới.

**Xoá thì chưa mất ở:**
- Bản sao lưu lấy trước lúc xoá: bản định kỳ `auto-*.db` giữ khoảng 3 tuần, bản lúc deploy `app-*.db` tới khi các lần deploy sau dọn. Khôi phục từ bản đó thì memo quay lại. Muốn hết hẳn thì xoá tay các bản sao (`docs/operations/README.md`).
- `app.db-wal`: chữ cũ có thể còn tới khi SQLite ghi đè hoặc app tắt hẳn.
- File của lệnh `slack-memo-trial`: nằm riêng, xoá bằng `slack-memo-trial --delete`.
- Phía gateway AI: app không biết gateway có giữ nội dung đã nhận hay không.

## Hợp đồng API (cho 177f)
Tool `slack-catchup`, `Cache-Control: no-store`. `MemoView`: spec 176.

| Route | Mức | Thân | Trả |
|---|---|---|---|
| `GET /api/slack-catchup/memos` | `read` | – | 200 `{ memos: MemoView[] }`, mới nhất trước, không phân trang |
| `GET /api/slack-catchup/memos/:id` | `read` | – | 200 `{ memo: MemoView, detail: MemoDetail \| null }`; 404 `memo_not_found` |
| `DELETE /api/slack-catchup/memos/:id` | `self` | không, hoặc `{}` | 200 `{ ok: true }`; 404 `memo_not_found`; 409 `memo_running` |

Lỗi chung: 401 `unauthenticated`, 403 `forbidden`, 415 `unsupported_media_type`, 500 `internal`.

```ts
type NoteGroup = "waiting_on_me" | "decided" | "deadline_scope_change" | "open_issue" | "fyi";
interface MemoSource { at: string | null; link: string | null; inThread: boolean } // at: ISO UTC
interface MemoDetail {
  merge: { status: "done" | "skipped" | "too_large" | "failed" | "stopped"; reason: string | null; model: string | null; discardedItems: number } | null;
  items: { group: NoteGroup; text: string; pointCodes: string[] }[];        // đã xếp theo nhóm
  points: { code: string; channel: string; group: NoteGroup; text: string; sources: MemoSource[] }[]; // mọi ý; channel = nhãn ch1…ch5
  droppedPoints: string[];                                                  // mã ý
  waitingMoved: string[];                                                   // mã ý
  mentions: { channel: string; kind: "tag" | "name"; covered: boolean; source: MemoSource | null }[];
  coverage: {
    channel: string;
    counts: { messages: number; threadsRead: number; threadsSkipped: number; oldThreads: number; lookbackDays: number; lookbackNeededDays: number } | null;
    summary: { status: "done" | "partial" | "stopped"; stopReason: string | null; chunks: number; chunksFailed: number; chunksNotRun: number; truncated: number; messagesUnsummarized: number; discardedPoints: number; threadsUnjudged: MemoSource[] } | null;
  }[];
}
```

Cho 177f:
- Tên channel, workspace và lý do không đọc được: tra `memo.channels` theo `label`. Mục không có channel riêng: gộp từ `points` theo `pointCodes`.
- `text` là chữ do AI viết từ tin của người khác: hiện như **chữ thường**, không dựng Markdown, không biến địa chỉ trong chữ thành link. Link duy nhất bấm được là `sources[].link`; mở tab mới kèm `rel="noopener noreferrer"`. `link = null` thì hiện giờ, không hiện link hỏng.
- `merge.status` là `failed`, `stopped`, `too_large`: `items` rỗng, `droppedPoints` là mọi ý. Hiện danh sách ý làm nội dung chính, kèm lý do, đừng hiện trang trống. `skipped`: không có ý nào.
- Tin nhắc tên cần nổi bật: `covered = false`.
- `counts.lookbackNeededDays` bằng `lookbackDays`: có thể còn thread cũ hơn chưa thấy. `threadsSkipped`, `truncated`, `messagesUnsummarized`, `threadsUnjudged` khác 0 hoặc rỗng: phần memo có thể sót.
- Hộp xác nhận xoá nên nói: xoá hẳn, không khôi phục được; bản sao lưu cũ của app còn giữ tới khoảng 3 tuần.
- Sau `DELETE` 200, app phát `slack-catchup.memo` tới các tab của chính người đó: đọc lại danh sách và `memos/latest`.
- Memo xong thì không đổi nữa, nên `GET …/memos/:id` giữ được trong bộ nhớ của trang; đừng lưu xuống `localStorage`.

Cho 178b (đã làm, spec 178):
- Memo cũ đọc được sau khi gỡ workspace mà không cần sửa gì: tên và host đã chụp vào memo. Nhãn "workspace đã gỡ" là `MemoView.channels[].workspaceRemoved`, 178b thêm.
- Dừng memo đang chạy của bất kỳ ai: vẫn như ghi chú ở spec 176.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`): Nội dung memo (`MemoDetail`), Nguồn của ý (`MemoSource`).
- Context `catchup`: application `memo-detail.ts`; `MemoRuns` thêm `list`, `read`, `delete`; port `MemoRepository` thêm `listOf`, `resultOf`, `remove`; domain `slackMessageTime`.
- Không bảng, không migration, không event, không ADR mới.

## Quyết định thiết kế (orchestrator tự chốt theo quyền uỷ; user xác nhận cuối chiến dịch)
- **D-1 Xoá hẳn, không thùng rác.** Khác Todo (xoá mềm): memo chứa nội dung channel riêng tư, người bấm xoá muốn nó biến mất. Đánh đổi: bấm nhầm thì mất, nên 177f phải hỏi lại.
- **D-2 Ghi đè chữ cũ trong `app.db` khi xoá** (`PRAGMA secure_delete` bật riêng cho lần xoá này). SQLite mặc định để nguyên chữ trong trang trống. Không đụng tới bản sao lưu.
- **D-3 Không tự xoá memo cũ, không giới hạn số memo.** Vision chốt "tới khi chủ xoá".
- **D-4 Xoá memo thì xoá luôn số token đã dùng của nó.** Muốn thống kê lâu dài thì phải tách ra, chưa ai cần.
- **D-5 Admin khác nhận 404, không phải 403**, để không lộ là memo có tồn tại.
- **D-6 Danh sách trả hết, không phân trang**: mỗi kỳ nghỉ một memo. Xem lại khi có người vượt vài trăm memo.

advisor: bỏ qua lượt agent riêng (phiên này không mở subagent); quyết định khó đảo ngược nhất là D-1, đổi sang xoá mềm về sau không cứu được memo đã xoá.

## Chưa kiểm được
- Link tin gốc ở workspace 2. Ở workspace 1, user đã mở link do cùng hàm này dựng và thấy đúng tin (lần đo 2026-12-24, spec 172). Kiểm workspace 2 ở cổng dùng thật.

## Ngoài phạm vi
- Màn hình (177f); gỡ workspace và nhãn "workspace đã gỡ" (178).
- Chia sẻ memo, xuất file, đánh dấu ý đã xử lý (sau MVP).
- Mã hoá memo khi lưu; xoá memo khỏi bản sao lưu.

## Câu hỏi mở
- [ ] Memo có cần tự xoá sau một thời gian không (đang là không, D-3).

## Kế hoạch implement
1. Kho: đọc nội dung, liệt kê, xoá (+ test, kể cả file thật cho AC-6).
2. `memo-detail.ts`, `slackMessageTime` (+ test).
3. `MemoRuns` `list`, `read`, `delete`; route (+ test quyền, route).
4. Docs.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-24 | Orchestrator (phiên duet) tự viết spec theo `.claude/agents/analyst.md`; quyền uỷ toàn bộ nên tự duyệt GATE 1. Phiên điều phối xếp 177b trước 173f–175f, user chưa trả lời riêng về thứ tự này |
| 2 Design | 2026-12-24 | Bỏ qua: phần `b` không có UI |
| 3 Khoá hành vi | 2026-12-24 | Bỏ qua: không e2e ở phần `b`, mọi AC khoá bằng unit |
| 4 Implement | 2026-12-24 | Orchestrator tự làm theo `.claude/agents/implementer.md` |
| 5 Verify | 2026-12-24 | Phiên duet không cài package. Tại chỗ: test của tool, route, phân quyền và `architecture.test.ts` chạy bằng Node với vitest tự viết ngoài repo; typecheck bằng `tsc` có sẵn. Cổng chính là CI của PR #47 (typecheck, unit, e2e lock, e2e) |
| 6 Review | 2026-12-24 | Orchestrator tự đọc lại diff, không có agent review riêng |
| 6b Có gì mới | 2026-12-24 | Để 177f soạn: người dùng chưa thấy gì, story 177 chưa ✅ |
