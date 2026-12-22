// @story: 125
import { test, expect, whatsNewBatchFile, type Harness, type WhatsNewEntrySeed } from "../support/harness";
import type { APIRequestContext, APIResponse, PlaywrightWorkerArgs } from "@playwright/test";

type Playwright = PlaywrightWorkerArgs["playwright"];

/**
 * Đợt "Có gì mới" chưa xem của tôi + dấu đã xem (125). Không có UI (modal là 126): hành vi khoá ở mức API, như 114 AC-8:
 * gọi `GET /api/whats-new` và `PUT /api/whats-new/seen` bằng context request mang phiên do harness tạo (`requestAs`).
 *
 * Đợt nạp bằng `harness.seedWhatsNewBatches` (thư mục đợt giả của nhánh fake, D-8: mặc định rỗng, app fake không đọc
 * `apps/app/whats-new` của repo); tài khoản, quyền và đồng hồ bằng `createAccount`/`setAccess`/`setClock` có sẵn.
 * Admin mặc định `fake-user` được tạo lúc `/reset` với đồng hồ `2026-12-01T03:00:00Z` (mốc 2026-12-01).
 * Không có route harness đọc dấu đã xem: mọi kết luận về dấu đọc qua `GET /api/whats-new` của từng phiên.
 */

const ADMIN = "fake-user";
const PASSWORD = "mat-khau-thanh-vien-125";
const API = "/api/whats-new";
const SEEN_API = "/api/whats-new/seen";
const NO_BOARD = [{ tool: "translator", projects: [] as string[] }];

type Audience = WhatsNewEntrySeed["audience"];

/** Mục hợp lệ (schema 122): câu một dòng 10–200 ký tự, không từ cấm; `label` làm câu khác nhau để so thứ tự. */
function entry(tool: string, audience: Audience, label: string, kind: WhatsNewEntrySeed["kind"] = "feature"): WhatsNewEntrySeed {
  return { tool, audience, kind, text: `Thay đổi ${label}: giờ bạn dùng được một tiện ích mới ngay trên màn hình chính.` };
}
const appEveryone = (label: string) => entry("app", "everyone", label);

interface Body {
  status: number;
  text: string;
  json: unknown;
  cacheControl: string | undefined;
}
async function bodyOf(res: APIResponse): Promise<Body> {
  const text = res.status() === 204 ? "" : await res.text();
  let json: unknown = undefined;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: res.status(), text, json, cacheControl: res.headers()["cache-control"] };
}
function expectStatus(body: Body, status: number, label: string) {
  expect(body.status, `${label}: ${body.text.slice(0, 300)}`).toBe(status);
}

/** Context request riêng mang phiên mới của `username` (mỗi lần gọi = một phiên/trình duyệt khác). */
async function requestAs(playwright: Playwright, harness: Harness, baseURL: string, username: string): Promise<APIRequestContext> {
  const s = await harness.createSession(username);
  return playwright.request.newContext({ baseURL, extraHTTPHeaders: { cookie: `${s.cookieName}=${s.token}`, origin: baseURL } });
}
async function createMember(harness: Harness, username: string, tools: Array<{ tool: string; projects?: string[] }>) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  if (tools.length > 0) await harness.setAccess(username, tools);
}

interface BatchDto {
  id: string;
  date: string;
  entries: WhatsNewEntrySeed[];
}
/** Thân đúng dạng AC-1: chỉ khoá `batches`; mỗi đợt chỉ `id`, `date`, `entries`; mỗi mục chỉ `tool`, `audience`, `kind`, `text`. */
function expectShape(json: unknown, label: string): asserts json is { batches: BatchDto[] } {
  expect(json, `${label}: thân là object`).toEqual(expect.any(Object));
  const top = json as Record<string, unknown>;
  expect(Object.keys(top).sort(), `${label}: khoá gốc`).toEqual(["batches"]);
  expect(Array.isArray(top.batches), `${label}: batches là mảng`).toBe(true);
  for (const b of top.batches as Array<Record<string, unknown>>) {
    expect(Object.keys(b).sort(), `${label}: khoá của đợt ${String(b.id)}`).toEqual(["date", "entries", "id"]);
    for (const e of b.entries as Array<Record<string, unknown>>) {
      expect(Object.keys(e).sort(), `${label}: khoá của mục trong đợt ${String(b.id)}`).toEqual(["audience", "kind", "text", "tool"]);
    }
  }
}
/** `GET /api/whats-new`: 200, `no-store`, đúng dạng; trả thân. */
async function getWhatsNew(api: APIRequestContext, label: string): Promise<{ batches: BatchDto[] }> {
  const res = await bodyOf(await api.get(API));
  expectStatus(res, 200, `GET ${API} (${label})`);
  expect(res.cacheControl, `GET ${API} (${label}): Cache-Control`).toBe("no-store");
  expectShape(res.json, label);
  return res.json;
}
async function unseenIds(api: APIRequestContext, label: string): Promise<string[]> {
  return (await getWhatsNew(api, label)).batches.map((b) => b.id);
}
/** `PUT /api/whats-new/seen` với thân JSON. */
async function putSeen(api: APIRequestContext, data: unknown): Promise<Body> {
  return bodyOf(await api.fetch(SEEN_API, { method: "PUT", headers: { "content-type": "application/json" }, data }));
}
/** `PUT /api/whats-new/seen` với thân thô (chuỗi nguyên văn) và Content-Type tuỳ ý. */
async function putSeenRaw(api: APIRequestContext, raw: string, contentType: string): Promise<Body> {
  return bodyOf(await api.fetch(SEEN_API, { method: "PUT", headers: { "content-type": contentType }, data: raw }));
}
async function expectMarked(api: APIRequestContext, batchIds: string[], label: string) {
  const res = await putSeen(api, { batchIds });
  expectStatus(res, 200, `PUT ${SEEN_API} (${label})`);
  expect(res.json, label).toEqual({ ok: true });
  expect(res.cacheControl, `PUT ${SEEN_API} (${label}): Cache-Control`).toBe("no-store");
}

test("AC-1 Lấy đợt chưa xem: hình dạng JSON, mới nhất trên", async ({ harness, playwright, baseURL }) => {
  const a10 = [appEveryone("10a-1"), appEveryone("10a-2")];
  const a20 = [appEveryone("20a-1"), appEveryone("20a-2")];
  const b20 = [appEveryone("20b-2"), appEveryone("20b-1")]; // thứ tự trong file giữ nguyên, không sắp theo câu
  const loaded = await harness.seedWhatsNewBatches([
    whatsNewBatchFile({ id: "2026-12-20-a", entries: a20 }),
    whatsNewBatchFile({ id: "2026-12-10-a", entries: a10 }),
    whatsNewBatchFile({ id: "2026-12-20-b", entries: b20 }),
  ]);
  expect(loaded).toEqual({ ok: true, published: 3, skipped: 0, invalid: [] });

  const admin = await requestAs(playwright, harness, baseURL!, ADMIN);
  const res = await bodyOf(await admin.get(API));
  expectStatus(res, 200, `GET ${API}`);
  expect(res.cacheControl).toBe("no-store");
  expectShape(res.json, "admin");
  expect(res.json).toEqual({
    batches: [
      { id: "2026-12-20-b", date: "2026-12-20", entries: b20 },
      { id: "2026-12-20-a", date: "2026-12-20", entries: a20 },
      { id: "2026-12-10-a", date: "2026-12-10", entries: a10 },
    ],
  });
  expect(res.text).not.toContain("stories");
  expect(res.text).not.toContain("publish");

  await harness.seedWhatsNewBatches([]);
  expect(await getWhatsNew(admin, "admin sau khi nạp danh sách rỗng")).toEqual({ batches: [] });
  await admin.dispose();
});

test("AC-2 Lọc theo quyền tool", async ({ harness, playwright, baseURL }) => {
  const app = entry("app", "everyone", "app-1");
  const t1 = entry("translator", "everyone", "dịch-1");
  const w1 = entry("worklog-assistant", "everyone", "log-1");
  const t2 = entry("translator", "everyone", "dịch-2");
  const wOnly = entry("worklog-assistant", "everyone", "log-2");
  await harness.seedWhatsNewBatches([
    whatsNewBatchFile({ id: "2026-12-20-mix", entries: [app, t1, w1, t2] }),
    whatsNewBatchFile({ id: "2026-12-21-wl", entries: [wOnly] }),
  ]);
  await createMember(harness, "mem-t", NO_BOARD);
  await createMember(harness, "mem-none", []);

  const memT = await requestAs(playwright, harness, baseURL!, "mem-t");
  expect(await getWhatsNew(memT, "mem-t")).toEqual({ batches: [{ id: "2026-12-20-mix", date: "2026-12-20", entries: [app, t1, t2] }] });
  await memT.dispose();

  const memNone = await requestAs(playwright, harness, baseURL!, "mem-none");
  expect(await getWhatsNew(memNone, "mem-none")).toEqual({ batches: [{ id: "2026-12-20-mix", date: "2026-12-20", entries: [app] }] });
  await memNone.dispose();

  const admin = await requestAs(playwright, harness, baseURL!, ADMIN);
  expect(await getWhatsNew(admin, "admin")).toEqual({
    batches: [
      { id: "2026-12-21-wl", date: "2026-12-21", entries: [wOnly] },
      { id: "2026-12-20-mix", date: "2026-12-20", entries: [app, t1, w1, t2] },
    ],
  });
  await admin.dispose();
});

test("AC-3 Lọc theo đối tượng", async ({ harness, playwright, baseURL }) => {
  const appAdmin = entry("app", "admin", "quản-trị-1");
  const tAdmin = entry("translator", "admin", "quản-trị-2");
  const appAll = entry("app", "everyone", "mọi-người-1");
  const onlyAdmin = entry("app", "admin", "quản-trị-3");
  await harness.seedWhatsNewBatches([
    whatsNewBatchFile({ id: "2026-12-20-aud", entries: [appAdmin, tAdmin, appAll] }),
    whatsNewBatchFile({ id: "2026-12-21-adm", entries: [onlyAdmin] }),
  ]);
  await createMember(harness, "mem-t", NO_BOARD);

  const memT = await requestAs(playwright, harness, baseURL!, "mem-t");
  expect(await getWhatsNew(memT, "member có translator")).toEqual({ batches: [{ id: "2026-12-20-aud", date: "2026-12-20", entries: [appAll] }] });
  await memT.dispose();

  const admin = await requestAs(playwright, harness, baseURL!, ADMIN);
  expect(await getWhatsNew(admin, "admin")).toEqual({
    batches: [
      { id: "2026-12-21-adm", date: "2026-12-21", entries: [onlyAdmin] },
      { id: "2026-12-20-aud", date: "2026-12-20", entries: [appAdmin, tAdmin, appAll] },
    ],
  });
  await admin.dispose();
});

test("AC-4 Đợt bị bỏ qua không hiện cho ai", async ({ harness, playwright, baseURL }) => {
  const loaded = await harness.seedWhatsNewBatches([
    whatsNewBatchFile({ id: "2026-12-15-skip", publish: false, entries: [appEveryone("bỏ-1"), appEveryone("bỏ-2")] }),
    whatsNewBatchFile({ id: "2026-12-16-ok", entries: [appEveryone("ok-1")] }),
  ]);
  expect(loaded).toEqual({ ok: true, published: 1, skipped: 1, invalid: [] });
  await createMember(harness, "mem", []);

  const admin = await requestAs(playwright, harness, baseURL!, ADMIN);
  const mem = await requestAs(playwright, harness, baseURL!, "mem");
  expect(await unseenIds(admin, "admin")).toEqual(["2026-12-16-ok"]);
  expect(await unseenIds(mem, "member")).toEqual(["2026-12-16-ok"]);

  await expectMarked(mem, ["2026-12-15-skip"], "member đánh dấu đợt bỏ qua");
  await expectMarked(admin, ["2026-12-15-skip"], "admin đánh dấu đợt bỏ qua");
  expect(await unseenIds(admin, "admin sau PUT đợt bỏ qua")).toEqual(["2026-12-16-ok"]);
  expect(await unseenIds(mem, "member sau PUT đợt bỏ qua")).toEqual(["2026-12-16-ok"]);
  await admin.dispose();
  await mem.dispose();
});

test("AC-5 Tài khoản mới không thấy đợt trước mốc (G3)", async ({ harness, playwright, baseURL }) => {
  await harness.seedWhatsNewBatches([
    whatsNewBatchFile({ id: "2026-12-29-old", entries: [appEveryone("cũ-1")] }),
    whatsNewBatchFile({ id: "2026-12-30-same", entries: [appEveryone("cùng-ngày-1")] }),
    whatsNewBatchFile({ id: "2026-12-31-new", entries: [appEveryone("mới-1")] }),
  ]);
  // 2026-12-29T18:00:00Z = 01:00 ngày 30/12 giờ VN → mốc của newbie là 2026-12-30.
  await harness.setClock("2026-12-29T18:00:00Z");
  await createMember(harness, "newbie", []);

  const newbie = await requestAs(playwright, harness, baseURL!, "newbie");
  expect(await unseenIds(newbie, "newbie")).toEqual(["2026-12-31-new", "2026-12-30-same"]);
  await expectMarked(newbie, ["2026-12-29-old"], "newbie đánh dấu đợt trước mốc");
  expect(await unseenIds(newbie, "newbie sau PUT đợt trước mốc")).toEqual(["2026-12-31-new", "2026-12-30-same"]);
  await newbie.dispose();

  const admin = await requestAs(playwright, harness, baseURL!, ADMIN);
  expect(await unseenIds(admin, "admin mặc định")).toEqual(["2026-12-31-new", "2026-12-30-same", "2026-12-29-old"]);
  await admin.dispose();

  // Không so với "hôm nay": đổi đồng hồ (trước mọi đợt, rồi xa sau) không đổi kết quả. Mỗi lần dùng phiên mới tạo theo đồng hồ đó.
  for (const now of ["2026-12-05T03:00:00Z", "2027-03-01T03:00:00Z"]) {
    await harness.setClock(now);
    const n = await requestAs(playwright, harness, baseURL!, "newbie");
    expect(await unseenIds(n, `newbie lúc ${now}`)).toEqual(["2026-12-31-new", "2026-12-30-same"]);
    await n.dispose();
    const a = await requestAs(playwright, harness, baseURL!, ADMIN);
    expect(await unseenIds(a, `admin lúc ${now}`)).toEqual(["2026-12-31-new", "2026-12-30-same", "2026-12-29-old"]);
    await a.dispose();
  }
});

test("AC-6 Đánh dấu đã xem theo tài khoản, áp cho mọi phiên (G2)", async ({ harness, playwright, baseURL }) => {
  const a = [appEveryone("20a-1")];
  const b = [appEveryone("21b-1")];
  await harness.seedWhatsNewBatches([whatsNewBatchFile({ id: "2026-12-20-a", entries: a }), whatsNewBatchFile({ id: "2026-12-21-b", entries: b })]);
  await createMember(harness, "mem", []);
  await createMember(harness, "other", []);

  const sessionA = await requestAs(playwright, harness, baseURL!, "mem");
  const sessionB = await requestAs(playwright, harness, baseURL!, "mem");
  const other = await requestAs(playwright, harness, baseURL!, "other");
  const both = {
    batches: [
      { id: "2026-12-21-b", date: "2026-12-21", entries: b },
      { id: "2026-12-20-a", date: "2026-12-20", entries: a },
    ],
  };
  expect(await getWhatsNew(sessionA, "phiên A trước")).toEqual(both);
  expect(await getWhatsNew(sessionB, "phiên B trước")).toEqual(both);
  // AC-10 (e2e): thân của "other" trước khi người khác đánh dấu.
  const otherBefore = await getWhatsNew(other, "other trước");
  expect(otherBefore).toEqual(both);

  await expectMarked(sessionA, ["2026-12-21-b"], "phiên A đánh dấu 2026-12-21-b");
  const onlyA = { batches: [{ id: "2026-12-20-a", date: "2026-12-20", entries: a }] };
  expect(await getWhatsNew(sessionA, "phiên A sau")).toEqual(onlyA);
  expect(await getWhatsNew(sessionB, "phiên B sau")).toEqual(onlyA);
  // AC-10 (e2e): thân của "other" không đổi và không chứa gì về tài khoản khác (đúng dạng AC-1, cùng nội dung như trước).
  const otherAfter = await getWhatsNew(other, "other sau");
  expect(otherAfter).toEqual(otherBefore);

  // Idempotent, id trùng trong mảng được gộp.
  await expectMarked(sessionB, ["2026-12-21-b", "2026-12-21-b"], "phiên B đánh dấu lại (trùng)");
  expect(await getWhatsNew(sessionA, "phiên A sau lần lặp")).toEqual(onlyA);
  expect(await getWhatsNew(sessionB, "phiên B sau lần lặp")).toEqual(onlyA);
  expect(await getWhatsNew(other, "other sau lần lặp")).toEqual(both);

  await sessionA.dispose();
  await sessionB.dispose();
  await other.dispose();
});

test("AC-7 Chỉ đánh dấu đợt đang hiện với tôi; id khác bị bỏ qua", async ({ harness, playwright, baseURL }) => {
  const t = [entry("translator", "everyone", "dịch-1")];
  const w = [entry("worklog-assistant", "everyone", "log-1")];
  await harness.seedWhatsNewBatches([whatsNewBatchFile({ id: "2026-12-20-t", entries: t }), whatsNewBatchFile({ id: "2026-12-20-w", entries: w })]);
  await createMember(harness, "mem-t", NO_BOARD);

  const memT = await requestAs(playwright, harness, baseURL!, "mem-t");
  expect(await unseenIds(memT, "mem-t trước")).toEqual(["2026-12-20-t"]);
  await expectMarked(memT, ["2026-12-20-t", "2026-12-20-w", "2026-12-25-khong-co"], "mem-t đánh dấu cả đợt không thấy được và id không có");
  expect(await getWhatsNew(memT, "mem-t sau")).toEqual({ batches: [] });

  // Admin cấp thêm worklog-assistant: đợt không thấy được lúc đánh dấu không bị ghi dấu → giờ hiện.
  await harness.setAccess("mem-t", [...NO_BOARD, { tool: "worklog-assistant" }]);
  expect(await getWhatsNew(memT, "mem-t sau khi được cấp worklog-assistant")).toEqual({
    batches: [{ id: "2026-12-20-w", date: "2026-12-20", entries: w }],
  });
  await memT.dispose();
});

test("AC-8 Hợp đồng HTTP: quyền và thân sai", async ({ harness, playwright, baseURL }) => {
  await harness.seedWhatsNewBatches([whatsNewBatchFile({ id: "2026-12-20-a", entries: [appEveryone("20a-1")] })]);

  // Chưa đăng nhập → 401 cả hai route.
  const anon = await playwright.request.newContext({ baseURL: baseURL!, extraHTTPHeaders: { origin: baseURL! } });
  expectStatus(await bodyOf(await anon.get(API)), 401, `GET ${API} không phiên`);
  expectStatus(await putSeen(anon, { batchIds: ["2026-12-20-a"] }), 401, `PUT ${SEEN_API} không phiên`);
  await anon.dispose();

  // Member không có tool nào: GET 200 có đợt (mục tool "app").
  await createMember(harness, "mem-none", []);
  const mem = await requestAs(playwright, harness, baseURL!, "mem-none");
  expect(await unseenIds(mem, "mem-none")).toEqual(["2026-12-20-a"]);

  // Thân sai → 400 invalid_input, không ghi dấu nào (thân nào cũng mang id có thật để lỡ nhận là thấy ngay).
  const fiftyOne = ["2026-12-20-a", ...Array.from({ length: 50 }, (_, i) => `2026-12-20-x${i}`)];
  const oversize = JSON.stringify({ batchIds: ["2026-12-20-a"] }) + " ".repeat(8300);
  const invalid: Array<{ label: string; send: () => Promise<Body> }> = [
    { label: "thân không phải JSON", send: () => putSeenRaw(mem, '{"batchIds": ["2026-12-20-a"', "application/json") },
    { label: "{}", send: () => putSeen(mem, {}) },
    { label: "batchIds rỗng", send: () => putSeen(mem, { batchIds: [] }) },
    { label: "51 id", send: () => putSeen(mem, { batchIds: fiftyOne }) },
    { label: "phần tử không phải chuỗi", send: () => putSeen(mem, { batchIds: [1] }) },
    { label: "id sai dạng", send: () => putSeen(mem, { batchIds: ["khong-dung-dang"] }) },
    { label: "trường thừa userId", send: () => putSeen(mem, { batchIds: ["2026-12-20-a"], userId: 2 }) },
    { label: "thân vượt 8192 byte", send: () => putSeenRaw(mem, oversize, "application/json") },
  ];
  for (const c of invalid) {
    const res = await c.send();
    expectStatus(res, 400, `PUT ${SEEN_API} ${c.label}`);
    expect(res.json, c.label).toEqual({ error: "invalid_input" });
  }
  expect(await unseenIds(mem, "mem-none sau các thân sai")).toEqual(["2026-12-20-a"]);

  // Không có Content-Type application/json → 415 (router), không ghi dấu.
  const noJson = await putSeenRaw(mem, JSON.stringify({ batchIds: ["2026-12-20-a"] }), "text/plain");
  expectStatus(noJson, 415, `PUT ${SEEN_API} text/plain`);
  expect(noJson.json).toEqual({ error: "unsupported_media_type" });
  expect(await unseenIds(mem, "mem-none sau 415")).toEqual(["2026-12-20-a"]);

  // Thân đúng → 200 rồi hết đợt chưa xem.
  await expectMarked(mem, ["2026-12-20-a"], "mem-none đánh dấu");
  expect(await getWhatsNew(mem, "mem-none sau khi đánh dấu")).toEqual({ batches: [] });
  await mem.dispose();
});

test("AC-9 File đợt lỗi bị bỏ, các đợt khác vẫn dùng, app chạy tiếp", async ({ harness, playwright, baseURL }) => {
  const ok = [appEveryone("ok-1")];
  const loaded = await harness.seedWhatsNewBatches([
    whatsNewBatchFile({ id: "2026-12-20-ok", entries: ok }),
    { name: "2026-12-21-hong.json", content: '{ "id": "2026-12-21-hong", "date": "2026-12-21", ' },
    whatsNewBatchFile({ id: "2026-12-22-y", name: "2026-12-22-x.json", entries: [appEveryone("lệch-tên-1")] }),
    whatsNewBatchFile({
      id: "2026-12-23-cam",
      entries: [{ tool: "app", audience: "everyone", kind: "fix", text: "Giờ bước migration dữ liệu chạy nhanh hơn trước nhiều." }],
    }),
    whatsNewBatchFile({ id: "2026-12-24-thua", entries: [appEveryone("thừa-1")], extra: { ghiChu: "trường thừa" } }),
    { name: "ghi-chu.txt", content: "Không phải file đợt." },
  ]);
  expect(loaded).toEqual({
    ok: true,
    published: 1,
    skipped: 0,
    invalid: ["2026-12-21-hong.json", "2026-12-22-x.json", "2026-12-23-cam.json", "2026-12-24-thua.json"],
  });

  const admin = await requestAs(playwright, harness, baseURL!, ADMIN);
  expect(await getWhatsNew(admin, "admin")).toEqual({ batches: [{ id: "2026-12-20-ok", date: "2026-12-20", entries: ok }] });
  // Các route khác của app vẫn chạy.
  expectStatus(await bodyOf(await admin.get("/api/admin/grantable-tools")), 200, "GET /api/admin/grantable-tools");
  expectStatus(await bodyOf(await admin.get("/api/session")), 200, "GET /api/session");
  await admin.dispose();
});

test("AC-12 Nhánh fake mặc định không có đợt nào", async ({ harness, playwright, baseURL }) => {
  // Fixture vừa /reset: thư mục đợt giả rỗng (không đọc apps/app/whats-new của repo).
  const admin = await requestAs(playwright, harness, baseURL!, ADMIN);
  expect(await getWhatsNew(admin, "admin sau /reset")).toEqual({ batches: [] });
  await admin.dispose();

  // Sau /reset bảng dấu đã xem rỗng: đánh dấu một đợt, reset, nạp lại đúng đợt đó → hiện lại.
  const file = whatsNewBatchFile({ id: "2026-12-20-a", entries: [appEveryone("20a-1")] });
  await harness.seedWhatsNewBatches([file]);
  const before = await requestAs(playwright, harness, baseURL!, ADMIN);
  await expectMarked(before, ["2026-12-20-a"], "admin đánh dấu trước /reset");
  expect(await getWhatsNew(before, "admin sau khi đánh dấu")).toEqual({ batches: [] });
  await before.dispose();

  await harness.reset();
  const afterReset = await requestAs(playwright, harness, baseURL!, ADMIN);
  expect(await getWhatsNew(afterReset, "admin ngay sau /reset lần hai")).toEqual({ batches: [] });
  await harness.seedWhatsNewBatches([file]);
  expect(await unseenIds(afterReset, "admin sau khi nạp lại đợt")).toEqual(["2026-12-20-a"]);
  await afterReset.dispose();
});
