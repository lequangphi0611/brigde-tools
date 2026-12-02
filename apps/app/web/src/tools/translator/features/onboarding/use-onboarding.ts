import { useQuery } from "@tanstack/react-query";
import { onboardingQueryOptions } from "./api.ts";

/** Đường dẫn config.json cho bước 1; null khi chưa biết hoặc gọi API lỗi (trang vẫn hiện đủ nội dung tĩnh). */
export function useConfigFile(): string | null {
  const { data } = useQuery(onboardingQueryOptions);
  return data?.configFile ?? null;
}
