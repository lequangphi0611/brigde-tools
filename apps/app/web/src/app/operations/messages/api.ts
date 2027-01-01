import { getJson, type FetchResult } from "../../../shared/api/get-json.ts";

export type MessageLevel = "info" | "important";

/** Việc một tin nói tới (234): hệ ngoài hỏng trong một khoảng giờ (`to` null: lúc gửi vẫn đang hỏng), hoặc một mã lỗi ở một tool. */
export type About =
  | { readonly kind: "outage"; readonly service: "github" | "jira" | "slack" | "ai"; readonly from: string; readonly to: string | null }
  | { readonly kind: "error"; readonly tool: string; readonly code: string };

export interface PersonDto {
  readonly userId: number;
  readonly username: string;
}

export interface SkippedDto {
  readonly userId: number;
  readonly username: string | null;
  readonly reason: "self" | "locked" | "not_found";
}

/** Query của trang Nhắn tin (223, 233). */
export const audiencesQueryKey = ["admin", "messages", "audiences"] as const;
export const sentQueryKey = ["admin", "messages", "sent"] as const;
export const recipientsQueryKey = (id: number) => ["admin", "messages", "recipients", id] as const;

/** DTO khai báo lại từ server (web không import server). */
export interface AudiencesDto {
  readonly people: readonly PersonDto[];
  readonly tools: ReadonlyArray<{ readonly tool: string; readonly userIds: readonly number[] }>;
}

export interface SentMessageDto {
  readonly id: number;
  readonly level: MessageLevel;
  readonly body: string;
  readonly sentAt: string;
  readonly sentBy: string | null;
  readonly to: { readonly kind: "people" | "tool" | "everyone"; readonly tool?: string };
  readonly recipients: number;
  readonly read: number;
  readonly recalled: { readonly at: string; readonly by: string | null } | null;
  /** Vắng như `null`: tin không kèm việc. */
  readonly about?: About | null;
}

export interface SentPageDto {
  readonly messages: readonly SentMessageDto[];
  readonly hasMore: boolean;
}

export interface RecipientDto {
  readonly userId: number;
  readonly username: string | null;
  readonly locked: boolean;
  readonly read: boolean;
}

export type Recipients = readonly RecipientDto[];

export const fetchAudiences = (signal: AbortSignal): Promise<FetchResult<AudiencesDto>> =>
  getJson("/api/admin/messages/audiences", signal, (json) => {
    const { people, tools } = json as AudiencesDto;
    if (!Array.isArray(people) || !Array.isArray(tools)) throw new Error("audiences: sai dạng");
    return { people, tools };
  });

export const fetchSent = (before: number | null, signal: AbortSignal): Promise<FetchResult<SentPageDto>> =>
  getJson(`/api/admin/messages${before === null ? "" : `?before=${before}`}`, signal, (json) => {
    const { messages, hasMore } = json as SentPageDto;
    if (!Array.isArray(messages)) throw new Error("sent: sai dạng");
    return { messages, hasMore };
  });

export const fetchRecipients = (id: number, signal: AbortSignal): Promise<FetchResult<Recipients>> =>
  getJson(`/api/admin/messages/${id}/recipients`, signal, (json) => {
    const { recipients } = json as { recipients: Recipients };
    if (!Array.isArray(recipients)) throw new Error("recipients: sai dạng");
    return recipients;
  });

/** `code` là mã `error` của server. `rejected`: server trả 4xx, chắc chắn LẦN GỌI NÀY chưa làm gì (không nói được gì về lần gọi trước); ngược lại (mất mạng, 5xx, thân hỏng) là không rõ. */
export class MessageCallError extends Error {
  readonly code: string | null;
  readonly rejected: boolean;
  constructor(code: string | null, rejected = false) {
    super(`admin messages ${code ?? "unknown"}`);
    this.code = code;
    this.rejected = rejected;
  }
}

async function post(url: string, body: unknown): Promise<{ readonly message: SentMessageDto; readonly skipped?: readonly SkippedDto[] }> {
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new MessageCallError(null);
  }
  const json = (await res.json().catch(() => null)) as { message?: SentMessageDto; skipped?: readonly SkippedDto[]; error?: unknown } | null;
  if (res.ok && json?.message) return { message: json.message, ...(json.skipped ? { skipped: json.skipped } : {}) };
  const rejected = res.status >= 400 && res.status < 500;
  throw new MessageCallError(rejected && typeof json?.error === "string" ? json.error : null, rejected);
}

export const postSendMessage = (input: unknown) => post("/api/admin/messages", input);
export const postRecallMessage = (id: number) => post(`/api/admin/messages/${id}/recall`, {});
