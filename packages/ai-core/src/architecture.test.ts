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

describe("SDK @anthropic-ai/sdk chỉ nằm trong infrastructure/anthropic-api/ (064)", () => {
  const sdkImporters = files.filter((f) => specifiers(f).some((s) => s === "@anthropic-ai/sdk" || s.startsWith("@anthropic-ai/sdk/")));

  it("chỉ file trong infrastructure/anthropic-api/ import SDK", () => {
    expect(sdkImporters.map(rel).filter((f) => !f.startsWith("infrastructure/anthropic-api/"))).toEqual([]);
  });

  it("đồ thị import tĩnh từ index.ts không chạm infrastructure/anthropic-api/", () => {
    const seen = new Set<string>();
    const queue = [path.join(SRC, "index.ts")];
    while (queue.length > 0) {
      const f = queue.pop() as string;
      if (seen.has(f)) continue;
      seen.add(f);
      for (const s of specifiers(f).filter((x) => x.startsWith("."))) {
        const target = path.resolve(path.dirname(f), s);
        const resolved = [target, target.replace(/\.js$/, ".ts"), `${target}.ts`, path.join(target, "index.ts")].find((c) => c.endsWith(".ts") && files.includes(c));
        if (resolved) queue.push(resolved);
      }
    }
    expect(seen.size).toBeGreaterThan(3);
    expect([...seen].map(rel).filter((f) => f.startsWith("infrastructure/anthropic-api/") || f === "anthropic-api.ts")).toEqual([]);
  });

  it("069 AC-15: AnthropicApiProvider export từ entry phụ, không từ entry chính", async () => {
    const main = (await import("./index.ts")) as Record<string, unknown>;
    const sub = (await import("./anthropic-api.ts")) as Record<string, unknown>;
    expect(typeof sub["AnthropicApiProvider"]).toBe("function");
    expect(main["AnthropicApiProvider"]).toBeUndefined();
    expect(Object.keys(main).filter((k) => /anthropic/i.test(k))).toEqual([]);
  });

  it("package.json: SDK ở peerDependencies (optional) + devDependencies, không ở dependencies", () => {
    const pkg = JSON.parse(readFileSync(path.join(SRC, "..", "package.json"), "utf8")) as Record<string, Record<string, unknown> | undefined>;
    expect(pkg.dependencies?.["@anthropic-ai/sdk"]).toBeUndefined();
    expect(pkg.peerDependencies?.["@anthropic-ai/sdk"]).toBeDefined();
    expect(pkg.peerDependenciesMeta?.["@anthropic-ai/sdk"]).toEqual({ optional: true });
    expect(pkg.devDependencies?.["@anthropic-ai/sdk"]).toBeDefined();
  });
});
