import type { DistroState, DistroStatus } from "../shared/ports/distro-status.port.ts";

export class FakeDistroStatus implements DistroStatus {
  readonly states = new Map<string, DistroState>();
  readonly asked: string[] = [];

  async installed(): Promise<ReadonlyArray<{ readonly name: string; readonly running: boolean }> | null> {
    this.asked.push("*");
    return this.states.size === 0 ? null : [...this.states].flatMap(([name, s]) => (s === "running" || s === "stopped" ? [{ name, running: s === "running" }] : []));
  }

  async stateOf(distro: string): Promise<DistroState> {
    this.asked.push(distro);
    return this.states.get(distro) ?? "unknown";
  }
}
