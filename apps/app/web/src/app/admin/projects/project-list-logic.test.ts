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
  restrictedErrorView,
  restrictedView,
  rowIsNew,
  selfGrantsView,
  sourceLine,
  type ProjectManageDto,
  type ProjectManageRowDto,
} from "./project-list-logic.ts";

const T1 = "2026-11-30T02:15:00Z";
const ASOF = "2026-12-01T03:00:00Z";

function row(seq: number, over: Partial<ProjectManageRowDto> = {}): ProjectManageRowDto {
  return { seq, title: `Board ${seq}`, owner: "fake", ownerType: "org", number: seq, source: "app", memberCount: 0, restricted: false, activity: [], ...over };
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

const selfGranted = (userId: number, at: string, isNew = false, username: string | null = `user-${userId}`) => ({ kind: "self_granted", userId, username, at, isNew });

describe("119 AC-14 projectsNewBadge theo loại mục (UI-6)", () => {
  it("chỉ board mới → đúng chuỗi 120a", () => {
    expect(projectsNewBadge(data([row(2, { activity: [added(true)] })]))?.description).toBe("1 board mới do người khác thêm");
  });
  it("chỉ tự cấp → câu tự cấp; cả hai → nối bằng dấu phẩy; số = newCount", () => {
    const onlySelf = projectsNewBadge(data([row(2, { activity: [added(false), selfGranted(7, T1, true), selfGranted(8, T1, true)] })]));
    expect(onlySelf).toEqual({ count: 2, tone: "info", testId: "admin-projects-new-badge", description: "2 lượt tự cấp quyền xem mới" });
    const both = projectsNewBadge(data([row(2, { activity: [added(true), selfGranted(7, T1, true)] }), row(3, { activity: [selfGranted(9, T1, true)] })]));
    expect(both?.count).toBe(3);
    expect(both?.description).toBe("1 board mới do người khác thêm, 2 lượt tự cấp quyền xem mới");
  });
  it("tổng 0 → không huy hiệu; loại lạ → câu 120a với newCount", () => {
    expect(projectsNewBadge(data([row(2, { activity: [selfGranted(7, T1, false)] })]))).toBeNull();
    expect(projectsNewBadge(data([row(2, { activity: [{ kind: "other", userId: 7, username: "x", at: T1, isNew: true }] })]))?.description).toBe(
      "1 board mới do người khác thêm",
    );
  });
});

describe("119 AC-14 chip Mới theo mọi loại mục", () => {
  it("lượt tự cấp isNew → hàng có chip, cộng dồn suốt lần xem", () => {
    const d = data([row(1, { activity: [added(false)] }), row(2, { activity: [added(false), selfGranted(7, T1, true)] })]);
    expect(rowIsNew(d.projects[1]!, new Set())).toBe(true);
    expect([...markNewSeqs(new Set(), d)]).toEqual([2]);
  });
});

describe("119 UI-4 selfGrantsView", () => {
  const now = new Date(ASOF);
  it("không có lượt tự cấp → null (không render khối)", () => {
    expect(selfGrantsView(row(1, { activity: [added(false)] }), now)).toBeNull();
  });
  it("mới nhất trước, 3 lượt hiện, còn lại vào phần mở thêm; tên, thời điểm ngắn và đầy đủ", () => {
    const at = (m: number) => `2026-12-01T02:0${m}:00Z`;
    const view = selfGrantsView(row(2, { activity: [added(false), ...[1, 2, 3, 4, 5].map((m) => selfGranted(m, at(m)))] }), now);
    expect(view?.shown.map((g) => g.name)).toEqual(["user-5", "user-4", "user-3"]);
    expect(view?.more.map((g) => g.name)).toEqual(["user-2", "user-1"]);
    expect(view?.shown[0]).toMatchObject({ at: at(5) });
    expect(view?.shown[0]?.full).toMatch(/^01\/12\/2026 \d{2}:05$/);
    expect(view?.moreLabel).toBe("Và 2 lượt khác");
  });
  it("tài khoản không còn → câu riêng; ≤ 3 lượt → không có phần mở thêm", () => {
    const view = selfGrantsView(row(2, { activity: [selfGranted(7, T1, false, null)] }), now);
    expect(view?.shown.map((g) => g.name)).toEqual(["Tài khoản không còn"]);
    expect(view?.more).toEqual([]);
  });
});

describe("119 UI-5 restrictedView / restrictedErrorView", () => {
  it("đã lưu, không đang gửi: checked theo server, dòng trạng thái có chữ", () => {
    expect(restrictedView(true, null)).toEqual({ checked: true, busy: false, status: "Member không tự cấp được" });
    expect(restrictedView(false, null)).toEqual({ checked: false, busy: false, status: "Member tự cấp được" });
  });
  it("đang gửi: checked = giá trị mới (lạc quan), bận, Đang lưu…", () => {
    expect(restrictedView(false, true)).toEqual({ checked: true, busy: true, status: "Đang lưu…" });
  });
  it("lỗi theo mã: project_not_found làm mới danh sách; còn lại unknown", () => {
    expect(restrictedErrorView("project_not_found")).toEqual({ code: "project_not_found", text: "Không lưu được: board không còn được theo dõi.", refresh: true });
    expect(restrictedErrorView("unknown")).toEqual({ code: "unknown", text: "Không lưu được, hãy thử lại.", refresh: false });
  });
});

describe("119 UI-4 câu giải thích cờ hạn chế", () => {
  it("câu cuối phương án D (Mở sẵn)", async () => {
    const { listCopy, restrictedDefault } = await import("./project-list-copy.ts");
    expect(restrictedDefault).toBe("Board member thêm hạn chế sẵn để chỉ người thêm và admin xem; các board khác không hạn chế sẵn.");
    expect(listCopy.restrictedHelp).toContain("Công tắc Hạn chế chặn member tự cấp quyền xem board đó khi dán URL ở Thêm project.");
  });
});
