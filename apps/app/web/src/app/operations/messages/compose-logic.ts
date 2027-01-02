import type { ErrorKind } from "../errors/api.ts";
import { codeLabel } from "../errors/code-labels.ts";
import { errorsCopy } from "../errors/errors-copy.ts";
import { placeName, type ToolName } from "../errors/errors-logic.ts";
import { dayMonth, timeOf, vnDay } from "../errors/time-text.ts";
import type { About, AudiencesDto, MessageLevel, PersonDto, SkippedDto } from "./api.ts";
import { composeCopy as copy } from "./message-copy.ts";
import type { MessagePrefill } from "./prefill.ts";

/** Trần nội dung của server (223), đếm theo code point sau khi cắt hai đầu. */
export const MAX_BODY_CHARS = 1000;
export const MAX_BODY_LABEL = MAX_BODY_CHARS.toLocaleString("vi-VN");

/** `""` chưa chọn; `tool:<id>` là mọi người dùng một tool. */
export type ToMode = "" | "everyone" | "people" | `tool:${string}`;

export interface Draft {
  readonly mode: ToMode;
  readonly selected: readonly number[];
  readonly level: MessageLevel | null;
  readonly body: string;
  /** Việc đi kèm tin được điền sẵn (234); `on`: ô "Ghi là đã …" đang chọn; `drafted`: còn chữ soạn sẵn (`editBody`). `null` thì không có ô. */
  readonly about: { readonly value: About; readonly on: boolean; readonly errorKind?: ErrorKind; readonly drafted?: true } | null;
}

export const EMPTY_DRAFT: Draft = { mode: "", selected: [], level: null, body: "", about: null };

/** Nhãn của ô "Ghi là đã …" (234). Giờ VN, luôn ghi ngày; khoảng qua hai ngày thì ghi cả hai. */
export function aboutLabel(about: About, toolName: ToolName, errorKind?: ErrorKind): string {
  if (about.kind === "error") {
    // Việc không ghi loại lỗi: tin đính chính không có, nên chữ để trung tính.
    return copy.aboutError(codeLabel(about.code, errorKind ?? null, about.tool) ?? about.code, placeName(about.tool, toolName));
  }
  const service = errorsCopy.services[about.service];
  const day = (iso: string): string => dayMonth(vnDay(iso));
  const { from, to } = about;
  if (to === null) return copy.aboutOngoing(service, timeOf(from), day(from));
  return day(from) === day(to) ? copy.aboutSpan(service, timeOf(from), timeOf(to), day(to)) : copy.aboutDays(service, timeOf(from), day(from), timeOf(to), day(to));
}

export const aboutHint = (about: About): string => (about.kind === "outage" ? copy.aboutOutageHint : copy.aboutErrorHint);

export interface DraftErrors {
  readonly to?: string;
  readonly level?: string;
  readonly body?: string;
}

export const bodyCount = (body: string): number => [...body.trim()].length;

/** Nội dung chưa gửi thì hỏi trước khi rời trang. */
export const isDirty = (draft: Draft): boolean => draft.body.trim() !== "";

/** Câu lỗi quá dài nói số ký tự vượt trần; không tính ra số vượt thì nêu trần. */
const tooLong = (count: number): string => copy.tooLong((count > MAX_BODY_CHARS ? count - MAX_BODY_CHARS : MAX_BODY_CHARS).toLocaleString("vi-VN"));

export function validateDraft(draft: Draft): DraftErrors {
  const count = bodyCount(draft.body);
  return {
    ...(draft.mode === "" ? { to: copy.needRecipients } : draft.mode === "people" && draft.selected.length === 0 ? { to: copy.needPerson } : {}),
    ...(draft.level === null ? { level: copy.needLevel } : {}),
    ...(count === 0 ? { body: copy.needBody } : count > MAX_BODY_CHARS ? { body: tooLong(count) } : {}),
  };
}

export function recipientsOf(draft: Draft) {
  if (draft.mode === "people") return { kind: "people", userIds: draft.selected } as const;
  if (draft.mode.startsWith("tool:")) return { kind: "tool", tool: draft.mode.slice("tool:".length) } as const;
  return { kind: "everyone" } as const;
}

export function toOptions(audiences: AudiencesDto, toolName: (id: string) => string): Array<{ readonly value: ToMode; readonly label: string; readonly disabled: boolean }> {
  return [
    { value: "", label: copy.choose, disabled: false },
    ...audiences.tools.map((t) => ({ value: `tool:${t.tool}` as const, label: copy.toolOption(toolName(t.tool), t.userIds.length), disabled: t.userIds.length === 0 })),
    { value: "everyone", label: copy.everyone(audiences.people.length), disabled: false },
    { value: "people", label: copy.people, disabled: false },
  ];
}

export function matchPeople(people: readonly PersonDto[], search: string): readonly PersonDto[] {
  const needle = search.trim().toLowerCase();
  return needle === "" ? people : people.filter((p) => p.username.toLowerCase().includes(needle));
}

export function skippedSentence(skipped: readonly SkippedDto[]): string | null {
  if (skipped.length === 0) return null;
  const named = skipped.flatMap((s) => (s.reason === "not_found" ? [] : [`${s.username} (${copy.reasons[s.reason]})`]));
  const gone = skipped.length - named.length;
  return copy.skipped(skipped.length, [...named, ...(gone > 0 ? [copy.skippedGone(gone)] : [])].join(", "));
}

/** Điền sẵn từ trang khác hay từ "Soạn tin đính chính": chỉ giữ người còn gửi được, và nói đã bỏ ai. */
export function applyPrefill(draft: Draft, prefill: MessagePrefill, people: readonly PersonDto[]): { readonly draft: Draft; readonly notice: string | null } {
  const known = new Set(people.map((p) => p.userId));
  const selected = prefill.people.filter((p) => known.has(p.userId)).map((p) => p.userId);
  const dropped = prefill.people.filter((p) => !known.has(p.userId)).map((p) => p.username);
  const notice = dropped.length === 0 ? null : selected.length === 0 ? copy.droppedAll : copy.dropped(dropped.join(", "), dropped.length);
  // Đính chính không mang nội dung: nháp đang có chữ của chuyện khác thì ô không tick sẵn (234).
  const on = prefill.body !== undefined || draft.body.trim() === "";
  const about = prefill.about === undefined ? null : { value: prefill.about, on, ...(prefill.errorKind === undefined ? {} : { errorKind: prefill.errorKind }), ...(prefill.body === undefined ? {} : { drafted: true as const }) };
  return { draft: { ...draft, mode: "people", selected, body: prefill.body ?? draft.body, level: prefill.level ?? draft.level, about }, notice };
}

/** Số ký tự của `before` còn nguyên ở hai đầu sau một lần sửa. */
function keptChars(before: string, after: string): number {
  const max = Math.min(before.length, after.length);
  let head = 0;
  while (head < max && before[head] === after[head]) head++;
  let tail = 0;
  while (tail < max - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  return head + tail;
}

/**
 * Sửa nội dung. Chữ soạn sẵn bị xoá hết hoặc gõ, dán đè (một lần sửa giữ dưới 1/10) là đang viết chuyện khác: tự bỏ chọn ô "Ghi là đã …"
 * (234, AC-14). Chỉ một lần cho mỗi lần điền sẵn, nên người dùng tick lại thì giữ.
 */
export function editBody(draft: Draft, body: string): Pick<Draft, "body" | "about"> {
  const { about } = draft;
  if (about?.drafted === undefined) return { body, about };
  if (body.trim() !== "" && keptChars(draft.body, body) * 10 >= draft.body.length) return { body, about };
  const { drafted: _gone, ...rest } = about;
  return { body, about: { ...rest, on: false } };
}

export type ErrorOutcome = { readonly kind: "unknown" } | { readonly kind: "rejected" } | { readonly kind: "to" | "body"; readonly text: string };

/** Kết quả lần gửi gần nhất. */
export type Outcome =
  | { readonly kind: "sent"; readonly count: number; readonly skipped: readonly SkippedDto[]; readonly body: string }
  | ErrorOutcome;

/**
 * Lỗi của lần gửi (`code` của server; `rejected` = server trả 4xx nên chắc chắn chưa ai nhận). Mã ngoài danh sách cũng phải có câu báo:
 * 4xx thì "chưa gửi được", còn lại coi như chưa rõ đã gửi hay chưa.
 */
export function errorOutcome(code: string | null, bodyLength = 0, rejected = false): ErrorOutcome {
  switch (code) {
    case "no_recipients":
      return { kind: "to", text: copy.noRecipients };
    case "invalid_input":
      return { kind: "to", text: copy.audienceChanged };
    case "body_required":
      return { kind: "body", text: copy.needBody };
    case "body_too_long":
      return { kind: "body", text: tooLong(bodyLength) };
    default:
      return { kind: rejected ? "rejected" : "unknown" };
  }
}

/**
 * Câu báo sau một lần gửi lỗi. `unsure`: từ tin này đã có lần mất câu trả lời, nên có thể đã gửi rồi: giữ cảnh báo "chưa rõ" tới khi gửi
 * được hoặc bắt đầu tin mới, và không nói "chưa ai nhận" dù lần này bị từ chối (4xx chỉ chứng minh cho lần gọi đó). Lỗi ô vẫn hiện.
 */
export function afterFailure(unsureBefore: boolean, failure: ErrorOutcome): { readonly outcome: ErrorOutcome | null; readonly unsure: boolean } {
  const unsure = unsureBefore || failure.kind === "unknown";
  return { outcome: failure.kind === "unknown" || (unsure && failure.kind === "rejected") ? null : failure, unsure };
}

/** Soạn tiếp thì câu báo cũ mất, trừ lỗi người nhận (giữ tới khi chọn lại). Cảnh báo "chưa rõ đã gửi" không nằm ở đây (`afterFailure`). */
export function outcomeAfterChange(outcome: Outcome | null, patch: Partial<Draft>): Outcome | null {
  return outcome?.kind === "to" && patch.mode === undefined && patch.selected === undefined ? outcome : null;
}

/** Ô người nhận đang báo lỗi của server thì câu "không còn ai trong danh sách" nói trùng ý: ẩn. */
export const visibleNotice = (notice: string | null, outcome: Outcome | null): string | null => (outcome?.kind === "to" && notice === copy.droppedAll ? null : notice);

/** Thân gửi đi: bỏ chọn ô thì không kèm việc (234). */
export const sendInput = (draft: Draft) => ({
  to: recipientsOf(draft),
  level: draft.level,
  body: draft.body.trim(),
  ...(draft.about?.on ? { about: draft.about.value } : {}),
});

/** Danh sách người nhận vừa tải lại: bỏ người đã chọn mà không còn gửi được; đang chọn từng người thì nói tên. `null` = không ai bị bỏ. */
export function pruneSelected(draft: Draft, names: ReadonlyMap<number, string>, people: readonly PersonDto[]): { readonly draft: Draft; readonly notice: string | null } | null {
  const known = new Set(people.map((p) => p.userId));
  if (draft.selected.every((id) => known.has(id))) return null;
  const chosen = draft.selected.map((userId) => ({ userId, username: names.get(userId) ?? String(userId) }));
  const { draft: next, notice } = applyPrefill(draft, { people: chosen }, people);
  // Chỉ người nhận đổi: việc đi kèm giữ nguyên (234).
  return { draft: { ...next, mode: draft.mode, about: draft.about }, notice: draft.mode === "people" ? notice : null };
}
