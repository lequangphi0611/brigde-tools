import { translateParityRuntime } from "../../../../composition-root.ts";
import { runTranslateParitySafely } from "./run-translate-parity.ts";

// Nối runTranslateParity với process. Root script chạy ở thư mục gốc repo nhưng INIT_CWD giữ thư mục người dùng gõ lệnh.
// Ctrl+C (SIGINT) lần đầu: huỷ lần gọi đang chạy, ghi báo cáo dở, exit 130; lần hai: thoát ngay.
const controller = new AbortController();
const onSigint = (): void => {
  if (controller.signal.aborted) process.exit(130);
  controller.abort();
};
process.on("SIGINT", onSigint);
const code = await runTranslateParitySafely({
  argv: process.argv.slice(2),
  env: process.env,
  cwd: process.env["INIT_CWD"] || process.cwd(),
  stdout: { write: (c) => void process.stdout.write(c) },
  stderr: { write: (c) => void process.stderr.write(c) },
  runtime: translateParityRuntime(),
  signal: controller.signal,
});
process.off("SIGINT", onSigint);
process.exitCode = code;
