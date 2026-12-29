import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { UNSUPPORTED_QUESTION } from "../domain/chat-question.ts";
import { chatTableOf, parseChatText, MAX_CHAT_MESSAGE_LENGTH, type AssistantPayload } from "../domain/chat-thread.ts";
import { dateGuessesOf, resolveDraftDates, SUGGESTED_DATE_LOOKBACK_DAYS } from "../domain/date-guess.ts";
import { DRAFT_AI_OUTPUT_SCHEMA, displayTextOf, parseDraftAiOutput } from "../domain/draft-ai-output.ts";
import { applyDraftOperations, type ApplyDraftSuccess, type DraftOperation } from "../domain/draft-operation.ts";
import { draftPromptOf, promptDateTexts, promptUserTexts, promptWindowStart, type PromptLogged } from "../domain/draft-prompt.ts";
import { examplesForPrompt, ruleMappingsCompatible, type EditExample, type PromptEditExample } from "../domain/edit-example.ts";
import { addVnDays, parseVnDate, vnDateOf, vnDaysBetween, vnTimeOf, type VnDate } from "../domain/vn-date.ts";
import { DRAFT_LIMITS, ruleTicketsOf, type DraftEntry, type DraftRuleRow, type DraftRuleSet } from "../domain/worklog-draft.ts";
import type { ActiveRuleSetReader } from "./active-rule-set-reader.port.ts";
import type { AnswerQuestion } from "./answer-question.ts";
import type { ChatRepository } from "./chat-repository.port.ts";
import { purgeExpiredChat } from "./chat-thread.ts";
import type { AiCredentialReason, AiKeySource, DraftAiFailureReason, DraftAssistantAi } from "./draft-assistant-ai.port.ts";
import type { DayOffRepository } from "./day-off-repository.port.ts";
import type { DraftRepository } from "./draft-repository.port.ts";
import type { EditExampleRepository } from "./edit-example-repository.port.ts";
import type { LogBatchGate } from "./log-batch-gate.ts";
import { chatMessageViewOf, openGuessesOf, type ChatMessageView } from "./draft-views.ts";
import type { ReadMyWorklogs } from "./read-my-worklogs.ts";
import type { RuleSetVersionReader } from "./rule-set-version-reader.port.ts";

export interface SendChatMessageDeps {
  readonly drafts: DraftRepository;
  readonly chats: ChatRepository;
  readonly rules: ActiveRuleSetReader;
  /** (099 D-6) Ví dụ sửa của chính người gửi, cho few-shot. */
  readonly examples: Pick<EditExampleRepository, "listForRuleSet">;
  /** (099 D-6) Phiên bản bộ rule của từng ví dụ, để so ánh xạ với bộ đang dùng. */
  readonly ruleVersions: Pick<RuleSetVersionReader, "of">;
  readonly ai: DraftAssistantAi;
  /** Đã log của `boardDate` (090): lỗi nào cũng thành `logged unavailable`, lượt vẫn chạy. */
  readonly worklogs: Pick<ReadMyWorklogs, "day">;
  /** Trả lời câu hỏi (101 D-6): chỉ dùng khi AI phân loại `question`. */
  readonly answerQuestion: Pick<AnswerQuestion, "answer">;
  /** (202) Ngày nghỉ của người gửi, để gợi ý ngày làm việc liền trước. */
  readonly dayOffs: Pick<DayOffRepository, "listBetween">;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  readonly log: (line: string) => void;
  /** Đồng hồ đo thời lượng lượt cho dòng log (mặc định `performance.now`); test cài để dòng log ổn định. */
  readonly elapsedMs?: () => number;
  /** 096 D-8: lô log của người này đang chạy → bước áp thao tác trả `batch_in_progress`, không lưu gì. Composition root luôn nối. */
  readonly batchGate?: Pick<LogBatchGate, "isRunning">;
  /** (202) Chỉ app fake bật: kịch bản AI không khai `dateQuote` là không thử ngày đoán, coi như ngày rõ. Vắng = AI bỏ sót khoá là đoán. */
  readonly trustMissingDateQuote?: boolean;
}

export interface SendChatMessageCommand {
  readonly text: string;
  readonly boardDate: string;
}

export interface SendChatMessageSuccess {
  readonly ok: true;
  readonly messages: readonly [ChatMessageView, ChatMessageView];
  readonly focusDate: VnDate | null;
  readonly changedDates: readonly VnDate[];
}

export type SendChatMessageFailure =
  | { readonly ok: false; readonly error: "empty_message" }
  | { readonly ok: false; readonly error: "message_too_long"; readonly max: number }
  | { readonly ok: false; readonly error: "invalid_date" }
  | { readonly ok: false; readonly error: "turn_in_progress" }
  | { readonly ok: false; readonly error: "ai_unavailable"; readonly reason: AiCredentialReason }
  | { readonly ok: false; readonly error: "draft_changed" }
  | { readonly ok: false; readonly error: "batch_in_progress" }
  | { readonly ok: false; readonly error: "future_date"; readonly dates: readonly VnDate[] }
  | { readonly ok: false; readonly error: "too_many_entries"; readonly date: VnDate; readonly max: number }
  | { readonly ok: false; readonly error: "ai_failed"; readonly reason: Exclude<DraftAiFailureReason, AiCredentialReason> };

export type SendChatMessageResult = SendChatMessageSuccess | SendChatMessageFailure;

const CREDENTIAL_REASONS: ReadonlySet<string> = new Set<AiCredentialReason>(["key_not_set", "key_needs_reentry", "base_url_not_set", "base_url_needs_reentry", "shared_key_off"]);

function isCredentialReason(reason: DraftAiFailureReason): reason is AiCredentialReason {
  return CREDENTIAL_REASONS.has(reason);
}

/** Các ngày mà lượt có thể chạm, tính trước khi áp: ngày đích đúng dạng và không sau hôm nay + ngày nguồn của các dòng đã gửi cho AI. */
function candidateDatesOf(ops: readonly DraftOperation[], visible: ReadonlyMap<number, DraftEntry>, today: VnDate): VnDate[] {
  const dates = new Set<VnDate>();
  for (const op of ops) {
    if (op.op !== "delete") {
      const d = parseVnDate(op.entry.date);
      if (d !== null && d <= today) dates.add(d);
    }
    if (op.op !== "add") {
      const source = visible.get(op.entryId);
      if (source !== undefined) dates.add(source.date);
    }
  }
  return [...dates].sort();
}

/** Trước 04:00 giờ VN (095 D-5, 202 AC-9): ngày làm việc hôm trước có thể chưa kết thúc. */
const isBeforeDawn = (at: Date): boolean => vnTimeOf(at) < "04:00";

function windowDatesOf(today: VnDate): VnDate[] {
  const from = promptWindowStart(today);
  const n = vnDaysBetween(from, today);
  return Array.from({ length: n + 1 }, (_, i) => addVnDays(from, i));
}

type AppliedTurn = { readonly ok: true; readonly payload: AssistantPayload; readonly changedDates: readonly VnDate[] } | SendChatMessageFailure;

/** Bộ đếm cho dòng log của lượt: chỉ mã (101 D-6 thêm loại và trạng thái câu hỏi). */
interface TurnCounter {
  ops: number;
  /** (099) Số ví dụ sửa đã gửi trong prompt. */
  examples: number;
  logCode?: string;
  question?: { readonly type: string; readonly status: string };
  /** (114, D-5) Nguồn key khi lần gọi AI đã tới provider. */
  keySource?: AiKeySource;
}

/** (114, D-5) ` key=user|app` cuối dòng TURN khi lần gọi đã tới provider; còn lại rỗng. */
const keyOf = (counter: TurnCounter): string => (counter.keySource === undefined ? "" : ` key=${counter.keySource}`);

/**
 * Một lượt chat (095 D-8): (1) xoá tin quá hạn, kiểm chữ + `boardDate`; (2) khoá một lượt mỗi người (trong bộ nhớ tiến trình); (3) key AI
 * chưa dùng được → `ai_unavailable` (không gọi AI, không đọc Jira); (4) đọc bộ rule, nháp 31 ngày + phiên bản, đã log của `boardDate`, 6 tin
 * gần nhất, dựng prompt; (5) một lần gọi AI có cấu trúc; (6) `operations` → trong một `UnitOfWork.run`: kiểm phiên bản các ngày bị chạm,
 * áp tất cả hoặc không, ghi nháp, dựng bảng trong chat, lưu hai tin; kind khác → lưu hai tin. Lỗi bất kỳ sau bước 2 → không ghi gì.
 * (8) Một dòng `[worklog-ai] TURN` mỗi lượt sau khi khoá: chỉ mã, không nội dung, không ticket, không model, không token; (114) nối
 * ` key=user|app` khi lần gọi AI đã tới provider.
 * 202: ngày của mỗi thao tác do `resolveDraftDates` chốt; dòng rơi vào ngày đoán được ghi vào `dateGuesses` của tin AI.
 * 101 D-6: `kind = question` → `AnswerQuestion` (kiểm tham số, đọc Jira/bộ rule/ngày nghỉ của chính người hỏi, câu trả lời của code; bỏ
 * `message` của AI) rồi lưu hai tin trong một `UnitOfWork.run`; không đụng nháp, không đổi phiên bản ngày. Dòng log thêm `q=`, `status=`.
 */
export class SendChatMessage {
  private readonly busy = new Set<number>();

  constructor(private readonly deps: SendChatMessageDeps) {}

  async send(userId: number, command: SendChatMessageCommand, options: { readonly signal?: AbortSignal } = {}): Promise<SendChatMessageResult> {
    const now0 = this.deps.clock.now();
    this.deps.unitOfWork.run(() => purgeExpiredChat(this.deps.chats, now0));
    const parsed = parseChatText(command.text);
    if (!parsed.ok) return parsed.error === "empty_message" ? { ok: false, error: "empty_message" } : { ok: false, error: "message_too_long", max: MAX_CHAT_MESSAGE_LENGTH };
    const today0 = vnDateOf(now0);
    const boardDate = parseVnDate(command.boardDate);
    if (boardDate === null || boardDate > today0) return { ok: false, error: "invalid_date" };
    if (this.busy.has(userId)) return { ok: false, error: "turn_in_progress" };
    this.busy.add(userId);
    const elapsed = this.deps.elapsedMs ?? (() => performance.now());
    const started = elapsed();
    const counter: TurnCounter = { ops: 0, examples: 0 };
    let result: SendChatMessageResult;
    try {
      result = await this.turn(userId, parsed.text, boardDate, options.signal, counter);
    } catch (error) {
      this.deps.log(`[worklog-ai] TURN user=${userId} failed=error ms=${Math.round(elapsed() - started)}${keyOf(counter)}`);
      throw error;
    } finally {
      this.busy.delete(userId);
    }
    const ms = Math.round(elapsed() - started);
    if (result.ok && counter.question !== undefined) {
      this.deps.log(`[worklog-ai] TURN user=${userId} kind=question q=${counter.question.type} status=${counter.question.status} ex=${counter.examples} ms=${ms}${keyOf(counter)}`);
    } else if (result.ok) {
      const kind = result.messages[1].kind ?? "operations";
      this.deps.log(`[worklog-ai] TURN user=${userId} kind=${kind} ops=${counter.ops} ex=${counter.examples} ms=${ms}${keyOf(counter)}`);
    } else {
      const code = counter.logCode ?? (result.error === "ai_failed" || result.error === "ai_unavailable" ? result.reason : result.error);
      this.deps.log(`[worklog-ai] TURN user=${userId} failed=${code} ms=${ms}${keyOf(counter)}`);
    }
    return result;
  }

  private async turn(userId: number, text: string, boardDate: VnDate, signal: AbortSignal | undefined, counter: TurnCounter): Promise<SendChatMessageResult> {
    const status = this.deps.ai.status(userId);
    if (status !== "ready") return { ok: false, error: "ai_unavailable", reason: status };

    const readAt = this.deps.clock.now();
    const today = vnDateOf(readAt);
    const ruleSet = this.deps.rules.current(userId);
    const windowDates = windowDatesOf(today);
    const { drafts, versions, recent, savedExamples } = this.deps.unitOfWork.run(() => {
      const thread = this.deps.chats.openThread(userId);
      return {
        drafts: this.deps.drafts.entriesBetween(userId, windowDates[0] ?? today, today),
        versions: this.deps.drafts.versionsOf(userId, windowDates),
        recent: thread === null ? [] : this.deps.chats.recentMessagesOf(thread.id, 6),
        savedExamples: ruleSet === null ? [] : this.savedExamplesOf(userId, ruleSet.ruleSetId),
      };
    });
    const examples = this.examplesFor(userId, ruleSet, savedExamples);
    const loggedRead = await this.deps.worklogs.day(userId, boardDate, signal === undefined ? {} : { signal });
    const logged: PromptLogged = loggedRead.ok
      ? { date: boardDate, worklogs: loggedRead.day.worklogs.map((w) => ({ issueKey: w.issueKey, summary: w.issueSummary, minutes: Math.round(w.timeSpentSeconds / 60) })) }
      : { date: boardDate, unavailable: true };
    const boardLoggedSeconds = loggedRead.ok ? loggedRead.day.totalSeconds : null;
    const recentMessages = recent.map((m) => ({
      role: m.role,
      text: m.text,
      date: vnDateOf(new Date(m.createdAt)),
      beforeDawn: isBeforeDawn(new Date(m.createdAt)),
      ...(m.payload === null ? {} : { kind: m.payload.kind, assumedDayEntryIds: m.payload.dateGuesses?.flatMap((g) => g.entryIds) ?? [] }),
    }));
    const prompt = draftPromptOf({ now: readAt, boardDate, ruleSet, examples, drafts, logged, recentMessages, message: text });
    if (!prompt.ok) {
      // Riêng nháp ngày của bảng đã quá trần prompt: không gọi AI; người dùng thấy lỗi `ai_failed failed` có sẵn, dòng log ghi mã riêng.
      counter.logCode = prompt.error;
      return { ok: false, error: "ai_failed", reason: "failed" };
    }
    counter.examples = examples.length;

    const call = await this.deps.ai.draft(userId, { systemPrompt: prompt.systemPrompt, content: prompt.content, outputSchema: DRAFT_AI_OUTPUT_SCHEMA }, signal === undefined ? {} : { signal });
    if (call.keySource !== undefined) counter.keySource = call.keySource;
    if (!call.ok) return isCredentialReason(call.reason) ? { ok: false, error: "ai_unavailable", reason: call.reason } : { ok: false, error: "ai_failed", reason: call.reason };
    if (signal?.aborted === true) return { ok: false, error: "ai_failed", reason: "aborted" };
    const output = parseDraftAiOutput(call.output);
    if (!output.ok) return { ok: false, error: "ai_failed", reason: "bad_output" };
    counter.ops = output.output.operations.length;

    // 101 D-6: câu hỏi → code trả lời (đọc Jira một lần nếu cần) trước khi lưu; chữ AI bị bỏ.
    let answered: { readonly payload: AssistantPayload; readonly text: string } | null = null;
    if (output.output.kind === "question") {
      const reply = await this.deps.answerQuestion.answer(userId, output.output.question ?? UNSUPPORTED_QUESTION, signal === undefined ? {} : { signal });
      if (!reply.ok) return { ok: false, error: "ai_failed", reason: "aborted" };
      counter.question = { type: reply.answer.type, status: reply.answer.status };
      answered = { payload: { kind: "question", focusDate: null, table: null, answer: reply.answer }, text: reply.text };
    }

    const at = this.deps.clock.now();
    const atIso = at.toISOString();
    const visible = new Map(prompt.sentDrafts.map((e) => [e.id, e] as const));
    const userTexts = promptUserTexts({ recentMessages, message: text });
    // 202 D-2: chốt ngày từng thao tác (rõ, đoán hay giữ nguyên) trước khi tính các ngày bị chạm.
    const operations = resolveDraftDates(output.output.operations, {
      boardDate,
      sentOn: today,
      dateTexts: promptDateTexts({ recentMessages, message: text, beforeDawn: isBeforeDawn(readAt) }, today),
      visible,
      trustMissingQuote: this.deps.trustMissingDateQuote ?? false,
    });
    const applied = this.deps.unitOfWork.run((): (AppliedTurn & { readonly views?: readonly [ChatMessageView, ChatMessageView] }) => {
      const kind = output.output.kind;
      const turn: AppliedTurn =
        kind === "operations"
          ? this.applyOperations(userId, operations, { today: vnDateOf(at), sentOn: today, visible, versions, windowStart: windowDates[0] ?? today, userTexts, ruleSet, text, model: call.model, atIso, boardDate, boardLoggedSeconds })
          : { ok: true, payload: answered?.payload ?? { kind, focusDate: null, table: null, answer: null }, changedDates: [] };
      if (!turn.ok) return turn;
      const aiText = kind === "question" ? (answered?.text ?? "") : displayTextOf({ kind, message: output.output.message });
      const thread = this.deps.chats.openThread(userId) ?? this.deps.chats.createThread(userId, atIso);
      const userMessage = this.deps.chats.appendMessage(thread.id, { role: "user", text, payload: null }, readAt.toISOString()); // giờ gửi, không phải giờ AI xong (202: "hôm qua" tính theo ngày gửi)
      const aiMessage = this.deps.chats.appendMessage(thread.id, { role: "assistant", text: aiText, payload: turn.payload }, atIso);
      const open = openGuessesOf(this.deps.drafts.entriesOfDates(userId, turn.payload.dateGuesses?.map((g) => g.date) ?? []));
      return { ...turn, views: [chatMessageViewOf(userMessage, open), chatMessageViewOf(aiMessage, open)] };
    });
    if (!applied.ok) return applied;
    if (applied.views === undefined) throw new Error("lượt thành công phải có hai tin");
    return { ok: true, messages: applied.views, focusDate: applied.payload.focusDate, changedDates: applied.changedDates };
  }

  /** (099 D-6) Ví dụ chỉ là phụ (best-effort, như `LogDraftBatch.firstRulesOf`): đọc kho lỗi (vd `StorageError corrupt`) → `[]`, lượt vẫn chạy. */
  private savedExamplesOf(userId: number, ruleSetId: number): readonly EditExample[] {
    try {
      return this.deps.examples.listForRuleSet(userId, ruleSetId);
    } catch {
      return [];
    }
  }

  /**
   * (099 D-6) Ví dụ sửa gửi kèm: chỉ của chính người gửi, cùng bộ đang dùng (đã lọc khi đọc), ánh xạ của phiên bản ví dụ tương thích với bộ
   * đang dùng (mỗi phiên bản đọc một lần mỗi lượt; không đọc được hoặc đọc lỗi → không dùng), rồi `examplesForPrompt`.
   */
  private examplesFor(userId: number, ruleSet: DraftRuleSet | null, saved: readonly EditExample[]): PromptEditExample[] {
    if (ruleSet === null || saved.length === 0) return [];
    const rowsByVersion = new Map<number, readonly DraftRuleRow[] | null>();
    const rowsOf = (version: number): readonly DraftRuleRow[] | null => {
      if (!rowsByVersion.has(version)) {
        let rows: readonly DraftRuleRow[] | null;
        try {
          rows = (version === ruleSet.version ? ruleSet : this.deps.ruleVersions.of(userId, ruleSet.ruleSetId, version))?.rows ?? null;
        } catch {
          rows = null;
        }
        rowsByVersion.set(version, rows);
      }
      return rowsByVersion.get(version) ?? null;
    };
    return examplesForPrompt(saved, (ex) => {
      const rows = rowsOf(ex.ruleVersion);
      return rows !== null && ruleMappingsCompatible(rows, ruleSet.rows);
    });
  }

  /** Bước 6 cho `kind = operations`; chạy trong `UnitOfWork.run` của bên gọi. */
  private applyOperations(
    userId: number,
    operations: readonly DraftOperation[],
    ctx: {
      readonly today: VnDate;
      readonly sentOn: VnDate;
      readonly visible: ReadonlyMap<number, DraftEntry>;
      readonly versions: ReadonlyMap<VnDate, number>;
      readonly windowStart: VnDate;
      readonly userTexts: readonly string[];
      readonly ruleSet: ReturnType<ActiveRuleSetReader["current"]>;
      readonly text: string;
      readonly model: string | null;
      readonly atIso: string;
      readonly boardDate: VnDate;
      readonly boardLoggedSeconds: number | null;
    },
  ): AppliedTurn {
    if (this.deps.batchGate?.isRunning(userId) === true) return { ok: false, error: "batch_in_progress" }; // 096 D-8: như draft_changed
    const candidates = candidateDatesOf(operations, ctx.visible, ctx.today);
    const currentVersions = this.deps.drafts.versionsOf(userId, candidates);
    for (const d of candidates) {
      if (d < ctx.windowStart) continue; // ngoài cửa sổ prompt: AI không thấy nháp ngày đó, chỉ thêm vào cuối (đọc mới bên dưới)
      if ((currentVersions.get(d) ?? 0) !== (ctx.versions.get(d) ?? 0)) return { ok: false, error: "draft_changed" };
    }
    const current = this.deps.drafts.entriesOfDates(userId, candidates);
    const result = applyDraftOperations(current, new Set(ctx.visible.keys()), operations, {
      today: ctx.today,
      ruleTickets: ruleTicketsOf(ctx.ruleSet),
      userTexts: ctx.userTexts,
      origin: { userText: ctx.text, ruleSetId: ctx.ruleSet?.ruleSetId ?? null, ruleVersion: ctx.ruleSet?.version ?? null, model: ctx.model, at: ctx.atIso },
    });
    if (!result.ok) {
      switch (result.error) {
        case "future_date":
          return { ok: false, error: "future_date", dates: result.dates };
        case "too_many_entries":
          return { ok: false, error: "too_many_entries", date: result.date, max: DRAFT_LIMITS.entriesPerDay };
        default:
          return { ok: false, error: "ai_failed", reason: "bad_output" };
      }
    }
    const ids = this.deps.drafts.writeDays(
      userId,
      result.days.map((d) => ({ date: d.date, version: (currentVersions.get(d.date) ?? 0) + 1, entries: d.entries.map((e) => ({ ...e, id: e.id > 0 ? e.id : null })) })),
      ctx.atIso,
    );
    const withRealIds = realIdsOf(result, ids);
    const table = chatTableOf({ snapshotAt: ctx.atIso, touched: withRealIds.touched, days: withRealIds.days, boardDate: ctx.boardDate, boardLoggedSeconds: ctx.boardLoggedSeconds });
    const guessed = withRealIds.touched.filter((t) => t.newlyGuessed).map((t) => t.entry);
    const daysOff = new Set(guessed.length === 0 ? [] : this.deps.dayOffs.listBetween(userId, addVnDays(ctx.sentOn, -SUGGESTED_DATE_LOOKBACK_DAYS), ctx.sentOn));
    const dateGuesses = dateGuessesOf(guessed, ctx.sentOn, daysOff);
    return {
      ok: true,
      payload: { kind: "operations", focusDate: result.focusDate, table, answer: null, ...(dateGuesses.length > 0 ? { dateGuesses } : {}) },
      changedDates: result.touchedDates,
    };
  }
}

/** Thay id tạm âm của dòng mới bằng id DB do `writeDays` trả (cùng thứ tự ngày + dòng). */
function realIdsOf(result: ApplyDraftSuccess, ids: readonly (readonly number[])[]): Pick<ApplyDraftSuccess, "touched" | "days"> {
  const map = new Map<number, number>();
  result.days.forEach((d, i) => {
    d.entries.forEach((e, j) => {
      const id = ids[i]?.[j];
      if (id === undefined) throw new Error("writeDays phải trả đủ id");
      if (e.id < 0) map.set(e.id, id);
    });
  });
  const fix = (e: DraftEntry): DraftEntry => (e.id < 0 ? { ...e, id: map.get(e.id) ?? e.id } : e);
  return { touched: result.touched.map((t) => ({ ...t, entry: fix(t.entry) })), days: result.days.map((d) => ({ date: d.date, entries: d.entries.map(fix) })) };
}
