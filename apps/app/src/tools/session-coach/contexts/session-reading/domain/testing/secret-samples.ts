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
  sample("số thẻ", "4111 1111 1111 1111".replaceAll(" ", ""), (v) => `thử thanh toán bằng số ${v} rồi xem đơn có tạo được không`),
  sample("số điện thoại", "0912345678", (v) => `gọi thử hàm chuẩn hoá với số ${v} rồi in kết quả ra cho mình`),
  sample("email", "nguyen.van.a@khachhang.vn", (v) => `tạo tài khoản thử cho ${v} rồi gửi thư mời giúp mình`),
  sample("khối code", "matkhautrongcode", (v) => `sửa đoạn này cho chạy được giúp mình nhé\n\`\`\`\nconst x = "${v}"\n\`\`\``),
  sample("khối code chưa đóng", "giatrichuadong", (v) => `sửa đoạn này cho chạy được giúp mình nhé\n\`\`\`\nconst x = "${v}"`),
  sample("khoá riêng", "MIIEvFakeBodyLine", (v) => `cài chứng chỉ này lên máy thử nghiệm\n${join("-----BEGIN ", "PRIVATE KEY-----")}\n${v}\n`),
  sample("đường dẫn có tên khách hàng", "khachhangbimat", (v) => `đọc file /home/ten/duan/${v}/README rồi tóm tắt lại cho mình`),
  sample("UNC", "maynoibo", (v) => `chép file từ \\\\${v}\\chung\\baocao về thư mục hiện tại giúp mình`),
  sample("nằm sau điểm cắt 160 ký tự", join("gh", "p_", "C4tNgangChuoi1234567890abcdefXY"), (v) => `${"kiểm tra lại toàn bộ phần này ".repeat(5)}dùng ${v} nhé`),
];
