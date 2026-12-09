import { describe, expect, it } from "vitest";
import { decideThrottle, recordFailure, THROTTLE_WINDOW_MS, type ThrottleState } from "./login-throttle.ts";

const T = Date.parse("2026-12-01T03:00:00Z");

function failTimes(n: number, at = T): ThrottleState | null {
  let s: ThrottleState | null = null;
  for (let i = 0; i < n; i++) s = recordFailure(s, at + i * 1000);
  return s;
}

describe("029 AC-7 hàm quyết định LoginThrottle", () => {
  it("chưa có trạng thái hoặc dưới 5 lần → không chặn", () => {
    expect(decideThrottle(null, T)).toEqual({ blocked: false });
    expect(decideThrottle(failTimes(4), T + 10_000)).toEqual({ blocked: false });
  });

  it("5 lần sai → chặn tới hết 15 phút kể từ lần sai đầu", () => {
    const s = failTimes(5);
    expect(decideThrottle(s, T + 60_000)).toEqual({ blocked: true, retryAfterSec: 15 * 60 - 60 });
  });

  it("qua hết cửa sổ → không chặn, lần sai kế bắt đầu cửa sổ mới", () => {
    const s = failTimes(5);
    const later = T + THROTTLE_WINDOW_MS;
    expect(decideThrottle(s, later)).toEqual({ blocked: false });
    expect(recordFailure(s, later)).toEqual({ firstFailureAt: later, failures: 1 });
  });

  it("lần sai trong cửa sổ giữ mốc đầu", () => {
    expect(failTimes(3)).toEqual({ firstFailureAt: T, failures: 3 });
  });
});

describe("059 AC-2 hàm quyết định tham số hoá", () => {
  const signup = { maxAttempts: 10, windowMs: 15 * 60 * 1000 };
  it("giới hạn riêng: chặn ở lần thứ 10, không chặn ở 9", () => {
    let s: ThrottleState | null = null;
    for (let i = 0; i < 9; i++) s = recordFailure(s, T, signup);
    expect(decideThrottle(s, T, signup)).toEqual({ blocked: false });
    s = recordFailure(s, T, signup);
    expect(decideThrottle(s, T, signup)).toEqual({ blocked: true, retryAfterSec: 900 });
    expect(decideThrottle(s, T + signup.windowMs, signup)).toEqual({ blocked: false });
  });
  it("mặc định vẫn 5 lần / 15 phút", () => {
    expect(decideThrottle(failTimes(5), T, undefined)).toMatchObject({ blocked: true });
  });
});
