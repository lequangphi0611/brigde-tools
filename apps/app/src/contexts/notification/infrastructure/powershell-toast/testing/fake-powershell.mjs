#!/usr/bin/env node
// Thay powershell.exe trong test. Chạy qua `node <file này> <các đối số PowerShell>` (prefixArgs).
// Env: FAKE_PS_RECORD = file ghi JSON { argv, stdin }; FAKE_PS_MODE = ok (mặc định) | fail (exit 3, stderr chứa nội dung) | hang.
import { writeFileSync } from "node:fs";

const mode = process.env.FAKE_PS_MODE ?? "ok";
const record = process.env.FAKE_PS_RECORD;
let stdin = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (c) => (stdin += c));
process.stdin.on("end", () => {
  if (record) writeFileSync(record, JSON.stringify({ argv: process.argv.slice(2), stdin }));
  if (mode === "hang") {
    setInterval(() => {}, 1000);
    return;
  }
  if (mode === "fail") {
    process.stderr.write(`fake powershell failed: ${Buffer.from(stdin.trim(), "base64").toString("utf8")}\n`);
    process.exit(3);
  }
  process.exit(0);
});
