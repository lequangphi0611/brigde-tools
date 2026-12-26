import type { ItemRef } from "../domain/item-ref.ts";
import { setMark, type SetMarkDeps, type SetSignalResult } from "./set-mark.ts";

/** Đánh dấu hoặc bỏ Quan trọng (150a), theo luật chung của `setMark`. */
export class SetImportant {
  constructor(private readonly deps: SetMarkDeps) {}

  set(userId: number, ref: ItemRef, important: boolean): SetSignalResult {
    return setMark(this.deps, { read: (signal) => signal.importantAt, write: (repository, ...args) => repository.setImportantAt(...args) }, userId, ref, important);
  }
}
