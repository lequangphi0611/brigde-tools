import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { rulesPayload, toggleOption, type RulesForm } from "../add-project/index.ts";
import { closeRuleInspectQueryKey, fetchCloseRuleInspect, putCloseRule } from "./api.ts";
import { initialEditRules, selectFieldForEdit } from "./close-rule-form.ts";
import type { CloseRuleInspect, CloseRuleSaved, CloseRuleSaveErrorCode, CloseRuleSaveResult } from "./close-rule-logic.ts";

let opens = 0;

/**
 * Một lần mở hộp sửa quy tắc đóng (120b UI-3): kiểm khi mở và khi "Thử lại" (query tắt, khoá riêng mỗi lần mở, `gcTime: 0`; tín hiệu
 * đẩy và focus không tải lại, nên form không bị dựng lại khi danh sách/Backlog làm mới); form ban đầu = quy tắc đang lưu (D-6), người
 * dùng sửa thì giữ bản sửa; `PUT` một lần mỗi lúc (cờ đồng bộ, không dựa vào `isPending`), lỗi giữ tới lần bấm sau.
 */
export function useCloseRule(seq: number) {
  const [openId] = useState(() => String(++opens));
  const query = useQuery<CloseRuleInspect>({
    queryKey: closeRuleInspectQueryKey(seq, openId),
    queryFn: ({ signal }) => fetchCloseRuleInspect(seq, signal),
    enabled: false,
    gcTime: 0,
  });
  const { refetch } = query;
  useEffect(() => {
    void refetch();
  }, [refetch]);
  const inspect: CloseRuleInspect | null = query.isFetching ? null : (query.data ?? null);
  const data = inspect?.kind === "ready" ? inspect.data : null;
  const initial = useMemo(() => (data === null ? null : initialEditRules(data.fields, data.rule)), [data]);
  const [edit, setEdit] = useState<RulesForm | null>(null);
  const form = edit ?? initial?.form ?? null;
  const [saveError, setSaveError] = useState<CloseRuleSaveErrorCode | null>(null);
  const [saved, setSaved] = useState<CloseRuleSaved | null>(null);
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);

  return {
    inspect,
    data,
    form,
    stale: initial?.stale ?? null,
    saveError,
    saved,
    saving,
    retry: (): void => {
      setEdit(null);
      void refetch();
    },
    selectField: (name: string | null): void => {
      if (data !== null) setEdit(selectFieldForEdit(data.fields, data.rule, name));
    },
    toggle: (option: string, checked: boolean): void => {
      if (data !== null && form !== null) setEdit(toggleOption(form, data.fields, option, checked));
    },
    /** Gửi `PUT`; trả kết quả để hộp chọn focus. Đang gửi hoặc chưa có form → `null`. */
    save: async (): Promise<CloseRuleSaveResult | null> => {
      if (lock.current || form === null) return null;
      lock.current = true;
      setSaving(true);
      setSaveError(null);
      const result = await putCloseRule(seq, rulesPayload(form));
      lock.current = false;
      setSaving(false);
      if (result.kind === "saved") setSaved({ rule: result.rule, changed: result.changed });
      else setSaveError(result.code);
      return result;
    },
  };
}
