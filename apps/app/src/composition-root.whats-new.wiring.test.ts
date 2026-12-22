import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildDeps } from "./composition-root.ts";
import { WHATS_NEW_BATCH_DIR } from "./contexts/whats-new/infrastructure/whats-new-files.ts";
import { SqliteUserAccountRepository } from "./contexts/identity-access/infrastructure/sqlite-user-account-repository.ts";
import { startup } from "./startup.ts";

// 125 (D-1, D-2, D-8; AC-9, AC-12 phần nối dây): nhánh thật đọc thư mục đợt đúng một lần lúc lắp ráp từ `WHATS_NEW_BATCH_DIR`
// (test tiêm thư mục tạm qua `RealWiring.whatsNewBatchDir`) và in dòng `[whats-new]` qua log của app; nhánh fake đọc thư mục đợt giả
// riêng (khác `WHATS_NEW_BATCH_DIR`), mặc định không có đợt nào. Bỏ dòng lắp → không có dòng log / use case trả sai.

const noLock = () => ({ ok: true as const, release: () => {} });
const batch = (id: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    id,
    date: id.slice(0, 10),
    publish: true,
    stories: ["125"],
    entries: [{ tool: "app", audience: "everyone", kind: "feature", text: `Giờ bạn dùng được tiện ích của đợt ${id} ngay trên màn hình chính.` }],
    ...extra,
  });

let dataDir: string;
let batchDir: string;
beforeEach(() => {
  dataDir = mkdtempSync(path.join(tmpdir(), "bt-whats-new-root-"));
  batchDir = mkdtempSync(path.join(tmpdir(), "bt-whats-new-batches-"));
});
afterEach(() => {
  rmSync(dataDir, { recursive: true, force: true });
  rmSync(batchDir, { recursive: true, force: true });
});

function bootReal(whatsNewBatchDir?: string) {
  writeFileSync(path.join(dataDir, "config.json"), JSON.stringify({ project: { owner: "fake", number: 1 }, pollIntervalMin: 7, claudeCliConfig: path.join(dataDir, "no-such.json") }));
  const started = startup({ env: { GH_HOST: "ghes.example.test", APP_DATA_DIR: dataDir }, platform: process.platform, homedir: "/unused", acquireLock: noLock });
  if (!started.ok) throw new Error(started.lines.join("\n"));
  const lines: string[] = [];
  const deps = buildDeps("real", {
    config: started.config,
    storage: started.storage,
    dataDir: started.dataDir,
    log: (l) => void lines.push(l),
    schedule: () => () => {},
    ...(whatsNewBatchDir !== undefined ? { whatsNewBatchDir } : {}),
  });
  return { deps, lines: lines.filter((l) => l.startsWith("[whats-new]")) };
}

describe("125 nối dây Có gì mới: nhánh thật", () => {
  it("đọc thư mục đợt đúng một lần lúc lắp ráp, in BATCH_INVALID rồi LOADED qua log; use case dùng đợt đã nạp", () => {
    writeFileSync(path.join(batchDir, "2026-12-20-ok.json"), batch("2026-12-20-ok"));
    writeFileSync(path.join(batchDir, "2026-12-21-skip.json"), batch("2026-12-21-skip", { publish: false }));
    writeFileSync(path.join(batchDir, "2026-12-22-hong.json"), "{ khong phai json");
    const { deps, lines } = bootReal(batchDir);
    expect(lines).toEqual(["[whats-new] BATCH_INVALID file=2026-12-22-hong.json fields=invalid_json", "[whats-new] LOADED published=1 skipped=1 invalid=1"]);
    expect(deps.whatsNew.batchDir).toBe(batchDir);

    // Không đọc lại khi đang chạy: file mới sau lắp ráp không hiện.
    writeFileSync(path.join(batchDir, "2026-12-23-moi.json"), batch("2026-12-23-moi"));
    const admin = new SqliteUserAccountRepository(deps.storage).add({ username: "owner", usernameKey: "owner", role: "admin", passwordHash: "h", createdAt: "2026-12-01T03:00:00.000Z" });
    const reader = { userId: admin.id, isAdmin: true, tools: ["app"] };
    expect(deps.whatsNew.getUnseen.execute(reader).map((b) => b.id)).toEqual(["2026-12-20-ok"]);
    deps.whatsNew.markSeen.execute(reader, ["2026-12-20-ok"]);
    expect(deps.whatsNew.getUnseen.execute(reader)).toEqual([]);
    // Mốc đọc qua kho tài khoản của Identity: id không có tài khoản → không có đợt nào.
    expect(deps.whatsNew.getUnseen.execute({ ...reader, userId: 9999 })).toEqual([]);
    deps.storage.close();
  });

  it("thư mục vắng → LOADED 0 0 0; thư mục không đọc được → DIR_UNREADABLE rồi LOADED 0; không ném", () => {
    const absent = bootReal(path.join(batchDir, "khong-co"));
    expect(absent.lines).toEqual(["[whats-new] LOADED published=0 skipped=0 invalid=0"]);
    absent.deps.storage.close();

    const notADir = path.join(batchDir, "la-file");
    writeFileSync(notADir, "x");
    const unreadable = bootReal(notADir);
    expect(unreadable.lines).toEqual(["[whats-new] DIR_UNREADABLE", "[whats-new] LOADED published=0 skipped=0 invalid=0"]);
    unreadable.deps.storage.close();
  });

  it("không tiêm thì nguồn là WHATS_NEW_BATCH_DIR, đúng một dòng LOADED", () => {
    const { deps, lines } = bootReal();
    expect(deps.whatsNew.batchDir).toBe(WHATS_NEW_BATCH_DIR);
    expect(lines.filter((l) => l.startsWith("[whats-new] LOADED "))).toHaveLength(1);
    deps.storage.close();
  });
});

describe("125 nối dây Có gì mới: nhánh fake (AC-12)", () => {
  it("thư mục đợt giả riêng của mỗi lần lắp, khác WHATS_NEW_BATCH_DIR, dưới thư mục tạm; mặc định không có đợt nào", () => {
    const a = buildDeps("fake");
    const b = buildDeps("fake");
    expect(a.whatsNew.batchDir).not.toBe(WHATS_NEW_BATCH_DIR);
    expect(a.whatsNew.batchDir).not.toBe(b.whatsNew.batchDir);
    expect(path.dirname(a.whatsNew.batchDir)).toBe(tmpdir());
    expect(a.whatsNew.getUnseen.execute({ userId: 1, isAdmin: true, tools: ["app"] })).toEqual([]);
    a.storage.close();
    b.storage.close();
  });
});
