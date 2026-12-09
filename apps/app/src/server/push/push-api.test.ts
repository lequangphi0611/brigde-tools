import http from "node:http";
import type { AddressInfo } from "node:net";
import { serve } from "@hono/node-server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildDeps, type Deps } from "../../composition-root.ts";
import { createLifecycle } from "../../lifecycle.ts";
import { DEFAULT_SESSION_TOKEN } from "../../test-harness/identity.ts";
import { createApp } from "../app.ts";
import { CONTENT_SECURITY_POLICY } from "../app.ts";
import { MAX_CONNECTIONS_PER_USER } from "./push-hub.ts";

type Server = http.Server;

let deps: Deps;
let server: Server;
let base: string;
const aborts: AbortController[] = [];

beforeEach(async () => {
  deps = buildDeps("fake");
  deps.pushHub.registerTopics([{ topic: "translator.issues", audience: { kind: "tool", tool: "translator" } }]);
  const app = createApp(deps);
  await new Promise<void>((resolve) => {
    server = serve({ fetch: app.fetch, hostname: "127.0.0.1", port: 0 }, (info: AddressInfo) => {
      base = `http://127.0.0.1:${info.port}`;
      resolve();
    }) as unknown as Server;
  });
});

afterEach(async () => {
  for (const a of aborts.splice(0)) a.abort();
  deps.pushHub.closeAll();
  server.closeAllConnections(); // socket keep-alive nhàn rỗi của undici không thuộc phạm vi kiểm
  await new Promise<void>((resolve) => {
    if (!server.listening) return resolve();
    server.close(() => resolve());
  });
});

const cookie = () => `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;

/** Mở luồng thật; đọc nền liên tục vào bộ đệm (không mất chunk). */
async function openStream(headers: Record<string, string> = { cookie: cookie() }) {
  const ac = new AbortController();
  aborts.push(ac);
  const res = await fetch(`${base}/api/events`, { headers, signal: ac.signal });
  const decoder = new TextDecoder();
  const state = { text: "", done: false };
  const reader = res.body?.getReader();
  const finished = (async () => {
    if (!reader) return;
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        state.text += decoder.decode(chunk.value, { stream: true });
      }
    } catch {
      // abort phía client
    }
    state.done = true;
  })();
  return {
    res,
    abort: () => ac.abort(),
    finished,
    state,
    async until(pattern: string, timeoutMs = 3000): Promise<string> {
      const deadline = Date.now() + timeoutMs;
      while (!state.text.includes(pattern)) {
        if (Date.now() > deadline) throw new Error(`không nhận được ${pattern}; có: ${JSON.stringify(state.text)}`);
        await new Promise((r) => setTimeout(r, 20));
      }
      return state.text;
    },
  };
}

async function waitFor(check: () => boolean, timeoutMs = 3000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("hết giờ chờ điều kiện");
    await new Promise((r) => setTimeout(r, 20));
  }
}

describe("GET /api/events (052 AC-7, AC-17, tích hợp serve() thật)", () => {
  it("header đúng: text/event-stream, no-store, CSP; mở luồng gửi retry + comment; trạm đếm 1", async () => {
    const s = await openStream();
    expect(s.res.status).toBe(200);
    expect(s.res.headers.get("content-type")).toContain("text/event-stream");
    expect(s.res.headers.get("cache-control")).toBe("no-store");
    expect(s.res.headers.get("content-security-policy")).toBe(CONTENT_SECURITY_POLICY);
    await s.until(": open");
    expect(deps.pushHub.connectionCount()).toBe(1);
    expect(deps.pushHub.list()).toEqual([{ userId: expect.any(Number), username: "fake-user" }]);
  });

  it("nhận tín hiệu qua luồng thật, đúng dạng event change", async () => {
    const s = await openStream();
    await s.until(": open");
    deps.pushHub.signal(["translator.issues"]);
    const text = await s.until("event: change");
    expect(text).toContain('event: change\ndata: {"topics":["translator.issues"]}\n\n');
  });

  it("client ngắt (abort) → trạm đếm về 0", async () => {
    const s = await openStream();
    await s.until(": open");
    expect(deps.pushHub.connectionCount()).toBe(1);
    s.abort();
    await waitFor(() => deps.pushHub.connectionCount() === 0);
  });

  it("hub.closeAll đóng luồng phía client (server đóng chủ động)", async () => {
    const s = await openStream();
    await s.until(": open");
    deps.pushHub.closeAll();
    const end = await Promise.race([s.finished.then(() => "done"), new Promise((r) => setTimeout(() => r("timeout"), 3000))]);
    expect(end).toBe("done");
    expect(deps.pushHub.connectionCount()).toBe(0);
  });

  it("server.close() không treo khi còn luồng mở nếu đóng luồng trước (lifecycle)", async () => {
    const s = await openStream();
    await s.until(": open");
    const calls: string[] = [];
    let closed: Promise<void> = Promise.resolve();
    const lifecycle = createLifecycle({
      deps: { storage: { close: () => calls.push("db.close") }, pushHub: deps.pushHub },
      log: () => {},
      closeServer: () => {
        closed = new Promise<void>((resolve) => void server.close(() => resolve()));
      },
      exit: () => {},
    });
    lifecycle.shutdown();
    expect(deps.pushHub.connectionCount()).toBe(0); // luồng đã đóng trước/cùng lúc với server
    await s.finished; // client thấy luồng kết thúc
    server.closeIdleConnections(); // luồng đã kết thúc nên kết nối của nó nhàn rỗi; không còn gì giữ server.close() lại
    const result = await Promise.race([closed.then(() => "closed"), new Promise((r) => setTimeout(() => r("hang"), 3000))]);
    expect(result).toBe("closed");
  });

  it("kết nối thứ 11 của một người → 503 push_unavailable (JSON), 10 cũ không bị ảnh hưởng", async () => {
    const open = [];
    for (let i = 0; i < MAX_CONNECTIONS_PER_USER; i++) open.push(await openStream());
    await waitFor(() => deps.pushHub.connectionCount() === MAX_CONNECTIONS_PER_USER);
    const res = await fetch(`${base}/api/events`, { headers: { cookie: cookie() } });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "push_unavailable" });
    expect(deps.pushHub.connectionCount()).toBe(MAX_CONNECTIONS_PER_USER);
  });

  it("AC-7: không cookie → 401 unauthenticated; Host lạ → 403 forbidden_host; chưa có admin → 401 setup_required", async () => {
    const noCookie = await fetch(`${base}/api/events`);
    expect(noCookie.status).toBe(401);
    expect(await noCookie.json()).toEqual({ error: "unauthenticated" });
    // fetch (undici) không cho đặt Host: dùng node:http
    const evil = await new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = http.request(`${base}/api/events`, { headers: { cookie: cookie(), host: "evil.example" } }, (r) => {
        let body = "";
        r.on("data", (d) => (body += d));
        r.on("end", () => resolve({ status: r.statusCode ?? 0, body }));
      });
      req.on("error", reject);
      req.end();
    });
    expect(evil.status).toBe(403);
    expect(JSON.parse(evil.body)).toEqual({ error: "forbidden_host" });
    deps.storage.raw.exec("DELETE FROM user_session; DELETE FROM user_account");
    const setup = await fetch(`${base}/api/events`);
    expect(setup.status).toBe(401);
    expect(await setup.json()).toEqual({ error: "setup_required" });
  });

  it("AC-7: tài khoản buộc đổi mật khẩu → 403 password_change_required", async () => {
    deps.storage.raw.exec("UPDATE user_account SET must_change_password = 1");
    const res = await fetch(`${base}/api/events`, { headers: { cookie: cookie() } });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "password_change_required" });
  });
});
