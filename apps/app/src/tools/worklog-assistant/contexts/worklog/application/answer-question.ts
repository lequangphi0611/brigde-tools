import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import {
  fixedReplyOf,
  jiraUnavailableReplyOf,
  matchProject,
  paramErrorReplyOf,
  projectErrorReplyOf,
  questionRangeOf,
  questionTicketOf,
  ruleReplyOf,
  shortDaysReplyOf,
  worklogsReplyOf,
  type AnswerWorklog,
  type QuestionReply,
  type QuestionRequest,
  type WorklogFilter,
} from "../domain/chat-question.ts";
import { vnDateOf } from "../domain/vn-date.ts";
import type { ActiveRuleSetReader } from "./active-rule-set-reader.port.ts";
import type { DayOffRepository } from "./day-off-repository.port.ts";
import type { ReadMyWorklogs, ReadMyWorklogsResult } from "./read-my-worklogs.ts";

export interface AnswerQuestionDeps {
  readonly rules: ActiveRuleSetReader;
  /** Đọc worklog của chính người hỏi (090): một lần `range` cho câu `worklogs`/`short_days` hợp lệ. */
  readonly worklogs: Pick<ReadMyWorklogs, "range">;
  readonly dayOffs: Pick<DayOffRepository, "listBetween">;
  readonly clock: Clock;
}

export type AnswerQuestionResult = ({ readonly ok: true } & QuestionReply) | { readonly ok: false; readonly error: "aborted" };

/**
 * Trả lời một câu hỏi trong chat (101 D-6): kiểm tham số (D-3) trước, lỗi tham số không đọc Jira; chỉ `worklogs`/`short_days` hợp lệ đọc
 * Jira đúng một lần `ReadMyWorklogs.range` bằng `userId` của phiên; `short_days` đọc thêm ngày nghỉ của chính người đó; `rule` đọc bộ rule
 * đang dùng. Câu trả lời do code dựng (D-4), không dùng chữ AI. Lỗi Jira là câu trả lời `jira_unavailable`, không làm hỏng lượt; `signal`
 * bị huỷ trong lúc đọc → `aborted`.
 */
export class AnswerQuestion {
  constructor(private readonly deps: AnswerQuestionDeps) {}

  async answer(userId: number, question: QuestionRequest, options: { readonly signal?: AbortSignal } = {}): Promise<AnswerQuestionResult> {
    const today = vnDateOf(this.deps.clock.now());
    switch (question.type) {
      case "other_person":
      case "unsupported":
        return { ok: true, ...fixedReplyOf(question.type, today) };
      case "rule":
        return { ok: true, ...ruleReplyOf(this.deps.rules.current(userId), question.project, today) };
      case "worklogs":
      case "short_days":
        break;
    }
    const type = question.type;
    const range = questionRangeOf(type, question.from, question.to, today);
    if (!range.ok) return { ok: true, ...paramErrorReplyOf(type, range.status, today) };

    let filter: WorklogFilter = { kind: "none" };
    if (type === "worklogs") {
      const ticket = questionTicketOf(question.ticket);
      if (!ticket.ok) return { ok: true, ...paramErrorReplyOf(type, "ticket_invalid", today, range.range) };
      if (ticket.ticket !== null) {
        filter = { kind: "ticket", ticket: ticket.ticket };
      } else if (question.project !== null) {
        const ruleSet = this.deps.rules.current(userId);
        const row = ruleSet === null ? null : matchProject(ruleSet.rows, question.project);
        if (row === null) return { ok: true, ...projectErrorReplyOf(type, ruleSet, today, range.range) };
        filter = { kind: "project", row };
      }
    }

    const read: ReadMyWorklogsResult = await this.deps.worklogs.range(userId, range.range.from, range.range.to, options.signal === undefined ? {} : { signal: options.signal });
    if (options.signal?.aborted === true) return { ok: false, error: "aborted" };
    if (!read.ok) {
      // `invalid_date` không xảy ra (khoảng đã kiểm, cùng đồng hồ); nếu có thì coi như không đọc được.
      const reason = read.error === "invalid_date" ? "jira_read_failed" : read.error;
      return { ok: true, ...jiraUnavailableReplyOf(type, reason, range.range, today) };
    }
    if (type === "short_days") {
      const daysOff = this.deps.dayOffs.listBetween(userId, range.range.from, range.range.to);
      return { ok: true, ...shortDaysReplyOf({ range: range.range, totals: read.days, daysOff, today }) };
    }
    const worklogs: AnswerWorklog[] = read.days.flatMap((d) =>
      d.worklogs.map((w) => ({ date: d.date, startedAt: w.startedAt, startTime: w.startTime, issueKey: w.issueKey, issueSummary: w.issueSummary, seconds: w.timeSpentSeconds, issueUrl: w.issueUrl, description: w.description })),
    );
    return { ok: true, ...worklogsReplyOf({ range: range.range, worklogs, filter, snapshotAt: this.deps.clock.now().toISOString(), today }) };
  }
}
