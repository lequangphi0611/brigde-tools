import type { JiraBaseUrl, JiraCallOptions, JiraGateway, JiraPat, JiraServerProbe, JiraWhoAmI } from "../../../../shared/ports/jira-gateway.port.ts";
import { isJiraVersion, versionNumbersOf } from "../../domain/jira-server-check.ts";
import { classifyJiraNetworkError } from "./jira-network-error.ts";

/** Đọc tối đa 64 KiB thân response (088 D-4); dài hơn → `not_jira`. */
export const JIRA_MAX_BODY_BYTES = 64 * 1024;
const SERVER_INFO_PATH = "/rest/api/2/serverInfo";
const DEPLOYMENT_TYPE_MAX_LENGTH = 20;

export type JiraFetch = (input: string, init: RequestInit) => Promise<Response>;

export interface HttpJiraGatewayOptions {
  /** Chỉ test tiêm; mặc định `globalThis.fetch`. */
  readonly fetch?: JiraFetch;
}

/** Thân response tối đa `max` byte; dài hơn → `null` (huỷ đọc). Lỗi đọc (timeout, mất kết nối) ném ra. */
async function readLimited(res: Response, max: number): Promise<string | null> {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) {
    await res.body?.cancel().catch(() => {});
    return null;
  }
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

const isVersionNumbers = (v: unknown): v is number[] => Array.isArray(v) && v.length > 0 && v.every((n) => Number.isSafeInteger(n) && (n as number) >= 0);

/** 2xx: JSON có `version` đúng dạng → `ok`; còn lại `not_jira`. Không giữ trường nào khác của thân. */
function serverInfoOf(text: string): JiraServerProbe {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return { kind: "not_jira" };
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) return { kind: "not_jira" };
  const { version, versionNumbers, deploymentType } = body as Record<string, unknown>;
  if (typeof version !== "string" || !isJiraVersion(version)) return { kind: "not_jira" };
  return {
    kind: "ok",
    version,
    versionNumbers: isVersionNumbers(versionNumbers) ? [...versionNumbers] : versionNumbersOf(version),
    deploymentType: typeof deploymentType === "string" && deploymentType.length <= DEPLOYMENT_TYPE_MAX_LENGTH ? deploymentType : null,
  };
}

/**
 * Adapter thật của `JiraGateway` (088 D-4, ADR-0044): `fetch` của Node, `Accept: application/json`, không `Authorization`/cookie,
 * `redirect: "manual"` (3xx là kết quả, không đi theo), không retry, timeout (`AbortSignal.timeout` + signal của người gọi) cho cả
 * kết nối lẫn đọc thân, thân tối đa 64 KiB. URL = địa chỉ đã kiểm + đường dẫn cố định (khoá origin). Không ném; kết quả không mang
 * URL, host, thân response hay `message` lỗi. Chỉ `composition-root.ts` dựng.
 */
export class HttpJiraGateway implements JiraGateway {
  constructor(private readonly options: HttpJiraGatewayOptions = {}) {}

  async checkServer(baseUrl: JiraBaseUrl, opts: JiraCallOptions): Promise<JiraServerProbe> {
    const url = new URL(`${baseUrl}${SERVER_INFO_PATH}`);
    if (url.origin !== new URL(baseUrl).origin) return { kind: "unreachable", reason: "network" }; // không thể xảy ra với địa chỉ đã kiểm
    const timeout = AbortSignal.timeout(opts.timeoutMs);
    const signal = opts.signal ? AbortSignal.any([timeout, opts.signal]) : timeout;
    const fetchImpl: JiraFetch = this.options.fetch ?? ((input, init) => globalThis.fetch(input, init));
    try {
      const res = await fetchImpl(url.href, { method: "GET", headers: { accept: "application/json" }, redirect: "manual", credentials: "omit", signal });
      const status = res.status;
      if (status >= 200 && status < 300) {
        const text = await readLimited(res, JIRA_MAX_BODY_BYTES);
        return text === null ? { kind: "not_jira" } : serverInfoOf(text);
      }
      await res.body?.cancel().catch(() => {});
      if (status >= 300 && status < 400) return { kind: "redirect", status };
      if (status === 401 || status === 403) return { kind: "auth_required", status };
      return { kind: "http", status };
    } catch (error) {
      return { kind: "unreachable", reason: classifyJiraNetworkError(error) };
    }
  }

  /** Tạm (089 bước 2): chưa gửi request nào, token không rời process. Bước 3 cài `GET /rest/api/2/myself`. */
  async whoAmI(_baseUrl: JiraBaseUrl, _token: JiraPat, _opts: JiraCallOptions): Promise<JiraWhoAmI> {
    return { kind: "unreachable", reason: "network" };
  }
}
