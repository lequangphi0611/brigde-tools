import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadMigrations, runMigrations } from "../../../../../shared/infrastructure/sqlite/migrations.ts";
import { openDatabase, type Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { MemorySettingStore } from "../../../../../shared/testing/memory-setting-store.ts";
import { MAX_WORKSPACES } from "../domain/allowed-workspace.ts";
import { SqliteAllowedWorkspaceRepository } from "../infrastructure/sqlite-allowed-workspace-repository.ts";
import { GATEWAY_CONFIRMATION_SETTING_KEY, readConfirmedGateway, SLACK_DOMAIN_SETTING_KEY, SourceSettings } from "./source-settings.ts";

const AT = "2026-12-24T01:00:00.000Z";
const ADMIN = 7;
const ORG = "congty.enterprise.slack.com";

let db: Database;
let settings: MemorySettingStore;
let gateway: { fingerprint: string; maskedBaseUrl: string } | null;
let lines: string[];
let source: SourceSettings;
/** Người đang kết nối ở từng workspace (174). */
let connected: Map<number, number>;
/** Workspace mà memo đang chạy có đọc (178). */
let runningIn: Set<number>;
let stopped: number[];
let failRemove: boolean;

beforeEach(() => {
  db = openDatabase(":memory:");
  runMigrations(db, loadMigrations());
  settings = new MemorySettingStore();
  gateway = { fingerprint: "a1b2c3d4", maskedBaseUrl: "https://ai…st" };
  lines = [];
  connected = new Map();
  runningIn = new Set();
  stopped = [];
  failRemove = false;
  source = new SourceSettings({
    settings,
    workspaces: new SqliteAllowedWorkspaceRepository(db),
    connections: {
      countForWorkspace: (id) => connected.get(id) ?? 0,
      deleteForWorkspace: (id) => {
        if (failRemove) throw new Error("DB hỏng");
        const n = connected.get(id) ?? 0;
        connected.delete(id);
        return n;
      },
    },
    memoRuns: { isRunningIn: (id) => runningIn.has(id), stopIn: (id) => void (stopped.push(id), runningIn.clear()) },
    gateway: { read: () => gateway },
    unitOfWork: new SqliteUnitOfWork(db),
    clock: { now: () => new Date(AT) },
    log: (line) => void lines.push(line),
  });
});
afterEach(() => db.close());

const remove = (id: number, confirmed = false) => source.removeWorkspace(id, ADMIN, { confirmed });

describe("173 cấu hình trống", () => {
  it("chưa có gì", () => {
    expect(source.view()).toEqual({ domain: null, workspaces: [], gateway: { status: "not_confirmed", current: gateway, confirmed: null } });
    expect(lines).toEqual([]);
  });
});

describe("173 AC-2 domain", () => {
  it("lưu host đầy đủ, chữ thường", () => {
    for (const [raw, saved] of [["  Tencongty ", "tencongty.slack.com"], ["tencongty.slack.com", "tencongty.slack.com"], ["Tencongty.enterprise.slack.com", "tencongty.enterprise.slack.com"]] as const) {
      expect(source.setDomain(raw, ADMIN)).toEqual({ ok: true });
      expect(source.view().domain).toBe(saved);
    }
    expect(lines).toEqual(["[catchup] DOMAIN_SET by=7 kind=workspace", "[catchup] DOMAIN_SET by=7 kind=enterprise"]);
  });

  it("sai dạng → invalid_domain, không ghi", () => {
    for (const raw of ["", "https://a.slack.com", "a.slack.com.evil.test", "a.b", "a_b"]) expect([raw, source.setDomain(raw, ADMIN)]).toEqual([raw, { ok: false, error: "invalid_domain" }]);
    expect([settings.writes, lines]).toEqual([0, []]);
  });

  it("còn workspace: đổi domain bị từ chối, gửi lại domain cũ thì được; danh sách trống thì đổi được", () => {
    source.setDomain(ORG, ADMIN);
    source.addWorkspace({ name: "A", host: "duan-a" }, ADMIN);
    expect(source.setDomain("khac.enterprise.slack.com", ADMIN)).toEqual({ ok: false, error: "workspaces_exist" });
    expect(source.view().domain).toBe(ORG);
    expect(source.setDomain(ORG, ADMIN)).toEqual({ ok: true });
    remove(1);
    expect(source.setDomain("khac.enterprise.slack.com", ADMIN)).toEqual({ ok: true });
  });

  it("giá trị lưu hỏng đọc như chưa đặt", () => {
    settings.set(SLACK_DOMAIN_SETTING_KEY, "https://hong");
    expect(source.view().domain).toBeNull();
  });
});

describe("173 AC-3, AC-4 workspace", () => {
  it("thêm hai workspace của một tổ chức rồi xoá một", () => {
    source.setDomain(ORG, ADMIN);
    expect(source.addWorkspace({ name: " Dự án  A ", host: "Duan-A.slack.com" }, ADMIN)).toEqual({ ok: true });
    expect(source.addWorkspace({ name: "Dự án B", host: "duan-b" }, ADMIN)).toEqual({ ok: true });
    expect(source.view().workspaces).toEqual([
      { id: 1, name: "Dự án A", host: "duan-a.slack.com", addedAt: AT, connections: 0, memoRunning: false },
      { id: 2, name: "Dự án B", host: "duan-b.slack.com", addedAt: AT, connections: 0, memoRunning: false },
    ]);
    expect(remove(1)).toEqual({ ok: true });
    expect([remove(1), remove(1, true)]).toEqual([{ ok: false, error: "workspace_not_found" }, { ok: false, error: "workspace_not_found" }]);
    expect(source.view().workspaces.map((w) => w.id)).toEqual([2]);
  });

  it("178 AC-2 còn người kết nối hoặc còn memo chạy mà chưa xác nhận: không xoá, không dừng memo, không log; view nói trước phần sẽ mất", () => {
    source.setDomain(ORG, ADMIN);
    source.addWorkspace({ name: "A", host: "duan-a" }, ADMIN);
    lines.length = 0;
    for (const [people, memo] of [[2, false], [0, true]] as const) {
      connected = new Map([[1, people]]);
      runningIn = new Set(memo ? [1] : []);
      expect(source.view().workspaces).toMatchObject([{ id: 1, connections: people, memoRunning: memo }]);
      expect(remove(1)).toEqual({ ok: false, error: "workspace_in_use" });
      expect([source.view().workspaces.length, connected.get(1), stopped, lines]).toEqual([1, people, [], []]);
    }
  });

  it("178 AC-1 đã xác nhận: xoá kết nối của mọi người và workspace, rồi dừng memo; workspace khác giữ nguyên", () => {
    source.setDomain(ORG, ADMIN);
    for (const x of ["a", "b"]) source.addWorkspace({ name: x, host: `duan-${x}` }, ADMIN);
    lines.length = 0;
    connected = new Map([[1, 2], [2, 1]]);
    runningIn = new Set([1]);
    expect(remove(1, true)).toEqual({ ok: true });
    expect([source.view().workspaces.map((w) => [w.id, w.connections]), stopped]).toEqual([[[2, 1]], [1]]);
    expect(lines).toEqual(["[catchup] WORKSPACE_REMOVED by=7 workspace=1 connections=2"]);
  });

  it("178 AC-1 xoá lỗi giữa chừng: workspace còn nguyên, không dừng memo", () => {
    source.setDomain(ORG, ADMIN);
    source.addWorkspace({ name: "A", host: "duan-a" }, ADMIN);
    failRemove = true;
    expect(() => remove(1, true)).toThrow();
    expect([source.view().workspaces.length, stopped]).toEqual([1, []]);
  });

  it("các ca từ chối không ghi gì", () => {
    const add = (name: string, host: string) => source.addWorkspace({ name, host }, ADMIN);
    expect(add("A", "duan-a")).toEqual({ ok: false, error: "domain_not_set" });
    source.setDomain("duan-a", ADMIN);
    expect(add(" ", "duan-a")).toEqual({ ok: false, error: "invalid_workspace_name" });
    expect(add("A", "https://duan-a.slack.com")).toEqual({ ok: false, error: "invalid_workspace_host" });
    expect(add("A", "duan-b")).toEqual({ ok: false, error: "host_outside_domain" });
    expect(add("A", "duan-a")).toEqual({ ok: true });
    expect(add("B", "duan-a")).toEqual({ ok: false, error: "workspace_exists" });
    expect(source.view().workspaces).toHaveLength(1);
  });

  it("quá số tối đa", () => {
    source.setDomain(ORG, ADMIN);
    for (let i = 0; i < MAX_WORKSPACES; i++) expect(source.addWorkspace({ name: `W${i}`, host: `w${i}` }, ADMIN)).toEqual({ ok: true });
    expect(source.addWorkspace({ name: "Thêm", host: "them" }, ADMIN)).toEqual({ ok: false, error: "workspace_limit" });
    expect(source.addWorkspace({ name: "w0", host: "them" }, ADMIN)).toEqual({ ok: false, error: "workspace_name_taken" });
  });
});

describe("173 AC-5, AC-6, AC-7 xác nhận gateway", () => {
  it("xác nhận đúng dấu vân hiện tại; đổi base URL → changed; đổi về → confirmed", () => {
    expect(readConfirmedGateway(settings)).toBeNull();
    expect(source.confirmGateway("a1b2c3d4", ADMIN)).toEqual({ ok: true });
    expect(source.view().gateway).toEqual({ status: "confirmed", current: gateway, confirmed: { fingerprint: "a1b2c3d4", confirmedAt: AT } });
    expect(readConfirmedGateway(settings)).toBe("a1b2c3d4");
    expect(JSON.parse(settings.get(GATEWAY_CONFIRMATION_SETTING_KEY)!)).toEqual({ fingerprint: "a1b2c3d4", confirmedAt: AT, confirmedBy: ADMIN });

    gateway = { fingerprint: "00000000", maskedBaseUrl: "https://…" };
    expect(source.view().gateway.status).toBe("changed");
    gateway = { fingerprint: "a1b2c3d4", maskedBaseUrl: "https://…" };
    expect(source.view().gateway.status).toBe("confirmed");
  });

  it("dấu vân đang nhìn đã cũ, sai dạng, hoặc chưa có gateway → từ chối, giữ bản xác nhận cũ", () => {
    source.confirmGateway("a1b2c3d4", ADMIN);
    gateway = { fingerprint: "00000000", maskedBaseUrl: "https://…" };
    expect(source.confirmGateway("a1b2c3d4", ADMIN)).toEqual({ ok: false, error: "gateway_changed" });
    expect(source.confirmGateway("A1B2C3D4", ADMIN)).toEqual({ ok: false, error: "invalid_input" });
    gateway = null;
    expect(source.confirmGateway("a1b2c3d4", ADMIN)).toEqual({ ok: false, error: "no_gateway" });
    expect(source.view().gateway).toEqual({ status: "no_gateway", current: null, confirmed: { fingerprint: "a1b2c3d4", confirmedAt: AT } });
    expect(readConfirmedGateway(settings)).toBe("a1b2c3d4");
  });

  it("bản xác nhận hỏng → not_confirmed", () => {
    settings.set(GATEWAY_CONFIRMATION_SETTING_KEY, "{");
    expect(source.view().gateway.status).toBe("not_confirmed");
    expect(readConfirmedGateway(settings)).toBeNull();
  });
});

describe("173 AC-8 log", () => {
  it("chỉ mã, userId, id workspace", () => {
    source.setDomain(ORG, ADMIN);
    source.addWorkspace({ name: "Dự án mật", host: "duan-mat" }, ADMIN);
    source.confirmGateway("a1b2c3d4", ADMIN);
    remove(1);
    expect(lines).toEqual([
      "[catchup] DOMAIN_SET by=7 kind=enterprise",
      "[catchup] WORKSPACE_ADDED by=7 workspace=1",
      "[catchup] GATEWAY_CONFIRMED by=7",
      "[catchup] WORKSPACE_REMOVED by=7 workspace=1 connections=0",
    ]);
  });
});
