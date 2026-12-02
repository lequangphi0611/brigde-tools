import { formatPollIdleLine } from "./poll-line.ts";

/** Poller nằm im khi chưa có project (022): chỉ in `[poll] IDLE no_project` đúng một lần, không poll. */
export class IdlePollScheduler {
  private announced = false;

  constructor(private readonly deps: { readonly log: (line: string) => void }) {}

  start(): void {
    if (this.announced) return;
    this.announced = true;
    try {
      this.deps.log(formatPollIdleLine());
    } catch {
      // log lỗi không được làm hỏng khởi động
    }
  }

  stop(): void {}
}
