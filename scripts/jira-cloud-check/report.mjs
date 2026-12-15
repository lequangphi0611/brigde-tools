// Phần thuần của `pnpm -s jira-cloud-check` (102 D-14): đọc cấu hình từ biến môi trường, gọi **chỉ đọc** các endpoint của D-14 bằng `fetch`
// tiêm vào, và dựng dòng kết quả. Không bao giờ in địa chỉ, host, email, API token, chuỗi Basic, `accountId`, khoá ticket, summary,
// `nextPageToken` hay thân thô: mọi dòng chỉ gồm status, tên khoá + kiểu, số đếm, độ dài, cờ có/không và vài giá trị đã lọc dạng
// (version, deploymentType, `type` của comment). Không ghi gì lên Jira, không ghi file.

export const ENV_NAMES = Object.freeze(["JIRA_BASE_URL", "JIRA_EMAIL", "JIRA_API_TOKEN"]);
export const REQUEST_TIMEOUT_MS = 10_000;
export const MAX_BODY_BYTES = 1024 * 1024;
export const SEARCH_DAYS = 7;
export const Q4_ANSWER = "không kiểm: script không ghi";

const VERSION = /^[0-9A-Za-z.\-]{1,40}$/;
const WORD = /^[A-Za-z]{1,20}$/;
const KEY_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,40}$/;
const ACCOUNT_ID = /^[A-Za-z0-9:_-]{1,128}$/; // = isJiraAccountId của app (domain/jira-identity.ts)
const ISSUE_KEY = /^[A-Za-z][A-Za-z0-9_]*-[0-9]{1,12}$/;
const MAX_KEYS = 30;
const EMAIL_FORBIDDEN = /[\s\u0000-\u001f\u007f-\u009f\p{Cf}\p{Z}:]/u;
const TOKEN = /^[\x21-\x7e]{8,512}$/;

/** Địa chỉ gốc: `https:`, không user:pass, query, fragment, `/rest/`; bỏ `/` cuối. Sai → `null`. */
export function parseBaseUrl(raw) {
  const s = (raw ?? "").trim();
  if (s === "" || s.includes("?") || s.includes("#")) return null;
  let u;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username !== "" || u.password !== "" || u.search !== "" || u.hash !== "") return null;
  if (`${u.pathname}/`.toLowerCase().includes("/rest/")) return null;
  return `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
}

/** Email tài khoản Atlassian: luật `parseJiraEmail` của app (3–254 ký tự, đúng một `@`, không khoảng trắng/điều khiển/`:`). */
export function parseEmail(raw) {
  const e = (raw ?? "").trim();
  const length = [...e].length;
  if (length < 3 || length > 254 || EMAIL_FORBIDDEN.test(e)) return null;
  const parts = e.split("@");
  return parts.length === 2 && parts[0] !== "" && parts[1] !== "" ? e : null;
}

/** API token: luật `parseJiraApiToken` của app (8–512 ký tự ASCII 0x21–0x7E sau trim). */
export function parseApiToken(raw) {
  const t = (raw ?? "").trim();
  return TOKEN.test(t) ? t : null;
}

/** Cấu hình **chỉ** từ ba biến môi trường. Thiếu/sai → danh sách `{ name, problem }` (không bao giờ kèm giá trị). */
export function readConfig(env) {
  const problems = [];
  const value = (name) => {
    const v = env[name];
    if (typeof v !== "string" || v.trim() === "") problems.push({ name, problem: "missing" });
    return typeof v === "string" ? v : "";
  };
  const rawBase = value("JIRA_BASE_URL");
  const rawEmail = value("JIRA_EMAIL");
  const rawToken = value("JIRA_API_TOKEN");
  const missing = new Set(problems.map((p) => p.name));
  const baseUrl = parseBaseUrl(rawBase);
  const email = parseEmail(rawEmail);
  const apiToken = parseApiToken(rawToken);
  if (!missing.has("JIRA_BASE_URL") && baseUrl === null) problems.push({ name: "JIRA_BASE_URL", problem: "invalid" });
  if (!missing.has("JIRA_EMAIL") && email === null) problems.push({ name: "JIRA_EMAIL", problem: "invalid" });
  if (!missing.has("JIRA_API_TOKEN") && apiToken === null) problems.push({ name: "JIRA_API_TOKEN", problem: "invalid" });
  if (problems.length > 0) {
    problems.sort((a, b) => ENV_NAMES.indexOf(a.name) - ENV_NAMES.indexOf(b.name));
    return { ok: false, problems };
  }
  return { ok: true, config: { baseUrl, email, apiToken } };
}

/** Dòng báo lỗi cấu hình: chỉ tên biến và lý do. */
export function configProblemLines(problems) {
  const why = { missing: "thiếu", invalid: "sai dạng" };
  return [
    ...problems.map((p) => `${p.name}: ${why[p.problem]}`),
    "Đặt JIRA_BASE_URL (https://<site>.atlassian.net), JIRA_EMAIL (email tài khoản Atlassian), JIRA_API_TOKEN rồi chạy lại.",
  ];
}

const isoDay = (d) => d.toISOString().slice(0, 10);

/** JQL cố định của D-14: worklog của chính mình trong 7 ngày gần nhất (UTC). */
export function searchJql(now) {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const from = new Date(today.getTime() - SEARCH_DAYS * 86_400_000);
  return `worklogAuthor = currentUser() AND worklogDate >= "${isoDay(from)}" AND worklogDate <= "${isoDay(today)}"`;
}

const basicOf = (email, apiToken) => `Basic ${Buffer.from(`${email}:${apiToken}`, "utf8").toString("base64")}`;

async function readLimited(res) {
  const declared = Number(res.headers?.get?.("content-length") ?? NaN);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    await res.body?.cancel?.().catch(() => {});
    return { tooLarge: true };
  }
  if (!res.body || typeof res.body.getReader !== "function") {
    const text = await res.text();
    return Buffer.byteLength(text, "utf8") > MAX_BODY_BYTES ? { tooLarge: true } : { text };
  }
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => {});
      return { tooLarge: true };
    }
    chunks.push(value);
  }
  return { text: Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf8") };
}

/**
 * Một request: `redirect: "manual"`, `credentials: "omit"`, timeout 10 giây (cả lúc đọc thân), thân ≤ 1 MiB, không retry.
 * Kết quả: `{ status, json? , body: "json"|"not_json"|"too_large"|"skipped" }` hoặc `{ error: "timeout"|"network" }`. Không giữ header nào.
 */
export async function send(fetchImpl, url, init, { readBody = true } = {}) {
  try {
    const res = await fetchImpl(url, { ...init, redirect: "manual", credentials: "omit", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    const status = res.status;
    if (!readBody || (status >= 300 && status < 400)) {
      await res.body?.cancel?.().catch(() => {});
      return { status, body: "skipped" };
    }
    const read = await readLimited(res);
    if (read.tooLarge) return { status, body: "too_large" };
    try {
      return { status, body: "json", json: JSON.parse(read.text) };
    } catch {
      return { status, body: "not_json" };
    }
  } catch (e) {
    const name = e && typeof e === "object" ? e.name : "";
    return { error: name === "TimeoutError" || name === "AbortError" ? "timeout" : "network" };
  }
}

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const typeOf = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);

/** Tên khoá + kiểu của một object (không giá trị); tên khoá lạ dạng in `?`; tối đa 30 khoá. */
export function shapeOf(v) {
  if (!isObject(v)) return `(${typeOf(v)})`;
  const keys = Object.keys(v);
  const shown = keys.slice(0, MAX_KEYS).map((k) => `${KEY_NAME.test(k) ? k : "?"}:${typeOf(v[k])}`);
  if (keys.length > MAX_KEYS) shown.push(`… (+${keys.length - MAX_KEYS})`);
  return shown.length === 0 ? "(object rỗng)" : shown.join(", ");
}

/** Tên khoá (không kiểu) của một object; không phải object → `(kiểu)`. */
export function keyNamesOf(v) {
  if (!isObject(v)) return `(${typeOf(v)})`;
  const keys = Object.keys(v);
  const shown = keys.slice(0, MAX_KEYS).map((k) => (KEY_NAME.test(k) ? k : "?"));
  if (keys.length > MAX_KEYS) shown.push(`… (+${keys.length - MAX_KEYS})`);
  return shown.length === 0 ? "(object rỗng)" : shown.join(", ");
}

const statusText = (r) => (r.error ? `lỗi mạng (${r.error})` : `HTTP ${r.status}`);
const bodyNote = (r) => (r.body === "not_json" ? "thân không phải JSON" : r.body === "too_large" ? "thân quá 1 MiB" : null);
const ok2xx = (r) => !r.error && r.status >= 200 && r.status < 300;
const versionText = (v) => (typeof v !== "string" ? `(${typeOf(v)})` : VERSION.test(v) ? v : `(dạng lạ, ${[...v].length} ký tự)`);
const wordText = (v) => (typeof v !== "string" ? `(${typeOf(v)})` : WORD.test(v) ? v : `(dạng lạ, ${[...v].length} ký tự)`);
const yesNo = (b) => (b ? "có" : "không");

/** Dạng `accountId` (không giá trị): có không, độ dài, có `:` không, khớp `isJiraAccountId` không. */
export function accountIdShape(v) {
  if (v === undefined) return "không có";
  if (typeof v !== "string") return `có, kiểu ${typeOf(v)}`;
  return `có, ${[...v].length} ký tự, ${v.includes(":") ? "có" : "không có"} ":", ${ACCOUNT_ID.test(v) ? "khớp" : "không khớp"} isJiraAccountId`;
}

function responseLines(r) {
  const lines = [];
  const note = bodyNote(r);
  if (note) lines.push(`    ${note}`);
  return lines;
}

/**
 * Chạy đúng các request của D-14, tuần tự, mỗi request một lần. Trả `{ lines, answers }`; `lines` là toàn bộ đầu ra (đã kèm bảng).
 * `fetchImpl` tiêm vào (test không mạng); `now` cho JQL.
 */
export async function runChecks({ config, fetchImpl, now }) {
  const { baseUrl, email, apiToken } = config;
  const auth = basicOf(email, apiToken);
  const jsonHeaders = { Accept: "application/json" };
  const authHeaders = { ...jsonHeaders, Authorization: auth };
  const lines = ["Jira Cloud check (chỉ đọc). Không in địa chỉ, email, token, accountId, khoá ticket hay nội dung.", ""];
  const facts = {};
  const sensitive = []; // giá trị đọc từ Jira không bao giờ in (accountId, nextPageToken, summary): lưới an toàn cuối
  const remember = (v) => {
    if (typeof v === "string") sensitive.push(v);
  };

  // 1. serverInfo ẩn danh, v2 rồi v3.
  lines.push("[1] serverInfo (ẩn danh)");
  for (const v of ["2", "3"]) {
    const r = await send(fetchImpl, `${baseUrl}/rest/api/${v}/serverInfo`, { method: "GET", headers: jsonHeaders });
    facts[`serverInfo${v}`] = r;
    lines.push(`  GET /rest/api/${v}/serverInfo: ${statusText(r)}`, ...responseLines(r));
    if (r.body === "json") {
      lines.push(`    khoá: ${shapeOf(r.json)}`);
      if (isObject(r.json)) lines.push(`    deploymentType: ${wordText(r.json.deploymentType)}; version: ${versionText(r.json.version)}`);
    }
  }

  // 2. myself bằng Basic, v3 rồi v2.
  lines.push("", "[2] myself (email + API token)");
  for (const v of ["3", "2"]) {
    const r = await send(fetchImpl, `${baseUrl}/rest/api/${v}/myself`, { method: "GET", headers: authHeaders });
    facts[`myself${v}`] = r;
    lines.push(`  GET /rest/api/${v}/myself: ${statusText(r)}`, ...responseLines(r));
    if (r.body === "json") {
      lines.push(`    khoá: ${shapeOf(r.json)}`);
      if (isObject(r.json)) {
        remember(r.json.accountId);
        remember(r.json.emailAddress);
        lines.push(`    key: ${yesNo("key" in r.json)}; name: ${yesNo("name" in r.json)}; accountId: ${accountIdShape(r.json.accountId)}`);
      }
    }
  }

  // 3. search/jql v3: có fields rồi không fields.
  lines.push("", `[3] POST /rest/api/3/search/jql (worklog của bạn, ${SEARCH_DAYS} ngày gần nhất, maxResults 2)`);
  const jql = searchJql(now);
  let firstIssueKey = null;
  for (const withFields of [true, false]) {
    const body = withFields ? { jql, maxResults: 2, fields: ["summary"] } : { jql, maxResults: 2 };
    const r = await send(fetchImpl, `${baseUrl}/rest/api/3/search/jql`, {
      method: "POST",
      headers: { ...authHeaders, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    facts[withFields ? "searchFields" : "searchNoFields"] = r;
    lines.push(`  ${withFields ? 'có fields ["summary"]' : "không gửi fields"}: ${statusText(r)}`, ...responseLines(r));
    if (r.body !== "json") continue;
    lines.push(`    khoá: ${shapeOf(r.json)}`);
    if (!isObject(r.json)) continue;
    const j = r.json;
    const token = j.nextPageToken;
    remember(token);
    const tokenText = token === undefined ? "không" : typeof token === "string" ? `có (${[...token].length} ký tự)` : `có, kiểu ${typeOf(token)}`;
    const issues = Array.isArray(j.issues) ? j.issues : null;
    lines.push(`    isLast: ${typeof j.isLast === "boolean" ? String(j.isLast) : `(${typeOf(j.isLast)})`}; nextPageToken: ${tokenText}; số issue: ${issues ? issues.length : `(${typeOf(j.issues)})`}`);
    const first = issues?.[0];
    if (first !== undefined) {
      if (isObject(first)) {
        remember(first.key);
        if (isObject(first.fields)) remember(first.fields.summary);
      }
      lines.push(`    issue đầu: ${keyNamesOf(first)}`);
      if (isObject(first)) lines.push(`    fields của issue đầu: ${"fields" in first ? keyNamesOf(first.fields) : "không có"}`);
      if (firstIssueKey === null && isObject(first) && typeof first.key === "string" && ISSUE_KEY.test(first.key)) firstIssueKey = first.key;
    }
    if (!withFields) facts.searchNoFieldsHasFields = isObject(first) ? "fields" in first : null;
    if (withFields) {
      facts.isLast = typeof j.isLast === "boolean";
      facts.nextPageToken = token !== undefined;
    }
  }

  // 4. search v2: chỉ status.
  lines.push("", "[4] GET /rest/api/2/search (maxResults 1)");
  const v2 = await send(fetchImpl, `${baseUrl}/rest/api/2/search?jql=${encodeURIComponent(jql)}&maxResults=1`, { method: "GET", headers: authHeaders }, { readBody: false });
  facts.search2 = v2;
  lines.push(`  ${statusText(v2)}`);

  // 5. worklog của issue đầu (nếu có).
  lines.push("", "[5] GET /rest/api/3/issue/<issue đầu>/worklog (startAt 0, maxResults 1)");
  if (firstIssueKey === null) {
    lines.push("  bỏ qua: bước 3 không có issue (log một worklog nhỏ trong 7 ngày gần nhất rồi chạy lại để kiểm mục này)");
  } else {
    const r = await send(fetchImpl, `${baseUrl}/rest/api/3/issue/${encodeURIComponent(firstIssueKey)}/worklog?startAt=0&maxResults=1`, { method: "GET", headers: authHeaders });
    lines.push(`  ${statusText(r)}`, ...responseLines(r));
    if (r.body === "json") {
      lines.push(`    khoá: ${shapeOf(r.json)}`);
      const w = isObject(r.json) && Array.isArray(r.json.worklogs) ? r.json.worklogs[0] : undefined;
      if (w !== undefined) {
        lines.push(`    worklog đầu: ${keyNamesOf(w)}`);
        if (isObject(w)) {
          if (isObject(w.author)) remember(w.author.accountId);
          lines.push(`    author: ${"author" in w ? keyNamesOf(w.author) : "không có"}`);
          const c = w.comment;
          const cText = c === undefined ? "không có" : isObject(c) ? `object, type ${wordText(c.type)}` : typeOf(c);
          lines.push(`    comment: ${cText}`);
          if (isObject(w.author)) lines.push(`    author.accountId: ${accountIdShape(w.author.accountId)}`);
        }
      }
    }
  }

  const answers = answersOf(facts);
  lines.push("", "Trả lời câu hỏi mở (dán phần dưới đây vào thread):", ...answerTable(answers));
  return { lines: lines.map((l) => scrub(l, config, sensitive)), answers };
}

function serverInfoAnswer(f) {
  const cloud = (r) => ok2xx(r) && r.body === "json" && isObject(r.json) && r.json.deploymentType === "Cloud";
  if (cloud(f.serverInfo2)) return "có: /rest/api/2/serverInfo trả deploymentType Cloud";
  if (cloud(f.serverInfo3)) return "chỉ v3: /rest/api/3/serverInfo trả deploymentType Cloud (v2 không); admin chọn loại bằng tay";
  return `không: v2 ${statusText(f.serverInfo2)}, v3 ${statusText(f.serverInfo3)}; admin chọn loại bằng tay`;
}

/** Bốn câu hỏi mở của user (102): lấy từ kết quả các bước, chỉ status/cờ. */
export function answersOf(f) {
  const q3 = ok2xx(f.searchFields)
    ? `có: HTTP ${f.searchFields.status}; isLast ${yesNo(f.isLast)}; nextPageToken ${yesNo(f.nextPageToken)}; không gửi fields → issue ${
        f.searchNoFieldsHasFields === null || f.searchNoFieldsHasFields === undefined ? "(không có issue để xem)" : f.searchNoFieldsHasFields ? "có fields" : "không có fields"
      }`
    : `không: ${statusText(f.searchFields)}`;
  return [
    { q: "Q1", question: "Kiểm tra máy chủ nhận ra Jira Cloud?", answer: serverInfoAnswer(f) },
    { q: "Q2", question: "REST v2 còn dùng được trên Cloud?", answer: `myself v3 ${statusText(f.myself3)}, myself v2 ${statusText(f.myself2)}, search v2 ${statusText(f.search2)}` },
    { q: "Q3", question: "POST /rest/api/3/search/jql dùng được?", answer: q3 },
    { q: "Q4", question: "POST worklog có nhận ADF không?", answer: Q4_ANSWER },
  ];
}

export function answerTable(answers) {
  return ["| # | Câu hỏi | Trả lời |", "|---|---|---|", ...answers.map((a) => `| ${a.q} | ${a.question} | ${a.answer} |`)];
}

/** Lưới an toàn cuối: dòng nào lỡ chứa một giá trị bí mật/định danh thì thay cả dòng. */
function scrub(line, config, sensitive) {
  let host = "";
  try {
    host = new URL(config.baseUrl).host;
  } catch {}
  const secrets = [config.baseUrl, host, config.email, config.apiToken, basicOf(config.email, config.apiToken).slice(6), ...sensitive].filter(
    (s) => typeof s === "string" && s.length >= 4,
  );
  return secrets.some((s) => line.includes(s)) ? "  (dòng bị ẩn vì có thể chứa thông tin nhạy cảm)" : line;
}
