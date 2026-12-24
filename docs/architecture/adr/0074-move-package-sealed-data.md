# ADR-0074: Gói chuyển máy: mã nguồn để rõ, dữ liệu, log và khoá chủ niêm phong bằng mật khẩu người dùng nhập

- Trạng thái: Accepted (nới ADR-0040; user duyệt 2026-12-24); mục "Điểm bảo mật chốt khi triển khai" Accepted (user duyệt 2026-12-25)
- Ngày: 2026-12-24
- Liên quan: story 180 (`docs/features/180-restore-on-new-machine/spec.md`), 183 (`docs/features/183-pack-for-new-machine/spec.md`), ADR-0075, ADR-0027 (khoá `dataDir` khi đụng DB), ADR-0040 và ADR-0043 (khoá chủ), ADR-0015 (khoá một instance)

## Bối cảnh
User muốn gói mang được app, DB, log và cả bí mật, mã hoá bằng mật khẩu nhập lúc đóng gói. ADR-0040 cố ý để khoá chủ ngoài `app.db` và ngoài bản sao lưu, vì có cả hai là mở được mọi key AI và token Jira. Gói lại đi qua USB hoặc thư mục mạng. `node_modules` và bản build không dùng chéo hệ điều hành được. Máy mới chưa có repo. `instance.lock` chỉ chặn hai app trên cùng `dataDir`, không chặn được hai máy.

## Các lựa chọn
**Phạm vi niêm phong**
1. Toàn bộ dữ liệu, log, cấu hình, bí mật; mã nguồn để rõ.
2. Cả gói, gồm mã nguồn: máy mới phải có sẵn công cụ giải mã ngoài app.
3. Chỉ khoá chủ: nội dung issue, băm mật khẩu và log vẫn ở dạng rõ.

**Vỏ file:** zip, hoặc `.tar.gz` (cả hai máy đều tạo và đọc được bằng `tar` có sẵn, không lẫn với zip phát hành).

**DB vào gói:** `VACUUM INTO` ra bản tạm rồi niêm phong (có bản rõ tạm trên đĩa), hoặc gộp WAL rồi niêm phong thẳng file gốc khi app đã dừng.

**Mã hoá bằng gì:** zip có mật khẩu (không chắc `tar.exe` của Windows hỗ trợ), `openssl` (Windows không có sẵn), hoặc `node:crypto` (có ở cả hai máy, không thêm dependency).

**Mật khẩu:** người dùng tự nhập (user chốt), hoặc lệnh sinh ngẫu nhiên (không thể yếu, nhưng phải chép chuỗi dài).

**Mã nguồn lấy từ đâu:** zip GitHub mới nhất, hoặc bản đang chạy.

**Tránh hai máy cùng chạy:** chỉ nhắc, gỡ hẳn tác vụ, hoặc tắt tác vụ.

## Quyết định (đề xuất)
1. **Phạm vi: 1.** Nhờ mã nguồn và script cài để rõ, máy mới tự cài phụ thuộc rồi dùng chính code trong gói để giải mã. Vỏ là `.tar.gz`.
2. **AES-256-GCM cho từng phần**, nonce 12 byte ngẫu nhiên mỗi phần, dữ liệu xác thực = phiên bản định dạng + mã gói + tên phần. Khoá suy bằng scrypt `N=2^17, r=8, p=1`, muối ít nhất 16 byte, có đặt `maxmem`. Mật khẩu chuẩn hoá NFC trước khi suy. Phía đọc chỉ nhận đúng tham số của phiên bản định dạng, để gói bị sửa không ép máy dùng tham số yếu hoặc quá nặng.
3. **Xử lý theo luồng.** Bản rõ khi mở ra nằm ở thư mục tạm cạnh `dataDir` (thư mục 0700, file 0600), và chưa được dùng cho tới khi mọi phần qua xác thực. Lỗi thì xoá cả thư mục đó.
4. **Một phần kiểm nhỏ** chứa SHA-256 của bản kê. Không mở được là sai mật khẩu; mở được mà lệch là gói hỏng. Nhờ vậy bản kê để rõ cũng được xác thực.
5. **Mật khẩu ít nhất 12 ký tự**, gõ hai lần khi đóng gói, chỉ nhận từ bàn phím.
6. **Khi đóng gói không có bản rõ tạm nào.** App đã dừng và `pack` giữ cả `deploy.lock` lẫn `instance.lock`: chạy `quick_check`, gộp WAL bằng `wal_checkpoint(TRUNCATE)`, đóng DB rồi niêm phong thẳng `app.db`. Phần khác cũng niêm phong thẳng từ file gốc.
7. **Bản kê để rõ** không chứa thông tin nhạy cảm. Tên máy chủ GitHub nằm trong phần niêm phong.
8. **Mã nguồn lấy từ release đang chạy**, để số migration luôn khớp `app.db`, qua bộ lọc riêng theo **danh sách cho phép**. Không dùng lại bộ lọc của `install`, vì bộ lọc đó giữ `config/*.local.json`, nơi `env` có thể chứa token. Cấu hình Claude CLI đi trong phần niêm phong.
9. **Lệnh in cho máy mới kiểm SHA-256 của cả file trước khi giải nén**, vì mã nguồn và `setup-mac.sh` chạy trước khi có mật khẩu để xác thực. Lệnh chỉ in ra màn hình và phải chuyển bằng đường khác với file gói.
10. **Log cũ vào `<dataDir>/logs-old/<tên gói>/`**, tách khỏi thư mục log mà app đang ghi và xoay vòng.
11. **Đóng gói xong thì tắt (disable) tác vụ trên máy cũ**, không gỡ. Bật lại là quay về được ngay. Chỉ tắt sau khi file gói đã mang tên cuối cùng.
12. **Khôi phục trọn vẹn hoặc không gì cả:** mọi phần phải qua xác thực, DB qua `quick_check` và không mới hơn mã nguồn, khoá chủ đúng mã khoá ghi lúc đóng gói; rồi mới đổi tên thư mục tạm thành `dataDir`. Đường ghi lấy từ bảng cố định trong code, không lấy từ gói. Trong đó có mã của gói, để lần chạy lại biết dữ liệu đã khôi phục và không ghi đè.
13. **Không mang đăng nhập `gh` và Claude CLI** (user chốt).

## Hệ quả
- Đây là lần đầu khoá chủ đi cùng DB. Ai có cả gói lẫn mật khẩu thì đọc được mọi bí mật, gồm token Jira của member. Mật khẩu yếu thì dò được, scrypt chỉ làm chậm lại.
- **Rủi ro còn lại ở bước đầu trên máy mới:** SHA-256 chỉ bảo vệ khi lệnh tới bằng đường khác. Ai sửa được cả file lẫn lệnh thì chạy được mã của họ trên máy mới và lấy được mật khẩu gõ vào.
- Hướng dẫn phải dặn: mật khẩu và lệnh cho máy mới mang bằng đường khác với file gói, và xoá gói khi xong.
- Mất mật khẩu gói thì gói vô dụng. Máy cũ còn nguyên nên chỉ cần đóng gói lại.
- Xoá file không bảo đảm xoá hẳn dữ liệu trên SSD. Máy cũ không có bản rõ mới; trên máy mới bản rõ dở nằm cạnh `dataDir`, và FileVault là lớp che cho cả ổ.
- App không phục vụ từ lúc đóng gói tới khi máy mới chạy.
- Định dạng gói có số phiên bản. Gói tự mang mã nguồn đọc được nó nên không cần tương thích giữa các phiên bản.

## Ghi nhận khi triển khai 180
- Đúng quyết định 1 đến 5, 7, 10, 12, 13. Phần của lệnh đóng gói (6, 8, 9, 11) do 183 làm; phía ghi gói đã có (`writeMovePackage`).
- Bố cục gói, bảng tên phần, dạng file niêm phong: spec 180, mục Thiết kế. Mã gói là 16 byte ngẫu nhiên, nằm ở bản kê để rõ.
- Muối, mã gói hoặc phần kiểm bị sửa thì không phân biệt được với sai mật khẩu, nên báo `passphrase_invalid`. Thông báo có nhắc khả năng file hỏng.
- Thư mục tạm có bản rõ được xoá cả khi bấm Ctrl+C hay đóng Terminal. Bị tắt cứng (SIGKILL, mất điện) thì lần chạy sau xoá.
- `restore.json` trong `dataDir` giữ cấu hình Claude CLI (có thể có token) từ lúc nhận dữ liệu tới khi app chạy, quyền 0600, để chạy lại không phải nhập mật khẩu. Xong thì được rút gọn.

## Ghi nhận khi triển khai 183
- Đúng quyết định 6, 8, 9, 11. Mã gộp WAL: `SqliteDatabaseBackup.consolidate`; danh sách cho phép: `domain/pack-source.ts`.
- Phần để rõ còn bị lọc lần hai: mọi tên bắt đầu bằng dấu chấm, `*.local.*`, log, file DB, `*.key`, `*.pem`; liên kết không được đi theo. Chặt hơn quyết định 8, không nới.
- Phần dở nằm ở `<installRoot>\pack-tmp` và file `.partial` trong Downloads, chỉ chứa mã nguồn và dữ liệu đã niêm phong. Lần đóng gói sau xoá.
- Lệnh kiểm trước thứ mà `restore` sẽ từ chối, bằng cùng hàm kiểm (`restored-config.ts`).
- `pack` chỉ chạy từ bản cài: mã ghi gói phải là mã nằm trong gói.

## Điểm bảo mật chốt khi triển khai (user duyệt 2026-12-25)
Các điểm nằm ngoài quyết định 1 đến 13, orchestrator tự chốt khi làm 180 và 183.
1. **Biến bí mật không được mang sang (180).** Biến trong `service.json` cũ có tên chứa `TOKEN`, `SECRET`, `PASSWORD` hay `API_KEY` bị bỏ, lệnh chỉ báo tên. Lý do: ADR-0075 mục 5 không chép token vào `service.json`. Key AI và token Jira vẫn sang được vì nằm trong `app.db`. Đổi lại: `SECRET_NAME` trong `domain/restore-config.ts`.
2. **`restore.json` giữ cấu hình Claude CLI (180)**, có thể có token, quyền 0600, từ lúc nhận dữ liệu tới khi app chạy, rồi được rút gọn. Lý do: chạy lại không phải nhập mật khẩu. Sau đó cấu hình nằm trong release, như mọi bản cài. Đổi lại: `domain/restore-state.ts`.
3. **Khoá chủ hỏng vẫn cho đóng gói (183).** Danh sách in ra nói rõ là không mang theo, trước khi hỏi đồng ý; các key phải nhập lại trên máy mới. Lý do: khoá hỏng thì máy cũ cũng không mở được các key đó. Lưu ý từ code: "các key" gồm cả token Jira của từng người, và file khoá tạm thời không đọc được cũng được báo như hỏng. Đổi lại: `contents()` trong `pack-service.ts`.
4. **Thiếu thứ đã hứa thì dừng (183).** Phần mà danh sách nói là có, tới lúc niêm phong không còn đọc được, thì lệnh dừng với `contents_changed` và chạy lại app. Log là ngoại lệ, chỉ cảnh báo. Đổi lại: `requireAgreed` trong `pack-service.ts`.
5. **Phần để rõ lọc hai lớp (183)**, chặt hơn quyết định 8: xem "Ghi nhận khi triển khai 183". Đổi lại: `domain/pack-source.ts`.
6. **Phần dở chỉ có mã nguồn và dữ liệu đã niêm phong (183)**, ở `<installRoot>\pack-tmp` thay vì thư mục tạm của Windows; lần đóng gói sau xoá. Đổi lại: `WORK_DIR` trong `node-move-package-builder.ts`.

## Cần kiểm chứng
- `/usr/bin/tar` của macOS đọc được `.tar.gz` do `tar.exe` của Windows tạo, kể cả đường dẫn dài (P1, P4).
- Safari tự giải nén `.tar.gz` thành `.tar` thì lệnh dừng vì không thấy file; hướng dẫn chép bằng USB hoặc thư mục mạng.
- User thường tắt được tác vụ của chính mình trên Windows (P2).
- Chạy `sh` với script vừa giải nén không bị macOS chặn (P3).
