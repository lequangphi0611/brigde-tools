import type { InterruptGuard, InterruptHold } from "../interrupt-guard.port.ts";

/** SIGBREAK là Ctrl+Break, SIGHUP là đóng cửa sổ (Windows cho khoảng 10 giây rồi giết hẳn). */
const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"] as const;

export class SignalInterruptGuard implements InterruptGuard {
  hold(): InterruptHold {
    let hit = false;
    const onSignal = (): void => void (hit = true);
    for (const signal of SIGNALS) process.on(signal, onSignal);
    return {
      interrupted: () => hit,
      release: () => {
        for (const signal of SIGNALS) process.off(signal, onSignal);
      },
    };
  }
}
