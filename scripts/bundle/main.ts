import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { bundleReport, measureDist, pagesTools } from "./bundle-size.ts";

const appDir = resolve(fileURLToPath(import.meta.url), "../../../apps/app");
const vite = join(dirname(createRequire(join(appDir, "package.json")).resolve("vite/package.json")), "bin/vite.js");

// Bản dựng riêng có manifest, ra thư mục tạm: manifest không được lọt vào `web/dist` vì server phục vụ cả thư mục đó.
const outDir = mkdtempSync(join(tmpdir(), "bridge-bundle-"));
try {
  execFileSync(process.execPath, [vite, "build", "web", "--outDir", outDir, "--emptyOutDir", "--manifest", "--logLevel", "warn"], {
    cwd: appDir,
    stdio: "inherit",
  });
  const report = bundleReport(measureDist(outDir), pagesTools(join(appDir, "web/src")));
  for (const line of report.lines) console.log(line);
  if (!report.ok) {
    console.error("Lần tải đầu vượt trần: tách phần nặng ra tải sau, hoặc nâng trần ở scripts/bundle/bundle-size.ts kèm lý do trong PR (ADR-0074).");
    process.exitCode = 1;
  }
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
