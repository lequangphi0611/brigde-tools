import { describe, expect, it } from "vitest";
import type { CallResult, InvitePreviewDto } from "./api.ts";
import { grantLine, invitePageState, keepOnSignOut, toolName } from "./invite-page-logic.ts";

const ok: CallResult<InvitePreviewDto> = { ok: true, data: { tools: [] } };
const gone: CallResult<InvitePreviewDto> = { ok: false, status: 404, code: "invite_unavailable", retryAfterSec: null };
const net: CallResult<InvitePreviewDto> = { ok: false, status: 0, code: "network", retryAfterSec: null };

describe("059 AC-14 invitePageState", () => {
  it("thứ tự: tải → lỗi tải → không còn hiệu lực → đã đăng nhập → form", () => {
    expect(invitePageState({ preview: undefined, unavailableOnSubmit: false, signedInAs: null })).toBe("loading");
    expect(invitePageState({ preview: net, unavailableOnSubmit: false, signedInAs: "a" })).toBe("load-error");
    expect(invitePageState({ preview: gone, unavailableOnSubmit: false, signedInAs: "a" })).toBe("unavailable");
    expect(invitePageState({ preview: ok, unavailableOnSubmit: true, signedInAs: null })).toBe("unavailable");
    expect(invitePageState({ preview: ok, unavailableOnSubmit: false, signedInAs: "a" })).toBe("signed-in");
    expect(invitePageState({ preview: ok, unavailableOnSubmit: false, signedInAs: null })).toBe("form");
  });
  it("tên tool và dòng quyền", () => {
    expect(toolName([{ id: "translator", name: "Issue Translator" }], "translator")).toBe("Issue Translator");
    expect(toolName([], "lạ")).toBe("lạ");
    expect(grantLine("T", [{ title: "A", ref: "o/1" }, { title: null, ref: "o/2" }])).toBe("T: A, o/2");
    expect(grantLine("T", [])).toBe("T");
    expect(grantLine("T", undefined)).toBe("T");
  });
});

describe("059 keepOnSignOut", () => {
  it("chỉ giữ query của link mời", () => {
    expect(keepOnSignOut(["invite", "tok"])).toBe(true);
    expect(keepOnSignOut(["app", "session"])).toBe(true);
    expect(keepOnSignOut(["app", "setup-info"])).toBe(false);
    expect(keepOnSignOut(["issues"])).toBe(false);
  });
});
