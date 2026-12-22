import { describe, expect, it } from "vitest";
import { whatsNewLoadLines } from "./whats-new-line.ts";

describe("whatsNewLoadLines (125, D-2, AC-9)", () => {
  it("một dòng BATCH_INVALID mỗi file lỗi rồi dòng LOADED", () => {
    expect(
      whatsNewLoadLines({
        published: 1,
        skipped: 0,
        invalid: [
          { file: "2026-12-21-hong.json", fields: ["invalid_json"] },
          { file: "2026-12-22-x.json", fields: ["id"] },
          { file: "2026-12-23-cam.json", fields: ["entries[0].text", "entries[1].tool"] },
          { file: "2026-12-24-thua.json", fields: ["(gốc)"] },
        ],
        unreadable: false,
      }),
    ).toEqual([
      "[whats-new] BATCH_INVALID file=2026-12-21-hong.json fields=invalid_json",
      "[whats-new] BATCH_INVALID file=2026-12-22-x.json fields=id",
      "[whats-new] BATCH_INVALID file=2026-12-23-cam.json fields=entries[0].text,entries[1].tool",
      "[whats-new] BATCH_INVALID file=2026-12-24-thua.json fields=(gốc)",
      "[whats-new] LOADED published=1 skipped=0 invalid=4",
    ]);
  });

  it("file không đọc được → fields=unreadable", () => {
    expect(whatsNewLoadLines({ published: 0, skipped: 0, invalid: [{ file: "a.json", fields: ["unreadable"] }], unreadable: false })[0]).toBe(
      "[whats-new] BATCH_INVALID file=a.json fields=unreadable",
    );
  });

  it("thư mục vắng (không đợt nào) → chỉ LOADED 0 0 0", () => {
    expect(whatsNewLoadLines({ published: 0, skipped: 0, invalid: [], unreadable: false })).toEqual(["[whats-new] LOADED published=0 skipped=0 invalid=0"]);
  });

  it("thư mục không đọc được → DIR_UNREADABLE rồi LOADED 0", () => {
    expect(whatsNewLoadLines({ published: 0, skipped: 0, invalid: [], unreadable: true })).toEqual([
      "[whats-new] DIR_UNREADABLE",
      "[whats-new] LOADED published=0 skipped=0 invalid=0",
    ]);
  });

  it("đếm bỏ qua", () => {
    expect(whatsNewLoadLines({ published: 2, skipped: 3, invalid: [], unreadable: false })).toEqual(["[whats-new] LOADED published=2 skipped=3 invalid=0"]);
  });

  it("tên file có ký tự xuống dòng / khoảng trắng không phá dòng log", () => {
    const [line] = whatsNewLoadLines({ published: 0, skipped: 0, invalid: [{ file: "a\nb c.json", fields: ["id"] }], unreadable: false });
    expect(line).toBe("[whats-new] BATCH_INVALID file=a?b?c.json fields=id");
  });

  it("tên file có ký tự định dạng (đảo chiều hai chiều, zero-width) không lọt vào dòng log", () => {
    const [line] = whatsNewLoadLines({ published: 0, skipped: 0, invalid: [{ file: "a\u202Eb\u200Bc.json", fields: ["id"] }], unreadable: false });
    expect(line).toBe("[whats-new] BATCH_INVALID file=a?b?c.json fields=id");
  });
});
