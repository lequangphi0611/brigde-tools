import { PowerShellToastNotifier } from "../../tools/translator/contexts/notification/infrastructure/powershell-toast/powershell-toast-notifier.ts";
import { UnsupportedPlatformNotifier } from "../../tools/translator/contexts/notification/infrastructure/unsupported-platform-notifier.ts";
import { runToastCheck } from "./run-toast-check.ts";

process.exitCode = await runToastCheck({
  argv: process.argv.slice(2),
  stdout: { write: (c) => void process.stdout.write(c) },
  stderr: { write: (c) => void process.stderr.write(c) },
  notifier: process.platform === "win32" ? new PowerShellToastNotifier() : new UnsupportedPlatformNotifier(),
});
