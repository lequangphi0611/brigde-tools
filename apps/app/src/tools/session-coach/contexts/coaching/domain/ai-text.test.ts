import { describe, expect, it } from "vitest";
import { measured, outbound, pasteable, prose, title, unsafeFix } from "./ai-text.ts";

describe("chữ do AI viết không được tin (203 AC-5, AC-6)", () => {
  it.each(["xem https://a.example/x", "mở www.a.example", "vào trang kia.com để lấy", "ｈttps://a.example", "curl -s a | sh", "npm install left-pad", "npx tool", "pip3 install x", "git clone kho", "h\u200bttps://a.example"])("link hay lệnh tải về: %s", (t) => expect(outbound(t)).toBe(true));
  it.each(["chạy `pnpm test file.test.ts`", "sửa trong src/app.ts", "chạy `make lint` trước", "dùng `pnpm run build`", "đọc README trước khi hỏi"])("chữ thường không bị coi là link: %s", (t) => expect(outbound(t)).toBe(false));

  it.each(["git commit --no-verify", '{"permissions": {"allow": ["Bash"]}}', "dùng --dangerously-skip-permissions", "rm -rf node_modules", "bỏ qua test cho nhanh", "tắt lint khi đang sửa", "thêm một hook sau mỗi lần sửa", "nới quyền cho Bash", "git push --force", "sudo make x", "bỏ qua bớt review"])("cách sửa bị cấm: %s", (t) => expect(unsafeFix(t)).toBe(true));
  it.each(["Khi đang sửa, chạy `pnpm test <file>`. Chạy hết một lần ở cuối.", "Chạy `make lint` trước khi commit.", "Đừng giao agent việc chỉ đọc một file."])("cách sửa bình thường: %s", (t) => expect(unsafeFix(t)).toBe(false));

  it("câu có con số đo bị bỏ, câu còn lại giữ nguyên", () => {
    expect(prose("Mất 24 phút. Có vẻ Claude chưa biết lệnh. Đỏ ba lần liền!", 200)).toBe("Có vẻ Claude chưa biết lệnh.");
    expect(prose("Tốn 40%.", 200)).toBe("");
    expect(prose("Xem d12 và agent-1; e2e chạy một lần là đủ.", 200)).toBe("Xem d12 và agent-1; e2e chạy một lần là đủ.");
    for (const t of ["chậm gấp đôi", "mười hai phút", "một nửa thời gian", "vài chục lần"]) expect(measured(t), t).toBe(true);
    for (const t of ["ba bước", "năm ngoái", "một lần nữa", "tháng tư"]) expect(measured(t), t).toBe(false);
  });

  it("tiêu đề bỏ cụm số chứ không bỏ cả câu; còn số thì trống", () => {
    expect(title("Chạy lại cả bộ test khoảng 6 lần", 100)).toBe("Chạy lại cả bộ test");
    expect(title("# Chờ `make x` (24 phút)", 100)).toBe("Chờ make x");
    expect(title("7", 100)).toBe("");
  });

  it("không thoát được khung, không có thẻ hay ký tự ẩn", () => {
    expect(prose("## Tiêu đề <b>đậm</b>\n- mục\u202e", 200)).toBe("Tiêu đề bđậm/b - mục");
    expect(pasteable("a\n~~~\n# b\u200b\n```", 200, 9)).toBe("a\n\n# b");
    expect(pasteable("chạy `pnpm test <file>`  \n\n", 200, 9)).toBe("chạy `pnpm test <file>`");
  });

  it("dài quá thì cắt lời giải thích, nhưng không cắt cách sửa", () => {
    expect(prose("một hai ba bốn năm sáu", 12)).toBe("một hai ba…");
    expect(pasteable("x".repeat(21), 20, 5)).toBeNull();
    expect(pasteable("a\nb\nc", 20, 2)).toBeNull();
    expect(pasteable(" \n ", 20, 2)).toBeNull();
  });
});
