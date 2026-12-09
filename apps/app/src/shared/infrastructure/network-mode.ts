/**
 * Chế độ mạng của app (032, ADR-0038): kernel kỹ thuật thuần, không thuộc context nào.
 * `loopback` (mặc định): chỉ nhận `localhost`; `lan`: thêm các host admin khai trong `config.json` (`lan.hosts`).
 */
export type NetworkMode = { readonly kind: "loopback" } | { readonly kind: "lan"; readonly hosts: readonly string[] };

export const LOOPBACK_MODE: NetworkMode = { kind: "loopback" };

/** Host loopback luôn được phép (ADR-0014). IPv6 giữ cả dấu ngoặc như trong header Host. */
export const LOOPBACK_HOSTNAMES: readonly string[] = ["localhost", "127.0.0.1", "[::1]"];

export const MAX_LAN_HOSTS = 10;

/** Phần hostname (chữ thường) của header Host, bỏ cổng. */
export function hostnameOf(hostHeader: string): string {
  const h = hostHeader.trim().toLowerCase();
  // Host trùng bị gộp thành "a, b": không phải một hostname hợp lệ.
  if (/[,\s]/.test(h)) return "";
  if (h.startsWith("[")) {
    const end = h.indexOf("]");
    return end === -1 ? h : h.slice(0, end + 1);
  }
  const colon = h.indexOf(":");
  return colon === -1 ? h : h.slice(0, colon);
}

/** So khớp chính xác (không hậu tố, không wildcard, không kiểm cổng). */
export function isAllowedHost(hostHeader: string, mode: NetworkMode): boolean {
  const name = hostnameOf(hostHeader);
  if (LOOPBACK_HOSTNAMES.includes(name)) return true;
  return mode.kind === "lan" && mode.hosts.includes(name);
}

/** Địa chỉ bind: `0.0.0.0` gồm cả loopback nên probe/toast/`/setup` không đổi (ADR-0038). */
export function bindAddressOf(mode: NetworkMode): "127.0.0.1" | "0.0.0.0" {
  return mode.kind === "lan" ? "0.0.0.0" : "127.0.0.1";
}

const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

function isIpv4(s: string): boolean {
  const parts = s.split(".");
  return parts.length === 4 && parts.every((p) => /^(0|[1-9]\d{0,2})$/.test(p) && Number(p) <= 255);
}

/** Chuẩn hoá (trim, chữ thường) rồi kiểm một host LAN; `null` nếu không hợp lệ. */
export function normalizeLanHost(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().toLowerCase();
  if (s === "" || s.length > 253) return null;
  if (/^[0-9.]+$/.test(s)) {
    if (!isIpv4(s)) return null;
    if (s.startsWith("127.") || s === "0.0.0.0" || s === "255.255.255.255") return null;
    return s;
  }
  if (s === "localhost" || s.endsWith(".localhost")) return null;
  if (!s.split(".").every((l) => LABEL.test(l))) return null;
  return s;
}

export type LanHostsResult = { readonly ok: true; readonly hosts: readonly string[] } | { readonly ok: false; readonly field: "hosts" | `hosts.${number}` };

/** Kiểm mảng host (D-1): chuẩn hoá, từ chối phần tử sai/trùng, tối đa `MAX_LAN_HOSTS`. Không kiểm "không rỗng". */
export function parseLanHosts(raw: unknown): LanHostsResult {
  if (!Array.isArray(raw) || raw.length > MAX_LAN_HOSTS) return { ok: false, field: "hosts" };
  const hosts: string[] = [];
  for (const [i, item] of raw.entries()) {
    const h = normalizeLanHost(item);
    if (h === null || hosts.includes(h)) return { ok: false, field: `hosts.${i}` };
    hosts.push(h);
  }
  return { ok: true, hosts };
}

export type LanConfigResult = { readonly ok: true; readonly mode: NetworkMode } | { readonly ok: false; readonly field: string };

/** Đọc khoá `lan` của `config.json` (D-1). Thiếu khoá → loopback. Lỗi chỉ trả đường dẫn field. */
export function parseLanConfig(raw: unknown): LanConfigResult {
  if (raw === undefined) return { ok: true, mode: LOOPBACK_MODE };
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return { ok: false, field: "lan" };
  const { enabled, hosts } = raw as { enabled?: unknown; hosts?: unknown };
  if (enabled !== undefined && typeof enabled !== "boolean") return { ok: false, field: "lan.enabled" };
  const parsed = hosts === undefined ? ({ ok: true, hosts: [] } as const) : parseLanHosts(hosts);
  if (!parsed.ok) return { ok: false, field: `lan.${parsed.field}` };
  if (enabled !== true) return { ok: true, mode: LOOPBACK_MODE };
  if (parsed.hosts.length === 0) return { ok: false, field: "lan.hosts" };
  return { ok: true, mode: { kind: "lan", hosts: parsed.hosts } };
}

/** Hai địa chỉ app từ một nguồn (D-5): `local` cho toast, `share` cho link mời. */
export interface AppAddresses {
  local(): string;
  share(): string;
}

export function createAppAddresses(mode: () => NetworkMode, port: number): AppAddresses {
  const local = () => `http://localhost:${port}`;
  return {
    local,
    share: () => {
      const m = mode();
      return m.kind === "lan" && m.hosts[0] !== undefined ? `http://${m.hosts[0]}:${port}` : local();
    },
  };
}
