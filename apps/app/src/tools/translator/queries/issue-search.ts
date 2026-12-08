/**
 * Tìm issue (010, ADR-0024): quy tắc hiển thị/tìm ở tầng query, dùng chung Inbox và Backlog. Hàm thuần, không I/O.
 * Chuẩn hoá: NFKC rồi `toLowerCase()`, khoảng trắng liên tiếp coi như một; không bỏ dấu, không gộp kana.
 */
export type IssueSearch =
  | { readonly kind: "number"; readonly number: number }
  | { readonly kind: "repoNumber"; readonly repo: string; readonly number: number }
  | { readonly kind: "numberOrText"; readonly number: number; readonly fragments: readonly string[] }
  | { readonly kind: "text"; readonly fragments: readonly string[] };

export interface IssueSearchRow {
  readonly repo: string | null;
  readonly number: number | null;
  /** Title gốc tiếng Nhật và/hoặc bản dịch title hiện có. */
  readonly titles: readonly string[];
}

export interface IssueSearchMatch {
  readonly matched: boolean;
  /** Chỉ true với dạng "số hoặc chữ" khi khớp theo số issue (để xếp trước). */
  readonly byNumber: boolean;
}

export function normalizeSearchText(s: string): string {
  return s.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

const NUMBER_ONLY = /^#(\d{1,9})$/;
const REPO_NUMBER = /^([a-z0-9_.-]+\/[a-z0-9_.-]+)#(\d{1,9})$/;
const DIGITS_ONLY = /^(\d{1,9})$/;

/** Từ khoá thô → `IssueSearch`; rỗng hoặc chỉ khoảng trắng → `null` (không tìm). */
export function parseIssueSearch(raw: string): IssueSearch | null {
  const q = normalizeSearchText(raw);
  if (q === "") return null;
  const byNumber = NUMBER_ONLY.exec(q);
  if (byNumber) return { kind: "number", number: Number(byNumber[1]) };
  const byRepo = REPO_NUMBER.exec(q);
  if (byRepo) return { kind: "repoNumber", repo: byRepo[1]!, number: Number(byRepo[2]) };
  const fragments = q.split(" ");
  const digits = DIGITS_ONLY.exec(q);
  if (digits) return { kind: "numberOrText", number: Number(digits[1]), fragments };
  return { kind: "text", fragments };
}

export function matchIssueSearch(search: IssueSearch, row: IssueSearchRow): IssueSearchMatch {
  const no = { matched: false, byNumber: false };
  switch (search.kind) {
    case "number":
      return row.number === search.number ? { matched: true, byNumber: false } : no;
    case "repoNumber":
      return row.number === search.number && row.repo !== null && normalizeSearchText(row.repo) === search.repo ? { matched: true, byNumber: false } : no;
    case "numberOrText":
      if (row.number === search.number) return { matched: true, byNumber: true };
      return matchText(search.fragments, row) ? { matched: true, byNumber: false } : no;
    case "text":
      return matchText(search.fragments, row) ? { matched: true, byNumber: false } : no;
  }
}

function matchText(fragments: readonly string[], row: IssueSearchRow): boolean {
  if (row.titles.length === 0) return false;
  const haystack = row.titles.map(normalizeSearchText).join("\n");
  return fragments.every((f) => haystack.includes(f));
}
