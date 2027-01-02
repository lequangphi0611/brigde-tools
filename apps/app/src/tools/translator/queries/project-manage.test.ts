import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import type { ProjectAudience } from "../contexts/tracking/application/project-audience.port.ts";
import { SqliteProjectActivitySeen } from "../contexts/tracking/infrastructure/sqlite-project-activity-seen.ts";
import { SqliteTrackingRepository } from "../contexts/tracking/infrastructure/sqlite-tracking-repository.ts";
import { ProjectManageQuery } from "./project-manage.ts";

// 120a AC-13: read model màn project, mốc đã xem.

const T1 = "2026-11-30T02:15:00.000Z";
const T2 = "2026-12-01T00:00:00.000Z";
const NOW = "2026-12-01T03:00:00.000Z";
const P1 = "org:fake/1";
const P2 = "org:fake/2";
const P3 = "org:fake/3";

const ON = { state: "on", pausedAt: null, pausedBy: null };

describe("120a AC-13 ProjectManageQuery", () => {
  let tracking: SqliteTrackingRepository;
  let seen: SqliteProjectActivitySeen;
  let query: ProjectManageQuery;
  const audience: ProjectAudience = {
    audienceOf: (ids) => new Map(ids.filter((id) => id === P2).map((id) => [id, { memberIds: [7, 9], activeInviteCount: 1 }])),
    usernamesOf: (ids) => new Map(ids.filter((id) => id !== 5).map((id) => [id, `user${id}`])),
  };

  beforeEach(() => {
    const db = openAppStorage({ path: ":memory:" });
    tracking = new SqliteTrackingRepository(db);
    seen = new SqliteProjectActivitySeen(db);
    const clock = new ControllableClock();
    clock.set(NOW);
    query = new ProjectManageQuery({ tracking, audience, seen, unitOfWork: new SqliteUnitOfWork(db), clock });
    const base = { owner: "fake", ownerType: "org" as const, statusField: "Status", closedStatuses: [] };
    tracking.insertProject({ ...base, id: P1, number: 1, source: "config", addedBy: null });
    tracking.setProjectTitle(P1, "Fake Project");
    tracking.insertProject({ ...base, id: P2, number: 2, source: "app", addedBy: { userId: 7, at: T1 } });
    tracking.insertProject({ ...base, id: P3, number: 3, source: "app", addedBy: { userId: 1, at: T1 } });
  });

  it("board theo seq; board config activity []; mục của 7 có username; memberCount từ người xem", () => {
    const view = query.get({ viewer: "user:1", viewerUserId: 1 });
    expect(view.asOf).toBe(NOW);
    expect(view.seenUpTo).toBeNull();
    expect(view.projects).toEqual([
      { seq: 1, title: "Fake Project", owner: "fake", ownerType: "org", number: 1, source: "config", restricted: false, scan: ON, memberCount: 0, activity: [] },
      { seq: 2, title: null, owner: "fake", ownerType: "org", number: 2, source: "app", restricted: false, scan: ON, memberCount: 2, activity: [{ kind: "added", userId: 7, username: "user7", at: T1, isNew: true }] },
      { seq: 3, title: null, owner: "fake", ownerType: "org", number: 3, source: "app", restricted: false, scan: ON, memberCount: 0, activity: [{ kind: "added", userId: 1, username: "user1", at: T1, isNew: false }] },
    ]);
    expect(view.newCount).toBe(1);
  });

  it("mốc đã xem: advance ≥ T1 → không mới; nhỏ hơn mốc đã lưu giữ mốc cũ; theo người xem", () => {
    seen.advance("user:1", T2);
    expect(query.get({ viewer: "user:1", viewerUserId: 1 })).toMatchObject({ seenUpTo: T2, newCount: 0 });
    seen.advance("user:1", "2026-11-01T00:00:00.000Z");
    expect(query.get({ viewer: "user:1", viewerUserId: 1 })).toMatchObject({ seenUpTo: T2, newCount: 0 });
    // user:3 chưa xem: thấy cả mục của 7 và của 1 là mới.
    expect(query.get({ viewer: "user:3", viewerUserId: 3 }).newCount).toBe(2);
    // mốc đúng bằng T1 → không mới (chỉ `at > seenUpTo`).
    seen.advance("user:3", T1);
    expect(query.get({ viewer: "user:3", viewerUserId: 3 }).newCount).toBe(0);
  });

  it("tài khoản không còn → username null; board đã gỡ không có và không tính vào newCount", () => {
    tracking.insertProject({ owner: "fake", ownerType: "org", statusField: "Status", closedStatuses: [], id: "org:fake/4", number: 4, source: "app", addedBy: { userId: 5, at: T2 } });
    expect(query.get({ viewer: "user:1", viewerUserId: 1 }).projects.find((p) => p.seq === 4)?.activity).toEqual([{ kind: "added", userId: 5, username: null, at: T2, isNew: true }]);
    tracking.markProjectRemoved(P2, NOW);
    tracking.markProjectRemoved("org:fake/4", NOW);
    const view = query.get({ viewer: "user:1", viewerUserId: 1 });
    expect(view.projects.map((p) => p.seq)).toEqual([1, 3]);
    expect(view.newCount).toBe(0);
  });
});

describe("119 AC-11 ProjectManageQuery: lượt tự cấp, cờ hạn chế", () => {
  const T3 = "2026-12-01T01:00:00.000Z";
  let tracking: SqliteTrackingRepository;
  let seen: SqliteProjectActivitySeen;
  let query: ProjectManageQuery;
  const names = new Map([[1, "admin"], [7, "m7"], [8, "m8"]]);
  const audience: ProjectAudience = {
    audienceOf: () => new Map(),
    usernamesOf: (ids) => new Map(ids.flatMap((id) => (names.has(id) ? [[id, names.get(id)!] as const] : []))),
  };

  beforeEach(() => {
    const db = openAppStorage({ path: ":memory:" });
    tracking = new SqliteTrackingRepository(db);
    seen = new SqliteProjectActivitySeen(db);
    const clock = new ControllableClock();
    clock.set(NOW);
    query = new ProjectManageQuery({ tracking, audience, seen, unitOfWork: new SqliteUnitOfWork(db), clock });
    const base = { owner: "fake", ownerType: "org" as const, statusField: "Status", closedStatuses: [] };
    tracking.insertProject({ ...base, id: P1, number: 1, source: "config", addedBy: null });
    tracking.insertProject({ ...base, id: P2, number: 2, source: "app", addedBy: { userId: 1, at: T1 } });
    tracking.insertProject({ ...base, id: P3, number: 3, source: "app", addedBy: { userId: 7, at: T1 }, restricted: true });
    tracking.recordSelfGrant(P2, 8, T3);
    tracking.recordSelfGrant(P2, 7, T2);
    tracking.recordSelfGrant(P1, 8, T3);
    seen.advance("user:1", T2);
  });

  it("activity: mục added trước, rồi self_granted theo at tăng dần; isNew theo luật 120a; newCount cộng cả hai loại; restricted theo cột", () => {
    const view = query.get({ viewer: "user:1", viewerUserId: 1 });
    const p2 = view.projects.find((p) => p.seq === 2);
    expect(p2?.activity).toEqual([
      { kind: "added", userId: 1, username: "admin", at: T1, isNew: false },
      { kind: "self_granted", userId: 7, username: "m7", at: T2, isNew: false },
      { kind: "self_granted", userId: 8, username: "m8", at: T3, isNew: true },
    ]);
    expect(view.projects.find((p) => p.seq === 1)?.activity).toEqual([{ kind: "self_granted", userId: 8, username: "m8", at: T3, isNew: true }]);
    expect(view.projects.map((p) => [p.seq, p.restricted])).toEqual([[1, false], [2, false], [3, true]]);
    expect(view.newCount).toBe(2);
  });

  it("người xem là member 8: mục của chính 8 không isNew", () => {
    const p2 = query.get({ viewer: "user:8", viewerUserId: 8 }).projects.find((p) => p.seq === 2);
    expect(p2?.activity.map((a) => [a.kind, a.userId, a.isNew])).toEqual([["added", 1, true], ["self_granted", 7, true], ["self_granted", 8, false]]);
  });

  it("tài khoản 7 bị xoá → username null", () => {
    names.delete(7);
    try {
      const p2 = query.get({ viewer: "user:1", viewerUserId: 1 }).projects.find((p) => p.seq === 2);
      expect(p2?.activity[1]).toEqual({ kind: "self_granted", userId: 7, username: null, at: T2, isNew: false });
    } finally {
      names.set(7, "m7");
    }
  });
});
