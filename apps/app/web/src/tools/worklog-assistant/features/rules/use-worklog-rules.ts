import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { loadWithTimeout } from "../../../../shared/api/polled.ts";
import {
  activateRuleSet,
  createRuleSet,
  deleteRuleSet,
  loadRuleSet,
  loadRuleSets,
  renameRuleSet,
  ruleSetQueryKey,
  ruleSetsQueryKey,
  saveRules,
  type RuleSetDetailDto,
  type RuleSetSummaryDto,
  type SaveRulesBody,
  type SaveRulesOutcome,
} from "./api.ts";
import { activeSetIdOf } from "./rule-sets-logic.ts";
import { refreshEditExamples } from "./use-edit-examples.ts";
import { refreshRuleSetShares } from "./use-rule-set-share.ts";
import { NO_SET_SOURCE, sourceOfDetail, type EditorSource } from "./rules-logic.ts";

/** Chi tiết bộ trả `404 not_found` (bộ không có, của người khác, đã xoá): trang phân biệt với lỗi tải. */
export class RuleSetNotFound extends Error {
  constructor() {
    super("rule set not found");
    this.name = "RuleSetNotFound";
  }
}

const fetchRuleSets = async (signal: AbortSignal | undefined): Promise<readonly RuleSetSummaryDto[]> => {
  const r = await loadWithTimeout(loadRuleSets, signal);
  if (r.kind !== "ok" || r.data === undefined) throw new Error("rule sets load failed");
  return r.data;
};

const fetchRuleSet = async (id: number, signal: AbortSignal | undefined): Promise<RuleSetDetailDto> => {
  const r = await loadWithTimeout((s) => loadRuleSet(id, s), signal);
  if (r.kind === "not_found") throw new RuleSetNotFound();
  if (r.kind !== "ok" || r.data === undefined) throw new Error("rule set load failed");
  return r.data;
};

/**
 * Danh sách bộ còn sống (`GET /rule-sets`, 094 D-7). Query **bật** (dữ liệu cục bộ, rẻ): tải lại khi focus là vô hại vì form của trang chỉ
 * khởi tạo một lần (`rulesReducer`). `gcTime: 0` như 093: mở lại trang luôn tải mới.
 */
export function useRuleSets() {
  return useQuery<readonly RuleSetSummaryDto[]>({
    queryKey: ruleSetsQueryKey,
    queryFn: ({ signal }) => fetchRuleSets(signal),
    gcTime: 0,
    retry: false,
  });
}

/** Chi tiết một bộ (`GET /rule-sets/:id`): form khởi tạo một lần từ dữ liệu đầu; tải lại nền (kể cả 404) không đổi form. */
export function useRuleSet(id: number | null) {
  return useQuery<RuleSetDetailDto>({
    queryKey: ruleSetQueryKey(id ?? 0),
    queryFn: ({ signal }) => fetchRuleSet(id ?? 0, signal),
    enabled: id !== null,
    gcTime: 0,
    retry: false,
  });
}

/** Làm mới danh sách bộ (không động tới query chi tiết). */
export const refreshRuleSets = (client: QueryClient): Promise<void> => client.invalidateQueries({ queryKey: ruleSetsQueryKey, exact: true });

export type ReloadResult = { readonly kind: "ok"; readonly source: EditorSource } | { readonly kind: "gone" } | { readonly kind: "error" };

/**
 * "Tải bản mới nhất" (xung đột): đọc lại bộ đang xem; chưa có bộ (`null`) thì đọc danh sách rồi bộ đang dùng (bộ vừa được tạo ở nơi khác).
 * Qua `fetchQuery` để cache khớp. Không bao giờ ném.
 */
export function useReloadRuleSet() {
  const client = useQueryClient();
  return async (setId: number | null): Promise<ReloadResult> => {
    try {
      let id = setId;
      if (id === null) {
        const sets = await client.fetchQuery({ queryKey: ruleSetsQueryKey, queryFn: ({ signal }) => fetchRuleSets(signal), staleTime: 0 });
        id = activeSetIdOf(sets);
        if (id === null) return { kind: "ok", source: NO_SET_SOURCE };
      }
      const target = id;
      const detail = await client.fetchQuery({ queryKey: ruleSetQueryKey(target), queryFn: ({ signal }) => fetchRuleSet(target, signal), staleTime: 0 });
      return { kind: "ok", source: sourceOfDetail(detail) };
    } catch (e) {
      return e instanceof RuleSetNotFound ? { kind: "gone" } : { kind: "error" };
    }
  };
}

/**
 * Lưu cả bộ (`PUT /rules`). Lưu xong hoặc gặp bộ đã bị xoá: làm mới danh sách bộ (phiên bản, giờ lưu, mục "(đã xoá)"). (099) Lưu xong (kể
 * cả "không thay đổi"): làm mới ví dụ sửa (`usable` theo phiên bản mới nhất). (100) Lưu xong: làm mới trạng thái share (bản share cũ).
 */
export function useSaveWorklogRules() {
  const client = useQueryClient();
  return useMutation<SaveRulesOutcome, Error, SaveRulesBody>({
    mutationFn: (body) => saveRules(body),
    onSuccess: (outcome) => {
      if (outcome.kind === "saved" || outcome.kind === "set_gone") void refreshRuleSets(client);
      if (outcome.kind === "saved") {
        void refreshEditExamples(client);
        void refreshRuleSetShares(client);
      }
    },
  });
}

/**
 * Thao tác bộ (094): tạo, đổi tên, xoá, đặt bộ đang dùng. Thành công thì **đợi** danh sách bộ tải lại xong rồi mới trả (trang điều hướng /
 * vẽ lại thanh chọn theo danh sách mới; xoá gặp 404 cũng coi như xong).
 */
export function useRuleSetOps() {
  const client = useQueryClient();
  async function refreshed<T>(p: Promise<T>, ok: (r: T) => boolean): Promise<T> {
    const r = await p;
    if (ok(r)) await refreshRuleSets(client);
    return r;
  }
  const create = useMutation({
    mutationFn: (name: string) => refreshed(createRuleSet(name), (r) => r.kind === "ok"),
  });
  const rename = useMutation({
    mutationFn: (v: { readonly id: number; readonly name: string }) => refreshed(renameRuleSet(v.id, v.name), (r) => r.kind === "ok"),
    // 100: đổi tên thành công → trạng thái share (bản share giữ tên cũ: outdated).
    onSuccess: (r) => {
      if (r.kind === "ok") void refreshRuleSetShares(client);
    },
  });
  const remove = useMutation({
    mutationFn: (id: number) => refreshed(deleteRuleSet(id), (r) => r.kind === "ok" || r.kind === "not_found"),
  });
  const activate = useMutation({
    mutationFn: (id: number) => refreshed(activateRuleSet(id), (r) => r.kind === "ok" || r.kind === "not_found"),
    // 099: "Dùng bộ này" thành công → làm mới ví dụ sửa.
    onSuccess: (r) => {
      if (r.kind === "ok") void refreshEditExamples(client);
    },
  });
  return { create, rename, remove, activate, busy: create.isPending || rename.isPending || remove.isPending || activate.isPending };
}
