import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { AiCallFailure, type AiCallRequest, type AiCallResult, type AiProvider } from "@app/ai-core";
import { AiTranslator, type TranslationRequest, type Translator } from "@app/core-translate";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ControllableClock } from "../../../../shared/testing/controllable-clock.ts";
import type { FetchLike } from "./parity-measure.ts";
import type { Side } from "./parity-report.ts";
import type { ParityCredentialResult, ParityOpenResult, ParityRuntimeFactory, ParityTranslatorsInput } from "./parity-runtime.ts";
import { runTranslateParity, runTranslateParitySafely } from "./run-translate-parity.ts";

const CRED = { token: "sk-test-TOKEN-070", baseUrl: "https://litellm.corp-test.local/gw", model: "corp/Fast-Alias@2", authHeader: "bearer" } as const;
const HOST = "litellm.corp-test.local";

const A = {
  title: "ログイン画面の不具合",
  body: "手順:\n```\nnpm test テスト\n```\n詳細は https://example.test/a を見る",
  url: "https://ghe.corp-test.local/org/repo/issues/1",
};
const B = { title: "検索が遅い", body: "検索結果の表示に時間がかかる", comments: [{ body: "再現しました", author: { login: "ZZAUTHORZZ" } }, { body: "修正予定です" }] };
const CONTENT_NEEDLES = ["ログイン画面", "npm test", "検索が遅い", "再現しました", "修正予定", "[vi]", "ZZAUTHORZZ"];

const root = mkdtempSync(path.join(tmpdir(), "ghit-parity-run-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

let n = 0;
let work: string;
let dataDir: string;
let samplesDir: string;
let configPath: string;

beforeEach(() => {
  work = path.join(root, `w-${++n}`);
  dataDir = path.join(work, "data");
  samplesDir = path.join(work, "samples");
  mkdirSync(samplesDir, { recursive: true });
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(path.join(samplesDir, "a.json"), JSON.stringify(A));
  writeFileSync(path.join(samplesDir, "b.json"), JSON.stringify(B));
  writeFileSync(path.join(samplesDir, "note.txt"), "ghi chú");
  configPath = writeConfig({});
});

function writeConfig(extra: object, name = "cli.json"): string {
  const p = path.join(work, name);
  writeFileSync(p, JSON.stringify({ command: process.execPath, args: ["--model", "sonnet"], timeoutSeconds: 45, maxInputChars: 12_345, ...extra }));
  return p;
}

/** Các đoạn `<segment id="sK">…</segment>` của stdin dịch, theo thứ tự. */
function segmentsOf(content: string): Array<{ id: string; text: string }> {
  return [...content.matchAll(/<segment id="([^"]+)">([\s\S]*?)<\/segment>/g)].map((m) => ({ id: m[1]!, text: m[2]! }));
}
const echo = (req: AiCallRequest): AiCallResult => ({ output: { segments: segmentsOf(req.content).map((s) => ({ id: s.id, translation: `[vi] ${s.text}` })) }, model: "fake-model" });

type Handler = (req: AiCallRequest, i: number) => AiCallResult | AiCallFailure | Promise<AiCallResult>;

interface CallEvent {
  side: Side;
  /** Đoạn đầu của stdin: định danh mẫu. */
  first: string;
}

/** Provider giả có ghi thứ tự và phát hiện gọi chồng; trả lời qua handler. */
class TestProvider implements AiProvider {
  readonly requests: AiCallRequest[] = [];
  constructor(
    readonly id: string,
    private readonly side: Side,
    private readonly handler: Handler,
    private readonly world: World,
  ) {}
  async call(req: AiCallRequest, options: { signal?: AbortSignal } = {}): Promise<AiCallResult> {
    this.world.active++;
    if (this.world.active > 1) this.world.overlap = true;
    this.requests.push(req);
    this.world.events.push({ side: this.side, first: segmentsOf(req.content)[0]?.text ?? "" });
    try {
      await new Promise((r) => setImmediate(r));
      if (options.signal?.aborted) throw new AiCallFailure("aborted");
      const out = await this.handler(req, this.requests.length - 1);
      if (out instanceof AiCallFailure) throw out;
      return out;
    } finally {
      this.world.active--;
    }
  }
}

interface World {
  active: number;
  overlap: boolean;
  events: CallEvent[];
}

interface FakeOptions {
  open?: ParityOpenResult;
  credential?: ParityCredentialResult;
  cli?: Handler;
  api?: Handler;
  /** Translator thay `AiTranslator` (vd. số lần gọi provider theo kịch bản). */
  translator?: (side: Side, provider: AiProvider, input: ParityTranslatorsInput) => Translator;
}

function fakeRuntime(o: FakeOptions = {}) {
  const world: World = { active: 0, overlap: false, events: [] };
  const state = {
    world,
    opened: [] as string[],
    closed: 0,
    built: [] as ParityTranslatorsInput[],
    requests: [] as Array<{ side: Side; request: TranslationRequest }>,
    providers: {} as Record<Side, TestProvider>,
  };
  const factory: ParityRuntimeFactory = {
    open(dir) {
      state.opened.push(dir);
      if (o.open && !o.open.ok) return o.open;
      return {
        ok: true,
        runtime: {
          resolveAppCredential: () => o.credential ?? { ok: true, credential: { ...CRED } },
          close: () => void state.closed++,
        },
      };
    },
    buildTranslators(input) {
      state.built.push(input);
      const make = (side: Side): Translator => {
        const p = new TestProvider(side, side, (side === "claude-cli" ? o.cli : o.api) ?? echo, world);
        state.providers[side] = p;
        const provider = input.measure(side, p);
        const inner = o.translator
          ? o.translator(side, provider, input)
          : new AiTranslator({ provider, maxInputChars: input.config.maxInputChars, ...(side === "anthropic-api" ? { credential: input.credential } : {}) });
        return {
          translate: (request, opts) => {
            state.requests.push({ side, request });
            return inner.translate(request, opts);
          },
        };
      };
      return { translators: { "claude-cli": make("claude-cli"), "anthropic-api": make("anthropic-api") }, apiMaxOutputTokens: input.maxOutputTokens ?? 16_384 };
    },
  };
  return { factory, state };
}

interface RunExtra {
  env?: Record<string, string | undefined>;
  signal?: AbortSignal;
  clock?: ControllableClock;
  elapsed?: () => number;
  fetch?: FetchLike;
}

async function run(argv: string[], fake = fakeRuntime(), extra: RunExtra = {}) {
  let out = "";
  let err = "";
  const clock = extra.clock ?? new ControllableClock();
  if (!extra.clock) clock.set("2026-12-11T03:04:05Z");
  const code = await runTranslateParity({
    argv,
    env: extra.env ?? { APP_DATA_DIR: dataDir },
    cwd: work,
    platform: process.platform,
    homedir: work,
    stdout: { write: (c) => void (out += c) },
    stderr: { write: (c) => void (err += c) },
    runtime: fake.factory,
    clock,
    ...(extra.signal ? { signal: extra.signal } : {}),
    ...(extra.elapsed ? { elapsed: extra.elapsed } : {}),
    ...(extra.fetch ? { fetch: extra.fetch } : {}),
  });
  const lines = out.split("\n").filter((l) => l !== "");
  return { code, out, err, lines, last: lines[lines.length - 1] ?? "", fake };
}

const defaultReportDir = () => path.join(dataDir, "parity", "20261211T030405Z");
const readReport = (dir = defaultReportDir()) => JSON.parse(readFileSync(path.join(dir, "report.json"), "utf8")) as Record<string, any>;
const sampleOf = (report: Record<string, any>, file: string) => (report["samples"] as Array<Record<string, any>>).find((s) => s["file"] === file)!;
const allOutputs = (r: { out: string; err: string }, dir = defaultReportDir()): string[] => {
  const files = existsSync(dir) ? readdirSync(dir).map((f) => readFileSync(path.join(dir, f), "utf8")) : [];
  return [r.out, r.err, ...files];
};

describe("AC-6 lỗi đầu lệnh: không gọi engine nào, không tạo thư mục báo cáo", () => {
  async function expectEarlyFail(argv: string[], code: string, exit: number, fake = fakeRuntime(), extra: RunExtra = {}) {
    const r = await run(argv, fake, extra);
    expect(r.last.startsWith(`translate-parity FAIL ${code}`)).toBe(true);
    expect(r.code).toBe(exit);
    expect(fake.state.built).toHaveLength(0);
    expect(fake.state.world.events).toHaveLength(0);
    expect(existsSync(path.join(dataDir, "parity"))).toBe(false);
    return r;
  }

  it.each([
    [[]],
    [["--wat", "samples"]],
    [["samples", "--key", "sk-x"]],
    [["samples", "--token", "sk-x"]],
    [["samples", "--base-url", "https://x.test"]],
    [["samples", "--model", "https://x.test/m"]],
    [["samples", "--model", "a\u0007b"]],
    [["samples", "--max-tokens", "100"]],
  ])("usage: %j (in cách dùng ra stderr, không mở DB)", async (argv) => {
    const fake = fakeRuntime();
    const r = await expectEarlyFail(argv, "usage", 2, fake);
    expect(r.err).toContain("Cách dùng");
    expect(r.err).not.toContain("sk-x");
    expect(fake.state.opened).toHaveLength(0);
  });

  it("--help: in cách dùng ra stdout, exit 0, không làm gì khác", async () => {
    const fake = fakeRuntime();
    const r = await run(["--help"], fake);
    expect(r.code).toBe(0);
    expect(r.out).toContain("translate-parity");
    expect(fake.state.opened).toHaveLength(0);
  });

  it("samples_not_found, no_samples, too_many_samples", async () => {
    await expectEarlyFail(["missing-dir", "--config", configPath], "samples_not_found", 2);
    const onlyNote = path.join(work, "only-note");
    mkdirSync(onlyNote);
    writeFileSync(path.join(onlyNote, "note.txt"), "x");
    await expectEarlyFail([onlyNote, "--config", configPath], "no_samples", 2);
    const many = path.join(work, "many");
    mkdirSync(many);
    for (let i = 0; i < 101; i++) writeFileSync(path.join(many, `${String(i).padStart(3, "0")}.json`), "{}");
    await expectEarlyFail([many, "--config", configPath], "too_many_samples", 2);
  });

  it("translate:not_configured (field=timeoutSeconds), chưa mở DB", async () => {
    const fake = fakeRuntime();
    const bad = writeConfig({ timeoutSeconds: 1 }, "bad.json");
    const r = await expectEarlyFail([samplesDir, "--config", bad], "translate:not_configured", 2, fake);
    expect(r.last).toContain("field=timeoutSeconds");
    expect(fake.state.opened).toHaveLength(0);
  });

  it("data_dir_invalid khi APP_DATA_DIR tương đối", async () => {
    const r = await expectEarlyFail([samplesDir, "--config", configPath], "data_dir_invalid", 2, fakeRuntime(), { env: { APP_DATA_DIR: "rel/dir" } });
    expect(r.last).toContain("data=APP_DATA_DIR");
  });

  it.each([
    ["db_missing", 2],
    ["schema_outdated", 2],
    ["schema_too_new", 2],
    ["db_corrupt", 1],
  ] as const)("storage:%s (exit %i), mở đúng <dataDir>", async (reason, exit) => {
    const fake = fakeRuntime({ open: { ok: false, reason } });
    await expectEarlyFail([samplesDir, "--config", configPath], `storage:${reason}`, exit, fake);
    expect(fake.state.opened).toEqual([dataDir]);
  });

  it("storage:open_failed (exit 1) kèm code=<mã SQLite>", async () => {
    const fake = fakeRuntime({ open: { ok: false, reason: "open_failed", sqliteCode: 14 } });
    const r = await expectEarlyFail([samplesDir, "--config", configPath], "storage:open_failed", 1, fake);
    expect(r.last).toContain("code=14"); // SQLITE_CANTOPEN
  });

  it.each(["key_not_set", "key_needs_reentry", "base_url_not_set", "base_url_needs_reentry"])("credential:%s, DB được đóng", async (reason) => {
    const fake = fakeRuntime({ credential: { ok: false, reason } });
    await expectEarlyFail([samplesDir, "--config", configPath], `credential:${reason}`, 2, fake);
    expect(fake.state.closed).toBe(1);
  });

  it("output_exists khi --out là thư mục có sẵn không rỗng, hoặc là file", async () => {
    const full = path.join(work, "full");
    mkdirSync(full);
    writeFileSync(path.join(full, "old.txt"), "cũ");
    await expectEarlyFail([samplesDir, "--config", configPath, "--out", full], "output_exists", 2);
    expect(readdirSync(full)).toEqual(["old.txt"]);
    const file = path.join(work, "a-file");
    writeFileSync(file, "x");
    await expectEarlyFail([samplesDir, "--config", configPath, "--out", file], "output_exists", 2);
  });
});

describe("AC-7 chạy đủ bộ mẫu, hai phía, tuần tự", () => {
  it("exit 0, dòng trạng thái, thứ tự gọi, request, credential, cấu hình truyền cho runtime", async () => {
    const r = await run([samplesDir, "--config", configPath]);
    expect(r.code).toBe(0);
    expect(r.last).toMatch(/^translate-parity OK samples=2 ignored=1 inputErr=0 cliOk=2 cliFail=0 apiOk=2 apiFail=0 cliMsMed=\d+ cliMsMax=\d+ apiMsMed=\d+ apiMsMax=\d+ fallback=0 data=APP_DATA_DIR$/);

    const { state } = r.fake;
    expect(state.world.events.map((e) => `${e.first.slice(0, 5)}/${e.side}`)).toEqual([
      `${A.title.slice(0, 5)}/claude-cli`,
      `${A.title.slice(0, 5)}/anthropic-api`,
      `${B.title.slice(0, 5)}/claude-cli`,
      `${B.title.slice(0, 5)}/anthropic-api`,
    ]);
    expect(state.world.overlap).toBe(false);

    const bReq = state.requests.find((x) => x.side === "claude-cli" && x.request.segments[0]?.text === B.title)!.request;
    expect(bReq.segments.map((s) => s.id)).toEqual(["title", "body", "comment-1", "comment-2"]);
    expect(bReq.context.glossary).toEqual([]);
    expect("hint" in bReq.context).toBe(false);
    // cùng request cho hai phía
    expect(state.requests.filter((x) => x.request.segments[0]?.text === B.title).map((x) => x.request)).toEqual([bReq, bReq]);

    for (const req of state.providers["anthropic-api"].requests) expect(req.credential).toEqual(CRED);
    for (const req of state.providers["claude-cli"].requests) expect(req.credential).toBeUndefined();

    const built = state.built[0]!;
    expect(state.built).toHaveLength(1);
    expect(built.config.timeoutSeconds).toBe(45);
    expect(built.config.maxInputChars).toBe(12_345);
    expect(built.credential).toEqual(CRED);
    expect("maxOutputTokens" in built).toBe(false);
    expect(state.closed).toBe(1);
  });

  it("--model thay model, token/baseUrl/authHeader như CRED; --max-tokens 8192 truyền cho runtime và vào báo cáo", async () => {
    const r = await run([samplesDir, "--config", configPath, "--model", "corp/Other", "--max-tokens", "8192"]);
    expect(r.code).toBe(0);
    const built = r.fake.state.built[0]!;
    expect(built.credential).toEqual({ ...CRED, model: "corp/Other" });
    expect(built.maxOutputTokens).toBe(8192);
    for (const req of r.fake.state.providers["anthropic-api"].requests) expect(req.credential).toEqual({ ...CRED, model: "corp/Other" });
    const report = readReport();
    expect(report["api"]).toEqual({ requestedModel: "corp/Other", maxOutputTokens: 8192 });
    expect(report["cli"]).toEqual({ configuredModel: "sonnet" });
  });

  it("đường dẫn tương đối tính theo cwd", async () => {
    const r = await run(["samples", "--config", "cli.json", "--out", "out-rel"]);
    expect(r.code).toBe(0);
    expect(existsSync(path.join(work, "out-rel", "report.json"))).toBe(true);
  });
});

describe("AC-8 lỗi một phía không chặn phía kia, mã thật vào báo cáo", () => {
  it("API rate_limited ở a.json, CLI thiếu id ở b.json", async () => {
    const diag = "status=402 type=billing_error mode=output_config";
    const fake = fakeRuntime({
      api: (req) => (segmentsOf(req.content)[0]?.text === A.title ? new AiCallFailure("rate_limited", `quota of ${CRED.token} at ${HOST}`, diag) : echo(req)),
      cli: (req) => {
        const out = echo(req);
        if (segmentsOf(req.content)[0]?.text !== B.title) return out;
        const segs = (out.output as { segments: unknown[] }).segments;
        return { ...out, output: { segments: segs.slice(0, -1) } };
      },
    });
    const r = await run([samplesDir, "--config", configPath], fake);
    expect(r.code).toBe(0);
    expect(r.last).toContain("cliOk=1 cliFail=1 apiOk=1 apiFail=1");
    const report = readReport();
    const aApi = sampleOf(report, "a.json")["anthropic-api"];
    expect(aApi).toMatchObject({ outcome: "fail", code: "translate:process_failed", detail: "rate_limited", diagnostic: diag, model: null });
    expect(aApi["calls"]).toEqual([{ ms: expect.any(Number), result: "rate_limited", requests: 0 }]);
    expect(sampleOf(report, "a.json")["claude-cli"]["outcome"]).toBe("ok");
    const bCli = sampleOf(report, "b.json")["claude-cli"];
    expect(bCli).toMatchObject({ outcome: "fail", code: "translate:bad_output", detail: "missing_segment" });
    expect("diagnostic" in bCli).toBe(false);
    expect(sampleOf(report, "b.json")["anthropic-api"]["outcome"]).toBe("ok");
    expect(report["summary"]["claude-cli"]["errors"]).toEqual({ "translate:bad_output/missing_segment": 1 });
    expect(report["summary"]["anthropic-api"]["errors"]).toEqual({ "translate:process_failed/rate_limited": 1 });
  });
});

/** Translator gọi provider đúng `calls` lần mỗi mẫu (theo thứ tự mẫu), rồi trả bản dịch dội lại. */
function scriptedCalls(perSample: Record<Side, number[]>) {
  const index: Record<Side, number> = { "claude-cli": 0, "anthropic-api": 0 };
  return (side: Side, provider: AiProvider): Translator => ({
    async translate(request) {
      const count = perSample[side][index[side]++] ?? 1;
      let model: string | null = null;
      for (let i = 0; i < count; i++) {
        const res = await provider.call({ systemPrompt: "s", content: `<segment id="s0">${request.segments[0]!.text}</segment>`, outputSchema: {} });
        model = res.model;
      }
      return { segments: request.segments.map((s) => ({ id: s.id, text: `vi ${s.id}` })), model };
    },
  });
}

describe("AC-9 số liệu độ trễ (T3)", () => {
  it("ms theo lần gọi CLI [100, 300, 200], API [50, 70] từ đồng hồ đo tiêm; dòng trạng thái khớp summary theo mẫu", async () => {
    let t = 0;
    const cliMs = [100, 300, 200];
    const apiMs = [50, 70];
    const fake = fakeRuntime({
      cli: (req, i) => ((t += cliMs[i]!), echo(req)),
      api: (req, i) => ((t += apiMs[i]!), echo(req)),
      translator: scriptedCalls({ "claude-cli": [1, 2], "anthropic-api": [1, 1] }),
    });
    const r = await run([samplesDir, "--config", configPath], fake, { elapsed: () => t });
    expect(r.code).toBe(0);
    const s = readReport()["summary"];
    expect(s["claude-cli"]["msPerCall"]).toEqual({ median: 200, max: 300 });
    expect(s["claude-cli"]["msPerSample"]).toEqual({ median: 300, max: 500 });
    expect(s["anthropic-api"]["msPerCall"]).toEqual({ median: 60, max: 70 });
    expect(s["anthropic-api"]["msPerSample"]).toEqual({ median: 60, max: 70 });
    expect(r.last).toContain("cliMsMed=300 cliMsMax=500 apiMsMed=60 apiMsMax=70");
    const report = readReport();
    expect(sampleOf(report, "b.json")["claude-cli"]["calls"]).toEqual([
      { ms: 300, result: "ok" },
      { ms: 200, result: "ok" },
    ]);
    expect(sampleOf(report, "b.json")["claude-cli"]["ms"]).toBe(500);
  });

  it("ms là số nguyên: đồng hồ đo lẻ được làm tròn", async () => {
    let t = 0.4;
    const fake = fakeRuntime({ cli: (req) => ((t += 10.6), echo(req)), api: (req) => ((t += 3.2), echo(req)) });
    const r = await run([samplesDir, "--config", configPath], fake, { elapsed: () => t });
    expect(r.code).toBe(0);
    const a = sampleOf(readReport(), "a.json");
    expect(a["claude-cli"]["calls"][0]["ms"]).toBe(11);
    expect(a["anthropic-api"]["calls"][0]["ms"]).toBe(3);
  });
});

/** Bản dịch giữ mọi chỗ giữ ⟦N⟧ của đoạn, kèm phần chữ do `extra` quyết. */
const keepPlaceholders =
  (extra: (masked: string) => string) =>
  (req: AiCallRequest): AiCallResult => ({
    output: { segments: segmentsOf(req.content).map((s) => ({ id: s.id, translation: [...(s.text.match(/⟦\d+⟧/g) ?? []), extra(s.text)].join("\n") })) },
    model: "corp/fast-2026",
  });

describe("AC-10 chữ Nhật còn sót (T1)", () => {
  it("a.json/anthropic-api jaLeft = 2 (code block, URL không tính), outcome vẫn ok; jaLeftSamples = 1", async () => {
    const vi = keepPlaceholders(() => "Bản dịch tiếng Việt");
    const fake = fakeRuntime({ cli: vi, api: keepPlaceholders((m) => (m.includes("手順") ? "Xem 確認" : "Bản dịch tiếng Việt")) });
    const r = await run([samplesDir, "--config", configPath], fake);
    expect(r.code).toBe(0);
    const report = readReport();
    const aApi = sampleOf(report, "a.json")["anthropic-api"];
    expect(aApi["outcome"]).toBe("ok");
    expect(aApi["translations"]["body"]).toContain("テスト");
    expect(aApi["jaLeft"]).toBe(2);
    expect(sampleOf(report, "a.json")["claude-cli"]["jaLeft"]).toBe(0);
    expect(report["summary"]["anthropic-api"]["jaLeftSamples"]).toBe(1);
    expect(report["summary"]["claude-cli"]["jaLeftSamples"]).toBe(0);
  });
});

describe("AC-11 lùi JSON qua prompt và max_tokens (runner, provider giả gửi qua fetch đếm)", () => {
  it("2 request = đã lùi; stop=max_tokens đếm; fetch đếm chuyển nguyên đối số", async () => {
    const seen: Array<{ input: unknown; init: RequestInit | undefined }> = [];
    const inner: FetchLike = async (input, init) => {
      seen.push({ input, init });
      return new Response("{}", { status: 200 });
    };
    let built: ParityTranslatorsInput | undefined;
    const send = async (n: number) => {
      for (let i = 0; i < n; i++) await built!.fetch(`${CRED.baseUrl}/v1/messages`, { method: "POST", headers: { "x-n": String(i) }, body: `b${i}` });
    };
    const fake = fakeRuntime({
      api: async (req) => {
        const first = segmentsOf(req.content)[0]?.text;
        if (first === A.title) {
          await send(2);
          return echo(req);
        }
        await send(1);
        throw new AiCallFailure("bad_output", undefined, "stop=max_tokens json=ok mode=output_config");
      },
    });
    const origBuild = fake.factory.buildTranslators.bind(fake.factory);
    fake.factory.buildTranslators = (input) => ((built = input), origBuild(input));
    const r = await run([samplesDir, "--config", configPath], fake, { fetch: inner });
    expect(r.code).toBe(0);
    expect(r.last).toContain("fallback=1");
    const report = readReport();
    expect(sampleOf(report, "a.json")["anthropic-api"]).toMatchObject({ outcome: "ok", calls: [{ result: "ok", requests: 2 }] });
    const bApi = sampleOf(report, "b.json")["anthropic-api"];
    expect(bApi).toMatchObject({ outcome: "fail", code: "translate:bad_output", calls: [{ result: "bad_output", requests: 1 }] });
    expect(bApi["diagnostic"]).toContain("stop=max_tokens");
    const s = report["summary"]["anthropic-api"];
    expect(s["fallbackCalls"]).toBe(1);
    expect(s["stopMaxTokens"]).toBe(1);
    expect(s["msMedian2Requests"]).toEqual(expect.any(Number));
    expect(s["msMedian1Request"]).toEqual(expect.any(Number));
    expect(seen).toHaveLength(3);
    expect(seen[0]).toEqual({ input: `${CRED.baseUrl}/v1/messages`, init: { method: "POST", headers: { "x-n": "0" }, body: "b0" } });
    for (const x of seen) expect(new URL(String(x.input)).origin).toBe(new URL(CRED.baseUrl).origin);
  });
});

describe("AC-12 key, base URL không ra stdout, stderr, báo cáo", () => {
  const secretsIn = (texts: string[]) => texts.filter((t) => t.includes(CRED.token) || t.includes(CRED.baseUrl) || t.includes(HOST));

  it("lỗi gateway có message chứa token và host: chỉ mã + diagnostic đã lọc vào báo cáo", async () => {
    const fake = fakeRuntime({
      api: (req) =>
        segmentsOf(req.content)[0]?.text === A.title ? new AiCallFailure("key_rejected", `Bearer ${CRED.token} rejected by ${CRED.baseUrl}`, "status=401 type=authentication_error mode=output_config") : echo(req),
      cli: () => new AiCallFailure("process_failed", `failed at ${HOST}`, `stderr: proxy ${HOST} token ${CRED.token}`),
    });
    const r = await run([samplesDir, "--config", configPath, "--model", "corp/Secret-Model"], fake);
    expect(r.code).toBe(0);
    expect(secretsIn(allOutputs(r))).toEqual([]);
    for (const needle of ["corp/Secret-Model", CRED.model, "a.json", "b.json", ...CONTENT_NEEDLES]) {
      expect(r.out).not.toContain(needle);
      expect(r.err).not.toContain(needle);
    }
    const reportText = readFileSync(path.join(defaultReportDir(), "report.json"), "utf8");
    expect(reportText).not.toContain("ghe.corp-test.local");
    expect(reportText).not.toContain("ZZAUTHORZZ");
    expect(reportText).not.toContain("stderr: proxy");
  });

  it("mọi kịch bản lỗi đầu lệnh cũng không lộ", async () => {
    for (const fake of [fakeRuntime({ credential: { ok: false, reason: "key_needs_reentry" } }), fakeRuntime({ open: { ok: false, reason: "db_missing" } })]) {
      const r = await run([samplesDir, "--config", configPath], fake);
      expect(secretsIn([r.out, r.err])).toEqual([]);
    }
  });

  it("chỉ đọc biến môi trường của dataDir (không ANTHROPIC_*, không biến key/base URL)", async () => {
    const read = new Set<string>();
    const env = new Proxy({ APP_DATA_DIR: dataDir, ANTHROPIC_API_KEY: "sk-env", ANTHROPIC_BASE_URL: "https://env.test" } as Record<string, string | undefined>, {
      get(target, key) {
        if (typeof key === "string") read.add(key);
        return target[key as string];
      },
    });
    const r = await run([samplesDir, "--config", configPath], fakeRuntime(), { env });
    expect(r.code).toBe(0);
    expect([...read].filter((k) => !["APP_DATA_DIR", "LOCALAPPDATA", "XDG_DATA_HOME"].includes(k))).toEqual([]);
  });
});

describe("AC-14 lỗi đầu vào của một mẫu", () => {
  it("UTF-16BE → input_encoding, thiếu body → input_bad_shape; không gọi engine cho hai mẫu đó", async () => {
    const be = Buffer.from(JSON.stringify(A), "utf16le").swap16();
    writeFileSync(path.join(samplesDir, "c.json"), Buffer.concat([Buffer.from([0xfe, 0xff]), be]));
    writeFileSync(path.join(samplesDir, "d.json"), JSON.stringify({ title: "本文なし" }));
    const r = await run([samplesDir, "--config", configPath]);
    expect(r.code).toBe(0);
    expect(r.last).toContain("samples=4 ignored=1 inputErr=2 cliOk=2 cliFail=0 apiOk=2 apiFail=0");
    const report = readReport();
    expect(sampleOf(report, "c.json")["inputError"]).toBe("input_encoding");
    expect(sampleOf(report, "d.json")["inputError"]).toBe("input_bad_shape");
    expect("claude-cli" in sampleOf(report, "c.json")).toBe(false);
    expect(r.fake.state.world.events).toHaveLength(4);
    expect(report["summary"]["claude-cli"]["passRate"]).toBe(1);
    expect(report["summary"]["claude-cli"]["translated"]).toBe(2);
  });
});

describe("AC-15 Ctrl+C", () => {
  it("lần gọi API của b.json treo tới khi huỷ: kết thúc aborted < 2 giây, không mẫu mới, báo cáo dở, exit 130", async () => {
    writeFileSync(path.join(samplesDir, "c.json"), JSON.stringify({ title: "三番目", body: "本文" }));
    const ac = new AbortController();
    const fake = fakeRuntime({
      api: (req) => {
        if (segmentsOf(req.content)[0]?.text !== B.title) return echo(req);
        setTimeout(() => ac.abort(), 20);
        return new Promise<never>(() => {}); // treo: chỉ signal kết thúc được (TestProvider không tự xem signal khi đang chờ)
      },
    });
    // Bọc provider API: treo tới khi signal huỷ thì ném aborted.
    const origBuild = fake.factory.buildTranslators.bind(fake.factory);
    fake.factory.buildTranslators = (input) =>
      origBuild({
        ...input,
        measure: (side, provider) =>
          input.measure(side, {
            id: provider.id,
            call: (req, opts) =>
              new Promise((resolve, reject) => {
                opts?.signal?.addEventListener("abort", () => reject(new AiCallFailure("aborted")), { once: true });
                provider.call(req, opts).then(resolve, reject);
              }),
          }),
      });
    const t0 = Date.now();
    const r = await run([samplesDir, "--config", configPath], fake, { signal: ac.signal });
    expect(Date.now() - t0).toBeLessThan(2_000);
    expect(r.code).toBe(130);
    expect(r.last.startsWith("translate-parity FAIL interrupted samples=2")).toBe(true);
    expect(r.lines.at(-2)).toBe(`Báo cáo: ${defaultReportDir()}`);
    const report = readReport();
    expect(report["interrupted"]).toBe(true);
    expect(report["samples"].map((s: { file: string }) => s.file)).toEqual(["a.json", "b.json"]);
    const a = sampleOf(report, "a.json");
    expect(a["claude-cli"]["outcome"]).toBe("ok");
    expect(a["anthropic-api"]["outcome"]).toBe("ok");
    expect(sampleOf(report, "b.json")["claude-cli"]["outcome"]).toBe("ok");
    expect(sampleOf(report, "b.json")["anthropic-api"]).toMatchObject({ outcome: "fail", code: "aborted", calls: [{ result: "aborted" }] });
    expect(r.fake.state.world.events.some((e) => e.first === "三番目")).toBe(false);
    expect(report["summary"]["anthropic-api"]).toMatchObject({ ok: 1, fail: 0, aborted: 1 });
    expect(r.fake.state.closed).toBe(1);
  });

  it("huỷ khi phía CLI đang chạy: phía API không được gọi, ghi aborted không lần gọi", async () => {
    const ac = new AbortController();
    const fake = fakeRuntime({
      cli: (req) => {
        if (segmentsOf(req.content)[0]?.text === A.title) ac.abort();
        return echo(req);
      },
    });
    const r = await run([samplesDir, "--config", configPath], fake, { signal: ac.signal });
    expect(r.code).toBe(130);
    const a = sampleOf(readReport(), "a.json");
    expect(a["anthropic-api"]).toMatchObject({ outcome: "fail", code: "aborted", calls: [], ms: 0 });
    expect(r.fake.state.world.events.filter((e) => e.side === "anthropic-api")).toHaveLength(0);
  });

  it("claude con nhận SIGINT và thoát trước listener huỷ (process_failed sau khi huỷ): ghi aborted, không vào T1/T2/T3", async () => {
    const ac = new AbortController();
    const fake = fakeRuntime({
      cli: () => {
        ac.abort();
        return new AiCallFailure("process_failed");
      },
    });
    const r = await run([samplesDir, "--config", configPath], fake, { signal: ac.signal });
    expect(r.code).toBe(130);
    expect(r.last).toContain("FAIL interrupted samples=1");
    expect(r.last).toContain("cliOk=0 cliFail=0");
    const report = readReport();
    expect(sampleOf(report, "a.json")["claude-cli"]).toMatchObject({ outcome: "fail", code: "aborted", calls: [{ result: "aborted" }] });
    expect(sampleOf(report, "a.json")["claude-cli"]["detail"]).toBeUndefined();
    expect(report["summary"]["claude-cli"]).toMatchObject({ translated: 0, ok: 0, fail: 0, aborted: 1, errors: {}, msPerSample: null, msPerCall: null });
  });

  it("đã huỷ trước khi bắt đầu mẫu đầu: báo cáo rỗng, interrupted", async () => {
    const ac = new AbortController();
    ac.abort();
    const r = await run([samplesDir, "--config", configPath], fakeRuntime(), { signal: ac.signal });
    expect(r.code).toBe(130);
    expect(readReport()["samples"]).toEqual([]);
    expect(r.last).toContain("FAIL interrupted samples=0");
  });
});

describe("AC-16 file báo cáo", () => {
  it("mặc định <dataDir>/parity/<UTC>/; dòng Báo cáo trước dòng trạng thái; report.json không BOM; side-by-side.txt có BOM và khối mỗi mẫu", async () => {
    const r = await run([samplesDir, "--config", configPath]);
    expect(r.code).toBe(0);
    expect(r.lines).toHaveLength(2);
    expect(r.lines[0]).toBe(`Báo cáo: ${defaultReportDir()}`);
    expect(readdirSync(defaultReportDir()).sort()).toEqual(["report.json", "side-by-side.txt"]);
    const raw = readFileSync(path.join(defaultReportDir(), "report.json"));
    expect(raw[0]).not.toBe(0xef);
    const report = JSON.parse(raw.toString("utf8")) as Record<string, unknown>;
    expect(Object.keys(report)).toEqual(["version", "startedAt", "finishedAt", "interrupted", "cli", "api", "summary", "samples"]);
    expect(report["version"]).toBe(1);
    expect(report["startedAt"]).toBe("2026-12-11T03:04:05.000Z");
    expect(report["interrupted"]).toBe(false);
    expect(report["api"]).toEqual({ requestedModel: CRED.model, maxOutputTokens: 16_384 });
    const a = sampleOf(report, "a.json");
    expect(Object.keys(a)).toEqual(["file", "segments", "srcChars", "jaChars", "claude-cli", "anthropic-api"]);
    expect(a["segments"]).toBe(2);
    expect(Object.keys(a["anthropic-api"])).toEqual(["outcome", "ms", "calls", "model", "jaLeft", "translations"]);
    expect(Object.keys(a["anthropic-api"]["translations"])).toEqual(["title", "body"]);

    const sbs = readFileSync(path.join(defaultReportDir(), "side-by-side.txt"));
    expect([...sbs.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = sbs.toString("utf8");
    expect(text).toContain("##### a.json (1/2)");
    expect(text).toContain("##### b.json (2/2)");
    for (const id of ["title", "body", "comment-1", "comment-2"]) {
      for (const label of ["nguồn", "claude-cli", "anthropic-api"]) expect(text).toContain(`--- ${id} | ${label} ---`);
    }
    expect(text.match(/^Chấm \(tốt hơn \/ ngang \/ kém hơn\):$/gm)).toHaveLength(2);
    expect(text.match(/^Kết quả: /gm)).toHaveLength(2);
  });

  it("--out chưa có → tạo; --out rỗng có sẵn → dùng", async () => {
    const fresh = path.join(work, "nested", "fresh");
    const r1 = await run([samplesDir, "--config", configPath, "--out", fresh]);
    expect(r1.code).toBe(0);
    expect(r1.lines[0]).toBe(`Báo cáo: ${fresh}`);
    expect(existsSync(path.join(fresh, "report.json"))).toBe(true);
    const empty = path.join(work, "empty");
    mkdirSync(empty);
    const r2 = await run([samplesDir, "--config", configPath, "--out", empty]);
    expect(r2.code).toBe(0);
    expect(existsSync(path.join(empty, "side-by-side.txt"))).toBe(true);
    expect(existsSync(path.join(dataDir, "parity"))).toBe(false);
  });

  it("thư mục mặc định cùng giây đã có → output_exists, không ghi đè", async () => {
    mkdirSync(defaultReportDir(), { recursive: true });
    writeFileSync(path.join(defaultReportDir(), "keep.txt"), "x");
    const r = await run([samplesDir, "--config", configPath]);
    expect(r.code).toBe(2);
    expect(r.last.startsWith("translate-parity FAIL output_exists")).toBe(true);
    expect(readdirSync(defaultReportDir())).toEqual(["keep.txt"]);
  });
});

describe("lớp ngoài cùng", () => {
  it("lỗi không lường trước → một dòng FAIL internal, exit 1, không message", async () => {
    const fake = fakeRuntime();
    fake.factory.open = () => {
      throw new TypeError(`boom ${CRED.token}`);
    };
    let out = "";
    const code = await runTranslateParitySafely({
      argv: [samplesDir, "--config", configPath],
      env: { APP_DATA_DIR: dataDir },
      cwd: work,
      stdout: { write: (c) => void (out += c) },
      stderr: { write: () => {} },
      runtime: fake.factory,
    });
    expect(code).toBe(1);
    expect(out).toBe("translate-parity FAIL internal code=TypeError\n");
  });
});
