/**
 * Chữ tiếng Việt hay đứng đầu câu, viết hoa để nhấn mạnh, hoặc là tên nút bấm (212 AC-3). Âm tiết viết hoa **không** có ở đây thì coi là tên
 * riêng: "Tuấn", "Hòa Phát", "BÌNH". Thêm chữ thì tránh chữ hay làm tên người hay tên công ty (an, bình, bảo, công, hoa, hoà, lan, long, minh,
 * nam, phát, phúc, sơn, thành, thu, tuấn, việt…).
 */
export const COMMON_VIETNAMESE: ReadonlySet<string> = new Set(
  `ai à anh ấy ba bạn bài bản bao bắt bằng bấm bật bây bên bên bị biết bỏ bộ bớt bước các cả cái cách cài cảm cần càng cập cắt câu cấm có còn chắc chạy chậm chỉ chia chỉnh cho chọn chỗ chốt chờ chú chúng chuyển chuyện chưa chứ chừng
 cũ của cũng cùng cứ cực dạ dài dán dạng dạo dễ dịch do dò dọn dòng dù dùng dự dừng dữ dưới đã đang đánh đáp đặt đẩy để đếm đến đều đi điều điền đó đọc đoạn đóng đổi đối đỏ đơn đợi đủ đúng đưa được đừng đường em gặp gần gì giải giống giờ
 giúp giữ giữa gõ gọi gộp gỡ gửi hàm hãy hay hẳn hết hiện hiểu hình hoặc hỏi hôm hơi hơn huỷ hủy ít kèm kéo kế kết kiểm kiểu kiếm kia khá khác khi khó khoan không khởi là lại làm lấy lần lập lát lâu lên lệch lệnh liệt lỗi lọc lúc luôn lưu lược
 mã màn mang màu máy mấy mẫu mất mình mỗi mọi một mới mở muốn mục mức nay này nãy nào nên nếu nói nó nội nó nút nữa ngay ngày nghĩ nghĩa ngoài ngừng nguyên người nhập nhận nhắc nhanh nhầm nhánh nhất nhìn nhiều nhỏ nhờ nhớ như nhưng những
 ô ổn ơ phần phải phía phiên quay quá qua quan quên quét rà rất ra riêng rõ rồi sai sang sao sau sắp sẵn sẽ số soát soạn so sửa tại tạm tạo tách tải tắt tập tất tệp tên tệp tìm tiếp tiêu tối tổng tôi tới tốt từ từng tự tuỳ tùy tuyệt
 thay thấy thật theo thế thêm thì thiếu thôi thời thử thứ thực thường trả tránh trên trong trống trở trùng truy trước và vào vài vẫn vậy vấn về vẽ vì việc viết vụ với vừa xanh xem xét xin xoá xóa xong xuất xuống xử ý khách tháng tuần thứ trạng tiếng
   vâng ừ ừm chào cám ghi hai bốn năm sáu bảy tám hộp luật khung khối bảng hàng cột vòng đợt mốc nhãn nguồn lượt cổng lối thẻ hướng cỡ vùng khoảng loại nhóm chép giảm tăng áp dấu dải gom lắp chặn chống chụp chữ xếp rời vắng vượt ẩn đo hẹn hệ lời lõi lưới luồng nháp nối
   trễ lỡ nghe hồi đâu tuy vậy nhân tiện thảo liệu miễn riêng kệ đành lùi nhảy vá cờ rê ghim ghép sót bù chạm đứng ngồi nằm treo đơ chết sống rút trích cuộn kiếm tra dịch bám theo khớp lệch nhánh ngưỡng khu cụm chuỗi mảng kho phép vết điểm lớp tầng cấp bậc mỏng dày rộng hẹp khoá khóa đây đầu cuối dựng dời gắn gấp che độ rào ổ trạm viền tin lớn buộc nợ`
    .trim()
    .split(/\s+/),
);

/**
 * Từ hai chữ hay mở đầu câu mà chữ đầu có thể là tên người ("Trang", "Tiến", "Phương", "Đồng"), nên chỉ giữ khi đi đủ cặp: "Trang này" là câu
 * thường, "Trang chưa xong" thì che.
 */
const PAIRS: Readonly<Record<string, string>> = {
  trang: "đã vẫn tải hiện lại không có chỉ đang bị cần đọc ngày này đó đầu chủ web danh chi giỏ mới cũ nào kia sau trước admin cuối", tiến: "độ hành trình tới", quyết: "định", hoàn: "thành tất thiện tác toàn đổi", đăng: "nhập ký xuất kí tin", hiển: "thị", quy: "trình tắc định ước tụ mô", thông: "báo tin số thường qua điệp", thống: "nhất kê",
  trường: "hợp này đó dữ mới nào", tính: "tiền tổng năng toán từ lại tới cả theo ra", tình: "trạng huống hình", chi: "tiết phí nhánh", song: "song",
  đồng: "ý thời bộ hồ nghĩa", chính: "xác sách là vì", yêu: "cầu", phạm: "vi", ví: "dụ", lý: "do", lí: "do", danh: "sách mục", tài: "liệu khoản nguyên", phân: "tích trang loại biệt quyền vân tán chia công", nhiệm: "vụ", đề: "xuất nghị cương bài", tóm: "tắt lại", xác: "nhận định minh", báo: "cáo lỗi lại cho thức giá",
  giao: "diện việc tiếp thức dịch cho", kiến: "trúc nghị thức", hướng: "dẫn đi tới giải", phương: "án pháp thức diện tiện", rủi: "ro", ưu: "tiên điểm", bối: "cảnh", tham: "khảo chiếu số gia", vui: "lòng", dĩ: "nhiên", hạn: "chót chế mức dùng", mặc: "định dù kệ", hệ: "quả thống", khuyến: "nghị cáo", tác: "động vụ giả dụng", phản: "biện hồi ánh",
  thuật: "ngữ toán", bổ: "sung", nghiệm: "thu", liên: "quan kết hệ tục lạc", giới: "hạn thiệu", ràng: "buộc", ngoại: "lệ trừ", nhật: "ký", vị: "trí", bố: "cục trí", phụ: "thuộc trách", gợi: "ý", cấu: "hình trúc", giá: "trị", thiết: "kế lập", hành: "vi trình động", chấp: "nhận", địa: "chỉ điểm phương", chiến: "dịch lược", lộ: "trình", tín: "hiệu", ranh: "giới", huy: "hiệu",
  giả: "định sử lập thiết", thư: "mục viện", chủ: "đề yếu động nhật", thao: "tác", cảnh: "báo", phát: "hiện triển sinh hành", chu: "kỳ kì", ngữ: "nghĩa cảnh pháp", định: "danh dạng nghĩa hướng kỳ", thu: "hồi thập gọn nhỏ", khôi: "phục", bất: "biến kỳ cứ ngờ", lịch: "sử trình", cơ: "chế bản sở hội", thủ: "công tục", lựa: "chọn", biến: "thể đổi số", toàn: "bộ cục văn", thuộc: "tính về", biện: "pháp",
  vai: "trò", ước: "lượng tính", tiền: "tố đề lệ xử", công: "tắc cụ việc thức", tương: "thích tự phản tác đương lai", ảnh: "hưởng chụp này", bề: "rộng mặt ngoài", mô: "tả hình phỏng đun", bảo: "mật trì đảm vệ", nâng: "cấp cao", diễn: "giải ra biến", vô: "hiệu tình ích lý", chuẩn: "bị hoá hóa", mẫu: "số", phán: "quyết đoán", hiệu: "năng ứng quả suất lực", ngược: "lại", trừ: "khi phi", hậu: "quả",
  uỷ: "quyền", ủy: "quyền", toạ: "độ", tọa: "độ", cải: "thiện tiến tạo", chẩn: "đoán", hạ: "tầng xuống", dựa: "vào trên theo", lợi: "ích thế", kỳ: "vọng lạ", suy: "ra nghĩ luận", nền: "tảng", môi: "trường", vận: "hành", tái: "dùng sử hiện cấu", hồ: "sơ", kích: "thước cỡ hoạt", chất: "lượng", duy: "nhất trì", quản: "trị lý", nhân: "vật bản tiện viên", biểu: "tượng đồ mẫu thức", kịch: "bản",
  ứng: "viên dụng xử", bình: "thường luận", nghiên: "cứu", căn: "cứ bản", bàn: "giao phím bạc", quyền: "này truy admin sửa xem của được và theo hạn tool", thanh: "toán trên dưới công cuộn", đáng: "lẽ ra kể", tuyệt: "vời đối", tốt: "lắm hơn", hoá: "đơn ra", hóa: "đơn ra", sẵn: "sàng tiện", đặc: "biệt điểm", cụ: "thể", trung: "bình tâm thực", nội: "dung bộ", dung: "lượng", khởi: "động tạo chạy", triển: "khai", tổ: "chức", trực: "tiếp quan",
  lập: "tức kế trình", lưu: "ý", an: "toàn", từng: "bước", cộng: "đồng thêm", vấn: "đề", văn: "bản phong", đại: "khái loại diện", tạm: "thời dừng", kế: "hoạch tiếp", dự: "án kiến định đoán", đánh: "giá dấu", nguyên: "nhân tắc văn", kết: "quả luận nối", thời: "gian điểm hạn",
  chức: "năng vụ", chế: "độ", hợp: "đồng lý lệ nhất", cửa: "sổ", thành: "công ra phần", ánh: "xạ", tốc: "độ", trình: "duyệt bày tự", niêm: "phong", cú: "pháp", tần: "suất", nghiệp: "vụ", tranh: "chấp", hỗ: "trợ", trách: "nhiệm", hoán: "đổi", băm: "mật", cây: "việc", chiều: "cao rộng", va: "chạm", mật: "khẩu", bí: "mật", kỹ: "thuật",
  thực: "ra tế hiện sự thi",
};
/** Chỉ cần ở câu gõ không dấu, khi "tuần", "lần", "thử" trông như "Tuấn", "Lan", "Thu". */
const BARE_PAIRS: Readonly<Record<string, string>> = { tuan: "sau nay toi truoc roi", lan: "sau nay truoc toi dau nao cuoi", thu: "lai xem voi chay nghiem tu cach", hien: "tai thi dang gio ra chua", duong: "dan nay link nhu", nhan: "xet duoc dien thay vao biet", tai: "sao lai", hoa: "don ra", huong: "dan di toi giai", hang: "loat ngay", nguyen: "nhan tac van", nhat: "ky thiet dinh", dat: "ten lai lich cho", sang: "nay mai trang", dinh: "dang danh nghia", luong: "su", minh: "", khoa: "ngoai chinh lai" };
const strip = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replaceAll("đ", "d");
const pairsOf = (table: Readonly<Record<string, string>>, f: (s: string) => string): readonly string[] => Object.entries(table).flatMap(([a, bs]) => bs.split(" ").map((b) => f(`${a} ${b}`)));
export const OPENING_PAIRS: ReadonlySet<string> = new Set(pairsOf(PAIRS, (s) => s));
export const OPENING_PAIRS_BARE: ReadonlySet<string> = new Set([...pairsOf(PAIRS, strip), ...pairsOf(BARE_PAIRS, strip)]);
/** Gõ không dấu mà đứng một mình thì coi là tên. */
export const BARE_NAMES: ReadonlySet<string> = new Set("tuan lan khoa tien thu hien duong nhan trang hoan quyet dang quy thong truong tinh song hoa chi thanh phuong dong tai binh bao phat son nam viet thao huy duy long loan mai my nga ngan oanh quan tam tan thai thinh tho tri trinh tu tung vinh vu yen huong hang dinh kha ky nghia nguyen nhat sang giang luong luan sinh dat".split(" "));

/** Từ tiếng Anh hay đứng sau dấu hai chấm, ngoặc, nháy. Ngoài danh sách này thì chữ hoa ở đó coi là tên. */
export const ENGLISH_OPENERS: ReadonlySet<string> = new Set(
  `a add all also an and any are as ask be because before both build but can change check code could create delete deploy did do does done don't each edit either else error every failed file first fix for from get go good had has have here how i i'd i'll i'm i've if in is it it's its just
   keep let let's look make maybe menu merge most move must my need never new next no none not note now of ok on once one only open or our out please push read ready remove rename result review rewrite run save see send set should since skip so some start still stop sure test tests that the
   their user users web then there these they this those to todo try two update use wait click submit was we what when where which while who why with won't write yes you your`
    .trim()
    .split(/\s+/),
);
