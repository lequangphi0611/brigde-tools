import { beforeEach, describe, expect, it } from "vitest";
import { buildDeps, type Deps } from "../../composition-root.ts";
import { DEFAULT_SESSION_TOKEN } from "../../test-harness/identity.ts";
import { createApp } from "../app.ts";

const JSON_HEADERS = { "content-type": "application/json" };
const T0 = "2026-12-10T01:00:00.000Z";
const BASE = "http://localhost:4317";

let deps: Deps;
let lines: string[];
let baseUrl: string;
let app: ReturnType<typeof createApp>;

function rebuild(): void {
  lines = [];
  baseUrl = BASE;
  app = createApp({ ...deps, invites: { ...deps.invites, inviteBaseUrl: () => baseUrl, log: (l) => lines.push(l) } });
}
const adminCookie = () => `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
const call = (method: string, path: string, opts: { body?: unknown; cookie?: string | null; headers?: Record<string, string> } = {}) =>
  app.request(path, {
    method,
    headers: { ...(method === "GET" ? {} : JSON_HEADERS), ...(opts.cookie === null ? {} : { cookie: opts.cookie ?? adminCookie() }), ...opts.headers },
    ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
  });
const countInvites = () => (deps.storage.raw.prepare("SELECT count(*) n FROM invite_link").get() as { n: number }).n;
const goodBody = { tools: [{ tool: "translator", projects: ["org:fake/1"] }], expiresInDays: 7 };
const create = async (body: unknown = goodBody) => call("POST", "/api/admin/invites", { body });

beforeEach(() => {
  deps = buildDeps("fake");
  deps.harness!.clock.set(T0);
  rebuild();
});

describe("058 AC-8 API link mời của admin", () => {
  it("tạo link: 201, url dựng từ inviteBaseUrl, hạn T0 + 7 ngày", async () => {
    const res = await create();
    expect(res.status).toBe(201);
    const { invite } = (await res.json()) as { invite: { id: number; status: string; url: string; expiresAt: string; createdBy: string; tools: unknown } };
    expect(invite.status).toBe("active");
    expect(invite.url).toMatch(/^http:\/\/localhost:4317\/invite\/[A-Za-z0-9_-]{43}$/);
    expect(invite.expiresAt).toBe("2026-12-17T01:00:00.000Z");
    expect(invite.createdBy).toBe("fake-user");
    expect(invite.tools).toEqual([{ tool: "translator", projects: [{ id: "org:fake/1", title: null, ref: "fake/1", tracked: true }] }]);
  });

  it("thân sai → 400 invalid_input, không ghi", async () => {
    for (const body of [
      { ...goodBody, role: "admin" },
      { tools: [{ tool: "translator", projects: ["org:fake/1"], role: "admin" }], expiresInDays: 7 },
      { ...goodBody, expiresInDays: 0 },
      { ...goodBody, expiresInDays: 91 },
      { ...goodBody, expiresInDays: 1.5 },
      { ...goodBody, expiresInDays: "7" },
      { tools: goodBody.tools },
    ]) {
      const res = await create(body);
      expect([res.status, await res.json()]).toEqual([400, { error: "invalid_input" }]);
    }
    expect(countInvites()).toBe(0);
  });

  it("lỗi nghiệp vụ → 400 đúng mã", async () => {
    const err = async (tools: unknown) => {
      const res = await create({ tools, expiresInDays: 7 });
      return [res.status, await res.json()];
    };
    expect(await err([])).toEqual([400, { error: "invite_needs_tool" }]);
    expect(await err([{ tool: "translator", projects: [] }])).toEqual([400, { error: "invite_needs_project" }]);
    expect(await err([{ tool: "translator", projects: ["org:fake/9"] }])).toEqual([400, { error: "project_not_found" }]);
    expect(await err([{ tool: "admin", projects: [] }])).toEqual([400, { error: "tool_not_grantable" }]);
    expect(countInvites()).toBe(0);
  });

  it("hai link cùng thân → token khác; GET: mới nhất trước", async () => {
    const a = ((await (await create()).json()) as { invite: { id: number; url: string } }).invite;
    deps.harness!.clock.set("2026-12-10T01:01:00.000Z");
    const b = ((await (await create()).json()) as { invite: { id: number; url: string } }).invite;
    expect(a.url).not.toBe(b.url);
    const list = (await (await call("GET", "/api/admin/invites")).json()) as { invites: Array<{ id: number }> };
    expect(list.invites.map((i) => i.id)).toEqual([b.id, a.id]);
  });

  it("dừng: 200 stopped url null; lại → 409; id lạ → 404; hết hạn url null", async () => {
    const a = ((await (await create()).json()) as { invite: { id: number } }).invite;
    const stop = await call("POST", `/api/admin/invites/${a.id}/stop`, { body: {} });
    expect(stop.status).toBe(200);
    expect(await stop.json()).toMatchObject({ invite: { id: a.id, status: "stopped", url: null, stoppedAt: T0 } });
    const again = await call("POST", `/api/admin/invites/${a.id}/stop`, { body: {} });
    expect([again.status, await again.json()]).toEqual([409, { error: "invite_not_active" }]);
    for (const id of ["999", "abc"]) {
      const res = await call("POST", `/api/admin/invites/${id}/stop`, { body: {} });
      expect([res.status, await res.json()]).toEqual([404, { error: "invite_not_found" }]);
    }
    await create({ ...goodBody, expiresInDays: 1 });
    deps.harness!.clock.set("2026-12-11T01:00:00.000Z");
    const list = (await (await call("GET", "/api/admin/invites")).json()) as { invites: Array<{ status: string; url: string | null }> };
    expect(list.invites.map((i) => [i.status, i.url])).toEqual([["expired", null], ["stopped", null]]);
  });

  it("PUT, PATCH, DELETE → 404 not_found", async () => {
    const a = ((await (await create()).json()) as { invite: { id: number } }).invite;
    for (const method of ["PUT", "PATCH", "DELETE"]) {
      const res = await call(method, `/api/admin/invites/${a.id}`, { body: {} });
      expect([res.status, await res.json()]).toEqual([404, { error: "not_found" }]);
    }
  });
});

describe("058 AC-9 phân quyền khu Quản trị", () => {
  async function memberCookie(username: string, tools: unknown[]): Promise<string> {
    const post = (path: string, body: unknown) => app.request(`/__test__/identity${path}`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
    await post("/accounts", { username, password: "mat-khau-dong-nghiep", role: "member" });
    if (tools.length > 0) {
      await app.request("/__test__/identity/access", { method: "PUT", headers: JSON_HEADERS, body: JSON.stringify({ username, tools }) });
    }
    const { token } = (await (await post("/sessions", { username })).json()) as { token: string };
    return `${deps.identity.cookieName}=${token}`;
  }

  it("member (có hay không có tool) → 403 forbidden ở cả bốn route, không ghi", async () => {
    const cookies = [await memberCookie("mt", [{ tool: "translator", projects: ["org:fake/1"] }]), await memberCookie("mn", [])];
    for (const cookie of cookies) {
      for (const [method, path] of [["GET", "/api/admin/grantable-tools"], ["GET", "/api/admin/invites"], ["POST", "/api/admin/invites"], ["POST", "/api/admin/invites/1/stop"]] as const) {
        const res = await call(method, path, { cookie, ...(method === "POST" ? { body: goodBody } : {}) });
        expect([res.status, await res.json()]).toEqual([403, { error: "forbidden" }]);
      }
      // phân quyền trước 415
      const noType = await app.request("/api/admin/invites", { method: "POST", headers: { cookie }, body: "{}" });
      expect(noType.status).toBe(403);
    }
    expect(countInvites()).toBe(0);
    expect(lines).toEqual([]);
  });

  it("không cookie → 401; admin thiếu Content-Type → 415; /api/session admin không có admin trong access.tools", async () => {
    expect((await call("GET", "/api/admin/invites", { cookie: null })).status).toBe(401);
    expect((await call("POST", "/api/admin/invites", { cookie: null, body: goodBody })).status).toBe(401);
    expect((await app.request("/api/admin/invites", { method: "POST", headers: { cookie: adminCookie() }, body: "{}" })).status).toBe(415);
    const session = (await (await call("GET", "/api/session")).json()) as { access: { tools: Array<{ tool: string }> } };
    expect(session.access.tools.map((t) => t.tool)).toEqual(["translator", "worklog-assistant", "todo"]);
  });
});

describe("058 AC-10 danh mục tool cấp được", () => {
  it("project đang theo dõi kèm title và ref", async () => {
    await deps.harness!.projects.sync([
      { owner: "fake", number: 1, ownerType: "org", statusField: "Status", closedStatuses: [] },
      { owner: "fake", number: 2, ownerType: "org", statusField: "Status", closedStatuses: [] },
    ]);
    const res = await call("GET", "/api/admin/grantable-tools");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      tools: [
        { tool: "translator", scope: "project", projects: [{ id: "org:fake/1", title: null, ref: "fake/1" }, { id: "org:fake/2", title: null, ref: "fake/2" }] },
        { tool: "worklog-assistant", scope: "none", projects: [] },
        { tool: "todo", scope: "none", projects: [] },
      ],
    });
    // Tên project có sau khi poll lấy được (007).
    deps.harness!.github.seedBoard({ owner: "fake", ownerType: "org", number: 1 }, { title: "Fake Project", issues: [] });
    deps.harness!.github.seedBoard({ owner: "fake", ownerType: "org", number: 2 }, { title: "Bảng thứ hai", issues: [] });
    await deps.harness!.pollCycle.run();
    const titled = (await (await call("GET", "/api/admin/grantable-tools")).json()) as { tools: Array<{ projects: Array<{ title: string | null }> }> };
    expect(titled.tools[0]!.projects.map((p) => p.title)).toEqual(["Fake Project", "Bảng thứ hai"]);
  });
});

describe("058 AC-11 địa chỉ link do server dựng, không lưu", () => {
  it("đổi inviteBaseUrl → url đổi, cùng token; DB không chứa http", async () => {
    const created = ((await (await create()).json()) as { invite: { url: string } }).invite;
    const token = created.url.split("/invite/")[1];
    baseUrl = "http://192.168.1.20:4317";
    const list = (await (await call("GET", "/api/admin/invites")).json()) as { invites: Array<{ url: string }> };
    expect(list.invites[0]!.url).toBe(`http://192.168.1.20:4317/invite/${token}`);
    const rows = deps.storage.raw.prepare("SELECT * FROM invite_link").all();
    expect(JSON.stringify(rows)).not.toContain("http");
  });
});

describe("032 D-8 GET /api/admin/invites trả network", () => {
  it("loopback / lan theo nguồn chế độ mạng", async () => {
    deps.harness!.network.set({ kind: "lan", hosts: ["bridge-pc"] });
    expect(((await (await call("GET", "/api/admin/invites")).json()) as { network: string }).network).toBe("lan");
    deps.harness!.network.reset();
    expect(((await (await call("GET", "/api/admin/invites")).json()) as { network: string }).network).toBe("loopback");
  });
});

describe("058 AC-12 log [auth] của link mời", () => {
  it("INVITE_CREATED / INVITE_STOPPED, không lộ token, URL, id project; lỗi không ghi", async () => {
    const a = ((await (await create()).json()) as { invite: { id: number; url: string } }).invite;
    const b = ((await (await create({ ...goodBody, expiresInDays: null })).json()) as { invite: { id: number } }).invite;
    await call("POST", `/api/admin/invites/${a.id}/stop`, { body: {} });
    expect(lines).toEqual([
      `[auth] INVITE_CREATED invite=${a.id} by=1 tools=translator projects=1 expires=2026-12-17T01:00:00.000Z`,
      `[auth] INVITE_CREATED invite=${b.id} by=1 tools=translator projects=1 expires=never`,
      `[auth] INVITE_STOPPED invite=${a.id} by=1`,
    ]);
    const token = a.url.split("/invite/")[1]!;
    for (const l of lines) {
      expect(l).not.toContain(token);
      expect(l).not.toContain("/invite/");
      expect(l).not.toContain("org:fake");
    }
    const before = lines.length;
    await create({ ...goodBody, role: "admin" });
    await call("POST", `/api/admin/invites/${a.id}/stop`, { body: {} });
    await call("POST", "/api/admin/invites/999/stop", { body: {} });
    expect(lines).toHaveLength(before);
  });
});
