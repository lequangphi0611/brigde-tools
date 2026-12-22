# 144 — Lý do nút log bị khoá, câu "Ngoài bộ rule", tên tab (bugfix)

- Trạng thái: done
- Tool: worklog-assistant (tên tab: platform)
- Context: worklog (chỉ web)
- Cần UI: không
- Loại: bugfix

> Nguồn: `docs/product/tools/worklog-assistant/user-test-2026-12-22.md`, mục 1, 2, 7.

## Lỗi
1. Nháp của ngày chưa có dòng nào đã lưu, người dùng thêm một dòng bằng tay và điền đủ: nút "Log ngày này lên Jira" xám, không câu nào nói phải lưu nháp trước.
2. Chưa có bộ rule: khung chat nói chỉ ticket người dùng **không gõ** mới bị đánh dấu "Ngoài bộ rule", nhưng hộp log gắn nhãn đó cho mọi dòng có ticket.
3. Tên tab trình duyệt là "GH Issue Translator" ở mọi tool.

## Nguyên nhân
1. `apps/app/web/src/tools/worklog-assistant/features/chat/log-batch-logic.ts`, `boardLogView`: `savedEntries === 0` trả về không câu nhắc trước khi xét `dirty`. Spec 096 (UI-5 làm rõ 14) chỉ nghĩ tới nháp trống hẳn.
2. Hai khái niệm chung một nhãn: bảng nháp và chat dùng `ticketSource = outside` (AI tự chọn ticket); hộp log dùng cảnh báo `outside_rules` (không dự án nào trong bộ rule có ticket, gồm cả khi chưa có bộ rule). Câu trong `chat-copy.ts` chỉ đúng với khái niệm đầu.
3. `apps/app/web/index.html` còn tên cũ từ trước khi app thành shell nhiều tool.

## Acceptance criteria
```gherkin
Scenario: AC-1 Nháp chưa lưu dòng nào nói lý do
  Given nháp hôm nay chưa có dòng đã lưu
  When người dùng bấm "Thêm dòng" và điền ticket, giờ, description
  Then nút "Log ngày này lên Jira" vô hiệu và có câu "Lưu hoặc huỷ thay đổi nháp trước khi log."
  When người dùng lưu nháp
  Then câu nhắc biến mất và nút bấm được

Scenario: AC-2 Nháp trống hẳn vẫn không có câu nhắc (chặn hồi quy)
  Given nháp hôm nay trống và không có thay đổi
  Then nút vô hiệu, không câu nhắc

Scenario: AC-3 Câu báo chưa có bộ rule khớp hộp log
  Given người dùng chưa có bộ rule
  Then khung chat ghi "AI vẫn soạn được nháp nhưng chưa biết dự án nào log vào ticket nào, nên khi log, dòng nào cũng có nhãn Ngoài bộ rule. Bạn vẫn log được."

Scenario: AC-4 Tên tab
  When mở app
  Then tên tab là "Bridge Tools"; số ngày thiếu vẫn hiện dạng "(N) Bridge Tools"
```

| AC | Test |
|---|---|
| AC-1, AC-2 | e2e mới + `log-batch-logic.test.ts` |
| AC-3 | e2e 095 đã khoá: đổi đúng một hằng `NO_RULES.body`, **cần user duyệt** |
| AC-4 | e2e mới; 092 AC-7 đọc tên gốc lúc chạy nên không phải sửa |

## Tác động domain
Không. Spec 096 (UI-5 làm rõ 14) và spec 095 (bảng copy) ghi bổ sung.

## Ngoài phạm vi
- Tách hai khái niệm "Ngoài bộ rule" thành hai nhãn khác nhau: đổi thêm copy đã khoá ở 095, 096, 097.
- Mục 3, 4, 5, 6 của lượt dùng thử: cần thiết kế, làm bằng `/feature`.

## Kế hoạch implement
1. `boardLogView`: chỉ bỏ câu nhắc khi nháp trống **và** không bẩn. 2. Sửa câu `noRules.body`. 3. Sửa `<title>`.

## Workflow log
- 2026-12-22: chẩn đoán xong, chờ GATE A.
- 2026-12-22: GATE A user duyệt, gồm ngoại lệ sửa hằng `NO_RULES.body` của e2e 095 đã khoá (không chuyển `/feature`) và nhánh `fix/144-worklog-first-use-copy`.
- 2026-12-22: test viết xong, chờ GATE B. Chưa sửa code: AC-1, AC-3, AC-4 và 095 AC-10 đỏ đúng triệu chứng, AC-2 xanh. Áp thử bản sửa thì xanh, đã gỡ ra.
- 2026-12-22: GATE B user duyệt, đã `pnpm e2e:lock`.
- 2026-12-22: sửa xong. Typecheck, 7301 unit, lock đạt; e2e 723 test: lượt đầu 102 AC-2 đỏ (test đọc nội dung phản hồi sau khi trang đã chuyển), chạy lại trọn phần đó xanh 239/239. Bỏ review: diff nhỏ, không thuộc nhóm bắt buộc. User đã duyệt trước GATE C (e2e xanh thì tạo PR).
