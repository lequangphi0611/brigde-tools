# 182 — Deploy và rollback trên macOS

- Trạng thái: draft (kế hoạch implement viết khi tới lượt)
- Tool: platform
- Context: CLI vận hành (`apps/app/src/cli/service/`), ngoài process app
- Cần UI: không
- Cỡ: S. Phụ thuộc 179

## User story
Là admin chạy app trên Mac mini, tôi muốn cập nhật bản mới và quay về bản cũ bằng cùng zip GitHub và cùng lệnh như trên Windows, để deploy trên Mac không phải học lại.

## Hành trình
Tải zip GitHub về `~/Downloads`, chạy `~/bridge-tools/bridge-tools deploy` hoặc bấm đúp lối tắt trên Desktop, trả lời `y`, thấy `[deploy] OK …`. Bản mới không lên thì bản cũ tự chạy lại.

## Acceptance criteria

```gherkin
Scenario: AC-1 Deploy và rollback từ zip GitHub
  Given đã cài và đang chạy trên macOS, có zip "brigde-tools*.zip" mới hơn trong ~/Downloads
  When chạy "<installRoot>/bridge-tools deploy"
  Then các bước, câu hỏi xác nhận, sao lưu DB, kiểm phiên bản, tự rollback và mã lỗi giống 020b
  And đường dẫn zip chỉ định phải bắt đầu bằng "/", ngược lại FAIL zip_path_not_absolute
  And "<installRoot>/bridge-tools rollback" hoạt động như 020b
  And hai lệnh chạy được khi phiên không có npm_execpath, miễn pnpm nằm trong PATH đã ghi lúc cài

Scenario: AC-2 Hướng dẫn khi trình duyệt tự giải nén zip
  When đọc phần deploy trên macOS trong docs/operations/README.md và dòng zip_not_found trong bảng lỗi
  Then có cách nhận ra (trong Downloads chỉ có thư mục, không có zip) và cách tải lại đúng
  And lệnh deploy không có xử lý riêng cho ca này

Scenario: AC-3 Lối tắt trên Desktop
  When cài hoặc deploy xong trên macOS
  Then có "Deploy Bridge Tools.command" trên Desktop, bấm đúp thì mở Terminal và chạy deploy
  And không ghi được thì chỉ WARN desktop_shortcut_failed; uninstall chỉ xoá file đúng của mình

Scenario: AC-4 Windows không đổi
  When chạy toàn bộ test hiện có của deploy và rollback
  Then mọi khẳng định cũ vẫn đúng, không phải sửa
  And Linux vẫn báo unsupported_platform
```

AC-1, 3, 4 khoá bằng unit (fake) trong `deploy-service.test.ts`, `rollback-service.test.ts`, `deploy-shortcut.test.ts`; deploy và rollback thật ở bảng M (không có CI macOS). AC-2 soát ở bước review. Không có e2e.

### Bảng kiểm trên Mac mini thật
| # | Làm | Mong đợi |
|---|---|---|
| M6 | Deploy zip tải bằng Safari và bằng Chrome | AC-1, AC-2 |
| M7 | Rollback ngay sau deploy | Về bản trước |

## Quyết định
- Theo ADR-0075: dùng lại toàn bộ use case của 020b, chỉ thay adapter. Giải nén bằng `/usr/bin/tar`.
- Safari tự giải nén zip tải về là mặc định đã biết của macOS (Cần kiểm chứng: M6). Chỉ ghi hướng dẫn, không thêm code nhận biết.

## Ngoài phạm vi
Deploy từ thư mục đã giải nén, `git pull`, tự tải bản mới.

**Cắt được nếu cần:** AC-3, là thứ cắt đầu tiên của cả đợt.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-24 | Spec draft, 4 AC, tách từ 179 |
| 1b Tư vấn | 2026-12-24 | advisor (solution): zip bị tự giải nén chỉ cần hướng dẫn, lối tắt Desktop là thứ cắt đầu tiên; quyết theo khuyến nghị. Chưa qua GATE 1 |
