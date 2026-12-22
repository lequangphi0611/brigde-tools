import { describe, expect, it } from "vitest";
import {
  formatBatchDate,
  initialWhatsNewModal,
  seenChunks,
  shownBatchIds,
  toolLabel,
  whatsNewModalReducer,
  whatsNewView,
  type WhatsNewBatchDto,
  type WhatsNewModalState,
} from "./whats-new-logic.ts";

const TOOLS = [
  { id: "translator", name: "Issue Translator" },
  { id: "worklog-assistant", name: "Worklog Assistant" },
];

const batch = (id: string, date: string, entries: WhatsNewBatchDto["entries"] = [{ tool: "app", audience: "everyone", kind: "feature", text: `Mục của ${id}` }]): WhatsNewBatchDto => ({ id, date, entries });

describe("whatsNewModalReducer (D-2)", () => {
  const a = [batch("2026-12-20-a", "2026-12-20")];
  const b = [batch("2026-12-22-moi", "2026-12-22")];

  it("idle + dữ liệu có đợt → open với bản chụp", () => {
    expect(whatsNewModalReducer(initialWhatsNewModal, { type: "loaded", batches: a })).toEqual({ kind: "open", batches: a });
  });

  it("idle + [] → closed (không vẽ gì, không mở lại)", () => {
    expect(whatsNewModalReducer(initialWhatsNewModal, { type: "loaded", batches: [] })).toEqual({ kind: "closed" });
  });

  it("idle + lỗi → giữ idle", () => {
    expect(whatsNewModalReducer(initialWhatsNewModal, { type: "failed" })).toBe(initialWhatsNewModal);
  });

  it("idle + đóng → giữ idle", () => {
    expect(whatsNewModalReducer(initialWhatsNewModal, { type: "close" })).toBe(initialWhatsNewModal);
  });

  it("open + dữ liệu mới / lỗi → không đổi (bản chụp)", () => {
    const open: WhatsNewModalState = { kind: "open", batches: a };
    expect(whatsNewModalReducer(open, { type: "loaded", batches: [...a, ...b] })).toBe(open);
    expect(whatsNewModalReducer(open, { type: "failed" })).toBe(open);
  });

  it("open + đóng → closed; closed + bất kỳ → closed", () => {
    const closed = whatsNewModalReducer({ kind: "open", batches: a }, { type: "close" });
    expect(closed).toEqual({ kind: "closed" });
    expect(whatsNewModalReducer(closed, { type: "loaded", batches: b })).toBe(closed);
    expect(whatsNewModalReducer(closed, { type: "failed" })).toBe(closed);
    expect(whatsNewModalReducer(closed, { type: "close" })).toBe(closed);
  });
});

describe("formatBatchDate", () => {
  it("YYYY-MM-DD → dd/MM/yyyy, sai dạng giữ nguyên", () => {
    expect(formatBatchDate("2026-12-20")).toBe("20/12/2026");
    expect(formatBatchDate("2027-01-05")).toBe("05/01/2027");
    expect(formatBatchDate("sai")).toBe("sai");
    expect(formatBatchDate("2026-1-5")).toBe("2026-1-5");
  });
});

describe("toolLabel", () => {
  it("tên từ registry, app → Chung, id lạ → chính id", () => {
    expect(toolLabel("translator", TOOLS)).toBe("Issue Translator");
    expect(toolLabel("worklog-assistant", TOOLS)).toBe("Worklog Assistant");
    expect(toolLabel("app", TOOLS)).toBe("Chung");
    expect(toolLabel("la", TOOLS)).toBe("la");
  });
});

describe("whatsNewView", () => {
  it("giữ thứ tự đợt và mục, nhãn tool, cờ Chỉ admin", () => {
    const view = whatsNewView(
      [
        batch("2026-12-20-b", "2026-12-20", [
          { tool: "app", audience: "everyone", kind: "feature", text: "một" },
          { tool: "translator", audience: "everyone", kind: "fix", text: "hai" },
          { tool: "worklog-assistant", audience: "everyone", kind: "feature", text: "ba" },
          { tool: "app", audience: "admin", kind: "feature", text: "bốn" },
        ]),
        batch("2026-12-10-a", "sai-ngay"),
      ],
      TOOLS,
    );
    expect(view.map((b) => [b.id, b.date, b.dateLabel])).toEqual([
      ["2026-12-20-b", "2026-12-20", "20/12/2026"],
      ["2026-12-10-a", "sai-ngay", "sai-ngay"],
    ]);
    expect(view[0]!.items).toEqual([
      { tool: "app", audience: "everyone", kind: "feature", toolLabel: "Chung", adminOnly: false, text: "một" },
      { tool: "translator", audience: "everyone", kind: "fix", toolLabel: "Issue Translator", adminOnly: false, text: "hai" },
      { tool: "worklog-assistant", audience: "everyone", kind: "feature", toolLabel: "Worklog Assistant", adminOnly: false, text: "ba" },
      { tool: "app", audience: "admin", kind: "feature", toolLabel: "Chung", adminOnly: true, text: "bốn" },
    ]);
  });
});

describe("seenChunks / shownBatchIds (D-4)", () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `2026-12-01-${String(i).padStart(3, "0")}`);

  it("chia ≤ 50 id mỗi nhóm, giữ thứ tự", () => {
    expect(seenChunks(ids(3))).toEqual([ids(3)]);
    expect(seenChunks(ids(50)).map((c) => c.length)).toEqual([50]);
    expect(seenChunks(ids(51)).map((c) => c.length)).toEqual([50, 1]);
    const many = ids(120);
    const chunks = seenChunks(many);
    expect(chunks.map((c) => c.length)).toEqual([50, 50, 20]);
    expect(chunks.flat()).toEqual(many);
    expect(seenChunks([])).toEqual([]);
  });

  it("id gửi đi = id của bản chụp theo thứ tự hiển thị", () => {
    expect(shownBatchIds([batch("2026-12-21-b", "2026-12-21"), batch("2026-12-20-a", "2026-12-20")])).toEqual(["2026-12-21-b", "2026-12-20-a"]);
  });
});
