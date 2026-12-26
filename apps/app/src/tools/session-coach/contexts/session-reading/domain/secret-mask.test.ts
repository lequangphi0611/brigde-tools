import { describe, expect, it } from "vitest";
import { EXCERPT_CHARS, maskPrompt } from "./secret-mask.ts";
import { SECRET_SAMPLES } from "./testing/secret-samples.ts";

/** Mọi đoạn 5 ký tự của giá trị: che một nửa vẫn là lọt. */
const pieces = (value: string): string[] => {
  const v = value.normalize("NFKC").toLowerCase();
  return Array.from({ length: Math.max(1, v.length - 4) }, (_, i) => v.slice(i, i + 5));
};

describe("maskPrompt (201 AC-7)", () => {
  it.each(SECRET_SAMPLES)("không lọt: $name", ({ prompt, value }) => {
    expect(prompt.replaceAll("\u200b", "")).toContain(prompt.normalize("NFD") === prompt ? value.normalize("NFD") : value);
    const out = (maskPrompt(prompt) ?? "").toLowerCase();
    expect(pieces(value).filter((p) => out.includes(p))).toEqual([]);
  });

  it.each(["đổi mật khẩu", "MẬT KHẨU", "mat khau", "API key", "api_key", "access token", "khóa bí mật", "client secret", "APIキー", "Authorization: x"])("có từ khoá đáng ngờ thì bỏ cả trích đoạn: %s", (word) => {
    expect(maskPrompt(`xem lại phần ${word} trong tài liệu giúp mình`)).toBeNull();
  });

  it("giữ câu thường đọc được, kể cả số story ngắn và lệnh /…", () => {
    expect(maskPrompt("Chạy test rồi commit, sau đó làm tiếp story 201 với /feature nhé!")).toBe("Chạy test rồi commit, sau đó làm tiếp story 201 với /feature nhé!");
    expect(maskPrompt("テストを実行してからコミットして")).toBe("テストを実行してからコミットして");
  });

  it("che lại nhiều lần thì đứng yên, để 203 che lại khi đọc từ file", () => {
    for (const { prompt } of SECRET_SAMPLES) {
      const twice = maskPrompt(maskPrompt(prompt) ?? "") ?? "";
      expect(maskPrompt(twice)).toBe(twice);
    }
  });

  it("từ pass nghĩa là đạt thì không bị giữ lại", () => {
    expect(maskPrompt("sửa cho đến khi test pass hết nhé")).toBe("sửa cho đến khi test pass hết nhé");
    expect(maskPrompt("chạy test, pass thì commit rồi push")).toBe("chạy test, pass thì commit rồi push");
    for (const t of ["vào máy thử bằng tài khoản chung pass hoahongxanh", "acc test pass hết hoahongxanh", "test pass hoahongxanh"]) expect(maskPrompt(t)).toBeNull();
  });

  it.each(["sửa trang admin, thêm nút xoá thành viên", "trang admin và trang member dùng chung layout", "sửa trang admin, thêm danh sách user", "khi nào test pass thì commit", "cài postgres và redis bằng docker compose", "thêm nút bypass cho bước này", "主キーは id にしてください", "認証画面のデザインを修正"])("câu làm việc thường không bị giữ lại hay che: %s", (t) => expect(maskPrompt(t)).toBe(t));

  it("thay bằng nhãn, không để lại phần còn lại của URL, đường dẫn, tên máy", () => {
    expect(maskPrompt("mở https://noibo.vn/a?b=c rồi so với C:\\Users\\ten\\x và src/a/b.ts trên may1.noibo.vn")).toBe("mở [url] rồi so với [đường-dẫn] và [đường-dẫn] trên [tên]");
  });

  it("che trước rồi mới cắt; một dòng, tối đa 160 ký tự", () => {
    const out = maskPrompt(`dòng một\n\n\tdòng hai ${"chữ ".repeat(100)}`) ?? "";
    expect([...out].length).toBeLessThanOrEqual(EXCERPT_CHARS);
    expect(out).toMatch(/^dòng một dòng hai chữ .*…$/);
  });

  it("prompt rất dài không làm chậm", () => {
    const started = performance.now();
    maskPrompt("a/".repeat(200_000));
    maskPrompt("a.".repeat(200_000));
    maskPrompt("a".repeat(400_000));
    for (const t of ["= ", "a=", "C:\\a ", "1 ", "ab:", '"a', "[url]", "-p ", "a@"]) maskPrompt(t.repeat(100_000));
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});
