import type { QueryClient } from "@tanstack/react-query";
import { onboardingQueryOptions, type OnboardingDto } from "./api.ts";

/**
 * Hỏi server còn thiếu project không (staleTime 0: luôn hỏi lại). Lỗi bất kỳ → `null` (fail open: guard không được
 * chặn Inbox chỉ vì không đọc được trạng thái).
 */
export async function readOnboarding(queryClient: QueryClient): Promise<OnboardingDto | null> {
  try {
    return await queryClient.fetchQuery({ ...onboardingQueryOptions, staleTime: 0 });
  } catch {
    return null;
  }
}

/** Đích chuyển hướng của guard: `/`, `/backlog` và `/projects` → `/onboarding` khi chưa có project; `/onboarding` → `/` khi đã có. null = ở lại. */
export function guardTarget(from: "/" | "/backlog" | "/projects" | "/onboarding", state: OnboardingDto | null): "/" | "/onboarding" | null {
  if (state === null) return null;
  if (from !== "/onboarding" && !state.hasProject) return "/onboarding";
  if (from === "/onboarding" && state.hasProject) return "/";
  return null;
}
