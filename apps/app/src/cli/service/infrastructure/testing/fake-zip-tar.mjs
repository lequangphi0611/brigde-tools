#!/usr/bin/env node
// Thay bsdtar trong test chạy cả chuỗi (182): `-tf <zip>` / `-xf <zip> --strip-components=1 -C <dir>`.
// "Zip" là file JSON { "<đường dẫn trong zip>": "<nội dung>" }.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const [mode, zip, , , dir] = process.argv.slice(2);
const entries = JSON.parse(readFileSync(zip, "utf8"));
if (mode === "-tf") process.stdout.write(Object.keys(entries).join("\n") + "\n");
else
  for (const [name, content] of Object.entries(entries)) {
    const file = path.join(dir, ...name.split("/").slice(1));
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
