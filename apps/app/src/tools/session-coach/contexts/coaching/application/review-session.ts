import { linked, prose } from "../domain/ai-text.ts";
import { checkFindings, readVerdicts, type SentDossier } from "../domain/check-findings.ts";
import { CRITIC_PROMPT, FINDINGS_SCHEMA, REVIEWER_PROMPT, VERDICTS_SCHEMA, critiqueContent } from "../domain/coach-prompts.ts";
import type { CoachFinding, DropReason } from "../domain/finding.ts";
import { measure } from "../domain/seen.ts";
import type { CoachAi, CoachAiFailure, CoachAiRequest } from "./coach-ai.port.ts";

export interface ReviewUsage {
  readonly calls: number;
  readonly chars: number;
  /** `null` khi AI không báo. */
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
}

/** `step`: lượt nào hỏng. Lượt phản biện hỏng thì không có kết quả: phát hiện chưa qua phản biện không được đưa cho user. */
export type ReviewResult =
  | { readonly ok: true; readonly findings: readonly CoachFinding[]; readonly dropped: readonly DropReason[]; /** Lời của AI khi không có gì đáng sửa. */ readonly note: string; readonly usage: ReviewUsage }
  | { readonly ok: false; readonly step: "review" | "critique"; readonly reason: CoachAiFailure; readonly usage: ReviewUsage };

export interface ReviewOptions {
  readonly recipient: string;
  readonly signal: AbortSignal;
  readonly onStep?: (step: "review" | "critique") => void;
}

/** Các lý do mà nội dung chưa rời máy. */
const NOT_SENT: ReadonlySet<CoachAiFailure> = new Set(["recipient_changed", "not_configured", "too_long"]);

/** AI soi một session đã che (203, ADR-0082): người soi, code kiểm bằng chứng, người phản biện, code tính số và so với session khác. */
export class ReviewSession {
  private readonly ai: CoachAi;

  constructor(ai: CoachAi) {
    this.ai = ai;
  }

  async run(sent: SentDossier, o: ReviewOptions): Promise<ReviewResult> {
    let usage: ReviewUsage = { calls: 0, chars: 0, inputTokens: null, outputTokens: null };
    const add = (a: number | null, b: number | null): number | null => (b === null ? a : (a ?? 0) + b);
    const call = async (step: "review" | "critique", request: CoachAiRequest) => {
      o.onStep?.(step);
      const r = await this.ai.call(request, { recipient: o.recipient, signal: o.signal });
      if (r.ok || !NOT_SENT.has(r.reason)) usage = { calls: usage.calls + 1, chars: usage.chars + request.content.length, inputTokens: add(usage.inputTokens, r.ok ? r.inputTokens : null), outputTokens: add(usage.outputTokens, r.ok ? r.outputTokens : null) };
      return r;
    };

    const first = await call("review", { systemPrompt: REVIEWER_PROMPT, content: sent.text, outputSchema: FINDINGS_SCHEMA });
    if (!first.ok) return { ok: false, step: "review", reason: first.reason, usage };
    const checked = checkFindings(first.output, sent);
    if (checked === null) return { ok: false, step: "review", reason: "bad_output", usage };
    const raw = (first.output as { readonly note?: unknown }).note;
    const said = typeof raw === "string" ? prose(raw, 300) : "";
    const note = linked(said) ? "" : said;
    if (checked.kept.length === 0) return { ok: true, findings: [], dropped: checked.dropped, note: checked.dropped.length === 0 ? note : "", usage };

    const second = await call("critique", { systemPrompt: CRITIC_PROMPT, content: critiqueContent(sent.text, checked.kept), outputSchema: VERDICTS_SCHEMA });
    if (!second.ok) return { ok: false, step: "critique", reason: second.reason, usage };
    const verdicts = readVerdicts(second.output, checked.kept);
    if (verdicts === null) return { ok: false, step: "critique", reason: "bad_output", usage };

    const dropped: DropReason[] = [...checked.dropped];
    const findings: CoachFinding[] = [];
    for (const f of checked.kept) {
      const v = verdicts.get(f.id);
      if (v === undefined || v.verdict === "drop") {
        dropped.push("rejected");
        continue;
      }
      const m = measure(f, sent);
      if (m.seen.length === 0) {
        dropped.push("no_evidence");
        continue;
      }
      findings.push({ ...f, ...m, otherwise: v.otherwise === "" ? f.otherwise : v.otherwise, sureness: v.verdict === "lower" ? "low" : m.repeated ? "fair" : "some" });
    }
    const weight = { fair: 0, some: 1, low: 2 } as const;
    findings.sort((a, b) => weight[a.sureness] - weight[b.sureness]);
    return { ok: true, findings, dropped, note: "", usage };
  }
}
