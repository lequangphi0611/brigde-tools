# 161 — E2e 092 "nhắc giờ Worklog" đỏ ngẫu nhiên ở AC-5, AC-9, AC-12 (bugfix test)

- Trạng thái: done
- Tool: worklog-assistant (chỉ test)
- Context: không (không sửa code ứng dụng)
- Cần UI: không
- Loại: bugfix (đòi sửa ba test đã khoá, không đổi AC)

## Lỗi
`e2e/specs/092-worklog-short-day-reminders.spec.ts` thỉnh thoảng đỏ một test, chạy lại thì xanh. Chỉ dev và CI gặp. App đúng ở cả ba chỗ.

## Nguyên nhân
- **AC-9:** mất luồng đẩy thì trang tải lại `GET /reminder` một lần. Test tua đồng hồ 70 giây khi request đó còn đang bay, nên nó quá hạn 10 giây và bị huỷ; lần hỏi kế tới sau hạn chờ 20 giây của test.
- **AC-5:** test đọc thân response qua trình duyệt. `page3.reload()` huỷ request đang nhận thân, `r.json()` lỗi và thành `null`, nên khẳng định "vẫn trả số cũ" đỏ.
- **AC-12:** cùng cách đọc. Sau khi lưu giờ nhắc, trang huỷ lần tải đang chạy để tải lại; `response.text()` ném "No data found for resource".

## Cách sửa
Câu chữ và điều kiện kiểm giữ nguyên.
- **AC-9:** chờ lần tải lại do mất luồng xong rồi mới tua đồng hồ.
- **AC-5, AC-12:** đọc thân ở phía Node qua `route` rồi mới giao cho trang, như 089 (story 143). Response không đọc được thì test đỏ, không bỏ qua.

## Acceptance criteria

```gherkin
Scenario: AC-1 Ba test không phụ thuộc tốc độ mạng
  Given thân của GET /reminder tới trang chậm 300 ms
  When chạy 092 AC-5, AC-9, AC-12 ba lần, không chạy lại khi trượt
  Then mọi lần xanh

Scenario: AC-2 Test vẫn bắt được lỗi thật
  Given bản đã sửa
  When không tua đồng hồ 70 giây (coi như mất poll), hoặc response /reminder chứa token
  Then AC-9, hoặc AC-12, đỏ
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-2 | e2e (đã khoá, sửa) | `e2e/specs/092-worklog-short-day-reminders.spec.ts` (kiểm thêm bằng test nháp và proxy làm chậm, không commit) |

## Tác động domain
Không.

## Ngoài phạm vi
- `captureApi` của e2e 102 có cùng điểm yếu (đã ghi ở 143), chưa thấy trượt.

## Workflow log

| Bước | Thời điểm | Kết quả |
|---|---|---|
| 0 Chẩn đoán | 2026-12-24 | Tái hiện ở bản gốc, mỗi test đỏ 3/3: AC-9 khi `/reminder` chậm 400 ms; AC-5 khi thân chậm 300 ms và trang tải lại sau tín hiệu 300 ms; AC-12 khi thân chậm 300 ms, PUT chậm 350 ms. Chỉ tăng tải CPU thì AC-5, AC-12 không đỏ (24/24 xanh) |
| 1 Spec | 2026-12-24 | GATE A: orchestrator tự duyệt theo quyền uỷ chiến dịch todo. Không cần `/advise` |
| 2 Bản sửa nháp | 2026-12-24 | Cùng điều kiện chậm: mỗi test 3/3 xanh. Tốc độ thường: cả file 18/18 xanh. Bỏ bước tua đồng hồ thì AC-9 đỏ; chèn token vào response thì AC-12 đỏ |
| GATE B | 2026-12-24 | User xem bản sửa và đồng ý áp vào 092 rồi khoá lại. Lock chỉ đổi một dòng (092) |
| 4 Verify | 2026-12-24 | Typecheck sạch, unit 8444 xanh, lock OK, e2e 1124/1124 xanh (chia ba phần song song, không chạy lại khi trượt). Bỏ `reviewer`: chỉ đổi test, không đụng code ứng dụng |
| 4b Có gì mới | 2026-12-24 | Không có note (agent `whats-new-writer`) |
