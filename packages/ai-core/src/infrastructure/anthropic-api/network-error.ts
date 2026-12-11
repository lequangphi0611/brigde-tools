/** Phân loại lỗi mạng (064, G18). Thuần: chỉ đọc `code` kiểu chuỗi và tên lớp lỗi, không bao giờ trả `message`. */

export type NetworkFailureKind =
  | "tls_untrusted"
  | "tls_hostname"
  | "tls_expired"
  | "dns"
  | "refused"
  | "reset"
  | "timeout"
  | "network";

export interface NetworkFailure {
  kind: NetworkFailureKind;
  /** Mã Node (`ENOTFOUND`…) hoặc `other`; `null` khi chỉ có tên lớp lỗi. */
  cause: string | null;
}

const CODE_KIND: Record<string, NetworkFailureKind> = {
  SELF_SIGNED_CERT_IN_CHAIN: "tls_untrusted",
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: "tls_untrusted",
  UNABLE_TO_GET_ISSUER_CERT_LOCALLY: "tls_untrusted",
  UNABLE_TO_GET_ISSUER_CERT: "tls_untrusted",
  DEPTH_ZERO_SELF_SIGNED_CERT: "tls_untrusted",
  ERR_TLS_CERT_ALTNAME_INVALID: "tls_hostname",
  CERT_HAS_EXPIRED: "tls_expired",
  CERT_NOT_YET_VALID: "tls_expired",
  ENOTFOUND: "dns",
  EAI_AGAIN: "dns",
  ECONNREFUSED: "refused",
  ECONNRESET: "reset",
  UND_ERR_SOCKET: "reset",
  ETIMEDOUT: "timeout",
  UND_ERR_CONNECT_TIMEOUT: "timeout",
};

const SAFE_CODE = /^[A-Z][A-Z0-9_]{1,40}$/;
const MAX_DEPTH = 5;

/** Gợi ý cố định cho mỗi `kind` (chỉ tên biến/cờ, không giá trị). */
export const NETWORK_HINTS: Record<NetworkFailureKind, string> = {
  tls_untrusted:
    "CA noi bo: dat NODE_EXTRA_CA_CERTS=<file .pem cua CA cong ty>, hoac bat kho chung chi he thong cua Node (--use-system-ca qua NODE_OPTIONS hoac NODE_USE_SYSTEM_CA=1; can kiem chung tren Node cua may bang node --help)",
  tls_hostname: "Host trong base URL khong khop chung chi: dung dung ten mien cua chung chi",
  tls_expired: "Chung chi het han hoac chua hieu luc: kiem dong ho may, bao ben van hanh LiteLLM",
  dns: "Khong phan giai duoc host: kiem ten host, VPN",
  refused: "Khong co dich vu o cong do: kiem cong, VPN",
  reset: "Ket noi bi cat: co the proxy cong ty chan; xem HTTPS_PROXY va NODE_USE_ENV_PROXY",
  timeout:
    "Co the phai di qua proxy: dat HTTPS_PROXY va NODE_USE_ENV_PROXY=1 (fetch cua Node khong tu dung bien proxy; can kiem chung tren Node cua may), hoac NO_PROXY neu host noi bo khong di proxy",
  network: "Xem NODE_EXTRA_CA_CERTS, NODE_USE_SYSTEM_CA, HTTPS_PROXY, NODE_USE_ENV_PROXY, NO_PROXY",
};

function className(e: unknown): string {
  return typeof e === "object" && e !== null ? ((e as { constructor?: { name?: unknown } }).constructor?.name as string | undefined) ?? "" : "";
}

export function classifyNetworkError(error: unknown): NetworkFailure {
  let timeoutClass = false;
  let firstOther: string | null = null;
  let cur: unknown = error;
  for (let depth = 0; depth < MAX_DEPTH && cur !== null && typeof cur === "object"; depth++) {
    if (className(cur) === "APIConnectionTimeoutError") timeoutClass = true;
    const code = (cur as { code?: unknown }).code;
    if (typeof code === "string") {
      const kind = CODE_KIND[code];
      if (kind !== undefined) return { kind, cause: code };
      if (firstOther === null) firstOther = SAFE_CODE.test(code) ? code : "other";
    }
    cur = (cur as { cause?: unknown }).cause;
  }
  if (timeoutClass) return { kind: "timeout", cause: null };
  return { kind: "network", cause: firstOther ?? "other" };
}
