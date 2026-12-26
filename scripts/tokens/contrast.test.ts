import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error — module .mjs không có khai báo kiểu
import { STYLES_DIR } from "./tokens-css.mjs";

interface Token {
  readonly name: string;
  readonly value: { readonly light: string; readonly dark: string };
}

const tokens = (JSON.parse(readFileSync(join(STYLES_DIR, "tokens.json"), "utf8")) as { color: { tokens: Token[] } }).color.tokens;
const THEMES = ["light", "dark"] as const;
type Theme = (typeof THEMES)[number];

function value(name: string, theme: Theme): string {
  const found = tokens.find((t) => t.name === name);
  if (!found) throw new Error(`thiếu token ${name}`);
  return found.value[theme];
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

function contrast(a: string, b: string, theme: Theme): number {
  const [hi, lo] = [luminance(value(a, theme)), luminance(value(b, theme))].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Các cặp dưới ngưỡng `min`, để lỗi nói rõ cặp nào. */
const below = (fgs: readonly string[], bgs: readonly string[], min: number): string[] =>
  THEMES.flatMap((theme) => fgs.flatMap((fg) => bgs.filter((bg) => contrast(fg, bg, theme) < min).map((bg) => `${theme}: ${fg} trên ${bg} = ${contrast(fg, bg, theme).toFixed(2)}`)));

describe("192 N1 tương phản token", () => {
  it("chữ chính, chữ phụ và link trên nền trang, thanh công cụ, hàng đang chọn đạt 4.5:1", () => {
    expect(below(["ink", "ink-muted", "ai"], ["bg", "surface-1", "surface-2"], 4.5)).toEqual([]);
    expect(below(["ink", "ai"], ["ai-soft"], 4.5)).toEqual([]);
    expect(below(["on-ai"], ["ai", "status-failed"], 4.5)).toEqual([]);
  });

  it("chữ trên khung chàm đạt 4.5:1, kể cả mục đang rê chuột và đang mở", () => {
    expect(below(["nav-ink", "nav-ink-muted"], ["nav-bg", "nav-hover"], 4.5)).toEqual([]);
    expect(below(["nav-ink"], ["nav-active", "nav-border"], 4.5)).toEqual([]);
    expect(below(["nav-alert-ink"], ["nav-alert"], 4.5)).toEqual([]);
  });

  it("rê chuột và đang mở là hai nền khác nhau, cùng khác nền menu", () => {
    for (const theme of THEMES) expect(new Set(["nav-bg", "nav-hover", "nav-active"].map((n) => value(n, theme))).size).toBe(3);
  });

  it("viền ô nhập đạt 3:1 trên nền trang", () => {
    expect(below(["border-strong"], ["bg"], 3)).toEqual([]);
  });
});
