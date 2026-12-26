/** Chữ trong ô tìm là một link chứ không phải từ khoá (192 AC-8). */
export const isLink = (text: string): boolean => /^https?:\/\//i.test(text.trim());

/** `owner/repo#số` đọc từ link issue; không đúng dạng thì `null` (kiểm thật ở server khi mở). */
export function issueRefOfUrl(url: string): string | null {
  const found = /^https?:\/\/[^/]+\/([^/]+\/[^/]+)\/issues\/(\d+)(?:[/?#]|$)/i.exec(url.trim());
  return found ? `${found[1]}#${found[2]}` : null;
}
