import { homedir } from "node:os";
import { CryptoTemporaryPasswords } from "../../contexts/identity-access/infrastructure/crypto-temporary-passwords.ts";
import { ScryptPasswordHasher } from "../../contexts/identity-access/infrastructure/scrypt-password-hasher.ts";
import { systemClock } from "../../shared/ports/clock.port.ts";
import { StdinConfirm } from "../service/infrastructure/stdin-confirm.ts";
import { NodeInstallFiles } from "../service/infrastructure/node-install-files.ts";
import type { ServiceResult } from "../service/service-result.ts";
import { runUser } from "./run-user.ts";
import { buildUserRecovery } from "./user-recovery.ts";
import { openUserDatabase } from "./user-database.ts";

/** Lắp thật cho `service user …` (060): nạp động từ `cli/service/main.ts` chỉ khi lệnh là `user`. */
export function mainUser(args: readonly string[], installRoot: string): Promise<ServiceResult> {
  const files = new NodeInstallFiles();
  return runUser(args, {
    installRoot,
    env: process.env,
    platform: process.platform,
    homedir: homedir(),
    tzOffsetMinutes: -new Date().getTimezoneOffset(),
    readTextOrNull: (file) => files.readTextOrNull(file),
    open: (dbFile) => buildUserRecovery(openUserDatabase(dbFile), { hasher: new ScryptPasswordHasher(), temporaryPasswords: new CryptoTemporaryPasswords(), clock: systemClock }),
    confirm: new StdinConfirm(),
    out: (line) => console.log(line),
  });
}
