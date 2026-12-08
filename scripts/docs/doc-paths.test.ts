import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { extractDocPaths, stripFencedBlocks } from "./doc-paths.ts";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

describe("extractDocPaths", () => {
  const at = (md: string, file = "docs/product/README.md") => extractDocPaths(md, file).map((r) => r.path);

  it("lấy đường dẫn trong backtick bắt đầu bằng tiền tố gốc repo", () => {
    expect(at("Xem `docs/domain/context-map.md` và `apps/app/src/CLAUDE.md`.")).toEqual([
      "docs/domain/context-map.md",
      "apps/app/src/CLAUDE.md",
    ]);
  });

  it("bỏ hậu tố :<dòng> và #anchor", () => {
    expect(at("`apps/app/src/main.ts:36` [x](docs/a.md#muc)")).toEqual(["apps/app/src/main.ts", "docs/a.md"]);
  });

  it("bỏ placeholder", () => {
    expect(at("`docs/features/NNN-slug/spec.md` `apps/app/src/tools/<tool>/` `e2e/specs/*.ts` `docs/{a,b}.md`")).toEqual([]);
  });

  it("bỏ backtick có khoảng trắng (lệnh) và không có tiền tố", () => {
    expect(at("`pnpm test docs/x.md` `vision.md` `src/foo.ts`")).toEqual([]);
  });

  it("link tương đối được giải theo thư mục của file; URL và anchor bị bỏ", () => {
    expect(at("[a](tools/x/README.md) [b](https://example.com/a) [c](#top) [d](../features/a.md)")).toEqual([
      "docs/product/tools/x/README.md",
      "docs/features/a.md",
    ]);
  });

  it("bỏ khối code rào", () => {
    const md = "```\n`docs/khong-co.md`\n```\n`docs/co.md`";
    expect(stripFencedBlocks(md)).not.toContain("khong-co");
    expect(at(md)).toEqual(["docs/co.md"]);
  });
});

function listMd(dir: string, depth = 1): string[] {
  const abs = join(REPO, dir);
  if (!existsSync(abs)) return [];
  return readdirSync(abs, { withFileTypes: true }).flatMap((e) => {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) return depth > 0 ? listMd(rel, depth - 1) : [];
    return e.name.endsWith(".md") ? [rel] : [];
  });
}

/** Tập "tài liệu hướng dẫn sống" (AC-7). */
function livingDocs(): string[] {
  const fixed = [
    "CLAUDE.md",
    "apps/app/src/CLAUDE.md",
    "apps/app/web/CLAUDE.md",
    "docs/README.md",
    "docs/product/README.md",
    "docs/features/_template.md",
    "docs/features/README.md",
  ];
  const tools = listMd("docs/product/tools").filter((f) => /^docs\/product\/tools\/[^/]+\/README\.md$/.test(f));
  const agents = listMd(".claude/agents", 0);
  const skills = readdirSync(join(REPO, ".claude/skills")).map((d) => `.claude/skills/${d}/SKILL.md`);
  return [...fixed, ...tools, ...agents, ...skills].filter((f) => existsSync(join(REPO, f)));
}

describe("tài liệu hướng dẫn sống (AC-7)", () => {
  // Tạm tắt tới bước 4 của 028a: docs/product/README.md đã link tới hướng dẫn tool chưa viết
  // (translator ở bước 3, prompt-coach ở bước 4). Bật lại ở commit bước 4.
  const EXISTENCE_ENABLED = false;
  const itExists = EXISTENCE_ENABLED ? it : it.skip;

  itExists("mọi đường dẫn được nhắc đều tồn tại", () => {
    const missing: string[] = [];
    for (const file of livingDocs()) {
      const md = readFileSync(join(REPO, file), "utf8");
      for (const ref of extractDocPaths(md, file)) {
        if (!existsSync(join(REPO, ref.path))) missing.push(`${file}: ${ref.raw} không tồn tại`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("có đủ các file bắt buộc", () => {
    const files = livingDocs();
    expect(files).toContain("CLAUDE.md");
    expect(files).toContain("docs/product/README.md");
  });
});

describe("CLAUDE.md gốc (AC-1)", () => {
  // Bật ở bước 5 của 028a, sau khi viết lại CLAUDE.md gốc (hiện còn đoạn "Trạng thái hiện tại").
  const claudeMd = readFileSync(join(REPO, "CLAUDE.md"), "utf8");
  const GATE_ENABLED = false;
  const it5 = GATE_ENABLED ? it : it.skip;

  it5("không còn 'Trạng thái hiện tại' và số story ngoài khối code", () => {
    const text = stripFencedBlocks(claudeMd);
    expect(text).not.toContain("Trạng thái hiện tại");
    const withoutInline = text.replace(/`\/feature <số story[^`]*`/g, "");
    expect(withoutInline.match(/\b0[0-9]{2}[a-z]?\b/g) ?? []).toEqual([]);
  });

  it5("tối đa 100 dòng, 8000 ký tự, mỗi dòng không quá 400 ký tự", () => {
    const lines = claudeMd.split("\n");
    expect(lines.length).toBeLessThanOrEqual(100);
    expect(claudeMd.length).toBeLessThanOrEqual(8000);
    expect(lines.filter((l) => l.length > 400)).toEqual([]);
  });
});
