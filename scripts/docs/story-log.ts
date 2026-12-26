/**
 * Story đóng (`Trạng thái: done`) phải ghi trong Workflow log ai đã review và đã soát màn thật, và phải có mục "Hiệu năng" (ADR-0074).
 * Chỉ kiểm được là có ghi đúng dạng, không chứng minh được việc đó đã diễn ra.
 */

/** Story đã đóng trước khi bật kiểm (2026-12-26). Tập đóng băng: không thêm số mới vào đây. */
export const STORY_LOG_EXEMPT: ReadonlySet<string> = new Set(
  (
    "001 002 003 003b 004 005a 005b 005c 006 006b 006c 007 007a 008 009 010 011 013a 013b 020a 020b 022 023 024 026 027 028a 028b " +
    "029 030 031 032 033 048 049 051 052 053 054a 054b 057 058 059 060 061 062 063 064 066 067 068 069 070 071 072 073 082 083 084 " +
    "087 088 089 090 091 092 093 093b 094 095 096 097 098 099 100 101 102 103 104 105 106 107 108 109 110 111 112 113 114 115 116 " +
    "117 118 119 120a 120b 121 122 123 124 125 126 127 128 129 130 131 134 135 135a 143 144 145 146 147 150a 151a 154 155 156 157 " +
    "158 159 161 162 170 171 172 173 174 175 176 177 178 190 191 192"
  ).split(" "),
);

export const REVIEW_RESULTS = ["Độc lập:", "User cho bỏ qua:"] as const;
/** `/bugfix` cho bỏ review khi diff nhỏ, không đụng vùng bắt buộc. */
export const BUGFIX_REVIEW_RESULTS = [...REVIEW_RESULTS, "Bỏ review:"] as const;
export const SCREEN_RESULTS = ["Designer soát:", "Tự soát:", "Bỏ qua:"] as const;

function section(md: string, title: string): string[] {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const start = lines.findIndex((l) => l.trim() === `## ${title}`);
  if (start < 0) return [];
  const end = lines.findIndex((l, i) => i > start && l.startsWith("## "));
  return lines.slice(start + 1, end < 0 ? lines.length : end);
}

/** Giá trị dòng đầu spec, chấp nhận in đậm: `- Cần UI: **có** (…)`. */
const header = (spec: string, name: string): string => new RegExp(`^- ${name}:[\\s*]*(.*)$`, "m").exec(spec)?.[1] ?? "";

/** Tên bước, có thể kèm mã lát (`175f-6 Review`). "Sửa theo review", "5 Verify (sau review)" không phải bước review. */
const REVIEW_STEP = /^(?:\w+-)?(?:6 Review|4 Verify \+ review)/i;
const SCREEN_STEP = /^(?:\w+-)?5c\b/i;

/** Cột "Kết quả" của dòng log cuối cùng có tên bước khớp `step`; làm lại thì dòng sau thắng. */
function lastResult(log: readonly string[], step: RegExp): string | null {
  const rows = log.filter((l) => l.startsWith("|")).map((l) => l.split("|").slice(1, -1).map((c) => c.trim()));
  const row = rows.filter((r) => step.test(r[0] ?? "")).at(-1);
  return row ? row.slice(2).join("|") : null;
}

const startsWithOne = (result: string | null, prefixes: readonly string[]): boolean =>
  result !== null && prefixes.some((p) => result.startsWith(p) && result.slice(p.length).trim() !== "");

function performanceProblem(spec: string): string | null {
  const lines = section(spec, "Hiệu năng");
  const text = lines.filter((l) => l.trim() !== "" && !l.startsWith("Không ảnh hưởng thì ghi một dòng"));
  if (text.length === 0) return 'thiếu mục "## Hiệu năng" hoặc mục còn trống';
  // Gạch đầu dòng của mẫu còn bỏ trống: kết thúc bằng ":" mà không có dòng con thụt vào.
  const blank = text.find((l, i) => /^- .*:\s*$/.test(l) && !/^\s+\S/.test(text[i + 1] ?? ""));
  return blank ? `mục "Hiệu năng" chưa trả lời "${blank.slice(2).trim()}"` : null;
}

/** Các điều thiếu của một spec; story chưa đóng thì không kiểm. */
export function storyLogProblems(spec: string): string[] {
  if (!header(spec, "Trạng thái").startsWith("done")) return [];
  const bugfix = header(spec, "Loại").startsWith("bugfix");
  const log = section(spec, "Workflow log");
  const problems: string[] = [];
  const review = bugfix ? BUGFIX_REVIEW_RESULTS : REVIEW_RESULTS;
  if (!startsWithOne(lastResult(log, REVIEW_STEP), review)) {
    problems.push(`Workflow log: dòng "${bugfix ? "4 Verify + review" : "6 Review"}" cuối phải bắt đầu bằng ${review.map((p) => `"${p} …"`).join(" hoặc ")}`);
  }
  if (bugfix) return problems;
  const ui = header(spec, "Cần UI");
  if (!/^(?:có|không)/.test(ui)) problems.push('dòng "- Cần UI:" phải là "có" hoặc "không"');
  if (ui.startsWith("có") && !startsWithOne(lastResult(log, SCREEN_STEP), SCREEN_RESULTS)) {
    problems.push(`Workflow log: dòng "5c Soát màn thật" cuối phải bắt đầu bằng ${SCREEN_RESULTS.map((p) => `"${p} …"`).join(" hoặc ")}`);
  }
  const performance = performanceProblem(spec);
  if (performance) problems.push(performance);
  return problems;
}
