/** Giữ, bỏ giữ dòng nháp (205, 206). Thuần: lưu, gửi và đợi là hàm được đưa vào. */
export interface HoldSteps {
  /** `false` = đã đổi ngày hay rời trang. */
  readonly alive: () => boolean;
  readonly save: () => Promise<boolean>;
  /** Lần lưu vừa rồi chưa được chỉ vì app đang log. */
  readonly waitingBatch: () => boolean;
  readonly pick: () => readonly number[];
  readonly post: (ids: readonly number[]) => Promise<"ok" | "batch" | "failed">;
  readonly wait: () => Promise<void>;
}

export interface HoldResult {
  readonly ids: readonly number[];
  readonly outcome: "ok" | "failed";
}

/** Lưu rồi gửi; app đang log thì đợi và làm lại, không báo lỗi. `null` = không gửi gì (chưa lưu được, không còn dòng, đã đi chỗ khác). */
export async function runHold({ alive, save, waitingBatch, pick, post, wait }: HoldSteps): Promise<HoldResult | null> {
  while (alive()) {
    if (!(await save())) {
      if (!waitingBatch()) return null;
    } else {
      const ids = pick();
      if (ids.length === 0) return null;
      const outcome = await post(ids);
      if (outcome !== "batch") return { ids, outcome };
    }
    await wait();
  }
  return null;
}
