import { bindAddressOf, type NetworkMode } from "./network-mode.ts";

/** Dòng `[startup] network=…` (032, D-6). Không in tên host/IP, chỉ số lượng. */
export function networkLine(mode: NetworkMode, port: number): string {
  const bind = bindAddressOf(mode);
  return mode.kind === "lan" ? `[startup] network=lan bind=${bind} port=${port} hosts=${mode.hosts.length}` : `[startup] network=loopback bind=${bind} port=${port}`;
}

export function listeningLine(bind: string, port: number, adapters: string | undefined): string {
  return `listening on http://${bind}:${port} (adapters=${adapters ?? "real"})`;
}
