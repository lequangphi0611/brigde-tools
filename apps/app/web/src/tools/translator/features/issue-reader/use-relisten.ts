import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { issuePageQueryKey, postRelisten } from "./api.ts";

/** "Theo dõi lại" (006b). Xong thì `invalidateQueries` trang issue (không tự sửa cache) và ghi nhận `done` để hiện câu xác nhận. */
export function useRelisten(issueId: string) {
  const client = useQueryClient();
  const [done, setDone] = useState(false);
  const mutation = useMutation({
    mutationFn: () => postRelisten(issueId),
    onSuccess: () => client.invalidateQueries({ queryKey: issuePageQueryKey(issueId), exact: true }),
  });
  const send = (): void => {
    setDone(false);
    mutation.mutate(undefined, { onSuccess: () => setDone(true) });
  };
  return { send, pending: mutation.isPending, failed: mutation.isError, done };
}
