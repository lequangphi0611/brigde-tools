import { useQuery } from "@tanstack/react-query";
import { fetchSession, sessionQueryKey, type SessionDto } from "./api.ts";

/** Phiên hiện tại (cache do guard đặt; không tự làm mới: quyền đổi thì `session-expiry.ts` đọc lại). */
export function useSession(): SessionDto | undefined {
  return useQuery({
    queryKey: sessionQueryKey,
    queryFn: async () => {
      const r = await fetchSession();
      if (!r.ok) throw new Error("session unavailable");
      return r.data;
    },
    staleTime: Infinity,
  }).data;
}
