import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error — module .mjs không có khai báo kiểu
import { STYLES_DIR } from "./tokens-css.mjs";

interface Token {
  readonly name: string;
  readonly value: { readonly light: string; readonly dark: string };
  readonly usage: string;
}

const tokens = (JSON.parse(readFileSync(join(STYLES_DIR, "tokens.json"), "utf8")) as { color: { tokens: Token[] } }).color.tokens;
const THEMES = ["light", "dark"] as const;
const COLORS = [1, 2, 3, 4, 5, 6];
const BACKGROUNDS = COLORS.map((n) => `sticky-${n}`);
const STRONG = COLORS.map((n) => `sticky-${n}-strong`);
const ALL = [...BACKGROUNDS, ...STRONG, "sticky-control"];
/** AC-20: màu sticky không được trùng token mang nghĩa khác. */
const RESERVED = tokens.map((t) => t.name).filter((n) => n.startsWith("status-") || ["ai", "ai-soft", "shu", "ja-surface"].includes(n));

function token(name: string): Token {
  const found = tokens.find((t) => t.name === name);
  if (!found) throw new Error(`thiếu token ${name}`);
  return found;
}

/** Độ sáng tương đối WCAG 2.x của màu `#rrggbb`. */
function luminance(hex: string): number {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(`không phải #rrggbb: ${hex}`);
  const [r, g, b] = m.slice(1).map((h) => {
    const c = Number.parseInt(h, 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string, theme: "light" | "dark"): number {
  const [hi, lo] = [luminance(token(a).value[theme]), luminance(token(b).value[theme])].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Các cặp dưới ngưỡng `min`, để lỗi nói rõ cặp nào. */
const below = (fgs: string[], bgs: string[], min: number): string[] =>
  THEMES.flatMap((theme) => fgs.flatMap((fg) => bgs.filter((bg) => contrast(fg, bg, theme) < min).map((bg) => `${theme}: ${fg} trên ${bg} = ${contrast(fg, bg, theme).toFixed(2)}`)));

describe("145 AC-20 màu sticky", () => {
  it("chữ chính và chữ phụ trên từng màu nền đạt 4.5:1 ở cả hai theme", () => {
    expect(below(["ink", "ink-muted"], BACKGROUNDS, 4.5)).toEqual([]);
  });

  it("viền ô nhập đạt 3:1 trên mọi nền sticky và trên nền ô ghi nhanh", () => {
    expect(below(["sticky-control"], [...BACKGROUNDS, "bg"], 3)).toEqual([]);
  });

  it("không màu nào trùng giá trị với token trạng thái, --ai, --ai-soft, --shu, --ja-surface", () => {
    expect(RESERVED.length).toBeGreaterThan(8);
    const clashes = THEMES.flatMap((theme) =>
      ALL.flatMap((name) => RESERVED.filter((r) => token(r).value[theme].toLowerCase() === token(name).value[theme].toLowerCase()).map((r) => `${theme}: ${name} = ${r}`)),
    );
    expect(clashes).toEqual([]);
  });

  it("sáu màu khác nhau ở mỗi theme", () => {
    for (const theme of THEMES) for (const group of [BACKGROUNDS, STRONG]) expect(new Set(group.map((n) => token(n).value[theme])).size).toBe(6);
  });

  it("trên -strong chỉ dùng --ink: --ink đạt 4.5:1, --ink-muted thì không, và token ghi rõ luật", () => {
    expect(below(["ink"], STRONG, 4.5)).toEqual([]);
    expect(below(["ink-muted"], STRONG, 4.5).length).toBeGreaterThan(0);
    for (const name of STRONG) expect(token(name).usage, name).toContain("chỉ dùng chữ --ink");
  });
});
