export type FetchResult<T> = { readonly kind: "ok"; readonly data: T } | { readonly kind: "not_found" } | { readonly kind: "error" };

/**
 * GET JSON không bao giờ ném: 404 là `not_found`; mọi lỗi khác (mạng, 5xx, JSON hỏng, bị huỷ) là `error`.
 * `pick` chuyển JSON thô sang kiểu DTO của feature.
 */
export async function getJson<T>(url: string, signal: AbortSignal | undefined, pick: (json: unknown) => T): Promise<FetchResult<T>> {
  try {
    const res = await fetch(url, { headers: { accept: "application/json" }, ...(signal ? { signal } : {}) });
    if (res.status === 404) return { kind: "not_found" };
    if (!res.ok) return { kind: "error" };
    return { kind: "ok", data: pick(await res.json()) };
  } catch {
    return { kind: "error" };
  }
}
