import { describe, expect, it } from "vitest";
import {
  addedByView,
  markNewSeqs,
  rowActions,
  nextSeenUpTo,
  pickProjectManage,
  projectListState,
  projectName,
  projectsNewBadge,
  rowIsNew,
  sourceLine,
  type ProjectManageDto,
  type ProjectManageRowDto,
} from "./project-list-logic.ts";

const T1 = "2026-11-30T02:15:00Z";
const ASOF = "2026-12-01T03:00:00Z";

function row(seq: number, over: Partial<ProjectManageRowDto> = {}): ProjectManageRowDto {
  return { seq, title: `Board ${seq}`, owner: "fake", ownerType: "org", number: seq, source: "app", memberCount: 0, activity: [], ...over };
}
const added = (isNew: boolean, username: string | null = "dong-nghiep") => ({ kind: "added", userId: 7, username, at: T1, isNew });
function data(projects: ProjectManageRowDto[], asOf = ASOF): ProjectManageDto {
  const newCount = projects.reduce((n, p) => n + p.activity.filter((a) => a.isNew).length, 0);
  return { asOf, seenUpTo: null, newCount, projects };
}

describe("projectsNewBadge (120a UI-5, AC-16)", () => {
  it("chưa tải / lỗi (undefined) hoặc newCount 0 → null", () => {
    expect(projectsNewBadge(undefined)).toBeNull();
    expect(projectsNewBadge(data([row(1), row(2, { activity: [added(false)] })]))).toBeNull();
  });

  it("n > 0 → số, tông info, testid không bắt đầu bằng nav-admin-, câu cho trình đọc màn hình", () => {
    const badge = projectsNewBadge({ ...data([]), newCount: 3 });
    expect(badge).toEqual({ count: 3, tone: "info", testId: "admin-projects-new-badge", description: "3 board mới do người khác thêm" });
    expect(badge?.testId?.startsWith("nav-admin-")).toBe(false);
  });
});

describe("nextSeenUpTo (UI-4: mốc đã xem chỉ gửi một lần cho mỗi asOf, chỉ khi có mục mới)", () => {
  const withNew = data([row(2, { activity: [added(true)] })]);

  it("có mục mới, chưa gửi → gửi asOf", () => {
    expect(nextSeenUpTo(withNew, null)).toBe(ASOF);
  });

  it("asOf đã gửi trong lần xem → không gửi lại", () => {
    expect(nextSeenUpTo(withNew, ASOF)).toBeNull();
  });

  it("lần tải mới (asOf khác) vẫn còn mục mới → gửi asOf mới", () => {
    expect(nextSeenUpTo({ ...withNew, asOf: "2026-12-01T03:05:00Z" }, ASOF)).toBe("2026-12-01T03:05:00Z");
  });

  it("không có mục mới (tải lại trang, board chính admin thêm) hoặc chưa tải → không gửi", () => {
    expect(nextSeenUpTo(data([row(1), row(3, { activity: [added(false, "fake-user")] })]), null)).toBeNull();
    expect(nextSeenUpTo(undefined, null)).toBeNull();
  });

  it("chuỗi một lần xem: gửi → dữ liệu sau khi lưu mốc (newCount 0) → không gửi thêm", () => {
    let lastSent: string | null = null;
    const sent: string[] = [];
    for (const d of [withNew, withNew, data([row(2, { activity: [added(false)] })], "2026-12-01T03:01:00Z")]) {
      const upTo = nextSeenUpTo(d, lastSent);
      if (upTo !== null) {
        sent.push(upTo);
        lastSent = upTo;
      }
    }
    expect(sent).toEqual([ASOF]);
  });
});

describe("markNewSeqs / rowIsNew (chip \"Mới\" giữ suốt lần xem)", () => {
  it("cộng dồn seq đã thấy mới; lần tải sau khi lưu mốc không xoá", () => {
    const first = markNewSeqs(new Set(), data([row(1), row(2, { activity: [added(true)] })]));
    expect([...first]).toEqual([2]);
    const afterSeen = data([row(1), row(2, { activity: [added(false)] })]);
    const second = markNewSeqs(first, afterSeen);
    expect(second).toBe(first);
    expect(rowIsNew(afterSeen.projects[1]!, second)).toBe(true);
    expect(rowIsNew(afterSeen.projects[0]!, second)).toBe(false);
  });

  it("board mới thêm trong lúc đang xem cũng được đánh dấu; chưa tải → giữ nguyên", () => {
    const prev: ReadonlySet<number> = new Set([2]);
    expect([...markNewSeqs(prev, data([row(2), row(4, { activity: [added(true)] })]))].sort()).toEqual([2, 4]);
    expect(markNewSeqs(prev, undefined)).toBe(prev);
  });

  it("hàng mới ở lần tải hiện tại có chip ngay (trước khi tập được cập nhật)", () => {
    expect(rowIsNew(row(5, { activity: [added(true)] }), new Set())).toBe(true);
  });
});

describe("trạng thái khối, tên, dòng nguồn, Thêm bởi", () => {
  it("projectListState: có dữ liệu → ok/empty (lỗi nền giữ bảng); chưa có → loading/error", () => {
    expect(projectListState(undefined, false)).toBe("loading");
    expect(projectListState(undefined, true)).toBe("error");
    expect(projectListState(data([]), false)).toBe("empty");
    expect(projectListState(data([row(1)]), true)).toBe("ok");
  });

  it("projectName: title, rỗng thì owner/number; sourceLine theo nguồn", () => {
    expect(projectName(row(1, { title: "Fake Project" }))).toBe("Fake Project");
    expect(projectName(row(2, { title: " " }))).toBe("fake/2");
    expect(projectName(row(3, { title: null }))).toBe("fake/3");
    expect(sourceLine(row(1, { source: "config" }))).toBe("fake/1 · Cấu hình");
    expect(sourceLine(row(2))).toBe("fake/2 · Thêm trong app");
  });

  it("addedByView: không ghi người thêm → none; tài khoản không còn → câu riêng; thời điểm ngắn + đầy đủ", () => {
    expect(addedByView(row(1), new Date(ASOF))).toEqual({ kind: "none" });
    const view = addedByView(row(2, { activity: [added(false)] }), new Date(ASOF));
    expect(view).toMatchObject({ kind: "added", name: "dong-nghiep", at: T1 });
    expect(view.kind === "added" && view.full).toMatch(/^\d{2}\/\d{2}\/2026 \d{2}:\d{2}$/);
    expect(addedByView(row(3, { activity: [added(false, null)] }), new Date(ASOF))).toMatchObject({ name: "Tài khoản không còn" });
  });

  it("pickProjectManage: hình lạ → ném", () => {
    expect(() => pickProjectManage(null)).toThrow();
    expect(() => pickProjectManage({ asOf: ASOF, newCount: 0 })).toThrow();
    expect(pickProjectManage(data([row(1)]))).toEqual(data([row(1)]));
  });
});

describe("rowActions (120a UI-2, 120b UI-1)", () => {
  it("board app: nút Quy tắc đóng và nút gỡ; board config: chỉ ghi chú cấu hình", () => {
    expect(rowActions(row(2, { source: "app" }))).toEqual({ closeRule: true, remove: true, configNote: false });
    expect(rowActions(row(1, { source: "config" }))).toEqual({ closeRule: false, remove: false, configNote: true });
  });
});
