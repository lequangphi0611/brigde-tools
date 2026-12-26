import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { bundleReport, FIRST_LOAD_BUDGET_KB, firstLoadAssets, firstLoadKb } from "./bundle-size.ts";

const HTML = `<!doctype html><link rel="icon" href="/icon.svg">
<script type="module" crossorigin src="/assets/index-a.js"></script>
<link rel="modulepreload" crossorigin href="/assets/vendor-b.js">
<link rel="stylesheet" crossorigin href="/assets/index-c.css">`;

describe("trần dung lượng lần tải đầu", () => {
  it("lấy script, modulepreload và stylesheet của index.html, bỏ icon", () => {
    expect(firstLoadAssets(HTML)).toEqual(["assets/index-a.js", "assets/vendor-b.js", "assets/index-c.css"]);
  });

  it("cộng gzip theo loại, không tính chunk tải sau", () => {
    const dir = mkdtempSync(join(tmpdir(), "bundle-size-"));
    try {
      mkdirSync(join(dir, "assets"));
      writeFileSync(join(dir, "index.html"), HTML);
      for (const f of ["index-a.js", "vendor-b.js", "index-c.css"]) writeFileSync(join(dir, "assets", f), "x");
      const before = firstLoadKb(dir);
      writeFileSync(join(dir, "assets", "lazy-d.js"), "x".repeat(10_000));
      expect(firstLoadKb(dir)).toEqual(before);
      expect(before.js).toBeCloseTo(before.css * 2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("đúng trần thì qua, vượt trần hoặc không thấy file thì đỏ", () => {
    const { js, css } = FIRST_LOAD_BUDGET_KB;
    expect(bundleReport({ js, css }).ok).toBe(true);
    expect(bundleReport({ js: js + 0.1, css }).ok).toBe(false);
    expect(bundleReport({ js, css: 0 }).ok).toBe(false);
  });
});
