import { describe, expect, it } from "vitest";
import { githubLoginSaveError, githubStatusView, recheckLogin, type GitHubLoginView } from "./account-github-logic.ts";
import { githubLoginCopy } from "./account-github-copy.ts";

const at = new Date(2026, 11, 1, 10, 5).toISOString();
const view = (patch: Partial<GitHubLoginView>): GitHubLoginView => ({ login: "dong-nghiep", source: "username", status: { state: "not_found", checkedAt: at }, ...patch });

describe("104 AC-9 mục GitHub login: logic thuần", () => {
  it("trạng thái: matched ok kèm login GitHub; not_found warning kèm login hiệu lực; unchecked neutral theo reason", () => {
    expect(githubStatusView(view({ status: { state: "matched", githubLogin: "Dong-Nghiep", checkedAt: at } }))).toEqual({
      tone: "ok", badge: "Đã khớp", sentence: "Khớp với người dùng GitHub Dong-Nghiep.", time: "Kiểm lúc 10:05.",
    });
    expect(githubStatusView(view({}))).toMatchObject({ tone: "warning", badge: "Không có trên GitHub", sentence: expect.stringContaining("dong-nghiep") });
    expect(githubStatusView(view({ status: { state: "unchecked", reason: "timeout", checkedAt: at } }))).toMatchObject({ tone: "neutral", badge: "Chưa kiểm được", time: "Lần thử cuối lúc 10:05." });
    expect(githubStatusView(view({ status: { state: "unchecked", reason: "not_authenticated", checkedAt: at } })).sentence).toMatch(/chưa đăng nhập GitHub/);
    expect(githubStatusView(view({ status: { state: "unchecked", reason: null, checkedAt: null } }))).toMatchObject({ time: null, sentence: expect.stringContaining("Không kiểm được") });
  });

  it("Kiểm tra lại gửi lại thiết lập đang lưu: tự đặt → login; theo username → null", () => {
    expect(recheckLogin(view({ login: "dn-github", source: "custom" }))).toBe("dn-github");
    expect(recheckLogin(view({}))).toBeNull();
  });

  it("lỗi lưu: invalid_github_login ở ô; invalid_input và lỗi khác là lỗi app", () => {
    expect(githubLoginSaveError("invalid_github_login")).toMatchObject({ kind: "syntax" });
    expect(githubLoginSaveError("invalid_input")).toEqual({ kind: "app", error: { message: "Dữ liệu gửi lên không hợp lệ.", hint: "Tải lại trang rồi thử lại." } });
    expect(githubLoginSaveError("network")).toMatchObject({ kind: "app", error: { message: "Không kết nối được app." } });
  });
});

describe("105 AC-13, 106 AC-8 copy /account", () => {
  it("intro2 nói chuông lọc khi đã khớp (thay câu 104 \"chưa lọc\"), gồm Quan tâm (106 D-5)", () => {
    expect(githubLoginCopy.intro2).toBe("Khi đã khớp, chuông chỉ báo issue liên quan tới bạn: đang assign cho bạn, có @bạn, bạn đã comment, hoặc bạn bấm Quan tâm.");
    expect(githubLoginCopy.intro2).not.toMatch(/chưa lọc/);
  });
});
