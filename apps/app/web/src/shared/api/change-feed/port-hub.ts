import type { FeedStatus, FeedCommand, FeedMessage } from "./types.ts";

export interface PortLike {
  postMessage: (m: FeedMessage) => void;
  onmessage: ((e: { data: unknown }) => void) | null;
  start?: () => void;
}

export interface HubCore {
  readonly status: () => FeedStatus;
  readonly start: () => void;
  readonly reconnect: () => void;
}

export interface PortHub {
  readonly connect: (port: PortLike) => void;
  readonly broadcast: (m: FeedMessage) => void;
  readonly size: () => number;
}

/**
 * Quản lý các port tab của SharedWorker (052, D-7, AC-18): phát tới mọi port, bỏ port lỗi,
 * xoá port khi tab gửi `{type:"bye"}` (pagehide), `reconnect` chuyển cho core.
 */
export function createPortHub(getCore: () => HubCore): PortHub {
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
  return {
    broadcast,
    size: () => ports.size,
    connect(port) {
      const core = getCore();
      ports.add(port);
      port.onmessage = (m) => {
        const type = (m.data as Partial<FeedCommand> | null)?.type;
        if (type === "reconnect") core.reconnect();
        else if (type === "bye") {
          ports.delete(port);
          port.onmessage = null;
        }
      };
      port.start?.();
      port.postMessage({ type: "status", status: core.status() });
      core.start();
    },
  };
}
