import path from "node:path";
import { fileURLToPath } from "node:url";
import { WHATS_NEW_BATCH_DIR, readWhatsNewGatherInput } from "../../apps/app/src/contexts/whats-new/infrastructure/whats-new-files.ts";
import { WHATS_NEW_TOOLS } from "../../apps/app/src/server/tool-catalog.ts";

/**
 * `pnpm -s whats-new-unreleased` (124, D-2): in đầu vào gom Đợt phát hành (JSON, thụt 2) ra stdout. Mã thoát 1 khi repo có dòng lỗi
 * (`problems` khác rỗng: sửa repo trước khi gom), 0 khi sạch. Chỉ đọc, không ghi file. Vỏ mỏng: logic ở `readWhatsNewGatherInput`.
 */
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const input = readWhatsNewGatherInput(
  { repoDir: REPO, featuresDir: path.join(REPO, "docs/features"), batchDir: WHATS_NEW_BATCH_DIR, knownTools: WHATS_NEW_TOOLS },
  new Date().toISOString(),
);
process.stdout.write(`${JSON.stringify(input, null, 2)}\n`);
process.exitCode = input.problems.length > 0 ? 1 : 0;
