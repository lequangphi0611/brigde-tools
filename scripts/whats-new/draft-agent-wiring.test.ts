import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Nối dây agent soạn Mục nháp "Có gì mới" (123, D-6; epic release-notes GATE 1 điểm 3), agent + skill gom Đợt phát hành (124, D-6),
 * bước 4b của `/bugfix` và bước gom khi kết thúc `/campaign` (127, D-5). Chỉ khoá vài chuỗi chủ chốt trong file văn bản:
 * agent chạy model haiku và không có tool đọc diff, `/feature` có bước 6b sau Review và trước Bước 7 (GATE 4), template PR có mục
 * "Có gì mới". Không kiểm câu chữ hay chất lượng nháp: owner duyệt trong PR; định dạng nháp do `whats-new-files.test.ts` kiểm.
 * Đỏ → mỗi dòng nêu `<file tương đối gốc repo>: <điều thiếu>`.
 */
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const AGENT = ".claude/agents/whats-new-writer.md";
const SKILL = ".claude/skills/feature/SKILL.md";
const PR_TEMPLATE = ".github/pull_request_template.md";
const BATCH_AGENT = ".claude/agents/whats-new-batcher.md";
const BATCH_SKILL = ".claude/skills/whats-new/SKILL.md";
const BUGFIX_SKILL = ".claude/skills/bugfix/SKILL.md";
const CAMPAIGN_SKILL = ".claude/skills/campaign/SKILL.md";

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

describe("agent whats-new-batcher (124, AC-7)", () => {
  const md = read(BATCH_AGENT);
  const fm = frontmatter(md);
  const tools = (fm.get("tools") ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter((t) => t !== "");

  it("tồn tại, name whats-new-batcher, model haiku, có description", () => {
    const problems: string[] = [];
    if (md === "") problems.push(`${BATCH_AGENT}: không có file`);
    if (fm.get("name") !== "whats-new-batcher") problems.push(`${BATCH_AGENT}: name phải là "whats-new-batcher"`);
    if (fm.get("model") !== "haiku") problems.push(`${BATCH_AGENT}: model phải là "haiku"`);
    if ((fm.get("description") ?? "") === "") problems.push(`${BATCH_AGENT}: thiếu description`);
    expect(problems).toEqual([]);
  });

  it("tools chỉ trong Read, Write, Edit (có Read và Write); không Glob, Grep, Bash, web, MCP", () => {
    const allowed = ["Read", "Write", "Edit"];
    const problems: string[] = [];
    for (const need of ["Read", "Write"]) if (!tools.includes(need)) problems.push(`${BATCH_AGENT}: tools thiếu ${need}`);
    for (const t of tools) {
      if (["Glob", "Grep", "Bash", "WebSearch", "WebFetch"].includes(t) || t.startsWith("mcp__")) problems.push(`${BATCH_AGENT}: tools có ${t}`);
      else if (!allowed.includes(t)) problems.push(`${BATCH_AGENT}: tools có ${t} (ngoài Read, Write, Edit)`);
    }
    expect(problems).toEqual([]);
  });

  it("trỏ tới nguồn định dạng, danh sách từ cấm và thư mục đợt", () => {
    const needles = ["docs/architecture/adr/0059-whats-new-format.md", "apps/app/src/contexts/whats-new/domain/forbidden-terms.ts", "apps/app/whats-new"];
    expect(needles.filter((n) => !md.includes(n)).map((n) => `${BATCH_AGENT}: thiếu "${n}"`)).toEqual([]);
  });
});

describe("skill /whats-new gom (124, AC-11)", () => {
  const md = read(BATCH_SKILL);
  const fm = frontmatter(md);

  it("tồn tại, name whats-new", () => {
    const problems: string[] = [];
    if (md === "") problems.push(`${BATCH_SKILL}: không có file`);
    if (fm.get("name") !== "whats-new") problems.push(`${BATCH_SKILL}: name phải là "whats-new"`);
    expect(problems).toEqual([]);
  });

  it("nhắc agent gom, lệnh đầu vào, cờ phát hành / bỏ qua, commit đợt và dự phòng general-purpose", () => {
    const needles = ["whats-new-batcher", "pnpm -s whats-new-unreleased", "phát hành", "bỏ qua", "docs(whats-new): batch", "general-purpose"];
    expect(needles.filter((n) => !md.includes(n)).map((n) => `${BATCH_SKILL}: thiếu "${n}"`)).toEqual([]);
  });

  it("không thêm cổng: không chứa chữ GATE", () => {
    expect(md.includes("GATE") ? [`${BATCH_SKILL}: có chữ "GATE" (gom không là cổng duyệt)`] : []).toEqual([]);
  });
});

describe("skill /whats-new bước 5 lấy origin/main trước khi so (128, AC-13)", () => {
  it('bước 5 chạy "git fetch origin +main:refs/remotes/origin/main" trước lệnh git diff, không dùng --depth', () => {
    const step5 = read(BATCH_SKILL)
      .split("\n")
      .find((l) => l.startsWith("5. ")) ?? "";
    const fetch = "git fetch origin +main:refs/remotes/origin/main";
    const problems: string[] = [];
    if (step5 === "") problems.push(`${BATCH_SKILL}: không có bước 5`);
    else if (!step5.includes(fetch)) problems.push(`${BATCH_SKILL}: bước 5 thiếu "${fetch}"`);
    else if (step5.indexOf(fetch) > step5.indexOf("git diff")) problems.push(`${BATCH_SKILL}: bước 5 phải chạy "${fetch}" trước "git diff"`);
    if (step5.includes("--depth")) problems.push(`${BATCH_SKILL}: bước 5 có "--depth" (làm nông clone đầy đủ)`);
    expect(problems).toEqual([]);
  });
});

describe("package.json gốc có lệnh in đầu vào gom (124, AC-6)", () => {
  it('script "whats-new-unreleased" = "tsx scripts/whats-new/unreleased.ts"', () => {
    const pkg = JSON.parse(read("package.json") || "{}") as { scripts?: Record<string, string> };
    const cmd = pkg.scripts?.["whats-new-unreleased"];
    expect(cmd === "tsx scripts/whats-new/unreleased.ts" ? [] : [`package.json: script "whats-new-unreleased" phải là "tsx scripts/whats-new/unreleased.ts" (đang là ${String(cmd)})`]).toEqual([]);
  });
});

describe("agent whats-new-writer phân loại bugfix (127, AC-4)", () => {
  it("được đọc mục ## Lỗi và nhắc bước 4b của /bugfix", () => {
    const md = read(AGENT);
    const needles = ["## Lỗi", "/bugfix"];
    expect(needles.filter((n) => !md.includes(n)).map((n) => `${AGENT}: thiếu "${n}"`)).toEqual([]);
  });
});

describe("/bugfix có bước 4b Có gì mới và gom ngoài chiến dịch (127, AC-1..AC-3, AC-5, AC-6)", () => {
  const md = read(BUGFIX_SKILL);
  const step4b = section(md, "## Bước 4b");
  const step5 = section(md, "## Bước 5");

  it("bảng bước có dòng 4b với whats-new-writer và haiku", () => {
    const row = md.split("\n").find((l) => l.startsWith("| 4b"));
    const ok = row !== undefined && row.includes("whats-new-writer") && row.includes("haiku");
    expect(ok ? [] : [`${BUGFIX_SKILL}: bảng bước thiếu dòng "| 4b …" có "whats-new-writer" và "haiku"`]).toEqual([]);
  });

  it("tiêu đề ## Bước 4b nằm sau ## Bước 4 và trước ## Bước 5", () => {
    const i4 = lineIndex(md, "## Bước 4 ");
    const i4b = lineIndex(md, "## Bước 4b");
    const i5 = lineIndex(md, "## Bước 5");
    const ok = i4 >= 0 && i4b > i4 && i5 > i4b;
    expect(ok ? [] : [`${BUGFIX_SKILL}: cần thứ tự "## Bước 4 " → "## Bước 4b" → "## Bước 5" (dòng ${i4}, ${i4b}, ${i5})`]).toEqual([]);
  });

  it("mục Bước 4b gọi agent, kiểm nháp, commit, có dự phòng và nhánh không có note", () => {
    const needles = [
      "whats-new-writer",
      "pnpm test scripts/whats-new/whats-new-files.test.ts",
      "docs(NNN): whats-new draft",
      "general-purpose",
      ".claude/agents/whats-new-writer.md",
      "không có note",
    ];
    expect(needles.filter((n) => !step4b.includes(n)).map((n) => `${BUGFIX_SKILL}: mục Bước 4b thiếu "${n}"`)).toEqual([]);
  });

  it("mục Bước 5 đưa câu nháp vào PR, gom bằng /whats-new gom với cờ phát hành / bỏ qua", () => {
    const needles = ["Có gì mới", "/whats-new gom", "phát hành", "bỏ qua"];
    expect(needles.filter((n) => !step5.includes(n)).map((n) => `${BUGFIX_SKILL}: mục Bước 5 thiếu "${n}"`)).toEqual([]);
  });

  it("không thêm cổng: mục Bước 4b không nhắc GATE, danh sách cổng giữ GATE A, B, C", () => {
    const problems: string[] = [];
    if (step4b.includes("GATE")) problems.push(`${BUGFIX_SKILL}: mục Bước 4b có chữ "GATE" (bước nháp không là cổng)`);
    const gates = [...new Set(md.match(/GATE [A-Z0-9]+/g) ?? [])].sort();
    if (gates.join(",") !== "GATE A,GATE B,GATE C") problems.push(`${BUGFIX_SKILL}: danh sách cổng phải là GATE A, B, C, đang có ${gates.join(", ")}`);
    expect(problems).toEqual([]);
  });
});

describe("/campaign kết thúc bằng bước gom Đợt phát hành (127, AC-7..AC-9)", () => {
  const md = read(CAMPAIGN_SKILL);
  const step4 = section(md, "## Bước 4 ");

  it("mục Bước 4 gọi /whats-new gom, nêu cờ (uỷ toàn bộ thì tự quyết), dòng cần user xác nhận và trường hợp rỗng", () => {
    const needles = ["/whats-new gom", "phát hành", "bỏ qua", "tự quyết", "Cần user xác nhận", "không có nháp chưa phát hành"];
    expect(needles.filter((n) => !step4.includes(n)).map((n) => `${CAMPAIGN_SKILL}: mục Bước 4 thiếu "${n}"`)).toEqual([]);
  });

  it("trong mục Bước 4, /whats-new gom đứng trước chore(campaign): end", () => {
    const iBatch = step4.indexOf("/whats-new gom");
    const iEnd = step4.indexOf("chore(campaign): end");
    const ok = iBatch >= 0 && iEnd > iBatch;
    expect(ok ? [] : [`${CAMPAIGN_SKILL}: mục Bước 4 cần "/whats-new gom" trước "chore(campaign): end" (vị trí ${iBatch}, ${iEnd})`]).toEqual([]);
  });

  it("không thêm cổng: mục Bước 4 không chứa chữ GATE", () => {
    expect(step4.includes("GATE") ? [`${CAMPAIGN_SKILL}: mục Bước 4 có chữ "GATE" (gom không là cổng duyệt)`] : []).toEqual([]);
  });
});
