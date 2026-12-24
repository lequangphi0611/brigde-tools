import { describe, expect, it } from "vitest";
import { vnDateWindow } from "../../contexts/catchup/domain/vn-date-window.ts";
import type { SlackGateway } from "../../shared/ports/slack-gateway.port.ts";
import { FakeSlackGateway, type FakeSlackChannelData, type FakeSlackWorkspace } from "../../test-harness/fake-slack-gateway.ts";
import { runSlackCheckSafely, type RunSlackCheckOptions } from "./run-slack-check.ts";
import type { TtyInput } from "./slack-check-input.ts";

// Chuỗi đánh dấu: không được xuất hiện ở stdout/stderr (AC-13).
const TOKEN = "xoxp-MARKERTOKEN-123456789";
const DOMAIN = "markerdomain";
const MARKERS = [TOKEN, DOMAIN, "TMARKERTEAM", "UMARKERME", "EMARKERORG", "marker-channel", "marker text", "UMARKERPEER", "CMARKERAAA1", "GMARKERBBB2", "CMARKERCCC3"];

const w = vnDateWindow("2026-11-03", "2026-11-09", 30);
if (!w.ok) throw new Error("window");
const START = w.window.rangeStart;
const DAY = 86_400;
const ts = (s: number): string => `${s}.000100`;

function channel(id: string, extra: Partial<FakeSlackChannelData> = {}): FakeSlackChannelData {
  return {
    id,
    name: "marker-channel",
    isPrivate: false,
    isOrgShared: false,
    isExtShared: false,
    roots: [
      { ts: ts(START + 100), text: "marker text", userId: "UMARKERPEER" },
      { ts: ts(START + DAY), text: "marker text", replies: [{ ts: ts(START + DAY + 10), text: "marker text" }, { ts: ts(START + DAY + 20), text: "marker text" }] },
      { ts: ts(START - 5 * DAY + 1), text: "marker text", replies: [{ ts: ts(START - 4 * DAY) }, { ts: ts(START + 2 * DAY) }] },
      { ts: ts(START - 2 * DAY), text: "marker text" },
      { ts: ts(START - 40 * DAY), text: "marker text" },
    ],
    ...extra,
  };
}

function workspace(extra: Partial<FakeSlackWorkspace> = {}): FakeSlackWorkspace {
  return {
    token: TOKEN,
    auth: { url: `https://${DOMAIN}.slack.com/`, teamId: "TMARKERTEAM", userId: "UMARKERME", enterpriseId: "EMARKERORG", isEnterpriseInstall: false },
    scopes: ["channels:read", "groups:read", "channels:history", "groups:history", "users:read"],
    channels: [channel("CMARKERAAA1"), channel("GMARKERBBB2", { isPrivate: true, isOrgShared: true }), channel("CMARKERCCC3")],
    ...extra,
  };
}

function tty(answers: string[], isTTY = true): TtyInput & { touched: boolean } {
  let cb: ((c: string) => void) | undefined;
  const state = {
    touched: false,
    isTTY,
    setRawMode: () => {},
    setEncoding: () => {},
    resume: () => {
      state.touched = true;
      const next = answers.shift();
      queueMicrotask(() => cb?.(next ?? "\u0003"));
    },
    pause: () => {},
    on: (_e: "data", f: (c: string | Buffer) => void) => void (cb = f as (c: string) => void),
    removeListener: () => void (cb = undefined),
  };
  return state;
}

interface Run {
  code: number;
  out: string;
  err: string;
  fake: FakeSlackGateway;
  stdin: ReturnType<typeof tty>;
}

async function run(argv: string[], opts: { ws?: FakeSlackWorkspace; answers?: string[]; isTTY?: boolean; env?: Record<string, string>; gateway?: SlackGateway; prepare?: (f: FakeSlackGateway) => void; clockStep?: number; signal?: AbortSignal; clock?: { t: number } } = {}): Promise<Run> {
  const fake = new FakeSlackGateway(opts.ws ?? workspace());
  opts.prepare?.(fake);
  const stdin = tty(opts.answers ?? [`${DOMAIN}\r`, `${TOKEN}\r`], opts.isTTY ?? true);
  let out = "";
  let err = "";
  const clock = opts.clock ?? { t: 0 };
  const o: RunSlackCheckOptions = {
    argv,
    env: opts.env ?? {},
    stdin,
    stdout: { write: (c) => void (out += c) },
    stderr: { write: (c) => void (err += c) },
    createGateway: () => opts.gateway ?? fake,
    wait: async (ms) => void (clock.t += ms),
    now: () => (clock.t += opts.clockStep ?? 1),
    signal: opts.signal ?? new AbortController().signal,
  };
  const code = await runSlackCheckSafely(o);
  return { code, out, err, fake, stdin };
}

const MEASURE = ["--from", "2026-11-03", "--to", "2026-11-09", "--channel", "CMARKERAAA1", "--channel", "GMARKERBBB2"];
const lines = (out: string): string[] => out.split("\n").filter((l) => l.startsWith("slack-check"));

function expectNoMarkers(r: Run): void {
  for (const m of MARKERS) {
    expect(r.out.includes(m) || r.err.includes(m), `lộ ${m}`).toBe(false);
  }
}

describe("slack-check --reach (170 AC-6)", () => {
  it("Slack trả lời là OK, không đọc stdin, in tên biến proxy", async () => {
    const r = await run(["--reach"], { isTTY: false, env: { HTTPS_PROXY: "http://secret-proxy:8080", NODE_EXTRA_CA_CERTS: "C:\\certs\\x.pem" } });
    expect(r.code).toBe(0);
    expect(lines(r.out)).toEqual([expect.stringMatching(/^slack-check REACH OK ms=\d+ proxyEnv=HTTPS_PROXY tlsEnv=NODE_EXTRA_CA_CERTS$/)]);
    expect(r.out).not.toContain("secret-proxy");
    expect(r.stdin.touched).toBe(false);
    expect(r.fake.calls).toEqual([{ method: "auth.test", withToken: false }]);
  });

  it("lỗi mạng: REACH FAIL kèm lý do, exit 1", async () => {
    const r = await run(["--reach"], { isTTY: false, prepare: (f) => (f.unreachable = "tls") });
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/^slack-check REACH FAIL unreachable reason=tls ms=\d+ proxyEnv=none tlsEnv=none\n$/);
  });
});

describe("slack-check nhập liệu (170 AC-4, AC-5, AC-7)", () => {
  it("không có TTY: token_needs_tty, không gọi Slack", async () => {
    const r = await run(MEASURE, { isTTY: false });
    expect([r.code, lines(r.out)]).toEqual([2, ["slack-check FAIL token_needs_tty"]]);
    expect(r.fake.calls).toEqual([]);
  });

  it("domain sai dạng, bot token, token có ký tự lạ: dừng trước khi gọi Slack", async () => {
    expect(lines((await run(MEASURE, { answers: ["https://x\r"] })).out)).toEqual(["slack-check FAIL domain_invalid"]);
    const bot = await run(MEASURE, { answers: [`${DOMAIN}\r`, "xoxb-MARKERTOKEN-1234\r"] });
    expect([bot.code, lines(bot.out), bot.fake.calls]).toEqual([2, ["slack-check FAIL token_not_user"], []]);
    expect(lines((await run(MEASURE, { answers: [`${DOMAIN}\r`, "xoxp-MARKER TOKEN 1234\r"] })).out)).toEqual(["slack-check FAIL token_invalid"]);
  });

  it("Ctrl+C lúc gõ: ABORTED, exit 130", async () => {
    const r = await run(MEASURE, { answers: [`${DOMAIN}\r`, "xo\u0003"] });
    expect([r.code, lines(r.out)]).toEqual([130, ["slack-check ABORTED"]]);
  });

  it("sai cách dùng: in cách dùng ra stderr, exit 2", async () => {
    const r = await run(["--token", TOKEN]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("Cách dùng");
  });
});

describe("slack-check kiểm bảo mật (170 AC-3, AC-5, AC-8)", () => {
  it("scope thừa: STOP, in tên scope đã lọc, chỉ gọi auth.test", async () => {
    const r = await run(MEASURE, { ws: workspace({ scopes: ["channels:read", "groups:read", "channels:history", "groups:history", "users:read", "identify", "chat:write", "\u001b[2Jx"] }) });
    expect([r.code, lines(r.out)]).toEqual([3, ["slack-check STOP scope_extra scopes=chat:write,other"]]);
    expect(r.fake.calls.map((c) => c.method)).toEqual(["auth.test"]);
  });

  it("scope nền identify do Slack tự thêm: SCOPES status=ok, đo tiếp (user đồng ý 2026-12-24)", async () => {
    const r = await run(MEASURE, { ws: workspace({ scopes: ["channels:read", "groups:read", "channels:history", "groups:history", "users:read", "identify"] }) });
    expect(r.code).toBe(0);
    expect(lines(r.out)[0]).toBe("slack-check SCOPES status=ok");
  });

  it("không đọc được scope: STOP", async () => {
    const r = await run(MEASURE, { ws: workspace({ scopes: null }) });
    expect([r.code, lines(r.out)]).toEqual([3, ["slack-check STOP scope_unreadable"]]);
  });

  it("thiếu scope: báo và đo tiếp", async () => {
    const r = await run(MEASURE, { ws: workspace({ scopes: ["channels:read", "channels:history", "users:read"] }) });
    expect(lines(r.out)[0]).toBe("slack-check SCOPES status=missing scopes=groups:read,groups:history");
    expect(r.code).toBe(0);
  });

  it("workspace lệch: STOP với dạng host, không đọc channel", async () => {
    const r = await run(MEASURE, { ws: workspace({ auth: { url: `https://${DOMAIN}2.slack.com/`, teamId: "TMARKERTEAM", userId: "UMARKERME", enterpriseId: null, isEnterpriseInstall: false } }) });
    expect([r.code, lines(r.out)]).toEqual([3, ["slack-check SCOPES status=ok", "slack-check STOP workspace_mismatch hostKind=slack"]]);
    expect(r.fake.calls.map((c) => c.method)).toEqual(["auth.test"]);
    const none = await run(MEASURE, { ws: workspace({ auth: { url: null, teamId: null, userId: null, enterpriseId: null, isEnterpriseInstall: false } }) });
    expect(lines(none.out)[1]).toBe("slack-check STOP workspace_unreadable");
  });

  it("workspace enterprise: gõ đủ host enterprise thì khớp và đo tiếp (bổ sung 2026-12-24)", async () => {
    const ws = workspace({ auth: { url: `https://${DOMAIN}.enterprise.slack.com/`, teamId: "TMARKERTEAM", userId: "UMARKERME", enterpriseId: "EMARKERORG", isEnterpriseInstall: false } });
    const ok = await run(MEASURE, { ws, answers: [`${DOMAIN}.enterprise.slack.com\r`, `${TOKEN}\r`] });
    expect(ok.code).toBe(0);
    expect(lines(ok.out)[1]).toBe("slack-check WORKSPACE status=match enterprise=yes enterpriseInstall=no");
    expectNoMarkers(ok);
    const short = await run(MEASURE, { ws });
    expect(lines(short.out)[1]).toBe("slack-check STOP workspace_mismatch hostKind=enterprise");
  });

  it("token cài cho cả tổ chức: STOP trước khi so workspace, không đọc channel (như 174 AC-3)", async () => {
    const ws = workspace();
    const r = await run(MEASURE, { ws: { ...ws, auth: { ...ws.auth, isEnterpriseInstall: true } } });
    expect([r.code, lines(r.out)]).toEqual([3, ["slack-check SCOPES status=ok", "slack-check STOP org_wide_token"]]);
    expect(r.fake.calls.map((c) => c.method)).toEqual(["auth.test"]);
  });

  it("đếm riêng channel mà Slack không nói rõ có chung với tổ chức khác không (176 AC-3)", async () => {
    const r = await run(MEASURE, { ws: workspace({ channels: [channel("CMARKERAAA1", { isExtShared: true }), channel("GMARKERBBB2", { isExtShared: null })] }) });
    expect(lines(r.out)[2]).toContain(" extShared=1 extUnknown=1 ");
  });

  it("--show-host: lệch workspace thì in host Slack trả về cho người chạy xem; không cờ hay khớp thì không in (2026-12-24)", async () => {
    const ws = workspace({ auth: { url: `https://${DOMAIN}-ws.slack.com/`, teamId: "TMARKERTEAM", userId: "UMARKERME", enterpriseId: null, isEnterpriseInstall: false } });
    const shown = await run([...MEASURE, "--show-host"], { ws });
    expect([shown.code, lines(shown.out).slice(1)]).toEqual([
      3,
      [`slack-check HOST host=${DOMAIN}-ws.slack.com (chi de ban xem; dong nay co domain, khong dan vao chat)`, "slack-check STOP workspace_mismatch hostKind=slack"],
    ]);
    const hidden = await run(MEASURE, { ws });
    expect(hidden.out).not.toContain(DOMAIN);
    const match = await run([...MEASURE, "--show-host"]);
    expect(match.code).toBe(0);
    expect(match.out).not.toContain("HOST");
  });

  it("channel không có trong danh sách của token: STOP, không đọc tin", async () => {
    const r = await run(["--from", "2026-11-03", "--to", "2026-11-09", "--channel", "CMARKERAAA1", "--channel", "CNOTMINE001"]);
    expect([r.code, lines(r.out).at(-1)]).toEqual([3, "slack-check STOP channel_not_member index=2"]);
    expect(r.fake.calls.filter((c) => c.method.startsWith("conversations."))).toEqual([]);
  });

  it("token sai: FAIL auth kèm mã của Slack", async () => {
    const r = await run(MEASURE, { answers: [`${DOMAIN}\r`, "xoxp-MARKERTOKEN-999999999\r"] });
    expect([r.code, lines(r.out)]).toEqual([1, ["slack-check FAIL auth slack_error code=invalid_auth"]]);
  });
});

describe("slack-check đo (170 AC-10, AC-11, AC-11b)", () => {
  it("đo trọn: số đếm mỗi channel, chỉ đọc channel đã chọn", async () => {
    const r = await run(MEASURE, { ws: { ...workspace(), maxPerCall: 3 } });
    expect(r.code).toBe(0);
    const ls = lines(r.out);
    expect(ls[0]).toBe("slack-check SCOPES status=ok");
    expect(ls[1]).toBe("slack-check WORKSPACE status=match enterprise=yes enterpriseInstall=no");
    expect(ls[2]).toBe("slack-check CHANNELS selected=2 private=1 orgShared=1 extShared=0 extUnknown=0 available=3 listCalls=2");
    expect(ls[3]).toMatch(
      /^slack-check CHANNEL ch1 status=ok messages=2 threads=1 replies=3 oldThreads=1 lookbackNeededDays=5 latestReplyMissing=0 threadsSkipped=0 historyCalls=2 repliesCalls=2 maxPerCall=3 limitRequested=1000 lookbackDays=30 ms=\d+$/,
    );
    expect(ls[4]).toMatch(/^slack-check CHANNEL ch2 status=ok messages=2 /);
    expect(ls[5]).toBe("slack-check RATE rateLimited=0 maxRetryAfterSec=0 waitedMs=0");
    expect(ls[6]).toMatch(/^slack-check OK channels=2 calls=\d+ ms=\d+$/);
    const read = r.fake.calls.filter((c) => c.method.startsWith("conversations."));
    expect(new Set(read.map((c) => c.channelId))).toEqual(new Set(["CMARKERAAA1", "GMARKERBBB2"]));
    expectNoMarkers(r);
  });

  it("--max-threads giới hạn số thread đọc trả lời", async () => {
    const r = await run([...MEASURE, "--max-threads", "1"]);
    expect(lines(r.out)[3]).toContain("threadsSkipped=1");
    expect(lines(r.out)[3]).toContain("repliesCalls=1");
  });

  it("bị giới hạn tần suất: chờ rồi gọi lại, dòng RATE", async () => {
    const r = await run(MEASURE, { prepare: (f) => f.failNext({ kind: "rate_limited", retryAfterSec: 4 }) });
    expect(r.code).toBe(0);
    expect(lines(r.out)).toContain("slack-check RATE rateLimited=1 maxRetryAfterSec=4 waitedMs=4001");
  });

  it("quá số lần gọi lại ở một channel: channel đó rate_limited, đo tiếp, PARTIAL", async () => {
    const limited = { kind: "rate_limited" as const, retryAfterSec: 1 };
    const fake = new FakeSlackGateway(workspace());
    const gw: SlackGateway = {
      probe: (o) => fake.probe(o),
      authTest: (t, o) => fake.authTest(t, o),
      listMyChannels: (t, c, o) => fake.listMyChannels(t, c, o),
      history: async (t, q, o) => (q.channelId === "CMARKERAAA1" ? { ok: false, failure: limited } : fake.history(t, q, o)),
      replies: (t, q, o) => fake.replies(t, q, o),
      userInfo: (t, u, o) => fake.userInfo(t, u, o),
    };
    const r = await run(MEASURE, { gateway: gw });
    expect(r.code).toBe(1);
    const ls = lines(r.out);
    expect(ls[3]).toMatch(/^slack-check CHANNEL ch1 status=rate_limited rate_limited retryAfterSec=1 historyCalls=4 repliesCalls=0 ms=\d+$/);
    expect(ls[4]).toMatch(/^slack-check CHANNEL ch2 status=ok /);
    expect(ls[5]).toBe("slack-check RATE rateLimited=4 maxRetryAfterSec=1 waitedMs=3003");
    expect(ls[6]).toMatch(/^slack-check PARTIAL channels=2 failed=1 notRead=0 calls=\d+ ms=\d+$/);
  });

  it("hết thời gian tổng giữa request: channel dở deadline, channel sau not_read, PARTIAL", async () => {
    const clock = { t: 0 };
    const fake = new FakeSlackGateway(workspace());
    const gw: SlackGateway = {
      probe: (o) => fake.probe(o),
      authTest: (t, o) => fake.authTest(t, o),
      listMyChannels: (t, c, o) => fake.listMyChannels(t, c, o),
      history: async () => {
        clock.t += 61_000;
        return { ok: false, failure: { kind: "unreachable", reason: "timeout" } };
      },
      replies: (t, q, o) => fake.replies(t, q, o),
      userInfo: (t, u, o) => fake.userInfo(t, u, o),
    };
    const r = await run([...MEASURE, "--max-minutes", "1"], { gateway: gw, clock });
    expect(r.code).toBe(1);
    const ls = lines(r.out);
    expect(ls[3]).toMatch(/^slack-check CHANNEL ch1 status=deadline historyCalls=1 repliesCalls=0 ms=\d+$/);
    expect(ls[4]).toBe("slack-check CHANNEL ch2 status=not_read");
    expect(ls[6]).toMatch(/^slack-check PARTIAL channels=2 failed=1 notRead=1 calls=\d+ ms=\d+$/);
    expectNoMarkers(r);
  });

  it("Ctrl+C khi --reach: ABORTED, exit 130", async () => {
    const controller = new AbortController();
    const gw = { probe: async () => (controller.abort(), { ok: false, failure: { kind: "unreachable", reason: "timeout" } }) } as unknown as SlackGateway;
    const r = await run(["--reach"], { gateway: gw, signal: controller.signal, isTTY: false });
    expect([r.code, lines(r.out)]).toEqual([130, ["slack-check ABORTED"]]);
  });

  it("Ctrl+C giữa chừng: ABORTED, exit 130, không gửi thêm request", async () => {
    const controller = new AbortController();
    const fake = new FakeSlackGateway(workspace());
    let after = 0;
    const gw: SlackGateway = {
      probe: (o) => fake.probe(o),
      authTest: (t, o) => fake.authTest(t, o),
      listMyChannels: (t, c, o) => fake.listMyChannels(t, c, o),
      history: async (t, q, o) => {
        if (controller.signal.aborted) after++;
        controller.abort();
        return fake.history(t, q, o);
      },
      replies: async (t, q, o) => (after++, fake.replies(t, q, o)),
      userInfo: (t, u, o) => fake.userInfo(t, u, o),
    };
    const r = await run(MEASURE, { gateway: gw, signal: controller.signal });
    expect([r.code, lines(r.out).at(-1)]).toEqual([130, "slack-check ABORTED"]);
    expect(after).toBe(0);
  });

  it("lỗi ngoài dự kiến: FAIL internal, không lộ gì", async () => {
    const gw = { authTest: () => Promise.reject(new Error(`boom ${TOKEN}`)) } as unknown as SlackGateway;
    const r = await run(MEASURE, { gateway: gw });
    expect([r.code, lines(r.out)]).toEqual([1, ["slack-check FAIL internal"]]);
    expectNoMarkers(r);
  });
});

describe("slack-check không lộ dữ liệu (170 AC-13)", () => {
  it("mọi nhánh: không có chuỗi đánh dấu ở stdout/stderr", async () => {
    const runs = await Promise.all([
      run(MEASURE),
      run(["--reach"], { isTTY: false }),
      run(MEASURE, { ws: workspace({ scopes: [...workspace().scopes!, "chat:write"] }) }),
      run(MEASURE, { ws: workspace({ auth: { url: "https://markerdomain.enterprise.slack.com/", teamId: "TMARKERTEAM", userId: "UMARKERME", enterpriseId: "EMARKERORG", isEnterpriseInstall: true } }) }),
      run(["--from", "2026-11-03", "--to", "2026-11-09", "--channel", "CMARKERAAA1", "--channel", "CNOTMINE001"]),
      run(MEASURE, { prepare: (f) => f.failNext({ kind: "slack_error", code: "missing_scope" }) }),
    ]);
    for (const r of runs) expectNoMarkers(r);
  });
});
