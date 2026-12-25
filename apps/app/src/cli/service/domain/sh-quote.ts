/** Quote chuỗi cho POSIX sh: nháy đơn, nháy đơn bên trong viết thành `'\''`. */
export function shQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}
