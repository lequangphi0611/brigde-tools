import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";
import { parseCheck, parseView, writeErrorOf, type CheckFailureDto, type CheckResultDto, type ConnectionsDto, type WriteError } from "./slack-connections-logic.ts";

export const slackConnectionsQueryKey = ["slack-catchup", "connections"] as const;

const BASE = "/api/slack-catchup/connections";

export async function fetchConnections(signal?: AbortSignal): Promise<FetchResult<ConnectionsDto>> {
  const result = await getJson(BASE, signal, parseView);
  if (result.kind !== "ok") return result;
  return result.data === null ? { kind: "error" } : { kind: "ok", data: result.data };
}

export type SaveOutcome = { readonly ok: true; readonly view: ConnectionsDto } | { readonly ok: false; readonly code: WriteError; readonly check?: CheckFailureDto };
export type CheckOutcome = { readonly ok: true; readonly view: ConnectionsDto; readonly check: CheckResultDto } | { readonly ok: false; readonly code: WriteError };
export type DeleteOutcome = { readonly ok: true; readonly view: ConnectionsDto } | { readonly ok: false; readonly code: WriteError };

interface Reply {
  readonly status: number;
  readonly json: unknown;
}

/** Không ném: mạng lỗi → `null`. Lời gọi ghi có thân luôn gửi JSON (415 nếu thiếu). */
async function request(method: "PUT" | "POST" | "DELETE", path: string, body?: unknown): Promise<Reply | null> {
  try {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: { accept: "application/json", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const json: unknown = await res.json().catch(() => null);
    return { status: res.status, json };
  } catch {
    return null;
  }
}

const okView = (reply: Reply | null): ConnectionsDto | null => (reply !== null && reply.status === 200 ? parseView(reply.json) : null);

/** Token chỉ nằm trong thân request này. */
export async function putToken(workspaceId: number, token: string): Promise<SaveOutcome> {
  const reply = await request("PUT", `/${workspaceId}`, { token });
  const view = okView(reply);
  if (view !== null) return { ok: true, view };
  const code = writeErrorOf(reply);
  if (code !== "slack_check_failed") return { ok: false, code };
  const check = parseCheck((reply?.json as { check?: unknown } | null)?.check);
  return check === null ? { ok: false, code: "failed" } : { ok: false, code, check };
}

export async function postCheck(workspaceId: number): Promise<CheckOutcome> {
  const reply = await request("POST", `/${workspaceId}/check`, {});
  const view = okView(reply);
  if (view === null) return { ok: false, code: writeErrorOf(reply) };
  const raw = (reply?.json as { check?: { ok?: unknown } }).check;
  if (raw?.ok === true) return { ok: true, view, check: { ok: true } };
  const failure = parseCheck(raw);
  return failure === null ? { ok: false, code: "failed" } : { ok: true, view, check: { ok: false, failure } };
}

export async function deleteToken(workspaceId: number): Promise<DeleteOutcome> {
  const reply = await request("DELETE", `/${workspaceId}`);
  const view = okView(reply);
  return view !== null ? { ok: true, view } : { ok: false, code: writeErrorOf(reply) };
}
