import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseJiraApiToken, parseJiraEmail } from "../../apps/app/src/tools/worklog-assistant/contexts/worklog/domain/jira-cloud-auth.ts";
import { isJiraAccountId } from "../../apps/app/src/tools/worklog-assistant/contexts/worklog/domain/jira-identity.ts";
// @ts-expect-error — module .mjs không có khai báo kiểu
import * as r from "./report.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));

const BASE = "https://acme-secret-site.atlassian.net";
const HOST = "acme-secret-site.atlassian.net";
const EMAIL = "mai.nguyen@acme-mail.test";
const TOKEN = "ATATT3xFfGF0-secret-api-token-value";
const BASIC = Buffer.from(`${EMAIL}:${TOKEN}`).toString("base64");
const ACCOUNT_ID = "712020:5f1c9a2e-aaaa-bbbb-cccc-0123456789ab";
const ISSUE_KEY = "SECRETPROJ-4711";
const SUMMARY = "Tóm tắt ticket bí mật";
const PAGE_TOKEN = "CAEaAggBIhRzZWNyZXQtbmV4dC1wYWdlLXRva2Vu";
const LOCATION = "https://login-secret.example.test/redirect-target";
const NOW = new Date("2026-12-15T03:00:00.000Z");
const CONFIG = { baseUrl: BASE, email: EMAIL, apiToken: TOKEN };

interface Call {
  readonly url: string;
  readonly method: string;
  readonly redirect: unknown;
  readonly credentials: unknown;
  readonly auth: string | null;
  readonly body: unknown;
}

type Reply = { status: number; json?: unknown; text?: string; headers?: Record<string, string> } | "network";

/** fetch giả: trả lời theo "METHOD path" (không host), ghi lại mọi lời gọi. */
function fakeFetch(replies: Record<string, Reply>) {
  const calls: Call[] = [];
  const fetchImpl = async (url: string, init: RequestInit & { headers: Record<string, string> }) => {
    const u = new URL(url);
    const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ url, method: init.method ?? "GET", redirect: init.redirect, credentials: init.credentials, auth: init.headers.Authorization ?? null, body });
    const key = `${init.method ?? "GET"} ${u.pathname}${body && !("fields" in body) ? " nofields" : ""}`;
    const reply = replies[key];
    if (reply === "network") throw new TypeError(`fetch failed: ${HOST}`);
    if (!reply) return new Response("{}", { status: 404 });
    const text = reply.text ?? JSON.stringify(reply.json);
    return new Response(reply.status >= 300 && reply.status < 400 ? null : text, { status: reply.status, headers: reply.headers });
  };
  return { calls, fetchImpl };
}

const CLOUD_REPLIES: Record<string, Reply> = {
  "GET /rest/api/2/serverInfo": { status: 200, json: { baseUrl: BASE, version: "1001.0.0-SNAPSHOT", deploymentType: "Cloud", serverTitle: "Acme Secret Jira" } },
  "GET /rest/api/3/serverInfo": { status: 200, json: { baseUrl: BASE, version: "1001.0.0-SNAPSHOT", deploymentType: "Cloud" } },
  "GET /rest/api/3/myself": { status: 200, json: { self: `${BASE}/rest/api/3/user?accountId=${ACCOUNT_ID}`, accountId: ACCOUNT_ID, emailAddress: EMAIL, displayName: "Mai Nguyễn", active: true } },
  "GET /rest/api/2/myself": { status: 200, json: { accountId: ACCOUNT_ID, emailAddress: EMAIL, displayName: "Mai Nguyễn" } },
  "POST /rest/api/3/search/jql": {
    status: 200,
    json: { issues: [{ id: "10001", key: ISSUE_KEY, fields: { summary: SUMMARY } }, { id: "10002", key: "SECRETPROJ-4712", fields: { summary: "x" } }], nextPageToken: PAGE_TOKEN, isLast: false },
  },
  "POST /rest/api/3/search/jql nofields": { status: 200, json: { issues: [{ id: "10001" }], isLast: true } },
  "GET /rest/api/2/search": { status: 410, json: { errorMessages: ["The requested API has been removed."] } },
  [`GET /rest/api/3/issue/${ISSUE_KEY}/worklog`]: {
    status: 200,
    json: {
      startAt: 0,
      maxResults: 1,
      total: 3,
      worklogs: [{ id: "1", author: { accountId: ACCOUNT_ID, displayName: "Mai Nguyễn", emailAddress: EMAIL }, comment: { type: "doc", version: 1, content: [] }, started: "2026-12-14T09:00:00.000+0700", timeSpentSeconds: 3600 }],
    },
  },
};

const FORBIDDEN = [BASE, HOST, EMAIL, TOKEN, BASIC, ACCOUNT_ID, ISSUE_KEY, SUMMARY, PAGE_TOKEN, LOCATION, "Acme Secret Jira", "Mai Nguyễn", "acme"];

describe("102 AC-14 cấu hình chỉ từ ba biến môi trường", () => {
  it("đủ và đúng → config chuẩn hoá (bỏ / cuối)", () => {
    expect(r.readConfig({ JIRA_BASE_URL: ` ${BASE}/ `, JIRA_EMAIL: ` ${EMAIL} `, JIRA_API_TOKEN: TOKEN })).toEqual({ ok: true, config: CONFIG });
  });

  it("thiếu/sai → tên biến theo thứ tự, không bao giờ giá trị", () => {
    const bad = r.readConfig({ JIRA_BASE_URL: "http://acme-secret-site.atlassian.net", JIRA_EMAIL: "  ", JIRA_API_TOKEN: "short" });
    expect(bad).toEqual({
      ok: false,
      problems: [
        { name: "JIRA_BASE_URL", problem: "invalid" },
        { name: "JIRA_EMAIL", problem: "missing" },
        { name: "JIRA_API_TOKEN", problem: "invalid" },
      ],
    });
    const lines: string[] = r.configProblemLines(bad.problems);
    expect(lines.slice(0, 3)).toEqual(["JIRA_BASE_URL: sai dạng", "JIRA_EMAIL: thiếu", "JIRA_API_TOKEN: sai dạng"]);
    expect(lines.join("\n")).not.toContain("acme-secret-site");
    expect(r.readConfig({}).problems.map((p: { name: string }) => p.name)).toEqual(["JIRA_BASE_URL", "JIRA_EMAIL", "JIRA_API_TOKEN"]);
  });

  it("địa chỉ: chỉ https, không user:pass, query, fragment, /rest/", () => {
    for (const bad of ["http://a.atlassian.net", "https://u:p@a.atlassian.net", "https://a.atlassian.net/?x=1", "https://a.atlassian.net/#x", "https://a.atlassian.net/rest/api/2", "https://a.atlassian.net/REST", "ftp://a", "không phải url"]) {
      expect(r.parseBaseUrl(bad), bad).toBeNull();
    }
    expect(r.parseBaseUrl("https://a.atlassian.net/jira/")).toBe("https://a.atlassian.net/jira");
  });

  it("email, API token, accountId: cùng luật với app", () => {
    for (const e of ["a@b", "ab", "a@b@c", "a b@c", "a:b@c", "@b.c", "a@", `${"x".repeat(250)}@b.c`, EMAIL, " x@y.z "]) {
      expect(r.parseEmail(e) !== null, e).toBe(parseJiraEmail(e).ok);
    }
    for (const t of ["1234567", "12345678", "has space here", "x".repeat(512), "x".repeat(513), "toké12345", TOKEN]) {
      expect(r.parseApiToken(t) !== null, t).toBe(parseJiraApiToken(t).ok);
    }
    for (const a of [ACCOUNT_ID, "557058:abc", "a b", "", "x".repeat(128), "x".repeat(129), "abc/def"]) {
      expect(r.accountIdShape(a).includes(", khớp isJiraAccountId"), a).toBe(isJiraAccountId(a));
    }
  });

  it("chạy thật thiếu biến → in tên biến, mã 2, không request (thoát trước fetch)", () => {
    const out = spawnSync(process.execPath, [join(HERE, "index.mjs")], { encoding: "utf8", env: { PATH: process.env.PATH ?? "", JIRA_EMAIL: EMAIL } });
    expect(out.status).toBe(2);
    expect(out.stderr).toContain("JIRA_BASE_URL: thiếu");
    expect(out.stderr).toContain("JIRA_API_TOKEN: thiếu");
    expect(out.stderr + out.stdout).not.toContain(EMAIL);
  });
});

describe("102 AC-14 chỉ các request đọc của D-14", () => {
  it("đúng thứ tự, mỗi request một lần; GET trừ search/jql; redirect manual, credentials omit; Basic trừ serverInfo", async () => {
    const { calls, fetchImpl } = fakeFetch(CLOUD_REPLIES);
    await r.runChecks({ config: CONFIG, fetchImpl, now: NOW });
    expect(calls.map((c) => `${c.method} ${c.url.slice(BASE.length)}`)).toEqual([
      "GET /rest/api/2/serverInfo",
      "GET /rest/api/3/serverInfo",
      "GET /rest/api/3/myself",
      "GET /rest/api/2/myself",
      "POST /rest/api/3/search/jql",
      "POST /rest/api/3/search/jql",
      `GET /rest/api/2/search?jql=${encodeURIComponent(r.searchJql(NOW))}&maxResults=1`,
      `GET /rest/api/3/issue/${ISSUE_KEY}/worklog?startAt=0&maxResults=1`,
    ]);
    for (const c of calls) {
      expect(c.redirect).toBe("manual");
      expect(c.credentials).toBe("omit");
      expect(c.auth).toBe(c.url.includes("/serverInfo") ? null : `Basic ${BASIC}`);
    }
    const jql = 'worklogAuthor = currentUser() AND worklogDate >= "2026-12-08" AND worklogDate <= "2026-12-15"';
    expect(calls[4]?.body).toEqual({ jql, maxResults: 2, fields: ["summary"] });
    expect(calls[5]?.body).toEqual({ jql, maxResults: 2 });
  });

  it("search/jql không có issue → không đọc worklog (7 request)", async () => {
    const { calls, fetchImpl } = fakeFetch({ ...CLOUD_REPLIES, "POST /rest/api/3/search/jql": { status: 200, json: { issues: [], isLast: true } } });
    const out = await r.runChecks({ config: CONFIG, fetchImpl, now: NOW });
    expect(calls).toHaveLength(7);
    expect(calls.some((c) => c.url.includes("/worklog"))).toBe(false);
    expect(out.lines.join("\n")).toContain("bỏ qua: bước 3 không có issue");
  });

  it("lỗi mạng → không retry; 3xx in status, không đọc thân, không in Location", async () => {
    const { calls, fetchImpl } = fakeFetch({
      ...CLOUD_REPLIES,
      "GET /rest/api/2/serverInfo": { status: 302, headers: { Location: LOCATION } },
      "GET /rest/api/3/myself": "network",
    });
    const out = await r.runChecks({ config: CONFIG, fetchImpl, now: NOW });
    expect(calls.filter((c) => c.url.endsWith("/rest/api/3/myself"))).toHaveLength(1);
    const text = out.lines.join("\n");
    expect(text).toContain("GET /rest/api/2/serverInfo: HTTP 302");
    expect(text).toContain("GET /rest/api/3/myself: lỗi mạng (network)");
    expect(text).not.toContain(LOCATION);
    expect(text).not.toContain("fetch failed");
  });

  it("thân quá 1 MiB → không parse", async () => {
    const big = JSON.stringify({ deploymentType: "Cloud", pad: "x".repeat(r.MAX_BODY_BYTES) });
    const { fetchImpl } = fakeFetch({ ...CLOUD_REPLIES, "GET /rest/api/2/serverInfo": { status: 200, text: big } });
    const out = await r.runChecks({ config: CONFIG, fetchImpl, now: NOW });
    expect(out.lines.join("\n")).toContain("thân quá 1 MiB");
  });
});

describe("102 AC-14 đầu ra không lộ giá trị, bảng bốn câu hỏi", () => {
  it("không chứa địa chỉ, host, email, token, Basic, accountId, khoá ticket, summary, nextPageToken, tên hiển thị", async () => {
    const { fetchImpl } = fakeFetch(CLOUD_REPLIES);
    const out = await r.runChecks({ config: CONFIG, fetchImpl, now: NOW });
    const text = out.lines.join("\n");
    for (const v of FORBIDDEN) expect(text, v).not.toContain(v);
    expect(text).not.toContain("dòng bị ẩn");
    expect(text).toContain("deploymentType: Cloud; version: 1001.0.0-SNAPSHOT");
    expect(text).toContain(`accountId: có, ${ACCOUNT_ID.length} ký tự, có ":", khớp isJiraAccountId`);
    expect(text).toContain(`isLast: false; nextPageToken: có (${PAGE_TOKEN.length} ký tự); số issue: 2`);
    expect(text).toContain("fields của issue đầu: summary");
    expect(text).toContain("fields của issue đầu: không có");
    expect(text).toContain("author: accountId, displayName, emailAddress");
    expect(text).toContain("comment: object, type doc");
  });

  it("bảng trả lời theo response giả (Cloud)", async () => {
    const { fetchImpl } = fakeFetch(CLOUD_REPLIES);
    const out = await r.runChecks({ config: CONFIG, fetchImpl, now: NOW });
    expect(out.answers.map((a: { answer: string }) => a.answer)).toEqual([
      "có: /rest/api/2/serverInfo trả deploymentType Cloud",
      "myself v3 HTTP 200, myself v2 HTTP 200, search v2 HTTP 410",
      "có: HTTP 200; isLast có; nextPageToken có; không gửi fields → issue không có fields",
      "không kiểm: script không ghi",
    ]);
    expect(out.lines.slice(-7)).toEqual([
      "Trả lời câu hỏi mở (dán phần dưới đây vào thread):",
      "| # | Câu hỏi | Trả lời |",
      "|---|---|---|",
      "| Q1 | Kiểm tra máy chủ nhận ra Jira Cloud? | có: /rest/api/2/serverInfo trả deploymentType Cloud |",
      "| Q2 | REST v2 còn dùng được trên Cloud? | myself v3 HTTP 200, myself v2 HTTP 200, search v2 HTTP 410 |",
      "| Q3 | POST /rest/api/3/search/jql dùng được? | có: HTTP 200; isLast có; nextPageToken có; không gửi fields → issue không có fields |",
      "| Q4 | POST worklog có nhận ADF không? | không kiểm: script không ghi |",
    ]);
  });

  it("bảng trả lời khi serverInfo bị chặn và token sai", async () => {
    const { fetchImpl } = fakeFetch({
      "GET /rest/api/2/serverInfo": { status: 403, json: {} },
      "GET /rest/api/3/serverInfo": { status: 302, headers: { Location: LOCATION } },
      "GET /rest/api/3/myself": { status: 401, json: {} },
      "GET /rest/api/2/myself": { status: 401, json: {} },
      "POST /rest/api/3/search/jql": { status: 401, json: {} },
      "POST /rest/api/3/search/jql nofields": { status: 401, json: {} },
      "GET /rest/api/2/search": { status: 401, json: {} },
    });
    const out = await r.runChecks({ config: CONFIG, fetchImpl, now: NOW });
    expect(out.answers.map((a: { answer: string }) => a.answer)).toEqual([
      "không: v2 HTTP 403, v3 HTTP 302; admin chọn loại bằng tay",
      "myself v3 HTTP 401, myself v2 HTTP 401, search v2 HTTP 401",
      "không: HTTP 401",
      "không kiểm: script không ghi",
    ]);
  });

  it("version/deploymentType dạng lạ → chỉ in độ dài", async () => {
    const { fetchImpl } = fakeFetch({ ...CLOUD_REPLIES, "GET /rest/api/2/serverInfo": { status: 200, json: { version: `9.0 ${HOST}`, deploymentType: "Server Acme" } } });
    const text = (await r.runChecks({ config: CONFIG, fetchImpl, now: NOW })).lines.join("\n");
    expect(text).toContain("deploymentType: (dạng lạ, 11 ký tự); version: (dạng lạ, 34 ký tự)");
    expect(text).not.toContain(HOST);
  });
});
