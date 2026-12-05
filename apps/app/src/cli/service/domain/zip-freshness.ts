/** Phần của `build-info.json` bản đang chạy mà deploy cần (020b); khoá khác bị bỏ qua. */
export interface CurrentBuildSource {
  /** ISO UTC lúc dựng (bản cài bằng 020a chỉ có trường này). */
  readonly builtAt: string | null;
  readonly source: { readonly sha256: string; readonly downloadedAt: string } | null;
}

export function parseCurrentBuildSource(text: string | null): CurrentBuildSource | null {
  if (text === null) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^﻿/, ""));
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const builtAt = typeof r["builtAt"] === "string" && !Number.isNaN(Date.parse(r["builtAt"])) ? r["builtAt"] : null;
  const s = r["source"];
  let source: CurrentBuildSource["source"] = null;
  if (typeof s === "object" && s !== null && !Array.isArray(s)) {
    const { sha256, downloadedAt } = s as Record<string, unknown>;
    if (typeof sha256 === "string" && typeof downloadedAt === "string" && !Number.isNaN(Date.parse(downloadedAt))) source = { sha256, downloadedAt };
  }
  return builtAt === null && source === null ? null : { builtAt, source };
}

export type ZipFreshness =
  | { readonly result: "ok" }
  | { readonly result: "already_deployed" }
  | { readonly result: "older"; readonly currentDownloadedAt: string }
  | { readonly result: "unknown" };

/**
 * AC-4: cùng sha256 → already_deployed; mtime zip không muộn hơn `source.downloadedAt` (fallback `builtAt`) → older;
 * không có thông tin bản đang chạy → unknown (vẫn tiếp tục, có WARN).
 */
export function zipFreshness(zip: { readonly sha256: string; readonly mtimeMs: number }, current: CurrentBuildSource | null): ZipFreshness {
  if (current === null) return { result: "unknown" };
  if (current.source && current.source.sha256 === zip.sha256) return { result: "already_deployed" };
  const reference = current.source?.downloadedAt ?? current.builtAt;
  if (reference === null) return { result: "unknown" };
  return zip.mtimeMs <= Date.parse(reference) ? { result: "older", currentDownloadedAt: reference } : { result: "ok" };
}
