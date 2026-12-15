import { beforeEach, describe, expect, it } from "vitest";
import type { AccountCreated } from "../../../../../shared/events/identity-events.ts";
import { InProcessEventBus } from "../../../../../shared/infrastructure/events/in-process-event-bus.ts";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import type { TranslationReady } from "../../../shared/events/translation-events.ts";
import { trackedProjectId } from "../domain/issue.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { MarkUnreadOnTranslationReady } from "./mark-unread-on-translation-ready.ts";
import { StartViewerReadState } from "./start-viewer-read-state.ts";

const pid = trackedProjectId({ owner: "fake", ownerType: "org", number: 1 });
const T1 = "2026-12-01T03:00:00.000Z";
const T2 = "2026-12-01T04:00:00.000Z";
const T3 = "2026-12-01T05:00:00.000Z";
const created = (userId: number, at: string, role: "admin" | "member" = "member"): AccountCreated => ({
  type: "AccountCreated", userId, viewerId: `user:${userId}`, role, occurredAt: at,
});
const ready = (at: string): TranslationReady => ({
  type: "TranslationReady", projectId: pid, issueId: "I", contents: [{ contentId: "comment:c1", reason: "new_comment" }], occurredAt: at,
});

describe("103 AC-4 StartViewerReadState: mốc đọc của tài khoản mới", () => {
  let repo: SqliteTrackingRepository;
  let uow: SqliteUnitOfWork;
  let bus: InProcessEventBus;
  beforeEach(() => {
    const db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    uow = new SqliteUnitOfWork(db);
    bus = new InProcessEventBus();
    bus.subscribe("AccountCreated", new StartViewerReadState(repo).handle);
    bus.subscribe("TranslationReady", new MarkUnreadOnTranslationReady(repo).handle);
    repo.ensureProject({ id: pid, owner: "fake", ownerType: "org", number: 1 });
    repo.saveIssue({ id: "I", projectId: pid, ghUpdatedAt: T1, closed: false, contentsLoaded: true, repo: "acme/web", number: 12, url: "u", assignees: [] });
  });

  it("bản dịch trước lúc tạo là đã đọc; bản dịch sau lúc tạo là chưa đọc (kể cả comment của chính người đó)", () => {
    uow.run(() => bus.publish([ready(T1)]));
    uow.run(() => bus.publish([created(2, T2)]));
    expect(repo.getReadStart("user:2")).toBe(T2);
    expect(repo.getReadState("user:2", "I")?.unreadSince).toBeNull();
    expect(repo.getReadState("user:1", "I")?.unreadSince).toBe(T1); // người không có mốc vẫn thấy chưa đọc
    uow.run(() => bus.publish([ready(T3)]));
    expect(repo.getReadState("user:2", "I")).toEqual({ unreadSince: T3, lastTranslatedAt: T3, assignedAt: null });
  });

  it("idempotent: gọi hai lần cùng người không đổi mốc đã có", () => {
    uow.run(() => bus.publish([created(2, T2, "admin"), created(2, T3, "admin")]));
    expect(repo.getReadStart("user:2")).toBe(T2);
  });
});
