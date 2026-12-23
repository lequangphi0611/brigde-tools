import type { CatchupReader } from "./summary-prompt.ts";

/**
 * Tin nhắc tên người đọc (147, vision mục 4 và 9): do **code** lọc, không phụ thuộc AI, luôn hiện đủ trong memo. Thuần.
 * Nhắc tên = tin trong kỳ nghỉ (không tính tin bối cảnh trước kỳ nghỉ), không phải của chính người đọc, có gắn `<@mã Slack>` của người
 * đọc, hoặc có tên hay một cách gọi của người đọc đứng riêng thành từ (không phân biệt hoa thường). Không bắt được lời gọi viết khác
 * (vd. bỏ dấu) hay `@channel`/`@here`.
 */
export interface MentionSource {
  readonly code: string;
  readonly userId: string | null;
  readonly text: string;
  readonly beforePeriod: boolean;
}

export type MentionKind = "tag" | "name";

export interface ReaderMention {
  /** Mã tin `m<n>`. */
  readonly code: string;
  readonly kind: MentionKind;
}

const fold = (s: string): string => s.normalize("NFC").toLocaleLowerCase("vi");
const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function findReaderMentions(messages: readonly MentionSource[], reader: CatchupReader): ReaderMention[] {
  const tag = new RegExp(`<@${escapeRegExp(reader.slackUserId)}(\\||>)`);
  const names = [...new Set([reader.name, ...reader.callNames].filter((n): n is string => n !== null && n.trim() !== "").map((n) => fold(n.trim())))];
  const nameRes = names.map((n) => new RegExp(`(^|[^\\p{L}\\p{N}_])${escapeRegExp(n)}(?=$|[^\\p{L}\\p{N}_])`, "u"));
  const out: ReaderMention[] = [];
  for (const m of messages) {
    if (m.beforePeriod || (m.userId !== null && m.userId === reader.slackUserId)) continue;
    if (tag.test(m.text)) out.push({ code: m.code, kind: "tag" });
    else if (nameRes.some((re) => re.test(fold(m.text)))) out.push({ code: m.code, kind: "name" });
  }
  return out;
}
