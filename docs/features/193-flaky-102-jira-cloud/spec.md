# 193 — E2e 102 "Jira Cloud" đỏ ngẫu nhiên ở AC-2 (bugfix test)

- Trạng thái: done
- Tool: worklog-assistant (chỉ test)
- Context: không (không sửa code ứng dụng)
- Cần UI: không
- Loại: bugfix (đòi sửa test đã khoá, không đổi AC)

## Lỗi
`e2e/specs/102-jira-cloud.spec.ts` AC-2 thỉnh thoảng đỏ với `response.text: … No resource with given identifier found`, chạy lại thì xanh. Chỉ dev và CI gặp.

## Nguyên nhân
Hàm `captureApi` của file này đọc thân response qua trình duyệt. Trình duyệt bỏ thân response trước khi test đọc xong thì `res.text()` ném lỗi; lỗi chỉ được bắt lúc gọi `seen()` ở cuối test, nên trước đó Playwright coi là lỗi không ai xử lý và làm đỏ cả test. Story 161 đã ghi điểm yếu này ở "Ngoài phạm vi".

## Cách sửa
Dùng nguyên hàm `captureApi` của e2e 089: đọc thân ở phía Node qua `route` rồi mới giao cho trang. Response không đọc được thì test đỏ, không bỏ qua. Điều kiện kiểm và câu chữ giữ nguyên; AC-5 dùng chung hàm nên cũng được sửa.

## Acceptance criteria

```gherkin
Scenario: AC-1 Test không còn đỏ ngẫu nhiên
  When chạy 102 AC-2 nhiều lần, không chạy lại khi trượt
  Then mọi lần xanh

Scenario: AC-2 Test vẫn bắt được lộ thông tin
  Given một response của /api/worklog-assistant/* chứa chuỗi bị cấm
  When chạy 102 AC-2
  Then test đỏ và nêu đường dẫn của response đó
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-2 | e2e (đã khoá, sửa) | `e2e/specs/102-jira-cloud.spec.ts` (kiểm thêm bằng chạy lặp và bản thử, không commit) |

## Tác động domain
Không.

## Ngoài phạm vi
- E2e 030 AC-20 (member đổi mật khẩu) đỏ một lần khi chạy ba phần song song ngày 2026-12-26, chạy lại 8/8 xanh; chưa rõ nguyên nhân, đỏ lần nữa thì điều tra.

## Workflow log

| Bước | Thời điểm | Kết quả |
|---|---|---|
| 0 Chẩn đoán | 2026-12-26 | Bản cũ chạy lặp AC-2: đỏ 1/8, rồi 2/40, cùng lỗi `No resource with given identifier found` |
| GATE A, B | 2026-12-26 | User đồng ý sửa cách đọc response và khoá lại 102 |
| 2 Bản sửa | 2026-12-26 | AC-2 xanh 80/80, cả file 102 xanh 8/8. Bản thử cấm thêm tên hiển thị (có thật trong response) thì AC-2 đỏ ở `/connection` |
| 4 Verify + review | 2026-12-26 | Bỏ review: chỉ đổi cách một hàm test đọc response, chép nguyên hàm đang dùng ở 089, không đụng code ứng dụng. Typecheck xanh; e2e đầy đủ để CI chạy |
| 4b Có gì mới | 2026-12-26 | Không có note (orchestrator tự soạn, lỗi chỉ dev và CI gặp) |
