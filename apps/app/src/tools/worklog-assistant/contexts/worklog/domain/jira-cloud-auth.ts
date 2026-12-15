import type { JiraApiToken, JiraEmail, JiraPat } from "../../../shared/ports/jira-gateway.port.ts";
import { maskJiraPat, parseJiraPat } from "./jira-pat.ts";

export type ParsedJiraEmail = { readonly ok: true; readonly email: JiraEmail } | { readonly ok: false };
export type ParsedJiraApiToken = { readonly ok: true; readonly apiToken: JiraApiToken } | { readonly ok: false };

const EMAIL_MIN_LENGTH = 3;
const EMAIL_MAX_LENGTH = 254;
/**
 * Ký tự cấm trong email (102 D-4): khoảng trắng (mọi loại, kể cả Unicode), điều khiển C0/C1, định dạng Unicode (Cf: đảo chiều,
 * zero-width) và `:` (phá cặp `email:apiToken` của HTTP Basic).
 */
const EMAIL_FORBIDDEN = /[\s\u0000-\u001f\u007f-\u009f\p{Cf}\p{Z}:]/u;

/**
 * Kiểm email tài khoản Atlassian (102 D-4): bỏ khoảng trắng đầu/cuối; 3–254 ký tự (code point); đúng **một** `@`, phần trước và sau không
 * rỗng; không khoảng trắng, không ký tự điều khiển/định dạng, không `:`. Không đổi hoa thường, không đoán thêm định dạng. Thuần; không bao giờ
 * đưa giá trị vào lỗi.
 */
export function parseJiraEmail(raw: string): ParsedJiraEmail {
  const e = raw.trim();
  const length = [...e].length;
  if (length < EMAIL_MIN_LENGTH || length > EMAIL_MAX_LENGTH || EMAIL_FORBIDDEN.test(e)) return { ok: false };
  const parts = e.split("@");
  if (parts.length !== 2 || parts[0] === "" || parts[1] === "") return { ok: false };
  return { ok: true, email: e as JiraEmail };
}

/** Kiểm API token Jira Cloud (102 D-4): cùng luật `parseJiraPat` (trim, 8–512 ký tự ASCII 0x21–0x7E). Thuần; không đưa token vào lỗi. */
export function parseJiraApiToken(raw: string): ParsedJiraApiToken {
  const p = parseJiraPat(raw);
  return p.ok ? { ok: true, apiToken: p.token as string as JiraApiToken } : { ok: false };
}

/** Dạng che API token (102 D-4): luật `maskJiraPat` (`…` + 4 ký tự cuối khi ≥ 16 ký tự). Email không bao giờ che hay hiện. */
export function maskJiraApiToken(apiToken: JiraApiToken): string {
  return maskJiraPat(apiToken as string as JiraPat);
}

/** Bản rõ của gói niêm phong Cloud (102 D-5): email + API token của một người. Chỉ sống trong bộ nhớ một lời gọi. */
export interface JiraCloudSecret {
  readonly email: JiraEmail;
  readonly apiToken: JiraApiToken;
}

/** Bản rõ niêm phong của thông tin đăng nhập Cloud (102 D-5): JSON đúng hai khoá chuỗi `{"email":"…","apiToken":"…"}`. Thuần. */
export function encodeJiraCloudSecret(secret: JiraCloudSecret): string {
  return JSON.stringify({ email: secret.email, apiToken: secret.apiToken });
}

/**
 * Giải bản rõ gói Cloud (102 D-5): JSON object đúng hai khoá `email`, `apiToken` (chuỗi), mỗi giá trị qua `parseJiraEmail`/`parseJiraApiToken`
 * **và** đã ở dạng chuẩn (không khoảng trắng thừa); JSON hỏng, thiếu/thừa khoá, kiểu sai, giá trị sai → `null` (người gọi coi như mở thất
 * bại). Thuần; không đưa giá trị vào lỗi.
 */
export function decodeJiraCloudSecret(plain: string): JiraCloudSecret | null {
  let body: unknown;
  try {
    body = JSON.parse(plain);
  } catch {
    return null;
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) return null;
  const keys = Object.keys(body).sort();
  if (keys.length !== 2 || keys[0] !== "apiToken" || keys[1] !== "email") return null;
  const { email, apiToken } = body as Record<string, unknown>;
  if (typeof email !== "string" || typeof apiToken !== "string") return null;
  const e = parseJiraEmail(email);
  const t = parseJiraApiToken(apiToken);
  if (!e.ok || !t.ok || e.email !== email || t.apiToken !== apiToken) return null;
  return { email: e.email, apiToken: t.apiToken };
}
