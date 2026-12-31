import { beforeEach, describe, expect, it } from "vitest";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import type { SealedSecret } from "../../../../../shared/ports/secret-cipher.port.ts";
import type { VnDate } from "../domain/vn-date.ts";
import { JIRA_READ_CACHE_TTL_MS, JIRA_READ_FAILURE_TTL_MS, JiraReadCache } from "./jira-read-cache.ts";

const DAY = "2026-12-29" as VnDate;
const START = Date.parse("2026-12-29T07:00:00Z");
const mai = { userId: 7, patRef: "pat-1" as SealedSecret };
const W = { id: "9", issueKey: "SM-1", startedAt: "2026-12-29T02:00:00.000Z", timeSpentSeconds: 3600 };

describe("205 JiraReadCache", () => {
  let clock: ControllableClock;
  let cache: JiraReadCache;
  const at = (ms: number) => clock.set(new Date(START + ms).toISOString());
  const record = (epoch = cache.epochOf(7)) => cache.recordDays(mai, epoch, [{ date: DAY, worklogs: [W] }]);
  beforeEach(() => {
    clock = new ControllableClock();
    cache = new JiraReadCache(clock);
    at(0);
  });

  it("nhớ 5 phút; đồng hồ lùi → coi như cũ; chỉ giữ trường cần, không giữ mô tả", () => {
    cache.recordDays(mai, 0, [{ date: DAY, worklogs: [{ ...W, comment: "bí mật" } as typeof W] }]);
    cache.recordTickets(mai, new Map([["SM-1", "ok"], ["SM-2", "not_found"]]));
    at(JIRA_READ_CACHE_TTL_MS - 1);
    expect(cache.dayOf(mai, DAY)).toEqual([W]);
    expect(cache.ticketsOf(mai, ["SM-1", "SM-2", "SM-3"])).toEqual(new Map([["SM-1", "ok"], ["SM-2", "not_found"]]));
    for (const ms of [JIRA_READ_CACHE_TTL_MS, -1]) {
      at(ms);
      expect(cache.dayOf(mai, DAY)).toBeNull();
      expect(cache.ticketsOf(mai, ["SM-1"]).size).toBe(0);
    }
  });

  it("theo người và token: người khác, token mới không thấy", () => {
    record();
    expect(cache.dayOf({ ...mai, userId: 8 }, DAY)).toBeNull();
    expect(cache.dayOf({ ...mai, patRef: "pat-2" as SealedSecret }, DAY)).toBeNull();
  });

  it("app vừa ghi worklog: bỏ worklog đã nhớ và kết quả của lần đọc bắt đầu trước đó, giữ ticket", () => {
    cache.recordTickets(mai, new Map([["SM-1", "ok"]]));
    record();
    const before = cache.epochOf(7);
    cache.forgetDays(7);
    expect(cache.dayOf(mai, DAY)).toBeNull();
    record(before);
    expect(cache.dayOf(mai, DAY)).toBeNull();
    record();
    expect(cache.dayOf(mai, DAY)).toEqual([W]);
    expect(cache.ticketsOf(mai, ["SM-1"]).size).toBe(1);
  });

  it("nhớ lần đọc lỗi 60 giây; forget bỏ hết, cả kết quả của lần đọc đang chạy", () => {
    cache.recordFailure(mai);
    record();
    at(JIRA_READ_FAILURE_TTL_MS - 1);
    expect(cache.failedRecently(mai)).toBe(true);
    at(JIRA_READ_FAILURE_TTL_MS);
    expect(cache.failedRecently(mai)).toBe(false);
    at(0);
    const before = cache.epochOf(7);
    cache.forget(7);
    record(before);
    expect([cache.failedRecently(mai), cache.dayOf(mai, DAY)]).toEqual([false, null]);
  });
});
