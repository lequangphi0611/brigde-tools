export type Route =
  | { readonly kind: "inbox" }
  | { readonly kind: "issue"; readonly id: string }
  | { readonly kind: "unknown" };

/** Router tối thiểu theo `location.pathname`: `/` và `/issues/<encodeURIComponent(id)>`; mọi đường khác là "unknown". */
export function parseRoute(pathname: string): Route {
  if (pathname === "/") return { kind: "inbox" };
  const m = /^\/issues\/([^/]+)$/.exec(pathname);
  if (!m?.[1]) return { kind: "unknown" };
  try {
    return { kind: "issue", id: decodeURIComponent(m[1]) };
  } catch {
    return { kind: "unknown" };
  }
}

export const issuePath = (id: string): string => `/issues/${encodeURIComponent(id)}`;
