import { Hono } from "hono";
import { z } from "zod";
import { isJiraAccountId } from "../contexts/worklog/domain/jira-identity.ts";
import { JIRA_UNREACHABLE_REASONS, JIRA_WORKLOG_LIMITS } from "../shared/ports/jira-gateway.port.ts";
import type { FakeJiraDeleteStep, FakeJiraEditStep, FakeJiraGateway, FakeJiraWriteStep } from "./fake-jira-gateway.ts";
import type { ReminderAutoRefreshSwitch } from "./reminder-auto-refresh.ts";
import { MAX_EDIT_EXAMPLE_SEED_BODY_BYTES, readJsonCapped, seedEditExamples, type EditExampleSeedDeps } from "./edit-example-seed.ts";
import { WORKLOG_AI_FAIL_REASONS, type WorklogAiScript, type WorklogAiStep } from "./worklog-ai-script.ts";

/** Đồ giả của Worklog Assistant mà harness điều khiển (088; 092: công tắc tự đếm + bản đếm ngày thiếu trong bộ nhớ). */
export interface WorklogAssistantHarnessDeps {
  readonly jira: FakeJiraGateway;
  readonly reminder: ReminderAutoRefreshSwitch;
  /** `ShortDayTracker` của app fake: `/reset` xoá mọi bản đếm và bỏ kết quả lần làm mới đang chạy dở. */
  readonly shortDays: { forgetAll(): void };
  /** (095) Kịch bản AI soạn nháp của `FakeAiProvider` + số lần gọi + model của lần gọi cuối. */
  readonly ai: WorklogAiScript;
  /** (096) `LogBatchGate` của app fake: `/reset` làm rỗng (không lô nào được coi là đang chạy). */
  readonly logBatchGate: { clear(): void };
  /** (205) `JiraReadCache` của app fake: `/reset` bỏ mọi kết quả đọc Jira đã nhớ. */
  readonly jiraReads: { forgetAll(): void };
  /** (206) Một vòng tự log theo đồng hồ harness: nhánh fake không có bộ hẹn giờ. */
  readonly autoLog: { round(): Promise<void> };
  /** (099) Gieo ví dụ sửa qua đúng `EditExampleRepository.add` (`POST /edit-examples`). */
  readonly editExamples: EditExampleSeedDeps;
}

export interface WorklogAssistantHarness {
  /** Mount ở `/__test__/worklog-assistant`. */
  readonly routes: Hono;
  /**
   * Phần của `/__test__/reset`: kịch bản về mặc định, `calls = 0`, bảng `myself` rỗng, `myselfCalls = 0` (089), dữ liệu worklog của mọi
   * token rỗng, `worklogReads = 0` (090). Địa chỉ Jira đã lưu,
   * liên kết và PAT (`worklog_jira_link`, `worklog_jira_pat`), ngày nghỉ (`worklog_day_off`, 091) và giờ nhắc (`worklog_reminder_time`,
   * 092) bị xoá cùng mọi bảng (`clearAllTables`). (092) Tự đếm tắt, `refreshes = 0`, mọi bản đếm ngày thiếu trong bộ nhớ bị xoá, kết quả
   * của lần làm mới đang chạy dở bị bỏ (không ghi, không tăng `refreshes`). (095) Kịch bản AI rỗng, `calls = 0`, `lastModel = null`;
   * nháp và chat (`worklog_draft_*`, `worklog_chat_*`) bị xoá cùng mọi bảng. (096) Tập ticket thêm, kịch bản đọc issue và ghi worklog,
   * bản ghi lần ghi rỗng; `issueReads = 0`, `worklogWrites = 0`, id worklog tạo về `700001`; `LogBatchGate` rỗng; lô và worklog đã log
   * (`worklog_log_batch`, `worklog_logged_entry`) bị xoá cùng mọi bảng. (099) `lastExamples = null`; ví dụ sửa (`worklog_edit_example`) bị
   * xoá cùng mọi bảng.
   */
  reset(): void;
}

const jiraScriptSchema = z.union([
  z
    .object({
      serverInfo: z.object({ version: z.string().min(1), versionNumbers: z.array(z.number().int().min(0)).optional(), deploymentType: z.string().optional() }).strict(),
    })
    .strict(),
  z.object({ status: z.number().int().min(400).max(599) }).strict(),
  z.object({ redirect: z.number().int().min(300).max(399) }).strict(),
  z.object({ notJira: z.literal(true) }).strict(),
  z.object({ unreachable: z.enum(JIRA_UNREACHABLE_REASONS) }).strict(),
]);

const TOKEN = z.string().min(1).max(512);
/** `accountId` Jira Cloud (102): cùng luật `isJiraAccountId` của domain. */
const ACCOUNT_ID = z.string().refine((v) => isJiraAccountId(v));
/** Kịch bản `myself` cho một token (089 D-9): strict, đúng một dạng. (102) `cloudUser`: token là API token Jira Cloud. */
const myselfSchema = z.union([
  z
    .object({
      token: TOKEN,
      user: z.object({ key: z.string().min(1).max(255), name: z.string().min(1).max(255), displayName: z.string().max(255).optional() }).strict(),
    })
    .strict(),
  z
    .object({
      token: TOKEN,
      cloudUser: z.object({ accountId: ACCOUNT_ID, email: z.string().min(3).max(254), displayName: z.string().max(255).optional() }).strict(),
    })
    .strict(),
  z.object({ token: TOKEN, status: z.number().int().min(400).max(599) }).strict(),
  z.object({ token: TOKEN, redirect: z.number().int().min(300).max(399) }).strict(),
  z.object({ token: TOKEN, notJira: z.literal(true) }).strict(),
  z.object({ token: TOKEN, unreachable: z.enum(JIRA_UNREACHABLE_REASONS) }).strict(),
]);

/** (113 D-6) Trần comment thô của một worklog giả: chuỗi ≤ 4000 ký tự; giá trị JSON khác (object ADF, số…) ≤ 64 KiB khi `JSON.stringify`. */
export const FAKE_WORKLOG_COMMENT_MAX_LENGTH = 4000;
export const FAKE_WORKLOG_COMMENT_MAX_JSON_BYTES = 64 * 1024;
/** (113 D-6) Comment thô như Jira trả: Server chuỗi, Cloud tài liệu ADF; giá trị sai dạng (vd. số) cũng nhận để mô phỏng Jira trả lạ. */
const worklogCommentSchema = z.unknown().refine((c) =>
  typeof c === "string" ? c.length <= FAKE_WORKLOG_COMMENT_MAX_LENGTH : Buffer.byteLength(JSON.stringify(c) ?? "", "utf8") <= FAKE_WORKLOG_COMMENT_MAX_JSON_BYTES,
);

/** Dữ liệu/kịch bản `listWorklogs` của một token (090 D-10): strict, đúng một dạng. */
const worklogSeedSchema = z
  .object({
    id: z.string().regex(/^[0-9]{1,20}$/).optional(),
    // (102) `accountId` cho dữ liệu của API token Cloud; `author` phải có ít nhất một khoá.
    author: z
      .object({ key: z.string().min(1).max(255).optional(), name: z.string().min(1).max(255).optional(), accountId: ACCOUNT_ID.optional() })
      .strict()
      .refine((a) => a.key !== undefined || a.name !== undefined || a.accountId !== undefined),
    started: z.string().min(1).max(64),
    timeSpentSeconds: z.number().int().min(0).max(604_800),
    comment: worklogCommentSchema.optional(),
    // (204) Worklog giới hạn người xem, như Jira trả.
    visibility: z.object({ type: z.enum(["role", "group"]), value: z.string().min(1).max(255) }).strict().optional(),
  })
  .strict();
const issueSeedSchema = z.object({ key: z.string().min(1).max(255), summary: z.string().max(255).optional(), worklogs: z.array(worklogSeedSchema).max(3000) }).strict();
const worklogsSchema = z.union([
  z.object({ token: TOKEN, issues: z.array(issueSeedSchema).max(100), jqlOffsetMinutes: z.number().int().min(-720).max(840).optional() }).strict(),
  z.object({ token: TOKEN, status: z.number().int().min(400).max(599) }).strict(),
  z.object({ token: TOKEN, redirect: z.number().int().min(300).max(399) }).strict(),
  z.object({ token: TOKEN, notJira: z.literal(true) }).strict(),
  z.object({ token: TOKEN, unreachable: z.enum(JIRA_UNREACHABLE_REASONS) }).strict(),
  z.object({ token: TOKEN, limit: z.enum(JIRA_WORKLOG_LIMITS) }).strict(),
]);

const ISSUE_KEY = z.string().min(1).max(255);
/** Thân `POST /jira/issues` (096 Harness 1): thêm ticket vào tập của token, hoặc kịch bản `readIssue` cho một khoá. Strict, đúng một dạng. */
const issuesSchema = z.union([
  z.object({ token: TOKEN, issues: z.array(z.object({ key: ISSUE_KEY, summary: z.string().max(255).optional() }).strict()).max(100) }).strict(),
  z
    .object({
      token: TOKEN,
      script: z.union([
        z.object({ key: ISSUE_KEY, status: z.number().int().min(400).max(599) }).strict(),
        z.object({ key: ISSUE_KEY, redirect: z.number().int().min(300).max(399) }).strict(),
        z.object({ key: ISSUE_KEY, notJira: z.literal(true) }).strict(),
        z.object({ key: ISSUE_KEY, unreachable: z.enum(JIRA_UNREACHABLE_REASONS) }).strict(),
      ]),
    })
    .strict(),
]);
/** Một bước ghi worklog (096 Harness 3): strict, đúng một dạng. */
const writeStepSchema = z.union([
  z
    .object({
      ok: z.literal(true),
      startedOverride: z.string().min(1).max(64).optional(),
      authorOverride: z.object({ key: z.string().min(1).max(255), name: z.string().min(1).max(255) }).strict().optional(),
    })
    .strict(),
  z
    .object({
      status: z.number().int().min(400).max(599),
      errorMessages: z.array(z.string().max(2000)).max(20).optional(),
      errors: z.record(z.string().max(255), z.string().max(2000)).optional(),
    })
    .strict(),
  z.object({ unreachable: z.enum(JIRA_UNREACHABLE_REASONS) }).strict(),
  z.object({ notJira: z.literal(true) }).strict(),
  z.object({ redirect: z.number().int().min(300).max(399) }).strict(),
]);
const writesSchema = z.object({ token: TOKEN, steps: z.array(writeStepSchema).max(100), perIssue: z.record(ISSUE_KEY, writeStepSchema).optional() }).strict();

/** Lỗi của một lần gọi Jira (204): dùng cho cả đọc và sửa một worklog. */
const failStepSchemas = [
  z.object({ unreachable: z.enum(JIRA_UNREACHABLE_REASONS), applied: z.literal(true).optional() }).strict(),
  z.object({ notJira: z.literal(true), applied: z.literal(true).optional() }).strict(),
  z.object({ redirect: z.number().int().min(300).max(399), applied: z.literal(true).optional() }).strict(),
] as const;
/** Mã lỗi của Jira cho lần sửa (204) hay xoá (207) một worklog. */
const failStatusSchema = z
  .object({
    status: z.number().int().min(400).max(599),
    errorMessages: z.array(z.string().max(2000)).max(20).optional(),
    errors: z.record(z.string().max(255), z.string().max(2000)).optional(),
    applied: z.literal(true).optional(),
  })
  .strict();
/** Kịch bản đọc, sửa (204) và xoá (207) một worklog của một token: strict. `applied`: Jira đã làm rồi mới lỗi. */
const worklogEditsSchema = z
  .object({
    token: TOKEN,
    reads: z
      .array(
        z.union([
          z.object({ ok: z.literal(true) }).strict(),
          z.object({ status: z.number().int().min(400).max(599) }).strict(),
          z.object({ unreachable: z.enum(JIRA_UNREACHABLE_REASONS) }).strict(),
          z.object({ notJira: z.literal(true) }).strict(),
          z.object({ redirect: z.number().int().min(300).max(399) }).strict(),
        ]),
      )
      .max(100)
      .optional(),
    steps: z
      .array(
        z.union([
          z.object({ ok: z.literal(true), keepStarted: z.literal(true).optional(), timeSpentSeconds: z.number().int().min(0).max(604_800).optional(), comment: worklogCommentSchema.optional() }).strict(),
          failStatusSchema,
          ...failStepSchemas,
        ]),
      )
      .max(100)
      .optional(),
    deletes: z.array(z.union([z.object({ ok: z.literal(true) }).strict(), failStatusSchema, ...failStepSchemas])).max(100).optional(),
  })
  .strict();

/** Bỏ khoá `undefined` (exactOptionalPropertyTypes) của mọi bước. */
const defined = <T extends object>(step: T): T => Object.fromEntries(Object.entries(step).filter(([, v]) => v !== undefined)) as T;

/** Bỏ khoá `undefined` (exactOptionalPropertyTypes): bước như harness nhận, không thêm trường. */
function writeStepOf(step: z.infer<typeof writeStepSchema>): FakeJiraWriteStep {
  if ("ok" in step) {
    return {
      ok: true,
      ...(step.startedOverride !== undefined ? { startedOverride: step.startedOverride } : {}),
      ...(step.authorOverride !== undefined ? { authorOverride: step.authorOverride } : {}),
    };
  }
  if ("status" in step) {
    return {
      status: step.status,
      ...(step.errorMessages !== undefined ? { errorMessages: step.errorMessages } : {}),
      ...(step.errors !== undefined ? { errors: step.errors } : {}),
    };
  }
  return step;
}

/** Một bước kịch bản AI (095 D-10): đúng một khoá, `output` bất kỳ (kể cả `null`) hoặc `fail` trong danh sách. */
const aiStepSchema = z.union([z.object({ output: z.unknown() }).strict(), z.object({ fail: z.enum(WORKLOG_AI_FAIL_REASONS) }).strict()]);
const aiScriptSchema = z.object({ steps: z.array(aiStepSchema).max(100) }).strict();

/** Kiểm thân `POST /ai`: zod coi `{}` khớp `{ output: unknown }` nên đòi khoá `output` có mặt. */
function aiStepsOf(raw: unknown): WorklogAiStep[] | null {
  const parsed = aiScriptSchema.safeParse(raw);
  if (!parsed.success) return null;
  const rawSteps = (raw as { steps: unknown[] }).steps;
  const steps: WorklogAiStep[] = [];
  for (const [i, step] of parsed.data.steps.entries()) {
    const original = rawSteps[i];
    if ("fail" in step && step.fail !== undefined) steps.push({ fail: step.fail });
    else if (typeof original === "object" && original !== null && Object.prototype.hasOwnProperty.call(original, "output")) steps.push({ output: (original as { output: unknown }).output });
    else return null;
  }
  return steps;
}

/** Công tắc tự đếm ngày thiếu (092 D-11): strict. */
const reminderSchema = z.object({ autoRefresh: z.boolean() }).strict();

/**
 * Route `/__test__` của Worklog Assistant (088 D-4; hợp đồng ở `docs/architecture/testing-harness.md`). Chỉ lắp ở nhánh fake.
 * - `POST /jira`: đặt kịch bản `FakeJiraGateway` (strict; sai → `400 { error: "invalid_body" }`, kịch bản cũ giữ). Không xoá bộ đếm,
 *   không phát tín hiệu đẩy.
 * - `GET /jira`: `{ calls, myselfCalls, worklogReads, issueReads, worklogWrites }` (không URL, không token); `calls` chỉ đếm
 *   `checkServer`; `worklogReads` đếm mọi lần `listWorklogs` (090); `issueReads` / `worklogWrites` đếm mọi lần `readIssue` / `addWorklog` (096).
 * - (096 Harness 1) `POST /jira/issues`: `{ token, issues }` thêm ticket vào tập của token (bỏ kịch bản đọc của khoá đó) hoặc
 *   `{ token, script }` đặt kịch bản `readIssue` cho một khoá. Strict; sai → `400 { error: "invalid_body" }`.
 * - (096 Harness 3) `POST /jira/writes { token, steps, perIssue? }`: thay toàn bộ kịch bản ghi của token. Strict; sai → `400`.
 * - (096 Harness 4) `GET /jira/writes` → `{ writes: [{ issueKey, body, query, asKey }] }`, mọi lần `addWorklog` từ lần reset gần nhất.
 * - (204) `POST /jira/worklog-edits { token, reads?, steps? }`: thay toàn bộ kịch bản đọc/sửa một worklog của token (hai hàng đợi, hết → thành
 *   công). `GET /jira/worklog-edits` → `{ reads, edits: [{ issueKey, worklogId, body, asKey }] }` từ lần reset gần nhất.
 * - (207) cùng `POST` đó nhận thêm hàng đợi `deletes?` cho lần xoá. `GET /jira/worklog-deletes` → `{ deletes: [{ issueKey, worklogId, asKey }] }`.
 * - (089 D-9) `POST /jira/myself`: đặt (thay) phản hồi `myself` cho một token (strict; sai → `400 { error: "invalid_body" }`, bảng giữ
 *   nguyên). Token chưa có trong bảng → `unauthorized`. Không xoá bộ đếm, không phát tín hiệu đẩy. (102) Dạng `{ token, cloudUser }`:
 *   `token` là API token Cloud, khớp khi lời gọi `JiraCloudAuth` mang đúng `email`.
 * - (102) `POST /jira/worklogs` nhận `author.accountId` (qua `isJiraAccountId`) cho dữ liệu của API token Cloud.
 * - (113 D-6) Mỗi worklog của `POST /jira/worklogs` nhận `comment?` thô (chuỗi ≤ 4000 ký tự, hoặc giá trị JSON khác ≤ 64 KiB khi
 *   `JSON.stringify`), giữ nguyên trong dữ liệu của fake; cách đọc comment là việc của luật đọc worklog dùng chung với adapter.
 * - (090 D-10) `POST /jira/worklogs`: đặt (thay) dữ liệu/kịch bản worklog của một token (strict; sai → `400 { error: "invalid_body" }`,
 *   dữ liệu giữ nguyên). Không xoá bộ đếm, không phát tín hiệu đẩy.
 * - (092 D-11) `POST /reminder { autoRefresh: boolean }` (strict; sai → `400 { error: "invalid_body" }`): bật/tắt tự đếm ngày thiếu.
 *   Không phát tín hiệu đẩy, không xoá bản đếm. `GET /reminder` → `{ autoRefresh, refreshes }` (không số đếm, ngày hay token).
 * - (095 D-10) `POST /ai { steps: [{ output } | { fail }] }` (strict, mỗi bước đúng một khoá; sai → `400 { error: "invalid_body" }`, hàng
 *   đợi giữ): thay cả hàng đợi, không xoá bộ đếm. Mỗi lần provider được gọi: `calls + 1`, `lastModel` = model của key; `{ output }` → trả
 *   `{ output, model }`, `{ fail }` → `AiCallFailure(fail)`, hết hàng đợi → `AiCallFailure("process_failed")`. `GET /ai` → `{ calls, lastModel,
 *   lastExamples }` (099: mảng `examples` của `content` lần gọi gần nhất, hoặc `null`).
 * - (206) `POST /auto-log/run`: chạy một vòng tự log theo đồng hồ harness, trả khi xong. Mốc "đã xét" của mỗi người bắt đầu từ lúc họ lưu lịch.
 * - (099 D-8) `POST /edit-examples { username, examples }`: gieo ví dụ sửa (`seedEditExamples`); `200 { ids }`, `400 invalid_body`,
 *   `404 user_not_found`, `409 no_rule_set`, `413 payload_too_large` (thân > 2 MiB). Không phát tín hiệu đẩy.
 */
export function worklogAssistantHarness(deps: WorklogAssistantHarnessDeps): WorklogAssistantHarness {
  const routes = new Hono();
  routes.post("/jira", async (c) => {
    const body = jiraScriptSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const d = body.data;
    if ("serverInfo" in d) {
      const { version, versionNumbers, deploymentType } = d.serverInfo;
      deps.jira.setScript({ serverInfo: { version, ...(versionNumbers !== undefined ? { versionNumbers } : {}), ...(deploymentType !== undefined ? { deploymentType } : {}) } });
    } else deps.jira.setScript(d);
    return c.json({ ok: true });
  });
  routes.post("/jira/myself", async (c) => {
    const body = myselfSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const { token, ...script } = body.data;
    if ("user" in script) {
      const { key, name, displayName } = script.user;
      deps.jira.setMyself(token, { user: { key, name, ...(displayName !== undefined ? { displayName } : {}) } });
    } else if ("cloudUser" in script) {
      const { accountId, email, displayName } = script.cloudUser;
      deps.jira.setMyself(token, { cloudUser: { accountId, email, ...(displayName !== undefined ? { displayName } : {}) } });
    } else deps.jira.setMyself(token, script);
    return c.json({ ok: true });
  });
  routes.post("/jira/worklogs", async (c) => {
    const body = worklogsSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const { token, ...script } = body.data;
    if ("issues" in script) {
      const issues = script.issues.map(({ key, summary, worklogs }) => ({
        key,
        ...(summary !== undefined ? { summary } : {}),
        worklogs: worklogs.map(({ id, author, started, timeSpentSeconds, comment, visibility }) => ({
          ...(id !== undefined ? { id } : {}),
          author: {
            ...(author.key !== undefined ? { key: author.key } : {}),
            ...(author.name !== undefined ? { name: author.name } : {}),
            ...(author.accountId !== undefined ? { accountId: author.accountId } : {}),
          },
          started,
          timeSpentSeconds,
          ...(comment !== undefined ? { comment } : {}),
          ...(visibility !== undefined ? { visibility } : {}),
        })),
      }));
      deps.jira.setWorklogs(token, { issues, ...(script.jqlOffsetMinutes !== undefined ? { jqlOffsetMinutes: script.jqlOffsetMinutes } : {}) });
    } else deps.jira.setWorklogs(token, script);
    return c.json({ ok: true });
  });
  routes.get("/jira", (c) => c.json(deps.jira.stats()));
  routes.post("/jira/issues", async (c) => {
    const body = issuesSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const d = body.data;
    if ("issues" in d) deps.jira.addIssues(d.token, d.issues.map(({ key, summary }) => ({ key, ...(summary !== undefined ? { summary } : {}) })));
    else deps.jira.setIssueRead(d.token, d.script);
    return c.json({ ok: true });
  });
  routes.post("/jira/writes", async (c) => {
    const body = writesSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const { token, steps, perIssue } = body.data;
    deps.jira.setWrites(token, {
      steps: steps.map(writeStepOf),
      ...(perIssue !== undefined ? { perIssue: Object.fromEntries(Object.entries(perIssue).map(([k, v]) => [k, writeStepOf(v)])) } : {}),
    });
    return c.json({ ok: true });
  });
  routes.get("/jira/writes", (c) => c.json({ writes: deps.jira.writes() }));
  routes.post("/jira/worklog-edits", async (c) => {
    const body = worklogEditsSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const { token, reads, steps, deletes } = body.data;
    deps.jira.setEdits(token, { reads: reads ?? [], steps: (steps ?? []).map((s) => defined(s) as FakeJiraEditStep), deletes: (deletes ?? []).map((s) => defined(s) as FakeJiraDeleteStep) });
    return c.json({ ok: true });
  });
  routes.get("/jira/worklog-edits", (c) => c.json(deps.jira.edits()));
  routes.get("/jira/worklog-deletes", (c) => c.json({ deletes: deps.jira.deletes() }));
  routes.post("/reminder", async (c) => {
    const body = reminderSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    deps.reminder.set(body.data.autoRefresh);
    return c.json({ ok: true });
  });
  routes.get("/reminder", (c) => c.json(deps.reminder.state()));
  routes.post("/ai", async (c) => {
    const steps = aiStepsOf(await c.req.json().catch(() => undefined));
    if (steps === null) return c.json({ error: "invalid_body" }, 400);
    deps.ai.set(steps);
    return c.json({ ok: true });
  });
  routes.get("/ai", (c) => c.json(deps.ai.stats()));
  routes.post("/auto-log/run", async (c) => {
    await deps.autoLog.round();
    return c.json({ ok: true });
  });

  routes.post("/edit-examples", async (c) => {
    const body = await readJsonCapped(c.req.raw, MAX_EDIT_EXAMPLE_SEED_BODY_BYTES);
    if (body.tooLarge) return c.json({ error: "payload_too_large" }, 413);
    const outcome = seedEditExamples(deps.editExamples, body.value);
    if (outcome.ok) return c.json({ ids: outcome.ids });
    switch (outcome.error) {
      case "user_not_found":
        return c.json({ error: outcome.error }, 404);
      case "no_rule_set":
        return c.json({ error: outcome.error }, 409);
      default:
        return c.json({ error: outcome.error }, 400);
    }
  });
  return {
    routes,
    reset: () => {
      deps.jira.reset();
      deps.reminder.reset();
      deps.shortDays.forgetAll();
      deps.ai.reset();
      deps.logBatchGate.clear();
      deps.jiraReads.forgetAll();
    },
  };
}
