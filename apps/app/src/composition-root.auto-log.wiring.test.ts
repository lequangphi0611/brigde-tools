import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildDeps } from "./composition-root.ts";
import { createApp } from "./server/app.ts";
import { startup } from "./startup.ts";
import { setupFakeGh } from "./tools/translator/contexts/tracking/infrastructure/gh-cli/testing/fake-gh-setup.ts";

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
  return { api, jira, send };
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

describe("206 tự log ở composition root", () => {
  it("tới giờ, một vòng harness log dòng sạch lên Jira giả, giữ dòng giống worklog đã có, có kết quả ở lời nhắc và trang ngày", async () => {
    const { api, send } = await setup();
    const row = { project: "Sao Mai", kind: "B", defaultLogTicket: "SM-1", workTypeTickets: [], signals: { jiraPrefixes: [], repos: [], keywords: [] } };
    await api("PUT", "/rules", { baseVersion: null, rows: [row] });
    const run = () => send("POST", "/__test__/worklog-assistant/auto-log/run");
    await send("POST", "/__test__/clock", { now: `${DAY}T10:59:00.000Z` });
    await run();
    expect(await api("GET", `/auto-log/result?date=${DAY}`)).toEqual({ result: null });
    await send("POST", "/__test__/clock", { now: `${DAY}T11:00:00.000Z` });
    await run();
    expect(await api("GET", `/auto-log/result?date=${DAY}`)).toMatchObject({ result: { outcome: "partial", loggedLines: 1, loggedMinutes: 30, leftLines: 1, checks: [] } });
    expect(await api("GET", "/reminder")).toMatchObject({ autoLogResults: [{ date: DAY, outcome: "partial" }] });
    // Dòng 45 phút giống worklog 1h đã có (cùng ticket, giờ gần bằng) nên ở lại.
    expect(await api("GET", `/auto-log/preview?date=${DAY}&check=missing`)).toMatchObject({ state: "done", totalLines: 1, lines: [{ reasons: ["possible_duplicate"] }] });
    const day = (await api("GET", `/worklogs?date=${DAY}`)) as { worklogs: { timeSpentSeconds: number }[] };
    expect(day.worklogs.map((w) => w.timeSpentSeconds / 60)).toEqual([60, 30]);
  });

  it("207 hoàn tác: worklog lần tự log tạo rời Jira giả, worklog có sẵn còn, dòng về nháp; nhìn trước đọc lại Jira", async () => {
    const { api, jira, send } = await setup();
    await api("PUT", "/rules", { baseVersion: null, rows: [{ project: "Sao Mai", kind: "B", defaultLogTicket: "SM-1", workTypeTickets: [], signals: { jiraPrefixes: [], repos: [], keywords: [] } }] });
    await send("POST", "/__test__/clock", { now: `${DAY}T11:00:00.000Z` });
    await send("POST", "/__test__/worklog-assistant/auto-log/run");
    const { result } = (await api("GET", `/auto-log/result?date=${DAY}`)) as { result: { id: number } };
    expect(await jira("&check=missing")).toBe("checked");
    expect(await api("POST", "/auto-log/results/undo", { id: result.id })).toMatchObject({ stopped: null, results: [{ issueKey: "SM-1", minutes: 30, status: "undone" }], result: { undo: { available: false, undoneLines: 1 } } });
    expect(await jira()).toBe("unchecked");
    expect(((await api("GET", `/worklogs?date=${DAY}`)) as { worklogs: { id: string }[] }).worklogs.map((w) => w.id)).toEqual(["501"]);
    expect(((await api("GET", `/drafts?date=${DAY}`)) as { entries: { durationMinutes: number; held?: true }[] }).entries.map((e) => [e.durationMinutes, e.held])).toEqual([[45, undefined], [30, true]]);
    expect("autoLogResults" in (await api("GET", "/reminder"))).toBe(false);
    expect(await send("GET", "/__test__/worklog-assistant/jira/worklog-deletes")).toMatchObject({ deletes: [{ issueKey: "SM-1", asKey: ME.key }] });
  });

  it("nhánh fake không có bộ hẹn giờ chạy tự do", () => {
    expect(buildDeps("fake").worklogAutoLog).toBeUndefined();
  });

  it("nhánh thật có bộ hẹn giờ, chỉ chạy khi start; chưa ai bật thì một vòng không in gì", async () => {
    const dataDir = mkdtempSync(path.join(tmpdir(), "auto-log-wiring-"));
    writeFileSync(path.join(dataDir, "config.json"), "{}");
    const started = startup({ env: { GH_HOST: "ghe.test", APP_DATA_DIR: dataDir }, platform: process.platform, homedir: dataDir });
    if (!started.ok) throw new Error(started.lines.join("\n"));
    const lines: string[] = [];
    const timers: number[] = [];
    try {
      const deps = buildDeps("real", {
        config: started.config, storage: started.storage, dataDir, ghHost: "ghe.test", log: (l) => void lines.push(l), autoLogSchedule: (_fn, ms) => (timers.push(ms), () => {}),
        gh: setupFakeGh({ project: { owner: "o", ownerType: "org", number: 1, title: "P" }, statusField: { name: "Status", kind: "single_select", options: [] }, items: [] }, "ok", {}, { GH_HOST: "ghe.test" }).config,
      });
      expect(timers).toEqual([]);
      deps.worklogAutoLog!.start();
      await new Promise((r) => setImmediate(r));
      expect(timers).toEqual([30_000]);
      expect(lines.filter((l) => l.startsWith("[worklog]"))).toEqual([]);
      deps.worklogAutoLog!.stop();
    } finally {
      started.storage.close();
      started.instanceLock.release();
      rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
