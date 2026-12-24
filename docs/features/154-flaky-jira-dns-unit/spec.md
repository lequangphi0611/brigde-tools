# 154 — Unit test Jira "không tới được (dns)" chập chờn vì hỏi DNS thật (bugfix test)

- Trạng thái: done
- Tool: worklog-assistant (chỉ test)
- Context: không (không sửa code ứng dụng)
- Cần UI: không
- Loại: bugfix

## Lỗi
CI đỏ ở `6317b24` tại các test "không tới được (dns)" của `HttpJiraGateway`, chạy lại không đổi code thì xanh. Chỉ dev và CI gặp.

## Nguyên nhân
`http-jira-gateway.test.ts` và `http-jira-gateway.cloud.test.ts` gọi tới một tên miền `.invalid` bằng `fetch` thật, nên câu trả lời đến từ DNS của máy chạy test. Test cho 1,5 giây (một test 5 giây); DNS trả lời chậm hơn thì gateway trả `unreachable/timeout` đúng thiết kế, còn test chờ `unreachable/dns`. Làm chậm phân giải tên 6 giây: đúng 8 test đỏ, 260 test còn lại xanh.

App đúng.

## Cách sửa
`testing/unresolvable-host.ts` thay `dns.lookup` cho riêng tên miền test, trả `ENOTFOUND` ngay. `fetch`, kết nối và việc phân loại lỗi vẫn chạy thật; host khác dùng `lookup` gốc. Khẳng định cũ giữ nguyên, thêm một khẳng định rằng tên được hỏi qua bản giả (Node đổi cách phân giải thì test báo, không lặng lẽ quay lại DNS thật). Không nới thời gian chờ vì chỉ làm lỗi hiếm hơn.

## Acceptance criteria

```gherkin
Scenario: AC-1 Kết quả không phụ thuộc DNS của máy
  Given phân giải tên của máy bị làm chậm 6 giây
  When chạy unit test của HttpJiraGateway (Server và Cloud)
  Then mọi test xanh
  And các ca tên không phân giải được vẫn cho kết quả unreachable, lý do dns
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `http-jira-gateway.test.ts`, `http-jira-gateway.cloud.test.ts` (kiểm thêm với DNS bị làm chậm bằng script nháp, không commit) |

## Tác động domain
Không.

## Ngoài phạm vi
- Không thấy unit test nào khác gọi tên miền `.invalid` qua mạng thật (đã tìm trong `apps`, `packages`, `scripts`).

## Workflow log

| Bước | Thời điểm | Kết quả |
|---|---|---|
| 0–1 Chẩn đoán, spec | 2026-12-23 | Tái hiện 8 đỏ khi DNS chậm. GATE A: orchestrator tự duyệt theo quyền uỷ chiến dịch todo. Không cần `/advise` |
| 2–3 Test, sửa | 2026-12-23 | Cùng điều kiện DNS chậm: 268/268 xanh. Không có e2e, không đụng khoá |
| 4 Verify | 2026-12-23 | Typecheck, unit (8038 xanh, 1 đỏ đã xử lý), khoá e2e (86 file) xanh; 905 e2e xanh (hai phần song song); CI xanh ở `a8e2f58`. Lượt unit đủ bộ có một test đỏ vì chưa có file nháp Có gì mới; thêm file rồi chạy lại nhóm `scripts` xanh. Bỏ `reviewer`: chỉ đổi test, không đụng code ứng dụng |
| 4b Có gì mới | 2026-12-23 | Không có note (agent `whats-new-writer`) |
