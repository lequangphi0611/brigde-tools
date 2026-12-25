import type { ConnectionRejection } from "../domain/slack-connection.ts";
import type { MemoAiCallStat } from "./memo-ai-calls.ts";

interface FinishedMemo {
  readonly status: string;
  readonly reason: string | null;
  readonly aiCalls: readonly MemoAiCallStat[];
  readonly ms: number;
}

/**
 * Dòng log `[catchup]` (173–178). Chỉ mã, số đếm, userId, id workspace và id memo: không domain, host, tên workspace, dấu vân, base URL, token, dạng che, tên
 * scope, mã người hay mã workspace của Slack, tên hay mã channel, model, nội dung Slack hay nội dung memo.
 */
export const catchupLine = {
  domainSet: (by: number, kind: "workspace" | "enterprise"): string => `[catchup] DOMAIN_SET by=${by} kind=${kind}`,
  workspaceAdded: (by: number, id: number): string => `[catchup] WORKSPACE_ADDED by=${by} workspace=${id}`,
  workspaceRemoved: (by: number, id: number, connections: number): string => `[catchup] WORKSPACE_REMOVED by=${by} workspace=${id} connections=${connections}`,
  gatewayConfirmed: (by: number): string => `[catchup] GATEWAY_CONFIRMED by=${by}`,
  tokenSaved: (by: number, id: number, replaced: boolean): string => `[catchup] TOKEN_SAVED by=${by} workspace=${id} replaced=${replaced ? "yes" : "no"}`,
  tokenRefused: (by: number, id: number, reason: string): string => `[catchup] TOKEN_REFUSED by=${by} workspace=${id} reason=${reason}`,
  tokenDeleted: (by: number, id: number): string => `[catchup] TOKEN_DELETED by=${by} workspace=${id}`,
  tokenCheck: (user: number, id: number, result: string): string => `[catchup] TOKEN_CHECK user=${user} workspace=${id} result=${result}`,
  tokenNeedsReentry: (user: number, id: number, cause: ConnectionRejection): string => `[catchup] TOKEN_NEEDS_REENTRY user=${user} workspace=${id} cause=${cause}`,
  channelsFailed: (user: number, id: number, reason: string): string => `[catchup] CHANNELS_FAILED user=${user} workspace=${id} reason=${reason}`,
  memoStarted: (user: number, id: number, channels: number, days: number): string => `[catchup] MEMO_STARTED user=${user} memo=${id} channels=${channels} days=${days}`,
  memoFinished: (user: number, id: number, r: FinishedMemo): string => {
    const sum = (key: "inputTokens" | "outputTokens"): string => {
      const known = r.aiCalls.flatMap((c) => c[key] ?? []);
      return known.length === 0 ? "none" : String(known.reduce((a, b) => a + b, 0));
    };
    return `[catchup] MEMO_FINISHED user=${user} memo=${id} status=${r.status} reason=${r.reason ?? "none"} aiCalls=${r.aiCalls.length} retried=${r.aiCalls.filter((c) => c.attempt === 2).length} inputTokens=${sum("inputTokens")} outputTokens=${sum("outputTokens")} ms=${r.ms}`;
  },
  memoCancelled: (user: number, id: number): string => `[catchup] MEMO_CANCELLED user=${user} memo=${id}`,
  memoStopped: (user: number, id: number, workspace: number): string => `[catchup] MEMO_STOPPED user=${user} memo=${id} cause=workspace_removed workspace=${workspace}`,
  memoDeleted: (user: number, id: number): string => `[catchup] MEMO_DELETED user=${user} memo=${id}`,
  memosInterrupted: (count: number): string => `[catchup] MEMOS_INTERRUPTED count=${count}`,
  fail: (op: string, sqliteCode: number | undefined): string => `[catchup] FAIL op=${op}${sqliteCode === undefined ? "" : ` sqliteCode=${sqliteCode}`}`,
};
