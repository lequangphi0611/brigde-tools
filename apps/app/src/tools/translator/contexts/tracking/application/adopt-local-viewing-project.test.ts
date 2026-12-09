import { beforeEach, describe, expect, it } from "vitest";
import { InProcessEventBus } from "../../../../../shared/infrastructure/events/in-process-event-bus.ts";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import type { FirstAdminCreated } from "../../../../../shared/events/identity-events.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { AdoptLocalViewingProject } from "./adopt-local-viewing-project.ts";

const view = (db: Database) => db.raw.prepare("SELECT viewer_id, project_id, selected_at FROM viewing_project ORDER BY viewer_id").all();

/** L3 cấm tool import context nền tảng nên "bên phát" được giả bằng UnitOfWork + bus (như SetUpFirstAdmin: publish trong transaction). */
const event = (viewerId = "user:1"): FirstAdminCreated => ({ type: "FirstAdminCreated", userId: 1, viewerId, occurredAt: "2026-12-01T03:00:00.000Z" });

describe("029 AC-9 AdoptLocalViewingProject (tích hợp SQLite + bus)", () => {
  let db: Database;
  let bus: InProcessEventBus;
  let publish: () => void;

  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    for (const n of [1, 2]) db.raw.prepare("INSERT INTO tracked_project (id, owner, owner_type, number, seq) VALUES (?, 'a', 'org', ?, ?)").run(`org:a/${n}`, n, n);
    bus = new InProcessEventBus();
    bus.subscribe("FirstAdminCreated", new AdoptLocalViewingProject(new SqliteTrackingRepository(db)).handle);
    const unitOfWork = new SqliteUnitOfWork(db);
    publish = () => unitOfWork.run(() => bus.publish([event()]));
  });

  const seed = (viewer: string, project: string, at: string) =>
    db.raw.prepare("INSERT INTO viewing_project (viewer_id, project_id, selected_at) VALUES (?, ?, ?)").run(viewer, project, at);

  it("hàng local thành user:1, selected_at giữ nguyên, không còn local", () => {
    seed("local", "org:a/2", "2026-11-30T00:00:00.000Z");
    publish();
    expect(view(db)).toEqual([{ viewer_id: "user:1", project_id: "org:a/2", selected_at: "2026-11-30T00:00:00.000Z" }]);
  });

  it("không có hàng local → không đổi gì", () => {
    publish();
    expect(view(db)).toEqual([]);
  });

  it("đã có hàng user:1 → giữ hàng user:1, hàng local không đổi", () => {
    seed("local", "org:a/2", "2026-11-30T00:00:00.000Z");
    seed("user:1", "org:a/1", "2026-11-29T00:00:00.000Z");
    publish();
    expect(view(db)).toEqual([
      { viewer_id: "local", project_id: "org:a/2", selected_at: "2026-11-30T00:00:00.000Z" },
      { viewer_id: "user:1", project_id: "org:a/1", selected_at: "2026-11-29T00:00:00.000Z" },
    ]);
  });

  it("handler ném lỗi → transaction của bên phát rollback (hàng local còn, ghi cùng transaction bị huỷ)", () => {
    seed("local", "org:a/2", "2026-11-30T00:00:00.000Z");
    bus.subscribe("FirstAdminCreated", () => {
      throw new Error("boom");
    });
    const unitOfWork = new SqliteUnitOfWork(db);
    expect(() =>
      unitOfWork.run(() => {
        db.raw.prepare("INSERT INTO setting (key, value) VALUES ('x.y', '1')").run();
        bus.publish([event()]);
      }),
    ).toThrow("boom");
    expect(db.raw.prepare("SELECT count(*) n FROM setting").get()).toEqual({ n: 0 });
    expect(view(db)).toEqual([{ viewer_id: "local", project_id: "org:a/2", selected_at: "2026-11-30T00:00:00.000Z" }]);
  });
});
