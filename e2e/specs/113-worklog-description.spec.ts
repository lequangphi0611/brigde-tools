// @story: 113
import { test, expect, type Harness, type JiraIssueSeed, type JiraWorklogSeed, type WorklogAiStep } from "../support/harness";
import type { APIRequestContext, APIResponse, BrowserContext, Locator, Page, Response } from "@playwright/test";

/**
 * Description worklog một dòng + tooltip (113): comment worklog trên Jira (Server: chuỗi; Cloud: ADF → chữ) hiện thành description
 * một dòng ở ba bảng worklog đã log (trang Worklog theo ngày, khối "Đã log trên Jira" và bảng worklog đã log trong tin AI 101 của
 * trang chat), kèm tooltip toàn văn mở bằng chuột **và** bằng focus bàn phím (Esc đóng, giữ focus; Tab đi tiếp thì đóng).
 *
 * Harness (113 D-6): seed worklog nhận `comment?` thô (`setJiraWorklogs`); còn lại là harness có sẵn của 090/095/096/101/102.
 * Mục UI của spec: trigger `<button type="button">` (testid `worklog-day-row-description`, `worklog-board-logged-description`,
 * `worklog-chat-logged-description`), chữ một dòng (`\n` → dấu cách, CSS `nowrap` + `text-overflow: ellipsis`), tên truy cập là chữ
 * một dòng; tooltip `role="tooltip"` testid `<testId>-tooltip`, chỉ có trong DOM khi mở, portal vào `body`, `white-space: pre-wrap`.
 *
 * Trình duyệt ở America/Los_Angeles (như 090–102): giờ hiển thị phải theo giờ VN của server.
 */
const BROWSER_TZ = "America/Los_Angeles";
test.use({ timezoneId: BROWSER_TZ });

const T10 = { timeout: 10_000 };
const TOOL = "worklog-assistant";
const DAY_URL = "/worklog-assistant/day";
const CHAT_URL = "/worklog-assistant/chat";
const API = "/api/worklog-assistant";
const WORKLOGS_API = `${API}/worklogs`;
const CHAT_API = `${API}/chat`;
const CHAT_MESSAGES_API = `${API}/chat/messages`;
const DRAFTS_API = `${API}/drafts`;
const RULES_API = `${API}/rules`;
const PREVIEW_API = `${API}/log-batch/preview`;
const LOG_API = `${API}/log-batch`;

// ---- Dữ liệu giả (đầu mục Acceptance criteria) ----

const JIRA_URL = "https://jira.e2e.test";
/** 10:00 thứ Sáu 11/12/2026 giờ VN. */
const NOW = "2026-12-11T03:00:00Z";
const TODAY = "2026-12-11";

const AI_BASE_URL = "https://litellm.corp-test.local";
/** Key AI giả (không bao giờ là key thật). */
const MAI_AI = { token: "sk-mai-0123456789abcdefMAIK", model: "claude-mai-test" };

/** PAT giả (Server/DC) và người Jira Server của mai, an. */
const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const J_MAI = { key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const MAI_AUTHOR = { key: J_MAI.key, name: J_MAI.name };
const AN_AUTHOR = { key: "JIRAUSER10102", name: "an.jira-zq" };

/** API token Cloud giả của mai (AC-5) và người Jira Cloud của mai. */
const T_CLOUD_MAI = "e2e-cloud-mai-0123456789abcdefWXYZ";
const ACC_MAI = "712020:e2e-mai-0001";
const CLOUD_MAI = { accountId: ACC_MAI, email: "mai@example.test", displayName: "Mai Nguyễn" };
/** `attrs.id` của mention trong ADF: không bao giờ được ra response (chỉ `attrs.text`). */
const ACC_LAN = "712020:e2e-lan-0004";

const SECRETS = [T_MAI, T_CLOUD_MAI, "0123456789abcdef", MAI_AI.token, AI_BASE_URL, J_MAI.key, J_MAI.name, J_MAI.displayName, ACC_MAI, CLOUD_MAI.email];

const MAI = "mai";
const PASSWORD = "mat-khau-thanh-vien-1";
const WORKLOG_ONLY = [{ tool: TOOL }];

const SUMMARY_ABC = "Form đăng nhập";
const SUMMARY_OPS = "Vận hành";

const C_10001 = "Sửa form đăng nhập sao-mai/web#12";
const C_10002_RAW = "  Review PR sao-mai/web#15\r\nvà họp với team <b>QA</b>  ";
const C_AN = "Ghi chú riêng của an";
/** Description đã chuẩn hoá (D-1) và chữ một dòng (mục UI: `\n` → dấu cách). */
const D_10001 = C_10001;
const D_10002 = "Review PR sao-mai/web#15\nvà họp với team <b>QA</b>";
const ONE_10002 = "Review PR sao-mai/web#15 và họp với team <b>QA</b>";

function wl(id: string, author: JiraWorklogSeed["author"], hm: string, seconds: number, comment?: unknown): JiraWorklogSeed {
  return { id, author, started: `${TODAY}T${hm}:00.000+0700`, timeSpentSeconds: seconds, ...(comment !== undefined ? { comment } : {}) };
}
/** Dữ liệu chung: 10001–10004 của mai, 10005 của an (có comment riêng). `c10001` thay comment của 10001 (AC-2). */
function commonData(c10001: unknown = C_10001): JiraIssueSeed[] {
  return [
    {
      key: "ABC-1",
      summary: SUMMARY_ABC,
      worklogs: [wl("10001", MAI_AUTHOR, "09:00", 7200, c10001), wl("10002", MAI_AUTHOR, "13:00", 5400, C_10002_RAW), wl("10005", AN_AUTHOR, "11:00", 3600, C_AN)],
    },
    { key: "OPS-7", summary: SUMMARY_OPS, worklogs: [wl("10003", MAI_AUTHOR, "15:00", 10800), wl("10004", MAI_AUTHOR, "16:00", 1800, "   ")] },
  ];
}

/** Bộ rule của mai (Server): một dự án kiểu B. */
const SERVER_RULES = [
  {
    project: "Sao Mai",
    kind: "B",
    defaultLogTicket: "ABC-1",
    workTypeTickets: [],
    signals: { jiraPrefixes: ["ABC", "OPS"], repos: ["sao-mai/web"], keywords: [] },
  },
];
/** Bộ rule của mai (Cloud, AC-5), như 102 AC-7. */
const CLOUD_RULES = [
  {
    project: "Sao Mai",
    kind: "B",
    defaultLogTicket: "SM-1",
    workTypeTickets: [{ workType: "họp", ticket: "SM-2" }],
    signals: { jiraPrefixes: ["SM"], repos: ["sao-mai/web"], keywords: ["sao mai"] },
  },
];

/** AI giả: câu hỏi loại worklogs cho hôm nay (101 D-1). */
const Q_TODAY: WorklogAiStep = {
  output: { kind: "question", message: "Bạn đã log 99h", operations: [], question: { type: "worklogs", from: TODAY, to: TODAY, ticket: null, project: null } },
};
const QUESTION = "Hôm nay tôi log những gì?";

// ---- AC-2: description dài 1200 điểm mã, 3 dòng ----

const cps = (s: string) => Array.from(s);
/** Một dòng đúng `n` điểm mã, bắt đầu bằng `prefix`, không kết thúc bằng khoảng trắng (trim không đổi gì). */
function lineOf(prefix: string, n: number): string {
  const filler = " Kiểm thử luồng đăng nhập テスト 🙂 sao-mai/web#12.";
  let s = prefix;
  while (cps(s).length < n) s += filler;
  const out = cps(s.normalize("NFC")).slice(0, n);
  if (out[n - 1] === " ") out[n - 1] = ".";
  return out.join("");
}
const LONG_RAW = [lineOf("テスト 🙂 Sửa form đăng nhập", 300), lineOf("Dòng hai: review PR", 300), lineOf("Dòng ba: họp với team QA", 598)].join("\n");
/** 1000 điểm mã đầu của comment đã chuẩn hoá + "…" (D-1); điểm cắt nằm trong dòng 3 nên tooltip giữ 3 dòng. */
const LONG_DESC = cps(LONG_RAW).slice(0, 1000).join("") + "…";
const LONG_ONE_LINE = LONG_DESC.replace(/\n/g, " ");

// ---- AC-5: comment ADF (Jira Cloud) ----

const t = (text: string, marks?: unknown[]) => ({ type: "text", text, ...(marks ? { marks } : {}) });
const para = (...content: unknown[]) => ({ type: "paragraph", content });
const doc = (...content: unknown[]) => ({ type: "doc", version: 1, content });
const ADF_20001 = doc(para(t("Sửa form "), t("đăng nhập", [{ type: "strong" }]), { type: "hardBreak" }, t("sao-mai/web#12")));
const ADF_20002 = doc(
  para(t("Họp với "), { type: "mention", attrs: { id: ACC_LAN, text: "@Lan" } }, t(" về "), { type: "inlineCard", attrs: { url: `${JIRA_URL}/browse/SM-3` } }),
  { type: "bulletList", content: [{ type: "listItem", content: [para(t("Chốt scope"))] }, { type: "listItem", content: [para(t("Chia việc"))] }] },
);
const D_20001 = "Sửa form đăng nhập\nsao-mai/web#12";
const D_20002 = `Họp với @Lan về ${JIRA_URL}/browse/SM-3\n- Chốt scope\n- Chia việc`;
const CLOUD_AUTHOR = { accountId: ACC_MAI };
const CLOUD_DATA: JiraIssueSeed[] = [
  { key: "SM-1", summary: "Sao Mai dev", worklogs: [wl("20001", CLOUD_AUTHOR, "09:00", 3600, ADF_20001), wl("20002", CLOUD_AUTHOR, "10:00", 3600, ADF_20002)] },
  { key: "SM-2", summary: "Sao Mai họp", worklogs: [wl("20003", CLOUD_AUTHOR, "11:00", 3600, 42), wl("20004", CLOUD_AUTHOR, "12:00", 3600)] },
];
const NEW_DESC = "Dòng 1\nDòng 2 sao-mai/web#20";

// ---- HTTP ----

interface Body {
  status: number;
  text: string;
  json: unknown;
}
async function bodyOf(res: Pick<APIResponse, "status" | "text"> | Response): Promise<Body> {
  const text = res.status() === 204 ? "" : await res.text();
  let json: unknown = undefined;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: res.status(), text, json };
}
async function send(api: APIRequestContext, method: string, url: string, data?: unknown): Promise<Body> {
  if (data === undefined) return bodyOf(await api.fetch(url, { method }));
  return bodyOf(await api.fetch(url, { method, headers: { "content-type": "application/json" }, data }));
}
function expectStatus(body: Body, status: number, label: string) {
  expect(body.status, `${label}: ${body.text}`).toBe(status);
}
function expectNoSecrets(text: string, label: string) {
  for (const s of SECRETS) expect(text, `${label} chứa ${s}`).not.toContain(s);
}
const pathOf = (url: string) => new URL(url).pathname;
const isApi = (method: string, path: string) => (r: Response) => r.request().method() === method && pathOf(r.url()) === path;
/** Chạy `action`, trả response `method path` đầu tiên mà trang gửi do nó. */
async function responseBy(page: Page, method: string, path: string, action: () => Promise<unknown>): Promise<Body> {
  const resP = page.waitForResponse(isApi(method, path), T10);
  await action();
  return bodyOf(await resP);
}

/** Khoá của mỗi worklog trong `GET /worklogs` như 090 D-6; `description` là khoá tuỳ chọn (113 D-4). */
const DTO_WORKLOG_KEYS = ["id", "issueKey", "issueSummary", "issueUrl", "startTime", "startedAt", "timeSpentSeconds"];
type WorklogDto = Record<string, unknown> & { id: string };
/** `worklogs[]` của response theo thứ tự `ids`; mỗi phần tử đúng khoá 090 D-6, cộng `description` đúng khi `want[id]` là chuỗi. */
function expectWorklogDescriptions(body: Body, want: Array<[string, string | null]>) {
  expectStatus(body, 200, `GET ${WORKLOGS_API}`);
  const worklogs = (body.json as { worklogs: WorklogDto[] }).worklogs;
  expect(worklogs.map((w) => w.id), "thứ tự worklog").toEqual(want.map(([id]) => id));
  for (const [i, [id, description]] of want.entries()) {
    const w = worklogs[i]!;
    if (description === null) {
      expect(Object.keys(w).sort(), `worklog ${id}: không có khoá description`).toEqual(DTO_WORKLOG_KEYS);
    } else {
      expect(Object.keys(w).sort(), `worklog ${id}: khoá 090 D-6 + description`).toEqual([...DTO_WORKLOG_KEYS, "description"].sort());
      expect(w.description, `worklog ${id}: description`).toBe(description);
    }
  }
}

// ---- Dựng trạng thái "Given" ----

async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}
/**
 * Given chung: đồng hồ NOW; admin (phiên của `page`) đặt địa chỉ Jira (+ loại) và base URL AI; member mai (chỉ Worklog Assistant).
 * `page` chuyển sang mai: key AI, kết nối Jira (Server: PAT; Cloud: email + API token), dữ liệu worklog, bộ rule.
 */
async function givenMai(harness: Harness, page: Page, context: BrowserContext, baseURL: string, opts: { flavor: "server" | "cloud"; data: JiraIssueSeed[] }) {
  await harness.setClock(NOW);
  const admin = page.request;
  const jira = opts.flavor === "cloud" ? { baseUrl: JIRA_URL, flavor: "cloud" } : { baseUrl: JIRA_URL };
  expectStatus(await send(admin, "PUT", `${API}/admin/jira`, jira), 200, "seed địa chỉ Jira");
  expectStatus(await send(admin, "PUT", "/api/admin/ai-settings/base-url", { baseUrl: AI_BASE_URL }), 200, "seed base URL AI");
  await harness.createAccount({ username: MAI, password: PASSWORD, role: "member" });
  await harness.setAccess(MAI, WORKLOG_ONLY);
  if (opts.flavor === "cloud") await harness.setJiraMyself({ token: T_CLOUD_MAI, cloudUser: CLOUD_MAI });
  else await harness.setJiraMyself({ token: T_MAI, user: J_MAI });

  await actAs(harness, context, baseURL, MAI);
  const api = page.request;
  expectStatus(await send(api, "PUT", "/api/account/ai-key", MAI_AI), 200, "seed key AI cá nhân");
  const connection = opts.flavor === "cloud" ? { email: CLOUD_MAI.email, apiToken: T_CLOUD_MAI } : { token: T_MAI };
  expectStatus(await send(api, "PUT", `${API}/connection`, connection), 200, "seed kết nối Jira");
  await harness.setJiraWorklogs({ token: opts.flavor === "cloud" ? T_CLOUD_MAI : T_MAI, issues: opts.data });
  const rules = opts.flavor === "cloud" ? CLOUD_RULES : SERVER_RULES;
  expectStatus(await send(api, "PUT", RULES_API, { baseVersion: null, rows: rules }), 200, "seed bộ rule");
}
async function seedDraft(api: APIRequestContext, lines: Array<{ logTicket: string; durationMinutes: number; description: string }>) {
  const body = await send(api, "PUT", `${DRAFTS_API}/${TODAY}`, {
    baseVersion: 0,
    entries: lines.map((l) => ({ id: null, logTicket: l.logTicket, workRef: null, durationMinutes: l.durationMinutes, description: l.description })),
  });
  expectStatus(body, 200, `seed nháp ${TODAY}`);
}

// ---- Trang và bảng ----

const dayRows = (page: Page) => page.getByTestId("worklog-day-row");
const dayRow = (page: Page, id: string) => page.locator(`[data-testid="worklog-day-row"][data-worklog-id="${id}"]`);
const boardRow = (page: Page, id: string) => page.locator(`[data-testid="worklog-board-logged-row"][data-worklog-id="${id}"]`);
const messagesOf = (page: Page) => page.getByTestId("worklog-chat-message");

/** Mở trang ngày 11/12; chờ `ready`; trả response `GET /worklogs` mà trang gửi. */
async function openDay(page: Page): Promise<Body> {
  const res = await responseBy(page, "GET", WORKLOGS_API, () => page.goto(`${DAY_URL}?date=${TODAY}`));
  await expect(page.getByTestId("worklog-day")).toHaveAttribute("data-state", "ready", T10);
  await expect(page.getByTestId("worklog-day")).toHaveAttribute("data-date", TODAY);
  return res;
}
/** Mở trang chat 11/12; chờ khung chat + khối Đã log có `loggedRows` dòng. */
async function openChat(page: Page, loggedRows: number) {
  await page.goto(`${CHAT_URL}?date=${TODAY}`);
  await expect(page.getByTestId("worklog-chat")).toHaveAttribute("data-state", "ready", T10);
  await expect(page.getByTestId("worklog-board")).toHaveAttribute("data-date", TODAY, T10);
  await expect(page.getByTestId("worklog-board-loading")).toHaveCount(0, T10);
  await expect(page.getByTestId("worklog-board-logged-row")).toHaveCount(loggedRows, T10);
}

/**
 * Description một dòng của một dòng bảng: nút (button) có chữ một dòng đúng `oneLine` (so nguyên văn `textContent`, không gộp khoảng
 * trắng), tên truy cập = chữ một dòng, chữ như `<b>` là chữ (không thành phần tử), hiện trên đúng một dòng chữ.
 */
async function expectDescription(desc: Locator, oneLine: string) {
  await expect(desc).toHaveCount(1, T10);
  await expect(desc).toBeVisible();
  await expect(desc).toHaveRole("button");
  await expect.poll(() => desc.textContent(), { message: "chữ một dòng (nguyên văn)" }).toBe(oneLine);
  await expect(desc).toHaveAccessibleName(oneLine);
  await expect(desc.locator("b")).toHaveCount(0);
  const box = await oneLineBox(desc);
  expect(box, "có phần tử chữ một dòng (nowrap + ellipsis)").not.toBeNull();
  expect(box!.height, `cao đúng một dòng (line-height ${box!.lineHeight}px)`).toBeLessThanOrEqual(box!.lineHeight * 1.5);
}
/** Phần tử chữ một dòng bên trong trigger (`white-space: nowrap`, `text-overflow: ellipsis`, `overflow-x: hidden`): kích thước, có bị cắt không. */
async function oneLineBox(desc: Locator): Promise<{ height: number; lineHeight: number; truncated: boolean } | null> {
  return desc.evaluate((el) => {
    const nodes = [el, ...Array.from(el.querySelectorAll("*"))] as HTMLElement[];
    const clip = nodes.find((n) => {
      const cs = getComputedStyle(n);
      return cs.textOverflow === "ellipsis" && cs.whiteSpace === "nowrap" && cs.overflowX === "hidden";
    });
    if (!clip) return null;
    const cs = getComputedStyle(clip);
    const lineHeight = Number.parseFloat(cs.lineHeight) || Number.parseFloat(cs.fontSize) * 1.5;
    return { height: clip.getBoundingClientRect().height, lineHeight, truncated: clip.scrollWidth > clip.clientWidth };
  });
}
/** Tooltip của trigger `testId` đang mở: đúng một `role="tooltip"`, chứa nguyên văn `full` (giữ xuống dòng, hiển thị nhiều dòng). */
async function expectTooltip(page: Page, testId: string, full: string) {
  const tip = page.getByTestId(`${testId}-tooltip`);
  await expect(tip).toBeVisible(T10);
  await expect(tip).toHaveAttribute("role", "tooltip");
  await expect(page.getByRole("tooltip")).toHaveCount(1);
  await expect.poll(() => tip.textContent(), { message: "toàn văn tooltip (nguyên văn, giữ xuống dòng)" }).toBe(full);
  const ws = await tip.evaluate((el) => getComputedStyle(el).whiteSpace);
  expect(["pre-wrap", "pre-line", "break-spaces", "pre"], `white-space của tooltip giữ xuống dòng: ${ws}`).toContain(ws);
  return tip;
}
async function expectNoTooltip(page: Page, testId: string) {
  await expect(page.getByTestId(`${testId}-tooltip`)).toHaveCount(0, T10);
  await expect(page.getByRole("tooltip")).toHaveCount(0);
}
/** Focus link ticket của dòng rồi bấm Tab: focus phải tới description của dòng đó (description nằm ngay sau link). */
async function tabToDescription(page: Page, link: Locator, desc: Locator) {
  await link.focus();
  await expect(link).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(desc).toBeFocused();
}
/** Tooltip nằm trọn trong viewport và ở trên cùng (không bị khung cuộn của bảng hay phần tử khác che) tại góc và giữa. */
async function expectTooltipOnTop(page: Page, tip: Locator, label: string) {
  const b = await tip.boundingBox();
  expect(b, `${label}: tooltip có khung`).not.toBeNull();
  const vp = page.viewportSize()!;
  expect(b!.x, `${label}: mép trái`).toBeGreaterThanOrEqual(0);
  expect(b!.y, `${label}: mép trên`).toBeGreaterThanOrEqual(0);
  expect(b!.x + b!.width, `${label}: mép phải`).toBeLessThanOrEqual(vp.width);
  expect(b!.y + b!.height, `${label}: mép dưới`).toBeLessThanOrEqual(vp.height);
  const points: Array<[string, number, number]> = [
    ["trái-trên", b!.x + 4, b!.y + 4],
    ["giữa", b!.x + b!.width / 2, b!.y + b!.height / 2],
    ["phải-dưới", b!.x + b!.width - 4, b!.y + b!.height - 4],
  ];
  const hits: string[] = [];
  for (const [name, x, y] of points) {
    const hit = await tip.evaluate((el, [px, py]) => {
      const top = document.elementFromPoint(px, py);
      if (top && el.contains(top)) return "tooltip";
      if (!top) return "none";
      const tid = top.closest("[data-testid]")?.getAttribute("data-testid") ?? "";
      return `${top.tagName.toLowerCase()}${tid ? `[${tid}]` : ""}`;
    }, [x, y] as const);
    hits.push(`${name}=${hit}`);
  }
  expect(hits.join(" "), `${label}: điểm trên cùng trong khung tooltip`).toBe(points.map(([name]) => `${name}=tooltip`).join(" "));
}

// ---------------------------------------------------------------------------

test("AC-1 Trang ngày (Server): mỗi worklog của tôi có description một dòng, hai worklog cùng ticket phân biệt được", async ({ page, context, baseURL, harness }) => {
  await givenMai(harness, page, context, baseURL!, { flavor: "server", data: commonData() });

  const res = await openDay(page);
  await expect(page.getByTestId("worklog-day-total")).toHaveText("7h đã log");
  await expect(dayRows(page)).toHaveCount(4);
  const ids = await dayRows(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-worklog-id")));
  expect(ids, "4 dòng theo thứ tự, không có 10005 của an").toEqual(["10001", "10002", "10003", "10004"]);

  await expectDescription(dayRow(page, "10001").getByTestId("worklog-day-row-description"), D_10001);
  await expectDescription(dayRow(page, "10002").getByTestId("worklog-day-row-description"), ONE_10002);
  // Description là phần tử anh em, không nằm trong summary hay link (mục UI).
  await expect(dayRow(page, "10001").getByTestId("worklog-day-row-summary").getByTestId("worklog-day-row-description")).toHaveCount(0);
  await expect(dayRow(page, "10001").getByTestId("worklog-day-row-issue").getByTestId("worklog-day-row-description")).toHaveCount(0);
  await expect(dayRow(page, "10001").getByTestId("worklog-day-row-summary")).toHaveText(SUMMARY_ABC);
  await expect(dayRow(page, "10003").getByTestId("worklog-day-row-description")).toHaveCount(0);
  await expect(dayRow(page, "10004").getByTestId("worklog-day-row-description")).toHaveCount(0);
  await expect(page.getByText(C_AN)).toHaveCount(0);

  expectWorklogDescriptions(res, [
    ["10001", D_10001],
    ["10002", D_10002],
    ["10003", null],
    ["10004", null],
  ]);
  expectNoSecrets(res.text, "GET /worklogs");
  expect(await harness.jiraWorklogReads()).toBe(1);
});

test("AC-2 Description dài: một dòng, tooltip toàn văn mở bằng chuột và bằng bàn phím", async ({ page, context, baseURL, harness }) => {
  expect(cps(LONG_RAW).length, "comment AC-2 đúng 1200 điểm mã").toBe(1200);
  expect(LONG_RAW.split("\n"), "comment AC-2 gồm 3 dòng").toHaveLength(3);
  expect(LONG_DESC.split("\n"), "1000 điểm mã đầu vẫn giữ 3 dòng").toHaveLength(3);
  await page.setViewportSize({ width: 1280, height: 800 });
  await givenMai(harness, page, context, baseURL!, { flavor: "server", data: commonData(LONG_RAW) });

  const res = await openDay(page);
  expectWorklogDescriptions(res, [
    ["10001", LONG_DESC],
    ["10002", D_10002],
    ["10003", null],
    ["10004", null],
  ]);
  const TID = "worklog-day-row-description";
  const desc = dayRow(page, "10001").getByTestId(TID);
  await expectDescription(desc, LONG_ONE_LINE);
  const box = await oneLineBox(desc);
  expect(box!.truncated, "chữ một dòng bị cắt (ellipsis ở cuối khung)").toBe(true);
  await expectNoTooltip(page, TID);

  // Rê chuột: tooltip toàn văn; chuột rời: ẩn.
  await desc.hover();
  await expectTooltip(page, TID, LONG_DESC);
  await page.mouse.move(2, 2);
  await expectNoTooltip(page, TID);

  // Bàn phím: Tab từ link ticket tới description mở tooltip; Esc đóng, giữ focus.
  const link = dayRow(page, "10001").getByTestId("worklog-day-row-issue");
  await tabToDescription(page, link, desc);
  const tip = await expectTooltip(page, TID, LONG_DESC);
  await expectTooltipOnTop(page, tip, "1280×800");
  await page.keyboard.press("Escape");
  await expectNoTooltip(page, TID);
  await expect(desc).toBeFocused();
  // Mở lại bằng Enter (mục UI: Enter/Space chỉ mở), rồi Tab đi tiếp: tooltip đóng, focus sang link ticket của dòng kế.
  await page.keyboard.press("Enter");
  await expectTooltip(page, TID, LONG_DESC);
  await page.keyboard.press("Tab");
  await expectNoTooltip(page, TID);
  await expect(desc).not.toBeFocused();
  // (204) Dòng kế bắt đầu bằng checkbox chọn dòng, rồi mới tới link ticket.
  await expect(dayRow(page, "10002").getByTestId("worklog-day-row-select")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dayRow(page, "10002").getByTestId("worklog-day-row-issue")).toBeFocused();

  // Cửa sổ hẹp: tooltip vẫn trọn trong viewport, không bị khung cuộn của bảng che.
  await page.setViewportSize({ width: 390, height: 844 });
  await expectDescription(desc, LONG_ONE_LINE);
  await tabToDescription(page, link, desc);
  const narrow = await expectTooltip(page, TID, LONG_DESC);
  await expectTooltipOnTop(page, narrow, "390×844");
  await page.keyboard.press("Escape");
  await expectNoTooltip(page, TID);
});

test("AC-3 Khối \"Đã log trên Jira\" của trang chat có description + tooltip bàn phím", async ({ page, context, baseURL, harness }) => {
  await givenMai(harness, page, context, baseURL!, { flavor: "server", data: commonData() });

  await openChat(page, 4);
  const TID = "worklog-board-logged-description";
  const ids = await page.getByTestId("worklog-board-logged-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-worklog-id")));
  expect(ids).toEqual(["10001", "10002", "10003", "10004"]);
  await expectDescription(boardRow(page, "10001").getByTestId(TID), D_10001);
  await expectDescription(boardRow(page, "10002").getByTestId(TID), ONE_10002);
  await expect(boardRow(page, "10003").getByTestId(TID)).toHaveCount(0);
  await expect(boardRow(page, "10004").getByTestId(TID)).toHaveCount(0);

  const desc = boardRow(page, "10002").getByTestId(TID);
  const link = boardRow(page, "10002").getByRole("link");
  await expect(link).toHaveCount(1);
  await tabToDescription(page, link, desc);
  const tip = await expectTooltip(page, TID, D_10002);
  expect((await tip.textContent())!.split("\n"), "tooltip hai dòng").toEqual(["Review PR sao-mai/web#15", "và họp với team <b>QA</b>"]);
  await expect(tip.locator("b")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expectNoTooltip(page, TID);
  await expect(desc).toBeFocused();

  expect(await harness.jiraWorklogReads(), "trang chỉ đọc worklog từ Jira một lần").toBe(1);
});

test("AC-4 Bảng worklog đã log trong tin AI (101) có description, không đổi cột", async ({ page, context, baseURL, harness }) => {
  await givenMai(harness, page, context, baseURL!, { flavor: "server", data: commonData() });
  await openChat(page, 4);
  await harness.setWorklogAi([Q_TODAY]);

  await page.getByTestId("worklog-chat-input").fill(QUESTION);
  const res = await responseBy(page, "POST", CHAT_MESSAGES_API, () => page.getByTestId("worklog-chat-send").click());
  expectStatus(res, 200, "POST /chat/messages");
  await expect(messagesOf(page)).toHaveCount(2, T10);
  const ai = messagesOf(page).nth(1);
  await expect(ai).toHaveAttribute("data-kind", "question");

  const TID = "worklog-chat-logged-description";
  async function expectTable() {
    const table = ai.getByTestId("worklog-chat-logged-table");
    await expect(table).toBeVisible(T10);
    expect((await table.getByRole("columnheader").allTextContents()).map((c) => c.trim()), "6 cột như 101").toEqual([
      "Ngày",
      "Bắt đầu",
      "Ticket log",
      "Giờ",
      "Tiêu đề ticket",
      "Trạng thái",
    ]);
    const rows = table.getByTestId("worklog-chat-logged-row");
    await expect(rows).toHaveCount(4);
    const r0900 = rows.filter({ hasText: "09:00" });
    const r1300 = rows.filter({ hasText: "13:00" });
    await expect(r0900).toHaveCount(1);
    await expect(r1300).toHaveCount(1);
    await expectDescription(r0900.getByTestId(TID), D_10001);
    await expectDescription(r1300.getByTestId(TID), ONE_10002);
    // Description nằm trong ô "Tiêu đề ticket" (cột 5), sau summary.
    const summaryCell = r0900.getByRole("cell").nth(4);
    await expect(summaryCell.getByTestId(TID)).toHaveCount(1);
    await expect(summaryCell).toContainText(SUMMARY_ABC);
    const order = await summaryCell.evaluate((cell, [summary, tid]) => {
      const text = cell.textContent ?? "";
      const d = cell.querySelector(`[data-testid="${tid}"]`);
      return { summaryAt: text.indexOf(summary), descAt: d ? text.indexOf(d.textContent ?? "\u0000") : -1 };
    }, [SUMMARY_ABC, TID] as const);
    expect(order.summaryAt, "summary có trong ô").toBeGreaterThanOrEqual(0);
    expect(order.descAt, "description đứng sau summary").toBeGreaterThan(order.summaryAt);
    for (const r of [rows.filter({ hasText: "15:00" }), rows.filter({ hasText: "16:00" })]) await expect(r.getByTestId(TID)).toHaveCount(0);
    return { r1300 };
  }
  const { r1300 } = await expectTable();
  const desc = r1300.getByTestId(TID);
  await tabToDescription(page, r1300.getByRole("link"), desc);
  await expectTooltip(page, TID, D_10002);
  await page.keyboard.press("Escape");
  await expectNoTooltip(page, TID);

  // Chữ câu trả lời không mang description; response mang description theo dòng (khoá tuỳ chọn).
  const answer = ai.getByTestId("worklog-chat-answer");
  const out = res.json as { messages: Array<{ text: string; answer?: { logged?: { rows: Array<Record<string, unknown>> } } }> };
  const aiMsg = out.messages[1]!;
  for (const s of ["Sửa form đăng nhập", "Review PR"]) {
    expect(aiMsg.text, `chữ tin AI không chứa "${s}"`).not.toContain(s);
    // Bảng 101 nằm trong `worklog-chat-answer` (101 UI-1) và mang description theo AC-4, nên chỉ so đoạn chữ của câu trả lời.
    await expect(answer.locator(":scope > p")).toHaveCount(1);
    await expect(answer.locator(":scope > p")).not.toContainText(s);
  }
  const rows = aiMsg.answer?.logged?.rows ?? [];
  const rowAt = (start: string, key: string) => rows.find((r) => r.startTime === start && r.issueKey === key);
  expect(rowAt("09:00", "ABC-1"), "answer.logged.rows có ABC-1 09:00").toBeTruthy();
  expect(rowAt("09:00", "ABC-1")!.description).toBe(D_10001);
  expect(rowAt("13:00", "ABC-1")!.description).toBe(D_10002);
  for (const start of ["15:00", "16:00"]) {
    const r = rowAt(start, "OPS-7");
    expect(r, `answer.logged.rows có OPS-7 ${start}`).toBeTruthy();
    expect(Object.keys(r!), `OPS-7 ${start} không có khoá description`).not.toContain("description");
  }

  // Tải lại: bảng (ảnh chụp) vẫn có description; chỉ khối Đã log đọc lại Jira (+1), bảng không đọc.
  const readsBefore = await harness.jiraWorklogReads();
  await page.reload();
  await expect(page.getByTestId("worklog-chat")).toHaveAttribute("data-state", "ready", T10);
  await expect(page.getByTestId("worklog-board-logged-row")).toHaveCount(4, T10);
  await expect(messagesOf(page)).toHaveCount(2, T10);
  await expectTable();
  expect(await harness.jiraWorklogReads(), "tải lại chỉ đọc Jira cho khối Đã log").toBe(readsBefore + 1);
});

test("AC-5 Jira Cloud: comment ADF thành chữ; worklog tool vừa log hiện lại đúng description", async ({ page, context, baseURL, harness }) => {
  await givenMai(harness, page, context, baseURL!, { flavor: "cloud", data: CLOUD_DATA });

  const res = await openDay(page);
  await expect(page.getByTestId("worklog-day-total")).toHaveText("4h đã log");
  await expect(dayRows(page)).toHaveCount(4);
  expectWorklogDescriptions(res, [
    ["20001", D_20001],
    ["20002", D_20002],
    ["20003", null],
    ["20004", null],
  ]);
  expectNoSecrets(res.text, "GET /worklogs (Cloud)");
  expect(res.text, "ADF thô không ra response").not.toContain(ACC_LAN);
  expect(res.text).not.toContain("hardBreak");
  const DAY_TID = "worklog-day-row-description";
  await expectDescription(dayRow(page, "20001").getByTestId(DAY_TID), D_20001.replace(/\n/g, " "));
  await expectDescription(dayRow(page, "20002").getByTestId(DAY_TID), D_20002.replace(/\n/g, " "));
  await expect(dayRow(page, "20003").getByTestId(DAY_TID)).toHaveCount(0);
  await expect(dayRow(page, "20004").getByTestId(DAY_TID)).toHaveCount(0);

  const desc = dayRow(page, "20002").getByTestId(DAY_TID);
  await tabToDescription(page, dayRow(page, "20002").getByTestId("worklog-day-row-issue"), desc);
  const tip = await expectTooltip(page, DAY_TID, D_20002);
  expect((await tip.textContent())!.split("\n"), "tooltip ba dòng").toEqual([`Họp với @Lan về ${JIRA_URL}/browse/SM-3`, "- Chốt scope", "- Chia việc"]);
  await page.keyboard.press("Escape");
  await expectNoTooltip(page, DAY_TID);

  // Log một dòng nháp qua hộp "Log lên Jira"; worklog mới hiện lại description (khứ hồi qua ADF).
  await seedDraft(page.request, [{ logTicket: "SM-1", durationMinutes: 30, description: NEW_DESC }]);
  await openChat(page, 4);
  const preview = await responseBy(page, "GET", PREVIEW_API, async () => {
    await expect(page.getByTestId("worklog-board-log")).toBeEnabled(T10);
    await page.getByTestId("worklog-board-log").click();
  });
  expectStatus(preview, 200, "GET /log-batch/preview");
  const dialog = page.getByTestId("worklog-log-dialog");
  await expect(dialog).toHaveAttribute("data-state", "ready", T10);
  const confirm = dialog.getByTestId("worklog-log-confirm");
  await expect(confirm).toHaveText("Log 1 dòng lên Jira");
  await expect(confirm).toBeEnabled(T10);
  const logged = await responseBy(page, "POST", LOG_API, () => confirm.click());
  expectStatus(logged, 200, "POST /log-batch");
  expect(logged.json).toMatchObject({ stopped: null, results: [{ status: "logged", worklogId: "700001" }] });
  await expect(dialog).toHaveAttribute("data-state", "done", T10);
  await dialog.getByTestId("worklog-log-close").click();
  await expect(dialog).toHaveCount(0, T10);

  await expect(page.getByTestId("worklog-board-logged-row")).toHaveCount(5, T10);
  const BOARD_TID = "worklog-board-logged-description";
  const newDesc = boardRow(page, "700001").getByTestId(BOARD_TID);
  await expectDescription(newDesc, "Dòng 1 Dòng 2 sao-mai/web#20");
  await tabToDescription(page, boardRow(page, "700001").getByRole("link"), newDesc);
  const newTip = await expectTooltip(page, BOARD_TID, NEW_DESC);
  expect((await newTip.textContent())!.split("\n")).toEqual(["Dòng 1", "Dòng 2 sao-mai/web#20"]);
  await page.keyboard.press("Escape");
  await expectNoTooltip(page, BOARD_TID);
});

test("AC-6 Chỉ description của chính mình rời server", async ({ page, context, baseURL, harness }) => {
  await givenMai(harness, page, context, baseURL!, { flavor: "server", data: commonData() });
  const seen: Array<[string, string]> = [];

  // Trang ngày: description của mai có, của an không.
  const day = await openDay(page);
  expectWorklogDescriptions(day, [
    ["10001", D_10001],
    ["10002", D_10002],
    ["10003", null],
    ["10004", null],
  ]);
  await expect(dayRow(page, "10001").getByTestId("worklog-day-row-description")).toHaveCount(1);
  seen.push(["GET /worklogs", day.text], ["HTML trang ngày", await page.content()]);

  // Trang chat: khối Đã log + câu hỏi worklogs hôm nay.
  const board = await responseBy(page, "GET", WORKLOGS_API, () => openChat(page, 4));
  await expect(boardRow(page, "10001").getByTestId("worklog-board-logged-description")).toHaveCount(1);
  seen.push(["GET /worklogs (trang chat)", board.text]);
  await harness.setWorklogAi([Q_TODAY]);
  await page.getByTestId("worklog-chat-input").fill(QUESTION);
  const ask = await responseBy(page, "POST", CHAT_MESSAGES_API, () => page.getByTestId("worklog-chat-send").click());
  expectStatus(ask, 200, "POST /chat/messages");
  expect(ask.text, "câu trả lời mang description của mai").toContain(JSON.stringify(D_10001));
  await expect(messagesOf(page).nth(1).getByTestId("worklog-chat-logged-description")).toHaveCount(2, T10);
  const chat = await bodyOf(await page.request.get(CHAT_API));
  expectStatus(chat, 200, "GET /chat");
  expect(chat.text, "GET /chat mang description của mai").toContain(JSON.stringify(D_10001));
  seen.push(["POST /chat/messages", ask.text], ["GET /chat", chat.text], ["HTML trang chat", await page.content()]);

  for (const [label, text] of seen) {
    expect(text, `${label} không chứa comment của an`).not.toContain(C_AN);
    if (!label.startsWith("HTML")) expectNoSecrets(text, label);
  }

  // Preview log-batch (096/097) không mang description đã log.
  await seedDraft(page.request, [{ logTicket: "ABC-1", durationMinutes: 30, description: "Viết tài liệu sao-mai/web#30" }]);
  await openChat(page, 4);
  const preview = await responseBy(page, "GET", PREVIEW_API, async () => {
    await expect(page.getByTestId("worklog-board-log")).toBeEnabled(T10);
    await page.getByTestId("worklog-board-log").click();
  });
  expectStatus(preview, 200, "GET /log-batch/preview");
  for (const s of [C_10001, "Review PR", C_AN]) expect(preview.text, `preview không chứa "${s}"`).not.toContain(s);
});
