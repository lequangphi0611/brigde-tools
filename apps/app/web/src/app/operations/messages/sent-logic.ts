import type { About, PersonDto, Recipients, SentMessageDto } from "./api.ts";
import { composeCopy, readersCopy, recallCopy, sentCopy } from "./message-copy.ts";

type ToolName = (id: string) => string;
type Time = (iso: string) => string;

export function targetLabel(m: SentMessageDto, toolName: ToolName): string {
  const count = sentCopy.people(m.recipients);
  if (m.to.kind === "people") return count;
  return `${m.to.kind === "everyone" ? sentCopy.everyone : toolName(m.to.tool ?? "")}, ${count}`;
}

export const summaryLine = (m: SentMessageDto, toolName: ToolName): string =>
  sentCopy.summary(targetLabel(m, toolName), composeCopy.levels[m.level].label, sentCopy.readOf(m.read, m.recipients));

export const sentByLine = (m: SentMessageDto, time: Time): string => (m.sentBy === null ? sentCopy.at(time(m.sentAt)) : sentCopy.by(m.sentBy, time(m.sentAt)));

export const recalledLabel = (recalled: NonNullable<SentMessageDto["recalled"]>, time: Time): string =>
  recalled.by === null ? sentCopy.recalled(time(recalled.at)) : sentCopy.recalledBy(time(recalled.at), recalled.by);

/** Câu hậu quả trong hộp hỏi thu hồi (233). */
export function consequence(recipients: number, read: number): string {
  if (recipients === 1) return `${recallCopy.one} ${read > 0 ? recallCopy.readOne : recallCopy.unreadOne}`;
  return `${recallCopy.all(recipients)} ${read > 0 ? recallCopy.readSome(read) : recallCopy.readNone}`;
}

/** Người đã đọc mà còn gửi được: người nhận của tin đính chính (233 AC-9). */
export function correctionPeople(recipients: Recipients, sendable: readonly PersonDto[]): readonly PersonDto[] {
  const read = new Set(recipients.filter((r) => r.read).map((r) => r.userId));
  return sendable.filter((p) => read.has(p.userId));
}

/** Việc của tin đính chính (234): như tin đã thu hồi; lúc đó "đang hỏng" thì chốt ở giờ gửi tin đó, để đợt hỏng sau không thành đã báo. */
export function correctionAbout({ about, sentAt }: SentMessageDto): About | null {
  if (!about) return null;
  return about.kind === "outage" && about.to === null ? { ...about, to: sentAt } : about;
}

interface NameList {
  readonly kind: "read" | "unread";
  readonly names: readonly string[];
}

export interface ReadersView {
  readonly title: string;
  /** Danh sách chính, cũng là thứ "Chép tên" chép. */
  readonly main: NameList;
  readonly more: (NameList & { readonly summary: string }) | null;
  readonly locked: readonly string[];
  readonly copy: boolean;
}

export function readersView(recipients: Recipients, recalled: boolean): ReadersView {
  const nameOf = (r: Recipients[number]): string => r.username ?? readersCopy.gone;
  const read = recipients.filter((r) => r.read).map(nameOf);
  const unreadRows = recipients.filter((r) => !r.read);
  const unread = unreadRows.map(nameOf);
  if (recalled) {
    return {
      title: read.length === 0 ? readersCopy.recalledNone : readersCopy.recalledTitle(read.length),
      main: { kind: "read", names: read },
      more: unread.length === 0 ? null : { kind: "unread", names: unread, summary: readersCopy.unread(unread.length) },
      locked: [],
      copy: read.length > 0,
    };
  }
  if (unread.length === 0) return { title: readersCopy.allRead, main: { kind: "read", names: read }, more: null, locked: [], copy: false };
  return {
    title: readersCopy.unreadTitle(unread.length),
    main: { kind: "unread", names: unread },
    more: read.length === 0 ? null : { kind: "read", names: read, summary: readersCopy.read(read.length) },
    locked: unreadRows.filter((r) => r.locked).map(nameOf),
    copy: true,
  };
}
