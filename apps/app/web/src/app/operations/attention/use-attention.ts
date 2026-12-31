import { useQuery, useQueryClient } from "@tanstack/react-query";
import { attentionPageQuery } from "./page-query.ts";

/** Tải khi mở trang, khi quay lại tab và mỗi 5 phút. */
export function useAttention() {
  return useQuery(attentionPageQuery(useQueryClient()));
}
