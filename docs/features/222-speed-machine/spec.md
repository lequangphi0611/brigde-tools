# 222 — Đo tốc độ theo giờ và máy theo ngày

- Trạng thái: done
- Tool: platform (dùng chung)
- Context: Số đo vận hành (`contexts/monitoring`)
- Cần UI: không
- Epic: `docs/product/epics/app-operations.md` (mốc 1). Story chỉ có phần `b` (server).

## User story
Là admin, tôi muốn app tự ghi lại chỗ nào chậm (app, hệ ngoài hay hàng đợi dịch) và máy đang gánh bao nhiêu, để biết nên tối ưu gì và có mời thêm người được không.

Story này chỉ bắt đầu ghi. Chưa có màn hình nào: trang Tốc độ là 226, dung lượng DB hiện ở 228.

## Luật
**Ba thứ được đo thời gian**, gộp theo giờ và theo ngày VN. Không gắn với người dùng.

| Loại | Là gì | Tên trong số đo |
|---|---|---|
| Route (`request`) | App xử lý một request mất bao lâu, **không gồm lúc chờ GitHub, Jira, Slack, AI** | đường khai báo của route |
| Lần gọi hệ ngoài (`external`) | Một lần gọi mất bao lâu, hỏng hay không | `github`, `jira`, `slack`, `ai` |
| Chờ tới lượt (`wait`) | Job dịch chờ bao lâu; app đứng bao lâu | `translate`, `stall` |

- **Route:** mọi route trừ `/api/events`, `/api/usage`, `/api/client-errors`. Mọi response 401, 403 không tính, kể cả đăng nhập sai mật khẩu: gần như luôn là request bị chặn ngay ở cổng. 5xx hoặc ném lỗi là hỏng.
- **Lần gọi hỏng** = hệ ngoài không trả lời dùng được. Từ chối vì token, key riêng hay dữ liệu của người dùng thì hệ ngoài vẫn tốt. Tài khoản GitHub và key AI chung là của app, bị từ chối thì là hỏng với mọi người. Bảo gọi chậm lại (429) đếm riêng, không phải hỏng.
- **Không tính là lần gọi:** người dùng đã bỏ request; admin đang thử địa chỉ Jira, địa chỉ hay key AI; chưa gọi ra ngoài (thiếu cấu hình, nội dung quá dài); bản dịch lấy từ cache. Thời gian chờ của chúng vẫn được trừ khỏi route. Lúc đợi theo lời Slack (`Retry-After`), dùng chung lần gọi GitHub của người khác, và kiểm môi trường cũng vậy.
- **Một lần gọi** là một việc nhờ hệ ngoài, không phải một request HTTP: quét một board nhiều trang là một, đọc worklog một khoảng ngày là một, dịch một issue là một. Riêng Slack mỗi trang là một.
- **Job dịch chờ** tính từ lúc chạy được: lúc vào hàng, giờ hẹn thử lại, hoặc lúc job lỗi được bấm dịch lại. Không gồm lúc app tắt, máy ngủ hay hàng đợi bị admin tạm dừng. Job còn đang chờ cũng nâng "chờ lâu nhất" của giờ đó, để hàng đợi kẹt không bị giấu.
- **App đứng (`stall`):** app chạy một luồng, một việc nặng làm mọi request khác phải đợi mà đồng hồ của từng route không thấy. Cứ 5 phút ghi lần đứng lâu nhất.
- **Máy, mỗi ngày một hàng:** CPU cả máy cao nhất (trung bình 5 phút) và lúc đạt; RAM cả máy cao nhất, tổng RAM; RAM của app cao nhất; ổ chứa dữ liệu còn trống, tổng; cỡ DB. Ổ đĩa và DB lấy lần đọc mới nhất.
- **Mốc chậm:** đếm số lần chậm hơn 1, 2, 3, 5, 10 giây. Ngưỡng admin chỉnh được ở 226 phải là một trong các mốc này.
- **Giữ:** theo giờ 30 ngày; theo ngày và số của máy 365 ngày; tự xoá ở lần ghi đầu tiên của mỗi ngày.

## Acceptance criteria

```gherkin
Scenario: AC-1 Đo mọi route
  When người dùng mở và bấm trong app, kể cả request web tự hỏi lại
  Then mỗi route có số lần, tổng thời gian, lâu nhất, số lần hỏng, số lần chậm hơn từng mốc của giờ đó và của ngày VN đó
  And request 401, 403, luồng đẩy và hai route số đo không được tính

Scenario: AC-2 Hệ ngoài chậm không làm app bị coi là chậm
  Given một route xử lý 50 mili giây và chờ Jira, AI song song hơn một giây
  Then route được ghi 50 mili giây
  And Jira và AI mỗi bên một lần gọi với đúng thời gian của nó

Scenario: AC-3 Lần gọi hệ ngoài
  When GitHub, Jira, Slack hoặc AI mất mạng, hết giờ hay trả sai dạng
  Then lần gọi đó là hỏng
  When hệ ngoài từ chối token hay key riêng của người dùng
  Then lần gọi đó không hỏng
  When hệ ngoài bảo gọi chậm lại
  Then lần gọi đó được đếm riêng
  When người dùng đã bỏ, hoặc admin đang thử địa chỉ
  Then không đếm lần nào
  And kết quả và lỗi tới nơi gọi giữ nguyên

Scenario: AC-4 Hàng đợi dịch
  Given một issue vào hàng lúc 10:00
  When tới lượt dịch lúc 10:22
  Then giờ đó có một lần chờ 22 phút
  When job còn đang chờ
  Then chờ lâu nhất của giờ vẫn được nâng theo nó
  When hàng đợi bị tạm dừng, app tắt hay máy ngủ
  Then khoảng đó không tính là chờ

Scenario: AC-5 Job lỗi được dịch lại
  Given một job hỏng từ ba ngày trước
  When admin bấm Dịch lại
  Then thời gian chờ tính từ lúc bấm, không phải ba ngày
  And thứ tự lấy job không đổi

Scenario: AC-6 Máy
  When app chạy được 5 phút
  Then có số CPU, RAM, ổ đĩa, DB của ngày hôm đó
  When CPU hay RAM các lần đọc sau thấp hơn
  Then số cao nhất giữ nguyên, ổ đĩa và DB theo lần đọc mới
  When không đọc được ổ đĩa
  Then các số khác vẫn được ghi

Scenario: AC-7 Tự xoá
  When có lần ghi đầu tiên của hôm nay
  Then số theo giờ quá 30 ngày, số theo ngày và số của máy quá 365 ngày bị xoá

Scenario: AC-8 Đo không làm hỏng hay làm chậm việc chính
  Given không ghi được DB
  Then response, lần dịch và lần quét giữ nguyên, log có một dòng cho cả chuỗi hỏng
  When DB ghi được trở lại
  Then số đang gộp được ghi, không mất, không cộng đôi
  When app tắt êm
  Then số đang gộp được ghi nốt
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/server/monitoring/speed-watch.test.ts`, `apps/app/src/contexts/monitoring/application/record-speed.test.ts` |
| AC-2 | unit | `apps/app/src/server/monitoring/speed-watch.test.ts` |
| AC-3 | unit | `apps/app/src/server/monitoring/speed-watch.test.ts`, `apps/app/src/shared/ai-outcome.test.ts`, và test cạnh lớp đo của từng hệ ngoài |
| AC-4, AC-5 | unit | `apps/app/src/tools/translator/contexts/translation/application/translation-worker.test.ts`, `apps/app/src/tools/translator/contexts/translation/infrastructure/sqlite-translation-job-repository.test.ts` |
| AC-6 | unit | `apps/app/src/shared/infrastructure/machine/node-machine-probe.test.ts`, `apps/app/src/contexts/monitoring/application/measure-machine.test.ts`, `apps/app/src/composition-root.speed.wiring.test.ts` |
| AC-7, AC-8 | unit | `apps/app/src/contexts/monitoring/application/record-speed.test.ts`, `apps/app/src/lifecycle.test.ts`, `apps/app/src/composition-root.speed.wiring.test.ts` |

## Hợp đồng API
Không có route mới. 226 và 228 đọc qua `SpeedRepository`.

## Tác động domain
- Thuật ngữ mới: Số đo tốc độ, Lần gọi hệ ngoài, Thời gian chờ dịch, App đứng, Số của máy theo ngày (`docs/domain/ubiquitous-language.md`).
- Context Số đo vận hành thêm model tốc độ và máy (`docs/domain/bounded-contexts/monitoring.md`). Không event.
- Translation: `TranslationJob` thêm `waitingSince`, chỉ để đo, không đổi thứ tự hay cách chạy job.
- Port mới: `ExternalCalls` (`apps/app/src/shared/ports/external-calls.port.ts`), `MachineProbe` (`apps/app/src/shared/ports/machine-probe.port.ts`), `SpeedRepository` (`apps/app/src/contexts/monitoring/application/speed-repository.port.ts`). Migration `0055-speed-machine`.
- ADR: bổ sung `docs/architecture/adr/0086-operations-metrics.md`.

## UI
Không có màn hình.

## Hiệu năng
- Cỡ dữ liệu: khoảng 150 route và mười chuỗi khác. Ước lượng 40 chuỗi mỗi giờ có người dùng: dưới 30 nghìn hàng theo giờ, dưới 60 nghìn hàng theo ngày trong một năm. RAM giữ tối đa 2.000 chuỗi chờ ghi.
- Mỗi request thêm hai lần đọc đồng hồ và một lần cộng trong RAM. Cứ 5 phút một transaction nhỏ và một lần đọc máy; không gọi chương trình ngoài.
- Gọi AI: không.
- DB đang bị tiến trình khác khoá thì lần ghi có thể chặn app tới 5 giây, tối đa một lần mỗi 5 phút.

## Ngoài phạm vi
- Đọc số đo ra API hay màn hình, ngưỡng nghẽn, cảnh báo (226, 227, 228).
- Dung lượng theo loại dữ liệu, cỡ thư mục sao lưu (228).
- CPU của riêng app và của Claude CLI.

## Để 226, 227, 228 lưu ý
- Tỷ lệ chậm của app = tổng `slower[mốc]` chia tổng `count` của các chuỗi `request`. Request web tự hỏi lại rất nhiều và rất nhanh, nên tỷ lệ chung dễ thấp: nên xem thêm từng route.
- `stall` có `count` là số nhịp 5 phút, không phải số lần đứng. App đứng lâu thì route vẫn có vẻ nhanh.
- `wait/translate` có thể có `count` 0 mà `maxMs` lớn: cả giờ không job nào tới lượt. Số job đang xếp hàng và job đang chờ lâu nhất lúc này thì hỏi hàng đợi, đừng đọc số đo.
- Tỷ lệ lỗi hệ ngoài "trong 1 giờ" đọc từ hai giờ tròn gần nhất; số của tối đa 5 phút gần nhất còn nằm trong RAM. Ít lần gọi thì một lần hỏng đã vượt 5%: cần thêm số lần tối thiểu.
- RAM cả máy và RAM của app là hai đỉnh, có thể ở hai lúc khác nhau.
- Trên macOS, RAM đang dùng có thể cao hơn Activity Monitor vì Node không trừ phần hệ điều hành giữ tạm.
- Ngày không bật app thì không có hàng nào.
- Máy ngủ dưới hai phút thì không phân biệt được với chờ.
- Đọc danh sách channel dài có hạn tổng 20 giây; trang cuối bị cắt vì hết hạn vẫn đếm là Slack hỏng.

## Câu hỏi mở
Không.

## Kế hoạch implement
1. Domain, port, adapter SQLite, migration 0055; `RecordSpeed` gộp trong RAM.
2. Đọc máy (`NodeMachineProbe`) và nhịp 5 phút (`MeasureMachine`), lắp trong `lifecycle`.
3. Móc quanh route và lớp đo cho GitHub, Jira, Slack, AI.
4. `waitingSince` của job dịch, worker báo thời gian chờ.
5. Lắp ở `composition-root.ts`, harness, test kiến trúc, docs.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-29 | Phiên duet, orchestrator tự viết spec (không giao `analyst`), đối chiếu bản thiết kế trang Tốc độ. GATE 1 tự duyệt theo quyền uỷ của chiến dịch. 8 AC |
| 1b Tư vấn | 2026-12-29 | Không gọi advisor: ADR-0086 đã chốt chỗ móc, cách gộp và thời gian giữ. Quyết thêm: tự trừ lúc chờ hệ ngoài thay vì khai từng route; đo app đứng; job dịch có `waitingSince` riêng |
| 2 Design | – | Không áp dụng: Cần UI: không |
| 3 Khoá hành vi | – | Không có e2e: không có màn hình hay route mới; khoá bằng unit |
| 4 Implement | 2026-12-29 | Orchestrator tự viết (không giao `implementer`) |
| 5 Verify | 2026-12-29 | Tại chỗ: typecheck, toàn bộ unit, khoá e2e xanh. Kiểm migration và e2e do CI của PR #59 chạy |
| 6 Review | 2026-12-29 | Độc lập: `general-purpose` theo `reviewer.md`, kèm vai solution-advisor. CHANGES_REQUESTED: 1 must-fix (máy ngủ dậy thì cả đêm bị ghi là chờ dịch), 4 should-fix (tạm dừng lúc hết slot; đợi `Retry-After` của Slack, kiểm Claude CLI, dùng chung lần gọi GitHub bị tính là app chậm), 4 nit. Đã sửa 8, một nit về Slack ghi vào phần lưu ý; có test cho từng ca. Phần sửa do orchestrator tự soát, chưa review lại |
| 6b Có gì mới | 2026-12-29 | Không có note: orchestrator tự soạn (không giao `whats-new-writer`), vì story không đổi gì người dùng thấy |
