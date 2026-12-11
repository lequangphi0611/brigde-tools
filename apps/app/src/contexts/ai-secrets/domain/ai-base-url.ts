/** Base URL https của LiteLLM do app giữ (067, D-3). Hàm thuần, không I/O. */

export type AiBaseUrlRejection = "empty" | "too_long" | "has_query" | "has_fragment" | "not_absolute" | "not_https" | "has_credentials" | "v1_suffix";

export type ParsedAiBaseUrl = { readonly ok: true; readonly url: string } | { readonly ok: false; readonly reason: AiBaseUrlRejection };

const MAX_LENGTH = 2048;

/** Kiểm theo thứ tự D-3, trả lý do đầu tiên gặp. Hợp lệ → URL chuẩn hoá (`new URL(s).href` bỏ `/` cuối), giống `normalizeUrl` của litellm-check. */
export function parseAiBaseUrl(raw: string): ParsedAiBaseUrl {
  const s = raw.trim();
  if (s === "") return { ok: false, reason: "empty" };
  if (s.length > MAX_LENGTH) return { ok: false, reason: "too_long" };
  if (s.includes("?")) return { ok: false, reason: "has_query" };
  if (s.includes("#")) return { ok: false, reason: "has_fragment" };
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return { ok: false, reason: "not_absolute" };
  }
  if (u.host === "") return { ok: false, reason: "not_absolute" };
  if (u.protocol !== "https:") return { ok: false, reason: "not_https" };
  if (u.username !== "" || u.password !== "") return { ok: false, reason: "has_credentials" };
  if (/(^|\/)v1$/.test(u.pathname.replace(/\/+$/, ""))) return { ok: false, reason: "v1_suffix" };
  return { ok: true, url: u.href.replace(/\/$/, "") };
}

/** `https://` + 2 ký tự đầu + `…` + 2 ký tự cuối của host (host ≥ 8 ký tự), ngắn hơn: `https://…`. Không cổng, không path. */
export function maskAiBaseUrl(url: string): string {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return "https://…";
  }
  return host.length >= 8 ? `https://${host.slice(0, 2)}…${host.slice(-2)}` : "https://…";
}
