import { describe, expect, it } from "vitest";
import type { ContentDto } from "./api.ts";
import { blockLayout, contentEmptyText, defaultJaOpen } from "./content-block.ts";

const content = (over: Partial<ContentDto> = {}): ContentDto => ({
  id: "c1",
  kind: "body",
  author: null,
  ghCreatedAt: null,
  ghUpdatedAt: "2026-12-01T00:00:00Z",
  source: "本文",
  translation: null,
  job: null,
  ...over,
});
const tr = (stale: boolean) => ({ text: "bản dịch", stale, translatedAt: "2026-12-01T00:00:00Z" });

describe("defaultJaOpen", () => {
  it("mở khi chưa có bản Việt và nội dung không rỗng", () => {
    expect(defaultJaOpen(content())).toBe(true);
    expect(defaultJaOpen(content({ translation: tr(false) }))).toBe(false);
    expect(defaultJaOpen(content({ source: "  " }))).toBe(false);
  });
});

describe("contentEmptyText", () => {
  it("body và loại khác", () => {
    expect(contentEmptyText("body")).toBe("Không có mô tả.");
    expect(contentEmptyText("comment")).toBe("Không có nội dung.");
    expect(contentEmptyText("title")).toBe("Không có nội dung.");
  });
});

describe("blockLayout", () => {
  it("song song: cột Nhật luôn mở", () => {
    expect(blockLayout(content(), "parallel", false)).toEqual({ empty: false, viMode: false, open: true, stale: false });
  });
  it("vi: theo jaOpen, nội dung rỗng thì đóng", () => {
    expect(blockLayout(content(), "vi", true).open).toBe(true);
    expect(blockLayout(content(), "vi", false).open).toBe(false);
    expect(blockLayout(content({ source: "" }), "vi", true).open).toBe(false);
  });
  it("stale chỉ khi có bản dịch cũ và nội dung không rỗng", () => {
    expect(blockLayout(content({ translation: tr(true) }), "parallel", false).stale).toBe(true);
    expect(blockLayout(content({ translation: tr(false) }), "parallel", false).stale).toBe(false);
    expect(blockLayout(content({ source: " ", translation: tr(true) }), "parallel", false).stale).toBe(false);
  });
});
