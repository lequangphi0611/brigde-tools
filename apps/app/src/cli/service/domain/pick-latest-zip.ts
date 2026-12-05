export interface DownloadEntry {
  readonly name: string;
  readonly isFile: boolean;
  readonly mtimeMs: number;
}

const ZIP_NAME = /^brigde-tools.*\.zip$/i;

/** AC-1: file thường khớp `brigde-tools*.zip` (không phân biệt hoa thường) có mtime lớn nhất; null nếu không có. */
export function pickLatestZip(entries: readonly DownloadEntry[]): string | null {
  let best: DownloadEntry | null = null;
  for (const e of entries) {
    if (!e.isFile || !ZIP_NAME.test(e.name)) continue;
    if (best === null || e.mtimeMs > best.mtimeMs) best = e;
  }
  return best?.name ?? null;
}
