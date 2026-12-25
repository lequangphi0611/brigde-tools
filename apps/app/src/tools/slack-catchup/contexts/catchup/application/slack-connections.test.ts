import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AesGcmSecretCipher } from "../../../../../shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { InMemoryMasterKeyStore } from "../../../../../shared/infrastructure/secrets/in-memory-master-key-store.ts";
import { loadMigrations, runMigrations } from "../../../../../shared/infrastructure/sqlite/migrations.ts";
import { openDatabase, type Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import type { SecretCipher } from "../../../../../shared/ports/secret-cipher.port.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import { MemorySettingStore } from "../../../../../shared/testing/memory-setting-store.ts";
import { FakeSlackGateway, type FakeSlackWorkspace } from "../../../test-harness/fake-slack-gateway.ts";
import { ALLOWED_SLACK_USER_SCOPES } from "../domain/slack-scopes.ts";
import { parseSlackAllowedDomain } from "../domain/slack-workspace.ts";
import { SqliteAllowedWorkspaceRepository } from "../infrastructure/sqlite-allowed-workspace-repository.ts";
import { SqliteSlackConnectionRepository } from "../infrastructure/sqlite-slack-connection-repository.ts";
import { SlackConnections } from "./slack-connections.ts";
import { SlackCredentials, slackTokenContext, type SlackConnectionDeps } from "./slack-credentials.ts";
import { SLACK_DOMAIN_SETTING_KEY } from "./source-settings.ts";

const AT = "2026-12-24T01:00:00.000Z";
const LATER = "2026-12-24T02:00:00.000Z";
const PHI = 7;
const MAI = 8;
// Token giả, chỉ dùng trong test.
const TOKEN_A = "xoxp-test-workspace-a-000000000000000000AAAA";
const TOKEN_A2 = "xoxp-test-workspace-a-000000000000000000ZZZZ";
const TOKEN_B = "xoxp-test-workspace-b-000000000000000000BBBB";

const fakeWorkspace = (token: string, name: string, over: Partial<FakeSlackWorkspace["auth"]> = {}, scopes: readonly string[] | null = [...ALLOWED_SLACK_USER_SCOPES, "identify"]): FakeSlackWorkspace => ({
  token,
  auth: { url: `https://${name}.slack.com/`, teamId: `T-${name}`, userId: `U-${name}`, enterpriseId: "E1", isEnterpriseInstall: false, ...over },
  scopes,
  channels: [],
});
const WS_A = fakeWorkspace(TOKEN_A, "duan-a");
const WS_A2 = fakeWorkspace(TOKEN_A2, "duan-a");
const WS_B = fakeWorkspace(TOKEN_B, "duan-b");

let db: Database;
let masterKeys: InMemoryMasterKeyStore;
let settings: MemorySettingStore;
let clock: ControllableClock;
let workspaces: SqliteAllowedWorkspaceRepository;
let repository: SqliteSlackConnectionRepository;
let slack: FakeSlackGateway;
let lines: string[];
let deps: SlackConnectionDeps;
let credentials: SlackCredentials;
let connections: SlackConnections;

function build(over: Partial<SlackConnectionDeps> = {}): void {
  deps = { connections: repository, workspaces, settings, slack, cipher: new AesGcmSecretCipher(masterKeys), unitOfWork: new SqliteUnitOfWork(db), clock, log: (l) => void lines.push(l), ...over };
  credentials = new SlackCredentials(deps);
  connections = new SlackConnections(deps, credentials);
}

beforeEach(() => {
  db = openDatabase(":memory:");
  runMigrations(db, loadMigrations());
  masterKeys = new InMemoryMasterKeyStore();
  settings = new MemorySettingStore();
  settings.set(SLACK_DOMAIN_SETTING_KEY, "congty.enterprise.slack.com");
  clock = new ControllableClock();
  clock.set(AT);
  workspaces = new SqliteAllowedWorkspaceRepository(db);
  for (const name of ["duan-a", "duan-b"]) workspaces.add({ name: name.toUpperCase(), host: parseSlackAllowedDomain(name)!, addedAt: AT }, 1);
  repository = new SqliteSlackConnectionRepository(db);
  slack = new FakeSlackGateway(WS_A, WS_A2, WS_B);
  lines = [];
  build();
});
afterEach(() => db.close());

const stateOf = (userId: number, workspaceId: number) => connections.list(userId).find((c) => c.workspaceId === workspaceId);
const rows = () => db.raw.prepare("SELECT * FROM catchup_connection ORDER BY user_id, workspace_id").all() as Array<Record<string, unknown>>;
const failed = (check: object) => ({ ok: false, error: "slack_check_failed", check });

describe("174 AC-1 dạng token", () => {
  it("sai dạng: không gọi Slack, không tạo khoá chủ, không ghi", async () => {
    expect(await connections.save(PHI, 1, "xoxb-test-000000000000000")).toEqual({ ok: false, error: "token_not_user" });
    expect(await connections.save(PHI, 1, "xoxp-có dấu cách 000000")).toEqual({ ok: false, error: "token_invalid" });
    expect([slack.calls, masterKeys.read().ok, rows()]).toEqual([[], false, []]);
    expect(lines).toEqual(["[catchup] TOKEN_REFUSED by=7 workspace=1 reason=token_not_user", "[catchup] TOKEN_REFUSED by=7 workspace=1 reason=token_invalid"]);
  });
});

describe("174 AC-2 … AC-5 lưu token", () => {
  it("đạt: gọi đúng một auth.test, lưu dạng niêm phong và dạng che, không có bản rõ trong DB", async () => {
    expect(await connections.save(PHI, 1, `  ${TOKEN_A}\n`)).toEqual({ ok: true });
    expect(slack.calls).toEqual([{ method: "auth.test", withToken: true }]);
    const [row] = rows();
    expect(row).toMatchObject({ user_id: PHI, workspace_id: 1, token_hint: "…AAAA", team_id: "T-duan-a", slack_user_id: "U-duan-a", enterprise_id: "E1", rejected_reason: null, saved_at: AT, checked_at: AT });
    expect(String(row!["sealed_token"])).toMatch(/^v1:/);
    expect(JSON.stringify(rows())).not.toContain(TOKEN_A);
    expect(JSON.stringify(rows())).not.toContain("xoxp");
    expect(lines).toEqual(["[catchup] TOKEN_SAVED by=7 workspace=1 replaced=no"]);
  });

  it("giá trị niêm phong gắn với người, workspace và loại bí mật", async () => {
    await connections.save(PHI, 1, TOKEN_A);
    const sealed = repository.of(PHI, 1)!.sealedToken;
    const open = (context: Parameters<SecretCipher["open"]>[1]) => deps.cipher.open(sealed, context).ok;
    expect(open(slackTokenContext(PHI, 1))).toBe(true);
    expect(open(slackTokenContext(MAI, 1))).toBe(false);
    expect(open(slackTokenContext(PHI, 2))).toBe(false);
    expect(open({ ...slackTokenContext(PHI, 1), kind: { namespace: "jira", field: "pat" } })).toBe(false);
    // Chép hàng sang người khác: không dùng được.
    repository.save({ ...repository.of(PHI, 1)!, userId: MAI });
    expect(stateOf(MAI, 1)).toMatchObject({ state: "needs_reentry", reason: "secret_unreadable" });
    expect(credentials.forUser(MAI, 1)).toEqual({ ok: false, reason: "needs_reentry" });
  });

  it("mọi từ chối không ghi gì, không tạo khoá chủ; kết nối cũ giữ nguyên", async () => {
    const refusals: Array<[FakeSlackWorkspace, object]> = [
      [fakeWorkspace(TOKEN_A, "duan-a", {}, null), { reason: "scope_unreadable" }],
      [fakeWorkspace(TOKEN_A, "duan-a", {}, [...ALLOWED_SLACK_USER_SCOPES, "chat:write"]), { reason: "scope_extra", scopes: ["chat:write"] }],
      [fakeWorkspace(TOKEN_A, "duan-a", {}, ["channels:read"]), { reason: "scope_missing", scopes: ["groups:read", "channels:history", "groups:history", "users:read"] }],
      [fakeWorkspace(TOKEN_A, "duan-a", { isEnterpriseInstall: true }), { reason: "org_wide_token" }],
      [fakeWorkspace(TOKEN_A, "duan-b"), { reason: "workspace_mismatch", matchesWorkspaceId: 2 }],
      [fakeWorkspace(TOKEN_A, "la"), { reason: "workspace_mismatch", matchesWorkspaceId: null }],
      [fakeWorkspace(TOKEN_A, "duan-a", { enterpriseId: null }), { reason: "enterprise_missing" }],
    ];
    for (const [ws, check] of refusals) {
      slack.setWorkspace(ws);
      expect(await connections.save(PHI, 1, TOKEN_A)).toEqual(failed(check));
    }
    expect([rows(), masterKeys.read().ok]).toEqual([[], false]);

    slack.setWorkspace(WS_A2);
    await connections.save(PHI, 1, TOKEN_A2);
    const before = rows();
    slack.setWorkspace(refusals[1]![0]);
    expect(await connections.save(PHI, 1, TOKEN_A)).toEqual(failed(refusals[1]![1]));
    expect(rows()).toEqual(before);
  });

  it("AC-3 tổ chức khác với kết nối đang có của bất kỳ ai → enterprise_mismatch", async () => {
    await connections.save(PHI, 1, TOKEN_A);
    slack.setWorkspace(fakeWorkspace(TOKEN_B, "duan-b", { enterpriseId: "E2" }));
    expect(await connections.save(MAI, 2, TOKEN_B)).toEqual(failed({ reason: "enterprise_mismatch" }));
    expect(rows()).toHaveLength(1);
  });

  it("AC-4 Slack từ chối, giới hạn, mất mạng: mã riêng, một lần gọi, không lưu", async () => {
    slack.setWorkspace(WS_B);
    expect(await connections.save(PHI, 1, TOKEN_A)).toEqual(failed({ reason: "token_rejected" }));
    slack.failNext({ kind: "rate_limited", retryAfterSec: 30 }, { kind: "http_status", status: 503 });
    expect(await connections.save(PHI, 1, TOKEN_A)).toEqual(failed({ reason: "slack_rate_limited", retryAfterSec: 30 }));
    expect(await connections.save(PHI, 1, TOKEN_A)).toEqual(failed({ reason: "slack_error" }));
    slack.unreachable = "dns";
    expect(await connections.save(PHI, 1, TOKEN_A)).toEqual(failed({ reason: "slack_unreachable" }));
    expect([slack.calls.length, rows()]).toEqual([4, []]);
  });

  it("cổng Slack ném: coi như mất mạng, câu lỗi không đi tiếp", async () => {
    build({ slack: { authTest: () => Promise.reject(new Error(`lỗi ${TOKEN_A}`)) } });
    expect(await connections.save(PHI, 1, TOKEN_A)).toEqual(failed({ reason: "slack_unreachable" }));
    expect(lines.join("\n")).not.toContain("xoxp");
  });

  it("AC-5 không ghi được khoá chủ → secret_store_unavailable, không lưu", async () => {
    build({ cipher: { seal: () => { throw new Error("khoá"); }, open: () => ({ ok: false, reason: "unreadable" }) } });
    expect(await connections.save(PHI, 1, TOKEN_A)).toEqual({ ok: false, error: "secret_store_unavailable" });
    expect(rows()).toEqual([]);
  });

  it("AC-10 workspace không có, hoặc bị xoá trong lúc hỏi Slack → workspace_not_found, không lưu", async () => {
    expect(await connections.save(PHI, 9, TOKEN_A)).toEqual({ ok: false, error: "workspace_not_found" });
    expect(slack.calls).toEqual([]);
    build({ slack: { authTest: async (token, opts) => { const r = await slack.authTest(token, opts); workspaces.remove(1); return r; } } });
    expect(await connections.save(PHI, 1, TOKEN_A)).toEqual({ ok: false, error: "workspace_not_found" });
    expect(rows()).toEqual([]);
  });
});

describe("174 AC-6 xem kết nối", () => {
  it("mọi workspace trong danh sách, chỉ của chính người gọi, không gọi Slack", async () => {
    await connections.save(PHI, 2, TOKEN_B);
    slack.calls.length = 0;
    expect(connections.list(PHI)).toEqual([
      { workspaceId: 1, name: "DUAN-A", host: "duan-a.slack.com", state: "not_connected" },
      { workspaceId: 2, name: "DUAN-B", host: "duan-b.slack.com", state: "connected", tokenHint: "…BBBB", savedAt: AT, checkedAt: AT },
    ]);
    expect(connections.list(MAI).map((c) => c.state)).toEqual(["not_connected", "not_connected"]);
    expect(slack.calls).toEqual([]);
  });

  it("mất hoặc đổi khoá chủ → cần nhập lại; dán lại thì dùng được", async () => {
    await connections.save(PHI, 1, TOKEN_A);
    masterKeys.lose();
    expect(stateOf(PHI, 1)).toMatchObject({ state: "needs_reentry", reason: "secret_unreadable", tokenHint: "…AAAA" });
    expect(await connections.check(PHI, 1)).toEqual({ kind: "unusable", reason: "secret_unreadable" });
    expect(await connections.save(PHI, 1, TOKEN_A)).toEqual({ ok: true });
    expect(stateOf(PHI, 1)).toMatchObject({ state: "connected" });
  });
});

describe("174 AC-7, AC-13 kiểm lại và lấy token", () => {
  it("kiểm đạt cập nhật checkedAt; forUser trả token bản rõ và mã người Slack", async () => {
    await connections.save(PHI, 1, TOKEN_A);
    clock.set(LATER);
    expect(await connections.check(PHI, 1)).toEqual({ kind: "ok" });
    expect(stateOf(PHI, 1)).toMatchObject({ state: "connected", savedAt: AT, checkedAt: LATER });
    expect(credentials.forUser(PHI, 1)).toMatchObject({ ok: true, userId: PHI, token: TOKEN_A, slackUserId: "U-duan-a", workspace: { id: 1, host: "duan-a.slack.com" } });
    expect(credentials.forUser(PHI, 2)).toEqual({ ok: false, reason: "not_connected" });
    expect(credentials.forUser(PHI, 9)).toEqual({ ok: false, reason: "workspace_not_found" });
  });

  it("token bị thu hồi, đổi scope, đổi workspace → cần nhập lại; token không giao ra nữa; đạt lại thì connected", async () => {
    await connections.save(PHI, 1, TOKEN_A);
    const cases: Array<[FakeSlackWorkspace, string]> = [
      [WS_B, "slack_rejected"],
      [fakeWorkspace(TOKEN_A, "duan-a", {}, [...ALLOWED_SLACK_USER_SCOPES, "chat:write"]), "scope_changed"],
      [fakeWorkspace(TOKEN_A, "doi-ten"), "workspace_changed"],
    ];
    for (const [ws, reason] of cases) {
      slack.setWorkspace(ws);
      expect((await connections.check(PHI, 1)).kind).toBe("failed");
      expect(stateOf(PHI, 1)).toMatchObject({ state: "needs_reentry", reason });
      expect(credentials.forUser(PHI, 1)).toEqual({ ok: false, reason: "needs_reentry" });
    }
    slack.setWorkspace(WS_A);
    expect(await connections.check(PHI, 1)).toEqual({ kind: "ok" });
    expect(stateOf(PHI, 1)).toMatchObject({ state: "connected" });
    expect(lines.slice(1)).toEqual([
      "[catchup] TOKEN_CHECK user=7 workspace=1 result=token_rejected",
      "[catchup] TOKEN_NEEDS_REENTRY user=7 workspace=1 cause=slack_rejected",
      "[catchup] TOKEN_CHECK user=7 workspace=1 result=scope_extra",
      "[catchup] TOKEN_NEEDS_REENTRY user=7 workspace=1 cause=scope_changed",
      "[catchup] TOKEN_CHECK user=7 workspace=1 result=workspace_mismatch",
      "[catchup] TOKEN_NEEDS_REENTRY user=7 workspace=1 cause=workspace_changed",
      "[catchup] TOKEN_CHECK user=7 workspace=1 result=ok",
    ]);
  });

  it("Slack không trả lời được: giữ nguyên trạng thái", async () => {
    await connections.save(PHI, 1, TOKEN_A);
    slack.unreachable = "timeout";
    expect(await connections.check(PHI, 1)).toEqual({ kind: "failed", failure: { reason: "slack_unreachable" } });
    expect(stateOf(PHI, 1)).toMatchObject({ state: "connected", checkedAt: AT });
    expect(await connections.check(PHI, 2)).toEqual({ kind: "unusable", reason: "not_connected" });
    expect(await connections.check(PHI, 9)).toEqual({ kind: "unusable", reason: "workspace_not_found" });
  });

  it("token được thay trong lúc đang kiểm: kết quả cũ không ghi đè", async () => {
    await connections.save(PHI, 1, TOKEN_A);
    const checking = new SlackCredentials({
      ...deps,
      slack: { authTest: async () => { await connections.save(PHI, 1, TOKEN_A2); return { ok: false, failure: { kind: "slack_error", code: "token_revoked" } }; } },
    });
    expect((await checking.verify(PHI, 1)).kind).toBe("failed");
    expect(stateOf(PHI, 1)).toMatchObject({ state: "connected", tokenHint: "…ZZZZ" });
  });

  it("reportFailure: chỉ lỗi từ chối chính token mới đánh dấu", async () => {
    await connections.save(PHI, 1, TOKEN_A);
    const credential = credentials.forUser(PHI, 1);
    if (!credential.ok) throw new Error("phải kết nối");
    credentials.reportFailure(credential, { kind: "rate_limited", retryAfterSec: 1 });
    credentials.reportFailure(credential, { kind: "slack_error", code: "channel_not_found" });
    expect(stateOf(PHI, 1)).toMatchObject({ state: "connected" });
    credentials.reportFailure(credential, { kind: "slack_error", code: "token_revoked" });
    expect(stateOf(PHI, 1)).toMatchObject({ state: "needs_reentry", reason: "slack_rejected" });
  });
});

describe("174 AC-8, AC-11 thay, xoá, không lộ", () => {
  it("thay: chỉ còn token mới; xoá: mất hẳn hàng, không gọi Slack, xoá lại vẫn được; người khác không bị đụng", async () => {
    await connections.save(PHI, 1, TOKEN_A);
    await connections.save(MAI, 1, TOKEN_A);
    const old = repository.of(PHI, 1)!.sealedToken;
    await connections.save(PHI, 1, TOKEN_A2);
    expect(JSON.stringify(rows())).not.toContain(old);
    expect(credentials.forUser(PHI, 1)).toMatchObject({ token: TOKEN_A2 });
    slack.calls.length = 0;
    expect(connections.remove(PHI, 1)).toEqual({ ok: true });
    expect(connections.remove(PHI, 1)).toEqual({ ok: true });
    expect(connections.remove(PHI, 9)).toEqual({ ok: false, error: "workspace_not_found" });
    expect([slack.calls, rows().map((r) => r["user_id"])]).toEqual([[], [MAI]]);
    expect(lines.slice(2)).toEqual(["[catchup] TOKEN_SAVED by=7 workspace=1 replaced=yes", "[catchup] TOKEN_DELETED by=7 workspace=1"]);
  });

  it("không dòng log, view hay kết quả nào có token, host (trong log) hay mã của Slack", async () => {
    const results = [await connections.save(PHI, 1, TOKEN_A), await connections.save(PHI, 2, TOKEN_A), await connections.check(PHI, 1), connections.list(PHI)];
    expect(JSON.stringify(results)).not.toMatch(/xoxp|T-duan|U-duan|"E1"/);
    expect(lines.join("\n")).not.toMatch(/xoxp|AAAA|duan|T-|U-|E1|scope=/);
  });
});
