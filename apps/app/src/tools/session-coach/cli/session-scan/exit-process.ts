const GRACE_MS = 200;
const flushed = (stream: NodeJS.WriteStream): Promise<void> => new Promise((resolve) => void stream.write("", () => resolve()));

/**
 * Ghi hết output rồi thoát hẳn (200 D-7). Còn thao tác file đang treo thì `process.exit` chờ luồng của nó mãi (đo trên Node 22.24, Linux),
 * nên phải tự kết thúc process; khi đó mã thoát là của hệ điều hành (1 trên Windows), không phải `code`.
 */
export async function exitProcess(code: number, hasPending: () => boolean): Promise<never> {
  await flushed(process.stderr);
  await flushed(process.stdout);
  if (hasPending()) await new Promise((resolve) => setTimeout(resolve, GRACE_MS));
  if (hasPending()) process.kill(process.pid, "SIGKILL");
  process.exit(code);
}
