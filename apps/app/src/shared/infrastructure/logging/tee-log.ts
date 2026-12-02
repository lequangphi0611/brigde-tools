import type { FileLineLog } from "./file-line-log.ts";

/** Ghi mỗi dòng ra stdout (giữ nguyên, không tiền tố) và, nếu có, vào file log (009, AC-25). */
export function createTeeLog(options: { readonly out: (line: string) => void; readonly file?: FileLineLog }): (line: string) => void {
  return (line) => {
    options.out(line);
    options.file?.write(line);
  };
}
