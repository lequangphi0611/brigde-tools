#!/usr/bin/env node
// Thay %SystemRoot%\System32\tar.exe trong test: `node <file này> -tf <zip>` / `-xf <zip> --strip-components=1 -C <dir>`.
// Env: FAKE_TAR_RECORD = file ghi thêm một dòng JSON { argv } mỗi lần gọi; FAKE_TAR_STDOUT; FAKE_TAR_STDERR; FAKE_TAR_EXIT (mặc định 0).
import { appendFileSync } from "node:fs";

const argv = process.argv.slice(2);
if (process.env.FAKE_TAR_RECORD) appendFileSync(process.env.FAKE_TAR_RECORD, JSON.stringify({ argv }) + "\n");
if (process.env.FAKE_TAR_STDOUT) process.stdout.write(process.env.FAKE_TAR_STDOUT);
if (process.env.FAKE_TAR_STDERR) process.stderr.write(process.env.FAKE_TAR_STDERR);
process.exit(Number(process.env.FAKE_TAR_EXIT ?? 0));
