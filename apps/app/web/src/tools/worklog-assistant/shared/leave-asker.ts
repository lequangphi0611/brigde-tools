import type { LeaveQuestion } from "../../../shared/router/leave-question.ts";

/**
 * Một câu hỏi "rời trang?" đang chờ cho nơi không đi qua router (192 AC-11: đăng xuất). `setOpen` bật hộp thoại của trang; hộp gọi `reply`.
 * Trang gỡ thì gọi `reply(false)` để nơi hỏi không chờ mãi.
 */
export function createLeaveAsker(setOpen: (open: boolean) => void): { readonly ask: LeaveQuestion; readonly reply: (leave: boolean) => void } {
  let pending: { readonly answer: Promise<boolean>; readonly resolve: (leave: boolean) => void } | null = null;
  return {
    ask() {
      if (pending !== null) return pending.answer;
      let resolve: (leave: boolean) => void = () => {};
      const answer = new Promise<boolean>((r) => (resolve = r));
      pending = { answer, resolve };
      setOpen(true);
      return answer;
    },
    reply(leave) {
      if (pending === null) return;
      const { resolve } = pending;
      pending = null;
      setOpen(false);
      resolve(leave);
    },
  };
}
