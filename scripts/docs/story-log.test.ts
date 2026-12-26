import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { STORY_LOG_EXEMPT, storyLogProblems } from "./story-log.ts";

const REPO = resolve(fileURLToPath(import.meta.url), "../../..");
const FEATURES = join(REPO, "docs/features");

interface Spec {
  readonly head?: string;
  readonly perf?: string;
  readonly log?: readonly string[];
}
const REVIEW = "| 6 Review | 2026-12-27 | Độc lập: agent `reviewer`, không must-fix |";
const SCREEN = "| 5c Soát màn thật | 2026-12-27 | Designer soát: ĐẠT |";
const spec = ({ head = "- Trạng thái: done\n- Cần UI: có", perf = "Không ảnh hưởng: chỉ đổi chữ", log = [SCREEN, REVIEW] }: Spec = {}) =>
  `# 200 — X\n\n${head}\n\n## Hiệu năng\n${perf}\n\n## Workflow log\n| Bước | Thời điểm | Kết quả |\n|---|---|---|\n${log.join("\n")}\n`;

describe("storyLogProblems", () => {
  it("đủ thì qua; story chưa đóng thì không kiểm", () => {
    expect(storyLogProblems(spec())).toEqual([]);
    expect(storyLogProblems(spec({ head: "- Trạng thái: in-progress", perf: "", log: [] }))).toEqual([]);
  });

  it("chưa review độc lập, ghi tự do hoặc bỏ trống sau nhãn thì đỏ", () => {
    for (const result of ["chưa review độc lập", "Orchestrator tự đọc lại diff", "Độc lập:", "Bỏ review: diff nhỏ"]) {
      expect(storyLogProblems(spec({ log: [SCREEN, `| 6 Review | 2026-12-27 | ${result} |`] }))).toHaveLength(1);
    }
    expect(storyLogProblems(spec({ log: [SCREEN] }))).toHaveLength(1);
  });

  it("dòng review sau cùng thắng; user cho bỏ qua thì qua", () => {
    const first = "| 6 Review | 2026-12-27 | chưa review độc lập |";
    expect(storyLogProblems(spec({ log: [SCREEN, first, REVIEW] }))).toEqual([]);
    expect(storyLogProblems(spec({ log: [SCREEN, REVIEW, first] }))).toHaveLength(1);
    expect(storyLogProblems(spec({ log: [SCREEN, "| 6 Review | 2026-12-27 | User cho bỏ qua: story chỉ đổi tài liệu |"] }))).toEqual([]);
  });

  it("có UI thì cần dòng 5c, không UI thì không", () => {
    expect(storyLogProblems(spec({ log: [REVIEW] }))[0]).toContain("5c");
    expect(storyLogProblems(spec({ head: "- Trạng thái: done\n- Cần UI: không", log: [REVIEW] }))).toEqual([]);
  });

  it("dòng đầu in đậm vẫn được kiểm; Cần UI không đọc được thì đỏ", () => {
    const bold = "- Trạng thái: **done**\n- Cần UI: **có** (đổi menu)";
    expect(storyLogProblems(spec({ head: bold }))).toEqual([]);
    expect(storyLogProblems(spec({ head: bold, log: [REVIEW] }))[0]).toContain("5c");
    expect(storyLogProblems(spec({ head: "- Trạng thái: done\n- Cần UI: **không**", log: [REVIEW] }))).toEqual([]);
    expect(storyLogProblems(spec({ head: "- Trạng thái: done" }))[0]).toContain("Cần UI");
  });

  it("dòng sửa hay verify sau review không che dòng review; mã lát đứng trước vẫn nhận", () => {
    const after = ["| Sửa theo review | 2026-12-27 | sửa 2 chỗ |", "| 5 Verify (sau review) | 2026-12-27 | xanh |"];
    expect(storyLogProblems(spec({ log: [SCREEN, REVIEW, ...after] }))).toEqual([]);
    expect(storyLogProblems(spec({ log: [SCREEN, ...after] }))).toHaveLength(1);
    expect(storyLogProblems(spec({ log: [SCREEN.replace("5c", "200b-5c"), REVIEW.replace("6 Review", "200b-6 Review")] }))).toEqual([]);
  });

  it("mục Hiệu năng trống, còn nguyên mẫu, hoặc sót một dòng thì đỏ; trả lời bằng dòng con thì qua", () => {
    const template = readFileSync(join(FEATURES, "_template.md"), "utf8").split("## Hiệu năng\n")[1]?.split("\n## ")[0] ?? "";
    expect(template).not.toBe("");
    for (const perf of ["", template, "- Cỡ dữ liệu: 200 hàng\n- Gọi AI:"]) expect(storyLogProblems(spec({ perf }))).toHaveLength(1);
    expect(storyLogProblems(spec({ perf: "- Gọi AI:\n  - 1 lần, 4k token" }))).toEqual([]);
  });

  it("bugfix được bỏ review có lý do, không cần 5c và mục Hiệu năng", () => {
    const head = "- Trạng thái: done\n- Cần UI: không\n- Loại: bugfix";
    expect(storyLogProblems(spec({ head, perf: "", log: ["| 4 Verify + review | 2026-12-27 | Bỏ review: diff 6 dòng CSS |"] }))).toEqual([]);
    expect(storyLogProblems(spec({ head, perf: "", log: [] }))).toHaveLength(1);
  });
});

it("mọi story đã đóng (ngoài tập miễn) ghi đủ review, soát màn, hiệu năng", () => {
  const problems = readdirSync(FEATURES).flatMap((dir) => {
    const id = /^\d{3}[a-z]?/.exec(dir)?.[0];
    const file = join(FEATURES, dir, "spec.md");
    if (id === undefined || STORY_LOG_EXEMPT.has(id) || !existsSync(file)) return [];
    return storyLogProblems(readFileSync(file, "utf8")).map((p) => `docs/features/${dir}/spec.md: ${p}`);
  });
  expect(problems).toEqual([]);
});

it("tập miễn đóng băng: đúng 136 story, không nới thêm", () => {
  expect(STORY_LOG_EXEMPT.size).toBe(136);
});
