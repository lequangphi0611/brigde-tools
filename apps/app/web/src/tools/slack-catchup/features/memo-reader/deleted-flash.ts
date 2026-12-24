/** Câu "Đã xoá memo …" mang từ trang memo sang danh sách. Chỉ trong bộ nhớ, đọc một lần, gắn với người đã xoá. */
let flash: { readonly username: string | null; readonly range: string } | null = null;

export const setDeletedFlash = (username: string | null, range: string): void => {
  flash = { username, range };
};

export const peekDeletedFlash = (username: string | null): string | null => (flash !== null && flash.username === username ? flash.range : null);

export const clearDeletedFlash = (): void => {
  flash = null;
};
