import { useQuery } from "@tanstack/react-query";
import { fetchOnboarding, onboardingQueryKey } from "./api.ts";

/** Đường dẫn config.json cho bước 1; null khi chưa biết hoặc gọi API lỗi (trang vẫn hiện đủ nội dung tĩnh). */
export function useConfigFile(): string | null {
  const { data } = useQuery({
    queryKey: onboardingQueryKey,
    queryFn: async ({ signal }) => {
      const r = await fetchOnboarding(signal);
      if (r.kind !== "ok") throw new Error("onboarding unavailable");
      return r.data;
    },
  });
  return data?.configFile ?? null;
}
