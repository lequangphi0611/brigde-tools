import type { QueryClient } from "@tanstack/react-query";
import { isAdminSession, sessionQueryKey } from "../../../../shared/api/viewer-role.ts";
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

/**
 * Như `readOnboarding` nhưng chỉ khi phiên là admin (031): `/api/onboarding` là route chỉ admin, member (hoặc chưa biết phiên)
 * không gọi, guard 022 bỏ qua (trả `null` = ở lại).
 */
export async function readOnboardingForAdmin(queryClient: QueryClient): Promise<OnboardingDto | null> {
  if (!isAdminSession(queryClient.getQueryData(sessionQueryKey))) return null;
  return readOnboarding(queryClient);
}

/** Đích chuyển hướng của guard: `/`, `/backlog` và `/projects` → `/onboarding` khi chưa có project; `/onboarding` → `/` khi đã có. null = ở lại. */
export function guardTarget(from: "/" | "/backlog" | "/projects" | "/onboarding", state: OnboardingDto | null): "/" | "/onboarding" | null {
  if (state === null) return null;
  if (from !== "/onboarding" && !state.hasProject) return "/onboarding";
  if (from === "/onboarding" && state.hasProject) return "/";
  return null;
}
