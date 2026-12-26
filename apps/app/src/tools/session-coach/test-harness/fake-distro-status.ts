import type { DistroState, DistroStatus } from "../shared/ports/distro-status.port.ts";

export class FakeDistroStatus implements DistroStatus {
  readonly states = new Map<string, DistroState>();
  readonly asked: string[] = [];

  async stateOf(distro: string): Promise<DistroState> {
    this.asked.push(distro);
    return this.states.get(distro) ?? "unknown";
  }
}
