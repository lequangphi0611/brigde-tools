import { beforeEach, describe, expect, it } from "vitest";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import type { QuestionRequest } from "../domain/chat-question.ts";
import type { VnDate } from "../domain/vn-date.ts";
import type { DraftRuleSet } from "../domain/worklog-draft.ts";
import { AnswerQuestion } from "./answer-question.ts";
import type { ReadMyWorklogsResult } from "./read-my-worklogs.ts";

const MAI = 7;
const D = (s: string) => s as VnDate;
const TODAY = D("2026-12-11");
const RULES: DraftRuleSet = {
  ruleSetId: 1,
  version: 1,
  instruction: "",
  rows: [{ project: "Sao Mai", kind: "B", defaultLogTicket: "SM-1", workTypeTickets: [], signals: { jiraPrefixes: ["SM"], repos: [], keywords: [] }, referencePatterns: ["x"] }],
};
const Q = (type: QuestionRequest["type"], over: Partial<QuestionRequest> = {}): QuestionRequest => ({ type, from: null, to: null, ticket: null, project: null, ...over });
const w = (id: string, key: string, date: string, hm: string, seconds: number, description: string | null = null) => ({
  id,
  issueKey: key,
  issueSummary: `t ${key}`,
  startedAt: new Date(`${date}T${hm}:00+07:00`).toISOString(),
  startTime: hm,
  timeSpentSeconds: seconds,
  issueUrl: `https://j.test/browse/${key}`,
  description,
});

describe("101 AnswerQuestion (D-6, AC-10)", () => {
  let clock: ControllableClock;
  let rules: DraftRuleSet | null;
  let calls: Array<{ userId: number; from: string; to: string; signal?: AbortSignal }>;
  let dayOffCalls: Array<[number, string, string]>;
  let result: ReadMyWorklogsResult;
  let useCase: AnswerQuestion;

  beforeEach(() => {
    clock = new ControllableClock();
    clock.set("2026-12-11T03:00:00Z");
    rules = RULES;
    calls = [];
    dayOffCalls = [];
    result = {
      ok: true,
      today: TODAY,
      readAt: "2026-12-11T03:00:00.000Z",
      readTime: "10:00",
      days: [
        { date: D("2026-12-10"), totalSeconds: 3_600, worklogs: [w("2", "XY-9", "2026-12-10", "08:00", 3_600)] },
        { date: TODAY, totalSeconds: 9_000, worklogs: [w("3", "SM-7", "2026-12-11", "09:00", 7_200, "Sửa form đăng nhập"), w("4", "SM-1", "2026-12-11", "08:30", 1_800)] },
      ],
    };
    useCase = new AnswerQuestion({
      rules: { current: () => rules },
      worklogs: {
        range: async (userId, from, to, opts) => {
          calls.push({ userId, from, to, ...(opts?.signal ? { signal: opts.signal } : {}) });
          return result;
        },
      },
      dayOffs: {
        listBetween: (userId, from, to) => {
          dayOffCalls.push([userId, from, to]);
          return [];
        },
      },
      clock,
    });
  });

  it("worklogs: một range với userId + khoảng, signal được chuyển; lọc dự án theo bộ rule; snapshotAt từ Clock", async () => {
    const signal = new AbortController().signal;
    const r = await useCase.answer(MAI, Q("worklogs", { from: "2026-12-10", to: "2026-12-20", project: "sao mai" }), { signal });
    expect(calls).toEqual([{ userId: MAI, from: "2026-12-10", to: "2026-12-11", signal }]);
    if (!r.ok) throw new Error("aborted");
    expect(r.text).toBe("Từ 10/12 (T5) tới 11/12 (T6, hôm nay): bạn đã log 2h 30m trên Jira, 2 worklog thuộc dự án Sao Mai (theo bộ rule: ticket SM-1; tiền tố SM).");
    expect(r.answer.logged?.snapshotAt).toBe("2026-12-11T03:00:00.000Z");
    expect(r.answer.logged?.rows.map((x) => [x.issueKey, x.startTime, x.description])).toEqual([
      ["SM-1", "08:30", null],
      ["SM-7", "09:00", "Sửa form đăng nhập"],
    ]);
    expect(r.text).not.toContain("Sửa form"); // (113) description chỉ ở bảng, không ở chữ câu trả lời
    expect(dayOffCalls).toEqual([]);
  });

  it("worklogs không nói ngày → hôm nay; ticket thắng project", async () => {
    const r = await useCase.answer(MAI, Q("worklogs", { ticket: "sm-7", project: "Không có" }));
    expect(calls.map((c) => [c.from, c.to])).toEqual([["2026-12-11", "2026-12-11"]]);
    expect(r.ok && r.text).toBe("Ngày 11/12 (T6, hôm nay): bạn đã log 2h trên Jira, 1 worklog trên ticket SM-7.");
  });

  it("short_days: đọc ngày nghỉ của chính người đó trong khoảng (T2 tuần này tới hôm nay khi không nói ngày)", async () => {
    const r = await useCase.answer(MAI, Q("short_days", { ticket: "rác", project: "rác" }));
    expect(calls.map((c) => [c.userId, c.from, c.to])).toEqual([[MAI, "2026-12-07", "2026-12-11"]]);
    expect(dayOffCalls).toEqual([[MAI, "2026-12-07", "2026-12-11"]]);
    expect(r.ok && r.answer).toMatchObject({ type: "short_days", status: "answered", link: "calendar" });
  });

  it("lọc dự án khi chưa có bộ rule → no_rule_set; rule, other_person, unsupported, lỗi tham số → không đọc Jira", async () => {
    rules = null;
    expect(await useCase.answer(MAI, Q("worklogs", { project: "Sao Mai" }))).toMatchObject({
      ok: true,
      answer: { status: "no_rule_set", link: "rules" },
      text: "Bạn chưa có bộ rule đang dùng nên chưa lọc theo dự án được.",
    });
    rules = RULES;
    for (const q of [Q("rule"), Q("rule", { project: "Sao Mai" }), Q("other_person", { from: "2026-12-07" }), Q("unsupported"), Q("worklogs", { from: "x" }), Q("short_days", { from: "2026-12-14" }), Q("worklogs", { ticket: "SM 7" })]) {
      const r = await useCase.answer(MAI, q);
      expect(r.ok, JSON.stringify(q)).toBe(true);
    }
    expect(calls).toEqual([]);
    expect(dayOffCalls).toEqual([]);
  });

  it("Jira lỗi → jira_unavailable (invalid_date coi như jira_read_failed); signal huỷ trong lúc đọc → aborted", async () => {
    result = { ok: false, error: "needs_reentry" };
    expect(await useCase.answer(MAI, Q("short_days"))).toMatchObject({ ok: true, answer: { status: "jira_unavailable", reason: "needs_reentry", link: "jira_connection" } });
    result = { ok: false, error: "invalid_date", today: TODAY };
    expect(await useCase.answer(MAI, Q("worklogs"))).toMatchObject({ ok: true, answer: { status: "jira_unavailable", reason: "jira_read_failed", link: null } });
    const controller = new AbortController();
    controller.abort();
    expect(await useCase.answer(MAI, Q("worklogs"), { signal: controller.signal })).toEqual({ ok: false, error: "aborted" });
  });
});
