import {
  LITELLM_CHECK_BAD_URL,
  LITELLM_CHECK_FAKE_TOKEN,
  LITELLM_CHECK_FALLBACK_MODEL,
  NETWORK_HINTS,
  probeLiteLlmMessages,
  probeLiteLlmModels,
  probeSdkVersion,
  type AuthHeaderKind,
  type FetchLike,
  type MessagesProbeResult,
  type ModelsProbeResult,
  type NetworkFailureKind,
  type ProbeMode,
  type SdkLoader,
} from "@app/ai-core/anthropic-api";
import { basePathOf, readLiteLlmCheckInput, type Sink, type TtyInput } from "./litellm-check-input.ts";
import { callLine, cheapLine, envLine, failLine, hintLine, modelsLine, resultLine, structuredLine, type AuthKind } from "./litellm-check-line.ts";
import { decideLiteLlmCheck, exitCodeFor, type Step } from "./litellm-check-verdict.ts";

export interface RunLiteLlmCheckDeps {
  argv: readonly string[];
  env: Readonly<Record<string, string | undefined>>;
  execArgv: readonly string[];
  nodeVersion: string;
  platform: string;
  stdin: TtyInput;
  stdout: Sink;
  stderr: Sink;
  /** `fetch` tiêm vào client SDK; vắng thì `globalThis.fetch`. */
  fetch?: FetchLike;
  /** Loader SDK tiêm được (test AC-3). */
  loadSdk?: SdkLoader;
}

type Probe<T> = T | { outcome: "sdk_missing" };

class SdkMissing extends Error {}

const skip = (reason: string): Step<MessagesProbeResult> => ({ outcome: "skip", reason });

function unwrap<T extends { outcome: string }>(r: T): Exclude<T, { outcome: "sdk_missing" }> {
  if (r.outcome === "sdk_missing") throw new SdkMissing();
  return r as Exclude<T, { outcome: "sdk_missing" }>;
}

export async function runLiteLlmCheck(deps: RunLiteLlmCheckDeps): Promise<number> {
  const { stdout } = deps;
  const out = (l: string) => stdout.write(`${l}\n`);

  const read = await readLiteLlmCheckInput({ argv: deps.argv, env: deps.env, stdin: deps.stdin, stdout, stderr: deps.stderr });
  if (!read.ok) {
    if (read.code !== null) out(failLine(read.code));
    return read.exit;
  }
  const { baseUrl, token, model, timeoutSec } = read.input;
  const timeoutMs = timeoutSec * 1000;

  const sdkVersion = await probeSdkVersion(deps.loadSdk);
  out(envLine({ nodeVersion: deps.nodeVersion, sdkVersion, platform: deps.platform, baseUrl, model, env: deps.env, execArgv: deps.execArgv }));
  if (basePathOf(baseUrl) === "v1") out(hintLine("base_url_v1_suffix", "Bo /v1 o cuoi base URL: SDK tu them /v1/messages va /v1/models"));
  if (sdkVersion === "missing") {
    out(failLine("sdk_not_installed"));
    return 1;
  }

  const hinted = new Set<NetworkFailureKind>();
  const hint = (r: { outcome: string; kind?: NetworkFailureKind }) => {
    if (r.outcome === "network" && r.kind !== undefined && !hinted.has(r.kind)) {
      hinted.add(r.kind);
      out(hintLine(r.kind, NETWORK_HINTS[r.kind]));
    }
  };
  const target = (authHeader: AuthHeaderKind, over: { baseUrl?: string; token?: string } = {}) => ({
    baseUrl: over.baseUrl ?? baseUrl,
    token: over.token ?? token,
    authHeader,
    timeoutMs,
    ...(deps.fetch ? { fetch: deps.fetch } : {}),
    ...(deps.loadSdk ? { loadSdk: deps.loadSdk } : {}),
  });
  const messages = async (authHeader: AuthHeaderKind, mode: ProbeMode, over: { baseUrl?: string; token?: string; model?: string } = {}): Promise<MessagesProbeResult> =>
    unwrap(await probeLiteLlmMessages({ ...target(authHeader, over), model: over.model ?? (model as string), mode }) as Probe<MessagesProbeResult>) as MessagesProbeResult;

  try {
    // 2-3: route rẻ, không tốn token
    const modelsBearer = unwrap((await probeLiteLlmModels(target("bearer"))) as Probe<ModelsProbeResult>) as ModelsProbeResult;
    out(modelsLine("bearer", modelsBearer));
    hint(modelsBearer);
    const modelsX = unwrap((await probeLiteLlmModels(target("x-api-key"))) as Probe<ModelsProbeResult>) as ModelsProbeResult;
    out(modelsLine("x-api-key", modelsX));
    hint(modelsX);

    let call: { bearer: Step<MessagesProbeResult>; xApiKey: Step<MessagesProbeResult> };
    let structured: { outputConfig: Step<MessagesProbeResult>; prompt: Step<MessagesProbeResult> };
    let fakeToken: Step<MessagesProbeResult>;
    let authUsed: AuthKind | null = null;

    if (modelsBearer.outcome === "network" && modelsX.outcome === "network") {
      call = { bearer: skip("network"), xApiKey: skip("network") };
      structured = { outputConfig: skip("network"), prompt: skip("network") };
      fakeToken = skip("network");
      out(callLine("bearer", call.bearer));
      out(callLine("x-api-key", call.xApiKey));
      out(structuredLine("output_config", null, structured.outputConfig));
      out(structuredLine("prompt", null, structured.prompt));
      out(cheapLine("fake_token", fakeToken));
      out(cheapLine("bad_url", skip("network")));
    } else {
      if (model === undefined) {
        call = { bearer: skip("model_unset"), xApiKey: skip("model_unset") };
        structured = { outputConfig: skip("model_unset"), prompt: skip("model_unset") };
        out(callLine("bearer", call.bearer));
        out(callLine("x-api-key", call.xApiKey));
      } else {
        call = { bearer: await messages("bearer", "plain"), xApiKey: await messages("x-api-key", "plain") };
        out(callLine("bearer", call.bearer));
        hint(call.bearer as { outcome: string; kind?: NetworkFailureKind });
        out(callLine("x-api-key", call.xApiKey));
        hint(call.xApiKey as { outcome: string; kind?: NetworkFailureKind });
        authUsed = call.bearer.outcome === "ok" ? "bearer" : call.xApiKey.outcome === "ok" ? "x-api-key" : null;
        if (authUsed === null) {
          structured = { outputConfig: skip("no_working_auth"), prompt: skip("no_working_auth") };
        } else {
          structured = { outputConfig: await messages(authUsed, "output_config"), prompt: await messages(authUsed, "prompt") };
        }
      }
      out(structuredLine("output_config", authUsed, structured.outputConfig));
      hint(structured.outputConfig as { outcome: string; kind?: NetworkFailureKind });
      out(structuredLine("prompt", authUsed, structured.prompt));
      hint(structured.prompt as { outcome: string; kind?: NetworkFailureKind });

      // 8-9: lỗi rẻ
      const cheapModel = model ?? LITELLM_CHECK_FALLBACK_MODEL;
      fakeToken = await messages(authUsed === "x-api-key" ? "x-api-key" : "bearer", "plain", { token: LITELLM_CHECK_FAKE_TOKEN, model: cheapModel });
      out(cheapLine("fake_token", fakeToken));
      hint(fakeToken as { outcome: string; kind?: NetworkFailureKind });
      const badUrl = await messages("bearer", "plain", { baseUrl: LITELLM_CHECK_BAD_URL, token: LITELLM_CHECK_FAKE_TOKEN, model: cheapModel });
      out(cheapLine("bad_url", badUrl));
    }

    const verdict = decideLiteLlmCheck({ models: { bearer: modelsBearer, xApiKey: modelsX }, call, structured, fakeToken });
    const warn = [...(verdict.g17 === "fail" ? ["g17=fail"] : []), ...(verdict.authEnforced === "no" ? ["authEnforced=no"] : [])];
    if (warn.length > 0) out(`litellm-check summary WARN ${warn.join(" ")}`);
    out(resultLine(verdict));
    return exitCodeFor(verdict.decision);
  } catch (error) {
    if (error instanceof SdkMissing) {
      out(failLine("sdk_not_installed"));
      return 1;
    }
    throw error;
  }
}

/** Lỗi bất ngờ chỉ in `FAIL internal` (không stack, không message), exit 1. */
export async function runLiteLlmCheckSafely(deps: RunLiteLlmCheckDeps): Promise<number> {
  try {
    return await runLiteLlmCheck(deps);
  } catch {
    deps.stdout.write(`${failLine("internal")}\n`);
    return 1;
  }
}

