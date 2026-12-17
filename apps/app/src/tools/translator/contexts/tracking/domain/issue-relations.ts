import type { RelatedIssueRef, ScanRelations } from "../../../shared/ports/github-gateway.port.ts";

export type { RelatedIssueRef };

/**
 * Quan hệ cha/con của issue (054a, ADR-0058): Sub-issues gốc của GitHub theo lần quét thành công gần nhất (lấy mốc hoặc chu kỳ
 * thường). Dạng lưu = dạng quét: `parent` null = không có cha (hoặc cha không đọc được); `subIssues.nodes` theo thứ tự GitHub,
 * `null` = con không đọc được. Vắng (không có bản lưu) = chưa quan sát.
 */
export type IssueRelations = ScanRelations;
