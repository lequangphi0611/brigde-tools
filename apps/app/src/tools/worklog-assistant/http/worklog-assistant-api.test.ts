import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApiRouter } from "../../../server/api-route.ts";
import { AesGcmSecretCipher } from "../../../shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { InMemoryMasterKeyStore } from "../../../shared/infrastructure/secrets/in-memory-master-key-store.ts";
import type { SecretCipher } from "../../../shared/ports/secret-cipher.port.ts";
import type { MemorySettingStore } from "../../../shared/testing/memory-setting-store.ts";
import { CheckJiraConnection } from "../contexts/worklog/application/check-jira-connection.ts";
import { CheckJiraServer } from "../contexts/worklog/application/check-jira-server.ts";
import { DeleteJiraToken, GetJiraConnection, SaveJiraToken } from "../contexts/worklog/application/jira-connection.ts";
import { JiraCredentials } from "../contexts/worklog/application/jira-credentials.ts";
import { ListJiraLinks, RemoveJiraLink } from "../contexts/worklog/application/jira-links.ts";
import { GetJiraSetup, SetJiraBaseUrl } from "../contexts/worklog/application/jira-setup.ts";
import { SetDayOff } from "../contexts/worklog/application/day-off.ts";
import { ReadMyWorklogs } from "../contexts/worklog/application/read-my-worklogs.ts";
import { ReadWorklogCalendar } from "../contexts/worklog/application/read-worklog-calendar.ts";
import { ShortDayTracker } from "../contexts/worklog/application/short-day-tracker.ts";
import { ReadWorklogReminder, SetReminderTimes } from "../contexts/worklog/application/worklog-reminder.ts";
import { SqliteReminderTimeRepository } from "../contexts/worklog/infrastructure/sqlite-reminder-time-repository.ts";
import { SqliteDayOffRepository } from "../contexts/worklog/infrastructure/sqlite-day-off-repository.ts";
import { jiraConnectionFixture, type JiraConnectionFixture } from "../contexts/worklog/infrastructure/testing/jira-connection-fixture.ts";
import { FakeJiraGateway } from "../test-harness/fake-jira-gateway.ts";
import { GetRuleSet } from "../contexts/logging-rules/application/get-rule-set.ts";
import { ListRuleSets } from "../contexts/logging-rules/application/list-rule-sets.ts";
import { ActivateRuleSet, CreateRuleSet, DeleteRuleSet, RenameRuleSet } from "../contexts/logging-rules/application/manage-rule-sets.ts";
import { SaveRuleSet } from "../contexts/logging-rules/application/save-rule-set.ts";
import { ReviewInstruction } from "../contexts/logging-rules/application/review-instruction.ts";
import { GetRuleSetShare, ShareRuleSet, UnshareRuleSet } from "../contexts/logging-rules/application/share-rule-set.ts";
import { CopySharedRuleSet, GetSharedRuleSet, ListSharedRuleSets } from "../contexts/logging-rules/application/shared-rule-sets.ts";
import type { ShareOwnerDirectory } from "../contexts/logging-rules/application/share-owner-directory.port.ts";
import type { InstructionReviewAiCall, InstructionReviewAiRequest } from "../contexts/logging-rules/application/instruction-review-ai.port.ts";
import { SqliteRuleSetRepository } from "../contexts/logging-rules/infrastructure/sqlite-rule-set-repository.ts";
import { ReadRuleSetSnapshot } from "../contexts/logging-rules/application/read-rule-set-snapshot.ts";
import type { DraftRuleSet } from "../contexts/worklog/domain/worklog-draft.ts";
import { SqliteEditExampleRepository } from "../contexts/worklog/infrastructure/sqlite-edit-example-repository.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { GetChat, StartNewChat } from "../contexts/worklog/application/chat-thread.ts";
import type { DraftAiCall, DraftAssistantAi } from "../contexts/worklog/application/draft-assistant-ai.port.ts";
import { DismissAutoLogHint, ReadAutoLogSchedule, SetAutoLogSchedule } from "../contexts/worklog/application/auto-log-schedule.ts";
import { AutoLogClaims } from "../contexts/worklog/application/auto-log-claims.ts";
import { AutoLogResults } from "../contexts/worklog/application/auto-log-results.ts";
import { ConfirmNotLogged } from "../contexts/worklog/application/confirm-not-logged.ts";
import { DraftBatchWriter } from "../contexts/worklog/application/draft-batch-writer.ts";
import { SqliteAutoLogRunRepository } from "../contexts/worklog/infrastructure/sqlite-auto-log-run-repository.ts";
import { HoldDraftEntries } from "../contexts/worklog/application/hold-draft-entries.ts";
import { JiraReadCache } from "../contexts/worklog/application/jira-read-cache.ts";
import { UndoAutoLog } from "../contexts/worklog/application/undo-auto-log.ts";
import { PreviewAutoLog } from "../contexts/worklog/application/preview-auto-log.ts";
import { SqliteAutoLogScheduleRepository } from "../contexts/worklog/infrastructure/sqlite-auto-log-schedule-repository.ts";
import { MoveDraftEntries } from "../contexts/worklog/application/move-draft-entries.ts";
import { GetDraftDay, SaveDraftDay } from "../contexts/worklog/application/save-draft-day.ts";
import { SendChatMessage } from "../contexts/worklog/application/send-chat-message.ts";
import { AnswerQuestion } from "../contexts/worklog/application/answer-question.ts";
import { SqliteChatRepository } from "../contexts/worklog/infrastructure/sqlite-chat-repository.ts";
import { SqliteDraftRepository } from "../contexts/worklog/infrastructure/sqlite-draft-repository.ts";
import { LogBatchGate } from "../contexts/worklog/application/log-batch-gate.ts";
import { MoveLoggedWorklog } from "../contexts/worklog/application/move-logged-worklog.ts";
import { PreviewLogBatch } from "../contexts/worklog/application/preview-log-batch.ts";
import type { VnDate } from "../contexts/worklog/domain/vn-date.ts";
import { LogDraftBatch } from "../contexts/worklog/application/log-draft-batch.ts";
import { CheckRuleTickets } from "../contexts/worklog/application/check-rule-tickets.ts";
import { ReadTicketTitles } from "../contexts/worklog/application/read-ticket-titles.ts";
import { DeleteEditExample, ListEditExamples } from "../contexts/worklog/application/edit-examples.ts";
import { SqliteLoggedWorklogRepository } from "../contexts/worklog/infrastructure/sqlite-logged-worklog-repository.ts";
import {
  MAX_AUTO_LOG_SCHEDULE_BODY_BYTES,
  MAX_CHAT_MESSAGE_BODY_BYTES,
  MAX_DRAFT_HOLD_BODY_BYTES,
  MAX_DRAFT_DAY_BODY_BYTES,
  MAX_DRAFT_MOVE_BODY_BYTES,
  MAX_EMPTY_BODY_BYTES,
  MAX_JIRA_SETTINGS_BODY_BYTES,
  MAX_LOG_BATCH_BODY_BYTES,
  MAX_RAW_CHAT_TEXT,
  MAX_RAW_DRAFT_DESCRIPTION,
  MAX_RAW_DRAFT_ENTRIES,
  MAX_RAW_DRAFT_TICKET,
  MAX_RAW_DRAFT_WORK_REF,
  MAX_RAW_INSTRUCTION,
  MAX_RAW_RULE_SET_NAME,
  MAX_RAW_RULE_STRING,
  MAX_RULE_SET_OP_BODY_BYTES,
  MAX_RULES_BODY_BYTES,
  MAX_WORKLOG_MOVE_BODY_BYTES,
  maxValidRuleSetBodyBytes,
  registerWorklogAssistantApi,
} from "./worklog-assistant-api.ts";

const JSON_HEADERS = { "content-type": "application/json" };
const API = "/api/worklog-assistant";
const HOST = "jira.example.test";

let app: Hono;
let settings: MemorySettingStore;
let jira: FakeJiraGateway;
let lines: string[];
let table: ReturnType<typeof createApiRouter>["table"];
let fx: JiraConnectionFixture<InMemoryMasterKeyStore>;
let actor: number;
let signals: Array<{ topics: readonly string[]; userId?: number }>;
/** (095) AI soạn nháp giả: trạng thái key + hàng đợi kết quả; đếm số lần gọi. */
const draftAi = { status: "ready" as ReturnType<DraftAssistantAi["status"]>, steps: [] as DraftAiCall[], calls: 0 };
/** (098) AI xem lại instruction giả: hàng đợi kết quả; ghi lại yêu cầu và signal. */
const reviewAi = { steps: [] as InstructionReviewAiCall[], calls: [] as Array<{ userId: number; request: InstructionReviewAiRequest; signal: AbortSignal | undefined }> };
/** (096) Cổng một lô dùng chung cho lô log, lưu nháp và chat (như composition root). */
let gate: LogBatchGate;
let editExamples: SqliteEditExampleRepository;
/** (093b) Use case kiểm ticket bộ rule của lần dựng hiện tại (spy số lần gọi). */
let checkRuleTickets: CheckRuleTickets;
/** (201) Use case đọc title ticket của lần dựng hiện tại (spy tham số). */
let readTicketTitles: ReadTicketTitles;
/** (100) Người đủ điều kiện làm chủ bản share: mọi id → `user<id>`, trừ các id trong tập này. */
const ineligibleOwners = new Set<number>();
/** (205) Bộ rule cho phần nhìn trước tự log; mặc định chưa có bộ nào. */
const autoLogRules: { rules: DraftRuleSet | null; current: () => DraftRuleSet | null } = { rules: null, current: () => autoLogRules.rules };

function build(cipher?: SecretCipher) {
  app = new Hono();
  const masterKeys = new InMemoryMasterKeyStore();
  fx = jiraConnectionFixture({ masterKeys, cipher: cipher ?? new AesGcmSecretCipher(masterKeys) });
  settings = fx.settings;
  lines = fx.lines;
  jira = new FakeJiraGateway();
  actor = 42;
  const log = fx.deps.log;
  const deps = fx.deps;
  const credentials = new JiraCredentials(deps);
  const getJiraConnection = new GetJiraConnection(deps);
  const listJiraLinks = new ListJiraLinks({ ...deps, accountNames: { usernamesOf: (ids) => new Map(ids.filter((id) => id !== 99).map((id) => [id, `user${id}`])) } });
  const holder: { tracker?: ShortDayTracker } = {};
  autoLogRules.rules = null;
  const jiraReads = new JiraReadCache(fx.clock);
  const readMyWorklogs = new ReadMyWorklogs({ credentials, gateway: jira, clock: fx.clock, log, elapsedMs: () => 0, cache: jiraReads, onDayTotals: (c, today, days) => holder.tracker?.record(c, today, days) });
  const dayOffs = new SqliteDayOffRepository(fx.db);
  signals = [];
  const tracker = new ShortDayTracker({
    credentials, readMyWorklogs, dayOffs, clock: fx.clock, log, autoRefresh: () => true, elapsedMs: () => 0,
    signals: { signal: (topics, target) => signals.push({ topics: [...topics], ...(target ? { userId: target.userId } : {}) }) },
  });
  holder.tracker = tracker;
  const reminderTimes = new SqliteReminderTimeRepository(fx.db);
  const ruleSets = new SqliteRuleSetRepository(fx.db);
  const unitOfWork = new SqliteUnitOfWork(fx.db);
  const drafts = new SqliteDraftRepository(fx.db);
  const chats = new SqliteChatRepository(fx.db);
  const noRules = { current: () => null };
  draftAi.status = "ready";
  draftAi.steps = [];
  draftAi.calls = 0;
  const ai: DraftAssistantAi = {
    status: () => draftAi.status,
    draft: async () => {
      draftAi.calls += 1;
      return draftAi.steps.shift() ?? { ok: false, reason: "failed" };
    },
  };
  reviewAi.steps = [];
  reviewAi.calls = [];
  gate = new LogBatchGate();
  const logged = new SqliteLoggedWorklogRepository(fx.db);
  editExamples = new SqliteEditExampleRepository(fx.db);
  const readSnapshot = new ReadRuleSetSnapshot({ repository: ruleSets });
  const toDraft = (r: ReturnType<ReadRuleSetSnapshot["of"]>): DraftRuleSet | null => (r.ok ? { ruleSetId: r.snapshot.ruleSetId, version: r.snapshot.version, instruction: r.snapshot.instruction, rows: r.snapshot.rows } : null);
  const ruleVersions = { of: (u: number, id: number, v: number) => toDraft(readSnapshot.of(u, id, v)), latest: (u: number, id: number) => {
      const r = readSnapshot.latest(u, id);
      return r.ok ? { found: true as const, ruleSet: r.snapshot === null ? null : toDraft({ ok: true, snapshot: r.snapshot }) } : { found: false as const };
    },
  };
  checkRuleTickets = new CheckRuleTickets({ ruleSets: ruleVersions, credentials, gateway: jira, unitOfWork, log, elapsedMs: () => 0 });
  readTicketTitles = new ReadTicketTitles({ credentials, gateway: jira, log, elapsedMs: () => 0, cache: jiraReads });
  const autoLogDeps = { schedules: new SqliteAutoLogScheduleRepository(fx.db), dayOffs, credentials, unitOfWork, clock: fx.clock };
  const autoLogRuns = new SqliteAutoLogRunRepository(fx.db);
  const claims = new AutoLogClaims({ schedules: autoLogDeps.schedules, dayOffs, runs: autoLogRuns, clock: fx.clock });
  const autoLogResults = new AutoLogResults({ runs: autoLogRuns, logged, unitOfWork, clock: fx.clock });
  const readAutoLogSchedule = new ReadAutoLogSchedule({ ...autoLogDeps, runs: autoLogRuns });
  const writer = new DraftBatchWriter({ credentials, gateway: jira, drafts, logged, examples: editExamples, ruleVersions, shortDays: tracker, unitOfWork, clock: fx.clock, log, elapsedMs: () => 0 });
  ineligibleOwners.clear();
  const owners: ShareOwnerDirectory = { eligibleOwners: (ids) => new Map(ids.filter((id) => !ineligibleOwners.has(id)).map((id) => [id, `user${id}`])) };
  const api = createApiRouter(app);
  registerWorklogAssistantApi(
    api,
    {
      getJiraSetup: new GetJiraSetup({ settings }),
      setJiraBaseUrl: new SetJiraBaseUrl({ settings, log, unitOfWork }),
      checkJiraServer: new CheckJiraServer({ settings, gateway: jira, log }),
      getJiraConnection,
      saveJiraToken: new SaveJiraToken({ ...deps, gateway: jira }),
      deleteJiraToken: new DeleteJiraToken(deps),
      checkJiraConnection: new CheckJiraConnection({ credentials, gateway: jira, connection: getJiraConnection, log }),
      listJiraLinks,
      removeJiraLink: new RemoveJiraLink({ ...deps, list: listJiraLinks }),
      readMyWorklogs,
      readWorklogCalendar: new ReadWorklogCalendar({ readMyWorklogs, dayOffs, credentials, clock: fx.clock }),
      setDayOff: new SetDayOff({ dayOffs, claims, unitOfWork, clock: fx.clock }),
      readWorklogReminder: new ReadWorklogReminder({ clock: fx.clock, times: reminderTimes, shortDays: tracker, autoLog: autoLogResults }),
      setReminderTimes: new SetReminderTimes({ clock: fx.clock, times: reminderTimes }),
      getRuleSet: new GetRuleSet({ repository: ruleSets, unitOfWork }),
      saveRuleSet: new SaveRuleSet({ repository: ruleSets, unitOfWork, clock: fx.clock }),
      listRuleSets: new ListRuleSets({ repository: ruleSets, unitOfWork }),
      createRuleSet: new CreateRuleSet({ repository: ruleSets, unitOfWork, clock: fx.clock }),
      renameRuleSet: new RenameRuleSet({ repository: ruleSets, unitOfWork }),
      activateRuleSet: new ActivateRuleSet({ repository: ruleSets, unitOfWork }),
      deleteRuleSet: new DeleteRuleSet({ repository: ruleSets, unitOfWork, clock: fx.clock }),
      getRuleSetShare: new GetRuleSetShare({ repository: ruleSets, owners, unitOfWork, clock: fx.clock }),
      shareRuleSet: new ShareRuleSet({ repository: ruleSets, unitOfWork, clock: fx.clock }),
      unshareRuleSet: new UnshareRuleSet({ repository: ruleSets, unitOfWork }),
      listSharedRuleSets: new ListSharedRuleSets({ repository: ruleSets, owners, unitOfWork }),
      getSharedRuleSet: new GetSharedRuleSet({ repository: ruleSets, owners, unitOfWork }),
      copySharedRuleSet: new CopySharedRuleSet({ repository: ruleSets, owners, unitOfWork, clock: fx.clock }),
      reviewInstruction: new ReviewInstruction({
        ai: {
          review: async (userId, request, options) => {
            reviewAi.calls.push({ userId, request, signal: options.signal });
            return reviewAi.steps.shift() ?? { ok: false, reason: "failed" };
          },
        },
        log,
        elapsedMs: () => 0,
      }),
      getDraftDay: new GetDraftDay({ drafts, unitOfWork, clock: fx.clock }),
      saveDraftDay: new SaveDraftDay({ drafts, rules: noRules, unitOfWork, clock: fx.clock, batchGate: gate }),
      moveDraftEntries: new MoveDraftEntries({ drafts, unitOfWork, clock: fx.clock, batchGate: gate }),
      holdDraftEntries: new HoldDraftEntries({ drafts, unitOfWork, clock: fx.clock, batchGate: gate }),
      confirmNotLogged: new ConfirmNotLogged({ drafts, unitOfWork, clock: fx.clock, batchGate: gate }),
      autoLogResults,
      undoAutoLog: new UndoAutoLog({ runs: autoLogRuns, logged, drafts, examples: editExamples, credentials, gateway: jira, gate, shortDays: tracker, unitOfWork, clock: fx.clock, log, elapsedMs: () => 0 }),
      readAutoLogSchedule,
      setAutoLogSchedule: new SetAutoLogSchedule({ ...autoLogDeps, claims, view: readAutoLogSchedule, log }),
      dismissAutoLogHint: new DismissAutoLogHint(autoLogDeps),
      previewAutoLog: new PreviewAutoLog({ ...autoLogDeps, runs: autoLogRuns, drafts, rules: autoLogRules, logged, myWorklogs: readMyWorklogs, ticketTitles: readTicketTitles, cache: jiraReads }),
      getChat: new GetChat({ chats, unitOfWork, clock: fx.clock, ai, rules: noRules }),
      startNewChat: new StartNewChat({ chats, unitOfWork, clock: fx.clock }),
      sendChatMessage: new SendChatMessage({
        drafts,
        chats,
        rules: noRules,
        examples: editExamples,
        ruleVersions,
        ai,
        worklogs: readMyWorklogs,
        answerQuestion: new AnswerQuestion({ rules: noRules, worklogs: readMyWorklogs, dayOffs, clock: fx.clock }),
        unitOfWork,
        clock: fx.clock,
        log,
        elapsedMs: () => 0,
        batchGate: gate,
      }),
      previewLogBatch: new PreviewLogBatch({ credentials, gateway: jira, myWorklogs: readMyWorklogs, logged, drafts, rules: noRules, unitOfWork, clock: fx.clock, log, elapsedMs: () => 0 }),
      logDraftBatch: new LogDraftBatch({ credentials, gateway: jira, drafts, rules: noRules, gate, writer, unitOfWork, clock: fx.clock }),
      moveLoggedWorklog: new MoveLoggedWorklog({ credentials, gateway: jira, logged, shortDays: tracker, clock: fx.clock, log, elapsedMs: () => 0 }),
      checkRuleTickets,
      readTicketTitles,
      listEditExamples: new ListEditExamples({ examples: editExamples, ruleVersions, unitOfWork }),
      deleteEditExample: new DeleteEditExample({ examples: editExamples, unitOfWork }),
    },
    () => actor,
  );
  table = api.table;
}

beforeEach(() => build());

const call = (method: string, path: string, body?: unknown) =>
  app.request(`${API}${path}`, { method, headers: method === "GET" ? {} : JSON_HEADERS, ...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}) });
const reply = async (res: Response) => [res.status, await res.json()];

describe("088 D-2 route của Worklog Assistant", () => {
  it("route của tool: bốn của 088 D-2 + sáu của 089 D-6 + một của 090 D-6 + ba của 091 D-6 + hai của 092 D-6 + hai của 093 D-6 + sáu của 094 D-6 + năm của 095 D-11 + hai của 096 D-12 + một của 098 D-6 + một của 102 D-2 + hai của 099 D-7 + sáu của 100 D-6 + một của 093b D-8 + ba của 192, 202, 201, metadata đúng; (102) trần byte ở route ghi Jira", () => {
    expect(table).toEqual([
      { method: "GET", path: "/api/worklog-assistant/setup", tool: "worklog-assistant", access: "read" },
      { method: "GET", path: "/api/worklog-assistant/admin/jira", tool: "worklog-assistant", access: "read", adminOnly: true },
      { method: "GET", path: "/api/worklog-assistant/jira-flavor", tool: "worklog-assistant", access: "read" },
      { method: "PUT", path: "/api/worklog-assistant/admin/jira", tool: "worklog-assistant", access: "write", maxBodyBytes: MAX_JIRA_SETTINGS_BODY_BYTES, notUserAction: true },
      { method: "POST", path: "/api/worklog-assistant/admin/jira/check", tool: "worklog-assistant", access: "write", maxBodyBytes: MAX_JIRA_SETTINGS_BODY_BYTES, notUserAction: true },
      { method: "GET", path: "/api/worklog-assistant/connection", tool: "worklog-assistant", access: "read" },
      { method: "PUT", path: "/api/worklog-assistant/connection", tool: "worklog-assistant", access: "self", maxBodyBytes: MAX_JIRA_SETTINGS_BODY_BYTES },
      { method: "DELETE", path: "/api/worklog-assistant/connection", tool: "worklog-assistant", access: "self", maxBodyBytes: MAX_EMPTY_BODY_BYTES },
      { method: "POST", path: "/api/worklog-assistant/connection/check", tool: "worklog-assistant", access: "self", maxBodyBytes: MAX_EMPTY_BODY_BYTES },
      { method: "GET", path: "/api/worklog-assistant/admin/links", tool: "worklog-assistant", access: "read", adminOnly: true },
      { method: "DELETE", path: "/api/worklog-assistant/admin/links/:userId", tool: "worklog-assistant", access: "write", maxBodyBytes: MAX_EMPTY_BODY_BYTES, notUserAction: true },
      { method: "GET", path: "/api/worklog-assistant/worklogs", tool: "worklog-assistant", access: "read" },
      { method: "POST", path: "/api/worklog-assistant/worklogs/move", tool: "worklog-assistant", access: "self", maxBodyBytes: MAX_WORKLOG_MOVE_BODY_BYTES },
      { method: "GET", path: "/api/worklog-assistant/calendar", tool: "worklog-assistant", access: "read" },
      { method: "PUT", path: "/api/worklog-assistant/days-off/:date", tool: "worklog-assistant", access: "self", bodyOptional: true },
      { method: "DELETE", path: "/api/worklog-assistant/days-off/:date", tool: "worklog-assistant", access: "self", bodyOptional: true },
      { method: "GET", path: "/api/worklog-assistant/reminder", tool: "worklog-assistant", access: "read" },
      { method: "PUT", path: "/api/worklog-assistant/reminder/times", tool: "worklog-assistant", access: "self" },
      { method: "GET", path: "/api/worklog-assistant/rules", tool: "worklog-assistant", access: "read" },
      { method: "PUT", path: "/api/worklog-assistant/rules", tool: "worklog-assistant", access: "self", maxBodyBytes: MAX_RULES_BODY_BYTES },
      { method: "POST", path: "/api/worklog-assistant/rules/instruction-review", tool: "worklog-assistant", access: "self", maxBodyBytes: MAX_RULES_BODY_BYTES },
      { method: "GET", path: "/api/worklog-assistant/rule-sets", tool: "worklog-assistant", access: "read" },
      { method: "GET", path: "/api/worklog-assistant/rule-sets/:id", tool: "worklog-assistant", access: "read" },
      { method: "POST", path: "/api/worklog-assistant/rule-sets", tool: "worklog-assistant", access: "self", maxBodyBytes: MAX_RULE_SET_OP_BODY_BYTES },
      { method: "PATCH", path: "/api/worklog-assistant/rule-sets/:id", tool: "worklog-assistant", access: "self", maxBodyBytes: MAX_RULE_SET_OP_BODY_BYTES },
      { method: "DELETE", path: "/api/worklog-assistant/rule-sets/:id", tool: "worklog-assistant", access: "self", bodyOptional: true },
      { method: "PUT", path: "/api/worklog-assistant/active-rule-set", tool: "worklog-assistant", access: "self", maxBodyBytes: MAX_RULE_SET_OP_BODY_BYTES },
      { method: "GET", path: "/api/worklog-assistant/rule-sets/:id/share", tool: "worklog-assistant", access: "read" },
      { method: "PUT", path: "/api/worklog-assistant/rule-sets/:id/share", tool: "worklog-assistant", access: "self", maxBodyBytes: MAX_RULE_SET_OP_BODY_BYTES },
      { method: "DELETE", path: "/api/worklog-assistant/rule-sets/:id/share", tool: "worklog-assistant", access: "self", bodyOptional: true },
      { method: "GET", path: "/api/worklog-assistant/rule-sets/:id/ticket-check", tool: "worklog-assistant", access: "read" },
      { method: "GET", path: "/api/worklog-assistant/shared-rule-sets", tool: "worklog-assistant", access: "read" },
      { method: "GET", path: "/api/worklog-assistant/shared-rule-sets/:id", tool: "worklog-assistant", access: "read" },
      { method: "POST", path: "/api/worklog-assistant/shared-rule-sets/:id/copy", tool: "worklog-assistant", access: "self", maxBodyBytes: MAX_RULE_SET_OP_BODY_BYTES },
      { method: "GET", path: "/api/worklog-assistant/edit-examples", tool: "worklog-assistant", access: "read" },
      { method: "DELETE", path: "/api/worklog-assistant/edit-examples/:id", tool: "worklog-assistant", access: "self", bodyOptional: true },
      { method: "GET", path: "/api/worklog-assistant/chat", tool: "worklog-assistant", access: "read" },
      { method: "POST", path: "/api/worklog-assistant/chat/messages", tool: "worklog-assistant", access: "self", maxBodyBytes: MAX_CHAT_MESSAGE_BODY_BYTES },
      { method: "POST", path: "/api/worklog-assistant/chat/new", tool: "worklog-assistant", access: "self", maxBodyBytes: MAX_EMPTY_BODY_BYTES },
      { method: "GET", path: "/api/worklog-assistant/drafts", tool: "worklog-assistant", access: "read" },
      { method: "GET", path: "/api/worklog-assistant/drafts/pending", tool: "worklog-assistant", access: "read" },
      { method: "PUT", path: "/api/worklog-assistant/drafts/:date", tool: "worklog-assistant", access: "self", maxBodyBytes: MAX_DRAFT_DAY_BODY_BYTES },
      { method: "POST", path: "/api/worklog-assistant/drafts/move", tool: "worklog-assistant", access: "self", maxBodyBytes: MAX_DRAFT_MOVE_BODY_BYTES },
      { method: "POST", path: "/api/worklog-assistant/drafts/hold", tool: "worklog-assistant", access: "self", maxBodyBytes: MAX_DRAFT_HOLD_BODY_BYTES },
      { method: "POST", path: "/api/worklog-assistant/drafts/confirm-not-logged", tool: "worklog-assistant", access: "self", maxBodyBytes: MAX_DRAFT_HOLD_BODY_BYTES },
      { method: "GET", path: "/api/worklog-assistant/auto-log/result", tool: "worklog-assistant", access: "read" },
      { method: "POST", path: "/api/worklog-assistant/auto-log/results/dismiss", tool: "worklog-assistant", access: "self", maxBodyBytes: MAX_AUTO_LOG_SCHEDULE_BODY_BYTES },
      { method: "POST", path: "/api/worklog-assistant/auto-log/results/undo", tool: "worklog-assistant", access: "self", maxBodyBytes: MAX_EMPTY_BODY_BYTES },
      { method: "GET", path: "/api/worklog-assistant/auto-log/schedule", tool: "worklog-assistant", access: "read" },
      { method: "PUT", path: "/api/worklog-assistant/auto-log/schedule", tool: "worklog-assistant", access: "self", maxBodyBytes: MAX_AUTO_LOG_SCHEDULE_BODY_BYTES },
      { method: "POST", path: "/api/worklog-assistant/auto-log/hint/dismiss", tool: "worklog-assistant", access: "self", maxBodyBytes: MAX_EMPTY_BODY_BYTES },
      { method: "GET", path: "/api/worklog-assistant/auto-log/preview", tool: "worklog-assistant", access: "read" },
      { method: "GET", path: "/api/worklog-assistant/ticket-titles", tool: "worklog-assistant", access: "read" },
      { method: "GET", path: "/api/worklog-assistant/log-batch/preview", tool: "worklog-assistant", access: "read" },
      { method: "POST", path: "/api/worklog-assistant/log-batch", tool: "worklog-assistant", access: "self", maxBodyBytes: MAX_LOG_BATCH_BODY_BYTES },
    ]);
  });

  it("AC-1/AC-2 setup chỉ trả configured, không địa chỉ", async () => {
    expect(await reply(await call("GET", "/setup"))).toEqual([200, { jira: { configured: false } }]);
    await call("PUT", "/admin/jira", { baseUrl: `https://${HOST}/jira` });
    const res = await call("GET", "/setup");
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ jira: { configured: true } });
    expect(text).not.toContain(HOST);
  });

  it("AC-8 PUT chuẩn hoá, ghi đè; GET admin trả địa chỉ đang lưu; log URL_SET by=<actor>", async () => {
    expect(await reply(await call("GET", "/admin/jira"))).toEqual([200, { baseUrl: null, insecure: false }]);
    expect(await reply(await call("PUT", "/admin/jira", { baseUrl: `  https://${HOST}/jira/  ` }))).toEqual([200, { baseUrl: `https://${HOST}/jira`, insecure: false }]);
    expect(await reply(await call("GET", "/admin/jira"))).toEqual([200, { baseUrl: `https://${HOST}/jira`, insecure: false }]);
    expect(await reply(await call("PUT", "/admin/jira", { baseUrl: "https://jira-b.example.test/jira" }))).toEqual([200, { baseUrl: "https://jira-b.example.test/jira", insecure: false }]);
    expect(await reply(await call("GET", "/admin/jira"))).toEqual([200, { baseUrl: "https://jira-b.example.test/jira", insecure: false }]);
    expect(lines).toEqual(["[jira] URL_SET by=42 scheme=https", "[jira] URL_SET by=42 scheme=https"]);
    expect(jira.stats().calls).toBe(0);
  });

  it("AC-9 địa chỉ sai → 400 invalid_jira_url + reason, địa chỉ cũ giữ", async () => {
    await call("PUT", "/admin/jira", { baseUrl: `https://${HOST}` });
    for (const [value, reason] of [
      ["", "empty"],
      [HOST, "not_absolute"],
      [`ftp://${HOST}`, "bad_scheme"],
      [`https://u:p@${HOST}`, "has_credentials"],
      [`https://${HOST}/?a=1`, "has_query"],
      [`https://${HOST}/#x`, "has_fragment"],
      [`https://${HOST}/rest/api/2`, "has_rest_path"],
      [`https://${HOST}/${"a".repeat(2100)}`, "too_long"],
    ]) {
      expect(await reply(await call("PUT", "/admin/jira", { baseUrl: value }))).toEqual([400, { error: "invalid_jira_url", reason }]);
    }
    expect(await reply(await call("GET", "/admin/jira"))).toEqual([200, { baseUrl: `https://${HOST}`, insecure: false }]);
  });

  it("AC-10 http → insecure; lưu lại https → hết insecure", async () => {
    expect(await reply(await call("PUT", "/admin/jira", { baseUrl: `http://${HOST}` }))).toEqual([200, { baseUrl: `http://${HOST}`, insecure: true }]);
    expect(await reply(await call("GET", "/admin/jira"))).toEqual([200, { baseUrl: `http://${HOST}`, insecure: true }]);
    expect(lines).toEqual(["[jira] URL_SET by=42 scheme=http"]);
    expect(await reply(await call("PUT", "/admin/jira", { baseUrl: `https://${HOST}` }))).toEqual([200, { baseUrl: `https://${HOST}`, insecure: false }]);
  });

  it("body sai dạng → 400 invalid_input (PUT và check)", async () => {
    for (const body of ["{oops", "[]", "null", { baseUrl: 1 }, {}, { baseUrl: `https://${HOST}`, extra: 1 }]) {
      expect(await reply(await call("PUT", "/admin/jira", body))).toEqual([400, { error: "invalid_input" }]);
    }
    for (const body of ["{oops", "[]", "null", { baseUrl: 1 }, { baseUrl: `https://${HOST}`, extra: 1 }]) {
      expect(await reply(await call("POST", "/admin/jira/check", body))).toEqual([400, { error: "invalid_input" }]);
    }
    expect(settings.writes).toBe(0);
    expect(jira.stats().calls).toBe(0);
    expect(lines).toEqual([]);
  });

  it("AC-11 kiểm địa chỉ trong body: 200 { result }, cổng nhận địa chỉ đã chuẩn hoá, không lưu", async () => {
    await call("PUT", "/admin/jira", { baseUrl: `https://${HOST}` });
    const writes = settings.writes;
    lines.length = 0;
    const res = await call("POST", "/admin/jira/check", { baseUrl: "https://jira-b.example.test/jira/" });
    const text = await res.text();
    expect([res.status, JSON.parse(text)]).toEqual([200, { result: { kind: "ok", version: "9.12.0", pat: "supported" } }]);
    expect(text).not.toMatch(/example\.test/);
    expect(jira.lastBaseUrl()).toBe("https://jira-b.example.test/jira");
    expect(jira.stats().calls).toBe(1);
    expect(settings.writes).toBe(writes);
    expect(await reply(await call("GET", "/admin/jira"))).toEqual([200, { baseUrl: `https://${HOST}`, insecure: false }]);
    expect(lines).toEqual(["[jira] SERVER_CHECK result=ok pat=supported"]);
  });

  it("AC-12/AC-13 kết quả theo kịch bản cổng, luôn 200", async () => {
    for (const [script, result] of [
      [{ serverInfo: { version: "8.13.5", versionNumbers: [8, 13, 5] } }, { kind: "ok", version: "8.13.5", pat: "unsupported" }],
      [{ serverInfo: { version: "1001.0.0", deploymentType: "Cloud" } }, { kind: "ok", version: "1001.0.0", pat: "cloud" }],
      [{ status: 403 }, { kind: "auth_required" }],
      [{ redirect: 302 }, { kind: "redirect" }],
      [{ status: 404 }, { kind: "http", status: 404 }],
      [{ notJira: true }, { kind: "not_jira" }],
      [{ unreachable: "timeout" }, { kind: "unreachable", reason: "timeout" }],
    ] as const) {
      jira.setScript(script);
      expect(await reply(await call("POST", "/admin/jira/check", { baseUrl: `https://${HOST}` }))).toEqual([200, { result }]);
    }
  });

  it("AC-14 {} khi chưa lưu → 409 jira_url_not_set; địa chỉ sai → 400 invalid_jira_url; không gọi cổng. {} khi đã lưu → dùng địa chỉ đã lưu", async () => {
    expect(await reply(await call("POST", "/admin/jira/check", {}))).toEqual([409, { error: "jira_url_not_set" }]);
    expect(await reply(await call("POST", "/admin/jira/check", { baseUrl: HOST }))).toEqual([400, { error: "invalid_jira_url", reason: "not_absolute" }]);
    expect(await reply(await call("POST", "/admin/jira/check", { baseUrl: "  " }))).toEqual([400, { error: "invalid_jira_url", reason: "empty" }]);
    expect(jira.stats().calls).toBe(0);
    await call("PUT", "/admin/jira", { baseUrl: `https://${HOST}/jira` });
    expect((await call("POST", "/admin/jira/check", {})).status).toBe(200);
    expect(jira.lastBaseUrl()).toBe(`https://${HOST}/jira`);
  });

  it("AC-16 log không chứa host, đường dẫn, phiên bản", async () => {
    await call("PUT", "/admin/jira", { baseUrl: `https://${HOST}/jira` });
    await call("POST", "/admin/jira/check", {});
    jira.setScript({ status: 500 });
    await call("POST", "/admin/jira/check", {});
    jira.setScript({ unreachable: "dns" });
    await call("POST", "/admin/jira/check", { baseUrl: `http://${HOST}` });
    expect(lines).toEqual([
      "[jira] URL_SET by=42 scheme=https",
      "[jira] SERVER_CHECK result=ok pat=supported",
      "[jira] SERVER_CHECK result=http status=500",
      "[jira] SERVER_CHECK result=unreachable reason=dns",
    ]);
    expect(lines.join("\n")).not.toMatch(/example|\/jira\b|9\.12/);
  });
});

const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const T_AN = "e2e-pat-an-0123456789abcdefQRST";
const J_MAI = { key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const J_AN = { key: "JIRAUSER10102", name: "an.jira-zq", displayName: "An Tran (Jira)" };
const URL_A = `https://${HOST}/jira`;
/** Chuỗi không bao giờ được tới trình duyệt (089 D-6). */
const FORBIDDEN = [T_MAI, T_AN, "0123456789abcdef", J_MAI.key, J_MAI.name, J_AN.key, J_AN.name, HOST];

const as = (userId: number) => {
  actor = userId;
};
const send = async (method: string, path: string, body?: unknown) => {
  const res = await call(method, path, body);
  const text = await res.text();
  for (const s of FORBIDDEN) expect(text, `${method} ${path} chứa ${s}`).not.toContain(s);
  expect(res.headers.get("cache-control"), `${method} ${path} no-store`).toBe("no-store");
  return [res.status, JSON.parse(text)] as const;
};
function seed() {
  fx.setJiraUrl(URL_A);
  jira.setMyself(T_MAI, { user: J_MAI });
  jira.setMyself(T_AN, { user: J_AN });
}

describe("089 D-6 kết nối Jira của chính người gọi", () => {
  it("GET /connection: chưa đặt địa chỉ → 409; chưa kết nối → { state: not_connected, link: null }", async () => {
    expect(await send("GET", "/connection")).toEqual([409, { error: "jira_url_not_set" }]);
    seed();
    expect(await send("GET", "/connection")).toEqual([200, { state: "not_connected", link: null }]);
    expect(jira.stats().myselfCalls).toBe(0);
  });

  it("PUT /connection: 200 view chỉ có displayName/linkedAt; lưu cho đúng currentUserId; GET trả cùng view", async () => {
    seed();
    as(7);
    fx.clock.set("2026-12-11T01:00:00.000Z");
    const view = { state: "connected", masked: "…WXYZ", updatedAt: "2026-12-11T01:00:00.000Z", link: { displayName: J_MAI.displayName, linkedAt: "2026-12-11T01:00:00.000Z" } };
    expect(await send("PUT", "/connection", { token: T_MAI })).toEqual([200, view]);
    expect(await send("GET", "/connection")).toEqual([200, view]);
    expect(fx.repository.linkOf(7)).not.toBeNull();
    as(8);
    expect(await send("GET", "/connection")).toEqual([200, { state: "not_connected", link: null }]);
    expect(lines).toEqual(["[jira] PAT_SAVED by=7 link=created"]);
  });

  it("PUT /connection: thân sai hay có trường thừa (userId, jiraKey, baseUrl) → 400 invalid_input, không gọi Jira", async () => {
    seed();
    for (const body of ["{oops", "[]", "null", {}, { token: 1 }, { token: T_MAI, userId: 8 }, { token: T_MAI, jiraKey: "x" }, { token: T_MAI, baseUrl: URL_A }]) {
      expect(await send("PUT", "/connection", body), JSON.stringify(body)).toEqual([400, { error: "invalid_input" }]);
    }
    expect(jira.stats().myselfCalls).toBe(0);
    expect(lines).toEqual([]);
  });

  it("PUT /connection: mã lỗi và status theo D-6", async () => {
    expect(await send("PUT", "/connection", { token: T_MAI })).toEqual([409, { error: "jira_url_not_set" }]);
    seed();
    expect(await send("PUT", "/connection", { token: "has space here" })).toEqual([400, { error: "invalid_token" }]);
    expect(jira.stats().myselfCalls).toBe(0);
    jira.setMyself(T_MAI, { status: 401 });
    expect(await send("PUT", "/connection", { token: T_MAI })).toEqual([422, { error: "jira_check_failed", check: { kind: "unauthorized" } }]);
    jira.setMyself(T_MAI, { redirect: 302 });
    expect(await send("PUT", "/connection", { token: T_MAI })).toEqual([422, { error: "jira_check_failed", check: { kind: "redirect" } }]);
    jira.setMyself(T_MAI, { status: 502 });
    expect(await send("PUT", "/connection", { token: T_MAI })).toEqual([422, { error: "jira_check_failed", check: { kind: "http", status: 502 } }]);
    jira.setMyself(T_MAI, { unreachable: "dns" });
    expect(await send("PUT", "/connection", { token: T_MAI })).toEqual([422, { error: "jira_check_failed", check: { kind: "unreachable", reason: "dns" } }]);
    jira.setMyself(T_MAI, { user: J_MAI });
    as(7);
    expect((await send("PUT", "/connection", { token: T_MAI }))[0]).toBe(200);
    expect(await send("PUT", "/connection", { token: T_AN })).toEqual([409, { error: "identity_mismatch" }]);
    as(8);
    expect(await send("PUT", "/connection", { token: T_MAI })).toEqual([409, { error: "identity_linked_elsewhere" }]);
  });

  it("PUT /connection: không niêm phong được → 500 secret_store_unavailable", async () => {
    build({
      seal: () => {
        throw new Error("EACCES");
      },
      open: () => ({ ok: false, reason: "master_key_missing" }),
    });
    seed();
    expect(await send("PUT", "/connection", { token: T_MAI })).toEqual([500, { error: "secret_store_unavailable" }]);
  });

  it("DELETE /connection: thân {} → 200 view giữ liên kết; idempotent; thân khác → 400", async () => {
    seed();
    as(7);
    fx.clock.set("2026-12-11T01:00:00.000Z");
    await send("PUT", "/connection", { token: T_MAI });
    const view = { state: "not_connected", link: { displayName: J_MAI.displayName, linkedAt: "2026-12-11T01:00:00.000Z" } };
    expect(await send("DELETE", "/connection", {})).toEqual([200, view]);
    expect(await send("DELETE", "/connection", {})).toEqual([200, view]);
    expect(await send("DELETE", "/connection", { userId: 8 })).toEqual([400, { error: "invalid_input" }]);
    expect(await send("DELETE", "/connection", "{oops")).toEqual([400, { error: "invalid_input" }]);
  });

  it("POST /connection/check: 409 khi chưa đặt / chưa kết nối / cần nhập lại; 200 { result, connection }", async () => {
    expect(await send("POST", "/connection/check", {})).toEqual([409, { error: "jira_url_not_set" }]);
    seed();
    as(7);
    expect(await send("POST", "/connection/check", {})).toEqual([409, { error: "not_connected" }]);
    expect(await send("POST", "/connection/check", { userId: 8 })).toEqual([400, { error: "invalid_input" }]);
    await send("PUT", "/connection", { token: T_MAI });
    const [status, body] = await send("POST", "/connection/check", {});
    expect(status).toBe(200);
    expect(body).toMatchObject({ result: { kind: "ok" }, connection: { state: "connected", masked: "…WXYZ" } });
    expect(Object.keys(body).sort()).toEqual(["connection", "result"]);
    jira.setMyself(T_MAI, { status: 401 });
    expect(await send("POST", "/connection/check", {})).toMatchObject([200, { result: { kind: "unauthorized" }, connection: { state: "needs_reentry", reason: "jira_rejected" } }]);
    expect(await send("POST", "/connection/check", {})).toEqual([409, { error: "needs_reentry" }]);
    expect(jira.stats().myselfCalls).toBe(3);
  });
});

describe("089 D-6 liên kết của thành viên (admin)", () => {
  it("GET /admin/links: { links } không key/name/dạng che; DELETE gỡ liên kết + PAT, log by=<admin>", async () => {
    seed();
    expect(await send("GET", "/admin/links")).toEqual([200, { links: [] }]);
    as(7);
    fx.clock.set("2026-12-11T01:00:00.000Z");
    await send("PUT", "/connection", { token: T_MAI });
    as(99);
    fx.clock.set("2026-12-11T02:00:00.000Z");
    await send("PUT", "/connection", { token: T_AN });
    as(1);
    const [status, body] = await send("GET", "/admin/links");
    expect(status).toBe(200);
    expect(body).toEqual({
      links: [
        { userId: 7, username: "user7", displayName: J_MAI.displayName, linkedAt: "2026-12-11T01:00:00.000Z", token: "connected" },
        { userId: 99, username: "#99", displayName: J_AN.displayName, linkedAt: "2026-12-11T02:00:00.000Z", token: "connected" },
      ],
    });
    expect(JSON.stringify(body)).not.toContain("…");
    lines.length = 0;
    expect(await send("DELETE", "/admin/links/7", {})).toEqual([200, { links: [expect.objectContaining({ userId: 99 })] }]);
    expect(fx.repository.patOf(7)).toBeNull();
    expect(lines).toEqual(["[jira] LINK_REMOVED user=7 by=1 pat=deleted"]);
    expect(await send("DELETE", "/admin/links/7", {})).toEqual([404, { error: "link_not_found" }]);
  });

  it("DELETE /admin/links/:userId: id sai hay thân khác {} → 400 invalid_input", async () => {
    seed();
    for (const id of ["0", "-1", "abc", "1.5", "007", "99999999999999999999"]) {
      expect(await send("DELETE", `/admin/links/${id}`, {}), id).toEqual([400, { error: "invalid_input" }]);
    }
    expect(await send("DELETE", "/admin/links/7", { userId: 8 })).toEqual([400, { error: "invalid_input" }]);
  });
});

describe("090 D-6 GET /worklogs: worklog của chính người gọi theo ngày VN", () => {
  const MAI_AUTHOR = { key: J_MAI.key, name: J_MAI.name };
  const AN_AUTHOR = { key: J_AN.key, name: J_AN.name };
  /** Chuỗi không bao giờ được tới trình duyệt từ /worklogs (địa chỉ Jira chỉ được có trong issueUrl). */
  const SECRET = [T_MAI, T_AN, "0123456789abcdef", J_MAI.key, J_MAI.name, J_MAI.displayName, J_AN.key, J_AN.name, "\"author"];
  const get = async (query = "") => {
    const res = await call("GET", `/worklogs${query}`);
    const text = await res.text();
    for (const s of SECRET) expect(text, `/worklogs${query} chứa ${s}`).not.toContain(s);
    expect(res.headers.get("cache-control"), "no-store").toBe("no-store");
    return [res.status, JSON.parse(text)] as const;
  };
  const connectMai = async () => {
    seed();
    as(7);
    expect((await send("PUT", "/connection", { token: T_MAI }))[0]).toBe(200);
    fx.clock.set("2026-12-11T03:00:00Z");
    lines.length = 0;
  };
  const DATA = [
    {
      key: "ABC-1",
      summary: "Sửa lỗi đăng nhập",
      worklogs: [
        { id: "10001", author: MAI_AUTHOR, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 7200 },
        { id: "10003", author: AN_AUTHOR, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 10800 },
      ],
    },
    { key: "OPS-7", worklogs: [{ id: "10004", author: MAI_AUTHOR, started: "2026-12-11T15:00:00.000+0700", timeSpentSeconds: 1800 }] },
  ];

  it("không date → hôm nay theo giờ VN của server: 200 DTO đúng khoá, chỉ worklog của mình, issueUrl; một dòng WORKLOG_READ", async () => {
    await connectMai();
    jira.setWorklogs(T_MAI, { issues: DATA });
    const [status, body] = await get();
    expect(status).toBe(200);
    expect(body).toEqual({
      date: "2026-12-11",
      today: "2026-12-11",
      readAt: "2026-12-11T03:00:00.000Z",
      readTime: "10:00",
      totalSeconds: 9000,
      worklogs: [
        { id: "10001", issueKey: "ABC-1", issueSummary: "Sửa lỗi đăng nhập", issueUrl: `${URL_A}/browse/ABC-1`, startTime: "09:00", startedAt: "2026-12-11T02:00:00.000Z", timeSpentSeconds: 7200 },
        { id: "10004", issueKey: "OPS-7", issueSummary: null, issueUrl: `${URL_A}/browse/OPS-7`, startTime: "15:00", startedAt: "2026-12-11T08:00:00.000Z", timeSpentSeconds: 1800 },
      ],
    });
    expect(Object.keys(body.worklogs[0]).sort()).toEqual(["id", "issueKey", "issueSummary", "issueUrl", "startTime", "startedAt", "timeSpentSeconds"]);
    expect(jira.lastWorklogWindow()).toEqual({ baseUrl: URL_A, token: T_MAI, window: { from: "2026-12-10", to: "2026-12-12" } });
    expect(jira.stats()).toMatchObject({ worklogReads: 1, myselfCalls: 1 });
    expect(lines).toEqual(["[jira] WORKLOG_READ by=7 days=1 result=ok requests=3 ms=0 issues=2 worklogs=3 mine=2"]);
  });

  it("?date= hợp lệ → ngày đó; người khác (chưa kết nối) không thấy gì của Mai", async () => {
    await connectMai();
    jira.setWorklogs(T_MAI, { issues: DATA });
    expect(await get("?date=2026-12-10")).toMatchObject([200, { date: "2026-12-10", today: "2026-12-11", totalSeconds: 0, worklogs: [] }]);
    as(8);
    expect(await get()).toEqual([409, { error: "not_connected" }]);
  });

  it.each(["?date=2026-12-12", "?date=2026-02-30", "?date=hom-nay", "?date=1999-12-31", "?date=", "?date"])("%s → 400 invalid_date + today, không gọi Jira", async (q) => {
    await connectMai();
    expect(await get(q)).toEqual([400, { error: "invalid_date", today: "2026-12-11" }]);
    expect(jira.stats().worklogReads).toBe(0);
    expect(lines).toEqual([]);
  });

  it.each(["?date=2026-12-10&userId=8", "?userId=8", "?date=2026-12-10&date=2026-12-09", "?from=2026-12-10", "?date=2026-12-10&jiraKey=x"])("%s → 400 invalid_input, không gọi Jira", async (q) => {
    await connectMai();
    expect(await get(q)).toEqual([400, { error: "invalid_input" }]);
    expect(jira.stats().worklogReads).toBe(0);
  });

  it("409 jira_url_not_set / not_connected / needs_reentry, không gọi Jira", async () => {
    expect(await get()).toEqual([409, { error: "jira_url_not_set" }]);
    seed();
    as(7);
    expect(await get()).toEqual([409, { error: "not_connected" }]);
    await send("PUT", "/connection", { token: T_MAI });
    fx.masterKeys.lose();
    expect(await get()).toEqual([409, { error: "needs_reentry" }]);
    expect(jira.stats().worklogReads).toBe(0);
  });

  it("401 → 422 unauthorized, kết nối jira_rejected; lần sau 409 needs_reentry không đọc", async () => {
    await connectMai();
    jira.setWorklogs(T_MAI, { status: 401 });
    expect(await get()).toEqual([422, { error: "jira_read_failed", read: { kind: "unauthorized" } }]);
    expect(await send("GET", "/connection")).toMatchObject([200, { state: "needs_reentry", reason: "jira_rejected" }]);
    expect(await get()).toEqual([409, { error: "needs_reentry" }]);
    expect(jira.stats().worklogReads).toBe(1);
  });

  it.each([
    [{ status: 403 }, { kind: "forbidden" }],
    [{ status: 500 }, { kind: "http", status: 500 }],
    [{ redirect: 301 }, { kind: "redirect" }],
    [{ notJira: true as const }, { kind: "not_jira" }],
    [{ unreachable: "tls" as const }, { kind: "unreachable", reason: "tls" }],
    [{ limit: "too_large" as const }, { kind: "too_large" }],
    [{ limit: "too_many_issues" as const }, { kind: "too_many_issues" }],
    [{ limit: "too_many_worklogs" as const }, { kind: "too_many_worklogs" }],
    [{ limit: "incomplete" as const }, { kind: "incomplete" }],
  ])("%j → 422 jira_read_failed %j, không tổng, kết nối giữ", async (script, read) => {
    await connectMai();
    jira.setWorklogs(T_MAI, script);
    const [status, body] = await get();
    expect([status, body]).toEqual([422, { error: "jira_read_failed", read }]);
    expect(JSON.stringify(body)).not.toMatch(/totalSeconds|requests|jira\.example/);
    expect(await send("GET", "/connection")).toMatchObject([200, { state: "connected" }]);
  });
});

describe("091 D-6 GET /calendar, PUT/DELETE /days-off/:date: lịch và ngày nghỉ của chính người gọi", () => {
  const MAI_AUTHOR = { key: J_MAI.key, name: J_MAI.name };
  const AN_AUTHOR = { key: J_AN.key, name: J_AN.name };
  /** Response lịch không bao giờ có token, định danh Jira, địa chỉ Jira, khoá ticket hay summary (AC-14). */
  const SECRET = [T_MAI, T_AN, "0123456789abcdef", "JIRAUSER101", J_MAI.name, J_MAI.displayName, J_AN.name, HOST, "CAL-1", "OPS-7", "Lịch họp", '"author'];
  const req = async (method: string, path: string, init: { body?: string; json?: boolean } = {}) => {
    const headers: Record<string, string> = init.json === false || method === "GET" ? {} : JSON_HEADERS;
    const res = await app.request(`${API}${path}`, { method, headers, ...(init.body !== undefined ? { body: init.body } : {}) });
    const text = await res.text();
    for (const x of SECRET) expect(text, `${method} ${path} chứa ${x}`).not.toContain(x);
    expect(res.headers.get("cache-control"), "no-store").toBe("no-store");
    return [res.status, JSON.parse(text)] as const;
  };
  const cal = (query = "") => req("GET", `/calendar${query}`);
  const connectMai = async () => {
    seed();
    as(7);
    expect((await send("PUT", "/connection", { token: T_MAI }))[0]).toBe(200);
    fx.clock.set("2026-12-11T03:00:00Z");
    lines.length = 0;
  };
  const DATA = [
    {
      key: "CAL-1",
      summary: "Lịch họp tuần với khách",
      worklogs: [
        { id: "50002", author: MAI_AUTHOR, started: "2026-12-01T09:00:00.000+0700", timeSpentSeconds: 25200 },
        { id: "50011", author: MAI_AUTHOR, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 10800 },
      ],
    },
    { key: "OPS-7", worklogs: [{ id: "50007", author: AN_AUTHOR, started: "2026-12-07T08:00:00.000+0700", timeSpentSeconds: 28800 }] },
  ];

  it("GET không query → 200 tháng của hôm nay, khoá DTO đúng, một lần đọc Jira, một dòng WORKLOG_READ", async () => {
    await connectMai();
    jira.setWorklogs(T_MAI, { issues: DATA });
    const [status, body] = await cal();
    expect(status).toBe(200);
    expect(Object.keys(body).sort()).toEqual(["days", "from", "maxDate", "read", "to", "today", "totalSeconds", "view", "weeks"]);
    expect(body).toMatchObject({ view: "month", from: "2026-12-01", to: "2026-12-31", today: "2026-12-11", maxDate: "2027-12-12", read: { readAt: "2026-12-11T03:00:00.000Z", readTime: "10:00" }, totalSeconds: 36000 });
    expect(body.days[0]).toEqual({ date: "2026-12-01", weekday: 2, totalSeconds: 25200, dayOff: false, baseStatus: "ok", status: "ok" });
    expect(jira.lastWorklogWindow()?.window).toEqual({ from: "2026-11-30", to: "2026-12-12" });
    expect(jira.stats().worklogReads).toBe(1);
    expect(lines).toEqual(["[jira] WORKLOG_READ by=7 days=11 result=ok requests=2 ms=0 issues=1 worklogs=2 mine=2"]);
  });

  it("?month= và ?week= → kỳ tương ứng; kỳ toàn tương lai 200 read null, không gọi Jira", async () => {
    await connectMai();
    jira.setWorklogs(T_MAI, { issues: DATA });
    expect(await cal("?week=2026-12-31")).toMatchObject([200, { view: "week", from: "2026-12-28", to: "2027-01-03", read: null, totalSeconds: null }]);
    expect(await cal("?month=2027-01")).toMatchObject([200, { view: "month", from: "2027-01-01", read: null, totalSeconds: null }]);
    expect(jira.stats().worklogReads).toBe(0);
    expect(await cal("?week=2026-12-09")).toMatchObject([200, { view: "week", from: "2026-12-07", to: "2026-12-13", totalSeconds: 10800 }]);
    expect(await cal("?month=2026-11")).toMatchObject([200, { view: "month", from: "2026-11-01", to: "2026-11-30", totalSeconds: 0 }]);
    expect(jira.stats().worklogReads).toBe(2);
  });

  it.each(["?month=2026-12&week=2026-12-07", "?month=2026-12&month=2026-11", "?userId=1", "?month=2026-12&userId=1", "?date=2026-12-11", "?week=2026-12-07&week=2026-12-14"])(
    "%s → 400 invalid_input, không gọi Jira",
    async (q) => {
      await connectMai();
      expect(await cal(q)).toEqual([400, { error: "invalid_input" }]);
      expect(jira.stats().worklogReads).toBe(0);
    },
  );

  it.each(["?month=2026-13", "?month=1999-12", "?month=2028-01", "?month=", "?month", "?week=2026-02-30", "?week=2000-01-01", "?week="])(
    "%s → 400 invalid_period + today, maxDate; không gọi Jira, kể cả khi chưa kết nối",
    async (q) => {
      fx.clock.set("2026-12-11T03:00:00Z");
      expect(await cal(q)).toEqual([400, { error: "invalid_period", today: "2026-12-11", maxDate: "2027-12-12" }]);
      await connectMai();
      expect(await cal(q)).toEqual([400, { error: "invalid_period", today: "2026-12-11", maxDate: "2027-12-12" }]);
      expect(jira.stats().worklogReads).toBe(0);
    },
  );

  it("409 jira_url_not_set / not_connected / needs_reentry, cả với kỳ toàn tương lai; không gọi Jira", async () => {
    fx.clock.set("2026-12-11T03:00:00Z");
    for (const q of ["", "?month=2027-01"]) expect(await cal(q)).toEqual([409, { error: "jira_url_not_set" }]);
    seed();
    as(7);
    for (const q of ["", "?month=2027-01"]) expect(await cal(q)).toEqual([409, { error: "not_connected" }]);
    await send("PUT", "/connection", { token: T_MAI });
    fx.masterKeys.lose();
    for (const q of ["", "?month=2027-01"]) expect(await cal(q)).toEqual([409, { error: "needs_reentry" }]);
    expect(jira.stats().worklogReads).toBe(0);
  });

  it.each([
    [{ limit: "too_many_issues" as const }, { kind: "too_many_issues" }],
    [{ status: 429 }, { kind: "http", status: 429 }],
    [{ unreachable: "timeout" as const }, { kind: "unreachable", reason: "timeout" }],
    [{ status: 401 }, { kind: "unauthorized" }],
  ])("%j → 422 jira_read_failed %j + today, maxDate; không tổng", async (script, read) => {
    await connectMai();
    jira.setWorklogs(T_MAI, script);
    const [status, body] = await cal("?month=2026-12");
    expect([status, body]).toEqual([422, { error: "jira_read_failed", read, today: "2026-12-11", maxDate: "2027-12-12" }]);
  });

  it("PUT/DELETE không thân (không Content-Type) hoặc {} → 200; idempotent; GET thấy ngày nghỉ; không gọi Jira, không log", async () => {
    await connectMai();
    jira.setWorklogs(T_MAI, { issues: DATA });
    expect(await req("PUT", "/days-off/2026-12-03", { json: false })).toEqual([200, { date: "2026-12-03", dayOff: true }]);
    expect(await req("PUT", "/days-off/2026-12-03", { body: "{}" })).toEqual([200, { date: "2026-12-03", dayOff: true }]);
    expect(await req("PUT", "/days-off/2026-12-24", { body: "" })).toEqual([200, { date: "2026-12-24", dayOff: true }]);
    expect(await req("DELETE", "/days-off/2026-12-09", { json: false })).toEqual([200, { date: "2026-12-09", dayOff: false }]);
    expect(await req("DELETE", "/days-off/2026-12-24", { body: "{}" })).toEqual([200, { date: "2026-12-24", dayOff: false }]);
    expect(jira.stats().worklogReads).toBe(0);
    expect(lines).toEqual([]);
    const [, body] = await cal();
    expect(body.days.filter((d: { dayOff: boolean }) => d.dayOff)).toEqual([{ date: "2026-12-03", weekday: 4, totalSeconds: 0, dayOff: true, baseStatus: "short", status: "day_off" }]);
  });

  it("ngày nghỉ không cần kết nối Jira và là của từng người", async () => {
    as(8);
    expect(await req("PUT", "/days-off/2026-12-03", { json: false })).toEqual([200, { date: "2026-12-03", dayOff: true }]);
    await connectMai();
    jira.setWorklogs(T_MAI, { issues: [] });
    const [, body] = await cal();
    expect(body.days.some((d: { dayOff: boolean }) => d.dayOff)).toBe(false);
  });

  it("T7/CN → 400 not_a_workday; ngày sai/ngoài khoảng → 400 invalid_date + today, maxDate; thân khác {} → 400 invalid_input", async () => {
    fx.clock.set("2026-12-11T03:00:00Z");
    as(7);
    expect(await req("PUT", "/days-off/2026-12-05", { json: false })).toEqual([400, { error: "not_a_workday" }]);
    expect(await req("DELETE", "/days-off/2026-12-06", { json: false })).toEqual([400, { error: "not_a_workday" }]);
    for (const date of ["2027-12-13", "1999-12-31", "2026-02-30", "x"]) {
      for (const method of ["PUT", "DELETE"]) expect(await req(method, `/days-off/${date}`, { json: false })).toEqual([400, { error: "invalid_date", today: "2026-12-11", maxDate: "2027-12-12" }]);
    }
    expect(await req("PUT", "/days-off/2027-12-10", { json: false })).toEqual([200, { date: "2027-12-10", dayOff: true }]);
    for (const body of [JSON.stringify({ userId: 8 }), JSON.stringify({ note: "phép" }), "[]", "null", "{", "\"x\""]) {
      expect(await req("PUT", "/days-off/2026-12-03", { body })).toEqual([400, { error: "invalid_input" }]);
      expect(await req("DELETE", "/days-off/2026-12-03", { body })).toEqual([400, { error: "invalid_input" }]);
    }
    expect(fx.db.raw.prepare("SELECT user_id, day FROM worklog_day_off").all()).toEqual([{ user_id: 7, day: "2027-12-10" }]);
  });

  it("có thân mà không Content-Type JSON → 415, handler không chạy", async () => {
    as(7);
    const res = await app.request(`${API}/days-off/2026-12-03`, { method: "PUT", headers: { "content-type": "text/plain" }, body: "{}" });
    expect(res.status).toBe(415);
    expect(fx.db.raw.prepare("SELECT COUNT(*) AS n FROM worklog_day_off").get()).toEqual({ n: 0 });
  });
});

describe("092 D-6 GET /reminder, PUT /reminder/times: nhắc log work của chính người gọi", () => {
  const MAI_AUTHOR = { key: J_MAI.key, name: J_MAI.name };
  /** Response nhắc không bao giờ có token, định danh Jira, địa chỉ Jira, khoá ticket, summary hay tác giả (AC-12). */
  const SECRET = [T_MAI, T_AN, "0123456789abcdef", "JIRAUSER101", J_MAI.name, J_MAI.displayName, J_AN.name, J_AN.displayName, HOST, "CAL-1", "Lịch họp", "author"];
  const req = async (method: string, path: string, body?: unknown) => {
    const res = await call(method, path, body);
    const text = await res.text();
    for (const x of SECRET) expect(text, `${method} ${path} chứa ${x}`).not.toContain(x);
    expect(res.headers.get("cache-control"), "no-store").toBe("no-store");
    return [res.status, JSON.parse(text)] as const;
  };
  const settle = async () => {
    for (let i = 0; i < 20; i += 1) await new Promise<void>((resolve) => setImmediate(resolve));
  };
  const connectMai = async () => {
    seed();
    as(7);
    fx.clock.set("2026-09-15T03:00:00Z");
    expect((await send("PUT", "/connection", { token: T_MAI }))[0]).toBe(200);
    fx.clock.set("2026-12-11T03:00:00Z");
    lines.length = 0;
  };
  const DATA = [
    { key: "CAL-1", summary: "Lịch họp tuần với khách", worklogs: [{ id: "50002", author: MAI_AUTHOR, started: "2026-12-01T09:00:00.000+0700", timeSpentSeconds: 25200 }] },
  ];

  it("GET /reminder: counting rồi (sau làm mới ở nền) ok với cửa sổ; đúng khoá DTO; không chờ Jira; hai lần đọc Jira", async () => {
    await connectMai();
    jira.setWorklogs(T_MAI, { issues: DATA });
    const [status, first] = await req("GET", "/reminder");
    expect(status).toBe(200);
    expect(Object.keys(first).sort()).toEqual(["due", "now", "shortDays", "times", "today"]);
    expect(first).toEqual({ today: "2026-12-11", now: "2026-12-11T03:00:00.000Z", times: [], due: null, shortDays: { state: "counting" } });
    await settle();
    const [, second] = await req("GET", "/reminder");
    expect(second.shortDays).toEqual({ state: "ok", count: 28, from: "2026-11-01", to: "2026-12-10", readAt: "2026-12-11T03:00:00.000Z", refreshing: false });
    expect(Object.keys(second.shortDays).sort()).toEqual(["count", "from", "readAt", "refreshing", "state", "to"]);
    expect(jira.stats().worklogReads).toBe(2);
    expect(signals).toEqual([{ topics: ["worklog-assistant.reminder"], userId: 7 }]);
    expect(lines.filter((l) => l.includes("REMINDER_COUNT"))).toEqual(["[jira] REMINDER_COUNT by=7 result=ok reads=2 ms=0 days=40"]);
  });

  it("GET /reminder: lỗi đọc → error chỉ có kind/refreshing/state; chưa đặt địa chỉ / chưa kết nối → state, không đọc Jira", async () => {
    expect((await req("GET", "/reminder"))[1].shortDays).toEqual({ state: "unset" });
    seed();
    as(7);
    expect((await req("GET", "/reminder"))[1].shortDays).toEqual({ state: "not_connected" });
    expect(jira.stats().worklogReads).toBe(0);
    await connectMai();
    jira.setWorklogs(T_MAI, { status: 429 });
    await req("GET", "/reminder");
    await settle();
    expect((await req("GET", "/reminder"))[1].shortDays).toEqual({ state: "error", kind: "http", refreshing: false });
    expect(jira.stats().worklogReads).toBe(1);
  });

  it("GET /reminder với query bất kỳ → 400 invalid_input (không đọc gì)", async () => {
    await connectMai();
    for (const q of ["?userId=2", "?x=1", "?", "?userId"]) {
      const [status, body] = await req("GET", `/reminder${q}`);
      if (q === "?") expect(status).toBe(200);
      else expect([status, body]).toEqual([400, { error: "invalid_input" }]);
    }
  });

  it("PUT /reminder/times: 200 danh sách tăng dần; mỗi người riêng; GET trả times và due theo giờ VN; không đọc Jira", async () => {
    as(7);
    expect(await req("PUT", "/reminder/times", { times: ["17:30"] })).toEqual([200, { times: ["17:30"] }]);
    expect(await req("PUT", "/reminder/times", { times: ["17:30", "09:00"] })).toEqual([200, { times: ["09:00", "17:30"] }]);
    as(8);
    expect(await req("PUT", "/reminder/times", { times: ["07:45"] })).toEqual([200, { times: ["07:45"] }]);
    as(7);
    fx.clock.set("2026-12-11T02:05:00Z");
    expect(await req("GET", "/reminder")).toEqual([
      200,
      { today: "2026-12-11", now: "2026-12-11T02:05:00.000Z", times: ["09:00", "17:30"], due: { time: "09:00", at: "2026-12-11T02:00:00.000Z" }, shortDays: { state: "unset" } },
    ]);
    expect(await req("PUT", "/reminder/times", { times: [] })).toEqual([200, { times: [] }]);
    as(8);
    expect((await req("GET", "/reminder"))[1].times).toEqual(["07:45"]);
    expect(jira.stats().worklogReads).toBe(0);
    expect(lines).toEqual([]);
  });

  it("PUT /reminder/times lỗi có mã; danh sách giữ nguyên; thân lạ → 400 invalid_input", async () => {
    as(7);
    await req("PUT", "/reminder/times", { times: ["09:00"] });
    expect(await req("PUT", "/reminder/times", { times: ["09:00", "09:00"] })).toEqual([400, { error: "duplicate_time" }]);
    expect(await req("PUT", "/reminder/times", { times: ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00"] })).toEqual([400, { error: "too_many_times", max: 5 }]);
    expect(await req("PUT", "/reminder/times", { times: ["25:00"] })).toEqual([400, { error: "invalid_time", index: 0 }]);
    expect(await req("PUT", "/reminder/times", { times: ["9:00"] })).toEqual([400, { error: "invalid_time", index: 0 }]);
    expect(await req("PUT", "/reminder/times", { times: ["08:00", "09:60"] })).toEqual([400, { error: "invalid_time", index: 1 }]);
    expect(await req("PUT", "/reminder/times", { times: ["08:00", 900] })).toEqual([400, { error: "invalid_time", index: 1 }]);
    for (const body of [{ times: [], userId: 2 }, {}, { times: "09:00" }, [], "nope", null]) {
      expect(await req("PUT", "/reminder/times", body)).toEqual([400, { error: "invalid_input" }]);
    }
    expect((await req("GET", "/reminder"))[1].times).toEqual(["09:00"]);
  });

  it("PUT /reminder/times không có Content-Type JSON → 415 (createApiRouter)", async () => {
    const res = await app.request(`${API}/reminder/times`, { method: "PUT", body: JSON.stringify({ times: [] }) });
    expect(res.status).toBe(415);
  });

  it("lần đọc thành công của trang ngày vá bản đếm (không đọc thêm); ngày nghỉ cập nhật số ngay", async () => {
    await connectMai();
    jira.setWorklogs(T_MAI, { issues: DATA });
    await req("GET", "/reminder");
    await settle();
    expect((await req("GET", "/reminder"))[1].shortDays).toMatchObject({ count: 28 });
    jira.setWorklogs(T_MAI, { issues: [...DATA, { key: "CAL-9", worklogs: [{ id: "50200", author: MAI_AUTHOR, started: "2026-12-09T09:00:00.000+0700", timeSpentSeconds: 28800 }] }] });
    expect((await call("GET", "/worklogs?date=2026-12-09")).status).toBe(200);
    expect((await req("GET", "/reminder"))[1].shortDays).toMatchObject({ count: 27 });
    expect((await req("PUT", "/days-off/2026-12-04"))[0]).toBe(200);
    expect((await req("GET", "/reminder"))[1].shortDays).toMatchObject({ count: 26 });
    expect(jira.stats().worklogReads).toBe(3);
  });
});

describe("093 D-6 GET/PUT /rules (bộ rule của chính người gọi, AC-13)", () => {
  const T0 = "2026-12-11T03:00:00.000Z";
  const RULES_INPUT = [
    {
      project: "  Sao Mai  ",
      kind: "B",
      defaultLogTicket: "smlog-1",
      workTypeTickets: [{ workType: "họp", ticket: "smlog-2" }],
      signals: { jiraPrefixes: ["sm"], repos: ["sao-mai/web"], keywords: ["sao mai", "", "sao mai"] },
    },
    { project: "Core API", kind: "A", defaultLogTicket: "", workTypeTickets: [], signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] } },
  ];
  const RULES_V1 = [
    {
      project: "Sao Mai",
      kind: "B",
      defaultLogTicket: "SMLOG-1",
      workTypeTickets: [{ workType: "họp", ticket: "SMLOG-2" }],
      signals: { jiraPrefixes: ["SM"], repos: ["sao-mai/web"], keywords: ["sao mai"] },
    },
    { project: "Core API", kind: "A", defaultLogTicket: null, workTypeTickets: [], signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] } },
  ];
  const req = async (method: string, path: string, body?: unknown) => {
    const res = await call(method, path, body);
    expect(res.headers.get("cache-control")).toContain("no-store");
    return [res.status, await res.json()];
  };
  beforeEach(() => fx.clock.set(T0));

  it("chưa có bộ → 200 { ruleSet: null } (không cần địa chỉ Jira); có query → 400 invalid_input", async () => {
    expect(await req("GET", "/rules")).toEqual([200, { ruleSet: null }]);
    expect(await req("GET", "/rules?x=1")).toEqual([400, { error: "invalid_input" }]);
  });

  it("PUT lần đầu → 200 changed true phiên bản 1 dạng chuẩn; GET trả đúng; gửi lại (khác dạng gõ) → changed false giữ phiên bản và savedAt", async () => {
    const [status, body] = await req("PUT", "/rules", { baseVersion: null, rows: RULES_INPUT });
    expect([status, body]).toEqual([200, { changed: true, ruleSet: { id: expect.any(Number), version: 1, savedAt: T0, rows: RULES_V1 } }]);
    expect(Object.keys(body.ruleSet)).toEqual(["id", "version", "savedAt", "rows"]);
    expect(await req("GET", "/rules")).toEqual([200, { ruleSet: body.ruleSet }]);
    fx.clock.set("2026-12-11T04:30:00.000Z");
    expect(await req("PUT", "/rules", { baseVersion: 1, rows: RULES_INPUT })).toEqual([200, { changed: false, ruleSet: body.ruleSet }]);
    expect(jira.stats()).toMatchObject({ calls: 0, myselfCalls: 0, worklogReads: 0 });
  });

  it("lỗi kiểm → 400 invalid_rule_set + issues theo thứ tự đường dẫn; không ghi gì", async () => {
    const rows = [
      { ...RULES_INPUT[0]!, defaultLogTicket: "", workTypeTickets: [{ workType: "họp", ticket: "SM 2" }, { workType: "Họp", ticket: "SMLOG-3" }] },
      RULES_INPUT[1]!,
      { ...RULES_INPUT[1]!, project: "sao mai" },
    ];
    expect(await req("PUT", "/rules", { baseVersion: null, rows })).toEqual([
      400,
      {
        error: "invalid_rule_set",
        issues: [
          { path: "rows.0.defaultLogTicket", code: "log_ticket_required" },
          { path: "rows.0.workTypeTickets.0.ticket", code: "invalid_ticket" },
          { path: "rows.0.workTypeTickets.1.workType", code: "duplicate_work_type" },
          { path: "rows.2.project", code: "duplicate_project" },
        ],
      },
    ]);
    expect(await req("GET", "/rules")).toEqual([200, { ruleSet: null }]);
  });

  it("baseVersion lệch → 409 version_conflict kèm current ({ version, savedAt } hoặc null)", async () => {
    expect(await req("PUT", "/rules", { baseVersion: 1, rows: [] })).toEqual([409, { error: "version_conflict", current: null }]);
    await req("PUT", "/rules", { baseVersion: null, rows: RULES_INPUT });
    await req("PUT", "/rules", { baseVersion: 1, rows: [] });
    for (const baseVersion of [null, 1, 3]) expect(await req("PUT", "/rules", { baseVersion, rows: RULES_INPUT })).toEqual([409, { error: "version_conflict", current: { version: 2, savedAt: T0 } }]);
  });

  it("thân sai dạng → 400 invalid_input (thiếu baseVersion, khoá lạ ở mọi tầng, kind C, rows không phải mảng, kiểu sai, mảng > 1000, JSON hỏng); không ghi gì", async () => {
    const valid = { project: "Core", kind: "A", defaultLogTicket: null, workTypeTickets: [], signals: { jiraPrefixes: [], repos: [], keywords: [] } };
    const bodies: unknown[] = [
      { rows: [valid] },
      { baseVersion: null },
      { baseVersion: null, rows: [valid], userId: 2 },
      { baseVersion: null, rows: [{ ...valid, kind: "C" }] },
      { baseVersion: null, rows: {} },
      { baseVersion: "1", rows: [valid] },
      { baseVersion: 1.5, rows: [valid] },
      { baseVersion: null, rows: [{ ...valid, extra: 1 }] },
      { baseVersion: null, rows: [{ ...valid, signals: { jiraPrefixes: [], repos: [] } }] },
      { baseVersion: null, rows: [{ ...valid, signals: { ...valid.signals, x: [] } }] },
      { baseVersion: null, rows: [{ ...valid, workTypeTickets: [{ workType: "dev", ticket: "A-1", x: 1 }] }] },
      { baseVersion: null, rows: [{ ...valid, defaultLogTicket: 5 }] },
      { baseVersion: null, rows: [{ ...valid, signals: { ...valid.signals, repos: Array.from({ length: 1001 }, (_, k) => `o/r${k}`) } }] },
      { baseVersion: null, rows: Array.from({ length: 1001 }, () => valid) },
      '{"baseVersion": null, "rows": [',
      [],
      null,
    ];
    for (const body of bodies) expect(await req("PUT", "/rules", body), JSON.stringify(body).slice(0, 120)).toEqual([400, { error: "invalid_input" }]);
    expect(await req("GET", "/rules")).toEqual([200, { ruleSet: null }]);
  });

  it("trần chuỗi thô: chuỗi ≤ MAX_RAW_RULE_STRING vẫn tới domain (too_long, hay hợp lệ sau trim); dài hơn → invalid_input", async () => {
    const row = (project: string, extra: Record<string, unknown> = {}) => ({
      project,
      kind: "A",
      defaultLogTicket: null,
      workTypeTickets: [],
      signals: { jiraPrefixes: [], repos: [], keywords: [] },
      ...extra,
    });
    const long = "a".repeat(MAX_RAW_RULE_STRING);
    expect(await req("PUT", "/rules", { baseVersion: null, rows: [row(long)] })).toEqual([400, { error: "invalid_rule_set", issues: [{ path: "rows.0.project", code: "too_long" }] }]);
    expect(await req("PUT", "/rules", { baseVersion: null, rows: [row("Core", { signals: { jiraPrefixes: [], repos: [long], keywords: [] } })] })).toEqual([
      400,
      { error: "invalid_rule_set", issues: [{ path: "rows.0.signals.repos.0", code: "too_long" }] },
    ]);
    for (const bad of [
      row(`${long}a`),
      row("Core", { defaultLogTicket: `${long}a` }),
      row("Core", { workTypeTickets: [{ workType: "dev", ticket: `${long}a` }] }),
      row("Core", { signals: { jiraPrefixes: [], repos: [], keywords: [`${long}a`] } }),
      row("Core", { referencePatterns: [] }), // 192 AC-29: khoá đã bỏ
    ])
      expect(await req("PUT", "/rules", { baseVersion: null, rows: [bad] })).toEqual([400, { error: "invalid_input" }]);
    expect(await req("GET", "/rules")).toEqual([200, { ruleSet: null }]);
    const padded = `${" ".repeat(MAX_RAW_RULE_STRING - 4)}Core`;
    const [status, body] = await req("PUT", "/rules", { baseVersion: null, rows: [row(padded)] });
    expect([status, body.ruleSet.rows[0].project]).toEqual([200, "Core"]);
  });

  it("bộ hợp lệ lớn nhất (đủ mọi giới hạn, mọi chuỗi đủ độ dài, ký tự 4 byte) dưới nửa trần byte và lưu được", async () => {
    const W = "😀"; // 1 code point, 4 byte UTF-8, 2 đơn vị UTF-16
    const fill = (chars: number, tag: string) => `${W.repeat(chars - [...tag].length)}${tag}`;
    const ticket = (k: number) => `A${"B".repeat(254)}-${String(k + 1).padEnd(18, "0")}`;
    const range = <T>(n: number, f: (k: number) => T): T[] => Array.from({ length: n }, (_, k) => f(k));
    const rows = range(50, (i) => ({
      project: fill(100, String(i).padStart(2, "0")),
      kind: "B",
      defaultLogTicket: ticket(i),
      workTypeTickets: range(20, (k) => ({ workType: fill(100, String(k).padStart(2, "0")), ticket: ticket(k) })),
      signals: {
        jiraPrefixes: range(20, (k) => `P${"X".repeat(47)}${String(k).padStart(2, "0")}`),
        repos: range(20, (k) => fill(200, String(k).padStart(2, "0"))),
        keywords: range(20, (k) => fill(100, String(k).padStart(2, "0"))),
      },
    }));
    const json = JSON.stringify({ baseVersion: null, rows });
    const bytes = new TextEncoder().encode(json).byteLength;
    expect(bytes).toBeLessThanOrEqual(maxValidRuleSetBodyBytes());
    expect(bytes * 2).toBeLessThanOrEqual(MAX_RULES_BODY_BYTES);
    const [status, body] = await req("PUT", "/rules", json);
    expect(status).toBe(200);
    expect(body.ruleSet.rows).toHaveLength(50);
    expect(body.ruleSet.rows[49].signals.repos[19]).toBe(rows[49]!.signals.repos[19]);
  });

  it("thân quá MAX_RULES_BODY_BYTES → 400 invalid_input trước khi parse (có Content-Length, hay đọc dần không khai); đúng trần vẫn qua", async () => {
    const head = '{"baseVersion":null,"rows":[]';
    const sized = (total: number) => `${head}${" ".repeat(total - head.length - 1)}}`;
    expect(await req("PUT", "/rules", sized(MAX_RULES_BODY_BYTES + 1))).toEqual([400, { error: "invalid_input" }]);
    const declared = await app.request(`${API}/rules`, { method: "PUT", headers: { ...JSON_HEADERS, "content-length": String(MAX_RULES_BODY_BYTES + 1) }, body: "{}" });
    expect([declared.status, await declared.json()]).toEqual([400, { error: "invalid_input" }]);
    const chunk = new TextEncoder().encode(" ".repeat(1024 * 1024));
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent === 0) controller.enqueue(new TextEncoder().encode(head));
        if (sent > MAX_RULES_BODY_BYTES + chunk.byteLength) controller.close();
        else controller.enqueue(chunk);
        sent += chunk.byteLength;
      },
    });
    const streamed = await app.request(`${API}/rules`, { method: "PUT", headers: JSON_HEADERS, body: stream, duplex: "half" } as RequestInit);
    expect([streamed.status, await streamed.json()]).toEqual([400, { error: "invalid_input" }]);
    expect(sent, "dừng đọc ngay khi vượt trần").toBeLessThan(MAX_RULES_BODY_BYTES + 3 * chunk.byteLength);
    expect(await req("GET", "/rules")).toEqual([200, { ruleSet: null }]);
    expect(await req("PUT", "/rules", sized(MAX_RULES_BODY_BYTES))).toEqual([200, { changed: true, ruleSet: { id: expect.any(Number), version: 1, savedAt: T0, rows: [] } }]);
  });

  it("PUT /rules không có Content-Type JSON → 415 (createApiRouter)", async () => {
    const res = await app.request(`${API}/rules`, { method: "PUT", body: JSON.stringify({ baseVersion: null, rows: [] }) });
    expect(res.status).toBe(415);
  });

  it("mỗi người một bộ: người gọi khác thấy null, phiên bản bắt đầu từ 1 với id khác; bộ của người trước không đổi", async () => {
    actor = 2;
    const [, mai] = await req("PUT", "/rules", { baseVersion: null, rows: RULES_INPUT });
    actor = 3;
    expect(await req("GET", "/rules")).toEqual([200, { ruleSet: null }]);
    const [, an] = await req("PUT", "/rules", { baseVersion: null, rows: [] });
    expect(an.ruleSet).toMatchObject({ version: 1, rows: [] });
    expect(an.ruleSet.id).not.toBe(mai.ruleSet.id);
    actor = 2;
    expect(await req("GET", "/rules")).toEqual([200, { ruleSet: mai.ruleSet }]);
  });
});

describe("094 D-6 /rule-sets, /active-rule-set, PUT /rules mở rộng (AC-11)", () => {
  const T0 = "2026-12-11T03:00:00.000Z";
  const T1 = "2026-12-11T04:30:00.000Z";
  const ROW = { project: "Core API", kind: "A", defaultLogTicket: null, workTypeTickets: [], signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] } };
  const OPS = { ...ROW, project: "Ops", signals: { jiraPrefixes: [], repos: [], keywords: [] } };
  const INSTR_INPUT = "  Comment: [{ticket}] mô tả ngắn\n\nHọp: log vào ticket họp, làm tròn 15 phút  \n";
  const INSTR_V = "Comment: [{ticket}] mô tả ngắn\n\nHọp: log vào ticket họp, làm tròn 15 phút";
  const req = async (method: string, path: string, body?: unknown): Promise<[number, any]> => {
    const res = await call(method, path, body);
    expect(res.headers.get("cache-control"), `${method} ${path}`).toContain("no-store");
    const text = await res.text();
    return [res.status, text === "" ? undefined : JSON.parse(text)];
  };
  /** Seed như e2e: bộ 1 qua PUT /rules (tạo ngầm), bộ 2 qua POST /rule-sets + PUT /rules có ruleSetId. */
  const seedTwo = async (): Promise<{ id1: number; id2: number }> => {
    const [, v1] = await req("PUT", "/rules", { baseVersion: null, rows: [ROW] });
    await req("PUT", "/rules", { baseVersion: 1, rows: [ROW], instruction: INSTR_INPUT });
    const [, made] = await req("POST", "/rule-sets", { name: "Dự án ngoài giờ" });
    await req("PUT", "/rules", { ruleSetId: made.ruleSet.id, baseVersion: null, rows: [OPS] });
    return { id1: v1.ruleSet.id, id2: made.ruleSet.id };
  };
  beforeEach(() => fx.clock.set(T0));

  it("GET /rule-sets: chưa có → []; query → 400; tóm tắt đúng khoá, thứ tự tạo; GET /rule-sets/:id chi tiết đúng khoá", async () => {
    expect(await req("GET", "/rule-sets")).toEqual([200, { ruleSets: [] }]);
    expect(await req("GET", "/rule-sets?x=1")).toEqual([400, { error: "invalid_input" }]);
    const { id1, id2 } = await seedTwo();
    const [status, body] = await req("GET", "/rule-sets");
    expect([status, body]).toEqual([
      200,
      { ruleSets: [{ id: id1, name: "Bộ rule 1", active: true, version: 2, savedAt: T0 }, { id: id2, name: "Dự án ngoài giờ", active: false, version: 1, savedAt: T0 }] },
    ]);
    expect(Object.keys(body.ruleSets[0])).toEqual(["id", "name", "active", "version", "savedAt"]);
    const [, detail] = await req("GET", `/rule-sets/${id1}`);
    expect(detail).toEqual({ ruleSet: { id: id1, name: "Bộ rule 1", active: true, version: 2, savedAt: T0, rows: [expect.objectContaining({ project: "Core API" })], instruction: INSTR_V } });
    expect(Object.keys(detail.ruleSet)).toEqual(["id", "name", "active", "version", "savedAt", "rows", "instruction"]);
    for (const bad of ["0", "abc", "01", "-1", "1.5", "1e3", "99999999999999999"]) expect(await req("GET", `/rule-sets/${bad}`), bad).toEqual([400, { error: "invalid_input" }]);
    expect(await req("GET", `/rule-sets/${id1}?x=1`)).toEqual([400, { error: "invalid_input" }]);
    expect(await req("GET", "/rule-sets/999")).toEqual([404, { error: "not_found" }]);
  });

  it("GET/PUT /rules giữ đúng các khoá 093 (không instruction, không tên) và nhắm bộ đang dùng; thân 093 không xoá instruction", async () => {
    const { id1, id2 } = await seedTwo();
    const [, got] = await req("GET", "/rules");
    expect(Object.keys(got)).toEqual(["ruleSet"]);
    expect(got.ruleSet).toEqual({ id: id1, version: 2, savedAt: T0, rows: [expect.objectContaining({ project: "Core API" })] });
    expect(Object.keys(got.ruleSet)).toEqual(["id", "version", "savedAt", "rows"]);
    const [status, put] = await req("PUT", "/rules", { baseVersion: 2, rows: [ROW] });
    expect([status, put]).toEqual([200, { changed: false, ruleSet: got.ruleSet }]);
    expect((await req("GET", `/rule-sets/${id1}`))[1].ruleSet.instruction).toBe(INSTR_V);
    const [, other] = await req("PUT", "/rules", { ruleSetId: id2, baseVersion: 1, rows: [OPS], instruction: "x" });
    expect(other).toEqual({ changed: true, ruleSet: { id: id2, version: 2, savedAt: T0, rows: [expect.objectContaining({ project: "Ops" })] } });
    expect(Object.keys(other.ruleSet)).toEqual(["id", "version", "savedAt", "rows"]);
    expect((await req("GET", "/rules"))[1].ruleSet.id).toBe(id1);
  });

  it("PUT /rules: ruleSetId 0 / \"1\" / null / 1.5 / -1, instruction không phải chuỗi hay vượt trần chuỗi thô, khoá lạ → invalid_input; instruction dài dưới trần → invalid_rule_set too_long", async () => {
    const { id2 } = await seedTwo();
    const bodies: unknown[] = [
      { ruleSetId: 0, baseVersion: 1, rows: [OPS] },
      { ruleSetId: String(id2), baseVersion: 1, rows: [OPS] },
      { ruleSetId: null, baseVersion: 1, rows: [OPS] },
      { ruleSetId: 1.5, baseVersion: 1, rows: [OPS] },
      { ruleSetId: -1, baseVersion: 1, rows: [OPS] },
      { ruleSetId: 2 ** 53, baseVersion: 1, rows: [OPS] },
      { ruleSetId: id2, baseVersion: 1, rows: [OPS], instruction: null },
      { ruleSetId: id2, baseVersion: 1, rows: [OPS], instruction: 5 },
      { ruleSetId: id2, baseVersion: 1, rows: [OPS], instruction: "a".repeat(MAX_RAW_INSTRUCTION + 1) },
      { ruleSetId: id2, baseVersion: 1, rows: [OPS], name: "x" },
    ];
    for (const body of bodies) expect(await req("PUT", "/rules", body), JSON.stringify(body).slice(0, 100)).toEqual([400, { error: "invalid_input" }]);
    for (const instruction of ["x".repeat(4001), "a".repeat(MAX_RAW_INSTRUCTION)])
      expect(await req("PUT", "/rules", { ruleSetId: id2, baseVersion: 1, rows: [OPS], instruction })).toEqual([400, { error: "invalid_rule_set", issues: [{ path: "instruction", code: "too_long" }] }]);
    expect(await req("PUT", "/rules", { ruleSetId: id2, baseVersion: 1, rows: [{ ...OPS, defaultLogTicket: "bad ticket" }], instruction: "a\u0001" })).toEqual([
      400,
      { error: "invalid_rule_set", issues: [{ path: "instruction", code: "invalid_text" }, { path: "rows.0.defaultLogTicket", code: "invalid_ticket" }] },
    ]);
    const padded = `${" ".repeat(MAX_RAW_INSTRUCTION - 8000)}${"😀".repeat(4000)}`;
    expect(padded.length).toBe(MAX_RAW_INSTRUCTION);
    expect((await req("PUT", "/rules", { ruleSetId: id2, baseVersion: 1, rows: [OPS], instruction: padded }))[0]).toBe(200);
  });

  it("PUT /rules: ruleSetId không có / của người khác / đã xoá → 404 rule_set_not_found (sau 400 nội dung, trước 409 phiên bản); baseVersion null trên bộ đã có → 409", async () => {
    const { id1, id2 } = await seedTwo();
    expect(await req("PUT", "/rules", { ruleSetId: id2, baseVersion: null, rows: [OPS] })).toEqual([409, { error: "version_conflict", current: { version: 1, savedAt: T0 } }]);
    expect(await req("DELETE", `/rule-sets/${id2}`)).toEqual([204, undefined]);
    expect(await req("PUT", "/rules", { ruleSetId: id2, baseVersion: 9, rows: [OPS] })).toEqual([404, { error: "rule_set_not_found" }]);
    expect(await req("PUT", "/rules", { ruleSetId: id2, baseVersion: 9, rows: [OPS], instruction: "x".repeat(4001) })).toMatchObject([400, { error: "invalid_rule_set" }]);
    expect(await req("PUT", "/rules", { ruleSetId: 999, baseVersion: 1, rows: [OPS] })).toEqual([404, { error: "rule_set_not_found" }]);
    actor = 77;
    expect(await req("PUT", "/rules", { ruleSetId: id1, baseVersion: 2, rows: [OPS] })).toEqual([404, { error: "rule_set_not_found" }]);
  });

  it("POST /rule-sets: 201 tóm tắt (active false, chưa có phiên bản); invalid_name + code; duplicate_name; too_many_rule_sets max 10; thân sai → invalid_input", async () => {
    expect(await req("POST", "/rule-sets", { name: " Bộ đầu " })).toEqual([201, { ruleSet: { id: expect.any(Number), name: "Bộ đầu", active: true, version: null, savedAt: null } }]);
    const [status, made] = await req("POST", "/rule-sets", { name: "Dự án ngoài giờ" });
    expect([status, made]).toEqual([201, { ruleSet: { id: expect.any(Number), name: "Dự án ngoài giờ", active: false, version: null, savedAt: null } }]);
    expect(await req("POST", "/rule-sets", { name: "dự án NGOÀI giờ" })).toEqual([409, { error: "duplicate_name" }]);
    for (const [name, code] of [["", "required"], ["a".repeat(101), "too_long"], ["Sao\u0007Mai", "invalid_text"], ["a".repeat(MAX_RAW_RULE_SET_NAME), "too_long"]] as const)
      expect(await req("POST", "/rule-sets", { name }), code).toEqual([400, { error: "invalid_name", code }]);
    for (const body of [{}, { name: 5 }, { name: null }, { name: "x", userId: 2 }, { name: "a".repeat(MAX_RAW_RULE_SET_NAME + 1) }, "{\"name\":", [], null])
      expect(await req("POST", "/rule-sets", body), JSON.stringify(body).slice(0, 60)).toEqual([400, { error: "invalid_input" }]);
    const big = `{"name":"x"${" ".repeat(MAX_RULE_SET_OP_BODY_BYTES)}}`;
    expect(await req("POST", "/rule-sets", big)).toEqual([400, { error: "invalid_input" }]);
    for (let i = 3; i <= 10; i++) expect((await req("POST", "/rule-sets", { name: `Bộ ${i}` }))[0]).toBe(201);
    expect(await req("POST", "/rule-sets", { name: "Bộ 11" })).toEqual([409, { error: "too_many_rule_sets", max: 10 }]);
    expect(await req("DELETE", `/rule-sets/${made.ruleSet.id}`)).toEqual([204, undefined]);
    expect((await req("POST", "/rule-sets", { name: "Bộ 11" }))[0]).toBe(201);
    expect((await req("GET", "/rule-sets"))[1].ruleSets).toHaveLength(10);
  });

  it("PATCH /rule-sets/:id: 200 tóm tắt, giữ version/savedAt; duplicate_name; invalid_name; 404; :id sai / thân sai → invalid_input; không Content-Type → 415", async () => {
    const { id1, id2 } = await seedTwo();
    fx.clock.set(T1);
    expect(await req("PATCH", `/rule-sets/${id1}`, { name: "Dự án ngoài giờ" })).toEqual([409, { error: "duplicate_name" }]);
    expect(await req("PATCH", `/rule-sets/${id1}`, { name: "Sao Mai + Core" })).toEqual([200, { ruleSet: { id: id1, name: "Sao Mai + Core", active: true, version: 2, savedAt: T0 } }]);
    for (const [name, code] of [["", "required"], ["a".repeat(101), "too_long"], ["Sao\u0007Mai", "invalid_text"]] as const)
      expect(await req("PATCH", `/rule-sets/${id1}`, { name })).toEqual([400, { error: "invalid_name", code }]);
    expect(await req("PATCH", "/rule-sets/0", { name: "x" })).toEqual([400, { error: "invalid_input" }]);
    expect(await req("PATCH", `/rule-sets/${id2}`, { name: "x", extra: 1 })).toEqual([400, { error: "invalid_input" }]);
    expect(await req("PATCH", "/rule-sets/999", { name: "x" })).toEqual([404, { error: "not_found" }]);
    const res = await app.request(`${API}/rule-sets/${id2}`, { method: "PATCH", body: JSON.stringify({ name: "x" }) });
    expect(res.status).toBe(415);
    expect((await req("GET", "/rule-sets"))[1].ruleSets.map((r: { name: string }) => r.name)).toEqual(["Sao Mai + Core", "Dự án ngoài giờ"]);
  });

  it("PUT /active-rule-set: 200 danh sách sau khi đổi, đúng một active, không tạo phiên bản; GET /rules theo bộ mới; 404; thân sai → invalid_input", async () => {
    const { id1, id2 } = await seedTwo();
    const [status, body] = await req("PUT", "/active-rule-set", { ruleSetId: id2 });
    expect([status, body]).toEqual([
      200,
      { ruleSets: [{ id: id1, name: "Bộ rule 1", active: false, version: 2, savedAt: T0 }, { id: id2, name: "Dự án ngoài giờ", active: true, version: 1, savedAt: T0 }] },
    ]);
    expect((await req("GET", "/rules"))[1].ruleSet).toMatchObject({ id: id2, version: 1 });
    expect(await req("PUT", "/active-rule-set", { ruleSetId: id2 })).toEqual([200, body]);
    for (const b of [{}, { ruleSetId: 0 }, { ruleSetId: String(id2) }, { ruleSetId: null }, { ruleSetId: id2, x: 1 }])
      expect(await req("PUT", "/active-rule-set", b), JSON.stringify(b)).toEqual([400, { error: "invalid_input" }]);
    expect(await req("PUT", "/active-rule-set", { ruleSetId: 999 })).toEqual([404, { error: "not_found" }]);
    expect(await req("PUT", "/rules", { baseVersion: 1, rows: [OPS, { ...OPS, project: "Ops 2" }] })).toMatchObject([200, { changed: true, ruleSet: { id: id2, version: 2 } }]);
  });

  it("DELETE /rule-sets/:id: 204 thân rỗng (không cần Content-Type) hoặc {}; bộ đang dùng còn bộ khác → 409 rule_set_active; 404; thân khác → invalid_input; xoá bộ duy nhất → GET /rules null, lưu lại tạo \"Bộ rule 1\" id mới", async () => {
    const { id1, id2 } = await seedTwo();
    expect(await req("DELETE", `/rule-sets/${id1}`)).toEqual([409, { error: "rule_set_active" }]);
    expect(await req("DELETE", `/rule-sets/${id2}`, { x: 1 })).toEqual([400, { error: "invalid_input" }]);
    expect(await req("DELETE", "/rule-sets/abc")).toEqual([400, { error: "invalid_input" }]);
    const bare = await app.request(`${API}/rule-sets/${id2}`, { method: "DELETE" });
    expect([bare.status, await bare.text()]).toEqual([204, ""]);
    for (const [method, path, body] of [["GET", `/rule-sets/${id2}`], ["PATCH", `/rule-sets/${id2}`, { name: "Hồi sinh" }], ["DELETE", `/rule-sets/${id2}`], ["PUT", "/active-rule-set", { ruleSetId: id2 }]] as const)
      expect(await req(method, path, body), `${method} ${path}`).toEqual([404, { error: "not_found" }]);
    expect(await req("DELETE", `/rule-sets/${id1}`, {})).toEqual([204, undefined]);
    expect(await req("GET", "/rules")).toEqual([200, { ruleSet: null }]);
    expect(await req("GET", "/rule-sets")).toEqual([200, { ruleSets: [] }]);
    const [, again] = await req("PUT", "/rules", { baseVersion: null, rows: [ROW] });
    expect(again.ruleSet.version).toBe(1);
    expect(again.ruleSet.id).toBeGreaterThan(id2);
    expect((await req("GET", "/rule-sets"))[1].ruleSets).toEqual([{ id: again.ruleSet.id, name: "Bộ rule 1", active: true, version: 1, savedAt: T0 }]);
  });

  it("bộ của từng người: người khác gọi mọi route với id bộ của mai → 404, danh sách chỉ có bộ của mình; bộ của mai không đổi; không gọi Jira", async () => {
    actor = 2;
    const { id1, id2 } = await seedTwo();
    const before = (await req("GET", "/rule-sets"))[1];
    actor = 3;
    await req("PUT", "/rules", { baseVersion: null, rows: [] });
    for (const id of [id1, id2]) {
      expect(await req("GET", `/rule-sets/${id}`)).toEqual([404, { error: "not_found" }]);
      expect(await req("PATCH", `/rule-sets/${id}`, { name: "Của An" })).toEqual([404, { error: "not_found" }]);
      expect(await req("DELETE", `/rule-sets/${id}`)).toEqual([404, { error: "not_found" }]);
      expect(await req("PUT", "/active-rule-set", { ruleSetId: id })).toEqual([404, { error: "not_found" }]);
      expect(await req("PUT", "/rules", { ruleSetId: id, baseVersion: 1, rows: [] })).toEqual([404, { error: "rule_set_not_found" }]);
    }
    expect((await req("GET", "/rule-sets"))[1].ruleSets.map((r: { name: string }) => r.name)).toEqual(["Bộ rule 1"]);
    actor = 2;
    expect((await req("GET", "/rule-sets"))[1]).toEqual(before);
    expect(jira.stats()).toMatchObject({ calls: 0, myselfCalls: 0, worklogReads: 0 });
  });

  it("bộ hợp lệ lớn nhất + ruleSetId + instruction 4000 ký tự 4 byte vẫn dưới maxValidRuleSetBodyBytes (trần = gấp đôi)", () => {
    const L = 50;
    const W = "😀";
    const fill = (chars: number) => W.repeat(chars);
    const ticket = `A${"B".repeat(254)}-${"1".repeat(18)}`;
    const rows = Array.from({ length: L }, () => ({
      project: fill(100),
      kind: "B",
      defaultLogTicket: ticket,
      workTypeTickets: Array.from({ length: 20 }, () => ({ workType: fill(100), ticket })),
      signals: { jiraPrefixes: Array.from({ length: 20 }, () => `P${"X".repeat(49)}`), repos: Array.from({ length: 20 }, () => fill(200)), keywords: Array.from({ length: 20 }, () => fill(100)) },
    }));
    const json = JSON.stringify({ ruleSetId: Number.MAX_SAFE_INTEGER, baseVersion: Number.MAX_SAFE_INTEGER, rows, instruction: fill(4000) });
    expect(new TextEncoder().encode(json).byteLength).toBeLessThanOrEqual(maxValidRuleSetBodyBytes());
    expect(MAX_RULES_BODY_BYTES).toBe(2 * maxValidRuleSetBodyBytes());
  });
});

describe("100 D-6 share bộ rule, bộ được share, copy (AC-10)", () => {
  const T0 = "2026-12-11T03:00:00.000Z";
  const T1 = "2026-12-11T04:30:00.000Z";
  const MAI = 42;
  const AN = 43;
  const ROW = { project: "Core API", kind: "A", defaultLogTicket: null, workTypeTickets: [], signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] } };
  const req = async (method: string, path: string, body?: unknown): Promise<[number, any]> => {
    const res = await call(method, path, body);
    expect(res.headers.get("cache-control"), `${method} ${path}`).toContain("no-store");
    const text = await res.text();
    return [res.status, text === "" ? undefined : JSON.parse(text)];
  };
  const as = (userId: number) => {
    actor = userId;
  };
  /** Bộ 1 của mai với hai phiên bản (phiên bản 2 có instruction). */
  const seed = async (): Promise<number> => {
    as(MAI);
    const [, v1] = await req("PUT", "/rules", { baseVersion: null, rows: [ROW] });
    await req("PUT", "/rules", { baseVersion: 1, rows: [ROW], instruction: "Họp: log vào ticket họp" });
    return v1.ruleSet.id as number;
  };
  const SHARED = (id: number, sharedAt = T0) => ({ id, name: "Bộ rule 1", ownerName: `user${MAI}`, version: 2, sharedAt, projectCount: 1 });
  beforeEach(() => fx.clock.set(T0));

  it("GET /rule-sets/:id/share: chưa share → share null, preview đúng khoá; :id sai / query → 400; bộ người khác → 404", async () => {
    const id = await seed();
    const [status, body] = await req("GET", `/rule-sets/${id}/share`);
    expect(status).toBe(200);
    expect(Object.keys(body)).toEqual(["share", "outdated", "preview"]);
    expect(body).toEqual({ share: null, outdated: false, preview: { ...SHARED(id), rows: [expect.objectContaining({ project: "Core API" })], instruction: "Họp: log vào ticket họp" } });
    expect(Object.keys(body.preview)).toEqual(["id", "name", "ownerName", "version", "sharedAt", "projectCount", "rows", "instruction"]);
    for (const bad of ["0", "abc", "01", "-1"]) expect(await req("GET", `/rule-sets/${bad}/share`), bad).toEqual([400, { error: "invalid_input" }]);
    expect(await req("GET", `/rule-sets/${id}/share?x=1`)).toEqual([400, { error: "invalid_input" }]);
    as(AN);
    expect(await req("GET", `/rule-sets/${id}/share`)).toEqual([404, { error: "not_found" }]);
    expect(await req("GET", "/rule-sets/999/share")).toEqual([404, { error: "not_found" }]);
  });

  it("PUT /rule-sets/:id/share: schema strict; share → 200 changed; lặp → changed false; phiên bản khác → 409 version_conflict; bộ người khác → 404", async () => {
    const id = await seed();
    for (const bad of [{}, { version: 0 }, { version: "2" }, { version: 2.5 }, { version: 2, name: "x" }]) expect(await req("PUT", `/rule-sets/${id}/share`, bad), JSON.stringify(bad)).toEqual([400, { error: "invalid_input" }]);
    expect(await req("PUT", `/rule-sets/${id}/share`, `{"version":2,"pad":"${"x".repeat(64 * 1024)}"}`)).toEqual([400, { error: "invalid_input" }]);
    expect(await req("PUT", `/rule-sets/${id}/share`, { version: 1 })).toEqual([409, { error: "version_conflict", current: { version: 2, savedAt: T0 } }]);
    const [status, body] = await req("PUT", `/rule-sets/${id}/share`, { version: 2 });
    expect([status, body]).toEqual([200, { changed: true, share: { version: 2, name: "Bộ rule 1", sharedAt: T0 } }]);
    expect(Object.keys(body.share)).toEqual(["version", "name", "sharedAt"]);
    fx.clock.set(T1);
    expect(await req("PUT", `/rule-sets/${id}/share`, { version: 2 })).toEqual([200, { changed: false, share: { version: 2, name: "Bộ rule 1", sharedAt: T0 } }]);
    expect((await req("GET", `/rule-sets/${id}/share`))[1]).toMatchObject({ share: { version: 2, name: "Bộ rule 1", sharedAt: T0 }, outdated: false, preview: { sharedAt: T0 } });
    as(AN);
    expect(await req("PUT", `/rule-sets/${id}/share`, { version: 2 })).toEqual([404, { error: "not_found" }]);
    as(MAI);
    const [, made] = await req("POST", "/rule-sets", { name: "Bộ trống" });
    expect(await req("PUT", `/rule-sets/${made.ruleSet.id}/share`, { version: 1 })).toEqual([409, { error: "version_conflict", current: null }]);
  });

  it("DELETE /rule-sets/:id/share: 204 cả khi chưa share; thân lạ → 400; bộ người khác → 404", async () => {
    const id = await seed();
    await req("PUT", `/rule-sets/${id}/share`, { version: 2 });
    expect(await req("DELETE", `/rule-sets/${id}/share`, { x: 1 })).toEqual([400, { error: "invalid_input" }]);
    as(AN);
    expect(await req("DELETE", `/rule-sets/${id}/share`)).toEqual([404, { error: "not_found" }]);
    as(MAI);
    expect(await req("DELETE", `/rule-sets/${id}/share`)).toEqual([204, undefined]);
    expect(await req("DELETE", `/rule-sets/${id}/share`, {})).toEqual([204, undefined]);
    expect((await req("GET", `/rule-sets/${id}/share`))[1]).toMatchObject({ share: null, outdated: false });
  });

  it("GET /shared-rule-sets, /shared-rule-sets/:id: chỉ các khoá D-6, không bộ của chính mình; chủ không đủ điều kiện → ẩn", async () => {
    const id = await seed();
    await req("PUT", `/rule-sets/${id}/share`, { version: 2 });
    expect(await req("GET", "/shared-rule-sets")).toEqual([200, { sharedRuleSets: [] }]);
    expect(await req("GET", `/shared-rule-sets/${id}`)).toEqual([404, { error: "not_found" }]);
    as(AN);
    const [, list] = await req("GET", "/shared-rule-sets");
    expect(list).toEqual({ sharedRuleSets: [SHARED(id)] });
    expect(Object.keys(list.sharedRuleSets[0])).toEqual(["id", "name", "ownerName", "version", "sharedAt", "projectCount"]);
    expect(await req("GET", "/shared-rule-sets?x=1")).toEqual([400, { error: "invalid_input" }]);
    const [, detail] = await req("GET", `/shared-rule-sets/${id}`);
    expect(Object.keys(detail)).toEqual(["sharedRuleSet"]);
    expect(detail.sharedRuleSet).toEqual({ ...SHARED(id), rows: [expect.objectContaining({ project: "Core API" })], instruction: "Họp: log vào ticket họp" });
    expect(JSON.stringify(detail)).not.toMatch(/userId|ownerUserId|savedAt|email|active/);
    expect(await req("GET", `/shared-rule-sets/${id}?x=1`)).toEqual([400, { error: "invalid_input" }]);
    expect(await req("GET", "/shared-rule-sets/abc")).toEqual([400, { error: "invalid_input" }]);
    ineligibleOwners.add(MAI);
    expect(await req("GET", "/shared-rule-sets")).toEqual([200, { sharedRuleSets: [] }]);
    expect(await req("GET", `/shared-rule-sets/${id}`)).toEqual([404, { error: "not_found" }]);
  });

  it("POST /shared-rule-sets/:id/copy: 201 tóm tắt 094; schema strict; lỗi đúng status và thân", async () => {
    const id = await seed();
    await req("PUT", `/rule-sets/${id}/share`, { version: 2 });
    as(AN);
    for (const bad of [{ version: 2 }, { name: "x" }, { version: 0, name: "x" }, { version: 2, name: 3 }, { version: 2, name: "x", y: 1 }, { version: 2, name: "x".repeat(1001) }]) {
      expect(await req("POST", `/shared-rule-sets/${id}/copy`, bad), JSON.stringify(bad)).toEqual([400, { error: "invalid_input" }]);
    }
    expect(await req("POST", `/shared-rule-sets/${id}/copy`, `{"version":2,"name":"x","pad":"${"x".repeat(64 * 1024)}"}`)).toEqual([400, { error: "invalid_input" }]);
    expect(await req("POST", `/shared-rule-sets/${id}/copy`, { version: 2, name: "  " })).toEqual([400, { error: "invalid_name", code: "required" }]);
    expect(await req("POST", "/shared-rule-sets/999/copy", { version: 2, name: "Bộ của an" })).toEqual([404, { error: "not_found" }]);
    expect(await req("POST", `/shared-rule-sets/${id}/copy`, { version: 1, name: "Bộ của an" })).toEqual([409, { error: "share_changed", current: { version: 2, name: "Bộ rule 1", sharedAt: T0 } }]);
    const [status, body] = await req("POST", `/shared-rule-sets/${id}/copy`, { version: 2, name: "Bộ rule 1" });
    expect([status, body]).toEqual([201, { ruleSet: { id: expect.any(Number), name: "Bộ rule 1", active: true, version: 1, savedAt: T0 } }]);
    expect(Object.keys(body.ruleSet)).toEqual(["id", "name", "active", "version", "savedAt"]);
    expect(await req("POST", `/shared-rule-sets/${id}/copy`, { version: 2, name: "bộ rule 1" })).toEqual([409, { error: "duplicate_name" }]);
    for (let i = 2; i <= 10; i++) await req("POST", "/rule-sets", { name: `Bộ ${i}` });
    expect(await req("POST", `/shared-rule-sets/${id}/copy`, { version: 2, name: "Bộ 11" })).toEqual([409, { error: "too_many_rule_sets", max: 10 }]);
    as(MAI);
    expect(await req("POST", `/shared-rule-sets/${id}/copy`, { version: 2, name: "Bộ khác" })).toEqual([404, { error: "not_found" }]);
  });
});

describe("099 D-7 GET /edit-examples, DELETE /edit-examples/:id (AC-11)", () => {
  const T0 = "2026-12-11T03:00:00.000Z";
  const ROW = { project: "Core API", kind: "A", defaultLogTicket: "CORE-1", workTypeTickets: [], signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] } };
  const req = async (method: string, path: string, body?: unknown): Promise<[number, any]> => {
    const res = await call(method, path, body);
    expect(res.headers.get("cache-control"), `${method} ${path}`).toContain("no-store");
    const text = await res.text();
    return [res.status, text === "" ? undefined : JSON.parse(text)];
  };
  const example = (ruleSetId: number, ruleVersion: number, createdAt: string) => ({
    ruleSetId,
    ruleVersion,
    userText: "fix bug CORE-7 1 tiếng",
    aiEntry: { logTicket: "CORE-1", workRef: null, durationMinutes: 60, description: "Fix bug" },
    logged: { date: "2026-12-10" as VnDate, logTicket: "CORE-1", workRef: "CORE-7", durationMinutes: 60, description: "Fix bug đăng nhập" },
    createdAt,
  });
  beforeEach(() => fx.clock.set(T0));

  it("GET: query sai → 400; bộ không có/của người khác/đã xoá → 404; DTO đúng khoá, mới → cũ, usable theo phiên bản mới nhất", async () => {
    as(7);
    const [, v1] = await req("PUT", "/rules", { baseVersion: null, rows: [ROW] });
    const setId: number = v1.ruleSet.id;
    for (const q of ["", "?x=1", `?ruleSetId=${setId}&x=1`, `?ruleSetId=${setId}&ruleSetId=${setId}`, "?ruleSetId=0", "?ruleSetId=01", "?ruleSetId=abc", "?ruleSetId=1.5"]) {
      expect(await req("GET", `/edit-examples${q}`), q).toEqual([400, { error: "invalid_input" }]);
    }
    expect(await req("GET", `/edit-examples?ruleSetId=${setId}`)).toEqual([200, { max: 50, perPrompt: 10, examples: [] }]);
    const a = editExamples.add(7, example(setId, 1, "2026-12-10T02:00:00.000Z"), null);
    const b = editExamples.add(7, example(setId, 1, "2026-12-10T17:05:00.000Z"), null);
    const [status, body] = await req("GET", `/edit-examples?ruleSetId=${setId}`);
    expect(status).toBe(200);
    expect(body.examples.map((e: { id: number }) => e.id)).toEqual([b, a]);
    expect(Object.keys(body.examples[0])).toEqual(["id", "createdAt", "createdTime", "date", "message", "aiDraft", "logged", "changed", "usable"]);
    expect(body.examples[0]).toEqual({
      id: b,
      createdAt: "2026-12-10T17:05:00.000Z",
      createdTime: "00:05 11/12/2026",
      date: "2026-12-10",
      message: "fix bug CORE-7 1 tiếng",
      aiDraft: { logTicket: "CORE-1", workRef: null, durationMinutes: 60, description: "Fix bug" },
      logged: { logTicket: "CORE-1", workRef: "CORE-7", durationMinutes: 60, description: "Fix bug đăng nhập" },
      changed: ["workRef", "description"],
      usable: true,
    });
    // Đổi ticket mặc định ở phiên bản 2 → ví dụ phiên bản 1 không dùng được.
    await req("PUT", "/rules", { baseVersion: 1, rows: [{ ...ROW, defaultLogTicket: "CORE-2" }] });
    const [, after] = await req("GET", `/edit-examples?ruleSetId=${setId}`);
    expect(after.examples.map((e: { usable: boolean }) => e.usable)).toEqual([false, false]);
    as(8);
    expect(await req("GET", `/edit-examples?ruleSetId=${setId}`)).toEqual([404, { error: "not_found" }]);
    expect(await req("GET", "/edit-examples?ruleSetId=999")).toEqual([404, { error: "not_found" }]);
    as(7);
    const [, made] = await req("POST", "/rule-sets", { name: "Phụ" });
    expect(await req("GET", `/edit-examples?ruleSetId=${made.ruleSet.id}`)).toEqual([200, { max: 50, perPrompt: 10, examples: [] }]);
    await req("DELETE", `/rule-sets/${made.ruleSet.id}`);
    expect(await req("GET", `/edit-examples?ruleSetId=${made.ruleSet.id}`)).toEqual([404, { error: "not_found" }]);
  });

  it("DELETE: không thân hoặc {} → 200 deleted; của người khác / không có → 404 (ví dụ còn nguyên); :id sai / thân lạ → 400", async () => {
    as(7);
    const [, v1] = await req("PUT", "/rules", { baseVersion: null, rows: [ROW] });
    const a = editExamples.add(7, example(v1.ruleSet.id, 1, "2026-12-10T02:00:00.000Z"), null);
    const b = editExamples.add(7, example(v1.ruleSet.id, 1, "2026-12-10T03:00:00.000Z"), null);
    for (const bad of ["0", "abc", "01", "-1", "1.5"]) expect(await req("DELETE", `/edit-examples/${bad}`), bad).toEqual([400, { error: "invalid_input" }]);
    expect(await req("DELETE", `/edit-examples/${a}`, { x: 1 })).toEqual([400, { error: "invalid_input" }]);
    as(8);
    expect(await req("DELETE", `/edit-examples/${a}`)).toEqual([404, { error: "not_found" }]);
    expect(editExamples.countOf(7)).toBe(2);
    as(7);
    expect(await req("DELETE", `/edit-examples/${a}`)).toEqual([200, { deleted: true }]);
    expect(await req("DELETE", `/edit-examples/${a}`)).toEqual([404, { error: "not_found" }]);
    const res = await app.request(`${API}/edit-examples/${b}`, { method: "DELETE" });
    expect(res.status).toBe(200);
    expect(editExamples.countOf(7)).toBe(0);
  });
});

describe("098 D-6 POST /rules/instruction-review (AC-10): không trạng thái, chặn trước khi gọi AI, ánh xạ lỗi", () => {
  const T0 = "2026-12-11T03:00:00.000Z";
  const RULES_INPUT = [
    {
      project: "  Sao Mai  ",
      kind: "B",
      defaultLogTicket: "smlog-1",
      workTypeTickets: [{ workType: "họp", ticket: "smlog-2" }],
      signals: { jiraPrefixes: ["sm"], repos: ["sao-mai/web"], keywords: ["sao mai", "", "sao mai"] },
    },
    { project: "Core API", kind: "A", defaultLogTicket: "", workTypeTickets: [], signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] } },
  ];
  const INSTR_INPUT = "  Comment: [{ticket}] mô tả ngắn\n\nHọp: log vào ticket họp, làm tròn 15 phút  \n";
  const INSTR_V = "Comment: [{ticket}] mô tả ngắn\n\nHọp: log vào ticket họp, làm tròn 15 phút";
  const REVIEW_OK = {
    findings: [
      { kind: "vague", text: "Chưa rõ làm tròn lên hay xuống.", project: null },
      { kind: "table_gap", text: "Dự án này chưa có ticket họp.", project: "core api" },
    ],
    rewrite: "  Họp: log vào ticket họp; làm tròn lên.\n",
  };
  const req = async (method: string, path: string, body?: unknown) => {
    const res = await call(method, path, body);
    expect(res.headers.get("cache-control")).toContain("no-store");
    return [res.status, await res.json()];
  };
  const PATH = "/rules/instruction-review";
  beforeEach(() => fx.clock.set(T0));

  it("200: { instruction (chuẩn hoá), findings (dự án theo tên trong bảng), rewrite }; một lần gọi AI với signal của request; không đọc/ghi bộ rule", async () => {
    reviewAi.steps = [{ ok: true, output: REVIEW_OK, model: "claude-mai", keySource: "user" }];
    expect(await req("POST", PATH, { instruction: INSTR_INPUT, rows: RULES_INPUT })).toEqual([
      200,
      {
        instruction: INSTR_V,
        findings: [
          { kind: "vague", text: "Chưa rõ làm tròn lên hay xuống.", project: null },
          { kind: "table_gap", text: "Dự án này chưa có ticket họp.", project: "Core API" },
        ],
        rewrite: "Họp: log vào ticket họp; làm tròn lên.",
      },
    ]);
    expect(reviewAi.calls).toHaveLength(1);
    expect(reviewAi.calls[0]!.userId).toBe(actor);
    expect(reviewAi.calls[0]!.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(reviewAi.calls[0]!.request.content)).toMatchObject({ instruction: INSTR_V });
    expect(await req("GET", "/rules")).toEqual([200, { ruleSet: null }]);
    expect(await req("GET", "/rule-sets")).toEqual([200, { ruleSets: [] }]);
    expect(lines.filter((l) => l.startsWith("[worklog-ai] "))).toEqual([`[worklog-ai] REVIEW user=${actor} findings=2 rewrite=1 ms=0 key=user`]);
  });

  it("chặn trước khi gọi AI: instruction trống, bảng / instruction sai, thân sai (thiếu khoá, khoá lạ, sai kiểu, JSON hỏng, chuỗi thô quá trần)", async () => {
    expect(await req("POST", PATH, { instruction: "  ", rows: [] })).toEqual([400, { error: "instruction_empty" }]);
    expect(await req("POST", PATH, { instruction: "x".repeat(4001), rows: [] })).toEqual([400, { error: "invalid_rule_set", issues: [{ path: "instruction", code: "too_long" }] }]);
    expect(await req("POST", PATH, { instruction: "Họp", rows: [{ ...RULES_INPUT[0], project: "" }] })).toEqual([
      400,
      { error: "invalid_rule_set", issues: [{ path: "rows.0.project", code: "required" }] },
    ]);
    for (const body of [
      { instruction: "Họp" },
      { rows: [] },
      { instruction: "Họp", rows: [], ruleSetId: 1 },
      { instruction: "Họp", rows: [], baseVersion: null },
      { instruction: 1, rows: [] },
      { instruction: "Họp", rows: [{ ...RULES_INPUT[1], kind: "C" }] },
      { instruction: "x".repeat(MAX_RAW_INSTRUCTION + 1), rows: [] },
      "{ hỏng",
      [],
    ]) {
      expect(await req("POST", PATH, body), JSON.stringify(body).slice(0, 80)).toEqual([400, { error: "invalid_input" }]);
    }
    expect(reviewAi.calls).toHaveLength(0);
    expect(lines.filter((l) => l.startsWith("[worklog-ai] "))).toEqual([]);
  });

  it("thân quá MAX_RULES_BODY_BYTES → 400 invalid_input trước khi parse; không gọi AI", async () => {
    const head = '{"instruction":"Họp","rows":[]';
    const sized = (total: number) => `${head}${" ".repeat(total - Buffer.byteLength(head) - 1)}}`;
    expect(await req("POST", PATH, sized(MAX_RULES_BODY_BYTES + 1))).toEqual([400, { error: "invalid_input" }]);
    expect(reviewAi.calls).toHaveLength(0);
  });

  it.each([
    ["key_not_set", 409, "ai_unavailable"],
    ["key_needs_reentry", 409, "ai_unavailable"],
    ["base_url_not_set", 409, "ai_unavailable"],
    ["base_url_needs_reentry", 409, "ai_unavailable"],
    ["shared_key_off", 409, "ai_unavailable"],
    ["key_rejected", 502, "ai_failed"],
    ["access_denied", 502, "ai_failed"],
    ["timeout", 502, "ai_failed"],
    ["rate_limited", 502, "ai_failed"],
    ["unreachable", 502, "ai_failed"],
    ["bad_output", 502, "ai_failed"],
    ["failed", 502, "ai_failed"],
    ["aborted", 502, "ai_failed"],
  ] as const)("AI trả %s → %i %s", async (reason, status, error) => {
    reviewAi.steps = [{ ok: false, reason }];
    expect(await req("POST", PATH, { instruction: "Họp", rows: [] })).toEqual([status, { error, reason }]);
  });

  it("đầu ra AI sai hình dạng hoặc bản viết lại > 4000 ký tự → 502 ai_failed bad_output", async () => {
    reviewAi.steps = [
      { ok: true, output: { findings: "x" }, model: null, keySource: "user" },
      { ok: true, output: { findings: [], rewrite: "x".repeat(4001) }, model: null, keySource: "user" },
    ];
    expect(await req("POST", PATH, { instruction: "Họp", rows: [] })).toEqual([502, { error: "ai_failed", reason: "bad_output" }]);
    expect(await req("POST", PATH, { instruction: "Họp", rows: [] })).toEqual([502, { error: "ai_failed", reason: "bad_output" }]);
  });
});

describe("113 D-4 description worklog: khoá tuỳ chọn ở GET /worklogs và answer.logged.rows", () => {
  const MAI_AUTHOR = { key: J_MAI.key, name: J_MAI.name };
  const AN_AUTHOR = { key: J_AN.key, name: J_AN.name };
  const DATA = [
    {
      key: "ABC-1",
      summary: "Form đăng nhập",
      worklogs: [
        { id: "10001", author: MAI_AUTHOR, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 7200, comment: "Sửa form đăng nhập sao-mai/web#12" },
        { id: "10002", author: MAI_AUTHOR, started: "2026-12-11T13:00:00.000+0700", timeSpentSeconds: 5400, comment: "  Review PR sao-mai/web#15\r\nvà họp với team <b>QA</b>  " },
        { id: "10005", author: AN_AUTHOR, started: "2026-12-11T11:00:00.000+0700", timeSpentSeconds: 3600, comment: "Ghi chú riêng của an" },
      ],
    },
    {
      key: "OPS-7",
      summary: "Vận hành",
      worklogs: [
        { id: "10003", author: MAI_AUTHOR, started: "2026-12-11T15:00:00.000+0700", timeSpentSeconds: 10800 },
        { id: "10004", author: MAI_AUTHOR, started: "2026-12-11T16:00:00.000+0700", timeSpentSeconds: 1800, comment: "   " },
      ],
    },
  ];
  const connectMai = async () => {
    seed();
    as(7);
    expect((await send("PUT", "/connection", { token: T_MAI }))[0]).toBe(200);
    fx.clock.set("2026-12-11T03:00:00Z");
    lines.length = 0;
    jira.setWorklogs(T_MAI, { issues: DATA });
  };
  const DESC_1 = "Sửa form đăng nhập sao-mai/web#12";
  const DESC_2 = "Review PR sao-mai/web#15\nvà họp với team <b>QA</b>";
  const BASE_KEYS = ["id", "issueKey", "issueSummary", "issueUrl", "startTime", "startedAt", "timeSpentSeconds"];

  it("GET /worklogs: description chỉ có khi khác null; khoá khác như 090; không có comment của người khác; dòng log không chứa description", async () => {
    await connectMai();
    const res = await call("GET", "/worklogs?date=2026-12-11");
    const text = await res.text();
    expect(res.status).toBe(200);
    const body = JSON.parse(text) as { totalSeconds: number; worklogs: Array<Record<string, unknown>> };
    expect(body.totalSeconds).toBe(25_200);
    expect(body.worklogs.map((w) => [w["id"], w["description"]])).toEqual([
      ["10001", DESC_1],
      ["10002", DESC_2],
      ["10003", undefined],
      ["10004", undefined],
    ]);
    expect(body.worklogs.map((w) => Object.keys(w).sort())).toEqual([[...BASE_KEYS, "description"].sort(), [...BASE_KEYS, "description"].sort(), BASE_KEYS, BASE_KEYS]);
    expect(text).not.toContain("Ghi chú riêng của an");
    expect(text).not.toContain('"comment"');
    expect(lines).toEqual(["[jira] WORKLOG_READ by=7 days=1 result=ok requests=3 ms=0 issues=2 worklogs=5 mine=4"]);
    expect(jira.stats().worklogReads).toBe(1);
  });

  it("POST /chat/messages câu worklogs: answer.logged.rows mang description tuỳ chọn, chữ câu trả lời không có; GET /chat (ảnh chụp) như vậy, không đọc lại Jira", async () => {
    await connectMai();
    draftAi.steps.push({
      ok: true,
      keySource: "user",
      model: "m",
      output: { kind: "question", message: "x", operations: [], question: { type: "worklogs", from: "2026-12-11", to: "2026-12-11", ticket: null, project: null } },
    });
    const res = await call("POST", "/chat/messages", { text: "Hôm nay tôi log những gì?", boardDate: "2026-12-11" });
    const text = await res.text();
    expect(res.status).toBe(200);
    const ai = (JSON.parse(text) as { messages: Array<{ text: string; answer: { logged: { rows: Array<Record<string, unknown>> } } }> }).messages[1]!;
    const rows = ai.answer.logged.rows;
    expect(rows.map((r) => [r["issueKey"], r["startTime"], r["description"]])).toEqual([
      ["ABC-1", "09:00", DESC_1],
      ["ABC-1", "13:00", DESC_2],
      ["OPS-7", "15:00", undefined],
      ["OPS-7", "16:00", undefined],
    ]);
    expect(rows.map((r) => "description" in r)).toEqual([true, true, false, false]);
    expect(ai.text).not.toMatch(/Sửa form đăng nhập|Review PR/);
    expect(text).not.toContain("Ghi chú riêng của an");
    const reads = jira.stats().worklogReads;
    const chat = await (await call("GET", "/chat")).text();
    expect(JSON.parse(chat).messages[1]).toEqual(ai);
    expect(chat).not.toContain("Ghi chú riêng của an");
    expect(jira.stats().worklogReads).toBe(reads);
  });
});

describe("095 D-11 /chat, /drafts (AC-11, AC-13)", () => {
  // Đồng hồ của fixture: hôm nay theo giờ VN.
  const today = () => {
    const d = new Date(fx.clock.now().getTime() + 7 * 3_600_000);
    return d.toISOString().slice(0, 10);
  };
  const entry = (over: Record<string, unknown> = {}) => ({ id: null, logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "Sửa form", ...over });

  it("GET /chat: ai + ruleSet + messages; query lạ → invalid_input; no-store; không gọi AI, không đọc Jira", async () => {
    const res = await call("GET", "/chat");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ai: "ready", ruleSet: null, messages: [] });
    draftAi.status = "key_not_set";
    expect(await reply(await call("GET", "/chat"))).toEqual([200, { ai: "key_not_set", ruleSet: null, messages: [] }]);
    expect(await reply(await call("GET", "/chat?x=1"))).toEqual([400, { error: "invalid_input" }]);
    expect(draftAi.calls).toBe(0);
    expect(jira.stats().worklogReads).toBe(0);
  });

  it("POST /chat/messages: lượt operations → 200 { messages, focusDate, changedDates }; GET /drafts thấy dòng (fromAi, không aiOrigin); GET /chat thấy hai tin", async () => {
    const d = today();
    draftAi.steps.push({ ok: true, keySource: "user", model: "m", output: { kind: "operations", message: "Đã ghi.", operations: [{ op: "add", entryId: null, entry: { date: d, dateQuote: "hôm nay", logTicket: "SM-1", workRef: null, durationMinutes: 90, description: "Sửa form" } }] } });
    const res = await call("POST", "/chat/messages", { text: "hôm nay sửa form SM-1 1h30", boardDate: d });
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body).toMatchObject({ focusDate: d, changedDates: [d], messages: [{ role: "user" }, { role: "assistant", kind: "operations", focusDate: d, table: { rows: [{ change: "added" }] } }] });
    const [status, day] = await reply(await call("GET", `/drafts?date=${d}`));
    expect(status).toBe(200);
    expect(day).toMatchObject({ date: d, today: d, version: 1, entries: [{ logTicket: "SM-1", durationMinutes: 90, ticketSource: "user", fromAi: true }] });
    expect(JSON.stringify(day)).not.toContain("aiOrigin");
    expect(Object.keys((day as { entries: object[] }).entries[0] ?? {}).sort()).toEqual(["date", "description", "durationMinutes", "fromAi", "id", "logTicket", "ticketSource", "workRef"]);
    expect(((await (await call("GET", "/chat")).json()) as { messages: unknown[] }).messages).toHaveLength(2);
    expect(lines.filter((l) => l.startsWith("[worklog-ai] "))).toEqual(["[worklog-ai] TURN user=42 kind=operations ops=1 ex=0 ms=0 key=user"]);
  });

  it("101 AC-11: tin câu hỏi có answer (type, status, reason, link, range, logged), chữ của code, không chữ AI; tin kiểu 095 không có answer", async () => {
    const d = today();
    const q = (type: string, extra: Record<string, unknown> = {}) => ({
      ok: true as const,
      keySource: "user" as const,
      model: "m",
      output: { kind: "question", message: "Bạn đã log 99h", operations: [], question: { type, from: d, to: d, ticket: null, project: null, ...extra } },
    });
    draftAi.steps.push(q("worklogs"), q("rule", { project: "Sao Mai" }), { ok: true, keySource: "user", model: "m", output: { kind: "off_topic", message: "x", operations: [] } });
    const [s1, b1] = await reply(await call("POST", "/chat/messages", { text: "hôm nay tôi log bao nhiêu?", boardDate: d }));
    expect(s1).toBe(200);
    expect(b1).toMatchObject({ focusDate: null, changedDates: [] });
    const ai1 = (b1 as { messages: Array<Record<string, unknown>> }).messages[1];
    expect(ai1).toMatchObject({
      role: "assistant",
      kind: "question",
      focusDate: null,
      text: "Admin chưa đặt địa chỉ Jira nên chưa đọc được worklog. Báo admin.",
      answer: { type: "worklogs", status: "jira_unavailable", reason: "jira_url_not_set", link: null, range: { from: d, to: d }, logged: null },
    });
    expect(Object.keys(ai1 ?? {}).sort()).toEqual(["answer", "createdAt", "createdTime", "focusDate", "id", "kind", "role", "text"]);
    const [, b2] = await reply(await call("POST", "/chat/messages", { text: "Sao Mai log vào đâu?", boardDate: d }));
    expect((b2 as { messages: unknown[] }).messages[1]).toMatchObject({ text: "Bạn chưa có bộ rule log work đang dùng.", answer: { type: "rule", status: "no_rule_set", link: "rules", range: null, logged: null } });
    const [, b3] = await reply(await call("POST", "/chat/messages", { text: "thời tiết?", boardDate: d }));
    expect(Object.keys((b3 as { messages: object[] }).messages[1] ?? {})).not.toContain("answer");
    const chat = await (await call("GET", "/chat")).text();
    expect(chat).not.toContain("99h");
    expect(chat).not.toContain("aiOrigin");
    expect(JSON.parse(chat).messages[1]).toEqual(ai1);
    expect(lines.filter((l) => l.startsWith("[worklog-ai] "))).toEqual([
      "[worklog-ai] TURN user=42 kind=question q=worklogs status=jira_unavailable ex=0 ms=0 key=user",
      "[worklog-ai] TURN user=42 kind=question q=rule status=no_rule_set ex=0 ms=0 key=user",
      "[worklog-ai] TURN user=42 kind=off_topic ops=0 ex=0 ms=0 key=user",
    ]);
    expect(jira.stats().worklogReads).toBe(0);
  });

  it("POST /chat/messages: mã lỗi và status (invalid_input, message_too_long, invalid_date, ai_unavailable, ai_failed, future_date, too_many_entries)", async () => {
    const d = today();
    expect(await reply(await call("POST", "/chat/messages", { text: "x", boardDate: d, userId: 1 }))).toEqual([400, { error: "invalid_input" }]);
    expect(await reply(await call("POST", "/chat/messages", { text: 1, boardDate: d }))).toEqual([400, { error: "invalid_input" }]);
    expect(await reply(await call("POST", "/chat/messages", { text: "  ", boardDate: d }))).toEqual([400, { error: "invalid_input" }]);
    expect(await reply(await call("POST", "/chat/messages", { text: "x".repeat(MAX_RAW_CHAT_TEXT + 1), boardDate: d }))).toEqual([400, { error: "invalid_input" }]);
    expect(await reply(await call("POST", "/chat/messages", { text: "x".repeat(2001), boardDate: d }))).toEqual([400, { error: "message_too_long", max: 2000 }]);
    expect(await reply(await call("POST", "/chat/messages", { text: "x", boardDate: "2099-01-01" }))).toEqual([400, { error: "invalid_date" }]);
    expect(draftAi.calls).toBe(0);
    draftAi.status = "base_url_not_set";
    expect(await reply(await call("POST", "/chat/messages", { text: "x", boardDate: d }))).toEqual([409, { error: "ai_unavailable", reason: "base_url_not_set" }]);
    expect(draftAi.calls).toBe(0);
    // (115) Tính năng ngoài phạm vi key chung: 409 như lý do key; GET /chat trả ai = "shared_key_off".
    draftAi.status = "shared_key_off";
    expect(await reply(await call("POST", "/chat/messages", { text: "x", boardDate: d }))).toEqual([409, { error: "ai_unavailable", reason: "shared_key_off" }]);
    expect(await reply(await call("GET", "/chat"))).toMatchObject([200, { ai: "shared_key_off" }]);
    expect(draftAi.calls).toBe(0);
    draftAi.status = "ready";
    draftAi.steps.push({ ok: false, reason: "key_rejected" }, { ok: true, keySource: "user", model: "m", output: { nope: 1 } });
    expect(await reply(await call("POST", "/chat/messages", { text: "x", boardDate: d }))).toEqual([502, { error: "ai_failed", reason: "key_rejected" }]);
    expect(await reply(await call("POST", "/chat/messages", { text: "x", boardDate: d }))).toEqual([502, { error: "ai_failed", reason: "bad_output" }]);
    draftAi.steps.push({ ok: true, keySource: "user", model: "m", output: { kind: "operations", message: "", operations: [{ op: "add", entryId: null, entry: { date: "2099-01-01", logTicket: null, workRef: null, durationMinutes: 60, description: "a" } }] } });
    expect(await reply(await call("POST", "/chat/messages", { text: "x", boardDate: d }))).toEqual([422, { error: "future_date", dates: ["2099-01-01"] }]);
    await call("PUT", `/drafts/${d}`, { baseVersion: 0, entries: Array.from({ length: 30 }, () => entry()) });
    draftAi.steps.push({ ok: true, keySource: "user", model: "m", output: { kind: "operations", message: "", operations: [{ op: "add", entryId: null, entry: { date: d, logTicket: null, workRef: null, durationMinutes: 60, description: "a" } }] } });
    expect(await reply(await call("POST", "/chat/messages", { text: "x", boardDate: d }))).toEqual([422, { error: "too_many_entries", date: d, max: 30 }]);
  });

  it("POST /chat/messages và /chat/new: thân quá trần byte → 400 invalid_input; không Content-Type JSON → 415", async () => {
    expect(await reply(await call("POST", "/chat/messages", JSON.stringify({ text: "x", boardDate: today(), pad: "y".repeat(MAX_CHAT_MESSAGE_BODY_BYTES) })))).toEqual([400, { error: "invalid_input" }]);
    expect(await reply(await call("POST", "/chat/new", JSON.stringify({ pad: "y".repeat(MAX_EMPTY_BODY_BYTES) })))).toEqual([400, { error: "invalid_input" }]);
    expect((await app.request(`${API}/chat/messages`, { method: "POST", body: JSON.stringify({ text: "x", boardDate: today() }) })).status).toBe(415);
    expect(draftAi.calls).toBe(0);
  });

  it("POST /chat/new: {} → { messages: [] }, luồng cũ đóng; thân khác → invalid_input", async () => {
    draftAi.steps.push({ ok: true, keySource: "user", model: "m", output: { kind: "clarify", message: "?", operations: [] } });
    await call("POST", "/chat/messages", { text: "x", boardDate: today() });
    expect(await reply(await call("POST", "/chat/new", { a: 1 }))).toEqual([400, { error: "invalid_input" }]);
    expect(await reply(await call("POST", "/chat/new", {}))).toEqual([200, { messages: [] }]);
    expect(((await (await call("GET", "/chat")).json()) as { messages: unknown[] }).messages).toEqual([]);
  });

  it("GET /drafts: thiếu date, khoá lạ, lặp → invalid_input; ngày sai/tương lai → invalid_date", async () => {
    expect(await reply(await call("GET", "/drafts"))).toEqual([400, { error: "invalid_input" }]);
    expect(await reply(await call("GET", `/drafts?date=${today()}&x=1`))).toEqual([400, { error: "invalid_input" }]);
    expect(await reply(await call("GET", `/drafts?date=${today()}&date=${today()}`))).toEqual([400, { error: "invalid_input" }]);
    expect(await reply(await call("GET", "/drafts?date=2099-01-01"))).toEqual([400, { error: "invalid_date" }]);
    expect(await reply(await call("GET", `/drafts?date=${today()}`))).toEqual([200, { date: today(), today: today(), version: 0, entries: [] }]);
  });

  it("192 AC-32 GET /drafts/pending: ngày còn nháp trong 31 ngày, mới nhất trước, chỉ của người gọi; tham số lạ → invalid_input", async () => {
    const back = (n: number) => new Date(Date.parse(`${today()}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
    expect(await reply(await call("GET", "/drafts/pending"))).toEqual([200, { today: today(), days: [] }]);
    for (const [n, entries] of [[0, [entry({ durationMinutes: 60 }), entry({ durationMinutes: null })]], [30, [entry({ durationMinutes: 30 })]], [31, [entry()]]] as const) await call("PUT", `/drafts/${back(n)}`, { baseVersion: 0, entries });
    expect(await reply(await call("GET", "/drafts/pending"))).toEqual([200, { today: today(), days: [{ date: today(), lines: 2, minutes: 60 }, { date: back(30), lines: 1, minutes: 30 }] }]);
    expect(await reply(await call("GET", "/drafts/pending?x=1"))).toEqual([400, { error: "invalid_input" }]);
  });

  it("PUT /drafts/:date: 200 { changed, date, today, version, entries }; version_conflict; invalid_draft; invalid_date; thân sai → invalid_input", async () => {
    const d = today();
    const [s1, b1] = await reply(await call("PUT", `/drafts/${d}`, { baseVersion: 0, entries: [entry({ logTicket: "sm-1" })] }));
    expect(s1).toBe(200);
    expect(b1).toMatchObject({ changed: true, date: d, today: d, version: 1, entries: [{ logTicket: "SM-1", ticketSource: "user", fromAi: false }] });
    expect(await reply(await call("PUT", `/drafts/${d}`, { baseVersion: 0, entries: [] }))).toEqual([409, { error: "version_conflict", current: { version: 1 } }]);
    expect(await reply(await call("PUT", `/drafts/${d}`, { baseVersion: 1, entries: [entry({ durationMinutes: 1441 })] }))).toEqual([400, { error: "invalid_draft", issues: [{ path: "entries.0.durationMinutes", code: "invalid_duration" }] }]);
    expect(await reply(await call("PUT", "/drafts/2099-01-01", { baseVersion: 0, entries: [] }))).toEqual([400, { error: "invalid_date" }]);
    for (const bad of [{ baseVersion: 1 }, { baseVersion: -1, entries: [] }, { baseVersion: 1, entries: [], userId: 1 }, { baseVersion: 1, entries: [{ ...entry(), aiOrigin: {} }] }, { baseVersion: 1, entries: [entry({ id: 0 })] }, { baseVersion: 1, entries: [entry({ description: null })] }]) {
      expect(await reply(await call("PUT", `/drafts/${d}`, bad))).toEqual([400, { error: "invalid_input" }]);
    }
    expect(await reply(await call("PUT", `/drafts/${d}`, JSON.stringify({ baseVersion: 1, entries: [], pad: "y".repeat(MAX_DRAFT_DAY_BODY_BYTES) })))).toEqual([400, { error: "invalid_input" }]);
  });

  it("PUT /drafts/:date trần thô: hơi quá giới hạn vẫn tới domain (too_many_entries, too_long); quá trần thô → invalid_input; thân thô lớn nhất lọt trần byte", async () => {
    const d = today();
    const put = async (entries: unknown[]) => reply(await call("PUT", `/drafts/${d}`, { baseVersion: 0, entries }));
    expect(MAX_RAW_DRAFT_ENTRIES).toBe(40);
    expect(MAX_RAW_DRAFT_DESCRIPTION).toBe(2000);
    expect(MAX_DRAFT_DAY_BODY_BYTES).toBeLessThan(1_000_000);
    expect(await put(Array.from({ length: 31 }, () => entry()))).toEqual([400, { error: "invalid_draft", issues: [{ path: "entries", code: "too_many_entries" }] }]);
    expect(await put(Array.from({ length: MAX_RAW_DRAFT_ENTRIES }, () => entry()))).toEqual([400, { error: "invalid_draft", issues: [{ path: "entries", code: "too_many_entries" }] }]);
    expect(await put(Array.from({ length: MAX_RAW_DRAFT_ENTRIES + 1 }, () => entry()))).toEqual([400, { error: "invalid_input" }]);
    for (const description of ["a".repeat(1001), "a".repeat(MAX_RAW_DRAFT_DESCRIPTION)]) {
      expect(await put([entry({ description })])).toEqual([400, { error: "invalid_draft", issues: [{ path: "entries.0.description", code: "too_long" }] }]);
    }
    expect(await put([entry({ description: "a".repeat(MAX_RAW_DRAFT_DESCRIPTION + 1) })])).toEqual([400, { error: "invalid_input" }]);
    expect(await put([entry({ workRef: "r".repeat(MAX_RAW_DRAFT_WORK_REF + 1) })])).toEqual([400, { error: "invalid_input" }]);
    // Thân thô lớn nhất (mọi chuỗi đủ trần, ký tự điều khiển escape 6 byte) vẫn lọt trần byte và tới domain.
    const C = "\u0001";
    const worst = Array.from({ length: MAX_RAW_DRAFT_ENTRIES }, () => entry({ id: Number.MAX_SAFE_INTEGER, logTicket: C.repeat(MAX_RAW_DRAFT_TICKET), workRef: C.repeat(MAX_RAW_DRAFT_WORK_REF), durationMinutes: -1.2345678901234567e-300, description: C.repeat(MAX_RAW_DRAFT_DESCRIPTION) }));
    const body = JSON.stringify({ baseVersion: Number.MAX_SAFE_INTEGER, entries: worst });
    expect(new TextEncoder().encode(body).length).toBeLessThanOrEqual(MAX_DRAFT_DAY_BODY_BYTES);
    const [status, res] = await reply(await call("PUT", `/drafts/${d}`, body));
    expect(status).not.toBe(413);
    expect(res).not.toEqual({ error: "invalid_input" });
  });

  it("202 AC-1, AC-5, AC-10, AC-11 POST /drafts/move: chuyển; cùng ngày → không đổi (205); mã lỗi; dateGuessed chỉ có khi đang đoán, tin chat không có lời báo; PUT không nhận khoá này", async () => {
    const d = today();
    const before = new Date(Date.parse(`${d}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    const line = (dateQuote: string | null) => ({ op: "add", entryId: null, entry: { date: d, dateQuote, logTicket: "SM-1", workRef: null, durationMinutes: 30, description: "a" } });
    draftAi.steps.push({ ok: true, keySource: "user", model: "m", output: { kind: "operations", message: "Đã ghi.", operations: [line(null), line(null), line("hôm nay")] } });
    const sent = (await (await call("POST", "/chat/messages", { text: "họp, review; hôm nay sửa form", boardDate: d })).json()) as { messages: Array<Record<string, unknown>> };
    expect(Object.keys(sent.messages[1]!).sort()).toEqual(["createdAt", "createdTime", "focusDate", "id", "kind", "role", "table", "text"]);
    const day = async (date: string) => ((await (await call("GET", `/drafts?date=${date}`)).json()) as { version: number; entries: Array<Record<string, unknown>> });
    expect((await day(d)).entries.map((e) => [e["id"], e["dateGuessed"], "dateGuessed" in e])).toEqual([[1, true, true], [2, true, true], [3, undefined, false]]);

    const move = async (body: unknown) => reply(await call("POST", "/drafts/move", body));
    expect(await move({ fromDate: d, toDate: d, entryIds: [1] })).toEqual([200, { changed: false, changedDates: [] }]);
    expect(await move({ fromDate: d, toDate: before, entryIds: [2] })).toEqual([200, { changed: true, changedDates: [before, d] }]);
    expect([(await day(d)).version, (await day(before)).version]).toEqual([2, 1]);

    expect(await move({ fromDate: d, toDate: before, entryIds: [2] })).toEqual([409, { error: "draft_changed" }]);
    expect(await move({ fromDate: d, toDate: "2099-01-01", entryIds: [1] })).toEqual([400, { error: "invalid_date" }]);
    const ok = { fromDate: d, toDate: before, entryIds: [1] };
    for (const bad of [{}, { ...ok, entryIds: [] }, { ...ok, entryIds: [1, 1] }, { ...ok, entryIds: [0] }, { ...ok, entryIds: Array.from({ length: 31 }, (_, i) => i + 1) }, { ...ok, userId: 43 }]) {
      expect(await move(bad), JSON.stringify(bad)).toEqual([400, { error: "invalid_input" }]);
    }
    await call("PUT", `/drafts/${before}`, { baseVersion: 1, entries: Array.from({ length: 30 }, () => entry()) });
    expect(await move(ok)).toEqual([422, { error: "too_many_entries", date: before, max: 30 }]);
    actor = 43;
    expect(await move(ok)).toEqual([409, { error: "draft_changed" }]);
    actor = 42;
    expect(await reply(await call("PUT", `/drafts/${d}`, { baseVersion: 2, entries: [{ ...entry(), dateGuessed: true }] }))).toEqual([400, { error: "invalid_input" }]);
  });

  it("nháp và chat theo người: người khác không thấy nháp/tin của 42", async () => {
    const d = today();
    await call("PUT", `/drafts/${d}`, { baseVersion: 0, entries: [entry()] });
    draftAi.steps.push({ ok: true, keySource: "user", model: "m", output: { kind: "clarify", message: "?", operations: [] } });
    await call("POST", "/chat/messages", { text: "x", boardDate: d });
    actor = 43;
    expect(await reply(await call("GET", `/drafts?date=${d}`))).toEqual([200, { date: d, today: d, version: 0, entries: [] }]);
    expect(((await (await call("GET", "/chat")).json()) as { messages: unknown[] }).messages).toEqual([]);
  });
});

describe("096 D-12 GET /log-batch/preview, POST /log-batch (AC-14)", () => {
  const D = "2026-12-11";
  const SECRET = [T_MAI, T_AN, "0123456789abcdef", J_MAI.key, J_MAI.name, J_MAI.displayName, "aiOrigin"];
  const connectMai = async () => {
    seed();
    as(7);
    expect((await send("PUT", "/connection", { token: T_MAI }))[0]).toBe(200);
    fx.clock.set("2026-12-11T03:00:00Z");
    jira.setWorklogs(T_MAI, { issues: [{ key: "SM-1", summary: "Sao Mai dev", worklogs: [] }, { key: "SM-2", summary: "Sao Mai họp", worklogs: [] }] });
    lines.length = 0;
  };
  const entry = (over: Record<string, unknown> = {}) => ({ id: null, logTicket: "SM-1", workRef: null, durationMinutes: 90, description: "Sửa form", ...over });
  const putDraft = async (entries: unknown[]) => {
    const [status, body] = await reply(await call("PUT", `/drafts/${D}`, { baseVersion: 0, entries }));
    expect(status).toBe(200);
    return (body as { entries: Array<{ id: number }> }).entries.map((e) => e.id);
  };
  const go = async (method: string, path: string, body?: unknown) => {
    const res = await call(method, path, body);
    const text = await res.text();
    for (const x of SECRET) expect(text, `${method} ${path} chứa ${x}`).not.toContain(x);
    expect(res.headers.get("cache-control"), `${method} ${path} no-store`).toBe("no-store");
    return [res.status, JSON.parse(text)] as const;
  };

  it("preview: 200 DTO (không myself, không ghi); query thiếu/lạ/lặp → invalid_input; ngày tương lai → invalid_date; chưa kết nối → 409", async () => {
    fx.clock.set("2026-12-11T03:00:00Z");
    expect(await go("GET", `/log-batch/preview?dates=${D}`)).toEqual([409, { error: "jira_url_not_set" }]);
    await connectMai();
    const ids = await putDraft([entry(), entry({ logTicket: "SM-2", durationMinutes: 60, description: "Họp" })]);
    const [status, body] = await go("GET", `/log-batch/preview?dates=${D}`);
    expect(status).toBe(200);
    expect(body).toMatchObject({ today: D, days: [{ date: D, version: 1 }], lines: [{ entryId: ids[0], blocks: [] }, { entryId: ids[1], blocks: [] }] });
    expect(jira.stats()).toMatchObject({ myselfCalls: 1, issueReads: 2, worklogWrites: 0 });
    for (const q of ["", "?dates=", "?x=1", `?dates=${D}&x=1`, `?dates=${D}&dates=${D}`]) {
      expect(await go("GET", `/log-batch/preview${q}`), q).toEqual(q === "?dates=" ? [400, { error: "invalid_date" }] : [400, { error: "invalid_input" }]);
    }
    expect(await go("GET", "/log-batch/preview?dates=2026-12-12")).toEqual([400, { error: "invalid_date" }]);
    expect(await go("GET", `/log-batch/preview?dates=${D},${D}`)).toEqual([400, { error: "invalid_date" }]);
    as(8);
    expect(await go("GET", `/log-batch/preview?dates=${D}`)).toEqual([409, { error: "not_connected" }]);
    as(7);
    jira.setIssueRead(T_MAI, { key: "SM-1", unreachable: "refused" });
    expect(await go("GET", `/log-batch/preview?dates=${D}`)).toEqual([422, { error: "jira_check_failed", check: { kind: "unreachable", reason: "refused" } }]);
  });

  it("203 AC-4, AC-5, AC-6 hộp xác nhận: preview báo dòng ngày đoán; chuyển ngày rồi xem lại thấy ở ngày đích; hộp cũ bấm log → draft_changed, không ghi Jira; hộp mới log đúng ngày", async () => {
    await connectMai();
    const before = "2026-12-10";
    const add = (dateQuote: string | null, description: string) => ({ op: "add", entryId: null, entry: { date: D, dateQuote, logTicket: "SM-1", workRef: null, durationMinutes: 60, description } });
    draftAi.steps.push({ ok: true, keySource: "user", model: "m", output: { kind: "operations", message: "Đã ghi.", operations: [add(null, "Sửa form"), add("hôm nay", "Review")] } });
    expect((await call("POST", "/chat/messages", { text: "sửa form 1h; hôm nay review 1h", boardDate: D })).status).toBe(200);
    type Preview = { today: string; days: Array<{ date: string; version: number }>; lines: Array<{ entryId: number; date: string; dateGuessed?: true }> };
    const preview = async (dates: string): Promise<Preview> => {
      const [status, body] = await go("GET", `/log-batch/preview?dates=${dates}`);
      expect(status).toBe(200);
      return body as Preview;
    };
    const seen = await preview(D);
    const [guessed, clear] = seen.lines.map((l) => l.entryId);
    expect(seen).toMatchObject({ today: D, days: [{ date: D, version: 1 }] });
    expect(seen.lines.map((l) => [l.date, l.dateGuessed, "dateGuessed" in l])).toEqual([[D, true, true], [D, undefined, false]]);

    expect(await go("POST", "/drafts/move", { fromDate: D, toDate: before, entryIds: [guessed] })).toEqual([200, { changed: true, changedDates: [before, D] }]);
    expect(await go("POST", "/log-batch", { days: [{ date: D, version: 1 }], entryIds: [guessed, clear] })).toEqual([409, { error: "draft_changed", dates: [D] }]);
    expect(jira.stats().worklogWrites).toBe(0);

    const again = await preview(`${before},${D}`);
    expect(again.days).toMatchObject([{ date: before, version: 1 }, { date: D, version: 2 }]);
    expect(again.lines.map((l) => [l.entryId, l.date, "dateGuessed" in l])).toEqual([[guessed, before, false], [clear, D, false]]);
    expect(await go("POST", "/log-batch", { days: again.days.map(({ date, version }) => ({ date, version })), entryIds: [guessed, clear] })).toMatchObject([200, { results: [{ entryId: guessed, date: before, status: "logged" }, { entryId: clear, date: D, status: "logged" }] }]);
    expect(jira.writes().map((w) => (w.body as { started: string }).started.slice(0, 10))).toEqual([before, D]);
  });

  it("097 D-4 preview: duplicates (luôn có) + duplicateCheck; trùng theo giờ; không địa chỉ Jira, tác giả, comment; listWorklogs 500 → unavailable, 401 → 409 needs_reentry", async () => {
    await connectMai();
    const mine = { key: J_MAI.key, name: J_MAI.name };
    jira.setWorklogs(T_MAI, {
      issues: [
        { key: "SM-1", summary: "Sao Mai dev", worklogs: [{ id: "30001", author: mine, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 5400 }] },
        { key: "SM-2", summary: "Sao Mai họp", worklogs: [] },
      ],
    });
    const ids = await putDraft([entry(), entry({ logTicket: "SM-2", durationMinutes: 60, description: "Họp" })]);
    const reads0 = jira.stats().worklogReads;
    const [status, body] = await go("GET", `/log-batch/preview?dates=${D}`);
    expect(status).toBe(200);
    expect(jira.stats().worklogReads).toBe(reads0 + 1);
    expect(body).toMatchObject({
      duplicateCheck: "checked",
      lines: [
        { entryId: ids[0], warnings: ["outside_rules", "possible_duplicate"], duplicates: [{ worklogId: "30001", startTime: "09:00", timeSpentSeconds: 5400, source: "jira", match: ["duration"] }] },
        { entryId: ids[1], warnings: ["outside_rules"], duplicates: [] },
      ],
    });
    const text = JSON.stringify(body);
    for (const x of [URL_A, "jira.test", "issueUrl", "author", "comment"]) expect(text).not.toContain(x);
    jira.addIssues(T_MAI, [{ key: "SM-1", summary: "Sao Mai dev" }, { key: "SM-2", summary: "Sao Mai họp" }]);
    jira.setWorklogs(T_MAI, { status: 500 });
    expect(await go("GET", `/log-batch/preview?dates=${D}`)).toMatchObject([200, { duplicateCheck: "unavailable", lines: [{ warnings: ["outside_rules"], duplicates: [] }, { warnings: ["outside_rules"], duplicates: [] }] }]);
    jira.setWorklogs(T_MAI, { status: 401 });
    expect(await go("GET", `/log-batch/preview?dates=${D}`)).toEqual([409, { error: "needs_reentry" }]);
  });

  it("POST: 200 LogBatchResultDto; nháp trống, version tăng; gửi lại → 409 draft_changed; không Content-Type JSON → 415; thân sai/quá trần → invalid_input", async () => {
    await connectMai();
    const ids = await putDraft([entry(), entry({ logTicket: "SM-2", durationMinutes: 60, description: "Họp" })]);
    const body = { days: [{ date: D, version: 1 }], entryIds: ids };
    const [status, result] = await go("POST", "/log-batch", body);
    expect(status).toBe(200);
    expect(result).toEqual({
      results: [
        { entryId: ids[0], date: D, logTicket: "SM-1", status: "logged", worklogId: "700001", issueUrl: `${URL_A}/browse/SM-1` },
        { entryId: ids[1], date: D, logTicket: "SM-2", status: "logged", worklogId: "700002", issueUrl: `${URL_A}/browse/SM-2` },
      ],
      stopped: null,
      days: [{ date: D, version: 2 }],
    });
    expect(await reply(await call("GET", `/drafts?date=${D}`))).toEqual([200, { date: D, today: D, version: 2, entries: [] }]);
    expect(await go("POST", "/log-batch", body)).toEqual([409, { error: "draft_changed", dates: [D] }]);
    expect(jira.stats()).toMatchObject({ myselfCalls: 2, worklogWrites: 2, issueReads: 0 });
    expect((await app.request(`${API}/log-batch`, { method: "POST", body: JSON.stringify(body) })).status).toBe(415);
    for (const bad of [
      "{",
      {},
      { days: [] },
      { days: [{ date: D, version: 1 }], entryIds: [1], userId: 7 },
      { days: [{ date: D, version: 1, x: 1 }], entryIds: [1] },
      { days: [{ date: D, version: "1" }], entryIds: [1] },
      { days: [{ date: D, version: 1 }], entryIds: ["1"] },
      { days: [{ date: D, version: 1 }], entryIds: [] },
      { days: [{ date: D, version: 1 }], entryIds: [1, 1] },
      { days: [{ date: D, version: 1 }], entryIds: Array.from({ length: 1001 }, (_, i) => i + 1) },
      { days: [{ date: D, version: 1 }], entryIds: [1], pad: "y".repeat(MAX_LOG_BATCH_BODY_BYTES) },
    ]) {
      expect(await reply(await call("POST", "/log-batch", bad))).toEqual([400, { error: "invalid_input" }]);
    }
    expect(jira.stats().worklogWrites).toBe(2);
  });

  it("POST: mã lỗi và status (invalid_date, too_many_lines, lines_blocked, draft_changed, not_connected, needs_reentry, identity_check_failed, batch_in_progress)", async () => {
    fx.clock.set("2026-12-11T03:00:00Z");
    expect(await go("POST", "/log-batch", { days: [{ date: D, version: 0 }], entryIds: [1] })).toEqual([409, { error: "jira_url_not_set" }]);
    await connectMai();
    const ids = await putDraft([entry(), entry({ logTicket: null })]);
    const day = [{ date: D, version: 1 }];
    expect(await go("POST", "/log-batch", { days: [{ date: "2026-12-12", version: 0 }], entryIds: [1] })).toEqual([400, { error: "invalid_date" }]);
    expect(await go("POST", "/log-batch", { days: day, entryIds: Array.from({ length: 31 }, (_, i) => i + 1) })).toEqual([422, { error: "too_many_lines", max: 30 }]);
    expect(await go("POST", "/log-batch", { days: day, entryIds: ids })).toEqual([422, { error: "lines_blocked", entryIds: [ids[1]] }]);
    expect(await go("POST", "/log-batch", { days: [{ date: D, version: 0 }], entryIds: ids })).toEqual([409, { error: "draft_changed", dates: [D] }]);
    as(8);
    expect(await go("POST", "/log-batch", { days: [{ date: D, version: 0 }], entryIds: [ids[0]] })).toEqual([409, { error: "not_connected" }]);
    as(7);
    gate.tryEnter(7);
    expect(await go("POST", "/log-batch", { days: day, entryIds: [ids[0]] })).toEqual([409, { error: "batch_in_progress" }]);
    expect(await go("PUT", `/drafts/${D}`, { baseVersion: 1, entries: [] })).toEqual([409, { error: "batch_in_progress" }]);
    gate.leave(7);
    jira.setMyself(T_MAI, { unreachable: "refused" });
    expect(await go("POST", "/log-batch", { days: day, entryIds: [ids[0]] })).toEqual([422, { error: "identity_check_failed", check: { kind: "unreachable", reason: "refused" } }]);
    jira.setMyself(T_MAI, { user: { key: "khac.k", name: "khac" } });
    expect(await go("POST", "/log-batch", { days: day, entryIds: [ids[0]] })).toEqual([409, { error: "needs_reentry", reason: "identity_changed" }]);
    expect(await go("POST", "/log-batch", { days: day, entryIds: [ids[0]] })).toEqual([409, { error: "needs_reentry" }]);
    expect(jira.stats().worklogWrites).toBe(0);
  });

  it("POST /chat/messages: lượt operations khi cổng chạy → 409 batch_in_progress, không lưu", async () => {
    gate.tryEnter(42);
    const today = new Date(fx.clock.now().getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
    draftAi.steps.push({ ok: true, keySource: "user", model: "m", output: { kind: "operations", message: "Đã ghi.", operations: [{ op: "add", entryId: null, entry: { date: today, logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "x" } }] } });
    expect(await reply(await call("POST", "/chat/messages", { text: "sửa form", boardDate: today }))).toEqual([409, { error: "batch_in_progress" }]);
    expect(await reply(await call("GET", `/drafts?date=${today}`))).toMatchObject([200, { version: 0, entries: [] }]);
  });
});

describe("102 D-2, D-8 Jira Cloud qua HTTP (AC-12)", () => {
  const EMAIL = "mai@example.test";
  const API_TOKEN = "cloud-api-mai-0123456789abcdefWXYZ";
  const ACC = "712020:e2e-mai-0001";
  /** Không bao giờ được tới trình duyệt hay log: email, API token, accountId, địa chỉ Jira. */
  const CLOUD_SECRETS = [EMAIL, API_TOKEN, ACC, "0123456789abcdef", HOST];
  const cloudSend = async (method: string, path: string, body?: unknown) => {
    const res = await call(method, path, body);
    const text = await res.text();
    for (const secret of CLOUD_SECRETS) expect(text, `${method} ${path} chứa ${secret}`).not.toContain(secret);
    expect(res.headers.get("cache-control"), `${method} ${path} no-store`).toBe("no-store");
    return [res.status, JSON.parse(text)] as const;
  };
  const toCloud = async () => {
    expect(await reply(await call("PUT", "/admin/jira", { baseUrl: URL_A, flavor: "cloud" }))).toEqual([200, { baseUrl: URL_A, insecure: false }]);
    jira.setMyself(API_TOKEN, { cloudUser: { accountId: ACC, email: EMAIL, displayName: "Mai Nguyễn" } });
  };
  const noSecretsInLog = () => {
    for (const line of lines) for (const secret of CLOUD_SECRETS) expect(line).not.toContain(secret);
  };

  it("GET /jira-flavor: mặc định server (kể cả chưa đặt địa chỉ), no-store, không gọi Jira; theo loại đã lưu", async () => {
    expect(await cloudSend("GET", "/jira-flavor")).toEqual([200, { flavor: "server" }]);
    await toCloud();
    expect(await cloudSend("GET", "/jira-flavor")).toEqual([200, { flavor: "cloud" }]);
    expect(jira.stats().calls).toBe(0);
  });

  it("PUT /admin/jira: flavor hợp lệ lưu; vắng giữ loại đang lưu; sai (kể cả null) → 400 invalid_input, không đổi gì; response đúng { baseUrl, insecure }; log FLAVOR_SET chỉ khi loại đổi", async () => {
    expect(await reply(await call("PUT", "/admin/jira", { baseUrl: URL_A, flavor: "cloud" }))).toEqual([200, { baseUrl: URL_A, insecure: false }]);
    expect(await reply(await call("PUT", "/admin/jira", { baseUrl: "https://jira-b.example.test" }))).toEqual([200, { baseUrl: "https://jira-b.example.test", insecure: false }]);
    expect(await reply(await call("GET", "/jira-flavor"))).toEqual([200, { flavor: "cloud" }]);
    for (const flavor of ["Cloud", "dc", "", null, 1, true, ["cloud"]]) {
      expect(await reply(await call("PUT", "/admin/jira", { baseUrl: URL_A, flavor })), JSON.stringify(flavor)).toEqual([400, { error: "invalid_input" }]);
    }
    expect(await reply(await call("PUT", "/admin/jira", { baseUrl: URL_A, flavor: "cloud", extra: 1 }))).toEqual([400, { error: "invalid_input" }]);
    expect(await reply(await call("GET", "/admin/jira"))).toEqual([200, { baseUrl: "https://jira-b.example.test", insecure: false }]);
    expect(await reply(await call("GET", "/jira-flavor"))).toEqual([200, { flavor: "cloud" }]);
    // Địa chỉ sai → không đổi loại (một lần ghi).
    expect((await reply(await call("PUT", "/admin/jira", { baseUrl: "ftp://x.example.test", flavor: "server" })))[0]).toBe(400);
    expect(await reply(await call("GET", "/jira-flavor"))).toEqual([200, { flavor: "cloud" }]);
    expect(await reply(await call("PUT", "/admin/jira", { baseUrl: URL_A, flavor: "server" }))).toEqual([200, { baseUrl: URL_A, insecure: false }]);
    expect(lines).toEqual([
      "[jira] URL_SET by=42 scheme=https",
      "[jira] FLAVOR_SET by=42 flavor=cloud",
      "[jira] URL_SET by=42 scheme=https",
      "[jira] URL_SET by=42 scheme=https",
      "[jira] FLAVOR_SET by=42 flavor=server",
    ]);
  });

  it("PUT /connection { email, apiToken } (Cloud): 200 view không email/token/accountId; GET cùng view; log flavor=cloud không bí mật", async () => {
    await toCloud();
    as(7);
    fx.clock.set("2026-12-11T01:00:00.000Z");
    const view = { state: "connected", masked: "…WXYZ", updatedAt: "2026-12-11T01:00:00.000Z", link: { displayName: "Mai Nguyễn", linkedAt: "2026-12-11T01:00:00.000Z" } };
    expect(await cloudSend("PUT", "/connection", { email: EMAIL, apiToken: API_TOKEN })).toEqual([200, view]);
    expect(await cloudSend("GET", "/connection")).toEqual([200, view]);
    const [status, body] = await cloudSend("POST", "/connection/check", {});
    expect(status).toBe(200);
    expect(body).toMatchObject({ result: { kind: "ok" }, connection: { state: "connected" } });
    expect(lines).toContain("[jira] PAT_SAVED by=7 link=created flavor=cloud");
    noSecretsInLog();
  });

  it("PUT /connection: dạng thân lệch loại → 409 flavor_mismatch không gọi Jira; email sai → 400 invalid_email; khoá thừa/thiếu, trộn hai dạng → 400 invalid_input", async () => {
    await toCloud();
    as(7);
    expect(await cloudSend("PUT", "/connection", { token: T_MAI })).toEqual([409, { error: "flavor_mismatch" }]);
    expect(await cloudSend("PUT", "/connection", { email: "khong-phai-email", apiToken: API_TOKEN })).toEqual([400, { error: "invalid_email" }]);
    for (const body of [
      { email: EMAIL },
      { apiToken: API_TOKEN },
      { email: EMAIL, apiToken: API_TOKEN, token: T_MAI },
      { email: EMAIL, apiToken: API_TOKEN, userId: 8 },
      { email: EMAIL, apiToken: API_TOKEN, accountId: ACC },
      { email: 1, apiToken: API_TOKEN },
      { email: EMAIL, apiToken: null },
    ]) {
      expect(await cloudSend("PUT", "/connection", body), JSON.stringify(Object.keys(body))).toEqual([400, { error: "invalid_input" }]);
    }
    expect(await reply(await call("PUT", "/admin/jira", { baseUrl: URL_A, flavor: "server" }))).toEqual([200, { baseUrl: URL_A, insecure: false }]);
    expect(await cloudSend("PUT", "/connection", { email: EMAIL, apiToken: API_TOKEN })).toEqual([409, { error: "flavor_mismatch" }]);
    expect(jira.stats().myselfCalls).toBe(0);
    noSecretsInLog();
  });

  it("email sai với API token → 422 jira_check_failed unauthorized; đổi loại sau khi kết nối → GET needs_reentry flavor_changed", async () => {
    await toCloud();
    as(7);
    expect(await cloudSend("PUT", "/connection", { email: "khac@example.test", apiToken: API_TOKEN })).toEqual([422, { error: "jira_check_failed", check: { kind: "unauthorized" } }]);
    expect((await cloudSend("PUT", "/connection", { email: EMAIL, apiToken: API_TOKEN }))[0]).toBe(200);
    await call("PUT", "/admin/jira", { baseUrl: URL_A, flavor: "server" });
    expect(await cloudSend("GET", "/connection")).toMatchObject([200, { state: "needs_reentry", reason: "flavor_changed" }]);
    noSecretsInLog();
  });

  it("thân quá trần byte → 400 invalid_input + no-store trước khi parse (PUT /admin/jira, PUT /connection, DELETE /connection); đúng trần vẫn tới handler", async () => {
    await toCloud();
    const padded = (prefix: string, total: number) => `${prefix}${" ".repeat(total - prefix.length - 1)}}`;
    for (const [method, path, prefix, max] of [
      ["PUT", "/admin/jira", `{"baseUrl":"${URL_A}"`, MAX_JIRA_SETTINGS_BODY_BYTES],
      ["POST", "/admin/jira/check", "{", MAX_JIRA_SETTINGS_BODY_BYTES],
      ["PUT", "/connection", `{"email":"${EMAIL}","apiToken":"${API_TOKEN}"`, MAX_JIRA_SETTINGS_BODY_BYTES],
      ["DELETE", "/connection", "{", MAX_EMPTY_BODY_BYTES],
      ["POST", "/connection/check", "{", MAX_EMPTY_BODY_BYTES],
    ] as const) {
      const res = await call(method, path, padded(prefix, max + 1));
      expect([res.status, await res.json(), res.headers.get("cache-control")], `${method} ${path}`).toEqual([400, { error: "invalid_input" }, "no-store"]);
    }
    expect(jira.stats().calls).toBe(0);
    expect(await reply(await call("PUT", "/admin/jira", padded(`{"baseUrl":"${URL_A}"`, MAX_JIRA_SETTINGS_BODY_BYTES)))).toEqual([200, { baseUrl: URL_A, insecure: false }]);
    as(7);
    expect((await cloudSend("PUT", "/connection", padded(`{"email":"${EMAIL}","apiToken":"${API_TOKEN}"`, MAX_JIRA_SETTINGS_BODY_BYTES)))[0]).toBe(200);
  });
});

describe("093b D-8 GET /rule-sets/:id/ticket-check (AC-13, AC-15)", () => {
  const MAI = 7;
  const AN = 8;
  const ROWS = [
    {
      project: "Sao Mai",
      kind: "B",
      defaultLogTicket: "SMLOG-1",
      workTypeTickets: [
        { workType: "họp", ticket: "SMLOG-2" },
        { workType: "review", ticket: "SMLOG-1" },
      ],
      signals: { jiraPrefixes: ["SM"], repos: [], keywords: [] },
    },
    { project: "Core API", kind: "A", defaultLogTicket: null, workTypeTickets: [{ workType: "họp", ticket: "SMLOG-2" }], signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] } },
    { project: "Nội bộ", kind: "B", defaultLogTicket: "ADM-7", workTypeTickets: [], signals: { jiraPrefixes: [], repos: [], keywords: [] } },
  ];
  /** Bộ 1 phiên bản 1 = RULES_T của mai; trả id. */
  const seedRules = async (): Promise<number> => {
    as(MAI);
    const [status, body] = await reply(await call("PUT", "/rules", { baseVersion: null, rows: ROWS }));
    expect(status).toBe(200);
    return (body as { ruleSet: { id: number } }).ruleSet.id;
  };
  const connect = async (userId: number, token: string) => {
    as(userId);
    expect((await send("PUT", "/connection", { token }))[0]).toBe(200);
  };
  const check = (id: number | string, query: string) => send("GET", `/rule-sets/${id}/ticket-check${query}`);

  it("200: đúng bốn khoá, ticket chỉ { key, status }; không summary (dù Jira giả trả), token, URL, tên Jira; no-store; không phát gì, không ghi", async () => {
    seed();
    await connect(MAI, T_MAI);
    jira.addIssues(T_MAI, [{ key: "SMLOG-1", summary: "Sao Mai bí mật" }, { key: "SMLOG-2", summary: "Họp tuần" }]);
    const id = await seedRules();
    lines.length = 0;
    const [status, body] = await check(id, "?version=1");
    expect(status).toBe(200);
    expect(body).toEqual({ ruleSetId: id, version: 1, tickets: [{ key: "SMLOG-1", status: "ok" }, { key: "SMLOG-2", status: "ok" }, { key: "ADM-7", status: "not_found" }], stopped: null });
    expect(Object.keys(body)).toEqual(["ruleSetId", "version", "tickets", "stopped"]);
    expect(JSON.stringify(body)).not.toMatch(/bí mật|Họp tuần|summary|example\.test/);
    expect(jira.stats()).toMatchObject({ issueReads: 3, worklogReads: 0, worklogWrites: 0 });
    expect(lines).toEqual(["[jira] RULE_TICKET_CHECK by=7 tickets=3 read=3 ok=2 notFound=1 forbidden=0 skipped=0 result=ok ms=0"]);
    for (const x of ["SMLOG", "ADM", "Sao Mai", HOST, T_MAI]) expect(lines.join("\n")).not.toContain(x);
  });

  it("đầu vào sai → 400 invalid_input, không gọi use case: thiếu version, 0, 1.5, 01x, > 2^31−1, :id sai, khoá query lạ, version lặp", async () => {
    seed();
    await connect(MAI, T_MAI);
    const id = await seedRules();
    const spy = vi.spyOn(checkRuleTickets, "check");
    const bad: Array<[string | number, string]> = [
      [id, ""],
      [id, "?version="],
      [id, "?version=0"],
      [id, "?version=1.5"],
      [id, "?version=01x"],
      [id, "?version=01"],
      [id, "?version=-1"],
      [id, "?version=2147483648"],
      [id, "?version=99999999999"],
      [id, "?version=1&x=1"],
      [id, "?x=1"],
      [id, "?version=1&version=1"],
      ["0", "?version=1"],
      ["abc", "?version=1"],
      ["01", "?version=1"],
      ["2147483648", "?version=1"],
    ];
    for (const [i, q] of bad) expect(await check(i, q), `${i}${q}`).toEqual([400, { error: "invalid_input" }]);
    expect(spy).not.toHaveBeenCalled();
    expect(jira.stats().issueReads).toBe(0);
    expect((await check(id, "?version=2147483647"))[0]).toBe(404);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("404 not_found: phiên bản không có, bộ không có, bộ của người khác (kể cả người đó đã kết nối); không đọc Jira, không log", async () => {
    seed();
    await connect(MAI, T_MAI);
    await connect(AN, T_AN);
    const id = await seedRules();
    lines.length = 0;
    expect(await check(id, "?version=2")).toEqual([404, { error: "not_found" }]);
    expect(await check(id + 100, "?version=1")).toEqual([404, { error: "not_found" }]);
    as(AN);
    expect(await check(id, "?version=1")).toEqual([404, { error: "not_found" }]);
    expect(jira.stats().issueReads).toBe(0);
    expect(lines).toEqual([]);
  });

  it("409: jira_url_not_set, not_connected, needs_reentry (401 lúc đọc → kết nối cần nhập lại); bộ không ticket → 200 tickets [] dù chưa kết nối", async () => {
    const id = await seedRules();
    expect(await check(id, "?version=1")).toEqual([409, { error: "jira_url_not_set" }]);
    seed();
    expect(await check(id, "?version=1")).toEqual([409, { error: "not_connected" }]);
    await connect(MAI, T_MAI);
    jira.setIssueRead(T_MAI, { key: "SMLOG-1", status: 401 });
    lines.length = 0;
    expect(await check(id, "?version=1")).toEqual([409, { error: "needs_reentry" }]);
    expect(await send("GET", "/connection")).toMatchObject([200, { state: "needs_reentry", reason: "jira_rejected" }]);
    expect(lines).toEqual(["[jira] PAT_NEEDS_REENTRY user=7 cause=jira_rejected", "[jira] RULE_TICKET_CHECK by=7 tickets=3 read=1 ok=0 notFound=0 forbidden=0 skipped=0 result=unauthorized ms=0"]);
    expect(await check(id, "?version=1")).toEqual([409, { error: "needs_reentry" }]);
    const [, v2] = await reply(await call("PUT", "/rules", { baseVersion: 1, rows: [ROWS[1]!].map((r) => ({ ...r, workTypeTickets: [] })) }));
    expect((v2 as { ruleSet: { version: number } }).ruleSet.version).toBe(2);
    expect(await check(id, "?version=2")).toEqual([200, { ruleSetId: id, version: 2, tickets: [], stopped: null }]);
  });

  it("lỗi chung khi đọc → 200 với stopped (không 422), ticket sau unchecked", async () => {
    seed();
    await connect(MAI, T_MAI);
    jira.addIssues(T_MAI, [{ key: "SMLOG-1" }]);
    jira.setIssueRead(T_MAI, { key: "SMLOG-2", status: 502 });
    const id = await seedRules();
    expect(await check(id, "?version=1")).toEqual([
      200,
      { ruleSetId: id, version: 1, tickets: [{ key: "SMLOG-1", status: "ok" }, { key: "SMLOG-2", status: "unchecked" }, { key: "ADM-7", status: "unchecked" }], stopped: { kind: "http", status: 502 } },
    ]);
  });

  it("PUT /rules không đổi: không gọi Jira, response giữ { changed, ruleSet }", async () => {
    seed();
    await connect(MAI, T_MAI);
    const calls0 = jira.stats().calls;
    const [status, body] = await reply(await call("PUT", "/rules", { baseVersion: null, rows: ROWS }));
    expect(status).toBe(200);
    expect(Object.keys(body as object)).toEqual(["changed", "ruleSet"]);
    expect(jira.stats().calls).toBe(calls0);
  });
});

describe("201 GET /ticket-titles", () => {
  const MAI = 7;
  const titles = (query: string) => send("GET", `/ticket-titles${query}`);
  const connect = async () => {
    as(MAI);
    expect((await send("PUT", "/connection", { token: T_MAI }))[0]).toBe(200);
  };

  it("200: đủ mọi khoá đúng thứ tự, đúng hai khoá ngoài và ba khoá mỗi ticket; no-store; không ghi Jira, không địa chỉ hay token", async () => {
    seed();
    await connect();
    jira.addIssues(T_MAI, [{ key: "SM-1", summary: "Sửa form" }]);
    lines.length = 0;
    const res = await call("GET", "/ticket-titles?keys=XX-9,SM-1");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ tickets: [{ key: "XX-9", status: "not_found", summary: null }, { key: "SM-1", status: "ok", summary: "Sửa form" }], stopped: null });
    for (const x of [HOST, T_MAI]) expect(text).not.toContain(x);
    expect(jira.stats()).toMatchObject({ issueReads: 2, worklogReads: 0, worklogWrites: 0 });
    expect(lines).toEqual(["[jira] TICKET_TITLES by=7 tickets=2 read=2 ok=1 notFound=1 forbidden=0 result=ok ms=0"]);
  });

  it("AC-8 mỗi người đọc bằng kết nối của chính mình: cùng một ticket, an không thấy title mà mai thấy", async () => {
    seed();
    await connect();
    as(8);
    expect((await send("PUT", "/connection", { token: T_AN }))[0]).toBe(200);
    jira.addIssues(T_MAI, [{ key: "SM-1", summary: "Sửa form" }]);
    expect(await titles("?keys=SM-1")).toEqual([200, { tickets: [{ key: "SM-1", status: "not_found", summary: null }], stopped: null }]);
    as(MAI);
    expect(await titles("?keys=SM-1")).toEqual([200, { tickets: [{ key: "SM-1", status: "ok", summary: "Sửa form" }], stopped: null }]);
  });

  it("truyền signal của request xuống use case: trang bỏ request thì server dừng đọc", async () => {
    const spy = vi.spyOn(readTicketTitles, "read").mockResolvedValue({ ok: false, error: "not_connected" });
    const ac = new AbortController();
    await app.request(`${API}/ticket-titles?keys=SM-1`, { signal: ac.signal });
    const signal = spy.mock.calls[0]?.[2]?.signal;
    expect(signal?.aborted).toBe(false);
    ac.abort();
    expect(signal?.aborted).toBe(true);
  });

  it("lỗi Jira giữa chừng vẫn 200 với phần đã đọc và stopped", async () => {
    seed();
    await connect();
    jira.addIssues(T_MAI, [{ key: "SM-1", summary: "Sửa form" }]);
    jira.setIssueRead(T_MAI, { key: "SM-2", status: 502 });
    expect(await titles("?keys=SM-1,SM-2")).toEqual([
      200,
      { tickets: [{ key: "SM-1", status: "ok", summary: "Sửa form" }, { key: "SM-2", status: "unchecked", summary: null }], stopped: { kind: "http", status: 502 } },
    ]);
  });

  it("400 invalid_input: thiếu, rỗng, lặp tham số, khoá query lạ, khoá sai dạng, khoá lặp, quá 30; không gọi Jira", async () => {
    seed();
    await connect();
    const many = Array.from({ length: 31 }, (_, i) => `T-${i + 1}`).join(",");
    for (const q of ["", "?keys=", "?keys=SM-1&keys=SM-2", "?keys=SM-1&x=1", "?keys=sm-1", "?keys=SM-1,", "?keys=SM-1,SM-1", "?keys=..%2Fmyself", `?keys=${many}`]) {
      expect(await titles(q), q).toEqual([400, { error: "invalid_input" }]);
    }
    expect(jira.stats().issueReads).toBe(0);
    expect((await titles(`?keys=${many.slice(0, many.lastIndexOf(","))}`))[0]).toBe(200);
  });

  it("409: jira_url_not_set, not_connected, needs_reentry (401 lúc đọc → kết nối cần nhập lại); nháp vẫn đọc được", async () => {
    as(MAI);
    expect(await titles("?keys=SM-1")).toEqual([409, { error: "jira_url_not_set" }]);
    seed();
    expect(await titles("?keys=SM-1")).toEqual([409, { error: "not_connected" }]);
    await connect();
    jira.setIssueRead(T_MAI, { key: "SM-1", status: 401 });
    expect(await titles("?keys=SM-1")).toEqual([409, { error: "needs_reentry" }]);
    expect(await send("GET", "/connection")).toMatchObject([200, { state: "needs_reentry", reason: "jira_rejected" }]);
    expect((await send("GET", "/drafts?date=2026-12-01"))[0]).toBe(200);
  });
});

describe("204 POST /worklogs/move", () => {
  const TOKEN = "move-api-pat-0123456789abcdef";
  const ME = { key: "mai.k", name: "mai.jira" };
  const body = { worklogId: "501", issueKey: "SM-1", fromDate: "2026-12-29", toDate: "2026-12-28" };
  const move = async (b: unknown = body): Promise<[number, unknown]> => {
    const res = await call("POST", "/worklogs/move", b);
    expect(res.headers.get("cache-control")).toBe("no-store");
    return [res.status, await res.json()];
  };
  async function connect() {
    fx.clock.set("2026-12-29T03:00:00Z");
    settings.set("worklog.jiraBaseUrl", `https://${HOST}`);
    jira.setMyself(TOKEN, { user: ME });
    jira.setWorklogs(TOKEN, { issues: [{ key: "SM-1", worklogs: [{ id: "501", author: ME, started: "2026-12-29T09:15:00.000+0700", timeSpentSeconds: 5400, comment: "a" }] }] });
    expect((await call("PUT", "/connection", { token: TOKEN })).status).toBe(200);
  }

  it("chuyển được → 200 moved; GET /worklogs thấy worklog ở ngày mới, cùng giờ, cùng mô tả, hết ở ngày cũ", async () => {
    await connect();
    expect(await move()).toEqual([200, { status: "moved", changed: true, warnings: [] }]);
    const day = async (d: string) => (await (await call("GET", `/worklogs?date=${d}`)).json()) as { worklogs: unknown[] };
    expect((await day("2026-12-28")).worklogs).toMatchObject([{ id: "501", startTime: "09:15", timeSpentSeconds: 5400, description: "a" }]);
    expect((await day("2026-12-29")).worklogs).toEqual([]);
  });

  it("Jira từ chối hay không rõ → vẫn 200 kèm status", async () => {
    await connect();
    jira.setEdits(TOKEN, { steps: [{ status: 400, errorMessages: ["Kỳ này đã khoá"] }, { unreachable: "timeout" }] });
    expect(await move()).toEqual([200, { status: "failed", error: { kind: "rejected", status: 400, messages: ["Kỳ này đã khoá"] } }]);
    expect(await move()).toEqual([200, { status: "uncertain", error: { kind: "unreachable", reason: "timeout" }, jiraDate: "2026-12-29" }]);
  });

  it("thân thiếu, thừa khoá, sai kiểu, quá dài → 400 invalid_input; ngày sai → invalid_date", async () => {
    await connect();
    for (const bad of [{}, { ...body, userId: 1 }, { ...body, worklogId: 501 }, { ...body, issueKey: "x".repeat(301) }, { ...body, toDate: undefined }]) {
      expect(await move(bad)).toEqual([400, { error: "invalid_input" }]);
    }
    expect(await move({ ...body, toDate: "2026-12-30" })).toEqual([400, { error: "invalid_date" }]);
    expect(jira.edits().edits).toEqual([]);
  });

  it("chưa kết nối 409; không có worklog 404; worklog đã sang ngày khác 409 kèm ngày; Jira hỏng 422; token hỏng 409", async () => {
    fx.clock.set("2026-12-29T03:00:00Z");
    expect(await move()).toEqual([409, { error: "jira_url_not_set" }]);
    await connect();
    expect(await move({ ...body, worklogId: "9" })).toEqual([404, { error: "worklog_not_found" }]);
    expect(await move({ ...body, fromDate: "2026-12-27" })).toEqual([409, { error: "worklog_changed", date: "2026-12-29" }]);
    jira.setEdits(TOKEN, { reads: [{ status: 503 }] });
    expect(await move()).toEqual([422, { error: "jira_check_failed", check: { kind: "http", status: 503 } }]);
    jira.setMyself(TOKEN, { user: { key: "khac.k", name: "khac" } });
    expect(await move()).toEqual([409, { error: "needs_reentry", reason: "identity_changed" }]);
    actor = 43;
    expect(await move()).toEqual([409, { error: "not_connected" }]);
  });
});

describe("205 /drafts/hold, /auto-log/*", () => {
  const TOKEN = "auto-log-api-pat-0123456789abcdef";
  const ME = { key: "mai.k", name: "mai.jira" };
  const DAY = "2026-12-29";
  const days = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, time: "10:00", when: "next_workday" }));
  const line = { id: null, logTicket: "SM-1", workRef: null, durationMinutes: 400, description: "a" };
  const ask = async (method: string, path: string, body?: unknown) => {
    const res = await call(method, path, body);
    expect(res.headers.get("cache-control"), `${method} ${path}`).toBe("no-store");
    return [res.status, (await res.json()) as Record<string, unknown>] as const;
  };
  async function connect() {
    fx.clock.set("2026-12-29T07:00:00Z");
    settings.set("worklog.jiraBaseUrl", `https://${HOST}`);
    jira.setMyself(TOKEN, { user: ME });
    jira.setWorklogs(TOKEN, { issues: [{ key: "SM-1", summary: "SM-1", worklogs: [] }] });
    expect((await call("PUT", "/connection", { token: TOKEN })).status).toBe(200);
    autoLogRules.rules = { ruleSetId: 1, version: 1, instruction: "", rows: [{ project: "Sao Mai", kind: "B", defaultLogTicket: "SM-1", workTypeTickets: [], signals: { jiraPrefixes: [], repos: [], keywords: [] } }] };
  }

  it("bật, sửa giờ, tắt, bỏ gợi ý; của riêng từng người (AC-13)", async () => {
    await connect();
    expect(await ask("GET", "/auto-log/schedule")).toEqual([
      200, { today: DAY, now: "2026-12-29T07:00:00.000Z", enabled: false, everEnabled: false, days, thresholdMinutes: 360, connection: "connected", next: null, hintAvailable: true },
    ]);
    const on = await ask("PUT", "/auto-log/schedule", { enabled: true, days, thresholdMinutes: 360 });
    expect(on).toMatchObject([200, { enabled: true, next: { at: "2026-12-30T03:00:00.000Z", dates: [DAY] } }]);
    expect(await ask("PUT", "/auto-log/schedule", { days, thresholdMinutes: 300 })).toMatchObject([200, { enabled: true, thresholdMinutes: 300 }]);
    actor = 43;
    expect(await ask("GET", "/auto-log/schedule")).toMatchObject([200, { enabled: false, connection: "not_connected", hintAvailable: false }]);
    expect(await ask("PUT", "/auto-log/schedule", { enabled: true, days, thresholdMinutes: 360 })).toEqual([409, { error: "not_connected" }]);
    actor = 42;
    expect(await ask("PUT", "/auto-log/schedule", { enabled: false })).toMatchObject([200, { enabled: false, thresholdMinutes: 300, everEnabled: true }]);
    expect(await ask("POST", "/auto-log/hint/dismiss", {})).toEqual([200, { dismissed: true }]);
  });

  it("PUT /auto-log/schedule: thân lạ → invalid_input; giờ, thứ, ngưỡng sai → mã riêng", async () => {
    await connect();
    const put = (b: unknown) => ask("PUT", "/auto-log/schedule", b);
    for (const bad of [{}, { enabled: true }, { enabled: false, days, thresholdMinutes: 360 }, { days, thresholdMinutes: 360, userId: 43 }, { days: [{ ...days[0], weekday: 8 }], thresholdMinutes: 360 }, { days: [{ ...days[0], when: "x" }], thresholdMinutes: 360 }]) {
      expect(await put(bad), JSON.stringify(bad)).toEqual([400, { error: "invalid_input" }]);
    }
    expect(await put({ days: [], thresholdMinutes: 360 })).toEqual([400, { error: "no_days" }]);
    expect(await put({ days: [{ ...days[1], time: "9h" }], thresholdMinutes: 360 })).toEqual([400, { error: "invalid_time", weekday: 2 }]);
    expect(await put({ days: [days[0], days[0]], thresholdMinutes: 360 })).toEqual([400, { error: "duplicate_weekday", weekday: 1 }]);
    expect(await put({ days, thresholdMinutes: 0 })).toEqual([400, { error: "invalid_threshold", min: 30, max: 720 }]);
  });

  it("giữ dòng rồi nhìn trước; nháp chỉ có khoá held khi đang giữ; PUT nháp chỉ nhận held ở dòng mới", async () => {
    await connect();
    await ask("PUT", "/auto-log/schedule", { enabled: true, days, thresholdMinutes: 360 });
    await ask("PUT", `/drafts/${DAY}`, { baseVersion: 0, entries: [line, line] });
    const entries = async () => (await ask("GET", `/drafts?date=${DAY}`))[1]["entries"] as { id: number; held?: boolean }[];
    const [a, b] = await entries();
    expect("held" in a!).toBe(false);
    expect(await ask("POST", "/drafts/hold", { date: DAY, entryIds: [b!.id], held: true })).toEqual([200, { changed: true }]);
    expect((await entries()).map((e) => e.held)).toEqual([undefined, true]);
    expect(await ask("GET", `/auto-log/preview?date=${DAY}`)).toMatchObject([200, { state: "unchecked", jira: "unchecked", version: 1 }]);
    const [status, preview] = await ask("GET", `/auto-log/preview?date=${DAY}&check=missing`);
    expect([status, preview]).toMatchObject([200, { state: "ready", jira: "checked", cleanLines: 1, lines: [{ entryId: a!.id, reasons: [] }, { entryId: b!.id, reasons: ["held"] }] }]);
    expect(JSON.stringify(preview)).not.toMatch(/SM-1|jira-|mai/);

    expect(await ask("POST", "/drafts/hold", { date: DAY, entryIds: [999], held: true })).toEqual([409, { error: "draft_changed" }]);
    expect(await ask("POST", "/drafts/hold", { date: "2026-12-30", entryIds: [a!.id], held: true })).toEqual([400, { error: "invalid_date" }]);
    for (const bad of [{}, { date: DAY, entryIds: [], held: true }, { date: DAY, entryIds: [1, 1], held: true }, { date: DAY, entryIds: [1] }, { date: DAY, entryIds: [1], held: true, userId: 43 }]) {
      expect(await ask("POST", "/drafts/hold", bad), JSON.stringify(bad)).toEqual([400, { error: "invalid_input" }]);
    }
    actor = 43;
    expect(await ask("POST", "/drafts/hold", { date: DAY, entryIds: [a!.id], held: true })).toEqual([409, { error: "draft_changed" }]);
    actor = 42;
    expect(await ask("PUT", `/drafts/${DAY}`, { baseVersion: 1, entries: [{ ...line, id: a!.id, held: true }] })).toEqual([400, { error: "invalid_input" }]);
    expect((await ask("PUT", `/drafts/${DAY}`, { baseVersion: 1, entries: [{ ...line, id: b!.id }, { ...line, held: true }] }))[0]).toBe(200);
    expect((await entries()).map((e) => e.held)).toEqual([true, true]);
  });

  it("GET /auto-log/preview: query sai → invalid_input, ngày sai → invalid_date", async () => {
    await connect();
    for (const q of ["", "?check=fresh", `?date=${DAY}&check=none`, `?date=${DAY}&date=${DAY}`, `?date=${DAY}&userId=43`]) expect(await ask("GET", `/auto-log/preview${q}`), q).toEqual([400, { error: "invalid_input" }]);
    expect(await ask("GET", "/auto-log/preview?date=2026-12-30")).toEqual([400, { error: "invalid_date" }]);
  });
});

describe("206 /drafts/confirm-not-logged, /auto-log/result*", () => {
  const DAY = "2026-12-29";
  const ask = async (method: string, path: string, body?: unknown) => {
    const res = await call(method, path, body);
    expect(res.headers.get("cache-control"), `${method} ${path}`).toBe("no-store");
    return [res.status, (await res.json()) as Record<string, unknown>] as const;
  };
  beforeEach(() => fx.clock.set("2026-12-30T03:00:00Z"));

  it("206: ticket đã gửi chỉ nhận khoá ticket, cùng uncertain, trên dòng mới; không nhận địa chỉ", async () => {
    const line = { logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "a" };
    const put = async (entry: Record<string, unknown>) => (await ask("PUT", `/drafts/${DAY}`, { baseVersion: 0, entries: [{ id: null, ...line, ...entry }] }))[0];
    expect(await put({ uncertain: true, uncertainTicket: "https://x.test/browse/SM-1" })).toBe(400);
    expect(await put({ uncertain: true, uncertainTicket: "../SM-1" })).toBe(400);
    expect(await put({ uncertainTicket: "SM-1" })).toBe(400);
    expect(await put({ uncertain: true, issueUrl: "https://x.test/browse/SM-1" })).toBe(400);
    expect(await put({ uncertain: true, uncertainTicket: "SM-9" })).toBe(200);
  });

  it("xác nhận dòng chưa rõ là chưa có trên Jira; dòng mới mang dấu được, dòng đã có thì không", async () => {
    const line = { logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "a" };
    await ask("PUT", `/drafts/${DAY}`, { baseVersion: 0, entries: [{ id: null, ...line, uncertain: true }, { id: null, ...line }] });
    const entries = async () => (await ask("GET", `/drafts?date=${DAY}`))[1]["entries"] as { id: number; uncertain?: boolean }[];
    const [a, b] = await entries();
    expect([a!.uncertain, "uncertain" in b!]).toEqual([true, false]);
    expect(await ask("PUT", `/drafts/${DAY}`, { baseVersion: 1, entries: [{ ...line, id: a!.id, uncertain: false }] })).toEqual([400, { error: "invalid_input" }]);
    const confirm = (body: unknown) => ask("POST", "/drafts/confirm-not-logged", body);
    for (const bad of [{}, { date: DAY, entryIds: [] }, { date: DAY, entryIds: [1, 1] }, { date: DAY, entryIds: [a!.id], userId: 43 }]) expect(await confirm(bad), JSON.stringify(bad)).toEqual([400, { error: "invalid_input" }]);
    expect(await confirm({ date: "2026-12-31", entryIds: [a!.id] })).toEqual([400, { error: "invalid_date" }]);
    actor = 43;
    expect(await confirm({ date: DAY, entryIds: [a!.id] })).toEqual([409, { error: "draft_changed" }]);
    actor = 42;
    gate.tryEnter(42);
    expect(await confirm({ date: DAY, entryIds: [a!.id] })).toEqual([409, { error: "batch_in_progress" }]);
    gate.leave(42);
    expect(await confirm({ date: DAY, entryIds: [a!.id] })).toEqual([200, { changed: true }]);
    expect("uncertain" in (await entries())[0]!).toBe(false);
  });

  it("kết quả của ngày và lời nhắc: chỉ của chính mình, đóng được, ngày đó vẫn giữ kết quả", async () => {
    const runs = new SqliteAutoLogRunRepository(fx.db);
    runs.claim(42, DAY as never, "2026-12-30T03:00:00.000Z", "2026-12-30T03:00:00.000Z");
    const run = runs.of(42, DAY as never)!;
    expect(await ask("GET", `/auto-log/result?date=${DAY}`)).toEqual([200, { result: null }]);
    runs.finish(run.id, { outcome: "below_threshold", stopped: null, loggedLines: 0, loggedMinutes: 0, leftLines: 2, uncertainLines: 0, checkLines: 0, guessedLines: 0, missingMinutes: 30 }, [], "2026-12-30T03:00:00.000Z");
    const result = { id: run.id, date: DAY, outcome: "below_threshold", dueAt: "2026-12-30T03:00:00.000Z", ranAt: "2026-12-30T03:00:00.000Z", late: false, loggedLines: 0, loggedMinutes: 0, leftLines: 2, uncertainLines: 0, checkLines: 0, missingMinutes: 30, stopped: null, undo: null };
    expect(await ask("GET", `/auto-log/result?date=${DAY}`)).toEqual([200, { result: { ...result, checks: [] } }]);
    expect((await ask("GET", "/reminder"))[1]["autoLogResults"]).toEqual([result]);
    actor = 43;
    expect(await ask("GET", `/auto-log/result?date=${DAY}`)).toEqual([200, { result: null }]);
    expect(await ask("POST", "/auto-log/results/dismiss", { ids: [run.id] })).toEqual([200, { dismissed: true }]);
    actor = 42;
    expect((await ask("GET", "/reminder"))[1]["autoLogResults"]).toHaveLength(1);
    expect(await ask("POST", "/auto-log/results/dismiss", { ids: [run.id] })).toEqual([200, { dismissed: true }]);
    expect("autoLogResults" in (await ask("GET", "/reminder"))[1]).toBe(false);
    expect((await ask("GET", `/auto-log/result?date=${DAY}`))[1]["result"]).toMatchObject({ outcome: "below_threshold" });
  });

  it("207 POST /auto-log/results/undo: thân sai → 400, không phải của mình → 404, đang log → 409", async () => {
    const undo = (body: unknown) => ask("POST", "/auto-log/results/undo", body);
    for (const bad of [{}, { id: 0 }, { id: "1" }, { id: 1.5 }, { ids: [1] }, { id: 1, userId: 43 }]) expect(await undo(bad), JSON.stringify(bad)).toEqual([400, { error: "invalid_input" }]);
    expect(await undo({ id: 1 })).toEqual([404, { error: "result_not_found" }]);
    gate.tryEnter(42);
    expect(await undo({ id: 1 })).toEqual([409, { error: "batch_in_progress" }]);
    gate.leave(42);
  });

  it("đầu vào sai", async () => {
    for (const q of ["", "?day=1", `?date=${DAY}&date=${DAY}`, `?date=${DAY}&userId=43`]) expect(await ask("GET", `/auto-log/result${q}`), q).toEqual([400, { error: "invalid_input" }]);
    expect(await ask("GET", "/auto-log/result?date=2026-12-31")).toEqual([400, { error: "invalid_date" }]);
    for (const bad of [{}, { ids: [] }, { ids: [0] }, { ids: ["1"] }, { ids: [1], userId: 43 }, { ids: Array.from({ length: 101 }, (_, i) => i + 1) }]) expect((await ask("POST", "/auto-log/results/dismiss", bad))[0], JSON.stringify(bad)).toBe(400);
  });
});
