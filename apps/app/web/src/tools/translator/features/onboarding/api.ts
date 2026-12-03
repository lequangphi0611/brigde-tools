import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";
import { onboardingQueryKey } from "../../shared/onboarding-key.ts";

/** DTO khai báo lại từ `GET /api/onboarding` (khớp `OnboardingView` phía server; web không import server). */
export interface OnboardingDto {
  readonly hasProject: boolean;
  readonly configFile: string | null;
}

export { onboardingQueryKey };

export const fetchOnboarding = (signal?: AbortSignal): Promise<FetchResult<OnboardingDto>> =>
  getJson("/api/onboarding", signal, (j) => j as OnboardingDto);

/** Query options dùng chung cho hook và guard (một queryFn trên một key). Lỗi/không ok → ném. */
export const onboardingQueryOptions = {
  queryKey: onboardingQueryKey,
  queryFn: async ({ signal }: { signal?: AbortSignal }): Promise<OnboardingDto> => {
    const r = await fetchOnboarding(signal);
    if (r.kind !== "ok") throw new Error("onboarding unavailable");
    return r.data;
  },
};
