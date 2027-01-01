import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildDeps } from "./composition-root.ts";
import { startup } from "./startup.ts";
import { setupFakeGh } from "./tools/translator/contexts/tracking/infrastructure/gh-cli/testing/fake-gh-setup.ts";

// 230: nhánh thật lắp bộ hẹn giờ dọn nội dung (adapter SQLite thật, GitHub qua gh giả, hẹn giờ tiêm); app fake không tự dọn.

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const OLD = "2020-01-01T00:00:00.000Z";

describe("230 buildDeps: dọn nội dung issue đã đóng", () => {
  it("fake: không có lịch dọn", () => {
    expect(buildDeps("fake").contentCleanupLoop).toBeUndefined();
  });

  it("thật: chưa bật thì tới giờ cũng không xoá gì; bật xong thì dọn ngay bộ đệm cũ (231) và issue GitHub nói còn đóng, giữ issue GitHub nói đã mở lại", async () => {
    const dataDir = mkdtempSync(path.join(tmpdir(), "cleanup-wiring-"));
    dirs.push(dataDir);
    writeFileSync(path.join(dataDir, "config.json"), "{}");
    const started = startup({ env: { GH_HOST: "ghe.test", APP_DATA_DIR: dataDir }, platform: process.platform, homedir: dataDir });
    if (!started.ok) throw new Error(started.lines.join("\n"));
    const { storage } = started;
    const lines: string[] = [];
    const timers: Array<{ fn: () => void; ms: number }> = [];
    const snapshot = (nodeId: string) => ({ nodeId, repo: "o/r", number: 1, url: `https://ghe.test/${nodeId}`, title: "t", body: "b", assignees: [], updatedAt: OLD, comments: [] });
    const gh = setupFakeGh(
      { project: { owner: "o", ownerType: "org", number: 1, title: "P" }, statusField: { name: "Status", kind: "single_select", options: [] }, items: [{ kind: "issue", issue: snapshot("shut"), state: "CLOSED" }, { kind: "issue", issue: snapshot("open"), state: "OPEN" }] },
      "ok", {}, { GH_HOST: "ghe.test" },
    ).config;
    try {
      const deps = buildDeps("real", { config: started.config, storage, dataDir, gh, ghHost: "ghe.test", log: (l) => void lines.push(l), cleanupSchedule: (fn, ms) => (timers.push({ fn, ms }), () => {}) });
      storage.raw.exec(`INSERT INTO tracked_project (id, owner, owner_type, number, seq) VALUES ('p', 'o', 'org', 1, 1)`);
      for (const id of ["shut", "open"]) {
        storage.raw.exec(`INSERT INTO issue (id, project_id, gh_updated_at, closed, closed_since, contents_loaded) VALUES ('${id}', 'p', '${OLD}', 1, '${OLD}', 1)`);
        for (const kind of ["title", "body"]) storage.raw.exec(`INSERT INTO content (id, issue_id, kind, text, hash, gh_updated_at) VALUES ('${id}:${kind}', '${id}', '${kind}', 'x', 'h', '${OLD}')`);
      }
      storage.raw.exec(`INSERT INTO translation (source_hash, direction, glossary_version, prompt_version, configured_model, text, created_at) VALUES ('h', 'ja-vi', 'g', 'p', '', 'dich', '${OLD}')`);
      const cached = () => storage.raw.prepare("SELECT * FROM translation").all().length;
      const bodies = () => (storage.raw.prepare("SELECT id FROM content WHERE kind <> 'title' ORDER BY id").all() as Array<{ id: string }>).map((r) => r.id);

      expect(timers).toEqual([]);
      deps.contentCleanupLoop!.start();
      expect(timers.map((t) => t.ms)).toEqual([600_000]);
      timers.at(-1)!.fn();
      await expect.poll(() => timers.length).toBe(2); // đã xong lần hỏi đầu, hẹn lần kế
      expect([bodies(), lines.filter((l) => l.startsWith("[cleanup]"))]).toEqual([["open:body", "shut:body"], []]);
      expect(cached()).toBe(1);

      const { previewId } = deps.contentCleanup.query.preview(30);
      expect(deps.contentCleanup.set({ afterDays: 30, previewId }, 1)).toMatchObject({ kind: "ok" });
      await expect.poll(() => lines.filter((l) => l.startsWith("[cleanup]")).length, { timeout: 5_000 }).toBe(2);
      expect([bodies(), cached()]).toEqual([["open:body"], 0]);
      expect(lines.filter((l) => l.startsWith("[cleanup]"))).toEqual(["[cleanup] RULE on days=30 cache=on by=1", expect.stringMatching(/^\[cleanup\] OK cleaned=1 bytes=\d+ cache=1 cacheBytes=4 unconfirmed=1 ms=\d+$/)]);
      deps.contentCleanupLoop!.stop();
    } finally {
      storage.close();
      started.instanceLock.release();
    }
  });
});
