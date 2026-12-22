/**
 * Kiểm đủ nháp (G4; 128, ADR-0059 mục 18): mọi story ✅ (roadmap chung + roadmap tool) ngoài tập miễn đóng băng phải có
 * `whats-new.json` (có ghi chú hoặc "không có note") trong thư mục spec cùng số. Hàm thuần; đọc file ở `infrastructure/`.
 */

/** Mốc epic (G4 "kể từ khi epic chạy"): chặn trên của tập miễn, mọi số miễn < mốc này. */
export const WHATS_NEW_COVERAGE_START = 122;

/**
 * Tập miễn đóng băng (128, D-1): đúng 96 story đã ✅ lúc bật kiểm G4, tất cả < 122. Không thêm số: muốn "miễn" một story
 * mới thì viết nháp `noNote` kèm lý do.
 */
export const WHATS_NEW_EXEMPT_STORIES: readonly string[] = Object.freeze(
  (
    "001 002 003 003b 004 005a 005b 005c 006 006b 006c 007 007a 008 009 010 011 013a 013b 020a 020b 022 023 024 026 027 028a 028b " +
    "029 030 031 032 033 048 049 051 052 053 054a 054b 057 058 059 060 061 062 063 064 066 067 068 069 070 071 072 073 082 083 084 " +
    "087 088 089 090 091 092 093 093b 094 095 096 097 098 099 100 101 102 103 104 105 106 107 108 109 110 111 112 113 114 115 116 " +
    "117 118 119 120a 120b 121"
  ).split(" "),
);

const FENCE = /^\s*```/;
const DONE_CELL = /^(\d{3}[a-z]?)\s*✅$/;

/**
 * Số story ✅ của một file roadmap (128, D-2): dòng bảng (bắt đầu `|` sau khoảng trắng đầu) có ô đầu dạng `<số story> ✅`
 * (khoảng trắng giữa tuỳ ý). Bỏ qua dòng trong khối code rào, ô đầu không phải số story, ✅ ở ô khác hay trong câu văn.
 * Theo thứ tự xuất hiện, bỏ trùng.
 */
export function doneStoriesIn(markdown: string): string[] {
  const done: string[] = [];
  let fenced = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (FENCE.test(line)) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    const row = line.trimStart();
    if (!row.startsWith("|")) continue;
    const end = row.indexOf("|", 1);
    if (end < 0) continue;
    const story = DONE_CELL.exec(row.slice(1, end).trim())?.[1];
    if (story !== undefined && !done.includes(story)) done.push(story);
  }
  return done;
}

const byString = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Story ✅ thiếu nháp (128, D-3): ✅, không nằm trong `exempt`, không có trong `storiesWithDraftFile` (so chuỗi chính xác,
 * `120a` ≠ `120`). Sắp tăng dần theo chuỗi, bỏ trùng.
 */
export function storiesMissingDraft(done: readonly string[], storiesWithDraftFile: ReadonlySet<string>, exempt: readonly string[]): string[] {
  const skip = new Set(exempt);
  return [...new Set(done)].filter((s) => !skip.has(s) && !storiesWithDraftFile.has(s)).sort(byString);
}
