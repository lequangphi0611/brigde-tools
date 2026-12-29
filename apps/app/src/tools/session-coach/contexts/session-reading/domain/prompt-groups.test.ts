import { describe, expect, it } from "vitest";
import { groupPrompts } from "./prompt-groups.ts";
import { normalizePrompt, type NormalizedPrompt } from "./prompt-text.ts";

const norm = (s: string): NormalizedPrompt => {
  const n = normalizePrompt(s);
  if (n === null) throw new Error(`quá ngắn: ${s}`);
  return n;
};
const group = (...texts: string[]) => groupPrompts(texts.map((t) => ({ prompt: norm(t), item: t }))).groups;

describe("normalizePrompt (201 AC-6)", () => {
  it.each(["tiếp tục", "ok làm tiếp đi nhé", "Tiếp tục đi bạn nhé, làm luôn", "please continue", "yes go ahead and do it", "続けてください", "はい、お願いします", "   ", "https://a.b/c", "fix lỗi", "làm tiếp story 201"])("câu đẩy hay quá ngắn: %s", (t) => expect(normalizePrompt(t)).toBeNull());

  it.each(["commit rồi push", "chạy test rồi commit", "tạo PR cho nhánh này", "deploy lên staging", "review lại PR này giúp mình", "コミットして"])("câu ngắn mà có việc thì giữ: %s", (t) => expect(normalizePrompt(t)).not.toBeNull());

  it("chuỗi dài không dấu cách không làm chậm", () => {
    const started = performance.now();
    for (const t of ["QUJD".repeat(50_000), "テストを実行".repeat(50_000), "a/".repeat(100_000), "\\".repeat(200_000)]) normalizePrompt(t);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("bỏ hoa thường, dấu, số, đường dẫn, URL, khối code; giữ dấu đục tiếng Nhật", () => {
    expect(norm("Chạy TEST ở src/a/b.ts:12 rồi commit story 201 giúp\n```\nx\n```").text).toBe("chay test o roi commit story 0 giup");
    expect(norm("テストを実行してからコミットして").text).toBe("テストを実行してからコミットして");
  });
});

describe("groupPrompts (201 AC-6)", () => {
  it("cùng câu có dấu và không dấu, khác số, thêm bớt vài chữ là một nhóm", () => {
    expect(group("Chạy test rồi commit và push lên nhánh story 201", "chay test roi commit va push len nhanh story 7", "chạy test rồi commit và push lên nhánh story 9 nhé")).toHaveLength(1);
    expect(group("テストを実行してからコミットして", "テストを実行してからコミットしてね")).toHaveLength(1);
  });

  it("khác việc hoặc có phủ định thì tách", () => {
    expect(group("chạy test rồi commit và push lên nhánh", "review giúp mình phần xử lý lỗi mạng")).toHaveLength(2);
    expect(group("commit rồi push lên nhánh này luôn cho mình", "commit rồi đừng push lên nhánh này luôn cho mình")).toHaveLength(2);
    expect(group("chay test roi commit nhung khong push len nhanh chinh", "chay test roi commit nhung push len nhanh chinh")).toHaveLength(2);
    expect(group("このファイルの更新は不要です", "このファイルの更新は必要です")).toHaveLength(2);
  });

  it("log dài chỉ giống phần mở đầu thì tách; cùng cỡ thì gộp", () => {
    const head = "phân tích đoạn log sau và cho biết vì sao dịch vụ dừng ".repeat(12);
    const tail = "một dòng log khác hẳn nội dung ";
    expect(group(head + tail.repeat(5), head + tail.repeat(200))).toHaveLength(2);
    expect(group(head + tail.repeat(5), head + tail.repeat(6))).toHaveLength(1);
  });

  it("so với đại diện, không nối chuỗi", () => {
    const w = "mot hai ba bon nam sau bay tam chin muoi".split(" ");
    const step = (n: number): string => [...w.slice(n), ...Array.from({ length: n }, (_, i) => `khac${"xyzt"[i]}`)].join(" ");
    const g = group(step(0), step(1), step(2), step(3));
    expect(g.length).toBeGreaterThan(1);
  });

  it("quá trần thì đếm phần bỏ, prompt đã có nhóm vẫn vào", () => {
    const items = ["chạy test rồi commit và push", "review phần xử lý lỗi mạng giúp", "chạy test rồi commit và push"].map((t) => ({ prompt: norm(t), item: t }));
    expect(groupPrompts(items, 1)).toEqual({ groups: [[items[0]?.item, items[2]?.item]], overCap: 1 });
  });

  it("3000 prompt khác nhau dưới 5 giây", () => {
    const vocab = Array.from({ length: 400 }, (_, i) => `t${i.toString(36).replace(/\d/g, (d) => "qwrtpsdfgh".charAt(Number(d)))}u`);
    const items = Array.from({ length: 3_000 }, (_, i) => ({ prompt: norm(Array.from({ length: 60 }, (_, j) => vocab[(i * 31 + j * j * 7 + i * j) % 400]).join(" ")), item: i }));
    const started = performance.now();
    groupPrompts(items);
    expect(performance.now() - started).toBeLessThan(5_000);
  });
});
