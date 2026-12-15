import { describe, expect, it } from "vitest";
import { viewCopy } from "../../shared/shared-rule-set-view.ts";
import { isRuleSetShareKey, parseRuleSetShareResponse, ruleSetQueryKey, ruleSetShareQueryKey, shareOutcomeOf, unshareOutcomeOf, type RuleSetShareViewDto } from "./api.ts";
import { copy, shareCopy } from "./rules-copy.ts";
import { outdatedText, previewTitleOf, shareBlockStateOf, shareButtonsOf, shareStatusText } from "./share-logic.ts";

const AT = "2026-12-11T03:00:00.000Z";
const SHARE = { version: 2, name: "Bộ rule 1", sharedAt: AT };
const PREVIEW = { id: 7, name: "Bộ rule 1", ownerName: "mai", version: 2, sharedAt: AT, projectCount: 0, rows: [], instruction: "" };
const view = (v: Partial<RuleSetShareViewDto>): RuleSetShareViewDto => ({ share: null, outdated: false, preview: PREVIEW, ...v });
const idle = { hasVersion: true, dirty: false, saving: false, unsharing: false } as const;

describe("100 AC-11 trạng thái khối Share", () => {
  it("chưa có dữ liệu → loading; lỗi → error load; 404 thắng mọi thứ (kể cả dữ liệu cũ)", () => {
    expect(shareBlockStateOf({ data: undefined, isError: false, notFound: false })).toEqual({ state: "loading", loadError: null });
    expect(shareBlockStateOf({ data: undefined, isError: true, notFound: false })).toEqual({ state: "error", loadError: "load" });
    expect(shareBlockStateOf({ data: view({ share: SHARE }), isError: true, notFound: true })).toEqual({ state: "error", loadError: "not_found" });
  });

  it("share null → none; outdated của server → outdated; còn lại shared; lỗi nền giữ dữ liệu", () => {
    expect(shareBlockStateOf({ data: view({}), isError: false, notFound: false }).state).toBe("none");
    expect(shareBlockStateOf({ data: view({ share: SHARE, outdated: true }), isError: false, notFound: false }).state).toBe("outdated");
    expect(shareBlockStateOf({ data: view({ share: SHARE }), isError: true, notFound: false })).toEqual({ state: "shared", loadError: null });
  });
});

describe("100 AC-11 nút và lý do vô hiệu", () => {
  it("none: Share bật; chưa có phiên bản → vô hiệu + 'Lưu bộ trước khi share.' (ưu tiên hơn form bẩn)", () => {
    expect(shareButtonsOf({ state: "none", ...idle })).toEqual({ open: { label: shareCopy.button.share, disabled: false, hint: null }, unshare: null });
    expect(shareButtonsOf({ state: "none", ...idle, hasVersion: false, dirty: true }).open).toEqual({
      label: "Share cho mọi member…",
      disabled: true,
      hint: "Lưu bộ trước khi share.",
    });
    expect(shareButtonsOf({ state: "none", ...idle, dirty: true }).open?.hint).toBe("Chỉ phiên bản đã lưu được share. Lưu hoặc huỷ thay đổi trước.");
  });

  it("shared: chỉ Tắt share; form bẩn thêm 'Cập nhật bản share…' vô hiệu kèm lý do", () => {
    expect(shareButtonsOf({ state: "shared", ...idle })).toEqual({ open: null, unshare: { disabled: false, busy: false } });
    expect(shareButtonsOf({ state: "shared", ...idle, dirty: true })).toEqual({
      open: { label: "Cập nhật bản share…", disabled: true, hint: shareCopy.hint.dirty },
      unshare: { disabled: false, busy: false },
    });
  });

  it("outdated: Cập nhật + Tắt share; đang lưu / đang tắt share → vô hiệu, không câu lý do", () => {
    expect(shareButtonsOf({ state: "outdated", ...idle })).toEqual({
      open: { label: "Cập nhật bản share…", disabled: false, hint: null },
      unshare: { disabled: false, busy: false },
    });
    expect(shareButtonsOf({ state: "outdated", ...idle, saving: true }).open).toEqual({ label: "Cập nhật bản share…", disabled: true, hint: null });
    expect(shareButtonsOf({ state: "outdated", ...idle, dirty: true, unsharing: true })).toEqual({
      open: { label: "Cập nhật bản share…", disabled: true, hint: null },
      unshare: { disabled: true, busy: true },
    });
  });

  it("loading / error: không nút", () => {
    expect(shareButtonsOf({ state: "loading", ...idle })).toEqual({ open: null, unshare: null });
    expect(shareButtonsOf({ state: "error", ...idle })).toEqual({ open: null, unshare: null });
  });
});

describe("100 AC-11 câu trạng thái, bản share cũ, tiêu đề hộp", () => {
  it("giờ share theo giờ VN (UTC+7), tên share trong ngoặc kép cong", () => {
    expect(shareStatusText("shared", SHARE)).toBe("Đang share phiên bản 2 (tên “Bộ rule 1”) từ 10:00 11/12/2026 (giờ VN).");
    expect(shareStatusText("outdated", { ...SHARE, sharedAt: "2026-12-11T17:05:00.000Z" })).toBe(
      "Đang share phiên bản 2 (tên “Bộ rule 1”) từ 00:05 12/12/2026 (giờ VN).",
    );
    expect(shareStatusText("none", null)).toBe("Chưa share. Chỉ bạn thấy bộ này.");
    expect(shareStatusText("loading", null)).toBe("Đang tải trạng thái share…");
    expect(shareStatusText("error", null)).toBe("Chưa biết trạng thái share.");
  });

  it("bản share cũ: phiên bản mới hơn / chỉ đổi tên / cả hai", () => {
    expect(outdatedText(SHARE, { version: 3, name: "Bộ rule 1" })).toBe("Bạn đã lưu phiên bản mới hơn; người khác vẫn thấy phiên bản 2.");
    expect(outdatedText(SHARE, { version: 2, name: "Sao Mai" })).toBe("Bạn đã đổi tên bộ; người khác vẫn thấy tên “Bộ rule 1”.");
    expect(outdatedText(SHARE, { version: 3, name: "Sao Mai" })).toBe(
      "Bạn đã lưu phiên bản mới hơn và đổi tên bộ; người khác vẫn thấy phiên bản 2, tên “Bộ rule 1”.",
    );
  });

  it("tiêu đề hộp: lần đầu / cập nhật", () => {
    expect(previewTitleOf(null)).toBe("Xem trước bản share");
    expect(previewTitleOf(SHARE)).toBe("Xem trước bản share mới");
  });

  it("nhãn nội dung chỉ đọc trùng nhãn form 093", () => {
    expect(viewCopy.label.kind).toBe(copy.label.kind);
    expect(viewCopy.label.defaultTicket).toBe(copy.label.defaultTicket);
    expect(viewCopy.label.workTypes).toBe(copy.label.workTypes);
    expect(viewCopy.label.signals).toBe(copy.label.signals);
    expect(viewCopy.label.prefixes).toBe(copy.label.prefixes);
    expect(viewCopy.label.repos).toBe(copy.label.repos);
    expect(viewCopy.label.keywords).toBe(copy.label.keywords);
    expect(viewCopy.label.patterns).toBe(copy.label.patterns);
    expect(viewCopy.kind.A).toBe(`${copy.kindA.strong}${copy.kindA.rest}`);
    expect(viewCopy.kind.B).toBe(`${copy.kindB.strong}${copy.kindB.rest}`);
    expect(viewCopy.rowTitle(2, "Sao Mai")).toBe(copy.rowTitle(2, "Sao Mai"));
  });
});

describe("100 API share (thuần)", () => {
  it("khoá query share bắt đầu bằng khoá chi tiết bộ; nhận diện khoá share", () => {
    expect(ruleSetShareQueryKey(7)).toEqual([...ruleSetQueryKey(7), "share"]);
    expect(isRuleSetShareKey(ruleSetShareQueryKey(7))).toBe(true);
    expect(isRuleSetShareKey(ruleSetQueryKey(7))).toBe(false);
    expect(isRuleSetShareKey(["worklog-assistant", "edit-examples", 7, "share"])).toBe(false);
  });

  it("parse GET /share: đủ ba khoá; sai dạng → undefined", () => {
    expect(parseRuleSetShareResponse({ share: SHARE, outdated: false, preview: PREVIEW })).toEqual({ share: SHARE, outdated: false, preview: PREVIEW });
    expect(parseRuleSetShareResponse({ share: null, outdated: false, preview: null })).toEqual({ share: null, outdated: false, preview: null });
    expect(parseRuleSetShareResponse({ share: { version: 0, name: "x", sharedAt: AT }, outdated: false, preview: null })).toBeUndefined();
    expect(parseRuleSetShareResponse({ share: null, outdated: "no", preview: null })).toBeUndefined();
    expect(parseRuleSetShareResponse({ share: null, outdated: false, preview: { id: 1 } })).toBeUndefined();
  });

  it("PUT /share: 200 → shared; 409 version_conflict → conflict; 404 → not_found; còn lại → app_error", () => {
    expect(shareOutcomeOf({ status: 200, json: { changed: true, share: SHARE } })).toEqual({ kind: "shared", changed: true, share: SHARE });
    expect(shareOutcomeOf({ status: 409, json: { error: "version_conflict", current: null } })).toEqual({ kind: "conflict" });
    expect(shareOutcomeOf({ status: 404, json: { error: "not_found" } })).toEqual({ kind: "not_found" });
    expect(shareOutcomeOf({ status: 200, json: { changed: true, share: null } })).toEqual({ kind: "app_error" });
    expect(shareOutcomeOf({ status: 500, json: null })).toEqual({ kind: "app_error" });
    expect(shareOutcomeOf(null)).toEqual({ kind: "app_error" });
  });

  it("DELETE /share: 204 → unshared; 404 not_found → not_found; còn lại → app_error", () => {
    expect(unshareOutcomeOf({ status: 204, json: null })).toBe("unshared");
    expect(unshareOutcomeOf({ status: 404, json: { error: "not_found" } })).toBe("not_found");
    expect(unshareOutcomeOf({ status: 503, json: null })).toBe("app_error");
    expect(unshareOutcomeOf(null)).toBe("app_error");
  });
});
