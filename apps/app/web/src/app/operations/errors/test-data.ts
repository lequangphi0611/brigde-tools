/** Dữ liệu dựng cho unit test của trang Lỗi. Giờ viết theo giờ VN, "hôm nay" là 30/12/2026. */
import type { AffectedPersonDto, ErrorGroupDto, ErrorOverviewDto, OutageDto, PersonErrorDto, PersonErrorsDto, RepeatedErrorDto, SourceErrorsDto } from "./api.ts";

export const TODAY = "2026-12-30";
export const at = (time: string, day: string = TODAY): string => new Date(`${day}T${time}:00+07:00`).toISOString();
export const toolName = (id: string): string => ({ todo: "Todo", "worklog-assistant": "Worklog Assistant", translator: "Issue Translator", app: "Toàn app" })[id] ?? id;

export const who = (username: string, userId = 1, locked = false): AffectedPersonDto => ({ userId, username, locked });

export const outage = (over: Partial<OutageDto> = {}): OutageDto => ({
  service: "jira", from: at("16:20"), to: at("17:11"), ongoing: true, failures: 3, unattributed: 0, codes: [{ code: "jira_failed:timeout", count: 3 }], people: [who("an", 2), who("binh", 3)], directPeople: 2, ...over,
});

export const group = (over: Partial<ErrorGroupDto> = {}): ErrorGroupDto => ({
  tool: "worklog-assistant", kind: "external", code: "jira_failed:timeout", source: "GET /day", count: 3, people: [who("an", 2)], times: [at("16:20")], lastAt: at("17:11"), ...over,
});

export const source = (over: Partial<SourceErrorsDto> = {}): SourceErrorsDto => ({
  source: "jira", today: 3, week: 3, people: [who("an", 2), who("binh", 3)], unattributed: 0, errors: [group()], moreErrors: 0, ...over,
});

export const repeated = (over: Partial<RepeatedErrorDto> = {}): RepeatedErrorDto => ({
  person: who("nam", 5), tool: "worklog-assistant", kind: "input", code: "worklog_refused:not_found", count: 3, firstAt: at("09:00"), lastAt: at("11:00"), duringOutage: 0, outage: null, othersToday: 0, ...over,
});

export const overview = (over: Partial<ErrorOverviewDto> = {}): ErrorOverviewDto => ({
  today: TODAY, total: 3, weekTotal: 3, repeated: [], sources: [source()], outages: [outage()], hours: [], incomplete: false, ...over,
});

export const row = (over: Partial<PersonErrorDto> = {}): PersonErrorDto => ({
  tool: "worklog-assistant", kind: "input", code: "jira_check_failed:unauthorized", source: "POST /check", firstAt: at("16:25"), lastAt: at("16:25"), count: 1, outage: "jira", ...over,
});

export const personErrors = (errors: readonly PersonErrorDto[], over: Partial<PersonErrorsDto> = {}): PersonErrorsDto => ({
  today: TODAY,
  person: who("hoa", 1),
  total: errors.reduce((n, e) => n + e.count, 0),
  duringOutage: errors.reduce((n, e) => n + (e.outage === null ? 0 : e.count), 0),
  errors,
  outages: errors.some((e) => e.outage !== null) ? [outage({ people: [who("an", 2), who("hoa", 1)] })] : [],
  ...over,
});
