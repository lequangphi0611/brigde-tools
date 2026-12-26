import { describe, expect, it } from "vitest";
import type { FrictionPattern, MaskedText } from "../../shared/signals/friction-signal.ts";
import { projectCode } from "../../shared/signals/friction-signal.ts";
import type { ExtractedSource } from "../../contexts/session-reading/application/extract-signals.ts";
import { pickSamples, renderSamples } from "./sample-file.ts";

const base = { project: projectCode("a"), session: "s", at: "2026-12-20T00:00:00.000Z" };
const shell = (i: number, sessions: number, countable = true): FrictionPattern => ({ kind: "shell_error", id: `e${i}`, error: "env_missing", detail: null, subject: `VAR_${i}`, shell: "bash", command: null, countable, sessions, signals: [{ ...base, command: "node", exitCode: 1 }] });
const prompt = (i: number, sessions: number, excerpt: string | null = `câu ${i}`, viaSdk = false): FrictionPattern => ({ kind: "repeated_prompt", id: `p${i}`, viaSdk, sessions, signals: [{ ...base, excerpt: excerpt as MaskedText }] });
const many = (n: number, of: (i: number) => FrictionPattern): FrictionPattern[] => Array.from({ length: n }, (_, i) => of(i));
const render = (patterns: FrictionPattern[], status = "ok") =>
  renderSamples({ report: { version: 1, rulesVersion: 1, owner: "admin", shellCommands: [], patterns }, counts: { skipped: [{ reason: "probe", command: "ls", count: 4 }] }, toolUseIds: new Map(), source: { status, sessions: 7, from: "2026-12-01", to: "2026-12-20" } } as unknown as ExtractedSource, "windows", 30);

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

  it("không có mẫu nào thì nói vậy", () => {
    expect(render([]).text).toContain("Không tìm thấy mẫu nào.");
  });
});
