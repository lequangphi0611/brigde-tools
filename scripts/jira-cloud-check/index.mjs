#!/usr/bin/env node
// `pnpm -s jira-cloud-check` / `node scripts/jira-cloud-check/index.mjs` — chẩn đoán **chỉ đọc** Jira Cloud (102 D-14), chạy trên máy công ty.
// Node ≥ 18, không dependency, không cần `pnpm install`. Cấu hình **chỉ** từ biến môi trường (không đối số, không hỏi, không file):
//
//   $env:JIRA_BASE_URL  = "https://<site>.atlassian.net"
//   $env:JIRA_EMAIL     = "<email tài khoản Atlassian>"
//   $env:JIRA_API_TOKEN = "<API token>"
//   node scripts/jira-cloud-check/index.mjs
//
// Chỉ gửi các request đọc của D-14 (GET, và POST /rest/api/3/search/jql), tuần tự, mỗi request một lần, redirect manual. Không ghi gì.
// Đầu ra không có địa chỉ, host, email, token, accountId, khoá ticket hay nội dung: dán lại được vào thread.

import { configProblemLines, readConfig, runChecks } from "./report.mjs";

const read = readConfig(process.env);
if (!read.ok) {
  for (const line of configProblemLines(read.problems)) console.error(line);
  process.exit(2);
}
const { lines } = await runChecks({ config: read.config, fetchImpl: globalThis.fetch, now: new Date() });
for (const line of lines) console.log(line);
