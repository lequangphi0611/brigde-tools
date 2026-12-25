import type { MemoStatus } from "./memo-labels.ts";

/** `MemoView` của API (176, 177), dùng chung giữa khung memo và trang đọc. Khai báo lại, web không import server. Thuần. */

export interface MemoChannel {
  /** Nhãn `ch1`…`ch5` mà chữ của AI và `MemoDetail` dùng. */
  readonly label?: string;
  readonly workspaceId: number;
  readonly workspaceName: string;
  readonly channelId: string;
  readonly name: string;
  readonly isPrivate: boolean;
  /** `null` khi chưa có kết quả; mã lạ vẫn giữ để hiện câu mặc định. */
  readonly read: string | null;
  readonly workspaceRemoved: boolean;
}

export type ProgressStep = "reading" | "summarizing" | "merging";

export interface MemoProgress {
  readonly step: ProgressStep;
  readonly done: number;
  readonly total: number;
  readonly waiting: "slack" | "gateway" | null;
}

export interface Memo {
  readonly id: number;
  readonly status: MemoStatus;
  readonly reason: string | null;
  readonly from: string;
  readonly to: string;
  readonly callNames: readonly string[];
  readonly createdAt: string;
  readonly channels: readonly MemoChannel[];
  readonly progress: MemoProgress | null;
  readonly ai: { readonly calls: number; readonly inputTokens: number | null; readonly outputTokens: number | null };
}

const STATUSES: readonly string[] = ["running", "done", "partial", "failed", "cancelled", "interrupted"];
const STEPS: readonly string[] = ["reading", "summarizing", "merging"];

export const objectOf = (v: unknown): Record<string, unknown> | null => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : null);
export const numberOrNull = (v: unknown): number | null => (typeof v === "number" ? v : null);
export const stringOrNull = (v: unknown): string | null => (typeof v === "string" ? v : null);

function parseChannel(raw: unknown): MemoChannel | null {
  const o = objectOf(raw);
  if (o === null || typeof o.workspaceId !== "number" || typeof o.channelId !== "string" || typeof o.name !== "string") return null;
  if (typeof o.workspaceName !== "string") return null;
  return {
    ...(typeof o.label === "string" ? { label: o.label } : {}),
    workspaceId: o.workspaceId,
    workspaceName: o.workspaceName,
    channelId: o.channelId,
    name: o.name,
    isPrivate: o.isPrivate === true,
    read: stringOrNull(o.read),
    workspaceRemoved: o.workspaceRemoved === true,
  };
}

function parseProgress(raw: unknown): MemoProgress | null {
  const o = objectOf(raw);
  if (o === null || typeof o.step !== "string" || !STEPS.includes(o.step) || typeof o.done !== "number" || typeof o.total !== "number") return null;
  return { step: o.step as ProgressStep, done: o.done, total: o.total, waiting: o.waiting === "slack" || o.waiting === "gateway" ? o.waiting : null };
}

export function parseMemo(raw: unknown): Memo | null {
  const o = objectOf(raw);
  const ai = objectOf(o?.ai);
  if (o === null || ai === null || typeof o.id !== "number" || typeof o.status !== "string" || !STATUSES.includes(o.status)) return null;
  if (typeof o.from !== "string" || typeof o.to !== "string" || typeof o.createdAt !== "string" || !Array.isArray(o.callNames) || !Array.isArray(o.channels)) return null;
  const channels = o.channels.map(parseChannel);
  if (channels.some((c) => c === null) || typeof ai.calls !== "number") return null;
  return {
    id: o.id,
    status: o.status as MemoStatus,
    reason: stringOrNull(o.reason),
    from: o.from,
    to: o.to,
    callNames: o.callNames.filter((n): n is string => typeof n === "string"),
    createdAt: o.createdAt,
    channels: channels as MemoChannel[],
    progress: parseProgress(o.progress),
    ai: { calls: ai.calls, inputTokens: numberOrNull(ai.inputTokens), outputTokens: numberOrNull(ai.outputTokens) },
  };
}
