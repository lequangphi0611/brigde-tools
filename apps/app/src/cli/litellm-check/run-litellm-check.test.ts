import { PROBE_PROMPTS, PROBE_SCHEMA, type FetchLike, type SdkLoader } from "@app/ai-core/anthropic-api";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TtyInput } from "./litellm-check-input.ts";
import { runLiteLlmCheckSafely, type RunLiteLlmCheckDeps } from "./run-litellm-check.ts";

const KEY = "sk-admin-SECRET-123";
const HOST = "litellm.noibo.example";
const BASE = `https://${HOST}`;

interface Req {
  url: string;
  path: string;
  host: string;
  method: string;
  headers: Headers;
  body: Record<string, unknown> | null;
  auth: "bearer" | "x-api-key" | "none";
  token: string;
  isModels: boolean;
  mode: "plain" | "output_config" | "prompt" | null;
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const errBody = (type: string, message = `bad ${KEY} at ${HOST}`) => ({ type: "error", error: { type, message } });
const message = (text: string, extra: Record<string, unknown> = {}) =>
  json(200, { id: "m", type: "message", role: "assistant", model: "claude-sonnet-4-5", content: [{ type: "text", text }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 18, output_tokens: 2 }, ...extra }, { "x-leak": KEY });
const netError = (code: string) => new TypeError(`fetch failed ${HOST}`, { cause: Object.assign(new Error(`getaddrinfo ${HOST}`), { code }) });

type Responder = (r: Req) => Response | Error;

function rig(respond: Responder, over: Partial<RunLiteLlmCheckDeps> = {}) {
  const reqs: Req[] = [];
  const fetch: FetchLike = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const u = new URL(url);
    const headers = new Headers(init?.headers);
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    const authz = headers.get("authorization");
    const r: Req = {
      url,
      path: u.pathname,
      host: u.host,
      method: init?.method ?? "GET",
      headers,
      body,
      auth: headers.has("x-api-key") ? "x-api-key" : authz ? "bearer" : "none",
      token: headers.get("x-api-key") ?? authz?.replace(/^Bearer /, "") ?? "",
      isModels: u.pathname.endsWith("/v1/models"),
      mode: body === null ? null : body["output_config"] ? "output_config" : body["system"] ? "prompt" : "plain",
    };
    reqs.push(r);
    const res = respond(r);
    if (res instanceof Error) throw res;
    return res;
  };
  const out: string[] = [];
  const err: string[] = [];
  const stdin: TtyInput = { isTTY: false, resume() {}, pause() {}, on() {}, removeListener() {} };
  const deps: RunLiteLlmCheckDeps = {
    argv: ["--model", "claude-sonnet-4-5"],
    env: { LITELLM_CHECK_BASE_URL: BASE, LITELLM_CHECK_TOKEN: KEY },
    execArgv: [],
    nodeVersion: "v24.9.0",
    platform: "win32",
    stdin,
    stdout: { write: (c) => void out.push(c) },
    stderr: { write: (c) => void err.push(c) },
    fetch,
    ...over,
  };
  return { deps, reqs, text: () => out.join("") + err.join(""), lines: () => out.join("").split("\n").filter(Boolean) };
}

const modelsList = (ids: string[], v = "1.77.3") => json(200, { data: ids.map((id) => ({ id })) }, { "x-litellm-version": v });

/** Server giả: LiteLLM tốt, chỉ nhận Bearer. */
const bearerOnly: Responder = (r) => {
  if (r.token === "litellm-check-invalid-token") return json(401, errBody("authentication_error"));
  if (r.auth !== "bearer" || r.token !== KEY) return json(401, errBody("authentication_error"));
  if (r.isModels) return modelsList(["claude-sonnet-4-5", "anthropic/claude-haiku-4-5", "gpt-x", "noi-bo-alias"]);
  if (r.mode === "output_config") return message('{"answer":"ok"}');
  if (r.mode === "prompt") return message('```json\n{"answer":"ok"}\n```');
  return message("CONTENT-CANARY");
};

afterEach(() => vi.unstubAllEnvs());

describe("đường vui: chạy đủ kế hoạch", () => {
  it("in đúng các dòng, RESULT continue, exit 0 (AC-6, AC-7, AC-8, AC-9)", async () => {
    const { deps, lines } = rig(bearerOnly);
    const code = await runLiteLlmCheckSafely(deps);
    const l = lines();
    expect(code).toBe(0);
    expect(l[0]).toMatch(/^litellm-check env INFO node=v24\.9\.0 sdk=1\.19\.0 platform=win32 base=https hash=[0-9a-f]{8} basePath=none model=claude-sonnet-4-5 /);
    expect(l).toContainEqual(expect.stringMatching(/^litellm-check models OK auth=bearer status=200 total=4 claude=2 names=anthropic\/claude-haiku-4-5,claude-sonnet-4-5 other=2 litellm=1\.77\.3 ms=\d+$/));
    expect(l).toContainEqual(expect.stringMatching(/^litellm-check models FAIL auth=x-api-key status=401 type=authentication_error ms=\d+$/));
    expect(l).toContainEqual(expect.stringMatching(/^litellm-check call OK auth=bearer status=200 model=claude-sonnet-4-5 stop=end_turn in=18 out=2 blocks=1 ms=\d+$/));
    expect(l).toContainEqual(expect.stringMatching(/^litellm-check call FAIL auth=x-api-key status=401 type=authentication_error ms=\d+$/));
    expect(l).toContainEqual(expect.stringMatching(/^litellm-check structured OK mode=output_config auth=bearer status=200 json=strict schema=ok /));
    expect(l).toContainEqual(expect.stringMatching(/^litellm-check structured OK mode=prompt auth=bearer status=200 json=fenced schema=ok /));
    expect(l).toContainEqual(expect.stringMatching(/^litellm-check cheap OK kind=fake_token status=401 type=authentication_error ms=\d+$/));
    expect(l).toContainEqual(expect.stringMatching(/^litellm-check cheap WARN kind=bad_url|^litellm-check cheap OK kind=bad_url/));
    expect(l.at(-1)).toBe(
      "litellm-check RESULT g18=pass g2=pass auth=bearer modelsAuth=bearer messages=pass g4=pass g17=pass structured=output_config authEnforced=yes decision=continue",
    );
  });

  it("AC-4: request đúng kiểu header; kế hoạch 9 request, đúng thứ tự", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-leak-api");
    vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "sk-leak-auth");
    vi.stubEnv("ANTHROPIC_BASE_URL", "https://other.example");
    vi.stubEnv("ANTHROPIC_CUSTOM_HEADERS", "X-Leak: abc");
    vi.stubEnv("ANTHROPIC_LOG", "debug");
    const stdout = vi.spyOn(process.stdout, "write");
    const stderr = vi.spyOn(process.stderr, "write");
    const { deps, reqs } = rig(bearerOnly);
    await runLiteLlmCheckSafely({ ...deps, env: { ...deps.env, ANTHROPIC_API_KEY: "sk-leak-api", ANTHROPIC_LOG: "debug" } });
    expect(reqs.map((r) => `${r.method} ${r.isModels ? "models" : (r.mode ?? "?")} ${r.auth}`)).toEqual([
      "GET models bearer",
      "GET models x-api-key",
      "POST plain bearer",
      "POST plain x-api-key",
      "POST output_config bearer",
      "POST prompt bearer",
      "POST plain bearer",
      "POST plain bearer",
    ]);
    for (const r of reqs.filter((x) => x.token === KEY)) {
      expect(r.host).toBe(HOST);
      expect(r.path.startsWith("/v1/")).toBe(true);
      expect(r.headers.has(r.auth === "bearer" ? "x-api-key" : "authorization")).toBe(false);
    }
    for (const r of reqs) {
      expect(r.headers.has("x-leak")).toBe(false);
      expect(JSON.stringify([...r.headers, r.url, r.body])).not.toMatch(/sk-leak|other\.example/);
    }
    expect(stdout).not.toHaveBeenCalled();
    expect(stderr).not.toHaveBeenCalled();
    stdout.mockRestore();
    stderr.mockRestore();
  });

  it("AC-4: base URL có path con -> request bắt đầu bằng path đó rồi /v1/", async () => {
    const { deps, reqs } = rig(bearerOnly);
    await runLiteLlmCheckSafely({ ...deps, env: { ...deps.env, LITELLM_CHECK_BASE_URL: `${BASE}/proxy/` } });
    for (const r of reqs.filter((x) => x.token === KEY)) expect(r.path.startsWith("/proxy/v1/")).toBe(true);
  });

  it("AC-5: body cố định, token giả và URL hỏng chỉ mang token giả, key thật không đi tới .invalid", async () => {
    const { deps, reqs } = rig(bearerOnly);
    await runLiteLlmCheckSafely(deps);
    const posts = reqs.filter((r) => r.method === "POST");
    for (const r of posts) {
      expect(r.body).not.toHaveProperty("tools");
      expect(r.body).not.toHaveProperty("tool_choice");
      expect(r.body).not.toHaveProperty("thinking");
      expect(r.body?.["stream"]).not.toBe(true);
      expect(r.body?.["max_tokens"] as number).toBeLessThanOrEqual(64);
      expect(r.body?.["model"]).toBe("claude-sonnet-4-5");
    }
    expect(posts.filter((r) => r.mode === "output_config")).toHaveLength(1);
    expect(posts.find((r) => r.mode === "output_config")?.body?.["output_config"]).toEqual({ format: { type: "json_schema", schema: PROBE_SCHEMA } });
    expect(posts.find((r) => r.mode === "plain")?.body?.["messages"]).toEqual([{ role: "user", content: PROBE_PROMPTS.plain.user }]);
    const bad = reqs.filter((r) => r.host === "litellm-check.invalid");
    expect(bad).toHaveLength(1);
    expect(bad.every((r) => r.token === "litellm-check-invalid-token")).toBe(true);
    expect(reqs.filter((r) => r.token === KEY).every((r) => r.host === HOST)).toBe(true);
  });

  it("AC-14: không lộ key, host, nội dung (stdout+stderr)", async () => {
    const fake: Responder = (r) => (r.host === "litellm-check.invalid" ? netError("ENOTFOUND") : bearerOnly(r));
    const { deps, text } = rig(fake);
    await runLiteLlmCheckSafely(deps);
    expect(text()).not.toContain(KEY);
    expect(text()).not.toContain(HOST);
    expect(text()).not.toContain("CONTENT-CANARY");
    expect(text()).not.toMatch(/gpt-x|noi-bo-alias/);
  });

  it("AC-14: lỗi mạng có message chứa host không lộ", async () => {
    const { deps, text } = rig(() => netError("ECONNREFUSED"));
    await runLiteLlmCheckSafely(deps);
    expect(text()).not.toContain(HOST);
    expect(text()).not.toContain(KEY);
  });

  it("AC-14: lỗi bất ngờ -> chỉ 'FAIL internal', exit 1", async () => {
    const loadSdk: SdkLoader = async () =>
      ({
        VERSION: "1.19.0",
        APIError: class {},
        Anthropic: class {
          constructor() {
            throw new Error(`boom ${KEY} ${HOST}`);
          }
        },
      }) as unknown as Awaited<ReturnType<SdkLoader>>;
    const { deps, text, lines } = rig(bearerOnly, { loadSdk });
    expect(await runLiteLlmCheckSafely(deps)).toBe(1);
    expect(lines().at(-1)).toBe("litellm-check FAIL internal");
    expect(text()).not.toMatch(/boom|SECRET|noibo/);
  });
});

describe("AC-7: kiểu header", () => {
  it("cả hai 200 -> auth=bearer,x-api-key", async () => {
    const both: Responder = (r) => (r.token === KEY ? (r.isModels ? modelsList(["claude-a"]) : message('{"answer":"ok"}')) : json(401, errBody("authentication_error")));
    const { deps, lines } = rig(both);
    await runLiteLlmCheckSafely(deps);
    expect(lines().at(-1)).toContain("auth=bearer,x-api-key");
  });
  it("chỉ x-api-key 200 -> bước 6-8 dùng x-api-key", async () => {
    const xOnly: Responder = (r) => (r.token === KEY && r.auth === "x-api-key" ? (r.isModels ? modelsList(["claude-a"]) : message('{"answer":"ok"}')) : json(401, errBody("authentication_error")));
    const { deps, reqs, lines } = rig(xOnly);
    const code = await runLiteLlmCheckSafely(deps);
    expect(lines().at(-1)).toContain("auth=x-api-key");
    expect(code).toBe(0);
    const later = reqs.slice(4);
    expect(later.map((r) => r.auth)).toEqual(["x-api-key", "x-api-key", "x-api-key", "bearer"]);
    expect(later[2]?.token).toBe("litellm-check-invalid-token");
  });
  it("không kiểu nào OK -> structured SKIP no_working_auth", async () => {
    const { deps, lines, reqs } = rig(() => json(401, errBody("authentication_error")));
    const code = await runLiteLlmCheckSafely(deps);
    expect(lines()).toContain("litellm-check structured SKIP mode=output_config reason=no_working_auth");
    expect(lines().at(-1)).toContain("g2=fail");
    expect(lines().at(-1)).toContain("decision=ask_litellm_ops");
    expect(code).toBe(1);
    expect(reqs.filter((r) => r.mode === "output_config")).toHaveLength(0);
  });
});

describe("AC-4: không retry, không theo redirect", () => {
  it("500 hoặc lỗi mạng: mỗi bước đúng một request", async () => {
    const { deps, reqs } = rig(() => json(500, errBody("api_error")));
    await runLiteLlmCheckSafely(deps);
    // 2 models + 2 call + 1 fake_token + 1 bad_url (structured bị SKIP vì không có auth)
    expect(reqs).toHaveLength(6);
  });
  it("302 -> không request thứ hai, status=302", async () => {
    const { deps, reqs, lines } = rig(() => new Response(null, { status: 302, headers: { location: "https://evil.example/x" } }));
    await runLiteLlmCheckSafely(deps);
    expect(reqs.some((r) => r.host === "evil.example")).toBe(false);
    expect(lines()).toContainEqual(expect.stringMatching(/^litellm-check models FAIL auth=bearer status=302 /));
  });
});

describe("AC-6: models bất thường", () => {
  it("body sai dạng -> status=200 code=bad_output; header lạ -> litellm=unknown", async () => {
    const { deps, lines } = rig((r) => (r.isModels ? json(200, { foo: 1 }) : json(401, errBody("authentication_error"))));
    await runLiteLlmCheckSafely(deps);
    expect(lines()).toContainEqual(expect.stringMatching(/^litellm-check models FAIL auth=bearer status=200 code=bad_output ms=\d+$/));
    const ok = rig((r) => (r.isModels ? modelsList(["claude-a"], "not.semver!") : json(401, errBody("authentication_error"))));
    await runLiteLlmCheckSafely(ok.deps);
    expect(ok.lines().join("\n")).toContain("litellm=unknown");
  });
});

describe("AC-8: structured", () => {
  it("output_config 400 -> FAIL, prompt thay thế -> g17=fallback", async () => {
    const r1: Responder = (r) => (r.mode === "output_config" ? json(400, errBody("invalid_request_error")) : bearerOnly(r));
    const { deps, lines } = rig(r1);
    const code = await runLiteLlmCheckSafely(deps);
    expect(lines()).toContainEqual(expect.stringMatching(/^litellm-check structured FAIL mode=output_config auth=bearer status=400 type=invalid_request_error ms=\d+$/));
    expect(lines().at(-1)).toContain("g17=fallback structured=prompt");
    expect(code).toBe(0);
  });
  it("cả hai fail -> g17=fail, vẫn continue", async () => {
    const r1: Responder = (r) => (r.mode === "output_config" || r.mode === "prompt" ? message("khong phai json") : bearerOnly(r));
    const { deps, lines } = rig(r1);
    const code = await runLiteLlmCheckSafely(deps);
    expect(lines()).toContainEqual(expect.stringMatching(/^litellm-check structured WARN mode=output_config .*json=not_json/));
    expect(lines().at(-1)).toContain("g17=fail structured=none");
    expect(lines().at(-1)).toContain("decision=continue");
    expect(code).toBe(0);
  });
  it("stop_reason ngoài enum -> stop=other", async () => {
    const r1: Responder = (r) => (r.mode === "plain" && !r.isModels && r.auth === "bearer" && r.token === KEY ? message("x", { stop_reason: "weird" }) : bearerOnly(r));
    const { deps, lines } = rig(r1);
    await runLiteLlmCheckSafely(deps);
    expect(lines().join("\n")).toContain("stop=other");
  });
});

describe("200 không phải Message (trang SSO) không cho continue giả", () => {
  it("call trả HTML 200 -> FAIL code=bad_output, decision không phải continue", async () => {
    const { deps, lines } = rig((r) => (r.isModels ? modelsList(["claude-a"]) : new Response("<html>sso</html>", { status: 200 })));
    const code = await runLiteLlmCheckSafely(deps);
    expect(lines()).toContainEqual(expect.stringMatching(/^litellm-check call FAIL auth=bearer status=200 code=bad_output/));
    expect(code).toBe(1);
    expect(lines().at(-1)).not.toContain("decision=continue");
  });
});

describe("WARN và hint structured", () => {
  it("g17=fail và authEnforced=no in dòng summary WARN trước RESULT", async () => {
    const r1: Responder = (r) => (r.token === "litellm-check-invalid-token" && r.host === HOST ? message("x") : r.mode === "output_config" || r.mode === "prompt" ? message("no") : bearerOnly(r));
    const { deps, lines } = rig(r1);
    await runLiteLlmCheckSafely(deps);
    const l = lines();
    expect(l.at(-2)).toBe("litellm-check summary WARN g17=fail authEnforced=no");
    expect(l.at(-1)).toContain("RESULT");
  });
  it("lỗi mạng ở bước structured cũng in hint một lần", async () => {
    const r1: Responder = (r) => (r.mode === "output_config" || r.mode === "prompt" ? netError("ECONNRESET") : bearerOnly(r));
    const { deps, lines } = rig(r1);
    await runLiteLlmCheckSafely(deps);
    expect(lines().filter((x) => x.startsWith("litellm-check hint code=reset "))).toHaveLength(1);
  });
});

describe("AC-9: lỗi rẻ", () => {
  it("token giả nhận 200 -> WARN, authEnforced=no, decision không đổi", async () => {
    const r1: Responder = (r) => (r.token === "litellm-check-invalid-token" && r.host === HOST ? message("x") : bearerOnly(r));
    const { deps, lines } = rig(r1);
    const code = await runLiteLlmCheckSafely(deps);
    expect(lines()).toContainEqual(expect.stringMatching(/^litellm-check cheap WARN kind=fake_token status=200/));
    expect(lines().at(-1)).toContain("authEnforced=no decision=continue");
    expect(code).toBe(0);
  });
  it("URL sai: ENOTFOUND -> network=dns cause=ENOTFOUND", async () => {
    const { deps, lines } = rig((r) => (r.host === "litellm-check.invalid" ? netError("ENOTFOUND") : bearerOnly(r)));
    await runLiteLlmCheckSafely(deps);
    expect(lines()).toContainEqual(expect.stringMatching(/^litellm-check cheap OK kind=bad_url network=dns cause=ENOTFOUND ms=\d+$/));
  });
});

describe("AC-10: lỗi mạng, hint, dừng sớm", () => {
  it.each([
    ["SELF_SIGNED_CERT_IN_CHAIN", "tls_untrusted", "NODE_EXTRA_CA_CERTS"],
    ["ERR_TLS_CERT_ALTNAME_INVALID", "tls_hostname", "base URL"],
    ["CERT_HAS_EXPIRED", "tls_expired", "dong ho"],
    ["ECONNREFUSED", "refused", "cong"],
    ["ECONNRESET", "reset", "HTTPS_PROXY"],
    ["ETIMEDOUT", "timeout", "NODE_USE_ENV_PROXY"],
  ])("%s -> %s: dừng sớm, SKIP network, fix_network, đúng một hint", async (code, kind, word) => {
    const { deps, reqs, lines, text } = rig(() => netError(code));
    const exit = await runLiteLlmCheckSafely(deps);
    expect(exit).toBe(1);
    expect(reqs).toHaveLength(2);
    const l = lines();
    expect(l).toContainEqual(expect.stringMatching(new RegExp(`^litellm-check models FAIL auth=bearer network=${kind} cause=${code} ms=\\d+$`)));
    expect(l.filter((x) => x.startsWith(`litellm-check hint code=${kind} `))).toHaveLength(1);
    expect(l.find((x) => x.startsWith("litellm-check hint"))).toContain(word);
    expect(l.filter((x) => x.includes("SKIP") && x.includes("reason=network"))).toHaveLength(6);
    expect(l.at(-1)).toContain(`g18=fail network=${kind}`);
    expect(l.at(-1)).toContain("decision=fix_network");
    expect(text()).not.toContain(HOST);
  });
  it("mã lạ -> network cause=EWEIRD; không khớp mẫu -> cause=other", async () => {
    const a = rig(() => netError("EWEIRD"));
    await runLiteLlmCheckSafely(a.deps);
    expect(a.lines().join("\n")).toContain("network=network cause=EWEIRD");
    const b = rig(() => netError("weird code"));
    await runLiteLlmCheckSafely(b.deps);
    expect(b.lines().join("\n")).toContain("network=network cause=other");
  });
  it("chỉ models x-api-key bị network (bearer có response) thì vẫn chạy tiếp", async () => {
    const { deps, lines } = rig((r) => (r.auth === "x-api-key" && r.isModels ? netError("ECONNRESET") : bearerOnly(r)));
    await runLiteLlmCheckSafely(deps);
    expect(lines().at(-1)).toContain("g18=pass");
  });
});

describe("AC-11: dòng env", () => {
  it("base URL có /v1: basePath=v1, có hint, không lộ host/path", async () => {
    const { deps, lines, text } = rig(bearerOnly, {
      env: { LITELLM_CHECK_BASE_URL: `${BASE}/proxy/v1`, LITELLM_CHECK_TOKEN: KEY, NODE_EXTRA_CA_CERTS: "C:\\ca.pem", HTTPS_PROXY: "http://p.noibo.example", NODE_OPTIONS: "--use-system-ca", ANTHROPIC_LOG: "debug" },
      argv: ["--model", "noi-bo-alias"],
    });
    await runLiteLlmCheckSafely(deps);
    const env = lines()[0] as string;
    for (const p of ["basePath=v1", "tlsEnv=NODE_EXTRA_CA_CERTS", "proxyEnv=HTTPS_PROXY", "systemCa=yes", "anthropicEnv=ANTHROPIC_LOG", "model=custom"]) expect(env).toContain(p);
    expect(lines()).toContainEqual(expect.stringMatching(/^litellm-check hint code=base_url_v1_suffix /));
    expect(env).not.toMatch(/noibo|C:|\/proxy/);
    expect(text()).not.toContain("noi-bo-alias");
  });
});

describe("AC-12: chế độ chỉ liệt kê", () => {
  it("không model: call/structured SKIP model_unset, cheap vẫn chạy bằng model hằng số, incomplete, exit 1", async () => {
    const { deps, reqs, lines } = rig(bearerOnly, { argv: [] });
    const code = await runLiteLlmCheckSafely(deps);
    const l = lines();
    expect(code).toBe(1);
    expect(l.filter((x) => x.includes("SKIP") && x.includes("reason=model_unset"))).toHaveLength(4);
    expect(l[0]).toContain("model=unset");
    expect(reqs.filter((r) => r.method === "POST" && r.token === KEY)).toHaveLength(0);
    expect(reqs.filter((r) => r.method === "POST").every((r) => r.body?.["model"] === "claude-litellm-check")).toBe(true);
    expect(reqs.filter((r) => r.isModels)).toHaveLength(2);
    expect(l.some((x) => x.startsWith("litellm-check cheap "))).toBe(true);
    expect(l.at(-1)).toContain("decision=incomplete");
  });
});

describe("AC-3: SDK không nạp được", () => {
  it("env vẫn in sdk=missing, FAIL sdk_not_installed, exit 1, không request, không lỗi gốc", async () => {
    const loadSdk: SdkLoader = () => Promise.reject(new Error("Cannot find package '@anthropic-ai/sdk' imported from C:\\secret\\path"));
    const { deps, reqs, lines, text } = rig(bearerOnly, { loadSdk });
    expect(await runLiteLlmCheckSafely(deps)).toBe(1);
    expect(lines()[0]).toContain("sdk=missing");
    expect(lines().at(-1)).toBe("litellm-check FAIL sdk_not_installed");
    expect(reqs).toHaveLength(0);
    expect(text()).not.toMatch(/Cannot find|secret|at /);
  });
});

describe("AC-1: đầu vào sai dừng trước mọi request", () => {
  it("thiếu key -> FAIL token_unset exit 2, fetch không nhận gì", async () => {
    const { deps, reqs, lines, text } = rig(bearerOnly, { env: { LITELLM_CHECK_BASE_URL: BASE } });
    expect(await runLiteLlmCheckSafely(deps)).toBe(2);
    expect(lines().at(-1)).toBe("litellm-check FAIL token_unset");
    expect(reqs).toHaveLength(0);
    expect(text()).not.toContain(HOST);
  });
  it("usage: USAGE ra stderr, dòng cuối FAIL usage", async () => {
    const { deps, lines } = rig(bearerOnly, { argv: ["--token", KEY] });
    expect(await runLiteLlmCheckSafely(deps)).toBe(2);
    expect(lines().at(-1)).toBe("litellm-check FAIL usage");
  });
  it("--help -> exit 0", async () => {
    const { deps, text } = rig(bearerOnly, { argv: ["--help"] });
    expect(await runLiteLlmCheckSafely(deps)).toBe(0);
    expect(text()).toContain("Cach dung");
  });
});
