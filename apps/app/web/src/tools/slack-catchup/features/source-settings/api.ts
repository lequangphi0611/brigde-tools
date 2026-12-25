import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";
import { parseSettings, removeOutcomeOf, type RemoveOutcome } from "./source-settings-logic.ts";

/** `SettingsView` của `/api/slack-catchup/admin/*` (173b; khai báo lại, web không import server). Chỉ giữ trường trang dùng. */
export interface WorkspaceDto {
  readonly id: number;
  readonly name: string;
  readonly host: string;
  /** Số người đang có token lưu ở workspace này (178). */
  readonly connections: number;
  /** Có memo đang chạy đọc channel ở đây (178). */
  readonly memoRunning: boolean;
}

export type GatewayStatus = "no_gateway" | "not_confirmed" | "changed" | "confirmed";

export interface GatewayDto {
  readonly status: GatewayStatus;
  /** `null` khi `no_gateway`. */
  readonly current: { readonly fingerprint: string; readonly maskedBaseUrl: string } | null;
  readonly confirmed: { readonly fingerprint: string; readonly confirmedAt: string } | null;
}

export interface SettingsDto {
  readonly domain: string | null;
  /** Theo thứ tự thêm. */
  readonly workspaces: readonly WorkspaceDto[];
  readonly gateway: GatewayDto;
}

export const sourceSettingsQueryKey = ["slack-catchup", "source-settings"] as const;

const BASE = "/api/slack-catchup/admin";

export async function fetchSourceSettings(signal?: AbortSignal): Promise<FetchResult<SettingsDto>> {
  const result = await getJson(`${BASE}/settings`, signal, parseSettings);
  if (result.kind !== "ok") return result;
  return result.data === null ? { kind: "error" } : { kind: "ok", data: result.data };
}

/** Lỗi của lời gọi ghi: `code` là mã `error` của server; `"network"` khi mạng, 5xx hoặc thân hỏng. */
export class CatchupCallError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(`slack catchup settings ${code}`);
    this.code = code;
  }
}

/** Lời gọi ghi luôn gửi JSON (415 nếu thiếu). */
const request = (method: "PUT" | "POST" | "DELETE", path: string, body: unknown): Promise<Response> =>
  fetch(`${BASE}${path}`, { method, headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });

async function send(method: "PUT" | "POST", path: string, body: unknown): Promise<SettingsDto> {
  let res: Response;
  try {
    res = await request(method, path, body);
  } catch {
    throw new CatchupCallError("network");
  }
  const json: unknown = await res.json().catch(() => null);
  if (res.ok) {
    const view = parseSettings(json);
    if (view === null) throw new CatchupCallError("network");
    return view;
  }
  const code = typeof json === "object" && json !== null ? (json as { error?: unknown }).error : undefined;
  throw new CatchupCallError(typeof code === "string" && res.status < 500 ? code : "network");
}

export const putDomain = (domain: string): Promise<SettingsDto> => send("PUT", "/domain", { domain });
export const postWorkspace = (name: string, host: string): Promise<SettingsDto> => send("POST", "/workspaces", { name, host });
export const putGatewayConfirmation = (fingerprint: string): Promise<SettingsDto> => send("PUT", "/gateway-confirmation", { fingerprint });

export interface RemoveResult {
  readonly outcome: RemoveOutcome;
  /** Cấu hình sau khi xoá; `null` khi không xoá được hoặc thân hỏng. */
  readonly view: SettingsDto | null;
}

/** `confirmed` chỉ `true` khi người dùng đang xem hộp đã nói có người kết nối hoặc có memo chạy (178). Không ném. */
export async function deleteWorkspace({ id, confirmed }: { readonly id: number; readonly confirmed: boolean }): Promise<RemoveResult> {
  try {
    const res = await request("DELETE", `/workspaces/${encodeURIComponent(String(id))}`, confirmed ? { confirmed: true } : {});
    const json: unknown = await res.json().catch(() => null);
    const outcome = removeOutcomeOf(res.status, json);
    return { outcome, view: outcome === "removed" ? parseSettings(json) : null };
  } catch {
    return { outcome: "failed", view: null };
  }
}
