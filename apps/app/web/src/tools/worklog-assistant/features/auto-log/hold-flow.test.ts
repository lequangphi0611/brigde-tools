import { describe, expect, it } from "vitest";
import { runHold, type HoldSteps } from "./hold-flow.ts";

/** Kịch bản: mỗi lần lưu và mỗi lần gửi lấy phần tử kế của hàng đợi. */
function steps(saves: Array<"ok" | "batch" | "invalid">, posts: Array<"ok" | "batch" | "failed">, over: Partial<HoldSteps> = {}) {
  const log: string[] = [];
  let waiting = false;
  const s: HoldSteps = {
    alive: () => true,
    save: async () => {
      const next = saves.shift() ?? "ok";
      waiting = next === "batch";
      log.push(`save:${next}`);
      return next === "ok";
    },
    waitingBatch: () => waiting,
    pick: () => [1],
    post: async () => {
      const next = posts.shift() ?? "ok";
      log.push(`post:${next}`);
      return next;
    },
    wait: async () => void log.push("wait"),
    ...over,
  };
  return { s, log };
}

describe("giữ, bỏ giữ khi app đang log (206)", () => {
  it("lưu hay gửi gặp app đang log thì đợi rồi làm lại, tới khi được", async () => {
    const { s, log } = steps(["batch", "ok", "ok"], ["batch", "ok"]);
    await expect(runHold(s)).resolves.toEqual({ ids: [1], outcome: "ok" });
    expect(log).toEqual(["save:batch", "wait", "save:ok", "post:batch", "wait", "save:ok", "post:ok"]);
  });

  it("không lưu được vì ô sai thì thôi ngay, không lặp", async () => {
    const { s, log } = steps(["invalid"], []);
    await expect(runHold(s)).resolves.toBeNull();
    expect(log).toEqual(["save:invalid"]);
  });

  it("gửi hỏng thì trả lỗi; đổi ngày hay rời trang thì thôi đợi; không còn dòng thì không gửi", async () => {
    await expect(runHold(steps(["ok"], ["failed"]).s)).resolves.toEqual({ ids: [1], outcome: "failed" });
    let turns = 0;
    const gone = steps(["batch", "batch"], [], { alive: () => turns++ < 1 });
    await expect(runHold(gone.s)).resolves.toBeNull();
    expect(gone.log).toEqual(["save:batch", "wait"]);
    const empty = steps(["ok"], [], { pick: () => [] });
    await expect(runHold(empty.s)).resolves.toBeNull();
    expect(empty.log).toEqual(["save:ok"]);
  });
});
