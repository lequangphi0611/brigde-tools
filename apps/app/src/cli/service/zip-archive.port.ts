export type ZipListResult = { readonly ok: true; readonly entries: readonly string[] } | { readonly ok: false; readonly exitCode: number | null };
export type ZipExtractResult = { readonly ok: true } | { readonly ok: false; readonly exitCode: number | null };

/**
 * Port: zip phát hành (adapter thật `WindowsTarZipArchive`: `%SystemRoot%\System32\tar.exe`, không shell, ADR-0027; macOS: `/usr/bin/tar`, 182).
 * `list` = tên các mục (zip tải dở/hỏng → `ok: false`); `extract` bỏ một lớp thư mục gốc, `toDir` phải có sẵn; `sha256` hex của file. Không ném khi tar lỗi.
 */
export interface ZipArchive {
  list(zipFile: string): Promise<ZipListResult>;
  extract(zipFile: string, toDir: string): Promise<ZipExtractResult>;
  sha256(file: string): Promise<string>;
}
