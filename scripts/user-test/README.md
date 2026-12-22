# Dùng thử bằng agent `user-tester`

Orchestrator dựng tình huống, `user-tester` đóng vai người dùng. Người dùng: `docs/product/users.md`.

1. **Chạy app giả** (nền): như `webServer` trong `playwright.config.ts`: `APP_ADAPTERS=fake PORT=4317 pnpm --filter @app/app start:e2e`. Cổng 4317 trùng với e2e, đừng chạy cùng lúc.
2. **Dựng dữ liệu** qua `/__test__/*` (cách gọi: `e2e/support/harness.ts`, mẫu "Given" trong `e2e/specs/`): đặt đồng hồ, tạo tài khoản, quyền, dữ liệu GitHub/Jira. Viết script tạm trong scratchpad, không commit. AI là kịch bản sẵn: nạp câu trả lời khớp với việc trong tay của vai.
3. **Mở trình duyệt:** `node scripts/user-test/browser.mjs start`.
4. **Giao `user-tester`:** vai, hoàn cảnh, việc cần xong, địa chỉ, thứ có trong tay. **Không** đưa spec, tên nút, đường đi, hay điều bạn nghi là có vấn đề.
5. **Dọn:** `node scripts/user-test/browser.mjs stop`, rồi tắt app.
6. **Đối chiếu trước khi báo user:** tái hiện từng vấn đề, loại thứ do app giả gây ra.

AI đóng vai bắt được chỗ khó dùng rõ ràng. Nó không chứng minh người thật cần hay thích tính năng: bằng chứng đó là "Phản hồi dùng thật" trong `docs/product/users.md`.
