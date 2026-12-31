import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildDeps, type Deps } from "../../composition-root.ts";
import { DEFAULT_SESSION_TOKEN } from "../../test-harness/identity.ts";
import { createApp } from "../app.ts";
import { BATCH_MS, type PushSubject } from "../push/push-hub.ts";
import { GRANTABLE_TOOLS } from "../tool-catalog.ts";
import { SEND_MAX_BODY_BYTES } from "./messages-api.ts";

const JSON_HEADERS = { "content-type": "application/json" };
let deps: Deps;
let app: ReturnType<typeof createApp>;

const send = (method: string, path: string, cookie: string | null, body?: unknown) =>
  app.request(path, { method, headers: { ...(body === undefined ? {} : JSON_HEADERS), ...(cookie ? { cookie } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const json = async <T = Record<string, unknown>>(res: Response | Promise<Response>): Promise<T> => (await (await res).json()) as T;
const admin = () => `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
const identity = (path: string, body: unknown, method = "POST") => app.request(`/__test__/identity${path}`, { method, headers: JSON_HEADERS, body: JSON.stringify(body) });

interface Account {
  id: number;
  cookie: string;
}
async function account(username: string, tools: string[] = [], role: "admin" | "member" = "member"): Promise<Account> {
  const { id } = await json<{ id: number }>(identity("/accounts", { username, password: "mat-khau-dong-nghiep", role }));
  if (tools.length > 0) expect((await identity("/access", { username, tools: tools.map((tool) => (tool === "translator" ? { tool, projects: [] } : { tool })) }, "PUT")).ok).toBe(true);
  const { token } = await json<{ token: string }>(identity("/sessions", { username }));
  return { id, cookie: `${deps.identity.cookieName}=${token}` };
}
const post = (body: Record<string, unknown>, cookie: string | null = admin()) => send("POST", "/api/admin/messages", cookie, { to: { kind: "everyone" }, level: "info", body: "Jira đang lỗi", ...body });
const inbox = async (who: Account) => (await json<{ messages: { id: number; level: string; read: boolean }[] }>(send("GET", "/api/messages", who.cookie))).messages;

let an: Account;
let binh: Account;

beforeEach(async () => {
  deps = buildDeps("fake");
  app = createApp(deps);
  an = await account("an", ["worklog-assistant"]);
  binh = await account("binh");
});

describe("gửi tin (223)", () => {
  it("AC-1, AC-2 gửi theo tool tới đúng người được cấp và admin khác, kèm số người nhận", async () => {
    const boss = await account("sep", [], "admin");
    const res = await post({ to: { kind: "tool", tool: "worklog-assistant" }, level: "important" });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await json(res)).toEqual({
      message: { id: 1, level: "important", body: "Jira đang lỗi", sentAt: expect.stringMatching(/Z$/) as string, sentBy: expect.any(String) as string, to: { kind: "tool", tool: "worklog-assistant" }, recipients: 2, read: 0, recalled: null, about: null },
      skipped: [],
    });
    expect(await inbox(an)).toHaveLength(1);
    expect(await inbox(boss)).toHaveLength(1);
    expect(await inbox(binh)).toEqual([]);
  });

  it("AC-4 tài khoản bị khoá bị bỏ qua và báo lại; chỉ còn người không nhận được → 409, không có tin", async () => {
    expect((await send("POST", `/api/admin/members/${binh.id}/lock`, admin(), {})).status).toBe(200);
    expect(await json(post({ to: { kind: "people", userIds: [an.id, binh.id] } }))).toMatchObject({ message: { recipients: 1 }, skipped: [{ userId: binh.id, username: "binh", reason: "locked" }] });
    const none = await post({ to: { kind: "people", userIds: [binh.id] } });
    expect([none.status, await json(none)]).toEqual([409, { error: "no_recipients" }]);
    expect((await json<{ messages: unknown[] }>(send("GET", "/api/admin/messages", admin()))).messages).toHaveLength(1);
  });

  it("AC-5 sai dạng hay sai nội dung → 400 với mã riêng, không có tin", async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ body: "  " }, "body_required"],
      [{ body: "a".repeat(1001) }, "body_too_long"],
      [{ body: "a".repeat(SEND_MAX_BODY_BYTES / 2) }, "body_too_long"],
      [{ body: "a".repeat(SEND_MAX_BODY_BYTES) }, "invalid_input"],
      [{ body: 1 }, "invalid_input"],
      [{ level: "khan" }, "invalid_input"],
      [{ to: { kind: "people", userIds: [] } }, "invalid_input"],
      [{ to: { kind: "people", userIds: Array.from({ length: 201 }, (_, i) => i + 1) } }, "invalid_input"],
      [{ to: { kind: "tool", tool: "slack-catchup" } }, "invalid_input"],
      [{ to: { kind: "everyone", userIds: [1] } }, "invalid_input"],
      [{ sentBy: 1 }, "invalid_input"],
    ];
    for (const [body, error] of cases) {
      const res = await post(body);
      expect([res.status, await json(res)]).toEqual([400, { error }]);
    }
    expect(await json(send("GET", "/api/admin/messages", admin()))).toEqual({ messages: [], hasMore: false });
  });

  it("234 AC-9 tin kèm việc: mục Đã gửi trả đúng việc đó, giờ về một dạng; người nhận không thấy", async () => {
    const outage = { kind: "outage", service: "jira", from: "2026-12-30T09:20:00Z", to: null };
    const error = { kind: "error", tool: "worklog-assistant", code: "jira_check_failed:unauthorized" };
    const stored = { ...outage, from: "2026-12-30T09:20:00.000Z" };
    expect(await json(post({ about: outage }))).toMatchObject({ message: { id: 1, about: stored } });
    await post({ about: error });
    await post({ about: { ...outage, to: outage.from } });
    await post({});
    const { messages } = await json<{ messages: { about: unknown }[] }>(send("GET", "/api/admin/messages", admin()));
    expect(messages.map((m) => m.about)).toEqual([null, { ...stored, to: stored.from }, error, stored]);
    expect(Object.keys((await inbox(an))[0]!)).toEqual(["id", "level", "body", "sentAt", "read"]);
    expect(await json(send("POST", "/api/admin/messages/1/recall", admin(), {}))).toMatchObject({ message: { about: stored } });
    for (const about of [...["github", "jira", "slack", "ai"].map((service) => ({ ...stored, service })), { ...error, tool: "a".repeat(200), code: "b".repeat(200) }]) {
      expect(await json(post({ about }))).toMatchObject({ message: { about } });
    }
  });

  it("234 AC-9 việc sai → 400, không có tin", async () => {
    const outage = { kind: "outage", service: "jira", from: "2026-12-30T09:20:00Z", to: null };
    const error = { kind: "error", tool: "todo", code: "invalid_input" };
    const wrong = [null, {}, { kind: "khac" }, { ...outage, service: "todo" }, { ...outage, from: "hôm nay" }, { ...outage, to: undefined }, { ...outage, to: "2026-12-30T09:19:59Z" }, { ...outage, x: 1 }, { ...error, code: "" }, { ...error, tool: "a".repeat(201) }, { ...error, code: "a".repeat(201) }, { ...error, service: "jira" }];
    for (const about of wrong) {
      const res = await post({ about });
      expect([about, res.status, await json(res)]).toEqual([about, 400, { error: "invalid_input" }]);
    }
    expect(await json(send("GET", "/api/admin/messages", admin()))).toEqual({ messages: [], hasMore: false });
  });

  it("AC-9 người gửi bị hạ quyền giữa cổng và transaction → 403 forbidden như cổng phân quyền", async () => {
    const execute = () => ({ ok: false, error: "actor_not_admin" }) as const;
    app = createApp({ ...deps, messages: { ...deps.messages, send: { execute } } });
    const res = await post({});
    expect([res.status, await json(res)]).toEqual([403, { error: "forbidden" }]);
  });

  it("form chọn người nhận: mọi tool cấp được theo danh mục, không có người gọi", async () => {
    const view = await json<{ people: { userId: number }[]; tools: { tool: string; userIds: number[] }[] }>(send("GET", "/api/admin/messages/audiences", admin()));
    expect(view.people.map((p) => p.userId)).toEqual([an.id, binh.id]);
    expect(view.tools.map((t) => t.tool)).toEqual(GRANTABLE_TOOLS.map((t) => t.id));
    expect(view.tools.find((t) => t.tool === "worklog-assistant")?.userIds).toEqual([an.id]);
  });

  it("AC-8 xem ai đã đọc, không có giờ đọc; tin không có hay before sai → lỗi", async () => {
    await post({});
    await send("PUT", "/api/messages/seen", an.cookie, { ids: [1] });
    expect(await json(send("GET", "/api/admin/messages", admin()))).toMatchObject({ messages: [{ id: 1, recipients: 2, read: 1 }], hasMore: false });
    expect(await json(send("GET", "/api/admin/messages/1/recipients", admin()))).toEqual({
      recipients: [{ userId: an.id, username: "an", locked: false, read: true }, { userId: binh.id, username: "binh", locked: false, read: false }],
    });
    expect((await send("GET", "/api/admin/messages/9/recipients", admin())).status).toBe(404);
    expect((await send("GET", "/api/admin/messages?before=abc", admin())).status).toBe(400);
    expect(await json(send("GET", "/api/admin/messages?before=1", admin()))).toEqual({ messages: [], hasMore: false });
  });

  it("AC-9 member 403, chưa đăng nhập 401 ở mọi route của phần gửi; không có gì được ghi", async () => {
    const routes: [string, string, unknown?][] = [["GET", "/api/admin/messages"], ["GET", "/api/admin/messages/audiences"], ["GET", "/api/admin/messages/1/recipients"], ["POST", "/api/admin/messages/1/recall", {}], ["POST", "/api/admin/messages", { to: { kind: "everyone" }, level: "info", body: "x" }]];
    for (const [method, path, body] of routes) {
      expect((await send(method, path, an.cookie, body)).status).toBe(403);
      expect((await send(method, path, null, body)).status).toBe(401);
    }
    for (const path of ["/api/messages", "/api/messages/unread"]) expect((await send("GET", path, null)).status).toBe(401);
    expect(await inbox(binh)).toEqual([]);
  });
});

describe("tin của tôi (223)", () => {
  it("AC-6 người chưa được cấp tool nào cũng đọc được; seen không chạm tin quan trọng, ack thì có", async () => {
    await post({ level: "important" });
    await post({});
    expect(await json(send("GET", "/api/messages/unread", binh.cookie))).toMatchObject({ count: 2, important: [{ id: 1, read: false }] });
    expect((await send("PUT", "/api/messages/seen", binh.cookie, { ids: [1, 2] })).status).toBe(200);
    expect((await inbox(binh)).map((m) => [m.id, m.read])).toEqual([[2, true], [1, false]]);
    expect((await send("POST", "/api/messages/1/ack", binh.cookie, {})).status).toBe(200);
    expect((await send("POST", "/api/messages/1/ack", binh.cookie, {})).status).toBe(200);
    expect(await json(send("GET", "/api/messages/unread", binh.cookie))).toEqual({ count: 0, important: [] });
  });

  it("AC-7 tin của người khác như không tồn tại; response không có tên người gửi hay người nhận khác", async () => {
    await post({ to: { kind: "people", userIds: [an.id] }, level: "important" });
    for (const id of ["1", "99", "0", "abc"]) {
      const res = await send("POST", `/api/messages/${id}/ack`, binh.cookie, {});
      expect([res.status, await json(res)]).toEqual([404, { error: "message_not_found" }]);
    }
    const mine = await inbox(an);
    expect(mine).toEqual([{ id: 1, level: "important", body: "Jira đang lỗi", sentAt: expect.any(String) as string, read: false }]);
  });

  it("seen, ack: thân sai dạng → 400", async () => {
    for (const body of [{}, { ids: [] }, { ids: ["1"] }, { ids: [1], userId: an.id }]) expect((await send("PUT", "/api/messages/seen", an.cookie, body)).status).toBe(400);
    expect((await send("POST", "/api/messages/1/ack", an.cookie, { userId: 1 })).status).toBe(400);
  });
});

describe("thu hồi tin (233)", () => {
  const recall = (id: number | string, cookie: string | null = admin(), body: unknown = {}) => send("POST", `/api/admin/messages/${id}/recall`, cookie, body);

  it("AC-1, AC-2 người nhận không còn thấy tin; admin vẫn thấy, kèm ai thu hồi, lúc nào và ai đã đọc", async () => {
    await post({ level: "important" });
    await send("POST", "/api/messages/1/ack", an.cookie, {});
    const res = await recall(1);
    expect([res.status, res.headers.get("cache-control")]).toEqual([200, "no-store"]);
    const { message } = await json<{ message: Record<string, unknown> }>(res);
    expect(message).toMatchObject({ id: 1, body: "Jira đang lỗi", recipients: 2, read: 1, recalled: { at: expect.stringMatching(/Z$/) as string, by: expect.any(String) as string } });
    for (const who of [an, binh]) {
      expect(await inbox(who)).toEqual([]);
      expect(await json(send("GET", "/api/messages/unread", who.cookie))).toEqual({ count: 0, important: [] });
    }
    expect(await json(send("GET", "/api/admin/messages", admin()))).toEqual({ messages: [message], hasMore: false });
    expect(await json(send("GET", "/api/admin/messages/1/recipients", admin()))).toMatchObject({ recipients: [{ username: "an", read: true }, { username: "binh", read: false }] });
    expect(await json(recall(1))).toEqual({ message });
  });

  it("AC-4 bấm Đã hiểu đúng lúc tin vừa bị thu hồi: 200, vẫn tính là chưa đọc, không thành lỗi thao tác của người đó", async () => {
    await post({ to: { kind: "people", userIds: [an.id] }, level: "important" });
    await recall(1);
    expect((await send("POST", "/api/messages/1/ack", an.cookie, {})).status).toBe(200);
    expect((await send("PUT", "/api/messages/seen", an.cookie, { ids: [1] })).status).toBe(200);
    expect((await send("POST", "/api/messages/1/ack", binh.cookie, {})).status).toBe(404);
    expect(await json(send("GET", "/api/admin/messages", admin()))).toMatchObject({ messages: [{ read: 0 }] });
  });

  it("AC-5 member 403, chưa đăng nhập 401, id lạ hay sai dạng 404, thân lạ 400; tin không đổi", async () => {
    await post({});
    expect((await recall(1, an.cookie)).status).toBe(403);
    expect((await recall(1, null)).status).toBe(401);
    for (const id of ["99", "0", "abc"]) {
      const res = await recall(id);
      expect([res.status, await json(res)]).toEqual([404, { error: "message_not_found" }]);
    }
    expect((await recall(1, admin(), { userId: 1 })).status).toBe(400);
    expect(await inbox(an)).toHaveLength(1);
  });

  it("AC-5 người gọi bị hạ quyền giữa cổng và transaction → 403 forbidden như cổng phân quyền", async () => {
    const execute = () => ({ ok: false, error: "actor_not_admin" }) as const;
    app = createApp({ ...deps, messages: { ...deps.messages, recall: { execute } } });
    const res = await recall(1);
    expect([res.status, await json(res)]).toEqual([403, { error: "forbidden" }]);
  });
});

describe("tín hiệu đẩy (223 AC-10, 233 AC-6)", () => {
  const listen = (userId: number, isAdmin = false) => {
    const chunks: string[] = [];
    const subject: PushSubject = { userId, username: `u${userId}`, role: isAdmin ? "admin" : "member", access: isAdmin ? { kind: "full" } : { kind: "granted", tools: [] }, sessionTokenHash: "h" };
    expect(deps.pushHub.open(subject, { write: (c) => void chunks.push(c), close: () => {} }).ok).toBe(true);
    return () => chunks.filter((c) => c.startsWith("event: change")).splice(0).map((c) => (JSON.parse(c.split("data: ")[1]!) as { topics: string[] }).topics);
  };
  const settle = () => new Promise((r) => setTimeout(r, BATCH_MS + 60));

  it("tin mới tới đúng người nhận; đọc tin chỉ báo tab của chính họ, admin không được báo", async () => {
    const revalidate = vi.spyOn(deps.pushHub, "revalidate");
    const [toAn, toBinh, toAdmin] = [listen(an.id), listen(binh.id), listen(9999, true)];
    await post({ to: { kind: "people", userIds: [an.id] } });
    await settle();
    expect([toAn(), toBinh(), toAdmin()]).toEqual([[["app.messages"]], [], []]);
    await send("PUT", "/api/messages/seen", an.cookie, { ids: [1] });
    await settle();
    await send("PUT", "/api/messages/seen", an.cookie, { ids: [1] });
    await send("POST", "/api/messages/1/ack", an.cookie, {});
    await settle();
    expect([toAn(), toBinh(), toAdmin()]).toEqual([[["app.messages"], ["app.messages"]], [], []]);
    expect(revalidate).not.toHaveBeenCalled();
  });

  it("233 AC-6 thu hồi báo mọi người nhận, kể cả người đã đọc, một lần; người khác và tab admin thì không", async () => {
    const chi = await account("chi");
    await post({ to: { kind: "people", userIds: [an.id, binh.id] } });
    await send("PUT", "/api/messages/seen", an.cookie, { ids: [1] });
    await settle();
    const revalidate = vi.spyOn(deps.pushHub, "revalidate");
    const all = [listen(an.id), listen(binh.id), listen(chi.id), listen(9999, true)];
    await send("POST", "/api/admin/messages/1/recall", admin(), {});
    await settle();
    await send("POST", "/api/admin/messages/1/recall", admin(), {});
    await settle();
    expect(all.map((topics) => topics())).toEqual([[["app.messages"]], [["app.messages"]], [], []]);
    expect(revalidate).not.toHaveBeenCalled();
  });
});
