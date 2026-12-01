import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cliConcurrency } from "./cli-concurrency.ts";

let dir: string;
let file: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "ghit-cliconc-"));
  file = path.join(dir, "cli.json");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const write = (v: unknown) => writeFileSync(file, typeof v === "string" ? v : JSON.stringify(v));

describe("cliConcurrency (006c AC-2)", () => {
  it("đọc concurrency mỗi lần gọi", () => {
    const read = cliConcurrency(file);
    write({ command: "/x/node", concurrency: 1 });
    expect(read()).toBe(1);
    write({ command: "/x/node", concurrency: 3 });
    expect(read()).toBe(3);
  });
  it("thiếu concurrency → mặc định schema (2)", () => {
    write({ command: "/x/node" });
    expect(cliConcurrency(file)()).toBe(2);
  });
  it("không có file → 2", () => {
    expect(cliConcurrency(path.join(dir, "nope.json"))()).toBe(2);
  });
  it("không phải JSON → 2", () => {
    write("{ không phải json");
    expect(cliConcurrency(file)()).toBe(2);
  });
  it("concurrency 9 (sai schema) → 2", () => {
    write({ command: "/x/node", concurrency: 9 });
    expect(cliConcurrency(file)()).toBe(2);
  });
  it("args có cờ cấm → 2 dù concurrency 4", () => {
    write({ command: "/x/node", concurrency: 4, args: ["--tools", "x"] });
    expect(cliConcurrency(file)()).toBe(2);
  });
});
