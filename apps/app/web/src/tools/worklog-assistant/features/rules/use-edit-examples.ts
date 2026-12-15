import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { loadWithTimeout } from "../../../../shared/api/polled.ts";
import { deleteEditExample, editExamplesQueryKey, editExamplesRootKey, loadEditExamples, type DeleteExampleOutcome, type EditExamplesDto } from "./api.ts";
import { EditExamplesGone, withoutExample } from "./edit-examples-logic.ts";

const fetchEditExamples = async (ruleSetId: number, signal: AbortSignal | undefined): Promise<EditExamplesDto> => {
  const r = await loadWithTimeout((s) => loadEditExamples(ruleSetId, s), signal);
  if (r.kind === "not_found") throw new EditExamplesGone();
  if (r.kind !== "ok" || r.data === undefined) throw new Error("edit examples load failed");
  return r.data;
};

/**
 * Ví dụ sửa của bộ đang xem (099, `GET /edit-examples?ruleSetId=`). Query bật, `gcTime: 0`: luôn tải mới khi khối dựng, không dùng cache cũ.
 * Không poll; tải lại khi lưu bộ, "Dùng bộ này" và sau khi xoá (`refreshEditExamples`).
 */
export function useEditExamples(ruleSetId: number) {
  return useQuery<EditExamplesDto>({
    queryKey: editExamplesQueryKey(ruleSetId),
    queryFn: ({ signal }) => fetchEditExamples(ruleSetId, signal),
    gcTime: 0,
    retry: false,
  });
}

/** Tải lại ví dụ của mọi bộ (sau lưu bộ rule thành công, sau "Dùng bộ này"): `usable` theo phiên bản mới nhất ngay trên trang. */
export const refreshEditExamples = (client: QueryClient): Promise<void> => client.invalidateQueries({ queryKey: editExamplesRootKey });

/** Xoá một ví dụ (mỗi thẻ một mutation): chỉ gọi server; khối bỏ thẻ khỏi cache bằng `useForgetEditExample` khi `200`/`404`. */
export function useDeleteEditExample() {
  return useMutation<DeleteExampleOutcome, Error, number>({ mutationFn: (id) => deleteEditExample(id) });
}

/**
 * Sau khi xoá xong (`200`/`404`, không optimistic trước khi server trả lời): bỏ thẻ khỏi cache ngay rồi tải lại query của bộ. Lỗi khác: không
 * gọi, cache giữ nguyên.
 */
export function useForgetEditExample(ruleSetId: number) {
  const client = useQueryClient();
  return (id: number): void => {
    const key = editExamplesQueryKey(ruleSetId);
    client.setQueryData<EditExamplesDto | undefined>(key, (data) => withoutExample(data, id));
    void client.invalidateQueries({ queryKey: key });
  };
}
