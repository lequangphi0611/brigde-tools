export interface ParsedProjectRef {
  readonly owner: string;
  readonly ownerType: "org" | "user";
  readonly number: number;
}

export type ParseProjectUrlFailure = "invalid_url" | "wrong_host" | "not_project_url";

export type ParseProjectUrlResult =
  | { readonly ok: true; readonly ref: ParsedProjectRef }
  | { readonly ok: false; readonly reason: ParseProjectUrlFailure };

/** Int32 của GraphQL (`$number: Int!`): lớn hơn thì GitHub từ chối, coi như URL sai. */
const MAX_PROJECT_NUMBER = 2_147_483_647;
const OWNER = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

const fail = (reason: ParseProjectUrlFailure): ParseProjectUrlResult => ({ ok: false, reason });

/**
 * URL project Projects v2 (013b): `<http|https>://<host>/(orgs|users)/<owner>/projects/<n>`, cho phép thêm `/views/<k>`
 * (URL copy từ trình duyệt), `/` cuối, query, fragment. `host` là `GH_HOST` (có cổng nếu cấu hình có cổng), so không
 * phân biệt hoa thường. Thuần, không I/O.
 */
export function parseProjectUrl(text: string, host: string): ParseProjectUrlResult {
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
  const [kind, owner, projects, rawNumber, ...rest] = segments;
  if ((kind !== "orgs" && kind !== "users") || owner === undefined || projects !== "projects" || rawNumber === undefined) return fail("not_project_url");
  if (!OWNER.test(owner)) return fail("invalid_url");
  if (!/^[1-9][0-9]*$/.test(rawNumber)) return fail("invalid_url");
  const number = Number(rawNumber);
  if (number > MAX_PROJECT_NUMBER) return fail("invalid_url");
  if (rest.length > 0) {
    const [views, k, ...more] = rest;
    if (views !== "views" || k === undefined || !/^[0-9]+$/.test(k) || more.length > 0) return fail("not_project_url");
  }
  return { ok: true, ref: { owner, ownerType: kind === "orgs" ? "org" : "user", number } };
}
