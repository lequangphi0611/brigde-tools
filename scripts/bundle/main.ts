import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { bundleReport, firstLoadKb } from "./bundle-size.ts";

const report = bundleReport(firstLoadKb(resolve(fileURLToPath(import.meta.url), "../../../apps/app/web/dist")));
for (const line of report.lines) console.log(line);
if (!report.ok) {
  console.error("Lần tải đầu vượt trần: tách phần nặng ra tải sau, hoặc nâng trần ở scripts/bundle/bundle-size.ts kèm lý do trong PR (ADR-0074).");
  process.exitCode = 1;
}
