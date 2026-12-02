import type { QueryClient } from "@tanstack/react-query";
import { fetchOnboarding, onboardingQueryKey, type OnboardingDto } from "./api.ts";

/**
 * Hỏi server còn thiếu project không (staleTime 0: luôn hỏi lại). Lỗi bất kỳ → `null` (fail open: guard không được
 * chặn Inbox chỉ vì không đọc được trạng thái).
 */
export async function readOnboarding(queryClient: QueryClient): Promise<OnboardingDto | null> {
  try {
    return await queryClient.fetchQuery({
      queryKey: onboardingQueryKey,
      staleTime: 0,
      queryFn: async ({ signal }) => {
        const r = await fetchOnboarding(signal);
        if (r.kind !== "ok") throw new Error("onboarding unavailable");
        return r.data;
      },
    });
  } catch {
    return null;
  }
}

/** Đích chuyển hướng của guard: `/` → `/onboarding` khi chưa có project; `/onboarding` → `/` khi đã có. null = ở lại. */
export function guardTarget(from: "/" | "/onboarding", state: OnboardingDto | null): "/" | "/onboarding" | null {
  if (state === null) return null;
  if (from === "/" && !state.hasProject) return "/onboarding";
  if (from === "/onboarding" && state.hasProject) return "/";
  return null;
}
