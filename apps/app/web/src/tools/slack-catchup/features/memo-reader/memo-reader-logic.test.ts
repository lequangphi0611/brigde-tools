import { describe, expect, it } from "vitest";
import type { Memo, MemoChannel } from "../../shared/memo.ts";
import {
  contentView,
  coverageSentence,
  coverageView,
  isMemoId,
  mentionsView,
  messagesReadByAi,
  originView,
  pageKind,
  parseMemoRead,
  safeSlackLink,
  withChannelNames,
  type Counts,
  type MemoDetail,
  type MemoSource,
  type Point,
  type Summary,
} from "./memo-reader-logic.ts";

const channel = (label: string, over: Partial<MemoChannel> = {}): MemoChannel => ({
  label,
  workspaceId: 1,
  workspaceName: "Dự án A",
  channelId: `C-${label}`,
  name: `kenh-${label}`,
  isPrivate: false,
  read: "ok",
  workspaceRemoved: false,
  ...over,
});
const memo = (over: Partial<Memo> = {}): Memo => ({
  id: 1,
  status: "done",
  reason: null,
  from: "2026-11-24",
  to: "2026-11-25",
  callNames: [],
  createdAt: "2026-12-01T02:05:00.000Z",
  channels: [channel("ch1"), channel("ch2")],
  progress: null,
  ai: { calls: 2, inputTokens: null, outputTokens: null },
  ...over,
});
const src = (n: number, over: Partial<MemoSource> = {}): MemoSource => ({ at: `2026-11-24T02:0${n}:00.000Z`, link: `https://a.slack.com/archives/C/p${n}`, inThread: false, ...over });
const point = (code: string, group: Point["group"], sources: readonly MemoSource[], text = code): Point => ({ code, channel: code.slice(0, 3), group, text, sources });
const counts = (over: Partial<Counts> = {}): Counts => ({ messages: 10, threadsRead: 2, threadsSkipped: 0, lookbackDays: 30, lookbackNeededDays: 0, messagesWithoutText: 0, ...over });
const summary = (over: Partial<Summary> = {}): Summary => ({ threads: 2, truncated: 0, messagesUnsummarized: 0, messagesUncited: 0, discardedPoints: 0, threadsUnjudged: [], threadsWithoutPoints: [], ...over });
const detail = (over: Partial<MemoDetail> = {}): MemoDetail => ({
  merge: { status: "done", discardedItems: 0 },
  items: [],
  points: [],
  droppedPoints: [],
  waitingMoved: [],
  mentions: [],
  coverage: ["ch1", "ch2"].map((c) => ({ channel: c, counts: counts(), summary: summary() })),
  ...over,
});
const one = (data: MemoDetail["coverage"][number], over: Partial<MemoChannel> = {}) => coverageView(memo({ channels: [channel("ch1", over)] }), detail({ coverage: [data] }))[0]!;

describe("link và giờ", () => {
  it("chỉ https tới slack.com hay *.slack.com", () => {
    for (const ok of ["https://slack.com/x", "https://duan-a.slack.com/archives/C/p1?thread_ts=1&cid=C"]) expect(safeSlackLink(ok)).toBe(ok);
    for (const bad of ["http://a.slack.com/x", "https://a.slack.com.evil.test/x", "https://evilslack.com/x", "javascript:alert(1)", "https://x@a.slack.com/", "không phải link"])
      expect(safeSlackLink(bad)).toBeNull();
    expect(safeSlackLink(null)).toBeNull();
  });

  it("giờ Việt Nam; khác năm của ngày cuối memo thì kèm năm; thiếu link hay giờ thì nói vậy", () => {
    expect(originView(src(0), "2026-11-25").label).toBe("24/11 09:00");
    expect(originView(src(0, { at: "2025-12-31T03:00:00.000Z" }), "2026-11-25").label).toBe("31/12/2025 10:00");
    expect(originView(src(0, { link: null }), "2026-11-25")).toEqual({ href: null, label: "24/11 09:00 (không có link)" });
    expect(originView(src(0, { at: null }), "2026-11-25").label).toBe("Mở tin (không rõ giờ gửi)");
    expect(originView(null, "2026-11-25").label).toBe("Không rõ giờ gửi (không có link)");
  });

  it("id lạ không hỏi server", () => {
    expect(["1", "999999"].every(isMemoId)).toBe(true);
    expect(["abc", "-1", "1.5", "0", ""].some(isMemoId)).toBe(false);
  });
});

it("nhãn ch đứng riêng thành tên channel, kể cả sát chữ Nhật; nhãn lạ giữ nguyên", () => {
  expect(withChannelNames("ở ch1 (ch2), ch1の件, ch3, arch1, ch12", memo())).toBe("ở #kenh-ch1 (#kenh-ch2), #kenh-ch1の件, ch3, arch1, ch12");
  // AI tự thêm "#" thì không thành "##tên"; nhãn lạ giữ nguyên cả "#".
  expect(withChannelNames("#ch1, #ch3, ##", memo())).toBe("#kenh-ch1, #ch3, ##");
});

describe("xếp phần", () => {
  const points = [
    point("ch1-p1", "waiting_on_me", [src(1), src(0, { link: null })]),
    point("ch1-p2", "waiting_on_me", [src(2)]),
    point("ch1-p3", "waiting_on_me", [src(3)]),
    point("ch1-p4", "fyi", [src(4)]),
    point("ch2-p1", "fyi", [src(1)]),
  ];
  const merged = detail({
    items: [
      { group: "fyi", text: "Ghép ở ch2", pointCodes: ["ch1-p2", "ch2-p1", "ch9-p9"] },
      { group: "waiting_on_me", text: "Duyệt", pointCodes: ["ch1-p1"] },
    ],
    points,
    droppedPoints: ["ch1-p3", "ch1-p4"],
    waitingMoved: ["ch1-p2"],
  });

  it("nhóm đang chờ luôn đứng đầu; ý chờ bạn bị xếp chỗ khác hay bị rơi nằm ở khối riêng, không lặp ở ý chưa vào memo", () => {
    const view = contentView(memo(), merged);
    expect(view.groups.map((g) => [g.group, g.items.map((i) => i.text)])).toEqual([["waiting_on_me", ["Duyệt"]], ["fyi", ["Ghép ở #kenh-ch2"]]]);
    expect(view.unsorted.map((p) => [p.code, p.where])).toEqual([["ch1-p2", "Đang nằm ở “Nên biết”."], ["ch1-p3", "Không có trong memo."]]);
    expect(view.dropped.map((p) => p.code)).toEqual(["ch1-p4"]);
    expect(view.byChannel.map((c) => c.points.length)).toEqual([4, 1]);
  });

  it("mục đang gập: mỗi channel một nguồn, tin sớm nhất có link; còn lại đếm vào tin khác", () => {
    const item = contentView(memo(), merged).groups[0]!.items[0]!;
    expect(item.heads.map((h) => h.sources)).toEqual([[src(1)]]);
    expect(item.more).toBe(1);
  });

  it.each(["failed", "stopped", "too_large", "ma_la"])("ghép %s: mục là chính các ý, đủ nguồn, không có gì để mở", (status) => {
    const view = contentView(memo({ status: "partial" }), detail({ merge: { status, discardedItems: 0 }, points, droppedPoints: points.map((p) => p.code) }));
    expect(view.mode).toBe("unmerged");
    expect(view.groups.map((g) => g.items.length)).toEqual([3, 2]);
    expect(view.groups[0]!.items[0]).toMatchObject({ more: 0, points: [], heads: [{ sources: [src(0, { link: null }), src(1)] }] });
    expect([view.unsorted, view.dropped, view.byChannel]).toEqual([[], [], []]);
  });

  it("không có ý nào thì không vẽ nhóm, kể cả khi merge skipped hay null", () => {
    for (const merge of [null, { status: "skipped", discardedItems: 0 }, { status: "done", discardedItems: 0 }]) expect(contentView(memo(), detail({ merge })).mode).toBe("none");
  });

  it("ghép chưa xong: tin nhắc tên tính là đã có ý khi covered, hoặc link trùng nguồn của ý cùng channel", () => {
    const view = mentionsView(
      memo(),
      detail({
        merge: { status: "failed", discardedItems: 0 },
        points,
        mentions: [
          { channel: "ch1", kind: "tag", covered: false, source: src(1) },
          { channel: "ch2", kind: "tag", covered: false, source: src(4) },
          { channel: "ch2", kind: "name", covered: true, source: null },
        ],
      }),
    );
    expect([view.total, view.uncoveredCount, view.coveredCount]).toEqual([3, 1, 2]);
  });

  it("đã ghép thì tin server: link trùng nguồn của ý bị rơi vẫn là chưa có ý trong memo", () => {
    const view = mentionsView(memo(), detail({ points, droppedPoints: ["ch1-p1"], mentions: [{ channel: "ch1", kind: "tag", covered: false, source: src(1) }] }));
    expect([view.uncoveredCount, view.coveredCount]).toEqual([1, 0]);
  });
});

describe("chỗ có thể sót", () => {
  it("mỗi loại một chỗ; thread không có ý nào và tin không được dẫn chỉ để tham khảo", () => {
    const view = one({
      channel: "ch1",
      counts: counts({ messages: 1234, threadsSkipped: 3, lookbackNeededDays: 30 }),
      summary: summary({ truncated: 2, messagesUnsummarized: 4, discardedPoints: 1, threadsUnjudged: [src(1)], threadsWithoutPoints: [src(2)], messagesUncited: 5 }),
    });
    expect(view.gaps.map((k) => k.kind)).toEqual(["threads_skipped", "lookback", "truncated", "messages_unsummarized", "threads_unjudged", "points_discarded"]);
    expect(view.info.map((k) => k.kind)).toEqual(["threads_without_points", "messages_uncited"]);
    expect([view.gapCount, view.clean]).toEqual([6, false]);
    expect(view.line).toBe("1.234 tin, 2 thread. AI không rút ra ý nào từ 1 thread.");
  });

  it("dòng luôn thấy", () => {
    const line = (c: Partial<Counts>, s: Partial<Summary> | null = {}) => one({ channel: "ch1", counts: counts(c), summary: s === null ? null : summary(s) }).line;
    expect(line({})).toBe("10 tin, 2 thread. Thread nào cũng có ý.");
    expect(line({}, { threadsUnjudged: [src(1)] })).toBe("10 tin, 2 thread.");
    // "Thread nào cũng có ý" chỉ khi mọi thread đã đọc đều được AI xét: còn thread chưa đọc, thread không có trả lời nào có chữ, hay memo thiếu số thì chỉ đếm.
    expect(line({ threadsSkipped: 1 })).toBe("10 tin, 2 thread.");
    expect(line({}, { threads: 1 })).toBe("10 tin, 2 thread.");
    expect(line({}, { threads: null })).toBe("10 tin, 2 thread.");
    expect(line({ threadsRead: 0 })).toBe("10 tin, không có thread.");
    expect(line({}, null)).toBe("10 tin, 2 thread. AI chưa tóm channel này.");
    expect(line({ messages: 0 }, null)).toBe("Không có tin nào có chữ trong khoảng ngày này.");
    expect(line({ messagesWithoutText: 3 })).toContain("3 tin không có chữ");
    // Memo cũ không đếm: không nói gì, không hiện 0.
    expect(line({ messagesWithoutText: null })).not.toContain("không có chữ");
  });

  it("chỉ có tin không có chữ là một chỗ; không có tin thì không nhãn; AI chưa tóm là một chỗ", () => {
    expect(one({ channel: "ch1", counts: counts({ messages: 0, messagesWithoutText: 2 }), summary: null }).gapCount).toBe(1);
    expect(one({ channel: "ch1", counts: counts({ messages: 0 }), summary: null })).toMatchObject({ gapCount: 0, clean: false });
    expect(one({ channel: "ch1", counts: counts(), summary: null }).gaps.map((k) => k.kind)).toEqual(["not_summarized"]);
  });

  it("chỉ có tin không có chữ mà còn chỗ sót khác: số ở nhãn bằng số dòng mở ra", () => {
    for (const over of [{}, { threadsSkipped: 1 }, { lookbackNeededDays: 30 }]) {
      const view = one({ channel: "ch1", counts: counts({ messages: 0, messagesWithoutText: 2, ...over }), summary: null });
      expect(view.gapCount).toBe(view.gaps.length);
      expect(view.gapCount).toBe(Object.keys(over).length + 1);
      expect(view.gaps.at(-1)?.kind).toBe("without_text");
    }
  });

  it("không đọc được: chỉ có lý do; không có số liệu: không được coi là đã đọc đủ", () => {
    expect(one({ channel: "ch1", counts: null, summary: null }, { read: "slack_error" })).toMatchObject({ line: null, clean: false, problem: { connect: false } });
    expect(one({ channel: "ch1", counts: null, summary: null })).toMatchObject({ gapCount: 1, clean: false });
  });

  it("câu ở đầu trang lấy dòng đúng đầu tiên", () => {
    const say = (over: { unread?: boolean; gap?: boolean; merge?: boolean; partial?: boolean }) => {
      const m = memo({ status: over.partial ? "partial" : "done", channels: [channel("ch1"), channel("ch2", over.unread ? { read: "slack_error" } : {})] });
      const d = detail({
        merge: { status: "done", discardedItems: over.merge ? 1 : 0 },
        coverage: [{ channel: "ch1", counts: counts(), summary: summary({ truncated: over.gap ? 1 : 0 }) }, { channel: "ch2", counts: counts(), summary: summary() }],
      });
      return coverageSentence(m, d, coverageView(m, d));
    };
    expect(say({})).toEqual({ text: "Đã đọc đủ 2 channel, không thấy chỗ nào có thể sót.", gaps: false });
    expect(say({ unread: true, gap: true }).text).toBe("Trong 1 channel còn lại, 1 channel có chỗ có thể sót.");
    expect(say({ unread: true, merge: true }).text).toBe("Trong 1 channel còn lại, chỉ có thể sót vài mục lúc ghép memo.");
    expect(say({ unread: true })).toEqual({ text: "1 channel còn lại: không thấy chỗ nào có thể sót.", gaps: true });
    expect(say({ gap: true }).text).toBe("Có thể sót ở 1 trên 2 channel.");
    expect(say({ merge: true }).text).toBe("Có thể sót vài mục lúc ghép memo.");
    expect(say({ partial: true })).toEqual({ text: "Không thấy chỗ nào khác có thể sót.", gaps: true });
  });

  it("số tin AI đã đọc bỏ tin chưa tóm và channel chưa được tóm", () => {
    const coverage = [
      { channel: "ch1", counts: counts(), summary: summary({ messagesUnsummarized: 3 }) },
      { channel: "ch2", counts: counts(), summary: null },
    ];
    expect(messagesReadByAi(detail({ coverage }))).toBe(7);
  });
});

describe("trang và hợp đồng API", () => {
  it("mỗi trạng thái hiện gì", () => {
    const kind = (over: Partial<Memo>) => pageKind({ memo: memo(over) });
    for (const status of ["running", "failed", "cancelled", "interrupted"] as const) expect(kind({ status })).toBe("empty");
    expect(kind({ ai: { calls: 0, inputTokens: null, outputTokens: null } })).toBe("empty");
    expect(kind({})).toBe("content");
    expect(kind({ status: "partial" })).toBe("content");
    expect(() => parseMemoRead({ memo: memo(), detail: null })).toThrow();
  });

  it("đọc được câu trả lời; mã lạ không vỡ; sai cấu trúc thì ném", () => {
    const body = { memo: memo(), detail: { ...detail(), items: [{ group: "nhom_la", text: "x", pointCodes: [] }] } };
    expect(parseMemoRead(body).detail?.items[0]?.group).toBe("fyi");
    expect(parseMemoRead({ memo: memo({ status: "running" }), detail: null }).detail).toBeNull();
    for (const bad of [null, {}, { memo: memo(), detail: {} }, { memo: memo(), detail: { ...detail(), coverage: [{ channel: "ch1", counts: {}, summary: null }] } }])
      expect(() => parseMemoRead(bad)).toThrow();
  });
});
