import { describe, expect, it } from "vitest";
import { translateNowSelection } from "./translate-now-selection.ts";
import type { ContentTranslation, TranslationJob } from "./translation-job.ts";

const content = (contentId: string, text = "本文", hash = `h-${contentId}`) => ({ contentId, hash, text });
const tr = (contentId: string, sourceHash: string): ContentTranslation => ({ contentId, issueId: "A", sourceHash, text: "vi", model: null, translatedAt: "t" });
const job = (status: TranslationJob["status"], ids: string[], lastError: TranslationJob["lastError"] = null): TranslationJob => ({
  id: 1, projectId: "p", issueId: "A", status, priority: 1, attempts: 0, nextAttemptAt: null, waitingSince: "t", lastError,
  createdAt: "t", updatedAt: "t", startedAt: null, cancelRequestedAt: null, requester: null, lastKeySource: null, items: ids.map((contentId) => ({ contentId, reason: "new_comment" as const })),
});

describe("011 AC-11 translateNowSelection", () => {
  it("chọn nội dung chưa có bản dịch hoặc bản dịch cũ, bỏ bản dịch hiện hành", () => {
    const out = translateNowSelection([content("a"), content("b"), content("c")], [tr("b", "h-b"), tr("c", "cũ")], []);
    expect(out).toEqual(["a", "c"]);
  });
  it("bỏ nội dung trong job queued/running (kể cả retrying), tính nội dung trong job failed", () => {
    const contents = [content("a"), content("b"), content("c"), content("d")];
    expect(translateNowSelection(contents, [], [job("queued", ["a"]), job("running", ["b"]), job("failed", ["c"], "input_too_large")])).toEqual(["c", "d"]);
    expect(translateNowSelection(contents, [], [job("queued", ["a", "b", "c", "d"], "timeout")])).toEqual([]);
  });
  it("bỏ nội dung rỗng hoặc chỉ khoảng trắng", () => {
    expect(translateNowSelection([content("a", ""), content("b", "  \n "), content("c")], [], [])).toEqual(["c"]);
  });
  it("giữ thứ tự đầu vào; không có gì thì rỗng", () => {
    expect(translateNowSelection([content("z"), content("a")], [], [])).toEqual(["z", "a"]);
    expect(translateNowSelection([], [], [])).toEqual([]);
  });
});
