import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/** `packages/core-translate` dùng chung với tool khác: không được import gì từ `apps/` (CLAUDE.md gốc, ADR-0028 L11). */
const SRC = path.dirname(fileURLToPath(import.meta.url));

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name === "node_modules") return [];
    const p = path.join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const files = walk(SRC).filter((f) => f.endsWith(".ts"));
const isTest = (f: string) => f.endsWith(".test.ts") || f.endsWith(".contract.ts");
const specifiers = (f: string) => ts.preProcessFile(readFileSync(f, "utf8"), true, true).importedFiles.map((i) => i.fileName);
const rel = (f: string) => path.relative(SRC, f).split(path.sep).join("/");

describe("core-translate không import apps (L11)", () => {
  it("không specifier nào trỏ vào apps/ hay @app/app", () => {
    expect(files.length).toBeGreaterThan(10);
    const bad = files.flatMap((f) =>
      ts
        .preProcessFile(readFileSync(f, "utf8"), true, true)
        .importedFiles.map((i) => i.fileName)
        .filter((s) => /(^|\/)apps\//.test(s) || s === "@app/app" || s.startsWith("@app/app/"))
        .map((s) => `${path.relative(SRC, f)} → ${s}`),
    );
    expect(bad).toEqual([]);
  });
});

describe("core-translate đi qua AI core (ADR-0039)", () => {
  it("import tới ai-core chỉ qua tên package; /testing chỉ trong file test", () => {
    const bad = files.flatMap((f) =>
      specifiers(f)
        .filter((s) => /ai-core/.test(s))
        .filter((s) => !(s === "@app/ai-core" || (s === "@app/ai-core/testing" && (isTest(f) || rel(f) === "testing.ts"))))
        .map((s) => `${rel(f)} → ${s}`),
    );
    expect(bad).toEqual([]);
  });

  it("không file nào import child_process", () => {
    const bad = files.filter((f) => specifiers(f).some((s) => s === "node:child_process" || s === "child_process")).map(rel);
    expect(bad).toEqual([]);
  });

  it("chỉ index.ts (dòng re-export) nhắc tới runClaudeCli", () => {
    const mentions = files.filter((f) => !isTest(f) && /\brunClaudeCli\b/.test(readFileSync(f, "utf8"))).map(rel);
    expect(mentions).toEqual(["index.ts"]);
  });
});

describe("core-translate không dùng SDK Messages API (064)", () => {
  it("không import @anthropic-ai/sdk hay @app/ai-core/anthropic-api, package.json không phụ thuộc SDK", () => {
    const bad = files.flatMap((f) =>
      specifiers(f)
        .filter((s) => s.startsWith("@anthropic-ai/") || s.startsWith("@app/ai-core/anthropic-api"))
        .map((s) => `${rel(f)} → ${s}`),
    );
    expect(bad).toEqual([]);
    const pkg = readFileSync(path.join(SRC, "..", "package.json"), "utf8");
    expect(pkg).not.toMatch(/@anthropic-ai/);
  });
});
