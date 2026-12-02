# Bounded Context: Notification

## Model
- `NotifyRules` (VO, theo project): `newIssue`, `assignedOrMentioned`, `newComment`.
- `GlobalPause` (VO): `pausedUntil: Date | null` — lưu qua port `SettingStore` (story 004), khoá `notification.pausedUntil`, giá trị ISO-8601 UTC; không có khoá = không tạm dừng. Lựa chọn: 1 giờ, hết ngày, đến khi bật lại.

## Quy tắc
- Chỉ bắn toast khi **bản dịch đã sẵn** (nghe `TranslationReady`, không nghe event thô).
- Toast chỉ khi: listen hiệu lực = true ∧ khớp `NotifyRules` ∧ không trong `pausedUntil`.
- Hết `pausedUntil` → tự bật lại, **không** bắn bù.
- `ProjectResumed` → đúng **một** `SummaryToast` ("N mục mới").
- Listen lại issue → dịch bù, **không** toast bù.
- Toast title = title tiếng Việt; bấm → `http://localhost:<port>/issues/<encodeURIComponent(issueId)>`, `issueId` = `TranslationReady.issueId` (node id của `Issue`). Route do 008 định nghĩa (từ ADR-0017: `issueRoute` ở `apps/app/web/src/tools/translator/routes.ts`, test mã hoá ở `app/router.test.ts`); 007 chỉ dựng URL, không tra cứu thêm.

## Ghi nhận và gửi toast (007, ADR-0016)
- Handler `RecordToastOnTranslationReady` (đồng bộ, trong transaction của worker dịch): `toastDecision(event)` → chèn `ToastRecord` `pending`, bỏ qua nếu đã có `(issueId, kind)`.
- `ToastDispatcher` gửi ngoài transaction, tuần tự, đọc title tiếng Việt lúc gửi qua `ToastContentReader`.
- Invariant: mỗi `(issue, kind)` tối đa một `ToastRecord`; mỗi `ToastRecord` gửi **tối đa một lần** (`pending → sending → sent | failed`; còn `sending` lúc khởi động → `failed interrupted`). Restart, `recover`, dịch lại vì `edited`, job lỗi được mở lại đều không báo thêm lần nữa. Lưu ý: issue mới lỗi `input_too_large`, sau đó được sửa và dịch xong thì **không bao giờ có toast** (`dropOld` trong `translation-job.ts` bỏ reason `new_issue`); user đã chấp nhận 2026-12-01, muốn báo thì tách story riêng vì đụng hành vi của 006.
- `ToastDispatcher.stop()` trả Promise chờ lần gửi đang chạy (tối đa 15 giây, bằng timeout gửi); lifecycle await trước khi đóng DB để hàng không kẹt ở `sending`.
- Gửi lỗi: `failed` + mã, dòng `[toast] FAIL …`, không thử lại, không ảnh hưởng dịch.
- 007 chỉ có `new_issue`. Issue mới dịch lỗi hẳn: im lặng (GATE 1 của 007). Toast: dòng 1 title tiếng Việt, dòng 2 `Issue mới · <tên project>` (thiếu tên → `Issue mới`).
- Một instance (007a, ADR-0015) là điều kiện để không bắn toast trùng giữa hai process.

## Ports
- `Notifier.notify(toast)` — thật: `PowerShellToastNotifier` (PowerShell WinRT, ADR-0005; script cố định, dữ liệu qua stdin, ADR-0016), nhánh thật không phải Windows: `UnsupportedPlatformNotifier`. Fake: `RecordingNotifier`. Lỗi: `ToastFailure`.
- `ToastRepository` (bảng `toast`, migration `0006-notification.sql`), `ToastContentReader` (007).
- `Clock`.
