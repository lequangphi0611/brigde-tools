import { sortNewestFirst } from "../domain/visibility.ts";
import type { WhatsNewBatch } from "../domain/whats-new.ts";
import type { WhatsNewBatchSource, WhatsNewSourceProblem } from "./whats-new-batch-source.port.ts";

/** Một file đợt bị bỏ: tên file và đường dẫn trường lỗi (không giá trị, không câu chữ). */
export interface WhatsNewInvalidBatchFile {
  readonly file: string;
  readonly fields: readonly string[];
}

/** Kết quả một lần nạp đợt (125, D-1): số đợt phát hành, số đợt bỏ qua (`publish: false`), file lỗi, thư mục không đọc được. */
export interface WhatsNewLoadReport {
  readonly published: number;
  readonly skipped: number;
  readonly invalid: readonly WhatsNewInvalidBatchFile[];
  readonly unreadable: boolean;
}

/** Thư mục đợt không đọc được (quy ước của port). */
const DIR = ".";
const INVALID_JSON = "invalid_json";
const UNREADABLE = "unreadable";

/** Đường dẫn trường của một vấn đề: phần trước `": "`; mã trơn `invalid_json` giữ nguyên; mã trơn khác = không đọc được file. */
function fieldOf(problem: string): string {
  const i = problem.indexOf(": ");
  if (i >= 0) return problem.slice(0, i);
  return problem === INVALID_JSON ? INVALID_JSON : UNREADABLE;
}

function invalidFileOf(p: WhatsNewSourceProblem): WhatsNewInvalidBatchFile {
  const fields = [...new Set(p.problems.map(fieldOf))];
  return { file: p.file, fields: fields.length > 0 ? fields : [UNREADABLE] };
}

/**
 * Danh sách Đợt phát hành trong bộ nhớ (125, D-1; ADR-0059 mục 7). `load()` đọc nguồn một lần lúc lắp ráp (harness gọi lại để mô
 * phỏng khởi động), giữ chỉ đợt `publish: true` đã sắp "mới nhất trên". File lỗi bị bỏ, đợt khác vẫn dùng; không bao giờ ném.
 * Không ghi log (dòng `[whats-new]` dựng từ báo cáo ở `whats-new-line.ts`, composition root in).
 */
export class WhatsNewCatalog {
  private batches: readonly WhatsNewBatch[] = [];

  constructor(private readonly source: WhatsNewBatchSource) {}

  load(): WhatsNewLoadReport {
    let read;
    try {
      read = this.source.read();
    } catch {
      this.batches = [];
      return { published: 0, skipped: 0, invalid: [], unreadable: true };
    }
    const published = read.batches.filter((b) => b.publish);
    this.batches = sortNewestFirst(published);
    return {
      published: published.length,
      skipped: read.batches.length - published.length,
      invalid: read.problems.filter((p) => p.file !== DIR).map(invalidFileOf),
      unreadable: read.problems.some((p) => p.file === DIR),
    };
  }

  /** Đợt phát hành của lần nạp gần nhất, mới nhất trên. Chưa nạp → rỗng. */
  published(): readonly WhatsNewBatch[] {
    return this.batches;
  }
}
