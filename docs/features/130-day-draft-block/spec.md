# 130 — Khối "Nháp chưa log" trên trang Worklog theo ngày

- Trạng thái: done
- Tool: worklog-assistant
- Context: **Worklog** (chỉ web: trang `/worklog-assistant/day` đọc thêm `GET /api/worklog-assistant/drafts?date=` của 095). Không route mới, không đổi API, không migration, không đọc Jira thêm
- Cần UI: có

> **Nguồn:** dòng 130 của `docs/product/roadmap.md` (Đề xuất của user 2026-12-22, Đợt 1); chiến dịch `daily-quick-wins`, mục "User đã chốt" (2026-12-23): "130: Jira lỗi vẫn hiện khối 'Nháp chưa log'".
>
> **Đã đọc (2026-12-23, nhánh `claude/vigilant-feynman-345kar`, HEAD `fbcbbf0`):** `CLAUDE.md`, `.claude/skills/feature/SKILL.md`, `.claude/skills/campaign/SKILL.md`, `docs/product/tools/worklog-assistant/README.md`, spec 090 (trang ngày), 095 (nháp theo ngày, `GET /drafts`), 096 (log xong thì dòng rời nháp); web `features/day/*`, `features/chat/{api.ts,use-draft-board.ts,WorklogChatPage.tsx}`, `features/reminder/*`, `apps/app/web/CLAUDE.md`; e2e `090`, `096` (cách đặt nháp bằng `PUT /drafts/:date`).

## User story
Là người dùng Worklog Assistant, tôi muốn thấy ngay trên trang "Worklog theo ngày" những dòng nháp của ngày đó chưa log lên Jira, với tổng giờ nháp tách riêng khỏi tổng đã log, để biết còn phải log gì mà không phải mở trang soạn.

## Hành trình
Vai: member dùng Worklog Assistant hằng ngày (`docs/product/users.md`). Cuối ngày mở "Worklog theo ngày" (mục nav đầu nhóm) xem đã đủ giờ chưa. Hôm nay trang chỉ hiện worklog đã log trên Jira; nháp soạn bằng chat mà chưa log thì không thấy, dễ quên. Sau story: dưới khối tổng của Jira có khối "Nháp chưa log" liệt kê các dòng nháp của ngày đang xem và "Tổng nháp: …"; bấm "Mở trang soạn" để sửa hoặc log. Ngày không có nháp thì không có khối. Jira lỗi hay chưa kết nối thì khối nháp vẫn hiện (nháp nằm trong app, không cần Jira).

## Hiện trạng (dữ kiện, đọc repo 2026-12-23)
- Trang ngày (`features/day/WorklogDayPage.tsx`) chỉ gọi `GET /worklogs` (đọc Jira đúng một lần mỗi lần mở / đổi ngày / Làm mới / Thử lại, query tắt).
- Nháp một ngày đọc bằng `GET /drafts?date=` (095; `read`, đọc DB, không gọi Jira, không cần kết nối Jira; `date` bắt buộc; ngày sai hoặc tương lai → `400 invalid_date`). Dòng log xong bị xoá khỏi nháp cùng transaction (096), nên **nháp = dòng chưa log**.
- `durationMinutes` có thể `null` (dòng thiếu giờ, 095): không cộng vào tổng.
- Feature `chat` đã import `day/index.ts`; nếu `day` import `chat` sẽ thành vòng. `GET /drafts` là API công khai của tool, web khai báo lại DTO theo feature (`apps/app/web/CLAUDE.md`).
- Trang ngày không có `?date=` thì chưa biết ngày tới khi đọc Jira xong; khi Jira lỗi (422) hay chặn (409) phản hồi không mang `today`. Query nhắc 092 (`useWorklogReminder`, mount sẵn ở shell cho người thấy tool) có `today` của server — trang chat 095 đã dùng cách này.
- e2e 090 đã khoá: các test không đặt nháp nào; kiểm `worklog-day-total`, `worklog-day-row`, số link "ABC-1"/"OPS-7", và chỉ đếm request `GET /worklogs`.

## Phản biện story
1. Không trùng 095: trang chat là nơi **sửa** nháp; khối này chỉ xem + link. Không thêm nút log hay sửa (story nói "chỉ xem").
2. **Tổng phải tách riêng** để không nhầm "đã log" với "định log": khối có câu "Tổng nháp: …" riêng và một câu nói rõ chưa log, không cộng vào tổng ở trên. "Tổng: …" của 090 giữ nguyên (chỉ Jira).
3. **e2e 090 không phải đổi:** khối ẩn khi ngày không có nháp (D-2), testid khác hẳn 090, khối không có link ticket; đọc nháp không gọi Jira nên số lần đọc Jira 090 kiểm vẫn đúng.
4. Rủi ro nhỏ: khối có thể hiện trước khối Jira (đọc DB nhanh hơn). Chấp nhận, khối nằm dưới nên không đẩy nội dung Jira.

## Quyết định thiết kế (orchestrator tự chốt theo quyền uỷ toàn bộ của chiến dịch)
- **D-1 Ngày của khối:** `?date=` của URL nếu có; không có thì ngày của lần đọc Jira thành công; chưa có thì `today` của query nhắc. Chưa biết ngày → chưa đọc nháp.
- **D-2 Khi nào hiện:** chỉ khi đọc nháp thành công và ngày có ≥ 1 dòng. Ngày không có nháp, ngày sai/tương lai (`400 invalid_date`) hay trang ở trạng thái `invalid_date` → không có khối. Đọc nháp lỗi (mạng, phản hồi hỏng) → khối chỉ có câu lỗi + "Thử lại", không im lặng.
- **D-3 Hiện cả khi Jira lỗi hoặc chưa kết nối** (user chốt cho Jira lỗi; orchestrator mở rộng cho `unset` / `not_connected` / `needs_reentry` vì nháp không cần Jira): khối nằm dưới Notice.
- **D-4 Chỉ xem:** không ô nhập, không nút sửa/xoá/log trong bảng. Ticket là chữ (không link Jira: ticket của nháp có thể chưa tồn tại).
- **D-5 Đọc nháp:** query bật, `gcTime: 0` (mở lại trang luôn đọc mới), tải lại khi focus và theo luồng đẩy như mọi query rẻ; không bao giờ ghi. DTO khai báo lại trong `features/day/api.ts`, query key riêng `["worklog-assistant","day-drafts",date]` (không dùng chung khoá với form của trang chat).
- **D-6 Tổng nháp:** cộng `durationMinutes` khác `null`, định dạng như 090 (`formatWorklogDuration`). Có dòng thiếu giờ → câu đếm "N dòng thiếu giờ, chưa tính vào tổng nháp.", ô Giờ của dòng đó ghi "Thiếu giờ".
- **D-7 Advise (1b):** bỏ qua — chỉ đọc một API có sẵn ở web, không đổi kiến trúc, dữ liệu, bảo mật hay hệ ngoài.

## Acceptance criteria
Dữ liệu chung: đồng hồ server 10:00 thứ Sáu 11/12/2026 giờ VN (`2026-12-11T03:00:00Z`); admin đã đặt địa chỉ Jira; mai chỉ được cấp Worklog Assistant, đã kết nối Jira; Jira của mai ngày 11/12 có worklog 2h (ABC-1). Nháp đặt bằng `PUT /drafts/:date` (095) với phiên của người dùng.

```gherkin
Scenario: AC-1 Ngày có nháp: khối "Nháp chưa log" với tổng riêng
  Given nháp 11/12 của mai: "SM-1" tham chiếu "sao-mai/web#12" 90 phút "Sửa form đăng nhập"; "SM-2" 60 phút "Họp daily"
  When mai mở "Worklog theo ngày" (không có ngày trên địa chỉ)
  Then trang có khối "Nháp chưa log" với hai dòng đúng thứ tự: ticket, tham chiếu (trống thì "—"), mô tả, giờ ("1h 30m", "1h")
  And khối ghi "Tổng nháp: 2h 30m" và câu "Chưa log lên Jira, không cộng vào tổng ở trên."
  And "Tổng: 2h" của Jira không đổi
  And link "Mở trang soạn" dẫn tới "/worklog-assistant/chat?date=2026-12-11"
  And Jira chỉ bị đọc một lần

Scenario: AC-2 Ngày không có nháp thì không có khối; đổi ngày đọc nháp của ngày mới
  Given mai có nháp ngày 10/12, không có nháp ngày 11/12
  When mai mở trang ngày 11/12
  Then không có khối "Nháp chưa log"
  When mai bấm "Ngày trước"
  Then khối "Nháp chưa log" hiện các dòng của 10/12 và link "Mở trang soạn" tới ngày 10/12

Scenario: AC-3 Dòng thiếu giờ
  Given nháp 11/12 của mai có một dòng 60 phút và một dòng không có giờ, không có ticket
  When mai mở trang ngày 11/12
  Then dòng không có giờ ghi "Thiếu giờ" ở ô Giờ và ticket "—"
  And "Tổng nháp: 1h" và câu "1 dòng thiếu giờ, chưa tính vào tổng nháp."

Scenario: AC-4 Jira lỗi hoặc chưa kết nối vẫn hiện nháp
  Given nháp 11/12 của mai có một dòng 90 phút
  And Jira trả lỗi HTTP 503 khi đọc worklog của mai
  When mai mở trang ngày (không có ngày trên địa chỉ)
  Then trang báo lỗi đọc Jira như 090 và vẫn có khối "Nháp chưa log" với "Tổng nháp: 1h 30m"
  Given an (chỉ Worklog Assistant) chưa kết nối Jira và có nháp 11/12 một dòng 30 phút
  When an mở trang ngày
  Then trang báo chưa kết nối Jira như 090 và vẫn có khối "Nháp chưa log" với "Tổng nháp: 30m"

Scenario: AC-5 Chỉ xem, chỉ nháp của chính mình
  Given mai và an đều có nháp 11/12
  When mai mở trang ngày 11/12
  Then khối chỉ có dòng nháp của mai
  And trong khối không có ô nhập hay nút nào, mở trang không gửi lệnh ghi nháp nào

Scenario: AC-6 Ngày không hợp lệ thì không có khối
  Given mai có nháp 11/12
  When mai mở trang ngày với ngày trên địa chỉ là "2026-12-12" (tương lai)
  Then trang báo ngày không hợp lệ như 090 và không có khối "Nháp chưa log"
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e | e2e/specs/130-day-draft-block.spec.ts |
| AC-2 | e2e | e2e/specs/130-day-draft-block.spec.ts |
| AC-3 | e2e + unit (`draftBlockView`) | e2e/specs/130-day-draft-block.spec.ts, apps/app/web/src/tools/worklog-assistant/features/day/day-drafts-logic.test.ts |
| AC-4 | e2e + unit (`draftDateOf`) | e2e/specs/130-day-draft-block.spec.ts, apps/app/web/src/tools/worklog-assistant/features/day/day-drafts-logic.test.ts |
| AC-5 | e2e | e2e/specs/130-day-draft-block.spec.ts |
| AC-6 | e2e | e2e/specs/130-day-draft-block.spec.ts |

## Tác động domain
- Thuật ngữ mới: không (dùng "Nháp", "Dòng nháp", "Tổng ngày" của 095; "Nháp chưa log" là nhãn UI).
- Aggregate / invariant / event: không đổi.
- Port: không. ADR: không.

## UI
Không có canvas Design Artifact (phiên cloud không có agent `designer`; GATE 2 tự duyệt theo quyền uỷ): khối theo mẫu thẻ viền của khối tổng 090 (`.block`), bảng theo mẫu bảng worklog 090.

- Vị trí: dưới khối tổng / Notice lỗi / Notice kết nối của trang ngày, cùng cột.
- `section` `worklog-day-drafts` (`aria-labelledby` h3, `data-date`, `data-count` = số dòng, `data-minutes` = tổng phút có giờ):
  - h3 "Nháp chưa log"; bên phải link "Mở trang soạn" `worklog-day-drafts-link` → `/worklog-assistant/chat?date=<ngày>`.
  - "Tổng nháp: Xh Ym" `worklog-day-drafts-total` (`data-minutes`).
  - "Chưa log lên Jira, không cộng vào tổng ở trên." `worklog-day-drafts-note`.
  - Có dòng thiếu giờ: "N dòng thiếu giờ, chưa tính vào tổng nháp." `worklog-day-drafts-missing` (`data-count`).
  - Bảng `worklog-day-drafts-list` (tên bảng = h3), cột Ticket · Tham chiếu · Mô tả · Giờ; dòng `worklog-day-draft-row` (`data-entry-id`); ô `worklog-day-draft-ticket` (chữ mono, trống "—"), `worklog-day-draft-ref` (trống "—"), `worklog-day-draft-description` (một dòng, cắt "…", `title` toàn văn), `worklog-day-draft-duration` (`data-minutes`, trống "Thiếu giờ").
  - Đọc nháp lỗi: thay bảng bằng câu "Không đọc được nháp của ngày này." `worklog-day-drafts-error` (`role="alert"`) + nút "Thử lại" `worklog-day-drafts-retry`.

## Ngoài phạm vi
- Sửa, xoá, log nháp ngay trên trang ngày (làm ở trang soạn).
- Khối nháp trên trang Lịch worklog; cộng nháp vào lịch ngày thiếu.
- Đổi "Tổng: …" của 090.

## Câu hỏi mở
- (không — user đã chốt "Jira lỗi vẫn hiện khối"; D-2, D-3 mở rộng ghi ở "Cần user xác nhận" của chiến dịch)

## Kế hoạch implement
1. `features/day/api.ts`: DTO + parse + `fetchDayDrafts` + `dayDraftsQueryKey`; test parse.
2. `features/day/day-drafts-logic.ts`: `draftDateOf`, `draftBlockView`; test.
3. `use-day-drafts.ts`, `DayDrafts.tsx`, copy, CSS; nối vào `WorklogDayPage.tsx`.
4. Hướng dẫn tool (bảng Màn hình), roadmap ✅, whats-new.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-23 | Orchestrator tự phân tích (agent `analyst` chưa đăng ký trong phiên cloud); uỷ toàn bộ → spec approved. 1b bỏ qua (D-7) |
| 2 Design | 2026-12-23 | Không có Design Artifact / agent `designer` trong phiên cloud: UI tối giản theo mẫu thẻ + bảng của 090, tự duyệt theo quyền uỷ |
| 3 Khoá hành vi | 2026-12-23 | Orchestrator tự viết `e2e/specs/130-day-draft-block.spec.ts` (agent `e2e-writer` chưa đăng ký); không chạy được đỏ tại chỗ (máy cloud không có Chromium); `pnpm e2e:lock` theo quyền uỷ |
| 4 Implement | 2026-12-23 | Orchestrator tự làm theo kế hoạch 1–3 (agent `implementer` chưa đăng ký); commit `e90eeba`. e2e 090 không đổi |
| 5 Verify | 2026-12-23 | Không `pnpm install` trên cloud: typecheck, unit, e2e giao CI của PR #45 |
| 5b Dùng thử | – | Bỏ qua: phiên cloud không có trình duyệt cho `user-tester` |
| 6 Review | 2026-12-23 | Tự review diff (agent `reviewer` chưa đăng ký): khối không ghi nháp, không gọi Jira, testid không trùng 090, không vòng import `day` ↔ `chat`. Không còn must-fix. Nit để lại: trang ngày gắn thêm một observer của query nhắc (đã mount ở shell), có thể làm query nhắc tải lại một lần khi mở trang, như trang chat 095 |
| 6b Có gì mới | 2026-12-23 | Có note; orchestrator tự soạn theo `.claude/agents/whats-new-writer.md` (agent chưa đăng ký) |
| 7 PR | 2026-12-23 | Chung PR #45 của chiến dịch; GATE 4 tự duyệt theo quyền uỷ toàn bộ |
