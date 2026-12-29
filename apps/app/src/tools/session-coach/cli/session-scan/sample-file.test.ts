import { describe, expect, it } from "vitest";
import type { FrictionPattern, MaskedText } from "../../shared/signals/friction-signal.ts";
import { projectCode } from "../../shared/signals/friction-signal.ts";
import type { ExtractedSource } from "../../contexts/session-reading/application/extract-signals.ts";
import { MAX_REFUSED, pickRefused, pickSamples, renderSamples } from "./sample-file.ts";

const base = { project: projectCode("a"), session: "s", at: "2026-12-20T00:00:00.000Z" };
const shell = (i: number, sessions: number, countable = true): FrictionPattern => ({ kind: "shell_error", id: `e${i}`, error: "env_missing", detail: null, subject: `VAR_${i}`, shell: "bash", command: null, countable, sessions, signals: [{ ...base, command: "node", exitCode: 1 }] });
const prompt = (i: number, sessions: number, excerpt: string | null = `câu ${i}`, viaSdk = false): FrictionPattern => ({ kind: "repeated_prompt", id: `p${i}`, viaSdk, sessions, signals: [{ ...base, excerpt: excerpt as MaskedText }] });
const many = (n: number, of: (i: number) => FrictionPattern): FrictionPattern[] => Array.from({ length: n }, (_, i) => of(i));
const refused = (i: number, by: "hook" | "permission" | "invalid_input", sessions = 3): FrictionPattern => ({ kind: "refused_call", id: `r${i}`, by, detail: by === "invalid_input" ? "missing" : null, shell: "bash", command: null, countable: true, sessions, signals: [{ ...base, command: "git push" }] });
const render = (patterns: FrictionPattern[], status = "ok", more: object = {}) =>
  renderSamples({ report: { version: 2, rulesVersion: 2, owner: "admin", shellCommands: [], patterns }, counts: { skipped: [{ reason: "probe", command: "ls", count: 4 }], hooks: { rules: 0, unsorted: 5, unclear: 0 } }, toolUseIds: new Map(), refusalTexts: new Map([["r1", ["Không push thẳng"]]]), unknown: [], source: { status, sessions: 7, from: "2026-12-01", to: "2026-12-20" }, ...more } as unknown as ExtractedSource, "windows", 30);

describe("file mẫu (201 AC-10)", () => {
  it("tối đa 20, chia đều, thiếu bên nào lấy bên kia", () => {
    const kinds = (s: number, p: number): string => pickSamples([...many(s, (i) => shell(i, 3)), ...many(p, (i) => prompt(i, 3))]).map((x) => x.id[0]).join("");
    expect(kinds(30, 30)).toBe("e".repeat(10) + "p".repeat(10));
    expect(kinds(4, 30)).toBe("e".repeat(4) + "p".repeat(16));
    expect(kinds(30, 2)).toBe("e".repeat(18) + "p".repeat(2));
    expect(kinds(3, 2)).toBe("eeepp");
  });

  it("không lấy nhóm chưa phân loại, prompt qua SDK, prompt chỉ ở một session", () => {
    expect(pickSamples([shell(1, 9, false), prompt(1, 9, "x", true), prompt(2, 1), shell(2, 1)]).map((p) => p.id)).toEqual(["e2"]);
  });

  it("mẫu dưới 3 session ghi rõ là chưa đủ lặp; trích đoạn bị giữ lại thì nói vì sao", () => {
    const { text, count } = render([shell(1, 3), shell(2, 2), prompt(1, 3, null)]);
    expect(count).toBe(3);
    expect(text.split("### ").filter((s) => s.includes("- **Chưa đủ lặp**"))).toHaveLength(1);
    expect(text).toContain("đã giữ lại vì có thể chứa bí mật");
    expect(text).toContain("- `ls`: 4 lần (dò file)");
  });

  it("lần gần nhất: tối đa 3, mỗi session một lần", () => {
    const at = (session: string) => ({ ...base, session, command: "node", exitCode: 1 });
    const p: FrictionPattern = { ...shell(1, 4), signals: ["a", "a", "b", "c", "d", "a"].map(at) } as FrictionPattern;
    expect(render([p]).text.match(/session `\w`/g)).toEqual(["session `a`", "session `b`", "session `c`"]);
  });

  it("chữ trong trích đoạn không thành định dạng Markdown", () => {
    expect(render([prompt(1, 3, "a ` <script> ` b")]).text).toContain("- Nội dung: `a ' <script> ' b`");
  });

  it("đọc không trọn thì nói ở đầu file; nhóm chưa gọi được tên có id session để mở lại", () => {
    expect(render([shell(1, 3)]).text).not.toContain("không trọn");
    const { text } = render([shell(1, 3, false)], "deadline");
    expect(text).toContain("Đọc được 7 session, từ 2026-12-01 đến 2026-12-20. **Lần đọc này không trọn (deadline)**");
    expect(text).toMatch(/3 session; gần nhất: 2026-12-20 00:00 UTC, session `s`/);
  });

  it("AC-13 lệnh bị từ chối ở mục riêng, tối đa 10, không chiếm chỗ 20 mẫu", () => {
    expect(pickSamples([refused(1, "hook"), shell(1, 3)]).map((p) => p.id)).toEqual(["e1"]);
    expect(pickRefused(many(30, (i) => refused(i, "hook")))).toHaveLength(MAX_REFUSED);
    const { text, count } = render([shell(1, 3), refused(1, "hook"), refused(2, "hook"), refused(3, "invalid_input", 1)]);
    expect(count).toBe(1);
    expect(text).toContain("### T1. Hook chặn lệnh\n\n- Câu của hook: `Không push thẳng`\n- Lệnh: `git push` (Bash)");
    expect(text).toContain("### T2. Hook chặn lệnh\n\n- Câu của hook: đã giữ lại vì có thể chứa bí mật");
    expect(text).toMatch(/### T3\. Claude gọi tool sai tham số\n\n- \*\*Chưa đủ lặp\*\*.*\n- Chi tiết: thiếu tham số/);
    expect(text).not.toContain("## Kết quả từ hook, chưa biết là gì");
  });

  it("AC-14 câu lỗi chưa hiểu, và kết quả từ hook chưa phân loại kèm cách khai", () => {
    const row = { count: 4, sessions: 2, commands: [{ code: "multi", count: 4 }], exitCodes: [{ code: "1", count: 4 }], latest: base };
    const { text } = render([], "ok", { unknown: [{ ...row, from: "exit_code", text: "widget trục trặc" }, { ...row, from: "exit_code", text: "silent" }, { ...row, from: "hook", text: "[đã chạy hộ] make x: đạt", exitCodes: [] }] });
    expect(text).toContain("- 4 lần, 2 session: `widget trục trặc`. Lệnh `multi` 4 lần; mã thoát `1` 4 lần; gần nhất: 2026-12-20 00:00 UTC, session `s`");
    expect(text).toContain("*lệnh không in gì*");
    expect(text).toMatch(/## Kết quả từ hook, chưa biết là gì\n\n5 kết quả do hook trả về.*hook-runs\.json/);
    expect(text.split("[đã chạy hộ]")).toHaveLength(2);
  });

  it("không có mẫu nào thì nói vậy", () => {
    expect(render([]).text).toContain("Không tìm thấy mẫu nào.");
  });
});
