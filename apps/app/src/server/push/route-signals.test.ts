import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { ApiGuard } from "../api-route.ts";
import { createApiRouter } from "../api-route.ts";
import { setCurrentUser } from "../identity/current-user.ts";
import { createRouteSignals } from "./route-signals.ts";
import { MESSAGE_ACK_PATH, MESSAGES_SEEN_PATH, RECALL_MESSAGE_PATH, SEND_MESSAGE_PATH } from "../messaging/messages-api.ts";
import { WHATS_NEW_SEEN_PATH } from "../whats-new/whats-new-api.ts";
import { createPushHub } from "../../composition-root.ts";
import type { PushSubject, PushTimers } from "./push-hub.ts";
import type { UserAccess } from "../../contexts/identity-access/domain/tool-access.ts";

type Call = { kind: "signal"; topics: readonly string[]; target?: { userId: number } } | { kind: "revalidate" };

function setup() {
  const calls: Call[] = [];
  const hub = {
    signal: (topics: readonly string[], target?: { userId: number }) => void calls.push({ kind: "signal", topics: [...topics], ...(target ? { target } : {}) }),
    topicsOf: (tool: string) => (tool === "translator" ? ["translator.issues", "translator.queue"] : []),
    revalidate: () => void calls.push({ kind: "revalidate" }),
  };
  const guard: ApiGuard = (c) => (setCurrentUser(c, { userId: 7, username: "u", role: "admin", sessionTokenHash: "h", mustChangePassword: false }), null);
  const app = new Hono();
  const api = createApiRouter(app, { guard, afterWrite: createRouteSignals(hub), scopedTools: ["translator"] });
  const json = { "content-type": "application/json" };
  const send = (method: string, path: string) => app.request(path, { method, headers: json, body: "{}" });
  return { calls, api, app, send };
}

describe("nguồn tín hiệu: route ghi thành công (052 AC-13)", () => {
  it("route write 2xx của translator phát mọi chủ đề translator, không target", async () => {
    const { calls, api, send } = setup();
    api.route("POST", "/api/w", { tool: "translator", access: "write" }, (c) => c.json({ ok: true }));
    await send("POST", "/api/w");
    expect(calls).toEqual([{ kind: "signal", topics: ["translator.issues", "translator.queue"] }]);
  });

  it("116 AC-15 route scoped 2xx phát như write (mọi chủ đề của tool, không target); 4xx không phát", async () => {
    const { calls, api, send } = setup();
    api.route("POST", "/api/sc", { tool: "translator", access: "scoped" }, (c) => c.json({ queued: 1 }));
    api.route("POST", "/api/sc404", { tool: "translator", access: "scoped" }, (c) => c.json({ error: "issue_not_found" }, 404));
    await send("POST", "/api/sc");
    await send("POST", "/api/sc404");
    expect(calls).toEqual([{ kind: "signal", topics: ["translator.issues", "translator.queue"] }]);
  });

  it("120a AC-14 DELETE /api/projects/:seq 2xx phát mọi chủ đề translator kèm admin.members, admin.invites (thu hồi quyền, quyền mẫu link mời); 4xx không phát", async () => {
    const { calls, api, app } = setup();
    let status: 200 | 409 = 200;
    api.route("DELETE", "/api/projects/:seq", { tool: "translator", access: "scoped", bodyOptional: true }, (c) =>
      status === 200 ? c.json({ seq: 2, purgedIssues: 1, keptIssues: 0 }) : c.json({ error: "not_adder" }, 409),
    );
    await app.request("/api/projects/2", { method: "DELETE" });
    status = 409;
    await app.request("/api/projects/2", { method: "DELETE" });
    expect(calls).toEqual([{ kind: "signal", topics: ["translator.issues", "translator.queue", "admin.members", "admin.invites"] }]);
  });

  it("119 AC-12 POST /api/projects/self-grant 2xx phát mọi chủ đề translator kèm admin.members (quyền member đổi); 4xx không phát", async () => {
    const { calls, api, send } = setup();
    let status: 200 | 409 = 200;
    api.route("POST", "/api/projects/self-grant", { tool: "translator", access: "scoped" }, (c) => (status === 200 ? c.json({ seq: 2 }) : c.json({ error: "not_tracked" }, 409)));
    await send("POST", "/api/projects/self-grant");
    status = 409;
    await send("POST", "/api/projects/self-grant");
    expect(calls).toEqual([{ kind: "signal", topics: ["translator.issues", "translator.queue", "admin.members"] }]);
  });

  it("119 AC-12 PUT /api/projects/:seq/restricted 2xx phát như route write (mọi chủ đề translator, không thêm)", async () => {
    const { calls, api, send } = setup();
    api.route("PUT", "/api/projects/:seq/restricted", { tool: "translator", access: "write" }, (c) => c.json({ seq: 2, restricted: true }));
    await send("PUT", "/api/projects/2/restricted");
    expect(calls).toEqual([{ kind: "signal", topics: ["translator.issues", "translator.queue"] }]);
  });

  it("route self 2xx chỉ tới kết nối của chính người gọi", async () => {
    const { calls, api, send } = setup();
    api.route("PUT", "/api/s", { tool: "translator", access: "self" }, (c) => c.json({ ok: true }));
    await send("PUT", "/api/s");
    expect(calls).toEqual([{ kind: "signal", topics: ["translator.issues", "translator.queue"], target: { userId: 7 } }]);
  });

  it("route ghi 2xx của app và admin phát admin.members, admin.invites, admin.aiSettings rồi kiểm lại kết nối", async () => {
    const { calls, api, send } = setup();
    api.route("POST", "/api/a", { tool: "admin", access: "write" }, (c) => c.json({ ok: true }));
    api.route("PUT", "/api/b", { tool: "app", access: "self" }, (c) => c.json({ ok: true }));
    await send("POST", "/api/a");
    await send("PUT", "/api/b");
    expect(calls).toEqual([
      { kind: "signal", topics: ["admin.members", "admin.invites", "admin.aiSettings"] },
      { kind: "revalidate" },
      { kind: "signal", topics: ["admin.members", "admin.invites", "admin.aiSettings"] },
      { kind: "revalidate" },
    ]);
  });

  it("125 AC-10 PUT /api/whats-new/seen 2xx không phát chủ đề nào và không revalidate (route im lặng); route self khác của app vẫn phát", async () => {
    const { calls, api, send } = setup();
    // Cùng hằng số mà `registerWhatsNewApi` đăng ký route thật: đổi đường ở đó thì danh sách im lặng đổi theo (review 125).
    api.route("PUT", WHATS_NEW_SEEN_PATH, { tool: "app", access: "self" }, (c) => c.json({ ok: true }));
    api.route("PUT", "/api/account/password", { tool: "app", access: "self" }, (c) => c.json({ ok: true }));
    await send("PUT", WHATS_NEW_SEEN_PATH);
    expect(calls).toEqual([]);
    await send("PUT", "/api/account/password");
    expect(calls).toEqual([{ kind: "signal", topics: ["admin.members", "admin.invites", "admin.aiSettings"] }, { kind: "revalidate" }]);
  });

  it("223 AC-10, 233 AC-6 bốn route ghi của tin nhắn 2xx không phát gì ở đây: use case tự báo đúng người, admin không biết ai vừa đọc", async () => {
    const { calls, api, send } = setup();
    api.route("PUT", MESSAGES_SEEN_PATH, { tool: "app", access: "self" }, (c) => c.json({ ok: true }));
    api.route("POST", MESSAGE_ACK_PATH, { tool: "app", access: "self" }, (c) => c.json({ ok: true }));
    api.route("POST", SEND_MESSAGE_PATH, { tool: "admin", access: "write" }, (c) => c.json({ ok: true }));
    api.route("POST", RECALL_MESSAGE_PATH, { tool: "admin", access: "write" }, (c) => c.json({ ok: true }));
    await send("PUT", MESSAGES_SEEN_PATH);
    await send("POST", MESSAGE_ACK_PATH.replace(":id", "1"));
    await send("POST", SEND_MESSAGE_PATH);
    await send("POST", RECALL_MESSAGE_PATH.replace(":id", "1"));
    expect(calls).toEqual([]);
  });

  it("GET, response 4xx, 5xx, 415 và handler ném lỗi không phát gì", async () => {
    const { calls, api, app, send } = setup();
    api.route("GET", "/api/g", { tool: "translator", access: "read" }, (c) => c.json({ ok: true }));
    api.route("POST", "/api/e4", { tool: "translator", access: "write" }, (c) => c.json({ error: "x" }, 400));
    api.route("POST", "/api/e5", { tool: "admin", access: "write" }, (c) => c.json({ error: "x" }, 500));
    api.route("POST", "/api/boom", { tool: "translator", access: "write" }, () => {
      throw new Error("boom");
    });
    await app.request("/api/g");
    await send("POST", "/api/e4");
    await send("POST", "/api/e5");
    await send("POST", "/api/boom");
    await app.request("/api/e4", { method: "POST", body: "x" }); // 415
    expect(calls).toEqual([]);
  });

  it("móc ném lỗi không làm hỏng response đã thành công", async () => {
    const app = new Hono();
    const api = createApiRouter(app, {
      afterWrite: () => {
        throw new Error("hub hỏng");
      },
    });
    api.route("POST", "/api/w", { tool: "translator", access: "write" }, (c) => c.json({ ok: true }));
    const res = await app.request("/api/w", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect(res.status).toBe(200);
  });
});

describe("103 AC-8 route self của translator tới đúng người gọi (bảng chủ đề của composition root)", () => {
  class Timers implements PushTimers {
    private tasks: Array<() => void> = [];
    after(fn: () => void) {
      this.tasks.push(fn);
      return () => void (this.tasks = this.tasks.filter((t) => t !== fn));
    }
    every() {
      return () => {};
    }
    flush() {
      const tasks = this.tasks;
      this.tasks = [];
      for (const t of tasks) t();
    }
  }
  const FULL: UserAccess = { kind: "full" };
  const subject = (userId: number, access: UserAccess): PushSubject => ({ userId, username: `u${userId}`, role: access.kind === "full" ? "admin" : "member", access, sessionTokenHash: `h${userId}` });

  it("PUT self 2xx do member gọi → chỉ kết nối của member nhận translator.issues, projects, unread; không queue, status", async () => {
    const timers = new Timers();
    const hub = createPushHub({ timers });
    const received = new Map<number, string[][]>();
    const open = (s: PushSubject) => {
      received.set(s.userId, []);
      hub.open(s, {
        write: (chunk) => {
          if (chunk.startsWith("event: change")) received.get(s.userId)!.push(JSON.parse(chunk.split("data: ")[1]!.trim()).topics as string[]);
        },
        close: () => {},
      });
    };
    open(subject(1, FULL));
    open(subject(2, FULL));
    open(subject(3, { kind: "granted", tools: [{ tool: "translator", projects: ["org:fake/2"] }] }));
    open(subject(4, { kind: "granted", tools: [{ tool: "translator", projects: ["org:fake/1"] }] }));
    const guard: ApiGuard = (c) => (setCurrentUser(c, { userId: 3, username: "u3", role: "member", sessionTokenHash: "h3", mustChangePassword: false }), null);
    const app = new Hono();
    const api = createApiRouter(app, { guard, afterWrite: createRouteSignals(hub) });
    api.route("PUT", "/api/issues/:id/read", { tool: "translator", access: "self" }, (c) => c.json({ unread: false }));
    const res = await app.request("/api/issues/I_Y/read", { method: "PUT", headers: { "content-type": "application/json" }, body: "{}" });
    expect(res.status).toBe(200);
    timers.flush();
    expect(received.get(3)).toEqual([["translator.issues", "translator.projects", "translator.unread"]]);
    expect([received.get(1), received.get(2), received.get(4)]).toEqual([[], [], []]);
  });
});

describe("145 AC-14, AC-15 chủ đề todo.board (bảng chủ đề của composition root)", () => {
  it("route self của Todo chỉ báo các kết nối của chính người gọi, kể cả admin khác không nhận", () => {
    const tasks: Array<() => void> = [];
    const hub = createPushHub({ timers: { after: (fn) => (tasks.push(fn), () => {}), every: () => () => {} } });
    const received = new Map<string, string[][]>();
    const open = (name: string, userId: number, access: UserAccess) => {
      received.set(name, []);
      hub.open(
        { userId, username: name, role: access.kind === "full" ? "admin" : "member", access, sessionTokenHash: name },
        { write: (chunk) => void (chunk.startsWith("event: change") && received.get(name)!.push(JSON.parse(chunk.split("data: ")[1]!.trim()).topics as string[])), close: () => {} },
      );
    };
    const todo: UserAccess = { kind: "granted", tools: [{ tool: "todo", projects: null }] };
    open("mai-1", 3, todo);
    open("mai-2", 3, todo);
    open("an", 4, todo);
    open("admin", 1, { kind: "full" });
    expect(hub.topicsOf("todo")).toEqual(["todo.board"]);
    hub.signal(hub.topicsOf("todo"), { userId: 3 });
    for (const t of tasks.splice(0)) t();
    expect([...received.values()]).toEqual([[["todo.board"]], [["todo.board"]], [], []]);
  });
});
