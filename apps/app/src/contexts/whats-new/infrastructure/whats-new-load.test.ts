import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WhatsNewCatalog } from "../application/whats-new-catalog.ts";
import { whatsNewLoadLines } from "../application/whats-new-line.ts";
import { readWhatsNewBatchDir } from "./whats-new-files.ts";

/** Bộ đọc thư mục của 122 làm nguồn đợt (như composition root lắp), qua catalog và bộ dựng dòng log của 125 (AC-9 phần unit). */
const TOOLS = ["app", "translator", "worklog-assistant"];
const TEXT = "Giờ bạn ghim được issue lên đầu Inbox bằng nút ghim ở mỗi dòng.";
const entry = { tool: "app", audience: "everyone", kind: "feature", text: TEXT };
const batch = (id: string, over: Record<string, unknown> = {}) =>
  JSON.stringify({ id, date: id.slice(0, 10), publish: true, stories: ["130"], entries: [entry], ...over });

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "whats-new-load-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const loadFrom = (d: string) => {
  const catalog = new WhatsNewCatalog({ read: () => readWhatsNewBatchDir(d, TOOLS) });
  const report = catalog.load();
  return { catalog, report, lines: whatsNewLoadLines(report) };
};

describe("125 nạp đợt bằng bộ đọc 122 (D-1, D-2, AC-9)", () => {
  it("file lỗi bị bỏ, đợt khác vẫn dùng; dòng log chỉ có tên file và đường dẫn trường", () => {
    writeFileSync(path.join(dir, "2026-12-20-ok.json"), batch("2026-12-20-ok"));
    writeFileSync(path.join(dir, "2026-12-21-hong.json"), "{ hỏng");
    writeFileSync(path.join(dir, "2026-12-22-x.json"), batch("2026-12-22-y"));
    writeFileSync(path.join(dir, "2026-12-23-cam.json"), batch("2026-12-23-cam", { entries: [{ ...entry, text: "Đã chạy migration xong cho bạn rồi." }] }));
    writeFileSync(path.join(dir, "2026-12-24-thua.json"), batch("2026-12-24-thua", { link: "https://bi-mat.example/x" }));
    writeFileSync(path.join(dir, "ghi-chu.txt"), "không phải đợt");

    const { catalog, lines } = loadFrom(dir);

    expect(catalog.published().map((b) => b.id)).toEqual(["2026-12-20-ok"]);
    expect(lines).toEqual([
      "[whats-new] BATCH_INVALID file=2026-12-21-hong.json fields=invalid_json",
      "[whats-new] BATCH_INVALID file=2026-12-22-x.json fields=id",
      "[whats-new] BATCH_INVALID file=2026-12-23-cam.json fields=entries[0].text",
      "[whats-new] BATCH_INVALID file=2026-12-24-thua.json fields=(gốc)",
      "[whats-new] LOADED published=1 skipped=0 invalid=4",
    ]);
    const all = lines.join("\n");
    for (const leaked of ["migration", "Đã chạy", "2026-12-22-y", "link", "bi-mat", TEXT]) expect(all).not.toContain(leaked);
  });

  it("đợt bỏ qua được đếm, không vào danh sách", () => {
    writeFileSync(path.join(dir, "2026-12-15-skip.json"), batch("2026-12-15-skip", { publish: false }));
    writeFileSync(path.join(dir, "2026-12-16-ok.json"), batch("2026-12-16-ok"));
    const { catalog, lines } = loadFrom(dir);
    expect(catalog.published().map((b) => b.id)).toEqual(["2026-12-16-ok"]);
    expect(lines).toEqual(["[whats-new] LOADED published=1 skipped=1 invalid=0"]);
  });

  it("thư mục vắng → LOADED 0 0 0", () => {
    expect(loadFrom(path.join(dir, "khong-co")).lines).toEqual(["[whats-new] LOADED published=0 skipped=0 invalid=0"]);
  });

  it("thư mục không đọc được (là một file) → DIR_UNREADABLE rồi LOADED 0, không ném", () => {
    const file = path.join(dir, "la-file");
    writeFileSync(file, "x");
    expect(loadFrom(file).lines).toEqual(["[whats-new] DIR_UNREADABLE", "[whats-new] LOADED published=0 skipped=0 invalid=0"]);
  });

  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)("file không đọc được → fields=unreadable", () => {
    const f = path.join(dir, "2026-12-20-khoa.json");
    writeFileSync(f, batch("2026-12-20-khoa"));
    chmodSync(f, 0o000);
    expect(loadFrom(dir).lines[0]).toBe("[whats-new] BATCH_INVALID file=2026-12-20-khoa.json fields=unreadable");
  });

  it("thư mục con tên .json không phải đợt, bị bỏ qua", () => {
    mkdirSync(path.join(dir, "2026-12-20-a.json"));
    expect(loadFrom(dir).lines).toEqual(["[whats-new] LOADED published=0 skipped=0 invalid=0"]);
  });
});
