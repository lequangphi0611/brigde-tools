import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PACK_SOURCE_ROOTS, shouldPackSource } from "../../apps/app/src/cli/service/domain/pack-source.ts";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

// Không có CI macOS: chỗ duy nhất bắt được một file gốc mà build cần nhưng thiếu trong danh sách cho phép.
// `--offline`: mọi gói đã có trong kho pnpm sau `pnpm install` của repo, nên không phụ thuộc mạng.
describe.skipIf(process.platform === "win32")("mã nguồn trong gói chuyển máy đủ để dựng app (183, AC-1b)", () => {
  it("cây chỉ gồm danh sách cho phép: pnpm install --frozen-lockfile, pnpm build, và CLI service chạy được", { timeout: 300_000 }, () => {
    const dir = mkdtempSync(join(tmpdir(), "bt-nguon-"));
    try {
      const tracked = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", ...PACK_SOURCE_ROOTS], { cwd: REPO, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).split("\0");
      const files = tracked.filter((file) => file !== "" && shouldPackSource(file) && existsSync(join(REPO, file)));
      for (const parent of new Set(files.map((file) => dirname(file)))) mkdirSync(join(dir, parent), { recursive: true });
      for (const file of files) copyFileSync(join(REPO, file), join(dir, file));

      const pnpm = (...args: string[]) => {
        const r = spawnSync("pnpm", args, { cwd: dir, encoding: "utf8", env: { ...process.env, CI: "true", NODE_ENV: undefined } });
        return { status: r.status, tail: `${r.stdout}\n${r.stderr}`.slice(-2000) };
      };
      expect(pnpm("install", "--frozen-lockfile", "--offline")).toMatchObject({ status: 0 });
      expect(pnpm("build")).toMatchObject({ status: 0 });
      expect(existsSync(join(dir, "apps/app/web/dist/index.html"))).toBe(true);
      // Lệnh mà setup-mac.sh gọi: nạp được hết mã, và nhận ra đây không phải máy Mac.
      const restore = pnpm("-s", "service", "restore");
      expect(restore).toMatchObject({ status: 2, tail: expect.stringContaining(process.platform === "darwin" ? "[restore] FAIL" : "[restore] FAIL unsupported_platform") });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
