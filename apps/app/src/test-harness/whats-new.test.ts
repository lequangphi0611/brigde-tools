import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildDeps } from "../composition-root.ts";
import { WHATS_NEW_BATCH_DIR } from "../contexts/whats-new/infrastructure/whats-new-files.ts";
import { createApp } from "../server/app.ts";
import { FakeWhatsNewBatchDir } from "./whats-new.ts";

const batch = (id: string, extra: Record<string, unknown> = {}) => ({
  name: `${id}.json`,
  content: JSON.stringify({
    id,
    date: id.slice(0, 10),
    publish: true,
    stories: ["125"],
    entries: [{ tool: "app", audience: "everyone", kind: "feature", text: `Giờ bạn dùng được tiện ích của đợt ${id} ngay trên màn hình chính.` }],
    ...extra,
  }),
});
const ADMIN = { userId: 1, isAdmin: true, tools: ["app"] };

/** Thư mục đợt giả đã tạo trong file này: xoá sau mỗi test (móc `exit` của process không chắc chạy trong worker của Vitest). */
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function setup() {
  const deps = buildDeps("fake");
  dirs.push(deps.whatsNew.batchDir);
  const app = createApp(deps);
  const seed = (body: unknown) =>
    app.request("/__test__/whats-new/batches", { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
  const ids = () => deps.whatsNew.getUnseen.execute(ADMIN).map((b) => b.id);
  return { deps, app, seed, ids };
}

describe("FakeWhatsNewBatchDir (125, D-8)", () => {
  it("dưới thư mục tạm, khác WHATS_NEW_BATCH_DIR; mặc định vắng; replace thay toàn bộ; clear về vắng", () => {
    const d = new FakeWhatsNewBatchDir();
    dirs.push(d.dir);
    expect(path.dirname(d.dir)).toBe(tmpdir());
    expect(d.dir).not.toBe(WHATS_NEW_BATCH_DIR);
    expect(existsSync(d.dir)).toBe(false);
    d.replace([{ name: "a.json", content: "1" }, { name: "b.txt", content: "2" }]);
    expect(readdirSync(d.dir).sort()).toEqual(["a.json", "b.txt"]);
    d.replace([{ name: "c.json", content: "3" }]);
    expect(readdirSync(d.dir)).toEqual(["c.json"]);
    expect(readFileSync(path.join(d.dir, "c.json"), "utf8")).toBe("3");
    d.clear();
    expect(existsSync(d.dir)).toBe(false);
  });
});

describe("POST /__test__/whats-new/batches (125, D-8, AC-9, AC-12)", () => {
  it("thay thư mục đợt giả rồi nạp lại như lúc khởi động; trả { ok, published, skipped, invalid } (tên file lỗi theo thứ tự tên)", async () => {
    const { seed, ids, deps } = setup();
    expect(ids()).toEqual([]);
    const res = await seed({
      files: [
        batch("2026-12-20-ok"),
        { name: "2026-12-21-hong.json", content: '{ "id": "2026-12-21-hong", ' },
        { ...batch("2026-12-22-y"), name: "2026-12-22-x.json" },
        batch("2026-12-23-skip", { publish: false }),
        batch("2026-12-24-thua", { ghiChu: "x" }),
        { name: "ghi-chu.txt", content: "Không phải file đợt." },
      ],
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, published: 1, skipped: 1, invalid: ["2026-12-21-hong.json", "2026-12-22-x.json", "2026-12-24-thua.json"] });
    expect(ids()).toEqual(["2026-12-20-ok"]);
    expect(readdirSync(deps.whatsNew.batchDir).length).toBe(6);

    // Thay toàn bộ: danh sách mới không còn đợt cũ; danh sách rỗng → không có đợt nào.
    expect(await (await seed({ files: [batch("2026-12-25-b")] })).json()).toEqual({ ok: true, published: 1, skipped: 0, invalid: [] });
    expect(ids()).toEqual(["2026-12-25-b"]);
    expect(await (await seed({ files: [] })).json()).toEqual({ ok: true, published: 0, skipped: 0, invalid: [] });
    expect(ids()).toEqual([]);
    deps.storage.close();
  });

  it("body sai → 400 invalid_body, thư mục và danh sách đợt giữ nguyên", async () => {
    const { seed, ids, deps } = setup();
    await seed({ files: [batch("2026-12-20-ok")] });
    const before = readdirSync(deps.whatsNew.batchDir);
    const big = "x".repeat(64 * 1024 + 1);
    const bad: unknown[] = [
      "khong phai json",
      {},
      { files: "x" },
      { files: [batch("2026-12-21-a")], extra: 1 },
      { files: [{ ...batch("2026-12-21-a"), extra: 1 }] },
      { files: [{ name: "a/b.json", content: "{}" }] },
      { files: [{ name: "a\\b.json", content: "{}" }] },
      { files: [{ name: "a..json", content: "{}" }] },
      { files: [{ name: "..", content: "{}" }] },
      { files: [{ name: ".hidden.json", content: "{}" }] },
      { files: [{ name: "", content: "{}" }] },
      { files: [{ name: `${"a".repeat(81)}`, content: "{}" }] },
      { files: [{ name: "a.json", content: big }] },
      { files: [{ name: "a.json", content: 1 }] },
      { files: Array.from({ length: 21 }, (_, i) => ({ name: `f${i}.json`, content: "{}" })) },
      { files: [{ name: "a.json", content: "{}" }, { name: "A.json", content: "{}" }] },
    ];
    for (const body of bad) {
      const res = await seed(body);
      expect(res.status, JSON.stringify(body).slice(0, 80)).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid_body" });
    }
    expect(readdirSync(deps.whatsNew.batchDir)).toEqual(before);
    expect(ids()).toEqual(["2026-12-20-ok"]);
    // Đúng biên: 20 file, content đúng 64 KiB (byte UTF-8), tên 80 ký tự được nhận.
    const ok = await seed({ files: [{ name: `${"a".repeat(80)}`, content: "x".repeat(64 * 1024) }, ...Array.from({ length: 19 }, (_, i) => ({ name: `f${i}.txt`, content: "" }))] });
    expect(ok.status).toBe(200);
    deps.storage.close();
  });

  it("/reset: thư mục đợt giả rỗng, danh sách đợt rỗng, bảng dấu đã xem rỗng", async () => {
    const { app, seed, ids, deps } = setup();
    await seed({ files: [batch("2026-12-20-a")] });
    deps.whatsNew.markSeen.execute(ADMIN, ["2026-12-20-a"]);
    expect(ids()).toEqual([]);
    expect((await app.request("/__test__/reset", { method: "POST" })).status).toBe(200);
    expect(existsSync(deps.whatsNew.batchDir)).toBe(false);
    expect(ids()).toEqual([]);
    expect(deps.storage.raw.prepare("SELECT COUNT(*) AS n FROM whats_new_seen").get()).toEqual({ n: 0 });
    await seed({ files: [batch("2026-12-20-a")] });
    expect(ids()).toEqual(["2026-12-20-a"]);
    deps.storage.close();
  });

  it("không có route harness đọc dấu đã xem (AC-10)", async () => {
    const { app, deps } = setup();
    for (const p of ["/__test__/whats-new/seen", "/__test__/whats-new/batches", "/__test__/whats-new"]) {
      const res = await app.request(p);
      expect(res.headers.get("content-type") ?? "", p).not.toContain("application/json");
    }
    deps.storage.close();
  });
});
