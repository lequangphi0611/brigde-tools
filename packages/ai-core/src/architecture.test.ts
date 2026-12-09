import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/** `packages/ai-core` là nền tảng dùng chung: không import `apps/` hay `core-translate`; chỉ provider claude-cli được spawn process. */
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

describe("ai-core không import apps hay core-translate", () => {
  it("không specifier nào trỏ vào apps/, @app/app hoặc core-translate", () => {
    expect(files.length).toBeGreaterThan(2);
    const bad = files.flatMap((f) =>
      specifiers(f)
        .filter(
          (s) =>
            /(^|\/)apps\//.test(s) ||
            s === "@app/app" ||
            s.startsWith("@app/app/") ||
            s.startsWith("@app/core-translate") ||
            /(^|\/)core-translate(\/|$)/.test(s),
        )
        .map((s) => `${rel(f)} → ${s}`),
    );
    expect(bad).toEqual([]);
  });
});

describe("chỉ provider claude-cli được spawn process", () => {
  it("file không phải test import node:child_process đều nằm trong infrastructure/claude-cli/", () => {
    const spawners = files
      .filter((f) => !isTest(f))
      .filter((f) => specifiers(f).some((s) => s === "node:child_process" || s === "child_process"))
      .map(rel);
    expect(spawners.filter((f) => !f.startsWith("infrastructure/claude-cli/"))).toEqual([]);
  });
});
