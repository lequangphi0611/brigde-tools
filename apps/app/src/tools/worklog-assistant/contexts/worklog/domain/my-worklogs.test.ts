import { describe, expect, it } from "vitest";
import type { JiraWorklog } from "../../../shared/ports/jira-gateway.port.ts";
import { jiraWorklogOf } from "./jira-worklog.ts";
import { dayTotalsOf, myWorklogsOf } from "./my-worklogs.ts";
import { parseVnDate, type VnDate } from "./vn-date.ts";

const d = (raw: string): VnDate => parseVnDate(raw)!;
const LINK = { jiraKey: "JIRAUSER10101", jiraName: "mai.jira" };
const MAI = { key: "JIRAUSER10101", name: "mai.jira" };
const AN = { key: "JIRAUSER10102", name: "an.jira" };

function w(id: string, issueKey: string, startedAt: string, timeSpentSeconds: number, author: JiraWorklog["author"] = MAI): JiraWorklog {
  return { id, issueKey, issueSummary: null, author, startedAt, timeSpentSeconds, comment: null };
}
const DAY = { from: d("2026-12-11"), to: d("2026-12-11") };

describe("myWorklogsOf (090 D-2, AC-15)", () => {
  it("giữ worklog có author.key = jiraKey; bỏ tác giả khác", () => {
    const all = [w("1", "ABC-1", "2026-12-11T02:00:00.000Z", 7200), w("2", "ABC-1", "2026-12-11T02:00:00.000Z", 10800, AN)];
    expect(myWorklogsOf(all, LINK, DAY).map((x) => x.id)).toEqual(["1"]);
  });

  it("thiếu key thì so name; có key khác thì không xét name; thiếu cả hai → bỏ", () => {
    const all = [
      w("1", "ABC-1", "2026-12-11T02:00:00.000Z", 60, { key: null, name: "mai.jira" }),
      w("2", "ABC-1", "2026-12-11T02:00:00.000Z", 60, { key: "JIRAUSER99999", name: "mai.jira" }),
      w("3", "ABC-1", "2026-12-11T02:00:00.000Z", 60, { key: null, name: null }),
      w("4", "ABC-1", "2026-12-11T02:00:00.000Z", 60, { key: null, name: "an.jira" }),
    ];
    expect(myWorklogsOf(all, LINK, DAY).map((x) => x.id)).toEqual(["1"]);
  });

  it("author.key có mặt nhưng sai dạng, name trùng của mình → không phải của mình", () => {
    const raw = { id: "1", started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 60 };
    const all = [
      jiraWorklogOf({ ...raw, author: { key: "", name: "mai.jira" } }, "ABC-1", null)!,
      jiraWorklogOf({ ...raw, id: "2", author: { key: 10101, name: "mai.jira" } }, "ABC-1", null)!,
      jiraWorklogOf({ ...raw, id: "3", author: { name: "mai.jira" } }, "ABC-1", null)!,
    ];
    expect(myWorklogsOf(all, LINK, DAY).map((x) => x.id)).toEqual(["3"]);
  });

  it("giữ cận dưới, bỏ cận trên của khoảng ngày VN", () => {
    const all = [
      w("1", "A-1", "2026-12-10T16:59:59.999Z", 60),
      w("2", "A-1", "2026-12-10T17:00:00.000Z", 60),
      w("3", "A-1", "2026-12-11T16:59:59.999Z", 60),
      w("4", "A-1", "2026-12-11T17:00:00.000Z", 60),
    ];
    expect(myWorklogsOf(all, LINK, DAY).map((x) => x.id)).toEqual(["2", "3"]);
    expect(myWorklogsOf(all, LINK, { from: d("2026-12-10"), to: d("2026-12-12") }).map((x) => x.id)).toEqual(["1", "2", "3", "4"]);
  });
});

describe("dayTotalsOf (090 D-2, AC-15)", () => {
  it("mọi ngày của khoảng (ngày rỗng = 0), tổng = tổng giây, thời lượng thuộc ngày bắt đầu", () => {
    const mine = [
      w("1", "A-1", "2026-12-10T16:30:00.000Z", 7200), // 23:30 ngày 10/12 giờ VN, kéo qua nửa đêm
      w("2", "A-1", "2026-12-11T02:00:00.000Z", 5400),
      w("3", "B-1", "2026-12-11T02:00:00.000Z", 59),
    ];
    expect(dayTotalsOf(mine, { from: d("2026-12-09"), to: d("2026-12-11") }).map((t) => [t.date, t.totalSeconds, t.worklogs.map((x) => x.id)])).toEqual([
      ["2026-12-09", 0, []],
      ["2026-12-10", 7200, ["1"]],
      ["2026-12-11", 5459, ["2", "3"]],
    ]);
  });

  it("sắp xếp started → issueKey → id (id theo giá trị số)", () => {
    const mine = [
      w("100", "B-1", "2026-12-11T02:00:00.000Z", 1),
      w("9", "A-1", "2026-12-11T02:00:00.000Z", 1),
      w("10", "A-1", "2026-12-11T02:00:00.000Z", 1),
      w("1", "Z-1", "2026-12-11T01:00:00.000Z", 1),
      w("2", "A-1", "2026-12-11T08:00:00.000Z", 1),
    ];
    expect(dayTotalsOf(mine, DAY)[0]!.worklogs.map((x) => `${x.issueKey}#${x.id}`)).toEqual(["Z-1#1", "A-1#9", "A-1#10", "B-1#100", "A-1#2"]);
  });

  it("worklog ngoài khoảng bị bỏ", () => {
    expect(dayTotalsOf([w("1", "A-1", "2026-12-11T17:00:00.000Z", 60)], DAY)).toEqual([{ date: "2026-12-11", totalSeconds: 0, worklogs: [] }]);
  });
});
