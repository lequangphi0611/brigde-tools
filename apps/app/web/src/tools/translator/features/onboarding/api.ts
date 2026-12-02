import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";

/** DTO khai báo lại từ `GET /api/onboarding` (khớp `OnboardingView` phía server; web không import server). */
export interface OnboardingDto {
  readonly hasProject: boolean;
  readonly configFile: string | null;
}

export const onboardingQueryKey = ["translator", "onboarding"] as const;

export const fetchOnboarding = (signal?: AbortSignal): Promise<FetchResult<OnboardingDto>> =>
  getJson("/api/onboarding", signal, (j) => j as OnboardingDto);
