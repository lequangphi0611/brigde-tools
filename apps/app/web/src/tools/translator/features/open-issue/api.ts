import { toErrorCode, type OpenIssueErrorCode } from "./open-issue-error.ts";

export type OpenByUrlResult =
  | { readonly kind: "opened"; readonly issueId: string }
  | { readonly kind: "failed"; readonly code: OpenIssueErrorCode; readonly reason?: string };

/** Một lần mở có thể chờ GitHub (gh tới 60 giây) nên timeout phía web dài hơn (≥ 130 giây, spec 011). */
export const OPEN_BY_URL_TIMEOUT_MS = 135_000;

/** `POST /api/issues/open-by-url`. Không bao giờ ném: lỗi mạng/timeout là `network`, status lạ là `unknown`. */
export async function postOpenByUrl(url: string): Promise<OpenByUrlResult> {
  let res: Response;
  try {
    res = await fetch("/api/issues/open-by-url", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ url }),
      signal: AbortSignal.timeout(OPEN_BY_URL_TIMEOUT_MS),
    });
  } catch {
    return { kind: "failed", code: "network" };
  }
  let json: { issueId?: unknown; error?: unknown; reason?: unknown } = {};
  try {
    json = (await res.json()) as typeof json;
  } catch {
    // body không phải JSON: xử lý theo status
  }
  if (res.ok) return typeof json.issueId === "string" ? { kind: "opened", issueId: json.issueId } : { kind: "failed", code: "unknown" };
  const code = toErrorCode(json.error);
  return typeof json.reason === "string" && code === "github_failed" ? { kind: "failed", code, reason: json.reason } : { kind: "failed", code };
}
