import type { RelatedIssueRef, ScanRelations } from "../../../shared/ports/github-gateway.port.ts";

export type { RelatedIssueRef };

/**
 * Quan hệ cha/con của issue (054a, ADR-0058): Sub-issues gốc của GitHub theo lần quét thành công gần nhất (lấy mốc hoặc chu kỳ
 * thường). Dạng lưu = dạng quét: `parent` null = không có cha (hoặc cha không đọc được); `subIssues.nodes` theo thứ tự GitHub,
 * `null` = con không đọc được. Vắng (không có bản lưu) = chưa quan sát.
 */
export type IssueRelations = ScanRelations;

const sameRef = (a: RelatedIssueRef | null, b: RelatedIssueRef | null): boolean =>
  a === null || b === null
    ? a === b
    : a.nodeId === b.nodeId && a.repo === b.repo && a.number === b.number && a.url === b.url && a.title === b.title && a.state === b.state;

/**
 * 054a (D-5): quan hệ đã lưu giống quan hệ vừa quét không: cha (mọi trường), `total`, danh sách con theo thứ tự với mọi trường (kể
 * cả `null`). Chưa lưu (`undefined`) → khác (lần quan sát đầu phải ghi).
 */
export function sameRelations(stored: IssueRelations | undefined, next: IssueRelations): boolean {
  if (stored === undefined) return false;
  if (!sameRef(stored.parent, next.parent) || stored.subIssues.total !== next.subIssues.total) return false;
  const a = stored.subIssues.nodes;
  const b = next.subIssues.nodes;
  return a.length === b.length && a.every((n, i) => sameRef(n, b[i] ?? null));
}
