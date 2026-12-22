# 143 — e2e 054b AC-10 và 089 AC-17 chập chờn trên CI; CI chạy nhanh hơn (bugfix test)

- Trạng thái: done
- Tool: translator, worklog-assistant (chỉ test), hạ tầng CI
- Context: không (không sửa code ứng dụng)
- Cần UI: không
- Loại: bugfix (đòi sửa hai test đã khoá, không đổi AC)

## Lỗi
Trong 16 lượt CI xanh gần nhất (tới 2026-12-22), 9 lượt có test trượt rồi chạy lại mới qua: 054b AC-10 ở 7 lượt, 089 AC-17 ở 4 lượt. 054b AC-10 còn làm đỏ hẳn một lượt. `retries: 1` che dấu hiệu này. Ngoài ra mỗi lượt CI mất khoảng 12 phút, và một lượt đỏ vì nhiều unit test CLI vượt giới hạn 5 giây.

## Nguyên nhân
- **054b AC-10:** `IssuePanel.module.css` hiện panel từ mép phải trong 180 ms (`panelIn`, `clip-path`), nên nút "Thử lại" ở bên trái chưa nhận chuột. Test bỏ chặn mạng **trước** khi bấm được nút; app tự tải lại theo tín hiệu đẩy, thành công, dòng lỗi biến mất đúng thiết kế, và test chờ nút tới hết 30 giây. Làm chậm CPU 6 lần: đỏ 6/10.
- **089 AC-17:** `response.text()` của Playwright treo mãi khi trang `reload()` giữa lúc nhận thân (tái hiện bằng server tối giản). Thêm vào đó `Promise.allSettled` lặng lẽ bỏ response không đọc được, nên phép kiểm rò token có thể thiếu.

App đúng ở cả hai chỗ.

## Cách sửa
- 054b AC-10: chờ nút bấm được khi mạng vẫn lỗi, giữ các lần tải lại tới sau cú bấm rồi mới cho qua. Các khẳng định giữ nguyên.
- 089 AC-17: đọc thân ở phía Node qua `page.route` rồi mới giao cho trang; response không đọc được thì test đỏ. Danh sách bí mật và các khẳng định giữ nguyên.
- CI: chia e2e 3 phần, huỷ lượt cũ của cùng PR, giữ trace của mọi lần trượt trong artifact `e2e-test-results-*`, giới hạn unit test 15 giây (chỉ trên CI).

## Acceptance criteria

```gherkin
Scenario: AC-1 054b AC-10 không phụ thuộc tốc độ máy
  Given CPU bị làm chậm 6 lần
  When chạy 054b AC-10 mười lần, không chạy lại khi trượt
  Then cả mười lần xanh

Scenario: AC-2 089 AC-17 không phụ thuộc thời điểm tải lại trang
  Given CPU bị làm chậm 6 lần
  When chạy 089 AC-17 mười lần, không chạy lại khi trượt
  Then cả mười lần xanh
  And khi thân response chứa chuỗi bị cấm thì test đỏ
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e (đã khoá, sửa) | e2e/specs/054b-sub-issue-panel.spec.ts (kiểm thêm bằng test nháp, không commit) |
| AC-2 | e2e (đã khoá, sửa) | e2e/specs/089-jira-pat-identity-link.spec.ts (kiểm thêm bằng test nháp, không commit) |

## Tác động domain
Không.

## Ngoài phạm vi
- `captureApi` của `e2e/specs/102-jira-cloud.spec.ts` có cùng điểm yếu nhưng chưa thấy trượt.
- 092 AC-9 và 006b AC-A15 chập chờn hiếm hơn: chờ trace từ CI rồi chẩn đoán.
- 006b AC-A2 trượt một lần khi chạy ba phần e2e cùng lúc trên một máy 4 nhân; chạy riêng xanh 15/15. Có thể trang issue còn mở tự đánh dấu comment mới là đã đọc trước khi test rời trang (chưa kiểm).

## Workflow log

| Bước | Thời điểm | Kết quả |
|---|---|---|
| 0 Chẩn đoán | 2026-12-22 | Tái hiện 054b (6/10 đỏ khi CPU chậm) và cơ chế treo của 089; bản sửa nháp xanh 10/10 mỗi test |
| Phần CI | 2026-12-22 | User yêu cầu làm. Chờ user duyệt sửa hai spec đã khoá và re-lock |
| Thử đủ bộ | 2026-12-22 | Bản sao có hai bản sửa nháp, 3 phần song song, không chạy lại khi trượt: 718/719 xanh, trượt 006b AC-A2 (xem Ngoài phạm vi) |
| 1–4 Duyệt, sửa, khoá lại | 2026-12-22 | User duyệt sửa hai spec, chạy `pnpm e2e:lock` và tạo PR. Typecheck, 7301 unit, lock OK (75 file), 29 e2e của 054b + 089 xanh. Bỏ `reviewer`: chỉ đổi test, cấu hình và CI |
| 5 PR | 2026-12-22 | PR #42, CI trên 0482365: 719 e2e xanh, 0 flaky; cả lượt 6 phút 17 giây (trước khoảng 12 phút) |
