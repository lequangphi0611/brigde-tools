import { getJson, type FetchResult } from "../../../shared/api/get-json.ts";

/** DTO khai báo lại từ `/api/admin/*` (khớp server; web không import server). */
export type InviteStatus = "active" | "stopped" | "expired";

export interface InviteProjectDto {
  readonly id: string;
  readonly title: string | null;
  readonly ref: string;
  readonly tracked: boolean;
}

export interface InviteDto {
  readonly id: number;
  readonly status: InviteStatus;
  /** Chỉ có khi `status = "active"`. */
  readonly url: string | null;
  readonly tools: ReadonlyArray<{ readonly tool: string; readonly projects?: readonly InviteProjectDto[] }>;
  readonly createdAt: string;
  readonly createdBy: string | null;
  readonly expiresAt: string | null;
  readonly stoppedAt: string | null;
  /** Số tài khoản đã tạo qua link này (059). */
  readonly joinedCount: number;
}

export interface GrantableToolDto {
  readonly tool: string;
  readonly scope: "project" | "none";
  readonly projects?: ReadonlyArray<{ readonly id: string; readonly title: string | null; readonly ref: string }>;
}

export const invitesQueryKey = ["admin", "invites"] as const;
export const grantableToolsQueryKey = ["admin", "grantable-tools"] as const;

/** Chế độ mạng của server (032): `loopback` thì link mời chưa gửi được cho đồng nghiệp. */
export type InviteNetwork = "loopback" | "lan";
export interface InvitesPayload {
  readonly invites: readonly InviteDto[];
  readonly network: InviteNetwork;
}

export const fetchInvites = (signal?: AbortSignal): Promise<FetchResult<InvitesPayload>> =>
  getJson("/api/admin/invites", signal, (j) => {
    const { invites, network } = j as { invites: InviteDto[]; network?: InviteNetwork };
    return { invites, network: network === "lan" ? "lan" : "loopback" };
  });

export const fetchGrantableTools = (signal?: AbortSignal): Promise<FetchResult<readonly GrantableToolDto[]>> =>
  getJson("/api/admin/grantable-tools", signal, (j) => (j as { tools: GrantableToolDto[] }).tools);

/** Lỗi của lời gọi ghi: `code` là mã `error` của server, `"network"` khi mạng/5xx/JSON hỏng. */
export class InviteCallError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) {
    super(`admin invites ${status} ${code}`);
    this.status = status;
    this.code = code;
  }
}

async function postJson(url: string, body: unknown): Promise<InviteDto> {
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new InviteCallError(0, "network");
  }
  const json: unknown = await res.json().catch(() => null);
  if (res.ok) return (json as { invite: InviteDto }).invite;
  const code = typeof json === "object" && json !== null && typeof (json as { error?: unknown }).error === "string" && res.status < 500 ? (json as { error: string }).error : "network";
  throw new InviteCallError(res.status, code);
}

export const postCreateInvite = (body: unknown): Promise<InviteDto> => postJson("/api/admin/invites", body);
export const postStopInvite = (id: number): Promise<InviteDto> => postJson(`/api/admin/invites/${id}/stop`, {});
