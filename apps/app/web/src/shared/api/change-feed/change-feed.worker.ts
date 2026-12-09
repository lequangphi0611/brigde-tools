/// SharedWorker (052, D-7): một luồng đẩy cho mọi tab của một trình duyệt. Tab gửi `{type:"reconnect"}`, worker phát `FeedMessage`.
import { createFeedCore } from "./feed-core.ts";
import type { FeedCommand, FeedMessage } from "./types.ts";

interface PortLike {
  postMessage: (m: FeedMessage) => void;
  onmessage: ((e: { data: unknown }) => void) | null;
  start?: () => void;
}
interface ConnectEvent {
  readonly ports: readonly PortLike[];
}
const scope = self as unknown as { onconnect: ((e: ConnectEvent) => void) | null };

const ports = new Set<PortLike>();
const broadcast = (m: FeedMessage): void => {
  for (const p of ports) {
    try {
      p.postMessage(m);
    } catch {
      ports.delete(p);
    }
  }
};

const core = createFeedCore({
  fetch: (...a) => fetch(...a),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  random: Math.random,
  onStatus: (status) => broadcast({ type: "status", status }),
  onChange: (topics) => broadcast({ type: "change", topics }),
});

scope.onconnect = (e) => {
  const port = e.ports[0];
  if (port === undefined) return;
  ports.add(port);
  port.onmessage = (m) => {
    if ((m.data as Partial<FeedCommand> | null)?.type === "reconnect") core.reconnect();
  };
  port.start?.();
  port.postMessage({ type: "status", status: core.status() });
  core.start();
};
