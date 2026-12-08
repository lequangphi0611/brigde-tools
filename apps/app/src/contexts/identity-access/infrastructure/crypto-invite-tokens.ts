import { randomBytes } from "node:crypto";
import type { InviteTokens } from "../application/invite-tokens.port.ts";

export class CryptoInviteTokens implements InviteTokens {
  generate(): string {
    return randomBytes(32).toString("base64url");
  }
}
