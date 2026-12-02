import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Kiểm tự động quy ước của `apps/app/web/CLAUDE.md` (ADR-0017): chiều import `app → tools → shared`, tool không import nhau,
 * feature chỉ lộ ra qua `index.ts`, web không import server, không `dangerouslySetInnerHTML`, CSS không viết mã màu thẳng.
 */
const SRC = path.dirname(fileURLToPath(import.meta.url));

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const files = walk(SRC);
const codeFiles = files.filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith(".d.ts"));
const rel = (abs: string): string => path.relative(SRC, abs).split(path.sep).join("/");

/** Các import tương đối của một file, đã giải thành đường dẫn so với `src/`. */
function relativeImports(file: string): string[] {
  const text = readFileSync(file, "utf8");
  const specs = [...text.matchAll(/(?:import|export)\s[^'"]*?from\s+["']([^"']+)["']|import\s+["']([^"']+)["']/g)].map((m) => m[1] ?? m[2] ?? "");
  return specs.filter((s) => s.startsWith(".")).map((s) => path.relative(SRC, path.resolve(path.dirname(file), s)).split(path.sep).join("/"));
}

const layerOf = (p: string): string => p.split("/")[0] ?? "";
const toolOf = (p: string): string | undefined => (p.startsWith("tools/") ? p.split("/")[1] : undefined);
const featureOf = (p: string): string | undefined => {
  const m = /^tools\/[^/]+\/features\/([^/]+)\//.exec(p);
  return m ? `${p.split("/")[1]}/${m[1]}` : undefined;
};

const violations = (check: (from: string, to: string) => string | null): string[] =>
  codeFiles.flatMap((f) => relativeImports(f).map((to) => check(rel(f), to)).filter((v): v is string => v !== null));

describe("chiều import (ADR-0017)", () => {
  it("web không import ra ngoài web/src (server, package khác)", () => {
    expect(violations((from, to) => (to.startsWith("..") ? `${from} → ${to}` : null))).toEqual([]);
  });

  it("shared/ không import app/ hay tools/", () => {
    expect(violations((from, to) => (layerOf(from) === "shared" && ["app", "tools"].includes(layerOf(to)) ? `${from} → ${to}` : null))).toEqual([]);
  });

  it("tools/ không import app/, và tool không import tool khác", () => {
    expect(
      violations((from, to) => {
        if (layerOf(from) !== "tools") return null;
        if (layerOf(to) === "app") return `${from} → ${to}`;
        const a = toolOf(from);
        const b = toolOf(to);
        return b !== undefined && a !== b ? `${from} → ${to}` : null;
      }),
    ).toEqual([]);
  });

  it("ngoài feature chỉ import feature qua index.ts", () => {
    expect(
      violations((from, to) => {
        const target = featureOf(to);
        if (target === undefined || featureOf(from) === target) return null;
        return /\/features\/[^/]+\/index(\.ts)?$/.test(to) ? null : `${from} → ${to}`;
      }),
    ).toEqual([]);
  });
});

describe("bảo mật và style", () => {
  it("không dùng dangerouslySetInnerHTML (ADR-0014)", () => {
    // Bắt cách dùng (thuộc tính JSX / khoá object), không bắt chữ trong comment.
    const bad = codeFiles.filter((f) => !f.endsWith("architecture.test.ts") && /dangerouslySetInnerHTML\s*[=:]/.test(readFileSync(f, "utf8"))).map(rel);
    expect(bad).toEqual([]);
  });

  it("CSS module chỉ dùng token: không mã màu hex/rgb/hsl", () => {
    const bad = files
      .filter((f) => f.endsWith(".module.css"))
      .flatMap((f) => (readFileSync(f, "utf8").match(/#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla)\(/g) ?? []).map((m) => `${rel(f)}: ${m}`));
    expect(bad).toEqual([]);
  });

  it("component dùng CSS Modules: không import file .css thường ngoài main.tsx", () => {
    const bad = codeFiles
      .filter((f) => rel(f) !== "main.tsx")
      .flatMap((f) => relativeImports(f).filter((to) => to.endsWith(".css") && !to.endsWith(".module.css")).map((to) => `${rel(f)} → ${to}`));
    expect(bad).toEqual([]);
  });
});
