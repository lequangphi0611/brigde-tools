import { isJiraIssueKey } from "../contexts/worklog/domain/jira-issue-key.ts";
import type { Context } from "hono";
import { z } from "zod";
import { jsonBodyOf, type ApiRouter } from "../../../server/api-route.ts";
import type { CheckJiraConnection } from "../contexts/worklog/application/check-jira-connection.ts";
import type { CheckJiraServer } from "../contexts/worklog/application/check-jira-server.ts";
import type { DeleteJiraToken, GetJiraConnection, SaveJiraToken } from "../contexts/worklog/application/jira-connection.ts";
import type { ListJiraLinks, RemoveJiraLink } from "../contexts/worklog/application/jira-links.ts";
import type { GetJiraSetup, SetJiraBaseUrl } from "../contexts/worklog/application/jira-setup.ts";
import type { SetDayOff, SetDayOffResult } from "../contexts/worklog/application/day-off.ts";
import type { MoveLoggedWorklog } from "../contexts/worklog/application/move-logged-worklog.ts";
import type { MyWorklog, MyWorklogDayDto, ReadMyWorklogs } from "../contexts/worklog/application/read-my-worklogs.ts";
import type { ReadWorklogCalendar, WorklogCalendarQuery } from "../contexts/worklog/application/read-worklog-calendar.ts";
import type { ReadWorklogReminder, SetReminderTimes } from "../contexts/worklog/application/worklog-reminder.ts";
import type { GetRuleSet } from "../contexts/logging-rules/application/get-rule-set.ts";
import type { ListRuleSets } from "../contexts/logging-rules/application/list-rule-sets.ts";
import type { ActivateRuleSet, CreateRuleSet, DeleteRuleSet, RenameRuleSet } from "../contexts/logging-rules/application/manage-rule-sets.ts";
import type { SaveRuleSet, SaveRuleSetCommand } from "../contexts/logging-rules/application/save-rule-set.ts";
import type { ReviewInstruction } from "../contexts/logging-rules/application/review-instruction.ts";
import type { GetRuleSetShare, ShareRuleSet, UnshareRuleSet } from "../contexts/logging-rules/application/share-rule-set.ts";
import type { CopySharedRuleSet, GetSharedRuleSet, ListSharedRuleSets } from "../contexts/logging-rules/application/shared-rule-sets.ts";
import type { RuleSetShare, SharedRuleSet, SharedRuleSetSummary } from "../contexts/logging-rules/domain/rule-set-share.ts";
import type { RuleSetDetail, RuleSetSnapshot, RuleSetSummary } from "../contexts/logging-rules/domain/rule-set.ts";
import { MAX_INSTRUCTION_LENGTH } from "../contexts/logging-rules/domain/instruction.ts";
import { MAX_JIRA_PREFIX_LENGTH, MAX_LOG_TICKET_LENGTH, RULE_SET_LIMITS } from "../contexts/logging-rules/domain/project-mapping.ts";
import type { GetChat, StartNewChat } from "../contexts/worklog/application/chat-thread.ts";
import { DRAFT_LIMITS } from "../contexts/worklog/domain/worklog-draft.ts";
import type { DismissAutoLogHint, ReadAutoLogSchedule, SetAutoLogSchedule } from "../contexts/worklog/application/auto-log-schedule.ts";
import type { AutoLogResults } from "../contexts/worklog/application/auto-log-results.ts";
import type { ConfirmNotLogged } from "../contexts/worklog/application/confirm-not-logged.ts";
import type { HoldDraftEntries } from "../contexts/worklog/application/hold-draft-entries.ts";
import type { UndoAutoLog } from "../contexts/worklog/application/undo-auto-log.ts";
import type { PreviewAutoLog } from "../contexts/worklog/application/preview-auto-log.ts";
import { AUTO_LOG_WHENS } from "../contexts/worklog/domain/auto-log-schedule.ts";
import type { MoveDraftEntries } from "../contexts/worklog/application/move-draft-entries.ts";
import type { GetDraftDay, SaveDraftDay } from "../contexts/worklog/application/save-draft-day.ts";
import type { SendChatMessage } from "../contexts/worklog/application/send-chat-message.ts";
import type { PreviewLogBatch } from "../contexts/worklog/application/preview-log-batch.ts";
import type { LogDraftBatch } from "../contexts/worklog/application/log-draft-batch.ts";
import type { CheckRuleTickets, RuleTicketCheckDto } from "../contexts/worklog/application/check-rule-tickets.ts";
import type { ReadTicketTitles } from "../contexts/worklog/application/read-ticket-titles.ts";
import type { DeleteEditExample, ListEditExamples } from "../contexts/worklog/application/edit-examples.ts";
import { JIRA_FLAVORS } from "../shared/ports/jira-gateway.port.ts";

/** Id của tool trong metadata route, danh mục tool và tiền tố URL (088 D-1, ADR-0028). */
export const WORKLOG_ASSISTANT_TOOL = "worklog-assistant";

/** Phần của `Deps` mà route `/api/worklog-assistant/*` dùng (088 D-2, 089 D-6, 090 D-6, 091 D-6, 092 D-6, 093 D-6, 094 D-6). */
export interface WorklogAssistantApiDeps {
  readonly getJiraSetup: GetJiraSetup;
  readonly setJiraBaseUrl: SetJiraBaseUrl;
  readonly checkJiraServer: CheckJiraServer;
  readonly getJiraConnection: GetJiraConnection;
  readonly saveJiraToken: SaveJiraToken;
  readonly deleteJiraToken: DeleteJiraToken;
  readonly checkJiraConnection: CheckJiraConnection;
  readonly listJiraLinks: ListJiraLinks;
  readonly removeJiraLink: RemoveJiraLink;
  readonly readMyWorklogs: ReadMyWorklogs;
  /** 204: chuyển ngày một worklog đã log của chính người gọi. */
  readonly moveLoggedWorklog: MoveLoggedWorklog;
  readonly readWorklogCalendar: ReadWorklogCalendar;
  readonly setDayOff: SetDayOff;
  readonly readWorklogReminder: ReadWorklogReminder;
  readonly setReminderTimes: SetReminderTimes;
  /** 093 (context Logging Rules): bộ rule của chính người gọi. 094: nhiều bộ, bộ đang dùng, xoá mềm. */
  readonly getRuleSet: GetRuleSet;
  readonly saveRuleSet: SaveRuleSet;
  readonly listRuleSets: ListRuleSets;
  readonly createRuleSet: CreateRuleSet;
  readonly renameRuleSet: RenameRuleSet;
  readonly activateRuleSet: ActivateRuleSet;
  readonly deleteRuleSet: DeleteRuleSet;
  /** 100: share bộ của chính người gọi (xem trước, share, tắt share) và bộ người khác share (danh sách, chi tiết, copy). */
  readonly getRuleSetShare: GetRuleSetShare;
  readonly shareRuleSet: ShareRuleSet;
  readonly unshareRuleSet: UnshareRuleSet;
  readonly listSharedRuleSets: ListSharedRuleSets;
  readonly getSharedRuleSet: GetSharedRuleSet;
  readonly copySharedRuleSet: CopySharedRuleSet;
  /** 098: xem lại instruction bằng AI (không đọc/ghi bộ rule). */
  readonly reviewInstruction: ReviewInstruction;
  /** 095: nháp theo ngày + chat soạn nháp của chính người gọi. */
  readonly getDraftDay: GetDraftDay;
  readonly saveDraftDay: SaveDraftDay;
  readonly moveDraftEntries: MoveDraftEntries;
  /** 205: giữ lại dòng nháp, lịch tự log và phần nhìn trước của chính người gọi. */
  readonly holdDraftEntries: HoldDraftEntries;
  readonly readAutoLogSchedule: ReadAutoLogSchedule;
  readonly setAutoLogSchedule: SetAutoLogSchedule;
  readonly dismissAutoLogHint: DismissAutoLogHint;
  readonly previewAutoLog: PreviewAutoLog;
  /** 206: xác nhận dòng chưa rõ là chưa có trên Jira; kết quả tự log của chính người gọi. */
  readonly confirmNotLogged: ConfirmNotLogged;
  readonly autoLogResults: AutoLogResults;
  /** 207: hoàn tác một lần tự log của chính người gọi. */
  readonly undoAutoLog: UndoAutoLog;
  readonly getChat: GetChat;
  readonly startNewChat: StartNewChat;
  readonly sendChatMessage: SendChatMessage;
  /** 096: kiểm trước và log hàng loạt nháp của chính người gọi lên Jira. */
  readonly previewLogBatch: PreviewLogBatch;
  readonly logDraftBatch: LogDraftBatch;
  /** 093b: kiểm ticket của một phiên bản bộ rule của chính người gọi trên Jira (chỉ đọc). */
  readonly checkRuleTickets: CheckRuleTickets;
  /** 201: title ticket cho bảng nháp, bằng kết nối Jira của chính người gọi (chỉ đọc). */
  readonly readTicketTitles: ReadTicketTitles;
  /** 099: ví dụ sửa của chính người gọi, theo bộ rule (xem, xoá). */
  readonly listEditExamples: ListEditExamples;
  readonly deleteEditExample: DeleteEditExample;
}

/** (102 D-2) `flavor` tuỳ chọn: vắng = giữ loại đang lưu; giá trị khác `server`/`cloud` (kể cả `null`) → 400. */
const baseUrlSchema = z.object({ baseUrl: z.string(), flavor: z.enum(JIRA_FLAVORS).optional() }).strict();
const checkSchema = z.object({ baseUrl: z.string().optional() }).strict();
/**
 * 089 D-6: người dùng chỉ gửi thông tin đăng nhập của mình; không `userId`, khoá/tên Jira hay địa chỉ (trường thừa → 400). (102 D-8) Một
 * trong: `{ token }` (PAT Jira Server/DC) · `{ email, apiToken }` (Jira Cloud). Khoá thừa/thiếu, kiểu sai → `invalid_input`.
 */
const tokenSchema = z.union([z.object({ token: z.string() }).strict(), z.object({ email: z.string(), apiToken: z.string() }).strict()]);
/**
 * Trần byte thân các route ghi của Cài đặt/Kết nối Jira (102): địa chỉ Jira hay email (≤ 254) + token (≤ 512) đã escape (≤ 6 byte/đơn vị)
 * còn dư nhiều; quá trần → `400 invalid_input` trước khi parse (router, `createApiRouter`).
 */
export const MAX_JIRA_SETTINGS_BODY_BYTES = 16 * 1024;
const emptySchema = z.object({}).strict();
/** Tham số query duy nhất của `GET /worklogs` (090 D-6). */
const WORKLOG_DAY_QUERY_KEYS: ReadonlySet<string> = new Set(["date"]);
/** Thân `POST /worklogs/move` (204): strict, bốn chuỗi; kiểm nghiệp vụ ở `MoveLoggedWorklog`. */
const worklogMoveBodySchema = z.object({ worklogId: z.string().max(100), issueKey: z.string().max(300), fromDate: z.string().max(100), toDate: z.string().max(100) }).strict();
/** Trần byte thân `POST /worklogs/move`: bốn chuỗi đã escape + khoá. */
export const MAX_WORKLOG_MOVE_BODY_BYTES = 1024 + 6 * 600;
/** Tham số query của `GET /calendar` (091 D-6): không khoá nào, hoặc đúng một trong hai, một lần. */
const CALENDAR_QUERY_KEYS: ReadonlySet<string> = new Set(["month", "week"]);
/** Thân của `PUT /reminder/times` (092 D-6): strict (khoá lạ, `userId`… → 400); phần tử sai dạng do domain trả `invalid_time` kèm vị trí. */
const reminderTimesSchema = z.object({ times: z.array(z.unknown()) }).strict();
/**
 * Thân của `PUT /rules` (093 D-6): strict ở mọi tầng, mọi khoá bắt buộc; chuỗi chưa chuẩn hoá (domain chuẩn hoá + kiểm, trả `invalid_rule_set`).
 * Khoá lạ (`userId`…), sai kiểu, `kind` ngoài A/B, mảng > 1000 phần tử, chuỗi thô > `MAX_RAW_RULE_STRING` → `invalid_input`.
 */
const MAX_BODY_ARRAY = 1000;
/**
 * Trần độ dài một chuỗi thô (đơn vị UTF-16, trước trim/NFC). Gấp nhiều lần chuỗi hợp lệ dài nhất (khoá ticket, repo ≤ 300 code point ≤ 600 đơn vị kể cả
 * ký tự ngoài BMP; dạng NFD tiếng Việt ≤ 3 code point/ký tự = 900), nên chuỗi hợp lệ hay chỉ hơi quá giới hạn vẫn tới domain và nhận đúng
 * `too_long`; chỉ chuỗi vô lý mới bị chặn ở đây.
 */
export const MAX_RAW_RULE_STRING = 2000;
const rawString = z.string().max(MAX_RAW_RULE_STRING);
const rawStrings = z.array(rawString).max(MAX_BODY_ARRAY);
const projectMappingInputSchema = z
  .object({
    project: rawString,
    kind: z.enum(["A", "B"]),
    defaultLogTicket: rawString.nullable(),
    workTypeTickets: z.array(z.object({ workType: rawString, ticket: rawString }).strict()).max(MAX_BODY_ARRAY),
    signals: z.object({ jiraPrefixes: rawStrings, repos: rawStrings, keywords: rawStrings }).strict(),
  })
  .strict();
/**
 * Trần độ dài instruction thô (094 D-6, đơn vị UTF-16, trước NFC/`\r\n`/trim): gấp nhiều lần instruction hợp lệ dài nhất (4000 code point ≤ 8000
 * đơn vị kể cả ký tự ngoài BMP; dạng NFD tiếng Việt, `\r\n`, khoảng trắng hai đầu), nên instruction hợp lệ hay chỉ hơi quá 4000 vẫn tới domain
 * và nhận đúng `too_long`; chỉ chuỗi vô lý mới bị chặn (`invalid_input`). Thay cho `MAX_RAW_RULE_STRING` (nhỏ hơn giới hạn instruction).
 */
export const MAX_RAW_INSTRUCTION = 20_000;
/** ID bộ trong thân (094): số nguyên an toàn dương; 0, chuỗi "1", `null`, số thực → `invalid_input`. */
const ruleSetIdSchema = z.number().int().positive();
/** 094: thêm hai khoá tuỳ chọn `ruleSetId`, `instruction`; thân 093 `{ baseVersion, rows }` giữ nguyên nghĩa (bộ đang dùng, instruction giữ nguyên). */
const ruleSetBodySchema = z
  .object({
    baseVersion: z.number().int().nullable(),
    rows: z.array(projectMappingInputSchema).max(MAX_BODY_ARRAY),
    ruleSetId: ruleSetIdSchema.optional(),
    instruction: z.string().max(MAX_RAW_INSTRUCTION).optional(),
  })
  .strict();
/**
 * Thân `POST /rules/instruction-review` (098 D-6): strict, đúng hai khoá; cùng schema dòng và trần chuỗi thô với `PUT /rules`. Không nhận
 * `ruleSetId`/`baseVersion` (route không đọc, không ghi bộ rule): khoá lạ → `invalid_input`.
 */
const instructionReviewBodySchema = z
  .object({
    instruction: z.string().max(MAX_RAW_INSTRUCTION),
    rows: z.array(projectMappingInputSchema).max(MAX_BODY_ARRAY),
  })
  .strict();
/** Trần tên bộ thô (094 D-6, đơn vị UTF-16): tên 101 ký tự (kể cả NFD, ngoài BMP) vẫn tới domain và nhận `too_long`. */
export const MAX_RAW_RULE_SET_NAME = 1000;
const ruleSetNameBodySchema = z.object({ name: z.string().max(MAX_RAW_RULE_SET_NAME) }).strict();
const activeRuleSetBodySchema = z.object({ ruleSetId: ruleSetIdSchema }).strict();
/** 100: thân `PUT /rule-sets/:id/share`. */
const shareBodySchema = z.object({ version: z.number().int().positive() }).strict();
/** 100: thân `POST /shared-rule-sets/:id/copy` (tên thô như `POST /rule-sets`). */
const copySharedBodySchema = z.object({ version: z.number().int().positive(), name: z.string().max(MAX_RAW_RULE_SET_NAME) }).strict();
/** Trần byte của thân các route thao tác bộ (094; 100: share, copy: `POST /rule-sets`, `PATCH /rule-sets/:id`, `PUT /active-rule-set`): dư cho tên thô tối đa đã escape. */
export const MAX_RULE_SET_OP_BODY_BYTES = 16 * 1024;

/**
 * Số byte JSON (UTF-8, không escape) của bộ rule hợp lệ lớn nhất theo giới hạn của spec (093 D-2, D-3): đủ 50 dòng, mọi danh sách đủ số mục,
 * mọi chuỗi đủ độ dài tối đa và mỗi ký tự 4 byte; cộng dư cho khoá, ngoặc, dấu phẩy.
 */
export function maxValidRuleSetBodyBytes(): number {
  const L = RULE_SET_LIMITS;
  const str = (chars: number): number => chars * 4 + 3; // nội dung + 2 nháy + dấu phẩy
  const row =
    200 + // khoá của dòng, `kind`, ngoặc
    str(L.projectLength) +
    str(MAX_LOG_TICKET_LENGTH) +
    L.workTypeTickets * (30 + str(L.workTypeLength) + str(MAX_LOG_TICKET_LENGTH)) +
    L.signalItems * (str(MAX_JIRA_PREFIX_LENGTH) + str(L.repoLength) + str(L.keywordLength));
  // 094: `ruleSetId` (số) + `instruction` hợp lệ dài nhất (`\n`/`\t` escape 2 byte, mọi ký tự khác ≤ 4 byte).
  const extra094 = 40 + 20 + str(MAX_INSTRUCTION_LENGTH);
  return 100 + L.rows * row + extra094;
}
/**
 * Trần byte của thân `PUT /rules` (~7,3 MB): gấp đôi bộ hợp lệ lớn nhất (8 byte/ký tự, hơn cả escape `\uXXXX` 6 byte của ký tự BMP),
 * nên bộ hợp lệ gửi bình thường luôn lọt (chỉ độn dòng trống/khoảng trắng vô lý mới chạm trần); quá trần → `400 invalid_input` trước khi parse JSON.
 */
export const MAX_RULES_BODY_BYTES = 2 * maxValidRuleSetBodyBytes();

/**
 * Trần độ dài chuỗi thô của 095 (đơn vị UTF-16, trước trim/NFC): gấp nhiều lần giới hạn hợp lệ (tin 2000, ticket ≤ ~255, tham chiếu 300,
 * description 1000 code point), nên chuỗi hợp lệ hay chỉ hơi quá vẫn tới domain và nhận đúng mã lỗi; chỉ chuỗi vô lý mới bị chặn (`invalid_input`).
 */
export const MAX_RAW_CHAT_TEXT = 8000;
export const MAX_RAW_DRAFT_TICKET = 300;
export const MAX_RAW_DRAFT_WORK_REF = 1000;
export const MAX_RAW_DRAFT_DESCRIPTION = 2000;
/** Số dòng thô tối đa trong thân `PUT /drafts/:date`: 31–40 dòng tới domain (`too_many_entries`), quá mức này → `invalid_input`. */
export const MAX_RAW_DRAFT_ENTRIES = 40;
const chatMessageBodySchema = z.object({ text: z.string().max(MAX_RAW_CHAT_TEXT), boardDate: z.string().max(100) }).strict();
const draftEntryBodySchema = z
  .object({
    id: z.number().int().positive().nullable(),
    logTicket: z.string().max(MAX_RAW_DRAFT_TICKET).nullable(),
    workRef: z.string().max(MAX_RAW_DRAFT_WORK_REF).nullable(),
    durationMinutes: z.number().nullable(),
    description: z.string().max(MAX_RAW_DRAFT_DESCRIPTION),
    // 205: chỉ cho dòng mới; dòng đã có thì đổi qua `POST /drafts/hold`, để tab cũ không ghi đè dấu.
    held: z.boolean().optional(),
    // 206: như `held`, cho Hoàn tác xoá dòng; dòng đã có thì bỏ dấu qua `POST /drafts/confirm-not-logged`.
    uncertain: z.boolean().optional(),
    // 206: ticket đã gửi đi cùng `uncertain` khi Hoàn tác. Chỉ nhận khoá ticket (server tự dựng link, không nhận địa chỉ).
    uncertainTicket: z.string().refine(isJiraIssueKey).optional(),
  })
  .strict()
  .refine((e) => (e.held === undefined && e.uncertain === undefined) || e.id === null)
  .refine((e) => e.uncertainTicket === undefined || e.uncertain === true);
const draftDayBodySchema = z.object({ baseVersion: z.number().int().nonnegative(), entries: z.array(draftEntryBodySchema).max(MAX_RAW_DRAFT_ENTRIES) }).strict();
/** Thân `POST /drafts/move` (202): 1–30 id nguyên dương, không lặp. */
const draftMoveBodySchema = z
  .object({ fromDate: z.string().max(100), toDate: z.string().max(100), entryIds: z.array(z.number().int().positive()).min(1).max(DRAFT_LIMITS.entriesPerDay) })
  .strict()
  .refine((b) => new Set(b.entryIds).size === b.entryIds.length);
/** Trần byte thân `POST /drafts/move`: hai ngày đã escape + 30 id + khoá. */
export const MAX_DRAFT_MOVE_BODY_BYTES = 1024 + 2 * 100 * 6 + DRAFT_LIMITS.entriesPerDay * 25;
/** Banner hiện tối đa 31 ngày nháp gần nhất, dư gấp ba. */
const MAX_AUTO_LOG_DISMISS_IDS = 100;
/** Thân `POST /drafts/hold` (205). */
const draftHoldBodySchema = z
  .object({ date: z.string().max(100), entryIds: z.array(z.number().int().positive()).min(1).max(DRAFT_LIMITS.entriesPerDay), held: z.boolean() })
  .strict()
  .refine((b) => new Set(b.entryIds).size === b.entryIds.length);
/** Trần byte thân `POST /drafts/hold`: như `POST /drafts/move`. */
export const MAX_DRAFT_HOLD_BODY_BYTES = MAX_DRAFT_MOVE_BODY_BYTES;
/** Thân `POST /drafts/confirm-not-logged` (206), trần byte như `POST /drafts/hold`. */
const confirmNotLoggedBodySchema = z
  .object({ date: z.string().max(100), entryIds: z.array(z.number().int().positive()).min(1).max(DRAFT_LIMITS.entriesPerDay) })
  .strict()
  .refine((b) => new Set(b.entryIds).size === b.entryIds.length);
/** Thân `POST /auto-log/results/dismiss` (206): id các kết quả banner đang hiện. */
const autoLogDismissBodySchema = z.object({ ids: z.array(z.number().int().positive()).min(1).max(MAX_AUTO_LOG_DISMISS_IDS) }).strict();
/** Thân `POST /auto-log/results/undo` (207): id của đúng một kết quả. */
const autoLogUndoBodySchema = z.object({ id: z.number().int().positive() }).strict();
/** Tham số query của `GET /auto-log/result` (206): `date`, đúng một lần. */
const AUTO_LOG_RESULT_QUERY_KEYS: ReadonlySet<string> = new Set(["date"]);
/** Thân `PUT /auto-log/schedule` (205): tắt, hoặc giờ + ngưỡng (kèm `enabled: true` khi bật). Giờ và ngưỡng do domain kiểm. */
const autoLogWeekdaySchema = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6), z.literal(7)]);
const autoLogScheduleBodySchema = z.union([
  z.object({ enabled: z.literal(false) }).strict(),
  z
    .object({
      enabled: z.literal(true).optional(),
      days: z.array(z.object({ weekday: autoLogWeekdaySchema, time: z.string().max(20), when: z.enum(AUTO_LOG_WHENS) }).strict()).max(14),
      thresholdMinutes: z.number(),
    })
    .strict(),
]);
/** Trần byte thân `PUT /auto-log/schedule`: 14 thứ đã escape + khoá. */
export const MAX_AUTO_LOG_SCHEDULE_BODY_BYTES = 4 * 1024;
/** Tham số query của `GET /auto-log/preview` (205): `date` bắt buộc, `check` tuỳ chọn, mỗi khoá một lần. */
const AUTO_LOG_PREVIEW_QUERY_KEYS: ReadonlySet<string> = new Set(["date", "check"]);
/** Trần byte thân `POST /chat/messages`: tin thô tối đa, mỗi đơn vị escape ≤ 6 byte (`\uXXXX`), cộng khoá + ngày. */
export const MAX_CHAT_MESSAGE_BODY_BYTES = MAX_RAW_CHAT_TEXT * 6 + 1024;
/** Trần byte thân `POST /chat/new` (`{}`). */
export const MAX_EMPTY_BODY_BYTES = 1024;
/** Trần byte thân `PUT /drafts/:date` (~0,8 MB): số dòng thô tối đa × dòng thô dài nhất đã escape (6 byte/đơn vị) + khoá. */
export const MAX_DRAFT_DAY_BODY_BYTES = 1024 + MAX_RAW_DRAFT_ENTRIES * (200 + 6 * (MAX_RAW_DRAFT_TICKET + MAX_RAW_DRAFT_WORK_REF + MAX_RAW_DRAFT_DESCRIPTION));
/** Tham số query duy nhất của `GET /drafts` (095 D-11): `date`, đúng một lần. */
const DRAFT_DAY_QUERY_KEYS: ReadonlySet<string> = new Set(["date"]);
/** Tham số query duy nhất của `GET /log-batch/preview` (096 D-12): `dates`, một lần, các ngày cách nhau dấu phẩy. */
const LOG_BATCH_PREVIEW_QUERY_KEYS: ReadonlySet<string> = new Set(["dates"]);
/** Tham số query duy nhất của `GET /ticket-titles` (201): `keys`, một lần, các khoá cách nhau dấu phẩy. */
const TICKET_TITLES_QUERY_KEYS: ReadonlySet<string> = new Set(["keys"]);
/** Trần thô ở HTTP (096 D-12): đủ rộng để use case trả mã nghiệp vụ (`invalid_date` khi > 31 ngày, `too_many_lines` khi > 30 dòng). */
const MAX_RAW_LOG_BATCH_DAYS = 100;
const MAX_RAW_LOG_BATCH_ENTRY_IDS = 1000;
/** Thân `POST /log-batch` (096 D-12): strict ở mọi tầng; kiểm nghiệp vụ (ngày, phiên bản, id) ở `LogDraftBatch`. */
const logBatchBodySchema = z
  .object({
    days: z.array(z.object({ date: z.string().max(100), version: z.number() }).strict()).max(MAX_RAW_LOG_BATCH_DAYS),
    entryIds: z.array(z.number()).max(MAX_RAW_LOG_BATCH_ENTRY_IDS),
    // 192 AC-30: giờ bắt đầu hộp xác nhận đã hiện; vắng với tab mở từ bản cũ.
    starts: z.array(z.object({ entryId: z.number(), startTime: z.string().max(10) }).strict()).max(MAX_RAW_LOG_BATCH_ENTRY_IDS).optional(),
  })
  .strict();
/** Trần byte của thân `POST /log-batch`: 100 ngày × ~150 byte + 1000 id × ~25 byte + 1000 giờ × ~70 byte + dư. */
export const MAX_LOG_BATCH_BODY_BYTES = 1024 + MAX_RAW_LOG_BATCH_DAYS * 150 + MAX_RAW_LOG_BATCH_ENTRY_IDS * 95;

/** (113 D-4) Worklog trong DTO `GET /worklogs`: khoá `description` chỉ có khi khác `null`; các khoá khác như 090 D-6. */
function myWorklogDtoOf({ description, ...worklog }: MyWorklog) {
  return description === null ? worklog : { ...worklog, description };
}
function myWorklogDayDtoOf(day: MyWorklogDayDto) {
  return { ...day, worklogs: day.worklogs.map(myWorklogDtoOf) };
}

/** `RuleSetDto` (093 D-6): `id` là ID bộ; `rows` dạng chuẩn (mẫu `{số}`, `{tên}`). Hình dạng đóng băng bởi e2e 093: không instruction, không tên (094 D-6). */
function ruleSetDtoOf(snapshot: RuleSetSnapshot) {
  return { id: snapshot.ruleSetId, version: snapshot.version, savedAt: snapshot.savedAt, rows: snapshot.rows };
}

/** `RuleSetSummaryDto` (094 D-6). */
function ruleSetSummaryDtoOf(s: RuleSetSummary) {
  return { id: s.id, name: s.name, active: s.active, version: s.version, savedAt: s.savedAt };
}

/** `RuleSetDetailDto` (094 D-6) = tóm tắt + `rows` + `instruction`. */
function ruleSetDetailDtoOf(d: RuleSetDetail) {
  return { ...ruleSetSummaryDtoOf(d), rows: d.rows, instruction: d.instruction };
}

/** `RuleSetShareDto` (100 D-6): không `ruleSetId` (đã ở URL). */
function ruleSetShareDtoOf(s: RuleSetShare) {
  return { version: s.version, name: s.name, sharedAt: s.sharedAt };
}

/** `SharedRuleSetSummaryDto` (100 D-6): chỉ các khoá này (không userId, email, savedAt, bộ khác của chủ). */
function sharedRuleSetSummaryDtoOf(s: SharedRuleSetSummary) {
  return { id: s.id, name: s.name, ownerName: s.ownerName, version: s.version, sharedAt: s.sharedAt, projectCount: s.projectCount };
}

/** `SharedRuleSetDto` (100 D-6) = tóm tắt + `rows` + `instruction` của phiên bản ghim. Dùng cho cả `preview` của chủ. */
function sharedRuleSetDtoOf(s: SharedRuleSet) {
  return { ...sharedRuleSetSummaryDtoOf(s), rows: s.rows, instruction: s.instruction };
}

/** `:userId` của route admin: số nguyên dương thập phân, không số 0 đầu. */
const USER_ID = /^[1-9][0-9]{0,14}$/;

/** 093b D-8: `:id` và `version` của `GET /rule-sets/:id/ticket-check`: số nguyên dương thập phân, không số 0 đầu, ≤ 2^31−1. Sai → `null`. */
function int31Of(raw: string | undefined): number | null {
  if (raw === undefined || !/^[1-9][0-9]{0,9}$/.test(raw)) return null;
  const n = Number(raw);
  return n <= 2_147_483_647 ? n : null;
}

/** `RuleTicketCheckDto` (093b D-8): dựng lại tường minh, đúng bốn khoá; ticket chỉ `{ key, status }`. */
function ruleTicketCheckDtoOf(c: RuleTicketCheckDto) {
  return { ruleSetId: c.ruleSetId, version: c.version, tickets: c.tickets.map((t) => ({ key: t.key, status: t.status })), stopped: c.stopped };
}

/** Status HTTP của lỗi Lưu token (089 D-6; 102 D-8: `invalid_email` 400, `flavor_mismatch` 409). */
const SAVE_ERROR_STATUS = {
  invalid_token: 400,
  invalid_email: 400,
  flavor_mismatch: 409,
  jira_url_not_set: 409,
  identity_mismatch: 409,
  identity_linked_elsewhere: 409,
  secret_store_unavailable: 500,
} as const;

/**
 * Route của Worklog Assistant (088 D-2, 089 D-6, 090 D-6, 091 D-6, 092 D-6, 093 D-6, 094 D-6). `actorOf(c)`: userId của người dùng hiện tại (cổng phiên đã gắn): dòng `[jira]`,
 * và là người duy nhất mà route kết nối thao tác (không route nào nhận userId của người khác trong thân).
 * Kết quả Kiểm tra (kể cả lỗi Jira) luôn `200 { result }`; 400 chỉ cho body sai / địa chỉ sai; 409 khi chưa lưu địa chỉ mà body không có.
 * Không log ở đây: use case ghi dòng `[jira]` (chỉ mã).
 */
export function registerWorklogAssistantApi(api: ApiRouter, deps: WorklogAssistantApiDeps, actorOf: (c: Context) => number): void {
  const base = `/api/${WORKLOG_ASSISTANT_TOOL}`;
  const tool = WORKLOG_ASSISTANT_TOOL;

  // Member được cấp tool chỉ biết đã/chưa đặt địa chỉ (Câu hỏi 4).
  api.route("GET", `${base}/setup`, { tool, access: "read" }, (c: Context) => c.json(deps.getJiraSetup.forMember()));

  api.route("GET", `${base}/admin/jira`, { tool, access: "read", adminOnly: true }, (c: Context) => c.json(deps.getJiraSetup.forAdmin()));

  // 102 D-2: loại Jira cho mọi người được cấp tool (chọn form Kết nối, câu "chưa kết nối"); không gọi Jira, không cần địa chỉ đã đặt.
  api.route("GET", `${base}/jira-flavor`, { tool, access: "read" }, (c: Context) => {
    c.header("Cache-Control", "no-store");
    return c.json(deps.getJiraSetup.flavor());
  });

  // Response giữ đúng `{ baseUrl, insecure }` (088; e2e đã khoá so `toEqual`), kể cả khi có `flavor` (102 D-2).
  api.route("PUT", `${base}/admin/jira`, { tool, access: "write", maxBodyBytes: MAX_JIRA_SETTINGS_BODY_BYTES, notUserAction: true }, async (c: Context) => {
    const parsed = baseUrlSchema.safeParse(await jsonBodyOf(c));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    const { baseUrl, flavor } = parsed.data;
    const result = deps.setJiraBaseUrl.set(baseUrl, actorOf(c), flavor);
    if (!result.ok) return c.json({ error: result.error, reason: result.reason }, 400);
    return c.json({ baseUrl: result.baseUrl, insecure: result.insecure });
  });

  // Kiểm tra không lưu gì (D-2). `write` vì gọi hệ ngoài; signal của request huỷ lời gọi Jira khi trình duyệt đóng kết nối.
  api.route("POST", `${base}/admin/jira/check`, { tool, access: "write", maxBodyBytes: MAX_JIRA_SETTINGS_BODY_BYTES, notUserAction: true }, async (c: Context) => {
    const parsed = checkSchema.safeParse(await jsonBodyOf(c));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    const { baseUrl } = parsed.data;
    const outcome = await deps.checkJiraServer.check(baseUrl !== undefined ? { baseUrl } : {}, { signal: c.req.raw.signal });
    if (outcome.ok) return c.json({ result: outcome.result });
    if (outcome.error === "jira_url_not_set") return c.json({ error: outcome.error }, 409);
    return c.json({ error: outcome.error, reason: outcome.reason }, 400);
  });

  // ---- 089 D-6: Kết nối Jira của chính người gọi (currentUserId) + liên kết của thành viên (admin). Mọi response `no-store`. ----
  const parseBody = async <T>(c: Context, schema: z.ZodType<T>): Promise<T | undefined> => {
    const parsed = schema.safeParse(await jsonBodyOf(c));
    return parsed.success ? parsed.data : undefined;
  };

  api.route("GET", `${base}/connection`, { tool, access: "read" }, (c: Context) => {
    c.header("Cache-Control", "no-store");
    const outcome = deps.getJiraConnection.read(actorOf(c));
    return outcome.ok ? c.json(outcome.view) : c.json({ error: outcome.error }, 409);
  });

  // `self`: mọi người có tool tự lưu token của mình. Token chỉ đi tới Jira (địa chỉ hiện tại) và vào kernel niêm phong, không vào response/log.
  // (102 D-8) Email + API token Cloud cũng vậy: không bao giờ trở lại trình duyệt (view không có email, token hay accountId).
  api.route("PUT", `${base}/connection`, { tool, access: "self", maxBodyBytes: MAX_JIRA_SETTINGS_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const body = await parseBody(c, tokenSchema);
    if (body === undefined) return c.json({ error: "invalid_input" }, 400);
    const input = "token" in body ? body.token : { email: body.email, apiToken: body.apiToken };
    const outcome = await deps.saveJiraToken.save(actorOf(c), input, { signal: c.req.raw.signal });
    if (outcome.ok) return c.json(outcome.view);
    if (outcome.error === "jira_check_failed") return c.json({ error: outcome.error, check: outcome.check }, 422);
    return c.json({ error: outcome.error }, SAVE_ERROR_STATUS[outcome.error]);
  });

  api.route("DELETE", `${base}/connection`, { tool, access: "self", maxBodyBytes: MAX_EMPTY_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    if ((await parseBody(c, emptySchema)) === undefined) return c.json({ error: "invalid_input" }, 400);
    const outcome = deps.deleteJiraToken.delete(actorOf(c));
    return outcome.ok ? c.json(outcome.view) : c.json({ error: outcome.error }, 409);
  });

  api.route("POST", `${base}/connection/check`, { tool, access: "self", maxBodyBytes: MAX_EMPTY_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    if ((await parseBody(c, emptySchema)) === undefined) return c.json({ error: "invalid_input" }, 400);
    const outcome = await deps.checkJiraConnection.check(actorOf(c), { signal: c.req.raw.signal });
    return outcome.ok ? c.json({ result: outcome.result, connection: outcome.view }) : c.json({ error: outcome.error }, 409);
  });

  api.route("GET", `${base}/admin/links`, { tool, access: "read", adminOnly: true }, (c: Context) => {
    c.header("Cache-Control", "no-store");
    return c.json({ links: deps.listJiraLinks.list() });
  });

  api.route("DELETE", `${base}/admin/links/:userId`, { tool, access: "write", maxBodyBytes: MAX_EMPTY_BODY_BYTES, notUserAction: true }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const raw = c.req.param("userId") ?? "";
    if (!USER_ID.test(raw) || (await parseBody(c, emptySchema)) === undefined) return c.json({ error: "invalid_input" }, 400);
    const outcome = deps.removeJiraLink.remove(Number(raw), actorOf(c));
    return outcome.ok ? c.json({ links: outcome.links }) : c.json({ error: outcome.error }, 404);
  });

  // ---- 090 D-6: worklog của chính người gọi theo ngày VN. Không nhận userId/định danh Jira; query strict: chỉ `date`, tối đa một lần. ----
  api.route("GET", `${base}/worklogs`, { tool, access: "read" }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const query = c.req.queries();
    const keys = Object.keys(query);
    if (keys.some((k) => !WORKLOG_DAY_QUERY_KEYS.has(k)) || keys.some((k) => (query[k]?.length ?? 0) !== 1)) return c.json({ error: "invalid_input" }, 400);
    const outcome = await deps.readMyWorklogs.day(actorOf(c), query["date"]?.[0], { signal: c.req.raw.signal });
    if (outcome.ok) return c.json(myWorklogDayDtoOf(outcome.day));
    switch (outcome.error) {
      case "invalid_date":
        return c.json({ error: outcome.error, today: outcome.today }, 400);
      case "jira_read_failed":
        return c.json({ error: outcome.error, read: outcome.read }, 422);
      default:
        return c.json({ error: outcome.error }, 409);
    }
  });

  // 204: chuyển ngày một worklog đã có trên Jira. `self`: sửa bằng thông tin đăng nhập của chính người gọi, chỉ worklog của họ. Không truyền
  // signal: đã sửa thì chạy tới cùng để biết kết quả. Đã tới bước sửa → 200 kèm `status`, kể cả khi Jira từ chối (như `POST /log-batch`).
  api.route("POST", `${base}/worklogs/move`, { tool, access: "self", maxBodyBytes: MAX_WORKLOG_MOVE_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const body = await readOpBody(c, worklogMoveBodySchema);
    if (body === undefined) return c.json({ error: "invalid_input" }, 400);
    const outcome = await deps.moveLoggedWorklog.move(actorOf(c), body);
    if (outcome.ok) return c.json(outcome.outcome);
    switch (outcome.error) {
      case "invalid_input":
      case "invalid_date":
        return c.json({ error: outcome.error }, 400);
      case "worklog_not_found":
        return c.json({ error: outcome.error }, 404);
      case "worklog_changed":
        return c.json({ error: outcome.error, date: outcome.date }, 409);
      case "needs_reentry":
        return c.json({ error: outcome.error, ...(outcome.reason !== undefined ? { reason: outcome.reason } : {}) }, 409);
      case "jira_check_failed":
        return c.json({ error: outcome.error, check: outcome.check }, 422);
      default:
        return c.json({ error: outcome.error }, 409);
    }
  });

  // ---- 091 D-6: lịch worklog tháng/tuần và ngày nghỉ của chính người gọi. Không nhận userId/định danh nào ngoài ngày trên đường dẫn. ----
  api.route("GET", `${base}/calendar`, { tool, access: "read" }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const query = c.req.queries();
    const keys = Object.keys(query);
    if (keys.length > 1 || keys.some((k) => !CALENDAR_QUERY_KEYS.has(k) || (query[k]?.length ?? 0) !== 1)) return c.json({ error: "invalid_input" }, 400);
    const [key] = keys;
    const value = key === undefined ? undefined : query[key]?.[0];
    const asked: WorklogCalendarQuery = key === "month" && value !== undefined ? { month: value } : key === "week" && value !== undefined ? { week: value } : {};
    const outcome = await deps.readWorklogCalendar.read(actorOf(c), asked, { signal: c.req.raw.signal });
    if (outcome.ok) return c.json(outcome.calendar);
    switch (outcome.error) {
      case "invalid_period":
        return c.json({ error: outcome.error, today: outcome.today, maxDate: outcome.maxDate }, 400);
      case "jira_read_failed":
        return c.json({ error: outcome.error, read: outcome.read, today: outcome.today, maxDate: outcome.maxDate }, 422);
      default:
        return c.json({ error: outcome.error }, 409);
    }
  });

  /** Thân của PUT/DELETE ngày nghỉ: rỗng hoặc `{}` (091 D-6); khác → `false` (400 invalid_input). */
  const emptyOrNoBody = async (c: Context): Promise<boolean> => {
    const text = await c.req.text().catch(() => undefined);
    if (text === undefined) return false;
    if (text === "") return true;
    try {
      return emptySchema.safeParse(JSON.parse(text)).success;
    } catch {
      return false;
    }
  };
  const dayOffResponse = (c: Context, outcome: SetDayOffResult): Response => {
    if (outcome.ok) return c.json({ date: outcome.date, dayOff: outcome.dayOff });
    if (outcome.error === "invalid_date") return c.json({ error: outcome.error, today: outcome.today, maxDate: outcome.maxDate }, 400);
    return c.json({ error: outcome.error }, 400);
  };
  for (const method of ["PUT", "DELETE"] as const) {
    api.route(method, `${base}/days-off/:date`, { tool, access: "self", bodyOptional: true }, async (c: Context) => {
      c.header("Cache-Control", "no-store");
      if (!(await emptyOrNoBody(c))) return c.json({ error: "invalid_input" }, 400);
      const date = c.req.param("date") ?? "";
      const outcome = method === "PUT" ? deps.setDayOff.mark(actorOf(c), date) : deps.setDayOff.unmark(actorOf(c), date);
      return dayOffResponse(c, outcome);
    });
  }

  // ---- 092 D-6: nhắc log work của chính người gọi. GET chỉ đọc bộ nhớ + DB, không bao giờ chờ Jira; không nhận query nào. ----
  api.route("GET", `${base}/reminder`, { tool, access: "read" }, (c: Context) => {
    c.header("Cache-Control", "no-store");
    if (Object.keys(c.req.queries()).length > 0) return c.json({ error: "invalid_input" }, 400);
    return c.json(deps.readWorklogReminder.read(actorOf(c)));
  });

  // `self`: route 2xx của tool phát chủ đề `worklog-assistant.reminder` tới các tab của chính người gọi (052).
  api.route("PUT", `${base}/reminder/times`, { tool, access: "self" }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const body = await parseBody(c, reminderTimesSchema);
    if (body === undefined) return c.json({ error: "invalid_input" }, 400);
    const outcome = deps.setReminderTimes.set(actorOf(c), body.times);
    if (outcome.ok) return c.json({ times: outcome.times });
    switch (outcome.error) {
      case "invalid_time":
        return c.json({ error: outcome.error, index: outcome.index }, 400);
      case "too_many_times":
        return c.json({ error: outcome.error, max: outcome.max }, 400);
      default:
        return c.json({ error: outcome.error }, 400);
    }
  });

  // ---- 093 D-6: bộ rule (context Logging Rules) của chính người gọi. Không gọi Jira, không cần địa chỉ Jira hay kết nối PAT; không log. ----
  api.route("GET", `${base}/rules`, { tool, access: "read" }, (c: Context) => {
    c.header("Cache-Control", "no-store");
    if (Object.keys(c.req.queries()).length > 0) return c.json({ error: "invalid_input" }, 400);
    const snapshot = deps.getRuleSet.forUser(actorOf(c));
    return c.json({ ruleSet: snapshot === null ? null : ruleSetDtoOf(snapshot) });
  });

  // `self`: mỗi người chỉ sửa bộ của mình (admin cũng vậy); 2xx phát chủ đề của tool tới các tab của chính người gọi (052, 092).
  api.route("PUT", `${base}/rules`, { tool, access: "self", maxBodyBytes: MAX_RULES_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const parsed = ruleSetBodySchema.safeParse(await jsonBodyOf(c));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    const { baseVersion, rows, ruleSetId, instruction } = parsed.data;
    const command: SaveRuleSetCommand = { baseVersion, rows, ...(ruleSetId !== undefined ? { ruleSetId } : {}), ...(instruction !== undefined ? { instruction } : {}) };
    const outcome = deps.saveRuleSet.save(actorOf(c), command);
    if (outcome.ok) return c.json({ changed: outcome.changed, ruleSet: ruleSetDtoOf(outcome.ruleSet) });
    switch (outcome.error) {
      case "invalid_rule_set":
        return c.json({ error: outcome.error, issues: outcome.issues }, 400);
      case "rule_set_not_found":
        return c.json({ error: outcome.error }, 404);
      default:
        return c.json({ error: outcome.error, current: outcome.current }, 409);
    }
  });

  // 098 D-6: xem lại instruction bằng AI, không trạng thái (không đọc/ghi bộ rule, không tạo phiên bản). `self`: tiêu key AI của chính người
  // gọi (như `POST /chat/messages`); trần thân như `PUT /rules`; signal của request huỷ lời gọi AI khi đóng hộp thoại / trang.
  api.route("POST", `${base}/rules/instruction-review`, { tool, access: "self", maxBodyBytes: MAX_RULES_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const parsed = instructionReviewBodySchema.safeParse(await jsonBodyOf(c));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    const outcome = await deps.reviewInstruction.review(actorOf(c), { instruction: parsed.data.instruction, rows: parsed.data.rows }, { signal: c.req.raw.signal });
    if (outcome.ok) return c.json({ instruction: outcome.instruction, findings: outcome.findings, rewrite: outcome.rewrite });
    switch (outcome.error) {
      case "instruction_empty":
        return c.json({ error: outcome.error }, 400);
      case "invalid_rule_set":
        return c.json({ error: outcome.error, issues: outcome.issues }, 400);
      case "ai_unavailable":
        return c.json({ error: outcome.error, reason: outcome.reason }, 409);
      default:
        return c.json({ error: outcome.error, reason: outcome.reason }, 502);
    }
  });

  // ---- 094 D-6: danh sách, chi tiết và thao tác bộ rule của chính người gọi. Bộ không có / của người khác / đã xoá → `404 not_found`. ----
  /** `:id` trên đường dẫn: số nguyên dương thập phân, không số 0 đầu; khác → `null` (400 invalid_input). */
  const ruleSetIdParam = (c: Context): number | null => {
    const raw = c.req.param("id") ?? "";
    return USER_ID.test(raw) ? Number(raw) : null;
  };
  const hasQuery = (c: Context): boolean => Object.keys(c.req.queries()).length > 0;
  const readOpBody = async <T>(c: Context, schema: z.ZodType<T>): Promise<T | undefined> => {
    const parsed = schema.safeParse(await jsonBodyOf(c));
    return parsed.success ? parsed.data : undefined;
  };

  api.route("GET", `${base}/rule-sets`, { tool, access: "read" }, (c: Context) => {
    c.header("Cache-Control", "no-store");
    if (hasQuery(c)) return c.json({ error: "invalid_input" }, 400);
    return c.json({ ruleSets: deps.listRuleSets.forUser(actorOf(c)).map(ruleSetSummaryDtoOf) });
  });

  api.route("GET", `${base}/rule-sets/:id`, { tool, access: "read" }, (c: Context) => {
    c.header("Cache-Control", "no-store");
    const id = ruleSetIdParam(c);
    if (id === null || hasQuery(c)) return c.json({ error: "invalid_input" }, 400);
    const outcome = deps.getRuleSet.byId(actorOf(c), id);
    return outcome.ok ? c.json({ ruleSet: ruleSetDetailDtoOf(outcome.ruleSet) }) : c.json({ error: outcome.error }, 404);
  });

  api.route("POST", `${base}/rule-sets`, { tool, access: "self", maxBodyBytes: MAX_RULE_SET_OP_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const body = await readOpBody(c, ruleSetNameBodySchema);
    if (body === undefined) return c.json({ error: "invalid_input" }, 400);
    const outcome = deps.createRuleSet.create(actorOf(c), { name: body.name });
    if (outcome.ok) return c.json({ ruleSet: ruleSetSummaryDtoOf(outcome.ruleSet) }, 201);
    switch (outcome.error) {
      case "invalid_name":
        return c.json({ error: outcome.error, code: outcome.code }, 400);
      case "too_many_rule_sets":
        return c.json({ error: outcome.error, max: outcome.max }, 409);
      default:
        return c.json({ error: outcome.error }, 409);
    }
  });

  api.route("PATCH", `${base}/rule-sets/:id`, { tool, access: "self", maxBodyBytes: MAX_RULE_SET_OP_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const id = ruleSetIdParam(c);
    const body = await readOpBody(c, ruleSetNameBodySchema);
    if (id === null || body === undefined) return c.json({ error: "invalid_input" }, 400);
    const outcome = deps.renameRuleSet.rename(actorOf(c), id, { name: body.name });
    if (outcome.ok) return c.json({ ruleSet: ruleSetSummaryDtoOf(outcome.ruleSet) });
    switch (outcome.error) {
      case "invalid_name":
        return c.json({ error: outcome.error, code: outcome.code }, 400);
      case "not_found":
        return c.json({ error: outcome.error }, 404);
      default:
        return c.json({ error: outcome.error }, 409);
    }
  });

  // Không thân (hoặc `{}`): `bodyOptional` như PUT/DELETE ngày nghỉ (091).
  api.route("DELETE", `${base}/rule-sets/:id`, { tool, access: "self", bodyOptional: true }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const id = ruleSetIdParam(c);
    if (id === null || !(await emptyOrNoBody(c))) return c.json({ error: "invalid_input" }, 400);
    const outcome = deps.deleteRuleSet.delete(actorOf(c), id);
    if (outcome.ok) return c.body(null, 204);
    return outcome.error === "not_found" ? c.json({ error: outcome.error }, 404) : c.json({ error: outcome.error }, 409);
  });

  api.route("PUT", `${base}/active-rule-set`, { tool, access: "self", maxBodyBytes: MAX_RULE_SET_OP_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const body = await readOpBody(c, activeRuleSetBodySchema);
    if (body === undefined) return c.json({ error: "invalid_input" }, 400);
    const outcome = deps.activateRuleSet.activate(actorOf(c), body.ruleSetId);
    return outcome.ok ? c.json({ ruleSets: outcome.ruleSets.map(ruleSetSummaryDtoOf) }) : c.json({ error: outcome.error }, 404);
  });
  // ---- 100 D-6: share bộ của chính người gọi; bộ người khác share. Bộ không có / của người khác / đã xoá / chủ không đủ điều kiện → 404. ----
  api.route("GET", `${base}/rule-sets/:id/share`, { tool, access: "read" }, (c: Context) => {
    c.header("Cache-Control", "no-store");
    const id = ruleSetIdParam(c);
    if (id === null || hasQuery(c)) return c.json({ error: "invalid_input" }, 400);
    const outcome = deps.getRuleSetShare.of(actorOf(c), id);
    if (!outcome.ok) return c.json({ error: outcome.error }, 404);
    const { share, outdated, preview } = outcome.view;
    return c.json({ share: share === null ? null : ruleSetShareDtoOf(share), outdated, preview: preview === null ? null : sharedRuleSetDtoOf(preview) });
  });

  api.route("PUT", `${base}/rule-sets/:id/share`, { tool, access: "self", maxBodyBytes: MAX_RULE_SET_OP_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const id = ruleSetIdParam(c);
    const body = await readOpBody(c, shareBodySchema);
    if (id === null || body === undefined || hasQuery(c)) return c.json({ error: "invalid_input" }, 400);
    const outcome = deps.shareRuleSet.share(actorOf(c), id, { version: body.version });
    if (outcome.ok) return c.json({ changed: outcome.changed, share: ruleSetShareDtoOf(outcome.share) });
    if (outcome.error === "not_found") return c.json({ error: outcome.error }, 404);
    return c.json({ error: outcome.error, current: outcome.current === null ? null : { version: outcome.current.version, savedAt: outcome.current.savedAt } }, 409);
  });

  api.route("DELETE", `${base}/rule-sets/:id/share`, { tool, access: "self", bodyOptional: true }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const id = ruleSetIdParam(c);
    if (id === null || hasQuery(c) || !(await emptyOrNoBody(c))) return c.json({ error: "invalid_input" }, 400);
    const outcome = deps.unshareRuleSet.unshare(actorOf(c), id);
    return outcome.ok ? c.body(null, 204) : c.json({ error: outcome.error }, 404);
  });

  // 093b D-8: kiểm ticket của một phiên bản bộ rule trên Jira, chỉ đọc (không phát chủ đề đẩy), chỉ bộ của chính người gọi. Lưu bộ rule
  // (`PUT /rules`) không gọi route này và không phụ thuộc Jira; trang gọi ngay sau lưu có thay đổi. Signal huỷ các lần đọc còn lại.
  api.route("GET", `${base}/rule-sets/:id/ticket-check`, { tool, access: "read" }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const id = int31Of(c.req.param("id"));
    const queries = c.req.queries();
    const values = queries["version"];
    const version = Object.keys(queries).length === 1 && values !== undefined && values.length === 1 ? int31Of(values[0]) : null;
    if (id === null || version === null) return c.json({ error: "invalid_input" }, 400);
    const outcome = await deps.checkRuleTickets.check(actorOf(c), id, version, { signal: c.req.raw.signal });
    if (outcome.ok) return c.json(ruleTicketCheckDtoOf(outcome.check));
    return outcome.error === "not_found" ? c.json({ error: outcome.error }, 404) : c.json({ error: outcome.error }, 409);
  });

  api.route("GET", `${base}/shared-rule-sets`, { tool, access: "read" }, (c: Context) => {
    c.header("Cache-Control", "no-store");
    if (hasQuery(c)) return c.json({ error: "invalid_input" }, 400);
    return c.json({ sharedRuleSets: deps.listSharedRuleSets.forUser(actorOf(c)).map(sharedRuleSetSummaryDtoOf) });
  });

  api.route("GET", `${base}/shared-rule-sets/:id`, { tool, access: "read" }, (c: Context) => {
    c.header("Cache-Control", "no-store");
    const id = ruleSetIdParam(c);
    if (id === null || hasQuery(c)) return c.json({ error: "invalid_input" }, 400);
    const outcome = deps.getSharedRuleSet.of(actorOf(c), id);
    return outcome.ok ? c.json({ sharedRuleSet: sharedRuleSetDtoOf(outcome.sharedRuleSet) }) : c.json({ error: outcome.error }, 404);
  });

  api.route("POST", `${base}/shared-rule-sets/:id/copy`, { tool, access: "self", maxBodyBytes: MAX_RULE_SET_OP_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const id = ruleSetIdParam(c);
    const body = await readOpBody(c, copySharedBodySchema);
    if (id === null || body === undefined || hasQuery(c)) return c.json({ error: "invalid_input" }, 400);
    const outcome = deps.copySharedRuleSet.copy(actorOf(c), id, { version: body.version, name: body.name });
    if (outcome.ok) return c.json({ ruleSet: ruleSetSummaryDtoOf(outcome.ruleSet) }, 201);
    switch (outcome.error) {
      case "invalid_name":
        return c.json({ error: outcome.error, code: outcome.code }, 400);
      case "not_found":
        return c.json({ error: outcome.error }, 404);
      case "share_changed":
        return c.json({ error: outcome.error, current: ruleSetShareDtoOf(outcome.current) }, 409);
      case "too_many_rule_sets":
        return c.json({ error: outcome.error, max: outcome.max }, 409);
      default:
        return c.json({ error: outcome.error }, 409);
    }
  });

  // ---- 099 D-7: ví dụ sửa của chính người gọi. Bộ không có / của người khác / đã xoá, ví dụ không có / của người khác → `404 not_found`. ----
  // Query đúng một khoá `ruleSetId` một lần, số nguyên dương thập phân; khoá lạ/lặp → 400.
  api.route("GET", `${base}/edit-examples`, { tool, access: "read" }, (c: Context) => {
    c.header("Cache-Control", "no-store");
    const queries = c.req.queries();
    const keys = Object.keys(queries);
    const values = queries["ruleSetId"];
    const raw = keys.length === 1 && values !== undefined && values.length === 1 ? values[0]! : "";
    if (!USER_ID.test(raw)) return c.json({ error: "invalid_input" }, 400);
    const outcome = deps.listEditExamples.forRuleSet(actorOf(c), Number(raw));
    return outcome.ok ? c.json(outcome.view) : c.json({ error: outcome.error }, 404);
  });

  api.route("DELETE", `${base}/edit-examples/:id`, { tool, access: "self", bodyOptional: true }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const id = ruleSetIdParam(c);
    if (id === null || hasQuery(c) || !(await emptyOrNoBody(c))) return c.json({ error: "invalid_input" }, 400);
    const outcome = deps.deleteEditExample.delete(actorOf(c), id);
    return outcome.ok ? c.json({ deleted: true }) : c.json({ error: outcome.error }, 404);
  });

  // ---- 095 D-11: nháp theo ngày + chat soạn nháp của chính người gọi. Không nhận userId; aiOrigin, token, key không bao giờ vào response. ----
  api.route("GET", `${base}/chat`, { tool, access: "read" }, (c: Context) => {
    c.header("Cache-Control", "no-store");
    if (hasQuery(c)) return c.json({ error: "invalid_input" }, 400);
    return c.json(deps.getChat.read(actorOf(c)));
  });

  // `self`: gọi AI bằng key cá nhân; signal của request huỷ lời gọi AI khi trình duyệt đóng kết nối.
  api.route("POST", `${base}/chat/messages`, { tool, access: "self", maxBodyBytes: MAX_CHAT_MESSAGE_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const body = await readOpBody(c, chatMessageBodySchema);
    if (body === undefined) return c.json({ error: "invalid_input" }, 400);
    const outcome = await deps.sendChatMessage.send(actorOf(c), { text: body.text, boardDate: body.boardDate }, { signal: c.req.raw.signal });
    if (outcome.ok) return c.json({ messages: outcome.messages, focusDate: outcome.focusDate, changedDates: outcome.changedDates });
    switch (outcome.error) {
      case "empty_message":
        return c.json({ error: "invalid_input" }, 400);
      case "message_too_long":
        return c.json({ error: outcome.error, max: outcome.max }, 400);
      case "invalid_date":
        return c.json({ error: outcome.error }, 400);
      case "ai_unavailable":
        return c.json({ error: outcome.error, reason: outcome.reason }, 409);
      case "turn_in_progress":
      case "draft_changed":
      case "batch_in_progress":
        return c.json({ error: outcome.error }, 409);
      case "future_date":
        return c.json({ error: outcome.error, dates: outcome.dates }, 422);
      case "too_many_entries":
        return c.json({ error: outcome.error, date: outcome.date, max: outcome.max }, 422);
      default:
        return c.json({ error: outcome.error, reason: outcome.reason }, 502);
    }
  });

  api.route("POST", `${base}/chat/new`, { tool, access: "self", maxBodyBytes: MAX_EMPTY_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    if ((await readOpBody(c, emptySchema)) === undefined) return c.json({ error: "invalid_input" }, 400);
    return c.json(deps.startNewChat.start(actorOf(c)));
  });

  api.route("GET", `${base}/drafts`, { tool, access: "read" }, (c: Context) => {
    c.header("Cache-Control", "no-store");
    const query = c.req.queries();
    const keys = Object.keys(query);
    const date = query["date"]?.[0];
    if (date === undefined || keys.some((k) => !DRAFT_DAY_QUERY_KEYS.has(k) || (query[k]?.length ?? 0) !== 1)) return c.json({ error: "invalid_input" }, 400);
    const outcome = deps.getDraftDay.read(actorOf(c), date);
    if (!outcome.ok) return c.json({ error: outcome.error }, 400);
    return c.json({ date: outcome.date, today: outcome.today, version: outcome.version, entries: outcome.entries });
  });

  // 192 AC-32: ngày còn nháp trong 31 ngày tới hôm nay. Chỉ đọc DB của app, không gọi Jira.
  api.route("GET", `${base}/drafts/pending`, { tool, access: "read" }, (c: Context) => {
    c.header("Cache-Control", "no-store");
    if (Object.keys(c.req.queries()).length > 0) return c.json({ error: "invalid_input" }, 400);
    return c.json(deps.getDraftDay.pending(actorOf(c)));
  });

  api.route("PUT", `${base}/drafts/:date`, { tool, access: "self", maxBodyBytes: MAX_DRAFT_DAY_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const body = await readOpBody(c, draftDayBodySchema);
    if (body === undefined) return c.json({ error: "invalid_input" }, 400);
    const outcome = deps.saveDraftDay.save(actorOf(c), c.req.param("date") ?? "", { baseVersion: body.baseVersion, entries: body.entries });
    if (outcome.ok) return c.json({ changed: outcome.changed, date: outcome.date, today: outcome.today, version: outcome.version, entries: outcome.entries });
    switch (outcome.error) {
      case "invalid_date":
        return c.json({ error: outcome.error }, 400);
      case "invalid_draft":
        return c.json({ error: outcome.error, issues: outcome.issues }, 400);
      case "batch_in_progress":
        return c.json({ error: outcome.error }, 409);
      default:
        return c.json({ error: outcome.error, current: outcome.current }, 409);
    }
  });

  // 202 D-5: chuyển các dòng nháp sang ngày khác (`toDate` = `fromDate`: không đổi gì). Chỉ ghi DB của app, không gọi AI hay Jira.
  api.route("POST", `${base}/drafts/move`, { tool, access: "self", maxBodyBytes: MAX_DRAFT_MOVE_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const body = await readOpBody(c, draftMoveBodySchema);
    if (body === undefined) return c.json({ error: "invalid_input" }, 400);
    const outcome = deps.moveDraftEntries.move(actorOf(c), body);
    if (outcome.ok) return c.json({ changed: outcome.changed, changedDates: outcome.changedDates });
    switch (outcome.error) {
      case "invalid_date":
        return c.json({ error: outcome.error }, 400);
      case "too_many_entries":
        return c.json({ error: outcome.error, date: outcome.date, max: outcome.max }, 422);
      default:
        return c.json({ error: outcome.error }, 409);
    }
  });

  // ---- 205: hẹn giờ tự log (ADR-0077). Chỉ của chính người gọi; không route nào ở đây ghi lên Jira. ----
  api.route("POST", `${base}/drafts/hold`, { tool, access: "self", maxBodyBytes: MAX_DRAFT_HOLD_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const body = await readOpBody(c, draftHoldBodySchema);
    if (body === undefined) return c.json({ error: "invalid_input" }, 400);
    const outcome = deps.holdDraftEntries.hold(actorOf(c), body);
    return outcome.ok ? c.json({ changed: outcome.changed }) : c.json({ error: outcome.error }, outcome.error === "invalid_date" ? 400 : 409);
  });

  // 206: dòng chưa rõ, người dùng đã kiểm trên Jira và thấy chưa có.
  api.route("POST", `${base}/drafts/confirm-not-logged`, { tool, access: "self", maxBodyBytes: MAX_DRAFT_HOLD_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const body = await readOpBody(c, confirmNotLoggedBodySchema);
    if (body === undefined) return c.json({ error: "invalid_input" }, 400);
    const outcome = deps.confirmNotLogged.confirm(actorOf(c), body);
    return outcome.ok ? c.json({ changed: outcome.changed }) : c.json({ error: outcome.error }, outcome.error === "invalid_date" ? 400 : 409);
  });

  // 206 AC-11: kết quả của một ngày cho trang ngày, còn cả sau khi đóng banner. Banner đọc phần chưa đóng ở `GET /reminder`.
  api.route("GET", `${base}/auto-log/result`, { tool, access: "read" }, (c: Context) => {
    c.header("Cache-Control", "no-store");
    const query = c.req.queries();
    const date = query["date"]?.[0];
    if (date === undefined || Object.keys(query).some((k) => !AUTO_LOG_RESULT_QUERY_KEYS.has(k) || (query[k]?.length ?? 0) !== 1)) return c.json({ error: "invalid_input" }, 400);
    const outcome = deps.autoLogResults.ofDay(actorOf(c), date);
    return outcome.ok ? c.json({ result: outcome.result }) : c.json({ error: outcome.error }, 400);
  });

  api.route("POST", `${base}/auto-log/results/dismiss`, { tool, access: "self", maxBodyBytes: MAX_AUTO_LOG_SCHEDULE_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const body = await readOpBody(c, autoLogDismissBodySchema);
    if (body === undefined) return c.json({ error: "invalid_input" }, 400);
    deps.autoLogResults.dismiss(actorOf(c), body.ids);
    return c.json({ dismissed: true });
  });

  // 207: xoá trên Jira các worklog lần tự log đó đã tạo, trả dòng về nháp. Đã tới Jira thì luôn 200 kèm kết quả từng dòng.
  api.route("POST", `${base}/auto-log/results/undo`, { tool, access: "self", maxBodyBytes: MAX_EMPTY_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const body = await readOpBody(c, autoLogUndoBodySchema);
    if (body === undefined) return c.json({ error: "invalid_input" }, 400);
    const outcome = await deps.undoAutoLog.undo(actorOf(c), body.id);
    if (outcome.ok) return c.json(outcome.undo);
    switch (outcome.error) {
      case "result_not_found":
        return c.json({ error: outcome.error }, 404);
      case "needs_reentry":
        return c.json({ error: outcome.error, ...(outcome.reason !== undefined ? { reason: outcome.reason } : {}) }, 409);
      case "jira_check_failed":
        return c.json({ error: outcome.error, check: outcome.check }, 422);
      default:
        return c.json({ error: outcome.error }, 409);
    }
  });

  api.route("GET", `${base}/auto-log/schedule`, { tool, access: "read" }, (c: Context) => {
    c.header("Cache-Control", "no-store");
    if (hasQuery(c)) return c.json({ error: "invalid_input" }, 400);
    return c.json(deps.readAutoLogSchedule.read(actorOf(c)));
  });

  api.route("PUT", `${base}/auto-log/schedule`, { tool, access: "self", maxBodyBytes: MAX_AUTO_LOG_SCHEDULE_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const body = await readOpBody(c, autoLogScheduleBodySchema);
    if (body === undefined) return c.json({ error: "invalid_input" }, 400);
    const outcome = deps.setAutoLogSchedule.set(actorOf(c), body);
    if (outcome.ok) return c.json(outcome.view);
    switch (outcome.error) {
      case "invalid_time":
      case "duplicate_weekday":
        return c.json({ error: outcome.error, weekday: outcome.weekday }, 400);
      case "invalid_threshold":
        return c.json({ error: outcome.error, min: outcome.min, max: outcome.max }, 400);
      case "no_days":
        return c.json({ error: outcome.error }, 400);
      default:
        return c.json({ error: outcome.error }, 409);
    }
  });

  api.route("POST", `${base}/auto-log/hint/dismiss`, { tool, access: "self", maxBodyBytes: MAX_EMPTY_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    if ((await readOpBody(c, emptySchema)) === undefined) return c.json({ error: "invalid_input" }, 400);
    deps.dismissAutoLogHint.dismiss(actorOf(c));
    return c.json({ dismissed: true });
  });

  // Vắng `check` thì không gọi Jira. Signal huỷ các lần đọc còn lại; Jira lỗi vẫn 200 với phần app tự biết.
  api.route("GET", `${base}/auto-log/preview`, { tool, access: "read" }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const query = c.req.queries();
    const date = query["date"]?.[0];
    const check = query["check"]?.[0] ?? "none";
    if (date === undefined || Object.keys(query).some((k) => !AUTO_LOG_PREVIEW_QUERY_KEYS.has(k) || (query[k]?.length ?? 0) !== 1)) return c.json({ error: "invalid_input" }, 400);
    if ((check !== "missing" && check !== "fresh" && check !== "none") || (check === "none" && query["check"] !== undefined)) return c.json({ error: "invalid_input" }, 400);
    const outcome = await deps.previewAutoLog.preview(actorOf(c), date, check, { signal: c.req.raw.signal });
    return outcome.ok ? c.json(outcome.preview) : c.json({ error: outcome.error }, 400);
  });

  // 201: title ticket cho bảng nháp, chỉ đọc (không phát chủ đề đẩy). Tách khỏi `GET /drafts` để bảng mở ngay cả khi Jira chậm hay hỏng;
  // lỗi giữa chừng vẫn 200 với phần đã đọc. Signal huỷ các lần đọc còn lại.
  api.route("GET", `${base}/ticket-titles`, { tool, access: "read" }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const query = c.req.queries();
    const keys = Object.keys(query);
    const raw = query["keys"]?.[0];
    if (raw === undefined || keys.some((k) => !TICKET_TITLES_QUERY_KEYS.has(k) || (query[k]?.length ?? 0) !== 1)) return c.json({ error: "invalid_input" }, 400);
    const outcome = await deps.readTicketTitles.read(actorOf(c), raw.split(","), { signal: c.req.raw.signal });
    if (outcome.ok) return c.json({ tickets: outcome.titles.tickets, stopped: outcome.titles.stopped });
    return c.json({ error: outcome.error }, outcome.error === "invalid_input" ? 400 : 409);
  });

  // 096 D-12: xem trước một lô (kiểm dòng + đọc ticket trên Jira); không bị cổng một lô chặn. Signal huỷ các lần đọc còn lại.
  api.route("GET", `${base}/log-batch/preview`, { tool, access: "read" }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const query = c.req.queries();
    const keys = Object.keys(query);
    const raw = query["dates"]?.[0];
    if (raw === undefined || keys.some((k) => !LOG_BATCH_PREVIEW_QUERY_KEYS.has(k) || (query[k]?.length ?? 0) !== 1)) return c.json({ error: "invalid_input" }, 400);
    const outcome = await deps.previewLogBatch.preview(actorOf(c), raw.split(","), { signal: c.req.raw.signal });
    if (outcome.ok) return c.json(outcome.preview);
    switch (outcome.error) {
      case "invalid_date":
        return c.json({ error: outcome.error }, 400);
      case "jira_url_not_set":
      case "not_connected":
      case "needs_reentry":
        return c.json({ error: outcome.error }, 409);
      case "too_many_tickets":
        return c.json({ error: outcome.error, max: outcome.max }, 422);
      default:
        return c.json({ error: outcome.error, check: outcome.check }, 422);
    }
  });

  // 096 D-9, D-12: log lô lên Jira. `self`: ghi bằng PAT của chính người gọi. Không truyền signal: lô đã bắt đầu ghi thì chạy hết
  // (trong hạn) để nháp và bản ghi đã log khớp Jira, kể cả khi trình duyệt đóng kết nối.
  api.route("POST", `${base}/log-batch`, { tool, access: "self", maxBodyBytes: MAX_LOG_BATCH_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const body = await readOpBody(c, logBatchBodySchema);
    if (body === undefined) return c.json({ error: "invalid_input" }, 400);
    const outcome = await deps.logDraftBatch.log(actorOf(c), body);
    if (outcome.ok) return c.json(outcome.result);
    switch (outcome.error) {
      case "invalid_input":
      case "invalid_date":
        return c.json({ error: outcome.error }, 400);
      case "batch_in_progress":
      case "jira_url_not_set":
      case "not_connected":
        return c.json({ error: outcome.error }, 409);
      case "needs_reentry":
        return c.json({ error: outcome.error, ...(outcome.reason !== undefined ? { reason: outcome.reason } : {}) }, 409);
      case "draft_changed":
        return c.json({ error: outcome.error, dates: outcome.dates }, 409);
      case "too_many_lines":
        return c.json({ error: outcome.error, max: outcome.max }, 422);
      case "lines_blocked":
        return c.json({ error: outcome.error, entryIds: outcome.entryIds }, 422);
      default:
        return c.json({ error: outcome.error, check: outcome.check }, 422);
    }
  });
}
