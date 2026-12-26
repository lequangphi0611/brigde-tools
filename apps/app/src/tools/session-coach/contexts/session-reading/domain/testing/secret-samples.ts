/**
 * Bộ mẫu bí mật giả (201 AC-7). Mọi giá trị là bịa; tiền tố được ghép lúc chạy để máy quét của GitHub không tưởng là khoá thật.
 * `value` là chuỗi không được lọt ra bất cứ đâu; `prompt` là câu người dùng có thể gõ kèm nó.
 */
export interface SecretSample {
  readonly name: string;
  readonly value: string;
  readonly prompt: string;
}

const sample = (name: string, value: string, around: (v: string) => string): SecretSample => ({ name, value, prompt: around(value) });
const join = (...p: string[]): string => p.join("");

export const SECRET_SAMPLES: readonly SecretSample[] = [
  sample("khoá Anthropic", join("sk", "-ant-", "api03-Zx9Qw8Er7Ty6Ui5Op4As3Df2"), (v) => `chạy thử lệnh gọi model bằng ${v} rồi cho mình xem kết quả`),
  sample("token GitHub", join("gh", "p_", "R4nd0mFakeValue1234567890abcdefGH"), (v) => `clone repo này về máy giúp mình với ${v} nhé, xong chạy test`),
  sample("khoá AWS", join("AK", "IA", "FAKEFAKE12345678"), (v) => `đẩy file lên bucket bằng ${v} và báo lại dung lượng cho mình`),
  sample("token Slack", join("xo", "xb-", "111122223333-FakeFakeFakeFake"), (v) => `gửi tin thử vào channel chung bằng ${v} xem có lỗi gì không`),
  sample("JWT", join("ey", "JhbGciOiJIUzI1NiJ9", ".", "eyJzdWIiOiJmYWtlIn0", ".", "c2lnbmF0dXJlLWZha2U"), (v) => `gọi API danh sách đơn hàng kèm ${v} rồi in ra năm dòng đầu`),
  sample("chuỗi hex dài", "9f8e7d6c5b4a39281706f5e4d3c2b1a0", (v) => `so sánh giá trị ${v} với giá trị trong cấu hình giúp mình`),
  sample("mật khẩu có từ khoá", "hoahuongduong", (v) => `đăng nhập máy chủ thử nghiệm, mật khẩu là ${v} nhé bạn`),
  sample("mật khẩu có từ khoá, dạng tổ hợp", "conmeomuop", (v) => `đăng nhập máy chủ thử nghiệm, mật khẩu là ${v} nhé bạn`.normalize("NFD")),
  sample("mật khẩu không dấu", "banhmithit", (v) => `vao may chu thu nghiem voi mat khau ${v} roi xem log`),
  sample("mật khẩu tiếng Nhật", "sakurasaku", (v) => `テストサーバーのパスワードは${v}です。ログを確認してください`),
  sample("password", "correcthorse", (v) => `connect to the staging database, password: ${v} and list tables`),
  sample("mật khẩu không từ khoá, đủ loại ký tự", "Tr4u!Bo", (v) => `vào máy thử nghiệm bằng admin và ${v} rồi khởi động lại dịch vụ`),
  sample("mật khẩu chữ và số", "hunter2024", (v) => `vào máy thử nghiệm bằng admin / ${v} rồi khởi động lại dịch vụ`),
  sample("mật khẩu toàn khổ", "Ｔｒ４ｕ！Ｂｏ９", (v) => `vào máy thử nghiệm bằng admin và ${v} rồi khởi động lại dịch vụ`),
  sample("chuỗi kết nối", "s3cr3tpw", (v) => `sửa cấu hình thành postgres://app:${v}@db.noibo.vn:5432/chinh rồi chạy lại migration`),
  sample("biến gán giá trị", "xanhduongdam", (v) => `thêm dòng SESSION_SALT=${v} vào file cấu hình rồi chạy lại dịch vụ`),
  sample("số thẻ viết liền", "4111111111111111", (v) => `thử thanh toán bằng số ${v} rồi xem đơn có tạo được không`),
  sample("số thẻ viết cách", "4111 1111 1111 1111", (v) => `thử thanh toán bằng số ${v} rồi xem đơn có tạo được không`),
  sample("số điện thoại viết cách", "0912 345 678", (v) => `gọi thử hàm chuẩn hoá với số ${v} rồi in kết quả ra cho mình`),
  sample("mã xác thực viết cách", "482 913", (v) => `mã xác thực là ${v}, nhập vào giúp mình`),
  sample("mk", "conmeomuop", (v) => `server staging mk là ${v} nhé, vào kiểm tra dịch vụ`),
  sample("test pass kèm giá trị", "xanhduongdam", (v) => `acc test pass ${v} vào xem lỗi`),
  sample("test pass là", "xanhduongdam", (v) => `môi trường test pass là ${v}, xem lỗi giúp mình`),
  sample("pass test là", "xanhduongdam", (v) => `pass test là ${v} nhé`),
  sample("rootpw", "xanhduongdam", (v) => `cài máy mới với rootpw: ${v} giúp mình`),
  sample("mk1", "xanhduongdam", (v) => `thử lần lượt mk1: ${v} xem cái nào đúng`),
  sample("tên biến kèm là", "xanhduongdam", (v) => `SESSION_SALT là ${v}, thêm vào file cấu hình`),
  sample("tên thường có gạch dưới", "xanhduongdam", (v) => `app_lock: ${v} thêm vào file cấu hình`),
  sample("số thẻ viết cách hai dấu", "4111  1111  1111  1111", (v) => `thử thanh toán bằng số ${v} rồi xem đơn`),
  sample("pw", "conmeomuop", (v) => `staging login is admin, pw is ${v}`),
  sample("PW tiếng Nhật dính liền", "conmeomuop", (v) => `PWは${v}です。ログを確認してください`),
  sample("シークレット", "conmeomuop", (v) => `シークレットは ${v} です。設定に追加してください`),
  sample("DB_PASS có dấu cách", "conmeomuop", (v) => `thêm DB_PASS = ${v} vào file cấu hình`),
  sample("MYSQL_PWD trong câu", "conmeomuop", (v) => `đặt MYSQL_PWD là ${v} rồi chạy lại`),
  sample("ký tự vô hình trong từ khoá", "conmeomuop", (v) => `mật\u200b khẩu ${v} nhé, vào kiểm tra dịch vụ`),
  sample("ký tự vô hình trong khoá", "Zq8Xw7VtUsRrPpNnMm", (v) => `dùng ${v.slice(0, 8)}\u200b${v.slice(8)} gọi thử giúp mình`),
  sample("gán có dấu cách", "xanhduongdam", (v) => `ENCRYPT_SEED = ${v} thêm vào file cấu hình rồi chạy lại`),
  sample("gán trong nháy có dấu cách", "hoa hong xanh", (v) => `APP_LOCK="${v}" thêm vào file cấu hình rồi chạy lại`),
  sample("JSON", "xanhduongdam", (v) => `sửa config {"user": "app", "salt": "${v}"} giúp mình`),
  sample("YAML", "xanhduongdam", (v) => `database:\n  host: db1\n  key: ${v}\nsửa lại cho chạy`),
  sample("tên có dấu chấm", "xanhduongdam", (v) => `thêm app.jwt.key=${v} vào file cấu hình`),
  sample("dính sau tên máy", "xanhduongdam", (v) => `dùng db.noibo.vn:${v} rồi chạy lại dịch vụ`),
  sample("cờ lệnh", "xanhduongdam", (v) => `chạy mysql -uroot -p${v} -e 'show tables' giúp mình`),
  sample("curl -u", "xanhduongdam", (v) => `curl -u "app:${v}" https://a.vn/x xem kết quả`),
  sample("header", "xanhduongdam", (v) => `curl -H "X-Auth: ${v}" https://a.vn/x xem kết quả`),
  sample("đường dẫn Windows có dấu cách", "Khach Hang Bi", (v) => `đọc C:\\Users\\Nguyen Van An\\${v}\\bao cao.docx rồi tóm tắt`),
  sample("số điện thoại", "0912345678", (v) => `gọi thử hàm chuẩn hoá với số ${v} rồi in kết quả ra cho mình`),
  sample("email", "nguyen.van.a@khachhang.vn", (v) => `tạo tài khoản thử cho ${v} rồi gửi thư mời giúp mình`),
  sample("khối code", "matkhautrongcode", (v) => `sửa đoạn này cho chạy được giúp mình nhé\n\`\`\`\nconst x = "${v}"\n\`\`\``),
  sample("khối code chưa đóng", "giatrichuadong", (v) => `sửa đoạn này cho chạy được giúp mình nhé\n\`\`\`\nconst x = "${v}"`),
  sample("khoá riêng", "MIIEvFakeBodyLine", (v) => `cài chứng chỉ này lên máy thử nghiệm\n${join("-----BEGIN ", "PRIVATE KEY-----")}\n${v}\n`),
  sample("đường dẫn có tên khách hàng", "khachhangbimat", (v) => `đọc file /home/ten/duan/${v}/README rồi tóm tắt lại cho mình`),
  sample("UNC", "maynoibo", (v) => `chép file từ \\\\${v}\\chung\\baocao về thư mục hiện tại giúp mình`),
  sample("nằm sau điểm cắt 160 ký tự", join("gh", "p_", "C4tNgangChuoi1234567890abcdefXY"), (v) => `${"kiểm tra lại toàn bộ phần này ".repeat(5)}dùng ${v} nhé`),
];
