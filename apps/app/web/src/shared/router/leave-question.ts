/**
 * Hỏi trước khi rời mà không qua router (192 AC-11: đăng xuất). `useBlocker` chỉ thấy điều hướng; đăng xuất xoá phiên rồi mới điều hướng,
 * nên trang còn thay đổi chưa lưu đăng ký câu hỏi ở đây.
 *
 * Trang dùng: `useEffect(() => (dirty ? registerLeaveQuestion(ask) : undefined), [dirty])`. `ask` hiện hộp thoại của trang và trả `true` khi người
 * dùng chọn rời. Trang gỡ lúc hộp đang mở thì tự trả `false`, để nơi hỏi không chờ mãi.
 */
export type LeaveQuestion = () => Promise<boolean>;

const questions: Array<{ readonly ask: LeaveQuestion }> = [];

/** Trả hàm gỡ đăng ký. */
export function registerLeaveQuestion(ask: LeaveQuestion): () => void {
  const entry = { ask };
  questions.push(entry);
  return () => {
    const at = questions.indexOf(entry);
    if (at !== -1) questions.splice(at, 1);
  };
}

/** `true`: được rời. Hỏi từng nơi đã đăng ký, mới nhất trước; một nơi chọn ở lại thì dừng. */
export async function mayLeave(): Promise<boolean> {
  for (const { ask } of [...questions].reverse()) {
    if (!(await ask())) return false;
  }
  return true;
}
