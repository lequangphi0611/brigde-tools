import { describe, expect, it } from "vitest";
import type { WhatsNewBatch } from "../domain/whats-new.ts";
import type { WhatsNewBatchSource, WhatsNewSourceResult } from "./whats-new-batch-source.port.ts";
import { WhatsNewCatalog } from "./whats-new-catalog.ts";

const batch = (id: string, publish = true): WhatsNewBatch => ({
  id,
  date: id.slice(0, 10),
  publish,
  stories: ["130"],
  entries: publish ? [{ tool: "app", audience: "everyone", kind: "feature", text: `Có thay đổi mới của đợt ${id}.` }] : [],
});

/** Nguồn đợt giả: trả lần lượt các kết quả (lần cuối lặp lại); đếm số lần đọc. */
class ScriptedSource implements WhatsNewBatchSource {
  reads = 0;
  constructor(private readonly results: Array<WhatsNewSourceResult | Error>) {}
  read(): WhatsNewSourceResult {
    const r = this.results[Math.min(this.reads, this.results.length - 1)]!;
    this.reads += 1;
    if (r instanceof Error) throw r;
    return r;
  }
}

describe("WhatsNewCatalog.load (125, D-1, AC-9)", () => {
  it("chưa load → không có đợt nào", () => {
    expect(new WhatsNewCatalog(new ScriptedSource([{ batches: [batch("2026-12-20-a")], problems: [] }])).published()).toEqual([]);
  });

  it("giữ chỉ đợt publish: true, sắp mới nhất trên; báo cáo đếm phát hành / bỏ qua", () => {
    const source = new ScriptedSource([
      { batches: [batch("2026-12-10-a"), batch("2026-12-15-skip", false), batch("2026-12-20-a"), batch("2026-12-20-b")], problems: [] },
    ]);
    const catalog = new WhatsNewCatalog(source);
    expect(catalog.load()).toEqual({ published: 3, skipped: 1, invalid: [], unreadable: false });
    expect(catalog.published().map((b) => b.id)).toEqual(["2026-12-20-b", "2026-12-20-a", "2026-12-10-a"]);
    expect(source.reads).toBe(1);
  });

  it("file lỗi bị bỏ, đợt khác vẫn dùng; fields = đường dẫn trường (phần trước ': '), bỏ trùng, giữ thứ tự", () => {
    const source = new ScriptedSource([
      {
        batches: [batch("2026-12-20-ok")],
        problems: [
          { file: "2026-12-21-hong.json", problems: ["invalid_json"] },
          { file: "2026-12-22-x.json", problems: ['id: "2026-12-22-y" khác tên file "2026-12-22-x"'] },
          { file: "2026-12-23-cam.json", problems: ['entries[0].text: từ cấm "migration"', 'entries[0].text: từ cấm "commit"', "entries[1].tool: phải là chuỗi"] },
          { file: "2026-12-24-thua.json", problems: ['(gốc): trường thừa "link"'] },
          { file: "2026-12-25-khoa.json", problems: ["không đọc được file"] },
        ],
      },
    ]);
    const catalog = new WhatsNewCatalog(source);
    expect(catalog.load()).toEqual({
      published: 1,
      skipped: 0,
      invalid: [
        { file: "2026-12-21-hong.json", fields: ["invalid_json"] },
        { file: "2026-12-22-x.json", fields: ["id"] },
        { file: "2026-12-23-cam.json", fields: ["entries[0].text", "entries[1].tool"] },
        { file: "2026-12-24-thua.json", fields: ["(gốc)"] },
        { file: "2026-12-25-khoa.json", fields: ["unreadable"] },
      ],
      unreadable: false,
    });
    expect(catalog.published().map((b) => b.id)).toEqual(["2026-12-20-ok"]);
  });

  it("thư mục không đọc được (vấn đề file '.') → 0 đợt, unreadable, không tính là file lỗi", () => {
    const catalog = new WhatsNewCatalog(new ScriptedSource([{ batches: [], problems: [{ file: ".", problems: ["không đọc được thư mục"] }] }]));
    expect(catalog.load()).toEqual({ published: 0, skipped: 0, invalid: [], unreadable: true });
    expect(catalog.published()).toEqual([]);
  });

  it("nguồn ném → 0 đợt, unreadable, load không ném", () => {
    const catalog = new WhatsNewCatalog(new ScriptedSource([{ batches: [batch("2026-12-20-a")], problems: [] }, new Error("EIO")]));
    catalog.load();
    expect(() => catalog.load()).not.toThrow();
    expect(catalog.published()).toEqual([]);
  });

  it("load lại thay toàn bộ danh sách (mô phỏng khởi động lại / harness), đợt biến mất rồi quay lại (AC-11 phần catalog)", () => {
    const source = new ScriptedSource([
      { batches: [batch("2026-12-20-x"), batch("2026-12-21-y")], problems: [] },
      { batches: [batch("2026-12-21-y")], problems: [] },
      { batches: [batch("2026-12-20-x"), batch("2026-12-21-y")], problems: [] },
    ]);
    const catalog = new WhatsNewCatalog(source);
    catalog.load();
    expect(catalog.published().map((b) => b.id)).toEqual(["2026-12-21-y", "2026-12-20-x"]);
    expect(catalog.load()).toMatchObject({ published: 1 });
    expect(catalog.published().map((b) => b.id)).toEqual(["2026-12-21-y"]);
    catalog.load();
    expect(catalog.published().map((b) => b.id)).toEqual(["2026-12-21-y", "2026-12-20-x"]);
  });
});
