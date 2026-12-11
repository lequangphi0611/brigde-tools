import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  compareCodePoints,
  listSamples,
  MAX_SAMPLES,
  parseSampleBytes,
  parseSampleJson,
  sampleRequest,
  sampleStats,
  selectSamples,
} from "./parity-samples.ts";

const tmp = () => mkdtempSync(join(tmpdir(), "ghit-parity-samples-"));
const utf8 = (s: string) => new TextEncoder().encode(s);
const BOM8 = Buffer.from([0xef, 0xbb, 0xbf]);
const utf16le = (s: string, bom = true) => {
  const b = Buffer.alloc(s.length * 2);
  b.write(s, "utf16le");
  return bom ? Buffer.concat([Buffer.from([0xff, 0xfe]), b]) : b;
};
const utf16be = (s: string) => {
  const le = utf16le(s, false);
  const be = Buffer.alloc(le.length);
  for (let i = 0; i < le.length; i += 2) {
    be[i] = le[i + 1]!;
    be[i + 1] = le[i]!;
  }
  return Buffer.concat([Buffer.from([0xfe, 0xff]), be]);
};

describe("listSamples (070 D-2, AC-6 phần bộ mẫu)", () => {
  it("chỉ *.json ngay trong thư mục, sắp theo tên; file khác bỏ qua và đếm; không đệ quy", async () => {
    const dir = tmp();
    for (const f of ["b.json", "a.json", "note.txt", "c.JSON"]) writeFileSync(join(dir, f), "{}");
    mkdirSync(join(dir, "sub.json"));
    writeFileSync(join(dir, "sub.json", "x.json"), "{}");
    expect(await listSamples(dir)).toEqual({ ok: true, files: ["a.json", "b.json", "c.JSON"], ignored: 1 });
  });

  it("thư mục không tồn tại hoặc là file → samples_not_found", async () => {
    const dir = tmp();
    expect(await listSamples(join(dir, "khong-co"))).toEqual({ ok: false, error: "samples_not_found" });
    writeFileSync(join(dir, "f.json"), "{}");
    expect(await listSamples(join(dir, "f.json"))).toEqual({ ok: false, error: "samples_not_found" });
  });

  it("chỉ có note.txt → no_samples; thư mục rỗng → no_samples", async () => {
    const dir = tmp();
    expect(await listSamples(dir)).toEqual({ ok: false, error: "no_samples" });
    writeFileSync(join(dir, "note.txt"), "x");
    expect(await listSamples(dir)).toEqual({ ok: false, error: "no_samples" });
  });

  it("101 file .json → too_many_samples; 100 file vẫn được", async () => {
    const dir = tmp();
    for (let i = 0; i < MAX_SAMPLES; i++) writeFileSync(join(dir, `${String(i).padStart(3, "0")}.json`), "{}");
    const ok = await listSamples(dir);
    expect(ok.ok && ok.files.length).toBe(100);
    writeFileSync(join(dir, "extra.json"), "{}");
    expect(await listSamples(dir)).toEqual({ ok: false, error: "too_many_samples" });
  });

  it.skipIf(process.platform === "win32")("symlink không phải mẫu, không tính ignored", async () => {
    const dir = tmp();
    writeFileSync(join(dir, "a.json"), "{}");
    symlinkSync(join(dir, "a.json"), join(dir, "link.json"));
    expect(await listSamples(dir)).toEqual({ ok: true, files: ["a.json"], ignored: 0 });
  });
});

describe("selectSamples / compareCodePoints", () => {
  it("sắp theo code point, không theo code unit UTF-16", () => {
    // U+FF21 (Ａ, một code unit 0xFF21) < U+1F600 (😀, code unit đầu 0xD83D): theo code unit thì 😀 đứng trước.
    const r = selectSamples([
      { name: "😀.json", isFile: true },
      { name: "Ａ.json", isFile: true },
      { name: "B.json", isFile: true },
      { name: "a.json", isFile: true },
    ]);
    expect(r).toEqual({ ok: true, files: ["B.json", "a.json", "Ａ.json", "😀.json"], ignored: 0 });
    expect(compareCodePoints("ab", "a")).toBeGreaterThan(0);
    expect(compareCodePoints("a", "a")).toBe(0);
  });

  it("tên chỉ là `.json` không phải mẫu", () => {
    expect(selectSamples([{ name: ".json", isFile: true }])).toEqual({ ok: false, error: "no_samples" });
  });
});

describe("parseSampleJson / parseSampleBytes (070 D-2, AC-14)", () => {
  const full = JSON.stringify({
    title: "ログイン不具合",
    body: "再現手順",
    url: "https://ghe.corp-test.local/org/repo/issues/1",
    comments: [
      { author: { login: "tanaka" }, body: "確認しました", createdAt: "2026-12-01T00:00:00Z" },
      { body: "修正済み" },
    ],
  });

  it("title + body + comments[].body; trường thừa bị bỏ", () => {
    const r = parseSampleJson(full);
    expect(r).toEqual({ ok: true, sample: { title: "ログイン不具合", body: "再現手順", comments: ["確認しました", "修正済み"] } });
    expect(JSON.stringify(r)).not.toMatch(/ghe\.corp-test|tanaka|createdAt/);
  });

  it("không có comments → []; comments rỗng → []", () => {
    expect(parseSampleJson('{"title":"t","body":""}')).toEqual({ ok: true, sample: { title: "t", body: "", comments: [] } });
    expect(parseSampleJson('{"title":"t","body":"b","comments":[]}')).toEqual({ ok: true, sample: { title: "t", body: "b", comments: [] } });
  });

  it.each([
    ["thiếu body", '{"title":"t"}'],
    ["title không phải chuỗi", '{"title":1,"body":"b"}'],
    ["mảng", "[]"],
    ["null", "null"],
    ["comments không phải mảng", '{"title":"t","body":"b","comments":{}}'],
    ["comments null", '{"title":"t","body":"b","comments":null}'],
    ["comment thiếu body", '{"title":"t","body":"b","comments":[{"author":"x"}]}'],
    ["comment là chuỗi", '{"title":"t","body":"b","comments":["x"]}'],
  ])("%s → input_bad_shape", (_, text) => {
    expect(parseSampleJson(text)).toEqual({ ok: false, error: "input_bad_shape" });
  });

  it("JSON cụt → input_not_json, không lộ nội dung", () => {
    const r = parseSampleJson('{"title":"機密の題');
    expect(r).toEqual({ ok: false, error: "input_not_json" });
  });

  it("giải mã UTF-8, UTF-8 BOM, UTF-16LE BOM; UTF-16BE → input_encoding", () => {
    const want = { ok: true, sample: { title: "ログイン不具合", body: "再現手順", comments: ["確認しました", "修正済み"] } };
    expect(parseSampleBytes(utf8(full))).toEqual(want);
    expect(parseSampleBytes(Buffer.concat([BOM8, utf8(full)]))).toEqual(want);
    expect(parseSampleBytes(utf16le(full))).toEqual(want);
    expect(parseSampleBytes(utf16be(full))).toEqual({ ok: false, error: "input_encoding" });
  });
});

describe("sampleRequest / sampleStats (070 D-2, AC-7 phần request)", () => {
  it("đoạn title, body, comment-1…N; glossary rỗng; không hint", () => {
    const r = sampleRequest({ title: "題", body: "本文", comments: ["一", "二"] });
    expect(r).toEqual({
      direction: { from: "ja", to: "vi" },
      segments: [
        { id: "title", text: "題" },
        { id: "body", text: "本文" },
        { id: "comment-1", text: "一" },
        { id: "comment-2", text: "二" },
      ],
      context: { glossary: [] },
    });
    expect("hint" in r.context).toBe(false);
  });

  it("segments/srcChars chỉ tính đoạn cần dịch; jaChars tính mọi đoạn", () => {
    const req = sampleRequest({ title: "ログイン", body: "```\nテスト\n```", comments: [""] });
    expect(sampleStats(req)).toEqual({ segments: 1, srcChars: 4, jaChars: 7 });
  });
});
