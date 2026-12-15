import { describe, expect, it } from "vitest";
import type { UserAccess } from "../../contexts/identity-access/domain/tool-access.ts";
import { BATCH_MS, KEEP_ALIVE_MS, MAX_CONNECTIONS_PER_USER, MAX_CONNECTIONS_TOTAL, PushHub, type PushSubject, type PushTimers, type TopicRule } from "./push-hub.ts";

class ManualTimers implements PushTimers {
  now = 0;
  private tasks: { id: number; at: number; every: number | null; fn: () => void }[] = [];
  private seq = 0;
  after(fn: () => void, ms: number) {
    const t = { id: this.seq++, at: this.now + ms, every: null, fn };
    this.tasks.push(t);
    return () => void (this.tasks = this.tasks.filter((x) => x !== t));
  }
  every(fn: () => void, ms: number) {
    const t = { id: this.seq++, at: this.now + ms, every: ms, fn };
    this.tasks.push(t);
    return () => void (this.tasks = this.tasks.filter((x) => x !== t));
  }
  get pending(): number {
    return this.tasks.length;
  }
  advance(ms: number): void {
    const end = this.now + ms;
    for (;;) {
      const next = this.tasks.filter((t) => t.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!next) break;
      this.now = next.at;
      if (next.every !== null) next.at += next.every;
      else this.tasks = this.tasks.filter((t) => t !== next);
      next.fn();
    }
    this.now = end;
  }
}

const RULES: TopicRule[] = [
  { topic: "translator.issues", audience: { kind: "tool", tool: "translator" } },
  { topic: "translator.unread", audience: { kind: "toolTarget", tool: "translator" } },
  { topic: "translator.queue", audience: { kind: "admin" } },
  { topic: "translator.status", audience: { kind: "admin" } },
  { topic: "admin.members", audience: { kind: "admin" } },
  { topic: "app.session", audience: { kind: "target" } },
];

const FULL: UserAccess = { kind: "full" };
const granted = (...tools: { tool: string; projects: string[] | null }[]): UserAccess => ({ kind: "granted", tools });
const subject = (userId: number, access: UserAccess, hash = `h${userId}`): PushSubject => ({ userId, username: `u${userId}`, role: access.kind === "full" ? "admin" : "member", access, sessionTokenHash: hash });

function setup(resolve?: (s: PushSubject) => PushSubject | null) {
  const timers = new ManualTimers();
  const hub = new PushHub({ timers, ...(resolve ? { resolve } : {}) });
  hub.registerTopics(RULES);
  const open = (s: PushSubject) => {
    const log: string[] = [];
    const state = { closed: false, fail: false };
    const result = hub.open(s, {
      write: (chunk) => {
        if (state.fail) throw new Error("ghi lỗi");
        log.push(chunk);
      },
      close: () => void (state.closed = true),
    });
    return { result, log, state, messages: () => log.filter((l) => l.startsWith("event: change")).map((l) => JSON.parse(l.split("data: ")[1]!.trim()).topics as string[]) };
  };
  return { timers, hub, open };
}

describe("PushHub gộp tín hiệu (AC-14)", () => {
  it("ba tín hiệu trong 200 ms → mỗi kết nối nhận đúng một message, chủ đề không trùng, thứ tự cố định", () => {
    const { timers, hub, open } = setup();
    const a = open(subject(1, FULL));
    hub.signal(["translator.issues"]);
    timers.advance(50);
    hub.signal(["translator.queue", "translator.issues"]);
    timers.advance(50);
    hub.signal(["translator.status"]);
    timers.advance(BATCH_MS);
    expect(a.log.filter((l) => l.startsWith("event: change"))).toEqual(['event: change\ndata: {"topics":["translator.issues","translator.queue","translator.status"]}\n\n']);
  });

  it("ghi nhận tín hiệu không ghi gì ra socket trước khi hẹn giờ chạy (kể cả trong UnitOfWork)", () => {
    const { timers, hub, open } = setup();
    const a = open(subject(1, FULL));
    const before = a.log.length;
    hub.signal(["translator.issues"]);
    expect(a.log.length).toBe(before);
    timers.advance(BATCH_MS - 1);
    expect(a.log.length).toBe(before);
    timers.advance(1);
    expect(a.log.length).toBe(before + 1);
  });

  it("không có kết nối nào đủ điều kiện → không message; chủ đề lạ bị bỏ qua", () => {
    const { timers, hub, open } = setup();
    const n = open(subject(3, granted()));
    hub.signal(["translator.issues", "lạ.lạ"]);
    timers.advance(BATCH_MS);
    expect(n.messages()).toEqual([]);
  });

  it("mở luồng gửi retry và comment", () => {
    const { open } = setup();
    expect(open(subject(1, FULL)).log[0]).toBe("retry: 2000\n\n: open\n\n");
  });
});

describe("PushHub lọc người nhận (AC-15)", () => {
  it("admin nhận đủ, member có translator chỉ nhận translator.issues, member không tool không nhận gì", () => {
    const { timers, hub, open } = setup();
    const admin = open(subject(1, FULL));
    const m = open(subject(2, granted({ tool: "translator", projects: ["P1"] })));
    const n = open(subject(3, granted()));
    hub.signal(["translator.issues", "translator.unread", "translator.queue", "translator.status", "admin.members"]);
    timers.advance(BATCH_MS);
    expect(admin.messages()).toEqual([["translator.issues", "translator.unread", "translator.queue", "translator.status", "admin.members"]]);
    expect(m.messages()).toEqual([["translator.issues"]]);
    expect(n.messages()).toEqual([]);
  });

  it("tín hiệu nhắm người dùng chỉ tới kết nối của người đó (vẫn lọc theo người nhận)", () => {
    const { timers, hub, open } = setup();
    const a1 = open(subject(1, FULL));
    const m = open(subject(2, granted({ tool: "translator", projects: null })));
    hub.signal(["translator.issues", "translator.queue"], { userId: 2 });
    timers.advance(BATCH_MS);
    expect(m.messages()).toEqual([["translator.issues"]]);
    expect(a1.messages()).toEqual([]);
  });

  it("app.session chỉ tới người được nhắm", () => {
    const { timers, hub, open } = setup();
    const a = open(subject(1, FULL));
    const b = open(subject(2, FULL));
    hub.signal(["app.session"]);
    timers.advance(BATCH_MS);
    expect(a.messages()).toEqual([]);
    hub.signal(["app.session"], { userId: 2 });
    timers.advance(BATCH_MS);
    expect(a.messages()).toEqual([]);
    expect(b.messages()).toEqual([["app.session"]]);
  });

  it("topicsOf trả chủ đề của tool theo thứ tự đăng ký", () => {
    const { hub } = setup();
    expect(hub.topicsOf("translator")).toEqual(["translator.issues", "translator.unread", "translator.queue", "translator.status"]);
    expect(hub.topicsOf("admin")).toEqual(["admin.members"]);
  });

  it("kiểm lại: phiên không còn → đóng luồng; vai trò/tool/project đổi → app.session cho kết nối đó; không đổi → im", () => {
    const current = new Map<string, PushSubject | null>();
    const { timers, hub, open } = setup((s) => (current.has(s.sessionTokenHash) ? current.get(s.sessionTokenHash)! : s));
    const revoked = open(subject(1, FULL, "rev"));
    const changed = open(subject(2, granted({ tool: "translator", projects: ["P1"] }), "chg"));
    const same = open(subject(3, granted({ tool: "translator", projects: ["P1", "P2"] }), "same"));
    current.set("rev", null);
    current.set("chg", subject(2, granted({ tool: "translator", projects: ["P2"] }), "chg"));
    current.set("same", subject(3, granted({ tool: "translator", projects: ["P2", "P1"] }), "same"));
    hub.revalidate();
    timers.advance(BATCH_MS);
    expect(revoked.state.closed).toBe(true);
    expect(hub.list().map((c) => c.userId)).toEqual([2, 3]);
    expect(changed.messages()).toEqual([["app.session"]]);
    expect(same.messages()).toEqual([]);
    current.set("same", subject(3, FULL, "same"));
    hub.revalidate();
    timers.advance(BATCH_MS);
    expect(same.messages()).toEqual([["app.session"]]);
  });

  it("nhịp giữ kết nối cũng kiểm lại (phiên hết hạn theo giờ)", () => {
    let alive = true;
    const { timers, hub, open } = setup((s) => (alive ? s : null));
    const a = open(subject(1, FULL));
    timers.advance(KEEP_ALIVE_MS);
    expect(a.state.closed).toBe(false);
    alive = false;
    timers.advance(KEEP_ALIVE_MS);
    expect(a.state.closed).toBe(true);
    expect(hub.connectionCount()).toBe(0);
  });
});

describe("103 AC-8 người nhận của translator.unread (toolTarget)", () => {
  function four() {
    const ctx = setup();
    const a1 = ctx.open(subject(1, FULL));
    const a2 = ctx.open(subject(2, FULL));
    const m = ctx.open(subject(3, granted({ tool: "translator", projects: ["P2"] })));
    const n = ctx.open(subject(4, granted({ tool: "worklog-assistant", projects: null })));
    return { ...ctx, a1, a2, m, n };
  }

  it("không đích → chỉ admin", () => {
    const { timers, hub, a1, a2, m, n } = four();
    hub.signal(["translator.unread"]);
    timers.advance(BATCH_MS);
    expect([a1.messages(), a2.messages(), m.messages(), n.messages()]).toEqual([[["translator.unread"]], [["translator.unread"]], [], []]);
  });

  it("có đích member có translator → chỉ member đó; có đích người không có translator → không ai", () => {
    const { timers, hub, a1, a2, m, n } = four();
    hub.signal(["translator.unread"], { userId: 3 });
    timers.advance(BATCH_MS);
    expect([a1.messages(), a2.messages(), m.messages(), n.messages()]).toEqual([[], [], [["translator.unread"]], []]);
    hub.signal(["translator.unread"], { userId: 4 });
    timers.advance(BATCH_MS);
    expect([a1.messages(), a2.messages(), m.messages(), n.messages()]).toEqual([[], [], [["translator.unread"]], []]);
  });

  it("có đích admin → chỉ admin đó", () => {
    const { timers, hub, a1, a2, m } = four();
    hub.signal(["translator.unread"], { userId: 2 });
    timers.advance(BATCH_MS);
    expect([a1.messages(), a2.messages(), m.messages()]).toEqual([[], [["translator.unread"]], []]);
  });

  it("chủ đề khác giữ người nhận như 052: có đích member vẫn không nhận queue/status", () => {
    const { timers, hub, m } = four();
    hub.signal(["translator.issues", "translator.unread", "translator.queue", "translator.status"], { userId: 3 });
    timers.advance(BATCH_MS);
    expect(m.messages()).toEqual([["translator.issues", "translator.unread"]]);
  });
});

describe("PushHub giới hạn và vòng đời (AC-17)", () => {
  it("kết nối thứ 11 của một người bị từ chối, 10 cũ không ảnh hưởng", () => {
    const { hub, open } = setup();
    const first = Array.from({ length: MAX_CONNECTIONS_PER_USER }, () => open(subject(1, FULL)));
    expect(first.every((c) => c.result.ok)).toBe(true);
    expect(hub.canOpen(1)).toBe(false);
    expect(open(subject(1, FULL)).result).toEqual({ ok: false, reason: "limit" });
    expect(hub.connectionCount()).toBe(MAX_CONNECTIONS_PER_USER);
    expect(first.some((c) => c.state.closed)).toBe(false);
    expect(hub.canOpen(2)).toBe(true);
  });

  it("tổng 100 thì kết nối thứ 101 cũng bị từ chối", () => {
    const { hub, open } = setup();
    for (let i = 0; i < MAX_CONNECTIONS_TOTAL; i++) expect(open(subject(1000 + Math.floor(i / 5), FULL)).result.ok).toBe(true);
    expect(open(subject(5000, FULL)).result).toEqual({ ok: false, reason: "limit" });
    expect(hub.connectionCount()).toBe(MAX_CONNECTIONS_TOTAL);
  });

  it("mỗi 25 giây mỗi luồng nhận comment giữ kết nối", () => {
    const { timers, open } = setup();
    const a = open(subject(1, FULL));
    timers.advance(KEEP_ALIVE_MS * 2);
    expect(a.log.filter((l) => l === ": ping\n\n")).toHaveLength(2);
  });

  it("ghi lỗi → kết nối bị bỏ khỏi trạm", () => {
    const { timers, hub, open } = setup();
    const a = open(subject(1, FULL));
    const b = open(subject(2, FULL));
    a.state.fail = true;
    hub.signal(["translator.issues"]);
    timers.advance(BATCH_MS);
    expect(hub.list().map((c) => c.userId)).toEqual([2]);
    expect(a.state.closed).toBe(true);
    expect(b.messages()).toEqual([["translator.issues"]]);
  });

  it("handle.close bỏ kết nối; closeAll đóng hết và dừng nhịp giữ kết nối", () => {
    const { timers, hub, open } = setup();
    const a = open(subject(1, FULL));
    const b = open(subject(2, FULL));
    if (a.result.ok) a.result.close();
    expect(hub.connectionCount()).toBe(1);
    expect(a.state.closed).toBe(false);
    hub.closeAll();
    expect(b.state.closed).toBe(true);
    expect(hub.connectionCount()).toBe(0);
    expect(timers.pending).toBe(0);
  });

  it("chủ đề đăng ký trùng bị từ chối", () => {
    const { hub } = setup();
    expect(() => hub.registerTopics([RULES[0]!])).toThrow(/đã đăng ký/);
  });
});

describe("PushHub: kết nối mở giữa lúc chờ gộp", () => {
  it("không nhận tín hiệu ghi nhận trước lúc mở, vẫn nhận tín hiệu sau lúc mở", () => {
    const { timers, hub, open } = setup();
    const before = open(subject(1, FULL));
    hub.signal(["translator.issues", "translator.queue"]);
    const late = open(subject(1, FULL));
    hub.signal(["translator.queue"]);
    timers.advance(BATCH_MS);
    expect(before.messages()).toEqual([["translator.issues", "translator.queue"]]);
    expect(late.messages()).toEqual([["translator.queue"]]);
  });
});
