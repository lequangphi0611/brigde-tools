import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { audiencesQueryKey, fetchAudiences, MessageCallError, postSendMessage, sentQueryKey, type About, type PersonDto } from "./api.ts";
import { afterFailure, applyPrefill, bodyCount, EMPTY_DRAFT, errorOutcome, outcomeAfterChange, pruneSelected, sendInput, validateDraft, visibleNotice, type Draft, type Outcome } from "./compose-logic.ts";
import { readMessagePrefill, withoutMessagePrefill, type MessagePrefill } from "./prefill.ts";

/** Form soạn tin (223): nháp, kiểm, gửi một lần một, điền sẵn. Đặt ở trang để mục Đã gửi điền được tin đính chính. */
export function useCompose() {
  const client = useQueryClient();
  const navigate = useNavigate();
  // `always`: mất mạng thì báo lỗi ngay, không để TanStack treo lượt tải.
  const audiences = useQuery({
    queryKey: audiencesQueryKey,
    networkMode: "always",
    // `always` tắt mặc định này: có mạng lại thì đọc lại.
    refetchOnReconnect: true,
    queryFn: async ({ signal }) => {
      const r = await fetchAudiences(signal);
      if (r.kind !== "ok") throw new Error("load failed");
      return r.data;
    },
  });

  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [search, setSearch] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Đã có lần gửi mất câu trả lời (`afterFailure`).
  const [unsure, setUnsure] = useState(false);
  const [pending, setPending] = useState(false);
  const sending = useRef(false);
  const refs = {
    to: useRef<HTMLSelectElement>(null),
    search: useRef<HTMLInputElement>(null),
    level: useRef<HTMLInputElement>(null),
    body: useRef<HTMLTextAreaElement>(null),
  };
  // Focus sau khi form đã vẽ lại (và hộp thoại đã rời DOM).
  const [focus, setFocus] = useState<{ readonly on: "to" | "body" } | null>(null);
  useEffect(() => {
    if (focus !== null) refs[focus.on].current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  const fill = (base: Draft, prefill: MessagePrefill, people: readonly PersonDto[], on: "to" | "body"): void => {
    const applied = applyPrefill(base, prefill, people);
    setDraft(applied.draft);
    setNotice(applied.notice);
    setSearch("");
    setAttempted(false);
    setOutcome(null);
    setUnsure(false);
    setFocus({ on });
  };

  // Khai trước effect điền sẵn: cùng một lượt vẽ thì điền sẵn đè lên.
  const names = useRef(new Map<number, string>());
  useEffect(() => {
    const list = audiences.data?.people;
    if (list === undefined) return;
    for (const p of list) names.current.set(p.userId, p.username);
    const pruned = pruneSelected(draft, names.current, list);
    if (pruned === null) return;
    setDraft(pruned.draft);
    setNotice(pruned.notice);
    // Chỉ khi danh sách đổi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audiences.data]);

  const historyState = useRouterState({ select: (s) => s.location.state });
  const prefill = useMemo(() => readMessagePrefill(historyState), [historyState]);
  const applied = useRef<string | null>(null);
  const people = audiences.isFetchedAfterMount ? audiences.data?.people : undefined;
  useEffect(() => {
    const key = prefill === null ? null : JSON.stringify(prefill);
    if (key === null) applied.current = null;
    if (key === null || people === undefined) return;
    if (applied.current !== key) {
      applied.current = key;
      // Từ trang khác sang: đứng ở "Gửi tới" để trang mở từ đầu, thấy người nhận và câu dẫn; focus ở ô nội dung sẽ cuộn khuất chúng.
      fill(draft, prefill!, people, "to");
    }
    void navigate({ to: "/admin/messages", replace: true, state: withoutMessagePrefill as never });
    // Chỉ điền một lần cho mỗi lần được điền sẵn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill, people]);

  const change = (patch: Partial<Draft>): void => {
    setDraft((d) => ({ ...d, ...patch }));
    setOutcome((o) => outcomeAfterChange(o, patch));
    if (patch.selected !== undefined || patch.mode !== undefined) setNotice(null);
  };

  const submit = async (): Promise<void> => {
    // Cờ đồng bộ: hai lần bấm trong cùng một nhịp không thấy `pending` mới.
    if (sending.current) return;
    setAttempted(true);
    const errors = validateDraft(draft);
    const invalid = errors.to !== undefined ? (draft.mode === "people" ? refs.search : refs.to) : errors.level !== undefined ? refs.level : errors.body !== undefined ? refs.body : null;
    if (invalid !== null || draft.level === null) {
      invalid?.current?.focus();
      return;
    }
    sending.current = true;
    setPending(true);
    setOutcome(null);
    try {
      const { message, skipped = [] } = await postSendMessage(sendInput(draft));
      setDraft(EMPTY_DRAFT);
      setSearch("");
      setAttempted(false);
      setNotice(null);
      setUnsure(false);
      setOutcome({ kind: "sent", count: message.recipients, skipped, body: message.body });
      void client.invalidateQueries({ queryKey: sentQueryKey });
    } catch (e) {
      const failure = e instanceof MessageCallError ? errorOutcome(e.code, bodyCount(draft.body), e.rejected) : errorOutcome(null);
      const next = afterFailure(unsure, failure);
      setOutcome(next.outcome);
      setUnsure(next.unsure);
      if (next.unsure) void client.invalidateQueries({ queryKey: sentQueryKey });
      if (failure.kind === "to") void audiences.refetch();
    } finally {
      sending.current = false;
      setPending(false);
    }
  };

  const local = attempted ? validateDraft(draft) : {};
  const errors = {
    // Lỗi của server đứng trước lỗi tại chỗ tới khi người dùng chọn lại.
    to: outcome?.kind === "to" ? outcome.text : local.to,
    level: local.level,
    body: local.body ?? (outcome?.kind === "body" ? outcome.text : undefined),
  };

  return {
    audiences,
    draft,
    search,
    setSearch,
    errors,
    outcome,
    notice: visibleNotice(notice, outcome),
    unsure,
    pending,
    refs,
    change,
    submit,
    /** "Soạn tin đính chính" (233): chọn sẵn đúng người, mức để trống, giữ nội dung đang soạn; mang theo việc của tin đã thu hồi (234). */
    correct: (targets: readonly PersonDto[], about: About | null) => fill({ ...draft, level: null }, { people: targets, ...(about === null ? {} : { about }) }, audiences.data?.people ?? [], "body"),
  };
}

export type Compose = ReturnType<typeof useCompose>;
