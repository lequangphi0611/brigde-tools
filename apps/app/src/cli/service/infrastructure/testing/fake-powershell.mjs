#!/usr/bin/env node
// Thay powershell.exe trong test CLI service: `node <file này> -NoProfile ... -EncodedCommand <b64>`.
// Env: FAKE_PS_RECORD = file ghi thêm một dòng JSON { argv, script } mỗi lần gọi;
// FAKE_PS_STDOUT = nội dung stdout; FAKE_PS_STDERR; FAKE_PS_EXIT (mặc định 0); FAKE_PS_MODE=hang.
import { appendFileSync } from "node:fs";

const argv = process.argv.slice(2);
const i = argv.indexOf("-EncodedCommand");
const script = i >= 0 ? Buffer.from(argv[i + 1] ?? "", "base64").toString("utf16le") : "";
if (process.env.FAKE_PS_RECORD) appendFileSync(process.env.FAKE_PS_RECORD, JSON.stringify({ argv, script }) + "\n");
if (process.env.FAKE_PS_MODE === "hang") setInterval(() => {}, 1000);
else {
  if (process.env.FAKE_PS_STDOUT) process.stdout.write(process.env.FAKE_PS_STDOUT);
  if (process.env.FAKE_PS_STDERR) process.stderr.write(process.env.FAKE_PS_STDERR);
  process.exit(Number(process.env.FAKE_PS_EXIT ?? 0));
}
