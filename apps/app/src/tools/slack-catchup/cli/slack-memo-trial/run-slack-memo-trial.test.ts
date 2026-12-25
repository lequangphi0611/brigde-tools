import { mkdtempSync, readdirSync, readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { CatchupAiCall, CatchupAiRequest } from "../../contexts/catchup/application/catchup-ai.port.ts";
import { MERGE_SYSTEM_PROMPT } from "../../contexts/catchup/domain/memo-merge.ts";
import { vnDateWindow } from "../../contexts/catchup/domain/vn-date-window.ts";
import { FakeSlackGateway, type FakeSlackWorkspace } from "../../test-harness/fake-slack-gateway.ts";
import { ScriptedCatchupAi, type ScriptedCatchupStep } from "../../test-harness/scripted-catchup-ai.ts";
import type { TtyInput } from "../slack-check/slack-check-input.ts";
import { runSlackMemoTrialSafely } from "./run-slack-memo-trial.ts";
import type { SlackMemoTrialRuntimeFactory, TrialAiCheck, TrialOpenResult } from "./trial-runtime.ts";

// Chuỗi đánh dấu: không được xuất hiện ở stdout/stderr (172 AC-10). Tin gốc (MSG_*) cũng không được vào file chấm.
const TOKEN = "xoxp-MARKERTOKEN-123456789";
const DOMAIN = "markerdomain";
const MSG = "MSG_ORIGINAL_TEXT";
const STDOUT_MARKERS = [TOKEN, DOMAIN, MSG, "marker-channel", "MarkerLan", "UMARKERME", "UMARKERPEER", "CMARKERAAA1", "GMARKERBBB2", "TMARKERTEAM", "POINT_TEXT", "MEMO_TEXT"];

const w = vnDateWindow("2026-11-03", "2026-11-09", 30);
if (!w.ok) throw new Error("window");
const START = w.window.rangeStart;
const ts = (s: number): string => `${s}.000100`;
const ARGS = ["--from", "2026-11-03", "--to", "2026-11-09", "--channel", "CMARKERAAA1", "--channel", "GMARKERBBB2", "--gateway", "a1b2c3d4", "--call-name", "anh Phi"];

function workspace(extra: Partial<FakeSlackWorkspace> = {}): FakeSlackWorkspace {
  const roots = [
    { ts: ts(START + 100), text: `${MSG} <@UMARKERME> duyệt giúp`, userId: "UMARKERPEER" },
    { ts: ts(START + 200), text: `${MSG} gốc`, userId: "UMARKERPEER", replies: [{ ts: ts(START + 300), text: `${MSG} anh Phi ơi`, userId: "UMARKERPEER" }] },
  ];
  return {
    token: TOKEN,
    auth: { url: `https://${DOMAIN}.slack.com/`, teamId: "TMARKERTEAM", userId: "UMARKERME", enterpriseId: null, isEnterpriseInstall: false },
    scopes: ["channels:read", "groups:read", "channels:history", "groups:history", "users:read"],
    users: { UMARKERPEER: "MarkerLan", UMARKERME: "Phi" },
    channels: [
      { id: "CMARKERAAA1", name: "marker-channel", isPrivate: false, isOrgShared: false, isExtShared: false, roots },
      { id: "GMARKERBBB2", name: "marker-channel", isPrivate: true, isOrgShared: false, isExtShared: false, roots },
    ],
    ...extra,
  };
}

function tty(answers: string[]): TtyInput & { touched: boolean } {
  let cb: ((c: string) => void) | undefined;
  const state = {
    touched: false,
    isTTY: true,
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

/** AI giả: bước tóm trả một ý chờ tôi dẫn tin đầu tiên và phán quyết mọi thread; bước gộp dẫn mọi ý trừ ý cuối. */
const smartAi = (request: CatchupAiRequest): CatchupAiCall => {
  const content = JSON.parse(request.content) as { messages?: { code: string }[]; threadsToJudge?: string[]; points?: { code: string }[] };
  if (request.systemPrompt === MERGE_SYSTEM_PROMPT) {
    const codes = (content.points ?? []).map((p) => p.code);
    return { ok: true, output: { items: [{ group: "waiting_on_me", text: "MEMO_TEXT gộp", pointCodes: codes.slice(0, -1) }] }, model: "claude-test" };
  }
  return {
    ok: true,
    output: { points: [{ group: "waiting_on_me", text: "POINT_TEXT duyệt", messageCodes: [content.messages?.[0]?.code ?? "m1"] }], threads: (content.threadsToJudge ?? []).map((t) => ({ threadCode: t, verdict: "nothing" })) },
    model: "claude-test",
  };
};

interface RunOpts {
  argv?: string[];
  aiCheck?: TrialAiCheck;
  open?: TrialOpenResult | "ok";
  steps?: ScriptedCatchupStep[];
  ws?: FakeSlackWorkspace;
  signal?: AbortSignal;
  dataDir?: string;
}

async function run(o: RunOpts = {}) {
  const dataDir = o.dataDir ?? mkdtempSync(path.join(os.tmpdir(), "memo-trial-"));
  const fake = new FakeSlackGateway(o.ws ?? workspace());
  const ai = new ScriptedCatchupAi(o.steps ?? Array.from({ length: 20 }, () => smartAi));
  const closed = { n: 0 };
  const runtime: SlackMemoTrialRuntimeFactory = {
    open: () => (o.open && o.open !== "ok" ? o.open : { ok: true, runtime: { checkAi: () => o.aiCheck ?? { ok: true }, buildAi: () => ai, close: () => void closed.n++ } }),
    createGateway: () => fake,
  };
  let out = "";
  let err = "";
  const stdin = tty([`${DOMAIN}\r`, `${TOKEN}\r`]);
  let t = 0;
  const code = await runSlackMemoTrialSafely({
    argv: o.argv ?? ARGS,
    env: { APP_DATA_DIR: dataDir },
    platform: "linux",
    homedir: "/nonexistent",
    stdin,
    stdout: { write: (c) => void (out += c) },
    stderr: { write: (c) => void (err += c) },
    runtime,
    wait: async () => {},
    now: () => (t += 5),
    clock: () => new Date("2026-12-23T13:00:00Z"),
    signal: o.signal ?? new AbortController().signal,
  });
  return { code, out, err, lines: out.split("\n").filter((l) => l.startsWith("slack-memo-trial")), fake, ai, dataDir, stdin, closed };
}

const expectNoMarkers = (r: { out: string; err: string }): void => {
  for (const m of STDOUT_MARKERS) expect(`${r.out}\n${r.err}`).not.toContain(m);
};

describe("lệnh chấm thử slack-memo-trial (172 AC-9, AC-10, AC-11)", () => {
  it("chạy trọn: kiểm AI, scope, workspace, đọc Slack, tên người, tóm từng channel, gộp, ghi ba file; màn hình chỉ có số đếm", async () => {
    const r = await run();
    expect(r.code).toBe(0);
    expect(r.lines[0]).toBe("slack-memo-trial AI status=ok gateway=match");
    expect(r.lines[1]).toBe("slack-memo-trial SCOPES status=ok");
    expect(r.lines[2]).toBe("slack-memo-trial WORKSPACE status=match");
    expect(r.lines[3]).toBe("slack-memo-trial CHANNELS selected=2 private=1");
    expect(r.lines[4]).toMatch(/^slack-memo-trial READ ch1 status=ok messages=3 threads=1 truncated=0 threadsSkipped=0 oldThreads=0 lookbackNeededDays=0 lookbackDays=30 calls=2 ms=\d+$/);
    expect(r.lines[6]).toBe("slack-memo-trial PEOPLE named=2 missing=0 calls=2 stopped=none");
    expect(r.lines[8]).toMatch(/^slack-memo-trial SUMMARY ch1 status=done stopReason=none points=1 chunks=1 chunksFailed=0 chunksNotRun=0 aiCalls=1 retries=0 threadsUnjudged=0 messagesUnsummarized=0 invalidCodes=0 droppedPoints=0 ms=\d+$/);
    expect(r.lines[10]).toMatch(/^slack-memo-trial MERGE status=done reason=none items=1 points=2 dropped=1 waitingMoved=0 duplicates=0 invalidCodes=0 droppedItems=0 mentions=4 mentionsUncovered=3 aiCalls=1 ms=\d+$/);
    expect(r.lines[11]).toMatch(/^slack-memo-trial AI_STATS calls=3 resent=0 waits=0 waitedMs=0 inputTokens=none outputTokens=none slowestMs=\d+$/);
    expect(r.lines[12]).toBe(`slack-memo-trial FILES count=3 out=${path.join(r.dataDir, "catchup-trial", "20261223T130000Z")}`);
    expect(r.lines[13]).toMatch(/^slack-memo-trial OK channels=2 aiCalls=3 points=2 dropped=1 waitingMoved=0 mentionsUncovered=3 model=claude-test ms=\d+$/);
    expectNoMarkers(r);
    expect(r.closed.n).toBe(1);
    // Chỉ đọc channel đã chọn; users.info cho người đọc và người viết tin.
    expect(r.fake.calls.filter((c) => c.channelId !== undefined).every((c) => c.channelId === "CMARKERAAA1" || c.channelId === "GMARKERBBB2")).toBe(true);
    expect(r.fake.calls.filter((c) => c.method === "users.info")).toHaveLength(2);
    // Nội dung gửi AI có tên người viết nhưng không có token, domain.
    expect(r.ai.requests[0]?.content).toContain("MarkerLan");
    for (const req of r.ai.requests) expect(req.content).not.toMatch(new RegExp(`${TOKEN}|${DOMAIN}`));
  });

  it("ba file chấm: memo gộp, danh sách ý có link tin gốc, phiếu chấm; không có chữ của tin gốc", async () => {
    const r = await run();
    const dir = path.join(r.dataDir, "catchup-trial", "20261223T130000Z");
    expect(readdirSync(dir).sort()).toEqual(["memo.md", "points.md", "scoring.md"]);
    const memo = readFileSync(path.join(dir, "memo.md"), "utf8");
    const points = readFileSync(path.join(dir, "points.md"), "utf8");
    const scoring = readFileSync(path.join(dir, "scoring.md"), "utf8");
    expect(memo).toContain("## Việc đang chờ tôi");
    expect(memo).toContain("- MEMO_TEXT gộp [ch1-p1]");
    expect(memo).toMatch(/## Ý bị rơi khi gộp[^\n]*\n\n- \*\*ch2-p1\*\* \(Việc đang chờ tôi\) POINT_TEXT duyệt/);
    expect(memo).toContain("## Tin nhắc tên bạn");
    expect(memo).toMatch(/- ch1 \[m1\]\(https:\/\/markerdomain\.slack\.com\/archives\/CMARKERAAA1\/p\d+\) [\d-]+ [\d:]+ · MarkerLan \(gắn @\): có ý trong memo/);
    expect(memo).toMatch(/\(gọi tên\): \*\*chưa có ý nào/);
    expect(points).toContain("## ch2 = #marker-channel (riêng tư)");
    expect(points).toMatch(/- \*\*ch1-p1\*\* POINT_TEXT duyệt — tin: \[m1\]\(https:\/\/markerdomain\.slack\.com\/archives\/CMARKERAAA1\/p\d+\)/);
    expect(scoring).toContain("ý bị rơi khi gộp: 1");
    for (const f of [memo, points, scoring]) {
      expect(f).not.toContain(MSG);
      expect(f).not.toContain(TOKEN);
    }
  });

  it("gateway lệch hay chưa xác nhận: STOP trước khi hỏi token hay gọi Slack, exit 3", async () => {
    const r = await run({ aiCheck: { ok: false, reason: "gateway_changed" } });
    expect([r.code, r.lines]).toEqual([3, ["slack-memo-trial STOP gateway_changed"]]);
    expect(r.stdin.touched).toBe(false);
    expect(r.fake.calls).toEqual([]);
    expect(r.closed.n).toBe(1);
  });

  it("credential chưa dùng được: FAIL credential, exit 2; không mở được app.db: FAIL storage, exit 2", async () => {
    const r1 = await run({ aiCheck: { ok: false, reason: "key_not_set" } });
    expect([r1.code, r1.lines]).toEqual([2, ["slack-memo-trial FAIL credential:key_not_set"]]);
    const r2 = await run({ open: { ok: false, reason: "db_missing" } });
    expect([r2.code, r2.lines]).toEqual([2, ["slack-memo-trial FAIL storage:db_missing"]]);
  });

  it("scope thừa: STOP, exit 3, không đọc channel", async () => {
    const r = await run({ ws: workspace({ scopes: ["channels:read", "chat:write"] }) });
    expect(r.code).toBe(3);
    expect(r.lines.at(-1)).toBe("slack-memo-trial STOP scope_extra scopes=chat:write");
    expect(r.fake.calls.map((c) => c.method)).toEqual(["auth.test"]);
  });

  it("scope nền identify do Slack tự thêm: SCOPES status=ok, chạy tiếp (user đồng ý 2026-12-24)", async () => {
    const r = await run({ ws: workspace({ scopes: ["channels:read", "groups:read", "channels:history", "groups:history", "users:read", "identify"] }) });
    expect(r.lines[1]).toBe("slack-memo-trial SCOPES status=ok");
    expect(r.lines.some((l) => l.includes("STOP"))).toBe(false);
  });

  it("--show-host: lệch workspace thì in host cho người chạy xem, rồi STOP; không cờ thì không in (2026-12-24)", async () => {
    const ws = workspace({ auth: { url: `https://${DOMAIN}-ws.slack.com/`, teamId: "TMARKERTEAM", userId: "UMARKERME", enterpriseId: null, isEnterpriseInstall: false } });
    const shown = await run({ ws, argv: [...ARGS, "--show-host"] });
    expect(shown.code).toBe(3);
    expect(shown.lines.slice(-2)).toEqual([
      `slack-memo-trial HOST host=${DOMAIN}-ws.slack.com (chi de ban xem; dong nay co domain, khong dan vao chat)`,
      "slack-memo-trial STOP workspace_mismatch hostKind=slack",
    ]);
    const hidden = await run({ ws });
    expect(hidden.out).not.toContain(DOMAIN);
  });

  it("176 AC-3 channel chung với tổ chức khác, hoặc Slack không nói rõ: STOP, exit 3, không đọc tin, không gọi AI", async () => {
    const [first, second] = workspace().channels;
    for (const [isExtShared, reason] of [[true, "channel_external"], [null, "channel_sharing_unknown"]] as const) {
      const r = await run({ ws: workspace({ channels: [first!, { ...second!, isExtShared }] }) });
      expect([r.code, r.lines.at(-1)]).toEqual([3, `slack-memo-trial STOP ${reason} index=2`]);
      expect(r.fake.calls.filter((c) => c.channelId !== undefined)).toEqual([]);
      expect(r.ai.requests).toEqual([]);
    }
  });

  it("token cài cho cả tổ chức: STOP, exit 3, không đọc channel, không gọi AI (như 174 AC-3)", async () => {
    const ws = workspace();
    const r = await run({ ws: { ...ws, auth: { ...ws.auth, isEnterpriseInstall: true } } });
    expect([r.code, r.lines.at(-1)]).toEqual([3, "slack-memo-trial STOP org_wide_token"]);
    expect(r.fake.calls.map((c) => c.method)).toEqual(["auth.test"]);
    expect(r.ai.requests).toEqual([]);
  });

  it("176 AC-5, AC-6 gateway bảo chờ: gửi lại đúng một lần; số token cộng cả lần chạy", async () => {
    const counted = (q: CatchupAiRequest): CatchupAiCall => ({ ...smartAi(q), usage: { inputTokens: 100, outputTokens: 7 } }) as CatchupAiCall;
    const r = await run({ steps: [() => ({ ok: false, reason: "rate_limited", retryAfterSec: 3 }), counted, counted, counted] });
    expect(r.code).toBe(0);
    expect(r.lines.find((l) => l.includes("AI_STATS"))).toMatch(/ calls=4 resent=1 waits=1 waitedMs=\d+ inputTokens=300 outputTokens=21 /);
    expect(r.lines.at(-1)).toContain("aiCalls=4");
  });

  it("lỗi dừng của AI giữa chừng: channel đang chạy cũng dừng (176), gộp không gọi AI, vẫn ghi file, PARTIAL exit 1", async () => {
    const r = await run({ steps: [{ fail: "gateway_changed" }] });
    expect(r.code).toBe(1);
    expect(r.lines.find((l) => l.includes("SUMMARY ch1"))).toMatch(/status=stopped stopReason=gateway_changed points=0 /);
    expect(r.lines.find((l) => l.includes("SUMMARY ch2"))).toMatch(/status=stopped stopReason=gateway_changed points=0 /);
    expect(r.lines.find((l) => l.includes("MERGE"))).toMatch(/status=stopped reason=gateway_changed .* aiCalls=0 /);
    expect(r.lines.at(-1)).toMatch(/^slack-memo-trial PARTIAL channels=2 aiCalls=2 points=0 .* stopReason=gateway_changed$/);
    expect(r.ai.requests).toHaveLength(2);
    expect(existsSync(path.join(r.dataDir, "catchup-trial", "20261223T130000Z", "memo.md"))).toBe(true);
  });

  it("Ctrl+C khi đang gọi AI: ABORTED, exit 130, không ghi file", async () => {
    const controller = new AbortController();
    const r = await run({ signal: controller.signal, steps: [() => (controller.abort(), { ok: false, reason: "aborted" })] });
    expect([r.code, r.lines.at(-1)]).toEqual([130, "slack-memo-trial ABORTED"]);
    expect(existsSync(path.join(r.dataDir, "catchup-trial"))).toBe(false);
  });

  it("--delete xoá cả thư mục catchup-trial, không đụng file khác của dataDir", async () => {
    const dataDir = mkdtempSync(path.join(os.tmpdir(), "memo-trial-"));
    mkdirSync(path.join(dataDir, "catchup-trial", "x"), { recursive: true });
    writeFileSync(path.join(dataDir, "catchup-trial", "x", "memo.md"), "x");
    writeFileSync(path.join(dataDir, "app.db"), "db");
    const r = await run({ argv: ["--delete"], dataDir });
    expect([r.code, r.lines]).toEqual([0, ["slack-memo-trial DELETED existed=yes"]]);
    expect(existsSync(path.join(dataDir, "catchup-trial"))).toBe(false);
    expect(existsSync(path.join(dataDir, "app.db"))).toBe(true);
    const again = await run({ argv: ["--delete"], dataDir });
    expect(again.lines).toEqual(["slack-memo-trial DELETED existed=no"]);
  });

  it("sai cách dùng: usage ra stderr, exit 2", async () => {
    const r = await run({ argv: ["--from", "2026-11-03"] });
    expect(r.code).toBe(2);
    expect(r.err).toContain("Cách dùng");
  });
});
