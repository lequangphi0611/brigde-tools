/// SharedWorker (052, D-7): một luồng đẩy cho mọi tab của một trình duyệt. Tab gửi `{type:"reconnect"}` / `{type:"bye"}`, worker phát `FeedMessage`.
import { createFeedCore } from "./feed-core.ts";
import { createPortHub, type PortLike } from "./port-hub.ts";

interface ConnectEvent {
  readonly ports: readonly PortLike[];
}
const scope = self as unknown as { onconnect: ((e: ConnectEvent) => void) | null };

const hub = createPortHub(() => core);
const core = createFeedCore({
  fetch: (...a) => fetch(...a),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  random: Math.random,
  onStatus: (status) => hub.broadcast({ type: "status", status }),
  onChange: (topics) => hub.broadcast({ type: "change", topics }),
});

scope.onconnect = (e) => {
  const port = e.ports[0];
  if (port !== undefined) hub.connect(port);
};
