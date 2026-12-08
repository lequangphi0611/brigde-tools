export type ParseIssueUrlResult =
  | { readonly ok: true; readonly repo: string; readonly number: number }
  | { readonly ok: false; readonly reason: "invalid_url" | "wrong_host" | "not_issue_url" };

/** Int32 của GraphQL (`$number: Int!`): lớn hơn thì GitHub từ chối, coi như URL sai. */
const MAX_ISSUE_NUMBER = 2_147_483_647;

const fail = (reason: "invalid_url" | "wrong_host" | "not_issue_url"): ParseIssueUrlResult => ({ ok: false, reason });

/**
 * URL issue GHES: `<scheme>://<host>/<owner>/<repo>/issues/<n>` (cho phép `/` cuối, query, fragment).
 * `host` là `GH_HOST` (có cổng nếu cấu hình có cổng), so không phân biệt hoa thường. Thuần, không I/O.
 */
export function parseIssueUrl(text: string, host: string): ParseIssueUrlResult {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return fail("invalid_url");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return fail("invalid_url");
  if (url.host.toLowerCase() !== host.trim().toLowerCase()) return fail("wrong_host");
  const segments = url.pathname.split("/").slice(1);
  if (segments.at(-1) === "") segments.pop();
  const [owner, repo, kind, rawNumber, ...rest] = segments;
  if (!owner || !repo || kind !== "issues" || rawNumber === undefined) return fail("not_issue_url");
  if (!/^[1-9][0-9]*$/.test(rawNumber)) return fail("invalid_url");
  if (rest.length > 0) return fail("not_issue_url");
  const number = Number(rawNumber);
  if (number > MAX_ISSUE_NUMBER) return fail("invalid_url");
  return { ok: true, repo: `${owner}/${repo}`, number };
}
