import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { type BundleBudget, bundleReport, measureDist, type Manifest, pagesTools } from "./bundle-size.ts";

const MANIFEST: Manifest = {
  "index.html": { file: "assets/index.js", isEntry: true, imports: ["_vendor.js"], dynamicImports: ["src/tools/todo/pages.ts", "src/app/admin/pages.ts", "src/lazy-shell.ts"] },
  "_vendor.js": { file: "assets/vendor.js" },
  "src/lazy-shell.ts": { file: "assets/lazy-shell.js", isDynamicEntry: true },
  "src/tools/todo/pages.ts": { file: "assets/tool-todo.js", isDynamicEntry: true, imports: ["index.html", "_shared-ui.js"], dynamicImports: ["src/tools/todo/heavy.ts"] },
  "src/tools/todo/heavy.ts": { file: "assets/heavy.js", isDynamicEntry: true, imports: ["_heavy-dep.js"] },
  "_heavy-dep.js": { file: "assets/heavy-dep.js" },
  "_shared-ui.js": { file: "assets/shared-ui.js" },
  "src/app/admin/pages.ts": { file: "assets/tool-admin.js", isDynamicEntry: true, imports: ["index.html", "_shared-ui.js"] },
};

/** Mỗi file một cỡ nén riêng (luỹ thừa của 2) để tổng nói đúng file nào đã được cộng. */
const BYTES: Record<string, number> = {
  "assets/index.js": 1_000,
  "assets/vendor.js": 2_000,
  "assets/lazy-shell.js": 4_000,
  "assets/tool-todo.js": 8_000,
  "assets/heavy.js": 16_000,
  "assets/heavy-dep.js": 32_000,
  "assets/shared-ui.js": 64_000,
  "assets/tool-admin.js": 128_000,
  "assets/style.css": 500,
  "assets/them.css": 250,
};

function withDist(manifest: Manifest, run: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "bundle-size-"));
  try {
    mkdirSync(join(dir, ".vite"));
    writeFileSync(join(dir, ".vite", "manifest.json"), JSON.stringify(manifest));
    for (const [file, size] of Object.entries(BYTES)) {
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      writeFileSync(join(dir, file), "x".repeat(size));
    }
    run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Cỡ "nén" trong test là cỡ thật, để so bằng số nguyên. */
const rawSize = (bytes: Buffer): number => bytes.length;

describe("đo dung lượng theo tool (199 AC-9)", () => {
  it("phần chung: entry, import tĩnh và import() không trỏ tới pages.ts; mỗi tool: phần chung cộng mọi file pages.ts kéo theo", () => {
    withDist(MANIFEST, (dir) => {
      expect(measureDist(dir, rawSize)).toEqual({
        shared: 7,
        tools: { admin: 7 + 64 + 128, todo: 7 + 8 + 16 + 32 + 64 },
        css: 0.75,
      });
    });
  });

  it("không thấy index.html trong manifest thì phần chung là 0", () => {
    withDist({}, (dir) => expect(measureDist(dir, rawSize).shared).toBe(0));
  });

  it("đọc tên tool từ các pages.ts trong web/src", () => {
    const dir = mkdtempSync(join(tmpdir(), "bundle-src-"));
    try {
      for (const f of ["tools/todo/pages.ts", "app/admin/pages.ts", "tools/todo/routes.ts", "app/shell/AppShell.tsx"]) {
        mkdirSync(dirname(join(dir, f)), { recursive: true });
        writeFileSync(join(dir, f), "");
      }
      expect(pagesTools(dir)).toEqual(["admin", "todo"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

const BUDGET: BundleBudget = { shared: 100, tools: { todo: 200 }, css: 30 };
const SIZES = { shared: 100, tools: { todo: 200 }, css: 30 };
const report = (over: Partial<typeof SIZES>, pages = ["todo"]) => bundleReport({ ...SIZES, ...over }, pages, BUDGET);

describe("trần dung lượng (199 AC-9)", () => {
  it("đúng trần thì qua; in một dòng phần chung, một dòng mỗi tool, một dòng CSS", () => {
    const result = report({});
    expect(result.ok).toBe(true);
    expect(result.lines).toEqual([
      "[bundle] OK js phần chung=100.0kB gzip, trần 100kB",
      "[bundle] OK js todo=200.0kB gzip, trần 200kB",
      "[bundle] OK css=30.0kB gzip, trần 30kB",
    ]);
  });

  it.each([{ shared: 100.1 }, { tools: { todo: 200.1 } }, { css: 30.1 }, { shared: 0 }, { tools: { todo: 0 } }, { css: 0 }, { tools: {} }])(
    "vượt trần hoặc bằng 0 thì đỏ: %o",
    (over) => expect(report(over).ok).toBe(false),
  );

  it("có pages.ts mà không có trần thì đỏ và nêu tên tool", () => {
    const result = report({ tools: { todo: 200, moi: 50 } }, ["moi", "todo"]);
    expect(result.ok).toBe(false);
    expect(result.lines.join("\n")).toMatch(/FAIL js moi.*chưa có trần/);
  });

  it("có trần mà không có pages.ts thì đỏ và nêu tên tool", () => {
    const result = report({ tools: {} }, []);
    expect(result.ok).toBe(false);
    expect(result.lines.join("\n")).toMatch(/FAIL js todo.*không có pages\.ts/);
  });
});
