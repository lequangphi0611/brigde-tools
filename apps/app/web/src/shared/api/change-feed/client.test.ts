import { describe, expect, it, vi } from "vitest";
import { createChangeFeedConnection, type SharedWorkerLike } from "./client.ts";
import type { FeedCore } from "./feed-core.ts";
import { createPortHub, type HubCore, type PortLike } from "./port-hub.ts";

function fakeWorker() {
  const posted: unknown[] = [];
  const w: SharedWorkerLike = { port: { postMessage: (m) => void posted.push(m), onmessage: null, start: vi.fn() }, onerror: null };
  return { w, posted };
}
function fakeCore(): FeedCore & { reconnect: ReturnType<typeof vi.fn> } {
  return { status: () => "connecting", start: vi.fn(), reconnect: vi.fn() };
}
const handlers = () => ({ onStatus: vi.fn(), onChange: vi.fn() });

describe("createChangeFeedConnection (AC-18)", () => {
  it("có SharedWorker: chuyển status/change tới handler, reconnect gửi lệnh cho worker, không chạy luồng trong tab", () => {
    const { w, posted } = fakeWorker();
    const startInTab = vi.fn(fakeCore);
    const h = handlers();
    const conn = createChangeFeedConnection({ createWorker: () => w, startInTab }, h);
    w.port.onmessage?.({ data: { type: "status", status: "open" } });
    w.port.onmessage?.({ data: { type: "change", topics: ["a"] } });
    expect(h.onStatus).toHaveBeenCalledWith("open");
    expect(h.onChange).toHaveBeenCalledWith(["a"]);
    conn.reconnect();
    expect(posted).toEqual([{ type: "reconnect" }]);
    expect(startInTab).not.toHaveBeenCalled();
  });

  it("không có SharedWorker: chạy luồng trong tab; reconnect gọi core của tab", () => {
    const core = fakeCore();
    const startInTab = vi.fn(() => core);
    const conn = createChangeFeedConnection({ createWorker: undefined, startInTab }, handlers());
    expect(startInTab).toHaveBeenCalledTimes(1);
    conn.reconnect();
    expect(core.reconnect).toHaveBeenCalledTimes(1);
  });

  it("tạo worker ném lỗi: dự phòng trong tab", () => {
    const startInTab = vi.fn(fakeCore);
    createChangeFeedConnection({ createWorker: () => { throw new Error("x"); }, startInTab }, handlers());
    expect(startInTab).toHaveBeenCalledTimes(1);
  });

  it("worker onerror: chuyển sang luồng trong tab, gỡ onmessage của worker, reconnect đi vào tab", () => {
    const { w, posted } = fakeWorker();
    const core = fakeCore();
    const startInTab = vi.fn(() => core);
    const conn = createChangeFeedConnection({ createWorker: () => w, startInTab }, handlers());
    w.onerror?.(new Event("error"));
    w.onerror?.(new Event("error"));
    expect(startInTab).toHaveBeenCalledTimes(1);
    expect(w.port.onmessage).toBeNull();
    conn.reconnect();
    expect(core.reconnect).toHaveBeenCalledTimes(1);
    expect(posted).toEqual([]);
  });

  it("pagehide: tab gửi bye cho worker", () => {
    const { w, posted } = fakeWorker();
    let hide: (() => void) | undefined;
    createChangeFeedConnection({ createWorker: () => w, startInTab: fakeCore, onPageHide: (fn) => (hide = fn) }, handlers());
    hide?.();
    expect(posted).toEqual([{ type: "bye" }]);
  });
});

describe("createPortHub (AC-18)", () => {
  function setup() {
    const core: HubCore & { reconnect: ReturnType<typeof vi.fn>; start: ReturnType<typeof vi.fn> } = { status: () => "open", start: vi.fn(), reconnect: vi.fn() };
    const hub = createPortHub(() => core);
    const mkPort = (): PortLike & { sent: unknown[] } => {
      const sent: unknown[] = [];
      return { sent, postMessage: (m) => void sent.push(m), onmessage: null, start: vi.fn() };
    };
    return { core, hub, mkPort };
  }

  it("port mới nhận status hiện tại, khởi động core, nhận broadcast", () => {
    const { core, hub, mkPort } = setup();
    const p = mkPort();
    hub.connect(p);
    expect(p.sent).toEqual([{ type: "status", status: "open" }]);
    expect(core.start).toHaveBeenCalled();
    hub.broadcast({ type: "change", topics: ["t"] });
    expect(p.sent).toHaveLength(2);
  });

  it("lệnh reconnect chuyển cho core", () => {
    const { core, hub, mkPort } = setup();
    const p = mkPort();
    hub.connect(p);
    p.onmessage?.({ data: { type: "reconnect" } });
    expect(core.reconnect).toHaveBeenCalledTimes(1);
  });

  it("bye: xoá port, không phát nữa", () => {
    const { hub, mkPort } = setup();
    const a = mkPort();
    const b = mkPort();
    hub.connect(a);
    hub.connect(b);
    a.onmessage?.({ data: { type: "bye" } });
    expect(hub.size()).toBe(1);
    hub.broadcast({ type: "change", topics: ["t"] });
    expect(a.sent).toHaveLength(1);
    expect(b.sent).toHaveLength(2);
  });

  it("port ném lỗi khi phát bị bỏ", () => {
    const { hub, mkPort } = setup();
    const a = mkPort();
    hub.connect(a);
    a.postMessage = () => { throw new Error("closed"); };
    hub.broadcast({ type: "change", topics: ["t"] });
    expect(hub.size()).toBe(0);
  });
});
