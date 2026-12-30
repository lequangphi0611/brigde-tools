import { describe, expect, it } from "vitest";
import { vnDateOf } from "../../../shared/vn-date.ts";
import type { AppError, ErrorEvent } from "./app-error.ts";
import { outageDuring, outageGapsMs, outagesOf, serviceOfCode, type Outage } from "./outage.ts";

/** Giờ VN của ngày 30/12/2026. */
const at = (time: string): string => new Date(`2026-12-30T${time}:00+07:00`).toISOString();
const event = (e: Partial<AppError>, from: string, to = from, count = 1): ErrorEvent => ({
  userId: 1, tool: "worklog", kind: "external", code: "jira_failed:timeout", source: "s", ...e, day: vnDateOf(new Date(at(from))), firstAt: at(from), lastAt: at(to), count,
});
const outages = (events: ErrorEvent[], now = "23:00", poll = 5): Outage[] => outagesOf(events, outageGapsMs(poll), new Date(at(now)));
const spans = (list: Outage[]) => list.map((o) => [o.service, o.from, o.to]);

describe("outagesOf (225 AC-1, AC-2)", () => {
  it("ghép các lỗi gần nhau của một hệ, dù đưa vào theo thứ tự nào; đếm người, mã và tool", () => {
    const events = [event({ userId: 3, code: "jira_failed:http_503" }, "17:05", "17:05", 4), event({ userId: 1 }, "16:20"), event({ userId: 2, tool: "app" }, "16:30")];
    expect(outages(events, "17:40")).toEqual([
      { service: "jira", from: at("16:20"), to: at("17:05"), fromMs: Date.parse(at("16:20")), toMs: Date.parse(at("17:05")), ongoing: true, failures: 6, codes: [{ code: "jira_failed:http_503", count: 4 }, { code: "jira_failed:timeout", count: 2 }], tools: new Set(["worklog", "app"]), userIds: new Set([1, 2, 3]), unattributed: 0 },
    ]);
    expect(outages(events, "17:41")[0]!.ongoing).toBe(false);
  });

  it("một người gặp một lúc thì chưa phải sự cố; hai người, hoặc kéo dài 5 phút, thì có", () => {
    expect(outages([event({}, "09:00"), event({ source: "khác" }, "09:04")])).toEqual([]);
    expect(outages([event({}, "09:00"), event({}, "09:05")])).toHaveLength(1);
    expect(outages([event({}, "09:00", "09:05", 3)])).toHaveLength(1);
    expect(outages([event({}, "09:00"), event({ userId: null }, "09:00", "09:00", 2)])).toMatchObject([{ userIds: new Set([1]), failures: 3, unattributed: 2 }]);
  });

  it("cách nhau quá khoảng nối thì là hai sự cố, muộn nhất trước; hai hệ không ghép với nhau", () => {
    const pair = (time: string, e: Partial<AppError> = {}) => [event({ userId: 1, ...e }, time), event({ userId: 2, ...e }, time)];
    expect(spans(outages([...pair("09:00"), ...pair("09:35"), ...pair("10:11"), ...pair("09:10", { code: "slack_failed:timeout" })]))).toEqual([
      ["jira", at("10:11"), at("10:11")],
      ["slack", at("09:10"), at("09:10")],
      ["jira", at("09:00"), at("09:35")],
    ]);
    // khoảng nối tính từ lần cuối muộn nhất, không phải của dòng ngay trước
    expect(spans(outages([event({}, "09:00", "10:00"), event({ userId: 2 }, "09:01"), event({ userId: 2 }, "10:30")]))).toEqual([["jira", at("09:00"), at("10:30")]]);
  });

  it.each([["ai", "09:35", "09:36"], ["slack", "09:15", "09:16"]])("khoảng nối của %s", (service, joined, apart) => {
    const second = (time: string) => outages([event({ code: `${service}_failed:timeout` }, "09:00"), event({ userId: 2, code: `${service}_failed:timeout` }, time)]);
    expect([second(joined).length, second(apart).length]).toEqual([1, 0]);
  });

  it("GitHub: khoảng nối theo chu kỳ quét; board không còn trên GitHub không phải sự cố", () => {
    const poll = (time: string, code = "github_failed:network") => event({ userId: null, tool: "translator", code }, time);
    expect(outages([poll("10:00"), poll("11:15")], "23:00", 60)).toMatchObject([{ service: "github", userIds: new Set() }]);
    expect(outages([poll("10:00"), poll("11:16")], "23:00", 60)).toEqual([]);
    expect(outages([poll("10:00", "github_failed:project_not_found"), poll("10:05", "github_failed:project_not_found")])).toEqual([]);
    expect(outages([poll("10:00", "github_failed:not_authenticated"), poll("10:05", "github_failed:not_authenticated")])).toHaveLength(1);
  });

  it("chỉ lỗi hệ ngoài tạo sự cố", () => {
    expect(outages([event({ kind: "input", code: "jira_check_failed:unauthorized" }, "09:00", "10:00"), event({ kind: "system", code: "ai_failed:input_too_large" }, "09:00", "10:00")])).toEqual([]);
  });
});

describe("outageDuring (225 AC-3)", () => {
  const jira = [event({ userId: 1 }, "16:20"), event({ userId: 2 }, "16:45"), event({ userId: 2 }, "17:12")];
  const github = [event({ userId: null, tool: "translator", code: "github_failed:network" }, "16:00", "17:00")];
  const during = (e: Partial<AppError>, from: string, to = from, more: ErrorEvent[] = []) => outageDuring(event({ kind: "input", ...e }, from, to), outages([...jira, ...github, ...more]))?.service ?? null;
  const token = { code: "jira_check_failed:unauthorized" };

  it("mã nói về Jira: nới 15 phút hai đầu; cả lần đầu và lần cuối phải nằm trong", () => {
    expect([during(token, "16:05"), during(token, "16:04"), during(token, "17:27"), during(token, "17:28")]).toEqual(["jira", null, "jira", null]);
    expect([during(token, "16:25", "17:12"), during(token, "15:50", "16:30"), during(token, "17:00", "17:40")]).toEqual(["jira", null, null]);
  });

  it("mã không nói về hệ nào: so theo tool, không nới", () => {
    expect([during({ code: "invalid_input" }, "16:20"), during({ code: "invalid_input" }, "16:19")]).toEqual(["jira", null]);
    expect(during({ code: "invalid_input", tool: "todo" }, "16:30")).toBeNull();
  });

  it("mã nói về hệ khác thì không đổ cho hệ đang hỏng", () => {
    expect(during({ code: "ai_unavailable:key_not_set" }, "16:30")).toBeNull();
    expect(during({ code: "translate_failed:key_rejected", tool: "translator" }, "16:30")).toBeNull();
    const ai = [event({ userId: 1, code: "ai_failed:timeout" }, "16:30"), event({ userId: 2, code: "ai_failed:timeout" }, "16:30")];
    expect(during({ code: "translate_failed:key_rejected", tool: "translator" }, "16:30", "16:30", ai)).toBe("ai");
  });

  it("hai sự cố cùng hợp: lấy sự cố nhiều lần hỏng hơn", () => {
    const ai = [event({ userId: 1, code: "ai_failed:timeout", source: "a" }, "16:25", "17:00", 9)];
    expect(during({ code: "invalid_input" }, "16:30", "16:30", ai)).toBe("ai");
  });

  it("lỗi của app và trang web không bao giờ do hệ ngoài; lỗi hệ ngoài thuộc sự cố của nó", () => {
    expect([during({ kind: "system", code: "unhandled" }, "16:30"), during({ kind: "web", code: "render_failed" }, "16:30")]).toEqual([null, null]);
    expect([during({ kind: "external", code: "jira_failed:timeout" }, "16:20"), during({ kind: "external", code: "slack_failed:timeout" }, "16:20")]).toEqual(["jira", null]);
    const gone = { kind: "external", tool: "translator", code: "github_failed:project_not_found" } as const;
    expect([during({ ...gone, code: "github_failed:timeout" }, "16:30"), during(gone, "16:30")]).toEqual(["github", null]);
  });
});

it("serviceOfCode: mã thật mà app đang phát ra", () => {
  const cases: Record<string, string | null> = {
    "github_failed:timeout": "github", "jira_failed:http_503": "jira", "jira_check_failed:unauthorized": "jira", "jira_read_failed:forbidden": "jira", "identity_check_failed:unauthorized": "jira",
    "worklog_refused:issue_not_found": "jira", needs_reentry: "jira", jira_url_not_set: "jira", "slack_check_failed:token_rejected": "slack", "memo_failed:no_channel_read": "slack",
    "ai_failed:key_rejected": "ai", "ai_unavailable:key_not_set": "ai", "translate_failed:key_unavailable": "ai", invalid_input: null, project_not_found: null, unknown: null, constructor: null,
  };
  expect(Object.fromEntries(Object.keys(cases).map((code) => [code, serviceOfCode(code)]))).toEqual(cases);
});
