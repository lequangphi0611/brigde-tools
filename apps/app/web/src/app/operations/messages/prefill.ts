import type { ErrorKind } from "../errors/api.ts";
import type { About, MessageLevel, PersonDto } from "./api.ts";

/** Người nhận (và nội dung, mức) điền sẵn cho form soạn tin, truyền bằng router state để không nằm trên địa chỉ (223, cho 224–226). Vắng `level` thì giữ mức của nháp. */
export interface MessagePrefill {
  readonly people: readonly PersonDto[];
  readonly body?: string;
  readonly level?: MessageLevel;
  /** Việc tin này nói tới (234); vắng thì là tin thường. */
  readonly about?: About;
  /** Loại lỗi của dòng được nêu, chỉ để ghi đúng nhãn ô "Ghi là đã hỏi"; không gửi lên server. */
  readonly errorKind?: ErrorKind;
}

const KEY = "messagePrefill";

/** Dùng: `navigate({ to: "/admin/messages", state: messagePrefillState(prefill) as never })`. */
export const messagePrefillState = (prefill: MessagePrefill): object => ({ [KEY]: prefill });

/** State lịch sử sau khi đã điền vào form: bỏ phần điền sẵn để menu không đưa lại người nhận, nội dung đã bỏ (192). */
export function withoutMessagePrefill(state: object): object {
  const { [KEY]: _used, ...rest } = state as Record<string, unknown>;
  return rest;
}

export function readMessagePrefill(state: unknown): MessagePrefill | null {
  const value = (state as { readonly [KEY]?: unknown } | null | undefined)?.[KEY] as Partial<MessagePrefill> | null | undefined;
  const people = value?.people;
  if (!Array.isArray(people) || people.length === 0 || !people.every((p) => typeof p?.userId === "number" && typeof p.username === "string")) return null;
  const level = value?.level;
  const about = value?.about;
  const errorKind = value?.errorKind;
  return {
    people,
    ...(typeof value?.body === "string" ? { body: value.body } : {}),
    ...(level === "info" || level === "important" ? { level } : {}),
    ...(about?.kind === "outage" || about?.kind === "error" ? { about } : {}),
    ...(errorKind === "input" || errorKind === "external" || errorKind === "system" || errorKind === "web" ? { errorKind } : {}),
  };
}
