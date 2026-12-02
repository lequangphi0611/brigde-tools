/** Nhãn ngắn của issue: `repo#number`, hoặc "Issue" khi chưa biết repo/số. */
export const issueLabel = (issue: { readonly repo: string | null; readonly number: number | null }): string =>
  issue.repo !== null && issue.number !== null ? `${issue.repo}#${issue.number}` : "Issue";
