# 220 — Đếm lượt dùng theo người, tool, ngày

- Trạng thái: done
- Tool: platform (dùng chung)
- Context: Số đo vận hành (`contexts/monitoring`, mới)
- Cần UI: không
- Epic: `docs/product/epics/app-operations.md` (mốc 1). Phần `b` (server) xong trước, phần `f` (web gửi tín hiệu) làm sau.

## User story
Là admin, tôi muốn app đếm ai dùng tool nào mỗi ngày và có bao nhiêu người dùng cùng lúc, để sau này biết ai chưa dùng, ai lâu không dùng, và app đang gánh bao nhiêu người.

Story này chỉ bắt đầu ghi số. Chưa có màn hình nào: trang Mức sử dụng là 224, trang Tốc độ là 226.

## Luật
- **Lượt mở:** một màn hình của tool được mở lúc tab đang hiện. Web báo.
- **Lượt thao tác:** route ghi của tool trả 2xx. Server tự đếm, web không báo.
- **Không tính:** mọi `GET`; route ghi trả lỗi; route ghi mà web tự gọi hoặc chỉ kiểm tra để hiện hộp thoại; trang ngoài tool (Tài khoản, khu Quản trị), kể cả khi route của trang đó mang id tool (cấu hình Jira, Slack, quyền của board).
- **Ngày** là ngày giờ VN lúc server nhận.
- **Đang dùng:** có lượt dùng trong 5 phút gần nhất, ở bất kỳ tool nào. Một người mở nhiều tab vẫn là một.
- **Giữ 365 ngày.** "Có dùng trong ngày" = có hàng của ngày đó.

## Acceptance criteria

```gherkin
Scenario: AC-1 Đếm lượt mở theo người, tool, ngày
  Given hai người có tool Todo
  When người thứ nhất báo mở Todo hai lần, người thứ hai một lần, trong cùng ngày VN
  Then người thứ nhất có một hàng Todo của ngày đó với 2 lượt mở, người thứ hai có 1
  And báo lúc 23:59 và 00:00 giờ VN vào hai ngày khác nhau

Scenario: AC-2 Server tự đếm thao tác
  Given người dùng có tool Todo
  When họ thêm một sticky và server trả 2xx
  Then hàng Todo hôm nay của họ tăng 1 lượt thao tác, lượt mở không đổi

Scenario: AC-3 Việc không phải người dùng làm thì không đếm
  When có GET, route ghi trả 4xx hay 5xx, route ghi web tự gọi, hoặc thao tác ở khu Quản trị và Tài khoản
  Then không số nào đổi

Scenario: AC-4 Báo mở với tool lạ hoặc tool không được cấp
  When báo mở với id tool không có thật, thân thừa trường, hay thân quá dài
  Then 400 invalid_input và không ghi gì
  When member báo mở một tool họ không được cấp
  Then 200 như thường và không ghi gì
  When chưa đăng nhập
  Then 401

Scenario: AC-5 Số người dùng cùng lúc cao nhất trong ngày
  Given ba người có lượt dùng trong vòng 5 phút
  Then số cao nhất của hôm nay là 3, kèm giờ đạt số đó, không kèm tên ai
  When sau 5 phút chỉ còn một người dùng
  Then số cao nhất vẫn là 3
  When app chạy lại rồi có một người dùng
  Then số cao nhất vẫn là 3

Scenario: AC-6 Tự xoá sau 365 ngày
  Given có số đếm của 365 ngày trước và 366 ngày trước
  When có lượt dùng đầu tiên của hôm nay
  Then số của 366 ngày trước bị xoá, số của 365 ngày trước còn

Scenario: AC-7 Ghi số hỏng không ảnh hưởng việc chính
  Given không ghi được số đo
  When người dùng thêm một sticky
  Then sticky vẫn được thêm và server vẫn trả thành công
  And log có một dòng báo ghi hỏng, không có tên người dùng

Scenario: AC-8 Đếm lượt dùng không làm tab khác tải lại
  When web báo mở một màn hình
  Then server không phát tín hiệu đẩy nào

Scenario: AC-9 Web báo khi mở màn hình của tool
  Given người dùng đã đăng nhập, tab đang hiện
  When họ mở một màn hình của Todo, rồi chuyển sang Backlog
  Then Todo có 1 lượt mở, translator có 1 lượt mở
  And một lần mở có chuyển hướng (vd /todo sang màn con) chỉ tính một
  When họ mở một issue trong khung đọc cạnh danh sách
  Then translator thêm 1 lượt mở, dù địa chỉ trang chỉ đổi phần sau dấu hỏi
  When họ đổi bộ lọc, gõ ô tìm, hoặc mở trang Tài khoản hay khu Quản trị
  Then không thêm lượt mở

Scenario: AC-10 Tab ẩn không tính
  When một màn hình được mở trong tab nền
  Then chưa có lượt mở nào
  When người dùng chuyển sang tab đó
  Then có 1 lượt mở

Scenario: AC-11 Quay lại sau khi để lâu
  Given tab đã báo mở một màn hình
  When người dùng rời tab rồi quay lại trong vòng 5 phút
  Then không thêm lượt mở
  When quay lại sau 5 phút trở lên
  Then thêm 1 lượt mở
  And tab luôn hiện ở màn hình phụ thì tính là quay lại khi cửa sổ được chọn lại

Scenario: AC-12 Báo hỏng thì im lặng
  Given server không nhận được tín hiệu
  When người dùng mở một màn hình
  Then màn hình dùng bình thường, không câu báo lỗi, không gửi lại
```

| AC | Khoá bằng | File | Phần |
|---|---|---|---|
| AC-1 | unit | `apps/app/src/server/monitoring/usage-api.test.ts`, `apps/app/src/contexts/monitoring/application/record-usage.test.ts` | b |
| AC-2, AC-3 | unit | `apps/app/src/server/monitoring/usage-api.test.ts` | b |
| AC-4, AC-8 | unit | `apps/app/src/server/monitoring/usage-api.test.ts` | b |
| AC-5, AC-6 | unit | `apps/app/src/contexts/monitoring/application/record-usage.test.ts` | b |
| AC-7 | unit | `apps/app/src/server/monitoring/usage-api.test.ts`, `apps/app/src/contexts/monitoring/application/record-usage.test.ts` | b |
| AC-9 – AC-12 | e2e | `e2e/specs/220-usage-counts.spec.ts` | f |

## Hợp đồng API
`POST /api/usage` — `{ tool: "app", access: "self" }`, `Content-Type: application/json`, trần thân 256 byte.

| | |
|---|---|
| Thân | `{ "tool": "<id>" }`, strict. Id hợp lệ: `USAGE_TOOLS` ở `apps/app/src/server/tool-catalog.ts` (`translator`, `worklog-assistant`, `todo`, `slack-catchup`) |
| 200 | `{ "ok": true }`, cả khi người gọi không có tool đó hay ghi hỏng (không ghi gì) |
| 400 | `invalid_input` |
| 401, 403, 415 | như mọi route `self` (403 khi đang buộc đổi mật khẩu) |

Người dùng và ngày lấy từ phiên và đồng hồ server, không nhận từ thân. Web gửi một lần rồi thôi: không đọc kết quả, không gửi lại, không làm mới query nào.

Server không biết màn hình nào, nên web tự quyết màn nào được báo: màn của tool trong `USAGE_TOOLS`, kể cả `/queue` và `/status`; không báo màn cấu hình `/worklog-assistant/admin` và `/slack-catchup/admin`, vì đó là việc quản trị.

Harness cho e2e của phần `f`: `GET /__test__/usage` → `{ days: [{ day, userId, tool, opens, actions }], peaks: [{ day, users, at }] }`, mới nhất trước. `/__test__/reset` xoá cả hai.

## Tác động domain
- Thuật ngữ mới: Lượt mở, Lượt thao tác, Người đang dùng, Số cùng lúc cao nhất (`docs/domain/ubiquitous-language.md`).
- Context mới: `docs/domain/bounded-contexts/monitoring.md`. Không event.
- Port mới: `UsageRepository` (`apps/app/src/contexts/monitoring/application/usage-repository.port.ts`), adapter SQLite, migration `0053-usage-counts`.
- ADR: `docs/architecture/adr/0086-operations-metrics.md`.
- Cờ `notUserAction` ở metadata route: đánh dấu issue đã đọc (web gửi khi mở issue; nút "Đánh dấu đã đọc" dùng chung route nên cũng không tính), đổi project đang xem (link mang `?project=` tự gửi), mốc đã xem màn Project, kiểm môi trường (wizard thêm board tự gửi, nên nút "Kiểm lại" cũng không tính), xem trước quy tắc đóng, và các route cấu hình của admin. Gỡ board và sửa quy tắc đóng cũng khai cờ này vì admin làm ở khu Quản trị; member làm hai việc đó ở Backlog thì mất vài lượt hiếm, chấp nhận. Danh sách đủ khoá ở `apps/app/src/server/monitoring/usage-api.test.ts`.
- Identity & Access: sửa quyền một member không còn làm mới ngày cấp của tool họ đã có (`replaceGrants`). Trước đây mỗi lần lưu là mọi `granted_at` thành hôm nay, nên 224 không phân biệt được "chưa bắt đầu".

## UI
Không có màn hình.

## Hiệu năng
- Cỡ dữ liệu thật và trần: 50 người × 4 tool × 365 ngày = tối đa khoảng 73 nghìn hàng, dưới 5 MB. Danh sách "đang dùng" trong RAM tối đa bằng số tài khoản.
- Mở màn hoặc bấm nút phát bao nhiêu request: mỗi lần mở màn hình thêm một `POST` nhỏ, không chặn màn. Không gọi hệ ngoài. Mỗi lượt dùng là một transaction ghi một hàng theo khoá chính; lượt đầu tiên của ngày thêm một lần xoá theo khoá.
- Gọi AI: không.
- Chờ quá 1 giây thì người dùng thấy gì: không có gì để chờ.

## Ngoài phạm vi
- Đọc số ra API hay màn hình (224, 226). Chưa admin nào xem được số này qua app.
- Ghi lỗi (221), tốc độ và máy (222).
- Báo cho member biết app đếm gì: user đã bỏ trang đó (epic, 2026-12-29).

## Để 224 và 226 lưu ý
- "Chưa bắt đầu" = không có hàng nào và được cấp chưa quá 365 ngày. Được cấp lâu hơn mà không có hàng nào thì chỉ biết "không dùng trong 365 ngày qua".
- Số chỉ có từ ngày deploy. Trong 30 ngày đầu chưa kết luận được "lâu không dùng".
- Admin có mọi tool ngầm định nên không có ngày được cấp.
- Ngày cấp của member đã bị sửa quyền trước khi 220 deploy là ngày sửa gần nhất, không phải ngày cấp đầu tiên.
- Mỗi lần đổi đường dẫn hoặc sang một issue là một lượt mở: đọc issue trong khung, mở trang đầy đủ rồi Back là 3 lượt. Màn hiện "không tìm thấy" issue hay memo vẫn tính.
- So các tool bằng số người và số ngày có dùng, không bằng lượt thao tác: kéo một sticky là một lượt, log cả lô lên Jira cũng là một.

## Câu hỏi mở
Không.

## Kế hoạch implement
1. Domain: cửa sổ người đang dùng, mốc xoá; migration 0053; port và adapter SQLite.
2. `RecordUsage`, dòng log `[usage]`.
3. `USAGE_TOOLS`, route `POST /api/usage`, móc đếm thao tác sau route ghi, route im lặng với tín hiệu đẩy.
4. Lắp ở `composition-root.ts` (cả hai nhánh), `server/app.ts`, harness.
5. Test kiến trúc, docs.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-29 | Phiên duet, orchestrator tự viết spec và ADR-0086 (không giao `analyst`). GATE 1 tự duyệt theo quyền uỷ của chiến dịch. 12 AC, phần b giữ AC-1 – AC-8 |
| 1b Tư vấn | 2026-12-29 | advisor (solution): khuyên giữ ghi thẳng DB; quyết như khuyên. Nhận thêm: cờ `notUserAction` thay danh sách chuỗi, loại `viewing-project`, `close-rule/inspect` và route cấu hình của admin, giữ `granted_at`, tính mở issue trong khung đọc (AC-9), tính cửa sổ được chọn lại (AC-11). Không làm: giữ tên người đang dùng cho 224, vì trang đó dùng số theo ngày |
| 4 Implement | 2026-12-29 | Orchestrator tự viết (không giao `implementer`): context `monitoring`, migration 0053, route, móc đếm, harness, luật L20 |
| 5 Verify | 2026-12-29 | Tại chỗ: typecheck, toàn bộ unit, khoá e2e, migration xanh. e2e do CI của PR #59 chạy |
| 6 Review | 2026-12-29 | Độc lập: `general-purpose` theo `reviewer.md`, kèm vai solution-advisor. CHANGES_REQUESTED: 2 must-fix (thiếu cờ ở `status/checks`; gỡ board và sửa quy tắc đóng ở khu Quản trị vẫn bị đếm), 3 should-fix, 4 nit. Đã sửa hết ở `81071972`; phần sửa do orchestrator tự soát, chưa review lại |
| 1f Phạm vi phần f | 2026-12-30 | Không màn hình: bỏ bước 2, 5b, 5c. advisor: bỏ qua — ADR-0086 đã chốt cách đo. Mốc trước khi làm: CI của PR #59 xanh ở `f36bce35`. Làm rõ: 5 phút của AC-11 tính từ lúc rời tab hoặc cửa sổ mất focus; trang bị chặn vì thiếu quyền không tính; đóng khung đọc không tính, mở lại hay chuyển sang issue khác thì tính |
| 3 Khoá hành vi | 2026-12-30 | `e2e-writer`: 16 test cho AC-9 – AC-12, đỏ cả 16 vì web chưa gửi tín hiệu. User duyệt, khoá ở `f810ff58` |
| 4 Implement phần f | 2026-12-30 | `implementer` ở `4ef1bc3c`: `apps/app/web/src/app/usage/`, nghe router ở một chỗ, không sửa từng màn |
| 5 Verify phần f | 2026-12-30 | Tại chỗ: typecheck, unit, khoá e2e, migration, bundle, 16 e2e của 220 xanh. CI của PR #59 xanh toàn bộ ở `4ef1bc3c`, gồm e2e. Sau khi sửa theo review: typecheck, unit web và docs, bundle, e2e 220 chạy lại xanh |
| 6 Review phần f | 2026-12-30 | Độc lập: `reviewer` — APPROVED, không must-fix. Đã sửa: test cho điều kiện chặn, địa chỉ gõ tay khác dạng chuẩn, hằng `USAGE_PATH`. Để lại: cửa sổ chưa từng được chọn từ lúc tải, đổi người ở tab khác trong 5 phút (hiếm). Chưa thử trên Chrome, Edge thật ở Windows |
| 6b Có gì mới | 2026-12-30 | `whats-new-writer`: không có note |
