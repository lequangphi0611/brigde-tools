import { describe, expect, it } from "vitest";
import type { TranslationReady } from "../../../tools/translator/shared/events/translation-events.ts";
import { toastDecision } from "./toast-kind.ts";

const ev = (...reasons: Array<"new_issue" | "new_comment" | "edited" | "requested">): TranslationReady => ({
  type: "TranslationReady",
  projectId: "p",
  issueId: "i",
  contents: reasons.map((reason, n) => ({ contentId: `c${n}`, reason })),
  occurredAt: "2026-01-01T00:00:00Z",
});

describe("AC-7 toastDecision chỉ báo new_issue", () => {
  it("có mục new_issue (kể cả lẫn new_comment/edited) -> new_issue", () => {
    expect(toastDecision(ev("new_issue"))).toBe("new_issue");
    expect(toastDecision(ev("new_comment", "new_issue", "edited"))).toBe("new_issue");
  });
  it("chỉ new_comment, chỉ edited, hoặc rỗng -> null", () => {
    expect(toastDecision(ev("new_comment"))).toBeNull();
    expect(toastDecision(ev("edited"))).toBeNull();
    expect(toastDecision(ev("new_comment", "edited"))).toBeNull();
    expect(toastDecision(ev())).toBeNull();
  });
});

describe("011 AC-12 requested không toast", () => {
  it("chỉ requested, hoặc requested lẫn new_comment/edited -> null", () => {
    expect(toastDecision(ev("requested"))).toBeNull();
    expect(toastDecision(ev("requested", "new_comment", "edited"))).toBeNull();
  });
});
