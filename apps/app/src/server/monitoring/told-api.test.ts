import { beforeEach, describe, expect, it } from "vitest";
import { buildDeps, type Deps } from "../../composition-root.ts";
import type { Attention, ServiceItem, StuckItem } from "../../contexts/monitoring/application/attention.ts";
import type { ErrorOverview, PersonErrors, ToldPerson } from "../../contexts/monitoring/application/error-overview.ts";
import type { SpeedOverview } from "../../contexts/monitoring/application/speed-overview.ts";
import { DEFAULT_SESSION_TOKEN } from "../../test-harness/identity.ts";
import { createApp } from "../app.ts";

const JSON_HEADERS = { "content-type": "application/json" };
const FROM = "2026-12-01T03:40:00.000Z";
const SENT_AT = "2026-12-01T04:20:00.000Z";
let deps: Deps;
let app: ReturnType<typeof createApp>;
let an: number;
let binh: number;

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const cookie = `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
  const res = await app.request(path, { method, headers: { ...JSON_HEADERS, cookie }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  expect(res.ok, path).toBe(true);
  return (await res.json()) as T;
}
const member = async (username: string) => (await call<{ id: number }>("POST", "/__test__/identity/accounts", { username, password: "mat-khau-dong-nghiep", role: "member" })).id;
const tell = async (userIds: number[], about?: unknown) =>
  (await call<{ message: { id: number } }>("POST", "/api/admin/messages", { to: { kind: "people", userIds }, level: "important", body: "Jira đang lỗi", ...(about === undefined ? {} : { about }) })).message.id;
const aboutJira = { kind: "outage", service: "jira", from: FROM, to: null };
const toldAt = (people: readonly ToldPerson[]) => people.map((p) => [p.username, p.toldAt]);

const errors = () => call<ErrorOverview>("GET", "/api/admin/errors");
const attention = () => call<Attention>("GET", "/api/admin/attention");
const item = async <T extends ServiceItem | StuckItem>(kind: T["kind"]) => (await attention()).items.find((i) => i.kind === kind) as T;

beforeEach(async () => {
  deps = buildDeps("fake");
  app = createApp(deps);
  deps.harness!.clock.set(SENT_AT);
  an = await member("an");
  binh = await member("binh");
  // 11:20 VN: Jira hỏng với hai người từ 10:40 tới 11:15, phần lớn lần gọi không được.
  const failed = { tool: "worklog-assistant", kind: "external", code: "jira_failed", detail: "http" };
  await call("POST", "/__test__/errors", { events: [{ ...failed, username: "an", at: FROM }, { ...failed, username: "binh", at: "2026-12-01T04:15:00Z" }] });
  const timing = { tool: "worklog-assistant", kind: "external", name: "jira", at: "2026-12-01T04:05:00Z", ms: 300 };
  await call("POST", "/__test__/speed", { timings: [{ ...timing, times: 4 }, { ...timing, outcome: "failed", times: 6 }] });
});

describe("biết đã báo ai (234)", () => {
  it("AC-1, AC-10 gửi tin kèm sự cố: ba trang ghi đã báo ai, lúc nào; dòng, mức và số ở menu không đổi", async () => {
    const before = await attention();
    expect(before.items.map((i) => [i.id, i.level])).toEqual([["service:jira", "now"]]);
    const id = await tell([an], aboutJira);
    const sentBy = expect.any(String) as string;
    const view = await errors();
    expect(view.outages).toMatchObject([{ service: "jira", from: FROM, told: [{ messageId: id, sentAt: SENT_AT, sentBy, recipients: 1 }] }]);
    expect(toldAt(view.outages[0]!.people)).toEqual([["an", SENT_AT], ["binh", null]]);
    expect(toldAt(view.sources[0]!.people)).toEqual([["an", SENT_AT], ["binh", null]]);
    const speed = await call<SpeedOverview>("GET", "/api/admin/speed");
    expect(speed.services.find((s) => s.service === "jira")!.outage).toEqual(view.outages[0]);
    expect((await item<ServiceItem>("service")).outage).toEqual(view.outages[0]);

    await tell([binh], aboutJira);
    const after = await attention();
    expect(toldAt((after.items[0] as ServiceItem).outage!.people)).toEqual([["an", SENT_AT], ["binh", SENT_AT]]);
    expect([after.count, after.severe, after.items.map((i) => [i.id, i.level])]).toEqual([before.count, before.severe, [["service:jira", "now"]]]);
    expect(await call("GET", "/api/admin/attention/count")).toEqual({ count: 1, severe: 1 });
  });

  it("AC-4 thu hồi thì lại là chưa báo; tin không kèm việc không tính", async () => {
    await tell([an, binh]);
    expect((await errors()).outages[0]!.told).toEqual([]);
    const id = await tell([an, binh], aboutJira);
    expect((await errors()).outages[0]!.told).toHaveLength(1);
    await call("POST", `/api/admin/messages/${id}/recall`, {});
    const [outage] = (await errors()).outages;
    expect([outage!.told, toldAt(outage!.people)]).toEqual([[], [["an", null], ["binh", null]]]);
  });

  it("AC-7, AC-8 hỏi thăm người bị kẹt: trang Cần xử lý, trang Lỗi và trang của người đó cùng ghi", async () => {
    const refused = { tool: "todo", kind: "input", code: "invalid_input", at: "2026-12-01T01:00:00Z" };
    await call("POST", "/__test__/errors", { events: [{ ...refused, username: "an", count: 5 }, { ...refused, username: "binh", count: 4 }] });
    const id = await tell([an], { kind: "error", tool: "todo", code: "invalid_input" });
    expect((await item<StuckItem>("stuck")).people.map((p) => [p.person.username, p.toldAt])).toEqual([["an", SENT_AT], ["binh", null]]);
    expect((await errors()).repeated.map((r) => [r.person.username, r.toldAt])).toEqual([["an", SENT_AT], ["binh", null]]);
    const told = async (userId: number) => (await call<PersonErrors>("GET", `/api/admin/errors/people/${userId}`)).told;
    expect(await told(an)).toMatchObject([{ messageId: id, sentAt: SENT_AT, recipients: 1, tool: "todo", code: "invalid_input" }]);
    expect(await told(binh)).toEqual([]);
  });
});
