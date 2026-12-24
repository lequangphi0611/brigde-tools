import type { ConnectionRejection } from "../domain/slack-connection.ts";

/**
 * Dòng log `[catchup]` (173, 174, 175). Chỉ mã, userId và id workspace: không domain, host, tên workspace, dấu vân, base URL, token, dạng che, tên
 * scope, mã người hay mã workspace của Slack, nội dung Slack.
 */
export const catchupLine = {
  domainSet: (by: number, kind: "workspace" | "enterprise"): string => `[catchup] DOMAIN_SET by=${by} kind=${kind}`,
  workspaceAdded: (by: number, id: number): string => `[catchup] WORKSPACE_ADDED by=${by} workspace=${id}`,
  workspaceRemoved: (by: number, id: number): string => `[catchup] WORKSPACE_REMOVED by=${by} workspace=${id}`,
  gatewayConfirmed: (by: number): string => `[catchup] GATEWAY_CONFIRMED by=${by}`,
  tokenSaved: (by: number, id: number, replaced: boolean): string => `[catchup] TOKEN_SAVED by=${by} workspace=${id} replaced=${replaced ? "yes" : "no"}`,
  tokenRefused: (by: number, id: number, reason: string): string => `[catchup] TOKEN_REFUSED by=${by} workspace=${id} reason=${reason}`,
  tokenDeleted: (by: number, id: number): string => `[catchup] TOKEN_DELETED by=${by} workspace=${id}`,
  tokenCheck: (user: number, id: number, result: string): string => `[catchup] TOKEN_CHECK user=${user} workspace=${id} result=${result}`,
  tokenNeedsReentry: (user: number, id: number, cause: ConnectionRejection): string => `[catchup] TOKEN_NEEDS_REENTRY user=${user} workspace=${id} cause=${cause}`,
  channelsFailed: (user: number, id: number, reason: string): string => `[catchup] CHANNELS_FAILED user=${user} workspace=${id} reason=${reason}`,
  fail: (op: string, sqliteCode: number | undefined): string => `[catchup] FAIL op=${op}${sqliteCode === undefined ? "" : ` sqliteCode=${sqliteCode}`}`,
};
