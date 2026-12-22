import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Nối dây agent soạn Mục nháp "Có gì mới" (123, D-6; epic release-notes GATE 1 điểm 3). Chỉ khoá vài chuỗi chủ chốt trong file văn bản:
 * agent chạy model haiku và không có tool đọc diff, `/feature` có bước 6b sau Review và trước Bước 7 (GATE 4), template PR có mục
 * "Có gì mới". Không kiểm câu chữ hay chất lượng nháp: owner duyệt trong PR; định dạng nháp do `whats-new-files.test.ts` kiểm.
 * Đỏ → mỗi dòng nêu `<file tương đối gốc repo>: <điều thiếu>`.
 */
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const AGENT = ".claude/agents/whats-new-writer.md";
const SKILL = ".claude/skills/feature/SKILL.md";
const PR_TEMPLATE = ".github/pull_request_template.md";

const read = (rel: string): string => {
  const abs = path.join(REPO, rel);
  return existsSync(abs) ? readFileSync(abs, "utf8").replace(/\r\n/g, "\n") : "";
};

/** Frontmatter giữa hai dòng `---` đầu file, mỗi khoá một dòng `key: value` (repo không có thư viện YAML). */
function frontmatter(md: string): Map<string, string> {
  const out = new Map<string, string>();
  const block = /^---\n([\s\S]*?)\n---\n/.exec(md)?.[1] ?? "";
  for (const line of block.split("\n")) {
    const kv = /^([a-z][\w-]*):\s*(.*)$/.exec(line);
    if (kv) out.set(kv[1] ?? "", (kv[2] ?? "").trim());
  }
  return out;
}

const lineIndex = (md: string, prefix: string): number => md.split("\n").findIndex((l) => l.startsWith(prefix));

/** Từ dòng tiêu đề bắt đầu bằng `prefix` tới trước tiêu đề `## ` kế tiếp; không có → "". */
function section(md: string, prefix: string): string {
  const lines = md.split("\n");
  const start = lines.findIndex((l) => l.startsWith(prefix));
  if (start < 0) return "";
  const end = lines.findIndex((l, i) => i > start && l.startsWith("## "));
  return lines.slice(start, end < 0 ? lines.length : end).join("\n");
}

describe("agent whats-new-writer (123, AC-1, AC-2)", () => {
  const md = read(AGENT);
  const fm = frontmatter(md);
  const tools = (fm.get("tools") ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter((t) => t !== "");

  it("tồn tại, name whats-new-writer, model haiku, có description", () => {
    const problems: string[] = [];
    if (md === "") problems.push(`${AGENT}: không có file`);
    if (fm.get("name") !== "whats-new-writer") problems.push(`${AGENT}: name phải là "whats-new-writer"`);
    if (fm.get("model") !== "haiku") problems.push(`${AGENT}: model phải là "haiku"`);
    if ((fm.get("description") ?? "") === "") problems.push(`${AGENT}: thiếu description`);
    expect(problems).toEqual([]);
  });

  it("tools chỉ trong Read, Glob, Write, Edit (có Read và Write); không Bash, Grep, web, MCP", () => {
    const allowed = ["Read", "Glob", "Write", "Edit"];
    const problems: string[] = [];
    for (const need of ["Read", "Write"]) if (!tools.includes(need)) problems.push(`${AGENT}: tools thiếu ${need}`);
    for (const t of tools) {
      if (["Bash", "Grep", "WebSearch", "WebFetch"].includes(t) || t.startsWith("mcp__")) problems.push(`${AGENT}: tools có ${t}`);
      else if (!allowed.includes(t)) problems.push(`${AGENT}: tools có ${t} (ngoài Read, Glob, Write, Edit)`);
    }
    expect(problems).toEqual([]);
  });

  it("trỏ tới nguồn định dạng, danh sách từ cấm và tên file nháp", () => {
    const needles = ["docs/architecture/adr/0059-whats-new-format.md", "apps/app/src/contexts/whats-new/domain/forbidden-terms.ts", "whats-new.json"];
    expect(needles.filter((n) => !md.includes(n)).map((n) => `${AGENT}: thiếu "${n}"`)).toEqual([]);
  });
});

describe("/feature có bước 6b Có gì mới (123, AC-6..AC-9)", () => {
  const md = read(SKILL);
  const step6b = section(md, "## Bước 6b");

  it("bảng bước có dòng 6b với whats-new-writer và haiku", () => {
    const row = md.split("\n").find((l) => l.startsWith("| 6b"));
    const ok = row !== undefined && row.includes("whats-new-writer") && row.includes("haiku");
    expect(ok ? [] : [`${SKILL}: bảng bước thiếu dòng "| 6b …" có "whats-new-writer" và "haiku"`]).toEqual([]);
  });

  it("tiêu đề ## Bước 6b nằm sau ## Bước 6 và trước ## Bước 7", () => {
    const i6 = lineIndex(md, "## Bước 6 ");
    const i6b = lineIndex(md, "## Bước 6b");
    const i7 = lineIndex(md, "## Bước 7");
    const ok = i6 >= 0 && i6b > i6 && i7 > i6b;
    expect(ok ? [] : [`${SKILL}: cần thứ tự "## Bước 6 " → "## Bước 6b" → "## Bước 7" (dòng ${i6}, ${i6b}, ${i7})`]).toEqual([]);
  });

  it("mục Bước 6b gọi agent, kiểm nháp, commit, có dự phòng và đường soạn nháp bù", () => {
    const needles = [
      "whats-new-writer",
      "pnpm test scripts/whats-new/whats-new-files.test.ts",
      "docs(NNN): whats-new draft",
      "general-purpose",
      ".claude/agents/whats-new-writer.md",
      "nháp bù",
    ];
    expect(needles.filter((n) => !step6b.includes(n)).map((n) => `${SKILL}: mục Bước 6b thiếu "${n}"`)).toEqual([]);
  });

  it("không thêm cổng: mục Bước 6b chỉ nhắc GATE 4, danh sách cổng giữ GATE 1–4", () => {
    const problems: string[] = [];
    if (step6b.replaceAll("GATE 4", "").includes("GATE")) problems.push(`${SKILL}: mục Bước 6b nhắc cổng khác ngoài "GATE 4"`);
    const gates = [...new Set(md.match(/GATE \d+/g) ?? [])].sort();
    if (gates.join(",") !== "GATE 1,GATE 2,GATE 3,GATE 4") problems.push(`${SKILL}: danh sách cổng phải là GATE 1–4, đang có ${gates.join(", ")}`);
    expect(problems).toEqual([]);
  });
});

describe("template PR có mục Có gì mới (123, AC-10)", () => {
  const md = read(PR_TEMPLATE);

  it("## Có gì mới nằm sau ## Acceptance criteria → test và trước ## Verify; Bước 7 của /feature nhắc mục này", () => {
    const problems: string[] = [];
    const iAc = lineIndex(md, "## Acceptance criteria → test");
    const iNew = md.split("\n").indexOf("## Có gì mới");
    const iVerify = lineIndex(md, "## Verify");
    if (!(iAc >= 0 && iNew > iAc && iVerify > iNew)) problems.push(`${PR_TEMPLATE}: cần "## Có gì mới" giữa "## Acceptance criteria → test" và "## Verify"`);
    if (!section(read(SKILL), "## Bước 7").includes("Có gì mới")) problems.push(`${SKILL}: mục Bước 7 không nhắc mục "Có gì mới" của PR`);
    expect(problems).toEqual([]);
  });
});
