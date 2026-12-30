import { describe, expect, it } from "vitest";
import { buildDeps } from "./composition-root.ts";
import { createApp } from "./server/app.ts";

// 205, ADR-0077: `JiraReadCache` nối đúng ở composition root. Kết quả đọc Jira nuôi phần nhìn trước, và mọi lần app ghi Jira bỏ worklog đã nhớ.

const DAY = "2026-12-29";
const TOKEN = "wiring-pat-0123456789abcdef";
const ME = { key: "mai.k", name: "mai.jira" };
const SOCKET = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };

async function setup() {
  const app = createApp(buildDeps("fake"));
  const def = (await (await app.request("/__test__/identity/default", { method: "POST" }, SOCKET)).json()) as { cookieName: string; token: string };
  const send = async (method: string, path: string, body?: unknown): Promise<Record<string, unknown>> => {
    const res = await app.request(path, { method, headers: { cookie: `${def.cookieName}=${def.token}`, "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, SOCKET);
    const json = (await res.json()) as Record<string, unknown>;
    expect(res.status, `${method} ${path} ${JSON.stringify(json)}`).toBe(200);
    return json;
  };
  const api = (method: string, path: string, body?: unknown) => send(method, `/api/worklog-assistant${path}`, body);
  await send("POST", "/__test__/clock", { now: `${DAY}T07:00:00.000Z` });
  await api("PUT", "/admin/jira", { baseUrl: "https://jira.example.test" });
  await send("POST", "/__test__/worklog-assistant/jira/myself", { token: TOKEN, user: { ...ME, displayName: "Mai" } });
  await send("POST", "/__test__/worklog-assistant/jira/worklogs", { token: TOKEN, issues: [{ key: "SM-1", summary: "SM-1", worklogs: [{ id: "501", author: ME, started: `${DAY}T09:00:00.000+0700`, timeSpentSeconds: 3600 }] }] });
  await api("PUT", "/connection", { token: TOKEN });
  await api("PUT", "/auto-log/schedule", { enabled: true, days: [{ weekday: 2, time: "18:00", when: "same_day" }], thresholdMinutes: 30 });
  await api("PUT", `/drafts/${DAY}`, { baseVersion: 0, entries: [30, 45].map((durationMinutes) => ({ id: null, logTicket: "SM-1", workRef: null, durationMinutes, description: `việc ${durationMinutes}` })) });
  const jira = async (check = "") => (await api("GET", `/auto-log/preview?date=${DAY}${check}`))["jira"];
  return { api, jira };
}

describe("205 JiraReadCache ở composition root", () => {
  it("bảng nháp đọc worklog và title như thường thì nhìn trước có đủ dữ liệu, không cần hỏi Jira thêm", async () => {
    const { api, jira } = await setup();
    expect(await jira()).toBe("unchecked");
    await api("GET", `/worklogs?date=${DAY}`);
    await api("GET", "/ticket-titles?keys=SM-1");
    expect(await jira()).toBe("checked");
  });

  it("log tay và chuyển ngày worklog đều bỏ worklog đã nhớ", async () => {
    const { api, jira } = await setup();
    expect(await jira("&check=missing")).toBe("checked");
    const draft = (await api("GET", `/drafts?date=${DAY}`)) as { version: number; entries: { id: number }[] };
    await api("POST", "/log-batch", { days: [{ date: DAY, version: draft.version }], entryIds: [draft.entries[0]?.id] });
    expect(await jira()).toBe("unchecked");
    expect(await jira("&check=missing")).toBe("checked");
    expect(await api("POST", "/worklogs/move", { worklogId: "501", issueKey: "SM-1", fromDate: DAY, toDate: "2026-12-28" })).toMatchObject({ status: "moved" });
    expect(await jira()).toBe("unchecked");
  });
});
