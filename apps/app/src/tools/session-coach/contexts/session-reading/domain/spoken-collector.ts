import type { CorrectionCue, Speaker } from "../../../shared/dossier/session-dossier.ts";
import { correctionCues } from "./correction.ts";
import { normalizePrompt, type NormalizedPrompt } from "./prompt-text.ts";
import { detached, draftSpoken, type SpokenDraft } from "./secret-mask.ts";
import { sessionOf } from "./session-id.ts";
import { refusalWords } from "./tool-refusal.ts";
import type { LineHeader, SessionEvent } from "./transcript-line.ts";

/** Một câu của hội thoại, **chưa che**: chỉ ở bộ nhớ, chỉ của dòng nằm trong dự án được phép. */
export interface SpokenItem {
  readonly session: string;
  /** Epoch ms. */
  readonly at: number;
  readonly by: Speaker;
  readonly draft: SpokenDraft;
  readonly cues: readonly CorrectionCue[];
  /** Câu giao việc đầu tiên đọc được của session. */
  readonly opening: boolean;
  /** Để so câu giống nhau giữa các session; `null` khi quá ngắn, bị giữ lại, hoặc không phải câu của user. */
  readonly compare: NormalizedPrompt | null;
}

export interface SpokenSource {
  readonly header: LineHeader;
  readonly subagent: boolean;
  readonly file: string;
}

const SHORT_TASK_CHARS = 200;

/**
 * Câu giao việc đầu tiên không sửa ai; và nếu dài thì chữ "đừng", "phải" trong đó là yêu cầu của việc, không phải lời nhắc. `startRead`: đọc được
 * từ đầu session; không thì câu đầu tiên đọc được chưa chắc là câu đầu.
 */
export const cuesOf = (x: SpokenItem, startRead: boolean): readonly CorrectionCue[] => (x.opening && startRead ? x.cues.filter((c) => c !== "wrong" && (c !== "reminder" || (!x.draft.longer && x.draft.lead.length <= SHORT_TASK_CHARS))) : x.cues);

/** Gom ba loại câu được gửi AI (212 AC-2). Không loại nào khác có đường vào đây. */
export class SpokenCollector {
  private readonly items = new Map<string, SpokenItem[]>();
  private readonly last = new Map<string, number>();
  private readonly interrupted = new Set<string>();
  private readonly sdk = new Set<string>();
  private readonly seenCalls = new Set<string>();
  private readonly opened = new Set<string>();
  private readonly keeps: (cwd: string | null) => boolean;

  /** `keeps`: dòng có nằm trong dự án được phép không. Session vẫn phải qua `ProjectAccess` sau khi đọc hết. */
  constructor(keeps: (cwd: string | null) => boolean) {
    this.keeps = keeps;
  }

  take(e: SessionEvent, s: SpokenSource): void {
    // Agent nói với session chính, và lời giao việc của agent cho agent khác, không phải ba loại câu này.
    if (s.subagent || s.header.sidechain) return;
    const session = sessionOf(s);
    if (s.header.entrypoint?.startsWith("sdk") === true) this.sdk.add(session);
    if (s.header.at !== null) this.last.set(session, s.header.at);
    if (!this.keeps(s.header.cwd)) return;
    switch (e.kind) {
      case "prompt":
        return this.user(session, e.text);
      case "slash_command":
        return e.args === undefined ? this.add(session, "user", `/${e.name}`) : this.user(session, `/${e.name} ${e.args}`);
      case "claude_text":
        return this.add(session, "claude", e.text);
      case "machine_text":
        if (e.interrupted === true) this.interrupted.add(session);
        return;
      case "tool_use":
        if ((e.tool !== "Agent" && e.tool !== "Task") || typeof e.input.prompt !== "string" || this.seenCalls.has(e.toolUseId)) return;
        this.seenCalls.add(e.toolUseId);
        return this.add(session, "brief", e.input.prompt);
      case "tool_result": {
        const words = e.isError ? refusalWords(e.text) : null;
        if (words !== null) this.user(session, words, ["refused_call"]);
        return;
      }
      default:
    }
  }

  private user(session: string, text: string, extra: readonly CorrectionCue[] = []): void {
    // Lệnh `/clear` đứng trước không phải câu giao việc, nên không đi qua đây.
    const opening = !this.opened.has(session);
    this.opened.add(session);
    const interrupted = this.interrupted.delete(session) ? (["interrupted"] as const) : [];
    const compare = normalizePrompt(text);
    this.add(session, "user", text, [...new Set([...correctionCues(text), ...interrupted, ...extra])], opening, compare === null ? null : { ...compare, text: detached(compare.text) });
  }

  private add(session: string, by: Speaker, text: string, cues: readonly CorrectionCue[] = [], opening = false, compare: NormalizedPrompt | null = null): void {
    if (text.trim() === "") return;
    const at = this.last.get(session);
    // Không biết giờ thì không đặt được vào dòng thời gian.
    if (at === undefined) return;
    let list = this.items.get(session);
    if (list === undefined) this.items.set(session, (list = []));
    const draft = draftSpoken(text);
    const before = list.at(-1);
    // Lệnh `/…` chạy tại chỗ có thể được ghi ở hai dòng.
    if (before !== undefined && before.at === at && before.by === by && before.draft.lead === draft.lead && before.draft.withheld === draft.withheld) return;
    list.push({ session, at, by, draft, cues, opening, compare: draft.withheld === null ? compare : null });
  }

  /** Theo thứ tự thời gian. */
  of(session: string): readonly SpokenItem[] {
    return [...(this.items.get(session) ?? [])].sort((a, b) => a.at - b.at);
  }

  sessions(): readonly string[] {
    return [...this.items.keys()].sort();
  }

  /** Prompt do script gửi, không phải người gõ. */
  viaSdk(session: string): boolean {
    return this.sdk.has(session);
  }
}
