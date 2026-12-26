import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

/**
 * Trần dung lượng web phải tải ở lần mở đầu tiên (kB gzip, 1 kB = 1000 byte), ADR-0074.
 * Đo ngày 2026-12-26 (sau story 192): JS 551, CSS 32; trần cao hơn khoảng 5%. Vượt trần → tách phần nặng ra tải sau, hoặc nâng trần trong PR kèm lý do.
 */
export const FIRST_LOAD_BUDGET_KB = { js: 580, css: 34 } as const;

export type AssetKind = keyof typeof FIRST_LOAD_BUDGET_KB;

/** File JS/CSS mà `index.html` tải ngay (script, modulepreload, stylesheet); chunk tải sau không tính. */
export function firstLoadAssets(html: string): string[] {
  const urls = [...html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+)"/g)].map((m) => m[1] ?? "");
  return [...new Set(urls.filter((u) => /\.(js|css)$/.test(u)).map((u) => u.replace(/^\//, "")))];
}

export function firstLoadKb(distDir: string): Record<AssetKind, number> {
  const total = { js: 0, css: 0 };
  for (const file of firstLoadAssets(readFileSync(join(distDir, "index.html"), "utf8"))) {
    total[file.endsWith(".js") ? "js" : "css"] += gzipSync(readFileSync(join(distDir, file))).length / 1000;
  }
  return total;
}

/** Mỗi loại một dòng; `ok: false` khi vượt trần, hoặc không thấy file nào (index.html đổi dạng thì không được xanh rỗng). */
export function bundleReport(sizes: Record<AssetKind, number>): { ok: boolean; lines: string[] } {
  const kinds = Object.keys(FIRST_LOAD_BUDGET_KB) as AssetKind[];
  const bad = (k: AssetKind) => sizes[k] === 0 || sizes[k] > FIRST_LOAD_BUDGET_KB[k];
  return {
    ok: !kinds.some(bad),
    lines: kinds.map((k) => `[bundle] ${bad(k) ? "FAIL" : "OK"} ${k}=${sizes[k].toFixed(1)}kB gzip, trần ${FIRST_LOAD_BUDGET_KB[k]}kB`),
  };
}
