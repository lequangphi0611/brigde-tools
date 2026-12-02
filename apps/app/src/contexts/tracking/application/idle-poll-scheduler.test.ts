import { describe, expect, it } from "vitest";
import { IdlePollScheduler } from "./idle-poll-scheduler.ts";

describe("022 IdlePollScheduler", () => {
  it("start in đúng một dòng IDLE, start lần hai không in lại, stop không lỗi", () => {
    const lines: string[] = [];
    const s = new IdlePollScheduler({ log: (l) => lines.push(l) });
    s.start();
    s.start();
    s.stop();
    s.stop();
    expect(lines).toEqual(["[poll] IDLE no_project"]);
  });
});
