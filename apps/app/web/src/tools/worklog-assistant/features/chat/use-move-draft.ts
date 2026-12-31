import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { postMoveDrafts, type MoveOutcome, type MovePayload } from "./api.ts";

/**
 * Một lần chuyển ngày (203), dùng chung cho hộp log và bảng nháp. Khoá bằng cờ đồng bộ: bấm đúp không gửi hai lần. `run` trả `null` khi
 * đang có lần khác chạy. `finish` mở khoá, gọi sau khi nơi dùng xử lý xong kết quả.
 */
export function useMoveDraft() {
  const guard = useRef(false);
  const [pending, setPending] = useState(false);
  const mutation = useMutation<MoveOutcome, Error, MovePayload>({
    mutationFn: postMoveDrafts,
    // App chạy localhost: trình duyệt báo mất mạng vẫn gửi, không để treo ở "Đang chuyển…" rồi tự gửi muộn.
    networkMode: "always",
  });
  return {
    pending,
    run: async (payload: MovePayload): Promise<MoveOutcome | null> => {
      if (guard.current) return null;
      guard.current = true;
      setPending(true);
      return mutation.mutateAsync(payload).catch((): MoveOutcome => ({ ok: false, failure: { error: "app_error" } }));
    },
    finish: () => {
      guard.current = false;
      setPending(false);
    },
  };
}
