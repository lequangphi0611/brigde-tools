import { useQuery } from "@tanstack/react-query";
import { loadWithTimeout, type Loaded } from "../../../shared/api/polled.ts";
import { errorsQueryKey, fetchErrors, fetchPersonErrors, personErrorsQueryKey, type ErrorOverviewDto, type PersonErrorsDto } from "./api.ts";

/** Không có tín hiệu đẩy: tải lại khi mở trang và khi quay lại tab (mặc định của `query-client`). */
const reading = { networkMode: "always", refetchOnReconnect: true } as const;

export function useErrors() {
  return useQuery({
    queryKey: errorsQueryKey,
    ...reading,
    queryFn: async ({ signal }): Promise<ErrorOverviewDto> => {
      const r = await loadWithTimeout(fetchErrors, signal);
      if (r.kind !== "ok") throw new Error("load failed");
      return r.data;
    },
  });
}

export function usePersonErrors(userId: string) {
  return useQuery({
    queryKey: personErrorsQueryKey(userId),
    ...reading,
    queryFn: async ({ signal }): Promise<Loaded<PersonErrorsDto>> => {
      const r = await loadWithTimeout((s) => fetchPersonErrors(userId, s), signal);
      if (r.kind === "error") throw new Error("load failed");
      return r;
    },
  });
}
