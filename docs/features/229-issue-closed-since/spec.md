# 229 — Ghi lúc issue đóng

- Trạng thái: done
- Tool: translator
- Context: Tracking
- Cần UI: không
- Epic: `docs/product/epics/app-operations.md` (mốc 1). Story chỉ có phần `b` (server).

## User story
Là admin, tôi muốn app nhớ mỗi issue đã đóng từ lúc nào, để sau này bật dọn dữ liệu (230) thì chỉ dọn issue đóng đủ lâu, không dọn nhầm issue vừa đóng hay đang mở.

Story này chỉ ghi mốc. Chưa xoá gì, chưa có màn hình.

## Luật
**Đóng từ lúc** = lần đầu app thấy issue đóng hiệu lực mà từ đó chưa thấy mở lại. Khi phân vân thì chọn mốc **muộn hơn**: dọn trễ thì chỉ tốn chỗ, dọn sớm là mất nội dung người ta còn cần.

- **Theo issue, không theo board.** Nội dung và bản dịch lưu theo issue, nên issue còn mở ở một board đang theo dõi thì chưa tính là đóng (cùng nghĩa "đóng hiệu lực" của 013a).
- **Lấy giờ app thấy, không lấy giờ đóng của GitHub.** Đóng vì kéo vào cột Done thì GitHub không cho biết từ lúc nào. Giờ app thấy trễ hơn thực tế tối đa một lần quét, hoặc bằng khoảng app tắt.
- **Đã đóng từ trước:** issue đang đóng lúc cài bản này tính từ lần khởi động đầu tiên, kể cả issue đã rời board. Issue app thấy lần đầu mà đã đóng sẵn tính từ lúc thấy.
- **Vẫn đóng thì giữ mốc,** kể cả khi có comment mới, nội dung được tải lại, hay app khởi động lại.
- **Mở lại thì xoá mốc.** Đóng lần nữa tính lại từ đầu.
- **Sửa quy tắc đóng, gỡ board:** issue vì thế mà thành đóng thì tính từ lần quét kế tiếp, hoặc từ lúc gỡ. Issue vì thế mà thành mở thì mất mốc.
- **Rời board lúc đang đóng thì giữ mốc.** GitHub Projects hay tự cất issue đã xong khỏi board, đó chính là loại cần dọn.
- Không đổi gì khác: không báo, không dịch thêm, không đổi cách theo dõi issue.

## Acceptance criteria

```gherkin
Scenario: AC-1 Ghi lúc đóng
  Given một issue đang mở
  When lần quét lúc T thấy issue đóng trên mọi board đang theo dõi
  Then "Đóng từ lúc" của issue là T
  When các lần quét sau vẫn thấy đóng, có hay không có comment mới
  Then mốc vẫn là T

Scenario: AC-2 Đã đóng từ trước
  Given DB có issue đã đóng mà chưa có mốc, có issue đã rời board
  When app khởi động lần đầu với bản này lúc T
  Then mọi issue đó có mốc T, và log có một dòng chỉ ghi số lượng
  When app khởi động lần sau
  Then không mốc nào đổi
  When lần quét thấy lần đầu một issue đã đóng sẵn
  Then mốc là lúc quét, không phải ngày cũ của GitHub

Scenario: AC-3 Mở lại
  When lần quét thấy issue mở lại, kể cả khi không tải được nội dung
  Then mốc bị xoá
  And riêng issue chưa từng tải nội dung mà board khác vừa thấy mở, chưa tải được thì mốc giữ tới lần quét tải được
  When issue đóng lần nữa
  Then mốc là lần đóng sau

Scenario: AC-4 Nhiều board
  Given issue đóng ở board này và mở ở board kia
  Then chưa có mốc
  When board kia cũng đóng, hoặc board kia bị gỡ
  Then mốc là lúc đó

Scenario: AC-5 Sửa quy tắc đóng
  When admin sửa quy tắc đóng của một board
  Then issue thành đóng có mốc ở lần quét kế tiếp, issue thành mở mất mốc, issue vẫn đóng giữ mốc

Scenario: AC-6 Không quan sát được
  When issue đang đóng rời board, hoặc lần quét lỗi
  Then mốc giữ nguyên
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-3 – AC-6 | unit | `apps/app/src/tools/translator/contexts/tracking/application/poll-round.test.ts`, `apps/app/src/tools/translator/contexts/tracking/infrastructure/sqlite-tracking-repository.test.ts` |
| AC-2 | unit | `apps/app/src/tools/translator/contexts/tracking/application/start-closed-since.test.ts`, `apps/app/src/tools/translator/contexts/tracking/application/poll-round.test.ts`, `apps/app/src/composition-root.test.ts` |
| AC-4 (gỡ board) | unit | `apps/app/src/tools/translator/contexts/tracking/application/remove-project.test.ts` |

## Hợp đồng API
Không có route mới, không trả mốc ra API. 230 đọc `StoredIssue.closedSince` qua `TrackingRepository`.

## Tác động domain
- Thuật ngữ mới: Đóng từ lúc (`docs/domain/ubiquitous-language.md`).
- `Issue` thêm `closedSince` (`docs/domain/bounded-contexts/tracking.md`). Không event mới.
- Port `TrackingRepository`: `setIssueClosed` nhận thêm thời điểm, thêm `startClosedSince`. Migration `0056-issue-closed-since`.
- ADR: bổ sung `docs/architecture/adr/0021-multi-project-issue-membership.md`.

## UI
Không có màn hình.

## Hiệu năng
- Một cột chữ trên `issue`. Chu kỳ quét thường chỉ ghi khi trạng thái đóng đổi; lần lấy mốc của một board mới ghi mỗi issue một lần. Đều nằm trong transaction có sẵn. Không gọi thêm GitHub, không gọi AI.
- Mỗi lần khởi động có một câu `UPDATE` quét bảng `issue`.

## Ngoài phạm vi
- Dọn nội dung, ngưỡng số ngày, xem trước, miễn issue Ghim và Quan tâm (230).

## Để 230 lưu ý
- `closedSince` chỉ nói "app chưa thấy mở lại". Issue được mở lại (rồi có thể đóng lại) trong khoảng app không quan sát thì mốc cũ vẫn giữ: giữa hai lần quét, app tắt, GitHub lỗi, tạm dừng quét, issue rời board rồi quay lại, board bị bỏ khỏi `config.json` rồi thêm lại.
- Vì vậy trước khi dọn nên đòi thêm: board của issue vừa quét được gần đây, và GitHub không cập nhật issue trong khoảng ngưỡng (`IssueCard.ghUpdatedAt`; đừng dùng `Issue.ghUpdatedAt`, mốc này đứng yên khi issue nằm trên hai board). Chưa kiểm: kéo cột trên board có làm GitHub đổi `updatedAt` của issue không.
- **Issue không còn trên board nào thì phải hỏi lại GitHub trước khi dọn, hoặc không dọn.** App không biết nó có được mở lại không. Có cả ca issue đang mở mà mang mốc: issue đóng ở board 2 rồi rời board 2, vẫn mở ở board 1; gỡ board 1 thì `removalPlan` (120a) tính theo hàng cũ của board 2, nên issue thành đóng và có mốc lúc gỡ.
- Issue rời board lúc còn mở thì không bao giờ có mốc, nên không bao giờ được dọn.
- Issue vẫn đóng mà người dùng vừa bấm tải lại nội dung thì mốc không đổi: 230 phải tự tránh dọn lại ngay.
- Ngay sau lần cài đầu, mọi issue cũ có cùng một mốc, nên sẽ tới hạn cùng một ngày: lần dọn đầu có thể rất lớn.
- `closed = true` mà vắng `closedSince` thì coi là chưa biết, không dọn.

## Câu hỏi mở
Không.

## Kế hoạch implement
1. Migration 0056, `StoredIssue.closedSince`, `setIssueClosed` và `startClosedSince`.
2. `PollCycle` (lấy mốc và chu kỳ thường), `RemoveProject`.
3. `StartClosedSince`, lắp ở `composition-root.ts`, docs.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-30 | Phiên duet, orchestrator tự viết spec (không giao `analyst`). GATE 1 tự duyệt theo quyền uỷ của chiến dịch. 6 AC |
| 1b Tư vấn | 2026-12-30 | Không gọi advisor: một cột, theo mẫu có sẵn (`listening`, `IndexContentMentions`). Đã cân nhắc và loại: `closedAt` của GitHub (không có cho cột Done), mốc theo từng board (nội dung lưu theo issue), đặt mốc trong migration (thời gian phải lấy từ `Clock`) |
| 2 Design | – | Không áp dụng: Cần UI: không |
| 3 Khoá hành vi | – | Không có e2e: không có màn hình hay route mới; khoá bằng unit |
| 4 Implement | 2026-12-30 | Orchestrator tự viết (không giao `implementer`) |
| 5 Verify | 2026-12-30 | Tại chỗ: typecheck, toàn bộ unit, khoá e2e xanh. Kiểm migration và e2e do CI của PR #59 chạy |
| 6 Review | 2026-12-30 | Độc lập: `general-purpose` theo `reviewer.md` — APPROVE. 1 should-fix (gỡ board có thể làm issue đang mở mang mốc, do cách tính của 120a: ghi vào phần lưu ý cho 230, không đổi code), 6 nit: đã sửa cả, thêm test cho lần lấy mốc lại |
| 6b Có gì mới | 2026-12-30 | Không có note: orchestrator tự soạn (không giao `whats-new-writer`), vì story không đổi gì người dùng thấy |
