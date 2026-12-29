import { codeOf } from "../../../shared/signals/friction-signal.ts";
import type { LineHeader } from "./transcript-line.ts";

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** `sessionId` trên dòng của subagent là session cha. Trống thì lấy id trong đường dẫn file. */
export function sessionOf(s: { readonly header: LineHeader; readonly file: string }): string {
  const id = s.header.sessionId;
  if (id !== null) return id.replace(UUID, "") === "" ? id.toLowerCase() : codeOf(id);
  // `<session>.jsonl` hoặc `<session>/subagents/agent-….jsonl`: id cuối cùng trong đường dẫn.
  return s.file.match(UUID)?.at(-1)?.toLowerCase() ?? codeOf(s.file);
}
