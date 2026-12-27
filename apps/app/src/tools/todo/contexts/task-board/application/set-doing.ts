import type { ItemRef } from "../domain/item-ref.ts";
import { setMark, type SetMarkDeps, type SetSignalResult } from "./set-mark.ts";

/** Đánh dấu hoặc bỏ Đang làm (195), theo luật chung của `setMark`. Không đụng Hôm nay, thứ tự, việc gốc hay việc con. */
export class SetDoing {
  constructor(private readonly deps: SetMarkDeps) {}

  set(userId: number, ref: ItemRef, doing: boolean): SetSignalResult {
    return setMark(this.deps, { read: (signal) => signal.doingAt, write: (repository, ...args) => repository.setDoingAt(...args) }, userId, ref, doing);
  }
}
