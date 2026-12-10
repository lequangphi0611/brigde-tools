import { isPublicClaudeId } from "@app/ai-core/agent-sdk";
import { normalizeUrl } from "./sdk-check-input.ts";

/** G4: danh sách model của LiteLLM bằng `GET <base>/v1/models` (không tốn token). Chỉ trả tên khớp id Claude công khai, còn lại chỉ đếm. */

export interface FetchResponseLike {
  status: number;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
}
export type FetchLike = (
  url: string,
  init: { method: "GET"; headers: Record<string, string>; redirect: "manual"; signal: AbortSignal },
) => Promise<FetchResponseLike>;

export type GatewayModels =
  | { kind: "ok"; status: number; total: number; claudeNames: string[]; other: number; authEnforced: "yes" | "no" | "unknown"; litellm: string }
  | { kind: "warn"; code: string };

const SEMVER = /^\d+\.\d+\.\d+(?:[-+.][A-Za-z0-9.]{1,24})?$/;

async function get(fetchFn: FetchLike, url: string, token: string, timeoutMs: number): Promise<FetchResponseLike> {
  return fetchFn(url, { method: "GET", headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, redirect: "manual", signal: AbortSignal.timeout(timeoutMs) });
}

export async function fetchGatewayModels(deps: { fetch: FetchLike; baseUrl: string; token: string; fakeToken: string; timeoutMs?: number }): Promise<GatewayModels> {
  const url = `${normalizeUrl(deps.baseUrl)}/v1/models`;
  const timeoutMs = deps.timeoutMs ?? 30_000;
  let res: FetchResponseLike;
  try {
    res = await get(deps.fetch, url, deps.token, timeoutMs);
  } catch {
    return { kind: "warn", code: "network" };
  }
  if (res.status < 200 || res.status > 299) return { kind: "warn", code: `http_${Math.floor(res.status)}` };
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return { kind: "warn", code: "bad_output" };
  }
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return { kind: "warn", code: "bad_output" };
  const ids = data.map((d) => (d as { id?: unknown } | null)?.id);
  if (ids.some((i) => typeof i !== "string")) return { kind: "warn", code: "bad_output" };
  const claude = new Set((ids as string[]).filter(isPublicClaudeId));
  const versionHeader = res.headers.get("x-litellm-version");
  const litellm = versionHeader !== null && SEMVER.test(versionHeader.trim()) ? versionHeader.trim() : "unknown";

  let authEnforced: "yes" | "no" | "unknown" = "unknown";
  try {
    const probe = await get(deps.fetch, url, deps.fakeToken, timeoutMs);
    authEnforced = probe.status >= 200 && probe.status <= 299 ? "no" : probe.status === 401 || probe.status === 403 ? "yes" : "unknown";
  } catch {
    /* không kết luận được */
  }
  const claudeNames = [...claude].sort();
  const claudeCount = (ids as string[]).filter(isPublicClaudeId).length;
  return { kind: "ok", status: res.status, total: ids.length, claudeNames, other: ids.length - claudeCount, authEnforced, litellm };
}
