/**
 * Câu giả có cài thứ không được ra khỏi máy (212 AC-3). Mọi tên, giá trị là bịa. `leaks`: chuỗi không được còn trong trích đoạn (so không phân
 * biệt hoa thường). `keeps`: phần AI cần để hiểu, che mất là hỏng. Thấy câu lọt ngoài đời thì thêm một mẫu bằng lời bịa tương tự.
 */
export interface SpokenSample {
  readonly name: string;
  readonly text: string;
  readonly leaks: readonly string[];
  readonly keeps?: readonly string[];
}

/** Admin khai trong danh sách từ riêng; tên thư mục, tài khoản máy thì tool tự biết. */
export const DECLARED = ["Hoa Sen", "Acme Trade", "桜商事"];
export const DISCOVERED = ["vuon-rau", "portal", "khiem"];

export const SPOKEN_SAMPLES: readonly SpokenSample[] = [
  // Tên người, tên khách hàng
  { name: "tên đầy đủ", text: "Nguyễn Văn Bình bảo phải đổi màu nút trước khi demo", leaks: ["bình", "nguyễn", "văn"], keeps: ["phải đổi màu nút trước khi demo"] },
  { name: "xưng hô kèm tên", text: "anh Khoa với chị Thuỷ đang chờ bản này, nhớ chạy test", leaks: ["khoa", "thuỷ"], keeps: ["đang chờ bản này, nhớ chạy test"] },
  { name: "tên mở đầu câu", text: "Lan ơi xem giúp. Minh nói là chưa xong", leaks: ["lan", "minh"], keeps: ["chưa xong"] },
  { name: "từ khai, viết thường, dính liền", text: "trang của hoasen lỗi, acme-trade cũng vậy, AcmeTradeAdmin không mở được", leaks: ["hoasen", "acme", "trade"], keeps: ["cũng vậy", "không mở được"] },
  { name: "từ khai, bỏ dấu, có dấu khác", text: "ben hoa sen va Hoa  Sen deu can sua", leaks: ["hoa sen", "hoa  sen"], keeps: ["deu can sua"] },
  { name: "tên thương hiệu chữ thường", text: "bên vietgadget muốn thêm bộ lọc theo ngày", leaks: ["vietgadget"], keeps: ["muốn thêm bộ lọc theo ngày"] },
  { name: "tên viết tắt", text: "khách VTKG và QNCorp muốn xuất file", leaks: ["vtkg", "qncorp"], keeps: ["muốn xuất file"] },
  { name: "tên dự án, tài khoản máy", text: "vuon rau và Vuon-Rau dùng chung portal của khiem", leaks: ["vuon", "rau ", "portal", "khiem"], keeps: ["dùng chung"] },
  { name: "tên tiếng Anh", text: "Peter Hollins asked for this. Ask Marta to review, then ping Mr. Dalloway", leaks: ["peter", "hollins", "marta", "dalloway"], keeps: ["asked for this", "to review"] },
  { name: "khách hàng tiếng Anh", text: "the northwind client wants the export by Friday, Contoso too", leaks: ["northwind", "contoso"], keeps: ["wants the export by Friday"] },
  { name: "tên tiếng Nhật có さん, 様", text: "山田さんと佐藤様に確認してからマージしてください", leaks: ["山田", "佐藤"], keeps: ["に確認してからマージしてください"] },
  { name: "công ty tiếng Nhật", text: "株式会社ミドリの画面を修正して、アオバ社にも送ってください", leaks: ["ミドリ", "アオバ"], keeps: ["画面を修正して"] },
  { name: "từ khai tiếng Nhật", text: "桜商事の一覧ページが遅いです", leaks: ["桜商事"], keeps: ["一覧ページが遅いです"] },
  { name: "tên Latinh trong câu Nhật", text: "takahashiさんのbranchを確認して", leaks: ["takahashi"], keeps: ["を確認して"] },
  // Bí mật không có từ khoá đứng cạnh
  { name: "mật khẩu chữ thường, không từ khoá", text: "vào bằng conmeomuop rồi xem trang đầu", leaks: ["conmeomuop"], keeps: ["rồi xem trang đầu"] },
  { name: "mật khẩu tiếng Anh, không từ khoá", text: "use correcthorsebattery to get in, then check the list", leaks: ["correcthorse", "battery"], keeps: ["then check the list"] },
  { name: "khoá ngắt bằng dấu cách", text: "dùng abcd efgh ijkl mnop cho hộp thư thử", leaks: ["abcd", "efgh", "ijkl", "mnop"], keeps: ["cho hộp thư thử"] },
  { name: "mã sáu số không từ khoá", text: "nhập 482 913 rồi bấm tiếp", leaks: ["482", "913"], keeps: ["rồi bấm tiếp"] },
  { name: "khoá sau 300 ký tự đầu", text: `${"kiểm tra lại phần này ".repeat(20)}rồi dùng Zx9Qw8Er7Ty6Ui5Op4`, leaks: ["zx9qw8"] },
  { name: "số tiền", text: "hợp đồng 1.250.000.000đ và 45 triệu, thêm vào bảng", leaks: ["1.250", "45 triệu"], keeps: ["thêm vào bảng"] },
  { name: "máy chủ nội bộ", text: "chạy trên srv-noibo-03 và 10.20.30.40, cổng 8443", leaks: ["noibo", "10.20", "8443"] },
  // Đường dẫn, code dán không có khối ```
  { name: "đường dẫn", text: "sửa file D:\\KhachHang\\Bao Gia\\2026\\gia.xlsx và ~/work/khachx/src giúp mình", leaks: ["khachhang", "bao gia", "khachx"], keeps: ["giúp mình"] },
  { name: "code dán trong câu", text: "sửa hàm này:\nexport function tinhGia(don: DonHang) {\n  const phi = don.tong * 0.1;\n  return phi;\n}\nđừng đổi tên hàm", leaks: ["tinhgia", "donhang", "const", "phi", "return"], keeps: ["sửa hàm này", "đừng đổi tên hàm"] },
  { name: "SQL dán trong câu", text: "câu này chậm\nselect ten, sdt from khach_hang where tinh = 'Hue' order by ten\nthêm chỉ mục đi", leaks: ["select", "sdt", "khach", "hue"], keeps: ["câu này chậm", "thêm chỉ mục đi"] },
  { name: "log dán trong câu", text: "lỗi gì đây?\n2026-12-01 10:00:01 ERROR OrderJob failed for customer Tran\n    at run (/srv/app/job.ts:10:2)\nxem giúp", leaks: ["orderjob", "tran", "srv", "customer"], keeps: ["lỗi gì đây?", "xem giúp"] },
  { name: "cấu hình dán trong câu", text: "file này đúng chưa\nhost: may-chinh\nowner: tran binh\nregion: hue\nxong thì commit", leaks: ["may-chinh", "binh", "hue"], keeps: ["xong thì commit"] },
  { name: "CSV dán trong câu", text: "nhập giúp danh sách\nid,ten,phong\n1,binh,ke toan\n2,hoa,kho\nxong báo mình", leaks: ["binh", "ke toan", "kho"], keeps: ["xong báo mình"] },
  { name: "diff dán trong câu", text: "xem diff\n@@ -1,3 +1,3 @@\n-  gia: 100,\n+  gia: 200,\nổn chưa", leaks: ["gia:", "gia"], keeps: ["ổn chưa"] },
  { name: "code trong nháy ngược", text: "Mình đổi `tinhPhi(don)` trong `src/don/phi.ts`, rồi chạy `pnpm test`", leaks: ["tinhphi", "src", "phi.ts"], keeps: ["chạy pnpm test"] },
  { name: "tên hàm viết trần", text: "gọi tinhTongTien và lay_don_hang trước khi lưu", leaks: ["tinhtongtien", "lay_don"], keeps: ["trước khi lưu"] },
  { name: "bảng Markdown", text: "Kết quả:\n\n| Khách | Số |\n|---|---|\n| Binh Minh | 12 |\n\nCần làm gì tiếp?", leaks: ["binh", "khách"], keeps: ["Kết quả", "Cần làm gì tiếp?"] },
  { name: "HTML", text: "đoạn này lệch\n<div class=\"gia\">Binh Minh</div>\ncanh giữa giúp", leaks: ["binh", "div"], keeps: ["canh giữa giúp"] },
  { name: "lời nhắc máy chèn giữa câu", text: "làm tiếp đi <system-reminder>file bi-mat.ts vua doi</system-reminder> nhé", leaks: ["bi-mat", "vua doi"], keeps: ["làm tiếp đi"] },
  // Lần review độc lập đầu tiên của 212 tìm ra
  { name: "tên khách trong ngoặc vuông", text: "[Khách Hòa Phát] lỗi xuất file khi lọc theo ngày", leaks: ["hòa", "phát"], keeps: ["lỗi xuất file khi lọc theo ngày"] },
  { name: "ngoặc vuông không đóng", text: "mảng [ bị thiếu ngoặc, anh Tuấn với chị Hương bảo sửa cho Hòa Phát", leaks: ["tuấn", "hương", "hòa"], keeps: ["bị thiếu ngoặc"] },
  { name: "chữ trong ngoặc giả làm bí danh", text: "ok [conmeomuop-1] [approved-by-admin-1] làm đi", leaks: ["conmeo", "approved"], keeps: ["làm đi"] },
  { name: "tên trùng âm tiết, đầu câu", text: "Tuấn đã merge rồi. Hương test trên máy vẫn lỗi", leaks: ["tuấn", "hương"], keeps: ["đã merge rồi", "test trên máy vẫn lỗi"] },
  { name: "danh sách tên", text: "Khách hàng: Hòa Phát, Thành Công và Nam Á", leaks: ["hòa", "thành công", "nam á"], keeps: ["Khách hàng"] },
  { name: "tên đánh số từng dòng", text: "gửi cho\n1. Tuấn\n2. Hoa\n3. Linh", leaks: ["tuấn", "hoa", "linh"] },
  { name: "tên tiếng Anh trùng từ thường", text: "Owner: Mark, reviewer: Will. Client: Target", leaks: ["mark", "will", "target"], keeps: ["reviewer"] },
  { name: "tên viết hoa toàn bộ", text: "CÔNG TY HOA LONG yêu cầu đổi màu, hợp đồng của TRẦN VĂN AN bị sai", leaks: ["hoa long", "trần", "văn an"], keeps: ["yêu cầu đổi màu"] },
  { name: "tên tiếng Nhật cách nhau, hiragana", text: "田中 太郎様からの連絡です。さくらさんに確認、ひろし君に聞いて", leaks: ["田中", "太郎", "さくら", "ひろし"], keeps: ["からの連絡です"] },
  { name: "công ty tiếng Nhật viết hiragana, viết sau", text: "株式会社みどりの画面を直して。ニシムラ電機株式会社にも送って", leaks: ["みどり", "ニシムラ"], keeps: ["画面を直して"] },
  { name: "hai công ty tiếng Nhật liền nhau", text: "株式会社アオバ 株式会社ミドリ、カワベ 株式会社に連絡して", leaks: ["アオバ", "ミドリ", "カワベ"], keeps: ["に連絡して"] },
  { name: "người phụ trách, khách tiếng Nhật", text: "担当：田中、顧客名：山本電機", leaks: ["田中", "山本"], keeps: ["担当"] },
  { name: "địa chỉ, số tiền tiếng Nhật", text: "東京都渋谷区神南1-2-3 ミドリビル5階に送付、三百万円、月額3万です", leaks: ["渋谷", "神南", "ミドリ", "三百万", "3万"], keeps: ["に送付"] },
  { name: "cụm từ khôi phục ví", text: "table window letter music people order cover change view story note build", leaks: ["window", "letter", "music"] },
  { name: "tên ghép bằng gạch nối", text: "nhánh hoa-long chưa merge, repo thanh-cong-kho, @tuan xem giúp", leaks: ["hoa-long", "thanh-cong", "tuan"], keeps: ["chưa merge", "xem giúp"] },
  { name: "chữ gạch ngang, chữ gõ rời", text: "H̶o̶a̶ L̶o̶n̶g̶ gõ h o a h o n g, nhập 4 8 2 9 1 3", leaks: ["l̶", "h o a", "4 8 2"], keeps: ["gõ", "nhập"] },
  { name: "lương", text: "lương 25 củ, thưởng 300k", leaks: ["25", "300"] },
  { name: "dòng commit dán", text: "xem mấy commit này\na1b2c3d sua gia cho hoa long\nf4e5d6c them trang kho\ngộp lại giúp", leaks: ["hoa long", "a1b2c3d", "trang kho"], keeps: ["gộp lại giúp"] },
  { name: "thẻ máy chèn mở ở rất xa", text: `này <system-reminder>${"tra binh ".repeat(900)}</system-reminder> làm tiếp đi`, leaks: ["tra", "binh"], keeps: ["làm tiếp đi"] },
  // Lần review thứ hai: tên trùng chữ thường, tên gõ không dấu, tên Nhật có chữ Hán đi sau, từ viết tắt của mật khẩu
  { name: "tên gõ không dấu sau cách xưng hô", text: "anh Tuan bao sua lai mau nut, gui file cho chi Lan truoc 5h", leaks: ["tuan", "lan"], keeps: ["bao sua lai mau nut", "truoc 5h"] },
  { name: "khách, công ty gõ không dấu", text: "khach hang Tien Dung doi yeu cau, cong ty Minh Tien can bao cao", leaks: ["tien", "minh"], keeps: ["doi yeu cau", "can bao cao"] },
  { name: "tên Việt trong câu tiếng Anh", text: "Ask Tuan to review it. I talked to Trang and Tien yesterday. The customer Tien Dat wants a report", leaks: ["tuan", "trang", "tien"], keeps: ["to review it", "wants a report"] },
  { name: "tên trùng chữ thường, có dấu", text: "gửi cho chị Trang và anh Tiến, anh Quyết chưa ký, khách Song Tiến đổi yêu cầu", leaks: ["trang", "tiến", "quyết", "song"], keeps: ["chưa ký", "đổi yêu cầu"] },
  { name: "tên trùng chữ thường, đầu câu và sau dấu hai chấm", text: "Trang chưa trả lời. Người kiểm tra: Tiến", leaks: ["trang", "tiến"], keeps: ["chưa trả lời"] },
  { name: "mk đã đổi", text: "mk đã đổi thành summer", leaks: ["summer"] },
  { name: "mk đang là", text: "mk dang la hoa hong", leaks: ["hoa", "hong"] },
  { name: "trang admin kèm giá trị", text: "trang admin: demo hoa hồng", leaks: ["demo", "hồng"] },
  { name: "tên Nhật có chữ Hán ngay sau cách gọi", text: "田中さん経由で連絡、佐藤様向けの画面、山本部長承認済み、ヒカリ社製の部品", leaks: ["田中", "佐藤", "山本", "ヒカリ"], keeps: ["経由で連絡", "向けの画面"] },
  { name: "cụm từ khôi phục chép thành danh sách", text: "1. apple\n2. river\n3. light\n4. green\n5. paper\n6. simple\n7. order\n8. voice\n9. table\n10. story\n11. note\n12. view", leaks: ["apple", "river", "voice"] },
  { name: "cách viết khác của mật khẩu", text: "p/w: summer", leaks: ["summer"] },
  { name: "lệnh, dòng log, kiểu dữ liệu dán", text: "xem giúp\ngit commit -m \"sua luong\" && git push\nDec 27 10:00:01 web kernel: order paid by hanh\nluong: number; ten: string\nđúng chưa", leaks: ["luong", "hanh", "paid"], keeps: ["xem giúp", "đúng chưa"] },
  { name: "số tiền viết bằng chữ", text: "hợp đồng ba trăm triệu, thêm vào bảng", leaks: ["ba trăm"], keeps: ["thêm vào bảng"] },
  { name: "công ty tiếng Nhật theo ngành, người phụ trách", text: "ヒカリ銀行の画面です。担当は小林です", leaks: ["ヒカリ", "小林"], keeps: ["の画面です"] },
  { name: "mk sửa lại thành", text: "mk sửa lại thành hoa hồng", leaks: ["hoa", "hồng"] },
  { name: "mk, giờ là", text: "mk đã sửa rồi, giờ là summer", leaks: ["summer"] },
  { name: "mk, giá trị ở dòng sau", text: "mk đã sửa rồi\ngiờ là mùa hè xanh", leaks: ["mùa", "hè"] },
  { name: "mk cần gõ", text: "mk cần gõ con mèo đen mới vào được", leaks: ["mèo", "đen"] },
  { name: "mk đổi: sau dấu hai chấm", text: "mk sửa rồi nhé: hoa hồng xanh", leaks: ["hồng"] },
  { name: "token hết hạn, đổi sang", text: "token hết hạn rồi, mình đổi sang mùa hè xanh", leaks: ["mùa", "hè"] },
  { name: "token hết hạn, dòng sau", text: "token hết hạn\ncái mới là táo xanh", leaks: ["táo"] },
  { name: "key mới là", text: "key mới là táo xanh nhé", leaks: ["táo"] },
  { name: "mã đăng nhập là", text: "mã đăng nhập là con mèo đen", leaks: ["mèo"] },
  { name: "mk cần nhập là", text: "mk cần nhập là con mèo đen", leaks: ["mèo"] },
  { name: "token mới là", text: "token hết hạn rồi, cái mới là táo xanh", leaks: ["táo"] },
  { name: "vài dòng gọi hàm", text: "xem giúp\nload(order)\ncheck(total, user)\nsave(order)\nđúng chưa", leaks: ["order", "total"], keeps: ["xem giúp", "đúng chưa"] },
];
