import { describe, expect, it } from "vitest";
import {
  canRemoveFromBacklog,
  previewOf,
  refreshOnClose,
  removeDialogView,
  removeErrorCopy,
  removeResultOf,
  type RemovalPreview,
} from "./project-removal-logic.ts";
import { removalCopy } from "./project-removal-copy.ts";

const NAME = "Bảng thứ hai";
/** Copy member không có lệnh vận hành, số member, link mời có board (spec 120a, e2e AC-5/AC-6). */
const MEMBER_FORBIDDEN = ["config.json", "GH_HOST", "member mất quyền", "link mời có board"];
const textsOf = (v: ReturnType<typeof removeDialogView>): string[] =>
  [v.title, v.body, v.purge?.text, v.keep?.text, v.members?.text, v.error?.text].filter((s): s is string => typeof s === "string");

describe("previewOf (GET /api/projects/:seq/removal)", () => {
  it("removable true → ready với số; memberCount chỉ khi có", () => {
    expect(previewOf(200, { seq: 2, title: NAME, removable: true, purge: 1, keep: 1, memberCount: 2 })).toEqual({ kind: "ready", purge: 1, keep: 1, memberCount: 2 });
    expect(previewOf(200, { seq: 2, title: NAME, removable: true, purge: 0, keep: 3 })).toEqual({ kind: "ready", purge: 0, keep: 3, memberCount: null });
  });

  it("removable false + lý do đã biết → denied; lý do lạ → error", () => {
    expect(previewOf(200, { seq: 1, title: "x", removable: false, reason: "config_project" })).toEqual({ kind: "denied", reason: "config_project" });
    expect(previewOf(200, { seq: 2, removable: false, reason: "shared_with_others" })).toEqual({ kind: "denied", reason: "shared_with_others" });
    expect(previewOf(200, { seq: 2, removable: false, reason: "nope" })).toEqual({ kind: "error" });
  });

  it("404 project_not_found → gone; mạng, 5xx, 400, hình lạ → error", () => {
    expect(previewOf(404, { error: "project_not_found" })).toEqual({ kind: "gone" });
    expect(previewOf(404, undefined)).toEqual({ kind: "error" });
    expect(previewOf(null, undefined)).toEqual({ kind: "error" });
    expect(previewOf(500, { error: "x" })).toEqual({ kind: "error" });
    expect(previewOf(200, { removable: true, purge: [1], keep: 1 })).toEqual({ kind: "error" });
  });
});

describe("removeResultOf (DELETE /api/projects/:seq)", () => {
  it("200 → removed; 409 mã lý do; 404 project_not_found; còn lại unknown", () => {
    expect(removeResultOf(200, { seq: 2, purgedIssues: 1, keptIssues: 1 })).toEqual({ kind: "removed", removed: { seq: 2, purgedIssues: 1, keptIssues: 1 } });
    expect(removeResultOf(409, { error: "shared_with_others" })).toEqual({ kind: "failed", code: "shared_with_others" });
    expect(removeResultOf(409, { error: "not_adder" })).toEqual({ kind: "failed", code: "not_adder" });
    expect(removeResultOf(409, { error: "config_project" })).toEqual({ kind: "failed", code: "config_project" });
    expect(removeResultOf(404, { error: "project_not_found" })).toEqual({ kind: "failed", code: "project_not_found" });
    expect(removeResultOf(400, { error: "invalid_input" })).toEqual({ kind: "failed", code: "unknown" });
    expect(removeResultOf(500, undefined)).toEqual({ kind: "failed", code: "unknown" });
    expect(removeResultOf(null, undefined)).toEqual({ kind: "failed", code: "unknown" });
    expect(removeResultOf(200, { ok: true })).toEqual({ kind: "failed", code: "unknown" });
  });
});

describe("removeDialogView (120a UI-3, AC-16)", () => {
  const ready: RemovalPreview = { kind: "ready", purge: 1, keep: 1, memberCount: 2 };

  it("đang tải: tiêu đề hỏi, không nút gỡ, nút Huỷ", () => {
    const v = removeDialogView({ name: NAME, role: "admin", preview: null, removeError: null });
    expect(v).toMatchObject({ state: "loading", title: `Gỡ board ${NAME}?`, canSubmit: false, cancelLabel: "Huỷ", body: null });
  });

  it("lỗi tải: không nút gỡ (không gỡ khi chưa thấy số liệu)", () => {
    expect(removeDialogView({ name: NAME, role: "admin", preview: { kind: "error" }, removeError: null })).toMatchObject({ state: "error", canSubmit: false });
  });

  it("admin ready: có số member, câu thân admin, không hoàn tác, nút gỡ", () => {
    const v = removeDialogView({ name: NAME, role: "admin", preview: ready, removeError: null });
    expect(v.state).toBe("ready");
    expect(v.body).toBe(
      "App thôi theo dõi board và xoá dữ liệu của các issue chỉ có trên board này. Member được cấp board mất quyền xem; link mời có board này không cấp board này nữa.",
    );
    expect(v.purge).toEqual({
      count: 1,
      text: "Xoá 1 issue chỉ có trên board này, cùng bản dịch, trạng thái đã đọc, Quan tâm, Ghim; job dịch của các issue này bị huỷ.",
    });
    expect(v.keep).toEqual({ count: 1, text: "Giữ 1 issue còn trên board khác, chỉ bỏ khỏi board này." });
    expect(v.members).toEqual({ count: 2, text: "2 member mất quyền xem board này." });
    expect(v).toMatchObject({ irreversible: true, canSubmit: true, cancelLabel: "Huỷ", error: null });
  });

  it("số 0 có câu riêng", () => {
    const v = removeDialogView({ name: NAME, role: "admin", preview: { kind: "ready", purge: 0, keep: 0, memberCount: 0 }, removeError: null });
    expect([v.purge?.text, v.keep?.text, v.members?.text]).toEqual(["Không issue nào bị xoá.", "Không issue nào còn trên board khác.", "Chưa member nào được cấp board này."]);
  });

  it("member ready: không số member (kể cả khi server lỡ trả), copy member không có từ cấm", () => {
    const v = removeDialogView({ name: NAME, role: "member", preview: ready, removeError: null });
    expect(v.members).toBeNull();
    expect(v.body).toBe("App thôi theo dõi board và xoá dữ liệu của các issue chỉ có trên board này.");
    for (const t of textsOf(v)) for (const w of MEMBER_FORBIDDEN) expect(t).not.toContain(w);
  });

  it("shared_with_others (member): denied, không nút gỡ, nút Đóng, câu nhờ admin", () => {
    const v = removeDialogView({ name: NAME, role: "member", preview: { kind: "denied", reason: "shared_with_others" }, removeError: null });
    expect(v).toMatchObject({ state: "denied", reason: "shared_with_others", title: `Không gỡ được board ${NAME}`, canSubmit: false, cancelLabel: "Đóng" });
    expect(v.body).toBe(
      "Board này đã được cấp cho người khác hoặc có trong link mời còn hiệu lực, nên chỉ admin gỡ được. Nhờ admin gỡ nếu không cần board nữa.",
    );
    for (const t of textsOf(v)) for (const w of MEMBER_FORBIDDEN) expect(t).not.toContain(w);
  });

  it("config_project: câu file cấu hình chỉ với admin", () => {
    const admin = removeDialogView({ name: "Fake Project", role: "admin", preview: { kind: "denied", reason: "config_project" }, removeError: null });
    const member = removeDialogView({ name: "Fake Project", role: "member", preview: { kind: "denied", reason: "config_project" }, removeError: null });
    expect(admin.body).toContain("config.json");
    expect(member.body).toBe("Board này do admin khai báo trong cấu hình của app nên chỉ admin gỡ được.");
    expect(member.body).not.toContain("config.json");
  });

  it("gone: tiêu đề riêng, nút Đóng; đóng thì làm mới", () => {
    const v = removeDialogView({ name: NAME, role: "admin", preview: { kind: "gone" }, removeError: null });
    expect(v).toMatchObject({ state: "gone", title: "Board không còn được theo dõi", canSubmit: false, cancelLabel: "Đóng" });
    expect(refreshOnClose({ kind: "gone" }, null)).toBe(true);
    expect(refreshOnClose(ready, null)).toBe(false);
  });

  it("lỗi khi gỡ: giữ ready; 409/404 bỏ nút gỡ + Đóng; unknown giữ nút gỡ", () => {
    const shared = removeDialogView({ name: NAME, role: "member", preview: ready, removeError: "shared_with_others" });
    expect(shared).toMatchObject({ state: "ready", canSubmit: false, cancelLabel: "Đóng" });
    expect(shared.error?.code).toBe("shared_with_others");
    const gone = removeDialogView({ name: NAME, role: "admin", preview: ready, removeError: "project_not_found" });
    expect(gone).toMatchObject({ canSubmit: false, cancelLabel: "Đóng" });
    expect(refreshOnClose(ready, "project_not_found")).toBe(true);
    const unknown = removeDialogView({ name: NAME, role: "admin", preview: ready, removeError: "unknown" });
    expect(unknown).toMatchObject({ canSubmit: true, cancelLabel: "Huỷ", error: { code: "unknown", text: "Không gỡ được board, hãy thử lại." } });
  });

  it("removeErrorCopy: config_project theo vai trò", () => {
    expect(removeErrorCopy("config_project", "admin")).toContain("config.json");
    expect(removeErrorCopy("config_project", "member")).not.toContain("config.json");
    for (const code of ["shared_with_others", "not_adder", "project_not_found", "unknown"] as const) {
      for (const w of MEMBER_FORBIDDEN) expect(removeErrorCopy(code, "member")).not.toContain(w);
    }
  });
});

describe("canRemoveFromBacklog (UI-6, AC-16)", () => {
  it("member + addedByMe → có; admin → không; member không phải người thêm / chưa biết → không", () => {
    expect(canRemoveFromBacklog({ isAdmin: false, addedByMe: true })).toBe(true);
    expect(canRemoveFromBacklog({ isAdmin: true, addedByMe: true })).toBe(false);
    expect(canRemoveFromBacklog({ isAdmin: false, addedByMe: false })).toBe(false);
    expect(canRemoveFromBacklog({ isAdmin: false, addedByMe: undefined })).toBe(false);
  });
});

it("228: tên member khi khớp số, câu dẫn sang Tạm dừng chỉ cho admin", () => {
  const preview = { kind: "ready", purge: 1, keep: 0, memberCount: 2 } as const;
  const view = (role: "admin" | "member", memberNames?: string[]) => removeDialogView({ name: "B", role, preview, removeError: null, memberNames });
  expect(view("admin", ["a", "b"]).members?.text).toBe("2 member mất quyền xem board này: a, b.");
  expect(view("admin", ["a"]).members?.text).toBe("2 member mất quyền xem board này.");
  expect(view("admin").pauseHint).toBe("Chỉ muốn app thôi tốn lượt dịch thì dùng Tạm dừng quét.");
  expect(view("member").pauseHint).toBeNull();
});

it("018: board đang tạm dừng thì không gợi ý Tạm dừng quét; đang chờ quét lại thì vẫn gợi ý", () => {
  const preview = { kind: "ready", purge: 1, keep: 0, memberCount: 0 } as const;
  const hint = (scanState: "on" | "paused" | "catching_up") => removeDialogView({ name: "B", role: "admin", preview, removeError: null, scanState }).pauseHint;
  expect([hint("on"), hint("catching_up"), hint("paused")]).toEqual([removalCopy.pauseHint, removalCopy.pauseHint, null]);
});
