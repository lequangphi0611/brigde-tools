import type { JiraBaseUrl, JiraCallOptions, JiraGateway, JiraPat, JiraServerProbe, JiraUnreachableReason, JiraWhoAmI, JiraWorklogRead, JqlWindow } from "../../../../shared/ports/jira-gateway.port.ts";
import { jiraIdentityOf } from "../../domain/jira-identity.ts";
import { isJiraVersion, versionNumbersOf } from "../../domain/jira-server-check.ts";
import { classifyJiraNetworkError } from "./jira-network-error.ts";

/** Đọc tối đa 64 KiB thân response (088 D-4); dài hơn → `not_jira`. */
export const JIRA_MAX_BODY_BYTES = 64 * 1024;
const SERVER_INFO_PATH = "/rest/api/2/serverInfo";
const MYSELF_PATH = "/rest/api/2/myself";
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

/** 2xx của `myself`: JSON object có `key`, `name` đúng dạng → `ok`; còn lại `not_jira`. Chỉ giữ `key`, `name`, `displayName`. */
function myselfOf(text: string): JiraWhoAmI {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return { kind: "not_jira" };
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) return { kind: "not_jira" };
  const identity = jiraIdentityOf(body as Record<string, unknown>);
  return identity ? { kind: "ok", identity } : { kind: "not_jira" };
}

/** Cách một endpoint diễn giải response: thân 2xx (≤ 64 KiB), thân quá lớn, mã khác 2xx (thân bị bỏ, không đọc), lỗi mạng. */
type Classify<T> = { readonly ok: (text: string) => T; readonly status: (status: number) => T; readonly unreachable: (reason: JiraUnreachableReason) => T; readonly tooBig: T };

/**
 * Adapter thật của `JiraGateway` (088 D-4, 089 D-2, ADR-0044): `fetch` của Node, `Accept: application/json`, `redirect: "manual"` (3xx là
 * kết quả, không đi theo: `Authorization` không bao giờ rời origin), `credentials: "omit"`, không cookie, không retry, timeout
 * (`AbortSignal.timeout` + signal của người gọi) cho cả kết nối lẫn đọc thân, thân tối đa 64 KiB. URL = địa chỉ đã kiểm + đường dẫn cố
 * định (khoá origin). `checkServer` không xác thực; `whoAmI` thêm `Authorization: Bearer <PAT>`. Không ném; kết quả không mang token, URL,
 * host, thân response hay `message` lỗi. Chỉ `composition-root.ts` dựng.
 */
export class HttpJiraGateway implements JiraGateway {
  constructor(private readonly options: HttpJiraGatewayOptions = {}) {}

  checkServer(baseUrl: JiraBaseUrl, opts: JiraCallOptions): Promise<JiraServerProbe> {
    return this.get<JiraServerProbe>(baseUrl, SERVER_INFO_PATH, {}, opts, {
      ok: serverInfoOf,
      tooBig: { kind: "not_jira" },
      status: (status) => (status >= 300 && status < 400 ? { kind: "redirect", status } : status === 401 || status === 403 ? { kind: "auth_required", status } : { kind: "http", status }),
      unreachable: (reason) => ({ kind: "unreachable", reason }),
    });
  }

  whoAmI(baseUrl: JiraBaseUrl, token: JiraPat, opts: JiraCallOptions): Promise<JiraWhoAmI> {
    return this.get<JiraWhoAmI>(baseUrl, MYSELF_PATH, { authorization: `Bearer ${token}` }, opts, {
      ok: myselfOf,
      tooBig: { kind: "not_jira" },
      status: (status) =>
        status >= 300 && status < 400
          ? { kind: "redirect", status }
          : status === 401
            ? { kind: "unauthorized" }
            : status === 403
              ? { kind: "forbidden" }
              : { kind: "http", status },
      unreachable: (reason) => ({ kind: "unreachable", reason }),
    });
  }

  /** 090: bước 3 của kế hoạch thay bằng search + worklog từng ticket. Tạm thời không gửi request nào. */
  async listWorklogs(_baseUrl: JiraBaseUrl, _token: JiraPat, _window: JqlWindow, _opts: JiraCallOptions): Promise<JiraWorklogRead> {
    return { kind: "unreachable", reason: "network", requests: 0 };
  }

  /** Đúng một `GET <baseUrl><path>` (khung chung của mọi endpoint, ADR-0044). Header thêm chỉ là `authorization` của `whoAmI`. */
  private async get<T>(baseUrl: JiraBaseUrl, path: string, extra: { readonly authorization?: string }, opts: JiraCallOptions, classify: Classify<T>): Promise<T> {
    const url = new URL(`${baseUrl}${path}`);
    if (url.origin !== new URL(baseUrl).origin) return classify.unreachable("network"); // không thể xảy ra với địa chỉ đã kiểm
    const timeout = AbortSignal.timeout(opts.timeoutMs);
    const signal = opts.signal ? AbortSignal.any([timeout, opts.signal]) : timeout;
    const fetchImpl: JiraFetch = this.options.fetch ?? ((input, init) => globalThis.fetch(input, init));
    try {
      const headers: Record<string, string> = { accept: "application/json", ...extra };
      const res = await fetchImpl(url.href, { method: "GET", headers, redirect: "manual", credentials: "omit", signal });
      const status = res.status;
      if (status >= 200 && status < 300) {
        const text = await readLimited(res, JIRA_MAX_BODY_BYTES);
        return text === null ? classify.tooBig : classify.ok(text);
      }
      await res.body?.cancel().catch(() => {});
      return classify.status(status);
    } catch (error) {
      return classify.unreachable(classifyJiraNetworkError(error));
    }
  }
}
